// The mergedNightjarPulls contract (docs/custom-adapters.md): run over a Code host that has the optional `mergedNightjarPulls`, which ends a merged Feature's wait (docs/adr/0048).
import assert from 'node:assert/strict';
import type { CodeHost, MergedNightjarPull, Pull } from '../code-host.js';
import { has, type ContractCase } from './case.js';
import type { CodeHostHarness, CodeHostSubject, DraftsWorld } from './code-host.js';

type Merging = Omit<CodeHostSubject, 'codeHost' | 'drafts'> & {
	readonly codeHost: CodeHost & {
		mergedNightjarPulls: (since: string) => Promise<MergedNightjarPull[]>;
	};
	readonly drafts: DraftsWorld & { merge: (pull: Pull) => Promise<void> };
	// a pushed branch with a draft pull request on it, whose body is `body`
	readonly opened: (branch: string, body?: string) => Promise<Pull>;
};

function mergedCase(
	name: string,
	check: (subject: Merging) => Promise<void>
): ContractCase<CodeHostHarness> {
	return {
		name,
		run: async (harness) => {
			const subject = await harness();
			try {
				const { codeHost, drafts } = subject;
				assert.ok(has(codeHost, 'mergedNightjarPulls'), 'the Code host has mergedNightjarPulls');
				assert.ok(
					drafts !== undefined && has(drafts, 'merge'),
					'the harness lets a person merge a pull request'
				);
				const opened = async (branch: string, body = `Body of ${branch}`) => {
					await codeHost.push((await subject.commit()).folder, branch);
					return codeHost.createDraft({ title: branch, head: branch, base: subject.base, body });
				};
				await check({ ...subject, codeHost, drafts, opened });
			} finally {
				await subject.close?.();
			}
		}
	};
}

// a time before any pull request a harness makes
const LONG_AGO = '2000-01-01T00:00:00.000Z';

const MARKER = '<!-- nightjar-feature: 1 -->';

// The cases a Code host with the optional `mergedNightjarPulls` meets, which ends a merged Feature's wait (docs/adr/0048).
export const mergedPullsContract: readonly ContractCase<CodeHostHarness>[] = [
	mergedCase(
		'lists a merged pull request of a branch under the prefix, with its whole body and when it merged',
		async ({ codeHost, drafts, opened }) => {
			// longer than a list of pull requests may give of a body, and within what every Code host keeps
			const body = `${'Nightjar built it. '.repeat(40)}\n\n${MARKER}`;
			const pull = await opened('factory/1-a', body);
			await drafts.merge(pull);
			const found = (await codeHost.mergedNightjarPulls(LONG_AGO)).find(
				(m) => m.pull.id === pull.id
			);
			assert.ok(found !== undefined, `pull request ${String(pull.id)} is listed`);
			assert.deepEqual(found.pull, pull);
			assert.equal(found.branch, 'factory/1-a');
			assert.ok(found.body.includes(MARKER), `the whole body, its marker too:\n${found.body}`);
			assert.ok(!Number.isNaN(Date.parse(found.mergedAt)), `a merge time: ${found.mergedAt}`);
		}
	),

	mergedCase(
		'leaves out a pull request still open, one closed without merging, and one on a branch outside the prefix',
		async ({ codeHost, drafts, opened }) => {
			const merged = await opened('factory/1-a');
			const open = await opened('factory/2-b');
			const closed = await opened('factory/3-c');
			const person = await opened('person/fix-typo');
			await drafts.merge(merged);
			await drafts.closePull(closed);
			await drafts.merge(person);
			const ids = (await codeHost.mergedNightjarPulls(LONG_AGO)).map((m) => m.pull.id);
			assert.ok(ids.includes(merged.id), 'the merged one is listed');
			for (const [left, what] of [
				[open, 'the open one'],
				[closed, 'the one closed without merging'],
				[person, "the one on a person's branch"]
			] as const) {
				assert.ok(!ids.includes(left.id), `${what} is left out`);
			}
		}
	),

	mergedCase(
		'lists only those merged at or after the time it is given, newest first',
		async ({ codeHost, drafts, opened }) => {
			const first = await opened('factory/1-a');
			const second = await opened('factory/2-b');
			await drafts.merge(first);
			await drafts.merge(second);
			const all = await codeHost.mergedNightjarPulls(LONG_AGO);
			const times = all.map((m) => Date.parse(m.mergedAt));
			assert.deepEqual(
				times,
				[...times].sort((x, y) => y - x),
				'newest first'
			);
			const at = all.find((m) => m.pull.id === second.id)?.mergedAt;
			assert.ok(at !== undefined, 'the second is listed');
			const since = await codeHost.mergedNightjarPulls(at);
			assert.ok(
				since.some((m) => m.pull.id === second.id),
				'one merged at the time is listed'
			);
			const after = new Date(Date.parse(at) + 1000).toISOString();
			assert.ok(
				!(await codeHost.mergedNightjarPulls(after)).some((m) => m.pull.id === second.id),
				'one merged before the time is left out'
			);
		}
	)
];
