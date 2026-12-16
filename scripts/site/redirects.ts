// The docs site's redirects: an address whose page is gone keeps working, and lands where that page's facts went. docs/redirects.json lists each gone page by its folder, with the page its address goes to and, for each of its old heading anchors, where that heading's facts went. Each entry stays for good, so a link from outside never breaks. The build (scripts/site/build.ts) checks every target as it checks an Article's links, and writes each gone page as a small page of its own: site-dist/redirect.js reads the address's anchor and sends the reader on before the page draws, and with JavaScript off a refresh sends them to the page's own target.
import { z } from 'zod';
import { escape, html, styleElement, type Html } from '../../src/html.js';
import { ArticleError } from '../../src/handbook/reader.js';
import { SITE_STYLE } from './style.js';

export const REDIRECTS = 'docs/redirects.json';
export const REDIRECT_SCRIPT = 'redirect.js';

// A gone page: `to` is where its address goes, and `anchors` maps each of its old heading anchors to where that heading went. Both are links relative to docs/redirects.json, as an Article writes its links relative to itself.
const Redirect = z.strictObject({
	to: z.string().min(1),
	anchors: z.record(z.string().min(1), z.string().min(1)).default({})
});
const Redirects = z.record(z.string().regex(/^[a-z0-9][a-z0-9-]*$/), Redirect);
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
		`${issue?.path.join('.') ?? ''}: ${issue?.message ?? 'out of form'}; give each gone page's folder a "to" and, if it had headings, "anchors"`
	);
}

// The line of the file a key first appears on, for a fault's place; the first line where none does.
export function lineOf(text: string, key: string): number {
	const at = text.split('\n').findIndex((l) => l.includes(JSON.stringify(key)));
	return at < 0 ? 1 : at + 1;
}

// A gone page's page: its targets already resolved to addresses relative to it.
export function redirectPage(to: string, anchors: Readonly<Record<string, string>>): string {
	const data = escape(JSON.stringify(anchors));
	return html`<!doctype html>
<html lang="en" data-to="${escape(to)}" data-anchors="${data}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Moved · Nightjar</title>
<script src="../${REDIRECT_SCRIPT}"></script>
<noscript><meta http-equiv="refresh" content="0; url=${escape(to)}"></noscript>
${styleElement(SITE_STYLE)}
</head>
<body>
<main class="lost">
<h1>This page has moved</h1>
<p>Its topics now have pages of their own. <a href="${escape(to)}">Go to where it went</a>.</p>
</main>
</body>
</html>
` satisfies Html;
}

// site-dist/redirect.js: sends the reader to where the address's anchor went, or to the page's own target for an anchor it does not list. It runs in the head, before the page draws.
export const redirectScript = (): string => `(function () {
	var root = document.documentElement;
	var anchors = JSON.parse(root.getAttribute('data-anchors') || '{}');
	var anchor = decodeURIComponent(location.hash.slice(1));
	var to = Object.prototype.hasOwnProperty.call(anchors, anchor) ? anchors[anchor] : root.getAttribute('data-to');
	location.replace(to);
})();
`;
