// Why a Feature stands where it does, in the page's words: one phrase for each rule of `standingOf` and each reason `offBoardOf` gives, which the Fleet shows beside a Feature's Standing and the other views may reuse.
import { html, type Html } from './html.js';
import { escapeHtml as escape } from './markdown.js';
import type {
	OffBoard,
	OffBoardBecause,
	Standing,
	StandingAnswer,
	StandingBecause
} from './standing.js';

// The Signal a Feature in Waiting on you carries, where the page knows which: the Waiting on you list names it
export type WaitingSignal = 'needs info' | 'needs a person';

// Where a Feature is, as a view reads it: on the Board, with its answer and the Signal it carries where the page knows it, or off the Board and why
export type Placement =
	{ readonly on: StandingAnswer; readonly carries?: WaitingSignal } | { readonly off: OffBoard };

// The Standing of a placed Feature; null for one off the Board
export const placedStanding = (p: Placement): Standing | null => ('on' in p ? p.on.standing : null);

// What a phrase fills in: the day a pull request merged (null where the page cannot read it), and the Signal a waiting Feature carries
interface Said {
	readonly date: Html | null;
	readonly carries: string;
}

// "merged on Dec 2", or, where the page cannot read the day, that it is not known: standingOf keeps such a merge in Merged rather than hide it
const mergedOn = (date: Html | null) =>
	date === null
		? html`its pull request merged, on a day the page cannot read`
		: html`its pull request merged on ${date}`;

// One phrase for each `StandingBecause` and each `OffBoardBecause`
export const REASON_WORDS = {
	held: () => html`a Slot holds it`,
	stranded: () => html`the run that took it ended without an outcome`,
	signal: (s) => html`it carries ${escape(s.carries)}`,
	failed: () => html`its last Build failed and it has no Go`,
	go: () => html`it has the Go`,
	openUnlisted: () => html`its pull request is open, though its issue is closed or not yours`,
	draftOpen: () => html`its draft is open and nothing waits on it`,
	pullOpen: () => html`its pull request is open and nothing waits on it`,
	logbookOnly: () => html`its draft's state is not read yet`,
	merged: (s) => mergedOn(s.date),
	noSignal: () => html`it has no Signal yet`,
	pullClosed: () => html`its pull request closed without merging`,
	mergedLongAgo: (s) => mergedOn(s.date),
	unlisted: () =>
		html`the Tracker lists it nowhere (closed, not yours, or a Signal the Shelf skips)`,
	unknown: () => html`the Tracker is not read yet`
} as const satisfies Readonly<Record<StandingBecause | OffBoardBecause, (s: Said) => Html>>;

// The word a Feature on no Mat gets where a Standing's word would be
export const OFF_BOARD_WORD = 'Not on the Board';

// A day, as the phrase of a merge says it; null for a moment the page cannot read
const dayHtml = (iso: string): Html | null => {
	const when = new Date(iso);
	if (iso === '' || Number.isNaN(when.getTime())) return null;
	const text = when.toLocaleDateString([], { month: 'short', day: 'numeric' });
	return html`<time datetime="${escape(iso)}">${escape(text)}</time>`;
};

// Why the Feature is where it is, in words
export function reasonHtml(p: Placement): Html {
	if ('off' in p) {
		const date = p.off.because === 'mergedLongAgo' ? dayHtml(p.off.at) : null;
		return REASON_WORDS[p.off.because]({ date, carries: '' });
	}
	const { on } = p;
	return REASON_WORDS[on.because]({
		date: dayHtml(on.pull?.at ?? on.since ?? ''),
		carries: p.carries ?? 'needs info or needs a person'
	});
}
