// The redirects of the Articles: an address whose page is gone keeps working, and lands where that page's facts went. docs/redirects.json lists each gone page by its name (its folder on the docs site, its slug in the Handbook), with the page its address goes to and, for each of its old heading anchors, where that heading's facts went. Each entry stays for good, so a link from outside never breaks. A page the site still has may list moved anchors alone. The docs site (scripts/site/redirects.ts) and the Handbook (`readHandbook`, src/ui-handbook.ts) both read it here; the package ships it beside the Articles.
import { z } from 'zod';
import { ArticleError } from './reader.js';

export const REDIRECTS = 'docs/redirects.json';
// A page's moved addresses. A gone page has `to`, where its address goes. Any page has `anchors`, mapping each of its old heading anchors to where that heading went; a page the site still has gives only those. Both are links relative to docs/redirects.json, as an Article writes its links relative to itself.
const Redirect = z.strictObject({
	to: z.string().min(1).optional(),
	anchors: z.record(z.string().min(1), z.string().min(1)).default({})
});
// each by its page's name; '' is the index, which only moves anchors
const Redirects = z.record(z.string().regex(/^(?:[a-z0-9][a-z0-9-]*)?$/), Redirect);
export type Redirects = z.infer<typeof Redirects>;

// The redirects in the file's text, failing with its line on JSON that does not parse or an entry out of form.
export function readRedirects(text: string): Redirects {
	let json: unknown;
	try {
		json = JSON.parse(text);
	} catch (error) {
		throw new ArticleError(REDIRECTS, 1, `not JSON: ${String(error)}`);
	}
	const parsed = Redirects.safeParse(json);
	if (parsed.success) return parsed.data;
	const [issue] = parsed.error.issues;
	const [folder] = issue?.path ?? [];
	throw new ArticleError(
		REDIRECTS,
		typeof folder === 'string' ? lineOf(text, folder) : 1,
		`${issue?.path.join('.') ?? ''}: ${issue?.message ?? 'out of form'}; give each gone page's folder a "to" and, if it had headings, "anchors"; a page the site still has, only "anchors"`
	);
}

// The line of the file a key first appears on, for a fault's place; the first line where none does.
export function lineOf(text: string, key: string): number {
	const at = text.split('\n').findIndex((l) => l.includes(JSON.stringify(key)));
	return at < 0 ? 1 : at + 1;
}
