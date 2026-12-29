import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { linkPages } from './docs-links.js';
import {
	BLOCK_COUNTS,
	ITEM_LIMIT,
	PARAGRAPH_LIMIT,
	blockFault,
	longBlocks
} from './long-blocks.js';
import { readCounts } from './long-sentences.js';

const counts = readCounts(readFileSync(BLOCK_COUNTS, 'utf8'));
const says = (n: number) => Array.from({ length: n }, () => 'It runs.').join(' ');
const page = (body: string) => `# A page\n\n${body}\n`;
const found = (body: string) =>
	longBlocks('a.md', page(body)).map(({ line, kind, sentences }) => ({ line, kind, sentences }));

describe("the Articles' paragraphs and list items", () => {
	it.each(linkPages())('%s has no more long ones than its count', (file) => {
		expect(blockFault(file, counts)).toBeNull();
	});

	it('counts only pages that exist', () => {
		expect(Object.keys(counts).filter((file) => !existsSync(file))).toEqual([]);
	});
});

describe('longBlocks', () => {
	it('finds a paragraph over its limit, with its line', () => {
		expect(found(says(PARAGRAPH_LIMIT))).toEqual([]);
		expect(found(`Short.\n\n${says(PARAGRAPH_LIMIT + 1)}`)).toEqual([
			{ line: 5, kind: 'paragraph', sentences: PARAGRAPH_LIMIT + 1 }
		]);
	});

	it('holds a list item to its own, lower limit, a nested one too', () => {
		expect(found(`- ${says(ITEM_LIMIT)}`)).toEqual([]);
		expect(found(`1. ${says(ITEM_LIMIT + 1)}`)).toMatchObject([{ kind: 'list item' }]);
		expect(found(`- Short.\n  - ${says(ITEM_LIMIT + 1)}`)).toHaveLength(1);
	});

	it('does not count the bold sentence that names a list item', () => {
		expect(found(`- **A flag wins.** ${says(ITEM_LIMIT)}`)).toEqual([]);
		expect(found(`- **A flag wins.** ${says(ITEM_LIMIT + 1)}`)).toHaveLength(1);
		expect(found(`- **Nightjar** runs. ${says(ITEM_LIMIT)}`)).toHaveLength(1);
	});

	it('does not count a closing "See" that only points to an Article', () => {
		const see = 'See [Run it](run.md).';
		expect(found(`- **Go**: ${says(ITEM_LIMIT)} ${see}`)).toEqual([]);
		expect(found(`- ${says(ITEM_LIMIT + 1)} ${see}`)).toHaveLength(1);
		expect(found(`- ${says(ITEM_LIMIT)} See [Run it](run.md) for more.`)).toHaveLength(1);
		expect(found(`${says(PARAGRAPH_LIMIT)} ${see}`)).toHaveLength(1);
	});

	it('holds each paragraph of a list item on its own', () => {
		expect(found(`1. ${says(ITEM_LIMIT)}\n\n   ${says(ITEM_LIMIT)}`)).toEqual([]);
	});

	it('reads quotes, and no table and no code block', () => {
		const long = says(PARAGRAPH_LIMIT + 1);
		expect(found(`> ${long}`)).toHaveLength(1);
		expect(found(`| A |\n| --- |\n| ${long} |`)).toEqual([]);
		expect(found(`\`\`\`text\n${long}\n\`\`\``)).toEqual([]);
	});
});

describe('blockFault', () => {
	const two = page(`${says(5)}\n\n- ${says(3)}`);

	it('passes a page at its count or under it', () => {
		expect(blockFault('a.md', { 'a.md': 2 }, two)).toBeNull();
		expect(blockFault('a.md', { 'a.md': 3 }, two)).toBeNull();
	});

	it('names each long one of a page over its count', () => {
		const fault = blockFault('a.md', { 'a.md': 1 }, two);
		expect(fault).toContain('a.md has 2 paragraphs over 4 sentences or list items over 2');
		expect(fault).toContain('a.md:3: a paragraph of 5 sentences: It runs.');
		expect(fault).toContain('a.md:5: a list item of 3 sentences');
	});

	it('lets a page the list lacks have none', () => {
		expect(blockFault('new.md', {}, two)).toContain('may have 0');
	});
});
