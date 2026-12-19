import { describe, expect, it } from 'vitest';
import { termLink } from './footer.js';
import { summary, yourMove, type LeftToAPerson, type SummaryFacts } from './pull-opening.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';

// a build that left nothing to a person
const NOTHING: LeftToAPerson = {
	feature: '#1',
	signals: DEFAULT_SIGNAL_NAMES,
	handBack: 'none',
	tripwires: [],
	issues: [],
	unfixed: 0,
	unverified: [],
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
				`> - **${termLink('Tripwire')}**: the branch changed \`package.json\`, and no Ticket names it; keep it or undo it ([Tripwires](#tripwires)).`,
				'> - **Tripwire**: `src/a.spec.ts:4` added `.skip(`, and no Ticket names the file; keep it or undo it ([Tripwires](#tripwires)).',
				`> - Pick a ${termLink('Choice')} (A, B or C) for \`src/cache.ts:3\` in [its thread](https://code.example/pull/1#r1); the Review recommends **A**: Keep it.`,
				"> - Settle the Review's issue on the pull request in [the posted review](https://code.example/pull/1#review-1).",
				'>',
				`> Then hand it back: on #1, remove \`ready-for-human\` and add \`factory-go\` (${termLink('Go', 'the Go')}).`
			].join('\n')
		);
	});

	it('links an issue to the body’s Review section before the Review is posted', () => {
		const [line] = linesOf(
			yourMove({
				...NOTHING,
				issues: [{ issue: { file: 'a.ts', problem: 'Which?', fix: 'person' } }]
			})
		);
		expect(line).toBe("> - Settle the Review's issue on `a.ts` in [Review](#review).");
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
			'> - 2 tests failed on the base commit too; fix them on the base branch ([Red on the base too](#red-on-the-base-too)).',
			`> - 2 ${termLink('Ticket', 'Tickets')} waited: #4 and #5; see what each waits on ([Waiting](#waiting)).`,
			'> - Read the note the Workflow `exploration` wrote under `docs/research/` ([A note, not code](#a-note-not-code)).',
			'> - The run paused because the usage limit was reached ([Paused](#paused)).'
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
			`> - The Review still asked for 2 changes after its ${termLink('Review round', 'Review rounds')}; make them on the branch, or give the Go again ([Review](#review)).`,
			'> - Check by hand that #2 meets “The page loads fast”: the Review could not verify it ([Review](#review)).'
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

describe('the summary', () => {
	const FACTS: SummaryFacts = {
		feature: '#1',
		title: 'One escape',
		built: ['#2', '#3'],
		waiting: 0,
		head: '0123456789',
		red: null,
		onBase: 0,
		reviews: 'off',
		settled: [],
		spent: 3.95
	};
	const rowsOf = (text: string) => text.split('\n').filter((l) => /^\| [A-Z]/.test(l));

	it('is the Feature’s title, then a table of Built, Check, Review and Cost', () => {
		expect(summary(FACTS)).toBe(
			[
				'**#1 One escape**',
				'',
				'| | |',
				'|---|---|',
				'| Built | #2, #3, every Ticket |',
				'| Check | Green at `0123456` |',
				'| Review | Did not run |',
				'| Cost | $3.95 |'
			].join('\n')
		);
	});

	it('counts the Reviews and rounds, the criteria met and the issues left to a person', () => {
		const [, , review] = rowsOf(
			summary({
				...FACTS,
				reviews: [
					{ kind: 'review', review: { verdict: 'changes', summary: 'Two.', issues: [] } },
					{ kind: 'round', round: 1, outcome: 'fixed', text: 'Fixed.', usd: 1 },
					{
						kind: 'review',
						review: {
							verdict: 'changes',
							summary: 'One.',
							issues: [
								{ file: 'a.ts', problem: 'Which?', fix: 'person' },
								{ file: 'b.ts', problem: 'Settled one.', fix: 'person' }
							],
							criteria: [
								{ ticket: 2, criterion: 'a', status: 'met', evidence: '' },
								{ ticket: 2, criterion: 'b', status: 'unverified', evidence: '' }
							]
						}
					}
				],
				settled: [
					{
						problem: 'Settled one.',
						choice: { letter: 'A', label: 'Keep', consequence: 'It stays.', recommended: true },
						note: '',
						by: 'bea',
						commit: 'abc'
					}
				]
			})
		);
		expect(review).toBe(
			'| Review | Changes asked: 2 Reviews, 1 round. 1 of 2 criteria met. 1 issue left to a person. |'
		);
	});

	it('names the Tickets left waiting, a red check and Base failures', () => {
		const [built, check] = rowsOf(
			summary({
				...FACTS,
				waiting: 2,
				red: { ticket: '#3', commit: 'abcdef0123', broken: false }
			})
		);
		expect(built).toBe('| Built | #2, #3; 2 Tickets waiting |');
		expect(check).toBe('| Check | Red after #3, at `abcdef0` |');
		const [, broken] = rowsOf(
			summary({ ...FACTS, red: { ticket: '#3', commit: 'abcdef0123', broken: true } })
		);
		expect(broken).toBe('| Check | Could not run after #3, at `abcdef0` |');
		const [, base] = rowsOf(summary({ ...FACTS, onBase: 1 }));
		expect(base).toBe('| Check | Green at `0123456`, but for 1 test red on the base too |');
	});
});
