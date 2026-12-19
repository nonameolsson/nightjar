import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	PACKAGE_ROOT,
	articleEntries,
	withoutCommonTerms,
	firstSentence,
	handbookHref,
	readHandbook,
	sectionOf,
	shippedHandbook
} from './handbook.js';
import { plain, readArticle } from './reader.js';

// a repo with an index of two groups, one Article beside the others outside docs/articles
function repo(): string {
	const root = mkdtempSync(join(tmpdir(), 'handbook-'));
	mkdirSync(join(root, 'docs', 'articles', 'reference'), { recursive: true });
	const write = (path: string, text: string) => writeFileSync(join(root, path), text);
	write(
		'docs/articles/README.md',
		'# Docs\n\nHello.\n\n## Start\n\n- [Install](install.md): first\n\n## Look up\n\n- [CLI](reference/cli.md)\n- [Ticket contract](../ticket-contract.md)\n'
	);
	write('docs/articles/install.md', '# Install\n\nGet it.\n');
	write('docs/articles/reference/cli.md', '# CLI\n\nEvery command.\n');
	write('docs/ticket-contract.md', '# The Ticket contract\n\nThe rules.\n');
	return root;
}

describe('the Handbook', () => {
	it('reads every Article the index lists, each by its file name, in the groups of the index', () => {
		const book = readHandbook(repo());
		expect(
			book.groups.map((g) => ({
				name: g.name,
				items: g.items.map(({ slug, title, when }) => ({ slug, title, when }))
			}))
		).toEqual([
			{ name: 'Start', items: [{ slug: 'install', title: 'Install', when: 'first' }] },
			{
				name: 'Look up',
				items: [
					{ slug: 'cli', title: 'CLI', when: '' },
					{ slug: 'ticket-contract', title: 'Ticket contract', when: '' }
				]
			}
		]);
		expect(book.groups[0]?.items[0]?.name).toEqual([{ kind: 'text', text: 'Install' }]);
		expect([...book.articles.keys()]).toEqual(['', 'install', 'cli', 'ticket-contract']);
		expect(book.slugs.get('docs/articles/reference/cli.md')).toBe('cli');
		expect(book.slugs.get('docs/ticket-contract.md')).toBe('ticket-contract');
		// its index lists no Words you'll meet, so it has no terms
		expect(book.words).toBeNull();
		expect(book.terms).toEqual([]);
	});

	it('leaves out the Changelog an index item links: the docs site gives it a page of its own', () => {
		const root = repo();
		writeFileSync(
			join(root, 'docs/articles/README.md'),
			'# Docs\n\n## Start\n\n- [Install](install.md)\n\n## Help\n\n- [Changelog](../../CHANGELOG.md): what changed\n'
		);
		const book = readHandbook(root);
		// a group that held only the Changelog is gone with it
		expect(book.groups.map((g) => [g.name, g.items.length])).toEqual([['Start', 1]]);
		expect([...book.articles.keys()]).toEqual(['', 'install']);
	});

	it("reads the terms Words you'll meet defines, and knows its slug", () => {
		const book = readHandbook(process.cwd());
		expect(book.words).toBe('words');
		expect(book.terms.find((t) => t.name === 'Tripwire')?.anchor).toBe('term-tripwire');
	});

	it('reads the Articles shipped with Nightjar, from the package', () => {
		const book = shippedHandbook();
		expect(book).not.toBeNull();
		expect(book?.articles.get('ui')?.file).toBe('docs/articles/ui.md');
		expect(PACKAGE_ROOT.endsWith('/')).toBe(true);
	});

	it('gives the same Handbook on every later call', () => {
		const first = shippedHandbook();
		expect(first).not.toBeNull();
		expect(shippedHandbook()).toBe(first);
	});

	it('lists the Learn Articles in the order a reader needs them', () => {
		const learn = readHandbook(process.cwd()).groups.find((g) => g.name === 'Learn');
		expect((learn?.items ?? []).map((i) => [i.slug, i.title])).toEqual([
			['what-nightjar-solves', 'What Nightjar solves'],
			['features-and-tickets', 'Features and Tickets'],
			['signals-and-the-go', 'Signals and the Go'],
			['one-build', 'One build, start to finish'],
			['the-cause', 'Why a build stopped: the Cause'],
			['watching', 'Watching from afar'],
			['spending-and-waiting', 'What it may spend, and when it waits'],
			['talk-back', 'Talk back on the draft'],
			['the-review', 'The Review'],
			['trusting-the-check', 'Is the check telling the truth?'],
			['shape-the-build', 'Shape the build: Workflows']
		]);
	});

	it('reads what docs/redirects.json moves as Handbook addresses, and nothing without the file', () => {
		const root = repo();
		expect(readHandbook(root).moved.size).toBe(0);
		writeFileSync(
			join(root, 'docs/redirects.json'),
			JSON.stringify({
				old: {
					to: 'articles/README.md',
					anchors: {
						a: 'articles/install.md',
						b: 'articles/reference/cli.md#flags',
						c: 'ticket-contract.md',
						d: 'articles/gone.md'
					}
				},
				install: { to: 'articles/README.md', anchors: { npm: 'articles/install.md' } }
			})
		);
		const { moved } = readHandbook(root);
		expect(moved.get('old')).toEqual({
			to: '/handbook',
			anchors: {
				a: '/handbook/install',
				b: '/handbook/cli#flags',
				c: '/handbook/ticket-contract',
				d: '/handbook'
			}
		});
		// an Article the Handbook still has keeps its page, and moves its anchors alone
		expect(moved.get('install')).toEqual({ to: null, anchors: { npm: '/handbook/install' } });
	});

	it('addresses an Article, and a heading of it', () => {
		expect(handbookHref('')).toBe('/handbook');
		expect(handbookHref('ui')).toBe('/handbook/ui');
		expect(handbookHref('ui', 'the-board')).toBe('/handbook/ui#the-board');
	});
});

describe('a section of an Article', () => {
	const article = readArticle(
		'docs/articles/a.md',
		'# The page\n\nIt shows things. More after.\n\n## The Board\n\nIt sets Features on Mats. Each Mat counts.\n\n### Its marks\n\nDiscs.\n\n### A row\n\nTwo lines.\n\n## The Table\n\n- a list first\n'
	);

	it('is the whole Article for no heading: its lead sentence and its ## headings', () => {
		const whole = sectionOf(article);
		expect(whole?.title).toBe('The page');
		expect(plain(whole?.lead ?? [])).toBe('It shows things.');
		expect(whole?.headings.map((h) => h.anchor)).toEqual(['the-board', 'the-table']);
	});

	it('is a ## heading with its lead sentence and its ### headings, up to the next ##', () => {
		const board = sectionOf(article, 'the-board');
		expect(board?.title).toBe('The Board');
		expect(plain(board?.lead ?? [])).toBe('It sets Features on Mats.');
		expect(board?.headings).toEqual([
			{ text: 'Its marks', anchor: 'its-marks' },
			{ text: 'A row', anchor: 'a-row' }
		]);
	});

	it('has no lead where it opens on anything but a paragraph, and is nothing for a heading it lacks', () => {
		expect(sectionOf(article, 'the-table')?.lead).toBeNull();
		expect(sectionOf(article, 'gone')).toBeNull();
	});

	it('never ends a sentence inside code or a link', () => {
		const lead = firstSentence([
			{ kind: 'text', text: 'Run ' },
			{ kind: 'code', text: 'nightjar ui. now' },
			{ kind: 'text', text: ' to start. Then more.' }
		]);
		expect(lead).toEqual([
			{ kind: 'text', text: 'Run ' },
			{ kind: 'code', text: 'nightjar ui. now' },
			{ kind: 'text', text: ' to start.' }
		]);
	});
});

describe('articleEntries', () => {
	it('indexes each heading with the key terms written under it, its bold words and code spans, and the title with those before the first heading', () => {
		const article = readArticle(
			'docs/articles/limits.md',
			'# Limits\n\nSet **a budget** first.\n\n## Turns\n\nSet `maxTurns`, or **Turns** again, and `maxTurns.` once.\n\n```sh\nnightjar --secret\n```\n\n- See `allowedCommands`.\n\n### Time\n\nNothing marked.\n'
		);
		expect(articleEntries(article, (a) => `/limits#${a}`)).toEqual([
			{ kind: 'title', text: 'Limits', article: 'Limits', url: '/limits#', terms: ['a budget'] },
			{
				kind: 'heading',
				text: 'Turns',
				article: 'Limits',
				url: '/limits#turns',
				terms: ['`maxTurns`', '`allowedCommands`']
			},
			{ kind: 'heading', text: 'Time', article: 'Limits', url: '/limits#time' }
		]);
	});
});

describe('articleEntries details', () => {
	it('indexes the key terms written inside a details block under its heading', () => {
		const article = readArticle(
			'docs/articles/limits.md',
			'# Limits\n\n## Turns\n\n<details>\n<summary>More</summary>\n\nSet **a budget** and `maxTurns`.\n\n</details>\n'
		);
		expect(articleEntries(article, (a) => `/limits#${a}`)[1]).toEqual({
			kind: 'heading',
			text: 'Turns',
			article: 'Limits',
			url: '/limits#turns',
			terms: ['a budget', '`maxTurns`']
		});
	});
});

describe('articleEntries code', () => {
	it('records where a title or a heading holds code, so a result shows it as the Contents do', () => {
		const article = readArticle(
			'docs/articles/ui.md',
			'# Run `nightjar ui`\n\n## The **`--port`** flag\n'
		);
		expect(articleEntries(article, (a) => `#${a}`).map((e) => [e.text, e.code])).toEqual([
			['Run nightjar ui', [[4, 15]]],
			['The --port flag', [[4, 10]]]
		]);
	});
	it('marks every line of an Article of the Help group, which a question lifts', () => {
		const article = readArticle(
			'docs/articles/troubleshooting.md',
			'# Troubleshooting\n\n## Stuck\n'
		);
		expect(articleEntries(article, (a) => `#${a}`, '', true).map((e) => e.help)).toEqual([
			true,
			true
		]);
		expect(articleEntries(article, (a) => `#${a}`).some((e) => 'help' in e)).toBe(false);
	});
});

describe('withoutCommonTerms', () => {
	it('drops a term more than the share of entries carry, case ignored, and keeps the rest', () => {
		const at = (n: number, terms: string[]) => ({
			kind: 'heading' as const,
			text: `H${String(n)}`,
			article: 'A',
			url: `#${String(n)}`,
			terms
		});
		const got = withoutCommonTerms(
			[
				at(1, ['`factory.json`', 'bubblewrap']),
				at(2, ['Factory.json']),
				at(3, ['socat']),
				at(4, [])
			],
			0.25
		);
		expect(got.map((e) => e.terms)).toEqual([['bubblewrap'], undefined, ['socat'], undefined]);
	});
});
