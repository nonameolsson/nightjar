import { readdirSync, readFileSync } from 'node:fs';
import { Script } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { browserScript, MORPH_SCRIPT, SCROLLERS_SCRIPT, serverValues } from './browser-script.js';

// The page's scripts, read from src/browser/ as the JavaScript a page inlines.
describe('browserScript', () => {
	const names = readdirSync(new URL('./browser/', import.meta.url))
		.filter((f) => f.endsWith('.ts') && !f.endsWith('.d.ts'))
		.map((f) => f.replace(/\.ts$/, ''));

	it.each(names)(
		'gives %s as a classic script that parses, with no type, strict prologue or source map left in it',
		(name) => {
			const js = browserScript(name).source;
			expect(() => new Script(js)).not.toThrow();
			expect(js).not.toMatch(/^"use strict"/);
			expect(js).not.toContain('sourceMappingURL');
			// a type annotation would not parse as JavaScript; `as` and generics are gone
			expect(js).not.toMatch(/\bas (string|HTMLElement)\b/);
			expect(js).not.toContain('querySelectorAll<');
		}
	);

	it('keeps what a script does: its comments and code, its types taken out', () => {
		const source = readFileSync(new URL('./browser/theme.ts', import.meta.url), 'utf8');
		const js = browserScript('theme').source;
		expect(source).toContain('const root: HTMLElement | undefined');
		expect(js).not.toContain('HTMLElement | undefined');
		expect(js).toContain('const root = document.documentElement');
	});

	it('has the views’ page fit the boxes that scroll after each swap, by the name the scrollers script gives', () => {
		expect(SCROLLERS_SCRIPT.source).toContain('function fitScrollers(');
		expect(browserScript('page').source).toContain('fitScrollers()');
	});

	it('writes nothing a page could read as the end of its script', () => {
		for (const name of names)
			expect(browserScript(name).source.toLowerCase()).not.toContain('</script');
		expect(MORPH_SCRIPT.source.toLowerCase()).not.toContain('</script');
		expect(MORPH_SCRIPT.source.toLowerCase()).not.toContain('<!--');
	});
});

describe('serverValues', () => {
	it('writes a function as its own source and anything else as JSON, one const each', () => {
		const two = (n: number) => String(n).padStart(2, '0');
		const js = serverValues({
			two,
			VIEWS: ['today', 'board'],
			STARTS_FOLDED: 'merged',
			DONE_SHOWN: 8
		}).source;
		expect(js).toBe(
			`const two = ${String(two)};\nconst VIEWS = ["today","board"];\nconst STARTS_FOLDED = "merged";\nconst DONE_SHOWN = 8;\n`
		);
		const scope: Record<string, unknown> = {};
		new Script(`${js}Object.assign(out, { two: two(7), VIEWS, DONE_SHOWN });`).runInNewContext({
			out: scope
		});
		expect(scope).toEqual({ two: '07', VIEWS: ['today', 'board'], DONE_SHOWN: 8 });
	});
});

describe('MORPH_SCRIPT', () => {
	it('is Idiomorph, defining its one global and touching nothing as it loads', () => {
		const context: Record<string, unknown> = {};
		new Script(MORPH_SCRIPT.source).runInNewContext(context);
		expect(Object.keys(context)).toEqual(['Idiomorph']);
		expect(context).toHaveProperty(['Idiomorph', 'morph'], expect.any(Function));
	});
});
