import { describe, expect, it } from 'vitest';
import { STYLE } from '../../src/ui-style.js';
import { needed, ratio, type Rgba } from './contrast.js';
import { SITE_STYLE as SHEET } from './style.js';

const SITE_STYLE = SHEET.css;

const root = (scheme: string) =>
	new RegExp(`^:root \\{ color-scheme: ${scheme};.*$`, 'm').exec(STYLE)?.[0] ?? 'missing';

describe('the site stylesheet', () => {
	it('holds the same two :root token blocks as nightjar ui', () => {
		expect(SITE_STYLE).toContain(root('light'));
		expect(SITE_STYLE).toContain(root('dark'));
	});

	it('has no colour literal outside them', () => {
		const rest = SITE_STYLE.replace(root('light'), '').replace(root('dark'), '');
		expect(rest).not.toMatch(/#[0-9a-f]{3,8}\b/i);
		expect(rest).not.toMatch(/\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/);
	});

	it("draws the Changelog's kind tags in tokens that pass AA, in light and dark", () => {
		const rule = /^\.kind \{ (.*) \}$/m.exec(SITE_STYLE)?.[1] ?? '';
		const name = (property: string) =>
			new RegExp(`(?:^|; )${property}: var\\(--([a-z0-9-]+)\\)`).exec(rule)?.[1] ?? 'missing';
		// a token's opaque colour in a scheme's :root block
		const token = (scheme: string, from: string): Rgba => {
			const hex = new RegExp(`--${from}: #([0-9a-f]{6})\\b`).exec(root(scheme))?.[1];
			if (hex === undefined) throw new Error(`no --${from} in the ${scheme} scheme`);
			const [r = 0, g = 0, b = 0] = [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16));
			return [r, g, b, 1];
		};
		const [size, weight] = [12, 600];
		for (const scheme of ['light', 'dark'])
			expect(
				ratio(token(scheme, name('color')), token(scheme, name('background'))),
				scheme
			).toBeGreaterThanOrEqual(needed(size, weight));
		// the sizes the ratio is held to are the rule's own
		expect(rule).toContain(`font-size: ${String(size)}px; font-weight: ${String(weight)}`);
	});

	it('sets the mono on code alone', () => {
		const uses = SITE_STYLE.split('\n').filter((l) => l.includes('var(--mono)'));
		expect(uses.every((l) => l.startsWith('code, pre'))).toBe(true);
	});
});
