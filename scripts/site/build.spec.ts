import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Script } from 'node:vm';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildSite, writeSite, type Page } from './build.js';
import { readIndex } from '../../src/handbook/reader.js';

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
			'ticket-contract/index.html',
			'404.html',
			'search.json',
			'search.js'
		]);
		expect(pageAt(pages, 'run/index.html')).toContain(
			'<h2 id="the-page" aria-label="The page">The page'
		);
		expect(pageAt(pages, 'run/index.html')).toContain('<a href="../">');
		expect(pageAt(pages, 'index.html')).toContain('<a href="install/">Install</a>');
	});

	it('writes search.json with every Article title and every heading, each with its URL', () => {
		const pages = buildSite(repo(docs('# Run it\n\n## The page\n\n### Deeper\n')));
		const found = z
			.array(z.object({ text: z.string(), url: z.string() }))
			.parse(JSON.parse(pageAt(pages, 'search.json')));
		expect(found.map((e) => [e.text, e.url])).toEqual([
			['The guide', './'],
			['Get started', './#get-started'],
			['Write work', './#write-work'],
			['Install', 'install/'],
			['Node', 'install/#node'],
			['Run it', 'run/'],
			['The page', 'run/#the-page'],
			['Deeper', 'run/#deeper'],
			['The Ticket contract', 'ticket-contract/'],
			['Acceptance criteria', 'ticket-contract/#acceptance-criteria']
		]);
	});

	it('ships the Search button hidden and the one script that shows it', () => {
		const pages = buildSite(repo(docs('# Run it\n\n## The page\n')));
		expect(pageAt(pages, 'run/index.html')).toContain('class="search-open" hidden');
		expect(pageAt(pages, 'run/index.html')).toContain('<script src="../search.js" defer>');
		expect(pageAt(pages, 'index.html')).toContain('<script src="search.js" defer>');
		const script = pageAt(pages, 'search.js');
		expect(script).toContain('function rank(');
		expect(script).not.toMatch(/^export /m);
		expect(script).toContain('Nothing matches');
		// it compiles as a classic script
		expect(() => new Script(script)).not.toThrow();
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

	it('shows a listed picture as a <picture> of this deploy, its dark file for a dark scheme', () => {
		const at = 'https://nonameolsson.github.io/nightjar/pictures/';
		const pages = buildSite(
			repo({
				...docs(`# Run it\n\n## The page\n\n![The Board](${at}board.png)\n`),
				'docs/articles/README.md': INDEX.replace(
					'Read [Install](install.md).',
					`Read [Install](install.md).\n\n![Today](${at}today.png)`
				)
			})
		);
		expect(pageAt(pages, 'run/index.html')).toContain(
			'<p><picture><source srcset="../pictures/board-dark.png" media="(prefers-color-scheme: dark)"><img src="../pictures/board.png" alt="The Board" width="1280" height="800"></picture></p>'
		);
		expect(pageAt(pages, 'index.html')).toContain(
			'<source srcset="pictures/today-dark.png" media="(prefers-color-scheme: dark)"><img src="pictures/today.png"'
		);
	});

	it('fails a picture the list lacks, with its file and line', () => {
		expect(() =>
			buildSite(
				repo(
					docs(
						'# Run it\n\n## The page\n\n![x](https://nonameolsson.github.io/nightjar/pictures/nope.png)\n'
					)
				)
			)
		).toThrow(
			'docs/articles/run.md:5: a picture nope.png that src/handbook/pictures.ts does not list'
		);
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

describe('the layout', () => {
	const run = '# Run it\n\n## The page\n\n### A part\n\nText.\n';
	const pages = buildSite(repo(docs(run)), (file) =>
		file === 'docs/articles/run.md' ? '2026-12-01' : null
	);
	const page = pageAt(pages, 'run/index.html');

	it('holds the sidebar: every group, the open Article marked with its headings', () => {
		expect(page).toContain('<p class="group">Get started</p>');
		expect(page).toContain('<p class="group">Write work</p>');
		expect(page).toContain(
			'<a href="../run/" aria-current="page">Run it</a><ul><li><a href="#the-page">The page</a></li></ul>'
		);
		expect(page).toContain('<a href="../install/">Install</a>');
		expect(page.match(/aria-current="page"/g)).toHaveLength(2);
	});

	it('lists the on-page headings, and the previous and next Articles', () => {
		expect(page).toContain(
			'<nav class="toc" aria-label="On this page"><p>On this page</p><ul><li><a href="#the-page">The page</a></li><li class="sub"><a href="#a-part">A part</a></li></ul></nav>'
		);
		expect(page).toContain('<a class="prev" href="../install/" rel="prev">');
		expect(page).toContain('<a class="next" href="../ticket-contract/" rel="next">');
		expect(pageAt(pages, 'install/index.html')).not.toContain('class="prev"');
	});

	it('gives each ## and ### its GitHub anchor and a link button that names it', () => {
		expect(page).toContain(
			'<h2 id="the-page" aria-label="The page">The page<a class="anchor" href="#the-page" aria-label="Link to The page">#</a></h2>'
		);
		expect(page).toContain(
			'<h3 id="a-part" aria-label="A part">A part<a class="anchor" href="#a-part" aria-label="Link to A part">#</a></h3>'
		);
	});

	it('links Edit on GitHub, and shows Updated only where git gives a date', () => {
		expect(page).toContain(
			'<a href="https://github.com/nonameolsson/nightjar/blob/main/docs/articles/run.md">Edit on GitHub</a>'
		);
		expect(page).toContain('Updated <time datetime="2026-12-01">2026-12-01</time>');
		expect(pageAt(pages, 'install/index.html')).not.toContain('Updated');
	});

	it('gives a narrow screen a Contents <details> holding the sidebar list', () => {
		const side = /<aside class="sidebar">(.*?)<\/aside>/s.exec(page)?.[1] ?? 'none';
		expect(page).toContain(
			`<details class="contents"><summary>Contents</summary>${side}</details>`
		);
	});

	it('writes a 404 page that links to the index', () => {
		expect(pageAt(pages, '404.html')).toContain('Page not found');
		expect(pageAt(pages, '404.html')).toContain('<a href="/nightjar/">');
	});

	it('loads nothing from another origin', () => {
		for (const p of pages) {
			// the scripts are the site's own search.js and terms.js, from the same folder tree
			expect(
				p.html.replace(/<script src="(?:\.\.\/)?(?:search|terms)\.js" defer><\/script>/g, '')
			).not.toMatch(/<script/i);
			expect(p.html).not.toMatch(/<link/i);
			expect(p.html).not.toMatch(/\ssrc="(?:https?:)?\/\//);
		}
	});
});

describe('terms', () => {
	const INDEXED =
		'# The guide\n\nA Feature is work.\n\n## Get started\n\n- [Words](words.md)\n- [Run it](run.md)\n';
	const files = {
		'docs/articles/README.md': INDEXED,
		'docs/articles/words.md':
			'# Words\n\n## The work\n\n- **Feature**: one piece of work.\n- **Go**: the Signal that says "build this" to a Feature.\n',
		'docs/articles/run.md':
			'# Run it\n\nGive the Feature the Go.\n\n## Again\n\nThe Go once more.\n'
	};
	const pages = buildSite(repo(files));
	const run = pageAt(pages, 'run/index.html');

	it("links a term's first use in each section to its definition, described by it", () => {
		expect(run).toContain(
			'Give the <a href="../words/#term-feature" class="term" aria-describedby="def-term-feature">Feature</a> the <a href="../words/#term-go" class="term" aria-describedby="def-term-go">Go</a>.'
		);
		expect(run).toContain(
			'The <a href="../words/#term-go" class="term" aria-describedby="def-term-go">Go</a> once more.'
		);
		expect(pageAt(pages, 'index.html')).toContain('href="words/#term-feature"');
	});

	it('holds the definitions of the terms it links, hidden, and loads terms.js', () => {
		expect(run).toContain(
			'<div class="term-defs" hidden><p id="def-term-feature"><strong>Feature</strong>: one piece of work.</p><p id="def-term-go"><strong>Go</strong>: the Signal that says &#34;build this&#34; to a Feature.</p></div>'
		);
		expect(run).toContain('<script src="../terms.js" defer></script>');
		expect(pages.map((p) => p.path)).toContain('terms.js');
	});

	it("gives each definition its anchor on the dictionary's page, whose entries link the other terms they use on the page itself", () => {
		const words = pageAt(pages, 'words/index.html');
		expect(words).toContain('<li id="term-feature"><strong>Feature</strong>: one piece');
		expect(words).toContain('to a <a href="#term-feature" class="term">Feature</a>.');
		expect(words).not.toContain('aria-describedby');
		expect(words).not.toContain('terms.js');
	});

	it('links none of the uses of a term on the Article its closing See names', () => {
		const homed = buildSite(
			repo({
				...files,
				'docs/articles/words.md':
					'# Words\n\n- **Feature**: one piece of work. See [Run it](run.md).\n- **Go**: the Signal.\n'
			})
		);
		const page = pageAt(homed, 'run/index.html');
		expect(page).not.toContain('#term-feature');
		expect(page).toContain('#term-go');
	});

	it('links nothing, and ships no terms.js, when the index lists no dictionary', () => {
		const plain = buildSite(repo(docs('# Run it\n\n## The page\n\nGive the Feature the Go.\n')));
		expect(pageAt(plain, 'run/index.html')).not.toContain('class="term"');
		expect(plain.map((p) => p.path)).not.toContain('terms.js');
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

	it('keeps the pictures shot into it before the build', () => {
		const out = join(
			repo({ 'site-dist/pictures/board.png': 'png', 'site-dist/index.html': 'old' }),
			'site-dist'
		);
		writeSite(out, [{ path: 'index.html', html: 'home' }]);
		expect(readFileSync(join(out, 'pictures/board.png'), 'utf8')).toBe('png');
		expect(readFileSync(join(out, 'index.html'), 'utf8')).toBe('home');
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
		// the 404 page, search.json, search.js and terms.js
		expect(pages).toHaveLength(listed + 5);
		expect(pages.map((p) => p.path)).toEqual(
			expect.arrayContaining([
				'index.html',
				'ticket-contract/index.html',
				'custom-adapters/index.html'
			])
		);
	});
});
