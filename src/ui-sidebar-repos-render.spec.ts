// The Repos section of the sidebar, drawn without the server (no port): the counts part of an event over several repos, and the section on a page of its own given those counts. src/ui-sidebar-repos.spec.ts runs the same over HTTP.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { styleOf } from './fakes/page-style.js';
import { html } from './html.js';
import { fileLogbook } from './logbook.js';
import { readFactory } from './status-reader.js';
import { noSessionPage, renderPanels, type SideCounts } from './ui.js';
import { NO_LINKS } from './ui-links.js';

// placeholder repo names only: scripts/leak-check.ts rejects a real one
const HOME = 'contoso/Fabrikam/app';
const API = 'contoso/Fabrikam/api';
const WEB = 'contoso/Fabrikam/web';
const BILLING = 'contoso/Fabrikam/billing';
const GONE = 'contoso/Fabrikam/gone';

const at = new Date(2026, 9, 30, 12, 0);
const ago = (m: number) => new Date(at.getTime() - m * 60_000).toISOString();
const made: string[] = [];
const windows: Window[] = [];
afterEach(async () => {
	for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
	await Promise.all(windows.splice(0).map((w) => w.happyDOM.close()));
});

function repo(): string {
	const root = mkdtempSync(join(tmpdir(), 'nightjar-side-repos-render-'));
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

// a Feature whose latest Build Failed in the last day, so it needs the person
function failed(root: string, feature: string) {
	const book = fileLogbook(root);
	book.write({
		at: ago(60),
		feature,
		kind: 'buildStarted',
		by: 'go',
		branch: `factory/${feature}`,
		base: 'main',
		workflow: null
	});
	book.write({
		at: ago(50),
		feature,
		kind: 'fault',
		place: 'while building',
		why: 'out of budget',
		passing: false
	});
}

const documentOf = (markup: string) => {
	const window = new Window();
	windows.push(window);
	window.document.body.innerHTML = markup;
	return window.document;
};

describe('the repos’ counts an event carries, drawn without the server', () => {
	// Five repos: the Home repo (app) and api with nothing to do, web with two Failed Features, billing with one, and gone, whose folder is gone from disk
	function part() {
		const [app, api, web, billing, gone] = [repo(), repo(), repo(), repo(), repo()];
		failed(web, '10');
		failed(web, '11');
		failed(billing, '20');
		rmSync(gone, { recursive: true, force: true });
		const panels = renderPanels(
			app,
			readFactory(app, { now: () => at, alive: () => true }),
			NO_LINKS,
			undefined,
			false,
			undefined,
			undefined,
			{
				repos: [
					{ name: HOME, root: app },
					{ name: API, root: api },
					{ name: WEB, root: web },
					{ name: BILLING, root: billing },
					{ name: GONE, root: gone }
				],
				now: at
			}
		);
		return {
			panels,
			gone,
			slots: [
				...documentOf(
					panels.split('<!--main-->')[0]?.split('<!--side-->')[1] ?? ''
				).querySelectorAll('[data-count^="repo:"]')
			]
		};
	}

	it('give the Home repo first, then the others by to-look-at count, highest first, then by name', () => {
		expect(part().slots.map((s) => s.getAttribute('data-count'))).toEqual(
			[HOME, WEB, BILLING, API, GONE].map((r) => `repo:${r}`)
		);
	});

	it('count each repo’s Features to look at, which add up to the health strip’s to-look-at, and leave a repo with none empty', () => {
		const { panels, slots } = part();
		const by = new Map(
			slots.map((s) => [
				s.getAttribute('data-count') ?? '',
				{
					heard: s.querySelector('.sr')?.textContent ?? null,
					seen: s.querySelector('.cnt')?.textContent ?? null,
					mark: s.querySelector('.cnt i')?.getAttribute('class') ?? null,
					empty: s.innerHTML === ''
				}
			])
		);
		expect(by.get(`repo:${WEB}`)).toEqual({
			heard: ', 2 to look at',
			seen: '2',
			mark: null,
			empty: false
		});
		expect(by.get(`repo:${BILLING}`)).toMatchObject({ heard: ', 1 to look at', seen: '1' });
		expect(by.get(`repo:${HOME}`)?.empty).toBe(true);
		expect(by.get(`repo:${API}`)?.empty).toBe(true);
		expect(
			/data-stat="lookat"[^>]*><span>[^<]*<\/span> <b>(?:<i[^>]*><\/i>)?([^<]*)<\/b>/.exec(
				panels
			)?.[1]
		).toBe('3');
	});

	it('say a repo that is gone from disk is missing, in the words of the Fleet’s note, on its mark and to a screen reader', () => {
		const { panels, gone, slots } = part();
		const said = `is missing: its folder ${gone} is gone from disk, so only its Queue is listed`;
		expect(panels).toContain(`<code>${GONE}</code> ${said.replace(gone, `<code>${gone}</code>`)}`);
		const slot = slots.find((s) => s.getAttribute('data-count') === `repo:${GONE}`);
		expect(slot?.querySelector('.sr')?.textContent).toBe(`, ${said}`);
		expect(slot?.querySelector('.cnt')?.getAttribute('title')).toBe(said);
		expect(slot?.querySelector('.cnt')?.getAttribute('aria-hidden')).toBe('true');
		expect(slot?.querySelector('.cnt i')?.getAttribute('class')).toBe('held-mark');
	});
});

describe('the Repos section on a page of its own', () => {
	const counts = (repos: SideCounts['repos']): SideCounts => ({ moves: 0, look: 0, repos });
	const side = (page: string) =>
		documentOf(/<nav class="side"[^>]*>.*?<\/nav>/s.exec(page)?.[0] ?? '');

	it('is left out with no repos or one', () => {
		for (const repos of [undefined, [], [{ name: HOME, look: 3, why: null }]]) {
			const nav = side(noSessionPage('s-1', NO_LINKS, counts(repos)));
			expect(nav.querySelector('.side-repos')).toBeNull();
			expect(nav.querySelector('[data-side-repos]')).toBeNull();
			expect(nav.body.textContent).not.toContain('Repos');
		}
	});

	it('lists each repo between Views and Pages as a link to the Fleet with the repo in the URL, and as an option of a select', () => {
		const html = noSessionPage(
			's-1',
			NO_LINKS,
			counts([
				{ name: HOME, look: 0, why: null },
				{ name: WEB, look: 2, why: null }
			])
		);
		const nav = side(html);
		expect(html.indexOf('id="views"')).toBeLessThan(html.indexOf('id="side-repos"'));
		expect(html.indexOf('id="side-repos"')).toBeLessThan(html.indexOf('class="side-pages"'));
		const links = [...nav.querySelectorAll('.side-repos a')];
		expect(links.map((a) => a.getAttribute('href'))).toEqual([
			`/?repo=${encodeURIComponent(HOME)}#fleet`,
			`/?repo=${encodeURIComponent(WEB)}#fleet`
		]);
		// the name is what follows the last slash; the full name is in the text and on the title
		expect(links[1]?.querySelector('.side-name')?.textContent).toBe(WEB);
		expect(links[1]?.getAttribute('title')).toBe(WEB);
		expect(links[1]?.querySelector('[data-count] .sr')?.textContent).toBe(', 2 to look at');
		const select = nav.querySelector('select[data-side-repos]');
		expect(select?.getAttribute('aria-label')).toBe('Repos');
		expect(
			[...(select?.querySelectorAll('option') ?? [])].map((o) => [
				o.getAttribute('value'),
				o.textContent
			])
		).toEqual([
			['', 'All repos'],
			[HOME, 'app'],
			[WEB, 'web (2 to look at)']
		]);
	});

	it('scrolls the list on its own, ahead of Views and Pages, and is a select below 1100px, the list itself under More', () => {
		const page = styleOf(noSessionPage('s-1', NO_LINKS, counts([])));
		expect(page).toMatch(/\.side-repos \{[^}]*overflow-y: auto;/);
		expect(page).toMatch(/\.side-in \{[^}]*min-height: 0;/);
		expect(page).toMatch(/\.side-pick \{ display: none; \}/);
		const phone = page.slice(page.indexOf('@media (max-width: 1099px)'));
		expect(phone).toMatch(/\.side-in\[popover\]:not\(:popover-open\) \{ display: none; \}/);
		expect(phone).toMatch(/\.side-pick \{[^}]*display: block;/);
	});

	it('puts the Fleet’s words for a repo it cannot read on its entry, in place of a count', () => {
		const nav = side(
			noSessionPage(
				's-1',
				NO_LINKS,
				counts([
					{ name: HOME, look: 0, why: null },
					{
						name: WEB,
						look: 0,
						why: html`is not fetched yet: the run fetches it when it builds there`
					}
				])
			)
		);
		const slot = nav.querySelector(`a[data-repo="${WEB}"] [data-count]`);
		expect(slot?.querySelector('.sr')?.textContent).toBe(
			', is not fetched yet: the run fetches it when it builds there'
		);
		expect(slot?.querySelector('.cnt i')?.getAttribute('class')).toBe('held-mark');
	});

	it('leaves no shared part off a name with no slash', () => {
		const nav = side(
			noSessionPage(
				's-1',
				NO_LINKS,
				counts([
					{ name: 'solo', look: 0, why: null },
					{ name: 'other', look: 0, why: null }
				])
			)
		);
		expect(nav.querySelector('a[data-repo="solo"] .side-org')?.textContent).toBe('');
		expect(nav.querySelector('a[data-repo="solo"] .side-name')?.textContent).toBe('solo');
	});
});
