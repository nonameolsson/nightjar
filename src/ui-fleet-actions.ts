// What the Fleet lets the person do to a Build from its row (docs/adr/0021): Stop ends a Building Build, Retry gives its Feature the Go again, Hand back puts needs a person on it. Each is made only when they press its button. Retry and Hand back are Signal writes in the person's own name, through the Tracker the page holds; Stop is a request to the run that holds the Build's Slot (src/stop-request.ts), which ends it and puts needs a person on. The page never assigns, comments or moves a Tracker state (docs/adr/0002).
import type { IncomingHttpHeaders } from 'node:http';
import type { Build, BuildState } from './builds.js';
import { readFactory } from './status-reader.js';
import { requestStop } from './stop-request.js';
import type { ItemId } from './tracker.js';
import type { SignalWriter } from './ui-tracker.js';
import { buildViews, running } from './view-text.js';

export const FLEET_ACTIONS = ['stop', 'retry', 'handBack'] as const;
export type FleetAction = (typeof FLEET_ACTIONS)[number];

// the actions that are a Signal write the page makes itself
export type SignalAction = Exclude<FleetAction, 'stop'>;

export const isFleetAction = (name: string): name is FleetAction =>
	(FLEET_ACTIONS as readonly string[]).includes(name);

// The button's words, what the row says once the action went through, and what it says when it did not
export const ACTION_WORDS: Readonly<
	Record<FleetAction, { button: string; done: string; failed: string }>
> = {
	stop: { button: 'Stop', done: 'Stopping', failed: 'Could not stop' },
	retry: { button: 'Retry', done: 'Go given', failed: 'Could not give the Go' },
	handBack: { button: 'Hand back', done: 'Handed back', failed: 'Could not hand back' }
};

// The states of a Build each action is offered on: Stop on one in a Slot (a Build is Building only while its run is alive), Retry on one that ended without a draft or by the person's own hand, Hand back on one that is waiting, running, failed or done
const OFFERED: Readonly<Record<FleetAction, readonly BuildState[]>> = {
	stop: ['building'],
	retry: ['failed', 'handedBack', 'stopped'],
	handBack: ['queued', 'building', 'failed', 'draftOpened']
};

// What the Fleet knows of the Features, beyond the Build itself
export interface ActionContext {
	// the Features that carry the Go, as the Queue holds them
	readonly goes: ReadonlySet<ItemId>;
	// the Features with a Build in a Slot now
	readonly building: ReadonlySet<ItemId>;
}

// The actions offered on a Build's row. Retry only where the Feature has no Go and is not building, so it never starts a second Build beside one that runs or waits.
export function offeredActions(build: Build, context: ActionContext): FleetAction[] {
	const actions: FleetAction[] = [];
	if (OFFERED.stop.includes(build.state)) actions.push('stop');
	if (
		OFFERED.retry.includes(build.state) &&
		!context.goes.has(build.feature) &&
		!context.building.has(build.feature)
	)
		actions.push('retry');
	if (OFFERED.handBack.includes(build.state)) actions.push('handBack');
	return actions;
}

// What the page says of a Signal action its Feature's rows do not offer now
export const NOT_OFFERED =
	'the Feature is not in a state this is offered on now, so nothing changed; the page may be out of date';

// Whether a row of the Feature offers the action now, as the Fleet draws its rows: `builds` are the Builds of every repo the Fleet lists, `goes` the Features that carry the Go. The press names only a Feature, so any of its rows offering the action allows it; a Feature with no Build offers none.
export function stillOffered(
	action: SignalAction,
	feature: ItemId,
	builds: readonly Build[],
	goes: ReadonlySet<ItemId>
): boolean {
	const context: ActionContext = {
		goes,
		building: new Set(builds.filter((b) => b.state === 'building').map((b) => b.feature))
	};
	return builds.some((b) => b.feature === feature && offeredActions(b, context).includes(action));
}

// Writes an action's Signals on a Feature, each a call a Tracker makes in the signed-in person's name. The Signal the person asked for goes on first, so a Tracker that refuses it leaves the Feature as it was; then the ones it replaces come off. Retry takes off needs info and needs a person, which a Build that ended leaves on its Feature, as the person would on the Tracker; Hand back takes the Go off, so a Feature that waits in the Queue waits on the person instead of building. A Signal the Feature does not carry is no fault.
export async function performAction(
	writer: SignalWriter,
	action: SignalAction,
	feature: ItemId
): Promise<void> {
	if (action === 'retry') {
		await writer.addSignal(feature, 'go');
		await writer.removeSignal(feature, 'needsInfo');
		await writer.removeSignal(feature, 'human');
		return;
	}
	await writer.addSignal(feature, 'human');
	await writer.removeSignal(feature, 'go');
}

// What the page says of a Stop that found no Build to end
export const STOP_ENDED = 'the Build ended before the Stop reached it, so nothing changed';

// Whether the live run of the repo at `root` holds the Feature in one of its Slots
function holdsSlot(root: string, feature: ItemId, alive?: (pid: number) => boolean): boolean {
	try {
		const view = readFactory(root, alive === undefined ? {} : { alive });
		return running(view) && buildViews(view).some((b) => b.build.feature === feature);
	} catch {
		return false;
	}
}

export interface StopAnswer {
	readonly status: number;
	readonly body: { readonly ok: boolean; readonly why?: string };
}

// The page's half of a Stop: finds, among `roots`, the repo whose live run holds the Feature in a Slot, asks that run to stop it, and answers with what the run said. A Build that is in no Slot, or that the run says ended meanwhile, is left as it is, and the answer says so.
export async function stopBuild(
	roots: readonly string[],
	feature: ItemId,
	o: { readonly alive?: (pid: number) => boolean; readonly waitMs?: number } = {}
): Promise<StopAnswer> {
	const root = [...new Set(roots)].find((r) => holdsSlot(r, feature, o.alive));
	if (root === undefined) return { status: 409, body: { ok: false, why: STOP_ENDED } };
	const answer = await requestStop(
		root,
		feature,
		o.waitMs === undefined ? {} : { waitMs: o.waitMs }
	);
	if (answer === 'stopping') return { status: 200, body: { ok: true } };
	if (answer === 'notBuilding') return { status: 409, body: { ok: false, why: STOP_ENDED } };
	return {
		status: 504,
		body: { ok: false, why: 'its run did not answer; it may have just ended, or be busy' }
	};
}

// Whether a request names another site than this page: browsers send `Sec-Fetch-Site` and `Origin` on every write, so a page of another site that makes the person's browser post here shows itself by either. A client that sends neither (curl, a spec) is on this machine and no browser the person is signed in on, which the Host check already holds to this machine.
export function fromAnotherSite(headers: IncomingHttpHeaders, port: number): boolean {
	const site = headers['sec-fetch-site'];
	if (site !== undefined && site !== 'same-origin') return true;
	const origin = headers.origin;
	return (
		origin !== undefined &&
		origin !== `http://127.0.0.1:${String(port)}` &&
		origin !== `http://localhost:${String(port)}`
	);
}

// The path a write is posted to: `/fleet/<action>`, the Feature in the query
export const ACTION_PATH = '/fleet/';

// The action a path names; null for any other path
export function actionOf(pathname: string): FleetAction | null {
	if (!pathname.startsWith(ACTION_PATH)) return null;
	const name = pathname.slice(ACTION_PATH.length);
	return isFleetAction(name) ? name : null;
}
