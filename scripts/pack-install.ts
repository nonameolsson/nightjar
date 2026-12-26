// Packs the package, installs the tarball into an empty temp project and runs `nightjar --help` there, and imports `@nonameolsson/nightjar/run`.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { readChangelogSources } from '../src/changelog.js';

const run = (cwd: string, cmd: string, args: string[]) =>
	execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

const work = mkdtempSync(join(tmpdir(), 'nightjar-pack-'));
try {
	const packed = z
		.array(z.object({ filename: z.string() }))
		.parse(JSON.parse(run(process.cwd(), 'npm', ['pack', '--json', '--pack-destination', work])));
	const tarball = join(work, packed[0]?.filename ?? '');
	const project = join(work, 'project');
	run(work, 'mkdir', [project]);
	writeFileSync(join(project, 'package.json'), '{"name":"installed","private":true}\n');
	run(project, 'npm', ['install', '--no-audit', '--no-fund', tarball]);

	const help = run(project, join(project, 'node_modules', '.bin', 'nightjar'), ['--help']);
	if (!/nightjar/i.test(help)) throw new Error('nightjar --help printed nothing about nightjar');

	const pkg = join(project, 'node_modules', '@nonameolsson', 'nightjar');
	for (const file of [
		'.claude-plugin/marketplace.json',
		'plugin/nightjar/.claude-plugin/plugin.json',
		'plugin/nightjar/skills/feature/SKILL.md',
		'plugin/nightjar/skills/setup/SKILL.md',
		'plugin/nightjar-status/.claude-plugin/plugin.json',
		'plugin/nightjar-session/.claude-plugin/plugin.json',
		'plugin/nightjar-session/agents/check-reader.md',
		'README.md',
		'LICENSE',
		'CHANGELOG.md',
		// and each entry no release holds yet
		...readChangelogSources(process.cwd()).entries.map((e) => e.file)
	]) {
		if (!existsSync(join(pkg, file))) throw new Error(`the installed package lacks ${file}`);
	}

	// a client's import of the run reader resolves from the installed package, with its types (docs/adr/0015)
	writeFileSync(
		join(project, 'read.mjs'),
		"const run = await import('@nonameolsson/nightjar/run');\nif (typeof run.readRun !== 'function') process.exit(1);\n"
	);
	run(project, process.execPath, ['read.mjs']);
	if (!existsSync(join(pkg, 'dist', 'run.d.ts')))
		throw new Error('the installed package lacks the types of @nonameolsson/nightjar/run');
	// and so does its check of a Feature's Tickets (docs/adr/0016)
	writeFileSync(
		join(project, 'tickets.mjs'),
		"const t = await import('@nonameolsson/nightjar/tickets');\nif (typeof t.checkTickets !== 'function') process.exit(1);\n"
	);
	run(project, process.execPath, ['tickets.mjs']);
	if (!existsSync(join(pkg, 'dist', 'tickets.d.ts')))
		throw new Error('the installed package lacks the types of @nonameolsson/nightjar/tickets');
	console.log('pack and install: nightjar --help works from the tarball');
} finally {
	rmSync(work, { recursive: true, force: true });
}
