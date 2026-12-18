// The one limit on how many gh processes run at once in a Nightjar process, over a stand-in gh that notes when each call starts and ends.
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ghRunner } from './api.js';
import { Gate, GH_LIMIT_DEFAULT, ghLimitOf } from './gh-limit.js';

let dir: string;
let env: Record<string, string>;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'nightjar-gh-limit-'));
	// a gh that takes a moment, and notes its start and its end in one file
	writeFileSync(
		join(dir, 'gh'),
		`#!/bin/sh\necho start >> "${dir}/log"\nsleep 0.2\necho end >> "${dir}/log"\necho '{}'\n`
	);
	chmodSync(join(dir, 'gh'), 0o755);
	env = { PATH: `${dir}:/usr/bin:/bin` };
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

// The most gh processes the log shows running at one time.
const mostAtOnce = (): number => {
	let running = 0;
	let most = 0;
	for (const line of readFileSync(join(dir, 'log'), 'utf8').split('\n')) {
		if (line === 'start') running += 1;
		if (line === 'end') running -= 1;
		most = Math.max(most, running);
	}
	return most;
};

describe('the limit on gh processes', () => {
	it('runs no more than the limit at once, across every runner a process makes', async () => {
		// two runners, as the watch loop and the page's poll each make their own
		const one = ghRunner(dir, env);
		const two = ghRunner(dir, env);
		const calls = Array.from({ length: 12 }, (_, i) =>
			(i % 2 === 0 ? one : two)(['api', `repos/o/r/issues/${String(i)}`])
		);
		const got = await Promise.all(calls);
		expect(got.every((r) => r.ok)).toBe(true);
		expect(mostAtOnce()).toBe(GH_LIMIT_DEFAULT);
	});

	it('takes another limit from NIGHTJAR_GH_LIMIT', async () => {
		const gh = ghRunner(dir, { ...env, NIGHTJAR_GH_LIMIT: '1' });
		await Promise.all(Array.from({ length: 4 }, () => gh(['api', 'user'])));
		expect(mostAtOnce()).toBe(1);
	});
});

describe('ghLimitOf', () => {
	it('reads a whole number of one or more, and keeps the default for anything else', () => {
		expect(GH_LIMIT_DEFAULT).toBe(3);
		expect(ghLimitOf({})).toBe(3);
		expect(ghLimitOf({ NIGHTJAR_GH_LIMIT: '6' })).toBe(6);
		for (const bad of ['0', '-2', 'many', '2.5', '']) {
			expect(ghLimitOf({ NIGHTJAR_GH_LIMIT: bad })).toBe(3);
		}
	});
});

describe('Gate', () => {
	it('starts the waiting calls in the order they came, as many as the limit allows', async () => {
		const gate = new Gate(2);
		const started: number[] = [];
		const ends: (() => void)[] = [];
		const calls = [0, 1, 2, 3, 4].map((n) =>
			gate.run(async () => {
				started.push(n);
				await new Promise<void>((end) => ends.push(end));
				return n;
			})
		);
		await Promise.resolve();
		expect(started).toEqual([0, 1]);
		ends[0]?.();
		await new Promise((r) => setImmediate(r));
		expect(started).toEqual([0, 1, 2]);
		// a higher limit starts more as soon as a call ends
		gate.limit = 4;
		ends[1]?.();
		await new Promise((r) => setImmediate(r));
		expect(started).toEqual([0, 1, 2, 3, 4]);
		for (const end of ends) end();
		expect(await Promise.all(calls)).toEqual([0, 1, 2, 3, 4]);
	});

	it('frees the slot of a call that fails', async () => {
		const gate = new Gate(1);
		await expect(gate.run(() => Promise.reject(new Error('lost')))).rejects.toThrow('lost');
		expect(await gate.run(() => Promise.resolve('next'))).toBe('next');
	});
});
