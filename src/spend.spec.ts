// The contract of the Spend module, run over both adapters: the ledger file and memory.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { memorySpend } from './fakes/spend.js';
import { fileSpend } from './ledger.js';
import { onNoFeature, sessionEndOf, sessionFactsOf, type Entry, type Spend } from './spend.js';

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'nightjar-spend-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const entry = (at: Date, costUsd: number, over: Partial<Entry> = {}): Entry => ({
	at: at.toISOString(),
	repo: 'o/r',
	feature: '1',
	ticket: '2',
	branch: 'factory/1-a',
	step: 'build',
	session: 's',
	costUsd,
	outcome: 'built',
	...over
});

const adapters: [string, () => Spend][] = [
	['file', () => fileSpend(join(dir, 'nested', 'runs.jsonl'))],
	['in-memory', () => memorySpend()]
];

describe.each(adapters)('the %s Spend', (_name, make) => {
	const morning = new Date(2026, 9, 30, 8, 0);

	it('has nothing spent before anything is recorded', () => {
		const spend = make();
		expect(spend.entries()).toEqual([]);
		expect(spend.today(morning)).toBe(0);
		expect(spend.dayOver(morning, 60)).toBeNull();
	});

	it('gives back the entries recorded, oldest first', () => {
		const spend = make();
		const first = entry(morning, 4.5);
		const second = entry(new Date(2026, 9, 30, 9), 1, { step: 'fix', outcome: 'round 1' });
		spend.record(first);
		spend.record(second);
		expect(spend.entries()).toEqual([first, second]);
	});

	it('adds up the local day, not the others', () => {
		const spend = make();
		spend.record(entry(morning, 4.5));
		spend.record(entry(new Date(2026, 9, 30, 23, 30), 1.25));
		spend.record(entry(new Date(2026, 9, 29, 23, 59), 50));
		spend.record(entry(new Date(2026, 9, 31, 0, 1), 70));
		expect(spend.today(morning)).toBe(5.75);
	});

	it('says the day is over once it has spent its limit, in the words a person reads', () => {
		const spend = make();
		spend.record(entry(morning, 59.5));
		expect(spend.dayOver(morning, 60)).toBeNull();
		spend.record(entry(morning, 0.5));
		expect(spend.dayOver(morning, 60)).toBe(
			"today's estimated spend, $60.00, reached the daily limit of $60.00"
		);
		expect(spend.dayOver(new Date(2026, 9, 31, 8), 60)).toBeNull();
	});

	it('lets a piece of work spend what is left of its cap while that is $1 or more', () => {
		const spend = make();
		expect(spend.allowance(15, 3)).toEqual({ usd: 12, enough: true });
		expect(spend.allowance(15, 14)).toEqual({ usd: 1, enough: true });
		expect(spend.allowance(15, 14.5)).toEqual({ usd: 0.5, enough: false });
		expect(spend.allowance(15, 16)).toEqual({ usd: -1, enough: false });
	});

	describe('with Sessions running in other Slots', () => {
		it('does not hold a second cap when the day cannot fit it beside the one running', () => {
			const spend = make();
			spend.record(entry(morning, 50));
			spend.reserve(5);
			expect(spend.hold(10, morning, 60)).toBe(
				"today's estimated spend, $50.00, plus $5.00 held for the Sessions running in other Slots and $10.00 for this Session would pass the daily limit of $60.00"
			);
			// the work's own cap is not cut by the other Slots: its Session waits where it starts instead
			expect(spend.allowance(10, 0)).toEqual({ usd: 10, enough: true });
			// one that fits still starts
			expect(typeof spend.hold(5, morning, 60)).toBe('object');
		});

		it('checks and holds in one step, so two Sessions cannot both start on the same dollars', () => {
			const spend = make();
			spend.record(entry(morning, 55));
			const first = spend.hold(10, morning, 60);
			expect(typeof first).toBe('object');
			expect(spend.hold(10, morning, 60)).toBe(
				"today's estimated spend, $55.00, plus $10.00 held for the Sessions running in other Slots, reached the daily limit of $60.00"
			);
			// once the first ends, the second may start
			if (typeof first !== 'string') first.release();
			expect(typeof spend.hold(10, morning, 60)).toBe('object');
		});

		it('counts every Session running', () => {
			const spend = make();
			spend.reserve(10);
			spend.reserve(10);
			expect(typeof spend.hold(10, morning, 30)).toBe('object');
			expect(typeof spend.hold(10, morning, 39)).toBe('string');
		});

		it('does not call the day over for the caps held, only for what it spent', () => {
			const spend = make();
			spend.record(entry(morning, 50));
			spend.reserve(10);
			expect(spend.dayOver(morning, 60)).toBeNull();
			spend.record(entry(morning, 10));
			expect(spend.dayOver(morning, 60)).not.toBeNull();
		});

		it('gives the cap back when its Session ends, and counts what it spent in its place', () => {
			const spend = make();
			spend.record(entry(morning, 50));
			const running = spend.reserve(5);
			expect(typeof spend.hold(10, morning, 60)).toBe('string');
			// the Session ends having spent $2, and its ledger line takes the cap's place
			spend.record(entry(morning, 2));
			running.release();
			expect(spend.today(morning)).toBe(52);
			const next = spend.hold(8, morning, 60);
			expect(typeof next).toBe('object');
			// a second release gives nothing back twice
			running.release();
			expect(typeof spend.hold(1, morning, 60)).toBe('string');
			if (typeof next !== 'string') next.release();
		});

		it('holds what a Session spent in place of its cap until its ledger line is recorded', () => {
			const spend = make();
			spend.record(entry(morning, 40));
			const other = spend.reserve(10);
			const ended = spend.reserve(10);
			// $40 + $10 + $10 = $60: nothing more fits
			expect(typeof spend.hold(1, morning, 60)).toBe('string');
			ended.settle('s-ended', 3);
			// $40 + $10 + the $3 spent leaves $7
			const fits = spend.hold(7, morning, 60);
			expect(typeof fits).toBe('object');
			if (typeof fits !== 'string') fits.release();
			expect(typeof spend.hold(8, morning, 60)).toBe('string');
			// its line lands: the $3 is counted once, in the ledger
			spend.record(entry(morning, 3, { session: 's-ended' }));
			const after = spend.hold(7, morning, 60);
			expect(typeof after).toBe('object');
			if (typeof after !== 'string') after.release();
			// a second settle or release gives nothing back twice
			ended.settle('s-ended', 3);
			ended.release();
			expect(typeof spend.hold(8, morning, 60)).toBe('string');
			other.release();
		});

		it('wakes a Session waiting for room once a cap is given back, or when the run stops', async () => {
			const spend = make();
			// with nothing held there is nothing to wait for
			await spend.freed();
			const running = spend.reserve(5);
			let woke = false;
			const waiting = spend.freed().then(() => {
				woke = true;
			});
			await Promise.resolve();
			expect(woke).toBe(false);
			running.release();
			await waiting;
			expect(woke).toBe(true);

			spend.reserve(5);
			const stop = new AbortController();
			const stopped = spend.freed(stop.signal);
			stop.abort();
			await stopped;
		});
	});

	it('holds a cap as it always did when no other Session is running', () => {
		const spend = make();
		spend.record(entry(morning, 59));
		// a Session whose cap passes the limit still starts: only the spend so far counts, where the work starts
		expect(spend.dayOver(morning, 60)).toBeNull();
		spend.record(entry(morning, 2));
		// and a Feature's fix rounds go on past the limit, as with one Slot
		expect(typeof spend.hold(15, morning, 60)).toBe('object');
	});
});

describe('sessionFactsOf', () => {
	it('gives a ledger line the login the Session ran on beside its other facts, and none it did not have', () => {
		const facts = { models: [], refused: ['Bash: git push'], effort: 'high', login: 'work' };
		const outcome = { ...facts, costUsd: 2 };
		expect(sessionFactsOf(outcome)).toEqual(facts);
		expect(sessionFactsOf({ login: 'work' })).toEqual({ login: 'work' });
		const none = sessionFactsOf({ effort: 'high', login: undefined });
		expect(none).not.toHaveProperty('login');
	});
});

it('says a Retro, a Survey and a Shortlist work on no Feature, and an Exploration or a build does', () => {
	const steps = ['retro', 'survey', 'shortlist', 'explore', 'build'] as const;
	expect(steps.filter(onNoFeature)).toEqual(['retro', 'survey', 'shortlist']);
});

describe('sessionEndOf', () => {
	it('reads a line by its `end`, whatever its words say', () => {
		expect(sessionEndOf({ outcome: 'failed: x', end: 'done' })).toBe('done');
		expect(sessionEndOf({ outcome: 'odd', end: 'gaveUp' })).toBe('gaveUp');
		expect(sessionEndOf({ outcome: 'stopped by a person', end: 'failed' })).toBe('failed');
	});

	it.each([
		['stopped by a person', undefined, 'stopped'],
		['failed: stopped by a person', undefined, 'stopped'],
		['w/critique: stopped by a person', undefined, 'stopped'],
		['paused: the day reached its limit', undefined, 'paused'],
		['a11y: paused: the day reached its limit', undefined, 'paused'],
		['failed: the check stayed red', undefined, 'failed'],
		['pull checks 2 failed: no log', undefined, 'failed'],
		['odd', 'lasting', 'failed'],
		['questions, round 1', undefined, 'questions'],
		['round 3 gave up', undefined, 'gaveUp'],
		['a11y: blocked', undefined, 'gaveUp'],
		['built', undefined, 'done'],
		['approve', undefined, 'done']
	] as const)('reads an older line with only the words %s as %s', (outcome, failure, read) => {
		expect(sessionEndOf({ outcome, failure })).toBe(read);
	});
});
