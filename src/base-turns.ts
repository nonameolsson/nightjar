// The queue for the base worktree (docs/adr/0029): the repo's one base worktree is used by one piece of work at a time, and this gives it out. It holds no result: the Base run store (base-run.ts) keeps what a base commit's check said, and takes the worktree here only to run one. It limits nothing else: each command run there also takes one of the run's Turns (src/turns.ts), asked for with the worktree held.
import { LeftLine } from './turns.js';

export interface BaseTurns {
	// Runs `use` once every use asked before it has ended, and answers what it answers. A use that throws or rejects ends its turn too, so the next one starts; the fault goes to the asker alone. When `signal` stops the work before its use began, it rejects with LeftLine at once and the use never starts; a use that began goes on to its own end. `waiting` is called, before this returns, when a use asked before has not ended.
	take<T>(use: () => Promise<T>, signal?: AbortSignal, waiting?: () => void): Promise<T>;
}

export function baseTurns(): BaseTurns {
	let queue: Promise<unknown> = Promise.resolve();
	// the uses asked that have not ended
	let asked = 0;
	return {
		take<T>(use: () => Promise<T>, signal?: AbortSignal, waiting?: () => void): Promise<T> {
			let began = false;
			if (asked > 0 && signal?.aborted !== true) waiting?.();
			asked += 1;
			const started = queue
				.then(() => {
					if (signal?.aborted === true) throw new LeftLine();
					began = true;
					return use();
				})
				.finally(() => {
					asked -= 1;
				});
			queue = started.catch(() => undefined);
			if (signal === undefined) return started;
			return new Promise<T>((done, fail) => {
				const leave = () => {
					if (!began) fail(new LeftLine());
				};
				signal.addEventListener('abort', leave, { once: true });
				if (signal.aborted) leave();
				started.then(done, fail).finally(() => signal.removeEventListener('abort', leave));
			});
		}
	};
}
