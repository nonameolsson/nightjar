// The Base run store (GLOSSARY.md, docs/adr/0029): one Base run per base commit, held by the run and shared by its Slots, so a red base costs one more check per base commit, not one per Ticket.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { baseTurns, type BaseTurns } from './base-turns.js';

// What the check on one base commit said: the failing tests it named (the Base failures), green, or no answer and why: its `setup` failed, the check could not run, or it was red and named no failing test.
export type BaseRun =
	| { readonly base: string; readonly outcome: 'red'; readonly tests: readonly string[] }
	| { readonly base: string; readonly outcome: 'green' }
	| {
			readonly base: string;
			readonly outcome: 'none';
			readonly reason: 'setup' | 'broken' | 'unnamed';
	  };

// The Base failures a check passed on: the tests, and the base commit whose Base run failed them.
export interface BaseFailures {
	readonly commit: string;
	readonly tests: readonly string[];
}

export interface BaseRuns {
	// The Base run of `base`: the one recorded, else the one in flight, awaited; else `run`'s, recorded once it ends. `shared` says another ask started it.
	of(base: string, run: () => Promise<BaseRun>): Promise<{ run: BaseRun; shared: boolean }>;
	// The Base run recorded for `base`, without waiting for one in flight or starting one.
	recorded(base: string): BaseRun | undefined;
	// `see` is told each entry once, as it is recorded; the answer stops it.
	observe(see: (run: BaseRun) => void): () => void;
	// The run ends: the mirror goes, so a later run judges afresh.
	drop(): void;
}

// The mirror of the store a run keeps under the repo's .factory/.
export const baseRunsPath = (root: string) => join(root, '.factory', 'base-runs.json');

// `mirror` is a file the entries are written to as each is recorded; one a run before left is removed. `turns` gives out the base worktree, which the Base runs share with whatever else uses it, so each Base run starts when the use before has ended.
export function baseRuns(mirror?: string, turns: BaseTurns = baseTurns()): BaseRuns {
	const recorded = new Map<string, BaseRun>();
	const flying = new Map<string, Promise<BaseRun>>();
	const observers = new Set<(run: BaseRun) => void>();
	const remove = () => {
		if (mirror !== undefined) rmSync(mirror, { force: true });
	};
	remove();
	const record = (run: BaseRun) => {
		recorded.set(run.base, run);
		if (mirror !== undefined) {
			mkdirSync(dirname(mirror), { recursive: true });
			writeFileSync(mirror, `${JSON.stringify([...recorded.values()], null, 2)}\n`);
		}
		for (const see of observers) see(run);
	};
	return {
		async of(base, run) {
			const known = recorded.get(base) ?? flying.get(base);
			if (known !== undefined) return { run: await known, shared: true };
			const started = turns.take(run);
			flying.set(base, started);
			try {
				const got = await started;
				record(got);
				return { run: got, shared: false };
			} finally {
				flying.delete(base);
			}
		},
		recorded: (base) => recorded.get(base),
		observe(see) {
			observers.add(see);
			return () => observers.delete(see);
		},
		drop: remove
	};
}
