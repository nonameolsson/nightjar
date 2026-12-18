// How many gh processes a Nightjar process runs at once: each is a new connection to GitHub, and a burst of them trips a provider's NAT or GitHub's secondary rate limit.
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
