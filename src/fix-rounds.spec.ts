// The fix rounds and Quick rounds on one piece of work, over the fake Coding agent and worktree and a scripted check, with no Feature build around them.
import { describe, expect, it } from 'vitest';
import { LIMITS, type Limits, type Setup } from './build.js';
import type { CheckResult } from './check.js';
import { askedOf, baseTree, deps, setup, worldOf } from './fakes/build-world.js';
import { fixUntilGreen, quickUntilGreen, type FixContext } from './fix-rounds.js';
import type { Note } from './logbook.js';
import type { FixWork } from './workflow.js';

const QUICK = 'npm run typecheck';

const GREEN: CheckResult = { ok: true, tail: '' };
// a red check that names no failing test, so it is neither re-run nor judged on the base
const lint = (n: number): CheckResult => ({ ok: false, tail: `lint: ${String(n)} problems` });
// a test in a file the Feature did not change
const OUTSIDE = 'src/date.spec.ts > date > formats';
const redOn = (test: string): CheckResult => ({
	ok: false,
	tail: ` FAIL  ${test}`,
	failing: [test]
});

// The build of Ticket #2, whose Session is `build-1`, with $10 to spend and nothing spent yet.
const WORK: FixWork = {
	ticket: '2',
	name: '#2',
	sessionId: 'build-1',
	cap: 10,
	spent: 0,
	of: { kind: 'build' }
};

// A piece of work on a branch that changed src/escape.ts. `checks` are what the check gives on it, in order, and `base` what it gives on the base commit; a check the script does not hold throws.
async function fixing(o: {
	checks: readonly CheckResult[];
	base?: CheckResult;
	limits?: Partial<Limits>;
	setup?: Partial<Setup>;
}) {
	// every worktree is in memory, so nothing is made under this folder
	const world = worldOf({ git: false, root: '/spec/app', env: {}, dir: '/spec' });
	const tree = await world.trees.open(
		world.root,
		world.worktrees,
		'nightjar/1-one-escape',
		'main',
		world.env
	);
	world.trees.write(tree.at.folder, 'src/escape.ts');
	const script = [...o.checks];
	// where each check ran, the rounds shown, the ledger lines and the Logbook's entries, each in order
	const ran: ('work' | 'base')[] = [];
	const shown: string[] = [];
	const ledger: string[] = [];
	const notes: Parameters<Note>[0][] = [];
	const ctx: FixContext = {
		deps: {
			...deps(world),
			runCheck: (_command, cwd) => {
				const on = cwd === baseTree(world) ? 'base' : 'work';
				ran.push(on);
				const got = on === 'base' ? o.base : script.shift();
				return got === undefined
					? Promise.reject(new Error(`no check scripted on the ${on}`))
					: Promise.resolve(got);
			}
		},
		setup: setup(world, {
			limits: { ...LIMITS, fixRounds: 3, quickRounds: 2, ...o.limits },
			...o.setup
		}),
		tree,
		building: (_ticket, _session, r) =>
			shown.push(`fix round ${String(r.round)} of ${String(r.rounds)}`),
		quicking: (_ticket, _session, r) =>
			shown.push(`Quick round ${String(r.round)} of ${String(r.rounds)}`),
		rerunning: () => shown.push('check again'),
		log: (entry, work) => ledger.push(`${work}: ${entry.outcome}`),
		note: (entry) => notes.push(entry)
	};
	return { world, ctx, ran, shown, ledger, notes };
}

describe('fixUntilGreen', () => {
	it('ends at once on a green check, with no round', async () => {
		const { world, ctx, ran } = await fixing({ checks: [GREEN] });
		expect(await fixUntilGreen(ctx, WORK)).toEqual({
			check: { ok: true, tail: '' },
			spent: 0,
			summaries: [],
			assumptions: [],
			rounds: 0,
			quickRounds: 0
		});
		expect(ran).toEqual(['work']);
		expect(askedOf(world, 'fix')).toEqual([]);
	});

	it('ends after one fix round when a red check is green after it', async () => {
		const { world, ctx, shown, ledger } = await fixing({ checks: [lint(1), GREEN] });
		expect(await fixUntilGreen(ctx, WORK)).toEqual({
			check: { ok: true, tail: '' },
			spent: 1,
			summaries: ['fixed'],
			assumptions: [],
			rounds: 1,
			quickRounds: 0
		});
		expect(askedOf(world, 'fix').map((f) => [f.round, f.resume, f.tail])).toEqual([
			[1, 'build-1', 'lint: 1 problems']
		]);
		expect(shown).toEqual(['fix round 1 of 3']);
		expect(ledger).toEqual(['fix: round 1']);
	});

	it('stops at limits.fixRounds with the check still red, and names the stop', async () => {
		const { world, ctx, notes } = await fixing({
			checks: [lint(3), lint(2), lint(1)],
			limits: { fixRounds: 2 }
		});
		expect(await fixUntilGreen(ctx, WORK)).toEqual({
			check: { ok: false, tail: 'lint: 1 problems' },
			spent: 2,
			summaries: ['fixed', 'fixed'],
			assumptions: [],
			rounds: 2,
			quickRounds: 0,
			stop: { cause: 'round count', rounds: 2, limit: 2, spent: 2, cap: 10 }
		});
		expect(askedOf(world, 'fix').map((f) => f.round)).toEqual([1, 2]);
		expect(notes.at(-1)).toEqual({
			kind: 'fixStopped',
			cause: 'round count',
			rounds: 2,
			limit: 2,
			spent: 2,
			cap: 10,
			ticket: '2',
			session: 'build-1'
		});
	});

	it('ends when what is left of the cap cannot pay for another round', async () => {
		const { world, ctx } = await fixing({ checks: [lint(2), lint(1)] });
		world.fixAgent = (req) => ({
			kind: 'fixed',
			summary: 'fixed',
			sessionId: req.resume,
			costUsd: 2.5
		});
		expect(await fixUntilGreen(ctx, { ...WORK, cap: 3 })).toEqual({
			check: { ok: false, tail: 'lint: 1 problems' },
			spent: 2.5,
			summaries: ['fixed'],
			assumptions: [],
			rounds: 1,
			quickRounds: 0,
			stop: { cause: 'money cap', rounds: 1, limit: 3, spent: 2.5, cap: 3 }
		});
		expect(askedOf(world, 'fix').map((f) => f.budgetUsd)).toEqual([3]);
	});

	it("passes a check red only on the base's failing tests, and records one baseRun entry", async () => {
		const { world, ctx, ran, notes } = await fixing({
			checks: [redOn(OUTSIDE), redOn(OUTSIDE)],
			base: redOn(OUTSIDE)
		});
		expect(await fixUntilGreen(ctx, WORK)).toEqual({
			check: { ok: true, tail: '' },
			spent: 0,
			summaries: [],
			rounds: 0,
			base: { commit: 'origin/main@0', tests: ['src/date.spec.ts > date > formats'] }
		});
		expect(ran).toEqual(['work', 'work', 'base']);
		expect(askedOf(world, 'fix')).toEqual([]);
		expect(notes).toEqual([
			{
				kind: 'baseRun',
				base: 'origin/main@0',
				outcome: 'red',
				tests: ['src/date.spec.ts > date > formats'],
				verdicts: [{ test: 'src/date.spec.ts > date > formats', on: 'base' }],
				shared: false,
				ticket: '2',
				session: 'build-1'
			}
		]);
	});

	it('spends no round on a flake: red outside the change, then green on the same commit', async () => {
		const { world, ctx, ran, shown, notes } = await fixing({ checks: [redOn(OUTSIDE), GREEN] });
		expect(await fixUntilGreen(ctx, WORK)).toEqual({
			check: { ok: true, tail: '' },
			spent: 0,
			summaries: [],
			assumptions: [],
			rounds: 0,
			quickRounds: 0,
			flaky: ['src/date.spec.ts > date > formats']
		});
		expect(ran).toEqual(['work', 'work']);
		expect(shown).toEqual(['check again']);
		expect(askedOf(world, 'fix')).toEqual([]);
		expect(notes).toEqual([
			{
				kind: 'flaky',
				tests: ['src/date.spec.ts > date > formats'],
				ticket: '2',
				session: 'build-1'
			}
		]);
	});

	it('starts a Quick round on a red quick check, which is not a fix round', async () => {
		const { world, ctx, ran, shown, ledger, notes } = await fixing({
			checks: [GREEN],
			setup: { quickCheck: QUICK }
		});
		world.quickOk = [false];
		expect(await fixUntilGreen(ctx, WORK)).toEqual({
			check: { ok: true, tail: '' },
			spent: 1,
			summaries: ['fixed'],
			assumptions: [],
			rounds: 0,
			quickRounds: 1
		});
		// the check ran once, after the quick command turned green
		expect(ran).toEqual(['work']);
		expect(askedOf(world, 'fix').map((f) => [f.quick, f.round])).toEqual([[QUICK, 1]]);
		expect(shown).toEqual(['Quick round 1 of 2']);
		expect(ledger).toEqual(['quick: quick round 1']);
		expect(notes).toEqual([
			{
				kind: 'quickRed',
				command: 'npm run typecheck',
				report: 'src/a.ts(1,1): error TS2322 (quick run 1)',
				round: 1,
				rounds: 2,
				ticket: '2',
				session: 'build-1'
			}
		]);
	});
});

describe('quickUntilGreen', () => {
	it('counts its rounds on from those the piece of work has had, and runs no check', async () => {
		const { world, ctx, ran } = await fixing({ checks: [], setup: { quickCheck: QUICK } });
		world.quickOk = [false, false];
		expect(await quickUntilGreen(ctx, WORK, 1)).toEqual({
			spent: 1,
			summaries: ['fixed'],
			assumptions: [],
			rounds: 2,
			// still red with no Quick round left, which the check's fix rounds are told
			red: { ok: false, tail: 'src/a.ts(1,1): error TS2322 (quick run 2)' }
		});
		expect(askedOf(world, 'fix').map((f) => f.round)).toEqual([2]);
		expect(ran).toEqual([]);
	});
});
