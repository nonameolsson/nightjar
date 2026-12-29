// Stop, Give the Go and Take over in the Session page's header (docs/adr/0021), over temporary .factory/ folders, a fake Tracker and a stand-in run, as the page serves them over HTTP: which Session's header offers which action, that a press goes to the Fleet's own write with its guards, and what the page script says of it.
import { request } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import { Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { featureMarker } from './build.js';
import type { Build, BuildState } from './builds.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTracker } from './fakes/tracker.js';
import { fileSpend, ledgerPath, record } from './ledger.js';
import { fileLogbook, type Decision } from './logbook.js';
import { readLogbook, readSession } from './logbook-reader.js';
import { answerKey } from './step-state.js';
import type { SessionWhere } from './session-where.js';
import type { Entry } from './spend.js';
import { readFactory } from './status-reader.js';
import { StatusFile, type Building } from './status.js';
import { stopsFolder, watchStops } from './stop-request.js';
import {
	logbookMain,
	sessionMain,
	sessionPage,
	sessionShown,
	startUi,
	type Ui,
	type UiOptions
} from './ui.js';
import {
	buildActions,
	unansweredWhy,
	type ActionRepo,
	type FleetAction
} from './ui-fleet-actions.js';
import { NO_LINKS } from './ui-links.js';
import {
	SESSION_ACTION_RESULT,
	SESSION_ACTIONS_SCRIPT,
	sessionActionsHtml
} from './ui-session-actions.js';
import type { SignalWriter } from './ui-tracker.js';
import { readUpcoming } from './ui-tracker.js';
import { defined } from './fakes/defined.js';
import { z } from 'zod';

let root: string;
let ui: Ui | null;
let unwatch: (() => void) | null;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-session-actions-'));
	ui = null;
	unwatch = null;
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
	unwatch?.();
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

// a Session of a Feature: its Transcript, and its ledger line as it ended at `minute`; a running Session has no line yet
const session = (id: string, feature: string, minute: number | null) => {
	mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
	writeFileSync(
		join(root, '.factory', 'logs', `${id}.jsonl`),
		JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'hello' }] } })
	);
	if (minute === null) return;
	const line: Entry = {
		at: t(minute),
		repo: 'o/app',
		feature,
		ticket: null,
		branch: `factory/${feature}`,
		step: 'build',
		session: id,
		costUsd: 1,
		outcome: 'built'
	};
	record(ledgerPath(root), line);
};

const building = (feature: string, id: string): Building => ({
	kind: 'building',
	feature,
	title: `Feature ${feature}`,
	ticket: null,
	step: 'build',
	round: null,
	rounds: null,
	session: id,
	startedAt: t(100),
	featureStartedAt: t(90)
});

// a Session of a Feature in each state its Build can be in: 1 opened a draft, 2 failed, 3 was handed back, 5 is building now, and 7 failed twice, a Session in each Build
function world() {
	started('1', 0);
	session('s-1', '1', 20);
	log('1', 30, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/9', created: true });
	started('2', 0);
	session('s-2', '2', 10);
	log('2', 12, {
		kind: 'fault',
		place: 'while building Ticket #3',
		why: 'no luck',
		passing: false
	});
	started('3', 0);
	session('s-3', '3', 4);
	log('3', 5, { kind: 'handed', to: 'needsInfo', why: 'the Preflight asked 2 questions' });
	started('7', 0);
	session('s-7a', '7', 2);
	log('7', 3, { kind: 'fault', place: 'while building Ticket #1', why: 'no luck', passing: false });
	started('7', 50);
	session('s-7b', '7', 55);
	log('7', 60, {
		kind: 'fault',
		place: 'while building Ticket #1',
		why: 'no luck',
		passing: false
	});
	started('5', 90);
	session('s-5', '5', null);
	new StatusFile({
		path: join(root, '.factory', 'status.json'),
		spend: fileSpend(ledgerPath(root)),
		now: () => at,
		pid: 42,
		dailyUsd: 20
	}).doing(building('5', 's-5'));
}

// the Tracker of the person, each Feature handed back as the run hands one back; 6 waits in the Queue
function tracker(): FakeTracker {
	const mine = new FakeTracker('ann', () => at);
	for (const [id, signals] of [
		['1', []],
		['2', ['needsInfo']],
		['3', ['needsInfo', 'human']],
		['5', ['working']],
		['6', ['go']],
		['7', ['needsInfo']]
	] as const)
		mine.add({ id, title: `Feature ${id}`, assignees: ['ann'], signals });
	return mine;
}

const base = () => `http://127.0.0.1:${String(ui?.port)}`;
const get = async (path: string) => (await fetch(`${base()}${path}`)).text();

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
		env: {},
		tracker: () => readUpcoming({ tracker: mine, person: 'ann' }, () => at),
		...(signals === null ? {} : { signals: () => Promise.resolve(signals) }),
		...extra
	});
	// the Queue is read as the page opens; the first page a file draws can take past waitFor's default 1s under a whole check's load
	await vi.waitFor(
		async () => {
			expect(await get('/')).toContain('data-feature="6" data-nth="1"');
		},
		{ timeout: 10_000 }
	);
	return ui;
};

// what the page says above the Transcript, and the actions it offers there, in the order it draws them
const headOf = (page: string) =>
	(page.split('<header>')[1] ?? '').split('class="tx-view"')[0] ?? '';
const offered = (page: string) =>
	[...headOf(page).matchAll(/data-saction="(\w+)"/g)].map((m) => m[1] ?? '');

// a POST as a browser or another program sends it, with the headers it chooses
const send = (
	method: string,
	path: string,
	headers: Record<string, string> = {},
	payload?: string
): Promise<{ status: number; body: string }> =>
	new Promise((done, fail) => {
		const req = request(
			{ host: '127.0.0.1', port: ui?.port ?? 0, path, method, headers },
			(res) => {
				let body = '';
				res.setEncoding('utf8');
				res.on('data', (chunk: string) => (body += chunk));
				res.on('end', () => done({ status: res.statusCode ?? 0, body }));
			}
		);
		req.on('error', fail);
		req.end(payload);
	});

describe('the Session page’s actions', () => {
	it('offers on a Session’s Build what the Fleet’s line offers on it: Give the Go on a Failed or Handed back one, Take over on a Failed, Draft opened or Building one, Stop last on a Building one', async () => {
		world();
		await open(tracker());
		expect(offered(await get('/sessions/s-2'))).toEqual(['takeOver', 'giveGo']);
		expect(offered(await get('/sessions/s-3'))).toEqual(['giveGo']);
		expect(offered(await get('/sessions/s-1'))).toEqual(['takeOver']);
		expect(offered(await get('/sessions/s-5'))).toEqual(['takeOver', 'stop']);
		// the Fleet’s line for each Feature offers the same
		const fleet = await get('/');
		const line = (feature: string) =>
			fleet
				.split('<tr class="fline" ')
				.slice(1)
				.find((row) => row.includes(`data-feature="${feature}"`))
				?.split('</tr>')[0] ?? '';
		const onLine = (feature: string) =>
			[...line(feature).matchAll(/data-faction="(\w+)"/g)].map((m) => m[1]);
		expect(onLine('2')).toEqual(['takeOver', 'giveGo']);
		expect(onLine('5')).toEqual(['takeOver', 'stop']);
		// each button names what it acts on, under the Fleet’s words
		const head = headOf(await get('/sessions/s-5'));
		expect(head).toContain(
			'<button type="button" class="fact stop" data-saction="stop" data-starget="5" aria-label="Stop #5" title="End the running Session and free its Slot">Stop</button>'
		);
		expect(head).toContain('aria-label="Take over #5"');
		expect(headOf(await get('/sessions/s-2'))).toContain(
			'<div class="sactions" role="group" aria-label="Actions on the Build of #2">'
		);
	});

	it('offers nothing on a Session of an earlier Build of its Feature, which the latest Build holds', async () => {
		world();
		await open(tracker());
		expect(offered(await get('/sessions/s-7a'))).toEqual([]);
		expect(offered(await get('/sessions/s-7b'))).toEqual(['takeOver', 'giveGo']);
	});

	it('offers no Give the Go or Take over on a Session whose Feature has merged', async () => {
		const host = new FakeCodeHost();
		const pull = await host.createDraft({
			title: 'Feature 12',
			head: 'factory/12',
			base: 'main',
			body: `Nightjar built #12.\n\n${featureMarker('12')}`
		});
		world();
		started('12', 0);
		session('s-12', '12', 10);
		log('12', 20, { kind: 'pullOpened', url: pull.url, created: true });
		host.merge(pull, new Date(at.getTime() - 24 * 60 * 60_000).toISOString());
		const mine = tracker();
		mine.add({ id: '12', title: 'Twelve', assignees: ['ann'], open: false });
		await open(mine, mine, { codeHost: () => Promise.resolve(host) });
		await vi.waitFor(async () => {
			expect(offered(await get('/sessions/s-12'))).toEqual([]);
		});
		expect(offered(await get('/sessions/s-1'))).toEqual(['takeOver']);
	});

	it('offers no Stop on a Session whose run is gone: its Build is no longer Building', async () => {
		world();
		await open(tracker(), undefined, { alive: () => false });
		const page = await get('/sessions/s-5');
		expect(page).not.toContain('<span class="state" role="status">running</span>');
		expect(offered(page)).not.toContain('stop');
	});

	it('offers nothing, and carries neither the buttons nor their script, where the page has no Tracker to write to', async () => {
		world();
		await open(tracker(), null);
		for (const id of ['s-2', 's-5']) {
			const page = await get(`/sessions/${id}`);
			expect(page).not.toContain('data-saction=');
			expect(page).not.toContain('data-sresult');
			expect(page).not.toContain('function startSessionActions');
		}
		// an ended Session's page then posts nothing, and connects only to this server, for each line's detail as it is selected
		const ended = await fetch(`${base()}/sessions/s-2`);
		expect(ended.headers.get('content-security-policy')).toContain("connect-src 'self';");
	});

	it('carries the place a press’s result shows, the script that posts it, and a policy that lets it post to the page alone', async () => {
		world();
		await open(tracker());
		const got = await fetch(`${base()}/sessions/s-2`);
		expect(got.headers.get('content-security-policy')).toContain("connect-src 'self';");
		const page = await got.text();
		expect(page).toContain('<p class="fresult sresult" data-sresult role="status" hidden></p>');
		expect(page).toContain('function startSessionActions');
		// a running Session's page keeps the result outside the head its push draws again
		const live = await get('/sessions/s-5');
		expect(live).toMatch(
			/<div id="session-head">.*data-saction="stop".*<\/div><p class="fresult sresult" data-sresult/s
		);
		// a compared pair offers no action
		session('s-2b', '2', 11);
		const compared = await get('/sessions/s-2?with=s-2b');
		expect(compared).toContain('Compare two tries');
		expect(compared).not.toContain('data-saction=');
	});

	it('brings the actions again with each push of a running Session’s head', async () => {
		world();
		await open(tracker());
		const events = await fetch(`${base()}/sessions/s-5/events`);
		const reader = defined(events.body, 'event stream')
			.pipeThrough(new TextDecoderStream())
			.getReader();
		const text = (await reader.read()).value ?? '';
		const first = z.object({ head: z.string() }).parse(JSON.parse(text.slice('data: '.length)));
		expect([...first.head.matchAll(/data-saction="(\w+)"/g)].map((m) => m[1])).toEqual([
			'takeOver',
			'stop'
		]);
		await reader.cancel();
	});

	it('gives the Go through the Fleet’s write, which takes needs info and needs a person off, and then offers it no more', async () => {
		world();
		const mine = tracker();
		await open(mine);
		expect(offered(await get('/sessions/s-3'))).toEqual(['giveGo']);
		const answer = await send('POST', '/fleet/giveGo?feature=3');
		expect(answer.status).toBe(200);
		expect(mine.signalsOf('3')).toEqual(['go']);
		// the Feature waits in the Queue, a Queued Build after the Session’s, which is no longer the latest
		await vi.waitFor(async () => {
			expect(offered(await get('/sessions/s-3'))).toEqual([]);
		});
	});

	it('takes over through the Fleet’s write, putting needs a person on in the person’s name', async () => {
		world();
		const mine = tracker();
		await open(mine);
		expect(offered(await get('/sessions/s-1'))).toEqual(['takeOver']);
		expect((await send('POST', '/fleet/takeOver?feature=1')).status).toBe(200);
		expect(mine.signalsOf('1')).toEqual(['human']);
	});

	it('stops the running Session’s Build as the Fleet does: it asks the run that holds the Slot', async () => {
		world();
		await open(tracker());
		const asked: string[] = [];
		unwatch = watchStops(
			() => [root],
			(feature) => {
				asked.push(feature);
				return true;
			},
			20
		);
		expect(offered(await get('/sessions/s-5'))).toContain('stop');
		const answer = await send('POST', '/fleet/stop?feature=5');
		expect(answer.status).toBe(200);
		expect(JSON.parse(answer.body)).toEqual({ ok: true });
		expect(asked).toEqual(['5']);
		expect(existsSync(stopsFolder(root)) ? readdirSync(stopsFolder(root)) : []).toEqual([]);
	});

	it('refuses an action from another site, and nothing reaches the Tracker or the run', async () => {
		world();
		const mine = tracker();
		await open(mine);
		const sites: Record<string, string>[] = [
			{ origin: 'https://evil.example' },
			{ 'sec-fetch-site': 'cross-site' }
		];
		for (const headers of sites)
			for (const action of ['giveGo?feature=3', 'takeOver?feature=1', 'stop?feature=5']) {
				const answer = await send('POST', `/fleet/${action}`, headers);
				expect(answer.status).toBe(403);
			}
		expect(mine.signalsOf('3')).toEqual(['needsInfo', 'human']);
		expect(mine.signalsOf('1')).toEqual([]);
		expect(existsSync(stopsFolder(root)) ? readdirSync(stopsFolder(root)) : []).toEqual([]);
	});

	it('keeps every other route GET and HEAD only, the Session page’s own address too', async () => {
		world();
		await open(tracker());
		for (const [method, path] of [
			['POST', '/sessions/s-2'],
			['POST', '/sessions/s-2/events'],
			['PUT', '/fleet/giveGo?feature=3'],
			['DELETE', '/sessions/s-2'],
			['POST', '/fleet/retry?feature=3'],
			['POST', '/sessions/s-2/giveGo']
		] as const) {
			const answer = await send(method, path);
			expect(answer.status, `${method} ${path}`).toBe(405);
		}
		expect((await send('HEAD', '/sessions/s-2')).status).toBe(200);
	});
});

// the page as drawn for a Session, without a server
describe('the Session page’s header, drawn', () => {
	const place: SessionWhere = {
		feature: '2',
		repo: 'o/app',
		home: true,
		base: 'main',
		branch: 'factory/2',
		build: 1,
		building: false,
		attempt: null,
		model: null,
		effort: null,
		commit: null,
		pullUrl: null,
		running: null,
		review: false
	};
	const drawn = (actions?: FleetAction[], where: SessionWhere = place) => {
		session('s-2', '2', 10);
		const found = readSession(root, 's-2');
		if (found === null) throw new Error('no transcript for s-2');
		return sessionPage(found, NO_LINKS, {
			where,
			...(actions === undefined ? {} : { actions })
		});
	};

	it('holds a button for each action offered, Stop last, then the place a press’s result shows and the script that posts it', () => {
		const page = drawn(['giveGo', 'takeOver']);
		expect(headOf(page)).toContain(
			'</span></h1><div class="sactions" role="group" aria-label="Actions on the Build of #2"><button type="button" class="fact go" data-saction="giveGo" data-starget="2" aria-label="Give the Go #2" title="Put the Go on the Feature so Nightjar builds it again">Give the Go</button> <button type="button" class="fact" data-saction="takeOver" data-starget="2" aria-label="Take over #2"'
		);
		expect(page).toContain('<p class="fresult sresult" data-sresult role="status" hidden></p>');
		expect(page).toContain('function startSessionActions');
	});

	it('holds no button where none is offered, and neither result nor script where the page writes nothing', () => {
		const none = drawn([]);
		expect(none).not.toContain('data-saction=');
		expect(none).toContain('data-sresult');
		const writesNothing = drawn();
		expect(writesNothing).not.toContain('data-saction=');
		expect(writesNothing).not.toContain('data-sresult');
		expect(writesNothing).not.toContain('function startSessionActions');
		// a Session of no Feature, as a Retro, holds none
		expect(drawn(['giveGo'], { ...place, feature: null })).not.toContain('data-saction=');
	});

	it('says what Give the Go starts as its title on a Build handed back for its Review, and keeps the Fleet’s note otherwise', () => {
		const titleOf = (page: string) =>
			/data-saction="giveGo"[^>]*title="([^"]*)"/.exec(headOf(page))?.[1] ?? null;
		expect(titleOf(drawn(['giveGo'], { ...place, review: true }))).toBe(
			'A Session fixes what it can: a new build acts on any replies, then runs the Review again with fresh Review rounds.'
		);
		expect(titleOf(drawn(['giveGo'], place))).toBe(
			'Put the Go on the Feature so Nightjar builds it again'
		);
		// Take over keeps its own note on a Build handed back for its Review
		expect(headOf(drawn(['giveGo', 'takeOver'], { ...place, review: true }))).toContain(
			'data-saction="takeOver" data-starget="2" aria-label="Take over #2" title="Put needs a person on the Feature and take the Go off, so Nightjar leaves it to you"'
		);
	});
});

// which actions a Build offers, as the page reads it from the Fleet's repos
describe('the actions on one Build', () => {
	const build = (feature: string, nth: number, state: BuildState): Build => ({
		feature,
		title: null,
		kind: 'build',
		state,
		nth,
		startedAt: state === 'queued' ? null : t(nth),
		durationMs: null,
		costUsd: 0,
		base: null,
		branch: null,
		lastStep: null,
		reason: null,
		pullUrl: null,
		lastActivityAt: null,
		sessionUsd: null,
		capUsd: null
	});
	const repo = (builds: Build[], merged: string[] = []): ActionRepo => ({
		builds,
		standingOf: (f) => ({ standing: merged.includes(f) ? 'merged' : null })
	});

	it('offers on the latest Build of its Feature in its repo what the Fleet’s line offers, Stop last', () => {
		const home = repo([
			build('2', 1, 'failed'),
			build('3', 1, 'handedBack'),
			build('5', 1, 'building'),
			build('1', 1, 'draftOpened')
		]);
		const goes = new Set<string>();
		expect(buildActions('2', 1, home, [home], goes)).toEqual(['takeOver', 'giveGo']);
		expect(buildActions('3', 1, home, [home], goes)).toEqual(['giveGo']);
		expect(buildActions('5', 1, home, [home], goes)).toEqual(['takeOver', 'stop']);
		expect(buildActions('1', 1, home, [home], goes)).toEqual(['takeOver']);
	});

	it('offers nothing on an earlier Build, a Build its repo does not have, or a merged Feature', () => {
		const home = repo(
			[build('7', 1, 'failed'), build('7', 2, 'failed'), build('12', 1, 'draftOpened')],
			['12']
		);
		const goes = new Set<string>();
		expect(buildActions('7', 1, home, [home], goes)).toEqual([]);
		expect(buildActions('7', 2, home, [home], goes)).toEqual(['takeOver', 'giveGo']);
		expect(buildActions('7', 3, home, [home], goes)).toEqual([]);
		expect(buildActions('9', 1, home, [home], goes)).toEqual([]);
		expect(buildActions('12', 1, home, [home], goes)).toEqual([]);
	});

	it('offers no Give the Go to a Feature with the Go, or one building in another repo', () => {
		const home = repo([build('2', 1, 'failed')]);
		const other = repo([build('2', 1, 'building')]);
		expect(buildActions('2', 1, home, [home], new Set(['2']))).toEqual(['takeOver']);
		expect(buildActions('2', 1, home, [home, other], new Set())).toEqual(['takeOver']);
		// the Build in the other repo is that repo's own
		expect(buildActions('2', 1, other, [home, other], new Set())).toEqual(['takeOver', 'stop']);
	});
});

// the page script's half: a press posts to the Fleet's write, and the header says how it went
describe('the Session page’s script on a press', () => {
	// what the script takes for an element of the page: a button where its data names an action
	class StandIn {
		textContent = '';
		readonly attributes = new Map<string, string>();
		constructor(readonly dataset: Record<string, string>) {}
		setAttribute(name: string, value: string) {
			this.attributes.set(name, value);
		}
		closest(sel: string) {
			return sel === 'button[data-saction]' && 'saction' in this.dataset ? this : null;
		}
	}
	interface Click {
		readonly target: StandIn;
		readonly detail: number;
		readonly timeStamp: number;
	}
	function stage(answer: () => Promise<unknown>, action = 'giveGo', unsent = 0) {
		const said: Record<string, string> = {};
		const out = { hidden: true, textContent: '', dataset: said };
		const button = new StandIn({ saction: action, starget: '3' });
		const heard: ((e: Click) => void)[] = [];
		let drawn: (() => void) | null = null;
		const posted: string[] = [];
		const asked = { textContent: '' };
		const all: Record<string, object[]> = {
			'button[data-saction]': [button],
			'[data-sresult]': [out],
			'[data-sasked]': [asked],
			'li[data-state][data-pending="true"]': Array.from({ length: unsent }, () => button)
		};
		const context = createContext({
			Element: StandIn,
			document: {
				activeElement: button,
				querySelectorAll: (sel: string) => all[sel] ?? [],
				querySelector: (sel: string) => all[sel]?.[0] ?? null,
				addEventListener: (name: string, then: (e: Click) => void) => {
					if (name === 'click') heard.push(then);
				},
				getElementById: (id: string) =>
					id === 'panels'
						? {
								addEventListener: (name: string, then: () => void) => {
									if (name === 'head-drawn') drawn = then;
								}
							}
						: null
			},
			fetch: (url: string, init: { method: string }) => {
				posted.push(`${init.method} ${url}`);
				return answer();
			}
		});
		runInContext(SESSION_ACTIONS_SCRIPT.source, context);
		// a press by the keyboard unless the click has a count and a time, as a pointer's has
		const once = async (click = { detail: 0, timeStamp: 0 }) => {
			for (const then of heard) then({ target: button, ...click });
			await new Promise((done) => setImmediate(done));
			await new Promise((done) => setImmediate(done));
		};
		const elsewhere = () => {
			for (const then of heard) then({ target: new StandIn({}), detail: 1, timeStamp: 0 });
		};
		// a push draws the head again: the button is new, with the words the server gave it
		const push = () => {
			button.textContent = 'Give the Go';
			button.dataset['armed'] = 'false';
			drawn?.();
		};
		return { out, button, asked, posted, once, elsewhere, push };
	}
	const ok = () =>
		Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) });

	it('asks for a second press before it gives the Go or stops, posts the Fleet’s write, and says it went through', async () => {
		for (const [action, ask, done] of [
			['giveGo', 'Give the Go?', 'Go given'],
			['stop', 'Stop it?', 'Stopping']
		] as const) {
			const s = stage(ok, action);
			await s.once();
			expect(s.posted).toEqual([]);
			expect(s.button.textContent).toBe(ask);
			expect(s.button.dataset['armed']).toBe('true');
			await s.once();
			expect(s.posted).toEqual([`POST /fleet/${action}?feature=3`]);
			expect(s.out.hidden).toBe(false);
			expect(s.out.textContent).toBe(done);
			expect(s.out.dataset['ok']).toBe('true');
			expect(s.button.attributes.get('aria-disabled')).toBe('false');
		}
	});

	it('asks before a Go that leaves out replies not sent, and takes a Go back on one press', async () => {
		const s = stage(ok, 'giveGo', 2);
		await s.once();
		expect(s.button.textContent).toBe('2 replies not sent. Press again to go without');
		expect(s.asked.textContent).toBe('2 replies not sent. Press again to go without');
		await s.once();
		expect(s.posted).toEqual(['POST /fleet/giveGo?feature=3']);
		const back = stage(ok, 'takeBack');
		await back.once();
		expect(back.posted).toEqual(['POST /fleet/takeBack?feature=3']);
		expect(back.out.textContent).toBe('Go taken back');
	});

	it('takes a double-click as one press, and a second click once it has settled', async () => {
		const s = stage(ok);
		await s.once({ detail: 1, timeStamp: 1000 });
		await s.once({ detail: 2, timeStamp: 1120 });
		// a second click too soon, which the browser did not count as a double one
		await s.once({ detail: 1, timeStamp: 1400 });
		expect(s.posted).toEqual([]);
		expect(s.button.dataset['armed']).toBe('true');
		await s.once({ detail: 1, timeStamp: 1600 });
		expect(s.posted).toEqual(['POST /fleet/giveGo?feature=3']);
	});

	it('names the button by the words it shows, and tells a screen reader that a second press is still to come', async () => {
		const s = stage(ok);
		await s.once();
		expect(s.button.attributes.get('aria-label')).toBe('Give the Go? #3');
		expect(s.asked.textContent).toBe('Press again to give the Go, Escape to leave it');
		s.elsewhere();
		expect(s.button.attributes.get('aria-label')).toBe('Give the Go #3');
		expect(s.asked.textContent).toBe('');
	});

	it('takes over on the second press, as the Fleet does: the first asks', async () => {
		const s = stage(ok, 'takeOver');
		await s.once();
		expect(s.posted).toEqual([]);
		expect(s.button.textContent).toBe('Take it over?');
		await s.once();
		expect(s.posted).toEqual(['POST /fleet/takeOver?feature=3']);
		expect(s.out.textContent).toBe('Taken over');
	});

	it('calls off a press waiting for its second on a click elsewhere, and keeps it waiting across a push of the head', async () => {
		const s = stage(ok);
		await s.once();
		s.push();
		expect(s.button.textContent).toBe('Give the Go?');
		expect(s.button.dataset['armed']).toBe('true');
		s.elsewhere();
		expect(s.button.dataset['armed']).toBe('false');
		expect(s.button.textContent).toBe('Give the Go');
		await s.once();
		expect(s.posted).toEqual([]);
	});

	it('shows a refusal with the reason the page gave, and a page that does not answer', async () => {
		const refused = stage(() =>
			Promise.resolve({
				ok: false,
				status: 403,
				json: () => Promise.resolve({ ok: false, why: 'the request came from another site' })
			})
		);
		await refused.once();
		await refused.once();
		expect(refused.out.textContent).toBe(
			'Could not give the Go: the request came from another site'
		);
		expect(refused.out.dataset['ok']).toBe('false');
		const gone = stage(() => Promise.reject(new Error('offline')), 'takeOver');
		await gone.once();
		await gone.once();
		expect(gone.out.textContent).toBe(`Could not take over: ${unansweredWhy(0)}`);
		expect(gone.button.attributes.get('aria-disabled')).toBe('false');
	});
});

// the same script in a simulated DOM, where a press, a key and the focus reach it as in a browser
describe('the two-press buttons in a browser', () => {
	const windows: Window[] = [];
	afterEach(async () => {
		await Promise.all(windows.splice(0).map((w) => w.happyDOM.close()));
	});
	// `run` is what the page's own script does after the buttons' script
	const browse = (page: string, run = '') => {
		const window = new Window({
			url: 'http://127.0.0.1/',
			settings: {
				enableJavaScriptEvaluation: true,
				suppressInsecureJavaScriptEnvironmentWarning: true
			}
		});
		windows.push(window);
		const posts: string[] = [];
		Object.assign(window, {
			fetch: (url: string) => {
				posts.push(url);
				return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
			}
		});
		const { document } = window;
		document.write(`<!doctype html><html>${page}</html>`);
		window.eval(`${SESSION_ACTIONS_SCRIPT.source}${run}`);
		const one = (selector: string) => {
			const el = document.querySelector(selector);
			if (!(el instanceof window.HTMLElement)) throw new Error(`the page has no ${selector}`);
			return el;
		};
		const tap = (selector: string, detail = 0) => {
			one(selector).dispatchEvent(
				new window.MouseEvent('click', { bubbles: true, cancelable: true, detail })
			);
		};
		return {
			document,
			posts,
			one,
			run: (js: string) => void window.eval(js),
			// a click that leaves the focus where it is
			tap,
			// a click as a pointer (`detail` counts its clicks) or the keyboard (0) makes it
			click: (selector: string, detail = 0) => {
				one(selector).focus();
				tap(selector, detail);
			},
			key: (key: string) => {
				const e = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
				document.activeElement.dispatchEvent(e);
				return e.defaultPrevented;
			},
			// the head comes again, as a push draws it
			redraw: (selector: string, markup: string) => {
				one(selector).innerHTML = markup;
				one(selector).dispatchEvent(new window.CustomEvent('head-drawn'));
			}
		};
	};
	const GO = 'button[data-saction="giveGo"]';
	const ASIDE = '<button type="button" id="aside">Elsewhere</button>';
	const inPanels = (main: string) => `<body><main id="panels">${main}</main>${ASIDE}</body>`;
	const pages = {
		'Session page': () => {
			session('s-2', '2', 10);
			const found = defined(readSession(root, 's-2'), 's-2');
			const where: SessionWhere = {
				feature: '2',
				repo: 'o/app',
				home: true,
				base: 'main',
				branch: 'factory/2',
				build: 1,
				building: false,
				attempt: null,
				model: null,
				effort: null,
				commit: null,
				pullUrl: null,
				running: null,
				review: false
			};
			return inPanels(sessionMain(sessionShown(found, NO_LINKS, { where, actions: ['giveGo'] })));
		},
		'Logbook page': () => {
			world();
			return inPanels(
				logbookMain(
					readLogbook(root, '2'),
					readFactory(root, { now: () => at, alive: () => true }),
					undefined,
					undefined,
					undefined,
					['giveGo']
				)
			);
		}
	};

	it.each(['Session page', 'Logbook page'] as const)(
		'counts a double-click as one press on the %s, and calls a press off on Escape, a click elsewhere and the focus leaving',
		(name) => {
			const page = browse(pages[name]());
			const armed = () => page.one(GO).dataset['armed'] === 'true';
			page.click(GO, 1);
			page.click(GO, 2);
			expect([armed(), page.posts]).toEqual([true, []]);
			expect(page.key('Escape')).toBe(true);
			expect(armed()).toBe(false);
			// with nothing asked, Escape is the page's own again
			expect(page.key('Escape')).toBe(false);
			page.click(GO);
			page.tap('#aside');
			expect(armed()).toBe(false);
			page.click(GO);
			page.one('#aside').focus();
			expect(armed()).toBe(false);
			page.click(GO);
			page.click(GO);
			expect(page.posts).toEqual(['/fleet/giveGo?feature=2']);
		}
	);

	// two elements of one page, each with a heading, the action and the place its result shows
	const box = (id: string, feature: string) =>
		`<section id="${id}"><h2 id="lb-status">${id}</h2>${sessionActionsHtml(feature, ['giveGo'])}${SESSION_ACTION_RESULT}</section>`;
	const TWO = `<body data-holds-parts>${box('first', '1')}${box('second', '2')}${ASIDE}</body>`;
	const start = (id: string) => `startSessionActions(document.getElementById('${id}'));`;

	it('works inside the element it is given alone: its button, its result and its heading', async () => {
		const page = browse(TWO, start('second'));
		// the page says it starts its parts itself, so the first element's button is nobody's
		page.click(`#first ${GO}`);
		expect(page.one(`#first ${GO}`).dataset['armed']).toBeUndefined();
		page.click(`#second ${GO}`);
		expect(page.one(`#second ${GO}`).textContent).toBe('Give the Go?');
		expect(page.one('#second [data-sasked]').textContent).toBe(
			'Press again to give the Go, Escape to leave it'
		);
		// another element's button is elsewhere
		page.tap(`#first ${GO}`);
		expect(page.one(`#second ${GO}`).textContent).toBe('Give the Go');
		page.click(`#second ${GO}`);
		page.click(`#second ${GO}`);
		await vi.waitFor(() => {
			expect(page.one('#second [data-sresult]').textContent).toBe('Go given');
		});
		expect(page.one('#first [data-sresult]').textContent).toBe('');
		expect(page.posts).toEqual(['/fleet/giveGo?feature=2']);
		// the head comes without the button, whose focus goes to this element's heading
		page.redraw('#second', '<h2 id="lb-status">second</h2>');
		expect(page.document.activeElement).toBe(page.one('#second #lb-status'));
	});

	it('leaves nothing of the first as it starts again in the same element', async () => {
		const page = browse(TWO, `window.again = () => { ${start('second')} }; again();`);
		page.click(`#second ${GO}`);
		page.click(`#second ${GO}`);
		// the answer to the first one's press is still on its way
		page.run('again()');
		await new Promise((done) => setImmediate(done));
		await new Promise((done) => setImmediate(done));
		expect(page.one('#second [data-sresult]').hidden).toBe(true);
		expect(page.posts).toHaveLength(1);
		// one press asks and the next posts once, as one script hears them
		page.click(`#second ${GO}`);
		expect(page.posts).toHaveLength(1);
		page.click(`#second ${GO}`);
		expect(page.posts).toHaveLength(2);
	});
});

// the status box of a Feature's own page, and its To settle tab; each empty where the page has none
const boxOf = (page: string) =>
	(page.split('<section class="lb-standing')[1] ?? '').split('<div class="lb-body">')[0] ?? '';
const settleOf = (page: string) =>
	(page.split('id="lb-settle" ')[1] ?? '').split('id="lb-map" ')[0] ?? '';

// Give the Go of a Feature handed back for its Review, on the Feature's own page: in To settle while something is open there, with the Session page's script and the Fleet's own offer
describe('the Feature page’s Give the Go', () => {
	// Feature 8 was handed back because its Review still asks for changes, with a person's issue among its Open issues
	const handedForReview = () => {
		started('8', 0);
		session('s-8', '8', 4);
		log('8', 5, {
			kind: 'handed',
			to: 'human',
			why: 'its Review still asks for changes',
			open: [{ axis: 'standards', text: 'Pick a cache size.', fix: 'person' }],
			rounds: { used: 2, limit: 2 },
			head: 'abc1234',
			reviewUsd: 3.25
		});
	};
	const withReview = (signals: readonly ('needsInfo' | 'human' | 'go')[]) => {
		world();
		handedForReview();
		const mine = tracker();
		mine.add({ id: '8', title: 'Feature 8', assignees: ['ann'], signals });
		return mine;
	};

	it('puts Give the Go in To settle, after the reply to a person’s issue, with the script that posts it, and the box’s one button opens that tab', async () => {
		await open(withReview(['needsInfo', 'human']));
		const res = await fetch(`${base()}/features/8`);
		const page = await res.text();
		const box = boxOf(page);
		expect([...box.matchAll(/<(?:button|a) /g)]).toHaveLength(1);
		expect(box).toContain('data-opens-tab="settle"');
		expect(box).not.toContain('data-sresult');
		const settle = settleOf(page);
		expect([...settle.matchAll(/<button/g)]).toHaveLength(1);
		// its title says what a Go starts on a Review hand-back, and its second press asks whether the person replied, as their issue waits for it
		expect(settle).toContain(
			'<button type="button" class="fact go" data-saction="giveGo" data-starget="8" data-sask="Replied? Press again" aria-label="Give the Go #8" title="A Session fixes what it can: a new build acts on any replies, then runs the Review again with fresh Review rounds.">Give the Go</button>'
		);
		expect(settle).toContain('Reply in its Review thread');
		expect(settle.indexOf('Reply in its')).toBeLessThan(settle.indexOf('data-saction'));
		// a person's issue waits for its reply, so the button is drawn quiet and says it comes after
		expect(settle).toMatch(
			/<span class="lb-step"><span class="lb-after"><div class="sactions"[^>]*><button[^]*?<\/div><\/span><\/span><span class="lb-line">Once you have replied/
		);
		expect(settle).toContain('data-sresult');
		expect(page).toContain('function startSessionActions');
		// the page posts to itself, as the Session page's events do
		expect(res.headers.get('content-security-policy')).toContain("connect-src 'self'");
	});

	it('gives the Go to a Feature on the Shelf that was never built here', async () => {
		world();
		const mine = tracker();
		mine.add({ id: '77', title: 'Never built', assignees: ['ann'], signals: [] });
		await open(mine);
		const box = boxOf(await get('/features/77'));
		expect(box).toContain('Yours to start</h2>');
		expect(box).toContain('data-saction="giveGo" data-starget="77"');
		expect((await send('POST', '/fleet/giveGo?feature=77')).status).toBe(200);
		await vi.waitFor(async () => {
			const queued = boxOf(await get('/features/77'));
			expect(queued).toContain('In the Queue</h2>');
			// a Go this page gave can come off again while no run has taken it
			expect(queued).toContain('data-saction="takeBack" data-starget="77"');
		});
		expect((await send('POST', '/fleet/takeBack?feature=77')).status).toBe(200);
		await vi.waitFor(async () => {
			const back = boxOf(await get('/features/77'));
			expect(back).toContain('data-saction="giveGo"');
			expect(back).not.toContain('data-saction="takeBack"');
		});
	});

	it('says in words that a second press is still to come, where only the Go is left', async () => {
		world();
		started('8', 0);
		session('s-8', '8', 4);
		log('8', 5, {
			kind: 'handed',
			to: 'human',
			why: 'its Review still asks for changes',
			open: [{ axis: 'standards', text: 'Name the constant.', fix: 'agent' }],
			rounds: { used: 2, limit: 2 },
			head: 'abc1234',
			reviewUsd: 3.25
		});
		const mine = tracker();
		mine.add({ id: '8', title: 'Feature 8', assignees: ['ann'], signals: ['human'] });
		await open(mine);
		const box = boxOf(await get('/features/8'));
		expect(box).toContain('Ready for the Go</h2>');
		expect(box).toContain('data-sask="Press again to give the Go"');
	});

	it('says the Go is on in the box, with no button and no To settle tab, and says it once', async () => {
		await open(withReview(['go']));
		const page = await get('/features/8');
		const box = boxOf(page);
		expect(box).toContain('The Go is on</h2>');
		expect(box).not.toContain('<button');
		// what a press said would say it again under the headline
		expect(box).not.toContain('data-sresult');
		expect(settleOf(page)).toBe('');
	});

	it('draws the choices as words, with no button and no script, where the page has no Tracker to write to', async () => {
		await open(withReview(['needsInfo', 'human']), null);
		const page = await get('/features/8');
		const settle = settleOf(page);
		expect(settle).toContain('Once you have replied');
		expect(settle).not.toContain('<button');
		expect(settle).not.toContain('data-sresult');
		expect(page).not.toContain('function startSessionActions');
	});
});

// a person's pick on their Open issue, posted from the Feature's page as their reply on the pull request (docs/adr/0054)
describe('the Feature page’s Send reply', () => {
	const choices = [
		{ letter: 'A', label: 'Keep it', consequence: 'Nothing changes.', recommended: true },
		{ letter: 'B', label: 'Halve it', consequence: 'It fits.', recommended: false }
	];
	const handedWithQuestion = (pulled = true) => {
		world();
		started('8', 0);
		session('s-8', '8', 4);
		if (pulled)
			log('8', 4, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/31', created: true });
		log('8', 5, {
			kind: 'handed',
			to: 'human',
			why: 'its Review still asks for changes',
			open: [{ text: 'Pick a cache size.', fix: 'person', choices, question: 'comment:1' }]
		});
		const mine = tracker();
		mine.add({ id: '8', title: 'Feature 8', assignees: ['ann'], signals: ['needsInfo', 'human'] });
		return mine;
	};
	// a Code host that lists the one question and keeps what it is asked to post
	const posted: { pull: number; question: string; body: string }[] = [];
	const replies = () =>
		Promise.resolve({
			questions: () =>
				Promise.resolve([{ id: 'comment:1', problem: 'Pick a cache size.', choices }]),
			answer: (pull: { id: number }, question: string, body: string) => {
				posted.push({ pull: pull.id, question, body });
				return Promise.resolve();
			},
			comment: (pull: { id: number }, body: string) => {
				posted.push({ pull: pull.id, question: '', body });
				return Promise.resolve();
			}
		});
	const press = (body: string, headers: Record<string, string> = {}) =>
		send(
			'POST',
			'/features/8/reply?question=comment%3A1',
			{ 'content-type': 'application/json', ...headers },
			body
		);

	it('draws the Choices as a form, and posts the pick as the person’s reply on the draft pull request', async () => {
		posted.length = 0;
		await open(handedWithQuestion(), undefined, { replies });
		await vi.waitFor(async () => {
			expect(await get('/features/8')).toContain(
				'<form class="lb-answer" data-reply="/features/8/reply?question=comment%3A1">'
			);
		});
		expect(await get('/features/8')).toContain('function replySendAll');
		const answer = await press('{"letter":"b","note":"it fits"}');
		expect(answer).toEqual({ status: 200, body: '{"ok":true,"said":"B, it fits"}' });
		expect(posted).toEqual([{ pull: 31, question: 'comment:1', body: 'B, it fits' }]);
		// the page keeps what it sent: it was the last thing to settle, so the tab goes, and with a watching run on the picks start a Feedback round by themselves, so the box asks for no Go
		await vi.waitFor(async () => {
			expect(boxOf(await get('/features/8'))).toContain('Your picks are in</h2>');
		});
		const again = await get('/features/8');
		expect(settleOf(again)).toBe('');
		expect(boxOf(again)).toContain('Nothing waits on you.');
		expect(boxOf(again)).not.toContain('<button');
	});

	it('takes an answer in words to an issue with no Choices, posts it on the pull request, and then asks for the Go', async () => {
		posted.length = 0;
		const issue = { text: 'Say why it is 30 days.', fix: 'person' } as const;
		const mine = handedWithQuestion();
		log('8', 6, {
			kind: 'handed',
			to: 'human',
			why: 'its Review still asks for changes',
			open: [issue]
		});
		await open(mine, undefined, { replies });
		const path = `/features/8/reply?question=${encodeURIComponent(answerKey(issue))}`;
		const before = settleOf(await get('/features/8'));
		expect(before).toContain(`data-reply="${path}" data-words>`);
		expect(before).toContain('<span class="lb-st" data-st>To answer</span>');
		const answer = await send(
			'POST',
			path,
			{ 'content-type': 'application/json' },
			'{"letter":"","note":"The law asks for it."}'
		);
		expect(answer.status).toBe(200);
		expect(posted).toEqual([
			{ pull: 31, question: '', body: '> Say why it is 30 days.\n\nThe law asks for it.' }
		]);
		// no Feedback round starts from words by itself, so the box asks for the Go
		await vi.waitFor(async () => {
			const box = boxOf(await get('/features/8'));
			expect(box).toContain('Your answer is in.');
			expect(box).toContain('data-saction="giveGo"');
		});
	});

	it('posts nothing for a press from another site, or a letter that is no Choice', async () => {
		posted.length = 0;
		await open(handedWithQuestion(), undefined, { replies });
		expect((await press('{"letter":"A"}', { origin: 'https://evil.example' })).status).toBe(403);
		expect((await press('{"letter":"C"}')).status).toBe(400);
		expect((await press('not json')).status).toBe(400);
		expect(posted).toEqual([]);
	});

	it('posts nothing for a Feature with no draft pull request', async () => {
		posted.length = 0;
		await open(handedWithQuestion(false), undefined, { replies });
		expect((await press('{"letter":"A"}')).status).toBe(409);
		expect(posted).toEqual([]);
	});

	it('draws no form, and posts nothing, where the page has no Code host to post with', async () => {
		await open(handedWithQuestion());
		const page = await get('/features/8');
		expect(page).not.toContain('<form class="lb-answer');
		expect(page).toContain('Reply in its Review thread');
		expect((await press('{"letter":"A"}')).status).toBe(404);
	});
});

// a person's call on a Tripwire, Keep this change or Undo it, made on the Feature's page and recorded in its Logbook as theirs (docs/adr/0066)
describe('the Feature page’s Keep this change and Undo it', () => {
	// Feature 8 was handed back for a Tripwire on package.json, at content blob-1
	const handedForTripwire = () => {
		world();
		started('8', 0);
		session('s-8', '8', 4);
		log('8', 4, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/31', created: true });
		log('8', 5, {
			kind: 'handed',
			to: 'human',
			why: '1 Tripwire holds it for a person',
			cause: 'tripwire',
			steps: [{ cause: 'tripwire', tripwires: [{ file: 'package.json', content: 'blob-1' }] }]
		});
		const mine = tracker();
		mine.add({ id: '8', title: 'Feature 8', assignees: ['ann'], signals: ['needsInfo', 'human'] });
		return mine;
	};
	const press = (body: string, headers: Record<string, string> = {}) =>
		send('POST', '/features/8/tripwire', { 'content-type': 'application/json', ...headers }, body);
	const calls = () => (fileLogbook(root).read('8') ?? []).filter((e) => e.kind === 'tripwireCall');
	const stepOf = (page: string) =>
		(page.split('<ol class="lb-list lb-hsteps"')[1] ?? '').split('</ol>')[0] ?? '';

	it('offers both on the Tripwire’s step, and Keep this change records the call as the person’s and leaves the Go to give', async () => {
		await open(handedForTripwire());
		const page = await get('/features/8');
		const step = stepOf(page);
		expect(step).toContain('data-step="todo" data-cause="tripwire"');
		expect(step).toContain(
			'<button type="button" class="fact" data-tripwire-call="keep" data-file="package.json" data-post="/features/8/tripwire" aria-pressed="false" aria-label="Keep this change: package.json">Keep this change</button>'
		);
		expect(step).toContain('data-tripwire-call="undo"');
		expect(step).toContain('>Undo it</button>');
		expect(page).toContain('function callPost');

		const answer = await press('{"file":"package.json","call":"keep"}');
		expect(answer.status).toBe(200);
		expect(JSON.parse(answer.body)).toMatchObject({ ok: true });
		expect(calls()).toMatchObject([
			{
				kind: 'tripwireCall',
				file: 'package.json',
				content: 'blob-1',
				call: 'keep',
				at: at.toISOString(),
				feature: '8'
			}
		]);
		// the call is the person's: the page names who the machine says runs it
		const [made] = calls();
		expect(made?.kind === 'tripwireCall' ? made.by : '').toMatch(/\S/);
		await vi.waitFor(async () => {
			const after = await get('/features/8');
			expect(boxOf(after)).toContain('Ready for the Go</h2>');
			expect(boxOf(after)).toContain('data-saction="giveGo"');
			// the one thing to settle is settled, so its tab is gone
			expect(settleOf(after)).toBe('');
		});
	});

	it('records Undo it, and leaves the Go to give, as the next build lands the undo', async () => {
		await open(handedForTripwire());
		expect((await press('{"file":"package.json","call":"undo"}')).status).toBe(200);
		expect(calls()).toMatchObject([{ file: 'package.json', content: 'blob-1', call: 'undo' }]);
		await vi.waitFor(async () => {
			const after = await get('/features/8');
			expect(boxOf(after)).toContain('Ready for the Go</h2>');
			expect(settleOf(after)).toBe('');
		});
	});

	it('refuses a call from another site, as the Fleet’s writes are, or on a file the hand-back holds no Tripwire on, and writes nothing', async () => {
		await open(handedForTripwire());
		const keep = '{"file":"package.json","call":"keep"}';
		const refused = await press(keep, { origin: 'https://evil.example' });
		expect(refused.status).toBe(403);
		expect(JSON.parse(refused.body)).toEqual({
			ok: false,
			why: 'the request came from another site'
		});
		expect((await press(keep, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
		expect((await press('{"file":"factory.json","call":"keep"}')).status).toBe(409);
		expect((await press('{"file":"package.json","call":"delete"}')).status).toBe(400);
		expect((await press('not json')).status).toBe(400);
		expect(calls()).toEqual([]);
	});
});

// the Session page's Give the Go on a Build handed back for its Review says what it starts, in its title
describe('the Session page’s Give the Go on a Review hand-back', () => {
	const starts =
		'A Session fixes what it can: a new build acts on any replies, then runs the Review again with fresh Review rounds.';
	const titleOf = (page: string) =>
		/data-saction="giveGo"[^>]*title="([^"]*)"/.exec(headOf(page))?.[1] ?? null;

	it('gives the Feature page’s Give the Go choice as the hover note on a Build handed back for its Review, and keeps the Fleet’s note on any other hand-back', async () => {
		world();
		// Feature 8 handed back for its Review, with a person’s issue, and the Go not yet given
		started('8', 0);
		session('s-8', '8', 4);
		log('8', 5, {
			kind: 'handed',
			to: 'human',
			why: 'its Review still asks for changes',
			open: [{ axis: 'standards', text: 'Pick a cache size.', fix: 'person' }],
			rounds: { used: 2, limit: 2 },
			head: 'abc1234',
			reviewUsd: 3.25
		});
		const mine = tracker();
		mine.add({ id: '8', title: 'Feature 8', assignees: ['ann'], signals: ['needsInfo', 'human'] });
		await open(mine);
		expect(titleOf(await get('/sessions/s-8'))).toBe(starts);
		// a Build handed back for a question keeps the Fleet’s note
		expect(titleOf(await get('/sessions/s-3'))).toBe(
			'Put the Go on the Feature so Nightjar builds it again'
		);
	});
});
