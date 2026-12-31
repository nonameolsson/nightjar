// The watch of .factory/ that `nightjar ui` and `watchRun` share, over a temporary folder and real timers.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { watchFactory, type FactoryWatch, type LookFor } from './factory-watch.js';

const roots: string[] = [];
const watches: FactoryWatch[] = [];
afterEach(() => {
	for (const w of watches.splice(0)) w.close();
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

function repo(withFactory: boolean): string {
	const root = mkdtempSync(join(tmpdir(), 'nightjar-watch-'));
	roots.push(root);
	if (withFactory) mkdirSync(join(root, '.factory'));
	return root;
}

// A Claude login's folder of the spec's own, made or not yet; `XDG_CONFIG_HOME` keeps the person's own config.json, which may pick a profile, out of it.
function login(made: boolean): { readonly folder: string; readonly env: Record<string, string> } {
	const home = mkdtempSync(join(tmpdir(), 'nightjar-watch-login-'));
	roots.push(home);
	const folder = join(home, 'claude');
	if (made) mkdirSync(folder);
	return { folder, env: { CLAUDE_CONFIG_DIR: folder, XDG_CONFIG_HOME: home } };
}

// `count` is every look, `files` those a file event brought.
function watching(root: string, env: Record<string, string> = login(true).env) {
	const looks = { count: 0, files: 0 };
	const look = (why: LookFor) => {
		looks.count += 1;
		if (why === 'file') looks.files += 1;
	};
	const watch = watchFactory(root, look, env);
	watches.push(watch);
	return { looks, watch };
}

// How long a file look may take: macOS brings an event late under load. A look says what brought it, so a long wait never takes a slow look for the file watch.
const LATE = { timeout: 15_000, interval: 500 };

// Writes again and again until `check` passes. The system never tells of a write made before a file watch is live, and nothing says when it is: under load that takes longer than any pause a spec could make.
const writeUntil = (write: () => void, check: () => void) =>
	vi.waitFor(() => {
		try {
			check();
		} catch (error) {
			write();
			throw error;
		}
	}, LATE);

describe('watchFactory', () => {
	it('does not look at the start; the caller does', () => {
		const { looks } = watching(repo(true));
		expect(looks.count).toBe(0);
	});

	it('looks for a write to a file in .factory/', async () => {
		const root = repo(true);
		const { looks } = watching(root);
		await writeUntil(
			() => writeFileSync(join(root, '.factory', 'status.json'), '1'),
			() => expect(looks.files).toBeGreaterThan(0)
		);
	}, 20_000);

	it('says whether a file or the slow look brought it, as the slow look may find nothing new', async () => {
		const root = repo(true);
		const whys: string[] = [];
		watches.push(watchFactory(root, (why) => whys.push(why), login(true).env));
		await vi.waitFor(() => expect(whys).toContain('slow'), { timeout: 4000 });
		await sleep(100);
		whys.length = 0;
		await writeUntil(
			() => writeFileSync(join(root, '.factory', 'status.json'), '1'),
			() => expect(whys).toContain('file')
		);
	}, 25_000);

	it('looks for a write to a file in a folder under .factory/', async () => {
		const root = repo(true);
		mkdirSync(join(root, '.factory', 'logs'));
		const { looks } = watching(root);
		await writeUntil(
			() => writeFileSync(join(root, '.factory', 'logs', 's1.jsonl'), '1'),
			() => expect(looks.files).toBeGreaterThan(0)
		);
	}, 20_000);

	it('looks every two seconds with no file change, and starts the file watch once .factory/ appears', async () => {
		const root = repo(false);
		const { looks } = watching(root);
		await vi.waitFor(() => expect(looks.count).toBe(1), { timeout: 4000 });
		mkdirSync(join(root, '.factory'));
		// the slow look starts the watch, so the file watch sees a write after it
		await vi.waitFor(() => expect(looks.count).toBeGreaterThanOrEqual(2), { timeout: 4000 });
		await sleep(100);
		const before = looks.files;
		await writeUntil(
			() => writeFileSync(join(root, '.factory', 'status.json'), '1'),
			() => expect(looks.files).toBeGreaterThan(before)
		);
	}, 30_000);

	describe("the Claude login's Pause file", () => {
		const PAUSE = 'nightjar-pause.json';

		// each of these repos has no .factory/, whose own late events would bring looks that say nothing of the Pause file
		it('looks for the Pause file being written, and again for it being removed', async () => {
			const { folder, env } = login(true);
			const { looks } = watching(repo(false), env);
			await writeUntil(
				() => writeFileSync(join(folder, PAUSE), '{}'),
				() => expect(looks.files).toBeGreaterThan(0)
			);
			// the watch is live now, so the one removal is not lost
			await sleep(200);
			const before = looks.files;
			rmSync(join(folder, PAUSE));
			await vi.waitFor(() => expect(looks.files).toBeGreaterThan(before), LATE);
		}, 35_000);

		it('looks for the Pause file of any login of the Login pool being written', async () => {
			const home = mkdtempSync(join(tmpdir(), 'nightjar-watch-pool-'));
			roots.push(home);
			for (const folder of ['nightjar', '.claude-work', '.claude-home'])
				mkdirSync(join(home, folder));
			writeFileSync(
				join(home, 'nightjar', 'config.json'),
				JSON.stringify({ profiles: ['work', 'home'] })
			);
			const { looks } = watching(repo(false), { HOME: home, XDG_CONFIG_HOME: home });
			for (const folder of ['.claude-work', '.claude-home']) {
				const before = looks.files;
				await writeUntil(
					() => writeFileSync(join(home, folder, PAUSE), '{}'),
					() => expect(looks.files).toBeGreaterThan(before)
				);
				await sleep(200);
			}
		}, 35_000);

		it('brings no look for another file in the login folder, which holds much besides the Pause', async () => {
			const { folder, env } = login(true);
			const { looks } = watching(repo(false), env);
			await sleep(300);
			writeFileSync(join(folder, 'settings.json'), '{}');
			writeFileSync(join(folder, 'history.jsonl'), '1');
			await sleep(1500);
			expect(looks.files).toBe(0);
		});

		it('starts watching the login folder once it appears, by the slow look', async () => {
			const { folder, env } = login(false);
			const { looks } = watching(repo(false), env);
			await vi.waitFor(() => expect(looks.count).toBe(1), { timeout: 4000 });
			mkdirSync(folder);
			// the next slow look starts the watch, so the file watch sees a write after it
			await vi.waitFor(() => expect(looks.count).toBeGreaterThanOrEqual(2), { timeout: 4000 });
			await sleep(100);
			const before = looks.files;
			await writeUntil(
				() => writeFileSync(join(folder, PAUSE), '{}'),
				() => expect(looks.files).toBeGreaterThan(before)
			);
		}, 30_000);
	});

	it('looks no more after close, for a file change or the slow look, and closes twice without a fault', async () => {
		const root = repo(true);
		const { looks, watch } = watching(root);
		watch.close();
		writeFileSync(join(root, '.factory', 'status.json'), '1');
		await sleep(2400);
		expect(looks.count).toBe(0);
		expect(() => watch.close()).not.toThrow();
	}, 10_000);
});
