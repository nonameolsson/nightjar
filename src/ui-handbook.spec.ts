import { describe, expect, it } from 'vitest';
import { CAUSES } from './cause.js';
import { html } from './html.js';
import { readHandbook, sectionOf } from './handbook/handbook.js';
import { VIEWS } from './ui-views.js';
import {
	HOW_AT,
	HOW_VIEWS,
	backOf,
	handbookPage,
	articleName,
	causeHelp,
	howBox,
	howButton,
	howTitle,
	type HowPlace
} from './ui-handbook.js';
import { packageVersion } from './version.js';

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

	it('sends the Survey and the Shortlist to the part of their Article about the tab', () => {
		expect(HOW_AT.survey).toMatchObject({ slug: 'survey', anchor: 'the-survey-tab' });
		expect(HOW_AT.shortlist).toMatchObject({ slug: 'shortlist', anchor: 'the-shortlist-tab' });
	});

	it('explains every Cause at a section its Article has, keeping the way back', () => {
		for (const cause of CAUSES) {
			const [, slug = '', anchor = ''] =
				/^\/docs\/([a-z-]+)\?from=%2F%23board#([a-z-]+)$/.exec(causeHelp(cause, '/#board')) ?? [];
			const article = book.articles.get(slug);
			expect(article, cause).toBeDefined();
			if (article !== undefined) expect(sectionOf(article, anchor), cause).not.toBeNull();
		}
	});

	it('lists the row keys on the views that answer to them, and on no other', () => {
		for (const place of HOW_VIEWS)
			expect(howBox(book, place, '/').includes('<kbd>j</kbd>'), place).toBe(
				['today', 'board', 'table'].includes(place)
			);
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
			'<p class="how-lead">Today (<a href="/docs/cli?from=%2F%23today#today"><code>/#today</code></a>, the page that opens) is what needs you now, what builds, and what got done today.</p>'
		);
		expect(box).toContain('<a href="/docs/ui?from=%2F%23today#your-move">Your move</a>');
		expect(box).toContain(
			'<a class="how-more" href="/docs/ui?from=%2F%23today#today" aria-label="Read more in the nightjar ui Article">Read more</a>'
		);
		// a view's title takes its icon and hue, as the sidebar's entry does
		expect(box).toContain('<p class="how-title" data-place="today">How Today works</p>');
	});

	it('says "the" once before an Article whose title starts with it', () => {
		expect(articleName('The Logbook')).toBe('the Logbook Article');
		expect(articleName('nightjar ui')).toBe('the nightjar ui Article');
	});

	it('is nothing where the Handbook could not be read', () => {
		const places: HowPlace[] = [
			...HOW_VIEWS,
			'workflows',
			'changelog',
			'settings',
			'logbook',
			'session',
			'compare'
		];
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
			'/docs/ui',
			'/a"b',
			'/a b'
		])
			expect(backOf(away), String(away)).toBe('/');
	});
});

describe('a gone Article of the Handbook', () => {
	it('leads on to where its address and each old heading went, keeping the way back', () => {
		const got = handbookPage(book, 'going-further', '/#board');
		expect(got.status).toBe(200);
		expect(got.title).toBe('nightjar: Moved');
		expect(got.main).toContain('data-moved-to="/docs?from=%2F%23board#go-further"');
		expect(got.main).toContain(
			'&#34;tune-the-review&#34;:&#34;/docs/configure?from=%2F%23board#review&#34;'
		);
		expect(got.main).toContain(
			'<a href="/docs?from=%2F%23board#go-further">Go to where it went</a>'
		);
	});

	it('marks an Article whose heading moved with where it went, and an Article with none not at all', () => {
		const moved = {
			...book,
			moved: new Map([['ui', { to: null, anchors: { 'old-board': '/docs/ui#the-board' } }]])
		};
		const got = handbookPage(moved, 'ui', '/');
		expect(got.status).toBe(200);
		expect(got.main).toContain(
			'<article class="prose" data-moved-anchors="{&#34;old-board&#34;:&#34;/docs/ui?from=%2F#the-board&#34;}">'
		);
		expect(handbookPage(moved, 'run', '/').main).not.toContain('data-moved');
	});

	it('is not every missing name: one docs/redirects.json does not list is still not in the Handbook', () => {
		expect(handbookPage(book, 'no-such-page', '/').status).toBe(404);
	});
});

describe('a page of the Handbook', () => {
	it('shows the Article, its links staying in the Handbook and other files opening on GitHub', () => {
		const got = handbookPage(book, 'ui', '/#board');
		expect(got.status).toBe(200);
		expect(got.title).toBe('nightjar: nightjar ui');
		expect(got.main).toMatch(
			/<article class="prose"[^>]*><p class="hb-version">.*?<\/p><h1 id="nightjar-ui"><code>nightjar ui<\/code><\/h1>/
		);
		// docs/redirects.json moves the old Running heading to Building
		expect(got.main).toMatch(/data-moved-anchors="[^"]*&#34;running&#34;:&#34;[^"]*#building&#34;/);
		expect(got.main).toContain('href="/docs/phone?from=%2F%23board"');
		expect(got.main).toContain(
			'href="https://github.com/nonameolsson/nightjar/blob/main/docs/adr/0042-a-handed-back-pull-request-says-so-on-its-row-and-in-waiting-on-you.md" target="_blank" rel="noreferrer noopener"'
		);
	});

	it('opens on the version it is for, linking the same page on the docs site', () => {
		expect(handbookPage(book, 'ui', '/').main).toContain(
			`<p class="hb-version">Docs for Nightjar ${packageVersion()}, the version you run. <a href="https://nonameolsson.github.io/nightjar/docs/ui/" target="_blank" rel="noreferrer noopener">Newest version on the web</a></p>`
		);
		// the index is the site's own front page of the docs
		expect(handbookPage(book, '', '/').main).toContain(
			'href="https://nonameolsson.github.io/nightjar/docs/" target="_blank"'
		);
		expect(handbookPage(book, 'gone', '/').main).not.toContain('hb-version');
	});

	it('draws its own sidebar: the way back, the Handbook, every Article by group with the open one marked and its sections under it', () => {
		const { side } = handbookPage(book, 'ui', '/#board');
		expect(side).toContain(
			'<a class="hb-back" href="/#board"><span><span class="hb-back-to">Back to </span>Board</span></a>'
		);
		expect(side).toContain('<a class="hb-home" href="/docs?from=%2F%23board">Docs</a>');
		expect(side).toContain(
			'<p class="hb-group" id="hb-g-get-started">Get started</p><ul aria-labelledby="hb-g-get-started">'
		);
		expect(side).toContain(
			'<a href="/docs/ui?from=%2F%23board" title="The page and its views, such as Today and the Board" aria-describedby="hb-w-ui" aria-current="page"><span><code>nightjar ui</code></span></a><span class="hb-when" id="hb-w-ui">The page and its views, such as Today and the Board</span><ul class="hb-sections" id="hb-on-page" aria-label="On this page">'
		);
		expect(side).toContain('<li><a href="#the-board"><span>The Board</span></a></li>');
		expect(handbookPage(book, 'run', '/features/42').side).toContain(
			'<a class="hb-back" href="/features/42"><span><span class="hb-back-to">Back to </span>Feature #42</span></a>'
		);
	});

	it('holds its Contents in a details a narrow window opens from a button naming the open Article, Search beside it, and the theme switch at their foot', () => {
		const { side, dialog, search } = handbookPage(
			book,
			'install',
			'/',
			html`<div class="theme"></div>`
		);
		expect(side).toContain(
			'<details class="hb-toc"><summary><span class="hb-toc-word">Contents</span><span class="hb-toc-at"><span class="hb-toc-sep"> · </span><span class="hb-toc-name">Install</span><span class="hb-toc-in"></span></span></summary><div class="hb-sheet"><div class="hb-groups"><a class="hb-skip skip" href="#hb-on-page">Skip to this Article\'s sections</a>'
		);
		expect(side).toContain('<div class="side-foot hb-foot"><div class="theme"></div></div>');
		expect(side).toContain(
			'<button type="button" class="hb-search-open" aria-keyshortcuts="/ Control+K Meta+K" aria-label="Search the docs" hidden>'
		);
		// the dialog stands outside the sidebar, whose narrow layout lays its lists in a row
		expect(side).not.toContain('<dialog');
		expect(dialog).toContain('<dialog class="hb-search" aria-label="Search the docs">');
		expect(dialog).toContain(
			'<button type="button" class="hb-search-close" aria-label="Close Search" title="Close (Esc)"></button>'
		);
		// the list opens shut, the script saying when it holds results, and Tab passes over it to Close
		expect(dialog).toContain('role="combobox" aria-expanded="false"');
		expect(dialog).toContain(
			'<ul id="hb-results" role="listbox" aria-label="Results" tabindex="-1">'
		);
		// the head stays apart from the Contents, so it holds still while they scroll
		expect(side.indexOf('class="hb-head"')).toBeLessThan(side.indexOf('class="hb-toc"'));
		expect(handbookPage(null, 'install', '/').side).not.toContain('hb-toc');
		// Search looks through every Article and its headings, each address keeping the way back
		expect(search).toContainEqual({
			kind: 'title',
			text: 'Install',
			article: 'Install',
			url: '/docs/install?from=%2F',
			when: 'what your machine needs, then one command'
		});
		expect(search.filter((e) => e.kind === 'title')).toHaveLength(
			book.groups.reduce((n, g) => n + g.items.length, 0)
		);
		expect(search.some((e) => e.kind === 'heading' && e.url.startsWith('/docs/ui?from=%2F#'))).toBe(
			true
		);
	});

	it('keeps the code spans of a section and an Article in the sidebar, and nothing else of their marks', () => {
		const { side } = handbookPage(book, 'troubleshooting', '/');
		expect(side).toContain('<span><code>factory.json</code> keys</span>');
		expect(side).toContain('<span>First: run <code>doctor</code></span>');
	});

	it("gives each Article its situation as its link's description, shown under the open one", () => {
		const { side } = handbookPage(book, 'install', '/');
		expect(side).toContain(
			'aria-describedby="hb-w-install" aria-current="page"><span>Install</span></a><span class="hb-when" id="hb-w-install">What your machine needs, then one command</span>'
		);
		// every other's under its name while the keyboard is on it
		expect(side).toMatch(
			/aria-describedby="hb-w-ui"[^]*<span class="hb-when hb-later" id="hb-w-ui">/
		);
	});

	it('names the way back for the page it leads to, Today where no view is named', () => {
		expect(handbookPage(book, 'install', '/').side).toContain(
			'<span class="hb-back-to">Back to </span>Today</span></a>'
		);
		expect(handbookPage(book, 'install', '/?repo=o%2Fapp').side).toContain(
			'<span class="hb-back-to">Back to </span>Today</span></a>'
		);
		expect(handbookPage(book, 'ui', '/factory?feature=7').side).toContain(
			'<span class="hb-back-to">Back to </span>the factory</span></a>'
		);
		expect(handbookPage(book, 'install', '/sessions/dev').side).toContain(
			'<span class="hb-back-to">Back to </span>the Session</span></a>'
		);
	});

	it('names an Article it lacks, and a Handbook it could not read, and links every Article', () => {
		const gone = handbookPage(book, 'gone', '/');
		expect(gone.status).toBe(404);
		expect(gone.main).toContain('These docs have no such page.');
		// and shows what Search finds for the words of the name asked for, with a button the script shows for every result
		const near = handbookPage(book, 'stuck-build', '/').main;
		expect(near).toContain('<p>Closest to “stuck build”:</p><ul class="hb-found">');
		expect(near).toContain(
			'<li><a href="/docs/diagnose?from=%2F">Diagnose a stuck Feature: <code>nightjar diagnose</code></a></li>'
		);
		expect(near).toContain(
			'<button type="button" class="hb-find" data-find="stuck build" hidden>See every result for “stuck build”</button>'
		);
		expect(handbookPage(book, 'qqq', '/').main).toContain(
			'<button type="button" class="hb-find" data-find="qqq" hidden>Search the docs for “qqq”</button>'
		);
		const none = handbookPage(null, 'ui', '/');
		expect(none.status).toBe(404);
		expect(none.main).toContain('The Articles installed with Nightjar could not be read.');
	});

	it('links the first use of a term in each section to its definition in the Handbook, keeping the way back', () => {
		const got = handbookPage(book, 'pull-request', '/#board');
		const tripwires = got.main.slice(got.main.indexOf('id="tripwires"'));
		expect(tripwires).toContain(
			'<a href="/docs/words?from=%2F%23board#term-ticket" class="term" aria-describedby="def-term-ticket">Ticket</a>'
		);
		expect(got.main).toContain('<div class="term-defs" hidden>');
		expect(got.main).toContain('<p id="def-term-ticket"><strong>Ticket</strong>:');
		// the page its definition's See names explains Tripwire in full, so it links none of its uses; a page that only uses it links it
		expect(got.main).toContain('#term-tripwire');
		expect(handbookPage(book, 'trusting-the-check', '/').main).not.toContain('#term-tripwire');
	});

	it("gives each definition its anchor on Words you'll meet, whose entries link the other terms they use on the page itself", () => {
		const got = handbookPage(book, 'words', '/');
		expect(got.main).toContain(
			'<li id="term-tripwire"><strong>Tripwire</strong>: a change no <a href="#term-ticket" class="term">Ticket</a> asked for'
		);
		expect(got.main).not.toContain('aria-describedby');
		expect(got.main).not.toContain('term-defs');
	});

	it("shows a picture of the page as a link to the docs site's copy, as the page loads no image from elsewhere", () => {
		const got = handbookPage(book, 'run', '/');
		expect(got.main).toContain(
			'<p class="hb-picture"><a href="https://nonameolsson.github.io/nightjar/pictures/today.png" target="_blank" rel="noreferrer noopener">Picture: Today in nightjar ui while a Feature builds</a></p>'
		);
		expect(got.main).not.toContain('<img');
	});

	it('links to a drawing the same way', () => {
		const got = handbookPage(book, 'one-build', '/');
		expect(got.main).toContain(
			'<a href="https://nonameolsson.github.io/nightjar/drawings/one-build.svg" target="_blank"'
		);
		expect(got.main).not.toContain('<img');
	});
});
