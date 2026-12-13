import { describe, expect, it } from 'vitest';
import { FAILURE_WORDS, type Failure } from './failures.js';
import type { ToolCall } from './passages.js';
import type { Entry } from './spend.js';
import {
	CLASSES,
	failureCountsOf,
	sessionsIn,
	type CountedSession
} from './retro-failure-counts.js';

// a Tool call that failed with the class and recovery given, or one that did not fail
let n = 0;
const call = (failure?: Failure): ToolCall => {
	n += 1;
	return {
		n,
		passage: 1,
		resume: 1,
		kind: 'command',
		tool: 'Bash',
		target: 'x',
		input: '{}',
		result: '',
		thinking: '',
		failed: failure !== undefined,
		...(failure === undefined ? {} : { failure })
	};
};
const session = (ref: string | null, calls: readonly ToolCall[] | null): CountedSession => ({
	ref,
	session: `s-${ref ?? 'ok'}`,
	calls
});

describe('failureCountsOf', () => {
	it('lists the classes in the order failures.ts names them', () => {
		expect(CLASSES).toEqual(Object.keys(FAILURE_WORDS));
	});

	it('counts nothing for no Sessions, and leaves out classes no Tool call failed with', () => {
		expect(failureCountsOf([])).toEqual({ read: 0, left: 0, classes: [] });
		expect(failureCountsOf([session('F1', [call()])])).toEqual({ read: 1, left: 0, classes: [] });
	});

	it('keeps recovered and not recovered apart, and leaves out a Session with no Transcript', () => {
		const got = failureCountsOf([
			session('F1', [
				call({ class: 'check red', recovered: 4 }),
				call({ class: 'check red', recovered: null }),
				call({ class: 'other', recovered: null })
			]),
			session('F2', null)
		]);
		expect(got).toEqual({
			read: 1,
			left: 1,
			classes: [
				{
					class: 'check red',
					recovered: 1,
					unrecovered: 1,
					sessions: 1,
					top: [{ ref: 'F1', session: 's-F1', recovered: 1, unrecovered: 1 }]
				},
				{
					class: 'other',
					recovered: 0,
					unrecovered: 1,
					sessions: 1,
					top: [{ ref: 'F1', session: 's-F1', recovered: 0, unrecovered: 1 }]
				}
			]
		});
	});

	it('names the three Sessions with the most of a class, the older first on a tie', () => {
		const some = (count: number) =>
			Array.from({ length: count }, () => call({ class: 'sandbox', recovered: 1 }));
		const got = failureCountsOf([
			session('F1', some(1)),
			session('F2', some(2)),
			session('F3', some(2)),
			session('F4', some(2)),
			session('F5', some(5))
		]);
		expect(got.classes).toHaveLength(1);
		expect(got.classes[0]).toMatchObject({ recovered: 12, sessions: 5 });
		expect(got.classes[0]?.top.map((t) => t.ref)).toEqual(['F5', 'F2', 'F3']);
	});
});

describe('sessionsIn', () => {
	const line = (session: string, at: number): Entry => ({
		at: new Date(at).toISOString(),
		repo: 'o/app',
		feature: '1',
		ticket: null,
		branch: '',
		step: 'build',
		session,
		costUsd: 0,
		outcome: 'done'
	});

	it('names each Session of the window once, the oldest first, however it ended, and none outside it', () => {
		const window = { from: 1000, to: 5000 };
		expect(
			sessionsIn(
				[
					line('s-before', 1000),
					line('s-a', 2000),
					line('s-b', 3000),
					line('s-a', 4000),
					line('s-after', 6000)
				],
				window
			)
		).toEqual(['s-a', 's-b']);
	});
});

it('names a Session the prompt does not list by its id alone', () => {
	const got = failureCountsOf([session(null, [call({ class: 'sandbox', recovered: 9 })])]);
	expect(got.classes[0]?.top).toEqual([
		{ ref: null, session: 's-ok', recovered: 1, unrecovered: 0 }
	]);
});
