// One run building in two repos (docs/adr/0022), through runNightjar over a fake Azure DevOps and the machine of stand-ins. Each repo is a bare git repo the machine's git reaches at its Azure Repos address.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { AzureDevOpsApi } from './azure-devops/api.js';
import { AzureReposCodeHost } from './azure-devops/code-host.js';
import { FakeAzureDevOps } from './azure-devops/fake-azure-devops.js';
import { machine, type Machine } from './fakes/machine.js';
import { fileLogbook } from './logbook.js';
import { runNightjar, type Host } from './main.js';
import { readRepos, readRun } from './run.js';
import { readStatus, statusPath } from './status.js';
import { requestStop } from './stop-request.js';

// A spec turns this on to leave no block of ports free, as a machine whose every block another run holds would. Otherwise every port reads as free, so no spec binds a real one.
const noBlockFree = vi.hoisted(() => ({ on: false }));
vi.mock('./ports.js', async (importOriginal) => {
	const real = await importOriginal<typeof import('./ports.js')>();
	return {
		...real,
		leasePorts: (options: Parameters<typeof real.leasePorts>[0]) =>
			noBlockFree.on
				? Promise.resolve(null)
				: real.leasePorts({ free: () => Promise.resolve(true), ...options })
	};
});

const ANN = 'ann@contoso.com';
const HOME_REPO = 'contoso/Fabrikam/fabrikam-app';
const OTHER = 'contoso/Fabrikam/other-app';
const CRITERIA = '### Acceptance criteria\n\n- [ ] it works\n';
const AT = 'https://dev.azure.com/contoso/Fabrikam/_git/';
const TRACKER = {
	type: 'azure-devops',
	organization: 'contoso',
	project: 'Fabrikam',
	featureType: 'Product Backlog Item'
};
// each repo's check and setup say which repo ran them, in a file out of every worktree
const config = (repo: string, extra: Record<string, unknown> = {}) => ({
	tracker: TRACKER,
	codeHost: { type: 'azure-devops', organization: 'contoso', project: 'Fabrikam', repo },
	check: `echo ${repo} >> "$HOME/checks.txt"`,
	setup: `echo ${repo} >> "$HOME/setups.txt"`,
	allowedCommands: ['make check'],
	...extra
});

let out: string[];
let err: string[];
let m: Machine;
let ado: FakeAzureDevOps;
let env: Record<string, string>;
beforeEach(() => {
	out = [];
	err = [];
	noBlockFree.on = false;
	vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
	vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
});
afterEach(() => {
	vi.restoreAllMocks();
	m.remove();
});

const git = (cwd: string, ...args: string[]) =>
	spawnSync('git', args, { cwd, env, encoding: 'utf8' });

// A bare repo on "Azure Repos" whose main holds `files`.
function remoteRepo(name: string, files: Record<string, string>) {
	const bare = join(m.base, 'ado', name);
	mkdirSync(bare, { recursive: true });
	git(bare, 'init', '-q', '--bare', '-b', 'main');
	const work = join(m.base, 'seed', name);
	mkdirSync(work, { recursive: true });
	git(work, 'init', '-q', '-b', 'main');
	for (const [file, text] of Object.entries(files)) writeFileSync(join(work, file), text);
	git(work, 'add', '.');
	git(work, 'commit', '-q', '-m', 'first');
	git(work, 'push', '-q', bare, 'main');
	ado.repository(name);
}

const json = (value: unknown) => JSON.stringify(value, null, '\t');

// The Home repo fabrikam-app, checked out at the machine's root, with `homeConfig` in its factory.json, and other-app beside it with `otherFiles` committed; the person's config.json holds `person`.
function world(
	otherFiles: Record<string, string> = { 'factory.json': json(config('other-app')) },
	person: Record<string, unknown> = {},
	homeConfig: Record<string, unknown> = {}
) {
	m = machine();
	env = { ...m.env, PATH: `${m.env.PATH ?? ''}:${process.env.PATH ?? ''}` };
	// git reaches each repo's Azure Repos address in a folder of the machine's, and commits as a test author
	writeFileSync(
		join(m.base, 'gitconfig'),
		`[user]\n\tname = Test\n\temail = test@example.com\n[url "${join(m.base, 'ado')}/"]\n\tinsteadOf = ${AT}\n`
	);
	const personConfig = join(env.HOME ?? '', '.config', 'nightjar', 'config.json');
	mkdirSync(join(personConfig, '..'), { recursive: true });
	writeFileSync(personConfig, json(person));
	ado = new FakeAzureDevOps('contoso', 'Fabrikam', ANN);
	remoteRepo('fabrikam-app', {
		'factory.json': json(config('fabrikam-app', homeConfig)),
		'.gitignore': '.factory/\n'
	});
	remoteRepo('other-app', { 'README.md': 'other\n', ...otherFiles });
	remoteRepo('third-app', { 'README.md': 'third\n' });
	// the Home repo's checkout, as a clone leaves it
	git(m.root, 'remote', 'set-url', 'origin', `${AT}fabrikam-app`);
	git(m.root, 'fetch', '-q', 'origin');
	git(m.root, 'checkout', '-q', '-B', 'main', 'origin/main');
	git(m.root, 'remote', 'set-head', 'origin', 'main');
}

// A Feature of Ann's with the Go and one Ticket, whose body is `body`; gives its id.
function feature(title: string, body: string): number {
	const id = ado.workItem({
		type: 'Product Backlog Item',
		title,
		description: body,
		assignedTo: ANN,
		tags: ['factory-go']
	});
	const ticket = ado.workItem({
		type: 'Task',
		title: `Build ${title}`,
		description: CRITERIA,
		tags: ['ready-for-agent']
	});
	ado.addChild(id, ticket);
	return id;
}

const run = (argv: string[], more: Partial<Host> = {}) =>
	runNightjar(argv, {
		os: { platform: 'linux', kernel: '' },
		cwd: m.root,
		env,
		request: ado.request,
		bootedAt: 0,
		...more
	});
// a fixed moment for a spec that counts the day's spend, so no run crosses midnight
const NOON = new Date('2026-05-01T12:00:00');

const home = () => env.HOME ?? '';
const clone = (name: string) => join(home(), '.nightjar', 'repos', ...name.split('/'));
const lines = (file: string) =>
	existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').filter(Boolean) : [];
// whether the bare repo on "Azure Repos" holds the branch
const pushed = (repo: string, branch: string) =>
	git(join(m.base, 'ado', repo), 'rev-parse', '--verify', '--quiet', branch).status === 0;
const draftsOn = (repo: string) =>
	ado.asked.filter(
		(c) => c.method === 'POST' && new RegExp(`repositories/${repo}/pullrequests\\?`).test(c.url)
	);
const commented = () =>
	ado.asked
		.filter((c) => /comments/.test(c.url) && c.method !== 'GET')
		.map((c) => (typeof c.body === 'string' ? c.body : JSON.stringify(c.body)))
		.join('\n');
const sessions = () =>
	m
		.calls('claude')
		.split('\n')
		.filter((l) => l.startsWith('-p '));

describe('a run started in its Home repo', () => {
	it('builds a Feature that names another repo of its project there: fetched, set up, checked and drafted on that repo', async () => {
		world();
		const id = feature('One escape', '**Repo:** other-app');
		expect(await run(['--once'])).toBe(0);
		expect(err).toEqual([]);
		expect(out).toContain(`nightjar: #${String(id)} builds in ${OTHER}`);

		// fetched into ~/.nightjar/, and its branch cut in a worktree of that clone
		expect(existsSync(join(clone(OTHER), '.git'))).toBe(true);
		expect(pushed('other-app', 'factory/1-one-escape')).toBe(true);
		expect(pushed('fabrikam-app', 'factory/1-one-escape')).toBe(false);
		// the repo's own setup and check, never the Home repo's
		expect(lines(join(home(), 'setups.txt'))).toEqual(['other-app']);
		expect(lines(join(home(), 'checks.txt'))).toContain('other-app');
		expect(lines(join(home(), 'checks.txt'))).not.toContain('fabrikam-app');
		// the draft pull request is opened on that repo
		expect(draftsOn('other-app')).toHaveLength(1);
		expect(draftsOn('fabrikam-app')).toHaveLength(0);

		// its ledger, Logbook and status sit in the clone, which the record names beside the Home repo
		expect(lines(join(clone(OTHER), '.factory', 'runs.jsonl')).length).toBeGreaterThan(0);
		expect(existsSync(join(clone(OTHER), '.factory', 'logbook', `${String(id)}.jsonl`))).toBe(true);
		expect(existsSync(join(m.root, '.factory', 'runs.jsonl'))).toBe(false);
		expect(readRepos(home())).toEqual([
			{ name: HOME_REPO, root: m.root },
			{ name: OTHER, root: clone(OTHER) }
		]);
		const other = readRun(clone(OTHER));
		expect(other.supported && other.completed).toMatchObject([
			{ feature: { id: String(id) }, outcome: { kind: 'pull' } }
		]);
		// the clone is the run's own: its files stay out of git
		expect(git(clone(OTHER), 'status', '--porcelain').stdout.trim()).toBe('');
	});

	it('fetches the repo again for its next Feature, so a factory.json committed since is the one read', async () => {
		world();
		feature('One escape', '**Repo:** other-app');
		expect(await run(['--once'])).toBe(0);
		// other-app's check changes on Azure Repos
		const seed = join(m.base, 'seed', 'other-app');
		writeFileSync(
			join(seed, 'factory.json'),
			json(config('other-app', { check: 'echo changed >> "$HOME/checks.txt"' }))
		);
		git(seed, 'commit', '-q', '-am', 'a new check');
		git(seed, 'push', '-q', join(m.base, 'ado', 'other-app'), 'main');
		feature('Two escapes', '**Repo:** Fabrikam/other-app');
		expect(await run(['--once'])).toBe(0);
		expect(lines(join(home(), 'checks.txt'))).toContain('changed');
		expect(draftsOn('other-app')).toHaveLength(2);
	});

	it('hands back a Feature whose repo has no committed factory.json, with needs info and the reason, and builds nothing', async () => {
		world();
		const id = feature('One escape', '**Repo:** third-app');
		expect(await run(['--once'])).toBe(0);
		expect(ado.tagsOf(id)).toContain('needs-info');
		expect(ado.tagsOf(id)).not.toContain('factory-go');
		expect(commented()).toContain(
			'Nightjar built nothing: its repo `contoso/Fabrikam/third-app` has no committed factory.json'
		);
		expect(sessions()).toEqual([]);
		expect(pushed('third-app', 'factory/1-one-escape')).toBe(false);
		expect(draftsOn('third-app')).toHaveLength(0);
		// a repo that cannot be built is not one the run builds in
		expect(readRepos(home()).map((r) => r.name)).toEqual([HOME_REPO]);
	});

	it.each([
		['another project', { tracker: { ...TRACKER, project: 'Tailspin' } }, 'the project `Tailspin`'],
		[
			'another organization',
			{ tracker: { ...TRACKER, organization: 'adatum' } },
			'the organization `adatum`'
		],
		['other Signal names', { signals: { go: 'build-it' } }, 'the go Signal `build-it`']
	])(
		'hands back a Feature whose repo’s factory.json names %s than the Home repo’s, with the reason',
		async (_name, extra, named) => {
			world({ 'factory.json': json(config('other-app', extra)) });
			const id = feature('One escape', '**Repo:** other-app');
			expect(await run(['--once'])).toBe(0);
			expect(ado.tagsOf(id)).toContain('needs-info');
			expect(commented()).toContain(
				`its repo \`${OTHER}\` does not agree with the Home repo \`${HOME_REPO}\`: its factory.json names ${named}`
			);
			expect(sessions()).toEqual([]);
			expect(draftsOn('other-app')).toHaveLength(0);
		}
	);

	it('skips a Feature with no Repo line, with the reason, once it builds in more than one repo', async () => {
		world();
		const lone = feature('No line', 'Some words about it.');
		feature('One escape', '**Repo:** other-app');
		expect(await run(['--once'])).toBe(0);
		expect(out).toContain(
			`nightjar: skipped #${String(lone)} No line: it has no \`**Repo:**\` line, and this run builds in more than one repo, so it does not guess which`
		);
		expect(ado.tagsOf(lone)).toEqual(['factory-go']);
		expect(draftsOn('fabrikam-app')).toHaveLength(0);
		expect(draftsOn('other-app')).toHaveLength(1);
	});

	it('builds a Feature with no Repo line in its Home repo, as before, while it builds in that one alone', async () => {
		world();
		feature('One escape', 'Some words about it.');
		expect(await run(['--once'])).toBe(0);
		expect(draftsOn('fabrikam-app')).toHaveLength(1);
		expect(lines(join(home(), 'checks.txt'))).toContain('fabrikam-app');
		expect(existsSync(clone(OTHER))).toBe(false);
	});

	it('builds a Feature with no Repo line in its Home repo even when repos.json records another repo of the project', async () => {
		world();
		mkdirSync(join(home(), '.nightjar'), { recursive: true });
		writeFileSync(
			join(home(), '.nightjar', 'repos.json'),
			json({ repos: [{ name: OTHER, root: clone(OTHER) }] })
		);
		feature('One escape', 'Some words about it.');
		expect(await run(['--once'])).toBe(0);
		expect(out.join('\n')).not.toContain('does not guess which');
		expect(draftsOn('fabrikam-app')).toHaveLength(1);
	});

	it('builds Features with no Repo line again on the next pass, once the Feature that named another repo is done', async () => {
		world();
		const lone = feature('No line', 'Some words about it.');
		feature('One escape', '**Repo:** other-app');
		expect(await run(['--once'])).toBe(0);
		expect(ado.tagsOf(lone)).toEqual(['factory-go']);
		expect(draftsOn('fabrikam-app')).toHaveLength(0);
		// other-app's Feature is built, so no Feature the run holds names another repo, though repos.json records one
		expect(readRepos(home()).map((r) => r.name)).toContain(OTHER);
		expect(await run(['--once'])).toBe(0);
		expect(draftsOn('fabrikam-app')).toHaveLength(1);
	});

	it('holds one dailyUsd across every repo: the day another repo spent leaves no room for a Session in the Home repo', async () => {
		world(undefined, { dailyUsd: 5 });
		// a run before spent the day's limit in other-app, which the record names
		const ledger = join(clone(OTHER), '.factory', 'runs.jsonl');
		mkdirSync(join(ledger, '..'), { recursive: true });
		writeFileSync(
			ledger,
			`${JSON.stringify({ at: NOON.toISOString(), repo: OTHER, feature: '9', ticket: '10', branch: 'factory/9-x', step: 'build', session: 's', costUsd: 5, outcome: 'built' })}\n`
		);
		mkdirSync(join(home(), '.nightjar'), { recursive: true });
		writeFileSync(
			join(home(), '.nightjar', 'repos.json'),
			json({ repos: [{ name: OTHER, root: clone(OTHER) }] })
		);
		const id = feature('One escape', `**Repo:** ${HOME_REPO}`);
		expect(await run(['--once'], { now: () => NOON })).toBe(1);
		expect(out.join('\n')).toMatch(/Your daily limit for this repo, \$5\.00, was reached/);
		expect(sessions()).toEqual([]);
		expect(ado.tagsOf(id)).toContain('factory-go');
		expect(draftsOn('fabrikam-app')).toHaveLength(0);
	});

	it('holds one usage-limit pause across every repo: the limit met in another repo’s Session keeps every Slot from taking a Home repo Feature until it resets', async () => {
		// the Home repo's check runs a while, so its Build is still in its Slot when the other repo's Session meets the limit
		world(
			undefined,
			{ parallel: 2 },
			{ check: 'echo fabrikam-app >> "$HOME/checks.txt"\nsleep 2' }
		);
		const resetsAt = NOON.getTime() / 1000 + 3600;
		env = {
			...env,
			FAKE_CLAUDE_LIMITED_IN: '/other-app-',
			FAKE_CLAUDE_RESETS_AT: String(resetsAt)
		};
		const limited = feature('One escape', '**Repo:** other-app');
		const first = feature('Two escapes', `**Repo:** ${HOME_REPO}`);
		const later = feature('Three escapes', `**Repo:** ${HOME_REPO}`);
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
		const running = run(['--watch'], {
			now: () => NOON,
			sleep,
			stopRun: stopRun.signal
		});
		await vi.waitFor(
			() => {
				expect(pausing).toBe(true);
			},
			{ timeout: 50_000, interval: 50 }
		);
		// the Home repo's Build already in its Slot ends, and its Slot, now free, takes nothing
		await vi.waitFor(
			() => {
				expect(draftsOn('fabrikam-app')).toHaveLength(1);
			},
			{ timeout: 50_000, interval: 50 }
		);
		const before = sessions().length;
		await new Promise((done) => setTimeout(done, 300));
		expect(sessions()).toHaveLength(before);
		expect(ado.tagsOf(later)).toEqual(['factory-go']);
		expect(pushed('fabrikam-app', `factory/${String(later)}-three-escapes`)).toBe(false);
		stopRun.abort();
		await running;

		expect(pushed('fabrikam-app', `factory/${String(first)}-two-escapes`)).toBe(true);
		expect(draftsOn('other-app')).toHaveLength(0);
		expect(ado.tagsOf(limited)).toContain('factory-go');
		expect(out.join('\n')).toMatch(/usage limit was reached/);
	});

	it('builds two Features whose Repo lines differ only in case in one clone under one record and one ledger name, as Azure Repos spells the repo', async () => {
		world();
		const first = feature('One escape', '**Repo:** Other-App');
		feature('Two escapes', '**Repo:** fabrikam/OTHER-APP');
		expect(await run(['--once'])).toBe(0);
		expect(await run(['--once'])).toBe(0);
		expect(err).toEqual([]);
		expect(out).toContain(`nightjar: #${String(first)} builds in ${OTHER}`);
		expect(draftsOn('other-app')).toHaveLength(2);
		// one clone, named as Azure Repos names the repo, whatever case the lines used
		expect(readdirSync(join(home(), '.nightjar', 'repos', 'contoso', 'Fabrikam'))).toEqual([
			'other-app'
		]);
		expect(readRepos(home())).toEqual([
			{ name: HOME_REPO, root: m.root },
			{ name: OTHER, root: clone(OTHER) }
		]);
		const named = lines(join(clone(OTHER), '.factory', 'runs.jsonl')).map(
			(l) => z.looseObject({ repo: z.string() }).parse(JSON.parse(l)).repo
		);
		expect(named.length).toBeGreaterThan(0);
		expect(new Set(named)).toEqual(new Set([OTHER]));
	});

	it('hands back a Feature whose Repo line names a repo Azure Repos does not have, with the reason, and fetches nothing', async () => {
		world();
		const id = feature('One escape', '**Repo:** missing-app');
		expect(await run(['--once'])).toBe(0);
		expect(ado.tagsOf(id)).toContain('needs-info');
		expect(ado.tagsOf(id)).not.toContain('factory-go');
		expect(commented()).toContain(
			'Nightjar built nothing: its `**Repo:**` line names `contoso/Fabrikam/missing-app`, and Azure Repos has no repo `missing-app` in `contoso/Fabrikam`'
		);
		expect(sessions()).toEqual([]);
		expect(existsSync(join(home(), '.nightjar', 'repos', 'contoso', 'Fabrikam'))).toBe(false);
		expect(readRepos(home()).map((r) => r.name)).toEqual([HOME_REPO]);
	});

	it('builds a Feature of each repo in two Slots at once, each Feature once', async () => {
		world(undefined, { parallel: 2 });
		feature('One escape', '**Repo:** other-app');
		feature('Two escapes', `**Repo:** ${HOME_REPO}`);
		expect(await run(['--once'])).toBe(0);
		expect(draftsOn('other-app')).toHaveLength(1);
		expect(draftsOn('fabrikam-app')).toHaveLength(1);
		// each Feature built once, on its own repo alone: it was in one Slot
		const subjects = (repo: string, branch: string) =>
			git(join(m.base, 'ado', repo), 'log', '--format=%s', branch)
				.stdout.trim()
				.split('\n');
		expect(
			subjects('other-app', 'factory/1-one-escape').filter((s) => s.startsWith('Build One'))
		).toHaveLength(1);
		expect(
			subjects('fabrikam-app', 'factory/3-two-escapes').filter((s) => s.startsWith('Build Two'))
		).toHaveLength(1);
		expect(pushed('fabrikam-app', 'factory/1-one-escape')).toBe(false);
		expect(pushed('other-app', 'factory/3-two-escapes')).toBe(false);
	});
});

// The run's Turns (docs/adr/0069): one line for the machine, over every Slot and every repo.
describe('the checks of a run with one Turn', () => {
	// says when the check starts and ends, and holds its Turn until the spec writes the file `free`
	const holding = (repo: string) =>
		`echo "start ${repo}" >> "$HOME/checks.txt"; while [ ! -e "$HOME/free" ]; do sleep 0.05; done; echo "end ${repo}" >> "$HOME/checks.txt"`;
	const checks = () => lines(join(home(), 'checks.txt'));
	const free = () => writeFileSync(join(home(), 'free'), '');
	const until = (held: () => void) => vi.waitFor(held, { timeout: 50_000, interval: 50 });
	// the run's own word that a second check is in line, so no spec guesses how long to wait before it says none started
	const secondWaits = () =>
		until(() =>
			expect(out.some((l) => l.endsWith(': Waiting to run the check, next in line'))).toBe(true)
		);

	it('run one at a time across two repos, while the Session in the other repo goes on', async () => {
		world(
			{ 'factory.json': json(config('other-app', { check: holding('other-app') })) },
			{ parallel: 2, parallelChecks: 1 },
			{ check: holding('fabrikam-app') }
		);
		feature('One escape', '**Repo:** other-app');
		feature('Two escapes', `**Repo:** ${HOME_REPO}`);
		const running = run(['--once']);
		await until(() => {
			expect(checks()).toHaveLength(1);
			expect(sessions()).toHaveLength(2);
		});
		await secondWaits();
		expect(checks()).toHaveLength(1);
		free();
		expect(await running).toBe(0);
		// each check that started ended before the next one started
		const ran = checks();
		expect(new Set(ran.map((l) => l.split(' ')[1]))).toEqual(
			new Set(['other-app', 'fabrikam-app'])
		);
		for (let i = 0; i < ran.length; i += 2) {
			expect(ran[i + 1]).toBe(ran[i]?.replace('start', 'end'));
		}
		expect(draftsOn('other-app')).toHaveLength(1);
		expect(draftsOn('fabrikam-app')).toHaveLength(1);
	});

	it('start a waiting one at once when parallelChecks is raised in the person’s file under --watch, and the run says so', async () => {
		world(undefined, { parallel: 2, parallelChecks: 1 }, { check: holding('fabrikam-app') });
		feature('One escape', `**Repo:** ${HOME_REPO}`);
		feature('Two escapes', `**Repo:** ${HOME_REPO}`);
		const stopRun = new AbortController();
		const running = run(['--watch'], {
			stopRun: stopRun.signal,
			sleep: (ms, signal) =>
				new Promise<void>((done) => {
					if (signal?.aborted === true) done();
					signal?.addEventListener('abort', () => done(), { once: true });
					setTimeout(done, Math.min(ms, 20));
				})
		});
		await until(() => {
			expect(sessions()).toHaveLength(2);
			expect(checks()).toHaveLength(1);
		});
		await secondWaits();
		expect(checks()).toHaveLength(1);
		writeFileSync(
			join(home(), '.config', 'nightjar', 'config.json'),
			json({ parallel: 2, parallelChecks: 2 })
		);
		// the second starts while the first still runs
		await until(() => expect(checks()).toHaveLength(2));
		expect(checks().every((l) => l.startsWith('start'))).toBe(true);
		expect(out.filter((l) => l.includes('your settings changed'))).toEqual([
			'nightjar: your settings changed: parallelChecks 1 → 2'
		]);
		expect(readStatus(statusPath(m.root))?.turns).toBe(2);
		free();
		await until(() => expect(draftsOn('fabrikam-app')).toHaveLength(2));
		stopRun.abort();
		await running;
	});

	it('still run while the run is Paused on a limit, those that waited for the Turn too', async () => {
		world(undefined, { parallel: 3, parallelChecks: 1 }, { check: holding('fabrikam-app') });
		env = {
			...env,
			FAKE_CLAUDE_LIMITED_IN: '/other-app-',
			FAKE_CLAUDE_RESETS_AT: String(NOON.getTime() / 1000 + 3600)
		};
		feature('One escape', '**Repo:** other-app');
		feature('Two escapes', `**Repo:** ${HOME_REPO}`);
		feature('Three escapes', `**Repo:** ${HOME_REPO}`);
		// the Pause lasts until the spec ends the run; any other wait is short
		let pausing = false;
		const sleep = (ms: number, signal?: AbortSignal) =>
			new Promise<void>((done) => {
				if (ms !== 3_600_000) {
					setTimeout(done, Math.min(ms, 20));
					return;
				}
				pausing = true;
				if (signal?.aborted === true) done();
				signal?.addEventListener('abort', () => done(), { once: true });
			});
		const stopRun = new AbortController();
		const running = run(['--watch'], { now: () => NOON, sleep, stopRun: stopRun.signal });
		await until(() => {
			expect(pausing).toBe(true);
			expect(sessions()).toHaveLength(3);
			expect(checks()).toHaveLength(1);
		});
		await secondWaits();
		expect(checks()).toHaveLength(1);
		free();
		await until(() => {
			expect(draftsOn('fabrikam-app')).toHaveLength(2);
		});
		expect(checks().filter((l) => l.startsWith('start')).length).toBeGreaterThanOrEqual(2);
		stopRun.abort();
		await running;
	});
});

// Each repo's own `ports` (docs/adr/0022): a Build claims the block its repo's factory.json reserves, with that repo's count and names, or none.
describe('picks on a Review of another repo', () => {
	it('start a Feedback round with no Go on that repo’s pull request', async () => {
		world();
		const id = feature('One escape', '**Repo:** other-app');
		expect(await run(['--once'])).toBe(0);
		const host = new AzureReposCodeHost(
			new AzureDevOpsApi('contoso', ado.signIn(), ado.request),
			{ project: 'Fabrikam', repo: 'other-app', referencesAs: 'work items' },
			() => Promise.reject(new Error('the spec pushes nothing'))
		);
		const [open] = await host.openPulls('factory/');
		if (open === undefined) throw new Error('other-app has no open pull request');
		// the build took the Go off; a Review leaves a person's issue with Choices off the diff, which Azure Repos asks in a thread with no file
		expect(ado.tagsOf(id)).not.toContain('factory-go');
		await host.postReview(open.pull, {
			verdict: 'changes',
			summary: 'Calls for a person.',
			issues: [
				{
					file: '',
					problem: 'Which escape?',
					fix: 'person',
					choices: [
						{ letter: 'A', label: 'Single', consequence: 'Fewer quotes.', recommended: true },
						{ letter: 'B', label: 'Double', consequence: 'More quotes.', recommended: false }
					]
				}
			]
		});
		const asked = ado
			.pullThreads(open.pull.id)
			.find((t) => t.on === null && /Reply with a letter/.test(t.comments[0]?.content ?? ''));
		if (asked === undefined) throw new Error('the Review asked in no thread');
		ado.join('bob@contoso.com', { contributor: true });
		ado.replyOnPull(open.pull.id, asked.id, 'bob@contoso.com', 'A');
		out = [];

		expect(await run(['--once'])).toBe(0);
		expect(out).toContain(
			`nightjar: #${String(id)}: bob@contoso.com picked a Choice on every person's issue of the Review on ${open.pull.url}`
		);
		expect(
			out.some((l) =>
				l.startsWith(`nightjar: #${String(id)} Feedback round: 1 unanswered on ${open.pull.url}`)
			)
		).toBe(true);
		expect(pushed('fabrikam-app', 'factory/1-one-escape')).toBe(false);
	});
});

describe('the ports of each repo', () => {
	// the setup says which repo ran it and the port variables it was handed
	const said = (repo: string) =>
		`echo "${repo} app=$APP_PORT api=$API_PORT home=$HOME_PORT" >> "$HOME/ports.txt"`;
	const portsOf = (repo: string) =>
		lines(join(home(), 'ports.txt')).find((l) => l.startsWith(`${repo} `)) ?? '';
	const OTHER_PORTS = { count: 2, env: ['APP_PORT', 'API_PORT'] };

	it("gives a Build in another repo that repo's block, though the Home repo reserves none", async () => {
		world({
			'factory.json': json(config('other-app', { setup: said('other-app'), ports: OTHER_PORTS }))
		});
		const id = feature('One escape', '**Repo:** other-app');
		expect(await run(['--once'])).toBe(0);
		expect(err).toEqual([]);
		const got = /^other-app app=(\d+) api=(\d+) home=$/.exec(portsOf('other-app'));
		expect(got).not.toBeNull();
		expect(Number(got?.[2])).toBe(Number(got?.[1]) + 1);
		expect(out).toContain(`nightjar: ports ${got?.[1] ?? ''} to ${got?.[2] ?? ''}`);
		expect(draftsOn('other-app')).toHaveLength(1);
		expect(ado.tagsOf(id)).not.toContain('needs-info');
	});

	it("gives each repo's Build its own repo's count and names, and none where that repo reserves none", async () => {
		world(
			{
				'factory.json': json(config('other-app', { setup: said('other-app'), ports: OTHER_PORTS }))
			},
			{ parallel: 2 },
			{ setup: said('fabrikam-app'), ports: { count: 1, env: ['HOME_PORT'] } }
		);
		feature('One escape', '**Repo:** other-app');
		feature('Two escapes', `**Repo:** ${HOME_REPO}`);
		expect(await run(['--once'])).toBe(0);
		expect(err).toEqual([]);
		expect(portsOf('other-app')).toMatch(/^other-app app=\d+ api=\d+ home=$/);
		expect(portsOf('fabrikam-app')).toMatch(/^fabrikam-app app= api= home=\d+$/);
	});

	it("gives a Build in a repo that reserves no ports none, though the Home repo's factory.json reserves some", async () => {
		world(
			{ 'factory.json': json(config('other-app', { setup: said('other-app') })) },
			{},
			{ ports: { count: 1, env: ['HOME_PORT'] } }
		);
		feature('One escape', '**Repo:** other-app');
		expect(await run(['--once'])).toBe(0);
		expect(err).toEqual([]);
		expect(portsOf('other-app')).toBe('other-app app= api= home=');
		expect(out.some((l) => l.startsWith('nightjar: ports '))).toBe(false);
		expect(draftsOn('other-app')).toHaveLength(1);
	});

	it("gives a Pull-check fix of a draft in another repo that repo's block, though the Home repo reserves none", async () => {
		// the repo's check says which ports it ran with, in the build and again in the fix round
		world({
			'factory.json': json(
				config('other-app', {
					check: said('other-app'),
					ports: OTHER_PORTS,
					pullChecks: { enabled: true }
				})
			)
		});
		feature('One escape', '**Repo:** other-app');
		expect(await run(['--once'])).toBe(0);
		expect(draftsOn('other-app')).toHaveLength(1);
		const built = lines(join(home(), 'ports.txt')).length;
		expect(built).toBeGreaterThan(0);

		// a status on the draft's head fails, so the next run's Pull-check pass takes it
		const FIRST_PULL = 101;
		ado.status(FIRST_PULL, { name: 'lint', state: 'failed' });
		out.length = 0;
		await run(['--once']);
		expect(err).toEqual([]);
		expect(out.some((l) => /the Pull checks of \S+ fail, fix 1$/.test(l))).toBe(true);
		const fixing = lines(join(home(), 'ports.txt')).slice(built);
		expect(fixing.length).toBeGreaterThan(0);
		for (const line of fixing) expect(line).toMatch(/^other-app app=\d+ api=\d+ home=$/);
	});

	it('gives a handed-back draft in another repo its Conflict fix, as the Logbook of that repo says why it waits', async () => {
		world({ 'factory.json': json(config('other-app', { conflicts: { enabled: true } })) });
		const id = feature('One escape', '**Repo:** other-app');
		expect(await run(['--once'], { bootedAt: 0, now: () => NOON })).toBe(0);
		expect(draftsOn('other-app')).toHaveLength(1);

		// its Review handed it back, then the base moved on
		const book = fileLogbook(clone(OTHER));
		book.write({
			at: NOON.toISOString(),
			feature: String(id),
			kind: 'handed',
			to: 'human',
			why: 'its Review still asks for changes',
			cause: 'review'
		});
		ado.tag(id, 'ready-for-human', ANN);
		const seed = join(m.base, 'seed', 'other-app');
		writeFileSync(join(seed, 'NEWS.md'), 'news\n');
		git(seed, 'add', '.');
		git(seed, 'commit', '-q', '-m', 'news');
		git(seed, 'push', '-q', join(m.base, 'ado', 'other-app'), 'main');
		ado.setMergeStatus(101, 'conflicts');

		// the run ends on its first wait, with nothing left to do
		const idle = new AbortController();
		await run(['--watch'], {
			bootedAt: 0,
			now: () => NOON,
			stopRun: idle.signal,
			sleep: () => {
				idle.abort();
				return Promise.resolve();
			}
		});
		expect(err).toEqual([]);
		expect(book.read(String(id))).toContainEqual(
			expect.objectContaining({ kind: 'conflictFix', end: 'pushed', whileHandedBack: true })
		);
		expect(ado.tagsOf(id)).toEqual(['nightjar', 'ready-for-human']);
	});

	it("waits as a Slot does when the repo's block is not free, and builds nothing", async () => {
		world({ 'factory.json': json(config('other-app', { ports: OTHER_PORTS })) });
		feature('One escape', '**Repo:** other-app');
		noBlockFree.on = true;
		await run(['--once']);
		expect(out.some((l) => l.includes('waits: no block of reserved ports'))).toBe(true);
		expect(sessions()).toEqual([]);
		expect(draftsOn('other-app')).toHaveLength(0);
	});

	it("builds one Feature named on the command line under its repo's block, and ends with 2 where that repo's block is not free", async () => {
		world({
			'factory.json': json(config('other-app', { setup: said('other-app'), ports: OTHER_PORTS }))
		});
		const id = feature('One escape', '**Repo:** other-app');
		expect(await run([String(id)])).toBe(0);
		expect(err).toEqual([]);
		expect(portsOf('other-app')).toMatch(/^other-app app=\d+ api=\d+ home=$/);
		expect(out.some((l) => /^nightjar: ports \d+ to \d+$/.test(l))).toBe(true);
		expect(draftsOn('other-app')).toHaveLength(1);

		const next = feature('Two escapes', '**Repo:** other-app');
		noBlockFree.on = true;
		expect(await run([String(next)])).toBe(2);
		expect(err.join('\n')).toContain(
			`nightjar: no free, unclaimed block of ports to reserve; stop another run or lower ports.count in the factory.json of the repo #${String(next)} builds in.`
		);
		expect(draftsOn('other-app')).toHaveLength(1);
	});
});

// Your settings, changed in the person's file while a --watch run goes (docs/adr/0067): the run, and status.json as a client reads it.
describe('Your settings, changed while a run goes', () => {
	const write = (text: string) =>
		writeFileSync(join(home(), '.config', 'nightjar', 'config.json'), text);
	const read = () => {
		const got = readRun(m.root);
		if (!got.supported) throw new Error('a format the reader does not know');
		return got;
	};
	const until = (check: () => void) => vi.waitFor(check, { timeout: 50_000, interval: 50 });
	// how many waits of the run stand now; with one Slot, which holds a Feature until it pauses, that is the Pause's
	let asleep = 0;
	// A build says it paused before it lets go of its Feature. A setting changed in between ends the Pause as it begins, and the run may then wait for its next poll, which no spec here ends: so a spec that changes one to end a Pause waits for the run to sleep first.
	const sleeping = () => until(() => expect(asleep).toBeGreaterThan(0));
	// every wait of the run lasts until the spec, or a changed setting, ends it
	const watch = (...flags: string[]) => {
		asleep = 0;
		const stopRun = new AbortController();
		const ended = run(['--watch', ...flags], {
			now: () => NOON,
			bootedAt: 0,
			stopRun: stopRun.signal,
			sleep: async (_ms, signal) => {
				if (signal?.aborted === true) return;
				asleep += 1;
				await new Promise<void>((done) => {
					signal?.addEventListener('abort', () => done(), { once: true });
				});
				asleep -= 1;
			}
		});
		return async () => {
			stopRun.abort();
			await ended;
		};
	};
	const spentToday = (costUsd: number) => {
		mkdirSync(join(m.root, '.factory'), { recursive: true });
		writeFileSync(
			join(m.root, '.factory', 'runs.jsonl'),
			`${JSON.stringify({ at: NOON.toISOString(), repo: HOME_REPO, feature: '9', ticket: '10', branch: 'factory/9-x', step: 'build', session: 's', costUsd, outcome: 'built' })}\n`
		);
	};

	it('keeps the last good ones while the file is broken, then goes on past its Pause on the Daily limit once a raised one leaves room', async () => {
		world(undefined, { dailyUsd: 5, assignee: ANN });
		spentToday(5);
		feature('One escape', 'Some words about it.');
		const stop = watch();
		await until(() => expect(read().run).toMatchObject({ pause: { limit: 'daily' } }));
		await sleeping();
		expect(sessions()).toEqual([]);

		write('{ "dailyUsd": -1 }');
		await until(() => expect(read().settingsFault).toContain('dailyUsd: a dollar amount above 0'));
		expect(read().spend.dailyUsd).toBe(5);
		expect(read().run.state).toBe('paused');
		const said = () => out.filter((l) => l.includes('your settings do not load'));
		expect(said()).toHaveLength(1);
		expect(said()[0]).toContain('dailyUsd: a dollar amount above 0');

		write(json({ dailyUsd: 100, usageReserve: 10, parallel: 2, assignee: 'zed@contoso.com' }));
		// a run that never goes on shows in what it said
		await until(() => expect(draftsOn('fabrikam-app'), out.join('\n')).toHaveLength(1));
		expect(read()).toMatchObject({
			settingsFault: null,
			spend: { dailyUsd: 100 },
			usageReserve: 10,
			slots: 2
		});
		await stop();
		// the Feature built is Ann's: the changed assignee waits for a restart, and is said once
		expect(out.filter((l) => l.includes('assignee changed in your settings'))).toHaveLength(1);
		expect(err).toEqual([]);
	});

	it('lets the work in progress finish under a Daily limit lowered below what is spent, then pauses', async () => {
		// the check outlasts the run's next look at the file
		world(undefined, {}, { check: 'sleep 3' });
		const id = ado.workItem({
			type: 'Product Backlog Item',
			title: 'Two halves',
			description: 'Some words about it.',
			assignedTo: ANN,
			tags: ['factory-go']
		});
		for (const title of ['First half', 'Second half'])
			ado.addChild(
				id,
				ado.workItem({ type: 'Task', title, description: CRITERIA, tags: ['ready-for-agent'] })
			);
		const stop = watch();
		await until(() => expect(sessions().length).toBeGreaterThan(0));
		write(json({ dailyUsd: 0.1 }));
		await until(() => expect(read().run).toMatchObject({ pause: { limit: 'daily', usd: 0.1 } }));
		const subjects = git(m.root, 'log', '--format=%s', `factory/${String(id)}-two-halves`).stdout;
		expect(subjects).toContain('First half');
		expect(subjects).not.toContain('Second half');
		// the Go goes back on, so the run takes the Feature again once there is room
		await until(() => expect(ado.tagsOf(id)).toContain('factory-go'));
		await stop();
	});

	it('keeps the Slots --parallel gave, whatever the file says', async () => {
		world(undefined, { parallel: 1 });
		const stop = watch('--parallel', '3');
		await until(() => expect(read().slots).toBe(3));
		write(json({ parallel: 2, dailyUsd: 70 }));
		await until(() => expect(read().spend.dailyUsd).toBe(70));
		expect(read().slots).toBe(3);
		// status.json says what the run was started with, for the Settings page to say beside Slots
		const written = readStatus(statusPath(m.root));
		expect(written?.flags).toEqual({ parallel: 3 });
		expect(written?.startedWith).toBeDefined();
		// and what factory.json set then, for the page to hold a merged change of it against
		expect(written?.factoryAtStart?.check).toEqual(expect.any(String));
		// and that it is a --watch run, which picks up a changed limit, so the page does not say one waits for a restart
		expect(written?.watching).toBe(true);
		await stop();
	});

	it('ends a Pause on the Usage reserve once a lowered one leaves the window room', async () => {
		world(undefined, { usageReserve: 20 });
		const reset = new Date(NOON.getTime() + 3_600_000).toISOString();
		const file = join(home(), '.claude', 'nightjar-pause.json');
		mkdirSync(join(file, '..'), { recursive: true });
		writeFileSync(
			file,
			json({ limit: 'reserve', window: 'weekly', fill: 85, reserve: 20, reset, until: reset })
		);
		feature('One escape', 'Some words about it.');
		const stop = watch();
		await until(() => expect(read().run).toMatchObject({ pause: { limit: 'reserve' } }));
		await sleeping();
		write(json({ usageReserve: 10 }));
		await until(() => expect(draftsOn('fabrikam-app')).toHaveLength(1));
		expect(read().usageReserve).toBe(10);
		expect(existsSync(file)).toBe(false);
		await stop();
	});

	// every build Session says it moves the login into paid overage, so only one that may spend it gets to its end
	const intoOverage = () => {
		env.FAKE_CLAUDE_OVERAGE = String(NOON.getTime() / 1000 + 3600);
		feature('One escape', 'Some words about it.');
		return join(home(), '.claude', 'nightjar-pause.json');
	};

	it('ends a Pause on paid overage once useOverage is on, and the Session then spends past the plan', async () => {
		world();
		const file = intoOverage();
		const stop = watch();
		await until(() => expect(read().run).toMatchObject({ pause: { limit: 'overage' } }));
		// the Build says it paused first, and the login's Pause is stored once it ended
		await until(() => expect(existsSync(file)).toBe(true));
		await sleeping();
		expect(draftsOn('fabrikam-app')).toEqual([]);
		write(json({ useOverage: true }));
		await until(() => expect(draftsOn('fabrikam-app')).toHaveLength(1));
		expect(read().useOverage).toBe(true);
		expect(readStatus(statusPath(m.root))?.spendingOverage).toMatchObject({ window: 'fiveHour' });
		expect(existsSync(file)).toBe(false);
		await stop();
	});

	it('goes on past paid overage that a Session started before useOverage was on ran into after it', async () => {
		world();
		const file = intoOverage();
		const hold = join(m.base, 'hold.txt');
		writeFileSync(hold, '');
		env.FAKE_CLAUDE_HOLD = hold;
		const stop = watch();
		await until(() => expect(sessions()).toHaveLength(1));
		write(json({ useOverage: true }));
		await until(() => expect(read().useOverage).toBe(true));
		// the Session holds to what it started with, so its end stores the login's Pause after the setting changed
		rmSync(hold);
		await until(() => expect(draftsOn('fabrikam-app')).toHaveLength(1));
		expect(out.join('\n')).toContain('your settings leave room again, so the run goes on');
		expect(existsSync(file)).toBe(false);
		await stop();
	});

	it('keeps a Session that waited for another Slot’s cap off paid overage, once useOverage was turned off while it waited', async () => {
		// a build Session's cap is $15, so the day has room for one at a time
		const limits = { parallel: 2, dailyUsd: 20 };
		world(undefined, { ...limits, useOverage: true });
		intoOverage();
		feature('Two escapes', 'Some words about it.');
		const hold = join(m.base, 'hold.txt');
		writeFileSync(hold, '');
		env.FAKE_CLAUDE_HOLD = hold;
		const stop = watch();
		// both Builds are set up: one runs its Session, the other waits for that one's cap
		await until(() => expect(lines(join(home(), 'setups.txt'))).toHaveLength(2));
		await until(() => expect(sessions()).toHaveLength(1));
		write(json({ ...limits, useOverage: false }));
		await until(() => expect(read().useOverage).toBe(false));
		expect(sessions()).toHaveLength(1);
		rmSync(hold);
		// the one that ran spends past the plan as it started; the one that waited ends at the overage
		await until(() => expect(read().run).toMatchObject({ pause: { limit: 'overage' } }));
		await until(() => expect(draftsOn('fabrikam-app')).toHaveLength(1));
		await stop();
	});
});

// The run's half of a Stop from the Fleet (docs/adr/0021): the page's request, as `requestStop` writes it, reaching the run while its Slot builds.
describe('a Stop from the Fleet', () => {
	// The check of the second Ticket, the first one on a branch that holds the first Ticket's commit, leaves work in the worktree, says the Build is under way, and runs on for a while, so the Stop comes while its Slot holds the Feature.
	const STOPPING_CHECK = [
		'echo fabrikam-app >> "$HOME/checks.txt"',
		'if git log --format=%s | grep -q \'^First half\'; then echo half > half.txt; : > "$HOME/building.txt"; sleep 4; fi'
	].join('\n');

	it('ends the one Build: its committed Ticket kept, its uncommitted work thrown away, needs a person on, and the Slot takes the next Feature', async () => {
		world(undefined, {}, { check: STOPPING_CHECK });
		const id = ado.workItem({
			type: 'Product Backlog Item',
			title: 'Stopped one',
			description: 'Some words about it.',
			assignedTo: ANN,
			tags: ['factory-go']
		});
		for (const title of ['First half', 'Second half']) {
			const ticket = ado.workItem({
				type: 'Task',
				title,
				description: CRITERIA,
				tags: ['ready-for-agent']
			});
			ado.addChild(id, ticket);
		}
		const next = feature('Next one', 'Some words about it.');

		const running = run(['--once']);
		await vi.waitFor(
			() => {
				expect(existsSync(join(home(), 'building.txt'))).toBe(true);
			},
			{ timeout: 50_000, interval: 50 }
		);
		expect(await requestStop(m.root, String(id))).toBe('stopping');
		expect(await running).toBe(0);
		expect(err).toEqual([]);

		// the branch holds the Ticket committed before the Stop, and nothing of the one it stopped
		const branch = `factory/${String(id)}-stopped-one`;
		const subjects = git(m.root, 'log', '--format=%s', branch).stdout;
		expect(subjects).toMatch(/^First half/m);
		expect(subjects).not.toMatch(/^Second half/m);
		expect(git(m.root, 'show', `${branch}:half.txt`).status).not.toBe(0);
		// the worktree holds no uncommitted change
		const trees = git(m.root, 'worktree', 'list', '--porcelain').stdout.split('\n\n');
		const tree = trees.find((t) => t.includes(`branch refs/heads/${branch}`));
		const folder = tree?.split('\n')[0]?.replace(/^worktree /, '');
		if (folder !== undefined) expect(git(folder, 'status', '--porcelain').stdout.trim()).toBe('');
		expect(pushed('fabrikam-app', branch)).toBe(false);

		// it waits on the person, not on the Shelf, and nothing builds it again
		expect(ado.tagsOf(id)).toContain('ready-for-human');
		expect(ado.tagsOf(id)).not.toContain('agent-working');
		expect(ado.tagsOf(id)).not.toContain('factory-go');

		// the Build is Stopped, and its Logbook records the Stop as a decision
		const read = readRun(m.root);
		expect(read.supported && read.builds.filter((b) => b.feature.id === String(id))).toMatchObject([
			{ state: 'stopped', reason: 'stopped by a person' }
		]);
		const book = lines(join(m.root, '.factory', 'logbook', `${String(id)}.jsonl`)).map((l) =>
			z.looseObject({ kind: z.string() }).parse(JSON.parse(l))
		);
		expect(book.map((e) => e.kind)).toContain('stopped');
		expect(book).toContainEqual(
			expect.objectContaining({ kind: 'signal', signal: 'human', on: true })
		);
		// the run's stop told the Build it came from the Fleet, so its Status note says to take needs a person off
		expect(commented()).toContain('swap the label `ready-for-human` for `factory-go`');

		// the freed Slot took the next Feature, which built into its draft
		expect(ado.tagsOf(next)).not.toContain('factory-go');
		expect(draftsOn('fabrikam-app')).toHaveLength(1);
	});

	it('leaves a Feature the person closed without needs a person, as nothing waits on them', async () => {
		world(undefined, {}, { check: STOPPING_CHECK });
		const id = ado.workItem({
			type: 'Product Backlog Item',
			title: 'Closed one',
			description: 'Some words about it.',
			assignedTo: ANN,
			tags: ['factory-go']
		});
		for (const title of ['First half', 'Second half'])
			ado.addChild(
				id,
				ado.workItem({ type: 'Task', title, description: CRITERIA, tags: ['ready-for-agent'] })
			);

		const running = run(['--once']);
		await vi.waitFor(
			() => {
				expect(existsSync(join(home(), 'building.txt'))).toBe(true);
			},
			{ timeout: 50_000, interval: 50 }
		);
		ado.close(id);
		expect(await requestStop(m.root, String(id))).toBe('stopping');
		expect(await running).toBe(0);
		expect(err).toEqual([]);

		expect(ado.tagsOf(id)).not.toContain('ready-for-human');
		expect(ado.tagsOf(id)).not.toContain('agent-working');
		expect(draftsOn('fabrikam-app')).toEqual([]);
	});
});
