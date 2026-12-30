// The fix rounds and Quick rounds on one piece of work, over the fake Coding agent and worktree and a scripted check, with no Feature build around them.
import { describe, expect, it } from 'vitest';
import type { BaseRun } from './base-run.js';
import { branchCheck } from './branch-check.js';
import { LIMITS, type Deps, type Limits, type Setup } from './build.js';
import { QUICK_OUTPUT, type CheckResult } from './check.js';
import { askedOf, baseTree, deps, setup, worldOf, type World } from './fakes/build-world.js';
import { SetupFailure } from './fault.js';
import { fixUntilGreen, quickUntilGreen, type FixContext } from './fix-rounds.js';
import { noteFor, type LogbookEntry, type Note } from './logbook.js';
import { turns } from './turns.js';
import type { FixWork } from './workflow.js';

const QUICK = 'npm run typecheck';

const GREEN: CheckResult = { ok: true, tail: '' };
// a red check that names no failing test, so it is neither re-run nor judged on the base
const lint = (n: number): CheckResult => ({ ok: false, tail: `lint: ${String(n)} problems` });
// a test in a file the Feature did not change
const OUTSIDE = 'src/date.spec.ts > date > formats';
const redOn = (...tests: string[]): CheckResult => ({
	ok: false,
	tail: tests.map((test) => ` FAIL  ${test}`).join('\n'),
	fingerprint: tests.join('\n'),
	failing: tests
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

const CHECK_TOOK = 420_000;
const BASE_TOOK = 300_000;
// the Logbook entry of one check of that work
const checked = (run: 'work' | 'afterSetup' | 'flakeRerun', end: 'green' | 'red') => ({
	kind: 'check',
	run,
	end,
	durationMs: CHECK_TOOK,
	waitedMs: 0,
	ticket: '2',
	session: 'build-1'
});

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
	const note: Note = (entry) => notes.push(entry);
	// each check of the work takes 7 minutes on this clock, and the base's 5
	let clock = new Date(2026, 9, 30, 9).getTime();
	const d: Deps = {
		...deps(world),
		now: () => new Date(clock),
		runCheck: (_command, cwd) => {
			const on = cwd === baseTree(world) ? 'base' : 'work';
			ran.push(on);
			clock += on === 'base' ? BASE_TOOK : CHECK_TOOK;
			const got = on === 'base' ? o.base : script.shift();
			return got === undefined
				? Promise.reject(new Error(`no check scripted on the ${on}`))
				: Promise.resolve(got);
		}
	};
	const s = setup(world, {
		limits: { ...LIMITS, fixRounds: 3, quickRounds: 2, ...o.limits },
		...o.setup
	});
	const ctx: FixContext = {
		deps: d,
		setup: s,
		tree,
		setupAgain: { used: false },
		building: (_ticket, _session, r) =>
			shown.push(`fix round ${String(r.round)} of ${String(r.rounds)}`),
		quicking: (_ticket, _session, r) =>
			shown.push(`Quick round ${String(r.round)} of ${String(r.rounds)}`),
		rerunning: () => shown.push('check again'),
		log: (entry, work) => ledger.push(`${work}: ${entry.outcome}`),
		note,
		checks: branchCheck(d, s, tree, note)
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

	it('ends with the check red when the Session cannot be resumed, and says so', async () => {
		const { world, ctx, notes } = await fixing({ checks: [lint(1)] });
		world.fixAgent = (req) => ({
			kind: 'failed',
			why: 'No conversation found',
			failure: 'lasting',
			notResumed: true,
			sessionId: req.resume,
			costUsd: 0
		});
		expect(await fixUntilGreen(ctx, WORK)).toMatchObject({
			check: { ok: false, tail: 'lint: 1 problems' },
			spent: 0,
			rounds: 1,
			notResumed: true
		});
		// no limit ended the rounds
		expect(notes.map((n) => n.kind)).not.toContain('fixStopped');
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
			checked('work', 'red'),
			checked('flakeRerun', 'red'),
			{
				kind: 'baseRun',
				base: 'origin/main@0',
				outcome: 'red',
				tests: ['src/date.spec.ts > date > formats'],
				verdicts: [{ test: 'src/date.spec.ts > date > formats', on: 'base' }],
				shared: false,
				durationMs: BASE_TOOK,
				ticket: '2',
				session: 'build-1'
			}
		]);
	});

	it('leaves the time a Base run waited for its Turn out of its length', async () => {
		const { ctx, notes } = await fixing({
			checks: [redOn(OUTSIDE), redOn(OUTSIDE)],
			base: redOn(OUTSIDE)
		});
		let waited = 0;
		const { deps: d } = ctx;
		// each Turn in the base worktree comes an hour after it was asked for
		const late: Deps = {
			...d,
			now: () => new Date(d.now().getTime() + waited),
			turns: {
				run: (ask, command) => {
					if (ask.kind === 'baseWorktree') waited += 3_600_000;
					return d.turns.run(ask, command);
				}
			}
		};
		await fixUntilGreen({ ...ctx, deps: late }, WORK);
		expect(waited).toBe(3_600_000);
		expect(notes.at(-1)).toMatchObject({ kind: 'baseRun', durationMs: BASE_TOOK });
	});

	it('starts nothing more once a person stops the run while the Base run waits for its Turn, and writes no entry for it', async () => {
		const stop = new AbortController();
		const { world, ctx, ran, notes } = await fixing({
			checks: [redOn(OUTSIDE), redOn(OUTSIDE)],
			setup: { signal: stop.signal }
		});
		const { deps: d } = ctx;
		const one = turns(1);
		void one.run({ kind: 'other' }, () => new Promise(() => undefined));
		const d2: Deps = {
			...d,
			turns: {
				run: (ask, command) => {
					if (ask.kind !== 'baseWorktree') return d.turns.run(ask, command);
					const got = one.run(ask, command);
					stop.abort();
					return got;
				}
			}
		};
		expect(await fixUntilGreen({ ...ctx, deps: d2 }, WORK)).toMatchObject({
			halt: { kind: 'aborted' }
		});
		expect(ran).toEqual(['work', 'work']);
		expect(askedOf(world, 'fix')).toEqual([]);
		expect(notes.map((n) => n.kind)).toEqual(['check', 'check']);
	});

	it('gives the entry of a Base run another build started no length', async () => {
		const { ctx, notes } = await fixing({ checks: [redOn(OUTSIDE), redOn(OUTSIDE)] });
		const run: BaseRun = { base: 'origin/main@0', outcome: 'red', tests: [OUTSIDE] };
		const baseRuns = { ...ctx.deps.baseRuns, of: () => Promise.resolve({ run, shared: true }) };
		await fixUntilGreen({ ...ctx, deps: { ...ctx.deps, baseRuns } }, WORK);
		expect(notes.at(-1)).toMatchObject({ kind: 'baseRun', shared: true });
		expect(notes.at(-1)).not.toHaveProperty('durationMs');
	});

	it('logs the check run again after setup as the repeat it is, before the entry of that setup', async () => {
		const { ctx, notes } = await fixing({
			checks: [lint(1), GREEN],
			setup: { setupCommand: 'npm ci' }
		});
		await fixUntilGreen(ctx, WORK);
		expect(notes).toEqual([
			checked('work', 'red'),
			checked('afterSetup', 'green'),
			{
				kind: 'setup',
				command: 'npm ci',
				ok: true,
				again: 'check',
				checkAfter: 'green',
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
			checked('work', 'red'),
			checked('flakeRerun', 'green'),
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
			},
			checked('work', 'green')
		]);
	});
});

describe('what a Base failure excuses', () => {
	// a test in the file the Feature changed, and one whose name gives no file
	const INSIDE = 'src/escape.ts > escape > escapes';
	const NAMELESS = 'escapes > somehow';

	// the same work, with the base's failing `tests` on record from another build
	async function onRecord(tests: string[], o: Parameters<typeof fixing>[0]) {
		const got = await fixing(o);
		const base = await got.ctx.tree.baseCommit();
		await got.world.baseRuns.of(base, () => Promise.resolve({ base, outcome: 'red', tests }));
		return got;
	}

	it('excuses no test whose name differs from the base’s only in a time it names', async () => {
		const { ctx } = await fixing({
			checks: Array.from({ length: 3 }, () => redOn('src/date.spec.ts > waits 10s')),
			base: redOn('src/date.spec.ts > waits 5s')
		});
		const end = await fixUntilGreen(ctx, WORK);
		expect(end).toMatchObject({ check: { ok: false }, rounds: 1 });
		expect(end).not.toHaveProperty('base');
	});

	it.each([
		['in a file the Feature changed', INSIDE],
		['whose name gives no file', NAMELESS]
	])(
		'gives a test %s fix rounds though the base is known to fail it, and says so at the end',
		async (_where, test) => {
			const { world, ctx, ran, shown } = await onRecord([test], {
				checks: [redOn(test), redOn(test)]
			});
			const end = await fixUntilGreen(ctx, WORK);
			expect(end).toMatchObject({
				check: { ok: false },
				rounds: 1,
				stop: { cause: 'same failure' },
				ownOnBase: { commit: 'origin/main@0', tests: [test] }
			});
			expect(end).not.toHaveProperty('base');
			// no Flake re-run and no Base run
			expect(ran).toEqual(['work', 'work']);
			expect(shown).toEqual(['fix round 1 of 3']);
			expect(askedOf(world, 'fix')[0]?.onBase).toEqual({ red: [], ownRed: [test] });
		}
	);

	it('gives the same test the same rounds with no Base run on record, and starts none for it', async () => {
		const { world, ctx, ran, shown } = await fixing({
			checks: [redOn(INSIDE), redOn(INSIDE)],
			base: redOn(INSIDE)
		});
		const end = await fixUntilGreen(ctx, WORK);
		expect(end).toMatchObject({ check: { ok: false }, rounds: 1, stop: { cause: 'same failure' } });
		expect(end).not.toHaveProperty('ownOnBase');
		expect(ran).toEqual(['work', 'work']);
		expect(shown).toEqual(['fix round 1 of 3']);
		expect(askedOf(world, 'fix')[0]).not.toHaveProperty('onBase');
	});

	it('tells the Session which tests red on the base are its to fix, and which to leave alone', async () => {
		const { world, ctx, notes } = await onRecord([INSIDE, OUTSIDE], {
			checks: [redOn(INSIDE, OUTSIDE), redOn(OUTSIDE)]
		});
		expect(await fixUntilGreen(ctx, WORK)).toMatchObject({
			check: { ok: true },
			rounds: 1,
			// only the test outside the change was excused
			base: { tests: [OUTSIDE] }
		});
		expect(askedOf(world, 'fix').map((f) => f.onBase)).toEqual([
			{ red: [OUTSIDE], ownRed: [INSIDE] }
		]);
		expect(notes.find((n) => n.kind === 'baseRun')).toMatchObject({
			verdicts: [
				{ test: INSIDE, on: 'feature' },
				{ test: OUTSIDE, on: 'base' }
			]
		});
	});

	it('ends alike after a fix round that leaves only a Base failure, on record or not', async () => {
		// the round mends the Feature's own test, and the base's stays red
		const { ctx, ran } = await fixing({
			checks: [redOn(INSIDE, OUTSIDE), redOn(OUTSIDE)],
			base: redOn(OUTSIDE)
		});
		expect(await fixUntilGreen(ctx, WORK)).toMatchObject({
			check: { ok: true },
			rounds: 1,
			base: { tests: [OUTSIDE] }
		});
		expect(ran).toEqual(['work', 'work', 'base']);
	});

	it('tells the next round that a test outside the change which a round broke is its to fix, as the base passes it', async () => {
		// round 1 mends the Feature's own test and breaks one elsewhere, so the first check had no re-run and no Base run
		const { world, ctx, ran } = await fixing({
			checks: [redOn(INSIDE), redOn(OUTSIDE), GREEN],
			base: GREEN
		});
		expect(await fixUntilGreen(ctx, WORK)).toMatchObject({ check: { ok: true }, rounds: 2 });
		expect(ran).toEqual(['work', 'work', 'base', 'work']);
		expect(askedOf(world, 'fix').map((f) => [f.outside, f.onBase])).toEqual([
			[undefined, undefined],
			[[OUTSIDE], { red: [] }]
		]);
	});

	it.each<[string, CheckResult]>([
		['the base passes them', GREEN],
		['the Base run gives no answer', { ok: false, tail: 'not found', broken: true }]
	])(
		'names to a round only the tests outside the change that still fail, when %s',
		async (_when, base) => {
			const mended = 'src/other.spec.ts > other > works';
			const { world, ctx } = await fixing({
				checks: [redOn(OUTSIDE, mended), redOn(OUTSIDE, mended), redOn(OUTSIDE), GREEN],
				base
			});
			await fixUntilGreen(ctx, WORK);
			expect(askedOf(world, 'fix').map((f) => f.outside)).toEqual([[OUTSIDE, mended], [OUTSIDE]]);
		}
	);

	it('excuses a Base failure no longer once a fix round changes its file', async () => {
		const { world, ctx } = await onRecord([OUTSIDE], {
			checks: [redOn(INSIDE, OUTSIDE), redOn(OUTSIDE), GREEN]
		});
		world.fixAgent = (req) => {
			if (req.round === 1) world.trees.write(req.at.folder, 'src/date.spec.ts');
			return { kind: 'fixed', summary: 'fixed', sessionId: req.resume, costUsd: 1 };
		};
		const end = await fixUntilGreen(ctx, WORK);
		expect(end).toMatchObject({ check: { ok: true }, rounds: 2 });
		expect(end).not.toHaveProperty('base');
		expect(askedOf(world, 'fix').map((f) => f.onBase)).toEqual([
			{ red: [OUTSIDE] },
			{ red: [], ownRed: [OUTSIDE] }
		]);
	});

	it('counts such a test as the Feature’s own from one round to the next, the Base failures aside', async () => {
		// round 1 mends one of two own tests, so round 2 runs; it leaves the other, and only a Base failure comes and goes
		const second = 'src/escape.ts > escape > quotes';
		const { world, ctx } = await onRecord([INSIDE, second, OUTSIDE], {
			checks: [redOn(INSIDE, second), redOn(second), redOn(second, OUTSIDE)]
		});
		expect(await fixUntilGreen(ctx, WORK)).toMatchObject({
			rounds: 2,
			stop: { cause: 'same failure' },
			ownOnBase: { tests: [second] }
		});
		expect(askedOf(world, 'fix')).toHaveLength(2);
	});

	it('excuses a Base failure in a file only the base changed, in a merge of the base that is not committed yet', async () => {
		const { world, ctx, ran } = await fixing({ checks: [redOn(OUTSIDE)] });
		await ctx.tree.commitTicket('2', 'Share it', 'Done.', 'build-1');
		world.trees.moveBase('main', 'src/date.spec.ts', 'from the base\n');
		const tree = await world.trees.open(
			world.root,
			world.worktrees,
			ctx.tree.at.branch,
			'main',
			world.env
		);
		await tree.mergeBase();
		const base = await tree.baseCommit();
		await world.baseRuns.of(base, () =>
			Promise.resolve({ base, outcome: 'red', tests: [OUTSIDE] })
		);
		const checks = branchCheck(ctx.deps, ctx.setup, tree, ctx.note);
		const work: FixWork = { ...WORK, ticket: null, of: { kind: 'conflicts' } };
		expect(await fixUntilGreen({ ...ctx, tree, checks }, work)).toMatchObject({
			check: { ok: true },
			rounds: 0,
			// the base commit being merged in, which holds the file
			base: { commit: 'origin/main@1', tests: [OUTSIDE] }
		});
		expect(ran).toEqual(['work']);
		expect(askedOf(world, 'fix')).toEqual([]);
	});

	it('runs the Flake re-run without waiting for a Base run in flight', async () => {
		const { world, ctx, ran } = await fixing({ checks: [redOn(OUTSIDE), GREEN] });
		// another build's Base run, which never answers here
		void world.baseRuns.of(
			await ctx.tree.baseCommit(),
			() => new Promise<BaseRun>(() => undefined)
		);
		expect(await fixUntilGreen(ctx, WORK)).toMatchObject({ flaky: [OUTSIDE], rounds: 0 });
		expect(ran).toEqual(['work', 'work']);
	});
});

describe('setup again on a red check', () => {
	const WITH_SETUP = { setupCommand: 'npm ci' };
	// a test in the file the Feature changed
	const INSIDE = 'src/escape.ts > escape > escapes';
	const setupsOf = (world: World) => world.setups.map((s) => s.command);

	it('does not run setup for a check that names a failing test: the Flake re-run follows', async () => {
		const { world, ctx, ran, shown } = await fixing({
			checks: [redOn(OUTSIDE), GREEN],
			setup: WITH_SETUP
		});
		expect(await fixUntilGreen(ctx, WORK)).toMatchObject({ rounds: 0, flaky: [OUTSIDE] });
		expect(setupsOf(world)).toEqual([]);
		expect(ran).toEqual(['work', 'work']);
		expect(shown).toEqual(['check again']);
	});

	it('does not run setup for a check that names a test the base is known to fail', async () => {
		const { world, ctx, ran } = await fixing({ checks: [redOn(OUTSIDE)], setup: WITH_SETUP });
		const run: BaseRun = { base: 'origin/main@0', outcome: 'red', tests: [OUTSIDE] };
		const baseRuns = { ...ctx.deps.baseRuns, recorded: () => run };
		expect(await fixUntilGreen({ ...ctx, deps: { ...ctx.deps, baseRuns } }, WORK)).toMatchObject({
			check: { ok: true },
			base: { tests: [OUTSIDE] }
		});
		expect(setupsOf(world)).toEqual([]);
		expect(ran).toEqual(['work']);
	});

	it('does not run setup for a check that names a test in the change, and starts the fix rounds', async () => {
		const { world, ctx, shown } = await fixing({
			checks: [redOn(INSIDE), GREEN],
			setup: WITH_SETUP
		});
		expect(await fixUntilGreen(ctx, WORK)).toMatchObject({ rounds: 1 });
		expect(setupsOf(world)).toEqual([]);
		expect(shown).toEqual(['fix round 1 of 3']);
	});

	it('runs setup and the check again before any fix round when a red check names no failing test', async () => {
		const { world, ctx, ran, shown } = await fixing({
			checks: [lint(2), lint(1), GREEN],
			setup: WITH_SETUP
		});
		expect(await fixUntilGreen(ctx, WORK)).toMatchObject({ check: { ok: true }, rounds: 1 });
		expect(setupsOf(world)).toEqual(['npm ci']);
		expect(ran).toEqual(['work', 'work', 'work']);
		expect(shown).toEqual(['check again', 'fix round 1 of 3']);
		expect(askedOf(world, 'fix').map((f) => f.tail)).toEqual(['lint: 1 problems']);
	});

	it('repeats once in a build, which a check that names its tests does not use up', async () => {
		const { world, ctx } = await fixing({
			checks: [redOn(OUTSIDE), GREEN, lint(1), GREEN, lint(1), GREEN],
			setup: WITH_SETUP
		});
		// each piece of work after the first changes a file, so its check runs
		const { folder } = ctx.tree.at;
		await fixUntilGreen(ctx, WORK);
		expect(setupsOf(world)).toEqual([]);
		world.trees.write(folder, 'src/second.ts');
		expect(await fixUntilGreen(ctx, WORK)).toMatchObject({ rounds: 0 });
		expect(setupsOf(world)).toEqual(['npm ci']);
		world.trees.write(folder, 'src/third.ts');
		expect(await fixUntilGreen(ctx, WORK)).toMatchObject({ rounds: 1 });
		expect(setupsOf(world)).toEqual(['npm ci']);
	});

	it('does not run setup for a check that could not run', async () => {
		const { world, ctx, ran } = await fixing({
			checks: [{ ok: false, tail: 'sh: tsc: command not found', broken: true }],
			setup: WITH_SETUP
		});
		expect(await fixUntilGreen(ctx, WORK)).toMatchObject({ check: { broken: true }, rounds: 0 });
		expect(setupsOf(world)).toEqual([]);
		expect(ran).toEqual(['work']);
	});

	it('goes straight to the fix rounds in a repo with no setup command', async () => {
		const { world, ctx, shown } = await fixing({ checks: [lint(1), GREEN] });
		expect(await fixUntilGreen(ctx, WORK)).toMatchObject({ rounds: 1 });
		expect(setupsOf(world)).toEqual([]);
		expect(shown).toEqual(['fix round 1 of 3']);
	});

	it('says nothing of the check after setup when a person stops the run while it waits for a Turn', async () => {
		const stop = new AbortController();
		const { world, ctx, ran, notes } = await fixing({
			checks: [lint(1)],
			setup: { ...WITH_SETUP, signal: stop.signal }
		});
		// the check after setup waits, and the stop comes then
		const waits = turns(1);
		void waits.run({ kind: 'other' }, () => new Promise(() => undefined));
		let asked = 0;
		const d: Deps = {
			...ctx.deps,
			turns: {
				run: (ask, command) => {
					asked += 1;
					if (asked === 1) return command();
					const got = waits.run(ask, command);
					stop.abort();
					return got;
				}
			}
		};
		const checks = branchCheck(d, ctx.setup, ctx.tree, ctx.note);
		expect(await fixUntilGreen({ ...ctx, deps: d, checks }, WORK)).toMatchObject({
			halt: { kind: 'aborted' }
		});
		expect(ran).toEqual(['work']);
		expect(setupsOf(world)).toEqual(['npm ci']);
		expect(notes.at(-1)).toMatchObject({ kind: 'setup', ok: true, again: 'check' });
		expect(notes.at(-1)).not.toHaveProperty('checkAfter');
	});

	it('ends as a Machine problem when setup fails on the repeat, with no fix round', async () => {
		const { world, ctx, ran, notes } = await fixing({ checks: [lint(1)], setup: WITH_SETUP });
		world.setupOk = false;
		await expect(fixUntilGreen(ctx, WORK)).rejects.toThrow(SetupFailure);
		expect(ran).toEqual(['work']);
		expect(askedOf(world, 'fix')).toEqual([]);
		expect(notes.at(-1)).toMatchObject({ kind: 'setup', ok: false, again: 'check' });
	});
});

describe('work that leaves files already green', () => {
	const REVIEW: FixWork = {
		...WORK,
		ticket: null,
		name: '#1 Review round 1',
		sessionId: 'review-1',
		of: { kind: 'reviewRound' }
	};
	const FEEDBACK: FixWork = {
		...WORK,
		ticket: null,
		name: '#1 Feedback round',
		sessionId: 'feedback-1',
		of: { kind: 'feedback' }
	};

	it.each([
		['a Review round', REVIEW],
		['a Feedback round', FEEDBACK]
	])('ends %s as after a green check, with neither command run', async (_what, work) => {
		const { world, ctx, ran, notes } = await fixing({
			checks: [GREEN],
			setup: { quickCheck: QUICK }
		});
		await fixUntilGreen(ctx, REVIEW);
		await ctx.tree.commitReview(1, 'Fixed.', 'review-1');
		expect(await fixUntilGreen(ctx, work)).toEqual({
			check: { ok: true, tail: '' },
			spent: 0,
			summaries: [],
			assumptions: [],
			rounds: 0,
			quickRounds: 0
		});
		expect(world.quicks).toHaveLength(1);
		expect(ran).toEqual(['work']);
		expect(notes.at(-1)).toEqual({
			kind: 'check',
			run: 'work',
			end: 'green',
			skipped: 'no file changed since it last passed',
			session: work.sessionId
		});
	});

	it('runs both commands for the whole Feature after a Ticket’s green check', async () => {
		const { world, ctx, ran } = await fixing({
			checks: [GREEN, GREEN],
			setup: { quickCheck: QUICK }
		});
		await fixUntilGreen(ctx, WORK);
		await fixUntilGreen(ctx, REVIEW);
		expect(world.quicks).toHaveLength(2);
		expect(ran).toEqual(['work', 'work']);
	});

	it('counts a check that passed on its Flake re-run as green, and never skips the re-run', async () => {
		const { ctx, ran } = await fixing({ checks: [redOn(OUTSIDE), GREEN] });
		expect(await fixUntilGreen(ctx, WORK)).toMatchObject({ flaky: [OUTSIDE] });
		expect(ran).toEqual(['work', 'work']);
		const again = await fixUntilGreen(ctx, WORK);
		expect(again).toMatchObject({ check: { ok: true }, rounds: 0 });
		// the first work named the flaky test already
		expect(again).not.toHaveProperty('flaky');
		expect(ran).toEqual(['work', 'work']);
	});

	it('runs the next check after a pass on Base failures alone', async () => {
		const { ctx, ran } = await fixing({
			checks: [redOn(OUTSIDE), redOn(OUTSIDE), redOn(OUTSIDE)],
			base: redOn(OUTSIDE)
		});
		expect(await fixUntilGreen(ctx, WORK)).toMatchObject({ check: { ok: true }, base: {} });
		expect(ran).toEqual(['work', 'work', 'base']);
		expect(await fixUntilGreen(ctx, WORK)).toMatchObject({ check: { ok: true }, base: {} });
		// red once more, on a test the base is now known to fail
		expect(ran).toEqual(['work', 'work', 'base', 'work']);
	});

	it('never skips the repeat after setup, whose own green counts for the work after it', async () => {
		const { world, ctx, ran } = await fixing({
			checks: [lint(1), GREEN],
			setup: { setupCommand: 'npm ci' }
		});
		await fixUntilGreen(ctx, WORK);
		expect(world.setups).toHaveLength(1);
		expect(ran).toEqual(['work', 'work']);
		await fixUntilGreen(ctx, WORK);
		expect(ran).toEqual(['work', 'work']);
	});

	it('runs the check after a fix round that changed no file, as the last one was red', async () => {
		const { ctx, ran } = await fixing({ checks: [GREEN, lint(2), GREEN] });
		await fixUntilGreen(ctx, WORK);
		ctx.checks.setupRan();
		expect(await fixUntilGreen(ctx, WORK)).toMatchObject({ rounds: 1 });
		expect(ran).toEqual(['work', 'work', 'work']);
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

// The tests below were the build spec's. Each runs the loop on what the build of Ticket #2 leaves it: the file its Session wrote, $3 of the Ticket's $15 spent, and the Logbook of Feature #1.
const makeWorld = (): World => worldOf({ git: false, root: '/spec/app', env: {}, dir: '/spec' });

async function afterBuild(world: World, s: Setup = setup(world), d: Deps = deps(world)) {
	const tree = await world.trees.open(
		world.root,
		world.worktrees,
		'nightjar/1-one-escape',
		'main',
		world.env
	);
	world.trees.write(tree.at.folder, 'ticket-2.txt');
	const quiet = () => undefined;
	const note = noteFor(world.logbook, '1', d.now);
	return fixUntilGreen(
		{
			deps: d,
			setup: s,
			tree,
			building: quiet,
			quicking: quiet,
			rerunning: quiet,
			log: quiet,
			note,
			checks: branchCheck(d, s, tree, note)
		},
		{ ...WORK, sessionId: 'session-1', cap: 15, spent: 3 }
	);
}

const quickSetup = (world: World) => setup(world, { quickCheck: QUICK });
// the quick commands and checks that ran, in order
const ran = (world: World): { order: string[]; deps: Deps } => {
	const order: string[] = [];
	const inner = deps(world);
	return {
		order,
		deps: {
			...inner,
			runQuick: (command, cwd, env) => {
				order.push('quick');
				return inner.runQuick(command, cwd, env);
			},
			runCheck: (command, cwd, env) => {
				order.push('check');
				return inner.runCheck(command, cwd, env);
			}
		}
	};
};
const quickRounds = (world: World) => askedOf(world, 'fix').filter((f) => f.quick !== undefined);
const fixRounds = (world: World) => askedOf(world, 'fix').filter((f) => f.quick === undefined);
// the Logbook's entries of the limit that ended the fix rounds
const stops = (world: World) => world.logbook.all().filter((e) => e.kind === 'fixStopped');
const flakes = (world: World) => world.logbook.all().filter((e) => e.kind === 'flaky');
// the fix rounds that ran, by their round
const fixRoundsOf = (world: World) => askedOf(world, 'fix').map((f) => f.round);
// what a red check prints: one failing test by name, then a duration line; its file is one the Ticket's Session wrote, unless `file` says another
const failingTest = (name: string, took = '1.2s', file = 'ticket-2.txt') =>
	[` FAIL  ${file} > ${name} > works`, `AssertionError: no`, ` Duration  ${took}`].join('\n');
const OTHER = 'src/other.spec.ts';
const OTHER_TEST = 'src/other.spec.ts > other > works';

describe('the fix-round limits', () => {
	it('counts a difference in timings alone as the same failure', async () => {
		const world = makeWorld();
		world.checkOk = false;
		// no test or stage is named, so the end of the output is the fingerprint, and the time is not part of it
		world.checkOutput = (run) =>
			`build failed\nfinished in ${String(run * 3)}.4s at 10:0${String(run)}`;
		await afterBuild(world);

		expect(askedOf(world, 'fix').map((f) => f.round)).toEqual([1]);
		expect(stops(world)).toMatchObject([{ cause: 'same failure', rounds: 1 }]);
	});

	it('goes on with a round after one that changed the failure, until the same failure comes twice', async () => {
		const world = makeWorld();
		world.checkOk = false;
		// a fails before round 1, b after it, b again after round 2
		world.checkOutput = (run) => failingTest(run === 1 ? 'a' : 'b', `${String(run)}.0s`);
		await afterBuild(world);

		expect(askedOf(world, 'fix').map((f) => f.round)).toEqual([1, 2]);
		expect(world.checks).toHaveLength(3);
		expect(stops(world)).toMatchObject([{ cause: 'same failure', rounds: 2, limit: 3, spent: 5 }]);
	});

	it('goes on through every round while each leaves another tail, and then the round count ends them', async () => {
		const world = makeWorld();
		world.checkOk = false;
		world.checkOutput = (run) => `build failed\nerror number ${String(run)} in the build`;
		await afterBuild(world);

		expect(askedOf(world, 'fix').map((f) => f.round)).toEqual([1, 2, 3]);
		expect(stops(world)).toMatchObject([{ cause: 'round count', rounds: 3, limit: 3 }]);
	});

	it('writes no stop when the fix rounds end on a green check, or on a check that could not run', async () => {
		const mended = makeWorld();
		mended.checkOk = false;
		mended.fixAgent = (req) => {
			mended.checkOk = true;
			return { kind: 'fixed', summary: 'fixed', sessionId: req.resume, costUsd: 1 };
		};
		await afterBuild(mended);
		expect(stops(mended)).toEqual([]);

		const broken = makeWorld();
		broken.checkBroken = true;
		await afterBuild(broken);
		expect(stops(broken)).toEqual([]);
	});
});

describe('the flake re-run and the Base run', () => {
	it('names only the tests outside the change when the re-run is red on some inside it too, and runs no re-run when one is inside from the first', async () => {
		const inside = makeWorld();
		inside.checkOk = false;
		inside.checkOutput = [failingTest('a'), failingTest('other', '1.0s', OTHER)].join('\n');
		await afterBuild(inside);

		// ticket-2.txt is the file the Session wrote: a test in it may be the Feature's own
		expect(askedOf(inside, 'fix').map((f) => [f.round, f.outside])).toEqual([[1, undefined]]);
		expect(inside.checks).toHaveLength(2);
		expect(flakes(inside)).toEqual([]);

		// a re-run that went red on a test in the Feature's change lists only the others
		const again = makeWorld();
		again.checkOk = false;
		again.checkOutput = (run) =>
			run === 1
				? failingTest('other', '1.0s', OTHER)
				: [failingTest('a'), failingTest('other', '1.0s', OTHER)].join('\n');
		await afterBuild(again);
		expect(askedOf(again, 'fix')[0]?.outside).toEqual([OTHER_TEST]);
	});

	it('runs no re-run when the check names no failing test, or names one whose file it does not give', async () => {
		const none = makeWorld();
		none.checkOk = false;
		none.checkOutput = (run) => `build failed\nerror number ${String(run)} in the build`;
		await afterBuild(none);
		expect(fixRoundsOf(none)).toEqual([1, 2, 3]);
		expect(none.checks).toHaveLength(4);

		const nameless = makeWorld();
		nameless.checkOk = false;
		nameless.checkOutput = (run) => ` FAIL  works > ${String(run)}\nAssertionError: no`;
		await afterBuild(nameless);
		expect(fixRoundsOf(nameless)).toEqual([1, 2, 3]);
		expect(nameless.checks).toHaveLength(4);
		expect(askedOf(nameless, 'fix').map((f) => f.outside)).toEqual([
			undefined,
			undefined,
			undefined
		]);
		expect(flakes(nameless)).toEqual([]);
	});

	it('runs no re-run on a check that could not run', async () => {
		const world = makeWorld();
		world.checkBroken = true;
		await afterBuild(world);
		expect(world.checks).toHaveLength(1);
		expect(flakes(world)).toEqual([]);
	});

	it('runs the re-run once for the work, not before each round', async () => {
		const world = makeWorld();
		world.checkOk = false;
		// another test fails after each round, always outside the change
		world.checkOutput = (run) => failingTest(`t${String(run)}`, '1.0s', OTHER);
		await afterBuild(world);

		// check 1, its re-run, then one check per round; the re-run's report is round 1's
		expect(fixRoundsOf(world)).toEqual([1, 2, 3]);
		expect(world.checks).toHaveLength(5);
		expect(askedOf(world, 'fix')[0]?.tail).toContain('t2 > works');
	});

	const baseRunsOf = (world: World) =>
		world.logbook
			.all()
			.filter((e): e is Extract<LogbookEntry, { kind: 'baseRun' }> => e.kind === 'baseRun');
	// the check red on `output`, and the base on `base`, or green on null
	const red = (world: World, output: string, base: string | null = output) => {
		world.checkOk = false;
		world.checkOutput = output;
		world.baseOutput = base ?? undefined;
	};

	it('runs no Base run on a check that names no failing test, or one in the Feature’s change', async () => {
		const none = makeWorld();
		red(none, 'build failed\nno test named');
		await afterBuild(none);
		expect(none.baseChecks).toEqual([]);

		const inside = makeWorld();
		red(inside, failingTest('a'));
		await afterBuild(inside);
		expect(inside.baseChecks).toEqual([]);
		expect(baseRunsOf(inside)).toEqual([]);
	});
});

describe('the report a round is handed', () => {
	it('names no file for the check reader when the report holds the whole of a short red output', async () => {
		const world = makeWorld();
		world.checkOk = false;
		world.checkOutput = ' FAIL  src/a.spec.ts > a > adds\nAssertionError: expected 3 to be 4';
		await afterBuild(world);

		const [first] = askedOf(world, 'fix');
		expect(first).toBeDefined();
		expect(first).not.toHaveProperty('whole');
	});

	it('names no file for the check reader when the report cut the output and the whole of it was not saved', async () => {
		const world = makeWorld();
		world.checkOk = false;
		world.outputUnsaved = true;
		world.checkOutput = [
			...Array.from({ length: 3000 }, (_, i) => `  build line ${String(i + 1)} ${'x'.repeat(40)}`),
			' FAIL  src/a.spec.ts > a > adds',
			'AssertionError: expected 3 to be 4'
		].join('\n');
		await afterBuild(world);

		const [first] = askedOf(world, 'fix');
		expect(first?.tail).toMatch(/lines cut from the middle/);
		expect(first).not.toHaveProperty('whole');
	});
});

describe('Quick rounds', () => {
	it('holds a piece of work to 2 Quick rounds in all, one after its build and one after a fix round counting together', async () => {
		const world = makeWorld();
		world.checkOk = false;
		// red after the build, green, red after fix round 1 and still red after its Quick round
		world.quickOk = [false, true, false, false];
		const run = ran(world);
		await afterBuild(world, quickSetup(world), run.deps);

		expect(quickRounds(world).map((f) => f.round)).toEqual([1, 2]);
		expect(fixRounds(world).map((f) => f.round)).toEqual([1, 2, 3]);
		expect(run.order).toEqual([
			...['quick', 'quick', 'check'],
			...['quick', 'quick', 'check'],
			...['quick', 'check', 'quick', 'check']
		]);
		// the quick command that stayed red leads the report of the fix round the check after it began
		const [first, second, third] = fixRounds(world).map((f) => f.tail);
		expect(first).toBe('lint: 1 problem (run 1)');
		expect(second).toMatch(/^## The quick command, `npm run typecheck`, still fails/);
		expect(second).toContain('error TS2322 (quick run 4)');
		expect(second).toContain('lint: 1 problem (run 2)');
		expect(third).toBe('lint: 1 problem (run 3)');
		expect(world.logbook.all().filter((e) => e.kind === 'quickRed')).toMatchObject([
			{ round: 1, rounds: 2 },
			{ round: 2, rounds: 2 }
		]);
	});

	describe('hands a Quick round the quick log for the check reader', () => {
		const fixed = (world: World) => {
			world.fixAgent = (req) => ({
				kind: 'fixed',
				summary: 'fixed',
				sessionId: req.resume,
				costUsd: 1
			});
		};

		it('when its report cut the output', async () => {
			const world = makeWorld();
			world.quickOk = [false];
			world.quickOutput = Array.from(
				{ length: 3000 },
				(_, i) => `error line ${String(i)} ${'x'.repeat(40)}`
			).join('\n');
			fixed(world);
			await afterBuild(world, quickSetup(world), ran(world).deps);

			expect(quickRounds(world)[0]?.whole).toBe(QUICK_OUTPUT);
		});

		it('not when its report cut the output and the whole of it was not saved', async () => {
			const world = makeWorld();
			world.quickOk = [false];
			world.outputUnsaved = true;
			world.quickOutput = Array.from(
				{ length: 3000 },
				(_, i) => `error line ${String(i)} ${'x'.repeat(40)}`
			).join('\n');
			fixed(world);
			await afterBuild(world, quickSetup(world), ran(world).deps);

			expect(quickRounds(world)[0]?.tail).toMatch(/lines cut from the middle/);
			expect(quickRounds(world)[0]).not.toHaveProperty('whole');
		});

		it('not when its report holds the whole output', async () => {
			const world = makeWorld();
			world.quickOk = [false];
			world.quickOutput = 'error line 1';
			fixed(world);
			await afterBuild(world, quickSetup(world), ran(world).deps);

			expect(quickRounds(world)).toHaveLength(1);
			expect(quickRounds(world)[0]).not.toHaveProperty('whole');
		});
	});
});
