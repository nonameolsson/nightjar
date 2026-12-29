// The Base run store: one Base run per base commit for the whole run, awaited while in flight, every outcome kept, each entry told to whoever observes, mirrored in a file the run drops at its end.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { baseRuns, type BaseRun } from './base-run.js';
import { baseTurns } from './base-turns.js';
import type { Env } from './git.js';
import { turns } from './turns.js';

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'nightjar-base-run-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const RED: BaseRun = { base: 'abc', outcome: 'red', tests: ['src/a.spec.ts > a'] };

// A Base run that answers only when the spec lets it, counting how often it started.
function held(answer: BaseRun) {
	let started = 0;
	let release: () => void = () => undefined;
	const gate = new Promise<void>((done) => {
		release = done;
	});
	return {
		started: () => started,
		release: () => release(),
		run: async () => {
			started += 1;
			await gate;
			return answer;
		}
	};
}

describe('the Base run store', () => {
	it('runs a base commit once, and answers a later ask from what it recorded, as shared', async () => {
		const store = baseRuns();
		const one = held(RED);
		one.release();
		expect(await store.of('abc', one.run)).toEqual({ run: RED, shared: false });
		expect(await store.of('abc', one.run)).toEqual({ run: RED, shared: true });
		expect(one.started()).toBe(1);
		expect(store.recorded('abc')).toEqual(RED);
		expect(store.recorded('def')).toBeUndefined();
	});

	it('makes a second ask while the first is in flight wait for it, not start another', async () => {
		const store = baseRuns();
		const one = held(RED);
		const first = store.of('abc', one.run);
		const second = store.of('abc', one.run);
		// in flight is not recorded yet
		expect(store.recorded('abc')).toBeUndefined();
		one.release();
		expect(await Promise.all([first, second])).toEqual([
			{ run: RED, shared: false },
			{ run: RED, shared: true }
		]);
		expect(one.started()).toBe(1);
	});

	it('keeps an outcome that could not answer, so the base commit is not run again', async () => {
		const store = baseRuns();
		const none: BaseRun = { base: 'abc', outcome: 'none', reason: 'setup' };
		const one = held(none);
		one.release();
		await store.of('abc', one.run);
		expect(await store.of('abc', one.run)).toEqual({ run: none, shared: true });
		expect(one.started()).toBe(1);
	});

	it('runs one Base run at a time, as they share the base worktree', async () => {
		const store = baseRuns();
		const one = held(RED);
		const two = held({ base: 'def', outcome: 'green' });
		const first = store.of('abc', one.run);
		const second = store.of('def', two.run);
		await Promise.resolve();
		expect([one.started(), two.started()]).toEqual([1, 0]);
		one.release();
		await first;
		two.release();
		await second;
		expect(two.started()).toBe(1);
	});

	it('takes no turn for a base commit already recorded', async () => {
		let taken = 0;
		const store = baseRuns(undefined, {
			take: (use) => {
				taken += 1;
				return use();
			}
		});
		await store.of('abc', () => Promise.resolve(RED));
		await store.of('abc', () => Promise.reject(new Error('must not run')));
		expect(taken).toBe(1);
	});

	it('waits for a use of the base worktree that is not a Base run, and gives it on after one that throws', async () => {
		const turns = baseTurns();
		const store = baseRuns(undefined, turns);
		const other = held(RED);
		const two = held({ base: 'def', outcome: 'green' });
		const using = turns.take(other.run);
		const second = store.of('def', two.run);
		await Promise.resolve();
		expect(two.started()).toBe(0);
		other.release();
		await using;
		two.release();
		expect(await second).toEqual({ run: { base: 'def', outcome: 'green' }, shared: false });

		const failing = store.of('ghi', () => Promise.reject(new Error('boom')));
		await expect(failing).rejects.toThrow('boom');
		expect(await store.of('jkl', () => Promise.resolve(RED))).toEqual({ run: RED, shared: false });
	});

	// A store whose Base run waits for the one Turn, which another command holds until `free`: each ask is a Feature's, with its own environment and stop.
	const waiting = () => {
		const store = baseRuns();
		const one = turns(1);
		let free: () => void = () => undefined;
		void one.run({ kind: 'other' }, () => new Promise<void>((done) => (free = done)));
		const ranIn: Env[] = [];
		const ask = (name: string) => {
			const stop = new AbortController();
			const got = store.of(
				'abc',
				(by) =>
					one.run({ kind: 'baseWorktree', signal: by.unasked }, () =>
						by.as((env) => {
							ranIn.push(env);
							return Promise.resolve(RED);
						})
					),
				{ env: { PORT: name }, signal: stop.signal }
			);
			return { got, stop: () => stop.abort() };
		};
		return { store, ranIn, ask, free: () => free() };
	};
	const settled = () => new Promise<void>((done) => setImmediate(done));

	it('keeps a Base run in line when the work that asked first is stopped and another still waits, and runs it in the other’s environment', async () => {
		const { store, ranIn, ask, free } = waiting();
		const first = ask('first');
		const second = ask('second');
		await settled();
		first.stop();
		// at once, while the Turn is still taken
		expect(await first.got).toBeNull();
		expect(ranIn).toEqual([]);
		free();
		expect(await second.got).toEqual({ run: RED, shared: true });
		expect(ranIn).toEqual([{ PORT: 'second' }]);
		expect(store.recorded('abc')).toEqual(RED);
	});

	it('tells the first asker what the Base run waits for, each other that it waits for that Base run, and the next one once the first is stopped', async () => {
		const store = baseRuns();
		const told: Record<'one' | 'two', (string | null)[]> = { one: [], two: [] };
		const asker = (name: 'one' | 'two', signal?: AbortSignal) => ({
			env: {},
			signal,
			waiting: (wait: { on: string; ahead?: number | undefined } | null) =>
				void told[name].push(wait === null ? null : `${wait.on} ${String(wait.ahead ?? '')}`.trim())
		});
		let started = () => {};
		let answer = () => {};
		const stop = new AbortController();
		const first = store.of(
			'abc',
			async (by) => {
				by.waits({ run: 'baseRun', on: 'turn', ahead: 2 });
				await new Promise<void>((done) => (started = done));
				by.waits(null);
				await new Promise<void>((done) => (answer = done));
				return RED;
			},
			asker('one', stop.signal)
		);
		const second = store.of('abc', () => Promise.resolve(RED), asker('two'));
		await new Promise((done) => setImmediate(done));
		expect(told.one.at(-1)).toBe('turn 2');
		expect(told.two.at(-1)).toBe('baseRun');
		stop.abort();
		expect(await first).toBeNull();
		expect([told.one.at(-1), told.two.at(-1)]).toEqual([null, 'turn 2']);
		started();
		await new Promise((done) => setImmediate(done));
		expect(told.two.at(-1)).toBeNull();
		answer();
		expect(await second).toEqual({ run: RED, shared: true });
	});

	it('drops a Base run nobody waits for any more, records nothing, and runs it on the next ask', async () => {
		const { store, ranIn, ask, free } = waiting();
		const seen: BaseRun[] = [];
		store.observe((run) => seen.push(run));
		const first = ask('first');
		const second = ask('second');
		await settled();
		first.stop();
		second.stop();
		expect(await Promise.all([first.got, second.got])).toEqual([null, null]);
		// asked again before the Turn is free, it is a new Base run and not the dropped one
		const third = ask('third');
		free();
		expect(await third.got).toEqual({ run: RED, shared: false });
		expect(ranIn).toEqual([{ PORT: 'third' }]);
		expect(seen).toEqual([RED]);
	});

	it('drops a Base run that waits for the base worktree the same way', async () => {
		const inBase = baseTurns();
		const store = baseRuns(undefined, inBase);
		const other = held(RED);
		const using = inBase.take(other.run);
		const dropped = held(RED);
		const stop = new AbortController();
		const got = store.of('abc', dropped.run, { env: {}, signal: stop.signal });
		stop.abort();
		expect(await got).toBeNull();
		other.release();
		await using;
		await settled();
		expect(dropped.started()).toBe(0);
		expect(store.recorded('abc')).toBeUndefined();
	});

	it('keeps stopped work until the command that runs in its environment has ended, as the ports are its own', async () => {
		const store = baseRuns();
		const command = held(RED);
		const stop = new AbortController();
		const first = store.of('abc', (by) => by.as(command.run), {
			env: { PORT: 'first' },
			signal: stop.signal
		});
		let ended = false;
		void first.then(() => (ended = true));
		await settled();
		stop.abort();
		await settled();
		expect(ended).toBe(false);
		command.release();
		expect(await first).toBeNull();
	});

	it('answers work stopped before it asked with nothing, and starts no Base run', async () => {
		const store = baseRuns();
		const one = held(RED);
		expect(await store.of('abc', one.run, { env: {}, signal: AbortSignal.abort() })).toBeNull();
		expect(one.started()).toBe(0);
	});

	it('tells each observer every entry as it is recorded, once, until it stops observing', async () => {
		const store = baseRuns();
		const seen: BaseRun[] = [];
		const stop = store.observe((run) => seen.push(run));
		await store.of('abc', () => Promise.resolve(RED));
		await store.of('abc', () => Promise.resolve(RED));
		stop();
		await store.of('def', () => Promise.resolve({ base: 'def', outcome: 'green' }));
		expect(seen).toEqual([RED]);
	});

	it('mirrors its entries in a file, and drops the file when the run ends', async () => {
		const file = join(dir, '.factory', 'base-runs.json');
		const store = baseRuns(file);
		await store.of('abc', () => Promise.resolve(RED));
		expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual([RED]);
		store.drop();
		expect(existsSync(file)).toBe(false);
	});

	it('starts with no mirror left by a run before', async () => {
		const file = join(dir, '.factory', 'base-runs.json');
		const before = baseRuns(file);
		await before.of('abc', () => Promise.resolve(RED));
		baseRuns(file);
		expect(existsSync(file)).toBe(false);
	});
});
