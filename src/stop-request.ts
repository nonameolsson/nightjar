// A Stop from the Fleet (docs/adr/0021), as the page and the run pass it to each other. They are two processes on the person's machine, and a run opens no port, so the channel is a file: the page writes a request for a Feature under the .factory/ of the repo whose run holds the Build's Slot, and the run, which looks there twice a second, answers in the same file whether it is stopping the Build or holds the Feature in none of its Slots. The page then removes the file.
import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ItemId } from './tracker.js';

// What the run answered: it is stopping the Build, or the Feature is in none of its Slots, as a Build that ended meanwhile is not
export type StopAnswer = 'stopping' | 'notBuilding';

interface Request {
	// the page's own, so it never takes an answer to another request for the same Feature
	readonly id: string;
	readonly at: string;
	readonly answer?: StopAnswer;
}

export const stopsFolder = (root: string) => join(root, '.factory', 'stops');

const SUFFIX = '.json';

// One file per Feature; an id is made safe as a file name, as a Logbook's is
const requestPath = (root: string, feature: ItemId) =>
	join(stopsFolder(root), `${encodeURIComponent(feature)}${SUFFIX}`);

// Why a Slot's stop aborted, when a Stop from the Fleet did it: the run aborts the Slot's own controller with it, and `AbortSignal.any` keeps the reason of whichever stop came first. Ctrl-C aborts with no reason of its own.
export const FLEET_STOP = Symbol('a Stop from the Fleet');

// Whether a Stop from the Fleet ended the work that runs under `signal`, not a stop of the whole run.
export const stoppedFromFleet = (signal: AbortSignal | undefined): boolean =>
	signal?.aborted === true && signal.reason === FLEET_STOP;

// how often the run looks for a request
export const STOP_LOOK_MS = 500;
// how long the page waits for the run's answer
export const STOP_WAIT_MS = 10_000;
// a request older than this is one whose page gave up or went away, so no run acts on it: a run started later never stops a Build for it
const STOP_LIFE_MS = 30_000;

// written whole or not at all, so the other side never reads half a request
function writeWhole(path: string, request: Request): void {
	mkdirSync(join(path, '..'), { recursive: true });
	const part = `${path}.${randomUUID()}.part`;
	writeFileSync(part, `${JSON.stringify(request)}\n`);
	renameSync(part, path);
}

function readRequest(path: string): Request | null {
	try {
		const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
		if (typeof parsed !== 'object' || parsed === null) return null;
		const value: ReadonlyMap<string, unknown> = new Map(Object.entries(parsed));
		const id = value.get('id');
		const at = value.get('at');
		const said = value.get('answer');
		if (typeof id !== 'string' || typeof at !== 'string') return null;
		const answer = said === 'stopping' || said === 'notBuilding' ? said : undefined;
		return { id, at, ...(answer === undefined ? {} : { answer }) };
	} catch {
		return null;
	}
}

export interface RequestStopOptions {
	readonly now?: () => Date;
	readonly waitMs?: number;
	readonly sleep?: (ms: number) => Promise<void>;
}

const pause = (ms: number) =>
	new Promise<void>((done) => {
		setTimeout(done, ms);
	});

// The page's half: asks the run that builds in `root` to stop the Feature's Build, and gives its answer, or `unanswered` when no answer came within the wait (the run is gone, or too busy to look). The request is removed either way, so it never stops a later Build.
export async function requestStop(
	root: string,
	feature: ItemId,
	o: RequestStopOptions = {}
): Promise<StopAnswer | 'unanswered'> {
	const now = o.now ?? (() => new Date());
	const sleep = o.sleep ?? pause;
	const path = requestPath(root, feature);
	const id = randomUUID();
	writeWhole(path, { id, at: now().toISOString() });
	const until = Date.now() + (o.waitMs ?? STOP_WAIT_MS);
	try {
		for (;;) {
			const read = readRequest(path);
			if (read?.id === id && read.answer !== undefined) return read.answer;
			if (Date.now() >= until) return 'unanswered';
			await sleep(50);
		}
	} finally {
		// another page's request for the same Feature, written since, is that page's to remove
		if (readRequest(path)?.id === id) rmSync(path, { force: true });
	}
}

// The run's half, one look: each request under the .factory/ of each of `roots` that has no answer yet is answered by `stop`, which stops the Feature's Build and says true when one of the run's Slots holds it. A request past its life is removed unanswered; a file that cannot be read is left alone.
export function answerStops(
	roots: Iterable<string>,
	stop: (feature: ItemId) => boolean,
	now: () => Date = () => new Date()
): void {
	for (const root of new Set(roots)) {
		let names: string[];
		try {
			names = readdirSync(stopsFolder(root));
		} catch {
			continue;
		}
		for (const name of names) {
			if (!name.endsWith(SUFFIX)) continue;
			let feature: ItemId;
			try {
				feature = decodeURIComponent(name.slice(0, -SUFFIX.length));
			} catch {
				continue;
			}
			const path = join(stopsFolder(root), name);
			const request = readRequest(path);
			if (request === null || request.answer !== undefined) continue;
			if (!(now().getTime() - Date.parse(request.at) < STOP_LIFE_MS)) {
				rmSync(path, { force: true });
				continue;
			}
			writeWhole(path, { ...request, answer: stop(feature) ? 'stopping' : 'notBuilding' });
		}
	}
}

const wakePath = (root: string) => join(root, '.factory', `wake${SUFFIX}`);

// The page's half of a wake: asks the run that builds in `root` to look for work now, as Give the Go does once its Go is written. One file per repo, written whole; the run removes it. A request that cannot be written is thrown: the caller says it never fails its own action, as the run finds the Go on its next look.
export function requestWake(root: string, now: () => Date = () => new Date()): void {
	writeWhole(wakePath(root), { id: randomUUID(), at: now().toISOString() });
}

// The run's half of a wake, one look: removes the wake request under the .factory/ of each of `roots` and says true when one of them was fresh. A request past the Stop's life is removed without waking the run, so a run started later never acts on it.
export function takeWakes(roots: Iterable<string>, now: () => Date = () => new Date()): boolean {
	let woke = false;
	for (const root of new Set(roots)) {
		const path = wakePath(root);
		const request = readRequest(path);
		if (request === null) {
			// a file that is there but is no request is removed, so it is not read again
			try {
				readFileSync(path);
			} catch {
				continue;
			}
			rmSync(path, { force: true });
			continue;
		}
		rmSync(path, { force: true });
		if (now().getTime() - Date.parse(request.at) < STOP_LIFE_MS) woke = true;
	}
	return woke;
}

// Looks for requests under `roots()` (read afresh each time, as the repos a run builds in grow) every STOP_LOOK_MS until the returned function is called, and calls `wake` when the look found a fresh wake request. The timer never keeps the process alive on its own.
export function watchStops(
	roots: () => Iterable<string>,
	stop: (feature: ItemId) => boolean,
	everyMs: number = STOP_LOOK_MS,
	wake?: () => void
): () => void {
	const timer = setInterval(() => {
		try {
			const all = [...roots()];
			answerStops(all, stop);
			if (takeWakes(all)) wake?.();
		} catch {
			// a look that fails is tried again on the next
		}
	}, everyMs);
	timer.unref();
	return () => clearInterval(timer);
}
