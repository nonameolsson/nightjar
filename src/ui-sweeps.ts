// What `nightjar ui` reads of the Sweeps for the Fleet's grids (docs/adr/0023): each open Sweep from the Tracker, and for each Feature under it the draft, its Pull checks and whether its change is in release, from the Code host of the Feature's repo. Read-only: a Sweep's grid never makes a Feature, gives a Signal or makes the cherry-pick into a release branch.
import { featureOfBody } from './build.js';
import { newRequest } from './feedback-round.js';
import {
	nightjarPulls,
	type NightjarDraft,
	type OpenPull,
	type ReleaseState
} from './code-host.js';
import { pullOfUrl } from './measures-cache.js';
import { publishedByNightjar } from './publish.js';
import { repoOf, reposOf, sameRepo } from './repo-line.js';
import { why } from './say.js';
import type { ItemId } from './tracker.js';
import { checksOf, loggedPulls } from './ui-pulls.js';
import {
	TRACKER_EVERY_MS,
	type PageTracker,
	type SweepAccess,
	type SweepCodeHost
} from './ui-tracker.js';
import type { RecordedRepo } from './repo-record.js';

// What a Sweep's grid says of a Feature's pull request: a draft, one that is published (out of draft), one that merged, or one closed without merging
export type DraftWord = 'draft' | 'published' | 'merged' | 'closed';

// Its Pull checks, as the page says them elsewhere
export type ChecksWord = 'green' | 'red' | 'running';

// One Feature under a Sweep, which is one row of its grid.
export interface SweepRow {
	readonly feature: ItemId;
	readonly title: string;
	// the repo its `**Repo:**` line names; null for a Feature with no usable line
	readonly repo: string | null;
	// whether its repo is still on the Sweep's `**Repos:**` line; a repo taken off keeps its Feature
	readonly inSweep: boolean;
	// each null where the page cannot say: no Code host for the repo, no pull request yet, or a Code host that does not tell
	readonly draft: DraftWord | null;
	readonly checks: ChecksWord | null;
	// what else stands in the way of an open pull request, as the Code host reads it: a conflict with its base, a trusted reviewer's request for changes; left out where it has neither or the page cannot say
	readonly conflict?: true;
	readonly changes?: true;
	// only for a merged pull request
	readonly release: ReleaseState | null;
	// the pull request's address, where the Code host or this machine's Logbook gives it, so the row links it whoever built it
	readonly url?: string;
}

export interface SweepRead {
	readonly id: ItemId;
	readonly title: string;
	readonly rows: readonly SweepRow[];
}

type Facts = Pick<SweepRow, 'draft' | 'checks' | 'release' | 'conflict' | 'changes' | 'url'>;

const UNKNOWN: Facts = { draft: null, checks: null, release: null };

// one repo's pull requests, read once for every Feature of it
interface RepoCode {
	readonly host: SweepCodeHost;
	readonly open: readonly OpenPull[];
	readonly drafts: readonly NightjarDraft[] | undefined;
	// whether the open list was read, so a pull request not on it is closed or merged rather than unknown
	readonly listed: boolean;
	// each Feature's latest pull request that this machine's Logbook shows opened, which the open list lacks once it merged or closed
	readonly logged: ReadonlyMap<string, string>;
}

export interface SweepSource {
	readonly access: SweepAccess;
	// where a repo's .factory/ is, when the person's run has built there
	readonly rootOf: (repo: string) => string | null;
}

// The reader of the Sweeps: one call reads every open Sweep and its Features' pull requests. A merged or closed pull request cannot change, and a change in release stays there, so each is asked once for the life of the reader.
export function sweepsReader(source: SweepSource): () => Promise<SweepRead[]> {
	const { access } = source;
	const settled = new Map<string, 'merged' | 'closed'>();
	const released = new Set<string>();
	return async () => {
		const repos = new Map<string, Promise<RepoCode | null>>();
		const readRepo = async (repo: string): Promise<RepoCode | null> => {
			const host = access.codeHostOf(repo);
			if (host === undefined) return null;
			let open: readonly OpenPull[] = [];
			let drafts: readonly NightjarDraft[] | undefined;
			let listed = false;
			try {
				if (host.openPulls !== undefined) {
					open = await nightjarPulls({
						branchPrefixes: host.branchPrefixes,
						openPulls: host.openPulls.bind(host)
					});
					listed = true;
				}
				drafts = await host.nightjarDrafts?.();
			} catch {
				// a nicety: the row says nothing of this repo's pull requests, and the next read tries again
				return null;
			}
			const root = source.rootOf(repo);
			const logged = new Map<string, string>();
			if (root !== null) for (const [url, feature] of loggedPulls(root)) logged.set(feature, url);
			return { host, open, drafts, listed, logged };
		};
		const codeOf = (repo: string) => {
			const key = repo.toLowerCase();
			let found = repos.get(key);
			if (found === undefined) {
				found = readRepo(repo);
				repos.set(key, found);
			}
			return found;
		};
		const factsOf = async (feature: ItemId, repo: string): Promise<Facts> => {
			const code = await codeOf(repo);
			if (code === null) return UNKNOWN;
			const own = code.open.find((p) => featureOfBody(p.body) === feature);
			if (own !== undefined) {
				const d = code.drafts?.find((x) => x.pull.id === own.pull.id);
				// a draft Nightjar has not published; one a person marked ready, or Nightjar published, is out of draft
				const draft: DraftWord | null =
					code.drafts === undefined
						? null
						: d !== undefined && !publishedByNightjar(d.body)
							? 'draft'
							: 'published';
				return {
					draft,
					checks: d === undefined ? null : (checksOf(d) ?? null),
					release: null,
					url: own.pull.url,
					...(d?.conflicts === 'yes' ? { conflict: true as const } : {}),
					...(newRequest(own) === null ? {} : { changes: true as const })
				};
			}
			const logged = code.logged.get(feature);
			const pull = logged === undefined ? null : pullOfUrl(logged);
			if (logged === undefined || pull === null || code.host.pullState === undefined)
				return UNKNOWN;
			// a pull request is known by its repo and its address
			const url = `${repo.toLowerCase()}\n${logged}`;
			let state = settled.get(url);
			if (state === undefined) {
				try {
					const read = await code.host.pullState(pull);
					// not merged and not on an open list that was read is closed; with no list it may be open
					if (read.merged) state = 'merged';
					else if (code.listed) state = 'closed';
				} catch {
					return UNKNOWN;
				}
				if (state === undefined) return UNKNOWN;
				settled.set(url, state);
			}
			if (state === 'closed') return { draft: 'closed', checks: null, release: null, url: logged };
			if (released.has(url))
				return { draft: 'merged', checks: null, release: 'in release', url: logged };
			let release: ReleaseState | null = null;
			try {
				release = (await code.host.releaseState?.(pull)) ?? null;
			} catch {
				// the cell stays blank until the next read
			}
			if (release === 'in release') released.add(url);
			return { draft: 'merged', checks: null, release, url: logged };
		};
		const reads: SweepRead[] = [];
		for (const id of await access.tracker.sweeps()) {
			const sweep = await access.tracker.sweep(id);
			if (typeof sweep === 'string') continue;
			const listed = reposOf(sweep.body);
			const on = listed !== null && 'repos' in listed ? listed.repos : [];
			const rows = await Promise.all(
				sweep.features.map(async (f): Promise<SweepRow> => {
					const named = repoOf(f.body);
					const repo = named !== null && 'repo' in named ? named.repo : null;
					return {
						feature: f.id,
						title: f.title,
						repo,
						inSweep: repo !== null && on.some((r) => sameRepo(r, repo)),
						...(repo === null ? UNKNOWN : await factsOf(f.id, repo))
					};
				})
			);
			reads.push({ id, title: sweep.title, rows });
		}
		return reads;
	};
}

// The reader of the Sweeps through the page's Tracker, opened on the first read; none where the Tracker reads no Sweeps or the page has no Home repo name to match a repo against.
export function sweepsFrom(
	page: () => Promise<PageTracker<unknown>>,
	home: { readonly root: string; readonly repos: () => readonly RecordedRepo[] }
): () => Promise<SweepRead[]> {
	let made: { readonly access: SweepAccess; readonly read: () => Promise<SweepRead[]> } | null =
		null;
	return async () => {
		const { sweeps: access } = await page();
		if (access === undefined) return [];
		if (made?.access !== access) {
			const rootOf = (repo: string): string | null =>
				sameRepo(repo, access.home)
					? home.root
					: (home.repos().find((r) => sameRepo(r.name, repo))?.root ?? null);
			made = { access, read: sweepsReader({ access, rootOf }) };
		}
		return made.read();
	};
}

// What the page knows of the Sweeps: the last read, kept when a later read fails.
export interface SweepsKnown {
	readonly reads: readonly SweepRead[];
	// null when the last read went well
	readonly fault: { readonly at: string; readonly why: string } | null;
}

export const NO_SWEEPS: SweepsKnown = { reads: [], fault: null };

export interface SweepsWatchOptions {
	readonly read: () => Promise<readonly SweepRead[]>;
	// told after each read, whether it went well or not
	readonly changed: () => void;
	readonly every?: (ms: number, tick: () => void) => () => void;
	readonly now?: () => Date;
}

export interface SweepsWatch {
	readonly known: () => SweepsKnown;
	// the read in flight, done at once when there is none
	readonly reading: () => Promise<void>;
	readonly stop: () => void;
}

const everyMs = (ms: number, tick: () => void) => {
	const timer = setInterval(tick, ms);
	return () => clearInterval(timer);
};

// Reads the Sweeps at once and every TRACKER_EVERY_MS, with the Tracker, one read at a time; a failed read keeps the last and says why.
export function watchSweeps(o: SweepsWatchOptions): SweepsWatch {
	const now = o.now ?? (() => new Date());
	let known = NO_SWEEPS;
	let inFlight: Promise<void> | null = null;
	let stopped = false;
	const tick = () => {
		if (inFlight !== null || stopped) return;
		inFlight = Promise.resolve()
			.then(() => o.read())
			.then(
				(reads) => {
					known = { reads, fault: null };
				},
				(fault: unknown) => {
					known = { reads: known.reads, fault: { at: now().toISOString(), why: why(fault) } };
				}
			)
			.then(() => {
				inFlight = null;
				if (!stopped) o.changed();
			});
	};
	tick();
	const stopTicks = (o.every ?? everyMs)(TRACKER_EVERY_MS, tick);
	return {
		known: () => known,
		reading: () => inFlight ?? Promise.resolve(),
		stop: () => {
			stopped = true;
			stopTicks();
		}
	};
}
