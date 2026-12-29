// The factory, a page of `nightjar ui` beside today's (docs/adr/0072): every Feature as one window on the wall (a phone has the quiet groups as counts), what waits on the person in butter, and under it the list of one group beside the open Feature. It draws the wall, the list and the place src/ui-wall.ts worked out, and the open Feature, in tabs, from the drawer's parts and its Logbook page's, which src/ui.ts hands it with its reads. It wears Dusk 2 whichever look today's page has.
import { browserScript, joinScripts, MORPH_SCRIPT, serverValues } from './browser-script.js';
import { HANDBOOK_PATH, handbookHref } from './handbook/handbook.js';
import { escape, html, joinHtml, scriptElement, withSessions, type Html } from './html.js';
import { PAGE_STYLE_LINK } from './stylesheet.js';
import { CHANGELOG_PATH } from './ui-changelog.js';
import { FEATURE_PATH } from './ui-feature.js';
import { FLEET_POST_SCRIPT } from './ui-fleet.js';
import { tabIcon, tabTitle } from './ui-glance.js';
import { withFrom } from './ui-handbook.js';
import { EXTERNAL, safeUrl, UNTITLED, namedId, type Links } from './ui-links.js';
import { repoOfItem } from './repo-line.js';
import { clock, codeFirstFault, pullsRead, trackerFirstFault, trackerRead } from './ui-reads.js';
import type { PullsView } from './ui-pulls.js';
import { SESSION_ACTIONS_PART } from './ui-session-actions.js';
import { SETTINGS_PATH } from './ui-settings.js';
import type { TrackerLists } from './ui-tracker.js';
import { TRANSCRIPT_SCRIPT } from './ui-transcript.js';
import {
	askQuery,
	findIn,
	firstTabOf,
	leftOutOf,
	listOf,
	meanwhile,
	opensAfter,
	placeOf,
	unsearched,
	type FactoryAsk,
	type FactoryPlace,
	type FeatureTab,
	type ListPart,
	type Wall,
	type WallGroup,
	type WallGroupKey,
	type WallWindow
} from './ui-wall.js';
import { WORKFLOWS_PATH } from './ui-workflows.js';
import { viewPatched } from './view-patch.js';
import { ago, elapsed, two, type RunState } from './view-text.js';

export const FACTORY_PATH = '/factory';
// the page's own event stream, which carries what stands in its <main>
export const FACTORY_EVENTS = '/factory/events';

// the Handbook's words on this page, its way back leading here
const HOW_HREF = withFrom(handbookHref('try-the-factory'), FACTORY_PATH);

// What the open Feature shows, drawn from the drawer's own parts and from its Logbook page's (`openedFeature` in src/ui.ts). What only one tab shows is a function, so a closed tab is never drawn.
export interface OpenFeature {
	// what is asked of the person, in the words of its first open step; null where nothing is
	readonly asked: Html | null;
	// the box that says whose move it is, with its steps and their buttons
	readonly move: Html;
	// what stands under the box: the failed Pull checks and the Open issues
	readonly under: Html;
	// where the Feature is, by its stages
	readonly where: Html;
	// what the page knows of its build that its Logbook's Details lacks
	readonly facts: () => Html;
	// Take it back, which the box holds too; empty where it is not offered
	readonly takeBack: Html;
	// Stop and Take over, where the Fleet offers them; empty where it offers neither
	readonly acts: Html;
	readonly pull: string | undefined;
	// the page reads its spec and Tickets from the Tracker
	readonly reads: boolean;
	// its Logbook; null where nothing is recorded and nothing builds
	readonly book: OpenBook | null;
	// what its Logbook lacks, or why it has none, under the tabs; empty where it lacks nothing
	readonly lacks: Html;
	// what its window would say, for one with a Logbook and no window on the wall
	readonly unlisted?: WallWindow;
}

// The parts of a Feature's Logbook, each as its own page draws it, with its links leading to their places here
export interface OpenBook {
	readonly entries: number;
	readonly draw: Readonly<Record<'summary' | 'map' | 'entries' | 'details', () => Html>>;
}

// A Session open in the Feature, drawn from its own page's parts (`drawFactory` in src/ui.ts)
export interface OpenSession {
	readonly id: string;
	// a run is writing it now, so the page follows it
	readonly live: boolean;
	// it is this Feature's, with its Transcript on this machine; else `body` says what the page knows of the id
	readonly found: boolean;
	// how it stands, for the row that stays in sight: that it runs, or how it ended; empty where nothing says
	readonly stands: string;
	// what it worked on, such as "Ticket #2" or "Review, Spec", and which of the Feature's Sessions it is, such as "3 of 14"; each empty where nothing says
	readonly work: string;
	readonly at: string;
	// its failed Tool calls in short, as the Session page's strip says them; empty with none
	readonly failed: string;
	// the Feature's Sessions that started right before and right after it; null at each end
	readonly before: string | null;
	readonly after: string | null;
	// Give the Go is offered on the Feature, in its first tab
	readonly go: boolean;
	// what stands in the Session's place; with `filled` false its head and its Transcript are left empty, as the stream brings them (`factorySessionEvents` in src/ui.ts)
	readonly body: (filled: boolean) => Html;
}

// The attributes of a link that opens a Session in the Feature open at `ask`, at one of its lines or not. The tab and the part stay in the address, as the way back.
const sessionHere = (ask: Partial<FactoryAsk>, session: string, line: string | null): Html =>
	html`data-go data-session="${escape(session)}"${line === null ? html`` : html` data-line="${escape(line)}"`} href="${escape(`${FACTORY_PATH}${askQuery({ ...ask, session, line })}`)}"`;

// Where a link to a place on the Logbook page (`#build-2`) leads from the Feature open at `ask`: the red check and each Build to Entries, To settle to Your move, and any other, a part, a round or a fix of the Review, to the Map
export function placeHere(ask: Partial<FactoryAsk>, name: string): Html {
	const to: Pick<FactoryAsk, 'tab' | 'part'> =
		name === 'settle'
			? { tab: null, part: null }
			: { tab: /^(?:red-check|build-\d+)$/.test(name) ? 'entries' : 'map', part: name };
	return html`data-go href="${placeHref({ ...ask, ...to })}"`;
}

export interface FactoryShown {
	readonly wall: Wall;
	// what the address asks to list, open and find
	readonly ask: FactoryAsk;
	// a Feature's own parts; undefined for one the page holds no card of and no Logbook
	readonly opened: (id: string) => OpenFeature | undefined;
	// the Session the address names in its Feature, null where it names none; `back` is the query of the way back to the tabs, with no `?`
	readonly session: (back: string) => OpenSession | null;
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
		: html`<li><a class="fy-win" data-window="${key}" id="win-${escape(w.id)}" data-go href="${placeHref({ group: key, feature: w.id, repo: w.repo ?? null, tab: firstTabOf(w) })}"${current(w.id === open)}>${body}</a></li>`;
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
function groupHtml(group: WallGroup, place: Place, shown: FactoryShown): Html {
	const { key, count } = group;
	const open = place.feature;
	const more = (count ?? 0) - group.shown;
	const windows = group.windows
		.slice(0, group.shown)
		.map((w) => windowHtml(w, key, open, shown.links));
	const holds = group.windows.slice(group.shown).some((w) => w.id !== '' && w.id === open);
	const href = placeHref({
		group: key,
		feature: open,
		repo: place.repo,
		tab: place.tab,
		part: place.part,
		session: place.session?.id ?? null
	});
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
		: html`<li><a class="fy-row" id="row-${escape(w.id)}" data-go href="${placeHref({ group: place.group.key, feature: w.id, repo: w.repo ?? null, tab: firstTabOf(w), find: place.find })}"${current(w.id === place.feature)}>${body}</a></li>`;
}

function partHtml(part: ListPart, i: number, place: FactoryPlace, links: Links): Html {
	const rows = html`<ul class="fy-rows">${joinHtml(part.rows.map((w) => rowHtml(w, place, links)))}</ul>`;
	return part.name === null
		? rows
		: // the Map's parts have `part-1` for their ids
			html`<div class="fy-part" role="group" aria-labelledby="listed-${i}"><h3 id="listed-${i}" data-count="${part.rows.length}">${escape(part.name)}</h3>${rows}</div>`;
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
function sideHtml(shown: FactoryShown, place: Place): Html {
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
	return html`<div class="fy-side"><form class="fy-find" role="search" action="${FACTORY_PATH}"><label for="find">Find a Feature</label><input type="search" id="find" name="find" value="${escape(find ?? '')}" placeholder="Title or number" autocomplete="off" spellcheck="false">${kept('group', group.key)}${feature === null ? html`` : kept('feature', feature)}${place.repo === null ? html`` : kept('repo', place.repo)}${place.tab === null ? html`` : kept('tab', place.tab)}${place.session === null ? html`` : kept('session', place.session.id)}</form><p class="fy-keys"><kbd>j</kbd> and <kbd>k</kbd>, or the arrow keys outside the open Feature, step through the list.</p><section class="fy-list" id="list" tabindex="-1" aria-labelledby="list-name" data-group="${group.key}"><h2 id="list-name">${escape(name)}</h2>${body}${rest}</section></div>`;
}

// The open Feature's own pages: its issue on the Tracker and its pull request, each where it has one. Its Logbook is in the tabs under them.
function linksHtml(id: string, links: Links, pull: string | undefined): Html {
	const issue = links.issue(id);
	const out = [
		...(issue === null
			? []
			: [
					html`<li><a href="${escape(issue)}" ${EXTERNAL} data-place="tracker">Issue on ${escape(links.tracker ?? 'the Tracker')}</a></li>`
				]),
		...(pull === undefined || !safeUrl(pull)
			? []
			: [html`<li><a href="${escape(pull)}" ${EXTERNAL} data-place="pull">Pull request</a></li>`])
	];
	return out.length === 0 ? html`` : html`<ul class="fy-links">${joinHtml(out)}</ul>`;
}

// One tab of the open Feature. `asks`: something in it still waits on the person, which the tab says by a mark and in words.
interface OpenTab {
	readonly name: FeatureTab;
	readonly label: string;
	readonly count?: number;
	readonly asks?: boolean;
	readonly body: () => Html;
}

const yoursIn = ({ wall }: FactoryShown, id: string): boolean =>
	wall.groups.some((g) => g.key === 'yours' && g.windows.some((w) => w.id === id));

// The tabs of the open Feature, the first the one an address that names none opens. One in Your move starts with what it asks. Any other has its box on its Summary, over the figures, and so has a Summary with nothing recorded too. A tab the Logbook has nothing for is left out.
function tabsOf(
	id: string,
	{ why }: WallWindow,
	parts: OpenFeature | undefined,
	shown: FactoryShown
): readonly OpenTab[] {
	const yours = yoursIn(shown, id);
	const { book = null, where = html`` } = parts ?? {};
	// an item a run will not build has no steps to show, only why, and a Go to take back
	const acts = html`${why === undefined ? '' : (parts?.takeBack ?? '')}${parts?.acts ?? ''}`;
	const actsHtml =
		acts === ''
			? html``
			: html`<div class="fy-acts" role="group" aria-label="More for ${escape(namedId(id, shown.links))}">${acts}</div>`;
	const box =
		why === undefined
			? html`${parts?.move ?? ''}${actsHtml}${parts?.under ?? ''}`
			: html`<p>${escape(why)}</p>${actsHtml}`;
	const read =
		parts?.reads === true ? html`<div class="fy-read" data-read="${escape(id)}"></div>` : html``;
	const details = () =>
		html`${book?.draw.details() ?? ''}${yours && book === null ? where : ''}${parts?.facts() ?? ''}${read}`;
	return [
		...(yours
			? [
					{
						name: 'yours',
						label: 'Your move',
						asks: why !== undefined || parts?.asked != null,
						body: () => box
					} as const
				]
			: []),
		...(yours && book === null
			? []
			: [
					{
						name: 'summary',
						label: 'Summary',
						body: () => html`${yours ? '' : box}${where}${book?.draw.summary() ?? ''}`
					} as const
				]),
		...(book === null
			? []
			: [
					{ name: 'map', label: 'Map', body: book.draw.map } as const,
					{
						name: 'entries',
						label: 'Entries',
						count: book.entries,
						body: book.draw.entries
					} as const
				]),
		...(parts === undefined ? [] : [{ name: 'details', label: 'Details', body: details } as const])
	];
}

// The row of tabs and the open one's panel, the one part of the Logbook an event brings. Each tab is a link to its own address, so it opens in a new window too; the script moves between them by the usual tab pattern (src/browser/factory.ts). `lacks` stands under the row, where a person looks for a tab that is not there.
function tabsHtml(tabs: readonly OpenTab[], open: OpenTab, place: Place, lacks: Html): Html {
	const { group, feature, repo, find } = place;
	const tab = (t: OpenTab) => {
		const on = t === open;
		const name = t.name === 'yours' ? null : t.name;
		const asks = t.asks === true;
		const count =
			t.count === undefined
				? html``
				: html` <small>${t.count}<span class="sr"> ${t.count === 1 ? 'entry' : 'entries'}</span></small>`;
		return html`<a role="tab" id="tab-${t.name}" data-tab="${t.name}" data-go href="${placeHref({ group: group.key, feature, repo, tab: name, find })}" aria-selected="${on ? 'true' : 'false'}" tabindex="${on ? 0 : -1}"${on ? html` aria-controls="panel-${t.name}"` : html``}>${asks ? html`<i class="fy-asks" aria-hidden="true"></i>` : html``}<span data-text="${escape(t.label)}">${escape(t.label)}</span>${asks ? html` <small><span class="sr">: </span>asks you</small>` : html``}${count}</a>`;
	};
	const at = { group: group.key, feature, repo, tab: place.tab, part: place.part, find };
	const here = (part: Html) => withSessions(part, (id, line) => sessionHere(at, id, line));
	const body = here(open.body());
	const under = here(lacks);
	return html`<div class="lb-body"><div class="lb-tabs" id="tabs" role="tablist" aria-label="The open Feature">${joinHtml(tabs.map(tab))}</div>${under}<div class="lb-panel" role="tabpanel" id="panel-${open.name}" aria-labelledby="tab-${open.name}" tabindex="0">${body}</div></div>`;
}

// The open Session, in the place of the tabs, under a row that stays in sight: the way back to the tab the address names, which is the one the person came from, and the Sessions before and after it. Where the Go is offered in another tab than that one, a link leads there too, as it is never given over a Session.
function sessionHtml(
	session: OpenSession,
	tabs: readonly OpenTab[],
	open: OpenTab,
	place: Place,
	filled: boolean
): Html {
	const { group, feature, repo, find } = place;
	const tab = { group: group.key, feature, repo, tab: place.tab, part: place.part, find };
	const first = tabs[0];
	const go =
		!session.go || first === undefined || first === open
			? html``
			: html`<a id="session-go" data-go href="${placeHref({ ...tab, tab: null, part: null })}">Give the Go in ${escape(first.label)}</a>`;
	const beside = (id: string | null, key: 'before' | 'after', word: Html) =>
		id === null
			? html``
			: html`<a id="session-${key}" ${sessionHere(tab, id, null)}>${word}<span class="sr">: the Session that started ${key} this one</span></a>`;
	const said = (name: string, words: string) =>
		words === '' ? html`` : html`<span class="${escape(name)}">${escape(words)}</span>`;
	// shown only while the head says Stuck (factory.css), which the page's script ticks
	const stuck = session.live
		? html`<span class="fy-stuck" aria-hidden="true"><i class="tmark" data-trouble="stuck"></i>Stuck</span>`
		: html``;
	const about = joinHtml([
		said('fy-work-of', session.work),
		said('fy-nth', session.at),
		said('fy-stands', session.stands),
		stuck,
		said('fy-failed', session.failed)
	]);
	return html`<div class="fy-session"><nav class="fy-sbar" aria-label="The open Session"><a id="session-back" data-go href="${placeHref(tab)}">Back to ${escape(open.label)}</a>${go}${about}<span class="fy-beside">${beside(session.before, 'before', html`Before`)}${beside(session.after, 'after', html`After`)}</span></nav><div id="session" data-session-id="${escape(session.id)}"${session.found ? html` data-found` : html``}${session.live ? html` data-live` : html``}>${session.body(filled)}</div></div>`;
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
			: html`<a data-go href="${placeHref({ feature: w.id, repo: w.repo ?? null, tab: firstTabOf(w) })}">${escape(namedOf(w, links))}</a>`;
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

// The place with its open Feature: what the page has of it, its tabs, the open one, and `tab` and `part` as the address names them again. `tab` is null while Your move is open, as it is where the address of a Feature in Your move opens, and one that leaves Your move then opens its Summary.
interface Place extends FactoryPlace {
	readonly parts: OpenFeature | undefined;
	readonly tabs: readonly OpenTab[];
	readonly open: OpenTab | undefined;
	// the repo the Feature is built in, where it is not the one the page started in
	readonly repo: string | null;
	readonly tab: FeatureTab | null;
	readonly part: string | null;
	readonly session: OpenSession | null;
}
function openAt(shown: FactoryShown, found: FactoryPlace): Place {
	const { feature } = found;
	const parts = feature === null ? undefined : shown.opened(feature);
	const window = found.window ?? parts?.unlisted;
	const tabs =
		feature === null || window === undefined ? [] : tabsOf(feature, window, parts, shown);
	const open = tabs.find((t) => t.name === shown.ask.tab) ?? tabs[0];
	// before who waits is read, the Feature may turn out to be in Your move: an address that names no tab still opens it there then
	const unread =
		shown.ask.tab === null &&
		shown.wall.groups.some((g) => g.key === 'yours' && g.lacks === 'unread');
	const named = unread || open?.name === 'yours' ? undefined : open?.name;
	const tab = named ?? null;
	const part = named === 'entries' || named === 'map' ? shown.ask.part : null;
	const { group, find } = found;
	// a Feature the page does not know yet may turn up in the repo its address names
	const asked = feature === null ? null : shown.ask.repo;
	const repo = window === undefined ? asked : (window.repo ?? null);
	const back = askQuery({ group: group.key, feature, repo, tab, part, find }).slice(1);
	return {
		...found,
		window,
		parts,
		tabs,
		open,
		repo,
		tab,
		part,
		// a Session of a Feature the page does not know has no tabs to go back to
		session: open === undefined ? null : shown.session(back)
	};
}

// What is open, for the browser's title: the Feature, with its tab or what its Session worked on. Empty with no Feature the page knows.
function titleOf(shown: FactoryShown, { window, open, session }: Place): string {
	if (window === undefined || open === undefined) return '';
	const what =
		session === null ? open.label : session.work === '' ? `Session ${session.id}` : session.work;
	return `${namedOf(window, shown.links)}, ${what}`;
}

// The right of the page: the open Feature. One in Your move is headed by what it asks, any other by its title, and the heading, where it stands and its links stay over every tab.
function openHtml(shown: FactoryShown, place: Place, filled: boolean): Html {
	const { feature, window, parts, tabs, open, session } = place;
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
	const asked =
		window.why === undefined ? (parts?.asked ?? null) : escape(window.cause ?? window.state);
	const at = joinHtml(
		[
			...(asked === null ? [] : [html`<b>${titleHtml(window)}</b>`]),
			html`${idSpan(feature, shown.links)} <span class="fy-state">${escape(window.state)}</span>${repoSpan(window, shown.links)}`
		],
		html` `
	);
	const what = titleOf(shown, place);
	const book =
		open === undefined
			? html``
			: session === null
				? tabsHtml(tabs, open, place, parts?.lacks ?? html``)
				: sessionHtml(session, tabs, open, place, filled);
	return paneHtml(
		feature,
		asked ?? titleHtml(window),
		`${namedOf(window, shown.links)} is open.`,
		html`<p class="fy-at">${at}</p>${linksHtml(feature, shown.links, parts?.pull)}${book}`,
		html` data-name="${escape(namedOf(window, shown.links))}"${what === '' ? '' : html` data-title="${escape(what)}"`} data-state="${escape(window.state)}" data-next="${escape(opensAfter(wall, feature).join(' '))}"${yoursIn(shown, feature) ? ' data-yours' : ''}`
	);
}

// Where the page stands, as the address that opens it again: the open Feature is always in it, so one that changes group stays open, and so is its tab, so one that enters Your move stays on it.
const addressOf = (place: Place | null, ask: FactoryAsk): Html =>
	escape(
		askQuery(
			place === null
				? ask
				: {
						group: place.group.key,
						feature: place.feature,
						repo: place.repo,
						tab: place.tab,
						part: place.part,
						session: place.session?.id ?? null,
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

// What stands in the page's <main>, which each event of its stream brings again. `filled`: with the open Session in its place, as the page itself has it; an event brings that apart.
export function factoryMain(shown: FactoryShown, filled = false): Html {
	return drawnMain(shown, filled).main;
}

// The same, with what is open there, which the page's own <title> says
function drawnMain(shown: FactoryShown, filled: boolean): { main: Html; title: string } {
	const { wall, ask, run, building, tracker, now } = shown;
	const last = tracker?.last ?? null;
	const age =
		tracker === undefined || tracker.fault === null || last === null
			? html``
			: html`<p class="fy-age">The wall shows the Tracker’s last answer, from <time datetime="${escape(last.at)}" data-ago>${escape(ago(now.getTime() - Date.parse(last.at)))}</time>.</p>`;
	const found = placeOf(wall, ask);
	const place = found === null ? null : openAt(shown, found);
	const body =
		wall.none || place === null
			? html`<p class="fy-none">No Feature yet. Assign one to yourself on the Tracker, and it gets a window here.</p>`
			: html`<div class="fy-groups">${joinHtml(wall.groups.map((g) => groupHtml(g, place, shown)))}</div><p class="fy-hint" aria-hidden="true">Press a window to open its Feature.</p>`;
	// with no Feature at all there is nothing to list, but an address that names one is still answered
	const listed = place !== null && !(wall.none && place.feature === null);
	const work = listed ? html`${sideHtml(shown, place)}${openHtml(shown, place, filled)}` : html``;
	const jump = listed ? html`<a class="fy-jump" href="#list">Go to the list</a>` : html``;
	const how = html`<a class="fy-how" href="${escape(HOW_HREF)}">How this works</a>`;
	const title = place === null ? '' : titleOf(shown, place);
	const main = html`<div class="fy-head"><div><h1>${escape(headline(wall))}</h1>${LOST}<p class="fy-run">${escape(runWords(run, building))}</p>${age}<div class="fy-reads">${trackerRead(tracker)}${pullsRead(shown.code)}</div>${how}${jump}</div><i class="fy-bird"${run === 'watching' ? ' data-awake' : ''} aria-hidden="true"></i></div><section class="fy-wall" aria-label="The wall">${body}</section><div class="fy-work" id="work" data-moves="${wall.moves ?? 0}" data-at="${addressOf(place, ask)}" data-back="${escape(backOf(shown))}">${work}</div>`;
	return { main, title };
}

const FACTORY_SCRIPT = joinScripts(
	serverValues({ two, ago, elapsed, clock, FEATURE_PATH, tabTitle, tabIcon, viewPatched }),
	browserScript('morph'),
	// the copy button beside a command a step names
	browserScript('shell'),
	FLEET_POST_SCRIPT,
	browserScript('factory-acts'),
	// a pick on an Open issue and a call on a Tripwire, as the Feature page takes them
	browserScript('reply'),
	browserScript('tripwire'),
	// the Map of the open Feature and its motion, as the Logbook page runs them
	browserScript('logbook'),
	browserScript('map'),
	// the open Session, as its own page runs it
	TRANSCRIPT_SCRIPT,
	browserScript('session'),
	SESSION_ACTIONS_PART,
	browserScript('factory-session'),
	browserScript('factory')
);

// The whole page. `head` is what every page of nightjar ui has in its head, the theme's script among it, which leaves the look of a page that holds its own (`data-holds-look`). The scripts of the Logbook's parts start on no page that starts them itself (`data-holds-parts`, src/browser/map.ts), as this one's script does.
export function factoryPage(repo: string, head: Html, shown: FactoryShown): string {
	const { main, title } = drawnMain(shown, true);
	const tab =
		title === ''
			? html`nightjar: the factory`
			: html`${escape(title)} · nightjar · ${escape(repo)}`;
	return html`<!doctype html>
<html lang="en" data-look="dusk2" data-holds-look>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${head}
<title>${tab}</title>
${PAGE_STYLE_LINK}
</head>
<body class="factory" data-holds-parts>
<a class="skip" href="#factory">Skip to content</a>
<a class="skip" href="#list">Skip to the list</a>
<a class="skip" href="#open">Skip to the open Feature</a>
<header class="fy-bar"><div class="fy-whose"><p class="fy-name">nightjar <span>factory</span></p><span class="fy-repo">${escape(repo)}</span></div><a class="fy-back" href="/">Today’s page</a><button type="button" class="fy-menu" popovertarget="fy-pages">Menu</button><nav class="fy-pages" id="fy-pages" aria-label="Pages" popover><ul>${PAGES}</ul></nav></header>
<main id="factory" tabindex="-1" data-events="${FACTORY_EVENTS}">${main}</main>
<p class="sr" id="fy-said" role="status"></p>
${scriptElement(MORPH_SCRIPT)}
${scriptElement(FACTORY_SCRIPT)}
</body>
</html>
`;
}
