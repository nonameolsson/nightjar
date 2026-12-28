import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STEP_RANK, type Cause, type HandBackStep } from './cause.js';
import { DOCS_SITE, footer } from './footer.js';
import {
	goRefusedWords,
	handBackCommentText,
	isOption,
	nextOf,
	noteWords,
	reviewWords,
	severalWords,
	tripwireWords,
	type BuiltFacts,
	type HandBackWords,
	type ReviewFacts,
	type StopFacts
} from './hand-back.js';
import type { Waiting } from './plan.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';
import { STATE_WORDS } from './status-note.js';
import type { Tripwire } from './tripwires.js';

const PULL = { id: 7, url: 'https://github.com/o/app/pull/7' };
const LINK = '[#7](https://github.com/o/app/pull/7)';

const built = (total: number, over: Partial<BuiltFacts> = {}): BuiltFacts => ({
	tickets: { built: total, total },
	lone: false,
	pull: PULL,
	signals: DEFAULT_SIGNAL_NAMES,
	...over
});

const guarded = (file: string): Tripwire => ({
	kind: 'path',
	file,
	content: 'abc',
	guard: 'check'
});
const skipping = (file: string): Tripwire => ({
	kind: 'pattern',
	file,
	content: 'abc',
	line: 2,
	text: "it.skip('sorts')",
	pattern: 'it.skip'
});

const CHOICES = [
	{ letter: 'A', label: 'Keep it', consequence: 'Nothing changes.', recommended: true },
	{ letter: 'B', label: 'Drop it', consequence: 'It is gone.', recommended: false }
];
const QUESTION = { fix: 'person', choices: CHOICES } as const;
const OWN = { fix: 'person' } as const;
const AGENT = { fix: 'agent' } as const;

const review = (
	issues: ReviewFacts['issues'],
	end: ReviewFacts['end'],
	atLimit = false
): ReviewFacts => ({ issues, end, atLimit });

const stopped = (over: Partial<StopFacts> = {}): StopFacts => ({
	red: null,
	check: { command: 'npm run check', branch: 'factory/1' },
	repeated: false,
	waiting: [],
	contract: [],
	loneContract: false,
	blockers: [],
	name: (id) => `#${id}`,
	...over
});
const waits = (id: string, why: string): Waiting => ({ id, title: 'A Ticket', why });

const QUESTIONS = { issues: [QUESTION, QUESTION], end: { kind: 'person' } } as const;
const GUARDED: HandBackStep = {
	cause: 'tripwire',
	tripwires: [{ file: 'package.json', content: 'abc' }]
};

// The most steps a build hands back at once: its stop, or its Workflow's note, with the Review, a Tripwire and a thrown away Feedback round.
const several = (
	causes: readonly Cause[],
	stop?: StopFacts,
	asked: Pick<ReviewFacts, 'issues' | 'end'> = QUESTIONS
) =>
	severalWords(
		{ ...built(4), review: asked, ...(stop === undefined ? {} : { stop }) },
		causes.map((cause) => (cause === 'tripwire' ? GUARDED : { cause })),
		'human'
	);

// Every stop whose comment is laid out from its parts, in each of its forms: a stop that moves to the shape adds its rows here, and the rules below hold it.
const STOPS: readonly {
	readonly stop: string;
	readonly cause: Cause;
	readonly words: HandBackWords;
}[] = [
	{
		stop: 'a guarded file',
		cause: 'tripwire',
		words: tripwireWords(built(4), [guarded('package.json')], null)
	},
	{
		stop: 'two guarded files',
		cause: 'tripwire',
		words: tripwireWords(built(4), [guarded('package.json'), guarded('eslint.config.js')], 'main')
	},
	{
		stop: 'many guarded files and a skipped test, in a build that stopped early',
		cause: 'tripwire',
		words: tripwireWords(
			built(4, { tickets: { built: 3, total: 4 } }),
			[guarded('package.json'), guarded('eslint.config.js'), skipping('src/a.spec.ts')],
			'main'
		)
	},
	{
		stop: 'a skipped test',
		cause: 'tripwire',
		words: tripwireWords(built(1, { lone: true }), [skipping('src/a.spec.ts')], 'main')
	},
	{
		stop: 'skipped tests in two files',
		cause: 'tripwire',
		words: tripwireWords(built(4), [skipping('src/a.spec.ts'), skipping('src/b.spec.ts')], null)
	},
	{
		stop: 'a question from the Review',
		cause: 'review',
		words: reviewWords(built(1), review([QUESTION], { kind: 'person' }))
	},
	{
		stop: 'questions from the Review',
		cause: 'review',
		words: reviewWords(built(5), review([QUESTION, QUESTION], { kind: 'person' }))
	},
	{
		stop: 'questions from the Review, whose picks start nothing any more',
		cause: 'review',
		words: reviewWords(built(5), review([QUESTION, QUESTION], { kind: 'person' }, true))
	},
	{
		stop: 'issues of the person’s with no answers to pick from',
		cause: 'review',
		words: reviewWords(built(5), review([QUESTION, OWN], { kind: 'person' }))
	},
	{
		stop: 'a Review that still asks for changes',
		cause: 'review',
		words: reviewWords(built(5), review([AGENT, AGENT, AGENT], { kind: 'exhausted', rounds: 3 }))
	},
	{
		stop: 'a Review that still asks for changes, one of them a question',
		cause: 'review',
		words: reviewWords(built(5), review([AGENT, QUESTION], { kind: 'exhausted', rounds: 3 }))
	},
	{
		stop: 'a Review whose fix was thrown away, one of its issues a question',
		cause: 'review',
		words: reviewWords(built(5), review([AGENT, QUESTION], { kind: 'failed' }))
	},
	{ stop: 'a note to read', cause: 'note', words: noteWords({ lone: false, pull: PULL }) },
	{
		stop: 'a note to read, of a Lone issue',
		cause: 'note',
		words: noteWords({ lone: true, pull: PULL })
	},
	{
		stop: 'several steps: a question and a guarded file',
		cause: 'review',
		words: several(['review', 'tripwire'])
	},
	{
		stop: 'several steps: the most a finished build asks',
		cause: 'review',
		words: several(['review', 'tripwire', 'changes', 'note'])
	},
	{
		stop: 'several steps: a Review that still asks for changes, and a note',
		cause: 'review',
		words: several(['review', 'note'], undefined, {
			issues: [AGENT, QUESTION, AGENT],
			end: { kind: 'exhausted', rounds: 3 }
		})
	},
	{
		stop: 'several steps: a red check, a guarded file and feedback',
		cause: 'tripwire',
		words: several(['tripwire', 'check', 'changes'], stopped({ red: { broken: false } }))
	},
	{
		stop: 'several steps: a check that could not run',
		cause: 'tripwire',
		words: several(['tripwire', 'machine'], stopped({ red: { broken: true } }))
	},
	{
		stop: 'several steps: Tickets that keep failing',
		cause: 'tripwire',
		words: several(['tripwire', 'machine'], stopped({ repeated: true }))
	},
	{
		stop: 'several steps: Tickets left for a person, for every reason',
		cause: 'tripwire',
		words: several(
			['tripwire', 'question'],
			stopped({
				waiting: [
					waits('2', 'needs info'),
					waits('3', 'needs a person'),
					waits('4', 'not marked ready')
				],
				contract: ['2'],
				blockers: [{ id: '10', feature: true }]
			})
		)
	},
	{
		stop: 'several steps: a Lone issue that fails the Ticket contract',
		cause: 'tripwire',
		words: several(['tripwire', 'contract'], stopped({ loneContract: true }))
	},
	{
		stop: 'a Go while a question is open',
		cause: 'review',
		words: goRefusedWords(built(5), [{ cause: 'review', questions: 1 }])
	},
	{
		stop: 'a Go while questions and guarded files are open',
		cause: 'review',
		words: goRefusedWords(built(5), [
			{ cause: 'review', questions: 2 },
			{ cause: 'tripwire', files: ['a.json', 'b.json', 'c.json'] }
		])
	}
];

// The most words of Nightjar's own a comment holds (docs/adr/0073).
const MOST_WORDS = 80;

// the terms of Nightjar's a comment may use
const ALLOWED = new Set(['Feature', 'Ticket', 'Review']);
const GLOSSARY = readFileSync(new URL('../GLOSSARY.md', import.meta.url), 'utf8');
const TERMS = [...GLOSSARY.matchAll(/^\*\*([^*]+)\*\*:/gm)]
	.map((m) => m[1] ?? '')
	.filter((t) => !ALLOWED.has(t));
// a term of one word is told from the plain word by its capital, one of several words by the words
const usesTerm = (text: string, term: string) =>
	new RegExp(`(?<![\\p{L}-])${term}s?(?![\\p{L}-])`, term.includes(' ') ? 'iu' : 'u').test(text);

// how a headline that is a move opens; a new stop may add its verb
const MOVES = /^(Answer|Decide|Do|Finish|Read|Settle)\b/;

// Nightjar's own text: the comment with its closing link and footer, the folded Details and the names put in (a file, a label, a link's words) taken out.
function ownText(comment: string): string {
	const [body = ''] = comment.split('\n\n[Why Nightjar stops for this]');
	return body
		.replaceAll(/<details>[\s\S]*?<\/details>/g, '')
		.replaceAll(/`[^`]*`/g, '')
		.replaceAll(/\[[^\]]*\]\([^)]*\)/g, '');
}
const wordsOf = (text: string) => text.split(/\s+/).filter((w) => /\p{L}/u.test(w));

describe('the wording rules of a Hand-back comment', () => {
	it('reads the terms from the glossary', () => {
		expect(TERMS).toEqual(expect.arrayContaining(['Tripwire', 'Go', 'Review round', 'Choice']));
		expect(usesTerm('A Tripwire holds it', 'Tripwire')).toBe(true);
		expect(usesTerm('after 3 Review rounds', 'Review round')).toBe(true);
		expect(usesTerm('the choices only you can make', 'Choice')).toBe(false);
	});

	describe.each(STOPS)('$stop', ({ words, cause }) => {
		const comment = handBackCommentText({ words }, cause);
		const own = ownText(comment);

		it(`holds at most ${String(MOST_WORDS)} words of Nightjar's own`, () => {
			expect(wordsOf(own).length, own).toBeLessThanOrEqual(MOST_WORDS);
		});

		it('uses only Feature, Ticket and Review of Nightjar’s terms', () => {
			expect(
				TERMS.filter((t) => usesTerm(own, t)),
				own
			).toEqual([]);
		});

		it('has a headline that is a move, with no state word', () => {
			expect(words.move).toMatch(MOVES);
			expect(comment.split('\n')[0]).toBe(`**${words.move}**`);
			for (const state of Object.values(STATE_WORDS)) expect(words.move).not.toContain(state);
		});

		it('asks at least one step', () => {
			expect(words.lines.length).toBeGreaterThan(0);
			expect(nextOf(words)).toEqual(expect.arrayContaining([...words.lines]));
		});

		it('has no Logbook line and no line that only gives the pull request', () => {
			expect(comment).not.toContain('Logbook');
			for (const line of comment.split('\n')) expect(line).not.toMatch(/^The pull request:/);
		});

		it('names a label only in the step that changes it', () => {
			const label = /`(?:ready-for-human|factory-go)`/;
			// but for the Go a person added, which the why of a refused Go names back to them
			expect(words.move + words.why.replace('You added `factory-go`', '')).not.toMatch(label);
			for (const line of nextOf(words)) {
				if (label.test(line)) expect(line).toMatch(/swap the label/i);
			}
		});
	});
});

describe('handBackCommentText', () => {
	const words: HandBackWords = {
		move: 'Decide: keep it',
		why: 'It stopped.',
		kind: 'options',
		lines: ['**Keep it:** merge.', '**Undo it:** revert.']
	};
	const end = `[Why Nightjar stops for this](${DOCS_SITE}/pull-request/)${footer('pull-request')}`;

	it('lays out the move, why, the options, then one link to the Cause’s Article and the footer', () => {
		expect(handBackCommentText({ words }, 'tripwire')).toBe(
			`**Decide: keep it**\n\nIt stopped.\n\n- **Keep it:** merge.\n- **Undo it:** revert.\n\n${end}`
		);
	});

	it('numbers steps, and says what else the person may do after them', () => {
		const steps = { ...words, kind: 'steps', lines: ['Read it.', 'Reply.'], after: 'Or merge it.' };
		expect(handBackCommentText({ words: { ...steps, kind: 'steps' } }, 'review')).toBe(
			`**Decide: keep it**\n\nIt stopped.\n\n1. Read it.\n2. Reply.\n\nOr merge it.\n\n${end}`
		);
	});

	it('opens with the hidden mark on its own line, then the @mention', () => {
		const text = handBackCommentText({ mark: '<!-- m -->', mention: 'ann', words }, 'tripwire');
		expect(text.split('\n').slice(0, 2)).toEqual(['<!-- m -->', '@ann **Decide: keep it**']);
	});
});

describe('isOption', () => {
	it('tells an option from a step', () => {
		expect(isOption(`**Keep it:** review and merge ${LINK}.`)).toBe(true);
		expect(isOption('Read the questions.')).toBe(false);
	});
});

describe('tripwireWords', () => {
	it('names one file, and what keeping and undoing its change lead to', () => {
		expect(tripwireWords(built(4), [guarded('package.json')], null)).toEqual({
			move: 'Decide: keep or undo the change to `package.json`',
			why: 'All 4 Tickets are built and the check passes. Nightjar stopped because no Ticket asked for this change, and a change to this file can weaken the checks.',
			kind: 'options',
			lines: [
				`**Keep it:** review and merge ${LINK}. Nothing else is needed.`,
				'**Undo it:** revert the file on the branch, then swap the label `ready-for-human` for `factory-go`. Nightjar then continues from there.'
			]
		});
	});

	it('names two files, counts more, and counts a file with two changes once', () => {
		const move = (found: readonly Tripwire[]) => tripwireWords(built(4), found, null).move;
		const [a, b, c] = [guarded('a.json'), guarded('b.json'), skipping('c.spec.ts')];
		expect(move([a, b])).toBe('Decide: keep or undo the changes to `a.json` and `b.json`');
		expect(move([a, b, c])).toBe('Decide: keep or undo the changes to 3 files');
		expect(move([a, a])).toBe('Decide: keep or undo the change to `a.json`');
	});

	it('says to take out an added line that skips a test, not to revert its file', () => {
		const words = tripwireWords(built(4), [skipping('src/a.spec.ts')], null);
		expect(words.why).toContain('which skips a test or quiets a check.');
		expect(words.lines[1]).toContain('take the added lines out of the file on the branch');
	});

	it('counts the Tickets as the build left them, and none of a Lone issue', () => {
		const why = (facts: BuiltFacts) => tripwireWords(facts, [guarded('a.json')], null).why;
		expect(why(built(1))).toMatch(/^The Ticket is built and/);
		expect(why(built(2))).toMatch(/^Both Tickets are built and/);
		expect(why(built(4, { tickets: { built: 3, total: 4 } }))).toMatch(
			/^3 of 4 Tickets are built and/
		);
		expect(why(built(1, { lone: true }))).toBe(
			'The issue is built and the check passes. Nightjar stopped because the issue did not ask for this change, and a change to this file can weaken the checks.'
		);
	});

	it('uses the repo’s own label names', () => {
		const signals = { ...DEFAULT_SIGNAL_NAMES, human: 'over to you', go: 'build it' };
		expect(tripwireWords(built(4, { signals }), [guarded('a.json')], null).lines[1]).toContain(
			'swap the label `over to you` for `build it`'
		);
	});
});

describe('reviewWords', () => {
	it('asks for a pick on each question', () => {
		expect(reviewWords(built(5), review([QUESTION, QUESTION], { kind: 'person' }))).toMatchObject({
			move: 'Answer 2 questions from the Review',
			why: 'All 5 Tickets are built. The Review found two choices that only you can make.',
			kind: 'steps',
			lines: [
				`Read the questions in ${LINK} and reply to each with its number and your pick, such as \`1 A\`.`,
				'Nightjar then makes the changes you picked, the next time it runs.'
			],
			after: 'Happy with the code as it is? Merge the pull request instead.'
		});
	});

	it('gives both sides of issues Nightjar could not fix', () => {
		const words = reviewWords(
			built(5),
			review([AGENT, AGENT, AGENT], { kind: 'exhausted', rounds: 3 })
		);
		expect(words).toEqual({
			move: 'Settle 3 issues the Review found',
			why: 'All 5 Tickets are built. Nightjar tried 3 times to fix what the Review found, and these issues are left. The Review can be wrong.',
			kind: 'options',
			lines: [
				`**You disagree with them:** merge ${LINK}. Nothing else is needed.`,
				'**You agree:** fix them on the branch and merge, or swap the label `ready-for-human` for `factory-go` to let Nightjar try again.'
			]
		});
	});

	it('says once for one try, and no count for none', () => {
		const why = (rounds: number) =>
			reviewWords(built(5), review([AGENT], { kind: 'exhausted', rounds })).why;
		expect(why(1)).toContain('Nightjar tried once to fix');
		expect(why(0)).toContain('The Review found problems, and this issue is left.');
	});

	it('says how to answer a question that is left beside issues Nightjar could not fix', () => {
		expect(reviewWords(built(5), review([AGENT, QUESTION], { kind: 'failed' })).lines.at(-1)).toBe(
			`**If one is a question:** first reply in ${LINK} with your pick, such as \`1 A\`.`
		);
	});
});

describe('severalWords', () => {
	it('lists each step in the order given, says what to do, then how to restart', () => {
		const words = severalWords(
			{ ...built(5), review: { issues: [QUESTION], end: { kind: 'person' } } },
			[{ cause: 'review' }, GUARDED],
			'human'
		);
		expect(words).toEqual({
			move: 'Do 2 things before Nightjar can go on',
			why: `All 5 Tickets are built, and the pull request is ${LINK}.`,
			kind: 'steps',
			lines: [
				"**Answer the Review's question** in the pull request. Your answer can change the code, so do this first.",
				'**Keep or undo the change to `package.json`.** No Ticket asked for it.'
			],
			after:
				'Then swap the label `ready-for-human` for `factory-go`. Nightjar then continues with your answers.'
		});
	});

	it('swaps the label the Feature is handed back with, and asks for no answers where there are none', () => {
		const words = severalWords(
			{ ...built(4), stop: stopped({ red: { broken: false } }) },
			[GUARDED, { cause: 'check' }],
			'needsInfo'
		);
		expect(words.after).toBe(
			'Then swap the label `needs-info` for `factory-go`. Nightjar then continues from there.'
		);
		expect(words.lines[1]).toBe(
			'**Make the check pass.** Run `npm run check` on `factory/1`, fix what fails, and push.'
		);
	});

	it('names the Tickets a stop left, with the labels each carries', () => {
		const line = (waiting: Waiting[]) =>
			severalWords(
				{ ...built(4), stop: stopped({ waiting }) },
				[{ cause: 'question' }],
				'needsInfo'
			).lines[0];
		expect(line([waits('2', 'needs info')])).toBe(
			'**Do what the comment on Ticket #2 asks.** Then swap the label `needs-info` there for `ready-for-agent`.'
		);
		expect(line([waits('2', 'needs info'), waits('3', 'needs a person')])).toBe(
			'**Do what the comments on Tickets #2 and #3 ask.** Then swap the label `needs-info` or `ready-for-human` there for `ready-for-agent`.'
		);
		expect(line([waits('4', 'not marked ready')])).toBe(
			'**Add `ready-for-agent` to Ticket #4, or take it out of the Feature.**'
		);
		expect(line([waits('5', 'not reached')])).toBe(
			'**Nothing to do for Ticket #5.** Nightjar builds it once you restart.'
		);
	});

	it('has a line for every Cause', () => {
		for (const cause of STEP_RANK) {
			const [line] = severalWords(built(4), [{ cause }], 'human').lines;
			expect(line, cause).toMatch(/^\*\*[^*]+\*\*/);
		}
	});
});

describe('goRefusedWords', () => {
	it('names each open step, says nothing was started or spent, and ends on the swap', () => {
		expect(goRefusedWords(built(5), [{ cause: 'review', questions: 1 }])).toEqual({
			move: 'Finish 1 step before you restart this',
			why: 'You added `factory-go`, but Nightjar still needs your answer to a question. It started nothing, and nothing was spent.',
			kind: 'steps',
			lines: [
				`Answer the Review's question in ${LINK}.`,
				'Swap the label `ready-for-human` for `factory-go`. Nightjar then continues.'
			]
		});
	});
});

describe('noteWords', () => {
	it('says what to do with the report, and that work needs a new Feature', () => {
		expect(noteWords({ lone: false, pull: PULL })).toEqual({
			move: `Read the report in ${LINK}`,
			why: 'This Feature asked for findings, not code, and they are ready.',
			kind: 'options',
			lines: [
				'**Keep the report:** merge the pull request.',
				"**Don't keep it:** close the pull request and this Feature."
			],
			after: 'If the report calls for work, write a new Feature for it.'
		});
	});
});
