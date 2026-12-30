// The Turns, through what a caller sees: which command starts next, what it gets back, and how many wait ahead of it. Each command is a promise the spec ends by hand, so nothing here waits on a clock.
import { describe, expect, it } from 'vitest';
import { LeftLine, turns, type TurnKind } from './turns.js';

// Everything already settled has been passed on once this answers.
const settled = () => new Promise<void>((done) => setImmediate(done));

// The commands of one spec over `count` Turns: which started, in order, and each one's end in the spec's hand.
function line(count: number) {
	const on = turns(count);
	const started: string[] = [];
	const ends = new Map<string, { green: (answer: string) => void; fault: (why: Error) => void }>();
	const ask = (name: string, kind: TurnKind = 'other') => {
		const stop = new AbortController();
		const ahead: number[] = [];
		const got = on.run(
			{ kind, signal: stop.signal, waiting: (n) => ahead.push(n) },
			() =>
				new Promise<string>((green, fault) => {
					started.push(name);
					ends.set(name, { green, fault });
				})
		);
		// a spec that does not look at the end leaves no rejection behind
		got.catch(() => undefined);
		return { got, ahead, stop: () => stop.abort() };
	};
	const end = async (name: string) => {
		ends.get(name)?.green(`${name} ended`);
		await settled();
	};
	const fails = async (name: string) => {
		ends.get(name)?.fault(new Error(`${name} threw`));
		await settled();
	};
	return { on, started, ask, end, fails };
}

describe('the Turns', () => {
	it('answers with what the command answers', async () => {
		const { ask, end } = line(1);
		const { got } = ask('a');
		await end('a');
		expect(await got).toBe('a ended');
	});

	it('starts a command at once while a Turn is free, and tells it of no wait', () => {
		const { ask, started } = line(2);
		const a = ask('a');
		const b = ask('b');
		// with nothing awaited, as before there were Turns
		expect(started).toEqual(['a', 'b']);
		expect([a.ahead, b.ahead]).toEqual([[], []]);
	});

	it('runs no more than its number at once, and starts the next as each ends', async () => {
		const { ask, started, end } = line(3);
		for (const name of ['a', 'b', 'c', 'd', 'e']) ask(name);
		expect(started).toEqual(['a', 'b', 'c']);
		await end('b');
		expect(started).toEqual(['a', 'b', 'c', 'd']);
		await end('a');
		expect(started).toEqual(['a', 'b', 'c', 'd', 'e']);
	});

	it('starts those in the base worktree first, then a Flake re-run, then the rest, each in the order asked', async () => {
		const { ask, started, end } = line(1);
		ask('running');
		ask('check 1');
		ask('re-run 1', 'flakeRerun');
		ask('base 1', 'baseWorktree');
		ask('check 2');
		ask('base 2', 'baseWorktree');
		ask('re-run 2', 'flakeRerun');
		const order = ['base 1', 'base 2', 're-run 1', 're-run 2', 'check 1', 'check 2'];
		for (const name of ['running', ...order]) await end(name);
		expect(started).toEqual(['running', ...order]);
	});

	it('gives the Turn back when the command rejects or throws, and tells only its own caller', async () => {
		const { on, ask, started, fails } = line(1);
		const a = ask('a');
		const thrown = on.run({ kind: 'other' }, () => {
			throw new Error('before any promise');
		});
		const c = ask('c');
		const caught = expect(thrown).rejects.toThrow('before any promise');
		await fails('a');
		await expect(a.got).rejects.toThrow('a threw');
		await caught;
		expect(started).toEqual(['a', 'c']);
		await fails('c');
		await expect(c.got).rejects.toThrow('c threw');
	});

	it('takes a stopped command out of the line at once, and never starts it', async () => {
		const { ask, started, end } = line(1);
		ask('a');
		const b = ask('b');
		ask('c');
		b.stop();
		// while a still runs
		await expect(b.got).rejects.toThrow(LeftLine);
		expect(started).toEqual(['a']);
		await end('a');
		expect(started).toEqual(['a', 'c']);
	});

	it('never starts a command whose work was stopped before it asked, though a Turn is free', async () => {
		const { on, started, ask } = line(1);
		await expect(
			on.run({ kind: 'other', signal: AbortSignal.abort() }, () => Promise.resolve('ran'))
		).rejects.toThrow(LeftLine);
		ask('next');
		expect(started).toEqual(['next']);
	});

	it('keeps the Turn of a stopped command that runs until it ends, and gives it back then', async () => {
		const { ask, started, end } = line(1);
		const a = ask('a');
		ask('b');
		a.stop();
		await settled();
		expect(started).toEqual(['a']);
		await end('a');
		expect(await a.got).toBe('a ended');
		expect(started).toEqual(['a', 'b']);
	});

	it('starts those that wait at once when the number is raised', () => {
		const { on, ask, started } = line(1);
		ask('a');
		ask('b');
		ask('c');
		const d = ask('d');
		// with nothing ended
		on.resize(3);
		expect(started).toEqual(['a', 'b', 'c']);
		expect(d.ahead).toEqual([2, 0]);
	});

	it('lets those that run finish when the number is lowered, and starts no other until fewer than the new number run', async () => {
		const { on, ask, started, end } = line(3);
		for (const name of ['a', 'b', 'c', 'd']) ask(name);
		on.resize(2);
		ask('e');
		expect(started).toEqual(['a', 'b', 'c']);
		// two run, which is the new number
		await end('a');
		expect(started).toEqual(['a', 'b', 'c']);
		await end('b');
		expect(started).toEqual(['a', 'b', 'c', 'd']);
		await end('c');
		expect(started).toEqual(['a', 'b', 'c', 'd', 'e']);
	});

	it('tells each command how many wait ahead of it, each time that changes', async () => {
		const { ask, end } = line(1);
		ask('running');
		const b = ask('b');
		const c = ask('c');
		const d = ask('d');
		expect([b.ahead, c.ahead, d.ahead]).toEqual([[0], [1], [2]]);
		// one that goes before them all
		ask('base', 'baseWorktree');
		expect([b.ahead, c.ahead, d.ahead]).toEqual([
			[0, 1],
			[1, 2],
			[2, 3]
		]);
		c.stop();
		// b had one ahead before and has one still, so it is told nothing
		expect([b.ahead, d.ahead]).toEqual([
			[0, 1],
			[2, 3, 2]
		]);
		await end('running');
		expect([b.ahead, d.ahead]).toEqual([
			[0, 1, 0],
			[2, 3, 2, 1]
		]);
	});
});
