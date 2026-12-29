// `nightjar app` over a faked GitHub behind the `request` seam: the manifest page, the callback, and what it writes to the person's config folder.
import {
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appFlow, PAGE_HEADERS, saveApp, type AppFlow } from './app-command.js';
import type { AppRequest } from './github/app-token.js';
import { runNightjar } from './main.js';

const ORIGIN = 'http://127.0.0.1:4547';
const PEM = "the App's private key, as PEM\n";

let dir: string;
let env: Record<string, string>;
let out: string[];
let err: string[];
// the codes GitHub was asked to trade
let traded: string[];
// how GitHub answers the next trade: 201 with the App, or a refusal
let answer: { status: number; body: unknown };

const request: AppRequest = (url) => {
	traded.push(/app-manifests\/([^/]+)\/conversions$/.exec(url)?.[1] ?? url);
	return Promise.resolve({ status: answer.status, text: JSON.stringify(answer.body) });
};

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'nightjar-app-'));
	env = { HOME: dir, XDG_CONFIG_HOME: join(dir, 'config') };
	out = [];
	err = [];
	traded = [];
	answer = {
		status: 201,
		body: {
			id: 123456,
			slug: 'nightjar-ann',
			name: 'nightjar-ann',
			owner: { login: 'ann' },
			pem: PEM
		}
	};
	vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
	vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
});
afterEach(() => {
	vi.restoreAllMocks();
	rmSync(dir, { recursive: true, force: true });
});

const folder = () => join(dir, 'config', 'nightjar');
const configPath = () => join(folder(), 'config.json');
const keyPath = () => join(folder(), 'app-123456.pem');
const readConfig = (): unknown => JSON.parse(readFileSync(configPath(), 'utf8'));
const writeConfig = (value: unknown) => {
	mkdirSync(folder(), { recursive: true });
	writeFileSync(configPath(), JSON.stringify(value));
};

// Text as it was before the page escaped it.
const unescaped = (text: string) =>
	text.replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)));

// The form of a manifest page: where it posts, the state it carries, and its manifest.
function formOf(body: string): { action: string; state: string; manifest: unknown } {
	const action = unescaped(/<form method="post" action="([^"]*)">/.exec(body)?.[1] ?? '');
	const manifest = unescaped(
		/<input type="hidden" name="manifest" value="([^"]*)">/.exec(body)?.[1] ?? ''
	);
	return {
		action,
		state: new URL(action).searchParams.get('state') ?? '',
		manifest: JSON.parse(manifest)
	};
}

// A flow whose states are s1, s2 and on.
function flow(org?: string): AppFlow {
	let n = 0;
	return appFlow({
		env,
		request,
		origin: () => ORIGIN,
		state: () => `s${String((n += 1))}`,
		...(org === undefined ? {} : { org })
	});
}

describe('nightjar app: the manifest page', () => {
	it('posts a manifest to GitHub that names the callback, the permissions and no webhook', async () => {
		const page = await flow().answer('/');
		expect(page.status).toBe(200);
		const { action, state, manifest } = formOf(page.body);
		expect(action).toBe(`https://github.com/settings/apps/new?state=${state}`);
		expect(manifest).toMatchObject({
			redirect_url: `${ORIGIN}/callback`,
			description:
				'Nightjar builds GitHub issues into draft pull requests. It comments on the issues it works on and never merges on its own.',
			public: false,
			default_permissions: {
				issues: 'write',
				pull_requests: 'write',
				contents: 'write',
				checks: 'read',
				statuses: 'read',
				actions: 'read',
				metadata: 'read'
			}
		});
		expect(manifest).not.toHaveProperty('hook_attributes');
		expect(manifest).not.toHaveProperty('default_events');
		expect(page.body).toContain('Create the App on GitHub');
	});

	it('gives each page a state of its own', async () => {
		const flowing = flow();
		const first = formOf((await flowing.answer('/')).body);
		const second = formOf((await flowing.answer('/')).body);
		expect(first.state).not.toBe(second.state);
	});

	it("with --org, posts to the organization's new-App page and names the App for it", async () => {
		const page = await flow('acme').answer('/');
		const { action, state, manifest } = formOf(page.body);
		expect(action).toBe(`https://github.com/organizations/acme/settings/apps/new?state=${state}`);
		expect(manifest).toMatchObject({ name: 'nightjar-acme' });
		expect(page.body).toContain('the organization <strong>acme</strong>');
	});

	it('answers any other path with Not found', async () => {
		expect((await flow().answer('/elsewhere')).status).toBe(404);
	});
});

describe('nightjar app: the callback', () => {
	const callback = async (flowing: AppFlow, state: string, code = 'c0de') =>
		flowing.answer(`/callback?code=${code}&state=${state}`);

	it('trades the code, writes the key readable only by the person and app to config.json, and prints the install link', async () => {
		writeConfig({ assignee: 'ann', dailyUsd: 30 });
		const flowing = flow();
		const { state } = formOf((await flowing.answer('/')).body);
		const page = await callback(flowing, state);
		expect(page.status).toBe(200);
		expect(traded).toEqual(['c0de']);
		expect(readFileSync(keyPath(), 'utf8')).toBe(PEM);
		expect(statSync(keyPath()).mode & 0o777).toBe(0o600);
		expect(readConfig()).toEqual({
			assignee: 'ann',
			dailyUsd: 30,
			app: { id: 123456, keyFile: keyPath() }
		});
		const link = 'https://github.com/apps/nightjar-ann/installations/new';
		expect(out).toContain(
			`nightjar: next: install the App on the repos Nightjar builds in: ${link}`
		);
		expect(out).toContain(`nightjar: wrote its private key to ${keyPath()}, readable only by you`);
		expect(out.join('\n')).not.toContain('add "assignee"');
		expect(page.body).toContain(`href="${link}"`);
		await expect(flowing.saved).resolves.toMatchObject({ link, keyFile: keyPath() });
	});

	it("holds the logo in the page, to download, and links to the App's settings, where it goes", async () => {
		const settingsOf = async (org?: string) => {
			const flowing = flow(org);
			const { state } = formOf((await flowing.answer('/')).body);
			const { body } = await callback(flowing, state);
			const logo = /<a href="data:image\/png;base64,([^"]+)" download="nightjar-logo.png">/.exec(
				body
			);
			expect(Buffer.from(logo?.[1] ?? '', 'base64')).toEqual(
				readFileSync(new URL('../website/nightjar-logo.png', import.meta.url))
			);
			return /href="(https:[^"]*settings\/apps[^"]*)"/.exec(body)?.[1];
		};
		expect(await settingsOf()).toBe('https://github.com/settings/apps/nightjar-ann');
		expect(out.join('\n')).toContain(
			'under Display information: https://github.com/settings/apps/nightjar-ann'
		);
		expect(await settingsOf('acme')).toBe(
			'https://github.com/organizations/acme/settings/apps/nightjar-ann'
		);
		expect(PAGE_HEADERS['Content-Security-Policy']).toContain('img-src data:');
	});

	it('makes the config folder and config.json when there are none, and asks for assignee', async () => {
		const flowing = flow();
		const { state } = formOf((await flowing.answer('/')).body);
		expect((await callback(flowing, state)).status).toBe(200);
		expect(readConfig()).toEqual({ app: { id: 123456, keyFile: keyPath() } });
		expect(out.join('\n')).toContain(`add "assignee", your GitHub login, to ${configPath()}`);
	});

	it('writes nothing for a state no page gave, and says why', async () => {
		const flowing = flow();
		await flowing.answer('/');
		const page = await callback(flowing, 'forged');
		expect(page.status).toBe(400);
		expect(traded).toEqual([]);
		expect(existsSync(folder())).toBe(false);
		expect(out.join('\n')).toContain(
			'made no App: this link carries no state this page gave, so it may not come from GitHub'
		);
	});

	it('writes nothing for a state used already, and says a code is good once', async () => {
		answer = { status: 422, body: { message: 'Validation Failed' } };
		const flowing = flow();
		const { state } = formOf((await flowing.answer('/')).body);
		expect((await callback(flowing, state)).status).toBe(502);
		answer = {
			status: 201,
			body: { id: 1, slug: 'x', name: 'x', owner: { login: 'ann' }, pem: PEM }
		};
		const again = await callback(flowing, state);
		expect(again.status).toBe(409);
		expect(traded).toEqual(['c0de']);
		expect(existsSync(folder())).toBe(false);
		expect(out.join('\n')).toContain(
			'this link from GitHub was used already, and a code is good once'
		);
	});

	it('writes nothing again for the state of the App it made', async () => {
		const flowing = flow();
		const { state } = formOf((await flowing.answer('/')).body);
		await callback(flowing, state);
		const before = readFileSync(configPath(), 'utf8');
		expect((await callback(flowing, state, 'other')).status).toBe(409);
		expect(traded).toEqual(['c0de']);
		expect(readFileSync(configPath(), 'utf8')).toBe(before);
	});

	it("writes nothing when GitHub refuses the trade, and says GitHub's words", async () => {
		writeConfig({ assignee: 'ann' });
		answer = { status: 404, body: { message: 'Not Found' } };
		const flowing = flow();
		const { state } = formOf((await flowing.answer('/')).body);
		const page = await callback(flowing, state);
		expect(page.status).toBe(502);
		expect(readConfig()).toEqual({ assignee: 'ann' });
		expect(existsSync(keyPath())).toBe(false);
		const said = "made no App: GitHub refused to give the new App's key: HTTP 404: Not Found.";
		expect(out.join('\n')).toContain(said);
		expect(unescaped(page.body)).toContain(
			"GitHub refused to give the new App's key: HTTP 404: Not Found"
		);
	});

	it('writes no key when config.json is no JSON object by the time GitHub calls back', async () => {
		const flowing = flow();
		const { state } = formOf((await flowing.answer('/')).body);
		mkdirSync(folder(), { recursive: true });
		writeFileSync(configPath(), '[]');
		expect((await callback(flowing, state)).status).toBe(500);
		expect(existsSync(keyPath())).toBe(false);
		expect(out.join('\n')).toContain(
			`could not save the App nightjar-ann: ${configPath()} is not a JSON object`
		);
	});
});

describe('saveApp', () => {
	it('replaces the app config.json names, keeping its other keys', () => {
		writeConfig({ assignee: 'ann', app: { id: 1, keyFile: '/old/app.pem' } });
		saveApp(env, {
			id: 123456,
			slug: 'nightjar-ann',
			name: 'nightjar-ann',
			owner: 'ann',
			pem: PEM
		});
		expect(readConfig()).toEqual({ assignee: 'ann', app: { id: 123456, keyFile: keyPath() } });
		expect(readdirSync(folder()).sort()).toEqual(['app-123456.pem', 'config.json']);
	});

	it('writes config.json as a save from the page does: a link stays a link, and the file it names keeps its mode', () => {
		mkdirSync(folder(), { recursive: true });
		const real = join(dir, 'dotfiles.json');
		writeFileSync(real, JSON.stringify({ assignee: 'ann' }), { mode: 0o600 });
		symlinkSync(real, configPath());
		saveApp(env, {
			id: 123456,
			slug: 'nightjar-ann',
			name: 'nightjar-ann',
			owner: 'ann',
			pem: PEM
		});
		expect(lstatSync(configPath()).isSymbolicLink()).toBe(true);
		expect(JSON.parse(readFileSync(real, 'utf8'))).toEqual({
			assignee: 'ann',
			app: { id: 123456, keyFile: keyPath() }
		});
		expect(statSync(real).mode & 0o777).toBe(0o600);
	});

	it('makes a key file that was there readable only by the person', () => {
		mkdirSync(folder(), { recursive: true });
		writeFileSync(keyPath(), 'old', { mode: 0o644 });
		saveApp(env, {
			id: 123456,
			slug: 'nightjar-ann',
			name: 'nightjar-ann',
			owner: 'ann',
			pem: PEM
		});
		expect(statSync(keyPath()).mode & 0o777).toBe(0o600);
		expect(readFileSync(keyPath(), 'utf8')).toBe(PEM);
	});
});

describe('nightjar app, the command', () => {
	const linux = { platform: 'linux', kernel: '' } as const;
	let repo: string;
	const FACTORY = '{ "tracker": { "type": "github" } }\n';
	beforeEach(() => {
		repo = join(dir, 'repo');
		mkdirSync(repo);
		writeFileSync(join(repo, 'factory.json'), FACTORY);
	});
	const app = (argv: string[], stop?: AbortSignal) =>
		runNightjar(['app', ...argv], {
			os: linux,
			env,
			cwd: repo,
			request,
			...(stop === undefined ? {} : { stop })
		});

	it('refuses an app config.json names, unless asked to replace it, and leaves factory.json alone', async () => {
		writeConfig({ app: { id: 7, keyFile: '/keys/app.pem' } });
		expect(await app([])).toBe(2);
		expect(err.join('\n')).toContain(
			`${configPath()} names the Nightjar App 7 already; run \`nightjar app --replace\` to make a new one in its place.`
		);
		expect(readConfig()).toEqual({ app: { id: 7, keyFile: '/keys/app.pem' } });
		expect(readFileSync(join(repo, 'factory.json'), 'utf8')).toBe(FACTORY);
	});

	it('refuses a config.json it cannot read before anything is made', async () => {
		mkdirSync(folder(), { recursive: true });
		writeFileSync(configPath(), '{ not json');
		expect(await app([])).toBe(2);
		expect(err.join('\n')).toContain(`${configPath()} is not JSON`);
	});

	it.each([
		[['--org'], '--org needs a value'],
		[['--org', 'not an org'], '--org needs an organization'],
		[['--port', 'many'], '--port needs a number'],
		[['--bogus'], 'unknown argument --bogus']
	])('refuses %j with its usage', async (argv, said) => {
		expect(await app(argv)).toBe(2);
		expect(err.join('\n')).toContain(said);
		expect(err.join('\n')).toContain('usage: nightjar app');
	});

	// opens a port on 127.0.0.1, which a sandboxed Session cannot
	it('serves the page on 127.0.0.1, takes GitHub back to it, replaces the App and ends', async () => {
		writeConfig({ assignee: 'ann', app: { id: 7, keyFile: '/keys/app.pem' } });
		const ran = app(['--replace', '--port', '0']);
		let origin = '';
		await vi.waitFor(() => {
			origin = /open (http:\/\/127\.0\.0\.1:\d+) in your browser/.exec(out.join('\n'))?.[1] ?? '';
			expect(origin).not.toBe('');
		});
		const page = await fetch(`${origin}/`);
		expect(page.headers.get('content-security-policy')).toContain('form-action https://github.com');
		const { state, manifest } = formOf(await page.text());
		expect(manifest).toMatchObject({ redirect_url: `${origin}/callback` });
		const back = await fetch(`${origin}/callback?code=c0de&state=${state}`);
		expect(back.status).toBe(200);
		expect(await ran).toBe(0);
		expect(readConfig()).toEqual({ assignee: 'ann', app: { id: 123456, keyFile: keyPath() } });
		expect(readFileSync(join(repo, 'factory.json'), 'utf8')).toBe(FACTORY);
		expect(out).toContain(
			'nightjar: next: install the App on the repos Nightjar builds in: https://github.com/apps/nightjar-ann/installations/new'
		);
	});

	it('ends with 1 and writes nothing when stopped before GitHub calls back', async () => {
		const stop = new AbortController();
		stop.abort();
		const code = await app(['--port', '0'], stop.signal);
		expect(err).toEqual([]);
		expect(code).toBe(1);
		expect(out).toContain('nightjar: stopped; no App was made');
		expect(existsSync(folder())).toBe(false);
	});
});
