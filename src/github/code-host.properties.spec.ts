import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { holds } from '../fakes/property.js';
import type { GhRunner } from './api.js';
import { GitHubCodeHost, type GitRunner } from './code-host.js';
import { failed, ok } from './fake-gh.js';
import { FakeGitHub, type NewCheckRun } from './fake-github.js';

const noGit: GitRunner = () => Promise.resolve(failed('no git here'));

const ME = 'nightjar-bot';
const SCANNER = 'github-advanced-security[bot]';

// a draft is read by one query for them all, or, when GitHub refuses that, by its own reads
const howRead = fc.constantFrom('the one query', 'its own reads');

// one open draft at commit c1, and how to read it back
async function draft(how: string, wrap: (gh: GhRunner) => GhRunner = (gh) => gh) {
	const github = new FakeGitHub('o/r', ME);
	const gh = wrap(github.gh);
	const host = new GitHubCodeHost(
		'o/r',
		(args, env) =>
			how === 'its own reads' && args.some((a) => a.includes('fragment P on PullRequest'))
				? Promise.resolve(failed('gh: Something went wrong (HTTP 502)'))
				: gh(args, env),
		noGit
	);
	github.pushed('factory/1-a', 'c1');
	const pull = await host.createDraft({ title: 'A', head: 'factory/1-a', base: 'main', body: 'b' });
	const read = async () => {
		const [found] = await host.nightjarDrafts();
		if (found === undefined) throw new Error('the draft is not listed');
		return found;
	};
	return { github, pull, read };
}

// logins that are neither Nightjar's nor the scanner's, some of them close to one
const other = fc.constantFrom(
	'bea',
	'copilot-pull-request-reviewer[bot]',
	'github-actions[bot]',
	'dependabot[bot]',
	'github-advanced-security',
	'nightjar-bot[bot]'
);

// some reviews in a row by one login: the scanner's may run past a page of a hundred
const reviewRun = fc.oneof(
	{
		weight: 3,
		arbitrary: fc.record({ login: fc.constant(SCANNER), times: fc.integer({ min: 1, max: 3 }) })
	},
	{
		weight: 1,
		arbitrary: fc.record({ login: fc.constant(SCANNER), times: fc.integer({ min: 98, max: 205 }) })
	},
	{
		weight: 2,
		arbitrary: fc.record({ login: fc.constant(ME), times: fc.integer({ min: 1, max: 3 }) })
	},
	{ weight: 1, arbitrary: fc.record({ login: other, times: fc.constant(1) }) }
);

// some comments in a row by one login: Nightjar's own may run past a page of a hundred
const commentRun = fc.oneof(
	{
		weight: 6,
		arbitrary: fc.record({
			login: fc.oneof(fc.constant(ME), fc.constant(SCANNER), other),
			times: fc.constant(1)
		})
	},
	{
		weight: 1,
		arbitrary: fc.record({ login: fc.constant(ME), times: fc.integer({ min: 98, max: 205 }) })
	}
);

describe('who engages a draft of GitHubCodeHost', () => {
	it("is anyone but Nightjar who reviews or comments, a code scanner's review aside, however many of either there are", async () => {
		await holds(
			fc.property(
				howRead,
				fc.array(reviewRun, { maxLength: 4 }),
				fc.array(commentRun, { maxLength: 3 }),
				async (how, reviews, comments) => {
					const { github, pull, read } = await draft(how);
					for (const { login, times } of reviews) {
						for (let i = 0; i < times; i += 1) github.review(pull.id, { login, body: '' });
					}
					for (const { login, times } of comments) {
						for (let i = 0; i < times; i += 1) github.say(pull.id, login, 'Hm.');
					}

					const person =
						reviews.some((r) => r.login !== ME && r.login !== SCANNER) ||
						comments.some((c) => c.login !== ME);
					expect((await read()).personEngaged).toBe(person);
				}
			),
			1_000
		);
	});
});

// one line of text with no blank one in it: a path, a title, or a line of a message
const line = fc
	.string({ unit: 'grapheme', minLength: 1, maxLength: 60 })
	.filter((t) => t.trim() !== '' && !/[\r\n]/.test(t));
const odd = fc.constantFrom(
	'$& $1 $$',
	'`',
	'<script',
	'  indented',
	'src/a.ts:1  A title',
	'x'.repeat(3_000)
);
const said = fc.oneof(line, odd);

const annotation = fc.record(
	{
		path: fc.oneof(
			fc.constantFrom('src/a.ts', 'a b/c:d.ts', '.github', 'src/ö.ts'),
			line.map((l) => `src/${l}`)
		),
		line: fc.integer({ min: 1, max: 1_000_000 }),
		above: fc.nat(5),
		title: fc.oneof(said, fc.constant('')),
		// a message of several lines, some of them blank
		message: fc
			.tuple(said, fc.array(fc.oneof(said, fc.constant('')), { maxLength: 3 }))
			.map(([first, rest]) => [first, ...rest].join('\n'))
	},
	{ requiredKeys: ['path', 'line', 'above', 'message'] }
);

const output = fc.record({ title: said, summary: said }, { requiredKeys: [] });

const codeql = (o: { title?: string; summary?: string }) => ({
	name: 'CodeQL',
	conclusion: 'failure' as const,
	app: 'github-advanced-security',
	output: o
});

describe('a failed check run of another app than Actions, as GitHubCodeHost reads it', () => {
	it('says its title and summary, then each of up to a hundred annotations once, in order, at its end line', async () => {
		const annotations = fc.oneof(
			{ weight: 9, arbitrary: fc.array(annotation, { maxLength: 6 }) },
			{ weight: 1, arbitrary: fc.array(annotation, { minLength: 100, maxLength: 100 }) }
		);
		await holds(
			fc.property(howRead, output, annotations, async (how, says, marks) => {
				const { github, read } = await draft(how);
				const given: NewCheckRun['annotations'] = marks.map(({ above, ...a }) => ({
					...a,
					startLine: a.line - above
				}));
				github.checkRun('c1', { ...codeql(says), annotations: given });

				const [check] = (await read()).checks.failed;

				// all of the log tail, part after part, with nothing between them but line breaks
				const parts = [says.title, says.summary].filter((t) => t !== undefined);
				for (const a of marks) {
					const title = a.title === undefined || a.title === '' ? '' : `  ${a.title}`;
					parts.push(`${a.path}:${String(a.line)}${title}`, a.message);
				}
				expect(check?.logTail).toBe(parts.join('\n'));
			}),
			500
		);
	});

	it('says its title and summary whatever GitHub answers for its annotations', async () => {
		// no list of annotations: a refusal, or an answer of another shape
		const answer = fc.oneof(
			fc
				.constantFrom(
					'Resource not accessible by integration (HTTP 403)',
					'Not Found (HTTP 404)',
					'Server Error (HTTP 502)',
					''
				)
				.map((why) => failed(`gh: ${why}`)),
			fc
				.oneof(
					fc.string(),
					fc.jsonValue().map((v) => JSON.stringify(v)),
					fc.constantFrom('', 'null', '{}', '[null]', '[{"path":"a"}]', '<html>')
				)
				.map((out) => ({ ...ok(null), out }))
		);
		await holds(
			fc.property(howRead, output, answer, async (how, says, answered) => {
				const { github, read } = await draft(
					how,
					(gh) => (args, env) =>
						args.some((a) => a.includes('/annotations')) ? Promise.resolve(answered) : gh(args, env)
				);
				github.checkRun('c1', codeql(says));

				const { failed: red } = (await read()).checks;

				const alone = [says.title, says.summary].filter((t) => t !== undefined).join('\n');
				expect(red).toEqual([{ check: 'CodeQL', job: '', step: '', logTail: alone }]);
			})
		);
	});
});
