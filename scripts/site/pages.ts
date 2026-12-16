// Every page the docs site has published, by its folder: docs/pages.json. A page keeps its address for good, so the build (scripts/site/build.ts) fails when a page the list names is neither built nor sent on by docs/redirects.json, and when it builds a page the list lacks, so the list stays whole. The index has no folder and is never gone, so the list leaves it out.
import { z } from 'zod';
import { ArticleError } from '../../src/handbook/reader.js';
import { lineOf } from '../../src/handbook/redirects.js';

export const PAGES = 'docs/pages.json';

const Pages = z.array(z.string().regex(/^[a-z0-9][a-z0-9-]*$/));

// Fails the build, with the list's file and line, on a page gone with no redirect, a page built that the list lacks, a redirect for a page the list never had, and a list out of form.
export function checkPages(
	text: string,
	built: ReadonlySet<string>,
	redirected: ReadonlySet<string>
): void {
	const fail = (line: number, why: string) => new ArticleError(PAGES, line, why);
	let json: unknown;
	try {
		json = JSON.parse(text);
	} catch (error) {
		throw fail(1, `not JSON: ${String(error)}`);
	}
	const parsed = Pages.safeParse(json);
	if (!parsed.success) throw fail(1, 'not a list of page folders, such as ["install", "run"]');
	const listed = parsed.data;
	const sorted = [...new Set(listed)].sort();
	if (listed.join('\n') !== sorted.join('\n'))
		throw fail(1, 'list each page once, in alphabetical order');
	for (const page of listed)
		if (!built.has(page) && !redirected.has(page))
			throw fail(
				lineOf(text, page),
				`${page} was a page of the site and is gone: add it to docs/redirects.json, with where its facts went, so its address still lands`
			);
	const missing = [...built, ...redirected].filter((p) => !listed.includes(p)).sort();
	const [first] = missing;
	if (first !== undefined)
		throw fail(
			1,
			`${missing.join(', ')} ${missing.length === 1 ? 'is a page' : 'are pages'} the list lacks: add ${missing.length === 1 ? 'it' : 'them'}, so ${missing.length === 1 ? 'its address is' : 'their addresses are'} kept`
		);
}
