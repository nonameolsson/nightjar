// The Repos section of the sidebar of `nightjar ui`: the run's repos as the Fleet reads them, each with its to-look-at count, each opening the Fleet filtered to it. Temporary .factory/ folders, one per repo, and a fake Tracker, as the page serves it over HTTP, with the page's script run in a real DOM.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { styleOf } from './fakes/page-style.js';
import { browserScript, MORPH_SCRIPT } from './browser-script.js';
import { runInStandIn } from './fakes/browser.js';
import { FakeTracker } from './fakes/tracker.js';
import { ownLogin } from './fakes/login.js';
import { fileLogbook } from './logbook.js';
import { repoLine } from './repo-line.js';
import type { RecordedRepo } from './repo-record.js';
import { startUi, type Ui } from './ui.js';
import { readUpcoming } from './ui-tracker.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();

// placeholder repo names only: scripts/leak-check.ts rejects a real one
const HOME = 'contoso/Fabrikam/app';
const API = 'contoso/Fabrikam/api';
const WEB = 'contoso/Fabrikam/web';
const BILLING = 'contoso/Fabrikam/billing';
const CACHE = 'contoso/Fabrikam/cache';

// noon on the machine's own day, so a Build an hour before is on the same local day whatever the zone
const at = new Date(2026, 9, 30, 12, 0);
const ago = (minutes: number) => new Date(at.getTime() - minutes * 60_000).toISOString();

let made: string[];
let ui: Ui | null;
let windows: Window[];
beforeEach(() => {
	made = [];
	ui = null;
	windows = [];
});
afterEach(async () => {
	await ui?.close();
	await Promise.all(windows.map((w) => w.happyDOM.close()));
	for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

// a repo's folder with its own factory.json and a .factory/ for the page to watch
function repo(): string {
	const root = mkdtempSync(join(tmpdir(), 'nightjar-side-repos-'));
	made.push(root);
	writeFileSync(
		join(root, 'factory.json'),
		JSON.stringify({
			tracker: { type: 'github', repo: 'o/app' },
			codeHost: { type: 'github', repo: 'o/app' },
			check: 'npm run check',
			allowedCommands: ['npm run check']
		})
	);
	mkdirSync(join(root, '.factory'));
	return root;
}

// a Build begun `minutes` ago whose Feature then failed: its latest Build is Failed, so it needs the person
function failed(root: string, feature: string, minutes = 60) {
	const book = fileLogbook(root);
	book.write({
		at: ago(minutes),
		feature,
		kind: 'buildStarted',
		by: 'go',
		branch: `factory/${feature}`,
		base: 'main',
		workflow: null
	});
	book.write({
		at: ago(minutes - 10),
		feature,
		kind: 'fault',
		place: 'while building Ticket #3',
		why: 'out of budget',
		passing: false
	});
}

// a Build a Pause ended, which needs nobody and is still in play on the Fleet (one that opened its draft has left it; a Stopped one waits on the person, as a Stop puts needs a person on)
function paused(root: string, feature: string) {
	const book = fileLogbook(root);
	book.write({
		at: ago(90),
		feature,
		kind: 'buildStarted',
		by: 'go',
		branch: `factory/${feature}`,
		base: 'main',
		workflow: null
	});
	book.write({
		at: ago(80),
		feature,
		kind: 'paused',
		why: 'the daily cap'
	});
}

const open = async (
	repos: readonly RecordedRepo[],
	extra: Partial<Parameters<typeof startUi>[0]> = {}
) => {
	const home = repos[0];
	if (home === undefined) throw new Error('the Home repo comes first');
	ui = await startUi({
		root: home.root,
		port: 0,
		now: () => at,
		alive: () => true,
		every: () => () => {},
		repos: () => repos,
		env: {},
		...extra
	});
	return ui;
};
const get = async (path = '/') =>
	(await fetch(`http://127.0.0.1:${String(ui?.port)}${path}`)).text();

// The Fleet over five repos: the Home repo (app) with a draft and no need, web with two Failed Features, billing and cache with one each, api with a draft and no need
async function five() {
	const [app, api, web, billing, cache] = [repo(), repo(), repo(), repo(), repo()];
	paused(app, '1');
	paused(api, '40');
	failed(web, '10');
	failed(web, '11');
	failed(billing, '20');
	failed(cache, '30');
	await open([
		{ name: HOME, root: app },
		{ name: API, root: api },
		{ name: WEB, root: web },
		{ name: BILLING, root: billing },
		{ name: CACHE, root: cache }
	]);
	return { app, api, web, billing, cache };
}

// the markup in a document of its own, whose slots a spec reads as a browser does
function documentOf(markup: string) {
	const window = new Window();
	windows.push(window);
	window.document.body.innerHTML = markup;
	return window.document;
}
const nav = (page: string) => /<nav class="side"[^>]*>.*?<\/nav>/s.exec(page)?.[0] ?? '';

// each repo entry of the section, in order: its link, its name, and what its slot says to a screen reader and shows
function entries(page: string) {
	return [...documentOf(nav(page)).querySelectorAll('.side-repos li')].map((li) => {
		const link = li.querySelector('a');
		const slot = li.querySelector('[data-count]');
		return {
			repo: link?.getAttribute('data-repo') ?? '',
			href: link?.getAttribute('href') ?? '',
			name: li.querySelector('.side-name')?.textContent ?? '',
			heard: slot?.querySelector('.sr')?.textContent ?? null,
			seen: slot?.querySelector('.cnt')?.textContent ?? null,
			hidden: slot?.querySelector('.cnt')?.getAttribute('aria-hidden') ?? null,
			mark: slot?.querySelector('.cnt i')?.getAttribute('class') ?? null,
			title: slot?.querySelector('.cnt')?.getAttribute('title') ?? null,
			empty: slot?.innerHTML === ''
		};
	});
}
// the next server-sent event of a stream, as the panels it carries
async function nextPanels(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<string> {
	// a large event arrives in several chunks: read until its blank line ends it
	const decoder = new TextDecoder();
	let text = '';
	while (!text.endsWith('\n\n')) {
		const { value, done } = await reader.read();
		if (done) break;
		text += decoder.decode(value, { stream: true });
	}
	expect(text).toMatch(/^data: /);
	const panels: unknown = JSON.parse(text.slice('data: '.length));
	if (typeof panels !== 'string') throw new Error('an event carries its panels as text');
	return panels;
}
const stat = (page: string, name: string) =>
	new RegExp(`data-stat="${name}"[^>]*><span>[^<]*</span> <b>(?:<i[^>]*></i>)?([^<]*)</b>`).exec(
		page
	)?.[1];

describe('the Repos section of the sidebar', () => {
	it('is not there when the run builds in one repo', async () => {
		const app = repo();
		failed(app, '1');
		await open([{ name: HOME, root: app }]);
		const side = nav(await get('/'));
		expect(side).not.toContain('Repos');
		expect(side).not.toContain('side-repos');
		expect(side).not.toContain('data-side-repos');
		// the views and the pages are there as ever
		expect(side).toContain('Views');
		expect(side).toContain('Workflows');
	});

	it('lists the Home repo first, then the others by to-look-at count, highest first, then by name', async () => {
		await five();
		const page = await get('/');
		expect(entries(page).map((e) => e.repo)).toEqual([HOME, WEB, BILLING, CACHE, API]);
		// between Views and Pages
		const side = nav(page);
		expect(side.indexOf('id="views"')).toBeLessThan(side.indexOf('id="side-repos"'));
		expect(side.indexOf('id="side-repos"')).toBeLessThan(side.indexOf('class="side-pages"'));
	});

	it('lists a repo built in from two folders once, with the count of both, and opens each Feature’s Logbook from the folder that holds it', async () => {
		const [app, checkout, clone] = [repo(), repo(), repo()];
		paused(app, '1');
		failed(checkout, '10');
		failed(clone, '11');
		await open([
			{ name: HOME, root: app },
			{ name: WEB, root: checkout },
			{ name: WEB, root: clone }
		]);
		const page = await get('/');
		expect(entries(page).map((e) => [e.repo, e.seen])).toEqual([
			[HOME, null],
			[WEB, '2']
		]);
		// the compact bar's select and the Fleet hold it once too
		const doc = documentOf(page);
		const of = (sel: string, attr: string) =>
			[...doc.querySelectorAll(sel)].map((e) => e.getAttribute(attr));
		expect(of('.side-pick option', 'value')).toEqual(['', HOME, WEB]);
		expect(of('.shelf', 'data-shelf').sort()).toEqual([HOME, WEB].sort());
		expect(page).toContain('across 2 repos');
		for (const id of ['10', '11'])
			expect(await get(`/features/${id}?repo=${encodeURIComponent(WEB)}`)).toContain(
				`factory/${id}`
			);
	});

	it('shows each repo’s to-look-at count, which adds up to the health strip’s, as a plain number as the Fleet’s, with words for a screen reader, and nothing at zero', async () => {
		await five();
		const page = await get('/');
		const by = Object.fromEntries(entries(page).map((e) => [e.repo, e]));
		expect(by[WEB]).toMatchObject({
			heard: ', 2 to look at',
			seen: '2',
			hidden: 'true',
			mark: null
		});
		expect(by[BILLING]).toMatchObject({ heard: ', 1 to look at', seen: '1' });
		expect(by[CACHE]).toMatchObject({ heard: ', 1 to look at', seen: '1' });
		expect(by[HOME]?.empty).toBe(true);
		expect(by[API]?.empty).toBe(true);
		const total = entries(page).reduce((sum, e) => sum + Number(e.seen ?? 0), 0);
		expect(String(total)).toBe(stat(page, 'lookat'));
		expect(total).toBe(4);
	});

	it('names each repo by what follows the last slash, with its full name on the link and in the text', async () => {
		await five();
		const page = await get('/');
		const web = entries(page).find((e) => e.repo === WEB);
		expect(web?.name).toBe(WEB);
		const doc = documentOf(nav(page));
		expect(doc.querySelector(`.side-repos a[data-repo="${WEB}"] .side-org`)?.textContent).toBe(
			'contoso/Fabrikam/'
		);
		expect(doc.querySelector(`.side-repos a[data-repo="${WEB}"]`)?.getAttribute('title')).toBe(WEB);
	});

	it('links each repo to the Fleet with that repo in the URL', async () => {
		await five();
		const page = await get('/');
		expect(entries(page).map((e) => e.href)).toEqual(
			[HOME, WEB, BILLING, CACHE, API].map((r) => `/?repo=${encodeURIComponent(r)}#fleet`)
		);
		// the address with a repo is the page
		const asked = await fetch(
			`http://127.0.0.1:${String(ui?.port)}/?repo=${encodeURIComponent(WEB)}`
		);
		expect(asked.status).toBe(200);
		expect(await asked.text()).toContain('class="side-repos"');
	});

	it('says a repo is missing or not fetched yet on its entry, in the words the Fleet uses', async () => {
		const [app, api] = [repo(), repo()];
		rmSync(api, { recursive: true, force: true });
		const mine = new FakeTracker('ann', () => at);
		mine.add({
			id: '31',
			title: 'First in web',
			body: repoLine(WEB),
			assignees: ['ann'],
			signals: ['go']
		});
		await open(
			[
				{ name: HOME, root: app },
				{ name: API, root: api }
			],
			{ tracker: () => readUpcoming({ tracker: mine, person: 'ann' }, () => at) }
		);
		await vi.waitFor(async () => {
			expect(await get('/')).toContain('data-problem="unfetched"');
		});
		const page = await get('/');
		const by = Object.fromEntries(entries(page).map((e) => [e.repo, e]));
		// the Fleet's own note says the same
		const missing = `is missing: its folder ${api} is gone from disk, so only its Queue is listed`;
		expect(page).toContain(`<code>${API}</code> is missing: its folder <code>${api}</code>`);
		expect(by[API]).toMatchObject({
			heard: `, ${missing}`,
			mark: 'held-mark',
			title: missing,
			hidden: 'true'
		});
		const unfetched = 'is not fetched yet: the run fetches it when it builds there';
		expect(by[WEB]).toMatchObject({ heard: `, ${unfetched}`, mark: 'held-mark', title: unfetched });
		expect(by[HOME]?.empty).toBe(true);
	});

	it('is a native select of All repos and each repo, in the same order, for the compact bar', async () => {
		await five();
		const side = documentOf(nav(await get('/')));
		const select = side.querySelector('select[data-side-repos]');
		expect(select?.getAttribute('aria-label')).toBe('Repos');
		expect(
			[...(select?.querySelectorAll('option') ?? [])].map((o) => [
				o.getAttribute('value'),
				o.textContent
			])
		).toEqual([
			['', 'All repos'],
			[HOME, 'app'],
			[WEB, 'web (2 to look at)'],
			[BILLING, 'billing (1 to look at)'],
			[CACHE, 'cache (1 to look at)'],
			[API, 'api']
		]);
	});

	it('shows the section on a Logbook and the Workflows as of the request', async () => {
		await five();
		for (const path of ['/features/1', '/workflows', '/sessions/s-404']) {
			const found = entries(await get(path));
			expect(
				found.map((e) => e.repo),
				path
			).toEqual([HOME, WEB, BILLING, CACHE, API]);
			expect(found.find((e) => e.repo === WEB)?.seen, path).toBe('2');
		}
	});

	it('scrolls a long list inside its own section, so the views and the pages stay in reach', async () => {
		await five();
		const style = styleOf(await get('/'));
		expect(style).toMatch(/\.side-repos \{[^}]*overflow-y: auto;/);
		expect(style).toMatch(/\.side-in \{[^}]*min-height: 0;/);
	});

	it('swaps the repos’ counts into the entries the page has, and the option each says them in, as an event brings them', async () => {
		const { app } = await five();
		const page = await get('/');
		const events = await fetch(`http://127.0.0.1:${String(ui?.port)}/events`);
		const reader = events.body?.getReader();
		if (reader === undefined) throw new Error('no event stream');
		const slotOf = (panels: string) => {
			const part = panels.split('<!--main-->')[0]?.split('<!--side-->')[1] ?? '';
			return documentOf(part).querySelector(`[data-count="repo:${HOME}"]`);
		};
		// the first event is the page as it was: the Home repo needs nobody
		expect(slotOf(await nextPanels(reader))?.innerHTML).toBe('');
		// a Feature of the Home repo fails: some event after it carries the repo's new count
		failed(app, '2', 30);
		let drawn = await nextPanels(reader);
		for (let n = 0; n < 8 && slotOf(drawn)?.innerHTML === ''; n += 1)
			drawn = await nextPanels(reader);
		await reader.cancel();
		expect(slotOf(drawn)?.querySelector('.sr')?.textContent).toBe(', 1 to look at');
		expect(slotOf(drawn)?.getAttribute('data-look')).toBe('1');

		// the page in a real DOM, its scripts run as a browser runs them
		const window = new Window({
			url: 'http://127.0.0.1/#today',
			settings: { enableJavaScriptEvaluation: true }
		});
		windows.push(window);
		let message: ((e: { data: string }) => void) | undefined;
		class EventSource {
			set onmessage(f: (e: { data: string }) => void) {
				message = f;
			}
		}
		const morph: unknown = window.eval(`${MORPH_SCRIPT.source};Idiomorph`);
		Object.assign(window, { EventSource, Idiomorph: morph });
		const doc = window.document;
		doc.write(page);
		const entry = doc.querySelector(`a[data-repo="${HOME}"]`);
		const option = doc.querySelector(`option[value="${HOME}"]`);
		expect(entry?.querySelector('[data-count]')?.innerHTML).toBe('');
		expect(option?.textContent).toBe('app');
		message?.({ data: JSON.stringify(drawn) });
		expect(entry?.querySelector('[data-count] .cnt')?.textContent).toBe('1');
		expect(entry?.querySelector('[data-count] .sr')?.textContent).toBe(', 1 to look at');
		expect(option?.textContent).toBe('app (1 to look at)');
		// the entry is the element it was
		expect(doc.querySelector(`a[data-repo="${HOME}"]`)).toBe(entry);
	});
});

// The page with the Repo filter and the sidebar's select, in a real DOM at an address, with the browser's stored choice for the Fleet
async function pageAt(address: string, stored: Record<string, unknown> | null) {
	const page = await get('/');
	const window = new Window({ url: address, settings: { enableJavaScriptEvaluation: true } });
	windows.push(window);
	// the page's events are not wanted here: the page is read as the server drew it
	class EventSource {
		onmessage: unknown = null;
	}
	const morph: unknown = window.eval(`${MORPH_SCRIPT.source};Idiomorph`);
	Object.assign(window, { EventSource, Idiomorph: morph });
	if (stored !== null) window.localStorage.setItem('nightjar-fleet', JSON.stringify(stored));
	window.document.write(page);
	const doc = window.document;
	const value = (selector: string) => {
		const el = doc.querySelector(selector);
		if (!(el instanceof window.HTMLSelectElement)) throw new Error(`no select ${selector}`);
		return el.value;
	};
	return {
		window,
		repoFilter: () => value('select[data-ffilter="repo"]'),
		sidebarSelect: () => value('select[data-side-repos]'),
		// the Fleet's lines that show, each as its repo and Feature, in name order
		shown: () =>
			[...doc.querySelectorAll('tr[data-fline]')]
				.filter((l) => !l.hasAttribute('hidden'))
				.map((l) => `${l.getAttribute('data-repo') ?? ''} ${l.getAttribute('data-feature') ?? ''}`)
				.sort(),
		// the choices the Fleet keeps in the browser
		kept: (): Record<string, unknown> | null => {
			const raw = window.localStorage.getItem('nightjar-fleet');
			const kept: unknown = raw === null ? null : JSON.parse(raw);
			return typeof kept === 'object' && kept !== null
				? Object.fromEntries(Object.entries(kept))
				: null;
		}
	};
}

describe('opening the Fleet with a repo in the URL', () => {
	const ASKED = `http://127.0.0.1/?repo=${encodeURIComponent(WEB)}#fleet`;

	it('shows only that repo’s rows, over a different choice kept in the browser, and keeps the new choice', async () => {
		await five();
		const s = await pageAt(ASKED, { repo: API });
		expect(s.repoFilter()).toBe(WEB);
		expect(s.shown()).toEqual([`${WEB} 10`, `${WEB} 11`]);
		expect(s.sidebarSelect()).toBe(WEB);
		expect(s.kept()).toMatchObject({ repo: WEB });
		// the address is the view again, so a reload does not set the menu over a later choice
		expect(s.window.location.search).toBe('');
		expect(s.window.location.hash).toBe('#fleet');
		// the next visit with no repo in the address starts from the kept choice
		const again = await pageAt('http://127.0.0.1/#fleet', s.kept());
		expect(again.repoFilter()).toBe(WEB);
		expect(again.shown()).toEqual([`${WEB} 10`, `${WEB} 11`]);
	});

	it('takes the repo over no stored choice at all', async () => {
		await five();
		const s = await pageAt(ASKED, null);
		expect(s.shown()).toEqual([`${WEB} 10`, `${WEB} 11`]);
		expect(s.kept()).toMatchObject({ repo: WEB });
	});

	it('shows every repo for `?repo=` alone, whatever was kept', async () => {
		await five();
		const s = await pageAt('http://127.0.0.1/?repo=#fleet', { repo: API });
		expect(s.repoFilter()).toBe('');
		expect(s.sidebarSelect()).toBe('');
		expect(s.shown()).toHaveLength(6);
		expect(s.kept()).toMatchObject({ repo: '' });
	});

	it('drops a repo the Fleet does not list, as a stored one is, rather than show nothing', async () => {
		await five();
		const s = await pageAt(
			`http://127.0.0.1/?repo=${encodeURIComponent('contoso/Fabrikam/gone')}#fleet`,
			null
		);
		expect(s.repoFilter()).toBe('');
		expect(s.shown()).toHaveLength(6);
	});

	it('keeps the stored choice when the address names no repo', async () => {
		await five();
		const s = await pageAt('http://127.0.0.1/#fleet', { repo: API });
		expect(s.repoFilter()).toBe(API);
		expect(s.shown()).toEqual([`${API} 40`]);
		expect(s.sidebarSelect()).toBe(API);
	});
});

describe('the sidebar’s select', () => {
	// the script of a page of its own over a stand-in page, which records the address it is sent to
	it('opens the Fleet of the repo chosen, or of all repos, on a page of its own', () => {
		class Select {
			dataset: Record<string, string | undefined> = { sideRepos: '' };
			value = '';
		}
		const location = { href: '' };
		let onChange: ((e: { target: unknown }) => void) | undefined;
		runInStandIn(browserScript('shell').source, {
			HTMLSelectElement: Select,
			location,
			matchMedia: () => ({ matches: false, addEventListener: () => {} }),
			document: {
				getElementById: () => null,
				createElement: () => ({}),
				addEventListener: (type: string, f: (e: { target: unknown }) => void) => {
					if (type === 'change') onChange = f;
				}
			}
		});
		const select = new Select();
		select.value = WEB;
		onChange?.({ target: select });
		expect(location.href).toBe(`/?repo=${encodeURIComponent(WEB)}#fleet`);
		select.value = '';
		onChange?.({ target: select });
		expect(location.href).toBe('/?repo=#fleet');
		// a menu that is not the sidebar's is left alone
		location.href = '';
		const other = new Select();
		other.dataset = {};
		onChange?.({ target: other });
		expect(location.href).toBe('');
	});
});
