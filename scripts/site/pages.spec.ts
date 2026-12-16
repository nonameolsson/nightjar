import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Redirects } from '../../src/handbook/redirects.js';
import { PAGES, checkPages, readPages, withBuilt } from './pages.js';

const site = (pages: Readonly<Record<string, readonly string[]>>) =>
	new Map(Object.entries(pages).map(([page, anchors]) => [page, new Set(anchors)]));
const check =
	(
		listed: Readonly<Record<string, readonly string[]>>,
		built: Readonly<Record<string, readonly string[]>>,
		redirects: Redirects = {}
	) =>
	() => {
		checkPages(JSON.stringify(listed, null, '\t'), site(built), redirects);
	};

describe('checkPages', () => {
	it('passes when every listed page and anchor is built or redirected, and every one is listed', () => {
		expect(
			check(
				{ '': ['start'], install: ['node', 'old-node'], old: ['a'] },
				{ '': ['start'], install: ['node'] },
				{
					install: { anchors: { 'old-node': 'articles/install.md#node' } },
					old: { to: 'articles/README.md', anchors: { a: 'articles/install.md' } }
				}
			)
		).not.toThrow();
	});

	it('fails a page gone with no redirect, on its line', () => {
		expect(check({ install: [], run: [] }, { install: [] })).toThrow(
			`${PAGES}:3: run was a page of the site and is gone: add it to docs/redirects.json`
		);
	});

	it('fails a heading gone from a page the site still has, with no redirect, naming where to add one', () => {
		expect(check({ install: ['node', 'npm'] }, { install: ['node'] })).toThrow(
			`${PAGES}:2: install#npm was a heading and is gone: add "npm" under "install"'s "anchors" in docs/redirects.json`
		);
		expect(check({ '': ['start'] }, { '': [] })).toThrow(
			'the index#start was a heading and is gone'
		);
	});

	it('fails a heading of a gone page that its redirect does not send on', () => {
		expect(
			check(
				{ install: [], old: ['a', 'b'] },
				{ install: [] },
				{ old: { to: 'articles/install.md', anchors: { a: 'articles/install.md' } } }
			)
		).toThrow('old#b was a heading and is gone');
	});

	it('fails a page or anchor built, or a gone page redirected, that the list lacks, and says to run npm run pages', () => {
		expect(check({ install: ['node'] }, { install: ['node', 'npm'], run: [] })).toThrow(
			`${PAGES}:1: the list lacks install#npm, run: run npm run pages to add them`
		);
		expect(
			check({ install: [] }, { install: [] }, { old: { to: 'articles/install.md', anchors: {} } })
		).toThrow('the list lacks old');
	});
});

describe('readPages', () => {
	it('fails a list out of order, with an entry twice, or out of form', () => {
		expect(() => readPages('{"run": [], "install": []}')).toThrow('in alphabetical order');
		expect(() => readPages('{"run": ["b", "a"]}')).toThrow('each anchor of run once');
		expect(() => readPages('{')).toThrow(`${PAGES}:1: not JSON`);
		expect(() => readPages('["run"]')).toThrow("not each page's folder with its anchors");
	});
});

describe('withBuilt', () => {
	it('adds every page and anchor built, keeps every one listed, and sorts them', () => {
		expect(
			withBuilt({ run: ['gone', 'the-page'] }, site({ install: ['node'], run: ['a-new'] }))
		).toEqual({ install: ['node'], run: ['a-new', 'gone', 'the-page'] });
	});
});

describe(PAGES, () => {
	it('is kept, and holds the gone page and its headings', () => {
		expect(existsSync(PAGES)).toBe(true);
		expect(readPages(readFileSync(PAGES, 'utf8'))['going-further']).toContain('tune-the-review');
	});
});
