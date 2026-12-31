// `nightjar doctor` by its output, over a machine of stand-ins for gh, az and claude.
import { spawnSync } from 'node:child_process';
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fromPartial } from '@total-typescript/shoehorn';
import {
	ALERTMANAGER_TOKEN,
	ALERTMANAGER_URL,
	crashLoopGroup,
	FakeAlertmanager
} from './fakes/alertmanager.js';
import { oneEscape } from './fakes/github.js';
import { addProfile, machine, type Machine, type SandboxTool, type Tool } from './fakes/machine.js';
import type { Adapters } from './adapters.js';
import { FakeTestMerges } from './fakes/test-merges.js';
import { FakeTracker } from './fakes/tracker.js';
import {
	checkMachine,
	conflictsCheck,
	leftWorkingCheck,
	publishCheck,
	pullChecksCheck,
	pushProtectionCheck,
	type CheckOptions
} from './checks.js';
import type { PushProtection } from './code-host.js';
import type { PersonConfig } from './person-config.js';
import { loadConfig, type Config } from './config.js';
import { dryRunReady, failures, printLines } from './doctor.js';
import { featureMarker } from './build.js';
import { fileLogbook } from './logbook.js';
import { publishMark } from './publish.js';
import { FakeCodeHost } from './fakes/code-host.js';
import type { FakeGitHub } from './github/fake-github.js';
import { appKey, FakeGitHubApp } from './github/fake-app.js';
import { runNightjar } from './main.js';
import type { Os } from './sandbox.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';

let out: string[];
let err: string[];
let m: Machine;
let github: FakeGitHub;
beforeEach(() => {
	out = [];
	err = [];
	github = oneEscape();
	vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
	vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
});
afterEach(() => {
	vi.restoreAllMocks();
	m.remove();
});

// a Linux that is not WSL; the sandbox check finds bwrap and socat among the stand-ins
const LINUX: Os = { platform: 'linux', kernel: '' };

const GITHUB = {
	tracker: { type: 'github' },
	codeHost: { type: 'github' },
	check: 'make check',
	allowedCommands: ['make check']
};

// what the Ticket contract asks of a body
const CRITERIA = '## Acceptance criteria\n\n- [ ] It works';

async function doctor(
	over: { without?: Tool[]; env?: Record<string, string>; argv?: string[] } = {}
) {
	m = machine(over.without);
	m.writeConfig(GITHUB);
	// a machine without gh has none to answer, whatever a fake GitHub would say
	return start({ ...over, realGh: over.without?.includes('gh') ?? false });
}

function start(over: { env?: Record<string, string>; argv?: string[]; realGh?: boolean } = {}) {
	return runNightjar(over.argv ?? ['doctor'], {
		os: LINUX,
		cwd: m.root,
		env: { ...m.env, ...over.env },
		...(over.realGh === true ? {} : { gh: github.gh })
	});
}

// the dry run over the machine's checkout; `merges` stands in for git's test merges
const dryRunOn = (
	ready: { adapters: Adapters; assignee: string; config: Config },
	merges = new FakeTestMerges()
) => dryRunReady({ ...ready, root: m.root, baseBranch: 'main', env: m.env }, merges.of);

describe('nightjar doctor', () => {
	it('names each check it passed, and what it would build', async () => {
		expect(await doctor()).toBe(0);
		expect(err).toEqual([]);
		expect(out).toEqual(
			expect.arrayContaining([
				'  ok    API key: none set, so sessions bill your Claude plan',
				`  ok    Node: ${process.versions.node}`,
				`  ok    git checkout: ${m.root}`,
				'  ok    factory.json: read',
				'  ok    Tracker: gh as ann on o/r',
				'  ok    Code host: o/r',
				'  ok    reach: repo, one run for o/r',
				`  ok    claude: 2.1.314 (Claude Code), ann@x.io (Acme), max plan, claude.ai login, config ${m.env.HOME}/.claude`,
				'  ok    git signing: commits unsigned',
				'nightjar: would build #1 One escape'
			])
		);
		expect(github.calls.filter((c) => c.method !== 'GET')).toEqual([]);
	});

	it('says the reach of a Home repo that sets tracker.reach to "owner"', async () => {
		m = machine();
		m.writeConfig({ ...GITHUB, tracker: { type: 'github', reach: 'owner' } });
		expect(await start()).toBe(0);
		expect(out).toContain('  ok    reach: owner, one run for the repos of o');
	});

	it('lists the Features of every repo of the owner with reach "owner", and would skip one that names a repo of another owner', async () => {
		m = machine();
		m.writeConfig({ ...GITHUB, tracker: { type: 'github', reach: 'owner' } });
		const lone = (title: string, body: string) => ({
			title,
			body,
			state: 'open' as const,
			labels: ['factory-go'],
			assignees: ['ann']
		});
		github.other('o/other').issue(lone('Over there', CRITERIA));
		const far = github.issue(lone('Far away', '**Repo:** p/elsewhere'));
		expect(await start()).toBe(0);
		expect(out.filter((l) => l.startsWith('nightjar:'))).toEqual([
			'nightjar: would build #1 One escape',
			'nightjar: would build o/other#1 Over there (a lone issue)',
			'nightjar: Not building',
			`nightjar:   #${String(far)} Far away: would be skipped: its \`**Repo:**\` line names \`p/elsewhere\`, which is not a repo of \`o\`, the owner this run builds in`
		]);
	});

	it('names a Feature with the Go that is assigned to nobody, and one assigned to someone else, each with its fix, and builds neither', async () => {
		m = machine();
		m.writeConfig(GITHUB);
		const lone = (title: string, assignees: string[]) => ({
			title,
			body: 'Some words.',
			state: 'open' as const,
			labels: ['factory-go'],
			assignees
		});
		const nobody = github.issue(lone('Nobody’s', []));
		const theirs = github.issue(lone('Bob’s', ['bob']));
		expect(await start()).toBe(0);
		expect(out.filter((l) => l.startsWith('nightjar:'))).toEqual([
			'nightjar: would build #1 One escape',
			'nightjar: Not building',
			`nightjar:   #${String(nobody)} Nobody’s: carries the Go but is assigned to nobody; assign it to yourself`,
			`nightjar:   #${String(theirs)} Bob’s: carries the Go but is assigned to @bob; a run of theirs builds it`
		]);
		expect(github.calls.filter((c) => c.method !== 'GET')).toEqual([]);
	});

	describe('with tracker.reach "owner", the Signal labels of each repo that holds Features', () => {
		const NAMES = Object.values(DEFAULT_SIGNAL_NAMES);
		const labelsLine = () => out.find((l) => l.includes('Signal labels:')) ?? '';
		const committed = (repo: FakeGitHub) => repo.commitFile('factory.json', '{}');
		const labelled = (repo: FakeGitHub, names: readonly string[] = NAMES) => {
			for (const name of names) repo.addRepoLabel(name);
		};
		beforeEach(() => {
			m = machine();
			m.writeConfig({ ...GITHUB, tracker: { type: 'github', reach: 'owner' } });
		});

		it('lists each repo with a factory.json that lacks a Signal label, naming the labels, and no other', async () => {
			committed(github);
			labelled(github);
			const other = github.other('o/other');
			committed(other);
			labelled(other, ['factory-go', 'ready-for-agent', 'agent-working', 'ready-for-human']);
			// a repo with no factory.json holds no Features, so it is not asked for labels
			github.other('o/bare');
			// an archived repo takes no label
			const old = github.other('o/old');
			committed(old);
			old.archive();
			expect(await start()).toBe(0);
			expect(labelsLine()).toMatch(
				/^ {2}warn {2}Signal labels: 1 repo of o with a factory\.json lacks a Signal label/
			);
			expect(labelsLine()).toContain('run `nightjar init` in each to create them');
			expect(labelsLine()).toContain('\n        o/other: needs-info, factory-explore');
			expect(labelsLine()).not.toContain('o/bare');
			expect(labelsLine()).not.toContain('o/old');
			expect(labelsLine()).not.toContain('o/r:');
			expect(github.calls.filter((c) => c.method !== 'GET')).toEqual([]);
		});

		it('names every repo that lacks one, each with its own labels', async () => {
			committed(github);
			const other = github.other('o/other');
			committed(other);
			labelled(other, ['factory-go']);
			expect(await start()).toBe(0);
			const line = labelsLine();
			expect(line).toContain('2 repos of o with a factory.json lack a Signal label');
			expect(line).toContain(`\n        o/r: ${NAMES.join(', ')}`);
			expect(line).toContain('\n        o/other: ready-for-agent, ');
		});

		it('says so when every repo with a factory.json has every Signal label', async () => {
			committed(github);
			labelled(github);
			const other = github.other('o/other');
			committed(other);
			// GitHub keeps label names without regard to case
			labelled(
				other,
				NAMES.map((n) => n.toUpperCase())
			);
			github.other('o/bare');
			expect(await start()).toBe(0);
			expect(out).toContain(
				'  ok    Signal labels: every Signal label is on 2 repos of o with a factory.json: o/r, o/other'
			);
		});

		it('says so when no repo of the owner has a committed factory.json yet', async () => {
			expect(await start()).toBe(0);
			expect(out).toContain(
				'  ok    Signal labels: no repo of o has a committed factory.json yet, so there is none to check'
			);
		});

		it("checks an organization's private repos too", async () => {
			committed(github);
			github.ownedByOrganization();
			// only the organization's own listing holds a private repo
			const secret = github.other('o/secret');
			secret.makePrivate();
			committed(secret);
			expect(await start()).toBe(0);
			expect(labelsLine()).toContain('o/r: ');
			expect(labelsLine()).toContain('o/secret: ');
		});

		it('warns, and fails nothing, when the repos cannot be listed', async () => {
			// a gh that refuses the listing, as a token without the right to read the owner's repos does
			const gh: typeof github.gh = (args) =>
				args.some((a) => a.includes('/repos?'))
					? Promise.resolve({ ok: false, out: '', err: 'gh: Forbidden (HTTP 403)', missing: false })
					: github.gh(args);
			expect(await runNightjar(['doctor'], { os: LINUX, cwd: m.root, env: m.env, gh })).toBe(0);
			expect(labelsLine()).toMatch(/warn {2}Signal labels: could not read the repos of o: .*403/);
		});

		it('says nothing of labels where reach is "repo"', async () => {
			m = machine();
			m.writeConfig(GITHUB);
			expect(await start()).toBe(0);
			expect(labelsLine()).toBe('');
			expect(github.calls.some((c) => c.path === 'users/o')).toBe(false);
		});
	});

	describe('signed commits', () => {
		const setToSign = () =>
			writeFileSync(m.env.GIT_CONFIG_GLOBAL ?? '', '[commit]\n\tgpgsign = true\n');

		it('fails where the repo requires signed commits and git cannot sign here', async () => {
			github.requireSignedCommits();
			m = machine();
			m.writeConfig(GITHUB);
			setToSign();
			expect(await start()).toBe(2);
			expect(err.join('\n')).toMatch(
				/FAIL {2}git signing: the repo requires signed commits, and git cannot sign a commit here/
			);
		});

		it('fails where the repo requires signed commits and git is not set to sign', async () => {
			github.requireSignedCommits();
			expect(await doctor()).toBe(2);
			expect(err.join('\n')).toMatch(
				/FAIL {2}git signing: the repo requires signed commits, but git here does not sign/
			);
		});

		it('gives a repo that does not require them no failing line', async () => {
			expect(await doctor()).toBe(0);
			expect(out).toContain('  ok    git signing: commits unsigned');
			expect(err).toEqual([]);
		});
	});

	it('is what --dry-run does', async () => {
		expect(await doctor({ argv: ['--dry-run'] })).toBe(0);
		expect(out).toContain('nightjar: would build #1 One escape');
	});

	it('runs every check when gh and claude are both signed out, and says how to fix each', async () => {
		github.signOut();
		const code = await doctor({ env: { FAKE_CLAUDE_SIGNED_OUT: '1' } });
		expect(code).toBe(2);
		const said = err.join('\n');
		expect(said).toMatch(/FAIL {2}Tracker: .*run `gh auth login`/);
		expect(said).toMatch(/FAIL {2}Code host: .*run `gh auth login`/);
		expect(said).toMatch(
			/FAIL {2}claude: .*not signed in.*type \/login, or pass another --profile/
		);
		// the checks that passed are still listed
		expect(out).toContain('  ok    factory.json: read');
		expect(out.join('\n')).not.toContain('would build');
	});

	it('says where to get gh and claude when they are not installed', async () => {
		const code = await doctor({ without: ['gh', 'claude'] });
		expect(code).toBe(2);
		const said = err.join('\n');
		expect(said).toMatch(/FAIL {2}Tracker: gh is not on the PATH.*https:\/\/cli\.github\.com/);
		expect(said).toMatch(/FAIL {2}claude: claude is not on the PATH.*https:\/\/claude\.com/);
	});

	it('fails a checkout with no origin, which no build could fetch from', async () => {
		m = machine();
		m.writeConfig(GITHUB);
		spawnSync('git', ['remote', 'remove', 'origin'], { cwd: m.root, env: m.env });
		expect(await start()).toBe(2);
		expect(err.join('\n')).toMatch(/FAIL {2}git origin: .*git remote add origin/);
	});

	it('does not ask a signed-in claude when the person chose the API key', async () => {
		const code = await doctor({
			argv: ['doctor', '--use-api-key'],
			env: { ANTHROPIC_API_KEY: 'sk-test', FAKE_CLAUDE_SIGNED_OUT: '1' }
		});
		expect(code).toBe(0);
		expect(out).toContain('  ok    API key: ANTHROPIC_API_KEY chosen');
		expect(out).toContain('  ok    claude: 2.1.314 (Claude Code), billing ANTHROPIC_API_KEY');
		expect(m.calls('claude')).not.toContain('auth status');
	});

	it("runs the sessions' own environment through --profile, naming the login it finds", async () => {
		const code = await doctor({
			argv: ['doctor', '--profile', 'work'],
			env: { CLAUDE_CODE_OAUTH_TOKEN: 'tok', CLAUDE_CONFIG_DIR: '/elsewhere' }
		});
		expect(code).toBe(0);
		expect(m.calls('claude')).toContain(
			`auth status --json [dir=${m.env.HOME}/.claude-work token=]`
		);
		expect(out).toContain(
			`  ok    claude: 2.1.314 (Claude Code), ann@work.example (Globex), max plan, claude.ai login, config ${m.env.HOME}/.claude-work`
		);
	});

	it('says a token’s account is not known, how to pick one by name, where the token came from and the folder, and never the token', async () => {
		expect(await doctor({ env: { CLAUDE_CODE_OAUTH_TOKEN: 'env-tok' } })).toBe(0);
		expect(out).toContain(
			`  ok    claude: 2.1.314 (Claude Code), a saved token, account not known (--profile NAME picks an account by name), config ${m.env.HOME}/.claude, token from CLAUDE_CODE_OAUTH_TOKEN`
		);
		expect([...out, ...err].join('\n')).not.toContain('env-tok');
	});

	describe('over the profiles on the machine', () => {
		const ACME = { email: 'ann@x.io', organization: 'Acme' };
		const GLOBEX = { email: 'ann@work.example', organization: 'Globex' };
		const said = () => out.filter((l) => /^ {2}\w+ +(profiles?\b|saved token)/.test(l));
		beforeEach(() => {
			m = machine();
			m.writeConfig(GITHUB);
		});

		it('lists each that is signed in with its account, ~/.claude as default, and leaves out one signed out, failing or hanging', async () => {
			addProfile(m, 'default', ACME);
			addProfile(m, 'work', GLOBEX);
			addProfile(m, 'out', 'signed out');
			addProfile(m, 'broken', 'fails');
			addProfile(m, 'hung', 'hangs');
			expect(await start()).toBe(0);
			expect(err).toEqual([]);
			expect(said()).toEqual([
				`  ok    profile default: ann@x.io (Acme), config ${m.env.HOME}/.claude`,
				`  ok    profile work: ann@work.example (Globex), config ${m.env.HOME}/.claude-work`
			]);
		});

		it('warns, without failing, where two are signed in to one account, with the command to sign one in again', async () => {
			addProfile(m, 'personal', GLOBEX);
			const work = addProfile(m, 'work', GLOBEX);
			expect(await start()).toBe(0);
			expect(err).toEqual([]);
			expect(said().at(-1)).toBe(
				`  warn  profiles: the profiles personal and work are signed in to one Claude account, ann@work.example (Globex), so they share one limit. To give work another account, sign it in again: CLAUDE_CONFIG_DIR=${work} claude auth login`
			);
		});

		it('does not warn of one email in two organizations', async () => {
			addProfile(m, 'personal', { ...GLOBEX, organization: 'Initech' });
			addProfile(m, 'work', GLOBEX);
			expect(await start()).toBe(0);
			expect(said()).toHaveLength(2);
			expect(said().join('\n')).not.toContain('warn');
		});

		it('names the folder’s own account and its --profile on a saved token, as a plain line', async () => {
			addProfile(m, 'default', ACME);
			addProfile(m, 'work', GLOBEX);
			expect(await start({ env: { CLAUDE_CODE_OAUTH_TOKEN: 'tok' } })).toBe(0);
			expect(said().at(-1)).toBe(
				`  ok    saved token: used in place of the login of ${m.env.HOME}/.claude, which is ann@x.io (Acme); --profile default uses that account`
			);
			expect(said().join('\n')).not.toContain('warn');
		});

		it('still lists them when the login of the run itself is signed out', async () => {
			addProfile(m, 'default', 'signed out');
			addProfile(m, 'work', GLOBEX);
			expect(await start()).toBe(2);
			expect(err.join('\n')).toContain('claude is not signed in');
			expect(said()).toHaveLength(1);
			expect(said()[0]).toContain('profile work: ann@work.example');
		});

		it('asks none with --use-api-key', async () => {
			addProfile(m, 'work', GLOBEX);
			const env = { ANTHROPIC_API_KEY: 'sk-test' };
			expect(await start({ argv: ['doctor', '--use-api-key'], env })).toBe(0);
			expect(m.calls('claude')).not.toContain('auth status');
		});
	});

	describe('over a Login pool', () => {
		const ACME = { email: 'ann@x.io', organization: 'Acme' };
		const GLOBEX = { email: 'ann@work.example', organization: 'Globex' };
		const pool = (...profiles: string[]) => {
			mkdirSync(join(m.env.HOME ?? '', '.config', 'nightjar'), { recursive: true });
			writeFileSync(
				join(m.env.HOME ?? '', '.config', 'nightjar', 'config.json'),
				JSON.stringify({ profiles })
			);
		};
		const said = () =>
			out.filter((l) => /^ {2}\w+ +(login |Login pool|profiles?\b|saved token)/.test(l));
		beforeEach(() => {
			m = machine();
			m.writeConfig(GITHUB);
		});

		it('lists each login with its account, warns on a signed-out one with how to sign it in, and exits 0', async () => {
			const gone = addProfile(m, 'gone', 'signed out');
			const work = addProfile(m, 'work', GLOBEX);
			addProfile(m, 'default', ACME);
			addProfile(m, 'spare', { ...ACME, organization: 'Initech' });
			pool('gone', 'work', 'default');
			expect(await start({ env: { CLAUDE_CODE_OAUTH_TOKEN: 'tok' } })).toBe(0);
			expect(err).toEqual([]);
			expect(out).toContain(
				`  ok    claude: 2.1.314 (Claude Code), ann@work.example (Globex), claude.ai login, config ${work}, the login work of your Login pool`
			);
			expect(said()).toEqual([
				`  warn  login gone: not signed in, config ${gone}, so a run passes over it. To sign it in: CLAUDE_CONFIG_DIR=${gone} claude auth login`,
				`  ok    login work: ann@work.example (Globex), config ${work}`,
				`  ok    login default: ann@x.io (Acme), config ${m.env.HOME}/.claude`,
				// a profile outside the pool is still listed
				`  ok    profile spare: ann@x.io (Initech), config ${m.env.HOME}/.claude-spare`
			]);
		});

		it('says once that two logins on one account count as one', async () => {
			addProfile(m, 'personal', GLOBEX);
			addProfile(m, 'work', GLOBEX);
			pool('work', 'personal');
			expect(await start()).toBe(0);
			expect(out.filter((l) => l.includes('signed in to one Claude account'))).toEqual([
				'  warn  Login pool: work and personal in your Login pool are signed in to one Claude account, ann@work.example (Globex), so they count as one login: work is used'
			]);
		});

		it('fails when none is signed in, naming each with how to sign it in', async () => {
			const gone = addProfile(m, 'gone', 'signed out');
			const out1 = addProfile(m, 'out', 'signed out');
			pool('gone', 'out');
			expect(await start()).toBe(2);
			const fault = err.join('\n');
			expect(fault).toMatch(/FAIL {2}claude: no login of your Login pool .* is signed in/);
			for (const folder of [gone, out1])
				expect(fault).toContain(`CLAUDE_CONFIG_DIR=${folder} claude auth login`);
		});

		it('refuses profile and profiles together, naming both', async () => {
			mkdirSync(join(m.env.HOME ?? '', '.config', 'nightjar'), { recursive: true });
			writeFileSync(
				join(m.env.HOME ?? '', '.config', 'nightjar', 'config.json'),
				JSON.stringify({ profile: 'work', profiles: ['work'] })
			);
			expect(await start()).toBe(2);
			expect(err.join('\n')).toMatch(/FAIL {2}config\.json: .*profile or profiles, not both/);
		});
	});

	describe("on macOS, the token in the Keychain item the guide's setup makes", () => {
		const MAC: Os = { platform: 'darwin', kernel: '' };
		// a `security` that holds one token, for ann, under the guide's service name
		const keychain = () => {
			const path = join(m.base, 'bin', 'security');
			writeFileSync(
				path,
				`#!/bin/bash\necho "$*" >> "${m.base}/security-calls.txt"\n[ "$*" = "find-generic-password -a ann -s claude-code-oauth-token -w" ] && echo kc-tok && exit 0\necho "security: The specified item could not be found in the keychain." >&2; exit 44\n`,
				{ mode: 0o755 }
			);
		};
		const onMac = (over: { env?: Record<string, string>; argv?: string[] } = {}) =>
			runNightjar(over.argv ?? ['doctor'], {
				os: MAC,
				cwd: m.root,
				env: { ...m.env, USER: 'ann', ...over.env },
				gh: github.gh
			});
		const asked = () => {
			try {
				return readFileSync(join(m.base, 'security-calls.txt'), 'utf8');
			} catch {
				return '';
			}
		};

		beforeEach(() => {
			m = machine();
			m.writeConfig(GITHUB);
			keychain();
		});

		it('gives the sessions that token when the environment holds none, and says where it came from', async () => {
			expect(await onMac({ env: { CLAUDE_CONFIG_DIR: '/signed-out' } })).toBe(0);
			expect(m.calls('claude')).toContain('auth status --json [dir=/signed-out token=kc-tok]');
			expect(out).toContain(
				'  ok    claude: 2.1.314 (Claude Code), a saved token, account not known (--profile NAME picks an account by name), config /signed-out, token from the Keychain'
			);
			expect(out.join('\n')).not.toContain('kc-tok');
		});

		it('keeps a token the environment already holds, without asking the Keychain', async () => {
			expect(await onMac({ env: { CLAUDE_CODE_OAUTH_TOKEN: 'env-tok' } })).toBe(0);
			expect(m.calls('claude')).toContain('token=env-tok');
			expect(asked()).toBe('');
		});

		it('leaves the Keychain alone under --profile, whose folder the token would beat', async () => {
			expect(await onMac({ argv: ['doctor', '--profile', 'work'] })).toBe(0);
			expect(m.calls('claude')).toContain(`[dir=${m.env.HOME}/.claude-work token=]`);
			expect(asked()).toBe('');
		});

		it('leaves the Keychain alone over a Login pool too', async () => {
			mkdirSync(join(m.env.HOME ?? '', '.config', 'nightjar'), { recursive: true });
			writeFileSync(
				join(m.env.HOME ?? '', '.config', 'nightjar', 'config.json'),
				JSON.stringify({ profiles: ['work'] })
			);
			expect(await onMac()).toBe(0);
			expect(m.calls('claude')).not.toContain('kc-tok');
			expect(asked()).toBe('');
		});

		it('goes on with the environment as it is when the Keychain has no such item', async () => {
			expect(await onMac({ env: { USER: 'bob' } })).toBe(0);
			expect(m.calls('claude')).toContain('auth status --json [dir= token=]');
			expect(out.join('\n')).not.toContain('Keychain');
		});
	});

	it("takes the profile from the person's config.json when --profile is not given", async () => {
		m = machine();
		m.writeConfig(GITHUB);
		mkdirSync(join(m.env.HOME ?? '', '.config', 'nightjar'), { recursive: true });
		writeFileSync(
			join(m.env.HOME ?? '', '.config', 'nightjar', 'config.json'),
			JSON.stringify({ profile: 'work' })
		);
		expect(await start()).toBe(0);
		expect(m.calls('claude')).toContain(`dir=${m.env.HOME}/.claude-work`);
		// and --profile beats it
		expect(await start({ argv: ['doctor', '--profile', 'default'] })).toBe(0);
		expect(m.calls('claude')).toMatch(/auth status --json \[dir= token=\]/);
	});

	it("says how many Slots the person's config.json sets", async () => {
		m = machine();
		m.writeConfig(GITHUB);
		const person = (value: unknown) => {
			mkdirSync(join(m.env.HOME ?? '', '.config', 'nightjar'), { recursive: true });
			writeFileSync(
				join(m.env.HOME ?? '', '.config', 'nightjar', 'config.json'),
				JSON.stringify(value)
			);
		};
		expect(await start()).toBe(0);
		expect(out.join('\n')).toMatch(/config\.json: .*, 1 Slot,/);
		out.length = 0;
		person({ parallel: 3 });
		expect(await start()).toBe(0);
		expect(out.join('\n')).toMatch(/config\.json: .*, 3 Slots,/);
	});

	it("shows the Usage reserve the person's config.json keeps, and says nothing of one when there is none", async () => {
		m = machine();
		m.writeConfig(GITHUB);
		expect(await start()).toBe(0);
		expect(out.join('\n')).not.toContain('usageReserve');
		out.length = 0;
		mkdirSync(join(m.env.HOME ?? '', '.config', 'nightjar'), { recursive: true });
		writeFileSync(
			join(m.env.HOME ?? '', '.config', 'nightjar', 'config.json'),
			JSON.stringify({ usageReserve: 20 })
		);
		expect(await start()).toBe(0);
		expect(out.join('\n')).toMatch(
			/config\.json: .*, keeping 20% of each usage window for you \(usageReserve\)/
		);
	});

	it("shows that the person's config.json lets Nightjar spend past the plan into paid overage, and says nothing of it otherwise", async () => {
		m = machine();
		m.writeConfig(GITHUB);
		expect(await start()).toBe(0);
		expect(out.join('\n')).not.toContain('useOverage');
		out.length = 0;
		mkdirSync(join(m.env.HOME ?? '', '.config', 'nightjar'), { recursive: true });
		writeFileSync(
			join(m.env.HOME ?? '', '.config', 'nightjar', 'config.json'),
			JSON.stringify({ useOverage: true })
		);
		expect(await start()).toBe(0);
		expect(out.join('\n')).toMatch(
			/config\.json: .*, may spend past your plan into paid overage \(useOverage\)/
		);
	});

	it('refuses a repo with no check command, reaching no Tracker', async () => {
		m = machine();
		const { check: _check, ...without } = GITHUB;
		m.writeConfig(without);
		expect(await start()).toBe(2);
		expect(err.join('\n')).toContain(
			'FAIL  factory.json: check: missing: name the command that checks the work'
		);
		expect(out.join('\n')).toContain('  skip  Tracker: needs a usable factory.json');
		expect(github.calls).toEqual([]);
	});

	it('says to run init when there is no factory.json', async () => {
		m = machine();
		expect(await start()).toBe(2);
		expect(err.join('\n')).toContain('run `nightjar init`');
	});

	it('tells an Azure DevOps person to run az login, or set a token', async () => {
		m = machine();
		m.writeConfig({
			...GITHUB,
			tracker: {
				type: 'azure-devops',
				organization: 'contoso',
				project: 'Fab',
				featureType: 'Feature'
			}
		});
		expect(await start({ env: { FAKE_AZ_SIGNED_OUT: '1' } })).toBe(2);
		expect(err.join('\n')).toMatch(/FAIL {2}Tracker: .*az login.*AZURE_DEVOPS_EXT_PAT/);
	});
});

describe('nightjar doctor over the Pull-check pass', () => {
	it('says nothing with the pass off, or a Code host that reports Pull checks', async () => {
		expect(await doctor()).toBe(0);
		expect(out.join('\n')).not.toContain('Pull checks');
		out = [];
		m.writeConfig({ ...GITHUB, pullChecks: { enabled: true } });
		expect(await start()).toBe(0);
		expect(out.join('\n')).not.toContain('Pull checks');
		expect(err).toEqual([]);
	});

	it('warns, without failing, when the pass is on and the Code host cannot report Pull checks', async () => {
		m = machine();
		m.writeConfig({ ...GITHUB, pullChecks: { enabled: true } });
		const config = loadConfig(m.root);
		const without = fromPartial<Adapters>({ codeHost: {} });
		const run = (adapters: Adapters, loaded: { config: Config; rules: null }) =>
			pullChecksCheck.run({ adapters, loaded }, fromPartial<CheckOptions>({}));
		const passed = await run(without, { config, rules: null });
		const lines = passed.lines ?? [];
		expect(lines).toHaveLength(1);
		expect(lines[0]?.status).toBe('warn');
		expect(lines[0]?.detail).toMatch(/will not run/);
		expect(failures(lines)).toBe(0);
		printLines(lines);
		expect(err).toEqual([]);
		expect(out.join('\n')).toMatch(/warn {2}Pull checks: .*will not run/);
		// the pass off: no line, though the Code host lacks the method
		m.writeConfig(GITHUB);
		const off = loadConfig(m.root);
		expect((await run(without, { config: off, rules: null })).lines ?? []).toEqual([]);
	});
});

describe('nightjar doctor over a working Signal left on a Ticket', () => {
	const tracker = () =>
		new FakeTracker('ann')
			.add({
				id: '1',
				title: 'Left',
				assignees: ['ann'],
				signals: ['go'],
				children: ['2', '3']
			})
			.add({ id: '2', title: 'Ticket 2', signals: ['ready', 'working'] })
			.add({ id: '3', title: 'Ticket 3', signals: ['ready'] })
			.add({
				id: '4',
				title: 'Built',
				assignees: ['ann'],
				signals: ['go', 'working'],
				children: ['5']
			})
			.add({ id: '5', title: 'Ticket 5', signals: ['ready', 'working'] });
	const run = (t: FakeTracker) =>
		leftWorkingCheck.run(
			{
				adapters: fromPartial<Adapters>({ tracker: t }),
				me: 'ann',
				person: fromPartial<PersonConfig>({})
			},
			fromPartial<CheckOptions>({})
		);

	it('warns, without failing, about a Ticket with working whose Feature has none', async () => {
		m = machine();
		const passed = await run(tracker());
		const lines = passed.lines ?? [];
		expect(lines).toHaveLength(1);
		expect(lines[0]?.status).toBe('warn');
		expect(lines[0]?.detail).toContain('#2 carries the working Signal');
		expect(lines[0]?.detail).toContain('the next claim of #1 clears it');
		expect(failures(lines)).toBe(0);
	});

	it('says nothing for a Feature that has working itself, or a lone issue', async () => {
		m = machine();
		const t = tracker().add({ id: '6', title: 'Lone', assignees: ['ann'], signals: ['go'] });
		await t.removeSignal('1', 'go');
		await t.addSignal('1', 'working');
		await t.addSignal('6', 'working');
		expect((await run(t)).lines ?? []).toEqual([]);
	});

	it('still exits 0 in the real command, and lists nothing on a clean Tracker', async () => {
		expect(await doctor()).toBe(0);
		expect(out.join('\n')).not.toContain('working Signal');
	});
});

describe('nightjar doctor over push protection', () => {
	const read = (pushProtection?: () => Promise<PushProtection>) =>
		pushProtectionCheck.run(
			{ adapters: fromPartial<Adapters>({ repo: 'o/app', codeHost: { pushProtection } }) },
			fromPartial<CheckOptions>({})
		);

	it('warns, naming the setting and not failing, for a GitHub repo with push protection off', async () => {
		github.setPushProtection('no');
		expect(await doctor()).toBe(0);
		expect(err).toEqual([]);
		const line = out.find((l) => l.includes('push protection'));
		expect(line).toMatch(/^ {2}warn {2}push protection: push protection is off on o\/r,/);
		expect(line).toContain('Push protection');
	});

	it('says nothing for a GitHub repo with it on, or one whose settings it cannot read', async () => {
		github.setPushProtection('yes');
		expect(await doctor()).toBe(0);
		expect(out.join('\n')).not.toContain('push protection');
		out = [];
		github.setPushProtection('unknown');
		expect(await start()).toBe(0);
		expect(out.join('\n')).not.toContain('push protection');
	});

	it('says nothing when the Code host answers unknown, as Azure Repos does, or has no such read', async () => {
		m = machine();
		expect((await read(() => Promise.resolve('unknown'))).lines ?? []).toEqual([]);
		expect((await read()).lines ?? []).toEqual([]);
	});

	it('counts a read that fails as unknown, and warns only on no', async () => {
		m = machine();
		expect((await read(() => Promise.reject(new Error('gh: HTTP 403')))).lines ?? []).toEqual([]);
		expect((await read(() => Promise.resolve('yes'))).lines ?? []).toEqual([]);
		const lines = (await read(() => Promise.resolve('no'))).lines ?? [];
		expect(lines).toHaveLength(1);
		expect(lines[0]?.status).toBe('warn');
		expect(failures(lines)).toBe(0);
	});
});

describe('nightjar doctor over publish', () => {
	const run = (adapters: Adapters, config: Config) =>
		publishCheck.run({ adapters, loaded: { config, rules: null } }, fromPartial<CheckOptions>({}));

	it('says nothing with publish off, or a Code host that can publish', async () => {
		expect(await doctor()).toBe(0);
		expect(out.join('\n')).not.toContain('publish');
		out = [];
		m.writeConfig({ ...GITHUB, publish: true });
		expect(await start()).toBe(0);
		expect(out.join('\n')).not.toContain('publish');
		expect(err).toEqual([]);
	});

	it('warns, without failing, when publish is on and the Code host cannot publish', async () => {
		m = machine();
		m.writeConfig({ ...GITHUB, publish: true });
		const config = loadConfig(m.root);
		const lists = { nightjarDrafts: () => Promise.resolve([]) };
		const lines = (await run(fromPartial<Adapters>({ codeHost: lists }), config)).lines ?? [];
		expect(lines).toHaveLength(1);
		expect(lines[0]?.status).toBe('warn');
		expect(lines[0]?.detail).toMatch(/no publish\b.*stays a draft/);
		expect(failures(lines)).toBe(0);
		printLines(lines);
		expect(err).toEqual([]);
		expect(out.join('\n')).toMatch(/warn {2}publish: .*stays a draft/);
		// publish off: no line, though the Code host lacks the method
		m.writeConfig(GITHUB);
		const off = loadConfig(m.root);
		expect((await run(fromPartial<Adapters>({ codeHost: lists }), off)).lines ?? []).toEqual([]);
	});

	it("warns when the Code host can publish but cannot list Nightjar's drafts, which the revisit pass needs", async () => {
		m = machine();
		m.writeConfig({ ...GITHUB, publish: true });
		const publishes = { publish: () => Promise.resolve() };
		const lines =
			(await run(fromPartial<Adapters>({ codeHost: publishes }), loadConfig(m.root))).lines ?? [];
		expect(lines.map((l) => [l.status, l.detail])).toEqual([
			['warn', expect.stringMatching(/no nightjarDrafts\b.*stays a draft/)]
		]);
	});
});

describe('nightjar doctor over issueStatus', () => {
	it('says nothing of issue statuses with issueStatus off, whatever the repo has', async () => {
		github.setIssueStatuses(null);
		expect(await doctor()).toBe(0);
		expect(out.join('\n')).not.toContain('issueStatus');
		expect(github.calls.filter((c) => c.path.endsWith('planning-statuses'))).toEqual([]);
	});

	it('passes when the repo has Todo, In progress and In review', async () => {
		m = machine();
		m.writeConfig({ ...GITHUB, issueStatus: true });
		expect(await start()).toBe(0);
		expect(out).toContain(
			'  ok    issueStatus: o/r has the issue statuses Todo, In progress and In review'
		);
		expect(err).toEqual([]);
	});

	it('fails, saying how to turn them on, when the repo has no issue statuses', async () => {
		m = machine();
		m.writeConfig({ ...GITHUB, issueStatus: true });
		github.setIssueStatuses(null);
		expect(await start()).toBe(2);
		expect(err.join('\n')).toMatch(
			/FAIL {2}issueStatus: o\/r has no issue statuses.*Turn issue statuses on/s
		);
		expect(err.join('\n')).toContain('issueStatus cannot be written');
		expect(out).toContain('nightjar: would build #1 One escape');
	});

	it('fails naming the status the repo lacks', async () => {
		m = machine();
		m.writeConfig({ ...GITHUB, issueStatus: true });
		github.setIssueStatuses(['Backlog', 'Todo', 'In progress', 'Done']);
		expect(await start()).toBe(2);
		expect(err.join('\n')).toMatch(/issueStatus: The issue statuses of o\/r lack In review/);
	});

	it('does not stop a build: the checks a build runs go on to ready', async () => {
		m = machine();
		m.writeConfig({ ...GITHUB, issueStatus: true });
		github.setIssueStatuses(null);
		const checked = await checkMachine({
			useApiKey: false,
			env: m.env,
			cwd: m.root,
			failFast: true,
			os: LINUX,
			gh: github.gh
		});
		expect(checked.ready).not.toBeNull();
		expect(checked.lines.filter((l) => l.status === 'fail').map((l) => l.name)).toEqual([
			'issueStatus'
		]);
	});
});

describe('nightjar doctor over the globs of a tests entry', () => {
	async function over(tests?: unknown[]) {
		m = machine();
		m.writeConfig({ ...GITHUB, ...(tests === undefined ? {} : { tests }) });
		mkdirSync(join(m.root, 'src'), { recursive: true });
		writeFileSync(join(m.root, 'src', 'a.spec.ts'), '');
		mkdirSync(join(m.root, 'e2e', 'fixtures'), { recursive: true });
		writeFileSync(join(m.root, 'e2e', 'fixtures', 'f.ts'), '');
		return start();
	}
	const warned = () => out.filter((line) => line.startsWith('  warn  tests: '));

	it('warns on files that match nothing, naming the entry and the globs', async () => {
		expect(await over([{ files: ['src/**/*.sepc.ts'], run: 'vitest run {files}' }])).toBe(0);
		expect(warned()).toHaveLength(1);
		expect(warned()[0]).toContain('"src/**/*.sepc.ts"');
		expect(warned()[0]).toContain('tests entry 1 (run "vitest run {files}"): files');
	});

	it('warns on a support glob that matches nothing', async () => {
		const tests = [
			{
				files: ['src/**/*.spec.ts'],
				run: 'vitest run {files}',
				support: ['e2e/fixtures/**', 'e2e/pages/**']
			}
		];
		expect(await over(tests)).toBe(0);
		expect(warned()).toHaveLength(1);
		expect(warned()[0]).toContain('support');
		expect(warned()[0]).toContain('"e2e/pages/**"');
		expect(warned()[0]).not.toContain('"e2e/fixtures/**"');
	});

	it('does not warn when the globs match, or without tests', async () => {
		const matching = [
			{ files: ['src/**/*.spec.ts'], run: 'vitest run {files}', support: ['e2e/fixtures/**'] }
		];
		expect(await over(matching)).toBe(0);
		expect(warned()).toEqual([]);
		expect(await over()).toBe(0);
		expect(warned()).toEqual([]);
	});
});

describe('nightjar doctor over a repo with dependencies and no setup', () => {
	const PACKAGE = '{"dependencies":{"left-pad":"1"}}';
	const PYPROJECT = '[project]\ndependencies = ["requests"]\n';

	async function over(files: Record<string, string>, more: Record<string, unknown> = {}) {
		m = machine();
		m.writeConfig({ ...GITHUB, ...more });
		for (const [file, text] of Object.entries(files)) writeFileSync(join(m.root, file), text);
		return start();
	}
	const warned = () => out.filter((line) => line.startsWith('  warn  setup: '));

	it.each([
		['package-lock.json', '{}', 'npm ci'],
		['pnpm-lock.yaml', '', 'pnpm install --frozen-lockfile'],
		['yarn.lock', '', 'yarn install --frozen-lockfile'],
		['bun.lock', '', 'bun install --frozen-lockfile'],
		['bun.lockb', '', 'bun install --frozen-lockfile'],
		['package.json', PACKAGE, 'npm install'],
		['package.json', '{"devDependencies":{"left-pad":"1"}}', 'npm install'],
		['uv.lock', '', 'uv sync'],
		['poetry.lock', '', 'poetry install'],
		['requirements.txt', 'requests\n', 'pip install -r requirements.txt'],
		['pyproject.toml', PYPROJECT, 'pip install -e .']
	])('warns once over %s, naming it and the command, and exits 0', async (file, text, command) => {
		expect(await over({ [file]: text })).toBe(0);
		expect(err).toEqual([]);
		expect(warned()).toHaveLength(1);
		expect(warned()[0]).toContain(`found ${file},`);
		expect(warned()[0]).toContain(`"setup": "${command}"`);
	});

	it('says nothing when setup is set', async () => {
		expect(await over({ 'package-lock.json': '{}', 'uv.lock': '' }, { setup: 'make deps' })).toBe(
			0
		);
		expect(warned()).toEqual([]);
	});

	it.each([
		['package.json', '{"scripts":{"test":"x"},"dependencies":{}}'],
		['pyproject.toml', '[project]\nname = "x"\ndependencies = []\n']
	])('says nothing over a %s that names no dependencies', async (file, text) => {
		expect(await over({ [file]: text })).toBe(0);
		expect(warned()).toEqual([]);
	});

	it.each([
		['package-lock.json', 'npm ci && npm test'],
		['uv.lock', 'uv run pytest'],
		['requirements.txt', 'pip install -r requirements.txt && pytest']
	])('says nothing over %s when the check is `%s`', async (file, check) => {
		expect(await over({ [file]: '' }, { check })).toBe(0);
		expect(warned()).toEqual([]);
	});

	it.each([
		['.NET', 'App.csproj', '<Project><ItemGroup><PackageReference /></ItemGroup></Project>'],
		['Cargo', 'Cargo.toml', '[dependencies]\nserde = "1"\n'],
		['Go', 'go.mod', 'module x\n\nrequire example.com/y v1.0.0\n']
	])('says nothing over a %s repo, which restores on demand', async (_stack, file, text) => {
		expect(await over({ [file]: text })).toBe(0);
		expect(warned()).toEqual([]);
	});

	it('warns once over a repo with Node and Python files, naming both and the joined command', async () => {
		expect(await over({ 'package-lock.json': '{}', 'uv.lock': '' })).toBe(0);
		expect(warned()).toHaveLength(1);
		expect(warned()[0]).toContain('found package-lock.json and uv.lock,');
		expect(warned()[0]).toContain('"setup": "npm ci && uv sync"');
	});

	it.each([
		['npm ci && npm test', 'uv.lock', 'uv sync'],
		['uv run pytest', 'package-lock.json', 'npm ci']
	])('names only what the check `%s` does not install', async (check, file, command) => {
		expect(await over({ 'package-lock.json': '{}', 'uv.lock': '' }, { check })).toBe(0);
		expect(warned()).toHaveLength(1);
		expect(warned()[0]).toContain(`found ${file},`);
		expect(warned()[0]).toContain(`"setup": "${command}"`);
	});
});

describe('nightjar doctor over install commands in allowedCommands', () => {
	async function over(allowedCommands: string[], more: Record<string, unknown> = {}) {
		m = machine();
		m.writeConfig({ ...GITHUB, allowedCommands, ...more });
		return start();
	}

	// one test per command, each a doctor run of its own, so a busy machine cannot push them all past one test's timeout
	it.each([
		'npm install',
		'npm install --legacy-peer-deps',
		'npm ci',
		'pnpm install',
		'pnpm install *',
		'yarn',
		'yarn install',
		'yarn --frozen-lockfile',
		'bun install',
		'pip install -r requirements.txt',
		'uv sync',
		'uv pip install *',
		'poetry install',
		'bundle install',
		'go mod download',
		'cargo fetch',
		'composer install'
	])(
		'warns on the install command %s, bare or with arguments, naming it and pointing at setup',
		async (command) => {
			// a warning, not a failure
			expect(await over(['make check', command])).toBe(0);
			expect(err).toEqual([]);
			const warned = out.filter((line) => line.startsWith('  warn  allowedCommands: '));
			expect(warned).toHaveLength(1);
			expect(warned[0]).toContain(`"${command}"`);
			expect(warned[0]).toContain('move it to "setup"');
		}
	);

	it('does not warn on commands that only look alike', async () => {
		const code = await over([
			'make check',
			'npm test',
			'npm run install-hooks',
			'npm run ci',
			'yarn test',
			'yarn *',
			'pip list',
			'uv run pytest',
			'go mod tidy',
			'cargo test',
			'bundle exec rspec'
		]);
		expect(code).toBe(0);
		expect(out.join('\n')).not.toContain('installs packages');
	});

	it('warns on an install command in a Workflow too, naming the Workflow', async () => {
		const workflows = {
			quick: {
				allowedCommands: ['npm ci'],
				steps: [{ name: 'tidy', prompt: 'tidy up', point: 'afterAllTickets' }]
			}
		};
		expect(await over(['make check'], { workflows })).toBe(0);
		expect(out.join('\n')).toMatch(/warn {2}allowedCommands: .*Workflow quick.*"npm ci"/);
	});
	it('warns on a test runner allowed only as written, naming the pattern to add', async () => {
		expect(await over(['make check', 'npm test'])).toBe(0);
		expect(err).toEqual([]);
		const warned = out.filter((line) => line.startsWith('  warn  allowedCommands: '));
		expect(warned).toEqual([
			'  warn  allowedCommands: "npm test" runs only as written, so a Session cannot add arguments to it, such as one test file to run; add "npm test -- *" beside it.'
		]);
	});

	it('does not warn on a test runner a wider pattern beside it lets take arguments', async () => {
		expect(await over(['make check', 'npm test', 'npm test -- *'])).toBe(0);
		expect(out.join('\n')).not.toContain('allowedCommands');
	});

	it("takes a Workflow's test runner as widened by a top-level pattern", async () => {
		const workflows = {
			quick: {
				allowedCommands: ['pytest'],
				steps: [{ name: 'tidy', prompt: 'tidy up', point: 'afterAllTickets' }]
			}
		};
		expect(await over(['pytest *'], { workflows })).toBe(0);
		expect(out.join('\n')).not.toContain('allowedCommands');
	});
});

describe('nightjar doctor over guardrails', () => {
	const SCRIPTS = { test: 'vitest run', lint: 'eslint .', typecheck: 'tsc --noEmit' };

	// a repo whose base branch holds `files`, and its checkout `uncommitted` too, with `config` over GITHUB's
	async function over(
		config: Record<string, unknown>,
		files: Record<string, string> = { 'CLAUDE.md': 'Rules.' },
		uncommitted: Record<string, string> = {}
	) {
		m = machine();
		const git = (...args: string[]) =>
			spawnSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@x.io', ...args], {
				cwd: m.root,
				env: m.env
			});
		for (const [file, text] of Object.entries(files)) writeFileSync(join(m.root, file), text);
		git('add', '-A');
		git('commit', '-q', '--allow-empty', '-m', 'base');
		git('update-ref', 'refs/remotes/origin/main', 'HEAD');
		for (const [file, text] of Object.entries(uncommitted)) writeFileSync(join(m.root, file), text);
		m.writeConfig({ ...GITHUB, ...config });
		return start();
	}
	const warned = (name: 'check' | 'Review') => out.filter((l) => l.startsWith(`  warn  ${name}: `));
	const withScripts = {
		'CLAUDE.md': 'Rules.',
		'package.json': JSON.stringify({ scripts: SCRIPTS })
	};

	it.each(['true', ':'])('warns once of a check of `%s`, and still passes', async (check) => {
		expect(await over({ check }, withScripts)).toBe(0);
		expect(err).toEqual([]);
		expect(warned('check')).toHaveLength(1);
		expect(warned('check')[0]).toContain(`\`${check}\`, which can never fail`);
		expect(warned('check')[0]).toContain('set "check" in factory.json');
	});

	it('names each command that neither check nor quickCheck runs', async () => {
		expect(await over({ check: 'npm test' }, withScripts)).toBe(0);
		expect(err).toEqual([]);
		expect(warned('check')).toEqual([
			'  warn  check: Nightjar never runs `npm run lint` and `npm run typecheck`: neither "check" nor "quickCheck" reaches them; add them to "quickCheck" or "check" in factory.json.'
		]);
	});

	it.each([
		['quickCheck', { check: 'npm test', quickCheck: 'npm run typecheck && npm run lint' }],
		['a check that cannot be read through', { check: 'sh ci.sh' }]
	])('says nothing with %s', async (_what, config) => {
		expect(await over(config, withScripts)).toBe(0);
		expect(warned('check')).toEqual([]);
	});

	it('says nothing of a command the check reaches through another script', async () => {
		const scripts = { ...SCRIPTS, all: 'npm run lint && npm run typecheck && npm test' };
		const files = { 'CLAUDE.md': 'Rules.', 'package.json': JSON.stringify({ scripts }) };
		expect(await over({ check: 'npm run all' }, files)).toBe(0);
		expect(warned('check')).toEqual([]);
	});

	it('warns once when the base branch has nothing for the Standards axis to read', async () => {
		expect(await over({}, {})).toBe(0);
		expect(err).toEqual([]);
		expect(warned('Review')).toHaveLength(1);
		expect(warned('Review')[0]).toContain(
			'origin/main has none of CODING_STANDARDS.md, CLAUDE.md, AGENTS.md'
		);
	});

	it.each([
		['CODING_STANDARDS.md', {}],
		['CLAUDE.md', {}],
		['AGENTS.md', {}],
		['rules.md', { rules: 'rules.md' }],
		['style.md', { review: { standards: 'style.md' } }]
	])('says nothing of the Review with %s on the base branch', async (file, config) => {
		expect(await over(config, { [file]: 'Rules.' })).toBe(0);
		expect(warned('Review')).toEqual([]);
	});

	it.each([
		['nothing else', {}],
		['CLAUDE.md', { 'CLAUDE.md': 'Rules.' }]
	])(
		'warns that the Review fails when the base branch has %s but lacks the review.standards file',
		async (_what, files) => {
			const config = { review: { standards: 'style.md' } };
			expect(await over(config, files, { 'style.md': 'Rules.' })).toBe(0);
			expect(err).toEqual([]);
			expect(warned('Review')).toEqual([
				'  warn  Review: "review.standards" names style.md, which origin/main lacks, so the Review fails; commit style.md to main, or take "review.standards" out of factory.json.'
			]);
		}
	);

	it('says nothing of the Review when it is off', async () => {
		expect(await over({ review: { enabled: false } }, {})).toBe(0);
		expect(warned('Review')).toEqual([]);
	});

	it('reads the base branch, not the checkout', async () => {
		m = machine();
		const git = (...args: string[]) =>
			spawnSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@x.io', ...args], {
				cwd: m.root,
				env: m.env
			});
		git('commit', '-q', '--allow-empty', '-m', 'base');
		git('update-ref', 'refs/remotes/origin/main', 'HEAD');
		writeFileSync(join(m.root, 'CLAUDE.md'), 'Rules.');
		m.writeConfig(GITHUB);
		expect(await start()).toBe(0);
		expect(warned('Review')).toHaveLength(1);
	});
});

describe('nightjar doctor over Sources', () => {
	const SOURCES = {
		sentry: {
			type: 'sentry',
			template: 'sentry',
			key: 'data.event.issue_id',
			secretEnv: 'SENTRY_HOOK_SECRET'
		},
		'weekly-deps': { type: 'schedule', cron: '0 6 * * 1', template: 'weekly-deps' }
	};

	function withSources(sources: Record<string, unknown> = SOURCES) {
		m = machine();
		m.writeConfig({ ...GITHUB, sources });
	}

	it('lists each Source with its template, and passes when all is as it should be', async () => {
		withSources();
		expect(await start({ env: { SENTRY_HOOK_SECRET: 'whsec' } })).toBe(0);
		expect(err).toEqual([]);
		expect(out).toContain('  ok    Source sentry: sentry, template sentry is in shape');
		expect(out.join('\n')).toMatch(
			/^ {2}ok {4}Source weekly-deps: schedule 0 6 \* \* 1, next due \d{4}-\d\d-\d\d 06:00, template weekly-deps is in shape$/m
		);
	});

	it("prints each schedule's next due time, in local time", async () => {
		withSources({
			'weekly-deps': { type: 'schedule', cron: '0 6 * * 1', template: 'weekly-deps' },
			daily: { type: 'schedule', cron: '@daily', template: 'weekly-deps' }
		});
		// a Tuesday, local noon
		const checked = await checkMachine({
			useApiKey: false,
			os: LINUX,
			env: m.env,
			cwd: m.root,
			failFast: false,
			gh: github.gh,
			now: () => new Date(2026, 10, 3, 12, 0)
		});
		const detail = (name: string) => checked.lines.find((l) => l.source === name)?.detail;
		expect(detail('weekly-deps')).toBe(
			'schedule 0 6 * * 1, next due 2026-11-09 06:00, template weekly-deps is in shape'
		);
		expect(detail('daily')).toBe(
			'schedule @daily, next due 2026-11-04 00:00, template weekly-deps is in shape'
		);
	});

	it('lists a botPulls Source with its prefixes and its next read, and wants no secret', async () => {
		withSources({
			deps: {
				type: 'botPulls',
				branchPrefixes: ['dependabot/', 'renovate/'],
				cron: '@daily',
				template: 'bot-pull'
			}
		});
		const checked = await checkMachine({
			useApiKey: false,
			os: LINUX,
			env: m.env,
			cwd: m.root,
			failFast: false,
			gh: github.gh,
			now: () => new Date(2026, 10, 3, 12, 0)
		});
		const line = checked.lines.find((l) => l.source === 'deps');
		expect(line?.status).toBe('ok');
		expect(line?.detail).toBe(
			'botPulls of dependabot/, renovate/, next read 2026-11-04 00:00, template bot-pull is in shape'
		);
	});

	describe('with an alertmanager Source', () => {
		const exploration: unknown = JSON.parse(
			readFileSync(new URL('../templates/workflows/exploration.json', import.meta.url), 'utf8')
		);
		let am: FakeAlertmanager;

		function cluster() {
			am = new FakeAlertmanager();
			m = machine();
			m.writeConfig({
				...GITHUB,
				workflows: { exploration },
				sources: {
					cluster: {
						type: 'alertmanager',
						url: ALERTMANAGER_URL,
						tokenEnv: 'GRAFANA_TOKEN',
						cron: '*/5 * * * *',
						receiver: 'critical',
						template: 'alertmanager'
					}
				}
			});
		}

		const run = (env: Record<string, string>) =>
			runNightjar(['doctor'], {
				os: LINUX,
				cwd: m.root,
				env: { ...m.env, ...env },
				gh: github.gh,
				alertmanager: am.alertmanager
			});

		it('lists the groups it takes now by their labels and alert count, and writes nothing', async () => {
			cluster();
			am.fire(crashLoopGroup(['api-1', 'api-2']));
			expect(await run({ GRAFANA_TOKEN: ALERTMANAGER_TOKEN })).toBe(0);
			expect(err).toEqual([]);
			expect(out.join('\n')).toMatch(
				/ok {4}Source cluster: alertmanager at \S+, next read \d{4}-\d\d-\d\d \d\d:\d\d, template alertmanager is in shape\n {8}1 group match now:\n {10}alertname=KubePodCrashLooping, namespace=shop \(2 alerts\)/
			);
			expect(am.asked).toHaveLength(1);
			expect(github.calls.filter((c) => c.method !== 'GET')).toEqual([]);
			expect((out.join('\n') + err.join('\n')).includes(ALERTMANAGER_TOKEN)).toBe(false);
		});

		it('says none match now', async () => {
			cluster();
			expect(await run({ GRAFANA_TOKEN: ALERTMANAGER_TOKEN })).toBe(0);
			expect(out.join('\n')).toContain('        none match now');
		});

		it('fails the Source, in plain words, when Alertmanager refuses the token', async () => {
			cluster();
			expect(await run({ GRAFANA_TOKEN: 'a-token-grafana-does-not-know' })).toBe(2);
			expect(err.join('\n')).toContain(
				'FAIL  Source cluster: Alertmanager refused the token (401)'
			);
			expect(err.join('\n')).toContain('nightjar: a Source cannot run');
			expect((out.join('\n') + err.join('\n')).includes('a-token-grafana-does-not-know')).toBe(
				false
			);
		});

		it('fails the Source when Alertmanager cannot be reached, and when its token is not set', async () => {
			cluster();
			am.failure = 'unreachable';
			expect(await run({ GRAFANA_TOKEN: ALERTMANAGER_TOKEN })).toBe(2);
			expect(err.join('\n')).toContain('Source cluster: could not reach Alertmanager');
			err = [];
			expect(await run({})).toBe(2);
			expect(err.join('\n')).toContain('Source cluster: GRAFANA_TOKEN is not set');
		});
	});

	it('refuses a Source whose secretEnv variable is unset or empty, and names it', async () => {
		withSources();
		const envs: Record<string, string>[] = [{}, { SENTRY_HOOK_SECRET: '' }];
		for (const env of envs) {
			err = [];
			expect(await start({ env })).toBe(2);
			expect(err.join('\n')).toMatch(/FAIL {2}Source sentry: SENTRY_HOOK_SECRET is not set/);
			expect(err.join('\n')).toContain('nightjar: a Source cannot run');
		}
		expect(out.join('\n')).toContain('ok    Source weekly-deps');
	});

	it('refuses a webhook Source that names no secretEnv', async () => {
		withSources({ hook: { type: 'webhook', template: 'sentry' } });
		expect(await start()).toBe(2);
		expect(err.join('\n')).toMatch(
			/FAIL {2}Source hook: name the variable that holds its webhook secret/
		);
	});

	it('names what is out of shape in a template, and a template that is not there', async () => {
		withSources({
			bad: { type: 'schedule', cron: '@daily', template: 'bad.md' },
			gone: { type: 'schedule', cron: '@daily', template: 'gone.md' },
			unshipped: { type: 'schedule', cron: '@daily', template: 'nothing-shipped' }
		});
		writeFileSync(join(m.root, 'bad.md'), '# A title\n\n## Ticket 1: No criteria\n');
		expect(await start()).toBe(2);
		const said = err.join('\n');
		expect(said).toMatch(/FAIL {2}Source bad: template bad\.md: .*no acceptance criteria/);
		expect(said).toContain('Source gone: template gone.md: cannot read the template gone.md');
		expect(said).toContain('Source unshipped: template nothing-shipped: Nightjar ships no');
	});

	describe.each([
		['a webhook', 'hook', { type: 'webhook', secretEnv: 'HOOK_SECRET' }],
		['a schedule', 'weekly', { type: 'schedule', cron: '@weekly' }],
		['a botPulls', 'deps', { type: 'botPulls', cron: '@daily', branchPrefixes: ['dependabot/'] }]
	])('with %s Source whose template names a Workflow', (_kind, name, own) => {
		const WORKFLOWS = {
			Design: { steps: [{ name: 'tidy', prompt: 'tidy up', point: 'afterAllTickets' }] }
		};

		function named(asked: string | null, workflows: Record<string, unknown> | undefined) {
			m = machine();
			m.writeConfig({
				...GITHUB,
				sources: { [name]: { ...own, template: 'flow.md' } },
				...(workflows === undefined ? {} : { workflows })
			});
			writeFileSync(
				join(m.root, 'flow.md'),
				`# Alert\n\n${asked === null ? '' : `**Workflow:** ${asked}\n\n`}## Ticket 1: Look into it\n\nRead it.\n\n### Acceptance criteria\n\n- [ ] a note says why\n`
			);
		}

		const env = { HOOK_SECRET: 'whsec' };

		it('fails the Source when factory.json defines no Workflow, naming it', async () => {
			named('design', undefined);
			expect(await start({ env })).toBe(2);
			expect(err.join('\n')).toContain(
				`FAIL  Source ${name}: template flow.md: its \`**Workflow:**\` line names \`design\`, which is no Workflow. The Workflows known: factory.json names none.`
			);
		});

		it('fails the Source when the Workflow is not among those defined, listing them', async () => {
			named('review', WORKFLOWS);
			expect(await start({ env })).toBe(2);
			expect(err.join('\n')).toContain(
				`Source ${name}: template flow.md: its \`**Workflow:**\` line names \`review\`, which is no Workflow. The Workflows known: \`Design\`.`
			);
		});

		it.each(['Design', 'design'])('passes the Source when the template names %s', async (asked) => {
			named(asked, WORKFLOWS);
			await start({ env });
			expect(out.join('\n')).toMatch(new RegExp(`^ {2}ok {4}Source ${name}: `, 'm'));
			expect(err.join('\n')).not.toContain(`Source ${name}`);
		});

		it('passes the Source when the template names no Workflow', async () => {
			named(null, undefined);
			await start({ env });
			expect(out.join('\n')).toMatch(new RegExp(`^ {2}ok {4}Source ${name}: `, 'm'));
		});
	});

	it('reads a template of the repo by its path from the root', async () => {
		withSources({ own: { type: 'schedule', cron: '@weekly', template: '.nightjar/own.md' } });
		mkdirSync(join(m.root, '.nightjar'));
		writeFileSync(
			join(m.root, '.nightjar', 'own.md'),
			'# {{ date }}\n\n## Ticket 1: Do it\n\n### Acceptance criteria\n\n- [ ] done\n'
		);
		expect(await start()).toBe(0);
		expect(out.join('\n')).toMatch(
			/^ {2}ok {4}Source own: schedule @weekly, next due \d{4}-\d\d-\d\d 00:00, template \.nightjar\/own\.md is in shape$/m
		);
	});

	describe('with a go: true Source', () => {
		const GOING = {
			weekly: { type: 'schedule', cron: '@weekly', template: 'weekly-deps', go: true, owner: 'bob' }
		};

		it('passes when the owner has write access, and says the Source gives the Go', async () => {
			withSources(GOING);
			github.grant('bob', 'write');
			expect(await start()).toBe(0);
			expect(out.join('\n')).toMatch(
				/^ {2}ok {4}Source weekly: schedule @weekly, .*, template weekly-deps is in shape, gives the Go for bob$/m
			);
		});

		it('refuses an owner the Tracker does not trust, as intake does', async () => {
			withSources(GOING);
			github.grant('bob', 'read');
			expect(await start()).toBe(2);
			expect(err.join('\n')).toMatch(
				/FAIL {2}Source weekly: the owner bob is not trusted by the Tracker \(write access on GitHub/
			);
			expect(err.join('\n')).toContain('nightjar: a Source cannot run');
		});

		it("reads the owner from factory.json's trusted list when it has one", async () => {
			m = machine();
			m.writeConfig({ ...GITHUB, trusted: ['bob'], sources: GOING });
			expect(await start()).toBe(0);
			expect(out.join('\n')).toContain('gives the Go for bob');
		});
	});

	it('does not stop a build, which never reads a Source', async () => {
		withSources();
		const checked = await checkMachine({
			useApiKey: false,
			os: LINUX,
			env: m.env,
			cwd: m.root,
			failFast: true,
			gh: github.gh
		});
		expect(checked.ready).not.toBeNull();
		expect(checked.lines.find((l) => l.source === 'sentry')?.status).toBe('fail');
	});
});

describe('nightjar doctor over Workflows', () => {
	const step = (name: string, prompt: string) => ({ name, prompt, point: 'afterAllTickets' });
	const WORKFLOWS = {
		'design-review': { steps: [step('critique', '/design-critic critique the screens')] },
		quick: { steps: [step('tidy', 'tidy up the code, see /tmp/notes')] }
	};

	function withWorkflows(skills: string) {
		m = machine();
		m.writeConfig({ ...GITHUB, workflows: WORKFLOWS });
		return { ...m.env, FAKE_CLAUDE_SKILLS: skills };
	}

	it('finds the skill a Step names among those a headless session loads', async () => {
		const env = withWorkflows('design-critic,tdd');
		expect(await start({ env })).toBe(0);
		expect(out).toContain('  ok    Workflow design-review: 1 Step, skills found: /design-critic');
		expect(out.join('\n')).toContain('Workflow quick:');
	});

	it('finds a skill under its plugin prefix', async () => {
		const env = withWorkflows('design-critic:design-critic');
		const code = await start({ env });
		expect(err).toEqual([]);
		expect(code).toBe(0);
	});

	it('lists the skills of a session started with the plugins of factory.json', async () => {
		m = machine();
		m.writeConfig({ ...GITHUB, plugins: ['.claude'], workflows: WORKFLOWS });
		const asked: string[][] = [];
		const skills = (_cwd: string, _env: unknown, plugins: readonly string[]) => {
			asked.push([...plugins]);
			return Promise.resolve(['design-critic']);
		};
		const checked = await checkMachine({
			useApiKey: false,
			os: LINUX,
			env: m.env,
			cwd: m.root,
			failFast: true,
			gh: github.gh,
			skills
		});
		expect(asked).toEqual([[join(m.root, '.claude')]]);
		expect(checked.ready?.workflowProblems).toEqual({});
	});

	it('tells a missing skill to be named in plugins of factory.json', async () => {
		const env = withWorkflows('tdd');
		await start({ env });
		expect(err.join('\n')).toContain('"plugins"');
	});

	it('fails the Workflow that names a missing skill, and no other', async () => {
		const env = withWorkflows('tdd');
		expect(await start({ env })).toBe(2);
		expect(err.join('\n')).toMatch(
			/FAIL {2}Workflow design-review: step critique names \/design-critic, which a headless claude session does not load/
		);
		expect(err.join('\n')).not.toContain('Workflow quick');
		expect(out.join('\n')).toContain('  ok    Workflow quick:');
		// the rest of doctor still ran
		expect(out).toContain('  ok    factory.json: read');
	});

	it.each([
		['model', 'a model is empty'],
		['effort', 'an effort is empty']
	])(
		'refuses a Workflow whose %s is empty, naming the Workflow, before any build',
		async (key, said) => {
			m = machine();
			m.writeConfig({ ...GITHUB, workflows: { sec: { prompt: 'p', [key]: ' ' } } });
			expect(await start()).toBe(2);
			expect(err.join('\n')).toMatch(
				new RegExp(`FAIL {2}factory\\.json: workflows\\.sec\\.${key}: ${said}`)
			);
			expect(out.join('\n')).toContain('  skip  Tracker: needs a usable factory.json');
		}
	);

	it('does not stop a build: only a Feature that picks the broken Workflow is refused', async () => {
		const env = withWorkflows('tdd');
		const checked = await checkMachine({
			useApiKey: false,
			os: LINUX,
			env,
			cwd: m.root,
			failFast: true,
			gh: github.gh
		});
		const critic: unknown = expect.stringContaining('/design-critic');
		expect(checked.ready?.workflowProblems).toEqual({ 'design-review': critic });
		expect(
			checked.lines.filter((l) => l.status === 'fail').every((l) => l.only !== undefined)
		).toBe(true);
	});

	describe('a Step whose prompt is an @file', () => {
		const filed = {
			filed: { steps: [step('critique', '@factory/steps/x.md')] },
			quick: WORKFLOWS.quick
		};
		const setup = () => {
			m = machine();
			m.writeConfig({ ...GITHUB, workflows: filed });
			return { ...m.env, FAKE_CLAUDE_SKILLS: 'tdd' };
		};

		it('fails the Workflow whose prompt file is missing, and no other', async () => {
			const env = setup();
			expect(await start({ env })).toBe(2);
			expect(err.join('\n')).toMatch(
				/FAIL {2}Workflow filed: step critique's prompt file factory\/steps\/x.md is missing/
			);
			expect(err.join('\n')).not.toContain('Workflow quick');
			expect(out.join('\n')).toContain('  ok    Workflow quick:');
		});

		it('looks up the skills the file names, and finds the file', async () => {
			const env = setup();
			mkdirSync(join(m.root, 'factory/steps'), { recursive: true });
			writeFileSync(join(m.root, 'factory/steps/x.md'), 'Run /design-critic on the screens.\n');
			expect(await start({ env })).toBe(2);
			expect(err.join('\n')).toMatch(/FAIL {2}Workflow filed: step critique names \/design-critic/);
			expect(err.join('\n')).not.toContain('prompt file');
			expect(out.join('\n')).toContain('  ok    Workflow quick:');
		});

		it('reports a prompt path that is a folder, or a link out of the checkout, as missing', async () => {
			const env = setup();
			mkdirSync(join(m.root, 'factory/steps/x.md'), { recursive: true });
			expect(await start({ env })).toBe(2);
			expect(err.join('\n')).toMatch(/step critique's prompt file factory\/steps\/x.md is missing/);
		});

		it('reports a prompt file that is a symlink out of the checkout as missing', async () => {
			const env = setup();
			const outside = mkdtempSync(join(tmpdir(), 'outside-'));
			writeFileSync(join(outside, 'x.md'), 'Run /design-critic.\n');
			mkdirSync(join(m.root, 'factory/steps'), { recursive: true });
			symlinkSync(join(outside, 'x.md'), join(m.root, 'factory/steps/x.md'));
			expect(await start({ env })).toBe(2);
			expect(err.join('\n')).toMatch(/step critique's prompt file factory\/steps\/x.md is missing/);
			rmSync(outside, { recursive: true, force: true });
		});

		it('passes when the file is there and names a skill that is loaded', async () => {
			const env = setup();
			env.FAKE_CLAUDE_SKILLS = 'design-critic';
			mkdirSync(join(m.root, 'factory/steps'), { recursive: true });
			writeFileSync(join(m.root, 'factory/steps/x.md'), 'Run /design-critic on the screens.\n');
			expect(await start({ env })).toBe(0);
			expect(out.join('\n')).toContain('Workflow filed: 1 Step, skills found: /design-critic');
		});
	});

	it('fails a Workflow whose output is a note and whose Steps can edit code, and passes one without Steps', async () => {
		m = machine();
		m.writeConfig({
			...GITHUB,
			workflows: {
				exploration: { prompt: 'Find out.', output: 'note' },
				mixed: { prompt: 'Find out.', output: 'note', steps: [step('tidy', 'tidy the code')] }
			}
		});
		expect(await start()).toBe(2);
		expect(err.join('\n')).toMatch(
			/FAIL {2}Workflow mixed: its output is "note", so its Sessions may write only under docs\/research\/, but its Steps \(tidy\) can edit code/
		);
		expect(out).toContain(
			'  ok    Workflow exploration: 0 Steps, writes a note under docs/research/'
		);
		const checked = await checkMachine({
			useApiKey: false,
			os: LINUX,
			env: m.env,
			cwd: m.root,
			failFast: true,
			gh: github.gh
		});
		expect(Object.keys(checked.ready?.workflowProblems ?? {})).toEqual(['mixed']);
	});

	it('finds nothing wrong with the docs Workflow Nightjar ships, as a repo copies it', async () => {
		m = machine();
		const docs: unknown = JSON.parse(
			readFileSync(new URL('../templates/workflows/docs.json', import.meta.url), 'utf8')
		);
		m.writeConfig({ ...GITHUB, workflows: { docs } });
		expect(await start()).toBe(0);
		expect(out).toContain('  ok    Workflow docs: 2 Steps');
		expect(err.join('\n')).not.toMatch(/Workflow docs/);
		// no skill named, so no headless claude session to list skills
		expect(m.calls('claude')).not.toMatch(/^-p /m);
	});

	it('finds nothing wrong with the recipes Nightjar ships, copied in together', async () => {
		m = machine();
		const recipes = Object.fromEntries(
			[
				'tests',
				'properties',
				'simplify',
				'performance',
				'accessibility',
				'security',
				'qa',
				'deps',
				'code-review',
				'changelog',
				'migrate',
				'refactor'
			].map((name) => {
				const recipe: unknown = JSON.parse(
					readFileSync(new URL(`../templates/workflows/${name}.json`, import.meta.url), 'utf8')
				);
				return [name, recipe];
			})
		);
		m.writeConfig({ ...GITHUB, workflows: recipes });
		expect(await start()).toBe(0);
		expect(out).toContain('  ok    Workflow tests: 2 Steps');
		expect(out).toContain('  ok    Workflow properties: 1 Step');
		expect(out).toContain('  ok    Workflow performance: 2 Steps');
		expect(out).toContain('  ok    Workflow accessibility: 2 Steps');
		expect(out).toContain('  ok    Workflow security: 2 Steps');
		expect(out).toContain('  ok    Workflow qa: 1 Step');
		expect(out).toContain('  ok    Workflow deps: 2 Steps');
		expect(out).toContain('  ok    Workflow code-review: 2 Steps');
		expect(out).toContain('  ok    Workflow migrate: 2 Steps');
		expect(out).toContain('  ok    Workflow refactor: 1 Step');
		expect(err.join('\n')).not.toMatch(
			/Workflow (tests|properties|simplify|performance|accessibility|security|qa|deps|code-review|changelog|migrate|refactor)/
		);
		expect(m.calls('claude')).not.toMatch(/^-p /m);
	});

	it('warns, without failing, about the design-review recipe on Linux: localNetwork may not reach serve, and capture finds no browser', async () => {
		m = machine();
		const recipe: unknown = JSON.parse(
			readFileSync(new URL('../templates/workflows/design-review.json', import.meta.url), 'utf8')
		);
		m.writeConfig({
			...GITHUB,
			ports: { count: 1, env: ['APP_PORT'] },
			workflows: { 'design-review': recipe }
		});
		expect(await start()).toBe(0);
		const said = out.join('\n');
		expect(said).toMatch(/warn {2}Workflow design-review: 2 Steps\n +localNetwork: on Linux/);
		expect(said).toMatch(/warn {2}capture: Workflow design-review: no Chrome or Chromium found/);
		expect(err.join('\n')).not.toMatch(/FAIL/);
		// its one allowed command adds arguments, and installs nothing
		expect(said).not.toMatch(/allowedCommands: Workflow design-review/);
		expect(m.calls('claude')).not.toMatch(/^-p /m);
	});

	it('does not start a claude session when no Step names a skill', async () => {
		m = machine();
		m.writeConfig({ ...GITHUB, workflows: { quick: WORKFLOWS.quick } });
		expect(await start()).toBe(0);
		// a path such as /tmp/notes is no skill
		expect(m.calls('claude')).not.toMatch(/^-p /m);
	});
});

describe('the sandbox every Session runs in', () => {
	const WORKFLOWS = {
		review: {
			localNetwork: true,
			steps: [{ name: 'look', prompt: 'look at the screens', point: 'afterAllTickets' }]
		},
		quick: {
			steps: [{ name: 'tidy', prompt: 'tidy up the code', point: 'afterAllTickets' }]
		}
	};
	const WSL2 = '5.15.153.1-microsoft-standard-WSL2';
	const WSL1 = '4.4.0-19041-Microsoft';

	async function checkMachineOn(platform: NodeJS.Platform, kernel: string, failFast = false) {
		const checked = await checkMachine({
			useApiKey: false,
			env: m.env,
			cwd: m.root,
			failFast,
			gh: github.gh,
			os: { platform, kernel }
		});
		return {
			checked,
			sandbox: checked.lines.find((l) => l.name === 'sandbox'),
			review: checked.lines.find((l) => l.only === 'review')
		};
	}

	function on(without: SandboxTool[] = [], workflows: object = WORKFLOWS) {
		m = machine(without);
		m.writeConfig({ ...GITHUB, workflows });
	}

	it('fails on Linux without bubblewrap and socat, and says how to install them', async () => {
		on(['bwrap', 'socat'], {});
		const { checked, sandbox } = await checkMachineOn('linux', '');
		expect(sandbox?.status).toBe('fail');
		expect(sandbox?.detail).toContain('bubblewrap and socat are not installed');
		expect(sandbox?.detail).toContain('sudo apt-get install bubblewrap socat');
		expect(checked.ready).toBeNull();
	});

	it('names only the tool that is missing', async () => {
		on(['socat']);
		const { sandbox } = await checkMachineOn('linux', WSL2);
		expect(sandbox?.status).toBe('fail');
		expect(sandbox?.detail).toContain('socat is not installed');
		expect(sandbox?.detail).not.toContain('bubblewrap is not');
	});

	it('fails on WSL1, which cannot sandbox, even with the tools installed', async () => {
		on();
		const { checked, sandbox } = await checkMachineOn('linux', WSL1);
		expect(sandbox?.status).toBe('fail');
		expect(sandbox?.detail).toContain('WSL1');
		expect(sandbox?.detail).toContain('WSL2');
		expect(checked.ready).toBeNull();
	});

	it('passes on macOS, which sandboxes with no install', async () => {
		on(['bwrap', 'socat']);
		const { checked, sandbox, review } = await checkMachineOn('darwin', '');
		expect(sandbox?.status).toBe('ok');
		expect(review?.status).toBe('ok');
		expect(checked.ready?.workflowProblems).toEqual({});
	});

	it('passes on Linux and WSL2 with both tools', async () => {
		for (const kernel of ['', WSL2]) {
			on();
			const { checked, sandbox } = await checkMachineOn('linux', kernel);
			expect(sandbox?.status).toBe('ok');
			expect(checked.ready).not.toBeNull();
			m.remove();
		}
		on();
	});

	it('warns a localNetwork Workflow on Linux that a Step may not reach serve directly', async () => {
		on();
		const { checked, review } = await checkMachineOn('linux', WSL2);
		expect(review?.status).toBe('warn');
		expect(review?.detail).toContain('may not reach it');
		expect(checked.ready?.workflowProblems).toEqual({});
		// a Workflow without localNetwork has nothing to warn of
		expect(checked.lines.find((l) => l.only === 'quick')?.status).toBe('ok');
	});

	describe('a Workflow with capture', () => {
		const step = { name: 'look', prompt: 'look at the screens', point: 'afterAllTickets' };
		const capturing = (env: Record<string, string> = {}) => {
			m = machine();
			m.writeConfig({
				...GITHUB,
				ports: { count: 1, env: ['WEB_PORT'] },
				workflows: {
					ui: { steps: [step], serve: 'npm run dev', capture: {} },
					shots: { steps: [step], serve: 'npm run dev', capture: { paths: ['/'] } },
					quick: WORKFLOWS.quick
				}
			});
			return checkMachine({
				useApiKey: false,
				env: { ...m.env, ...env },
				cwd: m.root,
				failFast: false,
				gh: github.gh,
				os: LINUX
			});
		};

		it('warns, without failing, for each Workflow with capture when no browser is found', async () => {
			// the machine's PATH holds only stand-ins, none of them a browser
			const checked = await capturing();
			const lines = checked.lines.filter((l) => l.name === 'capture');
			expect(lines.map((l) => [l.status, l.detail])).toEqual([
				[
					'warn',
					expect.stringMatching(/^Workflow ui: no Chrome or Chromium found; set CHROME_PATH/)
				],
				['warn', expect.stringMatching(/^Workflow shots: no Chrome or Chromium found/)]
			]);
			expect(failures(checked.lines)).toBe(0);
			expect(checked.ready?.workflowProblems).toEqual({});
		});

		it('says nothing once CHROME_PATH names a browser', async () => {
			const checked = await capturing({ CHROME_PATH: '/opt/chrome/chrome' });
			expect(checked.lines.filter((l) => l.name === 'capture')).toEqual([]);
		});

		it('says nothing when no Workflow has capture', async () => {
			on();
			const { checked } = await checkMachineOn('linux', '');
			expect(checked.lines.filter((l) => l.name === 'capture')).toEqual([]);
		});
	});

	it('exits 2 from doctor on a machine that cannot sandbox, with a Workflow or without', async () => {
		on(['bwrap', 'socat'], {});
		expect(await start()).toBe(2);
		expect(err.join('\n')).toMatch(/FAIL {2}sandbox: bubblewrap and socat are not installed/);
		out.length = 0;
		err.length = 0;
		m.remove();
		on();
		expect(await start()).toBe(0);
		expect(out).toContain('  ok    sandbox: bubblewrap and socat, no network');
		expect(out.join('\n')).toMatch(
			/warn {2}Workflow review: 1 Step\n {8}localNetwork: .*may not reach/s
		);
	});

	it('reads the kernel the Host gives it, not the one it runs on', async () => {
		on([], {});
		const code = await runNightjar(['doctor'], {
			os: { platform: 'linux', kernel: WSL1 },
			cwd: m.root,
			env: m.env,
			gh: github.gh
		});
		expect(code).toBe(2);
		expect(err.join('\n')).toMatch(/FAIL {2}sandbox: Claude Code cannot sandbox on WSL1/);
	});

	it('refuses to build before any Session on a machine that cannot sandbox', async () => {
		on(['bwrap'], {});
		expect(await start({ argv: ['--once'] })).toBe(2);
		expect(err.join('\n')).toMatch(/nightjar: bubblewrap is not installed/);
		expect(m.calls('claude')).not.toMatch(/^-p /m);
	});
});

describe('nightjar doctor over the Conflict fix pass', () => {
	const run = (adapters: Adapters, config: Config) =>
		conflictsCheck.run(
			{ adapters, loaded: { config, rules: null } },
			fromPartial<CheckOptions>({})
		);
	const on = () => {
		m = machine();
		m.writeConfig({ ...GITHUB, conflicts: { enabled: true } });
		return loadConfig(m.root);
	};
	const reports = {
		nightjarDrafts: () => Promise.resolve([]),
		conflicts: () => Promise.resolve('no')
	};

	it('says nothing with the pass off, or a Code host that lists drafts and reports conflicts', async () => {
		expect(await doctor()).toBe(0);
		expect(out.join('\n')).not.toContain('Conflict');
		out = [];
		m.writeConfig({ ...GITHUB, conflicts: { enabled: true } });
		expect(await start()).toBe(0);
		expect(out.join('\n')).not.toContain('Conflict');
		expect(err).toEqual([]);
		expect(
			(await run(fromPartial<Adapters>({ codeHost: reports }), loadConfig(m.root))).lines ?? []
		).toEqual([]);
		m.writeConfig(GITHUB);
		const off = loadConfig(m.root);
		expect((await run(fromPartial<Adapters>({ codeHost: {} }), off)).lines ?? []).toEqual([]);
	});

	it("warns, without failing, when the pass is on and the Code host cannot list Nightjar's drafts", async () => {
		const config = on();
		const lines =
			(await run(fromPartial<Adapters>({ codeHost: { conflicts: reports.conflicts } }), config))
				.lines ?? [];
		expect(lines).toHaveLength(1);
		expect(lines[0]?.status).toBe('warn');
		expect(lines[0]?.detail).toMatch(/no nightjarDrafts.*will not run/);
		expect(failures(lines)).toBe(0);
		printLines(lines);
		expect(err).toEqual([]);
		expect(out.join('\n')).toMatch(/warn {2}Conflict fix: .*will not run/);
	});

	it('warns when the Code host does not report whether a pull request conflicts', async () => {
		const config = on();
		const lines =
			(
				await run(
					fromPartial<Adapters>({ codeHost: { nightjarDrafts: reports.nightjarDrafts } }),
					config
				)
			).lines ?? [];
		expect(lines).toHaveLength(1);
		expect(lines[0]?.status).toBe('warn');
		expect(lines[0]?.detail).toMatch(/no conflicts.*will not run/);
		const both = (await run(fromPartial<Adapters>({ codeHost: {} }), config)).lines ?? [];
		expect(both[0]?.detail).toMatch(/no nightjarDrafts and no conflicts/);
	});

	it("reads from the repo's Logbook why a handed-back draft would get its Conflict fix, or none (docs/adr/1601)", async () => {
		const config = on();
		const tracker = new FakeTracker('ann');
		const host = new FakeCodeHost();
		const urls: string[] = [];
		for (const id of ['20', '22']) {
			tracker.add({ id, title: `Done ${id}`, assignees: ['ann'], signals: ['human'] });
			await host.push(`/work/${id}`, `factory/${id}-done`);
			const pull = await host.createDraft({
				title: 'Done',
				head: `factory/${id}-done`,
				base: 'main',
				body: `Nightjar built all of it.\n\n${featureMarker(id)}`
			});
			host.setConflict(pull, 'yes');
			urls.push(pull.url);
		}
		const [first = '', second = ''] = urls;
		const at = '2026-12-18T00:00:00Z';
		const handed = { at, kind: 'handed', to: 'human', why: 'w' } as const;
		const logbook = fileLogbook(m.root);
		logbook.write({ ...handed, feature: '20', cause: 'review' });
		logbook.write({ ...handed, feature: '22', cause: 'check' });
		const adapters = fromPartial<Adapters>({ tracker, codeHost: host });
		await dryRunOn({ adapters, assignee: 'ann', config });
		expect(out).toEqual([
			`nightjar: would resolve conflicts on #20 Done 20, on ${first}`,
			`nightjar: would not resolve conflicts on #22 Done 22, on ${second}: it was handed back for Check failed`
		]);
	});

	it('lists a conflicting draft as would resolve conflicts, and resolves nothing', async () => {
		const config = on();
		const tracker = new FakeTracker('ann');
		tracker.add({ id: '20', title: 'Done 20', assignees: ['ann'] });
		const host = new FakeCodeHost();
		await host.push('/work/20', 'factory/20-done');
		const body = `Nightjar built all of it.\n\n${featureMarker('20')}`;
		const pull = await host.createDraft({
			title: 'Done',
			head: 'factory/20-done',
			base: 'main',
			body
		});
		host.setConflict(pull, 'yes');
		const adapters = fromPartial<Adapters>({ tracker, codeHost: host });
		await dryRunOn({ adapters, assignee: 'ann', config });
		expect(out).toEqual([`nightjar: would resolve conflicts on #20 Done 20, on ${pull.url}`]);
		expect(host.pulls.map((p) => p.draft)).toEqual([true]);
		// the pass off: the draft is left out
		out = [];
		m.writeConfig(GITHUB);
		await dryRunOn({ adapters, assignee: 'ann', config: loadConfig(m.root) });
		expect(out.join('\n')).not.toContain('would resolve');
	});

	// drafts of two Features that both conflict, the older of which clashes with nothing the younger does not
	async function twoConflicting() {
		const config = on();
		const tracker = new FakeTracker('ann');
		const host = new FakeCodeHost();
		const pulls = [];
		for (const id of ['20', '22']) {
			tracker.add({ id, title: `Done ${id}`, assignees: ['ann'] });
			await host.push(`/work/${id}`, `factory/${id}-done`);
			const pull = await host.createDraft({
				title: 'Done',
				head: `factory/${id}-done`,
				base: 'main',
				body: `Nightjar built all of it.\n\n${featureMarker(id)}`
			});
			host.setConflict(pull, 'yes');
			pulls.push(pull.url);
		}
		const adapters = fromPartial<Adapters>({ tracker, codeHost: host, repo: 'o/r' });
		return { ready: { adapters, assignee: 'ann', config }, pulls };
	}

	it('lists one draft to resolve and names the other as waiting for it', async () => {
		const { ready, pulls } = await twoConflicting();
		const [first = '', second = ''] = pulls;
		await dryRunOn(ready);
		expect(out).toEqual([
			`nightjar: would resolve conflicts on #20 Done 20, on ${first}`,
			`nightjar: would wait to resolve conflicts on #22 Done 22, on ${second}, until ${first} is merged`
		]);
	});

	it('asks git in the checkout for the test merges, and says why when it cannot answer', async () => {
		const { ready } = await twoConflicting();
		// the machine's checkout has no such pull request branches to read
		await dryRunReady({ ...ready, root: m.root, baseBranch: 'main', env: m.env });
		expect(out[0]).toMatch(
			/^nightjar: could not test-merge the open pull requests of o\/r, .*: (git ls-remote failed|origin has no branch)/
		);
		expect(out.filter((l) => l.includes('would resolve conflicts on'))).toHaveLength(1);
	});

	it('lists a ready draft that conflicts as one it would resolve, not one it would publish', async () => {
		m = machine();
		m.writeConfig({ ...GITHUB, publish: true, conflicts: { enabled: true } });
		const config = loadConfig(m.root);
		const tracker = new FakeTracker('ann');
		tracker.add({ id: '20', title: 'Done 20', assignees: ['ann'] });
		const host = new FakeCodeHost();
		await host.push('/work/20', 'factory/20-done');
		const body = `Nightjar built all of it.\n\n${featureMarker('20')}\n${publishMark({ complete: true, approved: true, tripwire: false })}`;
		const pull = await host.createDraft({
			title: 'Done',
			head: 'factory/20-done',
			base: 'main',
			body
		});
		host.setChecks(pull, { pending: false, failed: [] });
		host.setConflict(pull, 'yes');
		const adapters = fromPartial<Adapters>({ tracker, codeHost: host });
		await dryRunOn({ adapters, assignee: 'ann', config });
		expect(out).toEqual([`nightjar: would resolve conflicts on #20 Done 20, on ${pull.url}`]);
	});
});

// Azure Repos: the run reaches every repo of its Home repo's project (docs/adr/0022)
describe('nightjar doctor where the run reaches the other repos of its project', () => {
	const HOME_REPO = 'contoso/Fabrikam/app';
	const OTHER = 'contoso/Fabrikam/other-app';
	// a machine whose ~/.nightjar/repos.json records another repo of the project, as a run that built there leaves it; the process's home is the machine's, where the dry run once read the record
	function recorded() {
		m = machine();
		m.writeConfig(GITHUB);
		const home = m.env.HOME ?? '';
		mkdirSync(join(home, '.nightjar'), { recursive: true });
		writeFileSync(
			join(home, '.nightjar', 'repos.json'),
			JSON.stringify({ repos: [{ name: OTHER, root: join(home, 'other-app') }] })
		);
		vi.stubEnv('HOME', home);
		const tracker = new FakeTracker('ann');
		tracker.add({
			id: '20',
			title: 'No line',
			assignees: ['ann'],
			signals: ['go'],
			body: CRITERIA
		});
		const adapters = fromPartial<Adapters>({
			tracker,
			codeHost: new FakeCodeHost(),
			repoName: HOME_REPO,
			sibling: () => fromPartial({})
		});
		return { tracker, ready: { adapters, assignee: 'ann', config: loadConfig(m.root) } };
	}
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it('would build a Feature with no Repo line though repos.json records another repo of the project', async () => {
		const { ready } = recorded();
		await dryRunOn(ready);
		expect(out).toEqual(['nightjar: would build #20 No line (a lone issue)']);
	});

	it('would build a Feature of another repo on a Workflow that only that repo defines', async () => {
		const { tracker, ready } = recorded();
		await tracker.removeSignal('20', 'go');
		tracker.add({
			id: '21',
			title: 'Elsewhere',
			assignees: ['ann'],
			signals: ['go'],
			body: `**Repo:** other-app\n**Workflow:** theirs\n\n${CRITERIA}`
		});
		await dryRunOn(ready);
		expect(out).toEqual([`nightjar: would build #21 Elsewhere (a lone issue) in ${OTHER}`]);
	});

	it('would skip a Feature with no Repo line while a Feature with the Go names another repo of the project', async () => {
		const { tracker, ready } = recorded();
		tracker.add({
			id: '21',
			title: 'Elsewhere',
			assignees: ['ann'],
			signals: ['go'],
			body: `**Repo:** other-app\n\n${CRITERIA}`
		});
		await dryRunOn(ready);
		expect(out).toEqual([
			`nightjar: would build #21 Elsewhere (a lone issue) in ${OTHER}`,
			'nightjar: Not building',
			'nightjar:   #20 No line: would be skipped: it has no `**Repo:**` line, and this run builds in more than one repo, so it does not guess which'
		]);
	});
});

describe('nightjar doctor and a Feature a run would hand back as it takes it', () => {
	const list = async (tracker: Adapters['tracker']) => {
		m = machine();
		m.writeConfig(GITHUB);
		await dryRunOn({
			adapters: fromPartial<Adapters>({ tracker, codeHost: new FakeCodeHost() }),
			assignee: 'ann',
			config: loadConfig(m.root)
		});
		return out;
	};

	it('lists one whose only Ticket has no ready Signal under Not building, and not as one it would build', async () => {
		const tracker = new FakeTracker('ann')
			.add({ id: '40', title: 'Audit', assignees: ['ann'], signals: ['go'], children: ['43'] })
			.add({ id: '43', title: 'Model' })
			.add({ id: '50', title: 'Export', assignees: ['ann'], signals: ['go'], children: ['51'] })
			.add({ id: '51', title: 'Button', signals: ['ready'] });
		const before = structuredClone([...tracker.items.values()]);
		expect(await list(tracker)).toEqual([
			'nightjar: would build #50 Export',
			'nightjar: Not building',
			'nightjar:   #40 Audit: would be handed back: #43: It does not carry the ready Signal, so a build skips it; give it the Signal or close it.'
		]);
		expect([...tracker.items.values()]).toEqual(before);
	});

	it('lists one whose every Ticket waits on another Feature, naming the Ticket and what it waits on', async () => {
		const tracker = new FakeTracker('ann')
			.add({ id: '10', title: 'First', assignees: ['ann'], children: ['12'] })
			.add({ id: '12', title: 'Base', signals: ['ready'] })
			.add({ id: '40', title: 'Audit', assignees: ['ann'], signals: ['go'], children: ['44'] })
			.add({ id: '44', title: 'Model', signals: ['ready'], blockedBy: ['12'] });
		const lines = await list(tracker);
		expect(lines.slice(0, 1)).toEqual(['nightjar: Not building']);
		expect(lines).toHaveLength(2);
		expect(lines[1]).toMatch(/^nightjar: {3}#40 Audit: would be handed back: #44: .*#12/);
	});

	it('still would build one with a Ticket that is not ready beside one that is, whatever the first one’s body lacks', async () => {
		const tracker = new FakeTracker('ann')
			.add({
				id: '40',
				title: 'Audit',
				assignees: ['ann'],
				signals: ['go'],
				children: ['43', '44']
			})
			.add({ id: '43', title: 'By hand', signals: ['human'], body: 'No criteria.' })
			.add({ id: '44', title: 'Model', signals: ['ready'] });
		expect(await list(tracker)).toEqual(['nightjar: would build #40 Audit']);
	});
});

describe('nightjar doctor and Explorations', () => {
	const ready = (tracker: Adapters['tracker']) => {
		m = machine();
		m.writeConfig(GITHUB);
		return {
			adapters: fromPartial<Adapters>({ tracker, codeHost: new FakeCodeHost() }),
			assignee: 'ann',
			config: loadConfig(m.root)
		};
	};

	it('lists the Explorations it would run, oldest first, and runs none', async () => {
		const tracker = new FakeTracker('ann');
		tracker.add({
			id: '10',
			title: 'Slow page',
			assignees: ['ann'],
			signals: ['explore'],
			at: '2026-10-30T09:00:00.000Z'
		});
		tracker.add({
			id: '11',
			title: 'Flaky test',
			assignees: ['ann'],
			signals: ['explore'],
			at: '2026-10-30T08:00:00.000Z'
		});
		// being explored by another run, or someone else's
		tracker.add({ id: '12', title: 'Busy', assignees: ['ann'], signals: ['explore', 'working'] });
		tracker.add({ id: '13', title: 'Theirs', assignees: ['bob'], signals: ['explore'] });
		await dryRunOn(ready(tracker));
		expect(out).toEqual([
			'nightjar: would explore #11 Flaky test',
			'nightjar: would explore #10 Slow page'
		]);
		expect(tracker.signalsOf('10')).toEqual(['explore']);
		expect(tracker.said('10')).toEqual([]);
	});

	it('says explore: not supported for a Tracker without explorations, and still lists the Features', async () => {
		const tracker = new FakeTracker('ann');
		tracker.add({ id: '1', title: 'One', assignees: ['ann'], signals: ['go'], children: ['2'] });
		tracker.add({ id: '2', title: 'Ticket', signals: ['ready'] });
		const { explorations: _gone, ...older } = tracker;
		await dryRunOn(ready(older));
		expect(out).toEqual(['nightjar: would build #1 One', 'nightjar: explore: not supported']);
	});

	it('says nothing of Explorations for a Tracker that finds none', async () => {
		await dryRunOn(ready(new FakeTracker('ann')));
		expect(out.join('\n')).not.toContain('explore');
	});
});

describe('nightjar doctor with a Nightjar App', () => {
	let app: FakeGitHubApp;
	let keyFile: string;

	// the one time the fake GitHub and the run's token source both read: 09:00 local, so a token GitHub gives lasts until 10:00
	const appClock = () => new Date(2026, 10, 5, 9, 0).getTime();

	// a machine whose environment names the App, and whose config.json builds for `person`
	function withApp(person: Record<string, unknown> = { assignee: 'ann' }, installed = true) {
		m = machine();
		m.writeConfig(GITHUB);
		const folder = join(m.env.HOME ?? '', '.config', 'nightjar');
		mkdirSync(folder, { recursive: true });
		writeFileSync(join(folder, 'config.json'), JSON.stringify(person));
		const key = appKey(folder);
		keyFile = key.keyFile;
		app = new FakeGitHubApp(1234, key.publicKey, 'nightjar-ann', appClock);
		if (installed) app.install('o/r', 42);
	}

	const run = (argv = ['doctor']) =>
		runNightjar(argv, {
			os: LINUX,
			cwd: m.root,
			env: { ...m.env, NIGHTJAR_APP_ID: '1234', NIGHTJAR_APP_KEY_FILE: keyFile },
			gh: github.gh,
			request: app.request,
			appClock
		});

	it('says where the App was set, its key, its login, its installation and its token, and reaches GitHub only through it', async () => {
		withApp();
		expect(await run()).toBe(0);
		expect(err).toEqual([]);
		expect(out).toEqual(
			expect.arrayContaining([
				'  ok    Nightjar App: App 1234, set by NIGHTJAR_APP_ID and NIGHTJAR_APP_KEY_FILE',
				`  ok    App key: ${keyFile}, readable only by you`,
				'  ok    App login: acts as nightjar-ann[bot], building for ann',
				'  ok    App installation: o/r, installation 42',
				'  ok    App token: one for o/r, good until 10:00; renewed before it expires',
				'  ok    Tracker: the Nightjar App as nightjar-ann[bot] on o/r',
				'nightjar: would build #1 One escape'
			])
		);
		expect(github.calls.length).toBeGreaterThan(0);
		expect(github.calls.filter((c) => c.token !== 'ghs_1')).toEqual([]);
	});

	it('says nothing of an App when none is set up', async () => {
		await doctor();
		expect(out.join('\n')).not.toMatch(/App/);
		expect(github.calls.filter((c) => c.token !== undefined)).toEqual([]);
	});

	it('fails a repo the App is not installed on, with where to install it, and builds nothing', async () => {
		withApp({ assignee: 'ann' }, false);
		expect(await run()).toBe(2);
		expect(err.join('\n')).toContain(
			'FAIL  App installation: the Nightjar App 1234 is not installed on o/r: install it at https://github.com/apps/nightjar-ann/installations/new'
		);
		expect(out.join('\n')).not.toContain('would build');
		// never through the person's login instead
		expect(github.calls.filter((c) => c.token === undefined)).toEqual([]);
	});

	it('fails a key others can read', async () => {
		withApp();
		chmodSync(keyFile, 0o644);
		expect(await run()).toBe(2);
		expect(err.join('\n')).toMatch(/FAIL {2}App key: .*can be read by others \(mode 644\)/);
	});

	it('fails a missing key file', async () => {
		withApp();
		rmSync(keyFile);
		expect(await run()).toBe(2);
		expect(err.join('\n')).toMatch(/FAIL {2}App key: .*app\.pem is missing/);
	});

	it('fails without an assignee, as the App is no person whose Features to build', async () => {
		withApp({});
		expect(await run()).toBe(2);
		expect(err.join('\n')).toMatch(
			/FAIL {2}App login: Nightjar acts on GitHub as nightjar-ann\[bot\], which is no person.*set "assignee"/
		);
	});

	it("fails GitHub's refusal of a token", async () => {
		withApp();
		app.refuse(403);
		expect(await run()).toBe(2);
		expect(err.join('\n')).toMatch(
			/FAIL {2}App token: GitHub refused to get an installation token for the Nightjar App 1234: HTTP 403/
		);
	});

	it('refuses to start a build when no token can be had, and says why', async () => {
		withApp();
		app.refuse(401);
		expect(await run(['--once'])).not.toBe(0);
		expect(err.join('\n')).toMatch(/GitHub refused to get an installation token/);
		expect(github.calls.filter((c) => c.method !== 'GET')).toEqual([]);
	});
});
