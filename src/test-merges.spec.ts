import { execFileSync } from 'node:child_process';
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defined } from './fakes/defined.js';
import { testMerges, type PullBranch, type TestMerges } from './test-merges.js';

// Real git over a bare remote: `root` is the repo asked about, and `author` pushes the branches, so `root` has to fetch them.
let folder: string;
let root: string;
let author: string;
let env: Record<string, string | undefined>;

const sh = (cwd: string, ...args: string[]) =>
	execFileSync('git', args, {
		cwd,
		env: {
			...env,
			GIT_AUTHOR_NAME: 'Test',
			GIT_AUTHOR_EMAIL: 'test@example.com',
			GIT_COMMITTER_NAME: 'Test',
			GIT_COMMITTER_EMAIL: 'test@example.com'
		},
		encoding: 'utf8',
		stdio: 'pipe'
	}).trim();

const LINES = Array.from({ length: 20 }, (_, i) => `line ${String(i + 1)}`);

// the text of a file of twenty lines, with the lines given by number changed
const text = (changed: Readonly<Record<number, string>> = {}) =>
	`${LINES.map((line, i) => changed[i + 1] ?? line).join('\n')}\n`;

function commit(files: Readonly<Record<string, string>>) {
	for (const [file, body] of Object.entries(files)) writeFileSync(join(author, file), body);
	sh(author, 'add', '-A');
	sh(author, 'commit', '-q', '-m', 'change');
}

// a branch cut from the base as it is now, pushed with the files given
function branch(name: string, files: Readonly<Record<string, string>>) {
	sh(author, 'checkout', '-q', '-B', name, 'main');
	commit(files);
	sh(author, 'push', '-q', '-f', 'origin', name);
	sh(author, 'checkout', '-q', 'main');
}

function moveBase(files: Readonly<Record<string, string>>) {
	commit(files);
	sh(author, 'push', '-q', 'origin', 'main');
}

const pull = (number: number, name: string): PullBranch => ({ number, branch: name });

const ask = async (pulls: readonly PullBranch[], before?: TestMerges) => {
	const answer = await testMerges(root, 'main', pulls, env, before);
	if (answer.kind === 'fault') throw new Error(answer.reason);
	return answer;
};

// An env whose `git` runs `script` first, and the real git when that does not exit.
function standIn(script: string): Record<string, string | undefined> {
	const real = execFileSync('sh', ['-c', 'command -v git'], { env, encoding: 'utf8' }).trim();
	const bin = mkdtempSync(join(folder, 'bin-'));
	writeFileSync(join(bin, 'git'), `#!/bin/sh\n${script}\nexec '${real}' "$@"\n`);
	chmodSync(join(bin, 'git'), 0o755);
	return { ...env, PATH: `${bin}${delimiter}${env['PATH'] ?? ''}` };
}

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), 'nightjar-test-merges-'));
	const config = join(folder, 'gitconfig');
	// no identity for git to find, and no detached gc that could still be writing when the folder is removed
	writeFileSync(
		config,
		'[user]\n\tuseConfigOnly = true\n[gc]\n\tauto = 0\n[maintenance]\n\tauto = false\n'
	);
	env = {
		...process.env,
		GIT_CONFIG_GLOBAL: config,
		GIT_CONFIG_NOSYSTEM: '1',
		GIT_AUTHOR_NAME: undefined,
		GIT_AUTHOR_EMAIL: undefined,
		GIT_COMMITTER_NAME: undefined,
		GIT_COMMITTER_EMAIL: undefined
	};
	const origin = join(folder, 'origin.git');
	root = join(folder, 'app');
	author = join(folder, 'author');
	sh(folder, 'init', '-q', '--bare', '-b', 'main', origin);
	sh(folder, 'clone', '-q', origin, author);
	moveBase({ 'f.txt': text(), 'g.txt': text() });
	sh(folder, 'clone', '-q', origin, root);
});

afterEach(() => rmSync(folder, { recursive: true, force: true }), 60_000);

describe('testMerges', () => {
	it('pairs two clean branches that change the same line, with that file', async () => {
		branch('one', { 'f.txt': text({ 5: 'one' }) });
		branch('two', { 'f.txt': text({ 5: 'two' }) });

		const got = await ask([pull(2, 'two'), pull(1, 'one')]);

		expect(got.pulls).toEqual([
			{ number: 1, branch: 'one', conflicts: [] },
			{ number: 2, branch: 'two', conflicts: [] }
		]);
		expect(got.clashes).toEqual([{ pulls: [1, 2], files: ['f.txt'] }]);
		expect(got.tips).toEqual({
			base: sh(author, 'rev-parse', 'main'),
			branches: { one: sh(author, 'rev-parse', 'one'), two: sh(author, 'rev-parse', 'two') }
		});
		expect(got.unread).toEqual([]);
	});

	// A directory moved two ways while the other side adds a file to it: git says conflict and names no file.
	function splitDirectory() {
		mkdirSync(join(author, 'd'));
		moveBase({ 'd/a': 'a\n'.repeat(9), 'd/b': 'b\n'.repeat(9) });
		sh(author, 'checkout', '-q', '-B', 'split', 'main');
		for (const [from, to] of [
			['d/a', 'x'],
			['d/b', 'y']
		] as const) {
			mkdirSync(join(author, to));
			sh(author, 'mv', from, `${to}/`);
		}
		sh(author, 'commit', '-q', '-m', 'split');
		sh(author, 'push', '-q', 'origin', 'split');
		sh(author, 'checkout', '-q', 'main');
	}

	it('does not give a branch as clean when git conflicts and names no file', async () => {
		splitDirectory();
		mkdirSync(join(author, 'd'), { recursive: true });
		moveBase({ 'd/c': 'c\n' });

		const got = await ask([pull(1, 'split')]);

		expect(got.pulls).toEqual([{ number: 1, branch: 'split', conflicts: [], unclean: true }]);
	});

	it('pairs two clean branches git cannot merge, though it names no file', async () => {
		splitDirectory();
		mkdirSync(join(author, 'd'), { recursive: true });
		branch('adds', { 'd/c': 'c\n' });

		const got = await ask([pull(1, 'split'), pull(2, 'adds')]);

		expect(got.pulls.map((p) => p.unclean)).toEqual([undefined, undefined]);
		expect(got.clashes).toEqual([{ pulls: [1, 2], files: [] }]);
	});

	it('pairs no branches that change different files, or lines far apart in one file', async () => {
		branch('one', { 'f.txt': text({ 2: 'one' }) });
		branch('two', { 'f.txt': text({ 18: 'two' }) });
		branch('three', { 'g.txt': text({ 2: 'three' }) });

		const got = await ask([pull(1, 'one'), pull(2, 'two'), pull(3, 'three')]);

		expect(got.clashes).toEqual([]);
	});

	it('gives the files a branch conflicts with the base in, and leaves them out of its pairs', async () => {
		branch('old', { 'f.txt': text({ 5: 'old' }), 'g.txt': text({ 9: 'old' }) });
		moveBase({ 'f.txt': text({ 5: 'base' }) });
		branch('new', { 'f.txt': text({ 5: 'new' }), 'g.txt': text({ 9: 'new' }) });

		const got = await ask([pull(1, 'old'), pull(2, 'new')]);

		expect(got.pulls.map((p) => p.conflicts)).toEqual([['f.txt'], []]);
		expect(got.clashes).toEqual([{ pulls: [1, 2], files: ['g.txt'] }]);
	});

	it('leaves the files each conflicts with the base in out of a pair of two that conflict', async () => {
		branch('one', { 'f.txt': text({ 5: 'one' }), 'g.txt': text({ 9: 'one' }) });
		branch('two', { 'f.txt': text({ 5: 'two' }), 'g.txt': text({ 9: 'two' }) });
		moveBase({ 'f.txt': text({ 5: 'base' }) });

		const got = await ask([pull(1, 'one'), pull(2, 'two')]);

		expect(got.pulls.map((p) => p.conflicts)).toEqual([['f.txt'], ['f.txt']]);
		expect(got.clashes).toEqual([{ pulls: [1, 2], files: ['g.txt'] }]);
	});

	it('pairs no branch cut before the base moved with one cut after, over the base’s own change', async () => {
		branch('before', { 'g.txt': text({ 2: 'before' }) });
		branch('clashing', { 'f.txt': text({ 5: 'clashing' }) });
		moveBase({ 'f.txt': text({ 5: 'base' }) });
		branch('after', { 'f.txt': text({ 5: 'after' }) });

		const got = await ask([pull(1, 'before'), pull(2, 'clashing'), pull(3, 'after')]);

		expect(got.pulls.map((p) => p.conflicts)).toEqual([[], ['f.txt'], []]);
		expect(got.clashes).toEqual([]);
	});

	it('changes no ref, FETCH_HEAD, index or file of the repo', async () => {
		sh(root, 'fetch', '-q', 'origin');
		branch('one', { 'f.txt': text({ 5: 'one' }) });
		branch('two', { 'f.txt': text({ 5: 'two' }) });
		moveBase({ 'g.txt': text({ 1: 'base' }) });
		writeFileSync(join(root, 'f.txt'), 'edited\n');
		writeFileSync(join(root, 'untracked.txt'), 'new\n');
		const status = sh(root, 'status', '--porcelain');
		const state = () => ({
			refs: sh(root, 'for-each-ref'),
			head: sh(root, 'rev-parse', 'HEAD'),
			fetched: readFileSync(join(root, '.git', 'FETCH_HEAD'), 'utf8'),
			index: readFileSync(join(root, '.git', 'index')).toString('base64'),
			file: readFileSync(join(root, 'f.txt'), 'utf8')
		});
		const before = state();

		const got = await ask([pull(1, 'one'), pull(2, 'two')]);

		expect(got.clashes).toHaveLength(1);
		expect(state()).toEqual(before);
		expect(sh(root, 'status', '--porcelain')).toBe(status);
	});

	it('runs git ls-remote alone while the tips stand as in the answer given before', async () => {
		branch('one', { 'f.txt': text({ 5: 'one' }) });
		const pulls = [pull(1, 'one'), pull(2, 'gone')];
		const first = await ask(pulls);
		const log = join(folder, 'git.log');
		env = standIn(`printf '%s\\n' "$*" >> '${log}'`);

		const second = await ask(pulls, first);

		expect(second).toBe(first);
		const ran = defined(existsSync(log) ? readFileSync(log, 'utf8') : undefined);
		expect(ran.trim().split('\n')).toEqual([expect.stringMatching(/^ls-remote /)]);
	});

	it('compares again once a tip moved, or the pull requests asked about changed', async () => {
		branch('one', { 'f.txt': text({ 5: 'one' }) });
		branch('two', { 'f.txt': text({ 18: 'two' }) });
		const first = await ask([pull(1, 'one'), pull(2, 'two')]);
		branch('two', { 'f.txt': text({ 5: 'two' }) });

		const moved = await ask([pull(1, 'one'), pull(2, 'two')], first);
		const fewer = await ask([pull(1, 'one')], moved);

		expect(moved.clashes).toEqual([{ pulls: [1, 2], files: ['f.txt'] }]);
		expect(fewer.pulls.map((p) => p.number)).toEqual([1]);
		expect(fewer.clashes).toEqual([]);
	});

	it('names a branch the remote no longer has as unread, and compares the rest', async () => {
		branch('one', { 'f.txt': text({ 5: 'one' }) });
		branch('gone', { 'f.txt': text({ 5: 'gone' }) });
		branch('two', { 'f.txt': text({ 5: 'two' }) });
		sh(author, 'push', '-q', 'origin', '--delete', 'gone');

		const got = await ask([pull(1, 'one'), pull(2, 'gone'), pull(3, 'two')]);

		expect(got.unread).toEqual([2]);
		expect(got.pulls.map((p) => p.number)).toEqual([1, 3]);
		expect(got.clashes).toEqual([{ pulls: [1, 3], files: ['f.txt'] }]);
	});

	it.each([
		[
			'a fetch that fails',
			'[ "$1" = fetch ] && { echo "fatal: unable to access origin" >&2; exit 128; }',
			'git fetch failed: fatal: unable to access origin'
		],
		[
			'a git that refuses --write-tree',
			'[ "$1" = merge-tree ] && { echo "usage: git merge-tree <base-tree>" >&2; exit 129; }',
			'git merge-tree failed: usage: git merge-tree <base-tree>'
		],
		[
			'a merge that exits 1 with no tree',
			'[ "$1" = merge-tree ] && { echo "fatal: refused" >&2; exit 1; }',
			'git merge-tree failed: fatal: refused'
		]
	])('gives %s as a fault with its reason', async (_name, script, reason) => {
		branch('one', { 'f.txt': text({ 5: 'one' }) });

		const got = await testMerges(root, 'main', [pull(1, 'one')], standIn(script));

		expect(got).toEqual({ kind: 'fault', reason });
	});

	it('gives a remote with no such base, and a machine with no git, as faults', async () => {
		expect(await testMerges(root, 'nowhere', [], env)).toEqual({
			kind: 'fault',
			reason: 'origin has no branch nowhere.'
		});
		expect(await testMerges(root, 'main', [], { ...env, PATH: folder })).toEqual({
			kind: 'fault',
			reason: 'git is not on the PATH.'
		});
	});
});
