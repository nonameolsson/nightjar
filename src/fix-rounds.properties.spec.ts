// The loop on a red check, whatever the check, the quick command, the Base run and the Sessions answer: what it spends, the rounds it starts, what it says of its end, and what it lets pass.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { branchCheck } from './branch-check.js';
import { LIMITS, type Deps } from './build.js';
import type { CheckResult } from './check.js';
import type { FixOutcome } from './coding-agent.js';
import { SetupFailure } from './fault.js';
import { baseTree, deps, setup, worldOf } from './fakes/build-world.js';
import { holds } from './fakes/property.js';
import { fixUntilGreen, type FixContext } from './fix-rounds.js';
import { untimed } from './gate.js';
import type { Note } from './logbook.js';
import type { FixEnd, FixWork } from './workflow.js';

// Failing tests by name: in a file the branch changed, in one it did not, and naming no file.
const TESTS = [
	'src/escape.ts > escape > escapes',
	'src/date.spec.ts > date > formats',
	'src/date.spec.ts > date > parses',
	'src/url.spec.ts > url > joins',
	'works > somehow'
];
// those that are the Feature's whatever the base says
const OWN = ['src/escape.ts > escape > escapes', 'works > somehow'];

// A red check names tests, each printed with or without how long it took, or none, and then has a fingerprint or not
type Check =
	| { kind: 'green' }
	| { kind: 'broken' }
	| { kind: 'tests'; tests: { name: string; took: string }[] }
	| { kind: 'other'; fingerprint: string | undefined };

const named = fc.uniqueArray(
	fc.record({ name: fc.constantFrom(...TESTS), took: fc.constantFrom('', ' 12ms', ' 3.4s') }),
	{ selector: (t) => t.name, minLength: 1, maxLength: 3 }
);
const check: fc.Arbitrary<Check> = fc.oneof(
	{ weight: 2, arbitrary: fc.constant<Check>({ kind: 'green' }) },
	{ weight: 1, arbitrary: fc.constant<Check>({ kind: 'broken' }) },
	{ weight: 4, arbitrary: named.map((tests): Check => ({ kind: 'tests', tests })) },
	{
		weight: 4,
		arbitrary: fc
			.option(fc.constantFrom('a', 'b'), { nil: undefined })
			.map((fingerprint): Check => ({ kind: 'other', fingerprint }))
	}
);

const resultOf = (c: Check): CheckResult => {
	if (c.kind === 'green') return { ok: true, tail: '' };
	if (c.kind === 'broken') return { ok: false, tail: 'not found', broken: true };
	if (c.kind === 'other') {
		const fingerprint = c.fingerprint === undefined ? {} : { fingerprint: c.fingerprint };
		return { ok: false, tail: 'lint', ...fingerprint };
	}
	const failing = c.tests.map((t) => `${t.name}${t.took}`);
	// as the gate makes it (src/gate.ts)
	const fingerprint = failing.map(untimed).sort().join('\n');
	return { ok: false, tail: failing.join('\n'), failing, fingerprint };
};

// a base red on every test outside the change, however a check prints it
const ALL_OUTSIDE: Check = {
	kind: 'tests',
	tests: TESTS.filter((name) => !OWN.includes(name)).flatMap((name) =>
		['', ' 12ms'].map((took) => ({ name, took }))
	)
};

// quarters of a dollar add up exactly
const usd = (max: number) => fc.integer({ min: 0, max: max * 4 }).map((n) => n / 4);

const answer = fc.record({
	kind: fc.oneof(
		{ weight: 8, arbitrary: fc.constant('fixed' as const) },
		{
			weight: 3,
			arbitrary: fc.constantFrom(
				'gaveUp' as const,
				'paused' as const,
				'aborted' as const,
				'passing' as const,
				'lasting' as const,
				'budget' as const
			)
		}
	),
	cost: usd(5),
	assumption: fc.option(fc.string(), { nil: undefined })
});

// a red check often comes back the same on its re-run, which is the way to the Base run
const checks = fc
	.tuple(fc.boolean(), fc.array(check, { minLength: 1, maxLength: 8 }))
	.map(([twice, list]) => (twice ? [...list.slice(0, 1), ...list] : list));

const scenario = fc.record({
	// each list is read in turn, its last entry again once it runs out
	checks,
	base: fc.oneof(
		check,
		named.map((tests): Check => ({ kind: 'tests', tests })),
		fc.constant(ALL_OUTSIDE)
	),
	// another build has the Base run on record
	recorded: fc.boolean(),
	quicks: fc.array(fc.constantFrom('green', 'red', 'red', 'broken'), {
		minLength: 1,
		maxLength: 8
	}),
	answers: fc.array(answer, { minLength: 1, maxLength: 8 }),
	cap: usd(30),
	spent: usd(10),
	fixRounds: fc.integer({ min: 0, max: 5 }),
	quickRounds: fc.integer({ min: 0, max: 4 }),
	quickCheck: fc.boolean(),
	// the check already ran on the work, so it is handed in
	given: fc.boolean(),
	resumed: fc.option(fc.record({ rounds: fc.nat({ max: 6 }), quickRounds: fc.nat({ max: 5 }) }), {
		nil: undefined
	}),
	// the deadline, in minutes from now
	deadline: fc.option(fc.constantFrom(-1, 0, 60), { nil: undefined }),
	setupCommand: fc.boolean(),
	setupOk: fc.boolean(),
	// a person stops the run while this command runs, counted from 0
	stopAt: fc.option(fc.nat({ max: 8 }), { nil: undefined })
});

type Scenario = typeof scenario extends fc.Arbitrary<infer S> ? S : never;

// What happened, in order: each check of the work, each run of the check on the base, and each Session.
type Event =
	| { kind: 'check'; on: Check }
	| { kind: 'base' }
	| {
			kind: 'session';
			quick: boolean;
			round: number;
			budget: number | undefined;
			cost: number;
			answered: string;
			assumption: string | undefined;
			summary: string;
	  };

async function play(s: Scenario) {
	const world = worldOf({ git: false, root: '/spec/app', env: {}, dir: '/spec' });
	const tree = await world.trees.open(
		world.root,
		world.worktrees,
		'nightjar/1-one-escape',
		'main',
		world.env
	);
	world.trees.write(tree.at.folder, 'src/escape.ts');
	world.setupOk = s.setupOk;
	if (s.recorded) {
		const base = await tree.baseCommit();
		const { ok, broken, failing } = resultOf(s.base);
		await world.baseRuns.of(base, () =>
			Promise.resolve(
				ok
					? { base, outcome: 'green' }
					: failing === undefined
						? { base, outcome: 'none', reason: broken === true ? 'broken' : 'unnamed' }
						: { base, outcome: 'red', tests: failing }
			)
		);
	}

	const events: Event[] = [];
	const notes: Parameters<Note>[0][] = [];
	const stop = new AbortController();
	let commands = 0;
	const command = () => {
		if (commands === s.stopAt) stop.abort();
		commands += 1;
	};
	const next = <T>(list: readonly T[], at: number): T => {
		const got = list[Math.min(at, list.length - 1)];
		if (got === undefined) throw new Error('an empty script');
		return got;
	};
	let checks = 0;
	let quicks = 0;
	let sessions = 0;
	const takeCheck = (): Check => {
		const on = next(s.checks, checks);
		checks += 1;
		events.push({ kind: 'check', on });
		return on;
	};
	world.fixAgent = (req): FixOutcome => {
		const got = next(s.answers, sessions);
		sessions += 1;
		// a Session started after a Stop ends at once, as the real Coding agent's does
		const kind = stop.signal.aborted ? 'aborted' : got.kind;
		const cost = stop.signal.aborted ? 0 : got.cost;
		const summary = `session ${String(sessions)}`;
		events.push({
			kind: 'session',
			quick: req.quick !== undefined,
			round: req.round,
			budget: req.budgetUsd,
			cost,
			answered: kind,
			assumption: got.assumption,
			summary
		});
		const common = { sessionId: req.resume, costUsd: cost };
		if (kind === 'fixed') {
			const assumptions = got.assumption === undefined ? {} : { assumptions: [got.assumption] };
			return { kind, summary, ...assumptions, ...common };
		}
		if (kind === 'paused') return { kind, why: 'the usage limit', ...common };
		if (kind === 'gaveUp' || kind === 'aborted') return { kind, ...common };
		return { kind: 'failed', why: 'it failed', failure: kind, ...common };
	};

	const d = deps(world);
	const given = s.given ? resultOf(takeCheck()) : undefined;
	// how each check of the work the loop ran ended, but one the Stop cut short
	const finished: string[] = [];
	const ctxDeps: Deps = {
		...d,
		runCheck: (_command, cwd) => {
			command();
			if (cwd === baseTree(world)) {
				events.push({ kind: 'base' });
				return Promise.resolve(resultOf(s.base));
			}
			const got = resultOf(takeCheck());
			if (!stop.signal.aborted) {
				finished.push(got.ok ? 'green' : got.broken === true ? 'broken' : 'red');
			}
			return Promise.resolve(got);
		},
		runQuick: () => {
			command();
			const got = next(s.quicks, quicks);
			quicks += 1;
			return Promise.resolve(
				got === 'green'
					? { ok: true, tail: '' }
					: { ok: false, tail: 'types', ...(got === 'broken' ? { broken: true } : {}) }
			);
		}
	};
	const ctxSetup = setup(world, {
		limits: { ...LIMITS, fixRounds: s.fixRounds, quickRounds: s.quickRounds },
		signal: stop.signal,
		...(s.quickCheck ? { quickCheck: 'npm run typecheck' } : {}),
		...(s.setupCommand ? { setupCommand: 'npm ci' } : {})
	});
	const note: Note = (entry) => notes.push(entry);
	const ctx: FixContext = {
		deps: ctxDeps,
		setup: ctxSetup,
		tree,
		setupAgain: { used: false },
		building: () => undefined,
		quicking: () => undefined,
		rerunning: () => undefined,
		log: () => undefined,
		note,
		checks: branchCheck(ctxDeps, ctxSetup, tree, note)
	};
	const work: FixWork = {
		ticket: '2',
		name: '#2',
		sessionId: 'build-1',
		cap: s.cap,
		spent: s.spent,
		of: { kind: 'build' },
		...(given === undefined ? {} : { check: given }),
		...(s.resumed === undefined ? {} : { resumed: s.resumed }),
		...(s.deadline === undefined ? {} : { deadline: d.now().getTime() + s.deadline * 60_000 })
	};

	let end: FixEnd | undefined;
	try {
		end = await fixUntilGreen(ctx, work);
	} catch (fault) {
		// the one error the loop may end in: setup could not run again
		if (!(fault instanceof SetupFailure) || !s.setupCommand || s.setupOk) throw fault;
	}
	const ran = events.flatMap((e) => (e.kind === 'session' ? [e] : []));
	return { end, events, sessions: ran, notes, finished, stopped: stop.signal.aborted };
}

// the rounds that started, in order: a Try after a Passing fault is the same round again
const startedRounds = (sessions: readonly { quick: boolean; round: number }[], quick: boolean) =>
	sessions
		.filter((s) => s.quick === quick)
		.map((s) => s.round)
		.filter((round, i, all) => round !== all[i - 1]);

// the check each fix round started on, at its first Try
const startedOn = (events: readonly Event[]) => {
	const on: Check[] = [];
	let last: Check | undefined;
	let round: number | undefined;
	for (const e of events) {
		if (e.kind === 'check') last = e.on;
		else if (e.kind === 'session' && !e.quick && e.round !== round && last !== undefined) {
			round = e.round;
			on.push(last);
		}
	}
	return on;
};

const countedFrom = (from: number, rounds: number) =>
	Array.from({ length: rounds }, (_, i) => from + i + 1);

describe('fixUntilGreen, whatever the check and the Sessions answer', () => {
	it('adds every Session’s cost to what was spent, once, and keeps each summary in order', async () => {
		await holds(
			fc.property(scenario, async (s) => {
				const { end, sessions } = await play(s);
				if (end === undefined) return;
				expect(end.spent).toBe(sessions.reduce((sum, x) => sum + x.cost, s.spent));
				expect(end.summaries).toEqual(
					sessions.filter((x) => x.answered === 'fixed').map((x) => x.summary)
				);
			})
		);
	});

	it('starts a Session only with a dollar or more left of the cap, and offers it just what is left', async () => {
		await holds(
			fc.property(scenario, async (s) => {
				let spent = s.spent;
				for (const x of (await play(s)).sessions) {
					// a Session a Stop reaches is charged nothing, and was offered what was left all the same
					expect(x.budget).toBe(s.cap - spent);
					expect(x.budget).toBeGreaterThanOrEqual(1);
					spent += x.cost;
				}
			})
		);
	});

	it('numbers its fix and Quick rounds on from those before, and never past their limits', async () => {
		await holds(
			fc.property(scenario, async (s) => {
				const { end, sessions } = await play(s);
				const had = s.resumed?.rounds ?? 0;
				const hadQuick = s.resumed?.quickRounds ?? 0;
				const fix = startedRounds(sessions, false);
				const quick = startedRounds(sessions, true);
				expect(fix).toEqual(countedFrom(had, fix.length));
				expect(quick).toEqual(countedFrom(hadQuick, quick.length));
				expect(fix.length).toBeLessThanOrEqual(Math.max(0, s.fixRounds - had));
				expect(quick.length).toBeLessThanOrEqual(
					s.quickCheck ? Math.max(0, s.quickRounds - hadQuick) : 0
				);
				if (end === undefined) return;
				expect(end.rounds).toBe(had + fix.length);
				if (end.quickRounds !== undefined) {
					expect(end.quickRounds).toBe(hadQuick + quick.length);
				}
			})
		);
	});

	it('passes a red check only when the base fails every test it names, whatever their timings, and none is in a file the branch changed or names no file', async () => {
		await holds(
			fc.property(scenario, async (s) => {
				const { end, events } = await play(s);
				if (end?.check.ok !== true) return;
				const last = events.flatMap((e) => (e.kind === 'check' ? [e.on] : [])).at(-1);
				if (last?.kind === 'green') return;
				expect(last?.kind).toBe('tests');
				expect(s.base.kind).toBe('tests');
				if (last?.kind !== 'tests' || s.base.kind !== 'tests') return;
				const onBase = s.base.tests.map((t) => t.name);
				for (const test of last.tests) {
					expect(onBase).toContain(test.name);
					expect(OWN).not.toContain(test.name);
				}
			})
		);
	});

	it('neither starts a fix round nor ends red on a check that names only tests outside the change that the base fails too', async () => {
		await holds(
			// half the time the work starts on a failure of its own over that base, so a fix round's check is often one the base explains
			fc.property(scenario, fc.boolean(), async (drawn, ownFirst) => {
				const own: Check = { kind: 'tests', tests: [{ name: OWN[0] ?? '', took: '' }] };
				// and nothing that keeps a round from starting
				const s = ownFirst
					? {
							...drawn,
							base: ALL_OUTSIDE,
							checks: [own, ...drawn.checks],
							given: false,
							resumed: undefined,
							deadline: undefined,
							stopAt: undefined
						}
					: drawn;
				const { end, events } = await play(s);
				if (s.base.kind !== 'tests') return;
				// two runs name a test alike when both print how long it took, whatever that is, or neither does
				const key = (t: { name: string; took: string }) => `${t.name} ${String(t.took !== '')}`;
				const onBase = s.base.tests.map(key);
				const last = events.flatMap((e) => (e.kind === 'check' ? [e.on] : [])).at(-1);
				// a halt leaves a check unjudged
				const red = end !== undefined && end.halt === undefined && !end.check.ok;
				for (const on of [...startedOn(events), ...(red && last !== undefined ? [last] : [])]) {
					if (on.kind !== 'tests') continue;
					expect(on.tests.some((t) => OWN.includes(t.name) || !onBase.includes(key(t)))).toBe(true);
				}
			})
		);
	});

	it('runs the base only after a check that names tests, all in files the branch did not change', async () => {
		await holds(
			fc.property(scenario, async (s) => {
				let last: Check | undefined;
				for (const e of (await play(s)).events) {
					if (e.kind === 'check') last = e.on;
					if (e.kind !== 'base') continue;
					expect(last?.kind).toBe('tests');
					if (last?.kind !== 'tests') continue;
					for (const test of last.tests) expect(OWN).not.toContain(test.name);
				}
			})
		);
	});

	it('says why a check it leaves red is left so: a halt, a limit, a round that gave up or the deadline', async () => {
		await holds(
			fc.property(scenario, async (s) => {
				const { end, sessions, stopped } = await play(s);
				if (end === undefined) return;
				if (end.check.ok) {
					expect(end.stop).toBeUndefined();
					return;
				}
				// a person's Stop ends the loop as a halt
				if (stopped) expect(end.halt).toBeDefined();
				if (end.halt !== undefined) {
					expect(end.stop).toBeUndefined();
					return;
				}
				const last = sessions.at(-1);
				const gaveUp = last !== undefined && !last.quick && last.answered !== 'fixed';
				const late = s.deadline !== undefined && s.deadline <= 0;
				const broken = end.check.broken === true;
				expect(end.stop !== undefined || gaveUp || late || broken).toBe(true);
				if (broken) expect(end.stop).toBeUndefined();
			})
		);
	});

	it('writes one Logbook entry per round, and at most one of the Base run, the flake and the stop', async () => {
		await holds(
			fc.property(scenario, async (s) => {
				const { end, sessions, notes } = await play(s);
				const of = (kind: string) => notes.filter((n) => n.kind === kind);
				expect(of('checkRed')).toHaveLength(startedRounds(sessions, false).length);
				expect(of('quickRed')).toHaveLength(startedRounds(sessions, true).length);
				expect(of('baseRun').length).toBeLessThanOrEqual(1);
				expect(of('flaky')).toHaveLength(end?.flaky === undefined ? 0 : 1);
				expect(of('fixStopped')).toEqual(
					end?.stop === undefined ? [] : [expect.objectContaining(end.stop)]
				);
			})
		);
	});

	it('writes one Logbook entry per check it ran on the work, saying how it ended, and none for one a Stop cut short', async () => {
		await holds(
			fc.property(scenario, async (s) => {
				const { notes, finished } = await play(s);
				expect(notes.flatMap((n) => (n.kind === 'check' ? [n.end] : []))).toEqual(finished);
			})
		);
	});

	it('starts no fix round after one that left the same failing tests or output, on a green base', async () => {
		await holds(
			fc.property(scenario, async (s) => {
				const { events } = await play({ ...s, base: { kind: 'green' } });
				const failures = startedOn(events).map((on) => resultOf(on).fingerprint);
				for (const [i, failure] of failures.entries()) {
					if (i > 0 && failure !== undefined) expect(failure).not.toBe(failures[i - 1]);
				}
			})
		);
	});
});
