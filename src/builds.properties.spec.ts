import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { foldBuilds, handedForConflict } from './builds.js';
import { holds } from './fakes/property.js';
import type { Decision, LogbookEntry } from './logbook.js';
import { branchMovedWhy } from './next-step.js';

// what a Conflict fix gives up with: any words, and those that end as the reason for a moved branch does
const words = fc.oneof(
	fc.string(),
	fc.string({ unit: 'binary', minLength: 1, maxLength: 400 }),
	fc.string().map((s) => `the Session is blocked: ${s} moved on the Code host`),
	fc.constant('moved on the Code host')
);
// a git branch name, which holds no space
const branch = fc.stringMatching(/^[^\s~^:?*[\\]{1,120}$/, { size: 'max' });
const round = fc.integer({ min: 1, max: 10 });

const fix = (at: number, end: 'pushed' | 'gaveUp' | 'diverged', why?: string): Decision => ({
	kind: 'conflictFix',
	round: at,
	rounds: 10,
	conflicting: ['a.txt'],
	end,
	...(why === undefined ? {} : { why })
});
const handed = (why: string, cause: 'conflict' | 'secretFound'): Decision => ({
	kind: 'handed',
	to: 'human',
	why,
	cause
});

// how the last thing that happened to the draft ended, as the build writes it to the Logbook, and whether that leaves a merge conflict for a person
const ending = fc.oneof(
	fc.tuple(round, words).map(([n, why]) => ({
		wrote: [fix(n, 'gaveUp', why), handed(`Conflict fix ${String(n)} gave up: ${why}`, 'conflict')],
		conflict: true
	})),
	// a fix that gave up with no hand-back entry of its own
	fc.tuple(round, words).map(([n, why]) => ({ wrote: [fix(n, 'gaveUp', why)], conflict: true })),
	fc.tuple(round, branch).map(([n, b]) => ({
		wrote: [handed(branchMovedWhy(b), 'conflict'), fix(n, 'diverged')],
		conflict: false
	})),
	// a build's push, or a Feedback round's, that the branch had moved under
	branch.map((b) => ({ wrote: [handed(branchMovedWhy(b), 'conflict')], conflict: false })),
	round.map((n) => ({
		wrote: [
			handed('the Code host refused the push: it found a secret', 'secretFound'),
			fix(n, 'diverged')
		],
		conflict: false
	})),
	round.map((n) => ({ wrote: [fix(n, 'pushed')], conflict: false }))
);

const opened: Decision[] = [
	{ kind: 'buildStarted', by: 'go', branch: 'factory/1-x', base: 'main', workflow: null },
	{ kind: 'pullOpened', url: 'https://example.test/pull/1', created: true }
];

describe('handedForConflict, for any Conflict fixes a draft has had', () => {
	it('holds where the last one gave up, and not after a push or a branch someone else pushed to', async () => {
		await holds(
			fc.property(fc.nat({ max: 5 }), ending, (worked, { wrote, conflict }) => {
				const decisions = [
					...opened,
					...Array.from({ length: worked }, (_, i) => fix(i + 1, 'pushed')),
					...wrote
				];
				const entries = decisions.map((d, i): LogbookEntry => ({
					...d,
					feature: '1',
					at: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString()
				}));
				const latest = foldBuilds({ entries, lines: [], alive: null }).at(-1);
				if (latest === undefined) throw new Error('a draft has a Build');
				expect(handedForConflict({ ...latest, reason: latest.reason, cause: latest.cause })).toBe(
					conflict
				);
			})
		);
	});
});
