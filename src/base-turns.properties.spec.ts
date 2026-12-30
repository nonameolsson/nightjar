import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { baseTurns } from './base-turns.js';
import { holds } from './fakes/property.js';
import { LeftLine } from './turns.js';

// what happens to the worktree's queue, one after another: a use is asked for, with or without a stop, the one that runs ends, or the work of one is stopped, whether it waits, runs, has ended or has not asked yet
const event = fc.oneof(
	{ weight: 4, arbitrary: fc.record({ ask: fc.constantFrom('plain', 'stoppable', 'stopped') }) },
	{ weight: 3, arbitrary: fc.record({ end: fc.constantFrom('green', 'fault') }) },
	{ weight: 2, arbitrary: fc.record({ stop: fc.nat(99) }) }
);

interface Asked {
	readonly stop: AbortController | null;
	state: 'waits' | 'runs' | 'ended' | 'left';
	told: boolean;
	end: (how: string) => void;
}

const settled = () => new Promise<void>((done) => setImmediate(done));

describe('the base worktree, over every mix of asks, ends and stops', () => {
	it('is used by one at a time, in the order asked, never by one stopped while it waited, and says a use waits when one is before it', async () => {
		await holds(
			fc.property(fc.array(event, { maxLength: 30, size: 'max' }), async (given) => {
				const on = baseTurns();
				const asked: Asked[] = [];
				const broken: string[] = [];
				const those = (state: Asked['state']) => asked.filter((a) => a.state === state);
				const ask = (how: string) => {
					const stop = how === 'plain' ? null : new AbortController();
					if (how === 'stopped') stop?.abort();
					const own: Asked = { stop, state: 'waits', told: false, end: () => undefined };
					const behind = those('waits').length + those('runs').length > 0;
					asked.push(own);
					on.take(
						() => {
							if (own.state !== 'waits') broken.push(`started one that ${own.state}`);
							if (own.stop?.signal.aborted === true) broken.push('started one stopped before');
							if (those('runs').length > 0) broken.push('two used the worktree at once');
							if (those('waits')[0] !== own) broken.push('started one out of its turn');
							own.state = 'runs';
							return new Promise<void>((done, fail) => {
								own.end = (end) => {
									own.state = 'ended';
									if (end === 'green') done();
									else fail(new Error('fault'));
								};
							});
						},
						stop?.signal,
						() => (own.told = true)
					).catch((why: unknown) => {
						if (!(why instanceof LeftLine)) return;
						if (own.stop?.signal.aborted !== true) broken.push('dropped one nobody stopped');
						own.state = 'left';
					});
					if (own.told !== (behind && how !== 'stopped'))
						broken.push(
							`said it ${own.told ? 'waits' : 'starts'} with ${String(behind)} before it`
						);
				};
				for (const e of given) {
					if ('ask' in e) ask(e.ask);
					else if ('end' in e) those('runs')[0]?.end(e.end);
					else asked[e.stop % asked.length]?.stop?.abort();
					await settled();
					expect(broken).toEqual([]);
					// one that waits and is stopped has left, and the worktree is never idle while one waits
					expect(those('waits').filter((a) => a.stop?.signal.aborted === true)).toEqual([]);
					if (those('waits').length > 0) expect(those('runs')).toHaveLength(1);
				}
				while (those('runs').length > 0) {
					those('runs')[0]?.end('green');
					await settled();
				}
				expect(broken).toEqual([]);
				expect(those('waits')).toEqual([]);
			}),
			2_000,
			500
		);
	});
});
