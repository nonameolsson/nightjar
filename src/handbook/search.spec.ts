import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
	SEARCH_FUNCTIONS,
	fold,
	marksOf,
	rank,
	searchFor,
	segmentsOf,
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
			{ ...entry('heading', 'Limits', 'Configure'), terms: ['`maxTurns`', '`allowedCommands`'] },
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
		{ ...entry('heading', 'Steps', 'Your first Feature'), terms: ['FILE', '`featureType`'] },
		entry('heading', 'The feature file', 'Ticket contract')
	];

	it('drops the words a question carries, and says what it searched for', () => {
		const got = searchFor(DOCS, 'why did my build stop', 30);
		expect(got.searched).toBe('build stop');
		expect(got.hits.map((h) => h.entry.text)).toEqual(['Troubleshooting', 'Why a Build ended']);
		// the one that holds every word first; where they are few, those that hold some follow
		expect(got.whole).toBe(1);
	});

	it('shows the entries that hold some of the words where none holds all, and names the word none holds', () => {
		const got = searchFor(DOCS, 'build zebra', 30);
		expect(got.whole).toBe(0);
		expect(got.missing).toEqual(['zebra']);
		expect(got.hits.map((h) => h.entry.text)).toEqual(['Why a Build ended', 'Troubleshooting']);
		expect(searchFor(DOCS, 'zebra', 30)).toEqual({ hits: [], whole: 0, total: 0 });
	});

	it('counts every match and keeps the limit, marks the words typed, and names the term it was found by', () => {
		const got = searchFor(DOCS, 'feature file', 1);
		expect(got.total).toBe(2);
		expect(got.whole).toBe(1);
		expect(got.hits).toEqual([
			{
				entry: DOCS[3],
				marks: [
					[4, 11],
					[12, 16]
				]
			}
		]);
		expect(marksOf('Café menu', 'cafe')).toEqual([[0, 4]]);
		// a decomposed accent folds away, so the ranges would not line up
		expect(marksOf('Cafe\u0301 menu', 'cafe')).toEqual([]);
		expect(marksOf('Run it, run', 'run')).toEqual([
			[0, 3],
			[8, 11]
		]);
	});

	it('names a bold term, which a section defines, before a code span it only mentions', () => {
		const both = { ...entry('heading', 'Limits'), terms: ['`sandbox`', 'Sandbox'] };
		expect(termOf(both, 'sandbox')).toBe('Sandbox');
		expect(termOf({ ...entry('heading', 'Steps'), terms: ['FILE'] }, 'feature file')).toBe('FILE');
		const defines = [
			{ ...entry('heading', 'An example', 'UI'), terms: ['`bubblewrap`'] },
			{ ...entry('heading', 'Nightjar will not start', 'Help'), terms: ['bubblewrap'] }
		];
		expect(rank(defines, 'bubblewrap').map((e) => e.text)).toEqual([
			'Nightjar will not start',
			'An example'
		]);
	});

	it("leaves a heading its Article's title alone matches to that title", () => {
		const keys = [
			entry('title', 'factory.json keys'),
			entry('heading', 'agent', 'factory.json keys')
		];
		expect(rank(keys, 'factory').map((e) => e.text)).toEqual(['factory.json keys']);
		expect(rank(keys, 'factory agent').map((e) => e.text)).toEqual(['agent']);
	});
});

describe('segmentsOf', () => {
	it('cuts a text where its code and its marks start and end', () => {
		expect(segmentsOf('Run nightjar ui now', [[4, 8]], [[4, 15]])).toEqual([
			{ text: 'Run ', code: false, mark: false },
			{ text: 'nigh', code: true, mark: true },
			{ text: 'tjar ui', code: true, mark: false },
			{ text: ' now', code: false, mark: false }
		]);
		expect(segmentsOf('plain', [], [])).toEqual([{ text: 'plain', code: false, mark: false }]);
	});
});
