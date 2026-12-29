// The Articles' long sentences, held to a count that only goes down: the `documentation` skill asks for no sentence over 35 words, and docs/long-sentences.json lists how many each page still has. A page with more than its count fails, and a page the list lacks may have none, so a new Article starts short and a rewritten one stays so.
// The count may be higher than the page: two branches that each shorten one page would otherwise turn main red once both merge. `npm run sentences` writes the lower counts.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { type Block, type Inline, readArticle } from '../src/handbook/reader.js';
import { linkPages } from './docs-links.js';

export const LIMIT = 35;
export const COUNTS = 'docs/long-sentences.json';

export type Counts = Readonly<Record<string, number>>;

export interface LongSentence {
	// the line its paragraph, list item or table starts on
	readonly line: number;
	readonly words: number;
	readonly text: string;
}

// The words of inline text with each code span as one word, so a command counts once and a stop inside code ends no sentence.
export const prose = (inlines: readonly Inline[]): string =>
	inlines
		.map((i) => (i.kind === 'text' ? i.text : i.kind === 'code' ? 'code' : prose(i.children)))
		.join('');

const wordsIn = (text: string): number => text.split(/\s+/).filter((w) => w !== '').length;

// Each ends at a `.`, `!` or `?` (and any closing quote or bracket) before a space or the end, and none at "e.g." or "i.e.".
export const sentences = (text: string): string[] =>
	text
		.replace(/\b(?:e\.g|i\.e)\./gi, 'eg')
		.replace(/\s+/g, ' ')
		.trim()
		.split(/(?<=[.!?]["'”’)\]]*)\s+/);

const longIn = (line: number, inlines: readonly Inline[]): LongSentence[] =>
	sentences(prose(inlines))
		.map((text) => ({ line, words: wordsIn(text), text }))
		.filter((s) => s.words > LIMIT);

function longInBlocks(blocks: readonly Block[]): LongSentence[] {
	return blocks.flatMap((block): LongSentence[] => {
		switch (block.kind) {
			case 'paragraph':
				return longIn(block.line, block.text);
			case 'list':
				return block.items.flatMap((item) => longInBlocks(item.blocks));
			case 'table':
				return block.rows.flat().flatMap((cell) => longIn(block.line, cell));
			case 'quote':
			case 'details':
				return longInBlocks(block.blocks);
			default:
				return [];
		}
	});
}

// Every sentence over the limit in a page's paragraphs, lists, quotes and tables; headings and code blocks are left out.
export const longSentences = (
	file: string,
	source: string = readFileSync(file, 'utf8')
): LongSentence[] => longInBlocks(readArticle(file, source).blocks);

export const readCounts = (text: string): Counts =>
	z.record(z.string(), z.number().int().positive()).parse(JSON.parse(text));

// What is wrong with one page: nothing, or that it has more long sentences than its count, with each of them.
export function lengthFault(file: string, counts: Counts, source?: string): string | null {
	const found = longSentences(file, source);
	const allowed = counts[file] ?? 0;
	if (found.length <= allowed) return null;
	const each = found.map(
		(s) =>
			`  ${file}:${String(s.line)}: ${String(s.words)} words: ${s.text.split(' ').slice(0, 10).join(' ')} ...`
	);
	return [
		`${file} has ${String(found.length)} sentences over ${String(LIMIT)} words, and may have ${String(allowed)}: split the ones you added`,
		...each
	].join('\n');
}

// The counts after a rewrite: each page's own when it is lower, never a higher one, and no entry for a page with none or a page that is gone.
export const lowered = (counts: Counts, found: ReadonlyMap<string, number>): Counts =>
	Object.fromEntries(
		Object.entries(counts)
			.map(([file, n]) => [file, Math.min(n, found.get(file) ?? 0)] as const)
			.filter(([, n]) => n > 0)
			.sort(([a], [b]) => (a < b ? -1 : 1))
	);

// `npm run sentences`: lowers docs/long-sentences.json to what the pages have now; with no file yet, writes their counts.
if (import.meta.filename === process.argv[1]) {
	const found = new Map(linkPages().map((file) => [file, longSentences(file).length]));
	const counts = existsSync(COUNTS)
		? readCounts(readFileSync(COUNTS, 'utf8'))
		: Object.fromEntries(found);
	writeFileSync(COUNTS, `${JSON.stringify(lowered(counts, found), null, '\t')}\n`);
}
