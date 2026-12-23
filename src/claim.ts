// What stops a run as it takes a Feature with the Go, before any worktree, setup, Preflight or Session: its body names what Nightjar cannot build, every open Ticket of it waits on another Feature, or it fails the Ticket contract. The build hands the Feature back for it (src/build.ts), and `nightjar doctor` and Today's Your move say it beforehand (src/not-building.ts), so the two never disagree.
import { baseOf } from './base-line.js';
import { blockerWaits, blockingFeatures, everyTicketWaits } from './blocking-features.js';
import { blockingFault } from './blocking-words.js';
import type { CodeHost } from './code-host.js';
import { claimFaults } from './feature-faults.js';
import {
	awayRepo,
	repoOf,
	repoOfItem,
	reposOf,
	sweepNeverBuilt,
	type RepoReach
} from './repo-line.js';
import type { Feature, ItemId, Ticket, Tracker } from './tracker.js';

// Why Nightjar cannot build a Feature with this body: its `**Base:**` or `**Repo:**` line is no branch or repo name, or it is a Sweep, which is never built (docs/adr/0023); its Features are. Null when it can.
export function unbuildableWhy(feature: Pick<Feature, 'id' | 'body'>): string | null {
	const base = baseOf(feature.body);
	if (base !== null && 'fault' in base) return base.fault;
	// the repo a Feature names is read as the Base line is: a line that names none is a fault the person reads
	const repo = repoOf(feature.body);
	if (repo !== null && 'fault' in repo) return repo.fault;
	return reposOf(feature.body) === null ? null : sweepNeverBuilt(feature.id);
}

// Why a run hands a Feature it can build back as it takes it: every open Ticket `waits` on another Feature, or it fails the Ticket contract, with the faults `claimFaults` gives.
export type ClaimStop =
	{ readonly kind: 'waits' } | { readonly kind: 'contract'; readonly faults: readonly string[] };

// What stops the claim of a Feature whose Tickets, all of them, are `tickets`; null when the run goes on. `workflows` are the names of the Workflows factory.json defines, null when they are not known, and `ref` spells an item's id as the Tracker does.
export function claimStop(
	feature: Feature,
	tickets: readonly Ticket[],
	workflows: readonly string[] | null,
	ref: (id: ItemId) => string
): ClaimStop | null {
	if (everyTicketWaits(tickets, blockerWaits(tickets))) return { kind: 'waits' };
	const faults = claimFaults(feature, tickets, workflows, ref);
	return faults.length === 0 ? null : { kind: 'contract', faults };
}

// What the check of a claim ahead of a run reads.
export interface ClaimReader {
	readonly tracker: Pick<Tracker, 'tickets' | 'featureOf' | 'standing' | 'reference'>;
	readonly codeHost: Pick<CodeHost, 'openPull' | 'mergedPulls' | 'branchPrefixes'>;
	// the names of the Workflows the Home repo's factory.json defines
	readonly workflows: readonly string[];
	// the repos the run builds in; left out, every Feature is taken to build in the Home repo
	readonly reach?: RepoReach | undefined;
}

// Why a run would hand `feature` back as it takes it, in one line that names each Ticket at fault with its fix; null when it would build it. It reads the Feature's Tickets, and for one whose every Ticket waits the Features they wait on, and writes nothing. A Feature that builds in another repo is built on that repo's own Workflows, which only the run fetches, so its `**Workflow:**` line is not checked here. A Tracker fault is thrown.
export async function handBackWhy(reader: ClaimReader, feature: Feature): Promise<string | null> {
	const unbuildable = unbuildableWhy(feature);
	if (unbuildable !== null) return unbuildable;
	const { tracker, codeHost, workflows, reach } = reader;
	const tickets = await tracker.tickets(feature.id);
	const ref = (id: ItemId) => tracker.reference(id).text;
	const away = reach === undefined ? null : awayRepo(feature.body, repoOfItem(feature.id), reach);
	const stop = claimStop(feature, tickets, away === null ? workflows : null, ref);
	if (stop === null) return null;
	if (stop.kind === 'contract') return stop.faults.join(' ');
	const blocked = await blockingFeatures(tickets, tracker, codeHost);
	return blocked
		.map((b) => {
			const fault = blockingFault(b, ref);
			return feature.lone === true ? fault : `${ref(b.ticket.id)}: ${fault}`;
		})
		.join(' ');
}
