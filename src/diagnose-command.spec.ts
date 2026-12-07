// `nightjar diagnose` through runNightjar, over mock .factory/ files in a real git repo with a real worktree: no Tracker, no login, no fetch.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { USAGE } from './args.js';
import { CASE_FILE_SECTIONS } from './case-file.js';
import { ledgerPath, record } from './ledger.js';
import { fileLogbook, type Decision, type Place } from './logbook.js';
import { runNightjar } from './main.js';
import type { Entry } from './spend.js';
import { folderFor, worktreesFor } from './worktree.js';

let home: string;
let dir: string;
let out: string[];
let err: string[];

const ID = {
	GIT_AUTHOR_NAME: 'Test',
	GIT_AUTHOR_EMAIL: 'test@example.com',
	GIT_COMMITTER_NAME: 'Test',
	GIT_COMMITTER_EMAIL: 'test@example.com'
};

const git = (cwd: string, ...args: string[]) =>
	execFileSync('git', args, { cwd, env: { ...process.env, ...ID, HOME: home } })
		.toString()
		.trim();

const commit = (cwd: string, file: string, message: string) => {
	writeFileSync(join(cwd, file), `${message}\n`);
	git(cwd, 'add', '-A');
	git(cwd, 'commit', '-q', '-m', message);
	return git(cwd, 'rev-parse', '--short', 'HEAD');
};

beforeEach(() => {
	home = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-diagnose-')));
	dir = join(home, 'app');
	mkdirSync(dir);
	git(dir, 'init', '-q', '-b', 'main');
	commit(dir, 'README.md', 'the start');
	git(dir, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
	out = [];
	err = [];
	vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
	vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
});
afterEach(() => {
	vi.restoreAllMocks();
	rmSync(home, { recursive: true, force: true });
});

// no login, no PATH beyond git's: the command reads .factory/ and git alone; no process of a run is alive
const host = (cwd: string) => ({
	os: { platform: 'linux' as const, kernel: '' },
	env: { PATH: process.env.PATH, HOME: home },
	cwd,
	alive: () => false
});

const at = (minute: number) => new Date(2026, 9, 30, 9, minute).toISOString();

const ran = (minute: number, over: Partial<Entry>): Entry => ({
	at: at(minute),
	repo: 'o/app',
	feature: '1',
	ticket: '2',
	branch: 'factory/1-one',
	step: 'build',
	session: 'session-1',
	costUsd: 3,
	outcome: 'built',
	durationMs: 62_000,
	...over
});

const decided = (minute: number, entry: Decision & Place) =>
	fileLogbook(dir).write({ at: at(minute), feature: '1', ...entry });

const transcript = (id: string, lines: unknown[]) => {
	mkdirSync(join(dir, '.factory', 'logs'), { recursive: true });
	writeFileSync(
		join(dir, '.factory', 'logs', `${id}.jsonl`),
		lines.map((l) => JSON.stringify(l)).join('\n')
	);
};

const assistant = (...content: unknown[]) => ({ type: 'assistant', message: { content } });
const said = (text: string) => assistant({ type: 'text', text });

const started = (minute = 0) => {
	decided(minute, {
		kind: 'buildStarted',
		by: 'go',
		branch: 'factory/1-one',
		base: 'main',
		workflow: null
	});
	decided(minute, { kind: 'signal', signal: 'working', on: true, pid: 999_999 });
};

const caseFile = async (...argv: string[]) => {
	const code = await runNightjar(['diagnose', ...argv], host(dir));
	return { code, text: out.join('\n') };
};

// the body of one section: the lines from its heading to the next
function section(text: string, name: string): string {
	const start = text.indexOf(`\n## ${name}\n`);
	if (start < 0) throw new Error(`no section ${name}`);
	const rest = text.slice(start + name.length + 5);
	const end = rest.indexOf('\n## ');
	return end < 0 ? rest : rest.slice(0, end);
}

describe('nightjar diagnose FEATURE', () => {
	it('is listed by nightjar --help', () => {
		expect(USAGE).toMatch(/nightjar diagnose FEATURE \[--out FILE\]/);
	});

	it('prints every section in order as a level-2 heading, from anywhere inside the repo, each with one line when it has nothing to say', async () => {
		started();
		record(ledgerPath(dir), ran(4, {}));
		const sub = join(dir, 'packages', 'app');
		mkdirSync(sub, { recursive: true });

		const code = await runNightjar(['diagnose', '#1'], host(sub));
		const text = out.join('\n');

		expect(code).toBe(0);
		expect(err).toEqual([]);
		expect(text.split('\n')[0]).toBe('# Case file of #1');
		expect([...text.matchAll(/^## (.*)$/gm)].map((m) => m[1])).toEqual([...CASE_FILE_SECTIONS]);
		expect(section(text, 'Last gate report').trim()).toBe(
			'No fix round or Quick round was handed a gate report.'
		);
		expect(section(text, 'Refused calls').trim()).toBe('No tool call was refused.');
		expect(section(text, 'Failed Sessions').trim()).toBe('No Session failed or was handed back.');
		expect(section(text, 'Faults').trim()).toBe('No fault stopped a build.');
		expect(section(text, 'Tracker').trim()).toMatch(/^Not read yet/);
		expect(section(text, 'Pull request').trim()).toMatch(/^Not read yet/);
		expect(section(text, 'Versions')).toContain(`- Node ${process.version}`);
		expect(section(text, 'Versions')).toMatch(/- Nightjar \d+\.\d+\.\d+/);
	});

	it('prints a message and exits 1 for a Feature nothing was recorded for, and exits 2 on a wrong argument', async () => {
		expect((await caseFile('7')).code).toBe(1);
		expect(err.join('\n')).toMatch(/nothing recorded for Feature #7/);
		expect(out).toEqual([]);

		err = [];
		expect((await caseFile('1', '--bogus')).code).toBe(2);
		expect(err.join('\n')).toMatch(/unknown argument --bogus/);
		expect(await runNightjar(['diagnose'], host(dir))).toBe(2);
		expect(await runNightjar(['diagnose', '1', '--out'], host(dir))).toBe(2);
	});

	it('says where it stands from the Builds and the last run: a run that never ended and that no live process holds, and the last thing it recorded', async () => {
		started();
		decided(1, { kind: 'ticketStarted', ticket: '2' });
		decided(5, {
			kind: 'fault',
			place: 'in Ticket #2',
			why: 'git push failed',
			passing: false,
			stack: 'Error: git push failed\n    at push (src/github/code-host.ts:10:5)',
			ticket: '2',
			session: 'session-1'
		});

		const { text } = await caseFile('1');
		const stands = section(text, 'Where it stands');

		expect(stands).toContain('- Build state: **Failed**: git push failed (1st Build, From the Go');
		expect(stands).toMatch(
			/- Last run here: started .* and never ended, and no live process holds it\. It is a Stranded Feature if the Tracker still shows it as building/
		);
		expect(stands).toContain('- Where it stopped: a fault in Ticket #2: git push failed.');
		expect(stands).toContain('- The run on this machine: not running');
	});

	it('words the Logbook as nightjar logbook does, and holds the last gate report whole, each refused call with its Session, and each fault with where it happened and its stack trace', async () => {
		started();
		record(ledgerPath(dir), ran(4, { refused: ['Bash: npm test -- src/a.spec.ts'] }));
		decided(4, {
			kind: 'checkRed',
			report: 'lint: 1 problem\nsrc/a.ts:3 unused',
			round: 1,
			rounds: 3,
			ticket: '2',
			session: 'session-1'
		});
		decided(6, {
			kind: 'checkRed',
			report: 'test: 1 failing\nsrc/a.spec.ts > adds\n```\nexpected 2, got 3\n```',
			round: 2,
			rounds: 3,
			ticket: '2',
			session: 'session-1'
		});
		decided(8, {
			kind: 'fault',
			place: 'in Ticket #2',
			why: 'git push failed',
			passing: false,
			stack: 'Error: git push failed\n    at push (src/github/code-host.ts:10:5)',
			ticket: '2'
		});

		const { text } = await caseFile('1');
		await runNightjar(['logbook', '1'], host(dir));
		const logbook = out.slice(1).join('\n').split('\n');

		// every line `nightjar logbook 1` prints is in the Logbook section, in its words
		const book = section(text, 'Logbook');
		for (const line of logbook) expect(book).toContain(line.replace(home, '~'));

		const gate = section(text, 'Last gate report');
		expect(gate).toContain('Check red, so fix round 2 of 3 (Ticket #2, Session session-1).');
		// the report holds a fence, so its own fence is longer
		expect(gate).toContain(
			'````text\ntest: 1 failing\nsrc/a.spec.ts > adds\n```\nexpected 2, got 3\n```\n````'
		);
		expect(gate).not.toContain('lint: 1 problem');

		expect(section(text, 'Refused calls')).toMatch(
			/^- `Bash: npm test -- src\/a\.spec\.ts`: Session session-1 \(build, Ticket #2, /m
		);

		const faults = section(text, 'Faults');
		expect(faults).toMatch(/### .*: Stopped on a fault in Ticket #2: git push failed/);
		expect(faults).toContain('- Where: in Ticket #2');
		expect(faults).toContain('    at push (src/github/code-host.ts:10:5)');
	});

	it("holds the end of the three latest failed or handed-back Sessions' Transcripts, latest first, and the cost of each Session", async () => {
		started();
		for (const [i, id] of ['s-a', 's-b', 's-c', 's-d'].entries()) {
			transcript(id, [said(`the words of ${id}`)]);
			record(
				ledgerPath(dir),
				ran(10 + i, {
					session: id,
					outcome: i === 2 ? 'questions: which file?' : 'failed: it ran out of turns',
					...(i === 2 ? {} : { failure: 'lasting' as const }),
					costUsd: 1
				})
			);
		}
		record(ledgerPath(dir), ran(20, { session: 's-ok', costUsd: 2 }));

		const { text } = await caseFile('1');
		const failed = section(text, 'Failed Sessions');

		expect([...failed.matchAll(/^### Session (.*)$/gm)].map((m) => m[1])).toEqual([
			's-d',
			's-c',
			's-b'
		]);
		expect(failed).toContain('the words of s-d');
		expect(failed).toContain('questions: which file?');
		expect(failed).not.toContain('the words of s-a');

		const cost = section(text, 'Cost');
		expect(cost).toContain('$6.00 over 5 Sessions');
		expect(cost).toMatch(
			/Session s-a: build, Ticket #2, failed: it ran out of turns, \$1\.00, 1m 02s/
		);
		expect(cost).toMatch(/Session s-ok: build, Ticket #2, built, \$2\.00/);
	});

	it('describes the worktree and holds the branch against its base, reading git and fetching nothing', async () => {
		started();
		record(ledgerPath(dir), ran(4, {}));
		const folder = folderFor(worktreesFor(home, dir), 'factory/1-one');
		git(dir, 'worktree', 'add', '-q', '-b', 'factory/1-one', folder, 'main');
		const first = commit(folder, 'a.ts', 'first ticket');
		git(dir, 'update-ref', 'refs/remotes/origin/factory/1-one', first);
		const second = commit(folder, 'b.ts', 'second ticket');
		writeFileSync(join(folder, 'notes.txt'), 'left\n');
		git(dir, 'branch', 'factory/1-one-attempt-2', first);
		commit(dir, 'c.ts', 'base moves');
		commit(dir, 'd.ts', 'base moves again');
		git(dir, 'update-ref', 'refs/remotes/origin/main', 'HEAD');

		const { text } = await caseFile('1');
		const worktree = section(text, 'Worktree');
		const branch = section(text, 'Branch');

		expect(worktree).toContain('- Branch: `factory/1-one`');
		expect(worktree).toContain(`- Path: \`${folder.replace(home, '~')}\``);
		expect(worktree).toContain(`- Head: \`${second} second ticket\``);
		expect(worktree).toContain('- Commits not on `origin/factory/1-one`, as last fetched:');
		expect(worktree).toContain(`  - \`${second} second ticket\``);
		expect(worktree).not.toContain(`  - \`${first} first ticket\``);
		expect(worktree).toContain('  - `?? notes.txt`');
		expect(worktree).toContain(`  - \`factory/1-one-attempt-2 ${first} first ticket\``);

		expect(branch).toContain('- Base: `origin/main`, as last fetched (nothing is fetched)');
		expect(branch).toMatch(/- Merge-base: `[0-9a-f]+ the start`/);
		expect(branch).toContain('- The base has moved 2 commits since the merge-base.');
		expect(branch).toContain('- The branch holds 2 commits the base does not.');
	});

	it('says so when the worktree is missing', async () => {
		started();
		record(ledgerPath(dir), ran(4, {}));

		const { text } = await caseFile('1');

		expect(section(text, 'Worktree')).toContain(
			'- The worktree is missing: no folder at that path.'
		);
	});

	it('replaces token shapes with [redacted] and the home folder with ~', async () => {
		started();
		const secrets = [
			`ghp_${'a1B2'.repeat(9)}`,
			`github_pat_${'x9'.repeat(15)}`,
			'sk-ant-api03-abcdefghijklmnop',
			'pat0123456789secret'
		];
		transcript('s-leak', [
			said(`I used ${secrets[0] ?? ''} and ${secrets[1] ?? ''}`),
			said(`the key is ${secrets[2] ?? ''}`),
			said(`cloned https://me:${secrets[3] ?? ''}@dev.azure.com/o/p/_git/app`),
			said('sent Authorization: Bearer abcdefghijklmnopqrstuvwxyz'),
			said('and Authorization: Basic dXNlcjpwYXNzd29yZA==')
		]);
		record(
			ledgerPath(dir),
			ran(4, { session: 's-leak', outcome: 'failed: boom', failure: 'lasting' })
		);

		const { text } = await caseFile('1');

		for (const secret of secrets) expect(text).not.toContain(secret);
		expect(text).not.toContain('abcdefghijklmnopqrstuvwxyz');
		expect(text).not.toContain('dXNlcjpwYXNzd29yZA==');
		expect(text).toContain('cloned https://[redacted]@dev.azure.com/o/p/_git/app');
		expect(text).toContain('Authorization: Bearer [redacted]');
		expect(text).toContain('Authorization: Basic [redacted]');
		expect(text).not.toContain(home);
		expect(text).toContain('~/app/.factory/logs/s-leak.jsonl');
	});

	it('caps the Case file near 60 KB, each section within its share, saying what was cut and the command that shows it whole', async () => {
		started();
		const long = (n: number, what: string) =>
			Array.from({ length: n }, (_, i) => `${what} line ${String(i)} ${'x'.repeat(150)}`);
		decided(2, {
			kind: 'checkRed',
			report: long(400, 'report').join('\n'),
			round: 1,
			rounds: 3,
			ticket: '2'
		});
		for (let i = 0; i < 300; i += 1) decided(3, { kind: 'ticketStarted', ticket: String(i) });
		for (const id of ['s-1', 's-2', 's-3']) {
			transcript(id, long(300, id).map(said));
			record(ledgerPath(dir), ran(4, { session: id, outcome: 'failed: boom', failure: 'lasting' }));
		}

		const { code, text } = await caseFile('1');

		expect(code).toBe(0);
		expect(Buffer.byteLength(text)).toBeLessThan(62 * 1024);
		expect([...text.matchAll(/^## (.*)$/gm)].map((m) => m[1])).toEqual([...CASE_FILE_SECTIONS]);
		const failed = section(text, 'Failed Sessions');
		expect(failed).toMatch(
			/_Cut: [\d.]+ KB \(\d+ lines\) left out here; `nightjar logbook --session s-3 --full` shows it whole\._/
		);
		// a Transcript's end is kept
		expect(failed).toContain('s-3 line 299');
		expect(failed).not.toContain('s-3 line 0 ');
		expect(section(text, 'Logbook')).toMatch(/_Cut: .* `nightjar logbook 1` shows it whole\._/);
		// a gate report's start is kept
		const gate = section(text, 'Last gate report');
		expect(gate).toContain('report line 0 ');
		expect(gate).not.toContain('report line 399');
		expect(gate).toMatch(/`nightjar logbook 1` shows it whole/);
	});

	it('writes the Case file to --out and prints its path, posting nothing', async () => {
		started();
		record(ledgerPath(dir), ran(4, {}));

		const { code } = await caseFile('1', '--out', 'case.md');

		expect(code).toBe(0);
		expect(out).toEqual([join(dir, 'case.md')]);
		expect(readFileSync(join(dir, 'case.md'), 'utf8')).toMatch(/^# Case file of #1\n/);
	});
});
