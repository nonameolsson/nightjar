import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { linkPages } from './docs-links.js';
import {
	COUNTS,
	LIMIT,
	lengthFault,
	longSentences,
	lowered,
	readCounts
} from './long-sentences.js';

const counts = readCounts(readFileSync(COUNTS, 'utf8'));
const words = (n: number) => Array.from({ length: n }, () => 'word').join(' ');
const page = (body: string) => `# A page\n\n${body}\n`;

describe("the Articles' sentences", () => {
	it.each(linkPages())('%s has no more long sentences than its count', (file) => {
		expect(lengthFault(file, counts)).toBeNull();
	});

	it('counts only pages that exist', () => {
		expect(Object.keys(counts).filter((file) => !existsSync(file))).toEqual([]);
	});
});

describe('longSentences', () => {
	it('finds a sentence over the limit, with its line and its words', () => {
		expect(longSentences('a.md', page(`Short one. ${words(LIMIT + 1)}.`))).toEqual([
			{ line: 3, words: LIMIT + 1, text: `${words(LIMIT + 1)}.` }
		]);
		expect(longSentences('a.md', page(`${words(LIMIT)}.`))).toEqual([]);
	});

	it('reads list items, quotes and table cells, and no code block', () => {
		const long = `${words(LIMIT + 1)}.`;
		const found = (body: string) => longSentences('a.md', page(body)).length;
		expect(found(`- ${long}\n- short`)).toBe(1);
		expect(found(`> ${long}`)).toBe(1);
		expect(found(`| A | B |\n| --- | --- |\n| x | ${long} |`)).toBe(1);
		expect(found(`\`\`\`text\n${long}\n\`\`\``)).toBe(0);
	});

	it('counts a code span as one word, and ends no sentence inside one or at "e.g."', () => {
		expect(longSentences('a.md', page(`\`${words(50)}\` runs.`))).toEqual([]);
		expect(longSentences('a.md', page(`${words(20)}, e.g. ${words(20)}.`))).toHaveLength(1);
	});
});

describe('lengthFault', () => {
	const two = page(`${words(40)}. ${words(41)}.`);

	it('passes a page at its count or under it', () => {
		expect(lengthFault('a.md', { 'a.md': 2 }, two)).toBeNull();
		expect(lengthFault('a.md', { 'a.md': 3 }, two)).toBeNull();
	});

	it('names each long sentence of a page over its count', () => {
		const fault = lengthFault('a.md', { 'a.md': 1 }, two);
		expect(fault).toContain('a.md has 2 sentences over 35 words, and may have 1');
		expect(fault).toContain('a.md:3: 41 words');
	});

	it('lets a page the list lacks have none', () => {
		expect(lengthFault('new.md', {}, two)).toContain('may have 0');
	});
});

describe('lowered', () => {
	it('takes a lower count, never a higher one, and drops a page with none left or gone', () => {
		const found = new Map([
			['a.md', 1],
			['b.md', 9],
			['c.md', 0],
			['new.md', 4]
		]);
		expect(lowered({ 'a.md': 3, 'b.md': 2, 'c.md': 5, 'gone.md': 1 }, found)).toEqual({
			'a.md': 1,
			'b.md': 2
		});
	});
});
