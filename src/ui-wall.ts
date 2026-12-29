// The factory's wall (docs/adr/0072): every Feature `nightjar ui` reads as one window in one group, and what is in Your move, which the wall, the run header, the sidebar and Today count by the one rule here. It reads no file and draws nothing. A Standing and a Cause come to it worked out, by the one rule (docs/adr/0024) and the one fold (docs/adr/0030).
import { CAUSE_FAMILIES, causeWords, type Cause } from './cause.js';
import { NOT_BUILDING, type NotBuilding } from './not-building.js';
import type { StandingAnswer } from './standing.js';
import { STATE_WORDS } from './status-note.js';
import { PULL_NOT_READ } from './ui-reasons.js';

// A Feature in Waiting on you, as far as its Cause reads it
export interface WaitingAsk {
	readonly handBack?: { readonly cause?: Cause };
	readonly answer?: Pick<StandingAnswer, 'stranded'>;
}

// A Feature in Pull request, as far as its ask and its Cause read it: its hand-back (docs/adr/0039), its latest Build's failure, and what the Code host says of its pull request
export interface PullAsk {
	readonly back?: WaitingAsk;
	readonly failed?: { readonly cause: Cause };
	readonly answer?: Pick<StandingAnswer, 'next' | 'waitsOnYou'>;
	readonly open?: {
		readonly draft?: boolean;
		readonly checks?: string;
		readonly conflict?: boolean;
		readonly changes?: boolean;
	};
}

// What Your move adds to Waiting on you: a pull request that asks the person for more than a review (a request for changes, a conflict, red Pull checks), one whose Feature carries needs info or needs a person, and one whose latest Build Failed
export const asksOfYou = (c: PullAsk): boolean =>
	c.failed !== undefined ||
	(c.answer?.next === 'you' &&
		(c.answer.waitsOnYou === true ||
			c.open?.changes === true ||
			c.open?.conflict === true ||
			c.open?.checks === 'red'));

// Why a waiting Feature waits, as the build recorded it with its hand-back; a Stranded Feature the page found itself is Stranded; anything else nothing recorded a Cause for, as a hand-back from before Causes were, is unknown. Never read from the reason's text.
export const cardCause = (card: WaitingAsk): Cause =>
	card.handBack?.cause ?? (card.answer?.stranded === undefined ? 'unknown' : 'stranded');

// Why a pull request is in Your move: its hand-back's Cause where its Feature carries needs info or needs a person and one was recorded; else from what the Code host says of it, a conflict, else red Pull checks, else a request for changes. A pull request neither tells is unknown.
export function pullCause(card: PullAsk): Cause {
	const back = card.back === undefined ? 'unknown' : cardCause(card.back);
	if (back !== 'unknown') return back;
	if (card.failed !== undefined && card.failed.cause !== 'unknown') return card.failed.cause;
	if (card.open?.conflict === true) return 'conflict';
	if (card.open?.checks === 'red') return 'pullChecks';
	if (card.open?.changes === true) return 'changes';
	return 'unknown';
}

// What is the person's move: each Feature in Waiting on you, each pull request that asks for more than a review, and each item with the Go that a run will not build. An item that is there for one reason already is counted once.
export interface YourMove<W, P> {
	readonly waiting: readonly W[];
	readonly pulls: readonly P[];
	readonly unbuilt: readonly NotBuilding[];
	// undefined while the page has read nothing of what waits and holds none of it
	readonly count: number | undefined;
}
export function yourMoveOf<W extends { readonly id: string }, P extends PullAsk & { id: string }>(
	all: {
		readonly waiting: readonly W[];
		readonly waitingRead: boolean;
		readonly pull: readonly P[];
	},
	// the items a run will not build, and whether the lists of what waits are known at all
	lists: { readonly known: boolean; readonly notBuilding: readonly NotBuilding[] }
): YourMove<W, P> {
	const pulls = all.pull.filter(asksOfYou);
	const held = new Set([...all.waiting, ...pulls].map((c) => c.id));
	const unbuilt = lists.notBuilding.filter((item) => !held.has(item.id));
	const count = all.waiting.length + pulls.length + unbuilt.length;
	return {
		waiting: all.waiting,
		pulls,
		unbuilt,
		count: (lists.known && all.waitingRead) || count > 0 ? count : undefined
	};
}

// The groups, in the wall's order: Your move, then the Standings, what moves first
export const WALL_GROUPS = ['yours', 'building', 'pull', 'queue', 'shelf', 'merged'] as const;
export type WallGroupKey = (typeof WALL_GROUPS)[number];

// The group a `?group=` names; null for none, or one the wall does not have
export const wallGroupOf = (raw: string | null): WallGroupKey | null =>
	WALL_GROUPS.find((key) => key === raw) ?? null;

const GROUP_NAMES: Readonly<Record<WallGroupKey, string>> = {
	yours: 'Your move',
	building: STATE_WORDS.building,
	pull: 'Pull request',
	queue: STATE_WORDS.queue,
	shelf: STATE_WORDS.shelf,
	merged: STATE_WORDS.merged
};

// The most windows a quiet group shows before the rest are a count; Your move and Building show every one
export const WINDOWS_SHOWN = 12;
const SHOWS_ALL: ReadonlySet<WallGroupKey> = new Set(['yours', 'building']);

// The Tickets built of a Feature
export interface Built {
	readonly built: number;
	readonly total: number;
}

// One Feature on the wall
export interface WallWindow {
	// empty for a build whose Feature the run has not named yet
	readonly id: string;
	readonly title: string | null;
	// where it stands, in words
	readonly state: string;
	// more of why, where a sentence says it: why a run will not build it
	readonly why?: string;
	// the Tickets built, on a building Feature whose Tickets are planned
	readonly built?: Built;
	// on a Feature in Your move: its Cause's label, and the name of the Cause family Today lists it under
	readonly cause?: string;
	readonly family?: string;
	// on a pull request: nothing is left but the person's review and merge
	readonly ready?: true;
	// on a pull request: the Code host has not said how it stands
	readonly unread?: true;
	// the repo it lives or builds in, where that is not the one the page started in
	readonly repo?: string;
}

export interface WallGroup {
	readonly key: WallGroupKey;
	readonly name: string;
	// every Feature in it, those not shown and those the Tracker left out included; null while it is not known
	readonly count: number | null;
	// why the count is not known: not read yet, or a Tracker or Code host that cannot say
	readonly missing: 'unread' | 'cannot' | null;
	// why it may hold Features the page has none of: `missing`, and in Your move also a list of who waits that is not read, though failed builds give it a count
	readonly lacks: 'unread' | 'cannot' | null;
	// every Feature of it the page holds, in the group's order
	readonly windows: readonly WallWindow[];
	// how many of them the wall shows
	readonly shown: number;
	// the person rarely needs it, so a phone shows its name and its count and no window
	readonly quiet: boolean;
}

export interface Wall {
	readonly groups: readonly WallGroup[];
	// the Your move count, as Today says it; undefined while it is not known
	readonly moves: number | undefined;
	// what Your move may lack, in words: who waits on the person, where the Tracker cannot list them, and the items with the Go that no run will build, where they could not all be listed; null where nothing is left out
	readonly gap: string | null;
	// whether every list was read whole and no Feature is in any of them
	readonly none: boolean;
}

interface Placed {
	readonly id: string;
	readonly title?: string;
}

// The Features as the page reads them (`features` in src/ui.ts), as far as the wall needs them
export interface WallFeatures {
	readonly waiting: readonly (Placed & WaitingAsk)[];
	readonly waitingRead: boolean;
	// the Tracker cannot say who waits
	readonly trackerCannotList: boolean;
	readonly building: readonly (Placed & { readonly progress: Built | null })[];
	readonly pull: readonly (Placed & PullAsk)[];
	readonly queue:
		readonly (Placed & { readonly place?: number; readonly retry?: object })[] | undefined;
	readonly shelf: readonly Placed[] | undefined;
	readonly shelfTotal: number;
	readonly shelfCannotList: boolean;
	readonly merged: readonly Placed[] | 'unavailable' | 'unread';
}

// The order of Your move: Today's Cause families, each in the order of its Causes
const CAUSE_ORDER: readonly Cause[] = CAUSE_FAMILIES.flatMap((f) => f.causes);

const builtWords = ({ built, total }: Built) =>
	`${String(built)} of ${String(total)} ${total === 1 ? 'Ticket' : 'Tickets'} built`;

function pullWords(open: PullAsk['open']): string {
	if (open === undefined) return `${GROUP_NAMES.pull}, ${PULL_NOT_READ}`;
	if (open.draft === undefined) return GROUP_NAMES.pull;
	return `${GROUP_NAMES.pull}, ${open.draft ? 'draft' : 'published'}`;
}

const queueWords = (place: number | undefined, retry: boolean) => {
	if (retry) return `${GROUP_NAMES.queue}, Nightjar tries it again by itself`;
	return place === undefined ? GROUP_NAMES.queue : `${GROUP_NAMES.queue}, number ${String(place)}`;
};

// What the wall says where the Tracker has no list of who waits
const WAITING_CANNOT = 'The list of what waits on you is not available from this Tracker.';

const familyOf = (cause: Cause) => CAUSE_FAMILIES.find((f) => f.causes.includes(cause))?.name;

// The wall of the Features the page holds. `notBuilding` are the items with the Go that a run will not build, each a window in Your move, as Today counts each a row there, and `gap` says what that list leaves out, which the wall's own `gap` says with what else Your move may lack. `repoOf` names the repo of a Feature outside the one the page started in; undefined for one in it.
export function wallOf(
	all: WallFeatures,
	lists: {
		readonly known: boolean;
		readonly notBuilding: readonly NotBuilding[];
		readonly gap: string | null;
	},
	repoOf: (id: string) => string | undefined = () => undefined
): Wall {
	const windowOf = (
		card: Placed,
		state: string,
		more: Omit<Partial<WallWindow>, 'state'> = {}
	): WallWindow => {
		const repo = repoOf(card.id);
		return {
			id: card.id,
			title: card.title === undefined || card.title === '' ? null : card.title,
			state,
			...(repo === undefined ? {} : { repo }),
			...more
		};
	};
	const yours = yourMoveOf(all, lists);
	const asked = [
		...yours.waiting.map((card) => ({ card, cause: cardCause(card) })),
		...yours.pulls.map((card) => ({ card, cause: pullCause(card) }))
	].sort((a, b) => CAUSE_ORDER.indexOf(a.cause) - CAUSE_ORDER.indexOf(b.cause));
	const moves: WallWindow[] = [
		...asked.map(({ card, cause }) => {
			const { label } = causeWords(cause);
			const family = familyOf(cause);
			return windowOf(card, `${GROUP_NAMES.yours}: ${label}`, {
				cause: label,
				...(family === undefined ? {} : { family })
			});
		}),
		...yours.unbuilt.map((item) =>
			windowOf(item, `${GROUP_NAMES.yours}: ${NOT_BUILDING}`, {
				why: item.why,
				cause: NOT_BUILDING,
				family: NOT_BUILDING
			})
		)
	];
	const taken = new Set(moves.map((w) => w.id));
	// the Features of a Standing that are not in Your move
	const rest = <C extends Placed>(cards: readonly C[]) => cards.filter((c) => !taken.has(c.id));

	const group = (
		key: WallGroupKey,
		windows: readonly WallWindow[],
		missing: WallGroup['missing'] = null,
		// those the Tracker counts and does not list
		leftOut = 0,
		lacks = missing
	): WallGroup => ({
		key,
		name: GROUP_NAMES[key],
		count: missing === null ? windows.length + leftOut : null,
		missing,
		lacks,
		windows,
		shown: SHOWS_ALL.has(key) ? windows.length : Math.min(windows.length, WINDOWS_SHOWN),
		quiet: !SHOWS_ALL.has(key)
	});

	const listed = all.shelf ?? [];
	const mergedRead = typeof all.merged === 'string' ? [] : all.merged;
	const mergedMissing =
		all.merged === 'unavailable' ? 'cannot' : all.merged === 'unread' ? 'unread' : null;
	const shelfMissing = all.shelfCannotList
		? 'cannot'
		: !lists.known || all.shelf === undefined
			? 'unread'
			: null;
	const waitingLacks =
		!lists.known || !all.waitingRead ? 'unread' : all.trackerCannotList ? 'cannot' : null;
	const groups = [
		group('yours', moves, yours.count === undefined ? 'unread' : null, 0, waitingLacks),
		group(
			'building',
			rest(all.building).map((c) =>
				c.progress === null
					? windowOf(c, `${GROUP_NAMES.building}, no Ticket planned yet`)
					: windowOf(c, `${GROUP_NAMES.building}, ${builtWords(c.progress)}`, {
							built: { built: c.progress.built, total: c.progress.total }
						})
			)
		),
		group(
			'pull',
			rest(all.pull).map((c) =>
				windowOf(
					c,
					pullWords(c.open),
					// one known only from a Logbook may be merged or closed by now
					c.open === undefined ? { unread: true } : c.answer?.next === 'you' ? { ready: true } : {}
				)
			)
		),
		group(
			'queue',
			rest(all.queue ?? []).map((c) => windowOf(c, queueWords(c.place, c.retry !== undefined))),
			!lists.known || all.queue === undefined ? 'unread' : null
		),
		group(
			'shelf',
			rest(listed).map((c) => windowOf(c, `${GROUP_NAMES.shelf}, no Go yet`)),
			shelfMissing,
			Math.max(0, all.shelfTotal - listed.length)
		),
		group(
			'merged',
			rest(mergedRead).map((c) => windowOf(c, GROUP_NAMES.merged)),
			mergedMissing
		)
	];
	const gaps = [
		...(waitingLacks === 'cannot' ? [WAITING_CANNOT] : []),
		...(lists.gap === null ? [] : [lists.gap])
	];
	return {
		groups,
		moves: yours.count,
		gap: gaps.length === 0 ? null : gaps.join(' '),
		none: gaps.length === 0 && groups.every((g) => (g.count ?? 0) === 0 && g.missing !== 'unread')
	};
}

// The Features of Your move in the order they open once this one is settled: those after it in the list, then those before it. One that is not in Your move, as it left by itself, is followed by all of them from the first.
export function opensAfter(wall: Wall, id: string): readonly string[] {
	const ids = windowsIn(wall, 'yours')
		.map((w) => w.id)
		.filter((other) => other !== '');
	const at = ids.indexOf(id);
	return at === -1 ? ids : [...ids.slice(at + 1), ...ids.slice(0, at)];
}

// The tabs of the open Feature, in their order: what it asks of the person (`yours`), then its Logbook's
export const FEATURE_TABS = ['yours', 'summary', 'map', 'entries', 'details'] as const;
export type FeatureTab = (typeof FEATURE_TABS)[number];

// The tab a link to this Feature names: none for one in Your move, the one with a Cause, which opens on what it asks. Any other names its Summary, so one that enters Your move while it is open stays there.
export const firstTabOf = (w: WallWindow): FeatureTab | null =>
	w.cause === undefined ? 'summary' : null;

// What an address of the factory asks for: the group to list, the Feature to open and the words to find, each null where it names none
export interface FactoryAsk {
	readonly group: WallGroupKey | null;
	readonly feature: string | null;
	// the repo that Feature is built in, where it is not the one the page started in: once the Feature leaves the Tracker's lists, as a merged one does, only its address still says so
	readonly repo: string | null;
	// the open Feature's tab, and the place in it to go to, by its id: a Build among the Entries (`build-2`), or the part, Review round or Review fix that is open on the Map (`part-3`)
	readonly tab: FeatureTab | null;
	readonly part: string | null;
	// the Session open in the Feature, by its id, where the tabs were; the tab and the part are where the person came from
	readonly session: string | null;
	readonly find: string | null;
	// the Features just settled, none of which opens by itself: a read of the Tracker from before the Go still has them in Your move
	readonly after: readonly string[];
}

// Longer than any Tracker's id, and than any title a person types to find it
const ASK_MAX = 200;
const wordsIn = (raw: string | null): string | null => {
	const words = (raw ?? '').trim();
	return words === '' || words.length > ASK_MAX ? null : words;
};
export const factoryAsk = (search: URLSearchParams): FactoryAsk => ({
	group: wallGroupOf(search.get('group')),
	feature: wordsIn(search.get('feature')),
	repo: wordsIn(search.get('repo')),
	tab: FEATURE_TABS.find((name) => name === search.get('tab')) ?? null,
	part: /^[a-z][a-z0-9-]{0,60}$/.exec(search.get('part') ?? '')?.[0] ?? null,
	// one that is no Session's id is kept, so the page says that it names none
	session: wordsIn(search.get('session')),
	find: wordsIn(search.get('find')),
	after: search
		.getAll('after')
		.map(wordsIn)
		.filter((id) => id !== null)
});

// The query that asks for it, which `factoryAsk` reads back. `line` is the chosen line of the open Session (`call-3`), which the page's script alone reads: the server draws every line.
export function askQuery(ask: Partial<FactoryAsk> & { readonly line?: string | null }): string {
	const query = new URLSearchParams();
	const keys = ['group', 'feature', 'repo', 'tab', 'part', 'session', 'line', 'find'] as const;
	for (const key of keys) {
		const value = ask[key];
		if (value != null) query.set(key, value);
	}
	for (const id of ask.after ?? []) query.append('after', id);
	return query.size === 0 ? '' : `?${query.toString()}`;
}

// Where the page stands: the group it lists and the Feature it opens, null for none
export interface FactoryPlace {
	readonly group: WallGroup;
	readonly feature: string | null;
	// the open Feature's window; undefined for an id the page does not know
	readonly window: WallWindow | undefined;
	readonly find: string | null;
	// with none open, the Features just settled that Your move still has. One that has left it is dropped, so it opens again should it come back (Take it back, or another hand-back).
	readonly after: readonly string[];
}

// The place an address asks for. With no group named it is the open Feature's own, else Your move; with no Feature named, the group's first that was not just settled is open.
export function placeOf(wall: Wall, ask: FactoryAsk): FactoryPlace | null {
	const holds = (id: string) => (g: WallGroup) => g.windows.some((w) => w.id === id);
	const own = ask.feature === null ? undefined : wall.groups.find(holds(ask.feature));
	const group =
		ask.group === null ? (own ?? wall.groups[0]) : wall.groups.find((g) => g.key === ask.group);
	if (group === undefined) return null;
	const feature =
		ask.feature ?? group.windows.find((w) => w.id !== '' && !ask.after.includes(w.id))?.id ?? null;
	const window =
		feature === null
			? undefined
			: wall.groups.flatMap((g) => g.windows).find((w) => w.id === feature);
	const waits = new Set(windowsIn(wall, 'yours').map((w) => w.id));
	const after = feature === null ? ask.after.filter((id) => waits.has(id)) : [];
	return { group, feature, window, find: ask.find, after };
}

// Some Features of the list under one name, which a group that stands alone leaves out
export interface ListPart {
	readonly name: string | null;
	readonly rows: readonly WallWindow[];
}

const partsOf = (parts: readonly ListPart[]) => parts.filter((p) => p.rows.length > 0);

const windowsIn = (wall: Wall, key: WallGroupKey) =>
	wall.groups.find((g) => g.key === key)?.windows ?? [];

// What goes on with nothing in Your move: the Features that are building, the pull requests that wait for a review, and those that may, as their state is not read
export const meanwhile = (wall: Wall): readonly ListPart[] =>
	partsOf([
		{ name: 'Building now', rows: windowsIn(wall, 'building') },
		{ name: 'Pull requests ready to read', rows: windowsIn(wall, 'pull').filter((w) => w.ready) },
		{ name: 'Pull requests not read yet', rows: windowsIn(wall, 'pull').filter((w) => w.unread) }
	]);

// The Features of a group as the list shows them: Your move in Today's Cause families, each other group as one part. With nothing in Your move it names what goes on meanwhile.
export function listOf(wall: Wall, key: WallGroupKey): readonly ListPart[] {
	const windows = windowsIn(wall, key);
	if (key !== 'yours') return partsOf([{ name: null, rows: windows }]);
	if (wall.moves === 0) return meanwhile(wall);
	return [...new Set(windows.map((w) => w.family))].map((family) => ({
		name: family ?? null,
		rows: windows.filter((w) => w.family === family)
	}));
}

// The Features of every group whose title holds the words, or whose number starts with them (`518`, `#518`, `o/other#12`), by group in the wall's order
export function findIn(wall: Wall, words: string): readonly ListPart[] {
	const wanted = words.trim().toLowerCase();
	const number = /^#?(\d+)$/.exec(wanted)?.[1];
	const found = (w: WallWindow) =>
		(w.title ?? '').toLowerCase().includes(wanted) ||
		(number === undefined
			? w.id.toLowerCase().includes(wanted)
			: (/\d+$/.exec(w.id)?.[0] ?? '').startsWith(number));
	return partsOf(wall.groups.map((g) => ({ name: g.name, rows: g.windows.filter(found) })));
}

// How many Features of a group the Tracker counts and does not list, so the page has no window for them
export const leftOutOf = ({ count, windows }: WallGroup): number =>
	count === null ? 0 : count - windows.length;

// The groups `findIn` cannot look through whole: a list that is not known, or one the Tracker cut
export const unsearched = (wall: Wall): readonly WallGroup[] =>
	wall.groups.filter((g) => g.lacks !== null || leftOutOf(g) > 0);
