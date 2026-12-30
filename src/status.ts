// .factory/status.json, rewritten at every change, for a status line or toasts to read.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import {
	handedBlockedOf,
	handedBlockedShape,
	handedReviewOf,
	handedReviewShape,
	handedStepsOf,
	handedStepsShape
} from './handed-review.js';
import { waitWords, type Wait } from './check-wait.js';
import { needsAPerson } from './plan.js';
import { overageStands, readingStands, type LimitReading, type LimitWarning } from './limit.js';
import type { Spend } from './spend.js';
import type {
	Building,
	ClaudeAccount,
	Doing,
	Event,
	HandBack,
	Happened,
	Named,
	PauseAccount,
	PauseState,
	Queued,
	RunFlags,
	RunLoginAt,
	RunState,
	StartSettings,
	Status,
	TrackerAccount,
	WaitingItem,
	WaitingOnYou
} from './status-shape.js';

export type {
	Building,
	ClaudeAccount,
	Doing,
	RunFlags,
	RunState,
	StartSettings,
	Event,
	HandBack,
	Happened,
	Named,
	PauseAccount,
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
	// the run's pause ended before its time, as the person's settings leave room again; builds may still run
	readonly unpaused?: () => void;
	// what the Feature's work waits for before its next command, and null as it waits no more (src/check-wait.ts)
	readonly waiting?: (feature: string, wait: Wait | null) => void;
}

// The person's settings a run goes by, as status.json shows them (docs/adr/0067).
export interface SettingsInForce {
	readonly dailyUsd: number;
	// the person's Usage reserve in percent, from `usageReserve`; left out when none is kept
	readonly usageReserve?: number;
	// whether the person's `useOverage` lets the run spend past the plan; left out when it does not
	readonly useOverage?: boolean;
	// the run's number of Slots, from `parallel`
	readonly slots?: number;
	// the run's number of Turns, from `parallelChecks`
	readonly turns?: number;
	// why the person's file does not load, while the run goes on with the last settings that did; left out while it loads
	readonly settingsFault?: string;
}

// The format of .factory/ a run writes (docs/adr/0015). It rises only on a breaking change, never when a field is added. 2: the exported reader's view holds the repo's Builds (src/builds.ts), so a client that knows only format 1 reads this file as unsupported rather than as a view without them.
export const STATUS_FORMAT = 2;

const KEEP = 10;
// hand-backs outlive `recent`, one per Feature and Ticket, so a view can say why long after
const KEEP_HANDED_BACK = 50;

type Item = Pick<HandBack, 'feature' | 'ticket'>;
const sameItem = (a: Item, b: Item) => a.feature === b.feature && a.ticket === b.ticket;

// The schema of .factory/status.json, held to src/status-shape.ts by its type. The file is read as it has always been: a field an older file lacks, or one edited by hand into something else, reads as absent, and an item of a list that is not one is left out, so one bad entry costs only itself.
const optional = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);
const known = <T extends z.ZodType>(item: T) =>
	z.array(z.unknown()).transform((items) =>
		items.flatMap((value) => {
			const read = item.safeParse(value);
			return read.success ? [read.data] : [];
		})
	);

const Window = z.enum(['fiveHour', 'weekly']);
// a warning as an older file wrote it may lack its window and fill
const Warning = z.looseObject({
	window: Window.nullable().catch(null),
	fill: z.number().nullable().catch(null),
	resetsAt: z.number().nullable(),
	readAt: z.string(),
	login: optional(z.string()),
	loginName: optional(z.string())
});
const Pause = z.looseObject({
	why: z.string(),
	until: z.string().nullable(),
	limit: optional(z.enum(['daily', 'usage', 'reserve', 'overage'])),
	window: optional(Window.nullable()),
	fill: optional(z.number().nullable()),
	reset: optional(z.string().nullable()),
	work: optional(
		z
			.looseObject({ feature: z.string(), ticket: z.string().nullable(), kept: z.boolean() })
			.nullable()
	),
	usd: optional(z.number().nullable()),
	reserve: optional(z.number().nullable()),
	overageUsedUp: optional(z.boolean().nullable()),
	logins: optional(
		known(
			z.looseObject({
				name: z.string(),
				limit: z.enum(['usage', 'reserve', 'overage']),
				window: Window.nullable().catch(null),
				until: z.iso.datetime()
			})
		)
	)
});
const BuildingSchema = z.looseObject({
	kind: z.literal('building'),
	feature: z.string(),
	title: optional(z.string()),
	ticket: z.string().nullable(),
	step: z.enum([
		'setup',
		'build',
		'quick',
		'rerun',
		'fix',
		'proof',
		'review',
		'step',
		'pullChecks',
		'conflicts',
		'feedback',
		'reviewRound',
		'preflight',
		'verify'
	]),
	round: z.number().nullable(),
	rounds: z.number().nullable(),
	session: z.string().nullable(),
	login: optional(z.string()),
	retry: optional(z.looseObject({ attempt: z.number(), of: z.number() })),
	startedAt: z.string(),
	featureStartedAt: optional(z.string()),
	tickets: optional(
		known(
			z.looseObject({
				id: z.string(),
				title: z.string(),
				state: z.enum(['built', 'building', 'waiting']),
				why: optional(z.string())
			})
		)
	),
	wait: optional(
		z.looseObject({
			run: z.enum(['check', 'baseRun', 'proofRun', 'verifier']),
			on: z.enum(['turn', 'worktree', 'baseRun']),
			ahead: optional(z.number()),
			since: z.string(),
			words: z.string()
		})
	),
	waitedUntil: optional(z.string())
});
const next = optional(z.array(z.string()));
const EventSchema = z.discriminatedUnion('kind', [
	z.looseObject({ kind: z.literal('built'), feature: z.string(), ticket: z.string() }),
	z.looseObject({
		kind: z.literal('needs-info'),
		feature: z.string(),
		ticket: z.string().nullable(),
		why: z.string(),
		next,
		...handedReviewShape,
		...handedBlockedShape,
		...handedStepsShape
	}),
	z.looseObject({
		kind: z.literal('failed'),
		feature: z.string(),
		title: optional(z.string()),
		why: z.string(),
		next,
		startedAt: optional(z.string())
	}),
	z.looseObject({
		kind: z.literal('pull'),
		feature: z.string(),
		title: optional(z.string()),
		url: z.string(),
		startedAt: optional(z.string()),
		tickets: optional(z.looseObject({ built: z.number(), total: z.number() }))
	}),
	z.looseObject({ kind: z.literal('stale'), commit: z.string() })
]);
// not loose: it is merged with an event, whose own fields it must not hand back unread, or a field the event reads as absent would meet its raw value and the merge would throw
const Seq = z.object({ seq: z.int(), at: z.string() });
const HandBackSchema = z.looseObject({
	feature: z.string(),
	ticket: z.string().nullable(),
	why: z.string(),
	next,
	...handedReviewShape,
	...handedBlockedShape,
	...handedStepsShape,
	at: z.string()
});
const Counts = optional(z.looseObject({ total: z.number(), closed: z.number() }).nullable());
const Pull = optional(
	z.looseObject({ id: z.number(), url: z.string(), built: z.array(z.string()) })
);
const Account = z.discriminatedUnion('kind', [
	z.looseObject({
		kind: z.literal('known'),
		email: z.string().min(1),
		organization: z.string().nullable()
	}),
	z.looseObject({ kind: z.literal('token') }),
	z.looseObject({ kind: z.literal('unknown') })
]);
const WhosePause = z.looseObject({
	account: Account,
	profiles: optional(
		known(
			z.looseObject({
				name: z.string().min(1),
				account: Account,
				pausedUntil: z.string().nullable().catch(null)
			})
		)
	),
	pool: optional(z.boolean())
});
const StatusSchema: z.ZodType<Status> = z.looseObject({
	format: optional(z.number()),
	trackerAccount: optional(z.looseObject({ name: z.string(), id: z.string().nullable() })),
	claudeAccount: optional(Account),
	tokenFingerprint: optional(z.string()),
	login: optional(z.string()),
	pool: optional(
		z.array(
			z.looseObject({
				name: z.string(),
				paths: z.array(z.string()),
				account: Account,
				signedOut: optional(z.boolean()),
				fromStart: optional(z.boolean()),
				pause: optional(
					z
						.looseObject({
							limit: z.enum(['usage', 'reserve', 'overage']),
							window: Window.nullable().catch(null),
							until: z.iso.datetime()
						})
						.nullable()
				)
			})
		)
	),
	at: z.string(),
	pid: z.number(),
	spentTodayUsd: z.number(),
	dailyUsd: z.number(),
	usageReserve: optional(z.number()),
	useOverage: optional(z.boolean()),
	spendingOverage: optional(Warning),
	slots: optional(z.number()),
	turns: optional(z.number()),
	settingsFault: optional(z.string()),
	flags: optional(
		z.looseObject({
			parallel: optional(z.number()),
			poll: optional(z.number()),
			profile: optional(z.string())
		})
	),
	startedWith: optional(
		z.looseObject({
			profile: optional(z.string()),
			profiles: optional(z.array(z.string())),
			assignee: optional(z.string()),
			app: optional(z.looseObject({ id: z.number(), keyFile: z.string() }))
		})
	),
	factoryAtStart: optional(
		z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]))
	),
	doing: z.union([
		z.looseObject({ kind: z.literal('idle'), nextPollAt: z.string() }),
		BuildingSchema,
		z.intersection(z.looseObject({ kind: z.literal('paused') }), Pause),
		z.looseObject({ kind: z.literal('off') })
	]),
	run: optional(z.enum(['idle', 'paused', 'building', 'off'])),
	builds: optional(known(BuildingSchema)),
	pause: optional(Pause),
	pauseAccount: optional(WhosePause),
	warnings: optional(known(Warning)),
	recent: known(z.intersection(EventSchema, Seq)),
	handedBack: optional(known(HandBackSchema)),
	watching: optional(z.boolean()),
	codeMoved: optional(z.string().nullable()),
	queue: optional(
		known(
			z.looseObject({
				id: z.string(),
				title: z.string(),
				ticketCounts: Counts,
				pull: Pull,
				repo: optional(z.string())
			})
		)
	),
	waitingOnYou: optional(
		z.looseObject({
			items: known(
				z.looseObject({
					id: z.string(),
					title: z.string(),
					kind: z.enum(['feature', 'ticket']),
					why: z.string(),
					ticketCounts: Counts,
					feature: optional(z.string()),
					pull: Pull,
					note: optional(HandBackSchema)
				})
			),
			trackerCannotList: z.boolean()
		})
	),
	refreshedAt: optional(z.string())
});

export function readStatus(path: string): Status | null {
	try {
		const read = StatusSchema.safeParse(JSON.parse(readFileSync(path, 'utf8')));
		return read.success ? read.data : null;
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
	// whose limit that pause is on, which goes with it
	private whose: PauseAccount | null = null;
	// the latest warning reading of each login's usage windows, until that window resets
	private warnings: LimitWarning[];
	// the latest reading that said the run spends past the plan, while it still does
	private overage: LimitWarning | null;
	private moved: string | null = null;
	private recent: Event[];
	private handedBack: HandBack[];
	private refresh: { queue: Queued[]; waitingOnYou: WaitingOnYou; at: string } | null = null;
	// the person's settings the run goes by now
	private settings: SettingsInForce;
	// the logins of the run's Login pool, by which of them it still uses now
	private pool: readonly RunLoginAt[] | undefined;
	// the login of the pool each Session of a busy Slot started on last, by the Session, with its Feature
	private readonly logins = new Map<string, { readonly feature: string; readonly login: string }>();
	// what each busy Slot's work waits for now, or when it last waited for something, by its Feature
	private readonly waits = new Map<string, Pick<Building, 'wait' | 'waitedUntil'>>();

	constructor(
		private readonly o: {
			readonly path: string;
			readonly spend: Spend;
			readonly now: () => Date;
			readonly pid: number;
			// the Tracker account the run is signed in as, written on every rewrite; left out when it could not be read
			readonly trackerAccount?: TrackerAccount;
			// the Claude account the run's Sessions bill, written on every rewrite; left out on a run that bills the API key
			readonly claudeAccount?: ClaudeAccount;
			// the fingerprint of the saved token the run's Sessions use, written on every rewrite; left out on a run whose account is known or that has no token
			readonly tokenFingerprint?: string;
			// the Claude login the run's Sessions use, by the path of the file its Pause is kept in, written on every rewrite; readings of another login are not kept
			readonly login?: string;
			// the logins of the run's Login pool, written on every rewrite; left out on a run on one login. A reading names the one it came from
			readonly pool?: readonly RunLoginAt[];
			// under --watch
			readonly watching?: boolean;
			// what the run was started with, written on every rewrite: the flags that win over Your settings, and the settings it takes only at start
			readonly flags?: RunFlags;
			readonly startedWith?: StartSettings;
			// what the repo's factory.json set as the run started, where the run reads it only then
			readonly factoryAtStart?: Status['factoryAtStart'];
		} & SettingsInForce
	) {
		this.settings = o;
		this.pool = o.pool;
		const last = readStatus(o.path);
		// the events go on from the last run's, so a reader that saw them does not toast them again
		this.recent = last?.recent ?? [];
		this.handedBack = last?.handedBack ?? [];
		// the read leaves out a warning edited by hand into something else
		// a reading of another login, or of none known, says nothing of this login's windows
		const used = o.pool?.filter((login) => login.fromStart !== true);
		const logins = used?.flatMap((login) => login.paths) ?? [o.login];
		const ours = (w: LimitWarning) => o.login === undefined || logins.includes(w.login);
		this.warnings = (last?.warnings ?? []).filter(ours);
		const lastOverage = last?.spendingOverage ?? null;
		this.overage =
			o.useOverage === true && lastOverage !== null && ours(lastOverage) ? lastOverage : null;
	}

	private loginTag(): { login: string } | Record<string, never> {
		return this.o.login === undefined ? {} : { login: this.o.login };
	}

	// A Session read that the run spends past the plan into paid overage, as `useOverage` allows: it stands, with the time it was read, until the window resets.
	readonly overageRead = (reading: LimitReading) => {
		this.overage = this.readNow(reading);
		this.write();
	};

	// No Session of the run spends past the plan any more, as one starts on another login's own room (src/pool-session.ts), before the window the reading is of resets.
	readonly overageEnded = () => {
		if (this.overage === null) return;
		this.overage = null;
		this.write();
	};

	// A Session read a warning of a usage window: it stands as the latest reading of that window of its login, with the time it was read, until the window resets. Another login's reading of the same window stays.
	readonly limitRead = (reading: LimitReading) => {
		const warning = this.readNow(reading);
		const others = this.warnings.filter(
			(w) => w.window !== warning.window || w.login !== warning.login
		);
		this.warnings = [...others, warning];
		this.write();
	};

	// a reading that names no login is of the run's one login
	private readNow(reading: LimitReading): LimitWarning {
		return { ...this.loginTag(), ...reading, readAt: this.o.now().toISOString() };
	}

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
				this.logins.clear();
				this.waits.clear();
				this.paused = null;
				this.rest = doing;
				break;
			case 'off':
				this.builds.clear();
				this.logins.clear();
				this.waits.clear();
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
		for (const [session, on] of this.logins)
			if (on.feature === feature) this.logins.delete(session);
		this.waits.delete(feature);
		if (this.builds.delete(feature)) this.write();
	};

	// A busy Slot's work waits to run a command, or waits no more: the wait keeps the time it began while what it says of it changes, and its end is kept as a sign of life.
	readonly waiting = (feature: string, wait: Wait | null) => {
		if (!this.builds.has(feature)) return;
		const held = this.waits.get(feature)?.wait;
		const now = this.o.now().toISOString();
		if (wait === null) {
			if (held === undefined) return;
			this.waits.set(feature, { waitedUntil: now });
		} else {
			const words = waitWords(wait);
			if (held?.words === words) return;
			this.waits.set(feature, { wait: { ...wait, since: held?.since ?? now, words } });
		}
		this.write();
	};

	// A Session of the Feature's work started on a login of the run's Login pool, or goes on with another.
	readonly sessionOn = (feature: string, session: string, login: string) => {
		this.logins.set(session, { feature, login });
		this.write();
	};

	private withLogin(build: Building): Building {
		const on = build.session === null ? undefined : this.logins.get(build.session);
		return on === undefined ? build : { ...build, login: on.login };
	}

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
				...(event.kind === 'needs-info' ? handedReviewOf(event) : {}),
				...(event.kind === 'needs-info' ? handedBlockedOf(event) : {}),
				...(event.kind === 'needs-info' ? handedStepsOf(event) : {}),
				...(event.cause === undefined ? {} : { cause: event.cause }),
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

	// The run goes by other settings from now on, or the person's file stopped loading or loads again.
	readonly settingsRead = (settings: SettingsInForce) => {
		this.settings = settings;
		// a run that may not spend past the plan says no more that it does
		if (settings.useOverage !== true) this.overage = null;
		this.write();
	};

	// A login of the run's Login pool was paused, is free again or was found signed out: `pool` is its logins as they stand now.
	readonly poolRead = (pool: readonly RunLoginAt[]) => {
		this.pool = pool;
		this.write();
	};

	// Whose limit the pause under way is on, and the profiles found to go on with; said of no pause, it is not kept.
	readonly pausedOn = (whose: PauseAccount) => {
		if (this.paused === null) return;
		this.whose = whose;
		this.write();
	};

	readonly unpaused = () => {
		this.paused = null;
		// with every Slot empty the run looks for work at once
		this.rest = { kind: 'idle', nextPollAt: this.o.now().toISOString() };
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
		const { settings } = this;
		const now = this.o.now();
		// a pause whose time has passed no longer holds the run, even if a build still runs
		const until = this.paused?.until ?? null;
		if (until !== null && Date.parse(until) <= now.getTime()) this.paused = null;
		if (this.paused === null) this.whose = null;
		// a window that has reset no longer has a reading to warn by, nor one read five hours ago that gave no reset
		this.warnings = this.warnings.filter((w) => readingStands(w, now));
		if (this.overage !== null && !overageStands(this.overage, now)) this.overage = null;
		const builds = [...this.builds.values()].map((build) => ({
			...this.withLogin(build),
			...this.waits.get(build.feature)
		}));
		// a login whose Pause has ended since it was read is free
		const pool = this.pool?.map((login) =>
			login.pause != null && Date.parse(login.pause.until) <= now.getTime()
				? { ...login, pause: null }
				: login
		);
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
			dailyUsd: settings.dailyUsd,
			...(settings.usageReserve === undefined ? {} : { usageReserve: settings.usageReserve }),
			...(settings.useOverage === true ? { useOverage: true } : {}),
			...(this.overage === null ? {} : { spendingOverage: this.overage }),
			...(settings.slots === undefined ? {} : { slots: settings.slots }),
			...(settings.turns === undefined ? {} : { turns: settings.turns }),
			...(settings.settingsFault === undefined ? {} : { settingsFault: settings.settingsFault }),
			...(this.o.flags === undefined ? {} : { flags: this.o.flags }),
			...(this.o.startedWith === undefined ? {} : { startedWith: this.o.startedWith }),
			...(this.o.factoryAtStart === undefined ? {} : { factoryAtStart: this.o.factoryAtStart }),
			...(this.o.trackerAccount === undefined ? {} : { trackerAccount: this.o.trackerAccount }),
			...(this.o.claudeAccount === undefined ? {} : { claudeAccount: this.o.claudeAccount }),
			...(this.o.tokenFingerprint === undefined
				? {}
				: { tokenFingerprint: this.o.tokenFingerprint }),
			...this.loginTag(),
			...(pool === undefined ? {} : { pool }),
			doing,
			run,
			builds,
			...(this.paused === null ? {} : { pause: this.paused }),
			...(this.whose === null ? {} : { pauseAccount: this.whose }),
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
