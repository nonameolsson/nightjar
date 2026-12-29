// `nightjar --help` is how a newcomer checks an install worked: usage on stdout, exit 0.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { USAGE } from './args.js';
import { runNightjar } from './main.js';

let out: string[];
let err: string[];
beforeEach(() => {
	out = [];
	err = [];
	vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
	vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
});
afterEach(() => vi.restoreAllMocks());

describe('nightjar --help', () => {
	it.each([['--help'], ['-h'], ['help']])('%s prints the usage and exits 0', async (flag) => {
		const code = await runNightjar([flag], { os: { platform: 'linux', kernel: '' } });
		expect(code).toBe(0);
		expect(out).toEqual([USAGE]);
		expect(err).toEqual([]);
	});

	it('names doctor with a Feature', async () => {
		await runNightjar(['--help'], { os: { platform: 'linux', kernel: '' } });
		expect(out.join('\n')).toContain('doctor [FEATURE]');
		expect(out.join('\n')).toContain('With FEATURE, check that');
	});
});

describe('nightjar --help, for a reader', () => {
	const lines = USAGE.split('\n');

	it('fits an 80-column terminal', () => {
		expect(lines.filter((l) => l.length > 80)).toEqual([]);
	});

	it('shows init in the first 15 lines', () => {
		expect(lines.slice(0, 15).join('\n')).toContain('nightjar init');
	});

	it('defines its terms, names both settings files and the exit codes', () => {
		expect(USAGE).toContain('Go          the Signal you put on a Feature');
		expect(USAGE).toContain('~/.config/nightjar/config.json is yours');
		expect(USAGE).toContain('Exit codes: 0 done');
	});

	it('names nightjar app with its flags', () => {
		expect(USAGE).toContain('nightjar app [--org ORG] [--replace] [--port PORT]');
		expect(USAGE).toContain('--port        serve the page on this port, 4547 by default');
	});

	it('lists the flags of intake and ui', () => {
		expect(USAGE).toContain('--host        listen on this address');
		expect(USAGE).toContain('--port        listen on this port, 4545 by default');
	});
});

describe('nightjar COMMAND --help', () => {
	const linux = { os: { platform: 'linux', kernel: '' } } as const;

	it.each([
		['ui', 'usage: nightjar ui [--port PORT]'],
		['logbook', 'usage: nightjar logbook FEATURE'],
		['sweep', 'usage: nightjar sweep ID [--go]'],
		['build', 'usage: nightjar build <FEATURE | --watch | --once>'],
		['doctor', 'usage: nightjar doctor [FEATURE]'],
		['preflight', 'usage: nightjar preflight FEATURE'],
		['retro', 'usage: nightjar retro [--create]'],
		['survey', 'usage: nightjar survey [PATH] [--create]'],
		['shortlist', 'usage: nightjar shortlist [--model M]'],
		['explore', 'usage: nightjar explore ISSUE'],
		['mcp', 'usage: nightjar mcp'],
		['app', 'usage: nightjar app [--org ORG] [--replace] [--port PORT]']
	])('%s --help prints its own usage on stdout and exits 0', async (command, line) => {
		const code = await runNightjar([command, '--help'], linux);
		expect(code).toBe(0);
		expect(out.join('\n')).toContain(line);
		expect(err).toEqual([]);
	});

	it('answers -h and `help COMMAND` the same way', async () => {
		expect(await runNightjar(['retro', '-h'], linux)).toBe(0);
		expect(await runNightjar(['help', 'retro'], linux)).toBe(0);
		expect(out).toHaveLength(2);
		expect(out[0]).toBe(out[1]);
		expect(out[0]).toContain('usage: nightjar retro');
	});

	it('prints the usage of the command a flag implies', async () => {
		expect(await runNightjar(['--watch', '--help'], linux)).toBe(0);
		expect(out[0]).toContain('usage: nightjar build');
	});

	it.each([
		[['retro', '--bogus'], 'usage: nightjar retro'],
		[['explore'], 'usage: nightjar explore ISSUE'],
		[['preflight'], 'usage: nightjar preflight FEATURE']
	])('%j names the command it was given after a bad argument', async (argv, line) => {
		expect(await runNightjar(argv, linux)).toBe(2);
		expect(err.join('\n')).toContain(line);
		expect(err.join('\n')).not.toContain('usage: nightjar <command>');
	});
});

describe('nightjar --version', () => {
	it.each([['--version'], ['-v']])('%s prints the package version and exits 0', async (flag) => {
		const pkg = z
			.object({ version: z.string() })
			.parse(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')));
		const code = await runNightjar([flag], { os: { platform: 'linux', kernel: '' } });
		expect(code).toBe(0);
		expect(out).toEqual([pkg.version]);
		expect(err).toEqual([]);
	});
});
