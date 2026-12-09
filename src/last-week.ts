// The last seven local days, which the Overview opens with: Features completed, failed and handed to a person, and the dollars spent.
import type { FoldedBuild } from './builds.js';

// The counts the Overview shows; each Feature counts once under each heading.
export interface Week {
	// Features whose latest outcome in the week was a draft pull request
	readonly completed: number;
	// Features whose latest outcome in the week was a failure
	readonly failed: number;
	// Features handed to a person in the week, whether the Feature itself or one of its Tickets, apart from those that failed, which Nightjar hands back too
	readonly handed: number;
	// the estimated dollars of the week's Sessions
	readonly spentUsd: number;
}

export const NO_WEEK: Week = { completed: 0, failed: 0, handed: 0, spentUsd: 0 };

// What the week is counted from. Each `at` is a moment. A Feature's outcomes are its Builds' ends by the fold (src/builds.ts), which read each Logbook once; a fault status.json holds that no Logbook recorded is the one thing added to them, so no outcome comes twice.
export interface WeekSource {
	// the Sessions in the ledger
	readonly sessions: readonly { readonly at: number; readonly costUsd: number }[];
	// each Feature's Builds in the order they began: how each ended and when. Only a Build that ended as Draft opened, Failed or Handed back counts; a Stopped or Paused one is neither a result nor a move of the person's, and a Build still Building has no end.
	readonly builds: readonly {
		readonly feature: string;
		readonly state: FoldedBuild['state'];
		// null where no file gives a time
		readonly endedAt: string | null;
	}[];
	// the faults of status.json's `recent` that no Feature's Logbook holds
	readonly faults: readonly { readonly feature: string; readonly at: string }[];
}

// The week as `[from, until)`: the local day of `now` and the six before it, from midnight to midnight, as `today()` counts a day.
export function weekOf(now: Date): { readonly from: number; readonly until: number } {
	const midnight = (daysBack: number) =>
		new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysBack).getTime();
	return { from: midnight(6), until: midnight(-1) };
}

export function lastWeek(source: WeekSource, now: Date): Week {
	const { from, until } = weekOf(now);
	// a moment that does not read is in no week
	const inWeek = (at: number) => at >= from && at < until;
	let spentUsd = 0;
	for (const s of source.sessions) if (inWeek(s.at)) spentUsd += s.costUsd;
	// a Feature counts by how it last ended in the week, so a failure that a later run mended is a completion only
	// at the same moment the one listed later wins
	const latest = new Map<string, { readonly at: number; readonly kind: 'pull' | 'failed' }>();
	const outcome = (feature: string, at: number, kind: 'pull' | 'failed') => {
		if (inWeek(at) && at >= (latest.get(feature)?.at ?? -Infinity))
			latest.set(feature, { at, kind });
	};
	const handed = new Set<string>();
	const handedAt: { readonly feature: string; readonly at: number }[] = [];
	for (const b of source.builds) {
		if (b.endedAt === null) continue;
		const at = Date.parse(b.endedAt);
		if (b.state === 'draftOpened') outcome(b.feature, at, 'pull');
		else if (b.state === 'failed') outcome(b.feature, at, 'failed');
		else if (b.state === 'handedBack') handedAt.push({ feature: b.feature, at });
	}
	for (const f of source.faults) outcome(f.feature, Date.parse(f.at), 'failed');
	const kinds = [...latest.values()].map((o) => o.kind);
	// a failed Feature is handed back too; it counts as failed alone
	for (const h of handedAt)
		if (inWeek(h.at) && latest.get(h.feature)?.kind !== 'failed') handed.add(h.feature);
	return {
		completed: kinds.filter((k) => k === 'pull').length,
		failed: kinds.filter((k) => k === 'failed').length,
		handed: handed.size,
		spentUsd
	};
}
