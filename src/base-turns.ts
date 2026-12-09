// The turns in the base worktree (docs/adr/0029): the repo's one base worktree is used by one piece of work at a time, and this is the queue that gives it out. It holds no result: the Base run store (base-run.ts) keeps what a base commit's check said, and takes a turn here only to run one.

export interface BaseTurns {
	// Runs `use` once every use asked before it has ended, and answers what it answers. A use that throws or rejects ends its turn too, so the next one starts; the fault goes to the asker alone.
	take<T>(use: () => Promise<T>): Promise<T>;
}

export function baseTurns(): BaseTurns {
	let queue: Promise<unknown> = Promise.resolve();
	return {
		take<T>(use: () => Promise<T>): Promise<T> {
			const started = queue.then(use);
			queue = started.catch(() => undefined);
			return started;
		}
	};
}
