import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	detectChecks,
	detectGuards,
	detectQuick,
	detectSetup,
	detectTools
} from './detect-check.js';

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-detect-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const write = (file: string, text: string) => writeFileSync(join(root, file), text);
const commands = (found: readonly { command: string }[]) => found.map((d) => d.command);

describe('detectChecks', () => {
	it('runs the package.json test script under bun, not bun test', () => {
		write('package.json', '{"scripts":{"test":"vitest run","check":"tsc"}}');
		write('bun.lock', '');
		expect(commands(detectChecks(root))).toEqual(['bun run check', 'bun run test']);
	});

	it('takes a Makefile target, not a variable of the same name', () => {
		write('Makefile', 'check := tsc\ntest ?= vitest\n');
		expect(detectChecks(root)).toEqual([]);
	});
});

describe('detectTools', () => {
	it('runs the package.json test script under bun, not bun test', () => {
		write('package.json', '{"scripts":{"test":"vitest run","lint":"eslint ."}}');
		write('bun.lockb', '');
		expect(commands(detectTools(root))).toEqual(['bun run test', 'bun run lint']);
	});

	it('takes a Makefile target, not a variable of the same name', () => {
		write('Makefile', 'lint := eslint\nbuild:\n\ttsc\n');
		expect(commands(detectTools(root))).toEqual(['make build']);
	});
});

describe('detectQuick', () => {
	it('joins the typecheck and lint scripts, under the package manager the lockfile names', () => {
		write('package.json', '{"scripts":{"lint":"eslint .","typecheck":"tsc","test":"vitest"}}');
		write('pnpm-lock.yaml', '');
		expect(detectQuick(root)).toEqual({
			command: 'pnpm run typecheck && pnpm run lint',
			source: 'package.json "typecheck" and package.json "lint"'
		});
	});

	it('takes Makefile targets where package.json has neither, and not a variable of the same name', () => {
		write('Makefile', 'typecheck := tsc\nlint:\n\teslint .\n');
		expect(detectQuick(root)?.command).toBe('make lint');
	});

	it('finds none in a repo with no typecheck or lint', () => {
		write('package.json', '{"scripts":{"test":"vitest"}}');
		expect(detectQuick(root)).toBeUndefined();
	});

	const FORMATTED = '"format":"prettier --write .","format:check":"prettier --check ."';

	it.each([
		['package-lock.json', 'npm'],
		['pnpm-lock.yaml', 'pnpm'],
		['yarn.lock', 'yarn'],
		['bun.lock', 'bun']
	])(
		'puts the format script first where a script checks the format, under the manager of %s',
		(lockfile, pm) => {
			write('package.json', `{"scripts":{"lint":"eslint .","typecheck":"tsc",${FORMATTED}}}`);
			write(lockfile, '');
			expect(detectQuick(root)).toEqual({
				command: `${pm} run format && ${pm} run typecheck && ${pm} run lint`,
				source: 'package.json "format" and package.json "typecheck" and package.json "lint"'
			});
		}
	);

	it.each([
		['Makefile', 'make'],
		['justfile', 'just'],
		['Justfile', 'just']
	])('puts the format target of a %s first where it has a format-check target', (file, tool) => {
		write(file, 'lint:\n\teslint .\nformat-check:\n\tx\ntypecheck:\n\ttsc\nformat:\n\tx\n');
		expect(detectQuick(root)?.command).toBe(`${tool} format && ${tool} typecheck && ${tool} lint`);
	});

	it('offers the formatter alone where there is a format check and no typecheck or lint', () => {
		write('package.json', `{"scripts":{${FORMATTED},"test":"vitest"}}`);
		expect(detectQuick(root)?.command).toBe('npm run format');
	});

	it('keeps the lint target of a Makefile behind the format script of package.json', () => {
		write('package.json', `{"scripts":{${FORMATTED}}}`);
		write('Makefile', 'lint:\n\teslint .\n');
		expect(detectQuick(root)?.command).toBe('npm run format && make lint');
	});

	it.each([
		['package.json', '{"scripts":{"format":"x","lint":"x"}}', 'npm run lint'],
		['Makefile', 'format:\n\tx\nlint:\n\tx\n', 'make lint'],
		['justfile', 'format:\n  x\nlint:\n  x\n', 'just lint']
	])('leaves the formatter of a %s with no format check out', (file, text, command) => {
		write(file, text);
		expect(detectQuick(root)?.command).toBe(command);
	});

	it.each(['::=', ':::='])('takes no Makefile variable set with %s for a target', (sets) => {
		write('Makefile', `format ${sets} x\nformat-check:\n\tx\ntypecheck ${sets} x\nlint:\n\tx\n`);
		expect(detectQuick(root)?.command).toBe('make lint');
	});

	it('takes a double-colon rule of a Makefile for a target', () => {
		write('Makefile', 'format::\n\tx\nformat-check:: build\n\tx\n');
		expect(detectQuick(root)?.command).toBe('make format');
	});

	it('takes no format target or format check from two different files', () => {
		write('package.json', '{"scripts":{"format":"x"}}');
		write('Makefile', 'format-check:\n\tx\n');
		expect(detectQuick(root)).toBeUndefined();
	});
});

describe('detectGuards', () => {
	it('groups the test, lint and typecheck commands by name, from every file that has one', () => {
		write('package.json', '{"scripts":{"test":"vitest","lint":"eslint .","build":"tsc"}}');
		write('Makefile', 'lint:\n\tx\ntypecheck:\n\ttsc\n');
		expect(detectGuards(root).map(commands)).toEqual([
			['npm test'],
			['npm run lint', 'make lint'],
			['make typecheck']
		]);
	});
});

describe('detectSetup', () => {
	it.each([
		['package-lock.json', 'npm ci'],
		['pnpm-lock.yaml', 'pnpm install --frozen-lockfile'],
		['yarn.lock', 'yarn install --frozen-lockfile'],
		['bun.lock', 'bun install --frozen-lockfile'],
		['bun.lockb', 'bun install --frozen-lockfile']
	])('names the install for %s', (lockfile, command) => {
		write(lockfile, '');
		expect(detectSetup(root)?.command).toBe(command);
	});

	it('names none for a repo with no lockfile', () => {
		write('package.json', '{}');
		expect(detectSetup(root)).toBeUndefined();
	});
});
