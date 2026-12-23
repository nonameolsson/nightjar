import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readArticle, readIndex } from '../../src/handbook/reader.js';
import { articlePages, blockTexts, indexTexts, local, lonelyHeading, squash } from './site-test.js';

describe('articlePages', () => {
	it("gives each Article of the index its page's folder, in the index's order", () => {
		const index = readIndex(
			'docs/articles/README.md',
			'# Docs\n\n## Get started\n\n- [Install](install.md)\n\n## Write work\n\n- [Ticket contract](../ticket-contract.md): the rules\n'
		);
		expect(articlePages(index)).toEqual([
			{ folder: 'install', title: 'Install', file: 'docs/articles/install.md' },
			{ folder: 'ticket-contract', title: 'Ticket contract', file: 'docs/ticket-contract.md' }
		]);
	});

	it('lists every Article of docs/articles/README.md', () => {
		const pages = articlePages(
			readIndex('docs/articles/README.md', readFileSync('docs/articles/README.md', 'utf8'))
		);
		expect(pages.length).toBeGreaterThan(10);
		expect(new Set(pages.map((p) => p.folder)).size).toBe(pages.length);
	});
});

describe('blockTexts', () => {
	it('holds the words of every block, and none of a picture', () => {
		const article = readArticle(
			'docs/articles/run.md',
			[
				'# Run',
				'',
				'## The **Go**',
				'',
				'Give the `factory-go` label.',
				'',
				'- one',
				'  - two',
				'',
				'> quoted',
				'',
				'| Key | What |',
				'| --- | --- |',
				'| `setup` | runs first |',
				'',
				'```sh',
				'npm run self',
				'```',
				'',
				'![The Board](https://nonameolsson.github.io/nightjar/pictures/board.png)',
				''
			].join('\n')
		);
		expect(blockTexts(article.blocks)).toEqual([
			'The Go',
			'Give the factory-go label.',
			'one',
			'two',
			'quoted',
			'Key',
			'What',
			'setup',
			'runs first',
			'npm run self'
		]);
	});
});

describe('squash', () => {
	it('makes every run of white space one space', () => {
		expect(squash('  a\n\tb   c ')).toBe('a b c');
	});
});

describe('lonelyHeading', () => {
	it('picks a heading no other entry shares words with', () => {
		const entries = [
			{ kind: 'title', text: 'Run', article: 'Run', url: 'run/' },
			{ kind: 'heading', text: 'Run', article: 'Install', url: 'install/#run' },
			{ kind: 'heading', text: 'The Go', article: 'Run', url: 'run/#the-go' }
		] as const;
		expect(lonelyHeading(entries)?.url).toBe('run/#the-go');
		expect(lonelyHeading(entries.slice(0, 2))).toBeUndefined();
	});
});

describe('indexTexts', () => {
	it('gives the opening text, then each group with its lines as the start page says them', () => {
		const index = readIndex(
			'docs/articles/README.md',
			'# Docs\n\nHello.\n\n## Get started\n\n- [Install](install.md): you are new\n- [Run it](run.md)\n'
		);
		expect(indexTexts(index)).toEqual([
			'Docs',
			'Hello.',
			'Get started',
			'Install',
			'You are new',
			'Run it'
		]);
	});
});

describe('local', () => {
	const origin = 'http://127.0.0.1:4000';

	it("keeps the site's own origin and the page's own data", () => {
		expect(local('http://127.0.0.1:4000/nightjar/search.json', origin)).toBe(true);
		expect(local('data:image/png;base64,AAAA', origin)).toBe(true);
	});

	it('names any other origin as leaving', () => {
		expect(local('https://fonts.googleapis.com/css', origin)).toBe(false);
		expect(local('http://127.0.0.1:4001/', origin)).toBe(false);
	});
});
