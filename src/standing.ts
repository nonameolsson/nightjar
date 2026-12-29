// A Feature's Standing (GLOSSARY.md): where it stands in its life, worked out by one rule from what the page knows of it. The Board, the Table and the Overview all read this one answer, so they cannot drift apart.
import type { BuildState } from './builds.js';
import type { LogbookEntry } from './logbook.js';

// In the order a Feature moves.
export const STANDINGS = ['shelf', 'queue', 'building', 'waiting', 'pull', 'merged'] as const;
export type Standing = (typeof STANDINGS)[number];

// Who moves next on a Feature: the person (`you`) or Nightjar. A Feature in Merged has no next move.
export type Mover = 'you' | 'nightjar';

// How Nightjar says a person stopped a piece of work, in a ledger line's outcome and a Logbook's thrownAway.
export const STOPPED_BY_A_PERSON = 'stopped by a person';

// Why a Build ended where a person merged its pull request or closed its Feature while it ran, by the `by` of its `stopped` entry.
export const STOPPED_BY = {
	merged: 'a person merged its pull request while it ran',
	closed: 'a person closed the Feature while it ran'
} as const;

// How a Feature's latest Build ended, as the fold in src/builds.ts says it, which the Fleet shows too: the rule reads the state and nothing of the Logbook's own entries.
export interface BuildEnd {
	readonly state: Exclude<BuildState, 'queued' | 'building'>;
	// why it ended so, in one line; null where no entry says
	readonly reason: string | null;
	// when it ended
	readonly at: string;
}

// A draft pull request a Logbook or status.json says opened: a new one (`created`), or the branch's open one with a new body.
export interface Draft {
	readonly at: string;
	readonly url: string;
	readonly created: boolean;
}

// The drafts a Feature's Logbook entries opened, oldest first.
export const draftsOf = (entries: readonly LogbookEntry[]): Draft[] =>
	entries.flatMap((e) =>
		e.kind === 'pullOpened' ? [{ at: e.at, url: e.url, created: e.created }] : []
	);

// What .factory/ knows of a Feature's builds.
export interface History {
	// how its latest Build ended; null when none did, or it is still building
	readonly last: BuildEnd | null;
	// the draft pull request its builds opened: the latest url, and when it was opened
	readonly pull: { readonly url: string; readonly at: string } | null;
}

export const NO_HISTORY: History = { last: null, pull: null };

const time = (iso: string) => Date.parse(iso) || 0;

// The draft a Feature's builds opened, from its drafts in any order; at the same moment the order given holds. A new pull request starts the clock again; the open one given a new body keeps it.
export function draftOf(drafts: readonly Draft[]): History['pull'] {
	let pull: History['pull'] = null;
	for (const d of [...drafts].sort((a, b) => time(a.at) - time(b.at)))
		pull = { url: d.url, at: d.created || pull === null ? d.at : pull.at };
	return pull;
}

// What the Code host says of a Feature's pull request, as the page last read it (docs/adr/0014).
export type PullFact =
	// open, draft or published; `at` is when it opened, where the Code host says; `draft` whether it is still a draft, absent where the Code host does not say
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

// Which rule of `standingIn` placed a Feature, one for each way it can stand where it does.
export const STANDING_REASONS = [
	// Building: a Slot holds it
	'held',
	// Waiting on you: the run that took it ended without an outcome
	'stranded',
	// Waiting on you: it carries needs info or needs a person
	'signal',
	// Waiting on you: it carries no Signal and its last Build failed, unless its pull request merged and the Tracker does not list it
	'lastFailed',
	// Queue: it carries the Go
	'go',
	// Pull request: its pull request is open though the Tracker's lists hold it nowhere
	'unlistedOpen',
	// Pull request: it carries needs info or needs a person and its pull request is open (docs/adr/0039)
	'signalOpen',
	// Pull request: its draft is open (or an open pull request the Code host does not say is published)
	'openDraft',
	// Pull request: its pull request is open and out of draft
	'openPublished',
	// Pull request: known only from a Logbook's draft, its state not read yet
	'logbookOnly',
	// Merged: its pull request merged in the last 7 days
	'merged',
	// Shelf: it carries no Signal
	'noSignal',
	// Shelf: its pull request closed without merging
	'closedPull'
] as const;
export type StandingReason = (typeof STANDING_REASONS)[number];

// Why a Feature is on no Mat of the Board, for an input `standingOf` answers null for: its pull request merged more than MERGED_DAYS ago (`mergedLongAgo`, when), the Tracker's whole lists hold it nowhere (`unlisted`: closed, not the person's, or a Signal the Shelf skips), or the page cannot tell (`unknown`: the Tracker's lists are not read, or not whole). `standing` is null, so a view reads it beside a StandingAnswer by the one field.
export type OffBoard =
	| { readonly standing: null; readonly because: 'mergedLongAgo'; readonly at: string }
	| { readonly standing: null; readonly because: 'unlisted' | 'unknown' };
export type OffBoardReason = OffBoard['because'];

// Where the Feature stands, and the facts its card shows.
export interface StandingAnswer {
	readonly standing: Standing;
	// which rule placed it there
	readonly because: StandingReason;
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
	// in Pull request, it carries needs info or needs a person, so it waits on the person as one in Waiting on you does
	readonly waitsOnYou?: true;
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
	// Nightjar builds nothing on a Feature that waits on the person, whatever is left on its pull request
	const next = moverOf(found.standing, i.pullWork === true && found.waitsOnYou !== true);
	return next === null ? found : { ...found, next };
}

function standingIn(i: StandingInput): StandingAnswer | null {
	const { last } = i.history;
	const fact = i.pull;
	// the pull request the Code host answered for; else the Logbook's, whose state the page cannot tell
	const drafted = i.history.pull?.at ?? '';
	const pull =
		fact === undefined
			? i.history.pull === null
				? null
				: { ...i.history.pull, state: 'unknown' as const }
			: { url: fact.url, state: fact.state, at: pullAt(fact, drafted) };
	const pr = pull === null ? {} : { pull };
	// merged in the last 7 days; a time the page cannot read counts as recent, as a merge is never hidden for want of a date
	const recentMerge = (() => {
		if (pull?.state !== 'merged') return false;
		const when = Date.parse(pull.at);
		const now = i.now === undefined ? Number.NaN : Date.parse(i.now);
		return Number.isNaN(when) || Number.isNaN(now) || now - when < MERGED_DAYS * DAY_MS;
	})();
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
		...(last?.state === 'failed' ? { failed: last.reason ?? 'the reason is not known' } : {}),
		...(last?.state === 'paused' && i.pause !== null ? { paused: { until: i.pause.until } } : {}),
		...(last?.state === 'stopped' ? { stopped: true as const } : {})
	};
	if (i.listed === false) {
		// the lists leave out an open Feature that keeps a Signal other than the Go (the Shelf skips them), and one closed while its pull request stays open; the Code host gives a Feature an open pull request only when it is the person's (pullFacts), so that pull request keeps it on the Board. A Logbook's draft alone, its state unknown, does not.
		if (pull?.state === 'open')
			return { standing: 'pull', because: 'unlistedOpen', since: pull.at, ...notes, ...pr };
		// a merge closes its Feature, so the Tracker's lists hold it nowhere; Merged still shows it
		return recentMerge ? merged : null;
	}
	// needs info or needs a person on a Feature whose pull request the Code host says is open: the pull request is where the person acts (docs/adr/0039)
	if (i.signal === 'waiting' && pull?.state === 'open')
		return {
			standing: 'pull',
			because: 'signalOpen',
			since: pull.at,
			waitsOnYou: true,
			...notes,
			...pr
		};
	if (i.signal === 'waiting') return { standing: 'waiting', because: 'signal', ...notes, ...pr };
	if (i.signal === null && last?.state === 'failed') {
		// a merge closes its Feature, so a Build that failed around the merge asks nothing of the person unless the Tracker still lists the Feature
		if (pull?.state === 'merged' && i.listed !== true) return recentMerge ? merged : null;
		return { standing: 'waiting', because: 'lastFailed', ...notes, ...pr };
	}
	if (i.signal === 'go') return { standing: 'queue', because: 'go', ...notes, ...pr };
	// open, or a Logbook's draft the page cannot tell the state of; an open one the Code host does not say is out of draft is the draft Nightjar opened
	if (pull !== null && (pull.state === 'open' || pull.state === 'unknown')) {
		const because: StandingReason =
			pull.state === 'unknown'
				? 'logbookOnly'
				: fact?.state === 'open' && fact.draft === false
					? 'openPublished'
					: 'openDraft';
		return { standing: 'pull', because, since: pull.at, ...notes, ...pr };
	}
	if (recentMerge) return { ...merged, ...notes };
	// the Shelf holds only what the Tracker lists there; a closed pull request sends its Feature back, and says so
	if (i.listed !== true) return null;
	return pull?.state === 'closed'
		? { standing: 'shelf', because: 'closedPull', ...notes, ...pr }
		: { standing: 'shelf', because: 'noSignal', ...notes };
}

// Why a Feature is on no Mat, for an input `standingOf` answers null for; null for one it places. A pull request that merged and is no longer recent says when it merged; else the Tracker's whole lists hold it nowhere, or the page cannot tell.
export function offBoardOf(i: StandingInput): OffBoard | null {
	if (standingOf(i) !== null) return null;
	// only a merge the rule did not show in Merged is left here, so it is an old one
	if (i.pull?.state === 'merged')
		return { standing: null, because: 'mergedLongAgo', at: i.pull.at };
	return { standing: null, because: i.listed === false ? 'unlisted' : 'unknown' };
}
