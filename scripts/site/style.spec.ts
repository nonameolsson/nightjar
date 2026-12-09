import { describe, expect, it } from 'vitest';
import { STYLE } from '../../src/ui-style.js';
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

	it('sets the mono on code alone', () => {
		const uses = SITE_STYLE.split('\n').filter((l) => l.includes('var(--mono)'));
		expect(uses.every((l) => l.startsWith('code, pre'))).toBe(true);
	});
});
