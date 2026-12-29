import { describe, expect, it } from 'vitest';
import { fromPartial } from '@total-typescript/shoehorn';
import type { LoggedSession, LogbookItem, ReviewAxisRun } from './logbook-reader.js';
import type { Decision, Place } from './logbook.js';
import type { ReviewAxis } from './prompt.js';
import type { Building } from './status-shape.js';
import { alsoNoticedHtml } from './ui-logbook-review-open.js';
import { noticedOf, reviewOf } from './ui-logbook-review.js';

let minute = 0;
const at = () => new Date(Date.UTC(2026, 0, 1, 9, (minute += 1))).toISOString();
const decision = (entry: Decision & Place): LogbookItem => ({
	kind: 'decision',
	entry: { at: at(), feature: '9', ...entry }
});
const roundSession = (costUsd: number): LogbookItem => ({
	kind: 'session',
	session: {
		id: `s${String(minute)}`,
		at: at(),
		kind: 'reviewRound',
		ticket: null,
		outcome: 'fixed',
		costUsd,
		transcript: '/dev/null'
	} satisfies LoggedSession
});
const issue = (problem: string, fix: 'agent' | 'person' = 'agent') => ({
	file: 'src/a.ts',
	problem,
	fix
});
const axis = (a: ReviewAxis, issues: ReturnType<typeof issue>[]): ReviewAxisRun => ({
	axis: a,
	sessions: [
		{
			id: `${a}-${String(minute)}`,
			at: at(),
			kind: 'review',
			ticket: null,
			outcome: issues.length === 0 ? 'approve' : 'changes',
			costUsd: 0.5,
			transcript: '/dev/null',
			axis: a
		}
	],
	skipped: false,
	entry: {
		at: at(),
		feature: '9',
		kind: 'review',
		axis: a,
		verdict: issues.length === 0 ? 'approve' : 'changes',
		summary: null,
		issues: issues.map((i) => ({ ...i, axis: a }))
	}
});
const pass = (standards: ReturnType<typeof issue>[], spec: ReturnType<typeof issue>[]) =>
	({
		kind: 'review',
		review: { at: at(), axes: [axis('standards', standards), axis('spec', spec)] }
	}) satisfies LogbookItem;

describe('what a Review also noticed', () => {
	const noted = (problems: string[]) => {
		const run = axis('spec', []);
		return {
			kind: 'review',
			review: {
				at: at(),
				axes: [
					{
						...run,
						entry: fromPartial<NonNullable<ReviewAxisRun['entry']>>({
							...run.entry,
							advisory: problems.map((p) => issue(p))
						})
					}
				]
			}
		} satisfies LogbookItem;
	};

	it('stands apart from the open issues, each once, and leaves the Review approved', () => {
		const model = reviewOf([noted(['A typo.']), noted(['A typo.', 'A name.'])], {
			handed: null,
			live: null
		});
		expect(noticedOf(model).map((i) => i.problem)).toEqual(['A typo.', 'A name.']);
		expect(model.end).toEqual({ kind: 'approved' });
		const panel = alsoNoticedHtml(model);
		expect(panel).toContain('Also noticed');
		expect(panel).toContain('A name.');
	});

	it('is nothing in a Review logged before it', () => {
		const model = reviewOf([pass([], [issue('Twice.')])], { handed: null, live: null });
		expect(noticedOf(model)).toEqual([]);
		expect(alsoNoticedHtml(model)).toBe('');
	});
});

describe('reviewOf', () => {
	it('reads each pass as a round and each Review round between them as a fix, approved when the last round approves', () => {
		const model = reviewOf(
			[
				pass([issue('Twice.'), issue('Name it.')], []),
				roundSession(2),
				decision({
					kind: 'reviewRound',
					round: 1,
					end: 'fixed',
					commit: 'c1',
					declined: [{ file: 'src/a.ts', problem: 'Name it.', reason: 'It is named.' }]
				}),
				pass([], [])
			],
			{ handed: null, live: null, fixRounds: 3 }
		);
		expect(model.limit).toBe(3);
		expect(model.rounds.map((r) => r.verdict)).toEqual(['changes', 'approve']);
		expect(model.fixes).toMatchObject([
			{ fix: 1, state: 'done', taken: 1, commit: 'c1', costUsd: 2 }
		]);
		expect(model.fixes[0]?.declined).toEqual([
			{ axis: 'standards', problem: 'Name it.', file: 'src/a.ts', reason: 'It is named.' }
		]);
		expect(model.end).toEqual({ kind: 'approved' });
		expect(model.costUsd).toBe(4);
	});

	it('ends handed back on a fix thrown away, with the open issues split by who fixes them', () => {
		const model = reviewOf(
			[
				pass([issue('Twice.')], [issue('Pick a size.', 'person')]),
				roundSession(1),
				decision({ kind: 'reviewRound', round: 1, end: 'thrownAway', why: 'red', declined: [] })
			],
			{ handed: null, live: null }
		);
		expect(model.limit).toBeNull();
		expect(model.fixes).toMatchObject([{ state: 'failed', why: 'red' }]);
		expect(model.end).toMatchObject({
			kind: 'handedBack',
			why: 'fixFailed',
			person: [{ problem: 'Pick a size.', fix: 'person' }],
			rest: [{ problem: 'Twice.', fix: 'agent' }]
		});
	});

	it.each(['merged', 'closed'] as const)(
		'hands nothing back when the run ended because a person %s it, whatever the Review had found',
		(by) => {
			const endOf = (items: LogbookItem[], stopped: Decision & Place) =>
				reviewOf([...items, decision(stopped)], { handed: null, live: null, recorded: 1 }).end;
			const asks = () => pass([issue('Twice.')], []);
			const fixed = () => decision({ kind: 'reviewRound', round: 1, end: 'fixed', declined: [] });
			const failed = () =>
				decision({ kind: 'reviewRound', round: 1, end: 'thrownAway', why: 'red', declined: [] });
			const ended = { kind: 'unsettled', why: 'ended' };
			expect(endOf([asks()], { kind: 'stopped', by })).toEqual(ended);
			expect(endOf([asks(), fixed(), asks()], { kind: 'stopped', by })).toEqual(ended);
			expect(endOf([asks(), failed()], { kind: 'stopped', by })).toEqual(ended);
			expect(endOf([pass([], [issue('Pick.', 'person')])], { kind: 'stopped', by })).toEqual(ended);
			expect(endOf([pass([], [])], { kind: 'stopped', by })).toEqual({ kind: 'approved' });
			// a person's own Stop still hands it back
			expect(endOf([asks()], { kind: 'stopped' })).toMatchObject({
				kind: 'handedBack',
				why: 'stopped'
			});
		}
	);

	it('is in flight while a round reads, its axes reading with no verdict', () => {
		const live = fromPartial<Building>({ kind: 'building', ticket: null, step: 'review' });
		const model = reviewOf([], { handed: null, live });
		expect(model.rounds).toMatchObject([
			{
				round: 1,
				verdict: null,
				axes: { standards: { state: 'reading' }, spec: { state: 'reading' } }
			}
		]);
		expect(model.end).toEqual({ kind: 'inFlight' });
	});
});
