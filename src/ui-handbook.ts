// The Handbook in `nightjar ui`, which the page calls Docs (GLOSSARY.md): the Articles shipped with Nightjar, shown at /docs with a sidebar of their own, and How this works, the box a page's ? button opens, read from them (src/handbook/handbook.ts). The page explains none of its marks in place; this is where it says what they mean.
import type { Cause } from './cause.js';
import { DOCS_SITE } from './footer.js';
import { packageVersion } from './version.js';
import { posix } from 'node:path';
import { escape, html, joinHtml, type Html } from './html.js';
import {
	HANDBOOK_PATH,
	handbookHref,
	handbookEntries,
	sectionOf,
	type Handbook
} from './handbook/handbook.js';
import { searchFor, segmentsOf, type SearchEntry } from './handbook/search.js';
import { plain, type Article, type Inline } from './handbook/reader.js';
import {
	blocksHtml,
	inlineHtml,
	termDefinitions,
	termLinkAttrs,
	type Render
} from './handbook/render.js';
import { TERM_HREF, itemTerm, linkedTerms, markArticle } from './handbook/terms.js';
import { EXTERNAL } from './ui-links.js';

// Nightjar's own repo, where a file no Article is opens and a `#N` of the Changelog leads
export const GITHUB = 'https://github.com/nonameolsson/nightjar';

// what Search's field asks for, by the things a reader comes with
const SEARCH_PLACEHOLDER = 'Search for a command, key, Signal or question';

// the most results the missing page shows for the name asked for
const FOUND_ON_MISSING = 5;

/** What an Article holds as the sidebar says it: the index's words ("what your machine needs"), starting a sentence. */
export const whenSaid = (when: string): string => when.charAt(0).toUpperCase() + when.slice(1);

// every place a ? button stands: each view of the page, and each page of its own
export const HOW_VIEWS = [
	'today',
	'board',
	'table',
	'overview',
	'fleet',
	'measures',
	'survey'
] as const;
export type HowPlace =
	| (typeof HOW_VIEWS)[number]
	| 'workflows'
	| 'changelog'
	| 'settings'
	| 'logbook'
	| 'session'
	| 'compare';

interface HowAt {
	// the Article and its heading that says what the place is for; '' for the whole Article
	readonly slug: string;
	readonly anchor: string;
	// the place as a sentence names it
	readonly said: string;
}

export const HOW_AT: Readonly<Record<HowPlace, HowAt>> = {
	today: { slug: 'ui', anchor: 'today', said: 'Today' },
	board: { slug: 'ui', anchor: 'the-board', said: 'the Board' },
	table: { slug: 'ui', anchor: 'the-table', said: 'the Table' },
	overview: { slug: 'ui', anchor: 'the-overview', said: 'the Overview' },
	fleet: { slug: 'fleet', anchor: '', said: 'the Fleet' },
	measures: { slug: 'measures', anchor: '', said: 'Measures' },
	survey: { slug: 'survey', anchor: 'the-survey-tab', said: 'the Survey tab' },
	workflows: { slug: 'workflows', anchor: '', said: 'the Workflows page' },
	changelog: { slug: 'ui', anchor: 'changelog', said: 'the Changelog' },
	settings: { slug: 'settings-page', anchor: '', said: 'Settings' },
	logbook: { slug: 'logbook', anchor: '', said: 'the Logbook' },
	session: { slug: 'logbook', anchor: 'a-sessions-page', said: "a Session's page" },
	compare: { slug: 'logbook', anchor: 'compare-two-tries', said: 'comparing two tries' }
};

/** "How <the place> works", the box's title. */
export const howTitle = (place: HowPlace): string => `How ${HOW_AT[place].said} works`;

/** Where the Handbook's way back may lead: a path of this page, never another site or the Handbook itself; '/' for anything else. */
export function backOf(from: string | null): string {
	if (from === null || from.length > 200 || !from.startsWith('/') || from.startsWith('//'))
		return '/';
	if (/[\\\s<>"']/.test(from) || from.startsWith(HANDBOOK_PATH)) return '/';
	return from;
}

// The place the way back leads to, as its words name it after "Back to".
function backPlace(from: string): string {
	const view = /^\/(?:\?[^#]*)?#([a-z]+)/.exec(from)?.[1];
	const named = HOW_VIEWS.find((v) => v === view);
	if (named !== undefined) return HOW_AT[named].said.replace(/^the /, '');
	if (from.startsWith('/workflows')) return 'Workflows';
	if (/^\/factory(?:[?#]|$)/.test(from)) return 'the factory';
	if (/^\/changelog(?:[?#]|$)/.test(from)) return 'the Changelog';
	if (/^\/settings(?:[?#]|$)/.test(from)) return 'Settings';
	const feature = /^\/features\/(\d+)/.exec(from)?.[1];
	if (feature !== undefined) return `Feature #${feature}`;
	if (from.startsWith('/features/')) return 'the Logbook';
	if (from.startsWith('/sessions/')) return 'the Session';
	// the page opens on Today where no view is named
	if (/^\/(?:\?[^#]*)?$/.test(from)) return 'Today';
	return 'the page';
}

// The Causes the Handbook gives a section of its own
const CAUSE_HELP: Partial<Record<Cause, readonly [string, string]>> = {
	stranded: ['the-cause', 'stranded-a-run-that-ended-without-a-word'],
	tripwire: ['trusting-the-check', 'a-tripwire-the-branch-changed-what-judges-it'],
	secretFound: ['pull-request', 'a-secret-the-code-host-refuses'],
	passing: ['spending-and-waiting', 'a-retry-the-build-tries-again-later']
};
/** The Handbook's words on a Cause, its way back leading to `from`: its own section where it has one, else the table of every Cause and its move. */
export function causeHelp(cause: Cause, from: string): string {
	const [slug, anchor] = CAUSE_HELP[cause] ?? ['the-cause', 'every-cause-and-its-move'];
	return withFrom(handbookHref(slug, anchor), from);
}

// The keys of the views that list Features (src/browser/rows.ts), as their box shows them; the Fleet's own are in its Article
const ROW_KEYS: ReadonlyArray<{ readonly keys: readonly string[]; readonly does: string }> = [
	{ keys: ['j', 'k'], does: 'next and previous Feature' },
	{ keys: ['o'], does: 'open its side panel' },
	{ keys: ['g'], does: 'Give the Go; again to confirm' },
	{ keys: ['?'], does: 'open this box' }
];
const KEYED: readonly HowPlace[] = ['today', 'board', 'table'];
const keysHtml = (place: HowPlace): Html =>
	KEYED.includes(place)
		? html`<dl class="how-keys" aria-label="Keys">${joinHtml(ROW_KEYS.map(({ keys, does }) => html`<div><dt>${joinHtml(keys.map((k) => html`<kbd>${escape(k)}</kbd>`))}</dt><dd>${escape(does)}</dd></div>`))}</dl>`
		: html``;

/** A Handbook address that leads back to `from`. */
export const withFrom = (href: string, from: string): string => {
	const hash = href.indexOf('#');
	const [path, anchor] = hash < 0 ? [href, ''] : [href.slice(0, hash), href.slice(hash)];
	return `${path}?from=${encodeURIComponent(from)}${anchor}`;
};

/** A link written in the repo's file `file`, as the page leads it: an address with a scheme as written; another Article into the Handbook, keeping the way back to `from`; any other file of the repo on GitHub. `own` leads a link to `file` itself, given its anchor, where the page shows that file; none leads it to GitHub too. */
export function repoLink(
	handbook: Handbook | null,
	file: string,
	from: string,
	own?: (anchor: string) => string
): (href: string) => string {
	return (href) => {
		if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return href;
		const hash = href.indexOf('#');
		const target = hash < 0 ? href : href.slice(0, hash);
		const anchor = hash < 0 ? '' : href.slice(hash + 1);
		const path =
			target === ''
				? file
				: posix.normalize(posix.join(posix.dirname(file), target)).replace(/\/+$/, '');
		if (path === file && own !== undefined) return own(anchor);
		const slug = handbook?.slugs.get(path);
		if (slug !== undefined) return withFrom(handbookHref(slug, anchor), from);
		return `${GITHUB}/blob/main/${path}${anchor === '' ? '' : `#${anchor}`}`;
	};
}

// How one Article's links read in the Handbook: another Article stays in it, keeping the way back, as does a term's link to its definition; any other file of the repo opens on GitHub; a picture opens the docs site's copy. On the dictionary's own page each definition carries its anchor.
function handbookRender(handbook: Handbook, article: Article, from: string): Render {
	const words = handbook.words;
	const link = repoLink(handbook, article.file, from);
	return {
		resolve: (href) => {
			if (words !== null && href.startsWith(TERM_HREF)) {
				const anchor = href.slice(TERM_HREF.length);
				// on the dictionary's own page an entry links to another on the same page
				return handbook.slugs.get(article.file) === words
					? `#${anchor}`
					: withFrom(handbookHref(words, anchor), from);
			}
			return link(href);
		},
		picture: (b) =>
			html`<p class="hb-picture"><a href="${escape(b.src)}" ${EXTERNAL}>Picture: ${escape(b.alt)}</a></p>`,
		linkAttrs: (href) =>
			/^https?:/.test(href)
				? EXTERNAL
				: termLinkAttrs(href, handbook.slugs.get(article.file) !== words),
		...(words !== null && handbook.slugs.get(article.file) === words
			? {
					itemAttrs: (item) => {
						const anchor = itemTerm(item.blocks);
						return anchor === null ? html`` : html`id="${escape(anchor)}"`;
					}
				}
			: {})
	};
}

/** A sheet's Close, which only a phone draws (src/styles/app.css): a swipe or a tap beside it closes the sheet too, but neither is there for a keyboard or a screen reader. */
export const sheetClose = (sheet: string): Html =>
	html`<button type="button" class="sheet-close" popovertarget="${escape(sheet)}" popovertargetaction="hide">Close</button>`;

/** The ? button of a place. A view's carries `data-how`, so the page shows only the open view's. */
export const howButton = (place: HowPlace, view = false): Html =>
	html`<button type="button" class="how-open" popovertarget="how-${place}"${view ? html` data-how="${place}"` : ''} aria-label="${escape(howTitle(place))}" title="How this works">?</button>`;

/** How this works for a place: its title, what it is for, a link to each part of its section, and Read more at the section. Nothing where the Handbook could not be read or lacks the section. */
// An Article as a sentence names it: "the Logbook Article", "the Fleet Article"; a title that starts with "The" keeps it, lower-cased, rather than gaining a second.
export const articleName = (title: string): string =>
	/^the /i.test(title) ? `the ${title.slice(4)} Article` : `the ${title} Article`;

// A place with an icon and a hue of its own: a view, the Workflows page, the Changelog or Settings
const placed = (place: HowPlace): boolean =>
	place !== 'logbook' && place !== 'session' && place !== 'compare';

export function howBox(handbook: Handbook | null, place: HowPlace, from: string): Html {
	const at = HOW_AT[place];
	const article = handbook?.articles.get(at.slug);
	if (handbook === null || article === undefined) return html``;
	const section = sectionOf(article, at.anchor);
	if (section === null) return html``;
	const r = handbookRender(handbook, article, from);
	const href = (anchor: string) => withFrom(handbookHref(at.slug, anchor), from);
	const links = section.headings.map(
		(h) => html`<li><a href="${escape(href(h.anchor))}">${escape(h.text)}</a></li>`
	);
	const title = howTitle(place);
	return html`<div class="how" id="how-${place}" popover role="dialog" aria-label="${escape(title)}">${sheetClose(`how-${place}`)}<p class="how-title"${placed(place) ? html` data-place="${place}"` : ''}>${escape(title)}</p>${section.lead === null ? '' : html`<p class="how-lead">${inlineHtml(section.lead, r)}</p>`}${links.length === 0 ? '' : html`<ul class="how-links" aria-label="In the docs">${joinHtml(links)}</ul>`}${keysHtml(place)}<a class="how-more" href="${escape(href(at.anchor))}" aria-label="Read more in ${escape(articleName(plain(article.title)))}">Read more</a></div>`;
}

const RUNNING = escape(packageVersion());

export interface HandbookPage {
	readonly status: 200 | 404;
	readonly title: string;
	// the sidebar in place of the page's own: the way back, the Handbook and Search, then the Contents (every Article by group, the open one's sections under it), which a narrow window opens from a button, and the theme switch
	readonly side: Html;
	readonly main: Html;
	// the Search dialog the sidebar's button opens: after the content, outside the sidebar, so the sidebar's narrow layout never reaches it
	readonly dialog: Html;
	// what Search looks through (src/handbook/search.ts): every Article and its headings, each address keeping the way back
	readonly search: readonly SearchEntry[];
}

// a group's label id in the sidebar, from its name
const groupId = (name: string): string =>
	`hb-g-${name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')}`;

// A title or a heading as the sidebar shows it: its code spans kept (`nightjar ui` is a command, not a name), every other mark and link its words alone, as it sits inside a link of its own.
function codeOnly(text: readonly Inline[]): Html {
	return joinHtml(
		text.map((i) =>
			i.kind === 'text'
				? escape(i.text)
				: i.kind === 'code'
					? html`<code>${escape(i.text)}</code>`
					: codeOnly(i.children)
		)
	);
}

/** The Handbook's page of an Article ('' for its index), its way back leading to `from`; `foot` is what stands at the sidebar's foot, the page's theme switch. */
export function handbookPage(
	handbook: Handbook | null,
	slug: string,
	from: string,
	foot: Html = html``
): HandbookPage {
	const back = backOf(from);
	const article = handbook?.articles.get(slug);
	const current = (s: string) => (s === slug ? html` aria-current="page"` : '');
	const sections = (a: Article) =>
		joinHtml(
			a.blocks.flatMap((b) =>
				b.kind === 'heading' && b.level === 2
					? [html`<li><a href="#${escape(b.anchor)}"><span>${codeOnly(b.text)}</span></a></li>`]
					: []
			)
		);
	const groups =
		handbook === null
			? html``
			: joinHtml(
					handbook.groups.map((g) => {
						const id = groupId(g.name);
						return html`<p class="hb-group" id="${escape(id)}">${escape(g.name)}</p><ul aria-labelledby="${escape(id)}">${joinHtml(
							g.items.map((i) => {
								const open = i.slug === slug ? handbook.articles.get(i.slug) : undefined;
								const nest = open === undefined ? '' : sections(open);
								// its situation: the open Article's under its name, every other's under its name while it has the keyboard's focus or the pointer, and each its link's description
								const said = i.when === '' ? '' : whenSaid(i.when);
								const when =
									said === ''
										? ''
										: html`<span class="${i.slug === slug ? 'hb-when' : 'hb-when hb-later'}" id="hb-w-${escape(i.slug)}">${escape(said)}</span>`;
								return html`<li><a href="${escape(withFrom(handbookHref(i.slug), back))}"${said === '' ? '' : html` title="${escape(said)}" aria-describedby="hb-w-${escape(i.slug)}"`}${current(i.slug)}><span>${codeOnly(i.name)}</span></a>${when}${nest === '' ? '' : html`<ul class="hb-sections" id="hb-on-page" aria-label="On this page">${nest}</ul>`}</li>`;
							})
						)}</ul>`;
					})
				);
	const named = article === undefined || slug === '' ? '' : plain(article.title);
	// a keyboard's way past the other Articles to the open one's sections
	const skip =
		article === undefined || !article.blocks.some((b) => b.kind === 'heading' && b.level === 2)
			? ''
			: html`<a class="hb-skip skip" href="#hb-on-page">Skip to this Article's sections</a>`;
	// The Contents: shut in the markup, shown where the window is wide by the stylesheet (and the script), a button that opens them as a sheet where it is not (src/browser/handbook.ts); the button names the open Article
	const contents =
		handbook === null
			? html``
			: html`<details class="hb-toc"><summary><span class="hb-toc-word">Contents</span>${named === '' ? '' : html`<span class="hb-toc-at"><span class="hb-toc-sep"> · </span><span class="hb-toc-name">${escape(named)}</span><span class="hb-toc-in"></span></span>`}</summary><div class="hb-sheet"><div class="hb-groups">${skip}${groups}</div>${foot === '' ? '' : html`<div class="side-foot hb-foot">${foot}</div>`}</div></details>`;
	// Search, the docs site's own (src/handbook/search.ts): a button the script shows, as it does nothing without it, and the dialog it opens
	const search =
		handbook === null
			? html``
			: html`<button type="button" class="hb-search-open" aria-keyshortcuts="/ Control+K Meta+K" aria-label="Search the docs" hidden><span class="hb-search-word">Search</span><kbd>/</kbd></button>`;
	const dialog =
		handbook === null
			? html``
			: html`<dialog class="hb-search" aria-label="Search the docs"><div class="hb-search-head"><input type="search" placeholder="${SEARCH_PLACEHOLDER}" aria-label="Search the docs" role="combobox" aria-expanded="false" aria-controls="hb-results" aria-autocomplete="list" autocomplete="off" spellcheck="false"><button type="button" class="hb-search-close" aria-label="Close Search" title="Close (Esc)"></button></div><p class="hb-lead" hidden></p><ul id="hb-results" role="listbox" aria-label="Results" tabindex="-1"></ul><p class="hb-said sr" role="status"></p><p class="hb-search-foot"><span class="hb-search-keys"><kbd>↑</kbd><kbd>↓</kbd> to move, <kbd>Enter</kbd> to open, <kbd>Esc</kbd> to <span class="hb-esc">close</span></span><span class="hb-count" aria-hidden="true"></span></p></dialog>`;
	const side = html`<nav class="side hb-side" aria-label="Docs"><div class="hb-head"><p class="mark">nightjar</p><div class="side-in"><a class="hb-back" href="${escape(back)}"><span><span class="hb-back-to">Back to </span>${escape(backPlace(back))}</span></a><a class="hb-home" href="${escape(withFrom(HANDBOOK_PATH, back))}"${current('')}>Docs</a></div>${search}</div>${contents}</nav>`;
	const found =
		handbook === null
			? []
			: handbookEntries(handbook).map((e) => {
					const hash = e.url.indexOf('#');
					return {
						...e,
						url:
							withFrom(hash < 0 ? e.url : e.url.slice(0, hash), back) +
							(hash < 0 ? '' : e.url.slice(hash))
					};
				});
	// what docs/redirects.json moves here, as this page's addresses keeping the way back: src/browser/handbook.ts sends a reader on to where the address's anchor went
	const moved = handbook?.moved.get(slug);
	const anchors = Object.fromEntries(
		Object.entries(moved?.anchors ?? {}).map(([a, href]) => [a, withFrom(href, back)])
	);
	const movedAttr =
		moved === undefined || Object.keys(anchors).length === 0
			? ''
			: html` data-moved-anchors="${escape(JSON.stringify(anchors))}"`;
	// a gone Article: a page the script leaves at once, for an anchor it does not list to the Article's own target; the link is the way on without the script
	if (article === undefined && moved !== undefined && moved.to !== null) {
		const to = withFrom(moved.to, back);
		return {
			status: 200,
			title: 'nightjar: Moved',
			side,
			dialog,
			main: html`<article class="prose" data-moved-to="${escape(to)}"${movedAttr}><h1>This page has moved</h1><p>Its topics now have pages of their own. <a href="${escape(to)}">Go to where it went</a>.</p></article>`,
			search: found
		};
	}
	// the words of an Article's name nobody wrote: the missing page shows what Search finds for them, and offers Search for more
	const asked = slug.replace(/[-_/.]+/g, ' ').trim();
	if (handbook === null || article === undefined) {
		const got =
			handbook === null || asked === '' ? null : searchFor(found, asked, FOUND_ON_MISSING);
		const hits =
			got === null || got.total === 0
				? ''
				: html`<p>Closest to “${escape(asked)}”:</p><ul class="hb-found">${joinHtml(
						got.hits.map(
							(h) =>
								html`<li><a href="${escape(h.entry.url)}">${joinHtml(
									segmentsOf(h.entry.text, [], h.entry.code ?? []).map((run) =>
										run.code ? html`<code>${escape(run.text)}</code>` : escape(run.text)
									)
								)}</a>${h.entry.kind === 'heading' ? html`<small> · ${escape(h.entry.article)}</small>` : ''}</li>`
						)
					)}</ul>`;
		return {
			status: 404,
			title: 'nightjar: Not in the docs',
			side,
			dialog,
			main: html`<article class="prose"><h1>Not in the docs</h1><p>${handbook === null ? 'The Articles installed with Nightjar could not be read.' : 'These docs have no such page.'} <a href="${escape(withFrom(HANDBOOK_PATH, back))}">See every Article</a>.</p>${hits}${got === null ? '' : html`<p><button type="button" class="hb-find" data-find="${escape(asked)}" hidden>${got.total > got.hits.length ? 'See every result' : 'Search the docs'} for “${escape(asked)}”</button></p>`}</article>`,
			search: found
		};
	}
	const r = handbookRender(handbook, article, back);
	const [anchor = ''] = article.anchors;
	// the index is the Handbook itself, by the name its sidebar link and GLOSSARY.md give it, whatever the docs site calls its front page
	const heading = slug === '' ? html`Docs` : inlineHtml(article.title, r);
	// the first use of each term links to its definition (ADR 0053); the dictionary's own entries link to each other
	const body = markArticle(article, handbook.terms);
	const described = slug === handbook.words ? [] : linkedTerms(body);
	// which version these are for, and the same page on the docs site, which shows the newest
	const version = html`<p class="hb-version">Docs for Nightjar ${RUNNING}, the version you run. <a href="${escape(`${DOCS_SITE}/${slug === '' ? '' : `${slug}/`}`)}" ${EXTERNAL}>Newest version on the web</a></p>`;
	return {
		status: 200,
		title: `nightjar: ${slug === '' ? 'Docs' : plain(article.title)}`,
		side,
		dialog,
		main: html`<article class="prose"${movedAttr}>${version}<h1 id="${escape(anchor)}">${heading}</h1>${blocksHtml(body, r)}${termDefinitions(described, handbook.terms)}</article>`,
		search: found
	};
}
