// A build that waits to run a command, as the pages of `nightjar ui` show it: the same words on each, and never Stuck. Every spec draws the page in this process over a fake Tracker, so none opens a port.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ownLogin } from './fakes/login.js';
import { FakeTracker } from './fakes/tracker.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { readFactory } from './status-reader.js';
import { StatusFile } from './status.js';
import { NO_LINKS } from './ui-links.js';
import { readUpcoming, type TrackerLists } from './ui-tracker.js';
import { factoryAsk } from './ui-wall.js';
import { drawFactory, renderPanels } from './ui.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();
let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-wait-'));
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

const at = new Date(Date.UTC(2026, 10, 10, 9, 0));
// long past any Stuck limit
const hoursAgo = new Date(at.getTime() - 5 * 3_600_000).toISOString();
const WORDS = 'Waiting to run the check, 2 ahead';

// The status file of a run whose one Slot builds Feature 1, silent for hours; `now` is its clock.
function running() {
	const status = new StatusFile({
		path: join(root, '.factory', 'status.json'),
		spend: fileSpend(ledgerPath(root)),
		now: () => at,
		pid: 42,
		dailyUsd: 8
	});
	status.doing({
		kind: 'building',
		feature: '1',
		title: 'One escape',
		ticket: '2',
		step: 'fix',
		round: 1,
		rounds: 3,
		session: null,
		startedAt: hoursAgo,
		featureStartedAt: hoursAgo,
		tickets: [{ id: '2', title: 'Escape once', state: 'building' }]
	});
	return status;
}

const lists = async (): Promise<TrackerLists> => {
	const tracker = new FakeTracker('ann', () => at);
	tracker.add({ id: '1', title: 'One escape', assignees: ['ann'], signals: ['working'] });
	return { last: await readUpcoming({ tracker, person: 'ann' }, () => at), fault: null };
};

const view = () => readFactory(root, { now: () => at, alive: () => true });
const fleet = { repos: [], now: at };
// a page's text as a person reads it
const text = (html: string) =>
	html
		.replace(/<[^>]+>/g, ' ')
		.replace(/&#39;/g, "'")
		.replace(/\s+/g, ' ');

// Today, the Board, the Table, the Fleet and the drawer, each as the page holds it
async function views() {
	const page = String(
		renderPanels(root, view(), NO_LINKS, await lists(), true, undefined, undefined, fleet)
	);
	const part = (from: string, to: string) => text(page.split(from)[1]?.split(to)[0] ?? '');
	return {
		page,
		today: part('<div class="today">', '<div class="board">'),
		board: part('<div class="board">', '<div class="table">'),
		table: part('<div class="table">', '<div class="fleet">'),
		fleet: part('<div class="fleet">', '<div class="drawers" hidden>'),
		drawer: part('<div data-drawer="1">', '<div data-drawer=')
	};
}

describe('a build that waits to run a command', () => {
	it('says so in the same words on Today, the Board, the Table, the Fleet and the drawer', async () => {
		running().waiting('1', { run: 'check', on: 'turn', ahead: 2 });
		const shown = await views();
		for (const where of ['today', 'board', 'table', 'fleet', 'drawer'] as const) {
			expect(shown[where], where).toContain(WORDS);
		}
	});

	it('says the same words on the factory page', async () => {
		running().waiting('1', { run: 'check', on: 'turn', ahead: 2 });
		const ask = factoryAsk(new URLSearchParams({ feature: '1' }));
		const page = drawFactory(
			root,
			view(),
			NO_LINKS,
			await lists(),
			true,
			undefined,
			fleet,
			ask
		).page();
		expect(text(page.split('id="open"')[1] ?? '')).toContain(WORDS);
	});

	it('is not marked Stuck on the Fleet, though its Session has said nothing for hours', async () => {
		const status = running();
		expect((await views()).fleet).toContain('Stuck');
		status.waiting('1', { run: 'check', on: 'turn', ahead: 2 });
		expect((await views()).fleet).not.toContain('Stuck');
	});
});
