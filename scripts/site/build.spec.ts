import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Script } from 'node:vm';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildSite, writeSite, type Page } from './build.js';
import { run as release } from '../changelog-release.js';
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
	'CHANGELOG.md': '# Changelog\n\nWhat changed.\n',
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
			'changelog/index.html',
			'404.html',
			'style.css',
			'page.js',
			'bird.svg',
			'bird-asleep.svg',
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
			['Acceptance criteria', 'ticket-contract/#acceptance-criteria'],
			['Changelog', 'changelog/']
		]);
	});

	it('ships the Search button hidden and the one script that shows it', () => {
		const pages = buildSite(repo(docs('# Run it\n\n## The page\n')));
		expect(pageAt(pages, 'run/index.html')).toContain(
			'class="search-open find" aria-label="Search" hidden'
		);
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
			'<p><picture><source srcset="../../pictures/board-dark.png" media="(prefers-color-scheme: dark)"><img src="../../pictures/board.png" alt="The Board" width="1280" height="800"></picture></p>'
		);
		expect(pageAt(pages, 'index.html')).toContain(
			'<source srcset="../pictures/today-dark.png" media="(prefers-color-scheme: dark)"><img src="../pictures/today.png"'
		);
	});

	it('shows a listed drawing as one image of this deploy, at its size', () => {
		const pages = buildSite(
			repo(
				docs(
					'# Run it\n\n## The page\n\n![One build](https://nonameolsson.github.io/nightjar/drawings/one-build.svg)\n'
				)
			)
		);
		expect(pageAt(pages, 'run/index.html')).toContain(
			'<p><img class="drawing" src="../../drawings/one-build.svg" alt="One build" width="510" height="765"></p>'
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
		expect(page).toContain('<details open><summary>Get started</summary>');
		expect(page).toContain('<details><summary>Write work</summary>');
		expect(page).toContain(
			'<a href="../run/" aria-current="page">Run it</a><ul><li><a href="#the-page">The page</a></li></ul>'
		);
		expect(page).toContain('<a href="../install/">Install</a>');
		expect(page.match(/aria-current="page"/g)).toHaveLength(2);
	});

	it('lists the on-page headings, and the previous and next Articles', () => {
		expect(page).toContain(
			'<ul><li><a href="#the-page">The page</a></li><li class="sub"><a href="#a-part">A part</a></li></ul></div></nav>'
		);
		expect(page).toContain('<a class="prev" href="../install/" rel="prev">');
		expect(page).toContain('<a class="next" href="../ticket-contract/" rel="next">');
		expect(pageAt(pages, 'install/index.html')).not.toContain('class="prev"');
	});

	it('sends the Next button where the Article says, and leaves out the line that says it', () => {
		const next = (end: string) => {
			const html = pageAt(
				buildSite(repo(docs(`# Run it\n\n## The page\n\nText.\n\n${end}\n`))),
				'run/index.html'
			);
			return { html, to: /class="next" href="([^"]*)"/.exec(html)?.[1] };
		};
		const line = next('Next: [Install](install.md#node).');
		expect(line.to).toBe('../install/');
		expect(line.html).not.toContain('Next: ');
		const more = next('Next: [Install](install.md). Stuck? Ask.');
		expect(more.to).toBe('../install/');
		expect(more.html).toContain('Stuck? Ask.');
		expect(next('## Next\n\n- Set up: [Install](install.md)\n- Else').to).toBe('../install/');
		// no page of the site: the index's order decides, and the line stays
		const out = next('Next: [the README](../../README.md)');
		expect(out.to).toBe('../ticket-contract/');
		expect(out.html).toContain('Next: ');
	});

	it('says how far along Learn a page is, and lets a dotted name break after its dots', () => {
		const files = docs('# Run it\n\n## The page\n\nSet `limits.usd` in `a file.md`.\n');
		const run = pageAt(
			buildSite(
				repo({ ...files, 'docs/articles/README.md': INDEX.replace('Get started', 'Learn') })
			),
			'run/index.html'
		);
		expect(run).toContain('Learn</a>, 2 of 2</p>');
		expect(page).not.toContain(' of 2</p>');
		expect(run).toContain('<code>limits.<wbr>usd</code>');
		expect(run).toContain('<code>a file.md</code>');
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

	it('stands a short opening paragraph with the title, and leaves a long or generated one in the text', () => {
		const opening = (text: string) =>
			pageAt(buildSite(repo(docs(`# Run it\n\n${text}\n\n## The page\n`))), 'run/index.html');
		const lead = (text: string) => `<p class="lead">${text}</p>`;
		expect(opening('Short.')).toContain(lead('Short.'));
		expect(opening('Short.').match(/Short\./g)).toHaveLength(1);
		expect(opening('Long. '.repeat(60).trim())).not.toContain('class="lead"');
	});

	it('boxes code with its kind and a hidden Copy button, and what a command prints without one', () => {
		const code = pageAt(
			buildSite(
				repo(
					docs(
						'# Run it\n\n## The page\n\n```json\n{\n}\n```\n\n```bash\nnpm i\n```\n\n```text\ndone\n```\n'
					)
				)
			),
			'run/index.html'
		);
		expect(code).toContain('<div class="code file" data-kind="factory.json"><pre tabindex="0">');
		expect(code).toContain(
			'<div class="code file one" data-kind="Shell"><pre tabindex="0"><code class="language-bash">npm i</code></pre><button type="button" class="copy" hidden>Copy</button></div>'
		);
		expect(code).toContain(
			'<div class="code one"><pre tabindex="0"><code class="language-text">done</code></pre></div>'
		);
	});

	it('names the file a json block is, or is a part of', () => {
		const code = pageAt(
			buildSite(
				repo(
					docs(
						'# Run it\n\n## The page\n\n```json\n"limits": {\n}\n```\n\n```json not factory.json: your own settings, config.json\n{\n}\n```\n'
					)
				)
			),
			'run/index.html'
		);
		expect(code).toContain('data-kind="Part of factory.json"');
		expect(code).toContain('data-kind="Your own settings, config.json"');
	});

	it('gives a narrow screen a Contents <details> holding the sidebar list', () => {
		const side = /<aside class="sidebar">(.*?)<\/aside>/s.exec(page)?.[1] ?? 'none';
		expect(page).toContain(
			`<details class="contents"><summary>Contents</summary>${side}</details>`
		);
	});

	it('writes a 404 page that links to the index', () => {
		expect(pageAt(pages, '404.html')).toContain('Page not found');
		expect(pageAt(pages, '404.html')).toContain('<a href="/nightjar/docs/">');
	});

	it('loads nothing from another origin', () => {
		for (const p of pages) {
			// the scripts are the site's own search.js, page.js, terms.js and redirect.js, from the same folder tree
			expect(
				p.html
					.replace(
						/<script src="(?:\.\.\/|\/nightjar\/docs\/)?(?:search|terms|page)\.js" defer><\/script>/g,
						''
					)
					.replace('<script src="../redirect.js"></script>', '')
			).not.toMatch(/<script/i);
			// its links are its own stylesheet and the showcase page's font
			expect(p.html).not.toMatch(/<link[^>]*href="(?:https?:)?\/\//i);
			expect(p.html).not.toMatch(/\ssrc="(?:https?:)?\/\//);
		}
	});
});

describe('the start page', () => {
	const index =
		'# The guide\n\nHello.\n\n## Get started\n\n- [Install](install.md): you are new\n\n## Learn\n\n- [Run it](run.md)\n\n## Brand new\n\n- [The Ticket contract](../ticket-contract.md): you want `rules`\n';
	const page = pageAt(
		buildSite(repo({ ...docs('# Run it\n\n## The page\n'), 'docs/articles/README.md': index })),
		'index.html'
	);

	it('draws each group of the index at its anchor, one it has no place for as a sign', () => {
		expect(page).toContain('<section class="front" id="get-started">');
		expect(page).toContain('<section class="route" id="learn">');
		expect(page).toContain('<section class="sign" id="brand-new">');
		expect(page).not.toContain('class="help"');
	});

	it('holds the Contents list of a narrow screen, every group folded', () => {
		expect(page).toContain('<details class="contents"><summary>Contents</summary>');
		expect(page).toContain('<details><summary>Get started</summary>');
		expect(page).toContain('<li><a href="run/">Run it</a></li>');
	});

	it('sends a reader whose build stopped to the first page of Help, where the index has one', () => {
		expect(page).not.toContain('Something stopped?');
		const helped = buildSite(
			repo({
				...docs('# Run it\n\n## The page\n'),
				'docs/articles/README.md': index.replace('## Brand new', '## Help')
			})
		);
		expect(pageAt(helped, 'index.html')).toContain(
			'<p class="stuck">Something stopped? <a href="ticket-contract/">The Ticket contract</a></p>'
		);
	});

	it("says each Article's situation as a sentence under its link, and nothing where the index gives none", () => {
		expect(page).toContain('<h3><a href="install/">Install</a></h3><p>You are new</p>');
		expect(page).toContain('<p>You want <code>rules</code></p>');
		expect(page).toContain('<h3><a href="run/">Run it</a></h3></li>');
	});
});

describe('terms', () => {
	const INDEXED =
		'# The guide\n\nA Feature is work.\n\n## Get started\n\n- [Words](words.md)\n- [Run it](run.md)\n';
	const files = {
		'CHANGELOG.md': '# Changelog\n',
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

describe('the Changelog', () => {
	const run = '# Run it\n\n## The page\n';
	const log = (...entries: string[]) => `# Changelog\n\nWhat changed.\n\n${entries.join('\n')}`;
	// an entry with a lead and one sentence after it, its version line where one is given
	const entry = (date: string, kind: string, name: string, version?: string, extra = '') =>
		`## ${date} — ${kind} — ${name}\n\n${version === undefined ? '' : `Version: ${version}\n\n`}Lead of ${name}.\n\nA sentence of the rest.${extra}\n`;
	const build = (changelog: string) => buildSite(repo({ ...docs(run), 'CHANGELOG.md': changelog }));
	const idsOf = (page: string) => [...page.matchAll(/<h[23] id="([^"]+)"/g)].map((m) => m[1]);

	it('writes a page with its title and no entry for an empty Changelog', () => {
		const page = pageAt(build('# Changelog\n\nWhat changed.\n'), 'changelog/index.html');
		expect(page).toContain('<title>Changelog · Nightjar</title>');
		expect(page).toContain('<h1>Changelog</h1>');
		expect(page).toContain('<p>Nothing is listed yet.</p>');
		expect(page).not.toContain('<article class="entry"');
		expect(page).not.toContain('<section');
	});

	it('groups entries Unreleased only, each entry at its anchor with its parts', () => {
		const page = pageAt(
			build(
				log(
					entry(
						'2026-12-11',
						'Added',
						'The Changelog',
						undefined,
						'\n\nFeature: #1086. Decision: `docs/adr/0057-a-changelog-entry-per-feature-stamped-with-its-release.md`.'
					)
				)
			),
			'changelog/index.html'
		);
		expect(idsOf(page)).toEqual(['unreleased', '2026-12-11-the-changelog']);
		expect(page).toContain(
			'<h2 id="unreleased" aria-label="Unreleased">Unreleased<a class="anchor" href="#unreleased" aria-label="Link to Unreleased">#</a></h2>'
		);
		expect(page).toContain('<span class="kind kind-added">Added</span>');
		expect(page).toContain(
			'<h3 id="2026-12-11-the-changelog" aria-label="The Changelog">The Changelog<a class="anchor" href="#2026-12-11-the-changelog" aria-label="Link to The Changelog">#</a></h3>'
		);
		expect(page).toContain('<time datetime="2026-12-11">2026-12-11</time>');
		expect(page).toContain('<p class="lead">Lead of The Changelog.</p>');
		expect(page).toContain('<p>A sentence of the rest.</p>');
		expect(page).toContain(
			'<p class="pointer">Feature: <a href="https://github.com/nonameolsson/nightjar/issues/1086">#1086</a>. Decision: <code>docs/adr/0057-a-changelog-entry-per-feature-stamped-with-its-release.md</code>.</p>'
		);
		expect(page.match(/<article class="entry"/g)).toHaveLength(1);
	});

	it('groups two versions newest first, Unreleased above them, each entry under its own', () => {
		const page = pageAt(
			build(
				log(
					entry('2026-12-14', 'Fixed', 'A fix'),
					entry('2026-12-11', 'Added', 'The Changelog', '0.11.0'),
					entry('2026-12-01', 'Improved', 'Older work', '0.9.0'),
					entry('2026-11-20', 'Added', 'Oldest work', '0.9.0')
				)
			),
			'changelog/index.html'
		);
		expect(idsOf(page)).toEqual([
			'unreleased',
			'2026-12-14-a-fix',
			'v0-11-0',
			'2026-12-11-the-changelog',
			'v0-9-0',
			'2026-12-01-older-work',
			'2026-11-20-oldest-work'
		]);
		expect(page).toContain(
			'<h2 id="v0-11-0" aria-label="0.11.0">0.11.0<a class="anchor" href="#v0-11-0"'
		);
		expect(page).toContain('<span class="kind kind-fixed">Fixed</span>');
		expect(page).toContain('<span class="kind kind-improved">Improved</span>');
		// the sidebar's column of headings lists the releases
		expect(page).toContain(
			'<ul><li><a href="#unreleased">Unreleased</a></li><li><a href="#v0-11-0">0.11.0</a></li><li><a href="#v0-9-0">0.9.0</a></li></ul></div></nav>'
		);
	});

	it('links the page from the sidebar of every page, marked on its own', () => {
		const pages = build(log(entry('2026-12-11', 'Added', 'The Changelog')));
		for (const p of pages.filter(
			(q) => q.path.endsWith('/index.html') && q.path !== 'changelog/index.html'
		))
			expect(p.html).toContain(
				'<ul class="more"><li><a href="../changelog/">Changelog</a></li></ul>'
			);
		expect(pageAt(pages, 'changelog/index.html')).toContain(
			'<ul class="more"><li><a href="../changelog/" aria-current="page">Changelog</a></li></ul>'
		);
	});

	it('puts each entry in the search index as a result of its own, by its name', () => {
		const pages = build(
			log(
				entry('2026-12-14', 'Fixed', 'A fix'),
				entry('2026-12-11', 'Added', 'The Changelog', '0.11.0')
			)
		);
		const found = z
			.array(z.object({ kind: z.string(), text: z.string(), article: z.string(), url: z.string() }))
			.parse(JSON.parse(pageAt(pages, 'search.json')));
		expect(found.filter((e) => e.article === 'Changelog')).toEqual([
			{ kind: 'title', text: 'Changelog', article: 'Changelog', url: 'changelog/' },
			{ kind: 'heading', text: 'A fix', article: 'Changelog', url: 'changelog/#2026-12-14-a-fix' },
			{
				kind: 'heading',
				text: 'The Changelog',
				article: 'Changelog',
				url: 'changelog/#2026-12-11-the-changelog'
			}
		]);
	});

	it('resolves a link in an entry as an Article does: to a page, or to a file on GitHub', () => {
		const html = pageAt(
			build(
				log(
					entry(
						'2026-12-11',
						'Added',
						'The Changelog',
						undefined,
						' See [Install](docs/articles/install.md#node), [the guide](docs/articles/README.md) and [the contract](docs/ticket-contract.md).'
					)
				)
			),
			'changelog/index.html'
		);
		expect(html).toContain('<a href="../install/#node">Install</a>');
		expect(html).toContain('<a href="../">the guide</a>');
		expect(html).toContain('<a href="../ticket-contract/">the contract</a>');
	});

	it('fails a link in an entry to a file that does not exist, with CHANGELOG.md and its line', () => {
		expect(() =>
			build(
				log(entry('2026-12-11', 'Added', 'The Changelog', undefined, ' See [gone](docs/gone.md).'))
			)
		).toThrow('CHANGELOG.md:9: a link to docs/gone.md, which does not exist');
		expect(() =>
			build(
				log(
					entry(
						'2026-12-11',
						'Added',
						'The Changelog',
						undefined,
						' See [Node](docs/articles/install.md#nope).'
					)
				)
			)
		).toThrow('CHANGELOG.md:9: a link to docs/articles/install.md#nope');
	});

	it('leads a shipped entry to where a heading it names went, and still fails an Article that names it', () => {
		const files = {
			...docs(run),
			'docs/redirects.json': JSON.stringify({
				run: {
					anchors: { old: 'articles/install.md#node', older: 'articles/run.md#the-page' }
				}
			})
		};
		const links = ' See [Old](docs/articles/run.md#old) and [Older](docs/articles/run.md#older).';
		const page = pageAt(
			buildSite(
				repo({
					...files,
					'CHANGELOG.md': log(entry('2026-12-11', 'Added', 'The page', '0.11.0', links))
				})
			),
			'changelog/index.html'
		);
		expect(page).toContain('<a href="../install/#node">Old</a>');
		expect(page).toContain('<a href="../run/#the-page">Older</a>');
		expect(() =>
			buildSite(repo({ ...files, 'docs/articles/run.md': `${run}\nSee [Old](run.md#old).\n` }))
		).toThrow('a link to run.md#old, a heading docs/articles/run.md does not have');
	});

	it('fails an entry out of form with its line, and a repo with no CHANGELOG.md', () => {
		expect(() => build(log('## Added — The Changelog\n\nA lead.\n\nOne more.\n'))).toThrow(
			"CHANGELOG.md:5: an entry's heading is"
		);
		const without: Record<string, string> = { ...docs(run) };
		delete without['CHANGELOG.md'];
		expect(() => buildSite(repo(without))).toThrow('CHANGELOG.md:1: no CHANGELOG.md');
	});

	it('is no Article where the index lists it, and has one sidebar link', () => {
		const pages = buildSite(
			repo({
				...docs(run),
				'docs/articles/README.md': `${INDEX}\n## Help\n\n- [Changelog](../../CHANGELOG.md): you want what changed\n`
			})
		);
		expect(pages.map((p) => p.path).filter((p) => p.includes('hangelog'))).toEqual([
			'changelog/index.html'
		]);
		const home = pageAt(pages, 'index.html');
		const side =
			/<aside class="sidebar">(.*?)<\/aside>/s.exec(pageAt(pages, 'run/index.html'))?.[1] ?? 'none';
		expect(side.match(/changelog\//g)).toHaveLength(1);
		expect(side).not.toContain('<summary>Help</summary>');
		// the start page links it as the page
		expect(home).toContain('<a href="changelog/">Changelog</a></h3><p>You want what changed</p>');
		const found = z
			.array(
				z.object({
					kind: z.string(),
					text: z.string(),
					article: z.string(),
					url: z.string(),
					when: z.string().optional()
				})
			)
			.parse(JSON.parse(pageAt(pages, 'search.json')));
		expect(found).toContainEqual({
			kind: 'title',
			text: 'Changelog',
			article: 'Changelog',
			url: 'changelog/',
			when: 'you want what changed'
		});
	});

	it("marks its title and every entry `help` where the index lists it in the Help group, as an Article's lines are", () => {
		// the `help` of each line of the Changelog in search.json: its title, then its two entries
		const search = (index: string) => {
			const pages = buildSite(
				repo({
					...docs(run),
					'CHANGELOG.md': log(
						entry('2026-12-14', 'Fixed', 'A fix'),
						entry('2026-12-11', 'Added', 'The Changelog')
					),
					'docs/articles/README.md': index
				})
			);
			return z
				.array(z.object({ article: z.string(), help: z.boolean().optional() }))
				.parse(JSON.parse(pageAt(pages, 'search.json')))
				.filter((e) => e.article === 'Changelog')
				.map((e) => e.help);
		};
		expect(
			search(`${INDEX}\n## Help\n\n- [Changelog](../../CHANGELOG.md): you want what changed\n`)
		).toEqual([true, true, true]);
		expect(
			search(`${INDEX}\n## Other\n\n- [Changelog](../../CHANGELOG.md): you want it\n`)
		).toEqual([undefined, undefined, undefined]);
	});

	it('shows an entry that is only a file as Unreleased, at the anchor it keeps after release', () => {
		const file = entry(
			'2026-12-14',
			'Fixed',
			'A fix',
			undefined,
			' See [Install](docs/articles/install.md#node).'
		);
		const root = repo({
			...docs(run),
			'CHANGELOG.md': log(entry('2026-12-11', 'Added', 'The Changelog', '0.11.0')),
			'changelog/7.md': file
		});
		const before = pageAt(buildSite(root), 'changelog/index.html');
		expect(idsOf(before)).toEqual([
			'unreleased',
			'2026-12-14-a-fix',
			'v0-11-0',
			'2026-12-11-the-changelog'
		]);
		expect(before).toContain('<a href="../install/#node">Install</a>');
		expect(pageAt(buildSite(root), 'search.json')).toContain('changelog/#2026-12-14-a-fix');

		writeFileSync(join(root, 'anchors.json'), '["2026-12-14-a-fix"]');
		release(['--stamp', '0.12.0', '--anchors', join(root, 'anchors.json')], root);
		expect(existsSync(join(root, 'changelog/7.md'))).toBe(false);
		expect(idsOf(pageAt(buildSite(root), 'changelog/index.html'))).toEqual([
			'v0-12-0',
			'2026-12-14-a-fix',
			'v0-11-0',
			'2026-12-11-the-changelog'
		]);
	});

	it('names an entry file, not CHANGELOG.md, for a broken link in it', () => {
		const root = repo({
			...docs(run),
			'changelog/7.md': entry(
				'2026-12-14',
				'Fixed',
				'A fix',
				undefined,
				' See [gone](docs/gone.md).'
			)
		});
		expect(() => buildSite(root)).toThrow(
			'changelog/7.md:5: a link to docs/gone.md, which does not exist'
		);
	});

	it('refuses an Article that would have its page', () => {
		expect(() =>
			buildSite(
				repo({
					...docs(run),
					'docs/articles/README.md': `${INDEX}- [Changelog](changelog.md)\n`,
					'docs/articles/changelog.md': '# Changelog\n'
				})
			)
		).toThrow("docs/articles/README.md:13: changelog.md would have the Changelog's page");
	});
});

describe('redirects', () => {
	const REDIRECTS = 'docs/redirects.json';
	const moved = (redirects: unknown) =>
		buildSite(
			repo({
				...docs('# Run it\n\n## The page\n'),
				[REDIRECTS]: JSON.stringify(redirects, null, '\t')
			})
		);

	// what redirect.js sends a reader of `page` to, who came with `hash`
	function sentTo(pages: readonly Page[], page: string, hash: string): string {
		const html = pageAt(pages, page);
		const attr = (name: string) =>
			(new RegExp(`${name}="([^"]*)"`).exec(html)?.[1] ?? '').replace(/&#(\d+);/g, (_, n: string) =>
				String.fromCharCode(Number(n))
			);
		let to = '';
		new Script(pageAt(pages, 'redirect.js')).runInNewContext({
			document: { documentElement: { getAttribute: attr } },
			location: { hash, replace: (url: string) => (to = url) }
		});
		return to;
	}

	it('writes a page for each gone page, sending each old anchor where it went', () => {
		const pages = moved({
			'going-further': {
				to: 'articles/README.md',
				anchors: { 'the-page': 'articles/run.md#the-page', node: 'articles/install.md#node' }
			}
		});
		expect(pages.map((p) => p.path)).toEqual(
			expect.arrayContaining(['going-further/index.html', 'redirect.js'])
		);
		expect(sentTo(pages, 'going-further/index.html', '#the-page')).toBe('../run/#the-page');
		expect(sentTo(pages, 'going-further/index.html', '#node')).toBe('../install/#node');
		expect(sentTo(pages, 'going-further/index.html', '#gone')).toBe('../');
		expect(sentTo(pages, 'going-further/index.html', '')).toBe('../');
	});

	it('sends a reader with JavaScript off to the page`s own target, and keeps it out of search', () => {
		const page = pageAt(
			moved({ 'going-further': { to: 'articles/run.md' } }),
			'going-further/index.html'
		);
		expect(page).toContain(
			'<noscript><meta http-equiv="refresh" content="0; url=../run/"></noscript>'
		);
		expect(page).toContain('<a href="../run/">');
		expect(page).toContain('<meta name="robots" content="noindex">');
	});

	it('writes no redirect.js when the repo has no redirects', () => {
		expect(buildSite(repo(docs('# Run it\n\n## The page\n'))).map((p) => p.path)).not.toContain(
			'redirect.js'
		);
	});

	it('fails a target that does not exist, and a page the site still has, with the line', () => {
		expect(() => moved({ 'going-further': { to: 'articles/gone.md' } })).toThrow(
			`${REDIRECTS}:2: a link to articles/gone.md, which does not exist`
		);
		expect(() =>
			moved({
				'going-further': { to: 'articles/README.md', anchors: { a: 'articles/run.md#nope' } }
			})
		).toThrow(
			`${REDIRECTS}:5: a link to articles/run.md#nope, a heading docs/articles/run.md does not have`
		);
		expect(() => moved({ run: { to: 'articles/README.md' } })).toThrow(
			`${REDIRECTS}:2: run is the page of docs/articles/run.md: a "to" is only for a page that is gone`
		);
		expect(() => moved({ 'going-further': { anchors: {} } })).toThrow(
			`${REDIRECTS}:2: going-further is not a page of the site: give it a "to"`
		);
		expect(() => moved({ run: { anchors: { 'the-page': 'articles/install.md' } } })).toThrow(
			`${REDIRECTS}:4: run#the-page is still a heading of docs/articles/run.md`
		);
	});

	it("sends a moved anchor of a page the site still has on, and leaves the page's other anchors be", () => {
		const pages = moved({
			run: { anchors: { 'old-page': 'articles/run.md#the-page', node: 'articles/install.md#node' } }
		});
		const run = pageAt(pages, 'run/index.html');
		expect(run).toContain('<script src="../redirect.js"></script>');
		expect(sentTo(pages, 'run/index.html', '#old-page')).toBe('#the-page');
		expect(sentTo(pages, 'run/index.html', '#node')).toBe('../install/#node');
		expect(sentTo(pages, 'run/index.html', '#the-page')).toBe('');
		expect(pageAt(pages, 'install/index.html')).not.toContain('redirect.js');
	});
});

describe('docs/pages.json', () => {
	const ALL = {
		'': ['get-started', 'the-guide', 'write-work'],
		changelog: [],
		install: ['install', 'node'],
		run: ['run-it', 'the-page'],
		'ticket-contract': ['the-ticket-contract', 'acceptance-criteria']
	};
	const site = (
		pages: Readonly<Record<string, readonly string[]>>,
		redirects?: unknown,
		run = '# Run it\n\n## The page\n'
	) =>
		buildSite(
			repo({
				...docs(run),
				'docs/pages.json': JSON.stringify(
					Object.fromEntries(
						Object.entries(pages)
							.sort(([a], [b]) => (a < b ? -1 : 1))
							.map(([p, a]) => [p, [...a].sort()])
					)
				),
				...(redirects === undefined ? {} : { 'docs/redirects.json': JSON.stringify(redirects) })
			})
		);

	it('builds when every page and heading it ever had is built or sent on', () => {
		expect(() =>
			site(
				{ ...ALL, old: ['a'], run: ['gone', 'run-it', 'the-page'] },
				{
					old: { to: 'articles/run.md', anchors: { a: 'articles/run.md' } },
					run: { anchors: { gone: 'articles/run.md#the-page' } }
				}
			)
		).not.toThrow();
	});

	it('fails an Article removed from the site with no redirect', () => {
		expect(() => site({ ...ALL, old: [] })).toThrow(
			'docs/pages.json:1: old was a page of the site and is gone: add it to docs/redirects.json'
		);
	});

	it('fails a heading renamed with no redirect', () => {
		expect(() => site(ALL, undefined, '# Run it\n\n## The new page\n')).toThrow(
			`docs/pages.json:1: run#the-page was a heading and is gone: add "the-page" under "run"'s "anchors" in docs/redirects.json`
		);
	});

	it('fails an Article or heading added without its place in the list', () => {
		expect(() => site({ ...ALL, run: ['run-it'] })).toThrow(
			'docs/pages.json:1: the list lacks run#the-page: run npm run pages'
		);
	});

	it('adds every page and heading it builds to the list with npm run pages, keeping the gone ones', () => {
		const root = repo({
			...docs('# Run it\n\n## The page\n'),
			'docs/pages.json': '{ "old": ["a"] }'
		});
		buildSite(root, () => null, 'write');
		expect(JSON.parse(readFileSync(join(root, 'docs/pages.json'), 'utf8'))).toEqual(
			Object.fromEntries(
				Object.entries({ ...ALL, old: ['a'] })
					.sort(([a], [b]) => (a < b ? -1 : 1))
					.map(([p, a]) => [p, [...a].sort()])
			)
		);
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
		// a gone page has a `to`; a page the site still has may list moved anchors alone, and gets no page of its own
		const gone = Object.values(
			z
				.record(z.string(), z.object({ to: z.string().optional() }))
				.parse(JSON.parse(readFileSync('docs/redirects.json', 'utf8')))
		).filter((r) => r.to !== undefined).length;
		// the 404 page, search.json, search.js, terms.js, style.css, page.js and the two birds, a page for each gone page, and redirect.js
		expect(pages).toHaveLength(listed + 9 + gone + 1);
		expect(pages.map((p) => p.path)).toEqual(
			expect.arrayContaining([
				'index.html',
				'ticket-contract/index.html',
				'custom-adapters/index.html',
				'going-further/index.html'
			])
		);
	});

	// the Go's Article has a section on a Go over a merged pull request that links the Signals it names and the Cause, rather than repeat them; its words are free to change. The test above holds that each link reaches a file and heading that exist, and scripts/docs-links.spec.ts that no mention goes unlinked
	it('links the Signals and the Cause from its section on a Go over a merged pull request', () => {
		const article = readFileSync('docs/articles/the-go.md', 'utf8');
		const section = article
			.split('\n## ')
			.find((s) => s.startsWith('A Go on a Feature whose pull request merged\n'));
		const links = [...(section ?? '').matchAll(/\]\(([^)\s]+)\)/g)].map(([, href]) => href);
		expect(links).toEqual(
			expect.arrayContaining([
				'reference/signals.md#factory-go',
				'reference/signals.md#needs-info',
				'#the-cause-of-a-hand-back'
			])
		);
	});

	it('keeps every heading of going-further.md, gone in #1283, reaching where its facts went', () => {
		const redirects = z
			.record(z.string(), z.object({ anchors: z.record(z.string(), z.string()) }))
			.parse(JSON.parse(readFileSync('docs/redirects.json', 'utf8')));
		expect(Object.keys(redirects['going-further']?.anchors ?? {}).sort()).toEqual(
			[
				'going-further',
				'make-features-automatically-sources',
				'check-a-feature-or-learn-from-failures',
				'find-code-that-is-hard-to-change-nightjar-survey',
				'tune-the-review',
				'let-nightjar-fix-its-own-red-pull-requests-pullchecks',
				'take-ready-pull-requests-out-of-draft-publish',
				'build-several-features-at-once',
				'many-repos-azure-devops',
				'see-the-hierarchy-in-a-github-project',
				'another-tracker-or-code-host',
				'find-a-bugs-cause-nightjar-explore',
				'under---watch-and-in-doctor',
				'talk-to-nightjar-from-claude-code-nightjar-mcp',
				'nightjar-in-your-claude-code-status-line'
			].sort()
		);
	});
});
