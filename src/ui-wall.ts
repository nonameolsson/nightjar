// The factory's wall (docs/adr/0071): every Feature `nightjar ui` reads as one window in one group, and what is in Your move, which the wall, the run header, the sidebar and Today count by the one rule here. It reads no file and draws nothing. A Standing and a Cause come to it worked out, by the one rule (docs/adr/0024) and the one fold (docs/adr/0030).
import { CAUSE_FAMILIES, causeWords, type Cause } from './cause.js';
import { NOT_BUILDING, type NotBuilding } from './not-building.js';
import type { StandingAnswer } from './standing.js';
import { STATE_WORDS } from './status-note.js';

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

// The most windows a group shows before the rest are a count; Your move and Building show every one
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
}

export interface WallGroup {
	readonly key: WallGroupKey;
	readonly name: string;
	// every Feature in it, those not shown and those the Tracker left out included; null while it is not known
	readonly count: number | null;
	// why the count is not known: not read yet, or a Tracker or Code host that cannot say
	readonly missing: 'unread' | 'cannot' | null;
	// every Feature of it the page holds, in the group's order
	readonly windows: readonly WallWindow[];
	// how many of them the wall shows
	readonly shown: number;
}

export interface Wall {
	readonly groups: readonly WallGroup[];
	// the Your move count, as Today says it; undefined while it is not known
	readonly moves: number | undefined;
	// whether every list was read and no Feature is in any of them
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
	if (open?.draft === undefined) return GROUP_NAMES.pull;
	return `${GROUP_NAMES.pull}, ${open.draft ? 'draft' : 'published'}`;
}

const queueWords = (place: number | undefined, retry: boolean) => {
	if (retry) return `${GROUP_NAMES.queue}, Nightjar tries it again by itself`;
	return place === undefined ? GROUP_NAMES.queue : `${GROUP_NAMES.queue}, number ${String(place)}`;
};

const windowOf = (card: Placed, state: string, more: Omit<Partial<WallWindow>, 'state'> = {}) => ({
	id: card.id,
	title: card.title === undefined || card.title === '' ? null : card.title,
	state,
	...more
});

// The wall of the Features the page holds. `notBuilding` are the items with the Go that a run will not build, each a window in Your move, as Today counts each a row there.
export function wallOf(
	all: WallFeatures,
	lists: { readonly known: boolean; readonly notBuilding: readonly NotBuilding[] }
): Wall {
	const yours = yourMoveOf(all, lists);
	const asked = [
		...yours.waiting.map((card) => ({ card, cause: cardCause(card) })),
		...yours.pulls.map((card) => ({ card, cause: pullCause(card) }))
	].sort((a, b) => CAUSE_ORDER.indexOf(a.cause) - CAUSE_ORDER.indexOf(b.cause));
	const moves: WallWindow[] = [
		...asked.map(({ card, cause }) =>
			windowOf(card, `${GROUP_NAMES.yours}: ${causeWords(cause).label}`)
		),
		...yours.unbuilt.map((item) =>
			windowOf(item, `${GROUP_NAMES.yours}: ${NOT_BUILDING}`, { why: item.why })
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
		leftOut = 0
	): WallGroup => ({
		key,
		name: GROUP_NAMES[key],
		count: missing === null ? windows.length + leftOut : null,
		missing,
		windows,
		shown: SHOWS_ALL.has(key) ? windows.length : Math.min(windows.length, WINDOWS_SHOWN)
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
	const groups = [
		group('yours', moves, yours.count === undefined ? 'unread' : null),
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
			rest(all.pull).map((c) => windowOf(c, pullWords(c.open)))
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
	return {
		groups,
		moves: yours.count,
		none: groups.every((g) => (g.count ?? 0) === 0 && g.missing !== 'unread')
	};
}
