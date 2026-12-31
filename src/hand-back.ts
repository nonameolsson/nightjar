// The Hand-back comment (docs/adr/0073, GLOSSARY.md): the parts of one, its layout, and the words of each stop that uses it. A stop gives its parts and never finished text, so every comment has one shape and the page, the terminal and the Status note say the same Next step.
import type { BlockedTicket } from './blocking-words.js';
import { causeArticle, type Cause } from './cause.js';
import type { FailedCheck, Pull } from './code-host.js';
import type { FixStop } from './fix-stop.js';
import { DOCS_SITE, footer, footerStart } from './footer.js';
import type { HandedKind, LeftTicket } from './handed-tickets.js';
import { SWAP_BACK, type NextStep } from './next-step.js';
import { NEEDS_A_PERSON, NEEDS_INFO, NOT_MARKED_READY, type Waiting } from './plan.js';
import type { Asked, ReviewIssue } from './prompt.js';
import { spotText, type SecretSpot } from './secret-refused.js';
import type { SignalNames } from './signals.js';
import type { HandBackStep } from './status-shape.js';
import { quotedOutput, thingsToDo } from './status-note.js';
import type { ContractGap } from './ticket-contract.js';
import type { ItemId } from './tracker.js';
import type { Tripwire } from './tripwires.js';
import { dollars } from './view-text.js';

// What a Hand-back comment says, in the order it says it, in Markdown.
export interface HandBackWords {
	// the headline: what the person does, never a state word
	readonly move: string;
	// one or two sentences on why Nightjar stopped
	readonly why: string;
	// what a Session or the Preflight asks, numbered over the steps: the comment quotes them, so no Next step says them
	readonly asked?: readonly Asked[];
	// 'options': the person does one of `lines`; 'steps': all of them, in order; 'plain': all of them too, few enough to say as one paragraph
	readonly kind: 'options' | 'steps' | 'plain';
	// each with what it leads to
	readonly lines: readonly string[];
	// what else the person may do, after the list
	readonly after?: string;
	// what a command or a fault printed, given only when no pull request holds it: folded under Details, its end alone
	readonly details?: string;
}

// The Next step the page, the terminal and the Status note say for the comment: its own sentences.
export const nextOf = ({ lines, after }: HandBackWords): NextStep => [
	...lines,
	...(after === undefined ? [] : [after])
];

// What a person is told when Nightjar needs them: the parts of the Hand-back comment, and what the Status note and a view say of it.
export interface Ask {
	// a hidden line the comment opens with, such as the one on a Ticket's questions
	readonly mark?: string;
	// the reason, which the Status note keeps for a view to read back
	readonly sentence: string;
	readonly words: HandBackWords;
	readonly pull?: { readonly url: string };
	// given where the questions on its Tickets are all a Feature waits on: the note's sentence, which links their comments, in place of a comment on the Feature
	readonly onTickets?: string;
}

// An option opens with its choice in bold, which is how a page tells one from a step.
const option = (choice: string, line: string) => `**${choice}:** ${line}`;
export const isOption = (line: string): boolean => /^\*\*[^*]+:\*\* /.test(line);

// What the link to the Cause's Article opens with, by which a Hand-back comment is known.
const WHY_LINK = '[Why Nightjar stops for this](';
export const isHandBackComment = (body: string): boolean => body.includes(`\n\n${WHY_LINK}`);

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
	const list =
		kind === 'plain'
			? lines.join(' ')
			: lines.map((l, i) => `${kind === 'steps' ? `${String(i + 1)}.` : '-'} ${l}`).join('\n');
	const asked = (c.words.asked ?? []).map((q, i) => `${String(i + 1)}. ${askedLine(q)}`);
	const article = causeArticle(cause);
	const quoted = quotedOutput(c.words.details ?? '');
	const parts = [
		`${mark}${mention}**${move}**`,
		why,
		...(asked.length === 0 ? [] : [asked.join('\n')]),
		list,
		...(after === undefined ? [] : [after]),
		...(quoted === '' ? [] : [`${DETAILS_OPEN}${quoted}${DETAILS_CLOSE}`]),
		`${WHY_LINK}${DOCS_SITE}/${article}/)`
	];
	return `${parts.join('\n\n')}${footer(article)}`;
}

const DETAILS_OPEN = '<details>\n<summary>Details</summary>\n\n';
const DETAILS_CLOSE = '\n\n</details>';

// A Hand-back comment for a Tracker that can't fold text: its Details come last, over the footer, under a plain heading. Any other comment as it is.
export function unfoldedDetails(body: string): string {
	const start = body.indexOf(DETAILS_OPEN);
	const end = body.lastIndexOf(DETAILS_CLOSE);
	if (!isHandBackComment(body) || start < 0 || end < start) return body;
	const held = body.slice(start + DETAILS_OPEN.length, end);
	// the blank line after the fold goes with it
	const rest = `${body.slice(0, start)}${body.slice(end + DETAILS_CLOSE.length + 2)}`;
	const at = footerStart(rest);
	const cut = at < 0 ? rest.length : at;
	return `${rest.slice(0, cut)}\n\n**Details**\n\n${held}${rest.slice(cut)}`;
}

// What every stop with a draft pull request says of the build behind it.
export interface BuiltFacts {
	readonly tickets: { readonly built: number; readonly total: number };
	// a Lone issue is its own Ticket, so its comment counts none
	readonly lone: boolean;
	readonly pull: Pull;
	readonly signals: SignalNames;
}

// inline code, whatever backticks the text holds
const code = (text: string) => (text.includes('`') ? `\`\` ${text} \`\`` : `\`${text}\``);

// a link and not a bare "#7", which a Tracker of another repo or on Azure DevOps reads as something else
const pullLink = ({ id, url }: Pull) => `[#${String(id)}](${url})`;

const swap = (n: SignalNames) => `swap the label ${code(n.human)} for ${code(n.go)}`;

const plural = (n: number, word: string) => `${String(n)} ${word}${n === 1 ? '' : 's'}`;

const times = (n: number) => (n === 1 ? 'once' : plural(n, 'time'));

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const inWords = (n: number) => NUMBERS[n] ?? String(n);

// "All 4 Tickets are built", with no full stop.
function builtText({
	tickets: { built, total },
	lone
}: Pick<BuiltFacts, 'tickets' | 'lone'>): string {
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
				: `Nightjar tried ${times(end.rounds)} to fix what the Review found, and ${left}.`;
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

// The Tickets a run leaves unbuilt, and what is known of each.
export interface LeftFacts {
	// from `waiting()` (src/plan.ts)
	readonly waiting: readonly Waiting[];
	// those of `waiting` that this run, or one before it, handed back
	readonly handed: readonly LeftTicket[];
	// what Tickets of `waiting` wait on outside the Feature
	readonly waits: readonly BlockedTicket[];
	// the check's command, and the branch to run it on
	readonly check: { readonly command: string; readonly branch: string };
	// an item as the Tracker spells it
	readonly name: (id: ItemId) => string;
}

// What stopped a build before its end, which the step of that stop says among the others.
export interface StopFacts extends LeftFacts {
	// the check that stopped the build, `broken` when it could not run, `failing` how many failing tests it named; null when none did
	readonly red: { readonly broken: boolean; readonly failing?: number } | null;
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

// Tickets one thing stopped, which a comment names together: `fix` is what their text lacks where that is it. 'asked' is one that waits on the person with no record of why.
interface Group {
	readonly kind: HandedKind | 'asked';
	readonly why: string;
	readonly fix: string;
	readonly tickets: readonly (Pick<LeftTicket, 'id' | 'branch' | 'link'> & {
		readonly details?: string;
	})[];
}

const waitsOnPerson = (w: Waiting) => w.why === NEEDS_A_PERSON || w.why === NEEDS_INFO;

// The Tickets that wait on the person, by what stopped them: a fault's reason tells two groups apart, so each is said once.
function groupsOf({ waiting, handed, name }: LeftFacts, signals: SignalNames): Group[] {
	const groups = new Map<string, Group>();
	for (const { id } of waiting.filter(waitsOnPerson)) {
		const got = handed.find((h) => h.id === id);
		const kind = got?.kind ?? 'asked';
		const why = got?.why ?? '';
		const fix = (got?.gaps ?? []).map((g) => fixFor(g, signals, name)).join(', and ');
		const reason = kind === 'budget' || kind === 'passing' || kind === 'lasting' ? why : fix;
		const key = `${kind} ${reason}`;
		const tickets = [...(groups.get(key)?.tickets ?? []), got ?? { id }];
		groups.set(key, { kind, why, fix, tickets });
	}
	return [...groups.values()];
}

// "Ticket #4" or "Tickets #4 and #5", linked to the comment that asks their questions; a Lone issue is "this issue"
function whichOf(tickets: Group['tickets'], { lone, name }: TicketsNamed, linked = false): string {
	if (lone) return 'this issue';
	const names = tickets.map(({ id, link }) =>
		linked && link !== undefined ? `[${name(id)}](${link})` : name(id)
	);
	return `Ticket${names.length === 1 ? '' : 's'} ${listed(names)}`;
}

interface TicketsNamed extends Pick<LeftFacts, 'name'> {
	readonly lone: boolean;
}

// The first line of what a fault printed, as the end of a sentence
const firstLine = (why: string) => sentence(why.trim().split('\n')[0] ?? '');

// The minutes a build ran for, where its time limit ended it and not its money limit
const minutesOf = (why: string) => /^it ran past (\d+ minutes?)/.exec(why)?.[1];

// What the person does about one group, in a line of a comment that asks several things.
function groupLine(group: Group, facts: TicketsNamed & Pick<LeftFacts, 'check'>): string {
	const { kind, why, fix, tickets } = group;
	const which = whichOf(tickets, facts);
	const linked = whichOf(tickets, facts, true);
	const one = tickets.length === 1;
	switch (kind) {
		case 'budget':
			return `Make ${which} smaller or clearer, as Nightjar reached its ${minutesOf(why) === undefined ? 'money' : 'time'} limit on ${one ? 'it' : 'each'}.`;
		case 'passing':
			return `Let Nightjar try ${which} again: ${firstLine(why)}`;
		case 'lasting':
			return `Fix what stopped ${which}: ${firstLine(why)}`;
		case 'unchanged':
			return `Make ${which} clearer, or close ${one ? 'it' : 'them'}, as Nightjar changed no file.`;
		case 'claimed':
			return `Make ${code(facts.check.command)} pass on the branch, so ${which} ${one ? 'counts' : 'count'} as built.`;
		case 'contract':
			return facts.lone
				? `${capital(fix)}.`
				: `On ${one ? '' : 'each of '}${which}, ${fix === '' ? 'fix the text' : fix}.`;
		case 'question':
			return `Answer the questions on ${linked}.`;
		case 'unclear':
			return `Make ${linked} clearer, or build ${one ? 'it' : 'them'} yourself.`;
		case 'asked':
			return `Do what the last comment on ${which} asks.`;
	}
}

// The swap that lets Nightjar build Tickets again, on each; none on a Lone issue, which its own restart covers.
function relabel(
	ids: readonly ItemId[],
	{ waiting, name }: Pick<LeftFacts, 'waiting' | 'name'>,
	signals: SignalNames,
	lone: boolean
): string[] {
	const asked = waiting.filter((w) => ids.includes(w.id));
	if (lone || asked.length === 0) return [];
	const labels = [
		...(asked.some((w) => w.why === NEEDS_INFO) ? [code(signals.needsInfo)] : []),
		...(asked.some((w) => w.why === NEEDS_A_PERSON) ? [code(signals.human)] : [])
	].join(' or ');
	const on = `${asked.length === 1 ? '' : 'each of '}${listed(asked.map((w) => name(w.id)))}`;
	return [`On ${on}, swap the label ${labels} for ${code(signals.ready)}.`];
}

// What the person does about the Tickets a run left, a line for each thing, and after them the swap on those handed back.
function leftLines(
	left: LeftFacts,
	signals: SignalNames,
	lone: boolean
): { readonly asks: readonly string[]; readonly swaps: readonly string[] } {
	const { waiting, waits, name } = left;
	const groups = groupsOf(left, signals);
	const unmarked = waiting.filter((w) => w.why === NOT_MARKED_READY).map((w) => w.id);
	const blockers = blockersOf(waits);
	const states = [...new Set(blockers.map((b) => b.state))];
	return {
		asks: [
			...groups.map((g) => {
				const kept = g.tickets.flatMap((t) => (t.branch === undefined ? [] : [code(t.branch)]));
				const line = groupLine(g, { lone, name, check: left.check });
				return kept.length === 0 ? line : `${line} Saved work: ${listed(kept)}.`;
			}),
			...(unmarked.length === 0
				? []
				: [
						`Add the label ${code(signals.ready)} to ${named('Ticket', unmarked, name)}, or take ${unmarked.length === 1 ? 'it' : 'them'} out of the Feature.`
					]),
			...states.map((state) =>
				waitLine(
					state,
					blockers.filter((b) => b.state === state),
					{ signals, name }
				)
			)
		],
		swaps: relabel(
			groups.flatMap((g) => g.tickets.map((t) => t.id)),
			left,
			signals,
			lone
		)
	};
}

// What a run that ends on something else, such as a fault or a refused push, still asks of the person: the Tickets handed back that wait on them, each with why and where its attempt is, and a Feedback round thrown away (`thrownAway`, its comment's words). None of these has a comment of its own (docs/adr/0073).
export function alsoAsked(left: TicketsFacts, thrownAway?: HandBackWords): string[] {
	const waiting = left.waiting.filter((w) => left.handed.some((h) => h.id === w.id));
	const { asks, swaps } = leftLines({ ...left, waiting, waits: [] }, left.signals, left.lone);
	const reply =
		thrownAway === undefined
			? []
			: [`${thrownAway.move}, as Nightjar's change for it was thrown away.`];
	return [...asks, ...swaps, ...reply];
}

// A comment's words with what else the run asks, before the step that restarts the Feature.
export function withAlso(words: HandBackWords, also: readonly string[]): HandBackWords {
	if (also.length === 0) return words;
	// one option hands the Feature back, so what comes before that swap stands after them all
	if (words.kind === 'options') {
		const after = `First: ${also.join(' ')}`;
		return { ...words, after: words.after === undefined ? after : `${words.after} ${after}` };
	}
	return {
		...words,
		kind: 'steps',
		lines: [...words.lines.slice(0, -1), ...also, ...words.lines.slice(-1)]
	};
}

// The step of a stop: what the check or the Tickets left waiting ask, its first sentence in bold.
function stopLine(_step: HandBackStep, { stop, pull, signals, lone }: StepsFacts): string {
	const read = `**Read why Nightjar stopped** in ${pullLink(pull)}.`;
	if (stop === undefined) return read;
	const { red, check } = stop;
	const left = leftLines(stop, signals, lone);
	const sentences = [
		...(red === null
			? []
			: red.broken
				? [
						'Make the check run.',
						'Fix what stops it on the machine that ran Nightjar, such as a missing dependency.'
					]
				: [
						(red.failing ?? 0) > 0
							? `Fix ${plural(red.failing ?? 0, 'failing test')}.`
							: 'Make the check pass.',
						`Run ${code(check.command)} on ${code(check.branch)}, fix what fails, and push.`
					]),
		...left.asks,
		...left.swaps
	];
	const [first, ...more] = sentences;
	// only Tickets the next build reaches by itself are left
	if (first === undefined) {
		const next = stop.waiting.map((w) => w.id);
		return next.length === 0
			? read
			: `**Nothing to do for ${named('Ticket', next, stop.name)}.** Nightjar builds ${next.length === 1 ? 'it' : 'them'} once you restart.`;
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
		steps.some((s) => s.cause === 'review') || stop?.waiting.some(waitsOnPerson) === true;
	return {
		move: capital(thingsToDo(steps.length)),
		why: `${builtText(facts)}, and the pull request is ${pullLink(facts.pull)}.`,
		kind: 'steps',
		lines: steps.map((step) => STEP_LINES[step.cause](step, facts)),
		after: `${SWAP_BACK} ${code(signals[signal])} for ${code(signals.go)}. Nightjar then continues ${answers ? 'with your answers' : 'from there'}.`
	};
}

// The names of a Review's step (src/step-words.ts) without the glossary's terms, which a Hand-back comment leaves out
const BESIDE_NAMES: Readonly<Record<string, string>> = {
	'Pick a Choice': "Answer the Review's question",
	'Settle your Open issues': "Settle the Review's issues"
};

// What a Conflict fix of a draft that was handed back leaves (docs/adr/1601): `words` are its own, `waits` each step still open with it, in order, by its name, `fromFix` where `words` alone ask it. The comment says why in the fix's words, then every open step, then how to restart.
export function besideWords(
	words: HandBackWords,
	waits: readonly { readonly cause: Cause; readonly name: string; readonly fromFix: boolean }[],
	{ pull, signals }: Pick<BuiltFacts, 'pull' | 'signals'>
): HandBackWords {
	const [only, ...more] = waits;
	const options = words.kind === 'options';
	// the last line of steps restarts the Feature or merges, which here comes after the other steps
	const own = options ? [`${capital(noteMove(words.move))}.`] : words.lines.slice(0, -1);
	// a question is asked on a Ticket or waits on another Feature, not on the pull request
	const named = ({ cause, name }: (typeof waits)[number]) =>
		cause === 'question' ? name : `${BESIDE_NAMES[name] ?? name} in ${pullLink(pull)}`;
	// the fix's Tripwire joined the one step that waited
	const joined = only?.fromFix === false && more.length === 0;
	const restart = `${SWAP_BACK} ${code(signals.human)} for ${code(signals.go)}. Nightjar then continues from there.`;
	return {
		move: joined
			? `Decide: ${named(only).replace(/^K/, 'k')}`
			: more.length === 0
				? words.move
				: capital(thingsToDo(waits.length)),
		why: joined
			? 'Nightjar resolved a merge conflict, and that changed a guarded file too. No Ticket asked for these changes, and they can weaken the checks.'
			: words.why,
		kind: 'steps',
		lines: waits.flatMap((w) => (w.fromFix ? own : [`${named(w)}.`])),
		after: options || words.after === undefined ? restart : `${restart} ${words.after}`
	};
}

// The swap that restarts a Feature a stop left with needs info; a Pull-check fix or a Conflict fix (`revisit`) needs no Go, so there needs info alone comes off.
function restartStep(
	{ signals }: Pick<BuiltFacts, 'signals'>,
	then: string,
	revisit = false
): string {
	return revisit
		? `Remove the label ${code(signals.needsInfo)}. Nightjar then tries the fix again, the next time it runs.`
		: `Swap the label ${code(signals.needsInfo)} for ${code(signals.go)}. Nightjar then ${then}.`;
}

// How a red check's fix rounds ended, after "still fails": a limit that ended them is named, as the person must know which one to change
function triesText(rounds: number, stop: FixStop | undefined): string {
	if (stop === undefined) {
		return rounds === 0
			? ', and Nightjar did not try to fix it.'
			: ` after ${String(rounds)} ${rounds === 1 ? 'try' : 'tries'} to fix it.`;
	}
	const ran = `${String(stop.rounds)} of ${String(stop.limit)} tries`;
	switch (stop.cause) {
		case 'money cap':
			return `. Nightjar stopped at its money limit, ${dollars(stop.spent)} of ${dollars(stop.cap)}, after ${ran}.`;
		case 'round count':
			return stop.rounds >= stop.limit
				? ` after ${String(stop.limit)} ${stop.limit === 1 ? 'try' : 'tries'} to fix it.`
				: `. Nightjar ran out of tries after ${ran}.`;
		case 'same failure':
			return `. Nightjar stopped after ${ran}, as the last one changed nothing.`;
	}
}

export interface RedCheckFacts extends Pick<BuiltFacts, 'tickets' | 'lone' | 'signals'> {
	// the stop, its check red
	readonly stop: StopFacts & { readonly red: NonNullable<StopFacts['red']> };
	// the Ticket the check stopped after, as the Tracker spells it
	readonly ticket: string;
	// the fix rounds that ran, and the limit that ended them when one did
	readonly rounds: number;
	readonly fixStop?: FixStop;
}

// A check that is still red, or could not run, after a Ticket: the command, the branch, and what the other Tickets the stop left ask. The pull request holds the output, so none is quoted.
export function redCheckWords(facts: RedCheckFacts): HandBackWords {
	const { tickets, lone, signals, stop, ticket, rounds, fixStop } = facts;
	const { broken, failing = 0 } = stop.red;
	const command = code(stop.check.command);
	const branch = code(stop.check.branch);
	const { asks, swaps } = leftLines(stop, signals, lone);
	const others = [...asks, ...swaps];
	const unbuilt = tickets.total - tickets.built;
	let left = '';
	if (unbuilt > 0 && others.length > 0) left = ` ${builtText(facts)}.`;
	else if (unbuilt > 0) {
		left = ` The ${unbuilt === 1 ? 'Ticket after it is' : 'Tickets after it are'} not built.`;
	}
	const built = lone ? 'this issue' : `Ticket ${ticket}`;
	const rest = unbuilt > 0 ? 'builds the rest' : null;
	const happened = broken
		? `could not start, so it did not try to fix anything.`
		: `${rounds === 0 && fixStop === undefined ? 'fails' : 'still fails'}${triesText(rounds, fixStop)}`;
	let move = 'Fix the failing check on the branch';
	if (broken) move = `Fix what stops ${command} from running`;
	else if (failing > 0) move = `Fix ${plural(failing, 'failing test')} on the branch`;
	return {
		move,
		why: `Nightjar built ${built}, but ${command} ${happened}${left}`,
		kind: 'steps',
		lines: [
			broken
				? `Run ${command} on the branch ${branch}, on the machine that ran Nightjar, and fix what stops it, such as a missing dependency.`
				: `Run ${command} on the branch ${branch}, fix what fails, and push.`,
			...others,
			restartStep(
				facts,
				broken
					? (rest ?? 'continues from there')
					: `${rest === null ? 'continues from' : `${rest} on top of`} your fix`
			)
		]
	};
}

export interface SetupFacts extends Pick<BuiltFacts, 'signals'> {
	readonly command: string;
	// the worktree a rerun failed in; left out for the first run of setup in it
	readonly folder?: string;
	// why setup ran again, when the build knows it
	readonly again?: string;
	// how many Tickets the branch had built
	readonly built: number;
	// the end of what the command printed
	readonly output: string;
	// a Pull-check fix or a Conflict fix, which no Go starts
	readonly revisit?: boolean;
}

// The repo's `setup` failed, on the machine: in a new worktree before anything was built, or run again in one it had set up before.
export function setupWords(facts: SetupFacts): HandBackWords {
	const { folder, built, output, revisit = false } = facts;
	const command = code(facts.command);
	let why =
		built === 0
			? 'The command failed before any Ticket was started, so nothing is built yet.'
			: 'The command failed, so Nightjar built no more.';
	if (folder !== undefined) {
		const since = facts.again === undefined ? '' : `, as ${facts.again}`;
		why = `Nightjar ran it again in the Feature's worktree${since}. It failed, so the build stopped.`;
	}
	return {
		move: `Fix ${command} on the machine that runs Nightjar`,
		why,
		kind: 'steps',
		lines: [
			folder === undefined
				? `Run ${command} there and fix what it reports.`
				: `Run ${command} in ${code(folder)}, with the network up, until it ends cleanly.`,
			restartStep(facts, 'starts again', revisit)
		],
		details: output
	};
}

// A passing fault that the run no longer tries again by itself. `tries`: how many in a row stopped on one, when they ran out. `also`: the run asks something of the Feature too, so nothing says it is not at fault.
export function passingWords(
	facts: Pick<BuiltFacts, 'signals'> & {
		readonly tries?: number;
		readonly revisit?: boolean;
		readonly also?: boolean;
	}
): HandBackWords {
	const { tries, revisit = false, also = false } = facts;
	const failed = tries === undefined ? '' : `, and ${String(tries)} tries in a row failed`;
	return {
		move: 'Restart this when the network is back',
		why: `The network or a service Nightjar needs was down${failed}. ${also ? 'The' : 'Nothing is wrong with the Feature, and the'} work so far is saved.`,
		kind: 'plain',
		lines: [restartStep(facts, 'continues where it stopped', revisit)]
	};
}

// Any other fault that stopped a build, its Cause a machine problem or unknown. `where` is the place as words after "Nightjar stopped", `reason` the fault's first line, `output` the rest of it when no pull request holds it.
export function faultWords(
	facts: Pick<BuiltFacts, 'signals'> & {
		readonly where: string;
		readonly reason: string;
		readonly output?: string;
		readonly revisit?: boolean;
	}
): HandBackWords {
	const { where, reason, output, revisit = false } = facts;
	const at = where === '' ? '' : ` ${where}`;
	return {
		move: 'Fix what stopped Nightjar',
		why: `Nightjar stopped${at}${reason === '' ? ' on a fault.' : `: ${sentence(reason)}`} It will probably happen again until that is fixed.`,
		kind: 'steps',
		lines: [
			'Fix what that names, in the repo or on the machine that ran Nightjar.',
			restartStep(facts, 'continues where it stopped', revisit)
		],
		...(output === undefined ? {} : { details: output })
	};
}

export interface TicketsFacts extends LeftFacts, Pick<BuiltFacts, 'tickets' | 'lone' | 'signals'> {}

// "The other 3 Tickets are built.", or how far the build is where more is left than the `asked` Tickets.
function othersBuilt({ tickets: { built, total }, lone }: TicketsFacts, asked: number): string {
	if (lone) return '';
	if (built === 0) return ' No Ticket is built yet.';
	if (built + asked < total) return ` ${builtText({ tickets: { built, total }, lone })}.`;
	return built === 1
		? ' The other Ticket is built.'
		: ` The other ${String(built)} Tickets are built.`;
}

// Where the unfinished work of handed-back Tickets is, on the machine that ran the build
function keptWork(tickets: Group['tickets'], opens = 'The unfinished work is saved'): string {
	const branches = tickets.flatMap((t) => (t.branch === undefined ? [] : [code(t.branch)]));
	if (branches.length === 0) return '';
	return ` ${opens} on the local branch${branches.length === 1 ? '' : 'es'} ${listed(branches)}.`;
}

// The move, why and first step of a stop on one thing, whichever Tickets it stopped
function groupParts(
	group: Group,
	facts: TicketsFacts
): { readonly move: string; readonly why: string; readonly fix: string | null } {
	const { kind, why, fix, tickets } = group;
	const which = whichOf(tickets, facts);
	const linked = whichOf(tickets, facts, true);
	const one = tickets.length === 1;
	const it = one ? 'it' : 'them';
	const what = facts.lone ? 'issue' : 'Ticket';
	const texts = one ? `the ${what}` : 'each';
	const command = code(facts.check.command);
	switch (kind) {
		case 'budget':
			return {
				move: `Make ${which} smaller, or let Nightjar try again`,
				why:
					minutesOf(why) === undefined
						? `Nightjar reached its money limit on ${one ? 'it' : 'each'} and did not finish.`
						: `Nightjar worked on ${one ? 'it' : 'each'} for ${minutesOf(why) ?? ''}, its time limit, and did not finish.`,
				fix: `Split ${texts} or make it clearer. Skip this if you only want another try.`
			};
		case 'passing':
			return {
				move: `Let Nightjar try ${which} again`,
				why: `A fault that often goes away by itself stopped ${it}: ${firstLine(why)}`,
				fix: null
			};
		case 'lasting':
			return {
				move: `Fix what stopped ${which}`,
				why: `Nightjar could not build ${it}: ${firstLine(why)} It will probably happen again until that is fixed.`,
				fix: 'Fix what that names, in the repo or on the machine that ran Nightjar.'
			};
		case 'unchanged':
			return {
				move: `Make ${which} clearer, or close ${it}`,
				why: `Nightjar worked on ${it} but changed no file.`,
				fix: `Say in ${texts} what is missing. If nothing is left to do, close it instead.`
			};
		case 'claimed':
			return {
				move: `Make the check pass, so ${which} ${one ? 'counts' : 'count'} as built`,
				why: `Nightjar found the work of ${which} already on the branch, but ${command} fails there.`,
				fix: `Run ${command} on the branch ${code(facts.check.branch)}, fix what fails, and push.`
			};
		case 'contract':
			return {
				move: fix.startsWith('add a heading')
					? `Add acceptance criteria to ${which}`
					: `Fix the text of ${which}`,
				why: `Nightjar can't build ${it} as written, so it has not started ${it}.`,
				fix: groupLine(group, facts)
			};
		case 'question': {
			const count = /^it asked (\d+ questions?)/.exec(why)?.[1];
			return {
				move:
					one && count !== undefined
						? `Answer ${count} about ${which}`
						: `Answer the questions about ${which}`,
				why: `Nightjar has not built ${it} yet, because ${one ? `the ${what} leaves` : 'they leave'} something open.`,
				fix: `Reply to the questions on ${linked}.`
			};
		}
		case 'unclear':
			return {
				move: `Make ${which} clearer, or build ${it} yourself`,
				why: `Nightjar asked about ${it} and still has questions.`,
				fix: `Edit ${linked} to answer the questions there.`
			};
		case 'asked':
			return {
				move: `See to ${which}`,
				why: `${one ? 'It waits' : 'They wait'} on you, so Nightjar has not built ${it}.`,
				fix: groupLine(group, facts)
			};
	}
}

const swapHere = (facts: TicketsFacts, then: string) => {
	const line = restartStep(facts, then);
	return facts.lone ? line : line.replace('Swap', 'Here, swap');
};

// The Tickets a run left, with no draft or no red check to say first: each that needs the person is named, with why, where its attempt is and what to do, in the Feature's one comment (docs/adr/0073).
export function ticketsWords(facts: TicketsFacts): HandBackWords {
	const { waiting, waits, lone, signals, name } = facts;
	const groups = groupsOf(facts, signals);
	const { asks, swaps } = leftLines(facts, signals, lone);
	const [group] = groups;
	const saved = keptWork(groups.flatMap((g) => g.tickets));
	const back = swapHere(facts, saved === '' ? 'continues' : 'continues from the branch');
	if (group !== undefined && asks.length === 1) {
		const { move, why, fix } = groupParts(group, facts);
		const details = group.tickets.find((t) => t.details !== undefined)?.details;
		return {
			move,
			why: `${why}${othersBuilt(facts, group.tickets.length)}${saved}`,
			kind: 'steps',
			lines: [...(fix === null ? [] : [fix]), ...swaps, back],
			...(details === undefined ? {} : { details })
		};
	}
	if (asks.length > 0) {
		const [blocker, ...more] = blockersOf(waits);
		const one = asks.length === 1 && blocker !== undefined && more.length === 0;
		const on = one ? oneWait(blocker, name) : null;
		return {
			move: on?.move ?? capital(thingsToDo(asks.length)),
			why: `${builtText(facts)}. ${on === null ? 'Nightjar needs you for the rest.' : `The rest builds on ${on.on}.`}`,
			kind: 'steps',
			lines: [...asks, ...swaps, back]
		};
	}
	if (waiting.length === 0) {
		return {
			move: 'Add a Ticket, or close this Feature',
			why: 'Nightjar found no Ticket left to build.',
			kind: 'options',
			lines: [
				option(
					'Something is left',
					`add a Ticket for it, then ${swapNeedsInfo(signals)}. Nightjar then builds it.`
				),
				option('Nothing is left', 'close this Feature.')
			]
		};
	}
	return {
		move: 'Restart this Feature',
		why: `${builtText(facts)}. Nightjar did not get to the rest.`,
		kind: 'plain',
		lines: [restartStep(facts, 'builds the rest')]
	};
}

// The headline of a note whose Feature waits on the questions of its Tickets alone, each linked to the comment that asks them: the Feature gets no comment of its own.
export function questionsNote(facts: TicketsFacts): string {
	const asked = facts.handed.filter((h) => facts.waiting.some((w) => w.id === h.id));
	const [only, ...more] = asked;
	const move = noteMove(ticketsWords(facts).move);
	if (only?.link !== undefined && more.length === 0) return `[${move}](${only.link})`;
	return `answer the questions about ${whichOf(asked, facts, true)}`;
}

// A Hand-back comment's move as its Status note says it, after the state word.
export function noteMove(move: string): string {
	const said = move.replace(/^Decide: /, '');
	return `${said.charAt(0).toLowerCase()}${said.slice(1)}`;
}

// A Stranded Feature (docs/adr/0024): the run that took it ended without an outcome. The Tickets it handed back before that got no word of their own, so the comment names each (docs/adr/0073); with none, nothing says the Feature is at fault.
export function strandedWords(facts: TicketsFacts): HandBackWords {
	const { tickets, handed } = facts;
	if (handed.length > 0) {
		const words = ticketsWords(facts);
		return { ...words, why: `Nightjar was interrupted during the build. ${words.why}` };
	}
	const work = 'any unfinished work is still on that machine.';
	const saved = tickets.total === 0 ? capital(work) : `${builtText(facts)}, and ${work}`;
	return {
		move: 'Restart this Feature',
		why: `Nightjar was interrupted during the build, perhaps because the machine was turned off, so nothing is wrong with the Feature. ${saved}`,
		kind: 'plain',
		lines: [restartStep(facts, 'continues where it stopped')]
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

// What a stop before the build says of the item it could not start on. A Lone issue is called an issue.
export interface BeforeBuild {
	readonly lone: boolean;
	readonly signals: SignalNames;
}

const noun = ({ lone }: Pick<BeforeBuild, 'lone'>) => (lone ? 'issue' : 'Feature');

// The swap that gives the Go back to a Feature that built nothing, which carries needs info
const swapNeedsInfo = (n: SignalNames) => `swap the label ${code(n.needsInfo)} for ${code(n.go)}`;

const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

// That swap as a step of its own
const restart = ({ signals }: Pick<BeforeBuild, 'signals'>, where = '') =>
	`${capital(swapNeedsInfo(signals))}${where}.`;

// A Session's or a tool's words as one sentence of a comment: on one line, ending in a stop
const sentence = (said: string) => {
	const line = said.trim().replace(/\s*\n\s*/g, ' ');
	return /[.!?]$/.test(line) ? line : `${line}.`;
};

// What a gap of the Ticket contract asks: what to add or change.
function fixFor(gap: ContractGap, n: SignalNames, name: (id: ItemId) => string): string {
	switch (gap.kind) {
		case 'criteria':
			return `add a heading "Acceptance criteria" with a checklist (${code('- [ ]')}) under it`;
		case 'emptyLine':
			return `give the ${code(`**${gap.name}:**`)} line a value, or remove it`;
		case 'takes':
			return `change the ${code('**Takes:**')} line to a number from 1 to 4, or 2 to 4 model names`;
		case 'ready':
			return `add the label ${code(n.ready)}, or close it`;
		case 'noTicket':
			return 'add an open Ticket, or close the Feature if it is done';
		case 'loop':
			return `break the "blocked by" loop of ${listed(gap.tickets.map(name))}`;
		case 'workflow':
			return gap.known.length === 0
				? `remove the ${code('**Workflow:**')} line`
				: `write ${workflowLines(gap.known)} in place of the ${code('**Workflow:**')} line`;
		case 'blocked':
			return `remove the "blocked by" link to ${name(gap.blocker)}, or finish it first`;
	}
}

export interface ContractFacts extends BeforeBuild {
	// the Feature, or the Lone issue, whose own faults name no Ticket
	readonly feature: ItemId;
	// each fault, on the item that has it
	readonly gaps: readonly { readonly on: ItemId; readonly gap: ContractGap }[];
	readonly name: (id: ItemId) => string;
}

// A Feature or a Lone issue that fails the Ticket contract: each fault said as what to add or change, one line for every fault of one kind.
export function contractWords(facts: ContractFacts): HandBackWords {
	const { lone, signals, feature, gaps, name } = facts;
	const fixes = new Map<string, Set<ItemId>>();
	for (const { on, gap } of gaps) {
		const fix = fixFor(gap, signals, name);
		const items = fixes.get(fix) ?? new Set<ItemId>();
		if (!lone && on !== feature) items.add(on);
		fixes.set(fix, items);
	}
	const lines = [...fixes].map(([fix, items]) =>
		items.size === 0
			? `${capital(fix)}.`
			: `On ${items.size === 1 ? '' : 'each of '}${listed([...items].map(name))}, ${fix}.`
	);
	const criteria = gaps.every((g) => g.gap.kind === 'criteria');
	const items = [...new Set(gaps.map((g) => g.on))];
	const [only = feature] = items;
	const whom = lone
		? 'this issue'
		: items.length === 1
			? name(only)
			: `${String(items.length)} Tickets`;
	const things = plural(lines.length, 'thing');
	return {
		move: criteria
			? `Add acceptance criteria to ${whom}`
			: lone
				? `Fix ${things} in this issue`
				: `Fix ${things} before Nightjar can build this`,
		why: criteria
			? "Nightjar can't tell when the work is done without them, so it has built nothing."
			: "Nightjar can't build it as written, so it has built nothing.",
		kind: 'steps',
		lines: [
			...lines,
			`${restart(facts, lone ? '' : ' here')} Nightjar then builds the ${noun(facts)}.`
		]
	};
}

// A Feature the Preflight says is out of reach, with its reason: the person changes it, or builds it themselves.
export function outOfReachWords(facts: BeforeBuild & { readonly reason: string }): HandBackWords {
	const { signals: n } = facts;
	// the reason goes on the sentence after a colon
	const reason = sentence(facts.reason).replace(/^(It|The|This|A|An)\b/, (w) => w.toLowerCase());
	return {
		move: `Change this ${noun(facts)}, or build it yourself`,
		why: `Nightjar can't build it as written: ${reason} Nothing is built yet.`,
		kind: 'options',
		lines: [
			option(
				'Change it',
				`edit the ${noun(facts)}, or reply here if Nightjar is wrong. Then swap the label ${code(n.human)} for ${code(n.go)}, and Nightjar looks at it again.`
			),
			option('Build it yourself', 'nothing else is needed. Nightjar leaves it alone.')
		]
	};
}

// A question on one line, with its suggested answer beside it, both whole however long
function askedLine({ question, recommendation = '' }: Asked): string {
	const asked = question.trim().replace(/\s*\n\s*/g, ' ');
	return recommendation.trim() === '' ? asked : `${asked} *Suggested: ${sentence(recommendation)}*`;
}

const answers = (questions: readonly Asked[]) => (questions.length === 1 ? 'answer' : 'answers');

export interface TicketQuestionFacts extends BeforeBuild {
	// the Feature as the Tracker spells it
	readonly feature: string;
	readonly questions: readonly Asked[];
}

// A Ticket whose Session asked in place of building: its questions, on the Ticket, and the labels that have it built with the answers. A Lone issue is its own Feature, so it has one label to swap.
export function ticketQuestionWords(facts: TicketQuestionFacts): HandBackWords {
	const { lone, signals: n, feature, questions } = facts;
	const what = lone ? 'issue' : 'Ticket';
	const swapped = lone
		? `Then swap the label ${code(n.needsInfo)} for ${code(n.go)}.`
		: `Then swap the label ${code(n.needsInfo)} for ${code(n.ready)} on this Ticket, and ${code(n.needsInfo)} for ${code(n.go)} on Feature ${feature}.`;
	return {
		move: `Answer ${plural(questions.length, 'question')} about this ${what}`,
		why: `Nightjar has not built it yet, because the ${what} can be read in two ways.`,
		asked: questions,
		kind: 'plain',
		lines: ['Reply here.', `${swapped} Nightjar then builds it with your ${answers(questions)}.`]
	};
}

// A Ticket that still has questions after its last round: it is a person's to make clear or to build. `rounds`: how many times Nightjar may ask, 0 when it asks none.
export function unclearWords(
	facts: TicketQuestionFacts & { readonly rounds: number }
): HandBackWords {
	const { lone, signals: n, feature, questions, rounds } = facts;
	const what = lone ? 'issue' : 'Ticket';
	const times = rounds === 1 ? 'once' : rounds === 2 ? 'twice' : `${inWords(rounds)} times`;
	// a Lone issue carries both labels once its run ends, as it is its own Feature
	const swapped = lone
		? `swap the labels ${code(n.human)} and ${code(n.needsInfo)} for ${code(n.go)}`
		: `swap the label ${code(n.human)} for ${code(n.ready)} on this Ticket, and ${code(n.needsInfo)} for ${code(n.go)} on Feature ${feature}`;
	return {
		move: `Make this ${what} clearer, or build it yourself`,
		why:
			rounds === 0
				? `Nightjar has not built it, as the ${what} leaves something open.`
				: `Nightjar asked about it ${times} and still has questions, so it has not built it.`,
		asked: questions,
		kind: 'options',
		lines: [
			option(
				'Make it clear',
				`edit the ${what} to answer the questions. Then ${swapped}. Nightjar then builds it.`
			),
			option('Build it yourself', 'nothing else is needed. Nightjar leaves it alone.')
		]
	};
}

// The Preflight had questions: nothing is built until a person replies on the Feature and gives the Go.
export function preflightQuestionWords(
	facts: BeforeBuild & { readonly questions: readonly Asked[] }
): HandBackWords {
	const { signals, questions } = facts;
	const n = questions.length;
	return {
		move: `Answer ${plural(n, 'question')} before the build starts`,
		why: `Nightjar read the ${noun(facts)} first and found ${inWords(n)} ${n === 1 ? 'thing' : 'things'} it leaves open. Nothing is built yet.`,
		asked: questions,
		kind: 'plain',
		lines: [
			`Reply here, then ${swapNeedsInfo(signals)}. Nightjar reads your ${answers(questions)} and starts building.`
		]
	};
}

// What a Feature names that Nightjar can't build with: its Workflow, its `**Base:**` or `**Repo:**` line, the repo that line names, or a `**Repos:**` line, which lists many.
export type Unusable =
	// `known` and `others`: the Workflows the Feature could name instead
	| { readonly kind: 'workflow'; readonly named: string; readonly known: readonly string[] }
	| {
			readonly kind: 'brokenWorkflow';
			readonly named: string;
			readonly said: string;
			readonly others: readonly string[];
	  }
	| { readonly kind: 'base' | 'badRepo' | 'unseenRepo'; readonly named: string }
	| { readonly kind: 'noRepo' }
	| { readonly kind: 'repoWithoutConfig'; readonly repo: string }
	| { readonly kind: 'repoConfig'; readonly repo: string; readonly said: string }
	| {
			readonly kind: 'repoDiffers';
			readonly repo: string;
			readonly home: string;
			readonly said: string;
	  }
	| { readonly kind: 'sweep'; readonly id: ItemId };

// Why a run hands a Feature back over what it names: `why` as the run records it, and what the comment says to change.
export interface Refusal {
	readonly why: string;
	readonly unusable: Unusable;
}

const workflowLines = (names: readonly string[]) =>
	names.map((n) => code(`**Workflow:** ${n}`)).join(' or ');

// The move, why and first step for each thing a Feature names that can't be used
function unusableParts(
	unusable: Exclude<Unusable, { kind: 'sweep' }>,
	facts: BeforeBuild & { readonly base: string }
): { readonly move: string; readonly why: string; readonly fix: string } {
	const line = (name: string) => code(`**${name}:**`);
	const fixLine = (name: string) => `Fix the ${line(name)} line`;
	const repoName = code('**Repo:** owner/name');
	switch (unusable.kind) {
		case 'workflow':
			return {
				move: fixLine('Workflow'),
				why: `It names ${code(unusable.named)}, which ${code('factory.json')} does not have.`,
				fix:
					unusable.known.length === 0
						? `Remove the line, as ${code('factory.json')} has none to pick.`
						: `Write ${workflowLines(unusable.known)} in its place, or remove the line.`
			};
		case 'brokenWorkflow':
			return {
				move: `Fix what stops ${code(unusable.named)} from running`,
				why: `This ${noun(facts)} is built with ${code(unusable.named)}, which can't run: ${sentence(unusable.said)}`,
				fix:
					unusable.others.length === 0
						? 'Fix what that names.'
						: `Fix what that names, or write ${workflowLines(unusable.others)} in the ${noun(facts)}.`
			};
		case 'base':
			return {
				move: fixLine('Base'),
				why:
					unusable.named === ''
						? 'It names no branch.'
						: `It names ${code(unusable.named)}, which is not a branch name.`,
				fix: `Write ${code('**Base:** <branch>')} in its place, with the branch to build on, or remove the line to build on ${code(facts.base)}.`
			};
		case 'noRepo':
		case 'badRepo':
			return {
				move: fixLine('Repo'),
				why:
					unusable.kind === 'noRepo'
						? 'It names no repo.'
						: `It names ${code(unusable.named)}, which is not a repo name.`,
				fix: `Write ${repoName} in its place, with the repo to build in.`
			};
		case 'unseenRepo':
			return {
				move: fixLine('Repo'),
				why: `It names ${code(unusable.named)}, and Nightjar finds no repo of that name that it can use.`,
				fix: `Write ${repoName} in its place, with a repo of the same owner or project.`
			};
		case 'repoWithoutConfig':
			return {
				move: `Add ${code('factory.json')} to ${code(unusable.repo)}`,
				why: `The ${line('Repo')} line names ${code(unusable.repo)}, which has no committed ${code('factory.json')}.`,
				fix: `Commit one there, as ${code('nightjar init')} writes it, or name another repo on the line.`
			};
		case 'repoConfig':
			return {
				move: `Fix ${code('factory.json')} in ${code(unusable.repo)}`,
				why: `The ${line('Repo')} line names that repo, and its file can't be used: ${sentence(unusable.said)}`,
				fix: 'Fix what that names, and push.'
			};
		case 'repoDiffers':
			return {
				move: `Make ${code('factory.json')} in ${code(unusable.repo)} match`,
				why: `It must agree with the one in ${code(unusable.home)}, but ${sentence(unusable.said)}`,
				fix: 'Change that setting in one of the two, and push.'
			};
	}
}

// A Feature that names what Nightjar can't build with: the line, and what to write in its place. `base`: the branch a Feature with no `**Base:**` line is built on.
export function unusableWords(
	unusable: Unusable,
	facts: BeforeBuild & { readonly base: string }
): HandBackWords {
	const then = 'Nightjar then starts building.';
	if (unusable.kind === 'sweep') {
		const line = code('**Repos:**');
		return {
			move: `Split this ${noun(facts)} by repo, or remove its ${line} line`,
			why: `That line lists several repos, and Nightjar builds one repo for each Feature. Nothing is built yet.`,
			kind: 'options',
			lines: [
				option(
					'One Feature for each repo',
					`run ${code(`nightjar sweep ${unusable.id}`)}, then start the Features it makes.`
				),
				option('One repo only', `remove the line. ${restart(facts)} ${then}`)
			]
		};
	}
	const { move, why, fix } = unusableParts(unusable, facts);
	return {
		move,
		why: `${why} Nothing is built yet.`,
		kind: 'steps',
		lines: [fix, `${restart(facts)} ${then}`]
	};
}

// What the Tickets of a Feature wait on outside it: a Blocking Feature, or a blocker that has none
export interface BlockedFacts extends BeforeBuild {
	// how many open Tickets the Feature has
	readonly tickets: number;
	readonly waits: readonly BlockedTicket[];
	readonly name: (id: ItemId) => string;
}

type Wait = NonNullable<BlockedTicket['state']> | 'unknown';

// One thing the Feature waits for: the Blocking Feature where that is what moves, else the blocker itself
interface Blocker {
	readonly state: Wait;
	readonly id: ItemId;
	// the blocker, which a merged Blocking Feature left open
	readonly ticket: ItemId;
	readonly feature: ItemId | null;
	readonly pull: BlockedTicket['pull'];
}

function blockersOf(waits: readonly BlockedTicket[]): Blocker[] {
	const found = new Map<string, Blocker>();
	for (const b of waits) {
		const state: Wait =
			b.state === null || (b.feature === null && b.state !== 'no-feature') ? 'unknown' : b.state;
		const itself = state === 'merged-open' || state === 'no-feature' || state === 'unknown';
		const id = itself ? b.blocker : (b.feature?.id ?? b.blocker);
		const key = `${state} ${id}`;
		if (!found.has(key)) {
			found.set(key, {
				state,
				id,
				ticket: b.blocker,
				feature: b.feature?.id ?? null,
				pull: b.pull
			});
		}
	}
	return [...found.values()];
}

const blockingPull = ({ reference, url }: NonNullable<BlockedTicket['pull']>) =>
	`[${reference}](${url})`;

// The step for all the blockers in one state, which names each
function waitLine(
	state: Wait,
	of: readonly Blocker[],
	{ signals, name }: Pick<BlockedFacts, 'signals' | 'name'>
): string {
	const one = of.length === 1;
	const ids = listed(of.map((b) => name(b.id)));
	const features = `Feature${one ? '' : 's'} ${ids}`;
	const them = one ? 'it' : 'them';
	const pulls = listed(
		of.map((b) => (b.pull === null ? `the pull request of ${name(b.id)}` : blockingPull(b.pull)))
	);
	switch (state) {
		case 'draft':
			return `Review and merge ${pulls}.`;
		case 'no-go':
			return `Add the label ${code(signals.go)} to ${features}. Review and merge what Nightjar then opens.`;
		case 'queued':
			return `Wait for Nightjar to build ${features}, then review and merge ${them}.`;
		case 'waiting':
			return `Do what the ${one ? 'comment' : 'comments'} on ${features} ${one ? 'asks' : 'ask'}, then merge ${one ? 'its pull request' : 'their pull requests'}.`;
		case 'merged-open':
			return `Close ${ids} if the work there is done, or finish it first.`;
		case 'no-feature':
			return `Get ${ids} built and merged, then close ${them}.`;
		case 'unknown':
			return `Merge the work of ${ids}, so that ${one ? 'it closes' : 'they close'}.`;
	}
}

// The move and what the Feature builds on, when it waits for one thing
function oneWait(
	b: Blocker,
	name: BlockedFacts['name']
): { readonly move: string; readonly on: string } {
	const id = name(b.id);
	const feature = b.feature === null ? id : name(b.feature);
	switch (b.state) {
		case 'draft': {
			const pull = b.pull === null ? `of ${id}` : blockingPull(b.pull);
			return {
				move: b.pull === null ? `Merge the pull request ${pull} first` : `Merge ${pull} first`,
				on: `${id}, whose pull request${b.pull === null ? '' : ` ${pull}`} is not merged yet`
			};
		}
		case 'no-go':
			return { move: `Start Feature ${id} first`, on: `${id}, which is not started yet` };
		case 'queued':
			return {
				move: `Wait for Feature ${id}, then merge it`,
				on: `${id}, which is queued and has no pull request yet`
			};
		case 'waiting':
			return { move: `See to Feature ${id} first`, on: `${id}, which is waiting on a person` };
		case 'merged-open':
			return {
				move: `Close ${id} first`,
				on: `${feature}, whose pull request is merged but left ${id} open`
			};
		case 'no-feature':
			return { move: `Close ${id} first`, on: `${id}, which is open and has no Feature` };
		case 'unknown':
			return { move: `Get ${id} merged first`, on: `${id}, which is still open` };
	}
}

// A Feature no Ticket of which can be built until something outside it moves: what to do for each state a blocker is in, then the Go.
export function blockedWords(facts: BlockedFacts): HandBackWords {
	const { tickets, waits, name } = facts;
	const blockers = blockersOf(waits);
	const states = [...new Set(blockers.map((b) => b.state))];
	const [first, ...more] = blockers;
	const one = first !== undefined && more.length === 0 ? oneWait(first, name) : null;
	const builds = facts.lone
		? 'the issue'
		: tickets === 1
			? 'the Ticket'
			: tickets === 2
				? 'both Tickets'
				: `all ${String(tickets)} Tickets`;
	return {
		move: one?.move ?? `Finish ${plural(blockers.length, 'thing')} elsewhere first`,
		why: `This ${noun(facts)} builds on ${one?.on ?? 'work that is not merged yet'}. Nothing is built here so far.`,
		kind: 'steps',
		lines: [
			...states.map((state) =>
				waitLine(
					state,
					blockers.filter((b) => b.state === state),
					facts
				)
			),
			`${restart(facts, ' here')} Nightjar then builds ${builds}.`
		]
	};
}

// A Go on a branch whose pull request merged, and which clashes with `base`: the branch can't be built on.
export function mergedClashWords(o: {
	readonly lone: boolean;
	// the merged pull request's web address, when the Code host gives one
	readonly url?: string;
	readonly base: string;
}): HandBackWords {
	const what = noun(o);
	const number = /\/(\d+)\/?$/.exec(o.url ?? '')?.[1];
	const pull =
		o.url === undefined
			? 'its pull request'
			: number === undefined
				? `[its pull request](${o.url})`
				: `its pull request [#${number}](${o.url})`;
	return {
		move: `Close this ${what}, or say what is left`,
		why: `You restarted it, but ${pull} is already merged, and the old branch no longer fits with ${code(o.base)}.`,
		kind: 'options',
		lines: [
			option('Nothing is left', `close this ${what}.`),
			option('Something is left', `write a new ${what} for it.`)
		]
	};
}

// The name of the Code host a pull request is on, as a person knows it; null for an address that names none of them.
const hostOf = ({ url }: Pull): string | null => {
	if (url.startsWith('https://github.com/')) return 'GitHub';
	return /^https:\/\/(dev\.azure\.com|[^/]+\.visualstudio\.com)\//.test(url)
		? 'Azure DevOps'
		: null;
};

// "Nightjar tried 3 times and could not fix it.", for a fix of a pull request that had `tried` tries
const triedSentence = (tried: number, fix: string, what: string) =>
	tried === 0
		? `Nightjar did not try to ${fix} ${what}.`
		: `Nightjar tried ${times(tried)} and could not ${fix} ${what}.`;

// A draft whose Pull checks Nightjar could not make green. `tried`: how many Pull-check fix rounds it had.
export function pullChecksWords(
	facts: Pick<BuiltFacts, 'pull' | 'signals'> & {
		readonly failed: readonly Pick<FailedCheck, 'check' | 'job'>[];
		readonly tried: number;
	}
): HandBackWords {
	const { pull, signals, failed, tried } = facts;
	// the job where the Code host names one, as that is what its page lists
	const jobs = [...new Set(failed.map((f) => (f.job === '' ? f.check : f.job)))];
	const one = jobs.length === 1;
	const host = hostOf(pull);
	const where = host === null ? 'on the pull request' : `on ${host}`;
	return {
		move: `Fix the failing CI ${one ? 'job' : 'jobs'} on ${pullLink(pull)}`,
		why: `The code is built, but the ${one ? 'job' : 'jobs'} ${listed(jobs.map(code))} ${one ? 'fails' : 'fail'} ${where}. ${triedSentence(tried, 'fix', one ? 'it' : 'them')}`,
		kind: 'options',
		lines: [
			option('Fix it yourself', 'push to the branch, then merge when CI is green.'),
			option('Let Nightjar rebuild', `${swap(signals)}.`)
		]
	};
}

// A draft whose conflicts with `base` are a person's now.
export function conflictWords(facts: {
	readonly pull: Pull;
	readonly base: string;
	// how many Conflict fixes it had
	readonly tried: number;
	// it conflicts again after the last one it may have
	readonly atLimit: boolean;
	// the merge of `base` had no conflict: what failed is the check over it
	readonly clean: boolean;
	// the local branch what the Conflict fix tried is kept on
	readonly side: string | null;
}): HandBackWords {
	const { pull, tried, atLimit, clean, side } = facts;
	const base = code(facts.base);
	const changed = clean
		? `it no longer works with the new ${base}`
		: `${base} has changed in the same places`;
	const left = atLimit
		? `${changed} again. Nightjar resolved conflicts here ${times(tried)} before and stops there by itself.`
		: `${changed}. ${triedSentence(tried, clean ? 'fix' : 'resolve', 'it')}`;
	return {
		move: clean
			? `Fix ${pullLink(pull)} so that it works with ${base}`
			: `Resolve the merge conflict in ${pullLink(pull)}`,
		why: `The code is built, but ${left}`,
		kind: 'steps',
		lines: [
			`Merge ${base} into the branch, ${clean ? 'fix what fails' : 'resolve the conflict'}, and push.`,
			'Review and merge the pull request.'
		],
		...(side === null
			? {}
			: { after: `What Nightjar tried is on the local branch ${code(side)}, if you want it.` })
	};
}

// A push the Code host rejected because a person pushed first: Nightjar's work waits on the local branch `side`.
export function branchMovedWords({
	side,
	signals
}: {
	readonly side: string;
	readonly signals: SignalNames;
}): HandBackWords {
	return {
		move: 'Choose whose changes to continue from',
		why: `You pushed to the branch while Nightjar was working on it, so Nightjar did not push its own changes. They are saved on the local branch ${code(side)}, on the machine that ran it.`,
		kind: 'options',
		lines: [
			option('Continue by hand', 'copy over what you want from that branch.'),
			option('Let Nightjar continue from your commits', `${swap(signals)}.`)
		]
	};
}

// A Feedback round that was thrown away. `left`: how many comments it leaves unanswered.
export function thrownAwayWords({
	pull,
	signals,
	left
}: Pick<BuiltFacts, 'pull' | 'signals'> & { readonly left: number }): HandBackWords {
	const one = left === 1;
	return {
		move: `Reply to ${plural(left, 'comment')} on ${pullLink(pull)}`,
		why: 'Nightjar tried to act on the feedback there, but its change did not work and was thrown away.',
		kind: 'options',
		lines: [
			option('Handle it yourself', `answer or fix ${one ? 'it' : 'them'} in the pull request.`),
			option(
				'Let Nightjar try again',
				`make the ${one ? 'comment' : 'comments'} clearer, then swap the label ${code(signals.needsInfo)} for ${code(signals.go)}.`
			)
		]
	};
}

// The words that open the headline of picks past the limit, by which the Queue knows it has said it.
export const PICKS_PAST_LIMIT = 'Say if Nightjar should act on your picks';

// A request for changes, or picks, on a pull request that has had its `limit` automatic Feedback rounds.
export function feedbackLimitWords({
	pull,
	signals,
	limit,
	picks
}: Pick<BuiltFacts, 'pull' | 'signals'> & {
	readonly limit: number;
	readonly picks: boolean;
}): HandBackWords {
	const done =
		limit === 0
			? 'Nightjar makes no changes to this pull request by itself.'
			: `Nightjar has already done ${plural(limit, 'round')} of ${picks ? 'changes' : 'them'} on this pull request and stops there by itself.`;
	return {
		move: picks
			? `${PICKS_PAST_LIMIT} in ${pullLink(pull)}`
			: `Say if Nightjar should keep changing ${pullLink(pull)}`,
		why: `${picks ? "You picked answers to the Review's questions" : 'You asked for more changes'}, but ${done}`,
		kind: 'options',
		lines: [
			option('Yes, continue', `${swap(signals)}. Nightjar then does one more round.`),
			option('No', 'make the changes yourself on the branch.')
		]
	};
}

// A push the Code host refused for a secret. It names each file and line the Code host gave, and never the secret.
export function secretFoundWords({
	host,
	spots,
	branch,
	signals
}: {
	readonly host: string;
	readonly spots: readonly SecretSpot[];
	// the local branch that still holds the commits with it
	readonly branch: string;
	readonly signals: SignalNames;
}): HandBackWords {
	const [first, ...more] = spots;
	let found = 'it found a key in it';
	if (first !== undefined && more.length === 0) {
		const line = first.line === null ? '' : `, line ${String(first.line)},`;
		found = `${code(first.file)}${line} contains a key`;
	} else if (first !== undefined) {
		found = `${listed(spots.map((s) => code(spotText(s))))} contain a key`;
	}
	return {
		move: 'Remove a secret from the branch',
		why: `${host} refused the push because ${found}. Nothing was pushed.`,
		kind: 'steps',
		lines: [
			'Cancel the key where it was created. Treat it as leaked.',
			`Remove it from every commit on the local branch ${code(branch)}, on the machine that ran Nightjar.`,
			`${swap(signals).replace('swap', 'Swap')}. Nightjar then pushes again and continues.`
		]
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
