// The lock one owner-wide run holds on a GitHub owner (docs/adr/0026): `tracker.reach: "owner"` makes a run's Queue span every repo of the owner, so two such runs on a machine would race to claim one Feature. A file under ~/.nightjar/ holds the run's pid and its Home repo; a run that finds a live holder refuses, and one that finds a dead holder takes the lock over. Runs on two machines are not guarded: only the working Signal is.
import { linkSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

// What the lock file holds: the run that has the owner.
export interface LockHolder {
	readonly pid: number;
	// the run's Home repo, as its Code host names it
	readonly repo: string;
}

export const ownerLockPath = (home: string, owner: string) =>
	join(home, '.nightjar', 'locks', `${encodeURIComponent(owner.toLowerCase())}.json`);

// The run a lock file names, or null when it holds none or what it holds is no holder (a file edited by hand never a fault).
function readHolder(path: string): LockHolder | null {
	let value: unknown;
	try {
		value = JSON.parse(readFileSync(path, 'utf8'));
	} catch {
		return null;
	}
	if (typeof value !== 'object' || value === null) return null;
	const v: ReadonlyMap<string, unknown> = new Map(Object.entries(value));
	const pid = v.get('pid');
	const repo = v.get('repo');
	return typeof pid === 'number' && Number.isInteger(pid) && typeof repo === 'string'
		? { pid, repo }
		: null;
}

// Writes the file whole under a name of its own and links it to the lock's, so another run never reads half a holder, and only one of two runs that race creates the lock. False when the lock is already there.
function create(path: string, holder: LockHolder): boolean {
	mkdirSync(dirname(path), { recursive: true });
	const temp = `${path}.${String(holder.pid)}.tmp`;
	writeFileSync(temp, `${JSON.stringify(holder, null, '\t')}\n`);
	try {
		linkSync(temp, path);
		return true;
	} catch (fault) {
		if (fault instanceof Error && 'code' in fault && fault.code === 'EEXIST') return false;
		throw fault;
	} finally {
		rmSync(temp, { force: true });
	}
}

// Removes the lock file only if it still holds the run this caller read (null: a file that held none). A plain remove would delete a lock another run created between the caller's read and its remove. The file is renamed aside first, an atomic step that takes whatever is there; what came aside is read, and put back when it is not the run read.
function clearStale(path: string, seen: LockHolder | null, pid: number): void {
	const aside = `${path}.${String(pid)}.stale`;
	try {
		renameSync(path, aside);
	} catch (fault) {
		if (fault instanceof Error && 'code' in fault && fault.code === 'ENOENT') return;
		throw fault;
	}
	try {
		const taken = readHolder(aside);
		if ((taken?.pid ?? null) === (seen?.pid ?? null)) return;
		// another run's fresh lock: give it back
		try {
			linkSync(aside, path);
		} catch (fault) {
			if (!(fault instanceof Error && 'code' in fault && fault.code === 'EEXIST')) throw fault;
		}
	} finally {
		rmSync(aside, { force: true });
	}
}

export type OwnerLock =
	| {
			readonly kind: 'taken';
			// gives the owner back; only a lock this run still holds is removed
			readonly release: () => void;
	  }
	| { readonly kind: 'held'; readonly by: LockHolder };

export interface OwnerLockOptions {
	readonly home: string;
	readonly owner: string;
	// this run's Home repo and pid
	readonly repo: string;
	readonly pid: number;
	// whether a process is alive
	readonly alive: (pid: number) => boolean;
}

// Takes the owner's lock for this run, or says which run holds it. A lock whose pid is dead is taken over; one this run already holds is its own.
export function takeOwnerLock(o: OwnerLockOptions): OwnerLock {
	const path = ownerLockPath(o.home, o.owner);
	const mine: LockHolder = { pid: o.pid, repo: o.repo };
	const release = () => {
		if (readHolder(path)?.pid === o.pid) rmSync(path, { force: true });
	};
	// the second pass is after a dead holder's lock was removed; a third means another run won the race to it
	for (let pass = 0; pass < 3; pass++) {
		if (create(path, mine)) return { kind: 'taken', release };
		const holder = readHolder(path);
		if (holder !== null && holder.pid !== o.pid && o.alive(holder.pid)) {
			return { kind: 'held', by: holder };
		}
		if (holder?.pid === o.pid) return { kind: 'taken', release };
		clearStale(path, holder, o.pid);
	}
	const holder = readHolder(path);
	return holder === null
		? { kind: 'held', by: { pid: 0, repo: 'unknown' } }
		: { kind: 'held', by: holder };
}

// The run that holds the owner now, read without taking the lock: null when none does, or when the holder's process is dead.
export function heldOwner(
	home: string,
	owner: string,
	alive: (pid: number) => boolean
): LockHolder | null {
	const holder = readHolder(ownerLockPath(home, owner));
	return holder !== null && alive(holder.pid) ? holder : null;
}

// What a refused run says: which run has the owner, and how to go on.
export const ownerLockRefusal = (owner: string, by: LockHolder): string =>
	`another run already holds the owner ${owner} (tracker.reach "owner"): the run in ${by.repo}, pid ${String(by.pid)}. Stop it, or set tracker.reach to "repo" in factory.json.`;
