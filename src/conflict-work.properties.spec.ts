import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { foldBuilds, type Build } from './builds.js';
import { conflictedFiles, conflictWork, latestPullBuilds } from './conflict-work.js';
import { holds } from './fakes/property.js';
import type { Spent } from './ledger.js';
import type { Decision, LogbookEntry } from './logbook.js';
import { windowMeasures } from './measures-window.js';

// two of them read alike and differ only in how é is written, as two files in one repo can
const file = fc.oneof(
	fc.constantFrom('a.ts', 'A.ts', 'src/a b.ts', '__proto__', '\u00e9.ts', 'e\u0301.ts'),
	fc.string({ unit: 'binary', minLength: 1 })
);
const files = fc.uniqueArray(file, { maxLength: 4 });

// whole cents, so sums are exact
const cents = fc.integer({ min: 0, max: 5_000 });

// what a Session cost in each of its runs: the fix, then the check's fix rounds that resume it; none for a merge that needed no Session
const runs = fc.array(cents, { maxLength: 3 });

// what may happen on a draft that is no Conflict fix of it
const other = fc.oneof(
	fc.record({ is: fc.constant('baseMerge' as const) }),
	fc.record({ is: fc.constant('pullFix' as const), usd: cents }),
	fc.record({ is: fc.constant('feedbackRound' as const), usd: cents }),
	// a Conflict fix a Rate limit cut off: it writes a pause, never its own entry
	fc.record({ is: fc.constant('rateLimit' as const), usd: cents }),
	// a fault before any Conflict fix began, as when the worktree would not open
	fc.record({ is: fc.constant('faultBefore' as const) })
);
const others = fc.array(other, { maxLength: 2 });

const part = fc.record({ before: others, runs, conflicting: files });

// one Conflict fix: the parts a person's Pause cut it into, and how the last one ended
const fix = fc.record({
	paused: fc.array(part, { maxLength: 2 }),
	last: part,
	end: fc.constantFrom(
		'pushed',
		'gaveUp',
		'diverged',
		'stopped',
		'faultedPush',
		// a fault after the fix's own entry said it pushed
		'pushedThenFault',
		// a fault in the Session, which leaves no Conflict fix entry
		'faultedSession'
	)
});

// one pull request: its Conflict fixes, perhaps one more that paused and never went on, and what came after
const pull = fc.record({
	fixes: fc.array(fix, { maxLength: 4 }),
	left: fc.option(part),
	after: others
});

type Part = typeof part extends fc.Arbitrary<infer T> ? T : never;
type Pull = typeof pull extends fc.Arbitrary<infer T> ? T : never;

const fault = {
	kind: 'fault',
	why: 'boom',
	place: 'in Conflict fix 1',
	passing: false,
	where: { kind: 'conflictFix', round: 1 }
} satisfies Decision;

// the Logbook and the ledger those pull requests leave, one after the other, as the builds write them
function history(pulls: readonly Pull[]) {
	const entries: LogbookEntry[] = [];
	const lines: Spent[] = [];
	let minute = 0;
	let sessions = 0;
	const now = () => Date.UTC(2026, 0, 1, 0, minute);
	const note = (d: Decision, session?: string) => {
		minute += 1;
		entries.push({
			...d,
			feature: '1',
			at: new Date(now()).toISOString(),
			...(session === undefined ? {} : { session })
		});
	};
	const session = (step: Spent['step'], costs: readonly number[]) => {
		const id = `s${String((sessions += 1))}`;
		for (const usd of costs) {
			minute += 1;
			lines.push({
				feature: '1',
				branch: 'factory/1-x',
				ticket: null,
				at: now(),
				durationMs: 30_000,
				costUsd: usd / 100,
				built: false,
				step,
				session: id,
				outcome: 'done'
			});
		}
		return id;
	};
	const build = (url: string, by: 'go' | 'feedback', usd: number) => {
		note({ kind: 'buildStarted', by, branch: 'factory/1-x', base: 'main', workflow: null });
		const id = session(by === 'go' ? 'build' : 'feedback', [usd]);
		note({ kind: 'pullOpened', url, created: by === 'go' }, id);
	};
	const happen = (url: string, all: Pull['after']) => {
		for (const o of all) {
			if (o.is === 'baseMerge') note({ kind: 'baseMerge', end: 'merged', base: 'origin/main' });
			else if (o.is === 'faultBefore')
				note({ ...fault, place: 'in a Conflict fix', where: { kind: 'conflictFix', round: null } });
			else if (o.is === 'feedbackRound') build(url, 'feedback', o.usd);
			else if (o.is === 'rateLimit') {
				session('conflicts', [o.usd]);
				note({ kind: 'paused', why: 'the usage limit' });
			} else {
				const id = session('pullChecks', [o.usd]);
				const failing = [{ check: 'ci', job: 'test', step: 'test' }];
				note({ kind: 'pullFix', round: 1, rounds: 3, failing, end: 'pushed' }, id);
			}
		}
	};
	const ran = (p: Part, end: 'pushed' | 'gaveUp' | 'diverged' | 'stopped' | 'paused') => {
		const id = session('conflicts', p.runs);
		note({ kind: 'conflictFix', round: 1, rounds: 3, conflicting: p.conflicting, end }, id);
		return id;
	};
	for (const [n, p] of pulls.entries()) {
		const url = `https://example.test/pull/${String(n)}`;
		build(url, 'go', 100);
		for (const f of p.fixes) {
			for (const cut of f.paused) {
				happen(url, cut.before);
				ran(cut, 'paused');
			}
			happen(url, f.last.before);
			if (f.end === 'faultedSession') {
				const id = session('conflicts', f.last.runs);
				note(fault, id);
			} else if (f.end === 'faultedPush') {
				const id = session('conflicts', f.last.runs);
				const entry = { kind: 'conflictFix', round: 1, rounds: 3 } as const;
				note({ ...entry, conflicting: f.last.conflicting, end: 'faulted', why: 'push' }, id);
				note(fault, id);
			} else if (f.end === 'pushedThenFault') note(fault, ran(f.last, 'pushed'));
			else ran(f.last, f.end);
		}
		if (p.left !== null) {
			happen(url, p.left.before);
			ran(p.left, 'paused');
		}
		happen(url, p.after);
	}
	return { entries, lines };
}

// what the pull request's Conflict work must say, from what happened to it
function cameTo(p: Pull) {
	const fixes = [
		...p.fixes.map((f) => ({
			parts: [...f.paused, f.last],
			// the parts whose entry records the files its merge stopped on
			recorded: f.end === 'faultedSession' ? f.paused : [...f.paused, f.last],
			gaveUp: f.end === 'gaveUp'
		})),
		...(p.left === null ? [] : [{ parts: [p.left], recorded: [p.left], gaveUp: false }])
	];
	if (fixes.length === 0) return null;
	const befores = [...fixes.flatMap((f) => f.parts.flatMap((x) => x.before)), ...p.after];
	const usd =
		fixes.flatMap((f) => f.parts.flatMap((x) => x.runs)).reduce((a, b) => a + b, 0) +
		befores.reduce((a, o) => a + (o.is === 'rateLimit' ? o.usd : 0), 0);
	const perFile = new Map<string, number>();
	for (const f of fixes)
		for (const name of new Set(f.recorded.flatMap((x) => x.conflicting)))
			perFile.set(name, (perFile.get(name) ?? 0) + 1);
	return {
		fixes: fixes.length,
		cents: usd,
		gaveUp: fixes.filter((f) => f.gaveUp).length,
		files: perFile
	};
}

describe('conflictWork, for any history of a Feature’s pull requests', () => {
	it('counts each Conflict fix of the latest one once, those that gave up, all their dollars and their files', async () => {
		await holds(
			fc.property(fc.array(pull, { minLength: 1, maxLength: 3 }), (pulls) => {
				const work = conflictWork(latestPullBuilds(foldBuilds({ ...history(pulls), alive: null })));
				const latest = pulls.at(-1);
				if (latest === undefined) throw new Error('a Feature has a pull request here');
				expect(
					work === null
						? null
						: {
								fixes: work.fixes,
								cents: Math.round(work.costUsd * 100),
								gaveUp: work.gaveUp,
								files: new Map(work.files.map((f) => [f.file, f.fixes]))
							}
				).toEqual(cameTo(latest));
			}),
			2_000
		);
	});
});

describe('conflictedFiles, for any Conflict work', () => {
	const work = fc.record({
		files: fc.array(fc.record({ file, fixes: fc.integer({ min: 1, max: 9 }) }), { maxLength: 6 })
	});

	it('adds up each file’s fixes, most first, in the same order however the work is listed', async () => {
		await holds(
			fc.property(
				fc
					.array(work, { maxLength: 6 })
					.chain((works) =>
						fc.tuple(fc.constant(works), fc.shuffledSubarray(works, { minLength: works.length }))
					),
				([works, shuffled]) => {
					const got = conflictedFiles(works);
					expect(conflictedFiles(shuffled)).toEqual(got);
					const all = works.flatMap((w) => w.files);
					expect(new Set(got.map((f) => f.file))).toEqual(new Set(all.map((f) => f.file)));
					expect(got.length).toBe(new Set(all.map((f) => f.file)).size);
					expect(got.reduce((n, f) => n + f.fixes, 0)).toBe(all.reduce((n, f) => n + f.fixes, 0));
					expect(got.map((f) => f.fixes)).toEqual(got.map((f) => f.fixes).sort((a, b) => b - a));
				}
			)
		);
	});
});

describe('the Conflict work Measures lists, for any pull requests and their Conflict fixes', () => {
	const NOW = new Date('2026-11-26T12:00:00.000Z');
	const HOUR = 3_600_000;
	// half an hour off the hour, so none began on the edge of the period
	const began = (hoursAgo: number) => NOW.getTime() - hoursAgo * HOUR - HOUR / 2;
	const PERIOD = 30 * 24;
	const one = fc.record({
		hoursAgo: fc.integer({ min: 0, max: 3 * PERIOD }),
		usd: cents,
		conflicting: files
	});
	const drafts = fc.array(fc.array(one, { minLength: 1, maxLength: 4 }), { maxLength: 5 });

	it('has each with a fix in the period once, costliest first and whole, and the files of the period’s fixes', async () => {
		await holds(
			fc.property(drafts, (all) => {
				const builds = all.flatMap((fixes, n) =>
					[...fixes]
						.sort((a, b) => b.hoursAgo - a.hoursAgo)
						.map((f, i): Build => ({
							feature: String(n),
							title: null,
							kind: 'conflictFix',
							state: 'draftOpened',
							nth: i + 1,
							startedAt: new Date(began(f.hoursAgo)).toISOString(),
							durationMs: 0,
							costUsd: f.usd / 100,
							conflictUsd: f.usd / 100,
							conflictFix: { gaveUp: false, conflicting: f.conflicting },
							base: null,
							branch: null,
							lastStep: null,
							reason: null,
							pullUrl: `https://example.test/pull/${String(n)}`,
							lastActivityAt: null,
							sessionUsd: null,
							capUsd: null
						}))
				);
				const got = windowMeasures({
					entries: [],
					logbooks: new Map(),
					builds,
					pullStates: null,
					now: NOW,
					days: 30
				});
				const recent = (f: { hoursAgo: number }) => f.hoursAgo < PERIOD;
				const listed = got.conflictPulls.map((p) => ({
					feature: p.feature,
					fixes: p.work.fixes,
					cents: Math.round(p.work.costUsd * 100)
				}));
				expect(new Map(listed.map((p) => [p.feature, p]))).toEqual(
					new Map(
						all.flatMap((fixes, n) =>
							fixes.some(recent)
								? [
										[
											String(n),
											{
												feature: String(n),
												fixes: fixes.length,
												cents: fixes.reduce((a, f) => a + f.usd, 0)
											}
										] as const
									]
								: []
						)
					)
				);
				expect(listed.length).toBe(all.filter((fixes) => fixes.some(recent)).length);
				expect(listed.map((p) => p.cents)).toEqual(
					listed.map((p) => p.cents).sort((a, b) => b - a)
				);
				const perFile = new Map<string, number>();
				for (const f of all.flat().filter(recent))
					for (const name of f.conflicting) perFile.set(name, (perFile.get(name) ?? 0) + 1);
				expect(new Map(got.conflictFiles.map((f) => [f.file, f.fixes]))).toEqual(perFile);
			})
		);
	});
});
