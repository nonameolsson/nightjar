// A save of Repo settings, over real git and a bare origin, with the fake GitHub and the fake Azure DevOps as the Code host: one draft whose diff is the changed keys, the checkout left as it is, and nothing pushed or left behind by a save that fails.
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AzureDevOpsApi } from './azure-devops/api.js';
import { AzureReposCodeHost } from './azure-devops/code-host.js';
import { FakeAzureDevOps } from './azure-devops/fake-azure-devops.js';
import { nightjarPulls, type CodeHost, type Pull } from './code-host.js';
import { run, type Env } from './git.js';
import { FakeGitHub } from './github/fake-github.js';
import { GitHubCodeHost } from './github/code-host.js';
import {
	repoValueOf,
	SETTINGS_BRANCH_PREFIX,
	SETTINGS_WORKTREE,
	SettingsPulls,
	type RepoChange,
	type SettingsHost
} from './repo-settings.js';
import { worktreesFor } from './worktree.js';

// four spaces and one list on one line, so a save that wrote the file anew would show
const FACTORY = `{
    "tracker": { "type": "github", "repo": "o/app" },
    "codeHost": { "type": "github", "repo": "o/app" },
    "check": "npm test",
    "allowedCommands": ["npm test", "npm run lint"],
    "limits": {
        "ticketUsd": 10,
        "fixRounds": 2
    },
    "review": { "enabled": true, "effort": "high" },
    "publish": { "enabled": false }
}
`;

const bases: string[] = [];
afterEach(() => {
	for (const base of bases.splice(0)) rmSync(base, { recursive: true, force: true });
});

interface Shown {
	readonly title: string;
	readonly body: string;
	readonly head: string;
	readonly base: string;
	readonly draft: boolean;
}

// Where a test's repos are under `base`, and git there with no settings of the machine's own
function placeIn(base: string) {
	const home = join(base, 'home');
	mkdirSync(home, { recursive: true });
	writeFileSync(join(base, 'gitconfig'), '');
	const env: Env = {
		...process.env,
		HOME: home,
		GIT_CONFIG_GLOBAL: join(base, 'gitconfig'),
		GIT_CONFIG_NOSYSTEM: '1',
		GIT_AUTHOR_NAME: 'Test',
		GIT_AUTHOR_EMAIL: 'test@example.com',
		GIT_COMMITTER_NAME: 'Test',
		GIT_COMMITTER_EMAIL: 'test@example.com'
	};
	return {
		home,
		env,
		origin: join(base, 'origin.git'),
		root: join(base, 'app'),
		git: async (args: readonly string[], cwd = join(base, 'app')) => {
			const got = await run('git', args, cwd, env);
			if (!got.ok) throw new Error(`git ${args.join(' ')} failed: ${got.err}`);
			return got.out.trim();
		}
	};
}

// The repos each test starts from, made once and copied, as git makes them slowly: a checkout with a change of the person's own on a branch of theirs, and its origin
let made: string;
beforeAll(async () => {
	made = mkdtempSync(join(tmpdir(), 'nightjar-repo-settings-made-'));
	const { origin, root, git } = placeIn(made);
	await git(['init', '-q', '--bare', '-b', 'main', origin], made);
	await git(['clone', '-q', origin, root], made);
	writeFileSync(join(root, 'factory.json'), FACTORY);
	writeFileSync(join(root, 'app.txt'), 'the app\n');
	await git(['add', '.']);
	await git(['commit', '-q', '-m', 'the app']);
	await git(['push', '-q', 'origin', 'HEAD:main']);
	await git(['remote', 'set-head', 'origin', 'main']);
	// the person is in the middle of something: one change staged, one not, one file new
	await git(['checkout', '-q', '-b', 'mine']);
	writeFileSync(join(root, 'app.txt'), 'staged\n');
	await git(['add', 'app.txt']);
	writeFileSync(join(root, 'app.txt'), 'staged, then more\n');
	writeFileSync(join(root, 'new.txt'), 'new\n');
});
afterAll(() => rmSync(made, { recursive: true, force: true }));

// A copy of those repos, and one Code host that learns of each push
async function bench(kind: 'GitHub' | 'Azure DevOps') {
	const base = mkdtempSync(join(tmpdir(), 'nightjar-repo-settings-'));
	bases.push(base);
	cpSync(made, base, { recursive: true });
	const { home, env, origin, root, git } = placeIn(base);
	await git(['remote', 'set-url', 'origin', origin]);

	let learn: (branch: string, commit: string) => void;
	const pushing = async (args: readonly string[], cwd: string) => {
		const got = await run('git', args, cwd, env);
		const ref = /^HEAD:refs\/heads\/(.+)$/.exec(args.at(-1) ?? '');
		if (got.ok && args[0] === 'push' && ref?.[1] !== undefined)
			learn(ref[1], await git(['rev-parse', 'HEAD'], cwd));
		return got;
	};
	let codeHost: CodeHost;
	let shown: (pull: Pull) => Shown;
	let closeIt: (pull: Pull) => void;
	if (kind === 'GitHub') {
		const github = new FakeGitHub('o/app', 'ann');
		learn = (branch, commit) => github.pushed(branch, commit);
		codeHost = new GitHubCodeHost('o/app', github.gh, pushing);
		shown = ({ id }) => github.pullAt(id);
		closeIt = ({ id }) => github.close(id);
	} else {
		const ado = new FakeAzureDevOps('contoso', 'Fabrikam', 'ann@contoso.com');
		ado.repository('app');
		learn = (branch, commit) => ado.pushed(branch, commit);
		codeHost = new AzureReposCodeHost(
			new AzureDevOpsApi('contoso', ado.signIn(), ado.request),
			{ project: 'Fabrikam', repo: 'app', referencesAs: 'text' },
			pushing,
			origin
		);
		shown = ({ id }) => {
			const pull = ado.pullRequestAt(id);
			return {
				title: pull.title,
				body: pull.description,
				head: pull.sourceRefName.replace('refs/heads/', ''),
				base: pull.targetRefName.replace('refs/heads/', ''),
				draft: pull.isDraft
			};
		};
		closeIt = ({ id }) => ado.abandon(id);
	}

	let now = new Date('2026-10-30T08:00:00.000Z');
	const pullsOver = (host: SettingsHost) =>
		new SettingsPulls({ root, env, host: () => Promise.resolve(host), now: () => now });
	return {
		root,
		origin,
		codeHost,
		shown,
		closeIt,
		git,
		pullsOver,
		pulls: pullsOver(codeHost),
		later: (ms: number) => {
			now = new Date(now.getTime() + ms);
		},
		// what a save may never touch
		checkout: async () => ({
			branch: await git(['symbolic-ref', 'HEAD']),
			head: await git(['rev-parse', 'HEAD']),
			branches: await git(['for-each-ref', '--format=%(refname) %(objectname)', 'refs/heads']),
			index: await git(['ls-files', '-s']),
			status: await git(['status', '--porcelain']),
			files: ['factory.json', 'app.txt', 'new.txt'].map((f) => readFileSync(join(root, f), 'utf8'))
		}),
		pushed: async () =>
			(await git(['for-each-ref', '--format=%(refname:short)', 'refs/heads'], origin))
				.split('\n')
				.filter((name) => name !== 'main'),
		// another person's commit on the base branch, which this checkout has not pulled
		onMain: async (text: string) => {
			const other = join(base, 'other');
			await git(['clone', '-q', origin, other], base);
			writeFileSync(join(other, 'factory.json'), text);
			await git(['commit', '-q', '-am', 'their change'], other);
			await git(['push', '-q', 'origin', 'HEAD:main'], other);
		},
		worktree: join(worktreesFor(home, root), SETTINGS_WORKTREE),
		worktrees: async () => (await git(['worktree', 'list', '--porcelain'])).match(/^worktree /gm)
	};
}
type Bench = Awaited<ReturnType<typeof bench>>;

// nothing pushed, no pull request, and no worktree left
async function expectNothing(b: Bench) {
	expect(await b.pushed()).toEqual([]);
	expect(await b.codeHost.openPulls?.(SETTINGS_BRANCH_PREFIX)).toEqual([]);
	await expectNoWorktree(b);
}
async function expectNoWorktree(b: Bench) {
	expect(existsSync(b.worktree)).toBe(false);
	expect(await b.worktrees()).toHaveLength(1);
}

const CHANGES: readonly RepoChange[] = [
	{ key: 'check', was: 'npm test', value: 'npm run check' },
	{ key: 'limits.ticketUsd', was: 10, value: 15 },
	{ key: 'limits.fixRounds', was: 2, value: null },
	{ key: 'review.enabled', was: true, value: false }
];

describe.each(['GitHub', 'Azure DevOps'] as const)('a save of Repo settings over %s', (kind) => {
	it('opens one draft whose diff is the changed keys alone, and leaves the checkout as it is', async () => {
		const b = await bench(kind);
		const before = await b.checkout();
		const saved = await b.pulls.save(CHANGES);
		if (saved.kind !== 'opened') throw new Error(`not opened: ${JSON.stringify(saved)}`);

		const listed = await b.codeHost.openPulls?.(SETTINGS_BRANCH_PREFIX);
		expect(listed?.map((p) => p.pull.id)).toEqual([saved.pull.id]);
		const shown = b.shown(saved.pull);
		expect(shown).toMatchObject({ base: 'main', draft: true, title: 'Change 4 Repo settings' });
		expect(await b.pushed()).toEqual([shown.head]);
		expect(shown.head).toMatch(/^nightjar-settings\/20261030-080000-[0-9a-f]{4}$/);
		// each changed key with its old and new value
		expect(shown.body).toContain('- `check`: `"npm test"` → `"npm run check"`\n');
		expect(shown.body).toContain('- `limits.ticketUsd`: `10` → `15`\n');
		expect(shown.body).toContain('- `limits.fixRounds`: `2` → not set\n');
		expect(shown.body).toContain('- `review.enabled`: `true` → `false`\n');

		expect(await b.git(['rev-list', '--count', `main..${shown.head}`], b.origin)).toBe('1');
		expect(await b.git(['diff', '--name-only', 'main', shown.head], b.origin)).toBe('factory.json');
		const after = await b.git(['show', `${shown.head}:factory.json`], b.origin);
		expect(JSON.parse(after)).toEqual({
			tracker: { type: 'github', repo: 'o/app' },
			codeHost: { type: 'github', repo: 'o/app' },
			check: 'npm run check',
			allowedCommands: ['npm test', 'npm run lint'],
			limits: { ticketUsd: 15 },
			// the switch keeps the other keys of its object
			review: { enabled: false, effort: 'high' },
			publish: { enabled: false }
		});
		const diff = await b.git(['diff', '-U0', 'main', shown.head], b.origin);
		const touched = diff.split('\n').filter((line) => /^[-+](?![-+])/.test(line));
		expect(touched.filter((l) => !/check|ticketUsd|fixRounds|review/.test(l))).toEqual([]);

		expect(await b.checkout()).toEqual(before);
		await expectNoWorktree(b);
	});

	it('is on a branch no pass over Nightjar’s own drafts lists', async () => {
		const b = await bench(kind);
		const saved = await b.pulls.save(CHANGES);
		expect(saved.kind).toBe('opened');
		const { codeHost } = b;
		expect(await codeHost.nightjarDrafts?.()).toEqual([]);
		expect(
			await nightjarPulls({
				openPulls: (prefix) => codeHost.openPulls?.(prefix) ?? Promise.resolve([])
			})
		).toEqual([]);
	});

	it('pushes nothing while a settings pull request is open, and saves again once it is closed', async () => {
		const b = await bench(kind);
		expect(await b.pulls.open()).toBeNull();
		const first = await b.pulls.save(CHANGES);
		if (first.kind !== 'opened') throw new Error('not opened');
		expect((await b.pulls.open())?.id).toBe(first.pull.id);
		const again = await b.pulls.save(CHANGES);
		expect(again).toMatchObject({ kind: 'alreadyOpen', pull: { id: first.pull.id } });
		expect(await b.pushed()).toHaveLength(1);
		b.closeIt(first.pull);
		b.later(60_000);
		expect(await b.pulls.open()).toBeNull();
		expect((await b.pulls.save(CHANGES)).kind).toBe('opened');
	});

	it('refuses a key the base branch gives another value, and pushes nothing', async () => {
		const b = await bench(kind);
		await b.onMain(FACTORY.replace('"npm test",\n', '"make check",\n'));
		const before = await b.checkout();
		expect(await b.pulls.save(CHANGES)).toEqual({ kind: 'moved', base: 'main', keys: ['check'] });
		await expectNothing(b);
		expect(await b.checkout()).toEqual(before);
	});

	it('gives the words of a refused push, and leaves no worktree', async () => {
		const b = await bench(kind);
		writeFileSync(join(b.origin, 'hooks', 'pre-receive'), '#!/bin/sh\necho locked >&2\nexit 1\n', {
			mode: 0o755
		});
		const before = await b.checkout();
		await expect(b.pulls.save(CHANGES)).rejects.toThrow(/locked|declined|rejected/);
		await expectNothing(b);
		expect(await b.checkout()).toEqual(before);
	});
});

describe('a save of Repo settings', () => {
	it('is made on the base branch as origin has it now, with a key the page does not change moved on', async () => {
		const b = await bench('GitHub');
		await b.onMain(FACTORY.replace('"ticketUsd": 10', '"ticketUsd": 12'));
		const saved = await b.pulls.save([{ key: 'check', was: 'npm test', value: 'npm run check' }]);
		if (saved.kind !== 'opened') throw new Error('not opened');
		const { head, title } = b.shown(saved.pull);
		expect(title).toBe('Change Repo settings: check');
		const file: unknown = JSON.parse(await b.git(['show', `${head}:factory.json`], b.origin));
		expect(file).toMatchObject({ check: 'npm run check', limits: { ticketUsd: 12 } });
	});

	it('gives the schema’s words by key, one inside a list included, and pushes nothing', async () => {
		const b = await bench('GitHub');
		const saved = await b.pulls.save([
			{ key: 'limits.ticketUsd', was: 10, value: -1 },
			{ key: 'check', was: 'npm test', value: null },
			{ key: 'allowedCommands', was: ['npm test', 'npm run lint'], value: ['npm test', ''] }
		]);
		if (saved.kind !== 'refused') throw new Error(`not refused: ${JSON.stringify(saved)}`);
		expect(Object.keys(saved.faults).sort()).toEqual([
			'allowedCommands',
			'check',
			'limits.ticketUsd'
		]);
		// the field says which key it is, so the words do not
		expect(saved.faults['limits.ticketUsd']).not.toContain('limits.ticketUsd');
		expect(saved.others).toEqual([]);
		await expectNothing(b);
	});

	it('gives a Code host’s fault in its own words with the branch it left, and leaves no worktree', async () => {
		const b = await bench('GitHub');
		const { codeHost } = b;
		const pulls = b.pullsOver({
			push: (folder, branch) => codeHost.push(folder, branch),
			createDraft: () => Promise.reject(new Error('GitHub says drafts are off'))
		});
		const fault = await pulls.save(CHANGES).catch((e: unknown) => String(e));
		const [branch] = await b.pushed();
		expect(fault).toContain('GitHub says drafts are off');
		expect(fault).toContain(`pushed on the branch ${branch ?? 'none'}, with no pull request`);
		await expectNoWorktree(b);
	});

	it('takes one save at a time, and never waits on a Code host without openPulls', async () => {
		const b = await bench('GitHub');
		const { codeHost } = b;
		const pulls = b.pullsOver({
			push: (folder, branch) => codeHost.push(folder, branch),
			createDraft: (draft) => codeHost.createDraft(draft)
		});
		const [one, two] = await Promise.all([pulls.save(CHANGES), pulls.save(CHANGES)]);
		expect([one.kind, two.kind]).toEqual(['opened', 'busy']);
		expect(await pulls.open()).toBeNull();
		expect((await pulls.save(CHANGES)).kind).toBe('opened');
	});

	it('goes by the pull request it opened while the Code host’s list lacks it, for half a minute', async () => {
		const b = await bench('GitHub');
		const { codeHost } = b;
		const pulls = b.pullsOver({
			push: (folder, branch) => codeHost.push(folder, branch),
			createDraft: (draft) => codeHost.createDraft(draft),
			openPulls: () => Promise.resolve([])
		});
		const saved = await pulls.save(CHANGES);
		if (saved.kind !== 'opened') throw new Error('not opened');
		expect(await pulls.open()).toEqual(saved.pull);
		b.later(30_000);
		expect(await pulls.open()).toBeNull();
	});

	it('says what is wrong with the base branch’s own file, or that nothing changes', async () => {
		const b = await bench('GitHub');
		expect(await b.pulls.save([{ key: 'check', was: 'npm test', value: 'npm test' }])).toEqual({
			kind: 'unchanged'
		});
		await b.onMain(FACTORY.replace('"check"', '"chekc"'));
		const saved = await b.pulls.save(CHANGES);
		expect(saved).toMatchObject({ kind: 'broken', base: 'main' });
		await expectNothing(b);
	});

	it('switches publish as the file has it: an object keeps its keys, and a plain or missing one is a plain switch', async () => {
		for (const [text, was, key] of [
			[FACTORY, false, { enabled: true }],
			[FACTORY.replace('{ "enabled": false }', 'false'), false, true],
			[FACTORY.replace(',\n    "publish": { "enabled": false }', ''), null, true]
		] as const) {
			const b = await bench('GitHub');
			if (text !== FACTORY) await b.onMain(text);
			const saved = await b.pulls.save([{ key: 'publish', was, value: true }]);
			if (saved.kind !== 'opened') throw new Error(`not opened: ${JSON.stringify(saved)}`);
			const { head } = b.shown(saved.pull);
			const file: unknown = JSON.parse(await b.git(['show', `${head}:factory.json`], b.origin));
			expect(file).toMatchObject({ publish: key });
		}
	});
});

describe('repoValueOf', () => {
	it('gives what the file sets with no default, and null where it is silent', () => {
		const file: unknown = JSON.parse(FACTORY);
		expect(repoValueOf(file, 'limits.ticketUsd')).toBe(10);
		expect(repoValueOf(file, 'limits.quickRounds')).toBeNull();
		expect(repoValueOf(file, 'allowedCommands')).toEqual(['npm test', 'npm run lint']);
		expect(repoValueOf(file, 'publish')).toBe(false);
		expect(repoValueOf({ publish: true }, 'publish')).toBe(true);
		expect(repoValueOf({ publish: null }, 'publish')).toBeNull();
		// a name every object has is no key of the file
		expect(repoValueOf({}, 'check')).toBeNull();
	});
});
