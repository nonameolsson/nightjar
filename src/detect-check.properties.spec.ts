// The quick command `nightjar init` offers, for any scripts and targets a repo may name, and the installs it and `nightjar doctor` name, for any manifests.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	detectInstalls,
	detectQuick,
	detectSetup,
	joinInstalls,
	type Detected
} from './detect-check.js';
import { holds } from './fakes/property.js';
import { installedByCheck } from './install-commands.js';

let root: string;
beforeAll(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-detect-properties-'));
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

// the names that matter, and ones that only look like them
const SCRIPTS = [
	'format',
	'format:check',
	'format-check',
	'format:write',
	'formats',
	'typecheck',
	'lint',
	'lint:fix',
	'test'
];
const TARGETS = [
	'format',
	'format-check',
	'format_check',
	'format-checker',
	'formats',
	'typecheck',
	'lint',
	'test'
];
const FORMATTING = ['format', 'format:check', 'format-check'];

const target = fc.record({
	name: fc.constantFrom(...TARGETS),
	line: fc.constantFrom(
		(n: string) => `${n}:`,
		(n: string) => `${n}: build`,
		(n: string) => `${n} :\n\techo ${n}: done`
	)
});
// lines that hold a name and are no target
const noise = fc.record({
	name: fc.constantFrom(...TARGETS),
	line: fc.constantFrom(
		(n: string) => `${n} := x`,
		(n: string) => `${n} ::= x`,
		(n: string) => `${n} :::= x`,
		(n: string) => `${n}=x`,
		(n: string) => `${n} ?= x`,
		(n: string) => `${n} += x`,
		(n: string) => `# ${n}: x`,
		(n: string) => `other:\n\t${n}: x`
	)
});
const targetFile = fc.record({
	targets: fc.uniqueArray(target, { selector: (t) => t.name }),
	noise: fc.array(noise, { maxLength: 4 }),
	noiseFirst: fc.boolean(),
	eol: fc.constantFrom('\n', '\r\n')
});

const repos = fc.record({
	lockfile: fc.option(
		fc.constantFrom('pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb', 'package-lock.json')
	),
	scripts: fc.option(fc.uniqueArray(fc.constantFrom(...SCRIPTS))),
	makefile: fc.option(targetFile),
	justfile: fc.option(targetFile),
	justName: fc.constantFrom('justfile', 'Justfile')
});
type Repo = typeof repos extends fc.Arbitrary<infer T> ? T : never;
type File = 'package.json' | 'Makefile' | 'justfile';

const clear = () => {
	rmSync(root, { recursive: true, force: true });
	root = mkdtempSync(join(tmpdir(), 'nightjar-detect-properties-'));
};
const put = (file: string, text: string) => writeFileSync(join(root, file), text);

// the suggestion for the repo, with `without` names taken out of every file
function suggest(repo: Repo, without: readonly string[] = []): Detected | undefined {
	clear();
	const kept = (name: string) => !without.includes(name);
	if (repo.lockfile !== null) put(repo.lockfile, '');
	if (repo.scripts !== null) {
		const scripts = Object.fromEntries(repo.scripts.filter(kept).map((n) => [n, 'x']));
		put('package.json', JSON.stringify({ scripts }));
	}
	for (const [name, file] of [
		['Makefile', repo.makefile],
		[repo.justName, repo.justfile]
	] as const) {
		if (file === null) continue;
		const targets = file.targets.filter((t) => kept(t.name)).map((t) => t.line(t.name));
		const other = file.noise.filter((t) => kept(t.name)).map((t) => t.line(t.name));
		const lines = file.noiseFirst ? [...other, ...targets] : [...targets, ...other];
		put(name, `${lines.join('\n')}\n`.replaceAll('\n', file.eol));
	}
	return detectQuick(root);
}

const has = (repo: Repo, file: File, name: string): boolean =>
	file === 'package.json'
		? (repo.scripts?.includes(name) ?? false)
		: ((file === 'Makefile' ? repo.makefile : repo.justfile)?.targets.some(
				(t) => t.name === name
			) ?? false);
const checksFormat = (repo: Repo, file: File) =>
	has(repo, file, 'format') &&
	has(repo, file, file === 'package.json' ? 'format:check' : 'format-check');

// each part of the suggested command, as the file it comes from and the name in that file
const parts = (found: Detected | undefined): { file: File; name: string }[] =>
	(found?.command.split(' && ') ?? []).map((part) => {
		const script = /^(?:npm|pnpm|yarn|bun) run (\S+)$/.exec(part)?.[1];
		if (script !== undefined) return { file: 'package.json', name: script };
		const [, tool, name] = /^(make|just) (\S+)$/.exec(part) ?? [];
		if (name === undefined) throw new Error(`not a script or a target: ${part}`);
		return { file: tool === 'make' ? 'Makefile' : 'justfile', name };
	});

describe('detectQuick, for any scripts and targets', () => {
	it('puts a formatter first exactly when one file has both it and a format check', async () => {
		await holds(
			fc.property(repos, (repo) => {
				const got = parts(suggest(repo));
				const able = (['package.json', 'Makefile', 'justfile'] as const).filter((file) =>
					checksFormat(repo, file)
				);
				const formats = got.filter((p) => p.name === 'format');
				expect(formats).toHaveLength(able.length > 0 ? 1 : 0);
				for (const format of formats) {
					expect(got[0]).toEqual(format);
					expect(able).toContain(format.file);
				}
			}),
			2_000
		);
	});

	it('changes nothing but that first part, whatever typecheck and lint the repo names', async () => {
		await holds(
			fc.property(repos, (repo) => {
				const got = parts(suggest(repo)).filter((p) => p.name !== 'format');
				expect(got).toEqual(parts(suggest(repo, FORMATTING)));
			}),
			2_000
		);
	});

	it('names only what the repo has, each once, and the file each came from', async () => {
		await holds(
			fc.property(repos, (repo) => {
				const found = suggest(repo);
				const got = parts(found);
				for (const { file, name } of got) {
					expect(['format', 'typecheck', 'lint']).toContain(name);
					expect(has(repo, file, name)).toBe(true);
				}
				expect(new Set(got.map((p) => p.name)).size).toBe(got.length);
				// a file system that ignores case reads a Justfile as justfile
				expect(found?.source.replaceAll('Justfile', 'justfile').split(' and ')).toEqual(
					found && got.map((p) => `${p.file} "${p.name}"`)
				);
			}),
			2_000
		);
	});

	it('answers any package.json, with a command or with none', async () => {
		const name = fc.constantFrom(...SCRIPTS, '__proto__', '');
		const manifest = fc.oneof(
			fc.string({ unit: 'binary' }),
			fc.json(),
			fc
				.record({
					scripts: fc.oneof(
						fc.jsonValue(),
						fc.array(name),
						fc.dictionary(name, fc.jsonValue()),
						name
					)
				})
				.map((m) => JSON.stringify(m))
		);
		await holds(
			fc.property(manifest, (text) => {
				clear();
				put('package.json', text);
				const found = detectQuick(root);
				if (found !== undefined) expect(found.command).toMatch(/\S/);
			}),
			2_000
		);
	});
});

const nameInstall = () => detectInstalls(root).map((i) => i.command);

// a `dependencies` list as a pyproject.toml writes one, and whether it names a package
const dependencyList = fc.record({
	items: fc.array(
		fc.constantFrom('"requests"', "'flask>=2'", '"a[socks]"', `"x; python_version < '3'"`),
		{ maxLength: 3 }
	),
	comments: fc.array(fc.constantFrom('# "requests"', '# ]', '# [tool.x]', '#'), { maxLength: 2 }),
	open: fc.constantFrom('', ' ', '\n\t', ' # http\n  '),
	between: fc.constantFrom(', ', ',\n\t'),
	assign: fc.constantFrom(' = ', '=', '  =  ')
});
const written = (l: typeof dependencyList extends fc.Arbitrary<infer T> ? T : never) => {
	const comments = l.comments.map((c) => `\n  ${c}\n`).join('');
	return `dependencies${l.assign}[${comments}${l.open}${l.items.join(l.between)}]`;
};

// tables that are not `[project]`, some with a list by the same name
const OTHER_TABLES = [
	'[build-system]\nrequires = ["hatchling"]',
	'[tool.x]\ndependencies = ["requests"]',
	'  [tool.indented]\n  dependencies = ["requests"]',
	'[[tool.y]]\ndependencies = ["requests"]',
	'[project.optional-dependencies]\ntest = ["pytest"]',
	'[project-x]\ndependencies = ["requests"]',
	'# dependencies = ["requests"]'
];
// what else `[project]` holds
const PROJECT_KEYS = [
	'name = "x"',
	'optional-dependencies = {}',
	'classifiers = [\n  "A :: B",\n]',
	'authors = [\n  { name = "[x]" },\n]',
	'# dependencies = ["requests"]',
	''
];

const pyproject = fc.record({
	header: fc.option(fc.constantFrom('[project]', '[project] # meta', '  [project]')),
	keys: fc.array(fc.constantFrom(...PROJECT_KEYS), { maxLength: 4 }),
	list: fc.option(dependencyList),
	listAt: fc.nat(4),
	before: fc.array(fc.constantFrom(...OTHER_TABLES), { maxLength: 3 }),
	after: fc.array(fc.constantFrom(...OTHER_TABLES), { maxLength: 3 }),
	eol: fc.constantFrom('\n', '\r\n')
});

describe('detectInstalls, for any manifest', () => {
	it('takes a pyproject.toml to name dependencies exactly when [project] lists one', async () => {
		await holds(
			fc.property(pyproject, ({ header, keys, list, listAt, before, after, eol }) => {
				const body = [...keys];
				if (list !== null) body.splice(listAt, 0, written(list));
				const project = header === null ? [] : [header, ...body];
				clear();
				put(
					'pyproject.toml',
					[...before, ...project, ...after, ''].join('\n').replaceAll('\n', eol)
				);
				const names = header !== null && list !== null && list.items.length > 0;
				expect(nameInstall()).toEqual(names ? ['pip install -e .'] : []);
			}),
			2_000
		);
	});

	it('takes a package.json to name dependencies exactly when it lists one, byte order mark or not', async () => {
		const listed = fc.option(
			fc.dictionary(fc.string({ minLength: 1 }), fc.string(), { maxKeys: 3 }),
			{ nil: undefined }
		);
		await holds(
			fc.property(
				fc.record({ dependencies: listed, devDependencies: listed }),
				fc.constantFrom('', '\uFEFF'),
				fc.constantFrom(undefined, 2, '\t'),
				(manifest, mark, indent) => {
					clear();
					put('package.json', mark + JSON.stringify(manifest, null, indent));
					const names = Object.values(manifest).some(
						(list) => list !== undefined && Object.keys(list).length > 0
					);
					expect(nameInstall()).toEqual(names ? ['npm install'] : []);
				}
			),
			2_000
		);
	});

	it('answers any package.json and pyproject.toml', async () => {
		const text = fc.oneof(
			fc.string({ unit: 'binary', maxLength: 200 }),
			fc.json(),
			fc
				.record({ dependencies: fc.jsonValue(), devDependencies: fc.jsonValue() })
				.map((m) => JSON.stringify(m)),
			fc
				.array(fc.constantFrom('[project]', 'dependencies', '=', '[', ']', '#', ' ', '\n', '"'))
				.map((words) => words.join(''))
		);
		await holds(
			fc.property(text, text, (manifest, toml) => {
				clear();
				put('package.json', manifest);
				put('pyproject.toml', toml);
				expect(detectInstalls(root).length).toBeLessThanOrEqual(2);
			}),
			2_000
		);
	});
});

// any mix of the files an install is read from
const manifests = fc.subarray(
	[
		['pnpm-lock.yaml', ''],
		['yarn.lock', ''],
		['bun.lock', ''],
		['bun.lockb', ''],
		['package-lock.json', '{}'],
		['package.json', '{"dependencies":{"a":"1"}}'],
		['uv.lock', ''],
		['poetry.lock', ''],
		['requirements.txt', ''],
		['pyproject.toml', '[project]\ndependencies = ["a"]\n']
	] as const,
	{ minLength: 1 }
);

describe('the installs named, once part of the check', () => {
	it('leave doctor nothing to ask for, and after init only the editable install', async () => {
		await holds(
			fc.property(manifests, (files) => {
				clear();
				for (const [file, text] of files) put(file, text);
				const found = detectInstalls(root);
				const left = (command: string) => {
					const done = installedByCheck(`${command} && make check`);
					return found.filter((i) => !done.has(i.stack)).map((i) => i.command);
				};
				expect(left(joinInstalls(found)?.command ?? '')).toEqual([]);
				for (const command of left(detectSetup(root)?.command ?? ''))
					expect(command).toBe('pip install -e .');
			}),
			2_000
		);
	});
});
