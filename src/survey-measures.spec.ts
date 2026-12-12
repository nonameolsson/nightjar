// A Survey's measures, over a small fixture repo this spec builds in a temp folder: never this repo's own history.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
	measureRepo,
	measuresText,
	surveyGit,
	type SurveyMeasures,
	type SurveyGit
} from './survey-measures.js';

vi.setConfig({ testTimeout: 30_000 });

const lines = (n: number, word = 'line') =>
	Array.from({ length: n }, (_, i) => `${word} ${String(i)}`).join('\n') + '\n';

// The time the measures count back from; every commit is dated from it, so no spec reads the clock.
const NOW = new Date('2026-06-01T12:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
const datedAt = (days: number): Record<string, string> => ({
	GIT_AUTHOR_DATE: daysAgo(days),
	GIT_COMMITTER_DATE: daysAgo(days)
});

let repo: string;
let env: Record<string, string | undefined>;
let seam: SurveyGit;
const sh = (args: string[], extra: Record<string, string> = {}) =>
	execFileSync('git', args, {
		cwd: repo,
		env: { ...env, ...extra },
		encoding: 'utf8',
		stdio: 'pipe'
	});
const write = (file: string, text: string | Buffer) => {
	mkdirSync(dirname(join(repo, file)), { recursive: true });
	writeFileSync(join(repo, file), text);
};
const commit = (message: string, days: number) => {
	sh(['add', '-A']);
	sh(['commit', '-q', '-m', message], datedAt(days));
};

// builder.ts: 60 lines, then three commits with parser.ts adding a line each, one alone dropping two lines, and a sweep adding one.
let builder = lines(60, 'build');
let parser = lines(40, 'parse');

beforeAll(() => {
	repo = mkdtempSync(join(tmpdir(), 'nightjar-survey-'));
	env = {
		...process.env,
		GIT_CONFIG_GLOBAL: '/dev/null',
		GIT_CONFIG_NOSYSTEM: '1',
		GIT_AUTHOR_NAME: 'Test',
		GIT_AUTHOR_EMAIL: 'test@example.com',
		GIT_COMMITTER_NAME: 'Test',
		GIT_COMMITTER_EMAIL: 'test@example.com'
	};
	seam = surveyGit(repo, env);
	sh(['init', '-q', '-b', 'main']);

	// the first commit touches more than 30 files, so it counts for nothing, and is long past
	write('src/builder.ts', builder);
	write('src/parser.ts', parser);
	write('src/clock.ts', lines(10));
	write('src/builder.spec.ts', lines(8));
	write('lib/tool.py', lines(5));
	write('tests/test_tool.py', lines(4));
	write('README.md', lines(70));
	write('package-lock.json', lines(500));
	write('nested/yarn.lock', lines(400));
	write('logo.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 1, 2, 3]));
	write('data/big.txt', lines(30_000, 'a long line of data that makes the file pass a megabyte'));
	write('docs/adr/first-use-git.md', 'Intro\n\n# Use git alone\n\nBody.\n');
	write('docs/adr/second-untitled.md', 'No heading here.\n');
	for (let i = 0; i < 31; i++) write(`gen/f${String(i).padStart(2, '0')}.txt`, 'one\n');
	commit('start', 200);

	// past the 90 days
	write('src/clock.ts', lines(11));
	commit('old clock', 120);

	for (let i = 0; i < 3; i++) {
		builder += `more ${String(i)}\n`;
		parser += `more ${String(i)}\n`;
		write('src/builder.ts', builder);
		write('src/parser.ts', parser);
		commit(`builder and parser ${String(i)}`, 30 - i);
	}
	builder = builder.split('\n').slice(2).join('\n');
	write('src/builder.ts', builder);
	commit('builder alone', 20);

	// a sweep: 31 files and builder.ts, which counts for nothing
	for (let i = 0; i < 31; i++) write(`gen/f${String(i).padStart(2, '0')}.txt`, 'two\n');
	builder += 'swept\n';
	write('src/builder.ts', builder);
	commit('format run', 15);

	// a merge: only the commits it joins count
	sh(['switch', '-q', '-c', 'side']);
	write('lib/tool.py', lines(6));
	commit('tool', 10);
	sh(['switch', '-q', 'main']);
	write('src/clock.ts', lines(12));
	commit('clock', 9);
	sh(['merge', '-q', '--no-ff', '-m', 'merge side', 'side'], datedAt(8));
});

afterAll(() => {
	rmSync(repo, { recursive: true, force: true });
});

describe('measureRepo over the whole repo', () => {
	let m: SurveyMeasures;
	beforeAll(async () => {
		m = await measureRepo({ root: repo, git: seam, now: NOW });
	});

	it('lists the 20 longest tracked text files, leaving out binaries, lock files and files over 1 MB', () => {
		expect(m.largest).toHaveLength(20);
		expect(m.largest.slice(0, 7)).toEqual([
			{ file: 'README.md', lines: 70 },
			{ file: 'src/builder.ts', lines: 62 },
			{ file: 'src/parser.ts', lines: 43 },
			{ file: 'src/clock.ts', lines: 12 },
			{ file: 'src/builder.spec.ts', lines: 8 },
			{ file: 'lib/tool.py', lines: 6 },
			{ file: 'docs/adr/first-use-git.md', lines: 5 }
		]);
		const all = m.files.map((f) => f.file);
		for (const left of ['package-lock.json', 'nested/yarn.lock', 'logo.png', 'data/big.txt']) {
			expect(all).not.toContain(left);
		}
	});

	it('counts commits per file over the last 90 days, without merges, and nothing for a sweep', () => {
		expect(m.churn).toEqual([
			{ file: 'src/builder.ts', commits: 4, added: 3, removed: 2 },
			{ file: 'src/parser.ts', commits: 3, added: 3, removed: 0 },
			{ file: 'lib/tool.py', commits: 1, added: 1, removed: 0 },
			{ file: 'src/clock.ts', commits: 1, added: 1, removed: 0 }
		]);
	});

	it('keeps every file in `files`, with its lines, its commits in the window and whether a test names it', () => {
		expect(m.perFile.map((f) => f.file)).toEqual(m.files.map((f) => f.file));
		expect(m.perFile.map(({ file, lines }) => ({ file, lines }))).toEqual(m.files);
		const of = (file: string) => m.perFile.find((f) => f.file === file);
		expect(of('src/builder.ts')).toEqual({
			file: 'src/builder.ts',
			lines: 62,
			commits: 4,
			tested: true
		});
		expect(of('src/parser.ts')).toEqual({
			file: 'src/parser.ts',
			lines: 43,
			commits: 3,
			tested: false
		});
		// named by tests/test_tool.py
		expect(of('lib/tool.py')).toMatchObject({ commits: 1, tested: true });
		// a test file is itself tested
		expect(of('tests/test_tool.py')).toMatchObject({ commits: 0, tested: true });
	});

	it('gives a file no commit in the window 0 commits, and a sweep adds none', () => {
		// README.md was only in the first commit, long past
		expect(m.perFile.find((f) => f.file === 'README.md')?.commits).toBe(0);
		// gen/f00.txt is in two commits over 30 files: the start, and a sweep
		expect(m.perFile.find((f) => f.file === 'gen/f00.txt')?.commits).toBe(0);
	});

	it('lists pairs changed together at least 3 times, with their count and each file’s share', () => {
		expect(m.together).toEqual([
			{ files: ['src/builder.ts', 'src/parser.ts'], count: 3, shares: [0.75, 1] }
		]);
	});

	it('lists source files no test file’s path names, and never a test file or a document', () => {
		expect(m.untested).toEqual([
			{ file: 'src/parser.ts', lines: 43 },
			{ file: 'src/clock.ts', lines: 12 }
		]);
	});

	it('says the untested list guessed its source and test files', () => {
		expect(m.untestedBy).toEqual({ source: 'guess', tests: 'guess' });
	});

	it('lists each ADR with its first heading', () => {
		expect(m.adrs).toEqual([
			{ file: 'docs/adr/first-use-git.md', title: 'Use git alone' },
			{ file: 'docs/adr/second-untitled.md', title: null }
		]);
	});
});

describe('measureRepo with survey globs from factory.json', () => {
	it('takes only the source files survey.sourceFiles names', async () => {
		const m = await measureRepo({
			root: repo,
			git: seam,
			now: NOW,
			untested: { sourceFiles: ['src/clock.*'] }
		});
		expect(m.untested).toEqual([{ file: 'src/clock.ts', lines: 12 }]);
		expect(m.untestedBy).toEqual({ source: 'factory.json', tests: 'guess' });
	});

	it('looks for a name only in the test files survey.testFiles names', async () => {
		const m = await measureRepo({
			root: repo,
			git: seam,
			now: NOW,
			untested: { sourceFiles: ['src/**'], testFiles: ['no-such-folder/**'] }
		});
		expect(m.untested.map((f) => f.file)).toContain('src/builder.ts');
		expect(m.untestedBy).toEqual({ source: 'factory.json', tests: 'factory.json' });
	});
});

describe('measureRepo under a PATH', () => {
	it('keeps every list to files under it, while a test outside it still names its files', async () => {
		const m = await measureRepo({ root: repo, git: seam, now: NOW, path: 'lib/' });
		expect(m.path).toBe('lib');
		expect(m.files).toEqual([{ file: 'lib/tool.py', lines: 6 }]);
		expect(m.largest).toEqual([{ file: 'lib/tool.py', lines: 6 }]);
		expect(m.churn).toEqual([{ file: 'lib/tool.py', commits: 1, added: 1, removed: 0 }]);
		expect(m.together).toEqual([]);
		expect(m.untested).toEqual([]);
		expect(m.perFile).toEqual([{ file: 'lib/tool.py', lines: 6, commits: 1, tested: true }]);
	});

	it('takes a single file as the PATH', async () => {
		const m = await measureRepo({ root: repo, git: seam, now: NOW, path: 'src/parser.ts' });
		expect(m.largest).toEqual([{ file: 'src/parser.ts', lines: 43 }]);
		expect(m.churn.map((c) => c.file)).toEqual(['src/parser.ts']);
		expect(m.together).toEqual([]);
		expect(m.untested).toEqual([{ file: 'src/parser.ts', lines: 43 }]);
	});
});

describe('measuresText', () => {
	it('renders each list as a table, with the period and the path', async () => {
		const text = measuresText(await measureRepo({ root: repo, git: seam, now: NOW, path: 'src' }));
		expect(text).toContain('over `src`');
		expect(text).toContain('last 90 days');
		expect(text).toContain('| File | Lines |\n| --- | --- |\n| `src/builder.ts` | 62 |');
		expect(text).toContain('| `src/builder.ts` | 4 | 3 | 2 |');
		expect(text).toContain('| `src/builder.ts` | `src/parser.ts` | 3 | 75%, 100% |');
		expect(text).toContain('| `docs/adr/first-use-git.md` | Use git alone |');
	});

	it('says where the untested list took its source and test files from', async () => {
		const guessed = measuresText(await measureRepo({ root: repo, git: seam, now: NOW }));
		expect(guessed).toContain(
			'Source files are guessed from common names, as factory.json sets no `survey.sourceFiles`; test files are guessed from common names, as factory.json sets no `survey.testFiles`.'
		);
		const named = measuresText(
			await measureRepo({
				root: repo,
				git: seam,
				now: NOW,
				untested: { sourceFiles: ['src/**'], testFiles: ['test/**'] }
			})
		);
		expect(named).toContain(
			"Source files are the ones factory.json's `survey.sourceFiles` names; test files are the ones factory.json's `survey.testFiles` names."
		);
	});

	it('says which files it left out, the lock files by name, as they are a guess', async () => {
		const text = measuresText(await measureRepo({ root: repo, git: seam, now: NOW }));
		expect(text).toContain(
			'left out, and so are binary files, files over 1 MB and these lock files'
		);
		expect(text).toContain('`package-lock.json`');
		expect(text).toContain('`Cargo.lock`');
	});

	it('says "none" for each empty list', () => {
		const text = measuresText({
			days: 90,
			path: null,
			files: [],
			perFile: [],
			largest: [],
			churn: [],
			together: [],
			untested: [],
			untestedBy: { source: 'guess', tests: 'guess' },
			adrs: []
		});
		expect(text).toContain('the whole repo');
		expect(text.match(/\n\nnone(\n|$)/g)).toHaveLength(5);
	});
});
