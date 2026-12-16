import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { programFaults, programsOf } from './docs-code.js';

const ARTICLES = 'docs/articles';
const pages = readdirSync(ARTICLES, { recursive: true, encoding: 'utf8' })
	.filter((name) => name.endsWith('.md'))
	.sort()
	.map((name) => join(ARTICLES, name));

describe("the docs' js programs", () => {
	const programs = pages.flatMap((page) => programsOf(page));

	it('finds the quick start of a client', () => {
		expect(programs.filter((p) => p.at.startsWith('docs/articles/client.md:')).length).toBe(4);
	});

	it('type-check against the package, each as its own module', () => {
		expect(programFaults(programs)).toEqual([]);
	});

	it('name the page and line of a program that does not', () => {
		const faults = programFaults([
			{
				at: 'docs/articles/a.md:10',
				text: "import { readRun } from '@nonameolsson/nightjar/run';\n\nreadRun(1);"
			}
		]);
		expect(faults).toEqual([
			"docs/articles/a.md:13: Argument of type 'number' is not assignable to parameter of type 'string'."
		]);
	});

	it('leaves out a js block that imports nothing from the package, a fragment of a program', () => {
		const source = "# A\n\n```js\nreturn { me: todo('me') };\n```\n\n```bash\nnpm test\n```\n";
		expect(programsOf('a.md', source)).toEqual([]);
	});
});
