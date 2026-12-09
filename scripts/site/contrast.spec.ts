import { describe, expect, it } from 'vitest';
import { background, luminance, needed, over, ratio, shortfalls, type Sample } from './contrast.js';

const white = [255, 255, 255, 1] as const;
const black = [0, 0, 0, 1] as const;

const sample = (change: Partial<Sample>): Sample => ({
	where: 'main.article > p',
	text: 'Some words',
	color: [55, 53, 47, 1],
	layers: [[255, 255, 255, 1]],
	size: 15,
	weight: 400,
	...change
});

describe('ratio', () => {
	it('is 21:1 for black on white and 1:1 for a colour on itself', () => {
		expect(ratio(black, white)).toBeCloseTo(21, 5);
		expect(ratio(white, black)).toBeCloseTo(21, 5);
		expect(ratio(white, white)).toBe(1);
	});

	it("reads WCAG's luminance", () => {
		expect(luminance(white)).toBeCloseTo(1, 5);
		expect(luminance([118, 118, 118, 1])).toBeCloseTo(0.1812, 3);
		// #767676 on white is the lightest grey that reaches 4.5:1
		expect(ratio([118, 118, 118, 1], white)).toBeGreaterThanOrEqual(4.5);
		expect(ratio([119, 119, 119, 1], white)).toBeLessThan(4.5);
	});
});

describe('over', () => {
	it('paints a half-clear colour halfway over what is under it', () => {
		expect(over([0, 0, 0, 0.5], white)).toEqual([127.5, 127.5, 127.5, 1]);
	});

	it('leaves the bottom alone under a clear top, and hides it under an opaque one', () => {
		expect(over([0, 0, 0, 0], white)).toEqual(white);
		expect(over(black, white)).toEqual(black);
	});
});

describe('background', () => {
	it('paints the layers from the outermost in', () => {
		expect(background([[0, 0, 0, 0.5], white])).toEqual([127.5, 127.5, 127.5, 1]);
		expect(background([black, white])).toEqual(black);
	});
});

describe('needed', () => {
	it('asks 4.5:1 of running text and 3:1 of large text', () => {
		expect(needed(15, 400)).toBe(4.5);
		expect(needed(21, 400)).toBe(4.5);
		expect(needed(21, 700)).toBe(3);
		expect(needed(24, 400)).toBe(3);
	});
});

describe('shortfalls', () => {
	it('passes text that reaches AA', () => {
		expect(shortfalls([sample({})])).toEqual([]);
	});

	it('names text that falls short, with its ratio and the ratio it needs', () => {
		// the dark scheme's accent on its background
		const accent = sample({ color: [42, 127, 216, 1], layers: [[25, 25, 25, 1]], text: 'a link' });
		expect(shortfalls([accent])).toEqual([
			'main.article > p "a link": 4.29:1, under the 4.5:1 AA needs'
		]);
		expect(shortfalls([{ ...accent, size: 30, weight: 700 }])).toEqual([]);
	});

	it('reads half-clear text against the background it is painted on', () => {
		expect(shortfalls([sample({ color: [0, 0, 0, 0.2] })])).toHaveLength(1);
	});

	it('fails text with no opaque background under it', () => {
		expect(shortfalls([sample({ layers: [[0, 0, 0, 0.5]] })])).toEqual([
			'main.article > p "Some words": no opaque background under it'
		]);
	});
});
