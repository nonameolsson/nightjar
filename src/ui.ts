// `nightjar ui`: a read-only page about the repo, drawn from .factory/ and a read of the Tracker, pushed to the browser as server-sent events.
import { watch as fsWatch, type FSWatcher } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { execFileSync } from 'node:child_process';
import { basename, join } from 'node:path';
import { lastRepo, ledgerPath } from './ledger.js';
import {
	isSessionId,
	listLogbooks,
	readLogbook,
	readSession,
	sessionSummary,
	type LoggedSession,
	type LogbookListing,
	type LogbookView,
	type SessionView
} from './logbook-reader.js';
import type { LogbookEntry } from './logbook.js';
import { decisionText } from './logbook-text.js';
import { NEEDS_A_PERSON, NEEDS_INFO } from './plan.js';
import { BANNER } from './ui-banner.js';
import { escapeHtml as escape } from './markdown.js';
import { EXTERNAL, idHtml, linksFor, NO_LINKS, type Links } from './ui-links.js';
import { NO_WEEK } from './last-week.js';
import { readFactory, type BuildView, type Completed, type FactoryView } from './status-reader.js';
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
import { featureStart } from './status.js';
import type { Measures } from './measures.js';
import { measuresView, NO_CODE_HOST, watchMeasures, type MeasuresView } from './ui-measures.js';
import {
	pullFacts,
	pullsView,
	watchPulls,
	NO_PULLS_HOST,
	type CodeHostReader,
	type OpenFact,
	type PullsView
} from './ui-pulls.js';
import type { ItemId, Shelf, ShelfFeature } from './tracker.js';
import { FEATURE_DIALOG, FEATURE_PATH, FEATURE_SCRIPT, featureAnswer } from './ui-feature.js';
import { PAPER_STYLE, THEME_SCRIPT, THEME_SWITCH, themeStyles } from './ui-theme.js';
import {
	watchTracker,
	type FeatureDetail,
	type TrackerLists,
	type Upcoming
} from './ui-tracker.js';
import {
	buildViews,
	countdown,
	dollars,
	elapsed,
	idText,
	pauseOf,
	KIND_TEXT,
	pollAfter,
	running,
	retryText,
	runState,
	stepText,
	tokensText,
	two
} from './view-text.js';
import { STAGE_TEXT, type BuildCost } from './build-cost.js';
import { STATE_TEXT, type BuildStage } from './build-stages.js';
import {
	historyOf,
	NO_HISTORY,
	STANDINGS,
	standingOf,
	type History,
	type Mark,
	type Standing,
	type StandingAnswer
} from './standing.js';
import { STATE_WORDS, untilText } from './status-note.js';

export const UI_PORT = 4545;
const HOST = '127.0.0.1';

export interface Ui {
	readonly address: string;
	readonly port: number;
	readonly close: () => Promise<void>;
}

export interface UiOptions {
	// the repo root, whose .factory/ the page reads
	readonly root: string;
	readonly port: number;
	readonly now?: () => Date;
	// whether a pid is alive; the machine's own answer unless a spec passes one
	readonly alive?: (pid: number) => boolean;
	// reads the Queue and Waiting on you from the Tracker; left out, the page knows them only from a run's status.json
	readonly tracker?: () => Promise<Upcoming>;
	// reads one Feature for its detail panel, when the panel opens; left out, no Feature opens one
	readonly feature?: (id: ItemId) => Promise<FeatureDetail>;
	// the Code host, read-only (docs/adr/0014): its open pull requests once a minute with the Tracker, for Pull request, and whether one that left that list merged, for Merged; and the Measures' pull states, at most once an hour. Left out, or without `openPulls` or `pullState`, the page knows a pull request only from a Logbook, and the Measures show no Autonomy
	readonly codeHost?: () => Promise<CodeHostReader | undefined>;
	// calls `read` every `ms` and gives back how to stop; setInterval unless a spec passes its own
	readonly every?: (ms: number, read: () => void) => () => void;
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
			// whether a Feature listed opens its detail panel, read from the Tracker
			readonly opens: boolean;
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
			opens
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
			opens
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
	const poll =
		after !== null
			? ` <span>next poll after ${escape(after)}</span>`
			: doing?.kind === 'idle' && running(view)
				? ` <span>next poll <time data-until="${escape(doing.nextPollAt)}"></time></span>`
				: pause !== null && running(view)
					? ` <span>${escape(pause.why)}${pause.until === null ? '' : ` until <time datetime="${escape(pause.until)}">${clock(pause.until)}</time>`}</span>`
					: '';
	return `<header><h1>${escape(repo)}</h1> <span class="state">${runState(view)}</span>${poll}${trackerRead(tracker)}${pullsRead(code)}</header>`;
}

// The Features that stand in Waiting on you, and the Tickets of a building Feature that wait on the person; '-' while neither the list nor a failure is known
function waitingCount(all: Features): number | undefined {
	const tickets = all.building.reduce((n, b) => n + b.waitingTickets.length, 0);
	return all.waitingRead || all.waiting.length > 0 ? all.waiting.length + tickets : undefined;
}

function cards(view: FactoryView, all: Features): string {
	const status = view.status;
	const spent =
		status === null
			? 'no spend recorded'
			: `${dollars(status.spentTodayUsd)} of ${dollars(status.dailyUsd)}`;
	const waiting = waitingCount(all);
	return `<section id="cards"><div class="stat"><span>spent today</span> ${spent}</div><div class="stat"><span>built today</span> <b>${String(view.builtToday)}</b></div><div class="stat"><span>waiting on you</span> <b>${waiting === undefined ? '-' : String(waiting)}</b></div></section>`;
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
		'<section id="week"><h2>Last seven days</h2><ul class="week">' +
		count(w.completed, 'completed', 'completed', 'every completed Feature') +
		count(w.failed, 'failed', 'failed', 'every failed Feature') +
		count(w.handed, 'waiting', 'handed to a person', 'the Features that need a person now') +
		`<li><b>${dollars(w.spentUsd)}</b> spent</li></ul>` +
		'<p class="meta">Features are counted from their Logbooks, the dollars from the ledger, by local day. A count opens the Table filtered by its outcome, which shows every Feature the Table holds with that outcome, of any day; Needs a person shows those that wait on a person now.</p></section>'
	);
}

// One Standing on the Overview: its word and its count, the same as its Mat's
const overviewSection = (s: Standing, count: number | null, body: string, more = '') =>
	`<section id="${s}"><h2>${STANDING_WORDS[s]}${count === null ? '' : ` <small>${String(count)}</small>`}${more}</h2>${body}</section>`;

const overviewItem = (card: FeatureCard, links: Links, rest = '') =>
	`<li>${card.id === '' ? '' : idHtml(card.id, links)} ${cardTitle(card)}${rest}</li>`;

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

// Where a build stands, in words: `Ticket 2 of 3, step, round 1 of 2`.
function stepLine(doing: Building): string {
	const tickets = doing.tickets ?? [];
	const at = tickets.findIndex((t) => t.id === doing.ticket);
	const where = at < 0 ? '' : `Ticket ${String(at + 1)} of ${String(tickets.length)}, `;
	const round =
		doing.round === null || doing.rounds === null
			? ''
			: `, round ${String(doing.round)} of ${String(doing.rounds)}`;
	const again = doing.retry === undefined ? '' : `, ${retryText(doing.retry)}`;
	return `${where}${stepText(doing.step)}${round}${again}`;
}

// A paused run lets the Sessions it has finish; their panels say so.
const finishingText = (paused: boolean) => (paused ? 'Finishing: ' : '');

// One `<li>` per Ticket, in order, with its state and why.
function ticketItems(tickets: readonly TicketProgress[], links: Links): string {
	return tickets
		.map(
			(t) =>
				`<li class="${t.state}">${idHtml(t.id, links)} ${escape(t.title)} <small>${t.state === 'waiting' ? 'needs a person' : t.state}${t.why === undefined ? '' : `: ${escape(t.why)}`}</small></li>`
		)
		.join('');
}

function current(view: FactoryView, links: Links): string {
	const builds = running(view) ? buildViews(view) : [];
	const paused = pauseOf(view) !== null;
	// one block per busy Slot, oldest first, each with its own Session tail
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

// Each Feature that waits, with why, and each of its Tickets that waits, with why Nightjar handed it back
function overviewWaiting(all: Features, lists: Lists, links: Links): string {
	const ticket = (t: WaitingTicket) =>
		`<li>${idHtml(t.id, links)} ${escape(t.title)}: ${escape(t.why)}${andWhy(t.handBack)}</li>`;
	const item = (c: WaitingCard) =>
		overviewItem(c, links, `: ${escape(c.why)}${andWhy(c.handBack)}${notesText(c)}`) +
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
	if (unknownPull(c)) return PULL_UNKNOWN;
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

// a javascript: link in a pull request url would run on click
const safeUrl = (url: string) => /^https?:\/\//.test(url);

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
	// its title opens the Feature detail panel: a Feature on Waiting on you, the Queue or the Shelf, when the page reads the Tracker
	readonly opens?: true;
	// the Feature's finished runs, on a card whose Standing is not the one a run left it in
	readonly earlier?: Earlier;
	// its open pull request, whose branch holds Tickets the Tracker still shows open
	readonly pull?: FeaturePull;
	// how each stage of its own build went: the one in flight, or the run its card shows
	readonly stages?: readonly BuildStage[];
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
	// the build's own Session tail and cost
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
}
type PullOf = NonNullable<StandingAnswer['pull']>;
// What a Pull request card says of its state, while the page knows a pull request only from a Logbook
const PULL_UNKNOWN = 'state unknown: this Code host does not list pull requests';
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

// The Mats stacked, what needs the person first
const BOARD_ORDER: Standing[] = ['waiting', 'building', 'pull', 'queue', 'shelf', 'merged'];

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

const progressText = (p: Progress | null) =>
	p === null ? '?' : `${String(p.built)} of ${String(p.total)} ${p.counts}`;

// counted from status.json's recent events only, so older runs are not in it
const runsText = (runs: number) =>
	runs === 1 ? '1 recent run' : `latest of ${String(runs)} recent runs`;

// A Ticket as an egg: built, being built, needs a person, or still waiting its turn
type Egg = 'built' | 'building' | 'need' | 'waiting';
const EGGS_SHOWN = 16;

const EGG_OF: Record<TicketProgress['state'], Egg> = {
	built: 'built',
	building: 'building',
	waiting: 'need'
};

// `k of N` and what it counts under a row of eggs, one per Ticket; "?" and no eggs without a count
function progressHtml(p: Progress | null, tickets?: readonly TicketProgress[]): string {
	if (p === null) return '<p class="meta progress">count unknown</p>';
	const slots: Egg[] =
		tickets !== undefined && tickets.length > 0
			? tickets.map((t) => EGG_OF[t.state])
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
function segmentText(s: BuildStage): string {
	const spent = s.sessions === 0 ? 'no Session' : `${sessionsText(s.sessions)}, ${dollars(s.usd)}`;
	return `${STAGE_TEXT[s.stage]}: ${STATE_TEXT[s.state]}, ${spent}`;
}

// The Steps bar: one segment per stage of the Feature's latest build, its own or, on a card that is active again, its last run's.
// Nothing for a Feature with no build to show, or one whose build has no Session yet and nothing running.
function stepsBar(card: FeatureCard): string {
	const stages = card.stages ?? card.earlier?.done.stages;
	if (stages?.some((s) => s.sessions > 0 || s.state === 'running') !== true) return '';
	const of = card.stages === undefined ? 'its last run' : 'this build';
	const segments = stages
		.map((s) => {
			const text = escape(segmentText(s));
			return `<li class="seg ${s.state}" title="${text}"><span class="sr">${text}</span></li>`;
		})
		.join('');
	return `<ol class="stepsbar" aria-label="Steps bar of ${of}">${segments}</ol>`;
}

const STEPS_LEGEND = `<p class="legend stepslegend"><span>Steps bar, one segment per stage:</span>${(
	['passed', 'retried', 'failed', 'running', 'notReached', 'notNeeded'] as const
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

// The one list of Features, built from what the reader and the Tracker give.
function features(view: FactoryView, lists: Lists, code?: PullsView): Features {
	const on = running(view);
	const finishing = pauseOf(view) !== null;
	let building = (on ? buildViews(view) : []).map(
		({ build: doing, tail, costUsd, cost, stages }) => {
			const tickets = doing.tickets ?? [];
			const card: BuildingCard = {
				state: 'building',
				id: doing.feature,
				...(doing.title === undefined ? {} : { title: doing.title }),
				waitingTickets: tickets
					.filter((t) => t.state === 'waiting')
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
	const opens = lists.known && lists.opens ? { opens: true as const } : {};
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
			waiting.push({
				state: 'waiting',
				id: i.id,
				title: i.title,
				why: i.why,
				...(handBack === undefined ? {} : { handBack }),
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
	const shelfIds = new Set(shelfCards?.map((c) => c.id));
	// the Tracker's lists hold every open Feature of the person's, so one on none of them is closed or someone else's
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
	const answers = new Map<string, StandingAnswer>();
	const ids = new Set([
		...held.keys(),
		...signals.keys(),
		...shelfIds,
		...histories.keys(),
		...facts.keys()
	]);
	for (const id of ids) {
		const answer = standingOf({
			held: held.get(id) ?? null,
			signal: signals.get(id) ?? null,
			listed: signals.has(id) || shelfIds.has(id) ? true : whole ? false : undefined,
			history: histories.get(id) ?? NO_HISTORY,
			pause,
			pull: facts.get(id),
			...(code === undefined ? {} : { now: code.now.toISOString() })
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
	// a card the rule moved off the Shelf keeps its title, and opens as a Shelf card does
	const own = (id: string) => {
		const title = shelfCards?.find((c) => c.id === id)?.title ?? titles.get(id);
		return { ...(title === undefined ? {} : { title }), ...(shelfIds.has(id) ? opens : {}) };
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
	// a watching run answers a request for changes by itself; without one, the person gives the Go
	const answering = on && view.status?.watching === true;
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
			failed.push(failedCard(id, answer));
		}
		if (answer.standing === 'pull' && answer.pull !== undefined) {
			pulls.push(pullCard(id, answer, answer.pull));
		}
		if (answer.standing === 'merged' && answer.pull !== undefined) {
			merges.push({
				state: 'merged',
				id,
				...own(id),
				url: answer.pull.url,
				at: answer.pull.at,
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
	const lastAt = (c: FeatureCard) => Date.parse(histories.get(c.id)?.last?.at ?? '') || 0;
	const newest = (a: FeatureCard, b: FeatureCard) =>
		lastAt(b) - lastAt(a) || runs.indexOf(b.id) - runs.indexOf(a.id);
	const shelf = shelfCards?.filter(standsIn('shelf'));
	// the Tracker counts its Shelf, which held those the rule moved off it, and lists at most SHELF_MAX of it
	const total = shelved?.total ?? 0;
	const moved = (shelfCards?.length ?? 0) - (shelf?.length ?? 0);
	return {
		queue: queue?.filter(standsIn('queue')).map(placed),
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
		shelfCannotList: shelved === null
	};
}

// A Feature's title; one that opens the Feature detail panel is a button, so a mouse and a keyboard both reach it
function titleHtml(id: string, title: string | undefined, opens: boolean): string {
	if (!opens) return title === undefined ? '' : escape(title);
	const text = escape(title ?? idText(id));
	return `<button type="button" class="open" data-feature="${escape(id)}" aria-haspopup="dialog" aria-controls="feature" title="Show ${escape(idText(id))}: its spec and Tickets">${text}</button>`;
}

const cardTitle = (card: FeatureCard) => titleHtml(card.id, card.title, card.opens === true);

const feature = (card: FeatureCard, links: Links) =>
	`<b>${card.id === '' ? '' : idHtml(card.id, links)}</b> ${cardTitle(card)}`;

// A Next step as the Tracker comment numbers it, a Signal's `name` set as code
function nextStepHtml(back: HandBack | undefined): string {
	if (back?.next === undefined || back.next.length === 0) return '';
	const lines = back.next
		.map((l) => `<li>${escape(l).replace(/`([^`]*)`/g, '<code>$1</code>')}</li>`)
		.join('');
	return `<div class="next"><p>Next step</p><ol>${lines}</ol></div>`;
}

const waitingTicketsHtml = (card: FeatureCard, links: Links) =>
	card.waitingTickets.length === 0
		? ''
		: `<ul class="tickets">${card.waitingTickets.map((t) => `<li class="waiting">${idHtml(t.id, links)} ${escape(t.title)} <small>${escape(t.why)}</small>${t.handBack === undefined ? '' : ` <span class="reason">${escape(t.handBack.why)}</span>`}${nextStepHtml(t.handBack)}</li>`).join('')}</ul>`;

// A Feature that waits on a person. Its reason sits beneath the row, under the title, where a long one has the room
// to read on a line or two; its own Next step comes last, as it speaks of the Tickets above
function waitingCard(card: WaitingCard, links: Links): string {
	const back = card.handBack;
	const known = back !== undefined || card.waitingTickets.some((t) => t.handBack !== undefined);
	const why =
		back !== undefined
			? `<p>${escape(back.why)}</p>`
			: known
				? ''
				: '<p class="meta">no reason recorded; see its comments on the Tracker</p>';
	const u = unblock(card, links);
	return nest(
		card.why === LAST_FAILED ? 'waiting failed' : 'waiting',
		card,
		links,
		progressHtml(card.progress),
		whyHtml(card, u) + notesHtml(card) + pullHtml(card) + earlierHtml(card),
		actionLink(u, links) + runClock(card.done),
		helpHtml(card, u, links) + runFold(card.id, card.done),
		why + waitingTicketsHtml(card, links) + nextStepHtml(back)
	);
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
	return `<article class="entry ${cls}"><div class="who">${feature(card, links)}${logbookLink(card.id)}</div><div class="eggcell">${eggs}${stepsBar(card)}</div><div class="now">${now}</div><div class="clock">${meta}</div>${below}${beneath}</article>`;
}

function buildingCard(card: BuildingCard, links: Links): string {
	const { doing } = card;
	const tickets = doing.tickets ?? [];
	return nest(
		'building',
		card,
		links,
		card.progress === null ? '' : progressHtml(card.progress, tickets),
		`<p class="label">${card.finishing ? 'Finishing' : 'Building'}</p><p>${stepLine(doing)}</p>${earlierHtml(card)}`,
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

// A link to a Session's own page; nothing for a build that has no Session yet
// `apart`: it opens in a tab of its own, as from the Feature detail panel, which a click on a link would otherwise leave
function sessionLink(session: string | null, text = 'Open this Session', apart = false): string {
	if (session === null || !isSessionId(session)) return '';
	const tab = apart ? ' target="_blank" rel="noopener"' : '';
	return `<a class="open" href="/sessions/${session}"${tab}>${text}</a>`;
}

// A Feature's Logbook page, its id made safe as one part of the path
const featureHref = (id: string) => escape(`/features/${encodeURIComponent(id)}`);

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
		`<p class="split-head">By stage</p><dl>${stages}</dl>` +
		`<p class="split-head">By model</p>${models === '' ? '' : `<dl>${models}</dl>`}${note}` +
		'</div></details>'
	);
}

const SPLIT_SUMMARY = 'Cost by stage and model';

// A Feature in the Queue: its Ticket count, `k of N` built (closed, or on its open pull request) and its eggs; "?" and no eggs when the count failed; nothing when the Tracker cannot count.
function queuedCard(card: QueuedCard, links: Links): string {
	const counts = card.ticketCounts;
	let count = '';
	if (counts === null) count = '<p class="meta count">? Tickets</p>';
	else if (counts !== undefined)
		count = `<p class="meta count">${String(counts.total)} ${counts.total === 1 ? 'Ticket' : 'Tickets'}</p>${progressHtml(card.progress)}`;
	const est = card.estimateMs === null ? '' : estimateHtml(card.estimateMs);
	return nest(
		'queue',
		card,
		links,
		count,
		`<p class="label">Queued</p>${notesHtml(card)}${pullHtml(card)}${earlierHtml(card)}`,
		est
	);
}

// A Feature whose draft pull request a Logbook shows opened: its link, when it opened, and the run that opened it while the recent events hold it
function pullRequestCard(card: PullCard, links: Links): string {
	const run = card.done;
	const runs = card.runs === undefined ? '' : `<p class="meta runs">${runsText(card.runs)}</p>`;
	const opened = card.since === '' ? '' : ` <small>opened ${stampHtml(card.since)}</small>`;
	const link = `<p>${pullCardLink(card)}${opened}</p>`;
	const bits = pullBits(card.open);
	const said = unknownPull(card)
		? `<p class="meta">${PULL_UNKNOWN}</p>`
		: bits.length === 0
			? ''
			: `<p class="meta facts">${bits.map((b) => b.html).join(' · ')}</p>`;
	const now = `<p class="label">${STANDING_WORDS.pull}</p>${link}${said}`;
	return nest(
		'pull',
		card,
		links,
		run === undefined ? '' : progressHtml(card.progress),
		now + notesHtml(card) + runs,
		runClock(run),
		runFold(card.id, run)
	);
}

// A Feature whose pull request merged: when, and the link
function mergedCard(card: MergedCard, links: Links): string {
	const now = `<p class="label">${STANDING_WORDS.merged}</p><p>${pullLinkHtml(card.url, 'pull request')} <small>merged ${stampHtml(card.at)}</small></p>`;
	return nest('merged', card, links, '', now + notesHtml(card), '');
}

// Whether the page knows a Pull request card's pull request only from a Logbook
const unknownPull = (card: PullCard) => card.answer?.pull?.state !== 'open';

const SHELF_CANNOT = 'Shelf is not available from this Tracker';

// What a Shelf item says of its Tickets: a lone issue is built as itself
const shelfNote = (card: ShelfCard) =>
	card.tickets === 'lone' ? 'Lone issue' : card.tickets === 'none' ? 'no Tickets yet' : '';

// The day a Feature was last updated; nothing when the Tracker gave none
const updatedHtml = (iso: string) =>
	Number.isNaN(Date.parse(iso))
		? ''
		: `updated <time datetime="${escape(iso)}">${new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' })}</time>`;

function shelfCard(card: ShelfCard, links: Links): string {
	const note = shelfNote(card);
	return nest(
		'shelf',
		card,
		links,
		note === '' ? '' : `<p class="meta count">${note}</p>`,
		`<p class="label">On the Shelf</p>${notesHtml(card)}${earlierHtml(card)}`,
		updatedHtml(card.updated)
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
		return `<p class="empty">empty${hint('Features assigned to you that carry no Signal show here.')}</p>`;
	return null;
}

function group(state: Standing, count: number | null, body: string): string {
	const shown = count === null ? '' : `<i class="tally">${String(count)}</i>`;
	return `<section class="mat" data-state="${state}"><div class="tab"><h2>${STANDING_WORDS[state]}</h2>${shown}</div><div class="lines">${body}</div></section>`;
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
	return `<p class="empty">empty${hint(`Assign a Feature to yourself and give it the Go (<code>${escape(links.signals.go)}</code>).${where}`)}</p>`;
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

function actionLink(u: Unblock | null, links: Links): string {
	if (u?.href == null) return '';
	const verb = u.kind === 'info' ? 'Answer' : 'Open';
	return `<a class="act ext" href="${escape(u.href)}" ${EXTERNAL} aria-label="${verb} ${escape(idText(u.target))} on ${onTracker(links)}">${verb}</a>`;
}

// The label of a waiting Feature: a button that opens the steps to unblock it, when the page knows them
function whyHtml(card: WaitingCard, u: Unblock | null): string {
	const egg = '<i class="egg need"></i>';
	if (u === null) return `<p class="label">${egg}${escape(card.why)}</p>`;
	const id = escape(card.id);
	return `<p class="label"><button type="button" class="why" data-help="${id}" aria-expanded="false" aria-controls="help-${id}">${egg}${escape(card.why)}<span>what to do</span></button></p>`;
}

// The steps that put a stopped Feature back in the Queue, in the repo's own Signal names
function helpHtml(card: WaitingCard, u: Unblock | null, links: Links): string {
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
	const lead =
		u.kind === 'info'
			? 'Nightjar could not go on without an answer, so it stopped and asked.'
			: 'Nightjar reached something only a person can do, so it stopped.';
	return `<div class="help" id="help-${escape(card.id)}" hidden><p>${lead}</p><ol>${steps.map((x) => `<li>${x}</li>`).join('')}</ol><p>The next run continues on the same branch and pull request.</p></div>`;
}

const LEGEND =
	'<p class="legend"><span><i class="egg built"></i>built</span><span><i class="egg building"></i>building</span><span><i class="egg need"></i>needs a person</span><span><i class="slot"></i>waiting</span></p>';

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
			? none('nothing is being built')
			: all.building.map((b) => buildingCard(b, links)).join('');
	const cards = all.waiting.map((c) => waitingCard(c, links)).join('');
	let note = '';
	if (!lists.known) note = lists.empty;
	else if (!all.waitingRead) note = none('not read yet');
	else if (all.trackerCannotList) note = none('not available from this Tracker');
	else if (cards === '') note = none('nothing');
	const pulls = all.pull.map((c) => pullRequestCard(c, links)).join('');
	const shelfCards = (all.shelf ?? []).map((c) => shelfCard(c, links)).join('');
	const shelf = shelfEmpty(all, lists) ?? shelfCards + shelfMore(all, lists, links);
	// one panel per build, oldest first, stacked in one column beside the Mats
	const side =
		all.building.length === 0
			? ''
			: `<div class="details">${all.building.map((b) => detail(b, links)).join('')}</div>`;
	const mats: Record<Standing, string> = {
		waiting: group('waiting', waitingTally(all, lists), note + cards),
		building: group('building', on ? all.building.length : null, building),
		pull: group('pull', all.pull.length, pulls === '' ? none('none') : pulls),
		queue: group('queue', known ? (all.queue?.length ?? null) : null, queued),
		shelf: group('shelf', shelfTally(all, lists), shelf),
		merged: group('merged', mergedTally(all), mergedBody(all, links))
	};
	return (
		`<div class="board">${LEGEND}${STEPS_LEGEND}<div class="cols${side === '' ? '' : ' has-detail'}"><div class="left">` +
		'<div class="head" aria-hidden="true"><span>Feature</span><span>Tickets</span><span>State</span><span>Time and cost</span></div>' +
		BOARD_ORDER.map((s) => mats[s]).join('') +
		`</div>${side}</div></div>`
	);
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

// One row per Feature, in Standing then Queue order; the page script sorts and filters them in the browser.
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
	// in the order a Feature moves, as the state filter runs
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
		const why = card.handBack === undefined ? card.why : `${card.why}: ${card.handBack.why}`;
		const said = [why, ...notesOf(card)].join(', ');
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
	const body = rows
		.map(
			(r, i) =>
				`<tr data-state="${r.state}"${r.card.answer?.failed === undefined ? '' : ' data-failed="true"'} data-order="${String(i)}" data-rank="${String(STANDINGS.indexOf(r.state))}" data-id="${escape(r.card.id)}" data-title="${escape(r.card.title ?? '')}" data-time="${r.time === null ? '' : String(r.time)}"${r.state === 'building' ? ` data-since="${escape(featureStart((r.card as BuildingCard).doing))}"` : ''} data-cost="${r.cost === null ? '' : String(r.cost)}" data-outcome="${escape(r.outcome)}" data-progress="${r.progress === null ? '' : String(r.progress.total === 0 ? 0 : r.progress.built / r.progress.total)}">` +
				`<td>${r.card.id === '' ? '' : idHtml(r.card.id, links)}</td><td class="col-title"><div class="cell"><span class="clip" title="${escape(r.card.title ?? '')}">${cardTitle(r.card)}</span>${logbookLink(r.card.id)}</div></td><td class="col-state">${label(r.state)}</td><td class="col-time">${r.timeText}</td><td class="cost">${costCell(r)}</td><td class="col-outcome"><div class="cell"><span class="clip" title="${escape(r.outcome)}">${r.outcomeText}</span>${r.action === undefined || r.action === '' ? '' : ` ${r.action}`}</div></td><td class="progress"><div class="cell">${r.state === 'shelf' || r.state === 'merged' ? '' : progressHtml(r.progress, r.state === 'building' ? (r.card as BuildingCard).doing.tickets : undefined)}${stepsBar(r.card)}</div></td></tr>`
		)
		.join('');
	let note = '';
	if (!lists.known) note = lists.empty;
	else {
		if (all.trackerCannotList)
			note += '<p class="empty">Waiting on you is not available from this Tracker</p>';
		if (all.shelfCannotList) note += `<p class="empty">${SHELF_CANNOT}</p>`;
	}
	return `<div class="table">${STEPS_LEGEND}<div class="filters"><div class="chips">${chips}</div><div class="chips" role="group" aria-label="Outcome"><span class="chips-label">Outcome</span>${outcomes}</div></div><p class="meta" data-shown></p>${note}<div class="scroll" tabindex="0" role="region" aria-label="Feature table"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>${rows.length === 0 ? '<p class="empty">no Features</p>' : ''}${shelfMore(all, lists, links)}</div>`;
}

// The titles the page knows, by Feature: from the build in flight, the Queue, Waiting on you and the recent events.
function titlesOf(view: FactoryView): ReadonlyMap<string, string> {
	const titles = new Map<string, string>();
	const put = (id: string, title: string | undefined) => {
		if (title !== undefined && title !== '') titles.set(id, title);
	};
	for (const done of view.completed) put(done.event.feature, done.event.title);
	for (const item of view.status?.waitingOnYou?.items ?? [])
		if (item.kind === 'feature') put(item.id, item.title);
	for (const q of view.status?.queue ?? []) put(q.id, q.title);
	const doing = view.status?.doing;
	if (doing?.kind === 'building') put(doing.feature, doing.title);
	return titles;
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

const STAMP: Intl.DateTimeFormatOptions = {
	month: 'short',
	day: 'numeric',
	hour: '2-digit',
	minute: '2-digit'
};

// A moment in a Logbook, with its day, as Logbooks reach back past today
const stampHtml = (iso: string) => {
	const when = new Date(iso);
	const text = Number.isNaN(when.getTime()) ? iso : when.toLocaleString([], STAMP);
	return `<time datetime="${escape(iso)}">${escape(text)}</time>`;
};

// Splits what stays in view (the run's state and numbers) from the content that scrolls beneath it.
const MAIN = '<!--main-->';

// The panels, which the page replaces whole each time an event brings new ones.
// `tracker` is what the page read of the Tracker; left out, the page reads no Tracker. `opens`: a Feature on Waiting on you, the Queue or the Shelf opens its detail panel. `measures`: the Measures panel; left out, the page has none.
export function renderPanels(
	root: string,
	view: FactoryView,
	links: Links = NO_LINKS,
	tracker?: TrackerLists,
	opens = false,
	measures?: MeasuresView,
	code?: PullsView
): string {
	const lists = listsOf(view, tracker, opens);
	// one list of Features, each in its one Standing, which every view reads
	const all = features(view, lists, code);
	const overview = [
		week(view),
		current(view, links),
		overviewShelf(all, lists, links),
		overviewQueue(all, lists, links),
		overviewWaiting(all, lists, links),
		overviewPull(all, links),
		overviewMerged(all, links),
		...(measures === undefined ? [] : [measuresPanel(measures)]),
		allLogbooks(listLogbooks(root), titlesOf(view))
	].join('\n');
	return [
		header(lastRepo(ledgerPath(root)) ?? basename(root), view, tracker, code),
		cards(view, all),
		MAIN,
		board(view, all, lists, links),
		table(all, lists, links),
		`<div class="overview">${overview}</div>`
	].join('\n');
}

// Links to the Tracker and the Code host, always at hand in the bar
function elsewhere(links: Links): string {
	const link = (href: string | null, text: string, title: string) =>
		href === null
			? ''
			: `<a class="act ext" href="${escape(href)}" ${EXTERNAL} title="${escape(title)}">${text}</a>`;
	const found =
		link(links.issues, 'Tracker', `Open the Features and Tickets on ${onTracker(links)}`) +
		link(links.pulls, 'Pull requests', 'Open the pull requests on the Code host');
	return found === '' ? '' : `<nav class="elsewhere" aria-label="Open elsewhere">${found}</nav>`;
}

const PAGE = (panels: string, links: Links) => {
	const [top = '', main = ''] = panels.split(MAIN);
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>nightjar</title>
${themeStyles({ paper: PAPER_STYLE, nightjar: `${STYLE}.banner { background-image: url(${BANNER}); }` })}
<script id="theme">${THEME_SCRIPT}</script>
</head>
<body>
<a class="skip" href="#panels">Skip to Features</a>
<p id="live" class="sr" role="status"></p>
<div class="bar"><p class="mark">nightjar</p><nav id="views" aria-label="View"><button type="button" data-view="board">Board</button><button type="button" data-view="table">Table</button><button type="button" data-view="overview">Overview</button></nav>${elsewhere(links)}${THEME_SWITCH}</div>
<div id="top">${top}</div>
<div id="scroll" role="region" aria-label="Features" tabindex="0"><div class="banner" aria-hidden="true"></div><main id="panels" data-view="board" tabindex="-1">${main}</main></div>
${FEATURE_DIALOG}
<script>${SCRIPT}</script>
<script>${PARALLAX}</script>
<script>${FEATURE_SCRIPT}</script>
</body>
</html>
`;
};

// The banner image drifts at 0.6x the scroll speed; it stays still for people who ask for less motion.
const PARALLAX = `
const banner = document.querySelector('.banner');
const region = document.getElementById('scroll');
const still = matchMedia('(prefers-reduced-motion: reduce)');
const drift = () => { banner.style.setProperty('--drift', still.matches ? '0px' : Math.round((region.scrollTop || scrollY) * 0.4) + 'px'); };
region.addEventListener('scroll', drift, { passive: true });
addEventListener('scroll', drift, { passive: true });
drift();
`;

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
const VIEWS = ['board', 'table', 'overview'];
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
// default: state, then Queue order; a header sorts by its column, rows without a value last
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
// the "what to do" panels the person opened, kept across each swap of the panels
const helpOpen = new Set();
function applyHelp() {
	for (const b of document.querySelectorAll('button[data-help]')) {
		if (!b.dataset || !b.dataset.help) continue;
		const open = helpOpen.has(b.dataset.help);
		attr(b, 'aria-expanded', String(open));
		const panel = document.getElementById('help-' + b.dataset.help);
		if (panel) panel.hidden = !open;
	}
}
function copied(button) {
	const was = button.textContent;
	button.textContent = 'copied';
	setTimeout(() => { button.textContent = was; }, 1500);
}
panels.onclick = (e) => {
	const t = e.target && e.target.closest ? e.target : null;
	const sorter = t && t.closest('[data-sort]');
	const chip = t && t.closest('[data-chip]');
	const pick = t && t.closest('[data-pick]');
	const go = t && t.closest('[data-goto]');
	const help = t && t.closest('[data-help]');
	const copy = t && t.closest('[data-copy]');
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
// the choice lives on the panels element and in local storage, so a refresh of its content keeps it
function show(view) {
	panels.dataset.view = view;
	for (const b of document.querySelectorAll('button[data-view]')) {
		b.dataset.on = String(b.dataset.view === view);
		attr(b, 'aria-pressed', b.dataset.on);
	}
}
function showView(view) {
	show(view);
	try { localStorage.setItem('nightjar-view', view); } catch {}
}
let saved = null;
try { saved = localStorage.getItem('nightjar-view'); } catch {}
show(VIEWS.includes(saved) ? saved : 'board');
for (const b of document.querySelectorAll('button[data-view]')) {
	b.onclick = () => showView(b.dataset.view);
}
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
	// a swap drops the focused sort header, chip, help, copy or Feature button, fold or link; put focus back on its twin
	const was = document.activeElement;
	const data = (was && was.dataset) || {};
	const key = ['sort', 'chip', 'pick', 'help', 'copy', 'feature', 'fold'].find((k) => data[k]) || (was && was.tagName === 'A' && was.getAttribute('href') ? 'href' : null);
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
	const [top, main] = JSON.parse(e.data).split(MAIN);
	document.getElementById('top').innerHTML = top;
	panels.innerHTML = main;
	for (const d of document.querySelectorAll('details[data-key]')) if (opened.includes(foldOf(d))) d.open = true;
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
	announce();
	applyHelp();
	tick();
};
applyTable();
announce();
tick();
setInterval(tick, 1000);
`;

const STYLE = `
:root { color-scheme: dark; --void: #04070b; --panel: #0b131b; --line: #1b3a42; --teal: #22e3d2; --teal2: #14a89c; --amber: #ff9a1f; --slate: #8f98e0; --ok: #3fd17f; --ink: #e6f1f2; --ink2: #9db5b8; --muted: #7f979b; --err: #ff5a5f; --socket-dash: #2f5a63; --socket-border: #3f7078; --bar-overlay: rgba(4, 7, 11, 0.94); --panel-overlay: rgba(8, 13, 19, 0.85); --panel-overlay-strong: rgba(8, 13, 19, 0.92); --teal-wash: color-mix(in srgb, var(--teal) 7%, transparent); --shade-soft: rgba(0, 0, 0, 0.3); --shade-mid: rgba(0, 0, 0, 0.35); --shade-deep: rgba(0, 0, 0, 0.45); --mono: ui-monospace, SFMono-Regular, Menlo, monospace; }
* { box-sizing: border-box; }
body { background-color: var(--void); background-size: 32px 32px; background-image: linear-gradient(color-mix(in srgb, var(--teal) 3.5%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--teal) 3.5%, transparent) 1px, transparent 1px); color: var(--ink); font: 15px/1.5 system-ui, -apple-system, 'Segoe UI', sans-serif; margin: 0; display: flex; flex-direction: column; height: 100vh; height: 100dvh; overflow: hidden; --gut: max(32px, calc((100% - 1380px) / 2 + 32px)); }
::selection { background: var(--teal); color: var(--void); }
a { color: var(--teal); text-underline-offset: 3px; }
a:focus-visible, button:focus-visible { outline: 2px solid var(--teal); outline-offset: 2px; }
time, .clock, td, .meta, .label, .tally, .head, .sub, .meters, .steps small, pre { font-variant-numeric: tabular-nums; }
.banner { background: var(--void) center calc(35% + var(--drift, 0px)) / 100% auto no-repeat; overflow: hidden; height: clamp(120px, 20vw, 300px); position: relative; }
.banner::after { background: linear-gradient(180deg, transparent 60%, var(--void)); content: ""; inset: 0; position: absolute; }
.bar { align-items: center; background: var(--void); border-bottom: 1px solid var(--line); display: flex; flex: none; gap: 4px; padding: 10px var(--gut); }
#top { background: var(--bar-overlay); border-bottom: 1px solid var(--line); flex: none; padding: 0 var(--gut); }
#scroll { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-color: var(--teal2) var(--void); }
#scroll:focus-visible { outline: 2px solid var(--teal); outline-offset: -2px; }
.elsewhere { display: flex; flex-wrap: wrap; gap: 8px; margin-left: auto; }
.mark { color: var(--teal); font: 700 0.85rem var(--mono); letter-spacing: 0.2em; margin: 0 22px 0 0; text-transform: uppercase; }
#views { display: flex; gap: 4px; }
#views button { background: none; min-height: 24px; border: 1px solid transparent; color: var(--ink2); cursor: pointer; font: inherit; font-size: 0.85rem; padding: 5px 16px; }
#views button:hover { color: var(--ink); }
#views button[data-on="true"] { background: var(--teal-wash); border-color: var(--teal2); color: var(--teal); }
#themes { border-left: 1px solid var(--line); display: flex; gap: 4px; margin-left: 12px; padding-left: 12px; }
#themes button { background: none; min-height: 24px; border: 1px solid transparent; color: var(--ink2); cursor: pointer; font: 0.75rem var(--mono); padding: 3px 10px; }
#themes button:hover { color: var(--ink); }
#themes button[data-on="true"] { border-color: var(--teal2); color: var(--teal); }
#panels { margin: 0 auto; max-width: 1380px; min-width: 0; padding: 16px 32px 56px; }
h1, h2 { font-size: 1em; margin: 0; }
header { align-items: baseline; display: flex; flex-wrap: wrap; gap: 4px 16px; padding: 12px 0 2px; }
h1 { font: 700 1.6rem var(--mono); }
header span { color: var(--muted); font-family: var(--mono); font-size: 0.85rem; }
header .state { color: var(--teal); font-weight: 600; }
header .stale { color: var(--amber); }
#cards, #measures .stats { color: var(--ink2); display: flex; flex-wrap: wrap; font: 0.85rem var(--mono); gap: 4px 26px; margin: 0; padding: 0 0 10px; }
.stat b { color: var(--ink); }
.empty, small, .meta { color: var(--muted); }
.empty { margin: 10px 0; }
ul, ol { list-style: none; margin: 4px 0; padding: 0; }
pre { background: var(--shade-deep); border: 1px solid var(--line); color: var(--ink2); font: 0.75rem/1.7 var(--mono); margin: 8px 0 0; max-height: 14rem; overflow: auto; padding: 10px 12px; white-space: pre-wrap; }
.overview { font-family: system-ui, sans-serif; }
#panels[data-view="board"] :is(.overview, .table), #panels[data-view="table"] :is(.overview, .board), #panels[data-view="overview"] :is(.board, .table) { display: none; }
.egg { background: radial-gradient(circle at 28% 26%, var(--shade-mid) 0 1.4px, transparent 2.4px), radial-gradient(circle at 66% 58%, var(--shade-soft) 0 1.8px, transparent 2.8px), var(--teal2); border-radius: 50% 50% 50% 50% / 62% 62% 38% 38%; box-shadow: inset -3px -3px 0 var(--shade-soft); display: inline-block; flex: none; height: 1.2rem; position: relative; width: 0.95rem; }
.egg.building { background: var(--teal); outline: 2px solid var(--teal); outline-offset: 3px; animation: incubate 2.4s ease-in-out infinite; }
.egg.need { background: var(--amber); box-shadow: inset -3px -3px 0 var(--shade-soft); margin: 0 0.65rem; }
.egg.need::before, .egg.need::after { background: var(--amber); content: ""; height: 3px; position: absolute; top: 0.45rem; width: 0.5rem; }
.egg.need::before { left: -0.65rem; transform: rotate(-20deg); }
.egg.need::after { right: -0.65rem; transform: rotate(20deg); }
.egg.waiting { background: none; border: 2px dashed var(--socket-dash); box-shadow: none; }
@keyframes incubate { 50% { outline-color: color-mix(in srgb, var(--teal) 25%, transparent); } }
.slot { align-items: center; background: var(--shade-mid); border: 1px solid var(--socket-border); border-radius: 50%; display: inline-grid; height: 1.75rem; place-items: center; width: 1.75rem; }
.slot > .egg.waiting { display: none; }
.eggs { align-items: center; display: flex; flex-wrap: wrap; gap: 7px; }
.eggs small { align-self: center; }
.legend { color: var(--muted); display: flex; flex-wrap: wrap; font: 0.85rem var(--mono); gap: 6px 22px; margin: 0 0 14px; }
.legend span { align-items: center; display: inline-flex; gap: 8px; }
.legend .egg { height: 1rem; width: 0.85rem; }
.legend .egg.need { margin: 0 0.5rem; }
.legend .egg.need::before, .legend .egg.need::after { top: 0.35rem; width: 0.4rem; }
.legend .egg.need::before { left: -0.5rem; }
.legend .egg.need::after { right: -0.5rem; }
.cols { display: block; }
.cols.has-detail { align-items: start; display: grid; gap: 20px; grid-template-columns: minmax(0, 1fr) 340px; }
.left { container: board / inline-size; min-width: 0; }
.head { background: var(--void); border-bottom: 1px solid var(--line); position: sticky; top: 0; z-index: 2; color: var(--muted); display: none; font-size: 0.75rem; gap: 6px 20px; grid-template-columns: minmax(0, 1.1fr) 12rem minmax(0, 1fr) 7.5rem; letter-spacing: 0.18em; margin: 0 0 14px 88px; padding: 6px 18px; text-transform: uppercase; }
.head span:last-child { text-align: right; white-space: nowrap; }
.mat { --h: var(--teal); background: linear-gradient(90deg, color-mix(in srgb, var(--h) 12%, transparent), transparent 45%), var(--panel-overlay); border: 1px solid var(--line); display: grid; grid-template-columns: 88px minmax(0, 1fr); margin-bottom: 16px; position: relative; }
.mat::before, .mat::after { border: 2px solid var(--h); content: ""; height: 16px; pointer-events: none; position: absolute; right: -1px; width: 16px; }
.mat::before { border-bottom: 0; border-left: 0; top: -1px; }
.mat::after { border-left: 0; border-top: 0; bottom: -1px; }
.mat[data-state="waiting"] { --h: var(--amber); }
.mat[data-state="queue"] { --h: var(--slate); }
.mat[data-state="shelf"] { --h: var(--muted); }
.mat[data-state="pull"] { --h: var(--ok); }
.mat[data-state="merged"] { --h: var(--ink2); }
.tab { align-items: center; border-right: 2px solid var(--h); color: var(--h); display: flex; flex-direction: column; gap: 10px; justify-content: space-between; padding: 14px 6px; }
.tab h2 { font: 600 0.75rem var(--mono); letter-spacing: 0.14em; text-transform: uppercase; transform: rotate(180deg); writing-mode: vertical-rl; }
.tally { align-items: center; background: var(--h); clip-path: polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%); color: var(--void); display: grid; font: 700 1rem var(--mono); font-style: normal; height: 2.3rem; justify-content: center; width: 2.3rem; }
.lines { padding: 4px 18px; }
.entry { --title-in: calc(2.8rem + 10px); align-items: first baseline; border-top: 1px dashed var(--line); display: grid; gap: 8px 20px; grid-template-areas: "who clock" "eggs eggs" "now now"; grid-template-columns: minmax(0, 1fr) auto; overflow-wrap: anywhere; padding: 14px 0; }
.lines > .entry:first-child { border-top: 0; }
.lines > .empty { padding: 10px 0; }
.more { border-top: 1px dashed var(--line); font: 0.85rem var(--mono); margin: 0; padding: 12px 0 8px; }
.table .more { border: 0; padding: 12px 12px 0; }
.entry p { margin: 0; }
.who { grid-area: who; }
.eggcell { grid-area: eggs; }
.now { grid-area: now; }
.clock { grid-area: clock; }
.entry:has(> .under) { grid-template-areas: "who clock" "eggs eggs" "now now" "under under"; }
@container board (min-width: 724px) {
	.entry { grid-template-areas: "who now clock" "eggs now clock"; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 7.5rem; }
	.entry:has(> .under) { grid-template-areas: "who now clock" "eggs now clock" "under under under"; }
}
@container board (min-width: 1040px) {
	.entry { grid-template-areas: "who eggs now clock"; grid-template-columns: minmax(0, 1.1fr) 12rem minmax(0, 1fr) 7.5rem; }
	.entry:has(> .under) { grid-template-areas: "who eggs now clock" "under eggs now clock"; }
	.head { display: grid; }
}
.who { font-size: 1.05rem; font-weight: 600; padding-left: var(--title-in); text-indent: calc(-1 * var(--title-in)); }
.who > * { text-indent: 0; }
.who b { color: var(--ink2); display: inline-block; font: 500 0.85rem var(--mono); margin-right: 10px; min-width: 2.8rem; }
.eggcell .meta { font: 0.75rem var(--mono); margin-top: 6px; }
.now .label { align-items: center; color: var(--ink2); display: flex; font: 700 0.75rem var(--mono); letter-spacing: 0.08em; text-transform: uppercase; }
.now .label .egg { height: 1rem; margin: 0 0.85rem 0 0.6rem; width: 0.85rem; }
.now .label .egg.need::before, .now .label .egg.need::after { top: 0.35rem; width: 0.4rem; }
.now .label .egg.need::before { left: -0.5rem; }
.now .label .egg.need::after { right: -0.5rem; }
.now p:not(.label) { color: var(--ink2); font-size: 0.85rem; }
.clock { color: var(--muted); font: 0.85rem var(--mono); text-align: right; }
.under { grid-area: under; padding-left: var(--title-in); }
.under > p { color: var(--ink2); font-size: 0.85rem; margin-top: 6px; }
.next { color: var(--ink2); font: 0.85rem/1.5 system-ui, -apple-system, 'Segoe UI', sans-serif; margin: 2px 0 0; }
.next p { color: var(--muted); margin: 6px 0 2px; }
.next ol { list-style: decimal; margin: 0; padding-left: 1.6em; }
.next li { padding: 1px 0; }
.next code { color: var(--ink); font: 0.85rem var(--mono); }
.tickets .reason { color: var(--ink2); font: 0.85rem system-ui, -apple-system, 'Segoe UI', sans-serif; }
.tickets .next { margin-left: 4px; }
.entry.waiting .now .label { color: var(--amber); }
.entry.building .now .label { color: var(--teal); }
.entry.pull .now .label { color: var(--ok); }
.entry.failed .now .label { color: var(--err); }
.entry.merged .now .label { color: var(--ink2); }
.prk { border: 2px solid var(--ink2); display: inline-block; height: 0.7rem; margin-right: 0.4rem; width: 0.7rem; }
.prk.draft { background: none; border-radius: 50%; border-style: dashed; }
.prk.published { background: var(--ok); border-color: var(--ok); border-radius: 2px; }
.chk.green { color: var(--ok); }
.chk.red, .cf { color: var(--err); }
.chk.running { color: var(--teal); }
.facts .ask { color: var(--amber); }
.tickets li { font: 0.85rem var(--mono); padding: 2px 0 2px 4px; }
.tickets li.waiting { color: var(--amber); }
.details { display: grid; gap: 16px; position: sticky; top: 16px; }
.detail { background: linear-gradient(180deg, var(--teal-wash), transparent 40%), var(--panel-overlay-strong); border: 1px solid var(--teal2); font-family: var(--mono); padding: 18px; position: relative; }
.detail::before, .detail::after { border: 2px solid var(--teal); content: ""; height: 16px; pointer-events: none; position: absolute; width: 16px; }
.detail::before { border-bottom: 0; border-right: 0; left: -1px; top: -1px; }
.detail::after { border-left: 0; border-top: 0; bottom: -1px; right: -1px; }
.dk { align-items: center; color: var(--teal); display: flex; font-size: 0.75rem; gap: 8px; letter-spacing: 0.18em; margin: 0; text-transform: uppercase; }
.dk i { animation: blip 2s ease-out infinite; background: var(--teal); border-radius: 50%; height: 8px; width: 8px; }
@keyframes blip { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--teal) 60%, transparent); } 100% { box-shadow: 0 0 0 9px transparent; } }
.detail h3 { font: 700 1.2rem system-ui, sans-serif; margin: 8px 0 2px; overflow-wrap: anywhere; }
.detail h3 b { color: var(--ink2); font: 500 0.85rem var(--mono); margin-right: 8px; }
.sub { color: var(--muted); font-size: 0.75rem; margin: 0; }
.steps { margin: 16px 0; position: relative; }
.steps::before { background: var(--line); bottom: 8px; content: ""; left: 8px; position: absolute; top: 8px; width: 1px; }
.steps li { color: var(--ink2); font-size: 0.85rem; padding: 4px 0 4px 30px; position: relative; }
.steps li::before { background: var(--void); border: 1.5px solid var(--muted); clip-path: polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%); content: ""; height: 13px; left: 2px; position: absolute; top: 8px; width: 13px; }
.steps li.built { color: var(--muted); }
.steps li.built::before { background: var(--teal2); border-color: var(--teal2); }
.steps li.building { color: var(--ink); font-weight: 700; }
.steps li.building::before { background: var(--teal); border-color: var(--teal); }
.steps li.waiting { color: var(--amber); }
.steps li.waiting::before { border-color: var(--amber); }
.meters { display: grid; gap: 8px; grid-template-columns: 1fr 1fr; margin-bottom: 14px; }
.meters div { background: var(--shade-soft); border: 1px solid var(--line); padding: 6px 10px; }
.meters small { display: block; font-size: 0.75rem; letter-spacing: 0.14em; text-transform: uppercase; }
.meters b { font-size: 1rem; }
.chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0 10px; }
.chips button { background: none; min-height: 24px; border: 1px solid var(--teal2); border-radius: 999px; color: var(--teal); cursor: pointer; font: inherit; font-size: 0.85rem; padding: 3px 14px; }
.chips button[data-on="true"] { background: var(--teal); border-color: var(--teal); color: var(--void); }
.filters { align-items: center; display: flex; flex-wrap: wrap; gap: 0 24px; }
.chips-label { align-self: center; color: var(--muted); font: 0.85rem var(--mono); }
[data-shown] { font: 0.85rem var(--mono); margin: 0 0 8px; }
[data-shown]:empty { display: none; }
.week { display: flex; flex-wrap: wrap; gap: 8px 32px; margin: 8px 0; }
.week li { padding: 0; }
.week b { color: var(--ink); font: 700 1rem var(--mono); margin-right: 6px; }
a.count { align-items: center; color: var(--ink2); display: inline-flex; min-height: 24px; text-decoration: underline dotted var(--muted); text-underline-offset: 3px; }
a.count:hover { color: var(--teal); text-decoration-style: solid; }
.scroll { overflow-x: auto; }
.sr, .skip:not(:focus) { clip: rect(0 0 0 0); clip-path: inset(50%); height: 1px; overflow: hidden; position: absolute; white-space: nowrap; width: 1px; }
.skip { background: var(--void); color: var(--teal); left: 8px; padding: 8px 12px; top: 8px; z-index: 4; }
td.progress .eggs { display: inline-flex; vertical-align: middle; }
td.progress p { display: inline; margin: 0 0 0 14px; }
.scroll:focus-visible { outline: 2px solid var(--teal); outline-offset: 2px; }
tr[data-state] td:first-child { border-left: 3px solid var(--teal); }
tr[data-state="waiting"] td:first-child { border-left-color: var(--amber); }
tr[data-state="queue"] td:first-child { border-left-color: var(--slate); }
tr[data-state="shelf"] td:first-child { border-left-color: var(--muted); }
tr[data-state="pull"] td:first-child { border-left-color: var(--ok); }
tr[data-state="merged"] td:first-child { border-left-color: var(--ink2); }
tr[data-failed] td:first-child { border-left-color: var(--err); }
table { border-collapse: collapse; width: 100%; }
th, td { border-bottom: 1px solid var(--line); padding: 10px 12px; text-align: left; vertical-align: top; }
th button { align-items: center; background: none; border: 0; display: inline-flex; min-height: 24px; color: var(--muted); cursor: pointer; font: 600 0.75rem var(--mono); letter-spacing: 0.16em; padding: 0; text-transform: uppercase; }
th button[data-on="true"] { color: var(--teal); }
th button[data-dir]::after { border: solid currentColor; border-width: 0 2px 2px 0; content: ""; display: inline-block; height: 0.4em; margin-left: 0.6em; transform: rotate(45deg) translateY(-0.2em); width: 0.4em; }
th button[data-dir="asc"]::after { transform: rotate(-135deg) translate(-0.1em, -0.1em); }
tr[hidden] { display: none; }
td.progress .eggs { margin-bottom: 4px; }
.overview section { border-top: 1px solid var(--line); margin-top: 24px; padding-top: 12px; }
.overview h2 { color: var(--teal2); font: 600 0.75rem var(--mono); letter-spacing: 0.2em; text-transform: uppercase; }
.overview li { padding: 3px 0; }
a.ext { color: inherit; text-decoration-color: var(--muted); text-decoration-style: dotted; text-underline-offset: 3px; }
a.ext:hover { color: var(--teal); text-decoration-style: solid; }
a.act { align-items: center; border: 1px solid var(--teal2); color: var(--teal); display: inline-flex; font: 0.75rem var(--mono); gap: 6px; min-height: 24px; padding: 2px 9px; text-decoration: none; white-space: nowrap; }
a.act:hover { background: color-mix(in srgb, var(--teal) 12%, transparent); color: var(--teal); }
a.act::after { background: currentColor; content: ""; height: 0.8em; mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.8'%3E%3Cpath d='M6 3H3v10h10v-3M9 2h5v5M14 2 7 9'/%3E%3C/svg%3E") center / contain no-repeat; width: 0.8em; }
.entry.waiting a.act { border-color: var(--amber); color: var(--amber); }
.entry.waiting a.act:hover { background: color-mix(in srgb, var(--amber) 12%, transparent); }
.clock a.act { margin-left: auto; }
button.why { align-items: center; flex-wrap: wrap; background: none; border: 0; color: inherit; cursor: pointer; display: inline-flex; font: inherit; letter-spacing: inherit; padding: 2px 0; position: relative; text-align: left; text-transform: inherit; }
button.why span { color: var(--ink2); flex-basis: 100%; padding: 2px 0 0 2.4rem; white-space: nowrap; font-weight: 400; letter-spacing: 0; text-decoration: underline dotted; text-underline-offset: 3px; text-transform: none; }
button.why[aria-expanded="true"] span { color: var(--amber); }
.entry > .help { background: color-mix(in srgb, var(--amber) 6%, transparent); border: 1px dashed var(--amber); font-size: 0.85rem; grid-column: 1 / -1; max-width: 64ch; padding: 10px 16px; }
.help p { margin: 4px 0; }
.help p:last-child { color: var(--ink2); }
.help ol { list-style: decimal; margin: 6px 0; padding-left: 1.3rem; }
.help li { padding: 2px 0; }
code { background: color-mix(in srgb, var(--teal) 10%, transparent); color: var(--teal); font: 0.85em var(--mono); padding: 1px 5px; }
.hint { color: var(--ink2); display: block; font-size: 0.85rem; margin-top: 2px; }
button.copy { background: none; border: 1px solid var(--teal2); color: var(--teal); cursor: pointer; font: 0.75rem var(--mono); margin-left: 4px; min-height: 24px; padding: 1px 8px; }
button.copy:hover { background: color-mix(in srgb, var(--teal) 12%, transparent); }
a.open { align-items: center; display: inline-flex; font-size: 0.85rem; min-height: 24px; }
.detail .more { margin: 12px 0 0; }
.part { color: var(--teal2); font: 600 0.75rem var(--mono); letter-spacing: 0.2em; margin: 24px 0 4px; text-transform: uppercase; }
.run { background: var(--panel-overlay); border: 1px solid var(--line); margin: 12px 0; padding: 12px 16px; }
.run dl { display: grid; gap: 8px 20px; grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr)); margin: 0; }
.run dt { color: var(--muted); font: 600 0.75rem var(--mono); letter-spacing: 0.14em; text-transform: uppercase; }
.run dd { font: 0.85rem var(--mono); margin: 0; overflow-wrap: anywhere; }
.log { margin: 8px 0 0; }
.log li { overflow-wrap: anywhere; padding: 6px 0; }
.log p { margin: 0; }
.log .tool { border-left: 2px solid var(--teal2); color: var(--ink2); font: 0.85rem var(--mono); padding-left: 12px; }
.log .result { padding-left: 14px; }
.log summary { color: var(--muted); cursor: pointer; font: 0.75rem var(--mono); min-height: 24px; }
.log summary:focus-visible { outline: 2px solid var(--teal); outline-offset: 2px; }
.log pre { max-height: 24rem; }
a.book-link { font: 400 0.75rem var(--mono); margin-left: 10px; vertical-align: middle; }
.detail .more { display: flex; flex-wrap: wrap; gap: 4px 16px; }
.book { margin: 16px 0 0; }
.book > li { border-left: 2px solid var(--line); overflow-wrap: anywhere; padding: 6px 0 6px 16px; }
.book > li > p { color: var(--ink2); font-size: 0.85rem; margin: 0; }
.book > li.session { border-left-color: var(--teal2); }
.book > li.handed { border-left-color: var(--amber); }
.book > li.live { border-left-color: var(--teal); }
.book time { color: var(--muted); font: 0.75rem var(--mono); margin-right: 8px; }
.book .run { margin: 4px 0; }
.book .when { margin: 0 0 8px; }
.book .label { color: var(--teal); font: 700 0.75rem var(--mono); letter-spacing: 0.08em; margin-right: 8px; text-transform: uppercase; }
.book summary { color: var(--muted); cursor: pointer; font: 0.75rem var(--mono); min-height: 24px; padding-top: 4px; }
.book summary:focus-visible { outline: 2px solid var(--teal); outline-offset: 2px; }
.book pre { max-height: 24rem; }
.cost summary { color: var(--muted); cursor: pointer; font: 0.75rem var(--mono); min-height: 24px; padding-top: 4px; }
.cost summary:focus-visible { outline: 2px solid var(--teal); outline-offset: 2px; }
td.cost summary { color: inherit; font-size: 0.85rem; padding-top: 0; text-decoration: underline dotted var(--muted); text-underline-offset: 3px; }
.entry > .cost { grid-column: 1 / -1; }
.split { font: 0.75rem var(--mono); max-width: 40rem; padding: 2px 0; }
.split-head { color: var(--muted); font: 600 0.75rem var(--mono); margin: 8px 0 2px; }
.split dl { margin: 0; }
.split dl div { border-top: 1px dashed var(--line); display: grid; gap: 2px 12px; grid-template-columns: minmax(0, 10rem) minmax(0, 1fr); padding: 3px 0; }
.split dt { color: var(--ink2); overflow-wrap: anywhere; }
.split dd { margin: 0; overflow-wrap: anywhere; }
.split .empty { margin: 4px 0; }
.stepsbar { display: flex; gap: 3px; list-style: none; margin: 8px 0 0; padding: 0; }
.seg { display: inline-block; flex: none; height: 0.5rem; width: 1.25rem; }
.seg.passed { background: var(--teal2); }
.seg.retried { background: repeating-linear-gradient(135deg, var(--teal2) 0 2px, transparent 2px 4px); border: 1px solid var(--teal2); }
.seg.failed { background: linear-gradient(90deg, var(--err) 0 40%, transparent 40% 60%, var(--err) 60%); }
.seg.running { animation: incubate 2.4s ease-in-out infinite; background: linear-gradient(90deg, var(--teal) 0 50%, transparent 50%); border: 1px solid var(--teal); outline: 1px solid var(--teal); outline-offset: 2px; }
.seg.notReached { border: 1px dashed var(--socket-dash); }
.seg.notNeeded { background: linear-gradient(var(--muted), var(--muted)) center / 100% 2px no-repeat; }
button.open { background: none; border: 0; color: inherit; cursor: pointer; font: inherit; min-height: 24px; padding: 0; text-align: left; text-decoration: underline dotted var(--muted); text-underline-offset: 3px; }
button.open:hover { color: var(--teal); text-decoration-style: solid; }
#feature { background: linear-gradient(180deg, var(--teal-wash), transparent 40%), var(--panel-overlay-strong); border: 1px solid var(--teal2); color: var(--ink); height: 100%; inset: 0 0 0 auto; margin: 0; max-height: none; max-width: 100%; overflow-y: auto; overscroll-behavior: contain; padding: 0; scrollbar-color: var(--teal2) var(--void); width: 640px; }
#feature::backdrop { background: var(--shade-deep); }
.fp { min-height: 100%; padding: 18px 22px 32px; position: relative; }
.fp::before, .fp::after { border: 2px solid var(--teal); content: ""; height: 16px; pointer-events: none; position: absolute; width: 16px; }
.fp::before { border-bottom: 0; border-right: 0; left: 0; top: 0; }
.fp::after { border-left: 0; border-top: 0; bottom: 0; right: 0; }
.fp-bar { align-items: center; display: flex; gap: 8px; justify-content: space-between; }
.fp-bar .dk { font-family: var(--mono); }
button.close { background: none; border: 1px solid var(--teal2); color: var(--teal); cursor: pointer; font: 0.75rem var(--mono); min-height: 24px; padding: 2px 10px; }
button.close:hover { background: color-mix(in srgb, var(--teal) 12%, transparent); }
#feature h2 { font: 700 1.2rem system-ui, sans-serif; margin: 8px 0 6px; overflow-wrap: anywhere; }
#feature h2 b { color: var(--ink2); font: 500 0.85rem var(--mono); margin-right: 8px; }
#feature .sub { font-family: var(--mono); margin: 0 0 6px; }
#feature section { border-top: 1px solid var(--line); margin-top: 16px; padding-top: 10px; }
#feature h3 { color: var(--teal2); font: 600 0.75rem var(--mono); letter-spacing: 0.2em; margin: 0 0 8px; text-transform: uppercase; }
#feature .fault { color: var(--err); }
.md { overflow-wrap: anywhere; }
.md p { margin: 6px 0; }
#feature .md :is(h3, h4, h5, h6) { color: var(--ink); font: 600 1rem system-ui, sans-serif; letter-spacing: 0; margin: 14px 0 4px; text-transform: none; }
.md ul { list-style: disc; padding-left: 1.4em; }
.md ol { list-style: decimal; padding-left: 1.6em; }
.md li { padding: 1px 0; }
.md li.task { list-style: none; margin-left: -1.2em; }
.md input[type="checkbox"] { accent-color: var(--teal2); margin: 0 6px 0 0; vertical-align: middle; }
.md blockquote { border-left: 2px solid var(--line); color: var(--ink2); margin: 8px 0; padding-left: 12px; }
.md hr { border: 0; border-top: 1px solid var(--line); margin: 12px 0; }
#feature .steps { margin: 4px 0 0; }
#feature .steps li { color: var(--ink); }
#feature .steps li p { margin: 2px 0; }
#feature .steps li.closed { color: var(--muted); }
#feature .steps li.closed::before { background: var(--teal2); border-color: var(--teal2); }
.tk b { color: var(--ink2); font: 500 0.85rem var(--mono); margin-right: 6px; }
.st, .blockers small { font-family: var(--mono); }
.blockers { color: var(--ink2); }
#feature .contract { font-family: var(--mono); font-size: 0.75rem; margin: 6px 0; }
#feature .contract.ok, #feature .verdict.ok { color: var(--teal); }
#feature .contract.bad, #feature .verdict.bad { color: var(--err); }
#feature .verdict { font: 0.75rem var(--mono); }
#feature ul.faults { color: var(--err); font-size: 0.85rem; list-style: disc; margin: 2px 0 4px; padding-left: 1.4em; }
.criteria summary { color: var(--teal); cursor: pointer; font: 0.75rem var(--mono); min-height: 24px; padding: 2px 0; }
.criteria summary:focus-visible { outline: 2px solid var(--teal); outline-offset: 2px; }
.criteria .md { color: var(--ink2); }
@media (prefers-reduced-motion: reduce) { .egg.building, .seg.running, .dk i { animation: none; } }
@media (max-width: 1260px) {
	.cols.has-detail { grid-template-columns: 1fr; }
	.details { order: -1; position: static; }
}
@media (pointer: coarse) {
	th button, #views button, #themes button, .chips button, button.copy, a.act, a.open, a.count, button.open, button.close, .criteria summary, .log summary, .book summary, .cost summary { min-height: 44px; }
	#views button, .chips button { padding-inline: 20px; }
}
@media (max-height: 480px), (max-width: 400px) {
	body { height: auto; overflow: visible; }
	#scroll { overflow: visible; }
}
@media (max-width: 760px) {
	body { --gut: 12px; }
	h1 { font-size: 1.2rem; }
	#cards, #measures .stats { font-size: 0.75rem; gap: 2px 14px; }
	.mark { display: none; }
	.bar { flex-wrap: wrap; }
	#panels { padding: 12px 12px 40px; }
	.mat { grid-template-columns: 40px minmax(0, 1fr); }
	.tab { padding: 10px 4px; }
	.tally { height: 1.9rem; width: 1.9rem; font-size: 0.85rem; }
	.lines { padding: 4px 12px; }
	.scroll table { min-width: 36rem; }
	.split dl div { grid-template-columns: 1fr; }
}
`;

// The Logbook page's own script: each event brings the page's content again, and the folds the person opened and the link they were on stay as they were.
const LOGBOOK_SCRIPT = `
const panels = document.getElementById('panels');
new EventSource(panels.dataset.events).onmessage = (e) => {
	const opened = Array.from(panels.querySelectorAll('details[open]')).map((d) => d.dataset.key);
	const was = document.activeElement;
	const href = was && was.tagName === 'A' ? was.getAttribute('href') : null;
	const fold = was && was.tagName === 'SUMMARY' && was.parentNode ? was.parentNode.dataset.key : null;
	panels.innerHTML = JSON.parse(e.data);
	for (const d of panels.querySelectorAll('details[data-key]')) if (opened.includes(d.dataset.key)) d.open = true;
	const back = href ? Array.from(panels.querySelectorAll('a[href]')).find((a) => a.getAttribute('href') === href)
		: fold ? Array.from(panels.querySelectorAll('details[data-key]')).find((d) => d.dataset.key === fold)?.querySelector('summary')
		: null;
	if (back) back.focus();
};
`;

// A page of its own: the bar with a way back, the banner, and what the page shows. `events` is where a live page gets its content again.
function shell(
	title: string,
	region: string,
	main: string,
	links: Links,
	events: string | null = null
): string {
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>${STYLE}.banner { background-image: url(${BANNER}); }</style>
</head>
<body>
<a class="skip" href="#panels">Skip to the ${region}</a>
<div class="bar"><p class="mark">nightjar</p><nav aria-label="Pages"><a class="open" href="/">Back to the Board</a></nav>${elsewhere(links)}</div>
<div id="scroll" role="region" aria-label="${region}" tabindex="0"><div class="banner" aria-hidden="true"></div><main id="panels" tabindex="-1"${events === null ? '' : ` data-events="${events}"`}>${main}</main></div>
<script>
const scroller = document.getElementById('scroll');
const flow = matchMedia('(max-height: 480px), (max-width: 400px)');
const place = () => { scroller.tabIndex = flow.matches ? -1 : 0; };
place();
flow.addEventListener('change', place);
</script>
${events === null ? '' : `<script>${LOGBOOK_SCRIPT}</script>\n`}<script>${PARALLAX}</script>
</body>
</html>
`;
}

const sessionShell = (title: string, main: string, links: Links) =>
	shell(title, 'Session', main, links);

// One ledger line of a Session: its Feature and Ticket, the kind of work, how it ended, what it cost and how long it ran.
function sessionRun(run: SessionView['runs'][number], links: Links): string {
	const field = (name: string, value: string) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;
	let about = '';
	let book = '';
	// a Retro works on no Feature, so it names none and has no Logbook to open
	if (run.kind !== 'retro') {
		const ticket = run.ticket === null ? 'the whole Feature' : idHtml(run.ticket, links);
		about = field('Feature', idHtml(run.feature, links)) + field('Ticket', ticket);
		book = `<p class="more"><a class="open" href="${featureHref(run.feature)}">Open the Logbook of ${escape(idText(run.feature))}</a></p>`;
	}
	return (
		'<section class="run"><dl>' +
		about +
		field('Kind', escape(KIND_TEXT[run.kind] ?? run.kind)) +
		field('Outcome', escape(run.outcome)) +
		field('Cost', dollars(run.costUsd)) +
		(run.durationMs === undefined ? '' : field('Duration', elapsed(run.durationMs))) +
		'</dl>' +
		book +
		'</section>'
	);
}

// The transcript in the shared rendering: the Coding agent's text, a line per tool call, and each tool result folded until opened.
function transcriptHtml(lines: SessionView['lines']): string {
	if (lines.length === 0) return '<p class="empty">The transcript has nothing to show yet.</p>';
	const items = lines
		.map((line) => {
			const text = escape(line.text);
			if (line.kind === 'text') return `<li class="text"><p>${text}</p></li>`;
			if (line.kind === 'tool') return `<li class="tool">${text}</li>`;
			const count = line.text.split('\n').length;
			return `<li class="result"><details><summary>Result <small>${String(count)} ${count === 1 ? 'line' : 'lines'}</small></summary><pre>${text}</pre></details></li>`;
		})
		.join('');
	return `<ol class="log" aria-label="Transcript">${items}</ol>`;
}

// `/sessions/<id>`: the whole transcript and what the ledger says of the Session.
export function sessionPage(session: SessionView, links: Links = NO_LINKS): string {
	const runs =
		session.runs.length === 0
			? '<p class="empty">The ledger has no line for this Session.</p>'
			: session.runs.map((r) => sessionRun(r, links)).join('');
	return sessionShell(
		`nightjar: Session ${session.id}`,
		`<header><h1>Session</h1> <span>${escape(session.id)}</span></header>${runs}<h2 class="part">Transcript</h2>${transcriptHtml(session.lines)}`,
		links
	);
}

// A Session id with no transcript on this machine
export function noSessionPage(id: string, links: Links = NO_LINKS): string {
	return sessionShell(
		'nightjar: no such Session',
		`<header><h1>Session not found</h1> <span>${escape(id)}</span></header><p class="empty">There is no transcript for this Session on this machine.</p>`,
		links
	);
}

// A fold of a Logbook item: closed until opened, keyed so a live swap keeps it open
const fold = (key: string, label: string, body: string) =>
	`<details data-key="${key}"><summary>${label}</summary>${body}</details>`;

const linesText = (n: number) => (n === 1 ? '1 line' : `${String(n)} lines`);

// One Session in a Logbook: its kind, Ticket, outcome, cost and duration, a link to its page, and its summary folded. `summary` null is the Feature detail panel's entry, which holds no summary: the link to the whole transcript, in a tab of its own, is how it opens.
function logbookSession(
	session: LoggedSession,
	key: string,
	links: Links,
	summary: SessionView['lines'] | null
): string {
	const field = (name: string, value: string) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;
	const kind = escape(KIND_TEXT[session.kind] ?? session.kind);
	const open = sessionLink(session.id, `Open the ${kind} Session`, summary === null);
	let shown = '';
	if (summary !== null) {
		const label = `Summary <small>${linesText(summary.length)}</small>`;
		shown =
			summary.length === 0
				? '<p class="empty">No transcript of this Session on this machine.</p>'
				: fold(key, label, transcriptHtml(summary));
	}
	return (
		`<li class="session"><section class="run" aria-label="${kind} Session">` +
		`<p class="when">${stampHtml(session.at)} ${open}</p><dl>` +
		field('Kind', kind) +
		field('Ticket', session.ticket === null ? 'the whole Feature' : idHtml(session.ticket, links)) +
		field('Outcome', escape(session.outcome)) +
		field('Cost', dollars(session.costUsd)) +
		(session.durationMs === undefined ? '' : field('Duration', elapsed(session.durationMs))) +
		`</dl>${shown}</section></li>`
	);
}

// One decision in a Logbook, in a line, with what it holds folded beneath it.
function logbookDecision(entry: LogbookEntry, key: string, links: Links): string {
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
	return `<li class="decision ${entry.kind}"><p>${stampHtml(entry.at)} ${ticket}${line}</p>${more}</li>`;
}

// The build of the Feature in flight, at the end of its Logbook, as the ledger has no line for its Session yet
function buildingNow(view: FactoryView, feature: string): string {
	const doing = view.status?.doing;
	if (doing?.kind !== 'building' || doing.feature !== feature || !running(view)) return '';
	return `<li class="live"><p><span class="label">Building now</span> ${stepLine(doing)} ${sessionLink(doing.session)}</p></li>`;
}

// What the Logbook page shows, which each event brings again while the Feature builds.
export function logbookMain(
	book: LogbookView,
	view: FactoryView,
	links: Links = NO_LINKS,
	summaryOf: (session: LoggedSession) => SessionView['lines'] = sessionSummary
): string {
	const title = titlesOf(view).get(book.feature);
	const sessions = book.items.flatMap((i) => (i.kind === 'session' ? [i.session] : []));
	const cost = sessions.reduce((sum, s) => sum + s.costUsd, 0);
	const itemHtml = (item: LogbookView['items'][number], i: number) =>
		item.kind === 'session'
			? logbookSession(item.session, `i${String(i)}`, links, summaryOf(item.session))
			: logbookDecision(item.entry, `i${String(i)}`, links);
	const items = book.items.map(itemHtml).join('');
	const live = buildingNow(view, book.feature);
	let note = '';
	if (book.items.length === 0 && live === '') {
		note = '<p class="empty">Nightjar has recorded nothing for this Feature yet.</p>';
	} else if (book.items.length > 0 && !book.recorded) {
		note = `<p class="empty note">Builds before the Logbook did not record Nightjar's decisions, so this shows the Feature's Sessions only.</p>`;
	}
	const list = items + live;
	return (
		`<header><h1>Logbook</h1> <span>${idHtml(book.feature, links)}${title === undefined ? '' : ` ${escape(title)}`}</span></header>` +
		`<p class="meta">${sessionsText(sessions.length)}, ${dollars(cost)}</p>${note}` +
		(list === '' ? '' : `<ol class="book" aria-label="Logbook">${list}</ol>`)
	);
}

// The Logbook section of the Feature detail panel, read when the panel opens: each Session and each decision of Nightjar's, in order, and a link to the Logbook's own page. It is built from .factory/ alone, so it shows for a Feature whose build has ended, and never goes to the Tracker.
export function logbookSection(book: LogbookView, links: Links = NO_LINKS): string {
	const sessions = book.items.flatMap((i) => (i.kind === 'session' ? [i.session] : []));
	const cost = sessions.reduce((sum, s) => sum + s.costUsd, 0);
	const head = '<h3>Logbook</h3>';
	if (book.items.length === 0) {
		return `<section class="logbook">${head}<p class="empty">Nightjar has recorded nothing for this Feature on this machine.</p></section>`;
	}
	const note = book.recorded
		? ''
		: `<p class="empty note">Builds before the Logbook did not record Nightjar's decisions, so this shows the Feature's Sessions only.</p>`;
	const items = book.items
		.map((item, i) =>
			item.kind === 'session'
				? logbookSession(item.session, `p${String(i)}`, links, null)
				: logbookDecision(item.entry, `p${String(i)}`, links)
		)
		.join('');
	return (
		`<section class="logbook">${head}<p class="meta">${sessionsText(sessions.length)}, ${dollars(cost)}</p>${note}` +
		`<ol class="book" aria-label="Logbook">${items}</ol>` +
		`<p class="more"><a class="open" href="${featureHref(book.feature)}" target="_blank" rel="noopener">Open the Logbook page</a></p></section>`
	);
}

// `/features/<id>`: the Feature's Logbook, which follows the build live
export function logbookPage(
	book: LogbookView,
	view: FactoryView,
	links: Links = NO_LINKS,
	summaryOf?: (session: LoggedSession) => SessionView['lines']
): string {
	return shell(
		`nightjar: Logbook of ${idText(book.feature)}`,
		'Logbook',
		logbookMain(book, view, links, summaryOf),
		links,
		`${featureHref(book.feature)}/events`
	);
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

// The Host header must name this machine, or a DNS name rebound to 127.0.0.1 could read the page from another site.
const hostOk = (host: string | undefined, port: number) =>
	host === `127.0.0.1:${String(port)}` || host === `localhost:${String(port)}`;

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
	const clockNow = () => (o.now ?? (() => new Date()))();
	const measuresNow = () => measuresView(o.root, pulls?.known() ?? NO_CODE_HOST, clockNow());
	const pullsNow = () => pullsView(o.root, onCodeHost?.known() ?? NO_PULLS_HOST, clockNow());
	const panelsNow = () =>
		renderPanels(
			o.root,
			factoryNow(),
			linksFor(o.root, origin),
			tracker?.lists(),
			o.feature !== undefined,
			measuresNow(),
			pullsNow()
		);
	const logbookNow = (feature: string) =>
		logbookMain(readLogbook(o.root, feature), factoryNow(), linksFor(o.root, origin));
	const send = (res: ServerResponse, panels: string) =>
		res.write(`data: ${JSON.stringify(panels)}\n\n`);

	// each page that listens: what it shows (`key`, drawn once per refresh for all its listeners) and what it was sent last
	interface Client {
		readonly key: string;
		readonly render: () => string;
		last: string;
	}
	const clients = new Map<ServerResponse, Client>();
	const listen = (res: ServerResponse, key: string, render: () => string) => {
		res.writeHead(200, {
			'content-type': 'text/event-stream',
			'cache-control': 'no-store'
		});
		const first = render();
		send(res, first);
		clients.set(res, { key, render, last: first });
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
			send(res, now);
		}
	};
	const html = (res: ServerResponse, status: number, live: boolean) =>
		res.writeHead(status, {
			'content-type': 'text/html; charset=utf-8',
			'cache-control': 'no-store',
			'content-security-policy': `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline';${live ? " connect-src 'self';" : ''} img-src data:`
		});

	const server = createServer((req, res) => {
		const { port } = server.address() as AddressInfo;
		if (!hostOk(req.headers.host, port)) {
			res.writeHead(403).end();
		} else if (req.method !== 'GET' && req.method !== 'HEAD') {
			res.writeHead(405, { allow: 'GET, HEAD' }).end();
		} else if (req.url === '/events') {
			listen(res, '/', panelsNow);
		} else if (o.feature !== undefined && pathOf(req.url) === FEATURE_PATH) {
			// read from the Tracker as the panel opens; the read gives no Signal and writes nothing
			const links = linksFor(o.root, origin);
			const answered = featureAnswer(searchOf(req.url), o.feature, links, (id) =>
				logbookSection(readLogbook(o.root, id), links)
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
		} else if (req.url?.startsWith('/features/')) {
			// `<id>` or `<id>/events`; the id is decoded, and reaches a file only through logbookPath, which encodes it again
			const path = req.url.slice('/features/'.length).split(/[?#]/)[0] ?? '';
			const [raw = '', events, ...more] = path.split('/');
			const id = featureId(raw);
			if (more.length > 0 || (events !== undefined && events !== 'events')) {
				res.writeHead(404).end();
			} else if (id === null) {
				res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
				res.end('Not a Feature id\n');
			} else if (events !== undefined) {
				listen(res, `/features/${id}`, () => logbookNow(id));
			} else {
				html(res, 200, true);
				const links = linksFor(o.root, origin);
				const page = logbookPage(readLogbook(o.root, id), factoryNow(), links);
				res.end(req.method === 'HEAD' ? undefined : page);
			}
		} else if (req.url?.startsWith('/sessions/')) {
			// the id is taken as it is, never decoded: only letters, digits, `-` and `_` name a transcript
			const id = req.url.slice('/sessions/'.length).split(/[?#]/)[0] ?? '';
			if (!isSessionId(id)) {
				res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
				res.end('Not a Session id\n');
				return;
			}
			const session = readSession(o.root, id);
			const links = linksFor(o.root, origin);
			html(res, session === null ? 404 : 200, false);
			const page = session === null ? noSessionPage(id, links) : sessionPage(session, links);
			res.end(req.method === 'HEAD' ? undefined : page);
		} else {
			res.writeHead(404).end();
		}
	});

	// The file change brings the event; the slow look also catches what no file says, a run whose process died.
	let timer: NodeJS.Timeout | undefined;
	const watch = (): FSWatcher | null => {
		try {
			return fsWatch(join(o.root, '.factory'), { recursive: true }, () => {
				clearTimeout(timer);
				timer = setTimeout(refresh, 50);
			});
		} catch {
			// no .factory/ yet: the slow look finds it
			return null;
		}
	};
	let watcher = watch();
	const slow = setInterval(() => {
		watcher ??= watch();
		refresh();
	}, 2000);

	return new Promise((done, fail) => {
		// a port that is taken leaves nothing running behind it
		server.once('error', (fault) => {
			tracker?.stop();
			pulls?.stop();
			onCodeHost?.stop();
			clearInterval(slow);
			clearTimeout(timer);
			watcher?.close();
			fail(fault);
		});
		server.listen(o.port, HOST, () => {
			const { address, port } = server.address() as AddressInfo;
			done({
				address,
				port,
				close: () =>
					new Promise<void>((ended) => {
						tracker?.stop();
						pulls?.stop();
						onCodeHost?.stop();
						clearInterval(slow);
						clearTimeout(timer);
						watcher?.close();
						server.closeAllConnections();
						server.close(() => ended());
					})
			});
		});
	});
}
