// The profiles on this machine and the Claude account each is signed in to, for `nightjar doctor`, the start of a run and a Pause. It only asks: it signs nobody in or out. Its words name an account, so they are for the person's own machine only.
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
	claudeAccountOf,
	claudeAccountWords,
	configFolder,
	holdsToken,
	parseAccount,
	profileEnv,
	sameAccount
} from './account.js';
import { run, type Env } from './git.js';
import {
	holdsRun,
	loginPausePath,
	ownerAccount,
	pauseOwner,
	readLoginPause,
	type LoginPause
} from './login-pause.js';
import { asideLines, pauseAside, type HowToStart } from './pause-account.js';
import { shellQuote } from './session-copy.js';
import type { ClaudeAccount, PauseAccount, PauseProfile } from './status-shape.js';

interface Folder {
	// what `--profile` takes for it
	readonly name: string;
	readonly folder: string;
}

export interface Profile extends Folder {
	readonly account: ClaudeAccount;
}

// The longest a profile's claude may take to answer, so one that hangs holds up neither doctor nor a run.
const ANSWER_MS = 5_000;

// The profiles Claude has been started with, `default` first. No other folder is asked, as `claude auth status` writes files into the one it is given.
function profileFolders(env: Env): readonly Folder[] {
	const home = env.HOME ?? homedir();
	let entries: string[];
	try {
		entries = readdirSync(home).sort();
	} catch {
		return [];
	}
	const names = entries
		.filter(
			(entry) => entry.startsWith('.claude-') && existsSync(join(home, entry, '.claude.json'))
		)
		// picked by its path where the name would not do: `--profile default` is ~/.claude, and a value that starts with `--` reads as a flag
		.map((entry) =>
			entry === '.claude-default' || entry.startsWith('.claude---')
				? `~/${entry}`
				: entry.slice('.claude-'.length)
		)
		.filter((name) => name !== '');
	// with no CLAUDE_CONFIG_DIR, Claude keeps this file beside ~/.claude, not in it
	if (entries.includes('.claude') && entries.includes('.claude.json')) names.unshift('default');
	return names.map((name) => ({ name, folder: configFolder(profileEnv(name, env)) }));
}

// Each profile that is signed in, with its account. One that is signed out, or whose claude fails or does not answer within `waitMs`, is left out.
export async function signedInProfiles(
	env: Env,
	cwd: string,
	waitMs: number = ANSWER_MS
): Promise<readonly Profile[]> {
	const asked = await Promise.all(
		profileFolders(env).map(async (profile): Promise<Profile | null> => {
			// without the token, as `--profile` runs it
			const own = profileEnv(profile.name, env);
			const got = await run('claude', ['auth', 'status', '--json'], cwd, own, {
				timeoutMs: waitMs
			});
			const said = got.ok ? parseAccount(got.out) : null;
			return said?.loggedIn === true ? { ...profile, account: claudeAccountOf(said, own) } : null;
		})
	);
	return asked.filter((profile) => profile !== null);
}

// The signed-in profiles a person could go on with while a Pause holds a run on one of `paused`: those on another account, each with when the Pause its own config folder holds ends. Where none of `paused` is known, as on a saved token, it is every one, as none can be told to be the paused account.
async function otherProfiles(
	env: Env,
	cwd: string,
	paused: readonly ClaudeAccount[],
	now: Date,
	// the config folders of the run's Login pool, whose logins the run goes on with by itself
	pooled: ReadonlySet<string>
): Promise<readonly PauseProfile[]> {
	const known = paused.filter((account) => account.kind === 'known');
	const profiles = await signedInProfiles(env, cwd);
	return profiles
		.filter(
			({ folder, account }) =>
				!pooled.has(folder) &&
				(known.length === 0 ||
					(account.kind === 'known' && !known.some((held) => sameAccount(held, account))))
		)
		.map(({ name, account }) => {
			const pause = readLoginPause(loginPausePath(env, name), now);
			// the profile is asked with no token, so a Pause it would go on past is not its own
			const holds = pause !== null && holdsRun(pause, pauseOwner(account, null));
			return { name, account, pausedUntil: holds ? pause.until : null };
		});
}

// What a run does as a Pause on a limit of a Claude login begins: it records whose limit it is, asks the profiles which account each is on, records those too, and gives the lines for the terminal. `held` is the stored Pause that holds the run, null for a limit the run reached itself. A run that bills the API key (`account` null) is on no account to change, so it asks no profile.
export function pauseTeller(o: {
	readonly env: Env;
	readonly cwd: string;
	readonly account: ClaudeAccount | null;
	// the logins of the run's Login pool, where it is on several: none of them is another account to go on with
	readonly pool?: readonly { readonly folder: string; readonly account: ClaudeAccount }[];
	readonly now: () => Date;
	readonly how: HowToStart;
	readonly record: (whose: PauseAccount) => void;
}): (held: LoginPause | null) => Promise<readonly string[]> {
	const pool = o.pool ?? [];
	const pooled = new Set(pool.map((login) => login.folder));
	return async (held) => {
		const account = held === null ? o.account : ownerAccount(held.owner);
		if (account === null) return [];
		const own = held?.logins === undefined ? { account } : { account, pool: true };
		let whose: PauseAccount = own;
		o.record(whose);
		if (o.account !== null) {
			const paused = [account, o.account, ...pool.map((login) => login.account)];
			const profiles = await otherProfiles(o.env, o.cwd, paused, o.now(), pooled);
			whose = { ...own, profiles };
			o.record(whose);
		}
		return asideLines(pauseAside(whose, o.now(), o.how));
	};
}

// The profiles that are signed in to the account of `profile`, itself among them; none where that account is not known.
function sharingWith(profile: Profile, profiles: readonly Profile[]): readonly Profile[] {
	const { account } = profile;
	if (account.kind !== 'known') return [];
	return profiles.filter((p) => p.account.kind === 'known' && sameAccount(p.account, account));
}

function sharedWords(shared: readonly Profile[]): string | null {
	const last = shared.at(-1);
	if (last === undefined || shared.length < 2) return null;
	const names = `${shared
		.slice(0, -1)
		.map((p) => p.name)
		.join(', ')} and ${last.name}`;
	// never `default`, which stands first: with CLAUDE_CONFIG_DIR set to ~/.claude, Claude keeps another login than with none
	const command = `CLAUDE_CONFIG_DIR=${shellQuote(last.folder)} claude auth login`;
	return `the profiles ${names} are signed in to one Claude account, ${claudeAccountWords(last.account)}, so they share one limit. To give ${last.name} another account, sign it in again: ${command}`;
}

// A warning for each account that two or more of `profiles` are signed in to: which, that they share one limit, and how to sign one in again. Those that are all in the Login pool, by the config folders `pooled`, count as one login there, which the pool says itself.
export function sharedWarnings(
	profiles: readonly Profile[],
	pooled: ReadonlySet<string> = new Set()
): readonly string[] {
	return profiles.flatMap((profile) => {
		const shared = sharingWith(profile, profiles);
		if (shared.every(({ folder }) => pooled.has(folder))) return [];
		const words = shared[0] === profile ? sharedWords(shared) : null;
		return words === null ? [] : [words];
	});
}

// The same warning for a run whose Sessions run under `env`, on `account`; null when its own profile shares its account with no other. A run on a saved token or the API key is on no profile, so it asks none.
export async function ownSharedWarning(
	env: Env,
	account: ClaudeAccount | null,
	cwd: string
): Promise<string | null> {
	if (account?.kind !== 'known' || holdsToken(env)) return null;
	const folder = configFolder(env);
	const folders = profileFolders(env);
	if (folders.length < 2 || !folders.some((p) => p.folder === folder)) return null;
	const profiles = await signedInProfiles(env, cwd);
	const own = profiles.find((p) => p.folder === folder);
	return own === undefined ? null : sharedWords(sharingWith(own, profiles));
}

// On a saved token, whose login the config folder under `env` holds and how to use it instead; null with no token, or where that folder is no signed-in profile whose account is known.
export function besideTokenWords(env: Env, profiles: readonly Profile[]): string | null {
	if (!holdsToken(env)) return null;
	const folder = configFolder(env);
	const own = profiles.find((p) => p.folder === folder);
	if (own?.account.kind !== 'known') return null;
	return `used in place of the login of ${folder}, which is ${claudeAccountWords(own.account)}; --profile ${shellQuote(own.name)} uses that account`;
}
