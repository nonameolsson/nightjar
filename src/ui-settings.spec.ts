// The Settings page of `nightjar ui` (/settings): Your settings, every key of the person's config.json marked as the default or set by them; Repo settings, the keys factory.json sets with the schema's descriptions; each part's own fault; and the sidebar's Settings entry.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { configJsonSchema } from './config.js';
import { ownLogin } from './fakes/login.js';
import { PERSON_KEYS } from './person-config.js';
import { settingsPage, startUi, workflowsPage, type Ui } from './ui.js';
import { SETTINGS_PATH } from './ui-settings.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();

const KEYS = [
	'app',
	'dailyUsd',
	'pollSeconds',
	'parallel',
	'stuckMinutes',
	'costlyShare',
	'assignee',
	'profile',
	'usageReserve',
	'useOverage',
	'pauseMinutes',
	'backoffSeconds'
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
const writeMine = (text: string) => {
	mkdirSync(join(home, 'nightjar'), { recursive: true });
	writeFileSync(join(home, 'nightjar', 'config.json'), text);
};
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
	doc.querySelector(`section[aria-labelledby="${id}"]`);
const keysOf = (doc: Doc, id: 'your-settings' | 'repo-settings') =>
	[...(part(doc, id)?.querySelectorAll('.set-row') ?? [])].map((r) => r.getAttribute('data-key'));
const rowOf = (doc: Doc, key: string) => doc.querySelector(`.set-row[data-key="${key}"]`);
const originOf = (doc: Doc, key: string) =>
	rowOf(doc, key)?.querySelector('.set-origin')?.textContent;
const valueOf = (doc: Doc, key: string) =>
	rowOf(doc, key)?.querySelector('.set-value')?.textContent ?? '';

describe('Your settings', () => {
	it('lists every key of the schema, each with a description, marked as the default or set by the person', () => {
		writeMine(JSON.stringify({ dailyUsd: 25, useOverage: false }));
		const doc = page();
		expect(PERSON_KEYS.map((k) => k.key)).toEqual(KEYS);
		expect(keysOf(doc, 'your-settings')).toEqual(KEYS);
		for (const key of KEYS) {
			expect(rowOf(doc, key)?.querySelector('.set-about')?.textContent, key).toMatch(/\S/);
			expect(originOf(doc, key), key).toBe(
				key === 'dailyUsd' || key === 'useOverage' ? 'set by you' : 'default'
			);
		}
		expect(valueOf(doc, 'dailyUsd')).toContain('25');
		expect(rowOf(doc, 'dailyUsd')?.querySelector('.set-about')?.textContent).toContain('per repo');
	});

	it('shows the defaults, with no fault, where there is no config.json', () => {
		const doc = page();
		expect(doc.querySelector('[role="alert"]')).toBeNull();
		expect(keysOf(doc, 'your-settings')).toEqual(KEYS);
		expect(KEYS.map((k) => originOf(doc, k))).toEqual(KEYS.map(() => 'default'));
		expect(valueOf(doc, 'dailyUsd')).toContain('60');
		expect(valueOf(doc, 'pauseMinutes')).toContain('30');
		expect(valueOf(doc, 'backoffSeconds')).toContain('60');
		expect(valueOf(doc, 'useOverage')).toContain('false');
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

describe('Repo settings', () => {
	it('lists the keys factory.json sets, with their values and the schema’s descriptions, Workflows linking to the Workflows page', () => {
		const doc = page();
		expect(keysOf(doc, 'repo-settings')).toEqual([
			'tracker',
			'codeHost',
			'check',
			'allowedCommands',
			'workflows'
		]);
		const schema = z
			.looseObject({
				properties: z.record(z.string(), z.looseObject({ description: z.string().optional() }))
			})
			.parse(configJsonSchema());
		// the description's backticks and bold are drawn, so its words are compared without them
		const words = (text: string) => text.replace(/`|\*\*/g, '');
		for (const key of keysOf(doc, 'repo-settings')) {
			expect(rowOf(doc, key ?? '')?.querySelector('.set-about')?.textContent, key ?? '').toBe(
				words(schema.properties[key ?? '']?.description ?? 'no description')
			);
		}
		expect(valueOf(doc, 'check')).toBe('npm test');
		expect(valueOf(doc, 'tracker')).toContain('"repo": "o/app"');
		const link = rowOf(doc, 'workflows')?.querySelector('a');
		expect(link?.getAttribute('href')).toBe('/workflows');
		expect(link?.textContent).toBe('design');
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
	});

	it('shows factory.json’s ConfigError in Repo settings, and still draws Your settings', () => {
		writeFactory('{ nope');
		const doc = page();
		const repo = part(doc, 'repo-settings');
		expect(repo?.querySelector('pre')?.textContent).toContain('factory.json is not JSON');
		expect(keysOf(doc, 'repo-settings')).toEqual([]);
		expect(keysOf(doc, 'your-settings')).toEqual(KEYS);
	});
});

describe('the Settings page', () => {
	it('says Your settings and Repo settings, and calls neither a config', () => {
		const doc = page();
		const headings = [...doc.querySelectorAll('main h1, main h2')].map((h) => h.textContent);
		expect(headings).toEqual(['Settings', 'Your settings', 'Repo settings']);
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
			'/handbook/ui?from=%2Fsettings#settings'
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
			return documentOf(await got.text());
		};
		expect(originOf(await get(), 'parallel')).toBe('default');
		writeMine(JSON.stringify({ parallel: 3 }));
		writeFactory(JSON.stringify({ ...FACTORY, check: 'make check' }));
		const doc = await get();
		expect(originOf(doc, 'parallel')).toBe('set by you');
		expect(valueOf(doc, 'check')).toBe('make check');
	});
});
