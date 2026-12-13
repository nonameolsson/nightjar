import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { fold, rank, startsWord, type SearchEntry } from './search.js';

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

	it('matches a word only where a word starts, never inside one', () => {
		expect(texts('stall')).toEqual([]);
		expect(texts('inst')).toEqual(['Install', 'Installing the runner']);
	});

	it('finds a title by its situation, below one its own words match', () => {
		const withWhen: SearchEntry[] = [
			{ ...entry('title', 'Limits'), when: 'you want what a day may spend' },
			entry('title', 'Spend')
		];
		expect(rank(withWhen, 'spend').map((e) => e.text)).toEqual(['Spend', 'Limits']);
		expect(startsWord('a-day', 'day')).toBe(2);
	});

	it('puts the words typed as a phrase first, then a heading its own words match, then a title found only through its situation', () => {
		const mixed: SearchEntry[] = [
			{ ...entry('title', 'Write work'), when: 'you write a feature file' },
			entry('heading', "A Feature's page: Copy Case file", 'UI'),
			entry('heading', 'The feature file', 'Ticket contract')
		];
		expect(rank(mixed, 'feature file').map((e) => e.text)).toEqual([
			'The feature file',
			"A Feature's page: Copy Case file",
			'Write work'
		]);
	});

	it("finds a heading by its section's key terms, below one its own words match", () => {
		const withTerms: SearchEntry[] = [
			{ ...entry('heading', 'Limits', 'Configure'), terms: 'maxTurns allowedCommands' },
			entry('heading', 'allowedCommands', 'Reference')
		];
		expect(rank(withTerms, 'allowedcommands').map((e) => e.text)).toEqual([
			'allowedCommands',
			'Limits'
		]);
		expect(rank(withTerms, 'maxturns').map((e) => e.text)).toEqual(['Limits']);
	});

	it('matches nothing for empty text or a word no entry holds', () => {
		expect(texts('')).toEqual([]);
		expect(texts('   ')).toEqual([]);
		expect(texts('zebra')).toEqual([]);
	});

	it("ships as its functions' own source, which names nothing but each other", () => {
		const shipped = [fold, startsWord, rank]
			.map((f) => `const ${f.name} = ${String(f)};`)
			.join('\n');
		const found: unknown = runInNewContext(
			`${shipped}\nJSON.stringify(rank(entries, 'install').map((e) => e.text));`,
			{ entries: ENTRIES }
		);
		expect(found).toBe(JSON.stringify(['Install', 'Installing the runner']));
	});
});
