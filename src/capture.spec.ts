import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { capturing, DEFAULT_VIEWPORTS, findBrowser, type Shot } from './capture.js';

// why a shot was not taken; empty when it was
const whyOf = (shot: Shot): string => ('why' in shot ? shot.why : '');

describe('findBrowser', () => {
	const PATH = ['/a', '/b'].join(':');
	const having =
		(...paths: string[]) =>
		(path: string) =>
			paths.includes(path);

	it('prefers CHROME_PATH over all else', () => {
		const found = findBrowser(
			{ CHROME_PATH: '/opt/chrome', PATH },
			'darwin',
			having('/a/google-chrome')
		);
		expect(found).toBe('/opt/chrome');
	});

	it('takes the first name on the PATH, in its order of names', () => {
		expect(findBrowser({ PATH }, 'linux', having('/a/chromium', '/b/google-chrome'))).toBe(
			'/b/google-chrome'
		);
		expect(findBrowser({ PATH }, 'linux', having('/b/chromium-browser', '/a/microsoft-edge'))).toBe(
			'/b/chromium-browser'
		);
	});

	it("falls back to Chrome's place on macOS only", () => {
		const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
		expect(findBrowser({ PATH }, 'darwin', having(mac))).toBe(mac);
		expect(findBrowser({ PATH }, 'linux', having(mac))).toBeNull();
	});

	it('finds none', () => {
		expect(findBrowser({ PATH }, 'darwin', having())).toBeNull();
		expect(findBrowser({}, 'linux', having('google-chrome'))).toBeNull();
	});
});

describe('capturing', () => {
	let dir: string;
	let folder: string;
	let log: string;
	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), 'nightjar-capture-spec-'));
		folder = join(dir, 'evidence');
		log = join(dir, 'args.log');
	});
	afterEach(() => rmSync(dir, { recursive: true, force: true }));

	// A browser that logs each argument and acts on the URL, its last: /hang never ends, /stream* never ends under
	// --virtual-time-budget only (/stream-slow takes 6 seconds without it), /fail exits 3, /blank writes nothing.
	// A hang is a helper process, its pid logged.
	const browser = () => {
		const path = join(dir, 'browser');
		writeFileSync(
			path,
			`#!/bin/sh
for arg in "$@"; do
	printf '%s\\n' "$arg" >> '${log}'
	case "$arg" in
		--screenshot=*) shot="\${arg#--screenshot=}" ;;
		--virtual-time-budget=*) budget=1 ;;
	esac
	url="$arg"
done
printf '==\\n' >> '${log}'
hang() { sleep 30 & echo "$!" >> '${join(dir, 'pids')}'; wait; }
case "$url" in
	*/hang) hang ;;
	*/stream-slow) if [ -n "$budget" ]; then hang; else sleep 6; fi ;;
	*/stream*) if [ -n "$budget" ]; then hang; fi ;;
	*/fail) echo 'it broke' >&2; exit 3 ;;
	*/blank) exit 0 ;;
esac
printf 'PNG' > "$shot"
`,
			{ mode: 0o755 }
		);
		return path;
	};

	const alive = (pid: number) => {
		try {
			process.kill(pid, 0);
			return true;
		} catch {
			return false;
		}
	};
	const helpers = () => readFileSync(join(dir, 'pids'), 'utf8').trim().split('\n').map(Number);

	// each run's URL path and how it had the browser wait
	const waits = () =>
		runs().map((run) => [
			new URL(run.at(-1) ?? '').pathname,
			...run.filter((arg) => /^--(virtual-time-budget|timeout)=/.test(arg))
		]);

	const runs = () =>
		readFileSync(log, 'utf8')
			.split('==\n')
			.filter((run) => run !== '')
			.map((run) => run.trimEnd().split('\n'));

	it('runs the browser once per page and viewport, on 127.0.0.1 and the port', async () => {
		const shots = await capturing({ asRoot: false })({
			browser: browser(),
			port: 4321,
			paths: ['/', '/settings?tab=a'],
			viewports: DEFAULT_VIEWPORTS,
			folder
		});
		expect(shots).toEqual([
			{ path: '/', viewport: 'desktop', file: join(folder, '1-desktop.png') },
			{ path: '/', viewport: 'phone', file: join(folder, '1-phone.png') },
			{ path: '/settings?tab=a', viewport: 'desktop', file: join(folder, '2-desktop.png') },
			{ path: '/settings?tab=a', viewport: 'phone', file: join(folder, '2-phone.png') }
		]);
		const [first, ...rest] = runs();
		expect(rest).toHaveLength(3);
		expect(first?.slice(0, 6)).toEqual([
			'--headless',
			`--screenshot=${join(folder, '1-desktop.png')}`,
			'--window-size=1280,800',
			'--hide-scrollbars',
			'--virtual-time-budget=5000',
			'--no-first-run'
		]);
		const profile = first?.[6]?.replace(/^--user-data-dir=/, '') ?? '';
		expect(first?.[6]).toMatch(/^--user-data-dir=/);
		expect(existsSync(profile)).toBe(false);
		expect(first).not.toContain('--no-sandbox');
		expect(first?.at(-1)).toBe('http://127.0.0.1:4321/');
		expect(rest[0]).toContain('--window-size=390,844');
		expect(rest.map((run) => run.at(-1))).toEqual([
			'http://127.0.0.1:4321/',
			'http://127.0.0.1:4321/settings?tab=a',
			'http://127.0.0.1:4321/settings?tab=a'
		]);
		expect(readFileSync(join(folder, '2-phone.png'), 'utf8')).toBe('PNG');
	});

	it('adds --no-sandbox when it runs as root', async () => {
		await capturing({ asRoot: true })({
			browser: browser(),
			port: 4321,
			paths: ['/'],
			viewports: [{ name: 'desktop', width: 1280, height: 800 }],
			folder
		});
		expect(runs()[0]).toContain('--no-sandbox');
	});

	it('gives a reason for a page that hangs, fails or writes nothing, and still takes the rest', async () => {
		// long enough for a shell to start on a machine busy with the whole check; only /hang waits it out
		const shots = await capturing({ timeoutMs: 5000, asRoot: false })({
			browser: browser(),
			port: 4321,
			paths: ['/hang', '/fail', '/blank', '/ok'],
			viewports: [{ name: 'desktop', width: 1280, height: 800 }],
			folder
		});
		expect(shots.map((shot) => shot.path)).toEqual(['/hang', '/fail', '/blank', '/ok']);
		const [hang, fail, blank, ok] = shots.map(whyOf);
		expect(hang).toContain('more than 5 seconds');
		expect(fail).toMatch(/exited with code 3\nit broke/);
		expect(blank).toBe('the browser wrote no screenshot');
		expect(ok).toBe('');
		expect(shots[3]).toEqual({
			path: '/ok',
			viewport: 'desktop',
			file: join(folder, '4-desktop.png')
		});
	});

	it('takes a page that hangs under the virtual time budget without it, and the pages after it that way first', async () => {
		const request = {
			browser: browser(),
			port: 4321,
			paths: ['/ok', '/stream', '/stream-too'],
			viewports: [{ name: 'desktop', width: 1280, height: 800 }],
			folder
		};
		const take = capturing({ firstTryMs: 5000, asRoot: false });
		const shots = await take(request);
		expect(shots.map(whyOf)).toEqual(['', '', '']);
		expect(readFileSync(join(folder, '2-desktop.png'), 'utf8')).toBe('PNG');
		expect(waits()).toEqual([
			['/ok', '--virtual-time-budget=5000'],
			['/stream', '--virtual-time-budget=5000'],
			['/stream', '--timeout=5000'],
			['/stream-too', '--timeout=5000']
		]);
		await expect.poll(() => helpers().filter(alive)).toEqual([]);

		// the next capture starts with the virtual time budget again
		rmSync(log);
		await take({ ...request, paths: ['/ok'] });
		expect(waits()).toEqual([['/ok', '--virtual-time-budget=5000']]);
	});

	it('gives a slow page without the virtual time budget as long when that way goes first', async () => {
		const shots = await capturing({ firstTryMs: 5000, asRoot: false })({
			browser: browser(),
			port: 4321,
			paths: ['/stream', '/stream-slow'],
			viewports: [{ name: 'desktop', width: 1280, height: 800 }],
			folder
		});
		expect(shots.map(whyOf)).toEqual(['', '']);
		expect(waits().at(-1)).toEqual(['/stream-slow', '--timeout=5000']);
	});

	it('gives a page that hangs both ways one limit over the two tries, and takes the rest', async () => {
		const started = Date.now();
		const shots = await capturing({ firstTryMs: 5000, timeoutMs: 10_000, asRoot: false })({
			browser: browser(),
			port: 4321,
			paths: ['/hang', '/ok'],
			viewports: [{ name: 'desktop', width: 1280, height: 800 }],
			folder
		});
		// a second try with a whole limit of its own would take 15 seconds
		expect(Date.now() - started).toBeLessThan(14_000);
		expect(shots.map(whyOf)).toEqual(['the page took more than 10 seconds', '']);
		expect(waits()).toEqual([
			['/hang', '--virtual-time-budget=5000'],
			['/hang', '--timeout=5000'],
			['/ok', '--virtual-time-budget=5000']
		]);
		expect(helpers()).toHaveLength(2);
		await expect.poll(() => helpers().filter(alive)).toEqual([]);
	});

	it('empties the folder first, and says so for each shot when there is no browser', async () => {
		mkdirSync(folder);
		writeFileSync(join(folder, 'old.png'), 'PNG');
		const shots = await capturing()({
			browser: null,
			port: 4321,
			paths: ['/'],
			viewports: DEFAULT_VIEWPORTS,
			folder
		});
		expect(shots.map((shot) => `${shot.path} ${shot.viewport}`)).toEqual(['/ desktop', '/ phone']);
		for (const shot of shots) expect(whyOf(shot)).toContain('CHROME_PATH');
		expect(existsSync(join(folder, 'old.png'))).toBe(false);
	});

	it('says why when the browser cannot start', async () => {
		const shots = await capturing({ asRoot: false })({
			browser: join(dir, 'no-such-browser'),
			port: 4321,
			paths: ['/'],
			viewports: [{ name: 'desktop', width: 1280, height: 800 }],
			folder
		});
		expect(shots).toHaveLength(1);
		expect(shots.map(whyOf)[0]).toContain('the browser could not start: ');
	});

	it('never opens a path that could leave the served app', async () => {
		const shots = await capturing({ asRoot: false })({
			browser: browser(),
			port: 4321,
			paths: ['//evil.example', 'http://evil.example/'],
			viewports: [{ name: 'desktop', width: 1280, height: 800 }],
			folder
		});
		expect(shots.every((shot) => 'why' in shot)).toBe(true);
		expect(existsSync(log)).toBe(false);
	});
});
