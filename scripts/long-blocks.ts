// The Articles' long paragraphs and list items, held to a count that only goes down, as scripts/long-sentences.ts holds their sentences: the `documentation` skill asks for paragraphs of at most four sentences and list items of at most two, and docs/long-blocks.json lists how many each page still has over that. `npm run sentences` writes the lower counts.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { type Block, type Inline, readArticle } from '../src/handbook/reader.js';
import { linkPages } from './docs-links.js';
import { type Counts, lowered, prose, readCounts, sentences } from './long-sentences.js';

export const PARAGRAPH_LIMIT = 4;
export const ITEM_LIMIT = 2;
export const BLOCK_COUNTS = 'docs/long-blocks.json';

export interface LongBlock {
	readonly line: number;
	readonly kind: 'paragraph' | 'list item';
	readonly sentences: number;
	readonly text: string;
}

const count = (text: string): number => sentences(text).filter((s) => s !== '').length;

// A list item may open with a sentence in bold that names it ("**A flag wins.** ..."), which is a label and not one of its sentences.
function withoutLabel(inlines: readonly Inline[]): readonly Inline[] {
	const [first, ...rest] = inlines;
	return first?.kind === 'strong' && /[.!?]$/.test(prose([first]).trim()) ? rest : inlines;
}

// A list item may close with "See [Article](file.md).", which points on and is not one of its sentences, as src/handbook/terms.ts takes it off a definition.
function withoutPointer(inlines: readonly Inline[]): readonly Inline[] {
	const [before, link, end] = inlines.slice(-3);
	return before?.kind === 'text' &&
		/(?:^|\s)See $/.test(before.text) &&
		link?.kind === 'link' &&
		end?.kind === 'text' &&
		end.text.trim() === '.'
		? [...inlines.slice(0, -3), { ...before, text: before.text.replace(/\s*See $/, '') }]
		: inlines;
}

function longParagraph(
	kind: LongBlock['kind'],
	line: number,
	inlines: readonly Inline[]
): LongBlock[] {
	const item = kind === 'list item';
	const found = count(prose(item ? withoutPointer(withoutLabel(inlines)) : inlines));
	return found > (item ? ITEM_LIMIT : PARAGRAPH_LIMIT)
		? [{ line, kind, sentences: found, text: prose(inlines) }]
		: [];
}

// Each paragraph of a list item is held to the item's limit, so a step may say what the reader sees in a paragraph of its own.
function longIn(blocks: readonly Block[], kind: LongBlock['kind']): LongBlock[] {
	return blocks.flatMap((block): LongBlock[] => {
		switch (block.kind) {
			case 'paragraph':
				return longParagraph(kind, block.line, block.text);
			case 'list':
				return block.items.flatMap((item) => longIn(item.blocks, 'list item'));
			case 'quote':
			case 'details':
				return longIn(block.blocks, 'paragraph');
			default:
				return [];
		}
	});
}

// Every paragraph and list item over its limit; headings, tables and code blocks are left out.
export const longBlocks = (
	file: string,
	source: string = readFileSync(file, 'utf8')
): LongBlock[] => longIn(readArticle(file, source).blocks, 'paragraph');

// What is wrong with one page: nothing, or that it has more long paragraphs and list items than its count, with each of them.
export function blockFault(file: string, counts: Counts, source?: string): string | null {
	const found = longBlocks(file, source);
	const allowed = counts[file] ?? 0;
	if (found.length <= allowed) return null;
	const each = found.map(
		(b) =>
			`  ${file}:${String(b.line)}: a ${b.kind} of ${String(b.sentences)} sentences: ${b.text.trim().split(/\s+/).slice(0, 10).join(' ')} ...`
	);
	return [
		`${file} has ${String(found.length)} paragraphs over ${String(PARAGRAPH_LIMIT)} sentences or list items over ${String(ITEM_LIMIT)}, and may have ${String(allowed)}: split or shorten the ones you added`,
		...each
	].join('\n');
}

// The second half of `npm run sentences`: lowers docs/long-blocks.json to what the pages have now; with no file yet, writes their counts.
if (import.meta.filename === process.argv[1]) {
	const found = new Map(linkPages().map((file) => [file, longBlocks(file).length]));
	const counts = existsSync(BLOCK_COUNTS)
		? readCounts(readFileSync(BLOCK_COUNTS, 'utf8'))
		: Object.fromEntries(found);
	writeFileSync(BLOCK_COUNTS, `${JSON.stringify(lowered(counts, found), null, '\t')}\n`);
}
