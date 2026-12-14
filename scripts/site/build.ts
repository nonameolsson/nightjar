// The docs site (`npm run site`): the index, docs/articles/README.md, and every Article it lists, each read by the reader (src/handbook/reader.ts) and written as one static page in site-dist/. A link to another Article becomes a link to its page; a link to any other file of the repo, to that file on GitHub's main. A link to a file that does not exist, or to a heading the file does not have, fails the build with its file and line. A `nightjar ui` picture (scripts/site/pictures.ts) becomes a `<picture>` of this deploy's light and dark files, at relative paths. A term "Words you'll meet" defines links to its definition the first time a section uses it, with the definition beside it (src/handbook/terms.ts, ADR 0053).
import {
	existsSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, posix } from 'node:path';
import { escape, html, joinHtml, styleElement, type Html } from '../../src/html.js';
import { SITE_STYLE } from './style.js';
import { searchScript } from './search-dialog.js';
import { termScript } from './term-popover.js';
import { PICTURES_URL, VIEWPORT, pictureFiles } from './pictures.js';
import { HELP_GROUP, articleEntries, withoutCommonTerms } from '../../src/handbook/handbook.js';
import {
	ArticleError,
	markdownAnchors,
	plain,
	readArticle,
	readIndex,
	type Article
} from '../../src/handbook/reader.js';
import { blocksHtml, inlineHtml, type Render, type Resolve } from '../../src/handbook/render.js';
import {
	TERM_HREF,
	WORDS,
	itemTerm,
	linkedTerms,
	markTerms,
	readTerms,
	type Term
} from '../../src/handbook/terms.js';

export const ARTICLES = 'docs/articles';
export const INDEX = `${ARTICLES}/README.md`;
export const OUT = 'site-dist';
const GITHUB = 'https://github.com/nonameolsson/nightjar';

export interface Page {
	// where it goes under site-dist/, such as `configure/index.html`
	readonly path: string;
	readonly html: string;
}

// An Article as the site holds it: its page's folder ('' for the index) and what was read from it.
interface Entry {
	readonly folder: string;
	readonly article: Article;
}

// The site's pages, read from the repo at `root`.
// `updated` gives a file's last-changed date; it is git's, and null where git has none.
export function buildSite(
	root: string,
	updated: (file: string) => string | null = gitDate(root)
): Page[] {
	const read = (path: string) => readFileSync(join(root, path), 'utf8');
	const index = readIndex(INDEX, read(INDEX));
	const entries = new Map<string, Entry>([[INDEX, { folder: '', article: index.article }]]);
	const folders = new Map<string, string>();
	for (const group of index.groups) {
		for (const { href, line } of group.articles) {
			const path = posix.normalize(posix.join(ARTICLES, href));
			if (!path.endsWith('.md') || href.includes('#') || /^[a-z][a-z0-9+.-]*:/i.test(href))
				throw new ArticleError(INDEX, line, `${href} is not an Article: list a .md file`);
			if (!existsSync(join(root, path)))
				throw new ArticleError(INDEX, line, `${href} does not exist`);
			if (entries.has(path)) throw new ArticleError(INDEX, line, `${href} is listed twice`);
			const folder = posix.basename(path, '.md');
			const clash = folders.get(folder);
			if (clash !== undefined)
				throw new ArticleError(INDEX, line, `${href} would have the page of ${clash}`);
			if (folder === PICTURES_DIR)
				throw new ArticleError(INDEX, line, `${href} would have the pictures' folder`);
			folders.set(folder, path);
			entries.set(path, { folder, article: readArticle(path, read(path)) });
		}
	}
	for (const file of readdirSync(join(root, ARTICLES)).filter((f) => f.endsWith('.md'))) {
		const path = posix.join(ARTICLES, file);
		if (!entries.has(path))
			throw new ArticleError(path, 1, 'an Article the index does not list: add it to a group');
	}
	const groups = index.groups.map((g) => ({
		name: g.name,
		items: g.articles.map((a): Listed => {
			const path = posix.normalize(posix.join(ARTICLES, a.href));
			const entry = entries.get(path);
			if (entry === undefined) throw new ArticleError(INDEX, a.line, `${a.href} is not read`);
			return { folder: entry.folder, title: plain(a.title), article: entry.article };
		})
	}));
	const layout: Layout = { groups, order: groups.flatMap((g) => g.items) };
	// the dictionary, when the index lists it: every other page links its terms to it
	const words = entries.get(WORDS);
	const dictionary: Dictionary | null =
		words === undefined ? null : { folder: words.folder, terms: readTerms(words.article) };
	const pages = [...entries.values()].map((entry) => ({
		path: entry.folder === '' ? 'index.html' : `${entry.folder}/index.html`,
		html: page(
			entry,
			layout,
			updated(entry.article.file),
			resolver(root, entry.article, entry.folder, entries, dictionary),
			dictionary
		)
	}));
	// each Article's situation, as the index gives it after its link
	const whens = new Map(
		index.groups.flatMap((g) =>
			g.articles.map((a) => [posix.normalize(posix.join(ARTICLES, a.href)), plain(a.when)] as const)
		)
	);
	// the Articles a question lifts in Search
	const helps = new Set(
		index.groups.flatMap((g) =>
			g.name === HELP_GROUP
				? g.articles.map((a) => posix.normalize(posix.join(ARTICLES, a.href)))
				: []
		)
	);
	const found = withoutCommonTerms(
		[...entries].flatMap(([path, entry]) => {
			const base = entry.folder === '' ? './' : `${entry.folder}/`;
			return articleEntries(
				entry.article,
				(anchor) => (anchor === '' ? base : `${base}#${anchor}`),
				whens.get(path) ?? '',
				helps.has(path)
			);
		})
	);
	return [
		...pages,
		{ path: '404.html', html: notFound() },
		{ path: 'search.json', html: `${JSON.stringify(found, null, '\t')}\n` },
		{ path: 'search.js', html: searchScript() },
		...(dictionary === null ? [] : [{ path: 'terms.js', html: termScript() }])
	];
}

// The dictionary's page and the terms it defines.
interface Dictionary {
	readonly folder: string;
	readonly terms: readonly Term[];
}

// How one page's links resolve: to an Article's page, relative to this one; to a file of the repo on GitHub; a term to its definition on the dictionary's page; or as written, for an address with a scheme.
function resolver(
	root: string,
	article: Article,
	folder: string,
	entries: ReadonlyMap<string, Entry>,
	dictionary: Dictionary | null
): Resolve {
	const home = folder === '' ? '' : '../';
	return (href, line) => {
		if (dictionary !== null && href.startsWith(TERM_HREF))
			return `${pagePath(folder, dictionary.folder)}#${href.slice(TERM_HREF.length)}`;
		// a `nightjar ui` picture is served from this deploy (the reader checked its name)
		if (href.startsWith(PICTURES_URL)) return `${home}pictures/${href.slice(PICTURES_URL.length)}`;
		if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return href;
		const fail = (why: string) => new ArticleError(article.file, line, why);
		const hash = href.indexOf('#');
		const target = hash < 0 ? href : href.slice(0, hash);
		const anchor = hash < 0 ? '' : href.slice(hash + 1);
		const path =
			target === ''
				? article.file
				: posix.normalize(posix.join(posix.dirname(article.file), target)).replace(/\/+$/, '');
		if (path === '..' || path.startsWith('../') || posix.isAbsolute(path))
			throw fail(`a link to ${href}, outside the repo`);
		const entry = entries.get(path);
		if (entry !== undefined) {
			if (anchor !== '' && !entry.article.anchors.has(anchor))
				throw fail(`a link to ${href}, a heading ${path} does not have`);
			const page =
				entry.folder === folder
					? ''
					: entry.folder === ''
						? home || './'
						: `${home}${entry.folder}/`;
			return `${page}${anchor === '' ? '' : `#${anchor}`}`;
		}
		const file = join(root, path);
		if (!existsSync(file)) throw fail(`a link to ${href}, which does not exist`);
		if (
			anchor !== '' &&
			path.endsWith('.md') &&
			!markdownAnchors(readFileSync(file, 'utf8')).has(anchor)
		)
			throw fail(`a link to ${href}, a heading ${path} does not have`);
		const kind = statSync(file).isDirectory() ? 'tree' : 'blob';
		return `${GITHUB}/${kind}/main/${path}${anchor === '' ? '' : `#${anchor}`}`;
	};
}

// The address of the page of `to`, written on the page of `from`: both are folders, '' for the index.
const pagePath = (from: string, to: string): string =>
	to === '' ? (from === '' ? './' : '../') : `${from === '' ? '' : '../'}${to}/`;
const pageHref = (from: string, to: string): Html => escape(pagePath(from, to));

// The sidebar's groups and the pages in reading order.
interface Layout {
	readonly groups: readonly { readonly name: string; readonly items: readonly Listed[] }[];
	readonly order: readonly Listed[];
}

interface Listed {
	readonly folder: string;
	readonly title: string;
	readonly article: Article;
}

// The sidebar's list: the index, then each group with its Articles; the open page is marked, with its `##` headings under it. The Contents button of a narrow screen holds the same list.
function nav(layout: Layout, open: string): Html {
	const mark = (folder: string) => (folder === open ? html` aria-current="page"` : '');
	const headings = (article: Article) =>
		joinHtml(
			article.blocks.flatMap((b) =>
				b.kind === 'heading' && b.level === 2
					? [html`<li><a href="#${escape(b.anchor)}">${escape(plain(b.text))}</a></li>`]
					: []
			)
		);
	const under = (folder: string, article: Article) =>
		folder === open ? html`<ul>${headings(article)}</ul>` : '';
	return html`<nav class="nav" aria-label="Documentation">
<button type="button" class="search-open" hidden>Search <kbd></kbd></button>
<a href="${pageHref(open, '')}"${mark('')}>Nightjar docs</a>
${layout.groups.map(
	(g) => html`<p class="group">${escape(g.name)}</p>
<ul>${g.items.map((i) => html`<li><a href="${pageHref(open, i.folder)}"${mark(i.folder)}>${escape(i.title)}</a>${under(i.folder, i.article)}</li>`)}</ul>`
)}
</nav>`;
}

// The `##` and `###` headings of an Article, for the right-hand column of a wide screen.
function onThisPage(article: Article): Html {
	const items = article.blocks.flatMap((b) =>
		b.kind === 'heading'
			? [
					html`<li${b.level === 3 ? html` class="sub"` : ''}><a href="#${escape(b.anchor)}">${escape(plain(b.text))}</a></li>`
				]
			: []
	);
	return items.length === 0
		? joinHtml([])
		: html`<nav class="toc" aria-label="On this page"><p>On this page</p><ul>${items}</ul></nav>`;
}

const SITE = '/nightjar/';

// A page: the sidebar, the Article, and its foot. Every page carries its stylesheet, and loads nothing from another origin.
function page(
	entry: Entry,
	layout: Layout,
	updated: string | null,
	resolve: Resolve,
	dictionary: Dictionary | null
): string {
	const { article, folder } = entry;
	const own = dictionary !== null && dictionary.folder === folder;
	// the dictionary's page defines its terms rather than linking them
	const body =
		dictionary === null || own ? article.blocks : markTerms(article.blocks, dictionary.terms);
	const linked = dictionary === null ? [] : linkedTerms(body);
	const render = siteRender(resolve, own);
	const title = plain(article.title);
	const [anchor = ''] = article.anchors;
	const at = layout.order.findIndex((l) => l.folder === folder);
	const prev = at > 0 ? layout.order[at - 1] : undefined;
	const next = at >= 0 ? layout.order[at + 1] : undefined;
	const pager = (to: Listed | undefined, dir: 'prev' | 'next') =>
		to === undefined
			? ''
			: html`<a class="${dir}" href="${pageHref(folder, to.folder)}" rel="${dir}"><small>${dir === 'prev' ? 'Previous' : 'Next'}</small>${escape(to.title)}</a>`;
	const side = nav(layout, folder);
	return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(folder === '' ? title : `${title} · Nightjar`)}</title>
${styleElement(SITE_STYLE)}
<script src="${folder === '' ? '' : '../'}search.js" defer></script>
${linked.length === 0 ? '' : html`<script src="${folder === '' ? '' : '../'}terms.js" defer></script>`}
</head>
<body>
<div class="layout">
<aside class="sidebar">${side}</aside>
<div>
<details class="contents"><summary>Contents</summary>${side}</details>
<div class="main">
<main class="article">
<h1 id="${escape(anchor)}">${inlineHtml(article.title, render)}</h1>
${blocksHtml(body, render)}
<footer class="foot">
<div class="pager">${pager(prev, 'prev')}${pager(next, 'next')}</div>
<p class="meta"><a href="${GITHUB}/blob/main/${escape(article.file)}">Edit on GitHub</a>${updated === null ? '' : html`<span>Updated <time datetime="${escape(updated)}">${escape(updated)}</time></span>`}</p>
</footer>
</main>
${onThisPage(article)}
</div>
</div>
</div>
${dictionary === null ? '' : definitions(linked, dictionary.terms)}
</body>
</html>
`;
}

// The page shown for an address the site does not have.
function notFound(): string {
	return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Page not found · Nightjar</title>
${styleElement(SITE_STYLE)}
</head>
<body>
<main class="lost">
<h1>Page not found</h1>
<p>This page is not in the docs. <a href="${SITE}">Go to the Nightjar docs</a>.</p>
</main>
</body>
</html>
`;
}

// The date of the last commit that changed a file, `YYYY-MM-DD`, or null where git has none (not a repo, a shallow clone, a file not committed).
export function gitDate(root: string): (file: string) => string | null {
	return (file) => {
		try {
			const out = execFileSync('git', ['log', '-1', '--format=%cs', '--', file], {
				cwd: root,
				encoding: 'utf8',
				stdio: ['ignore', 'pipe', 'ignore']
			}).trim();
			return /^\d{4}-\d{2}-\d{2}$/.test(out) ? out : null;
		} catch {
			return null;
		}
	};
}

// The definitions of the terms a page links to, hidden: each term's link names its own as its description, so a screen reader says what it means, and the page's popover (scripts/site/term-popover.ts) shows it.
function definitions(anchors: readonly string[], terms: readonly Term[]): Html {
	if (anchors.length === 0) return joinHtml([]);
	const defs = anchors.flatMap((a) => {
		const term = terms.find((t) => t.anchor === a);
		return term === undefined
			? []
			: [
					html`<p id="def-${escape(a)}"><strong>${escape(term.name)}</strong>: ${escape(term.definition)}</p>`
				];
	});
	return html`<div class="term-defs" hidden>${defs}</div>`;
}

// A term's link, as the resolver wrote it: the dictionary's page, then `#term-`.
const TERM_LINK = /#(term-[^#/]+)$/;

// The site's way to show an Article: its links resolved for this page, a term's link marked with its definition, a term's definition given its anchor on the dictionary's own page, and a `nightjar ui` picture as this deploy's copy, its dark twin for a dark scheme, sized as shot so the page does not move as it loads.
const siteRender = (resolve: Resolve, dictionary = false): Render => ({
	resolve,
	linkAttrs: (href) => {
		const anchor = TERM_LINK.exec(href)?.[1];
		return anchor === undefined
			? joinHtml([])
			: html`class="term" aria-describedby="def-${escape(anchor)}"`;
	},
	...(dictionary
		? {
				itemAttrs: (item) => {
					const anchor = itemTerm(item.blocks);
					return anchor === null ? joinHtml([]) : html`id="${escape(anchor)}"`;
				}
			}
		: {}),
	picture: (b) => {
		const files = pictureFiles(b.picture.name);
		const { width, height } = b.picture.viewport ?? VIEWPORT;
		const dark = resolve(`${PICTURES_URL}${files.dark}`, b.line);
		return html`<p><picture><source srcset="${escape(dark)}" media="(prefers-color-scheme: dark)"><img src="${escape(resolve(b.src, b.line))}" alt="${escape(b.alt)}" width="${width}" height="${height}"></picture></p>`;
	}
});

// the folder under site-dist/ that `npm run pictures` shoots into before the site is built, which the build keeps
export const PICTURES_DIR = 'pictures';

// Writes the pages under `out`, emptied first so a page whose Article is gone goes too; the pictures shot into it stay.
export function writeSite(out: string, pages: readonly Page[]): void {
	if (existsSync(out))
		for (const name of readdirSync(out))
			if (name !== PICTURES_DIR) rmSync(join(out, name), { recursive: true, force: true });
	for (const p of pages) {
		const file = join(out, p.path);
		mkdirSync(join(file, '..'), { recursive: true });
		writeFileSync(file, p.html);
	}
}

if (import.meta.filename === process.argv[1]) {
	try {
		const pages = buildSite('.');
		writeSite(OUT, pages);
		console.log(`site: ${String(pages.length)} pages in ${OUT}/`);
	} catch (error) {
		if (!(error instanceof ArticleError)) throw error;
		console.error(`site: ${error.message}`);
		process.exit(1);
	}
}
