import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { neverFails, unrunGuards } from './guardrails.js';

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-guardrails-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const write = (file: string, text: string) => writeFileSync(join(root, file), text);
const SCRIPTS = { test: 'vitest run', lint: 'eslint .', typecheck: 'tsc --noEmit' };
const scripts = (over: Record<string, string> = {}) =>
	write('package.json', JSON.stringify({ scripts: { ...SCRIPTS, ...over } }));

describe('neverFails', () => {
	it('holds for `true` and `:` alone', () => {
		expect(['true', ':', 'npm test', 'true && npm test'].map(neverFails)).toEqual([
			true,
			true,
			false,
			false
		]);
	});
});

describe('unrunGuards', () => {
	it('names each command that nothing runs', () => {
		scripts();
		expect(unrunGuards(root, ['npm test'])).toEqual(['npm run lint', 'npm run typecheck']);
		expect(unrunGuards(root, ['npm test', 'npm run lint'])).toEqual(['npm run typecheck']);
	});

	it.each([
		'npm test && npm run lint && npm run typecheck',
		'npm run all',
		'npm run -s all',
		'npm run all -- --bail > out.log 2>&1',
		'CI=1 npm run all',
		'vitest run && npx --no-install eslint src && ./node_modules/.bin/tsc -b',
		'npm run ci'
	])('finds them all run by `%s`', (check) => {
		scripts({
			all: 'run-s test lint typecheck',
			ci: 'npm ci && npm test && npm run static',
			static: 'npm run lint && npm run typecheck'
		});
		expect(unrunGuards(root, [check])).toEqual([]);
	});

	it.each(['CI="true" vitest run', "A='x y' vitest run", 'vitest run --reporter="a>b"'])(
		'reads the quoted part of a word in `%s` as part of that word',
		(check) => {
			scripts();
			expect(unrunGuards(root, [check, 'eslint . && tsc'])).toEqual([]);
			expect(unrunGuards(root, [check])).toEqual(['npm run lint', 'npm run typecheck']);
		}
	);

	it.each([
		['biome ci .', 'biome check .', true],
		['biome ci .', 'biome lint .', true],
		['biome check .', 'biome ci .', true],
		['biome check .', 'biome lint .', true],
		['biome lint .', 'biome check .', false],
		['biome format .', 'biome lint .', false]
	])(
		'of a check of `%s` and a lint script of `%s`, takes the script as run: %s',
		(check, lint, runs) => {
			write('package.json', JSON.stringify({ scripts: { lint } }));
			expect(unrunGuards(root, [check])).toEqual(runs ? [] : ['npm run lint']);
		}
	);

	it.each(['yarn ci', 'pnpm ci'])('takes `%s` for the script, not an install', (check) => {
		scripts({ ci: 'vitest run && eslint . && tsc' });
		expect(unrunGuards(root, [check])).toEqual([]);
	});

	it('follows the pre and post scripts of a script', () => {
		scripts({ pretest: 'npm run lint', posttest: 'npm run typecheck' });
		expect(unrunGuards(root, ['npm test'])).toEqual([]);
	});

	it('follows the hooks of a script called by name after it ran as a hook', () => {
		scripts({ a: 'echo done', prea: 'echo done', preprea: 'tsc --noEmit' });
		expect(unrunGuards(root, ['npm run a', 'npm run prea'])).toEqual(['npm test', 'npm run lint']);
	});

	it('follows the names `run-s` matches', () => {
		scripts({ 'check:a': 'npm run lint', 'check:b': 'npm run typecheck' });
		expect(unrunGuards(root, ['npm-run-all test check:*'])).toEqual([]);
	});

	it.each([
		'sh ci.sh',
		'./check',
		'npm run shell',
		'npm test && node scripts/verify.js',
		'turbo run test',
		'pnpm -r test',
		'npm test --prefix web',
		'(cd web && npm test)',
		'make missing',
		'make'
	])('says nothing when `%s` cannot be read through', (check) => {
		scripts({ shell: 'bash scripts/check.sh' });
		expect(unrunGuards(root, [check])).toEqual([]);
	});

	it('says nothing when quickCheck cannot be read through', () => {
		scripts();
		expect(unrunGuards(root, ['npm test', 'sh quick.sh'])).toEqual([]);
	});

	it('warns of nothing where the repo names no lint or typecheck command', () => {
		write('package.json', '{"scripts":{"test":"vitest run"}}');
		expect(unrunGuards(root, ['npm test'])).toEqual([]);
	});

	it("takes npm init's placeholder for no test command", () => {
		write(
			'package.json',
			JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } })
		);
		expect(unrunGuards(root, ['true'])).toEqual([]);
	});

	it('follows the prerequisites and recipes of Makefile targets', () => {
		write(
			'Makefile',
			'.PHONY: check test lint typecheck\ncheck: test\n\t@$(MAKE) lint\n\ntest:\n\tpytest\nlint:\n\truff check .\ntypecheck:\n\tmypy src\n'
		);
		expect(unrunGuards(root, ['make check'])).toEqual(['make typecheck']);
		expect(unrunGuards(root, ['make check', 'mypy src'])).toEqual([]);
	});

	it('says nothing of a recipe that holds a variable', () => {
		write('Makefile', 'test:\n\t$(PYTEST)\nlint:\n\truff check .\n');
		expect(unrunGuards(root, ['make test'])).toEqual([]);
	});

	it('follows the recipes of a justfile', () => {
		write(
			'justfile',
			'check: test\n\njust-a-comment := "x"\ntest:\n  cargo test\nlint:\n  cargo clippy\n'
		);
		expect(unrunGuards(root, ['just check'])).toEqual(['just lint']);
	});

	it('counts two commands of a name that do the same work as one', () => {
		write('package.json', '{"scripts":{"lint":"eslint ."}}');
		write('Makefile', 'lint:\n\tnpm run lint\n');
		expect(unrunGuards(root, ['npm run lint'])).toEqual([]);
		expect(unrunGuards(root, ['make lint'])).toEqual([]);
		expect(unrunGuards(root, ['true'])).toEqual(['npm run lint']);
	});

	it('names each of two commands of a name that do different work', () => {
		write('package.json', '{"scripts":{"lint":"eslint ."}}');
		write('Makefile', 'lint:\n\truff check .\n');
		expect(unrunGuards(root, ['npm run lint'])).toEqual(['make lint']);
		expect(unrunGuards(root, ['make lint'])).toEqual(['npm run lint']);
		expect(unrunGuards(root, ['true'])).toEqual(['npm run lint', 'make lint']);
	});

	it('names a command it cannot read only when it knows no other of the name', () => {
		write('package.json', '{"scripts":{"lint":"eslint ."}}');
		write('Makefile', 'lint:\n\tsh lint.sh\ntypecheck:\n\tsh types.sh\n');
		expect(unrunGuards(root, ['npm run lint'])).toEqual(['make typecheck']);
		expect(unrunGuards(root, ['true'])).toEqual(['npm run lint', 'make typecheck']);
	});
});
