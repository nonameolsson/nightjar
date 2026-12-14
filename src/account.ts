// Which Claude login the sessions use: the environment a profile gives them, and the account `claude auth status --json` names.
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Env } from './git.js';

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

// The Keychain item docs/articles/unattended.md has a person keep a token from `claude setup-token` in, under their user name.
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
	if ((env.CLAUDE_CODE_OAUTH_TOKEN ?? '') !== '') return { env, fromKeychain: false };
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

// The account as one line, leaving out what the claude did not say.
export function accountLine(a: Account): string {
	return [
		a.email,
		a.organization,
		a.plan === undefined ? undefined : `${a.plan} plan`,
		a.method === undefined ? undefined : `${a.method} login`,
		a.folder === undefined ? undefined : `config ${a.folder}`
	]
		.filter((part) => part !== undefined)
		.join(', ');
}
