// An Article read into a typed tree of blocks, which the docs site, its search and its link check read as data rather than as Markdown (docs/adr/0041-an-article-is-markdown-read-by-nightjars-own-reader.md). It reads the Markdown the Articles are written in, as GitHub shows it: a title, `##` and `###` headings with GitHub's anchors, paragraphs, lists and task lists, fenced code, tables, quotes and images, with inline code, links, bold and emphasis, and a closed `<details>` with its `<summary>`, the one HTML it reads (docs/adr/0059-an-article-may-hold-a-closed-details-block.md). Any other block, such as other raw HTML, fails with the file and line, so the site never shows a page GitHub would show another way. An image or link to a `nightjar ui` picture or a drawing on the site must name one src/handbook/pictures.ts lists, or it fails the same way.
import { drawingAt, pictureAt, type Drawing, type Picture } from './pictures.js';

export class ArticleError extends Error {
	constructor(
		readonly file: string,
		readonly line: number,
		why: string
	) {
		super(`${file}:${String(line)}: ${why}`);
	}
}

export type Inline =
	| { readonly kind: 'text'; readonly text: string }
	| { readonly kind: 'code'; readonly text: string }
	| { readonly kind: 'strong'; readonly children: readonly Inline[] }
	| { readonly kind: 'emphasis'; readonly children: readonly Inline[] }
	| {
			readonly kind: 'link';
			readonly href: string;
			readonly line: number;
			readonly children: readonly Inline[];
	  };

export type Align = 'left' | 'center' | 'right' | null;

export interface ListItem {
	readonly line: number;
	// a task list's box, open or done; null on a plain item
	readonly task: 'open' | 'done' | null;
	readonly blocks: readonly Block[];
}

// the boxes an Article may hold, of the five GitHub has
const CALLOUTS = ['note', 'tip', 'warning'] as const;
export type Callout = (typeof CALLOUTS)[number];

export type Block =
	| {
			readonly kind: 'heading';
			readonly line: number;
			readonly level: 2 | 3;
			readonly text: readonly Inline[];
			readonly anchor: string;
	  }
	| { readonly kind: 'paragraph'; readonly line: number; readonly text: readonly Inline[] }
	| {
			readonly kind: 'list';
			readonly line: number;
			readonly ordered: boolean;
			readonly start: number;
			readonly items: readonly ListItem[];
	  }
	| {
			readonly kind: 'code';
			readonly line: number;
			readonly lang: string;
			// what follows the language on the fence's line, such as which file a `json` block is; left out where nothing does
			readonly info?: string;
			readonly code: string;
	  }
	| {
			readonly kind: 'table';
			readonly line: number;
			readonly align: readonly Align[];
			readonly head: readonly (readonly Inline[])[];
			readonly rows: readonly (readonly (readonly Inline[])[])[];
	  }
	| {
			readonly kind: 'quote';
			readonly line: number;
			// the box GitHub draws a quote as that opens with `[!NOTE]` (docs/adr/0078-an-article-may-hold-a-note-a-tip-or-a-warning.md); left out on a plain quote
			readonly callout?: Callout;
			readonly blocks: readonly Block[];
	  }
	// depth a first-time reader can skip, shown closed: its summary's plain words, then the blocks it opens to
	| {
			readonly kind: 'details';
			readonly line: number;
			readonly summary: string;
			readonly blocks: readonly Block[];
	  }
	| {
			readonly kind: 'image';
			readonly line: number;
			readonly alt: string;
			readonly src: string;
	  }
	// an image of a `nightjar ui` picture the site shoots (scripts/site/pictures.ts), or of a drawing it serves, by its name in their list
	| {
			readonly kind: 'picture';
			readonly line: number;
			readonly alt: string;
			readonly src: string;
			readonly picture: Picture | Drawing;
	  };

export interface Article {
	readonly file: string;
	readonly title: readonly Inline[];
	// every heading's GitHub anchor, the title's included
	readonly anchors: ReadonlySet<string>;
	readonly blocks: readonly Block[];
}

// GitHub's heading anchor: a link's label for the link, lowercase, punctuation dropped, spaces to hyphens. A repeat gets -1, -2 (see `Anchors`).
export const slug = (heading: string): string =>
	heading
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.toLowerCase()
		.replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
		.replace(/ /g, '-');

// A file's anchors as GitHub numbers them: the first of a slug bare, a repeat with -1, -2.
class Anchors {
	readonly all = new Set<string>();
	private readonly seen = new Map<string, number>();
	add(heading: string): string {
		const base = slug(heading);
		const n = this.seen.get(base) ?? 0;
		this.seen.set(base, n + 1);
		const anchor = n === 0 ? base : `${base}-${String(n)}`;
		this.all.add(anchor);
		return anchor;
	}
}

// The anchors of any Markdown file of the repo, such as the README, which the site links to on GitHub: every heading outside a code fence, and each explicit `<a id>`.
export function markdownAnchors(text: string): ReadonlySet<string> {
	const anchors = new Anchors();
	const prose = text.replace(/^ {0,3}(`{3,}|~{3,})[\s\S]*?^ {0,3}\1/gm, '');
	for (const [, heading] of prose.matchAll(/^ {0,3}#{1,6}[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/gm))
		anchors.add(heading ?? '');
	for (const [, id] of text.matchAll(/<a id="([^"]+)"/g)) anchors.all.add(id ?? '');
	return anchors.all;
}

// The words of inline text, its marks dropped: a page's title, a link's label.
export const plain = (inlines: readonly Inline[]): string =>
	inlines
		.map((i) => (i.kind === 'text' || i.kind === 'code' ? i.text : plain(i.children)))
		.join('');

interface Line {
	readonly text: string;
	readonly line: number;
}

interface Context {
	readonly file: string;
	readonly anchors: Anchors;
}

const fail = (ctx: Context, line: number, why: string) => new ArticleError(ctx.file, line, why);

// The `nightjar ui` picture or the drawing an image or a link points at, or null for any other address; a name their list lacks fails.
function pictureOf(ctx: Context, line: number, href: string): Picture | Drawing | null {
	const at = pictureAt(href) ?? drawingAt(href);
	if (at === null) return null;
	if ('unlisted' in at) throw fail(ctx, line, at.unlisted);
	return at.picture;
}

const FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*([^`\s]*)([^`]*)$/;
const CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;
const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const SETEXT = /^ {0,3}(=+|-+)[ \t]*$/;
const ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])([ \t]+)(\S.*)$/;
const QUOTE = /^ {0,3}>[ \t]?(.*)$/;
// the line that makes a quote a box: `[!WARNING]`
const CALLOUT = /^\[!(\w+)\][ \t]*$/;
const TASK = /^\[([ xX])\][ \t]+(.*)$/;
// an HTML tag or comment at the start of a block, or anywhere in a line of text
const HTML = /^<(?:[a-zA-Z][\w-]*(?:[\s/>]|$)|\/[a-zA-Z]|!--)/;
// a `<details>` block: its opening tag, its `<summary>` line and its closing tag, each alone on its line
const DETAILS = /^ {0,3}<details(?=[\s>]|$)/;
const DETAILS_OPEN = /^ {0,3}<details>[ \t]*$/;
const SUMMARY = /^ {0,3}<summary>(.*\S.*)<\/summary>[ \t]*$/;
const DETAILS_CLOSE = /^ {0,3}<\/details>[ \t]*$/;
const IMAGE = /^!\[([^\]]*)\]\(([^)\s]+)\)$/;
const AUTOLINK = /^<((?:https?:\/\/|mailto:)[^\s<>]+)>/;
// the ASCII punctuation a backslash escapes
const ESCAPABLE = /[!-/:-@[-`{-~]/;

// A line's indent in columns, a tab reaching the next multiple of 4.
function indentOf(text: string): number {
	let col = 0;
	for (const c of text) {
		if (c === ' ') col += 1;
		else if (c === '\t') col += 4 - (col % 4);
		else break;
	}
	return col;
}

// A line with up to `columns` of its indent taken off.
function dedent(text: string, columns: number): string {
	let col = 0;
	let i = 0;
	while (i < text.length && col < columns) {
		const c = text[i];
		if (c === ' ') col += 1;
		else if (c === '\t') col += 4 - (col % 4);
		else break;
		i += 1;
	}
	return ' '.repeat(Math.max(0, col - columns)) + text.slice(i);
}

const blank = (text: string) => text.trim() === '';

// A line that ends the paragraph before it and starts a block of its own; an ordered item does so only from 1, as on GitHub.
function startsBlock(text: string): boolean {
	const item = ITEM.exec(text);
	return (
		FENCE.test(text) ||
		HEADING.test(text) ||
		QUOTE.test(text) ||
		HTML.test(text.trimStart()) ||
		RULE.test(text) ||
		(item !== null && (!/\d/.test(item[2] ?? '') || /^0*1\D/.test(item[2] ?? '')))
	);
}

// A table's delimiter row, as each column's alignment; null for any other line.
function delimiterRow(text: string): Align[] | null {
	if (!text.includes('-')) return null;
	const cells = splitRow(text);
	if (cells === null) return null;
	const align: Align[] = [];
	for (const cell of cells) {
		const m = /^(:?)-+(:?)$/.exec(cell.trim());
		if (m === null) return null;
		align.push(m[1] && m[2] ? 'center' : m[2] ? 'right' : m[1] ? 'left' : null);
	}
	return align;
}

// A table row's cells, split at each `|` a backslash does not escape, as GitHub splits them even inside code; null for a line with no `|`.
function splitRow(text: string): string[] | null {
	const trimmed = text.trim();
	if (!trimmed.includes('|')) return null;
	const cells: string[] = [];
	let cell = '';
	for (let i = 0; i < trimmed.length; i += 1) {
		const c = trimmed[i] ?? '';
		if (c === '\\' && trimmed[i + 1] === '|') {
			cell += '|';
			i += 1;
		} else if (c === '|') {
			cells.push(cell);
			cell = '';
		} else cell += c;
	}
	cells.push(cell);
	if (trimmed.startsWith('|')) cells.shift();
	if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) cells.pop();
	return cells;
}

// Where a code span that opens with `run` backticks at `from` closes, or -1 when nothing closes it.
function codeClose(text: string, from: number, run: number): number {
	for (let i = from; i < text.length;) {
		if (text[i] !== '`') {
			i += 1;
			continue;
		}
		let j = i;
		while (text[j] === '`') j += 1;
		if (j - i === run) return i;
		i = j;
	}
	return -1;
}

// Where the span at `i` ends when it is code, else i + 1: a scan for a closing mark steps over code, whose marks are text.
function skip(text: string, i: number): number {
	if (text[i] === '\\') return i + 2;
	if (text[i] !== '`') return i + 1;
	let j = i;
	while (text[j] === '`') j += 1;
	const close = codeClose(text, j, j - i);
	return close < 0 ? j : close + (j - i);
}

// A link at `i`, `[label](href)`, with its label nested brackets and code spans read whole; null when the text there is no link.
function readLink(text: string, i: number): { label: string; href: string; end: number } | null {
	let depth = 0;
	for (let j = i; j < text.length; j = skip(text, j)) {
		if (text[j] === '[') depth += 1;
		else if (text[j] === ']') {
			depth -= 1;
			if (depth === 0) {
				const target = /^\(([^)\s]+)\)/.exec(text.slice(j + 1));
				if (target === null) return null;
				return {
					label: text.slice(i + 1, j),
					href: target[1] ?? '',
					end: j + 1 + target[0].length
				};
			}
		}
	}
	return null;
}

const word = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}_]/u.test(c);
const space = (c: string | undefined) => c === undefined || /\s/.test(c);

// Bold or emphasis opening at `i`, as its mark, what it holds and where it ends; null when the mark there opens nothing. An underscore inside a word, as in snake_case, is text.
function readEmphasis(
	text: string,
	i: number
): { strong: boolean; inner: number; body: string; end: number } | null {
	const c = text[i] ?? '';
	const strong = text[i + 1] === c;
	const width = strong ? 2 : 1;
	if (space(text[i + width]) || text[i + width] === c) return null;
	if (c === '_' && word(text[i - 1])) return null;
	// the first character inside is no mark (above), so the scan may start on it: a code span there is stepped over whole
	for (let j = i + width; j < text.length;) {
		if (text[j] !== c) {
			j = skip(text, j);
			continue;
		}
		let run = j;
		while (text[run] === c) run += 1;
		const closes =
			run - j >= width &&
			(strong || run - j === 1) &&
			!space(text[j - 1]) &&
			!(c === '_' && word(text[j + width]));
		if (closes) return { strong, inner: i + width, body: text.slice(i + width, j), end: j + width };
		j = run;
	}
	return null;
}

// Inline text into its tree: `lineAt` gives the line an offset into `text` is on, offset by `base` for a piece of a longer text.
function inlines(
	ctx: Context,
	text: string,
	lineAt: (offset: number) => number,
	base = 0
): Inline[] {
	const out: Inline[] = [];
	let buffer = '';
	const flush = () => {
		if (buffer !== '') out.push({ kind: 'text', text: buffer });
		buffer = '';
	};
	for (let i = 0; i < text.length;) {
		const c = text[i] ?? '';
		const next = text[i + 1];
		if (c === '\\' && next !== undefined && ESCAPABLE.test(next)) {
			buffer += next;
			i += 2;
			continue;
		}
		if (c === '`') {
			let j = i;
			while (text[j] === '`') j += 1;
			const close = codeClose(text, j, j - i);
			if (close < 0) {
				buffer += text.slice(i, j);
				i = j;
				continue;
			}
			let code = text.slice(j, close).replace(/\n/g, ' ');
			if (/^ [\s\S]* $/.test(code) && code.trim() !== '') code = code.slice(1, -1);
			flush();
			out.push({ kind: 'code', text: code });
			i = close + (j - i);
			continue;
		}
		if (c === '!' && next === '[')
			throw fail(ctx, lineAt(base + i), 'an image inside text: put it on a line of its own');
		if (c === '[') {
			const link = readLink(text, i);
			if (link !== null) {
				pictureOf(ctx, lineAt(base + i), link.href);
				flush();
				out.push({
					kind: 'link',
					href: link.href,
					line: lineAt(base + i),
					children: inlines(ctx, link.label, lineAt, base + i + 1)
				});
				i = link.end;
				continue;
			}
		}
		if (c === '<') {
			const rest = text.slice(i);
			const auto = AUTOLINK.exec(rest);
			if (auto !== null) {
				const href = auto[1] ?? '';
				flush();
				out.push({
					kind: 'link',
					href,
					line: lineAt(base + i),
					children: [{ kind: 'text', text: href.replace(/^mailto:/, '') }]
				});
				i += auto[0].length;
				continue;
			}
			if (HTML.test(rest))
				throw fail(ctx, lineAt(base + i), 'raw HTML: write it in Markdown, or as `code`');
		}
		if (c === '*' || c === '_') {
			const em = readEmphasis(text, i);
			if (em !== null) {
				flush();
				const children = inlines(ctx, em.body, lineAt, base + em.inner);
				out.push(em.strong ? { kind: 'strong', children } : { kind: 'emphasis', children });
				i = em.end;
				continue;
			}
		}
		buffer += c;
		i += 1;
	}
	flush();
	return out;
}

// The lines of a paragraph as inline text, each offset mapped back to its line.
function paragraphText(ctx: Context, lines: readonly Line[]): Inline[] {
	const starts: number[] = [];
	let at = 0;
	for (const l of lines) {
		starts.push(at);
		at += l.text.trim().length + 1;
	}
	const lineAt = (offset: number) => {
		let k = 0;
		while (k + 1 < starts.length && (starts[k + 1] ?? 0) <= offset) k += 1;
		return lines[k]?.line ?? 0;
	};
	return inlines(ctx, lines.map((l) => l.text.trim()).join('\n'), lineAt);
}

// The `<details>` block that starts at line `from`, closed as GitHub shows it: `<details>` alone on its line, `<summary>` and its words on the next, the Markdown it opens to, and `</details>` alone on a line outside a code fence. Its end is the line after that.
function readDetails(
	ctx: Context,
	lines: readonly Line[],
	from: number
): { block: Block; end: number } {
	const { text, line } = lines[from] ?? { text: '', line: 0 };
	if (!DETAILS_OPEN.test(text))
		throw fail(ctx, line, 'a <details> block opens with <details> alone on its line, closed');
	const head = lines[from + 1] ?? { text: '', line };
	const summary = SUMMARY.exec(head.text)?.[1]?.trim();
	if (summary === undefined)
		throw fail(
			ctx,
			head.line,
			'a <details> block names what it holds on the line after <details>, as <summary>words</summary>'
		);
	// GitHub shows the words of a summary as they are, so a mark there would read one way on GitHub and another on the site
	if (/[<>&`*_[\]\\]/.test(summary))
		throw fail(ctx, head.line, 'a <summary> holds plain words: GitHub shows no Markdown there');
	const gap = lines[from + 2];
	if (gap !== undefined && !blank(gap.text) && !DETAILS_CLOSE.test(gap.text))
		throw fail(
			ctx,
			gap.line,
			'a blank line after <summary>: GitHub reads the Markdown under it only after one'
		);
	let fence: string | null = null;
	for (let j = from + 2; j < lines.length; j += 1) {
		const next = lines[j]?.text ?? '';
		if (fence !== null) {
			const close = CLOSE.exec(next)?.[1];
			if (close !== undefined && close[0] === fence[0] && close.length >= fence.length)
				fence = null;
		} else if (DETAILS_CLOSE.test(next))
			return {
				block: {
					kind: 'details',
					line,
					summary,
					blocks: readBlocks(ctx, lines.slice(from + 2, j), false)
				},
				end: j + 1
			};
		else fence = FENCE.exec(next)?.[1] ?? null;
	}
	throw fail(
		ctx,
		line,
		'a <details> block that is never closed: end it with </details> alone on a line'
	);
}

// Blocks out of lines; `top` is false inside a list item, a quote or a `<details>`, where a heading may not go.
function readBlocks(ctx: Context, lines: readonly Line[], top: boolean): Block[] {
	const out: Block[] = [];
	let i = 0;
	while (i < lines.length) {
		const { text, line } = lines[i] ?? { text: '', line: 0 };
		if (blank(text)) {
			i += 1;
			continue;
		}
		const fence = FENCE.exec(text);
		if (fence !== null) {
			const mark = fence[1] ?? '```';
			const indent = indentOf(text);
			const code: string[] = [];
			let j = i + 1;
			for (; j < lines.length; j += 1) {
				const close = CLOSE.exec(lines[j]?.text ?? '')?.[1];
				if (close !== undefined && close[0] === mark[0] && close.length >= mark.length) break;
				code.push(dedent(lines[j]?.text ?? '', indent));
			}
			if (j === lines.length) throw fail(ctx, line, 'a code fence that is never closed');
			const info = (fence[3] ?? '').trim();
			out.push({
				kind: 'code',
				line,
				lang: fence[2] ?? '',
				...(info === '' ? {} : { info }),
				code: code.join('\n')
			});
			i = j + 1;
			continue;
		}
		const heading = HEADING.exec(text);
		if (heading !== null) {
			const level = heading[1]?.length ?? 1;
			if (level === 1) throw fail(ctx, line, 'a second # heading: an Article has one title');
			if (level > 3) throw fail(ctx, line, 'a heading below ###: an Article goes down to ###');
			if (!top) throw fail(ctx, line, 'a heading inside a list, a quote or a <details>');
			const words = heading[2] ?? '';
			out.push({
				kind: 'heading',
				line,
				level: level === 2 ? 2 : 3,
				text: inlines(ctx, words, () => line),
				anchor: ctx.anchors.add(words)
			});
			i += 1;
			continue;
		}
		if (RULE.test(text)) throw fail(ctx, line, 'a thematic break: an Article has none');
		if (DETAILS.test(text)) {
			if (!top) throw fail(ctx, line, 'a <details> block inside a list, a quote or a <details>');
			const details = readDetails(ctx, lines, i);
			out.push(details.block);
			i = details.end;
			continue;
		}
		if (HTML.test(text.trimStart())) throw fail(ctx, line, 'raw HTML: write it in Markdown');
		if (indentOf(text) >= 4)
			throw fail(ctx, line, 'an indented code block: fence it with ``` instead');
		if (QUOTE.test(text)) {
			const quoted: Line[] = [];
			for (; i < lines.length; i += 1) {
				const m = QUOTE.exec(lines[i]?.text ?? '');
				if (m === null) break;
				quoted.push({ text: m[1] ?? '', line: lines[i]?.line ?? 0 });
			}
			const name = CALLOUT.exec(quoted[0]?.text ?? '')?.[1];
			if (name === undefined) {
				out.push({ kind: 'quote', line, blocks: readBlocks(ctx, quoted, false) });
				continue;
			}
			const callout = CALLOUTS.find((c) => c.toUpperCase() === name);
			if (callout === undefined)
				throw fail(ctx, line, `a [!${name}] box: an Article has [!NOTE], [!TIP] and [!WARNING]`);
			if (!top)
				throw fail(
					ctx,
					line,
					`a [!${name}] box inside a list, a quote or a <details>, where GitHub draws none`
				);
			const blocks = readBlocks(ctx, quoted.slice(1), false);
			if (blocks.length === 0) throw fail(ctx, line, `a [!${name}] box with nothing in it`);
			out.push({ kind: 'quote', line, callout, blocks });
			continue;
		}
		const head = splitRow(text);
		const align = delimiterRow(lines[i + 1]?.text ?? '');
		if (head !== null && align !== null && head.length === align.length) {
			const cell = (row: number) => (c: string) => inlines(ctx, c.trim(), () => row);
			const rows: Inline[][][] = [];
			let j = i + 2;
			for (; j < lines.length; j += 1) {
				const row = lines[j] ?? { text: '', line: 0 };
				const cells = blank(row.text) ? null : splitRow(row.text);
				if (cells === null) break;
				rows.push(align.map((_, k) => cell(row.line)(cells[k] ?? '')));
			}
			out.push({ kind: 'table', line, align, head: head.map(cell(line)), rows });
			i = j;
			continue;
		}
		const item = ITEM.exec(text);
		if (item !== null) {
			const list = readList(ctx, lines, i);
			out.push(list.block);
			i = list.end;
			continue;
		}
		const paragraph: Line[] = [{ text, line }];
		for (i += 1; i < lines.length; i += 1) {
			const next = lines[i] ?? { text: '', line: 0 };
			if (blank(next.text) || startsBlock(next.text)) break;
			if (SETEXT.test(next.text))
				throw fail(ctx, next.line, 'an underlined heading: write it with ## instead');
			paragraph.push(next);
		}
		const image = IMAGE.exec(paragraph.map((l) => l.text.trim()).join(' '));
		if (image === null) {
			out.push({ kind: 'paragraph', line, text: paragraphText(ctx, paragraph) });
			continue;
		}
		const alt = image[1] ?? '';
		const src = image[2] ?? '';
		const picture = pictureOf(ctx, line, src);
		out.push(
			picture === null
				? { kind: 'image', line, alt, src }
				: { kind: 'picture', line, alt, src, picture }
		);
	}
	return out;
}

// The list that starts at line `from`: its items while they keep its kind of marker, each item's lines taken off by its content's indent and read as blocks of their own.
function readList(
	ctx: Context,
	lines: readonly Line[],
	from: number
): { block: Block; end: number } {
	const first = ITEM.exec(lines[from]?.text ?? '');
	const marker = first?.[2] ?? '-';
	const ordered = /\d/.test(marker);
	const kind = (m: string) => (/\d/.test(m) ? `ordered${m.slice(-1)}` : m);
	const items: ListItem[] = [];
	let i = from;
	while (i < lines.length) {
		const { text, line } = lines[i] ?? { text: '', line: 0 };
		const m = ITEM.exec(text);
		if (m === null || kind(m[2] ?? '') !== kind(marker)) break;
		const pad = indentOf(m[3] ?? ' ');
		const content = indentOf(m[1] ?? '') + (m[2]?.length ?? 1) + (pad > 4 ? 1 : pad);
		const body: Line[] = [{ text: m[4] ?? '', line }];
		let gap = false;
		for (i += 1; i < lines.length; i += 1) {
			const next = lines[i] ?? { text: '', line: 0 };
			if (blank(next.text)) {
				body.push({ text: '', line: next.line });
				gap = true;
			} else if (indentOf(next.text) >= content) {
				body.push({ text: dedent(next.text, content), line: next.line });
				gap = false;
			} else if (gap || startsBlock(next.text) || ITEM.test(next.text)) break;
			// a lazy line: text under an item goes on with its paragraph
			else body.push({ text: next.text.trim(), line: next.line });
		}
		while (body.length > 1 && blank(body.at(-1)?.text ?? '')) body.pop();
		const task = TASK.exec(body[0]?.text ?? '');
		if (task !== null) body[0] = { text: task[2] ?? '', line };
		items.push({
			line,
			task: task === null ? null : task[1] === ' ' ? 'open' : 'done',
			blocks: readBlocks(ctx, body, false)
		});
	}
	return {
		block: {
			kind: 'list',
			line: lines[from]?.line ?? 0,
			ordered,
			start: ordered ? Number.parseInt(marker, 10) : 1,
			items
		},
		end: i
	};
}

const numbered = (source: string) =>
	source
		.replace(/\r\n?/g, '\n')
		.split('\n')
		.map((text, k) => ({ text, line: k + 1 }));

// The blocks of a file with no `#` title, as a Changelog entry's own file is.
export const readFragment = (file: string, source: string): readonly Block[] =>
	readBlocks({ file, anchors: new Anchors() }, numbered(source), true);

// An Article: its one `#` heading, the first thing in it, is its title; the rest is its blocks.
export function readArticle(file: string, source: string): Article {
	const lines = numbered(source);
	const ctx: Context = { file, anchors: new Anchors() };
	const at = lines.findIndex((l) => !blank(l.text));
	const top = lines[at];
	const title = top === undefined ? null : HEADING.exec(top.text);
	if (top === undefined || title === null || title[1] !== '#')
		throw fail(ctx, top?.line ?? 1, 'an Article starts with its one # heading, its title');
	const words = title[2] ?? '';
	ctx.anchors.add(words);
	return {
		file,
		title: inlines(ctx, words, () => top.line),
		blocks: readBlocks(ctx, lines.slice(at + 1), true),
		anchors: ctx.anchors.all
	};
}

export interface IndexEntry {
	readonly href: string;
	readonly line: number;
	readonly title: readonly Inline[];
	// what the item says after its link, the reader's situation it is for ("you are setting up your machine"), without the colon that leads it
	readonly when: readonly Inline[];
}

export interface Group {
	readonly name: string;
	readonly line: number;
	readonly articles: readonly IndexEntry[];
}

export interface Index {
	readonly article: Article;
	readonly groups: readonly Group[];
}

// The index, `docs/articles/README.md`: an Article whose `##` headings are the site's groups, each holding one list of links to its Articles in reading order. An item may say more after its link; what comes before the first `##` is the home page's own text.
export function readIndex(file: string, source: string): Index {
	const article = readArticle(file, source);
	const ctx: Context = { file, anchors: new Anchors() };
	const groups: { name: string; line: number; articles: IndexEntry[] }[] = [];
	for (const block of article.blocks) {
		const group = groups.at(-1);
		if (block.kind === 'heading') {
			if (block.level !== 2)
				throw fail(ctx, block.line, 'a ### heading in the index: its ## headings are the groups');
			groups.push({ name: plain(block.text), line: block.line, articles: [] });
			continue;
		}
		if (group === undefined) continue;
		if (block.kind !== 'list' || block.ordered || group.articles.length > 0)
			throw fail(
				ctx,
				block.line,
				`the group ${group.name} holds one list of links and nothing else`
			);
		for (const item of block.items) {
			const [lead] = item.blocks;
			const link = lead?.kind === 'paragraph' ? lead.text[0] : undefined;
			if (link?.kind !== 'link' || item.task !== null)
				throw fail(ctx, item.line, `an item of ${group.name} that does not start with a link`);
			group.articles.push({
				href: link.href,
				line: link.line,
				title: link.children,
				when: whenOf(lead?.kind === 'paragraph' ? lead.text.slice(1) : [])
			});
		}
	}
	if (groups.length === 0) throw fail(ctx, 1, 'an index with no ## group');
	const empty = groups.find((g) => g.articles.length === 0);
	if (empty !== undefined) throw fail(ctx, empty.line, `the group ${empty.name} lists no Article`);
	return { article, groups };
}

// An index item's words after its link, the colon and space that lead them left off.
export function whenOf(rest: readonly Inline[]): readonly Inline[] {
	const [first, ...others] = rest;
	if (first?.kind !== 'text') return rest;
	const text = first.text.replace(/^:\s*/, '');
	return text === '' ? others : [{ ...first, text }, ...others];
}

// Every link and image of an Article, with its line, for the link check.
export function links(blocks: readonly Block[]): { href: string; line: number }[] {
	const out: { href: string; line: number }[] = [];
	const inline = (items: readonly Inline[]) => {
		for (const i of items) {
			if (i.kind === 'link') out.push({ href: i.href, line: i.line });
			if (i.kind === 'link' || i.kind === 'strong' || i.kind === 'emphasis') inline(i.children);
		}
	};
	for (const b of blocks) {
		if (b.kind === 'heading' || b.kind === 'paragraph') inline(b.text);
		else if (b.kind === 'image' || b.kind === 'picture') out.push({ href: b.src, line: b.line });
		else if (b.kind === 'quote') out.push(...links(b.blocks));
		else if (b.kind === 'details') out.push(...links(b.blocks));
		else if (b.kind === 'list') for (const item of b.items) out.push(...links(item.blocks));
		else if (b.kind === 'table') for (const row of [b.head, ...b.rows]) row.forEach(inline);
	}
	return out;
}
