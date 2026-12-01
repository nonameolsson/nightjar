import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fileLogbook } from './logbook.js';
import { copyCommand, copyCommandForFeature, shellQuote } from './session-copy.js';
import { folderFor, worktreesFor } from './worktree.js';

describe('shellQuote', () => {
	it('leaves a plain path as it is', () => {
		expect(shellQuote('/home/ann/.nightjar/worktrees/app-1234/1-one')).toBe(
			'/home/ann/.nightjar/worktrees/app-1234/1-one'
		);
	});

	it('quotes a space and a quote', () => {
		expect(shellQuote("/home/a b/it's")).toBe(`'/home/a b/it'\\''s'`);
	});
});

describe('copyCommand', () => {
	it('starts in the worktree and forks the Session in plan mode', () => {
		expect(copyCommand('/w/1-one', 's-1')).toBe(
			'cd /w/1-one && claude --resume s-1 --fork-session --permission-mode plan'
		);
	});
});

describe('copyCommandForFeature', () => {
	const setup = () => {
		const home = mkdtempSync(join(tmpdir(), 'copy-'));
		const root = join(home, 'work', 'app');
		mkdirSync(root, { recursive: true });
		fileLogbook(root).write({
			at: new Date().toISOString(),
			feature: '1',
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/1-one',
			workflow: null
		});
		return { home, root, folder: folderFor(worktreesFor(home, root), 'factory/1-one') };
	};
	const keep = (home: string, id: string) => {
		mkdirSync(join(home, '.claude', 'projects', 'p'), { recursive: true });
		writeFileSync(join(home, '.claude', 'projects', 'p', `${id}.jsonl`), '');
	};

	it('names the Feature worktree when the Session and the worktree exist', () => {
		const { home, root, folder } = setup();
		mkdirSync(folder, { recursive: true });
		keep(home, 's-1');
		expect(copyCommandForFeature(root, '1', 's-1', {}, home)).toBe(copyCommand(folder, 's-1'));
	});

	it('offers nothing without the worktree or without Claude Code having the Session', () => {
		const { home, root, folder } = setup();
		keep(home, 's-1');
		expect(copyCommandForFeature(root, '1', 's-1', {}, home)).toBeNull();
		mkdirSync(folder, { recursive: true });
		expect(copyCommandForFeature(root, '1', 's-2', {}, home)).toBeNull();
	});
});
