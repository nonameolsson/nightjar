// What follows a passing fault, read from the Feature's Logbook alone (docs/adr/0038). The queue's specs show what the Tracker is left with.
import { describe, expect, it } from 'vitest';
import type { Decision, LogbookEntry, Place } from './logbook.js';
import { nextTryOf, passingNext, passingStreak, retryingOf } from './passing-retry.js';

const START = new Date('2026-10-30T09:00:00.000Z');
const at = (minutes: number) => new Date(START.getTime() + minutes * 60_000);

const entry = (minutes: number, decision: Decision & Place): LogbookEntry => ({
	at: at(minutes).toISOString(),
	feature: '2',
	...decision
});

// a run took the Feature, as the claim writes it
const took = (minutes: number) =>
	entry(minutes, { kind: 'signal', signal: 'working', on: true, pid: 1 });

// a build that stopped on a passing fault and was given try `attempt`, its next try `wait` minutes on
const retried = (minutes: number, attempt: number, wait: number) => [
	took(minutes),
	entry(minutes, {
		kind: 'retry',
		why: 'read ECONNRESET',
		attempt,
		of: 3,
		until: at(minutes + wait).toISOString()
	}),
	entry(minutes, { kind: 'signal', signal: 'working', on: false })
];

describe('passingNext', () => {
	it('gives a first passing fault try 1 of 3, its next try 5 minutes on', () => {
		expect(passingNext([took(0)], at(0))).toEqual({
			kind: 'retry',
			attempt: 1,
			of: 3,
			until: at(5).toISOString()
		});
	});

	it('waits three times as long after the second in a row', () => {
		const entries = [...retried(0, 1, 5), took(5)];
		expect(passingNext(entries, at(5))).toMatchObject({ attempt: 2, until: at(20).toISOString() });
	});

	it('says the tries ran out on the third in a row', () => {
		const entries = [...retried(0, 1, 5), ...retried(5, 2, 15), took(20)];
		expect(passingNext(entries, at(20))).toEqual({ kind: 'ranOut', of: 3 });
	});

	it('starts again once a take of the Feature ended any other way', () => {
		const entries = [
			...retried(0, 1, 5),
			took(5),
			entry(6, { kind: 'pullOpened', url: 'https://example.test/pull/1', created: true }),
			entry(6, { kind: 'signal', signal: 'working', on: false }),
			took(30)
		];
		expect(passingStreak(entries)).toBe(0);
		expect(passingNext(entries, at(30))).toMatchObject({ attempt: 1 });
	});

	it('counts a Ticket taking working on as no take of the Feature', () => {
		const entries = [
			...retried(0, 1, 5),
			took(5),
			{ ...entry(5, { kind: 'signal', signal: 'working', on: true }), ticket: '3' }
		];
		expect(passingStreak(entries)).toBe(1);
	});
});

describe('nextTryOf', () => {
	it('holds the Feature until its next try, and lets it go once that time has come', () => {
		const entries = retried(0, 1, 5);
		expect(nextTryOf(entries, at(4))).toBe(at(5).toISOString());
		expect(nextTryOf(entries, at(5))).toBeNull();
	});

	it('holds nothing once a run took the Feature since, as `nightjar <id>` may', () => {
		expect(nextTryOf([...retried(0, 1, 5), took(1)], at(2))).toBeNull();
	});

	it('holds nothing with no retry', () => {
		expect(nextTryOf([took(0)], at(1))).toBeNull();
	});
});

describe('retryingOf', () => {
	it('names the try that comes, the fault and the time, while the Feature waits for it', () => {
		expect(retryingOf(retried(0, 1, 5), at(2))).toEqual({
			why: 'read ECONNRESET',
			attempt: 2,
			of: 3,
			until: at(5).toISOString()
		});
	});

	it('says the fault by its first line only', () => {
		const entries = [
			took(0),
			entry(0, {
				kind: 'retry',
				why: 'gh could not read issue #7\nsecond line',
				attempt: 2,
				of: 3,
				until: at(15).toISOString()
			})
		];
		expect(retryingOf(entries, at(1))).toMatchObject({
			why: 'gh could not read issue #7',
			attempt: 3
		});
	});

	it('is nothing once the next try has come, or a run took the Feature since', () => {
		expect(retryingOf(retried(0, 1, 5), at(5))).toBeNull();
		expect(retryingOf([...retried(0, 1, 5), took(1)], at(2))).toBeNull();
		expect(retryingOf([took(0)], at(1))).toBeNull();
	});
});
