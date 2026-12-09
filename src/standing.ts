// A Feature's Standing (GLOSSARY.md): where it stands in its life, worked out by one rule from what the page knows of it. The Board, the Table and the Overview all read this one answer, so they cannot drift apart.
import type { LogbookEntry } from './logbook.js';

// In the order a Feature moves.
export const STANDINGS = ['shelf', 'queue', 'building', 'waiting', 'pull', 'merged'] as const;
export type Standing = (typeof STANDINGS)[number];

// One thing .factory/ records of a Feature's builds, as the rule reads it: a build began, or how one ended.
export type Mark =
	| { readonly kind: 'started'; readonly at: string }
	| { readonly kind: 'failed'; readonly at: string; readonly why: string }
	// a draft pull request: a new one (`created`), or the branch's open one with a new body
	| { readonly kind: 'pull'; readonly at: string; readonly url: string; readonly created: boolean }
	| { readonly kind: 'paused'; readonly at: string; readonly why: string }
	| { readonly kind: 'stopped'; readonly at: string }
	// handed to a person with needs info or needs a person, which the Tracker's Signals say better
	| { readonly kind: 'handed'; readonly at: string };

// Who moves next on a Feature: the person (`you`) or Nightjar. A Feature in Merged has no next move.
export type Mover = 'you' | 'nightjar';

// How Nightjar says a person stopped a piece of work, in a ledger line's outcome and a Logbook's thrownAway.
export const STOPPED_BY_A_PERSON = 'stopped by a person';

// The marks of a Feature's Logbook entries, oldest first.
export function logbookMarks(entries: readonly LogbookEntry[]): Mark[] {
	return entries.flatMap((e): Mark[] => {
		const { at } = e;
		switch (e.kind) {
			case 'buildStarted':
				return [{ kind: 'started', at }];
			case 'fault':
				return [{ kind: 'failed', at, why: e.why }];
			case 'pullOpened':
				return [{ kind: 'pull', at, url: e.url, created: e.created }];
			case 'paused':
				return [{ kind: 'paused', at, why: e.why }];
			case 'handed':
				return [{ kind: 'handed', at }];
			case 'stopped':
				return [{ kind: 'stopped', at }];
			case 'thrownAway':
				return e.why === STOPPED_BY_A_PERSON ? [{ kind: 'stopped', at }] : [];
			case 'feedbackRound':
			case 'pullFix':
				return e.end === 'stopped' ? [{ kind: 'stopped', at }] : [];
			default:
				return [];
		}
	});
}

// What .factory/ knows of a Feature's builds.
export interface History {
	// how its last build ended; null when none did, or a build began since
	readonly last: Exclude<Mark, { kind: 'started' }> | null;
	// the draft pull request its builds opened: the latest url, and when it was opened
	readonly pull: { readonly url: string; readonly at: string } | null;
}

export const NO_HISTORY: History = { last: null, pull: null };

const time = (iso: string) => Date.parse(iso) || 0;

// A Feature's History from its marks, in any order; at the same moment the order given holds.
export function historyOf(marks: readonly Mark[]): History {
	let last: History['last'] = null;
	let pull: History['pull'] = null;
	for (const m of [...marks].sort((a, b) => time(a.at) - time(b.at))) {
		if (m.kind === 'started') {
			last = null;
			continue;
		}
		last = m;
		// a new pull request starts the clock again; the open one given a new body keeps it
		if (m.kind === 'pull') pull = { url: m.url, at: m.created || pull === null ? m.at : pull.at };
	}
	return { last, pull };
}

// What the Code host says of a Feature's pull request, as the page last read it (docs/adr/0014).
export type PullFact =
	// open; `at` is when it opened, and `draft` whether it is still a draft, each where the Code host says
	| { readonly state: 'open'; readonly url: string; readonly at?: string; readonly draft?: boolean }
	// merged at `at`
	| { readonly state: 'merged'; readonly url: string; readonly at: string }
	// closed without merging
	| { readonly state: 'closed'; readonly url: string };

// How long after it merged a pull request keeps its Feature in Merged.
export const MERGED_DAYS = 7;

// What the rule reads of one Feature.
export interface StandingInput {
	// when the Slot that holds it claimed it; null when no Slot does
	readonly held: string | null;
	// the Signal it carries, as the Tracker read lists it: the Go, needs info or needs a person (both `waiting`), or none
	readonly signal: 'go' | 'waiting' | null;
	// true when the Tracker lists it (on the Shelf, the Queue or Waiting on you); false when its lists are whole and it is on none, so it is closed, not the person's, or keeps a Signal the Shelf leaves out (an open pull request still stands); undefined when the page cannot tell
	readonly listed: boolean | undefined;
	readonly history: History;
	// the pause the run is under; null when it is not paused
	readonly pause: { readonly until: string | null } | null;
	// its pull request as the Code host says it; undefined when the page has no answer for it (the Code host cannot list pull requests, or has not been read yet), and the Logbook's draft then stands in Pull request, its state unknown
	readonly pull?: PullFact | undefined;
	// Nightjar has work left on its open pull request: Pull checks running under --watch, a Publish to come, or a request for changes a watching run answers by itself. The page works that out from the Code host read and the run; the rule only reads the answer.
	readonly pullWork?: boolean;
	// the moment the page is drawn, which the 7 days of Merged are counted back from; without it a merged pull request is always recent
	readonly now?: string;
	// the Feature is Stranded (`strandedOf`, docs/adr/0024): the run that took it at `startedAt` ended without an outcome, the last thing it recorded being `reason`. It is Waiting on you, whatever else the page knows of it: the Tracker's lists hold it nowhere, or on the Shelf, and its Logbook may show a draft.
	readonly stranded?: { readonly startedAt: string; readonly reason: string };
}

// Which rule of `standingIn` placed a Feature, one per rule, so a view can say why it stands where it does:
// - `held`: a Slot holds it (Building)
// - `stranded`: the run that took it ended without an outcome (Waiting on you)
// - `signal`: it carries needs info or needs a person (Waiting on you)
// - `failed`: its last build failed and it carries no Signal (Waiting on you)
// - `go`: it carries the Go (Queue)
// - `openUnlisted`: its pull request is open and the Tracker's whole lists hold it nowhere (Pull request)
// - `draftOpen`: its pull request is an open draft (Pull request)
// - `pullOpen`: its pull request is open, published or of a state the Code host does not say (Pull request)
// - `logbookOnly`: the page knows its draft only from a Logbook (Pull request)
// - `merged`: its pull request merged in the last MERGED_DAYS days (Merged)
// - `noSignal`: the Tracker lists it with no Signal (Shelf)
// - `pullClosed`: its pull request closed without merging (Shelf)
export const STANDING_BECAUSE = [
	'held',
	'stranded',
	'signal',
	'failed',
	'go',
	'openUnlisted',
	'draftOpen',
	'pullOpen',
	'logbookOnly',
	'merged',
	'noSignal',
	'pullClosed'
] as const;
export type StandingBecause = (typeof STANDING_BECAUSE)[number];

// Why a Feature is on no Mat of the Board: its pull request merged more than MERGED_DAYS days ago, at `at` (`mergedLongAgo`); the Tracker's whole lists hold it nowhere, so it is closed, not the person's, or keeps a Signal the Shelf leaves out (`unlisted`); or the page cannot tell, as the Tracker is not read yet (`unknown`).
export type OffBoard =
	| { readonly because: 'mergedLongAgo'; readonly at: string }
	| { readonly because: 'unlisted' }
	| { readonly because: 'unknown' };
export type OffBoardBecause = OffBoard['because'];

// Where the Feature stands, and the facts its card shows.
export interface StandingAnswer {
	readonly standing: Standing;
	// the rule that placed it there
	readonly because: StandingBecause;
	// who moves next; absent in Merged
	readonly next?: Mover;
	// when it entered its Standing, where the page knows it for free: the claim (Building), the pull request's opening (Pull request)
	readonly since?: string;
	// its last build failed, and why
	readonly failed?: string;
	// its last build paused and the run is paused now; until when, while the pause has an end
	readonly paused?: { readonly until: string | null };
	// a person stopped its last build
	readonly stopped?: true;
	// the run that took it ended without an outcome; the next run repairs it, or the Go again sends it on
	readonly stranded?: { readonly startedAt: string; readonly reason: string };
	// its pull request, and when it opened (merged: when it merged). Its state is `unknown` while the page knows it only from a Logbook, which says a draft opened and nothing after; `closed` on the Shelf, where a closed pull request sends a Feature back
	readonly pull?: {
		readonly url: string;
		readonly at: string;
		readonly state: 'unknown' | PullFact['state'];
	};
}

const DAY_MS = 24 * 60 * 60_000;

// When the pull request opened, or for a merged one when it merged; `drafted` is when a Logbook says its draft opened, for a pull request the Code host does not date
function pullAt(fact: PullFact, drafted: string): string {
	if (fact.state === 'merged') return fact.at;
	return fact.state === 'open' ? (fact.at ?? drafted) : drafted;
}

// Who moves next in a Standing: Nightjar in the Queue and Building, and in Pull request while it has work left on it; the person on the Shelf, in Waiting on you and otherwise in Pull request (to review or merge, or to give the Go after a request for changes). Nobody in Merged.
export function moverOf(standing: Standing, pullWork: boolean): Mover | null {
	switch (standing) {
		case 'queue':
		case 'building':
			return 'nightjar';
		case 'pull':
			return pullWork ? 'nightjar' : 'you';
		case 'shelf':
		case 'waiting':
			return 'you';
		case 'merged':
			return null;
	}
}

// The one rule: the first Standing that applies, and who moves next in it. Null for a Feature that is not on the Board: closed or not the person's, or one the page knows nothing of to show.
export function standingOf(i: StandingInput): StandingAnswer | null {
	const found = standingIn(i);
	if (found === null) return null;
	const next = moverOf(found.standing, i.pullWork === true);
	return next === null ? found : { ...found, next };
}

// Why a Feature `standingOf` answers null for is on no Mat; null for one it places on the Board. Read from the same facts: a pull request merged before the last MERGED_DAYS days, else the Tracker's whole lists, else the page cannot tell.
export function offBoardOf(i: StandingInput): OffBoard | null {
	if (standingOf(i) !== null) return null;
	const pull = pullOf(i);
	if (pull?.state === 'merged' && !recentMerge(pull, i.now))
		return { because: 'mergedLongAgo', at: pull.at };
	return i.listed === false ? { because: 'unlisted' } : { because: 'unknown' };
}

type PullOf = NonNullable<StandingAnswer['pull']>;

// The pull request the Code host answered for; else the Logbook's, whose state the page cannot tell
function pullOf(i: StandingInput): PullOf | null {
	const fact = i.pull;
	const drafted = i.history.pull?.at ?? '';
	if (fact !== undefined) return { url: fact.url, state: fact.state, at: pullAt(fact, drafted) };
	return i.history.pull === null ? null : { ...i.history.pull, state: 'unknown' };
}

// Merged in the last MERGED_DAYS days; a time the page cannot read counts as recent, as a merge is never hidden for want of a date
function recentMerge(pull: PullOf | null, nowIso: string | undefined): boolean {
	if (pull?.state !== 'merged') return false;
	const when = Date.parse(pull.at);
	const now = nowIso === undefined ? Number.NaN : Date.parse(nowIso);
	return Number.isNaN(when) || Number.isNaN(now) || now - when < MERGED_DAYS * DAY_MS;
}

function standingIn(i: StandingInput): StandingAnswer | null {
	const { last } = i.history;
	const pull = pullOf(i);
	const pr = pull === null ? {} : { pull };
	const recent = recentMerge(pull, i.now);
	const merged: StandingAnswer = {
		standing: 'merged',
		because: 'merged',
		since: pull?.at ?? '',
		...pr
	};
	if (i.held !== null) return { standing: 'building', because: 'held', since: i.held, ...pr };
	// a run that took it and ended without an outcome leaves it with the person, though the Tracker lists it on no Standing of its own, or its Logbook shows a draft
	if (i.stranded !== undefined)
		return { standing: 'waiting', because: 'stranded', stranded: i.stranded, ...pr };
	const notes = {
		...(last?.kind === 'failed' ? { failed: last.why } : {}),
		...(last?.kind === 'paused' && i.pause !== null ? { paused: { until: i.pause.until } } : {}),
		...(last?.kind === 'stopped' ? { stopped: true as const } : {})
	};
	if (i.listed === false) {
		// the lists leave out an open Feature that keeps a Signal other than the Go (the Shelf skips them), and one closed while its pull request stays open; the Code host gives a Feature an open pull request only when it is the person's (pullFacts), so that pull request keeps it on the Board. A Logbook's draft alone, its state unknown, does not.
		if (pull?.state === 'open')
			return { standing: 'pull', because: 'openUnlisted', since: pull.at, ...notes, ...pr };
		// a merge closes its Feature, so the Tracker's lists hold it nowhere; Merged still shows it
		return recent ? merged : null;
	}
	if (i.signal === 'waiting') return { standing: 'waiting', because: 'signal', ...notes, ...pr };
	if (i.signal === null && last?.kind === 'failed')
		return { standing: 'waiting', because: 'failed', ...notes, ...pr };
	if (i.signal === 'go') return { standing: 'queue', because: 'go', ...notes, ...pr };
	// open, or a Logbook's draft the page cannot tell the state of
	if (pull?.state === 'open') {
		const because = i.pull?.state === 'open' && i.pull.draft === true ? 'draftOpen' : 'pullOpen';
		return { standing: 'pull', because, since: pull.at, ...notes, ...pr };
	}
	if (pull?.state === 'unknown')
		return { standing: 'pull', because: 'logbookOnly', since: pull.at, ...notes, ...pr };
	if (recent) return { ...merged, ...notes };
	// the Shelf holds only what the Tracker lists there; a closed pull request sends its Feature back, and says so
	if (i.listed !== true) return null;
	return pull?.state === 'closed'
		? { standing: 'shelf', because: 'pullClosed', ...notes, ...pr }
		: { standing: 'shelf', because: 'noSignal', ...notes };
}
