// The Turns (GLOSSARY.md, docs/adr/0069): how many of the commands that load the machine run at once, and the line the others wait in. A run makes one, and every repo it builds in shares it. It holds no result, and knows nothing of what a command is but its place in the line. The base worktree has a queue of its own (src/base-turns.ts): a piece of work gets that worktree first and asks for a Turn after, one for each command, so nothing that holds a Turn ever waits for the worktree and the two cannot block each other.

// A command's place in the line, the first to go first; within one, first come, first served. Every command in the base worktree goes first, a Proof run's too, as what holds that worktree keeps the Base runs that wait for it.
const PLACES = ['baseWorktree', 'flakeRerun', 'other'] as const;
export type TurnKind = (typeof PLACES)[number];

// What a wait ends on when the work is stopped before its turn came: what it waited to run never started.
export class LeftLine extends Error {
	constructor() {
		super('the work was stopped while it waited');
	}
}

export interface TurnAsk {
	readonly kind: TurnKind;
	// stops the work: a command that still waits leaves the line, and one that runs keeps its Turn until it ends
	readonly signal?: AbortSignal | undefined;
	// told how many wait ahead of the command when it has to wait, and again each time that changes; 0 is next in line. A command that starts at once is told nothing.
	readonly waiting?: (ahead: number) => void;
}

export interface Turns {
	// Runs `command` once a Turn is free and it is its turn, and answers what it answers; the Turn is given back however the command ends. Rejects with LeftLine when the work is stopped first.
	run<T>(ask: TurnAsk, command: () => Promise<T>): Promise<T>;
}

// The Turns as the run that made them holds them: it alone changes their number.
export interface ResizableTurns extends Turns {
	// Runs `count` commands at once from now on. A higher number starts those that wait at once; a lower one stops none that runs, and starts no other until fewer than `count` run.
	resize(count: number): void;
}

interface Waiting {
	readonly place: number;
	readonly start: () => void;
	readonly tell: (ahead: number) => void;
}

// `count` is how many commands run at once, until `resize` gives another number.
export function turns(count: number): ResizableTurns {
	const line: Waiting[] = [];
	let most = count;
	let running = 0;
	const move = () => {
		while (running < most) {
			const next = line.shift();
			if (next === undefined) break;
			next.start();
		}
		for (const [ahead, one] of [...line].entries()) one.tell(ahead);
	};
	const inTurn = async <T>(command: () => Promise<T>): Promise<T> => {
		running += 1;
		try {
			return await command();
		} finally {
			running -= 1;
			move();
		}
	};
	return {
		run<T>({ kind, signal, waiting }: TurnAsk, command: () => Promise<T>): Promise<T> {
			return new Promise<T>((done, fail) => {
				if (signal?.aborted === true) {
					fail(new LeftLine());
					return;
				}
				let told: number | null = null;
				const leave = () => {
					line.splice(line.indexOf(own), 1);
					fail(new LeftLine());
					move();
				};
				const own: Waiting = {
					place: PLACES.indexOf(kind),
					start: () => {
						signal?.removeEventListener('abort', leave);
						inTurn(command).then(done, fail);
					},
					tell: (ahead) => {
						if (ahead === told) return;
						told = ahead;
						waiting?.(ahead);
					}
				};
				signal?.addEventListener('abort', leave, { once: true });
				const behind = line.findIndex((other) => other.place > own.place);
				line.splice(behind === -1 ? line.length : behind, 0, own);
				move();
			});
		},
		resize(next) {
			most = next;
			move();
		}
	};
}
