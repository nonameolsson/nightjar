import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import { LeftLine, turns, type TurnKind } from './turns.js';

// the order ADR 0069 gives
const ORDER: readonly TurnKind[] = ['baseWorktree', 'flakeRerun', 'other'];

// what happens to the line, one after another: a command is asked for, one that runs ends, the work of one is stopped, whether it waits, runs or has ended, or the number of Turns changes. `which` picks among those there are.
const which = fc.nat(99);
const event = fc.oneof(
	{ weight: 4, arbitrary: fc.record({ ask: fc.constantFrom(...ORDER) }) },
	{
		weight: 3,
		arbitrary: fc.record({ end: fc.constantFrom('green', 'fault'), which })
	},
	{ weight: 2, arbitrary: fc.record({ stop: which }) },
	{ weight: 1, arbitrary: fc.record({ resize: fc.integer({ min: 1, max: 4 }) }) }
);
const events = fc.array(event, { maxLength: 30, size: 'max' });

interface Asked {
	readonly kind: TurnKind;
	readonly stop: AbortController;
	state: 'waits' | 'runs' | 'ended' | 'left';
	ahead: number | null;
	end: (how: string) => void;
}

const settled = () => new Promise<void>((done) => setImmediate(done));

describe('the Turns, over every mix of arrivals, ends and stops', () => {
	it('never start one past their number, never leave one free while a command waits, and start and count in the order of the line', async () => {
		await holds(
			fc.property(fc.integer({ min: 1, max: 4 }), events, async (first, given) => {
				const on = turns(first);
				// the number as it stands, which a lower one may leave more than it running
				let count = first;
				const asked: Asked[] = [];
				// what a command saw go wrong as it started or left, where a failed expect would only be the command's own fault
				const broken: string[] = [];
				const those = (state: Asked['state']) => asked.filter((a) => a.state === state);
				// those that wait, first to go first: by place, then as they asked
				const inLine = () => ORDER.flatMap((kind) => those('waits').filter((a) => a.kind === kind));
				const ask = (kind: TurnKind) => {
					const own: Asked = {
						kind,
						stop: new AbortController(),
						state: 'waits',
						ahead: null,
						end: () => undefined
					};
					asked.push(own);
					on.run({ kind, signal: own.stop.signal, waiting: (ahead) => (own.ahead = ahead) }, () => {
						if (own.state !== 'waits') broken.push(`started a ${kind} that ${own.state}`);
						// nobody who waits goes before it
						if (inLine()[0] !== own) broken.push(`started a ${kind} out of its turn`);
						// a Turn is free under the number as it stands
						if (those('runs').length >= count)
							broken.push(`started a ${kind} past ${String(count)}`);
						own.state = 'runs';
						return new Promise<void>((done, fail) => {
							own.end = (how) => {
								own.state = 'ended';
								if (how === 'green') done();
								else fail(new Error('fault'));
							};
						});
					}).catch((why: unknown) => {
						if (!(why instanceof LeftLine)) return;
						if (!own.stop.signal.aborted) broken.push(`dropped a ${kind} nobody stopped`);
						own.state = 'left';
					});
				};
				for (const e of given) {
					const stopped = new Set(those('waits'));
					if ('ask' in e) ask(e.ask);
					else if ('end' in e) {
						const running = those('runs');
						running[e.which % running.length]?.end(e.end);
					} else if ('resize' in e) {
						count = e.resize;
						on.resize(count);
					} else {
						const one = asked[e.stop % asked.length];
						one?.stop.abort();
						await settled();
						if (one !== undefined && stopped.has(one)) expect(one.state).toBe('left');
					}
					await settled();
					expect(broken).toEqual([]);
					const waiting = inLine();
					if (waiting.length > 0) expect(those('runs').length).toBeGreaterThanOrEqual(count);
					expect(waiting.map((a) => a.ahead)).toEqual(waiting.map((_, i) => i));
				}
				// no Turn is lost: once each that runs has ended, every command not stopped has run
				while (those('runs').length > 0) {
					for (const one of those('runs')) one.end('green');
					await settled();
				}
				expect(broken).toEqual([]);
				expect(those('waits')).toEqual([]);
			}),
			1000
		);
	});
});
