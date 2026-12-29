// Markup the page writes, kept apart from text by its type. `html` is a tagged template that takes only markup (an `Html`: from `html` itself, from `escape`, from `scriptElement` for a page's script, or from `styleElement` for its stylesheet), a number, a string this program wrote itself (a literal type), and arrays of those; so text from anywhere else reaches the page only through `escape`, and a value left unescaped is a type error rather than a hole for a Tracker body to put a tag through.
// At run time an `Html` is the string it holds, and `html` joins its parts as a template literal does (an array with nothing between its items), so a page is built, tested and sent as a string as before. Why the page is written this way rather than with a framework: docs/adr/0032-the-page-stays-server-drawn-markup-typed-apart-from-text.md.

import type { Script } from './browser-script.js';
import type { Stylesheet } from './stylesheet.js';

declare const marked: unique symbol;
export type Html = string & { readonly [marked]: true };

// The one place a string becomes markup: every function below that makes `Html` goes through it, and it is not exported.
// eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- the one cast that makes markup, as above
const markup = (built: string): Html => built as Html;
export type HtmlValue = Html | number | string | readonly HtmlValue[];

// What a value of `html` may be: markup, a number, a string this program wrote (a literal, or a union of literals such as a class name or a Standing), or an array of those. A `string` that could hold anything is `never` here, so passing one is a type error.
type Safe<V> = V extends Html | number
	? V
	: V extends string
		? string extends V
			? never
			: V
		: V extends readonly unknown[]
			? { readonly [K in keyof V]: Safe<V[K]> }
			: never;

const part = (value: HtmlValue): string =>
	typeof value === 'object' ? value.map(part).join('') : String(value);

// What a caller may pass is the first signature, which the type checker holds each value to; the body reads them as what that check leaves, markup, numbers and strings.
export function html<const T extends readonly unknown[]>(
	strings: TemplateStringsArray,
	...values: T & { readonly [K in keyof T]: Safe<T[K]> }
): Html;
export function html(strings: TemplateStringsArray, ...values: readonly HtmlValue[]): Html {
	let out = strings[0] ?? '';
	values.forEach((value, i) => {
		out += part(value) + (strings[i + 1] ?? '');
	});
	return markup(out);
}

// Text: any string that is not already markup. Markup passed where text is wanted is a type error, so nothing is escaped twice.
export type Text = string & { readonly [marked]?: never };

// Text as the page shows it: every character that could open a tag, end an attribute or start an entity is written as a character reference.
export const escape = (text: Text): Html =>
	markup(text.replace(/[&<>"']/g, (c) => `&#${String(c.charCodeAt(0))};`));

// A script as the page inlines it, in an element of its own; a `</script` in it is written `<\/script`, so nothing in it can end the element early.
export const scriptElement = (js: Script): Html =>
	markup(`<script>${js.source.replace(/<\/(script)/gi, '<\\/$1')}</script>`);

// The head's one script, the theme (src/browser/theme.ts), marked apart from the body's scripts, which run after the page is drawn
export const headScriptElement = (js: Script): Html =>
	markup(`<script data-head>${js.source.replace(/<\/(script)/gi, '<\\/$1')}</script>`);

// A stylesheet as the page inlines it, in an element of its own; a `</style` in it is written `<\/style`, so nothing in it can end the element early. A `Stylesheet` only src/stylesheet.ts makes, from rules this program wrote, as a `Script` only src/browser-script.ts makes.
export const styleElement = (sheet: Stylesheet): Html =>
	markup(`<style>${sheet.css.replace(/<\/(style)/gi, '<\\/$1')}</style>`);

// Markup pieces joined with markup between them.
export const joinHtml = (parts: readonly Html[], separator: Html | '' = ''): Html =>
	markup(parts.join(separator));

// Markup split at a marker of markup, such as a comment the page splits its panels at; each piece is markup as the whole was.
export const splitHtml = (whole: Html, at: Html): Html[] => whole.split(at).map(markup);

// Markup whose links to a place on its own page (`href="#name"`) lead elsewhere: `to` gives the attributes that stand for the `href`. Text holds no quote (`escape`), so none in it reads as a link.
export const withPlaces = (whole: Html, to: (name: string) => Html): Html =>
	markup(whole.replace(/(?<= )href="#([^"]+)"/g, (_, name: string) => to(name)));

// Markup whose links to a Session's own page (`href="/sessions/<id>"`, at a line of it or not) lead elsewhere: `to` gives the attributes that stand for the `href`. A link to two tries compared (`?with=`) stays as it is.
export const withSessions = (
	whole: Html,
	to: (session: string, line: string | null) => Html
): Html =>
	markup(
		whole.replace(
			/(?<= )href="\/sessions\/([\w-]+)(?:\?from=[a-z]+)?(?:#((?:passage|call)-\d+))?"/g,
			(_, session: string, line: string | undefined) => to(session, line ?? null)
		)
	);

// Text with its `backticked` words as code; a backtick with no partner stays as it is.
export const withCode = (text: string): Html => {
	const parts: Html[] = [];
	let from = 0;
	for (const m of text.matchAll(/`([^`]*)`/g)) {
		parts.push(escape(text.slice(from, m.index)), html`<code>${escape(m[1] ?? '')}</code>`);
		from = m.index + m[0].length;
	}
	parts.push(escape(text.slice(from)));
	return joinHtml(parts);
};
