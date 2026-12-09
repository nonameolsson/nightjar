// The one reader of a Feature's Logbook, for the page and the CLI: its decisions from .factory/logbook/, joined with its Sessions from the ledger, each with its Transcript's path.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { logsPath } from './coding-agent.js';
import { ledgerPath, readEntries } from './ledger.js';
import { fileLogbook, logbookFolder, readLogbookCounted, type LogbookEntry } from './logbook.js';
import { REVIEW_AXES, type ReviewAxis } from './prompt.js';
import { renderSession, type SessionLine } from './session-render.js';
import { onNoFeature, type Entry } from './spend.js';
import type { ItemId } from './tracker.js';

// One Session the ledger recorded for the Feature.
export interface LoggedSession {
	readonly id: string;
	// when it ended
	readonly at: string;
	// the work it did: a Ticket's build, a fix round, a Step round, the Review, a Pull-check fix or a Feedback round
	readonly kind: Entry['step'];
	readonly ticket: ItemId | null;
	readonly outcome: string;
	readonly costUsd: number;
	// absent in a ledger line written before durations were
	readonly durationMs?: number;
	// .factory/logs/<session>.jsonl, which a resumed Session shares with the one it resumes
	readonly transcript: string;
	// the axis of a Review's Session; absent in a ledger line written before the Review had axes, and in every other kind
	readonly axis?: ReviewAxis;
	// how a Session that failed failed, as the ledger line says; absent for one that did not fail, and in an older line
	readonly failure?: Entry['failure'];
	// the models it ran on, as the ledger line names them; absent in an older line and for a Session that reported none
	readonly models?: readonly string[];
	// each tool call the Session's settings refused, as one line (`Bash: npm test`); absent when none was, and in an older line
	readonly refused?: readonly string[];
	// the effort it was started with, `default` where none was named; absent in an older line
	readonly effort?: string;
}

// One axis of one Review: its Sessions (a Session retried after a Passing fault comes before the one that counts), and what Nightjar logged of it.
export interface ReviewAxisRun {
	readonly axis: ReviewAxis;
	readonly sessions: readonly LoggedSession[];
	// the axis's verdict, its summary and its issues; absent for a skipped axis and for one that was paused
	readonly entry?: Extract<LogbookEntry, { kind: 'review' }>;
	// the base branch gave the axis nothing to review against, so no Session ran
	readonly skipped: boolean;
}

// One pass of the Review: its axes read as one Review, in the order Standards, Spec. A Review that ran again after a Review round is a pass of its own.
export interface ReviewPass {
	// when its last Session or entry was written
	readonly at: string;
	readonly axes: readonly ReviewAxisRun[];
}

// A Review of axes is one item; a Review logged before the axes stays the Session and the decision it was.
export type LogbookItem =
	| { readonly kind: 'session'; readonly session: LoggedSession }
	| { readonly kind: 'decision'; readonly entry: LogbookEntry }
	| { readonly kind: 'review'; readonly review: ReviewPass };

// Every Session of the items, a Review's axes' too, in the order they ran.
export const sessionsOfItems = (items: readonly LogbookItem[]): LoggedSession[] =>
	items.flatMap((i) =>
		i.kind === 'session'
			? [i.session]
			: i.kind === 'review'
				? i.review.axes.flatMap((a) => a.sessions)
				: []
	);

export interface LogbookView {
	readonly feature: ItemId;
	// false when the Feature has no Logbook file, as one built before it was kept: its Sessions only, and no decision recorded
	readonly recorded: boolean;
	// the Sessions and the decisions, in the order they happened
	readonly items: readonly LogbookItem[];
	// how many lines of the Logbook file could not be read; absent when none
	readonly unreadable?: number;
}

const sessionOf = (root: string, e: Entry): LoggedSession => ({
	id: e.session,
	at: e.at,
	kind: e.step,
	ticket: e.ticket,
	outcome: e.outcome,
	costUsd: e.costUsd,
	...(e.durationMs === undefined ? {} : { durationMs: e.durationMs }),
	transcript: join(logsPath(root), `${e.session}.jsonl`),
	...(e.axis === undefined ? {} : { axis: e.axis }),
	...(e.failure === undefined ? {} : { failure: e.failure }),
	...(e.models === undefined || e.models.length === 0
		? {}
		: { models: e.models.map((m) => m.model) }),
	...(e.refused === undefined || e.refused.length === 0 ? {} : { refused: e.refused }),
	...(e.effort === undefined ? {} : { effort: e.effort })
});

// Both lists are oldest first. At the same moment a decision comes before a Session, unless it is about that Session, as a Review's verdict or a red check after it is.
function merge(
	decisions: readonly LogbookEntry[],
	sessions: readonly LoggedSession[]
): LogbookItem[] {
	const items: LogbookItem[] = [];
	let d = 0;
	let s = 0;
	while (d < decisions.length || s < sessions.length) {
		const entry = decisions[d];
		const session = sessions[s];
		const sessionFirst =
			session !== undefined &&
			(entry === undefined ||
				Date.parse(session.at) < Date.parse(entry.at) ||
				(Date.parse(session.at) === Date.parse(entry.at) && entry.session === session.id));
		if (sessionFirst) {
			items.push({ kind: 'session', session });
			s += 1;
		} else if (entry !== undefined) {
			items.push({ kind: 'decision', entry });
			d += 1;
		}
	}
	return items;
}

// The axis an item is about, when it belongs to a Review of axes: a Review Session of an axis, or the Review's verdict or skip of one.
function axisOf(item: LogbookItem): ReviewAxis | undefined {
	if (item.kind === 'session')
		return item.session.kind === 'review' ? item.session.axis : undefined;
	if (item.kind === 'decision') {
		const { entry } = item;
		return entry.kind === 'review' || entry.kind === 'reviewSkipped' ? entry.axis : undefined;
	}
	return undefined;
}

// One axis of a pass being put together. `done`: a Session of it has ended its Try, which every Session does but one retried after a Passing fault.
interface OpenAxis {
	readonly sessions: LoggedSession[];
	entry?: ReviewAxisRun['entry'];
	skipped: boolean;
	done: boolean;
}

interface OpenPass {
	readonly axes: Map<ReviewAxis, OpenAxis>;
	// when its latest Session or entry was written
	last: string;
}

const sealed = (pass: OpenPass): LogbookItem => ({
	kind: 'review',
	review: {
		at: pass.last,
		axes: REVIEW_AXES.flatMap((axis): ReviewAxisRun[] => {
			const got = pass.axes.get(axis);
			if (got === undefined) return [];
			const { sessions, entry, skipped } = got;
			return [{ axis, sessions, ...(entry === undefined ? {} : { entry }), skipped }];
		})
	}
});

// Reads the axes' Sessions and entries as one Review per pass. A pass starts at the first Session or entry of an axis and takes those of the other. It ends when an axis comes again after its try ended or its verdict was logged, and when anything else is logged between: a Review round, a pause, a fault. The Review stands where its first item was. Items with no axis go through as they are.
function groupReviews(items: readonly LogbookItem[]): LogbookItem[] {
	const out: (LogbookItem | OpenPass)[] = [];
	let open: OpenPass | null = null;
	for (const item of items) {
		const axis = axisOf(item);
		if (axis === undefined) {
			open = null;
			out.push(item);
			continue;
		}
		const had = open?.axes.get(axis);
		const again =
			had !== undefined &&
			(item.kind === 'session' ? had.done : had.entry !== undefined || had.skipped);
		if (open === null || again) {
			open = { axes: new Map(), last: '' };
			out.push(open);
		}
		let run = open.axes.get(axis);
		if (run === undefined) {
			run = { sessions: [], skipped: false, done: false };
			open.axes.set(axis, run);
		}
		if (item.kind === 'session') {
			run.sessions.push(item.session);
			run.done = item.session.failure !== 'passing';
			open.last = item.session.at;
		} else if (item.kind === 'decision') {
			if (item.entry.kind === 'review') run.entry = item.entry;
			else run.skipped = true;
			run.done = true;
			open.last = item.entry.at;
		}
	}
	return out.map((o) => ('axes' in o ? sealed(o) : o));
}

// What a Session id looks like: letters, digits, `-` and `_`, as Claude Code's UUIDs are. Anything else is never a file name to open.
const SESSION_ID = /^[A-Za-z0-9_-]{1,128}$/;
export const isSessionId = (id: string) => SESSION_ID.test(id);

// A ledger line for a Session, with the Feature it was spent on.
export interface SessionRun extends LoggedSession {
	readonly feature: ItemId;
}

// One Session, whole: what the ledger says of it and its Transcript as the views show it.
export interface SessionView {
	readonly id: string;
	// the ledger's lines for it, oldest first; a fix round resumes the Session it fixes, so a Session may have several, and none when the ledger has no line for it
	readonly runs: readonly SessionRun[];
	// the Coding agent's text, each Tool call, and each tool result
	readonly lines: readonly SessionLine[];
	// the Transcript's lines as written, which the page reads as Passages
	readonly transcript: readonly string[];
}

// A Session from what was read of it: the ledger's entries (of any Session; the Session's own are kept) and its Transcript's lines as written.
export function sessionFromReads(
	root: string,
	id: string,
	entries: readonly Entry[],
	transcript: readonly string[]
): SessionView {
	return {
		id,
		runs: entries
			.filter((e) => e.session === id)
			.map((e) => ({ ...sessionOf(root, e), feature: e.feature })),
		lines: renderSession(transcript, 'full'),
		transcript
	};
}

// A Session read from the repo root's .factory/ and nothing else; null for an id that is not a Session id or has no Transcript. The ledger is read before the Transcript, so a line written as the Session ends is not missed.
export function readSession(root: string, id: string): SessionView | null {
	if (!isSessionId(id)) return null;
	const entries = readEntries(ledgerPath(root));
	let text: string;
	try {
		text = readFileSync(join(logsPath(root), `${id}.jsonl`), 'utf8');
	} catch {
		return null;
	}
	return sessionFromReads(root, id, entries, text.split('\n'));
}

// A Feature's Logbook, read from the repo root's .factory/ and nothing else.
export function readLogbook(root: string, feature: ItemId): LogbookView {
	const read = readLogbookCounted(root, feature);
	const sessions = readEntries(ledgerPath(root))
		.filter((e) => e.feature === feature)
		.map((e) => sessionOf(root, e));
	return {
		feature,
		recorded: read !== null,
		items: groupReviews(merge(read?.entries ?? [], sessions)),
		...(read !== null && read.unreadable > 0 ? { unreadable: read.unreadable } : {})
	};
}

// A Session's Transcript in the summary rendering: the Coding agent's text and one line per Tool call; none when it has no Transcript on this machine.
export function sessionSummary(session: LoggedSession): SessionLine[] {
	try {
		return renderSession(readFileSync(session.transcript, 'utf8').split('\n'), 'summary');
	} catch {
		return [];
	}
}

// One Feature that has a Logbook file or ledger lines, as a list of every Logbook shows it.
export interface LogbookListing {
	readonly feature: ItemId;
	// the time of its latest entry or Session
	readonly lastAt: string;
	readonly sessions: number;
	readonly costUsd: number;
	// false with ledger lines and no Logbook file
	readonly recorded: boolean;
}

// Every Logbook file under .factory/logbook/, by Feature: its entries, oldest first. A file whose name does not decode is skipped.
export function everyLogbook(root: string): Map<ItemId, readonly LogbookEntry[]> {
	const books = new Map<ItemId, readonly LogbookEntry[]>();
	let files: string[];
	try {
		files = readdirSync(logbookFolder(root));
	} catch {
		files = [];
	}
	const book = fileLogbook(root);
	for (const name of files) {
		if (!name.endsWith('.jsonl')) continue;
		let feature: string;
		try {
			feature = decodeURIComponent(name.slice(0, -'.jsonl'.length));
		} catch {
			continue;
		}
		books.set(feature, book.read(feature) ?? []);
	}
	return books;
}

// What a Feature's Sessions in the ledger took in all: their dollars and the time they ran. `ms` is null when no line of the Feature says how long its Session ran (older lines lack it).
export interface FeatureTotal {
	readonly costUsd: number;
	readonly ms: number | null;
}

// Every Feature's total, from the ledger. A Retro or a Survey works on no Feature, so it is no part of one.
export function featureTotals(root: string): Map<ItemId, FeatureTotal> {
	const totals = new Map<ItemId, FeatureTotal>();
	for (const e of readEntries(ledgerPath(root))) {
		if (onNoFeature(e.step)) continue;
		const was = totals.get(e.feature);
		const ms = e.durationMs === undefined ? (was?.ms ?? null) : (was?.ms ?? 0) + e.durationMs;
		totals.set(e.feature, { costUsd: (was?.costUsd ?? 0) + e.costUsd, ms });
	}
	return totals;
}

// Every Feature with a Logbook file or ledger lines, the one touched last first.
export function listLogbooks(root: string): LogbookListing[] {
	const found = new Map<ItemId, Omit<LogbookListing, 'feature'>>();
	const later = (a: string, b: string) => (Date.parse(b) > Date.parse(a) ? b : a);
	for (const [feature, entries] of everyLogbook(root)) {
		const last = entries.reduce((a, e) => later(a, e.at), entries[0]?.at ?? '');
		if (last === '') continue;
		found.set(feature, { lastAt: last, sessions: 0, costUsd: 0, recorded: true });
	}
	for (const e of readEntries(ledgerPath(root))) {
		// a Retro or a Survey works on no Feature
		if (onNoFeature(e.step)) continue;
		const was = found.get(e.feature);
		found.set(e.feature, {
			lastAt: was === undefined ? e.at : later(was.lastAt, e.at),
			sessions: (was?.sessions ?? 0) + 1,
			costUsd: (was?.costUsd ?? 0) + e.costUsd,
			recorded: was?.recorded ?? false
		});
	}
	return [...found]
		.map(([feature, f]) => ({ feature, ...f }))
		.sort((a, b) => (Date.parse(b.lastAt) || 0) - (Date.parse(a.lastAt) || 0));
}
