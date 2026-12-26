// A save of Repo settings, over real git and a bare origin, with the fake GitHub and the fake Azure DevOps as the Code host: one draft whose diff is the changed keys, a second save as one more commit on it, the checkout left as it is, nothing pushed or left behind by a save that fails or onto someone else's work, and what is said after the merge until the checkout holds the values.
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
	repoStart,
	repoValueOf,
	SETTINGS_BRANCH_PREFIX,
	SETTINGS_WORKTREE,
	SettingsPulls,
	type RepoChange,
	type RepoSave,
	type RepoStart,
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
	let mergeIt: (pull: Pull) => void;
	if (kind === 'GitHub') {
		const github = new FakeGitHub('o/app', 'ann');
		learn = (branch, commit) => github.pushed(branch, commit);
		codeHost = new GitHubCodeHost('o/app', github.gh, pushing);
		shown = ({ id }) => github.pullAt(id);
		closeIt = ({ id }) => github.close(id);
		mergeIt = ({ id }) => github.merge(id);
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
		mergeIt = ({ id }) => ado.complete(id);
	}

	// another person's clone, as origin stands now
	const other = join(base, 'other');
	const theirs = async (branch: string) => {
		if (!existsSync(other)) await git(['clone', '-q', origin, other], base);
		await git(['fetch', '-q', 'origin'], other);
		await git(['checkout', '-q', '-B', branch, `origin/${branch}`], other);
	};
	// their commit of the file on a branch, which this checkout has not fetched; `amend` rewrites the branch's last one
	const onBranch = async (branch: string, text: string, amend = false) => {
		await theirs(branch);
		writeFileSync(join(other, 'factory.json'), text);
		const how = amend ? ['--amend', '--no-edit'] : ['-m', 'their change'];
		await git(['commit', '-q', '-a', ...how], other);
		await git(['push', '-q', '--force', 'origin', `HEAD:${branch}`], other);
	};

	let now = new Date('2026-10-30T08:00:00.000Z');
	const pullsOver = (host: SettingsHost, running?: () => RepoStart | null) =>
		new SettingsPulls({
			root,
			env,
			host: () => Promise.resolve(host),
			now: () => now,
			...(running === undefined ? {} : { running })
		});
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
		onBranch,
		onMain: (text: string) => onBranch('main', text),
		// a person squashes the pull request into the base branch, which drops the commits of its branch
		merge: async (pull: Pull) => {
			await theirs('main');
			await git(['merge', '-q', '--squash', `origin/${shown(pull).head}`], other);
			await git(['commit', '-q', '-m', 'the settings'], other);
			await git(['push', '-q', 'origin', 'HEAD:main'], other);
			mergeIt(pull);
		},
		// what git prints of factory.json on a branch of origin
		fileOn: (branch: string) => git(['show', `${branch}:factory.json`], origin),
		headOf: (branch: string) => git(['rev-parse', branch], origin),
		worktree: join(worktreesFor(home, root), SETTINGS_WORKTREE),
		worktrees: async () => (await git(['worktree', 'list', '--porcelain'])).match(/^worktree /gm)
	};
}
type Bench = Awaited<ReturnType<typeof bench>>;

// The bench's Code host with some of its methods another way
const hostOf = ({ codeHost: c }: Bench, over: Partial<SettingsHost> = {}): SettingsHost => ({
	push: (folder, branch) => c.push(folder, branch),
	createDraft: (draft) => c.createDraft(draft),
	openPull: (branch) => c.openPull(branch),
	editBody: (pull, body) => c.editBody(pull, body),
	openPulls: (prefix) => c.openPulls?.(prefix) ?? Promise.resolve([]),
	pullState: (pull) => c.pullState?.(pull) ?? Promise.reject(new Error('no pullState')),
	...over
});

// The pull request a save went into, once it did
function pullOf(saved: RepoSave, kind: 'opened' | 'added' = 'opened'): Pull {
	if (!('open' in saved) || saved.kind !== kind)
		throw new Error(`not ${kind}: ${JSON.stringify(saved)}`);
	return saved.open.pull;
}

// the lines of the body's list of changes
const listIn = (body: string) => body.split('\n').filter((line) => line.startsWith('- '));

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
		const pull = pullOf(await b.pulls.save(CHANGES));

		const listed = await b.codeHost.openPulls?.(SETTINGS_BRANCH_PREFIX);
		expect(listed?.map((p) => p.pull.id)).toEqual([pull.id]);
		const shown = b.shown(pull);
		expect(shown).toMatchObject({ base: 'main', draft: true, title: 'Change Repo settings' });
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

	it('adds a second save to the open pull request as one commit, and lists every key changed from the base branch', async () => {
		const b = await bench(kind);
		const before = await b.checkout();
		expect(await b.pulls.stand()).toEqual({ open: null, merged: [] });
		const first = pullOf(await b.pulls.save(CHANGES));
		const { head } = b.shown(first);
		// the form is drawn over the branch's values, from another page too
		const stand = await b.pullsOver(b.codeHost).stand();
		if (stand.open?.kind !== 'ours') throw new Error(`not ours: ${JSON.stringify(stand)}`);
		expect(stand.open.pull.id).toBe(first.id);
		expect(repoValueOf(stand.open.file, 'limits.ticketUsd')).toBe(15);

		const second = await b.pulls.save([
			{ key: 'limits.ticketUsd', was: 15, value: 20 },
			{ key: 'model', was: null, value: 'opus' }
		]);
		expect(pullOf(second, 'added').id).toBe(first.id);
		expect(await b.pushed()).toEqual([head]);
		expect(await b.codeHost.openPulls?.(SETTINGS_BRANCH_PREFIX)).toHaveLength(1);
		expect(await b.git(['rev-list', '--count', `main..${head}`], b.origin)).toBe('2');
		expect(JSON.parse(await b.fileOn(head))).toMatchObject({
			check: 'npm run check',
			model: 'opus',
			limits: { ticketUsd: 20 }
		});
		const { body } = b.shown(first);
		expect(listIn(body)).toEqual([
			'- `check`: `"npm test"` → `"npm run check"`',
			'- `model`: not set → `"opus"`',
			'- `limits.ticketUsd`: `10` → `20`',
			'- `limits.fixRounds`: `2` → not set',
			'- `review.enabled`: `true` → `false`'
		]);
		expect(body.match(/Once this is merged/g)).toHaveLength(1);
		expect(await b.checkout()).toEqual(before);
		await expectNoWorktree(b);
	});

	it('takes a key put back to the base branch’s value off the list', async () => {
		const b = await bench(kind);
		const pull = pullOf(
			await b.pulls.save([
				{ key: 'check', was: 'npm test', value: 'make check' },
				{ key: 'verifier.enabled', was: null, value: true }
			])
		);
		const { head } = b.shown(pull);
		// one the file did not set goes out with the object it came in
		pullOf(await b.pulls.save([{ key: 'verifier.enabled', was: true, value: null }]), 'added');
		expect(listIn(b.shown(pull).body)).toEqual(['- `check`: `"npm test"` → `"make check"`']);
		pullOf(await b.pulls.save([{ key: 'check', was: 'make check', value: 'npm test' }]), 'added');
		expect(listIn(b.shown(pull).body)).toEqual([]);
		expect(b.shown(pull).body).toContain('so this pull request can be closed');
		expect(await b.git(['diff', 'main', head], b.origin)).toBe('');
	});

	it('pushes nothing once someone else pushed to the branch, by a commit of their own or an amend', async () => {
		for (const amend of [false, true]) {
			const b = await bench(kind);
			const pull = pullOf(await b.pulls.save(CHANGES));
			const { head, body } = b.shown(pull);
			await b.onBranch(head, FACTORY.replace('"npm test",\n', '"make",\n'), amend);
			const at = await b.headOf(head);
			const before = await b.checkout();
			expect(await b.pulls.stand()).toMatchObject({
				open: { kind: 'theirs', pull: { id: pull.id } }
			});
			const saved = await b.pulls.save([{ key: 'check', was: 'make', value: 'make check' }]);
			expect(saved).toMatchObject({ kind: 'theirs', pull: { id: pull.id } });
			expect(await b.headOf(head)).toBe(at);
			expect(await b.pushed()).toEqual([head]);
			expect(b.shown(pull).body).toBe(body);
			expect(await b.checkout()).toEqual(before);
			await expectNoWorktree(b);
		}
	});

	it('leaves the branch as it was when it moves between the read and the push, and says why', async () => {
		const b = await bench(kind);
		const pull = pullOf(await b.pulls.save(CHANGES));
		const { head, body } = b.shown(pull);
		let at = '';
		const racing = b.pullsOver(
			hostOf(b, {
				push: async (folder, branch) => {
					await b.onBranch(branch, FACTORY.replace('"npm test",\n', '"make",\n'));
					at = await b.headOf(branch);
					await b.codeHost.push(folder, branch);
				}
			})
		);
		const before = await b.checkout();
		const saved = await racing.save([{ key: 'model', was: null, value: 'opus' }]);
		expect(saved).toMatchObject({ kind: 'theirs', pull: { id: pull.id } });
		expect(at).not.toBe('');
		expect(await b.headOf(head)).toBe(at);
		expect(b.shown(pull).body).toBe(body);
		expect(await b.checkout()).toEqual(before);
		await expectNoWorktree(b);
	});

	it('opens a new pull request once the open one is closed without merging', async () => {
		const b = await bench(kind);
		const first = pullOf(await b.pulls.save(CHANGES));
		b.closeIt(first);
		// a moment after it opened, the page cannot tell closed from not listed yet
		expect(await b.pulls.save(CHANGES)).toEqual({ kind: 'busy' });
		b.later(60_000);
		expect(await b.pulls.stand()).toEqual({ open: null, merged: [] });
		const second = pullOf(await b.pulls.save(CHANGES));
		expect(second.id).not.toBe(first.id);
		expect(await b.pushed()).toHaveLength(2);
	});

	it('names a merged pull request until the checkout holds its values, over a restart of the page too', async () => {
		const b = await bench(kind);
		const pull = pullOf(await b.pulls.save(CHANGES));
		await b.merge(pull);
		b.later(60_000);
		const before = await b.checkout();
		const waiting = { open: null, merged: [{ id: pull.id, url: pull.url }] };
		expect(await b.pulls.stand()).toEqual(waiting);
		expect(await b.pullsOver(b.codeHost).stand()).toEqual(waiting);
		expect(await b.checkout()).toEqual(before);
		await b.git(['pull', '-q', '--ff-only', 'origin', 'main']);
		expect(await b.pulls.stand()).toEqual({ open: null, merged: [] });
		expect(await b.pullsOver(b.codeHost).stand()).toEqual({ open: null, merged: [] });
	});

	it('keeps naming a pulled one while a run that started before the pull goes on', async () => {
		const b = await bench(kind);
		const pull = pullOf(await b.pulls.save(CHANGES));
		await b.merge(pull);
		b.later(60_000);
		const old = repoStart(b.root) ?? null;
		let running = old;
		const pulls = b.pullsOver(b.codeHost, () => running);
		const named = { id: pull.id, url: pull.url };
		// not pulled yet: both steps are left, run or no run
		expect(await pulls.stand()).toEqual({ open: null, merged: [named] });
		await b.git(['pull', '-q', '--ff-only', 'origin', 'main']);
		const waiting = { open: null, merged: [{ ...named, pulled: true }] };
		expect(await pulls.stand()).toEqual(waiting);
		expect(await b.pullsOver(b.codeHost, () => running).stand()).toEqual(waiting);
		// restarted, the run reads what the checkout holds now
		running = repoStart(b.root) ?? null;
		expect(running).not.toEqual(old);
		expect(await pulls.stand()).toEqual({ open: null, merged: [] });
		// and it is forgotten, whatever runs later
		running = old;
		expect(await pulls.stand()).toEqual({ open: null, merged: [] });
	});

	it('refuses a key the base branch gives another value, and pushes nothing', async () => {
		const b = await bench(kind);
		await b.onMain(FACTORY.replace('"npm test",\n', '"make check",\n'));
		const before = await b.checkout();
		const saved = await b.pulls.save(CHANGES);
		expect(saved).toEqual({ kind: 'moved', base: 'main', keys: ['check'], pull: null });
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
		const { head } = b.shown(pullOf(saved));
		const subject = await b.git(['log', '-1', '--format=%s', head], b.origin);
		expect(subject).toBe('Change Repo settings: check');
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
		const pulls = b.pullsOver(
			hostOf(b, { createDraft: () => Promise.reject(new Error('GitHub says drafts are off')) })
		);
		const fault = await pulls.save(CHANGES).catch((e: unknown) => String(e));
		const [branch] = await b.pushed();
		expect(fault).toContain('GitHub says drafts are off');
		expect(fault).toContain(`pushed on the branch ${branch ?? 'none'}, with no pull request`);
		await expectNoWorktree(b);
	});

	it('takes one save at a time, and never waits on a Code host without openPulls', async () => {
		const b = await bench('GitHub');
		const { push, createDraft, openPull, editBody } = hostOf(b);
		const pulls = b.pullsOver({ push, createDraft, openPull, editBody });
		const [one, two] = await Promise.all([pulls.save(CHANGES), pulls.save(CHANGES)]);
		expect([one.kind, two.kind]).toEqual(['opened', 'busy']);
		expect(await pulls.stand()).toEqual({ open: null, merged: [] });
		expect((await pulls.save(CHANGES)).kind).toBe('opened');
	});

	it('saves on a page drawn before another save only what still has the value it showed', async () => {
		const b = await bench('GitHub');
		const pull = pullOf(await b.pulls.save(CHANGES));
		const at = await b.headOf(b.shown(pull).head);
		const saved = await b.pulls.save([{ key: 'check', was: 'npm test', value: 'make' }]);
		expect(saved).toMatchObject({ kind: 'moved', keys: ['check'], pull: { id: pull.id } });
		expect(await b.headOf(b.shown(pull).head)).toBe(at);
	});

	it('lists nothing the base branch changed by itself, and nothing it holds by now', async () => {
		const b = await bench('GitHub');
		const pull = pullOf(await b.pulls.save(CHANGES));
		// the base gets the pull request's check, and another model
		await b.onMain(FACTORY.replace('"npm test",\n', '"npm run check",\n    "model": "sonnet",\n'));
		pullOf(await b.pulls.save([{ key: 'effort', was: null, value: 'high' }]), 'added');
		const keys = listIn(b.shown(pull).body).map((line) => /`([^`]+)`/.exec(line)?.[1]);
		expect(keys).toEqual(['effort', 'limits.ticketUsd', 'limits.fixRounds', 'review.enabled']);
	});

	it('lists a base value as not known, a removed key’s included, while the base branch’s file cannot be read', async () => {
		const b = await bench('GitHub');
		const pull = pullOf(await b.pulls.save(CHANGES));
		await b.onMain('{ "check": ');
		const { open } = await b.pulls.stand();
		if (open?.kind !== 'ours') throw new Error(`not ours: ${JSON.stringify(open)}`);
		expect(open.changes).toEqual(CHANGES.map((c) => ({ ...c, was: undefined })));
		pullOf(await b.pulls.save([{ key: 'model', was: null, value: 'opus' }]), 'added');
		expect(listIn(b.shown(pull).body)).toEqual([
			'- `check`: not known → `"npm run check"`',
			'- `model`: not known → `"opus"`',
			'- `limits.ticketUsd`: not known → `15`',
			'- `limits.fixRounds`: not known → not set',
			'- `review.enabled`: not known → `false`'
		]);
	});

	it('keeps a limit set in the save that clears the only one the pull request added', async () => {
		const b = await bench('GitHub');
		await b.onMain(FACTORY.replace(/ {4}"limits": \{[^}]*\},\n/, ''));
		const pull = pullOf(await b.pulls.save([{ key: 'limits.fixRounds', was: null, value: 3 }]));
		const { head } = b.shown(pull);
		const swap: readonly RepoChange[] = [
			{ key: 'limits.ticketUsd', was: null, value: 20 },
			{ key: 'limits.fixRounds', was: 3, value: null }
		];
		pullOf(await b.pulls.save(swap), 'added');
		expect(JSON.parse(await b.fileOn(head))).toHaveProperty('limits', { ticketUsd: 20 });
		expect(listIn(b.shown(pull).body)).toEqual(['- `limits.ticketUsd`: not set → `20`']);
		// the last one cleared takes the object with it
		pullOf(await b.pulls.save([{ key: 'limits.ticketUsd', was: 20, value: null }]), 'added');
		expect(await b.git(['diff', 'main', head], b.origin)).toBe('');
	});

	it('keeps what a person wrote in the body round the list', async () => {
		const b = await bench('GitHub');
		const pull = pullOf(await b.pulls.save(CHANGES));
		await b.codeHost.editBody(pull, `Why: the old check is slow.\n\n${b.shown(pull).body}`);
		pullOf(await b.pulls.save([{ key: 'model', was: null, value: 'opus' }]), 'added');
		expect(b.shown(pull).body).toMatch(/^Why: the old check is slow\.\n/);
		expect(listIn(b.shown(pull).body)).toHaveLength(5);
		await b.codeHost.editBody(pull, 'All mine.');
		pullOf(await b.pulls.save([{ key: 'model', was: 'opus', value: null }]), 'added');
		expect(b.shown(pull).body).toContain('All mine.');
		expect(listIn(b.shown(pull).body)).toHaveLength(4);
	});

	it('says a pushed change is saved when the Code host refuses its new body', async () => {
		const b = await bench('GitHub');
		const pull = pullOf(await b.pulls.save(CHANGES));
		const pulls = b.pullsOver(
			hostOf(b, { editBody: () => Promise.reject(new Error('GitHub is down')) })
		);
		const saved = await pulls.save([{ key: 'model', was: null, value: 'opus' }]);
		expect(saved).toMatchObject({ kind: 'added', unlisted: 'GitHub is down' });
		expect(JSON.parse(await b.fileOn(b.shown(pull).head))).toMatchObject({ model: 'opus' });
	});

	it('gives the reason when git cannot read the open pull request’s branch', async () => {
		const b = await bench('GitHub');
		const pull = pullOf(await b.pulls.save(CHANGES));
		await b.git(['update-ref', '-d', `refs/heads/${b.shown(pull).head}`], b.origin);
		const { open } = await b.pulls.stand();
		expect(open).toMatchObject({ kind: 'unread', pull: { id: pull.id } });
		expect(open?.kind === 'unread' ? open.why : '').toContain('git fetch failed');
	});

	it('stops naming a merged pull request whose value the base branch replaced, once that is pulled', async () => {
		const b = await bench('GitHub');
		const pull = pullOf(await b.pulls.save([{ key: 'limits.ticketUsd', was: 10, value: 15 }]));
		await b.merge(pull);
		b.later(60_000);
		await b.onMain(FACTORY.replace('"ticketUsd": 10', '"ticketUsd": 20'));
		expect((await b.pulls.stand()).merged).toHaveLength(1);
		await b.git(['pull', '-q', '--ff-only', 'origin', 'main']);
		expect((await b.pulls.stand()).merged).toEqual([]);
	});

	it('goes by the pull request it opened while the Code host’s list lacks it, for half a minute', async () => {
		const b = await bench('GitHub');
		const pulls = b.pullsOver(hostOf(b, { openPulls: () => Promise.resolve([]) }));
		const pull = pullOf(await pulls.save(CHANGES));
		expect((await pulls.stand()).open?.pull).toEqual(pull);
		b.later(30_000);
		expect((await pulls.stand()).open).toBeNull();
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
			const { head } = b.shown(pullOf(saved));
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
