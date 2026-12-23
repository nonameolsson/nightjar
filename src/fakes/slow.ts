// A Code host that answers late, as one does under the load of the full suite, and how long a spec waits for the page to show its read.

// longer than vi.waitFor's default 1 s, so a spec that waits with that default fails
export const SLOW_MS = 1_500;

// what a spec passes to vi.waitFor for a read of the Code host in the background
export const READ_WAIT = { timeout: 10_000 };

export const slowly = <T>(value: T, ms = SLOW_MS): Promise<T> =>
	new Promise((resolve) => setTimeout(() => resolve(value), ms));
