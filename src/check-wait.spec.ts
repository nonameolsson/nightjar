import { describe, expect, it } from 'vitest';
import { inTurn, waitClock, waitTeller, waitWords, type Wait } from './check-wait.js';
import { LeftLine, turns } from './turns.js';

// A command that runs until the spec ends it
function held() {
	let end: () => void = () => undefined;
	const promise = new Promise<void>((done) => {
		end = done;
	});
	return { command: () => promise, end: () => end() };
}

describe('the words of a wait', () => {
	it.each<[Wait, string]>([
		[{ run: 'check', on: 'turn', ahead: 2 }, 'Waiting to run the check, 2 ahead'],
		[{ run: 'check', on: 'turn', ahead: 0 }, 'Waiting to run the check, next in line'],
		[{ run: 'baseRun', on: 'turn', ahead: 1 }, 'Waiting to run the Base run, 1 ahead'],
		[{ run: 'proofRun', on: 'turn', ahead: 0 }, 'Waiting to run the Proof run, next in line'],
		[{ run: 'verifier', on: 'turn', ahead: 3 }, "Waiting to run the Verifier's specs, 3 ahead"],
		[{ run: 'baseRun', on: 'baseRun' }, "Waiting for another build's Base run"],
		[{ run: 'proofRun', on: 'worktree' }, 'Waiting for the base worktree to run the Proof run']
	])('names what it waits for: %o', (wait, words) => {
		expect(waitWords(wait)).toBe(words);
	});

	it('are told to the status each time, and said in the run’s output once each', () => {
		const told: (Wait | null)[] = [];
		const said: string[] = [];
		const tell = waitTeller(
			{
				status: { waiting: (_, wait) => told.push(wait) },
				say: (line) => said.push(line)
			},
			'1',
			'#1'
		);
		const wait: Wait = { run: 'check', on: 'turn', ahead: 0 };
		tell(wait);
		tell(wait);
		tell(null);
		expect(told).toEqual([wait, wait, null]);
		expect(said).toEqual(['#1: Waiting to run the check, next in line']);
	});
});

describe('the time a piece of work waited', () => {
	it('adds up each wait, whatever it is for, and counts no time between them', () => {
		let now = 0;
		const told: (Wait | null)[] = [];
		const clock = waitClock(
			() => new Date(now),
			(wait) => told.push(wait)
		);
		expect(clock.waited()).toBe(0);
		const waits: Wait[] = [
			{ run: 'check', on: 'turn', ahead: 1 },
			{ run: 'proofRun', on: 'worktree' },
			{ run: 'baseRun', on: 'baseRun' }
		];
		for (const [n, wait] of waits.entries()) {
			clock.tell(wait);
			now += 10;
			// told again as the line moves, which starts the wait no later
			clock.tell(wait);
			now += 5;
			// a wait that still goes on counts so far
			expect(clock.waited()).toBe(15 * (n + 1));
			clock.tell(null);
			// the command's own time
			now += 1000;
			clock.tell(null);
		}
		expect(clock.waited()).toBe(45);
		expect(told).toHaveLength(12);
	});
});

describe('a command run in a Turn', () => {
	it('tells how many are ahead as the line moves, and that the wait is over as it starts', async () => {
		const run = turns(1);
		const [first, second] = [held(), held()];
		const told: (number | null)[] = [];
		const one = run.run({ kind: 'other' }, first.command);
		const two = run.run({ kind: 'other' }, second.command);
		const three = inTurn(
			run,
			{ kind: 'other' },
			'check',
			(wait) => told.push(wait === null ? null : (wait.ahead ?? 0)),
			() => Promise.resolve('green')
		);
		expect(told).toEqual([1]);
		first.end();
		await one;
		expect(told).toEqual([1, 0]);
		second.end();
		await two;
		await expect(three).resolves.toBe('green');
		expect(told.slice(0, 3)).toEqual([1, 0, null]);
	});

	it('ends the wait when a stop takes it out of the line, and never starts', async () => {
		const run = turns(1);
		const first = held();
		const one = run.run({ kind: 'other' }, first.command);
		const stop = new AbortController();
		const told: (Wait | null)[] = [];
		let started = false;
		const two = inTurn(
			run,
			{ kind: 'other', signal: stop.signal },
			'check',
			(wait) => told.push(wait),
			() => {
				started = true;
				return Promise.resolve();
			}
		);
		stop.abort();
		await expect(two).rejects.toThrow(LeftLine);
		expect(told.at(-1)).toBeNull();
		expect(started).toBe(false);
		first.end();
		await one;
	});
});
