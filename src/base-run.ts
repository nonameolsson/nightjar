// The Base run store (GLOSSARY.md, docs/adr/0029): one Base run per base commit, held by the run and shared by its Slots, so a red base costs one more check per base commit, not one per Ticket.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { baseTurns, type BaseTurns } from './base-turns.js';
import type { TellWait, Wait } from './check-wait.js';
import type { Env } from './git.js';
import { LeftLine } from './turns.js';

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

// The work that asks for a Base run: the environment its commands run in, with the ports its Slot reserved, and the signal that stops it.
export interface BaseAsker {
	readonly env: Env;
	readonly signal?: AbortSignal | undefined;
	// told what it waits for while the Base run does not run: the one whose work runs the commands is told what they wait for, and each other that it waits for another build's Base run
	readonly waiting?: TellWait | undefined;
}

// What a Base run goes by, as the work that asked for it first may be stopped while others wait for its answer.
export interface BaseRunFor {
	// aborted once nobody waits for the Base run any more
	readonly unasked: AbortSignal;
	// Runs a command in the environment of work that still waits, and keeps that work until the command ends, as the ports are its Slot's.
	as<T>(command: (env: Env) => Promise<T>): Promise<T>;
	// what the Base run waits for before its next command; null as that command starts
	readonly waits: TellWait;
}

export interface BaseRuns {
	// The Base run of `base`: the one recorded, else the one in flight, awaited; else `run`'s, recorded once it ends. `shared` says another ask started it. Null once the asker is stopped, at once unless a command runs in its environment. A Base run whose last asker is stopped while it waits to run is dropped and not recorded, so the next ask runs it.
	of(
		base: string,
		run: (by: BaseRunFor) => Promise<BaseRun>,
		asker?: BaseAsker
	): Promise<{ run: BaseRun; shared: boolean } | null>;
	// The Base run recorded for `base`, without waiting for one in flight or starting one.
	recorded(base: string): BaseRun | undefined;
	// `see` is told each entry once, as it is recorded; the answer stops it.
	observe(see: (run: BaseRun) => void): () => void;
	// The run ends: the mirror goes, so a later run judges afresh.
	drop(): void;
}

// The mirror of the store a run keeps under the repo's .factory/.
export const baseRunsPath = (root: string) => join(root, '.factory', 'base-runs.json');

// One ask that still waits for a Base run in flight; `left` answers it when its work is stopped.
interface Asking extends BaseAsker {
	readonly left: () => void;
}

// A Base run in flight, which each ask joins; null for an ask whose work is stopped first.
interface Flight {
	join(asker: BaseAsker): Promise<BaseRun | null>;
}

// `mirror` is a file the entries are written to as each is recorded; one a run before left is removed. `turns` gives out the base worktree, which the Base runs share with whatever else uses it, so each Base run starts when the use before has ended.
export function baseRuns(mirror?: string, turns: BaseTurns = baseTurns()): BaseRuns {
	const recorded = new Map<string, BaseRun>();
	const flying = new Map<string, Flight>();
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
	const launch = (base: string, run: (by: BaseRunFor) => Promise<BaseRun>): Flight => {
		// in the order they asked
		const asking = new Set<Asking>();
		const unasked = new AbortController();
		let inUse: Asking | null = null;
		const over = () => {
			if (flying.get(base) === flight) flying.delete(base);
		};
		// what the next command waits for
		let held: Wait | null = null;
		// the first asker's environment runs the commands, so the wait is its own; each other waits for its Base run
		const tell = () => {
			const [first, ...others] = asking;
			first?.waiting?.(held);
			for (const other of others) other.waiting?.({ run: 'baseRun', on: 'baseRun' });
		};
		const waits: TellWait = (wait) => {
			held = wait;
			tell();
		};
		const leave = (one: Asking) => {
			if (one === inUse || !asking.delete(one)) return;
			one.left();
			if (asking.size > 0) {
				tell();
				return;
			}
			// before it has ended, so an ask from here on starts another
			over();
			unasked.abort();
		};
		const answer = turns
			.take(
				() => {
					waits(null);
					return run({
						unasked: unasked.signal,
						waits,
						async as(command) {
							const [one] = asking;
							if (one === undefined) throw new LeftLine();
							inUse = one;
							try {
								return await command(one.env);
							} finally {
								inUse = null;
								if (one.signal?.aborted === true) leave(one);
							}
						}
					});
				},
				unasked.signal,
				() => {
					waits({ run: 'baseRun', on: 'worktree' });
				}
			)
			.then((got) => {
				record(got);
				return got;
			});
		const flight: Flight = {
			join: (asker) =>
				new Promise((done, fail) => {
					const one: Asking = {
						...asker,
						left: () => {
							asker.waiting?.(null);
							done(null);
						}
					};
					const stop = () => leave(one);
					// its wait ends before it goes on, so it cannot end the next one
					const ended = () => {
						if (asking.has(one)) asker.waiting?.(null);
					};
					asking.add(one);
					tell();
					asker.signal?.addEventListener('abort', stop, { once: true });
					answer
						.then(
							(got) => {
								ended();
								done(got);
							},
							(fault: unknown) => {
								ended();
								fail(fault instanceof Error ? fault : new Error(String(fault)));
							}
						)
						.finally(() => asker.signal?.removeEventListener('abort', stop));
				})
		};
		answer.then(over, over);
		return flight;
	};
	return {
		async of(base, run, asker = { env: {} }) {
			const known = recorded.get(base);
			if (known !== undefined) return { run: known, shared: true };
			if (asker.signal?.aborted === true) return null;
			const other = flying.get(base);
			const flight = other ?? launch(base, run);
			flying.set(base, flight);
			const got = await flight.join(asker);
			return got === null ? null : { run: got, shared: other !== undefined };
		},
		recorded: (base) => recorded.get(base),
		observe(see) {
			observers.add(see);
			return () => observers.delete(see);
		},
		drop: remove
	};
}
