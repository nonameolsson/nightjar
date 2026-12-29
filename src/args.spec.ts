import { describe, expect, it } from 'vitest';
import {
	apiKeyProblem,
	parseArgs,
	platformProblem,
	RETRO_USAGE,
	SHORTLIST_USAGE,
	SURVEY_USAGE,
	USAGE,
	usageFor
} from './args.js';
import { repoFromRemote, siblingRemote } from './github/api.js';
import { RETRO_MINUTES, RETRO_USD } from './retro.js';
import { SHORTLIST_MINUTES, SHORTLIST_USD } from './shortlist.js';

describe('USAGE', () => {
	it('lists upgrade under MAINTAIN, with what --dry-run does', () => {
		const maintain = USAGE.slice(USAGE.indexOf('\nMAINTAIN\n'), USAGE.indexOf('repair-ledger'));
		expect(maintain).toContain('nightjar upgrade [--dry-run]');
		expect(maintain).toContain('--dry-run     only print what it would change');
	});
});

describe('the usage of build and doctor', () => {
	it.each(['build', 'doctor'])('says --profile of %s wins over the Login pool', (command) => {
		const line = usageFor([command])
			.split('\n')
			.find((l) => l.startsWith('  --profile NAME'));
		expect(line).toMatch(/config\.json's .*profiles, the Login pool$/);
	});
});

describe('parseArgs', () => {
	it('reads each mode and the flags', () => {
		expect(parseArgs(['--watch'])).toEqual({ mode: 'watch', useApiKey: false });
		expect(parseArgs(['--once'])).toEqual({ mode: 'once', useApiKey: false });
		expect(parseArgs(['doctor'])).toEqual({ mode: 'doctor', useApiKey: false });
		expect(parseArgs(['doctor', '--use-api-key'])).toEqual({ mode: 'doctor', useApiKey: true });
		// --dry-run is the old name of doctor
		expect(parseArgs(['--dry-run'])).toEqual({ mode: 'doctor', useApiKey: false });
		// doctor with a Feature checks that Feature, whichever is said first
		expect(parseArgs(['doctor', '#42'])).toEqual({
			mode: 'doctor',
			feature: '42',
			useApiKey: false
		});
		expect(parseArgs(['42', '--dry-run'])).toEqual({
			mode: 'doctor',
			feature: '42',
			useApiKey: false
		});
		expect(parseArgs(['#42', '--model', 'opus', '--effort', 'high', '--use-api-key'])).toEqual({
			mode: 'feature',
			feature: '42',
			useApiKey: true,
			model: 'opus',
			effort: 'high'
		});
		expect(parseArgs(['7'])).toEqual({ mode: 'feature', feature: '7', useApiKey: false });
		// a Tracker module's own keys, as Jira or Linear spell them
		expect(parseArgs(['PROJ-123'])).toEqual({
			mode: 'feature',
			feature: 'PROJ-123',
			useApiKey: false
		});
	});

	it('reads build as the verb of a build, and keeps the bare forms', () => {
		expect(parseArgs(['build', '42'])).toEqual(parseArgs(['42']));
		expect(parseArgs(['build', '#42', '--model', 'opus'])).toEqual({
			mode: 'feature',
			feature: '42',
			useApiKey: false,
			model: 'opus'
		});
		expect(parseArgs(['build', 'PROJ-123'])).toMatchObject({
			mode: 'feature',
			feature: 'PROJ-123'
		});
		expect(parseArgs(['build', '--once'])).toEqual(parseArgs(['--once']));
		expect(parseArgs(['build', '--watch', '--poll', '45'])).toMatchObject({
			mode: 'watch',
			poll: 45
		});
		expect(parseArgs(['build'])).toBe('build needs a Feature, --watch or --once');
		expect(parseArgs(['build', '1', '2'])).toBe(
			'choose one of --watch, --once, a Feature and doctor'
		);
		expect(parseArgs(['build', '42', '--poll', '60'])).toBe('--poll goes with --watch only');
		const alone =
			'build goes with one Feature, --watch or --once, and not with doctor, retro or preflight';
		expect(parseArgs(['build', 'doctor'])).toBe(alone);
		expect(parseArgs(['build', 'retro'])).toBe(alone);
		expect(parseArgs(['build', 'preflight', '42'])).toBe(alone);
	});

	it('reads --poll with --watch, and refuses it elsewhere or under 30', () => {
		expect(parseArgs(['--watch', '--poll', '45'])).toEqual({
			mode: 'watch',
			useApiKey: false,
			poll: 45
		});
		expect(parseArgs(['--poll', '30', '--watch'])).toMatchObject({ poll: 30 });
		expect(parseArgs(['--watch', '--poll', '29'])).toMatch(/at least 30/);
		expect(parseArgs(['--watch', '--poll', 'soon'])).toMatch(/at least 30/);
		expect(parseArgs(['--watch', '--poll'])).toBe('--poll needs a value');
		expect(parseArgs(['--once', '--poll', '60'])).toBe('--poll goes with --watch only');
		expect(parseArgs(['--poll', '60'])).toBe('say what to build');
	});

	it('reads retro, with --create and the flags a Session takes, and nothing that builds', () => {
		expect(parseArgs(['retro'])).toEqual({ mode: 'retro', useApiKey: false });
		expect(parseArgs(['retro', '--create', '--model', 'opus', '--profile', 'work'])).toEqual({
			mode: 'retro',
			useApiKey: false,
			create: true,
			model: 'opus',
			profile: 'work'
		});
		const alone = 'retro goes alone, with no --watch, --once, Feature or doctor';
		expect(parseArgs(['retro', '--once'])).toBe(alone);
		expect(parseArgs(['retro', '42'])).toBe(alone);
		expect(parseArgs(['doctor', 'retro'])).toBe(alone);
		expect(parseArgs(['retro', '--poll', '60'])).toBe('--poll goes with --watch only');
		expect(parseArgs(['--once', '--create'])).toBe('--create goes with retro or survey only');
	});

	it('reads survey, with one PATH, --create and the flags a Session takes, and nothing that builds', () => {
		expect(parseArgs(['survey'])).toEqual({ mode: 'survey', useApiKey: false });
		expect(parseArgs(['survey', 'src/', '--create', '--model', 'opus'])).toEqual({
			mode: 'survey',
			useApiKey: false,
			path: 'src/',
			create: true,
			model: 'opus'
		});
		expect(parseArgs(['--effort', 'high', 'survey', './docs/adr'])).toEqual({
			mode: 'survey',
			useApiKey: false,
			path: './docs/adr',
			effort: 'high'
		});
		expect(parseArgs(['survey', 'src', 'docs'])).toBe('survey takes one PATH at most');
		const alone =
			'survey goes alone, with no --watch, --once, Feature, doctor, retro, explore or preflight';
		expect(parseArgs(['survey', '--once'])).toBe(alone);
		expect(parseArgs(['42', 'survey'])).toBe(alone);
		expect(parseArgs(['survey', 'retro'])).toBe(alone);
		expect(parseArgs(['doctor', 'survey'])).toBe(alone);
		expect(parseArgs(['survey', '--poll', '60'])).toBe('--poll goes with --watch only');
	});

	it('says in survey’s usage that it ranks up to five refactors and that --create makes the top one', () => {
		expect(usageFor(['survey', '--bad'])).toBe(SURVEY_USAGE);
		for (const usage of [SURVEY_USAGE, USAGE]) {
			expect(usage).toContain('rank up to five refactors');
			expect(usage).not.toContain('propose one refactor');
		}
		expect(SURVEY_USAGE).toContain('--create  make the top one on the Tracker, with no Signal');
		expect(USAGE).toContain('--create      make the top one on the Tracker, with no Signal');
	});

	it('reads shortlist with the flags a Session takes, and nothing else', () => {
		expect(parseArgs(['shortlist'])).toEqual({ mode: 'shortlist', useApiKey: false });
		expect(
			parseArgs(['shortlist', '--model', 'opus', '--effort', 'high', '--profile', 'work'])
		).toEqual({
			mode: 'shortlist',
			useApiKey: false,
			model: 'opus',
			effort: 'high',
			profile: 'work'
		});
		const alone =
			'shortlist goes alone, with no --watch, --once, Feature, doctor, retro, survey, explore or preflight';
		for (const other of ['--once', '42', 'doctor', 'retro', 'survey', 'explore', 'preflight'])
			expect(parseArgs(['shortlist', other])).toBe(alone);
		expect(parseArgs(['shortlist', '--create'])).toBe('--create goes with retro or survey only');
		expect(parseArgs(['shortlist', '--poll', '60'])).toBe('--poll goes with --watch only');
		expect(parseArgs(['shortlist', '--parallel', '2'])).toBe(
			'--parallel goes with --watch and --once only'
		);
		// a folder of that name is still a Survey's PATH
		expect(parseArgs(['survey', 'shortlist'])).toMatchObject({ mode: 'survey', path: 'shortlist' });
	});

	it('says what a Shortlist may spend, as src/shortlist.ts caps it', () => {
		const caps = `at most $${String(SHORTLIST_USD)} and ${String(SHORTLIST_MINUTES)} minutes)`;
		expect(usageFor(['shortlist', '--bad'])).toBe(SHORTLIST_USAGE);
		expect(SHORTLIST_USAGE).toContain(caps);
		expect(USAGE.replace(/\s+/g, ' ')).toContain(
			`One read-only Session reads the open issues (${caps}`
		);
	});

	it('says what a Retro may spend, as src/retro.ts caps it', () => {
		const caps = `at most $${String(RETRO_USD)} and ${String(RETRO_MINUTES)} minutes)`;
		expect(RETRO_USAGE).toContain(caps);
		expect(USAGE).toContain(`in .factory/plans/ (${caps}.`);
	});

	it('says under START that nightjar app makes a Nightjar App and saves it to config.json', () => {
		const start = USAGE.slice(USAGE.indexOf('START'), USAGE.indexOf('QUEUE'));
		expect(start).toContain('nightjar app [--org ORG] [--replace] [--port PORT]');
		expect(start).toContain('Make a Nightjar App on GitHub');
		expect(start).toContain('--org         make it under this organization');
	});

	it('reads explore with one issue and the flags a Session takes, and nothing that builds', () => {
		expect(parseArgs(['explore', '#42'])).toEqual({
			mode: 'explore',
			feature: '42',
			useApiKey: false
		});
		expect(parseArgs(['explore', 'PROJ-7', '--model', 'opus', '--use-api-key'])).toEqual({
			mode: 'explore',
			feature: 'PROJ-7',
			useApiKey: true,
			model: 'opus'
		});
		expect(parseArgs(['explore'])).toBe('say which issue to explore: nightjar explore ISSUE');
		const alone = 'explore goes with one issue alone, with no --watch, --once, doctor or retro';
		expect(parseArgs(['explore', '--watch'])).toBe(alone);
		expect(parseArgs(['explore', 'doctor', '42'])).toBe(alone);
		expect(parseArgs(['retro', 'explore', '42'])).toBe(alone);
		expect(parseArgs(['explore', '42', '43'])).toBe(
			'choose one of --watch, --once, a Feature and doctor'
		);
		expect(parseArgs(['explore', '42', '--poll', '60'])).toBe('--poll goes with --watch only');
	});

	it('reads preflight with one Feature and the flags a Session takes, and nothing that builds', () => {
		expect(parseArgs(['preflight', '#42'])).toEqual({
			mode: 'preflight',
			feature: '42',
			useApiKey: false
		});
		expect(parseArgs(['preflight', 'PROJ-7', '--model', 'opus', '--effort', 'high'])).toEqual({
			mode: 'preflight',
			feature: 'PROJ-7',
			useApiKey: false,
			model: 'opus',
			effort: 'high'
		});
		expect(parseArgs(['preflight'])).toBe('preflight needs one Feature');
		const alone = 'preflight goes with one Feature, and no --watch, --once, doctor or retro';
		expect(parseArgs(['preflight', '42', '--once'])).toBe(alone);
		expect(parseArgs(['preflight', '42', '43'])).toBe(alone);
		expect(parseArgs(['doctor', 'preflight', '42'])).toBe(alone);
		expect(parseArgs(['retro', 'preflight', '42'])).toBe(alone);
		expect(parseArgs(['preflight', '42', '--poll', '60'])).toBe('--poll goes with --watch only');
		expect(parseArgs(['preflight', '42', '--parallel', '2'])).toBe(
			'--parallel goes with --watch and --once only'
		);
	});

	it('reads --parallel with --watch or --once, and refuses it elsewhere or out of range', () => {
		expect(parseArgs(['--watch', '--parallel', '3'])).toMatchObject({ mode: 'watch', parallel: 3 });
		expect(parseArgs(['--parallel', '8', '--once'])).toMatchObject({ mode: 'once', parallel: 8 });
		expect(parseArgs(['--watch'])).not.toHaveProperty('parallel');
		const only = '--parallel goes with --watch and --once only';
		expect(parseArgs(['42', '--parallel', '2'])).toBe(only);
		expect(parseArgs(['doctor', '--parallel', '2'])).toBe(only);
		expect(parseArgs(['doctor', '42', '--parallel', '2'])).toBe(only);
		for (const bad of ['0', '9', '1.5', 'many'])
			expect(parseArgs(['--watch', '--parallel', bad])).toMatch(/from 1 to 8/);
		expect(parseArgs(['--watch', '--parallel'])).toBe('--parallel needs a value');
	});

	it('reads --profile with its name', () => {
		expect(parseArgs(['--once', '--profile', 'work'])).toEqual({
			mode: 'once',
			useApiKey: false,
			profile: 'work'
		});
		expect(parseArgs(['--once', '--profile'])).toBe('--profile needs a value');
	});

	it('names what is wrong', () => {
		expect(parseArgs([])).toBe('say what to build');
		expect(parseArgs(['--watch', '--once'])).toBe(
			'choose one of --watch, --once, a Feature and doctor'
		);
		expect(parseArgs(['doctor', '--once'])).toBe(
			'choose one of --watch, --once, a Feature and doctor'
		);
		expect(parseArgs(['1', '2'])).toBe('choose one of --watch, --once, a Feature and doctor');
		expect(parseArgs(['--model'])).toBe('--model needs a value');
		expect(parseArgs(['--effort', '--once'])).toBe('--effort needs a value');
		expect(parseArgs(['--detach'])).toBe('unknown argument --detach');
	});

	it('reads a bare word without a digit as a mistyped command, not a Feature id', () => {
		expect(parseArgs(['doctr'])).toBe('unknown command doctr');
		expect(parseArgs(['PROJ-123'])).toMatchObject({ mode: 'feature', feature: 'PROJ-123' });
		expect(parseArgs(['#42'])).toMatchObject({ mode: 'feature', feature: '42' });
	});
});

describe('repoFromRemote', () => {
	it('reads owner and name from an ssh or https origin', () => {
		expect(repoFromRemote('git@github.com:someone/app.git')).toBe('someone/app');
		expect(repoFromRemote('https://github.com/someone/app\n')).toBe('someone/app');
		expect(repoFromRemote('https://dev.azure.com/o/p/_git/r')).toBeNull();
	});
});

describe('siblingRemote', () => {
	it('names another repo of the owner in the form origin is in', () => {
		expect(siblingRemote('git@github.com:someone/app.git', 'api')).toBe(
			'git@github.com:someone/api.git'
		);
		expect(siblingRemote('https://github.com/someone/app\n', 'api')).toBe(
			'https://github.com/someone/api'
		);
		expect(siblingRemote('https://github.com/someone/app.git', 'api')).toBe(
			'https://github.com/someone/api.git'
		);
		expect(siblingRemote('https://dev.azure.com/o/p/_git/r', 'api')).toBeNull();
	});
});

describe('apiKeyProblem', () => {
	it('refuses a key in the shell unless the person chose it', () => {
		expect(apiKeyProblem({ ANTHROPIC_API_KEY: 'sk' }, false)).toMatch(/Unset it/);
		expect(apiKeyProblem({ ANTHROPIC_API_KEY: 'sk' }, true)).toBeNull();
		expect(apiKeyProblem({}, false)).toBeNull();
	});
});

describe('platformProblem', () => {
	it('stops native Windows, and lets macOS, Linux and WSL2 (which reports linux) through', () => {
		expect(platformProblem('win32')).toBe(
			'native Windows is not supported; Nightjar runs on macOS, Linux and WSL2.'
		);
		expect(platformProblem('darwin')).toBeNull();
		expect(platformProblem('linux')).toBeNull();
	});
});
