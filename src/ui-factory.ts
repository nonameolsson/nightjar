// The factory, a page of `nightjar ui` beside today's (docs/adr/0072): every Feature as one window on the wall (a phone has the quiet groups as counts), what waits on the person in butter, and under it the list of one group beside the open Feature. It draws the wall, the list and the place src/ui-wall.ts worked out, and the open Feature from the drawer's parts, which src/ui.ts hands it with its reads. It wears Dusk 2 whichever look today's page has.
import { browserScript, joinScripts, MORPH_SCRIPT, serverValues } from './browser-script.js';
import { HANDBOOK_PATH, handbookHref } from './handbook/handbook.js';
import { escape, html, joinHtml, scriptElement, type Html } from './html.js';
import { PAGE_STYLE_LINK } from './stylesheet.js';
import { CHANGELOG_PATH } from './ui-changelog.js';
import { FEATURE_PATH } from './ui-feature.js';
import { FLEET_POST_SCRIPT } from './ui-fleet.js';
import { tabIcon, tabTitle } from './ui-glance.js';
import { withFrom } from './ui-handbook.js';
import { EXTERNAL, featureHref, safeUrl, UNTITLED, namedId, type Links } from './ui-links.js';
import { repoOfItem } from './repo-line.js';
import { clock, codeFirstFault, pullsRead, trackerFirstFault, trackerRead } from './ui-reads.js';
import type { PullsView } from './ui-pulls.js';
import { SETTINGS_PATH } from './ui-settings.js';
import type { TrackerLists } from './ui-tracker.js';
import {
	askQuery,
	findIn,
	leftOutOf,
	listOf,
	meanwhile,
	opensAfter,
	placeOf,
	unsearched,
	type FactoryAsk,
	type FactoryPlace,
	type ListPart,
	type Wall,
	type WallGroup,
	type WallGroupKey,
	type WallWindow
} from './ui-wall.js';
import { WORKFLOWS_PATH } from './ui-workflows.js';
import { ago, elapsed, two, type RunState } from './view-text.js';

export const FACTORY_PATH = '/factory';
// the page's own event stream, which carries what stands in its <main>
export const FACTORY_EVENTS = '/factory/events';

// the Handbook's words on this page, its way back leading here
const HOW_HREF = withFrom(handbookHref('try-the-factory'), FACTORY_PATH);

// What the open Feature shows, drawn from the drawer's own parts (`openedFeature` in src/ui.ts)
export interface OpenFeature {
	// what is asked of the person, in the words of its first open step; null where nothing is
	readonly asked: Html | null;
	// the box that says whose move it is, with its steps and their buttons
	readonly move: Html;
	// what stands under the box: the Open issues, where the Feature is, and its build
	readonly under: Html;
	// Take it back, which the box holds too; empty where it is not offered
	readonly takeBack: Html;
	// Stop and Take over, where the Fleet offers them; empty where it offers neither
	readonly acts: Html;
	readonly pull: string | undefined;
	// the page reads its spec and Tickets from the Tracker
	readonly reads: boolean;
}

export interface FactoryShown {
	readonly wall: Wall;
	// what the address asks to list, open and find
	readonly ask: FactoryAsk;
	// a Feature's own parts; undefined for one the page holds no card of
	readonly opened: (id: string) => OpenFeature | undefined;
	readonly links: Links;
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
			[HANDBOOK_PATH, 'Docs']
		] as const
	).map(([href, word]) => html`<li><a href="${href}">${word}</a></li>`)
);

const features = (n: number) => `${String(n)} ${n === 1 ? 'Feature' : 'Features'}`;

// That nothing is left, as far as the page knows: where Your move may lack an item (`gap`), it does not claim more than that
const nothingNeeds = ({ gap }: Wall) =>
	gap === null ? 'Nothing needs you' : 'Nothing is known to need you';

function headline(wall: Wall): string {
	const { moves } = wall;
	if (moves === undefined) return 'What needs you is not known yet';
	if (moves === 0) return nothingNeeds(wall);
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

const titleHtml = (w: WallWindow): Html =>
	w.title === null ? html`<span class="untitled">${UNTITLED}</span>` : escape(w.title);
// a Feature in plain words: its title and number, or its number and that its title is not read
function namedOf({ id, title }: WallWindow, links: Links): string {
	if (id === '') return title ?? UNTITLED;
	return title === null ? `${namedId(id, links)} (${UNTITLED})` : `${title} ${namedId(id, links)}`;
}
// the number under a window: another repo's Feature (`o/other#12`) keeps its number there, and its whole id in the window's words
const numberOf = (id: string) => /\d+$/.exec(id)?.[0] ?? id;

const placeHref = (ask: Partial<FactoryAsk>): Html => escape(`${FACTORY_PATH}${askQuery(ask)}`);

const current = (on: boolean) => (on ? html` aria-current="true"` : html``);

// One Feature's window, a link that opens it under the wall. What is drawn (its pane, the shape that says its state, its number) is hidden from a screen reader, which hears the words (`.fy-cap`); they show under the window while the pointer or the keyboard is on it.
function windowHtml(w: WallWindow, key: WallGroupKey, open: string | null, links: Links): Html {
	const fill =
		w.built === undefined || w.built.total === 0
			? html``
			: html`<i class="fy-fill" style="block-size:${Math.round((w.built.built / w.built.total) * 100)}%"></i>`;
	const figure =
		w.built === undefined
			? html``
			: html`<span class="fy-built" aria-hidden="true">${w.built.built}/${w.built.total}</span>`;
	// another repo's short name, as `#12` of two repos reads the same number
	const short =
		w.repo === undefined
			? html``
			: html`<span class="fy-short" aria-hidden="true">${escape(w.repo.slice(w.repo.lastIndexOf('/') + 1))}</span>`;
	const body = html`<span class="fy-pane" aria-hidden="true">${fill}<i class="fy-mark"></i></span><span class="fy-no" aria-hidden="true">${escape(w.id === '' ? '?' : numberOf(w.id))}</span>${short}${figure}<span class="fy-cap">${escape(`${namedOf(w, links)}. ${w.state}${w.repo === undefined ? '' : `, in ${w.repo}`}`)}</span>`;
	return w.id === ''
		? html`<li><span class="fy-win" data-window="${key}">${body}</span></li>`
		: html`<li><a class="fy-win" data-window="${key}" id="win-${escape(w.id)}" data-go href="${placeHref({ group: key, feature: w.id })}"${current(w.id === open)}>${body}</a></li>`;
}

// The host whose list fills a group: the Code host says what merged, the Tracker the rest
const hostOf = (key: WallGroupKey) => (key === 'merged' ? 'Code host' : 'Tracker');
// Why the first read of a group's host failed, so the page has no answer of it to show; null where none has failed, or one has gone well
const firstFault = (key: WallGroupKey, { tracker, code }: FactoryShown): string | null =>
	key === 'merged' ? codeFirstFault(code) : trackerFirstFault(tracker);

// Why a group has no count, in words
function missingWords(group: WallGroup, shown: FactoryShown): string {
	if (group.lacks === 'cannot') return `not available from this ${hostOf(group.key)}`;
	if (firstFault(group.key, shown) !== null) return 'could not be read';
	const { tracker, run } = shown;
	return tracker === undefined && (run === 'off' || run === 'stopped')
		? 'not known while Nightjar is off'
		: 'not read yet';
}

// One group of the wall. Its name and its "and N more" list it, and leave the open Feature open; the group that is listed and the window that is open are marked, a window among those not shown on the "and N more". A phone has a quiet group (`data-quiet`) as its name and its count alone (factory.css).
function groupHtml(group: WallGroup, place: FactoryPlace, shown: FactoryShown): Html {
	const { key, count } = group;
	const open = place.feature;
	const more = (count ?? 0) - group.shown;
	const windows = group.windows
		.slice(0, group.shown)
		.map((w) => windowHtml(w, key, open, shown.links));
	const holds = group.windows.slice(group.shown).some((w) => w.id !== '' && w.id === open);
	const href = placeHref({ group: key, feature: open });
	// a search looks in every group, so none is the one listed
	const listed = place.find === null && place.group.key === key;
	return html`<div class="fy-group" role="group" aria-labelledby="group-${key}" data-group="${key}"${group.quiet ? html` data-quiet` : ''}><h2 id="group-${key}"><a id="name-${key}" data-go href="${href}"${current(listed)}>${escape(group.name)}${count === null ? html`` : html` <b>${count}</b>`}</a></h2>${count === null ? html`<p class="fy-note">${escape(missingWords(group, shown))}</p>` : html``}${windows.length === 0 ? html`` : html`<ul class="fy-windows">${joinHtml(windows)}</ul>`}${more > 0 ? html`<a class="fy-more" id="more-${key}" data-go href="${href}"${holds ? html` data-holds` : html``}>and ${more} more<span class="sr"> in ${escape(group.name)}${holds ? ', the open Feature among them' : ''}</span></a>` : html``}</div>`;
}

const idSpan = (id: string, links: Links): Html =>
	id === '' ? html`` : html`<span class="fy-id">${escape(namedId(id, links))}</span>`;
// the repo it builds in, unless its id names that one already
const repoSpan = (w: WallWindow, links: Links): Html =>
	w.repo === undefined || (links.named !== undefined && repoOfItem(w.id) === w.repo)
		? html``
		: html` <span class="fy-in">${escape(w.repo)}</span>`;

// One row of the list: the Feature's title, its number, its Cause or where it stands, and its repo where that is not the one the page started in
function rowHtml(w: WallWindow, place: FactoryPlace, links: Links): Html {
	const body = html`<span class="fy-title">${titleHtml(w)}</span> <span class="fy-of">${idSpan(w.id, links)} <span class="fy-state">${escape(w.cause ?? w.state)}</span>${repoSpan(w, links)}</span>${w.why === undefined ? html`` : html` <span class="fy-why">${escape(w.why)}</span>`}`;
	return w.id === ''
		? html`<li><div class="fy-row">${body}</div></li>`
		: html`<li><a class="fy-row" id="row-${escape(w.id)}" data-go href="${placeHref({ group: place.group.key, feature: w.id, find: place.find })}"${current(w.id === place.feature)}>${body}</a></li>`;
}

function partHtml(part: ListPart, i: number, place: FactoryPlace, links: Links): Html {
	const rows = html`<ul class="fy-rows">${joinHtml(part.rows.map((w) => rowHtml(w, place, links)))}</ul>`;
	return part.name === null
		? rows
		: html`<div class="fy-part" role="group" aria-labelledby="part-${i}"><h3 id="part-${i}" data-count="${part.rows.length}">${escape(part.name)}</h3>${rows}</div>`;
}

// The Features the Tracker counts and does not list, as a link to it
function leftOutHtml(words: string, links: Links): Html {
	return links.issues === null
		? escape(words)
		: html`<a href="${escape(links.issues)}" ${EXTERNAL}>${escape(words)}</a>`;
}

// What a search could not look through, each with why: the lists that are not known, the Features the Tracker left out of its own, and the titles not read; null where it looked through every Feature
function unsearchedHtml(shown: FactoryShown): Html | null {
	const { wall, links } = shown;
	const untitled = wall.groups.flatMap((g) => g.windows).filter((w) => w.title === null).length;
	const out = [
		...unsearched(wall)
			// a Tracker that cannot list who waits is told of right over this line, as the wall's `gap`
			.filter((g) => !(g.key === 'yours' && g.lacks === 'cannot'))
			.map((g) =>
				g.lacks === null
					? leftOutHtml(`${String(leftOutOf(g))} more in ${g.name} on the Tracker`, links)
					: escape(`${g.name} (${missingWords(g, shown)})`)
			),
		...(untitled === 0
			? []
			: [escape(`${String(untitled)} ${untitled === 1 ? 'title' : 'titles'} not read yet`)])
	];
	return out.length === 0
		? null
		: html`<p class="fy-empty">Not searched: ${joinHtml(out, html`, `)}.</p>`;
}

// What the list says where it has no row, or over the rows that stand in for them. `whole`: a search looked through every Feature.
function emptyWords(
	shown: FactoryShown,
	place: FactoryPlace,
	parts: readonly ListPart[],
	whole: boolean
) {
	const { group, find } = place;
	if (find !== null)
		return parts.length === 0
			? `No Feature ${whole ? 'matches' : 'the page has read matches'} “${find}”.`
			: null;
	if (group.count === null) return `${group.name}: ${missingWords(group, shown)}.`;
	if (group.count > 0) return null;
	if (group.key !== 'yours') return 'No Feature is here now.';
	const needs = `${nothingNeeds(shown.wall)}.`;
	return parts.length === 0
		? `${needs} Nothing is building, and no pull request is ready to read.`
		: needs;
}

// The left of the page: the search, and the Features of the listed group, or those the search found in every group
function sideHtml(shown: FactoryShown, place: FactoryPlace): Html {
	const { wall, links } = shown;
	const { group, find, feature } = place;
	const parts = find === null ? listOf(wall, group.key) : findIn(wall, find);
	const found = parts.reduce((n, p) => n + p.rows.length, 0);
	const skipped = find === null ? null : unsearchedHtml(shown);
	const whole = skipped === null && wall.gap === null;
	const name =
		find !== null
			? `${features(found)} found${whole ? '' : ' in what is read'}`
			: group.count === null
				? group.name
				: `${group.name}: ${features(group.count)}`;
	const words = emptyWords(shown, place, parts, whole);
	// what Your move may lack stands under its rows, or right under the words that stand for them; a search looks there too
	const gap =
		(find !== null || group.key === 'yours') && wall.gap !== null
			? html`<p class="fy-empty">${escape(wall.gap)}</p>`
			: html``;
	const rows = joinHtml(parts.map((p, i) => partHtml(p, i, place, links)));
	const body =
		words === null
			? html`${rows}${gap}`
			: html`<p class="fy-empty">${escape(words)}</p>${gap}${rows}`;
	const leftOut = find === null ? leftOutOf(group) : 0;
	const kept = (key: string, value: string) =>
		html`<input type="hidden" name="${escape(key)}" value="${escape(value)}">`;
	const rest =
		leftOut <= 0
			? (skipped ?? html``)
			: html`<p class="fy-empty">${leftOutHtml(`and ${String(leftOut)} more on the Tracker`, links)}</p>`;
	return html`<div class="fy-side"><form class="fy-find" role="search" action="${FACTORY_PATH}"><label for="find">Find a Feature</label><input type="search" id="find" name="find" value="${escape(find ?? '')}" placeholder="Title or number" autocomplete="off" spellcheck="false">${kept('group', group.key)}${feature === null ? html`` : kept('feature', feature)}</form><p class="fy-keys"><kbd>j</kbd> and <kbd>k</kbd>, or the arrow keys, step through the list.</p><section class="fy-list" id="list" tabindex="-1" aria-labelledby="list-name" data-group="${group.key}"><h2 id="list-name">${escape(name)}</h2>${body}${rest}</section></div>`;
}

// The open Feature's own pages: its Logbook, its issue on the Tracker and its pull request, each where it has one
function linksHtml(id: string, links: Links, pull: string | undefined): Html {
	const issue = links.issue(id);
	const out = [
		// the Logbook's trail leads back here
		html`<li><a href="${featureHref(id)}?from=factory">Logbook</a></li>`,
		...(issue === null
			? []
			: [
					html`<li><a href="${escape(issue)}" ${EXTERNAL} data-place="tracker">Issue on ${escape(links.tracker ?? 'the Tracker')}</a></li>`
				]),
		...(pull === undefined || !safeUrl(pull)
			? []
			: [html`<li><a href="${escape(pull)}" ${EXTERNAL} data-place="pull">Pull request</a></li>`])
	];
	return html`<ul class="fy-links">${joinHtml(out)}</ul>`;
}

// The pane of the open Feature. `said` is what a screen reader hears as it opens, `marks` what the script reads of it. Its first line is the script's: what the person just did (src/browser/factory.ts).
const paneHtml = (
	id: string | null,
	heading: Html,
	said: string,
	body: Html,
	marks: Html = html``
): Html =>
	html`<section class="fy-open" id="open" tabindex="-1" aria-labelledby="open-name" data-open="${escape(id ?? '')}" data-says="${escape(said)}"${marks}><a class="fy-tolist" href="#list">Back to the list</a><div class="fy-did" id="fy-did" hidden></div><h2 id="open-name" tabindex="-1">${heading}</h2>${body}</section>`;

// With nothing left in Your move: that it is so, or what the page could not tell of it, what is building and which pull requests are ready to read. `rest`: a Feature just settled is still in Your move, as the Tracker was last read. `listed`: the list beside it names the same things.
function doneHtml(wall: Wall, rest: boolean, listed: boolean, links: Links): Html {
	const { gap } = wall;
	const nothing = rest ? 'Nothing else' : 'Nothing';
	const words = `${nothing} ${gap === null ? 'waits on you' : 'is known to wait on you'}`;
	const twice = listed ? ' fy-twice' : '';
	const lacks = gap === null ? html`` : html`<p class="fy-lacks${twice}">${escape(gap)}</p>`;
	const parts = meanwhile(wall);
	const link = (w: WallWindow) =>
		w.id === ''
			? escape(namedOf(w, links))
			: html`<a data-go href="${placeHref({ feature: w.id })}">${escape(namedOf(w, links))}</a>`;
	const body =
		parts.length === 0
			? html`<p>Nothing is building, and no pull request is ready to read.${gap === null ? ' You can close this page.' : ''}</p>`
			: html`${listed ? html`<p class="fy-atlist">The list names what goes on meanwhile.</p>` : html``}${joinHtml(
					parts.map(
						(p) =>
							html`<div class="fy-rest${twice}"><h3>${escape(p.name ?? '')}</h3><ul>${joinHtml(p.rows.map((w) => html`<li>${link(w)}</li>`))}</ul></div>`
					)
				)}`;
	return paneHtml(null, escape(words), `${words}.`, html`${lacks}${body}`);
}

// The right of the page: the open Feature. One in Your move is headed by what it asks, any other by its title.
function openHtml(shown: FactoryShown, place: FactoryPlace): Html {
	const { feature, window } = place;
	const { wall } = shown;
	if (feature === null) {
		if (place.group.key === 'yours' && wall.moves !== undefined)
			return doneHtml(wall, wall.moves > 0, wall.moves === 0 && place.find === null, shown.links);
		// the listed group's own host first, else the Tracker, which most of the wall comes from
		for (const key of [place.group.key, 'yours'] as const) {
			const why = firstFault(key, shown);
			if (why === null) continue;
			const name = `The ${hostOf(key)} could not be read`;
			return paneHtml(
				null,
				escape(name),
				`${name}.`,
				html`<p>${escape(why)}</p><p>The page tries again every minute.</p>`
			);
		}
		return paneHtml(
			null,
			html`No Feature is open`,
			'No Feature is open.',
			html`<p>Press a window on the wall, or a title in the list, to read it here.</p>`
		);
	}
	if (window === undefined) {
		const name = `The page does not know Feature ${namedId(feature, shown.links)}`;
		const unread = wall.groups.some((g) => g.missing === 'unread');
		const fault = trackerFirstFault(shown.tracker);
		const why =
			fault !== null
				? 'The Feature may still turn up, once the Tracker is read.'
				: unread
					? 'It has not read every list yet, so the Feature may still turn up.'
					: 'It may be closed, or not assigned to you.';
		return paneHtml(
			feature,
			escape(name),
			`${name}.`,
			html`${fault === null ? '' : html`<p>The Tracker could not be read: ${escape(fault)}</p>`}<p>${why} The list has the Features it knows.</p>${linksHtml(feature, shown.links, undefined)}`
		);
	}
	// an item a run will not build has no build and no steps to show, only why, and a Go to take back
	const parts = shown.opened(feature);
	const { why } = window;
	const asked = why === undefined ? (parts?.asked ?? null) : escape(window.cause ?? window.state);
	const acts = html`${why === undefined ? '' : (parts?.takeBack ?? '')}${parts?.acts ?? ''}`;
	const actsHtml =
		acts === ''
			? html``
			: html`<div class="fy-acts" role="group" aria-label="More for ${escape(namedId(feature, shown.links))}">${acts}</div>`;
	const yours = wall.groups.some(
		(g) => g.key === 'yours' && g.windows.some((w) => w.id === feature)
	);
	const at = joinHtml(
		[
			...(asked === null ? [] : [html`<b>${titleHtml(window)}</b>`]),
			html`${idSpan(feature, shown.links)} <span class="fy-state">${escape(window.state)}</span>${repoSpan(window, shown.links)}`
		],
		html` `
	);
	const body =
		why === undefined
			? html`${parts?.move ?? ''}${actsHtml}${parts?.under ?? ''}${parts?.reads === true ? html`<div class="fy-read" data-read="${escape(feature)}"></div>` : ''}`
			: html`<p>${escape(why)}</p>${actsHtml}`;
	return paneHtml(
		feature,
		asked ?? titleHtml(window),
		`${namedOf(window, shown.links)} is open.`,
		html`<p class="fy-at">${at}</p>${linksHtml(feature, shown.links, parts?.pull)}${body}`,
		html` data-name="${escape(namedOf(window, shown.links))}" data-state="${escape(window.state)}" data-next="${escape(opensAfter(wall, feature).join(' '))}"${yours ? ' data-yours' : ''}`
	);
}

// Where the page stands, as the address that opens it again: the open Feature is always in it, so one that changes group stays open.
const addressOf = (place: FactoryPlace | null, ask: FactoryAsk): Html =>
	escape(
		askQuery(
			place === null
				? ask
				: {
						group: place.group.key,
						feature: place.feature,
						find: place.find,
						after: place.after
					}
		)
	);

// The Features whose Go this page can take back now, for the line that says one was given
const backOf = ({ wall, links }: FactoryShown): string =>
	wall.groups
		.flatMap((g) => g.windows)
		.flatMap((w) => (w.id !== '' && links.canTakeBack?.(w.id) === true ? [w.id] : []))
		.join(' ');

// That the page hears no more from `nightjar ui`, which only the page's script can tell: it shows the line, with the time it last heard, and each event brings it hidden again
const LOST = html`<p class="fy-lost" id="fy-lost" hidden>This page lost <code>nightjar ui</code>, so it shows what it knew at <time></time>. Is it still running?</p>`;

// What stands in the page's <main>, which each event of its stream brings again
export function factoryMain(shown: FactoryShown): Html {
	const { wall, ask, run, building, tracker, now } = shown;
	const last = tracker?.last ?? null;
	const age =
		tracker === undefined || tracker.fault === null || last === null
			? html``
			: html`<p class="fy-age">The wall shows the Tracker’s last answer, from <time datetime="${escape(last.at)}" data-ago>${escape(ago(now.getTime() - Date.parse(last.at)))}</time>.</p>`;
	const place = placeOf(wall, ask);
	const body =
		wall.none || place === null
			? html`<p class="fy-none">No Feature yet. Assign one to yourself on the Tracker, and it gets a window here.</p>`
			: html`<div class="fy-groups">${joinHtml(wall.groups.map((g) => groupHtml(g, place, shown)))}</div><p class="fy-hint" aria-hidden="true">Press a window to open its Feature.</p>`;
	// with no Feature at all there is nothing to list, but an address that names one is still answered
	const listed = place !== null && !(wall.none && place.feature === null);
	const work = listed ? html`${sideHtml(shown, place)}${openHtml(shown, place)}` : html``;
	const jump = listed ? html`<a class="fy-jump" href="#list">Go to the list</a>` : html``;
	const how = html`<a class="fy-how" href="${escape(HOW_HREF)}">How this works</a>`;
	return html`<div class="fy-head"><div><h1>${escape(headline(wall))}</h1>${LOST}<p class="fy-run">${escape(runWords(run, building))}</p>${age}<div class="fy-reads">${trackerRead(tracker)}${pullsRead(shown.code)}</div>${how}${jump}</div><i class="fy-bird"${run === 'watching' ? ' data-awake' : ''} aria-hidden="true"></i></div><section class="fy-wall" aria-label="The wall">${body}</section><div class="fy-work" id="work" data-moves="${wall.moves ?? 0}" data-at="${addressOf(place, ask)}" data-back="${escape(backOf(shown))}">${work}</div>`;
}

const FACTORY_SCRIPT = joinScripts(
	serverValues({ two, ago, elapsed, clock, FEATURE_PATH, tabTitle, tabIcon }),
	browserScript('morph'),
	// the copy button beside a command a step names
	browserScript('shell'),
	FLEET_POST_SCRIPT,
	browserScript('factory-acts'),
	// a pick on an Open issue and a call on a Tripwire, as the Feature page takes them
	browserScript('reply'),
	browserScript('tripwire'),
	browserScript('factory')
);

// The whole page. `head` is what every page of nightjar ui has in its head, the theme's script among it, which leaves the look of a page that holds its own (`data-holds-look`). The scripts of the Logbook's parts start on no page that starts them itself (`data-holds-parts`, src/browser/map.ts).
export function factoryPage(repo: string, head: Html, shown: FactoryShown): string {
	return html`<!doctype html>
<html lang="en" data-look="dusk2" data-holds-look>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${head}
<title>nightjar: the factory</title>
${PAGE_STYLE_LINK}
</head>
<body class="factory" data-holds-parts>
<a class="skip" href="#factory">Skip to content</a>
<a class="skip" href="#list">Skip to the list</a>
<a class="skip" href="#open">Skip to the open Feature</a>
<header class="fy-bar"><div class="fy-whose"><p class="fy-name">nightjar <span>factory</span></p><span class="fy-repo">${escape(repo)}</span></div><a class="fy-back" href="/">Today’s page</a><button type="button" class="fy-menu" popovertarget="fy-pages">Menu</button><nav class="fy-pages" id="fy-pages" aria-label="Pages" popover><ul>${PAGES}</ul></nav></header>
<main id="factory" tabindex="-1" data-events="${FACTORY_EVENTS}">${factoryMain(shown)}</main>
<p class="sr" id="fy-said" role="status"></p>
${scriptElement(MORPH_SCRIPT)}
${scriptElement(FACTORY_SCRIPT)}
</body>
</html>
`;
}
