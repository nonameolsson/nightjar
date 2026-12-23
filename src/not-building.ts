// Not building: each open item that carries the Go and that a run will not build, with the reason and the fix in one line. `nightjar doctor` prints the list and Today's Your move shows it, both from `notBuildingOf`, so a person who comes back to nothing built is told why before they ask.
import { ticketGosOf, type GoMove, type GoReader } from './go-move.js';
import { manyRepos, skipWhy, type RepoReach } from './repo-line.js';
import type { Feature, ItemId, Tracker } from './tracker.js';
import { idMark } from './view-text.js';

// The heading of the list, in `doctor` and on Today.
export const NOT_BUILDING = 'Not building';

// One item carrying the Go that a run will not build.
export interface NotBuilding {
	readonly id: ItemId;
	readonly title: string;
	// the reason and the fix, as a sentence that follows the item's id and title
	readonly why: string;
}

// The items a run will not build, and whether the Tracker left some unseen.
export interface NotBuildingList {
	readonly items: readonly NotBuilding[];
	// true when the Tracker has no `carryingGo`, so an item that is not assigned to the person is not listed
	readonly cannotSee: boolean;
}

// What `notBuildingOf` reads: the list, and beside it the Gos on Tickets that a run moves to their Features by itself, which ask nothing of the person.
export interface GoPlan extends NotBuildingList {
	readonly moves: readonly GoMove[];
}

// What `notBuildingOf` reads with.
export interface NotBuildingDeps {
	readonly tracker: Pick<Tracker, 'carryingGo'> & GoReader;
	readonly person: string;
	// why a run would hand a Feature back as it takes it, null when it would build it (`handBackWhy` in src/claim.ts); left out, no Feature is checked
	readonly handBack?: ((feature: Feature) => Promise<string | null>) | undefined;
}

// The item and its reason as one line: `#40 Title: reason`.
export const notBuildingLine = (item: NotBuilding): string =>
	`${idMark(item.id)} ${item.title}: ${item.why}`;

// What is said of a Tracker that cannot list the Go-carrying items the person is not assigned.
export const cannotSeeLine = (person: string): string =>
	`this Tracker cannot list the items that carry the Go and are not assigned to ${person}, so none of those is named here`;

// Why the run skips each of `features`, by its id, as `deps.reach` says; none for a Feature it keeps. The Features it holds now are `features` and `building`, the bodies of those in a Slot, which a claim took out of the Queue: one that names another repo keeps Features with no line waiting until its build ends.
export function skipsOf(
	deps: { readonly reach?: (() => RepoReach) | undefined },
	features: readonly { readonly id: ItemId; readonly body: string }[],
	building: readonly string[] = []
): Map<ItemId, string> {
	const reach = deps.reach?.() ?? null;
	const many = reach !== null && manyRepos(reach, [...features.map((f) => f.body), ...building]);
	const skips = new Map<ItemId, string>();
	for (const f of features) {
		const reason = skipWhy(f.body, reach, many);
		if (reason !== null) skips.set(f.id, reason);
	}
	return skips;
}

const samePerson = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const byId = (a: NotBuilding, b: NotBuilding) => a.id.localeCompare(b.id, 'en', { numeric: true });

// Whose an item is, with the fix, when it is not `person`'s; null when it is theirs.
function notTheirs(assignees: readonly string[], person: string): string | null {
	if (assignees.length === 0) return 'is assigned to nobody; assign it to yourself';
	if (assignees.some((a) => samePerson(a, person))) return null;
	return `is assigned to ${assignees.map((a) => `@${a}`).join(', ')}; a run of theirs builds it`;
}

// The open items that carry the Go and that a run of `person` will not build, and the Gos on Tickets it would move. `listed` are the Features assigned to `person` with the Go (`assignedFeatures`), `skips` why the run skips some of them (`skipsOf`), and `deps.handBack` why it would hand one of the others back as it takes it; the rest are read with the Tracker's `carryingGo`, whoever they are assigned to. A Tracker without it lists only the person's own, and says so (`cannotSee`).
export async function notBuildingOf(
	deps: NotBuildingDeps,
	listed: readonly Feature[],
	skips: ReadonlyMap<ItemId, string>
): Promise<GoPlan> {
	const items: NotBuilding[] = [];
	const add = (item: { readonly id: ItemId; readonly title: string }, why: string) =>
		items.push({ id: item.id, title: item.title, why });
	for (const f of listed) {
		const skipped = skips.get(f.id);
		if (skipped !== undefined) {
			add(f, `would be skipped: ${skipped}`);
			continue;
		}
		const back = (await deps.handBack?.(f)) ?? null;
		if (back !== null) add(f, `would be handed back: ${back}`);
	}
	const { carryingGo } = deps.tracker;
	if (carryingGo === undefined) return { items: items.sort(byId), cannotSee: true, moves: [] };
	const own = new Set(listed.map((f) => f.id));
	const carriers = await carryingGo.call(deps.tracker);
	const { moves, left } = await ticketGosOf(deps.tracker, carriers);
	for (const { ticket, feature, why } of left) {
		const fix =
			feature === undefined
				? 'take it off and give it to a Feature'
				: `put it on its Feature, ${idMark(feature)}`;
		add(
			ticket,
			`the Go is on Ticket ${idMark(ticket.id)}; ${fix} (a run does not move it: ${why})`
		);
	}
	for (const c of carriers) {
		if (c.kind === 'ticket') continue;
		const whose = notTheirs(c.assignees, deps.person);
		if (whose !== null) add(c, `carries the Go but ${whose}`);
		// the person's own, which their run lists unless it has nothing to build
		else if (!own.has(c.id))
			add(c, 'carries the Go but has no Tickets, so there is nothing to build; give it Tickets');
	}
	// a Feature that carries no Go yet but is about to, which a run of the person builds only when it is theirs and passes the claim
	for (const m of moves) {
		if (m.already || m.assignees === null || items.some((i) => i.id === m.feature.id)) continue;
		const once = `will carry the Go once it moves here from Ticket ${idMark(m.ticket.id)}, but`;
		const whose = notTheirs(m.assignees, deps.person);
		const back = whose === null ? ((await deps.handBack?.(m.feature)) ?? null) : null;
		if (whose !== null) add(m.feature, `${once} ${whose}`);
		else if (back !== null) add(m.feature, `${once} would be handed back: ${back}`);
	}
	return { items: items.sort(byId), cannotSee: false, moves };
}
