import { describe, expect, it } from 'vitest';
import { Kept } from './kept.js';

// a Kept on a clock the spec moves, with a read that counts how often it ran
function world() {
	let now = 0;
	const kept = new Kept(() => now, 2);
	let reads = 0;
	const read = (value: string) => () => {
		reads += 1;
		return Promise.resolve(value);
	};
	return {
		kept,
		read,
		reads: () => reads,
		later: (ms: number) => {
			now += ms;
		}
	};
}

describe('Kept', () => {
	it('reads once while the stamp holds', async () => {
		const { kept, read, reads } = world();
		expect(await kept.get('a', 's1', read('x'))).toBe('x');
		expect(await kept.get('a', 's1', read('y'))).toBe('x');
		expect(reads()).toBe(1);
	});

	it('reads again once the stamp changes', async () => {
		const { kept, read } = world();
		await kept.get('a', 's1', read('x'));
		expect(await kept.get('a', 's2', read('y'))).toBe('y');
	});

	it('reads again once the answer ran out', async () => {
		const { kept, read, later } = world();
		await kept.get('a', 's1', read('x'), { lasts: 10 });
		later(9);
		expect(await kept.get('a', 's1', read('y'), { lasts: 10 })).toBe('x');
		later(1);
		expect(await kept.get('a', 's1', read('z'), { lasts: 10 })).toBe('z');
	});

	it('does not keep an answer `keep` refuses', async () => {
		const { kept, read, reads } = world();
		const keep = (v: string) => v !== 'pending';
		await kept.get('a', 's1', read('pending'), { keep });
		await kept.get('a', 's1', read('pending'), { keep });
		expect(reads()).toBe(2);
	});

	it('forgets the answer kept longest past its size', async () => {
		const { kept, read, reads } = world();
		await kept.get('a', 's', read('1'));
		await kept.get('b', 's', read('2'));
		await kept.get('c', 's', read('3'));
		await kept.get('a', 's', read('1'));
		expect(reads()).toBe(4);
	});

	it('keeps nothing from a read that failed', async () => {
		const { kept, read, reads } = world();
		await expect(kept.get('a', 's', () => Promise.reject(new Error('no')))).rejects.toThrow('no');
		await kept.get('a', 's', read('x'));
		expect(reads()).toBe(1);
	});

	it('holds an answer `put` kept, which `get` gives without reading, until the stamp changes', async () => {
		const { kept, read, reads } = world();
		expect(kept.holds('a', 's1')).toBe(false);
		kept.put('a', 's1', 'x');
		expect(kept.holds('a', 's1')).toBe(true);
		expect(await kept.get('a', 's1', read('y'))).toBe('x');
		expect(reads()).toBe(0);
		expect(kept.holds('a', 's2')).toBe(false);
		expect(await kept.get('a', 's2', read('y'))).toBe('y');
	});

	it('forgets the answer kept longest once `put` passes the most it keeps', () => {
		const { kept } = world();
		kept.put('a', 's', 1);
		kept.put('b', 's', 2);
		kept.put('c', 's', 3);
		expect(['a', 'b', 'c'].map((k) => kept.holds(k, 's'))).toEqual([false, true, true]);
	});
});
