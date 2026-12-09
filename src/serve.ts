// A Workflow's serve command: started in the background for its Steps, stopped after them.
import { spawn } from 'node:child_process';
import { connect } from 'node:net';
import { DEFAULT_SERVE_READY_SECONDS } from './config.js';
import type { Env } from './git.js';

export type Served =
	{ readonly ok: true; stop(): Promise<void> } | { readonly ok: false; readonly tail: string };

// `port` is the one the command listens on; null waits for nothing.
export type Serve = (
	command: string,
	cwd: string,
	env: Env,
	port: number | null
) => Promise<Served>;

const TAIL = 2000;
const READY_MS = DEFAULT_SERVE_READY_SECONDS * 1000;
// how long a stopped command gets to end before it is killed
const STOP_MS = 5000;

const listening = (port: number) =>
	new Promise<boolean>((done) => {
		const socket = connect({ port, host: '127.0.0.1' });
		socket.once('connect', () => {
			socket.destroy();
			done(true);
		});
		socket.once('error', () => done(false));
	});

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

// `readyMs`: how long the command may take to answer on `port` (factory.json's serveReadySeconds), else READY_MS.
export const startServe = async (
	command: string,
	cwd: string,
	env: Env,
	port: number | null,
	readyMs: number = READY_MS
): Promise<Served> => {
	// its own process group, so stopping it also ends what it started
	const child = spawn('sh', ['-c', command], {
		cwd,
		env,
		stdio: ['ignore', 'pipe', 'pipe'],
		detached: true
	});
	let output = '';
	const keep = (chunk: Buffer) => {
		output = (output + chunk.toString()).slice(-TAIL);
	};
	child.stdout.on('data', keep);
	child.stderr.on('data', keep);
	let exited: number | null | undefined;
	let failed = '';
	child.once('exit', (code) => {
		exited = code;
	});
	child.once('error', (fault) => {
		failed = `sh could not start: ${fault.message}`;
	});
	// The shell can exit before what it started does, so stop waits for the whole group to be gone.
	const stop = async () => {
		const pid = child.pid;
		if (pid === undefined) return;
		const gone = () => {
			try {
				process.kill(-pid, 0);
				return false;
			} catch {
				return true;
			}
		};
		try {
			process.kill(-pid, 'SIGTERM');
		} catch {
			return;
		}
		for (let waited = 0; !gone(); waited += 50) {
			if (waited === STOP_MS) {
				try {
					process.kill(-pid, 'SIGKILL');
				} catch {
					// it ended just now
				}
			}
			await pause(50);
		}
	};
	const deadline = Date.now() + readyMs;
	while (port !== null && !(await listening(port))) {
		if (failed !== '' || exited !== undefined || Date.now() > deadline) {
			await stop();
			const why =
				failed ||
				(exited === undefined
					? `nothing listened on port ${String(port)} in ${String(readyMs / 1000)}s (serveReadySeconds)`
					: `it exited with code ${String(exited)}`);
			return { ok: false, tail: `${why}${output.trim() ? `\n${output.trim()}` : ''}` };
		}
		await pause(200);
	}
	return { ok: true, stop };
};
