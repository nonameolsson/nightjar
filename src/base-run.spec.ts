// The Base run store: one Base run per base commit for the whole run, awaited while in flight, every outcome kept, each entry told to whoever observes, mirrored in a file the run drops at its end.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { baseRuns, type BaseRun } from './base-run.js';
import { baseTurns } from './base-turns.js';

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
