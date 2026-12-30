// The mock Shortlist of `npm run ui:dev -- shortlist`: it fills each part of the tab, over the mock Tracker with no port, and as the dev page serves it.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { expect, it } from 'vitest';
import { FakeTracker } from '../src/fakes/tracker.js';
import { ShortlistFileSchema } from '../src/shortlist-file.js';
import { readUpcoming } from '../src/ui-tracker.js';
import { noClosePresses, NOTHING_KNOWN, shortlistAsk, shortlistTab } from '../src/ui-shortlist.js';
import { mockShortlist } from './ui-dev-shortlist.js';

const PACKAGE = join(import.meta.dirname, '..');
const TSX = join(PACKAGE, 'node_modules', '.bin', 'tsx');

const NOW = new Date(Date.UTC(2026, 10, 26, 12));
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

it('fills the finished work, the ranked issues and the ones to close, with a stranger’s issue and rows that changed since', async () => {
	// the two issues of the lists that it ranks beside its own
	const tracker = new FakeTracker('ann', () => NOW)
		.add({ id: '302', title: 'Fix a typo', assignees: ['ann'], signals: ['ready'] })
		.add({ id: '281', title: 'Audit log', assignees: ['ann'], signals: ['go'] })
		.answerMany();
	const plan = await mockShortlist(tracker, ago);
	expect(ShortlistFileSchema.parse(plan)).toEqual(plan);
	const read = { kind: 'read', name: 'shortlist-2026-11-26', plan } as const;
	const last = await readUpcoming(
		{ tracker, person: 'ann' },
		() => NOW,
		[],
		[],
		shortlistAsk(read)
	);
	const html = String(
		shortlistTab(read, {
			...NOTHING_KNOWN,
			now: NOW,
			tracker: { last, fault: null },
			closing: { can: true, presses: noClosePresses() }
		})
	);
	// one to close as done and one as not planned
	for (const as of ['done', 'not planned'])
		expect(html).toContain(`>Comment and close as ${as}</button>`);
	for (const kind of ['pull', 'next', 'close']) expect(html).toContain(`data-row="${kind}"`);
	for (const since of ['closed', 'changed']) expect(html).toContain(`data-since="${since}"`);
	expect(html).toContain('Not trusted');
	expect(html).toContain("Can't be built yet.");
});

it('fills the tab of the page that `npm run ui:dev -- shortlist` serves, over its own Tracker', () => {
	const got = spawnSync(TSX, [join(PACKAGE, 'scripts', 'ui-dev.ts'), 'shortlist', '--get', '/'], {
		cwd: PACKAGE,
		encoding: 'utf8',
		maxBuffer: 64 * 1024 * 1024,
		timeout: 60_000
	});
	expect(got.status, got.stderr).toBe(0);
	const { document } = new Window({ url: 'http://127.0.0.1/' });
	document.write(got.stdout);
	const inTab = (selector: string) => document.querySelectorAll(`.shortlist ${selector}`).length;
	expect(['pull', 'next', 'close'].map((kind) => inTab(`[data-row="${kind}"]`))).toEqual([3, 4, 3]);
	// what only the page's own reads and writers put there
	expect(inTab('[data-row="close"][data-over]')).toBe(1);
	expect(inTab('[data-row="next"] [data-cgo]')).toBeGreaterThan(0);
	expect(inTab('[data-row="close"] [data-slask]')).toBeGreaterThan(0);
}, 90_000);

it('is a scenario the dev loop names', () => {
	expect(readFileSync(join(PACKAGE, 'docs', 'agents', 'dev-loop.md'), 'utf8')).toMatch(
		/npm run ui:dev \[[^\]]*\|shortlist\|/
	);
});
