// What a Feature's Logbook says the run still owes it.
import { describe, expect, it } from 'vitest';
import type { Decision, LogbookEntry } from './logbook.js';
import { owedOf } from './owed.js';

const log = (...decisions: Decision[]): LogbookEntry[] =>
	decisions.map((d, i) => ({ at: `2026-10-30T09:0${String(i)}:00.000Z`, feature: '1', ...d }));

const started: Decision = {
	kind: 'buildStarted',
	by: 'go',
	branch: 'factory/1-one',
	workflow: null
};

const NOTE = {
	state: 'waiting',
	sentence: 'Nightjar needs you.',
	tickets: [],
	pull: null,
	next: null,
	session: null
} as const;

describe('owedOf', () => {
	it('owes nothing from a Logbook that holds no owed write', () => {
		expect(owedOf([])).toBeNull();
		expect(owedOf(log(started, { kind: 'signal', signal: 'working', on: true }))).toBeNull();
	});

	it('gives the writes owed in the order letting go makes them, each with what makes it again', () => {
		const got = owedOf(
			log(
				started,
				{ kind: 'owed', what: 'working', why: 'a' },
				{ kind: 'owed', what: 'comment', why: 'b', comment: 'Look here.' },
				{ kind: 'owed', what: 'signal', why: 'c', signal: 'needsInfo' },
				{ kind: 'owed', what: 'note', why: 'd', note: NOTE }
			)
		);
		expect(got).toEqual({
			whats: ['note', 'signal', 'comment', 'working'],
			note: NOTE,
			signal: 'needsInfo',
			comment: 'Look here.'
		});
	});

	it('clears a write the Logbook says was paid, and owes it again when it is owed again', () => {
		const owed: Decision = { kind: 'owed', what: 'signal', why: 'c', signal: 'human' };
		expect(owedOf(log(started, owed, { kind: 'paid', what: 'signal' }))).toBeNull();
		expect(owedOf(log(started, owed, { kind: 'paid', what: 'signal' }, owed))).toMatchObject({
			whats: ['signal']
		});
	});

	it('reads the latest entry of a write that is owed twice', () => {
		const got = owedOf(
			log(
				started,
				{ kind: 'owed', what: 'comment', why: 'a', comment: 'first' },
				{ kind: 'owed', what: 'comment', why: 'b', comment: 'second' }
			)
		);
		expect(got?.comment).toBe('second');
	});

	it('forgets what an earlier build owed once a new build begins', () => {
		expect(
			owedOf(
				log(started, { kind: 'owed', what: 'working', why: 'a' }, started, {
					kind: 'owed',
					what: 'signal',
					why: 'b',
					signal: 'human'
				})
			)
		).toMatchObject({ whats: ['signal'] });
		expect(owedOf(log(started, { kind: 'owed', what: 'working', why: 'a' }, started))).toBeNull();
	});

	it('finds a write owed in a Conflict fix Build, which is written after the fix’s own entry', () => {
		const fix: Decision = {
			kind: 'conflictFix',
			round: 1,
			rounds: 2,
			conflicting: ['a.ts'],
			end: 'pushed'
		};
		const owed: Decision = { kind: 'owed', what: 'signal', why: 'HTTP 502', signal: 'human' };
		expect(owedOf(log(started, { kind: 'owed', what: 'working', why: 'a' }, fix, owed))).toEqual({
			whats: ['signal'],
			signal: 'human'
		});
		// what the build before it owed is forgotten, as when a build begins
		expect(owedOf(log(started, owed, fix))).toBeNull();
	});
});
