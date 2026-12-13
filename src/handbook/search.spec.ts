import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
	SEARCH_FUNCTIONS,
	fold,
	marksOf,
	rank,
	searchFor,
	startsWord,
	termOf,
	wholeWord,
	type SearchEntry
} from './search.js';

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
			{ ...entry('heading', 'Limits', 'Configure'), terms: ['maxTurns', 'allowedCommands'] },
			entry('heading', 'allowedCommands', 'Reference')
		];
		expect(rank(withTerms, 'allowedcommands').map((e) => e.text)).toEqual([
			'allowedCommands',
			'Limits'
		]);
		expect(rank(withTerms, 'maxturns').map((e) => e.text)).toEqual(['Limits']);
	});

	it('puts a whole word above one it only starts, as "go" finds The Go first', () => {
		const goes = [entry('title', 'Going further'), entry('title', 'The Go')];
		expect(rank(goes, 'go').map((e) => e.text)).toEqual(['The Go', 'Going further']);
		expect(wholeWord('the go', 'go')).toBe(true);
		expect(wholeWord('going', 'go')).toBe(false);
		expect(wholeWord('going to go.', 'go')).toBe(true);
	});

	it('matches nothing for empty text or a word no entry holds', () => {
		expect(texts('')).toEqual([]);
		expect(texts('   ')).toEqual([]);
		expect(texts('zebra')).toEqual([]);
	});

	it("ships as its functions' own source, which names nothing but each other", () => {
		const shipped = Object.entries(SEARCH_FUNCTIONS)
			.map(([name, f]) => `const ${name} = ${String(f)};`)
			.join('\n');
		const found: unknown = runInNewContext(
			`${shipped}\nJSON.stringify(rank(entries, 'install').map((e) => e.text));`,
			{ entries: ENTRIES }
		);
		expect(found).toBe(JSON.stringify(['Install', 'Installing the runner']));
	});
});

describe('searchFor', () => {
	const DOCS: SearchEntry[] = [
		{ ...entry('title', 'Troubleshooting'), when: 'a build stopped or failed' },
		entry('heading', 'Why a Build ended', 'Fleet'),
		{ ...entry('heading', 'Steps', 'Your first Feature'), terms: ['FILE', 'featureType'] },
		entry('heading', 'The feature file', 'Ticket contract')
	];

	it('drops the words a question carries when no entry holds them all', () => {
		const got = searchFor(DOCS, 'why did my build stop', 30);
		expect(got.loose).toBe(false);
		expect(got.hits.map((h) => h.entry.text)).toEqual(['Troubleshooting']);
	});

	it('shows the entries that hold some of the words, most first, where none holds all', () => {
		const got = searchFor(DOCS, 'build zebra', 30);
		expect(got.loose).toBe(true);
		expect(got.hits.map((h) => h.entry.text)).toEqual(['Why a Build ended', 'Troubleshooting']);
		expect(searchFor(DOCS, 'zebra', 30)).toEqual({ hits: [], total: 0, loose: false });
	});

	it('counts every match and keeps the limit, marks the words typed, and names the term it was found by', () => {
		const got = searchFor(DOCS, 'feature file', 1);
		expect(got.total).toBe(2);
		expect(got.hits).toEqual([
			{
				entry: DOCS[3],
				marks: [
					[4, 11],
					[12, 16]
				]
			}
		]);
		expect(termOf({ ...entry('heading', 'Steps'), terms: ['FILE'] }, 'feature file')).toBe('FILE');
		expect(marksOf('Café menu', 'cafe')).toEqual([[0, 4]]);
		// a decomposed accent folds away, so the ranges would not line up
		expect(marksOf('Cafe\u0301 menu', 'cafe')).toEqual([]);
		expect(marksOf('Run it, run', 'run')).toEqual([
			[0, 3],
			[8, 11]
		]);
	});
});
