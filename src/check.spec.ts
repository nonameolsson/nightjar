import { execFileSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CHECK_OUTPUT, pullLogPath, runCheck, savePullLogs } from './check.js';

let dir: string;
beforeEach(() => {
	dir = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-check-')));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const env = { PATH: process.env.PATH };

describe('runCheck', () => {
	it('passes when the command exits 0', async () => {
		expect(await runCheck('true', dir, env)).toEqual({ ok: true, tail: '' });
	});

	it("keeps a green run's output as its report when asked, as a Proof run's command is", async () => {
		const got = await runCheck('echo 3 passed', dir, env, { gate: {}, green: true });
		expect(got).toEqual({ ok: true, tail: 'The output:\n3 passed' });
	});

	it('runs the command through the shell in the worktree, and fails on a non-zero exit', async () => {
		const got = await runCheck('pwd && echo broken >&2 && exit 3', dir, env);
		expect(got.ok).toBe(false);
		expect(got.tail).toContain(dir);
		expect(got.tail).toContain('broken');
	});

	it('marks a check that could not run: a command the shell cannot find, or cannot run', async () => {
		const missing = await runCheck('no-such-command-here', dir, env);
		expect(missing).toMatchObject({ ok: false, broken: true });
		expect(missing.tail).toContain('no-such-command-here');
		expect(await runCheck('exit 126', dir, env)).toMatchObject({ ok: false, broken: true });
		// a check that ran and went red is the code's to fix
		expect(await runCheck('exit 1', dir, env)).not.toHaveProperty('broken');
		expect(await runCheck('true', dir, env)).not.toHaveProperty('broken');
	});

	it('hands on the head and the end of a long output without colour codes, and says how much was cut from the middle', async () => {
		const got = await runCheck(
			"for i in $(seq 1 5000); do echo line $i; done; printf '\\033[31mred\\033[0m\\n'; exit 1",
			dir,
			env
		);
		expect(got.tail).toMatch(/^The output, \d+ of its 5001 lines cut from the middle:\nline 1\n/);
		expect(got.tail).toContain('line 5000\nred');
		expect(got.tail).not.toContain('\u001b');
		expect(got.tail).not.toContain('\nline 2500\n');
		// the draft's excerpt is the end alone
		expect(got.excerpt).toMatch(/^End of the output \(last 40 lines\):\nline 4962\n/);
	});

	it('names every failing test, from the stage log and without colour codes, when the check is red', async () => {
		mkdirSync(join(dir, 'logs'));
		writeFileSync(
			join(dir, 'logs', 'unit.log'),
			' FAIL  a.spec > one\n' + 'x\n'.repeat(300) + ' FAIL  b.spec > two\n'
		);
		const command =
			"printf 'unit  \\033[31mred\\033[0m\\n'; for i in $(seq 1 100); do echo line $i; done; exit 1";
		const got = await runCheck(command, dir, env, {
			gate: { stages: { red: '^(\\S+)\\s+red\\b', log: 'logs/{stage}.log' } }
		});
		expect(got.ok).toBe(false);
		expect(got.tail).toContain('Red: unit');
		expect(got.tail).toContain('Failing tests (2):\n- a.spec > one\n- b.spec > two');
		expect(got.tail).toContain('line 100');
		expect(got.tail).not.toContain('\u001b');
		expect(got.excerpt).toContain('Red: unit');
		expect(got.fingerprint).toBe('tests:\na.spec > one\nb.spec > two');
	});

	it('reads no stage log from outside the worktree', async () => {
		const tree = join(dir, 'tree');
		mkdirSync(tree);
		writeFileSync(join(dir, 'outside.log'), ' FAIL  leaked > test\n');
		const got = await runCheck("echo 'unit red'; exit 1", tree, env, {
			gate: { stages: { red: '^(\\S+)\\s+red\\b', log: '../outside.log' } }
		});
		expect(got.tail).not.toContain('leaked');
	});

	it('hands on only the plain output when it is given no gate, as for the setup command', async () => {
		const got = await runCheck("echo ' FAIL  setup > step'; exit 1", dir, env);
		expect(got.tail).toBe('The output:\n FAIL  setup > step');
	});

	it('writes the whole red output to a file in the worktree that no commit holds, names it in the report, and removes it once the check is green', async () => {
		const git = (...args: string[]) =>
			execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
		git('init', '-q');
		const red = await runCheck(
			"for i in $(seq 1 5000); do echo line $i; done; printf '\\033[31mred\\033[0m\\n'; exit 1",
			dir,
			env,
			{ gate: {}, save: CHECK_OUTPUT }
		);
		expect(red.tail).toContain(`\`${CHECK_OUTPUT}\``);
		const saved = readFileSync(join(dir, CHECK_OUTPUT), 'utf8');
		expect(saved).toContain('line 1\nline 2\n');
		expect(saved).toContain('line 2500\n');
		expect(saved).toContain('line 5000\nred\n');
		expect(saved).not.toContain('\u001b');
		git('add', '-A');
		expect(git('status', '--porcelain', '--ignored=no')).toBe('');
		await runCheck('true', dir, env, { gate: {}, save: CHECK_OUTPUT });
		expect(existsSync(join(dir, CHECK_OUTPUT))).toBe(false);
	});

	describe('says whether the report cut the output, beside whether the output was saved', () => {
		const long = 'for i in $(seq 1 5000); do echo line $i; done; exit 1';

		it('a long output that was saved is cut and saved', async () => {
			const red = await runCheck(long, dir, env, { gate: {}, save: CHECK_OUTPUT });
			expect(red).toMatchObject({ cut: true, saved: CHECK_OUTPUT });
		});

		it('a short output that was saved is saved and not cut', async () => {
			const red = await runCheck('echo short; exit 1', dir, env, { gate: {}, save: CHECK_OUTPUT });
			expect(red.saved).toBe(CHECK_OUTPUT);
			expect(red).not.toHaveProperty('cut');
		});

		it('a long output that was not saved is cut and names no file', async () => {
			const red = await runCheck(long, dir, env, { gate: {} });
			expect(red.cut).toBe(true);
			expect(red).not.toHaveProperty('saved');
		});

		it('a long output that could not be written is cut and names no file', async () => {
			// the folder the output goes in is a file
			writeFileSync(join(dir, 'blocked'), '');
			const red = await runCheck(long, dir, env, { gate: {}, save: 'blocked/output.log' });
			expect(red.cut).toBe(true);
			expect(red).not.toHaveProperty('saved');
		});
	});
});

describe('savePullLogs', () => {
	it('writes each log to a file of its own that no commit holds, and gives the paths by check', () => {
		const git = (...args: string[]) =>
			execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
		git('init', '-q');
		const paths = savePullLogs(dir, ['first\n\u001b[31mred\u001b[0m', undefined, 'third']);
		expect(paths).toEqual([pullLogPath(1), undefined, pullLogPath(3)]);
		expect(pullLogPath(1)).toBe('.factory/check/pull/1.log');
		expect(readFileSync(join(dir, pullLogPath(1)), 'utf8')).toBe('first\nred');
		expect(readFileSync(join(dir, pullLogPath(3)), 'utf8')).toBe('third');
		expect(existsSync(join(dir, pullLogPath(2)))).toBe(false);
		git('add', '-A');
		expect(git('status', '--porcelain', '--ignored=no')).toBe('');
	});

	it('removes what an earlier round left, so no stale log stays beside the new ones', () => {
		savePullLogs(dir, ['a', 'b', 'c']);
		expect(savePullLogs(dir, ['x'])).toEqual([pullLogPath(1)]);
		expect(readFileSync(join(dir, pullLogPath(1)), 'utf8')).toBe('x');
		expect(existsSync(join(dir, pullLogPath(2)))).toBe(false);
		expect(existsSync(join(dir, pullLogPath(3)))).toBe(false);
		expect(savePullLogs(dir, [undefined])).toEqual([undefined]);
		expect(existsSync(join(dir, pullLogPath(1)))).toBe(false);
	});

	it('names no file it could not write', () => {
		// `.factory` is a file, so no folder can be made in it
		writeFileSync(join(dir, '.factory'), '');
		expect(savePullLogs(dir, ['a'])).toEqual([undefined]);
	});
});
