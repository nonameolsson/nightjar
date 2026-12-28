// Which Claude login the sessions use: the environment a profile gives them, and the account `claude auth status --json` names.
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Env } from './git.js';
import type { ClaudeAccount } from './status-shape.js';

// The sessions' environment under `profile`: its config folder, and no token, which would win over that folder.
export function profileEnv(profile: string | undefined, env: Env): Env {
	if (profile === undefined) return env;
	const { CLAUDE_CONFIG_DIR: _dir, CLAUDE_CODE_OAUTH_TOKEN: _token, ...rest } = env;
	if (profile === 'default') return rest;
	const home = env.HOME ?? homedir();
	let folder = join(home, `.claude-${profile}`);
	// a value with a slash is the folder itself; `~/` is the home folder
	if (profile.startsWith('~/')) folder = join(home, profile.slice(2));
	else if (profile.includes('/')) folder = profile;
	return { ...rest, CLAUDE_CONFIG_DIR: folder };
}

// The config folder of the Claude login under `env`, as a whole path.
export const configFolder = (env: Env): string =>
	resolve(env.CLAUDE_CONFIG_DIR ?? join(env.HOME ?? homedir(), '.claude'));

// The Keychain item docs/articles/run.md has a person keep a token from `claude setup-token` in, under their user name.
export const KEYCHAIN_SERVICE = 'claude-code-oauth-token';

// The arguments of macOS `security` that print that item's token.
export const keychainArgs = (user: string): readonly string[] => [
	'find-generic-password',
	'-a',
	user,
	'-s',
	KEYCHAIN_SERVICE,
	'-w'
];

// The sessions' environment with the token `read` finds, when it holds none of its own; `read` gives null for none.
export async function withKeychainToken(
	env: Env,
	read: () => Promise<string | null>
): Promise<{ readonly env: Env; readonly fromKeychain: boolean }> {
	if (holdsToken(env)) return { env, fromKeychain: false };
	const token = (await read())?.trim() ?? '';
	if (token === '') return { env, fromKeychain: false };
	return { env: { ...env, CLAUDE_CODE_OAUTH_TOKEN: token }, fromKeychain: true };
}

export interface Account {
	readonly loggedIn: boolean;
	readonly email?: string;
	readonly organization?: string;
	readonly plan?: string;
	readonly method?: string;
	readonly folder?: string;
}

const text = (value: unknown): string | undefined =>
	typeof value === 'string' && value !== '' ? value : undefined;

// The account in `claude auth status --json`, which has spelled its fields differently across versions; null when it is not JSON.
export function parseAccount(json: string): Account | null {
	let value: unknown;
	try {
		value = JSON.parse(json);
	} catch {
		return null;
	}
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
	const f: ReadonlyMap<string, unknown> = new Map(Object.entries(value));
	const fields = {
		email: text(f.get('email')) ?? text(f.get('emailAddress')),
		organization: text(f.get('orgName')) ?? text(f.get('organizationName')),
		plan: text(f.get('subscriptionType')),
		method: text(f.get('authMethod')),
		folder: text(f.get('configDirectory'))
	};
	return {
		loggedIn: f.get('loggedIn') === true,
		...Object.fromEntries(Object.entries(fields).filter((e) => e[1] !== undefined))
	};
}

// Whether the sessions' environment holds a saved token, which wins over the login of the config folder.
export const holdsToken = (env: Env): boolean => (env.CLAUDE_CODE_OAUTH_TOKEN ?? '') !== '';

// A short one-way fingerprint of the saved token in `env`, which tells one token from another where the token itself is never written; null with no token.
export function tokenFingerprint(env: Env): string | null {
	const token = (env.CLAUDE_CODE_OAUTH_TOKEN ?? '').trim();
	return token === '' ? null : createHash('sha256').update(token).digest('hex').slice(0, 12);
}

// The account the sessions under `env` bill, from what their claude said of its login; null is an answer that was not JSON. An account is known only where claude named its email: never guessed from the config folder, which a token wins over.
export function claudeAccountOf(said: Account | null, env: Env): ClaudeAccount {
	if (said?.email !== undefined) {
		return { kind: 'known', email: said.email, organization: said.organization ?? null };
	}
	return { kind: said?.method === 'oauth_token' || holdsToken(env) ? 'token' : 'unknown' };
}

interface Named {
	readonly email: string;
	readonly organization: string | null;
}

// Whether two accounts Claude named are one: the same email, in any case, in the same organization, as each organization has limits of its own.
export const sameAccount = (a: Named, b: Named): boolean =>
	a.email.toLowerCase() === b.email.toLowerCase() && a.organization === b.organization;

// The account in words, as the terminal and the page say it. They are for the person's own machine: an email and an organization never go to the Tracker, the Code host, the Logbook or a Case file.
export function claudeAccountWords(account: ClaudeAccount): string {
	switch (account.kind) {
		case 'known':
			return account.organization === null
				? account.email
				: `${account.email} (${account.organization})`;
		case 'token':
			return 'a saved token, account not known';
		case 'unknown':
			return 'account not known';
	}
}

// The same, with how to pick an account by name where a token hides it.
const wordsWithWayOut = (account: ClaudeAccount): string =>
	account.kind === 'token'
		? `${claudeAccountWords(account)} (--profile NAME picks an account by name)`
		: claudeAccountWords(account);

// What the first line of a run says it bills: the Claude account, or the API key for null.
export const billedWords = (account: ClaudeAccount | null): string =>
	account === null ? 'billing ANTHROPIC_API_KEY' : `Claude: ${wordsWithWayOut(account)}`;

// The login as `nightjar doctor` says it: the account, what else claude said of it, the config folder used and where a token came from.
export function loginLine(o: {
	readonly account: ClaudeAccount;
	readonly said: Account | null;
	readonly folder: string;
	readonly tokenFrom: string | null;
}): string {
	const { account, said, folder, tokenFrom } = o;
	return [
		wordsWithWayOut(account),
		said?.plan === undefined ? undefined : `${said.plan} plan`,
		// a token's words already say how it signs in
		said?.method === undefined || account.kind === 'token' ? undefined : `${said.method} login`,
		`config ${folder}`,
		tokenFrom === null ? undefined : `token from ${tokenFrom}`
	]
		.filter((part) => part !== undefined)
		.join(', ');
}
