import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { needed, ratio, type Rgba } from './contrast.js';
import { HOME } from './home.js';

const STYLE = readFileSync('scripts/site/style.css', 'utf8');

const rule = (selector: string): string =>
	STYLE.split(`\n${selector} {\n`)[1]?.split('\n}')[0] ?? 'missing';
const hex = (value: string): Rgba => {
	const digits = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(value)?.[1];
	if (digits === undefined) throw new Error(`${value} is not a hex color`);
	const six = digits.length === 3 ? digits.replace(/./g, '$&$&') : digits;
	const [r = 0, g = 0, b = 0] = [0, 2, 4].map((at) => parseInt(six.slice(at, at + 2), 16));
	return [r, g, b, 1];
};
// a custom property of a rule in each scheme, light then dark
const both = (selector: string, name: string): readonly [Rgba, Rgba] => {
	const value = new RegExp(`--${name}: ([^;]+);`).exec(rule(selector))?.[1] ?? 'missing';
	const [light = value, dark = value] = /^light-dark\((.+), (.+)\)$/.exec(value)?.slice(1) ?? [];
	return [hex(light), hex(dark)];
};
const text = needed(17, 400);

describe('the site stylesheet', () => {
	it("takes its colors and fonts from the showcase page's, and loads nothing else", () => {
		const home = readFileSync(join(HOME, 'style.css'), 'utf8');
		const value = (sheet: string, name: string) =>
			new RegExp(`--${name}: ([^;]+);`).exec(sheet)?.[1] ?? 'missing';
		for (const name of ['pink', 'ox', 'butter', 'pen', 'pen-down'])
			expect(value(STYLE, name), name).toBe(value(home, name));
		const urls = [...STYLE.matchAll(/url\('([^']+)'\)/g)].map(([, url = '']) => url);
		expect(urls).toHaveLength(2);
		for (const url of urls) expect(existsSync(join(HOME, url.replace('../', ''))), url).toBe(true);
	});

	it('draws text on the page in colors that pass AA, in light and dark', () => {
		for (const at of [0, 1] as const)
			for (const ink of ['ink', 'soft', 'strong', 'link'])
				for (const paper of ['paper', 'tint'])
					expect(
						ratio(both(':root', ink)[at], both(':root', paper)[at]),
						`${ink} on ${paper}, ${at === 0 ? 'light' : 'dark'}`
					).toBeGreaterThanOrEqual(text);
	});

	it.each(['evening', 'night', 'morning', 'factory'])(
		'draws the words on the %s sky in a color that passes AA, in light and dark',
		(sky) => {
			const selector = `[data-sky='${sky}']`;
			for (const at of [0, 1] as const)
				expect(ratio(both(selector, 'on')[at], both(selector, 'sky')[at])).toBeGreaterThanOrEqual(
					text
				);
		}
	);

	it('draws the focus ring from what is around a control, at 3:1 or more', () => {
		expect(rule(':focus-visible')).toContain('outline: 3px solid var(--ring);');
		expect(rule(':root')).toContain('--ring: var(--ink);');
		expect(STYLE).toContain('.sky,\n.top,\n.skip {\n\t--ring: var(--on);');
		const back = (selector: string): readonly [Rgba, Rgba] => {
			const value = /background: ([^;]+);/.exec(rule(selector))?.[1] ?? 'missing';
			const token = /^var\(--(.+)\)$/.exec(value)?.[1];
			if (token !== undefined) return both(':root', token);
			const [light = value, dark = value] =
				/^light-dark\((.+), (.+)\)$/.exec(value)?.slice(1) ?? [];
			return [hex(light), hex(dark)];
		};
		for (const at of [0, 1] as const) {
			for (const surface of ['paper', 'tint', 'panel'])
				expect(
					ratio(both(':root', 'ink')[at], both(':root', surface)[at]),
					surface
				).toBeGreaterThanOrEqual(3);
			for (const selector of ['.front', '.route', '.help', '.board'])
				expect(
					ratio(both(selector, 'ring')[at], back(selector)[at]),
					selector
				).toBeGreaterThanOrEqual(3);
		}
	});

	it("draws the Changelog's kind tags in white that passes AA", () => {
		expect(rule('.kind')).toContain('color: #fff');
		const pen = both(':root', 'pen')[0];
		const [added, fixed] = ['.kind-added', '.kind-fixed'].map((s) =>
			hex(/background: ([^;]+);/.exec(rule(s))?.[1] ?? 'missing')
		);
		for (const back of [pen, added, fixed])
			expect(ratio(hex('#fff'), back ?? pen)).toBeGreaterThanOrEqual(text);
	});
});
