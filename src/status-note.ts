// The Status note's words (docs/adr/0012, GLOSSARY.md): one pure function from a Feature's state to the Markdown Nightjar keeps on it.
import { causeArticle, causeOf, type Cause } from './cause.js';
import { footer, footerStart, linkTerms, withoutTermLinks } from './footer.js';
import { plain } from './gate.js';
import { localStamp } from './limit.js';
import { HAND_BACK, handsBack, type NextStep } from './next-step.js';
import type { TicketProgress } from './status-shape.js';
import { STATUS_MARKER, type ItemId } from './tracker.js';

// The Board's state words, one table for the Status note, the pull request and the page, so none of them drifts from the others.
export const STATE_WORDS = {
	shelf: 'Shelf',
	queue: 'Queue',
	building: 'Building',
	waiting: 'Waiting on you',
	paused: 'Paused',
	pull: 'Pull request',
	merged: 'Merged',
	stopped: 'Stopped'
} as const;

export type NoteState = keyof typeof STATE_WORDS;

// A Ticket as the note lists it: its state, and the link to the comment that handed it back, when one did.
export interface NoteTicket extends TicketProgress {
	readonly handBack?: string;
}

// One earlier run of the Feature, as one line under Earlier runs.
export interface EarlierRun {
	// when it ended, as an ISO date
	readonly at: string;
	// left out on a line that is no run of the build, such as a Source's "happened again"
	readonly state?: NoteState;
	readonly sentence: string;
}

// Where the Feature's Logbook is, which the note names and never holds.
export interface LogbookPointer {
	readonly feature: ItemId;
	// the Session the run was last in; null before its first. The Logbook line does not print it: a Session's id is a UUID no person reads, and the Logbook names it.
	readonly session: string | null;
}

// One Hand-back step as a Status note lists it (docs/adr/0066)
export interface NoteStep {
	// a hand-back has one step of each Cause, so it tells the steps apart when one is ticked
	readonly cause: Cause;
	// its name, such as "Pick a Choice"
	readonly title: string;
	// one sentence on why it asks
	readonly why: string;
	// the line the Hand-back comment has for it, which a view reads back; left out, a view says the name and why
	readonly said?: string;
	// where the page acts on it
	readonly act: string;
	// where the Tracker or the Code host shows it
	readonly read: readonly { readonly text: string; readonly url: string }[];
	// a person did it before the note was written, so it is ticked from the start and the headline does not count it
	readonly done?: true;
}

// Everything a Status note says, in the order it says it.
export interface StatusNote {
	// left out on a note no run has written, such as the one a Source's "happened again" makes: no Signal is on the Feature, so no state word may say one is
	readonly state?: NoteState;
	// when a paused run tries the Feature again, as an ISO date; left out when nothing tries it again on its own
	readonly until?: string;
	// one sentence that says what the state means for this Feature now: its reason, which a view reads back and Earlier runs keep
	readonly sentence: string;
	// what the note shows a person after its state, where that is not `sentence`: on a hand-back the comment's headline (`noteMove`, src/hand-back.ts), else the reason with what happens next. The note then keeps `sentence` in a hidden line
	readonly shown?: string;
	// when a person merged the pull request, as an ISO date, which a Merged note opens with
	readonly mergedAt?: string;
	// why the Feature waits on a person (cause.ts), on a Waiting on you note, or why the run tries it again, on a Paused note after a passing fault (docs/adr/0038); kept in a hidden line. Left out on any other, and on one written before Causes were
	readonly cause?: Cause;
	// a Lone issue is its own Ticket, so it lists none
	readonly tickets: readonly NoteTicket[];
	readonly pull: { readonly url: string } | null;
	// the Next step of a Waiting on you note, which it keeps in hidden lines, as the comment it links says it; null on any other
	readonly next: NextStep | null;
	// the Hand-back steps of a Waiting on you note that asks more than one: the note then counts how many are left and lists each with a box, with the step of `next` that hands the Feature back after them. One step, or none, leaves the note as it is
	readonly steps?: readonly NoteStep[];
	// the head of the Feature's branch the run ended on, which the note names under its headline, as a newer commit may have settled what it says; left out where the branch holds no commit of its own. Only the states of `COMMIT_STATES` name it.
	readonly commit?: string;
	// oldest first
	readonly earlier: readonly EarlierRun[];
	readonly logbook: LogbookPointer;
	// when the note was written, as an ISO date; kept in a hidden line under the headline so the next build dates this headline when it moves under Earlier runs
	readonly at?: string;
}

// When a paused run goes on, in the person's local time with its weekday and date ("Tue 1 Dec 00:00"), as every Pause says it; the date is always there, as the note is read later than it was written. `zone` is an IANA name, the machine's by default.
export const untilText = (at: string, zone?: string): string => localStamp(new Date(at), zone);

// The state word and the sentence, the line the note opens with; a pause says until when, as "**Paused until <time>:** <why>". The pull request body never opens with it, as it says no state (docs/adr/0049).
export const headline = (
	state: NoteState,
	sentence: string,
	until?: string,
	zone?: string
): string =>
	`**${STATE_WORDS[state]}${until === undefined ? '' : ` until ${untilText(until, zone)}`}:** ${sentence}`;

// The line a Merged note opens with, "**Merged on 26 December.** Nothing is left to do.": the merge's day is in UTC, as every date a note gives.
export const mergedHeadline = (mergedAt: string, sentence: string): string => {
	const on = new Date(mergedAt).toLocaleDateString('en-GB', {
		day: 'numeric',
		month: 'long',
		timeZone: 'UTC'
	});
	return `**${STATE_WORDS.merged} on ${on}.** ${sentence}`;
};

// A commit as a person reads it, short as git prints one.
export const shortCommit = (commit: string): string => commit.slice(0, 7);

// The states a run ends a Feature in that a person's newer commit may settle: Building is still being written, and Merged is settled already.
const COMMIT_STATES: ReadonlySet<NoteState> = new Set(['waiting', 'paused', 'pull', 'stopped']);

const commitText = (commit: string) =>
	`Written for \`${shortCommit(commit)}\`. If the pull request has a newer commit, some of this may already be settled.`;

// The Building sentence: which Ticket the run is on, as "Ticket 3 of 5: <title>", and the Try when a Passing fault has the Session run again. `ticket` is null for a Lone issue, which is its own Ticket and has no place in a list. While a Feedback round runs it names the pull request and how many replies the round answers.
export function buildingSentence(at: {
	readonly ticket: { readonly place: number; readonly of: number; readonly title: string } | null;
	// the Ticket's build ended and its commit is on the branch
	readonly built?: boolean;
	readonly retry?: { readonly attempt: number; readonly of: number };
	readonly feedbackRound?: { readonly pull: number; readonly replies: number };
	// the Take of a Ticket with a Takes line now building, the `k`th of `of`
	readonly take?: { readonly k: number; readonly of: number };
}): string {
	const retry =
		at.retry === undefined
			? ''
			: `, retrying after a fault (try ${String(at.retry.attempt)} of ${String(at.retry.of)})`;
	if (at.feedbackRound !== undefined) {
		const { pull, replies } = at.feedbackRound;
		return `Feedback round on #${String(pull)}, answering ${String(replies)} ${replies === 1 ? 'reply' : 'replies'}${retry}.`;
	}
	const take =
		at.take === undefined || at.built === true
			? ''
			: `, take ${String(at.take.k)} of ${String(at.take.of)}`;
	if (at.ticket === null) return `Nightjar is building this issue${take}${retry}.`;
	const { place, of, title } = at.ticket;
	const which = `Ticket ${String(place)} of ${String(of)}${take}`;
	return at.built === true ? `${which} built: ${title}` : `${which}: ${title}${retry}`;
}

// What follows the count of what a Feedback round answered when `noChange` of the `answered` needed no change; nothing when each had a change.
export function noChangeClause(answered: number, noChange: number): string {
	if (noChange === 0) return '';
	return noChange === answered
		? ': no change was needed'
		: `; no change was needed for ${String(noChange)} of them`;
}

// The sentence of the note a Feedback round ends on when it landed: how many of the replies it answered, how many of those needed no change, and how many it left, which the pull request lists.
export function feedbackAnsweredSentence(o: {
	readonly pull: number;
	readonly answered: number;
	readonly noChange?: number;
	readonly left: number;
}): string {
	const total = o.answered + o.left;
	const replies = total === 1 ? 'reply' : 'replies';
	const done =
		o.left === 0
			? `answered ${String(total)} ${replies}`
			: `answered ${String(o.answered)} of ${String(total)} replies`;
	const rest =
		o.left === 0 ? '' : `; ${String(o.left)} left unanswered, listed in the pull request`;
	const none = noChangeClause(o.answered, o.noChange ?? 0);
	return `Feedback round on #${String(o.pull)} ${done}${none}${rest}.`;
}

// The Waiting on you sentence of a Stranded Feature (docs/adr/0024): the run that took it at `startedAt`, an ISO date, said nothing of how it ended. The hour and minute are UTC, as every time a note gives.
export const strandedSentence = (startedAt: string): string =>
	`the run that took this Feature at ${startedAt.slice(11, 16)} UTC ended without an outcome.`;

export function logbookLine({ feature }: LogbookPointer): string {
	return `Logbook: nightjar ui → #${feature} (on the machine that ran it)`;
}

function ticketLine(t: NoteTicket): string {
	const why = t.why === undefined ? '' : `, ${t.why}`;
	const link = t.handBack === undefined ? '' : ` ([why](${t.handBack}))`;
	return `- #${t.id} ${t.title}: ${t.state}${why}${link}`;
}

// The most lines of a command's output a comment on the Tracker holds.
export const EXCERPT_LINES = 15;

// The end of some output, colour codes stripped, cut to at most EXCERPT_LINES lines with a line of "…" where it was cut; where the failure says itself. Empty when the output holds nothing.
export function excerptOf(output: string): string {
	const lines = plain(output)
		.replaceAll('\r\n', '\n')
		.split('\n')
		.map((l) => l.trimEnd());
	while (lines[0] === '') lines.shift();
	while (lines.at(-1) === '') lines.pop();
	if (lines.length <= EXCERPT_LINES) return lines.join('\n');
	return ['…', ...lines.slice(-(EXCERPT_LINES - 1))].join('\n');
}

// A code block that no backticks inside it can end early.
function codeBlock(text: string): string {
	const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
	const fence = '`'.repeat(Math.max(3, longest + 1));
	return `${fence}\n${text}\n${fence}`;
}

// The end of some output as a code block, as a comment quotes it; empty when the output holds nothing.
export function quotedOutput(output: string): string {
	const excerpt = excerptOf(output);
	return excerpt === '' ? '' : codeBlock(excerpt);
}

// The headline of a hand-back that asks several moves, `left` of them still open, as its Status note says it; the Hand-back comment opens with the same words.
export const thingsToDo = (left: number): string =>
	left === 0
		? 'restart this Feature, as every step is done'
		: `do ${String(left)} thing${left === 1 ? '' : 's'} before Nightjar can go on`;

// How a note written before ADR 0073 counts them, which a tick keeps
const stepsSentence = (left: number): string =>
	left === 0 ? 'Ready for the Go' : `${String(left)} step${left === 1 ? '' : 's'}, then the Go`;

const day = (at: string) => at.slice(0, 10);

// the hidden line that says when the note was written
const AT_PREFIX = '<!-- nightjar:at ';
const atLine = (at: string) => `${AT_PREFIX}${at} -->`;

// the hidden line that names the Cause, by which a reader knows it; the Article the comment links explains it to a person
const CAUSE_PREFIX = '<!-- nightjar:cause ';
const causeLine = (cause: Cause) => `${CAUSE_PREFIX}${cause} -->`;

// The hidden lines that keep what a view reads back and the note does not show: its reason, where the note shows another sentence, and on a Waiting on you note the lines of its Next step, one each. A line for a step of a step list names its Cause, by which `tickedNote` drops it.
const WHY_PREFIX = '<!-- nightjar:why ';
const NEXT_PREFIX = '<!-- nightjar:next ';
const STEP_NEXT_PREFIX = '<!-- nightjar:next-step ';

const oneLine = (text: string) => text.replace(/\s*[\r\n]\s*/g, ' ');

// Text as a hidden line holds it: one line with no `<` or `>`, so it can neither end the comment early nor open a marker of its own. Backslash escapes, as the Azure DevOps Adapter reads `&lt;` and `&gt;` back as the characters.
const HIDDEN_ESCAPES: Readonly<Record<string, string>> = {
	'\\': '\\\\',
	'<': '\\u003c',
	'>': '\\u003e'
};
const escaped = (text: string) => oneLine(text).replace(/[\\<>]/g, (c) => HIDDEN_ESCAPES[c] ?? c);
const unescaped = (text: string) =>
	text.replace(/\\(\\|u003c|u003e)/g, (_, c) => (c === '\\' ? '\\' : c === 'u003c' ? '<' : '>'));

const whyLine = (sentence: string) => `${WHY_PREFIX}${escaped(sentence)} -->`;
const nextLine = (line: string) => `${NEXT_PREFIX}${escaped(line)} -->`;
const stepNextLine = (s: NoteStep) =>
	`${STEP_NEXT_PREFIX}${s.cause} ${escaped(s.said ?? stepSaid(s.title, s.why))} -->`;

// A step's line: its number, its box, its name and why, its links, and a hidden mark that names its Cause. The boxes are Nightjar's to write, so they are no GitHub task-list checkboxes.
const OPEN_BOX = '☐';
const DONE_BOX = '☑';
const STEP_LINE = /^\d+\. (☐|☑) \*\*(.*?)\*\*: (.*?) \[.*<!-- nightjar:step (\w+) -->$/;

const stepLine = (s: NoteStep, i: number): string => {
	const links = [
		`[Act on it on the page](${s.act})`,
		...s.read.map((r) => `[${r.text}](${r.url})`)
	].join(' · ');
	return `${String(i + 1)}. ${s.done === true ? DONE_BOX : OPEN_BOX} **${s.title}**: ${s.why} ${links} <!-- nightjar:step ${s.cause} -->`;
};

// A step of a step list as a view says it, without its box and links
const stepSaid = (title: string, why: string) => `${title}: ${why}`;

// The list a note with several steps shows, then the step of `next` that hands the Feature back (docs/adr/0066). Any other note shows no Next step: the comment it links says it.
function stepsSection(steps: readonly NoteStep[], next: NextStep | null): string {
	const back = next?.findLast(handsBack);
	const after = `The page links open \`nightjar ui\` on the machine that ran Nightjar.${back === undefined ? '' : ` ${back}`}`;
	return `**Next step**\n\n${steps.map(stepLine).join('\n')}\n\n${after}`;
}

// The Causes of the steps a Status note has ticked
export const tickedSteps = (body: string): ReadonlySet<Cause> =>
	new Set(
		body.split(/\r?\n/).flatMap((line) => {
			const [, box, , , cause] = STEP_LINE.exec(line) ?? [];
			return box === DONE_BOX ? [causeOf(cause)] : [];
		})
	);

// The hidden lines a view reads a note's Next step back from, which only a Waiting on you note keeps.
function keptLines(note: StatusNote, steps: readonly NoteStep[] | undefined): string[] {
	if (note.state !== 'waiting') return [];
	if (steps === undefined) return (note.next ?? []).map(nextLine);
	const back = note.next?.findLast(handsBack);
	const open = steps.filter((s) => s.done !== true);
	return [...open.map(stepNextLine), ...(back === undefined ? [] : [nextLine(back)])];
}

// the line a Waiting on you note opens with, up to its sentence; a note written before ADR 0073 has the colon outside the bold
const WAITING_OPEN = `**${STATE_WORDS.waiting}:** `;

const LINKED = /^\[(.*)\]\(([^()\s]+)\)$/;
// The link that holds a whole sentence, as `linkedNote` wrote it: its words and its address; null for a sentence with none.
function wholeLink(sentence: string): { readonly text: string; readonly url: string } | null {
	const [, text, url] = LINKED.exec(sentence) ?? [];
	// links side by side match too, but the first one ends inside
	return text === undefined || url === undefined || text.includes('](') ? null : { text, url };
}

// a link can hold no other link
const withoutLinks = (text: string) => text.replaceAll(/\[([^\]]*)\]\([^()\s]*\)/g, '$1');

// A Waiting on you note with its sentence linked to the comment at `url`, which waits on the person (docs/adr/0073), in place of any link it had; any other note, and one written before ADR 0073, as it is.
export function linkedNote(body: string, url: string): string {
	const text = body.replaceAll('\r\n', '\n');
	const lines = text.split('\n');
	const top = lines.findIndex((l) => l.startsWith('**'));
	const said = lines[top];
	if (said?.startsWith(WAITING_OPEN) !== true) return body;
	const sentence = said.slice(WAITING_OPEN.length);
	const words = wholeLink(sentence)?.text ?? withoutLinks(sentence);
	lines[top] = `${WAITING_OPEN}[${words}](${url})`;
	const linked = lines.join('\n');
	return linked === text ? body : linked;
}

// A step list's headline once `left` of its steps are open, in the form the note has: its link stays.
function recounted(said: string, left: number): string {
	if (!said.startsWith(WAITING_OPEN)) {
		return linkTerms(`**${STATE_WORDS.waiting}**: ${stepsSentence(left)}`);
	}
	const link = wholeLink(said.slice(WAITING_OPEN.length));
	const words = thingsToDo(left);
	return `${WAITING_OPEN}${link === null ? words : `[${words}](${link.url})`}`;
}

// A Status note with each of `done`'s steps ticked and its headline counting what is left, or saying to restart once none is; the note as it is when it is not Waiting on you, or holds no open step of `done`.
export function tickedNote(body: string, done: ReadonlySet<Cause>): string {
	const text = body.replaceAll('\r\n', '\n');
	if (readStatusNote(text, '').current?.state !== 'waiting') return body;
	let left = 0;
	const lines = text.split('\n').map((line) => {
		const [, box, , , cause] = STEP_LINE.exec(line) ?? [];
		if (box !== OPEN_BOX) return line;
		if (!done.has(causeOf(cause))) {
			left += 1;
			return line;
		}
		return line.replace(OPEN_BOX, DONE_BOX);
	});
	if (lines.join('\n') === text) return body;
	const top = lines.findIndex((l) => l.startsWith('**'));
	lines[top] = recounted(lines[top] ?? '', left);
	const ticked = lines.flatMap((line) => {
		const [, box, , , cause] = STEP_LINE.exec(line) ?? [];
		return box === DONE_BOX && cause !== undefined ? [`${STEP_NEXT_PREFIX}${cause} `] : [];
	});
	return lines.filter((line) => !ticked.some((p) => line.startsWith(p))).join('\n');
}

// The value of a hidden line that opens with `prefix`, or undefined when the note has none.
const hidden = (lines: readonly string[], prefix: string): string | undefined =>
	lines.find((l) => l.startsWith(prefix))?.slice(prefix.length, -' -->'.length);

const earlierLine = (r: EarlierRun) =>
	`- ${day(r.at)} · ${r.state === undefined ? r.sentence : `**${STATE_WORDS[r.state]}**: ${r.sentence}`}`;

const EARLIER_CLOSE = '\n\n</details>';

// The earlier runs, folded under how many there are, so the state now is not buried.
const earlierSection = (earlier: readonly EarlierRun[]) =>
	`<details>\n<summary>Earlier runs: ${String(earlier.length)}</summary>\n\n${earlier.map(earlierLine).join('\n')}${EARLIER_CLOSE}`;

// A pull request as the note links it, by its number where its address ends in one; Azure DevOps writes it with a "!".
function pullText(url: string): string {
	const [, kind, number] = /\/([^/]+)\/(\d+)\/?$/.exec(url) ?? [];
	const named = number === undefined ? '' : ` ${kind === 'pullrequest' ? '!' : '#'}${number}`;
	return `[Pull request${named}](${url})`;
}

// "4 of 4 Tickets built · Pull request #7": how far the build is; null on a note that has neither, as a Lone issue's before its draft.
function countLine({ tickets, pull }: StatusNote): string | null {
	const built = tickets.filter((t) => t.state === 'built').length;
	const total = tickets.length;
	const parts = [
		...(total === 0
			? []
			: [`${String(built)} of ${String(total)} Ticket${total === 1 ? '' : 's'} built`]),
		...(pull === null ? [] : [pullText(pull.url)])
	];
	return parts.length === 0 ? null : parts.join(' · ');
}

// `zone`: the IANA time zone the headline's "until" is said in, the machine's by default.
export function statusNoteText(note: StatusNote, zone?: string): string {
	const { state, until, mergedAt } = note;
	const steps = state === 'waiting' && (note.steps?.length ?? 0) > 1 ? note.steps : undefined;
	const shown =
		steps === undefined
			? (note.shown ?? note.sentence)
			: thingsToDo(steps.filter((s) => s.done !== true).length);
	// one line, so no text in it starts a line that reads as a hidden one
	const sentence = oneLine(shown);
	let top = sentence;
	if (state === 'merged' && mergedAt !== undefined) top = mergedHeadline(mergedAt, sentence);
	else if (state !== undefined) top = headline(state, sentence, until, zone);
	const hiddenLines = [
		...(note.at === undefined ? [] : [atLine(note.at)]),
		...(note.cause === undefined ? [] : [causeLine(note.cause)]),
		...(state === 'waiting' || (state !== undefined && shown !== note.sentence)
			? [whyLine(note.sentence)]
			: []),
		...keptLines(note, steps)
	];
	const parts = [[STATUS_MARKER, top, ...hiddenLines].join('\n')];
	if (note.commit !== undefined && state !== undefined && COMMIT_STATES.has(state)) {
		parts.push(commitText(note.commit));
	}
	const count = countLine(note);
	if (count !== null) parts.push(count);
	if (note.tickets.length > 0) parts.push(note.tickets.map(ticketLine).join('\n'));
	if (steps !== undefined) parts.push(stepsSection(steps, note.next));
	if (note.earlier.length > 0) parts.push(earlierSection(note.earlier));
	parts.push(logbookLine(note.logbook));
	// a note with no Cause is explained by the pull request's Article when it has a pull request, else the Go's
	const article =
		note.cause !== undefined
			? causeArticle(note.cause)
			: note.pull !== null
				? 'pull-request'
				: 'the-go';
	return `${parts.join('\n\n')}${footer(article)}`;
}

// What the headline of a Feature that no run has built says: a Source made it and it waits for the Go. It is no run, so a build does not move it under Earlier runs.
export const NOT_BUILT = 'Nightjar has not built this Feature yet; it waits for the Go.';

// A Status note read back: its headline as a run, and its Earlier runs, oldest first. There is no store for either; the note's own text is it.
export interface NoteRead {
	// null when the note's headline cannot be read
	readonly current: EarlierRun | null;
	readonly earlier: EarlierRun[];
}

// STATE_WORDS's own keys, which are the states and nothing else
const NOTE_STATES = Object.keys(STATE_WORDS).filter((s): s is NoteState =>
	Object.hasOwn(STATE_WORDS, s)
);
const stateOf = (word: string): NoteState | undefined =>
	NOTE_STATES.find((s) => STATE_WORDS[s] === word);

// "**Paused until Tue 1 Dec 00:00:** why", "**Merged on 26 December.** why", or any other state as "**Building:** why"
const HEADLINE = /^\*\*(\p{L}[\p{L} ]*?)(?: until [^*]+| on \d{1,2} \p{L}+)?[:.]\*\* (.*)$/u;
// A note written before ADR 0073 has the colon outside the bold. A paused headline's time is local ("Tue 1 Dec 00:00"), and before that was in UTC ("2026-12-01 00:00 UTC").
const OLD_HEADLINE =
	/^\*\*([^*]+)\*\*(?: until (?:\d{4}-\d\d-\d\d \d\d:\d\d UTC|\p{L}+ \d{1,2} \p{L}+ \d\d:\d\d))?: (.*)$/u;
const headlineOf = (line: string) => HEADLINE.exec(line) ?? OLD_HEADLINE.exec(line);

const EARLIER_LINE = /^- (\d{4}-\d\d-\d\d) · (?:\*\*([^*]+)\*\*: )?(.*)$/;
// folded, or under a plain heading, as a note written before ADR 0073 and one on a Tracker that can't fold have them
const EARLIER_SECTION =
	/(?:\*\*Earlier runs\*\*|<details>\n<summary>Earlier runs: \d+<\/summary>)\n\n(- [^\n]*(?:\n- [^\n]*)*)(?:\n\n<\/details>)?/;

// A Status note for a Tracker that can't fold text: its earlier runs stand under a plain heading, which `readStatusNote` reads as well.
export const unfoldedEarlier = (body: string): string =>
	body.replace(EARLIER_SECTION, (_, lines: string) => `**Earlier runs**\n\n${lines}`);

// `fallbackAt` dates a headline whose note carries no time, as one written before the note kept it.
export function readStatusNote(body: string, fallbackAt: string): NoteRead {
	const text = body.replaceAll('\r\n', '\n');
	const lines = text.split('\n');
	const at = hidden(lines, AT_PREFIX);
	let current: EarlierRun | null = null;
	const match = headlineOf(lines.find((l) => l.startsWith('**')) ?? '');
	const state = stateOf(match?.[1] ?? '');
	if (match !== null && state !== undefined) {
		const why = hidden(lines, WHY_PREFIX);
		const said = why === undefined ? (match[2] ?? '') : unescaped(why);
		current = { at: at ?? fallbackAt, state, sentence: withoutTermLinks(said) };
	}
	const earlier: EarlierRun[] = [];
	for (const line of EARLIER_SECTION.exec(text)?.[1]?.split('\n') ?? []) {
		const m = EARLIER_LINE.exec(line);
		if (m === null) continue;
		const word = m[2];
		const earlierState = word === undefined ? undefined : stateOf(word);
		// a line whose word is not a state word keeps the word in its sentence
		const said = word !== undefined && earlierState === undefined ? `**${word}**: ` : '';
		earlier.push({
			at: m[1] ?? '',
			...(earlierState === undefined ? {} : { state: earlierState }),
			sentence: `${said}${withoutTermLinks(m[3] ?? '')}`
		});
	}
	return { current, earlier };
}

// the list stands under the line that counts what is built, or under a heading, as in a note written before ADR 0073
const TICKETS_SECTION =
	/^(?:\*\*Tickets\*\*|\d+ of \d+ Tickets? built[^\n]*)\n\n((?:- [^\n]*(?:\n|$))+)/m;
// `- #<id> <title>: <state>`, then `, <why>` and ` ([why](<link>))` when the line has them; the title is the longest that leaves a state after it
const TICKET_LINE =
	/^- #(\S+) (.*): (built|building|waiting)(?:, (.*?))?(?: \(\[why\]\((\S+)\)\))?$/;

// The Tickets a Status note lists, as `ticketLine` wrote them, in its order: a note written over it, such as Merged, keeps them. None on a note that lists none, as a Lone issue's does.
export function ticketsOfNote(body: string): NoteTicket[] {
	const lines = TICKETS_SECTION.exec(body.replaceAll('\r\n', '\n'))?.[1] ?? '';
	return lines.split('\n').flatMap((line): NoteTicket[] => {
		const m = TICKET_LINE.exec(line);
		const [, id, title, state, said, link] = m ?? [];
		if (id === undefined || title === undefined) return [];
		if (state !== 'built' && state !== 'building' && state !== 'waiting') return [];
		return [
			{
				id,
				title,
				state,
				...(said === undefined ? {} : { why: said }),
				...(link === undefined ? {} : { handBack: link })
			}
		];
	});
}

// The sentence of a Feature whose pull request a person merged (docs/adr/0048), dated by the merge, which is in UTC as every date a note gives.
export const mergedSentence = (mergedAt: string): string =>
	`Its pull request was merged on ${mergedAt.slice(0, 10)}, so its work is on the base branch and nothing waits on anyone.`;

// a Next step is numbered lines, or, on a note whose pull request holds what the person does, one line with no number
const NEXT_STEP = /\*\*Next step\*\*\n\n((?:\d+\. [^\n]*(?:\n|$))+|[^\n]+)/;

// A Next step line as a view says it: a step of a list as its name and why, without its box and links; none for a step done.
const saidLine = (line: string): string[] => {
	const [, box, title, why] = STEP_LINE.exec(line) ?? [];
	if (box === undefined) return [line.replace(/^\d+\. /, '')];
	return box === DONE_BOX ? [] : [stepSaid(title ?? '', why ?? '')];
};

// The Next step lines a note keeps hidden, in its order. Read from the lines under the headline alone, before the first blank one, so no text further down adds to them. None on a note written before it kept them.
function keptNext(lines: readonly string[]): string[] {
	const end = lines.indexOf('');
	return lines.slice(0, end < 0 ? lines.length : end).flatMap((line) => {
		if (line.startsWith(NEXT_PREFIX)) {
			return [unescaped(line.slice(NEXT_PREFIX.length, -' -->'.length))];
		}
		if (!line.startsWith(STEP_NEXT_PREFIX)) return [];
		const said = line.slice(STEP_NEXT_PREFIX.length, -' -->'.length);
		return [unescaped(said.slice(said.indexOf(' ') + 1))];
	});
}

// The Next step lines as the note shows them, for one written before it kept them hidden
function shownNext(text: string): string[] {
	const found = NEXT_STEP.exec(text);
	const lines = (found?.[1] ?? '').split('\n').filter((l) => l !== '');
	const next = lines.flatMap(saidLine);
	// after a step list comes the step that hands the Feature back
	if (lines.some((l) => STEP_LINE.test(l))) {
		const rest = text.slice((found?.index ?? 0) + (found?.[0].length ?? 0));
		const after = rest.split('\n\n').find((p) => p.includes(HAND_BACK));
		if (after !== undefined) next.push(after.slice(after.indexOf(HAND_BACK)).trim());
	}
	return next;
}

// What a Status note in the Waiting on you state says to the person: its reason, its Next step's lines (of a step list, the steps still open, then the step that hands the Feature back), and its Cause, unknown on a note written before Causes were or naming one this code does not know. Each comes from the note's hidden lines, as the note shows only the comment's headline; a note written before it kept the reason and the Next step there gives them by what it shows. Null for a note in any other state, or one whose headline cannot be read.
export function waitingOfNote(
	body: string,
	at: string
): { readonly why: string; readonly next: string[]; readonly cause: Cause } | null {
	const { current } = readStatusNote(body, at);
	if (current?.state !== 'waiting') return null;
	const text = body.replaceAll('\r\n', '\n');
	const lines = text.split('\n');
	const kept = keptNext(lines);
	return {
		why: current.sentence,
		next: kept.length > 0 ? kept : shownNext(text),
		cause: causeOf(hidden(lines, CAUSE_PREFIX))
	};
}

// Whether `line` is a headline: a state word in bold, then its sentence. A pull request body opened with one before it opened with the line of how the build ended (docs/adr/0049).
export function isHeadline(line: string): boolean {
	const match = headlineOf(line);
	return match !== null && stateOf(match[1] ?? '') !== undefined;
}

// The note's text with its Earlier runs set to `earlier`, the rest as it was; for a change that is not a build's, such as a Source saying it happened again.
export function withEarlier(body: string, earlier: readonly EarlierRun[]): string {
	const section = earlierSection(earlier);
	if (EARLIER_SECTION.test(body)) return body.replace(EARLIER_SECTION, () => section);
	const at = body.lastIndexOf('\n\nLogbook: ');
	if (at >= 0) return `${body.slice(0, at)}\n\n${section}${body.slice(at)}`;
	const end = footerStart(body);
	return end >= 0
		? `${body.slice(0, end)}\n\n${section}${body.slice(end)}`
		: `${body}\n\n${section}`;
}

const AGAIN = /^Happened again, (\d+) times? since (.+)\.$/;

// A Source's "happened again" as the line under Earlier runs says it: how many times, and since when.
export const againSentence = (times: number, since: string): string =>
	`Happened again, ${String(times)} ${times === 1 ? 'time' : 'times'} since ${since}.`;

// The count and the time a "happened again" line says, or null for any other line.
export function readAgain(line: EarlierRun): { times: number; since: string } | null {
	const m = AGAIN.exec(line.sentence);
	return line.state === undefined && m !== null ? { times: Number(m[1]), since: m[2] ?? '' } : null;
}

const RESOLVED = /^Resolved at (.+)\.$/;

// An alertmanager Source's "resolved" as the line under Earlier runs says it: when a poll first found its alert group no longer firing.
export const resolvedSentence = (at: string): string => `Resolved at ${at}.`;

// The time a "resolved" line says, or null for any other line.
export function readResolved(line: EarlierRun): { at: string } | null {
	const m = RESOLVED.exec(line.sentence);
	return line.state === undefined && m !== null ? { at: m[1] ?? '' } : null;
}
