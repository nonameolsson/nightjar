// How many gh processes run at once on the machine: each is a new connection to GitHub, and a burst of them trips a provider's NAT or GitHub's secondary rate limit.
import { randomUUID } from 'node:crypto';
import {
	linkSync,
	mkdirSync,
	readFileSync,
	statSync,
	unlinkSync,
	utimesSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import type { Env } from '../git.js';

export const GH_LIMIT_DEFAULT = 3;

// NIGHTJAR_GH_LIMIT, a whole number of one or more; the default for anything else
export function ghLimitOf(env: Env): number {
	const said = env.NIGHTJAR_GH_LIMIT;
	if (said === undefined || !/^\d+$/.test(said)) return GH_LIMIT_DEFAULT;
	const limit = Number(said);
	return limit >= 1 ? limit : GH_LIMIT_DEFAULT;
}

// A count of the calls running, and the calls waiting for one to end, first come first served.
export class Gate {
	private running = 0;
	private readonly waiting: (() => void)[] = [];

	constructor(public limit: number) {}

	async run<T>(call: () => Promise<T>): Promise<T> {
		// a call that waits is handed its slot by the call that ends, so a new call never jumps the queue
		if (this.running >= this.limit) await new Promise<void>((go) => this.waiting.push(go));
		else this.running += 1;
		try {
			return await call();
		} finally {
			this.release();
		}
	}

	private release(): void {
		this.running -= 1;
		while (this.running < this.limit) {
			const next = this.waiting.shift();
			if (next === undefined) return;
			this.running += 1;
			next();
		}
	}
}

// every gh call this process makes, from the watch loop, the page's polls and the checks alike
export const ghGate = new Gate(GH_LIMIT_DEFAULT);

// ~/.nightjar/gh-slots/<n>: one file for each gh call running on the machine, so that `nightjar --watch` and `nightjar ui` share the one limit.
export const ghSlotsPath = (home: string) => join(home, '.nightjar', 'gh-slots');

// A slot this old is left by a call that is gone, whatever process has its pid now: a pid is reused, after a reboot above all.
const SLOT_MAX_AGE_MS = 5 * 60_000;

// Runs `call` while it holds one of the first `limit` slots under `slots`, the gate in front having let it through; with no slots folder to write, it runs without one.
export async function inMachineSlot<T>(
	slots: string,
	limit: number,
	call: () => Promise<T>
): Promise<T> {
	const giveBack = await takeSlot(slots, limit);
	try {
		return await call();
	} finally {
		giveBack?.();
	}
}

// Waits for a free slot and takes it, or null when the slots folder cannot be written. A slot file appears whole or not at all: it is written under a name of its own and linked into place, which fails while another call holds it.
async function takeSlot(slots: string, limit: number): Promise<(() => void) | null> {
	const mine = `${String(process.pid)} ${randomUUID()}\n`;
	const own = join(slots, `.${randomUUID()}.tmp`);
	try {
		mkdirSync(slots, { recursive: true });
		writeFileSync(own, mine);
	} catch {
		return null;
	}
	try {
		for (;;) {
			// a slot is linked to `own` and takes its time, which must be now and not when the wait began
			const now = new Date();
			utimesSync(own, now, now);
			for (let n = 0; n < limit; n++) {
				const slot = join(slots, String(n));
				if (linked(own, slot)) return () => removeIfSays(slot, mine);
				const left = staleSlot(slot);
				// two processes can both see a slot stale; the one that removes it second may remove a fresh one, which lets one call too many through, rarely
				if (left !== null) {
					removeIfSays(slot, left);
					if (linked(own, slot)) return () => removeIfSays(slot, mine);
				}
			}
			await new Promise((wait) => setTimeout(wait, 25 + Math.random() * 50));
		}
	} catch {
		return null;
	} finally {
		removeQuietly(own);
	}
}

function linked(own: string, slot: string): boolean {
	try {
		linkSync(own, slot);
		return true;
	} catch (fault) {
		if (fault instanceof Error && 'code' in fault && fault.code === 'EEXIST') return false;
		throw fault;
	}
}

// What a slot says when the call it names is gone (its pid not alive, or the slot older than any gh call); null while that call may still run, or when the slot is gone.
function staleSlot(slot: string): string | null {
	let said: string;
	let at: number;
	try {
		said = readFileSync(slot, 'utf8');
		at = statSync(slot).mtimeMs;
	} catch {
		return null;
	}
	const pid = Number(said.split(' ')[0]);
	if (Date.now() - at > SLOT_MAX_AGE_MS) return said;
	return Number.isInteger(pid) && pid > 0 && alive(pid) ? null : said;
}

function alive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch (fault) {
		// a process of another user's is alive too
		return fault instanceof Error && 'code' in fault && fault.code === 'EPERM';
	}
}

// Removes a slot only while it still says `said`, so a call never gives back a slot another call has taken since.
function removeIfSays(slot: string, said: string): void {
	let now: string;
	try {
		now = readFileSync(slot, 'utf8');
	} catch {
		return;
	}
	if (now === said) removeQuietly(slot);
}

function removeQuietly(path: string): void {
	try {
		unlinkSync(path);
	} catch {
		// already gone
	}
}
