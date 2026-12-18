import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { specsChanged } from './specs-changed.js';

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const git = (root: string, ...args: string[]) =>
	execFileSync(
		'git',
		[
			'-c',
			'user.name=Spec',
			'-c',
			'user.email=spec@example.com',
			'-c',
			'commit.gpgsign=false',
			...args
		],
		{ cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
	);

function write(root: string, files: Readonly<Record<string, string>>) {
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), text);
	}
}

function commit(root: string, files: Readonly<Record<string, string>>) {
	write(root, files);
	git(root, 'add', '-A');
	git(root, 'commit', '-q', '-m', 'Change it');
}

const CODE = 'export const run = () => 1;\n';

// A repo whose main holds a module with its spec, one with only types, and a grandfathered one, with the branch `topic` checked out from it.
function repo(): string {
	const root = mkdtempSync(join(tmpdir(), 'nightjar-specs-changed-'));
	roots.push(root);
	git(root, 'init', '-q', '-b', 'main');
	commit(root, {
		'src/build.ts': CODE,
		'src/build.spec.ts': '// spec\n',
		'src/shapes.ts': 'export interface Shape {\n\treadonly a: string;\n}\n',
		'src/ask.ts': CODE
	});
	git(root, 'checkout', '-q', '-b', 'topic');
	return root;
}

describe('specsChanged', () => {
	it('fails a changed module whose spec did not change', () => {
		const root = repo();
		commit(root, { 'src/build.ts': 'export const run = () => 2;\n' });
		const verdict = specsChanged(root, 'main');
		expect(verdict.ok).toBe(false);
		expect(verdict.message).toContain('src/build.ts');
		expect(verdict.message).toContain('src/build.spec.ts');
		expect(verdict.message).toContain('NO_SPEC_CHANGE');
	});

	it('passes when the sibling spec changed too', () => {
		const root = repo();
		commit(root, {
			'src/build.ts': 'export const run = () => 2;\n',
			'src/build.spec.ts': '// spec, longer\n'
		});
		expect(specsChanged(root, 'main').ok).toBe(true);
	});

	it('counts a spec changed in an earlier commit of the branch', () => {
		const root = repo();
		commit(root, { 'src/build.spec.ts': '// spec, longer\n' });
		commit(root, { 'src/build.ts': 'export const run = () => 2;\n' });
		expect(specsChanged(root, 'main').ok).toBe(true);
	});

	it('counts a change not yet committed', () => {
		const root = repo();
		write(root, { 'src/build.ts': 'export const run = () => 2;\n' });
		expect(specsChanged(root, 'main').ok).toBe(false);
		write(root, { 'src/build.spec.ts': '// spec, longer\n' });
		expect(specsChanged(root, 'main').ok).toBe(true);
	});

	it('fails a new module with no spec, and says the spec does not exist yet', () => {
		const root = repo();
		commit(root, { 'src/fresh.ts': CODE });
		const verdict = specsChanged(root, 'main');
		expect(verdict.ok).toBe(false);
		expect(verdict.message).toContain('src/fresh.spec.ts (it does not exist yet)');
	});

	it('leaves a types-only module, a grandfathered one, a spec, a fake and a deleted module alone', () => {
		const root = repo();
		commit(root, {
			'src/shapes.ts': 'export interface Shape {\n\treadonly b: string;\n}\n',
			'src/ask.ts': 'export const ask = 2;\n',
			'src/fakes/fake-thing.ts': CODE,
			'src/other.spec.ts': '// spec\n'
		});
		git(root, 'rm', '-q', 'src/build.ts');
		expect(specsChanged(root, 'main').ok).toBe(true);
	});

	it('leaves a module in the allowlist alone, and only that one', () => {
		const root = repo();
		commit(root, {
			'src/build.ts': 'export const run = () => 2;\n',
			'src/fresh.ts': CODE
		});
		const allowed = { 'src/build.ts': 'a reworded string the spec does not read' };
		const verdict = specsChanged(root, 'main', allowed);
		expect(verdict.ok).toBe(false);
		expect(verdict.message).not.toContain('src/build.ts');
		expect(verdict.message).toContain('src/fresh.ts');
		expect(
			specsChanged(root, 'main', { ...allowed, 'src/fresh.ts': 'nothing to test yet' }).ok
		).toBe(true);
	});

	it('leaves a file outside src/ alone', () => {
		const root = repo();
		commit(root, { 'scripts/tool.ts': CODE });
		expect(specsChanged(root, 'main').ok).toBe(true);
	});

	it('passes with nothing to compare with', () => {
		const root = repo();
		expect(specsChanged(root, 'no-such-branch').ok).toBe(true);
	});
});
