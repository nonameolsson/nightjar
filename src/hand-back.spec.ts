import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CAUSES, STEP_RANK, type Cause, type HandBackStep } from './cause.js';
import { DOCS_SITE, footer } from './footer.js';
import type { BlockedTicket } from './blocking-words.js';
import {
	blockedWords,
	branchMovedWords,
	besideWords,
	conflictWords,
	contractWords,
	feedbackLimitWords,
	goRefusedWords,
	handBackCommentText,
	isOption,
	mergedClashWords,
	nextOf,
	noteWords,
	outOfReachWords,
	preflightQuestionWords,
	pullChecksWords,
	reviewWords,
	secretFoundWords,
	severalWords,
	thrownAwayWords,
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
	isHandBackComment,
	faultWords,
	passingWords,
	redCheckWords,
	setupWords,
	strandedWords,
	questionsNote,
	ticketsWords,
	unfoldedDetails,
	alsoAsked,
	withAlso,
	type TicketsFacts
} from './hand-back.js';
import {
	CLAIMED,
	contractWhy,
	UNCHANGED,
	type HandedKind,
	type LeftTicket
} from './handed-tickets.js';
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
	waiting: [],
	handed: [],
	waits: [],
	name: (id) => `#${id}`,
	...over
});
const waits = (id: string, why: string): Waiting => ({ id, title: 'A Ticket', why });

// what each kind of hand-back records in the Logbook
const REASONS: Readonly<Record<HandedKind, string>> = {
	budget: 'it ran past 60 minutes',
	passing: 'the service was overloaded',
	lasting: 'the login is rejected',
	unchanged: UNCHANGED,
	claimed: CLAIMED,
	contract: contractWhy(['It has no list.']),
	question: 'it asked 2 questions, round 1',
	unclear: 'still unclear after 2 question rounds, so a person builds it'
};
const KINDS = Object.keys(REASONS).filter((k): k is HandedKind => Object.hasOwn(REASONS, k));
const handedFor = (id: string, kind: HandedKind, over: Partial<LeftTicket> = {}): LeftTicket => ({
	id,
	kind,
	why: REASONS[kind],
	cause: 'unknown',
	branch: `factory/1-attempt-${id}`,
	...(kind === 'question' || kind === 'unclear' ? { link: `${PULL.url}#${id}` } : {}),
	...(kind === 'contract' ? { gaps: [{ kind: 'criteria' }] } : {}),
	...over
});
// a run that built 3 Tickets and handed `handed` back
const handedBack = (handed: readonly LeftTicket[], lone = false): TicketsFacts => ({
	...stopped({
		handed,
		waiting: handed.map((h) => waits(h.id, h.kind === 'unclear' ? 'needs a person' : 'needs info'))
	}),
	tickets: lone ? { built: 0, total: 1 } : { built: 3, total: 3 + handed.length },
	lone,
	signals: DEFAULT_SIGNAL_NAMES
});

// what a run that ends on a fault or a refused push asks for the Ticket it handed back before
const ALSO = alsoAsked(handedBack([handedFor('4', 'budget')]));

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

const handedStop = (handed: readonly LeftTicket[]) => stopped(handedBack(handed));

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

const SITE = { check: 'CI / site', job: 'site' };
const SPOTS = [
	{ file: 'config.ts', line: 12 },
	{ file: '.env', line: null }
];

interface Row {
	readonly stop: string;
	readonly words: HandBackWords;
	// what a Session or a tool wrote, which the rules don't count
	readonly quoted?: readonly string[];
}

// a check that stopped the build after Ticket #4 of 4, its fourth not built
const redCheck = ({
	of,
	failing = 0,
	broken = false,
	rounds = 3,
	fixStop,
	asks = false
}: {
	readonly of: string;
	readonly failing?: number;
	readonly broken?: boolean;
	readonly rounds?: number;
	readonly fixStop?: Parameters<typeof redCheckWords>[0]['fixStop'];
	readonly asks?: boolean;
}): Row => ({
	stop: `a red check ${of}`,
	words: redCheckWords({
		...built(4, { tickets: { built: 3, total: 4 } }),
		stop: {
			...stopped({
				waiting: [waits('5', asks ? 'needs info' : 'not reached')],
				handed: asks ? [handedFor('5', 'budget')] : []
			}),
			red: { broken, failing }
		},
		ticket: '#4',
		rounds,
		...(fixStop === undefined ? {} : { fixStop })
	})
});

const fault = (cause: Cause): Row => ({
	stop: `a fault whose Cause is ${cause}`,
	quoted: ['the disk is full.'],
	words: faultWords({
		signals: DEFAULT_SIGNAL_NAMES,
		where: 'while building Ticket #2',
		reason: 'the disk is full',
		output: 'df: /work 100%'
	})
});

// A row for every Cause, typed by it, so a Cause added without one does not compile.
const BY_CAUSE: Readonly<Record<Cause, Row>> = {
	question: {
		stop: 'a Ticket that waits on the person with no record of why',
		words: ticketsWords({ ...handedBack([]), waiting: [waits('4', 'needs info')] })
	},
	outOfReach: {
		stop: 'a Feature the Preflight says is out of reach',
		quoted: ['it needs a paid API key that the build has no access to.'],
		words: outOfReachWords({ ...BEFORE, reason: PAID_KEY })
	},
	contract: {
		stop: 'a Lone issue with no acceptance criteria',
		words: contractWords(contract(['criteria'], { lone: true }))
	},
	review: {
		stop: 'a question from the Review',
		words: reviewWords(built(1), review([QUESTION], { kind: 'person' }))
	},
	check: redCheck({ of: 'with failing tests', failing: 2 }),
	pullChecks: {
		stop: 'one red Pull check',
		words: pullChecksWords({ ...built(4), failed: [SITE], tried: 3 })
	},
	conflict: {
		stop: 'a person’s push while Nightjar worked',
		words: branchMovedWords({ side: 'factory/1-a-attempt-push', signals: DEFAULT_SIGNAL_NAMES })
	},
	changes: {
		stop: 'feedback that was not answered, 1 left',
		words: thrownAwayWords({ ...built(4), left: 1 })
	},
	note: { stop: 'a note to read', words: noteWords({ lone: false, pull: PULL }) },
	machine: {
		stop: 'a failed setup',
		words: setupWords({
			signals: DEFAULT_SIGNAL_NAMES,
			command: 'npm ci',
			built: 0,
			output: 'npm ERR! network'
		})
	},
	passing: {
		stop: 'passing faults that ran out of tries after a Ticket was handed back',
		words: withAlso(passingWords({ signals: DEFAULT_SIGNAL_NAMES, tries: 3, also: true }), ALSO)
	},
	stranded: {
		stop: 'an interrupted run that handed a Ticket back',
		words: strandedWords(handedBack([handedFor('4', 'budget')]))
	},
	tripwire: {
		stop: 'a guarded file',
		words: tripwireWords(built(4), [guarded('package.json')], null)
	},
	secretFound: {
		stop: 'a secret found after a Ticket was handed back',
		words: withAlso(
			secretFoundWords({
				host: 'GitHub',
				spots: [{ file: 'config.ts', line: 12 }],
				branch: 'factory/1',
				signals: DEFAULT_SIGNAL_NAMES
			}),
			ALSO
		)
	},
	unknown: fault('unknown')
};

// Every stop whose comment is laid out from its parts, in each of its forms: a stop that moves to the shape adds its rows here, and the rules below hold it.
const STOPS: readonly (Row & { readonly cause: Cause })[] = [
	...CAUSES.map((cause) => ({ cause, ...BY_CAUSE[cause] })),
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
		words: several(
			['tripwire', 'machine'],
			handedStop(['2', '3', '4'].map((id) => handedFor(id, 'lasting')))
		)
	},
	...[false, true].flatMap((lone) =>
		KINDS.map((kind) => ({
			stop: `${lone ? 'a Lone issue' : 'a Ticket'} handed back: ${kind}`,
			cause: 'unknown' as const,
			words: ticketsWords(handedBack([handedFor('4', kind)], lone))
		}))
	),
	...KINDS.map((kind) => ({
		stop: `two Tickets handed back: ${kind}`,
		cause: 'unknown' as const,
		words: ticketsWords(handedBack([handedFor('4', kind), handedFor('5', kind)]))
	})),
	{
		stop: 'Tickets handed back for three reasons',
		cause: 'question',
		words: ticketsWords(
			handedBack([handedFor('4', 'budget'), handedFor('5', 'question'), handedFor('6', 'lasting')])
		)
	},
	{
		stop: 'a Ticket not marked ready',
		cause: 'question',
		words: ticketsWords({ ...handedBack([]), waiting: [waits('4', 'not marked ready')] })
	},
	{
		stop: 'Tickets the run did not reach',
		cause: 'question',
		words: ticketsWords({ ...handedBack([]), waiting: [waits('4', 'not reached')] })
	},
	{ stop: 'no Ticket left', cause: 'question', words: ticketsWords(handedBack([])) },
	{
		stop: 'a Ticket that waits on a Blocking Feature',
		cause: 'question',
		words: ticketsWords({
			...handedBack([]),
			waiting: [{ ...waits('4', 'blocked by'), blocker: '11', outside: true }],
			waits: blockedOn([{ state: 'draft' }]).waits
		})
	},
	{
		stop: 'a fault after a Ticket was handed back',
		cause: 'unknown',
		words: withAlso(
			faultWords({
				signals: DEFAULT_SIGNAL_NAMES,
				where: 'while building Ticket #5',
				reason: 'the disk is full'
			}),
			ALSO
		)
	},
	{
		stop: 'a branch that moved after a Ticket was handed back',
		cause: 'conflict',
		words: withAlso(
			branchMovedWords({ side: 'factory/1-side', signals: DEFAULT_SIGNAL_NAMES }),
			ALSO
		)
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
				handed: [handedFor('2', 'contract'), handedFor('3', 'question')]
			})
		)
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
		stop: 'several red Pull checks, with no fix tried',
		cause: 'pullChecks',
		words: pullChecksWords({
			...built(4),
			failed: [SITE, { check: 'ci/status', job: '' }],
			tried: 0
		})
	},
	...[false, true].flatMap((atLimit) =>
		[false, true].map((clean) => ({
			stop: `a merge conflict${atLimit ? ' past the last fix' : ''}${clean ? ' that merges cleanly' : ''}`,
			cause: 'conflict' as const,
			words: conflictWords({
				pull: PULL,
				base: 'main',
				tried: 3,
				atLimit,
				clean,
				side: 'factory/1-a-attempt-conflicts'
			})
		}))
	),
	{
		stop: 'a Conflict fix that gave up on a draft that already waits',
		cause: 'review',
		words: besideWords(
			conflictWords({
				pull: PULL,
				base: 'main',
				tried: 1,
				atLimit: false,
				clean: false,
				side: 'factory/1-a-attempt-conflicts'
			}),
			[
				{ cause: 'review', name: 'Pick a Choice', fromFix: false },
				{ cause: 'conflict', name: 'Resolve the conflict', fromFix: true }
			],
			{ pull: PULL, signals: DEFAULT_SIGNAL_NAMES }
		)
	},
	{
		stop: 'a Conflict fix that set off a Tripwire on a draft one already holds',
		cause: 'tripwire',
		words: besideWords(
			tripwireWords(built(4), [guarded('package.json')], 'main'),
			[{ cause: 'tripwire', name: 'Keep or undo `package.json`', fromFix: false }],
			{ pull: PULL, signals: DEFAULT_SIGNAL_NAMES }
		)
	},
	{
		stop: 'feedback that was not answered, 3 left',
		cause: 'changes',
		words: thrownAwayWords({ ...built(4), left: 3 })
	},
	...[0, 1, 5].flatMap((limit) =>
		[false, true].map((picks) => ({
			stop: `${picks ? 'picks' : 'a request for changes'} past a limit of ${String(limit)}`,
			cause: 'changes' as const,
			words: feedbackLimitWords({ ...built(4), limit, picks })
		}))
	),
	...[SPOTS.slice(0, 1), SPOTS, SPOTS.slice(1), []].map((spots) => ({
		stop: `a secret in ${String(spots.length)} places, ${spots[0]?.line === null ? 'no line' : 'by line'}`,
		cause: 'secretFound' as const,
		words: secretFoundWords({
			host: 'GitHub',
			spots,
			branch: 'factory/1-a',
			signals: DEFAULT_SIGNAL_NAMES
		})
	})),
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
	},
	...[
		{ of: 'with no test named' },
		{ of: 'that could not run', broken: true, rounds: 0 },
		{
			of: 'at its money limit',
			fixStop: { cause: 'money cap', rounds: 1, limit: 3, spent: 4, cap: 4.5 } as const
		},
		{
			of: 'that fails the same way',
			fixStop: { cause: 'same failure', rounds: 1, limit: 3, spent: 4, cap: 15 } as const
		},
		{ of: 'with a Ticket that asks', asks: true }
	].map((of) => ({
		cause: of.broken === true ? ('machine' as const) : ('check' as const),
		...redCheck(of)
	})),
	{
		stop: 'a setup that failed when it ran again',
		cause: 'machine',
		words: setupWords({
			signals: DEFAULT_SIGNAL_NAMES,
			command: 'npm ci',
			folder: '/w/app/factory/1-a',
			again: 'a lock file, `.nvmrc` or `mise.toml` had changed after it last ran',
			built: 2,
			output: ''
		})
	},
	...[{}, { tries: 3 }, { revisit: true }].map((of) => ({
		stop: `a passing fault ${JSON.stringify(of)}`,
		cause: 'passing' as const,
		words: passingWords({ signals: DEFAULT_SIGNAL_NAMES, ...of })
	})),
	{ cause: 'machine', ...fault('machine') },
	...[built(4), built(4, { tickets: { built: 0, total: 0 } }), built(1, { lone: true })].map(
		(facts) => ({
			stop: `a Stranded Feature, ${String(facts.tickets.total)} Tickets${facts.lone ? ', Lone' : ''}`,
			cause: 'stranded' as const,
			words: strandedWords({ ...stopped(), ...facts })
		})
	)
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
	/^(Add|Answer|Change|Choose|Close|Decide|Do|Finish|Fix|Get|Let|Make|Merge|Read|Remove|Reply|Resolve|Restart|Say|See|Settle|Split|Start|Wait)\b/;

// the approved wording's, where the words are plain English and not the term
const PLAIN_PHRASES = ['Build it yourself', 'has already done'];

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
				if (label.test(line)) expect(line).toMatch(/(swap|add|remove) the label/i);
			}
		});
	});
});

describe('the Details of a Hand-back comment', () => {
	const output = Array.from({ length: 40 }, (_, i) => `line ${String(i + 1)}`).join('\n');
	const words = setupWords({
		signals: DEFAULT_SIGNAL_NAMES,
		command: 'npm ci',
		built: 0,
		output
	});
	const comment = handBackCommentText({ words }, 'machine');

	it('folds at most the last 15 lines of output, before the closing link', () => {
		const block =
			/<details>\n<summary>Details<\/summary>\n\n```\n([\s\S]*?)\n```\n\n<\/details>\n\n\[Why/.exec(
				comment
			)?.[1] ?? '';
		expect(block.split('\n').length).toBeLessThanOrEqual(15);
		expect(block).toContain('line 40');
		expect(block).not.toContain('line 1\n');
	});

	it('comes last under a plain heading, above the footer, on a Tracker that can’t fold', () => {
		const plain = unfoldedDetails(comment);
		expect(plain).not.toContain('<details>');
		expect(plain).not.toContain('</details>');
		expect(plain.indexOf('**Details**')).toBeGreaterThan(plain.indexOf('[Why Nightjar stops'));
		expect(plain.indexOf('**Details**')).toBeLessThan(plain.indexOf('\n\n---\n'));
		expect(plain).toContain('line 40');
		expect(plain.endsWith(footer('troubleshooting'))).toBe(true);
	});

	it('leaves a comment with no Details as it is', () => {
		const bare = handBackCommentText(
			{ words: passingWords({ signals: DEFAULT_SIGNAL_NAMES }) },
			'passing'
		);
		expect(unfoldedDetails(bare)).toBe(bare);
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

describe('ticketsWords', () => {
	it('names the Ticket, why, the other Tickets, its attempt branch, and each swap with what it leads to', () => {
		const words = ticketsWords(handedBack([handedFor('4', 'budget')]));
		expect(words).toEqual({
			move: 'Make Ticket #4 smaller, or let Nightjar try again',
			why: 'Nightjar worked on it for 60 minutes, its time limit, and did not finish. The other 3 Tickets are built. The unfinished work is saved on the local branch `factory/1-attempt-4`.',
			kind: 'steps',
			lines: [
				'Split the Ticket or make it clearer. Skip this if you only want another try.',
				'On #4, swap the label `needs-info` for `ready-for-agent`.',
				'Here, swap the label `needs-info` for `factory-go`. Nightjar then continues from the branch.'
			]
		});
	});

	it('names Tickets that failed for one reason together, with the reason once', () => {
		const words = ticketsWords(
			handedBack([handedFor('4', 'lasting'), handedFor('5', 'lasting'), handedFor('6', 'lasting')])
		);
		expect(words.move).toBe('Fix what stopped Tickets #4, #5 and #6');
		const comment = handBackCommentText({ words }, 'machine');
		expect(comment.split('the login is rejected')).toHaveLength(2);
		expect(comment).toContain('On each of #4, #5 and #6, swap the label');
	});

	it('lists one thing for each reason, and links the Ticket its questions are on', () => {
		const words = ticketsWords(handedBack([handedFor('4', 'budget'), handedFor('5', 'question')]));
		expect(words.move).toBe('Do 2 things before Nightjar can go on');
		expect(words.lines.slice(0, 2)).toEqual([
			'Make Ticket #4 smaller or clearer, as Nightjar reached its time limit on it. Saved work: `factory/1-attempt-4`.',
			`Answer the questions on Ticket [#5](${PULL.url}#5). Saved work: \`factory/1-attempt-5\`.`
		]);
	});

	it('asks a Lone issue for one swap, as it is its own Ticket', () => {
		const words = ticketsWords(handedBack([handedFor('1', 'budget')], true));
		expect(words.move).toBe('Make this issue smaller, or let Nightjar try again');
		expect(words.lines.at(-1)).toMatch(/^Swap the label `needs-info` for `factory-go`\./);
		expect(words.lines.join(' ')).not.toContain('ready-for-agent');
	});

	it('asks beside another stop only for the Tickets whose hand-back is known, and for the feedback a round left', () => {
		const left = handedBack([handedFor('4', 'budget')]);
		const facts = { ...left, waiting: [...left.waiting, waits('5', 'not reached')] };
		const thrown = thrownAwayWords({ pull: PULL, signals: DEFAULT_SIGNAL_NAMES, left: 1 });
		expect(alsoAsked(facts, thrown)).toEqual([
			'Make Ticket #4 smaller or clearer, as Nightjar reached its time limit on it. Saved work: `factory/1-attempt-4`.',
			'On #4, swap the label `needs-info` for `ready-for-agent`.',
			`Reply to 1 comment on ${LINK}, as Nightjar's change for it was thrown away.`
		]);
		expect(alsoAsked(handedBack([]))).toEqual([]);
	});

	it('says nothing is wrong with the Feature after passing faults only when no Ticket was handed back', () => {
		const facts = { signals: DEFAULT_SIGNAL_NAMES };
		expect(passingWords(facts).why).toContain('Nothing is wrong with the Feature');
		expect(passingWords({ ...facts, also: true }).why).not.toContain('Nothing is wrong');
	});

	it('names what an interrupted run handed back before it ended', () => {
		const words = strandedWords(handedBack([handedFor('4', 'budget')]));
		expect(words.move).toContain('Ticket #4');
		expect(words.why).toMatch(/^Nightjar was interrupted during the build\. .*60 minutes/);
	});
});

describe('questionsNote', () => {
	it('links one Ticket’s whole sentence, and each Ticket of several by its number', () => {
		const one = questionsNote(handedBack([handedFor('4', 'question')]));
		expect(one).toBe(`[answer 2 questions about Ticket #4](${PULL.url}#4)`);
		const two = questionsNote(handedBack([handedFor('4', 'question'), handedFor('5', 'question')]));
		expect(two).toBe(
			`answer the questions about Tickets [#4](${PULL.url}#4) and [#5](${PULL.url}#5)`
		);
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
			'**Do what the last comment on Ticket #2 asks.** On #2, swap the label `needs-info` for `ready-for-agent`.'
		);
		expect(line([waits('2', 'needs info'), waits('3', 'needs a person')])).toBe(
			'**Do what the last comment on Tickets #2 and #3 asks.** On each of #2 and #3, swap the label `needs-info` or `ready-for-human` for `ready-for-agent`.'
		);
		expect(line([waits('4', 'not marked ready')])).toBe(
			'**Add the label `ready-for-agent` to Ticket #4, or take it out of the Feature.**'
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

const SWAP_HUMAN = 'swap the label `ready-for-human` for `factory-go`';

describe('pullChecksWords', () => {
	const words = (
		failed: readonly { check: string; job: string }[],
		tried: number,
		url = PULL.url
	) => pullChecksWords({ ...built(4, { pull: { id: 7, url } }), failed, tried });

	it('names the failing job, how often Nightjar tried, and both ways on', () => {
		expect(words([SITE], 3)).toEqual({
			move: `Fix the failing CI job on ${LINK}`,
			why: 'The code is built, but the job `site` fails on GitHub. Nightjar tried 3 times and could not fix it.',
			kind: 'options',
			lines: [
				'**Fix it yourself:** push to the branch, then merge when CI is green.',
				`**Let Nightjar rebuild:** ${SWAP_HUMAN}.`
			]
		});
	});

	it('names every failing job once, by its check where the Code host names no job', () => {
		expect(words([SITE, SITE, { check: 'ci/status', job: '' }], 1).why).toBe(
			'The code is built, but the jobs `site` and `ci/status` fail on GitHub. Nightjar tried once and could not fix them.'
		);
	});

	it('names Azure DevOps by the address, and no Code host where the address tells none', () => {
		expect(words([SITE], 1, 'https://dev.azure.com/o/p/_git/app/pullrequest/7').why).toContain(
			'fails on Azure DevOps.'
		);
		expect(words([SITE], 1, 'https://code.example/pull/7').why).toContain(
			'fails on the pull request.'
		);
	});
});

describe('besideWords', () => {
	const at = { pull: PULL, signals: DEFAULT_SIGNAL_NAMES };
	const conflict = conflictWords({
		pull: PULL,
		base: 'main',
		tried: 1,
		atLimit: false,
		clean: false,
		side: 'factory/1-a-attempt-conflicts'
	});
	const restart =
		'Then swap the label `ready-for-human` for `factory-go`. Nightjar then continues from there.';

	it('asks every open step in order, the fix’s own last, with why in the fix’s words', () => {
		const waits = [
			{ cause: 'question', name: 'See to Feature #10 first', fromFix: false },
			{ cause: 'review', name: 'Pick a Choice', fromFix: false },
			{ cause: 'conflict', name: 'Resolve the conflict', fromFix: true }
		] as const;
		expect(besideWords(conflict, waits, at)).toEqual({
			move: 'Do 3 things before Nightjar can go on',
			why: conflict.why,
			kind: 'steps',
			lines: [
				'See to Feature #10 first.',
				`Answer the Review's question in ${LINK}.`,
				'Merge `main` into the branch, resolve the conflict, and push.'
			],
			after: `${restart} ${conflict.after ?? ''}`
		});
	});

	it('keeps the fix’s own move where nothing else is open', () => {
		const waits = [{ cause: 'conflict', name: 'Resolve the conflict', fromFix: true }] as const;
		expect(besideWords(conflict, waits, at).move).toBe(conflict.move);
	});

	it('says the fix changed a guarded file where its Tripwire joined the one step that waited', () => {
		const waits = [
			{ cause: 'tripwire', name: 'Keep or undo `package.json`', fromFix: false }
		] as const;
		const words = besideWords(
			tripwireWords(built(4), [guarded('.github/workflows/check.yml')], null),
			waits,
			at
		);
		expect(words.move).toBe(`Decide: keep or undo \`package.json\` in ${LINK}`);
		expect(words.why).toContain('Nightjar resolved a merge conflict');
		expect(words.lines).toEqual([`Keep or undo \`package.json\` in ${LINK}.`]);
		expect(words.after).toBe(restart);
	});
});

describe('conflictWords', () => {
	const facts = { pull: PULL, base: 'main', tried: 3, atLimit: false, clean: false, side: null };

	it('says to merge the base, resolve and push, then that merging is all that is left', () => {
		expect(conflictWords(facts)).toEqual({
			move: `Resolve the merge conflict in ${LINK}`,
			why: 'The code is built, but `main` has changed in the same places. Nightjar tried 3 times and could not resolve it.',
			kind: 'steps',
			lines: [
				'Merge `main` into the branch, resolve the conflict, and push.',
				'Review and merge the pull request.'
			]
		});
	});

	it('names the side branch that keeps what the fix tried', () => {
		expect(conflictWords({ ...facts, side: 'factory/1-a-attempt-conflicts' }).after).toBe(
			'What Nightjar tried is on the local branch `factory/1-a-attempt-conflicts`, if you want it.'
		);
	});

	it('speaks of no conflict where the merge had none, and of no new try past the last fix', () => {
		const clean = conflictWords({ ...facts, clean: true });
		expect(clean.why).toContain('it no longer works with the new `main`');
		expect(clean.lines[0]).toBe('Merge `main` into the branch, fix what fails, and push.');
		expect(conflictWords({ ...facts, atLimit: true }).why).toContain(
			'in the same places again. Nightjar resolved conflicts here 3 times before'
		);
	});
});

describe('branchMovedWords', () => {
	it('names the side branch, and both ways on', () => {
		expect(
			branchMovedWords({ side: 'factory/1-a-attempt-push', signals: DEFAULT_SIGNAL_NAMES })
		).toEqual({
			move: 'Choose whose changes to continue from',
			why: 'You pushed to the branch while Nightjar was working on it, so Nightjar did not push its own changes. They are saved on the local branch `factory/1-a-attempt-push`, on the machine that ran it.',
			kind: 'options',
			lines: [
				'**Continue by hand:** copy over what you want from that branch.',
				`**Let Nightjar continue from your commits:** ${SWAP_HUMAN}.`
			]
		});
	});
});

describe('thrownAwayWords', () => {
	it('counts the comments left, and swaps needs info for the Go', () => {
		expect(thrownAwayWords({ ...built(4), left: 1 })).toEqual({
			move: `Reply to 1 comment on ${LINK}`,
			why: 'Nightjar tried to act on the feedback there, but its change did not work and was thrown away.',
			kind: 'options',
			lines: [
				'**Handle it yourself:** answer or fix it in the pull request.',
				'**Let Nightjar try again:** make the comment clearer, then swap the label `needs-info` for `factory-go`.'
			]
		});
		expect(thrownAwayWords({ ...built(4), left: 2 }).move).toContain('Reply to 2 comments');
	});
});

describe('feedbackLimitWords', () => {
	it('asks whether Nightjar should go on, past the limit for requests for changes', () => {
		expect(feedbackLimitWords({ ...built(4), limit: 5, picks: false })).toEqual({
			move: `Say if Nightjar should keep changing ${LINK}`,
			why: 'You asked for more changes, but Nightjar has already done 5 rounds of them on this pull request and stops there by itself.',
			kind: 'options',
			lines: [
				`**Yes, continue:** ${SWAP_HUMAN}. Nightjar then does one more round.`,
				'**No:** make the changes yourself on the branch.'
			]
		});
	});

	it('has the same shape for picks past it', () => {
		const words = feedbackLimitWords({ ...built(4), limit: 1, picks: true });
		expect(words.move).toBe(`Say if Nightjar should act on your picks in ${LINK}`);
		expect(words.why).toBe(
			"You picked answers to the Review's questions, but Nightjar has already done 1 round of changes on this pull request and stops there by itself."
		);
		expect(words.lines).toEqual(feedbackLimitWords({ ...built(4), limit: 1, picks: false }).lines);
	});
});

describe('secretFoundWords', () => {
	const words = (spots: readonly { file: string; line: number | null }[]) =>
		secretFoundWords({
			host: 'GitHub',
			spots,
			branch: 'factory/1-a',
			signals: DEFAULT_SIGNAL_NAMES
		});

	it('names the file and line, and says to cancel the key first', () => {
		expect(words([{ file: 'config.ts', line: 12 }])).toEqual({
			move: 'Remove a secret from the branch',
			why: 'GitHub refused the push because `config.ts`, line 12, contains a key. Nothing was pushed.',
			kind: 'steps',
			lines: [
				'Cancel the key where it was created. Treat it as leaked.',
				'Remove it from every commit on the local branch `factory/1-a`, on the machine that ran Nightjar.',
				'Swap the label `ready-for-human` for `factory-go`. Nightjar then pushes again and continues.'
			]
		});
	});

	it('names every place, and none where the Code host named none', () => {
		expect(words(SPOTS).why).toContain('because `config.ts:12` and `.env` contain a key.');
		expect(words([{ file: '.env', line: null }]).why).toContain('because `.env` contains a key.');
		expect(words([]).why).toBe(
			'GitHub refused the push because it found a key in it. Nothing was pushed.'
		);
	});
});
