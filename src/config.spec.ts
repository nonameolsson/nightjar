import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
	checkReviewStandards,
	ConfigError,
	configJsonSchemaText,
	DEFAULT_CONFLICTS,
	DEFAULT_PULL_CHECKS,
	loadConfig,
	loadRules,
	noChecksWaitMs,
	publishOn,
	serveReadyMs
} from './config.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';
import { packageVersion } from './version.js';

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-config-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const VALID = {
	$schema: './node_modules/@nonameolsson/nightjar/schema/factory.schema.json',
	tracker: { type: 'github' },
	codeHost: { type: 'github', repo: 'o/r' },
	check: 'make check',
	allowedCommands: ['make test', 'make lint *']
};

const write = (value: unknown) =>
	writeFileSync(join(root, 'factory.json'), JSON.stringify(value, null, '\t'));

const without = (key: keyof typeof VALID) =>
	Object.fromEntries(Object.entries(VALID).filter(([k]) => k !== key));

const loadValid = () => {
	write(VALID);
	return loadConfig(root);
};

const refusal = (): string => {
	try {
		loadConfig(root);
	} catch (fault) {
		if (fault instanceof ConfigError) return fault.message;
		throw fault;
	}
	throw new Error('the config loaded');
};

describe('loadConfig', () => {
	it('names a number out of range with the value it has and the value to set', () => {
		write({ ...VALID, review: { fixRounds: 10 } });
		expect(refusal()).toBe(
			'factory.json: review.fixRounds: 10 is too big; it can be at most 5, so set it to 5 or less'
		);
		write({ ...VALID, pullChecks: { fixRounds: 0 } });
		expect(refusal()).toBe(
			'factory.json: pullChecks.fixRounds: 0 is too small; it must be at least 1, so set it to 1 or more'
		);
	});

	it('reads the plugin directories of plugins', () => {
		write({ ...VALID, plugins: ['.claude'] });
		expect(loadConfig(root).plugins).toEqual(['.claude']);
	});

	it('refuses a plugin directory outside the repo', () => {
		for (const bad of ['/etc/plugin', '../plugin', 'a/../../plugin']) {
			write({ ...VALID, plugins: [bad] });
			expect(refusal()).toContain('plugins');
		}
	});

	it('loads a valid factory.json', () => {
		write(VALID);
		expect(loadConfig(root)).toEqual({
			tracker: { type: 'github' },
			codeHost: { type: 'github', repo: 'o/r' },
			check: 'make check',
			allowedCommands: ['make test', 'make lint *'],
			signals: DEFAULT_SIGNAL_NAMES,
			mark: 'nightjar',
			issueStatus: false
		});
	});

	it('loads the prompt, model and review settings, and leaves them out when not set', () => {
		write({
			...VALID,
			rules: 'docs/rules.md',
			model: 'sonnet',
			effort: 'high',
			review: { enabled: false, model: 'opus', effort: 'medium' }
		});
		expect(loadConfig(root)).toMatchObject({
			rules: 'docs/rules.md',
			model: 'sonnet',
			effort: 'high',
			review: { enabled: false, model: 'opus', effort: 'medium' }
		});
		write(VALID);
		expect(loadConfig(root)).not.toHaveProperty('review');
	});

	it('refuses a review setting that is not one it knows', () => {
		write({ ...VALID, review: { enabled: 'no' } });
		expect(refusal()).toMatch(/^factory\.json: review\.enabled: /m);
		write({ ...VALID, review: { model: 'opus', off: true } });
		expect(refusal()).toMatch(/off/);
	});

	it('loads the Preflight settings, and leaves them out when not set, so the Preflight is off', () => {
		const preflight = { enabled: true, usd: 0.5, minutes: 5, model: 'haiku', effort: 'low' };
		write({ ...VALID, preflight });
		expect(loadConfig(root)).toMatchObject({ preflight });
		write({ ...VALID, preflight: {} });
		expect(loadConfig(root).preflight).toEqual({});
		write(VALID);
		expect(loadConfig(root)).not.toHaveProperty('preflight');
	});

	it('refuses a Preflight setting that is not one it knows, and caps that are not above 0', () => {
		write({ ...VALID, preflight: { enabled: 'yes' } });
		expect(refusal()).toMatch(/^factory\.json: preflight\.enabled: /m);
		write({ ...VALID, preflight: { usd: 0 } });
		expect(refusal()).toMatch(/^factory\.json: preflight\.usd: /m);
		write({ ...VALID, preflight: { minutes: -1 } });
		expect(refusal()).toMatch(/^factory\.json: preflight\.minutes: /m);
		write({ ...VALID, preflight: { prompt: 'Check more.' } });
		expect(refusal()).toMatch(/prompt/);
	});

	it('loads the Verifier settings, and leaves them out when not set, so the Verifier is off', () => {
		const verifier = { enabled: true, usd: 1, minutes: 5, model: 'sonnet', effort: 'low' };
		write({ ...VALID, verifier });
		expect(loadConfig(root)).toMatchObject({ verifier });
		write(VALID);
		expect(loadConfig(root)).not.toHaveProperty('verifier');
	});

	it('refuses a Verifier setting it does not know, and caps that are not above 0', () => {
		write({ ...VALID, verifier: { enabled: 'yes' } });
		expect(refusal()).toMatch(/^factory\.json: verifier\.enabled: /m);
		write({ ...VALID, verifier: { usd: 0 } });
		expect(refusal()).toMatch(/^factory\.json: verifier\.usd: /m);
		write({ ...VALID, verifier: { prompt: 'Check more.' } });
		expect(refusal()).toMatch(/prompt/);
	});

	it("loads an Exploration's caps and serve, and leaves them out when not set", () => {
		const explore = { usd: 8, minutes: 45, serve: 'npm run dev' };
		const ports = { count: 1, env: ['PORT'] };
		write({ ...VALID, ports, explore });
		expect(loadConfig(root)).toMatchObject({ explore });
		write(VALID);
		expect(loadConfig(root)).not.toHaveProperty('explore');
	});

	it('refuses an Exploration setting it does not know, caps not above 0, and serve without ports', () => {
		write({ ...VALID, explore: { usd: 0 } });
		expect(refusal()).toMatch(/^factory\.json: explore\.usd: /m);
		write({ ...VALID, explore: { minutes: -1 } });
		expect(refusal()).toMatch(/^factory\.json: explore\.minutes: /m);
		write({ ...VALID, explore: { serve: ' ' } });
		expect(refusal()).toMatch(/^factory\.json: explore\.serve: serve is empty/m);
		write({ ...VALID, explore: { serve: 'npm run dev' } });
		expect(refusal()).toMatch(
			/^factory\.json: explore\.serve: serve needs ports, to reserve its port/m
		);
		write({ ...VALID, explore: { allowedCommands: ['curl *'] } });
		expect(refusal()).toMatch(/allowedCommands/);
	});

	it('lets no Workflow switch the Preflight on or off', () => {
		write({ ...VALID, workflows: { w: { prompt: 'p', preflight: { enabled: true } } } });
		expect(refusal()).toMatch(/preflight/);
	});

	it('loads how many Review rounds a build gets, from 0 to 5, and refuses any other', () => {
		write({ ...VALID, review: { fixRounds: 0 } });
		expect(loadConfig(root)).toMatchObject({ review: { fixRounds: 0 } });
		write({ ...VALID, review: { fixRounds: 5 } });
		expect(loadConfig(root)).toMatchObject({ review: { fixRounds: 5 } });
		for (const fixRounds of [-1, 6, 1.5, '2']) {
			write({ ...VALID, review: { fixRounds } });
			expect(refusal()).toMatch(/^factory\.json: review\.fixRounds: /m);
		}
	});

	it('loads the Pull-check pass, and leaves it out, so off, when not set', () => {
		write({ ...VALID, pullChecks: { enabled: true } });
		expect(loadConfig(root)).toMatchObject({ pullChecks: { enabled: true } });
		write(VALID);
		expect(loadConfig(root)).not.toHaveProperty('pullChecks');
	});

	it('loads publish, and leaves it out, so off, when not set', () => {
		write({ ...VALID, publish: true });
		expect(loadConfig(root)).toMatchObject({ publish: true });
		write(VALID);
		expect(loadConfig(root)).not.toHaveProperty('publish');
	});

	it('refuses a publish that is not true or false', () => {
		write({ ...VALID, publish: 'yes' });
		expect(refusal()).toMatch(/^factory\.json: publish: /m);
	});

	it('loads a branchPrefix, a serveReadySeconds and a publish block, and refuses a bad prefix', () => {
		write({
			...VALID,
			branchPrefix: 'team/nightjar/',
			serveReadySeconds: 180,
			publish: { enabled: true, noChecksMinutes: 20 }
		});
		const config = loadConfig(root);
		expect(config).toMatchObject({ branchPrefix: 'team/nightjar/', serveReadySeconds: 180 });
		expect(publishOn(config.publish)).toBe(true);
		expect(noChecksWaitMs(config.publish)).toBe(20 * 60_000);
		expect(serveReadyMs(config)).toBe(180_000);
		expect(publishOn(true)).toBe(true);
		expect(publishOn({ enabled: false })).toBe(false);
		expect(noChecksWaitMs(true)).toBe(10 * 60_000);
		expect(serveReadyMs({})).toBe(60_000);
		for (const bad of ['nightjar', '/nightjar/', 'a b/', 'x//', 'a../', '../x/', 'x./']) {
			write({ ...VALID, branchPrefix: bad });
			expect(refusal(), bad).toMatch(/^factory\.json: branchPrefix: /m);
		}
		write({ ...VALID, publish: { noChecksMinutes: 0 } });
		expect(refusal()).toMatch(/^factory\.json: publish/m);
	});

	it("loads a Ticket's limits and the review's caps", () => {
		const limits = {
			ticketUsd: 25,
			ticketMinutes: 90,
			fixRounds: 5,
			questionRounds: 0,
			quickRounds: 3,
			feedbackRounds: 8
		};
		write({ ...VALID, limits, review: { usd: 4, minutes: 15 } });
		expect(loadConfig(root)).toMatchObject({ limits, review: { usd: 4, minutes: 15 } });
	});

	it('refuses limits out of range or not ones it knows', () => {
		write({ ...VALID, limits: { ticketUsd: 0 } });
		expect(refusal()).toMatch(/^factory\.json: limits\.ticketUsd: /m);
		write({ ...VALID, limits: { fixRounds: 1.5 } });
		expect(refusal()).toMatch(/^factory\.json: limits\.fixRounds: /m);
		write({ ...VALID, limits: { dailyUsd: 100 } });
		expect(refusal()).toMatch(/^factory\.json: limits: /m);
		write({ ...VALID, review: { usd: -1 } });
		expect(refusal()).toMatch(/^factory\.json: review\.usd: /m);
	});

	it("loads the Pull-check pass's round, dollar and minute limits", () => {
		write({ ...VALID, pullChecks: { enabled: true, fixRounds: 3, fixUsd: 2.5, fixMinutes: 20 } });
		expect(loadConfig(root)).toMatchObject({
			pullChecks: { enabled: true, fixRounds: 3, fixUsd: 2.5, fixMinutes: 20 }
		});
	});

	it('refuses Pull-check limits out of range', () => {
		write({ ...VALID, pullChecks: { fixRounds: 0 } });
		expect(refusal()).toMatch(/^factory\.json: pullChecks\.fixRounds: /m);
		write({ ...VALID, pullChecks: { fixRounds: 1.5 } });
		expect(refusal()).toMatch(/^factory\.json: pullChecks\.fixRounds: /m);
		write({ ...VALID, pullChecks: { fixUsd: 0 } });
		expect(refusal()).toMatch(/^factory\.json: pullChecks\.fixUsd: /m);
		write({ ...VALID, pullChecks: { fixMinutes: -5 } });
		expect(refusal()).toMatch(/^factory\.json: pullChecks\.fixMinutes: /m);
	});

	it('refuses a Pull-check setting that is not one it knows', () => {
		write({ ...VALID, pullChecks: { enabled: 'yes' } });
		expect(refusal()).toMatch(/^factory\.json: pullChecks\.enabled: /m);
		write({ ...VALID, pullChecks: { enabled: true, rerun: true } });
		expect(refusal()).toMatch(/rerun/);
	});

	it('loads the Conflict fix with its round, dollar and minute limits, and leaves it out, so off, when not set', () => {
		write({ ...VALID, conflicts: { enabled: true, fixRounds: 3, fixUsd: 2.5, fixMinutes: 20 } });
		expect(loadConfig(root)).toMatchObject({
			conflicts: { enabled: true, fixRounds: 3, fixUsd: 2.5, fixMinutes: 20 }
		});
		write({ ...VALID, conflicts: { enabled: true } });
		expect(loadConfig(root)).toMatchObject({ conflicts: { enabled: true } });
		write(VALID);
		expect(loadConfig(root)).not.toHaveProperty('conflicts');
	});

	it("gives a pull request six Conflict fixes by default, at the Pull-check pass's money and minutes", () => {
		expect(DEFAULT_CONFLICTS).toEqual({ fixRounds: 6, fixUsd: 5, fixMinutes: 30 });
		expect(DEFAULT_PULL_CHECKS).toEqual({ fixRounds: 2, fixUsd: 5, fixMinutes: 30 });
	});

	it('refuses Conflict fix limits out of range, and a setting it does not know', () => {
		write({ ...VALID, conflicts: { fixRounds: 0 } });
		expect(refusal()).toMatch(/^factory\.json: conflicts\.fixRounds: /m);
		write({ ...VALID, conflicts: { fixUsd: 0 } });
		expect(refusal()).toMatch(/^factory\.json: conflicts\.fixUsd: /m);
		write({ ...VALID, conflicts: { fixMinutes: -5 } });
		expect(refusal()).toMatch(/^factory\.json: conflicts\.fixMinutes: /m);
		write({ ...VALID, conflicts: { enabled: 'yes' } });
		expect(refusal()).toMatch(/^factory\.json: conflicts\.enabled: /m);
		write({ ...VALID, conflicts: { enabled: true, rebase: true } });
		expect(refusal()).toMatch(/rebase/);
	});

	it('loads a Tracker and a Code host named as a module path, with their options', () => {
		const modules = {
			tracker: { type: 'module', path: './adapters/tracker.js', options: { project: 'x' } },
			codeHost: { type: 'module', path: './adapters/host.js' }
		};
		write({ ...VALID, ...modules });
		expect(loadConfig(root)).toMatchObject(modules);
	});

	it.each([
		['no path', { type: 'module' }, 'tracker.path'],
		['an empty path', { type: 'module', path: ' ' }, 'tracker.path'],
		['a field it does not know', { type: 'module', path: './t.js', repo: 'o/r' }, 'tracker']
	])('refuses a module Tracker with %s, naming the field', (_what, tracker, field) => {
		write({ ...VALID, tracker });
		expect(refusal()).toContain(`factory.json: ${field}`);
	});

	it('refuses a file with no check command, and never supplies one', () => {
		write(without('check'));
		expect(refusal()).toMatch(/^factory\.json: check: missing/m);
	});

	it('refuses an empty check command', () => {
		write({ ...VALID, check: '  ' });
		expect(refusal()).toMatch(/^factory\.json: check: /m);
	});

	it('refuses a file with no allowed commands', () => {
		write(without('allowedCommands'));
		expect(refusal()).toMatch(/^factory\.json: allowedCommands: /m);
	});

	it('loads a setup command and reserved ports, and sets neither by itself', () => {
		write(VALID);
		expect(loadConfig(root)).not.toHaveProperty('setup');
		expect(loadConfig(root)).not.toHaveProperty('ports');
		const asked = { setup: 'make deps', ports: { count: 5, env: ['WEB_PORT', 'DB_PORT'] } };
		write({ ...VALID, ...asked });
		expect(loadConfig(root)).toMatchObject(asked);
	});

	it('loads a gate, and sets none by itself', () => {
		write(VALID);
		expect(loadConfig(root)).not.toHaveProperty('gate');
		const asked = {
			failingTest: '^not ok \\d+ - (.+)$',
			ignore: '^budget: ',
			loadFailure: '^(\\S+) failed to load$',
			stages: { red: '^(\\S+)\\s+red\\b', log: '.cache/{stage}.log' }
		};
		write({ ...VALID, gate: asked });
		expect(loadConfig(root)).toMatchObject({ gate: asked });
	});

	it.each([
		['a pattern that is no regular expression', { failingTest: '(' }, 'gate.failingTest'],
		['a failingTest with no group for the name', { failingTest: '^FAIL' }, 'gate.failingTest'],
		['an ignore that is no regular expression', { ignore: '[' }, 'gate.ignore'],
		['a loadFailure with no group for the file', { loadFailure: 'failed' }, 'gate.loadFailure'],
		['a stage pattern with no group', { stages: { red: 'red' } }, 'gate.stages.red'],
		[
			'a stage log with no {stage}',
			{ stages: { red: '^(\\S+) red', log: 'all.log' } },
			'gate.stages.log'
		],
		[
			'a stage log outside the worktree',
			{ stages: { red: '^(\\S+) red', log: '../{stage}.log' } },
			'gate.stages.log'
		],
		[
			'an absolute stage log',
			{ stages: { red: '^(\\S+) red', log: '/tmp/{stage}.log' } },
			'gate.stages.log'
		]
	])('refuses %s', (_, gate, field) => {
		write({ ...VALID, gate });
		expect(refusal()).toContain(`factory.json: ${field}`);
	});

	it('loads the tests, one entry per runner, and sets none by itself', () => {
		write(VALID);
		expect(loadConfig(root)).not.toHaveProperty('tests');
		const tests = [
			{ files: ['src/**/*.spec.ts'], run: 'npx vitest run {files}' },
			{
				files: ['e2e/**/*.test.ts'],
				run: 'npx playwright test {files}',
				support: ['e2e/fixtures/**', 'e2e/pages/**']
			}
		];
		write({ ...VALID, tests });
		expect(loadConfig(root).tests).toEqual(tests);
	});

	it.each([
		['a run with no {files}', [{ files: ['a/**'], run: 'npm test' }], 'tests.0.run: needs {files}'],
		['an entry with no run', [{ files: ['a/**'] }], 'tests.0.run: missing'],
		['an entry with no files', [{ run: 'x {files}' }], 'tests.0.files: missing'],
		['an entry with no glob', [{ files: [], run: 'x {files}' }], 'tests.0.files: '],
		[
			'a glob outside the repo',
			[{ files: ['../other/**'], run: 'x {files}' }],
			'tests.0.files.0: '
		],
		[
			'an absolute support glob',
			[{ files: ['a/**'], run: 'x {files}', support: ['/etc/**'] }],
			'tests.0.support.0: '
		],
		[
			'the second entry, naming it',
			[
				{ files: ['a/**'], run: 'x {files}' },
				{ files: ['b/**'], run: 'y' }
			],
			'tests.1.run: needs {files}'
		]
	])('refuses %s', (_, tests, said) => {
		write({ ...VALID, tests });
		expect(refusal()).toContain(`factory.json: ${said}`);
	});

	it("loads the repo's own guarded globs of tripwires, and sets none by itself", () => {
		write(VALID);
		expect(loadConfig(root)).not.toHaveProperty('tripwires');
		write({ ...VALID, tripwires: ['migrations/**', 'infra/**'] });
		expect(loadConfig(root).tripwires).toEqual(['migrations/**', 'infra/**']);
	});

	it.each([
		['an absolute glob', '/etc/**'],
		['a glob that leaves the repo', '../other/**'],
		['a glob with .. inside', 'a/../../b/**']
	])('refuses a tripwires entry that is %s, naming it', (_, glob) => {
		write({ ...VALID, tripwires: ['migrations/**', glob] });
		const said = refusal();
		expect(said).toContain('factory.json: tripwires.1: ');
		expect(said).toContain(JSON.stringify(glob));
	});

	it.each([
		['an empty list', []],
		['an empty glob', [' ']]
	])('refuses tripwires with %s', (_, tripwires) => {
		write({ ...VALID, tripwires });
		expect(refusal()).toMatch(/^factory\.json: tripwires/m);
	});

	it('loads a quick check, sets none by itself, and refuses an empty one', () => {
		write(VALID);
		expect(loadConfig(root)).not.toHaveProperty('quickCheck');
		write({ ...VALID, quickCheck: 'npm run typecheck && npm run lint' });
		expect(loadConfig(root).quickCheck).toBe('npm run typecheck && npm run lint');
		write({ ...VALID, quickCheck: ' ' });
		expect(refusal()).toMatch(/^factory\.json: quickCheck: /m);
	});

	it('refuses an empty setup command', () => {
		write({ ...VALID, setup: ' ' });
		expect(refusal()).toMatch(/^factory\.json: setup: /m);
	});

	it.each([
		['no ports', { count: 0, env: ['WEB_PORT'] }, 'ports.count'],
		['no variable names', { count: 2, env: [] }, 'ports.env'],
		['more names than ports', { count: 1, env: ['A_PORT', 'B_PORT'] }, 'ports.env'],
		['a name twice', { count: 2, env: ['A_PORT', 'A_PORT'] }, 'ports.env'],
		['a name that is no variable', { count: 2, env: ['A PORT'] }, 'ports.env.0'],
		['no variable names at all', { count: 2 }, 'ports.env']
	])('refuses reserved ports with %s, naming the field', (_what, ports, field) => {
		write({ ...VALID, ports });
		expect(refusal()).toContain(`factory.json: ${field}: `);
	});

	it('refuses a tracker it does not know, naming the field', () => {
		write({ ...VALID, tracker: { type: 'paper' } });
		expect(refusal()).toMatch(/^factory\.json: tracker\.type: /m);
	});

	it('loads the GitHub Tracker with reach "repo" or "owner", or with none', () => {
		write({ ...VALID, tracker: { type: 'github' } });
		expect(loadConfig(root).tracker).toEqual({ type: 'github' });
		for (const reach of ['repo', 'owner']) {
			write({ ...VALID, tracker: { type: 'github', reach } });
			expect(loadConfig(root).tracker).toEqual({ type: 'github', reach });
		}
	});

	it.each(['project', 'all', '', 1])('refuses tracker.reach %j, with the two it takes', (reach) => {
		write({ ...VALID, tracker: { type: 'github', reach } });
		expect(refusal()).toMatch(/^factory\.json: tracker\.reach: must be "repo" or "owner"/m);
	});

	it('loads Azure DevOps Boards as the Tracker, with its organization, project and Feature type', () => {
		const tracker = {
			type: 'azure-devops',
			organization: 'contoso',
			project: 'Fabrikam Fiber',
			featureType: 'Product Backlog Item'
		};
		write({ ...VALID, tracker });
		expect(loadConfig(root).tracker).toEqual(tracker);
	});

	it.each([
		['organization', 'tracker.organization'],
		['project', 'tracker.project'],
		['featureType', 'tracker.featureType']
	])('refuses an Azure DevOps Tracker with no %s, naming the field', (key, field) => {
		const whole = {
			type: 'azure-devops',
			organization: 'contoso',
			project: 'Fabrikam',
			featureType: 'Feature'
		};
		const tracker = Object.fromEntries(Object.entries(whole).filter(([k]) => k !== key));
		write({ ...VALID, tracker });
		expect(refusal()).toMatch(new RegExp(`^factory\\.json: ${field}: missing: `, 'm'));
	});

	it('loads the work item type a Ticket is made as, for nightjar create', () => {
		const tracker = {
			type: 'azure-devops',
			organization: 'contoso',
			project: 'Fabrikam',
			featureType: 'Feature',
			ticketType: 'User Story'
		};
		write({ ...VALID, tracker });
		expect(loadConfig(root).tracker).toEqual(tracker);
		write({ ...VALID, tracker: { ...tracker, ticketType: ' ' } });
		expect(refusal()).toMatch(/^factory\.json: tracker\.ticketType: /m);
	});

	it('refuses an Azure DevOps organization given as an address, not a name', () => {
		const tracker = {
			type: 'azure-devops',
			organization: 'https://dev.azure.com/contoso',
			project: 'Fabrikam',
			featureType: 'Feature'
		};
		write({ ...VALID, tracker });
		expect(refusal()).toMatch(/^factory\.json: tracker\.organization: /m);
	});

	it('loads Azure Repos as the Code host, with its organization, project and repo', () => {
		const codeHost = {
			type: 'azure-devops',
			organization: 'contoso',
			project: 'Fabrikam Fiber',
			repo: 'Fiber App'
		};
		write({ ...VALID, codeHost });
		expect(loadConfig(root).codeHost).toEqual(codeHost);
	});

	it.each([
		['organization', 'codeHost.organization'],
		['project', 'codeHost.project'],
		['repo', 'codeHost.repo']
	])('refuses an Azure Repos Code host with no %s, naming the field', (key, field) => {
		const whole = {
			type: 'azure-devops',
			organization: 'contoso',
			project: 'Fabrikam',
			repo: 'app'
		};
		const codeHost = Object.fromEntries(Object.entries(whole).filter(([k]) => k !== key));
		write({ ...VALID, codeHost });
		expect(refusal()).toMatch(new RegExp(`^factory\\.json: ${field}: missing: `, 'm'));
	});

	it('refuses an Azure Repos organization given as an address, not a name', () => {
		const codeHost = {
			type: 'azure-devops',
			organization: 'dev.azure.com/contoso',
			project: 'Fabrikam',
			repo: 'app'
		};
		write({ ...VALID, codeHost });
		expect(refusal()).toMatch(/^factory\.json: codeHost\.organization: /m);
	});

	it('refuses a code host repo that is not owner/name', () => {
		write({ ...VALID, codeHost: { type: 'github', repo: 'just-a-name' } });
		expect(refusal()).toMatch(/^factory\.json: codeHost\.repo: /m);
	});

	it('refuses a field it does not know, so a typo is never ignored', () => {
		write({ ...VALID, checks: 'make check' });
		expect(refusal()).toMatch(/checks/);
	});

	it('says so when there is no factory.json, or it is not JSON', () => {
		expect(refusal()).toMatch(/no factory\.json/);
		writeFileSync(join(root, 'factory.json'), '{"check":');
		expect(refusal()).toMatch(/factory\.json is not JSON/);
	});
});

describe('checkReviewStandards', () => {
	it('passes when review.standards is left out or names a file the checkout has', () => {
		expect(() => checkReviewStandards(root, loadValid())).not.toThrow();
		writeFileSync(join(root, 'standards.md'), 'Small functions.\n');
		const config = { ...loadValid(), review: { standards: 'standards.md' } };
		expect(() => checkReviewStandards(root, config)).not.toThrow();
	});

	it('refuses a review.standards the checkout lacks, naming it, so no Review fails on it later', () => {
		const config = { ...loadValid(), review: { standards: 'missing.md' } };
		expect(() => checkReviewStandards(root, config)).toThrow(
			/factory\.json: review\.standards: cannot read missing\.md/
		);
	});
});

describe('loadRules', () => {
	it('is null without a rules file, else the text of the file named, from the repo root', () => {
		const config = { ...loadValid(), rules: 'rules.md' };
		expect(loadRules(root, loadValid())).toBeNull();
		writeFileSync(join(root, 'rules.md'), 'Write small functions.\n');
		expect(loadRules(root, config)).toBe('## rules.md\n\nWrite small functions.');
	});

	it('carries the CLAUDE.md and AGENTS.md of the repo, which a restricted session does not load', () => {
		const config = { ...loadValid(), rules: 'rules.md' };
		writeFileSync(join(root, 'CLAUDE.md'), 'Use tabs.\n');
		expect(loadRules(root, loadValid())).toBe('## CLAUDE.md\n\nUse tabs.');
		writeFileSync(join(root, 'AGENTS.md'), 'Run make.\n');
		writeFileSync(join(root, 'rules.md'), 'Small functions.\n');
		expect(loadRules(root, config)).toBe(
			'## CLAUDE.md\n\nUse tabs.\n\n## AGENTS.md\n\nRun make.\n\n## rules.md\n\nSmall functions.'
		);
	});

	it('refuses a rules file that cannot be read, naming it', () => {
		const config = { ...loadValid(), rules: 'missing.md' };
		expect(() => loadRules(root, config)).toThrow(/factory\.json: rules: cannot read missing\.md/);
	});
});

describe('Signal names in factory.json', () => {
	it('defaults to the names that match the triage roles, with a Go of its own', () => {
		write(VALID);
		expect(loadConfig(root).signals).toEqual({
			go: 'factory-go',
			ready: 'ready-for-agent',
			working: 'agent-working',
			needsInfo: 'needs-info',
			human: 'ready-for-human',
			explore: 'factory-explore'
		});
	});

	it('renames the explore Signal, and refuses it a name another Signal has', () => {
		write({ ...VALID, signals: { explore: 'look-into-it' } });
		expect(loadConfig(root).signals.explore).toBe('look-into-it');
		write({ ...VALID, signals: { explore: 'factory-go' } });
		expect(refusal()).toMatch(/^factory\.json: signals\.explore: .*another Signal/m);
		write({ ...VALID, signals: { explore: 'wontfix' } });
		expect(refusal()).toMatch(/^factory\.json: signals\.explore: .*never reads or sets/m);
	});

	it('renames one Signal and leaves the rest at their defaults', () => {
		write({ ...VALID, signals: { working: 'bot-busy' } });
		expect(loadConfig(root).signals).toEqual({ ...DEFAULT_SIGNAL_NAMES, working: 'bot-busy' });
	});

	it('lets the Go share the name of ready, which gives the one-label behaviour', () => {
		write({ ...VALID, signals: { go: 'ready-for-agent' } });
		const { signals } = loadConfig(root);
		expect(signals.go).toBe('ready-for-agent');
		expect(signals.ready).toBe('ready-for-agent');
	});

	it.each(['needs-triage', 'wontfix'])('refuses %s, which Nightjar never reads or sets', (name) => {
		write({ ...VALID, signals: { human: name } });
		expect(refusal()).toMatch(/^factory\.json: signals\.human: .*never reads or sets/m);
	});

	describe('issueStatus', () => {
		it('is false when factory.json leaves it out, and true when it turns it on', () => {
			write(VALID);
			expect(loadConfig(root).issueStatus).toBe(false);
			write({ ...VALID, issueStatus: true });
			expect(loadConfig(root).issueStatus).toBe(true);
		});

		it('refuses anything but a boolean', () => {
			write({ ...VALID, issueStatus: 'yes' });
			expect(() => loadConfig(root)).toThrow(/issueStatus/);
		});
	});

	describe('the Nightjar mark', () => {
		it('is nightjar when factory.json leaves it out, and the name it gives when it renames it', () => {
			write(VALID);
			expect(loadConfig(root).mark).toBe('nightjar');
			write({ ...VALID, mark: 'built-by-nightjar' });
			expect(loadConfig(root).mark).toBe('built-by-nightjar');
		});

		it.each(['needs-triage', 'Wontfix'])('refuses %s, a triage role', (name) => {
			write({ ...VALID, mark: name });
			expect(refusal()).toMatch(/^factory\.json: mark: .*never reads or sets/m);
		});

		it('refuses an empty name', () => {
			write({ ...VALID, mark: ' ' });
			expect(refusal()).toMatch(/^factory\.json: mark: /m);
		});

		it('refuses a name one of the Signals has, whether it is the default or a renamed one', () => {
			write({ ...VALID, mark: 'factory-go' });
			expect(refusal()).toMatch(/^factory\.json: mark: .*a Signal’s/m);
			write({ ...VALID, signals: { working: 'bot-busy' }, mark: 'Bot-Busy' });
			expect(refusal()).toMatch(/^factory\.json: mark: .*a Signal’s/m);
		});
	});

	it('refuses an empty name and a Signal it does not know', () => {
		write({ ...VALID, signals: { go: ' ' } });
		expect(refusal()).toMatch(/^factory\.json: signals\.go: /m);
		write({ ...VALID, signals: { stuck: 'stuck' } });
		expect(refusal()).toMatch(/stuck/);
	});
});

describe('the trusted list in factory.json', () => {
	it('is left out unless the repo writes one, so the Tracker adapter default holds', () => {
		write(VALID);
		expect(loadConfig(root).trusted).toBeUndefined();
	});

	it('loads the logins it names', () => {
		write({ ...VALID, trusted: ['ann', 'bob'] });
		expect(loadConfig(root).trusted).toEqual(['ann', 'bob']);
	});

	it('refuses an empty login', () => {
		write({ ...VALID, trusted: ['ann', ''] });
		expect(refusal()).toMatch(/^factory\.json: trusted\.1: /m);
	});
});

describe('sources', () => {
	const SOURCES = {
		sentry: {
			type: 'sentry',
			template: 'sentry',
			key: 'data.event.issue_id',
			secretEnv: 'SENTRY_HOOK_SECRET'
		},
		'weekly-deps': {
			type: 'schedule',
			cron: '0 6 * * 1',
			template: 'weekly-deps',
			go: true,
			owner: 'o'
		}
	};

	it('is left out unless the repo writes it', () => {
		write(VALID);
		expect(loadConfig(root).sources).toBeUndefined();
	});

	// factory.json with one Source named a
	const one = (source: Record<string, unknown>) => write({ ...VALID, sources: { a: source } });

	it('loads each Source with its fields as written', () => {
		const quick = { type: 'schedule', cron: '@daily', template: 'a.md', maxPerDay: 1 };
		write({ ...VALID, sources: { ...SOURCES, quick } });
		expect(loadConfig(root).sources).toEqual({ ...SOURCES, quick });
	});

	it('refuses a Source without a template, naming the Source', () => {
		write({ ...VALID, sources: { sentry: { type: 'sentry', secretEnv: 'X' } } });
		expect(refusal()).toMatch(
			/^factory\.json: sources\.sentry\.template: missing: name the template/m
		);
		write({ ...VALID, sources: { sentry: { type: 'sentry', template: ' ', secretEnv: 'X' } } });
		expect(refusal()).toMatch(/^factory\.json: sources\.sentry\.template: /m);
	});

	it('refuses a Source with go: true and no owner, naming the Source', () => {
		const noOwner = { type: 'schedule', cron: '@weekly', template: 'weekly-deps', go: true };
		write({ ...VALID, sources: { 'weekly-deps': noOwner } });
		expect(refusal()).toMatch(/^factory\.json: sources\.weekly-deps\.owner: missing: .*owner/m);
	});

	it('lets a Source have an owner and no go, or go: false and no owner', () => {
		const schedule = { type: 'schedule', cron: '@weekly', template: 't' };
		write({
			...VALID,
			sources: { a: { ...schedule, owner: 'o' }, b: { ...schedule, go: false } }
		});
		expect(Object.keys(loadConfig(root).sources ?? {})).toEqual(['a', 'b']);
	});

	it('refuses a type it does not know, and a Source without one', () => {
		one({ type: 'slack', template: 't' });
		expect(refusal()).toMatch(/^factory\.json: sources\.a\.type: /m);
		one({ template: 't' });
		expect(refusal()).toMatch(/^factory\.json: sources\.a\.type: missing: name the type/m);
	});

	it('wants a cron time on a schedule, and on nothing else', () => {
		one({ type: 'schedule', template: 't' });
		expect(refusal()).toMatch(/^factory\.json: sources\.a\.cron: missing: /m);
		one({ type: 'webhook', template: 't', cron: '@daily' });
		expect(refusal()).toMatch(
			/^factory\.json: sources\.a\.cron: only a schedule, a botPulls or an alertmanager/m
		);
	});

	describe('an alertmanager Source', () => {
		const ALERTS = {
			type: 'alertmanager',
			url: 'https://grafana.example.com/api/alertmanager/abc123',
			tokenEnv: 'GRAFANA_TOKEN',
			cron: '*/5 * * * *',
			receiver: 'critical',
			matchers: ['namespace="shop"', 'namespace!~"preview-.*"'],
			template: 'alertmanager',
			maxPerDay: 2,
			go: true,
			owner: 'o'
		};

		it('loads with its url, tokenEnv, cron, receiver and matchers as written', () => {
			one(ALERTS);
			expect(loadConfig(root).sources?.a).toEqual(ALERTS);
		});

		it('loads with a receiver alone, or matchers alone', () => {
			const { matchers: _m, ...receiverOnly } = ALERTS;
			one(receiverOnly);
			expect(loadConfig(root).sources?.a).toEqual(receiverOnly);
			const { receiver: _r, ...matchersOnly } = ALERTS;
			one(matchersOnly);
			expect(loadConfig(root).sources?.a).toEqual(matchersOnly);
		});

		it('refuses one with neither a receiver nor matchers, so it never takes every alert', () => {
			const { receiver: _r, matchers: _m, ...neither } = ALERTS;
			one(neither);
			expect(refusal()).toMatch(
				/^factory\.json: sources\.a\.receiver: missing: an alertmanager Source names a receiver, matchers, or both/m
			);
			one({ ...neither, matchers: [] });
			expect(refusal()).toMatch(/^factory\.json: sources\.a\.matchers: /m);
		});

		it('refuses one with a key, as its key is the alert group', () => {
			one({ ...ALERTS, key: 'labels.alertname' });
			expect(refusal()).toMatch(/^factory\.json: sources\.a\.key: .*take key off/m);
		});

		it('refuses one missing its url, its tokenEnv or its cron time', () => {
			const { url: _u, ...noUrl } = ALERTS;
			one(noUrl);
			expect(refusal()).toMatch(/^factory\.json: sources\.a\.url: missing: /m);
			const { tokenEnv: _t, ...noToken } = ALERTS;
			one(noToken);
			expect(refusal()).toMatch(/^factory\.json: sources\.a\.tokenEnv: missing: /m);
			const { cron: _c, ...noCron } = ALERTS;
			one(noCron);
			expect(refusal()).toMatch(/^factory\.json: sources\.a\.cron: missing: /m);
		});

		it('refuses a url that is no http address, holds a query, or holds a user and password', () => {
			for (const url of [
				'grafana.example.com',
				'ftp://grafana.example.com',
				'https://grafana.example.com/api/alertmanager/abc123?x=1',
				'https://viewer:pass@grafana.example.com'
			]) {
				one({ ...ALERTS, url });
				expect(refusal()).toMatch(/^factory\.json: sources\.a\.url: /m);
			}
		});

		it('refuses a tokenEnv that is no variable name', () => {
			one({ ...ALERTS, tokenEnv: 'GRAFANA TOKEN' });
			expect(refusal()).toMatch(/^factory\.json: sources\.a\.tokenEnv: not a valid variable name/m);
		});

		it('keeps url, tokenEnv, receiver and matchers to an alertmanager Source', () => {
			const schedule = { type: 'schedule', cron: '@daily', template: 't' };
			for (const [key, value] of Object.entries({
				url: ALERTS.url,
				tokenEnv: ALERTS.tokenEnv,
				receiver: ALERTS.receiver,
				matchers: ALERTS.matchers
			})) {
				one({ ...schedule, [key]: value });
				expect(refusal()).toMatch(
					new RegExp(`^factory\\.json: sources\\.a\\.${key}: only an alertmanager Source`, 'm')
				);
			}
		});
	});

	it('loads a botPulls Source with its branch prefixes and cron time', () => {
		const deps = {
			type: 'botPulls',
			branchPrefixes: ['dependabot/', 'renovate/'],
			cron: '*/30 * * * *',
			template: 'bot-pull'
		};
		one(deps);
		expect(loadConfig(root).sources?.a).toEqual(deps);
	});

	it('wants branch prefixes and a cron time on a botPulls Source, and prefixes on nothing else', () => {
		one({ type: 'botPulls', cron: '@daily', template: 't' });
		expect(refusal()).toMatch(/^factory\.json: sources\.a\.branchPrefixes: missing: /m);
		one({ type: 'botPulls', cron: '@daily', template: 't', branchPrefixes: [] });
		expect(refusal()).toMatch(/^factory\.json: sources\.a\.branchPrefixes: /m);
		one({ type: 'botPulls', cron: '@daily', template: 't', branchPrefixes: [' '] });
		expect(refusal()).toMatch(/^factory\.json: sources\.a\.branchPrefixes\.0: /m);
		one({ type: 'botPulls', template: 't', branchPrefixes: ['dependabot/'] });
		expect(refusal()).toMatch(/^factory\.json: sources\.a\.cron: missing: /m);
		one({ type: 'schedule', cron: '@daily', template: 't', branchPrefixes: ['dependabot/'] });
		expect(refusal()).toMatch(/^factory\.json: sources\.a\.branchPrefixes: only a botPulls/m);
	});

	it('takes a cron time of five fields, @daily or @weekly', () => {
		// the last is 8 January when it is a Sunday, which can be more than eight years off
		for (const cron of ['@daily', '@weekly', '0 6 * * 1', '*/15 8-18 1,15 * 1-5', '0 0 8 1 */7']) {
			one({ type: 'schedule', template: 't', cron });
			expect(loadConfig(root).sources?.a?.cron).toBe(cron);
		}
	});

	it('refuses any other cron time', () => {
		for (const cron of ['', 'soon', '0 6 * *', '0 6 * * * *', '@hourly']) {
			one({ type: 'schedule', template: 't', cron });
			expect(refusal()).toMatch(/^factory\.json: sources\.a\.cron: /m);
		}
	});

	it('refuses a cron time that has the shape and is out of range, naming the Source', () => {
		const refused: Record<string, RegExp> = {
			'61 * * * *': /minute: 61 is not from 0 to 59/,
			'0 24 * * *': /hour: 24 is not from 0 to 23/,
			'0 0 0 * *': /day of month: 0 is not from 1 to 31/,
			'0 0 * 13 *': /month: 13 is not from 1 to 12/,
			'0 0 * * 8': /day of week: 8 is not from 0 to 7/,
			'30-10 * * * *': /minute: 30-10 runs backwards/,
			'*/0 * * * *': /minute: the step in "\*\/0" is not a number from 1/,
			'0 0 30 2 *': /never comes due/,
			'0 0 31 2 *': /never comes due/
		};
		for (const [cron, why] of Object.entries(refused)) {
			write({ ...VALID, sources: { 'weekly-deps': { type: 'schedule', template: 't', cron } } });
			expect(refusal()).toMatch(/^factory\.json: sources\.weekly-deps\.cron: /m);
			expect(refusal()).toMatch(why);
		}
	});

	it('refuses a field it does not know, such as a secret in factory.json', () => {
		one({ type: 'webhook', template: 't', secret: 'hunter2' });
		expect(refusal()).toMatch(/sources\.a: Unrecognized key.*secret/m);
	});

	it('refuses a secretEnv that is no variable name, and a maxPerDay under 1', () => {
		one({ type: 'webhook', template: 't', secretEnv: 'my secret' });
		expect(refusal()).toMatch(/^factory\.json: sources\.a\.secretEnv: /m);
		one({ type: 'webhook', template: 't', maxPerDay: 0 });
		expect(refusal()).toMatch(/^factory\.json: sources\.a\.maxPerDay: /m);
	});

	it('refuses a Source name with a space, which the marker could not carry', () => {
		write({ ...VALID, sources: { 'a b': { type: 'webhook', template: 't' } } });
		expect(refusal()).toMatch(/^factory\.json: sources\.a b: /m);
	});
});

describe('a key this Nightjar does not know', () => {
	const running = packageVersion();
	const extra = (message: string): string[] =>
		message.split('\n').filter((line) => line.includes('may need a newer Nightjar'));

	it('says the key may need a newer Nightjar, naming it and the running version', () => {
		write({ ...VALID, quickCheck2: 'npm run lint' });
		const lines = refusal().split('\n');
		expect(lines).toEqual([
			'factory.json: Unrecognized key: "quickCheck2"',
			`factory.json: "quickCheck2" may need a newer Nightjar than ${running}; upgrade it, or remove the key`
		]);
	});

	it('does not take parallelChecks, which is the person’s own to set', () => {
		write({ ...VALID, parallelChecks: 3 });
		expect(refusal()).toContain('factory.json: Unrecognized key: "parallelChecks"');
	});

	it('names the version it is handed', () => {
		write({ ...VALID, later: true });
		expect(() => loadConfig(root, '1.2.3')).toThrow(/may need a newer Nightjar than 1\.2\.3;/);
	});

	it('names every unknown key in one line, nested ones too', () => {
		write({
			...VALID,
			later: 1,
			review: { enabled: true, deeper: 2 },
			sources: { a: { type: 'webhook', template: 't', secret: 'x' } }
		});
		const message = refusal();
		expect(message).toMatch(/^factory\.json: review: Unrecognized key: "deeper"$/m);
		const lines = extra(message);
		expect(lines).toHaveLength(1);
		for (const key of ['later', 'deeper', 'secret']) expect(lines[0]).toContain(`"${key}"`);
		expect(lines[0]).toContain(`may need a newer Nightjar than ${running};`);
		expect(lines[0]).toMatch(/remove the keys$/);
	});

	it('says nothing more when another fault comes with it', () => {
		for (const other of [{ check: 3 }, { allowedCommands: undefined }, { check: undefined }]) {
			write({ ...VALID, ...other, later: 1 });
			const message = refusal();
			expect(message).toContain('Unrecognized key: "later"');
			expect(extra(message)).toEqual([]);
		}
	});

	it('says nothing more when the unknown key is nested and a fault is elsewhere', () => {
		write({ ...VALID, check: 3, review: { deeper: 2 } });
		expect(extra(refusal())).toEqual([]);
	});

	it('leaves a valid factory.json and one that is not JSON as they were', () => {
		write(VALID);
		expect(() => loadConfig(root, running)).not.toThrow();
		writeFileSync(join(root, 'factory.json'), '{ nope');
		const message = refusal();
		expect(message).toMatch(/^factory\.json is not JSON: /);
		expect(extra(message)).toEqual([]);
	});
});

describe('the nightjar key, the lowest version the file needs', () => {
	const stops = (needed: unknown, running: string, more: object = {}): string => {
		write({ ...VALID, nightjar: needed, ...more });
		try {
			loadConfig(root, running);
		} catch (fault) {
			if (fault instanceof ConfigError) return fault.message;
			throw fault;
		}
		throw new Error('loadConfig did not throw');
	};

	it('stops a Nightjar older than it with one line naming both versions and the upgrade', () => {
		expect(stops('0.9.3', '0.9.1')).toBe(
			'factory.json needs Nightjar 0.9.3 or newer, and this is 0.9.1: upgrade it (npm i -g @nonameolsson/nightjar@latest, or npm ci where it is a dev dependency)'
		);
	});

	it('gives that line alone, even when the file has keys this Nightjar does not know', () => {
		const message = stops('0.9.3', '0.9.1', { later: 1, review: { deeper: 2 } });
		expect(message.split('\n')).toHaveLength(1);
		expect(message).not.toContain('Unrecognized');
		expect(message).not.toContain('may need a newer');
	});

	it('takes a version equal to or older than the running one, and leaves the key out of the Config', () => {
		const pairs: [needed: string, running: string][] = [
			['0.9.3', '0.9.3'],
			['0.9.2', '0.9.3'],
			['0.9.9', '0.10.0'],
			['1.0.0', '1.0.0']
		];
		for (const [needed, running] of pairs) {
			write({ ...VALID, nightjar: needed });
			const config = loadConfig(root, running);
			expect(config).not.toHaveProperty('nightjar');
			expect(config.check).toBe(VALID.check);
		}
	});

	it('compares X.Y.Z as numbers: 0.10.0 is newer than 0.9.9', () => {
		expect(stops('0.10.0', '0.9.9')).toContain('needs Nightjar 0.10.0 or newer, and this is 0.9.9');
		expect(stops('1.0.0', '0.99.99')).toContain('needs Nightjar 1.0.0');
		expect(stops('0.9.10', '0.9.9')).toContain('needs Nightjar 0.9.10');
	});

	it('holds a running version with a prerelease suffix to its X.Y.Z alone', () => {
		write({ ...VALID, nightjar: '0.9.3' });
		expect(() => loadConfig(root, '0.9.3-rc.1')).not.toThrow();
		expect(stops('0.9.4', '0.9.3-rc.1')).toContain('this is 0.9.3-rc.1');
	});

	it('reads the running version from the package when none is handed in', () => {
		write({ ...VALID, nightjar: packageVersion() });
		expect(() => loadConfig(root)).not.toThrow();
		write({ ...VALID, nightjar: '999.0.0' });
		expect(() => loadConfig(root)).toThrow(/needs Nightjar 999\.0\.0 or newer/);
	});

	it('refuses a value that is no plain X.Y.Z, naming the key', () => {
		for (const bad of [
			'latest',
			'0.9',
			'>=0.9.1',
			'0.9.1-rc.1',
			'v0.9.1',
			'',
			9,
			null,
			['0.9.1']
		]) {
			expect(stops(bad, '0.9.1')).toMatch(/^factory\.json: nightjar: /m);
		}
	});
});

describe('the published JSON Schema', () => {
	it('is the schema factory.json is validated with (run npm run schema when this fails)', () => {
		const committed = readFileSync(
			new URL('../schema/factory.schema.json', import.meta.url),
			'utf8'
		);
		expect(committed).toBe(configJsonSchemaText());
	});

	it('says of `tests` that a Review round’s test files are run on the base too', () => {
		expect(configJsonSchemaText()).toContain(
			'the test files a Review round added or changed, before the next Review'
		);
	});
});

describe('workflows', () => {
	const step = { name: 'critique', prompt: '/some-skill critique', point: 'afterAllTickets' };
	const WORKFLOWS = { 'design-review': { steps: [step] } };

	it('loads named Workflows with their Steps, and a default', () => {
		write({
			...VALID,
			ports: { count: 2, env: ['WEB_PORT'] },
			workflows: {
				'design-review': {
					steps: [
						step,
						{
							name: 'polish',
							prompt: '/some-skill polish',
							point: 'afterEachTicket',
							model: 'opus',
							effort: 'high',
							budgetUsd: 5,
							until: 'nothing is left to polish',
							maxRounds: 4
						}
					],
					serve: 'npm run dev',
					allowedCommands: ['npm run e2e'],
					allowedTools: ['mcp__browser__*'],
					localNetwork: true
				}
			},
			defaultWorkflow: 'design-review'
		});
		const config = loadConfig(root);
		expect(config.defaultWorkflow).toBe('design-review');
		expect(config.workflows?.['design-review']?.steps.map((s) => s.name)).toEqual([
			'critique',
			'polish'
		]);
		expect(config.workflows?.['design-review']?.steps[1]).toMatchObject({ maxRounds: 4 });
	});

	it('has none by default, so a build adds nothing', () => {
		const config = loadValid();
		expect(config.workflows).toBeUndefined();
		expect(config.defaultWorkflow).toBeUndefined();
	});

	it.each([
		[{ steps: [] }, 'steps: a Workflow needs at least one Step'],
		[{ steps: [{ ...step, point: 'sometimes' }] }, 'point'],
		[{ steps: [{ ...step, prompt: ' ' }] }, 'give the Step a prompt'],
		[{ steps: [{ ...step, maxRounds: 3 }] }, 'maxRounds needs an until'],
		[{ steps: [step, step] }, 'a Step name is used twice'],
		[{ steps: [step], serve: 'npm run dev' }, 'a Workflow with serve needs ports'],
		[{ steps: [{ ...step, extra: 1 }] }, 'extra']
	])('refuses the Workflow %j', (workflow, said) => {
		write({ ...VALID, workflows: { w: workflow } });
		expect(refusal()).toContain(said);
	});

	// the sandbox is fixed like the deny rules: no key opens the network or turns it off
	it.each([
		[
			{ workflows: { w: { steps: [step], allowedDomains: ['registry.npmjs.org'] } } },
			'allowedDomains'
		],
		[{ workflows: { w: { steps: [step], sandbox: { enabled: false } } } }, 'sandbox'],
		[{ allowedDomains: ['registry.npmjs.org'] }, 'allowedDomains'],
		[{ sandbox: { network: { allowedDomains: ['*'] } } }, 'sandbox']
	])('refuses a key that would loosen the sandbox: %j', (over, said) => {
		write({ ...VALID, ...over });
		expect(refusal()).toContain(said);
	});

	describe('capture', () => {
		const served = (capture: unknown, more: object = {}) => ({
			...VALID,
			ports: { count: 1, env: ['WEB_PORT'] },
			workflows: { ui: { steps: [step], serve: 'npm run dev', capture, ...more } }
		});

		it('loads capture with its defaults, and no changed', () => {
			write(served({}));
			expect(loadConfig(root).workflows?.ui?.capture).toEqual({
				paths: [],
				viewports: [
					{ name: 'desktop', width: 1280, height: 800 },
					{ name: 'phone', width: 390, height: 844 }
				]
			});
		});

		it('loads the paths, viewports and changed globs it names', () => {
			const capture = {
				paths: ['/', '/settings?tab=a'],
				viewports: [{ name: 'tablet-2', width: 820, height: 1180 }],
				changed: ['src/ui/**', 'src/**/*.css']
			};
			write(served(capture));
			expect(loadConfig(root).workflows?.ui?.capture).toEqual(capture);
		});

		it.each([
			[{ paths: ['settings'] }, 'paths.0: a page is a path'],
			[{ paths: ['//evil.example'] }, 'paths.0: a page is a path'],
			[{ paths: ['/a b'] }, 'paths.0: a page is a path'],
			[{ paths: ['/a\tb'] }, 'paths.0: a page is a path'],
			[{ changed: [] }, 'changed: list a glob at least'],
			[{ changed: [' '] }, 'changed.0: a glob is empty'],
			[{ changed: ['/src/**'] }, "changed.0: a glob is relative to the repo's root"],
			[{ viewports: [] }, 'viewports: list a viewport at least'],
			[{ viewports: [{ name: 'Phone', width: 390, height: 844 }] }, 'viewports.0.name: '],
			[{ viewports: [{ name: 'p', width: 199, height: 844 }] }, 'viewports.0.width: '],
			[{ viewports: [{ name: 'p', width: 390, height: 4001 }] }, 'viewports.0.height: '],
			[{ viewports: [{ name: 'p', width: 390.5, height: 844 }] }, 'viewports.0.width: '],
			[
				{
					viewports: [
						{ name: 'p', width: 390, height: 844 },
						{ name: 'p', width: 400, height: 844 }
					]
				},
				'viewports: a viewport name is used twice'
			],
			[{ video: true }, ': Unrecognized key: "video"']
		])('refuses capture %j, naming the field', (capture, said) => {
			write(served(capture));
			expect(refusal()).toContain(
				`factory.json: workflows.ui.capture${said.startsWith(':') ? '' : '.'}${said}`
			);
		});

		it('refuses capture without serve, naming the Workflow', () => {
			write({ ...VALID, workflows: { ui: { steps: [step], capture: {} } } });
			expect(refusal()).toContain('factory.json: workflows.ui.capture: capture needs serve');
		});

		it('refuses capture on a note Workflow, naming the Workflow', () => {
			write(served({}, { steps: [], prompt: 'p', output: 'note' }));
			expect(refusal()).toContain(
				'factory.json: workflows.ui.capture: a Workflow with output "note" builds no app'
			);
		});
	});

	it('loads a Step whose prompt is an @file inside the repo', () => {
		write({
			...VALID,
			workflows: { w: { steps: [{ ...step, prompt: '@factory/steps/x.md' }] } }
		});
		expect(loadConfig(root).workflows?.w?.steps[0]?.prompt).toBe('@factory/steps/x.md');
	});

	it.each(['@../x.md', '@/etc/x', '@a/../../x.md', '@', '@C:\\x.md'])(
		'refuses the Step prompt %s, naming the Step',
		(prompt) => {
			write({ ...VALID, workflows: { w: { steps: [{ ...step, prompt }] } } });
			expect(refusal()).toContain('the Step "critique"');
			expect(refusal()).toContain('inside the repo');
		}
	);

	it('loads a Workflow with a prompt and no Steps, and one with both', () => {
		write({
			...VALID,
			workflows: {
				bug: { prompt: 'Write a failing test first.' },
				both: { prompt: 'p', steps: [step] }
			}
		});
		const { workflows } = loadConfig(root);
		expect(workflows?.bug).toEqual({ prompt: 'Write a failing test first.', steps: [] });
		expect(workflows?.both?.prompt).toBe('p');
		expect(workflows?.both?.steps).toHaveLength(1);
	});

	it('leaves the prompt out of a Workflow that names none', () => {
		write({ ...VALID, workflows: WORKFLOWS });
		expect(loadConfig(root).workflows?.['design-review']).not.toHaveProperty('prompt');
	});

	it('refuses an empty prompt, and a Workflow with neither Steps nor a prompt', () => {
		write({ ...VALID, workflows: { w: { prompt: ' ', steps: [step] } } });
		expect(refusal()).toContain('prompt: prompt is empty');
		write({ ...VALID, workflows: { w: {} } });
		expect(refusal()).toContain('a Workflow needs at least one Step or a prompt');
	});

	it('accepts a description on a Workflow, and refuses an empty one', () => {
		write({
			...VALID,
			workflows: { w: { description: 'A security change: pick it for auth work.', steps: [step] } }
		});
		expect(loadConfig(root).workflows?.w?.description).toBe(
			'A security change: pick it for auth work.'
		);
		write({ ...VALID, workflows: { w: { description: ' ', steps: [step] } } });
		expect(refusal()).toContain('description: description is one line');
		write({ ...VALID, workflows: { w: { description: 'one\ntwo', steps: [step] } } });
		expect(refusal()).toContain('description: description is one line');
		write({ ...VALID, workflows: WORKFLOWS });
		expect(loadConfig(root).workflows?.['design-review']).not.toHaveProperty('description');
	});

	it('accepts the bug Workflow Nightjar ships, as a repo copies it into workflows', () => {
		const bug: unknown = JSON.parse(
			readFileSync(new URL('../templates/workflows/bug.json', import.meta.url), 'utf8')
		);
		write({ ...VALID, workflows: { bug } });
		const prompt = loadConfig(root).workflows?.bug?.prompt ?? '';
		expect(prompt).toMatch(/test that shows the problem/);
		expect(prompt).toMatch(/see it fail/);
		expect(prompt).toMatch(/Fix the code/);
		expect(prompt).toMatch(/see it pass/);
		expect(prompt).toMatch(/Keep the test/);
		expect(prompt).toMatch(/final answer/);
	});

	it('accepts the refactor Workflow Nightjar ships: tests pin the behaviour, then verify reads the whole diff for a change, on any machine', () => {
		const refactor: unknown = JSON.parse(
			readFileSync(new URL('../templates/workflows/refactor.json', import.meta.url), 'utf8')
		);
		write({ ...VALID, workflows: { refactor } });
		const flow = loadConfig(root).workflows?.refactor;
		expect(flow).not.toHaveProperty('output');
		for (const key of ['serve', 'ports', 'localNetwork', 'allowedCommands', 'allowedTools']) {
			expect(flow).not.toHaveProperty(key);
		}
		const prompt = flow?.prompt ?? '';
		expect(prompt).toMatch(/refactor, and nothing else/);
		expect(prompt).toMatch(/characterisation tests/);
		expect(prompt).toMatch(/see them pass on the code as it is/);
		expect(prompt).toMatch(/small steps, and run the tests after each/);
		expect(prompt).toMatch(/Change no existing test's assertions/);
		expect(prompt).toMatch(/public interface, outputs, errors/);
		expect(prompt).toMatch(/Add no feature and fix no bug/);
		expect(prompt).toMatch(/final answer/);
		expect(flow?.steps.map((s) => [s.name, s.point])).toEqual([['verify', 'afterAllTickets']]);
		const [verify] = flow?.steps ?? [];
		expect(verify?.description).toBeTruthy();
		// inline: a repo copies one file; and no skill, which a headless Session may not load
		for (const text of [prompt, verify?.prompt ?? '']) {
			expect(text).not.toMatch(/^@/);
			expect(text).not.toMatch(/(^|\s)\/[a-z]/);
		}
		expect(verify?.prompt).toMatch(/notes folder/);
		expect(verify?.prompt).toMatch(/file:line/);
		expect(verify?.prompt).toMatch(/worst first/);
		expect(verify?.prompt).toMatch(/assertion changed/);
		expect(verify?.prompt).toMatch(/When it is missing/);
		expect(verify?.prompt).toMatch(/Feature's diff alone/);
		expect(verify?.until).toMatch(/person must decide/);
		expect(verify?.maxRounds).toBe(2);
		expect(verify?.budgetUsd).toBeGreaterThan(0);
	});

	it('takes an output of "note" and nothing else, and leaves it out of a Workflow that names none', () => {
		write({ ...VALID, workflows: { explore: { prompt: 'p', output: 'note' } } });
		expect(loadConfig(root).workflows?.explore?.output).toBe('note');
		write({ ...VALID, workflows: WORKFLOWS });
		expect(loadConfig(root).workflows?.['design-review']).not.toHaveProperty('output');
		write({ ...VALID, workflows: { w: { prompt: 'p', output: 'code' } } });
		expect(refusal()).toContain('output: output can only be "note"');
	});

	it('loads a Workflow’s own model and effort, each on its own, and refuses an empty one', () => {
		write({
			...VALID,
			workflows: {
				both: { prompt: 'p', model: 'opus', effort: 'high' },
				effort: { prompt: 'p', effort: 'max' }
			}
		});
		const { workflows } = loadConfig(root);
		expect(workflows?.both).toMatchObject({ model: 'opus', effort: 'high' });
		expect(workflows?.effort?.effort).toBe('max');
		expect(workflows?.effort).not.toHaveProperty('model');
		write({ ...VALID, workflows: { w: { prompt: 'p', model: ' ' } } });
		expect(refusal()).toContain('a model is empty');
		write({ ...VALID, workflows: { w: { prompt: 'p', effort: '' } } });
		expect(refusal()).toContain('an effort is empty');
	});

	it('loads a Workflow’s takes as a count from 2 to 4 or a list of 2 to 4 models, and leaves it out when none', () => {
		write({
			...VALID,
			workflows: {
				count: { prompt: 'p', takes: 3 },
				models: { prompt: 'p', takes: ['opus', 'sonnet'] },
				none: { prompt: 'p' }
			}
		});
		const { workflows } = loadConfig(root);
		expect(workflows?.count?.takes).toBe(3);
		expect(workflows?.models?.takes).toEqual(['opus', 'sonnet']);
		expect(workflows?.none).not.toHaveProperty('takes');
	});

	it.each([
		['a count of one', 1],
		['a count of five', 5],
		['a fractional count', 2.5],
		['one model', ['opus']],
		['five models', ['a', 'b', 'c', 'd', 'e']],
		['a model of two words', ['opus 4', 'sonnet']],
		['a number as a model', ['opus', '3']],
		['a comma inside a model', ['opus,sonnet', 'haiku']],
		['an empty model', ['opus', '']],
		['a string', 'opus, sonnet'],
		['a bool', true]
	])('refuses a Workflow’s takes of %s, as a Takes line would', (_what, takes) => {
		write({ ...VALID, workflows: { w: { prompt: 'p', takes } } });
		expect(refusal()).toContain('workflows.w.takes');
	});

	it('refuses takes on a Workflow with output "note", which writes no code', () => {
		write({ ...VALID, workflows: { w: { prompt: 'p', output: 'note', takes: 2 } } });
		expect(refusal()).toContain('takes');
		expect(refusal()).toContain('output "note"');
	});

	it('accepts the exploration Workflow Nightjar ships: a note of findings, sources and a recommendation, no code', () => {
		const exploration: unknown = JSON.parse(
			readFileSync(new URL('../templates/workflows/exploration.json', import.meta.url), 'utf8')
		);
		write({ ...VALID, workflows: { exploration } });
		const flow = loadConfig(root).workflows?.exploration;
		expect(flow?.output).toBe('note');
		expect(flow?.steps).toEqual([]);
		const prompt = flow?.prompt ?? '';
		expect(prompt).toMatch(/docs\/research\//);
		expect(prompt).toMatch(/Findings/);
		expect(prompt).toMatch(/Sources/);
		expect(prompt).toMatch(/Recommendation/);
		expect(prompt).toMatch(/no code change/);
	});

	it('accepts the docs Workflow Nightjar ships: find lists what the diff made wrong, update fixes it, on any machine', () => {
		const docs: unknown = JSON.parse(
			readFileSync(new URL('../templates/workflows/docs.json', import.meta.url), 'utf8')
		);
		write({ ...VALID, workflows: { docs } });
		const flow = loadConfig(root).workflows?.docs;
		expect(flow).not.toHaveProperty('prompt');
		expect(flow).not.toHaveProperty('output');
		for (const key of ['serve', 'ports', 'localNetwork', 'allowedCommands', 'allowedTools']) {
			expect(flow).not.toHaveProperty(key);
		}
		expect(flow?.steps.map((s) => [s.name, s.point])).toEqual([
			['find', 'afterAllTickets'],
			['update', 'afterAllTickets']
		]);
		const [find, update] = flow?.steps ?? [];
		// inline prompts: a repo copies one file, and an @file prompt would need a second
		expect(find?.prompt).not.toMatch(/^@/);
		expect(update?.prompt).not.toMatch(/^@/);
		// no Step names a skill, which a headless Session may not load
		expect(`${find?.prompt ?? ''} ${update?.prompt ?? ''}`).not.toMatch(/(^|\s)\/[a-z]/);
		expect(find?.until).toBeUndefined();
		expect(find?.prompt).toMatch(/notes folder/);
		expect(find?.prompt).toMatch(/file:line/);
		expect(find?.prompt).toMatch(/worst first/);
		expect(find?.prompt).toMatch(/Change no file/);
		expect(update?.prompt).toMatch(/list in the notes folder/);
		expect(update?.prompt).toMatch(/Change only docs/);
		expect(update?.prompt).toMatch(/When it is missing/);
		expect(update?.prompt).toMatch(/Feature's diff alone/);
		expect(update?.until).toMatch(/empty/);
		expect(update?.until).toMatch(/person must decide/);
		expect(update?.maxRounds).toBe(3);
		expect(update?.budgetUsd).toBeGreaterThan(0);
	});

	it.each([
		['tests', ['gaps', 'cover']],
		['properties', ['properties']],
		['simplify', ['simplify']],
		['performance', ['profile', 'speed-up']],
		['accessibility', ['a11y-audit', 'a11y-fix']],
		['security', ['scan', 'harden']],
		['deps', ['audit', 'trim']],
		['code-review', ['review', 'address']],
		['changelog', ['changelog']]
	])(
		'accepts the %s recipe Nightjar ships, as Steps after all Tickets that run on any machine',
		(name, steps) => {
			const recipe: unknown = JSON.parse(
				readFileSync(new URL(`../templates/workflows/${name}.json`, import.meta.url), 'utf8')
			);
			write({ ...VALID, workflows: { [name]: recipe } });
			const flow = loadConfig(root).workflows?.[name];
			expect(flow).not.toHaveProperty('prompt');
			expect(flow).not.toHaveProperty('output');
			for (const key of ['serve', 'ports', 'localNetwork', 'allowedCommands', 'allowedTools']) {
				expect(flow).not.toHaveProperty(key);
			}
			expect(flow?.steps.map((s) => s.name)).toEqual(steps);
			for (const step of flow?.steps ?? []) {
				expect(step.point).toBe('afterAllTickets');
				expect(step.description).toBeTruthy();
				// inline: a repo copies one file
				expect(step.prompt).not.toMatch(/^@/);
				// no skill, which a headless Session may not load
				expect(step.prompt).not.toMatch(/(^|\s)\/[a-z]/);
				// a list a later Step reads, or a later run on another machine works without
				if (step.until) expect(step.prompt).toMatch(/When it is missing/);
			}
		}
	);

	it('names no library in the properties recipe, keeps its tests repeatable, and changes nothing in a repo with no library', () => {
		const properties: unknown = JSON.parse(
			readFileSync(new URL('../templates/workflows/properties.json', import.meta.url), 'utf8')
		);
		write({ ...VALID, workflows: { properties } });
		const [step] = loadConfig(root).workflows?.properties?.steps ?? [];
		expect(JSON.stringify(properties)).not.toMatch(/fast-check|hypothesis|proptest|quickcheck/i);
		expect(step?.prompt).toMatch(/When the repo has none, change nothing/);
		expect(step?.prompt).toMatch(/smallest input that broke it as an ordinary test/);
		expect(step?.prompt).toMatch(/older than the Feature[^\n]*Never fix it here/);
		expect(step?.prompt).toMatch(/random seed/);
		expect(step?.until).toMatch(/person must decide/);
		expect(step?.maxRounds).toBe(3);
		expect(step?.budgetUsd).toBe(5);
	});

	it('describes every recipe Nightjar ships in one line, and sets a model on the Workflow only where it is the point of it', () => {
		const dir = new URL('../templates/workflows/', import.meta.url);
		const names = readdirSync(dir).filter((file) => file.endsWith('.json'));
		expect(names.length).toBeGreaterThan(0);
		for (const file of names) {
			const flow = z
				.object({ description: z.string().optional() })
				.loose()
				.parse(JSON.parse(readFileSync(new URL(file, dir), 'utf8')));
			expect(flow.description, file).toMatch(/\S/);
			expect(flow.description, file).not.toContain('\n');
			// a recipe that needs a model sets it on its Step, as code-review does; only security sets one on the Workflow
			if (file === 'security.json') expect(flow, file).toHaveProperty('model');
			else expect(flow, file).not.toHaveProperty('model');
			expect(flow, file).not.toHaveProperty('effort');
		}
	});

	it('accepts the qa Workflow Nightjar ships: each Ticket built test-first, then a test for each acceptance criterion that has none, on any machine', () => {
		const qa: unknown = JSON.parse(
			readFileSync(new URL('../templates/workflows/qa.json', import.meta.url), 'utf8')
		);
		write({ ...VALID, workflows: { qa } });
		const flow = loadConfig(root).workflows?.qa;
		expect(flow?.description).toMatch(/\S/);
		expect(flow).not.toHaveProperty('output');
		// nothing widens a Session: it runs the same on macOS, Linux and WSL2
		for (const key of ['serve', 'ports', 'localNetwork', 'allowedCommands', 'allowedTools']) {
			expect(flow).not.toHaveProperty(key);
		}
		const prompt = flow?.prompt ?? '';
		expect(prompt).toMatch(/test-first/);
		expect(prompt).toMatch(/Before you change any code/);
		expect(prompt).toMatch(/each acceptance criterion/);
		expect(prompt).toMatch(/see each one fail/);
		// no skill, which a headless Session may not load
		expect(prompt).not.toMatch(/(^|\s)\/[a-z]/);
		expect(flow?.steps.map((s) => [s.name, s.point])).toEqual([
			['cover-criteria', 'afterAllTickets']
		]);
		const [cover] = flow?.steps ?? [];
		expect(cover?.description).toBeTruthy();
		// inline: a repo copies one file
		expect(cover?.prompt).not.toMatch(/^@/);
		expect(cover?.prompt).not.toMatch(/(^|\s)\/[a-z]/);
		expect(cover?.prompt).toMatch(/acceptance criteria of each Ticket/);
		expect(cover?.prompt).toMatch(/Change only tests/);
		expect(cover?.budgetUsd).toBeGreaterThan(0);
	});

	it('sets a stronger model on the security Workflow Nightjar ships, and holds no Feature back with it: its Steps are advisory', () => {
		const security: unknown = JSON.parse(
			readFileSync(new URL('../templates/workflows/security.json', import.meta.url), 'utf8')
		);
		write({ ...VALID, model: 'sonnet', workflows: { security } });
		const flow = loadConfig(root).workflows?.security;
		expect(flow?.model).toBe('opus');
		expect(flow).not.toHaveProperty('effort');
		const [scan] = flow?.steps ?? [];
		expect(scan?.point).toBe('afterAllTickets');
		expect(scan?.prompt).toMatch(/notes folder/);
		expect(scan?.prompt).toMatch(/worst first/);
		expect(scan?.prompt).toMatch(/Change no file/);
	});

	it('reviews on a model of its own in the code-review recipe, for a second opinion on the build, and fixes on the default', () => {
		const recipe: unknown = JSON.parse(
			readFileSync(new URL('../templates/workflows/code-review.json', import.meta.url), 'utf8')
		);
		write({ ...VALID, model: 'sonnet', workflows: { 'code-review': recipe } });
		const [review, address] = loadConfig(root).workflows?.['code-review']?.steps ?? [];
		expect(review?.model).toBe('opus');
		expect(address?.model).toBeUndefined();
	});

	it('checks every licence the deps recipe sees change, and never passes one it could not read', () => {
		const recipe: unknown = JSON.parse(
			readFileSync(new URL('../templates/workflows/deps.json', import.meta.url), 'utf8')
		);
		write({ ...VALID, workflows: { deps: recipe } });
		const [audit, trim] = loadConfig(root).workflows?.deps?.steps ?? [];
		expect(audit?.prompt).toMatch(/Change no file/);
		expect(audit?.prompt).toMatch(/no network/);
		expect(audit?.prompt).toMatch(/runtime or dev, direct, transitive, peer, optional or bundled/);
		expect(audit?.prompt).toMatch(/peerDependencies/);
		expect(audit?.prompt).toMatch(/optionalDependencies/);
		expect(audit?.prompt).toMatch(
			/optional flag in peerDependenciesMeta changed counts as a changed peer/
		);
		expect(audit?.prompt).toMatch(/devDependencies/);
		expect(audit?.prompt).toMatch(/never skip one because it is dev-only/);
		expect(audit?.prompt).toMatch(/bundledDependencies or bundleDependencies/);
		expect(audit?.prompt).toMatch(/with no change to the list, so check every one/);
		expect(audit?.prompt).toMatch(/lockfile entry is the only place to read its licence/);
		expect(audit?.prompt).toMatch(/base branch's lockfile/);
		expect(audit?.prompt).toMatch(/whose range changed/);
		expect(audit?.prompt).toMatch(/admits versions the old one did not/);
		expect(audit?.prompt).toMatch(/never treat a licence you could not read as unchanged/);
		expect(audit?.prompt).toMatch(
			/every licence change, every unverified licence, every changed peer or optional range and every changed bundled package, even when there is none/
		);
		expect(trim?.prompt).toMatch(/never take one off the list/);
		expect(trim?.prompt).toMatch(/never change a version/);
		expect(trim?.until).toMatch(/person must decide/);
	});

	it('accepts the design-review recipe Nightjar ships: critique, then polish, against the served app', () => {
		const recipe: unknown = JSON.parse(
			readFileSync(new URL('../templates/workflows/design-review.json', import.meta.url), 'utf8')
		);
		// ports sits at the top of factory.json, not in a Workflow: a repo adds it beside the recipe
		write({
			...VALID,
			ports: { count: 1, env: ['APP_PORT'] },
			workflows: { 'design-review': recipe }
		});
		const flow = loadConfig(root).workflows?.['design-review'];
		expect(flow).not.toHaveProperty('prompt');
		expect(flow).not.toHaveProperty('output');
		expect(flow?.serve).toMatch(/\$APP_PORT/);
		expect(flow?.localNetwork).toBe(true);
		expect(flow?.capture?.paths).toEqual(['/']);
		expect(flow?.capture?.viewports.map((v) => v.name)).toEqual(['phone', 'desktop']);
		expect(flow?.steps.map((s) => s.name)).toEqual(['critique', 'polish']);
		for (const step of flow?.steps ?? []) {
			expect(step.point).toBe('afterAllTickets');
			expect(step.description).toBeTruthy();
			expect(step.prompt).not.toMatch(/^@/);
			expect(step.prompt).not.toMatch(/(^|\s)\/[a-z]/);
			// the Step reaches the app by its port, and by the command allowedCommands lists
			expect(step.prompt).toMatch(/127\.0\.0\.1:\$APP_PORT/);
		}
		const [critique, polish] = flow?.steps ?? [];
		expect(critique?.until).toBeUndefined();
		expect(critique?.prompt).toMatch(/notes folder/);
		expect(critique?.prompt).toMatch(/file:line/);
		expect(critique?.prompt).toMatch(/worst first/);
		expect(critique?.prompt).toMatch(/Change no file/);
		expect(critique?.prompt).toMatch(/npx playwright screenshot/);
		expect(flow?.allowedCommands).toEqual(['npx playwright screenshot *']);
		expect(polish?.prompt).toMatch(/When it is missing/);
		expect(polish?.prompt).toMatch(/Feature's diff alone/);
		expect(polish?.until).toMatch(/person must decide/);
		expect(polish?.maxRounds).toBeGreaterThan(0);
		expect(polish?.budgetUsd).toBeGreaterThan(0);
	});

	it('accepts the migrate Workflow Nightjar ships: one slice a Ticket, then leftovers and finish, on any machine', () => {
		const recipe: unknown = JSON.parse(
			readFileSync(new URL('../templates/workflows/migrate.json', import.meta.url), 'utf8')
		);
		write({ ...VALID, workflows: { migrate: recipe } });
		const flow = loadConfig(root).workflows?.migrate;
		expect(flow).not.toHaveProperty('output');
		// no codemod needs a widened Session: it runs the same on macOS, Linux and WSL2
		for (const key of ['serve', 'ports', 'localNetwork', 'allowedCommands', 'allowedTools']) {
			expect(flow).not.toHaveProperty(key);
		}
		const prompt = flow?.prompt ?? '';
		expect(prompt).toMatch(/one slice of a migration/);
		expect(prompt).toMatch(/no network/);
		expect(prompt).toMatch(/node_modules or the vendor directory/);
		expect(prompt).toMatch(/Do not install, add, remove or bump a dependency/);
		expect(prompt).toMatch(/Base line/);
		expect(prompt).toMatch(/Change only what this Ticket's slice covers/);
		expect(prompt).toMatch(/Keep behaviour the same/);
		expect(prompt).toMatch(/Leave the check passing at the end of this Ticket/);
		expect(prompt).toMatch(/thin adapter/);
		expect(prompt).toMatch(/not through a compatibility layer/);
		expect(prompt).toMatch(/Change no test's assertions, except where the new API forces it/);
		expect(prompt).toMatch(/still uses the old API, as file:line/);
		expect(flow?.steps.map((s) => [s.name, s.point])).toEqual([
			['leftovers', 'afterAllTickets'],
			['finish', 'afterAllTickets']
		]);
		for (const step of flow?.steps ?? []) {
			expect(step.description).toBeTruthy();
			expect(step.prompt).not.toMatch(/^@/);
			expect(step.prompt).not.toMatch(/(^|\s)\/[a-z]/);
		}
		const [leftovers, finish] = flow?.steps ?? [];
		expect(leftovers?.until).toBeUndefined();
		expect(leftovers?.prompt).toMatch(/whole repo/);
		expect(leftovers?.prompt).toMatch(/notes folder/);
		expect(leftovers?.prompt).toMatch(/file:line/);
		expect(leftovers?.prompt).toMatch(/needs a decision/);
		expect(leftovers?.prompt).toMatch(/Change no file/);
		expect(finish?.prompt).toMatch(/list in the notes folder/);
		expect(finish?.prompt).toMatch(/When it is missing/);
		expect(finish?.prompt).toMatch(/search the whole repo yourself/);
		expect(finish?.prompt).toMatch(/Remove an adapter/);
		expect(finish?.until).toMatch(/empty/);
		expect(finish?.until).toMatch(/person must decide/);
		expect(finish?.maxRounds).toBe(3);
		expect(finish?.budgetUsd).toBeGreaterThan(0);
	});

	it('refuses a default that names no Workflow', () => {
		write({ ...VALID, workflows: WORKFLOWS, defaultWorkflow: 'nope' });
		expect(refusal()).toContain('defaultWorkflow: names no Workflow of workflows');
		write({ ...VALID, defaultWorkflow: 'design-review' });
		expect(refusal()).toContain('defaultWorkflow: names no Workflow of workflows');
	});
});

describe("this repo's own factory.json", () => {
	it('installs in setup, since a sandboxed Session cannot fetch', () => {
		const config = loadConfig(fileURLToPath(new URL('..', import.meta.url)));
		expect(config.setup).toBe('npm install');
		expect(config.allowedCommands).not.toContain('npm install');
	});

	it('runs the Conflict fix on the default count', () => {
		const config = loadConfig(fileURLToPath(new URL('..', import.meta.url)));
		expect(config.conflicts).toEqual({ enabled: true });
	});
});
