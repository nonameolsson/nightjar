// The Handbook in `nightjar ui` (GLOSSARY.md): the Articles shipped with Nightjar, shown at /handbook with a sidebar of their own, and How this works, the box a page's ? button opens, read from them (src/handbook/handbook.ts). The page explains none of its marks in place; this is where it says what they mean.
import { posix } from 'node:path';
import { escape, html, joinHtml, type Html } from './html.js';
import { HANDBOOK_PATH, handbookHref, sectionOf, type Handbook } from './handbook/handbook.js';
import { PICTURES_URL, pictureFiles } from './handbook/pictures.js';
import { plain, type Article } from './handbook/reader.js';
import { blocksHtml, inlineHtml, type Render } from './handbook/render.js';
import { EXTERNAL } from './ui-links.js';

const GITHUB = 'https://github.com/nonameolsson/nightjar';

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
export type HowPlace = (typeof HOW_VIEWS)[number] | 'workflows' | 'logbook' | 'session' | 'compare';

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

// The way back's words, named by the page it leads to.
function backWords(from: string): string {
	const view = /^\/(?:\?[^#]*)?#([a-z]+)/.exec(from)?.[1];
	const named = HOW_VIEWS.find((v) => v === view);
	if (named !== undefined) return `Back to ${HOW_AT[named].said.replace(/^the /, '')}`;
	if (from.startsWith('/workflows')) return 'Back to Workflows';
	if (from.startsWith('/features/')) return 'Back to the Logbook';
	if (from.startsWith('/sessions/')) return 'Back to the Session';
	return 'Back to the page';
}

const withFrom = (href: string, from: string): string => {
	const hash = href.indexOf('#');
	const [path, anchor] = hash < 0 ? [href, ''] : [href.slice(0, hash), href.slice(hash)];
	return `${path}?from=${encodeURIComponent(from)}${anchor}`;
};

// How one Article's links read in the Handbook: another Article stays in it, keeping the way back; any other file of the repo opens on GitHub; a picture opens the docs site's copy.
function handbookRender(handbook: Handbook, article: Article, from: string): Render {
	return {
		resolve: (href) => {
			if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return href;
			const hash = href.indexOf('#');
			const target = hash < 0 ? href : href.slice(0, hash);
			const anchor = hash < 0 ? '' : href.slice(hash + 1);
			const path =
				target === ''
					? article.file
					: posix.normalize(posix.join(posix.dirname(article.file), target)).replace(/\/+$/, '');
			const slug = handbook.slugs.get(path);
			if (slug !== undefined) return withFrom(handbookHref(slug, anchor), from);
			return `${GITHUB}/blob/main/${path}${anchor === '' ? '' : `#${anchor}`}`;
		},
		picture: (b) =>
			html`<p class="hb-picture"><a href="${escape(`${PICTURES_URL}${pictureFiles(b.picture.name).light}`)}" ${EXTERNAL}>Picture: ${escape(b.alt)}</a></p>`,
		linkAttrs: (href) => (/^https?:/.test(href) ? EXTERNAL : html``)
	};
}

/** The ? button of a place. A view's carries `data-how`, so the page shows only the open view's. */
export const howButton = (place: HowPlace, view = false): Html =>
	html`<button type="button" class="how-open" popovertarget="how-${place}"${view ? html` data-how="${place}"` : ''} aria-label="${escape(howTitle(place))}" title="How this works">?</button>`;

/** How this works for a place: its title, what it is for, a link to each part of its section, and Read more at the section. Nothing where the Handbook could not be read or lacks the section. */
// An Article as a sentence names it: "the Logbook Article", "the Fleet Article"; a title that starts with "The" keeps it, lower-cased, rather than gaining a second.
export const articleName = (title: string): string =>
	/^the /i.test(title) ? `the ${title.slice(4)} Article` : `the ${title} Article`;

// A place with an icon and a hue of its own: a view, or the Workflows page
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
	return html`<div class="how" id="how-${place}" popover role="dialog" aria-label="${escape(title)}"><p class="how-title"${placed(place) ? html` data-place="${place}"` : ''}>${escape(title)}</p>${section.lead === null ? '' : html`<p class="how-lead">${inlineHtml(section.lead, r)}</p>`}${links.length === 0 ? '' : html`<ul class="how-links" aria-label="In the Handbook">${joinHtml(links)}</ul>`}<a class="how-more" href="${escape(href(at.anchor))}" aria-label="Read more in ${escape(articleName(plain(article.title)))}">Read more</a></div>`;
}

export interface HandbookPage {
	readonly status: 200 | 404;
	readonly title: string;
	// the sidebar in place of the page's own: the way back, then every Article by group, the open one's sections under it; where the sidebar is a top bar (below 1100px) the groups are a popover its Contents button opens, which on a phone also holds the Handbook's own link, as the bar has no room for it
	readonly side: Html;
	readonly main: Html;
}

/** The Handbook's page of an Article ('' for its index), its way back leading to `from`. */
export function handbookPage(handbook: Handbook | null, slug: string, from: string): HandbookPage {
	const back = backOf(from);
	const article = handbook?.articles.get(slug);
	const current = (s: string) => (s === slug ? html` aria-current="page"` : '');
	const sections = (a: Article) =>
		joinHtml(
			a.blocks.flatMap((b) =>
				b.kind === 'heading' && b.level === 2
					? [html`<li><a href="#${escape(b.anchor)}">${escape(plain(b.text))}</a></li>`]
					: []
			)
		);
	const groups =
		handbook === null
			? html``
			: joinHtml(
					handbook.groups.map(
						(g) =>
							html`<p class="hb-group">${escape(g.name)}</p><ul>${joinHtml(
								g.items.map((i) => {
									const open = i.slug === slug ? handbook.articles.get(i.slug) : undefined;
									return html`<li><a href="${escape(withFrom(handbookHref(i.slug), back))}"${current(i.slug)}>${escape(i.title)}</a>${open === undefined ? '' : html`<ul class="hb-sections">${sections(open)}</ul>`}</li>`;
								})
							)}</ul>`
					)
				);
	const side = html`<nav class="side hb-side" aria-label="Handbook"><p class="mark">nightjar</p><div class="side-in"><a class="hb-back" href="${escape(back)}">${escape(backWords(back))}</a><a class="hb-home" href="${escape(withFrom(HANDBOOK_PATH, back))}"${current('')}>Handbook</a><button type="button" class="hb-contents" popovertarget="hb-groups">Contents</button><div class="hb-groups" id="hb-groups" popover><a class="hb-index" href="${escape(withFrom(HANDBOOK_PATH, back))}"${current('')}>Handbook</a>${groups}</div></div></nav>`;
	if (handbook === null || article === undefined)
		return {
			status: 404,
			title: 'nightjar: Not in the Handbook',
			side,
			main: html`<article class="prose"><h1>Not in the Handbook</h1><p>${handbook === null ? 'The Articles installed with Nightjar could not be read.' : 'The Handbook has no such Article.'} <a href="${escape(withFrom(HANDBOOK_PATH, back))}">See every Article</a>.</p></article>`
		};
	const r = handbookRender(handbook, article, back);
	const [anchor = ''] = article.anchors;
	return {
		status: 200,
		title: `nightjar: ${plain(article.title)}`,
		side,
		main: html`<article class="prose"><h1 id="${escape(anchor)}">${inlineHtml(article.title, r)}</h1>${blocksHtml(article.blocks, r)}</article>`
	};
}
