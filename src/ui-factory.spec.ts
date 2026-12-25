// The factory page over a stand-in Tracker and Code host: its bar, headline, wall and list, and its script in a simulated DOM.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MORPH_SCRIPT } from './browser-script.js';
import { featureMarker } from './build.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { ownLogin } from './fakes/login.js';
import { FakeTracker } from './fakes/tracker.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { fileLogbook } from './logbook.js';
import { readFactory } from './status-reader.js';
import { StatusFile } from './status.js';
import { drawFactory, renderPanels, startUi } from './ui.js';
import { factoryMain } from './ui-factory.js';
import { NO_LINKS } from './ui-links.js';
import { pullsView, watchPulls, type PullsView } from './ui-pulls.js';
import { readUpcoming, type TrackerLists } from './ui-tracker.js';
import { wallOf } from './ui-wall.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();
const at = new Date(Date.UTC(2026, 10, 10, 9, 0));
const minutesAgo = (m: number) => new Date(at.getTime() - m * 60_000).toISOString();
let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-factory-'));
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

// #1 needs info, #2 is a draft handed back for its Review, #3 a plain draft, #4 has the Go, #5 and #6 are on the Shelf
function tracker(): FakeTracker {
	return new FakeTracker('ann', () => at)
		.add({ id: '1', title: 'Audit <log>', assignees: ['ann'], signals: ['needsInfo'] })
		.add({ id: '2', title: 'Reports', assignees: ['ann'], signals: ['human'] })
		.add({ id: '3', title: 'Alerts', assignees: ['ann'] })
		.add({ id: '4', title: 'Saved filters', assignees: ['ann'], signals: ['go'] })
		.add({ id: '5', title: 'Exports', assignees: ['ann'] })
		.add({ id: '6', title: 'Invites', assignees: ['ann'] });
}

async function drafts(...features: string[]): Promise<PullsView> {
	const host = new FakeCodeHost();
	for (const feature of features) {
		const pull = await host.createDraft({
			title: `Feature ${feature}`,
			head: `factory/${feature}-x`,
			base: 'main',
			body: `Nightjar built #${feature}.\n\n${featureMarker(feature)}`
		});
		fileLogbook(root).write({
			at: minutesAgo(60),
			feature,
			kind: 'pullOpened',
			url: pull.url,
			created: true
		});
	}
	const watch = watchPulls({
		root,
		codeHost: () => Promise.resolve(host),
		onLists: () => new Set(features),
		changed: () => {},
		every: () => () => {},
		now: () => at
	});
	await watch.looking();
	watch.stop();
	return pullsView(root, watch.known(), at);
}

const read = async (t: FakeTracker, when = at): Promise<TrackerLists> => ({
	last: await readUpcoming({ tracker: t, person: 'ann' }, () => when),
	fault: null
});
const seen = () => readFactory(root, { now: () => at, alive: () => true });
const factory = (lists?: TrackerLists, code?: PullsView, group: string | null = null) =>
	drawFactory(root, seen(), lists, code, { repos: [], now: at }, group);

function building(feature: string, title: string, states: readonly ('built' | 'waiting')[]): void {
	new StatusFile({
		path: join(root, '.factory', 'status.json'),
		spend: fileSpend(ledgerPath(root)),
		now: () => at,
		pid: 42,
		dailyUsd: 8
	}).doing({
		kind: 'building',
		feature,
		title,
		ticket: null,
		step: 'build',
		round: 0,
		rounds: 0,
		session: 's-1',
		startedAt: minutesAgo(5),
		featureStartedAt: minutesAgo(9),
		tickets: states.map((state, i) => ({
			id: `t${String(i)}`,
			title: `Ticket ${String(i)}`,
			state
		}))
	});
}

// a page of the factory in a simulated DOM
const documentOf = (markup: string) => {
	const window = new Window({ url: 'http://127.0.0.1/factory' });
	window.document.write(markup);
	return window.document;
};
type Doc = ReturnType<typeof documentOf>;
// each group as a screen reader meets it: its name, and the words of each link in it
const groupsOf = (doc: Doc) =>
	[...doc.querySelectorAll('.fy-wall [role="group"]')].map((g) => ({
		name: doc.getElementById(g.getAttribute('aria-labelledby') ?? '')?.textContent,
		windows: [...g.querySelectorAll('li > a')].map((a) =>
			[...a.children]
				.filter((c) => c.getAttribute('aria-hidden') !== 'true')
				.map((c) => c.textContent)
				.join('')
		)
	}));

describe('the factory', () => {
	it('links back to today’s page in one press, and to every page it does not replace yet', async () => {
		const doc = documentOf(factory(await read(tracker())).page());
		expect(doc.querySelector('.fy-bar > a.fy-back')?.getAttribute('href')).toBe('/');
		expect(
			[...doc.querySelectorAll('nav[aria-label="Pages"] a')].map((a) => [
				a.textContent,
				a.getAttribute('href')
			])
		).toEqual([
			['Measures', '/#measures'],
			['Survey', '/#survey'],
			['Workflows', '/workflows'],
			['Settings', '/settings'],
			['Changelog', '/changelog'],
			['Fleet', '/#fleet'],
			['Handbook', '/handbook']
		]);
		// the skip link comes first and goes to the content
		expect(doc.querySelector('body > :first-child')?.getAttribute('href')).toBe('#factory');
	});

	it('reads as named groups of links, each with its Feature’s title and state', async () => {
		building('7', 'Imports', ['built', 'waiting', 'waiting']);
		const doc = documentOf(factory(await read(tracker()), await drafts('2', '3')).page());
		expect(groupsOf(doc)).toEqual([
			{
				name: 'Your move 2',
				windows: [
					'Audit <log> #1. Your move: Cause unknown',
					'Reports #2. Your move: Cause unknown'
				]
			},
			{ name: 'Building 1', windows: ['Imports #7. Building, 1 of 3 Tickets built'] },
			{ name: 'Pull request 1', windows: ['Alerts #3. Pull request, draft'] },
			{ name: 'Queue 1', windows: ['Saved filters #4. Queue, number 1'] },
			{
				name: 'Shelf 2',
				windows: ['Invites #6. Shelf, no Go yet', 'Exports #5. Shelf, no Go yet']
			},
			{ name: 'Merged 0', windows: [] }
		]);
		expect(doc.getElementById('win-1')?.getAttribute('href')).toBe('/features/1');
	});

	it('says the same number as Today, a handed-back pull request in it, in the headline and on Your move', async () => {
		const lists = await read(tracker());
		const code = await drafts('2', '3');
		const doc = documentOf(factory(lists, code).page());
		const today = renderPanels(root, seen(), NO_LINKS, lists, false, undefined, code, {
			repos: [],
			now: at
		});
		expect(doc.querySelector('h1')?.textContent).toBe('2 Features need you');
		expect(doc.querySelector('#group-yours b')?.textContent).toBe('2');
		expect(today).toContain('<h2 id="band-yours">Your move</h2><i class="tally">2</i>');
		expect(today).toMatch(/your move<\/span> <b data-moves="2">2<\/b>/);
	});

	it('makes a window butter in Your move alone, and gives each window a shape and words', async () => {
		building('7', 'Imports', ['built']);
		const doc = documentOf(factory(await read(tracker()), await drafts('2', '3')).page());
		const butter = [...doc.querySelectorAll('[data-window="yours"]')];
		expect(butter.map((w) => w.id)).toEqual(['win-1', 'win-2']);
		expect(butter.every((w) => w.closest('[data-group="yours"]') !== null)).toBe(true);
		for (const w of doc.querySelectorAll('.fy-win')) {
			expect(w.querySelector('.fy-mark'), w.id).not.toBeNull();
			expect(w.getAttribute('data-window')).toBe(
				w.closest('[data-group]')?.getAttribute('data-group')
			);
		}
	});

	it.each([
		[[], null, 'no Ticket planned yet'],
		[['waiting', 'waiting'], '0%', '0 of 2 Tickets built'],
		[['built', 'waiting'], '50%', '1 of 2 Tickets built'],
		[['built', 'built'], '100%', '2 of 2 Tickets built']
	] as const)(
		'fills a building window with its Tickets %j to %s',
		async (states, height, words) => {
			building('7', 'Imports', states);
			const win = documentOf(factory(await read(tracker())).page()).getElementById('win-7');
			const fill = win?.querySelector('.fy-fill')?.getAttribute('style') ?? null;
			expect(fill).toBe(height === null ? null : `block-size:${height}`);
			expect(win?.querySelector('.fy-cap')?.textContent).toBe(`Imports #7. Building, ${words}`);
			if (height !== null)
				expect(win?.querySelector('.fy-built')?.textContent).toBe(
					words.replace(/ of (\d).*/, '/$1')
				);
		}
	);

	it('shows 12 windows of the Shelf and how many more, and lists them all under the wall for the address that names it', async () => {
		const t = tracker();
		for (let i = 0; i < 40; i++)
			t.add({ id: String(100 + i), title: `Idea ${String(i)}`, assignees: ['ann'] });
		const lists = await read(t);
		const doc = documentOf(factory(lists).page());
		const shelf = doc.querySelector('[data-group="shelf"]');
		const total = Number(doc.querySelector('#group-shelf b')?.textContent);
		expect(total).toBe(43);
		expect(shelf?.querySelectorAll('.fy-win')).toHaveLength(12);
		const more = doc.getElementById('more-shelf');
		expect(more?.textContent).toBe('and 31 more in Shelf');
		expect(more?.getAttribute('href')).toBe('/factory?group=shelf#list');
		expect(doc.getElementById('name-shelf')?.getAttribute('href')).toBe(
			'/factory?group=shelf#list'
		);
		expect(doc.getElementById('list')).toBeNull();

		const opened = documentOf(factory(lists, undefined, 'shelf').page());
		expect(opened.getElementById('list-name')?.textContent).toBe('Shelf: 43 Features');
		expect(opened.querySelectorAll('.fy-rows > li')).toHaveLength(43);
		expect(opened.getElementById('row-5')?.textContent).toBe('Exports');
		expect(opened.getElementById('name-shelf')?.getAttribute('aria-current')).toBe('true');
		// its stream draws the same group
		expect(opened.getElementById('factory')?.getAttribute('data-events')).toBe(
			'/factory/events?group=shelf'
		);
		expect(
			documentOf(factory(lists, undefined, 'no-such').page()).getElementById('list')
		).toBeNull();
	});

	it('shows all 40 windows of a Your move of 40', async () => {
		const t = new FakeTracker('ann', () => at);
		for (let i = 1; i <= 40; i++)
			t.add({
				id: String(i),
				title: `Ask ${String(i)}`,
				assignees: ['ann'],
				signals: ['needsInfo']
			});
		const doc = documentOf(factory(await read(t)).page());
		expect(doc.querySelectorAll('[data-group="yours"] .fy-win')).toHaveLength(40);
		expect(doc.getElementById('more-yours')).toBeNull();
		expect(doc.querySelector('h1')?.textContent).toBe('40 Features need you');
	});

	it('keeps the last answer of a Tracker it cannot read, and says how old it is', async () => {
		const { last } = await read(tracker(), new Date(at.getTime() - 12 * 60_000));
		const lists = { last, fault: { at: at.toISOString(), why: 'connect ECONNREFUSED' } };
		const doc = documentOf(factory(lists).page());
		expect(doc.querySelector('.fy-age')?.textContent).toBe(
			'The wall shows the Tracker’s last answer, from 12m ago.'
		);
		expect(doc.querySelector('.fy-reads summary')?.textContent).toContain(
			'Could not read the Tracker since'
		);
		expect(doc.getElementById('win-1')).not.toBeNull();
		// a read that works says no age
		expect(factory({ last, fault: null }).main()).not.toContain('fy-age');
	});

	it('says that there is no Feature at all, that nothing needs the person, and what it does not know', async () => {
		const lists = await read(new FakeTracker('ann', () => at));
		const empty = factoryMain({
			wall: wallOf(
				{
					waiting: [],
					waitingRead: true,
					building: [],
					pull: [],
					queue: [],
					shelf: [],
					shelfTotal: 0,
					shelfCannotList: false,
					merged: []
				},
				{ known: true, notBuilding: [] }
			),
			open: null,
			run: 'idle',
			building: 0,
			tracker: lists,
			now: at
		});
		expect(empty).toContain('<h1>Nothing needs you</h1>');
		expect(empty).toContain('No Feature yet.');
		expect(empty).toContain('Nightjar is on, and nothing is building.');
		expect(empty).not.toContain('role="group"');
		// off, with no Tracker to read
		const off = documentOf(factory().page());
		expect(off.querySelector('h1')?.textContent).toBe('What needs you is not known yet');
		expect(off.querySelector('.fy-run')?.textContent).toBe(
			'Nightjar is off, so nothing is built until you start it.'
		);
		expect(off.querySelector('[data-group="queue"] .fy-note')?.textContent).toBe(
			'not known while Nightjar is off'
		);
	});

	it('has the nightjar awake only while a run builds, and says the same in words', async () => {
		const lists = await read(tracker());
		expect(factory(lists).main()).toContain('<i class="fy-bird" aria-hidden="true">');
		building('7', 'Imports', ['built']);
		expect(factory(lists).main()).toContain('<i class="fy-bird" data-awake aria-hidden="true">');
		expect(factory(lists).main()).toContain('Nightjar is building 1 Feature.');
	});

	it('wears Dusk 2 before any script runs', async () => {
		expect(factory(await read(tracker())).page()).toContain(
			'<html lang="en" data-look="dusk2" data-holds-look>'
		);
	});
});

describe('a live event of the factory', () => {
	// the page in a real DOM with its scripts run, and what hands it an event
	function open(markup: string) {
		const window = new Window({
			url: 'http://127.0.0.1/factory',
			settings: {
				enableJavaScriptEvaluation: true,
				suppressInsecureJavaScriptEnvironmentWarning: true
			}
		});
		const listens: { onmessage?: (e: { data: string }) => void; readonly url: string }[] = [];
		class EventSource {
			onmessage?: (e: { data: string }) => void;
			constructor(readonly url: string) {
				listens.push(this);
			}
		}
		// happy-dom runs each script in a scope of its own, where a browser shares one, so the page's Idiomorph goes on the window as a browser has it
		const morph: unknown = window.eval(`${MORPH_SCRIPT.source};Idiomorph`);
		Object.assign(window, { EventSource, Idiomorph: morph });
		window.document.write(markup);
		return {
			doc: window.document,
			url: () => listens[0]?.url,
			focus: (id: string) => {
				const el = window.document.getElementById(id);
				if (!(el instanceof window.HTMLElement)) throw new Error(`the page has no ${id}`);
				el.focus();
			},
			focused: () => window.document.querySelector(':focus')?.id,
			send: (main: string) => listens[0]?.onmessage?.({ data: JSON.stringify(main) }),
			close: () => window.happyDOM.close()
		};
	}

	it('moves a Feature to its new group with no reload, and keeps focus on its window', async () => {
		const before = factory(await read(tracker()));
		const page = open(before.page());
		expect(page.url()).toBe('/factory/events');
		const groupOf = (id: string) =>
			page.doc.getElementById(id)?.closest('[data-group]')?.getAttribute('data-group');
		expect(groupOf('win-4')).toBe('queue');
		page.focus('win-4');
		building('4', 'Saved filters', ['built', 'waiting']);
		page.send(factory(await read(tracker())).main());
		expect(groupOf('win-4')).toBe('building');
		expect(page.focused()).toBe('win-4');
		expect(page.doc.querySelector('#group-queue b')?.textContent).toBe('0');
		// focus on a window the event did not move stays too
		page.focus('win-1');
		page.send(before.main());
		expect(page.focused()).toBe('win-1');
		await page.close();
	});

	it('leaves focus on the group’s name when its window leaves the wall', async () => {
		const page = open(factory(await read(tracker())).page());
		page.focus('win-5');
		const t = new FakeTracker('ann', () => at).add({
			id: '6',
			title: 'Invites',
			assignees: ['ann']
		});
		page.send(factory(await read(t)).main());
		expect(page.doc.getElementById('win-5')).toBeNull();
		expect(page.focused()).toBe('name-shelf');
		await page.close();
	});
});

describe('nightjar ui serving the factory', () => {
	it('answers the page at its own address and its content on its own stream', async () => {
		const ui = await startUi({ root, port: 0, now: () => at, alive: () => true, env: {} });
		try {
			const from = `http://127.0.0.1:${String(ui.port)}`;
			const page = await fetch(`${from}/factory?group=queue`);
			expect(page.status).toBe(200);
			expect(page.headers.get('content-security-policy')).toContain("connect-src 'self'");
			expect(await page.text()).toContain('data-events="/factory/events?group=queue"');
			const events = await fetch(`${from}/factory/events?group=queue`);
			expect(events.headers.get('content-type')).toBe('text/event-stream');
			await events.body?.cancel();
		} finally {
			await ui.close();
		}
	});
});
