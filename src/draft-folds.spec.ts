import { describe, expect, it } from 'vitest';
import { azureMarkdown } from './azure-devops/code-host.js';
import { flakeSection, withPassedOn } from './check-sections.js';
import { withConflictFix } from './conflicts-section.js';
import {
	buildTitle,
	builtSection,
	costPart,
	foldOf,
	hasBuildFold,
	testsTitle,
	type BuildCounts,
	type TestCounts
} from './draft-folds.js';
import { withPullRound } from './pull-checks-section.js';
import { withTripwires } from './tripwires.js';

const COUNTS: BuildCounts = {
	built: 2,
	waiting: 0,
	steps: 0,
	stepsNotDone: 0,
	feedbackRounds: 0,
	onBase: 0,
	usd: 3
};
const NO_TESTS: TestCounts = { files: 0, proven: 0, unasked: 0, bugs: 0, flaky: 0 };
const BUILT = '## Built\n\n**#1 One**\n\n- #2 Two';
const MARKS = '<!-- nightjar-feature: 1 -->\n\n<!-- nightjar-publish: complete=yes -->';

const bodyOf = (...folds: (string | null)[]) =>
	['Ended.', '> **Your move**\n>\n> - Look.', ...folds, MARKS]
		.filter((part) => part !== null)
		.join('\n\n');
const REVIEW = foldOf('review', 'Review: approved after 1 Review', ['## Review\n\nGood.']);
const BUILD = foldOf('build', buildTitle(COUNTS), [BUILT, costPart(['- Review: $3.00'])]);
const BODY = bodyOf(REVIEW, BUILD);

const conflictFix = (round: number, usd = 1.5) =>
	({ round, outcome: 'fixed', summary: 'Kept both.', files: [], usd }) as const;
const pullRound = (round: number, usd = 0.25) =>
	({
		round,
		outcome: 'pushed',
		summary: 'Set TZ.',
		failed: [{ check: 'ci', job: '', step: '', logTail: '' }],
		usd
	}) as const;

// a fold's title and what it holds, from a body as GitHub is given it
const foldIn = (body: string, name: string) =>
	new RegExp(
		`<!-- nightjar-${name} -->\\n<details>\\n<summary>(.*)</summary>\\n\\n([\\s\\S]*)\\n\\n</details>\\n<!-- /nightjar-${name} -->`
	)
		.exec(body)
		?.slice(1) ?? [];

describe('a fold of the draft', () => {
	it('is null with nothing in it', () => {
		expect(foldOf('tests', 'Tests', [])).toBeNull();
	});

	it('is a <details> between two hidden lines, titled with its result', () => {
		expect(foldOf('tests', 'Tests: 1 flaky', ['## A', '## B'])).toBe(
			'<!-- nightjar-tests -->\n<details>\n<summary>Tests: 1 flaky</summary>\n\n## A\n\n## B\n\n</details>\n<!-- /nightjar-tests -->'
		);
	});
});

describe('a fold’s title', () => {
	it('counts the proven files, the tests changed unasked, the tests that show a bug and the flaky ones', () => {
		expect(testsTitle({ files: 5, proven: 3, unasked: 2, bugs: 1, flaky: 4 })).toBe(
			'Tests: 3 of 5 files proven, 2 changed without a Ticket asking, 1 shows a bug, 4 flaky'
		);
		expect(testsTitle({ ...NO_TESTS, unasked: 1 })).toBe(
			'Tests: 1 changed without a Ticket asking'
		);
	});

	it('gives the Tickets, the Steps, the rounds and the cost of a build', () => {
		expect(buildTitle(COUNTS)).toBe('Build: 2 Tickets, $3.00');
		expect(
			buildTitle({
				built: 1,
				waiting: 2,
				steps: 3,
				stepsNotDone: 1,
				feedbackRounds: 1,
				onBase: 2,
				usd: 10
			})
		).toBe(
			'Build: 1 of 3 Tickets, 3 Steps (1 not done), 1 Feedback round, 2 tests red on the base too, $10.00'
		);
	});
});

describe('what was built', () => {
	it('names the Feature and its Tickets, that the check was green, and that no Review ran', () => {
		const facts = {
			feature: '#1 One',
			tickets: ['#2 Two'],
			green: 'abc1234',
			onBase: 0,
			reviewed: false
		};
		expect(builtSection(facts)).toBe(
			`${BUILT}\n\nThe check was green at \`abc1234\`. The Review did not run.`
		);
		expect(builtSection({ ...facts, onBase: 2, reviewed: true })).toBe(
			`${BUILT}\n\nThe check was green at \`abc1234\`, but for 2 tests red on the base too.`
		);
		expect(builtSection({ ...facts, green: null, reviewed: true })).toBe(BUILT);
		expect(builtSection({ ...facts, tickets: [] })).toBeNull();
	});
});

describe('a fix after the build', () => {
	it('records a Conflict fix and a Pull-check fix in the Build fold, before the cost, with each counted in the title and the cost', () => {
		const got = withPullRound(withConflictFix(BODY, conflictFix(1)), pullRound(1));
		const [title, text = ''] = foldIn(got, 'build');
		expect(title).toBe('Build: 2 Tickets, 1 Conflict fix, 1 Pull-check fix, $4.75');
		expect(text.startsWith(BUILT)).toBe(true);
		expect(text).toContain('## Conflicts\n\n### Conflict fix 1: fixed, $1.50');
		expect(text).toContain('## Pull checks\n\n### Round 1: pushed, $0.25');
		expect(
			text.endsWith(
				'<!-- nightjar-cost -->\n## Cost\n\n- Review: $3.00\n- Conflict fix 1: $1.50\n- Pull-check fix 1: $0.25'
			)
		).toBe(true);
		// what is above the fold and below it stays
		const [above = '', below = ''] = BODY.split(BUILD ?? 'no fold');
		expect(got.startsWith(above)).toBe(true);
		expect(got.endsWith(below)).toBe(true);
	});

	it('adds a second fix to the same record', () => {
		const once = withPullRound(withConflictFix(BODY, conflictFix(1)), pullRound(1));
		const twice = withPullRound(withConflictFix(once, conflictFix(2)), pullRound(2));
		expect(foldIn(twice, 'build')[0]).toBe(
			'Build: 2 Tickets, 2 Conflict fixes, 2 Pull-check fixes, $6.50'
		);
		expect(twice.match(/^## Conflicts$/gm)).toHaveLength(1);
		expect(twice.match(/^## Pull checks$/gm)).toHaveLength(1);
		expect(twice.match(/^## Cost$/gm)).toHaveLength(1);
	});

	it('works the same on the body Azure Repos keeps, which has the hidden lines and no folds', () => {
		const fixed = (body: string) =>
			withPassedOn(withPullRound(withConflictFix(body, conflictFix(1)), pullRound(1)), 'check', {
				flaky: ['a'],
				base: { commit: 'def', tests: ['e'] }
			});
		expect(fixed(azureMarkdown(BODY))).not.toContain('<details>\n<summary>Build');
		expect(azureMarkdown(fixed(azureMarkdown(BODY)))).toBe(azureMarkdown(fixed(BODY)));
	});

	it('makes the Build fold a build with nothing to record left out', () => {
		const got = withConflictFix(bodyOf(REVIEW, costPart([])), conflictFix(1));
		const [title, text] = foldIn(got, 'build');
		expect(title).toBe('Build: 1 Conflict fix, $1.50');
		expect(text).toMatch(/^<!-- nightjar-conflicts-section -->[\s\S]*## Cost\n\n- Conflict fix 1/);
		expect(got.match(/<!-- nightjar-cost -->/g)).toHaveLength(1);
	});

	it('leaves the cost of a body written before the folds as the build wrote it', () => {
		const old =
			'Ended.\n\n<!-- nightjar-cost -->\n<details>\n<summary>Cost: $1.00</summary>\n\n- Review: $1.00\n\n</details>';
		const got = withConflictFix(old, conflictFix(1));
		expect(hasBuildFold(got)).toBe(false);
		expect(got).toContain('<summary>Cost: $1.00</summary>\n\n- Review: $1.00\n\n</details>');
	});

	it('puts the Tripwires its push trips in the Build fold', () => {
		const got = withTripwires(BODY, [
			{ kind: 'path', file: 'package.json', content: 'a', guard: 'check' }
		]);
		expect(foldIn(got, 'build')[1]).toContain('## Tripwires\n\n');
	});

	it('counts the tests its check passed on, the flaky ones in a Tests fold made ahead of the Review’s', () => {
		const passed = { flaky: ['a', 'b'], base: { commit: 'def', tests: ['e'] } };
		const got = withPassedOn(BODY, 'check', passed);
		const [title, text] = foldIn(got, 'tests');
		expect(title).toBe('Tests: 2 flaky');
		expect(text).toBe(flakeSection('check', [{ ticket: null, tests: ['a', 'b'] }], (id) => id));
		expect(got.indexOf('<!-- nightjar-tests -->')).toBeLessThan(
			got.indexOf('<!-- nightjar-review -->')
		);
		expect(foldIn(got, 'build')[0]).toBe('Build: 2 Tickets, 1 test red on the base too, $3.00');
		const again = withPassedOn(got, 'check', { flaky: ['c'] });
		expect(foldIn(again, 'tests')[0]).toBe('Tests: 3 flaky');
	});

	it('adds flaky tests to a Tests fold the build wrote', () => {
		const tests = foldOf('tests', testsTitle({ ...NO_TESTS, files: 1, proven: 1 }), ['## Proof']);
		const got = withPassedOn(bodyOf(tests, REVIEW, BUILD), 'check', { flaky: ['a'] });
		const [title, text] = foldIn(got, 'tests');
		expect(title).toBe('Tests: 1 of 1 file proven, 1 flaky');
		expect(text).toMatch(/^## Proof\n\n## The check had a flake\n/);
	});

	it('goes by the draft’s own fold where a check’s output above it quotes one', () => {
		const quoted = `\`\`\`\n\n${BUILD ?? ''}\n\n\`\`\``;
		const got = withConflictFix(bodyOf(quoted, BUILD), conflictFix(1));
		expect(got).toContain(quoted);
		expect(got.slice(got.indexOf(quoted) + quoted.length)).toContain('### Conflict fix 1');
	});
});
