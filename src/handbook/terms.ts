// The words "Words you'll meet" (docs/articles/words.md) defines, read from its tree, and an Article's blocks with the first use of each made a link to its definition (docs/adr/0053-a-term-links-to-its-definition-the-first-time-a-section-uses-it.md). The docs site and the Handbook draw such a link with the definition beside it; the Markdown is never changed, so GitHub shows the Article as it was written.
import { posix } from 'node:path';
import { ArticleError, plain, slug, type Article, type Block, type Inline } from './reader.js';

// The Article whose lists define the terms.
export const WORDS = 'docs/articles/words.md';

// The Articles `npm run reference` writes, one `##` a key, command or Signal: a term is linked once a page there, not once a section.
const REFERENCE = 'docs/articles/reference/';

// What a link to a term's definition points at, before the page resolves it: `term:` and the definition's anchor.
export const TERM_HREF = 'term:';

export interface Term {
	// the word as the dictionary writes it, which an Article must use in that case: `Feature`, `sandbox`
	readonly name: string;
	// the definition's anchor on the dictionary's page, such as `term-code-host`
	readonly anchor: string;
	// what it means, its code kept, without a closing "See …"
	readonly text: readonly Inline[];
	// the same as plain text
	readonly definition: string;
	// the Article a closing "See [Article](file.md)" names, which explains the word in full, so it links none of its own uses; null where there is no such link
	readonly home: string | null;
	// the definition's line in the dictionary
	readonly line: number;
}

export const termAnchor = (name: string): string => `term-${slug(name)}`;

interface Defined {
	readonly names: string[];
	readonly text: Inline[];
	readonly home: string | null;
}

// A definition's words with a closing "See [Article](file.md)." taken off, and the file that link names.
function withoutSee(rest: readonly Inline[]): { text: Inline[]; href: string | null } {
	const n = rest.length;
	const [before, link, after] = [rest[n - 3], rest[n - 2], rest[n - 1]];
	if (
		before?.kind !== 'text' ||
		link?.kind !== 'link' ||
		after?.kind !== 'text' ||
		after.text.trim() !== '.' ||
		!/(?:^|\s)See $/.test(before.text)
	)
		return { text: [...rest], href: null };
	const kept = before.text.replace(/\s*See $/, '');
	return {
		text: [
			...rest.slice(0, n - 3),
			...(kept === '' ? [] : [{ kind: 'text' as const, text: kept }])
		],
		href: link.href
	};
}

// A list item that defines a term: its first paragraph starts with the word in bold, then a colon and what it means. `**CLAUDE.md** or **AGENTS.md**: …` defines both words, at the first one's anchor.
function definedBy(text: readonly Inline[]): Defined | null {
	const names: string[] = [];
	for (const [k, i] of text.entries()) {
		if (i.kind === 'strong') {
			names.push(plain(i.children));
			continue;
		}
		if (i.kind !== 'text' || names.length === 0) return null;
		if (i.text === ' or ') continue;
		if (!i.text.startsWith(': ')) return null;
		const { text: words, href } = withoutSee([
			{ kind: 'text', text: i.text.slice(2) },
			...text.slice(k + 1)
		]);
		const target = href === null || /^[a-z][a-z0-9+.-]*:/i.test(href) ? null : href.split('#')[0];
		const home =
			target === undefined || target === null || target === ''
				? null
				: posix.normalize(posix.join(posix.dirname(WORDS), target));
		return { names, text: words, home };
	}
	return null;
}

// Every term the dictionary's lists define, in its order. A word defined twice fails with the line of the second.
export function readTerms(article: Article): Term[] {
	const terms: Term[] = [];
	const seen = new Set<string>();
	const walk = (blocks: readonly Block[]) => {
		for (const b of blocks) {
			if (b.kind === 'quote') walk(b.blocks);
			if (b.kind !== 'list') continue;
			for (const item of b.items) {
				const [first] = item.blocks;
				const found = first?.kind === 'paragraph' ? definedBy(first.text) : null;
				if (found !== null) {
					const [lead = ''] = found.names;
					for (const name of found.names) {
						if (seen.has(name))
							throw new ArticleError(article.file, item.line, `${name} is defined twice`);
						seen.add(name);
						terms.push({
							name,
							anchor: termAnchor(lead),
							text: found.text,
							definition: plain(found.text).trim(),
							home: found.home,
							line: item.line
						});
					}
				}
				walk(item.blocks);
			}
		}
	};
	walk(article.blocks);
	return terms;
}

// The anchor of the term a list item defines, or null: the dictionary's page gives the item this id.
export function itemTerm(blocks: readonly Block[]): string | null {
	const [first] = blocks;
	const found = first?.kind === 'paragraph' ? definedBy(first.text) : null;
	const [lead] = found?.names ?? [];
	return lead === undefined ? null : termAnchor(lead);
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// A lowercase term as the start of a sentence writes it: `Quick round` for `quick round`.
const capitalised = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1);
const lowercase = (name: string): boolean => /^\p{Ll}/u.test(name);

// The names a term is found by: its own, and a lowercase one's capitalised form, which counts only where a sentence starts.
const namesOf = (term: Term): string[] =>
	lowercase(term.name) ? [term.name, capitalised(term.name)] : [term.name];

// Where a term is a word of its own: no letter, digit or hyphen on either side. A plural `s` belongs to it.
const finder = (terms: readonly Term[]): RegExp | null => {
	if (terms.length === 0) return null;
	// the longest first, so `Review round` is found before `Review`
	const names = terms.flatMap(namesOf).sort((a, b) => b.length - a.length);
	return new RegExp(
		`(?<![\\p{L}\\p{N}-])(${names.map(escapeRegExp).join('|')})s?(?![\\p{L}\\p{N}-])`,
		'gu'
	);
};

// Phrases a term's word sits in without meaning the term: Go the language, a Tracker module (an adapter), the Model defaults of a repo, check as a verb. A word inside one is never linked.
const NOT_TERMS: readonly RegExp[] = [
	/\b(?:Python|Node|Rust|Java|Ruby|Kotlin|Swift|TypeScript),? (?:or |and )?Go\b/g,
	/\bGo(?:,| or| and) (?:Python|Node|Rust|Java|Ruby|Kotlin|Swift|TypeScript)\b/g,
	/\b(?:Tracker|Code host) modules?\b/g,
	/\bModel defaults\b/g,
	/\b(?:[Tt]o|and|will|you|can|then|[Pp]lease|[Dd]o not|[Dd]on't) check\b/g
];

// The spans of `text` that NOT_TERMS covers.
const notTermSpans = (text: string): [number, number][] =>
	NOT_TERMS.flatMap((re) =>
		[...text.matchAll(re)].map((m): [number, number] => [m.index, m.index + m[0].length])
	);

// Terms whose word is also a common verb or a name of other things, linked only after these words: `check` is the repo's check after "the" or "your", not "checks your machine" or "the config check".
const ONLY_AFTER: Readonly<Record<string, RegExp>> = {
	check: /(?:\b[Tt]he|\b[Yy]our|\b[Ii]ts|'s) $/
};

// The words after a capitalised word that make it a verb at the start of a sentence: "Review the draft", "Check that it runs", "Go to the Fleet". Before any other word it is the term: "Tickets block others".
const VERB_NEXT = new Set(
	'the a an your it its this that these those each every all to on out back ahead through over up down in for with what how whether if from one any them'.split(
		' '
	)
);

// Before `at` the sentence starts: nothing but space since the block began, the end of a sentence, or an opening quote, as of a message the page shows.
const sentenceStart = (before: string, blockStart: boolean) =>
	(blockStart && before.trim() === '') || /(?:[.!?:]\s+|["“‘(])$/.test(before);

// A word at the start of a sentence is taken for a verb, and left alone, when the next word is one VERB_NEXT holds.
const reads = (after: string): 'verb' | 'term' => {
	const next = /^\s+([\p{L}']+)/u.exec(after)?.[1]?.toLowerCase();
	return next !== undefined && VERB_NEXT.has(next) ? 'verb' : 'term';
};

interface Marking {
	readonly find: RegExp;
	readonly byName: ReadonlyMap<string, Term>;
	// the terms linked so far in this scope
	seen: Set<string>;
	// where the seen terms start over: each `##`, each list item (the dictionary's own entries), or never (a page)
	readonly scope: Scope;
}

export type Scope = 'section' | 'page' | 'item';

// the term a bold run is, whole: an Article defining or naming the word itself, which links nothing
const boldTerm = (children: readonly Inline[], m: Marking): boolean => {
	const words = plain(children);
	return m.byName.has(words) || (words.endsWith('s') && m.byName.has(words.slice(0, -1)));
};

function markText(text: string, line: number, blockStart: boolean, m: Marking): Inline[] {
	const out: Inline[] = [];
	const spans = notTermSpans(text);
	let from = 0;
	for (const match of text.matchAll(m.find)) {
		const name = match[1] ?? '';
		const term = m.byName.get(name);
		const at = match.index;
		const end = at + match[0].length;
		if (term === undefined || m.seen.has(term.anchor)) continue;
		if (spans.some(([s, e]) => at < e && end > s)) continue;
		const starts = sentenceStart(text.slice(0, at), blockStart);
		// a lowercase term capitalised mid-sentence is some other name
		if (name !== term.name && !starts) continue;
		const after = ONLY_AFTER[term.name];
		if (after !== undefined && !after.test(text.slice(0, at))) continue;
		if (starts && reads(text.slice(end)) === 'verb') continue;
		m.seen.add(term.anchor);
		if (at > from) out.push({ kind: 'text', text: text.slice(from, at) });
		out.push({
			kind: 'link',
			href: `${TERM_HREF}${term.anchor}`,
			line,
			children: [{ kind: 'text', text: match[0] }]
		});
		from = end;
	}
	if (from === 0) return [{ kind: 'text', text }];
	if (from < text.length) out.push({ kind: 'text', text: text.slice(from) });
	return out;
}

// Inline text with its unlinked terms linked; code, the words of a link and a bold run that is a term whole stay as they are.
function markInlines(
	items: readonly Inline[],
	line: number,
	blockStart: boolean,
	m: Marking
): Inline[] {
	return items.flatMap((i, k): Inline[] => {
		const start = blockStart && k === 0;
		switch (i.kind) {
			case 'text':
				return markText(i.text, line, start, m);
			case 'strong':
			case 'emphasis':
				return boldTerm(i.children, m)
					? [i]
					: [{ ...i, children: markInlines(i.children, line, start, m) }];
			case 'code':
			case 'link':
				return [i];
		}
	});
}

function markBlock(b: Block, m: Marking): Block {
	switch (b.kind) {
		case 'paragraph':
			return { ...b, text: markInlines(b.text, b.line, true, m) };
		case 'list':
			return {
				...b,
				items: b.items.map((item) => {
					if (m.scope === 'item') m.seen = new Set();
					return { ...item, blocks: item.blocks.map((inner) => markBlock(inner, m)) };
				})
			};
		case 'quote':
		case 'details':
			return { ...b, blocks: b.blocks.map((inner) => markBlock(inner, m)) };
		case 'table':
			return {
				...b,
				head: b.head.map((cell) => markInlines(cell, b.line, true, m)),
				rows: b.rows.map((row) => row.map((cell) => markInlines(cell, b.line, true, m)))
			};
		case 'heading':
		case 'code':
		case 'image':
		case 'picture':
			return b;
	}
}

// An Article's blocks with the first use of each term in a scope a link to `term:` and its anchor: in a section (the part before the first `##` and each `##` on, a `###` belonging to its `##`), on the whole page, or in each list item. Headings are never marked; nor a word in a phrase that means something else, nor one at the start of a sentence that reads as a verb.
export function markTerms(
	blocks: readonly Block[],
	terms: readonly Term[],
	scope: Scope = 'section'
): Block[] {
	const find = finder(terms);
	if (find === null) return [...blocks];
	const m: Marking = {
		find,
		byName: new Map(terms.flatMap((t) => namesOf(t).map((n) => [n, t] as const))),
		seen: new Set(),
		scope
	};
	return blocks.map((b) => {
		if (scope === 'section' && b.kind === 'heading' && b.level === 2) m.seen = new Set();
		return markBlock(b, m);
	});
}

// An Article's blocks as a page shows them: the dictionary links the other terms its entries use, entry by entry; a reference Article links each term once; any other links each once a section. No Article links a term it is the home of.
export function markArticle(article: Article, terms: readonly Term[]): Block[] {
	const scope: Scope =
		article.file === WORDS ? 'item' : article.file.startsWith(REFERENCE) ? 'page' : 'section';
	const own = terms.filter((t) => t.home !== article.file);
	return markTerms(article.blocks, own, scope);
}

// The anchors of the terms the blocks link to, in the order they first do.
export function linkedTerms(blocks: readonly Block[]): string[] {
	const found = new Set<string>();
	const inlines = (items: readonly Inline[]) => {
		for (const i of items) {
			if (i.kind === 'link' && i.href.startsWith(TERM_HREF))
				found.add(i.href.slice(TERM_HREF.length));
			if (i.kind === 'strong' || i.kind === 'emphasis') inlines(i.children);
		}
	};
	const walk = (list: readonly Block[]) => {
		for (const b of list) {
			if (b.kind === 'paragraph') inlines(b.text);
			if (b.kind === 'list') for (const item of b.items) walk(item.blocks);
			if (b.kind === 'quote' || b.kind === 'details') walk(b.blocks);
			if (b.kind === 'table') for (const cell of [...b.head, ...b.rows.flat()]) inlines(cell);
		}
	};
	walk(blocks);
	return [...found];
}

// The prose of blocks, without headings, code or the words of a link.
function prose(blocks: readonly Block[]): string {
	const inlines = (items: readonly Inline[]): string =>
		items
			.map((i) =>
				i.kind === 'text'
					? i.text
					: i.kind === 'strong' || i.kind === 'emphasis'
						? inlines(i.children)
						: ' '
			)
			.join('');
	return blocks
		.map((b) => {
			switch (b.kind) {
				case 'paragraph':
					return inlines(b.text);
				case 'list':
					return b.items.map((item) => prose(item.blocks)).join('\n');
				case 'quote':
				case 'details':
					return prose(b.blocks);
				case 'table':
					return [...b.head, ...b.rows.flat()].map(inlines).join('\n');
				default:
					return '';
			}
		})
		.join('\n');
}

/** The terms no Article links, though one writes the word in another case ("Sandbox" defined, "sandbox" written): the dictionary's case is the one the Articles must use, so each says how they write it. A term no Article writes at all is not one of them. */
export function neverMarked(
	terms: readonly Term[],
	articles: readonly Article[]
): { term: Term; written: string }[] {
	const pages = articles.filter((a) => a.file !== WORDS);
	const marked = new Set(pages.flatMap((a) => linkedTerms(markArticle(a, terms))));
	return terms.flatMap((term) => {
		if (marked.has(term.anchor)) return [];
		const word = new RegExp(
			`(?<![\\p{L}\\p{N}-])${escapeRegExp(term.name)}s?(?![\\p{L}\\p{N}-])`,
			'iu'
		);
		for (const a of pages) {
			if (a.file === term.home) continue;
			const written = word.exec(prose(a.blocks))?.[0];
			if (written !== undefined) return [{ term, written }];
		}
		return [];
	});
}
