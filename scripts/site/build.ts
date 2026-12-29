// The docs of the site (`npm run site`, scripts/site/home.ts, puts them under docs/, beside the showcase page): the index, docs/articles/README.md, and every Article it lists, each read by the reader (src/handbook/reader.ts) and written as one static page in site-dist/docs/; and the Changelog's page, from CHANGELOG.md and the entry files in changelog/ (src/changelog.ts), grouped by release, each entry a result of the search. A link to another Article becomes a link to its page; a link to any other file of the repo, to that file on GitHub's main. A link to a file that does not exist, or to a heading the file does not have, fails the build with its file and line. A `nightjar ui` picture (scripts/site/pictures.ts) becomes a `<picture>` of this deploy's light and dark files, at relative paths. A term "Words you'll meet" defines links to its definition the first time a section uses it, with the definition beside it (src/handbook/terms.ts, ADR 0053).
// The look is the showcase page's (ADR 0061): style.css beside this file, and the drawings of drawings.ts. The index is the start page, its groups drawn as places of the factory; every other page has its head under the sky of its group, the sidebar, its text, and the headings beside it.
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
import { format, resolveConfig } from 'prettier';
import { join, posix } from 'node:path';
import { escape, html, joinHtml, type Html } from '../../src/html.js';
import { birdFiles, factory, perch, skyOf, type DocsAt, type Sky } from './drawings.js';
import { pageScript } from './page-script.js';
import { searchScript } from './search-dialog.js';
import { REDIRECT_SCRIPT, STYLE, redirectPage, redirectScript } from './redirects.js';
import { PAGES, checkPages, writePages } from './pages.js';
import { REDIRECTS, lineOf, readRedirects, type Redirects } from '../../src/handbook/redirects.js';
import { browserScript } from '../../src/browser-script.js';
import { DRAWINGS_URL } from '../../src/handbook/pictures.js';
import { PICTURES_URL, VIEWPORT, pictureFiles } from './pictures.js';
import {
	CHANGELOG,
	HELP_GROUP,
	articleEntries,
	withoutCommonTerms
} from '../../src/handbook/handbook.js';
import {
	ArticleError,
	markdownAnchors,
	plain,
	readArticle,
	readIndex,
	whenOf,
	type Article,
	type Block,
	type Index,
	type Inline
} from '../../src/handbook/reader.js';
import type { SearchEntry } from '../../src/handbook/search.js';
import {
	allEntries,
	byRelease,
	linkIssues,
	readChangelogSources,
	releaseAnchor,
	releaseName,
	type ChangelogEntry,
	type ChangelogRelease
} from '../../src/changelog.js';
import {
	blocksHtml,
	codeHtml,
	inlineHtml,
	termDefinitions,
	termLinkAttrs,
	type CodeBlock,
	type Render,
	type Resolve
} from '../../src/handbook/render.js';
import {
	TERM_HREF,
	WORDS,
	itemTerm,
	linkedTerms,
	markArticle,
	neverMarked,
	readTerms,
	type Term
} from '../../src/handbook/terms.js';

export const ARTICLES = 'docs/articles';
export const INDEX = `${ARTICLES}/README.md`;
export const OUT = 'site-dist';
const GITHUB = 'https://github.com/nonameolsson/nightjar';

export interface Page {
	// where it goes under the folder it is written to, such as `configure/index.html`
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
// `pages` 'write' adds the pages and anchors it builds to docs/pages.json (`npm run pages`) in place of checking them against it.
export function buildSite(
	root: string,
	updated: (file: string) => string | null = gitDate(root),
	pages: 'check' | 'write' = 'check'
): Page[] {
	const read = (path: string) => readFileSync(join(root, path), 'utf8');
	const index = readIndex(INDEX, read(INDEX));
	const entries = new Map<string, Entry>([[INDEX, { folder: '', article: index.article }]]);
	const folders = new Map<string, string>();
	for (const group of index.groups) {
		for (const { href, line } of group.articles) {
			const path = posix.normalize(posix.join(ARTICLES, href));
			// the Changelog has a page of its own, below
			if (path === CHANGELOG) continue;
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
			if (folder === CHANGELOG_DIR)
				throw new ArticleError(INDEX, line, `${href} would have the Changelog's page`);
			folders.set(folder, path);
			entries.set(path, { folder, article: readArticle(path, read(path)) });
		}
	}
	for (const file of readdirSync(join(root, ARTICLES)).filter((f) => f.endsWith('.md'))) {
		const path = posix.join(ARTICLES, file);
		if (!entries.has(path))
			throw new ArticleError(path, 1, 'an Article the index does not list: add it to a group');
	}
	const groups = index.groups
		.map((g) => ({
			name: g.name,
			anchor: groupAnchor(index, g.line),
			items: g.articles.flatMap((a): Listed[] => {
				const path = posix.normalize(posix.join(ARTICLES, a.href));
				// the sidebar links the Changelog after the groups
				if (path === CHANGELOG) return [];
				const entry = entries.get(path);
				if (entry === undefined) throw new ArticleError(INDEX, a.line, `${a.href} is not read`);
				return [{ folder: entry.folder, title: plain(a.title), article: entry.article }];
			})
		}))
		.filter((g) => g.items.length > 0);
	const layout: Layout = { groups, order: groups.flatMap((g) => g.items) };
	const { files, log } = readChangelog(root);
	const releases = byRelease(log);
	// the last day any of the Changelog's files changed
	const logUpdated =
		files
			.map(updated)
			.filter((day) => day !== null)
			.sort()
			.at(-1) ?? null;
	// where each file of the repo that is a page of the site goes, and the anchors it holds
	const targets = new Map<string, Target>([
		...[...entries].map(([path, e]): [string, Target] => [
			path,
			{ folder: e.folder, anchors: e.article.anchors }
		]),
		[CHANGELOG, { folder: CHANGELOG_DIR, anchors: new Set(log.map((e) => e.anchor)) }]
	]);
	// the dictionary, when the index lists it: every other page links its terms to it
	const words = entries.get(WORDS);
	const dictionary: Dictionary | null =
		words === undefined ? null : { folder: words.folder, terms: readTerms(words.article) };
	// a term the Articles write in another case than the dictionary's is never linked: the build says so, at its definition
	const [unlinked] =
		dictionary === null
			? []
			: neverMarked(
					dictionary.terms,
					[...entries.values()].map((e) => e.article)
				);
	if (unlinked !== undefined)
		throw new ArticleError(
			WORDS,
			unlinked.term.line,
			`${unlinked.term.name} is never linked, as the Articles write "${unlinked.written}": define it as they write it`
		);
	const moves = readMoves(root, targets, entries);
	// no page or heading leaves without a redirect (scripts/site/pages.ts)
	if (pages === 'write') writePages(join(root, PAGES), siteAnchors(entries));
	else if (existsSync(join(root, PAGES)))
		checkPages(read(PAGES), siteAnchors(entries), moves.redirects);
	const built = [...entries.values()].map((entry) => ({
		path: entry.folder === '' ? 'index.html' : `${entry.folder}/index.html`,
		html: (entry.folder === '' ? startPage : page)(
			entry,
			layout,
			updated(entry.article.file),
			resolver(root, entry.article.file, entry.folder, targets, dictionary),
			dictionary,
			moves.aliases.get(entry.folder)
		)
	}));
	const changelog: Page = {
		path: `${CHANGELOG_DIR}/index.html`,
		// an entry file's links are written as from CHANGELOG.md, where a release moves them; a fault names its own file
		html: changelogPage(releases, layout, logUpdated, (file) =>
			siteRender(resolver(root, CHANGELOG, CHANGELOG_DIR, targets, null, file, moves.aliases))
		)
	};
	const moved = moves.gone;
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
	const found = withoutCommonTerms([
		...[...entries].flatMap(([path, entry]) => {
			const base = entry.folder === '' ? './' : `${entry.folder}/`;
			return articleEntries(
				entry.article,
				(anchor) => (anchor === '' ? base : `${base}#${anchor}`),
				whens.get(path) ?? '',
				helps.has(path)
			);
		}),
		...changelogSearch(log, whens.get(CHANGELOG) ?? '', helps.has(CHANGELOG))
	]);
	return [
		...built,
		changelog,
		...moved,
		...(moved.length === 0 && moves.aliases.size === 0
			? []
			: [{ path: REDIRECT_SCRIPT, html: redirectScript() }]),
		{ path: '404.html', html: notFound() },
		{ path: STYLE, html: readFileSync(new URL('./style.css', import.meta.url), 'utf8') },
		{ path: PAGE_SCRIPT, html: pageScript() },
		...birdFiles(),
		{ path: 'search.json', html: `${JSON.stringify(found, null, '\t')}\n` },
		{ path: 'search.js', html: searchScript() },
		...(dictionary === null
			? []
			: [{ path: 'terms.js', html: browserScript('term-popover').source }])
	];
}

// Every page the site builds, by its folder ('' for the index), with the heading anchors it holds; the Changelog's entries move with each release, so its page holds none here.
function siteAnchors(entries: ReadonlyMap<string, Entry>): Map<string, ReadonlySet<string>> {
	return new Map<string, ReadonlySet<string>>([
		...[...entries.values()].map((e): [string, ReadonlySet<string>] => [
			e.folder,
			e.article.anchors
		]),
		[CHANGELOG_DIR, new Set<string>()]
	]);
}

// What docs/redirects.json moves (scripts/site/redirects.ts): a page for each gone page, and for each page the site still has, its moved anchors as addresses relative to it. Each target is checked as an Article's link is. A gone page may not take the folder of a page the site has, a page the site still has gives anchors alone, and a moved anchor may not be one its page still holds.
interface Moves {
	readonly gone: Page[];
	readonly aliases: ReadonlyMap<string, Readonly<Record<string, string>>>;
	readonly redirects: Redirects;
}

function readMoves(
	root: string,
	targets: ReadonlyMap<string, Target>,
	entries: ReadonlyMap<string, Entry>
): Moves {
	if (!existsSync(join(root, REDIRECTS))) return { gone: [], aliases: new Map(), redirects: {} };
	const text = readFileSync(join(root, REDIRECTS), 'utf8');
	const redirects = readRedirects(text);
	const living = new Map([...entries.values()].map((e) => [e.folder, e]));
	const gone: Page[] = [];
	const aliases = new Map<string, Record<string, string>>();
	for (const [folder, r] of Object.entries(redirects)) {
		const line = lineOf(text, folder);
		const resolve = resolver(root, REDIRECTS, folder, targets, null);
		const entry = living.get(folder);
		const own = folder === CHANGELOG_DIR || folder === PICTURES_DIR;
		const anchors = Object.fromEntries(
			Object.entries(r.anchors).map(([anchor, href]) => {
				if (entry?.article.anchors.has(anchor) === true)
					throw new ArticleError(
						REDIRECTS,
						lineOf(text, anchor),
						`${folder}#${anchor} is still a heading of ${entry.article.file}: move only an anchor that is gone`
					);
				return [anchor, resolve(href, lineOf(text, anchor))];
			})
		);
		if (r.to === undefined) {
			if (entry === undefined)
				throw new ArticleError(
					REDIRECTS,
					line,
					`${folder} is not a page of the site: give it a "to", where its address goes`
				);
			aliases.set(folder, anchors);
			continue;
		}
		if (entry !== undefined || own)
			throw new ArticleError(
				REDIRECTS,
				line,
				`${folder} is the page of ${entry?.article.file ?? folder}: a "to" is only for a page that is gone; list its moved anchors alone`
			);
		gone.push({ path: `${folder}/index.html`, html: redirectPage(resolve(r.to, line), anchors) });
	}
	return { gone, aliases, redirects };
}

// The dictionary's page and the terms it defines.
interface Dictionary {
	readonly folder: string;
	readonly terms: readonly Term[];
}

// A file of the repo that is a page of the site: its page's folder ('' for the index) and the anchors it holds.
interface Target {
	readonly folder: string;
	readonly anchors: ReadonlySet<string>;
}

// How the links of the page made from `file` resolve: to the page of an Article or the Changelog, relative to this one; to a file of the repo on GitHub; a term to its definition on the dictionary's page; or as written, for an address with a scheme.
function resolver(
	root: string,
	file: string,
	folder: string,
	targets: ReadonlyMap<string, Target>,
	dictionary: Dictionary | null,
	// the file a fault names, where it is not the one the links are written from
	written: string = file,
	// each page's moved anchors (`readMoves`), for the Changelog alone: a shipped entry is never edited, so its link to a heading that moved leads to where it went. An Article's own link must name the heading that is there.
	moved: Moves['aliases'] = new Map()
): Resolve {
	const home = folder === '' ? '' : '../';
	return (href, line) => {
		if (dictionary !== null && href.startsWith(TERM_HREF))
			return `${dictionary.folder === folder ? '' : pagePath(folder, dictionary.folder)}#${href.slice(TERM_HREF.length)}`;
		// a `nightjar ui` picture is served from this deploy, beside the docs (the reader checked its name)
		if (href.startsWith(PICTURES_URL))
			return `${home}../pictures/${href.slice(PICTURES_URL.length)}`;
		if (href.startsWith(DRAWINGS_URL))
			return `${home}../drawings/${href.slice(DRAWINGS_URL.length)}`;
		if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return href;
		const fail = (why: string) => new ArticleError(written, line, why);
		const hash = href.indexOf('#');
		const target = hash < 0 ? href : href.slice(0, hash);
		const anchor = hash < 0 ? '' : href.slice(hash + 1);
		const path =
			target === ''
				? file
				: posix.normalize(posix.join(posix.dirname(file), target)).replace(/\/+$/, '');
		if (path === '..' || path.startsWith('../') || posix.isAbsolute(path))
			throw fail(`a link to ${href}, outside the repo`);
		const known = targets.get(path);
		if (known !== undefined) {
			// where the heading went, as an address relative to its old page: the Changelog's page is as deep
			const went = known.anchors.has(anchor) ? undefined : moved.get(known.folder)?.[anchor];
			if (went !== undefined && !went.startsWith('#')) return went;
			if (anchor !== '' && went === undefined && !known.anchors.has(anchor))
				throw fail(`a link to ${href}, a heading ${path} does not have`);
			const page =
				known.folder === folder
					? ''
					: known.folder === ''
						? home || './'
						: `${home}${known.folder}/`;
			return `${page}${went ?? (anchor === '' ? '' : `#${anchor}`)}`;
		}
		const found = join(root, path);
		if (!existsSync(found)) throw fail(`a link to ${href}, which does not exist`);
		if (
			anchor !== '' &&
			path.endsWith('.md') &&
			!markdownAnchors(readFileSync(found, 'utf8')).has(anchor)
		)
			throw fail(`a link to ${href}, a heading ${path} does not have`);
		const kind = statSync(found).isDirectory() ? 'tree' : 'blob';
		return `${GITHUB}/${kind}/main/${path}${anchor === '' ? '' : `#${anchor}`}`;
	};
}

// The address of the page of `to`, written on the page of `from`: both are folders, '' for the index.
const pagePath = (from: string, to: string): string =>
	to === '' ? (from === '' ? './' : '../') : `${from === '' ? '' : '../'}${to}/`;
const pageHref = (from: string, to: string): Html => escape(pagePath(from, to));

// The anchor of a group's heading, on `line` of the index.
function groupAnchor(index: Index, line: number): string {
	const heading = index.article.blocks.find((b) => b.kind === 'heading' && b.line === line);
	return heading?.kind === 'heading' ? heading.anchor : '';
}

// The sidebar's groups and the pages in reading order.
interface Layout {
	readonly groups: readonly {
		readonly name: string;
		// its heading's anchor on the start page
		readonly anchor: string;
		readonly items: readonly Listed[];
	}[];
	readonly order: readonly Listed[];
}

interface Listed {
	readonly folder: string;
	readonly title: string;
	readonly article: Article;
}

// The sidebar's list: each group with its Articles, the open page's group unfolded; the open page is marked, with its `##` headings under it, which show where there is no room for them beside the text. The Contents button of a narrow screen holds the same list.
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
${layout.groups.map(
	(
		g
	) => html`<details${g.items.some((i) => i.folder === open) ? ' open' : ''}><summary>${escape(g.name)}</summary>
<ul>${g.items.map((i) => html`<li><a href="${pageHref(open, i.folder)}"${mark(i.folder)}>${escape(i.title)}</a>${under(i.folder, i.article)}</li>`)}</ul></details>`
)}
<ul class="more"><li><a href="${pageHref(open, CHANGELOG_DIR)}"${mark(CHANGELOG_DIR)}>Changelog</a></li></ul>
</nav>`;
}

// past this many headings the column beside the text shows the `###` ones only under the section being read, which page.js unfolds
const LONG = 40;

// A heading as the column beside the text lists it.
interface Mark {
	readonly level: 2 | 3;
	readonly anchor: string;
	readonly text: string;
}

// The headings beside the text on a wide screen, with the nightjar's eye, which page.js moves to the one being read. Nothing for a page with fewer than two.
function onThisPage(all: readonly Mark[]): Html | '' {
	const long = all.length > LONG;
	return all.length < 2
		? ''
		: html`<nav class="toc${long ? ' long' : ''}" aria-label="On this page"><p>On this page</p><div class="rail"><i aria-hidden="true" hidden></i><ul>${all.map((m) => html`<li${m.level === 3 ? html` class="sub"` : ''}><a href="#${escape(m.anchor)}">${escape(m.text)}</a></li>`)}</ul></div></nav>`;
}

const headingsOf = (article: Article): Mark[] =>
	article.blocks.flatMap((b) =>
		b.kind === 'heading' ? [{ level: b.level, anchor: b.anchor, text: plain(b.text) }] : []
	);

const DOCS_HOME = '/nightjar/docs/';

// An Article as its page draws it: the dictionary's terms marked in its blocks, with their definitions.
interface Marked {
	readonly body: readonly Block[];
	readonly render: Render;
	// whether it links a term, so the page loads terms.js
	readonly terms: boolean;
	readonly definitions: Html | '';
}

function marked(entry: Entry, resolve: Resolve, dictionary: Dictionary | null): Marked {
	const { article, folder } = entry;
	const own = dictionary !== null && dictionary.folder === folder;
	const body = dictionary === null ? article.blocks : markArticle(article, dictionary.terms);
	// the dictionary's page links its entries to each other, and needs no definitions beside them
	const linked = dictionary === null || own ? [] : linkedTerms(body);
	return {
		body,
		render: siteRender(resolve, own),
		terms: linked.length > 0,
		definitions: dictionary === null ? '' : termDefinitions(linked, dictionary.terms)
	};
}

// a first paragraph this long or longer stays in the text
const LEAD = 300;

// The opening paragraph that stands with the title, where the Article has a short one.
function leadOf(blocks: readonly Block[]): readonly Inline[] | null {
	const [first] = blocks;
	if (first?.kind !== 'paragraph') return null;
	const text = plain(first.text);
	return text.length < LEAD ? first.text : null;
}

type Link = Extract<Inline, { kind: 'link' }>;

// The link of a closing `Next: [Title](file.md)` line, or null.
function closingLink(article: Article): Link | null {
	const last = article.blocks.at(-1);
	if (last?.kind !== 'paragraph') return null;
	const [says, link] = last.text;
	return says?.kind === 'text' && says.text === 'Next: ' && link?.kind === 'link' ? link : null;
}

// The page an Article sends its reader to: its closing `Next:` line's link, else the first link of a closing `## Next` list; null where it names none, and the index's order decides.
function nextLink(article: Article): Link | null {
	const closing = closingLink(article);
	if (closing !== null) return closing;
	const [heading, list] = article.blocks.slice(-2);
	if (heading?.kind !== 'heading' || plain(heading.text) !== 'Next' || list?.kind !== 'list')
		return null;
	const line = list.items[0]?.blocks[0];
	return line?.kind === 'paragraph'
		? (line.text.find((i): i is Link => i.kind === 'link') ?? null)
		: null;
}

// Whether an Article ends with a `Next:` line that is its link alone: the Next button at the page's foot says the same, so the site leaves the line out.
export function closesWithNext(article: Article): boolean {
	const last = article.blocks.at(-1);
	if (closingLink(article) === null || last?.kind !== 'paragraph') return false;
	return /^\.?$/.test(plain(last.text.slice(2)));
}

// An Article's page: its head, the sidebar, the text and its foot.
function page(
	entry: Entry,
	layout: Layout,
	updated: string | null,
	resolve: Resolve,
	dictionary: Dictionary | null,
	aliases?: Readonly<Record<string, string>>
): string {
	const { article, folder } = entry;
	const { body, render, terms, definitions } = marked(entry, resolve, dictionary);
	const [anchor = ''] = article.anchors;
	const at = layout.order.findIndex((l) => l.folder === folder);
	const prev = at > 0 ? layout.order[at - 1] : undefined;
	const named = nextLink(article);
	const told =
		named === null
			? undefined
			: layout.order.find(
					(l) => pagePath(folder, l.folder) === resolve(named.href, named.line).split('#')[0]
				);
	const next = told ?? (at >= 0 ? layout.order[at + 1] : undefined);
	const pager = (to: Listed | undefined, dir: 'prev' | 'next') =>
		to === undefined
			? ''
			: html`<a class="${dir}" href="${pageHref(folder, to.folder)}" rel="${dir}"><small>${dir === 'prev' ? 'Previous' : 'Next'}</small>${escape(to.title)}</a>`;
	const lead = leadOf(body);
	const text = told !== undefined && closesWithNext(article) ? body.slice(0, -1) : body;
	return reading({
		title: `${plain(article.title)} · Nightjar`,
		folder,
		layout,
		terms,
		group: layout.groups.find((g) => g.items.some((i) => i.folder === folder)) ?? null,
		heading: html`<h1 id="${escape(anchor)}">${inlineHtml(article.title, render)}</h1>`,
		lead: lead === null ? '' : inlineHtml(lead, render),
		content: html`${blocksHtml(lead === null ? text : text.slice(1), render)}
<footer class="foot">
<div class="pager">${pager(prev, 'prev')}${pager(next, 'next')}</div>
${meta(article.file, updated)}
</footer>`,
		toc: onThisPage(headingsOf(article)),
		definitions,
		...(aliases === undefined ? {} : { aliases })
	});
}

// The words of an index item after its link, as a sentence's start.
function sentence(rest: readonly Inline[]): readonly Inline[] {
	const when = whenOf(rest);
	const [first, ...others] = when;
	return first?.kind === 'text'
		? [{ ...first, text: first.text.charAt(0).toUpperCase() + first.text.slice(1) }, ...others]
		: when;
}

// The start page, drawn from the index: its opening text over the factory, then each group. Get started is the factory's lit front, Learn a line read in order, Help the morning; every other group is a sign with its list. A group is found by its heading's anchor, so a renamed one becomes a sign and none is lost.
function startPage(
	entry: Entry,
	layout: Layout,
	_updated: string | null,
	resolve: Resolve,
	dictionary: Dictionary | null,
	aliases?: Readonly<Record<string, string>>
): string {
	const { article, folder } = entry;
	const { body, render, terms, definitions } = marked(entry, resolve, dictionary);
	const [anchor = ''] = article.anchors;
	const first = body.findIndex((b) => b.kind === 'heading');
	const groups = body.flatMap((b, k) => {
		const list = body[k + 1];
		if (b.kind !== 'heading' || list?.kind !== 'list') return [];
		const items = list.items.map((item) => {
			const [line] = item.blocks;
			const [link, ...rest] = line?.kind === 'paragraph' ? line.text : [];
			const when = sentence(rest);
			return html`<li><h3>${inlineHtml(link === undefined ? [] : [link], render)}</h3>${when.length === 0 ? '' : html`<p>${inlineHtml(when, render)}</p>`}</li>`;
		});
		return [{ anchor: b.anchor, name: inlineHtml(b.text, render), items: joinHtml(items) }];
	});
	const place = (at: string, draw: (g: (typeof groups)[number]) => Html) =>
		groups.filter((g) => g.anchor === at).map(draw);
	// the first page of Help, for a reader whose build stopped
	const help = layout.groups.find((g) => g.anchor === 'help')?.items[0];
	const signs = groups.filter((g) => !['get-started', 'learn', 'help'].includes(g.anchor));
	return shell({
		title: plain(article.title),
		docs: '',
		folder,
		sky: 'evening',
		terms,
		contents: nav(layout, folder),
		main: html`<section class="hero sky">
<div class="in pitch">
<h1 id="${escape(anchor)}">${inlineHtml(article.title, render)}</h1>
<div>
<div class="lead">${blocksHtml(body.slice(0, first), render)}</div>
<button type="button" class="search-open ask" hidden><span>Search for a command, key or question</span><b>Search</b></button>
${help === undefined ? '' : html`<p class="stuck">Something stopped? <a href="${pageHref(folder, help.folder)}">${escape(help.title)}</a></p>`}
</div>
</div>
${factory('', 'evening')}
</section>
${place('get-started', (g) => html`<section class="front" id="${escape(g.anchor)}"><div class="in"><h2>${g.name}</h2><ul>${g.items}</ul></div></section>`)}
${place('learn', (g) => html`<section class="route" id="${escape(g.anchor)}"><div class="in"><h2>${g.name}</h2><div class="line"><div class="track" aria-hidden="true"><i></i></div><ol>${g.items}</ol></div></div></section>`)}
<div class="in signs">
${signs.map((g) => html`<section class="sign" id="${escape(g.anchor)}"><h2 class="sky" data-sky="${skyOf(g.anchor)}">${g.name}</h2><ul>${g.items}</ul></section>`)}
</div>
${place('help', (g) => html`<section class="help" id="${escape(g.anchor)}"><div class="in"><h2>${g.name}</h2><ul>${g.items}</ul></div></section>`)}`,
		definitions,
		...(aliases === undefined ? {} : { aliases })
	});
}

// A foot's line: where to edit the page's file, and the date git last changed it.
const meta = (file: string, updated: string | null): Html =>
	html`<p class="meta"><a href="${GITHUB}/blob/main/${escape(file)}">Edit on GitHub</a>${updated === null ? '' : html`<span>Updated <time datetime="${escape(updated)}">${escape(updated)}</time></span>`}</p>`;

// A page with text to read: an Article's, or the Changelog's.
interface Reading {
	// the document's title
	readonly title: string;
	readonly folder: string;
	readonly layout: Layout;
	readonly terms: boolean;
	// the group it is in, null for a page outside them
	readonly group: Layout['groups'][number] | null;
	readonly heading: Html;
	// the opening words under the title, or nothing
	readonly lead: Html | '';
	readonly content: Html;
	// the column of on-page headings, or nothing
	readonly toc: Html | '';
	readonly definitions: Html | '';
	readonly aliases?: Readonly<Record<string, string>>;
}

function reading(r: Reading): string {
	const { folder, group } = r;
	const sky = skyOf(group?.anchor ?? 'help');
	const side = nav(r.layout, folder);
	// Learn is read in order, so its pages say how far along they are
	const step =
		group?.anchor === 'learn' ? group.items.findIndex((i) => i.folder === folder) + 1 : 0;
	return shell({
		title: r.title,
		docs: '../',
		folder,
		sky,
		terms: r.terms,
		contents: side,
		main: html`<div class="head sky">
<div class="in"><div class="words">
<p class="crumb"><a href="../">Docs</a>${group === null ? '' : html` <span aria-hidden="true">/</span> <a href="../#${escape(group.anchor)}">${escape(group.name)}</a>`}${step === 0 ? '' : html`, ${step} of ${group?.items.length ?? 0}`}</p>
${r.heading}
${r.lead === '' ? '' : html`<p class="lead">${r.lead}</p>`}
</div></div>
${perch('../', sky)}
</div>
<div class="in cols">
<aside class="sidebar">${side}</aside>
<article class="article">
${r.content}
</article>
${r.toc}
</div>`,
		definitions: r.definitions,
		...(r.aliases === undefined ? {} : { aliases: r.aliases })
	});
}

interface Shell {
	// the document's title
	readonly title: string;
	readonly docs: DocsAt;
	// the page's folder, '' for the index, null for a page that is not one of the docs'
	readonly folder: string | null;
	readonly sky: Sky;
	// whether the page links a term, so it loads terms.js
	readonly terms: boolean;
	// the list of pages the Contents button opens on a narrow screen; none on the 404 page
	readonly contents?: Html;
	// what the page's `<main>` holds
	readonly main: Html;
	// the hidden definitions of the terms the page links, or nothing
	readonly definitions: Html | '';
	// where each of the page's moved heading anchors went (docs/redirects.json), which redirect.js sends a reader on to; none where it moved none
	readonly aliases?: Readonly<Record<string, string>>;
}

const PAGE_SCRIPT = 'page.js';

// The page around its content: the bar, the foot, the stylesheet and the scripts. It loads nothing from another origin.
function shell(s: Shell): string {
	const { docs } = s;
	const home = docs === '' ? './' : docs;
	return html`<!doctype html>
<html lang="en"${s.aliases === undefined ? '' : html` data-anchors="${escape(JSON.stringify(s.aliases))}"`}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(s.title)}</title>
${s.aliases === undefined ? '' : html`<script src="${docs}${REDIRECT_SCRIPT}"></script>`}
<link rel="preload" href="${docs}../fonts/schibsted-grotesk-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${docs}${STYLE}">
<script src="${docs}search.js" defer></script>
<script src="${docs}${PAGE_SCRIPT}" defer></script>
${s.terms ? html`<script src="${docs}terms.js" defer></script>` : ''}
</head>
<body data-sky="${s.sky}">
<a class="skip" href="#main">Skip to the text</a>
<header class="top"><div class="bar">
<a class="mark" href="${home}">Nightjar</a>
${s.contents === undefined ? '' : html`<details class="contents"><summary>Contents</summary>${s.contents}</details>`}
<nav class="site-nav" aria-label="Site">
<a class="wide" href="${docs}../">About</a>
<a class="wide" href="${docs}${CHANGELOG_DIR}/">Changelog</a>
<a class="wide" href="${GITHUB}">GitHub</a>
<button type="button" class="search-open find" aria-label="Search" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg><span>Search</span> <kbd></kbd></button>
</nav>
</div></header>
<main id="main" tabindex="-1">
${s.main}
</main>
<footer class="board"><div class="in">
<a class="mark" href="${home}">Nightjar</a>
<a href="${docs}../">About Nightjar</a>
<a href="${docs}${CHANGELOG_DIR}/">Changelog</a>
<a href="${GITHUB}">GitHub</a>
</div></footer>
${s.definitions}
</body>
</html>
`;
}

// The Changelog's page, a folder of its own under site-dist/.
export const CHANGELOG_DIR = 'changelog';
const CHANGELOG_TITLE = 'Changelog';

// The Changelog read from the repo at `root`, CHANGELOG.md and the entry files, newest first; a fault in its form fails with the file and line.
function readChangelog(root: string): {
	readonly files: readonly string[];
	readonly log: ChangelogEntry[];
} {
	const sources = readChangelogSources(root);
	if (sources.log === null)
		throw new ArticleError(CHANGELOG, 1, 'no CHANGELOG.md at the repo root');
	return {
		files: [CHANGELOG, ...sources.entries.map((e) => e.file)],
		log: allEntries(sources)
	};
}

// One entry: its kind as a tag, its name as a heading at its anchor (with the link button the Articles' headings have), its date, its lead, its rest, and its pointer line, muted.
function entryHtml(e: ChangelogEntry, r: Render): Html {
	const heading = blocksHtml(
		[
			{
				kind: 'heading',
				line: e.line,
				level: 3,
				text: [{ kind: 'text', text: e.name }],
				anchor: e.anchor
			}
		],
		r
	);
	const pointer =
		e.pointer === null
			? ''
			: html`<p class="pointer">${inlineHtml(linkIssues(e.pointer, e.line, `${GITHUB}/issues`), r)}</p>`;
	return html`<article class="entry">
<p class="kind-line"><span class="kind kind-${escape(e.kind.toLowerCase())}">${escape(e.kind)}</span></p>
${heading}
<p class="date"><time datetime="${escape(e.date)}">${escape(e.date)}</time></p>
<p class="lead">${inlineHtml(e.lead, r)}</p>
${blocksHtml(e.rest, r)}
${pointer}
</article>`;
}

// The Changelog's page: a section for each group of `byRelease`, Unreleased first and then each version, each entry in it at its anchor. `renderIn` renders the links of the entries of one file.
function changelogPage(
	releases: readonly ChangelogRelease[],
	layout: Layout,
	updated: string | null,
	renderIn: (file: string) => Render
): string {
	const render = renderIn(CHANGELOG);
	const sections = releases.map((release) => {
		const name = releaseName(release.version);
		const heading = blocksHtml(
			[
				{
					kind: 'heading',
					line: 1,
					level: 2,
					text: [{ kind: 'text', text: name }],
					anchor: releaseAnchor(release.version)
				}
			],
			render
		);
		return html`<section class="release">
${heading}
${joinHtml(
	release.entries.map((e) => entryHtml(e, renderIn(e.file))),
	html`\n`
)}
</section>`;
	});
	return reading({
		title: `${CHANGELOG_TITLE} · Nightjar`,
		folder: CHANGELOG_DIR,
		layout,
		terms: false,
		group: null,
		heading: html`<h1>${CHANGELOG_TITLE}</h1>`,
		lead: html`What each release of Nightjar added, improved and fixed, newest first. An entry under Unreleased is on <code>main</code> and in no release yet.`,
		content: html`${releases.length === 0 ? html`<p>Nothing is listed yet.</p>` : joinHtml(sections, html`\n`)}
<footer class="foot">
${meta(CHANGELOG, updated)}
</footer>`,
		toc: onThisPage(
			releases.map((r) => ({
				level: 2,
				anchor: releaseAnchor(r.version),
				text: releaseName(r.version)
			}))
		),
		definitions: ''
	});
}

// The Changelog in the docs' search: its page, and each entry as a result of its own, found by a word of its name. Where the index lists it in the Help group, its title and every entry are marked `help`, as an Article's lines are: the dialog lifts the Help group's lines after a question, and an entry left out would rank below its own page's title.
function changelogSearch(
	log: readonly ChangelogEntry[],
	when: string,
	help: boolean
): SearchEntry[] {
	return [
		{
			kind: 'title',
			text: CHANGELOG_TITLE,
			article: CHANGELOG_TITLE,
			url: `${CHANGELOG_DIR}/`,
			...(when === '' ? {} : { when }),
			...(help ? { help: true } : {})
		},
		...log.map((e): SearchEntry => ({
			kind: 'heading',
			text: e.name,
			article: CHANGELOG_TITLE,
			url: `${CHANGELOG_DIR}/#${e.anchor}`,
			...(help ? { help: true } : {})
		}))
	];
}

// The page shown for an address the site does not have.
function notFound(): string {
	return shell({
		title: 'Page not found · Nightjar',
		docs: DOCS_HOME,
		folder: null,
		sky: 'night',
		terms: false,
		main: html`<div class="lost sky"><div class="in">
<h1>Page not found</h1>
<p class="lead">This page is not on the site. <a href="${DOCS_HOME}">Go to the Nightjar docs</a>.</p>
</div>
${perch(DOCS_HOME, 'night')}
</div>`,
		definitions: ''
	});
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

// what a box of code is called, by its language
const KINDS: ReadonlyMap<string, Html> = new Map([
	['bash', html`Shell`],
	['sh', html`Shell`],
	['js', html`JavaScript`],
	['ts', html`TypeScript`],
	['markdown', html`Markdown`],
	['yaml', html`YAML`]
]);

// A dotted name, such as a key's path, may break after a dot and not only inside a word, so a narrow table shows it whole.
const dotted = (text: string): Html =>
	/^[^\s./]+(?:\.[^\s./]+)+$/.test(text)
		? joinHtml(text.split('.').map(escape), html`.<wbr>`)
		: escape(text);

// Which file a `json` block is: factory.json, unless its fence says `not factory.json: <which>` (scripts/docs-examples.ts). One with no outer braces is a part to add to the file.
function jsonFile(b: CodeBlock): Html {
	const other = /^not factory\.json:\s*(\S.*)$/.exec(b.info ?? '')?.[1];
	if (other !== undefined) return escape(other.charAt(0).toUpperCase() + other.slice(1));
	return b.code.trimStart().startsWith('{') ? html`factory.json` : html`Part of factory.json`;
}

// A block of code in its box: a command or a file has a Copy button, which page.js shows, and a file its kind above it, or its name where the block says which file it is. `text` is what a command prints, which nobody copies.
function codeBox(b: CodeBlock): Html {
	const one = b.code.trim().includes('\n') ? '' : ' one';
	const pre = html`<pre tabindex="0">${codeHtml(b)}</pre>`;
	return b.lang === 'text'
		? html`<div class="code${one}">${pre}</div>`
		: html`<div class="code file${one}" data-kind="${b.lang === 'json' ? jsonFile(b) : (KINDS.get(b.lang) ?? html`Text`)}">${pre}<button type="button" class="copy" hidden>Copy</button></div>`;
}

// The site's way to show an Article: its links resolved for this page, a term's link marked with its definition, a term's definition given its anchor on the dictionary's own page, and a `nightjar ui` picture as this deploy's copy, its dark twin for a dark scheme, sized as shot so the page does not move as it loads.
const siteRender = (resolve: Resolve, dictionary = false): Render => ({
	resolve,
	linkAttrs: (href) => termLinkAttrs(href, !dictionary),
	...(dictionary
		? {
				itemAttrs: (item) => {
					const anchor = itemTerm(item.blocks);
					return anchor === null ? joinHtml([]) : html`id="${escape(anchor)}"`;
				}
			}
		: {}),
	inlineCode: dotted,
	code: codeBox,
	table: (table) =>
		html`<div class="scroll" tabindex="0" role="region" aria-label="Table">${table}</div>`,
	picture: (b) => {
		if ('drawing' in b.picture) {
			const { width, height } = b.picture.viewport;
			return html`<p><img class="drawing" src="${escape(resolve(b.src, b.line))}" alt="${escape(b.alt)}" width="${width}" height="${height}"></p>`;
		}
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

// Runs a command of the site, printing a fault of an Article as its file, line and reason.
export async function command(run: () => void | Promise<void>): Promise<void> {
	try {
		await run();
	} catch (error) {
		if (!(error instanceof ArticleError)) throw error;
		console.error(`site: ${error.message}`);
		process.exit(1);
	}
}

// `npm run pages`
if (import.meta.filename === process.argv[1])
	await command(async () => {
		buildSite('.', gitDate('.'), 'write');
		// as prettier would write it, so the pre-commit hook takes the file as it is
		const options = (await resolveConfig(PAGES)) ?? {};
		writeFileSync(
			PAGES,
			await format(readFileSync(PAGES, 'utf8'), { ...options, filepath: PAGES })
		);
		console.log(`pages: ${PAGES} holds every page and anchor the site builds`);
	});
