// What `nightjar ui` reads of the Code host for the Pull request and Merged Standings (docs/adr/0014): Nightjar's own open pull requests, read-only, whether a pull request that left that list merged, and the picks on the questions a hand-back holds the Go for (docs/adr/0066). The answers are kept in .factory/pulls.json, so a merged pull request is asked about once and the page still knows it after a restart. Git's test merges of the open ones are kept there too, so the page can draw a Merge order with no run going.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { conflictsHandedOver, featureOfBody } from './build.js';
import {
	nightjarPulls,
	type CodeHost,
	type ConflictState,
	type NightjarDraft,
	type OpenPull
} from './code-host.js';
import { newRequest } from './feedback-round.js';
import { everyLogbook } from './logbook-reader.js';
import { pullOfUrl } from './measures-cache.js';
import { hasTrailer, markPublishable, publishedByNightjar, publishMarkOf } from './publish.js';
import type { TestMergesOf } from './queue.js';
import { why } from './say.js';
import { MERGED_DAYS, draftOf, draftsOf, type History, type PullFact } from './standing.js';
import { handedSteps } from './step-ticks.js';
import { personsOf } from './step-words.js';
import type { PullBranch } from './test-merges.js';
import { TRACKER_EVERY_MS } from './ui-tracker.js';

// The Code host as the page holds it for this: reads only. `nightjarDrafts` says which open pull requests are drafts, how their Pull checks stand and whether they conflict; `conflicts` says the last of one it leaves out, as a person marked it ready; `pullState` says whether one that left the open list merged; `questions` which of the person's issues have a pick.
export type CodeHostReader = Pick<
	CodeHost,
	'openPulls' | 'pullState' | 'nightjarDrafts' | 'conflicts' | 'branchPrefixes' | 'questions'
>;

export const pullsPath = (root: string) => join(root, '.factory', 'pulls.json');

const OpenSchema = z.object({
	url: z.string(),
	id: z.number(),
	// the Feature its body names
	feature: z.string().optional(),
	// its title, which Nightjar sets to its Feature's: the page names the Feature by it once the Tracker no longer lists it
	title: z.string().optional(),
	// its Feature was on the person's Tracker lists when the page saw it open: the repo holds every Nightjar user's pull requests, and only these are the person's to show once merged
	mine: z.literal(true).optional(),
	// absent when the Code host cannot say
	draft: z.boolean().optional(),
	openedAt: z.string().optional(),
	checks: z.enum(['green', 'red', 'running']).optional(),
	// while they are red: the Pull checks that failed on `head`
	failed: z.array(z.object({ check: z.string(), job: z.string(), step: z.string() })).optional(),
	// while they are red: whether the head commit is Nightjar's, as its message carries a `Factory-` trailer; absent when the Code host does not list that commit by its id
	nightjarHead: z.boolean().optional(),
	// whether it conflicts with its base; absent when the Code host cannot say
	conflict: z.boolean().optional(),
	// its head branch, kept where it conflicts, as the drawer names the branch to merge the base into
	branch: z.string().optional(),
	// it conflicts, and a Conflict fix may still take it: no person has engaged, and that pass has not handed it to one. Whether the repo runs Conflict fixes is its `conflicts` setting.
	fixable: z.literal(true).optional(),
	// the commit its head branch points at: the Feature page compares it with the one the hand-back recorded
	head: z.string().optional(),
	// a trusted request for changes since the branch's last Feedback round
	changes: z.literal(true).optional(),
	// a draft Publish could take out of draft: its body says the Feature was complete and the last Review approved, no person has engaged, and neither its Pull checks nor a conflict stand in the way. Whether a watching run publishes is the repo's `publish` setting.
	publish: z.literal(true).optional(),
	// of the questions its Feature's hand-back waits on, those the Code host shows a pick on
	picked: z.array(z.string()).optional()
});

const FilesSchema = z.array(z.string()).readonly();

// What git's test merges last answered of the open pull requests (`testMerges` in src/test-merges.ts), or its fault and when
const MergesSchema = z.discriminatedUnion('kind', [
	z.object({
		kind: z.literal('merges'),
		tips: z.object({ base: z.string(), branches: z.record(z.string(), z.string()) }),
		pulls: z
			.array(
				z.object({
					number: z.number(),
					branch: z.string(),
					conflicts: FilesSchema,
					unclean: z.boolean().optional()
				})
			)
			.readonly(),
		clashes: z
			.array(z.object({ pulls: z.tuple([z.number(), z.number()]).readonly(), files: FilesSchema }))
			.readonly(),
		unread: z.array(z.number()).readonly()
	}),
	z.object({ kind: z.literal('fault'), reason: z.string(), at: z.string() })
]);

const CacheSchema = z.object({
	// when the open list was last read
	readAt: z.string(),
	open: z.array(OpenSchema),
	// pull requests the page knew that are not open now, whose state a read has not answered yet
	unsettled: z.array(
		z.object({
			url: z.string(),
			feature: z.string().optional(),
			title: z.string().optional(),
			mine: z.literal(true).optional()
		})
	),
	// the answered ones, by url: merged (when) or closed without merging; `mine` as above, and true of every one a Logbook on this machine shows opened
	settled: z.record(
		z.string(),
		z.object({
			feature: z.string().optional(),
			// as above; empty once a read found none, so a pull request settled before titles were kept is asked once
			title: z.string().optional(),
			mine: z.literal(true).optional(),
			state: z.enum(['merged', 'closed']),
			at: z.string()
		})
	),
	// why the last read failed, and when; the lists above are those of the last read that went well
	fault: z.object({ at: z.string(), why: z.string() }).optional(),
	// absent with fewer than two open pull requests, and where the page runs no test merges
	merges: MergesSchema.optional()
});

export type OpenFact = z.infer<typeof OpenSchema>;
export type PullsCache = z.infer<typeof CacheSchema>;

// The file, or null when it is missing or does not parse.
export function readPulls(path: string): PullsCache | null {
	try {
		const parsed = CacheSchema.safeParse(JSON.parse(readFileSync(path, 'utf8')));
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

function writePulls(path: string, cache: PullsCache): void {
	mkdirSync(dirname(path), { recursive: true });
	const temp = `${path}.${String(process.pid)}.tmp`;
	writeFileSync(temp, `${JSON.stringify(cache, null, '\t')}\n`);
	renameSync(temp, path);
}

// The Pull checks of an open pull request: red when one failed, running while one has not finished, green when it has some and all passed; none known when the Code host registered none.
export function checksOf(d: NightjarDraft): OpenFact['checks'] {
	if (d.checks.failed.length > 0) return 'red';
	if (d.checks.pending) return 'running';
	return (d.checkCount ?? 0) > 0 ? 'green' : undefined;
}

// What the page keeps of whether a pull request on `branch` conflicts: nothing while the Code host cannot say.
const conflictFact = (
	said: ConflictState | undefined,
	branch: string
): Pick<OpenFact, 'conflict' | 'branch'> =>
	said === 'yes' ? { conflict: true, branch } : said === 'no' ? { conflict: false } : {};

// What the page keeps of red Pull checks. The head commit is found by its id, never by its place: Azure Repos' commits are sorted by time, which a rebase makes the same for all of them.
const failedFact = (p: OpenPull, d: NightjarDraft): Pick<OpenFact, 'failed' | 'nightjarHead'> => {
	const head = p.commits.find((c) => c.id !== undefined && c.id === d.headCommit);
	return {
		failed: d.checks.failed.map(({ check, job, step }) => ({ check, job, step })),
		...(head === undefined ? {} : { nightjarHead: hasTrailer(head.message) })
	};
};

// One open pull request as the page keeps it. `drafts` is undefined when the Code host cannot list drafts: the pull request's kind and checks are then unknown. A pull request that is no draft of Nightjar's, and that Nightjar did not publish, is one a person published.
function openFact(p: OpenPull, drafts: readonly NightjarDraft[] | undefined): OpenFact {
	const d = drafts?.find((x) => x.pull.id === p.pull.id);
	const feature = featureOfBody(p.body);
	const checks = d === undefined ? undefined : checksOf(d);
	// a draft whose Publish is yet to come
	const publish =
		d !== undefined &&
		!publishedByNightjar(d.body) &&
		markPublishable(publishMarkOf(d.body)) &&
		!d.personEngaged &&
		checks !== 'red' &&
		d.conflicts !== 'yes';
	return {
		url: p.pull.url,
		id: p.pull.id,
		...(feature === undefined ? {} : { feature }),
		...(p.title === undefined || p.title === '' ? {} : { title: p.title }),
		...(drafts === undefined ? {} : { draft: d !== undefined && !publishedByNightjar(d.body) }),
		...(d?.openedAt === undefined ? {} : { openedAt: d.openedAt }),
		...(checks === undefined ? {} : { checks }),
		...(d === undefined || checks !== 'red' ? {} : failedFact(p, d)),
		...conflictFact(d?.conflicts, p.branch),
		...(d?.conflicts === 'yes' && !d.personEngaged && !conflictsHandedOver(d.body)
			? { fixable: true as const }
			: {}),
		...(d === undefined || d.headCommit === '' ? {} : { head: d.headCommit }),
		...(newRequest(p) === null ? {} : { changes: true as const }),
		...(publish ? { publish: true as const } : {})
	};
}

// The latest pull request each Feature's Logbook shows opened, by url, with its Feature: the ones whose merge this machine can know.
export function loggedPulls(root: string): Map<string, string> {
	const found = new Map<string, string>();
	for (const [feature, entries] of everyLogbook(root)) {
		const url = draftOf(draftsOf(entries))?.url;
		if (url !== undefined) found.set(url, feature);
	}
	return found;
}

// The questions each Feature's last hand-back waits on a pick of, by Feature: those of its Review step where it asks several moves (`handedSteps`), which the page holds Give the Go for.
export function loggedAsks(root: string): Map<string, string[]> {
	const found = new Map<string, string[]>();
	for (const [feature, entries] of everyLogbook(root)) {
		const handed = handedSteps(entries);
		if (handed === null) continue;
		const ids = handed.steps
			.filter((s) => s.cause === 'review')
			.flatMap((s) => personsOf(s, handed.open))
			.flatMap((i) => (i.question === undefined ? [] : [i.question]));
		if (ids.length > 0) found.set(feature, ids);
	}
	return found;
}

// The questions of `feature` the last read found a pick on
export const pickedOnCodeHost = (view: PullsView | undefined, feature: string): string[] =>
	view?.cache?.open.flatMap((p) => (p.feature === feature ? (p.picked ?? []) : [])) ?? [];

// What one read of the Code host gives: the open list and each one's head branch, whether each of the person's pull requests conflicts, the picks on the questions of `asks` and, for each pull request that left the list, whether it merged, asked once. Throws when the open list cannot be read, so the caller keeps the last. A pull request the Code host fails on stays unsettled and is asked again at the next read; its fault comes back in `fault`.
export async function readCodeHost(o: {
	readonly codeHost: CodeHostReader;
	readonly before: PullsCache | null;
	// the pull requests the Logbooks show opened, by url, with their Feature
	readonly logged: ReadonlyMap<string, string>;
	// the Features on the person's Tracker lists now, whose pull requests are the person's
	readonly onLists: ReadonlySet<string>;
	readonly now: Date;
	// the questions each Feature's hand-back waits on (`loggedAsks`); left out, the page asks of none
	readonly asks?: ReadonlyMap<string, readonly string[]>;
}): Promise<{ cache: PullsCache; branches: readonly PullBranch[]; fault?: string }> {
	const { codeHost, before, logged, onLists, now, asks } = o;
	if (codeHost.openPulls === undefined)
		throw new Error('this Code host does not list pull requests');
	const pulls = await nightjarPulls({
		branchPrefixes: codeHost.branchPrefixes,
		openPulls: codeHost.openPulls.bind(codeHost)
	});
	const drafts = await codeHost.nightjarDrafts?.();
	const known = [...(before?.open ?? []), ...(before?.unsettled ?? [])];
	// once the person's, always the person's: the Feature leaves their lists when it closes
	const kept = new Set(known.filter((p) => p.mine === true).map((p) => p.url));
	const open = pulls.map((p): OpenFact => {
		const fact = openFact(p, drafts);
		const mine = kept.has(fact.url) || (fact.feature !== undefined && onLists.has(fact.feature));
		return mine ? { ...fact, mine: true } : fact;
	});
	const openUrls = new Set(open.map((p) => p.url));
	// everything the page knows of that is not open now, once each; a closed pull request given the Go again is open again, so its old answer goes
	const settled = Object.fromEntries(
		Object.entries(before?.settled ?? {}).filter(([u]) => !openUrls.has(u))
	);
	const candidates = new Map<
		string,
		{ feature: string | undefined; title: string | undefined; mine: boolean }
	>();
	for (const p of known)
		candidates.set(p.url, { feature: p.feature, title: p.title, mine: p.mine === true });
	// a pull request this machine's Logbook shows opened is the person's
	for (const [url, feature] of logged) {
		const was = candidates.get(url);
		candidates.set(url, { feature: was?.feature ?? feature, title: was?.title, mine: true });
	}
	const unsettled: { url: string; feature?: string; title?: string; mine?: true }[] = [];
	let fault: string | undefined;
	// `nightjarDrafts` leaves out a pull request a person marked ready, so each of the person's own is asked whether it conflicts; one the read fails on is left unknown
	const listed = new Set(drafts?.map((d) => d.pull.id));
	for (const [at, p] of pulls.entries()) {
		const fact = open[at];
		if (codeHost.conflicts === undefined || fact === undefined || listed.has(p.pull.id)) continue;
		if (fact.mine !== true && !logged.has(fact.url)) continue;
		try {
			open[at] = { ...fact, ...conflictFact(await codeHost.conflicts(p.pull), p.branch) };
		} catch (failure) {
			fault ??= `${p.pull.url}: ${why(failure)}`;
		}
	}
	// a pick found is kept, so a pull request is asked only while a question has none
	for (const [at, p] of open.entries()) {
		const ids = p.feature === undefined ? undefined : asks?.get(p.feature);
		if (ids === undefined) continue;
		const picked = new Set(before?.open.find((was) => was.url === p.url)?.picked);
		if (codeHost.questions !== undefined && ids.some((id) => !picked.has(id))) {
			try {
				for (const q of await codeHost.questions({ id: p.id, url: p.url }))
					if (q.pick !== undefined) picked.add(q.id);
			} catch (failure) {
				fault ??= `${p.url}: ${why(failure)}`;
			}
		}
		const found = ids.filter((id) => picked.has(id));
		if (found.length > 0) open[at] = { ...p, picked: found };
	}
	for (const [url, { feature, title, mine }] of candidates) {
		if (openUrls.has(url) || settled[url] !== undefined) continue;
		const own = {
			...(feature === undefined ? {} : { feature }),
			...(title === undefined ? {} : { title }),
			...(mine ? { mine: true as const } : {})
		};
		const pull = pullOfUrl(url);
		if (codeHost.pullState === undefined || pull === null) {
			unsettled.push({ url, ...own });
			continue;
		}
		try {
			const state = await codeHost.pullState(pull);
			// the Code host that does not date a merge is dated by this read
			const at = state.merged ? (state.mergedAt ?? now.toISOString()) : now.toISOString();
			const named = state.title ?? title;
			settled[url] = {
				...own,
				...(named === undefined || named === '' ? {} : { title: named }),
				state: state.merged ? 'merged' : 'closed',
				at
			};
		} catch (failure) {
			fault ??= `${url}: ${why(failure)}`;
			unsettled.push({ url, ...own });
		}
	}
	const naming = await nameMerged(codeHost, settled, now);
	fault ??= naming;
	return {
		cache: { readAt: now.toISOString(), open, unsettled, settled },
		branches: pulls.map((p) => ({ number: p.pull.id, branch: p.branch })),
		...(fault === undefined ? {} : { fault })
	};
}

// What the file keeps of the test merges of the open pull requests on `branches`: none, with no git run, when there are fewer than two. A fault takes the place of the earlier test merges, so no order is drawn from old branches; a throw is one too, as the open list just read is still to be kept.
async function testedMerges(
	testMerges: TestMergesOf,
	branches: readonly PullBranch[],
	before: PullsCache['merges'],
	at: Date
): Promise<PullsCache['merges']> {
	if (branches.length < 2) return undefined;
	const faulted = (reason: string) => ({ kind: 'fault' as const, reason, at: at.toISOString() });
	try {
		const answer = await testMerges(branches, before);
		return answer.kind === 'fault' ? faulted(answer.reason) : answer;
	} catch (fault) {
		return faulted(why(fault));
	}
}

// A merged pull request of the person's that settled before the page kept titles, and that Merged still shows: asked once more for its title, so its card names its Feature. One the Code host gives no title for keeps an empty one, and is not asked again. Returns the first fault.
async function nameMerged(
	codeHost: CodeHostReader,
	settled: Record<string, PullsCache['settled'][string]>,
	now: Date
): Promise<string | undefined> {
	if (codeHost.pullState === undefined) return undefined;
	let fault: string | undefined;
	for (const [url, s] of Object.entries(settled)) {
		const recent = now.getTime() - Date.parse(s.at) < MERGED_DAYS * 24 * 60 * 60_000;
		const pull = pullOfUrl(url);
		if (
			s.state !== 'merged' ||
			s.mine !== true ||
			s.title !== undefined ||
			!recent ||
			pull === null
		)
			continue;
		try {
			settled[url] = { ...s, title: (await codeHost.pullState(pull)).title ?? '' };
		} catch (failure) {
			fault ??= `${url}: ${why(failure)}`;
		}
	}
	return fault;
}

// What the watch knows of the Code host.
export interface PullsKnown {
	// `unread` until the Code host has been opened; `full` when it lists open pull requests and says which merged; `listOnly` with no pullState; `none` without openPulls; `nohost` when the page has no Code host at all
	readonly reader: 'unread' | 'full' | 'listOnly' | 'none' | 'nohost';
	// why the Code host could not be opened, or read with nothing read before to keep, and when; null when it could
	readonly fault: { readonly at: string; readonly why: string } | null;
}

export const NO_PULLS_YET: PullsKnown = { reader: 'unread', fault: null };
export const NO_PULLS_HOST: PullsKnown = { reader: 'nohost', fault: null };

// What the page draws from: the pull requests as the last read left them.
export interface PullsView {
	readonly known: PullsKnown;
	readonly now: Date;
	// null when there is none to go by: the page has no Code host that lists pull requests, or has not read one yet
	readonly cache: PullsCache | null;
	// set for another repo's Code host, which the page reads no picks from, so a page of its Features never holds the Go for one
	readonly noPicks?: true;
}

// Whether the Code host said the pull request merges with its base in a read begun no earlier than `since`, when a hand-back said it conflicts: a failed read keeps the last answers, and one from before the hand-back says nothing of the conflict it found. False where it conflicts, and where the page cannot tell, a time that does not read included.
export const mergesSince = (
	pull: OpenFact | undefined,
	view: PullsView | undefined,
	since: string | null | undefined
): boolean =>
	pull?.conflict === false && Date.parse(view?.cache?.readAt ?? '') >= Date.parse(since ?? '');

// An open pull request as the rule reads it
export const factOfOpen = (p: OpenFact): PullFact => ({
	state: 'open',
	url: p.url,
	...(p.openedAt === undefined ? {} : { at: p.openedAt }),
	...(p.draft === undefined ? {} : { draft: p.draft })
});

// The pull requests at `now`, read from .factory/ alone: the Code host is asked by the watch, never here.
export function pullsView(root: string, known: PullsKnown, now: Date): PullsView {
	// a Code host that cannot list pull requests leaves no cache to go by, whatever an earlier run wrote
	const lists = known.reader !== 'none' && known.reader !== 'nohost';
	return { known, now, cache: lists ? readPulls(pullsPath(root)) : null };
}

// Each Feature's pull request as the Code host says it, by Feature: the open one, else the latest settled one, from the Logbook's pull request or one the page once saw open. A Feature with none here is left to the Logbook's fallback.
export function pullFacts(
	view: PullsView | undefined,
	histories: ReadonlyMap<string, History>
): Map<string, PullFact> {
	const facts = new Map<string, PullFact>();
	const cache = view?.cache;
	if (cache === null || cache === undefined) return facts;
	const byUrl = new Map(cache.open.map((p) => [p.url, p] as const));
	// the oldest open pull request of a Feature, should it have two; the repo lists every Nightjar user's, so only the person's own count
	// one without a date comes last
	const openedOf = (p: OpenFact) => Date.parse(p.openedAt ?? '') || Infinity;
	const oldestFirst = [...cache.open].sort((a, b) => {
		const x = openedOf(a);
		const y = openedOf(b);
		return x === y ? 0 : x < y ? -1 : 1;
	});
	for (const p of oldestFirst) {
		if (p.mine === true && p.feature !== undefined && !facts.has(p.feature))
			facts.set(p.feature, factOfOpen(p));
	}
	const settledOf = (url: string): PullFact | undefined => {
		const s = cache.settled[url];
		if (s === undefined) return undefined;
		return s.state === 'merged' ? { state: 'merged', url, at: s.at } : { state: 'closed', url };
	};
	for (const [feature, h] of histories) {
		if (facts.has(feature) || h.pull === null) continue;
		const open = byUrl.get(h.pull.url);
		const fact = open === undefined ? settledOf(h.pull.url) : factOfOpen(open);
		if (fact !== undefined) facts.set(feature, fact);
	}
	// a pull request the page saw open on the person's own lists and the Logbook does not show (another machine built it): the latest to settle; a pull request of another person's Feature is never shown
	const later = Object.entries(cache.settled)
		.filter(([, s]) => s.mine === true && s.feature !== undefined && !facts.has(s.feature))
		.sort(([, a], [, b]) => Date.parse(a.at) - Date.parse(b.at));
	for (const [url, s] of later) {
		const fact = settledOf(url);
		if (s.feature !== undefined && fact !== undefined) facts.set(s.feature, fact);
	}
	return facts;
}

export interface PullsWatchOptions {
	readonly root: string;
	// the Code host, opened on the first call; undefined when the page has no Code host
	readonly codeHost: () => Promise<CodeHostReader | undefined>;
	// the Features on the person's Tracker lists at the last Tracker read, whose pull requests are the person's; left out, the page knows none
	readonly onLists?: () => ReadonlySet<string>;
	// git's test merges of the repo's open pull requests, made after each read that went well; left out, no git runs and the file keeps none
	readonly testMerges?: TestMergesOf;
	// told after each look
	readonly changed: () => void;
	readonly every?: (ms: number, tick: () => void) => () => void;
	readonly now?: () => Date;
}

export interface PullsWatch {
	readonly known: () => PullsKnown;
	// the look in flight, done at once when there is none
	readonly looking: () => Promise<void>;
	readonly stop: () => void;
}

const everyMs = (ms: number, tick: () => void) => {
	const timer = setInterval(tick, ms);
	return () => clearInterval(timer);
};

// Looks at once and every TRACKER_EVERY_MS, as the Tracker is read, one look at a time. A failed read keeps the last lists and writes why and when beside them.
export function watchPulls(o: PullsWatchOptions): PullsWatch {
	const now = o.now ?? (() => new Date());
	let known: PullsKnown = NO_PULLS_YET;
	let inFlight: Promise<void> | null = null;
	let stopped = false;
	const look = async () => {
		let codeHost: CodeHostReader | undefined;
		try {
			codeHost = await o.codeHost();
		} catch (fault) {
			known = { reader: 'unread', fault: { at: now().toISOString(), why: why(fault) } };
			return;
		}
		if (codeHost === undefined) {
			known = NO_PULLS_HOST;
			return;
		}
		if (codeHost.openPulls === undefined) {
			known = { reader: 'none', fault: null };
			return;
		}
		known = { reader: codeHost.pullState === undefined ? 'listOnly' : 'full', fault: null };
		const at = now();
		const path = pullsPath(o.root);
		const before = readPulls(path);
		try {
			const { cache, branches, fault } = await readCodeHost({
				codeHost,
				before,
				logged: loggedPulls(o.root),
				onLists: o.onLists?.() ?? new Set(),
				now: at,
				...(codeHost.questions === undefined ? {} : { asks: loggedAsks(o.root) })
			});
			const merges =
				o.testMerges === undefined
					? undefined
					: await testedMerges(o.testMerges, branches, before?.merges, at);
			writePulls(path, {
				...cache,
				...(fault === undefined ? {} : { fault: { at: at.toISOString(), why: fault } }),
				...(merges === undefined ? {} : { merges })
			});
		} catch (fault) {
			const failed = { at: at.toISOString(), why: why(fault) };
			// keep what was read before, and say why the lists are old; with nothing before, the page says it without a file
			if (before === null) known = { ...known, fault: failed };
			else writePulls(path, { ...before, fault: failed });
		}
	};
	const tick = () => {
		if (inFlight !== null || stopped) return;
		inFlight = look().then(() => {
			inFlight = null;
			if (!stopped) o.changed();
		});
	};
	tick();
	const stopTicks = (o.every ?? everyMs)(TRACKER_EVERY_MS, tick);
	return {
		known: () => known,
		looking: () => inFlight ?? Promise.resolve(),
		stop: () => {
			stopped = true;
			stopTicks();
		}
	};
}
