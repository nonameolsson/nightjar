// The Status note's words (docs/adr/0012, GLOSSARY.md): one pure function from a Feature's state to the Markdown Nightjar keeps on it.
import { causeArticle, causeOf, causeWords, type Cause } from './cause.js';
import { footer, footerStart, linkTerms, withoutTermLinks } from './footer.js';
import { plain } from './gate.js';
import { localStamp } from './limit.js';
import { nextStepText, pullStepLine, type NextStep } from './next-step.js';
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

// Everything a Status note says, in the order it says it.
export interface StatusNote {
	// left out on a note no run has written, such as the one a Source's "happened again" makes: no Signal is on the Feature, so no state word may say one is
	readonly state?: NoteState;
	// when a paused run tries the Feature again, as an ISO date; left out when nothing tries it again on its own
	readonly until?: string;
	// one sentence that says what the state means for this Feature now
	readonly sentence: string;
	// why the Feature waits on a person (cause.ts), on a Waiting on you note, or why the run tries it again, on a Paused note after a passing fault (docs/adr/0038); left out on any other, and on one written before Causes were
	readonly cause?: Cause;
	// what a Lone issue, or a Feature as a run takes it, lacks against the Ticket contract, one fault a line, listed under the Cause; left out of any other note
	readonly faults?: readonly string[];
	// a Lone issue is its own Ticket, so it lists none
	readonly tickets: readonly NoteTicket[];
	// `yourMove`: the pull request body holds what the person does, in the Your move box at its top, so a Waiting on you note says its Next step in one line that points there
	readonly pull: { readonly url: string; readonly yourMove?: boolean } | null;
	// null when there is nothing for a person to do
	readonly next: NextStep | null;
	// oldest first
	readonly earlier: readonly EarlierRun[];
	readonly logbook: LogbookPointer;
	// when the note was written, as an ISO date; kept in a hidden line under the headline so the next build dates this headline when it moves under Earlier runs
	readonly at?: string;
}

// When a paused run goes on, in the person's local time with its weekday and date ("Tue 1 Dec 00:00"), as every Pause says it; the date is always there, as the note is read later than it was written. `zone` is an IANA name, the machine's by default.
export const untilText = (at: string, zone?: string): string => localStamp(new Date(at), zone);

// The state word and the sentence, the line the note opens with; a pause says until when, as "**Paused** until <time>: <why>". The pull request body never opens with it, as it says no state (docs/adr/0049).
export const headline = (
	state: NoteState,
	sentence: string,
	until?: string,
	zone?: string
): string =>
	`**${STATE_WORDS[state]}**${until === undefined ? '' : ` until ${untilText(until, zone)}`}: ${sentence}`;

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

// The sentence of the note a Feedback round ends on when it landed: how many of the replies it answered, and how many it left, which the pull request lists.
export function feedbackAnsweredSentence(o: {
	readonly pull: number;
	readonly answered: number;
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
	return `Feedback round on #${String(o.pull)} ${done}${rest}.`;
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

// What a new comment on a Feature or Ticket says when it needs a person (docs/adr/0012): it stands on its own, so the notification alone says what happened and what to do.
export interface WaitingComment {
	// a hidden line the comment opens with, by which Nightjar finds it again, such as the one on a Ticket's questions
	readonly mark?: string;
	// the login the comment opens by @mentioning, so the Tracker notifies them: the owner a Nightjar App acts for (`Tracker.owner`, docs/adr/0051), whom GitHub notifies of an @mention by another login. Left out where Nightjar acts as the owner, who it would only mention to themselves; the Status note never mentions anyone.
	readonly mention?: string;
	// the sentence after "Waiting on you"
	readonly sentence: string;
	// why, in one to three plain lines
	readonly cause: string;
	// the raw output behind the cause, such as a failed command's end; quoted only when no pull request holds it
	readonly output?: string;
	// quote `output` even when a pull request is there, as it holds none of it, such as a failed setup rerun's
	readonly quoteOutput?: boolean;
	// where the full output is when the Feature has a pull request: the link, and the section of its body. `yourMove`: the body the build just wrote holds what the person does, in the Your move box at its top, so the comment is the headline and the link alone: it lists no cause, repeats no Next step and names no section.
	readonly pull?: { readonly url: string; readonly section?: string; readonly yourMove?: boolean };
	readonly next: NextStep;
	readonly logbook: LogbookPointer;
}

// `cause`: why the Feature waits, whose Article (cause.ts) the footer links.
export function waitingCommentText(c: WaitingComment, cause: Cause): string {
	const signature = footer(causeArticle(cause));
	const mention = c.mention === undefined ? '' : `@${c.mention} `;
	const top = `${c.mark === undefined ? '' : `${c.mark}\n`}${mention}${headline('waiting', c.sentence)}`;
	// the first use of each term in the comment links to the Words page; a quoted output and the hidden mark are left alone
	if (c.pull?.yourMove === true) {
		return `${linkTerms([top, `The pull request: ${c.pull.url}`, logbookLine(c.logbook)].join('\n\n'))}${signature}`;
	}
	const parts = [top, c.cause.trim()];
	if (c.pull !== undefined) {
		parts.push(
			c.pull.section === undefined
				? `The pull request: ${c.pull.url}`
				: `More in the pull request ${c.pull.url}, in its “${c.pull.section}” section.`
		);
	}
	if (c.pull === undefined || c.quoteOutput === true) {
		const quoted = quotedOutput(c.output ?? '');
		if (quoted !== '') parts.push(quoted);
	}
	if (c.next.length > 0) parts.push(nextStepText(c.next));
	parts.push(logbookLine(c.logbook));
	return `${linkTerms(parts.join('\n\n'))}${signature}`;
}

// The comment on a build a passing fault stopped, which the run tries again by itself (docs/adr/0038). It stands on its own, as a waiting comment does: Paused until the next try, the Cause, the pull request when there is one, the Next step and where the Logbook is.
export function retryCommentText(c: {
	readonly sentence: string;
	// when the run tries the Feature again, as an ISO date
	readonly until: string;
	readonly next: NextStep;
	readonly pull?: string;
	readonly logbook: LogbookPointer;
}): string {
	const parts = [headline('paused', c.sentence, c.until), causeText('passing')];
	if (c.pull !== undefined) parts.push(`The pull request: ${c.pull}`);
	parts.push(nextStepText(c.next), logbookLine(c.logbook));
	return `${parts.join('\n\n')}${footer(causeArticle('passing'))}`;
}

const day = (at: string) => at.slice(0, 10);

// the hidden line that says when the note was written
const AT_PREFIX = '<!-- nightjar:at ';
const atLine = (at: string) => `${AT_PREFIX}${at} -->`;

// the hidden line that names the Cause, by which a reader knows it whatever its label says; the label is the visible line a person reads
const CAUSE_PREFIX = '<!-- nightjar:cause ';
const causeLine = (cause: Cause) => `${CAUSE_PREFIX}${cause} -->`;

// The line a Waiting on you note names its Cause in, under its headline.
export const causeText = (cause: Cause): string => `**Cause**: ${causeWords(cause).label}`;

// The value of a hidden line that opens with `prefix`, or undefined when the note has none.
const hidden = (lines: readonly string[], prefix: string): string | undefined =>
	lines.find((l) => l.startsWith(prefix))?.slice(prefix.length, -' -->'.length);

const earlierLine = (r: EarlierRun) =>
	`- ${day(r.at)} · ${r.state === undefined ? r.sentence : headline(r.state, r.sentence)}`;

const earlierSection = (earlier: readonly EarlierRun[]) =>
	`**Earlier runs**\n\n${earlier.map(earlierLine).join('\n')}`;

// `zone`: the IANA time zone the headline's "until" is said in, the machine's by default.
export function statusNoteText(note: StatusNote, zone?: string): string {
	const written = note.at === undefined ? '' : `\n${atLine(note.at)}`;
	const named = note.cause === undefined ? '' : `\n${causeLine(note.cause)}`;
	const top =
		note.state === undefined
			? note.sentence
			: headline(note.state, note.sentence, note.until, zone);
	const lead = [`${STATUS_MARKER}\n${top}${written}${named}`];
	if (note.cause !== undefined) lead.push(causeText(note.cause));
	if (note.faults !== undefined && note.faults.length > 0) {
		lead.push(note.faults.map((f) => `- ${f}`).join('\n'));
	}
	// a note that hands the Feature to a person links the first use of each term in its headline, Cause and faults; `readStatusNote` reads the headline back without the links
	const parts = [note.state === 'waiting' ? linkTerms(lead.join('\n\n')) : lead.join('\n\n')];
	if (note.tickets.length > 0) {
		parts.push(`**Tickets**\n\n${note.tickets.map(ticketLine).join('\n')}`);
	}
	if (note.pull !== null) parts.push(`**Pull request**: ${note.pull.url}`);
	if (note.next !== null && note.next.length > 0) {
		// a Waiting on you note whose pull request holds what the person does points there in one line
		const one =
			note.state === 'waiting' && note.pull?.yourMove === true
				? pullStepLine(note.pull.url, note.next)
				: null;
		parts.push(one === null ? nextStepText(note.next) : `**Next step**\n\n${one}`);
	}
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

// a paused headline's time is local ("Tue 1 Dec 00:00"); a note written before said it in UTC ("2026-12-01 00:00 UTC"), and still reads
const HEADLINE =
	/^\*\*([^*]+)\*\*(?: until (?:\d{4}-\d\d-\d\d \d\d:\d\d UTC|\p{L}+ \d{1,2} \p{L}+ \d\d:\d\d))?: (.*)$/u;
const EARLIER_LINE = /^- (\d{4}-\d\d-\d\d) · (?:\*\*([^*]+)\*\*: )?(.*)$/;
const EARLIER_SECTION = /\*\*Earlier runs\*\*\n\n- [^\n]*(?:\n- [^\n]*)*/;

// `fallbackAt` dates a headline whose note carries no time, as one written before the note kept it.
export function readStatusNote(body: string, fallbackAt: string): NoteRead {
	const text = body.replaceAll('\r\n', '\n');
	const lines = text.split('\n');
	const at = hidden(lines, AT_PREFIX);
	let current: EarlierRun | null = null;
	const match = HEADLINE.exec(lines.find((l) => l.startsWith('**')) ?? '');
	const state = stateOf(match?.[1] ?? '');
	if (match !== null && state !== undefined) {
		current = { at: at ?? fallbackAt, state, sentence: withoutTermLinks(match[2] ?? '') };
	}
	const earlier: EarlierRun[] = [];
	for (const line of EARLIER_SECTION.exec(text)?.[0].split('\n').slice(2) ?? []) {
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

const TICKETS_SECTION = /\*\*Tickets\*\*\n\n((?:- [^\n]*(?:\n|$))+)/;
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

// What a Status note in the Waiting on you state says to the person: its headline's sentence as the reason, its Next step's lines as the Next step, and its Cause, unknown on a note written before Causes were or naming one this code does not know. Null for a note in any other state, or one whose headline cannot be read.
export function waitingOfNote(
	body: string,
	at: string
): { readonly why: string; readonly next: string[]; readonly cause: Cause } | null {
	const { current } = readStatusNote(body, at);
	if (current?.state !== 'waiting') return null;
	const text = body.replaceAll('\r\n', '\n');
	const lines = NEXT_STEP.exec(text)?.[1] ?? '';
	const next = lines
		.split('\n')
		.filter((l) => l !== '')
		.map((l) => l.replace(/^\d+\. /, ''));
	return { why: current.sentence, next, cause: causeOf(hidden(text.split('\n'), CAUSE_PREFIX)) };
}

// Whether `line` is a headline: a state word in bold, then its sentence. A pull request body opened with one before it opened with the line of how the build ended (docs/adr/0049).
export function isHeadline(line: string): boolean {
	const match = HEADLINE.exec(line);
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
