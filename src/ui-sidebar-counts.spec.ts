// The counts of the sidebar of `nightjar ui`: Today's Your move and the Fleet's to look at, as the page and each event draw them, and as a page of its own shows them as of its request.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MORPH_SCRIPT } from './browser-script.js';
import { ownLogin } from './fakes/login.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { fileLogbook } from './logbook.js';
import { readLogbook } from './logbook-reader.js';
import { readFactory } from './status-reader.js';
import { StatusFile } from './status.js';
import {
	logbookPage,
	noSessionPage,
	renderPanels,
	sessionPage,
	startUi,
	workflowPage,
	workflowsPage,
	type SideCounts,
	type Ui
} from './ui.js';
import { linksFor, NO_LINKS } from './ui-links.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();
let root: string;
let ui: Ui | null;
let windows: Window[];
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-ui-side-counts-'));
	ui = null;
	windows = [];
	// placeholder repo names only: scripts/leak-check.ts rejects a real one
	writeFileSync(
		join(root, 'factory.json'),
		JSON.stringify({
			tracker: { type: 'github', repo: 'o/app' },
			codeHost: { type: 'github', repo: 'o/app' },
			check: 'npm test',
			allowedCommands: ['npm test']
		})
	);
});
afterEach(async () => {
	await ui?.close();
	await Promise.all(windows.map((w) => w.happyDOM.close()));
	rmSync(root, { recursive: true, force: true });
});

const t = (minute: number) => new Date(Date.UTC(2026, 9, 30, 9, minute)).toISOString();
const at = new Date(Date.UTC(2026, 9, 30, 12, 0));

// A Feature whose latest Build failed 3 hours before `at`, so it is in the Fleet's failed count and needs the person
function failedBuild(feature: string) {
	fileLogbook(root).write({
		at: t(0),
		feature,
		kind: 'buildStarted',
		by: 'go',
		branch: `factory/${feature}`,
		base: 'main',
		workflow: null
	});
	fileLogbook(root).write({
		at: t(5),
		feature,
		kind: 'fault',
		place: 'while building',
		why: 'no',
		passing: false
	});
}

const status = () =>
	new StatusFile({
		path: join(root, '.factory', 'status.json'),
		spend: fileSpend(ledgerPath(root)),
		now: () => at,
		pid: 42,
		dailyUsd: 8
	});

// A run that says one Feature failed: it waits on the person
function waitingOnYou() {
	const file = status();
	file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
	file.happened({ kind: 'failed', feature: '270', why: 'check red' });
}

const panelsNow = () =>
	renderPanels(
		root,
		readFactory(root, { now: () => at, alive: () => true }),
		NO_LINKS,
		undefined,
		false,
		undefined,
		undefined,
		{ repos: [], now: at }
	);

// the markup in a document of its own, whose slots a spec reads as a browser does
function documentOf(markup: string) {
	const window = new Window();
	windows.push(window);
	window.document.body.innerHTML = markup;
	return window.document;
}

// The counts part of what an event carries: after the top, before the main
const partOf = (panels: string) => panels.split('<!--main-->')[0]?.split('<!--side-->')[1] ?? '';

// each slot of a count: what a screen reader hears of it and what a sighted person sees of it
function slotOf(markup: string, key: 'today' | 'fleet') {
	const slot = documentOf(markup).querySelector(`[data-count="${key}"]`);
	if (slot === null) return null;
	return {
		heard: slot.querySelector('.sr')?.textContent ?? null,
		seen: slot.querySelector('.cnt')?.textContent ?? null,
		hidden: slot.querySelector('.cnt')?.getAttribute('aria-hidden') ?? null,
		mark: slot.querySelector('.cnt i')?.getAttribute('class') ?? null,
		empty: slot.innerHTML === ''
	};
}

// the numbers the page already shows: the run header's Your move, Today's band, and the Fleet's health strip
const headerMoves = (panels: string) =>
	/your move<\/span> <b data-moves="(\d+)">/.exec(panels)?.[1];
const bandMoves = (panels: string) =>
	/<h2 id="band-yours">Your move<\/h2><i class="tally">(\d+)<\/i>/.exec(panels)?.[1];
const stripNeed = (panels: string) =>
	/data-stat="lookat"[^>]*><span>to look at<\/span> <b>(?:<i[^>]*><\/i>)?(\d+)<\/b>/.exec(
		panels
	)?.[1];

describe('the counts of the sidebar, as an event draws them', () => {
	it('count Today by the Your move number the run header and Today’s band show, with the amber diamond and words for a screen reader', () => {
		waitingOnYou();
		const panels = panelsNow();
		const moves = headerMoves(panels);
		expect(Number(moves)).toBeGreaterThan(0);
		expect(bandMoves(panels)).toBe(moves);
		expect(slotOf(partOf(panels), 'today')).toEqual({
			heard: `, ${String(moves)} waiting on you`,
			seen: moves,
			hidden: 'true',
			mark: 'held-mark',
			empty: false
		});
	});

	it('count the Fleet by the to look at number the health strip shows, as a plain number without Today’s amber diamond, with words for a screen reader and the same words as its tooltip', () => {
		failedBuild('8');
		const panels = panelsNow();
		const need = stripNeed(panels);
		expect(need).toBe('1');
		expect(slotOf(partOf(panels), 'fleet')).toEqual({
			heard: ', 1 to look at',
			seen: '1',
			hidden: 'true',
			mark: null,
			empty: false
		});
		// each count says what it counts on hover, and the Fleet's is Muted, so Today's and the Fleet's side by side are told apart
		expect(partOf(panels)).toContain(
			'<span class="cnt plain" aria-hidden="true" title="1 to look at">'
		);
	});

	it('count nothing where there is nothing to count: the slots stay, empty, with no mark and no number', () => {
		const panels = panelsNow();
		expect(headerMoves(panels)).toBe('0');
		expect(stripNeed(panels)).toBe('0');
		expect(partOf(panels).trim()).toBe(
			'<span data-count="today"></span><span data-count="fleet"></span><span data-count="run" hidden></span>'
		);
	});

	it('send the counts as a part of their own, after the run header and before the content, so no other part holds a slot', () => {
		failedBuild('8');
		const panels = panelsNow();
		const [top = '', main = ''] = panels.split('<!--main-->');
		expect(top.split('<!--side-->')).toHaveLength(2);
		expect(top.split('<!--side-->')[0]).not.toContain('data-count');
		expect(main).not.toContain('data-count');
		expect(main).not.toContain('<!--side-->');
	});
});

describe('the counts of the sidebar, on a page of its own', () => {
	const links = () => linksFor(root, null);
	const COUNTS: SideCounts = { moves: 3, look: 2 };
	const nav = (page: string) => /<nav class="side"[^>]*>.*?<\/nav>/s.exec(page)?.[0] ?? '';

	it('name each count on its entry for a screen reader, as the entry’s words and then the count', () => {
		const side = nav(noSessionPage('s-404', links(), COUNTS));
		expect(slotOf(side, 'today')).toMatchObject({ heard: ', 3 waiting on you', seen: '3' });
		expect(slotOf(side, 'fleet')).toMatchObject({ heard: ', 2 to look at', seen: '2' });
		// the counts sit on the Today and Fleet entries, whose words come first
		expect(side).toMatch(/<a href="\/#today" data-view="today">Today<span data-count="today">/);
		expect(side).toMatch(/<a href="\/#fleet" data-view="fleet">Fleet<span data-count="fleet">/);
		expect(side).not.toMatch(/data-view="(board|table|overview|measures)">[^<]*<span data-count/);
	});

	it('show both counts on a Logbook, a Session, the Workflows and a Workflow, each as it was given', async () => {
		const read = readFactory(root, { alive: () => true });
		const pages = {
			logbook: logbookPage(
				readLogbook(root, '1'),
				read,
				links(),
				undefined,
				undefined,
				undefined,
				undefined,
				undefined,
				COUNTS
			),
			ended: sessionPage({ id: 's-1', runs: [], lines: [], transcript: [] }, links(), {
				counts: COUNTS
			}),
			none: noSessionPage('s-404', links(), COUNTS),
			workflows: await workflowsPage(root, links(), COUNTS),
			missing: (await workflowPage(root, 'no-such', links(), COUNTS)).page
		};
		for (const [name, page] of Object.entries(pages)) {
			const side = nav(page);
			expect(slotOf(side, 'today')?.seen, name).toBe('3');
			expect(slotOf(side, 'fleet')?.seen, name).toBe('2');
		}
	});

	it('mark in the foot whether the run builds, with nothing to see or hear', () => {
		const slot = (counts: SideCounts) =>
			/<span data-count="run" hidden>(.*?)<\/span>/.exec(
				nav(noSessionPage('s-404', links(), counts))
			)?.[1];
		expect(slot({ ...COUNTS, building: true })).toBe('<i data-building></i>');
		expect(slot({ ...COUNTS, building: false })).toBe('');
		expect(slot(COUNTS)).toBe('');
	});

	it('show no count on a page that was given none', () => {
		const side = nav(noSessionPage('s-404', links()));
		expect(slotOf(side, 'today')?.empty).toBe(true);
		expect(slotOf(side, 'fleet')?.empty).toBe(true);
	});
});

describe('nightjar ui serving the counts of the sidebar', () => {
	const get = async (path: string) => {
		ui ??= await startUi({ root, port: 0, now: () => at, alive: () => true, env: {} });
		const got = await fetch(`http://127.0.0.1:${String(ui.port)}${path}`);
		return got.text();
	};
	const nav = (page: string) => /<nav class="side"[^>]*>.*?<\/nav>/s.exec(page)?.[0] ?? '';

	// the next server-sent event of a stream, as the panels it carries
	async function nextPanels(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<string> {
		// an update comes in as many reads as the gzip was cut into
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

	it('draws the page’s sidebar with the same counts as its Today band and Fleet strip', async () => {
		waitingOnYou();
		failedBuild('8');
		const page = await get('/');
		const side = nav(page);
		expect(slotOf(side, 'today')?.seen).toBe(headerMoves(page));
		expect(slotOf(side, 'fleet')?.seen).toBe(stripNeed(page));
		expect(slotOf(side, 'fleet')?.seen).toBe('1');
	});

	it('shows both counts as of the request on a Logbook, a Session’s page and the Workflows', async () => {
		failedBuild('8');
		const home = nav(await get('/'));
		expect(slotOf(home, 'fleet')?.seen).toBe('1');
		for (const path of ['/features/8', '/sessions/s-404', '/workflows', '/workflows/no-such']) {
			const side = nav(await get(path));
			expect(slotOf(side, 'fleet')?.seen, path).toBe('1');
			expect(slotOf(side, 'today')?.seen, path).toBe(slotOf(home, 'today')?.seen);
		}
	});

	it('carries Today’s new count in the event that follows a Feature starting to wait', async () => {
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		await get('/');
		const events = await fetch(`http://127.0.0.1:${String(ui?.port)}/events`);
		const reader = events.body?.getReader();
		if (reader === undefined) throw new Error('no event stream');
		const first = await nextPanels(reader);
		expect(slotOf(partOf(first), 'today')?.empty).toBe(true);
		file.happened({ kind: 'failed', feature: '12', why: 'check red' });
		const swapped = await nextPanels(reader);
		expect(slotOf(partOf(swapped), 'today')).toMatchObject({
			heard: `, ${String(headerMoves(swapped))} waiting on you`
		});
		expect(Number(headerMoves(swapped))).toBeGreaterThan(0);
		await reader.cancel();
	});

	it('has the page script replace the counts and nothing else of the sidebar: the entries are the elements they were, and the current one stays current', async () => {
		const page = await get('/');
		// the page in a real DOM, its scripts run as a browser runs them, Idiomorph among them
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
		// happy-dom runs each script in a scope of its own, where a browser shares one, so the page's Idiomorph goes on the window as a browser has it
		const morph: unknown = window.eval(`${MORPH_SCRIPT.source};Idiomorph`);
		Object.assign(window, { EventSource, Idiomorph: morph });
		const doc = window.document;
		doc.write(page);
		const today = doc.querySelector('a[data-view="today"]');
		const fleet = doc.querySelector('a[data-view="fleet"]');
		const workflows = doc.querySelector('.side-pages a');
		expect(today?.querySelector('[data-count="today"]')?.innerHTML).toBe('');
		// the server's next drawing, with a Feature waiting and one failed
		waitingOnYou();
		failedBuild('8');
		const events = await fetch(`http://127.0.0.1:${String(ui?.port)}/events`);
		const reader = events.body?.getReader();
		if (reader === undefined) throw new Error('no event stream');
		const drawn = await nextPanels(reader);
		await reader.cancel();
		message?.({ data: JSON.stringify(drawn) });
		expect(today?.querySelector('[data-count="today"] .cnt')?.textContent).toBe(headerMoves(drawn));
		expect(today?.querySelector('[data-count="today"] .sr')?.textContent).toBe(
			`, ${String(headerMoves(drawn))} waiting on you`
		);
		expect(fleet?.querySelector('[data-count="fleet"] .cnt')?.textContent).toBe('1');
		// the entries are the elements they were, and Today is still the current page
		expect(doc.querySelector('a[data-view="today"]')).toBe(today);
		expect(doc.querySelector('a[data-view="fleet"]')).toBe(fleet);
		expect(doc.querySelector('.side-pages a')).toBe(workflows);
		expect(today?.getAttribute('aria-current')).toBe('page');
		expect(fleet?.getAttribute('aria-current')).toBeNull();
		// the scrolling region is still named for the view, not for its count
		expect(doc.getElementById('scroll')?.getAttribute('aria-label')).toBe('Today');
		// an event with the counts gone again empties the slots
		const quiet = drawn.replace(
			partOf(drawn),
			'<span data-count="today"></span><span data-count="fleet"></span><span data-count="run" hidden></span>'
		);
		message?.({ data: JSON.stringify(quiet) });
		expect(today?.querySelector('[data-count="today"]')?.innerHTML).toBe('');
		expect(doc.querySelector('a[data-view="today"]')).toBe(today);
	});
});
