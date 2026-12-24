// The scripts `nightjar ui` runs in the browser are TypeScript files under src/browser/, checked against the DOM (each page's tsconfig.<page>.json there names the files that page runs together). The pages inline them: `browserScript` reads one as JavaScript, and `serverValues` writes the server's values a script reads ahead of it.
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

// Code this program wrote, or ships, to run in the page; never text from outside. Only this module makes one, as it exports the type alone, and `scriptElement` in src/html.ts inlines it.
class Script {
	// private, so a Script is checked by name: an object that only looks like one is a type error
	readonly #source: string;
	constructor(source: string) {
		this.#source = source;
	}
	get source(): string {
		return this.#source;
	}
}
export type { Script };

const script = (js: string) => new Script(js);

// TypeScript's transpileModule, read from the module as it loads: the package is a dev dependency, so a built package never reaches here.
function transpile(source: string): string {
	const ts: unknown = createRequire(import.meta.url)('typescript');
	if (
		typeof ts !== 'object' ||
		ts === null ||
		!('transpileModule' in ts) ||
		!('ScriptTarget' in ts)
	)
		throw new Error('typescript has no transpileModule');
	const { transpileModule, ScriptTarget } = ts;
	const target =
		typeof ScriptTarget === 'object' && ScriptTarget !== null && 'ES2024' in ScriptTarget
			? ScriptTarget.ES2024
			: undefined;
	if (typeof transpileModule !== 'function' || typeof target !== 'number')
		throw new Error('typescript has no transpileModule for ES2024');
	const out: unknown = Reflect.apply(transpileModule, ts, [
		source,
		{ compilerOptions: { target } }
	]);
	if (
		typeof out !== 'object' ||
		out === null ||
		!('outputText' in out) ||
		typeof out.outputText !== 'string'
	)
		throw new Error('typescript gave no outputText');
	return out.outputText;
}

// A built package holds dist/browser/<name>.js, which `npm run build` compiles; a checkout run from src (the specs, `npm run ui:dev`) compiles the .ts here with the TypeScript it develops with, so both read the same JavaScript.
export function browserScript(name: string): Script {
	const built = new URL(`./browser/${name}.js`, import.meta.url);
	if (existsSync(built)) return tidy(readFileSync(built, 'utf8'));
	const source = readFileSync(new URL(`./browser/${name}.ts`, import.meta.url), 'utf8');
	return tidy(transpile(source));
}

// The scripts run as classic scripts, as they ran when the page held them as strings: the strict prologue TypeScript adds would change that, and a source map comment points at nothing in a page.
const tidy = (js: string) =>
	script(js.replace(/^"use strict";\n/, '').replace(/\n\/\/# sourceMappingURL=.*\n?$/, '\n'));

// One `const` per value, ahead of the script that reads it: a function as its own source, so it runs in the browser as written and uses nothing from outside itself, else the value as JSON. Each name is declared for the browser in src/browser/<page>-values.d.ts.
export function serverValues(values: Readonly<Record<string, unknown>>): Script {
	return script(
		Object.entries(values)
			.map(
				([name, value]) =>
					`const ${name} = ${typeof value === 'function' ? String(value) : JSON.stringify(value)};\n`
			)
			.join('')
	);
}

// Scripts run one after another, as one.
export const joinScripts = (...parts: readonly Script[]): Script =>
	script(parts.map((p) => p.source).join(''));

// Idiomorph (0BSD, a runtime dependency), which src/browser/morph.ts calls to put a live event's markup into the page by changing only what changed. A page that swaps on a live event inlines it in a script of its own; it defines one global, `Idiomorph`, and touches nothing as it loads.
export const MORPH_SCRIPT = script(
	readFileSync(
		createRequire(import.meta.url).resolve('idiomorph/dist/idiomorph.min.js'),
		'utf8'
	).trim()
);

// A tab stop on each box of code or table that scrolls sideways (src/browser/scrollers.ts), for the pages that hold one: the views' page, an Article and a Workflow template.
export const SCROLLERS_SCRIPT = browserScript('scrollers');
