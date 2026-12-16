import { describe, expect, it } from 'vitest';
import { lineOf, readRedirects, redirectPage } from './redirects.js';

describe('readRedirects', () => {
	it('reads each gone page with its target, and no anchors where it lists none', () => {
		expect(readRedirects('{ "old": { "to": "articles/run.md" } }')).toEqual({
			old: { to: 'articles/run.md', anchors: {} }
		});
	});

	it('fails text that is not JSON on the first line', () => {
		expect(() => readRedirects('{')).toThrow(/^docs\/redirects\.json:1: not JSON/);
	});

	it('fails an entry with no target, or a folder no page could have, on its line', () => {
		expect(() => readRedirects('{\n\t"old": { "anchors": {} }\n}')).toThrow(
			/^docs\/redirects\.json:2: old\.to: /
		);
		expect(() => readRedirects('{\n\t"Old Page": { "to": "articles/run.md" }\n}')).toThrow(
			/^docs\/redirects\.json:2: Old Page: /
		);
	});
});

describe('lineOf', () => {
	it('finds the line a key is on, and the first line for one it does not hold', () => {
		expect(lineOf('{\n\t"old": {}\n}', 'old')).toBe(2);
		expect(lineOf('{}', 'old')).toBe(1);
	});
});

describe('redirectPage', () => {
	it('escapes the targets it holds, so a target cannot open a tag', () => {
		const page = redirectPage('../run/"><b>', { a: '../x/"<' });
		expect(page).not.toContain('<b>');
		expect(page).toContain('data-to="../run/&#34;&#62;&#60;b&#62;"');
	});
});
