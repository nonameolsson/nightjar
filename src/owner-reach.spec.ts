// `tracker.reach` (docs/adr/0026), through runNightjar over a fake GitHub with nothing to build, so a run starts, holds or refuses the run lock (docs/adr/0022) and ends.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeGitHub } from './github/fake-github.js';
import { machine, type Machine } from './fakes/machine.js';
import { runNightjar, type Host } from './main.js';
import { runLockPath, takeRunLock } from './run-lock.js';

let out: string[];
let err: string[];
let m: Machine;
let github: FakeGitHub;
beforeEach(() => {
	out = [];
	err = [];
	github = new FakeGitHub('o/r', 'ann');
	vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
	vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
});
afterEach(() => {
	vi.restoreAllMocks();
	m.remove();
});

const home = () => m.env.HOME ?? '';
const lockFile = () => runLockPath(home());

// the Home repo o/r, whose factory.json has `tracker` as its Tracker
function world(tracker: Record<string, unknown>) {
	m = machine();
	m.writeConfig({
		tracker,
		codeHost: { type: 'github' },
		check: 'make check',
		allowedCommands: ['make check']
	});
}

const run = (argv: string[], more: Partial<Host> = {}) =>
	runNightjar(argv, {
		os: { platform: 'linux', kernel: '' },
		cwd: m.root,
		env: m.env,
		gh: github.gh,
		...more
	});

// another run, with this pid and Home repo, already holds the run lock
const heldBy = (pid: number, repo: string) => takeRunLock(home(), { pid, repo }, () => false, 0);

describe('tracker.reach', () => {
	it.each([
		[{ type: 'github' }],
		[{ type: 'github', reach: 'repo' }],
		[{ type: 'github', reach: 'owner' }]
	])(
		'holds the run lock for a run on %j, with its pid and Home repo, and takes no lock of its own',
		async (tracker) => {
			world(tracker);
			// the lock file as it stands at each call the run makes to GitHub
			const seen: unknown[] = [];
			const gh: Host['gh'] = (args) => {
				if (existsSync(lockFile())) seen.push(JSON.parse(readFileSync(lockFile(), 'utf8')));
				return github.gh(args);
			};
			expect(await run(['--once'], { gh, pid: 7001 })).toBe(0);
			expect(seen.length).toBeGreaterThan(0);
			for (const s of seen) expect(s).toMatchObject({ pid: 7001, repo: 'o/r' });
			expect(existsSync(lockFile())).toBe(false);
			expect(existsSync(join(home(), '.nightjar', 'locks'))).toBe(false);
		}
	);

	it('refuses to start an owner-wide run beside any other building run, of this owner or another', async () => {
		world({ type: 'github', reach: 'owner' });
		heldBy(4242, 'p/app');
		expect(await run(['--once'], { alive: (pid) => pid === 4242 })).toBe(2);
		const said = err.join('\n');
		expect(said).toContain('p/app');
		expect(said).toContain('pid 4242');
		// the holder keeps the lock
		expect(JSON.parse(readFileSync(lockFile(), 'utf8'))).toEqual({ pid: 4242, repo: 'p/app' });
	});

	it('refuses a reach it does not know, naming the key and the two it takes', async () => {
		world({ type: 'github', reach: 'org' });
		expect(await run(['--once'])).toBe(2);
		expect(err.join('\n')).toMatch(/tracker\.reach: must be "repo" or "owner"/);
	});
});
