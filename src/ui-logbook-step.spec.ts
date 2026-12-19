import { describe, expect, it } from 'vitest';
import type { LoggedSession, LogbookItem } from './logbook-reader.js';
import type { Decision, Place } from './logbook.js';
import { stepOf } from './ui-logbook-step.js';

let minute = 0;
const at = () => new Date(Date.UTC(2026, 0, 1, 9, (minute += 1))).toISOString();
const decision = (entry: Decision & Place): LogbookItem => ({
	kind: 'decision',
	entry: { at: at(), feature: '9', ...entry }
});
const round = (n: number, outcome = `w/polish: round ${String(n)}`): LogbookItem => ({
	kind: 'session',
	session: {
		id: `s${String(n)}`,
		at: at(),
		kind: 'step',
		ticket: null,
		outcome,
		costUsd: 1,
		transcript: '/dev/null'
	} satisfies LoggedSession
});
const ended = (n: number, left: string[], holds = false, rounds = 3) =>
	decision({ kind: 'stepRound', workflow: 'w', step: 'polish', round: n, rounds, holds, left });

describe('stepOf', () => {
	it('is null for a part with no limit and no round entry, as a Step with no until has', () => {
		expect(stepOf([round(1, 'w/lint: round 1')], { live: null })).toBeNull();
	});

	it('takes the limit from a round entry, and counts the items each round left', () => {
		const model = stepOf([round(1), ended(1, ['a', 'b'], false, 4)], { live: null });
		expect(model?.limit).toBe(4);
		expect(model?.rounds.map((r) => [r.round, r.state, r.left])).toEqual([[1, 'left', 2]]);
		expect(model?.end).toEqual({ kind: 'unsettled' });
	});

	it('ends as its verdict says', () => {
		const model = stepOf(
			[
				round(1),
				ended(1, [], true),
				decision({
					kind: 'stepVerdict',
					workflow: 'w',
					step: 'polish',
					verdict: 'done',
					rounds: 1,
					left: []
				})
			],
			{ limit: 3, live: null }
		);
		expect(model?.rounds[0]?.state).toBe('met');
		expect(model?.end).toEqual({ kind: 'done' });
	});

	it('numbers a round that failed with no number in its outcome after the one before', () => {
		const model = stepOf([round(1), ended(1, ['x']), round(0, 'w/polish: failed: overloaded')], {
			limit: 3,
			live: null
		});
		expect(model?.rounds.map((r) => [r.round, r.state])).toEqual([
			[1, 'left'],
			[2, 'failed']
		]);
	});
});
