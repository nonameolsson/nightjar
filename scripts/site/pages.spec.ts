import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PAGES, checkPages } from './pages.js';

const list = (pages: readonly string[]) => JSON.stringify(pages, null, '\t');
const check =
	(pages: readonly string[], built: readonly string[], redirected: readonly string[] = []) =>
	() => {
		checkPages(list(pages), new Set(built), new Set(redirected));
	};

describe('checkPages', () => {
	it('passes when every listed page is built or redirected, and every page is listed', () => {
		expect(check(['install', 'old', 'run'], ['install', 'run'], ['old'])).not.toThrow();
	});

	it('fails a page gone with no redirect, on its line', () => {
		expect(check(['install', 'run'], ['install'])).toThrow(
			`${PAGES}:3: run was a page of the site and is gone: add it to docs/redirects.json`
		);
	});

	it('fails a page built, or a redirect, the list lacks, naming each', () => {
		expect(check(['install'], ['install', 'run', 'ui'])).toThrow(
			`${PAGES}:1: run, ui are pages the list lacks: add them`
		);
		expect(check(['install'], ['install'], ['old'])).toThrow(
			`${PAGES}:1: old is a page the list lacks: add it`
		);
	});

	it('fails a list out of order, with a page twice, or out of form', () => {
		expect(check(['run', 'install'], ['install', 'run'])).toThrow('in alphabetical order');
		expect(check(['run', 'run'], ['run'])).toThrow('list each page once');
		expect(() => {
			checkPages('{', new Set(), new Set());
		}).toThrow(`${PAGES}:1: not JSON`);
		expect(() => {
			checkPages('{"run": true}', new Set(), new Set());
		}).toThrow('not a list of page folders');
	});
});

describe(PAGES, () => {
	it('is kept, and holds the pages that are gone', () => {
		expect(existsSync(PAGES)).toBe(true);
		expect(readFileSync(PAGES, 'utf8')).toContain('"going-further"');
	});
});
