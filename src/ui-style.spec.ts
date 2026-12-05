import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STYLE } from './ui-style.js';

// The page-level checks (hit areas, the type ramp, Hue-Plus-Shape) read the stylesheet as served, in ui.spec.ts.
describe('the page stylesheet', () => {
	it('holds light tokens on :root and dark ones under the machine’s dark scheme, and nothing else decides', () => {
		expect(STYLE).toMatch(/^:root \{ color-scheme: light;/m);
		expect(STYLE).toContain('@media (prefers-color-scheme: dark) {\n:root { color-scheme: dark;');
		expect(STYLE).not.toContain('data-theme');
	});

	it('has no banner and draws no image but the data: icon mask', () => {
		expect(STYLE).not.toContain('.banner');
		expect(STYLE).not.toContain('background-image');
		expect(STYLE).not.toMatch(/url\((?!"data:)/);
	});

	it('has no theme switch', () => {
		expect(STYLE).not.toContain('#themes');
	});

	it('keeps the mark in the bar of every page on a phone', () => {
		const phone = STYLE.split('@media (max-width: 760px) {')[1]?.split('\n}')[0] ?? '';
		expect(phone).toContain('.mark {');
		expect(phone).not.toMatch(/\.mark \{[^}]*display: none/);
	});

	it('underlines a link in a spec, as the page’s other text links are', () => {
		expect(STYLE).toMatch(/[,{]?\s?\.md a\.ext[^{]*\{ text-decoration: underline; \}/);
	});

	it('sets a Shelf card’s date apart from its Give the Go, and a Pull request card’s link apart from its time, on the Board and on Today', () => {
		expect(STYLE).toContain(
			'.mat:is([data-state="shelf"], [data-state="pull"]) .clock, .band .entry.pull .clock { align-items: center; display: flex; flex-wrap: wrap; gap: 4px 12px;'
		);
		// the time and cost stay together when they wrap under the link
		expect(STYLE).toContain('.entry.pull .clock > span { white-space: nowrap; }');
		expect(STYLE).toContain(
			'.now p.merged-pr { align-items: center; display: flex; flex-wrap: wrap; gap: 4px 12px; }'
		);
	});

	it('leaves Done’s Tickets and cost split to the Board, so Running starts sooner', () => {
		expect(STYLE).toContain(
			'.band:is([data-band="yours"], [data-band="done"]) .eggcell, .band[data-band="done"] .entry > details.cost { display: none; }'
		);
	});

	it('draws the Measures bars, columns and baseline in one Ink mix strong enough for a graphic on Paper in both schemes', () => {
		// 55% Ink measures 3.49:1 on light Paper and 4.03:1 on dark, over WCAG 1.4.11's 3:1
		expect(STYLE).toContain('--bar: color-mix(in oklab, var(--ink) 55%, var(--bg));');
		expect(STYLE).toContain('.lostbar i, .meter i { background: var(--bar);');
		expect(STYLE).toContain('.columns li i { background: var(--bar);');
		expect(STYLE).toMatch(/\.columns \{[^}]*border-bottom: 1px solid var\(--bar\);/);
		expect(STYLE).not.toMatch(/color-mix\(in oklab, var\(--ink\) 45%/);
	});

	it('reaches a figure’s definition by a box around its name, so the figure does not move and the focus ring keeps to the name', () => {
		expect(STYLE).toContain(
			'.define > summary::after { content: ""; inset: -4px 0; position: absolute; }'
		);
		const touch = STYLE.split('@media (pointer: coarse) {')[1]?.split('\n}')[0] ?? '';
		expect(touch).toContain('.define > summary::after { inset-block: -14px; }');
	});

	it('holds the same colours as DESIGN.md, which is derived from it', () => {
		// a colour token on :root: a hex or rgba value, not a mix, a share, a shadow or a font
		const tokens = (scheme: 'light' | 'dark'): Record<string, string> => {
			const root =
				STYLE.match(new RegExp(`^:root \\{ color-scheme: ${scheme};(.*)\\}$`, 'm'))?.[1] ?? '';
			return Object.fromEntries(
				[...root.matchAll(/--([\w-]+): (#[0-9a-f]+|rgba\([^)]*\));/gi)].map(
					([, k = '', v = '']) => [k, v]
				)
			);
		};
		// DESIGN.md's frontmatter `colors:`, by scheme: `    key: "value"` under `  light:` and `  dark:`
		const front =
			readFileSync(new URL('../DESIGN.md', import.meta.url), 'utf8').split('\n---')[0] ?? '';
		const colors = (scheme: 'light' | 'dark'): Record<string, string> => {
			const block = front.split(`\n  ${scheme}:\n`)[1]?.split(/\n(?! {4})/)[0] ?? '';
			return Object.fromEntries(
				[...block.matchAll(/^ {4}([\w-]+): "([^"]+)"$/gm)].map(([, k = '', v = '']) => [k, v])
			);
		};
		expect(colors('light')).toEqual(tokens('light'));
		expect(colors('dark')).toEqual(tokens('dark'));
		expect(Object.keys(tokens('light')).length).toBeGreaterThan(10);
	});
});
