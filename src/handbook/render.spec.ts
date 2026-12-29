import { describe, expect, it } from 'vitest';
import { escape, html } from '../html.js';
import { readArticle } from './reader.js';
import { blocksHtml, codeHtml, inlineHtml, type Render } from './render.js';

const render = (over: Partial<Render> = {}): Render => ({
	resolve: (href) => `/to/${href}`,
	picture: (b) =>
		html`<p>picture ${escape('name' in b.picture ? b.picture.name : b.picture.drawing)}</p>`,
	...over
});

const article = (body: string) => readArticle('docs/articles/a.md', `# A\n\n${body}\n`);

describe('an Article as HTML', () => {
	it('draws each heading with its anchor and a link to it', () => {
		expect(blocksHtml(article('## Start it').blocks, render())).toBe(
			'<h2 id="start-it" aria-label="Start it">Start it<a class="anchor" href="#start-it" aria-label="Link to Start it">#</a></h2>'
		);
	});

	it('resolves each link as the page says, and adds what the page adds to it', () => {
		const [p] = article('See [the Go](the-go.md) and [GitHub](https://github.com).').blocks;
		if (p?.kind !== 'paragraph') throw new Error('no paragraph');
		const external = render({
			resolve: (href) => (href.startsWith('http') ? href : `/handbook/${href}`),
			linkAttrs: (href) => (href.startsWith('http') ? html`target="_blank"` : html``)
		});
		expect(inlineHtml(p.text, external)).toBe(
			'See <a href="/handbook/the-go.md">the Go</a> and <a href="https://github.com" target="_blank">GitHub</a>.'
		);
	});

	it('escapes text and code, and keeps a tight list item as its text alone', () => {
		expect(blocksHtml(article('- `a<b>` & **bold**\n- [ ] open').blocks, render())).toBe(
			'<ul><li><code>a&#60;b&#62;</code> &#38; <strong>bold</strong></li><li class="task"><input type="checkbox" disabled> open</li></ul>'
		);
	});

	it('writes the code in a line of text as the page says, and a fenced block as it stands', () => {
		const r = render({ inlineCode: (text) => html`${escape(text.toUpperCase())}` });
		expect(blocksHtml(article('Set `a<b`.\n\n```bash\nnightjar ui\n```').blocks, r)).toBe(
			'<p>Set <code>A&#60;B</code>.</p>\n<pre><code class="language-bash">nightjar ui</code></pre>'
		);
	});

	it('adds what the page adds to a list item', () => {
		const list = article('- one\n- [ ] two').blocks;
		const r = render({ itemAttrs: (item) => html`id="at-${item.line}"` });
		expect(blocksHtml(list, r)).toBe(
			'<ul><li id="at-3">one</li><li class="task" id="at-4"><input type="checkbox" disabled> two</li></ul>'
		);
	});

	it('leaves a picture of the page to the page', () => {
		const md = '![The Board](https://nonameolsson.github.io/nightjar/pictures/board.png)';
		expect(blocksHtml(article(md).blocks, render())).toBe('<p>picture board</p>');
	});

	it('leaves a block of code and what holds a table to a page that says how it shows them', () => {
		const r = render({
			code: (b) => html`<div class="code">${codeHtml(b)}</div>`,
			table: (table) => html`<div class="scroll">${table}</div>`
		});
		expect(blocksHtml(article('```bash\nnightjar ui\n```').blocks, r)).toBe(
			'<div class="code"><code class="language-bash">nightjar ui</code></div>'
		);
		expect(blocksHtml(article('| a |\n|---|\n| 1 |').blocks, r)).toBe(
			'<div class="scroll"><table><thead><tr><th>a</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table></div>'
		);
	});

	it('draws a closed details block with its summary escaped and its blocks inside', () => {
		const md =
			'<details>\n<summary> Say "go" to it? </summary>\n\nSee [b](b.md).\n\n- one\n\n</details>';
		expect(blocksHtml(article(md).blocks, render())).toBe(
			'<details><summary>Say &#34;go&#34; to it?</summary><p>See <a href="/to/b.md">b</a>.</p>\n<ul><li>one</li></ul></details>'
		);
	});

	it('draws a box with its name', () => {
		expect(blocksHtml(article('> [!WARNING]\n> This **spends** money.').blocks, render())).toBe(
			'<div class="callout callout-warning" role="note"><p class="callout-name">Warning</p><p>This <strong>spends</strong> money.</p></div>'
		);
	});

	it('highlights code, and leaves what a command prints and Markdown as they are', () => {
		expect(blocksHtml(article('```json\n"a": 1\n```').blocks, render())).toBe(
			'<pre><code class="language-json"><span class="tk-key">&#34;a&#34;</span>: <span class="tk-number">1</span></code></pre>'
		);
		for (const lang of ['text', 'markdown'])
			expect(blocksHtml(article(`\`\`\`${lang}\n# 1\n\`\`\``).blocks, render())).toBe(
				`<pre><code class="language-${lang}"># 1</code></pre>`
			);
	});

	it('draws a fenced block with its language, and a table with its alignment', () => {
		expect(blocksHtml(article('```bash\nnightjar ui\n```').blocks, render())).toBe(
			'<pre><code class="language-bash">nightjar ui</code></pre>'
		);
		expect(blocksHtml(article('| a | b |\n|:--|--:|\n| 1 | 2 |').blocks, render())).toBe(
			'<table><thead><tr><th style="text-align: left">a</th><th style="text-align: right">b</th></tr></thead><tbody><tr><td style="text-align: left">1</td><td style="text-align: right">2</td></tr></tbody></table>'
		);
	});
});
