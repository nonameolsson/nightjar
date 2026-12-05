import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { detectChecks, detectQuick, detectSetup, detectTools } from './detect-check.js';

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
