import { describe, expect, it } from 'vitest';
import {
	billedWords,
	claudeAccountOf,
	claudeAccountWords,
	configFolder,
	loginLine,
	parseAccount,
	profileEnv,
	sameAccount,
	tokenFingerprint
} from './account.js';

const HOME = '/home/ann';

describe('profileEnv', () => {
	it('leaves the environment alone when there is no profile', () => {
		const env = { HOME, CLAUDE_CONFIG_DIR: '/x', CLAUDE_CODE_OAUTH_TOKEN: 't' };
		expect(profileEnv(undefined, env)).toEqual(env);
	});

	it('points a name at ~/.claude-NAME and drops the token', () => {
		const env = profileEnv('work', { HOME, CLAUDE_CODE_OAUTH_TOKEN: 't', PATH: '/bin' });
		expect(env).toEqual({ HOME, PATH: '/bin', CLAUDE_CONFIG_DIR: '/home/ann/.claude-work' });
		expect('CLAUDE_CODE_OAUTH_TOKEN' in env).toBe(false);
	});

	it('takes a path as the folder itself, with ~/ from home', () => {
		expect(profileEnv('/srv/claude', { HOME }).CLAUDE_CONFIG_DIR).toBe('/srv/claude');
		expect(profileEnv('~/logins/work', { HOME }).CLAUDE_CONFIG_DIR).toBe('/home/ann/logins/work');
	});

	it('means ~/.claude by `default`: no config folder, and still no token', () => {
		const env = profileEnv('default', {
			HOME,
			CLAUDE_CONFIG_DIR: '/x',
			CLAUDE_CODE_OAUTH_TOKEN: 't'
		});
		expect(env).toEqual({ HOME });
	});
});

describe('configFolder', () => {
	it('is the folder CLAUDE_CONFIG_DIR names, else ~/.claude, as a whole path', () => {
		expect(configFolder({ HOME })).toBe('/home/ann/.claude');
		expect(configFolder({ HOME, CLAUDE_CONFIG_DIR: '/home/ann/.claude-work/' })).toBe(
			'/home/ann/.claude-work'
		);
	});
});

describe('sameAccount', () => {
	const ann = { email: 'ann@work.example', organization: 'Acme' };

	it('takes the email in any case, and tells one email in two organizations apart', () => {
		expect(sameAccount(ann, { ...ann, email: 'Ann@Work.example' })).toBe(true);
		expect(sameAccount(ann, { ...ann, email: 'bob@work.example' })).toBe(false);
		expect(sameAccount(ann, { ...ann, organization: 'Globex' })).toBe(false);
		expect(sameAccount(ann, { ...ann, organization: null })).toBe(false);
	});
});

describe('parseAccount', () => {
	it('reads either spelling of the fields', () => {
		const a = parseAccount(
			JSON.stringify({
				loggedIn: true,
				email: 'ann@x.io',
				orgName: 'Acme',
				subscriptionType: 'max',
				authMethod: 'claude.ai',
				configDirectory: '/home/ann/.claude-work'
			})
		);
		const b = parseAccount(
			JSON.stringify({
				loggedIn: true,
				emailAddress: 'ann@x.io',
				organizationName: 'Acme',
				subscriptionType: 'max',
				authMethod: 'claude.ai',
				configDirectory: '/home/ann/.claude-work'
			})
		);
		expect(a).toEqual(b);
		expect(a).toEqual({
			loggedIn: true,
			email: 'ann@x.io',
			organization: 'Acme',
			plan: 'max',
			method: 'claude.ai',
			folder: '/home/ann/.claude-work'
		});
	});

	it('knows a signed-out login', () => {
		expect(parseAccount('{"loggedIn": false}')).toEqual({ loggedIn: false });
	});

	it('gives null for what is not JSON', () => {
		expect(parseAccount('not json')).toBeNull();
		expect(parseAccount('[]')).toBeNull();
	});
});

describe('tokenFingerprint', () => {
	const of = (token?: string) =>
		tokenFingerprint(token === undefined ? {} : { CLAUDE_CODE_OAUTH_TOKEN: token });

	it('tells one token from another, is short, and holds nothing of the token', () => {
		expect(of('sk-ant-oat01-one')).toMatch(/^[0-9a-f]{12}$/);
		expect(of('sk-ant-oat01-one')).toBe(of('sk-ant-oat01-one\n'));
		expect(of('sk-ant-oat01-one')).not.toBe(of('sk-ant-oat01-two'));
	});

	it('is none with no token', () => {
		expect(of()).toBeNull();
		expect(of('')).toBeNull();
	});
});

describe('the Claude account', () => {
	const known = { kind: 'known', email: 'ann@work.example', organization: 'Acme' } as const;

	it('is known by its email and organization where claude names them', () => {
		const said = { loggedIn: true, email: 'ann@work.example', organization: 'Acme' };
		expect(claudeAccountOf(said, {})).toEqual(known);
		expect(claudeAccountOf({ loggedIn: true, email: 'ann@work.example' }, {})).toEqual({
			...known,
			organization: null
		});
	});

	it('is not known for a token, from the environment or as claude says, whatever the config folder', () => {
		const said = { loggedIn: true, method: 'oauth_token', folder: '/home/ann/.claude-work' };
		expect(claudeAccountOf(said, {})).toEqual({ kind: 'token' });
		const env = { CLAUDE_CODE_OAUTH_TOKEN: 't' };
		expect(claudeAccountOf({ loggedIn: true }, env)).toEqual({ kind: 'token' });
	});

	it('is not known for an older claude, which names no email or answers no JSON', () => {
		expect(claudeAccountOf({ loggedIn: true, method: 'claude.ai' }, {})).toEqual({
			kind: 'unknown'
		});
		expect(claudeAccountOf(null, { CLAUDE_CODE_OAUTH_TOKEN: '' })).toEqual({ kind: 'unknown' });
	});

	it('is said by its email and organization, or as not known', () => {
		expect(claudeAccountWords(known)).toBe('ann@work.example (Acme)');
		expect(claudeAccountWords({ ...known, organization: null })).toBe('ann@work.example');
		expect(claudeAccountWords({ kind: 'token' })).toBe('a saved token, account not known');
		expect(claudeAccountWords({ kind: 'unknown' })).toBe('account not known');
	});

	it('is what a run says it bills, unless that is the API key', () => {
		expect(billedWords(known)).toBe('Claude: ann@work.example (Acme)');
		expect(billedWords({ kind: 'unknown' })).toBe('Claude: account not known');
		expect(billedWords(null)).toBe('billing ANTHROPIC_API_KEY');
	});

	it('stands first in doctor’s line, before what else claude said and the folder', () => {
		const folder = '/home/ann/.claude';
		expect(
			loginLine({
				account: known,
				said: { loggedIn: true, plan: 'max', method: 'claude.ai' },
				folder,
				tokenFrom: null
			})
		).toBe('ann@work.example (Acme), max plan, claude.ai login, config /home/ann/.claude');
		expect(
			loginLine({
				account: { kind: 'token' },
				said: { loggedIn: true, method: 'oauth_token' },
				folder,
				tokenFrom: 'the Keychain'
			})
		).toBe(
			'a saved token, account not known (--profile NAME picks an account by name), config /home/ann/.claude, token from the Keychain'
		);
		expect(loginLine({ account: { kind: 'unknown' }, said: null, folder, tokenFrom: null })).toBe(
			'account not known, config /home/ann/.claude'
		);
	});
});
