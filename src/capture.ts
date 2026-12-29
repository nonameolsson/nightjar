// Evidence: screenshots of the app a Workflow's serve runs, taken with the machine's own Chrome or Chromium, headless.
import { spawn } from 'node:child_process';
import { accessSync, constants, mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import type { Env } from './git.js';

export interface Viewport {
	readonly name: string;
	readonly width: number;
	readonly height: number;
}

export const DEFAULT_VIEWPORTS: readonly Viewport[] = [
	{ name: 'desktop', width: 1280, height: 800 },
	{ name: 'phone', width: 390, height: 844 }
];

// A path on the served app: one leading /, never //, which a browser reads as another host, and no whitespace.
export const PAGE_PATH = /^\/(?!\/)\S*$/;

// One page at one viewport: the PNG it wrote, or why there is none.
export type Shot =
	| { readonly path: string; readonly viewport: string; readonly file: string }
	| { readonly path: string; readonly viewport: string; readonly why: string };

export interface CaptureRequest {
	// the browser findBrowser found; null when there is none
	readonly browser: string | null;
	// the port serve listens on, on 127.0.0.1
	readonly port: number;
	readonly paths: readonly string[];
	readonly viewports: readonly Viewport[];
	// emptied first, then given one <index>-<viewport>.png per page and viewport
	readonly folder: string;
}

export type Capture = (request: CaptureRequest) => Promise<readonly Shot[]>;

const NAMES = [
	'google-chrome',
	'google-chrome-stable',
	'chromium',
	'chromium-browser',
	'microsoft-edge'
];
const MAC_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export const executable = (path: string): boolean => {
	try {
		accessSync(path, constants.X_OK);
		return statSync(path).isFile();
	} catch {
		return false;
	}
};

// CHROME_PATH, else the first browser name found on the PATH, else Chrome's usual place on macOS; null when none is.
export function findBrowser(
	env: Env,
	platform: NodeJS.Platform = process.platform,
	exists: (path: string) => boolean = executable
): string | null {
	const named = env.CHROME_PATH?.trim();
	if (named) return named;
	const dirs = (env.PATH ?? '').split(delimiter).filter((dir) => dir !== '');
	for (const name of NAMES) {
		for (const dir of dirs) {
			const path = join(dir, name);
			if (exists(path)) return path;
		}
	}
	if (platform === 'darwin' && exists(MAC_CHROME)) return MAC_CHROME;
	return null;
}

export const SHOT_MS = 30_000;
const FIRST_TRY_MS = 10_000;
const TAIL = 500;

// The two ways Chrome waits for a page to draw. The virtual time budget lets a page that draws itself after a
// fetch finish, but under it Chrome writes no screenshot of a page that keeps a request open, as an event stream does.
const VIRTUAL_TIME = '--virtual-time-budget=5000';
const REAL_TIME = '--timeout=5000';

export const NO_BROWSER = 'no Chrome or Chromium found; set CHROME_PATH';

export interface CaptureOptions {
	// how long one screenshot may take, over both tries, before its process group is killed
	readonly timeoutMs?: number;
	// how much of that the try with the virtual time budget may take; the try without it has the rest
	readonly firstTryMs?: number;
	// Chrome refuses to run as root without --no-sandbox
	readonly asRoot?: boolean;
}

export function capturing(options: CaptureOptions = {}): Capture {
	const timeoutMs = options.timeoutMs ?? SHOT_MS;
	const firstTryMs = options.firstTryMs ?? FIRST_TRY_MS;
	const asRoot = options.asRoot ?? process.getuid?.() === 0;
	return async ({ browser, port, paths, viewports, folder }) => {
		rmSync(folder, { recursive: true, force: true });
		mkdirSync(folder, { recursive: true });
		const shots: Shot[] = [];
		// which way goes first; turns once a page needs the second, so the pages after it do not wait out the first
		let ways: Ways = [VIRTUAL_TIME, REAL_TIME];
		for (const [index, path] of paths.entries()) {
			for (const viewport of viewports) {
				const file = join(folder, `${String(index + 1)}-${viewport.name}.png`);
				const said = (why: string): Shot => ({ path, viewport: viewport.name, why });
				if (browser === null) shots.push(said(NO_BROWSER));
				else if (!PAGE_PATH.test(path)) shots.push(said(`${path} is not a path on the served app`));
				else {
					const url = `http://127.0.0.1:${String(port)}${path}`;
					const target = { browser, url, viewport, file, asRoot };
					const { why, way } = await shoot(target, ways, firstTryMs, timeoutMs);
					if (why === null && way === REAL_TIME) ways = [REAL_TIME, VIRTUAL_TIME];
					shots.push(why === null ? { path, viewport: viewport.name, file } : said(why));
				}
			}
		}
		return shots;
	};
}

export const capture: Capture = capturing();

const written = (file: string): boolean => {
	try {
		return statSync(file).size > 0;
	} catch {
		return false;
	}
};

// Kills the browser's whole process group, as Chrome starts helpers of its own.
const killGroup = (pid: number | undefined) => {
	if (pid === undefined) return;
	try {
		process.kill(-pid, 'SIGKILL');
	} catch {
		// the group has ended
	}
};

interface Ended {
	readonly code: number | null;
	readonly signal: string | null;
	// why it could not start; empty when it did
	readonly fault: string;
	readonly timedOut: boolean;
	// the last TAIL characters it wrote
	readonly output: string;
}

// In its own process group, killed whole at the deadline.
const runBrowser = (browser: string, args: readonly string[], timeoutMs: number) =>
	new Promise<Ended>((done) => {
		let output = '';
		let timedOut = false;
		let code: number | null = null;
		let signal: string | null = null;
		let settled = false;
		const child = spawn(browser, args, { stdio: ['ignore', 'pipe', 'pipe'], detached: true });
		const timer = setTimeout(() => {
			timedOut = true;
			killGroup(child.pid);
		}, timeoutMs);
		const settle = (fault: string) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			done({ code, signal, fault, timedOut, output });
		};
		const keep = (chunk: Buffer) => {
			output = (output + chunk.toString()).slice(-TAIL);
		};
		child.stdout.on('data', keep);
		child.stderr.on('data', keep);
		child.once('exit', (exitCode, exitSignal) => {
			code = exitCode;
			signal = exitSignal;
			// its helpers may still hold the output open
			killGroup(child.pid);
		});
		child.once('error', (fault) => settle(fault.message));
		child.once('close', () => settle(''));
	});

interface Target {
	readonly browser: string;
	readonly url: string;
	readonly viewport: Viewport;
	readonly file: string;
	readonly asRoot: boolean;
}

type Ways = readonly [string, string];

// Runs the browser once, waiting that way, in a profile of its own.
async function runOnce(target: Target, way: string, timeoutMs: number): Promise<Ended> {
	const { browser, url, viewport, file, asRoot } = target;
	const profile = mkdtempSync(join(tmpdir(), 'nightjar-capture-'));
	try {
		const args = [
			'--headless',
			`--screenshot=${file}`,
			`--window-size=${String(viewport.width)},${String(viewport.height)}`,
			'--hide-scrollbars',
			way,
			'--no-first-run',
			`--user-data-dir=${profile}`,
			...(asRoot ? ['--no-sandbox'] : []),
			url
		];
		return await runBrowser(browser, args, timeoutMs);
	} finally {
		rmSync(profile, { recursive: true, force: true });
	}
}

// Tries the first way, then the second in the time left when the first reaches its limit with no file written.
// The virtual time budget has the short limit and the other way the rest, whichever goes first, so a page is not
// lost to the pages before it. why is null when a PNG that is not empty was written; way is the one tried last.
async function shoot(
	target: Target,
	[first, second]: Ways,
	firstTryMs: number,
	timeoutMs: number
): Promise<{ readonly why: string | null; readonly way: string }> {
	const started = Date.now();
	const shortMs = Math.min(firstTryMs, timeoutMs);
	const firstMs = first === VIRTUAL_TIME ? shortMs : timeoutMs - shortMs;
	let way = first;
	let ended = await runOnce(target, way, firstMs);
	const left = timeoutMs - (Date.now() - started);
	if (!written(target.file) && ended.timedOut && firstMs < timeoutMs && left > 0) {
		way = second;
		ended = await runOnce(target, way, left);
	}
	return { why: written(target.file) ? null : whyNot(ended, timeoutMs), way };
}

function whyNot(ended: Ended, timeoutMs: number): string {
	const tail = ended.output.trim() ? `\n${ended.output.trim()}` : '';
	if (ended.fault) return `the browser could not start: ${ended.fault}`;
	if (ended.timedOut) return `the page took more than ${String(timeoutMs / 1000)} seconds${tail}`;
	if (ended.code !== 0) {
		const how =
			ended.code === null
				? `was ended by ${ended.signal ?? 'a signal'}`
				: `exited with code ${String(ended.code)}`;
		return `the browser ${how}${tail}`;
	}
	return `the browser wrote no screenshot${tail}`;
}
