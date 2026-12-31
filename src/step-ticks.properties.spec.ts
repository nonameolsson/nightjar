import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import type { Decision, LogbookEntry } from './logbook.js';
import type { OpenIssue, SteppedTripwire } from './status-shape.js';
import { handedSteps, settledSteps } from './step-ticks.js';

const REVIEWED = ['README.md', 'docs/a b.md'];
const GUARDED = ['package.json', 'factory.json'];
// a guarded file the hand-back did not list, which only a fix can set a Tripwire off on
const LATER = 'eslint.config.js';
const FILES = [...REVIEWED, ...GUARDED, LATER];

// What a file holds: at the hand-back, or as a Conflict fix leaves it (null: not on the branch). A person writes content of their own.
const content = fc.constantFrom('a', 'b', 'c', null);
const file = fc.constantFrom(...FILES);

type Event =
	// a Conflict fix that pushed, the files it changed, and those of them it set off a Tripwire on
	| {
			readonly by: 'fix';
			readonly changes: ReadonlyMap<string, string | null>;
			readonly trips: readonly string[];
	  }
	// one that gave up, so pushed nothing
	| { readonly by: 'gaveUp' }
	| { readonly by: 'edit'; readonly file: string; readonly deletes: boolean }
	| { readonly by: 'call'; readonly file: string };

const event: fc.Arbitrary<Event> = fc.oneof(
	{
		weight: 3,
		arbitrary: fc.record({
			by: fc.constant('fix' as const),
			changes: fc.array(fc.tuple(file, content), { maxLength: 4 }).map((pairs) => new Map(pairs)),
			trips: fc.subarray([...GUARDED, LATER])
		})
	},
	{ weight: 1, arbitrary: fc.record({ by: fc.constant('gaveUp' as const) }) },
	{
		weight: 2,
		arbitrary: fc.record({ by: fc.constant('edit' as const), file, deletes: fc.boolean() })
	},
	{
		weight: 1,
		arbitrary: fc.record({
			by: fc.constant('call' as const),
			file: fc.constantFrom(...GUARDED, LATER)
		})
	}
);

const entry = (decision: Decision, beside = false): LogbookEntry => ({
	at: '2026-12-18T00:00:00Z',
	feature: '1',
	...decision,
	...(beside ? { whileHandedBack: true as const } : {})
});

const OPEN: readonly OpenIssue[] = REVIEWED.map((path, i) => ({
	axis: 'spec',
	text: 'Keep it?',
	path,
	fix: 'person',
	question: `q${String(i)}`
}));

const handed = (tripwires: readonly SteppedTripwire[], beside = false) =>
	entry(
		{
			kind: 'handed',
			to: 'human',
			why: 'w',
			steps: [
				{ cause: 'review', issues: OPEN.map((_, i) => i) },
				{ cause: 'tripwire', tripwires: [...tripwires] }
			],
			open: [...OPEN],
			head: 'handBack'
		},
		beside
	);

const conflictFix = (end: 'pushed' | 'gaveUp', commit?: string) =>
	entry(
		{
			kind: 'conflictFix',
			round: 1,
			rounds: 6,
			conflicting: [],
			end,
			...(commit === undefined ? {} : { commit })
		},
		true
	);

// The branch and its Logbook after `events`, and, as a person would tell it, which files they have seen to since they were last asked
async function played(
	start: ReadonlyMap<string, string | null>,
	events: readonly Event[],
	// a Conflict fix and a build of an earlier hand-back, whose commit this one must not read
	earlier: boolean
) {
	const now = new Map(start);
	const commits = new Map<string, { before: Map<string, string | null>; after: typeof now }>();
	const asked = new Map(GUARDED.map((f) => [f, start.get(f) ?? null]));
	const seen = new Set(GUARDED.map((f) => `${f}\n${String(asked.get(f))}`));
	const edited = new Set<string>();
	const tripwireSeen = new Set<string>();
	const kept = new Set<string>();
	const tripped = () => [...asked].map(([f, c]) => ({ file: f, content: c }));
	const logbook: LogbookEntry[] = [];
	if (earlier) {
		logbook.push(
			handed(tripped()),
			conflictFix('pushed', 'gone'),
			entry({ kind: 'buildStarted', by: 'go', branch: 'b', workflow: null })
		);
	}
	logbook.push(handed(tripped()));
	for (const [i, e] of events.entries()) {
		if (e.by === 'edit') {
			// a person deletes only a file that is there and they have not changed yet, so it is a change
			const deletes = e.deletes && !edited.has(e.file) && (now.get(e.file) ?? null) !== null;
			now.set(e.file, deletes ? null : `person ${String(i)}`);
			edited.add(e.file);
			tripwireSeen.add(e.file);
		} else if (e.by === 'call') {
			// a person calls only on a Tripwire they were shown
			if (!asked.has(e.file)) continue;
			kept.add(e.file);
			logbook.push(
				entry({
					kind: 'tripwireCall',
					file: e.file,
					content: now.get(e.file) ?? null,
					call: 'keep',
					by: 'alice'
				})
			);
			tripwireSeen.add(e.file);
		} else if (e.by === 'gaveUp') logbook.push(conflictFix('gaveUp'));
		else {
			const commit = `fix${String(i)}`;
			const before = new Map(now);
			for (const [f, c] of e.changes) now.set(f, c);
			commits.set(commit, { before, after: new Map(now) });
			logbook.push(conflictFix('pushed', commit));
			// as the fix raises them (`newTripwires`, src/build.ts): not on a file that still waits unless the person kept it, and never on content shown before
			const added = e.trips.filter(
				(f) =>
					before.get(f) !== now.get(f) &&
					(!asked.has(f) || kept.has(f)) &&
					!seen.has(`${f}\n${String(now.get(f) ?? null)}`)
			);
			for (const f of added) {
				const at = now.get(f) ?? null;
				asked.set(f, at);
				seen.add(`${f}\n${String(at)}`);
				tripwireSeen.delete(f);
			}
			if (added.length > 0) logbook.push(handed(tripped(), true));
		}
	}
	const at = (commit: string, f: string, side?: 'before') => {
		if (commit === 'HEAD') return now.get(f) ?? null;
		if (commit === 'handBack') return start.get(f) ?? null;
		const found = commits.get(commit);
		if (found === undefined) throw new Error(`no such commit: ${commit}`);
		return (side === 'before' ? found.before : found.after).get(f) ?? null;
	};
	const steps = handedSteps(logbook);
	if (steps === null) throw new Error('no steps');
	const { done, waiting } = await settledSteps(steps, {
		picked: () => Promise.resolve(new Set()),
		named: () => false,
		branch: () =>
			Promise.resolve({
				changed: FILES.map((f) => ({ file: f, content: now.get(f) ?? null })),
				since: new Set(FILES.filter((f) => now.get(f) !== start.get(f))),
				contentAt: (commit, f, side) => Promise.resolve(at(commit, f, side))
			})
	});
	return {
		done,
		waiting: waiting.map((s) => s.cause),
		// a person changed the file, and it is not as the hand-back left it
		review: REVIEWED.every((f) => edited.has(f) && now.get(f) !== start.get(f)),
		tripwire: [...asked.keys()].every((f) => tripwireSeen.has(f))
	};
}

describe('the steps of a hand-back a Conflict fix ran beside', () => {
	it("are done by a person's changes and calls, never by what the fixes changed", async () => {
		await holds(
			fc.property(
				fc.tuple(content, content, content, content, content),
				fc.array(event, { maxLength: 12 }),
				fc.boolean(),
				async (first, events, earlier) => {
					const start = new Map(FILES.map((f, i) => [f, first[i] ?? null]));
					const got = await played(start, events, earlier);
					expect(got.done.has('review')).toBe(got.review);
					expect(got.done.has('tripwire')).toBe(got.tripwire);
					expect(got.waiting).toEqual([
						...(got.review ? [] : ['review']),
						...(got.tripwire ? [] : ['tripwire'])
					]);
				}
			)
		);
	});
});
