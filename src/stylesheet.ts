// The stylesheet `nightjar ui`'s pages link to, and the ones a page inlines, made apart from text as a `Script` is (src/browser-script.ts): `styleElement` in src/html.ts takes only a `Stylesheet`, and only this module makes one, from rules this program wrote.
import { createHash } from 'node:crypto';
import { escape, html } from './html.js';
import { STYLE } from './ui-style.js';

// CSS this program wrote; never text from outside. Only this module makes one, as it exports the type alone.
class Stylesheet {
	// private, so a Stylesheet is checked by name: an object that only looks like one is a type error
	readonly #css: string;
	constructor(css: string) {
		this.#css = css;
	}
	get css(): string {
		return this.#css;
	}
}
export type { Stylesheet };

// `nightjar ui`'s own stylesheet, the CSS files it ships in src/styles/ (src/ui-style.ts), which its server serves at an address of its own, named for what the file holds: the browser keeps it across pages and visits, and a Nightjar with other styles names another address.
export const PAGE_STYLE_PATH = `/style-${createHash('sha256').update(STYLE).digest('hex').slice(0, 16)}.css`;

// The link to it that every page has in its head. The browser draws nothing until it has it, as when each page held the styles itself.
export const PAGE_STYLE_LINK = html`<link rel="stylesheet" href="${escape(PAGE_STYLE_PATH)}">`;

// A `:root` block of `nightjar ui`'s stylesheet, whole: the light scheme's or the dark one's.
function tokens(scheme: 'light' | 'dark'): string {
	const block = new RegExp(`^:root \\{ color-scheme: ${scheme};.*$`, 'm').exec(STYLE)?.[0];
	if (block === undefined) throw new Error(`src/ui-style.ts has no ${scheme} :root block`);
	return block;
}

// The two `:root` token blocks of `nightjar ui`'s stylesheet, the dark one under a dark scheme, then `rules`. The rules must be a string this program wrote (a literal type, as `as const` gives a template of literals): a `string` that could hold anything is `never` here, so passing one is a type error.
export function withTokens<const T extends string>(
	rules: string extends T ? never : T
): Stylesheet {
	return new Stylesheet(
		`\n${tokens('light')}\n@media (prefers-color-scheme: dark) {\n${tokens('dark')}\n}\n${rules}`
	);
}
