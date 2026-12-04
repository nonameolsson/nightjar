import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';

const GUIDE = 'docs/guide';
const pages = readdirSync(GUIDE)
	.filter((f) => f.endsWith('.md'))
	.map((f) => join(GUIDE, f));

const withoutCode = (text: string) => text.replace(/^```[\s\S]*?^```/gm, '');

// GitHub's heading anchor: lowercase, drop punctuation, spaces to hyphens, a repeat gets -1, -2
const slug = (heading: string) =>
	heading
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.toLowerCase()
		.replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
		.replace(/ /g, '-');

const anchors = (text: string): Set<string> => {
	const found = new Set<string>();
	const seen = new Map<string, number>();
	for (const [, heading] of withoutCode(text).matchAll(/^#{1,6} +(.+?) *#* *$/gm)) {
		const base = slug(heading ?? '');
		const n = seen.get(base) ?? 0;
		seen.set(base, n + 1);
		found.add(n === 0 ? base : `${base}-${String(n)}`);
	}
	for (const [, id] of text.matchAll(/<a id="([^"]+)"/g)) found.add(id ?? '');
	return found;
};

const links = (text: string) =>
	[...withoutCode(text).matchAll(/\]\(([^)\s]+)\)/g)]
		.map(([, target]) => target ?? '')
		.filter((t) => !/^[a-z]+:/i.test(t));

describe('anchors', () => {
	it('slugs a heading as GitHub does', () => {
		expect([
			...anchors(
				'# Set up: `nightjar init`\n## Your own settings: `~/.config/nightjar/config.json`\n### Status line plugin (optional)'
			)
		]).toEqual([
			'set-up-nightjar-init',
			'your-own-settings-confignightjarconfigjson',
			'status-line-plugin-optional'
		]);
	});

	it('numbers a repeated heading and reads an explicit id', () => {
		expect([...anchors('## Steps\n## Steps\n<a id="factory-check"></a>')]).toEqual([
			'steps',
			'steps-1',
			'factory-check'
		]);
	});

	it('skips a heading inside a code block', () => {
		expect([...anchors('```markdown\n# Not a heading\n```\n## Real')]).toEqual(['real']);
	});
});

describe('docs/guide', () => {
	it('lists every page in its index', () => {
		const listed = new Set(links(readFileSync(join(GUIDE, 'README.md'), 'utf8')));
		const unlisted = pages
			.map((p) => p.slice(GUIDE.length + 1))
			.filter((f) => f !== 'README.md' && !listed.has(f));
		expect(unlisted).toEqual([]);
	});

	it('links only to files and headings that exist', () => {
		const dead: string[] = [];
		for (const page of pages) {
			for (const target of links(readFileSync(page, 'utf8'))) {
				const [path = '', anchor] = target.split('#');
				const file = path === '' ? page : normalize(join(dirname(page), path));
				if (!existsSync(file)) {
					dead.push(`${page}: ${target}`);
					continue;
				}
				if (anchor && file.endsWith('.md') && !anchors(readFileSync(file, 'utf8')).has(anchor))
					dead.push(`${page}: ${target}`);
			}
		}
		expect(dead).toEqual([]);
	});
});
