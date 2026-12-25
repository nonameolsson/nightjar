// The factory page over a stand-in Tracker and Code host: its bar, headline, wall, list and open Feature, and its script in a simulated DOM.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MORPH_SCRIPT } from './browser-script.js';
import { featureMarker } from './build.js';
import { CAUSES } from './cause.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { ownLogin } from './fakes/login.js';
import { FakeTracker } from './fakes/tracker.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { fileLogbook } from './logbook.js';
import { readFactory } from './status-reader.js';
import { StatusFile } from './status.js';
import { drawFactory, renderPanels, startUi } from './ui.js';
import { factoryMain } from './ui-factory.js';
import { NO_LINKS, type Links } from './ui-links.js';
import { pullsView, watchPulls, type PullsView } from './ui-pulls.js';
import { readUpcoming, type TrackerLists } from './ui-tracker.js';
import { factoryAsk, wallOf } from './ui-wall.js';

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

const drafts = (...features: string[]) => pulls(features);
const mergedPull = (feature: string) => pulls([feature], true);
async function pulls(features: readonly string[], merged = false): Promise<PullsView> {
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
		if (merged) host.merge(pull, minutesAgo(30));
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
const links: Links = {
	...NO_LINKS,
	tracker: 'GitHub',
	issue: (id) => (/^\d+$/.test(id) ? `https://github.com/o/app/issues/${id}` : null)
};
// `query` is what the page's address asks for; `writes`: the server's page takes a Go and a call, as it does with a Tracker it may write to
const factory = (lists?: TrackerLists, code?: PullsView, query = '', writes = true) =>
	drawFactory(
		root,
		seen(),
		links,
		lists,
		true,
		code,
		{ repos: [], now: at, actions: writes },
		factoryAsk(new URLSearchParams(query))
	);

const status = () =>
	new StatusFile({
		path: join(root, '.factory', 'status.json'),
		spend: fileSpend(ledgerPath(root)),
		now: () => at,
		pid: 42,
		dailyUsd: 8
	});
function building(feature: string, title: string, states: readonly ('built' | 'waiting')[]): void {
	status().doing({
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

// what the page marks as listed or open, on the wall and in the list
const marksOf = (doc: Doc) =>
	[...doc.querySelectorAll('.fy-wall [aria-current], .fy-list [aria-current]')].map((a) => a.id);
// each part of the list: its name, and the words of each row
const listOf = (doc: Doc) =>
	[...doc.querySelectorAll('.fy-list .fy-rows')].map((ul) => ({
		name: ul.parentElement?.querySelector('h3')?.textContent,
		rows: [...ul.querySelectorAll('.fy-row')].map((r) => wordsOf(r))
	}));
const wordsOf = (el: { textContent: string } | null | undefined) =>
	(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const openOf = (doc: Doc) => {
	const pane = doc.getElementById('open');
	return {
		heading: wordsOf(pane?.querySelector('h2')),
		at: wordsOf(pane?.querySelector('.fy-at')),
		links: [...(pane?.querySelectorAll('.fy-links a') ?? [])].map((a) => [
			a.textContent,
			a.getAttribute('href')
		])
	};
};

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
		expect(doc.getElementById('win-5')?.getAttribute('href')).toBe(
			'/factory?group=shelf&feature=5'
		);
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
		// a group is looked through with the open Feature left open
		expect(more?.getAttribute('href')).toBe('/factory?group=shelf&feature=1');
		expect(doc.getElementById('name-shelf')?.getAttribute('href')).toBe(
			'/factory?group=shelf&feature=1'
		);

		const opened = documentOf(factory(lists, undefined, 'group=shelf&feature=5').page());
		expect(opened.getElementById('list-name')?.textContent).toBe('Shelf: 43 Features');
		expect(opened.querySelectorAll('.fy-rows > li')).toHaveLength(43);
		expect(marksOf(opened)).toEqual(['name-shelf', 'row-5']);
		// its window is among those not shown, which the "and N more" says
		expect(opened.getElementById('win-5')).toBeNull();
		expect(opened.getElementById('more-shelf')?.textContent).toBe(
			'and 31 more in Shelf, the open Feature among them'
		);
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
			ask: { group: null, feature: null, find: null },
			opened: () => undefined,
			links,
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

describe('the list of the factory', () => {
	const handed = (feature: string, cause: (typeof CAUSES)[number]) =>
		status().happened({
			kind: 'needs-info',
			feature,
			ticket: null,
			why: `Stopped over ${cause}.`,
			cause
		});

	it('shows Your move on arrival, in Today’s Cause families and order, with its first Feature open', async () => {
		const t = tracker();
		for (const [id, title, cause] of [
			['11', 'Search', 'question'],
			['12', 'Import', 'check'],
			['13', 'Alarms', 'tripwire']
		] as const) {
			t.add({ id, title, assignees: ['ann'], signals: ['needsInfo'] });
			handed(id, cause);
		}
		const lists = await read(t);
		const doc = documentOf(factory(lists).page());
		expect(doc.getElementById('list-name')?.textContent).toBe('Your move: 5 Features');
		expect(listOf(doc)).toEqual([
			{ name: 'Held for safety', rows: ['Alarms #13 Tripwire'] },
			{ name: 'Answer or decide', rows: ['Search #11 Question to answer'] },
			{ name: 'Fix the code', rows: ['Import #12 Check failed'] },
			{ name: 'Cause unknown', rows: ['Audit <log> #1 Cause unknown', 'Reports #2 Cause unknown'] }
		]);
		expect(marksOf(doc)).toEqual(['name-yours', 'win-13', 'row-13']);
		expect(doc.getElementById('open')?.getAttribute('data-open')).toBe('13');
		// Today has the same families in the same order
		const today = renderPanels(root, seen(), links, lists, true);
		const families = [...today.matchAll(/<h3 id="family-[^"]*"><i[^>]*><\/i>([^<]*)/g)].map((m) =>
			m[1]?.trim()
		);
		expect(listOf(doc).map((p) => p.name)).toEqual(families);
	});

	it('lists the group an address names and opens its Feature, and marks both on the wall and in the list', async () => {
		const lists = await read(tracker());
		const marks = (query: string) => {
			const doc = documentOf(factory(lists, undefined, query).page());
			return [doc.getElementById('list-name')?.textContent, ...marksOf(doc)];
		};
		// a window, a row, a group's name
		expect(marks('group=queue&feature=4')).toEqual([
			'Queue: 1 Feature',
			'name-queue',
			'win-4',
			'row-4'
		]);
		expect(marks('group=shelf&feature=4')).toEqual(['Shelf: 3 Features', 'win-4', 'name-shelf']);
		expect(marks('group=merged&feature=4')[0]).toBe('Merged');
		const doc = documentOf(factory(lists).page());
		expect(doc.getElementById('row-2')?.getAttribute('href')).toBe(
			'/factory?group=yours&feature=2'
		);
	});

	it('finds a Feature by title or number in every group, and says so when it finds none', async () => {
		const lists = await read(tracker());
		const found = (words: string) =>
			documentOf(factory(lists, undefined, `find=${encodeURIComponent(words)}`).page());
		const doc = found('it');
		expect(doc.getElementById('list-name')?.textContent).toBe('2 Features found');
		expect(listOf(doc)).toEqual([
			{ name: 'Your move', rows: ['Audit <log> #1 Cause unknown'] },
			{ name: 'Shelf', rows: ['Invites #6 Shelf, no Go yet'] }
		]);
		expect(doc.getElementById('find')?.getAttribute('value')).toBe('it');
		// a row found keeps the search as it opens
		expect(doc.getElementById('row-6')?.getAttribute('href')).toBe(
			'/factory?group=yours&feature=6&find=it'
		);
		expect(listOf(found('#4'))).toEqual([
			{ name: 'Queue', rows: ['Saved filters #4 Queue, number 1'] }
		]);
		const none = found('<nothing>');
		expect(none.getElementById('list-name')?.textContent).toBe('0 Features found');
		expect(none.querySelector('.fy-empty')?.textContent).toBe('No Feature matches “<nothing>”.');
	});

	it('tells two Features of two repos with the same number apart, and opens each its own', async () => {
		const t = new FakeTracker('ann', () => at)
			.add({ id: '12', title: 'Here', assignees: ['ann'] })
			.add({ id: 'o/other#12', title: 'There', assignees: ['ann'] });
		const lists = await read(t);
		const doc = documentOf(factory(lists, undefined, 'group=shelf').page());
		expect(listOf(doc)[0]?.rows.sort()).toEqual([
			'Here #12 Shelf, no Go yet',
			'There o/other#12 Shelf, no Go yet o/other'
		]);
		for (const [id, title] of [
			['12', 'Here'],
			['o/other#12', 'There']
		] as const) {
			const href = doc.getElementById(`row-${id}`)?.getAttribute('href') ?? '';
			const opened = documentOf(factory(lists, undefined, href.split('?')[1]).page());
			expect(openOf(opened).heading).toBe(title);
			expect(marksOf(opened)).toEqual(['name-shelf', `win-${id}`, `row-${id}`]);
		}
	});

	it('names what is building and which pull requests are ready to read, with nothing in Your move', async () => {
		building('7', 'Imports', ['built']);
		const t = new FakeTracker('ann', () => at).add({
			id: '3',
			title: 'Alerts',
			assignees: ['ann']
		});
		const doc = documentOf(factory(await read(t), await drafts('3')).page());
		expect(doc.querySelector('.fy-empty')?.textContent).toBe('Nothing needs you.');
		expect(listOf(doc)).toEqual([
			{ name: 'Building now', rows: ['Imports #7 Building, 1 of 1 Ticket built'] },
			{ name: 'Pull requests ready to read', rows: ['Alerts #3 Pull request, draft'] }
		]);
		expect(openOf(doc).heading).toBe('No Feature is open');
	});

	it('says that nothing is building and nothing is ready, where that is so', async () => {
		const t = new FakeTracker('ann', () => at).add({
			id: '5',
			title: 'Exports',
			assignees: ['ann']
		});
		const doc = documentOf(factory(await read(t)).page());
		expect(doc.querySelector('.fy-empty')?.textContent).toBe(
			'Nothing needs you. Nothing is building, and no pull request is ready to read.'
		);
	});
});

describe('the open Feature of the factory', () => {
	// the words and the order of a Feature's box and Open issues, the drawer's links at its foot left out, which stand at the head here
	const saidIn = (root: ReturnType<Doc['querySelector']>) => {
		for (const el of root?.querySelectorAll('.dfoot') ?? []) el.remove();
		return ['.move', '.dissues', '.track'].map((part) => wordsOf(root?.querySelector(part)));
	};

	it.each(CAUSES.flatMap((cause) => [true, false].map((writes) => [cause, writes] as const)))(
		'shows a Feature stopped over %s in the drawer’s words and order (the page writes: %s)',
		async (cause, writes) => {
			status().happened({
				kind: 'needs-info',
				feature: '1',
				ticket: null,
				why: 'the token is `logged`',
				next: ['Rotate the token.'],
				cause,
				open: [{ text: 'the token is logged', fix: 'person', axis: 'standards', path: 'src/a.ts' }],
				...(cause === 'review' || cause === 'tripwire'
					? {
							steps: [
								{ cause: 'tripwire', tripwires: [{ file: 'package.json', content: 'abc' }] },
								{ cause: 'review', issues: [0] }
							]
						}
					: {})
			});
			const lists = await read(tracker());
			const code = await drafts('2');
			const doc = documentOf(factory(lists, code, 'feature=1', writes).page());
			const today = documentOf(
				renderPanels(root, seen(), links, lists, true, undefined, code, {
					repos: [],
					now: at,
					actions: writes
				})
			);
			const drawer = today.querySelector('.drawers [data-drawer="1"]');
			const pane = doc.getElementById('open');
			const said = saidIn(pane);
			expect(said).toEqual(saidIn(drawer));
			expect(said[0]).toContain('Your move');
			expect(said[1]).toContain('the token is logged');
			// the heading is the first step the drawer names
			const first = drawer?.querySelector('.dname');
			const { heading } = openOf(doc);
			expect(heading).not.toBe('');
			expect(wordsOf(first).startsWith(heading), heading).toBe(true);
			// it reads: nothing in it writes, and each press is a link to where today's page takes it
			expect(pane?.querySelectorAll('[data-cgo], [data-ctake], [data-tripwire-call]')).toHaveLength(
				0
			);
		}
	);

	it('links each press to where today’s page takes it', async () => {
		const acts = async (query: string, given?: string) => {
			const doc = documentOf(
				drawFactory(
					root,
					seen(),
					links,
					await read(tracker()),
					true,
					undefined,
					{ repos: [], now: at, actions: true, given: new Set(given === undefined ? [] : [given]) },
					factoryAsk(new URLSearchParams(query))
				).page()
			);
			return [...doc.querySelectorAll('#open a.act')].map((a) => [
				a.textContent,
				a.getAttribute('href')
			]);
		};
		expect(await acts('feature=5')).toContainEqual(['Give the Go', '/#board']);
		expect(await acts('feature=1')).toContainEqual(['Give the Go', '/#yrow-1']);
		expect(await acts('feature=4', '4')).toContainEqual(['Take it back', '/#board']);
		status().happened({
			kind: 'needs-info',
			feature: '1',
			ticket: null,
			why: 'it changed package.json',
			cause: 'tripwire',
			steps: [{ cause: 'tripwire', tripwires: [{ file: 'package.json', content: 'abc' }] }]
		});
		const held = await acts('feature=1');
		expect(held).toContainEqual(['Keep this change', '/features/1']);
		expect(held).toContainEqual(['Undo it', '/features/1']);
	});

	it.each([
		['7', 'Imports', 'Building, 1 of 2 Tickets built', 'Building'],
		['4', 'Saved filters', 'Queue, number 1', 'Queue'],
		['5', 'Exports', 'Shelf, no Go yet', 'Shelf'],
		['3', 'Alerts', 'Pull request, draft', 'Pull request']
	])(
		'opens #%s, %s, with where it is, its Tickets and its cost',
		async (id, title, state, stage) => {
			building('7', 'Imports', ['built', 'waiting']);
			const doc = documentOf(
				factory(await read(tracker()), await drafts('3'), `feature=${id}`).page()
			);
			expect(openOf(doc)).toMatchObject({
				heading: title,
				at: `#${id} · ${state}`.replace(' ·', '')
			});
			const pane = doc.getElementById('open');
			expect(wordsOf(pane?.querySelector('.track .here'))).toContain(stage);
			expect(wordsOf(pane)).toContain('Tickets');
			expect(wordsOf(pane)).toContain('Cost');
		}
	);

	it('opens a merged Feature with where it is, its Tickets and its cost', async () => {
		const merged = await mergedPull('9');
		const doc = documentOf(factory(await read(tracker()), merged, 'feature=9').page());
		expect(marksOf(doc)).toContain('win-9');
		const pane = doc.getElementById('open');
		expect(wordsOf(pane?.querySelector('.track .here'))).toContain('Merged');
		expect(wordsOf(pane?.querySelector('.dbuild'))).toMatch(/Tickets.*Cost/);
	});

	it('links its Logbook, its issue and its pull request, each where it has one', async () => {
		const code = await drafts('2', '3');
		const lists = await read(tracker());
		const of = (query: string) => openOf(documentOf(factory(lists, code, query).page())).links;
		expect(of('feature=5')).toEqual([
			['Logbook', '/features/5'],
			['Issue on GitHub', 'https://github.com/o/app/issues/5']
		]);
		for (const id of ['2', '3'])
			expect(of(`feature=${id}`)).toEqual([
				['Logbook', `/features/${id}`],
				['Issue on GitHub', `https://github.com/o/app/issues/${id}`],
				['Pull request', expect.stringMatching(/^https:\/\//)]
			]);
	});

	it('says that it does not know a Feature an address names, beside the list', async () => {
		const doc = documentOf(
			factory(await read(tracker()), undefined, 'group=yours&feature=999').page()
		);
		expect(openOf(doc).heading).toBe('The page does not know Feature #999');
		expect(listOf(doc)[0]?.rows).toHaveLength(2);
		expect(marksOf(doc)).toEqual(['name-yours']);
		// so does a page with no Feature at all
		const empty = await read(new FakeTracker('ann', () => at));
		expect(openOf(documentOf(factory(empty, undefined, 'feature=999').page())).heading).toBe(
			'The page does not know Feature #999'
		);
	});

	it('shows why a run will not build an item with the Go, and how to fix it', async () => {
		const { last } = await read(tracker());
		if (last === null) throw new Error('the Tracker gave no answer');
		const why = 'would be skipped: it names o/other';
		const lists = {
			last: {
				...last,
				notBuilding: {
					items: [{ id: '4', title: 'Saved filters', why }],
					cannotSee: false,
					moves: []
				}
			},
			fault: null
		};
		const doc = documentOf(factory(lists, undefined, 'feature=4').page());
		expect(openOf(doc)).toMatchObject({ heading: 'Not building' });
		expect(wordsOf(doc.getElementById('open'))).toContain(why);
	});
});

describe('the script of the factory', () => {
	// The page at an address in a real DOM with its scripts run. `draw` answers its stream as the server does: at once with what the address asks for, and again for each `event`.
	function open(draw: (query: string) => { page: () => string; main: () => string }, query = '') {
		const window = new Window({
			url: `http://127.0.0.1/factory${query}`,
			settings: {
				enableJavaScriptEvaluation: true,
				suppressInsecureJavaScriptEnvironmentWarning: true
			}
		});
		const listens: EventSource[] = [];
		const reads: string[] = [];
		class EventSource {
			onmessage?: (e: { data: string }) => void;
			closed = false;
			constructor(readonly url: string) {
				listens.push(this);
			}
			close() {
				this.closed = true;
			}
		}
		const fetch = (url: string) => {
			reads.push(url);
			return Promise.resolve({
				ok: true,
				text: () =>
					Promise.resolve(
						`<h2>${url}</h2><details class="fold" data-key="fold-spec"><summary>Spec</summary></details><details class="fold" data-key="fold-tickets"><summary id="tickets">Tickets</summary></details>`
					)
			});
		};
		// happy-dom runs each script in a scope of its own, where a browser shares one, so the page's Idiomorph goes on the window as a browser has it
		const morph: unknown = window.eval(`${MORPH_SCRIPT.source};Idiomorph`);
		Object.assign(window, { EventSource, Idiomorph: morph, fetch });
		window.document.write(draw(query).page());
		const element = (id: string) => {
			const el = window.document.getElementById(id);
			if (!(el instanceof window.HTMLElement)) throw new Error(`the page has no ${id}`);
			return el;
		};
		const stream = () => listens.filter((l) => !l.closed);
		const asked = () => stream()[0]?.url.split('/events')[1] ?? '';
		const event = () => stream()[0]?.onmessage?.({ data: JSON.stringify(draw(asked()).main()) });
		return {
			doc: window.document,
			window,
			reads,
			element,
			streams: () => stream().map((l) => l.url),
			address: () => window.location.search,
			event,
			// presses a link, and the stream it opens answers
			press: (id: string) => {
				element(id).click();
				event();
			},
			key: (key: string, on = window.document.activeElement) =>
				on.dispatchEvent(
					new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
				),
			type: (words: string) => {
				const field = element('find');
				if (!(field instanceof window.HTMLInputElement)) throw new Error('no search field');
				field.focus();
				field.value = words;
				field.dispatchEvent(new window.Event('input', { bubbles: true }));
			},
			focused: () => window.document.activeElement.id,
			opened: () => window.document.getElementById('open')?.getAttribute('data-open'),
			close: () => window.happyDOM.close()
		};
	}
	const drawn = async (t = tracker(), code?: PullsView) => {
		const lists = await read(t);
		return (query: string) => factory(lists, code, query);
	};

	it('listens at the address of what is open, and makes a bare address name it', async () => {
		const page = open(await drawn());
		expect(page.address()).toBe('?group=yours&feature=1');
		expect(page.streams()).toEqual(['/factory/events?group=yours&feature=1']);
		await page.close();
	});

	it('opens what a press names with no reload, and Back returns to what was open', async () => {
		const page = open(await drawn());
		page.press('win-5');
		expect(page.address()).toBe('?group=shelf&feature=5');
		expect(page.opened()).toBe('5');
		expect(marksOf(page.doc)).toEqual(['name-shelf', 'win-5', 'row-5']);
		page.press('name-queue');
		expect(marksOf(page.doc)).toEqual(['name-queue', 'win-5']);
		page.press('row-4');
		expect(page.opened()).toBe('4');
		// one stream at a time
		expect(page.streams()).toHaveLength(1);
		// a reload of the address draws the same
		const again = documentOf(factory(await read(tracker()), undefined, page.address()).page());
		expect(marksOf(again)).toEqual(marksOf(page.doc));
		// Back, as a browser does it: the address first, then the news of it
		page.window.history.replaceState(null, '', '/factory?group=shelf&feature=5');
		page.window.dispatchEvent(new page.window.Event('popstate'));
		page.event();
		expect(marksOf(page.doc)).toEqual(['name-shelf', 'win-5', 'row-5']);
		await page.close();
	});

	it('leaves a press for a new tab to the browser', async () => {
		const page = open(await drawn());
		const press = new page.window.MouseEvent('click', {
			bubbles: true,
			cancelable: true,
			metaKey: true
		});
		page.element('win-5').dispatchEvent(press);
		expect(press.defaultPrevented).toBe(false);
		expect(page.streams()).toEqual(['/factory/events?group=yours&feature=1']);
		await page.close();
	});

	it('steps through the list with j, k and the arrows, and opens where the keys rest', async () => {
		const page = open(await drawn());
		page.key('j');
		expect(page.focused()).toBe('row-2');
		expect(marksOf(page.doc)).toEqual(['name-yours', 'win-2', 'row-2']);
		await vi.waitFor(() => {
			expect(page.address()).toBe('?group=yours&feature=2');
		});
		page.event();
		expect(page.opened()).toBe('2');
		expect(page.focused()).toBe('row-2');
		// the last row is the end of the list
		page.key('ArrowDown');
		expect(page.focused()).toBe('row-2');
		page.key('ArrowUp');
		expect(page.focused()).toBe('row-1');
		page.key('ArrowDown');
		page.key('k');
		expect(page.focused()).toBe('row-1');
		await page.close();
	});

	it('leaves the keys alone while the person types, and with a modifier', async () => {
		const page = open(await drawn());
		page.element('find').focus();
		for (const key of ['j', 'k', 'ArrowDown', 'ArrowUp']) {
			expect(page.key(key), key).toBe(true);
			expect(page.focused()).toBe('find');
		}
		const back = new page.window.KeyboardEvent('keydown', {
			key: 'ArrowDown',
			altKey: true,
			bubbles: true,
			cancelable: true
		});
		expect(page.doc.body.dispatchEvent(back)).toBe(true);
		expect(marksOf(page.doc)).toEqual(['name-yours', 'win-1', 'row-1']);
		await page.close();
	});

	it('finds as the person types, and keeps their words, their focus and the open Feature', async () => {
		const page = open(await drawn());
		page.type('exp');
		await vi.waitFor(() => {
			expect(page.address()).toBe('?group=yours&feature=1&find=exp');
		});
		// typed on before the answer came
		page.type('expo');
		page.event();
		expect(listOf(page.doc)).toEqual([{ name: 'Shelf', rows: ['Exports #5 Shelf, no Go yet'] }]);
		expect(page.element('find')).toMatchObject({ value: 'expo' });
		expect(page.focused()).toBe('find');
		expect(page.opened()).toBe('1');
		page.type('');
		await vi.waitFor(() => {
			expect(page.address()).toBe('?group=yours&feature=1');
		});
		await page.close();
	});

	it('reads the open Feature’s spec and Tickets once, shows its Tickets, and keeps them and their folds through an event', async () => {
		const page = open(await drawn());
		await vi.waitFor(() => {
			expect(page.doc.getElementById('tickets')).not.toBeNull();
		});
		expect(page.reads).toEqual(['/feature?id=1']);
		const fold = (key: string) => page.doc.querySelector(`#open details[data-key="${key}"]`);
		expect(fold('fold-tickets')?.hasAttribute('open')).toBe(true);
		fold('fold-spec')?.setAttribute('open', '');
		page.element('tickets').focus();
		const kept = page.doc.getElementById('tickets');
		page.event();
		expect(page.doc.getElementById('tickets')).toBe(kept);
		expect(fold('fold-spec')?.hasAttribute('open')).toBe(true);
		expect(page.focused()).toBe('tickets');
		expect(page.reads).toHaveLength(1);
		// another Feature is read for itself
		page.press('win-5');
		await vi.waitFor(() => {
			expect(page.reads).toEqual(['/feature?id=1', '/feature?id=5']);
		});
		await page.close();
	});

	it('keeps the open Feature, the search, the focus and the scroll when an event moves it to another group', async () => {
		let draw = await drawn();
		const page = open((query) => draw(query), '?group=queue&feature=4&find=fil');
		const pane = page.element('open');
		pane.scrollTop = 40;
		page.element('row-4').focus();
		building('4', 'Saved filters', ['built', 'waiting']);
		draw = await drawn();
		page.event();
		expect(page.address()).toBe('?group=queue&feature=4&find=fil');
		expect(page.opened()).toBe('4');
		expect(wordsOf(page.doc.querySelector('.fy-at'))).toBe('#4 Building, 1 of 2 Tickets built');
		expect(page.doc.getElementById('win-4')?.closest('[data-group]')?.id ?? '').toBe('');
		expect(groupsOf(page.doc)[1]?.windows).toHaveLength(1);
		expect(page.element('find')).toMatchObject({ value: 'fil' });
		expect(page.focused()).toBe('row-4');
		expect(page.doc.getElementById('open')).toBe(pane);
		expect(pane.scrollTop).toBe(40);
		await page.close();
	});

	it('moves a Feature to its new group with no reload, and keeps focus on its window', async () => {
		const before = await drawn();
		let draw = before;
		const page = open((query) => draw(query));
		const groupOf = (id: string) =>
			page.doc.getElementById(id)?.closest('[data-group]')?.getAttribute('data-group');
		expect(groupOf('win-4')).toBe('queue');
		page.element('win-4').focus();
		building('4', 'Saved filters', ['built', 'waiting']);
		draw = await drawn();
		page.event();
		expect(groupOf('win-4')).toBe('building');
		expect(page.focused()).toBe('win-4');
		expect(page.doc.querySelector('#group-queue b')?.textContent).toBe('0');
		// focus on a window the event did not move stays too
		page.element('win-1').focus();
		draw = before;
		page.event();
		expect(page.focused()).toBe('win-1');
		await page.close();
	});

	it('leaves focus on the group’s name when its window leaves the wall, and on the list when its row does', async () => {
		const all = await drawn();
		const fewer = await drawn(
			new FakeTracker('ann', () => at).add({ id: '6', title: 'Invites', assignees: ['ann'] })
		);
		let draw = all;
		const page = open((query) => draw(query), '?group=shelf&feature=6');
		page.element('win-5').focus();
		draw = fewer;
		page.event();
		expect(page.doc.getElementById('win-5')).toBeNull();
		expect(page.focused()).toBe('name-shelf');
		draw = all;
		page.event();
		page.element('row-5').focus();
		draw = fewer;
		page.event();
		expect(page.focused()).toBe('list');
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
			expect(await page.text()).toContain('data-at="?group=queue"');
			const events = await fetch(`${from}/factory/events?group=queue`);
			expect(events.headers.get('content-type')).toBe('text/event-stream');
			await events.body?.cancel();
		} finally {
			await ui.close();
		}
	});
});
