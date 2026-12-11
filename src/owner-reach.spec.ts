// `tracker.reach` and the owner lock (docs/adr/0026), through runNightjar over a fake GitHub with nothing to build, so a run starts, holds or refuses the owner and ends.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeGitHub } from './github/fake-github.js';
import { machine, type Machine } from './fakes/machine.js';
import { runNightjar, type Host } from './main.js';
import { ownerLockPath, takeOwnerLock } from './owner-lock.js';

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
const lockFile = (owner: string) => ownerLockPath(home(), owner);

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

// another run, with this pid, already holds `owner`
const heldBy = (owner: string, pid: number, repo: string) =>
	takeOwnerLock({ home: home(), owner, pid, repo, alive: () => false });

describe('tracker.reach', () => {
	it.each([[{ type: 'github' }], [{ type: 'github', reach: 'repo' }]])(
		'takes no lock for a run on %j',
		async (tracker) => {
			world(tracker);
			expect(await run(['--once'])).toBe(0);
			expect(existsSync(join(home(), '.nightjar', 'locks'))).toBe(false);
		}
	);

	it('holds the owner for the run, with its pid and Home repo, and gives it back when the run ends', async () => {
		world({ type: 'github', reach: 'owner' });
		// the lock file as it stands at each call the run makes to GitHub
		const seen: unknown[] = [];
		const gh: Host['gh'] = (args) => {
			if (existsSync(lockFile('o'))) seen.push(JSON.parse(readFileSync(lockFile('o'), 'utf8')));
			return github.gh(args);
		};
		expect(await run(['--once'], { gh, pid: 7001 })).toBe(0);
		expect(seen.length).toBeGreaterThan(0);
		expect(seen.every((s) => isDeepStrictEqual(s, { pid: 7001, repo: 'o/r' }))).toBe(true);
		expect(existsSync(lockFile('o'))).toBe(false);
	});

	it('refuses to start while another run holds the owner, naming its Home repo and pid', async () => {
		world({ type: 'github', reach: 'owner' });
		heldBy('o', 4242, 'o/elsewhere');
		expect(await run(['--once'], { alive: (pid) => pid === 4242 })).toBe(2);
		const said = err.join('\n');
		expect(said).toContain('o/elsewhere');
		expect(said).toContain('pid 4242');
		// the holder keeps the lock
		expect(JSON.parse(readFileSync(lockFile('o'), 'utf8'))).toEqual({
			pid: 4242,
			repo: 'o/elsewhere'
		});
	});

	it('starts beside a run that holds another owner', async () => {
		world({ type: 'github', reach: 'owner' });
		heldBy('p', 4242, 'p/app');
		expect(await run(['--once'], { alive: (pid) => pid === 4242 })).toBe(0);
		expect(existsSync(lockFile('p'))).toBe(true);
	});

	it('takes over the lock of a run whose pid is dead', async () => {
		world({ type: 'github', reach: 'owner' });
		heldBy('o', 4242, 'o/elsewhere');
		expect(await run(['--once'], { alive: () => false })).toBe(0);
		expect(err).toEqual([]);
		expect(existsSync(lockFile('o'))).toBe(false);
	});

	it('refuses a reach it does not know, naming the key and the two it takes', async () => {
		world({ type: 'github', reach: 'org' });
		expect(await run(['--once'])).toBe(2);
		expect(err.join('\n')).toMatch(/tracker\.reach: must be "repo" or "owner"/);
	});
});
