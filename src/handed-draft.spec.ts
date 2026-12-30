import { describe, expect, it } from 'vitest';
import { handedDraftOf, handedSignal, withSteps } from './handed-draft.js';
import type { Decision, LogbookEntry, Place } from './logbook.js';

const log = (...entries: readonly (Decision & Place)[]): LogbookEntry[] =>
	entries.map((e) => ({ at: '2026-12-18T00:00:00Z', feature: '1', ...e }));
const handed = (cause: 'review' | 'conflict' | 'question', ticket?: string): Decision & Place => ({
	kind: 'handed',
	to: 'human',
	why: 'w',
	cause,
	...(ticket === undefined ? {} : { ticket })
});
const BUILT: Decision = {
	kind: 'buildStarted',
	by: 'go',
	branch: 'factory/1',
	workflow: null
};

describe('the hand-back a Conflict fix may run beside (docs/adr/1601)', () => {
	it('is the one the latest Build ended in, read as one step where it recorded none', () => {
		expect(handedDraftOf(log(BUILT, handed('review')))).toEqual({
			kind: 'fixable',
			back: { steps: [{ cause: 'review' }], review: {} }
		});
	});

	it('is none for a Ticket handed back, or once a later build began', () => {
		expect(handedDraftOf(log(BUILT, handed('question', '2')))).toMatchObject({ kind: 'leftAlone' });
		expect(handedDraftOf(log(BUILT, handed('review'), BUILT))).toMatchObject({
			kind: 'leftAlone'
		});
	});

	it('stands through a Conflict fix made beside it that stopped or faulted, and ends once one gives up', () => {
		const beside = (e: Decision): Decision & Place => ({ ...e, whileHandedBack: true });
		const stood = log(
			BUILT,
			handed('review'),
			beside({ kind: 'stopped' }),
			beside({ kind: 'fault', place: 'p', why: 'w', passing: false, cause: 'machine' })
		);
		expect(handedDraftOf(stood)).toMatchObject({ kind: 'fixable' });
		const more = beside({
			kind: 'handed',
			to: 'human',
			why: 'w',
			cause: 'review',
			steps: [{ cause: 'review' }, { cause: 'conflict' }]
		});
		expect(handedDraftOf([...stood, ...log(more)])).toEqual({
			kind: 'leftAlone',
			why: 'it was handed back for Review not satisfied and Merge conflict'
		});
	});
});

describe('the Signal a Feature was handed back with', () => {
	it('is the one it carries alone, and none beside the Go or working', () => {
		expect(handedSignal(['needsInfo'])).toBe('needsInfo');
		expect(handedSignal(['human', 'needsInfo', 'ready'])).toBe('human');
		expect(handedSignal([])).toBeNull();
		expect(handedSignal(['human', 'go'])).toBeNull();
		expect(handedSignal(['human', 'working'])).toBeNull();
	});
});

describe('the steps of a hand-back once a Conflict fix adds one', () => {
	it('are ranked as every hand-back is, and hold one Tripwire step, a file in it once with its newer content', () => {
		const steps = withSteps(
			[{ cause: 'tripwire', tripwires: [{ file: 'a', content: '1' }] }, { cause: 'pullChecks' }],
			[
				{
					cause: 'tripwire',
					tripwires: [
						{ file: 'a', content: '2' },
						{ file: 'b', content: '1' }
					]
				}
			]
		);
		expect(steps).toEqual([
			{
				cause: 'tripwire',
				tripwires: [
					{ file: 'a', content: '2' },
					{ file: 'b', content: '1' }
				]
			},
			{ cause: 'pullChecks' }
		]);
		expect(withSteps([{ cause: 'pullChecks' }], [{ cause: 'tripwire' }])[0]?.cause).toBe(
			'tripwire'
		);
	});
});
