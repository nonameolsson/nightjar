// The `merge-order` scenario of the dev page. The script runs in this process with a stand-in for the server it starts, so no port opens, and the page is drawn from what the script gave that server.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type * as Ui from '../src/ui.js';
import { readFactory } from '../src/status-reader.js';
import { NO_LINKS } from '../src/ui-links.js';
import { pullsView, watchPulls } from '../src/ui-pulls.js';
import { renderPanels } from '../src/ui.js';

type Served = Parameters<typeof Ui.startUi>[0];
const served = vi.hoisted((): { by?: Served } => ({}));
vi.mock('../src/ui.js', async (importOriginal) => ({
	...(await importOriginal<typeof Ui>()),
	startUi: (o: Served) => {
		served.by = o;
		return Promise.resolve({
			port: 0,
			trackerRead: () => Promise.resolve(),
			close: () => Promise.resolve()
		});
	}
}));

describe('the merge-order scenario of the dev page', () => {
	let doc: Window['document'];
	const argv = process.argv;
	const temp = mkdtempSync(join(tmpdir(), 'nightjar-merge-order-scenario-'));
	beforeAll(async () => {
		// the script keeps its mock files under the temp dir, and runs itself again under a watcher unless told it is watched
		vi.stubEnv('TMPDIR', temp);
		vi.stubEnv('NIGHTJAR_UI_DEV_WATCHED', '1');
		// the script's clock, which its made-up history measures back from
		vi.stubEnv('NIGHTJAR_UI_NOW', '2026-11-02T09:30:00Z');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		process.argv = [argv[0] ?? 'node', 'ui-dev.ts', 'merge-order'];
		await import('./ui-dev.js');
		const o = served.by;
		if (o?.codeHost === undefined || o.tracker === undefined || o.now === undefined)
			throw new Error('nothing to read');
		const { codeHost, tracker, now } = o;
		const testMerges = o.testMergesIn?.(o.root);
		const last = await tracker([], []);
		const watch = watchPulls({
			root: o.root,
			codeHost,
			onLists: () => new Set(Array.from({ length: 999 }, (_, i) => String(i + 1))),
			...(testMerges === undefined ? {} : { testMerges }),
			changed: () => {},
			every: () => () => {},
			now
		});
		await watch.looking();
		watch.stop();
		const view = readFactory(o.root, { now, alive: () => true });
		const code = pullsView(o.root, watch.known(), now());
		doc = new Window({ url: 'http://127.0.0.1/' }).document;
		doc.write(renderPanels(o.root, view, NO_LINKS, { last, fault: null }, true, undefined, code));
	}, 60_000);
	afterAll(() => {
		process.argv = argv;
		vi.unstubAllEnvs();
		vi.restoreAllMocks();
		rmSync(temp, { recursive: true, force: true });
	});

	const text = (selector: string) => doc.querySelector(selector)?.textContent ?? '';
	const steps = (id: string) =>
		[...doc.querySelectorAll(`[data-drawer="${id}"] .dname`)].map((s) => s.textContent.trim());
	const RESOLVES = 'Nightjar resolves the conflict once pull request #298 is merged';

	it('has a handed-back draft that conflicts in Your move for its Review alone, as Nightjar resolves the conflict', () => {
		expect(doc.querySelector('.yrow[data-id="573"]')?.getAttribute('data-cause')).toBe('review');
		expect(steps('573')).toHaveLength(2);
		expect(steps('573').join()).not.toContain('conflict');
		expect(text('[data-drawer="573"]')).toContain(RESOLVES);
		expect(text('.mat[data-state="pull"] [data-waits-for="298"].meta')).not.toBe('');
		expect(
			[...doc.querySelectorAll('.mat[data-state="pull"] .meta')].map((m) => m.textContent)
		).toContain(RESOLVES);
	});

	it('has one whose check failed, where the conflict is still a step', () => {
		expect(steps('574').filter((s) => s.startsWith('Merge the base branch in'))).toHaveLength(1);
		expect(text('[data-drawer="574"]')).not.toContain('Nightjar resolves the conflict');
	});

	it('has neither in the Merge order', () => {
		expect(text('.morder')).toContain('#298');
		expect(text('.morder')).not.toMatch(/#35[34]/);
	});
});
