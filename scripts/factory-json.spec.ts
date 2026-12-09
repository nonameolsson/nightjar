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
});
