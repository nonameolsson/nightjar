// `nightjar ui`: a page about the repo, drawn from .factory/ and a read of the Tracker, pushed to the browser as server-sent events. It reads, but for one write: the Fleet's Give the Go and Take over put a Signal on a Feature when the person presses them (docs/adr/0021).
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { basename } from 'node:path';
import { watchFactory } from './factory-watch.js';
import { lastRepo, ledgerPath, readEntries } from './ledger.js';
import { localDay, type Entry } from './spend.js';
import { inProject, namesRepo } from './repo-line.js';
import type { RecordedRepo } from './repo-record.js';
import { loadConfig } from './config.js';
import {
	featureTotals,
	isSessionId,
	listLogbooks,
	readLogbook,
	sessionsOfItems,
	sessionSummary,
	type FeatureTotal,
	type LoggedSession,
	type LogbookListing,
	type LogbookView,
	type ReviewPass,
	type SessionView
} from './logbook-reader.js';
import { fileLogbook, type LogbookEntry } from './logbook.js';
import {
	axisOutcome,
	axisText,
	decisionText,
	issuesText,
	REVIEW_TEXT,
	reviewOutcome
} from './logbook-text.js';
import { AXIS_NAMES } from './prompt.js';
import { NEEDS_A_PERSON, NEEDS_INFO, needsAPerson } from './plan.js';
import { escapeHtml as escape } from './markdown.js';
import {
	EXTERNAL,
	featureHref,
	idHtml,
	linksFor,
	NO_LINKS,
	safeUrl,
	type Links
} from './ui-links.js';
import { opensBuild, queuedOnly, readBuilds } from './builds.js';
import { capsOf } from './session-cap.js';
import {
	buildAnchor,
	DEFAULT_FLEET_LIMITS,
	FLEET_SCRIPT,
	fleetPanel,
	stampHtml,
	type FleetLimits,
	type FleetRepo
} from './ui-fleet.js';
import { copyCommandForSession } from './session-copy.js';
import { NO_WEEK } from './last-week.js';
import {
	pidAlive,
	readFactory,
	unendedRuns,
	type BuildView,
	type Completed,
	type FactoryView
} from './status-reader.js';
import { followSession, type FollowCursor, type Followed } from './session-follow.js';
import type {
	Doing,
	FeaturePull,
	HandBack,
	Queued,
	TicketCounts,
	TicketProgress,
	WaitingItem,
	WaitingOnYou
} from './status-shape.js';
import { buildOfSession, featureStart, readStatus, statusPath } from './status.js';
import type { Measures } from './measures.js';
import { measuresView, NO_CODE_HOST, watchMeasures, type MeasuresView } from './ui-measures.js';
import {
	pullFacts,
	pullsView,
	watchPulls,
	NO_PULLS_HOST,
	type CodeHostReader,
	type OpenFact,
	type PullsKnown,
	type PullsView,
	type PullsWatch
} from './ui-pulls.js';
import type { ItemId, Shelf, ShelfFeature } from './tracker.js';
import { FEATURE_DIALOG, FEATURE_PATH, FEATURE_SCRIPT, featureAnswer } from './ui-feature.js';
import { STYLE } from './ui-style.js';
import { pageStepLine } from './next-step.js';
import { strandedOf, type Stranded } from './stranded.js';
import { requestWake } from './stop-request.js';
import {
	actionOf,
	buildActions,
	fromAnotherSite,
	NOT_OFFERED,
	performAction,
	stillOffered,
	stopBuild,
	wakeRoots,
	type FleetAction,
	type SignalAction
} from './ui-fleet-actions.js';
import { why } from './say.js';
import { watchSweeps, type SweepRead, type SweepsKnown } from './ui-sweeps.js';
import {
	watchTracker,
	type FeatureDetail,
	type Taken,
	type SignalWriter,
	type TrackerLists,
	type Upcoming
} from './ui-tracker.js';
import {
	buildViews,
	countdown,
	dollars,
	elapsed,
	idText,
	ordinal,
	pauseOf,
	KIND_TEXT,
	pollAfter,
	running,
	retryText,
	runState,
	stepText,
	titlesOf,
	tokensText,
	two
} from './view-text.js';
import { STAGE_TEXT, type BuildCost, type Stage } from './build-cost.js';
import { STATE_TEXT, stoppedAt, type BuildStage } from './build-stages.js';
import {
	historyOf,
	NO_HISTORY,
	STANDINGS,
	standingOf,
	type History,
	type Mark,
	type Mover,
	type PullFact,
	type Standing,
	type StandingAnswer
} from './standing.js';
import { STATE_WORDS, untilText } from './status-note.js';
import {
	aboutCard,
	partsOf,
	runCard,
	standingLine,
	standingOf as partStandingOf,
	type EntriesHtml
} from './ui-logbook-map.js';
import { appIcon, appManifest, ICON_SIZES, iconPath, MANIFEST_PATH } from './ui-app.js';
import { doneText, sinceText, tabIcon, tabTitle, windowStart } from './ui-glance.js';
import { KEY_SCRIPT, keyOf, MAP_SCRIPT, progressRing } from './ui-map.js';
import { NO_WORKFLOW_MAIN, WORKFLOWS_PATH, workflowMain, workflowsMain } from './ui-workflows.js';
import type { Env } from './git.js';
import { secretHider, sessionPassages, type PassagesOptions } from './passages.js';
import { TRANSCRIPT_SCRIPT, transcriptView } from './ui-transcript.js';
import { sessionWhere, type RunningSession, type SessionWhere } from './session-where.js';
import { sessionLogbookLink, whereHtml } from './ui-session-head.js';
import {
	SESSION_ACTION_RESULT,
	SESSION_ACTIONS_SCRIPT,
	sessionActionsHtml
} from './ui-session-actions.js';
import { sessionContext, sessionResults } from './session-context.js';
import { contextHtml, resultsHtml } from './ui-session-context.js';
import { compareWith, triesOf } from './session-compare.js';
import { compareHtml, compareTimeline } from './ui-compare.js';

export const UI_PORT = 4545;
const HOST = '127.0.0.1';

// What lets the browser install the page as an app (`ui-app.ts`), and the colour of that window's bar in each scheme
const APP_HEAD =
	`<link rel="manifest" href="${MANIFEST_PATH}">` +
	'<meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff">' +
	'<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#191919">';

export interface Ui {
	readonly address: string;
	readonly port: number;
	// the Tracker read in flight, done at once when there is none or no Tracker
	readonly trackerRead: () => Promise<void>;
	readonly close: () => Promise<void>;
}

export interface UiOptions {
	// the repo root, whose .factory/ the page reads
	readonly root: string;
	readonly port: number;
	// one extra DNS name the page answers to, for a proxy that carries a private network to it (docs/adr/0031); the page still listens on 127.0.0.1 only
	readonly allowHost?: string;
	readonly now?: () => Date;
	// whether a pid is alive; the machine's own answer unless a spec passes one
	readonly alive?: (pid: number) => boolean;
	// reads the Queue and Waiting on you from the Tracker; left out, the page knows them only from a run's status.json
	// `candidates` are the Features a run took on this machine and left unended, which the read says what the Tracker shows of
	readonly tracker?: (candidates: readonly ItemId[]) => Promise<Upcoming>;
	// reads one Feature for its detail panel, when the panel opens; left out, no Feature opens one
	readonly feature?: (id: ItemId) => Promise<FeatureDetail>;
	// the Code host, read-only (docs/adr/0014): its open pull requests once a minute with the Tracker, for Pull request, and whether one that left that list merged, for Merged; and the Measures' pull states, at most once an hour. Left out, or without `openPulls` or `pullState`, the page knows a pull request only from a Logbook, and the Measures show no Autonomy
	readonly codeHost?: () => Promise<CodeHostReader | undefined>;
	// the Code host of another repo the person's runs build in, by its recorded name, read as `codeHost` is and kept in that repo's .factory/, so its Features on the Fleet read Pull request and Merged; left out, or undefined for a repo, the Fleet knows its pull requests only from its Logbook
	readonly codeHostOf?: (repo: string) => Promise<CodeHostReader | undefined>;
	// calls `read` every `ms` and gives back how to stop; setInterval unless a spec passes its own
	readonly every?: (ms: number, read: () => void) => () => void;
	// the environment whose secret-named values the Session page hides; the machine's own unless a spec passes one
	readonly env?: Env;
	// the repos the person's runs build in (~/.nightjar/repos.json), read again for each drawing, so a repo a run fetched shows at once; the Fleet lists the Builds of each beside the Home repo's `root`. Left out, the Fleet lists `root` alone.
	readonly repos?: () => readonly RecordedRepo[];
	// the person's own limits for the Fleet's Stuck and Costly (their config's `stuckMinutes` and `costlyShare`); left out, 10 minutes and 80%
	readonly limits?: FleetLimits;
	// what Give the Go and Take over put a Signal on a Feature with (docs/adr/0021), opened when the person presses one; left out, the Fleet offers neither and the page writes nothing
	readonly signals?: () => Promise<SignalWriter>;
	// how long a Stop waits for the run that holds the Slot to answer; 10 seconds unless a spec passes its own
	readonly stopWaitMs?: number;
	// the Sweeps and what their Features' pull requests stand at (docs/adr/0023), read with the Tracker every minute and shown as grids on the Fleet; left out, the Fleet has none
	readonly sweeps?: () => Promise<readonly SweepRead[]>;
}

// What the Fleet needs to list more than the repo whose `.factory/` the page reads.
interface FleetOptions {
	// the Sweeps' grids as the last read left them; left out, the Fleet has none
	readonly sweeps?: SweepsKnown;
	readonly repos: readonly RecordedRepo[];
	readonly now: Date;
	readonly alive?: (pid: number) => boolean;
	readonly limits?: FleetLimits;
	// whether the rows offer Retry and Hand back
	readonly actions?: boolean;
	// the links of another repo the run builds in, from its own factory.json; left out, read with no origin remote
	readonly linksOf?: (root: string) => Links;
	// the pull requests of another repo the run builds in, as the last read of its Code host left them; left out, or undefined, its Features read Merged from nothing and stand by their Logbook alone
	readonly pullsOf?: (root: string, name: string) => PullsView | undefined;
}

const clock = (iso: string) =>
	new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

// The Queue, Waiting on you and the Shelf as the page shows them: the Tracker's last read when there is one, else what a running Nightjar wrote to status.json (which has no Shelf).
type Lists =
	| {
			readonly known: true;
			// each undefined while status.json has not got it yet
			readonly queue: readonly Queued[] | undefined;
			readonly waitingOnYou: WaitingOnYou | undefined;
			// undefined until the Tracker is read; null when the Tracker cannot list a Shelf
			readonly shelf: Shelf | null | undefined;
			// whose Shelf it is, once read
			readonly person: string | undefined;
			// when they were read
			readonly at: string | undefined;
			// whether a Feature's drawer also reads its spec and Tickets from the Tracker
			readonly opens: boolean;
			// what the Tracker shows of the Features a run took here and left unended, which neither the Queue nor Waiting on you holds; undefined with no Tracker read
			readonly taken: ReadonlyMap<string, Taken> | undefined;
	  }
	// what the page says in their place
	| { readonly known: false; readonly empty: string };

function listsOf(view: FactoryView, tracker: TrackerLists | undefined, opens: boolean): Lists {
	const on = running(view);
	const status = view.status;
	const last = tracker?.last ?? null;
	if (last !== null) {
		// a Feature claimed since the read is Building, not queued or waiting
		const building = new Set(on ? buildViews(view).map((b) => b.build.feature) : []);
		// the run knows which Tickets wait; the Tracker lists only Features
		const tickets = on
			? (status?.waitingOnYou?.items ?? []).filter((i) => i.kind === 'ticket')
			: [];
		return {
			known: true,
			queue: last.queue.filter((q) => !building.has(q.id)),
			waitingOnYou: {
				items: [...last.waiting.filter((w) => !building.has(w.id)), ...tickets],
				trackerCannotList: last.trackerCannotList
			},
			shelf: last.shelf,
			person: last.person,
			at: last.at,
			opens,
			taken: last.taken
		};
	}
	if (on) {
		return {
			known: true,
			queue: status?.queue,
			waitingOnYou: status?.waitingOnYou,
			shelf: undefined,
			person: undefined,
			at: status?.refreshedAt,
			opens,
			taken: undefined
		};
	}
	if (tracker === undefined) return { known: false, empty: OFF };
	return {
		known: false,
		empty:
			tracker.fault === null
				? '<p class="empty">reading the Tracker</p>'
				: `<p class="empty">could not read the Tracker: ${escape(tracker.fault.why)}</p>`
	};
}

// When the page last read the Tracker; after a failed read, the lists it kept are marked with their age.
function trackerRead(tracker: TrackerLists | undefined): string {
	if (tracker === undefined) return '';
	const { last, fault } = tracker;
	if (last === null) {
		return fault === null
			? ' <span class="read">reading the Tracker</span>'
			: ` <span class="read stale">could not read the Tracker: ${escape(fault.why)}</span>`;
	}
	const read = `Tracker read <time datetime="${escape(last.at)}">${clock(last.at)}</time>`;
	return fault === null
		? ` <span class="read">${read}</span>`
		: ` <span class="read stale">${read}, <time data-since="${escape(last.at)}"></time> ago; could not read it at <time datetime="${escape(fault.at)}">${clock(fault.at)}</time>: ${escape(fault.why)}</span>`;
}

// When the page last read the Code host's pull requests; after a failed read, the lists it kept are marked with their age, as the Tracker's are.
function pullsRead(code: PullsView | undefined): string {
	if (code === undefined) return '';
	const { cache, known } = code;
	// a Code host the page cannot list pull requests from has nothing to say
	if (known.reader === 'none' || known.reader === 'nohost') return '';
	const fault = known.fault ?? cache?.fault ?? null;
	if (cache === null) {
		return fault === null
			? ' <span class="read">reading the Code host</span>'
			: ` <span class="read stale">could not read the Code host: ${escape(fault.why)}</span>`;
	}
	const read = `Code host read <time datetime="${escape(cache.readAt)}">${clock(cache.readAt)}</time>`;
	return fault === null
		? ` <span class="read">${read}</span>`
		: ` <span class="read stale">${read}, <time data-since="${escape(cache.readAt)}"></time> ago; could not read it at <time datetime="${escape(fault.at)}">${clock(fault.at)}</time>: ${escape(fault.why)}</span>`;
}

function header(
	repo: string,
	view: FactoryView,
	tracker: TrackerLists | undefined,
	code?: PullsView
): string {
	const doing = view.status?.doing;
	const after = pollAfter(view);
	const pause = pauseOf(view);
	const held = heldBy(view);
	const poll =
		after !== null
			? ` <span>next poll after ${escape(after)}</span>`
			: doing?.kind === 'idle' && running(view)
				? ` <span>next poll <time data-until="${escape(doing.nextPollAt)}"></time></span>`
				: pause !== null && running(view) && held === null
					? ` <span>${escape(pause.why)}${pause.until === null ? '' : ` until <time datetime="${escape(pause.until)}">${clock(pause.until)}</time>`}</span>`
					: '';
	// the Tracker account the run builds as; nothing while it is not known, as in a file from an older Nightjar
	const account = view.status?.trackerAccount;
	const signedIn =
		typeof account?.name === 'string' && account.name !== ''
			? ` <span class="account">signed in as ${escape(account.name)}</span>`
			: '';
	return `<header><h1>${escape(repo)}</h1> <span class="state"${held === null ? '' : ' data-yours'}>${runState(view)}</span>${poll}${signedIn}${trackerRead(tracker)}${pullsRead(code)}</header>${heldHtml(held)}`;
}

// What holds a run until the person acts: off or stopped builds nothing until they start it, and a Pause on the Daily limit starts nothing new before tomorrow unless they raise it. A Pause on a Usage limit or a Rate limit goes on by itself, so it is not theirs.
type Held = 'off' | 'stopped' | 'dailyLimit';

function heldBy(view: FactoryView): Held | null {
	const state = runState(view);
	if (state === 'off' || state === 'stopped') return state;
	const status = view.status;
	return state === 'paused' && status !== null && status.spentTodayUsd >= status.dailyUsd
		? 'dailyLimit'
		: null;
}

// The run header's line for a run held until the person acts, in Waiting on you's amber and diamond, with what they do to start it again; nothing for a run that goes on by itself
function heldHtml(held: Held | null): string {
	if (held === null) return '';
	const start = `In this repo, run ${copyable('nightjar --watch')}`;
	const said =
		held === 'off'
			? `<b>Nightjar is off, so nothing is built until you start it.</b> ${start}`
			: held === 'stopped'
				? `<b>Nightjar stopped, so nothing is built until you start it again.</b> ${start}`
				: `<b>Paused on your Daily limit, so no new build starts before tomorrow.</b> To spend more today, raise <code>dailyUsd</code> in <code>~/.config/nightjar/config.json</code>, then stop Nightjar and start it again.`;
	return `<p class="held"><i class="held-mark" aria-hidden="true"></i><span>${said}</span></p>`;
}

// What is the person's move, one count for the run header, the tab's title and Today's first band: each Feature in Waiting on you, and each pull request that asks the person for more than a review. Not known (a hyphen) while the page has read nothing of what waits and holds none of it.
function yourMoveCount(all: Features, lists: Lists): number | undefined {
	const count = all.waiting.length + all.pull.filter(asksOfYou).length;
	return (lists.known && all.waitingRead) || count > 0 ? count : undefined;
}

function cards(view: FactoryView, all: Features, lists: Lists): string {
	const status = view.status;
	// at or past the daily limit (the run's own rule, `dayOver`), the stat takes the amber of Waiting on you with a mark of its own shape, and says "over" or "at" the Daily limit; the pause itself is the header's to say
	const limit = status !== null && status.spentTodayUsd >= status.dailyUsd;
	const spent =
		status === null
			? 'no spend recorded'
			: limit
				? `<i class="over-mark" aria-hidden="true"></i><b>${dollars(status.spentTodayUsd)}</b>, ${status.spentTodayUsd > status.dailyUsd ? 'over' : 'at'} the Daily limit of ${dollars(status.dailyUsd)}`
				: `${dollars(status.spentTodayUsd)} of ${dollars(status.dailyUsd)}`;
	const moves = yourMoveCount(all, lists);
	return `<section id="cards"><div class="stat${limit ? ' limit' : ''}"><span>spent today</span> ${spent}</div><div class="stat"><span>built today</span> <b>${String(view.builtToday)}</b></div><div class="stat"><span>your move</span> <b data-moves="${String(moves ?? 0)}">${moves === undefined ? '-' : String(moves)}</b></div></section>`;
}

// What the Table can be filtered to, in the words of its buttons; the page script reads the keys from here
const OUTCOMES = [
	['any', 'Any'],
	['completed', 'Completed'],
	['failed', 'Failed'],
	['waiting', 'Needs a person']
] as const;

// The last seven local days, which the Overview opens with. A count of Features is a link to the Table's outcome filter; the dollars are not, as no Feature is one.
// The filter shows the Table's rows with that outcome, of any date (and those that need a person now), not the week's, so each link says so rather than promise the same number.
function week(view: FactoryView): string {
	const w = view.week ?? NO_WEEK;
	const count = (n: number, pick: (typeof OUTCOMES)[number][0], what: string, shows: string) =>
		`<li><a class="count" href="#panels" data-goto="${pick}"><b>${String(n)}</b> ${n === 1 ? 'Feature' : 'Features'} ${what}<span class="sr">, show ${shows} in the Table</span></a></li>`;
	return (
		'<section id="week"><h2 title="Features counted from their Logbooks, dollars from what each Session cost, by local day. A count opens the Table filtered by its outcome, of any day.">Last seven days</h2><ul class="week">' +
		count(w.completed, 'completed', 'completed', 'every completed Feature') +
		count(w.failed, 'failed', 'failed', 'every failed Feature') +
		count(w.handed, 'waiting', 'handed back', 'the Features that need a person now') +
		`<li><b>${dollars(w.spentUsd)}</b> spent</li></ul></section>`
	);
}

// One Standing on the Overview: its word and its count pill, the same as its Mat's
const overviewSection = (s: Standing, count: number | null, body: string, more = '') =>
	`<section id="${s}"><h2>${STANDING_WORDS[s]}${count === null ? '' : ` <i class="tally">${String(count)}</i>`}${more}</h2>${body}</section>`;

const overviewItem = (card: FeatureCard, links: Links, rest = '') =>
	`<li>${card.id === '' ? '' : idHtml(card.id, links)} ${titleHtml(card)}${rest}</li>`;

function overviewQueue(all: Features, lists: Lists, links: Links): string {
	let body: string;
	if (!lists.known) body = lists.empty;
	else if (all.queue === undefined) body = '<p class="empty">not read yet</p>';
	else if (all.queue.length === 0) body = emptyQueue(links);
	else body = `<ul>${all.queue.map((q) => overviewItem(q, links, notesText(q))).join('')}</ul>`;
	const refreshed =
		lists.known && lists.at !== undefined ? ` <small>refreshed ${clock(lists.at)}</small>` : '';
	return overviewSection('queue', all.queue?.length ?? null, body, refreshed);
}

// Where a build stands, in words: `Ticket #3 (2 of 3), build, round 1 of 2`. The Ticket leads by its id, as every list names it, and its place among the Feature's Tickets follows in brackets, so the place never reads as an id.
// `brief`, for a card: a build's question round only once it has asked, as its first says nothing; any other step's round still shows.
function stepLine(doing: Building, brief = false): string {
	const tickets = doing.tickets ?? [];
	const at = tickets.findIndex((t) => t.id === doing.ticket);
	const where =
		at < 0
			? ''
			: `Ticket ${escape(idText(tickets[at]?.id ?? ''))} (${String(at + 1)} of ${String(tickets.length)}), `;
	const first = brief && doing.step === 'build' && doing.round === 1;
	const round =
		doing.round === null || doing.rounds === null || first
			? ''
			: `, round ${String(doing.round)} of ${String(doing.rounds)}`;
	const again = doing.retry === undefined ? '' : `, ${retryText(doing.retry)}`;
	return `${where}${stepText(doing.step)}${round}${again}`;
}

// A paused run lets the Sessions it has finish; their panels say so.
const finishingText = (paused: boolean) => (paused ? 'Finishing: ' : '');

// What a Ticket's line says of it: its state, and for one that waits, why; only one left for a person says it needs one.
function ticketState(t: TicketProgress): string {
	if (t.state !== 'waiting') return t.state;
	if (needsAPerson(t)) return `needs a person: ${escape(t.why ?? '')}`;
	return escape(t.why ?? 'not reached');
}

// One `<li>` per Ticket, in order, led by the egg the card draws for it, with its state and why.
function ticketItems(tickets: readonly TicketProgress[], links: Links): string {
	return tickets
		.map((t) => {
			const egg = eggOf(t);
			return `<li class="${egg}"><i class="egg ${egg}"></i>${idHtml(t.id, links)} ${escape(t.title)} <small>${ticketState(t)}</small></li>`;
		})
		.join('');
}

function current(view: FactoryView, links: Links): string {
	const builds = running(view) ? buildViews(view) : [];
	const paused = pauseOf(view) !== null;
	// one block per busy Slot, oldest first, each with the end of its own Session's Transcript
	const one = ({ build: doing, tail, costUsd }: BuildView) => {
		const progress = ticketItems(doing.tickets ?? [], links);
		const lines = tail.map(escape).join('\n');
		return (
			`<p>${idHtml(doing.feature, links)}${doing.title === undefined ? '' : ` ${escape(doing.title)}`} <time data-since="${escape(featureStart(doing))}"></time> ${dollars(costUsd)}</p>` +
			`<p>${finishingText(paused)}${stepLine(doing)}</p>` +
			(progress === '' ? '' : `<ul>${progress}</ul>`) +
			(lines === '' ? '' : `<pre>${lines}</pre>`)
		);
	};
	const body =
		builds.length === 0 ? '<p class="empty">nothing is being built</p>' : builds.map(one).join('');
	return `<section id="current"><h2>Current build</h2>${body}</section>`;
}

// A reason, after a comma; nothing without one
const andWhy = (back: HandBack | undefined) => (back === undefined ? '' : `, ${escape(back.why)}`);

// What a waiting Feature says of itself with its reason after `join`. A Stranded Feature's sentence ends in a full stop, so its reason follows as a sentence of its own.
const waitingSaid = (card: WaitingCard, join: string) =>
	card.handBack === undefined
		? card.why
		: card.answer?.stranded === undefined
			? `${card.why}${join}${card.handBack.why}`
			: `${card.why} Last recorded: ${card.handBack.why}`;

// Each Feature that waits, with why, and each of its Tickets that waits, with why Nightjar handed it back
function overviewWaiting(all: Features, lists: Lists, links: Links): string {
	const ticket = (t: WaitingTicket) =>
		`<li>${idHtml(t.id, links)} ${escape(t.title)}: ${escape(t.why)}${andWhy(t.handBack)}</li>`;
	const item = (c: WaitingCard) =>
		overviewItem(c, links, `: ${escape(waitingSaid(c, ', '))}${notesText(c)}`) +
		c.waitingTickets.map(ticket).join('');
	const items = all.waiting.map(item).join('');
	let note = '';
	if (!lists.known) note = lists.empty;
	else if (!all.waitingRead) note = '<p class="empty">not read yet</p>';
	else if (all.trackerCannotList) note = '<p class="empty">not available from this Tracker</p>';
	else if (items === '') note = '<p class="empty">nothing</p>';
	return overviewSection(
		'waiting',
		waitingTally(all, lists),
		note + (items === '' ? '' : `<ul>${items}</ul>`)
	);
}

function overviewShelf(all: Features, lists: Lists, links: Links): string {
	const li = (c: ShelfCard) => {
		const note = shelfNote(c) === '' ? '' : ` <small>${shelfNote(c)}</small>`;
		return overviewItem(c, links, `${note}${notesText(c)}${earlierHtml(c)}`);
	};
	const items = (all.shelf ?? []).map(li).join('');
	const body = shelfEmpty(all, lists) ?? `<ul>${items}</ul>${shelfMore(all, lists, links)}`;
	return overviewSection('shelf', shelfTally(all, lists), body);
}

// What a Pull request card says of its pull request, in plain words: what the Code host said of it, or that the page cannot tell
function pullSaid(c: PullCard): string {
	if (c.unsure !== undefined) return c.unsure;
	const words = pullBits(c.open).map((b) => b.text);
	return words.join(', ');
}

function overviewMerged(all: Features, links: Links): string {
	const { merged } = all;
	const li = (c: MergedCard) =>
		overviewItem(
			c,
			links,
			` ${pullLinkHtml(c.url, 'pull request')} <small>merged ${stampHtml(c.at)}</small>`
		);
	const body =
		typeof merged === 'string' || merged.length === 0
			? mergedBody(all, links)
			: `<ul>${merged.map(li).join('')}</ul>`;
	return overviewSection('merged', mergedTally(all), body);
}

function overviewPull(all: Features, links: Links): string {
	const li = (c: PullCard) => {
		const cost = c.done === undefined ? '' : ` ${dollars(c.done.costUsd)}`;
		const said = pullSaid(c);
		const rest = `${cost}${said === '' ? '' : ` <small>${said}</small>`}${notesText(c)}`;
		return overviewItem(c, links, ` ${pullCardLink(c)}${rest}`);
	};
	const body =
		all.pull.length === 0 ? '<p class="empty">none</p>' : `<ul>${all.pull.map(li).join('')}</ul>`;
	return overviewSection('pull', all.pull.length, body);
}

// A link to a pull request, a draft unless `text` says otherwise; a url that is not http stays text
const pullLinkHtml = (url: string, text = 'draft pull request') =>
	safeUrl(url) ? `<a class="act ext" href="${escape(url)}" ${EXTERNAL}>${text}</a>` : escape(url);

// What a Pull request card says it is asked: a person who asked for changes waits for the Go
const CHANGES_REQUESTED = 'changes requested: give the Go';

// The facts of an open pull request, each as its markup and in plain words; the mark and the word of draft or published differ in shape as well as in hue
function pullBits(lines: PullLines | undefined): PullBit[] {
	if (lines === undefined) return [];
	const bits: PullBit[] = [];
	if (lines.draft !== undefined) {
		const word = lines.draft ? 'draft' : 'published';
		const mark = `<i class="prk ${word}"></i>`;
		bits.push({ html: `<span class="kind">${mark}${word}</span>`, text: word });
	}
	if (lines.checks !== undefined) {
		const text = `Pull checks ${lines.checks}`;
		bits.push({ html: `<span class="chk ${lines.checks}">${text}</span>`, text });
	}
	if (lines.conflict === true) {
		bits.push({ html: '<span class="cf">conflict</span>', text: 'conflict' });
	}
	if (lines.changes === true) {
		const text = CHANGES_REQUESTED;
		bits.push({ html: `<span class="ask">${text}</span>`, text });
	}
	return bits;
}

interface PullBit {
	readonly html: string;
	readonly text: string;
}

// A Pull request card's pull request link: a draft, unless the Code host says it was published
const pullCardLink = (card: PullCard) =>
	pullLinkHtml(card.url, card.open?.draft === false ? 'pull request' : 'draft pull request');

// A draft pull request link, or the failure and why
const outcomeHtml = (event: Completed['event']) =>
	event.kind === 'pull' ? pullLinkHtml(event.url) : `failed: ${escape(event.why)}`;

// how long the build took; null for an event with no start, or a start that does not read
function tookMs(event: Completed['event']): number | null {
	const took =
		event.startedAt === undefined ? NaN : Date.parse(event.at) - Date.parse(event.startedAt);
	return Number.isNaN(took) ? null : took;
}

type Building = Extract<Doing, { kind: 'building' }>;

// The last hand-back of a Feature (ticket null) or of a Ticket, which says why it waits and what to do.
function lastHandBack(
	view: FactoryView,
	feature: string,
	ticket: string | null
): HandBack | undefined {
	const same = (h: HandBack) =>
		ticket === null ? h.ticket === null && h.feature === feature : h.ticket === ticket;
	return view.status?.handedBack?.findLast(same);
}

// A Ticket that waits on a person, with why Nightjar handed it back when it did
interface WaitingTicket extends WaitingItem {
	readonly handBack?: HandBack;
}

// A Feature as a view draws it; every view reads this one list.
interface FeatureCard {
	readonly id: string;
	readonly title?: string;
	// the Tickets that wait on a person, with why
	readonly waitingTickets: readonly WaitingTicket[];
	// Tickets built of the Feature's Tickets; null when there is no count to show
	readonly progress: Progress | null;
	// its title opens the drawer with the Feature's spec and Tickets, read from the Tracker, when the page reads the Tracker; without it the drawer holds only what the page knows
	readonly opens?: true;
	// the Feature's finished runs, on a card whose Standing is not the one a run left it in
	readonly earlier?: Earlier;
	// its open pull request, whose branch holds Tickets the Tracker still shows open
	readonly pull?: FeaturePull;
	// how each stage of its own build went: the one in flight, or the run its card shows
	readonly stages?: readonly BuildStage[];
	// how each stage went on its last run, when the Preflight stopped that run: it left no pull request or failure to read them from
	readonly stoppedStages?: readonly BuildStage[];
	// its Standing and the facts the card shows with it
	readonly answer?: StandingAnswer;
}
// how many finished runs a Feature had in status.json's recent events, and the latest of them
interface Earlier {
	readonly runs: number;
	readonly done: Completed;
	// what the latest run built, when the Feature's Ticket count is known
	readonly progress: Progress | null;
}

// The earlier runs of a Feature on its active card, linking the latest one's pull request
function earlierHtml(card: FeatureCard): string {
	const e = card.earlier;
	if (e === undefined) return '';
	const count = `${String(e.runs)} earlier ${e.runs === 1 ? 'run' : 'runs'}`;
	const { event } = e.done;
	const latest =
		event.kind === 'pull'
			? `, the latest: ${outcomeHtml(event)}`
			: `, the latest failed${e.progress === null ? '' : ` (${progressText(e.progress)})`}`;
	return `<p class="meta runs" title="counted from the recent events only">${count}${latest}</p>`;
}
interface QueuedCard extends FeatureCard {
	readonly state: 'queue';
	// null when the count could not be read; undefined when the Tracker cannot count
	readonly ticketCounts: TicketCounts | null | undefined;
	// null when there is nothing to estimate from
	readonly estimateMs: number | null;
	// its place among the Features that stand in the Queue, from 1, in the Tracker's order
	readonly place?: number;
}

// An open Feature of the person's with no Signal: work they could give the Go
interface ShelfCard extends FeatureCard {
	readonly state: 'shelf';
	// a lone issue is built as itself; `none` is a Feature with no Tickets that the Tracker would not build alone
	readonly tickets: 'lone' | 'none' | 'some';
	// when it was last updated, as an ISO date
	readonly updated: string;
}

const estimateHtml = (ms: number | null) =>
	ms === null ? '' : `<time class="est">${elapsed(ms)}</time> <small>est.</small>`;
interface BuildingCard extends FeatureCard {
	readonly state: 'building';
	readonly doing: Building;
	// the end of the build's own Session's Transcript, and its cost
	readonly tail: readonly string[];
	readonly costUsd: number;
	readonly cost?: BuildCost;
	// the run is paused and this Session runs on to its end
	readonly finishing: boolean;
}
interface Progress {
	readonly built: number;
	readonly total: number;
	// what the bar counts, after `k of N`: built now, or built in a past run
	readonly counts: string;
}
// the Tickets built as things stand
const BUILT_NOW = 'built now';

// The Tickets built of a Feature: those the Tracker shows closed, and those its open pull request's branch built, which stay open until it merges.
const builtOf = (counts: TicketCounts, pull: FeaturePull | undefined, label: string): Progress => ({
	built: Math.min(counts.closed + (pull?.built.length ?? 0), counts.total),
	total: counts.total,
	counts: label
});

// A link to the Feature's open pull request, which holds what was built so far; nothing without one
function pullHtml(card: FeatureCard): string {
	const pull = card.pull;
	if (pull === undefined) return '';
	const text = `pull request #${String(pull.id)}`;
	const link = safeUrl(pull.url)
		? `<a class="ext" href="${escape(pull.url)}" ${EXTERNAL}>${text}</a>`
		: escape(text);
	const n = pull.built.length;
	return `<p class="meta pull">${String(n)} ${n === 1 ? 'Ticket' : 'Tickets'} built on ${link}</p>`;
}
// the Tickets a failed run's own sessions built
const BUILT_IN_RUN = 'built in this run';
// the Tickets a pull request's branch held when its run ended, earlier runs' among them
const BUILT_BY_RUN_END = 'built by the end of this run';

interface WaitingCard extends FeatureCard {
	readonly state: 'waiting';
	// needs info, needs a person, or LAST_FAILED for a Feature whose last build failed and that carries no Signal
	readonly why: string;
	// why Nightjar handed the Feature itself back, or why its build failed, and what to do; absent when nothing recorded it
	readonly handBack?: HandBack;
	// the failed run, while status.json's recent events hold it
	readonly done?: Completed;
}
// The words on a Feature whose last build failed
const LAST_FAILED = 'last build failed';
// The words on a Stranded Feature (docs/adr/0024): the run that took it ended without an outcome. The next run takes it in, or the Go again sends it on.
const STRANDED = 'Stranded: the next run repairs it, or give the Go again.';

interface PullCard extends FeatureCard {
	readonly state: 'pull';
	readonly url: string;
	// when it opened; empty when neither the Code host nor a Logbook says
	readonly since: string;
	// what the Code host says of it; absent while the page knows it only from a Logbook
	readonly open?: PullLines;
	// the run that opened it or last pushed to it, while status.json's recent events hold it, and how many of those runs were the Feature's
	readonly done?: Completed;
	readonly runs?: number;
	// what the page lacks to tell its state, while it knows it only from a Logbook
	readonly unsure?: string;
}
// What a Pull request card says of its open pull request. Each is absent when the Code host cannot say.
interface PullLines {
	// a draft, or published (by Nightjar or a person)
	readonly draft?: boolean;
	readonly checks?: OpenFact['checks'];
	readonly conflict?: boolean;
	// a trusted reviewer asked for changes and nothing is answering them: the person gives the Go
	readonly changes?: boolean;
}

// A Feature whose pull request merged in the last 7 days
interface MergedCard extends FeatureCard {
	readonly state: 'merged';
	readonly url: string;
	// when it merged
	readonly at: string;
	// what all the Feature's Sessions took, where the ledger has them
	readonly total?: FeatureTotal;
}
type PullOf = NonNullable<StandingAnswer['pull']>;
// What a Pull request card says of its state, while the page knows a pull request only from a Logbook: what is missing
function pullUnsure(reader: PullsKnown['reader'] | undefined): string {
	switch (reader) {
		case 'unread':
			return 'state unknown: the Code host has not been read yet';
		case 'listOnly':
			return 'state unknown: this Code host lists pull requests but does not say which merged';
		case 'full':
			return 'state unknown: the Code host has not said what became of this pull request yet';
		default:
			return 'state unknown: this Code host does not list pull requests';
	}
}
// What Merged says while the page cannot tell a merged pull request from an open one
const MERGED_UNKNOWN = 'not available from this Code host';

// The page's word for each Standing, from the table the Status note and the pull request body share (docs/adr/0012)
const STANDING_WORDS: Readonly<Record<Standing, string>> = {
	shelf: STATE_WORDS.shelf,
	queue: STATE_WORDS.queue,
	building: STATE_WORDS.building,
	waiting: STATE_WORDS.waiting,
	pull: 'Pull request',
	merged: STATE_WORDS.merged
};

// The Mats in the page's source, so Tab and a screen reader meet them in the columns' order, left to right. Stacked they are moved by CSS, what needs the person first (src/ui-style.ts).
const BOARD_ORDER: Standing[] = ['shelf', 'queue', 'building', 'waiting', 'pull', 'merged'];

// What needs the person first, as the stacked Board orders its Mats: the Overview's sections and the Table's rows go in this order
const PERSON_FIRST: readonly Standing[] = [
	'waiting',
	'building',
	'pull',
	'queue',
	'shelf',
	'merged'
];

// What happened to a Feature's last build, beside its Standing: it failed, paused or a person stopped it. As text unless `html`, which marks a time up for the browser.
function notesOf(card: FeatureCard, html = false): string[] {
	const a = card.answer;
	if (a === undefined) return [];
	const notes: string[] = [];
	// a card that says so in its label says it once
	const label = 'why' in card ? card.why : undefined;
	if (a.failed !== undefined && label !== LAST_FAILED) notes.push(LAST_FAILED);
	if (a.paused !== undefined) {
		const until = a.paused.until;
		const when = until === null ? '' : ` until ${html ? stampHtml(until) : untilText(until)}`;
		notes.push(`Paused${when}`);
	}
	if (a.stopped === true) notes.push('Stopped by you');
	// a closed pull request sent the Feature back to the Shelf
	if (a.standing === 'shelf' && a.pull?.state === 'closed') notes.push('pull request closed');
	return notes;
}

const notesHtml = (card: FeatureCard) => {
	const notes = notesOf(card, true);
	return notes.length === 0 ? '' : `<p class="meta notes">${notes.join(' · ')}</p>`;
};

// The same notes in a line, after a comma
const notesText = (card: FeatureCard) => {
	const notes = notesOf(card, true);
	return notes.length === 0 ? '' : `, ${notes.join(', ')}`;
};

const MOVER_WORD: Readonly<Record<Mover, string>> = { you: 'You', nightjar: 'Nightjar' };
// the short word a card shows beside the mark, so the mark needs no Key
const MOVER_SHOWN: Readonly<Record<Mover, string>> = { you: 'you', nightjar: 'Nightjar' };

// Who moves next, as a mark and a word. The mark differs in shape, not only in hue: a disc for the person, a hexagon for Nightjar. A card (`p`) shows its word beside the mark; the Table's cell (`span`) keeps the mark alone, after the Standing's word on its one line. Nothing for a card with no next move (Merged).
function moverHtml(card: FeatureCard, tag: 'p' | 'span' = 'p'): string {
	const next = card.answer?.next;
	if (next === undefined) return '';
	const shown =
		tag === 'p' ? `<span class="mw" aria-hidden="true">${MOVER_SHOWN[next]}</span>` : '';
	return `<${tag} class="mover ${next}" title="Moves next: ${MOVER_WORD[next]}"><i class="mv"></i>${shown}<span class="sr">Moves next: ${MOVER_WORD[next]}</span></${tag}>`;
}

// How long a card has stood where it is, counted by the browser from `iso`; nothing where the page does not know when it began
const inStanding = (iso: string) =>
	Number.isNaN(Date.parse(iso)) ? '' : `<time class="in" data-since="${escape(iso)}"></time>`;

// Where a Waiting on you Feature's last build stopped, from its stages; nothing when none ran
function stoppedText(card: FeatureCard): string {
	const stages = stagesOfCard(card);
	const at: Stage | null = stages === undefined ? null : stoppedAt(stages);
	return at === null ? '' : `stopped ${at === 'pullChecks' ? 'at' : 'in'} ${STAGE_TEXT[at]}`;
}

const progressText = (p: Progress | null) =>
	p === null ? '?' : `${String(p.built)} of ${String(p.total)} ${p.counts}`;

// counted from status.json's recent events only, so older runs are not in it
const runsText = (runs: number) =>
	runs === 1 ? '1 recent run' : `latest of ${String(runs)} recent runs`;

// A Ticket as an egg: built, being built, needs a person, or still waiting its turn
type Egg = 'built' | 'building' | 'need' | 'waiting';
const EGGS_SHOWN = 16;

// a waiting Ticket is marked as needing a person only when it does; one blocked or not reached yet waits its turn
const eggOf = (t: TicketProgress): Egg =>
	t.state === 'waiting' ? (needsAPerson(t) ? 'need' : 'waiting') : t.state;

// A build's ring by its own Tickets: those built out of all it holds
const ticketsRing = (tickets: readonly TicketProgress[]) =>
	progressRing(tickets.filter((t) => t.state === 'built').length, tickets.length);

// `k of N` and what it counts under a row of eggs, one per Ticket; "?" and no eggs without a count
function progressHtml(p: Progress | null, tickets?: readonly TicketProgress[]): string {
	if (p === null) return '<p class="meta progress">count unknown</p>';
	const slots: Egg[] =
		tickets !== undefined && tickets.length > 0
			? tickets.map(eggOf)
			: Array.from({ length: p.total }, (_, i): Egg => (i < p.built ? 'built' : 'waiting'));
	const more =
		slots.length > EGGS_SHOWN ? `<small>+${String(slots.length - EGGS_SHOWN)}</small>` : '';
	const eggs = slots
		.slice(0, EGGS_SHOWN)
		.map((s) => `<i class="slot"><i class="egg ${s}"></i></i>`)
		.join('');
	return `<span class="eggs" role="img" aria-label="${progressText(p)}">${eggs}${more}</span><p class="meta progress">${progressText(p)}</p>`;
}

// What a Steps bar segment says, in its tooltip and to a screen reader: the stage, how it went, its Sessions and their cost
// The Preflight also says what it answered, or that it gave none and the build went on without it.
// The Review stage, when its Sessions are a Review's axes, also says how many Reviews they make: one Review of two axes is two Sessions.
function segmentText(s: BuildStage): string {
	const reviews =
		s.reviews === undefined
			? ''
			: `${String(s.reviews)} ${s.reviews === 1 ? 'Review' : 'Reviews'} in `;
	const spent =
		s.sessions === 0 ? 'no Session' : `${reviews}${sessionsText(s.sessions)}, ${dollars(s.usd)}`;
	const answered =
		s.stage !== 'preflight' || s.sessions === 0 || s.state === 'running'
			? ''
			: s.answer === undefined
				? ', gave no answer, the build went on'
				: `, answered ${s.answer}`;
	return `${STAGE_TEXT[s.stage]}: ${STATE_TEXT[s.state]}${answered}, ${spent}`;
}

// The stages of a card's build: its own in flight, else those of the Preflight stop its card shows, else its latest finished run's.
const stagesOfCard = (card: FeatureCard) =>
	card.stages ?? card.stoppedStages ?? card.earlier?.done.stages;

// The Steps bar: one segment per stage of the Feature's latest build, its own or, on a card that is active again, its last run's.
// Nothing for a Feature with no build to show, or one whose build has no Session yet and nothing running. On a card (`caption`), the running segment is named in words beside the bar, so the stage in flight needs no Key.
function stepsBar(card: FeatureCard, caption = false): string {
	const stages = stagesOfCard(card);
	if (stages?.some((s) => s.sessions > 0 || s.state === 'running') !== true) return '';
	const of = card.stages === undefined ? 'its last run' : 'this build';
	const segments = stages
		.map((s) => {
			const text = escape(segmentText(s));
			return `<li class="seg ${s.state}" title="${text}"><span class="sr">${text}</span></li>`;
		})
		.join('');
	const bar = `<ol class="stepsbar" aria-label="Steps bar of ${of}">${segments}</ol>`;
	const running = caption ? stages.find((s) => s.state === 'running') : undefined;
	if (running === undefined) return bar;
	// a screen reader has the segment's own words already
	return `<div class="stepsrow">${bar}<span class="segcap" aria-hidden="true">${STAGE_TEXT[running.stage]}, ${STATE_TEXT.running}</span></div>`;
}

const STEPS_LEGEND = `<p class="legend stepslegend"><span>Steps bar, one segment per part of the build:</span>${(
	['passed', 'retried', 'failed', 'running', 'stopped', 'notReached', 'notNeeded'] as const
)
	.map((s) => `<span><i class="seg ${s}"></i>${STATE_TEXT[s]}</span>`)
	.join('')}</p>`;

interface Features {
	// each is undefined while the lists are not known or not read yet
	readonly queue: readonly QueuedCard[] | undefined;
	// one per busy Slot, oldest first
	readonly building: readonly BuildingCard[];
	// those the list of who waits names, then those whose last build failed and that carry no Signal, the latest failure first
	readonly waiting: readonly WaitingCard[];
	// whether the list of who waits was read; a failure is known without it
	readonly waitingRead: boolean;
	readonly trackerCannotList: boolean;
	// the latest run first
	readonly pull: readonly PullCard[];
	// those whose pull request merged in the last 7 days, newest first; `unavailable` when the Code host cannot say which merged, `unread` before it was read
	readonly merged: readonly MergedCard[] | 'unavailable' | 'unread';
	// newest update first; undefined while the Tracker has not been read
	readonly shelf: readonly ShelfCard[] | undefined;
	// how many Features stand on the Shelf in all, those listed and those the Tracker left out
	readonly shelfTotal: number;
	// how many the Tracker left out of its list
	readonly shelfLeftOut: number;
	readonly shelfCannotList: boolean;
	// every Feature's Standing, which the Fleet shows beside its Builds
	readonly standings: ReadonlyMap<string, StandingAnswer>;
}

// Each Feature's History: its marks from its Logbook and the ledger, and the pull and failed events of status.json, which keep a fault that stopped a run before its Logbook could say so.
function historiesOf(view: FactoryView): Map<string, History> {
	const marks = new Map<string, Mark[]>();
	for (const [id, m] of view.marks ?? []) marks.set(id, [...m]);
	for (const { event } of view.completed) {
		const mark: Mark =
			event.kind === 'pull'
				? { kind: 'pull', at: event.at, url: event.url, created: false }
				: { kind: 'failed', at: event.at, why: event.why };
		marks.set(event.feature, [...(marks.get(event.feature) ?? []), mark]);
	}
	return new Map([...marks].map(([id, m]) => [id, historyOf(m)]));
}

// Whether the repo's factory.json has a watching run publish its ready drafts; false for a repo whose config cannot be read.
function publishes(root: string): boolean {
	try {
		return loadConfig(root).publish === true;
	} catch {
		return false;
	}
}

// What `features` reads beyond the view: the repo's own settings and ledger.
interface Extras {
	// the repo's `publish` setting: a watching run takes a ready draft out of draft
	readonly publishes?: boolean;
	// each Feature's total time and cost, for the Merged cards
	readonly totals?: ReadonlyMap<string, FeatureTotal>;
}

// The one list of Features, built from what the reader and the Tracker give.
function features(
	view: FactoryView,
	lists: Lists,
	code?: PullsView,
	extras: Extras = {}
): Features {
	const on = running(view);
	const finishing = pauseOf(view) !== null;
	// when the page reads the Tracker, every title opens a drawer that also reads the Feature's spec and Tickets
	const opens = lists.known && lists.opens ? { opens: true as const } : {};
	let building = (on ? buildViews(view) : []).map(
		({ build: doing, tail, costUsd, cost, stages }) => {
			const tickets = doing.tickets ?? [];
			const card: BuildingCard = {
				state: 'building',
				id: doing.feature,
				...(doing.title === undefined ? {} : { title: doing.title }),
				...(doing.feature === '' ? {} : opens),
				// only those left for a person: a Ticket blocked or not reached yet just waits its turn
				waitingTickets: tickets
					.filter((t) => t.state === 'waiting' && needsAPerson(t))
					.map((t) => ({ kind: 'ticket', id: t.id, title: t.title, why: t.why ?? '' })),
				// from its own Ticket list, which is empty until the Tickets are planned
				progress:
					tickets.length === 0
						? null
						: {
								built: tickets.filter((t) => t.state === 'built').length,
								total: tickets.length,
								counts: BUILT_NOW
							},
				...(stages === undefined ? {} : { stages }),
				doing,
				tail,
				costUsd,
				...(cost === undefined ? {} : { cost }),
				finishing
			};
			return card;
		}
	);
	const found = lists.known ? lists.waitingOnYou : undefined;
	const listed = lists.known ? lists.queue : undefined;
	// a failure's total is known only while the Queue or Waiting on you counts that Feature again
	const totals = new Map<string, number>();
	for (const q of listed ?? []) if (q.ticketCounts) totals.set(q.id, q.ticketCounts.total);
	for (const i of found?.items ?? [])
		if (i.kind === 'feature' && i.ticketCounts) totals.set(i.id, i.ticketCounts.total);
	// what a finished run built
	const runProgress = (done: Completed): Progress | null => {
		const { event } = done;
		const built = done.builtTickets ?? 0;
		const total = totals.get(event.feature) ?? null;
		// a pull request says what its branch holds; this run's sessions may have built only part of it
		if (event.kind === 'pull')
			return event.tickets === undefined ? null : { ...event.tickets, counts: BUILT_BY_RUN_END };
		return total === null ? null : { built: Math.min(built, total), total, counts: BUILT_IN_RUN };
	};
	// each Feature's latest run in the recent events, and how many runs it had
	const latest = new Map<string, { done: Completed; runs: number }>();
	for (const done of view.completed) {
		const id = done.event.feature;
		const runs = (latest.get(id)?.runs ?? 0) + 1;
		// moved to the end, so the Map keeps the Features in the order of their latest run
		latest.delete(id);
		latest.set(id, { done, runs });
	}
	const titles = titlesOf(view);
	const backOf = (feature: string) => lastHandBack(view, feature, null);
	const waiting: WaitingCard[] = [];
	if (found !== undefined) {
		for (const i of found.items) {
			if (i.kind !== 'feature') continue;
			// the Status note on the Tracker first, then what this run wrote to status.json
			const handBack = i.note ?? backOf(i.id);
			const stopped = view.preflightStopped?.get(i.id);
			waiting.push({
				state: 'waiting',
				id: i.id,
				title: i.title,
				why: i.why,
				...(handBack === undefined ? {} : { handBack }),
				...(stopped === undefined ? {} : { stoppedStages: stopped }),
				waitingTickets: [],
				progress: i.ticketCounts ? builtOf(i.ticketCounts, i.pull, BUILT_NOW) : null,
				...(i.pull === undefined ? {} : { pull: i.pull }),
				...opens
			});
		}
		// an older file names no Feature on a Ticket: it is the one being built, else the one that just ended
		const owner = building[0]?.id ?? [...latest.keys()].at(-1) ?? '';
		const titleOf = (id: string) => building.find((b) => b.id === id)?.title ?? titles.get(id);
		const byFeature = new Map<string, WaitingTicket[]>();
		for (const t of found.items.filter((i) => i.kind === 'ticket')) {
			const id = t.feature ?? owner;
			const handBack = lastHandBack(view, id, t.id);
			const ticket: WaitingTicket = handBack === undefined ? t : { ...t, handBack };
			byFeature.set(id, [...(byFeature.get(id) ?? []), ticket]);
		}
		for (const [id, tickets] of byFeature) {
			// the building Feature's own waiting Tickets go on its Building card
			if (building.some((b) => b.id === id)) {
				building = building.map((b) => (b.id === id ? { ...b, waitingTickets: tickets } : b));
				continue;
			}
			const at = waiting.findIndex((w) => w.id === id);
			const own = at < 0 ? undefined : waiting[at];
			const title = titleOf(id);
			const handBack = backOf(id);
			if (own !== undefined) waiting[at] = { ...own, waitingTickets: tickets };
			else
				waiting.push({
					state: 'waiting',
					id,
					...(title === undefined ? {} : { title }),
					// Nightjar gives needs info to a Feature whenever one of its Tickets waits
					why: 'needs info',
					...(handBack === undefined ? {} : { handBack }),
					waitingTickets: tickets,
					progress: null,
					// an older file may name no Feature, so there is none to open
					...(id === '' ? {} : opens)
				});
		}
	}
	const queued = (q: Queued): QueuedCard => {
		const progress = q.ticketCounts ? builtOf(q.ticketCounts, q.pull, 'built') : null;
		const left = progress === null ? 0 : progress.total - progress.built;
		return {
			state: 'queue',
			id: q.id,
			title: q.title,
			waitingTickets: [],
			ticketCounts: q.ticketCounts,
			progress,
			...(q.pull === undefined ? {} : { pull: q.pull }),
			// the median Ticket duration times the Tickets not built yet; none without history, a count, or a Ticket left
			estimateMs: view.medianTicketMs == null || left === 0 ? null : view.medianTicketMs * left,
			...opens
		};
	};
	const queue = listed?.map(queued);
	const onShelf = (f: ShelfFeature): ShelfCard => ({
		state: 'shelf',
		id: f.id,
		title: f.title,
		waitingTickets: [],
		progress: null,
		tickets: f.hasTickets ? 'some' : f.lone === true ? 'lone' : 'none',
		updated: f.updated,
		...opens
	});
	const shelved = lists.known ? lists.shelf : undefined;
	const shelfCards = shelved?.features.map(onShelf);

	// Each Feature's Standing, by the one rule, from its Slot, its Signals and its History
	const signals = new Map<string, 'go' | 'waiting'>();
	for (const q of queue ?? []) signals.set(q.id, 'go');
	// needs info or needs a person comes first, as the rule puts Waiting on you before the Queue
	for (const w of waiting) signals.set(w.id, 'waiting');
	// a Feature a run took here and left unended, which the Tracker still shows as taken, is Stranded: the Queue and Waiting on you hold a Feature the Tracker shows with the Go or a hand-back, so only the rest are judged
	const stranded = new Map<string, Stranded>();
	if (lists.known)
		for (const [id, lastRun] of view.unended ?? []) {
			const seen = signals.has(id) ? undefined : lists.taken?.get(id);
			if (seen === undefined) continue;
			// the reader kept only runs no live process holds
			const found = strandedOf({ lastRun, alive: () => false, tracker: seen });
			if (found !== null) stranded.set(id, found);
		}
	const shelfIds = new Set(shelfCards?.map((c) => c.id));
	// the Tracker's lists hold the person's open Features, save one that keeps a Signal other than the Go (the Shelf leaves it out); one on none of them is closed, someone else's, or such a Feature, so the rule shows it only for an open pull request of the person's or a recent merge
	const whole =
		found !== undefined &&
		!found.trackerCannotList &&
		listed !== undefined &&
		shelved != null &&
		shelved.total <= shelved.features.length;
	const held = new Map(building.map((b) => [b.id, featureStart(b.doing)]));
	const histories = historiesOf(view);
	const pause = on ? pauseOf(view) : null;
	// each Feature's pull request as the Code host says it; a Feature with none is left to its Logbook's draft
	const facts = pullFacts(code, histories);
	// a watching run answers a request for changes by itself; without one, the person gives the Go
	const answering = on && view.status?.watching === true;
	// the open pull request the Code host read gives for a fact, when the page has read one
	const readOf = (fact: PullFact | undefined): OpenFact | undefined =>
		fact?.state === 'open' ? code?.cache?.open.find((o) => o.url === fact.url) : undefined;
	// whether Nightjar has work left on the pull request: Pull checks running, a request for changes to answer, or a Publish to come, all of which only a watching run does
	const pullWork = (fact: PullFact | undefined): boolean => {
		const read = readOf(fact);
		if (!answering || read === undefined) return false;
		return (
			read.checks === 'running' ||
			read.changes === true ||
			(extras.publishes === true && read.publish === true)
		);
	};
	const answers = new Map<string, StandingAnswer>();
	const ids = new Set([
		...held.keys(),
		...stranded.keys(),
		...signals.keys(),
		...shelfIds,
		...histories.keys(),
		...facts.keys()
	]);
	for (const id of ids) {
		const strandedHere = stranded.get(id);
		const answer = standingOf({
			held: held.get(id) ?? null,
			signal: signals.get(id) ?? null,
			listed: signals.has(id) || shelfIds.has(id) ? true : whole ? false : undefined,
			history: histories.get(id) ?? NO_HISTORY,
			pause,
			pull: facts.get(id),
			pullWork: pullWork(facts.get(id)),
			...(code === undefined ? {} : { now: code.now.toISOString() }),
			...(strandedHere === undefined ? {} : { stranded: strandedHere })
		});
		if (answer !== null) answers.set(id, answer);
	}
	function standsIn(standing: Standing): (card: FeatureCard) => boolean {
		return (card) => answers.get(card.id)?.standing === standing;
	}
	// a card the Tracker's lists gave: its Standing, and its finished runs, which a run did not leave it where it stands with
	const placed = <C extends FeatureCard>(card: C): C => {
		const answer = answers.get(card.id);
		const run = latest.get(card.id);
		if (run === undefined) return answer === undefined ? card : { ...card, answer };
		const earlier = { runs: run.runs, done: run.done, progress: runProgress(run.done) };
		return { ...card, ...(answer === undefined ? {} : { answer }), earlier };
	};
	// the titles of the Features' pull requests, which Nightjar sets to the Feature's: the one name the page has for a Feature that merged after its run left the recent events, as the Tracker no longer lists it
	const pullTitles = new Map<string, string>();
	for (const p of [...(code?.cache?.open ?? []), ...Object.values(code?.cache?.settled ?? {})])
		if (p.feature !== undefined && p.title !== undefined && p.title !== '')
			pullTitles.set(p.feature, p.title);
	// a card the rule moved off the Shelf keeps its title, and opens as every card does
	const own = (id: string) => {
		const title =
			shelfCards?.find((c) => c.id === id)?.title ??
			titles.get(id) ??
			pullTitles.get(id) ??
			(lists.known ? lists.taken?.get(id)?.title : undefined);
		return { ...(title === undefined ? {} : { title }), ...opens };
	};
	const failedCard = (id: string, answer: StandingAnswer): WaitingCard => {
		const run = latest.get(id);
		const event = run?.done.event;
		// the run in the recent events is this failure, when it is the latest of the Feature's runs and failed
		const done = event?.kind === 'failed' ? run?.done : undefined;
		const next = event?.kind === 'failed' ? event.next : undefined;
		return {
			state: 'waiting',
			id,
			...own(id),
			why: LAST_FAILED,
			handBack: {
				feature: id,
				ticket: null,
				why: answer.failed ?? '',
				...(next === undefined ? {} : { next }),
				at: event?.at ?? ''
			},
			waitingTickets: [],
			progress: done === undefined ? null : runProgress(done),
			...(done === undefined ? {} : { done }),
			...(done?.stages === undefined ? {} : { stages: done.stages }),
			answer
		};
	};
	// a Stranded Feature waits on the person, though no Signal says so: its card says what the next run does and the last thing the run that took it recorded
	const strandedCard = (id: string, answer: StandingAnswer, s: Stranded): WaitingCard => ({
		state: 'waiting',
		id,
		...own(id),
		why: STRANDED,
		handBack: { feature: id, ticket: null, why: s.reason, at: s.startedAt },
		waitingTickets: [],
		progress: null,
		answer
	});
	const pullCard = (id: string, answer: StandingAnswer, pull: PullOf): PullCard => {
		const run = latest.get(id);
		const done = run?.done.event.kind === 'pull' ? run.done : undefined;
		const read =
			pull.state === 'open' ? code?.cache?.open.find((o) => o.url === pull.url) : undefined;
		return {
			state: 'pull',
			id,
			...own(id),
			url: pull.url,
			since: pull.at,
			...(pull.state === 'open' ? {} : { unsure: pullUnsure(code?.known.reader) }),
			...(read === undefined
				? {}
				: {
						open: {
							...(read.draft === undefined ? {} : { draft: read.draft }),
							...(read.checks === undefined ? {} : { checks: read.checks }),
							...(read.conflict === true ? { conflict: true } : {}),
							...(read.changes === true && !answering ? { changes: true } : {})
						}
					}),
			waitingTickets: [],
			progress: done === undefined ? null : runProgress(done),
			...(done === undefined || run === undefined ? {} : { done, runs: run.runs }),
			...(done?.stages === undefined ? {} : { stages: done.stages }),
			answer
		};
	};
	const listedWaiting = new Set(waiting.map((w) => w.id));
	const failed: WaitingCard[] = [];
	const pulls: PullCard[] = [];
	const merges: MergedCard[] = [];
	for (const [id, answer] of answers) {
		if (answer.standing === 'waiting' && !listedWaiting.has(id)) {
			const stranding = stranded.get(id);
			failed.push(
				stranding === undefined ? failedCard(id, answer) : strandedCard(id, answer, stranding)
			);
		}
		if (answer.standing === 'pull' && answer.pull !== undefined) {
			pulls.push(pullCard(id, answer, answer.pull));
		}
		if (answer.standing === 'merged' && answer.pull !== undefined) {
			const total = extras.totals?.get(id);
			merges.push({
				state: 'merged',
				id,
				...own(id),
				url: answer.pull.url,
				at: answer.pull.at,
				...(total === undefined ? {} : { total }),
				waitingTickets: [],
				progress: null,
				answer
			});
		}
	}
	merges.sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
	// Merged is known only when the Code host lists pull requests and says which merged; before its first read, or while it cannot be opened, the last read stands
	const reader = code?.known.reader;
	const merged =
		reader === 'full' || reader === 'unread'
			? code?.cache == null
				? 'unread'
				: merges
			: 'unavailable';
	// the latest run first: by its time, then by its place in the recent events
	const runs = [...latest.keys()];
	const lastAt = (c: FeatureCard) =>
		Date.parse(histories.get(c.id)?.last?.at ?? stranded.get(c.id)?.startedAt ?? '') || 0;
	const newest = (a: FeatureCard, b: FeatureCard) =>
		lastAt(b) - lastAt(a) || runs.indexOf(b.id) - runs.indexOf(a.id);
	const shelf = shelfCards?.filter(standsIn('shelf'));
	// the Tracker counts its Shelf, which held those the rule moved off it, and lists at most SHELF_MAX of it
	const total = shelved?.total ?? 0;
	const moved = (shelfCards?.length ?? 0) - (shelf?.length ?? 0);
	return {
		// each with its place among those that stand in the Queue
		queue: queue?.filter(standsIn('queue')).map((q, i) => placed({ ...q, place: i + 1 })),
		building: building.map(placed),
		waiting: [...waiting.filter(standsIn('waiting')).map(placed), ...failed.sort(newest)],
		waitingRead: found !== undefined,
		trackerCannotList: found?.trackerCannotList ?? false,
		pull: pulls.sort(newest),
		merged,
		// the Tracker's order, newest update first, which its contract suite holds it to
		shelf: shelf?.map(placed),
		shelfTotal: total - moved,
		shelfLeftOut: Math.max(0, total - (shelfCards?.length ?? 0)),
		shelfCannotList: shelved === null,
		standings: answers
	};
}

const UNTITLED = '<span class="untitled">title not read yet</span>';

// A Feature's title; one the page has a drawer for is a button, so a mouse and a keyboard both reach it. `data-read` marks a Feature whose spec and Tickets the drawer also reads from the Tracker.
function titleHtml(card: FeatureCard): string {
	const { id, title } = card;
	const reads = card.opens === true;
	if (id === '' || (!reads && card.answer === undefined))
		return title === undefined ? '' : escape(title);
	// the id already heads the card, so a Feature whose title the page has not read says so rather than repeat it
	const text = title === undefined ? UNTITLED : escape(title);
	const shows = reads ? 'its spec and Tickets' : 'where it is';
	return `<button type="button" class="open" data-feature="${escape(id)}"${reads ? ' data-read' : ''} aria-haspopup="dialog" aria-controls="feature" title="Show ${escape(idText(id))}: ${shows}">${text}</button>`;
}

const feature = (card: FeatureCard, links: Links) =>
	`<b>${card.id === '' ? '' : idHtml(card.id, links)}</b> ${titleHtml(card)}`;

// A Next step as the Tracker comment numbers it, a Signal's `name` set as code: its first line in view, so the person's move is on the card, and the rest folded shut beneath it, kept open across a live swap by `key` (`rest` 'fold'), left to the drawer ('none') or listed open, as the drawer lists it ('open'). A line that points at the comment's own layout ("above", "here") is worded for the page, which shows the reason over the step when `shown`.
function nextStepHtml(
	back: HandBack | undefined,
	key: string,
	shown = false,
	rest: 'fold' | 'none' | 'open' = 'fold'
): string {
	if (back?.next === undefined || back.next.length === 0) return '';
	const line = (l: string) =>
		escape(pageStepLine(l, { shown })).replace(/`([^`]*)`/g, '<code>$1</code>');
	const [first = '', ...later] = back.next;
	const items = (from: number, ls: readonly string[]) =>
		`<ol${from === 1 ? '' : ` start="${String(from)}"`}>${ls.map((l) => `<li>${line(l)}</li>`).join('')}</ol>`;
	// listed open, every line is numbered under the heading, as the comment numbers them
	if (rest === 'open' && later.length > 0)
		return `<div class="nexts"><p class="first"><span>Next step</span></p>${items(1, back.next)}</div>`;
	const more =
		later.length === 0 || rest === 'none'
			? ''
			: `<details class="next" data-key="next-${escape(key)}"><summary>${later.length === 1 ? '1 more step' : `${String(later.length)} more steps`}</summary>${items(2, later)}</details>`;
	return `<div class="nexts"><p class="first"><span>Next step</span> ${line(first)}</p>${more}</div>`;
}

const waitingTicketsHtml = (card: FeatureCard, links: Links) =>
	card.waitingTickets.length === 0
		? ''
		: `<ul class="tickets">${card.waitingTickets.map((t) => `<li class="waiting">${idHtml(t.id, links)} ${escape(t.title)} <small>${escape(t.why)}</small>${t.handBack === undefined ? '' : ` <span class="reason">${escape(t.handBack.why)}</span>`}${nextStepHtml(t.handBack, `${card.id}-${t.id}`)}</li>`).join('')}</ul>`;

// The longest first line of a recorded reason a Waiting card shows; a longer one is cut, and the whole folds beneath it
const CAUSE_MAX = 160;

// What a waiting Feature stopped on, as its card leads with it: the recorded reason's first line in Ink (a Stranded Feature's as what its run last recorded), and the whole reason, often a raw log, folded under it when that line does not hold it all; nothing when no reason is recorded
function causeHtml(card: WaitingCard): string {
	const raw = (card.handBack?.why ?? '').trim();
	if (raw === '') return '';
	const head = raw.split('\n')[0]?.trim() ?? '';
	const line = head.length > CAUSE_MAX ? `${head.slice(0, CAUSE_MAX - 1).trimEnd()}…` : head;
	const said = card.answer?.stranded === undefined ? line : `Last recorded: ${line}`;
	const whole =
		line === raw
			? ''
			: `<details class="raw" data-key="why-${escape(card.id)}"><summary>Full reason</summary><p>${escape(raw)}</p></details>`;
	return `<p class="cause">${escape(said)}</p>${whole}`;
}

// The action a waiting Feature's card gives: Answer on the Tracker for a Signal that asks the person, Give the Go for a Stranded Feature, which has no Signal to answer; none for a failed build, or where the Tracker has no page for it
function waitingAction(card: WaitingCard, u: Unblock | null, links: Links): string {
	return card.answer?.stranded === undefined ? actionLink(u, links) : giveTheGo(card, links);
}

// A Feature that waits on a person. It leads, under its title, with what it stopped on, then the person's one move (its Next step's first line, else one plain sentence of it), then its action; the plain sentence of what happened and the later steps are in the drawer. A Stranded Feature's label says its move.
// `place` keeps its help box's id apart from the same card's in another view (Today's Your move shows the Board's Waiting on you cards)
function waitingCard(card: WaitingCard, links: Links, place = ''): string {
	const back = card.handBack;
	const known = back !== undefined || card.waitingTickets.some((t) => t.handBack !== undefined);
	const u = unblock(card, links);
	const cause = causeHtml(card);
	const why =
		cause !== '' || known
			? cause
			: '<p class="meta">no reason recorded; see its comments on the Tracker</p>';
	const step = nextStepHtml(back, card.id, cause !== '', 'none');
	const move =
		step !== '' || card.answer?.stranded !== undefined
			? step
			: `<p class="plain">${remedyText(card, u)}</p>`;
	return nest(
		card.why === LAST_FAILED ? 'waiting failed' : 'waiting',
		card,
		links,
		progressHtml(card.progress),
		whyHtml(card, u, place) +
			stoppedHtml(card) +
			notesHtml(card) +
			pullHtml(card) +
			earlierHtml(card),
		waitingAction(card, u, links) + runClock(card.done),
		helpHtml(card, u, links, place) + runFold(card.id, card.done),
		why + waitingTicketsHtml(card, links) + move
	);
}

// What the drawer's move box says of a waiting Feature after its plain sentence: the whole recorded reason, then every line of its Next step, so nothing its card leaves out is lost
function waitingMore(card: WaitingCard): string {
	const raw = (card.handBack?.why ?? '').trim();
	const said = card.answer?.stranded === undefined ? raw : `Last recorded: ${raw}`;
	const reason = raw === '' ? '' : `<p class="cause">${escape(said)}</p>`;
	return reason + nextStepHtml(card.handBack, card.id, raw !== '', 'open');
}

// Where the Feature's last build stopped, as a line under its reason
function stoppedHtml(card: FeatureCard): string {
	const text = stoppedText(card);
	return text === '' ? '' : `<p class="meta stopped">${text}</p>`;
}

// How long a finished run took, and what it cost; nothing without a run
function runClock(run: Completed | undefined): string {
	if (run === undefined) return '';
	const took = tookMs(run.event);
	const time = took === null ? '' : `<time class="took">${elapsed(took)}</time> `;
	return `${time}${dollars(run.costUsd)}`;
}

// A finished run's cost by stage and by model, folded; nothing without a run
const runFold = (id: string, run: Completed | undefined) =>
	run === undefined ? '' : costFold(run.cost, foldKey('card', id, run.event.at), SPLIT_SUMMARY);

// One Feature as a nest in the ledger: who, its egg row, where it stands, its clock; what sits `under` its title, in
// the Feature column beside the other cells; and what hangs `beneath` the whole row.
function nest(
	cls: string,
	card: FeatureCard,
	links: Links,
	eggs: string,
	now: string,
	meta: string,
	beneath = '',
	under = ''
): string {
	const below = under === '' ? '' : `<div class="under">${under}</div>`;
	return `<article class="entry ${cls}"${card.id === '' ? '' : ` data-id="${escape(card.id)}"`}><div class="who">${feature(card, links)}${logbookLink(card.id)}</div><div class="eggcell">${eggs}${stepsBar(card, true)}</div><div class="now">${moverHtml(card)}${now}</div><div class="clock">${meta}</div>${below}${beneath}</article>`;
}

function buildingCard(card: BuildingCard, links: Links): string {
	const { doing } = card;
	const tickets = doing.tickets ?? [];
	// the Ticket being built, by its title, as its id says nothing of what it is
	const named = tickets.find((t) => t.id === doing.ticket)?.title ?? '';
	const ticket = named === '' ? '' : `<p class="ticket-title">${escape(named)}</p>`;
	return nest(
		'building',
		card,
		links,
		card.progress === null ? '' : progressHtml(card.progress, tickets),
		`<p class="label">${card.progress === null ? '' : progressRing(card.progress.built, card.progress.total)}${card.finishing ? 'Finishing' : '<span class="sr">Building</span>'}</p><p>${stepLine(doing, true)}</p>${ticket}${earlierHtml(card)}`,
		`<time data-since="${escape(featureStart(doing))}"></time>`,
		'',
		waitingTicketsHtml(card, links)
	);
}

// What one build in flight is doing: its Tickets in order, its clock and cost, and the tail of its own Session. A paused run's build says it is finishing.
function detail(card: BuildingCard, links: Links): string {
	const { doing } = card;
	const tickets = doing.tickets ?? [];
	const steps = ticketItems(tickets, links);
	const tail = card.tail.map(escape).join('\n');
	return (
		`<aside class="detail" aria-label="Building now"><p class="dk"><i></i>Building now</p>` +
		`<h3>${feature(card, links)}</h3><p class="sub">${finishingText(card.finishing)}${stepLine(doing)}</p>` +
		(steps === '' ? '' : `<ol class="steps">${steps}</ol>`) +
		`<div class="meters"><div><small>Elapsed</small><b><time data-since="${escape(featureStart(doing))}"></time></b></div><div><small>Cost</small><b>${dollars(card.costUsd)}</b></div></div>` +
		costFold(card.cost, foldKey('now', doing.feature, featureStart(doing)), SPLIT_SUMMARY) +
		(tail === '' ? '' : `<pre>${tail}</pre>`) +
		`<p class="more">${sessionLink(doing.session)}<a class="open" href="${featureHref(doing.feature)}">Open its Logbook</a></p>` +
		'</aside>'
	);
}

// What happens next on a card, in words, with the card's own action link where it has one; the same answer the card's next mover comes from
function moveAction(card: FeatureCard, links: Links): string {
	const a = card.answer;
	if (a === undefined) return '';
	switch (a.standing) {
		case 'shelf':
			return `<p>Nothing builds until the Go is given on the Tracker.</p>${giveTheGo(card, links)}`;
		case 'queue': {
			if (a.paused !== undefined)
				return '<p>Waits for the pause to end, then Nightjar builds it.</p>';
			const { place } = card as QueuedCard;
			return `<p>Nightjar builds it when a Slot is free${place === undefined ? '' : `: ${ordinal(place)} in the Queue`}.</p>`;
		}
		case 'building':
			return '<p>Nightjar is building it now.</p>';
		case 'waiting': {
			const waiting = card as WaitingCard;
			const u = unblock(waiting, links);
			// a Stranded Feature has no Signal to answer: its label's sentence leads, as on its card
			const label = a.stranded === undefined ? '' : `<p>${escape(STRANDED)}</p>`;
			return `${label}<p>${remedyText(waiting, u)}</p>${waitingMore(waiting)}${waitingAction(waiting, u, links)}`;
		}
		case 'pull': {
			const p = card as PullCard;
			const link = pullLinkHtml(p.url, 'Open pull request');
			if (a.next === 'nightjar')
				return `<p>Nightjar still has work on it: its Pull checks, a request for changes or a Publish.</p>${link}`;
			if (p.open?.changes === true) return `<p>${CHANGES_REQUESTED}</p>${link}`;
			return `<p>Review the pull request, then merge it.</p>${link}`;
		}
		case 'merged':
			return '<p>Its pull request merged.</p>';
	}
}

// The drawer's box saying whose move it is: "Your move" or "Nightjar's move" with the action, or that nothing is left. The mark differs in shape, as the card's does.
function moveHtml(card: FeatureCard, links: Links): string {
	const next = card.answer?.next;
	const head =
		next === undefined
			? '<p class="mover done">Nothing left to do</p>'
			: `<p class="mover ${next}"><i class="mv"></i>${next === 'you' ? 'Your move' : "Nightjar's move"}</p>`;
	return `<div class="move">${head}${moveAction(card, links)}</div>`;
}

// "Where it is": the six Standings in the order a Feature moves, the current one marked. The ones passed and the ones ahead differ in form (a checked disc, a dashed ring) as well as in hue; a screen reader hears each one's place.
function trackHtml(standing: Standing): string {
	const here = STANDINGS.indexOf(standing);
	const item = (s: Standing, i: number) => {
		const place = i < here ? 'passed' : i === here ? 'here' : 'ahead';
		const said = place === 'passed' ? 'passed' : place === 'here' ? 'where it is now' : 'ahead';
		return `<li class="${place}"${place === 'here' ? ' aria-current="step"' : ''}><i class="tm"></i>${STANDING_WORDS[s]}<span class="sr">: ${said}</span></li>`;
	};
	return `<section class="where"><h3>Where it is</h3><ol class="track" aria-label="Where it is">${STANDINGS.map(item).join('')}</ol></section>`;
}

// What the drawer shows of one Feature, from what the page already holds: its title, whose move it is, where it is, and the build in flight when a Slot holds it. A Feature the page reads from the Tracker (`data-read`) has its spec and Tickets added when the drawer opens; any other has a link to its Logbook instead.
function drawerHtml(card: FeatureCard, links: Links): string {
	const a = card.answer;
	if (card.id === '' || a === undefined) return '';
	const title = `<h2 class="dt"><b>${idHtml(card.id, links)}</b> ${card.title === undefined ? '' : escape(card.title)}</h2>`;
	const build = a.standing === 'building' ? detail(card as BuildingCard, links) : '';
	const book =
		build !== '' || card.opens === true
			? ''
			: `<p class="more"><a class="open" href="${featureHref(card.id)}">Open its Logbook</a></p>`;
	return `<div data-drawer="${escape(card.id)}">${title}${moveHtml(card, links)}${trackHtml(a.standing)}${build}${book}</div>`;
}

// The drawer's content for every Feature on the Board, kept out of sight in the page. Each event brings it again, so the build in flight stays live; the page's script copies the one a title opens into the drawer.
function drawers(all: Features, links: Links): string {
	const cards: FeatureCard[] = [
		...all.building,
		...all.waiting,
		...all.pull,
		...(typeof all.merged === 'string' ? [] : all.merged),
		...(all.queue ?? []),
		...(all.shelf ?? [])
	];
	const seen = new Set<string>();
	let out = '';
	for (const card of cards) {
		if (seen.has(card.id)) continue;
		seen.add(card.id);
		out += drawerHtml(card, links);
	}
	return `<div class="drawers" hidden>${out}</div>`;
}

// A link to a Session's own page; nothing for a build that has no Session yet
// `apart`: it opens in a tab of its own, as from the Feature detail panel, which a click on a link would otherwise leave
function sessionLink(session: string | null, text = 'Open this Session', apart = false): string {
	if (session === null || !isSessionId(session)) return '';
	const tab = apart ? ' target="_blank" rel="noopener"' : '';
	return `<a class="open" href="/sessions/${session}"${tab}>${text}</a>`;
}

// The link to a Feature's Logbook on its card and its row; none for a card that names no Feature
const logbookLink = (id: string) =>
	id === ''
		? ''
		: ` <a class="open book-link" href="${featureHref(id)}" aria-label="Logbook of ${escape(idText(id))}">Logbook</a>`;

// A fold's key: its place on the page and its Feature's build, so a live swap keeps it open and the same Feature in another view keeps its own
const foldKey = (place: string, id: string, at: string) => escape(`${place}:${id}:${at}`);

// A build's cost by stage and by model, folded under `summary`; nothing for a build the ledger has no line of
function costFold(cost: BuildCost | undefined, key: string, summary: string): string {
	if (cost === undefined || cost.stages.length === 0) return '';
	const row = (name: string, usd: number, note: string) =>
		`<div><dt>${name}</dt><dd>${dollars(usd)} <small>${note}</small></dd></div>`;
	const stages = cost.stages
		.map((s) => row(STAGE_TEXT[s.stage], s.usd, sessionsText(s.sessions)))
		.join('');
	const models = cost.models
		.map((m) => row(escape(m.model), m.costUsd, `tokens: ${tokensText(m)}`))
		.join('');
	const { unrecorded } = cost;
	let note = '';
	if (cost.models.length === 0)
		note = '<p class="empty">Models were not recorded for these Sessions.</p>';
	else if (unrecorded.sessions > 0)
		note = `<p class="empty">Models were not recorded for ${sessionsText(unrecorded.sessions)}, ${dollars(unrecorded.usd)}.</p>`;
	return (
		`<details class="cost" data-key="${key}"><summary data-fold="${key}">${summary}</summary><div class="split">` +
		`<p class="split-head">By part of the build</p><dl>${stages}</dl>` +
		`<p class="split-head">By model</p>${models === '' ? '' : `<dl>${models}</dl>`}${note}` +
		'</div></details>'
	);
}

const SPLIT_SUMMARY = 'Cost by part of the build and by model';

// A Feature in the Queue: its Ticket count, `k of N` built (closed, or on its open pull request) and its eggs; "?" and no eggs when the count failed; nothing when the Tracker cannot count.
function queuedCard(card: QueuedCard, links: Links): string {
	const counts = card.ticketCounts;
	let count = '';
	if (counts === null) count = '<p class="meta count">? Tickets</p>';
	else if (counts !== undefined) count = progressHtml(card.progress);
	const est = card.estimateMs === null ? '' : estimateHtml(card.estimateMs);
	// a paused build says so in place of its place: it waits for the pause to end, not for its turn
	const place =
		card.place === undefined || card.answer?.paused !== undefined
			? ''
			: `<p class="meta place">${ordinal(card.place)} in line</p>`;
	return nest(
		'queue',
		card,
		links,
		count,
		`${place}${notesHtml(card)}${pullHtml(card)}${earlierHtml(card)}`,
		est
	);
}

// A Feature whose draft pull request a Logbook shows opened: its link, when it opened, and the run that opened it while the recent events hold it
function pullRequestCard(card: PullCard, links: Links): string {
	const run = card.done;
	const runs = card.runs === undefined ? '' : `<p class="meta runs">${runsText(card.runs)}</p>`;
	// when it opened, and how long it has stood in Pull request, which counts from the opening
	const age = inStanding(card.since);
	const opened =
		card.since === ''
			? ''
			: `<p class="meta"><small>opened ${stampHtml(card.since)}${age === '' ? '' : `, ${age} ago`}</small></p>`;
	const bits = pullBits(card.open);
	const said =
		card.unsure !== undefined
			? `<p class="meta">${escape(card.unsure)}</p>`
			: bits.length === 0
				? ''
				: `<p class="meta facts">${bits.map((b) => b.html).join(' · ')}</p>`;
	const now = `<p class="label">${STANDING_WORDS.pull}</p>${opened}${said}`;
	// the link and the run's time and cost each a flex item, so they sit apart and the time wraps under the link where the card is narrow
	const took = runClock(run);
	return nest(
		'pull',
		card,
		links,
		run === undefined ? '' : progressHtml(card.progress),
		now + notesHtml(card) + runs,
		pullLinkHtml(card.url, 'Open pull request') + (took === '' ? '' : `<span>${took}</span>`),
		runFold(card.id, run)
	);
}

// A Feature whose pull request merged: when and how long ago, the link, and what all its Sessions took, where the ledger has them
function mergedCard(card: MergedCard, links: Links): string {
	const age = inStanding(card.at);
	const when = `merged ${stampHtml(card.at)}${age === '' ? '' : `, ${age} ago`}`;
	const now = `<p class="label">${STANDING_WORDS.merged}</p><p class="merged-pr">${pullLinkHtml(card.url, 'pull request')} <small>${when}</small></p>`;
	const { total } = card;
	const took = total?.ms == null ? '' : `<time class="took">${elapsed(total.ms)}</time> `;
	const clock = total === undefined ? '' : `${took}${dollars(total.costUsd)}`;
	return nest('merged', card, links, '', now + notesHtml(card), clock);
}

const SHELF_CANNOT = 'Shelf is not available from this Tracker';

// What a Shelf item says of its Tickets: a lone issue is built as itself
const shelfNote = (card: ShelfCard) =>
	card.tickets === 'lone' ? 'Lone issue' : card.tickets === 'none' ? 'no Tickets yet' : '';

// The day a Feature was last updated; nothing when the Tracker gave none
const updatedHtml = (iso: string) =>
	Number.isNaN(Date.parse(iso))
		? ''
		: `updated <time datetime="${escape(iso)}">${new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' })}</time>`;

// The Shelf card's action: a link to the Feature on the Tracker, where the Go is given (the page never gives it); none for a Tracker the page cannot link to
function giveTheGo(card: FeatureCard, links: Links): string {
	const href = card.id === '' ? null : links.issue(card.id);
	if (href === null) return '';
	return `<a class="act ext" href="${escape(href)}" ${EXTERNAL} aria-label="Give the Go to ${escape(idText(card.id))} on ${onTracker(links)}">Give the Go</a>`;
}

// What a Shelf card says of the Feature's Tickets: it is a lone issue, or has Tickets (the Tracker's list gives no count, and counting costs a read per Feature)
const shelfLine = (card: ShelfCard) => {
	const note = shelfNote(card);
	return note === '' ? 'Has Tickets' : note;
};

function shelfCard(card: ShelfCard, links: Links): string {
	const updated = updatedHtml(card.updated);
	return nest(
		'shelf',
		card,
		links,
		`<p class="meta count">${shelfLine(card)}</p>`,
		`${notesHtml(card)}${earlierHtml(card)}`,
		// the date and Give the Go each a flex item, so they sit apart and the button wraps under the date where the card is narrow
		(updated === '' ? '' : `<span>${updated}</span>`) + giveTheGo(card, links)
	);
}

// The Shelf lists at most SHELF_MAX Features; the rest are one link to the person's open issues on the Tracker.
function shelfMore(all: Features, lists: Lists, links: Links): string {
	const more = all.shelfLeftOut;
	if (more <= 0) return '';
	const text = `and ${String(more)} more in the Tracker`;
	const href = lists.known && lists.person !== undefined ? links.assigned(lists.person) : null;
	return `<p class="more">${href === null ? text : `<a class="ext" href="${escape(href)}" ${EXTERNAL}>${text}</a>`}</p>`;
}

// What the Shelf says in place of Features: why it is not there, or that it is empty; null when it lists some
function shelfEmpty(all: Features, lists: Lists): string | null {
	if (!lists.known) return lists.empty;
	if (all.shelfCannotList) return `<p class="empty">${SHELF_CANNOT}</p>`;
	if (all.shelf === undefined) return '<p class="empty">not read yet</p>';
	if (all.shelf.length === 0)
		return `<p class="empty">none${hint('Features assigned to you that carry no Signal show here.')}</p>`;
	return null;
}

// One sentence under each Mat's name: what puts a Feature there
const STANDING_SENTENCES: Readonly<Record<Standing, string>> = {
	shelf: 'Yours, with no Go yet. Give the Go to build it.',
	queue: 'Has the Go. Waits for a free Slot.',
	building: 'A Slot holds it. Nightjar is building it now.',
	waiting: 'Needs info, needs a person, or its last build failed.',
	pull: 'Its pull request is open, draft or published.',
	merged: 'Its pull request merged in the last 7 days.'
};

// The Standings in the Board's Key, each with its sentence: the Mats show only their names
const STANDINGS_KEY = `<dl class="legend standings">${STANDINGS.map((s) => `<div><dt>${STANDING_WORDS[s]}</dt><dd>${STANDING_SENTENCES[s]}</dd></div>`).join('')}</dl>`;

// Merged starts folded; the page's script keeps what the person chose in the browser
const STARTS_FOLDED: Standing = 'merged';

// A Mat: its dot, name, count and fold control, the sentence, and its Features. The fold control is a button; its state is `aria-expanded`.
function group(state: Standing, count: number | null, body: string): string {
	const word = STANDING_WORDS[state];
	const folded = state === STARTS_FOLDED;
	const shown = count === null ? '' : `<i class="tally">${String(count)}</i>`;
	const fold = `<button type="button" class="fold" data-mat="${state}" aria-expanded="${String(!folded)}" aria-controls="mat-${state}" aria-label="${word} Features"></button>`;
	return `<section class="mat" data-state="${state}" data-folded="${String(folded)}"><div class="tab"><h2>${word}</h2>${shown}${fold}</div><p class="sentence">${STANDING_SENTENCES[state]}</p><div class="lines" id="mat-${state}">${body}</div></section>`;
}

const copyable = (command: string) =>
	`<code>${escape(command)}</code> <button type="button" class="copy" data-copy="${escape(command)}">copy</button>`;

const hint = (html: string) => ` <span class="hint">${html}</span>`;

const OFF = `<p class="empty">not known while nightjar is off${hint(`Start it in this repo: ${copyable('nightjar --watch')}`)}</p>`;

function emptyQueue(links: Links): string {
	const where =
		links.issues === null
			? ''
			: ` <a class="ext" href="${escape(links.issues)}" ${EXTERNAL}>Open the Tracker</a>.`;
	return `<p class="empty">none${hint(`Assign a Feature to yourself and give it the Go (<code>${escape(links.signals.go)}</code>).${where}`)}</p>`;
}

// What a waiting Feature needs from the person: which kind of help, and the page to give it on
interface Unblock {
	readonly kind: 'info' | 'person';
	readonly target: string;
	readonly href: string | null;
}

function unblock(card: WaitingCard, links: Links): Unblock | null {
	const first = card.waitingTickets[0];
	const why = first?.why ?? card.why;
	const kind = why === NEEDS_INFO ? 'info' : why === NEEDS_A_PERSON ? 'person' : null;
	if (kind === null) return null;
	const target = first?.id ?? card.id;
	return { kind, target, href: links.issue(target) };
}

const onTracker = (links: Links) => links.tracker ?? 'the Tracker';

// What happened to a waiting Feature and the person's move, in one plain sentence: a Waiting card leads with it and the drawer's move box says the same. Only what the page already knows: the kind of help a Signal asks for, else the failed build
function remedyText(card: WaitingCard, u: Unblock | null): string {
	// the card's label says what the next run does; this says why
	if (card.answer?.stranded !== undefined)
		return 'The run that took it ended without saying how the Feature stands.';
	if (u === null) return 'Look into why the last build failed, then give the Go again.';
	return u.kind === 'info'
		? 'Nightjar could not go on without an answer: answer what it asked, then give the Go again.'
		: 'Nightjar reached something only a person can do: do it, then give the Go again.';
}

// The action the Board's Waiting card gives a Feature (Answer, or Give the Go for a Stranded one), for its Logbook page's Waiting on you line; none where the card has none (a failed build, or a Tracker not read)
export function answerOf(
	feature: string,
	view: FactoryView,
	links: Links,
	tracker?: TrackerLists
): string {
	const card = waitingCardOf(feature, view, tracker);
	return card === undefined ? '' : waitingAction(card, unblock(card, links), links);
}

// The Board's Waiting on you card of a Feature, when it has one
function waitingCardOf(
	feature: string,
	view: FactoryView,
	tracker?: TrackerLists
): WaitingCard | undefined {
	return features(view, listsOf(view, tracker, false)).waiting.find((c) => c.id === feature);
}

// What a Stranded Feature's Logbook page says of it: the sentence its Board card says, and the last thing the run that took it recorded; nothing for a Feature that is not Stranded
function strandedLine(feature: string, view: FactoryView, tracker?: TrackerLists): string {
	const card = waitingCardOf(feature, view, tracker);
	if (card?.answer?.stranded === undefined) return '';
	return escape(waitingSaid(card, ': '));
}

function actionLink(u: Unblock | null, links: Links): string {
	if (u?.href == null) return '';
	return `<a class="act ext" href="${escape(u.href)}" ${EXTERNAL} aria-label="Answer ${escape(idText(u.target))} on ${onTracker(links)}">Answer</a>`;
}

// The label of a waiting Feature: a button that opens the steps to unblock it, when the page knows them
function whyHtml(card: WaitingCard, u: Unblock | null, place = ''): string {
	const egg = '<i class="egg need"></i>';
	if (u === null) return `<p class="label">${egg}${escape(card.why)}</p>`;
	const id = escape(card.id);
	const panel = `help-${escape(place)}${id}`;
	return `<p class="label"><button type="button" class="why" data-help="${id}" data-panel="${panel}" aria-expanded="false" aria-controls="${panel}">${egg}${escape(card.why)}<span>what to do</span></button></p>`;
}

// The steps that put a stopped Feature back in the Queue, in the repo's own Signal names
function helpHtml(card: WaitingCard, u: Unblock | null, links: Links, place = ''): string {
	if (u === null) return '';
	const s = links.signals;
	const id = escape(idText(u.target));
	const where =
		u.href === null
			? id
			: `<a class="ext" href="${escape(u.href)}" ${EXTERNAL}>${id} on ${onTracker(links)}</a>`;
	const code = (name: string) => `<code>${escape(name)}</code>`;
	const steps = [
		`Open ${where} and read Nightjar's last comment.`,
		u.kind === 'info'
			? 'Answer in a comment. Only Trusted comments reach the agent.'
			: 'Do what the comment asks, then say so in a comment.',
		`Take ${code(u.kind === 'info' ? s.needsInfo : s.human)} off, put ${code(s.ready)} back on, and give the Go (${code(s.go)}) again.`
	];
	// what happened is the card's plain sentence already; the box holds the how
	return `<div class="help" id="help-${escape(place)}${escape(card.id)}" hidden><ol>${steps.map((x) => `<li>${x}</li>`).join('')}</ol><p>The next run continues on the same branch and pull request.</p></div>`;
}

const LEGEND =
	'<p class="legend"><span><i class="egg built"></i>built</span><span><i class="egg building"></i>building</span><span><i class="egg need"></i>needs a person</span><span><i class="slot"></i>waiting</span><span><span class="mover you"><i class="mv"></i></span>you move next</span><span><span class="mover nightjar"><i class="mv"></i></span>Nightjar moves next</span></p>';

function board(view: FactoryView, all: Features, lists: Lists, links: Links): string {
	const on = running(view);
	const { known } = lists;
	const none = (text: string) => `<p class="empty">${text}</p>`;
	const queued = !lists.known
		? lists.empty
		: all.queue === undefined
			? none('not read yet')
			: all.queue.length === 0
				? emptyQueue(links)
				: all.queue.map((q) => queuedCard(q, links)).join('');
	const building =
		all.building.length === 0
			? none('none')
			: all.building.map((b) => buildingCard(b, links)).join('');
	const cards = all.waiting.map((c) => waitingCard(c, links)).join('');
	let note = '';
	if (!lists.known) note = lists.empty;
	else if (!all.waitingRead) note = none('not read yet');
	else if (all.trackerCannotList) note = none('not available from this Tracker');
	else if (cards === '') note = none('none');
	const pulls = all.pull.map((c) => pullRequestCard(c, links)).join('');
	const shelfCards = (all.shelf ?? []).map((c) => shelfCard(c, links)).join('');
	const shelf = shelfEmpty(all, lists) ?? shelfCards + shelfMore(all, lists, links);
	const mats: Record<Standing, string> = {
		waiting: group('waiting', waitingTally(all, lists), note + cards),
		building: group('building', on ? all.building.length : null, building),
		pull: group('pull', all.pull.length, pulls === '' ? none('none') : pulls),
		queue: group('queue', known ? (all.queue?.length ?? null) : null, queued),
		shelf: group('shelf', shelfTally(all, lists), shelf),
		merged: group('merged', mergedTally(all), mergedBody(all, links))
	};
	return (
		`<div class="board">${keyOf(LEGEND + STEPS_LEGEND + STANDINGS_KEY)}<div class="cols"><div class="left">` +
		'<div class="head" aria-hidden="true"><span>Feature</span><span>Tickets</span><span>State</span><span>Time and cost</span></div>' +
		`<div class="mats">${BOARD_ORDER.map((s) => mats[s]).join('')}</div>` +
		'</div></div></div>'
	);
}

// What Today's Your move adds to Waiting on you: a pull request that asks the person for more than a review (a request for changes, a conflict, red Pull checks)
const asksOfYou = (c: PullCard) =>
	c.answer?.next === 'you' &&
	(c.open?.changes === true || c.open?.conflict === true || c.open?.checks === 'red');

// The most Today's Done shows at once; the page script hides the rest and links the Table
const DONE_SHOWN = 8;

// A Today band's head: its mark (by `data-band`), its name, and a count pill where it has one
const bandHead = (band: string, name: string, count: number | null, attrs = '') =>
	`<div class="tab"><h2 id="band-${band}">${name}</h2>${count === null ? '' : `<i class="tally"${attrs}>${String(count)}</i>`}</div>`;

// Today's first band: each Feature in Waiting on you, as its Board card, then each pull request that asks the person for more than a review. Only this band carries Waiting on you's amber.
function todayYours(all: Features, lists: Lists, links: Links): string {
	const asks = all.pull.filter(asksOfYou);
	const cards =
		all.waiting.map((c) => waitingCard(c, links, 'today-')).join('') +
		asks.map((c) => pullRequestCard(c, links)).join('');
	let note = '';
	if (!lists.known) note = lists.empty;
	else if (!all.waitingRead) note = '<p class="empty">not read yet</p>';
	else if (cards === '') note = '<p class="empty">Nothing needs you.</p>';
	const count = yourMoveCount(all, lists) ?? null;
	return `<section class="band" data-band="yours" aria-labelledby="band-yours">${bandHead('yours', 'Your move', count)}<div class="lines">${note}${cards}</div></section>`;
}

// One Feature in Done, with when it finished, which the page script holds against the window
const doneCard = (html: string, at: string, done: 'opened' | 'merged') =>
	html.replace(
		'<article class="entry ',
		`<article data-at="${escape(at)}" data-done="${done}" class="entry `
	);

// A pull request in Your move that opened, by when: no card in Done, as a Feature shows in one band only, but Done still counts it and says where it sits
const doneInYours = (at: string) =>
	`<i data-at="${escape(at)}" data-done="opened" data-yours hidden></i>`;

// Today's second band: every Feature whose pull request opened or merged, newest first; the page script shows those inside the window since the person left, counts them and says the window. A pull request whose opening the page cannot date is left out, as it cannot be placed in a window.
function todayDone(all: Features, links: Links): string {
	const merged = typeof all.merged === 'string' ? [] : all.merged;
	const items = [
		...all.pull
			.filter((c) => c.since !== '')
			.map((c) => ({
				at: c.since,
				html: asksOfYou(c)
					? doneInYours(c.since)
					: doneCard(pullRequestCard(c, links), c.since, 'opened')
			})),
		...merged.map((c) => ({ at: c.at, html: doneCard(mergedCard(c, links), c.at, 'merged') }))
	].sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
	// Merged is known only from a Code host that says which pull requests merged
	const unknown =
		all.merged === 'unavailable'
			? `<p class="meta">Merged is not known: ${MERGED_UNKNOWN}.</p>`
			: all.merged === 'unread'
				? '<p class="meta">Merged is not known yet: the Code host has not been read.</p>'
				: '';
	return (
		`<section class="band" data-band="done" aria-labelledby="band-done">` +
		bandHead('done', 'Done <span data-since>today</span>', items.length, ' data-done-count') +
		`<p class="meta said" data-done-said></p>${unknown}` +
		`<div class="lines">${items.map((i) => i.html).join('')}<p class="empty" data-done-none hidden>Nothing finished <span data-since>today</span>.</p></div>` +
		`<p class="more" data-done-more hidden><a class="count" href="#table" data-goto="completed"></a></p>` +
		'</section>'
	);
}

// What the run is doing, in words, where Running has no card to say it: off, stopped, paused, or waiting for its next poll
function runSaid(view: FactoryView, builds: number): string {
	const state = runState(view);
	// how to start it again is the run header's to say, on every view
	if (state === 'off') return '<p class="said">Nightjar is off, so nothing is being built.</p>';
	if (state === 'stopped')
		return '<p class="said">Nightjar stopped, so nothing is being built.</p>';
	const pause = pauseOf(view);
	if (pause !== null) {
		// a Pause on the Daily limit looks again at `until` but goes on only tomorrow, as the run header says
		const until =
			pause.until === null || heldBy(view) === 'dailyLimit'
				? ''
				: ` until <time datetime="${escape(pause.until)}">${clock(pause.until)}</time>`;
		const then = builds > 0 ? 'the builds in flight finish, and' : '';
		return `<p class="said">Paused${until}: ${escape(pause.why)}. ${then === '' ? 'No' : `${then} no`} new build starts.</p>`;
	}
	if (builds > 0) return '';
	const doing = view.status?.doing;
	const poll =
		doing?.kind === 'idle'
			? ` The next poll is in <time data-until="${escape(doing.nextPollAt)}"></time>.`
			: '';
	return `<p class="said">Nothing is being built.${poll}</p>`;
}

// The Queue in one line: how many, and the next Feature to build, with a link to the Board's Queue
function queueLine(all: Features, lists: Lists, links: Links): string {
	const mark = '<i class="sm" data-state="queue"></i>';
	if (!lists.known || all.queue === undefined) return '';
	const [next] = all.queue;
	const n = all.queue.length;
	const said =
		next === undefined
			? 'The Queue is empty.'
			: `${String(n)} ${n === 1 ? 'Feature' : 'Features'} in the Queue; next ${next.id === '' ? '' : `${idHtml(next.id, links)} `}${titleHtml(next)}`;
	return `<p class="queue">${mark}<span>${said}</span> <a class="open" href="#board">Board</a></p>`;
}

// Today's third band: each build in flight as its Board card, what the run is doing where no card says it, then the Queue in a line
function todayRunning(view: FactoryView, all: Features, lists: Lists, links: Links): string {
	const on = running(view);
	const cards = all.building.map((b) => buildingCard(b, links)).join('');
	return (
		`<section class="band" data-band="running" aria-labelledby="band-running">` +
		bandHead('running', 'Running', on ? all.building.length : null) +
		runSaid(view, all.building.length) +
		(cards === '' ? '' : `<div class="lines">${cards}</div>`) +
		queueLine(all, lists, links) +
		'</section>'
	);
}

// Today, the landing view: what a person who comes back asks, in order. Does anything need me (Your move), what got done since I left (Done), and is it still going (Running).
function today(view: FactoryView, all: Features, lists: Lists, links: Links): string {
	return `<div class="today">${todayYours(all, lists, links)}${todayDone(all, links)}${todayRunning(view, all, lists, links)}</div>`;
}

// Merged's count; none while the Code host cannot say which pull requests merged, or has not been read
const mergedTally = (all: Features) => (typeof all.merged === 'string' ? null : all.merged.length);

// Merged's cards, or why there are none
function mergedBody(all: Features, links: Links): string {
	const { merged } = all;
	if (merged === 'unavailable') return `<p class="empty">${MERGED_UNKNOWN}</p>`;
	if (merged === 'unread') return '<p class="empty">not read yet</p>';
	return merged.length === 0
		? '<p class="empty">none</p>'
		: merged.map((c) => mergedCard(c, links)).join('');
}

// Waiting on you's count: shown once its list is read, or a failure stands there
const waitingTally = (all: Features, lists: Lists) =>
	(lists.known && all.waitingRead) || all.waiting.length > 0 ? all.waiting.length : null;

const shelfTally = (all: Features, lists: Lists) =>
	lists.known && all.shelf !== undefined ? all.shelfTotal : null;

// The Table's state filter, in the order a Feature moves
const STATES = STANDINGS.map((s) => [s, STANDING_WORDS[s]] as const);

const COLUMNS = [
	['id', 'Id'],
	['title', 'Title'],
	['state', 'State'],
	['time', 'Time'],
	['cost', 'Cost'],
	['outcome', 'Outcome'],
	['progress', 'Progress']
] as const;

// One row per Feature, what needs the person first (PERSON_FIRST), then in Queue order; the page script sorts and filters them in the browser.
function table(all: Features, lists: Lists, links: Links): string {
	interface Row {
		readonly card: FeatureCard;
		readonly state: Standing;
		readonly time: number | null;
		readonly timeText: string;
		readonly cost: number | null;
		// the cost by stage and by model, and where the build began, when the ledger has its lines
		readonly split?: { readonly cost: BuildCost | undefined; readonly at: string };
		readonly outcome: string;
		readonly outcomeText: string;
		// the step the person can take on the Tracker, kept beside the outcome so a cut-off outcome never hides it
		readonly action?: string;
		readonly progress: Progress | null;
	}
	// the cell's dollars, opening into the split when there is one
	const costCell = (r: Row) => {
		if (r.cost === null) return '';
		const fold =
			r.split === undefined
				? ''
				: costFold(
						r.split.cost,
						foldKey('row', r.card.id, r.split.at),
						`${dollars(r.cost)}<span class="sr">, ${SPLIT_SUMMARY.toLowerCase()}</span>`
					);
		return fold === '' ? dollars(r.cost) : fold;
	};
	// gathered in the order a Feature moves, then sorted below
	const rows: Row[] = [];
	for (const card of all.shelf ?? []) {
		const said = [shelfNote(card), ...notesOf(card)].filter((n) => n !== '').join(', ');
		rows.push({
			card,
			state: 'shelf',
			time: null,
			timeText: '',
			cost: null,
			outcome: said,
			outcomeText: `${said} <small>${updatedHtml(card.updated)}</small>${earlierHtml(card)}`,
			progress: null
		});
	}
	for (const card of all.queue ?? [])
		rows.push({
			card,
			state: 'queue',
			time: card.estimateMs,
			timeText: estimateHtml(card.estimateMs),
			cost: null,
			outcome: notesOf(card).join(', '),
			outcomeText: notesOf(card).join(', ') + earlierHtml(card),
			progress: card.progress
		});
	for (const card of all.building) {
		// its Tickets that wait on the person, as the Waiting rows say why
		const waits = card.waitingTickets.map((t) => `${idText(t.id)} ${t.title}: ${t.why}`).join('; ');
		// the elapsed time is counted by the browser, so the row stays the same between events
		rows.push({
			card,
			state: 'building',
			time: null,
			timeText: `<time data-since="${escape(featureStart(card.doing))}"></time>`,
			cost: card.costUsd,
			split: { cost: card.cost, at: featureStart(card.doing) },
			outcome: waits,
			outcomeText: escape(waits) + earlierHtml(card),
			progress: card.progress
		});
	}
	// how long a finished run took, and its cost with the split, for a card that shows one
	const ranFor = (run: Completed | undefined) => {
		const took = run === undefined ? null : tookMs(run.event);
		return {
			time: took,
			timeText: took === null ? '' : `<time class="took">${elapsed(took)}</time>`,
			cost: run?.costUsd ?? null,
			...(run === undefined ? {} : { split: { cost: run.cost, at: run.event.at } })
		};
	};
	for (const card of all.waiting) {
		const said = [waitingSaid(card, ': '), ...notesOf(card)].join(', ');
		rows.push({
			card,
			state: 'waiting',
			...ranFor(card.done),
			outcome: said,
			outcomeText: `${escape(said)}${earlierHtml(card)}`,
			action: actionLink(unblock(card, links), links),
			progress: card.progress
		});
	}
	for (const card of all.pull) {
		const said = [pullSaid(card), ...notesOf(card)].filter((s) => s !== '').join(', ');
		const runs = card.runs === undefined ? '' : `, ${runsText(card.runs)}`;
		rows.push({
			card,
			state: 'pull',
			...ranFor(card.done),
			outcome: said,
			outcomeText: `<small>${escape(said)}${runs}</small>`,
			// the pull request is the row's action, kept in view as a waiting row's Answer is
			action: pullCardLink(card),
			progress: card.progress
		});
	}
	for (const card of typeof all.merged === 'string' ? [] : all.merged) {
		const said = `merged ${stampHtml(card.at)}`;
		rows.push({
			card,
			state: 'merged',
			time: null,
			timeText: '',
			cost: null,
			outcome: `merged ${card.at}`,
			outcomeText: `<small>${said}</small>`,
			action: pullLinkHtml(card.url, 'pull request'),
			progress: null
		});
	}
	const label = (state: Standing) => STANDING_WORDS[state];
	const chips = STATES.map(
		([s, name]) => `<button type="button" data-chip="${s}">${name}</button>`
	).join('');
	const outcomes = OUTCOMES.map(
		([k, name]) => `<button type="button" data-pick="${k}">${name}</button>`
	).join('');
	const head = COLUMNS.map(
		([k, name]) =>
			`<th class="col-${k}"><button type="button" data-sort="${k}">${name}</button></th>`
	).join('');
	// what needs the person first, as the stacked Board; the sort is stable, so each Standing keeps its own order
	rows.sort((a, b) => PERSON_FIRST.indexOf(a.state) - PERSON_FIRST.indexOf(b.state));
	const body = rows
		.map(
			(r, i) =>
				`<tr data-state="${r.state}"${r.state !== 'waiting' || r.card.answer?.failed === undefined ? '' : ' data-failed="true"'} data-order="${String(i)}" data-rank="${String(PERSON_FIRST.indexOf(r.state))}" data-id="${escape(r.card.id)}" data-title="${escape(r.card.title ?? '')}" data-time="${r.time === null ? '' : String(r.time)}"${r.state === 'building' ? ` data-since="${escape(featureStart((r.card as BuildingCard).doing))}"` : ''} data-cost="${r.cost === null ? '' : String(r.cost)}" data-outcome="${escape(r.outcome)}" data-progress="${r.progress === null ? '' : String(r.progress.total === 0 ? 0 : r.progress.built / r.progress.total)}" data-built="${r.progress === null ? '' : String(r.progress.built)}">` +
				`<td>${r.card.id === '' ? '' : idHtml(r.card.id, links)}</td><td class="col-title"><div class="cell"><span class="clip" title="${escape(r.card.title ?? '')}">${titleHtml(r.card)}</span>${logbookLink(r.card.id)}</div></td><td class="col-state">${label(r.state)}${moverHtml(r.card, 'span')}</td><td class="col-time">${r.timeText}</td><td class="cost">${costCell(r)}</td><td class="col-outcome"><div class="cell"><span class="clip" title="${escape(r.outcome)}">${r.outcomeText}</span>${r.action === undefined || r.action === '' ? '' : ` ${r.action}`}</div></td><td class="progress"><div class="cell">${r.state === 'shelf' || r.state === 'merged' ? '' : progressHtml(r.progress, r.state === 'building' ? (r.card as BuildingCard).doing.tickets : undefined)}${stepsBar(r.card)}</div></td></tr>`
		)
		.join('');
	let note = '';
	if (!lists.known) note = lists.empty;
	else {
		if (all.trackerCannotList)
			note += '<p class="empty">Waiting on you is not available from this Tracker</p>';
		if (all.shelfCannotList) note += `<p class="empty">${SHELF_CANNOT}</p>`;
	}
	return `<div class="table">${keyOf(STEPS_LEGEND)}<div class="filters"><div class="chips">${chips}</div><div class="chips" role="group" aria-label="Outcome"><span class="chips-label">Outcome</span>${outcomes}</div></div><p class="meta" data-shown></p>${note}<div class="scroll" tabindex="0" role="region" aria-label="Feature table"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>${rows.length === 0 ? '<p class="empty">no Features</p>' : ''}${shelfMore(all, lists, links)}</div>`;
}

const sessionsText = (n: number) => (n === 1 ? '1 Session' : `${String(n)} Sessions`);

const share = (s: Extract<Measures['autonomy'], { kind: 'share' }>) =>
	`<div class="stat"><span>autonomy</span> <b>${String(Math.round(s.share * 100))}%</b> <small>${String(s.autonomous)} of ${String(s.merged)} merged</small></div>`;

// Autonomy is left out, with the reason in the note, when the Code host cannot say which pull requests merged.
function autonomyStat(autonomy: Measures['autonomy']): string {
	switch (autonomy.kind) {
		case 'share':
			return share(autonomy);
		case 'none merged':
			return '<div class="stat"><span>autonomy</span> <b>-</b> <small>none merged yet</small></div>';
		case 'not read':
			return '<div class="stat"><span>autonomy</span> <b>-</b> <small>not read yet</small></div>';
		case 'unavailable':
			return '';
	}
}

// How well the factory worked over the last days: Autonomy, Time to pull request, Cost per pull request and the Sessions by outcome.
function measuresPanel(view: MeasuresView): string {
	const { measures: m, note } = view;
	const time = m.timeToPullMs === null ? '-' : elapsed(m.timeToPullMs);
	const cost = m.costPerPullUsd === null ? '-' : dollars(m.costPerPullUsd);
	const stats = `${autonomyStat(m.autonomy)}<div class="stat"><span>time to pull request</span> <b>${time}</b> <small>median</small></div><div class="stat"><span>cost per pull request</span> <b>${cost}</b> <small>median</small></div><div class="stat"><span>pull requests</span> <b>${String(m.pulls)}</b></div>`;
	const outcomes =
		m.sessions.length === 0
			? '<p class="empty">no Session recorded</p>'
			: `<ul class="outcomes">${m.sessions.map((s) => `<li>${escape(s.outcome)} <b>${String(s.count)}</b></li>`).join('')}</ul>`;
	const noted = note === null ? '' : `<p class="empty">${escape(note)}</p>`;
	return `<section id="measures"><h2>Measures <small>last ${String(m.days)} days</small></h2><div class="stats">${stats}</div>${noted}<h3>Sessions by outcome</h3>${outcomes}</section>`;
}

// Every Feature with a Logbook or ledger lines, the one touched last first, so a Feature off the Board stays reachable.
function allLogbooks(
	found: readonly LogbookListing[],
	titles: ReadonlyMap<string, string>
): string {
	const items = found
		.map((f) => {
			const title = titles.get(f.feature);
			return `<li class="book-item"><a class="open" href="${featureHref(f.feature)}">${escape(idText(f.feature))}${title === undefined ? '' : ` ${escape(title)}`}</a> <small>${sessionsText(f.sessions)}, ${dollars(f.costUsd)}, last ${stampHtml(f.lastAt)}</small></li>`;
		})
		.join('');
	return `<section id="logbooks"><h2>All Logbooks</h2>${items === '' ? '<p class="empty">no Logbook yet</p>' : `<ul>${items}</ul>`}</section>`;
}

// Splits what stays in view (the run's state and numbers) from the content that scrolls beneath it.
const MAIN = '<!--main-->';

// What the repo's Sessions cost on the local day of `now`, from its ledger.
function spentOn(root: string, now: Date): number {
	const day = localDay(now);
	let sum = 0;
	for (const e of readEntries(ledgerPath(root))) {
		if (localDay(new Date(e.at)) === day) sum += e.costUsd;
	}
	return sum;
}

// The repos the Fleet lists (docs/adr/0022): the Home repo, whose `view` and `all` are the page's own, each other repo the person's runs have built in, read through its own .factory/ and the Tracker the Home repo reads, and each repo that only a Queued Feature names, which the run has not fetched yet. A Feature of the Queue goes to the repo its `**Repo:**` line names, else to the Home repo. A repo whose folder is gone, or whose .factory/ cannot be read, lists the Queued Builds the Tracker names and says why it lists no more.
function fleetRepos(
	root: string,
	view: FactoryView,
	all: Features,
	links: Links,
	tracker: TrackerLists | undefined,
	fleet: FleetOptions
): FleetRepo[] {
	const named = new Map((tracker?.last?.queue ?? []).map((q) => [q.id, q.repo]));
	const queued = (all.queue ?? []).map((c) => ({
		id: c.id,
		...(c.title === undefined ? {} : { title: c.title }),
		repo: named.get(c.id)
	}));
	const homeName =
		fleet.repos.find((r) => r.root === root)?.name ?? lastRepo(ledgerPath(root)) ?? basename(root);
	const others = new Map(fleet.repos.filter((r) => r.root !== root).map((r) => [r.root, r.name]));
	const known = [
		{ name: homeName, root, home: true },
		...[...others].map(([at, name]) => ({ name, root: at, home: false }))
	];
	const queues = known.map(() => [] as typeof queued);
	const unfetched = new Map<string, { name: string; queue: typeof queued }>();
	for (const q of queued) {
		const at = q.repo === undefined ? 0 : known.findIndex((k) => namesRepo(q.repo ?? '', k.name));
		if (at >= 0) {
			queues[at]?.push(q);
			continue;
		}
		// a Feature naming a repo outside the Home repo's project is one the run skips, so the Fleet has no row for it
		const full = q.repo === undefined ? null : inProject(q.repo, homeName);
		if (full === null) continue;
		const key = full.toLowerCase();
		unfetched.set(key, { name: full, queue: [...(unfetched.get(key)?.queue ?? []), q] });
	}
	const standingOf = (f: string) => all.standings.get(f)?.standing ?? null;
	const queueOnly = (
		name: string,
		at: string | null,
		problem: 'missing' | 'unreadable' | 'unfetched',
		queue: typeof queued
	): FleetRepo => ({
		name,
		root: at,
		home: false,
		problem,
		compare: () => null,
		builds: queuedOnly(queue),
		spentTodayUsd: 0,
		standingOf
	});
	const repos = known.map((k, i): FleetRepo => {
		const queue = queues[i] ?? [];
		if (k.home) {
			return {
				name: k.name,
				root: k.root,
				home: true,
				problem: null,
				compare: links.compare,
				builds: readBuilds(k.root, view, {
					signals: links.signals,
					queue,
					capOf: capsOf(k.root)
				}),
				spentTodayUsd: spentOn(k.root, fleet.now),
				standingOf
			};
		}
		if (!existsSync(k.root)) return queueOnly(k.name, k.root, 'missing', queue);
		try {
			const own = readFactory(k.root, {
				now: () => fleet.now,
				...(fleet.alive === undefined ? {} : { alive: fleet.alive })
			});
			// its Features' Standing, with its own Code host's pull requests, so a merged draft reads Merged
			const placed = features(own, listsOf(own, tracker, false), fleet.pullsOf?.(k.root, k.name), {
				publishes: publishes(k.root),
				totals: featureTotals(k.root)
			});
			return {
				name: k.name,
				root: k.root,
				home: false,
				problem: null,
				// its branches are pushed to its own Code host, which its own factory.json names
				compare: (fleet.linksOf ?? ((at) => linksFor(at, null)))(k.root).compare,
				builds: readBuilds(k.root, own, {
					signals: links.signals,
					queue,
					capOf: capsOf(k.root)
				}),
				spentTodayUsd: spentOn(k.root, fleet.now),
				standingOf: (f) => placed.standings.get(f)?.standing ?? null
			};
		} catch {
			return queueOnly(k.name, k.root, 'unreadable', queue);
		}
	});
	for (const { name, queue } of unfetched.values())
		repos.push(queueOnly(name, null, 'unfetched', queue));
	return repos;
}

// The lists and the one list of Features, each in its one Standing, which every view reads
function placedFeatures(
	root: string,
	view: FactoryView,
	tracker: TrackerLists | undefined,
	opens: boolean,
	code: PullsView | undefined
) {
	const lists = listsOf(view, tracker, opens);
	const all = features(view, lists, code, {
		publishes: publishes(root),
		totals: featureTotals(root)
	});
	return { lists, all };
}

// The repos the Fleet lists, with their Builds, and the Features that carry the Go, as `renderPanels` reads them with the same arguments: what a press of Give the Go or Take over is checked against when it is posted
function fleetNow(
	root: string,
	view: FactoryView,
	links: Links,
	tracker: TrackerLists | undefined,
	opens: boolean,
	code: PullsView | undefined,
	fleet: FleetOptions
): { repos: FleetRepo[]; goes: Set<string> } {
	const { all } = placedFeatures(root, view, tracker, opens, code);
	return {
		repos: fleetRepos(root, view, all, links, tracker, fleet),
		goes: new Set((all.queue ?? []).map((c) => c.id))
	};
}

// The panels, which the page replaces whole each time an event brings new ones.
// `tracker` is what the page read of the Tracker; left out, the page reads no Tracker. `opens`: a Feature's drawer also reads its spec and Tickets from the Tracker. `measures`: the Measures panel; left out, the page has none. `fleet`: the repos the Fleet lists besides this one; left out, it lists this one alone.
export function renderPanels(
	root: string,
	view: FactoryView,
	links: Links = NO_LINKS,
	tracker?: TrackerLists,
	opens = false,
	measures?: MeasuresView,
	code?: PullsView,
	fleet: FleetOptions = { repos: [], now: new Date() }
): string {
	const { lists, all } = placedFeatures(root, view, tracker, opens, code);
	const overview = [
		week(view),
		// what needs the person first, as the stacked Board (PERSON_FIRST)
		overviewWaiting(all, lists, links),
		current(view, links),
		overviewPull(all, links),
		overviewQueue(all, lists, links),
		overviewShelf(all, lists, links),
		overviewMerged(all, links),
		...(measures === undefined ? [] : [measuresPanel(measures)]),
		allLogbooks(listLogbooks(root), titlesOf(view))
	].join('\n');
	// the Fleet's Queued Builds are the Features the Queue holds as the page knows it: none while a stopped run's file is all it has, as the Board's Queue is
	const repos = fleetRepos(root, view, all, links, tracker, fleet);
	return [
		header(lastRepo(ledgerPath(root)) ?? basename(root), view, tracker, code),
		cards(view, all, lists),
		MAIN,
		today(view, all, lists, links),
		board(view, all, lists, links),
		table(all, lists, links),
		`<div class="overview">${overview}</div>`,
		fleetPanel({
			repos,
			standingWords: STANDING_WORDS,
			links,
			// a Build that recorded no title is named as the Board names its Feature, from the Tracker where the run did not say
			titles: titlesOf(view, tracker?.last ?? null),
			now: fleet.now,
			limits: fleet.limits ?? DEFAULT_FLEET_LIMITS,
			...(fleet.sweeps === undefined ? {} : { sweeps: fleet.sweeps }),
			// the Features with the Go are those the Queue holds, as the page knows it
			...(fleet.actions === true
				? { actions: { goes: new Set((all.queue ?? []).map((c) => c.id)) } }
				: {})
		}),
		// the drawer's content for every Feature, after the views, so it takes no room from the columns
		drawers(all, links)
	].join('\n');
}

// Links to the Tracker and the Code host, always at hand in the bar; on the Board (`board`), the Workflows page first
function elsewhere(links: Links, board = false): string {
	const link = (href: string | null, text: string, title: string) =>
		href === null
			? ''
			: `<a class="act ext" href="${escape(href)}" ${EXTERNAL} title="${escape(title)}">${text}</a>`;
	const found =
		(board ? `<a class="open" href="${WORKFLOWS_PATH}">Workflows</a>` : '') +
		link(links.issues, 'Tracker', `Open the Features and Tickets on ${onTracker(links)}`) +
		link(links.pulls, 'Pull requests', 'Open the pull requests on the Code host');
	return found === '' ? '' : `<nav class="elsewhere" aria-label="Open elsewhere">${found}</nav>`;
}

// The page's views, each at its own URL (`/#today`, `/#board`, `/#table`, `/#overview`, `/#fleet`), so a view can be bookmarked and Back returns to the last one; a bare `/` opens the first, Today
const VIEWS = [
	['today', 'Today'],
	['board', 'Board'],
	['table', 'Table'],
	['overview', 'Overview'],
	['fleet', 'Fleet']
] as const;
type View = (typeof VIEWS)[number][0];
const FIRST_VIEW: View = 'today';

// The bar's view switch: a link per view, the one in view marked by the page script
const VIEW_LINKS = VIEWS.map(
	([view, word]) =>
		`<a href="#${view}" data-view="${view}"${view === FIRST_VIEW ? ' data-on="true" aria-current="page"' : ''}>${word}</a>`
).join('');

const PAGE = (panels: string, links: Links) => {
	const [top = '', main = ''] = panels.split(MAIN);
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${APP_HEAD}
<title>nightjar</title>
<style>${STYLE}</style>
</head>
<body>
<a class="skip" href="#panels">Skip to Features</a>
<p id="live" class="sr" role="status"></p>
<div class="bar"><p class="mark">nightjar</p><nav id="views" aria-label="View">${VIEW_LINKS}</nav>${elsewhere(links, true)}</div>
<div id="top">${top}</div>
<div id="scroll" role="region" aria-label="Features" tabindex="0"><main id="panels" data-view="${FIRST_VIEW}" tabindex="-1">${main}</main></div>
${FEATURE_DIALOG}
<script>${SCRIPT}</script>
<script>${FEATURE_SCRIPT}</script>
<script>${GLANCE_SCRIPT}</script>
<script>${KEY_SCRIPT}</script>
</body>
</html>
`;
};

// The browser replaces the panels with each event and counts the clocks itself, so the server pushes only on a change.
const SCRIPT = `
const panels = document.getElementById('panels');
const live = document.getElementById('live');
// below the reflow threshold the whole page scrolls, so the region has nothing to scroll and leaves the tab order
const scroller = document.getElementById('scroll');
const flow = matchMedia('(max-height: 480px), (max-width: 400px)');
const place = () => { scroller.tabIndex = flow.matches ? -1 : 0; };
place();
flow.addEventListener('change', place);
const MAIN = '<!' + '--main-->';
const two = ${String(two)};
const elapsed = ${String(elapsed)};
const countdown = ${String(countdown)};
const VIEWS = ${JSON.stringify(VIEWS.map(([v]) => v))};
const FIRST_VIEW = ${JSON.stringify(FIRST_VIEW)};
const OUTCOMES = ${JSON.stringify(OUTCOMES.map(([k]) => k))};
// the Table's sort, state filter and outcome filter, kept in local storage and applied again after each event
let tableState = { sort: null, dir: 1, states: [], outcome: 'any' };
try {
	const kept = JSON.parse(localStorage.getItem('nightjar-table'));
	if (kept && Array.isArray(kept.states)) tableState = { sort: kept.sort ?? null, dir: kept.dir === -1 ? -1 : 1, states: kept.states, outcome: OUTCOMES.includes(kept.outcome) ? kept.outcome : 'any' };
} catch {}
function saveTable() {
	try { localStorage.setItem('nightjar-table', JSON.stringify(tableState)); } catch {}
}
function rowKey(row, key, now) {
	const d = row.dataset;
	if (key === 'time') {
		if (d.since) return now - Date.parse(d.since);
		return d.time === '' || d.time === undefined ? null : Number(d.time);
	}
	if (key === 'cost') return d.cost === '' || d.cost === undefined ? null : Number(d.cost);
	if (key === 'progress') return d.progress === '' || d.progress === undefined ? null : Number(d.progress);
	return d[key] ?? '';
}
// default: what needs the person first, then Queue order; a header sorts by its column, rows without a value last
function compareRows(a, b, sort, dir, now) {
	const by = (x, y) => {
		if (x === y) return 0;
		if (x === null) return 1;
		if (y === null) return -1;
		return typeof x === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
	};
	if (sort !== null) {
		const c = by(rowKey(a, sort, now), rowKey(b, sort, now));
		if (c !== 0) return c * dir;
	}
	return Number(a.dataset.rank) - Number(b.dataset.rank) || Number(a.dataset.order) - Number(b.dataset.order);
}
// the page's own markup carries these; a stand-in element without them is left alone
const attr = (el, name, value) => el && el.setAttribute && el.setAttribute(name, value);
// whether a row's Feature ended as the outcome says: completed is a draft pull request opened, so the row stands in Pull request or Merged
function outcomeOf(row, outcome) {
	const d = row.dataset;
	if (outcome === 'completed') return (d.state === 'pull' || d.state === 'merged') && !d.failed;
	if (outcome === 'failed') return !!d.failed;
	if (outcome === 'waiting') return d.state === 'waiting';
	return true;
}
function applyTable() {
	const now = Date.now();
	const rows = Array.from(document.querySelectorAll('tr[data-state]'));
	const parent = rows[0] && rows[0].parentNode;
	rows.sort((a, b) => compareRows(a, b, tableState.sort, tableState.dir, now));
	let shown = 0;
	for (const row of rows) {
		row.hidden = (tableState.states.length > 0 && !tableState.states.includes(row.dataset.state)) || !outcomeOf(row, tableState.outcome);
		if (!row.hidden) shown += 1;
		if (parent) parent.appendChild(row);
	}
	const filtered = tableState.states.length > 0 || tableState.outcome !== 'any';
	for (const n of document.querySelectorAll('[data-shown]')) n.textContent = filtered ? 'Showing ' + shown + ' of ' + rows.length + ' Features' : '';
	for (const b of document.querySelectorAll('button[data-pick]')) {
		b.dataset.on = String(b.dataset.pick === tableState.outcome);
		attr(b, 'aria-pressed', b.dataset.on);
	}
	for (const b of document.querySelectorAll('button[data-sort]')) {
		b.dataset.on = String(b.dataset.sort === tableState.sort);
		b.dataset.dir = b.dataset.sort === tableState.sort ? (tableState.dir === 1 ? 'asc' : 'desc') : '';
		attr(b.parentNode, 'aria-sort', b.dataset.dir === 'asc' ? 'ascending' : b.dataset.dir === 'desc' ? 'descending' : 'none');
	}
	for (const b of document.querySelectorAll('button[data-chip]')) {
		b.dataset.on = String(tableState.states.includes(b.dataset.chip));
		attr(b, 'aria-pressed', b.dataset.on);
	}
}
${FLEET_SCRIPT}
// the "what to do" panels the person opened, kept across each swap of the panels
const helpOpen = new Set();
function applyHelp() {
	for (const b of document.querySelectorAll('button[data-help]')) {
		if (!b.dataset || !b.dataset.help) continue;
		const open = helpOpen.has(b.dataset.help);
		attr(b, 'aria-expanded', String(open));
		const panel = document.getElementById(b.dataset.panel || 'help-' + b.dataset.help);
		if (panel) panel.hidden = !open;
	}
}
// the Mats the person folded or unfolded, kept in local storage (every read and write wrapped, so the page works without it); a Mat nobody chose for starts as the server drew it
const STARTS_FOLDED = ${JSON.stringify(STARTS_FOLDED)};
let folds = {};
try {
	const kept = JSON.parse(localStorage.getItem('nightjar-folds'));
	if (kept && typeof kept === 'object' && !Array.isArray(kept)) for (const k of Object.keys(kept)) if (typeof kept[k] === 'boolean') folds[k] = kept[k];
} catch {}
const folded = (state) => (state in folds ? folds[state] : state === STARTS_FOLDED);
function saveFolds() {
	try { localStorage.setItem('nightjar-folds', JSON.stringify(folds)); } catch {}
}
function applyFolds() {
	for (const b of document.querySelectorAll('button[data-mat]')) {
		if (!b.dataset || !b.dataset.mat) continue;
		const on = folded(b.dataset.mat);
		attr(b, 'aria-expanded', String(!on));
		const mat = b.closest ? b.closest('.mat') : null;
		if (mat && mat.dataset) mat.dataset.folded = String(on);
	}
}
function copied(button) {
	const was = button.textContent;
	button.textContent = 'copied';
	setTimeout(() => { button.textContent = was; }, 1500);
}
panels.onclick = (e) => {
	const t = e.target && e.target.closest ? e.target : null;
	if (fleetClick(t)) return;
	const sorter = t && t.closest('[data-sort]');
	const chip = t && t.closest('[data-chip]');
	const pick = t && t.closest('[data-pick]');
	const go = t && t.closest('[data-goto]');
	const help = t && t.closest('[data-help]');
	const copy = t && t.closest('[data-copy]');
	const fold = t && t.closest('button[data-mat]');
	if (fold) {
		const state = fold.dataset.mat;
		folds[state] = !folded(state);
		saveFolds();
		applyFolds();
		return;
	}
	if (help) {
		const id = help.dataset.help;
		if (helpOpen.has(id)) helpOpen.delete(id); else helpOpen.add(id);
		applyHelp();
		return;
	}
	if (copy) {
		try { navigator.clipboard.writeText(copy.dataset.copy).then(() => copied(copy)); } catch {}
		return;
	}
	if (go) {
		// a count on the Overview: the Table, filtered to it, with focus on the filter so a keyboard follows
		if (e.preventDefault) e.preventDefault();
		tableState = { ...tableState, outcome: go.dataset.goto };
		saveTable();
		showView('table');
		applyTable();
		const on = Array.from(document.querySelectorAll('button[data-pick]')).find((b) => b.dataset.pick === go.dataset.goto);
		if (on && on.focus) on.focus();
		return;
	}
	if (sorter) {
		const key = sorter.dataset.sort;
		tableState = { ...tableState, sort: key, dir: tableState.sort === key ? -tableState.dir : 1 };
	} else if (pick) {
		tableState = { ...tableState, outcome: pick.dataset.pick };
	} else if (chip) {
		const s = chip.dataset.chip;
		tableState = { ...tableState, states: tableState.states.includes(s) ? tableState.states.filter((x) => x !== s) : [...tableState.states, s] };
	} else return;
	saveTable();
	applyTable();
};
panels.onchange = fleetChange;
// Each view has its own URL, its name after the #: the bar's links set it, Back and Forward move between them, and a bare URL opens the first view. The choice lives on the panels element, so a refresh of its content keeps it.
function viewOfUrl() {
	try {
		const view = decodeURIComponent(location.hash.slice(1));
		return VIEWS.includes(view) ? view : null;
	} catch {
		return null;
	}
}
function show(view) {
	panels.dataset.view = view;
	for (const b of document.querySelectorAll('#views [data-view]')) {
		if (!b.dataset) continue;
		b.dataset.on = String(b.dataset.view === view);
		if (b.dataset.on === 'true') attr(b, 'aria-current', 'page');
		else if (b.removeAttribute) b.removeAttribute('aria-current');
	}
}
// a view the page itself moves to, as a count on the Overview moves to the Table: its URL too, so Back returns
function showView(view) {
	show(view);
	try {
		if (location.hash !== '#' + view) location.hash = view;
	} catch {}
}
show(viewOfUrl() ?? FIRST_VIEW);
// a link to another part of the page (the skip link) leaves the view as it is
if (typeof addEventListener === 'function') addEventListener('hashchange', () => {
	const view = viewOfUrl();
	if (view !== null) show(view);
});
// inner scrollers a swap would reset, matched by position
const SCROLLERS = ['.detail', '.scroll', 'pre'];
const idText = ${String(idText)};
// the status region speaks only of a Feature that moved into Waiting on you, and of no other move
let seen = null;
function announce() {
	const rows = Array.from(document.querySelectorAll('tr[data-state="waiting"]'));
	const ids = rows.map((r) => r.dataset.id);
	const moved = seen === null ? [] : rows.filter((r) => !seen.includes(r.dataset.id));
	if (moved.length) {
		const names = moved.map((r) => [r.dataset.id ? idText(r.dataset.id) : '', r.dataset.title || ''].filter(Boolean).join(' '));
		const said = names.join(', ') + ' moved to Waiting on you';
		// clear first so an identical message is read again
		live.textContent = '';
		requestAnimationFrame(() => { live.textContent = said; });
	}
	seen = ids;
}
function tick() {
	const now = Date.now();
	for (const t of document.querySelectorAll('time[data-since]')) t.textContent = elapsed(now - Date.parse(t.dataset.since));
	for (const t of document.querySelectorAll('time[data-until]')) t.textContent = countdown(Date.parse(t.dataset.until) - now);
}
new EventSource('/events').onmessage = (e) => {
	// a swap drops the focused sort header, chip, Fleet switch, help, copy or Feature button, fold or link; put focus back on its twin
	const was = document.activeElement;
	const data = (was && was.dataset) || {};
	// a Fleet switch carries its data attribute with no value, so presence alone names it
	const key = ['sort', 'chip', 'pick', 'fchip', 'fopen', 'ffilter', 'faction', 'help', 'copy', 'feature', 'fold', 'mat'].find((k) => data[k]) || ['fall', 'fneed'].find((k) => data[k] !== undefined) || (was && was.tagName === 'A' && was.getAttribute('href') ? 'href' : null);
	const value = key && (key === 'href' ? was.getAttribute('href') : data[key]);
	// links can share an href, so remember which of them had focus
	const pool = () => Array.from(document.querySelectorAll(key === 'href' ? 'a[href]' : '[data-' + key + ']')).filter((n) => (key === 'href' ? n.getAttribute('href') : n.dataset[key]) === value);
	const nth = key ? Math.max(0, pool().indexOf(was)) : 0;
	const kept = [];
	for (const sel of SCROLLERS) {
		document.querySelectorAll(sel).forEach((n, i) => kept.push([sel, i, n.scrollTop, n.scrollLeft]));
	}
	// the folds the person opened, by key, open again after the swap
	const foldOf = (d) => (d.dataset && d.dataset.key) || null;
	const opened = Array.from(document.querySelectorAll('details[open][data-key]')).map(foldOf).filter(Boolean);
	const before = typeof glanceBefore === 'function' ? glanceBefore() : null;
	const [top, main] = JSON.parse(e.data).split(MAIN);
	document.getElementById('top').innerHTML = top;
	panels.innerHTML = main;
	for (const d of document.querySelectorAll('details[data-key]')) if (opened.includes(foldOf(d))) d.open = true;
	// the open drawer shows its Feature as this event drew it (the panel script defines this)
	if (typeof refreshDrawer === 'function') refreshDrawer();
	for (const [sel, i, top, left] of kept) {
		const n = document.querySelectorAll(sel)[i];
		if (n) { n.scrollTop = top; n.scrollLeft = left; }
	}
	if (key) {
		const found = pool();
		const back = found[nth] || found[0];
		if (back) back.focus();
	}
	applyTable();
	applyFleet();
	announce();
	applyHelp();
	applyFolds();
	tick();
	// the glance script, when the page has it, marks what this event moved
	if (typeof glanceAfter === 'function') glanceAfter(before);
};
applyTable();
applyFleet();
announce();
applyFolds();
tick();
setInterval(tick, 1000);
`;

// The page's glance: the tab's title and icon, the cards that land on a live event, and Today's window since the person left. The panels script calls glanceBefore and glanceAfter around each swap.
const GLANCE_SCRIPT = `
// The tab says how many things are the person's move (the run header's count, as Today's Your move counts them), in its title and as an amber dot on its icon, drawn in the page's own tokens.
const windowStart = ${String(windowStart)};
const sinceText = ${String(sinceText)};
const doneText = ${String(doneText)};
const tabTitle = ${String(tabTitle)};
const tabIcon = ${String(tabIcon)};
const DONE_SHOWN = ${String(DONE_SHOWN)};
const repoName = () => { const h = document.querySelector('#top h1'); return h ? h.textContent.trim() : ''; };
const statesNow = () => new Map(Array.from(document.querySelectorAll('tr[data-id]')).filter((r) => r.dataset.id).map((r) => [r.dataset.id, r.dataset.state]));
// the cards a live event can move: the Board's, and Today's, which show the same Features
const CARDS = ':is(.mat, .band) article.entry[data-id]';
let iconWas = '';
function applyTab() {
	const moves = document.querySelector('#cards [data-moves]');
	const waiting = moves ? Number(moves.dataset.moves) || 0 : 0;
	document.title = tabTitle(waiting, repoName());
	const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
	const href = tabIcon(token('--ink'), token('--bg'), token('--ask'), waiting > 0);
	if (href === iconWas) return;
	iconWas = href;
	let icon = document.getElementById('icon');
	if (!icon) {
		icon = document.createElement('link');
		icon.id = 'icon';
		icon.rel = 'icon';
		document.head.append(icon);
	}
	icon.href = href;
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTab);
// A card that moved into Pull request or Waiting on you on this event lands there once, and its Mat's count pulses once; the style stills both under reduced motion.
function glanceBefore() {
	const rings = new Map();
	for (const card of document.querySelectorAll(CARDS)) {
		const ring = card.querySelector('svg.ring');
		if (!ring) continue;
		const done = ring.querySelector('.ring-done');
		rings.set(card.dataset.id, done ? done.getAttribute('stroke-dasharray') : '0 100');
	}
	return { states: statesNow(), rings };
}
// A Ticket built on this event: its card's ring sweeps from the share it had to the share it has, the one moment the page marks work landing.
function fillRings(rings) {
	if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
	for (const card of document.querySelectorAll(CARDS)) {
		const done = card.querySelector('svg.ring .ring-done');
		const was = rings.get(card.dataset.id);
		const now = done && done.getAttribute('stroke-dasharray');
		if (!done || !was || was === now) continue;
		done.animate([{ strokeDasharray: was }, { strokeDasharray: now }], { duration: 700, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
	}
}
function arrive(before) {
	const now = statesNow();
	const landed = new Set();
	for (const card of document.querySelectorAll(CARDS)) {
		const id = card.dataset.id;
		const was = before.get(id);
		const is = now.get(id);
		if (was && was !== is && (is === 'pull' || is === 'waiting')) {
			card.classList.add('arrived');
			landed.add(is);
		}
	}
	for (const s of landed) {
		const tally = document.querySelector('.mat[data-state="' + s + '"] .tally');
		if (tally) tally.classList.add('pulse');
	}
}
// Today's window, "since you left": the browser keeps, by repo and nowhere else, where the window starts and when the person last had the page in view. It moves on by itself (windowStart): back after half an hour or more, Done starts when they left; nothing to press clears it.
const leftKey = () => 'nightjar-left:' + repoName();
let since = Date.now();
function keepWindow() {
	try { localStorage.setItem(leftKey(), JSON.stringify({ since, seen: Date.now() })); } catch {}
}
function openWindow() {
	let kept = null;
	try { kept = JSON.parse(localStorage.getItem(leftKey())); } catch {}
	since = windowStart(kept, Date.now());
	keepWindow();
}
// Done shows the Features that finished inside the window, newest first and at most DONE_SHOWN, says how many and which, and says so when none did
function applyToday() {
	const band = document.querySelector('[data-band="done"]');
	if (!band) return;
	const words = sinceText(since, Date.now());
	let opened = 0;
	let merged = 0;
	// the opened pull requests that sit in Your move: counted, with no card here
	let yours = 0;
	let cards = 0;
	for (const card of band.querySelectorAll('[data-at]')) {
		const inside = !(Date.parse(card.dataset.at) < since);
		if (card.dataset.yours === undefined) card.hidden = !inside || cards >= DONE_SHOWN;
		if (!inside) continue;
		if (card.dataset.done === 'merged') merged += 1;
		else opened += 1;
		if (card.dataset.yours === undefined) cards += 1;
		else yours += 1;
	}
	const count = opened + merged;
	for (const n of band.querySelectorAll('[data-since]')) n.textContent = words;
	const tally = band.querySelector('[data-done-count]');
	if (tally) tally.textContent = String(count);
	const said = band.querySelector('[data-done-said]');
	if (said) said.textContent = doneText(opened, merged, yours);
	const none = band.querySelector('[data-done-none]');
	if (none) none.hidden = count > 0;
	const more = band.querySelector('[data-done-more]');
	if (more) {
		more.hidden = cards <= DONE_SHOWN;
		const link = more.querySelector('a');
		if (link) link.textContent = 'and ' + (cards - DONE_SHOWN) + ' more: every completed Feature in the Table';
	}
}
document.addEventListener('visibilitychange', () => {
	if (document.visibilityState === 'hidden') keepWindow();
	else {
		openWindow();
		applyToday();
	}
});
addEventListener('pagehide', keepWindow);
// a page left open in view still marks the person as here, so a closed laptop counts as leaving
setInterval(() => { if (document.visibilityState === 'visible') keepWindow(); }, 60000);
function glanceAfter(before) {
	applyTab();
	if (before) {
		arrive(before.states);
		fillRings(before.rings);
	}
	applyToday();
}
applyTab();
openWindow();
applyToday();
`;
// The Logbook page's own script: each event brings the page's content again, and the folds the person opened and the link they were on stay as they were.
const LOGBOOK_SCRIPT = `
const panels = document.getElementById('panels');
const two = ${String(two)};
const elapsed = ${String(elapsed)};
// the running Session's time, from when its step began
function tick() {
	const now = Date.now();
	for (const t of panels.querySelectorAll('time[data-since]')) t.textContent = elapsed(now - Date.parse(t.dataset.since));
}
new EventSource(panels.dataset.events).onmessage = (e) => {
	const opened = Array.from(panels.querySelectorAll('details[open]')).map((d) => d.dataset.key);
	const was = document.activeElement;
	const href = was && was.tagName === 'A' ? was.getAttribute('href') : null;
	const fold = was && was.tagName === 'SUMMARY' && was.parentNode ? was.parentNode.dataset.key : null;
	const mapX = panels.querySelector('.wf-map')?.scrollLeft;
	panels.innerHTML = JSON.parse(e.data);
	if (typeof mapRestore === 'function') mapRestore(mapX);
	for (const d of panels.querySelectorAll('details[data-key]')) if (opened.includes(d.dataset.key)) d.open = true;
	const back = href ? Array.from(panels.querySelectorAll('a[href]')).find((a) => a.getAttribute('href') === href)
		: fold ? Array.from(panels.querySelectorAll('details[data-key]')).find((d) => d.dataset.key === fold)?.querySelector('summary')
		: null;
	if (back) back.focus();
	tick();
};
tick();
setInterval(tick, 1000);
`;

// The Session page's own script: it follows a running Session. Each event brings the head again (saying `head-drawn`, so the header's actions show a press still waiting) and the whole Transcript view, which replaces the one drawn; the selected line, every open fold (`details[data-key]`), the place read in the pane and the focus are kept, as the Logbook page keeps what the person chose. While following, the newest line is selected and the page keeps to the end; the person selecting a line (TRANSCRIPT_SCRIPT's `line-chosen`) or scrolling up pauses it, and Follow resumes it. The last event hides Follow and takes the newest Passage's Building mark off (`live`). It runs in a block of its own: the page's first script already declares `scroller` in the scope every classic script shares, and a second declaration there throws before anything follows.
const SESSION_SCRIPT = `{
const panels = document.getElementById('panels');
const scroller = document.getElementById('scroll');
const head = document.getElementById('session-head');
const view = document.getElementById('session-view');
const bar = document.getElementById('follow-bar');
const said = document.getElementById('follow-said');
let shown = head.innerHTML;
let drawn = view.innerHTML;
let ended = false;
// an address that names a line is the person's choice: the page opens there, paused
let following = !/^#(passage|call)-\\d+$/.test(location.hash);
// the box that scrolls: the region, or the page itself where the region does not (a short or narrow window)
const box = () => (scroller.scrollHeight > scroller.clientHeight ? scroller : document.scrollingElement);
const atEnd = () => { const b = box(); return b.scrollHeight - b.scrollTop - b.clientHeight < 48; };
const toEnd = () => { const b = box(); b.scrollTop = b.scrollHeight; };
const lines = () => Array.from(view.querySelectorAll('.tx-list a[data-at]'));
const newest = () => { const all = lines(); return all.length === 0 ? null : all[all.length - 1].dataset.at; };
const selected = () => { const on = lines().find((a) => a.getAttribute('aria-current') === 'true'); return on ? on.dataset.at : null; };
// the Transcript's script selects it, as the page's choice and not the person's
const pick = (at) => { if (at !== null) panels.dispatchEvent(new CustomEvent('transcript-drawn', { detail: at })); };
const tell = () => {
	said.textContent = following ? 'Following the end of the Transcript.' : 'Paused. Follow goes back to the end of the Transcript.';
};
const follow = () => {
	following = true;
	tell();
	pick(newest());
	toEnd();
};
const pause = () => {
	if (!following) return;
	following = false;
	tell();
};
panels.addEventListener('line-chosen', pause);
document.getElementById('follow').addEventListener('click', () => {
	// the address no longer names the line the person chose
	if (/^#(passage|call)-/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
	follow();
});
// scrolling up, away from the end, pauses; the page's own move to the end goes down and does not
let top = box().scrollTop;
const scrolled = () => {
	const now = box().scrollTop;
	if (now < top && !atEnd()) pause();
	top = now;
};
scroller.addEventListener('scroll', scrolled);
addEventListener('scroll', scrolled);
// what has focus inside the Transcript, as a selector that finds it again in the view drawn next
const focusKey = (el) => {
	if (!el || !view.contains(el)) return null;
	if (el.id === 'tx-pane') return '#tx-pane';
	if (el.matches('.tx-list a[data-at]')) return '.tx-list a[data-at="' + el.dataset.at + '"]';
	if (el.matches('a[data-jump]')) return 'a[data-jump="' + el.dataset.jump + '"]';
	if (el.matches('summary') && el.parentNode.dataset.key) return 'details[data-key="' + el.parentNode.dataset.key + '"] > summary';
	const detail = el.closest('.tx-detail');
	if (detail && el.matches('[data-copy-line]')) return '.tx-detail[data-at="' + detail.dataset.at + '"] [data-copy-line]';
	return null;
};
const redraw = (html) => {
	const opened = Array.from(view.querySelectorAll('details[open]')).map((d) => d.dataset.key);
	const was = selected();
	const pane = document.getElementById('tx-pane');
	const read = pane ? pane.scrollTop : 0;
	const back = focusKey(document.activeElement);
	view.innerHTML = html;
	drawn = html;
	for (const d of view.querySelectorAll('details[data-key]')) if (opened.includes(d.dataset.key)) d.open = true;
	const at = following ? newest() : was;
	pick(at);
	const now = document.getElementById('tx-pane');
	if (now && at !== null && at === was) now.scrollTop = read;
	const again = back === null ? null : view.querySelector(back);
	if (again) again.focus({ preventScroll: true });
	if (following) toEnd();
};
const listen = () => {
	const source = new EventSource(panels.dataset.events);
	source.onmessage = (e) => {
		const got = JSON.parse(e.data);
		if (got.head !== shown) {
			head.innerHTML = got.head;
			shown = got.head;
			// the header's actions are drawn anew: their script shows again a press waiting for its second
			panels.dispatchEvent(new CustomEvent('head-drawn'));
		}
		if (got.view !== drawn) redraw(got.view);
		if (got.done) {
			ended = true;
			source.close();
			// an ended Session has nothing more to follow, and no Passage the Coding agent is on
			bar.hidden = true;
			view.classList.remove('live');
		}
	};
	// a dropped stream is asked for again, and brings the whole view
	source.onerror = () => {
		source.close();
		if (!ended) setTimeout(listen, 1000);
	};
};
if (following) follow();
else tell();
listen();
}
`;

// A page of its own, in the Board's stylesheet: the bar with a way back, and what the page shows. `events` is where a live page gets its content again, `scripts` what it runs to take it (each in a tag of its own), and `pages` more links for the bar.
function shell(
	title: string,
	region: string,
	main: string,
	links: Links,
	{
		events = null,
		// a live Logbook page takes its content with these; a page with no events runs only the ones it names
		scripts = events === null ? [] : [LOGBOOK_SCRIPT, MAP_SCRIPT],
		pages = ''
	}: {
		events?: string | null;
		scripts?: readonly string[];
		pages?: string;
	} = {}
): string {
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${APP_HEAD}
<title>${escape(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<a class="skip" href="#panels">Skip to the ${region}</a>
<div class="bar"><p class="mark">nightjar</p><nav aria-label="Pages"><a class="open" href="/#board">Back to the Board</a>${pages}</nav>${elsewhere(links)}</div>
<div id="scroll" role="region" aria-label="${region}" tabindex="0"><main id="panels" tabindex="-1"${events === null ? '' : ` data-events="${events}"`}>${main}</main></div>
<script>
const scroller = document.getElementById('scroll');
const flow = matchMedia('(max-height: 480px), (max-width: 400px)');
const place = () => { scroller.tabIndex = flow.matches ? -1 : 0; };
place();
flow.addEventListener('change', place);
// a copy button puts its command on the clipboard
document.addEventListener('click', (e) => {
	const button = e.target && e.target.closest ? e.target.closest('button[data-copy]') : null;
	if (!button) return;
	try {
		navigator.clipboard.writeText(button.dataset.copy).then(() => {
			const was = button.textContent;
			button.textContent = 'copied';
			setTimeout(() => { button.textContent = was; }, 1500);
		});
	} catch {}
});
</script>
${scripts.map((s) => `<script>${s}</script>\n`).join('')}<script>${KEY_SCRIPT}</script>
</body>
</html>
`;
}

const sessionShell = (title: string, main: string, links: Links, script?: string) =>
	shell(title, 'Session', main, links, { scripts: script === undefined ? [] : [script] });

const headField = (name: string, value: string) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;

// A running Session the ledger has no line for yet, as the Slot that holds it says: its Feature and Ticket and the kind of work, where the Slot names one.
function runningRun(running: RunningSession, links: Links): string {
	const ticket = running.ticket === null ? 'the whole Feature' : idHtml(running.ticket, links);
	return (
		'<section class="run"><dl>' +
		headField('Feature', idHtml(running.feature, links)) +
		headField('Ticket', ticket) +
		(running.kind === null ? '' : headField('Kind', escape(KIND_TEXT[running.kind]))) +
		'</dl></section>'
	);
}

// The tool calls a Session's settings refused, each in <code>, with where to allow one; nothing when none was. `hide` hides a secret a refused call holds, as the Session page's timeline hides it.
function refusedField(
	refused: readonly string[] | undefined,
	hide: (text: string) => string = (text) => text
): string {
	if (refused === undefined || refused.length === 0) return '';
	const calls = refused.map((c) => `<code>${escape(hide(c))}</code>`).join(' ');
	return `<div class="refused"><dt>Refused</dt><dd>${calls}${hint("Not allowed by this Session's settings: see <code>allowedCommands</code> in <code>factory.json</code>")}</dd></div>`;
}

// One ledger line of a Session: its Feature and Ticket, the kind of work, how it ended, the tool calls it had refused (their secrets hidden by `hide`), what it cost and how long it ran. `where` says which Build it belongs to, so its Logbook link opens there.
function sessionRun(
	run: SessionView['runs'][number],
	links: Links,
	where: SessionWhere | null,
	hide: (text: string) => string
): string {
	let about = '';
	let book = '';
	// a Retro works on no Feature, so it names none and has no Logbook to open
	if (run.kind !== 'retro') {
		const ticket = run.ticket === null ? 'the whole Feature' : idHtml(run.ticket, links);
		about = headField('Feature', idHtml(run.feature, links)) + headField('Ticket', ticket);
		book = `<p class="more"><a class="open" href="${sessionLogbookLink(run.feature, where)}">Open the Logbook of ${escape(idText(run.feature))}</a></p>`;
	}
	return (
		'<section class="run"><dl>' +
		about +
		headField('Kind', escape(KIND_TEXT[run.kind])) +
		(run.axis === undefined ? '' : headField('Axis', escape(AXIS_NAMES[run.axis]))) +
		headField('Outcome', escape(run.outcome)) +
		headField('Cost', dollars(run.costUsd)) +
		(run.durationMs === undefined ? '' : headField('Duration', elapsed(run.durationMs))) +
		refusedField(run.refused, hide) +
		'</dl>' +
		book +
		'</section>'
	);
}

// A Tool call's line is `Tool: argument` (src/session-render.ts); the tool's name is set apart so an Edit stands out from a run of Bash.
function toolName(text: string): string {
	const at = text.indexOf(': ');
	return at === -1 ? text : text.slice(0, at);
}

// The tools whose call changes a file in the worktree: a Passage with one is marked as Done's green disc.
const CHANGING_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);

// How a Passage is marked in the Transcript's gutter, in the Logbook's marks: a red ring with a cross where a Tool call failed, a green disc where it changed a file, else a grey dot. The Passage the Coding agent is on while the Session runs gets Building's half ring from the stylesheet. SESSION_SCRIPT marks a followed page's the same way.
function passageMark(calls: readonly SessionView['lines'][number][]): string {
	if (calls.some((c) => c.failed === true)) return ' failed';
	if (calls.some((c) => c.kind === 'tool' && CHANGING_TOOLS.has(toolName(c.text))))
		return ' changed';
	return '';
}

// What a fold of Tool calls says while closed: how many, then each tool and its count in the order first used, then how many failed ("3 Tool calls · Bash ×2, Edit · 1 failed"; the dots are the stylesheet's). SESSION_SCRIPT counts a followed page's the same way.
function tallyHtml(calls: readonly SessionView['lines'][number][]): string {
	const counts = new Map<string, number>();
	for (const call of calls) {
		if (call.kind !== 'tool') continue;
		const name = toolName(call.text);
		counts.set(name, (counts.get(name) ?? 0) + 1);
	}
	const n = [...counts.values()].reduce((a, b) => a + b, 0);
	const failed = calls.filter((c) => c.failed === true).length;
	const bad = failed === 0 ? '' : ` <em>${String(failed)} failed</em>`;
	if (n === 0) return `Output${bad}`;
	const each = [...counts]
		.map(([name, c]) => escape(c === 1 ? name : `${name} ×${String(c)}`))
		.join(', ');
	return `${String(n)} tool ${n === 1 ? 'call' : 'calls'} <small>${each}</small>${bad}`;
}

function callItem(line: SessionView['lines'][number]): string {
	if (line.kind === 'tool') {
		const name = toolName(line.text);
		const rest = line.text.slice(name.length + 2);
		const change = CHANGING_TOOLS.has(name) ? ' change' : '';
		// a call the Session's settings refused is tagged, so it reads apart from a call that ran and failed
		const refused = line.refused === true ? ' refused' : '';
		const tag = line.refused === true ? ' <span class="tag">refused</span>' : '';
		return `<li class="call${change}${refused}" data-tool="${escape(name)}"><b>${escape(name)}</b>${rest === '' ? '' : ` ${escape(rest)}`}${tag}</li>`;
	}
	// a failure that printed nothing has nothing to unfold
	if (line.text === '')
		return '<li class="out failed"><span>Failed <small>no output</small></span></li>';
	const count = line.text.split('\n').length;
	const lines = `<small>${String(count)} ${count === 1 ? 'line' : 'lines'}</small>`;
	if (line.failed === true) {
		return `<li class="out failed"><details><summary>Failed ${lines}</summary><pre dir="auto">${escape(line.text)}</pre></details></li>`;
	}
	return `<li class="out"><details><summary>Output ${lines}</summary><pre dir="auto">${escape(line.text)}</pre></details></li>`;
}

// The list items of Transcript lines in the shared rendering, one per Passage: what the Coding agent said, then the Tool calls it made before it next spoke, folded under a count of them, each result folded again. The words say what the Session was doing; the calls are how. Tool calls before any words are a Passage with none (`cont`), which a followed page joins to the Passage before it.
function transcriptItems(lines: SessionView['lines']): string {
	const passages: { text: string | null; calls: SessionView['lines'][number][] }[] = [];
	for (const line of lines) {
		const last = passages.at(-1);
		if (line.kind === 'text') passages.push({ text: line.text, calls: [] });
		else if (last === undefined) passages.push({ text: null, calls: [line] });
		else last.calls.push(line);
	}
	return passages
		.map(({ text, calls }) => {
			// the Coding agent may answer in a right-to-left language: its words take their own direction
			const said = text === null ? '' : `<p dir="auto">${escape(text)}</p>`;
			const work =
				calls.length === 0
					? ''
					: `<details class="calls"><summary>${tallyHtml(calls)}</summary><ol>${calls.map(callItem).join('')}</ol></details>`;
			return `<li class="say${text === null ? ' cont' : ''}${passageMark(calls)}">${said}${work}</li>`;
		})
		.join('');
}

function transcriptHtml(lines: SessionView['lines']): string {
	if (lines.length === 0) return `<p class="empty">${NO_TRANSCRIPT_TEXT}</p>`;
	return `<ol class="log" aria-label="Transcript">${transcriptItems(lines)}</ol>`;
}

const NO_TRANSCRIPT_TEXT = 'The Transcript has nothing to show yet.';

// What `/sessions/<id>` shows above the Transcript: the header, which says running while the Session is followed, the Fleet's actions offered on its Build, the ledger's lines for it, and where it sits (its repo and branches, which Build and try it is, its model, and the links on from it). A fact `where` lacks is left out.
function sessionHead(
	session: SessionView,
	links: Links,
	live: boolean,
	where: SessionWhere | null,
	// the environment whose secrets the refused calls hide, as the Passages hide them
	env: PassagesOptions['env'],
	// the heading's level: a page of one Session has it as its h1, one that holds two gives each an h2
	heading: 'h1' | 'h2' = 'h1',
	// the Fleet's actions on the Session's Build (`buildActions`); none on a compared side
	actions: readonly FleetAction[] = []
): string {
	let runs: string;
	const last = session.runs.length - 1;
	const hide = secretHider(env);
	if (session.runs.length > 0)
		runs = session.runs
			// the Build is the newest line's: an older line of a resumed Session keeps the page's Logbook link
			.map((r, i) =>
				sessionRun(r, links, where === null || i === last ? where : { ...where, build: null }, hide)
			)
			.join('');
	else if (live) {
		const running = where?.running ?? null;
		runs =
			(running === null ? '' : runningRun(running, links)) +
			'<p class="empty">Its outcome and cost are recorded once it ends.</p>';
	} else runs = '<p class="empty">No outcome or cost was recorded for this Session.</p>';
	const state = live ? ' <span class="state" role="status">running</span>' : '';
	const sits = where === null ? '' : whereHtml(where, links);
	const feature = where?.feature ?? null;
	const act = feature === null ? '' : sessionActionsHtml(feature, actions);
	return `<header><${heading}>Session</${heading}> <span>${escape(session.id)}</span>${state}</header>${act}${runs}${sits}`;
}

// How `/sessions/<id>` draws a Session: `live` is a Session still being written, `copy` the command that opens a copy in Claude Code (null where Claude Code or the worktree no longer has it), `passages` what its Passages are read with, `where` which Build and repo it sits in (left out, the header says only what the ledger does), `book` its Feature's Logbook, oldest first, which the results tab reads for this Session's work (left out, the tab says it holds none), and `tries` the ledger lines of its work's other tries, newest first, which "Compare with…" lists (left out, it is not offered), and `actions` the Fleet's actions offered on its Build now, which its header holds (left out, the page writes nothing to the Tracker and carries neither the buttons nor their script).
export interface SessionPageOptions {
	readonly live?: boolean;
	readonly copy?: string | null;
	readonly passages?: PassagesOptions;
	readonly where?: SessionWhere | null;
	readonly book?: readonly LogbookEntry[];
	readonly tries?: readonly Entry[];
	readonly actions?: readonly FleetAction[];
}

// The Session's context, its Transcript (the timeline and the pane) and the results tab: what a running Session's page draws again on each push.
const sessionView = (
	session: SessionView,
	passages: PassagesOptions,
	book: readonly LogbookEntry[]
) =>
	contextHtml(sessionContext(session.transcript, passages.env)) +
	transcriptView(sessionPassages(session.transcript, passages), session.runs, session.id) +
	resultsHtml(sessionResults(book, session.id, passages.env));

// Follow, under the Transcript of a running Session and kept in view as the page scrolls: it says whether the page follows the end of the Transcript, and brings it back to following once paused.
const FOLLOW_BAR =
	'<p class="tx-follow" id="follow-bar"><button type="button" id="follow">Follow</button> <span id="follow-said" role="status">Following the end of the Transcript.</span></p>';

// `/sessions/<id>`: what the ledger says of the Session, and its Transcript as Passages. A live Session's page opens its own events, which bring the head and the Transcript again as it grows, and follows its end.
export function sessionPage(
	session: SessionView,
	links: Links = NO_LINKS,
	{
		live = false,
		copy = null,
		passages = { env: {}, check: [] },
		where = null,
		book = [],
		tries = [],
		actions
	}: SessionPageOptions = {}
): string {
	const open =
		(copy === null ? '' : `<p class="more">Open a copy in Claude Code: ${copyable(copy)}</p>`) +
		compareHtml(session.id, tries);
	const head = sessionHead(session, links, live, where, passages.env, 'h1', actions);
	const view = sessionView(session, passages, book);
	// a page that can write carries the place a press's result shows and the script that posts it
	const said = actions === undefined ? '' : SESSION_ACTION_RESULT;
	const acts = actions === undefined ? [] : [SESSION_ACTIONS_SCRIPT];
	if (!live)
		return shell(
			`nightjar: Session ${session.id}`,
			'Session',
			`${head}${said}${open}${view}`,
			links,
			{
				scripts: [TRANSCRIPT_SCRIPT, ...acts]
			}
		);
	return shell(
		`nightjar: Session ${session.id}`,
		'Session',
		`<div id="session-head">${head}</div>${said}${open}<div id="session-view" class="live">${view}</div>${FOLLOW_BAR}`,
		links,
		{
			events: `/sessions/${session.id}/events`,
			scripts: [TRANSCRIPT_SCRIPT, SESSION_SCRIPT, ...acts]
		}
	);
}

// One side of a compared pair: a Session, whether it is still running, and where it sits.
export interface CompareSide {
	readonly session: SessionView;
	readonly live: boolean;
	readonly where?: SessionWhere | null;
}

// `/sessions/<id>?with=<other>`: two tries of one Ticket side by side, each with its own header and its Transcript's timeline, scrolling on its own, with no alignment between them. It follows nothing: a running Session is shown as it stood when the page was drawn.
export function comparePage(
	sides: readonly [CompareSide, CompareSide],
	links: Links = NO_LINKS,
	passages: PassagesOptions = { env: {}, check: [] }
): string {
	const [first, second] = sides;
	const side = ({ session, live, where = null }: CompareSide) =>
		`<section class="cmp-side" aria-label="Session ${escape(session.id)}">` +
		`<div class="cmp-head">${sessionHead(session, links, live, where, passages.env, 'h2')}</div>` +
		`<p class="more"><a class="open" href="/sessions/${session.id}">Open this Session on its own</a></p>` +
		`<div class="cmp-scroll" role="region" aria-label="Transcript of Session ${escape(session.id)}" tabindex="0">` +
		compareTimeline(sessionPassages(session.transcript, passages), session.runs, session.id) +
		'</div></section>';
	const running =
		first.live || second.live
			? '<p class="empty">A running Session is shown as it stood when the page was drawn: reload to see more.</p>'
			: '';
	return sessionShell(
		`nightjar: Session ${first.session.id} and ${second.session.id}`,
		`<header><h1>Compare Sessions</h1> <span>${escape(first.session.id)} and ${escape(second.session.id)}</span></header>` +
			`<p class="more"><a class="open" href="/sessions/${first.session.id}">Back to Session ${escape(first.session.id)}</a></p>` +
			running +
			`<div class="cmp">${side(first)}${side(second)}</div>`,
		links
	);
}

// The repo's check and quick commands, which make a command a check; none when factory.json does not load.
function checkCommands(root: string): string[] {
	try {
		const config = loadConfig(root);
		return config.quickCheck === undefined ? [config.check] : [config.check, config.quickCheck];
	} catch {
		return [];
	}
}

// What one event of a followed Session brings: its head, its whole Transcript view (a new Tool call can change a fold or a loop already drawn), and whether the Session has ended, after which nothing more is sent.
export interface SessionUpdate {
	readonly head: string;
	readonly view: string;
	readonly done: boolean;
}

// The update for a followed Session; `followed` null is a Transcript that is no longer on this machine. Whether the Session goes on is `followSession`'s (src/session-follow.ts). `actions` are the Fleet's actions offered on its Build now, which the head holds.
export function sessionUpdate(
	followed: Followed | null,
	links: Links = NO_LINKS,
	passages: PassagesOptions = { env: {}, check: [] },
	where: SessionWhere | null = null,
	book: readonly LogbookEntry[] = [],
	actions: readonly FleetAction[] = []
): SessionUpdate {
	if (followed === null) {
		return {
			head: '<header><h1>Session not found</h1></header><p class="empty">There is no Transcript for this Session on this machine.</p>',
			view: '',
			done: true
		};
	}
	const live = followed.state === 'going';
	return {
		head: sessionHead(followed.session, links, live, where, passages.env, 'h1', actions),
		view: sessionView(followed.session, passages, book),
		done: !live
	};
}

// A Session id with no Transcript on this machine
export function noSessionPage(id: string, links: Links = NO_LINKS): string {
	return sessionShell(
		'nightjar: no such Session',
		`<header><h1>Session not found</h1> <span>${escape(id)}</span></header><p class="empty">There is no Transcript for this Session on this machine.</p>`,
		links
	);
}

// A fold of a Logbook item: closed until opened, keyed so a live swap keeps it open
const fold = (key: string, label: string, body: string) =>
	`<details data-key="${key}"><summary>${label}</summary>${body}</details>`;

const linesText = (n: number) => (n === 1 ? '1 line' : `${String(n)} lines`);

// One Session in a Logbook: its kind, Ticket, outcome, cost and duration, a link to its page, and its summary folded. `summary` null is the Feature detail panel's entry, which holds no summary: the link to the whole Transcript, in a tab of its own, is how it opens.
function logbookSession(
	session: LoggedSession,
	key: string,
	links: Links,
	summary: SessionView['lines'] | null
): string {
	const field = (name: string, value: string) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;
	const kind = escape(KIND_TEXT[session.kind]);
	// a Review's Session is named by its axis, as two Sessions of one Review are told apart by it
	const axis = session.axis === undefined ? '' : escape(AXIS_NAMES[session.axis]);
	const open = sessionLink(
		session.id,
		`Open the ${axis === '' ? kind : axis} Session`,
		summary === null
	);
	let shown = '';
	if (summary !== null) {
		const label = `Summary <small>${linesText(summary.length)}</small>`;
		shown =
			summary.length === 0
				? '<p class="empty">No Transcript of this Session on this machine.</p>'
				: fold(key, label, transcriptHtml(summary));
	}
	return (
		`<li class="session"><section class="run" aria-label="${axis === '' ? '' : `${axis} axis, `}${kind} Session">` +
		`<p class="when">${stampHtml(session.at)} ${open}</p><dl>` +
		field('Kind', kind) +
		(axis === '' ? '' : field('Axis', axis)) +
		field('Ticket', session.ticket === null ? 'the whole Feature' : idHtml(session.ticket, links)) +
		field('Outcome', escape(session.outcome)) +
		field('Cost', dollars(session.costUsd)) +
		(session.durationMs === undefined ? '' : field('Duration', elapsed(session.durationMs))) +
		refusedField(session.refused) +
		`</dl>${shown}</section></li>`
	);
}

// One Review in a Logbook: how it came out, then a line for each axis (its outcome and cost, "Standards: 2 issues"), with the axis's summary, its issues folded, and its Sessions, each with its own link, cost and Transcript summary. `summaryOf` null is the Feature detail panel's, which holds no summaries.
function logbookReview(
	pass: ReviewPass,
	key: string,
	links: Links,
	summaryOf: ((session: LoggedSession) => SessionView['lines']) | null
): string {
	const outcome = reviewOutcome(pass);
	const axes = pass.axes
		.map((run) => {
			const own = `${key}-${run.axis}`;
			const cost = run.sessions.reduce((sum, s) => sum + s.costUsd, 0);
			const spent = run.sessions.length === 0 ? '' : ` <small>${dollars(cost)}</small>`;
			const said = run.entry?.summary;
			const issues = run.entry?.issues ?? [];
			const issueFold =
				issues.length === 0
					? ''
					: fold(
							`${own}-issues`,
							`${issues.length === 1 ? '1 issue' : `${String(issues.length)} issues`} <small>${linesText(issues.length)}</small>`,
							`<pre>${escape(issuesText(issues))}</pre>`
						);
			const sessions = run.sessions
				.map((s, i) =>
					logbookSession(s, `${own}-${String(i)}`, links, summaryOf === null ? null : summaryOf(s))
				)
				.join('');
			return (
				`<li class="axis ${axisOutcome(run)}">` +
				`<p>${escape(axisText(run))}${spent}</p>` +
				(said === undefined || said === null || said === ''
					? ''
					: `<p class="axis-summary">${escape(said)}</p>`) +
				issueFold +
				(sessions === '' ? '' : `<ol class="axis-sessions">${sessions}</ol>`) +
				'</li>'
			);
		})
		.join('');
	return (
		`<li class="review ${outcome}"><p>${stampHtml(pass.at)} <b>${REVIEW_TEXT[outcome]}</b></p>` +
		`<ul class="axes" aria-label="The axes of the Review">${axes}</ul></li>`
	);
}

// One decision in a Logbook, in a line, with what it holds folded beneath it.
function logbookDecision(
	entry: LogbookEntry,
	key: string,
	links: Links,
	// the number of the Build this decision opens, which the Fleet's row links to
	build?: number
): string {
	const said = decisionText(entry, links.signals);
	let line = escape(said.line).replace(/`([^`]*)`/g, '<code>$1</code>');
	if (entry.kind === 'pullOpened' && safeUrl(entry.url)) {
		const url = escape(entry.url);
		line = line.replace(url, `<a class="ext" href="${url}" ${EXTERNAL}>${url}</a>`);
	}
	const ticket = entry.ticket === undefined ? '' : `Ticket ${idHtml(entry.ticket, links)}: `;
	let more = '';
	if (said.more !== undefined) {
		const lines = linesText(said.more.text.split('\n').length);
		more = fold(
			key,
			`${escape(said.more.label)} <small>${lines}</small>`,
			`<pre>${escape(said.more.text)}</pre>`
		);
	}
	const anchor = build === undefined ? '' : ` id="${buildAnchor(build)}"`;
	const failed = partStandingOf(entry)?.state === 'failed' ? ' failed' : '';
	return `<li class="decision ${entry.kind}${failed}"${anchor}><p>${stampHtml(entry.at)} ${ticket}${line}</p>${more}</li>`;
}

// The Feature's build in flight, if it is building now.
function liveBuild(view: FactoryView, feature: string): Building | null {
	const doing = view.status?.doing;
	if (doing?.kind !== 'building' || doing.feature !== feature || !running(view)) return null;
	return doing;
}

const entriesText = (count: number) => (count === 1 ? '1 entry' : `${String(count)} entries`);

// A decision's line, its Signal names and commands set as code.
const decisionLine = (entry: LogbookEntry, links: Links) =>
	escape(decisionText(entry, links.signals).line).replace(/`([^`]*)`/g, '<code>$1</code>');

// The build of the Feature in flight, at the end of its Logbook, as the ledger has no line for its Session yet
function buildingNow(view: FactoryView, feature: string): string {
	const doing = liveBuild(view, feature);
	if (doing === null) return '';
	return `<li class="live"><p><span class="label">Building now</span> ${stepLine(doing)} ${sessionLink(doing.session)}</p></li>`;
}

// What the Logbook page shows, which each event brings again while the Feature builds.
export function logbookMain(
	book: LogbookView,
	view: FactoryView,
	links: Links = NO_LINKS,
	summaryOf: (session: LoggedSession) => SessionView['lines'] = sessionSummary,
	// the Tracker's lists: its last read names a Feature .factory/ has no title for
	tracker?: TrackerLists
): string {
	const title = titlesOf(view, tracker?.last ?? null).get(book.feature);
	const sessions = sessionsOfItems(book.items);
	// a Session's summary shows in its part under the map and in the whole list, read once
	const summaries = new Map<LoggedSession, SessionView['lines']>();
	const summary = (session: LoggedSession) => {
		const had = summaries.get(session) ?? summaryOf(session);
		summaries.set(session, had);
		return had;
	};
	// the decisions that open a Build, numbered as the Fleet numbers the Feature's Builds
	const opens = new Map<LogbookEntry, number>();
	for (const item of book.items)
		if (item.kind === 'decision' && opensBuild(item.entry)) opens.set(item.entry, opens.size + 1);
	// only the whole list holds the anchors, as a part's entries show the same decisions again
	const itemHtml = (item: LogbookView['items'][number], key: string, anchored = false) => {
		if (item.kind === 'session')
			return logbookSession(item.session, key, links, summary(item.session));
		if (item.kind === 'review') return logbookReview(item.review, key, links, summary);
		return logbookDecision(item.entry, key, links, anchored ? opens.get(item.entry) : undefined);
	};
	const items = book.items.map((item, i) => itemHtml(item, `i${String(i)}`, true)).join('');
	const doing = liveBuild(view, book.feature);
	const live = buildingNow(view, book.feature);
	let note = '';
	if (book.items.length === 0 && live === '') {
		note = '<p class="empty">Nightjar has recorded nothing for this Feature yet.</p>';
	} else if (book.items.length > 0 && !book.recorded) {
		note = `<p class="empty note">Builds before the Logbook did not record Nightjar's decisions, so this shows the Feature's Sessions only.</p>`;
	}
	const list = items + live;
	// with nothing recorded and nothing building, a count of nothing says no more than the note
	const head =
		// the Feature leads by its id and title, as the Board names it, and the page says what it is beside it
		`<header><h1>${title === undefined ? escape(idText(book.feature)) : `<b>${escape(idText(book.feature))}</b> ${escape(title)}`}</h1> <span>Logbook of ${idHtml(book.feature, links)}</span></header>` +
		(book.items.length === 0 && live === ''
			? ''
			: `<p class="meta">${countText(sessions, doing !== null)}</p>`);
	const parts = partsOf(book, doing);
	if (parts.length === 0) {
		return head + note + (list === '' ? '' : `<ol class="book" aria-label="Logbook">${list}</ol>`);
	}
	const entries: EntriesHtml = (part, key) =>
		part.map(({ item, at }) => itemHtml(item, `${key}-${String(at)}`)).join('');
	const standing = standingLine(
		parts,
		book,
		doing === null ? null : `${stepLine(doing)} ${sessionLink(doing.session)}`,
		(entry) => decisionLine(entry, links),
		doing === null ? '' : ticketsRing(doing.tickets ?? []),
		answerOf(book.feature, view, links, tracker),
		strandedLine(book.feature, view, tracker)
	);
	return (
		head +
		standing +
		'<div class="wf-body"><div class="wf-main">' +
		runCard(parts, entries) +
		// the whole Logbook, folded: the open part's entries are under the map already
		'<section class="wf-card lb-all" aria-labelledby="all"><details data-key="all">' +
		`<summary><h2 id="all">Every entry</h2> <small>${entriesText(book.items.length)}</small></summary>` +
		note +
		(list === '' ? '' : `<ol class="book" aria-label="Logbook">${list}</ol>`) +
		'</details></section></div>' +
		`<div class="wf-side">${aboutCard(book, stampHtml, doing !== null)}</div>` +
		'</div>'
	);
}

// A Logbook's Sessions and their cost. While the Feature builds, its running Session has no ledger line yet: it counts as running, and its cost waits for its end, as the live part says.
function countText(sessions: readonly LoggedSession[], building: boolean): string {
	const cost = sessions.reduce((sum, s) => sum + s.costUsd, 0);
	if (!building) return `${sessionsText(sessions.length)}, ${dollars(cost)}`;
	return sessions.length === 0
		? '1 Session running'
		: `${sessionsText(sessions.length)} done, 1 running, ${dollars(cost)} so far`;
}

// The Logbook section of the Feature detail panel, read when the panel opens: each Session and each decision of Nightjar's, in order, and a link to the Logbook's own page. It is built from .factory/ alone, so it shows for a Feature whose build has ended, and never goes to the Tracker.
export function logbookSection(
	book: LogbookView,
	links: Links = NO_LINKS,
	building = false
): string {
	const sessions = sessionsOfItems(book.items);
	const head = '<h3>Logbook</h3>';
	if (book.items.length === 0) {
		return `<section class="logbook">${head}<p class="empty">Nightjar has recorded nothing for this Feature on this machine.</p></section>`;
	}
	const note = book.recorded
		? ''
		: `<p class="empty note">Builds before the Logbook did not record Nightjar's decisions, so this shows the Feature's Sessions only.</p>`;
	const items = book.items
		.map((item, i) => {
			const key = `p${String(i)}`;
			if (item.kind === 'session') return logbookSession(item.session, key, links, null);
			if (item.kind === 'review') return logbookReview(item.review, key, links, null);
			return logbookDecision(item.entry, key, links);
		})
		.join('');
	return (
		`<section class="logbook">${head}<p class="meta">${countText(sessions, building)}</p>${note}` +
		`<ol class="book" aria-label="Logbook">${items}</ol>` +
		`<p class="more"><a class="open" href="${featureHref(book.feature)}" target="_blank" rel="noopener">Open the Logbook page</a></p></section>`
	);
}

// The Feature's title for a page's <title>, ahead of what the page is, when the page knows it.
const titleOf = (feature: string, view: FactoryView, listed: Upcoming | null) => {
	const title = titlesOf(view, listed).get(feature);
	return title === undefined ? '' : `${title}, `;
};

// `/features/<id>`: the Feature's Logbook, which follows the build live
export function logbookPage(
	book: LogbookView,
	view: FactoryView,
	links: Links = NO_LINKS,
	summaryOf?: (session: LoggedSession) => SessionView['lines'],
	tracker?: TrackerLists,
	// another repo the person's run builds in, whose Logbook this is; left out, the Home repo's
	repo?: string
): string {
	const events = escape(
		`/features/${encodeURIComponent(book.feature)}/events${repo === undefined ? '' : `?repo=${encodeURIComponent(repo)}`}`
	);
	return shell(
		`nightjar: ${titleOf(book.feature, view, tracker?.last ?? null)}Logbook of ${idText(book.feature)}`,
		'Logbook',
		logbookMain(book, view, links, summaryOf, tracker),
		links,
		{ events }
	);
}

// `/workflows`: one Workflow map per Workflow in the checkout's factory.json, read again on every request; no live state, so no event stream
export async function workflowsPage(root: string, links: Links = NO_LINKS): Promise<string> {
	return shell('nightjar: Workflows', 'Workflows', await workflowsMain(root), links);
}

// `/workflows/<anchor>`: one Workflow, what it adds to the build loop and its map, read again on every request; 404 when factory.json has no Workflow at the anchor
export async function workflowPage(
	root: string,
	anchor: string,
	links: Links = NO_LINKS
): Promise<{ status: number; page: string }> {
	const back = `<a class="open" href="${WORKFLOWS_PATH}">All Workflows</a>`;
	const got = await workflowMain(root, anchor);
	if (got === null) {
		const page = shell('nightjar: No such Workflow', 'Workflow', NO_WORKFLOW_MAIN, links, {
			pages: back
		});
		return { status: 404, page };
	}
	const page = shell(`nightjar: ${got.title}`, 'Workflow', got.main, links, { pages: back });
	return { status: 200, page };
}

// A Feature id from a path: decoded, one to 128 characters, none of them a control character; null otherwise
function featureId(raw: string): string | null {
	let id: string;
	try {
		id = decodeURIComponent(raw);
	} catch {
		return null;
	}
	// eslint-disable-next-line no-control-regex
	return /^[^\u0000-\u001f\u007f]{1,128}$/.test(id) ? id : null;
}

// The Host header must name this machine, or a DNS name rebound to 127.0.0.1 could read the page from another site. `allowHost` is the one extra name the person typed (docs/adr/0031), with or without the proxy's port.
const hostOk = (host: string | undefined, port: number, allowHost?: string) =>
	host === `127.0.0.1:${String(port)}` ||
	host === `localhost:${String(port)}` ||
	(allowHost !== undefined &&
		host !== undefined &&
		(host === allowHost ||
			(host.startsWith(`${allowHost}:`) && /^\d{1,5}$/.test(host.slice(allowHost.length + 1)))));

// A request's path and query, read against this machine as the Host check has made sure it is; a target that does not read is no path the page serves.
const urlOf = (url: string | undefined) => {
	try {
		return new URL(url ?? '/', `http://${HOST}`);
	} catch {
		return new URL('http://invalid/-');
	}
};
const pathOf = (url: string | undefined) => urlOf(url).pathname;
const searchOf = (url: string | undefined) => urlOf(url).searchParams;

// The origin remote's url, which names the GitHub repo when factory.json does not; null with no remote
function originOf(root: string): string | null {
	try {
		const url = execFileSync('git', ['-C', root, 'config', '--get', 'remote.origin.url'], {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore']
		}).trim();
		return url === '' ? null : url;
	} catch {
		return null;
	}
}

// The Features the Tracker's last read lists for the person: the Queue, Waiting on you and the Shelf
function featuresListed(last: Upcoming | null): Set<string> {
	if (last === null) return new Set();
	const ids = [...last.queue, ...last.waiting, ...(last.shelf?.features ?? [])].map((f) => f.id);
	return new Set(ids);
}

export function startUi(o: UiOptions): Promise<Ui> {
	const origin = originOf(o.root);
	// each other repo's origin remote, read once, as the Home repo's is; its factory.json is read again on each drawing
	const origins = new Map<string, string | null>();
	const linksOf = (at: string): Links => {
		if (!origins.has(at)) origins.set(at, originOf(at));
		return linksFor(at, origins.get(at) ?? null);
	};
	// Another repo the person's runs build in, by the name the Fleet gives it: only a recorded repo's root is ever read, never a path from the request. Null for a name no record holds.
	const otherRoot = (name: string): string | null =>
		(o.repos?.() ?? []).find((r) => r.root !== o.root && r.name === name)?.root ?? null;
	const factoryAt = (at: string) =>
		readFactory(at, {
			...(o.alive === undefined ? {} : { alive: o.alive }),
			...(o.now === undefined ? {} : { now: o.now })
		});
	const factoryNow = () =>
		readFactory(o.root, {
			...(o.alive === undefined ? {} : { alive: o.alive }),
			...(o.now === undefined ? {} : { now: o.now })
		});
	// The Tracker is read on open and once a minute, never on a file change; each read pushes the panels when they changed.
	const read = o.tracker;
	const tracker =
		read === undefined
			? null
			: watchTracker({
					read,
					// the Features no live process holds a run of, which a Tracker read says are Stranded or not
					strayed: () => [...unendedRuns(o.root, o.alive).keys()],
					changed: () => refresh(),
					...(o.every === undefined ? {} : { every: o.every }),
					...(o.now === undefined ? {} : { now: o.now })
				});
	// The pull states are read from the Code host when an hour old, and looked at again every minute.
	const codeHost = o.codeHost;
	const pulls =
		codeHost === undefined
			? null
			: watchMeasures({
					root: o.root,
					codeHost,
					changed: () => refresh(),
					...(o.every === undefined ? {} : { every: o.every }),
					...(o.now === undefined ? {} : { now: o.now })
				});
	// The open pull requests are read with the Tracker, once a minute, and each one that left the list asked about once; read-only (docs/adr/0014).
	const onCodeHost =
		codeHost === undefined
			? null
			: watchPulls({
					root: o.root,
					codeHost,
					onLists: () => featuresListed(tracker?.lists().last ?? null),
					changed: () => refresh(),
					...(o.every === undefined ? {} : { every: o.every }),
					...(o.now === undefined ? {} : { now: o.now })
				});
	// The Sweeps are read with the Tracker, once a minute, read-only (docs/adr/0023).
	const sweeps =
		o.sweeps === undefined
			? null
			: watchSweeps({
					read: o.sweeps,
					changed: () => refresh(),
					...(o.every === undefined ? {} : { every: o.every }),
					...(o.now === undefined ? {} : { now: o.now })
				});
	const clockNow = () => (o.now ?? (() => new Date()))();
	const measuresNow = () => measuresView(o.root, pulls?.known() ?? NO_CODE_HOST, clockNow());
	const pullsNow = () => pullsView(o.root, onCodeHost?.known() ?? NO_PULLS_HOST, clockNow());
	// Each other repo's open pull requests, read as the Home repo's are by a watch of its own, begun the first time the Fleet draws that repo; each keeps its answers in that repo's .factory/pulls.json.
	const otherWatches = new Map<string, PullsWatch>();
	let othersStopped = false;
	const codeHostOf = o.codeHostOf;
	const otherPulls =
		codeHostOf === undefined
			? undefined
			: (at: string, name: string): PullsView => {
					let watch = otherWatches.get(at);
					// a page that has closed begins no watch
					if (watch === undefined && othersStopped) return pullsView(at, NO_PULLS_HOST, clockNow());
					if (watch === undefined) {
						watch = watchPulls({
							root: at,
							codeHost: () => codeHostOf(name),
							onLists: () => featuresListed(tracker?.lists().last ?? null),
							changed: () => refresh(),
							...(o.every === undefined ? {} : { every: o.every }),
							...(o.now === undefined ? {} : { now: o.now })
						});
						otherWatches.set(at, watch);
					}
					return pullsView(at, watch.known(), clockNow());
				};
	const stopOthers = () => {
		othersStopped = true;
		for (const watch of otherWatches.values()) watch.stop();
		otherWatches.clear();
	};
	const fleetOptions = (): FleetOptions => ({
		repos: o.repos?.() ?? [],
		...(sweeps === null ? {} : { sweeps: sweeps.known() }),
		now: clockNow(),
		actions: o.signals !== undefined,
		linksOf,
		...(otherPulls === undefined ? {} : { pullsOf: otherPulls }),
		...(o.alive === undefined ? {} : { alive: o.alive }),
		...(o.limits === undefined ? {} : { limits: o.limits })
	});
	const panelsNow = () =>
		renderPanels(
			o.root,
			factoryNow(),
			linksFor(o.root, origin),
			tracker?.lists(),
			o.feature !== undefined,
			measuresNow(),
			pullsNow(),
			fleetOptions()
		);
	const logbookNow = (feature: string) =>
		logbookMain(
			readLogbook(o.root, feature),
			factoryNow(),
			linksFor(o.root, origin),
			undefined,
			tracker?.lists()
		);
	// a Feature's Logbook in another repo the run builds in, read from that repo's root
	const otherLogbookNow = (feature: string, at: string) =>
		logbookMain(readLogbook(at, feature), factoryAt(at), linksOf(at), undefined, tracker?.lists());
	const send = (res: ServerResponse, panels: string, json = false) =>
		res.write(`data: ${json ? panels : JSON.stringify(panels)}\n\n`);

	// each page that listens: what it shows (`key`, drawn once per refresh for all its listeners) and what it was sent last
	interface Client {
		readonly key: string;
		readonly render: () => string;
		// a stream that has said its last ends after it
		readonly over: (() => boolean) | undefined;
		// `render` gives JSON already, not text to encode
		readonly json: boolean;
		last: string;
	}
	const clients = new Map<ServerResponse, Client>();
	const listen = (
		res: ServerResponse,
		key: string,
		render: () => string,
		how: { over?: () => boolean; json?: boolean } = {}
	) => {
		res.writeHead(200, {
			'content-type': 'text/event-stream',
			'cache-control': 'no-store'
		});
		const first = render();
		const json = how.json === true;
		send(res, first, json);
		if (how.over?.() === true) {
			res.end();
			return;
		}
		clients.set(res, { key, render, over: how.over, json, last: first });
		res.on('close', () => clients.delete(res));
	};
	// pushes to a page only when what it shows has changed
	const refresh = () => {
		const drawn = new Map<string, string>();
		for (const [res, client] of clients) {
			const now = drawn.get(client.key) ?? client.render();
			drawn.set(client.key, now);
			if (now === client.last) continue;
			client.last = now;
			send(res, now, client.json);
			if (client.over?.() === true) {
				clients.delete(res);
				res.end();
			}
		}
	};
	// The Passages are read with the machine's environment, whose secrets they hide, and the repo's check commands.
	const passagesOptions = (at: string): PassagesOptions => ({
		env: o.env ?? process.env,
		check: checkCommands(at)
	});
	// A followed Session's stream: its head and whole Transcript view as it grows, sent only when they change, and then nothing once the ledger has its line or the run has stopped. Each stream says when it is over, so its key is its own.
	let followers = 0;
	// the links of the repo whose .factory/ holds a Session: the Home repo's, or another repo's the run builds in
	const linksAt = (at: string) => (at === o.root ? linksFor(o.root, origin) : linksOf(at));
	// whether the run's process is alive, which a followed Session asks; the machine's own answer unless a spec passes one
	const pidIsAlive = o.alive ?? pidAlive;
	// Where a Session sits: which Build of its Feature, in which repo, read from the .factory/ that holds it as the Fleet reads the Builds, on each drawing so a Build that began shows at once.
	const whereOf = (at: string, followed: Followed): SessionWhere => {
		const slot =
			followed.state === 'going'
				? (buildOfSession(readStatus(statusPath(at)), followed.session.id) ?? null)
				: null;
		return sessionWhere({
			session: followed.session,
			entries: readEntries(ledgerPath(at)),
			builds: () => readBuilds(at, factoryAt(at), {}),
			book: (feature) => fileLogbook(at).read(feature) ?? [],
			slot,
			repo: o.repos?.().find((r) => r.root === at)?.name ?? lastRepo(ledgerPath(at)),
			home: at === o.root
		});
	};
	// The Feature's Logbook, which the results tab reads for the Session's work; empty for a Session that works on no Feature.
	const bookOf = (at: string, where: SessionWhere): readonly LogbookEntry[] =>
		where.feature === null ? [] : (fileLogbook(at).read(where.feature) ?? []);
	// The Fleet's actions on the Session's Build, read from the Fleet as it is drawn now, on the Builds its line offers them on: undefined where the page writes nothing to the Tracker, as the Fleet then offers none; none for a Session of no Feature or no Build, or of a repo the Fleet does not list.
	const sessionActions = (at: string, where: SessionWhere): FleetAction[] | undefined => {
		if (o.signals === undefined) return undefined;
		if (where.feature === null || where.build === null) return [];
		const { repos, goes } = fleetRead();
		const repo = repos.find((r) => r.root === at);
		return repo === undefined ? [] : buildActions(where.feature, where.build, repo, repos, goes);
	};
	const streamSession = (res: ServerResponse, id: string, at = o.root) => {
		// the step's start is fixed by the first read that finds a build naming the Session
		let cursor: FollowCursor | null = null;
		let previous = '';
		let done = false;
		const passages = passagesOptions(at);
		const render = () => {
			if (done) return previous;
			const followed = followSession(at, id, cursor, pidIsAlive);
			const where = followed === null ? null : whereOf(at, followed);
			const update = sessionUpdate(
				followed,
				linksAt(at),
				passages,
				where,
				where === null ? [] : bookOf(at, where),
				where === null ? [] : (sessionActions(at, where) ?? [])
			);
			if (followed !== null) cursor = followed.cursor;
			done = update.done;
			previous = JSON.stringify(update);
			return previous;
		};
		listen(res, `/sessions/${id}#${String(followers++)}`, render, { over: () => done, json: true });
	};
	const html = (res: ServerResponse, status: number, live: boolean) =>
		res.writeHead(status, {
			'content-type': 'text/html; charset=utf-8',
			'cache-control': 'no-store',
			'content-security-policy': `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline';${live ? " connect-src 'self';" : ''} img-src data:; manifest-src 'self'`
		});
	// the app's manifest and icons, drawn once
	const icons = new Map<string, Buffer>();
	const icon = (path: string) => {
		const size = ICON_SIZES.find((s) => iconPath(s) === path);
		if (size === undefined) return null;
		const drawn = icons.get(path) ?? appIcon(size);
		icons.set(path, drawn);
		return drawn;
	};

	// Whether the Fleet, read afresh as it is drawn, offers the Signal action on the Feature's line now: the page's lines are as old as the last read of the Tracker, so a press is checked again as it is posted
	const fleetRead = () =>
		fleetNow(
			o.root,
			factoryNow(),
			linksFor(o.root, origin),
			tracker?.lists(),
			o.feature !== undefined,
			pullsNow(),
			fleetOptions()
		);
	const offeredNow = (action: SignalAction, feature: string) => {
		const { repos, goes } = fleetRead();
		return stillOffered(action, feature, repos, goes);
	};

	// The page's one write (docs/adr/0021): `POST /fleet/<action>?feature=<id>`, the person's own press of Stop, Give the Go or Take over, on a Fleet line or in a Session page's header. Give the Go and Take over put a Signal on the Feature in their name; Stop asks the run that holds the Build's Slot to end it, and answers once that run has. Give the Go and Take over are checked against the Fleet as it is now and refused with 409 where its line no longer offers them. A request that shows another site is refused before anything is read or written.
	const answerAction = (
		req: IncomingMessage,
		res: ServerResponse,
		action: FleetAction,
		port: number
	) => {
		req.resume();
		const say = (status: number, body: { ok: boolean; why?: string }) => {
			res.writeHead(status, {
				'content-type': 'application/json; charset=utf-8',
				'cache-control': 'no-store',
				'x-content-type-options': 'nosniff'
			});
			res.end(JSON.stringify(body));
		};
		const id = featureId(encodeURIComponent(searchOf(req.url).get('feature') ?? ''));
		if (fromAnotherSite(req.headers, port, o.allowHost)) {
			say(403, { ok: false, why: 'the request came from another site' });
		} else if (action === 'stop') {
			if (id === null) {
				say(400, { ok: false, why: 'not a Feature id' });
				return;
			}
			// the Home repo and each repo the person's runs build in, whichever run holds the Slot
			const roots = [o.root, ...(o.repos?.() ?? []).map((r) => r.root)];
			void stopBuild(roots, id, {
				...(o.alive === undefined ? {} : { alive: o.alive }),
				...(o.stopWaitMs === undefined ? {} : { waitMs: o.stopWaitMs })
			}).then(
				({ status, body }) => say(status, body),
				(fault: unknown) => say(500, { ok: false, why: why(fault) })
			);
		} else if (o.signals === undefined) {
			say(404, { ok: false, why: 'this page writes nothing to the Tracker' });
		} else if (id === null) {
			say(400, { ok: false, why: 'not a Feature id' });
		} else if (!offeredNow(action, id)) {
			// the row the press was made on is out of date, or the press was made by hand
			say(409, { ok: false, why: NOT_OFFERED });
		} else {
			void o
				.signals()
				.then((writer) => performAction(writer, action, id))
				.then(
					() => {
						// the run that builds in the row's repo looks for work now, not on its next poll; a wake that fails is no fault, as the run finds the Go then
						if (action === 'giveGo') {
							for (const root of wakeRoots(
								[o.root, ...(o.repos?.() ?? []).map((r) => r.root)],
								id
							)) {
								try {
									requestWake(root);
								} catch {
									// the Go is on the Feature all the same
								}
							}
						}
						// the Queue and Waiting on you now show the Signal, rather than a minute from now
						tracker?.refresh();
						say(200, { ok: true });
					},
					(fault: unknown) => say(502, { ok: false, why: why(fault) })
				);
		}
	};

	const server = createServer((req, res) => {
		const { port } = server.address() as AddressInfo;
		const action = req.method === 'POST' ? actionOf(pathOf(req.url)) : null;
		if (!hostOk(req.headers.host, port, o.allowHost)) {
			res.writeHead(403).end();
		} else if (action !== null) {
			answerAction(req, res, action, port);
		} else if (req.method !== 'GET' && req.method !== 'HEAD') {
			res.writeHead(405, { allow: 'GET, HEAD' }).end();
		} else if (pathOf(req.url) === MANIFEST_PATH) {
			res.writeHead(200, {
				'content-type': 'application/manifest+json',
				'cache-control': 'no-cache',
				'x-content-type-options': 'nosniff'
			});
			res.end(req.method === 'HEAD' ? undefined : appManifest());
		} else if (icon(pathOf(req.url)) !== null) {
			res.writeHead(200, {
				'content-type': 'image/png',
				'cache-control': 'no-cache',
				'x-content-type-options': 'nosniff'
			});
			res.end(req.method === 'HEAD' ? undefined : icon(pathOf(req.url)));
		} else if (req.url === '/events') {
			listen(res, '/', panelsNow);
		} else if (o.feature !== undefined && pathOf(req.url) === FEATURE_PATH) {
			// read from the Tracker as the panel opens; the read gives no Signal and writes nothing
			const links = linksFor(o.root, origin);
			const answered = featureAnswer(searchOf(req.url), o.feature, links, (id) =>
				logbookSection(readLogbook(o.root, id), links, liveBuild(factoryNow(), id) !== null)
			);
			void answered.then(({ status, body }) => {
				res.writeHead(status, {
					'content-type': 'text/html; charset=utf-8',
					'cache-control': 'no-store',
					'x-content-type-options': 'nosniff',
					// opened as a page of its own, the panel's markup may run and load nothing
					'content-security-policy': "default-src 'none'"
				});
				res.end(req.method === 'HEAD' ? undefined : body);
			});
		} else if (req.url === '/') {
			html(res, 200, true);
			res.end(req.method === 'HEAD' ? undefined : PAGE(panelsNow(), linksFor(o.root, origin)));
		} else if (pathOf(req.url) === WORKFLOWS_PATH) {
			html(res, 200, false);
			// the page reads each Step's prompt file, which takes a turn
			void workflowsPage(o.root, linksFor(o.root, origin)).then(
				(page) => res.end(req.method === 'HEAD' ? undefined : page),
				() => res.destroy()
			);
		} else if (pathOf(req.url).startsWith(`${WORKFLOWS_PATH}/`)) {
			// one segment, decoded, which names a map by its anchor
			let anchor: string | null;
			try {
				anchor = decodeURIComponent(pathOf(req.url).slice(WORKFLOWS_PATH.length + 1));
			} catch {
				anchor = null;
			}
			if (anchor === null || anchor === '' || anchor.includes('/')) {
				res.writeHead(404).end();
				return;
			}
			void workflowPage(o.root, anchor, linksFor(o.root, origin)).then(
				({ status, page }) => {
					html(res, status, false);
					res.end(req.method === 'HEAD' ? undefined : page);
				},
				() => res.destroy()
			);
		} else if (req.url?.startsWith('/features/')) {
			// `<id>` or `<id>/events`; the id is decoded, and reaches a file only through logbookPath, which encodes it again
			const path = req.url.slice('/features/'.length).split(/[?#]/)[0] ?? '';
			const [raw = '', events, ...more] = path.split('/');
			const id = featureId(raw);
			// `?repo=<name>`: the Logbook of a Build in another repo the run builds in, read from that repo's recorded root
			const repo = searchOf(req.url).get('repo');
			const at = repo === null ? null : otherRoot(repo);
			if (more.length > 0 || (events !== undefined && events !== 'events')) {
				res.writeHead(404).end();
			} else if (id === null) {
				res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
				res.end('Not a Feature id\n');
			} else if (repo !== null && at === null) {
				res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
				res.end('No such repo in this run\n');
			} else if (repo !== null && at !== null) {
				if (events !== undefined) {
					listen(res, `/features/${id}?repo=${repo}`, () => otherLogbookNow(id, at));
				} else {
					html(res, 200, true);
					const page = logbookPage(
						readLogbook(at, id),
						factoryAt(at),
						linksOf(at),
						undefined,
						tracker?.lists(),
						repo
					);
					res.end(req.method === 'HEAD' ? undefined : page);
				}
			} else if (events !== undefined) {
				listen(res, `/features/${id}`, () => logbookNow(id));
			} else {
				html(res, 200, true);
				const links = linksFor(o.root, origin);
				const page = logbookPage(
					readLogbook(o.root, id),
					factoryNow(),
					links,
					undefined,
					tracker?.lists()
				);
				res.end(req.method === 'HEAD' ? undefined : page);
			}
		} else if (req.url?.startsWith('/sessions/')) {
			// `<id>` or `<id>/events`; the id is taken as it is, never decoded: only letters, digits, `-` and `_` name a Transcript
			const path = req.url.slice('/sessions/'.length).split(/[?#]/)[0] ?? '';
			const [id = '', events, ...more] = path.split('/');
			if (!isSessionId(id)) {
				res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
				res.end('Not a Session id\n');
				return;
			}
			if (more.length > 0 || (events !== undefined && events !== 'events')) {
				res.writeHead(404).end();
				return;
			}
			// a Session of the Home repo, else of another repo the run builds in, whose Logbook links to it; a Session id is the run's own and names one Session wherever it ran
			let at = o.root;
			let followed = followSession(o.root, id, null, pidIsAlive);
			for (const r of followed === null ? (o.repos?.() ?? []) : []) {
				if (r.root === o.root) continue;
				followed = followSession(r.root, id, null, pidIsAlive);
				if (followed === null) continue;
				at = r.root;
				break;
			}
			if (events !== undefined) {
				if (followed === null) res.writeHead(404).end();
				else streamSession(res, id, at);
				return;
			}
			const links = linksAt(at);
			const live = followed?.state === 'going';
			// `?with=<other>` puts another try of the same Ticket beside it; the address is taken as it is, never decoded further
			const query = req.url.includes('?')
				? req.url.slice(req.url.indexOf('?') + 1).split('#')[0]
				: '';
			const asked = new URLSearchParams(query).getAll('with');
			let compared: CompareSide | null = null;
			if (followed !== null && asked.length > 0) {
				const ok = compareWith(readEntries(ledgerPath(at)), followed.session, asked);
				if (!ok.ok) {
					res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
					res.end(`${ok.message}\n`);
					return;
				}
				const other = followSession(at, ok.other, null, pidIsAlive);
				if (other === null) {
					html(res, 404, false);
					res.end(req.method === 'HEAD' ? undefined : noSessionPage(ok.other, links));
					return;
				}
				compared = {
					session: other.session,
					live: other.state === 'going',
					where: whereOf(at, other)
				};
			}
			let page: string;
			// a page that offers the Fleet's actions posts them, which its content security policy allows as a live page's events are
			let posts = false;
			if (followed === null) page = noSessionPage(id, links);
			else {
				const where = whereOf(at, followed);
				const actions = compared === null ? sessionActions(at, where) : undefined;
				posts = actions !== undefined;
				page =
					compared === null
						? sessionPage(followed.session, links, {
								live,
								copy: copyCommandForSession(at, followed.session),
								passages: passagesOptions(at),
								where,
								book: bookOf(at, where),
								tries: triesOf(readEntries(ledgerPath(at)), followed.session),
								...(actions === undefined ? {} : { actions })
							})
						: comparePage(
								[{ session: followed.session, live, where }, compared],
								links,
								passagesOptions(at)
							);
			}
			html(res, followed === null ? 404 : 200, (live || posts) && compared === null);
			res.end(req.method === 'HEAD' ? undefined : page);
		} else {
			res.writeHead(404).end();
		}
	});

	// The file change brings the event; the slow look also catches what no file says, a run whose process died. The watch is the one `watchRun` uses.
	const watcher = watchFactory(o.root, refresh);

	return new Promise((done, fail) => {
		// a port that is taken leaves nothing running behind it
		server.once('error', (fault) => {
			tracker?.stop();
			pulls?.stop();
			onCodeHost?.stop();
			stopOthers();
			sweeps?.stop();
			watcher.close();
			fail(fault);
		});
		server.listen(o.port, HOST, () => {
			const { address, port } = server.address() as AddressInfo;
			done({
				address,
				port,
				trackerRead: () => tracker?.reading() ?? Promise.resolve(),
				close: () =>
					new Promise<void>((ended) => {
						tracker?.stop();
						pulls?.stop();
						onCodeHost?.stop();
						stopOthers();
						sweeps?.stop();
						watcher.close();
						server.closeAllConnections();
						server.close(() => ended());
					})
			});
		});
	});
}
