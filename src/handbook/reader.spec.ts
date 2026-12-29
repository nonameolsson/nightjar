import { describe, expect, it } from 'vitest';
import {
	ArticleError,
	links,
	markdownAnchors,
	readArticle,
	readFragment,
	readIndex,
	slug,
	whenOf
} from './reader.js';

const text = (t: string) => ({ kind: 'text', text: t });

describe('slug', () => {
	it('slugs a heading as GitHub does', () => {
		expect(
			[
				'Set up: `nightjar init`',
				'Your own settings: `~/.config/nightjar/config.json`',
				'Status line plugin (optional)',
				'See [the README](../README.md) first'
			].map(slug)
		).toEqual([
			'set-up-nightjar-init',
			'your-own-settings-confignightjarconfigjson',
			'status-line-plugin-optional',
			'see-the-readme-first'
		]);
	});
});

describe('markdownAnchors', () => {
	it('numbers a repeated heading and reads an explicit id', () => {
		expect([...markdownAnchors('## Steps\n## Steps\n<a id="factory-check"></a>')]).toEqual([
			'steps',
			'steps-1',
			'factory-check'
		]);
	});

	it('skips a heading inside a code block', () => {
		expect([...markdownAnchors('```markdown\n# Not a heading\n```\n## Real')]).toEqual(['real']);
	});
});

describe('readArticle', () => {
	it('reads the title from the one # heading, and each heading with its anchor', () => {
		const article = readArticle(
			'a.md',
			'# Run it\n\n## Steps\n\n### `bug`: prove it\n\n## Steps\n'
		);
		expect(article.title).toEqual([text('Run it')]);
		expect(article.blocks).toEqual([
			{ kind: 'heading', line: 3, level: 2, text: [text('Steps')], anchor: 'steps' },
			{
				kind: 'heading',
				line: 5,
				level: 3,
				text: [{ kind: 'code', text: 'bug' }, text(': prove it')],
				anchor: 'bug-prove-it'
			},
			{ kind: 'heading', line: 7, level: 2, text: [text('Steps')], anchor: 'steps-1' }
		]);
		expect([...article.anchors]).toEqual(['run-it', 'steps', 'bug-prove-it', 'steps-1']);
	});

	it('reads a paragraph over its lines, with code, links, bold and emphasis', () => {
		const article = readArticle(
			'a.md',
			'# T\n\nSee **the [guide](README.md#install)** and\n_its_ `nightjar ui` <https://example.com>, not snake_case.\n'
		);
		expect(article.blocks).toEqual([
			{
				kind: 'paragraph',
				line: 3,
				text: [
					text('See '),
					{
						kind: 'strong',
						children: [
							text('the '),
							{ kind: 'link', href: 'README.md#install', line: 3, children: [text('guide')] }
						]
					},
					text(' and\n'),
					{ kind: 'emphasis', children: [text('its')] },
					text(' '),
					{ kind: 'code', text: 'nightjar ui' },
					text(' '),
					{
						kind: 'link',
						href: 'https://example.com',
						line: 4,
						children: [text('https://example.com')]
					},
					text(', not snake_case.')
				]
			}
		]);
	});

	it('reads bold around code, and a star or underscore that opens nothing as text', () => {
		const [block] = readArticle('a.md', '# T\n\n**`needs-info`**: 2 * 3 and `a*b` _x\n').blocks;
		expect(block).toEqual({
			kind: 'paragraph',
			line: 3,
			text: [
				{ kind: 'strong', children: [{ kind: 'code', text: 'needs-info' }] },
				text(': 2 * 3 and '),
				{ kind: 'code', text: 'a*b' },
				text(' _x')
			]
		});
	});

	it('reads lists, nested lists, task lists and code inside an item', () => {
		const article = readArticle(
			'a.md',
			[
				'# T',
				'',
				'1. Write it:',
				'',
				'   ```bash',
				'   nightjar create plan.md',
				'   ```',
				'',
				'   The rules:',
				'   - one title',
				'',
				'2. Check it',
				'',
				'- [ ] open',
				'- [x] done'
			].join('\n')
		);
		expect(article.blocks).toEqual([
			{
				kind: 'list',
				line: 3,
				ordered: true,
				start: 1,
				items: [
					{
						line: 3,
						task: null,
						blocks: [
							{ kind: 'paragraph', line: 3, text: [text('Write it:')] },
							{ kind: 'code', line: 5, lang: 'bash', code: 'nightjar create plan.md' },
							{ kind: 'paragraph', line: 9, text: [text('The rules:')] },
							{
								kind: 'list',
								line: 10,
								ordered: false,
								start: 1,
								items: [
									{
										line: 10,
										task: null,
										blocks: [{ kind: 'paragraph', line: 10, text: [text('one title')] }]
									}
								]
							}
						]
					},
					{
						line: 12,
						task: null,
						blocks: [{ kind: 'paragraph', line: 12, text: [text('Check it')] }]
					}
				]
			},
			{
				kind: 'list',
				line: 14,
				ordered: false,
				start: 1,
				items: [
					{
						line: 14,
						task: 'open',
						blocks: [{ kind: 'paragraph', line: 14, text: [text('open')] }]
					},
					{
						line: 15,
						task: 'done',
						blocks: [{ kind: 'paragraph', line: 15, text: [text('done')] }]
					}
				]
			}
		]);
	});

	it('reads fenced code as it is, raw HTML in it included', () => {
		const article = readArticle('a.md', '# T\n\n```json\n{\n\t"a": "<b>"\n}\n```\n');
		expect(article.blocks).toEqual([
			{ kind: 'code', line: 3, lang: 'json', code: '{\n\t"a": "<b>"\n}' }
		]);
	});

	it('reads a table with its alignment, splitting cells at an unescaped pipe', () => {
		const article = readArticle(
			'a.md',
			'# T\n\n| Key | Default |\n| :-- | --: |\n| `a \\| b` | **1** |\n'
		);
		expect(article.blocks).toEqual([
			{
				kind: 'table',
				line: 3,
				align: ['left', 'right'],
				head: [[text('Key')], [text('Default')]],
				rows: [[[{ kind: 'code', text: 'a | b' }], [{ kind: 'strong', children: [text('1')] }]]]
			}
		]);
	});

	it('reads what follows the language of a code block', () => {
		expect(readArticle('a.md', '# T\n\n```json not factory.json: mine\n{}\n```\n').blocks).toEqual([
			{ kind: 'code', line: 3, lang: 'json', info: 'not factory.json: mine', code: '{}' }
		]);
	});

	it('reads a note, a tip and a warning, as GitHub draws them', () => {
		for (const callout of ['note', 'tip', 'warning'])
			expect(
				readArticle('a.md', `# T\n\n> [!${callout.toUpperCase()}]\n> Mind this.\n`).blocks
			).toEqual([
				{
					kind: 'quote',
					line: 3,
					callout,
					blocks: [{ kind: 'paragraph', line: 4, text: [text('Mind this.')] }]
				}
			]);
	});

	it('refuses a box of another kind, an empty one, and one where GitHub draws none', () => {
		const read = (md: string) => () => readArticle('a.md', `# T\n\n${md}\n`);
		expect(read('> [!CAUTION]\n> x')).toThrow(/^a\.md:3: a \[!CAUTION\] box: an Article has/);
		expect(read('> [!NOTE]')).toThrow(/^a\.md:3: a \[!NOTE\] box with nothing in it/);
		expect(read('- one\n\n  > [!NOTE]\n  > x')).toThrow(/^a\.md:5: a \[!NOTE\] box inside a list/);
	});

	it('reads a blockquote and an image on a line of its own', () => {
		const article = readArticle(
			'a.md',
			'# T\n\n> A quote\n> over two lines\n\n![The Board](https://example.com/board.png)\n'
		);
		expect(article.blocks).toEqual([
			{
				kind: 'quote',
				line: 3,
				blocks: [{ kind: 'paragraph', line: 3, text: [text('A quote\nover two lines')] }]
			},
			{ kind: 'image', line: 6, alt: 'The Board', src: 'https://example.com/board.png' }
		]);
	});

	it('reads an image of a listed nightjar ui picture as that picture', () => {
		const src = 'https://nonameolsson.github.io/nightjar/pictures/board.png';
		const article = readArticle('a.md', `# T\n\n![The Board](${src})\n`);
		expect(article.blocks).toEqual([
			{
				kind: 'picture',
				line: 3,
				alt: 'The Board',
				src,
				picture: { name: 'board', scenario: 'building', route: '/#board' }
			}
		]);
	});

	it('reads an image of a listed drawing as that drawing, and fails a name the list lacks', () => {
		const at = 'https://nonameolsson.github.io/nightjar/drawings/';
		expect(readArticle('a.md', `# A\n\n![One build](${at}one-build.svg)\n`).blocks).toMatchObject([
			{ kind: 'picture', src: `${at}one-build.svg`, picture: { drawing: 'one-build' } }
		]);
		expect(() => readArticle('a.md', `# A\n\n![x](${at}gone.svg)\n`)).toThrow(
			/^a\.md:3: a drawing gone\.svg/
		);
	});

	it('fails a picture name the list lacks, as an image or a link, with its file and line', () => {
		const at = 'https://nonameolsson.github.io/nightjar/pictures/';
		expect(() =>
			readArticle('docs/articles/run.md', `# T\n\nText\n\n![x](${at}gone.png)\n`)
		).toThrow(
			/^docs\/articles\/run\.md:5: a picture gone\.png that src\/handbook\/pictures\.ts does not list/
		);
		expect(() => readArticle('a.md', `# T\n\nSee [the Board](${at}bord.png).\n`)).toThrow(
			/^a\.md:3: a picture bord\.png/
		);
	});

	it('reads a closed <details> block as its summary and the Markdown it opens to', () => {
		const article = readArticle(
			'a.md',
			'# T\n\n<details>\n<summary> Another Tracker? </summary>\n\nSee [b](b.md).\n\n```text\n</details>\n```\n\n</details>\n\nAfter\n'
		);
		expect(article.blocks).toEqual([
			{
				kind: 'details',
				line: 3,
				summary: 'Another Tracker?',
				blocks: [
					{
						kind: 'paragraph',
						line: 6,
						text: [
							text('See '),
							{ kind: 'link', href: 'b.md', line: 6, children: [text('b')] },
							text('.')
						]
					},
					{ kind: 'code', line: 8, lang: 'text', code: '</details>' }
				]
			},
			{ kind: 'paragraph', line: 14, text: [text('After')] }
		]);
		expect(links(article.blocks)).toEqual([{ href: 'b.md', line: 6 }]);
	});

	it('fails a <details> block out of its shape with its file and line', () => {
		expect(() =>
			readArticle('a.md', '# T\n\n<details open>\n<summary>S</summary>\n</details>\n')
		).toThrow(/^a\.md:3: a <details> block opens with <details> alone/);
		expect(() => readArticle('a.md', '# T\n\n<details>\nText\n</details>\n')).toThrow(
			/^a\.md:4: a <details> block names what it holds/
		);
		expect(() =>
			readArticle('a.md', '# T\n\n<details>\n<summary>The `x` key</summary>\n</details>\n')
		).toThrow(/^a\.md:4: a <summary> holds plain words/);
		expect(() =>
			readArticle('a.md', '# T\n\n<details>\n<summary>S</summary>\nText\n</details>\n')
		).toThrow(/^a\.md:5: a blank line after <summary>/);
		expect(() => readArticle('a.md', '# T\n\n<details>\n<summary>S</summary>\n\nText\n')).toThrow(
			/^a\.md:3: a <details> block that is never closed/
		);
		expect(() =>
			readArticle('a.md', '# T\n\n<details>\n<summary>S</summary>\n\n## H\n\n</details>\n')
		).toThrow(/^a\.md:6: a heading inside/);
		expect(() => readArticle('a.md', '# T\n\n- <details>\n')).toThrow(
			/^a\.md:3: a <details> block inside/
		);
	});

	it('fails a raw HTML block with its file and line', () => {
		expect(() => readArticle('docs/articles/a.md', '# T\n\nText\n\n<div>\n')).toThrow(
			new ArticleError('docs/articles/a.md', 5, 'raw HTML: write it in Markdown')
		);
		expect(() => readArticle('a.md', '# T\n\nSee <b>this</b>\n')).toThrow(/^a\.md:3: raw HTML/);
	});

	it('fails any other block with its file and line', () => {
		expect(() => readArticle('a.md', 'Text first\n')).toThrow(/^a\.md:1: an Article starts/);
		expect(() => readArticle('a.md', '# T\n\n# Again\n')).toThrow(/^a\.md:3: a second # heading/);
		expect(() => readArticle('a.md', '# T\n\n#### Deep\n')).toThrow(/^a\.md:3: a heading below/);
		expect(() => readArticle('a.md', '# T\n\n---\n')).toThrow(/^a\.md:3: a thematic break/);
		expect(() => readArticle('a.md', '# T\n\n    code\n')).toThrow(/^a\.md:3: an indented code/);
		expect(() => readArticle('a.md', '# T\n\n```\nopen\n')).toThrow(/^a\.md:3: a code fence/);
		expect(() => readArticle('a.md', '# T\n\nSee ![x](y.png) here\n')).toThrow(
			/^a\.md:3: an image/
		);
	});

	it('lists every link and image with its line', () => {
		const article = readArticle(
			'a.md',
			'# T\n\n- [a](a.md)\n\n> [b](b.md#x)\n\n| c |\n| - |\n| [c](c.md) |\n\n![d](d.png)\n'
		);
		expect(links(article.blocks)).toEqual([
			{ href: 'a.md', line: 3 },
			{ href: 'b.md#x', line: 5 },
			{ href: 'c.md', line: 9 },
			{ href: 'd.png', line: 11 }
		]);
	});
});

describe('readFragment', () => {
	it('reads the blocks of a file with no # title, each with its line', () => {
		const blocks = readFragment('entry.md', '## A heading\r\n\r\nA paragraph.\r\n');
		expect(blocks.map((b) => [b.kind, b.line])).toEqual([
			['heading', 1],
			['paragraph', 3]
		]);
	});

	it('fails a second # title with the file and line, as in an Article', () => {
		expect(() => readFragment('entry.md', 'Text.\n\n# A title\n')).toThrow(ArticleError);
	});
});

describe('readIndex', () => {
	it('reads each ## heading as a group and its list as the Articles in order', () => {
		const index = readIndex(
			'README.md',
			'# Guide\n\nHello.\n\n## Get started\n\n- [Install](install.md): set up\n- [Words](words.md)\n\n## Help\n\n- [Troubleshooting](troubleshooting.md)\n'
		);
		expect(
			index.groups.map((g) => ({ name: g.name, articles: g.articles.map((a) => a.href) }))
		).toEqual([
			{ name: 'Get started', articles: ['install.md', 'words.md'] },
			{ name: 'Help', articles: ['troubleshooting.md'] }
		]);
		expect(index.groups[0]?.articles[0]).toEqual({
			href: 'install.md',
			line: 7,
			title: [text('Install')],
			when: [text('set up')]
		});
		expect(index.groups[0]?.articles[1]?.when).toEqual([]);
	});

	it('fails a group that holds anything but one list of links', () => {
		expect(() => readIndex('README.md', '# G\n\n## Help\n\nSome text\n')).toThrow(
			/^README\.md:5: the group Help holds one list/
		);
		expect(() => readIndex('README.md', '# G\n\n## Help\n\n- no link\n')).toThrow(
			/^README\.md:5: an item of Help/
		);
		expect(() => readIndex('README.md', '# G\n\n## Help\n')).toThrow(
			/^README\.md:3: the group Help lists no Article/
		);
	});
});

describe('whenOf', () => {
	it("leaves off the colon that leads an index item's words, and gives nothing for a colon alone", () => {
		const code = { kind: 'code', text: 'ui' } as const;
		expect(whenOf([{ kind: 'text', text: ': you want ' }, code])).toEqual([
			{ kind: 'text', text: 'you want ' },
			code
		]);
		expect(whenOf([{ kind: 'text', text: ': ' }, code])).toEqual([code]);
		expect(whenOf([])).toEqual([]);
	});
});
