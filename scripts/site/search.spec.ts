import { describe, expect, it } from 'vitest';
import { fold, rank, type SearchEntry } from './search.js';

const entry = (kind: SearchEntry['kind'], text: string, article = text): SearchEntry => ({
	kind,
	text,
	article,
	url: `${text}/`
});

const ENTRIES = [
	entry('heading', 'Installing the runner', 'Install'),
	entry('title', 'Install'),
	entry('heading', 'Café menu', 'Words'),
	entry('heading', 'Run a Feature', 'Run')
];

const texts = (typed: string) => rank(ENTRIES, typed).map((e) => e.text);

describe('rank', () => {
	it('puts a title match above a heading match, whatever their order', () => {
		expect(texts('install')).toEqual(['Install', 'Installing the runner']);
	});

	it('matches words in any order', () => {
		expect(texts('feature run')).toEqual(['Run a Feature']);
	});

	it('ignores case and accents, in the typed text and in the entry', () => {
		expect(texts('CAFE')).toEqual(['Café menu']);
		expect(texts('café')).toEqual(['Café menu']);
		expect(fold('Éclair')).toBe('eclair');
	});

	it('finds a heading by the title of its Article', () => {
		expect(texts('install runner')).toEqual(['Installing the runner']);
	});

	it('matches nothing for empty text or a word no entry holds', () => {
		expect(texts('')).toEqual([]);
		expect(texts('   ')).toEqual([]);
		expect(texts('zebra')).toEqual([]);
	});
});
