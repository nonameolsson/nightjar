// The check on a Feature's branch and the Logbook entry each leaves, over the in-memory worktree, a scripted check and a clock the check moves.
import { describe, expect, it } from 'vitest';
import { branchCheck, type CheckedWork } from './branch-check.js';
import type { CheckResult } from './check.js';
import { deps, setup, worldOf } from './fakes/build-world.js';
import type { Env } from './git.js';
import { noteFor } from './logbook.js';

const NOON = Date.UTC(2026, 9, 30, 12);
const WORK: CheckedWork = { run: 'work', ticket: '2', session: 'build-1', forTicket: true };

// The check of Feature #1's build: it gives `result` after `minutes`, and a person stops the run while it runs when `stopped`.
async function checking(o: { result: CheckResult; minutes?: number; stopped?: boolean }) {
	const world = worldOf({
		git: false,
		root: '/spec/app',
		env: { HOME: '/home/ann' },
		dir: '/spec'
	});
	const tree = await world.trees.open(
		world.root,
		world.worktrees,
		'nightjar/1-one-escape',
		'main',
		world.env
	);
	let clock = NOON;
	const now = () => new Date(clock);
	const stop = new AbortController();
	const ran: { command: string; cwd: string; env: Env }[] = [];
	const checks = branchCheck(
		{
			...deps(world),
			now,
			runCheck: (command, cwd, env) => {
				ran.push({ command, cwd, env });
				clock += (o.minutes ?? 0) * 60_000;
				if (o.stopped === true) stop.abort();
				return Promise.resolve(o.result);
			}
		},
		setup(world, { portEnv: { PORT: '4001' }, signal: stop.signal }),
		tree,
		noteFor(world.logbook, '1', now)
	);
	return { checks, ran, folder: tree.at.folder, logged: () => world.logbook.all() };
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
