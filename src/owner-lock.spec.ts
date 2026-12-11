// The owner lock (docs/adr/0026) over a temporary home, with the pid check injected.
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	heldOwner,
	ownerLockPath,
	ownerLockRefusal,
	takeOwnerLock,
	type OwnerLockOptions
} from './owner-lock.js';

let home: string;
beforeEach(() => {
	home = mkdtempSync(join(tmpdir(), 'owner-lock-'));
});
afterEach(() => {
	rmSync(home, { recursive: true, force: true });
});

const as = (over: Partial<OwnerLockOptions> = {}): OwnerLockOptions => ({
	home,
	owner: 'acme',
	repo: 'acme/app',
	pid: 100,
	alive: () => true,
	...over
});

const held = (owner = 'acme'): unknown =>
	JSON.parse(readFileSync(ownerLockPath(home, owner), 'utf8'));

describe('heldOwner', () => {
	it('names the live run that holds the owner, and takes no lock itself', () => {
		takeOwnerLock(as({ pid: 7 }));
		expect(heldOwner(home, 'acme', (pid) => pid === 7)).toEqual({ pid: 7, repo: 'acme/app' });
		expect(held()).toEqual({ pid: 7, repo: 'acme/app' });
	});

	it('is null for a dead holder, an owner nobody holds, and a file that is no holder', () => {
		takeOwnerLock(as({ pid: 7 }));
		expect(heldOwner(home, 'acme', () => false)).toBeNull();
		expect(heldOwner(home, 'other', () => true)).toBeNull();
		writeFileSync(ownerLockPath(home, 'acme'), 'not json');
		expect(heldOwner(home, 'acme', () => true)).toBeNull();
	});
});

describe('the owner lock', () => {
	it('is taken when nothing holds the owner, and records the pid and the Home repo', () => {
		expect(takeOwnerLock(as()).kind).toBe('taken');
		expect(held()).toEqual({ pid: 100, repo: 'acme/app' });
		expect(ownerLockPath(home, 'acme')).toBe(join(home, '.nightjar', 'locks', 'acme.json'));
	});

	it('refuses a second run on the same owner, naming the run that holds it', () => {
		takeOwnerLock(as());
		const second = takeOwnerLock(as({ pid: 200, repo: 'acme/other' }));
		expect(second).toEqual({ kind: 'held', by: { pid: 100, repo: 'acme/app' } });
		// the holder's lock is left as it was
		expect(held()).toEqual({ pid: 100, repo: 'acme/app' });
	});

	it('says who holds the owner, with how to go on', () => {
		expect(ownerLockRefusal('acme', { pid: 100, repo: 'acme/app' })).toBe(
			'another run already holds the owner acme (tracker.reach "owner"): the run in acme/app, pid 100. Stop it, or set tracker.reach to "repo" in factory.json.'
		);
	});

	it('does not mind the case of the owner', () => {
		takeOwnerLock(as());
		expect(takeOwnerLock(as({ pid: 200, owner: 'ACME' })).kind).toBe('held');
	});

	it('lets a run on another owner start', () => {
		takeOwnerLock(as());
		expect(takeOwnerLock(as({ pid: 200, owner: 'globex', repo: 'globex/app' })).kind).toBe('taken');
		expect(held('globex')).toEqual({ pid: 200, repo: 'globex/app' });
	});

	it('takes over a lock whose pid is dead', () => {
		takeOwnerLock(as());
		const second = takeOwnerLock(as({ pid: 200, repo: 'acme/other', alive: (pid) => pid !== 100 }));
		expect(second.kind).toBe('taken');
		expect(held()).toEqual({ pid: 200, repo: 'acme/other' });
	});

	it('leaves a lock another run took over from the same dead holder while this one decided', () => {
		takeOwnerLock(as({ pid: 100 }));
		const path = ownerLockPath(home, 'acme');
		let raced = false;
		// run B has read dead pid 100's lock and asks whether it lives; run A takes the lock over in that gap
		const second = takeOwnerLock(
			as({
				pid: 300,
				repo: 'acme/b',
				alive: (pid) => {
					if (pid === 200) return true;
					if (!raced) {
						raced = true;
						rmSync(path);
						expect(takeOwnerLock(as({ pid: 200, repo: 'acme/a', alive: () => false })).kind).toBe(
							'taken'
						);
					}
					return false;
				}
			})
		);
		expect(second).toEqual({ kind: 'held', by: { pid: 200, repo: 'acme/a' } });
		expect(held()).toEqual({ pid: 200, repo: 'acme/a' });
		expect(readdirSync(dirname(path))).toEqual(['acme.json']);
	});

	it('takes over a file that holds no run', () => {
		const path = ownerLockPath(home, 'acme');
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, 'not json');
		expect(takeOwnerLock(as()).kind).toBe('taken');
		expect(held()).toEqual({ pid: 100, repo: 'acme/app' });
	});

	it('is given back by its holder, so the next run takes the owner', () => {
		const first = takeOwnerLock(as());
		if (first.kind !== 'taken') throw new Error('expected the lock to be taken');
		first.release();
		expect(existsSync(ownerLockPath(home, 'acme'))).toBe(false);
		expect(takeOwnerLock(as({ pid: 200 })).kind).toBe('taken');
	});

	it('is not given back once another run has taken it over', () => {
		const first = takeOwnerLock(as());
		if (first.kind !== 'taken') throw new Error('expected the lock to be taken');
		takeOwnerLock(as({ pid: 200, alive: (pid) => pid !== 100 }));
		first.release();
		expect(held()).toEqual({ pid: 200, repo: 'acme/app' });
	});

	it('leaves no file of its own beside the lock', () => {
		takeOwnerLock(as());
		expect(takeOwnerLock(as({ pid: 200 })).kind).toBe('held');
		expect(readdirSync(dirname(ownerLockPath(home, 'acme')))).toEqual(['acme.json']);
	});
});
