// A run's start through runNightjar over a fake GitHub and the machine of stand-ins, when gh cannot reach api.github.com for a while: the run waits and tries again, and a refusal that is not the network still stops it at once.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GhRunner } from './github/api.js';
import { failed } from './github/fake-gh.js';
import { FakeGitHub } from './github/fake-github.js';
import { machine, type Machine } from './fakes/machine.js';
import { runNightjar } from './main.js';

const ANN = 'ann';
// what gh printed on the machine whose provider refused new connections for a while
const UNREACHABLE =
	'Get "https://api.github.com/user": dial tcp 4.225.11.201:443: connect: network is unreachable';

let out: string[];
let err: string[];
let m: Machine;
let github: FakeGitHub;
let waits: number[];
beforeEach(() => {
	out = [];
	err = [];
	waits = [];
	vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
	vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
	m = machine();
	m.writeConfig({
		tracker: { type: 'github' },
		codeHost: { type: 'github' },
		check: 'true',
		allowedCommands: ['make check']
	});
	github = new FakeGitHub('o/r', ANN);
	github.grant(ANN, 'write');
});
afterEach(() => {
	vi.restoreAllMocks();
	m.remove();
});

// The fake GitHub's gh, but the first `lost` calls fail as gh does with no route to GitHub.
const offlineFor = (lost: number): GhRunner => {
	let left = lost;
	return (args, env) => {
		if (left <= 0) return github.gh(args, env);
		left -= 1;
		return Promise.resolve(failed(UNREACHABLE));
	};
};

const run = (gh: GhRunner) =>
	runNightjar(['--once'], {
		os: { platform: 'linux', kernel: '' },
		cwd: m.root,
		env: m.env,
		gh,
		// the run lock is read, not the machine's uptime
		bootedAt: 0,
		sleep: (ms) => {
			waits.push(ms);
			return Promise.resolve();
		}
	});

const total = () => waits.reduce((a, b) => a + b, 0);

describe('a run that starts while GitHub cannot be reached', () => {
	it('waits and tries again, says so, and starts once gh gets through', async () => {
		expect(await run(offlineFor(3))).toBe(0);
		expect(out).toContain(
			'nightjar: gh could not read the signed-in user: no connection to api.github.com, trying again'
		);
		expect(waits.length).toBeGreaterThanOrEqual(3);
		expect(out.join('\n')).toContain('o/r, GitHub: ann');
	});

	it('gives up after about two minutes, and does not tell the person to sign gh in', async () => {
		expect(await run(offlineFor(Infinity))).toBe(2);
		expect(total()).toBeGreaterThanOrEqual(100_000);
		expect(total()).toBeLessThanOrEqual(130_000);
		const said = err.join('\n');
		expect(said).toContain('no connection to api.github.com');
		expect(said).not.toContain('gh auth login');
	});

	it('stops at once, with the sign-in hint, when gh is not signed in', async () => {
		github.signOut();
		expect(await run(github.gh)).toBe(2);
		expect(waits).toEqual([]);
		expect(err.join('\n')).toContain('run `gh auth login`');
	});
});
