// Stop, Retry and Hand back on the Fleet (docs/adr/0021), over temporary .factory/ folders and a fake Tracker, as the page serves them over HTTP: which rows offer which action, what a press writes or asks of a stand-in run, what the page refuses, and what the row says.
import { request } from 'node:http';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeTracker } from './fakes/tracker.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { fileLogbook, type Decision } from './logbook.js';
import { STOPPED_BY_A_PERSON } from './standing.js';
import { StatusFile, type Building } from './status.js';
import { stopsFolder, watchStops } from './stop-request.js';
import { startUi, type Ui, type UiOptions } from './ui.js';
import { FLEET_SCRIPT } from './ui-fleet.js';
import { NOT_OFFERED, STOP_ENDED } from './ui-fleet-actions.js';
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
	await vi.waitFor(async () => {
		expect(await get()).toContain('data-feature="6" data-nth="1"');
	});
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

describe('the Fleet’s Retry and Hand back', () => {
	it('offers Retry on a Failed, Handed back or Stopped Build whose Feature has no Go and is not building, and Hand back on a Queued, Building, Failed or Draft opened one', async () => {
		world();
		await open(tracker());
		const page = await get();
		expect(offered(rowOf(page, '2', 1))).toEqual(['retry', 'handBack']);
		expect(offered(rowOf(page, '3', 1))).toEqual(['retry']);
		expect(offered(rowOf(page, '4', 1))).toEqual(['retry']);
		expect(offered(rowOf(page, '1', 1))).toEqual(['handBack']);
		expect(offered(rowOf(page, '5', 1))).toEqual(['stop', 'handBack']);
		expect(offered(rowOf(page, '6', 1))).toEqual(['handBack']);
		// each button names its Feature to a screen reader, and the Actions column heads them
		expect(rowOf(page, '3', 1)).toContain('aria-label="Retry #3"');
		expect(rowOf(page, '2', 1)).toContain('aria-label="Hand back #2"');
		expect(page).toContain('<th class="col-act">Actions</th>');
	});

	it('does not offer Retry on a Build whose Feature has the Go: the Queue holds it already', async () => {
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
		// its Failed Build is still Failed, but a Retry would give the Go it has
		expect(rowOf(page, '2', 1)).toContain('data-bstate="failed"');
		expect(offered(rowOf(page, '2', 1))).toEqual(['handBack']);
		expect(offered(rowOf(page, '2', 2))).toEqual(['handBack']);
	});

	it('does not offer Retry on an earlier Build of a Feature that is building now', async () => {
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
		expect(offered(rowOf(page, '5', 1))).toEqual(['handBack']);
		expect(rowOf(page, '5', 2)).toContain('data-bstate="building"');
		expect(offered(rowOf(page, '5', 2))).toEqual(['stop', 'handBack']);
	});

	it('does not offer Hand back on a Handed back or Stopped Build, which already waits on the person', async () => {
		world();
		await open(tracker());
		const page = await get();
		expect(offered(rowOf(page, '3', 1))).not.toContain('handBack');
		expect(offered(rowOf(page, '4', 1))).not.toContain('handBack');
	});

	it('offers nothing, and draws no Actions column, where the page has no Tracker to write to', async () => {
		world();
		await open(tracker(), null);
		const page = await get();
		expect(page).not.toContain('data-faction=');
		expect(page).not.toContain('col-act">Actions');
		expect(page).not.toContain('class="fresult"');
		// and a write posted to it finds nothing to write with
		expect((await post('/fleet/retry?feature=3')).status).toBe(404);
	});

	it('gives the Feature the Go again on Retry, taking off needs info and needs a person it carried', async () => {
		world();
		const mine = tracker();
		await open(mine);
		const answer = await post('/fleet/retry?feature=3');
		expect(answer.status).toBe(200);
		expect(JSON.parse(answer.body)).toEqual({ ok: true });
		expect(mine.signalsOf('3')).toEqual(['go']);
		// the Tracker is read again, so the Queue holds it and its Failed row no longer offers a second Go
		await vi.waitFor(async () => {
			expect(offered(rowOf(await get(), '3', 1))).toEqual([]);
		});
	});

	it('puts needs a person on the Feature on Hand back, and takes the Go off a Feature that waits in the Queue', async () => {
		world();
		const mine = tracker();
		await open(mine);
		expect((await post('/fleet/handBack?feature=6')).status).toBe(200);
		expect(mine.signalsOf('6')).toEqual(['human']);
		expect((await post('/fleet/handBack?feature=1')).status).toBe(200);
		expect(mine.signalsOf('1')).toEqual(['human']);
	});

	it('assigns no one, comments nothing and moves no state: the Feature is the person’s, open and uncommented', async () => {
		world();
		const mine = tracker();
		await open(mine);
		await post('/fleet/retry?feature=2');
		await post('/fleet/handBack?feature=1');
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
			const answer = await post('/fleet/retry?feature=3', { origin });
			expect(answer.status).toBe(403);
			expect(JSON.parse(answer.body)).toEqual({
				ok: false,
				why: 'the request came from another site'
			});
		}
		expect(
			(await post('/fleet/handBack?feature=1', { origin: 'https://evil.example' })).status
		).toBe(403);
		expect(mine.signalsOf('3')).toEqual(['needsInfo', 'human']);
		expect(mine.signalsOf('1')).toEqual([]);
	});

	it('refuses a write whose Sec-Fetch-Site shows another site, even with this page’s Origin', async () => {
		world();
		const mine = tracker();
		await open(mine);
		for (const site of ['cross-site', 'same-site', 'none']) {
			const answer = await post('/fleet/retry?feature=3', {
				'sec-fetch-site': site,
				origin: origin()
			});
			expect(answer.status).toBe(403);
		}
		expect(mine.signalsOf('3')).toEqual(['needsInfo', 'human']);
	});

	it('takes a write the page makes itself: its own Origin and a same-origin fetch', async () => {
		world();
		const mine = tracker();
		await open(mine);
		const answer = await post('/fleet/retry?feature=3', {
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
			removeSignal: (id, signal) => mine.removeSignal(id, signal),
			addSignal: () => Promise.reject(new Error('403 Forbidden: no write access to #3'))
		};
		await open(mine, refusing);
		const answer = await post('/fleet/retry?feature=3');
		expect(answer.status).toBe(502);
		expect(JSON.parse(answer.body)).toEqual({
			ok: false,
			why: '403 Forbidden: no write access to #3'
		});
		// the Go was refused before anything came off
		expect(mine.signalsOf('3')).toEqual(['needsInfo', 'human']);
	});

	it('answers a request it cannot act on without touching the Tracker', async () => {
		world();
		const mine = tracker();
		await open(mine);
		expect((await post('/fleet/retry')).status).toBe(400);
		expect((await post('/fleet/retry?feature=')).status).toBe(400);
		expect((await post('/fleet/retry?feature=%00')).status).toBe(400);
		// no other action, and no other write: the page takes a POST nowhere else
		expect((await post('/fleet/assign?feature=3')).status).toBe(405);
		expect((await post('/')).status).toBe(405);
		expect((await fetch(`${origin()}/fleet/retry?feature=3`)).status).toBe(404);
		expect(mine.signalsOf('3')).toEqual(['needsInfo', 'human']);
	});

	// a writer that records each Signal call it is asked, over the person's Tracker
	const recording = (mine: FakeTracker) => {
		const calls: string[] = [];
		const writer: SignalWriter = {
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

	it('refuses a Retry posted for a Feature that is building, and writes no Signal', async () => {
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
		const answer = await post('/fleet/retry?feature=5');
		expect(answer.status).toBe(409);
		expect(JSON.parse(answer.body)).toEqual({ ok: false, why: NOT_OFFERED });
		expect(calls).toEqual([]);
		expect(mine.signalsOf('5')).toEqual(['working']);
	});

	it('refuses a Retry posted for a Feature that carries the Go, and writes no Signal', async () => {
		world();
		const mine = tracker();
		await mine.removeSignal('2', 'needsInfo');
		await mine.addSignal('2', 'go');
		const { calls, writer } = recording(mine);
		await open(mine, writer);
		await vi.waitFor(async () => {
			expect(rowOf(await get(), '2', 2)).toContain('data-bstate="queued"');
		});
		const answer = await post('/fleet/retry?feature=2');
		expect(answer.status).toBe(409);
		expect(JSON.parse(answer.body)).toEqual({ ok: false, why: NOT_OFFERED });
		expect(calls).toEqual([]);
		expect(mine.signalsOf('2')).toEqual(['go']);
	});

	it('refuses a Retry once the Go it gave stands in the Queue, as a second press of a stale row would send', async () => {
		world();
		const mine = tracker();
		const { calls, writer } = recording(mine);
		await open(mine, writer);
		expect((await post('/fleet/retry?feature=3')).status).toBe(200);
		// the Tracker is read again, and the Queue holds it
		await vi.waitFor(async () => {
			expect(offered(rowOf(await get(), '3', 1))).toEqual([]);
		});
		const before = calls.length;
		expect((await post('/fleet/retry?feature=3')).status).toBe(409);
		expect(calls).toHaveLength(before);
	});

	it('refuses a Hand back on a Build the Fleet does not offer it on, and writes no Signal', async () => {
		world();
		const mine = tracker();
		const { calls, writer } = recording(mine);
		await open(mine, writer);
		// 3 was handed back and 4 stopped: both wait on the person already
		for (const feature of ['3', '4']) {
			const answer = await post(`/fleet/handBack?feature=${feature}`);
			expect(answer.status).toBe(409);
			expect(JSON.parse(answer.body)).toEqual({ ok: false, why: NOT_OFFERED });
		}
		expect(calls).toEqual([]);
		expect(mine.signalsOf('3')).toEqual(['needsInfo', 'human']);
		expect(mine.signalsOf('4')).toEqual(['human']);
	});

	it('refuses a Retry on a Build that is not Failed, Handed back or Stopped, and an action on a Feature with no Build', async () => {
		world();
		const mine = tracker();
		const { calls, writer } = recording(mine);
		await open(mine, writer);
		// 1 opened a draft: Hand back is offered on it, Retry is not
		expect((await post('/fleet/retry?feature=1')).status).toBe(409);
		expect((await post('/fleet/retry?feature=99')).status).toBe(409);
		expect((await post('/fleet/handBack?feature=99')).status).toBe(409);
		expect(calls).toEqual([]);
	});

	it('still takes no request for a Host other than this machine', async () => {
		world();
		const mine = tracker();
		await open(mine);
		const answer = await post('/fleet/retry?feature=3', { host: 'evil.example' });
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

	it('offers Stop on a Building Build alone, first in its row', async () => {
		world();
		await open(tracker());
		const page = await get();
		expect(offered(rowOf(page, '5', 1))).toEqual(['stop', 'handBack']);
		expect(rowOf(page, '5', 1)).toContain('aria-label="Stop #5"');
		for (const id of ['1', '2', '3', '4', '6'])
			expect(offered(rowOf(page, id, 1))).not.toContain('stop');
	});

	it('offers no Stop on a Build whose run is gone: it is no longer Building', async () => {
		world();
		await open(tracker(), undefined, { alive: () => false });
		const row = rowOf(await get(), '5', 1);
		expect(row).toContain('data-bstate="stopped"');
		expect(offered(row)).not.toContain('stop');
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
		expect(offered(rowOf(await get(), '7', 1))).toEqual(['stop', 'handBack']);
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

	it('shows a Build its Logbook records a Stop on as Stopped, offers Retry on it, and its Logbook page says the Stop', async () => {
		world();
		started('8', 0);
		log('8', 4, { kind: 'ticketBuilt', commit: 'abc1234' });
		log('8', 7, { kind: 'stopped' });
		log('8', 7, { kind: 'signal', signal: 'human', on: true });
		const mine = tracker();
		mine.add({ id: '8', title: 'Feature 8', assignees: ['ann'], signals: ['human'] });
		await open(mine);
		const row = rowOf(await get(), '8', 1);
		expect(row).toContain('data-bstate="stopped"');
		expect(row).toContain(STOPPED_BY_A_PERSON);
		expect(offered(row)).toEqual(['retry']);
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
	function stage(answer: () => Promise<unknown>, action = 'retry') {
		const out = { hidden: true, textContent: '', dataset: {} as Record<string, string> };
		const button = {
			dataset: { faction: action, ftarget: '3' } as Record<string, string>,
			disabled: false,
			closest: (sel: string) => (sel === 'tr' ? row : null)
		};
		const row: Row = {
			dataset: { repo: 'o/app', feature: '3', nth: '1' },
			querySelector: (sel) => (sel === '[data-fresult]' ? out : null),
			querySelectorAll: (sel) => (sel === 'button[data-faction]' ? [button] : [])
		};
		const posted: string[] = [];
		const context = createContext({
			document: {
				querySelectorAll: (sel: string) =>
					sel === 'tr[data-bstate]' ? [row] : sel === 'button[data-faction]' ? [button] : []
			},
			localStorage: { getItem: () => null, setItem: () => undefined },
			fetch: (url: string, init: { method: string }) => {
				posted.push(`${init.method} ${url}`);
				return answer();
			}
		});
		runInContext(FLEET_SCRIPT, context);
		const press = async () => {
			const target = { closest: (sel: string) => (sel === '[data-faction]' ? button : null) };
			context['pressed'] = target;
			expect(runInContext('fleetClick(pressed)', context)).toBe(true);
			await new Promise((done) => setImmediate(done));
			await new Promise((done) => setImmediate(done));
		};
		return { out, button, posted, press };
	}

	it('posts the action and the Feature to the page, and the row says the Go was given', async () => {
		const s = stage(() =>
			Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) })
		);
		await s.press();
		expect(s.posted).toEqual(['POST /fleet/retry?feature=3']);
		expect(s.out.hidden).toBe(false);
		expect(s.out.textContent).toBe('Go given');
		expect(s.out.dataset['ok']).toBe('true');
		expect(s.button.disabled).toBe(false);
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
		expect(s.out.hidden).toBe(false);
		expect(s.out.textContent).toBe('Could not give the Go: 403 Forbidden: no write access to #3');
		expect(s.out.dataset['ok']).toBe('false');
	});

	it('posts a Stop, and the row says Stopping, or why the run stopped nothing', async () => {
		const s = stage(
			() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) }),
			'stop'
		);
		await s.press();
		expect(s.posted).toEqual(['POST /fleet/stop?feature=3']);
		expect(s.out.textContent).toBe('Stopping');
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

	it('shows a page that does not answer as a fault too', async () => {
		const s = stage(() => Promise.reject(new Error('offline')));
		await s.press();
		expect(s.out.textContent).toBe('Could not give the Go: the page did not answer');
		expect(s.out.dataset['ok']).toBe('false');
		expect(s.button.disabled).toBe(false);
	});
});
