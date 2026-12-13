import { describe, expect, it } from 'vitest';
import { styleElement } from './html.js';
import { PAGE_STYLESHEET, withTokens } from './stylesheet.js';
import { STYLE } from './ui-style.js';

const root = (scheme: string) =>
	new RegExp(`^:root \\{ color-scheme: ${scheme};.*$`, 'm').exec(STYLE)?.[0] ?? 'missing';

describe('withTokens', () => {
	it("puts nightjar ui's light tokens first, its dark ones under a dark scheme, then the rules", () => {
		const { css } = withTokens('p { color: var(--ink); }');
		expect(css).toBe(
			`\n${root('light')}\n@media (prefers-color-scheme: dark) {\n${root('dark')}\n}\np { color: var(--ink); }`
		);
	});

	it('takes only rules this program wrote', () => {
		const text: string = 'p { color: red; }';
		// never run: the call is here for the type checker, which refuses it
		// @ts-expect-error -- a string that could hold anything is not a literal
		const refused = () => withTokens(text);
		expect(refused).toBeTypeOf('function');
	});
});

describe('PAGE_STYLESHEET', () => {
	it("is nightjar ui's stylesheet, the files of src/styles/ joined, inlined whole in one style element", () => {
		expect(PAGE_STYLESHEET.css).toBe(STYLE);
		expect(styleElement(PAGE_STYLESHEET)).toBe(`<style>${STYLE}</style>`);
	});
});
