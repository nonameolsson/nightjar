// Markup the page writes, kept apart from text by its type. `html` is a tagged template that takes only markup (an `Html`: from `html` itself, from `escape`, or from `scriptElement` for a page's script), a number, a string this program wrote itself (a literal type), and arrays of those; so text from anywhere else reaches the page only through `escape`, and a value left unescaped is a type error rather than a hole for a Tracker body to put a tag through.
// At run time an `Html` is the string it holds, and `html` joins its parts as a template literal does (an array with nothing between its items), so a page is built, tested and sent as a string as before. Why the page is written this way rather than with a framework: docs/adr/0032-the-page-stays-server-drawn-markup-typed-apart-from-text.md.

declare const marked: unique symbol;
export type Html = string & { readonly [marked]: true };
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

export function html<const T extends readonly unknown[]>(
	strings: TemplateStringsArray,
	...values: T & { readonly [K in keyof T]: Safe<T[K]> }
): Html {
	let out = strings[0] ?? '';
	values.forEach((value: unknown, i: number) => {
		out += part(value as HtmlValue) + (strings[i + 1] ?? '');
	});
	return out as Html;
}

// Text: any string that is not already markup. Markup passed where text is wanted is a type error, so nothing is escaped twice.
export type Text = string & { readonly [marked]?: never };

// Text as the page shows it: every character that could open a tag, end an attribute or start an entity is written as a character reference.
export const escape = (text: Text): Html =>
	text.replace(/[&<>"']/g, (c) => `&#${String(c.charCodeAt(0))};`) as Html;

declare const code: unique symbol;
// Code this program wrote to run in the page, which src/browser-script.ts makes: never text from outside.
export type Script = string & { readonly [code]: true };

// A script as the page inlines it, in an element of its own; a `</script` in it is written `<\/script`, so nothing in it can end the element early.
export const scriptElement = (js: Script): Html =>
	`<script>${js.replace(/<\/(script)/gi, '<\\/$1')}</script>` as Html;

// Markup pieces joined with markup between them.
export const joinHtml = (parts: readonly Html[], separator: Html | '' = ''): Html =>
	parts.join(separator) as Html;

// Markup split at a marker of markup, such as a comment the page splits its panels at; each piece is markup as the whole was.
export const splitHtml = (markup: Html, at: Html): Html[] => markup.split(at) as Html[];
