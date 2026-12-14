// This repo's own factory.json passes doctor's allowedCommands check, so a Session here can run what CLAUDE.md tells it to.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fromPartial } from '@total-typescript/shoehorn';
import { installsCheck, type CheckOptions } from '../src/checks.js';
import { loadConfig } from '../src/config.js';

const PACKAGE = join(import.meta.dirname, '..');
const TSX = join(PACKAGE, 'node_modules', '.bin', 'tsx');

// `npm run ui:dev -- building --get PATH`: that route's HTML from the page over the default scenario
const uiDevGet = (path: string) =>
	spawnSync(TSX, [join(PACKAGE, 'scripts', 'ui-dev.ts'), 'building', '--get', path], {
		cwd: PACKAGE,
		encoding: 'utf8',
		timeout: 60_000
	});

describe("this repo's factory.json", () => {
	it('draws no allowedCommands warning from doctor', async () => {
		const config = loadConfig('.');
		const passed = await installsCheck.run(
			{ loaded: { config, rules: null } },
			fromPartial<CheckOptions>({})
		);
		expect(passed.lines ?? []).toEqual([]);
	});

	it('captures the nightjar ui page in the default Workflow and in design-review alike', () => {
		const config = loadConfig('.');
		const evidence = config.workflows?.['ui-evidence'];
		const review = config.workflows?.['design-review'];
		expect(config.defaultWorkflow).toBe('ui-evidence');
		expect(evidence?.steps).toEqual([]);
		expect(evidence?.serve).toBe('npm run ui:dev');
		expect(review?.serve).toBe('npm run ui:dev');
		expect(evidence?.capture).toBeDefined();
		expect(evidence?.capture?.changed).toEqual(['src/ui*.ts', 'scripts/ui-dev*.ts']);
		expect(review?.capture).toEqual(evidence?.capture);
	});

	it('captures only routes that `npm run ui:dev` serves as HTML in its default scenario', () => {
		const paths = loadConfig('.').workflows?.['ui-evidence']?.capture?.paths ?? [];
		expect(paths).not.toEqual([]);
		for (const path of paths) {
			const got = uiDevGet(path);
			expect(got.status, `${path}: ${got.stderr}`).toBe(0);
			expect(got.stdout, path).toMatch(/^<!doctype html>/);
		}
	}, 180_000);
});
