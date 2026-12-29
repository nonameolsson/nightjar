// A Session's sandbox lets no process listen, on a port or a pipe. The `tsx` command listens on a pipe before it runs its script, so a script a Session may run starts with `node --import tsx`, which runs the same file and opens none.
import { execFileSync, spawnSync } from 'node:child_process';
import {
	cpSync,
	existsSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

const scripts = z
	.object({ scripts: z.record(z.string(), z.string()) })
	.parse(JSON.parse(readFileSync('package.json', 'utf8'))).scripts;

const Allowed = z.object({ allowedCommands: z.array(z.string()).default([]) });
const factory = Allowed.extend({ workflows: z.record(z.string(), Allowed).default({}) }).parse(
	JSON.parse(readFileSync('factory.json', 'utf8'))
);

// the scripts a command line runs through npm
const named = (command: string): string[] =>
	[...command.matchAll(/\bnpm (?:run ([\w:.-]+)|(test)\b)/g)].map((m) => m[1] ?? m[2] ?? '');

// every script `roots` run, themselves included, with the `pre` and `post` scripts npm runs around each
function reached(roots: readonly string[]): string[] {
	const found = new Set<string>();
	const visit = (name: string): void => {
		const command = scripts[name];
		if (command === undefined || found.has(name)) return;
		found.add(name);
		for (const next of [`pre${name}`, `post${name}`, ...named(command)]) visit(next);
	};
	for (const root of roots) visit(root);
	return [...found];
}

const startsTsx = (command: string): boolean =>
	command
		.split(/&&|\|\||[;|]/)
		.some((part) => /^(?:\w+=\S*\s+)*(?:npx\s+)?(?:\S*\/)?tsx(?:\s|$)/.test(part.trim()));

describe('the scripts a Session may run', () => {
	const allowed = [factory, ...Object.values(factory.workflows)].flatMap((f) => f.allowedCommands);
	const session = reached(['quick', 'quick:fix', ...allowed.flatMap(named)]);

	it('are found through the scripts that run them', () => {
		expect(session).toEqual(
			expect.arrayContaining(['specs:check', 'design:check', 'pages', 'format', 'test'])
		);
	});

	it('start none with the tsx command, which listens on a pipe', () => {
		expect(session.filter((name) => startsTsx(scripts[name] ?? ''))).toEqual([]);
	});
});

describe('in a process that may not listen', () => {
	// a copy of the checkout, as `pages` writes docs/pages.json; it has no git, so the two branch checks find no base
	let dir = '';
	let guard = '';
	let log = '';

	beforeAll(() => {
		dir = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-no-listen-')));
		const files = execFileSync('git', ['ls-files', '-z', '-c', '-o', '--exclude-standard'], {
			encoding: 'utf8'
		});
		for (const file of files.split('\0').filter(Boolean))
			if (existsSync(file)) cpSync(file, join(dir, file), { recursive: true });
		symlinkSync(realpathSync('node_modules'), join(dir, 'node_modules'));
		log = join(dir, 'listened.log');
		// notes each try to listen and refuses it, as the sandbox does
		guard = join(dir, 'no-listen.cjs');
		writeFileSync(
			guard,
			`require('node:net').Server.prototype.listen = function (where) {
	require('node:fs').appendFileSync(${JSON.stringify(log)}, 'listen ' + JSON.stringify(where) + '\\n');
	throw Object.assign(new Error('listen EPERM: operation not permitted'), { code: 'EPERM' });
};
`
		);
	});

	afterAll(() => {
		rmSync(dir, { recursive: true, force: true });
	});

	function run(command: string) {
		rmSync(log, { force: true });
		const result = spawnSync(command, {
			cwd: dir,
			shell: true,
			encoding: 'utf8',
			timeout: 100_000,
			env: {
				...process.env,
				PATH: [join(dir, 'node_modules', '.bin'), dirname(process.execPath), process.env['PATH']]
					.filter(Boolean)
					.join(delimiter),
				NODE_OPTIONS: `--require ${JSON.stringify(guard)}`
			}
		});
		return {
			status: result.status,
			output: `${result.stdout}${result.stderr}`,
			listened: existsSync(log) ? readFileSync(log, 'utf8') : ''
		};
	}

	it('the guard sees a process that tries', () => {
		const tried = run(`node -e "require('node:net').createServer().listen(0)"`);
		expect(tried.listened).toBe('listen 0\n');
		expect(tried.status).not.toBe(0);
	});

	it.each([
		['specs:check', 'specs check: '],
		['design:check', 'design check: '],
		['pages', 'pages: docs/pages.json holds every page and anchor the site builds']
	])('%s does its work and tries none', (name, says) => {
		const ran = run(scripts[name] ?? '');
		expect(ran.listened).toBe('');
		expect(ran.output).toContain(says);
		expect(ran.status).toBe(0);
	});
});
