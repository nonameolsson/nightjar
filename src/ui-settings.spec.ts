// The Settings page of `nightjar ui` (/settings): Your settings, a field for every key of the person's config.json, marked as the default or set by them; a save of them and its Undo, in the browser and on the server; Repo settings, the keys factory.json sets with the schema's descriptions; each part's own fault; and the sidebar's Settings entry.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingHttpHeaders } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HTMLElement, HTMLInputElement, HTMLTextAreaElement, Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { configJsonSchema } from './config.js';
import { ownLogin } from './fakes/login.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { loadPersonConfig, PERSON_KEYS, personConfigMark } from './person-config.js';
import { readHandbook, sectionOf } from './handbook/handbook.js';
import { REPO_KEYS } from './repo-settings.js';
import { StatusFile, statusPath } from './status.js';
import { settingsPage, startUi, workflowsPage, type Ui } from './ui.js';
import {
	PERSON_SETTINGS_PATH,
	SETTINGS_PATH,
	SETTINGS_SCRIPT,
	settingPath,
	settingsAnswer
} from './ui-settings.js';
import { settingText } from './ui-settings-parts.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();

const KEYS = [
	'app',
	'dailyUsd',
	'pollSeconds',
	'parallel',
	'parallelChecks',
	'stuckMinutes',
	'costlyShare',
	'assignee',
	'profile',
	'profiles',
	'usageReserve',
	'useOverage',
	'pauseMinutes',
	'backoffSeconds'
];

// the order the page draws them in, group by group
const DRAWN = [
	'dailyUsd',
	'usageReserve',
	'useOverage',
	'parallel',
	'parallelChecks',
	'pollSeconds',
	'pauseMinutes',
	'backoffSeconds',
	'stuckMinutes',
	'costlyShare',
	'assignee',
	'profile',
	'profiles',
	'app'
];

// placeholder repo names only, as scripts/leak-check.ts asks
const FACTORY = {
	$schema: 'https://unpkg.com/@nonameolsson/nightjar/schema/factory.schema.json',
	tracker: { type: 'github', repo: 'o/app' },
	codeHost: { type: 'github', repo: 'o/app' },
	check: 'npm test',
	allowedCommands: ['npm test'],
	workflows: { design: { prompt: 'Follow the design system.' } }
};

let home: string;
let root: string;
const windows: Window[] = [];
beforeEach(() => {
	home = mkdtempSync(join(tmpdir(), 'nightjar-ui-settings-home-'));
	root = mkdtempSync(join(tmpdir(), 'nightjar-ui-settings-repo-'));
	writeFactory(JSON.stringify(FACTORY));
});
afterEach(async () => {
	await Promise.all(windows.splice(0).map((w) => w.happyDOM.close()));
	rmSync(home, { recursive: true, force: true });
	rmSync(root, { recursive: true, force: true });
});

const writeFactory = (text: string) => writeFileSync(join(root, 'factory.json'), text);
const myFile = () => join(home, 'nightjar', 'config.json');
const writeMine = (text: string) => {
	mkdirSync(join(home, 'nightjar'), { recursive: true });
	writeFileSync(myFile(), text);
};
const mine = (): unknown => JSON.parse(readFileSync(myFile(), 'utf8'));
const env = (more: Record<string, string> = {}) => ({
	HOME: home,
	XDG_CONFIG_HOME: home,
	...more
});

const documentOf = (markup: string) => {
	const window = new Window();
	windows.push(window);
	window.document.write(markup);
	return window.document;
};
type Doc = ReturnType<typeof documentOf>;

const page = (more: Record<string, string> = {}) => documentOf(settingsPage(root, env(more)));

const part = (doc: Doc, id: 'your-settings' | 'repo-settings') =>
	doc.querySelector(`section[aria-labelledby="${id}-tab"]`);
const keysOf = (doc: Doc, id: 'your-settings' | 'repo-settings') =>
	[...(part(doc, id)?.querySelectorAll('.set-row') ?? [])].map((r) => r.getAttribute('data-key'));
const rowOf = (doc: Doc, key: string) => doc.querySelector(`.set-row[data-key="${key}"]`);
const originOf = (doc: Doc, key: string) =>
	rowOf(doc, key)?.querySelector('.set-origin')?.textContent;
const valueOf = (doc: Doc, key: string) =>
	rowOf(doc, key)?.querySelector('.set-value')?.textContent ?? '';
const fieldOf = (doc: Doc, key: string) => rowOf(doc, key)?.querySelector('input') ?? null;
// the box of a key that takes a list, one item on each line
const boxOf = (doc: Doc, key: string) => rowOf(doc, key)?.querySelector('textarea') ?? null;

const PORT = 4545;
const NAME = 'box.tail1.ts.net';
// a press on this machine, and one through the --allow-host name
const HERE = { host: `127.0.0.1:${String(PORT)}`, origin: `http://127.0.0.1:${String(PORT)}` };
const AWAY = { host: NAME, origin: `https://${NAME}` };
const held = () => personConfigMark(env());
const post = (body: unknown, headers: IncomingHttpHeaders = HERE) =>
	settingsAnswer({
		env: env(),
		headers: { 'sec-fetch-site': 'same-origin', ...headers },
		port: PORT,
		allowHost: NAME,
		raw: JSON.stringify(body)
	});

describe('Your settings', () => {
	it('lists every key of the schema, each with a description, marked as the default or set by the person', () => {
		writeMine(JSON.stringify({ dailyUsd: 25, useOverage: false }));
		const doc = page();
		expect(PERSON_KEYS.map((k) => k.key)).toEqual(KEYS);
		expect(keysOf(doc, 'your-settings')).toEqual(DRAWN);
		for (const key of KEYS) {
			expect(rowOf(doc, key)?.querySelector('.set-about')?.textContent, key).toMatch(/\S/);
			expect(originOf(doc, key), key).toMatch(
				key === 'dailyUsd' || key === 'useOverage' ? /^set by you$/ : /^default:?$/
			);
		}
		expect(fieldOf(doc, 'dailyUsd')?.value).toBe('25');
		expect(valueOf(doc, 'dailyUsd')).toContain('default: $60');
		expect(rowOf(doc, 'dailyUsd')?.querySelector('.set-about')?.textContent).toContain('per repo');
	});

	it('gives each key a field as its type asks, with its name, unit and default, and app none', () => {
		writeMine(JSON.stringify({ assignee: 'ann' }));
		const doc = page();
		const kinds = Object.fromEntries(
			KEYS.map((key) => {
				const field = fieldOf(doc, key) ?? boxOf(doc, key);
				return [
					key,
					field?.getAttribute('role') ?? field?.getAttribute('inputmode') ?? field?.type
				];
			})
		);
		expect(kinds).toEqual({
			app: undefined,
			dailyUsd: 'decimal',
			pollSeconds: 'decimal',
			parallel: 'decimal',
			parallelChecks: 'decimal',
			stuckMinutes: 'decimal',
			costlyShare: 'decimal',
			assignee: 'text',
			profile: 'text',
			profiles: 'textarea',
			usageReserve: 'decimal',
			useOverage: 'switch',
			pauseMinutes: 'decimal',
			backoffSeconds: 'decimal'
		});
		for (const key of KEYS.filter((k) => k !== 'app')) {
			const field = fieldOf(doc, key) ?? boxOf(doc, key);
			const label = rowOf(doc, key)?.querySelector('label');
			expect(label?.textContent, key).toMatch(/\S/);
			expect(label?.getAttribute('for'), key).toBe(field?.id);
			for (const id of (field?.getAttribute('aria-describedby') ?? '').split(' '))
				expect(doc.getElementById(id), `${key} ${id}`).not.toBeNull();
		}
		expect(fieldOf(doc, 'assignee')?.value).toBe('ann');
		// a key the file does not set has an empty field with its default in it, said once
		expect(fieldOf(doc, 'stuckMinutes')?.value).toBe('');
		expect(fieldOf(doc, 'stuckMinutes')?.placeholder).toBe('10');
		expect(valueOf(doc, 'stuckMinutes')).toMatch(/minutes\s+default\s*$/);
		// a default in words has no number to stand in the field, so it is said beside it
		expect(valueOf(doc, 'usageReserve')).toMatch(/default:\s+none kept/);
	});

	it('shows the Login pool beside the Claude login, one login on each line in its order', () => {
		writeMine(JSON.stringify({ profiles: ['work', 'default'] }));
		const doc = page();
		expect(boxOf(doc, 'profiles')?.value).toBe('work\ndefault');
		expect(originOf(doc, 'profiles')).toBe('set by you');
		expect(rowOf(doc, 'profile')?.nextElementSibling.getAttribute('data-key')).toBe('profiles');
	});

	it('draws them in four groups, by what a person comes to change', () => {
		const groups = [...(part(page(), 'your-settings')?.querySelectorAll('.set-group') ?? [])];
		expect(groups.map((g) => g.querySelector('h3')?.textContent)).toEqual([
			'Limits',
			'Pace',
			'Fleet',
			'Who Nightjar acts as'
		]);
	});

	it('says a value with its unit', () => {
		expect(settingText(60, '$')).toBe('$60');
		expect(settingText(20, '%')).toBe('20%');
		expect(settingText(1, 'minutes')).toBe('1 minute');
		expect(settingText(0.8, 'of its cap')).toBe('0.8 of its cap');
		expect(settingText(true, '')).toBe('on');
		expect(settingText('ann', '')).toBe('ann');
	});

	it('shows the defaults, with no fault, where there is no config.json', () => {
		const doc = page();
		expect(doc.querySelector('[role="alert"]')).toBeNull();
		expect(keysOf(doc, 'your-settings')).toEqual(DRAWN);
		for (const k of KEYS) expect(originOf(doc, k), k).toMatch(/^default:?$/);
		expect(fieldOf(doc, 'dailyUsd')?.placeholder).toBe('60');
		expect(fieldOf(doc, 'pauseMinutes')?.placeholder).toBe('30');
		expect(fieldOf(doc, 'backoffSeconds')?.placeholder).toBe('60');
		expect(valueOf(doc, 'useOverage')).toContain('off');
		expect(fieldOf(doc, 'useOverage')?.checked).toBe(false);
	});

	it('shows the App’s ID and key file path, never the key, and names nightjar app', () => {
		const keyFile = join(home, 'app.pem');
		writeFileSync(keyFile, 'PRIVATE-KEY-CONTENT');
		writeMine(JSON.stringify({ app: { id: 123456, keyFile } }));
		const markup = settingsPage(root, env());
		const doc = documentOf(markup);
		expect(valueOf(doc, 'app')).toContain('123456');
		expect(valueOf(doc, 'app')).toContain(keyFile);
		expect(rowOf(doc, 'app')?.textContent).toContain('nightjar app');
		expect(markup).not.toContain('PRIVATE-KEY-CONTENT');
		expect(rowOf(doc, 'app')?.querySelector('.set-note')).toBeNull();
	});

	it('says NIGHTJAR_APP_ID and NIGHTJAR_APP_KEY_FILE win when they are set, without reading the key', () => {
		const keyFile = join(home, 'server.pem');
		writeFileSync(keyFile, 'PRIVATE-KEY-CONTENT');
		writeMine(JSON.stringify({ app: { id: 1, keyFile: '/home/ann/app.pem' } }));
		const markup = settingsPage(
			root,
			env({ NIGHTJAR_APP_ID: '987', NIGHTJAR_APP_KEY_FILE: keyFile })
		);
		const note = documentOf(markup).querySelector('.set-row[data-key="app"] .set-note');
		expect(note?.textContent).toContain(
			'NIGHTJAR_APP_ID and NIGHTJAR_APP_KEY_FILE are set, and win'
		);
		expect(note?.textContent).toContain('987');
		expect(note?.textContent).toContain(keyFile);
		expect(markup).not.toContain('PRIVATE-KEY-CONTENT');
	});

	it('says which of the two variables is missing when only one is set', () => {
		const note = page({ NIGHTJAR_APP_ID: '987' }).querySelector('.set-note');
		expect(note?.textContent).toContain('NIGHTJAR_APP_KEY_FILE is not');
	});
});

describe('a save of Your settings', () => {
	const app = { id: 123456, keyFile: '/home/ann/app.pem' };

	it('writes a changed value loadPersonConfig reads back, takes a cleared key out, and leaves the rest and app as they are', () => {
		writeMine(JSON.stringify({ app, dailyUsd: 60, parallel: 2, assignee: 'ann' }));
		const { status, body } = post({ held: held(), changes: { dailyUsd: 80, parallel: null } });
		expect(status).toBe(200);
		expect(mine()).toEqual({ app, dailyUsd: 80, assignee: 'ann' });
		expect(loadPersonConfig(env())).toMatchObject({ dailyUsd: 80, parallel: 1, app });
		// the rows come back as the file now holds them
		const doc = documentOf(`<div>${body.rows ?? ''}</div>`);
		expect(fieldOf(doc, 'dailyUsd')?.value).toBe('80');
		expect(originOf(doc, 'parallel')).toBe('default');
	});

	it('makes config.json and its folder where there is none', () => {
		expect(existsSync(join(home, 'nightjar'))).toBe(false);
		expect(post({ held: held(), changes: { usageReserve: 20 } }).status).toBe(200);
		expect(mine()).toEqual({ usageReserve: 20 });
	});

	it('is undone by posting back what it answers, a key that was not set included', () => {
		writeMine(JSON.stringify({ app, dailyUsd: 60 }));
		const { body } = post({ held: held(), changes: { dailyUsd: 80, assignee: 'zed' } });
		expect(mine()).toEqual({ app, dailyUsd: 80, assignee: 'zed' });
		expect(post({ held: body.held, changes: body.undo }).status).toBe(200);
		expect(mine()).toEqual({ app, dailyUsd: 60 });
	});

	it('leaves a file changed since the page was drawn as it is, and says what to do; an Undo is held to the same', () => {
		writeMine(JSON.stringify({ dailyUsd: 60 }));
		const drawn = held();
		const saved = post({ held: drawn, changes: { dailyUsd: 80 } });
		writeMine('{ "dailyUsd": 80, "parallel": 4 }');
		for (const again of [
			{ held: drawn, changes: { dailyUsd: 90 } },
			{ held: saved.body.held, changes: saved.body.undo }
		]) {
			const { status, body } = post(again);
			expect(status).toBe(409);
			expect(body.why).toContain('Reload the page');
			expect(readFileSync(myFile(), 'utf8')).toBe('{ "dailyUsd": 80, "parallel": 4 }');
		}
	});

	it('writes nothing for a value the schema refuses, and answers with its words by key', () => {
		writeMine(JSON.stringify({ dailyUsd: 60 }));
		const { status, body } = post({
			held: held(),
			changes: { dailyUsd: -1, pollSeconds: 5, assignee: 'zed' }
		});
		expect(status).toBe(422);
		expect(body.faults).toEqual({
			dailyUsd: 'a dollar amount above 0',
			pollSeconds: 'at least 30 seconds'
		});
		expect(mine()).toEqual({ dailyUsd: 60 });
	});

	it('refuses a post from another site, and writes nothing', () => {
		for (const headers of [
			{ 'sec-fetch-site': 'cross-site' },
			{ origin: 'https://evil.example' },
			{ host: NAME, origin: 'https://evil.example' }
		])
			expect(
				post({ held: held(), changes: { dailyUsd: 80 } }, { ...HERE, ...headers }).status
			).toBe(403);
		expect(existsSync(myFile())).toBe(false);
	});

	it('refuses a body that is no save, and app and an unknown key', () => {
		for (const body of ['no', { held: held() }, { held: held(), changes: {} }])
			expect(post(body).status).toBe(400);
		for (const changes of [{ app: null }, { asignee: 'zed' }])
			expect(post({ held: held(), changes }).status).toBe(403);
		const over = settingsAnswer({ env: env(), headers: HERE, port: PORT, raw: null });
		expect(over.status).toBe(400);
		expect(existsSync(myFile())).toBe(false);
	});

	it('leaves a file with a fault of its own for the person to put right', () => {
		writeMine('{ "asignee": "zed" }');
		const { status, body } = post({ held: held(), changes: { dailyUsd: 80 } });
		expect(status).toBe(409);
		expect(body.why).toContain('Unrecognized key: "asignee"');
		expect(mine()).toEqual({ asignee: 'zed' });
	});
});

describe('Your settings through the --allow-host name', () => {
	const LIMITS = [
		'dailyUsd',
		'pollSeconds',
		'parallel',
		'parallelChecks',
		'stuckMinutes',
		'costlyShare',
		'usageReserve',
		'pauseMinutes',
		'backoffSeconds'
	];

	it('has a field for limits and pace alone, shows the other keys with their values, and says why', () => {
		writeMine(JSON.stringify({ assignee: 'ann', useOverage: true, profiles: ['work', 'default'] }));
		const doc = documentOf(settingsPage(root, env(), undefined, undefined, { away: true }));
		expect(keysOf(doc, 'your-settings')).toEqual(DRAWN);
		expect(KEYS.filter((key) => (fieldOf(doc, key) ?? boxOf(doc, key)) !== null)).toEqual(LIMITS);
		expect(valueOf(doc, 'profiles')).toMatch(/^work default .*read-only here/);
		expect(valueOf(doc, 'assignee')).toMatch(/ann.*read-only here/);
		expect(valueOf(doc, 'useOverage')).toMatch(/^on .*read-only here/);
		expect(part(doc, 'your-settings')?.textContent).toContain(
			'only limits and pace can be changed'
		);
		expect(part(page(), 'your-settings')?.textContent).not.toContain('read-only here');
	});

	it('saves a limit, and refuses any other key with 403, writing nothing, one no list names yet included', () => {
		for (const key of ['app', 'assignee', 'profile', 'profiles', 'useOverage', 'owners']) {
			const { status, body } = post({ held: held(), changes: { dailyUsd: 80, [key]: null } }, AWAY);
			expect(status, key).toBe(403);
			expect(body.why).toContain(`${key} cannot be changed through the --allow-host name`);
		}
		expect(existsSync(myFile())).toBe(false);
		const { status, body } = post({ held: held(), changes: { dailyUsd: 80 } }, AWAY);
		expect(status).toBe(200);
		expect(mine()).toEqual({ dailyUsd: 80 });
		expect(fieldOf(documentOf(`<div>${body.rows ?? ''}</div>`), 'useOverage')).toBeNull();
	});

	it('knows a post through a proxy that puts this machine’s own address in Host', () => {
		for (const headers of [
			{ host: HERE.host, origin: AWAY.origin },
			{ ...HERE, 'x-forwarded-for': '100.64.0.7' }
		])
			expect(post({ held: held(), changes: { useOverage: true } }, headers).status).toBe(403);
		expect(existsSync(myFile())).toBe(false);
	});
});

// src/browser/settings.ts over the page's own markup, its posts answered by the server's own answer
describe('the form in the browser', () => {
	function open(
		answer: (body: unknown) => ReturnType<typeof post> = (body) => post(body),
		path: string = SETTINGS_PATH
	) {
		const window = new Window({
			url: `http://127.0.0.1:${String(PORT)}${path}`,
			settings: { enableJavaScriptEvaluation: true }
		});
		windows.push(window);
		const doc = window.document;
		doc.body.innerHTML = page().querySelector('main')?.innerHTML ?? '';
		const sent: { url: string; body: unknown }[] = [];
		const fetch = (url: string, init: { body: string }) => {
			const body: unknown = JSON.parse(init.body);
			sent.push({ url, body });
			const got = answer(body);
			return Promise.resolve({
				ok: got.status < 400,
				status: got.status,
				json: () => Promise.resolve(JSON.parse(JSON.stringify(got.body)))
			});
		};
		Object.assign(window, { fetch });
		window.eval(SETTINGS_SCRIPT.source);
		const find = (selector: string): HTMLElement => {
			const found = doc.querySelector(selector);
			if (found instanceof HTMLElement) return found;
			throw new Error(`no ${selector}`);
		};
		const field = (key: string): HTMLInputElement => {
			const found = find(`#set-${key}`);
			if (found instanceof HTMLInputElement) return found;
			throw new Error(`no field ${key}`);
		};
		return {
			window,
			doc,
			sent,
			find,
			field,
			type: (key: string, value: string) => {
				field(key).focus();
				field(key).value = value;
				field(key).dispatchEvent(new window.Event('input', { bubbles: true }));
			},
			flip: (key: string) => {
				field(key).checked = !field(key).checked;
				field(key).dispatchEvent(new window.Event('change', { bubbles: true }));
			},
			changes: () => [...doc.querySelectorAll('[data-set-changes] li')].map((li) => li.textContent),
			save: () => find('[data-set-save]').click(),
			undo: () => find('[data-set-undo]').click(),
			said: () => find('[data-set-said]').textContent
		};
	}

	const openTab = (p: ReturnType<typeof open>) =>
		p.doc.querySelector('.set-tabs [aria-selected="true"]')?.getAttribute('data-tab');
	const shown = (p: ReturnType<typeof open>) =>
		[...p.doc.querySelectorAll('[role="tabpanel"]')]
			.filter((el) => !el.hasAttribute('hidden'))
			.map((el) => el.getAttribute('aria-labelledby')?.replace('-tab', ''));

	it('opens a tab by a press and by the arrow keys, and names it in the address', () => {
		const p = open();
		expect(shown(p)).toEqual(['your-settings']);
		p.find('#repo-settings-tab').click();
		expect(openTab(p)).toBe('repo-settings');
		expect(shown(p)).toEqual(['repo-settings']);
		expect(p.window.location.hash).toBe('#repo-settings');
		const key = (name: string, more = {}) =>
			p.doc.activeElement.dispatchEvent(
				new p.window.KeyboardEvent('keydown', {
					key: name,
					bubbles: true,
					cancelable: true,
					...more
				})
			);
		p.find('#repo-settings-tab').focus();
		// Alt and the left arrow are the browser's Back
		key('ArrowLeft', { altKey: true });
		expect(openTab(p)).toBe('repo-settings');
		key('ArrowLeft');
		expect(shown(p)).toEqual(['your-settings']);
		expect(p.doc.activeElement.id).toBe('your-settings-tab');
		expect(p.find('#repo-settings-tab').tabIndex).toBe(-1);
	});

	it('opens the tab an address names, or the one with the setting it names', () => {
		expect(shown(open(undefined, `${SETTINGS_PATH}#repo-settings`))).toEqual(['repo-settings']);
		const p = open(undefined, settingPath('dailyUsd'));
		expect(shown(p)).toEqual(['your-settings']);
		expect(p.doc.activeElement.id).toBe('set-dailyUsd');
		p.window.location.hash = '#repo-settings';
		p.window.dispatchEvent(new p.window.Event('hashchange'));
		expect(shown(p)).toEqual(['repo-settings']);
		// an address that names nothing here leaves the tab as it is
		p.window.location.hash = '#nothing';
		p.window.dispatchEvent(new p.window.Event('hashchange'));
		expect(shown(p)).toEqual(['repo-settings']);
	});

	it('marks a tab while it holds a change not saved, so one left behind is not forgotten', () => {
		const p = open();
		const mark = p.find('[data-tab="your-settings"] [data-set-unsaved]');
		expect(mark.hidden).toBe(true);
		p.type('dailyUsd', '80');
		p.find('#repo-settings-tab').click();
		expect(mark.hidden).toBe(false);
		p.type('dailyUsd', '');
		expect(mark.hidden).toBe(true);
	});

	it('lists each change, old and new, before Save is pressed, and posts nothing till then', () => {
		writeMine(JSON.stringify({ dailyUsd: 60, assignee: 'ann' }));
		const p = open();
		expect(p.changes()).toEqual([]);
		expect(p.find('[data-set-none]').hidden).toBe(false);
		expect(p.find('[data-set-save]').getAttribute('aria-disabled')).toBe('true');
		p.type('dailyUsd', '80');
		p.type('assignee', ' ');
		p.type('stuckMinutes', '1');
		p.type('pollSeconds', '120');
		p.flip('useOverage');
		expect(p.changes()).toEqual([
			'Daily limit $60 → $80',
			'Paid overage off → on',
			'Look for work every 120 seconds → 120 seconds (set by you)',
			'Stuck after 10 minutes → 1 minute',
			'Assignee ann → the person signed in to the Tracker (default)'
		]);
		expect(p.find('[data-set-save]').getAttribute('aria-disabled')).toBe('false');
		// a value put back as it was is no change
		p.type('dailyUsd', '60');
		p.flip('useOverage');
		expect(p.changes()).toHaveLength(3);
		expect(p.sent).toEqual([]);
		expect(mine()).toEqual({ dailyUsd: 60, assignee: 'ann' });
	});

	it('saves on the press, says what it saved, and Undo puts back the values from before, one not set included', async () => {
		writeMine(JSON.stringify({ dailyUsd: 60, parallel: 2 }));
		const before = held();
		const p = open();
		expect(p.find('[data-set-undo]').hidden).toBe(true);
		p.type('dailyUsd', '80');
		p.type('parallel', '');
		p.type('usageReserve', '20');
		p.save();
		await vi.waitFor(() => expect(p.said()).toMatch(/^Saved: /));
		expect(p.sent).toEqual([
			{
				url: `http://127.0.0.1:${String(PORT)}${PERSON_SETTINGS_PATH}`,
				body: { held: before, changes: { dailyUsd: 80, parallel: null, usageReserve: 20 } }
			}
		]);
		expect(p.said()).toBe(
			'Saved: Daily limit $60 → $80; Usage reserve none kept → 20%; Slots 2 at once → 1 at once (default).'
		);
		expect(mine()).toEqual({ dailyUsd: 80, usageReserve: 20 });
		expect(p.changes()).toEqual([]);
		// what it saved is the last word, with nothing beside it to say otherwise
		expect(p.find('[data-set-none]').hidden).toBe(true);
		// the field the person was in keeps the keyboard
		expect(p.doc.activeElement.id).toBe('set-usageReserve');

		// what is typed after the save is not lost to the Undo
		p.type('stuckMinutes', '5');
		p.undo();
		await vi.waitFor(() => expect(p.said()).toMatch(/^Put back: Daily limit \$80 → \$60; /));
		expect(mine()).toEqual({ dailyUsd: 60, parallel: 2 });
		expect(p.field('usageReserve').value).toBe('');
		expect(p.changes()).toEqual(['Stuck after 10 minutes → 5 minutes']);
		expect(p.find('[data-set-undo]').hidden).toBe(true);
	});

	it('saves a Login pool from its lines, says its change whole as its order counts, and takes the key out when it is cleared', async () => {
		writeMine(JSON.stringify({ profiles: ['work', 'default'] }));
		const p = open();
		const typePool = (text: string) => {
			const box = p.find('#set-profiles');
			if (!(box instanceof HTMLTextAreaElement)) throw new Error('no box for profiles');
			box.value = text;
			box.dispatchEvent(new p.window.Event('input', { bubbles: true }));
		};
		typePool('default\n\n work \n');
		expect(p.changes()).toEqual(['Login pool work, default → default, work']);
		p.save();
		await vi.waitFor(() => expect(p.said()).toMatch(/^Saved: /));
		expect(mine()).toEqual({ profiles: ['default', 'work'] });
		expect(p.changes()).toEqual([]);
		p.undo();
		await vi.waitFor(() => expect(p.said()).toMatch(/^Put back: /));
		expect(mine()).toEqual({ profiles: ['work', 'default'] });
		typePool('');
		p.save();
		await vi.waitFor(() => expect(p.said()).toMatch(/^Saved: /));
		expect(mine()).toEqual({});
	});

	it('says beside the Login pool that profile is set already', async () => {
		writeMine(JSON.stringify({ profile: 'work' }));
		const p = open();
		const box = p.find('#set-profiles');
		if (!(box instanceof HTMLTextAreaElement)) throw new Error('no box for profiles');
		box.value = 'work';
		box.dispatchEvent(new p.window.Event('input', { bubbles: true }));
		p.save();
		await vi.waitFor(() =>
			expect(p.said()).toBe('Nothing was saved: give Login pool another value')
		);
		expect(p.find('#set-profiles-wrong').textContent).toBe(
			'Needs profile or profiles, not both: take one of the two out.'
		);
		expect(mine()).toEqual({ profile: 'work' });
	});

	it('says the schema’s words beside the field it refused, tied to it, till the value is changed', async () => {
		const p = open();
		p.type('parallel', '20');
		p.type('dailyUsd', 'lots');
		expect(p.changes()).toContain('Daily limit $60 → lots');
		p.save();
		await vi.waitFor(() =>
			expect(p.said()).toBe('Nothing was saved: give Daily limit and Slots another value')
		);
		expect(existsSync(myFile())).toBe(false);
		const field = p.field('parallel');
		const wrong = p.find('#set-parallel-wrong');
		expect(wrong.hidden).toBe(false);
		expect(wrong.textContent).toBe('Needs a whole number from 1 to 8.');
		expect(field.getAttribute('aria-invalid')).toBe('true');
		expect(field.getAttribute('aria-describedby')?.split(' ')).toContain('set-parallel-wrong');
		// what was typed stays, and the keyboard is at the first field to put right
		expect(field.value).toBe('20');
		expect(p.doc.activeElement.id).toBe('set-dailyUsd');
		p.type('parallel', '3');
		expect(p.said()).toBe('');
		expect(wrong.hidden).toBe(true);
		expect(field.hasAttribute('aria-invalid')).toBe(false);
		expect(field.getAttribute('aria-describedby')).toBe('set-parallel-by set-parallel-about');
	});

	it('saves Turns, and says what is allowed beside one out of range', async () => {
		const p = open();
		p.type('parallelChecks', '9');
		p.save();
		await vi.waitFor(() => expect(p.said()).toBe('Nothing was saved: give Turns another value'));
		expect(p.find('#set-parallelChecks-wrong').textContent).toBe(
			'Needs a whole number from 1 to 8.'
		);
		expect(existsSync(myFile())).toBe(false);
		p.type('parallelChecks', '5');
		p.save();
		await vi.waitFor(() => expect(p.said()).toMatch(/^Saved: Turns /));
		expect(mine()).toEqual({ parallelChecks: 5 });
	});

	it('takes a decimal comma for a point, but not one that may group thousands', async () => {
		const p = open();
		p.type('costlyShare', '0,9');
		p.type('dailyUsd', '12,5');
		expect(p.changes()).toEqual([
			'Daily limit $60 → $12.5',
			'Costly past 0.8 of its cap → 0.9 of its cap'
		]);
		p.save();
		await vi.waitFor(() => expect(p.said()).toMatch(/^Saved: /));
		expect(mine()).toEqual({ dailyUsd: 12.5, costlyShare: 0.9 });
		p.type('dailyUsd', '1,000');
		p.save();
		await vi.waitFor(() =>
			expect(p.said()).toBe('Nothing was saved: give Daily limit another value')
		);
		expect(mine()).toEqual({ dailyUsd: 12.5, costlyShare: 0.9 });
	});

	it('counts more than three changes on a button that opens their list', () => {
		const p = open();
		const more = p.find('[data-set-more]');
		p.type('dailyUsd', '80');
		p.type('parallel', '2');
		p.type('pollSeconds', '60');
		expect(more.hidden).toBe(true);
		p.type('stuckMinutes', '5');
		expect(more.hidden).toBe(false);
		expect(more.textContent).toBe('4 changes');
		expect(more.getAttribute('aria-expanded')).toBe('false');
		more.click();
		expect(more.getAttribute('aria-expanded')).toBe('true');
		// it folds again once the list is short
		p.type('stuckMinutes', '');
		expect(more.hidden).toBe(true);
		expect(more.getAttribute('aria-expanded')).toBe('false');
	});

	it('says what to do when the file changed since the page was drawn, and keeps what was typed', async () => {
		const p = open();
		p.type('dailyUsd', '80');
		writeMine('{ "dailyUsd": 25 }');
		expect(p.find('[data-set-reload]').hidden).toBe(true);
		p.save();
		await vi.waitFor(() => expect(p.said()).toMatch(/^Nothing was saved: .*Reload the page/));
		expect(mine()).toEqual({ dailyUsd: 25 });
		expect(p.field('dailyUsd').value).toBe('80');
		expect(p.find('[data-set-reload]').hidden).toBe(false);
		// the next edit takes the old words away, and the button that stood by them
		p.type('dailyUsd', '90');
		expect(p.find('[data-set-reload]').hidden).toBe(true);
	});

	it('has the browser ask before it drops a change that is not saved', () => {
		const p = open();
		const leave = () => {
			const event = new p.window.Event('beforeunload', { cancelable: true });
			p.window.dispatchEvent(event);
			return event.defaultPrevented;
		};
		expect(leave()).toBe(false);
		p.type('dailyUsd', '80');
		expect(leave()).toBe(true);
		p.type('dailyUsd', '');
		expect(leave()).toBe(false);
	});

	it.each(['dailyUsd', 'usageReserve'] as const)(
		'opens with the keyboard in the field a link to %s names',
		(key) => {
			const p = open(undefined, settingPath(key));
			expect(p.doc.activeElement.id).toBe(`set-${key}`);
		}
	);

	it('takes no focus where the address names no setting', () => {
		expect(open().doc.activeElement.id).toBe('');
		expect(open(undefined, `${SETTINGS_PATH}#repo-settings`).doc.activeElement.id).toBe('');
	});

	it('says the page did not answer, and lets the person press again', async () => {
		const p = open(() => {
			throw new Error('offline');
		});
		p.type('dailyUsd', '80');
		p.save();
		await vi.waitFor(() => expect(p.said()).toContain('the page did not answer'));
		expect(p.find('[data-set-save]').getAttribute('aria-disabled')).toBe('false');
		p.type('dailyUsd', '');
		p.save();
		expect(p.said()).toBe('Nothing to save: no setting has changed.');
		expect(p.sent).toHaveLength(1);
	});
});

describe('what the run going says beside Your settings', () => {
	// a run that has written its status.json, as this process, so it lives
	function run(
		o: Partial<ConstructorParameters<typeof StatusFile>[0]> = {},
		doing: 'idle' | 'off' = 'idle'
	) {
		const at = new Date('2026-10-30T08:00:00.000Z');
		new StatusFile({
			path: statusPath(root),
			spend: fileSpend(ledgerPath(root)),
			now: () => at,
			pid: process.pid,
			dailyUsd: 60,
			slots: 1,
			watching: true,
			startedWith: {},
			...o
		}).doing(doing === 'off' ? { kind: 'off' } : { kind: 'idle', nextPollAt: at.toISOString() });
	}
	const noteOf = (doc: Doc, key: string) =>
		rowOf(doc, key)?.querySelector(`#set-${key}-run`)?.textContent ?? null;
	const notes = (doc: Doc) =>
		Object.fromEntries(
			KEYS.flatMap((key) => {
				const note = noteOf(doc, key);
				return note === null ? [] : [[key, note]];
			})
		);
	const RESTART = 'Counts after a restart of this run.';
	const WINS = ', which wins over this setting until the run ends.';

	it('says beside Slots that the run was started with --parallel 3, and ties it to the field', () => {
		run({ flags: { parallel: 3 }, slots: 3 });
		const doc = page();
		expect(notes(doc)).toEqual({ parallel: `This run was started with --parallel 3${WINS}` });
		expect(fieldOf(doc, 'parallel')?.getAttribute('aria-describedby')).toBe(
			'set-parallel-by set-parallel-run set-parallel-about'
		);
		// the file gives the same, so the two do not differ
		writeMine(JSON.stringify({ parallel: 3 }));
		expect(notes(page())).toEqual({});
	});

	it('says nothing with no run: none yet, one that is off, and one whose process is gone', () => {
		expect(notes(page())).toEqual({});
		run({ flags: { parallel: 3 } }, 'off');
		expect(notes(page())).toEqual({});
		// a pid that has just exited, so no machine has it alive
		run({ flags: { parallel: 3 }, pid: spawnSync(process.execPath, ['-e', '']).pid });
		expect(notes(page())).toEqual({});
	});

	it('says --poll and --profile beside their settings', () => {
		run({ flags: { poll: 45, profile: 'work' } });
		expect(notes(page())).toEqual({
			pollSeconds: `This run was started with --poll 45${WINS}`,
			profile: `This run was started with --profile work${WINS}`
		});
	});

	it('marks a profile, assignee or app changed since the run started as counting after a restart', () => {
		const app = { id: 1, keyFile: '/home/ann/app.pem' };
		const startedWith = { profile: 'default', assignee: 'ann', app };
		writeMine(JSON.stringify(startedWith));
		run({ startedWith });
		expect(notes(page())).toEqual({});
		writeMine(JSON.stringify({ profile: 'work', app: { ...app, id: 2 } }));
		expect(notes(page())).toEqual({ profile: RESTART, assignee: RESTART, app: RESTART });
		// the other keys are --watch's to pick up
		writeMine(JSON.stringify({ ...startedWith, dailyUsd: 80, parallel: 2, useOverage: true }));
		expect(notes(page())).toEqual({});
		// through the --allow-host name too, where they have no field
		writeMine(JSON.stringify({ ...startedWith, assignee: 'zed' }));
		expect(
			notes(documentOf(settingsPage(root, env(), undefined, undefined, { away: true })))
		).toEqual({ assignee: RESTART });
	});

	it('marks a Login pool changed since the run started, its order included, and says --profile wins over it', () => {
		const startedWith = { profiles: ['work', 'default'] };
		writeMine(JSON.stringify(startedWith));
		run({ startedWith });
		expect(notes(page())).toEqual({});
		writeMine(JSON.stringify({ profiles: ['default', 'work'] }));
		expect(notes(page())).toEqual({ profiles: RESTART });
		expect(
			notes(documentOf(settingsPage(root, env(), undefined, undefined, { away: true })))
		).toEqual({ profiles: RESTART });
		run({ startedWith, flags: { profile: 'personal' } });
		expect(notes(page()).profiles).toBe(`This run was started with --profile personal${WINS}`);
	});

	it('marks every changed setting a run outside --watch goes by, which picks up none', () => {
		run({ watching: false, usageReserve: 20, turns: 3 });
		writeMine(
			JSON.stringify({
				dailyUsd: 80,
				parallel: 2,
				parallelChecks: 2,
				useOverage: true,
				usageReserve: 20
			})
		);
		expect(notes(page())).toEqual({
			dailyUsd: RESTART,
			parallel: RESTART,
			parallelChecks: RESTART,
			useOverage: RESTART
		});
	});

	it('says nothing from a status.json of a run that did not write what it started with', () => {
		writeMine(JSON.stringify({ assignee: 'ann', dailyUsd: 80 }));
		run({ startedWith: undefined, watching: false });
		expect(notes(page())).toEqual({});
	});

	it('says it in the rows a save draws again', () => {
		run({ startedWith: { assignee: 'ann' } });
		const { body } = settingsAnswer({
			env: env(),
			headers: HERE,
			port: PORT,
			root,
			raw: JSON.stringify({ held: held(), changes: { assignee: 'zed' } })
		});
		expect(notes(documentOf(`<div>${body.rows ?? ''}</div>`))).toEqual({ assignee: RESTART });
	});
});

describe('Repo settings', () => {
	it('lists the simple keys by name, then the others factory.json sets, with their values and the schema’s descriptions, Workflows linking to the Workflows page', () => {
		const doc = page();
		const keys = keysOf(doc, 'repo-settings');
		expect([...keys].sort()).toEqual([...REPO_KEYS, 'tracker', 'codeHost', 'workflows'].sort());
		expect(keys.slice(-3)).toEqual(['tracker', 'codeHost', 'workflows']);
		const schema = z
			.looseObject({
				properties: z.record(z.string(), z.looseObject({ description: z.string().optional() }))
			})
			.parse(configJsonSchema());
		// the description's backticks and bold are drawn, so its words are compared without them
		const words = (text: string) => text.replace(/`|\*\*/g, '');
		// a key inside an object has its own words in the schema, which the form's specs hold
		for (const key of keys.filter((k) => !k?.includes('.'))) {
			expect(rowOf(doc, key ?? '')?.querySelector('.set-about')?.textContent, key ?? '').toBe(
				words(schema.properties[key ?? '']?.description ?? 'no description')
			);
		}
		expect(valueOf(doc, 'check')).toContain('npm test');
		expect(valueOf(doc, 'tracker')).toContain('"repo": "o/app"');
		const link = rowOf(doc, 'workflows')?.querySelector('dd a');
		expect(link?.getAttribute('href')).toBe('/workflows');
		expect(link?.textContent).toBe('See the Workflows');
		expect(rowOf(doc, 'workflows')?.querySelectorAll('dd a')).toHaveLength(1);
		expect(valueOf(doc, 'workflows')).toContain('design');
	});
});

describe('a file that does not load', () => {
	it('shows config.json’s ConfigError in Your settings, and still draws Repo settings', () => {
		writeMine(JSON.stringify({ dailyUsd: -1 }));
		const doc = page();
		const yours = part(doc, 'your-settings');
		expect(yours?.querySelector('[role="alert"]')).not.toBeNull();
		expect(yours?.querySelector('pre')?.textContent).toContain('dailyUsd: a dollar amount above 0');
		expect(keysOf(doc, 'your-settings')).toEqual([]);
		expect(keysOf(doc, 'repo-settings')).toContain('check');
		// what a run does meanwhile, and nothing of it once the file loads
		const meanwhile = 'A running Nightjar goes on with the last settings that did';
		expect(yours?.querySelector('[role="alert"]')?.textContent).toContain(meanwhile);
		writeMine(JSON.stringify({ dailyUsd: 80 }));
		expect(part(page(), 'your-settings')?.querySelector('[role="alert"]')).toBeNull();
	});

	it('says which settings a running Nightjar picks up, and which count after a restart', () => {
		// each said by the group it is about
		const about = [...(part(page(), 'your-settings')?.querySelectorAll('.set-group') ?? [])].map(
			(g) => g.querySelector('.wm-line')?.textContent ?? ''
		);
		expect(about[0]).toContain('A running Nightjar picks up a changed limit or pace by itself');
		expect(about[3]).toContain(
			'The App, the assignee, the Claude login and the Login pool count once you start Nightjar again'
		);
	});

	it('shows factory.json’s ConfigError in Repo settings, and still draws Your settings', () => {
		writeFactory('{ nope');
		const doc = page();
		const repo = part(doc, 'repo-settings');
		expect(repo?.querySelector('pre')?.textContent).toContain('factory.json is not JSON');
		expect(keysOf(doc, 'repo-settings')).toEqual([]);
		expect(keysOf(doc, 'your-settings')).toEqual(DRAWN);
	});
});

describe('the Settings page', () => {
	const tabsOf = (doc: Doc) => [...doc.querySelectorAll('.set-tabs [role="tab"]')];

	it('is three tabs, each saying whom it changes Nightjar for, with Your settings open', () => {
		const doc = page();
		expect(tabsOf(doc).map((t) => t.querySelector('.set-tab-who')?.textContent)).toEqual([
			'Only you, in every repo',
			'Everyone in this repo',
			'Only this device'
		]);
		expect(tabsOf(doc).map((t) => t.getAttribute('aria-selected'))).toEqual([
			'true',
			'false',
			'false'
		]);
		for (const tab of tabsOf(doc)) {
			const panel = doc.getElementById(tab.getAttribute('aria-controls') ?? '');
			expect(panel?.getAttribute('role')).toBe('tabpanel');
			expect(panel?.getAttribute('aria-labelledby')).toBe(tab.id);
			expect(panel?.hasAttribute('hidden')).toBe(tab.id !== 'your-settings-tab');
		}
	});

	it('answers the same two questions first in both: where they are kept, and when a change counts', () => {
		const doc = page();
		const facts = (id: 'your-settings' | 'repo-settings') =>
			[...(part(doc, id)?.querySelectorAll('.set-scope dt') ?? [])].map((dt) => dt.textContent);
		expect(facts('your-settings')).toEqual(['Kept in', 'A change counts']);
		expect(facts('repo-settings')).toEqual(facts('your-settings'));
		const scope = (id: 'your-settings' | 'repo-settings') =>
			part(doc, id)?.querySelector('.set-scope')?.textContent;
		expect(scope('your-settings')).toContain(myFile());
		expect(scope('repo-settings')).toContain('factory.json');
	});

	it('links to Articles and headings the Handbook has, with a way back to the same tab', () => {
		const book = readHandbook();
		// every key factory.json may set, but the editor's own, is linked where the page only shows it
		const keys = Object.keys(
			z.looseObject({ properties: z.object({}).loose() }).parse(configJsonSchema()).properties
		);
		expect(keys).toContain('tracker');
		const doc = page();
		for (const id of ['your-settings', 'repo-settings'] as const) {
			const links = [...(part(doc, id)?.querySelectorAll('a[href^="/docs/"]') ?? [])];
			expect(links.length, id).toBeGreaterThan(5);
			for (const link of links) {
				const url = new URL(link.getAttribute('href') ?? '', 'http://x');
				expect(url.searchParams.get('from')).toBe(`/settings#${id}`);
				const article = book.articles.get(url.pathname.replace('/docs/', ''));
				expect(article, url.pathname).toBeDefined();
				if (article && url.hash !== '')
					expect(sectionOf(article, url.hash.slice(1)), url.href).not.toBeNull();
			}
		}
		const reference = book.articles.get('factory-json');
		for (const key of keys.filter((k) => k !== '$schema'))
			expect(reference && sectionOf(reference, key.toLowerCase()), key).toBeTruthy();
		expect(rowOf(doc, 'tracker')?.querySelector('dt a')?.getAttribute('href')).toMatch(
			/^\/docs\/factory-json\?.*#tracker$/
		);
	});

	it('says Your settings and Repo settings, and calls neither a config', () => {
		const doc = page();
		const headings = [...doc.querySelectorAll('main h1, main h2')].map((h) => h.textContent);
		expect(headings).toEqual(['Settings', 'Your settings', 'Repo settings', 'Notifications']);
		// what the page itself says around the keys, without the two files' names
		const said = [...doc.querySelectorAll('main h1, main h2, main .wm-line')]
			.map((e) => e.textContent.replace(/\S*(config|factory)\.json/g, ''))
			.join(' ');
		expect(said).not.toMatch(/\bconfig(uration)?\b/i);
	});

	it('is linked from the sidebar, marked current there and nowhere else, with its ? button', async () => {
		const current = (doc: Doc) =>
			doc.querySelector(`.side-pages a[href="${SETTINGS_PATH}"]`)?.getAttribute('aria-current');
		const doc = page();
		expect(current(doc)).toBe('page');
		expect(current(documentOf(await workflowsPage(root)))).toBeNull();
		expect(doc.querySelector('.pagebar .how-open')?.getAttribute('popovertarget')).toBe(
			'how-settings'
		);
		expect(doc.querySelector('#how-settings .how-more')?.getAttribute('href')).toBe(
			'/docs/settings-page?from=%2Fsettings'
		);
	});
});

describe('GET /settings', () => {
	let ui: Ui | null = null;
	afterEach(async () => {
		await ui?.close();
		ui = null;
	});

	it('reads both files afresh on each request', async () => {
		ui = await startUi({ root, port: 0, env: { ...process.env, ...env() } });
		const get = async () => {
			const got = await fetch(`http://127.0.0.1:${String(ui?.port)}${SETTINGS_PATH}`);
			expect(got.status).toBe(200);
			// the form may post to this server alone
			expect(got.headers.get('content-security-policy')).toContain("connect-src 'self';");
			return documentOf(await got.text());
		};
		expect(originOf(await get(), 'parallel')).toBe('default');
		writeMine(JSON.stringify({ parallel: 3 }));
		writeFactory(JSON.stringify({ ...FACTORY, check: 'make check' }));
		const doc = await get();
		expect(originOf(doc, 'parallel')).toBe('set by you');
		expect(valueOf(doc, 'check')).toContain('make check');
	});

	it('saves a post to /settings/person, and refuses one from another site and one too long', async () => {
		ui = await startUi({ root, port: 0, env: { ...process.env, ...env() } });
		const send = (changes: object, headers: Record<string, string> = {}) =>
			fetch(`http://127.0.0.1:${String(ui?.port)}${PERSON_SETTINGS_PATH}`, {
				method: 'POST',
				headers,
				body: JSON.stringify({ held: held(), changes })
			});
		expect((await send({ dailyUsd: 80 }, { origin: 'https://evil.example' })).status).toBe(403);
		expect((await send({ assignee: 'a'.repeat(20_000) })).status).toBe(400);
		expect(existsSync(myFile())).toBe(false);
		expect((await send({ dailyUsd: 80 })).status).toBe(200);
		expect(mine()).toEqual({ dailyUsd: 80 });
	});
});
