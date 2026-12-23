import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { afterEach, describe, expect, it } from 'vitest';
import type { Page } from './build.js';
import { HOME, wholeSite, writeWholeSite } from './home.js';
import { readPages } from './pages.js';

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const DOCS_PAGES: readonly Page[] = [
	{ path: 'index.html', html: 'the docs' },
	{ path: 'run/index.html', html: 'run it' },
	{ path: '404.html', html: 'lost' },
	{ path: 'search.js', html: 'search' }
];

const pageAt = (pages: readonly Page[], path: string) =>
	pages.find((p) => p.path === path)?.html ?? '';

// what redirect.js sends a reader of the page at `path` to, who came with `hash`
function sentTo(pages: readonly Page[], path: string, hash: string): string | null {
	const tag = /<html([^>]*)>/.exec(pageAt(pages, path))?.[1] ?? '';
	let sent: string | null = null;
	new Script(pageAt(pages, 'redirect.js')).runInNewContext({
		document: {
			documentElement: {
				getAttribute: (name: string) => new RegExp(`${name}="([^"]*)"`).exec(tag)?.[1] ?? null
			}
		},
		location: { hash, replace: (to: string) => (sent = to) },
		addEventListener: () => undefined
	});
	return sent;
}

describe('wholeSite', () => {
	it('puts the docs under docs/, and the 404 page at the root', () => {
		expect(wholeSite(DOCS_PAGES, []).map((p) => p.path)).toEqual([
			'docs/index.html',
			'docs/run/index.html',
			'404.html',
			'docs/search.js',
			'run/index.html',
			'redirect.js'
		]);
	});

	it("sends a docs page's old address on to it, with the anchor", () => {
		const pages = wholeSite(DOCS_PAGES, []);
		expect(sentTo(pages, 'run/index.html', '#the-go')).toBe('../docs/run/#the-go');
		expect(sentTo(pages, 'run/index.html', '')).toBe('../docs/run/');
		expect(pageAt(pages, 'run/index.html')).toContain('content="0; url=../docs/run/"');
	});

	it.each(['fonts', 'docs', 'pictures'])('fails a docs page that would cover %s/', (name) => {
		expect(() => wholeSite([{ path: `${name}/index.html`, html: '' }], ['fonts'])).toThrow(
			`the page ${name} would cover ${name}/ at the site's root`
		);
	});
});

describe('writeWholeSite', () => {
	it('writes the showcase page at the root, its folders with it, beside the docs', () => {
		const root = mkdtempSync(join(tmpdir(), 'nightjar-home-'));
		roots.push(root);
		const home = join(root, 'website');
		mkdirSync(join(home, 'fonts'), { recursive: true });
		writeFileSync(join(home, 'index.html'), 'the showcase page');
		writeFileSync(join(home, 'fonts/a.woff2'), 'font');
		const out = join(root, 'site-dist');
		writeWholeSite(out, DOCS_PAGES, home);
		expect(readFileSync(join(out, 'index.html'), 'utf8')).toBe('the showcase page');
		expect(readFileSync(join(out, 'docs/index.html'), 'utf8')).toBe('the docs');
		expect(existsSync(join(out, 'fonts/a.woff2'))).toBe(true);
	});
});

describe('website', () => {
	it("has no anchor the docs' index had at the root, so each old one is sent on", () => {
		const page = readFileSync(join(HOME, 'index.html'), 'utf8');
		const ids = new Set([...page.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
		const old = readPages(readFileSync('docs/pages.json', 'utf8'))[''] ?? [];
		expect(old.length).toBeGreaterThan(0);
		expect(old.filter((a) => ids.has(a))).toEqual([]);
	});
});
