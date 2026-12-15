// One run building in many repos of a GitHub owner (docs/adr/0026), through runNightjar over a fake GitHub with a repo for each and the machine of stand-ins. Each repo is a bare git repo the machine's git reaches at its GitHub address.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeGitHub } from './github/fake-github.js';
import { machine, type Machine } from './fakes/machine.js';
import { runNightjar, type Host } from './main.js';
import { readRepos } from './run.js';

const ANN = 'ann';
const HOME_REPO = 'o/r';
const OTHER = 'o/other';
const CRITERIA = '### Acceptance criteria\n\n- [ ] it works\n';
// each repo's check and setup say which repo ran them, in a file out of every worktree
const config = (repo: string, extra: Record<string, unknown> = {}) => ({
	tracker: { type: 'github' },
	codeHost: { type: 'github' },
	check: `echo ${repo} >> "$HOME/checks.txt"`,
	setup: `echo ${repo} >> "$HOME/setups.txt"`,
	allowedCommands: ['make check'],
	...extra
});
// the Home repo's own: one run for every repo of the owner. It names its repo, as git gives origin's address rewritten to the machine's folder.
const homeConfig = (extra: Record<string, unknown> = {}) =>
	config('r', {
		tracker: { type: 'github', repo: HOME_REPO, reach: 'owner' },
		codeHost: { type: 'github', repo: HOME_REPO },
		...extra
	});

let out: string[];
let err: string[];
let m: Machine;
let github: FakeGitHub;
let env: Record<string, string>;
beforeEach(() => {
	out = [];
	err = [];
	vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
	vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
});
afterEach(() => {
	vi.restoreAllMocks();
	m.remove();
});

const git = (cwd: string, ...args: string[]) =>
	spawnSync('git', args, { cwd, env, encoding: 'utf8' });

const bareOf = (name: string) => join(m.base, 'gh', `${name}.git`);

// A bare repo on "GitHub" whose main holds `files`, and the fake GitHub's repo of that name.
function remoteRepo(name: string, files: Record<string, string>) {
	const bare = bareOf(name);
	mkdirSync(bare, { recursive: true });
	git(bare, 'init', '-q', '--bare', '-b', 'main');
	const work = join(m.base, 'seed', name);
	mkdirSync(work, { recursive: true });
	git(work, 'init', '-q', '-b', 'main');
	for (const [file, text] of Object.entries(files)) writeFileSync(join(work, file), text);
	git(work, 'add', '.');
	git(work, 'commit', '-q', '-m', 'first');
	git(work, 'push', '-q', bare, 'main');
}

const json = (value: unknown) => JSON.stringify(value, null, '\t');

// The Home repo o/r, checked out at the machine's root, with `home` as its factory.json, and o/other beside it with `otherFiles` committed; o/third has none. The person's config.json holds `person`.
function world(
	otherFiles: Record<string, string> = { 'factory.json': json(config('other')) },
	person: Record<string, unknown> = {},
	home: Record<string, unknown> = homeConfig()
) {
	m = machine();
	env = { ...m.env, PATH: `${m.env.PATH ?? ''}:${process.env.PATH ?? ''}` };
	// git reaches each repo's GitHub address, in either form, in a folder of the machine's, and commits as a test author
	writeFileSync(
		join(m.base, 'gitconfig'),
		`[user]\n\tname = Test\n\temail = test@example.com\n[url "${join(m.base, 'gh')}/"]\n\tinsteadOf = git@github.com:o/\n\tinsteadOf = https://github.com/o/\n`
	);
	const personConfig = join(env.HOME ?? '', '.config', 'nightjar', 'config.json');
	mkdirSync(join(personConfig, '..'), { recursive: true });
	writeFileSync(personConfig, json(person));
	github = new FakeGitHub(HOME_REPO, ANN);
	github.other(OTHER);
	github.other('o/third');
	remoteRepo('r', { 'factory.json': json(home), '.gitignore': '.factory/\n' });
	remoteRepo('other', { 'README.md': 'other\n', ...otherFiles });
	remoteRepo('third', { 'README.md': 'third\n' });
	// the Home repo's checkout, as a clone leaves it; its origin is git@github.com:o/r.git
	git(m.root, 'fetch', '-q', 'origin');
	git(m.root, 'checkout', '-q', '-B', 'main', 'origin/main');
	git(m.root, 'remote', 'set-head', 'origin', 'main');
}

// A Feature of Ann's with the Go and one Ticket, in the repo `on` is, whose body is `body`; gives its number. The Ticket is the next number.
function feature(on: FakeGitHub, title: string, body: string): number {
	const id = on.issue({
		title,
		body,
		state: 'open',
		labels: ['factory-go'],
		assignees: [ANN]
	});
	const ticket = on.issue({
		title: `Build ${title}`,
		body: CRITERIA,
		state: 'open',
		labels: ['ready-for-agent'],
		assignees: []
	});
	on.addSubIssue(id, ticket);
	return id;
}

const run = (argv: string[], more: Partial<Host> = {}) =>
	runNightjar(argv, {
		os: { platform: 'linux', kernel: '' },
		cwd: m.root,
		env,
		gh: github.gh,
		// the machine started before any run lock a spec leaves, so the lock is read, not the machine's uptime
		bootedAt: 0,
		...more
	});
// a fixed moment for a spec that counts the day's spend, so no run crosses midnight
const NOON = new Date('2026-05-01T12:00:00');

const home = () => env.HOME ?? '';
const clone = (name: string) => join(home(), '.nightjar', 'repos', ...name.split('/'));
const lines = (file: string) =>
	existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').filter(Boolean) : [];
// whether the bare repo on "GitHub" holds the branch
const pushed = (repo: string, branch: string) =>
	git(bareOf(repo), 'rev-parse', '--verify', '--quiet', branch).status === 0;
const draftsOn = (repo: string) =>
	github.calls.filter((c) => c.method === 'POST' && c.path === `repos/${repo}/pulls`);
// the body the repo's draft was last given: opened with, or edited to
const draftBody = (repo: string): string => {
	const written = github.calls.filter(
		(c) =>
			new RegExp(`^repos/${repo}/pulls(?:/\\d+)?$`).test(c.path) &&
			(c.method === 'POST' || c.method === 'PATCH') &&
			typeof c.fields.body === 'string'
	);
	const body = written.at(-1)?.fields.body;
	return typeof body === 'string' ? body : '';
};
const sessions = () =>
	m
		.calls('claude')
		.split('\n')
		.filter((l) => l.startsWith('-p '));

describe('a run with tracker.reach "owner"', () => {
	it('creates no label in any repo: `nightjar init` makes them', async () => {
		world();
		feature(github.other(OTHER), 'One escape', 'Some words about it.');
		expect(await run(['--once'])).toBe(0);
		// POST repos/o/other/labels makes a label; repos/o/other/issues/1/labels puts one on an issue
		const made = github.calls.filter(
			(c) => c.method === 'POST' && /^repos\/[^/]+\/[^/]+\/labels$/.test(c.path)
		);
		expect(made).toEqual([]);
	});

	it('builds a Feature with the Go in another repo of the owner in that repo: fetched, set up, checked and drafted there', async () => {
		world();
		const other = github.other(OTHER);
		const id = feature(other, 'One escape', 'Some words about it.');
		expect(await run(['--once'])).toBe(0);
		expect(err).toEqual([]);
		expect(out).toContain(`nightjar: ${OTHER}#${String(id)} builds in ${OTHER}`);

		// fetched into ~/.nightjar/, and its branch cut in a worktree of that clone
		expect(existsSync(join(clone(OTHER), '.git'))).toBe(true);
		expect(pushed('other', 'factory/o-other-1-one-escape')).toBe(true);
		expect(pushed('r', 'factory/o-other-1-one-escape')).toBe(false);
		// the repo's own setup and check, never the Home repo's
		expect(lines(join(home(), 'setups.txt'))).toEqual(['other']);
		expect(lines(join(home(), 'checks.txt'))).toContain('other');
		expect(lines(join(home(), 'checks.txt'))).not.toContain('r');
		// the draft is opened on that repo, and closes its Ticket there as #N
		expect(draftsOn(OTHER)).toHaveLength(1);
		expect(draftsOn(HOME_REPO)).toHaveLength(0);
		expect(draftBody(OTHER)).toContain('Closes #2');
		expect(draftBody(OTHER)).not.toContain(`${OTHER}#2`);
		// its Signals are on the issue where it lives
		expect(other.labelsOf(id)).not.toContain('factory-go');
		expect(readRepos(home())).toEqual([
			{ name: HOME_REPO, root: m.root },
			{ name: OTHER, root: clone(OTHER) }
		]);
	});

	it('builds a Feature whose Repo line names another repo of the owner in that repo, naming its Home repo Ticket owner/repo#N', async () => {
		world();
		const id = feature(github, 'One escape', '**Repo:** other');
		expect(await run(['--once'])).toBe(0);
		expect(err).toEqual([]);
		expect(out).toContain(`nightjar: #${String(id)} builds in ${OTHER}`);
		expect(pushed('other', 'factory/1-one-escape')).toBe(true);
		expect(draftsOn(OTHER)).toHaveLength(1);
		expect(draftsOn(HOME_REPO)).toHaveLength(0);
		expect(draftBody(OTHER)).toContain(`Closes ${HOME_REPO}#2`);
		expect(github.labelsOf(id)).not.toContain('factory-go');
	});

	it('builds a Feature of the Home repo with no Repo line in the Home repo, beside one of another repo, each once', async () => {
		world(undefined, { parallel: 2 });
		const own = feature(github, 'Home one', 'Some words about it.');
		feature(github.other(OTHER), 'Other one', 'Some words about it.');
		expect(await run(['--once'])).toBe(0);
		expect(draftsOn(HOME_REPO)).toHaveLength(1);
		expect(draftsOn(OTHER)).toHaveLength(1);
		expect(draftBody(HOME_REPO)).toContain('Closes #2');
		expect(pushed('r', `factory/${String(own)}-home-one`)).toBe(true);
		expect(pushed('other', 'factory/o-other-1-other-one')).toBe(true);
		expect(lines(join(home(), 'checks.txt'))).toEqual(expect.arrayContaining(['r', 'other']));
	});

	it('skips a Feature whose Repo line names a repo of another owner, naming both, and builds nothing', async () => {
		world();
		const id = feature(github, 'One escape', '**Repo:** p/elsewhere');
		expect(await run(['--once'])).toBe(0);
		expect(out).toContain(
			`nightjar: skipped #${String(id)} One escape: its \`**Repo:**\` line names \`p/elsewhere\`, which is not a repo of \`o\`, the owner this run builds in`
		);
		expect(github.labelsOf(id)).toEqual(['factory-go']);
		expect(sessions()).toEqual([]);
		expect(github.calls.some((c) => c.path.startsWith('repos/p/'))).toBe(false);
	});

	it('hands back a Feature that lives in a repo with no committed factory.json, with needs info and the reason, and builds nothing', async () => {
		world();
		const third = github.other('o/third');
		const id = feature(third, 'One escape', 'Some words about it.');
		expect(await run(['--once'])).toBe(0);
		expect(third.labelsOf(id)).toContain('needs-info');
		expect(third.labelsOf(id)).not.toContain('factory-go');
		expect(third.said(id).join('\n')).toContain(
			'Nightjar built nothing: its repo `o/third` has no committed factory.json'
		);
		expect(sessions()).toEqual([]);
		expect(draftsOn('o/third')).toHaveLength(0);
		expect(readRepos(home()).map((r) => r.name)).toEqual([HOME_REPO]);
	});

	it.each([
		['other Signal names', { signals: { go: 'build-it' } }, 'names the go Signal `build-it`'],
		[
			'a Tracker of another owner',
			{ tracker: { type: 'github', repo: 'p/issues' } },
			'tracker.repo names the owner `p`, and the run builds in the repos of `o`'
		],
		[
			'a Code host other than the repo itself',
			{ codeHost: { type: 'github', repo: 'o/r' } },
			'codeHost names `o/r`, not this repo'
		],
		[
			'another Tracker type',
			{
				tracker: {
					type: 'azure-devops',
					organization: 'contoso',
					project: 'Fabrikam',
					featureType: 'Product Backlog Item'
				}
			},
			'names the Tracker `azure-devops`'
		]
	])(
		'hands back a Feature whose repo’s factory.json has %s, with the reason',
		async (_name, extra, named) => {
			world({ 'factory.json': json(config('other', extra)) });
			const other = github.other(OTHER);
			const id = feature(other, 'One escape', 'Some words about it.');
			expect(await run(['--once'])).toBe(0);
			expect(other.labelsOf(id)).toContain('needs-info');
			const said = other.said(id).join('\n');
			expect(said).toContain(
				`its repo \`${OTHER}\` does not agree with the Home repo \`${HOME_REPO}\`:`
			);
			expect(said).toContain(named);
			expect(sessions()).toEqual([]);
			expect(draftsOn(OTHER)).toHaveLength(0);
		}
	);

	it('builds a repo whose own tracker.repo names another repo of the owner and whose reach is its own', async () => {
		world({
			'factory.json': json(
				config('other', { tracker: { type: 'github', repo: 'o/issues', reach: 'repo' } })
			)
		});
		feature(github.other(OTHER), 'One escape', 'Some words about it.');
		expect(await run(['--once'])).toBe(0);
		expect(draftsOn(OTHER)).toHaveLength(1);
	});

	it("trusts a comment by write access to the repo the issue lives in, not the Home repo's, when trusted is not set", async () => {
		world();
		const other = github.other(OTHER);
		const id = feature(other, 'One escape', 'Some words about it.');
		other.grant('bob', 'write');
		other.say(id, 'bob', 'Use the new helper.');
		expect(await run(['--once'])).toBe(0);
		const asked = github.calls
			.filter((c) => c.path.endsWith('/collaborators/bob/permission'))
			.map((c) => c.path);
		expect(asked).toContain(`repos/${OTHER}/collaborators/bob/permission`);
		expect(asked).not.toContain(`repos/${HOME_REPO}/collaborators/bob/permission`);
	});

	it("trusts by the Home repo's trusted list in every repo when it is set", async () => {
		world(undefined, {}, homeConfig({ trusted: ['ann'] }));
		// the repo agrees with the Home repo's trusted list, as it must
		writeFileSync(
			join(m.base, 'seed', 'other', 'factory.json'),
			json(config('other', { trusted: ['ann'] }))
		);
		git(join(m.base, 'seed', 'other'), 'commit', '-q', '-am', 'trusted');
		git(join(m.base, 'seed', 'other'), 'push', '-q', bareOf('other'), 'main');
		const other = github.other(OTHER);
		const id = feature(other, 'One escape', 'Some words about it.');
		other.grant('bob', 'write');
		other.say(id, 'bob', 'Use the new helper.');
		expect(await run(['--once'])).toBe(0);
		expect(draftsOn(OTHER)).toHaveLength(1);
		expect(github.calls.some((c) => c.path.endsWith('/collaborators/bob/permission'))).toBe(false);
	});

	it('holds one dailyUsd across every repo of the owner: the day another repo spent leaves no room for a Session in the Home repo', async () => {
		world(undefined, { dailyUsd: 5 });
		const ledger = join(clone(OTHER), '.factory', 'runs.jsonl');
		mkdirSync(join(ledger, '..'), { recursive: true });
		writeFileSync(
			ledger,
			`${JSON.stringify({ at: NOON.toISOString(), repo: OTHER, feature: `${OTHER}#9`, ticket: `${OTHER}#10`, branch: 'factory/o-other-9-x', step: 'build', session: 's', costUsd: 5, outcome: 'built' })}\n`
		);
		mkdirSync(join(home(), '.nightjar'), { recursive: true });
		writeFileSync(
			join(home(), '.nightjar', 'repos.json'),
			json({ repos: [{ name: OTHER, root: clone(OTHER) }] })
		);
		const id = feature(github, 'One escape', 'Some words about it.');
		expect(await run(['--once'], { now: () => NOON })).toBe(1);
		expect(out.join('\n')).toMatch(/Your daily limit for this repo, \$5\.00, was reached/);
		expect(sessions()).toEqual([]);
		expect(github.labelsOf(id)).toContain('factory-go');
		expect(draftsOn(HOME_REPO)).toHaveLength(0);
	});

	it('holds one usage-limit pause across every repo of the owner: the limit met in another repo’s Session keeps every Slot from taking a Home repo Feature until it resets', async () => {
		// the Home repo's check waits while the spec holds it, so its Build is still in its Slot when the other repo's Session meets the limit, however slow the machine
		world(
			undefined,
			{ parallel: 2 },
			homeConfig({
				check: 'echo r >> "$HOME/checks.txt"\nwhile [ -e "$HOME/hold" ]; do sleep 0.05; done'
			})
		);
		const hold = join(home(), 'hold');
		writeFileSync(hold, '');
		const resetsAt = NOON.getTime() / 1000 + 3600;
		env = { ...env, FAKE_CLAUDE_LIMITED_IN: '/other-', FAKE_CLAUDE_RESETS_AT: String(resetsAt) };
		const other = github.other(OTHER);
		const limited = feature(other, 'One escape', 'Some words about it.');
		const first = feature(github, 'Two escapes', 'Some words about it.');
		const later = feature(github, 'Three escapes', 'Some words about it.');
		// the run waits out the pause on this sleep, until the spec ends the run; any other wait is short
		const PAUSE_MS = 3_600_000;
		let pausing = false;
		const sleep = (ms: number, signal?: AbortSignal) =>
			new Promise<void>((done) => {
				if (ms !== PAUSE_MS) {
					setTimeout(done, Math.min(ms, 20));
					return;
				}
				pausing = true;
				if (signal?.aborted === true) done();
				signal?.addEventListener('abort', () => done(), { once: true });
			});
		const stopRun = new AbortController();
		const running = run(['--watch'], { now: () => NOON, sleep, stopRun: stopRun.signal });
		await vi.waitFor(
			() => {
				expect(pausing).toBe(true);
			},
			{ timeout: 50_000, interval: 50 }
		);
		// the pause began while the Home repo's Build held its Slot: let that Build end, and its Slot, now free, takes nothing
		rmSync(hold);
		await vi.waitFor(
			() => {
				expect(draftsOn(HOME_REPO)).toHaveLength(1);
			},
			{ timeout: 50_000, interval: 50 }
		);
		const before = sessions().length;
		// the pause lasts until the spec ends the run, so every Slot's chance to take a Home repo Feature has come and gone by the time the run returns
		stopRun.abort();
		await running;

		expect(sessions()).toHaveLength(before);
		expect(github.labelsOf(later)).toEqual(['factory-go']);
		expect(pushed('r', `factory/${String(later)}-three-escapes`)).toBe(false);
		expect(pushed('r', `factory/${String(first)}-two-escapes`)).toBe(true);
		expect(draftsOn(OTHER)).toHaveLength(0);
		expect(other.labelsOf(limited)).toContain('factory-go');
		expect(out.join('\n')).toMatch(/usage limit was reached/);
	});
});

describe('a run with tracker.reach "repo"', () => {
	it('lists the Home repo alone and builds nothing of another repo', async () => {
		world(
			undefined,
			{},
			homeConfig({ tracker: { type: 'github', repo: HOME_REPO, reach: 'repo' } })
		);
		feature(github.other(OTHER), 'One escape', 'Some words about it.');
		expect(await run(['--once'])).toBe(0);
		expect(draftsOn(OTHER)).toHaveLength(0);
		expect(github.calls.some((c) => c.path === 'issues')).toBe(false);
		expect(existsSync(clone(OTHER))).toBe(false);
	});
});
