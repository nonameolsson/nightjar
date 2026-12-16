// The docs site's redirects, as docs/redirects.json lists them (read by src/handbook/redirects.ts). The build (scripts/site/build.ts) checks every target as it checks an Article's links, and writes each gone page as a small page of its own: site-dist/redirect.js reads the address's anchor and sends the reader on before the page draws, and with JavaScript off a refresh sends them to the page's own target.
import { escape, html, styleElement, type Html } from '../../src/html.js';
import { SITE_STYLE } from './style.js';

export const REDIRECT_SCRIPT = 'redirect.js';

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

// site-dist/redirect.js: sends the reader to where the address's anchor went. On a gone page it sends any other anchor to the page's own target; on a page the site still has, it leaves any other anchor be, and listens for one followed later. It runs in the head, before the page draws.
export const redirectScript = (): string => `(function () {
	var root = document.documentElement;
	var anchors = JSON.parse(root.getAttribute('data-anchors') || '{}');
	var to = root.getAttribute('data-to');
	function go() {
		var anchor = decodeURIComponent(location.hash.slice(1));
		if (Object.prototype.hasOwnProperty.call(anchors, anchor)) location.replace(anchors[anchor]);
		else if (to !== null) location.replace(to);
	}
	go();
	if (to === null) addEventListener('hashchange', go);
})();
`;
