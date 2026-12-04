// The watch of .factory/ that `nightjar ui` and `watchRun` share, over a temporary folder and real timers.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { watchFactory, type FactoryWatch } from './factory-watch.js';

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

function watching(root: string) {
	const looks = { count: 0 };
	const watch = watchFactory(root, () => (looks.count += 1));
	watches.push(watch);
	return { looks, watch };
}

describe('watchFactory', () => {
	it('does not look at the start; the caller does', () => {
		const { looks } = watching(repo(true));
		expect(looks.count).toBe(0);
	});

	it('looks within a second of a write to a file in .factory/', async () => {
		const root = repo(true);
		const { looks } = watching(root);
		// a file watch takes a moment to be ready; a write before then is left to the slow look
		await sleep(300);
		writeFileSync(join(root, '.factory', 'status.json'), '1');
		await vi.waitFor(() => expect(looks.count).toBeGreaterThan(0), { timeout: 1000 });
	});

	it('looks within a second of a write to a file in a folder under .factory/', async () => {
		const root = repo(true);
		mkdirSync(join(root, '.factory', 'logs'));
		const { looks } = watching(root);
		await sleep(300);
		writeFileSync(join(root, '.factory', 'logs', 's1.jsonl'), '1');
		await vi.waitFor(() => expect(looks.count).toBeGreaterThan(0), { timeout: 1000 });
	});

	it('looks every two seconds with no file change, and starts the file watch once .factory/ appears', async () => {
		const root = repo(false);
		const { looks } = watching(root);
		await vi.waitFor(() => expect(looks.count).toBe(1), { timeout: 4000 });
		mkdirSync(join(root, '.factory'));
		// the slow look starts the watch, so a write after it is seen well before the next slow look
		await vi.waitFor(() => expect(looks.count).toBeGreaterThanOrEqual(2), { timeout: 4000 });
		await sleep(100);
		const before = looks.count;
		writeFileSync(join(root, '.factory', 'status.json'), '1');
		await vi.waitFor(() => expect(looks.count).toBeGreaterThan(before), { timeout: 1000 });
	}, 15_000);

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
