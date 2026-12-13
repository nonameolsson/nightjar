import { describe, expect, it } from 'vitest';
import { readHandbook, sectionOf } from './handbook/handbook.js';
import { VIEWS } from './ui-views.js';
import {
	HOW_AT,
	HOW_VIEWS,
	backOf,
	handbookPage,
	articleName,
	howBox,
	howButton,
	howTitle,
	type HowPlace
} from './ui-handbook.js';

const book = readHandbook(process.cwd());

describe('How this works', () => {
	it('stands on every view and page at a section its Article has', () => {
		for (const [place, at] of Object.entries(HOW_AT)) {
			const article = book.articles.get(at.slug);
			expect(article, place).toBeDefined();
			if (article !== undefined) expect(sectionOf(article, at.anchor), place).not.toBeNull();
		}
		expect(HOW_VIEWS).toEqual(VIEWS.map(([v]) => v));
	});

	it('sends the Fleet and Measures to the Articles of their own', () => {
		expect(HOW_AT.fleet).toMatchObject({ slug: 'fleet', anchor: '' });
		expect(HOW_AT.measures).toMatchObject({ slug: 'measures', anchor: '' });
		expect(book.articles.get('fleet')).toBeDefined();
		expect(book.articles.get('measures')).toBeDefined();
	});

	it('titles each place as a sentence names it', () => {
		expect(howTitle('today')).toBe('How Today works');
		expect(howTitle('board')).toBe('How the Board works');
		expect(howTitle('session')).toBe("How a Session's page works");
	});

	it("opens from a ? button named for its place; a view's says which view it is for", () => {
		expect(howButton('logbook')).toBe(
			'<button type="button" class="how-open" popovertarget="how-logbook" aria-label="How the Logbook works" title="How this works">?</button>'
		);
		expect(howButton('board', true)).toContain('popovertarget="how-board" data-how="board"');
	});

	it("holds the section's lead sentence, a link to each part under it, and Read more at it, each keeping the way back", () => {
		const box = howBox(book, 'today', '/#today');
		expect(box).toContain(
			'<div class="how" id="how-today" popover role="dialog" aria-label="How Today works">'
		);
		expect(box).toContain(
			'<p class="how-lead">Today (<code>/#today</code>, the page that opens) is what needs you now, what builds, and what got done today.</p>'
		);
		expect(box).toContain('<a href="/handbook/ui?from=%2F%23today#your-move">Your move</a>');
		expect(box).toContain(
			'<a class="how-more" href="/handbook/ui?from=%2F%23today#today" aria-label="Read more in the nightjar ui Article">Read more</a>'
		);
		// a view's title takes its icon and hue, as the sidebar's entry does
		expect(box).toContain('<p class="how-title" data-place="today">How Today works</p>');
	});

	it('says "the" once before an Article whose title starts with it', () => {
		expect(articleName('The Logbook')).toBe('the Logbook Article');
		expect(articleName('nightjar ui')).toBe('the nightjar ui Article');
	});

	it('is nothing where the Handbook could not be read', () => {
		const places: HowPlace[] = [...HOW_VIEWS, 'workflows', 'logbook', 'session', 'compare'];
		expect(places.sort()).toEqual(Object.keys(HOW_AT).sort());
		for (const place of places) expect(howBox(null, place, '/')).toBe('');
	});
});

describe('the way back from the Handbook', () => {
	it('leads only to a page of nightjar ui', () => {
		expect(backOf('/#board')).toBe('/#board');
		expect(backOf('/features/42')).toBe('/features/42');
		for (const away of [
			null,
			'',
			'https://evil.example',
			'//evil.example',
			'/handbook/ui',
			'/a"b',
			'/a b'
		])
			expect(backOf(away), String(away)).toBe('/');
	});
});

describe('a page of the Handbook', () => {
	it('shows the Article, its links staying in the Handbook and other files opening on GitHub', () => {
		const got = handbookPage(book, 'ui', '/#board');
		expect(got.status).toBe(200);
		expect(got.title).toBe('nightjar: nightjar ui');
		expect(got.main).toContain(
			'<article class="prose"><h1 id="nightjar-ui"><code>nightjar ui</code></h1>'
		);
		expect(got.main).toContain('href="/handbook/phone?from=%2F%23board"');
		expect(got.main).toContain(
			'href="https://github.com/nonameolsson/nightjar/blob/main/docs/adr/0042-a-handed-back-pull-request-says-so-on-its-row-and-in-waiting-on-you.md" target="_blank" rel="noreferrer noopener"'
		);
	});

	it('draws its own sidebar: the way back, the Handbook, every Article by group with the open one marked and its sections under it', () => {
		const { side } = handbookPage(book, 'ui', '/#board');
		expect(side).toContain('<a class="hb-back" href="/#board">Back to Board</a>');
		expect(side).toContain('<a class="hb-home" href="/handbook?from=%2F%23board">Handbook</a>');
		expect(side).toContain('<p class="hb-group">Get started</p>');
		expect(side).toContain(
			'<a href="/handbook/ui?from=%2F%23board" aria-current="page">nightjar ui</a>'
		);
		expect(side).toContain('<li><a href="#the-board">The Board</a></li>');
		expect(handbookPage(book, 'run', '/features/42').side).toContain(
			'<a class="hb-back" href="/features/42">Back to the Logbook</a>'
		);
	});

	it('puts its groups in a popover the Contents button opens, which on a phone also holds the Handbook link', () => {
		const { side } = handbookPage(book, 'ui', '/#board');
		expect(side).toContain(
			'<button type="button" class="hb-contents" popovertarget="hb-groups">Contents</button><div class="hb-groups" id="hb-groups" popover><a class="hb-index" href="/handbook?from=%2F%23board">Handbook</a><p class="hb-group">Get started</p>'
		);
		expect(handbookPage(book, '', '/').side).toContain(
			'<a class="hb-index" href="/handbook?from=%2F" aria-current="page">Handbook</a>'
		);
	});

	it('names an Article it lacks, and a Handbook it could not read, and links every Article', () => {
		const gone = handbookPage(book, 'gone', '/');
		expect(gone.status).toBe(404);
		expect(gone.main).toContain('The Handbook has no such Article.');
		const none = handbookPage(null, 'ui', '/');
		expect(none.status).toBe(404);
		expect(none.main).toContain('The Articles installed with Nightjar could not be read.');
	});

	it("shows a picture of the page as a link to the docs site's copy, as the page loads no image from elsewhere", () => {
		const got = handbookPage(book, 'run', '/');
		expect(got.main).toContain(
			'<p class="hb-picture"><a href="https://nonameolsson.github.io/nightjar/pictures/today.png" target="_blank" rel="noreferrer noopener">Picture: Today in nightjar ui while a Feature builds</a></p>'
		);
		expect(got.main).not.toContain('<img');
	});
});
