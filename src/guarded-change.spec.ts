// The change a Tripwire stopped on, read from a real git repo: a file the branch changes, adds or deletes, and what git cannot give.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { changeReader, type ChangeReader } from './guarded-change.js';

const AT = { branch: 'factory/1-x', base: 'main' };
let root: string;
let read: ChangeReader;
const git = (...args: string[]) =>
	execFileSync(
		'git',
		[
			'-C',
			root,
			'-c',
			'user.name=ann',
			'-c',
			'user.email=ann@example.com',
			'-c',
			'commit.gpgsign=false',
			...args
		],
		{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
	).trim();
const write = (file: string, text: string) => {
	writeFileSync(join(root, file), text);
};
const commit = () => {
	git('add', '-A');
	git('commit', '-q', '--no-verify', '-m', 'x');
};
const numbered = (n: number) => Array.from({ length: n }, (_, i) => `line ${String(i + 1)}`);
const text = (lines: readonly string[]) => `${lines.join('\n')}\n`;
// what the hand-back names of a file: its content id at the branch's head
const tripped = (file: string) => ({ file, content: git('rev-parse', `HEAD:${file}`) });
// each line as a person reads it
const drawn = (change: ReturnType<ChangeReader>) =>
	change?.lines.map((l) =>
		l.op === 'skipped'
			? `(${String(l.n)})`
			: `${{ add: '+', remove: '-', same: ' ' }[l.op]}${l.text}`
	);

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-guarded-'));
	git('init', '-q', '-b', 'main');
	write('package.json', text(numbered(20)));
	write('gone.yml', 'on: push\n');
	commit();
	git('update-ref', 'refs/remotes/origin/main', 'HEAD');
	git('switch', '-q', '-c', AT.branch);
	read = changeReader(root, () => new Date(0));
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

describe('the change a Tripwire stopped on', () => {
	it('shows the lines that differ from the base the branch left, with those around them', () => {
		const lines = numbered(20);
		lines[9] = 'line ten';
		write('package.json', text(lines));
		commit();
		const change = read(AT, tripped('package.json'));
		expect(change).toMatchObject({ kind: 'changed', added: 1, removed: 1, more: 0 });
		expect(drawn(change)).toEqual([
			'(6)',
			' line 7',
			' line 8',
			' line 9',
			'-line 10',
			'+line ten',
			' line 11',
			' line 12',
			' line 13',
			'(7)'
		]);
	});

	it('leaves out what the base gained since', () => {
		write('package.json', text([...numbered(20), 'mine']));
		commit();
		const named = tripped('package.json');
		git('switch', '-q', 'main');
		write('package.json', text(['theirs', ...numbered(20)]));
		commit();
		git('update-ref', 'refs/remotes/origin/main', 'HEAD');
		expect(read(AT, named)).toMatchObject({ added: 1, removed: 0 });
	});

	it('reads the branch as it was pushed, where the repo has no branch of its own', () => {
		write('package.json', text([...numbered(20), 'mine']));
		commit();
		const named = tripped('package.json');
		git('update-ref', `refs/remotes/origin/${AT.branch}`, 'HEAD');
		git('switch', '-q', 'main');
		git('branch', '-q', '-D', AT.branch);
		expect(read(AT, named)).toMatchObject({ kind: 'changed', added: 1 });
	});

	it('shows a file the branch adds, one it deletes, and a name with glob signs in it', () => {
		write('new[1].yml', 'on: push\n');
		rmSync(join(root, 'gone.yml'));
		commit();
		const added = read(AT, tripped('new[1].yml'));
		expect(added).toMatchObject({ kind: 'added' });
		expect(drawn(added)).toEqual(['+on: push']);
		const deleted = read(AT, { file: 'gone.yml', content: null });
		expect(deleted).toMatchObject({ kind: 'deleted' });
		expect(drawn(deleted)).toEqual(['-on: push']);
	});

	it('cuts a long change, and says how many changed lines are left', () => {
		write('new.txt', text(numbered(200)));
		commit();
		const change = read(AT, tripped('new.txt'));
		expect(change?.lines).toHaveLength(80);
		expect(change?.more).toBe(120);
	});

	it('gives nothing for a file that is no text, or that git does not hold', () => {
		write('logo.png', 'a\0b');
		commit();
		expect(read(AT, tripped('logo.png'))).toBeNull();
		expect(read(AT, { file: 'package.json', content: 'a'.repeat(40) })).toBeNull();
		expect(read(AT, { file: 'package.json', content: '--help' })).toBeNull();
		expect(read({ ...AT, base: 'other' }, tripped('package.json'))).toBeNull();
	});

	it('asks git once for a change, and again a minute after one it could not give', () => {
		let asks = 0;
		let time = 0;
		const none = changeReader(
			root,
			() => new Date(time),
			() => {
				asks++;
				return null;
			}
		);
		const named = { file: 'package.json', content: null };
		none(AT, named);
		const first = asks;
		none(AT, named);
		expect(asks).toBe(first);
		time = 60_000;
		none(AT, named);
		expect(asks).toBe(first * 2);
	});
});
