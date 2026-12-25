// The factory, a page of `nightjar ui` beside today's (docs/adr/0071): every Feature as one window on the wall, what waits on the person in butter, and under it the Features of the group the address names. It draws the wall src/ui-wall.ts worked out; src/ui.ts places it and gives it its reads. It wears Dusk 2 whichever look today's page has.
import { browserScript, joinScripts, MORPH_SCRIPT, serverValues } from './browser-script.js';
import { HANDBOOK_PATH } from './handbook/handbook.js';
import { escape, html, joinHtml, scriptElement, styleElement, type Html } from './html.js';
import { PAGE_STYLESHEET } from './stylesheet.js';
import { CHANGELOG_PATH } from './ui-changelog.js';
import { featureHref } from './ui-links.js';
import { pullsRead, trackerRead } from './ui-reads.js';
import type { PullsView } from './ui-pulls.js';
import { SETTINGS_PATH } from './ui-settings.js';
import type { TrackerLists } from './ui-tracker.js';
import type { Wall, WallGroup, WallGroupKey, WallWindow } from './ui-wall.js';
import { WORKFLOWS_PATH } from './ui-workflows.js';
import { ago, idText, type RunState } from './view-text.js';

export const FACTORY_PATH = '/factory';
// the page's own event stream, which carries what stands in its <main>
export const FACTORY_EVENTS = '/factory/events';

export interface FactoryShown {
	readonly wall: Wall;
	// the group whose Features are listed under the wall; null for none
	readonly open: WallGroupKey | null;
	readonly run: RunState;
	// how many Slots are building
	readonly building: number;
	// left out, the page reads no Tracker
	readonly tracker?: TrackerLists | undefined;
	readonly code?: PullsView | undefined;
	readonly now: Date;
}

// The pages the factory does not replace yet, in the order its top bar links them; today's page stands before them, in sight at every width
const PAGES = joinHtml(
	(
		[
			['/#measures', 'Measures'],
			['/#survey', 'Survey'],
			[WORKFLOWS_PATH, 'Workflows'],
			[SETTINGS_PATH, 'Settings'],
			[CHANGELOG_PATH, 'Changelog'],
			['/#fleet', 'Fleet'],
			[HANDBOOK_PATH, 'Handbook']
		] as const
	).map(([href, word]) => html`<li><a href="${href}">${word}</a></li>`)
);

const features = (n: number) => `${String(n)} ${n === 1 ? 'Feature' : 'Features'}`;

function headline(moves: number | undefined): string {
	if (moves === undefined) return 'What needs you is not known yet';
	if (moves === 0) return 'Nothing needs you';
	return `${features(moves)} ${moves === 1 ? 'needs' : 'need'} you`;
}

function runWords(run: RunState, building: number): string {
	switch (run) {
		case 'watching':
			return `Nightjar is building ${features(building)}.`;
		case 'paused':
			return building === 0
				? 'Nightjar is paused, so no new build starts.'
				: `Nightjar is paused, with ${features(building)} still building.`;
		case 'idle':
			return 'Nightjar is on, and nothing is building.';
		case 'stopped':
			return 'Nightjar stopped, so nothing is built until you start it again.';
		case 'off':
			return 'Nightjar is off, so nothing is built until you start it.';
	}
}

const titleOf = (w: WallWindow) => w.title ?? 'Untitled Feature';
// the number under a window: another repo's Feature (`o/other#12`) keeps its number there, and its whole id in the window's words
const numberOf = (id: string) => /\d+$/.exec(id)?.[0] ?? id;

// One Feature's window. What is drawn (its pane, the shape that says its state, its number) is hidden from a screen reader, which hears the words; the wall's foot shows the same words for the window the pointer or the keyboard is on.
function windowHtml(w: WallWindow, key: WallGroupKey): Html {
	const fill =
		w.built === undefined || w.built.total === 0
			? html``
			: html`<i class="fy-fill" style="block-size:${Math.round((w.built.built / w.built.total) * 100)}%"></i>`;
	const figure =
		w.built === undefined
			? html``
			: html`<span class="fy-built" aria-hidden="true">${w.built.built}/${w.built.total}</span>`;
	const number = w.id === '' ? '' : ` ${idText(w.id)}`;
	const body = html`<span class="fy-pane" aria-hidden="true">${fill}<i class="fy-mark"></i></span><span class="fy-no" aria-hidden="true">${escape(w.id === '' ? '?' : numberOf(w.id))}</span>${figure}<span class="fy-cap">${escape(`${titleOf(w)}${number}. ${w.state}`)}</span>`;
	return w.id === ''
		? html`<li><span class="fy-win" data-window="${key}">${body}</span></li>`
		: html`<li><a class="fy-win" data-window="${key}" id="win-${escape(w.id)}" href="${featureHref(w.id)}">${body}</a></li>`;
}

// Why a group has no count, in words
function missingWords(group: WallGroup, off: boolean): string {
	if (group.missing === 'cannot')
		return `not available from this ${group.key === 'merged' ? 'Code host' : 'Tracker'}`;
	return off ? 'not known while Nightjar is off' : 'not read yet';
}

const groupHref = (key: WallGroupKey) => html`${FACTORY_PATH}?group=${key}#list`;

function groupHtml(group: WallGroup, open: WallGroupKey | null, off: boolean): Html {
	const { key, count } = group;
	const more = (count ?? 0) - group.shown;
	const windows = group.windows.slice(0, group.shown).map((w) => windowHtml(w, key));
	return html`<div class="fy-group" role="group" aria-labelledby="group-${key}" data-group="${key}"><h2 id="group-${key}"><a id="name-${key}" href="${groupHref(key)}"${key === open ? ' aria-current="true"' : ''}>${escape(group.name)}${count === null ? html`` : html` <b>${count}</b>`}</a></h2>${count === null ? html`<p class="fy-note">${escape(missingWords(group, off))}</p>` : html``}${windows.length === 0 ? html`` : html`<ul class="fy-windows">${joinHtml(windows)}</ul>`}${more > 0 ? html`<a class="fy-more" id="more-${key}" href="${groupHref(key)}">and ${more} more<span class="sr"> in ${escape(group.name)}</span></a>` : html``}</div>`;
}

// The Features of one group by title, under the wall
function listHtml(group: WallGroup, off: boolean): Html {
	const { key, count, windows } = group;
	const rows = windows.map((w) => {
		const title = escape(titleOf(w));
		const name =
			w.id === ''
				? title
				: html`<a id="row-${escape(w.id)}" href="${featureHref(w.id)}">${title}</a> <span class="fy-id">${escape(idText(w.id))}</span>`;
		return html`<li>${name} <span class="fy-state">${escape(w.state)}</span>${w.why === undefined ? html`` : html`<p class="fy-why">${escape(w.why)}</p>`}</li>`;
	});
	const leftOut = (count ?? 0) - windows.length;
	let body = html`<ul class="fy-rows">${joinHtml(rows)}</ul>`;
	if (count === null) body = html`<p>${escape(missingWords(group, off))}</p>`;
	else if (count === 0) body = html`<p>No Feature is here now.</p>`;
	return html`<section class="fy-list" id="list" tabindex="-1" aria-labelledby="list-name" data-group="${key}"><div class="fy-list-head"><h2 id="list-name">${escape(group.name)}${count === null ? html`` : html`: ${escape(features(count))}`}</h2><a id="list-close" href="${FACTORY_PATH}">Close the list</a></div>${body}${leftOut > 0 ? html`<p>and ${leftOut} more on the Tracker</p>` : html``}</section>`;
}

// What stands in the page's <main>, which each event of its stream brings again
export function factoryMain(shown: FactoryShown): Html {
	const { wall, open, run, building, tracker, now } = shown;
	const off = tracker === undefined && (run === 'off' || run === 'stopped');
	const last = tracker?.last ?? null;
	const age =
		tracker === undefined || tracker.fault === null || last === null
			? html``
			: html`<p class="fy-age">The wall shows the Tracker’s last answer, from <time datetime="${escape(last.at)}" data-ago>${escape(ago(now.getTime() - Date.parse(last.at)))}</time>.</p>`;
	const listed = wall.groups.find((g) => g.key === open);
	const body = wall.none
		? html`<p class="fy-none">No Feature yet. Assign one to yourself on the Tracker, and it gets a window here.</p>`
		: html`<div class="fy-groups">${joinHtml(wall.groups.map((g) => groupHtml(g, open, off)))}</div><p class="fy-hint" aria-hidden="true">Point at a window to read its title.</p>`;
	return html`<div class="fy-head"><div><h1>${escape(headline(wall.moves))}</h1><p class="fy-run">${escape(runWords(run, building))}</p>${age}<div class="fy-reads">${trackerRead(tracker)}${pullsRead(shown.code)}</div></div><i class="fy-bird"${run === 'watching' ? ' data-awake' : ''} aria-hidden="true"></i></div><section class="fy-wall" aria-label="The wall">${body}</section>${listed === undefined ? html`` : listHtml(listed, off)}`;
}

const FACTORY_SCRIPT = joinScripts(
	serverValues({ ago }),
	browserScript('morph'),
	browserScript('factory')
);

// The whole page. `head` is what every page of nightjar ui has in its head, the theme's script among it, which leaves the look of a page that holds its own (`data-holds-look`).
export function factoryPage(repo: string, head: Html, shown: FactoryShown): string {
	const events = html`${FACTORY_EVENTS}${shown.open === null ? '' : html`?group=${shown.open}`}`;
	return html`<!doctype html>
<html lang="en" data-look="dusk2" data-holds-look>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${head}
<title>nightjar: the factory</title>
${styleElement(PAGE_STYLESHEET)}
</head>
<body class="factory">
<a class="skip" href="#factory">Skip to content</a>
<header class="fy-bar"><p class="fy-name">nightjar</p><span class="fy-repo">${escape(repo)}</span><a class="fy-back" href="/">Today’s page</a><button type="button" class="fy-menu" popovertarget="fy-pages">Menu</button><nav class="fy-pages" id="fy-pages" aria-label="Pages" popover><ul>${PAGES}</ul></nav></header>
<main id="factory" tabindex="-1" data-events="${events}">${factoryMain(shown)}</main>
${scriptElement(MORPH_SCRIPT)}
${scriptElement(FACTORY_SCRIPT)}
</body>
</html>
`;
}
