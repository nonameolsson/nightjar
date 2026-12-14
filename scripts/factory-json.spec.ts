// This repo's own factory.json passes doctor's allowedCommands check, so a Session here can run what CLAUDE.md tells it to.
import { describe, expect, it } from 'vitest';
import { fromPartial } from '@total-typescript/shoehorn';
import { installsCheck, type CheckOptions } from '../src/checks.js';
import { loadConfig } from '../src/config.js';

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
});
