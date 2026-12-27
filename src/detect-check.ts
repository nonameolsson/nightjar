// Guesses of the check command, read from the files a repo already has; each says where it came from.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Detected {
	readonly command: string;
	readonly source: string;
}

function read(root: string, ...path: string[]): string | null {
	try {
		return readFileSync(join(root, ...path), 'utf8');
	} catch {
		return null;
	}
}

function packageManager(root: string): 'npm' | 'pnpm' | 'yarn' | 'bun' {
	const has = (f: string) => existsSync(join(root, f));
	if (has('pnpm-lock.yaml')) return 'pnpm';
	if (has('yarn.lock')) return 'yarn';
	if (has('bun.lock') || has('bun.lockb')) return 'bun';
	return 'npm';
}

// The package.json's scripts by name; none where the file has none or cannot be read.
export function scriptsOf(root: string): ReadonlyMap<string, string> {
	let scripts: unknown;
	try {
		const manifest: unknown = JSON.parse(read(root, 'package.json') ?? 'null');
		scripts =
			typeof manifest === 'object' && manifest !== null && 'scripts' in manifest
				? manifest.scripts
				: undefined;
	} catch {
		return new Map();
	}
	if (typeof scripts !== 'object' || scripts === null) return new Map();
	return new Map(
		Object.entries(scripts).flatMap(([name, body]) =>
			typeof body === 'string' ? [[name, body] as const] : []
		)
	);
}

// `bun test` starts Bun's own test runner, so under bun the script is named with `run`.
function fromPackageJson(root: string, names: readonly string[]): Detected[] {
	const scripts = scriptsOf(root);
	const pm = packageManager(root);
	return names
		.filter((n) => scripts.has(n))
		.map((n) => ({
			command: n === 'test' && pm !== 'bun' ? `${pm} test` : `${pm} run ${n}`,
			source: `package.json "${n}"`
		}));
}

// A make or just target, not a variable of the same name such as `check := …`, or make's `check ::= …` and `check :::= …`.
const target = (n: string) => new RegExp(`^${n}\\s*:(?!:{0,2}=)`, 'm');

function fromTargets(
	root: string,
	file: string,
	pattern: (name: string) => RegExp,
	command: (name: string) => string
): Detected[] {
	const text = read(root, file);
	if (text === null) return [];
	return ['check', 'test']
		.filter((name) => pattern(name).test(text))
		.map((name) => ({ command: command(name), source: `${file} "${name}"` }));
}

function fromWorkflows(root: string): Detected[] {
	let names: string[];
	try {
		names = readdirSync(join(root, '.github', 'workflows')).filter((n) => /\.ya?ml$/.test(n));
	} catch {
		return [];
	}
	const found: Detected[] = [];
	for (const name of names.sort()) {
		const text = read(root, '.github', 'workflows', name) ?? '';
		for (const line of text.split('\n')) {
			const run = /^\s*(?:-\s+)?run:\s*(.+?)\s*$/.exec(line)?.[1];
			if (
				run !== undefined &&
				/^(npm|pnpm|yarn|bun|make|just|cargo|go|pytest|deno)\b.*\b(test|check)\b/.test(run)
			)
				found.push({ command: run, source: `.github/workflows/${name}` });
		}
	}
	return found;
}

function fromScripts(root: string): Detected[] {
	try {
		return readdirSync(root)
			.filter((n) => n.endsWith('.test.sh'))
			.sort()
			.map((n) => ({ command: `sh ${n}`, source: n }));
	} catch {
		return [];
	}
}

function fromDeno(root: string): Detected[] {
	const file = existsSync(join(root, 'deno.json')) ? 'deno.json' : 'deno.jsonc';
	const text = read(root, file);
	if (text === null) return [];
	return [
		/"test"\s*:/.test(text)
			? { command: 'deno task test', source: `${file} "test"` }
			: { command: 'deno test', source: file }
	];
}

// The test, lint and build commands the repo's package.json, Makefile and justfile name.
export function detectTools(root: string): Detected[] {
	const names = ['test', 'lint', 'build'];
	const found = fromPackageJson(root, names);
	for (const [file, tool] of [
		['Makefile', 'make'],
		['justfile', 'just'],
		['Justfile', 'just']
	] as const) {
		const body = read(root, file);
		if (body === null) continue;
		for (const n of names)
			if (target(n).test(body)) found.push({ command: `${tool} ${n}`, source: `${file} "${n}"` });
	}
	return found;
}

// The `names` the package.json has a script for, else those the first Makefile or justfile with any has a target for.
function fromScriptsOrTargets(root: string, names: readonly string[]): Detected[] {
	let found = fromPackageJson(root, names);
	for (const [file, tool] of [
		['Makefile', 'make'],
		['justfile', 'just'],
		['Justfile', 'just']
	] as const) {
		if (found.length > 0) break;
		const body = read(root, file);
		if (body === null) continue;
		found = names
			.filter((n) => target(n).test(body))
			.map((n) => ({ command: `${tool} ${n}`, source: `${file} "${n}"` }));
	}
	return found;
}

// The formatter of the first file that also checks the format: package.json's `format` beside `format:check`, else a Makefile's or justfile's `format` beside `format-check`. With no format check, nothing shows the files are formatted already, and formatting them all would fill a Feature's diff with unrelated changes.
function formatter(root: string): Detected | undefined {
	const scripts = fromPackageJson(root, ['format', 'format:check']);
	if (scripts.length === 2) return scripts[0];
	for (const [file, tool] of [
		['Makefile', 'make'],
		['justfile', 'just'],
		['Justfile', 'just']
	] as const) {
		const body = read(root, file);
		if (body !== null && target('format').test(body) && target('format-check').test(body))
			return { command: `${tool} format`, source: `${file} "format"` };
	}
	return undefined;
}

// The quick command the repo's files suggest: its formatter, where it has a format check too, then its typecheck and lint, joined with `&&` so each runs; none when the repo has none of them.
export function detectQuick(root: string): Detected | undefined {
	const format = formatter(root);
	const checks = fromScriptsOrTargets(root, ['typecheck', 'lint']);
	const found = format === undefined ? checks : [format, ...checks];
	if (found.length === 0) return undefined;
	return {
		command: found.map((d) => d.command).join(' && '),
		source: found.map((d) => d.source).join(' and ')
	};
}

// What `npm init` writes for a repo with no tests: it checks nothing.
const NO_TEST = 'echo "Error: no test specified" && exit 1';

// The repo's test, lint and typecheck commands: for each it names, the form of every file that has one, package.json's first.
export function detectGuards(root: string): Detected[][] {
	const placeholder = scriptsOf(root).get('test') === NO_TEST;
	return ['test', 'lint', 'typecheck']
		.map((name) => [
			...(name === 'test' && placeholder ? [] : fromPackageJson(root, [name])),
			...(
				[
					['Makefile', 'make'],
					['justfile', 'just'],
					['Justfile', 'just']
				] as const
			).flatMap(([file, tool]) => {
				const body = read(root, file);
				return body !== null && target(name).test(body)
					? [{ command: `${tool} ${name}`, source: `${file} "${name}"` }]
					: [];
			})
		])
		.filter((forms) => forms.length > 0);
}

// Every distinct command the repo's files suggest, the likeliest first.
export function detectChecks(root: string): Detected[] {
	const exists = (f: string) => existsSync(join(root, f));
	const all: Detected[] = [
		...fromTargets(root, 'Makefile', target, (n) => `make ${n}`),
		...fromPackageJson(root, ['check', 'test']),
		...(exists('pyproject.toml') ? [{ command: 'pytest', source: 'pyproject.toml' }] : []),
		...(exists('Cargo.toml') ? [{ command: 'cargo test', source: 'Cargo.toml' }] : []),
		...(exists('go.mod') ? [{ command: 'go test ./...', source: 'go.mod' }] : []),
		...['justfile', 'Justfile'].flatMap((f) =>
			exists(f) ? fromTargets(root, f, target, (n) => `just ${n}`) : []
		),
		...['mise.toml', '.mise.toml'].flatMap((f) =>
			exists(f)
				? fromTargets(
						root,
						f,
						(n) => new RegExp(`^\\[tasks\\.${n}\\]`, 'm'),
						(n) => `mise run ${n}`
					)
				: []
		),
		...(exists('deno.json') || exists('deno.jsonc') ? fromDeno(root) : []),
		...fromWorkflows(root),
		...fromScripts(root)
	];
	const seen = new Set<string>();
	return all.filter((d) => !seen.has(d.command) && seen.add(d.command));
}

const INSTALLS: readonly (readonly [lockfile: string, command: string])[] = [
	['pnpm-lock.yaml', 'pnpm install --frozen-lockfile'],
	['yarn.lock', 'yarn install --frozen-lockfile'],
	['bun.lock', 'bun install --frozen-lockfile'],
	['bun.lockb', 'bun install --frozen-lockfile'],
	['package-lock.json', 'npm ci']
];

// The install a fresh worktree needs before its first check, named by the lockfile the repo holds.
export function detectSetup(root: string): Detected | undefined {
	const found = INSTALLS.find(([lockfile]) => existsSync(join(root, lockfile)));
	return found === undefined ? undefined : { command: found[1], source: found[0] };
}
