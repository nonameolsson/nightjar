import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ownLogin } from './fakes/login.js';
import { readLogbook } from './logbook-reader.js';
import { readFactory } from './status-reader.js';
import {
	logbookPage,
	noSessionPage,
	sessionPage,
	startUi,
	type Ui,
	workflowPage,
	workflowsPage
} from './ui.js';
import { linksFor, NO_LINKS } from './ui-links.js';
import { STYLE } from './ui-style.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();
let root: string;
let ui: Ui | null;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-ui-sidebar-'));
	ui = null;
	// placeholder repo names only: scripts/leak-check.ts rejects a real one
	writeFileSync(
		join(root, 'factory.json'),
		JSON.stringify({
			tracker: { type: 'github', repo: 'o/app' },
			codeHost: { type: 'github', repo: 'o/app' },
			check: 'npm test',
			allowedCommands: ['npm test'],
			workflows: { design: { prompt: 'Design it.' } },
			defaultWorkflow: 'design'
		})
	);
});
afterEach(async () => {
	await ui?.close();
	rmSync(root, { recursive: true, force: true });
});

const get = async (path: string) => {
	ui ??= await startUi({ root, port: 0, env: {} });
	const got = await fetch(`http://127.0.0.1:${String(ui.port)}${path}`);
	return got.text();
};

// the sidebar a page draws, whole
const sideOf = (page: string) => /<nav class="side"[^>]*>.*?<\/nav>/s.exec(page)?.[0] ?? '';
// each entry's words, in the order a person tabs through them, without what only a screen reader hears
const entries = (nav: string) =>
	[...nav.matchAll(/<a [^>]*>([^<]*)/g)].map((m) => (m[1] ?? '').trim());
const hrefs = (nav: string) => [...nav.matchAll(/<a [^>]*href="([^"]*)"/g)].map((m) => m[1]);
const current = (nav: string) =>
	[...nav.matchAll(/<a [^>]*aria-current="page"[^>]*>([^<]*)/g)].map((m) => m[1]);

const VIEWS = ['Today', 'Board', 'Table', 'Overview', 'Fleet', 'Measures', 'Survey', 'Shortlist'];
const HASHES = VIEWS.map((v) => `#${v.toLowerCase()}`);
const EMPTY_SESSION = { id: 's-1', runs: [], lines: [], transcript: [] };

// every page of its own, drawn as the server draws it for its route
const detailPages = async () => {
	const links = linksFor(root, null);
	const missing = await workflowPage(root, 'no-such', links);
	expect(missing.status).toBe(404);
	return {
		logbook: logbookPage(readLogbook(root, '1'), readFactory(root, { alive: () => true }), links),
		ended: sessionPage(EMPTY_SESSION, links),
		live: sessionPage(EMPTY_SESSION, links, { live: true }),
		none: noSessionPage('s-404', links),
		workflows: await workflowsPage(root, links),
		workflow: (await workflowPage(root, 'design', links)).page,
		missing: missing.page
	};
};

describe('the sidebar of nightjar ui', () => {
	it('holds the mark, the views, Workflows, the Changelog and Settings, then the Tracker and Pull requests, in one nav landmark', async () => {
		const page = await get('/');
		expect(page.match(/<nav\b/g)).toHaveLength(1);
		const nav = sideOf(page);
		expect(nav).toMatch(
			/^<nav class="side" aria-label="Views and pages"><p class="mark">nightjar<\/p>/
		);
		expect(entries(nav)).toEqual([
			...VIEWS,
			...VIEWS,
			'Workflows',
			'Changelog',
			'Settings',
			'Try the factory',
			'Tracker',
			'Pull requests'
		]);
	});

	it('opens the factory from one line at its foot, on every page, and has no view of that name', async () => {
		const nav = sideOf((await detailPages()).logbook);
		expect(nav.split('<div class="side-foot">')[1]).toMatch(
			/^<ul aria-label="To try"><li><a class="side-factory" href="\/factory">Try the factory<\/a>/
		);
		expect(nav.match(/href="\/factory"/g)).toHaveLength(1);
		expect(nav).not.toContain('data-view="factory"');
	});

	it('marks Today current on the page, each view linking to its own hash', async () => {
		const nav = sideOf(await get('/'));
		// once in the compact bar and once in the list, one of the two shown at any width
		expect(current(nav)).toEqual(['Today', 'Today']);
		expect(hrefs(nav).slice(0, 2 * VIEWS.length)).toEqual([...HASHES, ...HASHES]);
	});

	it('draws the same sidebar on every page of its own, but for the entry it marks', async () => {
		const pages = await detailPages();
		const plain = (page: string) => sideOf(page).replace(' aria-current="page"', '');
		for (const [name, page] of Object.entries(pages)) {
			expect(plain(page), name).toBe(plain(pages.logbook));
			expect(page.match(/<nav class="side"/g), name).toHaveLength(1);
		}
		// the page's own sidebar, as a page of its own links to it and with none of its entries current
		const fromPage = sideOf(await get('/'))
			.replaceAll(' data-on="true" aria-current="page"', '')
			.replaceAll('href="#', 'href="/#');
		expect(plain(pages.logbook)).toBe(fromPage);
	});

	it('links each view from a page of its own to the page with its hash', async () => {
		const nav = sideOf((await detailPages()).logbook);
		expect(hrefs(nav).slice(0, VIEWS.length)).toEqual(HASHES.map((h) => `/${h}`));
	});

	it('marks Workflows current on the Workflow pages and their 404, and nothing on a Logbook or a Session', async () => {
		const pages = await detailPages();
		for (const name of ['workflows', 'workflow', 'missing'] as const)
			expect(current(sideOf(pages[name])), name).toEqual(['Workflows']);
		for (const name of ['logbook', 'ended', 'live', 'none'] as const)
			expect(current(sideOf(pages[name])), name).toEqual([]);
	});

	it('has no way back to the Board, no All Workflows and no Open elsewhere nav on any page', async () => {
		const pages = { ...(await detailPages()), page: await get('/') };
		for (const [name, page] of Object.entries(pages)) {
			expect(page, name).not.toContain('Back to the Board');
			expect(page, name).not.toContain('All Workflows');
			expect(page, name).not.toContain('Open elsewhere');
		}
	});

	it('marks the Tracker and Pull requests as leaving the page, and leaves them out for a run with no link to them', () => {
		const nav = sideOf(noSessionPage('s-1', linksFor(root, null)));
		expect(nav).toContain(
			'<a class="away" href="https://github.com/o/app/issues" target="_blank" rel="noreferrer noopener" title="Open the Features and Tickets on GitHub">Tracker<span class="sr"> (opens in a new tab)</span></a>'
		);
		expect(nav).toMatch(/<a class="away" [^>]*target="_blank"[^>]*>Pull requests<span class="sr">/);
		const bare = sideOf(noSessionPage('s-1', NO_LINKS));
		expect(entries(bare)).toEqual([
			...VIEWS,
			...VIEWS,
			'Workflows',
			'Changelog',
			'Settings',
			'Try the factory'
		]);
		expect(bare).not.toContain('Elsewhere');
	});

	it('keeps the skip link first, jumping to the panels past the sidebar', async () => {
		for (const page of [(await detailPages()).logbook, await get('/')]) {
			const body = page.split('<body>')[1] ?? '';
			expect(body.trimStart()).toMatch(/^<a class="skip" href="#panels">/);
			expect(body.indexOf('<nav class="side"')).toBeLessThan(body.indexOf('id="panels"'));
		}
	});

	it('holds no button but the compact bar’s More and the look and theme switches, and no fold, so only the window’s width changes its shape', async () => {
		const nav = sideOf(await get('/'));
		// More opens the list as a sheet below 1100px, and is not drawn on a wide window
		expect(nav).toContain(
			'<button type="button" class="side-menu" popovertarget="side-in">More</button><div class="side-in" id="side-in" popover>'
		);
		expect(STYLE).toContain('.side ul.side-quick, .side-menu { display: none; }');
		// the two switches' buttons are the only others: Quiet, Dusk and Dusk 2, then System, Light and Dark, the first of each pressed until the browser says otherwise
		expect(
			[...nav.matchAll(/<button\b[^>]*data-[^>]*>/g)].map(
				([b]) => /data-(?:look|theme)-set="(\w+)"/.exec(b)?.[1]
			)
		).toEqual(['quiet', 'dusk', 'dusk2', 'system', 'light', 'dark']);
		expect(nav).toContain('<div class="theme look" role="group" aria-label="Look">');
		expect(nav).toContain('data-look-set="quiet" aria-pressed="true">Quiet</button>');
		expect(nav).toContain('data-look-set="dusk" aria-pressed="false">Dusk</button>');
		expect(nav).toContain('data-look-set="dusk2" aria-pressed="false">Dusk 2</button>');
		expect(nav).toContain('<div class="theme" role="group" aria-label="Theme">');
		expect(nav).toContain('data-theme-set="system" aria-pressed="true"');
		expect(nav).not.toContain('aria-expanded');
		// the sidebar itself is flat; only More's sheet, which lies over the page, has a shadow
		expect(STYLE).not.toMatch(
			/\.side(?!-in\[popover\]:popover-open)[^{]*\{[^}]*box-shadow: (?!none)/
		);
	});

	it('is a 232px column on the Canvas beside the content panel, a top bar below 1100px that keeps the views it has room for, and stays in sight when the page scrolls whole', () => {
		expect(STYLE).toMatch(/^body \{[^}]*grid-template-columns: 232px minmax\(0, 1fr\);/m);
		expect(STYLE).toMatch(/^\.side \{ background: var\(--canvas\);/m);
		// the content is one panel inset on the Canvas, its head and its scroll its two parts
		expect(STYLE).toMatch(/^#top, \.pagebar \{[^}]*border-radius: 12px 12px 0 0;/m);
		expect(STYLE).toMatch(/^#scroll \{[^}]*border-radius: 0 0 12px 12px;/m);
		const bar = STYLE.split('@media (max-width: 1099px) {')[1]?.split('\n}')[0] ?? '';
		expect(bar).toContain('grid-template-columns: minmax(0, 1fr);');
		expect(bar).toMatch(/\.side \{[^}]*flex-direction: row;/);
		expect(bar).toMatch(/\.side ul\.side-quick \{[^}]*flex-direction: row;/);
		// as many as fit, the first ones first: never a row cut at its edge. Seven at most, and More marks itself for the one it leaves out
		expect(bar).toContain('.side-quick li:nth-child(n + 8) { display: none; }');
		expect(bar).toMatch(
			/\.side:has\(\.side-quick li:nth-child\(n \+ 8\) \[aria-current="page"\]\) \.side-menu \{/
		);
		for (const [width, first] of [
			[900, 6],
			[679, 4],
			[479, 3],
			[399, 2]
		] as const)
			expect(STYLE).toMatch(
				new RegExp(
					`@media \\(max-width: ${String(width)}px\\) \\{[^@]*\\.side-quick li:nth-child\\(n \\+ ${String(first)}\\) \\{ display: none; \\}`
				)
			);
		// Dusk 2's words are wider, so its bar gives each view up sooner
		for (const [width, first] of [
			[1039, 6],
			[819, 4],
			[549, 3],
			[459, 2]
		] as const)
			expect(STYLE).toMatch(
				new RegExp(
					`@media \\(max-width: ${String(width)}px\\) \\{[^@]*\\[data-look="dusk2"\\] \\.side-quick li:nth-child\\(n \\+ ${String(first)}\\) \\{ display: none; \\}`
				)
			);
		// and on the narrowest phones its mark drops its word for Today
		expect(STYLE).toMatch(
			/@media \(max-width: 359px\) \{\s*\[data-look="dusk2"\] \.side:has\(\.side-quick\) \.mark \{ font-size: 0; gap: 0; \}/
		);
		expect(bar).not.toContain('flex-wrap: wrap');
		const flow = STYLE.split('@media (max-height: 480px), (max-width: 400px) {')[1]?.split(
			'\n}'
		)[0];
		expect(flow).toContain('body { height: auto; overflow: visible; }');
		expect(flow).toContain('.side { align-self: start; position: sticky; top: 0; z-index: 10; }');
		// the current entry on the sidebar's grey, or on a wash of its own place's hue where it has one, its words in Ink
		expect(STYLE).toContain(
			'.side a[aria-current="page"] { background: var(--side-on); color: var(--ink); font-weight: 500; }'
		);
		expect(STYLE).toContain(
			'.side :is(a[data-view], .side-pages a)[aria-current="page"] { background: color-mix(in oklab, var(--nav) var(--nav-wash), var(--canvas)); }'
		);
	});
});

// Each place's icon and hue, wherever the place is named (DESIGN.md, the Drawn Icon Rule)
describe('the places of nightjar ui', () => {
	const PLACES = [...HASHES.map((h) => h.slice(1)), 'workflows', 'tracker', 'pull'];

	it('names the open view in the run header, its icon on a wash of its hue, one head a view, shown only for the open one', async () => {
		const page = await get('/');
		const heads = [
			...page.matchAll(
				/<span class="view-head" data-place="(\w+)"><i aria-hidden="true"><\/i>([^<]*)<\/span>/g
			)
		];
		expect(heads.map((m) => m[1])).toEqual(PLACES.slice(0, VIEWS.length));
		expect(heads.map((m) => m[2])).toEqual(VIEWS);
		// they are the page's one h1, with the repo beside it
		expect(page.match(/<h1>/g)).toHaveLength(1);
		expect(page).toMatch(/<header><h1><span class="view-head".*?<\/h1> <span class="repo">/);
		expect(STYLE).toMatch(/^\.view-head \{[^}]*display: none;/m);
		expect(STYLE).toContain('body:has(#panels[data-view="fleet"]) .view-head[data-place="fleet"]');
	});

	it('starts a trail at its place, and marks a link to a pull request or to the Tracker as that place', async () => {
		const pages = await detailPages();
		expect(pages.logbook).toContain('<li><a href="/#board" data-place="board">Board</a></li>');
		expect(pages.workflow).toContain(
			'<li><a href="/workflows" data-place="workflows">Workflows</a></li>'
		);
		const board = await get('/');
		for (const m of board.matchAll(/<a class="act ext[^"]*"[^>]*>(Open pull request|Answer)<\/a>/g))
			expect(m[0]).toMatch(m[1] === 'Answer' ? /data-place="tracker">/ : /data-place="pull">/);
	});
});
