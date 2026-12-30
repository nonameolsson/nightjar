import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { baseRuns, type BaseRun } from './base-run.js';
import { baseTurns } from './base-turns.js';
import type { Setup } from './build.js';
import type { Wait } from './check-wait.js';
import type { CheckResult } from './check.js';
import { setup, worldOf } from './fakes/build-world.js';
import { holds } from './fakes/property.js';
import { checkBase } from './fix-rounds.js';
import type { Env } from './git.js';
import { turns } from './turns.js';

const BASES = ['a'.repeat(40), 'b'.repeat(40)];

// how a command ends: green, red naming a test, a check that could not run, or a call that throws
const ENDS = ['green', 'red', 'broken', 'throws'] as const;
type End = (typeof ENDS)[number];

// what happens in a run, one after another: work asks for the Base run of a base, the command that runs on the base ends, work is stopped, or something else takes or gives back a Turn or the base worktree
const event = fc.oneof(
	{ weight: 5, arbitrary: fc.record({ ask: fc.constantFrom(...BASES) }) },
	{ weight: 4, arbitrary: fc.record({ end: fc.constantFrom(...ENDS) }) },
	{ weight: 3, arbitrary: fc.record({ stop: fc.nat(99) }) },
	{ weight: 1, arbitrary: fc.record({ hold: fc.constantFrom('turn', 'worktree') }) },
	{ weight: 2, arbitrary: fc.record({ free: fc.constantFrom('turn', 'worktree') }) }
);

interface Asker {
	readonly base: string;
	readonly stop: AbortController;
	// the last it was told it waits for
	told: Wait | null;
	answered: { readonly run: BaseRun | null } | { readonly fault: unknown } | null;
}

interface Command {
	readonly owner: number;
	readonly base: string;
	readonly setup: boolean;
	readonly end: (how: End) => void;
}

const settled = () => new Promise<void>((done) => setImmediate(done));

// what a base's answer must say after the command that decided it ended so
const OUTCOME = { green: 'green', red: 'red', broken: 'none' } as const;

describe('a Base run that several pieces of work ask for, over every order of asks, stops and ends', () => {
	it('answers each, records only what a command said, runs nothing for stopped work, and tells each what it waits for', async () => {
		await holds(
			fc.property(
				fc.integer({ min: 1, max: 2 }),
				fc.boolean(),
				fc.array(event, { maxLength: 30, size: 'max' }),
				async (count, hasSetup, given) => {
					const inBase = baseTurns();
					const store = baseRuns(undefined, inBase);
					const checks = turns(count);
					const held: Record<'turn' | 'worktree', (() => void)[]> = { turn: [], worktree: [] };
					const hold = (what: 'turn' | 'worktree') => {
						const use = () => new Promise<void>((done) => held[what].push(done));
						void (what === 'turn' ? checks.run({ kind: 'other' }, use) : inBase.take(use));
					};
					const askers: Asker[] = [];
					const broken: string[] = [];
					const running: Command[] = [];
					// the outcome each base's Base run must have, once a command has decided it
					const decided = new Map<string, string>();
					const setUp = new Set<string>();

					const command = (folder: string, env: Env, setup: boolean): Promise<End> => {
						const owner = Number(env.ASKER);
						const asker = askers[owner];
						if (asker === undefined || asker.base !== folder)
							broken.push('a command ran in the environment of work that did not ask for it');
						if (asker?.stop.signal.aborted === true) broken.push('a command ran for stopped work');
						if (running.length > 0) broken.push('two commands ran in the base worktree at once');
						if (decided.has(folder)) broken.push('a command ran for a base already answered');
						return new Promise((done, fail) => {
							running.push({
								owner,
								base: folder,
								setup,
								end: (how) => {
									if (how === 'throws') fail(new Error('fault'));
									else done(how);
								}
							});
						});
					};
					const deps: Parameters<typeof checkBase>[0] = {
						openBaseWorktree: (_root, _worktrees, commit) =>
							Promise.resolve({
								at: { folder: commit },
								setupStatus: () => Promise.resolve(setUp.has(commit) ? 'done' : 'fresh'),
								markSetUp: () => Promise.resolve(void setUp.add(commit)),
								copyIn: () => Promise.resolve([]),
								putBack: () => Promise.resolve()
							}),
						runSetup: async (_command, folder, env): Promise<CheckResult> => {
							const how = await command(folder, env, true);
							return { ok: how === 'green', tail: how };
						},
						runCheck: async (_command, folder, env): Promise<CheckResult> => {
							const how = await command(folder, env, false);
							if (how === 'green') return { ok: true, tail: '' };
							if (how === 'broken') return { ok: false, tail: '', broken: true };
							return { ok: false, tail: '', failing: ['a.spec.ts > fails'] };
						},
						turns: checks,
						say: () => undefined
					};
					const world = worldOf({ git: false, root: '/spec/app', env: {}, dir: '/spec' });
					const { setupCommand: _given, ...rest } = setup(world, { check: 'check' });
					const work: Setup = { ...rest, ...(hasSetup ? { setupCommand: 'setup' } : {}) };

					const ask = (base: string) => {
						const own: Asker = { base, stop: new AbortController(), told: null, answered: null };
						const n = askers.push(own) - 1;
						store
							.of(base, (by) => checkBase(deps, work, base, by), {
								env: { ASKER: String(n) },
								signal: own.stop.signal,
								waiting: (wait) => {
									if (own.answered !== null) broken.push('told of a wait after its answer');
									own.told = wait;
								}
							})
							.then(
								(got) => (own.answered = { run: got?.run ?? null }),
								(fault: unknown) => (own.answered = { fault })
							);
					};

					const check = () => {
						expect(broken).toEqual([]);
						const owner = running[0]?.owner;
						for (const [n, asker] of askers.entries()) {
							const got = asker.answered;
							// stopped work is let go at once, unless a command runs in its environment
							if (asker.stop.signal.aborted && n !== owner) expect(got).not.toBeNull();
							if (got === null) {
								// work whose command runs waits for nothing, and all other work says what it waits for
								if (n === owner) expect(asker.told).toBeNull();
								else expect(asker.told).not.toBeNull();
								continue;
							}
							expect(asker.told).toBeNull();
							if ('fault' in got) expect(got.fault).toEqual(new Error('fault'));
							else if (got.run === null) expect(asker.stop.signal.aborted).toBe(true);
							else expect(got.run).toEqual(store.recorded(asker.base));
						}
						for (const base of BASES) expect(store.recorded(base)?.outcome).toBe(decided.get(base));
					};
					const end = (how: End) => {
						const one = running.shift();
						if (one === undefined) return;
						// a setup that succeeds answers nothing yet, and one that fails answers with no result
						if (how !== 'throws' && !(one.setup && how === 'green'))
							decided.set(one.base, one.setup ? 'none' : OUTCOME[how]);
						one.end(how);
					};

					for (const e of given) {
						if ('ask' in e) ask(e.ask);
						else if ('end' in e) end(e.end);
						else if ('stop' in e) askers[e.stop % askers.length]?.stop.abort();
						else if ('hold' in e) hold(e.hold);
						else held[e.free].shift()?.();
						await settled();
						check();
					}
					// nothing is left waiting: once all that is held is given back and each command has ended, every ask has its answer
					while (running.length + held.turn.length + held.worktree.length > 0) {
						end('green');
						held.turn.shift()?.();
						held.worktree.shift()?.();
						await settled();
						check();
					}
					expect(askers.filter((a) => a.answered === null)).toEqual([]);
				}
			),
			2_000,
			500
		);
	});
});
