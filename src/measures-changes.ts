// The changes to the setup that the ledger lines' fingerprints show, which the Measures compare the Builds before and after. A pure function of the ledger.
import { onNoFeature, type Entry, type Fingerprint } from './spend.js';

export interface SetupChange {
	// names the change in the page's URL
	readonly id: string;
	// when the first Build under it began
	readonly at: number;
	// what differed: `model`, `effort`, a key such as `review.model`, `Workflow <name>`, a guidance file's path, `skills` or `Nightjar`
	readonly what: readonly string[];
}

// A line that can show a change: it has a fingerprint, and its Session worked towards a Build, not a Retro, a Survey or an Exploration.
const shows = (e: Entry) =>
	e.fingerprint !== undefined && !onNoFeature(e.step) && e.step !== 'explore';

// Each line that shows, with when the run that read its setup began, in that order. A run reads its setup once, so a line that has its Build's first setup began with the Build. One with another setup is another run's (`nightjar preflight` records no start), and began with its own Session.
function inRunOrder(entries: readonly Entry[], startOf: (e: Entry, started: number) => number) {
	const read = new Map<string, string>();
	return entries
		.filter(shows)
		.map((entry) => ({ entry, started: Date.parse(entry.at) - (entry.durationMs ?? 0) }))
		.filter((r) => !Number.isNaN(r.started))
		.sort((a, b) => a.started - b.started)
		.map(({ entry, started }) => {
			const build = startOf(entry, started);
			const key = JSON.stringify([entry.feature, build]);
			const setup = JSON.stringify(entry.fingerprint);
			if (!read.has(key)) read.set(key, setup);
			return { entry, started, began: read.get(key) === setup ? build : started };
		})
		.sort((a, b) => a.began - b.began || a.started - b.started);
}

// The names whose value differs between two records, one that only one of them holds included; none when either is unknown.
function differing(
	was: Readonly<Record<string, string>> | undefined,
	now: Readonly<Record<string, string>> | undefined
): string[] {
	if (was === undefined || now === undefined) return [];
	return [...new Set([...Object.keys(was), ...Object.keys(now)])].filter(
		(name) => was[name] !== now[name]
	);
}

// Every change, the newest first. Lines are read in the order their runs began, so a Build that goes on after a change, under the setup it began with, does not show the change undone. A line with no fingerprint says nothing. `startOf` is when the Build a line belongs to began; changes one Build was the first under are one change.
export function setupChanges(
	entries: readonly Entry[],
	startOf: (e: Entry, started: number) => number
): SetupChange[] {
	const last = new Map<string, string>();
	let own: Fingerprint['own'];
	let guidance: Fingerprint['guidance'];
	const found = new Map<number, Set<string>>();
	for (const { entry, began } of inRunOrder(entries, startOf)) {
		const f = entry.fingerprint;
		if (f === undefined) continue;
		const changed: string[] = [];
		const see = (name: string, value: string) => {
			const was = last.get(name);
			if (was !== undefined && was !== value) changed.push(name);
			last.set(name, value);
		};
		see('model', f.model);
		see('effort', f.effort);
		changed.push(...differing(own, f.own));
		own = f.own ?? own;
		// a Workflow is compared with itself alone, as Features pick different ones
		if (f.workflow !== undefined) see(`Workflow ${f.workflow.name}`, f.workflow.hash);
		changed.push(...differing(guidance, f.guidance));
		guidance = f.guidance ?? guidance;
		see('Nightjar', f.nightjar);
		if (changed.length === 0) continue;
		const what = found.get(began) ?? new Set<string>();
		for (const name of changed) what.add(name);
		found.set(began, what);
	}
	return [...found]
		.sort(([a], [b]) => b - a)
		.map(([at, what]) => ({ id: String(at), at, what: [...what] }));
}
