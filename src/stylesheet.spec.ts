import { describe, expect, it } from 'vitest';
import { PAGE_STYLE_LINK, PAGE_STYLE_PATH, withTokens } from './stylesheet.js';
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

describe('the page’s own stylesheet', () => {
	it('has an address named for what it holds, which its link points at', () => {
		expect(PAGE_STYLE_PATH).toMatch(/^\/style-[0-9a-f]{16}\.css$/);
		expect(PAGE_STYLE_LINK).toBe(`<link rel="stylesheet" href="${PAGE_STYLE_PATH}">`);
	});
});
