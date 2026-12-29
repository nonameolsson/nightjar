// The docs site's browser test (`npm run site:test`): serves the built site-dist/ as GitHub Pages would (scripts/site/serve.ts) and drives it in Playwright's Chromium. Run after `npm run pictures -- --out site-dist/pictures` and `npm run site`; CI's `site` job and the deploy run it (.github/workflows/check.yml, site.yml). It needs a browser, so `npm run check` leaves it out, and Playwright loads only when it runs: the specs import the pure parts below.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import type { Browser, BrowserContext, BrowserContextOptions, Page } from 'playwright';
import { z } from 'zod';
import { ARTICLES, closesWithNext, INDEX, OUT } from './build.js';
import { SAMPLE, Samples, shortfalls } from './contrast.js';
import {
	plain,
	readArticle,
	readIndex,
	type Block,
	type Index
} from '../../src/handbook/reader.js';
import { CHANGELOG } from '../../src/handbook/handbook.js';
import { searchFor, type SearchEntry } from '../../src/handbook/search.js';
import { DOCS } from './home.js';
import { BASE, serveSite } from './serve.js';

// A page of the docs: its folder under site-dist/docs/ ('' for the index), its title, and the Markdown it is built from.
export interface SitePage {
	readonly folder: string;
	readonly title: string;
	readonly file: string;
}

// The Articles the index lists, in its order, each with the page the site builds for it. The Changelog it links is a page of its own, not an Article.
export function articlePages(index: Index): SitePage[] {
	return index.groups.flatMap((g) =>
		g.articles.flatMap((a) => {
			const file = posix.normalize(posix.join(ARTICLES, a.href));
			return file === CHANGELOG
				? []
				: [{ folder: posix.basename(file, '.md'), title: plain(a.title), file }];
		})
	);
}

// Every piece of text an Article's blocks hold, as the reader read it: what its page must show with JavaScript off. A picture's words are its alt text, so none.
export function blockTexts(blocks: readonly Block[]): string[] {
	return blocks
		.flatMap((b): string[] => {
			switch (b.kind) {
				case 'heading':
				case 'paragraph':
					return [plain(b.text)];
				case 'code':
					return [b.code];
				case 'list':
					return b.items.flatMap((item) => blockTexts(item.blocks));
				case 'quote':
					return blockTexts(b.blocks);
				case 'details':
					return [b.summary, ...blockTexts(b.blocks)];
				case 'table':
					return [...b.head, ...b.rows.flat()].map(plain);
				case 'image':
				case 'picture':
					return [];
			}
		})
		.filter((t) => t.trim() !== '');
}

// Every piece of text the start page shows of the index: its opening text, then each group's name and lines, a line's words after its link starting a sentence.
export function indexTexts(index: Index): string[] {
	const first = index.article.blocks.findIndex((b) => b.kind === 'heading');
	return [
		plain(index.article.title),
		...blockTexts(index.article.blocks.slice(0, first)),
		...index.groups.flatMap((g) => [
			g.name,
			...g.articles.flatMap((a) => {
				const when = plain(a.when);
				return [plain(a.title), when.charAt(0).toUpperCase() + when.slice(1)];
			})
		])
	].filter((t) => t !== '');
}

// Text as compared: every run of white space one space, as the browser lays it out.
export const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();

// A heading search can land on alone: no other entry has its words.
export function lonelyHeading(entries: readonly SearchEntry[]): SearchEntry | undefined {
	return entries.find(
		(e) =>
			e.kind === 'heading' &&
			entries.filter((o) => squash(o.text).toLowerCase() === squash(e.text).toLowerCase())
				.length === 1
	);
}

// Whether a request stays on the site's own origin; a `data:` or `blob:` address is the page's own.
export function local(url: string, origin: string): boolean {
	const { protocol, origin: at } = new URL(url);
	return protocol === 'data:' || protocol === 'blob:' || protocol === 'about:' || at === origin;
}

// every field `searchFor` reads, so the test ranks the entries as the dialog does: zod drops a field left out here, and a dropped `help`, `when` or `terms` changes the order
const SearchEntries = z.array(
	z.object({
		kind: z.enum(['title', 'heading']),
		text: z.string(),
		article: z.string(),
		url: z.string(),
		when: z.string().optional(),
		terms: z.array(z.string()).optional(),
		code: z.array(z.tuple([z.number(), z.number()])).optional(),
		help: z.boolean().optional()
	})
);

interface Site {
	readonly origin: string;
	readonly home: SitePage;
	readonly articles: readonly SitePage[];
	// a docs page's address: `url('run/')`
	readonly url: (path: string) => string;
	// an address from the site's root, where the showcase page is and the docs were
	readonly root: (path: string) => string;
	// a fresh browser context, whose requests off the origin are refused and kept in `left`
	readonly context: (options?: BrowserContextOptions) => Promise<BrowserContext>;
	readonly left: string[];
}

interface Check {
	readonly name: string;
	readonly run: (site: Site) => Promise<void>;
}

async function newPage(site: Site, options?: BrowserContextOptions): Promise<Page> {
	return (await site.context(options)).newPage();
}

// Waits until `ready` holds, for up to 5 seconds.
async function until(ready: () => Promise<boolean>, what: string): Promise<void> {
	const end = Date.now() + 5_000;
	while (!(await ready())) {
		if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
		await new Promise((done) => setTimeout(done, 50));
	}
}

// Opens ⌘K on the home page, types the entry's words, picks its result with the arrow keys, and checks that Enter lands on its anchor, in view.
async function searchTo(
	site: Site,
	entries: readonly SearchEntry[],
	target: SearchEntry
): Promise<void> {
	// the order the dialog lists them in: `searchFor` drops a question's words ("the") and lifts the Help group's lines, which `rank` alone does not
	const at = searchFor(entries, target.text, 30).hits.findIndex((h) => h.entry.url === target.url);
	assert.ok(at >= 0 && at < 30, `search ranks ${target.url} out of its 30 results`);
	const page = await newPage(site);
	await page.goto(site.url(''));
	await page.keyboard.press('ControlOrMeta+k');
	const dialog = page.locator('dialog.search-dialog');
	await dialog.waitFor({ state: 'visible' });
	await page.keyboard.type(target.text);
	const options = dialog.locator('li[role="option"]');
	await until(async () => (await options.count()) > at, `${String(at + 1)} results`);
	for (let k = 0; k < at; k++) await page.keyboard.press('ArrowDown');
	const chosen = dialog.locator('li[aria-selected="true"]');
	// the result's own text; its <small> draws the Article's title in a span of its own
	assert.equal(await chosen.locator(':scope > span').textContent(), target.text);
	assert.equal(await chosen.locator(':scope > small').textContent(), target.article);
	await page.keyboard.press('Enter');
	const landing = new URL(target.url, site.url('')).href;
	await page.waitForURL(landing);
	const anchor = decodeURIComponent(new URL(landing).hash.slice(1));
	const box = await page.locator(`[id="${anchor}"]`).boundingBox();
	const height = page.viewportSize()?.height ?? 0;
	assert.ok(box !== null && box.y >= 0 && box.y < height, `the heading #${anchor} is not in view`);
}

const CHECKS: readonly Check[] = [
	{
		name: 'the start page and the sidebar each open every Article in the index',
		run: async (site) => {
			const page = await newPage(site);
			await page.goto(site.url('changelog/'));
			for (const a of site.articles) {
				// from the page before, unfolding its group as a reader does
				const group = page.locator('.sidebar details').filter({
					has: page.getByRole('link', { name: a.title, exact: true, includeHidden: true })
				});
				if ((await group.getAttribute('open')) === null) await group.locator('summary').click();
				await group.getByRole('link', { name: a.title, exact: true }).click();
				await page.waitForURL(site.url(`${a.folder}/`));
				const current = await page.locator('.sidebar a[aria-current="page"]').textContent();
				assert.equal(current?.trim(), a.title, `${a.file}: the sidebar marks another page`);
				assert.equal(
					await page.locator('.sidebar a[aria-current="page"]').isVisible(),
					true,
					`${a.file}: its group is folded`
				);
				const title = await page.locator('main h1').textContent();
				assert.ok(title !== null && title.trim() !== '', `${a.file}: the page has no title`);
			}
			await page.goto(site.url(''));
			for (const a of site.articles) {
				const link = page.locator('main h3').getByRole('link', { name: a.title, exact: true });
				assert.equal(
					await link.getAttribute('href'),
					`${a.folder}/`,
					`${a.file}: on the start page`
				);
			}
		}
	},
	{
		name: '⌘K opens search, finds a heading, and Enter lands on it',
		run: async (site) => {
			const entries = SearchEntries.parse(
				JSON.parse(readFileSync(join(OUT, DOCS, 'search.json'), 'utf8'))
			);
			const target = lonelyHeading(entries);
			assert.ok(target !== undefined, 'search.json has no heading of its own words');
			await searchTo(site, entries, target);
		}
	},
	{
		name: 'the Changelog opens from the bar and the sidebar, ⌘K finds an entry by its name, and the entry is at its anchor',
		run: async (site) => {
			const page = await newPage(site);
			await page.goto(site.url(''));
			await page.locator('.top').getByRole('link', { name: 'Changelog', exact: true }).click();
			await page.waitForURL(site.url('changelog/'));
			await page.goto(site.url('install/'));
			await page.locator('.sidebar').getByRole('link', { name: 'Changelog', exact: true }).click();
			await page.waitForURL(site.url('changelog/'));
			assert.equal((await page.locator('main h1').textContent())?.trim(), 'Changelog');
			const entries = SearchEntries.parse(
				JSON.parse(readFileSync(join(OUT, DOCS, 'search.json'), 'utf8'))
			);
			const first = entries.find((e) => e.kind === 'heading' && e.article === 'Changelog');
			if (first === undefined) {
				// no entry yet: the page says so
				assert.match((await page.locator('main').textContent()) ?? '', /Nothing is listed/);
				return;
			}
			await searchTo(site, entries, first);
			await page.goto(site.url(first.url));
			const anchor = decodeURIComponent(new URL(site.url(first.url)).hash.slice(1));
			assert.equal(
				(await page.locator(`h3[id="${anchor}"]`).textContent())?.startsWith(first.text),
				true,
				`#${anchor} is not the heading of ${first.text}`
			);
			assert.equal(await page.locator('.kind').first().isVisible(), true, 'no kind tag shows');
		}
	},
	{
		name: 'the Search button shows once the script runs, says when nothing matches, and Escape returns focus to it',
		run: async (site) => {
			const off = await newPage(site, { javaScriptEnabled: false });
			await off.goto(site.url(''));
			assert.equal(
				await off.locator('.top .search-open').isVisible(),
				false,
				'the Search button shows with JavaScript off'
			);
			const page = await newPage(site);
			await page.goto(site.url(''));
			const button = page.locator('.top .search-open');
			await button.waitFor({ state: 'visible' });
			await button.click();
			const dialog = page.locator('dialog.search-dialog');
			await dialog.waitFor({ state: 'visible' });
			const typed = 'zzqxj nowhere';
			await page.keyboard.type(typed);
			const note = dialog.locator('p.note').first();
			await note.waitFor({ state: 'visible' });
			// it says Loading… until search.json is there
			await until(
				async () => (await note.textContent()) === `Nothing matches “${typed}”.`,
				'search to say nothing matches'
			);
			await dialog.getByRole('link', { name: 'Troubleshooting', exact: true }).waitFor();
			assert.equal(await dialog.locator('li[role="option"]').count(), 0);
			// the first Escape clears the field and keeps the dialog open; the next closes it
			await page.keyboard.press('Escape');
			assert.equal(await dialog.locator('input').inputValue(), '');
			assert.equal(await dialog.isVisible(), true, 'the first Escape closed the dialog');
			await page.keyboard.press('Escape');
			await dialog.waitFor({ state: 'hidden' });
			await until(
				// a string, as scripts/ is typed without the DOM
				async () =>
					(await page.evaluate(
						"document.activeElement !== null && document.activeElement.matches('.top .search-open')"
					)) === true,
				'focus to return to the Search button'
			);
		}
	},
	{
		name: 'at 390px wide search closes with its Close button',
		run: async (site) => {
			const page = await newPage(site, { viewport: { width: 390, height: 844 } });
			await page.goto(site.url('install/'));
			await page.locator('.top .search-open').click();
			const dialog = page.locator('dialog.search-dialog');
			await dialog.getByRole('button', { name: 'Close', exact: true }).click();
			await dialog.waitFor({ state: 'hidden' });
		}
	},
	{
		name: 'a long list of headings shows the entries of the section being read alone',
		run: async (site) => {
			const page = await newPage(site, { viewport: { width: 1280, height: 800 } });
			await page.goto(site.url('factory-json/#limits'));
			const entry = (name: string) => page.locator('.toc').getByRole('link', { name, exact: true });
			await entry('limits.ticketUsd').waitFor({ state: 'visible' });
			assert.equal(await entry('review.usd').isVisible(), false, 'another section is unfolded');
		}
	},
	{
		name: "a heading's link button points at its anchor",
		run: async (site) => {
			const page = await newPage(site);
			let clicked = false;
			for (const a of site.articles) {
				await page.goto(site.url(`${a.folder}/`));
				const headings = page.locator('.article :is(h2, h3)[id]');
				const count = await headings.count();
				for (let k = 0; k < count; k++) {
					const heading = headings.nth(k);
					const id = await heading.getAttribute('id');
					const href = await heading.locator('a.anchor').getAttribute('href');
					assert.equal(href, `#${id ?? ''}`, `${a.file}: the link of #${id ?? ''}`);
				}
				if (!clicked && count > 0) {
					const heading = headings.first();
					const id = (await heading.getAttribute('id')) ?? '';
					await heading.hover();
					await heading.locator('a.anchor').click();
					assert.equal(new URL(page.url()).hash, `#${id}`, `${a.file}: clicking #${id}`);
					clicked = true;
				}
			}
			assert.ok(clicked, 'no page has a heading');
		}
	},
	{
		name: 'at 390px wide the Contents button opens the list, and Escape closes it',
		run: async (site) => {
			const page = await newPage(site, { viewport: { width: 390, height: 844 } });
			const [first, second] = site.articles;
			assert.ok(first !== undefined && second !== undefined, 'the index lists under two Articles');
			await page.goto(site.url(`${first.folder}/`));
			assert.equal(await page.locator('.sidebar').isVisible(), false, 'the sidebar shows');
			const contents = page.locator('details.contents');
			await contents.locator(':scope > summary').click();
			assert.notEqual(await contents.getAttribute('open'), null, 'Contents did not open');
			await page.keyboard.press('Escape');
			assert.equal(await contents.getAttribute('open'), null, 'Escape left Contents open');
			await contents.locator(':scope > summary').click();
			const link = contents.getByRole('link', { name: second.title, exact: true });
			await link.waitFor({ state: 'visible' });
			await link.click();
			await page.waitForURL(site.url(`${second.folder}/`));
		}
	},
	{
		name: 'at 390px wide Tab stays out of the page the open Contents list covers, on the start page too, until the list closes or the window is wide',
		run: async (site) => {
			const page = await newPage(site, { viewport: { width: 390, height: 844 } });
			for (const path of ['', 'install/']) {
				await page.setViewportSize({ width: 390, height: 844 });
				await page.goto(site.url(path));
				const contents = page.locator('details.contents');
				await contents.locator(':scope > summary').click();
				await page.locator('main[inert]').waitFor({ state: 'attached' });
				for (let k = 0; k < 40; k++) {
					await page.keyboard.press('Tab');
					assert.equal(
						await page.evaluate("document.activeElement.closest('main, .board, .skip') === null"),
						true,
						`/${path}: Tab ${String(k + 1)} left the list for the page under it`
					);
				}
				await page.setViewportSize({ width: 1280, height: 844 });
				await page.locator('main:not([inert])').waitFor({ state: 'attached' });
				await page.setViewportSize({ width: 390, height: 844 });
				await page.locator('main[inert]').waitFor({ state: 'attached' });
				await page.keyboard.press('Escape');
				await page.locator('main:not([inert])').waitFor({ state: 'attached' });
			}
		}
	},
	{
		name: 'the bar holds its words whole at 390px with text at twice its size',
		run: async (site) => {
			const page = await newPage(site, { viewport: { width: 390, height: 844 } });
			await page.goto(site.url('install/'));
			await page.addStyleTag({ content: 'html { font-size: 200%; }' });
			const cut = await page.evaluate(`(() => {
				const top = document.querySelector('.top').getBoundingClientRect();
				return [...document.querySelectorAll('.bar .mark, .contents > summary, .bar .find')]
					.filter((e) => {
						const r = e.getBoundingClientRect();
						return r.top < top.top || r.bottom > top.bottom || r.right > innerWidth || r.height > 90;
					})
					.map((e) => e.textContent.trim());
			})()`);
			assert.deepEqual(cut, []);
		}
	},
	{
		name: 'only code and tables that scroll are tab stops, and each such table has its heading for a name',
		run: async (site) => {
			const page = await newPage(site, { viewport: { width: 390, height: 844 } });
			for (const a of site.articles) {
				await page.goto(site.url(`${a.folder}/`));
				await until(
					async () =>
						(await page.evaluate(
							"[...document.querySelectorAll('.code pre, .scroll')].every((e) => (e.scrollWidth > e.clientWidth) === e.hasAttribute('tabindex') && (!e.matches('[role=region]') || e.getAttribute('aria-label').length > 'Table: '.length))"
						)) === true,
					`${a.file}: its boxes to be tab stops only where they scroll`
				);
			}
		}
	},
	{
		name: "a term's definition shows on pointing, focus and a first tap, as a sheet on a phone, Escape hides it, and a term shown once is quieter",
		run: async (site) => {
			const page = await newPage(site);
			await page.goto(site.url(''));
			const term = page.locator('main a.term').first();
			const tip = page.locator('.term-tip');
			const id = (await term.getAttribute('aria-describedby')) ?? '';
			const definition = squash((await page.locator(`[id="${id}"]`).textContent()) ?? '');
			assert.ok(definition !== '', `the home page's first term has no definition #${id}`);
			await term.hover();
			await tip.waitFor({ state: 'visible' });
			assert.equal(squash((await tip.textContent()) ?? ''), definition);
			// it stays while the pointer moves onto it (WCAG 1.4.13)
			await tip.hover();
			await page.waitForTimeout(400);
			assert.equal(await tip.isVisible(), true, 'the definition hid as the pointer moved onto it');
			await page.keyboard.press('Escape');
			await tip.waitFor({ state: 'hidden' });
			await term.focus();
			await tip.waitFor({ state: 'visible' });
			await page.keyboard.press('Escape');
			await tip.waitFor({ state: 'hidden' });
			// a click goes to the definition on the dictionary's page
			const href = (await term.getAttribute('href')) ?? '';
			await term.click();
			await page.waitForURL(new URL(href, site.url('')).href);
			const anchor = new URL(page.url()).hash.slice(1);
			assert.equal(await page.locator(`li[id="${anchor}"]`).count(), 1, `no definition #${anchor}`);
			// back on the page, a term this browser has shown is quieter, so the new ones stand out
			await page.goBack();
			await page.waitForURL(site.url(''));
			await page.locator('main a.term.read').first().waitFor();
			assert.equal(
				await page.locator('main a.term').first().getAttribute('class'),
				'term read',
				'the term shown before is not quieter'
			);

			const touch = await newPage(site, {
				hasTouch: true,
				isMobile: true,
				viewport: { width: 390, height: 844 }
			});
			await touch.goto(site.url(''));
			const tapped = touch.locator('main a.term').first();
			await tapped.tap();
			const sheet = touch.locator('.term-tip');
			await sheet.waitFor({ state: 'visible' });
			assert.equal(touch.url(), site.url(''), 'the first tap left the page');
			// at 390px it stands at the window's foot, and says what a second tap does
			assert.match((await sheet.getAttribute('class')) ?? '', /\bterm-tip-sheet\b/);
			const box = await sheet.boundingBox();
			assert.ok(box !== null && box.y + box.height > 844 - 16, 'the sheet is not at the foot');
			assert.match((await sheet.textContent()) ?? '', /Tap the word again/);
			await tapped.tap();
			await touch.waitForURL(new URL(href, site.url('')).href);

			const off = await newPage(site, { javaScriptEnabled: false });
			await off.goto(site.url(''));
			assert.equal(await off.locator('.term-defs').isVisible(), false, 'the definitions show');
			await off.locator('main a.term').first().click();
			await off.waitForURL(new URL(href, site.url('')).href);
		}
	},
	{
		name: 'the Copy button copies a block of code, and shows only once the script runs',
		run: async (site) => {
			const off = await newPage(site, { javaScriptEnabled: false });
			await off.goto(site.url('install/'));
			assert.equal(await off.locator('.copy').first().isVisible(), false);
			const page = await newPage(site, { permissions: ['clipboard-read', 'clipboard-write'] });
			await page.goto(site.url('install/'));
			const box = page.locator('.code.file').first();
			await box.locator('.copy').click();
			await until(async () => (await box.locator('.copy').textContent()) === 'Copied', 'Copied');
			assert.equal(await page.locator('[role="status"]').textContent(), 'Copied');
			assert.equal(
				await page.evaluate('navigator.clipboard.readText()'),
				await box.locator('code').textContent()
			);
		}
	},
	{
		name: 'no page of the docs scrolls sideways, on a phone or a desktop',
		run: async (site) => {
			const wide: string[] = [];
			for (const width of [390, 768, 1280]) {
				const page = await newPage(site, { viewport: { width, height: 800 } });
				for (const path of ['', ...site.articles.map((a) => `${a.folder}/`), 'changelog/']) {
					await page.goto(site.url(path));
					if ((await page.evaluate('document.documentElement.scrollWidth <= innerWidth')) !== true)
						wide.push(`/${path} at ${String(width)}px`);
				}
			}
			assert.deepEqual(wide, []);
		}
	},
	{
		name: 'an unknown path serves 404.html',
		run: async (site) => {
			const page = await newPage(site);
			const response = await page.goto(site.url('no-such-page/'));
			assert.ok(response !== null, 'no response');
			assert.equal(response.status(), 404);
			assert.equal(await response.text(), readFileSync(join(OUT, '404.html'), 'utf8'));
			assert.equal(await page.locator('h1').textContent(), 'Page not found');
		}
	},
	{
		name: "a gone page's address lands where its facts went, by anchor, and with JavaScript off on its own target",
		run: async (site) => {
			const page = await newPage(site);
			await page.goto(site.url('going-further/#tune-the-review'));
			await page.waitForURL(site.url('configure/#review'));
			await page.goto(site.url('going-further/#no-such-heading'));
			await page.waitForURL(site.url('#go-further'));

			const off = await newPage(site, { javaScriptEnabled: false });
			await off.goto(site.url('going-further/#tune-the-review'));
			await off.waitForURL(site.url('#go-further'));
		}
	},
	{
		name: 'the showcase page is at the root, fits a phone, and plays its night to the draft',
		run: async (site) => {
			const page = await newPage(site, { viewport: { width: 390, height: 844 } });
			const faults: string[] = [];
			page.on('pageerror', (e) => faults.push(e.message));
			page.on('response', (r) => {
				if (r.status() >= 400) faults.push(`${String(r.status())} ${r.url()}`);
			});
			await page.goto(site.root(''));
			assert.match((await page.locator('h1').textContent()) ?? '', /night shift/);
			assert.equal(
				await page.evaluate('document.documentElement.scrollWidth <= innerWidth'),
				true,
				'the page scrolls sideways at 390px'
			);
			await page.locator('footer').scrollIntoViewIfNeeded();
			await page.locator('header[data-phase="night"]').waitFor({ state: 'attached' });
			await page
				.locator('header[data-phase="morning"]')
				.waitFor({ state: 'attached', timeout: 20_000 });
			assert.deepEqual(faults, []);
		}
	},
	{
		name: "the showcase page's night pauses and plays on, and with reduced motion shows the morning with no button",
		run: async (site) => {
			const page = await newPage(site, { viewport: { width: 1280, height: 900 } });
			await page.goto(site.root(''));
			const button = page.locator('#again');
			// by its whole name, as a screen reader says it: only its first word is drawn
			await page.getByRole('button', { name: 'Pause the night', exact: true }).waitFor();
			await button.click();
			await page.getByRole('button', { name: 'Play the night', exact: true }).waitFor();
			const held = await page.locator('#hour').textContent();
			await page.waitForTimeout(2000);
			assert.equal(await page.locator('#hour').textContent(), held);
			await button.click();
			await until(
				async () => (await page.locator('#hour').textContent()) !== held,
				'the night to go on'
			);

			const still = await newPage(site, { reducedMotion: 'reduce' });
			await still.goto(site.root(''));
			assert.equal(await still.locator('header').getAttribute('data-phase'), 'morning');
			assert.equal(await still.locator('#again').isVisible(), false);
		}
	},
	{
		name: "the showcase page's demo plays when it is in view, pauses, jumps to a step, and holds still with reduced motion",
		run: async (site) => {
			const page = await newPage(site, { viewport: { width: 1280, height: 900 } });
			await page.goto(site.root(''));
			const demo = page.locator('#demo');
			const toggle = page.locator('#demo-play');
			assert.equal(await toggle.textContent(), 'Play');
			await page.locator('#demo-stage').scrollIntoViewIfNeeded();
			await until(async () => (await toggle.textContent()) === 'Pause', 'the demo to play');
			await toggle.click();
			assert.equal(await toggle.textContent(), 'Play');
			await page.locator('#demo-reel li button').last().click();
			await page.getByText('Merged by you').waitFor({ state: 'visible' });
			await until(async () => (await toggle.textContent()) === 'Play again', 'the demo to end');
			assert.equal(await demo.getAttribute('data-phase'), 'morning');

			const still = await newPage(site, { reducedMotion: 'reduce' });
			await still.goto(site.root(''));
			await still.locator('#demo-stage').scrollIntoViewIfNeeded();
			await still.waitForTimeout(300);
			assert.equal(await still.locator('#demo-play').textContent(), 'Play');
			await still.locator('#demo-reel li button').nth(1).click();
			await still.locator('#demo-stage .tag').first().waitFor({ state: 'visible' });
			assert.equal(await still.locator('#demo-play').textContent(), 'Play');
		}
	},
	{
		name: "the showcase page's demo keeps its rows apart and its controls still, and plays a step tapped on a phone",
		run: async (site) => {
			const wide = await newPage(site, { viewport: { width: 1280, height: 900 } });
			await wide.goto(site.root(''));
			await wide.locator('#demo-stage').scrollIntoViewIfNeeded();
			await wide.getByText('Looks good, create it.').waitFor({ state: 'visible' });
			await wide.waitForTimeout(500);
			assert.deepEqual(
				await wide.evaluate(
					`[...document.querySelectorAll('.chat .tasks li')].map((li) => getComputedStyle(li).transform)`
				),
				['none', 'none', 'none'],
				'a task that shows is still held out of its place'
			);

			for (const viewport of [
				{ width: 390, height: 844 },
				{ width: 844, height: 330 }
			]) {
				const at = `${String(viewport.width)}x${String(viewport.height)}`;
				const phone = await newPage(site, { viewport, hasTouch: true, isMobile: true });
				await phone.goto(site.root(''));
				// the controls at the foot of the window, with the screen they play under it
				await phone.evaluate(
					`document.getElementById('demo-reel').scrollIntoView({ block: 'end', behavior: 'instant' })`
				);
				await phone.locator('#demo-reel li button').nth(2).tap();
				const height = `document.querySelector('.tell').offsetHeight`;
				const before = await phone.evaluate(height);
				await until(
					async () => (await phone.locator('#demo-hour').textContent()) === '18:14',
					`the tapped step to play at ${at}`
				);
				assert.equal(await phone.evaluate(height), before, `the controls moved at ${at}`);
			}
		}
	},
	{
		name: 'the page of how Nightjar works inside tells each story to its end, opens a box of its map, and fits its window',
		run: async (site) => {
			for (const width of [390, 768, 1280]) {
				const page = await newPage(site, { viewport: { width, height: 900 } });
				const faults: string[] = [];
				page.on('pageerror', (e) => faults.push(e.message));
				page.on('response', (r) => {
					if (r.status() >= 400) faults.push(`${String(r.status())} ${r.url()}`);
				});
				await page.goto(site.root('inside/'));
				const next = page.locator('#next');
				const stories = page.locator('#tabs button');
				assert.equal(await stories.count(), 4);
				for (const story of await stories.all()) {
					await story.click();
					while (await next.isEnabled()) await next.click();
				}
				await page.locator('#n-ch').click();
				assert.equal(await page.locator('#part h3').first().textContent(), 'Check');
				assert.equal(
					await page.evaluate('document.documentElement.scrollWidth <= innerWidth'),
					true,
					`the page scrolls sideways at ${String(width)}px`
				);
				assert.deepEqual(faults, []);
			}
			// a link to a station opens on it
			const page = await newPage(site);
			await page.goto(site.root('inside/#check'));
			await page.locator('#s3[aria-current]').waitFor();
		}
	},
	{
		name: "a docs page's address from before the docs moved lands on it, anchor kept, and with JavaScript off too",
		run: async (site) => {
			const page = await newPage(site);
			for (const a of site.articles) {
				await page.goto(site.root(`${a.folder}/#kept`));
				await page.waitForURL(site.url(`${a.folder}/#kept`));
			}
			await page.goto(site.root('changelog/'));
			await page.waitForURL(site.url('changelog/'));
			// a page gone before the move goes on to where its facts went
			await page.goto(site.root('going-further/#tune-the-review'));
			await page.waitForURL(site.url('configure/#review'));
			// an anchor of the docs' index, which was at the root
			await page.goto(site.root('#write-work'));
			await page.waitForURL(site.url('#write-work'));

			const off = await newPage(site, { javaScriptEnabled: false });
			await off.goto(site.root('words/'));
			await off.waitForURL(site.url('words/'));
		}
	},
	{
		name: "with JavaScript off an Article's full text is there",
		run: async (site) => {
			const page = await newPage(site, { javaScriptEnabled: false });
			// the start page draws each line of the index as a heading and a sentence
			await page.goto(site.url(''));
			const start = squash((await page.locator('main').textContent()) ?? '');
			for (const text of indexTexts(readIndex(INDEX, readFileSync(INDEX, 'utf8'))))
				assert.ok(start.includes(squash(text)), `${INDEX}: "${squash(text)}" is missing`);
			for (const a of site.articles) {
				await page.goto(site.url(`${a.folder}/`));
				const shown = squash((await page.locator('main').textContent()) ?? '');
				const article = readArticle(a.file, readFileSync(a.file, 'utf8'));
				// a closing `Next:` line is the button at the page's foot
				const blocks = closesWithNext(article) ? article.blocks.slice(0, -1) : article.blocks;
				for (const text of [plain(article.title), ...blockTexts(blocks)])
					assert.ok(
						shown.includes(squash(text)),
						`${a.file}: "${squash(text).slice(0, 80)}" is missing`
					);
			}
		}
	},
	{
		name: 'every page passes a contrast check of its text in light and dark',
		run: async (site) => {
			const found: string[] = [];
			for (const scheme of ['light', 'dark'] as const) {
				const page = await newPage(site, { colorScheme: scheme, reducedMotion: 'reduce' });
				const paths = [
					...[site.home, ...site.articles].map((a) => (a.folder === '' ? '' : `${a.folder}/`)),
					'changelog/'
				];
				for (const path of [...paths, 'no-such-page/']) {
					await page.goto(site.url(path));
					const samples = Samples.parse(await page.evaluate(SAMPLE));
					found.push(...shortfalls(samples).map((s) => `${scheme} /${path}: ${s}`));
				}
				// the showcase page, narrow enough that its words stand on a background and not on a drawing, whose color the check cannot see
				await page.setViewportSize({ width: 1200, height: 800 });
				await page.goto(site.root(''));
				const front = Samples.parse(await page.evaluate(SAMPLE));
				found.push(...shortfalls(front).map((s) => `${scheme} showcase: ${s}`));
				await page.goto(site.root('inside/'));
				// the map's words stand on its drawn boxes, whose color the check cannot see
				const inside = Samples.parse(await page.evaluate(SAMPLE)).filter(
					(s) => !/> text(\.|$)/.test(s.where)
				);
				found.push(...shortfalls(inside).map((s) => `${scheme} inside: ${s}`));
				await page.setViewportSize({ width: 1280, height: 720 });
				// the search dialog, open with results
				await page.goto(site.url(''));
				await page.keyboard.press('ControlOrMeta+k');
				await page.locator('dialog.search-dialog').waitFor({ state: 'visible' });
				await page.keyboard.type('run');
				await page.locator('dialog.search-dialog li[role="option"]').first().waitFor();
				const samples = Samples.parse(await page.evaluate(SAMPLE));
				found.push(...shortfalls(samples).map((s) => `${scheme} search: ${s}`));
				// a term's definition, shown
				await page.goto(site.url(''));
				await page.locator('main a.term').first().focus();
				await page.locator('.term-tip').waitFor({ state: 'visible' });
				const shown = Samples.parse(await page.evaluate(SAMPLE));
				found.push(...shortfalls(shown).map((s) => `${scheme} term: ${s}`));
				// a definition the dictionary's page was opened at
				const words = await page.locator('main a.term').first().getAttribute('href');
				await page.goto(new URL(words ?? '', site.url('')).href);
				const target = Samples.parse(await page.evaluate(SAMPLE));
				found.push(...shortfalls(target).map((s) => `${scheme} definition: ${s}`));
			}
			assert.deepEqual(found, [], `text under WCAG AA:\n${found.join('\n')}`);
		}
	},
	// last, so it sees every request the checks above made
	{
		name: 'no request leaves the local origin',
		run: (site) => {
			assert.deepEqual(site.left, [], `requests off ${site.origin}:\n${site.left.join('\n')}`);
			return Promise.resolve();
		}
	}
];

// Runs every check against the built site, and says which failed.
export async function testSite(): Promise<boolean> {
	if (!existsSync(join(OUT, 'index.html')))
		throw new Error(`no site in ${OUT}/: run npm run site first`);
	const index = readIndex(INDEX, readFileSync(INDEX, 'utf8'));
	const server = await serveSite(OUT);
	const { chromium } = await import('playwright');
	const browser: Browser = await chromium.launch();
	const contexts: BrowserContext[] = [];
	const left: string[] = [];
	const site: Site = {
		origin: server.origin,
		home: { folder: '', title: plain(index.article.title), file: INDEX },
		articles: articlePages(index),
		url: (path) => `${server.origin}${BASE}${DOCS}/${path}`,
		root: (path) => `${server.origin}${BASE}${path}`,
		left,
		context: async (options) => {
			const context = await browser.newContext(options);
			context.setDefaultTimeout(10_000);
			contexts.push(context);
			await context.route('**/*', async (route) => {
				const url = route.request().url();
				if (local(url, server.origin)) return route.continue();
				left.push(url);
				return route.abort('blockedbyclient');
			});
			return context;
		}
	};
	let passed = true;
	try {
		for (const check of CHECKS) {
			try {
				await check.run(site);
				console.log(`ok    ${check.name}`);
			} catch (error) {
				passed = false;
				console.log(`FAIL  ${check.name}`);
				console.log(`      ${error instanceof Error ? error.message : String(error)}`);
			} finally {
				for (const context of contexts.splice(0)) await context.close();
			}
		}
	} finally {
		await browser.close();
		await server.close();
	}
	return passed;
}

if (import.meta.filename === process.argv[1]) {
	const passed = await testSite();
	console.log(passed ? 'site:test: every check passed' : 'site:test: a check failed');
	process.exit(passed ? 0 : 1);
}
