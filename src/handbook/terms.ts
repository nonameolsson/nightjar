// The words "Words you'll meet" (docs/articles/words.md) defines, read from its tree, and an Article's blocks with the first use of each in every section made a link to its definition (docs/adr/0053-a-term-links-to-its-definition-the-first-time-a-section-uses-it.md). The docs site draws such a link with the definition beside it; the Markdown is never changed, so GitHub shows the Article as it was written.
import { ArticleError, plain, slug, type Article, type Block, type Inline } from './reader.js';

// The Article whose lists define the terms.
export const WORDS = 'docs/articles/words.md';

// What a link to a term's definition points at, before the page resolves it: `term:` and the definition's anchor.
export const TERM_HREF = 'term:';

export interface Term {
	// the word as the dictionary writes it, which an Article must use in that case
	readonly name: string;
	// the definition's anchor on the dictionary's page, such as `term-code-host`
	readonly anchor: string;
	// what it means, as plain text, without a closing "See …"
	readonly definition: string;
}

export const termAnchor = (name: string): string => `term-${slug(name)}`;

// A list item that defines a term: its first paragraph starts with the word in bold, then a colon and what it means. `**CLAUDE.md** or **AGENTS.md**: …` defines both words, at the first one's anchor.
function definedBy(text: readonly Inline[]): { names: string[]; definition: string } | null {
	const names: string[] = [];
	for (const [k, i] of text.entries()) {
		if (i.kind === 'strong') {
			names.push(plain(i.children));
			continue;
		}
		if (i.kind !== 'text' || names.length === 0) return null;
		if (i.text === ' or ') continue;
		if (!i.text.startsWith(': ')) return null;
		const definition = plain([{ kind: 'text', text: i.text.slice(2) }, ...text.slice(k + 1)]);
		// a closing "See …" names a link, which a definition shown beside the word has no use for
		return { names, definition: definition.replace(/\s*See [^.]*\.$/, '').trim() };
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
						terms.push({ name, anchor: termAnchor(lead), definition: found.definition });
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

// Where a term is a word of its own: no letter, digit or hyphen on either side. A plural `s` belongs to it.
const finder = (terms: readonly Term[]): RegExp | null => {
	if (terms.length === 0) return null;
	// the longest first, so `Review round` is found before `Review`
	const names = [...terms].map((t) => t.name).sort((a, b) => b.length - a.length);
	return new RegExp(
		`(?<![\\p{L}\\p{N}-])(${names.map(escapeRegExp).join('|')})s?(?![\\p{L}\\p{N}-])`,
		'gu'
	);
};

// Before `at` the sentence starts: nothing but space since the block began, the end of a sentence, or an opening quote, as of a message the page shows. A capitalised word there may be any word ("Check the Logbook"), so it is not taken for a term.
const sentenceStart = (before: string, blockStart: boolean) =>
	(blockStart && before.trim() === '') || /(?:[.!?:]\s+|["“‘(])$/.test(before);

interface Marking {
	readonly find: RegExp;
	readonly byName: ReadonlyMap<string, Term>;
	// the terms this section has already linked
	readonly seen: Set<string>;
}

function markText(text: string, line: number, blockStart: boolean, m: Marking): Inline[] {
	const out: Inline[] = [];
	let from = 0;
	for (const match of text.matchAll(m.find)) {
		const term = m.byName.get(match[1] ?? '');
		const at = match.index;
		if (term === undefined || m.seen.has(term.anchor)) continue;
		if (sentenceStart(text.slice(0, at), blockStart)) continue;
		m.seen.add(term.anchor);
		if (at > from) out.push({ kind: 'text', text: text.slice(from, at) });
		out.push({
			kind: 'link',
			href: `${TERM_HREF}${term.anchor}`,
			line,
			children: [{ kind: 'text', text: match[0] }]
		});
		from = at + match[0].length;
	}
	if (from === 0) return [{ kind: 'text', text }];
	if (from < text.length) out.push({ kind: 'text', text: text.slice(from) });
	return out;
}

// Inline text with its unlinked terms linked; code and the words of a link stay as they are.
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
				return [{ ...i, children: markInlines(i.children, line, start, m) }];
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
				items: b.items.map((item) => ({
					...item,
					blocks: item.blocks.map((inner) => markBlock(inner, m))
				}))
			};
		case 'quote':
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

// An Article's blocks with the first use of each term in every section, the part before the first `##` and each `##` on (a `###` belongs to its `##`), a link to `term:` and its anchor. Headings are never marked, nor a word at the start of a sentence.
export function markTerms(blocks: readonly Block[], terms: readonly Term[]): Block[] {
	const find = finder(terms);
	if (find === null) return [...blocks];
	const byName = new Map(terms.map((t) => [t.name, t]));
	let seen = new Set<string>();
	return blocks.map((b) => {
		if (b.kind === 'heading' && b.level === 2) seen = new Set();
		return markBlock(b, { find, byName, seen });
	});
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
			if (b.kind === 'quote') walk(b.blocks);
			if (b.kind === 'table') for (const cell of [...b.head, ...b.rows.flat()]) inlines(cell);
		}
	};
	walk(blocks);
	return [...found];
}
