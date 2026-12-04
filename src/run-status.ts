// One run's status across the repos it builds in (docs/adr/0022): each repo's .factory/status.json shows the work in that repo, and each shows the run's own state, so the exported reader reads every repo by its root.
import type { Doing, Happened, Queued, StatusReport, WaitingOnYou } from './status.js';
import type { ItemId } from './tracker.js';

type RunDoing = Exclude<Doing, { readonly kind: 'building' }>;

export class RunStatus implements StatusReport {
	// each repo's status, by its root
	private readonly files = new Map<string, StatusReport>();
	// the repo each Feature's work is in, by the Feature; a Feature not placed is the Home repo's
	private readonly placed = new Map<ItemId, StatusReport>();
	// the run's own state last told, which a repo's status opened later starts with
	private last: RunDoing | null = null;
	private moved: string | null = null;
	private readonly home: StatusReport;

	constructor(
		homeRoot: string,
		// a repo's own status file at its root
		private readonly open: (root: string) => StatusReport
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
			if (this.moved !== null) file.codeMoved(this.moved);
		}
		this.placed.set(feature, file);
	}

	private of(feature: ItemId): StatusReport {
		return this.placed.get(feature) ?? this.home;
	}

	readonly doing = (doing: Doing) => {
		if (doing.kind === 'building') {
			this.of(doing.feature).doing(doing);
			return;
		}
		this.last = doing;
		for (const file of this.files.values()) file.doing(doing);
	};

	readonly finished = (feature: ItemId) => this.of(feature).finished(feature);

	readonly happened = (event: Happened) =>
		('feature' in event ? this.of(event.feature) : this.home).happened(event);

	readonly codeMoved = (newer: string) => {
		this.moved = newer;
		for (const file of this.files.values()) file.codeMoved(newer);
	};

	// the Queue and Waiting on you are the run's, read from its one Tracker, so the Home repo's status holds them
	readonly refreshed = (queue: Queued[], waitingOnYou: WaitingOnYou) =>
		this.home.refreshed(queue, waitingOnYou);
}
