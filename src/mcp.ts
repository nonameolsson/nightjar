// `nightjar mcp`'s tools (docs/adr/0035): what an MCP client, such as Claude Code, may read of this repo's builds and do to them. The reads are the ones `nightjar logbook` and `nightjar diagnose` print; the writes are the page's three (docs/adr/0021), checked the same way, so a client can do no more than the person could press. Nothing here assigns, comments or moves a Tracker state (docs/adr/0002).
import { gatherCaseFile, renderCaseFile } from './case-file.js';
import type { Remote } from './case-file-remote.js';
import { existsSync } from 'node:fs';
import { readBuilds, type Build } from './builds.js';
import type { CodeHost } from './code-host.js';
import type { Env } from './git.js';
import { readLogbook, readSession } from './logbook-reader.js';
import { FEATURE_ID, logbookLines, sessionPrint } from './logbook-command.js';
import type { RecordedRepo } from './repo-record.js';
import { why } from './say.js';
import { readFactory, type FactoryView } from './status-reader.js';
import type { ItemId, Tracker } from './tracker.js';
import {
	ACTION_WORDS,
	newestBuilds,
	NOT_OFFERED_NOW,
	performAction,
	stillOffered,
	type ActionRepo,
	stopBuild,
	wakeRoots,
	type SignalAction
} from './ui-fleet-actions.js';
import { BUILD_STATE_WORDS } from './ui-fleet.js';
import { linksFor } from './ui-links.js';
import { caller } from './ui-tripwire.js';
import { requestWake } from './stop-request.js';
import { dollars, idText, runState } from './view-text.js';

// What a tool answers: text for the model, and the same facts as data where a client wants to read them; `isError` where nothing was read or changed.
export interface ToolAnswer {
	readonly text: string;
	readonly data?: Record<string, unknown>;
	readonly isError?: true;
}

export interface McpDeps {
	// the repo `nightjar mcp` was started in
	readonly root: string;
	readonly env: Env;
	// the Tracker and the Code host, opened on the first tool that needs them; why there are none, where they cannot be made
	readonly remote: () => Promise<Remote>;
	// the other repos the person's runs build in, whose runs a Stop may reach
	readonly repos: () => readonly RecordedRepo[];
	readonly alive?: (pid: number) => boolean;
	// how long a Stop waits for the run to answer; the page's own wait unless a spec passes one
	readonly stopWaitMs?: number;
	// asks the run of a repo to look for work now; the run's own wake file unless a spec passes one
	readonly wake?: (root: string) => void;
	readonly now?: () => Date;
}

const failure = (text: string): ToolAnswer => ({ text, isError: true });

// The folder of this repo and of each other repo the person's runs build in, each once
const rootsOf = (deps: McpDeps): string[] => [
	...new Set([deps.root, ...deps.repos().map((r) => r.root)])
];

// A Feature id as a client gives it, `#` and all, or null where it is none
export function featureOf(given: string): ItemId | null {
	const id = given.trim();
	return FEATURE_ID.test(id) ? id.replace(/^#/, '') : null;
}

const NOT_AN_ID = (given: string) =>
	`${JSON.stringify(given)} is not a Feature id; give one as 42, #42 or PROJ-123.`;

function viewOf(deps: McpDeps): FactoryView {
	return readFactory(
		deps.root,
		deps.alive === undefined ? { env: deps.env } : { alive: deps.alive, env: deps.env }
	);
}

// The latest Build of each Feature, newest first: the Building and Queued ones, then those that ended, by when they began
function latestBuilds(builds: readonly Build[]): Build[] {
	const rank = (b: Build) => (b.state === 'building' ? 0 : b.state === 'queued' ? 1 : 2);
	return newestBuilds(builds).sort(
		(a, b) => rank(a) - rank(b) || (b.startedAt ?? '').localeCompare(a.startedAt ?? '')
	);
}

const RUN_WORDS: Readonly<Record<ReturnType<typeof runState>, string>> = {
	off: 'No run has started in this repo.',
	stopped: 'The run has stopped.',
	idle: 'The run is going and waits for a Feature with the Go.',
	watching: 'The run is going and building.',
	paused: 'The run is going and paused on a usage limit.'
};

// The most Features `status` lists, the latest first
export const STATUS_FEATURES = 20;

function buildLine(b: Build): string {
	const title = b.title === null ? '' : ` ${b.title}`;
	const parts: string[] = [BUILD_STATE_WORDS[b.state]];
	if (b.costUsd > 0) parts.push(dollars(b.costUsd));
	// a Build that waits to run a command does that now, whatever it did last
	if (b.wait !== undefined) parts.push(b.wait.words);
	else if (b.state === 'building' && b.lastStep !== null) parts.push(`now: ${b.lastStep}`);
	if (b.reason !== null) parts.push(b.reason);
	if (b.pullUrl !== null) parts.push(b.pullUrl);
	return `- ${idText(b.feature)}${title}: ${parts.join('; ')}`;
}

// What the run of this repo is doing, each Feature's latest Build, and what waits on the person, from .factory/ alone
export function status(deps: McpDeps): ToolAnswer {
	const view = viewOf(deps);
	const queue = view.status?.queue ?? [];
	const builds = latestBuilds(
		readBuilds(deps.root, view, {
			queue: queue.map((q) => ({ id: q.id, title: q.title })),
			signals: linksFor(deps.root, null).signals
		})
	);
	const shown = builds.slice(0, STATUS_FEATURES);
	const waiting = view.status?.waitingOnYou?.items ?? [];
	const lines = [RUN_WORDS[runState(view)]];
	if (shown.length === 0) lines.push('', 'Nothing was built in this repo on this machine yet.');
	else {
		lines.push('', 'Features, the latest Build of each:', ...shown.map(buildLine));
		if (builds.length > shown.length)
			lines.push(`- and ${String(builds.length - shown.length)} more`);
	}
	if (waiting.length > 0) {
		lines.push(
			'',
			'Waiting on you:',
			...waiting.map((w) => `- ${idText(w.id)} ${w.title}: ${w.why}`)
		);
	}
	return {
		text: lines.join('\n'),
		data: {
			run: runState(view),
			features: shown.map((b) => ({
				feature: b.feature,
				title: b.title,
				state: b.state,
				reason: b.reason,
				costUsd: b.costUsd,
				pullUrl: b.pullUrl,
				startedAt: b.startedAt,
				...(b.wait === undefined ? {} : { wait: b.wait })
			})),
			waitingOnYou: waiting.map((w) => ({ id: w.id, title: w.title, kind: w.kind, why: w.why }))
		}
	};
}

// A Feature's Case file, as `nightjar diagnose` prints it
export async function caseFile(
	deps: McpDeps,
	given: string,
	offline: boolean
): Promise<ToolAnswer> {
	const feature = featureOf(given);
	if (feature === null) return failure(NOT_AN_ID(given));
	const found = await gatherCaseFile({
		root: deps.root,
		feature,
		env: deps.env,
		remote: offline ? { kind: 'offline' } : await deps.remote(),
		...(deps.alive === undefined ? {} : { alive: deps.alive }),
		...(deps.now === undefined ? {} : { now: deps.now })
	});
	if (found === null) return failure(nothingFor(feature));
	return { text: renderCaseFile(found).trimEnd() };
}

const nothingFor = (feature: ItemId) =>
	`Nothing is recorded for Feature ${idText(feature)} in .factory/; nothing was built for it on this machine.`;

// A Feature's Logbook, as `nightjar logbook FEATURE` prints it
export function logbook(deps: McpDeps, given: string): ToolAnswer {
	const feature = featureOf(given);
	if (feature === null) return failure(NOT_AN_ID(given));
	const book = readLogbook(deps.root, feature);
	if (book.items.length === 0) return failure(nothingFor(feature));
	return { text: logbookLines(book, linksFor(deps.root, null).signals).join('\n') };
}

// One Session, as `nightjar logbook --session ID` prints it
export function session(deps: McpDeps, id: string, full: boolean): ToolAnswer {
	const view = /^[\w.-]+$/.test(id) ? readSession(deps.root, id) : null;
	if (view === null) return failure(`No Transcript for Session ${id} in .factory/logs/.`);
	return { text: sessionPrint(view, full).join('\n') };
}

// The repos a Signal action is checked across, as the page's Fleet lists them: this one and each other repo the person's runs build in, with its Builds and the Features its run queues. A Feature reads merged where the Code host says the branch of its latest Build in this repo merged; the Code host reaches this repo alone, so in another repo no Feature reads merged.
async function actionRepos(
	deps: McpDeps,
	feature: ItemId,
	codeHost: CodeHost
): Promise<{ repos: ActionRepo[]; queued: ItemId[] }> {
	const signals = linksFor(deps.root, null).signals;
	const queued: ItemId[] = [];
	const repos: ActionRepo[] = [];
	for (const at of rootsOf(deps)) {
		if (!existsSync(at)) continue;
		let builds: Build[];
		try {
			const view = readFactory(at, {
				env: deps.env,
				...(deps.alive === undefined ? {} : { alive: deps.alive })
			});
			const queue = (view.status?.queue ?? []).map((q) => ({ id: q.id, title: q.title }));
			queued.push(...queue.map((q) => q.id));
			builds = readBuilds(at, view, { queue, signals });
		} catch {
			// a repo that cannot be read offers nothing, as on the Fleet
			continue;
		}
		const branch = newestBuilds(builds).find((b) => b.feature === feature)?.branch ?? null;
		const merged =
			at === deps.root && branch !== null && codeHost.mergedPulls !== undefined
				? (await codeHost.mergedPulls(branch)).length > 0
				: false;
		repos.push({
			builds,
			standingOf: (f) => ({ standing: f === feature && merged ? 'merged' : null })
		});
	}
	return { repos, queued };
}

// Give the Go or Take over, as the page's buttons make them: offered where the page's Fleet offers them now (`stillOffered`, across the same repos), then the same Signal writes in the signed-in person's name
export async function signalAction(
	deps: McpDeps,
	action: SignalAction,
	given: string
): Promise<ToolAnswer> {
	const feature = featureOf(given);
	if (feature === null) return failure(NOT_AN_ID(given));
	const remote = await deps.remote();
	if (remote.kind !== 'hosts')
		return failure(
			`${ACTION_WORDS[action].failed}: no Tracker to write to${remote.kind === 'failed' ? ` (${remote.reason})` : ''}.`
		);
	const tracker: Tracker = remote.tracker;
	let offered: boolean;
	let latest: Build | undefined;
	try {
		const standing = await tracker.standing(feature);
		const { repos, queued } = await actionRepos(deps, feature, remote.codeHost);
		const goes = new Set([...queued, ...(standing.signals.includes('go') ? [feature] : [])]);
		offered = stillOffered(action, feature, repos, goes);
		latest = latestBuilds(repos.flatMap((r) => newestBuilds(r.builds))).find(
			(b) => b.feature === feature
		);
	} catch (fault) {
		return failure(`${ACTION_WORDS[action].failed}: ${why(fault)}`);
	}
	if (!offered) {
		const now = latest === undefined ? 'no Build' : BUILD_STATE_WORDS[latest.state];
		return failure(
			`${ACTION_WORDS[action].failed} ${idText(feature)}: ${NOT_OFFERED_NOW} (its latest Build: ${now}).`
		);
	}
	try {
		await performAction(tracker, action, feature, {
			by: caller(deps.env),
			at: deps.now?.() ?? new Date(),
			home: deps.root,
			repos: deps.repos()
		});
	} catch (fault) {
		return failure(`${ACTION_WORDS[action].failed}: ${why(fault)}`);
	}
	if (action === 'giveGo') {
		// the run that builds the Feature looks for work now, not on its next poll; a wake that fails is no fault, as the run finds the Go then
		for (const root of wakeRoots(rootsOf(deps), feature)) {
			try {
				(deps.wake ?? requestWake)(root);
			} catch {
				// the Go is on the Feature all the same
			}
		}
	}
	return {
		text: `${ACTION_WORDS[action].done}: ${idText(feature)}.`,
		data: { feature, action }
	};
}

// Stop, as the page's button makes it: asks the run that holds the Feature's Build in a Slot, in this repo or another the person's runs build in, to end it
export async function stop(deps: McpDeps, given: string): Promise<ToolAnswer> {
	const feature = featureOf(given);
	if (feature === null) return failure(NOT_AN_ID(given));
	const answer = await stopBuild(rootsOf(deps), feature, {
		...(deps.alive === undefined ? {} : { alive: deps.alive }),
		...(deps.stopWaitMs === undefined ? {} : { waitMs: deps.stopWaitMs })
	});
	if (!answer.body.ok)
		return failure(`${ACTION_WORDS.stop.failed} ${idText(feature)}: ${answer.body.why ?? ''}.`);
	return {
		text: `${ACTION_WORDS.stop.done}: ${idText(feature)}.`,
		data: { feature, action: 'stop' }
	};
}
