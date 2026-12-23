// The docs site's redirects, as docs/redirects.json lists them (read by src/handbook/redirects.ts). The build (scripts/site/build.ts) checks every target as it checks an Article's links, and writes each gone page as a small page of its own: site-dist/redirect.js reads the address's anchor and sends the reader on before the page draws, and with JavaScript off a refresh sends them to the page's own target.
import { escape, html, type Html } from '../../src/html.js';

export const REDIRECT_SCRIPT = 'redirect.js';
// the docs' one stylesheet (style.css beside this file), in the docs' folder
export const STYLE = 'style.css';

// A gone page's page: its targets already resolved to addresses relative to it.
export const redirectPage = (to: string, anchors: Readonly<Record<string, string>>): string =>
	sendOn(
		to,
		html`data-anchors="${escape(JSON.stringify(anchors))}"`,
		html`Its topics now have pages of their own.`,
		'../'
	);

// The page at a docs page's old address (scripts/site/home.ts): the page itself moved to `to`, so the reader keeps their anchor.
export const movedPage = (to: string): string =>
	sendOn(to, html`data-keep-anchor="yes"`, html`The docs have a new address.`, '../docs/');

// `docs` is the address of the docs' folder, whose stylesheet the page takes
function sendOn(to: string, where: Html, why: Html, docs: '../' | '../docs/'): string {
	return html`<!doctype html>
<html lang="en" data-to="${escape(to)}" ${where}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Moved · Nightjar</title>
<script src="../${REDIRECT_SCRIPT}"></script>
<noscript><meta http-equiv="refresh" content="0; url=${escape(to)}"></noscript>
<link rel="stylesheet" href="${docs}${STYLE}">
</head>
<body data-sky="night">
<main class="lost sky"><div class="in">
<h1>This page has moved</h1>
<p class="lead">${why} <a href="${escape(to)}">Go to where it went</a>.</p>
</div></main>
</body>
</html>
` satisfies Html;
}

// site-dist/redirect.js: sends the reader to where the address's anchor went. On a gone page it sends any other anchor to the page's own target, and on a page that moved whole it keeps the anchor; on a page the site still has, it leaves any other anchor be, and listens for one followed later. It runs in the head, before the page draws.
export const redirectScript = (): string => `(function () {
	var root = document.documentElement;
	var anchors = JSON.parse(root.getAttribute('data-anchors') || '{}');
	var to = root.getAttribute('data-to');
	var keep = root.getAttribute('data-keep-anchor') === 'yes';
	function go() {
		var anchor = decodeURIComponent(location.hash.slice(1));
		if (Object.prototype.hasOwnProperty.call(anchors, anchor)) location.replace(anchors[anchor]);
		else if (to !== null) location.replace(to + (keep ? location.hash : ''));
	}
	go();
	if (to === null) addEventListener('hashchange', go);
})();
`;
