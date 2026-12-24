import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EXAMPLE_PAGES, codeBlocks, fileFaults, parseExample } from './docs-examples.js';

const markdown = (path: string): string[] =>
	statSync(path).isDirectory()
		? readdirSync(path)
				.sort()
				.flatMap((name) => markdown(join(path, name)))
		: path.endsWith('.md')
			? [path]
			: [];

const pages = EXAMPLE_PAGES.flatMap(markdown);

const page = (...blocks: string[]) => `# A page\n\n${blocks.join('\n\nSome words.\n\n')}\n`;

describe('the code blocks of the docs', () => {
	it('finds the pages and their json blocks', () => {
		expect(pages).toContain('docs/articles/configure.md');
		expect(pages).toContain('docs/articles/reference/cli.md');
		expect(pages).toContain('docs/custom-adapters.md');
		const json = pages.flatMap((p) =>
			codeBlocks(readFileSync(p, 'utf8')).filter((b) => b.lang === 'json')
		);
		expect(json.length).toBeGreaterThan(30);
	});

	it.each(pages)(
		'%s: every block names its language, and every json block is factory.json the schema accepts',
		(p) => {
			expect(fileFaults(p)).toEqual([]);
		}
	);
});

describe('codeBlocks', () => {
	it('reads each fence with its line, language, marker and text', () => {
		const source =
			'# T\n\n```json not factory.json: why\n{}\n```\n\n````markdown\n```\nx\n```\n````\n';
		expect(codeBlocks(source)).toEqual([
			{ line: 3, lang: 'json', meta: 'not factory.json: why', text: '{}' },
			{ line: 7, lang: 'markdown', meta: '', text: '```\nx\n```' }
		]);
	});
});

describe('parseExample', () => {
	it('reads a whole object, and a fragment with no outer braces', () => {
		expect(parseExample('{ "check": "make" }')).toEqual({ check: 'make' });
		expect(parseExample('"limits": { "ticketUsd": 25 },\n"review": { "usd": 5 }')).toEqual({
			limits: { ticketUsd: 25 },
			review: { usd: 5 }
		});
		expect(parseExample('"limits": { ... }')).toBeNull();
	});
});

describe('fileFaults', () => {
	it('passes a fragment that leaves out the required keys', () => {
		expect(fileFaults('a.md', page('```json\n"limits": { "ticketUsd": 25 }\n```'))).toEqual([]);
	});

	it('names the file, the line and the key the schema refuses', () => {
		expect(fileFaults('a.md', page('```json\n"limits": { "ticketDollars": 25 }\n```'))).toEqual([
			'a.md:3: factory.json: limits: Unrecognized key: "ticketDollars"'
		]);
		expect(fileFaults('a.md', page('```json\n"review": { "fixRounds": 10 }\n```'))).toEqual([
			'a.md:3: factory.json: review.fixRounds: 10 is too big; it can be at most 5, so set it to 5 or less'
		]);
	});

	it('fails a block that is not JSON', () => {
		expect(fileFaults('a.md', page('```json\n"limits": { ... }\n```'))).toEqual([
			'a.md:3: not JSON, nor a fragment of factory.json; tag it `text` if it is not code'
		]);
	});

	it('lets through a block marked as another file, with its reason, if it is JSON', () => {
		expect(
			fileFaults(
				'a.md',
				page('```json not factory.json: your own config.json\n{ "dailyUsd": 25 }\n```')
			)
		).toEqual([]);
		expect(fileFaults('a.md', page('```json not factory.json:\n{ "dailyUsd": 25 }\n```'))).toEqual([
			'a.md:3: "not factory.json:" after json: the only marker is "not factory.json: <why>", for a block that is another file'
		]);
	});

	it('fails a block with no language', () => {
		expect(fileFaults('a.md', page('```\nnightjar doctor\n```'))).toEqual([
			'a.md:3: a code block with no language; name one (bash, json, js, markdown, text)'
		]);
	});

	it('fails a comment in a bash block, which an interactive zsh runs as arguments', () => {
		expect(
			fileFaults(
				'a.md',
				page('```bash\nnightjar retro   # writes a file\nnightjar retro --create\n```')
			)
		).toEqual(['a.md:4: a comment in a command someone copies; say it in the text instead']);
		expect(fileFaults('a.md', page("```bash\nnightjar doctor '#42'\n```"))).toEqual([]);
	});

	it('fails a usage line in a bash block', () => {
		expect(fileFaults('a.md', page('```bash\nnightjar ui [--port PORT]\n```'))).toEqual([
			'a.md:4: a usage line, not a command; show one that runs, and link the flags'
		]);
	});
});
