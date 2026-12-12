// The repo's check command; when it is red, its gate report goes to the fix round, and a short excerpt of it to the pull request.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { gateReport, plain, type Gate } from './gate.js';
import type { Env } from './git.js';

export interface CheckResult {
	readonly ok: boolean;
	// what a fix round gets on a red check (src/gate.ts): the output cut from the middle, and with a gate the failing tests and their error blocks; empty when green, but for a run asked to keep a green one's (`green`)
	readonly tail: string;
	// what a person reads of a red check on the draft: the red stages, the failing tests, their files and the end of the output; the report stands in where there is none
	readonly excerpt?: string;
	// what tells this failure from another, whatever its timings (src/gate.ts)
	readonly fingerprint?: string;
	// the failing tests the output names (src/gate.ts), once each; the flake re-run asks whether the Feature changed their files
	readonly failing?: readonly string[];
	// where the whole output was written, relative to the worktree, when the check was red and the run asked to save it (`save`)
	readonly saved?: string;
	// the report cut the output from the middle, so `tail` does not hold all of it; with `saved`, the whole output is there to read
	readonly cut?: true;
	// the check never ran: the shell could not start it, or could not find or run a command it names (exit 126 or 127). A Session cannot fix the machine, so no fix round is spent on it.
	readonly broken?: true;
}

// The shell's own exit codes for a command it could not run, and one it could not find.
const COULD_NOT_RUN = new Set([126, 127]);

// Where a red check's whole output is written, relative to the worktree, for a fix round to grep. Its folder holds a .gitignore of `*`, so it ignores itself and no commit ever holds it.
export const CHECK_OUTPUT = '.factory/check/output.log';

// Where a red quickCheck's whole output is written, beside the check's, for a Quick round to grep.
export const QUICK_OUTPUT = '.factory/check/quick.log';

// Where the whole log of each failed Pull check is written for a Pull-check fix to grep, relative to the worktree, beside the check's own output: `1.log` for the first failed check, and so on. Its folder holds a .gitignore of `*`, so no commit ever holds it.
export const PULL_LOGS = '.factory/check/pull';

// The path of the `n`th failed Pull check's saved log (counting from 1), relative to the worktree.
export const pullLogPath = (n: number) => `${PULL_LOGS}/${String(n)}.log`;

// Writes each Pull check's whole log, `logs[i]` being the `i`th failed check's (undefined where the Code host read none), after removing what an earlier round left. Gives the path each was written to, relative to `cwd`, and undefined for a check with no log or one that could not be written: a report names no file it could not write.
export function savePullLogs(
	cwd: string,
	logs: readonly (string | undefined)[]
): (string | undefined)[] {
	try {
		rmSync(join(cwd, PULL_LOGS), { recursive: true, force: true });
	} catch {
		// a stale log is overwritten below, or stays where nothing names it
	}
	return logs.map((log, i) => {
		if (log === undefined) return undefined;
		const path = pullLogPath(i + 1);
		return saveOutput(cwd, path, log) ? path : undefined;
	});
}

// Also runs the worktree setup command, with the environment the run hands every command.
export type RunCheck = (command: string, cwd: string, env: Env) => Promise<CheckResult>;

export interface CheckOptions {
	// how to read the red output; none for the setup command, whose output is only cut
	readonly gate?: Gate;
	// where to write the whole output when the check is red, relative to `cwd`; a green check removes what a red one left
	readonly save?: string;
	// a green run's report too, the output cut from the middle as a red one's is: a Proof run's, whose green command a Proof round is handed
	readonly green?: true;
}

// A stage log is read from inside the worktree only; real paths, so a symlink cannot point out of it.
function readIn(cwd: string): (path: string) => string | null {
	return (path) => {
		try {
			const root = realpathSync(cwd);
			const file = realpathSync(resolve(root, path));
			return file.startsWith(root + sep) ? readFileSync(file, 'utf8') : null;
		} catch {
			return null;
		}
	};
}

// The whole output, colour codes stripped, at `path` in `cwd`, in a folder that ignores itself; null removes it. Whether it was written: a report names no file it could not write.
function saveOutput(cwd: string, path: string, output: string | null): boolean {
	const file = join(cwd, path);
	try {
		if (output === null) {
			rmSync(file, { force: true });
			return false;
		}
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(join(dirname(file), '.gitignore'), '*\n');
		writeFileSync(file, plain(output));
		return true;
	} catch {
		return false;
	}
}

// The command is the repo's own, from its committed factory.json, so it runs through the shell.
export function runCheck(
	command: string,
	cwd: string,
	env: Env,
	o: CheckOptions = {}
): Promise<CheckResult> {
	return new Promise((done) => {
		const child = spawn('sh', ['-c', command], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
		let output = '';
		const keep = (chunk: Buffer) => {
			output += chunk.toString();
		};
		child.stdout.on('data', keep);
		child.stderr.on('data', keep);
		child.on('error', (fault) =>
			done({ ok: false, tail: `sh could not start: ${fault.message}`, broken: true })
		);
		child.on('close', (code) => {
			const ok = code === 0;
			const saved = o.save !== undefined && saveOutput(cwd, o.save, ok ? null : output);
			if (ok) {
				const tail = o.green === true ? gateReport(output, o.gate, readIn(cwd)).report : '';
				done({ ok: true, tail });
				return;
			}
			const file = saved ? o.save : undefined;
			const red = gateReport(output, o.gate, readIn(cwd), file);
			done({
				ok: false,
				tail: red.report,
				excerpt: red.excerpt,
				fingerprint: red.fingerprint,
				failing: red.failing,
				...(file === undefined ? {} : { saved: file }),
				...(red.cut ? { cut: true as const } : {}),
				...(code !== null && COULD_NOT_RUN.has(code) ? { broken: true as const } : {})
			});
		});
	});
}
