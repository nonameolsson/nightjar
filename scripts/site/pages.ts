// Every page the docs site has published, by its folder ('' for the index), with every heading anchor it has held: docs/pages.json. An address keeps working for good, so the build (scripts/site/build.ts) fails when a page the list names is neither built nor sent on by docs/redirects.json, and when an anchor the list names is gone from its page with no entry under that page's `anchors` there. It also fails a page or anchor the build makes that the list lacks: `npm run pages` adds those, and never takes one away. The Changelog's entries move with each release, so its page holds no anchors here.
import { readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { ArticleError } from '../../src/handbook/reader.js';
import { lineOf, type Redirects } from '../../src/handbook/redirects.js';

export const PAGES = 'docs/pages.json';

const Pages = z.record(z.string().regex(/^(?:[a-z0-9][a-z0-9-]*)?$/), z.array(z.string().min(1)));
export type Pages = z.infer<typeof Pages>;

const fail = (line: number, why: string) => new ArticleError(PAGES, line, why);

// The list in the file's text, failing on JSON that does not parse, a list out of form, and pages or anchors out of alphabetical order or listed twice.
export function readPages(text: string): Pages {
	let json: unknown;
	try {
		json = JSON.parse(text);
	} catch (error) {
		throw fail(1, `not JSON: ${String(error)}`);
	}
	const parsed = Pages.safeParse(json);
	if (!parsed.success)
		throw fail(1, 'not each page\'s folder with its anchors, such as { "install": ["node"] }');
	const inOrder = (list: readonly string[]) =>
		list.join('\n') === [...new Set(list)].sort().join('\n');
	if (!inOrder(Object.keys(parsed.data)))
		throw fail(1, 'list each page once, in alphabetical order: npm run pages writes it so');
	for (const [page, anchors] of Object.entries(parsed.data))
		if (!inOrder(anchors))
			throw fail(
				lineOf(text, page),
				`list each anchor of ${named(page)} once, in alphabetical order: npm run pages writes it so`
			);
	return parsed.data;
}

const named = (page: string, anchor = '') =>
	`${page === '' ? 'the index' : page}${anchor === '' ? '' : `#${anchor}`}`;

// Fails the build, with the list's file and line, on a page or anchor gone with no redirect, and on a page or anchor the build makes, or a page redirects.json sends on, that the list lacks.
export function checkPages(
	text: string,
	built: ReadonlyMap<string, ReadonlySet<string>>,
	redirects: Redirects
): void {
	const listed = readPages(text);
	for (const [page, anchors] of Object.entries(listed)) {
		const here = built.get(page);
		const moved = redirects[page];
		if (here === undefined && moved?.to === undefined)
			throw fail(
				lineOf(text, page),
				`${named(page)} was a page of the site and is gone: add it to docs/redirects.json, with where its facts went, so its address still lands`
			);
		for (const anchor of anchors)
			if (here?.has(anchor) !== true && moved?.anchors[anchor] === undefined)
				throw fail(
					lineOf(text, page),
					`${named(page, anchor)} was a heading and is gone: add "${anchor}" under "${page}"'s "anchors" in docs/redirects.json, with where its facts went, so links to it still land`
				);
	}
	const missing = [
		...[...built].flatMap(([page, anchors]) => {
			const known = listed[page];
			return known === undefined
				? [named(page)]
				: [...anchors].filter((a) => !known.includes(a)).map((a) => named(page, a));
		}),
		...Object.entries(redirects).flatMap(([page, r]) =>
			r.to !== undefined && listed[page] === undefined ? [named(page)] : []
		)
	];
	if (missing.length > 0)
		throw fail(
			1,
			`the list lacks ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ` and ${String(missing.length - 5)} more` : ''}: run npm run pages to add them, so their addresses are kept`
		);
}

// The list with every page and anchor the build makes added, and none taken away, in alphabetical order.
export function withBuilt(listed: Pages, built: ReadonlyMap<string, ReadonlySet<string>>): Pages {
	const pages = new Map<string, Set<string>>(
		Object.entries(listed).map(([page, anchors]) => [page, new Set(anchors)])
	);
	for (const [page, anchors] of built) {
		const kept = pages.get(page) ?? new Set<string>();
		for (const a of anchors) kept.add(a);
		pages.set(page, kept);
	}
	return Object.fromEntries(
		[...pages.keys()].sort().map((page) => [page, [...(pages.get(page) ?? [])].sort()])
	);
}

// `npm run pages`: adds the pages and anchors the site builds now to docs/pages.json, keeping every one it held.
export function writePages(file: string, built: ReadonlyMap<string, ReadonlySet<string>>): void {
	let listed: Pages = {};
	try {
		listed = readPages(readFileSync(file, 'utf8'));
	} catch (error) {
		if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
	}
	writeFileSync(file, `${JSON.stringify(withBuilt(listed, built), null, '\t')}\n`);
}
