// The Handbook: the Articles of docs/articles, shipped with Nightjar and read by its own reader, as `nightjar ui` shows them at /docs, under the name Docs. Each Article is known by its file's name without `.md` (`ui`, `cli`), as the docs site names its page, the index (README.md) by ''. How this works, the dialog a page's ? button opens, is read from it and never written: the page's section of its Article, that section's first paragraph, its headings, and Read more at the section.
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	ArticleError,
	plain,
	readArticle,
	readIndex,
	type Article,
	type Block,
	type Inline
} from './reader.js';
import { REDIRECTS, readRedirects, type Redirects } from './redirects.js';
import type { SearchEntry } from './search.js';
import { WORDS, readTerms, type Term } from './terms.js';

export const ARTICLES = 'docs/articles';
export const INDEX = `${ARTICLES}/README.md`;
export const HANDBOOK_PATH = '/docs';
// where it was before the page called it Docs, which leads there so a kept address still opens
export const OLD_HANDBOOK_PATH = '/handbook';
// the Changelog's file: the index may list it (its Help group does), but it is no Article, so the Handbook leaves it out and the docs site writes its page apart
export const CHANGELOG = 'CHANGELOG.md';

// the package's own folder: this module sits one folder under src/ (or dist/), which sits under it
export const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));

export interface Listed {
	readonly slug: string;
	readonly title: string;
	// the title as the index writes it, its code spans kept
	readonly name: readonly Inline[];
	// the reader's situation the index gives it ("you are setting up your machine"), '' where it gives none
	readonly when: string;
}

export interface Handbook {
	readonly index: Article;
	readonly groups: readonly { readonly name: string; readonly items: readonly Listed[] }[];
	// every Article by its slug, the index's '' among them
	readonly articles: ReadonlyMap<string, Article>;
	// each Article's slug by its path under the repo, such as `docs/articles/reference/cli.md` to `cli`
	readonly slugs: ReadonlyMap<string, string>;
	// the terms "Words you'll meet" defines, and its slug, where the index lists it (ADR 0053); none where it does not
	readonly terms: readonly Term[];
	readonly words: string | null;
	// what docs/redirects.json moves (src/handbook/redirects.ts), by slug: for a gone Article, the Handbook address it goes to; for any Article, where each of its old heading anchors went
	readonly moved: ReadonlyMap<string, Moved>;
}

export interface Moved {
	// null for an Article the Handbook still has, which moves anchors alone
	readonly to: string | null;
	readonly anchors: Readonly<Record<string, string>>;
}

/** The Handbook read from the repo or package at `root`; fails with an ArticleError where the reader does. Each Article is known by its file's name without `.md`, as the docs site names its page. */
export function readHandbook(root: string = PACKAGE_ROOT): Handbook {
	const read = (path: string) => readFileSync(join(root, path), 'utf8');
	const index = readIndex(INDEX, read(INDEX));
	const articles = new Map<string, Article>([['', index.article]]);
	const slugs = new Map<string, string>([[INDEX, '']]);
	const groups = index.groups
		.map((g) => ({
			name: g.name,
			items: g.articles.flatMap((a): Listed[] => {
				const path = posix.normalize(posix.join(ARTICLES, a.href));
				// the Changelog is no Article: the docs site gives it a page of its own
				if (path === CHANGELOG) return [];
				if (!path.endsWith('.md') || a.href.includes('#') || /^[a-z][a-z0-9+.-]*:/i.test(a.href))
					throw new ArticleError(INDEX, a.line, `${a.href} is not an Article: list a .md file`);
				const slug = posix.basename(path, '.md');
				if (!articles.has(slug)) articles.set(slug, readArticle(path, read(path)));
				slugs.set(path, slug);
				return [{ slug, title: plain(a.title), name: a.title, when: plain(a.when) }];
			})
		}))
		.filter((g) => g.items.length > 0);
	const words = slugs.get(WORDS) ?? null;
	const dictionary = words === null ? undefined : articles.get(words);
	const terms = dictionary === undefined ? [] : readTerms(dictionary);
	const moved = existsSync(join(root, REDIRECTS))
		? movedArticles(readRedirects(read(REDIRECTS)), slugs)
		: new Map<string, Moved>();
	return { index: index.article, groups, articles, slugs, terms, words, moved };
}

// The redirects as Handbook addresses. A link the Handbook has no Article for leads to the Handbook's own page, a gone Article an Article has again keeps only its anchors, and an Article gone with no target is left out: the docs site's build fails all three, so none ships.
function movedArticles(
	redirects: Redirects,
	slugs: ReadonlyMap<string, string>
): Map<string, Moved> {
	const href = (link: string) => {
		const hash = link.indexOf('#');
		const path = posix.normalize(
			posix.join(posix.dirname(REDIRECTS), hash < 0 ? link : link.slice(0, hash))
		);
		const slug = slugs.get(path);
		return slug === undefined
			? HANDBOOK_PATH
			: handbookHref(slug, hash < 0 ? '' : link.slice(hash + 1));
	};
	const taken = new Set(slugs.values());
	return new Map(
		Object.entries(redirects)
			.filter(([slug, r]) => taken.has(slug) || r.to !== undefined)
			.map(([slug, r]) => [
				slug,
				{
					to: taken.has(slug) || r.to === undefined ? null : href(r.to),
					anchors: Object.fromEntries(
						Object.entries(r.anchors).map(([anchor, link]) => [anchor, href(link)])
					)
				}
			])
	);
}

let cached: Handbook | null = null;

/** The package's Handbook, read once; null where its Articles cannot be read, so a page goes on without it. */
export function shippedHandbook(): Handbook | null {
	if (cached !== null) return cached;
	try {
		cached = readHandbook();
		return cached;
	} catch {
		return null;
	}
}

/** The Handbook's address of an Article, at a heading of it when one is given. */
export const handbookHref = (slug: string, anchor = ''): string =>
	`${HANDBOOK_PATH}${slug === '' ? '' : `/${slug}`}${anchor === '' ? '' : `#${anchor}`}`;

export interface Heading {
	readonly text: string;
	readonly anchor: string;
}

export interface Section {
	readonly title: string;
	// what it is for, in one sentence: the first of the first paragraph under it; null where it opens on anything else
	readonly lead: readonly Inline[] | null;
	// the headings one level under it: an Article's `##`s, a `##` section's `###`s
	readonly headings: readonly Heading[];
}

/** A paragraph's first sentence: up to the first full stop, question or exclamation mark followed by a space in its plain text, as marks inside code, a link or bold never end one. */
export function firstSentence(text: readonly Inline[]): readonly Inline[] {
	const out: Inline[] = [];
	for (const i of text) {
		if (i.kind !== 'text') {
			out.push(i);
			continue;
		}
		const end = /[.?!](?=\s)/.exec(i.text);
		if (end === null) {
			out.push(i);
			continue;
		}
		out.push({ kind: 'text', text: i.text.slice(0, end.index + 1) });
		return out;
	}
	return out;
}

const headingOf = (b: Extract<Block, { kind: 'heading' }>): Heading => ({
	text: plain(b.text),
	anchor: b.anchor
});

/** An Article's section at `anchor`, or the whole Article for ''; null for a heading it lacks. */
export function sectionOf(article: Article, anchor = ''): Section | null {
	const at =
		anchor === ''
			? -1
			: article.blocks.findIndex((b) => b.kind === 'heading' && b.anchor === anchor);
	const head = at < 0 ? undefined : article.blocks[at];
	if (anchor !== '' && head?.kind !== 'heading') return null;
	const level = head?.kind === 'heading' ? head.level : 1;
	const rest = article.blocks.slice(at + 1);
	const end = rest.findIndex((b) => b.kind === 'heading' && b.level <= level);
	const body = end < 0 ? rest : rest.slice(0, end);
	const first = body[0];
	return {
		title: head?.kind === 'heading' ? plain(head.text) : plain(article.title),
		lead: first?.kind === 'paragraph' ? firstSentence(first.text) : null,
		headings: body.flatMap((b) =>
			b.kind === 'heading' && b.level === level + 1 ? [headingOf(b)] : []
		)
	};
}

// The key terms a run of inline text names: its bold words and its code spans, each whole, as a reader would type one; a code span between backticks, so a dialog shows it as code and a bold word as words.
function inlineTerms(text: readonly Inline[]): string[] {
	return text.flatMap((i): string[] =>
		i.kind === 'code'
			? [`\`${i.text}\``]
			: i.kind === 'strong'
				? [plain(i.children)]
				: i.kind === 'text'
					? []
					: inlineTerms(i.children)
	);
}

// The key terms of a run of blocks, a fenced block's code apart: what a reader looks a section up by.
function blockTerms(blocks: readonly Block[]): string[] {
	return blocks.flatMap((b): string[] =>
		b.kind === 'paragraph'
			? inlineTerms(b.text)
			: b.kind === 'list'
				? b.items.flatMap((item) => blockTerms(item.blocks))
				: b.kind === 'table'
					? [...b.head, ...b.rows.flat()].flatMap(inlineTerms)
					: b.kind === 'quote' || b.kind === 'details'
						? blockTerms(b.blocks)
						: []
	);
}

// the longest term kept: a whole command line names nothing a reader types
const TERM_MAX = 40;

// a term as it is compared with another: its backticks and case apart
const termKey = (term: string): string => term.replace(/^`|`$/g, '').toLowerCase();

// A section's terms as one entry holds them: each once, its trailing punctuation dropped ("file." is the word file), none its own words already are.
function termsOf(blocks: readonly Block[], own: string): string[] {
	const seen = new Set(own.toLowerCase().split(/\s+/));
	const kept: string[] = [];
	for (const term of blockTerms(blocks)) {
		const code = term.startsWith('`');
		const bare = term
			.replace(/^`|`$/g, '')
			.trim()
			.replace(/[.,:;!?]+$/, '');
		if (bare === '' || bare.length > TERM_MAX || seen.has(bare.toLowerCase())) continue;
		seen.add(bare.toLowerCase());
		kept.push(code ? `\`${bare}\`` : bare);
	}
	return kept;
}

// Where a run of inline text holds code, as [from, to) ranges of its plain text.
function codeRanges(text: readonly Inline[], from = 0): [number, number][] {
	const ranges: [number, number][] = [];
	let at = from;
	for (const i of text) {
		if (i.kind === 'code') ranges.push([at, at + i.text.length]);
		else if (i.kind !== 'text') ranges.push(...codeRanges(i.children, at));
		at += i.kind === 'text' || i.kind === 'code' ? i.text.length : plain(i.children).length;
	}
	return ranges;
}

// the index's group whose Articles a question lifts in the docs' search (src/handbook/search.ts)
export const HELP_GROUP = 'Help';

// the most of the entries a term may be written under and still find a section: one written under more (`factory.json`) finds them all, so it is dropped, and each finds it by its own words
export const COMMON_TERMS = 0.1;

/** The docs' search lines with every term dropped that more than `share` of them carry, case ignored: the docs site and the Handbook both index the Articles so. */
export function withoutCommonTerms(
	entries: readonly SearchEntry[],
	share = COMMON_TERMS
): SearchEntry[] {
	const carried = new Map<string, number>();
	for (const e of entries)
		for (const t of new Set((e.terms ?? []).map(termKey)))
			carried.set(t, (carried.get(t) ?? 0) + 1);
	const most = entries.length * share;
	return entries.map((e) => {
		if (e.terms === undefined) return e;
		const { terms, ...rest } = e;
		const kept = terms.filter((t) => (carried.get(termKey(t)) ?? 0) <= most);
		return kept.length === 0 ? rest : { ...rest, terms: kept };
	});
}

/** An Article's lines of the docs' search (src/handbook/search.ts), each marked `help` where the Article is one of the Help group: its title, with its situation, then each of its `##` and `###` headings, each at the address `url` gives its anchor ('' for the Article itself), and each with the key terms (bold words and code spans) of the text under it up to the next heading. The docs site and the Handbook both index the Articles so. */
export function articleEntries(
	article: Article,
	url: (anchor: string) => string,
	when = '',
	help = false
): SearchEntry[] {
	const title = plain(article.title);
	const starts = article.blocks.flatMap((b, at) => (b.kind === 'heading' ? [at] : []));
	const under = (from: number, to: number | undefined) => article.blocks.slice(from, to);
	const withTerms = (terms: string[]) => (terms.length === 0 ? {} : { terms });
	const withCode = (text: readonly Inline[]) => {
		const code = codeRanges(text);
		return code.length === 0 ? {} : { code };
	};
	const helps = help ? { help: true } : {};
	return [
		{
			kind: 'title',
			text: title,
			article: title,
			url: url(''),
			...(when === '' ? {} : { when }),
			...withTerms(termsOf(under(0, starts[0]), title)),
			...withCode(article.title),
			...helps
		},
		...starts.flatMap((at, n): SearchEntry[] => {
			const b = article.blocks[at];
			if (b?.kind !== 'heading') return [];
			const text = plain(b.text);
			return [
				{
					kind: 'heading',
					text,
					article: title,
					url: url(b.anchor),
					...withTerms(termsOf(under(at + 1, starts[n + 1]), text)),
					...withCode(b.text),
					...helps
				}
			];
		})
	];
}

/** The Handbook's search: every Article the index lists, in its order, each at its Handbook address, its common terms dropped. */
export function handbookEntries(handbook: Handbook): SearchEntry[] {
	return withoutCommonTerms(
		handbook.groups.flatMap((g) =>
			g.items.flatMap((i) => {
				const article = handbook.articles.get(i.slug);
				return article === undefined
					? []
					: articleEntries(
							article,
							(anchor) => handbookHref(i.slug, anchor),
							i.when,
							g.name === HELP_GROUP
						);
			})
		)
	);
}
