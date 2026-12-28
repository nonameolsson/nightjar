// This repo's own factory.json passes doctor's allowedCommands check, so a Session here can run what CLAUDE.md tells it to.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fromPartial } from '@total-typescript/shoehorn';
import { installsCheck, type CheckOptions } from '../src/checks.js';
import { loadConfig } from '../src/config.js';
import { shippedTemplates } from '../src/workflow-templates.js';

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

	it('formats in its quick command, which a Session may run as one command', () => {
		const config = loadConfig('.');
		expect(config.quickCheck).toBe('npm run quick:fix');
		expect(config.allowedCommands).toContain('npm run quick:fix');
	});

	it('captures the nightjar ui page in the default Workflow and in design-review alike', () => {
		const config = loadConfig('.');
		const release = config.workflows?.release;
		const evidence = config.workflows?.['ui-evidence'];
		const review = config.workflows?.['design-review'];
		expect(config.defaultWorkflow).toBe('release');
		expect(evidence?.steps).toEqual([]);
		expect(release?.serve).toBe('npm run ui:dev');
		expect(review?.serve).toBe('npm run ui:dev');
		expect(release?.capture).toBeDefined();
		expect(release?.capture?.changed).toEqual(['src/ui*.ts', 'scripts/ui-dev*.ts']);
		// design-review shoots the Settings page too, so its Review and pull request see it
		expect(review?.capture).toEqual({
			...release?.capture,
			paths: [...(release?.capture?.paths ?? []), '/settings']
		});
		expect(evidence?.capture).toEqual(release?.capture);
	});

	it('writes each Feature’s Changelog entry in the default Workflow and, last, in design-review', () => {
		const config = loadConfig('.');
		const release = config.workflows?.release;
		const review = config.workflows?.['design-review'];
		expect(release?.steps.map((step) => step.name)).toEqual(['properties', 'changelog']);
		const step = release?.steps.at(-1);
		expect(step).toMatchObject({
			name: 'changelog',
			point: 'afterAllTickets',
			model: 'sonnet',
			effort: 'medium',
			budgetUsd: 2
		});
		expect(review?.steps.at(-1)).toEqual(step);
		expect(step?.prompt).toContain('docs/agents/changelog.md');
		expect(step?.prompt).toContain('write one entry to a file of its own, changelog/<n>.md');
		expect(step?.prompt).toContain('Never add an entry to CHANGELOG.md');
		expect(step?.prompt).toContain('Change no file but changelog/<n>.md.');
		expect(step?.prompt).toContain('change nothing and say why');
	});

	it('hunts for broken Properties in the default Workflow with the Step Nightjar ships, as it ships it', () => {
		const shipped = shippedTemplates().find((template) => template.name === 'properties');
		expect(shipped).toBeDefined();
		expect(loadConfig('.').workflows?.release?.steps[0]).toEqual(shipped?.workflow.steps[0]);
	});

	it('captures only routes that `npm run ui:dev` serves as HTML in its default scenario', () => {
		// design-review captures every path of the others, and more
		const paths = loadConfig('.').workflows?.['design-review']?.capture?.paths ?? [];
		expect(paths).not.toEqual([]);
		for (const path of paths) {
			const got = uiDevGet(path);
			expect(got.status, `${path}: ${got.stderr}`).toBe(0);
			expect(got.stdout, path).toMatch(/^<!doctype html>/);
		}
	}, 180_000);
});
