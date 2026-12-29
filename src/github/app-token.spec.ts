// A Nightjar App's tokens, over a fake of GitHub's App endpoints behind the `request` seam.
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { KeyObject } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { passingFault } from '../fault.js';
import { PassingFault } from '../passing-fault.js';
import type { Env, Run } from '../git.js';
import { appGh, AppTokens, keyFileFault, RENEW_MS } from './app-token.js';
import { appKey, FakeGitHubApp } from './fake-app.js';

const MINUTE = 60_000;
const START = Date.UTC(2026, 11, 12, 22, 0);

let dir: string;
let keyFile: string;
let publicKey: KeyObject;
let now: number;
let github: FakeGitHubApp;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'nightjar-app-token-'));
	({ keyFile, publicKey } = appKey(dir));
	now = START;
	github = new FakeGitHubApp(1234, publicKey, 'nightjar-ann', () => now);
	github.install('o/app', 42);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const tokens = (file = keyFile) =>
	new AppTokens({ id: 1234, keyFile: file, from: 'config.json' }, github.request, () => now);

describe('AppTokens', () => {
	it("finds the repo's installation once, and swaps a signed JWT for its token", async () => {
		const app = tokens();
		expect(await app.token('o/app')).toBe('ghs_1');
		expect(await app.token('o/app')).toBe('ghs_1');
		expect(github.asked).toEqual([
			{ method: 'GET', path: '/repos/o/app/installation' },
			{ method: 'POST', path: '/app/installations/42/access_tokens' }
		]);
	});

	it('renews the token before it expires, so a run longer than an hour never carries an expired one', async () => {
		const app = tokens();
		expect(await app.token('o/app')).toBe('ghs_1');
		now = START + 60 * MINUTE - RENEW_MS - MINUTE;
		expect(await app.token('o/app')).toBe('ghs_1');
		now = START + 60 * MINUTE - RENEW_MS + MINUTE;
		expect(await app.token('o/app')).toBe('ghs_2');
		now = START + 3 * 60 * MINUTE;
		const late = await app.fresh('o/app');
		expect(late.token).toBe('ghs_3');
		expect(late.expiresAt - now).toBe(60 * MINUTE);
		// the installation is still the one found first
		expect(github.asked.filter((a) => a.path.endsWith('/installation'))).toHaveLength(1);
	});

	it('asks for one token when calls come at once', async () => {
		const app = tokens();
		const got = await Promise.all([app.token('o/app'), app.token('o/app'), app.token('o/app')]);
		expect(got).toEqual(['ghs_1', 'ghs_1', 'ghs_1']);
		expect(github.tokens).toBe(1);
	});

	it('names the bot it acts as, from the App slug', async () => {
		expect(await tokens().login()).toBe('nightjar-ann[bot]');
	});

	it("links to the App's permissions, under its owner's settings", async () => {
		const linkOf = (owner: object) =>
			new AppTokens({ id: 1234, keyFile, from: 'config.json' }, () =>
				Promise.resolve({ status: 200, text: JSON.stringify({ slug: 'nightjar-ann', owner }) })
			).permissionsLink();
		expect(await linkOf({ login: 'ann', type: 'User' })).toBe(
			'https://github.com/settings/apps/nightjar-ann/permissions'
		);
		expect(await linkOf({ login: 'acme', type: 'Organization' })).toBe(
			'https://github.com/organizations/acme/settings/apps/nightjar-ann/permissions'
		);
	});

	it('says where to install the App on a repo it is not installed on, and asks again next time', async () => {
		const app = tokens();
		await expect(app.token('o/other')).rejects.toThrow(
			'the Nightjar App 1234 is not installed on o/other: install it at https://github.com/apps/nightjar-ann/installations/new, and give it that repo.'
		);
		github.install('o/other', 7);
		expect(await app.installation('o/other')).toBe(7);
	});

	it('finds the installation again once GitHub refuses a token for the one it kept, as when the App is installed again', async () => {
		const app = tokens();
		expect(await app.token('o/app')).toBe('ghs_1');
		github.install('o/app', 43);
		now = START + 60 * MINUTE;
		await expect(app.token('o/app')).rejects.toThrow(/HTTP 404/);
		expect(await app.token('o/app')).toBe('ghs_2');
		expect(github.asked.slice(-2)).toEqual([
			{ method: 'GET', path: '/repos/o/app/installation' },
			{ method: 'POST', path: '/app/installations/43/access_tokens' }
		]);
	});

	it("says GitHub's refusal of the token", async () => {
		github.refuse(403);
		await expect(tokens().token('o/app')).rejects.toThrow(
			'GitHub refused to get an installation token for the Nightjar App 1234: HTTP 403: Forbidden.'
		);
	});

	it('says a key GitHub does not take is maybe not the App’s', async () => {
		const other = appKey(mkdtempSync(join(dir, 'other-')));
		await expect(tokens(other.keyFile).token('o/app')).rejects.toThrow(
			/HTTP 401: A JSON web token could not be decoded; GitHub did not take the App's key/
		);
	});

	it('says a missing key file, and one that holds no key', async () => {
		await expect(tokens(join(dir, 'gone.pem')).token('o/app')).rejects.toThrow(
			/cannot read the Nightjar App's private key .*gone\.pem/
		);
		const junk = join(dir, 'junk.pem');
		writeFileSync(junk, 'not a key', { mode: 0o600 });
		await expect(tokens(junk).token('o/app')).rejects.toThrow(
			/junk\.pem holds no private key Nightjar can sign with/
		);
	});

	it('says why it could not reach GitHub', async () => {
		const down = new AppTokens({ id: 1234, keyFile, from: 'config.json' }, () =>
			Promise.reject(new TypeError('fetch failed'))
		);
		await expect(down.token('o/app')).rejects.toThrow(
			"could not reach GitHub to find the Nightjar App's installation on o/app: fetch failed"
		);
	});
});

describe('appGh', () => {
	const seen: (Env | undefined)[] = [];
	const gh = (args: readonly string[], env?: Env): Promise<Run> => {
		seen.length = 0;
		seen.push(env);
		return Promise.resolve({ ok: true, out: args.join(' '), err: '', missing: false });
	};

	it("runs each gh call with the repo's installation token as GH_TOKEN, beside what the call adds", async () => {
		const run = appGh(gh, tokens(), 'o/app');
		await run(['api', 'user'], { EXTRA: 'x' });
		expect(seen).toEqual([{ EXTRA: 'x', GH_TOKEN: 'ghs_1' }]);
	});

	it('throws a passing fault, never calling gh as the person, when no token can be had', async () => {
		github.refuse(500);
		const run = appGh(gh, tokens(), 'o/app');
		seen.length = 0;
		const fault: unknown = await run(['api', 'user']).catch((f: unknown) => f);
		expect(fault).toBeInstanceOf(PassingFault);
		expect(passingFault(fault)).toBe(true);
		expect(String(fault)).toMatch(/the Nightjar App got no token for o\/app/);
		expect(seen).toEqual([]);
	});

	// A gh that GitHub answers with Bad credentials for each token in `refused`, and records the token of every call.
	const refusing =
		(refused: readonly string[], carried: string[]) => (args: readonly string[], env?: Env) => {
			const token = env?.GH_TOKEN ?? '';
			carried.push(token);
			const bad = refused.includes(token);
			return Promise.resolve({
				ok: !bad,
				out: bad ? '' : args.join(' '),
				err: bad ? 'gh: Bad credentials (HTTP 401)' : '',
				missing: false
			});
		};

	it('forgets a token GitHub no longer takes, and makes the call once more with a new one', async () => {
		const carried: string[] = [];
		const run = appGh(refusing(['ghs_1'], carried), tokens(), 'o/app');
		expect((await run(['api', 'user'])).ok).toBe(true);
		expect(carried).toEqual(['ghs_1', 'ghs_2']);
		expect(github.asked.filter((a) => a.path.endsWith('/installation'))).toHaveLength(2);
	});

	it('throws a passing fault when GitHub refuses the new token too, never calling gh as the person', async () => {
		const carried: string[] = [];
		const app = tokens();
		const run = appGh(refusing(['ghs_1', 'ghs_2'], carried), app, 'o/app');
		const fault: unknown = await run(['api', 'user']).catch((f: unknown) => f);
		expect(fault).toBeInstanceOf(PassingFault);
		expect(passingFault(fault)).toBe(true);
		expect(String(fault)).toMatch(/GitHub refused the Nightjar App's token for o\/app.*HTTP 401/);
		expect(carried).toEqual(['ghs_1', 'ghs_2']);
		// forgotten, so the run's next try gets a token again
		expect(await app.token('o/app')).toBe('ghs_3');
	});
});

describe('keyFileFault', () => {
	it('passes a key only its owner can read', () => {
		expect(keyFileFault(keyFile, 'linux')).toBeNull();
	});

	it('fails a key others can read, a missing key, and a file with no key', () => {
		chmodSync(keyFile, 0o644);
		expect(keyFileFault(keyFile, 'linux')).toMatch(
			/can be read by others \(mode 644\): run `chmod 600 /
		);
		// Windows has no mode to read
		expect(keyFileFault(keyFile, 'win32')).toBeNull();
		expect(keyFileFault(join(dir, 'gone.pem'), 'linux')).toMatch(/gone\.pem is missing/);
		const junk = join(dir, 'junk.pem');
		writeFileSync(junk, 'not a key', { mode: 0o600 });
		expect(keyFileFault(junk, 'linux')).toMatch(/holds no private key Nightjar can read/);
	});
});
