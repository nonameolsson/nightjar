// What the Fleet lets the person do to a Build from its row, and the Session page from its header on the Session's Build (docs/adr/0021): Stop ends a Building Build, Give the Go gives its Feature the Go again, Take over puts needs a person on it. Each is made only when they press its button. Give the Go and Take over are Signal writes in the person's own name, through the Tracker the page holds, and Take over is recorded in the Feature's Logbook too; Stop is a request to the run that holds the Build's Slot (src/stop-request.ts), which ends it and puts needs a person on. The page never assigns, comments or moves a Tracker state (docs/adr/0002).
import type { IncomingHttpHeaders } from 'node:http';
import { basename } from 'node:path';
import { standingBuild, type Build, type BuildState } from './builds.js';
import type { Cause } from './cause.js';
import { lastRepo, ledgerPath } from './ledger.js';
import { fileLogbook } from './logbook.js';
import { inProject, sameRepo } from './repo-line.js';
import type { RecordedRepo } from './repo-record.js';
import { readFactory } from './status-reader.js';
import { requestStop } from './stop-request.js';
import type { Feature, ItemId } from './tracker.js';
import { repoNamed, type SignalWriter } from './ui-tracker.js';
import { buildViews, running } from './view-text.js';

export const FLEET_ACTIONS = ['stop', 'giveGo', 'takeOver'] as const;
export type FleetAction = (typeof FLEET_ACTIONS)[number];

// The path a write is posted to: `/fleet/<action>`, the Feature in the query
export const ACTION_PATH = '/fleet/';

// the actions that are a Signal write the page makes itself
export type SignalAction = Exclude<FleetAction, 'stop'>;

export const isFleetAction = (name: string): name is FleetAction =>
	FLEET_ACTIONS.some((action) => action === name);

// The button's words, what it asks on the first press (each acts only on a second: Stop ends a running Session, Give the Go starts paid work, Take over takes the Go off and needs a person to give it back) and what a screen reader hears with the ask, what the line's result row says while the press is on its way (before the Feature's id), once the action went through, and when it did not
export const ACTION_WORDS: Readonly<
	Record<
		FleetAction,
		{
			button: string;
			ask: string;
			again: string;
			hint: string;
			working: string;
			done: string;
			failed: string;
		}
	>
> = {
	stop: {
		button: 'Stop',
		ask: 'Stop it?',
		again: 'Press again to stop it, Escape to keep it running',
		hint: 'End the running Session and free its Slot',
		working: 'Stopping',
		done: 'Stopping',
		failed: 'Could not stop'
	},
	giveGo: {
		button: 'Give the Go',
		ask: 'Give the Go?',
		again: 'Press again to give the Go, Escape to leave it',
		hint: 'Put the Go on the Feature so Nightjar builds it again',
		working: 'Giving the Go to',
		done: 'Go given',
		failed: 'Could not give the Go'
	},
	takeOver: {
		button: 'Take over',
		ask: 'Take it over?',
		again: 'Press again to take it over, Escape to leave it',
		hint: 'Put needs a person on the Feature and take the Go off, so Nightjar leaves it to you',
		working: 'Taking over',
		done: 'Taken over',
		failed: 'Could not take over'
	}
};

// Why a press went wrong when the page's server answered without saying why, by its answer's status, in words that say what to do next and never the bare number; `0` is no answer at all. It runs in the browser as written, so it reads nothing outside itself.
export function unansweredWhy(status: number): string {
	if (status === 0)
		return 'the page did not answer. Check that nightjar ui still runs in its terminal, then reload the page and press again.';
	if (status === 403)
		return 'the page refused it, as it takes a press only from its own address. Open the address nightjar ui printed and press again.';
	if (status >= 500)
		return 'the page hit a fault. Its terminal says what; reload the page and press again.';
	return 'the page could not take it. Reload the page and press again.';
}

// The states of a Build each action is offered on: Stop on one in a Slot (a Build is Building only while its run is alive), Give the Go on one that ended without a draft, by the person's own hand or by a Pause, Take over on one that is waiting, running, failed or done
const OFFERED: Readonly<Record<FleetAction, readonly BuildState[]>> = {
	stop: ['building'],
	giveGo: ['failed', 'handedBack', 'stopped', 'paused'],
	takeOver: ['queued', 'building', 'failed', 'draftOpened']
};

// What the Fleet knows of the Features, beyond the Build itself
export interface ActionContext {
	// the Features that carry the Go, as the Queue holds them
	readonly goes: ReadonlySet<ItemId>;
	// the Features with a Build in a Slot now
	readonly building: ReadonlySet<ItemId>;
	// the latest Build of each Feature in each repo, the only one that offers an action
	readonly latest: ReadonlySet<Build>;
}

// What a row's Build is among its Feature's: the actions act on the Feature, so only its latest Build offers them, and a Feature already merged offers none
export interface RowContext {
	// the Build is the latest of its Feature in its repo
	readonly latest: boolean;
	// the Feature's pull request merged
	readonly merged: boolean;
	// the Build asked for a merge conflict to be resolved, which the Code host now says is gone: no Go is asked for it
	readonly conflictGone?: boolean;
}

// The actions offered on a Build's row. Give the Go only where the Feature has no Go and is not building, so it never starts a second Build beside one that runs or waits. Neither Give the Go nor Take over is offered on an earlier Build of a Feature, nor on a merged Feature, where they would act on work that is finished.
export function offeredActions(
	build: Build,
	context: ActionContext,
	row: RowContext = { latest: true, merged: false }
): FleetAction[] {
	const actions: FleetAction[] = [];
	if (OFFERED.stop.includes(build.state)) actions.push('stop');
	if (!row.latest || row.merged) return actions;
	if (
		OFFERED.giveGo.includes(build.state) &&
		row.conflictGone !== true &&
		!context.goes.has(build.feature) &&
		!context.building.has(build.feature)
	)
		actions.push('giveGo');
	if (OFFERED.takeOver.includes(build.state)) actions.push('takeOver');
	return actions;
}

// The action a Cause's move names (src/cause.ts), which a line draws as the one to press: Give the Go where the move ends in giving the Go again, Take over where it asks the person to build the Feature themselves; none where the move is work on the pull request or a choice between two
export const CAUSE_ACTION: Readonly<Record<Cause, FleetAction | null>> = {
	question: 'giveGo',
	outOfReach: 'takeOver',
	contract: 'giveGo',
	review: null,
	check: 'giveGo',
	pullChecks: null,
	conflict: 'giveGo',
	changes: null,
	note: null,
	machine: 'giveGo',
	passing: 'giveGo',
	stranded: 'giveGo',
	tripwire: 'giveGo',
	secretFound: 'giveGo',
	unknown: null
};

// The action a line suggests among those it offers: Stop on a Costly Build, whose reason row's move is to stop it now; else the one its Cause's move names; none where it offers that action not, or names none
export function suggestedAction(
	offered: readonly FleetAction[],
	cause: Cause | undefined,
	costly: boolean
): FleetAction | null {
	const named = costly ? 'stop' : cause === undefined ? null : CAUSE_ACTION[cause];
	return named !== null && offered.includes(named) ? named : null;
}

// What Nightjar says of a Signal action its Feature's lines do not offer now, and what the page adds, whose lines may be older than the Fleet
export const NOT_OFFERED_NOW =
	'the Feature is not in a state this is offered on now, so nothing changed';
export const NOT_OFFERED = `${NOT_OFFERED_NOW}; the page may be out of date`;

// One repo the Fleet lists, as much of it as the check of a press reads
export interface ActionRepo {
	readonly builds: readonly Build[];
	// where a Feature stands; null where it is on no Mat, or the page cannot place it
	readonly standingOf: (feature: ItemId) => { readonly standing: string | null };
	// whether a Build asked for a merge conflict the Code host now says is gone; left out, none did
	readonly conflictGone?: (build: Build) => boolean;
}

// Whether the Fleet offers the action on the Feature now, as it draws its lines: `repos` are the repos the Fleet lists, `goes` the Features that carry the Go. Only the latest Build of a Feature in a repo offers an action, and a merged Feature none. The press names only a Feature, so any of its lines offering the action allows it. A Feature with no Build offers none, but Give the Go where it waits on the person (in Waiting on you, or in Pull request) with no Go: the Fleet's notice offers it to undo a Take over that took a Queued line, and with it the Feature's only Build, off the Fleet.
export function stillOffered(
	action: SignalAction,
	feature: ItemId,
	repos: readonly ActionRepo[],
	goes: ReadonlySet<ItemId>
): boolean {
	const { latest, context } = fleetLines(repos, goes);
	if (!latest.some(({ build }) => build.feature === feature))
		return (
			action === 'giveGo' &&
			!goes.has(feature) &&
			repos.some((r) => {
				// needs a person on a Feature with an open pull request stands it in Pull request (ADR 0039)
				const { standing } = r.standingOf(feature);
				return standing === 'waiting' || standing === 'pull';
			})
		);
	return latest.some(
		({ build, repo }) =>
			build.feature === feature && lineActions(build, repo, context).includes(action)
	);
}

// Where a view beside the Fleet offers Give the Go in place: on a Feature that waits on the person, whose pull request asks for it (a conflict, a request for changes: its latest Build opened the draft, so the Fleet has no line for it) or that is on the Shelf, once it carries no Go and holds no Slot. The page's own offer, and never an MCP client's, which stays at `stillOffered`.
export function goOffers(
	repos: readonly ActionRepo[],
	goes: ReadonlySet<ItemId>
): (feature: ItemId) => boolean {
	const { context } = fleetLines(repos, goes);
	return (feature) =>
		!goes.has(feature) &&
		!context.building.has(feature) &&
		repos.some((r) => {
			const { standing } = r.standingOf(feature);
			return standing === 'waiting' || standing === 'pull' || standing === 'shelf';
		});
}

// The latest Build of each Feature among `builds`, those of one repo, as `standingBuild` picks it: a Conflict fix that left a hand-back as it was is passed over, so the actions of that hand-back stay offered
export function newestBuilds(builds: readonly Build[]): Build[] {
	const own = new Map<ItemId, Build[]>();
	for (const b of builds) own.set(b.feature, [...(own.get(b.feature) ?? []), b]);
	return [...own.values()].flatMap(
		(of) => standingBuild([...of].sort((a, b) => a.nth - b.nth)) ?? []
	);
}

// The latest Build of each Feature in each repo, as the Fleet's shelves hold them, and what the Fleet knows of the Features beside them
function fleetLines<R extends ActionRepo>(
	repos: readonly R[],
	goes: ReadonlySet<ItemId>
): { latest: { build: Build; repo: R }[]; context: ActionContext } {
	const builds = repos.flatMap((r) => r.builds);
	const latest = repos.flatMap((r) => newestBuilds(r.builds).map((build) => ({ build, repo: r })));
	const context: ActionContext = {
		goes,
		building: new Set(builds.filter((b) => b.state === 'building').map((b) => b.feature)),
		latest: new Set(latest.map((l) => l.build))
	};
	return { latest, context };
}

// Actions in the order every line and every Session's header draws them, each in a slot of its own so a press lands where the same button stood on the line above: Take over first, then Give the Go or Stop, which no Build offers together (Stop is offered only while it builds, Give the Go only once it ended)
export const inSlots = (actions: readonly FleetAction[]): FleetAction[] =>
	[...actions].sort((x, y) => Number(x !== 'takeOver') - Number(y !== 'takeOver'));

// The actions a Feature's line offers on its latest Build in its repo
const lineActions = (build: Build, repo: ActionRepo, context: ActionContext) =>
	offeredActions(build, context, {
		latest: true,
		merged: repo.standingOf(build.feature).standing === 'merged',
		conflictGone: repo.conflictGone?.(build) === true
	});

// The actions the Fleet offers on the `nth` Build of a Feature in `repo`, one of the `repos` it lists, as the Session page's header offers them: its line's actions where that Build is the Feature's latest in the repo, and none on an earlier Build, nor on a Feature the repo has no such Build of. In the line's order (`inSlots`).
export function buildActions(
	feature: ItemId,
	nth: number,
	repo: ActionRepo,
	repos: readonly ActionRepo[],
	goes: ReadonlySet<ItemId>
): FleetAction[] {
	const { latest, context } = fleetLines(repos, goes);
	const line = latest.find((l) => l.repo === repo && l.build.feature === feature);
	if (line === undefined || line.build.nth !== nth) return [];
	return inSlots(lineActions(line.build, repo, context));
}

// The actions a Feature's lines offer now, in the line's order (`inSlots`), each once where it has a line in more than one repo. `listed` says whether the Fleet draws the line, by its latest Build and its repo.
export function lineOffers<R extends ActionRepo>(
	repos: readonly R[],
	goes: ReadonlySet<ItemId>,
	listed: (build: Build, repo: R) => boolean
): (feature: ItemId) => FleetAction[] {
	const { latest, context } = fleetLines(repos, goes);
	return (feature) => {
		const own = latest.filter((l) => l.build.feature === feature && listed(l.build, l.repo));
		return inSlots([...new Set(own.flatMap((l) => lineActions(l.build, l.repo, context)))]);
	};
}

// Writes an action's Signals on a Feature, each a call a Tracker makes in the signed-in person's name. The Signal the person asked for goes on first, so a Tracker that refuses it leaves the Feature as it was; then the ones it replaces come off. Give the Go takes off needs info and needs a person, which a Build that ended leaves on its Feature, as the person would on the Tracker; Take over takes the Go off, so a Feature that waits in the Queue waits on the person instead of building. A Signal the Feature does not carry is no fault. Take over is then recorded in the Feature's Logbook (`taken`); the Feature is read first, as its body may name its repo, so a Tracker that cannot be read leaves it as it was.
export async function performAction(
	writer: SignalWriter,
	action: SignalAction,
	feature: ItemId,
	taken: TakeOver
): Promise<void> {
	if (action === 'giveGo') {
		await writer.addSignal(feature, 'go');
		await writer.removeSignal(feature, 'needsInfo');
		await writer.removeSignal(feature, 'human');
		return;
	}
	const read = await writer.feature(feature);
	await writer.addSignal(feature, 'human');
	await writer.removeSignal(feature, 'go');
	recordTakeOver({ ...read, id: feature }, taken);
}

// The path Take it back is posted to, which takes back a Go this page gave; a path of its own, as no Fleet line and no MCP client offers it
export const TAKE_BACK_PATH = `${ACTION_PATH}takeBack`;

// What Take it back says on its button and once it went through, and why it is refused when the Feature has left the Queue
export const TAKE_BACK_WORDS = {
	button: 'Take it back',
	done: 'Go taken back',
	failed: 'Could not take the Go back',
	late: 'it is not in the Queue any more, so nothing changed. A build that has started is ended with Stop, on the Fleet'
} as const;

// A Signal a hand-back leaves on its Feature, which Give the Go takes off
export type HandedSignal = 'needsInfo' | 'human';

// Takes back a Go the page gave: the Signals that Go took off go on again first, so the Feature waits on the person as it did, then the Go comes off. In that order, as a Tracker that refuses the first leaves the Feature in the Queue, and never on the Shelf with its question lost.
export async function performTakeBack(
	writer: SignalWriter,
	feature: ItemId,
	carried: readonly HandedSignal[]
): Promise<void> {
	for (const signal of carried) await writer.addSignal(feature, signal);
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

// The repos among `roots` whose Logbooks hold the Feature
const loggedRoots = (roots: readonly string[], feature: ItemId): string[] =>
	[...new Set(roots)].filter((root) => {
		try {
			return fileLogbook(root).read(feature) !== null;
		} catch {
			return false;
		}
	});

// The repos among `roots` whose Logbooks hold a Build of the Feature: the row Give the Go was pressed on is one of those Builds, which has ended by then, so its repo's run is the one to wake. With none that does, the first of `roots`, the Home repo.
export function wakeRoots(roots: readonly string[], feature: ItemId): string[] {
	const found = loggedRoots(roots, feature);
	return found.length > 0 ? found : roots.slice(0, 1);
}

// The Home repo's name: as the runs recorded it, else as its ledger names it, else its folder's
export const homeNameOf = (
	root: string,
	{ repos }: { readonly repos: readonly RecordedRepo[] }
): string =>
	repos.find((r) => r.root === root)?.name ?? lastRepo(ledgerPath(root)) ?? basename(root);

// Who takes a Feature over and when, the Home repo's root and the repos the person's runs build in
export interface TakeOver {
	readonly by: string;
	readonly at: Date;
	readonly home: string;
	readonly repos: readonly RecordedRepo[];
}

// The folders of the repo a Feature builds in: the one its `**Repo:**` line or its id names, else the Home repo. A repo built in from two folders has both (docs/adr/0065). Another repo may hold a Logbook by the same id, as an issue number is a repo's own.
function ownRoots(feature: Feature, { home, repos }: TakeOver): string[] {
	const own = homeNameOf(home, { repos });
	const named = repoNamed(feature).repo;
	const atHome = named === undefined || sameRepo(named, own);
	const full = (atHome ? own : (inProject(named, own) ?? named)).toLowerCase();
	const roots = repos.filter((r) => r.name.toLowerCase() === full).map((r) => r.root);
	return atHome ? [home, ...roots] : roots;
}

// Writes that the person took the Feature over to its Logbook in its own repo, once the Signals are on: they alone read as the hand-back before them, and a Conflict fix would run on the draft (docs/adr/1601). A Feature with no Logbook has no hand-back to tell it from.
function recordTakeOver(feature: Feature, taken: TakeOver): void {
	const { by, at } = taken;
	for (const root of loggedRoots(ownRoots(feature, taken), feature.id)) {
		try {
			fileLogbook(root).write({ kind: 'takenOver', by, at: at.toISOString(), feature: feature.id });
		} catch {
			// the Signals are on the Feature, so it was taken over all the same
		}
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
// `allowHost` is the one extra name `nightjar ui --allow-host` took (docs/adr/0031): a write from `https://<name>` is this page's own.
export function fromAnotherSite(
	headers: IncomingHttpHeaders,
	port: number,
	allowHost?: string
): boolean {
	const site = headers['sec-fetch-site'];
	if (site !== undefined && site !== 'same-origin') return true;
	const origin = headers.origin;
	return (
		origin !== undefined &&
		origin !== `http://127.0.0.1:${String(port)}` &&
		origin !== `http://localhost:${String(port)}` &&
		(allowHost === undefined || origin !== `https://${allowHost}`)
	);
}

// The action a path names; null for any other path
export function actionOf(pathname: string): FleetAction | null {
	if (!pathname.startsWith(ACTION_PATH)) return null;
	const name = pathname.slice(ACTION_PATH.length);
	return isFleetAction(name) ? name : null;
}
