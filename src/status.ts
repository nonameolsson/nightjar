// .factory/status.json, rewritten at every change, for a status line or toasts to read.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { needsAPerson } from './plan.js';
import { overageStands, type LimitReading, type LimitWarning } from './limit.js';
import type { Spend } from './spend.js';
import type {
	Building,
	Doing,
	Event,
	HandBack,
	Happened,
	Named,
	PauseState,
	Queued,
	RunState,
	Status,
	TrackerAccount,
	WaitingItem,
	WaitingOnYou
} from './status-shape.js';

export type {
	Building,
	Doing,
	RunState,
	Event,
	HandBack,
	Happened,
	Named,
	PauseDetail,
	PauseState,
	Queued,
	Status,
	TicketCounts,
	TicketProgress,
	TrackerAccount,
	WaitingItem,
	WaitingOnYou
} from './status-shape.js';

// The Tickets among `tickets` that need info or a person, as Waiting on you lists them.
export const waitingTickets = (
	tickets: readonly (Named & { readonly why?: string })[],
	feature: string
) =>
	tickets.filter(needsAPerson).map((t): WaitingItem => ({
		kind: 'ticket',
		id: t.id,
		title: t.title,
		why: t.why ?? '',
		feature
	}));

// When the Feature being built began; a file older than featureStartedAt has only the step's start.
export const featureStart = (doing: Building) => doing.featureStartedAt ?? doing.startedAt;

// The builds a status shows, oldest first: `builds` when the file has it, else the one build `doing` holds.
export const buildsOf = (status: Pick<Status, 'doing' | 'builds'>): readonly Building[] =>
	status.builds ?? (status.doing.kind === 'building' ? [status.doing] : []);

// The build whose step runs Session `id`, read from a status file that may say nothing of its builds.
export function buildOfSession(status: Status | null, id: string): Building | undefined {
	if (status === null) return undefined;
	try {
		return buildsOf(status).find((b) => b.session === id);
	} catch {
		return undefined;
	}
}

// Whether Session `id` is still being written, by what status.json and the ledger say; whether the run's process is alive is the caller's to ask. A build's step must name it, and the ledger must have no line for it from that step's start on (`ended` holds the times its lines were written). A fix round resumes a Session the ledger already has a line for, so only a newer line says this run of it ended; a Session no build names any more, as after a run killed mid-Session and started again, has ended whatever the ledger says.
export function sessionGoing(status: Status | null, id: string, ended: readonly number[]): boolean {
	const build = buildOfSession(status, id);
	if (build === undefined) return false;
	const start = Date.parse(build.startedAt);
	return !ended.some((at) => at >= start);
}

export const statusPath = (root: string) => join(root, '.factory', 'status.json');

// What the build loop tells the status file; a spec records it instead.
export interface StatusReport {
	// A building update changes only its Feature's entry. idle and off come with every Slot empty; paused holds the run while builds may still run.
	readonly doing: (doing: Doing) => void;
	// the Feature's work ended and its Slot is free, so its entry leaves `builds`
	readonly finished: (feature: string) => void;
	readonly happened: (event: Happened) => void;
	// newer Nightjar code than the one running: its version or commit
	readonly codeMoved: (newer: string) => void;
	// the Queue and Waiting on you, which the loop refreshes between Features and on each idle poll
	readonly refreshed: (queue: Queued[], waitingOnYou: WaitingOnYou) => void;
}

// The format of .factory/ a run writes (docs/adr/0015). It rises only on a breaking change, never when a field is added.
export const STATUS_FORMAT = 1;

const KEEP = 10;
// hand-backs outlive `recent`, one per Feature and Ticket, so a view can say why long after
const KEEP_HANDED_BACK = 50;

type Item = Pick<HandBack, 'feature' | 'ticket'>;
const sameItem = (a: Item, b: Item) => a.feature === b.feature && a.ticket === b.ticket;

// A warning as the status file wrote it: its time read is a string and its reset a number or null.
const isWarning = (value: unknown): value is LimitWarning => {
	if (typeof value !== 'object' || value === null) return false;
	const { readAt, resetsAt } = value as { readAt?: unknown; resetsAt?: unknown };
	return typeof readAt === 'string' && (resetsAt === null || typeof resetsAt === 'number');
};

const StatusSchema = z.looseObject({
	recent: z.array(z.looseObject({ seq: z.int() }))
});

export function readStatus(path: string): Status | null {
	try {
		const value: unknown = JSON.parse(readFileSync(path, 'utf8'));
		return StatusSchema.safeParse(value).success ? (value as Status) : null;
	} catch {
		return null;
	}
}

export class StatusFile implements StatusReport {
	// each busy Slot's build by its Feature, oldest first: a Feature is never in two Slots, and an update changes only its own entry
	private builds = new Map<string, Building>();
	// what the run does with no build to show
	private rest: Extract<Doing, { kind: 'idle' | 'off' }> = { kind: 'off' };
	// the pause the run is under, which running builds do not end
	private paused: PauseState | null = null;
	// the latest warning reading of each usage window, until that window resets
	private warnings: LimitWarning[];
	// the latest reading that said the run spends past the plan, while it still does
	private overage: LimitWarning | null;
	private moved: string | null = null;
	private recent: Event[];
	private handedBack: HandBack[];
	private refresh: { queue: Queued[]; waitingOnYou: WaitingOnYou; at: string } | null = null;

	constructor(
		private readonly o: {
			readonly path: string;
			readonly spend: Spend;
			readonly now: () => Date;
			readonly pid: number;
			readonly dailyUsd: number;
			// the person's Usage reserve in percent, from `usageReserve`; left out when none is kept
			readonly usageReserve?: number;
			// whether the person's `useOverage` lets the run spend past the plan; left out when it does not
			readonly useOverage?: boolean;
			// the run's number of Slots, from `parallel`
			readonly slots?: number;
			// the Tracker account the run is signed in as, written on every rewrite; left out when it could not be read
			readonly trackerAccount?: TrackerAccount;
			// under --watch
			readonly watching?: boolean;
		}
	) {
		const last = readStatus(o.path);
		// the events go on from the last run's, so a reader that saw them does not toast them again
		this.recent = last?.recent ?? [];
		this.handedBack = last?.handedBack ?? [];
		// a file edited by hand may hold anything under `warnings`
		const kept: unknown = last?.warnings;
		this.warnings = Array.isArray(kept) ? kept.filter(isWarning) : [];
		const over: unknown = last?.spendingOverage;
		this.overage = this.o.useOverage === true && isWarning(over) ? over : null;
	}

	// A Session read that the run spends past the plan into paid overage, as `useOverage` allows: it stands, with the time it was read, until the window resets.
	readonly overageRead = (reading: LimitReading) => {
		this.overage = { ...reading, readAt: this.o.now().toISOString() };
		this.write();
	};

	// A Session read a warning of a usage window: it stands as that window's latest reading, with the time it was read, until the window resets.
	readonly limitRead = (reading: LimitReading) => {
		const warning: LimitWarning = { ...reading, readAt: this.o.now().toISOString() };
		this.warnings = [...this.warnings.filter((w) => w.window !== reading.window), warning];
		this.write();
	};

	readonly doing = (doing: Doing) => {
		switch (doing.kind) {
			case 'building': {
				// a Feature that starts building again is no longer handed back; its waiting Tickets still are
				if (!this.builds.has(doing.feature)) {
					const own: Item = { feature: doing.feature, ticket: null };
					this.handedBack = this.handedBack.filter((h) => !sameItem(h, own));
					// no Slot takes work while the run is paused, so a Feature that starts means the pause is over
					this.paused = null;
				}
				// a Ticket Nightjar builds again is no longer handed back; its reason would be stale
				if (doing.ticket !== null) {
					const own: Item = { feature: doing.feature, ticket: doing.ticket };
					this.handedBack = this.handedBack.filter((h) => !sameItem(h, own));
				}
				this.builds.set(doing.feature, doing);
				break;
			}
			case 'paused': {
				// A Feature's own pause names no time; the run's, which the queue sets, says when every Slot goes on. A Feature that pauses inside the run's pause keeps that time, so the pause still ends.
				const until = this.paused?.until ?? null;
				const held = until !== null && Date.parse(until) > this.o.now().getTime();
				if (doing.until !== null || !held) {
					const { kind: _kind, ...state } = doing;
					this.paused = state;
				}
				break;
			}
			case 'idle':
				// idle comes only with every Slot empty
				this.builds.clear();
				this.paused = null;
				this.rest = doing;
				break;
			case 'off':
				this.builds.clear();
				this.paused = null;
				this.rest = doing;
				// with no run going there is no Queue
				this.refresh = null;
				break;
		}
		this.write();
	};

	// A Slot's work ended: its entry goes, and no other Slot's changes.
	readonly finished = (feature: string) => {
		if (this.builds.delete(feature)) this.write();
	};

	readonly happened = (event: Happened) => {
		const seq = (this.recent.at(-1)?.seq ?? 0) + 1;
		const at = this.o.now().toISOString();
		this.recent = [...this.recent, { ...event, seq, at }].slice(-KEEP);
		if (event.kind === 'needs-info' || event.kind === 'failed') {
			const handBack: HandBack = {
				feature: event.feature,
				ticket: event.kind === 'needs-info' ? event.ticket : null,
				why: event.why,
				...(event.next === undefined ? {} : { next: event.next }),
				at
			};
			const others = this.handedBack.filter((h) => !sameItem(h, handBack));
			this.handedBack = [...others, handBack].slice(-KEEP_HANDED_BACK);
		}
		this.write();
	};

	readonly codeMoved = (newer: string) => {
		this.moved = newer;
		this.write();
	};

	readonly refreshed = (queue: Queued[], waitingOnYou: WaitingOnYou) => {
		this.refresh = { queue, waitingOnYou, at: this.o.now().toISOString() };
		this.write();
	};

	// While a Feature builds, its own Tickets that need info or a person stand in place of the last Feature's
	private waitingOnYou(found: WaitingOnYou): WaitingOnYou {
		if (this.builds.size === 0) return found;
		const tickets = [...this.builds.values()].flatMap((b) =>
			waitingTickets(b.tickets ?? [], b.feature)
		);
		return { ...found, items: [...found.items.filter((i) => i.kind === 'feature'), ...tickets] };
	}

	private write() {
		const now = this.o.now();
		// a pause whose time has passed no longer holds the run, even if a build still runs
		const until = this.paused?.until ?? null;
		if (until !== null && Date.parse(until) <= now.getTime()) this.paused = null;
		// a window that has reset no longer has a reading to warn by
		this.warnings = this.warnings.filter(
			(w) => w.resetsAt === null || w.resetsAt * 1000 > now.getTime()
		);
		if (this.overage !== null && !overageStands(this.overage, now)) this.overage = null;
		const builds = [...this.builds.values()];
		const oldest = builds[0];
		let run: RunState = this.rest.kind;
		if (this.paused !== null) run = 'paused';
		else if (oldest !== undefined) run = 'building';
		const doing: Doing =
			oldest ?? (this.paused === null ? this.rest : { kind: 'paused', ...this.paused });
		const status: Status = {
			format: STATUS_FORMAT,
			at: now.toISOString(),
			pid: this.o.pid,
			spentTodayUsd: this.o.spend.today(now),
			dailyUsd: this.o.dailyUsd,
			...(this.o.usageReserve === undefined ? {} : { usageReserve: this.o.usageReserve }),
			...(this.o.useOverage === true ? { useOverage: true } : {}),
			...(this.overage === null ? {} : { spendingOverage: this.overage }),
			...(this.o.slots === undefined ? {} : { slots: this.o.slots }),
			...(this.o.trackerAccount === undefined ? {} : { trackerAccount: this.o.trackerAccount }),
			doing,
			run,
			builds,
			...(this.paused === null ? {} : { pause: this.paused }),
			...(this.warnings.length === 0 ? {} : { warnings: this.warnings }),
			...(this.o.watching === true ? { watching: true } : {}),
			recent: this.recent,
			...(this.handedBack.length === 0 ? {} : { handedBack: this.handedBack }),
			codeMoved: this.moved,
			...(this.refresh === null
				? {}
				: {
						queue: this.refresh.queue,
						waitingOnYou: this.waitingOnYou(this.refresh.waitingOnYou),
						refreshedAt: this.refresh.at
					})
		};
		mkdirSync(dirname(this.o.path), { recursive: true });
		const temp = `${this.o.path}.${String(this.o.pid)}.tmp`;
		writeFileSync(temp, `${JSON.stringify(status, null, '\t')}\n`);
		renameSync(temp, this.o.path);
	}
}
