// Repo settings on the Settings page (/settings): a field for each simple key of factory.json and the rest read-only, the open settings pull request's values while one is open, no field through the `--allow-host` name or once someone else pushed to it, the steps after a merge, what `POST /settings/repo` answers, and the form in the browser.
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
import { REPO_KEYS, type OurSettings, type RepoChange, type RepoSave } from './repo-settings.js';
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
// that pull request's branch: another check, and a switch the base branch does not set
const OURS: OurSettings = {
	kind: 'ours',
	pull: PULL,
	file: { ...FACTORY, check: 'make check', verifier: { enabled: true } },
	base: FACTORY,
	baseName: 'main',
	changes: [
		{ key: 'check', was: 'npm test', value: 'make check' },
		{ key: 'verifier.enabled', was: null, value: true }
	]
};
const OPENED: RepoSave = { kind: 'opened', open: OURS, merged: [] };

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
const PART = 'section[aria-labelledby="repo-settings-tab"]';
const partOf = (doc: Doc) => doc.querySelector(PART);
const rowOf = (doc: Doc, key: string) => partOf(doc)?.querySelector(`.set-row[data-key="${key}"]`);
const fieldOf = (doc: Doc, key: string) => {
	const field = rowOf(doc, key)?.querySelector('input, textarea');
	return field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field : null;
};
const fieldsOf = (doc: Doc) =>
	[...(partOf(doc)?.querySelectorAll('input, textarea') ?? [])].map((f) => f.getAttribute('name'));

describe('Repo settings as a form', () => {
	it('links the steps of a change in the Article of the Settings page', () => {
		const link = [...(partOf(page())?.querySelectorAll('a') ?? [])].find(
			(a) => a.textContent === 'See each step'
		);
		expect(link?.getAttribute('href')).toMatch(/^\/docs\/settings-page\?.*#change-repo-settings$/);
	});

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

	const linkOf = (doc: Doc) => partOf(doc)?.querySelector('[data-set-pull]');

	it('shows the values of the open settings pull request, says so with its link, and saves into it', () => {
		const doc = page({ open: OURS });
		expect(linkOf(doc)?.getAttribute('href')).toBe(PULL.url);
		expect(linkOf(doc)?.textContent).toContain('Pull request #7');
		expect(partOf(doc)?.querySelector('.set-open')?.textContent).toContain(
			'The fields show its values'
		);
		expect(fieldOf(doc, 'check')?.value).toBe('make check');
		expect(partOf(doc)?.querySelector('[data-set-save]')?.textContent).toBe(
			'Save to pull request #7'
		);
	});

	it('shows no field and the checkout’s values for an open pull request through the --allow-host name', () => {
		const doc = page({ open: OURS, away: true });
		expect(linkOf(doc)?.getAttribute('href')).toBe(PULL.url);
		expect(fieldsOf(doc)).toEqual([]);
		expect(rowOf(doc, 'check')?.textContent).toContain('npm test');
	});

	it('links to the pull request and offers no Save once someone else pushed to it, or git cannot read it', () => {
		for (const [open, words] of [
			[{ kind: 'theirs', pull: PULL }, 'Someone else pushed'],
			[{ kind: 'unread', pull: PULL, why: 'git fetch failed: no route' }, 'no route']
		] as const) {
			const doc = page({ open });
			expect(linkOf(doc)?.getAttribute('href')).toBe(PULL.url);
			expect(partOf(doc)?.textContent).toContain(words);
			expect(fieldsOf(doc)).toEqual([]);
			expect(partOf(doc)?.querySelector('[data-set-save]')).toBeNull();
			// Your settings keep theirs
			expect(doc.querySelectorAll('[data-set-save]')).toHaveLength(1);
		}
	});

	it('names the two steps after a merge, beside the form, and nothing with none merged', () => {
		const doc = page({ merged: [PULL] });
		const steps = partOf(doc)?.querySelector('.set-merged');
		expect(steps?.textContent).toContain('Merged, not in use here yet');
		expect(steps?.querySelector('a')?.getAttribute('href')).toBe(PULL.url);
		expect([...(steps?.querySelectorAll('li') ?? [])].map((li) => li.textContent)).toEqual([
			'Pull in this checkout.',
			'Restart a running Nightjar.'
		]);
		expect(fieldsOf(doc)).toContain('check');
		expect(partOf(page())?.querySelector('.set-merged')).toBeNull();
	});

	it('asks only for the restart once the checkout holds the merged values', () => {
		const doc = page({ merged: [{ ...PULL, pulled: true }] });
		const note = partOf(doc)?.querySelector('.set-merged');
		expect(note?.textContent).toContain('Merged, not in use here yet');
		expect(note?.textContent).toContain('Restart the running Nightjar');
		expect(note?.textContent).not.toMatch(/Pull in this checkout|not the merged ones/);
		// the pull is done, so what a save says of the next merge names it again
		expect(partOf(doc)?.textContent).toContain('Once it is merged, pull');
		// one still to pull brings both steps back
		const both = page({ merged: [{ ...PULL, pulled: true }, PULL] });
		expect(partOf(both)?.querySelectorAll('.set-merged li')).toHaveLength(2);
	});

	it('shows no field on a page that opens no pull request', () => {
		expect(fieldsOf(page({ saves: false }))).toEqual([]);
	});

	const originOf = (doc: Doc, key: string) =>
		rowOf(doc, key)?.querySelector('.set-by')?.textContent.trim();

	it('says which values the open pull request changes, with what the base branch holds', () => {
		const doc = page({ open: OURS });
		expect(originOf(doc, 'check')).toBe('changed in #7 main: npm test');
		expect(originOf(doc, 'verifier.enabled')).toBe('changed in #7 main: not set');
		expect(originOf(doc, 'limits.ticketUsd')).toMatch(/^set by the repo/);
	});

	it('says the base branch’s value is not known, never not set, when its file cannot be read', () => {
		const changes = [
			...OURS.changes.map((c) => ({ ...c, was: undefined })),
			{ key: 'allowedCommands', was: undefined, value: ['make check'] } as const
		];
		const doc = page({ open: { ...OURS, base: undefined, changes } });
		for (const { key } of changes)
			expect(originOf(doc, key), key).toBe('changed in #7 main: not known');
		// a switch put back is said on or off, as nothing says the base branch has none
		expect(fieldOf(doc, 'verifier.enabled')?.hasAttribute('data-base')).toBe(false);
		expect(fieldOf(page({ open: OURS }), 'verifier.enabled')?.hasAttribute('data-base')).toBe(true);
	});

	it('draws the same names and values in words where nothing may be changed', () => {
		const doc = page({ away: true });
		const row = rowOf(doc, 'limits.ticketUsd');
		expect(row?.querySelector('dt')?.textContent).toBe('Most a Ticket may cost limits.ticketUsd');
		expect(row?.querySelector('.set-value code')?.textContent).toBe('$10');
		expect(row?.textContent).toContain('read-only here');
		expect(rowOf(doc, 'review.enabled')?.querySelector('.set-value code')?.textContent).toBe('off');
	});

	it('says when the Code host could not be asked, and that it shows what it last read', () => {
		const never = page({ unasked: { why: 'GitHub is down' } });
		expect(partOf(never)?.querySelector('.set-blocked')?.textContent).toContain(
			'could not ask the Code host whether a settings pull request is open'
		);
		expect(partOf(never)?.textContent).toContain('GitHub is down');
		// too slow gives no words
		const seen = page({ open: OURS, unasked: {} });
		expect(partOf(seen)?.querySelector('.set-blocked')?.textContent).toContain(
			'as it last read it'
		);
		expect(partOf(seen)?.querySelector('.set-fault')).toBeNull();
		expect(partOf(page())?.querySelector('.set-blocked')).toBeNull();
	});

	it('says after a merge that the fields hold old values, and to pull and restart only once', () => {
		const text = partOf(page({ merged: [PULL] }))?.textContent ?? '';
		expect(text).toContain('Pull before you change one again');
		expect(text).not.toContain('Once it is merged');
	});

	it('says on its tab, seen from Your settings, that a pull request is open or merged and not in use', () => {
		const note = (repo?: Partial<RepoState>) =>
			page(repo).querySelector('[data-tab="repo-settings"] [data-set-note]')?.textContent;
		expect(note()).toBe('');
		expect(note({ open: OURS })).toBe('#7 open');
		expect(note({ open: { kind: 'theirs', pull: PULL } })).toBe('#7 open');
		expect(note({ merged: [PULL] })).toBe('merged, not in use yet');
	});

	it('promises no change and no save where the page allows none', () => {
		const scope = (repo: Partial<RepoState>) =>
			page(repo).querySelector(`${PART} .set-scope`)?.textContent;
		expect(scope({})).toContain('Save opens a draft pull request');
		for (const repo of [
			{ open: { kind: 'theirs', pull: PULL } },
			{ away: true },
			{ saves: false }
		] as const)
			expect(scope(repo)).not.toContain('Save');
		// a page that opens no pull request says how to change them by hand
		expect(scope({ saves: false })).toContain('edit it and commit');
		for (const open of [OURS, { kind: 'theirs', pull: PULL }] as const)
			expect(partOf(page({ open, away: true }))?.textContent).not.toMatch(
				/change Repo settings here again|add to it/
			);
	});

	it('says why a value with a line break has no field', () => {
		writeFactory({ ...FACTORY, setup: 'npm ci\nnpm run build' });
		expect(rowOf(page(), 'setup')?.textContent).toContain('It has a line break');
	});

	it('suggests values for Model and Effort', () => {
		const doc = page();
		for (const key of ['model', 'effort']) {
			const list = fieldOf(doc, key)?.getAttribute('list') ?? '';
			expect(doc.getElementById(list)?.querySelectorAll('option').length, key).toBeGreaterThan(2);
		}
	});
});

const PORT = 4545;
const NAME = 'box.tail1.ts.net';
const HERE = { host: `127.0.0.1:${String(PORT)}`, origin: `http://127.0.0.1:${String(PORT)}` };
const CHANGE = { changes: { check: { was: 'npm test', value: 'npm run check' } } };
const MOVED: RepoSave = { kind: 'moved', base: 'main', keys: ['check'], pull: null };

// one post, the save behind it answering `saved` or failing with it, and what reached that save
async function post(
	body: unknown,
	saved: RepoSave | Error = OPENED,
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
		expect(doc.querySelector('[data-set-saved]')?.textContent).toContain(
			'Saved your change to Check in a draft'
		);
	});

	it('says a saved change is not on the pull request’s list when its body could not be changed', async () => {
		const unlisted = 'GitHub is down';
		const { status, body } = await post(CHANGE, { ...OPENED, kind: 'added', unlisted });
		expect(status).toBe(200);
		expect(body.part).toContain('Its list of changes is not up to date: GitHub is down.');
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
		const { status, body } = await post(CHANGE, MOVED);
		expect(status).toBe(409);
		expect(body.why).toContain('main has another value than this page for Check');
		expect(body.why).toContain('Pull main into this checkout first');
		// on the open pull request there is nothing to pull
		const open = await post(CHANGE, { ...MOVED, pull: PULL });
		expect(open.status).toBe(409);
		expect(open.body.why).toContain('the open pull request has another value');
		expect(open.body.why).not.toContain('Pull main');
	});

	it('answers 409 once someone else pushed, while one is being opened, and for a broken base', async () => {
		const theirs = await post(CHANGE, { kind: 'theirs', pull: PULL });
		expect(theirs.status).toBe(409);
		expect(theirs.body.why).toContain('someone else pushed');
		expect(theirs.body.url).toBe(PULL.url);
		expect(theirs.body.reload).toBe(true);
		const busy = await post(CHANGE, { kind: 'busy' });
		expect(busy.status).toBe(409);
		expect(busy.body.why).toContain('Press Save again');
		expect(busy.body.reload).toBeUndefined();
		const broken = await post(CHANGE, { kind: 'broken', base: 'main', why: 'no such key' });
		expect(broken.status).toBe(409);
		expect(broken.body.why).toContain('no such key');
		expect(broken.body.reload).toBeUndefined();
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
	function open(saved: RepoSave | Error = OPENED, repo?: Partial<RepoState>) {
		const window = new Window({
			url: `http://127.0.0.1:${String(PORT)}${SETTINGS_PATH}`,
			settings: { enableJavaScriptEvaluation: true }
		});
		windows.push(window);
		const doc = window.document;
		doc.body.innerHTML = page(repo).querySelector('main')?.innerHTML ?? '';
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

	it('posts each value beside the one the page showed, then links to the pull request over its values, which the next save starts from', async () => {
		const p = open();
		p.type('check', 'npm run check');
		p.type('limits.ticketUsd', '');
		p.flip('review.enabled');
		p.flip('verifier.enabled');
		p.save();
		await vi.waitFor(() => expect(p.find('[data-set-saved]').textContent).toContain('#7'));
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
		expect(p.doc.activeElement).toBe(p.find('[data-set-saved]'));
		expect(p.doc.querySelector('[data-tab="repo-settings"] [data-set-note]')?.textContent).toBe(
			'#7 open'
		);
		// what is saved is no change the browser asks about, and one typed after it is
		const asks = () => {
			const leave = new p.window.Event('beforeunload', { cancelable: true });
			p.window.dispatchEvent(leave);
			return leave.defaultPrevented;
		};
		expect(asks()).toBe(false);
		expect(p.field('check').value).toBe('make check');
		p.type('check', 'make all');
		expect(p.changes()).toEqual(['Check make check → make all']);
		expect(asks()).toBe(true);
		p.save();
		await vi.waitFor(() => expect(p.sent).toHaveLength(2));
		expect(p.sent[1]?.body).toEqual({
			changes: { check: { was: 'make check', value: 'make all' } }
		});
	});

	it('keeps what was typed while a save ran, as a change not saved yet', async () => {
		const p = open();
		p.type('check', 'npm run check');
		p.type('limits.ticketUsd', '15');
		p.save();
		p.type('check', 'make all');
		p.type('setup', 'npm ci');
		await vi.waitFor(() => expect(p.find('[data-set-saved]').textContent).toContain('#7'));
		expect(p.field('check').value).toBe('make all');
		expect(p.field('setup').value).toBe('npm ci');
		expect(p.changes()).toEqual(['Check make check → make all', 'Setup none → npm ci']);
	});

	it('discards the changes not saved, and then has no button for it', () => {
		const p = open();
		expect(p.find('[data-set-discard]').hidden).toBe(true);
		p.type('check', 'npm run check');
		p.flip('publish');
		p.find('[data-set-discard]').click();
		expect(p.changes()).toEqual([]);
		expect(p.field('check').value).toBe('npm test');
		expect(p.find('[data-set-discard]').hidden).toBe(true);
		expect(p.doc.activeElement).toBe(p.find('[data-set-save]'));
	});

	it('sets a command in the change list as code, and keeps its box to one line', () => {
		const p = open();
		p.type('check', 'npm ci\nnpm test');
		p.type('allowedCommands', 'npm test\nnpm run a, b');
		expect(p.field('check').value).toBe('npm ci npm test');
		const codes = [...p.doc.querySelectorAll(`${PART} [data-set-changes] code`)];
		expect(codes.map((c) => c.textContent)).toEqual([
			'npm test',
			'npm ci npm test',
			'npm run a, b',
			'npm run lint'
		]);
	});

	it('refuses a cleared Check at the press, and posts nothing', () => {
		const p = open();
		p.type('check', '');
		p.save();
		expect(p.sent).toEqual([]);
		expect(p.said()).toBe('No pull request was opened: give Check a value');
		expect(p.find(`#${p.field('check').id}-wrong`).textContent).toBe(
			'Name the command that checks the work.'
		);
		expect(p.doc.activeElement).toBe(p.field('check'));
	});

	it('takes a switch the pull request added out again when it is put back, and says what a second save came to', async () => {
		const p = open({ kind: 'theirs', pull: PULL }, { open: OURS });
		p.flip('verifier.enabled');
		// the base branch sets this one, so the file goes on saying it in words
		p.flip('review.enabled');
		expect(p.changes()).toEqual(['Verifier on → off (default)', 'Review off → on']);
		p.save();
		await vi.waitFor(() =>
			expect(p.said()).toContain('Nothing was saved: someone else pushed to the settings pull')
		);
		expect(p.sent[0]?.body).toEqual({
			changes: {
				'verifier.enabled': { was: true, value: null },
				'review.enabled': { was: false, value: true }
			}
		});
		expect(p.find('[data-set-reload]').hidden).toBe(false);
		expect(p.find('[data-set-said] a').getAttribute('href')).toBe(PULL.url);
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
		const moved = open(MOVED);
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

	it('says so when the Code host fails as the page is drawn', async () => {
		const codeHost = new FakeCodeHost();
		codeHost.openPulls = () => Promise.reject(new Error('GitHub is down'));
		ui = await startUi({
			root,
			port: 0,
			env: { ...process.env, ...env() },
			repoSettings: () => Promise.resolve(codeHost)
		});
		const got = await fetch(`http://127.0.0.1:${String(ui.port)}${SETTINGS_PATH}`);
		const line = partOf(documentOf(await got.text()))?.querySelector('.set-blocked');
		expect(line?.textContent).toContain('could not ask the Code host');
	});

	it('is drawn as the pull requests last stood when the Code host does not answer in time', async () => {
		const codeHost = new FakeCodeHost();
		const answers = codeHost.openPulls.bind(codeHost);
		const never = () => new Promise<never>(() => undefined);
		codeHost.openPulls = never;
		const start = () =>
			startUi({
				root,
				port: 0,
				env: { ...process.env, ...env() },
				repoSettings: () => Promise.resolve(codeHost),
				settingsWaitMs: 200
			});
		const get = async (at: Ui) => {
			const got = await fetch(`http://127.0.0.1:${String(at.port)}${SETTINGS_PATH}`);
			return documentOf(await got.text());
		};
		// never read: the form, and no words of a fault, as there was none
		ui = await start();
		const first = await get(ui);
		expect(partOf(first)?.textContent).toContain(
			'could not ask the Code host whether a settings pull request is open'
		);
		expect(partOf(first)?.querySelector('.set-fault')).toBeNull();
		expect(fieldsOf(first)).toContain('check');
		await ui.close();

		// read once, then silent: the pull request it knew of stays linked
		codeHost.openPulls = answers;
		const head = 'nightjar-settings/20261030-080000-abcd';
		await codeHost.push('/dev/settings', head);
		await codeHost.createDraft({ title: 'Change Repo settings', head, base: 'main', body: '' });
		const again = await start();
		ui = again;
		await vi.waitFor(
			async () => {
				const read = partOf(await get(again));
				expect(read?.querySelector('[data-set-pull]')).not.toBeNull();
				expect(read?.textContent).not.toContain('could not ask the Code host');
			},
			{ timeout: 4000 }
		);
		codeHost.openPulls = never;
		const last = partOf(await get(again));
		expect(last?.querySelector('[data-set-pull]')).not.toBeNull();
		expect(last?.textContent).toContain('as it last read it');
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
