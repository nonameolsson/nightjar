import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { foldOf } from './draft-folds.js';
import { termLink } from './footer.js';
import { boxAsks, withYourMove, YOUR_MOVE, yourMove, type LeftToAPerson } from './pull-opening.js';
import { OPEN_ISSUES, reviewSection } from './review-section.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';
import type { Tripwire } from './tripwires.js';

// a build that left nothing to a person
const NOTHING: LeftToAPerson = {
	feature: '#1',
	signals: DEFAULT_SIGNAL_NAMES,
	handBack: 'none',
	tripwires: [],
	issues: [],
	unfixed: 0,
	unverified: [],
	steps: null,
	red: null,
	onBase: 0,
	waiting: [],
	note: null,
	paused: null
};

const linesOf = (box: string | null) => (box ?? '').split('\n').filter((l) => l.startsWith('> - '));

describe('Your move', () => {
	it('is null when the build left nothing to a person', () => {
		expect(yourMove(NOTHING)).toBeNull();
	});

	it('is GitHub’s alert: its name, a line for each thing left, then how to hand the Feature back', () => {
		const box = yourMove({
			...NOTHING,
			handBack: 'human',
			tripwires: [
				{ kind: 'path', file: 'package.json', content: 'a1', guard: 'check' },
				{
					kind: 'pattern',
					file: 'src/a.spec.ts',
					content: 'b2',
					line: 4,
					text: "it.skip('x')",
					pattern: '.skip('
				}
			],
			issues: [
				{
					issue: {
						file: 'src/cache.ts',
						line: 3,
						problem: 'Pick a size.',
						fix: 'person',
						choices: [
							{
								letter: 'A',
								label: 'Keep it.',
								consequence: 'Nothing changes.',
								recommended: true
							},
							{ letter: 'B', label: 'Halve it', consequence: 'It fits.', recommended: false },
							{ letter: 'C', label: 'Ask', consequence: 'It waits.', recommended: false }
						]
					},
					url: 'https://code.example/pull/1#r1'
				},
				{ issue: { file: '', problem: 'Is this wanted?', fix: 'person' } }
			],
			posted: 'https://code.example/pull/1#review-1'
		});
		expect(box).toBe(
			[
				'> [!IMPORTANT]',
				'> **Your move**',
				'>',
				`> - **${termLink('Tripwire')}**: the branch changed \`package.json\`, and no Ticket names it; keep it or undo it ([Tripwires](#tripwires) in the Build fold).`,
				'> - **Tripwire**: 1 added line in `src/a.spec.ts` tripped (`.skip(`), and no Ticket names the file; keep it or undo it ([Tripwires](#tripwires) in the Build fold).',
				`> - Pick a ${termLink('Choice')} (A, B or C) for \`src/cache.ts:3\` in [its thread](https://code.example/pull/1#r1); the Review recommends **A**: Keep it.`,
				"> - Settle the Review's issue on the pull request in [the posted review](https://code.example/pull/1#review-1).",
				'>',
				`> Then hand it back: on #1, remove \`ready-for-human\` and add \`factory-go\` (${termLink('Go', 'the Go')}).`
			].join('\n')
		);
	});

	it('links an issue to the body’s section of the issues still open before the Review is posted', () => {
		const [line] = linesOf(
			yourMove({
				...NOTHING,
				issues: [{ issue: { file: 'a.ts', problem: 'Which?', fix: 'person' } }]
			})
		);
		expect(line).toBe(
			"> - Settle the Review's issue on `a.ts` in [Review issues still open](#review-issues-still-open)."
		);
	});

	const tripped = (file: string, line: number, pattern = '.skip('): Tripwire => ({
		kind: 'pattern',
		file,
		content: 'b2',
		line,
		text: `${pattern})`,
		pattern
	});

	it('says one line for each file the Tripwires are in, with how many added lines tripped, which patterns, and whether the branch changed it', () => {
		const found: Tripwire[] = [
			{ kind: 'path', file: 'package.json', content: 'a1', guard: 'check' },
			{ kind: 'path', file: 'src/guarded.ts', content: 'c3', guard: 'repo' },
			tripped('src/guarded.ts', 2, 'eslint-disable'),
			tripped('src/a.spec.ts', 4),
			tripped('src/a.spec.ts', 9),
			tripped('src/a.spec.ts', 12, '.only(')
		];
		const where = 'keep it or undo it ([Tripwires](#tripwires) in the Build fold).';
		expect(linesOf(yourMove({ ...NOTHING, tripwires: found }))).toEqual([
			`> - **${termLink('Tripwire')}**: the branch changed \`package.json\`, and no Ticket names it; ${where}`,
			`> - **Tripwire**: the branch changed \`src/guarded.ts\`, where 1 added line tripped (\`eslint-disable\`), and no Ticket names it; ${where}`,
			`> - **Tripwire**: 3 added lines in \`src/a.spec.ts\` tripped (\`.skip(\` and \`.only(\`), and no Ticket names the file; ${where}`
		]);
	});

	const stepLines = (...items: string[]) =>
		linesOf(yourMove({ ...NOTHING, steps: { workflow: 'ui_polish', items } }));
	const WHERE = '([Workflow `ui_polish`](#workflow-ui_polish) in the Build fold).';

	it('says one line for each item the Workflow’s Steps left, each with its own sentence', () => {
		expect(stepLines('Pick a tone for `a.ts`.', 'Check the empty\n  state.')).toEqual([
			`> - Pick a tone for \`a.ts\` ${WHERE}`,
			`> - Check the empty state ${WHERE}`
		]);
		expect(yourMove({ ...NOTHING, steps: { workflow: 'ui_polish', items: [] } })).toBeNull();
	});

	it('shows the first sentence of a Step’s item over 160 characters, and cuts a longer first sentence at a word', () => {
		const first = 'Pick a tone for the empty state in `src/a.ts`, e.g. the plain one.';
		expect(stepLines(`${first} ${'The other reads as a joke. '.repeat(5)}`)).toEqual([
			`> - ${first.slice(0, -1)} ${WHERE}`
		]);
		const long = `Pick ${'a much longer word '.repeat(12)}here.`;
		const [line = ''] = stepLines(long);
		const said = line.slice('> - '.length, line.indexOf(` ${WHERE}`));
		expect(said.length).toBeLessThanOrEqual(160);
		expect(said.endsWith('…')).toBe(true);
		expect(long.startsWith(`${said.slice(0, -1)} `)).toBe(true);
		// code the cut goes through is closed, and a word with no space is cut where it must be
		expect(stepLines(`Run \`${'x y '.repeat(60)}\`.`)[0]).toContain('`…');
		expect(stepLines('x'.repeat(200))[0]).toBe(`> - ${'x'.repeat(158)}… ${WHERE}`);
		// 160 characters are shown whole
		const whole = `${'ab '.repeat(53)}c`;
		expect(whole).toHaveLength(160);
		expect(stepLines(whole)).toEqual([`> - ${whole} ${WHERE}`]);
	});

	it('shows five lines and counts the rest, naming where each is, with Tripwires and the person’s issues first', () => {
		const box =
			yourMove({
				...NOTHING,
				handBack: 'human',
				tripwires: [tripped('a.spec.ts', 1), tripped('b.spec.ts', 1)],
				issues: [{ issue: { file: 'c.ts', problem: 'Which?', fix: 'person' } }],
				steps: { workflow: 'release', items: ['One.', 'Two.', 'Three.'] },
				onBase: 1,
				waiting: ['#4']
			}) ?? '';
		const lines = linesOf(box);
		expect(lines).toHaveLength(6);
		expect(lines[0]).toContain('`a.spec.ts`');
		expect(lines[1]).toContain('`b.spec.ts`');
		expect(lines[2]).toContain('`c.ts`');
		expect(lines[3]).toContain('> - One (');
		expect(lines[4]).toContain('> - Two (');
		expect(lines[5]).toMatch(
			/^> - and 3 more, under Build and \[Waiting\]\(#waiting\) below\. <!-- nightjar-more: .* -->$/
		);
		expect(box.split('\n').at(-1)).toMatch(/^> Then hand it back: /);
	});

	it('writes no count line for five lines', () => {
		const items = ['One.', 'Two.', 'Three.', 'Four.', 'Five.'];
		expect(stepLines(...items)).toHaveLength(5);
		expect(stepLines(...items).join('\n')).not.toContain('more');
	});

	it('names what stopped the build: a red check, one that could not run, Base failures, waiting Tickets, a note and a pause, each with its section', () => {
		const red = { ticket: '#3', commit: 'abcdef0123', broken: false };
		expect(linesOf(yourMove({ ...NOTHING, red }))).toEqual([
			'> - The check failed after #3, at `abcdef0`; fix it on the branch ([The check fails](#the-check-fails)).'
		]);
		expect(linesOf(yourMove({ ...NOTHING, red: { ...red, broken: true } }))).toEqual([
			"> - The check could not run after #3, at `abcdef0`; make it run in the Feature's worktree ([The check could not run](#the-check-could-not-run))."
		]);
		expect(
			linesOf(
				yourMove({
					...NOTHING,
					onBase: 2,
					waiting: ['#4', '#5'],
					note: 'exploration',
					paused: 'the usage limit was reached.'
				})
			)
		).toEqual([
			'> - 2 tests failed on the base commit too; fix them on the base branch ([Red on the base too](#red-on-the-base-too) in the Build fold).',
			`> - 2 ${termLink('Ticket', 'Tickets')} waited: #4 and #5; see what each waits on ([Waiting](#waiting)).`,
			'> - Read the note the Workflow `exploration` wrote under `docs/research/` ([A note, not code](#a-note-not-code)).',
			'> - The run paused because the usage limit was reached ([Paused](#paused) in the Build fold).'
		]);
		// more waiting Tickets than a line names are counted
		expect(linesOf(yourMove({ ...NOTHING, waiting: ['#4', '#5', '#6', '#7'] }))).toEqual([
			`> - 4 ${termLink('Ticket', 'Tickets')} waited; see what each waits on ([Waiting](#waiting)).`
		]);
	});

	it('names each criterion the Review could not verify, and the agent’s issues left once the rounds ran out', () => {
		expect(
			linesOf(
				yourMove({
					...NOTHING,
					unfixed: 2,
					unverified: [
						{ ticket: 2, criterion: 'The page  loads\nfast.', status: 'unverified', evidence: '' }
					]
				})
			)
		).toEqual([
			`> - The Review still asked for 2 changes after its ${termLink('Review round', 'Review rounds')}; make them on the branch, or give the Go again ([Review issues still open](#review-issues-still-open)).`,
			'> - Check by hand that #2 meets “The page loads fast”: the Review could not verify it ([Review](#review) in the Review fold).'
		]);
	});

	it('says how to hand the Feature back by what the build left on it', () => {
		const last = (handBack: LeftToAPerson['handBack']) =>
			(yourMove({ ...NOTHING, handBack, onBase: 1 }) ?? '').split('\n').at(-1);
		expect(last('needsInfo')).toBe(
			`> Then hand it back: on #1, remove \`needs-info\` and add \`factory-go\` (${termLink('Go', 'the Go')}).`
		);
		expect(last('note')).toBe(
			'> Then close #1 if the note settles it, or write a Feature for what it recommends.'
		);
		expect(last('paused')).toBe(
			`> Nothing to hand back: the run left ${termLink('Go', 'the Go')} on #1, so Nightjar goes on from the branch.`
		);
		expect(last('none')).toBe(
			`> When you want Nightjar to build again, add \`factory-go\` (${termLink('Go', 'the Go')}) on #1.`
		);
	});

	it('writes no checkbox', () => {
		const box = yourMove({ ...NOTHING, waiting: ['#4'], onBase: 1 }) ?? '';
		expect(box).not.toMatch(/\[[ x]\]/);
	});
});

describe('Your move said anew by a pass after the build', () => {
	const trip: Tripwire = { kind: 'path', file: 'package.json', content: 'a1', guard: 'check' };
	const o = { feature: '#1', signals: DEFAULT_SIGNAL_NAMES };
	const ENDED = "Nightjar's build ended at `abc1234`: 1 Tripwire held it.";
	const REST = '**#1 One escape**\n\n## Tripwires';

	it('puts the pass’s lines ahead of the build’s, and hands back needs a person, the Signal the pass puts on', () => {
		const built = yourMove({ ...NOTHING, handBack: 'needsInfo', waiting: ['#3'] }) ?? 'no box';
		const body = withYourMove(
			`${ENDED}\n\n${built}\n\n${REST}`,
			{ kind: 'tripwires', tripwires: [trip] },
			o
		);
		const box = linesOf(body);
		expect(box).toHaveLength(2);
		expect(box[0]).toContain('`package.json`');
		expect(box[1]).toContain('waited: #3');
		expect(body).toContain(
			`> Then hand it back: on #1, remove \`ready-for-human\` and add \`factory-go\` (${termLink('Go', 'the Go')}).`
		);
		expect(body).not.toContain('remove `needs-info`');
		expect(body.startsWith(`${ENDED}\n\n> [!IMPORTANT]\n> **Your move**`)).toBe(true);
		expect(body.endsWith(`\n\n${REST}`)).toBe(true);
		// the pass's line links Tripwire, the build's linked Ticket: each term once
		expect(body.match(/#term-ticket\)/g)).toHaveLength(1);
		expect(body.match(/#term-tripwire\)/g)).toHaveLength(1);
	});

	it('adds a box under the ended line of a body that has none, and finds a box Azure Repos kept without its marker', () => {
		const added = withYourMove(`${ENDED}\n\n${REST}`, { kind: 'pullChecks' }, o);
		expect(added.split('\n').slice(0, 4)).toEqual([ENDED, '', '> [!IMPORTANT]', '> **Your move**']);
		expect(linesOf(added)).toEqual([
			`> - Make the failing ${termLink('Pull checks')} green on the branch, or review the pull request yourself ([Pull checks](#pull-checks)).`
		]);
		const azure = added.replace('> [!IMPORTANT]\n', '');
		const again = withYourMove(azure, { kind: 'conflicts', base: 'main', section: true }, o);
		expect(again.match(/\*\*Your move\*\*/g)).toHaveLength(1);
		expect(linesOf(again)).toHaveLength(2);
		expect(linesOf(again)[0]).toBe(
			'> - Merge `main` into the branch and resolve the conflicts, or review the pull request yourself ([Conflicts](#conflicts)).'
		);
	});

	const FULL = `${ENDED}\n\n${yourMove({ ...NOTHING, steps: { workflow: 'release', items: ['One.', 'Two.', 'Three.', 'Four.', 'Five.'] } }) ?? ''}\n\n${REST}`;
	const counted = (body: string) =>
		/^> - (and \d+ more, .*) <!--/m.exec(body)?.[1] ?? 'no count line';

	it('puts what it left first in a full box, and counts the line it pushes out', () => {
		const once = withYourMove(FULL, { kind: 'conflicts', base: 'main', section: false }, o);
		expect(linesOf(once)).toHaveLength(6);
		expect(linesOf(once)[0]).toContain('Merge `main` into the branch');
		expect(linesOf(once)[4]).toContain('> - Four (');
		expect(counted(once)).toBe('and 1 more, under Build below.');
		const twice = withYourMove(once, { kind: 'pullChecks' }, o);
		expect(linesOf(twice)).toHaveLength(6);
		expect(linesOf(twice)[0]).toContain('Pull checks');
		expect(linesOf(twice)[1]).toContain('Merge `main`');
		expect(counted(twice)).toBe('and 2 more, under Build below.');
	});

	it('does not add an item twice, whether the box shows it or counts it', () => {
		const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((f): Tripwire => ({
			kind: 'path',
			file: `${f}.json`,
			content: 'x',
			guard: 'repo'
		}));
		const built = `${ENDED}\n\n${yourMove({ ...NOTHING, tripwires: files }) ?? ''}\n\n${REST}`;
		expect(counted(built)).toBe('and 2 more, under Build below.');
		// g.json was counted, and b.json was in view: both move to the front, once
		const again = withYourMove(
			built,
			{ kind: 'tripwires', tripwires: [files[1], files[6]].flatMap((t) => (t ? [t] : [])) },
			o
		);
		expect(linesOf(again).slice(0, 3).join('\n')).toMatch(
			/`b\.json`.*\n.*`g\.json`.*\n.*`a\.json`/
		);
		expect(linesOf(again)).toHaveLength(6);
		expect(counted(again)).toBe('and 2 more, under Build below.');
		// a pass that says the same thing again leaves the box as it is
		expect(
			withYourMove(
				again,
				{ kind: 'tripwires', tripwires: [files[1], files[6]].flatMap((t) => (t ? [t] : [])) },
				o
			)
		).toBe(again);
		const asks = boxAsks(again);
		expect(files.map((t) => asks(t.file))).not.toContain(false);
		expect(asks('h.json')).toBe(false);
	});

	it('keeps the lines of a box written before this when it adds one', () => {
		const old = [
			ENDED,
			'',
			'> [!IMPORTANT]',
			'> **Your move**',
			'>',
			'> - **Tripwire**: `src/a.spec.ts:4` added `.skip(`, and no Ticket names the file; keep it or undo it ([Tripwires](#tripwires)).',
			'> - **Tripwire**: `src/a.spec.ts:9` added `.skip(`, and no Ticket names the file; keep it or undo it ([Tripwires](#tripwires)).',
			'> - Look at 2 items the Workflow’s Steps left for you ([Workflow `release`](#workflow-release)).',
			'>',
			'> Then hand it back.',
			'',
			REST
		].join('\n');
		const got = linesOf(withYourMove(old, { kind: 'pullChecks' }, o));
		expect(got[0]).toContain('Make the failing');
		expect(got.slice(1)).toEqual(linesOf(old));
	});

	it('names the Build fold beside the link when the body has one', () => {
		const fold = foldOf('build', 'Build: 1 Ticket, $3.00', ['## Built']) ?? 'no fold';
		const body = withYourMove(`${ENDED}\n\n${fold}`, { kind: 'pullChecks' }, o);
		expect(linesOf(body)[0]).toContain('([Pull checks](#pull-checks) in the Build fold).');
	});

	it('writes a line the box holds already once', () => {
		const once = withYourMove(`${ENDED}\n\n${REST}`, { kind: 'pullChecks' }, o);
		expect(linesOf(withYourMove(once, { kind: 'pullChecks' }, o))).toHaveLength(1);
	});
});

describe('the body’s Article', () => {
	// the Article that explains the body names each part Nightjar writes, by the words the body uses
	it('describes Your move and the folds in docs/articles/pull-request.md, in the body’s order', () => {
		const article = readFileSync('docs/articles/pull-request.md', 'utf8');
		const read = article.split('\n## Read the body\n')[1]?.split('\n## ')[0] ?? '';
		expect(read).not.toBe('');
		// the box, by the name it opens with, and its own section the body's lines are listed in
		expect(YOUR_MOVE).toContain('**Your move**');
		expect(read).toContain('**Your move**');
		expect(read).toContain('\n### Your move\n');
		// the visible parts, then the folds
		const parts = [
			'**Your move**',
			'**What changed**',
			'**Check these choices**',
			`**${OPEN_ISSUES}**`,
			'**Tests**',
			'**Review**',
			'**Build**'
		];
		const list = read.slice(read.indexOf('\n1. '));
		const at = parts.map((part) => list.indexOf(part));
		expect(at).not.toContain(-1);
		expect(at).toEqual([...at].sort((a, b) => a - b));
		// the fold inside the Review's, by the words its <summary> opens with
		const history = reviewSection([
			{ kind: 'review', review: { verdict: 'changes', summary: 'One.', issues: [] } },
			{ kind: 'round', round: 1, outcome: 'fixed', text: 'Fixed.', usd: 1 },
			{ kind: 'review', review: { verdict: 'approve', summary: 'Two.', issues: [] } }
		]);
		const fold = /<summary>([A-Za-z ]+) \(/.exec(history)?.[1] ?? 'no fold';
		expect(read).toContain(`**${fold}**`);
		// and what Azure Repos makes of them
		expect(read).toContain('On Azure Repos');
	});

	it('says how the box groups and limits its lines', () => {
		const article = readFileSync('docs/articles/pull-request.md', 'utf8');
		const box = article.split('\n### Your move\n')[1]?.split('\n## ')[0] ?? '';
		expect(box).toContain('one line for each file');
		expect(box).toContain('one line for each item');
		expect(box).toContain('five lines');
		expect(box).toContain('160 characters');
		expect(box).toContain('and 3 more');
	});
});
