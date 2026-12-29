// The one reader over .factory/ that the live views share: status.json, the session tail and what completed.
// It reads factory.json too, and each building or Completed Feature's Logbook for its Workflow, for the stages a build never runs.
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { logsPath } from './coding-agent.js';
import { buildCost, type BuildCost, type Stage } from './build-cost.js';
import { aliveOf, foldEvery, latestBuilds, type FoldedBuild, type LatestBuild } from './builds.js';
import { conflictWork, latestPullBuilds, type ConflictWork } from './conflict-work.js';
import {
	buildStages,
	neverRun,
	runningStage,
	stopsBuild,
	type BuildStage
} from './build-stages.js';
import { loadConfig, type Config } from './config.js';
import { fileLogbook, type LogbookEntry } from './logbook.js';
import type { ItemId } from './tracker.js';
import {
	builtOn,
	builtOnFeature,
	ledgerPath,
	linesOnFeature,
	medianTicketMs,
	spends,
	type Spent
} from './ledger.js';
import type { Env } from './git.js';
import { lastWeek, type Week, type WeekSource } from './last-week.js';
import { pauseHeld, poolStates, type LoginPause, type PoolLoginState } from './login-pause.js';
import { everyLogbook } from './logbook-reader.js';
import { retryingOf, type Retrying } from './passing-retry.js';
import { stepsEndedIn, type StepEnded } from './step-standing.js';
import { markedText, renderSession } from './session-render.js';
import { draftsOf, type Draft } from './standing.js';
import { unendedBuildOf, type LastBuild } from './stranded.js';
import {
	buildsOf,
	featureStart,
	readStatus,
	statusPath,
	type Building,
	type Event,
	type Status
} from './status.js';

export type Done = Extract<Event, { kind: 'pull' | 'failed' }>;

export interface Completed {
	readonly event: Done;
	// what this build's sessions cost: those after the Feature's previous outcome, up to this one
	readonly costUsd: number;
	// the ledger's built events for this build, counted over the same sessions; absent in a hand-made view
	readonly builtTickets?: number;
	// the same sessions' cost by stage and by model; absent in a hand-made view
	readonly cost?: BuildCost;
	// how each stage of this build went, from the same sessions; absent in a hand-made view
	readonly stages?: readonly BuildStage[];
}

// One busy Slot's build as a view shows it: its own Session tail and what its sessions cost.
export interface BuildView {
	readonly build: Building;
	// the last readable lines of this build's Session's Transcript, oldest first
	readonly tail: readonly string[];
	// the latest Tool call in the end of that Transcript, as the views word it; null with none, and absent in a hand-made view
	readonly lastCall?: string | null;
	// what this build's sessions cost since it started
	readonly costUsd: number;
	// the same cost by stage and by model, and how each stage is going; absent in a hand-made view
	readonly cost?: BuildCost;
	readonly stages?: readonly BuildStage[];
	// how each Step of its Workflow last ended on each Ticket, from its Logbook; absent with no Workflow, and in a hand-made view
	readonly stepsEnded?: readonly StepEnded[];
}

export interface FactoryView {
	readonly status: Status | null;
	// status.json's pid is not alive, whatever `doing` says
	readonly stopped: boolean;
	// the last readable lines of the oldest build's Session's Transcript, oldest first
	readonly tail: readonly string[];
	// one entry per busy Slot, oldest first; absent in a hand-made view, where `buildViews` makes one from `tail` and `featureCostUsd`
	readonly builds?: readonly BuildView[];
	// the pull and failed events in `recent`, oldest first
	readonly completed: readonly Completed[];
	// how each Feature's latest Build stands by the fold (src/builds.ts), from its Logbook, the ledger and the Slots; with `completed` it gives the Feature's History. Absent in a hand-made view
	readonly latest?: ReadonlyMap<ItemId, LatestBuild>;
	// the Conflict work of each Feature's latest pull request (src/conflict-work.ts); a Feature no Conflict fix ran on is left out. Absent in a hand-made view
	readonly conflicts?: ReadonlyMap<ItemId, ConflictWork>;
	// the draft pull requests each Feature's Logbook says its builds opened, which with `completed` give the draft it holds; absent in a hand-made view
	readonly drafts?: ReadonlyMap<ItemId, readonly Draft[]>;
	// the Features whose latest Build on this machine was never let go, and that no live process holds (docs/adr/0024): each with that Build, whose `pushed` is left false, as the page does not look at the branch. The Tracker says which of them are Stranded (`strandedOf`); absent when there is none, and in a hand-made view
	readonly unended?: ReadonlyMap<ItemId, LastBuild>;
	// what the oldest build's sessions cost since it started; 0 when nothing is building
	readonly featureCostUsd: number;
	// how each stage went on the latest run of a Feature the Preflight stopped, which ends in no pull request and no failure and so is in no `completed` run; a Feature stands here until a later Session of it is recorded; absent when none is, and in a hand-made view
	readonly preflightStopped?: ReadonlyMap<ItemId, readonly BuildStage[]>;
	// the Features that wait for their next try after a passing fault (docs/adr/0038), each with the fault's first line, the try that comes and when: the page shows them beside the Queue, not in Your move. Absent when none waits, and in a hand-made view
	readonly retrying?: ReadonlyMap<ItemId, Retrying>;
	// the same cost by stage and by model; absent when nothing is building, and in a hand-made view
	readonly featureCost?: BuildCost;
	// how each stage of the current build is going; absent as the split is
	readonly featureStages?: readonly BuildStage[];
	// Tickets built on the local day
	readonly builtToday: number;
	// the last seven local days; absent in a hand-made view
	readonly week?: Week;
	// the median duration of a recorded Ticket build; null with none recorded; absent in a hand-made view
	readonly medianTicketMs?: number | null;
	// the Pause the Claude login holds (docs/adr/0019), of the login a run that is going uses, else the person's own, and shared by every repo on the login; absent when there is none, it has reset, or a run is going that it does not hold (docs/adr/0075). On a Login pool it is the whole pool's, absent while one of its logins is free or may spend paid overage (docs/adr/0076)
	readonly loginPause?: LoginPause;
	// each login of the Login pool and what it is now, of the run that is going, else of the person's `profiles`; absent with no pool of several
	readonly pool?: readonly PoolLoginState[];
}

export interface ReadOptions {
	readonly alive?: (pid: number) => boolean;
	// how many lines of the session to keep
	readonly tail?: number;
	readonly now?: () => Date;
	// the environment that names the Claude login (`CLAUDE_CONFIG_DIR`, `HOME`) whose Pause is read, as the person's `profile` setting then picks; the process's own by default. A run that is going names its own login in status.json, which is read instead.
	readonly env?: Env;
}

const TAIL_LINES = 20;
// the end of a Transcript is enough for a tail; a line cut at the start of it does not parse and is skipped
const TAIL_BYTES = 256 * 1024;

export function pidAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch (fault) {
		// signalling a process of another user is refused, but it exists
		return fault instanceof Error && 'code' in fault && fault.code === 'EPERM';
	}
}

function readEnd(path: string): string | null {
	let fd: number;
	try {
		fd = openSync(path, 'r');
	} catch {
		return null;
	}
	try {
		const size = fstatSync(fd).size;
		const start = Math.max(0, size - TAIL_BYTES);
		const buffer = Buffer.alloc(size - start);
		readSync(fd, buffer, 0, buffer.length, start);
		return buffer.toString('utf8');
	} finally {
		closeSync(fd);
	}
}

// The end of a Session's Transcript: its last readable lines (a Helper's marked as its own), and the Session's latest Tool call in that stretch, never a Helper's. A Helper's Moves are known by the `Agent` call that started them, so one whose call lies before the stretch read is not marked.
function sessionEnd(
	root: string,
	session: string | null,
	keep: number
): { tail: string[]; lastCall: string | null } {
	if (session === null) return { tail: [], lastCall: null };
	const text = readEnd(join(logsPath(root), `${session}.jsonl`));
	if (text === null) return { tail: [], lastCall: null };
	const lines = renderSession(text.split('\n'));
	return {
		tail: lines.map(markedText).slice(-keep),
		lastCall:
			lines.findLast((line) => line.kind === 'tool' && line.helper === undefined)?.text ?? null
	};
}

const isDone = (event: Event): event is Done => event.kind === 'pull' || event.kind === 'failed';

// The draft pull request a Pull-check fix round's line belongs to: the Feature's latest `pull` event at or before it. A fix round runs after the run that opened the pull request has written its `pull` event, and writes no event of its own, so its line falls after that build's end; with no such event in `recent`, its build is not shown.
function pullOf(done: readonly Done[], line: Spent): Done | undefined {
	return done.findLast(
		(e) => e.kind === 'pull' && e.feature === line.feature && Date.parse(e.at) <= line.at
	);
}

// The faults of status.json's `recent` that no Logbook holds, for the week: a fault that stopped the run before its Feature's Logbook could say so. A Logbook holds one when its Feature's Logbook has a fault entry at or before it with no Build opened since, as the fault entry is written first and the event follows it, in the same Build.
export function faultsNoLogbookHolds(
	books: ReadonlyMap<ItemId, readonly LogbookEntry[]>,
	done: readonly Done[]
): WeekSource['faults'] {
	return done.filter((event) => {
		if (event.kind !== 'failed') return false;
		const at = Date.parse(event.at);
		const entries = books.get(event.feature) ?? [];
		for (let i = entries.length - 1; i >= 0; i--) {
			const e = entries[i];
			if (e === undefined || Date.parse(e.at) > at) continue;
			if (e.kind === 'fault') return false;
			if (e.kind === 'buildStarted') return true;
		}
		return true;
	});
}

// Every Feature's Builds by the fold, for the week, Standing and the Logbook page's standing line. A live process holds a Feature while status.json has a Slot on it and its pid is alive.
function foldedOf(
	books: ReadonlyMap<ItemId, readonly LogbookEntry[]>,
	spent: readonly Spent[],
	status: Status | null,
	stopped: boolean
): Map<ItemId, FoldedBuild[]> {
	const live = status !== null && !stopped && status.doing.kind !== 'off';
	const holding = new Map(
		(live ? buildsOf(status) : []).map((slot) => [slot.feature, aliveOf(slot)] as const)
	);
	return foldEvery(books, spent, holding);
}

// The latest Builds whose run never let the Feature go: each Feature's latest Build by the fold (src/builds.ts) when it was never let go, and whose process is gone. The process is the one its working Signal names, else the one status.json names, which an entry logged before the pid was kept leaves to; a run no process holds is not building, whatever its Logbook last said.
function unendedIn(
	books: ReadonlyMap<ItemId, readonly LogbookEntry[]>,
	spent: readonly Spent[],
	status: Status | null,
	alive: (pid: number) => boolean
): Map<ItemId, LastBuild> {
	const lines = new Map<ItemId, Spent[]>();
	for (const s of spent) lines.set(s.feature, [...(lines.get(s.feature) ?? []), s]);
	const found = new Map<ItemId, LastBuild>();
	for (const [feature, entries] of books) {
		const build = unendedBuildOf(entries, lines.get(feature) ?? []);
		if (build === null) continue;
		const pid = build.pid ?? status?.pid ?? null;
		if (pid !== null && alive(pid)) continue;
		found.set(feature, { ...build, pid, pushed: false });
	}
	return found;
}

// The Features whose latest Build here was never let go, and that no live process holds, read from the repo root's .factory/: the ones the page asks the Tracker about.
export function unendedRuns(
	root: string,
	alive: (pid: number) => boolean = pidAlive
): Map<ItemId, LastBuild> {
	return unendedIn(
		everyLogbook(root),
		spends(ledgerPath(root)),
		readStatus(statusPath(root)),
		alive
	);
}

// The Features whose latest Build here Failed, was Handed back or was Stopped, read from the repo root's .factory/: the ones the Fleet lists until the Tracker shows them closed, so the page asks the Tracker about them.
export function endedFeatures(root: string): ItemId[] {
	const latest = latestBuilds(foldEvery(everyLogbook(root), spends(ledgerPath(root)), new Map()));
	return [...latest]
		.filter(([, b]) => b.state === 'failed' || b.state === 'handedBack' || b.state === 'stopped')
		.map(([feature]) => feature);
}

const conflictsOf = (
	folded: ReadonlyMap<ItemId, readonly FoldedBuild[]>
): Map<ItemId, ConflictWork> =>
	new Map(
		[...folded].flatMap(([feature, builds]) => {
			const work = conflictWork(latestPullBuilds(builds));
			return work === null ? [] : [[feature, work] as const];
		})
	);

// What a view shows, read from the repo root's .factory/ and nothing else.
export function readFactory(root: string, options: ReadOptions = {}): FactoryView {
	const status = readStatus(statusPath(root));
	const now = (options.now ?? (() => new Date()))();
	const alive = options.alive ?? pidAlive;
	const spent = spends(ledgerPath(root));
	const keep = options.tail ?? TAIL_LINES;
	// an older file's `doing` is its one build
	const busy = status === null ? [] : buildsOf(status);
	const never = stagesNeverRun(root);
	const books = everyLogbook(root);
	const builds = busy.map((build): BuildView => {
		// a session recorded the moment the build starts is its own
		const lines = linesOnFeature(spent, build.feature, Date.parse(featureStart(build)) - 1, null);
		const cost = buildCost(lines);
		const end = sessionEnd(root, build.session, keep);
		return {
			build,
			tail: end.tail,
			lastCall: end.lastCall,
			costUsd: cost.usd,
			cost,
			stages: buildStages(lines, {
				end: 'building',
				running: runningStage(build),
				neverRun: never(build.feature, null)
			}),
			...(build.workflow === undefined
				? {}
				: {
						stepsEnded: stepsEndedIn(books.get(build.feature) ?? [], build.workflow.name)
					})
		};
	});
	const done = (status?.recent ?? []).filter(isDone);
	// the oldest build's, which an older reader follows
	const oldest = builds[0];
	const stoppedByPreflight = preflightStopped(spent, done, never);
	const unended = unendedIn(books, spent, status, alive);
	const stopped = status !== null && !alive(status.pid);
	const going = status !== null && !stopped && status.doing.kind !== 'off';
	// a run that is going may be on another login than the person's own, as with --profile, and only a Pause that holds that run says anything of it
	const env = options.env ?? process.env;
	const loginPause = pauseHeld(status, going, env, now);
	const pool = poolStates(status, going, env, now);
	const folded = foldedOf(books, spent, status, stopped);
	const conflicts = conflictsOf(folded);
	const retrying = new Map<ItemId, Retrying>();
	for (const [feature, entries] of books) {
		const waits = retryingOf(entries, now);
		if (waits !== null) retrying.set(feature, waits);
	}
	return {
		status,
		builds,
		...(loginPause === null ? {} : { loginPause }),
		...(pool.length === 0 ? {} : { pool }),
		...(retrying.size === 0 ? {} : { retrying }),
		...(stoppedByPreflight.size === 0 ? {} : { preflightStopped: stoppedByPreflight }),
		latest: latestBuilds(folded),
		...(conflicts.size === 0 ? {} : { conflicts }),
		drafts: new Map([...books].map(([feature, entries]) => [feature, draftsOf(entries)])),
		...(unended.size === 0 ? {} : { unended }),
		featureCostUsd: oldest?.costUsd ?? 0,
		...(oldest?.cost === undefined ? {} : { featureCost: oldest.cost }),
		...(oldest?.stages === undefined ? {} : { featureStages: oldest.stages }),
		medianTicketMs: medianTicketMs(spent),
		builtToday: builtOn(ledgerPath(root), now),
		week: lastWeek(
			{
				sessions: spent,
				builds: [...folded].flatMap(([feature, builds]) =>
					builds.map((b) => ({ feature, state: b.state, endedAt: b.endedAt }))
				),
				faults: faultsNoLogbookHolds(books, done)
			},
			now
		),
		stopped,
		tail: builds[0]?.tail ?? [],
		completed: done.map((event, i) => {
			const before = done.slice(0, i).findLast((e) => e.feature === event.feature);
			const after = before === undefined ? null : Date.parse(before.at);
			const own = [
				...linesOnFeature(spent, event.feature, after, Date.parse(event.at)).filter(
					(s) => s.step !== 'pullChecks'
				),
				...spent.filter((s) => s.step === 'pullChecks' && pullOf(done, s) === event)
			].sort((a, b) => a.at - b.at);
			const cost = buildCost(own);
			return {
				event,
				costUsd: cost.usd,
				builtTickets: builtOnFeature(spent, event.feature, after, Date.parse(event.at)),
				cost,
				stages: buildStages(own, {
					end: event.kind,
					neverRun: never(event.feature, Date.parse(event.at))
				})
			};
		})
	};
}

// The Features whose latest Session is a Preflight that asked questions or said out of reach, each with its stages: that run's lines are those after the Feature's last pull or failure. The run ended with no event of its own, so the Board's cards for a Feature waiting on a person read its bar from here.
function preflightStopped(
	spent: readonly Spent[],
	done: readonly Done[],
	never: (feature: ItemId, upTo: number | null) => ReadonlySet<Stage>
): Map<ItemId, BuildStage[]> {
	const last = new Map<ItemId, Spent>();
	for (const s of spent) last.set(s.feature, s);
	const stopped = new Map<ItemId, BuildStage[]>();
	for (const [feature, line] of last) {
		if (!stopsBuild(line)) continue;
		const before = done.findLast((e) => e.feature === feature);
		const after = before === undefined ? null : Date.parse(before.at);
		const lines = linesOnFeature(spent, feature, after, null);
		stopped.set(feature, buildStages(lines, { end: 'failed', neverRun: never(feature, null) }));
	}
	return stopped;
}

// The stages the repo's factory.json never runs on a Feature's build that ended by `upTo` (null: the build in flight); none when factory.json is missing or does not read, so a stage the build has not got to is not reached.
// The build's Workflow is the one its Logbook's last build started names; with no such entry, the Steps are never run only when no Workflow has one.
function stagesNeverRun(
	root: string
): (feature: ItemId, upTo: number | null) => ReadonlySet<Stage> {
	let config: Config;
	try {
		config = loadConfig(root);
	} catch {
		return () => new Set();
	}
	const logbook = fileLogbook(root);
	const read = new Map<ItemId, readonly LogbookEntry[] | null>();
	return (feature, upTo) => {
		if (!read.has(feature)) read.set(feature, logbook.read(feature));
		const started = (read.get(feature) ?? []).findLast(
			(e) => e.kind === 'buildStarted' && (upTo === null || Date.parse(e.at) <= upTo)
		);
		return neverRun(config, started?.kind === 'buildStarted' ? started.workflow : undefined);
	};
}
