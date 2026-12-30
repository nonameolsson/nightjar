// The turns in the base worktree: one use at a time, whoever asks, and a use that throws gives the worktree on.
import { describe, expect, it } from 'vitest';
import { baseTurns } from './base-turns.js';
import { LeftLine } from './turns.js';

// A use that ends only when the spec lets it, counting how often it started.
function held<T>(answer: T) {
	let started = 0;
	let release: () => void = () => undefined;
	const gate = new Promise<void>((done) => {
		release = done;
	});
	return {
		started: () => started,
		release: () => release(),
		use: async () => {
			started += 1;
			await gate;
			return answer;
		}
	};
}

describe('the turns in the base worktree', () => {
	it('answers what the use answers', async () => {
		const turns = baseTurns();
		expect(await turns.take(() => Promise.resolve(7))).toBe(7);
	});

	it('starts a use only when the one before has ended', async () => {
		const turns = baseTurns();
		const one = held('one');
		const two = held('two');
		const first = turns.take(one.use);
		const second = turns.take(two.use);
		await Promise.resolve();
		expect([one.started(), two.started()]).toEqual([1, 0]);
		one.release();
		expect(await first).toBe('one');
		two.release();
		expect(await second).toBe('two');
		expect(two.started()).toBe(1);
	});

	it('gives the worktree to the next use when one throws, and tells only the one that threw', async () => {
		const turns = baseTurns();
		const failed = turns.take(() => Promise.reject(new Error('boom')));
		const next = turns.take(() => Promise.resolve('next'));
		await expect(failed).rejects.toThrow('boom');
		expect(await next).toBe('next');
	});

	it('takes a use that is stopped while it waits out at once, never starts it, and gives the worktree to the next', async () => {
		const turns = baseTurns();
		const one = held('one');
		const two = held('two');
		const stop = new AbortController();
		const first = turns.take(one.use);
		const second = turns.take(two.use, stop.signal);
		const third = turns.take(() => Promise.resolve('three'));
		stop.abort();
		// while the first still holds it
		await expect(second).rejects.toThrow(LeftLine);
		one.release();
		expect(await first).toBe('one');
		expect(await third).toBe('three');
		expect(two.started()).toBe(0);
	});

	it('leaves a use that has begun to end by itself when it is stopped', async () => {
		const turns = baseTurns();
		const one = held('one');
		const stop = new AbortController();
		const first = turns.take(one.use, stop.signal);
		await new Promise((done) => setImmediate(done));
		stop.abort();
		one.release();
		expect(await first).toBe('one');
	});

	it('gives the worktree on when a use throws before it returns a promise', async () => {
		const turns = baseTurns();
		const failed = turns.take(() => {
			throw new Error('sync');
		});
		const next = turns.take(() => Promise.resolve('next'));
		await expect(failed).rejects.toThrow('sync');
		expect(await next).toBe('next');
	});
});
