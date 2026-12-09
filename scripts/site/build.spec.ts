import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildSite, writeSite, type Page } from './build.js';
import { readIndex } from './reader.js';

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

// A repo of the given files, in a folder of its own.
function repo(files: Readonly<Record<string, string>>): string {
	const root = mkdtempSync(join(tmpdir(), 'nightjar-site-'));
	roots.push(root);
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), text);
	}
	return root;
}

const INDEX =
	'# The guide\n\nRead [Install](install.md).\n\n## Get started\n\n- [Install](install.md)\n- [Run it](run.md)\n\n## Write work\n\n- [The Ticket contract](../ticket-contract.md)\n';

const docs = (run: string) => ({
	'README.md': '# Nightjar\n\n## Install\n\nnpm i\n',
	'docs/ticket-contract.md': '# The Ticket contract\n\n## Acceptance criteria\n',
	'docs/articles/README.md': INDEX,
	'docs/articles/install.md': '# Install\n\n## Node\n\nThen [run it](run.md#the-page).\n',
	'docs/articles/run.md': run
});

const pageAt = (pages: readonly Page[], path: string) =>
	pages.find((p) => p.path === path)?.html ?? '';

describe('buildSite', () => {
	it('writes the index and one page per Article it lists, named for its file', () => {
		const pages = buildSite(repo(docs('# Run it\n\n## The page\n')));
		expect(pages.map((p) => p.path)).toEqual([
			'index.html',
			'install/index.html',
			'run/index.html',
			'ticket-contract/index.html'
		]);
		expect(pageAt(pages, 'run/index.html')).toContain('<h2 id="the-page">The page</h2>');
		expect(pageAt(pages, 'run/index.html')).toContain('<a href="../">');
		expect(pageAt(pages, 'index.html')).toContain('<a href="install/">Install</a>');
	});

	it('links to another Article as its page, at a heading or not', () => {
		const pages = buildSite(
			repo(
				docs(
					'# Run it\n\n## The page\n\nSee [Install](install.md), [Node](install.md#node), [the guide](README.md) and [here](#the-page).\n'
				)
			)
		);
		const run = pageAt(pages, 'run/index.html');
		expect(run).toContain('<a href="../install/">Install</a>');
		expect(run).toContain('<a href="../install/#node">Node</a>');
		expect(run).toContain('<a href="../">the guide</a>');
		expect(run).toContain('<a href="#the-page">here</a>');
		expect(pageAt(pages, 'install/index.html')).toContain('<a href="../run/#the-page">run it</a>');
	});

	it('links to any other file of the repo on GitHub, a README heading included', () => {
		const pages = buildSite(
			repo({
				...docs(
					'# Run it\n\n## The page\n\nSee [install](../../README.md#install), [the schema](../../schema/a.json) and [the docs](../).\n'
				),
				'schema/a.json': '{}'
			})
		);
		const run = pageAt(pages, 'run/index.html');
		expect(run).toContain(
			'<a href="https://github.com/nonameolsson/nightjar/blob/main/README.md#install">install</a>'
		);
		expect(run).toContain('https://github.com/nonameolsson/nightjar/blob/main/schema/a.json');
		expect(run).toContain('https://github.com/nonameolsson/nightjar/tree/main/docs"');
	});

	it('fails a link to an Article or file that does not exist, with its file and line', () => {
		expect(() =>
			buildSite(repo(docs('# Run it\n\n## The page\n\nSee [gone](gone.md).\n')))
		).toThrow('docs/articles/run.md:5: a link to gone.md, which does not exist');
	});

	it('fails a link to a heading no Article has, with its file and line', () => {
		expect(() =>
			buildSite(repo(docs('# Run it\n\n## The page\n\nSee [Node](install.md#nope).\n')))
		).toThrow(
			'docs/articles/run.md:5: a link to install.md#nope, a heading docs/articles/install.md does not have'
		);
		expect(() => buildSite(repo(docs('# Run it\n\n## Another page\n')))).toThrow(
			'docs/articles/install.md:5: a link to run.md#the-page'
		);
		expect(() =>
			buildSite(repo(docs('# Run it\n\n## The page\n\n[x](../../README.md#nope)\n')))
		).toThrow('docs/articles/run.md:5: a link to ../../README.md#nope');
	});

	it('fails an Article the index does not list, and an index entry that is no file', () => {
		expect(() =>
			buildSite(
				repo({ ...docs('# Run it\n\n## The page\n'), 'docs/articles/extra.md': '# Extra\n' })
			)
		).toThrow('docs/articles/extra.md:1: an Article the index does not list');
		const files = docs('# Run it\n\n## The page\n');
		expect(() => buildSite(repo({ ...files, 'docs/articles/run.md': '' }))).toThrow(
			'docs/articles/run.md:1: an Article starts with its one # heading'
		);
		expect(() =>
			buildSite(repo({ ...files, 'docs/articles/README.md': `${INDEX}- [Gone](gone.md)\n` }))
		).toThrow('docs/articles/README.md:13: gone.md does not exist');
	});
});

describe('writeSite', () => {
	it('writes each page under the folder, emptied first', () => {
		const out = join(repo({ 'site-dist/stale/index.html': 'old' }), 'site-dist');
		writeSite(out, [
			{ path: 'index.html', html: 'home' },
			{ path: 'run/index.html', html: 'run' }
		]);
		expect(readFileSync(join(out, 'run/index.html'), 'utf8')).toBe('run');
		expect(existsSync(join(out, 'stale'))).toBe(false);
	});
});

describe('docs/articles', () => {
	it('builds: every Article reads, and every link reaches a file and heading that exist', () => {
		const pages = buildSite('.');
		const index = readIndex(
			'docs/articles/README.md',
			readFileSync('docs/articles/README.md', 'utf8')
		);
		const listed = index.groups.flatMap((g) => g.articles).length;
		expect(pages).toHaveLength(listed + 1);
		expect(pages.map((p) => p.path)).toEqual(
			expect.arrayContaining([
				'index.html',
				'ticket-contract/index.html',
				'custom-adapters/index.html'
			])
		);
	});
});
