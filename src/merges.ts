// A merged pull request ends its Feature's wait (docs/adr/0048): the run reads the Code host's merges since it last looked, and makes each one's Feature say Merged, with the waiting Signals off.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { featureOfBody, writeMergedNote } from './build.js';
import type { CodeHost, MergedNightjarPull } from './code-host.js';
import { noteFor, type Logbook } from './logbook.js';
import { RateLimit } from './rate-limit.js';
import { why } from './say.js';
import { DEFAULT_SIGNAL_NAMES, type Signal, type SignalNames } from './signals.js';
import { MERGED_DAYS } from './standing.js';
import { readStatusNote, ticketsOfNote } from './status-note.js';
import { statusNoteOf, type ItemId, type Tracker } from './tracker.js';

// The Signals a merge takes off its Feature, in this order: nothing waits on a person, no run works on it, and nothing is left to build.
export const MERGE_TAKES_OFF: readonly Signal[] = ['needsInfo', 'human', 'working', 'go'];

// How far back each look reads before the time the look before it began, so a merge the Code host dates by a clock a little behind this machine's is still found; the merges this run already settled are not read again.
export const MERGE_OVERLAP_MS = 10 * 60_000;

// When an earlier run last looked for merges, kept between runs.
export interface LookedAt {
	// null when no run has looked yet, or what it kept cannot be read
	readonly read: () => string | null;
	readonly write: (at: string) => void;
}

// What the run reads merges from: the Code host's merged pull requests on Nightjar's branches, across every repo the run builds in, and when it last looked.
export interface MergesPass {
	readonly merged: (since: string) => Promise<MergedNightjarPull[]>;
	// left out, a run starts from MERGED_DAYS back and keeps nothing for the next
	readonly lookedAt?: LookedAt;
}

// The pass over one Code host, or null when it cannot list its merged pull requests.
export function mergesPass(codeHost: CodeHost, lookedAt?: LookedAt): MergesPass | null {
	const list = codeHost.mergedNightjarPulls?.bind(codeHost);
	if (list === undefined) return null;
	return { merged: list, ...(lookedAt === undefined ? {} : { lookedAt }) };
}

export const mergesPath = (root: string): string => join(root, '.factory', 'merges.json');

const LookedSchema = z.object({
	lookedAt: z.string().refine((at) => !Number.isNaN(Date.parse(at)))
});

// When the last run looked, kept in .factory/merges.json.
export function fileLookedAt(root: string): LookedAt {
	const path = mergesPath(root);
	return {
		read: () => {
			try {
				const parsed = LookedSchema.safeParse(JSON.parse(readFileSync(path, 'utf8')));
				return parsed.success ? parsed.data.lookedAt : null;
			} catch {
				return null;
			}
		},
		write: (at) => {
			mkdirSync(dirname(path), { recursive: true });
			const temp = `${path}.${String(process.pid)}.tmp`;
			writeFileSync(temp, `${JSON.stringify({ lookedAt: at }, null, '\t')}\n`);
			renameSync(temp, path);
		}
	};
}

// What one run remembers of its looks: when the last whole look began, the merged pull requests it settled by url, and the faults it said, so a look does not say one again.
export interface MergesMemory {
	since: string | null;
	readonly settled: Set<string>;
	readonly told: Set<string>;
	// merged pull requests whose Feature was in a Slot at a look: the Slot's run may write a note after the merge, which must not stand in for the merge
	readonly held: Set<string>;
}

export const mergesMemory = (): MergesMemory => ({
	since: null,
	settled: new Set(),
	told: new Set(),
	held: new Set()
});

export interface MergesDeps {
	readonly tracker: Tracker;
	// whose Features the run builds: a merge of another person's Feature is theirs to settle
	readonly person: string;
	readonly logbook?: Logbook;
	readonly now: () => Date;
	readonly say: (line: string) => void;
	// factory.json's Signal names, which the terminal names the Signals it took off by
	readonly signals?: SignalNames;
}

const samePerson = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// How one merged pull request left its Feature: made Merged, left alone (another person's, or the note already says Merged for it, or a run wrote the note since the merge), or held for a later look (its Feature is in a Slot).
type Settled = 'merged' | 'alone' | 'held';

// Looks once for merges since the last look. Each merged pull request that names a Feature (`featureOfBody`) is settled once per run, its Feature made Merged by `endWait`; one with no marker changes nothing. `busy` are the Features in a Slot, held for a later look. A Rate limit is thrown, for the run to pause on, and the look is taken again after it; another fault is said once, and the pull request is tried again on the next look. The time the look began is kept only once every pull request it found settled, so a merge is never skipped.
export async function lookForMerges(
	deps: MergesDeps,
	pass: MergesPass,
	memory: MergesMemory,
	busy: ReadonlySet<ItemId> = new Set()
): Promise<void> {
	const began = deps.now();
	const last =
		memory.since ??
		pass.lookedAt?.read() ??
		new Date(began.getTime() - MERGED_DAYS * 24 * 60 * 60_000).toISOString();
	const since = new Date(Date.parse(last) - MERGE_OVERLAP_MS).toISOString();
	let merged: MergedNightjarPull[];
	try {
		merged = await pass.merged(since);
	} catch (fault) {
		if (fault instanceof RateLimit) throw fault;
		sayOnce(deps, memory, `could not read Nightjar's merged pull requests: ${why(fault)}`);
		return;
	}
	let whole = true;
	const me = lazy(() => deps.tracker.me());
	// oldest first, so a Feature with two merged pull requests ends on its latest
	for (const m of [...merged].reverse()) {
		if (memory.settled.has(m.pull.url)) continue;
		const feature = featureOfBody(m.body);
		if (feature === undefined) {
			memory.settled.add(m.pull.url);
			continue;
		}
		try {
			if (busy.has(feature)) memory.held.add(m.pull.url);
			const got = busy.has(feature)
				? 'held'
				: await endWait(deps, feature, m, me, memory.held.has(m.pull.url));
			if (got === 'held') whole = false;
			else memory.settled.add(m.pull.url);
		} catch (fault) {
			if (fault instanceof RateLimit) throw fault;
			whole = false;
			sayOnce(deps, memory, `#${feature}: could not mark ${m.pull.url} merged: ${why(fault)}`);
		}
	}
	if (!whole) return;
	memory.since = began.toISOString();
	try {
		pass.lookedAt?.write(memory.since);
	} catch (fault) {
		sayOnce(deps, memory, `could not keep when the run last looked for merges: ${why(fault)}`);
	}
}

function sayOnce(deps: Pick<MergesDeps, 'say'>, memory: MergesMemory, line: string): void {
	if (memory.told.has(line)) return;
	memory.told.add(line);
	deps.say(line);
}

// A value asked for at most once, and only when it is needed.
function lazy<T>(make: () => Promise<T>): () => Promise<T> {
	let got: Promise<T> | undefined;
	return () => (got ??= make());
}

// One merged pull request's Feature: the waiting Signals it carries off, then its Status note saying Merged, written last, so a note that says Merged means every write before it landed. Left alone when the Feature is not the person's, when its note already says Merged and links this pull request, or when a run wrote its note after the merge (unless the Feature was in a Slot when the merge was first seen, `wasHeld`): that run has the last word. A write the Tracker refuses is thrown.
async function endWait(
	deps: MergesDeps,
	feature: ItemId,
	m: MergedNightjarPull,
	me: () => Promise<string>,
	wasHeld: boolean
): Promise<Settled> {
	const { tracker } = deps;
	const { assignees, signals } = await tracker.standing(feature);
	if (!assignees.some((a) => samePerson(a, deps.person))) return 'alone';
	let body: string | null = null;
	if (tracker.statusNote !== undefined) {
		body = statusNoteOf(await tracker.comments(feature), await me(), tracker.owner)?.body ?? null;
		const current = body === null ? null : readStatusNote(body, m.mergedAt).current;
		if (current?.state === 'merged' && body?.includes(m.pull.url) === true) return 'alone';
		// a note newer than the merge is a later run's last word, unless that run held the Feature in a Slot when the merge was first seen: its note was written without knowing of the merge
		if (!wasHeld && current !== null && Date.parse(current.at) > Date.parse(m.mergedAt)) {
			return 'alone';
		}
	}
	const off = MERGE_TAKES_OFF.filter((s) => signals.includes(s));
	// a Tracker that keeps no note has nothing to say Merged in: the Signals are all there is
	if (tracker.statusNote === undefined && off.length === 0) return 'alone';
	// a Feature this machine never built gets no Logbook of its own from a merge
	const log =
		deps.logbook !== undefined && deps.logbook.read(feature) !== null
			? noteFor(deps.logbook, feature, deps.now)
			: undefined;
	for (const signal of off) {
		await tracker.removeSignal(feature, signal);
		log?.({ kind: 'signal', signal, on: false });
	}
	const refused = await writeMergedNote(
		deps,
		{ id: feature },
		{
			url: m.pull.url,
			mergedAt: m.mergedAt,
			tickets: body === null ? [] : ticketsOfNote(body)
		}
	);
	if (refused !== null) throw new Error(`the Tracker refused its Status note: ${refused}`);
	const names = deps.signals ?? DEFAULT_SIGNAL_NAMES;
	const took = off.map((s) => names[s]).join(', ');
	const said = [
		...(tracker.statusNote === undefined ? [] : ['its Status note says Merged']),
		...(off.length === 0 ? [] : [`${took} came off`])
	].join(', and ');
	deps.say(`#${feature}: ${m.pull.url} was merged: ${said}`);
	return 'merged';
}
