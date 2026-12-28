// The Hand-back comment (docs/adr/0073, GLOSSARY.md): the parts of one, its layout, and the words of each stop that uses it. A stop gives its parts and never finished text, so every comment has one shape and the page, the terminal and the Status note say the same Next step.
import { causeArticle, type Cause } from './cause.js';
import type { Pull } from './code-host.js';
import { DOCS_SITE, footer } from './footer.js';
import { SWAP_BACK, type NextStep } from './next-step.js';
import { NEEDS_A_PERSON, NEEDS_INFO, NOT_MARKED_READY, type Waiting } from './plan.js';
import type { ReviewIssue } from './prompt.js';
import type { SignalNames } from './signals.js';
import type { HandBackStep } from './status-shape.js';
import type { ItemId } from './tracker.js';
import type { Tripwire } from './tripwires.js';

// What a Hand-back comment says, in the order it says it, in Markdown.
export interface HandBackWords {
	// the headline: what the person does, never a state word
	readonly move: string;
	// one or two sentences on why Nightjar stopped
	readonly why: string;
	// 'options': the person does one of `lines`; 'steps': all of them, in order
	readonly kind: 'options' | 'steps';
	// each with what it leads to
	readonly lines: readonly string[];
	// what else the person may do, after the list
	readonly after?: string;
}

// The Next step the page, the terminal and the Status note say for the comment: its own sentences.
export const nextOf = ({ lines, after }: HandBackWords): NextStep => [
	...lines,
	...(after === undefined ? [] : [after])
];

// An option opens with its choice in bold, which is how a page tells one from a step.
const option = (choice: string, line: string) => `**${choice}:** ${line}`;
export const isOption = (line: string): boolean => /^\*\*[^*]+:\*\* /.test(line);

export function handBackCommentText(
	c: {
		// a hidden line the comment opens with, by which Nightjar finds it again
		readonly mark?: string;
		// the login the comment opens by @mentioning (docs/adr/0051)
		readonly mention?: string;
		readonly words: HandBackWords;
	},
	cause: Cause
): string {
	const { move, why, kind, lines, after } = c.words;
	const mark = c.mark === undefined ? '' : `${c.mark}\n`;
	const mention = c.mention === undefined ? '' : `@${c.mention} `;
	const list = lines.map((l, i) => `${kind === 'steps' ? `${String(i + 1)}.` : '-'} ${l}`);
	const article = causeArticle(cause);
	const parts = [
		`${mark}${mention}**${move}**`,
		why,
		list.join('\n'),
		...(after === undefined ? [] : [after]),
		`[Why Nightjar stops for this](${DOCS_SITE}/${article}/)`
	];
	return `${parts.join('\n\n')}${footer(article)}`;
}

// What every stop with a draft pull request says of the build behind it.
export interface BuiltFacts {
	readonly tickets: { readonly built: number; readonly total: number };
	// a Lone issue is its own Ticket, so its comment counts none
	readonly lone: boolean;
	readonly pull: Pull;
	readonly signals: SignalNames;
}

const code = (text: string) => `\`${text}\``;

// a link and not a bare "#7", which a Tracker of another repo or on Azure DevOps reads as something else
const pullLink = ({ id, url }: Pull) => `[#${String(id)}](${url})`;

const swap = (n: SignalNames) => `swap the label ${code(n.human)} for ${code(n.go)}`;

const plural = (n: number, word: string) => `${String(n)} ${word}${n === 1 ? '' : 's'}`;

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const inWords = (n: number) => NUMBERS[n] ?? String(n);

// "All 4 Tickets are built", with no full stop.
function builtText({ tickets: { built, total }, lone }: BuiltFacts): string {
	if (lone) return built === 0 ? 'The issue is not built yet' : 'The issue is built';
	if (built < total) return `${String(built)} of ${String(total)} Tickets are built`;
	if (total === 1) return 'The Ticket is built';
	return total === 2 ? 'Both Tickets are built' : `All ${String(total)} Tickets are built`;
}

// The most guarded files a headline names; more are counted.
const MOST_FILES = 2;

const filesNamed = (files: readonly string[]) =>
	files.length <= MOST_FILES ? files.map(code).join(' and ') : plural(files.length, 'file');

// A Feature that a change to a guarded file holds (docs/adr/0050). `redOnBase`: the check passed but for tests that fail on that branch too.
export function tripwireWords(
	facts: BuiltFacts,
	found: readonly Tripwire[],
	redOnBase: string | null
): HandBackWords {
	const files = [...new Set(found.map((t) => t.file))];
	const one = files.length === 1;
	const named = filesNamed(files);
	// a line that skips a test or quiets a check, in a file that is not guarded itself
	const lines = found.every((t) => t.kind === 'pattern');
	const check =
		redOnBase === null
			? 'and the check passes'
			: `and the check fails only where ${code(redOnBase)} fails too`;
	const asked = `Nightjar stopped because ${facts.lone ? 'the issue did not ask' : 'no Ticket asked'} for ${one ? 'this change' : 'these changes'}`;
	const risk = lines
		? `${one ? 'which skips' : 'which skip'} a test or ${one ? 'quiets' : 'quiet'} a check`
		: `and a change to ${one ? 'this file' : 'these files'} can weaken the checks`;
	const undo = lines
		? `take the added lines out${one ? ' of the file' : ''} on the branch`
		: `revert ${one ? 'the file' : 'its file'} on the branch`;
	return {
		move: `Decide: keep or undo the ${one ? 'change' : 'changes'} to ${named}`,
		why: `${builtText(facts)} ${check}. ${asked}, ${risk}.`,
		kind: 'options',
		lines: [
			option(
				one ? 'Keep it' : 'Keep them',
				`review and merge ${pullLink(facts.pull)}. Nothing else is needed.`
			),
			option(
				one ? 'Undo it' : 'Undo any of them',
				`${undo}, then ${swap(facts.signals)}. Nightjar then continues from there.`
			)
		]
	};
}

// What the build's last Review left: its issues, and what Nightjar did about them. 'person': no round was to run, as each is a person's to settle; 'exhausted': `rounds` rounds ran; 'failed': the last round was thrown away.
export interface ReviewFacts {
	readonly issues: readonly Pick<ReviewIssue, 'fix' | 'choices'>[];
	readonly end:
		| { readonly kind: 'person' }
		| { readonly kind: 'failed' }
		| { readonly kind: 'exhausted'; readonly rounds: number };
	// a pick starts no round by itself any more: the pull request had as many as it may have
	readonly atLimit: boolean;
}

const isQuestion = (i: ReviewFacts['issues'][number]) =>
	i.fix === 'person' && (i.choices?.length ?? 0) > 0;

// A Feature whose Review has questions, or still asks for changes.
export function reviewWords(facts: BuiltFacts, review: ReviewFacts): HandBackWords {
	return review.end.kind === 'person'
		? answerWords(facts, review)
		: settleWords(facts, review, review.end);
}

// Every issue is the person's: the answers are what Nightjar goes on with. One with no answers to pick from takes a reply in words, which only the label has Nightjar read.
function answerWords(facts: BuiltFacts, { issues, atLimit }: ReviewFacts): HandBackWords {
	const n = issues.length;
	const one = n === 1;
	const picks = issues.every(isQuestion);
	const pull = pullLink(facts.pull);
	const swapped = `${swap(facts.signals).replace('swap', 'Swap')}. Nightjar then makes the changes you ${picks ? 'picked' : 'asked for'}.`;
	return {
		move: picks
			? `Answer ${plural(n, 'question')} from the Review`
			: `Settle ${plural(n, 'issue')} the Review found`,
		why: `${builtText(facts)}. The Review found ${inWords(n)} ${picks ? 'choice' : 'issue'}${one ? '' : 's'} that only you can ${picks ? 'make' : 'settle'}.`,
		kind: 'steps',
		lines: [
			picks
				? `Read the ${one ? 'question' : 'questions'} in ${pull} and reply${one ? '' : ' to each'} with its number and your pick, such as ${code('1 A')}.`
				: `Read ${one ? 'it' : 'them'} in ${pull} and reply${one ? '' : ' to each'} with what you want.`,
			picks && !atLimit
				? 'Nightjar then makes the changes you picked, the next time it runs.'
				: swapped
		],
		after: 'Happy with the code as it is? Merge the pull request instead.'
	};
}

// Nightjar could not answer the Review itself, so the person says who is right.
function settleWords(
	facts: BuiltFacts,
	{ issues }: ReviewFacts,
	end: Exclude<ReviewFacts['end'], { kind: 'person' }>
): HandBackWords {
	const one = issues.length === 1;
	const them = one ? 'it' : 'them';
	const pull = pullLink(facts.pull);
	const left = one ? 'this issue is left' : 'these issues are left';
	const tried =
		end.kind === 'failed'
			? 'Nightjar tried to fix what the Review found, but the fix did not work and was thrown away.'
			: end.rounds === 0
				? `The Review found problems, and ${left}.`
				: `Nightjar tried ${end.rounds === 1 ? 'once' : plural(end.rounds, 'time')} to fix what the Review found, and ${left}.`;
	return {
		move: `Settle ${plural(issues.length, 'issue')} the Review found`,
		why: `${builtText(facts)}. ${tried} The Review can be wrong.`,
		kind: 'options',
		lines: [
			option(`You disagree with ${them}`, `merge ${pull}. Nothing else is needed.`),
			option(
				'You agree',
				`fix ${them} on the branch and merge, or ${swap(facts.signals)} to let Nightjar try again.`
			),
			...(issues.some(isQuestion)
				? [
						option(
							'If one is a question',
							`first reply in ${pull} with your pick, such as ${code('1 A')}.`
						)
					]
				: [])
		]
	};
}

// What stopped a build before its end, which the step of that stop says among the others.
export interface StopFacts {
	// the check that stopped the build, `broken` when it could not run; null when none did
	readonly red: { readonly broken: boolean } | null;
	// the check's command, and the branch to run it on
	readonly check: { readonly command: string; readonly branch: string };
	// Tickets kept failing for one reason
	readonly repeated: boolean;
	// the Tickets left unbuilt, from `waiting()` (src/plan.ts)
	readonly waiting: readonly Waiting[];
	// those of `waiting` that fail the Ticket contract
	readonly contract: readonly ItemId[];
	// the Lone issue itself fails the Ticket contract
	readonly loneContract: boolean;
	// what Tickets of `waiting` wait on outside the Feature: a Blocking Feature, or a blocker that has none (`feature` false)
	readonly blockers: readonly { readonly id: ItemId; readonly feature: boolean }[];
	// an item as the Tracker spells it
	readonly name: (id: ItemId) => string;
}

// What the steps of a hand-back that asks several moves are worded from.
export interface StepsFacts extends BuiltFacts {
	// what the last Review left, where it is one of the steps
	readonly review?: Pick<ReviewFacts, 'issues' | 'end'>;
	// the stop, where the build stopped before its end
	readonly stop?: StopFacts;
}

const listed = (names: readonly string[]) =>
	names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;

// "Ticket #4", "Tickets #4 and #5", "Features #7 and #8"
const named = (noun: string, ids: readonly ItemId[], name: StopFacts['name']) =>
	`${noun}${ids.length === 1 ? '' : 's'} ${listed(ids.map(name))}`;

// What the person does about the Tickets a stop left, one sentence each.
function ticketSentences(stop: StopFacts, signals: SignalNames): string[] {
	const { waiting, contract, blockers, name } = stop;
	const asked = waiting.filter((w) => w.why === NEEDS_A_PERSON || w.why === NEEDS_INFO);
	const fix = asked.filter((w) => contract.includes(w.id)).map((w) => w.id);
	const answer = asked.filter((w) => !contract.includes(w.id)).map((w) => w.id);
	const unmarked = waiting.filter((w) => w.why === NOT_MARKED_READY).map((w) => w.id);
	const labels = [
		...(asked.some((w) => w.why === NEEDS_INFO) ? [code(signals.needsInfo)] : []),
		...(asked.some((w) => w.why === NEEDS_A_PERSON) ? [code(signals.human)] : [])
	].join(' or ');
	const features = blockers.filter((b) => b.feature).map((b) => b.id);
	const loose = blockers.filter((b) => !b.feature).map((b) => b.id);
	return [
		...(fix.length === 0
			? []
			: [
					`Fix the text of ${named('Ticket', fix, name)}, as ${fix.length === 1 ? 'its comment says' : 'their comments say'}.`
				]),
		...(answer.length === 0
			? []
			: [
					`Do what the ${answer.length === 1 ? 'comment' : 'comments'} on ${named('Ticket', answer, name)} ${answer.length === 1 ? 'asks' : 'ask'}.`
				]),
		...(asked.length === 0
			? []
			: [`Then swap the label ${labels} there for ${code(signals.ready)}.`]),
		...(unmarked.length === 0
			? []
			: [
					`Add ${code(signals.ready)} to ${named('Ticket', unmarked, name)}, or take ${unmarked.length === 1 ? 'it' : 'them'} out of the Feature.`
				]),
		...(features.length === 0 ? [] : [`Get ${named('Feature', features, name)} merged.`]),
		...(loose.length === 0 ? [] : [`Get ${listed(loose.map(name))} closed.`])
	];
}

// The step of a stop: what the check, the Tickets that keep failing or the Tickets left waiting ask, its first sentence in bold.
function stopLine(_step: HandBackStep, { stop, pull, signals }: StepsFacts): string {
	const read = `**Read why Nightjar stopped** in ${pullLink(pull)}.`;
	if (stop === undefined) return read;
	if (stop.loneContract) {
		return "**Fix the issue's text**, so Nightjar can tell when it is done. The note on this issue lists what is missing.";
	}
	const { red, check, repeated } = stop;
	const sentences = [
		...(red === null
			? []
			: red.broken
				? [
						'Make the check run.',
						'Fix what stops it on the machine that ran Nightjar, such as a missing dependency.'
					]
				: [
						'Make the check pass.',
						`Run ${code(check.command)} on ${code(check.branch)}, fix what fails, and push.`
					]),
		...(repeated ? ['Fix why Tickets keep failing.', `Read why in ${pullLink(pull)}.`] : []),
		...ticketSentences(stop, signals)
	];
	const [first, ...more] = sentences;
	// only Tickets the next build reaches by itself are left
	if (first === undefined) {
		const left = stop.waiting.map((w) => w.id);
		return left.length === 0
			? read
			: `**Nothing to do for ${named('Ticket', left, stop.name)}.** Nightjar builds ${left.length === 1 ? 'it' : 'them'} once you restart.`;
	}
	return [`**${first}**`, ...more].join(' ');
}

// The Review's step: its issues are the person's where it left some, else every one (as `settledBy` in src/build.ts).
function reviewLine(_step: HandBackStep, { review, pull }: StepsFacts): string {
	if (review === undefined) return `**Settle the Review's issues** in ${pullLink(pull)}.`;
	const persons = review.issues.filter((i) => i.fix === 'person');
	const asked = persons.length > 0 ? persons : review.issues;
	const one = asked.length === 1;
	const picks = asked.every(isQuestion);
	const count = one ? '' : `${String(asked.length)} `;
	const what = `${count}${picks ? 'question' : 'issue'}${one ? '' : 's'}`;
	if (review.end.kind === 'person') {
		return `**${picks ? 'Answer' : 'Settle'} the Review's ${what}** in the pull request. Your ${one ? 'answer' : 'answers'} can change the code, so do this first.`;
	}
	const reply = asked.some(isQuestion) ? ' Reply to each question with your pick.' : '';
	return `**Settle the Review's ${what}** in the pull request. Fix only what you agree with.${reply}`;
}

function guardedLine(step: HandBackStep, { lone }: StepsFacts): string {
	const files = [...new Set((step.tripwires ?? []).map((t) => t.file))];
	const one = files.length === 1;
	const asked = lone ? 'The issue did not ask' : 'No Ticket asked';
	return `**Keep or undo the ${one ? 'change' : 'changes'} to ${filesNamed(files)}.** ${asked} for ${one ? 'it' : 'them'}.`;
}

// The line each Cause's step has in a comment that lists several (docs/adr/0073). A Record, so a Cause added without one does not compile.
const STEP_LINES: Readonly<Record<Cause, (step: HandBackStep, facts: StepsFacts) => string>> = {
	review: reviewLine,
	tripwire: guardedLine,
	note: (_step, { pull }) =>
		`**Read the report** in ${pullLink(pull)}. It holds findings, not code.`,
	changes: (_step, { pull }) =>
		`**Answer the feedback** in ${pullLink(pull)}, as Nightjar's change was thrown away.`,
	// a stop before the build's end, under the Cause of what stopped it
	check: stopLine,
	machine: stopLine,
	question: stopLine,
	outOfReach: stopLine,
	contract: stopLine,
	passing: stopLine,
	secretFound: () => '**Remove the secret** from the branch on the machine that ran Nightjar.',
	pullChecks: (_step, { pull }) => `**Fix the failing CI jobs** on ${pullLink(pull)}.`,
	conflict: (_step, { pull }) => `**Resolve the merge conflict** in ${pullLink(pull)}.`,
	stranded: () => '**Look at what the last run left** on the branch.',
	unknown: (_step, { pull }) => `**Read why Nightjar stopped** in ${pullLink(pull)}.`
};

// A hand-back that asks several moves: every step, in the order given (docs/adr/0066), then how to restart. `signal` is the one the Feature is handed back with.
export function severalWords(
	facts: StepsFacts,
	steps: readonly HandBackStep[],
	signal: 'needsInfo' | 'human'
): HandBackWords {
	const { signals, stop } = facts;
	const answers =
		steps.some((s) => s.cause === 'review') ||
		stop?.waiting.some((w) => w.why === NEEDS_A_PERSON || w.why === NEEDS_INFO) === true;
	return {
		move: `Do ${plural(steps.length, 'thing')} before Nightjar can go on`,
		why: `${builtText(facts)}, and the pull request is ${pullLink(facts.pull)}.`,
		kind: 'steps',
		lines: steps.map((step) => STEP_LINES[step.cause](step, facts)),
		after: `${SWAP_BACK} ${code(signals[signal])} for ${code(signals.go)}. Nightjar then continues ${answers ? 'with your answers' : 'from there'}.`
	};
}

// A step that holds the Go until a person does it: the Review's questions that wait for a pick, or the guarded files that wait for Keep or Undo.
export type OpenStep =
	| { readonly cause: 'review'; readonly questions: number }
	| { readonly cause: 'tripwire'; readonly files: readonly string[] };

const neededFor = (step: OpenStep): string => {
	if (step.cause === 'review') {
		return step.questions === 1
			? 'your answer to a question'
			: `your answers to ${String(step.questions)} questions`;
	}
	return step.files.length === 1
		? 'your call on a changed file'
		: `your call on ${String(step.files.length)} changed files`;
};

// A Go given while steps are open starts no build (docs/adr/0066): each open step, then how to give the Go again, as the last one.
export function goRefusedWords(
	{ pull, signals }: Pick<BuiltFacts, 'pull' | 'signals'>,
	open: readonly OpenStep[]
): HandBackWords {
	const lines = open.map((step) => {
		if (step.cause === 'review') {
			const what = step.questions === 1 ? 'question' : `${String(step.questions)} questions`;
			return `Answer the Review's ${what} in ${pullLink(pull)}.`;
		}
		const one = step.files.length === 1;
		return `Keep or undo the ${one ? 'change' : 'changes'} to ${filesNamed(step.files)} in ${code('nightjar ui')}, or change ${one ? 'the file' : 'them'} on the branch.`;
	});
	return {
		move: `Finish ${plural(open.length, 'step')} before you restart this`,
		why: `You added ${code(signals.go)}, but Nightjar still needs ${open.map(neededFor).join(' and ')}. It started nothing, and nothing was spent.`,
		kind: 'steps',
		lines: [...lines, `${swap(signals).replace('swap', 'Swap')}. Nightjar then continues.`]
	};
}

// A Feature that asked for findings and not code: the report is in its pull request, for a person to read.
export function noteWords({ lone, pull }: Pick<BuiltFacts, 'lone' | 'pull'>): HandBackWords {
	const asked = lone ? 'issue' : 'Feature';
	return {
		move: `Read the report in ${pullLink(pull)}`,
		why: `This ${asked} asked for findings, not code, and they are ready.`,
		kind: 'options',
		lines: [
			option('Keep the report', 'merge the pull request.'),
			option("Don't keep it", `close the pull request and this ${asked}.`)
		],
		after: 'If the report calls for work, write a new Feature for it.'
	};
}
