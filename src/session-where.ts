// Where a Session sits, for its page's header: which Build of its Feature it belongs to, the Build's base and branch, its try, its model and effort, its commit and the draft pull request. Pure over what `.factory/` already keeps: the Builds (src/builds.ts), the ledger, the Feature's Logbook and the Transcript's lines. A fact none of them has is left out, never guessed.
import type { Build } from './builds.js';
import type { SessionView } from './logbook-reader.js';
import type { LogbookEntry } from './logbook.js';
import { DEFAULT_STUCK_MINUTES } from './person-config.js';
import { handedForReview } from './review-choices.js';
import { onNoFeature, type Entry } from './spend.js';
import type { Building } from './status-shape.js';
import type { ItemId } from './tracker.js';
import type { PullMark } from './ui-pull-facts.js';
import { KIND_TEXT } from './view-text.js';

// What a running Session is, from the Slot that holds it, as the ledger has no line for it yet.
export interface RunningSession {
	readonly feature: ItemId;
	readonly ticket: string | null;
	readonly kind: Entry['step'] | null;
}

export interface SessionWhere {
	// the Feature the Session works on; null for a Retro or a Survey, which works on none, and for a Session nothing names
	readonly feature: ItemId | null;
	// the repo whose .factory/ holds the Session, by the name the Fleet gives it; null where none is known
	readonly repo: string | null;
	// whether that is the Home repo, so its Logbook link needs no repo
	readonly home: boolean;
	// the Feature's branch and the one it is cut from, where the Logbook names them
	readonly base: string | null;
	readonly branch: string | null;
	// which Build of the Feature it belongs to, counted from 1 in the order they began; null where the Logbook names none, and whether that Build is in flight
	readonly build: number | null;
	readonly building: boolean;
	// its try, after a passing failure; null for a first try that was not retried
	readonly attempt: number | null;
	// the model(s) it ran on
	readonly model: string | null;
	// the effort its latest ledger line names, `value` null where that line is older than the record; null where the ledger has no line for it yet
	readonly effort: { readonly value: string | null } | null;
	// the login of the run's Login pool it runs on now; null, or left out, once it has ended, as each ledger line names its own, and without a pool
	readonly login?: string | null;
	// the commit its Ticket built
	readonly commit: string | null;
	// the draft pull request its Feature has by then
	readonly pullUrl: string | null;
	// what the Code host's last read says of that pull request now, worst first; left out where the page has no read of it
	readonly pullFacts?: readonly PullMark[];
	// what it is while it runs with no ledger line yet; null otherwise
	readonly running: RunningSession | null;
	// whether its Build was handed back because its Review still asks for changes, so Give the Go says what it starts (src/review-choices.ts)
	readonly review: boolean;
	// while it runs: since when (its step's start, from the Slot), when its Transcript was last written (null before its first line), and how long it may write nothing before the Fleet calls it Stuck; left out, or null, once it has ended
	readonly alive?: Alive | null;
}

export interface Alive {
	readonly startedAt: string;
	readonly wroteAt: string | null;
	readonly stuckMs: number;
	// what its Build waits for before a command runs, in the words every view says it in, which keeps it from being Stuck; left out while it waits for nothing
	readonly wait?: string;
	// when its Build last ended such a wait, which counts as a sign of life; left out before it ever waited
	readonly waitedUntil?: string;
	// when the page read it, which the head's figures are written as of, so they read before the page's script ticks them
	readonly readAt: string;
}

export interface WhereInput {
	readonly session: SessionView;
	// every line of the ledger
	readonly entries: readonly Entry[];
	// the Builds of the repo that holds the Session (`readBuilds`), read only for a Session that works on a Feature
	readonly builds: () => readonly Build[];
	// a Feature's Logbook, oldest first
	readonly book: (feature: ItemId) => readonly LogbookEntry[];
	// the Slot's work while the Session runs; null when it does not
	readonly slot: Building | null;
	readonly repo: string | null;
	readonly home: boolean;
	// when the Session's Transcript was last written, and the person's Stuck limit (`stuckMinutes`), for a running Session's head; left out, its last line is not known and the limit is 10 minutes
	readonly wroteAt?: string | null;
	readonly stuckMs?: number;
	// when the page reads it; left out, now
	readonly readAt?: string;
}

const isKind = (step: string): step is Entry['step'] => step in KIND_TEXT;

// The Build a Session belongs to: the one in flight while it runs, else the latest to begin by the time its ledger line was written.
function buildOf(
	builds: readonly Build[],
	feature: ItemId,
	endedAt: number | null,
	live: boolean
): Build | null {
	const own = builds
		.filter((b) => b.feature === feature && b.state !== 'queued')
		.sort((a, b) => a.nth - b.nth);
	if (live) return own.findLast((b) => b.state === 'building') ?? null;
	if (endedAt === null) return null;
	return own.findLast((b) => b.startedAt !== null && Date.parse(b.startedAt) <= endedAt) ?? null;
}

// The try of a ledger line: one more than the run of lines before it for the same work that each failed with a passing fault. Null for a first try that no retry followed.
function attemptOf(entries: readonly Entry[], run: SessionView['runs'][number]): number | null {
	const same = entries.filter(
		(e) =>
			e.feature === run.feature &&
			e.ticket === run.ticket &&
			e.step === run.kind &&
			e.axis === run.axis
	);
	const at = same.findIndex((e) => e.session === run.id && e.at === run.at);
	if (at === -1) return null;
	let n = 1;
	for (let i = at - 1; i >= 0 && same[i]?.failure === 'passing'; i -= 1) n += 1;
	return n > 1 || run.failure === 'passing' ? n : null;
}

// The model a Transcript's latest start names; Claude Code writes it on its `init` line.
function modelOfTranscript(lines: readonly string[]): string | null {
	for (const text of lines.toReversed()) {
		if (!text.includes('"init"')) continue;
		try {
			const line: unknown = JSON.parse(text);
			if (typeof line !== 'object' || line === null) continue;
			const field = (key: string): unknown => (key in line ? Reflect.get(line, key) : undefined);
			const model = field('model');
			const [type, subtype] = [field('type'), field('subtype')];
			if (type === 'system' && subtype === 'init' && typeof model === 'string' && model !== '')
				return model;
		} catch {
			// a line still being written
		}
	}
	return null;
}

export function sessionWhere(input: WhereInput): SessionWhere {
	const { session, entries, slot } = input;
	const run = session.runs.at(-1);
	const live = slot !== null;
	const running: RunningSession | null =
		live && session.runs.length === 0
			? {
					feature: slot.feature,
					ticket: slot.ticket,
					// the setup and the flake re-run are no kind of Session
					kind: isKind(slot.step) ? slot.step : null
				}
			: null;
	// a Retro or a Survey works on no Feature
	const feature =
		run === undefined ? (slot?.feature ?? null) : onNoFeature(run.kind) ? null : run.feature;
	const endedAt = run === undefined ? null : Date.parse(run.at);
	const builds = feature === null ? [] : input.builds();
	const build =
		feature === null
			? null
			: buildOf(builds, feature, Number.isNaN(endedAt) ? null : endedAt, live);
	// the Ticket's commit in this Build's stretch of the Logbook
	const ticket = run === undefined ? (slot?.ticket ?? null) : run.ticket;
	let commit: string | null = null;
	if (build !== null && ticket !== null) {
		const from = build.startedAt === null ? 0 : Date.parse(build.startedAt);
		const next = builds
			.filter((b) => b.feature === build.feature && b.nth > build.nth && b.startedAt !== null)
			.map((b) => Date.parse(b.startedAt ?? ''))
			.filter((t) => !Number.isNaN(t))
			.sort((a, b) => a - b)[0];
		const found = input
			.book(build.feature)
			.findLast(
				(e) =>
					e.kind === 'ticketBuilt' &&
					e.ticket === ticket &&
					Date.parse(e.at) >= from &&
					(next === undefined || Date.parse(e.at) < next)
			);
		if (found?.kind === 'ticketBuilt') commit = found.commit;
	}
	let attempt: number | null = null;
	if (live && slot.retry !== undefined)
		attempt = slot.retry.attempt > 1 ? slot.retry.attempt : null;
	else if (run !== undefined && !live) attempt = attemptOf(entries, run);
	const models = run?.models ?? [];
	const model = models.length > 0 ? models.join(', ') : modelOfTranscript(session.transcript);
	return {
		feature,
		repo: input.repo,
		home: input.home,
		base: build?.base ?? null,
		branch: build?.branch ?? null,
		build: build?.nth ?? null,
		building: build?.state === 'building',
		attempt,
		model,
		effort: run === undefined ? null : { value: run.effort ?? null },
		login: slot?.login ?? null,
		commit,
		pullUrl: build?.pullUrl ?? null,
		running,
		alive: live
			? {
					startedAt: slot.startedAt,
					wroteAt: input.wroteAt ?? null,
					stuckMs: input.stuckMs ?? DEFAULT_STUCK_MINUTES * 60_000,
					...(slot.wait === undefined ? {} : { wait: slot.wait.words }),
					...(slot.waitedUntil === undefined ? {} : { waitedUntil: slot.waitedUntil }),
					readAt: input.readAt ?? new Date().toISOString()
				}
			: null,
		review: build?.state === 'handedBack' && handedForReview(build.reason, build.handed ?? null)
	};
}
