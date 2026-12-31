import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { STEP_RANK, type Cause } from './cause.js';
import { holds } from './fakes/property.js';
import { handedDraftOf, withSteps } from './handed-draft.js';
import type { Decision, LogbookEntry } from './logbook.js';
import type { HandBackStep, SteppedTripwire } from './status-shape.js';

// What the spec lets a Conflict fix run beside, written out here on purpose
const LISTED: readonly Cause[] = ['review', 'question', 'tripwire', 'pullChecks'];

const tripwires = fc.uniqueArray(
	fc.record({
		file: fc.oneof(fc.constantFrom('a.json', 'b.json'), fc.string()),
		content: fc.option(fc.string(), { nil: null })
	}),
	{ selector: (t) => t.file, maxLength: 4 }
);

// The steps of one hand-back: each Cause once, only a Tripwire step with files
const stepsFrom = (causes: fc.Arbitrary<readonly Cause[]>): fc.Arbitrary<readonly HandBackStep[]> =>
	fc
		.tuple(causes, tripwires)
		.map(([picked, files]) =>
			picked.map((cause) => (cause === 'tripwire' ? { cause, tripwires: files } : { cause }))
		);

const ranked = (causes: readonly Cause[]) =>
	[...causes].sort((a, b) => STEP_RANK.indexOf(a) - STEP_RANK.indexOf(b));

const filesOf = (steps: readonly HandBackStep[]): readonly SteppedTripwire[] =>
	steps.flatMap((s) => s.tripwires ?? []);

describe('the steps a Conflict fix adds to a hand-back', () => {
	it('lose and double nothing, keep the newer content, and add nothing twice', async () => {
		const earlier = stepsFrom(fc.shuffledSubarray([...LISTED], { minLength: 1 }).map(ranked));
		const added = stepsFrom(
			fc.shuffledSubarray<Cause>(['conflict', 'secretFound', 'tripwire'], { minLength: 1 })
		);
		await holds(
			fc.property(earlier, added, (was, more) => {
				const got = withSteps(was, more);
				const causes = [...new Set([...was, ...more].map((s) => s.cause))];
				expect(got.map((s) => s.cause)).toEqual(ranked(causes));
				const newest = new Map([...filesOf(was), ...filesOf(more)].map((t) => [t.file, t.content]));
				expect(
					filesOf(got)
						.map((t) => t.file)
						.sort()
				).toEqual([...newest.keys()].sort());
				for (const t of filesOf(got)) expect(t.content).toBe(newest.get(t.file));
				expect(withSteps(got, more)).toEqual(got);
			})
		);
	});
});

const entry = (decision: Decision, beside = false): LogbookEntry => ({
	at: '2026-12-18T00:00:00Z',
	feature: '1',
	...decision,
	...(beside ? { whileHandedBack: true as const } : {})
});

const handed = (steps: readonly HandBackStep[], beside = false) =>
	entry({ kind: 'handed', to: 'human', why: 'w', steps: [...steps] }, beside);

// What a Conflict fix writes as it goes, a hand-back aside
const fixWrote = fc.constantFrom<Decision>(
	{ kind: 'conflictFix', round: 1, rounds: 6, conflicting: [], end: 'pushed', commit: 'c' },
	{ kind: 'conflictFix', round: 1, rounds: 6, conflicting: [], end: 'gaveUp', why: 'w' },
	{ kind: 'conflictFix', round: 1, rounds: 6, conflicting: [], end: 'faulted' },
	{ kind: 'stopped' },
	{ kind: 'thrownAway', branch: 'side', why: 'w' },
	{ kind: 'tripwire', file: 'a.json', content: 'x', tripped: 'path', guard: 'check' }
);

const anyCauses = fc.shuffledSubarray([...STEP_RANK], { minLength: 1, maxLength: 3 }).map(ranked);

describe('what a Conflict fix writes beside a hand-back', () => {
	it('leaves the verdict on the draft, but for a hand-back of its own, which counts as any other', async () => {
		await holds(
			fc.property(
				stepsFrom(anyCauses),
				fc.array(fixWrote),
				fc.option(stepsFrom(fc.constantFrom(['conflict'], ['secretFound'], ['tripwire']))),
				fc.array(fixWrote),
				(first, before, added, after) => {
					const beside = (d: Decision) => entry(d, true);
					const steps = added === null ? first : withSteps(first, added);
					const log = [
						handed(first),
						...before.map(beside),
						...(added === null ? [] : [handed(steps, true)]),
						...after.map(beside)
					];
					const got = handedDraftOf(log);
					expect(got.kind).toBe(
						steps.every((s) => LISTED.includes(s.cause)) ? 'fixable' : 'leftAlone'
					);
					if (got.kind === 'fixable') expect(got.back.steps).toEqual(steps);
				}
			)
		);
	});
});
