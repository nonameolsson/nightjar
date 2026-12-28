import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STEP_RANK, type Cause, type HandBackStep } from './cause.js';
import { DOCS_SITE, footer } from './footer.js';
import type { BlockedTicket } from './blocking-words.js';
import {
	blockedWords,
	contractWords,
	goRefusedWords,
	handBackCommentText,
	isOption,
	mergedClashWords,
	nextOf,
	noteWords,
	outOfReachWords,
	preflightQuestionWords,
	reviewWords,
	severalWords,
	ticketQuestionWords,
	tripwireWords,
	unclearWords,
	unusableWords,
	type BlockedFacts,
	type BuiltFacts,
	type ContractFacts,
	type HandBackWords,
	type ReviewFacts,
	type StopFacts,
	type Unusable,
	isHandBackComment
} from './hand-back.js';
import type { ContractGap } from './ticket-contract.js';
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

const ASKED = [
	{
		question: 'Should the theme be saved per device or per account?',
		recommendation: 'per device, as no account settings exist yet'
	},
	{ question: 'Which file?' }
];
// the lines that quote them, which the rules don't count
const QUOTED = [
	'1. Should the theme be saved per device or per account? *Suggested: per device, as no account settings exist yet.*',
	'2. Which file?'
];
const BEFORE = { lone: false, signals: DEFAULT_SIGNAL_NAMES } as const;
const PAID_KEY = 'It needs a paid API key that the build has no access to.';
const named = (id: string) => `#${id}`;

// the gaps a body or the Tickets together may have, each once
const EVERY_GAP: readonly ContractGap[] = [
	{ kind: 'criteria' },
	{ kind: 'emptyLine', name: 'Model' },
	{ kind: 'takes' },
	{ kind: 'ready' },
	{ kind: 'loop', tickets: ['2', '3'] }
];

// Tickets #2, #3 and on, each with one gap; a Lone issue is item 1 itself
const contract = (
	kinds: readonly 'criteria'[],
	{ lone = false }: { lone?: boolean } = {}
): ContractFacts => ({
	...BEFORE,
	lone,
	feature: '1',
	gaps: kinds.map((kind, i) => ({ on: lone ? '1' : String(i + 2), gap: { kind } })),
	name: named
});

const UNUSABLE: readonly Unusable[] = [
	{ kind: 'workflow', named: 'relaese', known: ['release', 'docs'] },
	{ kind: 'workflow', named: 'release', known: [] },
	{
		kind: 'brokenWorkflow',
		named: 'release',
		said: 'Its prompt file is missing',
		others: ['docs']
	},
	{ kind: 'base', named: '-x' },
	{ kind: 'noRepo' },
	{ kind: 'badRepo', named: 'a b' },
	{ kind: 'unseenRepo', named: 'o/gone' },
	{ kind: 'repoWithoutConfig', repo: 'o/other' },
	{ kind: 'repoConfig', repo: 'o/other', said: 'factory.json: check is missing' },
	{ kind: 'repoDiffers', repo: 'o/other', home: 'o/app', said: 'its names differ' },
	{ kind: 'sweep', id: '1' }
];

const BLOCKING_STATES: readonly BlockedTicket['state'][] = [
	'no-go',
	'queued',
	'draft',
	'waiting',
	'merged-open',
	'no-feature',
	null
];

// Feature #1's Tickets waiting on #11, a Ticket of Feature #10 with pull request #7
const blockedOn = (waits: readonly Partial<BlockedTicket>[]): BlockedFacts => ({
	...BEFORE,
	tickets: 4,
	name: named,
	waits: waits.map((over) => ({
		ticket: { id: '2', title: 'Ours' },
		blocker: '11',
		feature: over.state === 'no-feature' ? null : { id: '10', title: 'Theirs' },
		pull:
			over.state === 'draft' || over.state === 'waiting'
				? { reference: '#7', url: PULL.url }
				: null,
		state: 'draft',
		...over
	}))
});

// Every stop whose comment is laid out from its parts, in each of its forms: a stop that moves to the shape adds its rows here, and the rules below hold it.
const STOPS: readonly {
	readonly stop: string;
	readonly cause: Cause;
	readonly words: HandBackWords;
	// what a Session or a tool wrote, which the rules don't count
	readonly quoted?: readonly string[];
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
		stop: 'a Lone issue with no acceptance criteria',
		cause: 'contract',
		words: contractWords(contract(['criteria'], { lone: true }))
	},
	{
		stop: 'two Tickets with no acceptance criteria',
		cause: 'contract',
		words: contractWords(contract(['criteria', 'criteria']))
	},
	{
		stop: 'every fault of the Ticket contract at once',
		cause: 'contract',
		words: contractWords({
			...contract([]),
			gaps: EVERY_GAP.map((gap) => ({ on: '2', gap }))
		})
	},
	{
		stop: 'a Feature the Preflight says is out of reach',
		cause: 'outOfReach',
		quoted: ['it needs a paid API key that the build has no access to.'],
		words: outOfReachWords({ ...BEFORE, reason: PAID_KEY })
	},
	...UNUSABLE.map((unusable) => ({
		stop: `a line that can't be used: ${unusable.kind}`,
		cause: 'outOfReach' as const,
		quoted: ['Its prompt file is missing.', 'factory.json: check is missing.', 'its names differ.'],
		words: unusableWords(unusable, { ...BEFORE, base: 'main' })
	})),
	...BLOCKING_STATES.map((state) => ({
		stop: `a Blocking Feature: ${state ?? 'state not known'}`,
		cause: 'question' as const,
		words: blockedWords(blockedOn([{ state }]))
	})),
	{
		stop: 'three Blocking Features, each in a state of its own',
		cause: 'question',
		words: blockedWords(
			blockedOn([
				{ state: 'draft' },
				{ state: 'no-go', blocker: '20', feature: { id: '20', title: 'Another' } },
				{ state: 'no-feature', blocker: '30', feature: null }
			])
		)
	},
	...[false, true].flatMap((lone) => {
		const facts = { lone, signals: DEFAULT_SIGNAL_NAMES, feature: '#1', questions: ASKED };
		const of = lone ? 'a Lone issue' : 'a Ticket';
		return [
			{
				stop: `questions about ${of}`,
				cause: 'question' as const,
				quoted: QUOTED,
				words: ticketQuestionWords(facts)
			},
			...[0, 1, 2, 12].map((rounds) => ({
				stop: `${of} still unclear after ${String(rounds)} rounds`,
				cause: 'question' as const,
				quoted: QUOTED,
				words: unclearWords({ ...facts, rounds })
			})),
			{
				stop: `the Preflight's questions about ${lone ? 'a Lone issue' : 'a Feature'}`,
				cause: 'question' as const,
				quoted: QUOTED,
				words: preflightQuestionWords({ ...BEFORE, lone, questions: ASKED })
			}
		];
	}),
	{
		stop: 'a Go on a merged branch that clashes',
		cause: 'outOfReach',
		words: mergedClashWords({ lone: false, url: PULL.url, base: 'main' })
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
const MOVES =
	/^(Add|Answer|Change|Close|Decide|Do|Finish|Fix|Get|Make|Merge|Read|See|Settle|Split|Start|Wait)\b/;

// the approved wording's, where the word is the verb and not the term
const PLAIN_PHRASES = ['Build it yourself'];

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

	describe.each(STOPS)('$stop', ({ words, cause, quoted = [] }) => {
		const comment = handBackCommentText({ words }, cause);
		const own = [...quoted, ...PLAIN_PHRASES].reduce(
			(text, part) => text.replaceAll(part, ''),
			ownText(comment)
		);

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

		it('numbers each question it asks, and leaves them out of the Next step', () => {
			for (const [i, { question }] of (words.asked ?? []).entries()) {
				expect(comment).toContain(`\n${String(i + 1)}. ${question}`);
				expect(nextOf(words).join(' ')).not.toContain(question);
			}
		});

		it('has no Logbook line and no line that only gives the pull request', () => {
			expect(comment).not.toContain('Logbook');
			for (const line of comment.split('\n')) expect(line).not.toMatch(/^The pull request:/);
		});

		it('names a label only in the step that changes it', () => {
			const label = /`(?:ready-for-human|needs-info|factory-go)`/;
			// but for the Go a person added, which the why of a refused Go names back to them
			expect(words.move + words.why.replace('You added `factory-go`', '')).not.toMatch(label);
			for (const line of nextOf(words)) {
				if (label.test(line)) expect(line).toMatch(/(swap|add) the label/i);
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

	it('is known again as a Hand-back comment, which another comment is not', () => {
		expect(isHandBackComment(handBackCommentText({ words }, 'tripwire'))).toBe(true);
		expect(isHandBackComment(`**Next step**\n\n1. Read it.${footer('pull-request')}`)).toBe(false);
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

describe('ticketQuestionWords', () => {
	const facts = { ...BEFORE, feature: '#1', questions: ASKED };

	it('counts the questions, and names the swap on the Ticket and on its Feature', () => {
		expect(ticketQuestionWords(facts)).toEqual({
			move: 'Answer 2 questions about this Ticket',
			why: 'Nightjar has not built it yet, because the Ticket can be read in two ways.',
			asked: ASKED,
			kind: 'plain',
			lines: [
				'Reply here.',
				'Then swap the label `needs-info` for `ready-for-agent` on this Ticket, and `needs-info` for `factory-go` on Feature #1. Nightjar then builds it with your answers.'
			]
		});
	});

	it('asks a Lone issue, which is its own Feature, for one swap', () => {
		expect(ticketQuestionWords({ ...facts, lone: true }).lines[1]).toBe(
			'Then swap the label `needs-info` for `factory-go`. Nightjar then builds it with your answers.'
		);
		expect(unclearWords({ ...facts, lone: true, rounds: 2 }).lines[0]).toContain(
			'swap the labels `ready-for-human` and `needs-info` for `factory-go`.'
		);
	});

	it('numbers each question over the steps, on one line with its suggested answer', () => {
		const words = ticketQuestionWords({
			...facts,
			questions: [{ question: 'Which\nfile?', recommendation: 'marks.ts\n' }, ...ASKED.slice(1)]
		});
		expect(handBackCommentText({ words }, 'question')).toContain(
			'\n\n1. Which file? *Suggested: marks.ts.*\n2. Which file?\n\nReply here. Then swap'
		);
	});
});

describe('contractWords', () => {
	it('says what to add to a Lone issue, then the swap that has it built', () => {
		expect(contractWords(contract(['criteria'], { lone: true }))).toEqual({
			move: 'Add acceptance criteria to this issue',
			why: "Nightjar can't tell when the work is done without them, so it has built nothing.",
			kind: 'steps',
			lines: [
				'Add a heading "Acceptance criteria" with a checklist (`- [ ]`) under it.',
				'Swap the label `needs-info` for `factory-go`. Nightjar then builds the issue.'
			]
		});
	});

	it('names every Ticket a fault is on, and lists every fault when there are several', () => {
		expect(contractWords(contract(['criteria', 'criteria'])).lines[0]).toBe(
			'On each of #2 and #3, add a heading "Acceptance criteria" with a checklist (`- [ ]`) under it.'
		);
		const words = contractWords({
			...contract([]),
			gaps: [
				{ on: '2', gap: { kind: 'emptyLine', name: 'Effort' } },
				{ on: '3', gap: { kind: 'takes' } },
				{ on: '1', gap: { kind: 'noTicket' } }
			]
		});
		expect(words.move).toBe('Fix 3 things before Nightjar can build this');
		expect(words.lines).toEqual([
			'On #2, give the `**Effort:**` line a value, or remove it.',
			'On #3, change the `**Takes:**` line to a number from 1 to 4, or 2 to 4 model names.',
			'Add an open Ticket, or close the Feature if it is done.',
			'Swap the label `needs-info` for `factory-go` here. Nightjar then builds the Feature.'
		]);
	});
});

describe('outOfReachWords', () => {
	it('gives the Preflight’s reason, and both ways on', () => {
		expect(outOfReachWords({ ...BEFORE, reason: PAID_KEY })).toEqual({
			move: 'Change this Feature, or build it yourself',
			why: "Nightjar can't build it as written: it needs a paid API key that the build has no access to. Nothing is built yet.",
			kind: 'options',
			lines: [
				'**Change it:** edit the Feature, or reply here if Nightjar is wrong. Then swap the label `ready-for-human` for `factory-go`, and Nightjar looks at it again.',
				'**Build it yourself:** nothing else is needed. Nightjar leaves it alone.'
			]
		});
	});
});

describe('unusableWords', () => {
	const words = (unusable: Unusable) => unusableWords(unusable, { ...BEFORE, base: 'main' });

	it('names the line, and what to write in its place', () => {
		expect(words({ kind: 'workflow', named: 'relaese', known: ['release'] })).toEqual({
			move: 'Fix the `**Workflow:**` line',
			why: 'It names `relaese`, which `factory.json` does not have. Nothing is built yet.',
			kind: 'steps',
			lines: [
				'Write `**Workflow:** release` in its place, or remove the line.',
				'Swap the label `needs-info` for `factory-go`. Nightjar then starts building.'
			]
		});
		expect(words({ kind: 'base', named: '-x' }).lines[0]).toBe(
			'Write `**Base:** <branch>` in its place, with the branch to build on, or remove the line to build on `main`.'
		);
		expect(words({ kind: 'noRepo' }).lines[0]).toBe(
			'Write `**Repo:** owner/name` in its place, with the repo to build in.'
		);
	});
});

describe('blockedWords', () => {
	it('says to merge the Blocking Feature’s open pull request, then to swap the label', () => {
		expect(blockedWords(blockedOn([{ state: 'draft' }]))).toEqual({
			move: `Merge ${LINK} first`,
			why: `This Feature builds on #10, whose pull request ${LINK} is not merged yet. Nothing is built here so far.`,
			kind: 'steps',
			lines: [
				`Review and merge ${LINK}.`,
				'Swap the label `needs-info` for `factory-go` here. Nightjar then builds all 4 Tickets.'
			]
		});
	});

	it.each([
		['no-go', 'Add the label `factory-go` to Feature #10.'],
		['queued', 'Wait for Nightjar to build Feature #10'],
		['waiting', 'Do what the comment on Feature #10 asks'],
		['merged-open', 'Close #11 if the work there is done'],
		['no-feature', 'Get #11 built and merged, then close it.'],
		[null, 'Merge the work of #11, so that it closes.']
	] as const)('says what to do for a blocker in the state %s', (state, said) => {
		expect(blockedWords(blockedOn([{ state }])).lines[0]).toContain(said);
	});

	it('says one step for each state, naming each blocker once', () => {
		const other = { id: '20', title: 'Another' };
		const words = blockedWords(
			blockedOn([
				{ state: 'no-go' },
				{ state: 'no-go', ticket: { id: '3', title: 'Ours too' } },
				{ state: 'no-go', blocker: '20', feature: other }
			])
		);
		expect(words.move).toBe('Finish 2 things elsewhere first');
		expect(words.lines).toHaveLength(2);
		expect(words.lines[0]).toContain('Features #10 and #20');
	});
});

describe('mergedClashWords', () => {
	it('names the merged pull request and the base, and both ways on', () => {
		expect(mergedClashWords({ lone: false, url: PULL.url, base: 'main' })).toEqual({
			move: 'Close this Feature, or say what is left',
			why: `You restarted it, but its pull request ${LINK} is already merged, and the old branch no longer fits with \`main\`.`,
			kind: 'options',
			lines: [
				'**Nothing is left:** close this Feature.',
				'**Something is left:** write a new Feature for it.'
			]
		});
		expect(mergedClashWords({ lone: true, base: 'main' }).why).toContain(
			'its pull request is already merged'
		);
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
