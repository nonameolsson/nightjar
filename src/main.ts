// The `nightjar` command.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { homedir, uptime } from 'node:os';
import { INTAKE_USAGE, parseArgs, platformProblem, usageFor, USAGE, type Args } from './args.js';
import {
	buildFeature,
	fixConflicts,
	fixPullChecks,
	LIMITS,
	limitsOf,
	type Asked,
	type Deps,
	type FeatureOutcome,
	type Pause,
	type Setup
} from './build.js';
import { CHECK_OUTPUT, QUICK_OUTPUT, runCheck } from './check.js';
import { checkMachine, Refusal, type Checked, type Ready } from './checks.js';
import { codingAgent } from './coding-agent.js';
import type { AlertmanagerFetch } from './alertmanager.js';
import type { AzureDevOpsRequest } from './azure-devops/index.js';
import type { GhRunner } from './github/api.js';
import type { Ask } from './ask.js';
import type { Prompter } from './prompter.js';
import { runDoctor } from './doctor.js';
import { runFeatureDoctor } from './doctor-feature.js';
import { INIT_USAGE, runInitCommand, type TourBuild } from './init.js';
import { CONTRACT_USAGE, runContractCommand } from './contract/command.js';
import { CREATE_USAGE, runCreateCommand } from './create.js';
import { runIntakeCommand } from './intake.js';
import { MCP_USAGE, runMcpCommand } from './mcp-command.js';
import { runSweepCommand, SWEEP_USAGE } from './sweep.js';
import { ConfigError, serveReadyMs, type Config } from './config.js';
import type { Env } from './git.js';
import type { MergedNightjarPull, NightjarDraft, OpenPull } from './code-host.js';
import { fileLookedAt, mergesPass, type MergesPass } from './merges.js';
import { fingerprinter } from './fingerprint.js';
import { fileSpend, ledgerPath, loginOfSession } from './ledger.js';
import { fileLogbook, noteFor } from './logbook.js';
import { loginMoves, moveLine, type LoginStart } from './login-moves.js';
import {
	fileLoginPauses,
	isLoginLimit,
	loginPausePath,
	passedPauseWords,
	pauseOwner,
	poolPauses,
	type LoginPause,
	type LoginPauses
} from './login-pause.js';
import {
	onlyLogin,
	pooledSession,
	readingsFrom,
	runLogins,
	shownPool,
	signedOutLogins
} from './pool-session.js';
import { leasePorts, type PortLease } from './ports.js';
import {
	buildNamed,
	cannotClaim,
	conflictsPass,
	featureExit,
	feedbackPass,
	fixNamed,
	handBack,
	loginHold,
	pauseMsOf,
	backoffMsOf,
	publishPass,
	readinessOf,
	pullChecksPass,
	rememberPause,
	revisitExit,
	queue,
	wakeSource,
	type ConflictsPass,
	type DraftsPass,
	type FeedbackPass,
	type FollowedSettings,
	type PortEnv,
	type PublishPass,
	type PullChecksPass,
	type QueueDeps,
	type Say,
	type WorkPlace
} from './queue.js';
import { readyToPublish } from './publish.js';
import { oneRepo } from './repo-line.js';
import { recordRepo } from './repo-record.js';
import { repoStart } from './repo-settings.js';
import { acrossRepos, RunRepos, runLedgers, type RepoParts, type RepoWork } from './repos.js';
import { lockRefusal, runLockPath, takeRunLock } from './run-lock.js';
import { RunStatus } from './run-status.js';
import { spendOver } from './spend.js';
import { leavesRoom, liveSettings, watchSettings } from './live-settings.js';
import { rereadPersonConfig } from './person-config.js';
import { liftPauses, reservedSession } from './reserve.js';
import { heldSession, resumedAcross, runSession, transcriptOf, type Session } from './session.js';
import { LOGBOOK_USAGE, runLogbookCommand } from './logbook-command.js';
import { DIAGNOSE_USAGE, runDiagnoseCommand } from './diagnose-command.js';
import { REPAIR_LEDGER_USAGE, runRepairLedgerCommand } from './repair-ledger-command.js';
import { runRetroCommand } from './retro.js';
import { runSurveyCommand } from './survey.js';
import { exploreDepsOf, exploreIssue, runExploreCommand } from './explore.js';
import { runPreflightCommand } from './preflight-command.js';
import { runUiCommand, UI_USAGE } from './ui-command.js';
import type { PushPost } from './web-push.js';
import { APP_USAGE, runAppCommand } from './app-command.js';
import { runUpgradeCommand, UPGRADE_USAGE } from './upgrade-command.js';
import { realSeams, startStale } from './stale.js';
import { startServe } from './serve.js';
import { capture } from './capture.js';
import { billedWords, configFolder, tokenFingerprint } from './account.js';
import { firstSignedIn, poolEntries, poolWarnings, signedOutLines } from './login-pool.js';
import { ownSharedWarning, pauseTeller } from './profiles.js';
import { shellQuote } from './session-copy.js';
import { readTrackerAccount, trackerAccountWords } from './tracker-account.js';
import {
	readStatus,
	StatusFile,
	statusPath,
	type Named,
	type RunFlags,
	type SettingsInForce,
	type StartSettings
} from './status.js';
import { pidAlive } from './status-reader.js';
import { FLEET_STOP, watchStops } from './stop-request.js';
import { testMerges } from './test-merges.js';
import type { ItemId } from './tracker.js';
import {
	branchPrefixesOf,
	branchHead,
	branchPushed,
	openBaseWorktree,
	openWorktree,
	worktreesFor
} from './worktree.js';
import { baseRuns, baseRunsPath, type BaseRuns } from './base-run.js';
import { baseTurns } from './base-turns.js';
import { turns } from './turns.js';
import { gitBaseBranch, reportBaseRuns, type BaseReport } from './base-report.js';
import { isOffline, offlineWords } from './offline.js';
import { say, why } from './say.js';
import type { Os } from './sandbox.js';
import { startLive } from './live.js';
import { PACKAGE_DIR, packageVersion } from './version.js';
import { idMark } from './view-text.js';

const sleep = (ms: number, signal?: AbortSignal) =>
	new Promise<void>((done) => {
		const timer = setTimeout(done, ms);
		signal?.addEventListener(
			'abort',
			() => {
				clearTimeout(timer);
				done();
			},
			{ once: true }
		);
	});

// How long a start that cannot reach the Tracker or Code host keeps trying, and its first and longest wait between tries.
const OFFLINE_PATIENCE_MS = 120_000;
const OFFLINE_FIRST_WAIT_MS = 2_000;
const OFFLINE_LONGEST_WAIT_MS = 15_000;

// The checks again, after a wait that doubles, while they fail only for want of a connection (a provider's NAT that drops new connections for a while, a Wi-Fi that wakes); any other refusal, and the last after the patience runs out, is given back as it is.
async function whileOffline(
	checkOnce: () => Promise<Checked>,
	wait: (ms: number, signal?: AbortSignal) => Promise<void>,
	stop: AbortSignal | undefined
): Promise<Checked> {
	let waited = 0;
	let next = OFFLINE_FIRST_WAIT_MS;
	for (;;) {
		const checked = await checkOnce();
		const { refusal } = checked;
		if (refusal === null || !isOffline(refusal) || waited >= OFFLINE_PATIENCE_MS) return checked;
		if (stop?.aborted === true) return checked;
		const ms = Math.min(next, OFFLINE_PATIENCE_MS - waited);
		say(`${offlineWords(refusal)}, trying again`);
		await wait(ms, stop);
		waited += ms;
		next = Math.min(next * 2, OFFLINE_LONGEST_WAIT_MS);
	}
}

// The checks of a build stop at the first that fails, and the machine's findings are said in one line.
async function preflight(args: Args, host: Host): Promise<Ready> {
	const checkOnce = () =>
		checkMachine({
			os: host.os,
			useApiKey: args.useApiKey,
			...(args.profile === undefined ? {} : { profile: args.profile }),
			env: host.env,
			cwd: host.cwd,
			failFast: true,
			...(host.request === undefined ? {} : { request: host.request }),
			...(host.gh === undefined ? {} : { gh: host.gh }),
			...(host.appClock === undefined ? {} : { appClock: host.appClock })
		});
	const checked = await whileOffline(checkOnce, host.sleep ?? sleep, host.stopRun);
	if (checked.refusal !== null) throw new Refusal(checked.refusal);
	const { ready, lines } = checked;
	const { adapters, me, assignee, person, config, claudeAccount } = ready;
	say(
		`${adapters.repo}, ${trackerAccountWords(config.tracker.type, me)}, ${billedWords(claudeAccount)}`
	);
	const pool = ready.loginPool ?? [];
	for (const line of poolWarnings(pool, host.env)) say(line);
	// two entries of the pool on one account have been said to be one login
	if (!pool.some((login) => login.sameAs !== null && login.sameAs === firstSignedIn(pool)?.name)) {
		const shared = await ownSharedWarning(ready.env, claudeAccount, ready.root);
		if (shared !== null) say(shared);
	}
	// with the build ready, a line that failed is a Workflow's own; a Source's is for `nightjar intake`, which may run on another machine
	for (const l of lines) {
		if (l.status === 'fail' && l.source === undefined) say(`${l.name} cannot run: ${l.detail}`);
	}
	const found = lines.flatMap((l) => (l.summary === null ? [] : [l.summary]));
	say(`checked: ${found.join(', ')}`);
	if (assignee !== me) say(`building the Features assigned to ${assignee}`);
	if (person.dailyUsd !== LIMITS.dailyUsd) say(`daily limit $${String(person.dailyUsd)}`);
	return ready;
}

// What the command reads of the machine it runs on; a spec passes its own.
export interface Host {
	readonly os: Os;
	readonly env: Env;
	readonly cwd: string;
	// answers every Azure DevOps call; a spec passes a fake Azure DevOps
	readonly request?: AzureDevOpsRequest;
	// runs every `gh` call; a spec passes a fake GitHub
	readonly gh?: GhRunner;
	// reads Alertmanager for `nightjar intake` and `nightjar doctor`; fetch unless a spec passes a fake Alertmanager
	readonly alertmanager?: AlertmanagerFetch;
	// posts a Notification to a device's push service (docs/adr/0074); fetch unless a spec passes a fake push service
	readonly push?: PushPost;
	// the clock the Nightjar App's JWT and its tokens' expiry are read by, in epoch milliseconds; the machine's unless a spec passes its own
	readonly appClock?: () => number;
	// where init's questions are put; standard input unless a spec passes its own
	readonly ask?: Ask;
	// select and multi-select prompts for init; a terminal gets them unless a spec passes its own
	readonly prompter?: Prompter;
	// ends `nightjar ui`, `nightjar intake` and init's wait for the Go; Ctrl-C or SIGTERM unless a spec passes its own
	readonly stop?: AbortSignal;
	// ends a run's builds (--once, --watch, `nightjar <id>`) as Ctrl-C does; only Ctrl-C and SIGTERM unless a spec passes its own
	readonly stopRun?: AbortSignal;
	// how a run waits, as it pauses or polls; a real timer unless a spec passes its own
	readonly sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
	// what init's tour waits between two reads of the first Feature; a few seconds unless a spec passes its own
	readonly tourPoll?: (stop: AbortSignal) => Promise<void>;
	// the run's clock, which counts the day's spend and stamps its ledger and Logbook; the machine's unless a spec passes its own
	readonly now?: () => Date;
	// whether a pid is alive, for `nightjar logbook --follow` and the run lock (whether its holder still runs); the machine's own answer unless a spec passes one
	readonly alive?: (pid: number) => boolean;
	// the pid the run lock records for this run; this process's own unless a spec passes one, so a spec does not hang on the pid its worker happens to have
	readonly pid?: number;
	// when the machine last started (epoch ms), for the run lock; the machine's own unless a spec passes one
	readonly bootedAt?: number;
	// what `nightjar logbook --follow` waits between two reads; a second unless a spec passes its own
	readonly followPoll?: () => Promise<void>;
}

// What each command prints for `nightjar COMMAND --help`.
const COMMAND_USAGE: Readonly<Record<string, string>> = {
	init: INIT_USAGE,
	upgrade: UPGRADE_USAGE,
	app: APP_USAGE,
	create: CREATE_USAGE,
	sweep: SWEEP_USAGE,
	ui: UI_USAGE,
	logbook: LOGBOOK_USAGE,
	diagnose: DIAGNOSE_USAGE,
	mcp: MCP_USAGE,
	intake: INTAKE_USAGE,
	'repair-ledger': REPAIR_LEDGER_USAGE,
	contract: CONTRACT_USAGE
};

// The help a person asked for, in `nightjar --help`, `nightjar help`, `nightjar COMMAND --help` and `nightjar help COMMAND`; null when none was asked.
function helpFor(argv: readonly string[]): string | null {
	const [first, second] = argv;
	if (argv.length === 1 && (first === '--help' || first === '-h' || first === 'help')) return USAGE;
	if (first === 'help' && argv.length === 2 && second !== undefined)
		return usageOfCommand(second) ?? null;
	if (argv.includes('--help') || argv.includes('-h'))
		return usageOfCommand(first ?? '') ?? usageFor(argv);
	return null;
}

function usageOfCommand(name: string): string | undefined {
	return (
		COMMAND_USAGE[name] ??
		(['build', 'doctor', 'preflight', 'retro', 'survey', 'explore'].includes(name)
			? usageFor([name])
			: undefined)
	);
}

export async function runNightjar(
	argv: readonly string[],
	given: Partial<Host> & Pick<Host, 'os'>
): Promise<number> {
	const host: Host = {
		env: process.env,
		cwd: process.cwd(),
		...given
	};
	const unsupported = platformProblem(host.os.platform);
	if (unsupported !== null) {
		console.error(`nightjar: ${unsupported}`);
		return 2;
	}
	const help = helpFor(argv);
	if (help !== null) {
		console.log(help);
		return 0;
	}
	if (argv.length === 1 && ['--version', '-v'].includes(argv[0] ?? '')) {
		console.log(packageVersion());
		return 0;
	}
	if (argv[0] === 'init') {
		// the tour builds its first Feature as `nightjar <id>` builds one
		const build: TourBuild = (feature, how) =>
			runBuilds({ mode: 'feature', feature, ...how }, host, {
				...host.env,
				GIT_TERMINAL_PROMPT: '0'
			});
		return runInitCommand(argv.slice(1), { ...host, build });
	}
	if (argv[0] === 'upgrade') {
		return runUpgradeCommand(argv.slice(1), {
			cwd: host.cwd,
			env: { ...host.env, GIT_TERMINAL_PROMPT: '0' }
		});
	}
	if (argv[0] === 'app') return runAppCommand(argv.slice(1), host);
	if (argv[0] === 'contract') return runContractCommand(argv.slice(1));
	if (argv[0] === 'create') return runCreateCommand(argv.slice(1));
	if (argv[0] === 'sweep') return runSweepCommand(argv.slice(1), host);
	if (argv[0] === 'ui') return runUiCommand(argv.slice(1), host);
	if (argv[0] === 'intake') return runIntakeCommand(argv.slice(1), host);
	if (argv[0] === 'logbook') return runLogbookCommand(argv.slice(1), host);
	if (argv[0] === 'diagnose') return runDiagnoseCommand(argv.slice(1), host);
	if (argv[0] === 'mcp') return runMcpCommand(argv.slice(1), host);
	if (argv[0] === 'repair-ledger') return runRepairLedgerCommand(argv.slice(1), host);
	const args = parseArgs(argv);
	if (typeof args === 'string') {
		console.error(
			`nightjar: ${args}\n\n${usageFor(argv)}\n\nRun \`nightjar --help\` for every command.`
		);
		return 2;
	}
	const env: Env = { ...host.env, GIT_TERMINAL_PROMPT: '0' };
	if (args.mode === 'doctor') {
		const { cwd, request, gh, appClock, alertmanager } = host;
		if (args.feature !== undefined) {
			return runFeatureDoctor({
				feature: args.feature,
				env,
				cwd,
				...(request ? { request } : {}),
				...(gh ? { gh } : {})
			});
		}
		return runDoctor({
			os: host.os,
			useApiKey: args.useApiKey,
			...(args.profile === undefined ? {} : { profile: args.profile }),
			env,
			cwd,
			...(request ? { request } : {}),
			...(gh ? { gh } : {}),
			...(alertmanager ? { alertmanager } : {}),
			...(appClock ? { appClock } : {})
		});
	}
	return (await runBuilds(args, host, env)).code;
}

// What a build came to: the exit code, and how the Feature `nightjar <id>` named ended; null for --once and --watch, and where nothing was built or a fault ended it.
interface Built {
	readonly code: number;
	readonly outcome: FeatureOutcome | null;
}

const ended = (code: number): Built => ({ code, outcome: null });

// --once, --watch and `nightjar <id>`, from the machine's checks to the end of the run.
async function runBuilds(args: Args, host: Host, env: Env): Promise<Built> {
	let ready: Ready;
	try {
		ready = await preflight(args, { ...host, env });
	} catch (fault) {
		if (!(fault instanceof Refusal) && !(fault instanceof ConfigError)) throw fault;
		console.error(`nightjar: ${fault.message}`);
		return ended(2);
	}
	if (args.mode === 'retro') return ended(await runRetroCommand(args, ready));
	if (args.mode === 'survey') return ended(await runSurveyCommand(args, ready, host.cwd));
	if (args.mode === 'explore') return ended(await runExploreCommand(args, ready));
	if (args.mode === 'preflight') return ended(await runPreflightCommand(args, ready));
	// the HOME the command is given, as the Claude login and config.json are read under it
	const homeDir = env.HOME ?? homedir();
	const homeName = ready.adapters.repoName ?? ready.adapters.repo;
	// one building run per person (docs/adr/0022): taken before anything is claimed, given back when the run ends, whatever ends it
	const now = (host.now ?? (() => new Date()))();
	const lock = takeRunLock(
		homeDir,
		{ pid: host.pid ?? process.pid, repo: homeName, startedAt: now.toISOString() },
		host.alive ?? pidAlive,
		host.bootedAt ?? Date.now() - uptime() * 1000
	);
	if (lock.kind === 'held') {
		console.error(`nightjar: ${lockRefusal(lock.holder, args.feature, runLockPath(homeDir))}`);
		return ended(2);
	}
	process.once('exit', lock.release);
	try {
		return await runBuild(args, host, env, ready, homeDir, homeName);
	} finally {
		lock.release();
		process.removeListener('exit', lock.release);
	}
}

// What a run does once it holds the lock: every repo it builds in, from the first claim to the end.
async function runBuild(
	args: Args,
	host: Host,
	env: Env,
	ready: Ready,
	homeDir: string,
	homeName: string
): Promise<Built> {
	const { root, config, adapters } = ready;
	const clock = host.now ?? (() => new Date());
	const wait = host.sleep ?? sleep;
	// the Home repo is recorded with every repo the run builds in, so a client can list them all (docs/adr/0022)
	recordRepo(homeDir, { name: homeName, root });

	// each repo the run builds in, by the name its ledger lines carry, for the one spend across them
	const roots = new Map<string, string>([[adapters.repo, root]]);
	const spend = spendOver(runLedgers({ homeRoot: root, homeDir, roots }));
	// who the run builds as, for a client to check; a read that fails writes none and the run goes on
	const trackerAccount = await readTrackerAccount(adapters.tracker);
	// the run before's process, read before this run writes the file: it judges a Stranded Feature whose Logbook start names none
	const lastPid = readStatus(statusPath(root))?.pid ?? null;
	// the Claude login by its config folder, from the Sessions' own environment, which --profile picks: its Pause and its limit readings go by the one path
	const loginPath = loginPausePath(ready.env);
	// whom the run's Sessions bill, which a stored Pause has to be of to hold the run (docs/adr/0075)
	const owner = pauseOwner(ready.claudeAccount, tokenFingerprint(ready.env));
	// the Login pool whose logins the Sessions bill; a run on an API key bills none of them
	const asked = ready.claudeAccount === null ? null : ready.loginPool;
	// printed before the block starts, which would cut the line to its width and lose whose the Pause is
	for (const own of asked === null
		? [{ path: loginPath, owner }]
		: asked
				.filter((one) => one.signedOut === null)
				.map((one) => ({ path: loginPausePath(one.env), owner: pauseOwner(one.account, null) }))) {
		const passed = passedPauseWords(own.path, own.owner, clock());
		if (passed !== null) say(passed);
	}
	// on a terminal the block redraws in place and the lines the command says go to it and to .factory/nightjar.log
	const live = process.stdout.isTTY
		? startLive({ root, repo: adapters.repo, out: process.stdout, now: clock })
		: null;
	// the run's own lines: into the block on a terminal, else printed as say prints them
	const runSay = live?.say ?? say;
	// the logins of the Login pool the Sessions may use; none on a run with no pool
	const pool = runLogins(asked ?? [], runSay, () => showPool());
	// whether status.json holds the pool: with several entries it does, though they are one account, as only the run knows that and a page has to read each one's folder
	const severalEntries = (asked ?? []).length > 1;
	// The lines to print whole once the block has stopped, which cuts a line said to its width; empty when there is no block.
	const afterBlock: string[] = [];
	// the logins of the pool a Session found signed out, which the run skips from then on
	const signedOut = signedOutLogins(
		pool,
		poolEntries(asked ?? []).map((one) => one.name),
		(name, left) => {
			const lines = signedOutLines(asked ?? [], name, left, env);
			for (const line of lines) runSay(line);
			if (live !== null) afterBlock.push(...lines);
			showPool();
		}
	);
	const poolNow = () => shownPool(asked ?? [], pool, signedOut.has, clock());
	const showPool = () => {
		if (severalEntries) status.poolRead(poolNow());
	};
	// the person's settings the run goes by: those it started with, and under --watch each change the person makes to the limits and the pace (docs/adr/0067)
	const watching = args.mode === 'watch';
	const settings = liveSettings({
		start: ready.person,
		read: () => rereadPersonConfig(env),
		say: runSay,
		flags: {
			...(args.parallel === undefined ? {} : { parallel: args.parallel }),
			...(args.poll === undefined ? {} : { pollSeconds: args.poll })
		}
	});
	const shownSettings = (): SettingsInForce => {
		const { dailyUsd, usageReserve, useOverage, parallel, parallelChecks } = settings.inForce();
		const settingsFault = settings.fault();
		return {
			dailyUsd,
			...(usageReserve === undefined ? {} : { usageReserve }),
			...(useOverage === true ? { useOverage } : {}),
			slots: parallel,
			turns: parallelChecks,
			...(settingsFault === null ? {} : { settingsFault })
		};
	};
	// what the run was started with, which status.json keeps so the Settings page can say where a run differs from the person's file (docs/adr/0067)
	const flags: RunFlags = {
		...(args.parallel === undefined ? {} : { parallel: args.parallel }),
		...(args.poll === undefined ? {} : { poll: args.poll }),
		...(args.profile === undefined ? {} : { profile: args.profile })
	};
	const { profile, profiles, assignee, app } = ready.person;
	const startedWith: StartSettings = {
		...(profile === undefined ? {} : { profile }),
		...(profiles === undefined ? {} : { profiles }),
		...(assignee === undefined ? {} : { assignee }),
		...(app === undefined ? {} : { app })
	};
	// the Home repo's factory.json is read as the run starts and not again, so the Settings page can tell that a change pulled since then waits for a restart
	const factoryAtStart = repoStart(root);
	// each repo's status.json says its own spend and builds, and the run's state
	const status = new RunStatus(
		root,
		(at) =>
			new StatusFile({
				path: statusPath(at),
				spend: fileSpend(ledgerPath(at)),
				now: clock,
				pid: process.pid,
				...shownSettings(),
				watching,
				...(Object.keys(flags).length === 0 ? {} : { flags }),
				startedWith,
				...(at === root && factoryAtStart !== undefined ? { factoryAtStart } : {}),
				...(trackerAccount === undefined ? {} : { trackerAccount }),
				...(ready.claudeAccount === null ? {} : { claudeAccount: ready.claudeAccount }),
				...(owner?.kind === 'token' ? { tokenFingerprint: owner.fingerprint } : {}),
				login: loginPath,
				...(severalEntries ? { pool: poolNow() } : {})
			})
	);
	// Each Slot claims its own block of ports when it takes work, as the factory.json of the repo the work runs in reserves it, and gives it back when the work ends. The blocks held now are also given back when the process ends, whatever ends it.
	const held = new Set<PortLease>();
	const claimBlock = async (reserved: NonNullable<Config['ports']>): Promise<PortLease | null> => {
		const lease = await leasePorts({ count: reserved.count, names: reserved.env });
		if (lease === null) return null;
		const own: PortLease = {
			...lease,
			release: () => {
				held.delete(own);
				lease.release();
			}
		};
		held.add(own);
		return own;
	};
	process.once('exit', () => {
		for (const lease of [...held]) lease.release();
	});
	const stop = new AbortController();
	if (host.stopRun?.aborted === true) stop.abort();
	host.stopRun?.addEventListener('abort', () => stop.abort(), { once: true });
	// The Claude login's Pause, one file for every repo whose run uses this login (the Sessions' own `CLAUDE_CONFIG_DIR`). On a Login pool it is the pool's: each login keeps its own, and the run is held while every one of them that is signed in is and none may spend paid overage (docs/adr/0076).
	const mayOverage = () => settings.inForce().useOverage === true;
	const login =
		pool.length > 1
			? poolPauses(pool, mayOverage, signedOut.has)
			: (pool[0]?.pauses ?? fileLoginPauses(loginPath, owner));
	// a Pause an earlier run stored for a larger Usage reserve, or on paid overage this one may spend, does not hold this one
	const lift = () =>
		liftPauses(pool.length > 1 ? pool.map((one) => one.pauses) : [login], settings.inForce(), {
			now: clock,
			say: runSay
		});
	lift();
	const startAgain = (): string => {
		if (watching) return 'nightjar --watch';
		return args.feature === undefined ? 'nightjar --once' : `nightjar ${shellQuote(args.feature)}`;
	};
	const tellPause = pauseTeller({
		env: ready.env,
		cwd: root,
		account: ready.claudeAccount,
		// also where one login of it is left to the run: signed in again, another is the pool's, not one to go on with by hand
		...(asked === null ? {} : { pool: asked }),
		now: clock,
		how: { command: startAgain(), stopFirst: watching },
		record: status.pausedOn
	});
	// The lines said beside a Pause: printed as they come, but on a terminal, where the block says them itself while --watch waits, and cuts a line said to its width: a run that ends on the Pause prints them once the block has stopped.
	const pausedOn = async (held: LoginPause | null): Promise<readonly string[]> => {
		const lines = await tellPause(held);
		if (live === null) return lines;
		if (!watching) afterBlock.push(...lines);
		return [];
	};
	const sayPausedOn = async (held: LoginPause | null) => {
		for (const line of await pausedOn(held)) runSay(line);
	};
	// before the queue listens, so status.json and the login's Pause follow a change by the time the queue acts on it
	settings.onChange(() => {
		lift();
		status.settingsRead(shownSettings());
	});
	// every login of the pool, a signed-out one too, may keep a Session this run resumes
	const loginFolders = [
		configFolder(ready.env),
		...(ready.loginPool ?? []).map((login) => login.folder)
	];
	const onAnyLogin = resumedAcross(runSession, loginFolders);
	// Whether a Session may spend past the plan is settled as it starts, after any wait for room, and holds until it ends. On a Login pool that takes no login being free too, so the pool settles it.
	const spending =
		(run: Session): Session =>
		(req) =>
			run(mayOverage() ? { ...req, useOverage: true, onOverage: status.overageRead } : req);
	// A Session's cap counts as spent against dailyUsd from its start until it ends, so the Sessions in the other Slots, in any repo, cannot together pass the day's limit; one that does not fit beside them waits until one of them ends.
	const capped = (run: Session): Session =>
		heldSession(run, spend, clock, () => settings.inForce().dailyUsd);
	// With a Usage reserve, a window as full as 100 minus the reserve pauses the login until it resets, and no Session starts on it meanwhile.
	const reserved = (run: Session, of: LoginPauses): Session =>
		reservedSession(run, {
			reserve: () => settings.inForce().usageReserve,
			login: of,
			now: clock,
			say: runSay
		});
	// On a Login pool the login is picked once the Session has its room, and its cap is held once, whichever logins it goes on with.
	const single = reserved(capped(spending(onAnyLogin)), login);
	const [only] = pool;
	const session =
		pool.length > 1
			? capped(
					pooledSession(
						pool.map((one) => ({
							login: one,
							session: reserved(readingsFrom(onAnyLogin, one), one.pauses)
						})),
						{
							signedOut,
							now: clock,
							pauseMs: () => pauseMsOf(settings.inForce()),
							say: runSay,
							resumable: (id) => transcriptOf(id, loginFolders) !== null,
							useOverage: mayOverage,
							onOverage: status.overageRead,
							offOverage: status.overageEnded
						}
					)
				)
			: only === undefined
				? single
				: onlyLogin(single, only, signedOut);
	// each repo's Base runs, held by the run for its whole life and shared by its Slots; dropped when it ends (docs/adr/0029)
	const bases: BaseRuns[] = [];
	// each repo's report Feature (docs/adr/0029), told of every Base run its store records
	const reports: BaseReport[] = [];
	// how many checks run at once: one line for the machine, over every Slot and every repo (docs/adr/0069)
	const checkTurns = turns(settings.inForce().parallelChecks);
	// a changed parallelChecks counts at once, for the checks that wait too
	settings.onChange(() => checkTurns.resize(settings.inForce().parallelChecks));
	// how long a pause with no reset time lasts under --watch, as the settings in force have it
	const pausing = () => (watching ? { pauseMs: pauseMsOf(settings.inForce()) } : {});
	// A repo's Setup and Deps: its own checkout, factory.json and Code host, under the run's Tracker, Signal names, spend and status.
	const workOf = (parts: RepoParts): { setup: Setup; deps: Deps } => {
		const own = parts.config;
		// the base worktree's turns, which the Base runs and the Proof runs share
		const inBase = baseTurns();
		const based = baseRuns(baseRunsPath(parts.root), inBase);
		bases.push(based);
		reports.push(
			reportBaseRuns(based, {
				tracker: adapters.tracker,
				codeHost: parts.codeHost,
				repo: parts.repo,
				branch: parts.baseBranch,
				base: gitBaseBranch(parts.root, parts.baseBranch, env),
				say: runSay
			})
		);
		roots.set(parts.repo, parts.root);
		const setup: Setup = {
			root: parts.root,
			repo: parts.repo,
			worktrees: worktreesFor(homeDir, parts.root),
			baseBranch: parts.baseBranch,
			...(own.branchPrefix === undefined ? {} : { branchPrefix: own.branchPrefix }),
			check: own.check,
			...(own.quickCheck === undefined ? {} : { quickCheck: own.quickCheck }),
			allowedCommands: own.allowedCommands,
			// the Home repo's, which every repo the run builds in agrees with
			signals: config.signals,
			...(parts.rules === null ? {} : { rules: parts.rules }),
			reviewFiles: {
				...(own.review?.standards === undefined ? {} : { standards: own.review.standards }),
				...(own.rules === undefined ? {} : { rules: own.rules })
			},
			...(own.plugins === undefined ? {} : { plugins: own.plugins }),
			...(own.tripwires === undefined ? {} : { tripwires: own.tripwires }),
			defaults: { model: own.model, effort: own.effort },
			review: own.review,
			preflight: own.preflight,
			verifier: own.verifier,
			...(own.setup === undefined ? {} : { setupCommand: own.setup }),
			...(own.tests === undefined ? {} : { tests: own.tests }),
			...(own.gate?.loadFailure === undefined ? {} : { loadFailure: own.gate.loadFailure }),
			...(own.workflows === undefined ? {} : { workflows: own.workflows }),
			...(own.defaultWorkflow === undefined ? {} : { defaultWorkflow: own.defaultWorkflow }),
			brokenWorkflows: parts.workflowProblems,
			allowApiKey: args.useApiKey,
			env: ready.env,
			now: clock,
			onLimit: status.limitRead,
			...(args.model === undefined ? {} : { model: args.model }),
			...(args.effort === undefined ? {} : { effort: args.effort }),
			limits: {
				...limitsOf(own),
				// read before each piece of work, so a changed Daily limit counts from the next one
				get dailyUsd() {
					return settings.inForce().dailyUsd;
				}
			},
			signal: stop.signal
		};
		const deps: Deps = {
			// the run's Tracker, naming its items as this repo's drafts name them
			tracker: parts.tracker ?? adapters.tracker,
			codeHost: parts.codeHost,
			codingAgent: codingAgent(setup, session),
			runCheck: (command, cwd, env) =>
				runCheck(command, cwd, env, { gate: own.gate ?? {}, save: CHECK_OUTPUT }),
			// the quick command runs as the check does, outside the sandbox (ADR 0005), and its report keeps the same rules
			runQuick: (command, cwd, env) =>
				runCheck(command, cwd, env, { gate: own.gate ?? {}, save: QUICK_OUTPUT }),
			// a Proof run's command runs as the check does, in the base worktree, and keeps a green run's output for a Proof round
			runProof: (command, cwd, env) =>
				runCheck(command, cwd, env, { gate: own.gate ?? {}, green: true }),
			runSetup: runCheck,
			serve: (command, cwd, env, port) => startServe(command, cwd, env, port, serveReadyMs(own)),
			capture,
			spend,
			fingerprint: fingerprinter({
				root: parts.root,
				env: ready.env,
				baseBranch: parts.baseBranch,
				config: own,
				flags: args
			}),
			// written on a terminal or not, as the ledger is
			logbook: fileLogbook(parts.root),
			openWorktree,
			openBaseWorktree,
			baseRuns: based,
			baseTurns: inBase,
			turns: checkTurns,
			now: clock,
			sleep: wait,
			newId: () => randomUUID(),
			sessionExists: (id) => transcriptOf(id, loginFolders) !== null,
			say: runSay,
			status,
			// --watch tries a paused Feature again after the person's pause (PAUSE_MS by default), which its Status note gives as the time it is paused until
			...pausing(),
			// the Home repo's, as the Tracker is
			...(config.issueStatus ? { issueStatus: true } : {})
		};
		return { setup, deps };
	};
	const repos = new RunRepos({
		home: {
			name: homeName,
			root,
			config,
			codeHost: adapters.codeHost,
			repo: adapters.repo,
			baseBranch: ready.baseBranch,
			rules: ready.rules,
			workflowProblems: ready.workflowProblems
		},
		homeDir,
		env,
		...(adapters.sibling === undefined ? {} : { sibling: adapters.sibling }),
		...(adapters.ownerReach === undefined ? {} : { owner: true }),
		make: workOf
	});
	// whether the run may build in other repos than its Home repo, so its passes look at each
	const spans = adapters.sibling !== undefined;
	// the Features being built, so a fault that escapes every catch can still hand them back
	const building = new Set<Named>();
	// Hears the login each Session of one Slot's work starts on: status.json shows it, and a move is said and kept in the Feature's Logbook.
	const followLogins = (work: RepoWork, feature: ItemId | null, say: Say) => {
		const moved = loginMoves((session) => loginOfSession(ledgerPath(work.setup.root), session));
		return (start: LoginStart) => {
			const move = moved(start);
			if (feature !== null) status.sessionOn(feature, start.session, start.login);
			showPool();
			if (move === null) return;
			if (!start.said) say(moveLine(move, clock()));
			if (feature === null) return;
			const ticket = status.ticketOf(feature);
			noteFor(
				work.deps.logbook,
				feature,
				clock
			)({
				kind: 'loginMoved',
				...move,
				...(ticket === null ? {} : { ticket }),
				session: start.session
			});
		};
	};
	// What one Slot's work in a repo runs on: its own say, the block of ports the Slot claimed, which its Sessions and commands see, and its own stop, which a Stop from the Fleet ends that Slot's work by and Ctrl-C ends every Slot's by.
	const slotWork = (
		work: RepoWork,
		// null for an Exploration, which has no Logbook and no build in status.json
		feature: ItemId | null,
		say: Say,
		portEnv: PortEnv | undefined,
		signal: AbortSignal
	): { deps: Deps; setup: Setup } => {
		const deps = { ...work.deps, say, ...pausing() };
		const own: Setup = {
			...work.setup,
			signal,
			...(portEnv === undefined ? {} : { portEnv }),
			...(pool.length === 0 ? {} : { onLogin: followLogins(work, feature, say) })
		};
		return { deps: { ...deps, codingAgent: codingAgent(own, session) }, setup: own };
	};
	// A Stop from the Fleet (docs/adr/0021): each Slot's work has a stop of its own, by its Feature, which the page reaches through a request under the .factory/ of the repo the Build is in (src/stop-request.ts).
	const slotStops = new Map<ItemId, AbortController>();
	const stopSlot = (feature: ItemId): boolean => {
		const own = slotStops.get(feature);
		if (own === undefined || own.signal.aborted) return own !== undefined;
		runSay(`${idMark(feature)}: stopping, as a person asked from the Fleet`);
		own.abort(FLEET_STOP);
		return true;
	};
	// One Slot's work on a Feature, under a stop of its own. It writes no Signal: the work itself tells a Stop from the Fleet from Ctrl-C by the signal's reason (`stoppedFromFleet`), and lets go of the Feature through `letGo` in src/build.ts with needs a person on it, so a write the Tracker refuses is owed (docs/adr/0024). The Tickets it committed stay on the branch, and the Session's uncommitted work is thrown away, as on any stop.
	const inSlot = <O>(feature: ItemId, run: (signal: AbortSignal) => Promise<O>): Promise<O> => {
		const own = new AbortController();
		slotStops.set(feature, own);
		return run(AbortSignal.any([stop.signal, own.signal])).finally(() => slotStops.delete(feature));
	};
	// the repo of each draft a revisit pass over many repos listed, whose block of ports its fix claims; a draft of no such pass is the Home repo's
	const draftRepos = new WeakMap<NightjarDraft, RepoWork>();
	// The drafts of a revisit pass over every repo the run builds in, and the pass of the repo a listed draft is in, which fixes it there.
	const revisitAcross = <P extends DraftsPass<unknown>>(
		passOf: (work: RepoWork) => P | null
	): { readonly drafts: P['drafts']; readonly owner: (draft: NightjarDraft) => P } => {
		const across = acrossRepos(repos, passOf);
		return {
			drafts: async () => {
				const listed = await across.drafts();
				for (const draft of listed) draftRepos.set(draft, across.repo(draft));
				return listed;
			},
			owner: across.owner
		};
	};
	const pullChecksOf = (work: RepoWork) =>
		pullChecksPass(work.config.pullChecks, work.codeHost, (red, say, portEnv) => {
			status.place(red.feature, work.root);
			return inSlot(red.feature, (signal) => {
				const slot = slotWork(work, red.feature, say, portEnv, signal);
				return fixPullChecks(slot.deps, slot.setup, red);
			});
		});
	const pullChecksAcross = revisitAcross(pullChecksOf);
	const pullChecks: PullChecksPass | null = spans
		? {
				drafts: pullChecksAcross.drafts,
				fix: (red, say, portEnv) => pullChecksAcross.owner(red.draft).fix(red, say, portEnv)
			}
		: pullChecksOf(repos.home);
	const conflictsOf = (work: RepoWork) =>
		conflictsPass(
			work.config.conflicts,
			work.codeHost,
			(conflicting, say, portEnv) => {
				status.place(conflicting.feature, work.root);
				return inSlot(conflicting.feature, (signal) => {
					const slot = slotWork(work, conflicting.feature, say, portEnv, signal);
					return fixConflicts(slot.deps, slot.setup, conflicting);
				});
			},
			{
				name: work.name,
				testMerges: (pulls, before) => testMerges(work.root, work.baseBranch, pulls, env, before)
			}
		);
	const conflictsAcross = revisitAcross(conflictsOf);
	const conflicts: ConflictsPass | null = spans
		? {
				drafts: conflictsAcross.drafts,
				fix: (taken, say, portEnv) => conflictsAcross.owner(taken.draft).fix(taken, say, portEnv),
				// each repo has a Merge order of its own
				line: (draft) => conflictsAcross.owner(draft).line(draft)
			}
		: conflictsOf(repos.home);
	const publishOf = (work: RepoWork) =>
		publishPass(work.config.publish, work.codeHost, work.config.conflicts, adapters.tracker.owner);
	const publishAcross = acrossRepos(repos, publishOf, (pass, draft) =>
		// each repo's drafts are held to its own conflicts setting here, so the pass over all of them adds none
		readyToPublish(draft, clock(), readinessOf(pass))
	);
	const reviewer = adapters.tracker.owner;
	const publish: PublishPass | null = spans
		? {
				drafts: publishAcross.drafts,
				publish: (draft) => publishAcross.owner(draft).publish(draft),
				// a repo whose Code host cannot ask asks nobody
				...(reviewer === undefined
					? {}
					: {
							review: {
								reviewer,
								request: (draft) =>
									publishAcross.owner(draft).review?.request(draft) ?? Promise.resolve()
							}
						})
			}
		: publishOf(repos.home);
	// The repo a Feature builds in, as its `**Repo:**` line names it, else on GitHub with reach "owner" the repo it lives in: the Tracker's Feature read and the repo fetched. A fault in either is thrown.
	const featureRepo = async (id: ItemId): Promise<RepoWork> =>
		spans
			? repos.forFeature((await adapters.tracker.feature(id)).body, adapters.livesIn?.(id) ?? null)
			: repos.home;
	// the repo each Feature's claim of ports found, which its build then runs in, so one read and one fetch serve both; a fault the claim met is the build's to meet
	const placed = new Map<ItemId, Promise<RepoWork>>();
	const repoOfPlace = (place: WorkPlace): Promise<RepoWork> => {
		if (place.kind === 'home') return Promise.resolve(repos.home);
		if (place.kind === 'draft') return Promise.resolve(draftRepos.get(place.draft) ?? repos.home);
		const found = featureRepo(place.feature);
		placed.set(place.feature, found);
		return found;
	};
	// The block of ports of the repo a piece of work runs in, as that repo's own factory.json reserves it (docs/adr/0022): `none` when it reserves none, and when the repo cannot be read or built, as the build then hands the Feature back; null when no block is free.
	const claimPorts = async (place: WorkPlace): Promise<PortLease | 'none' | null> => {
		let work: RepoWork;
		try {
			work = await repoOfPlace(place);
		} catch {
			return 'none';
		}
		const reserved = work.setup.refused === undefined ? work.config.ports : undefined;
		if (reserved === undefined) return 'none';
		const lease = await claimBlock(reserved);
		// the Feature waits for a block, and its repo is read afresh when it gets one
		if (lease === null && place.kind === 'feature') placed.delete(place.feature);
		return lease;
	};
	// the build of one Feature, in the repo its `**Repo:**` line names, else on GitHub with reach "owner" the repo it lives in, with the request for changes that started it when it has no Go
	const build = async (feature: Named, say: Say, portEnv?: PortEnv, started?: Asked) => {
		building.add(feature);
		try {
			const claimed = placed.get(feature.id);
			placed.delete(feature.id);
			const work = await (claimed ?? featureRepo(feature.id));
			status.place(feature.id, work.root);
			if (work !== repos.home && work.setup.refused === undefined) {
				say(`${idMark(feature.id)} builds in ${work.name}`);
			}
			return await inSlot(feature.id, async (signal) => {
				const slot = slotWork(work, feature.id, say, portEnv, signal);
				const got = await buildFeature(slot.deps, slot.setup, feature.id, started);
				// a Build a person stopped from the Fleet frees its Slot for the next Feature, as work that was never taken does
				return got.kind === 'stopped' && signal.aborted && !stop.signal.aborted
					? { ...got, freed: true as const }
					: got;
			});
		} finally {
			building.delete(feature);
		}
	};
	const answer: FeedbackPass['answer'] = (feature, asked, say, portEnv) =>
		build(feature, say, portEnv, { asked });
	const homeFeedback = feedbackPass(
		adapters.codeHost,
		answer,
		repos.home.setup.limits.feedbackRounds
	);
	// with many repos, the open pull requests of each one whose Code host answers feedback, each with its own repo's limit on Feedback rounds
	const roundsOf = new WeakMap<OpenPull, number>();
	// each pull request's own repo's Code host reads the Choices on it
	const questionsOf = new WeakMap<OpenPull, NonNullable<FeedbackPass['questions']>>();
	const feedback: FeedbackPass | null = spans
		? {
				pulls: async () => {
					const all = [];
					for (const work of await repos.known()) {
						const pass = feedbackPass(work.codeHost, answer);
						if (pass === null) continue;
						for (const open of await pass.pulls()) {
							roundsOf.set(open, work.setup.limits.feedbackRounds);
							if (pass.questions !== undefined) questionsOf.set(open, pass.questions);
							all.push(open);
						}
					}
					return all;
				},
				answer,
				rounds: (open) => roundsOf.get(open) ?? repos.home.setup.limits.feedbackRounds,
				questions: async (open) => (await questionsOf.get(open)?.(open)) ?? []
			}
		: homeFeedback;
	// the merged pull requests that end their Features' wait (docs/adr/0048): with many repos, those of each repo whose Code host lists them, newest first; when the run last looked is kept in the Home repo's .factory/
	const lookedAt = fileLookedAt(root);
	const merges: MergesPass | null = spans
		? {
				merged: async (since) => {
					const all: MergedNightjarPull[] = [];
					for (const work of await repos.known()) {
						all.push(...((await mergesPass(work.codeHost)?.merged(since)) ?? []));
					}
					return all.sort((a, b) => Date.parse(b.mergedAt) - Date.parse(a.mergedAt));
				},
				lookedAt
			}
		: mergesPass(adapters.codeHost, lookedAt);
	// the page's Give the Go wakes the Queue's poll sleep (docs/adr/0021)
	const wakes = wakeSource();
	const followed: FollowedSettings = {
		reread: settings.reread,
		onChange: (listener) =>
			settings.onChange((keys) => {
				// a fault alone changes no value the queue goes by
				if (keys.length > 0) listener();
			}),
		leavesRoom: (limit) =>
			leavesRoom(limit, {
				now: clock(),
				dailyUsd: settings.inForce().dailyUsd,
				useOverage: mayOverage(),
				spend,
				login,
				lift
			})
	};
	const queueDeps: QueueDeps = {
		wake: wakes,
		...(watching ? { settings: followed } : {}),
		tracker: adapters.tracker,
		person: ready.assignee,
		login,
		pausedOn,
		...(adapters.repoName === null ? {} : { reach: spans ? repos.reach : () => oneRepo(homeName) }),
		logbook: repos.home.deps.logbook,
		build: (feature, say, portEnv) => build(feature, say, portEnv),
		claimPorts,
		...(feedback === null ? {} : { feedback }),
		status,
		now: clock,
		say: runSay,
		sleep: wait,
		signal: stop.signal,
		signals: config.signals,
		...(config.issueStatus ? { issueStatus: true } : {}),
		...(pullChecks === null ? {} : { pullChecks }),
		...(conflicts === null ? {} : { conflicts }),
		...(publish === null ? {} : { publish }),
		...(merges === null ? {} : { merges }),
		// --watch only; a Tracker that cannot find Explorations leaves it nothing to take
		...(watching && adapters.tracker.explorations !== undefined
			? {
					explore: (id: string, say: Say, portEnv?: PortEnv) =>
						exploreIssue(
							exploreDepsOf(
								{ ...ready, person: settings.inForce() },
								{
									// an Exploration runs in the Home repo, the one whose Tracker listed it
									agent: codingAgent(
										slotWork(repos.home, null, say, portEnv, stop.signal).setup,
										session
									),
									spend,
									flags: args,
									portEnv: portEnv ?? {},
									say,
									error: say
								}
							),
							id
						)
				}
			: {}),
		// the pace and the Slots, read afresh each time the queue uses them
		get pollMs() {
			return settings.inForce().pollSeconds * 1000;
		},
		get pauseMs() {
			return pauseMsOf(settings.inForce());
		},
		get backoffMs() {
			return backoffMsOf(settings.inForce());
		},
		get slots() {
			return settings.inForce().parallel;
		},
		branchPrefixes: branchPrefixesOf(config.branchPrefix),
		alive: pidAlive,
		pid: process.pid,
		lastPid,
		branchPushed: (branch) => branchPushed(root, branch, ready.env),
		branchHead: (branch, base) => branchHead(root, branch, base, ready.env),
		...(watching ? { newer: await startStale(realSeams(PACKAGE_DIR, ready.env)) } : {})
	};

	process.once('exit', () => status.doing({ kind: 'off' }));
	process.once('exit', () => live?.stop());
	// keep a Mac awake, so a long run is not put to sleep and a signing agent stays unlocked
	if (process.platform === 'darwin') {
		const awake = spawn('caffeinate', ['-di', '-w', String(process.pid)], { stdio: 'ignore' });
		awake.on('error', () => undefined);
	}
	process.on('SIGINT', () => {
		if (stop.signal.aborted) process.exit(130);
		runSay(
			'stopping: the running session ends and its Ticket goes back; Ctrl-C again to quit at once'
		);
		stop.abort();
	});
	process.once('SIGTERM', () => stop.abort());
	process.once('uncaughtException', (fault) => {
		const now = [...building].map((f) => handBack(queueDeps, f, fault));
		void Promise.all(now).finally(() => process.exit(1));
	});

	// the requests to stop a Build, under the .factory/ of each repo the run builds in
	const unwatchStops = watchStops(() => roots.values(), stopSlot, undefined, wakes.fire);
	// the queue rereads the settings before it takes work; between two looks, and through a Pause, this does
	const unwatchSettings = watching ? watchSettings(settings) : () => undefined;
	try {
		if (args.mode === 'feature' && args.feature !== undefined) {
			// the one Feature holds one block of ports of the repo it builds in, as a Slot's work does
			const claimed = await claimPorts({ kind: 'feature', feature: args.feature });
			if (claimed === null) {
				live?.stop();
				console.error(
					`nightjar: no free, unclaimed block of ports to reserve; stop another run or lower ports.count in the factory.json of the repo #${args.feature} builds in.`
				);
				return ended(2);
			}
			const lease = claimed === 'none' ? null : claimed;
			if (lease !== null) runSay(`ports ${lease.ports}`);
			try {
				// a login that is paused starts no Session: the run says so and ends, as --once does
				const held = loginHold(login, clock());
				if (held !== null) {
					runSay(`paused: ${held.pause.why}`);
					await sayPausedOn(held.stored);
					return ended(1);
				}
				// what its work paused on, stored for the login's other runs; the build has said the Pause itself
				const paused = async (pause: Pause) => {
					const by = rememberPause(login, pause, clock(), runSay, pauseMsOf(ready.person));
					// a Login pool one of whose logins has freed since holds nobody
					if (isLoginLimit(pause.limit?.limit) && (by !== null || login.pooled !== true))
						await sayPausedOn(by);
				};
				// what an earlier run on this machine left Stranded is taken in first; then a Feature with a red draft is fixed, not built: it holds no Go by now
				const fixed = await fixNamed(queueDeps, args.feature, lease?.env);
				if (fixed !== null) {
					if (fixed.kind === 'paused') await paused(fixed);
					return ended(revisitExit(fixed));
				}
				let refusal: string | null;
				try {
					refusal = await cannotClaim(queueDeps, args.feature);
				} catch (fault) {
					refusal = why(fault);
				}
				if (refusal !== null) {
					live?.stop();
					console.error(`nightjar: ${refusal}`);
					return ended(2);
				}
				let outcome;
				try {
					outcome = await buildNamed(queueDeps, args.feature, lease?.env);
				} catch (fault) {
					live?.stop();
					console.error(`nightjar: ${why(fault)}`);
					return ended(2);
				}
				const done: FeatureOutcome | null = outcome;
				if (done?.kind === 'paused') await paused(done);
				else if (done?.kind === 'pull' && done.pause !== undefined) await paused(done.pause);
				return { code: featureExit(outcome), outcome };
			} finally {
				lease?.release();
			}
		}
		return ended(await queue(queueDeps, args.mode === 'once'));
	} finally {
		unwatchStops();
		unwatchSettings();
		// a report still being written ends before the run does
		await Promise.all(reports.map((r) => r.settled()));
		for (const based of bases) based.drop();
		// the redraws would keep the process alive; the block ends on "stopped"
		status.doing({ kind: 'off' });
		live?.stop();
		for (const line of afterBlock) say(line);
	}
}
