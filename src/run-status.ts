// One run's status across the repos it builds in (docs/adr/0022): each repo's .factory/status.json shows the work in that repo, and each shows the run's own state, so the exported reader reads every repo by its root.
import type { LimitReading } from './limit.js';
import type {
	Doing,
	Happened,
	PauseAccount,
	Queued,
	SettingsInForce,
	StatusReport,
	WaitingOnYou
} from './status.js';
import type { RunLoginAt } from './status-shape.js';
import type { ItemId } from './tracker.js';

type RunDoing = Exclude<Doing, { readonly kind: 'building' }>;

// A repo's status, with what it keeps of the Claude login's usage windows (docs/adr/0019), where it keeps them
type RepoStatus = StatusReport & {
	readonly limitRead?: (reading: LimitReading) => void;
	readonly overageRead?: (reading: LimitReading) => void;
	readonly overageEnded?: () => void;
	readonly settingsRead?: (settings: SettingsInForce) => void;
	readonly poolRead?: (pool: readonly RunLoginAt[]) => void;
	readonly pausedOn?: (whose: PauseAccount) => void;
	readonly sessionOn?: (feature: ItemId, session: string, login: string) => void;
};

export class RunStatus implements StatusReport {
	// each repo's status, by its root
	private readonly files = new Map<string, RepoStatus>();
	// the repo each Feature's work is in, by the Feature; a Feature not placed is the Home repo's
	private readonly placed = new Map<ItemId, RepoStatus>();
	// the run's own state last told, which a repo's status opened later starts with
	private last: RunDoing | null = null;
	// whose limit that state is Paused on, for the same
	private whose: PauseAccount | null = null;
	private moved: string | null = null;
	// the Ticket each busy Slot works on, by its Feature; none while it works on the Feature as a whole
	private readonly tickets = new Map<ItemId, ItemId>();
	private readonly home: RepoStatus;

	constructor(
		homeRoot: string,
		// a repo's own status file at its root
		private readonly open: (root: string) => RepoStatus
	) {
		this.home = open(homeRoot);
		this.files.set(homeRoot, this.home);
	}

	// The Feature's work from now on is in the repo at `root`.
	place(feature: ItemId, root: string): void {
		let file = this.files.get(root);
		if (file === undefined) {
			file = this.open(root);
			this.files.set(root, file);
			if (this.last !== null) file.doing(this.last);
			if (this.whose !== null) file.pausedOn?.(this.whose);
			if (this.moved !== null) file.codeMoved(this.moved);
		}
		this.placed.set(feature, file);
	}

	private of(feature: ItemId): RepoStatus {
		return this.placed.get(feature) ?? this.home;
	}

	readonly doing = (doing: Doing) => {
		if (doing.kind === 'building') {
			if (doing.ticket === null) this.tickets.delete(doing.feature);
			else this.tickets.set(doing.feature, doing.ticket);
			this.of(doing.feature).doing(doing);
			return;
		}
		this.last = doing;
		this.whose = null;
		for (const file of this.files.values()) file.doing(doing);
	};

	readonly finished = (feature: ItemId) => {
		this.tickets.delete(feature);
		this.of(feature).finished(feature);
	};

	// The Ticket the Feature's Slot works on now; null while it works on the Feature as a whole, or on nothing.
	readonly ticketOf = (feature: ItemId): ItemId | null => this.tickets.get(feature) ?? null;

	// A Session of the Feature's work started on a login of the run's Login pool, which the status of the repo it is in shows.
	readonly sessionOn = (feature: ItemId, session: string, login: string) =>
		this.of(feature).sessionOn?.(feature, session, login);

	readonly waiting: NonNullable<StatusReport['waiting']> = (feature, wait) =>
		this.of(feature).waiting?.(feature, wait);

	readonly happened = (event: Happened) =>
		('feature' in event ? this.of(event.feature) : this.home).happened(event);

	readonly codeMoved = (newer: string) => {
		this.moved = newer;
		for (const file of this.files.values()) file.codeMoved(newer);
	};

	// a usage window's warning and spending past the plan are the Claude login's, so every repo's status shows them
	readonly limitRead = (reading: LimitReading) => {
		for (const file of this.files.values()) file.limitRead?.(reading);
	};

	readonly overageRead = (reading: LimitReading) => {
		for (const file of this.files.values()) file.overageRead?.(reading);
	};

	readonly overageEnded = () => {
		for (const file of this.files.values()) file.overageEnded?.();
	};

	// the run goes by one person's settings in every repo; a repo's status opened later is opened with those in force then
	readonly settingsRead = (settings: SettingsInForce) => {
		for (const file of this.files.values()) file.settingsRead?.(settings);
	};

	// the Login pool is the whole run's; a repo's status opened later is opened with its logins as they stand then
	readonly poolRead = (pool: readonly RunLoginAt[]) => {
		for (const file of this.files.values()) file.poolRead?.(pool);
	};

	// the Pause is the whole run's, so every repo's status says whose limit it is on
	readonly pausedOn = (whose: PauseAccount) => {
		this.whose = whose;
		for (const file of this.files.values()) file.pausedOn?.(whose);
	};

	readonly unpaused = () => {
		this.last = null;
		this.whose = null;
		for (const file of this.files.values()) file.unpaused?.();
	};

	// the Queue and Waiting on you are the run's, read from its one Tracker, so the Home repo's status holds them
	readonly refreshed = (queue: Queued[], waitingOnYou: WaitingOnYou) =>
		this.home.refreshed(queue, waitingOnYou);
}
