// One run building in two repos (docs/adr/0018), through runNightjar over a fake Azure DevOps and the machine of stand-ins. Each repo is a bare git repo the machine's git reaches at its Azure Repos address.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeAzureDevOps } from './azure-devops/fake-azure-devops.js';
import { machine, type Machine } from './fakes/machine.js';
import { runNightjar } from './main.js';
import { readRepos, readRun } from './run.js';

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

// The Home repo fabrikam-app, checked out at the machine's root, and other-app beside it with `otherFiles` committed; the person's config.json holds `person`.
function world(
	otherFiles: Record<string, string> = { 'factory.json': json(config('other-app')) },
	person: Record<string, unknown> = {}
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
		'factory.json': json(config('fabrikam-app')),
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

const run = (argv: string[]) =>
	runNightjar(argv, {
		os: { platform: 'linux', kernel: '' },
		cwd: m.root,
		env,
		request: ado.request
	});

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

	it('holds one dailyUsd across every repo: the day another repo spent leaves no room for a Session in the Home repo', async () => {
		world(undefined, { dailyUsd: 5 });
		// a run before spent the day's limit in other-app, which the record names
		const ledger = join(clone(OTHER), '.factory', 'runs.jsonl');
		mkdirSync(join(ledger, '..'), { recursive: true });
		writeFileSync(
			ledger,
			`${JSON.stringify({ at: new Date().toISOString(), repo: OTHER, feature: '9', ticket: '10', branch: 'factory/9-x', step: 'build', session: 's', costUsd: 5, outcome: 'built' })}\n`
		);
		mkdirSync(join(home(), '.nightjar'), { recursive: true });
		writeFileSync(
			join(home(), '.nightjar', 'repos.json'),
			json({ repos: [{ name: OTHER, root: clone(OTHER) }] })
		);
		const id = feature('One escape', `**Repo:** ${HOME_REPO}`);
		expect(await run(['--once'])).toBe(1);
		expect(out.join('\n')).toMatch(/reached the daily limit of \$5\.00/);
		expect(sessions()).toEqual([]);
		expect(ado.tagsOf(id)).toContain('factory-go');
		expect(draftsOn('fabrikam-app')).toHaveLength(0);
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
