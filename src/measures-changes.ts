// The changes to the setup that the ledger lines' fingerprints show, which the Measures compare the Builds before and after. A pure function of the ledger.
import { onNoFeature, type Entry } from './spend.js';

export interface SetupChange {
	// names the change in the page's URL
	readonly id: string;
	// when the first Build under it began
	readonly at: number;
	// what differed: `model`, `effort`, `Workflow <name>`, a guidance file's path, `skills` or `Nightjar`
	readonly what: readonly string[];
}

// A line that can show a change: it has a fingerprint, and its Session worked towards a Build, not a Retro, a Survey or an Exploration.
const shows = (e: Entry) =>
	e.fingerprint !== undefined && !onNoFeature(e.step) && e.step !== 'explore';

// Every change, the newest first. Lines are read in the order their Sessions started, so a long Session from before a change, recorded after it, does not show the change undone. A line with no fingerprint says nothing. `startOf` is when the Build a line belongs to began; changes one Build was the first under are one change.
export function setupChanges(
	entries: readonly Entry[],
	startOf: (e: Entry, started: number) => number
): SetupChange[] {
	const rows = entries
		.filter(shows)
		.map((entry) => ({ entry, started: Date.parse(entry.at) - (entry.durationMs ?? 0) }))
		.filter((r) => !Number.isNaN(r.started))
		.sort((a, b) => a.started - b.started);
	const last = new Map<string, string>();
	let guidance: Readonly<Record<string, string>> | undefined;
	const found = new Map<number, Set<string>>();
	for (const { entry, started } of rows) {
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
		// a Workflow is compared with itself alone, as Features pick different ones
		if (f.workflow !== undefined) see(`Workflow ${f.workflow.name}`, f.workflow.hash);
		if (f.guidance !== undefined) {
			if (guidance !== undefined)
				for (const path of new Set([...Object.keys(guidance), ...Object.keys(f.guidance)]))
					if (guidance[path] !== f.guidance[path]) changed.push(path);
			guidance = f.guidance;
		}
		see('Nightjar', f.nightjar);
		if (changed.length === 0) continue;
		const at = startOf(entry, started);
		const what = found.get(at) ?? new Set<string>();
		for (const name of changed) what.add(name);
		found.set(at, what);
	}
	return [...found]
		.sort(([a], [b]) => b - a)
		.map(([at, what]) => ({ id: String(at), at, what: [...what] }));
}
