// What a build says while the command it has due does not run yet: it waits for a Turn (src/turns.ts), for the repo's base worktree, or for another build's Base run. The words are made here and nowhere else: the run says them in its output and writes them into the status file, where every view reads them. It imports only types, so the status file can use it.
import type { CheckWait } from './status-shape.js';
import type { TurnAsk, Turns } from './turns.js';

export type WaitedRun = CheckWait['run'];

export type Wait = Pick<CheckWait, 'run' | 'on' | 'ahead'>;

// told what a piece of work waits for, and again as that changes; null once it waits no more
export type TellWait = (wait: Wait | null) => void;

const NAMES: Readonly<Record<WaitedRun, string>> = {
	check: 'the check',
	baseRun: 'the Base run',
	proofRun: 'the Proof run',
	verifier: "the Verifier's specs"
};

export function waitWords({ run, on, ahead = 0 }: Wait): string {
	switch (on) {
		case 'turn':
			return `Waiting to run ${NAMES[run]}, ${ahead === 0 ? 'next in line' : `${String(ahead)} ahead`}`;
		case 'worktree':
			return `Waiting for the base worktree to run ${NAMES[run]}`;
		case 'baseRun':
			return "Waiting for another build's Base run";
	}
}

// A Feature's teller: its status file, and the run's output, which `name`s it and says each thing it waits for once.
export function waitTeller(
	to: {
		readonly status: { readonly waiting?: (feature: string, wait: Wait | null) => void };
		readonly say: (line: string) => void;
	},
	feature: string,
	name: string
): TellWait {
	let said: string | null = null;
	return (wait) => {
		to.status.waiting?.(feature, wait);
		const words = wait === null ? null : waitWords(wait);
		if (words !== null && words !== said) to.say(`${name}: ${words}`);
		said = words;
	};
}

// A piece of work's teller that also adds up how long the work waited: from the first thing it is told it waits for, to the null that ends it. What the work limits in minutes leaves that time out (docs/adr/0069). Its commands run with no wait told, so their time is no part of it.
export interface WaitClock {
	readonly tell: TellWait;
	// the time waited so far, in milliseconds, a wait that goes on too
	readonly waited: () => number;
}

export function waitClock(now: () => Date, tell: TellWait): WaitClock {
	let ended = 0;
	let since: number | null = null;
	const going = () => (since === null ? 0 : now().getTime() - since);
	return {
		tell: (wait) => {
			if (wait === null) {
				ended += going();
				since = null;
			} else since ??= now().getTime();
			tell(wait);
		},
		waited: () => ended + going()
	};
}

// Runs `command`, which is `run`, in one of the run's Turns, telling how long the line is while it waits for one. The wait ends as the command starts, or as a stop takes it out of the line.
export async function inTurn<T>(
	turns: Turns,
	ask: Omit<TurnAsk, 'waiting'>,
	run: WaitedRun,
	tell: TellWait,
	command: () => Promise<T>
): Promise<T> {
	try {
		return await turns.run(
			{
				...ask,
				waiting: (ahead) => {
					tell({ run, on: 'turn', ahead });
				}
			},
			() => {
				tell(null);
				return command();
			}
		);
	} finally {
		tell(null);
	}
}
