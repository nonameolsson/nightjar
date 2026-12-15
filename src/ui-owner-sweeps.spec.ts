// The Fleet's Sweep grid on GitHub with `tracker.reach` "owner" (docs/adr/0026): each open Sweep of the owner as a grid with one row per Feature, each Feature's draft and Pull checks read from its own repo's Code host, and the release cell read from that repo's newest release/ branch. The first suite draws the grid through the run's own adapters over a fake GitHub with a repo for each, with no server, so it runs where no port may be bound; the second drives the same through `nightjar ui` and a served page, the seam `ui-owner.spec.ts` uses.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ownerSweep } from './github/fake-owner-sweep.js';
import { FakeGitHub } from './github/fake-github.js';
import { runNightjar } from './main.js';
import { recordedRepos, recordRepo } from './repo-record.js';
import { readFactory } from './status-reader.js';
import { renderPanels } from './ui.js';
import { sweepsFrom } from './ui-sweeps.js';
import { openPageTracker } from './ui-tracker.js';

let dir: string;
let home: string;
let checkout: string;
let out: string[];
let err: string[];
let stop: AbortController;
let done: Promise<number> | null;
beforeEach(() => {
	dir = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-ui-owner-sweeps-')));
	home = join(dir, 'home');
	checkout = join(dir, 'app');
	mkdirSync(home);
	mkdirSync(checkout);
	spawnSync('git', ['init', '-q'], { cwd: checkout });
	out = [];
	err = [];
	stop = new AbortController();
	done = null;
	vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
	vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
});
afterEach(async () => {
	stop.abort();
	await done;
	vi.restoreAllMocks();
	rmSync(dir, { recursive: true, force: true });
});

// the instant the grid is drawn at, and the earlier one the Features' drafts were logged at
const AT = new Date(Date.UTC(2026, 9, 30, 9, 0));
const LOGGED = new Date(Date.UTC(2026, 9, 30, 6, 0));

// The Sweep on a fake GitHub, with each repo's folder recorded as the person's run has it.
async function sweeping() {
	const github = new FakeGitHub('o/app', 'ann');
	const made = await ownerSweep(
		github,
		(repo) => join(dir, repo.split('/').at(-1) ?? repo),
		LOGGED
	);
	for (const repo of made.repos) recordRepo(home, repo);
	return github;
}

const writeConfig = (reach: 'repo' | 'owner') =>
	writeFileSync(
		join(checkout, 'factory.json'),
		JSON.stringify({
			tracker: { type: 'github', repo: 'o/app', reach },
			codeHost: { type: 'github', repo: 'o/app' },
			check: 'npm test',
			allowedCommands: ['npm test']
		})
	);

const env = () => ({ PATH: process.env.PATH, HOME: home, XDG_CONFIG_HOME: dir });

const grids = (html: string) =>
	html
		.split('<section class="sweepgrid"')
		.slice(1)
		.map((s) => s.split('</section>')[0] ?? '');
const rowsOf = (grid: string) =>
	grid
		.split('<tr data-sstate=')
		.slice(1)
		.map((r) => r.split('</tr>')[0] ?? '');
const rowOf = (grid: string, repo: string) =>
	rowsOf(grid).find((r) => r.includes(`data-repo="${repo}"`)) ?? '';
const cell = (row: string, cls: string) =>
	new RegExp(`<td class="${cls}">(.*?)</td>`, 's').exec(row)?.[1] ?? '';

// what a person reads in the grid's row of `repo`
function expectRows(grid: string): void {
	expect(rowsOf(grid)).toHaveLength(6);
	expect(rowOf(grid, 'o/app')).not.toContain('data-draft=');
	const api = rowOf(grid, 'o/api');
	expect(api).toContain('data-feature="o/api#1"');
	expect(cell(api, 'col-draft')).toContain('Draft');
	expect(cell(api, 'col-checks')).toContain('Red');
	for (const r of ['web', 'lib', 'svc', 'shop']) {
		expect(cell(rowOf(grid, `o/${r}`), 'col-draft')).toContain('Merged');
	}
	// the change is in release by the merge commit (web) or by a -x line (lib), not yet (svc), or its repo has no release branch (shop)
	expect(cell(rowOf(grid, 'o/web'), 'col-release')).toContain('In release');
	expect(cell(rowOf(grid, 'o/lib'), 'col-release')).toContain('In release');
	expect(cell(rowOf(grid, 'o/svc'), 'col-release')).toContain('Not yet');
	expect(cell(rowOf(grid, 'o/shop'), 'col-release')).toContain('No release branch');
	// a change is in release only once it merged
	expect(cell(api, 'col-release')).not.toContain('release');
}

// the GraphQL read of the open pull requests is the one POST a page makes
const writes = (github: FakeGitHub) =>
	github.calls.filter((c) => c.method !== 'GET' && c.path !== 'graphql');

// The grid as the page draws it, read through the run's own adapters.
async function drawn(github: FakeGitHub, reach: 'repo' | 'owner'): Promise<string> {
	writeConfig(reach);
	const page = await openPageTracker(checkout, env(), { gh: github.gh });
	const reads = await sweepsFrom(() => Promise.resolve(page), {
		root: checkout,
		repos: () => recordedRepos(home)
	})();
	return renderPanels(
		checkout,
		readFactory(checkout, { now: () => AT, alive: () => true }),
		undefined,
		undefined,
		false,
		undefined,
		undefined,
		{ repos: [], now: AT, sweeps: { reads, fault: null } }
	).toString();
}

describe('the Fleet’s Sweep grid drawn over the owner’s repos', () => {
	it('draws each open Sweep as a grid with a row per Feature, each repo read through its own Code host, and the release cell of each', async () => {
		const github = await sweeping();
		const all = grids(await drawn(github, 'owner'));
		expect(all).toHaveLength(1);
		expectRows(all[0] ?? '');
		// the page only reads
		expect(writes(github)).toEqual([]);
	});

	it('draws no grid without reach "owner"', async () => {
		const github = await sweeping();
		expect(grids(await drawn(github, 'repo'))).toHaveLength(0);
	});
});

describe('the Fleet’s Sweep grid with tracker.reach "owner", served', () => {
	it('shows each open Sweep as a grid, one row per Feature, with its draft, Pull checks and release cell', async () => {
		const github = await sweeping();
		writeConfig('owner');
		done = runNightjar(['ui', '--port', '0'], {
			os: { platform: 'linux', kernel: '' },
			cwd: checkout,
			env: env(),
			gh: github.gh,
			stop: stop.signal
		});
		await vi.waitFor(() =>
			expect(
				out.some((l) => l.includes('http://127.0.0.1:')),
				err.join('\n')
			).toBe(true)
		);
		const port = /127\.0\.0\.1:(\d+)/.exec(
			out.find((l) => l.includes('http://127.0.0.1:')) ?? ''
		)?.[1];
		const url = `http://127.0.0.1:${port ?? ''}`;
		// the release cell is the last the page fills in
		await vi.waitFor(
			async () => {
				const all = grids(await (await fetch(`${url}/`)).text());
				expect(cell(rowOf(all[0] ?? '', 'o/shop'), 'col-release')).toContain('No release branch');
			},
			{ timeout: 10_000 }
		);
		expectRows(grids(await (await fetch(`${url}/`)).text())[0] ?? '');
		expect(writes(github)).toEqual([]);
	});
});
