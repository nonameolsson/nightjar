// `doctor` and `init` run their checks and list each failure; a build stops at the first. Each failure says how to fix it.
import { userInfo } from 'node:os';
import { join, posix } from 'node:path';
import { makeAdapters, noAssigneeText, type Adapters } from './adapters.js';
import {
	claudeAccountOf,
	claudeAccountWords,
	configFolder,
	holdsToken,
	keychainArgs,
	loginLine,
	parseAccount,
	profileEnv,
	withKeychainToken
} from './account.js';
import {
	alertGroupSummary,
	readAlertGroups,
	type AlertGroup,
	type AlertmanagerFetch
} from './alertmanager.js';
import { apiKeyProblem } from './args.js';
import { sectionLine } from './agent-file.js';
import type { AzureDevOpsRequest } from './azure-devops/index.js';
import { DEFAULT_STANDARDS, gitShow, loadReviewRules, reviewRuleFiles } from './base-rules.js';
import { findBrowser, NO_BROWSER } from './capture.js';
import { checksOver, runChecks, type Check, type Line } from './check-runner.js';
import type { PushProtection } from './code-host.js';
import {
	checkReviewStandards,
	ConfigError,
	loadConfig,
	loadRules,
	publishOn,
	type Config
} from './config.js';
import { detectInstalls, joinInstalls } from './detect-check.js';
import { installedByCheck, installs } from './install-commands.js';
import { narrowRunner } from './test-commands.js';
import { localTime, nextDue, parseCron } from './cron.js';
import type { GhRunner } from './github/api.js';
import { missingPermissions } from './github/app-manifest.js';
import { keyFileFault } from './github/app-token.js';
import {
	askPool,
	firstSignedIn,
	noneSignedInWords,
	poolLoginWords,
	sameLoginWords,
	type PoolLogin
} from './login-pool.js';
import { loadPersonConfig, type PersonConfig } from './person-config.js';
import { besideTokenWords, sharedWarnings, signedInProfiles } from './profiles.js';
import { NOTES_FOLDER } from './settings.js';
import { firstLine, run, type Env } from './git.js';
import { goFault } from './intake.js';
import { neverFails, unrunGuards } from './guardrails.js';
import { isOffline, offlineWords } from './offline.js';
import { isLoaded, loadedSkills, type LoadedSkills } from './skills.js';
import { templateFaults } from './template.js';
import { skillLines } from './skill-copies.js';
import { sandboxFinding, type Os, type SandboxFinding } from './sandbox.js';
import type { ClaudeAccount } from './status-shape.js';
import { promptOf, skillsNamed, templateWorkflowFault } from './workflow.js';
import { defaultBranch, readInside, signing } from './worktree.js';
import { why } from './say.js';

export type { Line } from './check-runner.js';

// A reason Nightjar will not start on this machine, said as it is.
export class Refusal extends Error {}

export interface Ready {
	readonly root: string;
	readonly config: Config;
	readonly adapters: Adapters;
	readonly me: string;
	readonly baseBranch: string;
	readonly rules: string | null;
	readonly person: PersonConfig;
	// the environment of every session: the machine's, under the profile if one is chosen
	readonly env: Env;
	// the Claude account the sessions bill, as the check found it; null on the API key
	readonly claudeAccount: ClaudeAccount | null;
	// the person's Login pool as the check found it, whose first signed-in login `env` and `claudeAccount` are; null for a run on no pool
	readonly loginPool: readonly PoolLogin[] | null;
	// whose Features to build: the config's assignee, else the signed-in person
	readonly assignee: string;
	// the Workflows that cannot run here, by name, with the reason; the others still can
	readonly workflowProblems: Readonly<Record<string, string>>;
}

interface Report {
	readonly lines: readonly Line[];
	readonly adapters: Adapters | null;
	readonly config: Config | null;
	// whether the Tracker was reached, so something can be set up on it
	readonly trackerOk: boolean;
}

// Ready unless a check stops every build (a failing Workflow stops only the Feature that picks it); else the first refusal.
type Outcome =
	| { readonly ready: Ready; readonly refusal: null }
	| { readonly ready: null; readonly refusal: string };

export type Checked = Report & Outcome;

export interface CheckOptions {
	readonly useApiKey: boolean;
	// the --profile of this run, over the person's own
	readonly profile?: string;
	readonly env: Env;
	readonly cwd: string;
	readonly request?: AzureDevOpsRequest;
	readonly gh?: GhRunner;
	// the clock the Nightjar App's JWT and its tokens' expiry are read by, in epoch milliseconds; the machine's unless a spec passes its own
	readonly appClock?: () => number;
	// stop at the first check that fails, as a build does
	readonly failFast: boolean;
	// the skills a headless claude session loads; a spec passes its own
	readonly skills?: LoadedSkills;
	// the clock a schedule's next due time is counted from; a spec passes its own
	readonly now?: () => Date;
	// what reaches Alertmanager when an alertmanager Source is read; fetch unless a spec passes its FakeAlertmanager's
	readonly alertmanager?: AlertmanagerFetch;
	// read each alertmanager Source's groups once, as `nightjar doctor` does; a build, which never reads a Source, leaves it off (docs/adr/0028: only intake and doctor hold the token)
	readonly readsSources?: boolean;
	// ask each profile on the machine which account it is signed in to, as `nightjar doctor` does; a build leaves it off, and asks only when its own profile may share its account (src/main.ts)
	readonly listsProfiles?: boolean;
	// what the sandbox check reads of the machine
	readonly os: Os;
}

// What the checks find, each for the checks after it and for Ready.
export interface Found {
	readonly root: string;
	readonly loaded: { readonly config: Config; readonly rules: string | null };
	readonly person: PersonConfig;
	readonly adapters: Adapters;
	readonly me: string;
	readonly claude: {
		readonly version: string;
		readonly account: ClaudeAccount | null;
		readonly env: Env;
		readonly pool: readonly PoolLogin[] | null;
	};
	readonly signs: 'signs' | 'unsigned';
	readonly workflowProblems: Readonly<Record<string, string>>;
	readonly sandbox: SandboxFinding;
	// the Nightjar App is installed on every GitHub repo the run reaches
	readonly appInstalled: true;
}

const CLAUDE_INSTALL = 'https://claude.com/claude-code';

const check = checksOver<Found, CheckOptions>();

// the environment of every session, under the profile --profile or config.json names; with none, on macOS, the Keychain's token when the environment has none
async function sessionEnv(o: CheckOptions, person: PersonConfig | undefined, root: string) {
	const profile = o.profile ?? person?.profile;
	// a profile drops the token on purpose, and a token could win over the API key a person chose
	if (profile !== undefined || o.useApiKey || o.os.platform !== 'darwin') {
		return { env: profileEnv(profile, o.env), fromKeychain: false };
	}
	const user = o.env.USER ?? userInfo().username;
	return withKeychainToken(o.env, async () => {
		const got = await run('security', keychainArgs(user), root, o.env);
		return got.ok ? got.out : null;
	});
}

// The Login pool a run goes by: the person's `profiles`, null with none, and where --profile or --use-api-key picks the login in its place.
const poolOf = (o: CheckOptions, person: PersonConfig | undefined): readonly string[] | null =>
	o.profile === undefined && !o.useApiKey ? (person?.profiles ?? null) : null;

async function claudeVersion(root: string, env: Env): Promise<string> {
	const got = await run('claude', ['--version'], root, env);
	if (got.missing) {
		throw new Refusal(
			`claude is not on the PATH. Install Claude Code from ${CLAUDE_INSTALL}, then sign in with \`claude auth login\`.`
		);
	}
	if (!got.ok)
		throw new Refusal(`claude does not start: ${firstLine(got.err) || firstLine(got.out)}`);
	return got.out.trim();
}

// The one login the sessions use, with no pool: the account it bills, and what the check says of it.
async function claudeLogin(root: string, env: Env, useApiKey: boolean, fromKeychain: boolean) {
	// a session on the API key needs no login of its own
	if (useApiKey) return { detail: 'billing ANTHROPIC_API_KEY', account: null };
	const status = await run('claude', ['auth', 'status', '--json'], root, env);
	const said = parseAccount(status.out);
	const folder = said?.folder ?? env.CLAUDE_CONFIG_DIR ?? '~/.claude';
	if (said?.loggedIn === false || (!status.ok && said === null)) {
		const old =
			said === null
				? ' (It is also unsigned if this claude is too old for `claude auth status --json`.)'
				: '';
		throw new Refusal(
			`claude is not signed in to ${folder}: start claude with that folder and type /login, or pass another --profile.${old}`
		);
	}
	const account = claudeAccountOf(said, env);
	const tokenFrom = fromKeychain
		? 'the Keychain'
		: holdsToken(env)
			? 'CLAUDE_CODE_OAUTH_TOKEN'
			: null;
	return { detail: loginLine({ account, said, folder, tokenFrom }), account };
}

export const apiKeyCheck = check({
	name: 'API key',
	needs: [],
	run: (_found, o) => {
		const problem = apiKeyProblem(o.env, o.useApiKey);
		if (problem) throw new Refusal(problem);
		return {
			detail: o.useApiKey
				? 'ANTHROPIC_API_KEY chosen'
				: 'none set, so sessions bill your Claude plan',
			summary: o.useApiKey ? 'ANTHROPIC_API_KEY chosen' : 'no ANTHROPIC_API_KEY'
		};
	}
});

const nodeCheck = check({
	name: 'Node',
	needs: [],
	run: () => {
		const node = process.versions.node;
		if (Number(node.split('.')[0]) < 24) {
			throw new Refusal(
				`Node 24 or later is needed, and this is ${node}. Install it from https://nodejs.org/ or with your version manager.`
			);
		}
		return { detail: node, summary: `Node ${node}` };
	}
});

// Every Session runs in the sandbox and fails closed, so a machine that cannot sandbox gets no build at all.
const sandboxCheck = check({
	name: 'sandbox',
	needs: [],
	run: async (_found, o) => {
		const sandbox = await sandboxFinding(o.os, o.env, o.cwd);
		if (sandbox.fault !== null) throw new Refusal(sandbox.fault);
		return { found: { sandbox }, detail: `${sandbox.name}, no network`, summary: null };
	}
});

const checkoutCheck = check({
	name: 'git checkout',
	needs: [],
	run: async (_found, o) => {
		const got = await run('git', ['rev-parse', '--show-toplevel'], o.cwd, o.env);
		if (got.missing) {
			throw new Refusal(
				'git is not on the PATH. Install it from https://git-scm.com/downloads, then run again.'
			);
		}
		if (!got.ok) {
			throw new Refusal(
				`not inside a git checkout; run Nightjar in the repo it is to build (${firstLine(got.err) || firstLine(got.out)})`
			);
		}
		const root = got.out.trim();
		return { found: { root }, detail: root, summary: null };
	}
});

// every build fetches its base branch from origin; it says no line when there is one
const originCheck = check({
	name: 'git origin',
	needs: ['root'],
	run: async ({ root }, o) => {
		const got = await run('git', ['remote', 'get-url', 'origin'], root, o.env);
		if (!got.ok) {
			throw new Refusal(
				"this checkout has no remote named origin, which every build fetches from; add it with `git remote add origin <URL of the Code host's repo>`."
			);
		}
		return {};
	}
});

const factoryCheck = check({
	name: 'factory.json',
	needs: ['root'],
	unmet: 'needs a git checkout',
	run: ({ root }) => {
		const config = loadConfig(root);
		checkReviewStandards(root, config);
		return {
			found: { loaded: { config, rules: loadRules(root, config) } },
			detail: 'read',
			summary: 'factory.json'
		};
	}
});

const personCheck = check({
	name: 'config.json',
	needs: [],
	run: (_found, o) => {
		const person = loadPersonConfig(o.env);
		return {
			found: { person },
			detail: `$${String(person.dailyUsd)} a day, polling every ${String(person.pollSeconds)}s, ${String(person.parallel)} ${person.parallel === 1 ? 'Slot' : 'Slots'}, building for ${person.assignee ?? 'the signed-in person'}${person.usageReserve === undefined ? '' : `, keeping ${String(person.usageReserve)}% of each usage window for you (usageReserve)`}${person.useOverage === true ? ', may spend past your plan into paid overage (useOverage)' : ''}`,
			summary: null
		};
	}
});

// builds the Tracker and Code host, saying nothing unless it fails, which is the Tracker's line
const adaptersCheck = check({
	name: 'Tracker',
	needs: ['root', 'loaded'],
	unmet: 'needs a usable factory.json',
	run: async ({ root, loaded }, o) => ({
		found: {
			adapters: await makeAdapters(loaded.config, root, o.env, {
				...(o.request === undefined ? {} : { request: o.request }),
				...(o.gh === undefined ? {} : { gh: o.gh }),
				...(o.appClock === undefined ? {} : { appClock: o.appClock })
			})
		}
	})
});

// The Nightjar App (docs/adr/0051): with one set up, each line below refuses the start where it fails, as no GitHub call may fall back to the person's gh login. Without one they say nothing.
const appSettingCheck = check({
	name: 'Nightjar App',
	needs: ['adapters'],
	unmet: null,
	run: ({ adapters }) => {
		const { app } = adapters;
		if (app === undefined) return {};
		return {
			detail: `App ${String(app.setting.id)}, set by ${app.setting.from}`,
			summary: null
		};
	}
});

const appKeyCheck = check({
	name: 'App key',
	needs: ['adapters'],
	unmet: null,
	run: ({ adapters }, o) => {
		const { app } = adapters;
		if (app === undefined) return {};
		const fault = keyFileFault(app.setting.keyFile, o.os.platform);
		if (fault !== null) throw new Refusal(fault);
		const only = o.os.platform === 'win32' ? '' : ', readable only by you';
		return { detail: `${app.setting.keyFile}${only}`, summary: null };
	}
});

// The App's bot is no person, so with an App the person whose Features a run builds is config.json's assignee alone.
const appLoginCheck = check({
	name: 'App login',
	needs: ['adapters', 'person'],
	unmet: null,
	run: async ({ adapters, person }, o) => {
		const { app } = adapters;
		if (app === undefined) return {};
		let login: string;
		try {
			login = await app.tokens.login();
		} catch (fault) {
			throw new Refusal(why(fault));
		}
		if (person.assignee === undefined) {
			throw new Refusal(noAssigneeText(login, o.env));
		}
		// the Tracker's line names the login in a build's `checked:` line
		return { detail: `acts as ${login}, building for ${person.assignee}`, summary: null };
	}
});

const appInstallationCheck = check({
	name: 'App installation',
	needs: ['adapters'],
	unmet: null,
	run: async ({ adapters }) => {
		const { app } = adapters;
		if (app === undefined) return {};
		const said = await Promise.all(
			app.repos.map(async (repo) => {
				try {
					return { ok: `${repo}, installation ${String(await app.tokens.installation(repo))}` };
				} catch (fault) {
					return { fault: why(fault) };
				}
			})
		);
		const faults = said.flatMap((s) => ('fault' in s ? [s.fault] : []));
		if (faults.length > 0) throw new Refusal(faults.join('\n'));
		return {
			found: { appInstalled: true },
			detail: said.flatMap((s) => ('ok' in s ? [s.ok] : [])).join('\n'),
			summary: null
		};
	}
});

const appTokenCheck = check({
	name: 'App token',
	needs: ['adapters', 'appInstalled'],
	unmet: null,
	run: async ({ adapters }) => {
		const { app } = adapters;
		if (app === undefined) return {};
		const got: string[] = [];
		for (const repo of app.repos) {
			try {
				const token = await app.tokens.fresh(repo);
				got.push(`one for ${repo}, good until ${clock(new Date(token.expiresAt))}`);
			} catch (fault) {
				throw new Refusal(why(fault));
			}
		}
		return { detail: `${got.join('\n')}; renewed before it expires`, summary: null };
	}
});

// A warning only: a build runs without the permissions that a later Nightjar added, but the Pull checks on its drafts cannot be read. An App keeps the permissions it was made with until its owner adds one.
const appPermissionsCheck = check({
	name: 'App permissions',
	needs: ['adapters', 'appInstalled'],
	unmet: null,
	run: async ({ adapters }) => {
		const { app } = adapters;
		if (app === undefined) return {};
		const missing = new Set<string>();
		for (const repo of app.repos) {
			try {
				const { permissions } = await app.tokens.fresh(repo);
				for (const p of permissions === undefined ? [] : missingPermissions(permissions))
					missing.add(p);
			} catch {
				// the App token check says it
				return {};
			}
		}
		if (missing.size === 0) return {};
		const link = await app.tokens.permissionsLink().catch(() => "the App's settings on GitHub");
		return {
			lines: [
				warning(
					'App permissions',
					`the Nightjar App lacks ${[...missing].join(', ')}, so Nightjar cannot do all it should on GitHub, such as read the checks on its drafts. Add them under Repository permissions at ${link}, save, approve the change GitHub then asks for on the App's installation, and start Nightjar again.`
				)
			]
		};
	}
});

// The local time of day a token expires, as doctor says it: 14:05.
const clock = (at: Date): string =>
	`${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;

export const APP_CHECKS = [
	appSettingCheck,
	appKeyCheck,
	appLoginCheck,
	appInstallationCheck,
	appTokenCheck,
	appPermissionsCheck
] as const;

// A fault said with how to fix it, unless it is the network's: signing in again fixes no lost connection.
const fixUnlessOffline = (fix: (said: string) => string, said: string): string =>
	isOffline(said) ? offlineWords(said) : fix(said);

export const trackerCheck = check({
	name: 'Tracker',
	needs: ['adapters'],
	run: async ({ adapters }) => {
		let me: string;
		try {
			me = await adapters.tracker.me();
		} catch (fault) {
			throw new Refusal(fixUnlessOffline(adapters.trackerFix, why(fault)));
		}
		return { found: { me }, detail: adapters.checked(me) };
	}
});

export const codeHostCheck = check({
	name: 'Code host',
	needs: ['adapters'],
	unmet: 'needs a usable factory.json',
	run: async ({ adapters }) => {
		try {
			await adapters.reachCodeHost();
		} catch (fault) {
			throw new Refusal(fixUnlessOffline(adapters.codeHostFix, why(fault)));
		}
		return { detail: adapters.repo, summary: null };
	}
});

// Says which repos a run on the GitHub Tracker is for (`tracker.reach`, docs/adr/0026); a line for GitHub alone, as no other Tracker has the key.
export const reachCheck = check({
	name: 'reach',
	needs: ['adapters', 'loaded'],
	unmet: null,
	run: ({ adapters, loaded }) => {
		if (loaded.config.tracker.type !== 'github') return { lines: [] };
		const detail =
			adapters.ownerReach === undefined
				? `repo, one run for ${adapters.repo}`
				: `owner, one run for the repos of ${adapters.ownerReach}`;
		return { detail, summary: null };
	}
});

// With `issueStatus` on and a Tracker whose statuses can be read (GitHub), the repo must hold the statuses Nightjar writes. A `fail` line, not a thrown fault: a status that cannot be written never stops a build, which says so and goes on.
export const issueStatusCheck = check({
	name: 'issueStatus',
	needs: ['adapters', 'loaded'],
	unmet: null,
	run: async ({ adapters, loaded }) => {
		if (!loaded.config.issueStatus || adapters.checkIssueStatuses === undefined) return {};
		let detail: string;
		try {
			detail = await adapters.checkIssueStatuses();
		} catch (fault) {
			return {
				lines: [{ name: 'issueStatus', status: 'fail', detail: why(fault), summary: null }]
			};
		}
		return { lines: [{ name: 'issueStatus', status: 'ok', detail, summary: null }] };
	}
});

// a warning only: the pass never runs, but every build still does
export const pullChecksCheck = check({
	name: 'Pull checks',
	needs: ['adapters', 'loaded'],
	unmet: null,
	run: ({ adapters, loaded }) => {
		if (loaded.config.pullChecks?.enabled !== true) return {};
		if (typeof adapters.codeHost.nightjarDrafts === 'function') return {};
		return {
			lines: [
				{
					name: 'Pull checks',
					status: 'warn',
					detail:
						'pullChecks.enabled is on, but this Code host cannot report Pull checks (its Adapter has no nightjarDrafts), so the pass will not run.',
					summary: null
				}
			]
		};
	}
});

// a warning only: the pass never runs, but every build still does
export const conflictsCheck = check({
	name: 'Conflict fix',
	needs: ['adapters', 'loaded'],
	unmet: null,
	run: ({ adapters, loaded }) => {
		if (loaded.config.conflicts?.enabled !== true) return {};
		const { codeHost } = adapters;
		const lacking = (['nightjarDrafts', 'conflicts'] as const).filter(
			(method) => typeof codeHost[method] !== 'function'
		);
		if (lacking.length === 0) return {};
		return {
			lines: [
				{
					name: 'Conflict fix',
					status: 'warn',
					detail: `conflicts.enabled is on, but this Code host cannot say which of Nightjar's drafts conflict (its Adapter has no ${lacking.join(' and no ')}), so the pass will not run.`,
					summary: null
				}
			]
		};
	}
});

// a warning only: nothing is published, but every build still runs
export const publishCheck = check({
	name: 'publish',
	needs: ['adapters', 'loaded'],
	unmet: null,
	run: ({ adapters, loaded }) => {
		if (!publishOn(loaded.config.publish)) return {};
		const { codeHost } = adapters;
		const lacking = (['publish', 'nightjarDrafts'] as const).filter(
			(method) => typeof codeHost[method] !== 'function'
		);
		if (lacking.length === 0) return {};
		return {
			lines: [
				{
					name: 'publish',
					status: 'warn',
					detail: `publish is on, but this Code host cannot publish its pull requests (its Adapter has no ${lacking.join(' and no ')}), so every pull request stays a draft.`,
					summary: null
				}
			]
		};
	}
});

// a warning only, and only when the Code host says push protection is off: Nightjar leaves secrets to it (docs/adr/0050), so with it off nothing refuses a push that holds one. A Code host that cannot tell, has no such read, or whose read fails says nothing.
export const pushProtectionCheck = check({
	name: 'push protection',
	needs: ['adapters'],
	unmet: null,
	run: async ({ adapters }) => {
		const { codeHost } = adapters;
		if (typeof codeHost.pushProtection !== 'function') return {};
		let state: PushProtection;
		try {
			state = await codeHost.pushProtection();
		} catch {
			return {};
		}
		if (state !== 'no') return {};
		return {
			lines: [
				{
					name: 'push protection',
					status: 'warn',
					detail: `push protection is off on ${adapters.repo}, so nothing refuses a push that holds a secret before it reaches the Code host. Turn on "Push protection" under Secret Protection in the repo's Settings, Advanced Security.`,
					summary: null
				}
			]
		};
	}
});

// a warning per Workflow with capture: with no browser each screenshot is listed as not taken, but every build still runs
export const captureCheck = check({
	name: 'capture',
	needs: ['loaded'],
	unmet: null,
	run: ({ loaded, person }, o) => {
		const capturing = Object.entries(loaded.config.workflows ?? {})
			.filter(([, w]) => w.capture !== undefined)
			.map(([name]) => name);
		if (capturing.length === 0) return {};
		// the build looks for it in the same environment, on the same machine; a Keychain token changes neither PATH nor CHROME_PATH, so the profile's environment is enough
		const env = profileEnv(o.profile ?? person?.profile, o.env);
		if (findBrowser(env, o.os.platform) !== null) return {};
		return {
			lines: capturing.map((name): Line => ({
				name: 'capture',
				status: 'warn',
				detail: `Workflow ${name}: ${NO_BROWSER}; until then each of its screenshots is listed as not taken.`,
				summary: null
			}))
		};
	}
});

// warnings only: an install in allowedCommands cannot fetch in a sandbox, and a test runner allowed only as written cannot run one file, but the build still runs
export const installsCheck = check({
	name: 'allowedCommands',
	needs: ['loaded'],
	unmet: null,
	run: ({ loaded }) => {
		const top = loaded.config.allowedCommands;
		const commandLists = [
			{ owner: '', commands: top, all: top },
			...Object.entries(loaded.config.workflows ?? {}).map(([name, w]) => ({
				owner: `Workflow ${name}: `,
				commands: w.allowedCommands ?? [],
				// a Step may run the top-level commands too
				all: [...top, ...(w.allowedCommands ?? [])]
			}))
		];
		const warn = (detail: string): Line => ({
			name: 'allowedCommands',
			status: 'warn',
			detail,
			summary: null
		});
		const lines = commandLists.flatMap(({ owner, commands, all }) => [
			...commands
				.filter(installs)
				.map((command) =>
					warn(
						`${owner}"${command}" installs packages, and a Session has no network to fetch them; move it to "setup", which Nightjar runs itself.`
					)
				),
			...commands.flatMap((command) => {
				const wider = narrowRunner(command, all);
				return wider === null
					? []
					: [
							warn(
								`${owner}"${command}" runs only as written, so a Session cannot add arguments to it, such as one test file to run; add "${wider}" beside it.`
							)
						];
			})
		]);
		return { lines };
	}
});

// a warning only: a new worktree holds only committed files, so with no `setup` the check of a Node or Python repo finds nothing installed. It reads the files at the root and runs nothing.
export const setupCheck = check({
	name: 'setup',
	needs: ['loaded', 'root'],
	unmet: null,
	run: ({ loaded, root }) => {
		if (loaded.config.setup !== undefined) return {};
		const done = installedByCheck(loaded.config.check);
		const wanted = joinInstalls(detectInstalls(root).filter((i) => !done.has(i.stack)));
		if (wanted === undefined) return {};
		return {
			lines: [
				{
					name: 'setup',
					status: 'warn',
					detail: `found ${wanted.source}, and factory.json has no "setup". A new worktree holds only committed files, so the check can fail there with nothing installed; add "setup": "${wanted.command}".`,
					summary: null
				}
			]
		};
	}
});

// a warning only: a `tests` glob that matches no file turns Proof off for its entry without a word, but the build still runs
export const testsCheck = check({
	name: 'tests',
	needs: ['loaded', 'root'],
	unmet: null,
	run: async ({ loaded, root }, o) => {
		const entries = loaded.config.tests ?? [];
		if (entries.length === 0) return {};
		const listed = await run(
			'git',
			['ls-files', '--cached', '--others', '--exclude-standard'],
			root,
			o.env
		);
		if (!listed.ok) return {};
		const present = listed.out.split('\n').filter((file) => file !== '');
		const lines: Line[] = [];
		entries.forEach((entry, index) => {
			for (const key of ['files', 'support'] as const) {
				const globs = entry[key] ?? [];
				const missing = globs.filter(
					(glob) => !present.some((file) => posix.matchesGlob(file, glob))
				);
				if (missing.length === 0) continue;
				lines.push({
					name: 'tests',
					status: 'warn',
					detail: `tests entry ${String(index + 1)} (run "${entry.run}"): ${key} ${missing.map((glob) => `"${glob}"`).join(', ')} match${missing.length === 1 ? 'es' : ''} no file in the checkout, so Proof may never run its tests.`,
					summary: null
				});
			}
		});
		return { lines };
	}
});

const warning = (name: string, detail: string): Line => ({
	name,
	status: 'warn',
	detail,
	summary: null
});

const listed = (words: readonly string[]) =>
	words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`;

// warnings only: a check that can never fail, or that leaves a test, lint or typecheck command unrun, verifies little, but the build still runs
export const guardrailsCheck = check({
	name: 'check',
	needs: ['loaded', 'root'],
	unmet: null,
	run: ({ loaded, root }) => {
		const { check: command, quickCheck } = loaded.config;
		const commands = [command, ...(quickCheck === undefined ? [] : [quickCheck])];
		const unrun = unrunGuards(root, commands);
		const named = listed(unrun.map((c) => `\`${c}\``));
		if (neverFails(command)) {
			const such = unrun.length === 0 ? 'your test command' : `\`${unrun.join(' && ')}\``;
			return {
				lines: [
					warning(
						'check',
						`"check" is \`${command}\`, which can never fail, so nothing verifies the work; set "check" in factory.json to a command that fails when the work is wrong, such as ${such}.`
					)
				]
			};
		}
		if (unrun.length === 0) return {};
		return {
			lines: [
				warning(
					'check',
					`Nightjar never runs ${named}: neither "check" nor "quickCheck" reaches ${unrun.length === 1 ? 'it' : 'them'}; add ${unrun.length === 1 ? 'it' : 'them'} to "quickCheck" or "check" in factory.json.`
				)
			]
		};
	}
});

// a warning only: with no standards the Review skips its Standards axis, and without the file review.standards names it fails, but the build still runs
export const standardsCheck = check({
	name: 'Review',
	needs: ['loaded', 'root'],
	unmet: null,
	run: async ({ loaded, root }, o) => {
		const { review, rules } = loaded.config;
		if (review?.enabled === false) return {};
		const branch = (await defaultBranch(root, o.env)) ?? 'main';
		// the Review reads origin's copy; a checkout that never fetched one has its own
		let base: string | null = null;
		for (const ref of [`origin/${branch}`, branch]) {
			const got = await run('git', ['rev-parse', '--verify', '--quiet', ref], root, o.env);
			if (got.ok) {
				base = ref;
				break;
			}
		}
		if (base === null) return {};
		const named = {
			...(review?.standards === undefined ? {} : { standards: review.standards }),
			...(rules === undefined ? {} : { rules })
		};
		try {
			if ((await loadReviewRules(gitShow(o.env), root, base, named)) !== null) return {};
		} catch (fault) {
			// the base lacks the file review.standards names, which fails the Review whatever else is there
			if (!(fault instanceof ConfigError) || named.standards === undefined) throw fault;
			return {
				lines: [
					warning(
						'Review',
						`"review.standards" names ${named.standards}, which ${base} lacks, so the Review fails; commit ${named.standards} to ${branch}, or take "review.standards" out of factory.json.`
					)
				]
			};
		}
		const files = reviewRuleFiles(named);
		return {
			lines: [
				warning(
					'Review',
					`${base} has none of ${files.join(', ')}, so the Review has no standards and skips its Standards axis; commit one of them to ${branch}, such as ${files[0] ?? DEFAULT_STANDARDS}, or set "review": { "enabled": false } in factory.json.`
				)
			]
		};
	}
});

// a warning only: a Ticket left carrying working, while its Feature does not, blocks nothing, and the next claim of the Feature clears it. Looks at the person's Features that carry the Go or wait on a person; a Feature being built carries working itself.
export const leftWorkingCheck = check({
	name: 'working Signal',
	needs: ['adapters', 'me', 'person'],
	unmet: null,
	run: async ({ adapters, me, person }) => {
		const { tracker } = adapters;
		const assignee = person.assignee ?? me;
		const warn = (detail: string): Line => ({
			name: 'working Signal',
			status: 'warn',
			detail,
			summary: null
		});
		try {
			const features = new Set<string>();
			for (const f of await tracker.assignedFeatures(assignee)) features.add(f.id);
			if (typeof tracker.waitingOn === 'function') {
				for (const f of await tracker.waitingOn(assignee)) features.add(f.id);
			}
			const lines: Line[] = [];
			for (const feature of features) {
				if ((await tracker.standing(feature)).signals.includes('working')) continue;
				for (const ticket of await tracker.tickets(feature)) {
					// a lone issue is its own Ticket, and has just been seen without working
					if (ticket.id === feature || !ticket.signals.includes('working')) continue;
					lines.push(
						warn(
							`#${ticket.id} carries the working Signal, but its Feature #${feature} does not. It blocks nothing, and the next claim of #${feature} clears it.`
						)
					);
				}
			}
			return { lines };
		} catch (fault) {
			return {
				lines: [warn(`could not look for a Ticket left with the working Signal: ${why(fault)}`)]
			};
		}
	}
});

// runs outside a checkout too, so a machine missing both hears of both at once
const claudeCheck = check({
	name: 'claude',
	needs: [],
	run: async ({ root, person }, o) => {
		const folder = root ?? o.cwd;
		const names = poolOf(o, person);
		if (names !== null) return poolLogin(names, o, folder);
		const { env, fromKeychain } = await sessionEnv(o, person, folder);
		const version = await claudeVersion(folder, env);
		const { account, detail } = await claudeLogin(folder, env, o.useApiKey, fromKeychain);
		return {
			found: { claude: { version, account, env, pool: null } },
			detail: `${version}, ${detail}`,
			summary: `claude ${version}`
		};
	}
});

// The claude check over a Login pool: the first login that is signed in is the sessions' own, and each entry has a line, a warning where it is signed out or counts as another.
async function poolLogin(names: readonly string[], o: CheckOptions, cwd: string) {
	const version = await claudeVersion(cwd, profileEnv(names[0], o.env));
	const pool = await askPool(names, o.env, cwd);
	const used = firstSignedIn(pool);
	if (used === undefined) throw new Refusal(noneSignedInWords(pool, o.env));
	const { account, said, folder, env } = used;
	const lines = pool.map((login): Line => {
		const detail = poolLoginWords(login, o.env);
		const status = login.signedOut === null ? 'ok' : 'warn';
		return { name: `login ${login.name}`, status, detail, summary: null };
	});
	return {
		found: { claude: { version, account, env, pool } },
		detail: `${version}, ${loginLine({ account, said, folder, tokenFrom: null })}, the login ${used.name} of your Login pool`,
		summary: `claude ${version}`,
		lines: [...lines, ...sameLoginWords(pool).map((words) => warning('Login pool', words))]
	};
}

// For doctor alone, the profiles on this machine that are signed in, each with its account, and a warning where two share one: a person who takes them for two accounts meets one limit on both. It needs no `claude` fact, so a login that failed its own check still sees the profiles to go to. Nothing here fails a check.
export const profilesCheck = check({
	name: 'profiles',
	needs: [],
	run: async ({ root, claude, person }, o) => {
		// a person who bills the API key uses no profile
		if (o.listsProfiles !== true || o.useApiKey) return {};
		const profiles = await signedInProfiles(o.env, root ?? o.cwd);
		const beside = claude === undefined ? null : besideTokenWords(claude.env, profiles);
		// the claude check has given each login of the Login pool its line, and said which of them are one account
		const pooled = new Set(
			(poolOf(o, person) ?? []).map((name) => configFolder(profileEnv(name, o.env)))
		);
		const lines: Line[] = profiles
			.filter((p) => !pooled.has(p.folder))
			.map((p) => ({
				name: `profile ${p.name}`,
				status: 'ok',
				detail: `${claudeAccountWords(p.account)}, config ${p.folder}`,
				summary: null
			}));
		if (beside !== null)
			lines.push({ name: 'saved token', status: 'ok', detail: beside, summary: null });
		for (const detail of sharedWarnings(profiles, pooled))
			lines.push({ name: 'profiles', status: 'warn', detail, summary: null });
		return { lines };
	}
});

export const signingCheck = check({
	name: 'git signing',
	needs: ['root'],
	run: async ({ root, adapters }, o) => {
		const signs = await signing(root, o.env);
		// a repo whose rules require signed commits stops a build at its first commit when git here cannot sign; a rule that cannot be read counts as none
		let required = false;
		if (adapters?.requiresSignedCommits !== undefined) {
			try {
				required = await adapters.requiresSignedCommits(
					(await defaultBranch(root, o.env)) ?? 'main'
				);
			} catch {
				required = false;
			}
		}
		if (required && signs !== 'signs') {
			throw new Refusal(
				signs === 'unsigned'
					? 'the repo requires signed commits, but git here does not sign: set commit.gpgsign to true and user.signingkey to this machine’s key, and give it to GitHub, then run again.'
					: 'the repo requires signed commits, and git cannot sign a commit here: unlock or install the signing key, then run again.'
			);
		}
		if (signs === 'fails') {
			throw new Refusal('git cannot sign a commit; unlock your signing key and run again.');
		}
		const detail = signs === 'signs' ? 'git signs commits' : 'commits unsigned';
		return { found: { signs }, detail, summary: detail };
	}
});

// A repo whose agent file holds the Nightjar section hears whether an older release wrote it and whether it was edited since; a file with none says nothing. It is a warning at most: no build reads the section.
export const agentFileCheck = check({
	name: 'agent file',
	needs: ['root'],
	run: ({ root }) => {
		const line = sectionLine(root);
		if (line === null) return {};
		return { lines: [{ name: 'agent file', ...line, summary: null }] };
	}
});

// Each skill copied into the repo's .claude/skills that an older release wrote gets a line of its own, saying whether it was edited since. A warning at most: no build loads the repo's own skills unless factory.json's plugins say so.
export const skillCopiesCheck = check({
	name: 'copied skills',
	needs: ['root'],
	run: ({ root }) => ({ lines: skillLines(root).map((line) => ({ ...line, summary: null })) })
});

// a Workflow's missing skill is an error for that Workflow only, so each says a line of its own
const workflowsCheck = check({
	name: 'Workflows',
	needs: ['root', 'claude'],
	run: async ({ root, loaded, sandbox }, o) => {
		const named = await Promise.all(
			Object.entries(loaded?.config.workflows ?? {}).map(async ([name, w]) => ({
				name,
				localNetwork: w.localNetwork === true,
				note: w.output === 'note',
				// the file is read from the checkout; a Feature's own branch may hold another
				steps: await Promise.all(
					w.steps.map(async (s) => {
						const prompt = await promptOf(s.prompt, (file) =>
							Promise.resolve(readInside(root, file))
						);
						return 'missing' in prompt
							? { step: s.name, skills: [], missing: prompt.missing }
							: { step: s.name, skills: skillsNamed(prompt.text), missing: null };
					})
				)
			}))
		);
		if (named.length === 0) return { found: { workflowProblems: {} } };
		const wanted = named.some((w) => w.steps.some((s) => s.skills.length > 0));
		const skills = wanted
			? await (o.skills ?? loadedSkills)(
					root,
					o.env,
					(loaded?.config.plugins ?? []).map((p) => join(root, p))
				)
			: [];
		const workflowProblems: Record<string, string> = {};
		const lines = named.map((w): Line => {
			const said = { name: `Workflow ${w.name}`, summary: null, only: w.name };
			// a Step runs with Edit and Write over the whole worktree, so a note's Workflow with one could still change code
			if (w.note && w.steps.length > 0) {
				const steps = w.steps.map((s) => s.step).join(', ');
				const detail = `its output is "note", so its Sessions may write only under ${NOTES_FOLDER}/, but its Steps (${steps}) can edit code anywhere in the worktree. Remove the Steps, or the output.`;
				workflowProblems[w.name] = detail;
				return { ...said, status: 'fail', detail };
			}
			const missing = w.steps.flatMap((s) =>
				s.skills
					.filter((k) => skills !== null && !isLoaded(skills, k))
					.map((k) => `step ${s.step} names /${k}`)
			);
			const used = [...new Set(w.steps.flatMap((s) => s.skills))];
			const faults: string[] = w.steps.flatMap((s) =>
				s.missing === null
					? []
					: [`step ${s.step}'s prompt file ${s.missing} is missing from the checkout`]
			);
			if (skills === null && used.length > 0) {
				faults.push(
					'could not list the skills a headless claude session loads, so /skills in its Steps are unchecked'
				);
			}
			if (missing.length > 0) {
				faults.push(
					`${missing.join(' and ')}, which a headless claude session does not load. Sessions load no skill from the repo's own .claude/skills; add the folder that holds it to "plugins" in factory.json (for example [".claude"]), then run \`nightjar doctor\` again.`
				);
			}
			if (faults.length > 0) {
				const detail = faults.join('\n');
				workflowProblems[w.name] = detail;
				return { ...said, status: 'fail', detail };
			}
			const count = `${String(w.steps.length)} Step${w.steps.length === 1 ? '' : 's'}`;
			const detail = `${count}${w.note ? `, writes a note under ${NOTES_FOLDER}/` : ''}${used.length > 0 ? `, skills found: ${used.map((k) => `/${k}`).join(', ')}` : ''}`;
			if (w.localNetwork && sandbox !== undefined && sandbox.caution !== null) {
				return { ...said, status: 'warn', detail: `${detail}\nlocalNetwork: ${sandbox.caution}` };
			}
			return { ...said, status: 'ok', detail };
		});
		return { found: { workflowProblems }, lines };
	}
});

// A Source's fault does not stop a build, which never reads Sources: each says a line of its own, as a Workflow does.
const sourcesCheck = check({
	name: 'Sources',
	needs: ['root', 'loaded'],
	run: async ({ root, loaded, adapters, me }, o) => {
		const lines: Line[] = [];
		for (const [name, source] of Object.entries(loaded.config.sources ?? {})) {
			const said = { name: `Source ${name}`, summary: null, source: name };
			const faults = templateFaults(root, source.template).map(
				(f) => `template ${source.template}: ${f}`
			);
			// the same refusal intake makes before it starts
			const unknown = templateWorkflowFault(root, source.template, loaded.config);
			if (unknown !== null) faults.push(unknown);
			// the same refusal intake makes before it starts
			if (source.go === true && source.owner !== undefined) {
				const fault =
					adapters === undefined || me === undefined
						? `the owner ${source.owner} cannot be checked until the Tracker is reached`
						: await goFault(adapters.tracker, source.owner, loaded.config.trusted);
				if (fault !== null) faults.push(fault);
			}
			// the same refusal intake makes before it starts
			if (source.type === 'botPulls' && adapters !== undefined && !adapters.codeHost.botPulls) {
				faults.push(
					"a botPulls Source reads the open pull requests through the Code host's botPulls, which this Code host lacks (docs/custom-adapters.md)"
				);
			}
			// for doctor alone, one read of the groups the Source takes now, which writes nothing; with no token there is nothing to read with
			let groups: readonly AlertGroup[] | null = null;
			const token = source.tokenEnv === undefined ? '' : (o.env[source.tokenEnv] ?? '');
			if (source.type === 'alertmanager' && o.readsSources === true && token !== '') {
				const read = await readAlertGroups(
					{
						url: source.url ?? '',
						token,
						...(source.receiver === undefined ? {} : { receiver: source.receiver }),
						...(source.matchers === undefined ? {} : { matchers: source.matchers })
					},
					o.alertmanager
				);
				if (read.ok) groups = read.groups;
				else faults.push(read.why);
			}
			lines.push(sourceLine(said, source, faults, o, groups));
		}
		return { lines };
	}
});

// the most groups doctor lists by name
const GROUPS_LISTED = 20;

// What an alertmanager Source takes now, one group to a line.
function groupsDetail(groups: readonly AlertGroup[]): string {
	if (groups.length === 0) return 'none match now';
	const listed = groups.slice(0, GROUPS_LISTED).map((g) => `  ${alertGroupSummary(g)}`);
	const more = groups.length - listed.length;
	return [
		`${String(groups.length)} group${groups.length === 1 ? '' : 's'} match now:`,
		...listed,
		...(more > 0 ? [`  and ${String(more)} more`] : [])
	].join('\n');
}

// The line of one Source: its faults, or what it is and when a schedule is next due.
function sourceLine(
	said: Pick<Line, 'name' | 'summary' | 'source'>,
	source: NonNullable<Config['sources']>[string],
	faults: readonly string[],
	o: CheckOptions,
	groups: readonly AlertGroup[] | null
): Line {
	const all = [...faults];
	if (source.type === 'webhook' || source.type === 'sentry') {
		if (source.secretEnv === undefined) {
			all.push('name the variable that holds its webhook secret, as secretEnv');
		} else if ((o.env[source.secretEnv] ?? '') === '') {
			all.push(
				`${source.secretEnv} is not set; put the webhook secret in that variable, never in factory.json`
			);
		}
	}
	// the same refusal intake makes before it starts; config load refuses an alertmanager Source without its tokenEnv
	if (source.type === 'alertmanager' && (o.env[source.tokenEnv ?? ''] ?? '') === '') {
		all.push(
			`${source.tokenEnv ?? 'tokenEnv'} is not set; put the Alertmanager token in that variable, never in factory.json`
		);
	}
	if (all.length > 0) return { ...said, status: 'fail', detail: all.join('\n') };
	const go = source.go === true ? `, gives the Go for ${source.owner ?? ''}` : '';
	if (source.type === 'webhook' || source.type === 'sentry') {
		return {
			...said,
			status: 'ok',
			detail: `${source.type}, template ${source.template} is in shape${go}`
		};
	}
	// factory.json has loaded, so the cron time reads; intake fires it in the machine's local time zone
	const next = nextDue(parseCron(source.cron ?? ''), o.now?.() ?? new Date());
	const when = next === null ? 'never' : localTime(next);
	if (source.type === 'botPulls') {
		const prefixes = (source.branchPrefixes ?? []).join(', ');
		return {
			...said,
			status: 'ok',
			detail: `botPulls of ${prefixes}, next read ${when}, template ${source.template} is in shape${go}`
		};
	}
	if (source.type === 'alertmanager') {
		return {
			...said,
			status: 'ok',
			detail: `alertmanager at ${source.url ?? ''}, next read ${when}, template ${source.template} is in shape${go}${groups === null ? '' : `\n${groupsDetail(groups)}`}`
		};
	}
	return {
		...said,
		status: 'ok',
		detail: `schedule ${source.cron ?? ''}, next due ${when}, template ${source.template} is in shape${go}`
	};
}

// In the order doctor lists them.
export const CHECKS: readonly Check<Found, CheckOptions>[] = [
	apiKeyCheck,
	nodeCheck,
	sandboxCheck,
	checkoutCheck,
	originCheck,
	factoryCheck,
	personCheck,
	adaptersCheck,
	...APP_CHECKS,
	trackerCheck,
	codeHostCheck,
	reachCheck,
	issueStatusCheck,
	pullChecksCheck,
	conflictsCheck,
	publishCheck,
	pushProtectionCheck,
	captureCheck,
	installsCheck,
	setupCheck,
	testsCheck,
	guardrailsCheck,
	standardsCheck,
	leftWorkingCheck,
	claudeCheck,
	profilesCheck,
	signingCheck,
	agentFileCheck,
	skillCopiesCheck,
	workflowsCheck,
	sourcesCheck
];

// what reaches the Tracker and the Code host with the person's logins, or the Nightjar App's
const LOGINS: readonly Check<Found, CheckOptions>[] = [
	adaptersCheck,
	...APP_CHECKS,
	trackerCheck,
	codeHostCheck
];

// those of CHECKS that no build goes without, which init runs before it asks or writes anything
const PREREQUISITES = new Set<Check<Found, CheckOptions>>([
	apiKeyCheck,
	nodeCheck,
	sandboxCheck,
	checkoutCheck,
	originCheck,
	factoryCheck,
	personCheck,
	...LOGINS,
	claudeCheck
]);

// a config init has not written yet, as the checks after factory.json read it
const unwritten = (config: Config): Partial<Found> => ({ loaded: { config, rules: null } });

// The prerequisites, with the logins of `pair`: the repo's own factory.json, one init may write, or null while it knows none.
export async function checkPrerequisites(
	o: Omit<CheckOptions, 'failFast'>,
	pair: 'factory.json' | Config | null
): Promise<readonly Line[]> {
	const checks = CHECKS.filter(
		(c) => PREREQUISITES.has(c) && (pair === 'factory.json' || c !== factoryCheck)
	);
	const given = pair === 'factory.json' || pair === null ? {} : unwritten(pair);
	return (await runChecks(checks, { ...o, failFast: false }, false, given)).lines;
}

// The logins alone, for the pair the answers chose, which may be another than the one checked before them.
export async function checkLogins(
	o: Omit<CheckOptions, 'failFast'>,
	pair: Config
): Promise<readonly Line[]> {
	const checks = [checkoutCheck, ...LOGINS];
	return (await runChecks(checks, { ...o, failFast: false }, false, unwritten(pair))).lines;
}

export async function checkMachine(o: CheckOptions): Promise<Checked> {
	const { lines, found, failed } = await runChecks(CHECKS, o, o.failFast);
	const { root, loaded, person, adapters, me, claude, signs, workflowProblems } = found;
	const report: Report = {
		lines,
		adapters: adapters ?? null,
		config: loaded?.config ?? null,
		trackerOk: me !== undefined
	};
	if (
		failed !== null ||
		root === undefined ||
		loaded === undefined ||
		person === undefined ||
		adapters === undefined ||
		me === undefined ||
		claude === undefined ||
		signs === undefined
	) {
		return { ...report, ready: null, refusal: failed?.detail ?? 'the checks did not finish' };
	}
	const ready: Ready = {
		env: claude.env,
		claudeAccount: claude.account,
		loginPool: claude.pool,
		root,
		config: loaded.config,
		adapters,
		me,
		baseBranch: (await defaultBranch(root, o.env)) ?? 'main',
		rules: loaded.rules,
		person,
		assignee: person.assignee ?? me,
		workflowProblems: workflowProblems ?? {}
	};
	return { ...report, ready, refusal: null };
}
