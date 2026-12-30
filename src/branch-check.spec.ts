// The check on a Feature's branch, the Logbook entry each leaves and when one is skipped, over the in-memory worktree, a scripted check and a clock the check moves.
import { describe, expect, it } from 'vitest';
import { branchCheck, type CheckedWork } from './branch-check.js';
import type { CheckResult } from './check.js';
import { deps, setup, worldOf } from './fakes/build-world.js';
import type { Env } from './git.js';
import { noteFor } from './logbook.js';
import { turns, type Turns } from './turns.js';

const NOON = Date.UTC(2026, 9, 30, 12);
const WORK: CheckedWork = { run: 'work', ticket: '2', session: 'build-1', forTicket: true };

// The check of Feature #1's build: it gives `result` after `minutes`, and a person stops the run while it runs when `stopped`. `script` may change what it gives, and the command, from there on.
async function checking(o: { result: CheckResult; minutes?: number; stopped?: boolean }) {
	const world = worldOf({
		git: false,
		root: '/spec/app',
		env: { HOME: '/home/ann' },
		dir: '/spec'
	});
	const open = () =>
		world.trees.open(world.root, world.worktrees, 'nightjar/1-one-escape', 'main', world.env);
	const tree = await open();
	let clock = NOON;
	const now = () => new Date(clock);
	const stop = new AbortController();
	const ran: { command: string; cwd: string; env: Env }[] = [];
	const said: string[] = [];
	const script = {
		...setup(world, { portEnv: { PORT: '4001' }, signal: stop.signal }),
		result: o.result
	};
	// one check at a time
	const one = turns(1);
	let fault: Error | null = null;
	const checks = branchCheck(
		{
			...deps(world),
			turns: one,
			now,
			say: (line) => said.push(line),
			runCheck: (command, cwd, env) => {
				ran.push({ command, cwd, env });
				clock += (o.minutes ?? 0) * 60_000;
				if (o.stopped === true) stop.abort();
				if (fault !== null) return Promise.reject(fault);
				return Promise.resolve(script.result);
			}
		},
		script,
		tree,
		noteFor(world.logbook, '1', now)
	);
	const { folder } = tree.at;
	return {
		checks,
		ran,
		said,
		script,
		stop,
		turns: one,
		// moves the clock, as time spent in line does
		later: (minutes: number) => (clock += minutes * 60_000),
		fails: (why: Error) => (fault = why),
		tree,
		open,
		trees: world.trees,
		folder,
		logged: () => world.logbook.all()
	};
}

const GREEN: CheckResult = { ok: true, tail: '' };
const RED: CheckResult = { ok: false, tail: 'lint: 1 problem' };
const BROKEN: CheckResult = { ok: false, tail: 'sh: tsc: command not found', broken: true };

describe('branchCheck', () => {
	it.each([
		['green', GREEN],
		['red', RED],
		['broken', BROKEN]
	])(
		'answers with the check’s result, and logs a %s one once with how long it took',
		async (end, result) => {
			const { checks, logged } = await checking({ result, minutes: 7 });
			expect(await checks.run(WORK)).toEqual(result);
			expect(logged()).toEqual([
				{
					at: '2026-10-30T12:07:00.000Z',
					feature: '1',
					kind: 'check',
					run: 'work',
					end,
					durationMs: 420_000,
					waitedMs: 0,
					ticket: '2',
					session: 'build-1'
				}
			]);
		}
	);

	it('says whether it was a check of the work, the repeat after setup or a Flake re-run', async () => {
		const { checks, logged } = await checking({ result: RED });
		await checks.run(WORK);
		await checks.run({ ...WORK, run: 'afterSetup' });
		await checks.run({ ...WORK, run: 'flakeRerun' });
		expect(logged()).toMatchObject([{ run: 'work' }, { run: 'afterSetup' }, { run: 'flakeRerun' }]);
	});

	it('names no Ticket for work on the whole Feature, and no Session where none did the work', async () => {
		const { checks, logged } = await checking({ result: GREEN });
		await checks.run({ run: 'work', ticket: null, forTicket: false });
		expect(logged()).toHaveLength(1);
		expect(logged()[0]).not.toHaveProperty('ticket');
		expect(logged()[0]).not.toHaveProperty('session');
	});

	it('logs nothing for a check a person’s stop cut short', async () => {
		const { checks, logged } = await checking({ result: RED, minutes: 2, stopped: true });
		expect(await checks.run(WORK)).toEqual(RED);
		expect(logged()).toEqual([]);
	});

	// Takes the one Turn, until `free` gives it back.
	const taken = (on: Turns) => {
		let free: () => void = () => undefined;
		void on.run({ kind: 'other' }, () => new Promise<void>((done) => (free = done)));
		return () => free();
	};
	const settled = () => new Promise<void>((done) => setImmediate(done));

	it('waits for a Turn, a Flake re-run ahead of a check of the work, and leaves the wait out of how long the check took', async () => {
		const { checks, ran, logged, turns, later } = await checking({ result: GREEN, minutes: 7 });
		const free = taken(turns);
		const both = [checks.run(WORK), checks.run({ ...WORK, run: 'flakeRerun' })];
		await settled();
		expect(ran).toEqual([]);
		later(20);
		free();
		await Promise.all(both);
		expect(logged()).toMatchObject([
			{ run: 'flakeRerun', durationMs: 420_000 },
			{ run: 'work', durationMs: 420_000 }
		]);
	});

	it('logs how long a check waited for its Turn on its one entry, and counts that wait as the work’s', async () => {
		const { checks, logged, turns, later } = await checking({ result: GREEN, minutes: 7 });
		const free = taken(turns);
		const waiting = checks.run(WORK);
		await settled();
		later(20);
		expect(checks.waited()).toBe(1_200_000);
		free();
		await waiting;
		expect(logged()).toMatchObject([{ waitedMs: 1_200_000, durationMs: 420_000 }]);
		// the next starts at once, and its own time is no wait
		await checks.run(WORK);
		expect(logged()).toMatchObject([{ waitedMs: 1_200_000 }, { waitedMs: 0 }]);
		expect(logged()).toHaveLength(2);
		expect(checks.waited()).toBe(1_200_000);
	});

	it('leaves the line at once when a person stops the run, never runs the check, and logs nothing', async () => {
		const { checks, ran, logged, turns, stop } = await checking({ result: GREEN });
		const free = taken(turns);
		const waiting = checks.run(WORK);
		stop.abort();
		// while the Turn is still taken
		expect(await waiting).toMatchObject({ ok: false, broken: true });
		free();
		await settled();
		expect(ran).toEqual([]);
		expect(logged()).toEqual([]);
	});

	it('gives its Turn back after a check that could not start, and after one that throws', async () => {
		const { checks, script, turns, fails } = await checking({ result: BROKEN });
		await checks.run(WORK);
		fails(new Error('no shell'));
		await expect(checks.run(WORK)).rejects.toThrow('no shell');
		script.result = GREEN;
		expect(await turns.run({ kind: 'other' }, () => Promise.resolve('next'))).toBe('next');
	});

	it('runs the repo’s check in the worktree with the run’s environment, marked on a Ticket’s work only', async () => {
		const { checks, ran, folder } = await checking({ result: GREEN });
		await checks.run(WORK);
		await checks.run({ ...WORK, forTicket: false });
		const env = { HOME: '/home/ann', PORT: '4001' };
		expect(ran).toEqual([
			{ command: 'make check', cwd: folder, env: { ...env, NIGHTJAR_TICKET_CHECK: '1' } },
			{ command: 'make check', cwd: folder, env }
		]);
	});
});

describe('skipping a check on files already green', () => {
	type Checking = Awaited<ReturnType<typeof checking>>;
	// a build whose Session wrote a.txt, found green
	const greenOn = async (work: CheckedWork = WORK) => {
		const got = await checking({ result: GREEN, minutes: 7 });
		got.trees.write(got.folder, 'a.txt', 'one\n');
		await got.checks.run(work);
		return got;
	};
	const commit = ({ tree }: Checking) => tree.commitTicket('2', 'Share it', 'Done.', 'build-1');
	const step = ({ tree }: Checking, empty = false) =>
		tree.commitStep({
			workflow: 'w',
			step: 'changelog',
			key: 'w/changelog',
			after: null,
			summary: 'Changelog: none, nothing a user sees',
			session: 'step-1',
			empty
		});

	it('says so in one line, and logs the reason in place of a length', async () => {
		const got = await greenOn();
		expect(await got.checks.skips({ ...WORK, session: 'fix-1' }, '#2')).toBe(true);
		expect(got.said).toEqual(['#2: the check is skipped, as no file changed since it last passed']);
		expect(got.logged().slice(1)).toEqual([
			{
				at: '2026-10-30T12:07:00.000Z',
				feature: '1',
				kind: 'check',
				run: 'work',
				end: 'green',
				skipped: 'no file changed since it last passed',
				ticket: '2',
				session: 'fix-1'
			}
		]);
	});

	it('still skips once Nightjar committed the checked work, however often it is asked', async () => {
		const got = await greenOn();
		await commit(got);
		expect(await got.checks.skips(WORK, '#2')).toBe(true);
		expect(await got.checks.skips(WORK, '#2')).toBe(true);
		// and once more from a green check on that commit
		got.trees.write(got.folder, 'b.txt');
		await got.checks.run(WORK);
		await step(got);
		expect(await got.checks.skips(WORK, '#2')).toBe(true);
	});

	it.each<[string, (got: Checking) => unknown]>([
		['a file was added', (got) => got.trees.write(got.folder, 'b.txt')],
		['a file was changed', (got) => got.trees.write(got.folder, 'a.txt', 'two\n')],
		['a person committed', (got) => got.trees.commitAsPerson(got.folder, 'By hand', 'a.txt')],
		[
			'an empty commit was made on a green commit',
			async (got) => {
				await commit(got);
				await got.checks.run(WORK);
				await step(got, true);
			}
		],
		[
			'an empty commit followed the commit of the checked work',
			async (got) => {
				await commit(got);
				await step(got, true);
			}
		],
		[
			'the work changed between the check and its commit, and back after it',
			async (got) => {
				got.trees.write(got.folder, 'a.txt', 'two\n');
				await commit(got);
				got.trees.write(got.folder, 'a.txt', 'one\n');
			}
		],
		['the check command differs', (got) => (got.script.check = 'make all')],
		['setup ran', (got) => got.checks.setupRan()],
		['the run was stopped', (got) => got.stop.abort()]
	])('does not skip when %s', async (_why, change) => {
		const got = await greenOn();
		await change(got);
		const entries = got.logged().length;
		expect(await got.checks.skips(WORK, '#2')).toBe(false);
		expect(got.said).toEqual([]);
		expect(got.logged()).toHaveLength(entries);
	});

	it('does not skip when a file was removed', async () => {
		const got = await checking({ result: GREEN });
		const before = await got.tree.snapshot();
		got.trees.write(got.folder, 'a.txt');
		await got.checks.run(WORK);
		await got.tree.restore(before);
		expect(await got.checks.skips(WORK, '#2')).toBe(false);
	});

	it('does not skip after a merge of the base, though it brought in no file that differs', async () => {
		const got = await greenOn();
		await commit(got);
		// the base writes the very file the branch holds
		got.trees.moveBase('main', 'a.txt', 'one\n');
		expect(await (await got.open()).baseMerge()).toBe('merged');
		expect(await got.checks.skips(WORK, '#2')).toBe(false);
	});

	it.each([
		['a Ticket’s check for the whole Feature’s', true],
		['the whole Feature’s check for a Ticket’s', false]
	])('does not take %s', async (_what, forTicket) => {
		const got = await greenOn({ ...WORK, forTicket });
		expect(await got.checks.skips({ ...WORK, forTicket: !forTicket }, '#2')).toBe(false);
	});

	it.each([
		['red', RED],
		['broken', BROKEN]
	])('does not skip after a %s check, though an earlier one was green', async (_end, result) => {
		const got = await greenOn();
		got.script.result = result;
		await got.checks.run(WORK);
		expect(await got.checks.skips(WORK, '#2')).toBe(false);
	});

	it.each(['flakeRerun', 'afterSetup'] as const)(
		'skips after a red check whose %s was green',
		async (run) => {
			const got = await checking({ result: RED });
			await got.checks.run(WORK);
			expect(await got.checks.skips(WORK, '#2')).toBe(false);
			got.script.result = GREEN;
			await got.checks.run({ ...WORK, run });
			expect(await got.checks.skips(WORK, '#2')).toBe(true);
		}
	);

	it.each(['work', 'afterSetup', 'flakeRerun'] as const)(
		'runs a %s check it is told to run, on files already green too',
		async (run) => {
			// a Conflict fix's clean merge, the repeat after setup and the Flake re-run never ask for a skip
			const got = await greenOn();
			expect(await got.checks.run({ ...WORK, run })).toEqual(GREEN);
			expect(got.ran).toHaveLength(2);
		}
	);

	it('names the green check and the commit that holds the files it ran on', async () => {
		const got = await greenOn();
		await commit(got);
		const head = await got.tree.head();
		const known = { command: 'make check', commit: head, forTicket: true };
		expect(await got.checks.greenAtHead()).toEqual(known);
		expect(await got.checks.greenAtHead()).toEqual(known);
		// asking says and logs nothing, as no check is skipped
		expect(got.said).toEqual([]);
		expect(got.logged()).toHaveLength(1);
	});

	it.each<[string, (got: Checking) => unknown]>([
		['the checked work is not committed', () => undefined],
		[
			'a file changed since',
			async (got) => {
				await commit(got);
				got.trees.write(got.folder, 'a.txt', 'two\n');
			}
		],
		['a person committed', (got) => got.trees.commitAsPerson(got.folder, 'By hand', 'a.txt')],
		[
			'the last check was red',
			async (got) => {
				await commit(got);
				got.script.result = RED;
				await got.checks.run(WORK);
			}
		]
	])('names no green check when %s', async (_why, change) => {
		const got = await greenOn();
		await change(got);
		expect(await got.checks.greenAtHead()).toBeNull();
	});

	it('knows of no green check before its first, as a new build’s', async () => {
		const { checks } = await checking({ result: GREEN });
		expect(await checks.skips(WORK, '#2')).toBe(false);
	});
});
