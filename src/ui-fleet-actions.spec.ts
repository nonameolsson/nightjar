// Stop, Give the Go and Take over on the Fleet (docs/adr/0021), over temporary .factory/ folders and a fake Tracker, as the page serves them over HTTP: which rows offer which action, what a press writes or asks of a stand-in run, what the page refuses, and what the row says.
import { request } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { featureMarker } from './build.js';
import type { Build } from './builds.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTracker } from './fakes/tracker.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { fileLogbook, type Decision } from './logbook.js';
import { STOPPED_BY_A_PERSON } from './standing.js';
import { StatusFile, type Building } from './status.js';
import { stopsFolder, watchStops } from './stop-request.js';
import { startUi, type Ui, type UiOptions } from './ui.js';
import { FLEET_SCRIPT } from './ui-fleet.js';
import {
	fromAnotherSite,
	lineOffers,
	newestBuilds,
	NOT_OFFERED,
	performAction,
	ACTION_WORDS,
	STOP_ENDED,
	stillOffered,
	suggestedAction,
	unansweredWhy,
	wakeRoots
} from './ui-fleet-actions.js';
import type { SignalWriter } from './ui-tracker.js';
import { readUpcoming } from './ui-tracker.js';

let root: string;
let ui: Ui | null;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-fleet-actions-'));
	ui = null;
	writeFileSync(
		join(root, 'factory.json'),
		JSON.stringify({
			tracker: { type: 'github', repo: 'o/app' },
			codeHost: { type: 'github', repo: 'o/app' },
			check: 'npm run check',
			allowedCommands: ['npm run check']
		})
	);
});
afterEach(async () => {
	await ui?.close();
	rmSync(root, { recursive: true, force: true });
});

const t = (minute: number) => new Date(Date.UTC(2026, 9, 30, 9, minute)).toISOString();
const at = new Date(Date.UTC(2026, 9, 30, 12, 0));

const log = (feature: string, minute: number, decision: Decision) =>
	fileLogbook(root).write({ at: t(minute), feature, ...decision });

const started = (feature: string, minute: number) =>
	log(feature, minute, {
		kind: 'buildStarted',
		by: 'go',
		branch: `factory/${feature}`,
		base: 'main',
		workflow: null
	});

const building = (feature: string): Building => ({
	kind: 'building',
	feature,
	title: `Feature ${feature}`,
	ticket: null,
	step: 'build',
	round: null,
	rounds: null,
	session: null,
	startedAt: t(100),
	featureStartedAt: t(90)
});

// a Feature in each state a Build can be in: 1 opened a draft, 2 failed, 3 was handed back, 4 was stopped, 5 is building, 6 waits for a Slot with the Go
function world() {
	started('1', 0);
	log('1', 30, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/9', created: true });
	started('2', 0);
	log('2', 12, {
		kind: 'fault',
		place: 'while building Ticket #3',
		why: 'out of budget',
		passing: false
	});
	started('3', 0);
	log('3', 5, { kind: 'handed', to: 'needsInfo', why: 'the Preflight asked 2 questions' });
	started('4', 0);
	log('4', 6, { kind: 'thrownAway', branch: null, why: STOPPED_BY_A_PERSON });
	started('5', 90);
	new StatusFile({
		path: join(root, '.factory', 'status.json'),
		spend: fileSpend(ledgerPath(root)),
		now: () => at,
		pid: 42,
		dailyUsd: 20
	}).doing(building('5'));
}

// the Tracker of the person: each Feature of the world, handed back as the run hands one back
function tracker(): FakeTracker {
	const mine = new FakeTracker('ann', () => at);
	for (const [id, signals] of [
		['1', []],
		['2', ['needsInfo']],
		['3', ['needsInfo', 'human']],
		['4', ['human']],
		['5', ['working']],
		['6', ['go']]
	] as const)
		mine.add({ id, title: `Feature ${id}`, assignees: ['ann'], signals });
	return mine;
}

const open = async (
	mine: FakeTracker,
	signals: SignalWriter | null = mine,
	extra: Partial<UiOptions> = {}
) => {
	ui = await startUi({
		root,
		port: 0,
		now: () => at,
		alive: () => true,
		stopWaitMs: 2000,
		every: () => () => {},
		tracker: () => readUpcoming({ tracker: mine, person: 'ann' }, () => at),
		...(signals === null ? {} : { signals: () => Promise.resolve(signals) }),
		...extra
	});
	// the Queue is read as the page opens
	// the first read of a file's first test runs cold, and a whole check runs hundreds of files at once
	await vi.waitFor(
		async () => {
			expect(await get()).toContain('data-feature="6" data-nth="1"');
		},
		{ timeout: 10_000 }
	);
	return ui;
};

const get = async () => (await fetch(`http://127.0.0.1:${String(ui?.port)}/`)).text();

// the one row of a Feature's nth Build
const rowOf = (html: string, feature: string, nth: number): string =>
	html
		.split('<tr data-bstate=')
		.slice(1)
		.map((row) => row.split('</tr>')[0] ?? '')
		.find((row) => row.includes(`data-feature="${feature}" data-nth="${String(nth)}"`)) ?? '';

// the actions a row offers, in the order it draws them
// the line a Feature has on its repo's shelf, which holds the actions on its latest Build
const lineOf = (html: string, feature: string): string =>
	html
		.split('<tr class="fline" ')
		.slice(1)
		.map((row) => row.split('</tr>')[0] ?? '')
		.find((row) => row.includes(`data-feature="${feature}"`)) ?? '';
const offered = (row: string) => [...row.matchAll(/data-faction="(\w+)"/g)].map((m) => m[1] ?? '');

// a POST as a browser or another program sends it, with the headers it chooses
const post = (
	path: string,
	headers: Record<string, string> = {}
): Promise<{ status: number; body: string }> =>
	new Promise((done, fail) => {
		const req = request(
			{ host: '127.0.0.1', port: ui?.port ?? 0, path, method: 'POST', headers },
			(res) => {
				let body = '';
				res.setEncoding('utf8');
				res.on('data', (chunk: string) => (body += chunk));
				res.on('end', () => done({ status: res.statusCode ?? 0, body }));
			}
		);
		req.on('error', fail);
		req.end();
	});
const origin = () => `http://127.0.0.1:${String(ui?.port)}`;

describe('the Fleet’s Give the Go and Take over', () => {
	it('offers Give the Go on a Failed, Handed back or Stopped Build whose Feature has no Go and is not building, and Take over on a Queued, Building or Failed one', async () => {
		world();
		await open(tracker());
		const page = await get();
		expect(offered(lineOf(page, '2'))).toEqual(['takeOver', 'giveGo']);
		expect(offered(lineOf(page, '3'))).toEqual(['giveGo']);
		expect(offered(lineOf(page, '4'))).toEqual(['giveGo']);
		// a Feature whose draft opened is settled: it has no line to offer Take over on
		expect(lineOf(page, '1')).toBe('');
		expect(offered(lineOf(page, '5'))).toEqual(['takeOver', 'stop']);
		expect(offered(lineOf(page, '6'))).toEqual(['takeOver']);
		// each button names its Feature by id and title to a screen reader, and the Actions column heads them
		expect(lineOf(page, '3')).toMatch(/aria-label="Give the Go #3, [^"#][^"]*"/);
		expect(lineOf(page, '2')).toMatch(/aria-label="Take over #2, [^"#][^"]*"/);
		expect(page).toContain('<th class="col-act">Actions</th>');
	});

	it('does not offer Give the Go on a Build whose Feature has the Go: the Queue holds it already', async () => {
		world();
		const mine = tracker();
		// the Go as a person gives it again: needs info off, the Go on, so the Feature stands in the Queue
		await mine.removeSignal('2', 'needsInfo');
		await mine.addSignal('2', 'go');
		await open(mine);
		const page = await vi.waitFor(async () => {
			const html = await get();
			expect(rowOf(html, '2', 2)).toContain('data-bstate="queued"');
			return html;
		});
		// its Failed Build is still Failed, but Give the Go would give the Go it has, and an earlier Build offers no action
		expect(rowOf(page, '2', 1)).toContain('data-bstate="failed"');
		expect(offered(rowOf(page, '2', 1))).toEqual([]);
		expect(offered(lineOf(page, '2'))).toEqual(['takeOver']);
	});

	it('offers no action on an earlier Build of a Feature, which the latest Build holds', async () => {
		started('5', 0);
		log('5', 3, {
			kind: 'fault',
			place: 'while building Ticket #1',
			why: 'no luck',
			passing: false
		});
		started('5', 90);
		new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(ledgerPath(root)),
			now: () => at,
			pid: 42,
			dailyUsd: 20
		}).doing(building('5'));
		const mine = tracker();
		await open(mine);
		const page = await get();
		expect(rowOf(page, '5', 1)).toContain('data-bstate="failed"');
		expect(offered(rowOf(page, '5', 1))).toEqual([]);
		expect(rowOf(page, '5', 2)).toContain('data-bstate="building"');
		expect(offered(lineOf(page, '5'))).toEqual(['takeOver', 'stop']);
	});

	it('offers no Give the Go or Take over on a Feature whose draft has merged: it has no line, and a press posted by hand is refused', async () => {
		const host = new FakeCodeHost();
		const pull = await host.createDraft({
			title: 'Feature 12',
			head: 'factory/12-x',
			base: 'main',
			body: `Nightjar built #12.\n\n${featureMarker('12')}`
		});
		world();
		// a person merged the draft after its Pull-check fix gave up, so its latest Build says Handed back
		started('12', 0);
		log('12', 20, { kind: 'pullOpened', url: pull.url, created: true });
		log('12', 40, {
			kind: 'pullFix',
			round: 2,
			rounds: 2,
			failing: [],
			end: 'gaveUp',
			why: 'the checks still fail'
		});
		host.merge(pull, new Date(at.getTime() - 24 * 60 * 60_000).toISOString());
		const mine = tracker();
		mine.add({ id: '12', title: 'Twelve', assignees: ['ann'], open: false });
		await open(mine, mine, { codeHost: () => Promise.resolve(host) });
		const page = await vi.waitFor(async () => {
			const html = await get();
			expect(lineOf(html, '12')).toBe('');
			return html;
		});
		expect(offered(lineOf(page, '2'))).toEqual(['takeOver', 'giveGo']);
		expect((await post('/fleet/giveGo?feature=12')).status).toBe(409);
		expect((await post('/fleet/takeOver?feature=12')).status).toBe(409);
		expect(mine.signalsOf('12')).toEqual([]);
	});

	it('does not offer Take over on a Handed back or Stopped Build, which already waits on the person', async () => {
		world();
		await open(tracker());
		const page = await get();
		expect(offered(lineOf(page, '3'))).not.toContain('takeOver');
		expect(offered(lineOf(page, '4'))).not.toContain('takeOver');
	});

	it('offers nothing, and draws no Actions column, where the page has no Tracker to write to', async () => {
		world();
		await open(tracker(), null);
		const page = await get();
		expect(page).not.toContain('data-faction=');
		expect(page).not.toContain('col-act">Actions');
		expect(page).not.toContain('class="fresult"');
		// and a write posted to it finds nothing to write with
		expect((await post('/fleet/giveGo?feature=3')).status).toBe(404);
	});

	it('gives the Feature the Go again on Give the Go, taking off needs info and needs a person it carried', async () => {
		world();
		const mine = tracker();
		await open(mine);
		const answer = await post('/fleet/giveGo?feature=3');
		expect(answer.status).toBe(200);
		expect(JSON.parse(answer.body)).toEqual({ ok: true });
		expect(mine.signalsOf('3')).toEqual(['go']);
		// the Tracker is read again, so the Queue holds it: its line speaks for the Queued Build and offers no second Go
		await vi.waitFor(async () => {
			const line = lineOf(await get(), '3');
			expect(line).toContain('data-lstate="queued"');
			expect(offered(line)).toEqual(['takeOver']);
		});
	});

	it('takes back a Go this page gave while the Feature waits in the Queue, putting back the Signal it waited by', async () => {
		world();
		const mine = tracker();
		await open(mine);
		// a Go the page did not give is not its to take back
		const theirs = mine.signalsOf('1');
		expect((await post('/fleet/takeBack?feature=1')).status).toBe(409);
		expect(mine.signalsOf('1')).toEqual(theirs);
		await post('/fleet/giveGo?feature=3');
		await vi.waitFor(async () => expect(await get()).toContain('data-ctake="3"'));
		const answer = await post('/fleet/takeBack?feature=3');
		expect(answer.status).toBe(200);
		// the Signal it waited by, needs info, is back in place of the Go
		expect(mine.signalsOf('3')).toEqual(['needsInfo']);
		// once taken back there is nothing more to take
		await vi.waitFor(async () => expect(await get()).not.toContain('data-ctake="3"'));
		expect((await post('/fleet/takeBack?feature=3')).status).toBe(409);
		expect(
			(await post('/fleet/takeBack?feature=3', { origin: 'https://evil.example' })).status
		).toBe(403);
	});

	it('puts needs a person on the Feature on Take over, and takes the Go off a Feature that waits in the Queue', async () => {
		world();
		const mine = tracker();
		await open(mine);
		expect((await post('/fleet/takeOver?feature=6')).status).toBe(200);
		expect(mine.signalsOf('6')).toEqual(['human']);
		expect((await post('/fleet/takeOver?feature=1')).status).toBe(200);
		expect(mine.signalsOf('1')).toEqual(['human']);
	});

	it('records a Take over in the Logbook of the Feature, and none for a Feature never built', async () => {
		world();
		await open(tracker());
		expect((await post('/fleet/takeOver?feature=2')).status).toBe(200);
		expect((await post('/fleet/takeOver?feature=6')).status).toBe(200);
		expect(fileLogbook(root).read('2')?.at(-1)).toMatchObject({
			kind: 'takenOver',
			at: at.toISOString()
		});
		expect(fileLogbook(root).read('6')).toBeNull();
	});

	it('assigns no one, comments nothing and moves no state: the Feature is the person’s, open and uncommented', async () => {
		world();
		const mine = tracker();
		await open(mine);
		await post('/fleet/giveGo?feature=2');
		await post('/fleet/takeOver?feature=1');
		for (const id of ['1', '2']) {
			const item = mine.items.get(id);
			expect(item?.assignees).toEqual(['ann']);
			expect(item?.open).toBe(true);
			expect(item?.comments).toEqual([]);
		}
	});

	it('refuses a write whose Origin shows another site, and nothing reaches the Tracker', async () => {
		world();
		const mine = tracker();
		await open(mine);
		for (const origin of ['https://evil.example', 'null', 'http://127.0.0.1:1']) {
			const answer = await post('/fleet/giveGo?feature=3', { origin });
			expect(answer.status).toBe(403);
			expect(JSON.parse(answer.body)).toEqual({
				ok: false,
				why: 'the request came from another site'
			});
		}
		expect(
			(await post('/fleet/takeOver?feature=1', { origin: 'https://evil.example' })).status
		).toBe(403);
		expect(mine.signalsOf('3')).toEqual(['needsInfo', 'human']);
		expect(mine.signalsOf('1')).toEqual([]);
	});

	it('refuses a write whose Sec-Fetch-Site shows another site, even with this page’s Origin', async () => {
		world();
		const mine = tracker();
		await open(mine);
		for (const site of ['cross-site', 'same-site', 'none']) {
			const answer = await post('/fleet/giveGo?feature=3', {
				'sec-fetch-site': site,
				origin: origin()
			});
			expect(answer.status).toBe(403);
		}
		expect(mine.signalsOf('3')).toEqual(['needsInfo', 'human']);
	});

	it('takes the --allow-host name as this page’s own Origin, and no other, only when it is given', () => {
		const same = { 'sec-fetch-site': 'same-origin' };
		const from = (o: string, allow?: string) =>
			fromAnotherSite({ ...same, origin: o }, 4545, allow);
		expect(from('https://box.ts.net', 'box.ts.net')).toBe(false);
		expect(from('https://box.ts.net')).toBe(true);
		expect(from('http://box.ts.net', 'box.ts.net')).toBe(true);
		expect(from('https://evil.box.ts.net', 'box.ts.net')).toBe(true);
		expect(from('https://other.ts.net', 'box.ts.net')).toBe(true);
		// the name does not loosen Sec-Fetch-Site
		expect(
			fromAnotherSite(
				{ 'sec-fetch-site': 'cross-site', origin: 'https://box.ts.net' },
				4545,
				'box.ts.net'
			)
		).toBe(true);
	});

	it('takes a write the page makes itself: its own Origin and a same-origin fetch', async () => {
		world();
		const mine = tracker();
		await open(mine);
		const answer = await post('/fleet/giveGo?feature=3', {
			origin: origin(),
			'sec-fetch-site': 'same-origin'
		});
		expect(answer.status).toBe(200);
		expect(mine.signalsOf('3')).toEqual(['go']);
	});

	it('answers a Tracker’s refusal as a fault the page can show, and leaves the Feature as it was', async () => {
		world();
		const mine = tracker();
		const refusing: SignalWriter = {
			feature: (id) => mine.feature(id),
			removeSignal: (id, signal) => mine.removeSignal(id, signal),
			addSignal: () => Promise.reject(new Error('403 Forbidden: no write access to #3'))
		};
		await open(mine, refusing);
		const answer = await post('/fleet/giveGo?feature=3');
		expect(answer.status).toBe(502);
		expect(JSON.parse(answer.body)).toEqual({
			ok: false,
			why: '403 Forbidden: no write access to #3'
		});
		// the Go was refused before anything came off
		expect(mine.signalsOf('3')).toEqual(['needsInfo', 'human']);
	});

	// the wake request a running --watch finds, so it looks for work at once (stop-request.ts)
	const wakeIn = (at: string) => join(at, '.factory', 'wake.json');

	it('wakes the run of the row’s repo once the Go is written, and Take over wakes none', async () => {
		world();
		const mine = tracker();
		await open(mine);
		expect((await post('/fleet/takeOver?feature=2')).status).toBe(200);
		expect(existsSync(wakeIn(root))).toBe(false);
		expect((await post('/fleet/giveGo?feature=3')).status).toBe(200);
		expect(existsSync(wakeIn(root))).toBe(true);
	});

	it('wakes the run of the other repo whose Builds hold the Feature, not the Home repo’s', async () => {
		world();
		const other = mkdtempSync(join(tmpdir(), 'nightjar-fleet-wake-other-'));
		try {
			fileLogbook(other).write({
				at: t(0),
				feature: '7',
				kind: 'buildStarted',
				by: 'go',
				branch: 'factory/7',
				base: 'main',
				workflow: null
			});
			fileLogbook(other).write({
				at: t(4),
				feature: '7',
				kind: 'handed',
				to: 'needsInfo',
				why: 'the Preflight asked 1 question'
			});
			const mine = tracker();
			mine.add({ id: '7', title: 'Feature 7', assignees: ['ann'], signals: ['needsInfo'] });
			await open(mine, mine, {
				repos: () => [
					{ name: 'o/app', root },
					{ name: 'o/other', root: other }
				]
			});
			expect((await post('/fleet/giveGo?feature=7')).status).toBe(200);
			expect(existsSync(wakeIn(other))).toBe(true);
			expect(existsSync(wakeIn(root))).toBe(false);
		} finally {
			rmSync(other, { recursive: true, force: true });
		}
	});

	// the page refuses a Give the Go on a Feature with no Build (409), so the Home fallback is reached by wakeRoots alone
	it('wakes the Home repo’s run for a Feature no repo’s Builds hold', () => {
		world();
		const other = mkdtempSync(join(tmpdir(), 'nightjar-fleet-wake-none-'));
		try {
			expect(wakeRoots([root, other], '9')).toEqual([root]);
			expect(wakeRoots([], '9')).toEqual([]);
		} finally {
			rmSync(other, { recursive: true, force: true });
		}
	});

	it('wakes no run when the Tracker refuses the Go', async () => {
		world();
		const mine = tracker();
		const refusing: SignalWriter = {
			feature: (id) => mine.feature(id),
			removeSignal: (id, signal) => mine.removeSignal(id, signal),
			addSignal: () => Promise.reject(new Error('403 Forbidden: no write access to #3'))
		};
		await open(mine, refusing);
		expect((await post('/fleet/giveGo?feature=3')).status).toBe(502);
		expect(existsSync(wakeIn(root))).toBe(false);
	});

	it('still answers ok when the wake request cannot be written: the run finds the Go on its next look', async () => {
		world();
		// a folder where the request goes, so writing it fails
		mkdirSync(wakeIn(root), { recursive: true });
		writeFileSync(join(wakeIn(root), 'keep'), '');
		const mine = tracker();
		await open(mine);
		const answer = await post('/fleet/giveGo?feature=3');
		expect(answer.status).toBe(200);
		expect(JSON.parse(answer.body)).toEqual({ ok: true });
		expect(mine.signalsOf('3')).toEqual(['go']);
	});

	it('answers a request it cannot act on without touching the Tracker', async () => {
		world();
		const mine = tracker();
		await open(mine);
		expect((await post('/fleet/giveGo')).status).toBe(400);
		expect((await post('/fleet/giveGo?feature=')).status).toBe(400);
		expect((await post('/fleet/giveGo?feature=%00')).status).toBe(400);
		// no other action, and no other write: the page takes a POST nowhere else
		expect((await post('/fleet/assign?feature=3')).status).toBe(405);
		expect((await post('/')).status).toBe(405);
		expect((await fetch(`${origin()}/fleet/giveGo?feature=3`)).status).toBe(404);
		expect(mine.signalsOf('3')).toEqual(['needsInfo', 'human']);
	});

	// a writer that records each Signal call it is asked, over the person's Tracker
	const recording = (mine: FakeTracker) => {
		const calls: string[] = [];
		const writer: SignalWriter = {
			feature: (id) => mine.feature(id),
			addSignal: (id, signal) => {
				calls.push(`add ${signal} ${id}`);
				return mine.addSignal(id, signal);
			},
			removeSignal: (id, signal) => {
				calls.push(`remove ${signal} ${id}`);
				return mine.removeSignal(id, signal);
			}
		};
		return { calls, writer };
	};

	it('refuses a Give the Go posted for a Feature that is building, and writes no Signal', async () => {
		started('5', 0);
		log('5', 3, {
			kind: 'fault',
			place: 'while building Ticket #1',
			why: 'no luck',
			passing: false
		});
		world();
		const mine = tracker();
		const { calls, writer } = recording(mine);
		await open(mine, writer);
		const answer = await post('/fleet/giveGo?feature=5');
		expect(answer.status).toBe(409);
		expect(JSON.parse(answer.body)).toEqual({ ok: false, why: NOT_OFFERED });
		expect(calls).toEqual([]);
		expect(mine.signalsOf('5')).toEqual(['working']);
	});

	it('refuses a Give the Go posted for a Feature that carries the Go, and writes no Signal', async () => {
		world();
		const mine = tracker();
		await mine.removeSignal('2', 'needsInfo');
		await mine.addSignal('2', 'go');
		const { calls, writer } = recording(mine);
		await open(mine, writer);
		await vi.waitFor(async () => {
			expect(rowOf(await get(), '2', 2)).toContain('data-bstate="queued"');
		});
		const answer = await post('/fleet/giveGo?feature=2');
		expect(answer.status).toBe(409);
		expect(JSON.parse(answer.body)).toEqual({ ok: false, why: NOT_OFFERED });
		expect(calls).toEqual([]);
		expect(mine.signalsOf('2')).toEqual(['go']);
	});

	it('refuses a Give the Go once the Go it gave stands in the Queue, as a second press of a stale line would send', async () => {
		world();
		const mine = tracker();
		const { calls, writer } = recording(mine);
		await open(mine, writer);
		expect((await post('/fleet/giveGo?feature=3')).status).toBe(200);
		// the Tracker is read again, and the Queue holds it
		await vi.waitFor(async () => {
			const line = lineOf(await get(), '3');
			expect(line).toContain('data-lstate="queued"');
			expect(offered(line)).not.toContain('giveGo');
		});
		const before = calls.length;
		expect((await post('/fleet/giveGo?feature=3')).status).toBe(409);
		expect(calls).toHaveLength(before);
	});

	it('refuses a Take over on a Build the Fleet does not offer it on, and writes no Signal', async () => {
		world();
		const mine = tracker();
		const { calls, writer } = recording(mine);
		await open(mine, writer);
		// 3 was handed back and 4 stopped: both wait on the person already
		for (const feature of ['3', '4']) {
			const answer = await post(`/fleet/takeOver?feature=${feature}`);
			expect(answer.status).toBe(409);
			expect(JSON.parse(answer.body)).toEqual({ ok: false, why: NOT_OFFERED });
		}
		expect(calls).toEqual([]);
		expect(mine.signalsOf('3')).toEqual(['needsInfo', 'human']);
		expect(mine.signalsOf('4')).toEqual(['human']);
	});

	it('gives the Go to a Feature Today, the Board and the Table offer it on, though no Fleet line does: a pull request’s, a Shelf’s', async () => {
		world();
		const mine = tracker();
		mine.add({ id: '7', title: 'Shelved', assignees: ['ann'] });
		await open(mine);
		// the page draws the same button on each view, never a link out, and the drawer's too
		await vi.waitFor(async () => {
			expect((await get()).split('data-cgo="7"').length - 1).toBeGreaterThan(1);
		});
		expect(await get()).not.toContain('Give the Go on GitHub');
		// 1 opened a draft, so its line offers Take over alone; 7 has no Build and no line
		for (const feature of ['1', '7']) {
			expect((await post(`/fleet/giveGo?feature=${feature}`)).status, feature).toBe(200);
			expect(mine.signalsOf(feature), feature).toEqual(['go']);
			// it has the Go now, so a second press on an older page is refused
			expect((await post(`/fleet/giveGo?feature=${feature}`)).status, feature).toBe(409);
		}
	});

	it('refuses a Give the Go on a Feature that has it, one being built and one no list names, and an action on a Feature with no Build', async () => {
		world();
		const mine = tracker();
		const { calls, writer } = recording(mine);
		await open(mine, writer);
		expect((await post('/fleet/giveGo?feature=5')).status).toBe(409);
		expect((await post('/fleet/giveGo?feature=6')).status).toBe(409);
		expect((await post('/fleet/giveGo?feature=99')).status).toBe(409);
		expect((await post('/fleet/takeOver?feature=99')).status).toBe(409);
		expect(calls).toEqual([]);
	});

	it('still takes no request for a Host other than this machine', async () => {
		world();
		const mine = tracker();
		await open(mine);
		const answer = await post('/fleet/giveGo?feature=3', { host: 'evil.example' });
		expect(answer.status).toBe(403);
		expect(mine.signalsOf('3')).toEqual(['needsInfo', 'human']);
	});
});

// The page's half of a Stop, against a stand-in run: one that looks for requests under the repos it builds in and answers as `holds` says, recording each Feature it was asked to stop.
describe('the Fleet’s Stop', () => {
	let unwatch: (() => void) | null = null;
	let others: string[] = [];
	afterEach(() => {
		unwatch?.();
		unwatch = null;
		for (const other of others) rmSync(other, { recursive: true, force: true });
		others = [];
	});
	const standIn = (roots: readonly string[], holds: (feature: string) => boolean) => {
		const asked: string[] = [];
		unwatch = watchStops(
			() => roots,
			(feature) => {
				asked.push(feature);
				return holds(feature);
			},
			20
		);
		return asked;
	};
	const requestsIn = (at: string) =>
		existsSync(stopsFolder(at)) ? readdirSync(stopsFolder(at)) : [];

	it('offers Stop on a Building Build alone, last in its row, apart from Take over', async () => {
		world();
		await open(tracker());
		const page = await get();
		expect(offered(lineOf(page, '5'))).toEqual(['takeOver', 'stop']);
		expect(lineOf(page, '5')).toMatch(/aria-label="Stop #5, [^"#][^"]*"/);
		expect(lineOf(page, '5')).toContain('class="fact stop" data-faction="stop"');
		for (const id of ['1', '2', '3', '4', '6'])
			expect(offered(lineOf(page, id))).not.toContain('stop');
	});

	it('offers no Stop on a Build whose run is gone: it is no longer Building', async () => {
		world();
		await open(tracker(), undefined, { alive: () => false });
		const page = await get();
		// the run ended without an outcome, so the Build is Failed (ADR 0030)
		expect(rowOf(page, '5', 1)).toContain('data-bstate="failed"');
		expect(offered(lineOf(page, '5'))).not.toContain('stop');
	});

	it('asks the run that holds the Slot to stop the Build, and answers once the run says it is stopping', async () => {
		world();
		const mine = tracker();
		await open(mine);
		const asked = standIn([root], () => true);
		const answer = await post('/fleet/stop?feature=5');
		expect(answer.status).toBe(200);
		expect(JSON.parse(answer.body)).toEqual({ ok: true });
		expect(asked).toEqual(['5']);
		// the request is gone, so no later run acts on it; the run, not the page, puts needs a person on
		expect(requestsIn(root)).toEqual([]);
		expect(mine.signalsOf('5')).toEqual(['working']);
	});

	it('reaches the run of another repo the person’s runs build in, where that repo’s Slot holds the Build', async () => {
		world();
		const other = mkdtempSync(join(tmpdir(), 'nightjar-fleet-stop-other-'));
		others.push(other);
		fileLogbook(other).write({
			at: t(95),
			feature: '7',
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/7',
			base: 'main',
			workflow: null
		});
		new StatusFile({
			path: join(other, '.factory', 'status.json'),
			spend: fileSpend(ledgerPath(other)),
			now: () => at,
			pid: 43,
			dailyUsd: 20
		}).doing(building('7'));
		await open(tracker(), undefined, {
			repos: () => [
				{ name: 'o/app', root },
				{ name: 'o/other', root: other }
			]
		});
		expect(offered(lineOf(await get(), '7'))).toEqual(['takeOver', 'stop']);
		const asked = standIn([other], () => true);
		expect((await post('/fleet/stop?feature=7')).status).toBe(200);
		expect(asked).toEqual(['7']);
		// written where the run that holds it looks, and nowhere else
		expect(requestsIn(root)).toEqual([]);
		expect(requestsIn(other)).toEqual([]);
	});

	it('changes nothing and says so when the Build ended before the Stop reached its run', async () => {
		world();
		const mine = tracker();
		await open(mine);
		// the run looks and holds the Feature in no Slot by now
		const asked = standIn([root], () => false);
		const answer = await post('/fleet/stop?feature=5');
		expect(answer.status).toBe(409);
		expect(JSON.parse(answer.body)).toEqual({ ok: false, why: STOP_ENDED });
		expect(asked).toEqual(['5']);
		expect(requestsIn(root)).toEqual([]);
		expect(mine.signalsOf('5')).toEqual(['working']);
	});

	it('changes nothing and says so for a Build no live run holds in a Slot, and asks no run', async () => {
		world();
		await open(tracker());
		const asked = standIn([root], () => true);
		const answer = await post('/fleet/stop?feature=1');
		expect(answer.status).toBe(409);
		expect(JSON.parse(answer.body)).toEqual({ ok: false, why: STOP_ENDED });
		expect(asked).toEqual([]);
		expect(requestsIn(root)).toEqual([]);
	});

	it('says so when the run does not answer, and leaves no request behind for a later run', async () => {
		world();
		await open(tracker(), undefined, { stopWaitMs: 200 });
		const answer = await post('/fleet/stop?feature=5');
		expect(answer.status).toBe(504);
		expect(JSON.parse(answer.body)).toMatchObject({ ok: false });
		expect(requestsIn(root)).toEqual([]);
	});

	it('refuses a Stop from another site: no request reaches the run', async () => {
		world();
		await open(tracker());
		const asked = standIn([root], () => true);
		const sites: Record<string, string>[] = [
			{ origin: 'https://evil.example' },
			{ 'sec-fetch-site': 'cross-site' }
		];
		for (const headers of sites) {
			const answer = await post('/fleet/stop?feature=5', headers);
			expect(answer.status).toBe(403);
			expect(JSON.parse(answer.body)).toEqual({
				ok: false,
				why: 'the request came from another site'
			});
		}
		expect((await post('/fleet/stop?feature=5', { host: 'evil.example' })).status).toBe(403);
		expect((await post('/fleet/stop')).status).toBe(400);
		// a look of the stand-in finds nothing to answer
		await new Promise((done) => setTimeout(done, 100));
		expect(asked).toEqual([]);
		expect(requestsIn(root)).toEqual([]);
	});

	it('shows a Build its Logbook records a Stop on as Stopped, offers Give the Go on it, and its Logbook page says the Stop', async () => {
		world();
		started('8', 0);
		log('8', 4, { kind: 'ticketBuilt', commit: 'abc1234' });
		log('8', 7, { kind: 'stopped' });
		log('8', 7, { kind: 'signal', signal: 'human', on: true });
		const mine = tracker();
		mine.add({ id: '8', title: 'Feature 8', assignees: ['ann'], signals: ['human'] });
		await open(mine);
		const page = await get();
		const row = rowOf(page, '8', 1);
		expect(row).toContain('data-bstate="stopped"');
		expect(row).toContain(STOPPED_BY_A_PERSON);
		expect(offered(lineOf(page, '8'))).toEqual(['giveGo']);
		const logbook = await (await fetch(`${origin()}/features/8`)).text();
		expect(logbook).toContain('Stopped by a person from the Fleet');
	});
});

// the page script's half: a press posts to the page, and the row says how it went
describe('the Fleet’s page script on a press', () => {
	interface Row {
		dataset: Record<string, string>;
		querySelector: (sel: string) => unknown;
		querySelectorAll: (sel: string) => unknown[];
	}
	function stage(answer: () => Promise<unknown>, action = 'giveGo') {
		const said: Record<string, string> = {};
		const out = { textContent: '', dataset: said };
		const pressed: Record<string, string> = {
			faction: action,
			ftarget: '3',
			fnamed: '#3, Feature 3'
		};
		const button = {
			dataset: pressed,
			disabled: false,
			textContent: '',
			label: '',
			busy: '',
			setAttribute(name: string, value: string) {
				if (name === 'aria-label') this.label = value;
				if (name === 'aria-disabled') this.busy = value;
			},
			// as an element's own `closest`, it matches itself
			closest: (sel: string): unknown =>
				sel === 'tr' ? row : sel === '[data-faction]' ? button : null
		};
		const row: Row = {
			dataset: { repo: 'o/app', feature: '3', nth: '1', fline: 'o/app 3', lstate: 'building' },
			querySelector: () => null,
			querySelectorAll: (sel) => (sel === 'button[data-faction]' ? [button] : [])
		};
		// the row beneath the line where what the press said shows
		const shown: Record<string, string> = {
			repo: 'o/app',
			feature: '3',
			nth: '1',
			lstate: 'building'
		};
		const result = {
			hidden: true,
			dataset: shown,
			querySelector: (sel: string) => (sel === '[data-fresult]' ? out : null)
		};
		const posted: string[] = [];
		// the timers the script set, which a spec runs by hand: the one that lets the notice go
		const timers: (() => void)[] = [];
		// the lines the page draws; a spec empties it as a live swap that took the line off the Fleet would
		let lines: Row[] = [row];
		const context = createContext({
			document: {
				querySelector: () => null,
				querySelectorAll: (sel: string) =>
					sel === 'tr[data-fline]'
						? lines
						: sel === 'tr[data-fres]'
							? [result]
							: sel === 'button[data-faction]'
								? [button]
								: []
			},
			setTimeout: (run: () => void) => timers.push(run),
			clearTimeout: () => undefined,
			localStorage: { getItem: () => null, setItem: () => undefined },
			fetch: (url: string, init: { method: string }) => {
				posted.push(`${init.method} ${url}`);
				return answer();
			}
		});
		runInContext(FLEET_SCRIPT.source, context);
		const once = async () => {
			const target = { closest: (sel: string) => (sel === '[data-faction]' ? button : null) };
			context['pressed'] = target;
			expect(runInContext('fleetClick(pressed)', context)).toBe(true);
			await new Promise((done) => setImmediate(done));
			await new Promise((done) => setImmediate(done));
		};
		// a click anywhere else on the panels
		const elsewhere = () => {
			context['pressed'] = { closest: () => null };
			runInContext('fleetClick(pressed)', context);
		};
		// every action asks to be pressed again
		const press = async () => {
			await once();
			await once();
		};
		const key = (name: string) => {
			context['key'] = { key: name, target: null };
			runInContext('fleetKey(key)', context);
		};
		const leave = () => {
			lines = [];
			runInContext('seeLeft()', context);
		};
		const notice = (): unknown => runInContext('fleetNotice', context);
		return {
			out,
			result,
			button,
			posted,
			press,
			once,
			elsewhere,
			key,
			timers,
			leave,
			notice,
			context
		};
	}

	it('posts the action and the Feature to the page, and the row says the Go was given', async () => {
		const s = stage(() =>
			Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) })
		);
		await s.press();
		expect(s.posted).toEqual(['POST /fleet/giveGo?feature=3']);
		expect(s.result.hidden).toBe(false);
		expect(s.out.textContent).toBe('Go given');
		expect(s.out.dataset['ok']).toBe('true');
		// the buttons stay focusable while the press is on its way, so focus is not dropped
		expect(s.button.disabled).toBe(false);
		expect(s.button.busy).toBe('false');
	});

	it('shows a Tracker’s refusal as a fault, with the reason it gave', async () => {
		const s = stage(() =>
			Promise.resolve({
				ok: false,
				status: 502,
				json: () => Promise.resolve({ ok: false, why: '403 Forbidden: no write access to #3' })
			})
		);
		await s.press();
		expect(s.result.hidden).toBe(false);
		expect(s.out.textContent).toBe('Could not give the Go: 403 Forbidden: no write access to #3');
		expect(s.out.dataset['ok']).toBe('false');
	});

	it('posts a Stop, and the row says what is on its way, then Stopping with the Building mark, or why the run stopped nothing', async () => {
		let answer: (value: unknown) => void = () => undefined;
		const s = stage(
			() =>
				new Promise((done) => {
					answer = done;
				}),
			'stop'
		);
		await s.once();
		await s.once();
		expect(s.posted).toEqual(['POST /fleet/stop?feature=3']);
		expect(s.out.textContent).toBe('Stopping #3, Feature 3…');
		expect(s.out.dataset['working']).toBe('true');
		expect(s.button.busy).toBe('true');
		answer({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) });
		await new Promise((done) => setImmediate(done));
		await new Promise((done) => setImmediate(done));
		expect(s.out.textContent).toBe('Stopping #3, Feature 3…');
		// the Build runs on until its run ends the Session, so the row keeps the Building mark
		expect(s.out.dataset['working']).toBe('true');
		// once a live swap draws the line Stopped, the line says it and the row goes
		s.result.dataset['lstate'] = 'stopped';
		runInContext('showFleetResults()', s.context);
		expect(s.result.hidden).toBe(true);
		const ended = stage(
			() =>
				Promise.resolve({
					ok: false,
					status: 409,
					json: () => Promise.resolve({ ok: false, why: STOP_ENDED })
				}),
			'stop'
		);
		await ended.press();
		expect(ended.out.textContent).toBe(`Could not stop: ${STOP_ENDED}`);
		expect(ended.out.dataset['ok']).toBe('false');
	});

	it('asks for a second press before it stops a Build, gives the Go or takes it over, and a click elsewhere calls it off', async () => {
		for (const [action, ask] of [
			['stop', 'Stop it?'],
			['giveGo', 'Give the Go?'],
			['takeOver', 'Take it over?']
		] as const) {
			const s = stage(
				() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) }),
				action
			);
			await s.once();
			expect(s.posted).toEqual([]);
			expect(s.button.textContent).toBe(ask);
			expect(s.button.dataset['armed']).toBe('true');
			// a screen reader hears the ask, as the label says it with the Feature, and how to answer it
			expect(s.button.label).toBe(`${ask} #3, Feature 3. ${ACTION_WORDS[action].again}`);
			s.elsewhere();
			expect(s.button.dataset['armed']).toBe('false');
			await s.once();
			await s.once();
			expect(s.posted).toEqual([`POST /fleet/${action}?feature=3`]);
		}
	});

	it('closes each repo’s spend on Escape, putting focus back on its summary, and on a click anywhere else', () => {
		const summary = {
			focused: false,
			focus() {
				this.focused = true;
			}
		};
		const spend = {
			open: true,
			contains: () => true,
			querySelector: (sel: string) => (sel === 'summary' ? summary : null)
		};
		const context = createContext({
			document: {
				activeElement: summary,
				querySelectorAll: (sel: string) =>
					sel === 'details.spend[open]' && spend.open ? [spend] : []
			},
			setTimeout: () => 0,
			clearTimeout: () => undefined,
			localStorage: { getItem: () => null, setItem: () => undefined }
		});
		runInContext(FLEET_SCRIPT.source, context);
		context['key'] = { key: 'Escape', target: null };
		runInContext('fleetKey(key)', context);
		expect(spend.open).toBe(false);
		expect(summary.focused).toBe(true);
		spend.open = true;
		context['pressed'] = { closest: () => null };
		runInContext('fleetClick(pressed)', context);
		expect(spend.open).toBe(false);
		// a click inside it leaves it open
		spend.open = true;
		context['pressed'] = { closest: (sel: string) => (sel === 'details.spend' ? spend : null) };
		runInContext('fleetClick(pressed)', context);
		expect(spend.open).toBe(true);
	});

	it('says in the notice where a line a Take over took off the Fleet went, with Give the Go to undo it, until dismissed or the next press, never on a clock', async () => {
		const s = stage(
			() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) }),
			'takeOver'
		);
		await s.press();
		expect(s.notice()).toBe(null);
		s.leave();
		expect(s.notice()).toEqual({
			text: 'Taken over #3, Feature 3. It left the Fleet and waits on you on ',
			today: true,
			undo: '3',
			named: '#3, Feature 3',
			fault: false
		});
		// the result row is not said twice, should the undo bring the line back
		expect(runInContext('Object.values(fleetResults).filter(Boolean).length', s.context)).toBe(0);
		// no clock takes it away, so its undo cannot run out under a person who has to reach it
		for (const run of s.timers.splice(0)) run();
		expect(s.notice()).not.toBe(null);
		// a new press makes it old news
		s.context['pressed'] = {
			closest: (sel: string) => (sel === '[data-faction]' ? s.button : null)
		};
		runInContext('fleetClick(pressed)', s.context);
		runInContext('fleetClick(pressed)', s.context);
		expect(s.notice()).toBe(null);
	});

	it('says nothing in the notice for a line a press leaves on the Fleet, nor for a press that failed', async () => {
		const failed = stage(
			() => Promise.resolve({ ok: false, status: 502, json: () => Promise.resolve({}) }),
			'takeOver'
		);
		await failed.press();
		failed.leave();
		expect(failed.notice()).toBe(null);
	});

	it('gives the Go from the notice in one press, undoing the Take over, and says it is back in the Queue', async () => {
		const s = stage(
			() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) }),
			'takeOver'
		);
		await s.press();
		s.leave();
		s.context['pressed'] = {
			closest: (sel: string) =>
				sel === '[data-fundo]' ? { dataset: { fundo: '3', fnamed: '#3, Feature 3' } } : null
		};
		expect(runInContext('fleetClick(pressed)', s.context)).toBe(true);
		// a second tap while the first is on its way posts nothing more
		expect(runInContext('fleetClick(pressed)', s.context)).toBe(true);
		await new Promise((done) => setImmediate(done));
		await new Promise((done) => setImmediate(done));
		expect(s.posted).toEqual(['POST /fleet/takeOver?feature=3', 'POST /fleet/giveGo?feature=3']);
		expect(s.notice()).toMatchObject({
			text: 'Go given to #3, Feature 3: it is back in the Queue.',
			undo: null,
			fault: false
		});
	});

	it('gives the Go to every Feature a reason row names as sharing its Cause, on a second press, and the notice says how each went', async () => {
		const s = stage(() =>
			Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) })
		);
		const batch = {
			dataset: { fbatch: 'machine', ftargets: '3 4', fnamed: '#3, Feature 3; #4, Feature 4' },
			textContent: '',
			setAttribute: () => undefined
		};
		s.context['pressed'] = {
			closest: (sel: string) => (sel === '[data-fbatch]' ? batch : null)
		};
		runInContext('fleetClick(pressed)', s.context);
		expect(s.posted).toEqual([]);
		runInContext('fleetClick(pressed)', s.context);
		for (let i = 0; i < 6; i++) await new Promise((done) => setImmediate(done));
		expect(s.posted).toEqual(['POST /fleet/giveGo?feature=3', 'POST /fleet/giveGo?feature=4']);
		expect(s.notice()).toMatchObject({
			text: 'Go given to #3, Feature 3 and #4, Feature 4.',
			fault: false
		});
	});

	it('moves onto a line’s Give the Go, Take over or Stop on g, t or s and asks, and the same key again presses it', async () => {
		const s = stage(() =>
			Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) })
		);
		let focused = false;
		Object.assign(s.button, {
			focus: () => {
				focused = true;
			}
		});
		// the key's target is a line's open button; every object passes for an HTMLElement here
		Object.assign(s.context, { panels: { dataset: { view: 'fleet' } }, HTMLElement: Object });
		const opener = {
			closest: (sel: string) => (sel === 'tr[data-fline]' ? lineOf : null),
			matches: () => true,
			isContentEditable: false
		};
		const lineOf = {
			dataset: { fline: 'o/app 3' },
			querySelectorAll: (sel: string) => (sel === 'button[data-faction]' ? [s.button] : [])
		};
		const press = (key: string, target: unknown) => {
			s.context['key'] = { key, target, preventDefault: () => undefined };
			runInContext('fleetKey(key)', s.context);
		};
		press('t', opener);
		expect(s.posted).toEqual([]);
		press('g', opener);
		expect(focused).toBe(true);
		expect(s.button.dataset['armed']).toBe('true');
		press('g', { ...opener, closest: (sel: string) => (sel === 'tr[data-fline]' ? lineOf : null) });
		await new Promise((done) => setImmediate(done));
		expect(s.posted).toEqual(['POST /fleet/giveGo?feature=3']);
	});

	it('keeps an ask until Escape, never calling it off on a clock, and posts nothing', async () => {
		const s = stage(() =>
			Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) })
		);
		await s.once();
		expect(s.button.dataset['armed']).toBe('true');
		for (const run of s.timers.splice(0)) run();
		expect(s.button.dataset['armed']).toBe('true');
		expect(s.button.textContent).toBe('Give the Go?');
		s.key('Escape');
		expect(s.button.dataset['armed']).toBe('false');
		expect(s.button.textContent).toBe('Give the Go');
		expect(s.posted).toEqual([]);
	});

	it('shows a page that does not answer as a fault too, saying what to do next', async () => {
		const s = stage(() => Promise.reject(new Error('offline')));
		await s.press();
		expect(s.out.textContent).toBe(`Could not give the Go: ${unansweredWhy(0)}`);
		expect(s.out.textContent).toContain('nightjar ui still runs');
		expect(s.out.dataset['ok']).toBe('false');
		expect(s.button.disabled).toBe(false);
	});

	it('says what to do next where the page answered with no reason, never the bare status', async () => {
		for (const status of [403, 500, 404]) {
			const s = stage(() =>
				Promise.resolve({ ok: false, status, json: () => Promise.reject(new Error('no body')) })
			);
			await s.press();
			expect(s.out.textContent).toBe(`Could not give the Go: ${unansweredWhy(status)}`);
			expect(s.out.textContent).not.toContain(String(status));
			expect(s.out.textContent).toMatch(/press again\.$/);
		}
	});
});

describe('what the Fleet offers past a line’s own buttons', () => {
	const failed = (feature: string): Build => ({
		feature,
		title: null,
		kind: 'build',
		state: 'failed',
		nth: 1,
		startedAt: t(0),
		durationMs: null,
		costUsd: 0,
		base: 'main',
		branch: null,
		lastStep: null,
		reason: null,
		pullUrl: null,
		lastActivityAt: null,
		sessionUsd: null,
		capUsd: null
	});

	it('takes no Give the Go on a Build that stopped on a merge conflict that is gone', () => {
		const repo = { builds: [failed('8')], standingOf: () => ({ standing: 'pull' }) };
		expect(stillOffered('giveGo', '8', [repo], new Set())).toBe(true);
		const gone = { ...repo, conflictGone: () => true };
		expect(stillOffered('giveGo', '8', [gone], new Set())).toBe(false);
		expect(stillOffered('takeOver', '8', [gone], new Set())).toBe(true);
	});

	it('records a Take over in the Feature’s own repo alone, by its Repo line or its id, in each folder of it with its Logbook', async () => {
		const folder = () => mkdtempSync(join(tmpdir(), 'nightjar-fleet-taken-'));
		const [again, other, unbuilt] = [folder(), folder(), folder()];
		const repos = [
			{ name: 'o/app', root },
			{ name: 'o/app', root: again },
			{ name: 'o/other', root: other },
			{ name: 'o/other', root: unbuilt }
		];
		const taken = { by: 'ann', at, home: root, repos };
		const holding = (id: string) =>
			repos.flatMap((r) =>
				fileLogbook(r.root)
					.read(id)
					?.some((e) => e.kind === 'takenOver') === true
					? [r.root]
					: []
			);
		try {
			const ids = ['8', '9', 'o/other#8'];
			for (const at of [root, again, other])
				for (const feature of ids)
					fileLogbook(at).write({ at: t(0), feature, kind: 'ticketBuilt', commit: 'abc1234' });
			const mine = new FakeTracker('ann', () => at)
				.add({ id: '8', title: 'Eight' })
				.add({ id: '9', title: 'Nine', body: '**Repo:** other\n\nThe spec.' })
				.add({ id: 'o/other#8', title: 'Their eight' });
			for (const id of ids) await performAction(mine, 'takeOver', id, taken);
			// the other repo's Logbook of its own #8 is another Feature's
			expect(holding('8')).toEqual([root, again]);
			expect(holding('9')).toEqual([other]);
			expect(holding('o/other#8')).toEqual([other]);
			expect(fileLogbook(root).read('8')?.at(-1)).toEqual({
				kind: 'takenOver',
				by: 'ann',
				at: at.toISOString(),
				feature: '8'
			});
		} finally {
			for (const dir of [again, other, unbuilt]) rmSync(dir, { recursive: true, force: true });
		}
	});

	it('leaves the Feature as it was when the Tracker cannot say which repo it builds in', async () => {
		const mine = tracker();
		const unread: SignalWriter = {
			addSignal: (id, signal) => mine.addSignal(id, signal),
			removeSignal: (id, signal) => mine.removeSignal(id, signal),
			feature: () => Promise.reject(new Error('502 Bad Gateway'))
		};
		await expect(
			performAction(unread, 'takeOver', '6', { by: 'ann', at, home: root, repos: [] })
		).rejects.toThrow('502 Bad Gateway');
		expect(mine.signalsOf('6')).toEqual(['go']);
	});

	it('offers what a hand-back asks after a Conflict fix left it as it was (docs/adr/1601)', () => {
		const handed: Build = { ...failed('8'), state: 'handedBack' };
		const fix: Build = { ...failed('8'), kind: 'conflictFix', state: 'draftOpened', nth: 2 };
		const repo = (build: Build) => ({
			builds: [handed, build],
			standingOf: () => ({ standing: 'pull' })
		});
		const beside = repo({ ...fix, besideHandBack: true });
		expect(newestBuilds(beside.builds)).toEqual([handed]);
		expect(stillOffered('giveGo', '8', [beside], new Set())).toBe(true);
		// one on a draft in line is the latest, as before
		expect(stillOffered('giveGo', '8', [repo(fix)], new Set())).toBe(false);
	});

	it('takes the notice’s Give the Go on a Feature a Take over took off the Fleet: no Build, waiting on the person, no Go', () => {
		const waiting = { builds: [failed('8')], standingOf: () => ({ standing: 'waiting' }) };
		expect(stillOffered('giveGo', '9', [waiting], new Set())).toBe(true);
		// needs a person on a Feature with an open pull request stands it in Pull request
		expect(
			stillOffered(
				'giveGo',
				'9',
				[{ ...waiting, standingOf: () => ({ standing: 'pull' }) }],
				new Set()
			)
		).toBe(true);
		// not one that carries the Go, nor one that waits on no one, nor a Take over
		expect(stillOffered('giveGo', '9', [waiting], new Set(['9']))).toBe(false);
		expect(
			stillOffered(
				'giveGo',
				'9',
				[{ ...waiting, standingOf: () => ({ standing: 'shelf' }) }],
				new Set()
			)
		).toBe(false);
		expect(stillOffered('takeOver', '9', [waiting], new Set())).toBe(false);
	});

	it('offers a Feature the actions of its listed lines, each once, in the line’s order', () => {
		const build = (feature: string, state: Build['state'], nth = 1): Build => ({
			...failed(feature),
			state,
			nth
		});
		const repo = (...builds: Build[]) => ({ builds, standingOf: () => ({ standing: null }) });
		const repos = [
			// only the latest Build of a Feature speaks for it
			repo(build('1', 'failed'), build('1', 'building', 2), build('2', 'failed')),
			repo(build('2', 'failed'), build('3', 'queued'))
		];
		const offers = lineOffers(repos, new Set(['3']), ({ feature }) => feature !== '3');
		expect(offers('1')).toEqual(['takeOver', 'stop']);
		expect(offers('2')).toEqual(['takeOver', 'giveGo']);
		expect(offers('3')).toEqual([]);
		expect(offers('9')).toEqual([]);
	});

	it('suggests the action a Cause’s move names, where the line offers it, and Stop on a Costly Build', () => {
		expect(suggestedAction(['takeOver', 'giveGo'], 'machine', false)).toBe('giveGo');
		expect(suggestedAction(['takeOver', 'giveGo'], 'outOfReach', false)).toBe('takeOver');
		// a Ticket fixed in its body is built with the Go again, not taken over
		expect(suggestedAction(['takeOver', 'giveGo'], 'contract', false)).toBe('giveGo');
		// a Tripwire shown or a secret removed is answered with the Go again
		expect(suggestedAction(['takeOver', 'giveGo'], 'tripwire', false)).toBe('giveGo');
		expect(suggestedAction(['takeOver', 'giveGo'], 'secretFound', false)).toBe('giveGo');
		expect(suggestedAction(['takeOver'], 'secretFound', false)).toBe(null);
		expect(suggestedAction(['takeOver', 'giveGo'], 'review', false)).toBe(null);
		expect(suggestedAction(['giveGo'], 'outOfReach', false)).toBe(null);
		expect(suggestedAction(['takeOver', 'stop'], undefined, true)).toBe('stop');
		expect(suggestedAction(['takeOver', 'stop'], undefined, false)).toBe(null);
	});
});
