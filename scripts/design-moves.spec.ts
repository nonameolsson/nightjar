import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { designMoves } from './design-moves.js';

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

function repo(): string {
	const root = mkdtempSync(join(tmpdir(), 'nightjar-design-moves-'));
	roots.push(root);
	git(root, 'init', '-q', '-b', 'main');
	commit(root, { 'src/ui-style.ts': 'export const css = 1;\n', 'DESIGN.md': '# Design\n' });
	git(root, 'checkout', '-q', '-b', 'topic');
	return root;
}

describe('designMoves', () => {
	it('fails a stylesheet-only change, naming DESIGN.md', () => {
		const root = repo();
		commit(root, { 'src/ui-style.ts': 'export const css = 2;\n' });
		const verdict = designMoves(root, 'main');
		expect(verdict.ok).toBe(false);
		expect(verdict.message).toContain('DESIGN.md');
	});

	it('fails a change to a CSS file of the stylesheet alone, naming it', () => {
		const root = repo();
		commit(root, { 'src/styles/board.css': '.mat { gap: 0; }\n' });
		const verdict = designMoves(root, 'main');
		expect(verdict.ok).toBe(false);
		expect(verdict.message).toContain('src/styles/board.css');
	});

	it('passes a change to both', () => {
		const root = repo();
		commit(root, {
			'src/ui-style.ts': 'export const css = 2;\n',
			'DESIGN.md': '# Design\n\nMore.\n'
		});
		expect(designMoves(root, 'main').ok).toBe(true);
	});

	it('counts a DESIGN.md change from an earlier commit and one not yet committed', () => {
		const root = repo();
		commit(root, { 'DESIGN.md': '# Design\n\nMore.\n' });
		commit(root, { 'src/ui-style.ts': 'export const css = 2;\n' });
		expect(designMoves(root, 'main').ok).toBe(true);
		const other = repo();
		write(other, { 'src/ui-style.ts': 'export const css = 2;\n' });
		expect(designMoves(other, 'main').ok).toBe(false);
		write(other, { 'DESIGN.md': '# Design\n\nMore.\n' });
		expect(designMoves(other, 'main').ok).toBe(true);
	});

	it('passes when the stylesheet did not change', () => {
		const root = repo();
		commit(root, { 'src/other.ts': 'export const a = 1;\n' });
		expect(designMoves(root, 'main').ok).toBe(true);
	});

	it('passes with nothing to compare with', () => {
		expect(designMoves(repo(), 'no-such-branch').ok).toBe(true);
	});
});
