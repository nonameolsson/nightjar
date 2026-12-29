// `npm run quick` runs the checks that take seconds. `npm run quick:fix`, the quick check a Nightjar Session's fix round runs in the sandbox, formats and then runs it, so a Session finds these faults itself: a module changed without its spec, a stylesheet changed without DESIGN.md, a heading `docs/pages.json` lacks, an unlinked mention, and a sentence, paragraph or list item too long.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

const DOCS_SPECS = [
	'scripts/docs-links.spec.ts',
	'scripts/long-sentences.spec.ts',
	'scripts/long-blocks.spec.ts',
	'scripts/site/build.spec.ts'
];

const scripts = z
	.object({ scripts: z.record(z.string(), z.string()) })
	.parse(JSON.parse(readFileSync('package.json', 'utf8'))).scripts;
const quick = scripts.quick ?? '';
const steps = quick.split(' && ');
const checkSteps = (scripts.check ?? '').split(' && ');

describe('npm run quick', () => {
	it('runs typecheck, lint, the specs and design checks, then the docs specs, each step stopping the rest when it fails', () => {
		expect(steps).toEqual([
			'npm run typecheck',
			'npm run lint',
			'npm run specs:check',
			'npm run design:check',
			`vitest run ${DOCS_SPECS.join(' ')}`
		]);
	});

	it('runs only the docs specs, not the whole suite, so it stays quick and opens no port', () => {
		const vitest = steps.at(-1)?.split(' ').slice(2) ?? [];
		expect(vitest).toEqual(DOCS_SPECS);
	});

	it('is what npm run quick:fix runs once it has formatted', () => {
		expect(scripts['quick:fix']).toBe('npm run format && npm run quick');
	});

	it('leaves the check checking the format and rewriting no file', () => {
		expect(checkSteps).toContain('npm run format:check');
		expect(checkSteps).not.toContain('npm run format');
		expect(checkSteps).not.toContain('npm run quick:fix');
		expect(steps).not.toContain('npm run format');
	});

	// specs:check takes under a second and ran after the whole suite, so each red cost a full check
	it('comes first in the check, which runs none of its steps a second time', () => {
		expect(checkSteps[0]).toBe('npm run quick');
		expect(checkSteps.filter((step) => steps.includes(step))).toEqual([]);
	});
});
