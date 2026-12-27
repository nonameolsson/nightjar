// The settings pull requests of `npm run ui:dev settings-*`. The mock repo becomes a git checkout with a bare origin of its own, and one change of Repo settings is saved from it by the code a press of Save runs, into a fake Code host that pushes to that origin. Then the pull request is left open, gets a commit of someone else's, or is merged, with the checkout as it was or pulled.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FakeCodeHost } from '../src/fakes/code-host.js';
import { run, type Env } from '../src/git.js';
import {
	repoStart,
	SettingsPulls,
	type RepoStart,
	type SettingsHost
} from '../src/repo-settings.js';

export type SettingsScenario =
	'settings-open' | 'settings-theirs' | 'settings-merged' | 'settings-pulled';

export interface MockSettings {
	readonly host: SettingsHost;
	// what the page's git runs with, its home folder included: nothing of the developer's own
	readonly env: Env;
	// what factory.json set before the change, for the run status.json names
	readonly factoryAtStart: RepoStart;
}

// `root` holds the mock factory.json, whose `check` is `npm test` and which names no `model`; `place` is an empty folder for the origin and the home folder
export async function mockSettings(
	scenario: SettingsScenario,
	o: { readonly root: string; readonly place: string; readonly env: Env; readonly now: () => Date }
): Promise<MockSettings> {
	const { root, place, now } = o;
	const home = join(place, 'home');
	const origin = join(place, 'origin.git');
	mkdirSync(home, { recursive: true });
	writeFileSync(join(place, 'gitconfig'), '');
	const env: Env = {
		...o.env,
		HOME: home,
		GIT_CONFIG_GLOBAL: join(place, 'gitconfig'),
		GIT_CONFIG_NOSYSTEM: '1',
		GIT_AUTHOR_NAME: 'Ann',
		GIT_AUTHOR_EMAIL: 'ann@example.com',
		GIT_COMMITTER_NAME: 'Ann',
		GIT_COMMITTER_EMAIL: 'ann@example.com'
	};
	const git = async (args: readonly string[], cwd = root): Promise<string> => {
		const got = await run('git', args, cwd, env);
		if (!got.ok) throw new Error(`git ${args.join(' ')} failed: ${got.err}`);
		return got.out.trim();
	};
	await git(['init', '-q', '--bare', '-b', 'main', origin], place);
	await git(['init', '-q', '-b', 'main']);
	await git(['add', 'factory.json']);
	await git(['commit', '-q', '-m', 'the app']);
	await git(['remote', 'add', 'origin', origin]);
	await git(['push', '-q', 'origin', 'main']);
	await git(['remote', 'set-head', 'origin', 'main']);
	const factoryAtStart = repoStart(root) ?? {};

	const host = new FakeCodeHost();
	const record = host.push;
	host.push = async (folder, branch) => {
		await git(['push', '-q', 'origin', `HEAD:refs/heads/${branch}`], folder);
		await record(folder, branch);
	};
	const saved = await new SettingsPulls({
		root,
		env,
		host: () => Promise.resolve(host),
		now
	}).save([
		{ key: 'check', was: 'npm test', value: 'npm run check' },
		{ key: 'model', was: null, value: 'opus' }
	]);
	if (saved.kind !== 'opened') throw new Error(`no settings pull request: ${saved.kind}`);
	const branch = host.pulls[0]?.head ?? '';

	if (scenario === 'settings-theirs') {
		const head = await git(['rev-parse', branch], origin);
		const theirs = await git(
			['commit-tree', `${head}^{tree}`, '-p', head, '-m', 'a change of their own'],
			origin
		);
		await git(['update-ref', `refs/heads/${branch}`, theirs], origin);
	}
	if (scenario === 'settings-merged' || scenario === 'settings-pulled') {
		await git(['update-ref', 'refs/heads/main', `refs/heads/${branch}`], origin);
		host.merge(saved.open.pull);
	}
	if (scenario === 'settings-pulled') await git(['pull', '-q', '--ff-only', 'origin', 'main']);
	return { host, env, factoryAtStart };
}
