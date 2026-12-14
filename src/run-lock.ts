// ~/.nightjar/run.lock: the one building run per person on the machine (docs/adr/0022). A run that builds (--watch, --once, `nightjar <id>`) takes it once preflight has passed and before it claims anything, and gives it back when it ends; the run's `dailyUsd` counts the caps of its own running Sessions, which a second run could not see.
import { linkSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

// The run that holds the lock: its process, the repo it was started in, and when it took the lock (an ISO time; a lock an earlier Nightjar wrote has none).
export interface LockHolder {
	readonly pid: number;
	readonly repo: string;
	readonly startedAt?: string;
}

export const runLockPath = (home: string) => join(home, '.nightjar', 'run.lock');

export type RunLock =
	// the lock is the run's now; `release` gives it back, and does so once
	| { readonly kind: 'taken'; readonly release: () => void }
	// a live run holds it
	| { readonly kind: 'held'; readonly holder: LockHolder };

// The holder a lock file names, or null when it is missing or does not read, which leaves nobody to hold it.
function holderIn(path: string): LockHolder | null {
	let value: unknown;
	try {
		value = JSON.parse(readFileSync(path, 'utf8'));
	} catch {
		return null;
	}
	if (
		typeof value === 'object' &&
		value !== null &&
		'pid' in value &&
		typeof value.pid === 'number' &&
		Number.isInteger(value.pid) &&
		'repo' in value &&
		typeof value.repo === 'string'
	) {
		const startedAt =
			'startedAt' in value && typeof value.startedAt === 'string' ? value.startedAt : undefined;
		return startedAt === undefined
			? { pid: value.pid, repo: value.repo }
			: { pid: value.pid, repo: value.repo, startedAt };
	}
	return null;
}

// Whether the run a lock names may still be going: its pid is alive, and it took the lock after the machine last started (`bootedAt`, epoch ms). A lock from before the last boot is left by a run that is gone, whatever process has its pid now.
function live(held: LockHolder, alive: (pid: number) => boolean, bootedAt: number): boolean {
	const started = held.startedAt === undefined ? Number.NaN : Date.parse(held.startedAt);
	if (started < bootedAt) return false;
	return alive(held.pid);
}

// The run that holds the lock now, read without taking it: null when none does, or when the run it names is gone (`live`).
export function heldRun(
	home: string,
	alive: (pid: number) => boolean,
	bootedAt: number
): LockHolder | null {
	const held = holderIn(runLockPath(home));
	return held !== null && live(held, alive, bootedAt) ? held : null;
}

// Takes the run lock under `home`, the person's home folder, for the process `pid` whose Home repo is `repo`. A lock whose run is gone (its pid not alive, a lock from before the machine's last boot, or a file that does not read) is taken over, so a run that died does not block the next.
// The file appears whole or not at all: it is written under a name of its own and linked into place, which fails when another run linked first.
export function takeRunLock(
	home: string,
	holder: LockHolder,
	alive: (pid: number) => boolean,
	bootedAt: number
): RunLock {
	const path = runLockPath(home);
	mkdirSync(dirname(path), { recursive: true });
	const own = `${path}.${String(holder.pid)}.tmp`;
	writeFileSync(own, `${JSON.stringify(holder)}\n`);
	try {
		// a few tries, as a lock taken over between the read and the link is read again
		for (let attempt = 0; attempt < 5; attempt++) {
			try {
				linkSync(own, path);
				return {
					kind: 'taken',
					release: once(() => {
						// only a lock that still names this run is given back
						if (holderIn(path)?.pid === holder.pid) removeQuietly(path);
					})
				};
			} catch (fault) {
				if (!(fault instanceof Error && 'code' in fault && fault.code === 'EEXIST')) throw fault;
			}
			const held = holderIn(path);
			// a lock that names this very process is one an earlier run left, its pid since handed to this one
			if (held !== null && held.pid !== holder.pid && live(held, alive, bootedAt)) {
				return { kind: 'held', holder: held };
			}
			// left by a run that is gone: removed only while it still names that pid, then taken in the next try
			if (holderIn(path)?.pid === held?.pid) removeQuietly(path);
		}
		const last = holderIn(path);
		if (last !== null) return { kind: 'held', holder: last };
		throw new Error(`could not take ${path}`);
	} finally {
		removeQuietly(own);
	}
}

function once(run: () => void): () => void {
	let done = false;
	return () => {
		if (done) return;
		done = true;
		run();
	};
}

function removeQuietly(path: string): void {
	try {
		unlinkSync(path);
	} catch {
		// already gone
	}
}

// The line that refuses a second building run: whose run holds the lock, how to have that run build the Feature for `nightjar <id>`, and the file to remove when no such run is going.
export function lockRefusal(holder: LockHolder, feature: string | undefined, path: string): string {
	const held = `another run is building: the one for ${holder.repo} (pid ${String(holder.pid)}); one run builds per person at a time, so the day's limit holds across them.`;
	const next =
		feature === undefined
			? 'Stop it first, or leave this one off.'
			: `Give #${feature} the Go, so that run builds it.`;
	return `${held} ${next} If no run for ${holder.repo} is going, remove ${path} and start this one again.`;
}
