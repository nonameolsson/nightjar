// Why a Feature stands where it does, in the page's words: one phrase for each rule `standingOf` placed it by, and for each reason `offBoardOf` gives for a Feature on no Mat. The Fleet says them beside a line's Standing; any view that says why reads this one table, so a reason reads the same everywhere.
import type { OffBoard, OffBoardReason, StandingAnswer, StandingReason } from './standing.js';

// Which Signal a Feature that waits on the person carries, where the page knows it: needs info or needs a person
export type Asks = 'info' | 'person';

// Where a Feature is, as a view that says why reads it: its Standing's answer, or why it is on no Mat; with the Signal it carries where it waits on the person and the page knows which
export type Placed = (StandingAnswer | OffBoard) & { readonly asks?: Asks };

// What a Feature with no Standing says in its place
export const NOT_ON_BOARD = 'Not on the Board';

// What a page cannot tell of a pull request it knows only from a Logbook
export const PULL_NOT_READ = 'its state is not read yet';

const SIGNAL_WORDS = { info: 'needs info', person: 'needs a person' } as const satisfies Readonly<
	Record<Asks, string>
>;

// the Signal it carries, by name where the page knows which, else both
const carries = (asks: Asks | undefined) =>
	asks === undefined ? 'needs info or needs a person' : SIGNAL_WORDS[asks];

// a day as the phrase says it, such as "Nov 3", in the page's one English whatever the host's locale; a date the page cannot read is said as it was written
function dayText(iso: string): string {
	const when = new Date(iso);
	return Number.isNaN(when.getTime())
		? iso
		: when.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// that its pull request merged, and on which day where the page knows it
const mergedOn = (at: string | undefined) =>
	at === undefined || at === ''
		? 'its pull request merged, on a day not known'
		: `its pull request merged on ${dayText(at)}`;

// what a phrase reads of the Feature beyond its reason: the Signal it carries, and when its pull request merged
interface Said {
	readonly asks?: Asks | undefined;
	readonly at?: string | undefined;
}

// One phrase per reason, said after the Standing's word, or after "Not on the Board"
export const REASON_WORDS = {
	held: () => 'a Slot holds it',
	stranded: () => 'the run that took it ended without an outcome',
	signal: (s) => `it carries ${carries(s.asks)}`,
	lastFailed: () => 'its last Build failed and it has no Go',
	go: () => 'it has the Go',
	unlistedOpen: () => 'its pull request is open, though the Feature is closed or not yours',
	signalOpen: (s) => `it carries ${carries(s.asks)} and its pull request is open`,
	openDraft: () => 'its draft is open and nothing waits on it',
	openPublished: () => 'its pull request is open and nothing waits on it',
	logbookOnly: () => "its draft's state is not read yet",
	merged: (s) => mergedOn(s.at),
	noSignal: () => 'it has no Signal yet',
	closedPull: () => 'its pull request closed without merging',
	mergedLongAgo: (s) => mergedOn(s.at),
	unlisted: () => 'the Tracker does not list it',
	unknown: () => 'the Tracker is not read yet'
} as const satisfies Readonly<Record<StandingReason | OffBoardReason, (s: Said) => string>>;

// What may lie behind a reason the page cannot settle, longer than a line's cell has room for: the line's opened Builds say it
export const REASON_MORE: Partial<Record<StandingReason | OffBoardReason, string>> = {
	unlisted:
		'The Tracker does not list this Feature: it is closed, assigned to someone else, or carries a Signal the Shelf skips.'
};

// The phrase for where a Feature is: its reason in words, with the Signal it carries and the day its pull request merged where the reason names them
export function reasonText(p: Placed): string {
	const at = p.standing === null ? ('at' in p ? p.at : undefined) : p.pull?.at;
	return REASON_WORDS[p.because]({ asks: p.asks, at });
}
