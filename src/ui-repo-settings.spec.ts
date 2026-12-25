// Repo settings on the Settings page (/settings): a field for each simple key of factory.json and the rest read-only, no field through the `--allow-host` name or while a settings pull request is open, what `POST /settings/repo` answers, and the form in the browser.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingHttpHeaders } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	HTMLButtonElement,
	HTMLElement,
	HTMLInputElement,
	HTMLTextAreaElement,
	Window
} from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeCodeHost } from './fakes/code-host.js';
import { ownLogin } from './fakes/login.js';
import { REPO_KEYS, type RepoChange, type RepoSave } from './repo-settings.js';
import { settingsPage, startUi, type Ui } from './ui.js';
import { REPO_SETTINGS_PATH, repoSettingsAnswer, type RepoState } from './ui-repo-settings.js';
import { SETTINGS_PATH, SETTINGS_SCRIPT } from './ui-settings.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();

// placeholder repo names only, as scripts/leak-check.ts asks
const FACTORY = {
	tracker: { type: 'github', repo: 'o/app' },
	codeHost: { type: 'github', repo: 'o/app' },
	check: 'npm test',
	allowedCommands: ['npm test', 'npm run lint'],
	limits: { ticketUsd: 10 },
	review: { enabled: false, effort: 'high' },
	workflows: { design: { prompt: 'Follow the design system.' } }
};
const PULL = { id: 7, url: 'https://example.com/o/app/pull/7' };

let home: string;
let root: string;
const windows: Window[] = [];
beforeEach(() => {
	home = mkdtempSync(join(tmpdir(), 'nightjar-ui-repo-settings-home-'));
	root = mkdtempSync(join(tmpdir(), 'nightjar-ui-repo-settings-'));
	writeFactory(FACTORY);
});
afterEach(async () => {
	await Promise.all(windows.splice(0).map((w) => w.happyDOM.close()));
	rmSync(home, { recursive: true, force: true });
	rmSync(root, { recursive: true, force: true });
});

const writeFactory = (file: object) =>
	writeFileSync(join(root, 'factory.json'), JSON.stringify(file));
const env = () => ({ HOME: home, XDG_CONFIG_HOME: home });

const documentOf = (markup: string) => {
	const window = new Window();
	windows.push(window);
	window.document.write(markup);
	return window.document;
};
type Doc = ReturnType<typeof documentOf>;

const markup = (repo: Partial<RepoState> = {}) =>
	settingsPage(root, env(), undefined, undefined, { saves: true, ...repo });
const page = (repo?: Partial<RepoState>) => documentOf(markup(repo));
const PART = 'section[aria-labelledby="repo-settings"]';
const partOf = (doc: Doc) => doc.querySelector(PART);
const rowOf = (doc: Doc, key: string) => partOf(doc)?.querySelector(`.set-row[data-key="${key}"]`);
const fieldOf = (doc: Doc, key: string) => {
	const field = rowOf(doc, key)?.querySelector('input, textarea');
	return field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field : null;
};
const fieldsOf = (doc: Doc) =>
	[...(partOf(doc)?.querySelectorAll('input, textarea') ?? [])].map((f) => f.getAttribute('name'));

describe('Repo settings as a form', () => {
	it('has a field for each simple key, each with its name, description and default', () => {
		const doc = page();
		expect(fieldsOf(doc).sort()).toEqual([...REPO_KEYS].sort());
		for (const key of REPO_KEYS) {
			const field = fieldOf(doc, key);
			const label = rowOf(doc, key)?.querySelector('label');
			expect(label?.textContent, key).toMatch(/\S/);
			expect(label?.getAttribute('for'), key).toBe(field?.id);
			expect(rowOf(doc, key)?.querySelector('.set-about')?.textContent, key).toMatch(/\S/);
			for (const id of (field?.getAttribute('aria-describedby') ?? '').split(' '))
				expect(doc.getElementById(id), `${key} ${id}`).not.toBeNull();
		}
		expect(fieldOf(doc, 'check')?.value).toBe('npm test');
		expect(fieldOf(doc, 'check')?.getAttribute('aria-required')).toBe('true');
		expect(fieldOf(doc, 'allowedCommands')?.value).toBe('npm test\nnpm run lint');
		expect(fieldOf(doc, 'limits.ticketUsd')?.value).toBe('10');
		expect(fieldOf(doc, 'limits.fixRounds')?.value).toBe('');
		expect(fieldOf(doc, 'limits.fixRounds')?.getAttribute('placeholder')).toMatch(/^\d+$/);
		const on = (key: string) => {
			const field = fieldOf(doc, key);
			expect(field?.getAttribute('role'), key).toBe('switch');
			return field instanceof HTMLInputElement && field.checked;
		};
		expect(on('review.enabled')).toBe(false);
		expect(on('publish')).toBe(false);
	});

	it('leaves every other key read-only, the rest of a switch’s object included', () => {
		const doc = page();
		const readOnly = [...(partOf(doc)?.querySelectorAll('.set-row') ?? [])]
			.filter((row) => row.querySelector('input, textarea') === null)
			.map((row) => row.getAttribute('data-key'));
		expect(readOnly).toEqual(['tracker', 'codeHost', 'review', 'workflows']);
		const rest = [...(partOf(doc)?.querySelectorAll('.set-row[data-key="review"]') ?? [])];
		expect(rest).toHaveLength(1);
		expect(rest[0]?.textContent).toContain('"effort": "high"');
		expect(rest[0]?.textContent).not.toContain('"enabled"');
	});

	it('gives no field to a value a field would not give back as it is', () => {
		writeFactory({ ...FACTORY, setup: 'npm ci\nnpm run build' });
		const doc = page();
		expect(fieldOf(doc, 'setup')).toBeNull();
		expect(rowOf(doc, 'setup')?.textContent).toContain('npm run build');
		expect(fieldOf(doc, 'check')).not.toBeNull();
	});

	it('shows no field through the --allow-host name, and says why', () => {
		const doc = page({ away: true });
		expect(fieldsOf(doc)).toEqual([]);
		expect(partOf(doc)?.querySelector('[data-set-save]')).toBeNull();
		expect(partOf(doc)?.textContent).toContain('read-only');
		expect(rowOf(doc, 'check')?.textContent).toContain('npm test');
	});

	it('links to the open settings pull request and offers no Save', () => {
		const doc = page({ open: PULL });
		const link = partOf(doc)?.querySelector('[data-set-pull]');
		expect(link?.getAttribute('href')).toBe(PULL.url);
		expect(link?.textContent).toContain('Pull request #7');
		expect(fieldsOf(doc)).toEqual([]);
		expect(partOf(doc)?.querySelector('[data-set-save]')).toBeNull();
		// Your settings keep theirs
		expect(doc.querySelectorAll('[data-set-save]')).toHaveLength(1);
	});

	it('shows no field on a page that opens no pull request', () => {
		expect(fieldsOf(page({ saves: false }))).toEqual([]);
	});
});

const PORT = 4545;
const NAME = 'box.tail1.ts.net';
const HERE = { host: `127.0.0.1:${String(PORT)}`, origin: `http://127.0.0.1:${String(PORT)}` };
const CHANGE = { changes: { check: { was: 'npm test', value: 'npm run check' } } };

// one post, the save behind it answering `saved` or failing with it, and what reached that save
async function post(
	body: unknown,
	saved: RepoSave | Error = { kind: 'opened', pull: PULL },
	headers: IncomingHttpHeaders = {}
) {
	const asked: (readonly RepoChange[])[] = [];
	const save = (changes: readonly RepoChange[]) => {
		asked.push(changes);
		return saved instanceof Error ? Promise.reject(saved) : Promise.resolve(saved);
	};
	const answer = await repoSettingsAnswer({
		root,
		headers: { 'sec-fetch-site': 'same-origin', ...HERE, ...headers },
		port: PORT,
		allowHost: NAME,
		raw: JSON.stringify(body),
		pulls: { save }
	});
	return { ...answer, asked };
}

describe('POST /settings/repo', () => {
	it('saves the changes, and answers with the link to the new pull request', async () => {
		const { status, body, asked } = await post(CHANGE);
		expect(status).toBe(200);
		expect(asked).toEqual([[{ key: 'check', was: 'npm test', value: 'npm run check' }]]);
		expect(body.url).toBe(PULL.url);
		const doc = documentOf(`<div>${body.part ?? ''}</div>`);
		expect(doc.querySelector('[data-set-pull]')?.getAttribute('href')).toBe(PULL.url);
		expect(doc.querySelector('form')).toBeNull();
	});

	it('refuses a post from another site and one through the --allow-host name with 403, saving nothing', async () => {
		for (const headers of [
			{ 'sec-fetch-site': 'cross-site' },
			{ origin: 'https://evil.example' },
			{ host: NAME, origin: 'https://evil.example' },
			{ host: NAME, origin: `https://${NAME}` },
			// a proxy that puts this machine's own address in Host
			{ origin: `https://${NAME}` },
			{ 'x-forwarded-for': '100.64.0.7' }
		]) {
			const { status, asked } = await post(CHANGE, undefined, headers);
			expect(status, JSON.stringify(headers)).toBe(403);
			expect(asked).toEqual([]);
		}
	});

	it('refuses a body that is no save, and a key with no field', async () => {
		for (const body of ['no', {}, { changes: {} }, { changes: { check: 'npm run check' } }])
			expect((await post(body)).status, JSON.stringify(body)).toBe(400);
		for (const key of ['tracker', 'workflows', 'review', 'branchPrefix', 'constructor']) {
			const got = await post({ changes: { [key]: { was: null, value: 'x' } } });
			expect(got.status, key).toBe(403);
			expect(got.asked).toEqual([]);
		}
		const over = { root, headers: HERE, port: PORT, raw: null };
		expect((await repoSettingsAnswer({ ...over, pulls: { save: vi.fn() } })).status).toBe(400);
		expect((await repoSettingsAnswer({ ...over, pulls: null })).status).toBe(404);
	});

	it('says to pull first when a key moved on the base branch', async () => {
		const { status, body } = await post(CHANGE, { kind: 'moved', base: 'main', keys: ['check'] });
		expect(status).toBe(409);
		expect(body.why).toContain('main has another value than this page for Check');
		expect(body.why).toContain('Pull main into this checkout first');
	});

	it('answers 409 while a settings pull request is open or being opened, and for a broken base', async () => {
		const open = await post(CHANGE, { kind: 'alreadyOpen', pull: PULL });
		expect(open.status).toBe(409);
		expect(open.body.why).toContain(PULL.url);
		expect((await post(CHANGE, { kind: 'busy' })).status).toBe(409);
		const broken = await post(CHANGE, { kind: 'broken', base: 'main', why: 'no such key' });
		expect(broken.status).toBe(409);
		expect(broken.body.why).toContain('no such key');
	});

	it('gives the schema’s words by key, and what it says of no key in the reason', async () => {
		const { status, body } = await post(CHANGE, {
			kind: 'refused',
			faults: { check: 'a command to run' },
			others: ['two keys clash']
		});
		expect(status).toBe(422);
		expect(body.faults).toEqual({ check: 'A command to run.' });
		expect(body.why).toBe('give Check another value; two keys clash');
	});

	it('gives a fault of git or the Code host in its own words', async () => {
		const { status, body } = await post(CHANGE, new Error('git push failed: protected branch'));
		expect(status).toBe(502);
		expect(body.why).toBe('git push failed: protected branch');
	});
});

// src/browser/settings.ts over the page's own markup, its posts answered by the server's own answer
describe('the Repo settings form in the browser', () => {
	function open(saved: RepoSave | Error = { kind: 'opened', pull: PULL }) {
		const window = new Window({
			url: `http://127.0.0.1:${String(PORT)}${SETTINGS_PATH}`,
			settings: { enableJavaScriptEvaluation: true }
		});
		windows.push(window);
		const doc = window.document;
		doc.body.innerHTML = page().querySelector('main')?.innerHTML ?? '';
		const sent: { url: string; body: unknown }[] = [];
		const fetch = async (url: string, init: { body: string }) => {
			const body: unknown = JSON.parse(init.body);
			sent.push({ url, body });
			const got = await post(body, saved);
			return {
				ok: got.status < 400,
				status: got.status,
				json: () => Promise.resolve(JSON.parse(JSON.stringify(got.body)))
			};
		};
		Object.assign(window, { fetch });
		window.eval(SETTINGS_SCRIPT.source);
		const find = (selector: string): HTMLElement => {
			const found = doc.querySelector(`${PART} ${selector}`);
			if (found instanceof HTMLElement) return found;
			throw new Error(`no ${selector}`);
		};
		const change = (key: string, kind: string) =>
			field(key).dispatchEvent(new window.Event(kind, { bubbles: true }));
		const field = (key: string) => {
			const found = fieldOf(doc, key);
			if (found === null) throw new Error(`no field ${key}`);
			return found;
		};
		return {
			window,
			doc,
			sent,
			find,
			field,
			type: (key: string, value: string) => {
				field(key).value = value;
				change(key, 'input');
			},
			flip: (key: string) => {
				const at = field(key);
				if (at instanceof HTMLInputElement) at.checked = !at.checked;
				change(key, 'change');
			},
			changes: () =>
				[...doc.querySelectorAll(`${PART} [data-set-changes] li`)].map((li) => li.textContent),
			save: () => find('[data-set-save]').click(),
			said: () => find('[data-set-said]').textContent
		};
	}

	it('lists each change before Save is pressed, apart from Your settings, and posts nothing till then', () => {
		const p = open();
		expect(p.changes()).toEqual([]);
		p.type('check', 'npm run check');
		p.type('allowedCommands', 'npm test\n\n  npm run check  \n');
		p.type('limits.ticketUsd', '15');
		p.flip('review.enabled');
		p.flip('publish');
		expect(p.changes()).toEqual([
			'Check npm test → npm run check',
			'Allowed commands added npm run check; removed npm run lint',
			'Most a Ticket may cost $10 → $15',
			'Review off → on',
			'Publish off → on'
		]);
		const yours = p.doc.querySelector('form[data-set-form="person"]');
		expect(yours?.querySelectorAll('[data-set-changes] li')).toHaveLength(0);
		expect(yours?.querySelector('[data-set-save]')?.getAttribute('aria-disabled')).toBe('true');
		p.type('check', 'npm test');
		p.flip('publish');
		expect(p.changes()).toHaveLength(3);
		expect(p.sent).toEqual([]);
	});

	it('posts each value beside the one the page showed, then links to the pull request in place of the form', async () => {
		const p = open();
		p.type('check', 'npm run check');
		p.type('limits.ticketUsd', '');
		p.flip('review.enabled');
		p.flip('verifier.enabled');
		p.save();
		await vi.waitFor(() => expect(p.find('[data-set-pull]').textContent).toContain('#7'));
		expect(p.sent).toEqual([
			{
				url: `http://127.0.0.1:${String(PORT)}${REPO_SETTINGS_PATH}`,
				body: {
					changes: {
						check: { was: 'npm test', value: 'npm run check' },
						'limits.ticketUsd': { was: 10, value: null },
						'verifier.enabled': { was: null, value: true },
						'review.enabled': { was: false, value: true }
					}
				}
			}
		]);
		expect(p.doc.activeElement).toBe(p.find('[data-set-pull]'));
		expect(p.doc.querySelector('form[data-set-form="repo"]')).toBeNull();
		// what is saved is no change the browser asks about
		const leave = new p.window.Event('beforeunload', { cancelable: true });
		p.window.dispatchEvent(leave);
		expect(leave.defaultPrevented).toBe(false);
	});

	it('says the schema’s words beside the field it refused, and keeps what was typed', async () => {
		const p = open({
			kind: 'refused',
			faults: { 'limits.ticketUsd': 'a dollar amount above 0' },
			others: []
		});
		p.type('limits.ticketUsd', '-1');
		p.save();
		await vi.waitFor(() =>
			expect(p.said()).toBe('No pull request was opened: give Most a Ticket may cost another value')
		);
		const field = p.field('limits.ticketUsd');
		const wrong = p.find(`#${field.id}-wrong`);
		expect(wrong.hidden).toBe(false);
		expect(wrong.textContent).toBe('A dollar amount above 0.');
		expect(field.getAttribute('aria-invalid')).toBe('true');
		expect(field.getAttribute('aria-describedby')?.split(' ')).toContain(`${field.id}-wrong`);
		expect(field.value).toBe('-1');
		expect(p.doc.activeElement).toBe(field);
	});

	it('shows a Code host’s fault in its own words, and offers a reload when the base moved', async () => {
		const p = open(new Error('git push failed: protected branch'));
		p.type('check', 'npm run check');
		p.save();
		await vi.waitFor(() =>
			expect(p.said()).toBe('No pull request was opened: git push failed: protected branch')
		);
		const reload = (at: typeof p) => {
			const button = at.find('[data-set-reload]');
			return button instanceof HTMLButtonElement && !button.hidden;
		};
		expect(reload(p)).toBe(false);
		const moved = open({ kind: 'moved', base: 'main', keys: ['check'] });
		moved.type('check', 'npm run check');
		moved.save();
		await vi.waitFor(() => expect(moved.said()).toContain('Pull main into this checkout first'));
		expect(reload(moved)).toBe(true);
	});
});

describe('GET /settings and POST /settings/repo on the server', () => {
	let ui: Ui | null = null;
	afterEach(async () => {
		await ui?.close();
		ui = null;
	});

	it('draws the form, then the link once a settings pull request is open, and guards the post', async () => {
		const codeHost = new FakeCodeHost();
		ui = await startUi({
			root,
			port: 0,
			env: { ...process.env, ...env() },
			repoSettings: () => Promise.resolve(codeHost)
		});
		const at = `http://127.0.0.1:${String(ui.port)}`;
		const get = async () => documentOf(await (await fetch(`${at}${SETTINGS_PATH}`)).text());
		expect(fieldsOf(await get())).toContain('check');
		const send = (headers: Record<string, string>) =>
			fetch(`${at}${REPO_SETTINGS_PATH}`, { method: 'POST', headers, body: '{}' });
		expect((await send({ origin: 'https://evil.example' })).status).toBe(403);
		expect((await send({})).status).toBe(400);
		await codeHost.push('/dev/settings', 'nightjar-settings/20261030-080000-abcd');
		await codeHost.createDraft({
			title: 'Change Repo settings: check',
			head: 'nightjar-settings/20261030-080000-abcd',
			base: 'main',
			body: ''
		});
		const doc = await get();
		expect(partOf(doc)?.querySelector('[data-set-pull]')).not.toBeNull();
		expect(fieldsOf(doc)).toEqual([]);
	});
});
