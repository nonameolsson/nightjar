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

const entries = (held: Readonly<Record<string, string>>) =>
	`export const NO_SPEC_CHANGE: Readonly<Record<string, string>> = ${JSON.stringify(held)};\n`;
const HELD = { 'src/held.ts': 'only a doc comment' };

// A repo whose main holds a module with its spec, one with an entry in NO_SPEC_CHANGE, one with only types, and a grandfathered one, with the branch `topic` checked out from it.
function repo(): string {
	const root = mkdtempSync(join(tmpdir(), 'nightjar-specs-changed-'));
	roots.push(root);
	git(root, 'init', '-q', '-b', 'main');
	commit(root, {
		'src/build.ts': CODE,
		'src/build.spec.ts': '// spec\n',
		'src/held.ts': CODE,
		'src/held.spec.ts': '// spec\n',
		'scripts/specs-beside.ts': entries(HELD),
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

	it('leaves a file outside src/ alone', () => {
		const root = repo();
		commit(root, { 'scripts/tool.ts': CODE });
		expect(specsChanged(root, 'main').ok).toBe(true);
	});

	it('passes with nothing to compare with', () => {
		const root = repo();
		expect(specsChanged(root, 'no-such-branch').ok).toBe(true);
	});

	it('fails a changed module although the base already holds an entry for it', () => {
		const root = repo();
		commit(root, { 'src/held.ts': 'export const run = () => 2;\n' });
		const verdict = specsChanged(root, 'main');
		expect(verdict.ok).toBe(false);
		expect(verdict.message).toContain('src/held.ts');
		expect(verdict.message).toContain('reword');
	});

	it('exempts a module whose entry the branch added', () => {
		const root = repo();
		commit(root, {
			'src/build.ts': 'export const run = () => 2;\n',
			'scripts/specs-beside.ts': entries({ ...HELD, 'src/build.ts': 'a moved constant' })
		});
		expect(specsChanged(root, 'main').ok).toBe(true);
	});

	it('exempts a module whose entry the branch reworded, before it is committed too', () => {
		const root = repo();
		write(root, {
			'src/held.ts': 'export const run = () => 2;\n',
			'scripts/specs-beside.ts': entries({ 'src/held.ts': 'a moved constant' })
		});
		expect(specsChanged(root, 'main').ok).toBe(true);
	});

	it('does not count an entry only laid out anew', () => {
		const root = repo();
		commit(root, {
			'src/held.ts': 'export const run = () => 2;\n',
			'scripts/specs-beside.ts': `export const NO_SPEC_CHANGE = {\n\t// still the same\n\t'src/held.ts':\n\t\t'only a doc comment'\n};\n`
		});
		expect(specsChanged(root, 'main').ok).toBe(false);
	});

	it('passes a change to comments and layout alone, with no entry', () => {
		const root = repo();
		commit(root, {
			'src/build.ts':
				'// why it is one\n/** Runs. */\nexport const run = () =>\n\t1; // one\n/* end */\n'
		});
		expect(specsChanged(root, 'main').ok).toBe(true);
	});

	// each reads like a comment or like layout to a scan that does not parse the code
	it.each([
		['text after a template’s substitution', '`${a}//${b}`', '`${a}//${a}`'],
		['spaces in a template', '`${a} - ${b}`', '`${a}-${b}`'],
		['the text after a regex that holds two slashes', '[/[//]/, 1]', '[/[//]/, 2]'],
		['a line break that ends a statement', '{ return a; }', '{ return\na; }'],
		['a string that holds a comment', "'/* a */'", "'/* b */'"]
	])('fails a change to %s', (_, before, after) => {
		const root = repo();
		const module = (body: string) => `export const run = (a: string, b: string) => ${body};\n`;
		git(root, 'checkout', '-q', 'main');
		commit(root, { 'src/build.ts': module(before) });
		git(root, 'checkout', '-q', '-B', 'topic');
		commit(root, { 'src/build.ts': module(after) });
		expect(specsChanged(root, 'main').ok).toBe(false);
	});

	it('leaves what main changed to main in a merge not yet committed', () => {
		const root = repo();
		commit(root, { 'scripts/tool.ts': CODE });
		git(root, 'checkout', '-q', 'main');
		commit(root, { 'src/build.ts': 'export const run = () => 2;\n' });
		git(root, 'checkout', '-q', 'topic');
		git(root, 'merge', '-q', '--no-ff', '--no-commit', 'main');
		expect(specsChanged(root, 'main').ok).toBe(true);
	});
});
