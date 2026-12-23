// `npm run quick`, the quick check a Nightjar Session's fix round runs in the sandbox, runs the docs specs after typecheck and lint, so a Session that changes an Article finds a heading `docs/pages.json` lacks, an unlinked mention and a sentence too long itself.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

const DOCS_SPECS = [
	'scripts/docs-links.spec.ts',
	'scripts/long-sentences.spec.ts',
	'scripts/site/build.spec.ts'
];

const scripts = z
	.object({ scripts: z.record(z.string(), z.string()) })
	.parse(JSON.parse(readFileSync('package.json', 'utf8'))).scripts;
const quick = scripts.quick ?? '';
const steps = quick.split(' && ');

describe('npm run quick', () => {
	it('runs typecheck, then lint, then the docs specs, each step stopping the rest when it fails', () => {
		expect(steps).toEqual([
			'npm run typecheck',
			'npm run lint',
			`vitest run ${DOCS_SPECS.join(' ')}`
		]);
	});

	it('runs only the docs specs, not the whole suite, so it stays quick and opens no port', () => {
		const vitest = steps.at(-1)?.split(' ').slice(2) ?? [];
		expect(vitest).toEqual(DOCS_SPECS);
	});
});
