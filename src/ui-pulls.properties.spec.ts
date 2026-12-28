import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FakeCodeHost } from './fakes/code-host.js';
import { holds } from './fakes/property.js';
import { pullsPath, readPulls, watchPulls } from './ui-pulls.js';

const BRANCH = 'factory/1-x';

const text = fc.string({ unit: 'binary', maxLength: 40 });
// a line of a commit message's body: none of these is a trailer of Nightjar's
const prose = fc.constantFrom(
	'',
	'Apply a suggestion from code review',
	'Co-authored-by: Copilot <c@example.com>',
	'Signed-off-by: Ann',
	'This drops the Factory-Ticket: 2 line',
	'Fix the Factory- prefix'
);
const eol = fc.constantFrom('\n', '\r\n');
const persons = fc
	.tuple(fc.array(prose, { minLength: 1, maxLength: 6 }), eol)
	.map(([lines, end]) => ({ nightjars: false, message: lines.join(end) }));
// Nightjar's own: its trailers end the message, whatever the Session's summary above them says
const nightjars = fc
	.tuple(
		fc.array(prose, { minLength: 1, maxLength: 6 }),
		fc.constantFrom(
			'Factory-Ticket: 2\nFactory-Session: s-1',
			'Factory-Pull-Fix: 1\nFactory-Session: s-2',
			'Factory-Step: properties\nFactory-Session: s-3',
			'Factory-Base: abc1234',
			'Factory-Undo: src/a.ts'
		),
		fc.constantFrom('', '\n', '\n\n')
	)
	.map(([lines, trailers, end]) => ({
		nightjars: true,
		message: `Subject\n\n${lines.join('\n')}\n\n${trailers}${end}`
	}));

const failedCheck = fc.record({ check: text, job: text, step: text, logTail: text, log: text });

// what happens on the Code host before one look of the page
const step = fc.record({
	// a push, which adds these commits to the branch
	push: fc.option(
		fc.record({
			commit: fc.stringMatching(/^[0-9a-f]{40}$/),
			added: fc.array(fc.oneof(persons, nightjars), { minLength: 1, maxLength: 3 })
		}),
		{ nil: undefined }
	),
	pending: fc.boolean(),
	failed: fc.array(failedCheck, { maxLength: 4 })
});

describe('what the page keeps of red Pull checks', () => {
	it('is what its last look found, whatever the looks before it did', async () => {
		await holds(
			fc.property(fc.array(step, { minLength: 1, maxLength: 4 }), async (steps) => {
				const root = mkdtempSync(join(tmpdir(), 'nightjar-pulls-property-'));
				try {
					const host = new FakeCodeHost();
					let head = {
						commit: 'a'.repeat(40),
						commits: [{ nightjars: true, message: 'x\n\nFactory-Session: s' }]
					};
					const push = async (to: typeof head) => {
						head = to;
						host.commitAt = () => head.commit;
						host.commitsAt = () => head.commits.map((c) => c.message);
						await host.push('here', BRANCH);
					};
					await push(head);
					const pull = await host.createDraft({
						title: 'Reports',
						head: BRANCH,
						base: 'main',
						body: 'Built.'
					});
					for (const { push: to, pending, failed } of steps) {
						if (to !== undefined)
							await push({ commit: to.commit, commits: [...head.commits, ...to.added] });
						host.setChecks(pull, { pending, failed });
						const watch = watchPulls({
							root,
							codeHost: () => Promise.resolve(host),
							changed: () => {},
							every: () => () => {}
						});
						await watch.looking();
						watch.stop();

						const kept = readPulls(pullsPath(root))?.open;
						expect(kept).toHaveLength(1);
						const last = head.commits.at(-1);
						expect(kept?.[0]?.head).toBe(head.commit);
						expect(kept?.[0]?.failed).toStrictEqual(
							failed.length === 0
								? undefined
								: failed.map((f) => ({ check: f.check, job: f.job, step: f.step }))
						);
						expect(kept?.[0]?.nightjarHead).toBe(failed.length === 0 ? undefined : last?.nightjars);
					}
				} finally {
					rmSync(root, { recursive: true, force: true });
				}
			}),
			500
		);
	});
});
