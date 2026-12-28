// Single checks, each run in-process on the facts it needs; doctor.spec.ts runs them all on a machine.
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fromPartial } from '@total-typescript/shoehorn';
import type { Adapters } from './adapters.js';
import type { AlertmanagerFetch } from './alertmanager.js';
import {
	ALERTMANAGER_TOKEN,
	ALERTMANAGER_URL,
	crashLoopGroup,
	FakeAlertmanager
} from './fakes/alertmanager.js';
import { renderAgentSection } from './agent-file.js';
import { renderSkill } from './skill-copies.js';
import { runChecks } from './check-runner.js';
import {
	APP_CHECKS,
	CHECKS,
	agentFileCheck,
	skillCopiesCheck,
	apiKeyCheck,
	codeHostCheck,
	guardrailsCheck,
	standardsCheck,
	issueStatusCheck,
	profilesCheck,
	reachCheck,
	pushProtectionCheck,
	setupCheck,
	signingCheck,
	trackerCheck,
	type CheckOptions
} from './checks.js';
import type { PushProtection } from './code-host.js';
import type { Config } from './config.js';
import type { AppTokens } from './github/app-token.js';
import { appKey } from './github/fake-app.js';
import type { PersonConfig } from './person-config.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';

const options = (over: Partial<CheckOptions> = {}): CheckOptions => ({
	useApiKey: false,
	env: {},
	cwd: '/nowhere',
	failFast: false,
	os: { platform: 'linux', kernel: '' },
	...over
});

// what gh says when it cannot reach GitHub at all
const UNREACHABLE =
	'gh could not read the signed-in user: Get "https://api.github.com/user": dial tcp 4.225.11.201:443: connect: network is unreachable';

// Adapters whose Tracker and Code host fail as `fault` says, each fixed with its own hint.
function adapters(fault: string | null): Adapters {
	const reach = () => (fault === null ? Promise.resolve() : Promise.reject(new Error(fault)));
	const tracker = { me: () => reach().then(() => 'ann') };
	return fromPartial({
		tracker,
		repo: 'o/app',
		checked: (person: string) => `the board as ${person}`,
		trackerFix: (m: string) => `${m} Sign in to the board.`,
		reachCodeHost: reach,
		codeHostFix: (m: string) => `${m} Sign in to the host.`
	});
}

describe('the setup check', () => {
	let root: string;
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), 'nightjar-setup-check-'));
		writeFileSync(join(root, 'package-lock.json'), '{}');
	});
	afterEach(() => rmSync(root, { recursive: true, force: true }));
	const run = (config: Partial<Config>) =>
		runChecks(
			[setupCheck],
			options(),
			true,
			fromPartial({ root, loaded: { config: fromPartial<Config>(config), rules: null } })
		);

	it('warns without stopping a build, which runs no further than a failure', async () => {
		const got = await run({ check: 'npm test' });
		expect(got.failed).toBeNull();
		expect(got.lines).toEqual([
			{
				name: 'setup',
				status: 'warn',
				detail:
					'found package-lock.json, and factory.json has no "setup". A new worktree holds only committed files, so the check can fail there with nothing installed; add "setup": "npm ci".',
				summary: null
			}
		]);
	});

	it('says nothing with setup set', async () => {
		expect((await run({ check: 'npm test', setup: 'make deps' })).lines).toEqual([]);
	});
});

describe('the guardrail checks', () => {
	it('are warnings on a config that verifies nothing, and need no Tracker', async () => {
		const loaded = { config: fromPartial<Config>({ check: 'true' }), rules: null };
		const { lines, failed } = await runChecks([guardrailsCheck], options(), false, {
			root: '/nowhere',
			loaded
		});
		expect(failed).toBeNull();
		expect(lines).toMatchObject([{ name: 'check', status: 'warn', summary: null }]);
	});

	it('say nothing of the Review where no base branch can be read', async () => {
		const loaded = { config: fromPartial<Config>({ check: 'make check' }), rules: null };
		const { lines } = await runChecks([standardsCheck], options(), false, {
			root: '/nowhere',
			loaded
		});
		expect(lines).toEqual([]);
	});
});

describe('the reach check', () => {
	const run = (type: 'github' | 'azure-devops', ownerReach?: string) =>
		runChecks(
			[reachCheck],
			options(),
			false,
			fromPartial({
				adapters: fromPartial<Adapters>({ repo: 'o/app', ...(ownerReach ? { ownerReach } : {}) }),
				loaded: { config: fromPartial<Config>({ tracker: { type } }), rules: null }
			})
		);

	it('says one run for the Home repo by default, and for the owner under reach "owner"', async () => {
		expect((await run('github')).lines[0]?.detail).toBe('repo, one run for o/app');
		expect((await run('github', 'o')).lines[0]?.detail).toBe('owner, one run for the repos of o');
	});

	it('says nothing for a Tracker with no reach', async () => {
		expect((await run('azure-devops')).lines).toEqual([]);
	});
});

describe('the API key check', () => {
	it('refuses a set key the person did not choose', async () => {
		const { lines } = await runChecks(
			[apiKeyCheck],
			options({ env: { ANTHROPIC_API_KEY: 'sk-test' } }),
			false
		);
		expect(lines[0]?.status).toBe('fail');
		expect(lines[0]?.detail).toMatch(/pass --use-api-key/);
	});

	it('names the key when it is chosen', async () => {
		const { lines } = await runChecks(
			[apiKeyCheck],
			options({ useApiKey: true, env: { ANTHROPIC_API_KEY: 'sk-test' } }),
			false
		);
		expect(lines).toEqual([
			{
				name: 'API key',
				status: 'ok',
				detail: 'ANTHROPIC_API_KEY chosen',
				summary: 'ANTHROPIC_API_KEY chosen'
			}
		]);
	});
});

describe('the Tracker check', () => {
	it('names the person it reached the Tracker as', async () => {
		const { lines, found } = await runChecks([trackerCheck], options(), false, {
			adapters: adapters(null)
		});
		expect(lines[0]?.detail).toBe('the board as ann');
		expect(found.me).toBe('ann');
	});

	it("says the Tracker's own fix when it cannot be reached", async () => {
		const { lines, found } = await runChecks([trackerCheck], options(), false, {
			adapters: adapters('the board is down.')
		});
		expect(lines[0]).toMatchObject({
			status: 'fail',
			detail: 'the board is down. Sign in to the board.'
		});
		expect(found.me).toBeUndefined();
	});

	it('says a lost connection in a few words, with no fix: signing in fixes no network', async () => {
		const { lines } = await runChecks([trackerCheck], options(), false, {
			adapters: adapters(UNREACHABLE)
		});
		expect(lines[0]?.detail).toBe(
			'gh could not read the signed-in user: no connection to api.github.com'
		);
	});

	it('says nothing when there are no adapters to reach it by', async () => {
		const { lines } = await runChecks([trackerCheck], options(), false);
		expect(lines).toEqual([]);
	});
});

describe('the Code host check', () => {
	it('names the repo, and leaves it out of the summary', async () => {
		const { lines } = await runChecks([codeHostCheck], options(), false, {
			adapters: adapters(null)
		});
		expect(lines).toEqual([{ name: 'Code host', status: 'ok', detail: 'o/app', summary: null }]);
	});

	it("says the Code host's own fix when it cannot be reached", async () => {
		const { lines } = await runChecks([codeHostCheck], options(), false, {
			adapters: adapters('the host is down.')
		});
		expect(lines[0]?.detail).toBe('the host is down. Sign in to the host.');
	});

	it('says a lost connection in a few words, with no fix: signing in fixes no network', async () => {
		const { lines } = await runChecks([codeHostCheck], options(), false, {
			adapters: adapters(UNREACHABLE)
		});
		expect(lines[0]?.detail).toBe(
			'gh could not read the signed-in user: no connection to api.github.com'
		);
	});

	it('is skipped without a usable factory.json', async () => {
		const { lines } = await runChecks([codeHostCheck], options(), false);
		expect(lines).toEqual([
			{ name: 'Code host', status: 'skip', detail: 'needs a usable factory.json', summary: null }
		]);
	});
});

describe('the push protection check', () => {
	// Adapters whose Code host answers the read as `read` does, or has none
	const hostWith = (read: (() => Promise<PushProtection>) | undefined): Adapters =>
		fromPartial({
			repo: 'o/app',
			codeHost: read === undefined ? {} : { pushProtection: read }
		});
	const lines = async (read: (() => Promise<PushProtection>) | undefined) =>
		(await runChecks([pushProtectionCheck], options(), false, { adapters: hostWith(read) })).lines;

	it('warns, naming the setting to turn on, when the Code host says push protection is off', async () => {
		const [line, ...rest] = await lines(() => Promise.resolve('no'));
		expect(rest).toEqual([]);
		expect(line).toMatchObject({ name: 'push protection', status: 'warn', summary: null });
		expect(line?.detail).toContain('o/app');
		expect(line?.detail).toContain('Push protection');
	});

	it('says nothing when it is on, when the Code host cannot tell, and when it has no such read', async () => {
		expect(await lines(() => Promise.resolve('yes'))).toEqual([]);
		expect(await lines(() => Promise.resolve('unknown'))).toEqual([]);
		expect(await lines(undefined)).toEqual([]);
	});

	it('says nothing, and is no failure, when the read itself fails', async () => {
		expect(await lines(() => Promise.reject(new Error('403 Forbidden')))).toEqual([]);
	});

	it('says nothing when there are no adapters to read it by', async () => {
		expect((await runChecks([pushProtectionCheck], options(), false)).lines).toEqual([]);
	});
});

describe('the issueStatus check', () => {
	const loaded = (issueStatus: boolean) => ({
		config: fromPartial<Config>({ issueStatus }),
		rules: null
	});
	const reading = (answer: () => Promise<string>): Adapters =>
		fromPartial({ checkIssueStatuses: answer });

	it('says what the adapter found when the repo holds the statuses Nightjar writes', async () => {
		const { lines } = await runChecks([issueStatusCheck], options(), false, {
			adapters: reading(() => Promise.resolve('o/app has the statuses')),
			loaded: loaded(true)
		});
		expect(lines).toEqual([
			{ name: 'issueStatus', status: 'ok', detail: 'o/app has the statuses', summary: null }
		]);
	});

	it('fails with what the adapter says is missing, without throwing', async () => {
		const { lines } = await runChecks([issueStatusCheck], options(), false, {
			adapters: reading(() => Promise.reject(new Error('o/app lacks In review.'))),
			loaded: loaded(true)
		});
		expect(lines).toEqual([
			{ name: 'issueStatus', status: 'fail', detail: 'o/app lacks In review.', summary: null }
		]);
	});

	it('says nothing with issueStatus off, and reads nothing', async () => {
		let read = false;
		const { lines } = await runChecks([issueStatusCheck], options(), false, {
			adapters: reading(() => {
				read = true;
				return Promise.resolve('read');
			}),
			loaded: loaded(false)
		});
		expect(lines).toEqual([]);
		expect(read).toBe(false);
	});

	it('says nothing on a Tracker whose statuses cannot be read', async () => {
		const { lines } = await runChecks([issueStatusCheck], options(), false, {
			adapters: fromPartial<Adapters>({}),
			loaded: loaded(true)
		});
		expect(lines).toEqual([]);
	});
});

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'nightjar-checks-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('the claude check', () => {
	const claudeCheck = CHECKS.find((c) => c.name === 'claude');

	// the check over a claude that answers `auth status --json` with `said`
	async function checked(
		said: string,
		over: Partial<CheckOptions> = {},
		person: Partial<PersonConfig> = {}
	) {
		const path = join(dir, 'claude');
		writeFileSync(
			path,
			'#!/bin/sh\nif [ "$1" = --version ]; then echo 2.1.314; else printf %s "$SAID"; fi\n'
		);
		chmodSync(path, 0o755);
		const { lines, found } = await runChecks(
			claudeCheck ? [claudeCheck] : [],
			options({
				cwd: dir,
				...over,
				env: { PATH: `${dir}:/bin:/usr/bin`, SAID: said, ...over.env }
			}),
			false,
			{ root: dir, person: fromPartial<PersonConfig>(person) }
		);
		return { detail: lines[0]?.detail, account: found.claude?.account };
	}

	it('says which login of the Login pool the sessions use, and goes by none under --profile', async () => {
		const said = JSON.stringify({ loggedIn: true, email: 'ann@work.example', orgName: 'Acme' });
		const env = { HOME: dir };
		const pool = { profiles: ['work', 'default'] };
		const account = { kind: 'known', email: 'ann@work.example', organization: 'Acme' };
		expect(await checked(said, { env }, pool)).toEqual({
			detail: `2.1.314, ann@work.example (Acme), config ${join(dir, '.claude-work')}, the login work of your Login pool`,
			account
		});
		expect(await checked(said, { env, profile: 'personal' }, pool)).toEqual({
			detail: `2.1.314, ann@work.example (Acme), config ${join(dir, '.claude-personal')}`,
			account
		});
	});

	it('gives the account claude names by its email and organization, and says it first', async () => {
		const said = {
			loggedIn: true,
			email: 'ann@work.example',
			orgName: 'Acme',
			configDirectory: '/home/ann/.claude'
		};
		expect(await checked(JSON.stringify(said))).toEqual({
			detail: '2.1.314, ann@work.example (Acme), config /home/ann/.claude',
			account: { kind: 'known', email: 'ann@work.example', organization: 'Acme' }
		});
	});

	it('gives no account for a token, and names the variable it came from but not the token', async () => {
		const said = {
			loggedIn: true,
			authMethod: 'oauth_token',
			configDirectory: '/home/ann/.claude'
		};
		const got = await checked(JSON.stringify(said), { env: { CLAUDE_CODE_OAUTH_TOKEN: 'tok-1' } });
		expect(got).toEqual({
			detail:
				'2.1.314, a saved token, account not known (--profile NAME picks an account by name), config /home/ann/.claude, token from CLAUDE_CODE_OAUTH_TOKEN',
			account: { kind: 'token' }
		});
	});

	it('gives an account not known for an older claude, and names the folder its environment picks', async () => {
		expect(await checked('Signed in', { env: { CLAUDE_CONFIG_DIR: '/work' } })).toEqual({
			detail: '2.1.314, account not known, config /work',
			account: { kind: 'unknown' }
		});
	});

	it('gives null for a run on the API key', async () => {
		expect(await checked('', { useApiKey: true })).toEqual({
			detail: '2.1.314, billing ANTHROPIC_API_KEY',
			account: null
		});
	});
});

describe('the profiles check', () => {
	// a home with one profile, whose claude names one account
	const run = (over: Partial<CheckOptions>) => {
		mkdirSync(join(dir, '.claude-work'));
		writeFileSync(join(dir, '.claude-work', '.claude.json'), '{}');
		const said = JSON.stringify({ loggedIn: true, email: 'ann@work.example', orgName: 'Acme' });
		writeFileSync(join(dir, 'claude'), `#!/bin/sh\nprintf %s '${said}'\n`, { mode: 0o755 });
		const env = { HOME: dir, PATH: `${dir}:/bin:/usr/bin` };
		return runChecks([profilesCheck], options({ cwd: dir, env, ...over }), false);
	};

	it('gives a line for each profile when doctor asks for them', async () => {
		expect((await run({ listsProfiles: true })).lines).toEqual([
			{
				name: 'profile work',
				status: 'ok',
				detail: `ann@work.example (Acme), config ${join(dir, '.claude-work')}`,
				summary: null
			}
		]);
	});

	it('says nothing in the checks of a build', async () => {
		expect((await run({})).lines).toEqual([]);
	});
});

describe('the Nightjar App checks (docs/adr/0051)', () => {
	// the hour a token GitHub gave lasts until, in local time, as the line says it
	const EXPIRES = new Date(2026, 10, 5, 10, 0).getTime();

	// Adapters acting through App 1234 on `repos`, whose tokens answer as `over` says, else as an installed App does.
	function acting(
		keyFile: string,
		over: Partial<AppTokens> = {},
		repos: readonly string[] = ['o/app']
	): Adapters {
		const tokens = fromPartial<AppTokens>({
			login: () => Promise.resolve('nightjar-ann[bot]'),
			installation: () => Promise.resolve(42),
			fresh: () => Promise.resolve({ token: 'ghs_1', expiresAt: EXPIRES }),
			...over
		});
		return fromPartial({
			app: {
				setting: { id: 1234, keyFile, from: 'NIGHTJAR_APP_ID and NIGHTJAR_APP_KEY_FILE' },
				tokens,
				repos
			}
		});
	}
	const person = (assignee?: string): PersonConfig =>
		fromPartial(assignee === undefined ? {} : { assignee });

	it('says where the App was set, its key, the login it acts as, its installation and a token for each repo', async () => {
		const { keyFile } = appKey(dir);
		const { lines, failed } = await runChecks(APP_CHECKS, options(), false, {
			adapters: acting(keyFile, {}, ['o/app', 'o/lib']),
			person: person('ann')
		});
		expect(failed).toBeNull();
		expect(lines.map((l) => [l.name, l.status, l.detail])).toEqual([
			['Nightjar App', 'ok', 'App 1234, set by NIGHTJAR_APP_ID and NIGHTJAR_APP_KEY_FILE'],
			['App key', 'ok', `${keyFile}, readable only by you`],
			['App login', 'ok', 'acts as nightjar-ann[bot], building for ann'],
			['App installation', 'ok', 'o/app, installation 42\no/lib, installation 42'],
			[
				'App token',
				'ok',
				'one for o/app, good until 10:00\none for o/lib, good until 10:00; renewed before it expires'
			]
		]);
	});

	it('says nothing without an App', async () => {
		const { lines, failed } = await runChecks(APP_CHECKS, options(), false, {
			adapters: fromPartial<Adapters>({}),
			person: person('ann')
		});
		expect(lines).toEqual([]);
		expect(failed).toBeNull();
	});

	it('fails a key file others can read, and one that is missing', async () => {
		const { keyFile } = appKey(dir);
		chmodSync(keyFile, 0o644);
		const open = await runChecks(APP_CHECKS.slice(0, 2), options(), false, {
			adapters: acting(keyFile)
		});
		expect(open.failed).toMatchObject({ name: 'App key', status: 'fail' });
		expect(open.failed?.detail).toMatch(/can be read by others \(mode 644\): run `chmod 600 /);
		const gone = await runChecks(APP_CHECKS.slice(0, 2), options(), false, {
			adapters: acting(join(dir, 'gone.pem'))
		});
		expect(gone.failed?.detail).toMatch(/gone\.pem is missing/);
	});

	it('says only that a key is there on Windows, whose file modes say nothing of who reads it', async () => {
		const { keyFile } = appKey(dir);
		const { lines } = await runChecks(
			APP_CHECKS.slice(1, 2),
			options({ os: { platform: 'win32', kernel: '' } }),
			false,
			{ adapters: acting(keyFile) }
		);
		expect(lines).toEqual([{ name: 'App key', status: 'ok', detail: keyFile, summary: null }]);
	});

	it('fails without an assignee, as the App is no person whose Features to build', async () => {
		const { keyFile } = appKey(dir);
		const { failed } = await runChecks(APP_CHECKS, options(), false, {
			adapters: acting(keyFile),
			person: person()
		});
		expect(failed).toMatchObject({ name: 'App login', status: 'fail' });
		expect(failed?.detail).toMatch(
			/^Nightjar acts on GitHub as nightjar-ann\[bot\], which is no person, .*set "assignee" in .*config\.json to your GitHub login\.$/
		);
	});

	it('fails the login GitHub would not give', async () => {
		const { keyFile } = appKey(dir);
		const { failed } = await runChecks(APP_CHECKS, options(), false, {
			adapters: acting(keyFile, {
				login: () => Promise.reject(new Error('GitHub refused to read the Nightjar App: HTTP 401'))
			}),
			person: person('ann')
		});
		expect(failed).toEqual({
			name: 'App login',
			status: 'fail',
			detail: 'GitHub refused to read the Nightjar App: HTTP 401',
			summary: null
		});
	});

	it('fails each repo the App is not installed on, names them all, and then asks for no token', async () => {
		const { keyFile } = appKey(dir);
		let asked = false;
		const { lines } = await runChecks(APP_CHECKS, options(), false, {
			adapters: acting(
				keyFile,
				{
					installation: (repo: string) =>
						repo === 'o/app'
							? Promise.resolve(42)
							: Promise.reject(new Error(`the Nightjar App 1234 is not installed on ${repo}`)),
					fresh: () => {
						asked = true;
						return Promise.resolve({ token: 'ghs_1', expiresAt: EXPIRES });
					}
				},
				['o/app', 'o/lib', 'o/web']
			),
			person: person('ann')
		});
		expect(lines.find((l) => l.name === 'App installation')).toEqual({
			name: 'App installation',
			status: 'fail',
			detail:
				'the Nightjar App 1234 is not installed on o/lib\nthe Nightjar App 1234 is not installed on o/web',
			summary: null
		});
		expect(lines.map((l) => l.name)).not.toContain('App token');
		expect(asked).toBe(false);
	});

	it('warns of the permissions an App made earlier lacks, with where to add them, and stops nothing', async () => {
		const { keyFile } = appKey(dir);
		const { lines, failed } = await runChecks(APP_CHECKS, options(), false, {
			adapters: acting(keyFile, {
				fresh: () =>
					Promise.resolve({
						token: 'ghs_1',
						expiresAt: EXPIRES,
						permissions: {
							issues: 'write',
							pull_requests: 'write',
							contents: 'write',
							metadata: 'read'
						}
					}),
				permissionsLink: () =>
					Promise.resolve('https://github.com/settings/apps/nightjar-ann/permissions')
			}),
			person: person('ann')
		});
		expect(failed).toBeNull();
		const line = lines.find((l) => l.name === 'App permissions');
		expect(line?.status).toBe('warn');
		expect(line?.detail).toContain('lacks Checks: read, Commit statuses: read, Actions: read,');
		expect(line?.detail).toContain('https://github.com/settings/apps/nightjar-ann/permissions');
	});

	it("fails GitHub's refusal of a token", async () => {
		const { keyFile } = appKey(dir);
		const { failed } = await runChecks(APP_CHECKS, options(), false, {
			adapters: acting(keyFile, {
				fresh: () =>
					Promise.reject(new Error('GitHub refused to get an installation token: HTTP 403'))
			}),
			person: person('ann')
		});
		expect(failed).toMatchObject({
			name: 'App token',
			detail: 'GitHub refused to get an installation token: HTTP 403'
		});
	});
});

describe('the git signing check', () => {
	// git reads only this folder's own config file: no system one, and no repo around the folder
	function git(config: string): CheckOptions {
		const global = join(dir, 'gitconfig');
		writeFileSync(global, config);
		return options({
			cwd: dir,
			env: {
				PATH: process.env.PATH,
				HOME: dir,
				GIT_CONFIG_GLOBAL: global,
				GIT_CONFIG_NOSYSTEM: '1',
				GIT_CEILING_DIRECTORIES: dirname(dir)
			}
		});
	}
	const SIGNS = '[commit]\n\tgpgsign = true\n';
	// Adapters whose Code host says whether its rules require signed commits, and keeps the branch it was asked of
	function rules(required: () => Promise<boolean>) {
		const asked: string[] = [];
		const adapters = fromPartial<Adapters>({
			requiresSignedCommits: (branch: string) => {
				asked.push(branch);
				return required();
			}
		});
		return { adapters, asked };
	}

	it("fails where the repo's rules require signed commits and git here does not sign, asking of the default branch", async () => {
		const { adapters, asked } = rules(() => Promise.resolve(true));
		const { failed } = await runChecks([signingCheck], git(''), false, { root: dir, adapters });
		expect(failed).toMatchObject({ name: 'git signing', status: 'fail' });
		expect(failed?.detail).toMatch(
			/^the repo requires signed commits, but git here does not sign: set commit\.gpgsign to true/
		);
		// a folder with no origin names no default branch
		expect(asked).toEqual(['main']);
	});

	it("fails where the repo's rules require signed commits and git is set to sign but cannot", async () => {
		const { adapters } = rules(() => Promise.resolve(true));
		const { failed } = await runChecks([signingCheck], git(SIGNS), false, { root: dir, adapters });
		expect(failed?.detail).toBe(
			'the repo requires signed commits, and git cannot sign a commit here: unlock or install the signing key, then run again.'
		);
	});

	it('gives a repo that does not require signed commits no failing line, and counts a rule it cannot read as none', async () => {
		for (const required of [
			() => Promise.resolve(false),
			() => Promise.reject(new Error('HTTP 403'))
		]) {
			const { adapters } = rules(required);
			const { lines } = await runChecks([signingCheck], git(''), false, { root: dir, adapters });
			expect(lines).toEqual([
				{
					name: 'git signing',
					status: 'ok',
					detail: 'commits unsigned',
					summary: 'commits unsigned'
				}
			]);
		}
	});

	it('reads no rules where the Code host cannot, and fails only a git that is set to sign and cannot', async () => {
		const plain = await runChecks([signingCheck], git(''), false, {
			root: dir,
			adapters: fromPartial<Adapters>({})
		});
		expect(plain.lines.map((l) => [l.status, l.detail])).toEqual([['ok', 'commits unsigned']]);
		const locked = await runChecks([signingCheck], git(SIGNS), false, { root: dir });
		expect(locked.failed?.detail).toBe(
			'git cannot sign a commit; unlock your signing key and run again.'
		);
	});
});

describe('the agent file check', () => {
	const github = { tracker: { type: 'github' as const }, signals: DEFAULT_SIGNAL_NAMES };

	it('says no line for a repo whose agent file holds no Nightjar section', async () => {
		const { lines } = await runChecks([agentFileCheck], options({ cwd: dir }), false, {
			root: dir
		});
		expect(lines).toEqual([]);
		writeFileSync(join(dir, 'AGENTS.md'), '# Mine\n');
		const again = await runChecks([agentFileCheck], options({ cwd: dir }), false, { root: dir });
		expect(again.lines).toEqual([]);
	});

	it('warns of an untouched section an older release stamped in AGENTS.md, and fails nothing', async () => {
		writeFileSync(join(dir, 'AGENTS.md'), `# Mine\n\n${renderAgentSection(github, '0.0.1')}`);
		const { lines, failed } = await runChecks([agentFileCheck], options({ cwd: dir }), false, {
			root: dir
		});
		expect(failed).toBeNull();
		expect(lines).toHaveLength(1);
		expect(lines[0]).toMatchObject({ name: 'agent file', status: 'warn' });
		expect(lines[0]?.detail).toContain('written by release 0.0.1');
		expect(lines[0]?.detail).toContain('run `nightjar upgrade` to bring it up to date');
	});
});

describe('the copied skills check', () => {
	const skill = (name: string) => join(dir, '.claude', 'skills', name, 'SKILL.md');
	const put = (name: string, text: string) => {
		mkdirSync(join(dir, '.claude', 'skills', name), { recursive: true });
		writeFileSync(skill(name), text);
	};
	const run = () => runChecks([skillCopiesCheck], options({ cwd: dir }), false, { root: dir });

	it('says no line for a repo with no copied skill, or only current ones', async () => {
		expect((await run()).lines).toEqual([]);
		put('nightjar-setup', renderSkill('setup'));
		expect((await run()).lines).toEqual([]);
	});

	it('warns of each stale copy, saying whether it was edited, and fails nothing', async () => {
		put('nightjar-setup', renderSkill('setup', '0.0.1'));
		put('nightjar-feature', `${renderSkill('feature', '0.0.1')}Mine.\n`);
		put('nightjar-diagnose', '---\nname: nightjar-diagnose\n---\n');
		const { lines, failed } = await run();
		expect(failed).toBeNull();
		expect(lines.map((l) => [l.name, l.status])).toEqual([
			['skill nightjar-setup', 'warn'],
			['skill nightjar-feature', 'warn'],
			['skill nightjar-diagnose', 'warn']
		]);
		const [untouched, edited, unrecorded] = lines.map((l) => l.detail);
		expect(untouched).toContain('written by release 0.0.1');
		expect(untouched).toContain('is untouched; run `nightjar upgrade`');
		expect(edited).toContain('was edited since');
		expect(edited).toContain('to update it by hand');
		expect(unrecorded).toContain('records no release or hash');
		expect(unrecorded).toContain('to update it by hand');
	});

	it('is one of the checks doctor runs', () => {
		expect(CHECKS).toContain(skillCopiesCheck);
	});
});

describe('the Sources check and a template Workflow', () => {
	const sourcesCheck = CHECKS.find((c) => c.name === 'Sources');

	async function lineOf(asked: string | null, workflows: Config['workflows']) {
		writeFileSync(
			join(dir, 'flow.md'),
			`# Alert\n\n${asked === null ? '' : `**Workflow:** ${asked}\n\n`}## Ticket 1: Look\n\nRead it.\n\n### Acceptance criteria\n\n- [ ] a note says why\n`
		);
		const config = fromPartial<Config>({
			sources: { weekly: { type: 'schedule', cron: '@weekly', template: 'flow.md' } },
			...(workflows === undefined ? {} : { workflows })
		});
		const { lines } = await runChecks(
			sourcesCheck ? [sourcesCheck] : [],
			options({ cwd: dir }),
			false,
			{ root: dir, loaded: { config, rules: null } }
		);
		return lines[0];
	}

	const WORKFLOWS = fromPartial<Config['workflows']>({
		Design: { steps: [{ name: 'tidy', prompt: 'tidy up', point: 'afterAllTickets' }] }
	});

	it('fails a Source whose template names a Workflow factory.json lacks, with the Workflows known', async () => {
		const line = await lineOf('review', WORKFLOWS);
		expect(line?.status).toBe('fail');
		expect(line?.detail).toContain(
			'template flow.md: its `**Workflow:**` line names `review`, which is no Workflow. The Workflows known: `Design`.'
		);
	});

	it('passes a Source whose template names a defined Workflow in any case, or none', async () => {
		expect((await lineOf('design', WORKFLOWS))?.status).toBe('ok');
		expect((await lineOf(null, undefined))?.status).toBe('ok');
	});
});

describe('the Sources check and an alertmanager Source', () => {
	const sourcesCheck = CHECKS.find((c) => c.name === 'Sources');

	let am: FakeAlertmanager;
	beforeEach(() => {
		am = new FakeAlertmanager();
	});

	async function lineOf(
		env: Record<string, string>,
		fetch: AlertmanagerFetch = am.alertmanager,
		readsSources = true
	) {
		const config = fromPartial<Config>({
			sources: {
				cluster: {
					type: 'alertmanager',
					url: ALERTMANAGER_URL,
					tokenEnv: 'GRAFANA_TOKEN',
					cron: '*/5 * * * *',
					receiver: 'critical',
					matchers: ['namespace!~"preview-.*"'],
					template: 'alertmanager'
				}
			},
			workflows: fromPartial<Config['workflows']>({
				exploration: { steps: [], prompt: 'answer it in a note' }
			})
		});
		const { lines } = await runChecks(
			sourcesCheck ? [sourcesCheck] : [],
			options({
				cwd: dir,
				env,
				alertmanager: fetch,
				readsSources,
				now: () => new Date(2026, 10, 3, 12, 0)
			}),
			false,
			{ root: dir, loaded: { config, rules: null } }
		);
		return lines[0];
	}

	const WITH_TOKEN = { GRAFANA_TOKEN: ALERTMANAGER_TOKEN };
	const NOW = `alertmanager at ${ALERTMANAGER_URL}, next read 2026-11-03 12:05, template alertmanager is in shape`;

	it('lists the groups it takes now by their labels and alert count, after where it reads and when it next reads', async () => {
		am.fire(
			crashLoopGroup(['api-1', 'api-2', 'api-3']),
			crashLoopGroup(['web-1'], { namespace: 'blog' })
		);
		const line = await lineOf(WITH_TOKEN);
		expect(line).toMatchObject({ name: 'Source cluster', status: 'ok' });
		expect(line?.detail).toBe(
			`${NOW}\n2 groups match now:\n  alertname=KubePodCrashLooping, namespace=shop (3 alerts)\n  alertname=KubePodCrashLooping, namespace=blog (1 alert)`
		);
	});

	it("reads nothing for a build's checks, which leave readsSources off, and still says where it reads and when", async () => {
		am.fire(crashLoopGroup(['api-1']));
		const line = await lineOf(WITH_TOKEN, am.alertmanager, false);
		expect(am.asked).toEqual([]);
		expect(line).toMatchObject({ status: 'ok', detail: NOW });
	});

	it('says none match now, and still passes', async () => {
		const line = await lineOf(WITH_TOKEN);
		expect(line?.status).toBe('ok');
		expect(line?.detail).toBe(`${NOW}\nnone match now`);
	});

	it('sends one read through its receiver and matchers with the token as a bearer, and nothing else', async () => {
		am.fire(crashLoopGroup(['api-1']));
		await lineOf(WITH_TOKEN);
		expect(am.asked).toHaveLength(1);
		const asked = am.asked[0];
		expect(asked?.url.pathname).toBe('/api/alertmanager/abc123/api/v2/alerts/groups');
		expect(asked?.url.searchParams.get('receiver')).toBe('critical');
		expect(asked?.url.searchParams.getAll('filter')).toEqual(['namespace!~"preview-.*"']);
		expect(asked?.headers.authorization).toBe(`Bearer ${ALERTMANAGER_TOKEN}`);
	});

	it('fails it while its token variable is not set, as intake refuses to start it, and reads nothing', async () => {
		const line = await lineOf({});
		expect(line?.status).toBe('fail');
		expect(line?.detail).toContain(
			'GRAFANA_TOKEN is not set; put the Alertmanager token in that variable'
		);
		expect(am.asked).toEqual([]);
	});

	it('fails it, saying the token is refused, on a 401', async () => {
		const line = await lineOf({ GRAFANA_TOKEN: 'a-token-grafana-does-not-know' });
		expect(line?.status).toBe('fail');
		expect(line?.detail).toContain('Alertmanager refused the token (401)');
		expect(line?.detail).not.toContain('a-token-grafana-does-not-know');
	});

	it('fails it, saying the token is refused, on a 403', async () => {
		const forbidden: AlertmanagerFetch = () =>
			Promise.resolve({ status: 403, text: () => Promise.resolve('{"message":"Forbidden"}') });
		const line = await lineOf(WITH_TOKEN, forbidden);
		expect(line?.status).toBe('fail');
		expect(line?.detail).toContain('Alertmanager refused the token (403)');
	});

	it('fails it, saying Alertmanager cannot be reached, when the connection fails', async () => {
		for (const failure of ['refused', 'unreachable'] as const) {
			am.failure = failure;
			const line = await lineOf(WITH_TOKEN);
			expect(line?.status).toBe('fail');
			expect(line?.detail).toContain('could not reach Alertmanager');
		}
	});

	it('fails it, saying the answer cannot be read, when it is not JSON or not a list of groups', async () => {
		am.failure = 'bad json';
		const html = await lineOf(WITH_TOKEN);
		expect(html?.status).toBe('fail');
		expect(html?.detail).toContain('Alertmanager answered with what is not JSON');
		const object: AlertmanagerFetch = () =>
			Promise.resolve({ status: 200, text: () => Promise.resolve('{"groups":[]}') });
		const wrong = await lineOf(WITH_TOKEN, object);
		expect(wrong?.status).toBe('fail');
		expect(wrong?.detail).toContain('not a list of alert groups');
	});

	it('prints the token in no line, whether the read works or fails', async () => {
		am.fire(crashLoopGroup(['api-1']));
		const worked = await lineOf(WITH_TOKEN);
		am.failure = 'unreachable';
		const failed = await lineOf(WITH_TOKEN);
		for (const line of [worked, failed]) {
			expect(JSON.stringify(line)).not.toContain(ALERTMANAGER_TOKEN);
		}
	});
});
