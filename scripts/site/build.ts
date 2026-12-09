// The docs site (`npm run site`): the index, docs/articles/README.md, and every Article it lists, each read by the reader (scripts/site/reader.ts) and written as one static page in site-dist/. A link to another Article becomes a link to its page; a link to any other file of the repo, to that file on GitHub's main. A link to a file that does not exist, or to a heading the file does not have, fails the build with its file and line.
import {
	existsSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { join, posix } from 'node:path';
import { escape, html, joinHtml, type Html } from '../../src/html.js';
import {
	ArticleError,
	markdownAnchors,
	plain,
	readArticle,
	readIndex,
	type Article,
	type Block,
	type Inline
} from './reader.js';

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

// Turns a link's target into the address the page links to, or fails with the line it is on.
type Resolve = (href: string, line: number) => string;

// The site's pages, read from the repo at `root`.
export function buildSite(root: string): Page[] {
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
			folders.set(folder, path);
			entries.set(path, { folder, article: readArticle(path, read(path)) });
		}
	}
	for (const file of readdirSync(join(root, ARTICLES)).filter((f) => f.endsWith('.md'))) {
		const path = posix.join(ARTICLES, file);
		if (!entries.has(path))
			throw new ArticleError(path, 1, 'an Article the index does not list: add it to a group');
	}
	return [...entries.values()].map(({ folder, article }) => ({
		path: folder === '' ? 'index.html' : `${folder}/index.html`,
		html: page(article, folder === '', resolver(root, article, folder, entries))
	}));
}

// How one page's links resolve: to an Article's page, relative to this one; to a file of the repo on GitHub; or as written, for an address with a scheme.
function resolver(
	root: string,
	article: Article,
	folder: string,
	entries: ReadonlyMap<string, Entry>
): Resolve {
	const home = folder === '' ? '' : '../';
	return (href, line) => {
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

// A page: only the Article and a link back to the index; the layout comes later.
function page(article: Article, isIndex: boolean, resolve: Resolve): string {
	const title = plain(article.title);
	const [anchor = ''] = article.anchors;
	return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(isIndex ? title : `${title} · Nightjar`)}</title>
</head>
<body>
${isIndex ? '' : html`<nav><a href="../">Nightjar docs</a></nav>`}
<main>
<h1 id="${escape(anchor)}">${inline(article.title, resolve)}</h1>
${blocks(article.blocks, resolve)}
</main>
</body>
</html>
`;
}

function inline(items: readonly Inline[], resolve: Resolve): Html {
	return joinHtml(
		items.map((i) => {
			switch (i.kind) {
				case 'text':
					return escape(i.text);
				case 'code':
					return html`<code>${escape(i.text)}</code>`;
				case 'strong':
					return html`<strong>${inline(i.children, resolve)}</strong>`;
				case 'emphasis':
					return html`<em>${inline(i.children, resolve)}</em>`;
				case 'link':
					return html`<a href="${escape(resolve(i.href, i.line))}">${inline(i.children, resolve)}</a>`;
			}
		})
	);
}

const ALIGN = { left: 'left', center: 'center', right: 'right' } as const;
const cellStyle = (align: 'left' | 'center' | 'right' | null) =>
	align === null ? '' : html` style="text-align: ${ALIGN[align]}"`;

function block(b: Block, resolve: Resolve): Html {
	switch (b.kind) {
		case 'heading':
			return html`<h${b.level} id="${escape(b.anchor)}">${inline(b.text, resolve)}</h${b.level}>`;
		case 'paragraph':
			return html`<p>${inline(b.text, resolve)}</p>`;
		case 'code':
			return html`<pre><code${b.lang === '' ? '' : html` class="language-${escape(b.lang)}"`}>${escape(b.code)}</code></pre>`;
		case 'quote':
			return html`<blockquote>${blocks(b.blocks, resolve)}</blockquote>`;
		case 'image':
			return html`<p><img src="${escape(resolve(b.src, b.line))}" alt="${escape(b.alt)}"></p>`;
		case 'table': {
			const row = (cells: readonly (readonly Inline[])[], tag: 'th' | 'td') =>
				html`<tr>${cells.map((c, k) => html`<${tag}${cellStyle(b.align[k] ?? null)}>${inline(c, resolve)}</${tag}>`)}</tr>`;
			return html`<table><thead>${row(b.head, 'th')}</thead><tbody>${b.rows.map((r) => row(r, 'td'))}</tbody></table>`;
		}
		case 'list': {
			const items = b.items.map((item) => {
				const [only] = item.blocks;
				// an item that is one paragraph shows its text alone, as GitHub shows a tight list
				const body =
					item.blocks.length === 1 && only?.kind === 'paragraph'
						? inline(only.text, resolve)
						: blocks(item.blocks, resolve);
				if (item.task === null) return html`<li>${body}</li>`;
				const box = item.task === 'done' ? ' checked' : '';
				return html`<li class="task"><input type="checkbox" disabled${box}> ${body}</li>`;
			});
			return b.ordered
				? html`<ol${b.start === 1 ? '' : html` start="${b.start}"`}>${items}</ol>`
				: html`<ul>${items}</ul>`;
		}
	}
}

const blocks = (list: readonly Block[], resolve: Resolve): Html =>
	joinHtml(
		list.map((b) => block(b, resolve)),
		html`\n`
	);

// Writes the pages under `out`, emptied first so a page whose Article is gone goes too.
export function writeSite(out: string, pages: readonly Page[]): void {
	rmSync(out, { recursive: true, force: true });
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
