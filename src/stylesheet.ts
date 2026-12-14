// A stylesheet a page inlines, made apart from text as a `Script` is (src/browser-script.ts): `styleElement` in src/html.ts takes only a `Stylesheet`, and only this module makes one, from rules this program wrote.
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

// `nightjar ui`'s own stylesheet, the CSS files it ships in src/styles/ (src/ui-style.ts), which every page of it inlines.
export const PAGE_STYLESHEET = new Stylesheet(STYLE);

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
