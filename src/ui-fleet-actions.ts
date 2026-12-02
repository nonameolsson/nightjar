// What the Fleet lets the person do to a Build from its row (docs/adr/0017): Retry gives its Feature the Go again, Hand back puts needs a person on it. Each is a Signal write in the person's own name, made only when they press its button, through the Tracker the page holds; the page never assigns, comments or moves a Tracker state (docs/adr/0002).
import type { IncomingHttpHeaders } from 'node:http';
import type { Build, BuildState } from './builds.js';
import type { ItemId } from './tracker.js';
import type { SignalWriter } from './ui-tracker.js';

export const FLEET_ACTIONS = ['retry', 'handBack'] as const;
export type FleetAction = (typeof FLEET_ACTIONS)[number];

export const isFleetAction = (name: string): name is FleetAction =>
	(FLEET_ACTIONS as readonly string[]).includes(name);

// The button's words, and what the row says once the write went through
export const ACTION_WORDS: Readonly<Record<FleetAction, { button: string; done: string }>> = {
	retry: { button: 'Retry', done: 'Go given' },
	handBack: { button: 'Hand back', done: 'Handed back' }
};

// The states of a Build each action is offered on: Retry on one that ended without a draft or by the person's own hand, Hand back on one that is waiting, running, failed or done
const OFFERED: Readonly<Record<FleetAction, readonly BuildState[]>> = {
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
	if (
		OFFERED.retry.includes(build.state) &&
		!context.goes.has(build.feature) &&
		!context.building.has(build.feature)
	)
		actions.push('retry');
	if (OFFERED.handBack.includes(build.state)) actions.push('handBack');
	return actions;
}

// Writes an action's Signals on a Feature, each a call a Tracker makes in the signed-in person's name. The Signal the person asked for goes on first, so a Tracker that refuses it leaves the Feature as it was; then the ones it replaces come off. Retry takes off needs info and needs a person, which a Build that ended leaves on its Feature, as the person would on the Tracker; Hand back takes the Go off, so a Feature that waits in the Queue waits on the person instead of building. A Signal the Feature does not carry is no fault.
export async function performAction(
	writer: SignalWriter,
	action: FleetAction,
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
