// Not building: each open item that carries the Go and that a run will not build, with the reason and the fix in one line. `nightjar doctor` prints the list and Today's Your move shows it, both from `notBuildingOf`, so a person who comes back to nothing built is told why before they ask.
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

// The open items that carry the Go and that a run of `person` will not build. `listed` are the Features assigned to `person` with the Go (`assignedFeatures`), and `skips` why the run skips some of them (`skipsOf`); the rest are read with the Tracker's `carryingGo`, whoever they are assigned to. A Tracker without it lists only the skips, and says so (`cannotSee`).
export async function notBuildingOf(
	deps: { readonly tracker: Pick<Tracker, 'carryingGo'>; readonly person: string },
	listed: readonly Feature[],
	skips: ReadonlyMap<ItemId, string>
): Promise<NotBuildingList> {
	const items: NotBuilding[] = listed.flatMap((f) => {
		const reason = skips.get(f.id);
		return reason === undefined
			? []
			: [{ id: f.id, title: f.title, why: `would be skipped: ${reason}` }];
	});
	const { carryingGo } = deps.tracker;
	if (carryingGo === undefined) return { items: items.sort(byId), cannotSee: true };
	const building = new Set(listed.map((f) => f.id));
	for (const c of await carryingGo.call(deps.tracker)) {
		const { id, title } = c;
		if (c.kind === 'ticket') {
			const owner = c.feature === undefined ? 'its Feature' : `its Feature, ${idMark(c.feature)}`;
			items.push({
				id,
				title,
				why: `the Go is on Ticket ${idMark(id)}; put it on ${owner}`
			});
		} else if (c.assignees.length === 0) {
			items.push({
				id,
				title,
				why: 'carries the Go but is assigned to nobody; assign it to yourself'
			});
		} else if (!c.assignees.some((a) => samePerson(a, deps.person))) {
			items.push({
				id,
				title,
				why: `carries the Go but is assigned to ${c.assignees.map((a) => `@${a}`).join(', ')}; a run of theirs builds it`
			});
		} else if (!building.has(id)) {
			// the person's own, which their run lists unless it has nothing to build
			items.push({
				id,
				title,
				why: 'carries the Go but has no Tickets, so there is nothing to build; give it Tickets'
			});
		}
	}
	return { items: items.sort(byId), cannotSee: false };
}
