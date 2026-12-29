// Never through a shell, so no title or branch name is ever parsed as shell text.
import { execFile } from 'node:child_process';

export type Env = Readonly<Record<string, string | undefined>>;

export interface Run {
	readonly ok: boolean;
	readonly out: string;
	// What the command wrote to stderr; when it failed and wrote nothing there, why it failed: its output passed the limit, a signal killed it, or the code it exited with.
	readonly err: string;
	// true when the command itself is not on the PATH
	readonly missing: boolean;
	// the code a failed command exited with, for one whose codes mean different things, such as `git merge-tree`
	readonly code?: number;
}

// The most output `run` holds from one command before it stops it.
export const OUTPUT_LIMIT = 16 * 1024 * 1024;

export interface RunOptions {
	// more output than `OUTPUT_LIMIT`, for a command whose output grows with the repo, such as a list of its files
	readonly maxBuffer?: number;
	// what the command reads on stdin, for one that reads its input there, such as `git mktree`
	readonly input?: string;
	// how long the command may take before it is killed and counts as failed; without it, as long as it likes
	readonly timeoutMs?: number;
}

export function run(
	command: string,
	args: readonly string[],
	cwd: string,
	env: Env,
	options: RunOptions = {}
): Promise<Run> {
	const maxBuffer = options.maxBuffer ?? OUTPUT_LIMIT;
	const { timeoutMs } = options;
	// SIGKILL, as a command that hangs may not heed SIGTERM either
	const patience =
		timeoutMs === undefined ? {} : { timeout: timeoutMs, killSignal: 'SIGKILL' as const };
	return new Promise((done) => {
		const child = execFile(
			command,
			args,
			{ cwd, env, maxBuffer, ...patience },
			(fault, out, err) => {
				const missing = fault?.code === 'ENOENT';
				const said =
					fault === null || missing || err.trim() !== '' ? err : silentFault(fault, maxBuffer);
				const code = typeof fault?.code === 'number' ? { code: fault.code } : {};
				done({ ok: fault === null, out, err: said, missing, ...code });
			}
		);
		if (options.input !== undefined) {
			// a command that ends before it reads all of it closes the pipe, which the callback reports
			child.stdin?.on('error', () => undefined);
			child.stdin?.end(options.input);
		}
	});
}

// Why a command that wrote nothing to stderr failed.
function silentFault(
	fault: Error & { code?: unknown; signal?: unknown },
	maxBuffer: number
): string {
	if (fault.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER')
		return `its output passed ${bytes(maxBuffer)}, so it was stopped`;
	if (typeof fault.signal === 'string') return `it was killed by ${fault.signal}`;
	if (typeof fault.code === 'number')
		return `it exited with code ${String(fault.code)} and wrote nothing`;
	return fault.message;
}

const bytes = (n: number): string =>
	n % (1024 * 1024) === 0 ? `${String(n / (1024 * 1024))} MB` : `${String(n)} bytes`;

export const firstLine = (text: string): string => text.trim().split('\n')[0] ?? '';

// Why a `git push` failed: the line that names a rejected ref, else the first line that is
// neither the `To <remote>` header nor a hint; with no such line, the first line.
export function pushFault(err: string): string {
	const lines = err
		.trim()
		.split('\n')
		.map((l) => l.trim().replace(/\s+/g, ' '));
	return (
		lines.find((l) => l.startsWith('! ')) ??
		lines.find((l) => l !== '' && !l.startsWith('To ') && !l.startsWith('hint:')) ??
		lines[0] ??
		''
	);
}
