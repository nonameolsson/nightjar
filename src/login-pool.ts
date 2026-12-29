// The Login pool: the Claude logins a person lists as `profiles` in their own config, in order of preference, each asked whose account it is. It only asks: it signs nobody in or out. Its words name an account, so they are for the person's own machine only.
import {
	claudeAccountOf,
	claudeAccountWords,
	configFolder,
	parseAccount,
	profileEnv,
	sameAccount,
	type Account
} from './account.js';
import { firstLine, run, type Env } from './git.js';
import { shellQuote } from './session-copy.js';
import type { ClaudeAccount } from './status-shape.js';

export interface PoolLogin {
	// the entry as the person wrote it, which is what `--profile` takes for it
	readonly name: string;
	// the environment its Sessions run under: its config folder, and no saved token
	readonly env: Env;
	readonly folder: string;
	readonly said: Account | null;
	readonly account: ClaudeAccount;
	// why no Session can run on it, null when it is signed in
	readonly signedOut: string | null;
	// the earlier entry signed in to the same account, which is used in its place; null for a login of its own
	readonly sameAs: string | null;
}

// The longest an entry's claude may take to answer, so one that hangs holds up no run. A slow answer costs the person the login they prefer, so it is longer than a profile that is only listed gets.
const ANSWER_MS = 15_000;

// Each entry of the pool in its order, an entry written twice once. Two on one known account are one login, the first of them; one whose account is not known is a login of its own.
export async function askPool(
	names: readonly string[],
	env: Env,
	cwd: string,
	waitMs: number = ANSWER_MS
): Promise<readonly PoolLogin[]> {
	const asked = await Promise.all(
		[...new Set(names)].map(async (name): Promise<PoolLogin> => {
			const own = profileEnv(name, env);
			const got = await run('claude', ['auth', 'status', '--json'], cwd, own, {
				timeoutMs: waitMs
			});
			const said = parseAccount(got.out);
			let signedOut: string | null = null;
			if (said?.loggedIn === false) signedOut = 'not signed in';
			// an older claude answers in plain text, and exits 0 when it is signed in
			else if (!got.ok && said === null)
				signedOut = `its claude did not say whether it is signed in (${firstLine(got.err)})`;
			return {
				name,
				env: own,
				folder: configFolder(own),
				said,
				account: claudeAccountOf(said, own),
				signedOut,
				sameAs: null
			};
		})
	);
	return asked.map((login, i) => {
		const { account, signedOut } = login;
		if (account.kind !== 'known' || signedOut !== null) return login;
		const first = asked
			.slice(0, i)
			.find(
				(earlier) =>
					earlier.signedOut === null &&
					earlier.account.kind === 'known' &&
					sameAccount(earlier.account, account)
			);
		return first === undefined ? login : { ...login, sameAs: first.name };
	});
}

// The login the run's Sessions use: the first of the pool that is signed in; undefined when none is.
export const firstSignedIn = (pool: readonly PoolLogin[]): PoolLogin | undefined =>
	pool.find((login) => login.signedOut === null);

// The command that signs an entry in. `default` is the login with no CLAUDE_CONFIG_DIR: Claude keeps another one where the variable names ~/.claude.
function signInCommand({ env }: PoolLogin, terminal: Env): string {
	const command = 'claude auth login';
	if (env.CLAUDE_CONFIG_DIR !== undefined)
		return `CLAUDE_CONFIG_DIR=${shellQuote(env.CLAUDE_CONFIG_DIR)} ${command}`;
	return terminal.CLAUDE_CONFIG_DIR === undefined ? command : `env -u CLAUDE_CONFIG_DIR ${command}`;
}

// What is said of one entry: its account and folder, or why it is passed over and how to sign it in. `terminal` is the environment the person would sign it in from.
export const poolLoginWords = (login: PoolLogin, terminal: Env): string =>
	login.signedOut === null
		? `${claudeAccountWords(login.account)}, config ${login.folder}`
		: `${login.signedOut}, config ${login.folder}, so a run passes over it. To sign it in: ${signInCommand(login, terminal)}`;

// For each account two or more entries are signed in to, that they count as one login and which is used.
export function sameLoginWords(pool: readonly PoolLogin[]): readonly string[] {
	return pool.flatMap((first) => {
		const again = pool.filter((login) => login.sameAs === first.name).map((login) => login.name);
		if (again.length === 0) return [];
		const names = new Intl.ListFormat('en-GB').format([first.name, ...again]);
		return [
			`${names} in your Login pool are signed in to one Claude account, ${claudeAccountWords(first.account)}, so they count as one login: ${first.name} is used`
		];
	});
}

// What a run says of its pool as it starts: each entry it passes over, and those that count as one.
export const poolWarnings = (pool: readonly PoolLogin[], terminal: Env): readonly string[] => [
	...pool
		.filter((login) => login.signedOut !== null)
		.map((login) => `login ${login.name}: ${poolLoginWords(login, terminal)}`),
	...sameLoginWords(pool)
];

// The entries a run counts as a login of their own, those on an earlier one's account left out.
export const poolEntries = (pool: readonly PoolLogin[]): readonly PoolLogin[] =>
	pool.filter((login) => login.sameAs === null);

// What a run says, once, as a Session finds the login of the entry `name` signed out: that it is skipped and the command that signs it in again; or, with none `left`, the command for each login of the pool. They hold folders, so they are for the person's own machine only.
export function signedOutLines(
	pool: readonly PoolLogin[],
	name: string,
	left: boolean,
	terminal: Env
): readonly string[] {
	const failed = `the login ${name} failed to authenticate`;
	if (left) {
		const own = pool.find((login) => login.name === name);
		const command = own === undefined ? '' : `: ${signInCommand(own, terminal)}`;
		return [
			`${failed}, so this run skips it from now on. Sign it in again, and the next run you start uses it${command}`
		];
	}
	return [
		`${failed}, and no other login in your Login pool is signed in. Sign one in, then start Nightjar again:`,
		...poolEntries(pool).map((login) => `  ${login.name}: ${signInCommand(login, terminal)}`)
	];
}

// Why a run whose whole pool is signed out does not start.
export const noneSignedInWords = (pool: readonly PoolLogin[], terminal: Env): string =>
	[
		'no login of your Login pool (profiles in config.json) is signed in; sign one in, then run again:',
		...pool.map(
			(login) => `${login.name}: ${login.signedOut ?? ''}; ${signInCommand(login, terminal)}`
		)
	].join('\n');
