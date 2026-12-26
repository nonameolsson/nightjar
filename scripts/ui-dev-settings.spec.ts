// Each `ui:dev settings-*` scenario leaves the settings pull requests as its name says, over real git.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SettingsPulls } from '../src/repo-settings.js';
import { mockSettings, type SettingsScenario } from './ui-dev-settings.js';

const made: string[] = [];
afterEach(() => {
	for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const folder = () => {
	const dir = mkdtempSync(join(tmpdir(), 'nightjar-ui-dev-settings-spec-'));
	made.push(dir);
	return dir;
};

// how the page finds the settings pull requests, with the run status.json names still going
async function standOf(scenario: SettingsScenario) {
	const root = folder();
	writeFileSync(
		join(root, 'factory.json'),
		JSON.stringify({
			tracker: { type: 'github', repo: 'o/app' },
			codeHost: { type: 'github', repo: 'o/app' },
			check: 'npm test',
			allowedCommands: ['npm test']
		})
	);
	const now = () => new Date('2026-10-30T08:00:00.000Z');
	const { host, env, factoryAtStart } = await mockSettings(scenario, {
		root,
		place: folder(),
		env: process.env,
		now
	});
	return new SettingsPulls({
		root,
		env,
		host: () => Promise.resolve(host),
		now,
		running: () => factoryAtStart
	}).stand();
}

describe('the settings scenarios of ui:dev', () => {
	it('leaves a pull request of the page’s own open', async () => {
		expect(await standOf('settings-open')).toMatchObject({
			open: { kind: 'ours', changes: [{ key: 'check' }, { key: 'model' }] },
			merged: []
		});
	});

	it('has someone else push to it', async () => {
		expect(await standOf('settings-theirs')).toMatchObject({ open: { kind: 'theirs' } });
	});

	it('merges it with the checkout as it was', async () => {
		const stand = await standOf('settings-merged');
		expect(stand.open).toBeNull();
		expect(stand.merged).toHaveLength(1);
		expect(stand.merged[0]).not.toHaveProperty('pulled');
	});

	it('merges it and pulls, leaving the restart', async () => {
		expect(await standOf('settings-pulled')).toMatchObject({
			open: null,
			merged: [{ pulled: true }]
		});
	});
});
