// The scripts `nightjar ui` runs in the browser are TypeScript files under src/browser/, checked against the DOM (each page's tsconfig.<page>.json there names the files that page runs together). The pages inline them: `browserScript` reads one as JavaScript, and `serverValues` writes the server's values a script reads ahead of it.
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Script } from './html.js';

// The one place a Script is made: every script below is code this program wrote or ships, never text from outside.
const script = (js: string) => js as Script;

type Transpiler = {
	transpileModule: (
		source: string,
		options: { compilerOptions: { target: number } }
	) => { outputText: string };
	ScriptTarget: { ES2024: number };
};

// A built package holds dist/browser/<name>.js, which `npm run build` compiles; a checkout run from src (the specs, `npm run ui:dev`) compiles the .ts here with the TypeScript it develops with, so both read the same JavaScript.
export function browserScript(name: string): Script {
	const built = new URL(`./browser/${name}.js`, import.meta.url);
	if (existsSync(built)) return tidy(readFileSync(built, 'utf8'));
	const source = readFileSync(new URL(`./browser/${name}.ts`, import.meta.url), 'utf8');
	const ts = createRequire(import.meta.url)('typescript') as Transpiler;
	return tidy(
		ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2024 } }).outputText
	);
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
export const joinScripts = (...parts: readonly Script[]): Script => script(parts.join(''));

// Idiomorph (0BSD, a runtime dependency), which src/browser/morph.ts calls to put a live event's markup into the page by changing only what changed. A page that swaps on a live event inlines it in a script of its own; it defines one global, `Idiomorph`, and touches nothing as it loads.
export const MORPH_SCRIPT = script(
	readFileSync(
		createRequire(import.meta.url).resolve('idiomorph/dist/idiomorph.min.js'),
		'utf8'
	).trim()
);
