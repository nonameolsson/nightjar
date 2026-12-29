// The factory page over a stand-in Tracker and Code host: its bar, headline, wall, list and open Feature, and its script in a simulated DOM.
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fromPartial } from '@total-typescript/shoehorn';
import { Element as DomElement, HTMLElement as DomHTMLElement, Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withStyles } from './fakes/page-style.js';
import { MORPH_SCRIPT } from './browser-script.js';
import { featureMarker } from './build.js';
import { CAUSES } from './cause.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { ownLogin } from './fakes/login.js';
import { FakeTracker } from './fakes/tracker.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { fileLogbook, logbookPath, type Decision } from './logbook.js';
import { readFactory } from './status-reader.js';
import { StatusFile } from './status.js';
import type { GuardedChange } from './guarded-change.js';
import { readLogbook } from './logbook-reader.js';
import { repoLine } from './repo-line.js';
import type { HandBackStep, OpenIssue } from './status-shape.js';
import { recordSent, sentReplies } from './ui-reply.js';
import {
	detailsPart,
	drawFactory,
	entriesPart,
	logbookMain,
	logbookShown,
	mapPart,
	renderPanels,
	sessionChanges,
	sessionMain,
	sessionShown,
	sessionUpdate,
	startUi,
	summaryPart
} from './ui.js';
import { factoryMain } from './ui-factory.js';
import { namedIn, NO_LINKS, type Links } from './ui-links.js';
import { TABS_SCRIPT, tabsHtml } from './ui-logbook-tabs.js';
import { pullsView, watchPulls, type PullsView } from './ui-pulls.js';
import { clock } from './ui-reads.js';
import { SHELF_MAX } from './tracker.js';
import { readUpcoming, type TrackerLists } from './ui-tracker.js';
import { sessionPassages } from './passages.js';
import type { SessionWhere } from './session-where.js';
import { transcriptDetail } from './ui-transcript.js';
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
// `query` is what the page's address asks for; `writes`: the server's page takes a Go and a call, as it does with a Tracker it may write to; `given`: the Features it gave the Go
const factory = (
	lists?: TrackerLists,
	code?: PullsView,
	query = '',
	writes = true,
	given: ReadonlySet<string> = new Set(),
	// what else the server's page takes: a pick on an Open issue, and the change to a guarded file
	more: Partial<Parameters<typeof drawFactory>[6]> = {},
	// the Tracker's own list of the person's issues
	issues: string | null = null
) =>
	drawFactory(
		root,
		seen(),
		{ ...links, issues },
		lists,
		true,
		code,
		{ repos: [], now: at, actions: writes, given, ...more },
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
	window.document.write(withStyles(markup));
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
			[...doc.querySelectorAll('a')]
				.find((a) => a.textContent === 'How this works')
				?.getAttribute('href')
		).toBe('/docs/try-the-factory?from=%2Ffactory');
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
			['Docs', '/docs']
		]);
		// a phone has them behind one Menu button: a popover, which the browser opens by keyboard, closes with Escape and gives the focus back from
		const pages = doc.getElementById('fy-pages');
		expect(pages?.getAttribute('popover')).toBe('');
		const menu = doc.querySelector('button.fy-menu');
		expect([menu?.textContent, menu?.getAttribute('popovertarget')]).toEqual(['Menu', 'fy-pages']);
		// the button comes right before its pages, so Tab goes from one into the other
		expect(menu?.nextElementSibling).toBe(pages);
		// whose factory it is is read before them, the repo right after the name, as a phone shows it under it
		expect([...(doc.querySelector('.fy-bar')?.children ?? [])].map((c) => c.className)).toEqual([
			'fy-whose',
			'fy-back',
			'fy-menu',
			'fy-pages'
		]);
		expect(doc.querySelector('.fy-whose > .fy-name + .fy-repo')).not.toBeNull();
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
			'/factory?group=shelf&feature=5&tab=summary'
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

	it('says that a Tracker whose first read failed could not be read, and why, where one not read yet says so', async () => {
		const why = 'gh could not list: Get "https://api.github.com/x": dial tcp: connection refused';
		const fault = { at: at.toISOString(), why };
		const notes = (doc: Doc) =>
			['yours', 'queue', 'shelf', 'merged'].map(
				(key) => doc.querySelector(`[data-group="${key}"] .fy-note`)?.textContent
			);
		const code = pullsView(root, { reader: 'unread', fault: null }, at);
		const failed = documentOf(factory({ last: null, fault }, code).page());
		const none = 'could not be read';
		// the Code host fills Merged, and is not read yet
		expect(notes(failed)).toEqual([none, none, none, 'not read yet']);
		expect(wordsOf(failed.querySelector('.fy-empty'))).toBe('Your move: could not be read.');
		expect(openOf(failed).heading).toBe('The Tracker could not be read');
		expect(wordsOf(failed.getElementById('open'))).toContain(
			'gh could not list: no connection to api.github.com'
		);
		// so it says of a Feature its address names
		const named = documentOf(factory({ last: null, fault }, code, 'feature=5').page());
		expect(wordsOf(named.getElementById('open'))).toContain(
			'The Tracker could not be read: gh could not list: no connection to api.github.com'
		);
		// before any read has ended
		const reading = documentOf(factory({ last: null, fault: null }, code).page());
		expect(notes(reading)).toEqual(Array.from({ length: 4 }, () => 'not read yet'));
		expect(openOf(reading).heading).toBe('No Feature is open');
		// a Code host whose first read failed, beside a Tracker that was read
		const host = pullsView(root, { reader: 'full', fault: { ...fault, why: 'down' } }, at);
		const merged = documentOf(factory(await read(tracker()), host, 'group=merged').page());
		expect(notes(merged)).toEqual([undefined, undefined, undefined, none]);
		expect(openOf(merged).heading).toBe('The Code host could not be read');
	});

	it('says that there is no Feature at all, that nothing needs the person, and what it does not know', async () => {
		const lists = await read(new FakeTracker('ann', () => at));
		const empty = factoryMain({
			wall: wallOf(
				{
					waiting: [],
					waitingRead: true,
					trackerCannotList: false,
					building: [],
					pull: [],
					queue: [],
					shelf: [],
					shelfTotal: 0,
					shelfCannotList: false,
					merged: []
				},
				{ known: true, notBuilding: [], gap: null }
			),
			ask: {
				group: null,
				feature: null,
				repo: null,
				tab: null,
				part: null,
				session: null,
				find: null,
				after: []
			},
			opened: () => undefined,
			session: () => null,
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
		const code = await drafts();
		const found = (words: string) =>
			documentOf(factory(lists, code, `find=${encodeURIComponent(words)}`).page());
		const doc = found('it');
		expect(doc.getElementById('list-name')?.textContent).toBe('2 Features found');
		expect(listOf(doc)).toEqual([
			{ name: 'Your move', rows: ['Audit <log> #1 Cause unknown'] },
			{ name: 'Shelf', rows: ['Invites #6 Shelf, no Go yet'] }
		]);
		expect(doc.getElementById('find')?.getAttribute('value')).toBe('it');
		// a row found keeps the search as it opens
		expect(doc.getElementById('row-6')?.getAttribute('href')).toBe(
			'/factory?group=yours&feature=6&tab=summary&find=it'
		);
		expect(listOf(found('#4'))).toEqual([
			{ name: 'Queue', rows: ['Saved filters #4 Queue, number 1'] }
		]);
		const none = found('<nothing>');
		expect(none.getElementById('list-name')?.textContent).toBe('0 Features found');
		expect([...none.querySelectorAll('.fy-empty')].map(wordsOf)).toEqual([
			'No Feature matches “<nothing>”.'
		]);
	});

	it('says which lists a search could not look through, whether or not it found some', async () => {
		const { last } = await read(tracker());
		if (last === null) throw new Error('the Tracker gave no answer');
		const lists = { last: { ...last, shelf: null }, fault: null };
		const skipped =
			'Not searched: Shelf (not available from this Tracker), Merged (not available from this Code host).';
		const said = (words: string) => {
			const doc = documentOf(factory(lists, undefined, `find=${words}`).page());
			return [
				doc.getElementById('list-name')?.textContent,
				...[...doc.querySelectorAll('.fy-empty')].map(wordsOf)
			];
		};
		expect(said('invites')).toEqual([
			'0 Features found in what is read',
			'No Feature the page has read matches “invites”.',
			skipped
		]);
		expect(said('audit')).toEqual(['1 Feature found in what is read', skipped]);
		// nothing is known of a list while the page reads no Tracker
		const off = documentOf(factory(undefined, undefined, 'find=audit').page());
		expect(wordsOf(off.querySelector('.fy-list > :last-child'))).toContain(
			'Queue (not known while Nightjar is off)'
		);
	});

	it('says how many Features of a cut Shelf a search did not look through, with a link to the Tracker', async () => {
		const t = tracker();
		for (let i = 0; i < SHELF_MAX; i++)
			t.add({ id: String(100 + i), title: `Idea ${String(i)}`, assignees: ['ann'] });
		const issues = 'https://github.com/o/app/issues';
		const lists = await read(t);
		const shown = factory(lists, await drafts(), 'find=exports', true, new Set(), {}, issues);
		const doc = documentOf(shown.page());
		expect([...doc.querySelectorAll('.fy-empty')].map(wordsOf)).toEqual([
			'No Feature the page has read matches “exports”.',
			'Not searched: 3 more in Shelf on the Tracker.'
		]);
		expect(doc.querySelector('.fy-empty > a')?.getAttribute('href')).toBe(issues);
	});

	it('says that a search did not look through a title not read, nor the items no run will build', async () => {
		building('7', '', []);
		const { last } = await read(tracker());
		if (last === null) throw new Error('the Tracker gave no answer');
		const lists = { last: { ...last, notBuilding: { unread: 'refused' } }, fault: null };
		const doc = documentOf(factory(lists, await drafts(), 'find=imports').page());
		expect([...doc.querySelectorAll('.fy-empty')].map(wordsOf)).toEqual([
			'No Feature the page has read matches “imports”.',
			'Could not read which items with the Go will not build: refused',
			'Not searched: 1 title not read yet.'
		]);
	});

	it('never says that a pull request known only from a Logbook is ready to read', async () => {
		await drafts('3');
		const t = new FakeTracker('ann', () => at).add({
			id: '3',
			title: 'Alerts',
			assignees: ['ann']
		});
		const doc = documentOf(factory(await read(t)).page());
		expect(listOf(doc)).toEqual([
			{
				name: 'Pull requests not read yet',
				rows: ['Alerts #3 Pull request, its state is not read yet']
			}
		]);
		expect(wordsOf(doc.getElementById('open'))).not.toContain('ready to read');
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

	it('names the repo in every id in one form where the page spans repos, and says the repo again only where a Feature builds elsewhere', async () => {
		const t = new FakeTracker('ann', () => at)
			.add({ id: '12', title: 'Here', assignees: ['ann'] })
			.add({ id: 'o/other#12', title: 'There', assignees: ['ann'] })
			.add({ id: '13', title: 'Sent', body: repoLine('o/other'), assignees: ['ann'] });
		const page = drawFactory(
			root,
			seen(),
			{ ...links, named: namedIn('o/app') },
			await read(t),
			true,
			undefined,
			{ repos: [], now: at },
			factoryAsk(new URLSearchParams('group=shelf&feature=o/other%2312'))
		).page();
		const doc = documentOf(page);
		expect(listOf(doc)[0]?.rows.sort()).toEqual([
			'Here app#12 Shelf, no Go yet',
			'Sent app#13 Shelf, no Go yet o/other',
			'There other#12 Shelf, no Go yet'
		]);
		expect(doc.getElementById('open')?.getAttribute('data-name')).toBe('There other#12');
	});

	it('names the repo a `**Repo:**` line gives a Feature, on the Shelf, in the Queue and in Your move alike', async () => {
		const body = repoLine('o/other');
		const t = new FakeTracker('ann', () => at)
			.add({ id: '1', title: 'Asks', body, assignees: ['ann'], signals: ['needsInfo'] })
			.add({ id: '2', title: 'Waits', body, assignees: ['ann'], signals: ['go'] })
			.add({ id: '3', title: 'Idea', body, assignees: ['ann'] })
			.add({ id: '4', title: 'Here', assignees: ['ann'] });
		const lists = await read(t);
		const doc = documentOf(factory(lists, undefined, 'group=shelf').page());
		expect(listOf(doc)[0]?.rows.sort()).toEqual([
			'Here #4 Shelf, no Go yet',
			'Idea #3 Shelf, no Go yet o/other'
		]);
		const repoAt = (id: string) => doc.querySelector(`#win-${id} .fy-short`)?.textContent;
		expect(['1', '2', '3', '4'].map(repoAt)).toEqual(['other', 'other', 'other', undefined]);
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
		// the page says it is done, and the same two things beside the list
		expect(openOf(doc).heading).toBe('Nothing waits on you');
		expect(
			[...doc.querySelectorAll('#open .fy-rest')].map((p) => [
				p.querySelector('h3')?.textContent,
				...[...p.querySelectorAll('a')].flatMap((a) => [a.textContent, a.getAttribute('href')])
			])
		).toEqual([
			['Building now', 'Imports #7', '/factory?feature=7&tab=summary'],
			['Pull requests ready to read', 'Alerts #3', '/factory?feature=3&tab=summary']
		]);
		// an empty group beside it is not the end of the work
		const queue = documentOf(factory(await read(t), undefined, 'group=queue').page());
		expect(openOf(queue).heading).toBe('No Feature is open');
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
		expect(wordsOf(doc.getElementById('open'))).toContain('You can close this page.');
	});

	it.each([
		[
			{ unread: 'the Tracker <refused>' },
			'Could not read which items with the Go will not build: the Tracker <refused>'
		],
		[
			{ items: [], cannotSee: true, moves: [] },
			'This Tracker cannot list the items that carry the Go and are not assigned to you, so none of those is named here.'
		]
	])(
		'never says that nothing waits where the items no run will build are not all known: %j',
		async (notBuilding, gap) => {
			const shelved = { id: '5', title: 'Exports', assignees: ['ann'] };
			const pageOf = async (t: FakeTracker, query = '') => {
				const { last } = await read(t);
				if (last === null) throw new Error('the Tracker gave no answer');
				const lists = { last: { ...last, notBuilding }, fault: null };
				return documentOf(factory(lists, undefined, query).page());
			};
			// with no Feature at all as with one on the Shelf
			for (const t of [
				new FakeTracker('ann', () => at),
				new FakeTracker('ann', () => at).add(shelved)
			]) {
				const doc = await pageOf(t);
				expect(doc.querySelector('h1')?.textContent).toBe('Nothing is known to need you');
				expect([...doc.querySelectorAll('.fy-empty')].map(wordsOf)).toEqual([
					'Nothing is known to need you. Nothing is building, and no pull request is ready to read.',
					gap
				]);
				expect(openOf(doc).heading).toBe('Nothing is known to wait on you');
				const pane = wordsOf(doc.getElementById('open'));
				expect(pane).toContain(gap);
				expect(pane).not.toContain('You can close this page');
				expect(doc.querySelector('.fy-none')).toBeNull();
			}
			// under the rows of a Your move that holds some, and in no other group's list
			const some = await pageOf(tracker());
			expect(some.querySelector('h1')?.textContent).toBe('2 Features need you');
			expect(wordsOf(some.querySelector('.fy-list > :last-child'))).toBe(gap);
			expect(
				wordsOf((await pageOf(tracker(), 'group=shelf')).getElementById('list'))
			).not.toContain(gap);
		}
	);

	it('says that a Tracker cannot list what waits, and never that nothing does', async () => {
		const gap = 'The list of what waits on you is not available from this Tracker.';
		const shelved = { id: '5', title: 'Exports', assignees: ['ann'] };
		const pageOf = async (t: FakeTracker, query = '') => {
			const { last } = await read(t);
			if (last === null) throw new Error('the Tracker gave no answer');
			const lists = { last: { ...last, waiting: [], trackerCannotList: true }, fault: null };
			return documentOf(factory(lists, undefined, query).page());
		};
		// with no Feature at all as with one on the Shelf
		for (const t of [
			new FakeTracker('ann', () => at),
			new FakeTracker('ann', () => at).add(shelved)
		]) {
			const doc = await pageOf(t);
			expect(doc.querySelector('h1')?.textContent).toBe('Nothing is known to need you');
			expect([...doc.querySelectorAll('.fy-empty')].map(wordsOf)).toEqual([
				'Nothing is known to need you. Nothing is building, and no pull request is ready to read.',
				gap
			]);
			expect(openOf(doc).heading).toBe('Nothing is known to wait on you');
			expect(wordsOf(doc.querySelector('#open .fy-lacks'))).toBe(gap);
			const words = wordsOf(doc.getElementById('factory'));
			expect(words).not.toContain('Nothing needs you');
			expect(words).not.toContain('Nothing waits on you');
			expect(words).not.toContain('You can close this page');
		}
		// a search says it once
		const found = await pageOf(new FakeTracker('ann', () => at).add(shelved), 'find=audit');
		expect([...found.querySelectorAll('.fy-empty')].map(wordsOf)).toEqual([
			'No Feature the page has read matches “audit”.',
			gap,
			'Not searched: Merged (not available from this Code host).'
		]);
	});

	it('says that a title is not read yet, and never that the Feature has none', async () => {
		building('7', '', []);
		const doc = documentOf(factory(await read(tracker()), undefined, 'feature=7').page());
		expect(doc.querySelector('#win-7 .fy-cap')?.textContent).toBe(
			'#7 (title not read yet). Building, no Ticket planned yet'
		);
		expect(listOf(doc)[0]?.rows).toEqual(['title not read yet #7 Building, no Ticket planned yet']);
		expect(openOf(doc).heading).toBe('title not read yet');
	});
});

describe('the open Feature of the factory', () => {
	// the words and the order of a Feature's box and Open issues, the drawer's links at its foot left out, which stand at the head here
	const saidIn = (root: ReturnType<Doc['querySelector']>) => {
		for (const el of root?.querySelectorAll('.dfoot') ?? []) el.remove();
		return ['.move', '.dissues', '.track'].map((part) => wordsOf(root?.querySelector(part)));
	};

	// a Review and a Tripwire are settled in the box here, where the drawer sends the person on: "settling a hand-back in the factory" below holds those
	const ALIKE = CAUSES.filter((cause) => cause !== 'review' && cause !== 'tripwire');
	it.each(ALIKE.flatMap((cause) => [true, false].map((writes) => [cause, writes] as const)))(
		'shows a Feature stopped over %s in the drawer’s words and order (the page writes: %s)',
		async (cause, writes) => {
			status().happened({
				kind: 'needs-info',
				feature: '1',
				ticket: null,
				why: 'the token is `logged`',
				next: ['Rotate the token.'],
				cause,
				open: [{ text: 'the token is logged', fix: 'person', axis: 'standards', path: 'src/a.ts' }]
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
			// where it is stands on another tab
			const more = documentOf(factory(lists, code, 'feature=1&tab=details', writes).page());
			const said = saidIn(pane).slice(0, 2);
			expect([...said, wordsOf(more.querySelector('#open .track'))]).toEqual(saidIn(drawer));
			expect(said[0]).toContain('Your move');
			expect(said[1]).toContain('the token is logged');
			// the heading is the first step the drawer names
			const first = drawer?.querySelector('.dname');
			const { heading } = openOf(doc);
			expect(heading).not.toBe('');
			expect(wordsOf(first).startsWith(heading), heading).toBe(true);
			// the Go is offered, held with why, a link, or left out, as in the drawer
			expect(goOf(pane)).toEqual(goOf(drawer));
		}
	);

	// the box of a Feature on the factory and in the drawer, drawn from the same reads; `alive` is whether the run's process is
	const boxesOf = (id: string, lists: TrackerLists, code?: PullsView, alive = true) => {
		const view = readFactory(root, { now: () => at, alive: () => alive });
		const fleet = { repos: [], now: at, actions: true };
		const ask = factoryAsk(new URLSearchParams({ feature: id }));
		const page = drawFactory(root, view, links, lists, true, code, fleet, ask).page();
		const today = renderPanels(root, view, links, lists, true, undefined, code, fleet);
		return [
			documentOf(page).querySelector('#open .move'),
			documentOf(today).querySelector(`.drawers [data-drawer="${id}"] .move`)
		];
	};
	const headOf = (box: ReturnType<Doc['querySelector']>) => wordsOf(box?.querySelector('h3'));

	it('keeps “Your move” for a Feature in Your move, and heads any other by what it is, here and in the drawer', async () => {
		const lists = await read(tracker());
		const code = await drafts('2', '3');
		const heads = (id: string) => boxesOf(id, lists, code).map(headOf);
		expect(heads('5')).toEqual(['Yours to start', 'Yours to start']);
		expect(heads('3')).toEqual(['Ready for your review', 'Ready for your review']);
		// with a run on, and a Feature in every group but Merged
		building('7', 'Imports', ['built', 'waiting']);
		const windows = [
			...documentOf(factory(lists, code).page()).querySelectorAll('.fy-win[id]')
		].map((w) => [w.id.replace('win-', ''), w.getAttribute('data-window')] as const);
		expect(windows.map(([, group]) => group)).toEqual(
			expect.arrayContaining(['yours', 'building', 'pull', 'queue', 'shelf'])
		);
		for (const [id, group] of windows)
			for (const head of heads(id))
				expect(head.startsWith('Your move'), `#${id}: ${head}`).toBe(group === 'yours');
		// nothing is left of a merged one
		expect(boxesOf('9', lists, await mergedPull('9')).map(headOf)).toEqual([
			'Nothing left to do',
			'Nothing left to do'
		]);
	});

	it.each([
		['off', 'Nightjar is off, so it builds this only once you start it.'],
		['stopped', 'Nightjar stopped, so it builds this only once you start it again.']
	])(
		'heads a Feature in the Queue “Start Nightjar” while Nightjar is %s, here and in the drawer',
		async (state, why) => {
			// a run whose process is gone
			if (state === 'stopped')
				status().doing({ kind: 'idle', nextPollAt: new Date(at.getTime() + 60_000).toISOString() });
			for (const box of boxesOf('4', await read(tracker()), undefined, false)) {
				expect(headOf(box)).toBe('Start Nightjar');
				expect(wordsOf(box)).toContain(`${why} It is 1st in the Queue.`);
				expect(wordsOf(box)).toContain('In this repo, run nightjar --watch');
			}
		}
	);

	it('shows a failed check’s whole reason open, in a box the keyboard reaches, where the drawer folds it', async () => {
		const lines = Array.from({ length: 60 }, (_, i) => ` FAIL  src/a${String(i)}.spec.ts`);
		const why = ['The check is still red after 3 fix rounds.', ...lines].join('\n');
		status().happened({ kind: 'needs-info', feature: '1', ticket: null, why, cause: 'check' });
		const [here, drawer] = boxesOf('1', await read(tracker()));
		const reason = here?.querySelector('.cause');
		expect(reason?.textContent).toBe(why);
		expect(reason?.closest('details')).toBeNull();
		expect(wordsOf(here)).not.toContain('Full reason');
		expect(['tabindex', 'role', 'aria-label'].map((name) => reason?.getAttribute(name))).toEqual([
			'0',
			'region',
			'Why the build stopped'
		]);
		expect(drawer?.querySelector('.cause')?.textContent).toBe(why.split('\n')[0]);
		const fold = drawer?.querySelector('details.raw');
		expect(fold?.hasAttribute('open')).toBe(false);
		expect([...(fold?.children ?? [])].map((c) => c.textContent)).toEqual(['Full reason', why]);
	});

	// every control of Give the Go and Take it back in a box, whole: what it is, what it says and what it carries
	const goOf = (root: ReturnType<Doc['querySelector']>) =>
		[
			...(root?.querySelectorAll('.move .go, .move .go-held, .move .go-wait, [data-ctake]') ?? [])
		].map((el) => el.outerHTML);

	it.each([
		['5', 'a Feature on the Shelf', 'data-cgo'],
		['4', 'a Go this page gave, still in the Queue', 'data-ctake'],
		['3', 'a plain draft', null]
	])('offers on #%s, %s, what the drawer offers', async (id, _what, control) => {
		const lists = await read(tracker());
		const code = await drafts('3');
		const given = new Set(['4']);
		const doc = documentOf(factory(lists, code, `feature=${id}`, true, given).page());
		const today = documentOf(
			renderPanels(root, seen(), links, lists, true, undefined, code, {
				repos: [],
				now: at,
				actions: true,
				given
			})
		);
		const pane = doc.getElementById('open');
		expect(goOf(pane)).toEqual(goOf(today.querySelector(`.drawers [data-drawer="${id}"]`)));
		expect(goOf(pane).map((b) => /data-(?:cgo|ctake)/.exec(b)?.[0])).toEqual(
			control === null ? [] : [control]
		);
	});

	it('leaves out Take it back for a Go given elsewhere', async () => {
		const doc = documentOf(factory(await read(tracker()), undefined, 'feature=4').page());
		expect(doc.querySelector('[data-ctake]')).toBeNull();
	});

	// a build of #7 that ended in a fault, so the Fleet offers Take over on it
	const failed = () => {
		const log = (minutes: number, decision: Decision) =>
			fileLogbook(root).write({ at: minutesAgo(minutes), feature: '7', ...decision });
		log(30, { kind: 'buildStarted', by: 'go', branch: 'factory/7', base: 'main', workflow: null });
		log(20, { kind: 'fault', place: 'while building', why: 'no', passing: false });
	};
	const actsOf = (doc: Doc) =>
		[...doc.querySelectorAll('#open .fy-acts :is(a, button)')].map((el) => [
			el.textContent,
			el.getAttribute('data-faction') ?? el.getAttribute('href')
		]);
	const fleetOf = (panels: string, id: string) =>
		[...documentOf(panels).querySelectorAll(`tr.fline[data-feature="${id}"] button[data-faction]`)]
			.map((b) => b.getAttribute('data-faction'))
			.filter((a) => a !== 'giveGo');

	it.each(['building', 'failed', 'queued', 'on the Shelf'])(
		'offers Stop and Take over where the Fleet does, on a Feature that is %s',
		async (state) => {
			const t = tracker().add({
				id: '7',
				title: 'Imports',
				assignees: ['ann'],
				...(state === 'failed' ? { signals: ['human'] } : {})
			});
			if (state === 'building') building('7', 'Imports', ['built', 'waiting']);
			if (state === 'failed') failed();
			const id = state === 'queued' ? '4' : '7';
			const lists = await read(t);
			const panels = renderPanels(root, seen(), links, lists, true, undefined, undefined, {
				repos: [],
				now: at,
				actions: true
			});
			const doc = documentOf(factory(lists, undefined, `feature=${id}`).page());
			const offered = actsOf(doc).map(([, action]) => action);
			expect(offered).toEqual(fleetOf(panels, id));
			expect(offered).toEqual(
				{ building: ['takeOver', 'stop'], failed: ['takeOver'], queued: ['takeOver'] }[state] ?? []
			);
		}
	);

	it('draws each action as a link that says where it leads, on a page that writes nothing to the Tracker', async () => {
		const t = tracker().add({ id: '7', title: 'Imports', assignees: ['ann'], signals: ['human'] });
		failed();
		const doc = documentOf(factory(await read(t), undefined, 'feature=7', false).page());
		const issue = 'https://github.com/o/app/issues/7';
		expect(
			doc.querySelector('#open button:is([data-cgo], [data-ctake], [data-faction])')
		).toBeNull();
		const go = doc.querySelector('#open .move a.go');
		expect([go?.textContent, go?.getAttribute('href')]).toEqual(['Give the Go on GitHub', issue]);
		expect(actsOf(doc)).toEqual([['Take over on GitHub', issue]]);
		// a Session cannot be stopped from the Tracker, so no link says it can
		building('8', 'Search', ['waiting']);
		const builds = documentOf(factory(await read(t), undefined, 'feature=8', false).page());
		expect(actsOf(builds)).toEqual([['Take over on GitHub', issue.replace('7', '8')]]);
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
			const lists = await read(tracker());
			const code = await drafts('3');
			const doc = documentOf(factory(lists, code, `feature=${id}`).page());
			const more = documentOf(factory(lists, code, `feature=${id}&tab=details`).page());
			for (const page of [doc, more])
				expect(openOf(page)).toMatchObject({
					heading: title,
					at: `#${id} · ${state}`.replace(' ·', '')
				});
			expect(wordsOf(doc.querySelector('#open .track .here'))).toContain(stage);
			const pane = more.getElementById('open');
			expect(wordsOf(pane)).toContain('Tickets');
			expect(wordsOf(pane)).toContain('Cost');
		}
	);

	it('opens a merged Feature with where it is, its Tickets and its cost', async () => {
		const merged = await mergedPull('9');
		const lists = await read(tracker());
		const doc = documentOf(factory(lists, merged, 'feature=9').page());
		expect(marksOf(doc)).toContain('win-9');
		expect(wordsOf(doc.querySelector('#open .track .here'))).toContain('Merged');
		const more = documentOf(factory(lists, merged, 'feature=9&tab=details').page());
		expect(wordsOf(more.querySelector('#open .dbuild'))).toMatch(/Merged.*Tickets/);
		expect(wordsOf(more.querySelector('#panel-details'))).toContain('Cost');
	});

	it('says that a cost is not recorded where only the Status note tells of the build, and that there was no build only where nothing tells of one', async () => {
		const { last } = await read(tracker());
		if (last === null) throw new Error('the Tracker gave no answer');
		// built on another machine: the Tracker has the hand-back, and this one no Build of it
		const note = { feature: '1', ticket: null, why: 'the check is red', at: minutesAgo(60) };
		const noted = {
			last: {
				...last,
				waiting: last.waiting.map((i) => (i.id === '1' ? { ...i, note } : i))
			},
			fault: null
		};
		const paneOf = (lists: TrackerLists) =>
			documentOf(factory(lists, undefined, 'feature=1&tab=details').page()).getElementById('open');
		const built = paneOf(noted);
		expect(wordsOf(built?.querySelector('.track .here'))).toContain('Building');
		expect(wordsOf(built?.querySelector('.dbuild'))).toMatch(/Cost ?not recorded/);
		expect(wordsOf(built)).not.toContain('no build yet');
		const plain = paneOf({ last, fault: null });
		expect(wordsOf(plain?.querySelector('.track .here'))).toContain('Shelf');
		expect(wordsOf(plain?.querySelector('.dbuild'))).toMatch(/Cost ?nothing, no build yet/);
	});

	it('links its issue and its pull request, each where it has one, and no Logbook, which its tabs hold', async () => {
		const code = await drafts('2', '3');
		const lists = await read(tracker());
		const of = (query: string) => openOf(documentOf(factory(lists, code, query).page())).links;
		expect(of('feature=5')).toEqual([['Issue on GitHub', 'https://github.com/o/app/issues/5']]);
		for (const id of ['2', '3'])
			expect(of(`feature=${id}`)).toEqual([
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

// the Choices of an Open issue, as a Review left them
const CHOICES = [
	{ letter: 'A', label: 'Keep 1 MB', consequence: 'Slower.', recommended: true },
	{ letter: 'B', label: 'Use 8 MB', consequence: 'More memory.', recommended: false }
];
const SIZE = {
	text: 'Pick a cache size.',
	fix: 'person',
	choices: CHOICES,
	question: 'comment:1',
	replyUrl: 'https://github.com/o/app/pull/1#r1'
} as const;
const NAME = { ...SIZE, text: 'Pick a name.', question: 'comment:2' } as const;
const LEAK = { text: 'the token is logged', fix: 'agent', axis: 'standards' } as const;
const GUARDED = {
	cause: 'tripwire',
	tripwires: [{ file: 'package.json', content: 'a'.repeat(40) }]
} as const;

// #1 handed back, in its Logbook and on the page alike, with these steps and Open issues
function handedBack(
	steps: readonly HandBackStep[],
	open: readonly OpenIssue[] = [SIZE, NAME, LEAK],
	// the pull request that Build opened
	pull?: string
): void {
	const why = 'its Review still asks for changes';
	const handed = { why, cause: steps[0]?.cause, steps: [...steps], open };
	const log = (minutes: number, decision: Decision) =>
		fileLogbook(root).write({ at: minutesAgo(minutes), feature: '1', ...decision });
	log(30, {
		kind: 'buildStarted',
		by: 'go',
		branch: 'factory/1-x',
		base: 'main',
		workflow: null
	});
	if (pull !== undefined) log(6, { kind: 'pullOpened', url: pull, created: false });
	log(5, { kind: 'handed', to: 'human', ...handed });
	status().happened({ kind: 'needs-info', feature: '1', ticket: null, ...handed });
}
const CHANGE: GuardedChange = {
	kind: 'changed',
	added: 1,
	removed: 0,
	lines: [{ op: 'add', text: '"left-pad": "1.0.0"' }],
	more: 0
};
const TAKES = { replies: true, changes: () => CHANGE };
const REPLY = '/features/1/reply?question=comment%3A1';
const calls = (call: 'keep' | 'undo') => {
	fileLogbook(root).write({
		at: minutesAgo(1),
		feature: '1',
		kind: 'tripwireCall',
		file: 'package.json',
		content: 'a'.repeat(40),
		call,
		by: 'ann'
	});
};
const picked = (question: string, letter: string) => {
	recordSent(root, '1', question, { said: letter, letter, note: '', at: at.toISOString() });
};

describe('settling a hand-back in the factory', () => {
	const opened = async (more = TAKES, writes = true, code?: PullsView) =>
		documentOf(
			factory(await read(tracker()), code, 'feature=1', writes, undefined, more).page()
		).getElementById('open');
	type Pane = Awaited<ReturnType<typeof opened>>;
	const stepsOf = (pane: Pane) =>
		[...(pane?.querySelectorAll('.dsteps > li') ?? [])].map((li) => [
			wordsOf(li.querySelector('.dname')),
			li.getAttribute('data-step')
		]);
	const held = (pane: Pane) => wordsOf(pane?.querySelector('.go-wait .go-why'));

	it.each([false, true])(
		'offers every Choice the Logbook page does, and says the same answer (sent: %s)',
		async (sent) => {
			handedBack([{ cause: 'review', issues: [0, 1, 2] }]);
			if (sent) picked('comment:1', 'B');
			const lists = await read(tracker());
			const book = documentOf(
				logbookMain(
					readLogbook(root, '1'),
					seen(),
					links,
					undefined,
					lists,
					['giveGo'],
					undefined,
					false,
					true,
					sentReplies(root, '1'),
					true
				)
			);
			const list = (doc: Pick<Doc, 'querySelector'> | null) =>
				doc?.querySelector('ol.lb-list')?.outerHTML;
			const pane = await opened();
			expect(pane?.querySelectorAll('form[data-reply] input[name="pick"]')).toHaveLength(4);
			expect(list(pane)).toBe(list(book));
			expect(wordsOf(pane?.querySelector('.lb-st'))).toBe(sent ? 'Sent: B' : 'To pick');
		}
	);

	it('shows the guarded change beside Keep this change and Undo it', async () => {
		handedBack([GUARDED], []);
		const asked: unknown[] = [];
		const changes = (...given: unknown[]) => {
			asked.push(given);
			return CHANGE;
		};
		const pane = await opened({ replies: true, changes });
		expect(asked).toEqual([[{ branch: 'factory/1-x', base: 'main' }, GUARDED.tripwires[0]]]);
		const file = pane?.querySelector('.dfile');
		expect(file?.querySelector('pre')?.textContent).toBe('+ "left-pad": "1.0.0"');
		expect(
			[...(file?.querySelectorAll('button') ?? [])].map((b) => [
				b.textContent,
				b.getAttribute('data-post')
			])
		).toEqual([
			['Keep this change', '/features/1/tripwire'],
			['Undo it', '/features/1/tripwire']
		]);
	});

	it.each([
		['the Tripwire first', [GUARDED, { cause: 'review', issues: [0] }], [1, 0]],
		['the Review first', [{ cause: 'review', issues: [0] }, GUARDED], [0, 1]]
	] as const)(
		'numbers a Tripwire and a Review in their recorded order, %s, with the Go last and held until each is settled',
		async (_what, steps, order) => {
			handedBack(steps);
			const names = ['Pick a Choice', 'Keep or undo package.json'];
			const [first = '', second = ''] = order.map((i) => names[i]);
			const before = await opened();
			expect(stepsOf(before)).toEqual([
				[first, 'todo'],
				[second, 'todo'],
				['Give the Go', 'todo']
			]);
			expect(held(before)).toBe(`${first} first`);
			expect(wordsOf(before?.querySelector('h2'))).toBe(first);

			// one settled: it shows what was answered, and the Go waits for the other
			if (order[0] === 0) picked('comment:1', 'B');
			else calls('keep');
			const between = await opened();
			expect(stepsOf(between)[0]).toEqual([`${first} Done`, 'done']);
			expect(wordsOf(between?.querySelector('.dsteps > li'))).toContain(
				order[0] === 0 ? 'Sent: B' : 'Kept by ann'
			);
			expect(held(between)).toBe(`${second} first`);

			if (order[0] === 0) calls('undo');
			else picked('comment:1', 'B');
			const after = await opened();
			expect(after?.querySelector('.go-held')).toBeNull();
			expect(after?.querySelector('button[data-cgo="1"]')).not.toBeNull();
			expect(wordsOf(after?.querySelector('h2'))).toBe('Give the Go');
			expect(wordsOf(after)).toContain(order[0] === 0 ? 'Undo asked by ann' : 'Sent: B');
		}
	);

	it('links each step to where the person can answer it, on a page that cannot post', async () => {
		handedBack([{ cause: 'review', issues: [0] }, GUARDED]);
		const pane = await opened({ replies: false, changes: () => CHANGE }, false, await drafts('1'));
		expect(pane?.querySelector('form, [data-send-all], [data-tripwire-call]')).toBeNull();
		const [review, tripwire] = pane?.querySelectorAll('.dsteps > li') ?? [];
		const hrefs = (li: typeof review) =>
			[...(li?.querySelectorAll('a') ?? [])].map((a) => a.getAttribute('href'));
		expect(wordsOf(review)).toContain('Use 8 MB');
		expect(hrefs(review)).toEqual([SIZE.replyUrl]);
		expect(hrefs(tripwire)).toContain('https://github.com/o/app/issues/1');
		// the change is still there to read
		expect(wordsOf(tripwire)).toContain('left-pad');
	});

	it('asks nothing of the person for an Open issue only a Session can fix', async () => {
		handedBack([{ cause: 'review', issues: [0] }], [LEAK]);
		const pane = await opened();
		expect(stepsOf(pane)).toEqual([['Give the Go', 'todo']]);
		expect(wordsOf(pane?.querySelector('.mover'))).toBe('Ready for the Go');
		expect(wordsOf(pane?.querySelector('.dsteps'))).toContain(
			'The Review left 1 Open issue a Session can fix. There is nothing for you to settle in it.'
		);
		expect(pane?.querySelector('.go-held, form')).toBeNull();
		expect(wordsOf(pane?.querySelector('.dissues'))).toBe(
			'Open issues 1 a Session can fixA Session can fix · Standardsthe token is logged'
		);
	});

	it('lists each Open issue once: the person’s in its step, a Session’s under the box', async () => {
		handedBack([{ cause: 'review', issues: [0, 1, 2] }]);
		const pane = await opened();
		expect(pane?.querySelectorAll('.lb-list > li')).toHaveLength(2);
		const under = wordsOf(pane?.querySelector('.dissues'));
		expect(under).toContain('A Session can fix · Standardsthe token is logged');
		expect(under).not.toContain('Pick a cache size.');
	});
});

// a Feature whose Logbook has these entries, a minute apart
function ran(feature: string, entries: readonly (Decision & { ticket?: string })[]): void {
	for (const [i, entry] of entries.entries())
		fileLogbook(root).write({ at: minutesAgo(89 - i), feature, ...entry });
}
const BEGAN: Decision = {
	kind: 'buildStarted',
	by: 'go',
	branch: 'factory/x',
	workflow: null,
	reviewFixRounds: 2
};
const reviewed = (problem: string, fix: 'agent' | 'person' = 'agent'): Decision => ({
	kind: 'review',
	axis: 'standards',
	verdict: 'changes',
	summary: null,
	issues: [{ file: 'src/a.ts', problem, fix, axis: 'standards' }]
});
const FIXED: Decision = {
	kind: 'reviewRound',
	round: 1,
	end: 'fixed',
	declined: [],
	commit: 'def5678'
};
// two Builds, the second read, fixed and read again, with a red check whose report folds. Two Features built alike share each id and key a part goes by.
const TWICE = (problem: string): Decision[] => [
	BEGAN,
	{ kind: 'handed', to: 'human', why: 'its check failed' },
	BEGAN,
	{ kind: 'checkRed', report: `lint\n${problem}`, round: 1, rounds: 3 },
	reviewed(problem),
	FIXED,
	reviewed(problem)
];
// one Build of a Ticket, read, fixed, and handed back for what its Review left to the person
const FOR_REVIEW: (Decision & { ticket?: string })[] = [
	BEGAN,
	{ kind: 'ticketStarted', ticket: '71' },
	{ kind: 'ticketBuilt', commit: 'abc1234', ticket: '71' },
	reviewed('no test'),
	FIXED,
	reviewed('which name?', 'person'),
	{ kind: 'handed', to: 'human', why: 'its Review still asks for changes', cause: 'review' }
];

describe('the script of the factory', () => {
	// The page at an address in a real DOM with its scripts run. `draw` answers its stream as the server does: at once with what the address asks for, and again for each `event`.
	// `answer` is what the server says to a press, by its path.
	function open(
		draw: (query: string) => { page: () => string; main: () => string },
		query = '',
		answer: (path: string) => { status: number; why?: string; said?: string } = () => ({
			status: 200
		}),
		width = 1024
	) {
		const window = new Window({
			width,
			url: `http://127.0.0.1/factory${query}`,
			settings: {
				enableJavaScriptEvaluation: true,
				suppressInsecureJavaScriptEnvironmentWarning: true
			}
		});
		const listens: EventSource[] = [];
		const reads: string[] = [];
		class EventSource {
			static readonly CLOSED = 2;
			readyState = 1;
			onmessage?: (e: { data: string }) => void;
			onerror?: () => void;
			closed = false;
			constructor(readonly url: string) {
				listens.push(this);
			}
			close() {
				this.closed = true;
			}
		}
		const posts: string[] = [];
		const bodies: unknown[] = [];
		const fetch = (url: string, init?: { method?: string; body?: string }) => {
			if (init?.method === 'POST') {
				posts.push(url);
				bodies.push(init.body === undefined ? undefined : JSON.parse(init.body));
				const { status, why, said } = answer(url);
				return Promise.resolve({
					ok: status === 200,
					status,
					json: () => Promise.resolve({ ok: status === 200, why, said })
				});
			}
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
		// the page's waits of two seconds, which `silence` ends, so no spec sits through one
		const waits = new Map<object, () => void>();
		const later = window.setTimeout.bind(window);
		const never = window.clearTimeout.bind(window);
		const setTimeout = (then: () => void, ms?: number) => {
			if (ms !== 2000) return later(then, ms);
			const wait = {};
			waits.set(wait, then);
			return wait;
		};
		const clearTimeout = (wait: Parameters<typeof never>[0]) => {
			if (!waits.delete(wait)) never(wait);
		};
		// `Date` is the spec's own, which it may hold still
		Object.assign(window, {
			EventSource,
			Idiomorph: morph,
			fetch,
			setTimeout,
			clearTimeout,
			Date
		});
		window.document.write(withStyles(draw(query).page()));
		// happy-dom takes every query for one that did not match until the first resize, so a phone's is said once here
		window.dispatchEvent(new window.Event('resize'));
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
			posts,
			bodies,
			// a click on the first element a selector finds: `detail` 0 is the keyboard's, 1 and up count a pointer's clicks
			click: (selector: string, detail = 0) => {
				const el = window.document.querySelector(selector);
				if (!(el instanceof window.HTMLElement)) throw new Error(`the page has no ${selector}`);
				el.focus();
				el.dispatchEvent(
					new window.MouseEvent('click', { bubbles: true, cancelable: true, detail })
				);
			},
			said: () => window.document.getElementById('fy-said')?.textContent,
			line: () => {
				const line = window.document.getElementById('fy-did');
				return line === null || line.hasAttribute('hidden')
					? null
					: wordsOf(line.querySelector('span'));
			},
			element,
			streams: () => stream().map((l) => l.url),
			// how many streams the page has asked for
			asks: () => listens.length,
			// the stream fails, as when `nightjar ui` stops: the browser asks again by itself, or (`gave up`) does not
			fail: (how: 'asks again' | 'gave up' = 'asks again') => {
				const [now] = stream();
				if (now === undefined) throw new Error('the page has no stream');
				now.readyState = how === 'gave up' ? EventSource.CLOSED : 0;
				now.onerror?.();
			},
			// two seconds pass with no message
			silence: () => {
				const due = [...waits.values()];
				waits.clear();
				for (const then of due) then();
			},
			// the head's line that the page is cut off, null while it is hidden
			lost: () => (element('fy-lost').hidden ? null : wordsOf(element('fy-lost'))),
			// whether an element is on the screen, by the page's own stylesheet
			shows: (selector: string) => {
				type El = Parameters<typeof window.getComputedStyle>[0];
				const shown = (el: El | null): boolean =>
					el === null ||
					(window.getComputedStyle(el).display !== 'none' && shown(el.parentElement));
				const el = window.document.querySelector(selector);
				if (el === null) throw new Error(`the page has no ${selector}`);
				return shown(el);
			},
			address: () => window.location.search,
			event,
			// presses a link with a pointer, and the stream it opens answers
			press: (id: string) => {
				element(id).dispatchEvent(
					new window.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })
				);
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
			// which of a phone's two screens is shown: `list` or `open` (src/styles/factory.css)
			screen: () => element('factory').dataset.screen,
			// turns the phone, or resizes the window
			resize: (to: number) => {
				window.happyDOM.setViewport({ width: to });
				// happy-dom keeps a style it worked out until the page changes
				window.document.documentElement.toggleAttribute('data-resized');
			},
			close: () => window.happyDOM.close()
		};
	}
	const drawn = async (t = tracker(), code?: PullsView) => {
		const lists = await read(t);
		return (query: string) => factory(lists, code, query);
	};

	describe('taking an answer', () => {
		// the page open on #1, handed back with these steps, answered by the server as `answer` says
		const settling = async (
			steps: readonly HandBackStep[],
			answer?: (path: string) => { status: number; why?: string; said?: string },
			width?: number
		) => {
			handedBack(steps);
			const lists = await read(tracker());
			const page = open(
				(query) => factory(lists, undefined, query, true, undefined, TAKES),
				'?group=yours&feature=1',
				answer,
				width
			);
			const one = (selector: string) => {
				const el = page.doc.querySelector(selector);
				if (el === null) throw new Error(`the page has no ${selector}`);
				return el;
			};
			const form = (n: number) => `form[data-reply$="comment%3A${String(n)}"]`;
			return {
				...page,
				one,
				form,
				pick: (n: number, letter: string) => {
					page.click(`${form(n)} input[value="${letter}"]`);
				},
				isPicked: (n: number, letter: string) => {
					const radio = one(`${form(n)} input[value="${letter}"]`);
					return radio instanceof page.window.HTMLInputElement && radio.checked;
				},
				note: (n: number) => {
					const area = one(`${form(n)} textarea`);
					if (!(area instanceof page.window.HTMLTextAreaElement)) throw new Error('no note');
					return area;
				},
				open: () =>
					[...page.doc.querySelectorAll('.lb-list details[open]')].map((d) =>
						d.getAttribute('data-key')
					),
				told: () => {
					const line = one('.lb-sendall [data-said]');
					return [line.textContent, line.getAttribute('data-ok')];
				}
			};
		};
		const REVIEW = { cause: 'review', issues: [0, 1, 2] } as const;

		it('sends a pick with its note where the Logbook page does, opens the next issue, and stays on the Feature', async () => {
			const page = await settling([REVIEW, GUARDED], () => {
				picked('comment:1', 'B');
				return { status: 200, said: 'B, it fits' };
			});
			// the button says why it is off until something is picked
			const hidden = () => page.one('[data-pick-first]').hasAttribute('hidden');
			expect(hidden()).toBe(false);
			page.pick(1, 'B');
			expect(hidden()).toBe(true);
			page.note(1).value = 'it fits';
			page.note(1).dispatchEvent(new page.window.Event('input', { bubbles: true }));
			expect(page.one('[data-send-all]').textContent).toBe('Send 1 reply');
			page.click('[data-send-all]');
			await vi.waitFor(() => {
				expect(page.told()).toEqual([
					'Sent your reply to the pull request. 1 question still waits for you.',
					'true'
				]);
			});
			expect(page.posts).toEqual([REPLY]);
			expect(page.bodies).toEqual([{ letter: 'B', note: 'it fits' }]);
			expect(page.open()).toEqual(['lb-yours-2']);
			// the button keeps the focus, though it has nothing more to send
			expect(page.doc.activeElement.hasAttribute('data-send-all')).toBe(true);
			page.event();
			expect(page.opened()).toBe('1');
			expect(page.address()).toBe('?group=yours&feature=1');
			expect(page.told()).toEqual([
				'Sent your reply to the pull request. 1 question still waits for you.',
				'true'
			]);
			// and does not ask for a pick beside what was sent
			expect(hidden()).toBe(true);
			expect(wordsOf(page.one('.lb-list > li .lb-st'))).toBe('Sent: B');
			expect(page.open()).toEqual(['lb-yours-2']);
			expect(page.doc.activeElement.hasAttribute('data-send-all')).toBe(true);
			await page.close();
		});

		it('keeps a half-made pick, half-written words and the focus through an event', async () => {
			const page = await settling([REVIEW]);
			page.pick(2, 'A');
			const summary = page.one('details[data-key="lb-yours-2"]');
			page.one('details[data-key="lb-yours-1"]').removeAttribute('open');
			summary.setAttribute('open', '');
			const area = page.note(2);
			area.focus();
			area.value = 'because <b>';
			area.dispatchEvent(new page.window.Event('input', { bubbles: true }));
			area.setSelectionRange(3, 3);
			page.event();
			expect(page.note(2)).toBe(area);
			expect(page.doc.activeElement).toBe(area);
			expect([area.value, area.selectionStart]).toEqual(['because <b>', 3]);
			expect(page.isPicked(2, 'A')).toBe(true);
			expect(page.isPicked(1, 'A')).toBe(false);
			expect(page.open()).toEqual(['lb-yours-2']);
			expect(page.one('[data-send-all]').textContent).toBe('Send 1 reply');
			// and through a look at another Feature
			page.press('row-2');
			page.press('row-1');
			expect(page.isPicked(2, 'A')).toBe(true);
			expect(page.note(2).value).toBe('because <b>');
			await page.close();
		});

		it('keeps the focus on the note where the steps before it change', async () => {
			const page = await settling([GUARDED, REVIEW]);
			page.pick(1, 'A');
			page.note(1).focus();
			calls('undo');
			page.event();
			expect(wordsOf(page.one('.dsteps > li'))).toContain('Undo asked by ann');
			expect(page.doc.activeElement).toBe(page.note(1));
			await page.close();
		});

		it('keeps the pick of a refused answer, and says which and why beside it', async () => {
			const page = await settling([REVIEW], () => ({ status: 502, why: 'GitHub said no' }));
			page.pick(2, 'B');
			page.click('[data-send-all]');
			const told = ['Could not send the reply on issue 2: GitHub said no', 'false'];
			await vi.waitFor(() => {
				expect(page.told()).toEqual(told);
			});
			page.event();
			expect(page.told()).toEqual(told);
			expect(page.isPicked(2, 'B')).toBe(true);
			expect(page.one('[data-send-all]').textContent).toBe('Send 1 reply');
			expect(page.opened()).toBe('1');
			await page.close();
		});

		it('picks the recommended Choice of each issue with no pick, and sends nothing by itself', async () => {
			const page = await settling([REVIEW]);
			page.pick(2, 'B');
			page.click('[data-pick-recommended]');
			expect(page.isPicked(1, 'A')).toBe(true);
			expect(page.isPicked(2, 'B')).toBe(true);
			expect(page.one('[data-send-all]').textContent).toBe('Send 2 replies');
			expect(page.doc.activeElement.hasAttribute('data-send-all')).toBe(true);
			// nothing is left for it to pick
			expect(page.one('[data-pick-recommended]').hasAttribute('hidden')).toBe(true);
			expect(page.posts).toEqual([]);
			await page.close();
		});

		it('keeps or undoes a guarded change, frees the Go, and stays on the Feature', async () => {
			const page = await settling([GUARDED, { cause: 'review', issues: [2] }], () => {
				calls('keep');
				return { status: 200, said: 'Kept.' };
			});
			expect(page.doc.querySelector('.go-held')).not.toBeNull();
			page.click('[data-tripwire-call="keep"]');
			const said = () => page.one('[data-call-said]').textContent;
			await vi.waitFor(() => {
				expect(said()).toBe('package.json: Kept.');
			});
			expect(page.posts).toEqual(['/features/1/tripwire']);
			expect(page.bodies).toEqual([{ file: 'package.json', call: 'keep' }]);
			page.event();
			expect(said()).toBe('package.json: Kept.');
			expect(page.doc.activeElement.getAttribute('data-tripwire-call')).toBe('keep');
			expect(page.one('[data-tripwire-call="keep"]').getAttribute('aria-pressed')).toBe('true');
			expect(page.doc.querySelector('.go-held')).toBeNull();
			// every step before it is settled, so the Go is all that is left and is filled
			expect(page.one('[data-cgo]').hasAttribute('data-alone')).toBe(true);
			expect(page.one('.cmeans').getAttribute('href')).toContain('from=%2Ffactory%3Ffeature%3D1');
			expect(page.doc.title).toMatch(/^\(\d+\) .+, Your move · nightjar · /);
			await page.close();
		});

		it.each([
			['a phone turned on its side and back', 390, 844],
			['a window made narrow and wide again', 1440, 390]
		])('keeps the open Feature, a half-made pick and the focus through %s', async (_what, a, b) => {
			const page = await settling([REVIEW], undefined, a);
			page.pick(2, 'A');
			const area = page.note(2);
			area.focus();
			area.value = 'because';
			area.dispatchEvent(new page.window.Event('input', { bubbles: true }));
			for (const width of [b, a, b]) {
				page.resize(width);
				page.event();
				expect(page.opened(), String(width)).toBe('1');
				expect(page.screen()).toBe('open');
				expect(page.address()).toBe('?group=yours&feature=1');
				expect(page.isPicked(2, 'A')).toBe(true);
				expect(page.note(2)).toBe(area);
				expect(area.value).toBe('because');
				expect(page.doc.activeElement).toBe(area);
			}
			await page.close();
		});

		it('takes a Choice and a Tripwire’s call on a phone, and stays on the Feature', async () => {
			const page = await settling(
				[REVIEW, GUARDED],
				(path) => {
					if (path.includes('tripwire')) calls('keep');
					else picked('comment:1', 'B');
					return { status: 200, said: path.includes('tripwire') ? 'Kept.' : 'B' };
				},
				390
			);
			page.pick(1, 'B');
			page.click('[data-send-all]');
			await vi.waitFor(() => {
				expect(page.told()).toEqual([
					'Sent your reply to the pull request. 1 question still waits for you.',
					'true'
				]);
			});
			page.event();
			page.click('[data-tripwire-call="keep"]');
			await vi.waitFor(() => {
				expect(page.one('[data-call-said]').textContent).toBe('package.json: Kept.');
			});
			page.event();
			expect(page.posts).toEqual([REPLY, '/features/1/tripwire']);
			expect([page.screen(), page.opened()]).toEqual(['open', '1']);
			await page.close();
		});

		it('says why each of two calls was refused beside its own file, and keeps both through an event', async () => {
			const two = {
				cause: 'tripwire',
				tripwires: [
					{ file: 'package.json', content: 'a'.repeat(40) },
					{ file: 'tsconfig.json', content: 'b'.repeat(40) }
				]
			} as const;
			let n = 0;
			const page = await settling([two], () => ({ status: 409, why: `reason ${String(++n)}` }));
			// what stands beside each file's buttons
			const said = () =>
				[...page.doc.querySelectorAll('.dfile')].map((file) => [
					file.querySelector('button')?.getAttribute('data-file'),
					file.querySelector('[data-call-said]')?.textContent
				]);
			const why = (file: string, reason: string) => `Could not save the call on ${file}: ${reason}`;
			page.click('[data-tripwire-call="undo"][data-file="package.json"]');
			await vi.waitFor(() => {
				expect(said()).toEqual([
					['package.json', why('package.json', 'reason 1')],
					['tsconfig.json', '']
				]);
			});
			await vi.waitFor(() => {
				expect(page.doc.querySelector('[data-tripwire-call][aria-disabled]')).toBeNull();
			});
			page.click('[data-tripwire-call="keep"][data-file="tsconfig.json"]');
			const both = [
				['package.json', why('package.json', 'reason 1')],
				['tsconfig.json', why('tsconfig.json', 'reason 2')]
			];
			await vi.waitFor(() => {
				expect(said()).toEqual(both);
			});
			page.event();
			expect(said()).toEqual(both);
			await page.close();
		});

		it('says why a call was refused, beside it', async () => {
			const page = await settling([GUARDED], () => ({ status: 409, why: 'it has changed' }));
			page.click('[data-tripwire-call="undo"]');
			await vi.waitFor(() => {
				expect(page.one('[data-call-said]').textContent).toBe(
					'Could not save the call on package.json: it has changed'
				);
			});
			page.event();
			expect(page.one('[data-call-said]').getAttribute('data-ok')).toBe('false');
			await page.close();
		});
	});

	// The Logbook's tabs, Map and live updates started inside the open Feature by a page that is not the Logbook page: their scripts run in one scope with the factory's own, and the address keeps what they name in its query
	describe('with the parts of a Logbook inside the open Feature', () => {
		const tabsOf = (feature: string) => {
			const shown = logbookShown(readLogbook(root, feature), seen());
			return String(
				tabsHtml([
					{ name: 'summary', label: 'Summary', body: summaryPart(shown) },
					{ name: 'map', label: 'Map', body: mapPart(shown) },
					{ name: 'entries', label: 'Entries', body: entriesPart(shown) },
					{ name: 'details', label: 'Details', body: detailsPart(shown) }
				])
			);
		};
		// how a page holds the parts: `hold` puts a Feature's markup in and starts them, `again` is that Feature's next drawing
		const HOLDER = `
			const at = document.createElement('div');
			at.id = 'book';
			document.getElementById('open').append(at);
			const address = {
				named: () => new URLSearchParams(location.search).get('part') ?? '',
				name: (name) => {
					const query = new URLSearchParams(location.search);
					query.set('part', name);
					history.replaceState(history.state, '', '?' + query.toString());
					at.dataset.named = ((at.dataset.named ?? '') + ' ' + name).trim();
				},
				follow: (moved, ended) => addEventListener('popstate', moved, { signal: ended })
			};
			let live;
			window.hold = (markup) => {
				delete at.dataset.named;
				swapIn(at, markup);
				const map = startMap(at, address);
				const tabs = startTabs(at, address, map);
				live = startLive(at, () => ({ ...map, ...tabs }));
			};
			window.again = (markup) => live.redraw(() => swapIn(at, markup));`;
		beforeEach(() => {
			ran('1', TWICE('no test'));
			ran('2', TWICE('no name'));
		});
		const holding = async () => {
			const draw = await drawn();
			const page = open((q) => {
				const { page: whole, main } = draw(q);
				const end = '</script>\n</body>';
				// the page has the Map's script and the live updates' for its own Map
				return {
					page: () => whole().replace(end, () => `${TABS_SCRIPT.source}{${HOLDER}}${end}`),
					main
				};
			}, '?group=yours&feature=1');
			const one = (selector: string) => {
				const el = page.doc.querySelector(`#book ${selector}`);
				if (!(el instanceof page.window.HTMLElement)) throw new Error(`no ${selector}`);
				return el;
			};
			const shows = (selector: string) =>
				[...page.doc.querySelectorAll(`#book ${selector}`)]
					.filter((e) => e.closest('[hidden]') === null)
					.map((e) => e.id);
			return {
				...page,
				one,
				hold: (feature: string) =>
					void page.window.eval(`hold(${JSON.stringify(tabsOf(feature))})`),
				again: (feature: string) =>
					void page.window.eval(`again(${JSON.stringify(tabsOf(feature))})`),
				press: (selector: string) => {
					page.click(`#book ${selector}`, 1);
				},
				tab: () => shows('[role="tabpanel"]'),
				part: () => shows('.wf-box'),
				// each name the parts put in the address since the Feature was held
				named: () => page.element('book').dataset.named?.split(' ') ?? [],
				// the person goes to an address that names this, or, before a Feature is held, opens the page there
				go: (part: string) => {
					const to = new URLSearchParams(page.window.location.search);
					to.set('part', part);
					page.window.history.replaceState(null, '', `?${to.toString()}`);
					page.window.dispatchEvent(new page.window.Event('popstate'));
				}
			};
		};

		it('runs the tabs and the Map beside the factory’s own scripts, with no clash', async () => {
			const page = await holding();
			// the page has their scripts and starts none of them itself
			expect(page.doc.getElementById('book')?.innerHTML).toBe('');
			page.hold('1');
			expect(page.tab()).toEqual(['lb-summary']);
			page.one('[data-tab="summary"]').focus();
			page.key('ArrowRight');
			expect(page.tab()).toEqual(['lb-map']);
			expect(page.part()).toEqual([]);
			page.press('.wf-table a[data-box="part-1"]');
			expect(page.part()).toEqual(['part-1']);
			page.press('.lb-stack button[data-open="review-2-round-2"]');
			expect(page.part()).toEqual(['review-2-round-2']);
			page.press('button[data-show="table"]');
			expect(page.one('.wf-loop').dataset.view).toBe('table');
			page.key('Escape');
			page.key('Escape');
			expect(page.part()).toEqual([]);
			expect(page.named()).toEqual(['map', 'part-1', 'review-2-round-2', 'part-2', 'map']);
			// the address is the page's own, with the open Feature still in it and nothing after a `#`
			expect(page.address()).toBe('?group=yours&feature=1&part=map');
			expect(page.window.location.hash).toBe('');

			// the factory's own script still steps its list, and takes its stream
			page.key('j');
			expect(page.focused()).toBe('row-2');
			await vi.waitFor(() => {
				expect(page.streams()).toEqual(['/factory/events?group=yours&feature=2']);
			});
			page.event();
			expect(page.opened()).toBe('2');
			await page.close();
		});

		it.each([
			['entries', 'lb-entries', []],
			['build-2', 'lb-entries', []],
			['part-1', 'lb-map', ['part-1']],
			['review-2-round-1', 'lb-map', ['review-2-round-1']],
			['review-2-fix-1', 'lb-map', ['review-2-fix-1']]
		])(
			'opens what the page’s own address names, %s, as it starts and as it moves',
			async (name, tab, part) => {
				const page = await holding();
				page.go(name);
				page.hold('1');
				expect([page.tab(), page.part()]).toEqual([[tab], part]);
				page.go('details');
				expect(page.tab()).toEqual(['lb-details']);
				page.go(name);
				expect([page.tab(), page.part()]).toEqual([[tab], part]);
				await page.close();
			}
		);

		it('leaves no fold, open part, scroll or listener of the first Feature as a second takes its element', async () => {
			const fresh = await holding();
			fresh.hold('2');
			const page = await holding();
			page.hold('1');
			page.press('[data-tab="entries"]');
			page.one('#lb-entries details[data-key]').setAttribute('open', '');
			page.press('[data-tab="map"]');
			page.press('button[data-show="table"]');
			page.press('.wf-table a[data-box="part-1"]');
			page.one('.wf-map').scrollLeft = 240;
			page.press('[data-tab="details"]');
			page.press('[data-tab="map"]');
			expect(page.one('.wf-map').scrollLeft).toBe(240);

			// the second is held at an address that names none of its parts
			page.window.history.replaceState(null, '', '?group=yours&feature=2');
			page.hold('2');
			expect(page.tab()).toEqual(['lb-summary']);
			expect(page.part()).toEqual([]);
			expect(page.one('.wf-loop').dataset.view).toBe('map');
			expect(page.one('.wf-map').scrollLeft).toBe(0);
			// each element as on a page that held only the second, its attributes in any order
			const markup = (p: typeof page) =>
				[...p.doc.querySelectorAll('#book .lb-body, #book .lb-body *')].map((e) =>
					[e.tagName, ...[...e.attributes].map((a) => `${a.name}=${a.value}`).sort()].join(' ')
				);
			expect(markup(page)).toEqual(markup(fresh));

			// each press is heard once: twice would open a round and close it again
			page.press('[data-tab="map"]');
			expect(page.one('.wf-map').scrollLeft).toBe(0);
			page.press('.lb-stack button[data-open="review-2-round-1"]');
			expect(page.part()).toEqual(['review-2-round-1']);
			expect(page.named()).toEqual(['map', 'review-2-round-1']);
			// and its next drawing brings back nothing of the first
			page.again('2');
			expect(page.part()).toEqual(['review-2-round-1']);
			expect(page.one('.wf-loop').dataset.view).toBe('map');
			expect(page.doc.querySelectorAll('#lb-entries details[open]')).toHaveLength(0);
			await fresh.close();
			await page.close();
		});

		it('keeps the open tab, part, fold and scroll through the Feature’s next drawing, and the focus outside it', async () => {
			const page = await holding();
			page.hold('1');
			page.press('[data-tab="entries"]');
			page.one('#lb-entries details[data-key]').setAttribute('open', '');
			page.press('[data-tab="map"]');
			page.press('.wf-table a[data-box="part-1"]');
			page.one('.wf-map').scrollLeft = 240;
			page.element('find').focus();
			fileLogbook(root).write({ at: at.toISOString(), feature: '1', kind: 'paused', why: 'spent' });
			page.again('1');
			expect(page.one('#lb-entries').textContent).toContain('Paused: spent');
			expect(page.tab()).toEqual(['lb-map']);
			expect(page.part()).toEqual(['part-1']);
			expect(page.one('.wf-map').scrollLeft).toBe(240);
			expect(page.one('#lb-entries details[data-key]').hasAttribute('open')).toBe(true);
			expect(page.focused()).toBe('find');
			await page.close();
		});
	});

	// A Session's head, Transcript and two-press buttons started inside the open Feature by a page that is not the Session page: their scripts run in one scope with the factory's own, that element scrolls, the address keeps the line in its query, and a line's detail stands under it
	describe('with a Session inside the open Feature', () => {
		const said = (content: object) =>
			JSON.stringify({ type: 'assistant', message: { content: [content] } });
		const words = (text: string) => said({ type: 'text', text });
		const reads = (id: string, file: string) =>
			said({ type: 'tool_use', id, name: 'Read', input: { file_path: file } });
		const result = (id: string, content: string) =>
			JSON.stringify({
				type: 'user',
				message: { content: [{ type: 'tool_result', tool_use_id: id, content }] }
			});
		// two running Sessions, of Feature 1 and Feature 2
		const FIRST = [words('Reading the log'), reads('a', 'a.ts'), result('a', 'one')];
		const SECOND = [words('Writing the report'), reads('b', 'b.ts'), result('b', 'two')];
		const viewOf = (id: string, transcript: readonly string[]) => ({
			id,
			runs: [],
			lines: [],
			transcript
		});
		const where = (feature: string): SessionWhere => ({
			feature,
			repo: 'o/app',
			home: true,
			base: 'main',
			branch: `factory/${feature}`,
			build: 1,
			building: true,
			attempt: null,
			model: null,
			effort: null,
			commit: null,
			pullUrl: null,
			running: null,
			review: false,
			alive: {
				startedAt: minutesAgo(5),
				wroteAt: minutesAgo(1),
				stuckMs: 600_000,
				readAt: at.toISOString()
			}
		});
		const HOLDER = `
			const at = document.createElement('div');
			at.id = 'holder';
			document.getElementById('open').append(at);
			const line = () => new URLSearchParams(location.search).get('line');
			const go = (to) => {
				const query = new URLSearchParams(location.search);
				if (to === null) query.delete('line');
				else query.set('line', to);
				history.replaceState(history.state, '', '?' + query.toString());
			};
			let session;
			window.hold = (markup, events) => {
				go(null);
				if (events === null) delete at.dataset.events;
				else at.dataset.events = events;
				swapIn(at, markup);
				startTranscript(at, {
					named: line,
					name: go,
					follow: (moved, ended) => addEventListener('popstate', moved, { signal: ended })
				});
				startSessionActions(at);
				session = startSession(at, {
					box: () => at,
					scrolls: (moved, ended) => at.addEventListener('scroll', moved, { signal: ended }),
					named: () => line() !== null,
					forget: () => go(null)
				});
			};
			window.take = (event) => session.take(event);`;
		const holding = async () => {
			const draw = await drawn();
			const page = open((q) => {
				const { page: whole, main } = draw(q);
				const end = '</script>\n</body>';
				return { page: () => whole().replace(end, () => `{${HOLDER}}${end}`), main };
			}, '?group=yours&feature=1');
			// each line's detail as the server gives it; `held` keeps the answers until they are let go
			const transcripts = new Map<string, readonly string[]>();
			const asked: string[] = [];
			const held: (() => void)[] = [];
			let holds = false;
			const ticking = new Set<unknown>();
			const fetch = page.window.fetch.bind(page.window);
			const every = page.window.setInterval.bind(page.window);
			const never = page.window.clearInterval.bind(page.window);
			Object.assign(page.window, {
				fetch: (url: string, init?: Parameters<typeof fetch>[1]) => {
					const [, id = '', name = ''] = /^\/sessions\/([^/]+)\/lines\/(.+)$/.exec(url) ?? [];
					if (id === '') return fetch(url, init);
					asked.push(url);
					const found = sessionPassages(transcripts.get(id) ?? [], { env: {}, check: [] });
					const answer = {
						ok: true,
						text: () => Promise.resolve(String(transcriptDetail(found, [], id, name)))
					};
					if (!holds) return Promise.resolve(answer);
					return new Promise((done) => {
						held.push(() => done(answer));
					});
				},
				// the clocks that run, each a second apart
				setInterval: (then: () => void, ms: number) => {
					const timer = every(then, ms);
					ticking.add(timer);
					return timer;
				},
				clearInterval: (timer: Parameters<typeof never>[0]) => {
					ticking.delete(timer);
					never(timer);
				}
			});
			const el = page.element('holder');
			let height = 1000;
			Object.defineProperties(el, {
				scrollHeight: { get: () => height },
				clientHeight: { value: 400 }
			});
			const one = (selector: string) => {
				const found = page.doc.querySelector(`#holder ${selector}`);
				if (!(found instanceof page.window.HTMLElement)) throw new Error(`no ${selector}`);
				return found;
			};
			// the stream that carries the Session, and what it has brought so far
			let changes = sessionChanges();
			const shown = (id: string) => page.doc.querySelector(`#holder [data-at="${id}"]`);
			return {
				...page,
				one,
				el,
				asked,
				ticking,
				shown,
				hold: (id: string, feature: string, lines: readonly string[], events?: string) => {
					transcripts.set(id, lines);
					changes = sessionChanges();
					const main = sessionMain(
						sessionShown(viewOf(id, lines), NO_LINKS, {
							live: true,
							where: where(feature),
							actions: ['stop']
						}),
						undefined,
						'under'
					);
					page.window.eval(`hold(${JSON.stringify(main)}, ${JSON.stringify(events ?? null)})`);
				},
				// an event of the Session, brought by a stream that is not its own
				take: (id: string, feature: string, lines: readonly string[], ends = false) => {
					transcripts.set(id, lines);
					height += 100;
					const event = changes(
						sessionUpdate(
							{
								session: viewOf(id, lines),
								lines: [],
								cursor: { start: null, given: lines.length },
								state: ends ? 'ended' : 'going'
							},
							NO_LINKS,
							undefined,
							where(feature),
							[],
							['stop'],
							'under'
						)
					);
					page.window.eval(`take(${JSON.stringify(event)})`);
				},
				press: (selector: string, detail = 1) => {
					page.click(`#holder ${selector}`, detail);
				},
				scroll: (to: number) => {
					el.scrollTop = to;
					el.dispatchEvent(new page.window.Event('scroll'));
				},
				// the line selected, and what the pane says right under it
				line: () => one('.tx-list a[aria-current="true"]').dataset.at,
				under: () => {
					const on = one('.tx-list a[aria-current="true"]');
					const pane = (on.closest('.tx-words') ?? on).nextElementSibling;
					if (pane.id !== 'tx-pane') return null;
					return [...pane.querySelectorAll('.tx-detail')]
						.filter((d) => !d.hasAttribute('hidden'))
						.map((d) => d.getAttribute('data-at'));
				},
				follows: () => one('#follow-said').textContent.startsWith('Following'),
				wait: () => {
					holds = true;
				},
				letGo: () => {
					holds = false;
					for (const answer of held.splice(0)) answer();
				}
			};
		};

		it('runs beside the factory’s own scripts, with no clash, and takes its events from another stream', async () => {
			const page = await holding();
			// the page has the scripts and starts none of them itself
			expect(page.element('holder').innerHTML).toBe('');
			page.hold('s-1', '1', FIRST);
			expect([page.line(), page.follows(), page.el.scrollTop]).toEqual(['call-1', true, 1000]);
			// it opens no stream of its own
			expect(page.streams()).toEqual(['/factory/events?group=yours&feature=1']);
			page.take('s-1', '1', [...FIRST, words('Now the report')]);
			expect([page.line(), page.el.scrollTop]).toEqual(['passage-2', 1100]);

			// Stop asks first, in the Session's own element, and posts once
			page.press('[data-saction="stop"]');
			expect(page.one('[data-saction="stop"]').textContent).toBe('Stop it?');
			page.take('s-1', '1', [...FIRST, words('Now the report'), reads('c', 'c.ts')]);
			expect(page.one('[data-saction="stop"]').textContent).toBe('Stop it?');
			page.press('[data-saction="stop"]', 0);
			await vi.waitFor(() => {
				expect(page.one('[data-sresult]').textContent).toBe('Stopping');
			});
			expect(page.posts).toEqual(['/fleet/stop?feature=1']);

			// the factory's own script still steps its list, and takes its stream
			page.element('row-1').focus();
			page.key('j');
			expect(page.focused()).toBe('row-2');
			await vi.waitFor(() => {
				expect(page.streams()).toEqual(['/factory/events?group=yours&feature=2']);
			});
			page.event();
			expect(page.opened()).toBe('2');
			await page.close();
		});

		it('shows a line’s detail under its line, and moves it with the line', async () => {
			const page = await holding();
			page.hold('s-1', '1', FIRST);
			await vi.waitFor(() => {
				expect(page.under()).toEqual(['call-1']);
			});
			expect(page.asked).toEqual(['/sessions/s-1/lines/call-1']);
			expect(page.one('#tx-pane').textContent).toContain('a.ts');
			page.press('a[data-at="passage-1"]');
			expect([page.line(), page.under()]).toEqual(['passage-1', ['passage-1']]);
			// the pane is one, and stands inside the line's own item
			expect(page.doc.querySelectorAll('#tx-pane')).toHaveLength(1);
			expect(page.one('#tx-pane').closest('li')?.id).toBe('passage-1');
			// Enter opens it with the focus in it, and Escape goes back to the line
			page.press('a[data-at="call-1"]', 0);
			expect(page.focused()).toBe('tx-pane');
			page.key('Escape');
			expect(page.doc.activeElement).toBe(page.one('a[data-at="call-1"]'));
			page.key('ArrowUp');
			expect([page.line(), page.under()]).toEqual(['passage-1', ['passage-1']]);
			await page.close();
		});

		it('never shows another line’s detail under a line while its own is read, and keeps it as the Session goes on', async () => {
			const page = await holding();
			page.hold('s-1', '1', FIRST);
			await vi.waitFor(() => {
				expect(page.under()).toEqual(['call-1']);
			});
			page.wait();
			page.take('s-1', '1', [...FIRST, words('Now the report')]);
			page.press('a[data-at="call-1"]');
			// read before, and read again since the event: what it said stays until the answer
			expect(page.under()).toEqual(['call-1']);
			page.press('a[data-at="passage-2"]');
			expect(page.under()).toEqual([]);
			page.letGo();
			await vi.waitFor(() => {
				expect(page.under()).toEqual(['passage-2']);
			});
			await page.close();
		});

		it('stands the detail of a line in a closed fold under the fold, and under the line once it opens', async () => {
			const page = await holding();
			page.hold('s-1', '1', [
				...FIRST,
				reads('b', 'b.ts'),
				result('b', 'two'),
				reads('c', 'c.ts'),
				result('c', 'three')
			]);
			expect(page.line()).toBe('call-3');
			const fold = page.one('.tx-fold > details');
			expect(fold.nextElementSibling.id).toBe('tx-pane');
			fold.setAttribute('open', '');
			fold.dispatchEvent(new page.window.Event('toggle'));
			expect(page.one('#tx-pane').closest('li')?.id).toBe('call-3');
			await page.close();
		});

		it('pauses following on a chosen line or a scroll up of the box the page names, and Follow goes on', async () => {
			const page = await holding();
			page.hold('s-1', '1', FIRST);
			page.press('a[data-at="passage-1"]');
			expect(page.follows()).toBe(false);
			// the address is the page's own, with the open Feature still in it and nothing after a `#`
			expect(page.address()).toBe('?group=yours&feature=1&line=passage-1');
			expect(page.window.location.hash).toBe('');
			const more = [...FIRST, words('Now the report')];
			page.take('s-1', '1', more);
			expect(page.line()).toBe('passage-1');
			page.press('#follow');
			expect([page.line(), page.follows(), page.el.scrollTop]).toEqual(['passage-2', true, 1100]);
			expect(page.address()).toBe('?group=yours&feature=1');
			page.scroll(1100);
			page.scroll(100);
			expect(page.follows()).toBe(false);
			page.press('#follow');
			page.take('s-1', '1', more, true);
			expect(page.one('#follow-bar').hidden).toBe(true);
			expect(page.one('#session-view').classList.contains('live')).toBe(false);
			await page.close();
		});

		it('leaves no selected line, timer, stream or listener of the first Session as a second takes its element', async () => {
			const page = await holding();
			const before = page.ticking.size;
			page.wait();
			page.hold('s-1', '1', FIRST, '/sessions/s-1/events');
			page.press('a[data-at="call-1"]');
			page.press('[data-saction="stop"]');
			expect(page.follows()).toBe(false);
			expect(page.ticking.size).toBe(before + 1);

			page.hold('s-2', '2', SECOND, '/sessions/s-2/events');
			expect([page.line(), page.follows()]).toEqual(['call-1', true]);
			expect(page.ticking.size).toBe(before + 1);
			expect(page.streams()).toEqual([
				'/factory/events?group=yours&feature=1',
				'/sessions/s-2/events'
			]);
			// what the first had asked for comes late, and is not shown under the second's line
			page.letGo();
			await vi.waitFor(() => {
				expect(page.one('#tx-pane').textContent).toContain('b.ts');
			});
			expect(page.one('#tx-pane').textContent).not.toContain('a.ts');
			// each press is heard once: twice would post twice
			expect(page.one('[data-saction="stop"]').textContent).toBe('Stop');
			page.press('[data-saction="stop"]', 0);
			expect(page.posts).toEqual([]);
			page.press('[data-saction="stop"]', 0);
			expect(page.posts).toEqual(['/fleet/stop?feature=2']);
			// a scroll moves only the second, and the address names only its line
			page.press('a[data-at="passage-1"]');
			expect(page.address()).toBe('?group=yours&feature=1&line=passage-1');
			page.press('#follow');
			expect(page.address()).toBe('?group=yours&feature=1');
			await page.close();
		});
	});

	describe('the tabs of the open Feature', () => {
		const review = async (width?: number) => {
			handedBack([{ cause: 'review', issues: [0, 1, 2] }]);
			let lists = await read(tracker());
			const page = open(
				(query) => factory(lists, undefined, query, true, undefined, TAKES),
				'?group=yours&feature=1',
				undefined,
				width
			);
			const tab = () => page.doc.querySelector('#tabs [aria-selected="true"]')?.id;
			return {
				...page,
				tab,
				// what the Tracker says next
				becomes: async (t: FakeTracker) => {
					lists = await read(t);
					page.event();
				}
			};
		};

		it('keeps a pick and a note not sent through a look at each tab, and sends them', async () => {
			const page = await review();
			page.click('form[data-reply$="comment%3A1"] input[value="B"]');
			const note = () => page.doc.querySelector('form[data-reply$="comment%3A1"] textarea');
			const area = note();
			if (!(area instanceof page.window.HTMLTextAreaElement)) throw new Error('no note');
			area.value = 'it fits';
			area.dispatchEvent(new page.window.Event('input', { bubbles: true }));
			for (const name of ['summary', 'entries', 'details']) {
				page.press(`tab-${name}`);
				expect(page.address()).toBe(`?group=yours&feature=1&tab=${name}`);
				expect(note()).toBeNull();
				page.event();
			}
			page.press('tab-yours');
			expect(page.address()).toBe('?group=yours&feature=1');
			expect(page.doc.querySelector('[data-send-all]')?.textContent).toBe('Send 1 reply');
			page.click('[data-send-all]');
			await vi.waitFor(() => {
				expect(page.bodies).toEqual([{ letter: 'B', note: 'it fits' }]);
			});
			await page.close();
		});

		it('moves by the left and right arrows, Home and End, and leaves j and k to the list', async () => {
			const page = await review();
			page.element('tab-yours').focus();
			for (const [key, name] of [
				['ArrowRight', 'summary'],
				['End', 'details'],
				['ArrowRight', 'yours'],
				['ArrowLeft', 'details'],
				['Home', 'yours']
			] as const) {
				expect(page.key(key), key).toBe(false);
				// marked before its panel comes, and focused after
				expect([page.tab(), page.focused()], key).toEqual([`tab-${name}`, `tab-${name}`]);
				page.event();
				expect([page.tab(), page.focused()], key).toEqual([`tab-${name}`, `tab-${name}`]);
				const panel = page.doc.querySelector('[role="tabpanel"]');
				expect(panel?.getAttribute('aria-labelledby')).toBe(`tab-${name}`);
				expect(page.element(`tab-${name}`).getAttribute('aria-controls')).toBe(panel?.id);
			}
			expect(page.doc.querySelectorAll('#tabs [tabindex="0"]')).toHaveLength(1);
			page.key('j');
			expect(page.focused()).toBe('row-2');
			await page.close();
		});

		it('opens a tab for Back to leave on a wide window, and leads a phone’s Back to the list', async () => {
			const page = await review();
			const steps = page.window.history.length;
			page.press('tab-entries');
			expect(page.window.history.length).toBe(steps + 1);
			page.window.history.replaceState(null, '', '/factory?group=yours&feature=1');
			page.window.dispatchEvent(new page.window.Event('popstate'));
			page.event();
			expect(page.tab()).toBe('tab-yours');
			await page.close();
			const small = await review(390);
			small.press('tab-entries');
			expect([small.screen(), small.tab()]).toEqual(['open', 'tab-entries']);
			small.window.history.back();
			expect(small.screen()).toBe('list');
			await small.close();
		});

		it.each([390, 320])(
			'has its tabs in one row at %i px, which scrolls inside itself and shows the open one whole',
			async (width) => {
				// a row as wide as the window less its gutters, over tabs that are wider together
				const names = ['yours', 'summary', 'map', 'entries', 'details'] as const;
				const WIDTHS = { yours: 190, summary: 88, map: 52, entries: 96, details: 74 };
				vi.spyOn(DomElement.prototype, 'getBoundingClientRect').mockImplementation(function (
					this: DomElement
				) {
					const row = this.closest('#tabs');
					const window = this.ownerDocument.defaultView;
					if (row === null || window === null) return fromPartial({ left: 0, right: 0, top: 0 });
					if (this === row) return fromPartial({ left: 12, right: window.innerWidth - 12, top: 0 });
					const nth = names.findIndex((n) => this.id === `tab-${n}`);
					const left =
						12 - row.scrollLeft + names.slice(0, nth).reduce((sum, n) => sum + WIDTHS[n], 0);
					return fromPartial({ left, right: left + WIDTHS[names[nth] ?? 'map'], top: 0 });
				});
				const page = await review(width);
				const row = () => page.element('tabs');
				expect(page.window.getComputedStyle(row()).overflowX).toBe('auto');
				expect(page.window.getComputedStyle(row()).flexWrap).toBe('nowrap');
				const inSight = (what: string) => {
					const box = page.element(page.tab() ?? '').getBoundingClientRect();
					expect(box.left, what).toBeGreaterThanOrEqual(12);
					expect(box.right, what).toBeLessThanOrEqual(page.window.innerWidth - 12);
				};
				for (const name of [...names, ...[...names].reverse()]) {
					page.press(`tab-${name}`);
					expect(page.tab()).toBe(`tab-${name}`);
					inSight(name);
				}
				// turned to a wide window and back, and over the list and back
				page.press('tab-details');
				page.resize(844);
				row().scrollLeft = 0;
				page.resize(width);
				inSight('turned');
				page.window.history.back();
				expect(page.screen()).toBe('list');
				row().scrollLeft = 0;
				page.window.history.forward();
				expect(page.screen()).toBe('open');
				inSight('back from the list');
				vi.restoreAllMocks();
				await page.close();
			}
		);

		it('opens the red check with the focus on it, from the button and from its address', async () => {
			redCheck();
			const draw = await drawn();
			const page = open(draw, '?group=yours&feature=1');
			page.click('#open .move a[href*="red-check"]', 1);
			page.event();
			const lands = (p: typeof page) => {
				expect(p.focused()).toBe('red-check');
				expect(p.element('red-check').querySelector('details')?.hasAttribute('open')).toBe(true);
			};
			lands(page);
			page.event();
			lands(page);
			await page.close();
			const direct = open(draw, '?group=yours&feature=1&tab=entries&part=red-check');
			direct.event();
			lands(direct);
			await direct.close();
		});

		it('keeps the tab, an open fold, the focus and the scroll through an event', async () => {
			redCheck();
			const page = open(await drawn(), '?group=yours&feature=1&tab=entries');
			const fold = page.doc.querySelector('#open .book details[data-key]');
			const summary = fold?.querySelector('summary');
			if (!(summary instanceof page.window.HTMLElement)) throw new Error('no fold');
			fold?.setAttribute('open', '');
			summary.focus();
			page.window.scrollTo(0, 300);
			fileLogbook(root).write({
				at: minutesAgo(1),
				feature: '1',
				kind: 'ticketStarted',
				ticket: '72'
			});
			page.event();
			expect(page.doc.querySelector('#tab-entries')?.getAttribute('aria-selected')).toBe('true');
			expect(page.doc.querySelector('#open .book details[open]')).toBe(fold);
			expect(page.doc.activeElement).toBe(summary);
			expect(page.window.scrollY).toBe(300);
			await page.close();
		});

		it('gives a Feature that enters Your move its tab, marked and said, and stays where the person is', async () => {
			const t = tracker();
			let draw = await drawn(t);
			const page = open((query) => draw(query), '?group=shelf&feature=5&tab=summary');
			expect(page.doc.getElementById('tab-yours')).toBeNull();
			await t.addSignal('5', 'needsInfo');
			draw = await drawn(t);
			logged('5', []);
			page.event();
			expect(page.element('tab-yours').querySelector('.fy-asks')).not.toBeNull();
			expect(page.doc.querySelector('#tabs [aria-selected="true"]')?.id).toBe('tab-summary');
			expect(page.said()).toBe('Exports #5 now waits on you. Its Your move tab says what for.');
			// and one that leaves it keeps the tab that is open
			page.press('tab-details');
			await t.removeSignal('5', 'needsInfo');
			draw = await drawn(t);
			page.event();
			expect(page.doc.querySelector('#tabs [aria-selected="true"]')?.id).toBe('tab-details');
			expect(page.line()).toBe(
				'Exports #5 no longer waits on you. It is on the Shelf, with no Go yet.'
			);
			await page.close();
		});

		it('keeps a Feature of another repo open as it merges, and its repo in every address the script writes', async () => {
			const other = mkdtempSync(join(tmpdir(), 'nightjar-factory-other-'));
			try {
				logged('12', [], other);
				const t = new FakeTracker('ann', () => at).add({
					id: '12',
					title: 'Billing',
					assignees: ['ann'],
					signals: ['human'],
					body: repoLine('o/other')
				});
				let lists = await read(t);
				const page = open(
					(query) =>
						factory(lists, undefined, query, true, undefined, {
							repos: [{ name: 'o/other', root: other }]
						}),
					'?feature=12'
				);
				expect(page.address()).toBe('?group=yours&feature=12&repo=o%2Fother');
				page.press('tab-entries');
				lists = await read(new FakeTracker('ann', () => at));
				page.event();
				expect(page.address()).toBe('?group=yours&feature=12&repo=o%2Fother&tab=entries');
				expect(page.doc.getElementById('panel-entries')).not.toBeNull();
				expect(page.doc.querySelector('#fy-did a')?.getAttribute('href')).toBe(
					'/factory?feature=12&repo=o%2Fother'
				);
				await page.close();
			} finally {
				rmSync(other, { recursive: true, force: true });
			}
		});
	});

	describe('the Map of the open Feature', () => {
		// what the page animated, by the class of each mark
		let played: string[] = [];
		beforeEach(() => {
			played = [];
			vi.spyOn(DomElement.prototype, 'animate').mockImplementation(function (this: DomElement) {
				played.push(this.getAttribute('class') ?? '');
				return fromPartial({ onfinish: null });
			});
		});
		afterEach(() => {
			vi.restoreAllMocks();
		});
		const mapOf = async (query: string, width?: number) => {
			const page = open(await drawn(), query, undefined, width);
			const one = (selector: string) => {
				const el = page.doc.querySelector(`#open ${selector}`);
				if (el === null) throw new Error(`no ${selector}`);
				return el;
			};
			return {
				...page,
				one,
				// presses what a selector finds, a shape of the drawing too, and the page's stream answers
				tap: (selector: string) => {
					const el = one(selector);
					if (el instanceof page.window.HTMLElement || el instanceof page.window.SVGElement)
						el.focus();
					el.dispatchEvent(
						new page.window.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })
					);
					page.event();
				},
				// the parts, rounds and fixes that are open
				parts: () =>
					[...page.doc.querySelectorAll('#panel-map .wf-box:not([hidden])')].map((e) => e.id),
				back: (to: string) => {
					page.window.history.replaceState(null, '', `/factory${to}`);
					page.window.dispatchEvent(new page.window.Event('popstate'));
					page.event();
				}
			};
		};
		const AT = '?group=yours&feature=1&tab=map';

		it.each([
			['part-2', '.wf-map a[data-box="part-2"]'],
			['review-round-2', '.wf-map g[data-open="review-round-2"]'],
			['review-fix-1', '.wf-map g[data-open="review-fix-1"]']
		])('opens %s under the Map, at an address that opens it again', async (part, control) => {
			ran('1', FOR_REVIEW);
			const page = await mapOf(AT);
			expect(page.parts()).toEqual([]);
			const steps = page.window.history.length;
			page.tap(control);
			expect(page.parts()).toEqual([part]);
			expect(page.one('[data-map-said]').textContent).toMatch(/^Showing /);
			expect(page.address()).toBe(`${AT}&part=${part}`);
			// it takes the place of the part before it, with no step for Back
			expect(page.window.history.length).toBe(steps);
			expect(page.streams()).toEqual([`/factory/events${AT}&part=${part}`]);
			const again = await mapOf(`${AT}&part=${part}`);
			expect(again.parts()).toEqual([part]);
			expect(again.focused()).toBe(part);
			await again.close();
			// a second press closes it
			page.tap(control);
			expect(page.parts()).toEqual(part === 'part-2' ? [] : ['part-3']);
			page.key('Escape');
			page.event();
			expect([page.parts(), page.address()]).toEqual([[], AT]);
			await page.close();
		});

		it('leads from a round to the whole Review, and Back to the round', async () => {
			ran('1', FOR_REVIEW);
			const page = await mapOf(`${AT}&part=review-round-1`);
			page.tap('#review-round-1 .lb-back a');
			expect([page.parts(), page.focused()]).toEqual([['part-3'], 'part-3']);
			expect(page.address()).toBe(`${AT}&part=part-3`);
			page.back(`${AT}&part=review-round-1`);
			expect(page.parts()).toEqual(['review-round-1']);
			page.back(AT);
			expect(page.parts()).toEqual([]);
			await page.close();
		});

		it('opens the part a row of the Summary names, with the focus on it, and keeps both through an event', async () => {
			ran('1', FOR_REVIEW);
			const page = await mapOf('?group=yours&feature=1&tab=summary');
			page.tap('.lb-story a[href*="part=part-2"]');
			for (const _ of [1, 2]) {
				expect(page.doc.querySelector('#tabs [aria-selected="true"]')?.id).toBe('tab-map');
				expect([page.parts(), page.focused()]).toEqual([['part-2'], 'part-2']);
				page.event();
			}
			await page.close();
		});

		it('finds the same part, view and scroll after a look at another tab, by the tab and by Back', async () => {
			ran('1', FOR_REVIEW);
			const page = await mapOf(AT);
			page.tap('.wf-table a[data-box="part-2"]');
			page.one('.wf-map').scrollLeft = 240;
			for (const back of [
				() => {
					page.press('tab-map');
				},
				() => {
					page.back(`${AT}&part=part-2`);
				}
			]) {
				page.press('tab-entries');
				expect(page.doc.getElementById('panel-map')).toBeNull();
				page.event();
				back();
				expect([page.parts(), page.one('.wf-map').scrollLeft]).toEqual([['part-2'], 240]);
				expect(page.address()).toBe(`${AT}&part=part-2`);
			}
			page.tap('button[data-show="table"]');
			expect([page.shows('.wf-table'), page.shows('.wf-map')]).toEqual([true, false]);
			page.press('tab-summary');
			page.press('tab-map');
			expect([page.shows('.wf-table'), page.shows('.wf-map')]).toEqual([true, false]);
			await page.close();
		});

		it('keeps the open part, the scroll and the focus as the build goes on, and moves only what changed', async () => {
			ran('7', FOR_REVIEW.slice(0, 4));
			building('7', 'Imports', ['built']);
			const page = await mapOf('?group=building&feature=7&tab=map');
			page.tap('.wf-map g[data-open="review-round-1"]');
			page.one('.wf-map').scrollLeft = 120;
			page.window.scrollTo(0, 300);
			// another list, and a search, change every address on the page and nothing on the Map
			page.press('name-shelf');
			page.type('im');
			await vi.waitFor(() => {
				expect(page.address()).toContain('find=im');
			});
			page.event();
			expect(played).toEqual([]);
			const round = page.one('.wf-map g[data-open="review-round-1"]');
			if (round instanceof page.window.SVGElement) round.focus();
			fileLogbook(root).write({ at: minutesAgo(2), feature: '7', ...FIXED });
			fileLogbook(root).write({ at: minutesAgo(1), feature: '7', ...reviewed('which name?') });
			page.event();
			expect(page.parts()).toEqual(['review-round-1']);
			expect(page.one('.wf-map').scrollLeft).toBe(120);
			expect(page.window.scrollY).toBe(300);
			expect(page.doc.activeElement.getAttribute('data-open')).toBe('review-round-1');
			expect(played.length).toBeGreaterThan(0);
			await page.close();
		});

		it('plays nothing while another tab is open, and nothing late once the Map opens', async () => {
			ran('7', FOR_REVIEW.slice(0, 4));
			building('7', 'Imports', ['built']);
			const page = await mapOf('?group=building&feature=7&tab=map');
			page.press('tab-entries');
			ran('7', FOR_REVIEW.slice(4));
			page.event();
			page.press('tab-map');
			page.event();
			expect(played).toEqual([]);
			await page.close();
		});

		it('leaves the arrow keys to the Map while the focus is there, and steps the list with j', async () => {
			ran('1', FOR_REVIEW);
			const page = await mapOf(AT);
			for (const selector of ['.wf-map', '.wf-map a[data-box="part-2"]', '.wf-map g[data-open]']) {
				const el = page.one(selector);
				if (el instanceof page.window.HTMLElement || el instanceof page.window.SVGElement)
					el.focus();
				expect(page.doc.activeElement).toBe(el);
				for (const key of ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'])
					// not prevented, so the browser scrolls the Map with it
					expect(page.key(key), `${selector} ${key}`).toBe(true);
				expect(page.doc.activeElement).toBe(el);
			}
			page.key('j');
			expect(page.focused()).toBe('row-2');
			await page.close();
		});

		it.each([
			['the part in flight while a build runs', '7', '.wm-run'],
			['the person’s part with no build running', '1', '.lb-is-handed > a']
		])('opens the Map on %s', async (_, id, selector) => {
			ran(id, id === '7' ? FOR_REVIEW.slice(0, 4) : FOR_REVIEW);
			if (id === '7') building('7', 'Imports', ['built']);
			const page = await mapOf(`?feature=${id}&tab=summary`);
			const { DOMRect } = page.window;
			// a Map 1200 wide in a region of 400, with the part to be seen at 900
			vi.spyOn(DomElement.prototype, 'scrollWidth', 'get').mockReturnValue(1200);
			vi.spyOn(DomHTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
			vi.spyOn(DomElement.prototype, 'getBoundingClientRect').mockImplementation(function (
				this: DomElement
			) {
				if (this.matches('.wf-map')) return new DOMRect(0, 0, 400, 10);
				return this.matches(`.wf-map ${selector}`)
					? new DOMRect(900, 0, 100, 10)
					: new DOMRect(0, 0, 0, 0);
			});
			page.press('tab-map');
			expect(page.one('.wf-map').scrollLeft).toBe(750);
			await page.close();
		});

		it('shows nothing of one Feature’s Map in the next one’s', async () => {
			ran('1', TWICE('no test'));
			ran('2', TWICE('no name'));
			const page = await mapOf(AT);
			page.tap('.wf-table a[data-box="part-1"]');
			page.tap('button[data-show="table"]');
			page.one('.wf-map').scrollLeft = 240;
			// by Back from one Map to the other, and by the list
			page.back('?group=yours&feature=2&tab=map');
			const fresh = () => {
				expect(page.opened()).toBe('2');
				expect(page.parts()).toEqual([]);
				expect(page.one('.wf-loop').getAttribute('data-view')).toBe('map');
				expect(page.one('.wf-map').scrollLeft).toBe(0);
			};
			fresh();
			expect(played).toEqual([]);
			page.back(`${AT}&part=part-1`);
			expect(page.parts()).toEqual(['part-1']);
			page.press('row-2');
			page.press('tab-map');
			fresh();
			// each press is heard once: twice would open a round and close it again
			page.tap('.lb-stack button[data-open="review-2-round-1"]');
			expect(page.parts()).toEqual(['review-2-round-1']);
			await page.close();
		});

		it('opens a row of the list a phone has in place of the Map, and Back leads to the list of Features', async () => {
			ran('1', FOR_REVIEW);
			const page = await mapOf('?group=yours&feature=1', 390);
			page.press('tab-map');
			expect([page.shows('.lb-stack'), page.shows('.wf-map')]).toEqual([true, false]);
			page.tap('.lb-stack button[data-open="review-round-1"]');
			expect(page.parts()).toEqual(['review-round-1']);
			expect(page.one('.lb-stack [aria-expanded="true"]').getAttribute('data-open')).toBe(
				'review-round-1'
			);
			page.window.history.back();
			expect(page.screen()).toBe('list');
			await page.close();
		});
	});

	describe('once `nightjar ui` stops', () => {
		const HEARD = new Date(2026, 10, 10, 14, 2);
		beforeEach(() => {
			vi.useFakeTimers({ toFake: ['Date'], now: HEARD });
		});
		afterEach(() => {
			vi.useRealTimers();
		});
		const LOST = `This page lost nightjar ui, so it shows what it knew at ${clock(HEARD.toISOString())}. Is it still running?`;
		// a page that heard from `nightjar ui` at 14:02 and lost it at 14:05
		const losing = async (query = '', width?: number) => {
			const page = open(await drawn(), query, undefined, width);
			page.event();
			vi.setSystemTime(new Date(HEARD.getTime() + 3 * 60_000));
			page.fail();
			return page;
		};

		it('says so in the head after two silent seconds, with when it last heard, and once to a screen reader', async () => {
			const page = await losing();
			expect(page.lost()).toBeNull();
			page.silence();
			expect(page.lost()).toBe(LOST);
			expect(page.element('fy-lost').closest('.fy-head')).not.toBeNull();
			expect(page.said()).toBe(LOST);
			// the browser asks again and again, and each time fails
			page.element('fy-said').textContent = '';
			page.fail();
			page.silence();
			expect(page.lost()).toBe(LOST);
			expect(page.said()).toBe('');
			await page.close();
		});

		it('says nothing of a stream that comes back within that time', async () => {
			const page = await losing();
			page.event();
			page.silence();
			expect(page.lost()).toBeNull();
			expect(page.said()).toBe('');
			await page.close();
		});

		it('keeps the line through a press on a window and on a row, and takes it away at the next message', async () => {
			const page = await losing();
			page.silence();
			for (const id of ['#win-5', '#row-2']) {
				page.click(id, 1);
				page.fail();
				page.silence();
				expect(page.lost(), id).toBe(LOST);
				expect(page.opened()).toBe('1');
			}
			page.event();
			expect(page.lost()).toBeNull();
			// what was pressed last opens, and no word of the loss is left for a screen reader
			expect(page.opened()).toBe('2');
			expect(page.said()).toBe('Reports #2 is open.');
			await page.close();
		});

		it('counts the two seconds from the failure, whatever is pressed meanwhile', async () => {
			const page = await losing();
			page.click('#win-5', 1);
			page.silence();
			expect(page.lost()).toBe(LOST);
			await page.close();
		});

		it('asks for the stream again itself where the browser gave up', async () => {
			const page = await losing();
			const asks = page.asks();
			page.silence();
			expect(page.asks()).toBe(asks);
			page.fail('gave up');
			page.silence();
			expect(page.asks()).toBe(asks + 1);
			expect(page.streams()).toEqual(['/factory/events?group=yours&feature=1']);
			page.event();
			expect(page.lost()).toBeNull();
			await page.close();
		});

		it('shows the line over an open Feature on a phone, and nothing else of the head', async () => {
			// each state is looked at on a page of its own, as happy-dom keeps the style it worked out for an element that `:has` styles
			const before = await losing('?feature=4', 390);
			expect([before.screen(), before.shows('.fy-head')]).toEqual(['open', false]);
			await before.close();
			const page = await losing('?feature=4', 390);
			page.silence();
			expect([page.screen(), page.shows('#fy-lost')]).toEqual(['open', true]);
			for (const rest of ['.fy-head h1', '.fy-run', '.fy-reads', '.fy-bird', '.fy-jump'])
				expect(page.shows(rest), rest).toBe(false);
			await page.close();
		});
	});

	// the page after a click on one of its links, made with a pointer (a count of 1) or by Enter (none)
	it.each([
		['a window', '#win-5', '5'],
		['a row', '#row-2', '2'],
		['the row of the Feature that is open', '#row-1', '1']
	])(
		'moves the focus to the open Feature’s heading after Enter on %s, and leaves it there after a mouse press',
		async (_what, link, feature) => {
			for (const [detail, focused] of [
				[0, 'open-name'],
				[1, link.slice(1)]
			] as const) {
				const page = open(await drawn());
				page.click(link, detail);
				page.event();
				expect([page.opened(), page.focused()]).toEqual([feature, focused]);
				// an event later the focus is where it was
				page.event();
				expect(page.focused()).toBe(focused);
				await page.close();
			}
		}
	);

	it('leaves the focus with a person who went on before the Feature opened', async () => {
		const page = open(await drawn());
		page.click('#row-2');
		page.type('exp');
		page.event();
		expect([page.opened(), page.focused()]).toEqual(['2', 'find']);
		page.click('#row-1');
		page.key('j');
		page.event();
		expect(page.focused()).toBe('row-2');
		await page.close();
	});

	it('names j, k and the arrow keys over the list', async () => {
		const page = open(await drawn());
		expect(wordsOf(page.doc.querySelector('.fy-keys'))).toBe(
			'j and k, or the arrow keys outside the open Feature, step through the list.'
		);
		await page.close();
	});

	it('listens at the address of what is open, and makes a bare address name it', async () => {
		const page = open(await drawn());
		expect(page.address()).toBe('?group=yours&feature=1');
		expect(page.streams()).toEqual(['/factory/events?group=yours&feature=1']);
		await page.close();
	});

	it('opens what a press names with no reload, and Back returns to what was open', async () => {
		const page = open(await drawn());
		page.press('win-5');
		expect(page.address()).toBe('?group=shelf&feature=5&tab=summary');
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

	it.each([
		['well over the window’s foot', 700, false],
		['160px over it', 740, false],
		['less than 160px over it', 741, true],
		['under it', 1200, true]
	])(
		'at 960x900, scrolls to the Feature a press opened only where it needs to: its top %s',
		async (_where, top, scrolls) => {
			const page = open(await drawn(), '', undefined, 960);
			page.window.happyDOM.setViewport({ width: 960, height: 900 });
			const pane = page.element('open');
			pane.getBoundingClientRect = () => new page.window.DOMRect(0, top, 560, 1200);
			const scrolled = vi.spyOn(pane, 'scrollIntoView');
			page.press('win-5');
			expect(page.opened()).toBe('5');
			expect(page.element('open')).toBe(pane);
			expect(scrolled).toHaveBeenCalledTimes(scrolls ? 1 : 0);
			await page.close();
		}
	);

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

	it('leaves the arrows to a long reason the person scrolls, and keeps their place in it through an event', async () => {
		const why = ['red', ...Array.from({ length: 60 }, (_, i) => `line ${String(i)}`)].join('\n');
		status().happened({ kind: 'needs-info', feature: '1', ticket: null, why, cause: 'check' });
		const page = open(await drawn());
		const reason = page.element('why-1');
		reason.focus();
		reason.scrollTop = 40;
		for (const key of ['ArrowDown', 'ArrowUp']) {
			expect(page.key(key), key).toBe(true);
			expect(page.focused()).toBe('why-1');
		}
		page.event();
		expect(page.element('why-1')).toBe(reason);
		expect(reason.scrollTop).toBe(40);
		expect(page.focused()).toBe('why-1');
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

	it('reads the open Feature’s spec and Tickets once, as its Details open, shows its Tickets, and keeps them and their folds through an event and a look at another tab', async () => {
		const page = open(await drawn());
		page.event();
		expect(page.reads).toEqual([]);
		page.press('tab-details');
		await vi.waitFor(() => {
			expect(page.doc.getElementById('tickets')).not.toBeNull();
		});
		expect(page.reads).toEqual(['/feature?id=1&in=factory']);
		const fold = (key: string) => page.doc.querySelector(`#open details[data-key="${key}"]`);
		expect(fold('fold-tickets')?.hasAttribute('open')).toBe(true);
		fold('fold-spec')?.setAttribute('open', '');
		page.element('tickets').focus();
		const kept = page.doc.getElementById('tickets');
		page.event();
		expect(page.doc.getElementById('tickets')).toBe(kept);
		expect(fold('fold-spec')?.hasAttribute('open')).toBe(true);
		expect(page.focused()).toBe('tickets');
		page.press('tab-yours');
		expect(page.doc.getElementById('tickets')).toBeNull();
		page.press('tab-details');
		expect(['fold-spec', 'fold-tickets'].map((key) => fold(key)?.hasAttribute('open'))).toEqual([
			true,
			true
		]);
		expect(page.reads).toHaveLength(1);
		// another Feature is read for itself
		page.press('win-5');
		page.press('tab-details');
		await vi.waitFor(() => {
			expect(page.reads).toEqual(['/feature?id=1&in=factory', '/feature?id=5&in=factory']);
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
		expect(page.address()).toBe('?group=queue&feature=4&tab=summary&find=fil');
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

	describe('on a phone', () => {
		const onPhone = async (query = '') => open(await drawn(), query, undefined, 390);
		// the scroll of the page, which the simulated DOM keeps but never moves by itself
		const scrolled = (page: ReturnType<typeof open>) => page.window.scrollY;

		it('shows the wall and the list first, and reads no Feature from the Tracker until one is opened', async () => {
			const page = await onPhone();
			expect(page.screen()).toBe('list');
			// its address names the list alone, so a bookmark of it opens the list
			expect(page.address()).toBe('?group=yours');
			page.event();
			expect(page.address()).toBe('?group=yours');
			expect(page.reads).toEqual([]);
			page.press('row-1');
			expect(page.screen()).toBe('open');
			page.press('tab-details');
			await vi.waitFor(() => {
				expect(page.reads).toEqual(['/feature?id=1&in=factory']);
			});
			await page.close();
		});

		it('shows each skip link only on the screen its target is on, and both in a wide window', async () => {
			const page = await onPhone();
			const skips = () =>
				['#factory', '#list', '#open'].filter((to) => page.shows(`.skip[href="${to}"]`));
			expect([page.screen(), ...skips()]).toEqual(['list', '#factory', '#list']);
			page.press('row-1');
			expect([page.screen(), ...skips()]).toEqual(['open', '#factory', '#open']);
			await page.close();
			const wide = open(await drawn());
			for (const to of ['#factory', '#list', '#open'])
				expect(wide.shows(`.skip[href="${to}"]`), to).toBe(true);
			await wide.close();
		});

		it('moves the focus to the heading of the Feature that Enter opened, on its own screen', async () => {
			const page = await onPhone();
			page.click('#row-2');
			page.event();
			expect([page.screen(), page.focused()]).toEqual(['open', 'open-name']);
			page.window.history.back();
			expect([page.screen(), page.focused()]).toEqual(['list', 'row-2']);
			await page.close();
		});

		it.each([
			['the way back on the page', (page: ReturnType<typeof open>) => page.click('.fy-tolist')],
			[
				'the phone’s own Back',
				(page: ReturnType<typeof open>) => {
					page.window.history.back();
				}
			]
		])(
			'opens a Feature on a screen of its own, and %s leads to the same place in the list',
			async (_what, back) => {
				const page = await onPhone('?group=shelf&find=i');
				page.window.scrollTo(0, 420);
				page.press('row-6');
				expect([page.screen(), page.opened()]).toEqual(['open', '6']);
				expect(page.address()).toBe('?group=shelf&feature=6&tab=summary&find=i');
				expect(page.focused()).toBe('open');
				// it starts at its top
				expect(scrolled(page)).toBe(0);
				page.window.scrollTo(0, 90);
				back(page);
				expect(page.screen()).toBe('list');
				expect(page.address()).toBe('?group=shelf&find=i');
				expect(scrolled(page)).toBe(420);
				expect(page.focused()).toBe('row-6');
				expect(page.element('find')).toMatchObject({ value: 'i' });
				// nothing was drawn again, and the way forward opens it once more
				expect(page.streams()).toEqual([
					'/factory/events?group=shelf&feature=6&tab=summary&find=i'
				]);
				page.window.history.forward();
				expect([page.screen(), page.opened()]).toEqual(['open', '6']);
				await page.close();
			}
		);

		it('goes back to the window that was pressed, and to a group from its Feature', async () => {
			const page = await onPhone();
			page.press('win-2');
			expect([page.screen(), page.opened()]).toEqual(['open', '2']);
			page.window.history.back();
			page.event();
			expect(page.focused()).toBe('win-2');
			expect(page.address()).toBe('?group=yours');
			// a group's name lists it, and is a step of its own for Back
			page.press('name-shelf');
			expect([page.screen(), page.address()]).toEqual(['list', '?group=shelf']);
			page.press('row-6');
			page.window.history.back();
			expect([page.screen(), page.address()]).toEqual(['list', '?group=shelf']);
			page.window.history.back();
			page.event();
			expect(page.element('list-name').textContent).toBe('Your move: 2 Features');
			await page.close();
		});

		// a wall whose every group holds a Feature, the Shelf more than the 12 it shows
		const everyGroup = async () => {
			const t = tracker();
			for (let i = 0; i < 20; i++)
				t.add({ id: String(100 + i), title: `Idea ${String(i)}`, assignees: ['ann'] });
			building('7', 'Imports', ['built', 'waiting']);
			return drawn(t, await drafts('3'));
		};
		// what of each group is on the screen, by the page's own stylesheet
		const inSight = (page: ReturnType<typeof open>) => {
			type El = Parameters<typeof page.window.getComputedStyle>[0];
			const shows = (el: El | null): boolean =>
				el === null ||
				(page.window.getComputedStyle(el).display !== 'none' && shows(el.parentElement));
			return [...page.doc.querySelectorAll('.fy-group')].map((g) => {
				const seen = (selector: string) =>
					[...g.querySelectorAll(selector)].filter((el) => shows(el)).length;
				return [wordsOf(g.querySelector('h2')), seen('h2 > a'), seen('.fy-win'), seen('.fy-more')];
			});
		};

		it('has the quiet groups as a name and a whole count, and every window of Your move and Building', async () => {
			const page = open(await everyGroup(), '', undefined, 760);
			expect(inSight(page)).toEqual([
				['Your move 2', 1, 2, 0],
				['Building 1', 1, 1, 0],
				['Pull request 1', 1, 0, 0],
				['Queue 1', 1, 0, 0],
				['Shelf 22', 1, 0, 0],
				['Merged 0', 1, 0, 0]
			]);
			// a pixel wider, the wall has its windows
			page.resize(761);
			expect(inSight(page)).toEqual([
				['Your move 2', 1, 2, 0],
				['Building 1', 1, 1, 0],
				['Pull request 1', 1, 1, 0],
				['Queue 1', 1, 1, 0],
				['Shelf 22', 1, 12, 1],
				['Merged 0', 1, 0, 0]
			]);
			await page.close();
		});

		it.each([
			['a finger', 1],
			['the keyboard', 0]
		])('lists a quiet group on a press of its name by %s', async (_what, detail) => {
			const page = open(await everyGroup(), '', undefined, 390);
			for (const [key, name] of [
				['pull', 'Pull request: 1 Feature'],
				['queue', 'Queue: 1 Feature'],
				['shelf', 'Shelf: 22 Features'],
				['merged', 'Merged: 0 Features']
			] as const) {
				page.click(`#name-${key}`, detail);
				page.event();
				expect(page.element('list-name').textContent).toBe(name);
				expect([page.screen(), page.address()]).toEqual(['list', `?group=${key}`]);
				expect(page.focused()).toBe('list');
			}
			await page.close();
		});

		it('opens a Feature of a quiet group from its list, and finds it by the search', async () => {
			const page = open(await everyGroup(), '', undefined, 390);
			page.press('name-shelf');
			page.press('row-5');
			expect([page.screen(), page.opened()]).toEqual(['open', '5']);
			page.window.history.back();
			expect([page.screen(), page.focused()]).toEqual(['list', 'row-5']);
			page.type('saved');
			await vi.waitFor(() => {
				expect(page.address()).toBe('?group=shelf&find=saved');
			});
			page.event();
			expect(listOf(page.doc)).toEqual([
				{ name: 'Queue', rows: ['Saved filters #4 Queue, number 1'] }
			]);
			page.press('row-4');
			expect([page.screen(), page.opened()]).toEqual(['open', '4']);
			await page.close();
		});

		it('leaves focus on the group’s name where a window goes that a phone does not show', async () => {
			building('4', 'Saved filters', ['built', 'waiting']);
			const page = await onPhone();
			page.element('win-4').focus();
			page.event();
			expect(page.focused()).toBe('win-4');
			// its build ends, and it is in the Queue again
			rmSync(join(root, '.factory'), { recursive: true, force: true });
			page.event();
			expect(page.focused()).toBe('name-queue');
			// a window made narrow around one that has the focus
			page.resize(1024);
			page.element('win-5').focus();
			page.resize(390);
			expect(page.focused()).toBe('name-shelf');
			await page.close();
		});

		it('goes back to the group’s name where the pressed window went to a quiet group meanwhile', async () => {
			building('4', 'Saved filters', ['built', 'waiting']);
			const page = await onPhone();
			page.press('win-4');
			expect([page.screen(), page.opened()]).toEqual(['open', '4']);
			rmSync(join(root, '.factory'), { recursive: true, force: true });
			page.event();
			page.window.history.back();
			page.event();
			expect([page.screen(), page.focused()]).toEqual(['list', 'name-queue']);
			await page.close();
		});

		it('opens the Feature an address names, with the list one Back away', async () => {
			const page = await onPhone('?feature=4');
			expect([page.screen(), page.opened()]).toEqual(['open', '4']);
			expect(page.address()).toBe('?group=queue&feature=4&tab=summary');
			page.click('.fy-tolist');
			expect([page.screen(), page.address()]).toEqual(['list', '?group=queue']);
			expect(page.focused()).toBe('row-4');
			await page.close();
		});

		it('comes back to its list when it was turned there and back, and shows a Feature the person worked in', async () => {
			const page = await onPhone();
			page.resize(844);
			// a wide window shows both, and names the Feature that is open in it
			expect(page.address()).toBe('?group=yours&feature=1');
			page.resize(390);
			expect([page.screen(), page.address()]).toEqual(['list', '?group=yours']);
			page.resize(844);
			page.element('open-name').focus();
			page.resize(390);
			expect([page.screen(), page.address()]).toEqual(['open', '?group=yours&feature=1']);
			page.window.history.back();
			expect(page.screen()).toBe('list');
			await page.close();
		});

		it('leaves the arrows to the scroll on a Feature’s screen, and the list’s keys alone in the Menu', async () => {
			const page = await onPhone();
			const menu = page.doc.querySelector('.fy-menu');
			if (!(menu instanceof page.window.HTMLElement)) throw new Error('no Menu');
			menu.focus();
			for (const key of ['j', 'ArrowDown']) expect(page.key(key), key).toBe(true);
			expect(page.doc.activeElement).toBe(menu);
			page.press('row-1');
			expect(page.key('ArrowDown')).toBe(true);
			// j steps to the next Feature on the same screen
			page.key('j');
			await vi.waitFor(() => {
				expect(page.address()).toBe('?group=yours&feature=2');
			});
			page.event();
			expect([page.screen(), page.opened(), page.focused()]).toEqual(['open', '2', 'open']);
			page.window.history.back();
			expect([page.screen(), page.focused()]).toEqual(['list', 'row-2']);
			await page.close();
		});
	});

	describe('on a press', () => {
		const GO = '#open [data-cgo]';
		const LATE = 'it is not in the Queue any more';
		// The page over a Tracker that a press changes, as the server's does: `land` is the read of the Tracker that comes after the press, until which each drawing is from before it. `ids` are the Features that wait on the person.
		async function pressing(
			ids: readonly string[],
			query = '',
			answer: (path: string) => { status: number; why?: string; said?: string } = () => ({
				status: 200
			}),
			width?: number
		) {
			const t = new FakeTracker('ann', () => at);
			for (const id of ids)
				t.add({ id, title: `Ask ${id}`, assignees: ['ann'], signals: ['needsInfo'] });
			t.add({ id: '50', title: 'Exports', assignees: ['ann'] });
			const given = new Set<string>();
			let lists = await read(t);
			const page = open(
				(asked) => factory(lists, undefined, asked, true, given),
				query,
				(path) => {
					const said = answer(path);
					const id = new URL(path, 'http://x').searchParams.get('feature') ?? '';
					if (said.status === 200 && path.includes('giveGo')) given.add(id);
					if (said.status === 200 && path.includes('takeBack')) given.delete(id);
					return said;
				},
				width
			);
			const settled = () =>
				vi.waitFor(() => {
					expect(page.doc.querySelector('[data-cgo][aria-disabled]')?.textContent).not.toBe(
						'Giving the Go'
					);
				});
			return {
				...page,
				tracker: t,
				land: async () => {
					lists = await read(t);
					page.event();
				},
				// both presses of Give the Go, its answer, and the drawing it leads to
				go: async (id: string) => {
					page.click(GO);
					page.click(GO);
					await t.addSignal(id, 'go');
					await t.removeSignal(id, 'needsInfo');
					await settled();
					page.event();
				}
			};
		}

		it('opens the first Feature found on Enter in the search, and says the count in the tab', async () => {
			const page = await pressing(['1', '2']);
			expect(page.doc.title).toMatch(/^\(2\) Ask 1 #1, Your move · nightjar · /);
			const field = page.doc.getElementById('find');
			if (!(field instanceof page.window.HTMLInputElement)) throw new Error('no search');
			field.value = 'Ask 2';
			field.dispatchEvent(new page.window.Event('input', { bubbles: true }));
			field.form?.dispatchEvent(
				new page.window.Event('submit', { bubbles: true, cancelable: true })
			);
			page.event();
			page.event();
			expect(page.address()).toContain('feature=2');
			expect(wordsOf(page.doc.querySelector('.fy-at'))).toContain('#2');
			expect(page.focused()).toBe('open-name');
		});

		it('gives the Go on two presses, and asks in between', async () => {
			const page = await pressing(['1', '2']);
			page.click(GO, 1);
			const button = page.doc.querySelector(GO);
			expect(button?.textContent).toBe('Give the Go?');
			expect(button?.getAttribute('aria-label')).toBe(
				'Give the Go to #1, Ask 1? Press again to give the Go, Escape to leave it'
			);
			expect(page.posts).toEqual([]);
			// the ask stays through an event
			page.event();
			expect(page.doc.querySelector(GO)?.textContent).toBe('Give the Go?');
			page.click(GO);
			expect(page.posts).toEqual(['/fleet/giveGo?feature=1']);
			// a third press while it is on its way gives nothing more
			page.click(GO);
			expect(page.posts).toHaveLength(1);
			await page.close();
		});

		it('never gives the Go on a double-click', async () => {
			const page = await pressing(['1']);
			page.click(GO, 1);
			page.click(GO, 2);
			// a second click so soon is the same double-click, whatever its count says
			page.click(GO, 1);
			expect(page.posts).toEqual([]);
			expect(page.doc.querySelector(GO)?.textContent).toBe('Give the Go?');
			await page.close();
		});

		it('calls the ask off on Escape, on a click elsewhere, and when focus leaves', async () => {
			const page = await pressing(['1', '2']);
			const rests = () => {
				expect(page.doc.querySelector(GO)?.textContent).toBe('Give the Go');
				expect(page.doc.querySelector(GO)?.getAttribute('aria-label')).toBe(
					'Give the Go to #1, Ask 1'
				);
			};
			page.click(GO);
			page.key('Escape');
			rests();
			page.click(GO);
			page.element('list-name').click();
			rests();
			page.click(GO);
			page.element('find').focus();
			rests();
			expect(page.posts).toEqual([]);
			await page.close();
		});

		it('opens the next Feature in Your move after a Go, with focus on its heading and a line that says what was done', async () => {
			const page = await pressing(['1', '2', '3'], '?feature=2');
			await page.go('2');
			expect(page.opened()).toBe('3');
			expect(page.address()).toBe('?group=yours&feature=3');
			expect(page.focused()).toBe('open-name');
			expect(page.line()).toBe('Go given to #2, Ask 2.');
			expect(page.said()).toBe('Go given to #2, Ask 2. Ask 3 #3 is open.');
			// the line is there once more after the Tracker is read, now with the way back
			expect(page.doc.querySelector('#fy-did [data-ctake]')).toBeNull();
			await page.land();
			expect(page.line()).toBe('Go given to #2, Ask 2.');
			expect(page.doc.querySelector('#fy-did [data-ctake="2"]')?.textContent).toBe('Take it back');
			expect(page.focused()).toBe('open-name');
			// it goes when the person opens another Feature themselves
			page.press('win-1');
			expect(page.line()).toBeNull();
			await page.close();
		});

		it('opens the first one left after the last in the list, and says it is done after the only one', async () => {
			const page = await pressing(['1', '2', '3'], '?feature=3');
			await page.go('3');
			expect(page.opened()).toBe('1');
			// the Tracker is not read again yet, so #3 is still in Your move: it does not open again
			await page.go('1');
			expect(page.opened()).toBe('2');
			await page.go('2');
			expect(page.opened()).toBe('');
			expect(page.doc.getElementById('open-name')?.textContent).toBe('Nothing else waits on you');
			expect(page.focused()).toBe('open-name');
			expect(page.said()).toBe('Go given to #2, Ask 2. Nothing else waits on you.');
			await page.land();
			expect(page.doc.getElementById('open-name')?.textContent).toBe('Nothing waits on you');
			expect(wordsOf(page.doc.querySelector('h1'))).toBe('Nothing needs you');
			expect(page.line()).toBe('Go given to #2, Ask 2.');
			await page.close();
		});

		it('goes on to the next Feature on the same screen of a phone, takes the Go back there, and Back leads to the list', async () => {
			const page = await pressing(['1', '2', '3'], '', undefined, 390);
			page.press('row-1');
			await page.go('1');
			expect([page.screen(), page.opened(), page.focused()]).toEqual(['open', '2', 'open-name']);
			expect(page.line()).toBe('Go given to #1, Ask 1.');
			await page.land();
			page.click('#fy-did [data-ctake]');
			await vi.waitFor(() => {
				expect(page.line()).toBe('Go taken back from #1, Ask 1.');
			});
			expect(page.posts.at(-1)).toBe('/fleet/takeBack?feature=1');
			expect(page.screen()).toBe('open');
			// one Back, not one for every Feature on the way
			page.window.history.back();
			expect([page.screen(), page.address()]).toEqual(['list', '?group=yours']);
			expect(page.focused()).toBe('row-2');
			await page.close();
		});

		it('says on a phone that nothing else waits, after the last Go', async () => {
			const page = await pressing(['1'], '?feature=1', undefined, 390);
			await page.go('1');
			expect(page.screen()).toBe('open');
			expect(page.element('open-name').textContent).toBe('Nothing else waits on you');
			await page.close();
		});

		it('leaves a person who went back to the list there when their Go lands', async () => {
			const page = await pressing(['1', '2'], '', undefined, 390);
			page.press('row-1');
			page.click(GO);
			page.click(GO);
			page.window.history.back();
			await vi.waitFor(() => {
				expect(page.said()).toBe('Go given to #1, Ask 1.');
			});
			page.event();
			expect([page.screen(), page.address()]).toEqual(['list', '?group=yours']);
			await page.close();
		});

		it('takes the Go back in one press from the line, and the Feature is in Your move again', async () => {
			const page = await pressing(['1', '2']);
			await page.go('1');
			await page.land();
			expect(groupsOf(page.doc)[0]?.name).toBe('Your move 1');
			page.click('#fy-did [data-ctake]');
			expect(page.posts.at(-1)).toBe('/fleet/takeBack?feature=1');
			await vi.waitFor(() => {
				expect(page.line()).toBe('Go taken back from #1, Ask 1.');
			});
			expect(page.said()).toBe('Go taken back from #1, Ask 1.');
			// its button is gone, so focus is on the Feature it was for
			expect(page.doc.activeElement.textContent).toBe('#1, Ask 1');
			await page.tracker.addSignal('1', 'needsInfo');
			await page.tracker.removeSignal('1', 'go');
			await page.land();
			expect(groupsOf(page.doc)[0]?.name).toBe('Your move 2');
			expect(page.opened()).toBe('2');
			// and it takes the Go again
			page.press('win-1');
			expect(page.doc.querySelector(GO)?.textContent).toBe('Give the Go');
			await page.close();
		});

		it.each([
			['a wide window', undefined],
			['a phone', 390]
		])(
			'opens the only Feature again once its Go is taken back, on %s and on a reload',
			async (_what, width) => {
				const page = await pressing(['1'], '?feature=1', undefined, width);
				await page.go('1');
				const settledAt = page.address();
				expect(settledAt).toBe('?group=yours&after=1');
				await page.land();
				expect(page.element('open-name').textContent).toBe('Nothing waits on you');
				page.click('#fy-did [data-ctake]');
				await vi.waitFor(() => {
					expect(page.line()).toBe('Go taken back from #1, Ask 1.');
				});
				await page.tracker.addSignal('1', 'needsInfo');
				await page.tracker.removeSignal('1', 'go');
				await page.land();
				expect(wordsOf(page.doc.querySelector('h1'))).toBe('1 Feature needs you');
				expect([page.screen(), page.opened()]).toEqual(['open', '1']);
				expect(page.address()).toBe('?group=yours&feature=1');
				// an address kept from right after the Go passes over it no more either
				const again = documentOf(factory(await read(page.tracker), undefined, settledAt).page());
				expect(openOf(again).at).toContain('Ask 1');
				await page.close();
			}
		);

		it('opens a Feature that a build hands back again after the last Go', async () => {
			const page = await pressing(['1']);
			await page.go('1');
			await page.land();
			await page.tracker.addSignal('1', 'needsInfo');
			await page.tracker.removeSignal('1', 'go');
			await page.land();
			expect(page.opened()).toBe('1');
			await page.close();
		});

		it('says why a Go could not be taken back, and goes on saying it once a run has the Feature', async () => {
			const page = await pressing(['1', '2'], '', (path) =>
				path.includes('takeBack') ? { status: 409, why: LATE } : { status: 200 }
			);
			await page.go('1');
			await page.land();
			page.click('#fy-did [data-ctake]');
			const why = `Could not take the Go back: ${LATE}`;
			const fault = () => page.doc.querySelector('#fy-did .fresult:not([hidden])')?.textContent;
			await vi.waitFor(() => {
				expect(fault()).toBe(why);
			});
			expect(page.said()).toBe(why);
			building('1', 'Ask 1', ['waiting']);
			await page.land();
			expect(page.doc.querySelector('#fy-did [data-ctake]')).toBeNull();
			expect(fault()).toBe(why);
			await page.close();
		});

		it.each([
			[{ status: 502, why: 'the Tracker said no' }, 'Could not give the Go: the Tracker said no'],
			[
				{ status: 500 },
				'Could not give the Go: the page hit a fault. Its terminal says what; reload the page and press again.'
			]
		])(
			'keeps the Feature open on a write that failed, %j, and says why beside the button',
			async (answer, why) => {
				const page = await pressing(['1', '2'], '', () => answer);
				page.click(GO);
				page.click(GO);
				const fault = () =>
					page.doc.querySelector('#open .goact .fresult:not([hidden])')?.textContent;
				await vi.waitFor(() => {
					expect(fault()).toBe(why);
				});
				expect(page.said()).toBe(why);
				page.event();
				expect(fault()).toBe(why);
				expect(page.opened()).toBe('1');
				expect(page.line()).toBeNull();
				// the button takes the press again
				page.click(GO);
				expect(page.doc.querySelector(GO)?.textContent).toBe('Give the Go?');
				expect(fault()).toBeUndefined();
				await page.close();
			}
		);

		it('keeps the open Feature open when it leaves Your move by itself, and says how it stands', async () => {
			const page = await pressing(['1', '2'], '?feature=2');
			page.element('row-2').focus();
			await page.tracker.addSignal('2', 'go');
			await page.tracker.removeSignal('2', 'needsInfo');
			await page.land();
			expect(page.opened()).toBe('2');
			// its Your move is gone, so its Summary is open
			expect(page.address()).toBe('?group=yours&feature=2&tab=summary');
			const words = 'Ask 2 #2 no longer waits on you. It is in the Queue, number 1.';
			expect(page.line()).toBe(words);
			expect(page.said()).toBe(words);
			expect(wordsOf(page.doc.querySelector('.fy-at'))).toBe('#2 Queue, number 1');
			await page.close();
		});

		it('leaves a Feature from the Shelf open after its Go, with Take it back in its own box', async () => {
			const page = await pressing(['1'], '?feature=50');
			page.click(GO);
			page.click(GO);
			await page.tracker.addSignal('50', 'go');
			await vi.waitFor(() => {
				expect(page.line()).toBe('Go given to #50, Exports.');
			});
			await page.land();
			expect(page.opened()).toBe('50');
			expect(page.doc.querySelectorAll('[data-ctake]')).toHaveLength(1);
			expect(page.doc.querySelector('#open .move [data-ctake="50"]')).not.toBeNull();
			await page.close();
		});

		it('goes where the person went while the Go was on its way, and tells them there', async () => {
			const page = await pressing(['1', '2', '3']);
			page.click(GO);
			page.click(GO);
			page.element('win-50').click();
			await new Promise((done) => setTimeout(done, 0));
			page.event();
			expect(page.opened()).toBe('50');
			expect(page.said()).toBe('Go given to #1, Ask 1. Exports #50 is open.');
			expect(page.line()).toBe('Go given to #1, Ask 1.');
			await page.close();
		});

		it('stops a build and takes a Feature over on two presses, and stays on it', async () => {
			building('7', 'Imports', ['built', 'waiting']);
			const page = await pressing(['1'], '?feature=7');
			for (const [action, ask, words] of [
				['takeOver', 'Take it over?', 'Taken over #7, Imports.'],
				['stop', 'Stop it?', 'Stopping #7, Imports.']
			] as const) {
				const button = `#open [data-faction="${action}"]`;
				page.click(button);
				expect(page.doc.querySelector(button)?.textContent).toBe(ask);
				page.click(button);
				expect(page.posts.at(-1)).toBe(`/fleet/${action}?feature=7`);
				await vi.waitFor(() => {
					expect(page.line()).toBe(words);
				});
				expect(page.said()).toBe(words);
				expect(page.opened()).toBe('7');
			}
			// the Stop is on its way until the build has ended, so it is not pressed again
			page.click('#open [data-faction="stop"]');
			expect(page.posts).toHaveLength(2);
			await page.close();
		});
	});
});

// a Feature whose build went through a red check and a Session, in the repo at `where`, which ended as `end` says
function logged(feature: string, end: readonly Decision[], where = root): void {
	const log = (minutes: number, decision: Decision, ticket?: string) =>
		fileLogbook(where).write({
			at: minutesAgo(minutes),
			feature,
			...(ticket === undefined ? {} : { ticket }),
			...decision
		});
	log(50, {
		kind: 'buildStarted',
		by: 'go',
		branch: `factory/${feature}-x`,
		base: 'main',
		workflow: null
	});
	log(49, { kind: 'ticketStarted' }, '71');
	log(45, { kind: 'checkRed', report: 'src/a.spec.ts is red', round: 1, rounds: 3 }, '71');
	for (const [i, decision] of end.entries()) log(40 - i, decision);
}
const HANDED_CHECK: Decision = {
	kind: 'handed',
	to: 'human',
	why: 'the check is red',
	cause: 'check',
	steps: [{ cause: 'check' }]
};
const redCheck = () => {
	logged('1', [HANDED_CHECK]);
	status().happened({
		kind: 'needs-info',
		feature: '1',
		ticket: null,
		why: 'the check is red',
		cause: 'check'
	});
};
// each tab of the open Feature by its name, the open one marked
const tabsOf = (doc: Doc) =>
	[...doc.querySelectorAll('#open [role="tab"]')].map(
		(t) =>
			`${t.getAttribute('aria-selected') === 'true' ? '> ' : ''}${wordsOf(t.querySelector('[data-text]'))}`
	);
const panelOf = (doc: Doc) => doc.querySelector('#open [role="tabpanel"]');

describe('the tabs of the open Feature', () => {
	it('opens a Feature in Your move on what it asks, and any other on its Summary, its box over the figures', async () => {
		redCheck();
		for (const id of ['3', '7', '9']) logged(id, []);
		building('7', 'Imports', ['built', 'waiting']);
		const lists = await read(tracker());
		const code = await drafts('3');
		const at1 = documentOf(factory(lists, code, 'feature=1').page());
		expect(tabsOf(at1)).toEqual(['> Your move', 'Summary', 'Map', 'Entries', 'Details']);
		expect(panelOf(at1)?.querySelector('.move.asks')).not.toBeNull();
		expect(panelOf(at1)?.querySelector('.lb-figures, .track')).toBeNull();
		for (const [id, book, view] of [
			['7', true, code],
			['3', true, code],
			['4', false, code],
			['5', false, code],
			['9', true, await mergedPull('9')]
		] as const) {
			const doc = documentOf(factory(lists, view, `feature=${id}`).page());
			const record = book ? ['Map', 'Entries'] : [];
			expect(tabsOf(doc), id).toEqual(['> Summary', ...record, 'Details']);
			const parts = [...(panelOf(doc)?.children ?? [])];
			const place = (selector: string) => parts.findIndex((el) => el.matches(selector));
			expect(place('.move'), id).toBe(0);
			expect(place('.where'), id).toBeGreaterThan(0);
			if (book) expect(place('.lb-figures'), id).toBeGreaterThan(place('.where'));
		}
	});

	it.each(['1', '3'])(
		'says in the Summary, the Entries and the Details of #%s what its Logbook page does',
		async (id) => {
			redCheck();
			logged('3', []);
			const lists = await read(tracker());
			const code = await drafts('3');
			const book = documentOf(
				logbookMain(readLogbook(root, id), seen(), links, undefined, lists, ['giveGo'], code)
			);
			const page = (tab: string) =>
				panelOf(documentOf(factory(lists, code, `feature=${id}&tab=${tab}`).page()));
			for (const tab of ['summary', 'entries', 'details']) {
				const there = [...(book.getElementById(`lb-${tab}`)?.children ?? [])].map(wordsOf);
				expect(there.length, tab).toBeGreaterThan(0);
				const here = [...(page(tab)?.children ?? [])].map(wordsOf);
				expect(
					here.filter((words) => there.includes(words)),
					tab
				).toEqual(there);
			}
			expect(wordsOf(page('entries'))).toBe(wordsOf(book.getElementById('lb-entries')));
			const count = documentOf(factory(lists, code, `feature=${id}`).page()).querySelector(
				'#tab-entries small'
			);
			expect(wordsOf(count)).toBe(wordsOf(book.querySelector('#lb-entries-tab small')));
		}
	);

	it('holds in its Details the facts of the build, and room for the spec and the Tickets', async () => {
		logged('3', []);
		const lists = await read(tracker());
		const doc = documentOf(factory(lists, await drafts('3'), 'feature=3&tab=details').page());
		expect(wordsOf(panelOf(doc)?.querySelector('.dbuild'))).toMatch(/Opened.*Tickets/);
		expect(panelOf(doc)?.querySelector('[data-read="3"]')).not.toBeNull();
		// one that builds has its Tickets and its cost there too, and no link to its Logbook
		building('7', 'Imports', ['built', 'waiting']);
		const builds = panelOf(documentOf(factory(lists, undefined, 'feature=7&tab=details').page()));
		expect(wordsOf(builds?.querySelector('.detail'))).toMatch(/Ticket 0.*Elapsed.*Cost/);
		expect(wordsOf(builds)).not.toContain('Open its Logbook');
	});

	it('gives each tab an address, and starts another Feature at its first tab', async () => {
		redCheck();
		const lists = await read(tracker());
		const doc = documentOf(factory(lists, undefined, 'feature=1&tab=entries&find=a').page());
		expect(
			[...doc.querySelectorAll('#open [role="tab"]')].map((t) => t.getAttribute('href'))
		).toEqual([
			'/factory?group=yours&feature=1&find=a',
			'/factory?group=yours&feature=1&tab=summary&find=a',
			'/factory?group=yours&feature=1&tab=map&find=a',
			'/factory?group=yours&feature=1&tab=entries&find=a',
			'/factory?group=yours&feature=1&tab=details&find=a'
		]);
		expect(doc.getElementById('work')?.getAttribute('data-at')).toBe(
			'?group=yours&feature=1&tab=entries&find=a'
		);
		expect(doc.getElementById('win-2')?.getAttribute('href')).toBe(
			'/factory?group=yours&feature=2'
		);
		expect(doc.getElementById('win-5')?.getAttribute('href')).toBe(
			'/factory?group=shelf&feature=5&tab=summary'
		);
	});

	it('says by a shape and in words that Your move asks, whichever tab is open', async () => {
		redCheck();
		const lists = await read(tracker());
		for (const query of ['feature=1', 'feature=1&tab=summary', 'feature=1&tab=details']) {
			const tab = documentOf(factory(lists, undefined, query).page()).getElementById('tab-yours');
			expect(wordsOf(tab), query).toBe('Your move : asks you');
			expect(tab?.querySelector('i.fy-asks[aria-hidden="true"]'), query).not.toBeNull();
		}
	});

	it('leads from a failed check to its output in Entries, and names the branch with the work', async () => {
		redCheck();
		const lists = await read(tracker());
		const doc = documentOf(factory(lists, undefined, 'feature=1').page());
		const see = [...doc.querySelectorAll('#open .move a')].find(
			(a) => a.textContent === 'See what failed'
		);
		expect(see?.getAttribute('href')).toBe('/factory?feature=1&tab=entries&part=red-check');
		expect(wordsOf(doc.querySelector('#open .move'))).toContain(
			'The work it stopped is on factory/1-x copy'
		);
		expect(doc.querySelector('#open .move [data-copy="factory/1-x"]')).not.toBeNull();
		const entries = documentOf(factory(lists, undefined, 'feature=1&tab=entries').page());
		expect(wordsOf(entries.getElementById('red-check'))).toContain('src/a.spec.ts is red');
	});

	it('leads from every link to a place of the Logbook to the tab here that holds it, and never to To settle', async () => {
		handedBack([{ cause: 'review', issues: [0, 1, 2] }]);
		ran('3', TWICE('no test'));
		const lists = await read(tracker());
		const code = await drafts('3');
		const page = (query: string) => documentOf(factory(lists, code, query).page());
		const places = new Set<string>();
		for (const id of ['1', '3'])
			for (const tab of ['yours', 'summary', 'map', 'entries', 'details']) {
				const doc = page(`feature=${id}&tab=${tab}`);
				const hrefs = [...doc.querySelectorAll('#open a')].map((a) => a.getAttribute('href') ?? '');
				expect(
					hrefs.filter((h) => /settle|^\/features\/[^/]+#/.test(h) || /^#(?!list$)/.test(h)),
					`${id} ${tab}`
				).toEqual([]);
				for (const href of hrefs.filter((h) => h.includes('part='))) places.add(href);
			}
		// the Summary's rows, the Details' Builds, and the Map's own parts
		expect([...places]).toEqual(
			expect.arrayContaining([
				'/factory?feature=1&tab=map&part=part-1',
				'/factory?feature=3&tab=entries&part=build-2',
				'/factory?feature=3&tab=map&part=part-2'
			])
		);
		for (const href of places) {
			const query = new URL(href, 'http://127.0.0.1').searchParams;
			const doc = page(query.toString());
			expect(tabsOf(doc), href).toContain(query.get('tab') === 'map' ? '> Map' : '> Entries');
			const place = doc.getElementById(query.get('part') ?? '');
			expect(place?.closest('[role="tabpanel"]'), href).toBe(panelOf(doc));
		}
	});

	it.each([
		['built over several Builds', '3', () => ran('3', TWICE('no test'))],
		['handed back for its Review', '1', () => ran('1', FOR_REVIEW)],
		[
			'building',
			'7',
			() => {
				ran('7', FOR_REVIEW.slice(0, 5));
				building('7', 'Imports', ['built', 'waiting']);
			}
		]
	] as const)('draws the Map of a Feature %s as its Logbook page does', async (_, id, log) => {
		log();
		const lists = await read(tracker());
		const code = await drafts('5');
		const book = documentOf(
			logbookMain(readLogbook(root, id), seen(), links, undefined, lists, ['giveGo'], code)
		);
		const page = documentOf(factory(lists, code, `feature=${id}&tab=map&find=a`).page());
		// the same markup, each link leading to its place here
		const there = book.getElementById('lb-map')?.innerHTML ?? '';
		expect(there).toContain('data-box="part-2"');
		expect(there.includes('wm-run')).toBe(id === '7');
		expect(
			panelOf(page)?.innerHTML.replace(
				/data-go="" href="[^"]*[?;]part=([^"&]+)[^"]*"/g,
				'href="#$1"'
			)
		).toBe(there);
	});

	it('counts a question whose pick was sent as answered in the Summary and on the Map, as the Logbook page does', async () => {
		ran('1', [
			...FOR_REVIEW.slice(0, -1),
			{ kind: 'pullOpened', url: 'https://github.com/o/app/pull/1', created: true },
			{
				kind: 'handed',
				to: 'human',
				why: 'its Review still asks for changes',
				cause: 'review',
				open: [SIZE, NAME, LEAK]
			}
		]);
		const lists = await read(tracker());
		const said = () => {
			const book = documentOf(
				logbookMain(
					readLogbook(root, '1'),
					seen(),
					links,
					undefined,
					lists,
					['giveGo'],
					undefined,
					false,
					true,
					sentReplies(root, '1'),
					true
				)
			);
			return [
				['summary', '.lb-story'],
				['map', '.wf-loop']
			].map(([tab = '', part = '']) => {
				const page = factory(lists, undefined, `feature=1&tab=${tab}`, true, undefined, TAKES);
				const here = wordsOf(panelOf(documentOf(page.page()))?.querySelector(part));
				expect(here, tab).toBe(wordsOf(book.querySelector(`#lb-${tab} ${part}`)));
				return here;
			});
		};
		const [summary, map] = said();
		expect(summary).toContain('Asked you 2 questions and left 1 Open issue.');
		expect(map).toContain('2 questions');
		picked('comment:1', 'B');
		const [summaryAfter, mapAfter] = said();
		expect(summaryAfter).toContain('Asked you 2 questions and left 1 Open issue, 1 answered.');
		expect(mapAfter).toContain('1 question');
		expect(mapAfter).not.toContain('2 questions');
	});

	it.each([1440, 960, 390])(
		'scrolls the Map inside its own box at %i px, or lists its parts on a phone',
		async (width) => {
			ran('3', TWICE('no test'));
			const window = new Window({ width, url: 'http://127.0.0.1/factory' });
			const page = factory(await read(tracker()), undefined, 'feature=3&tab=map').page();
			window.document.write(withStyles(page));
			const styleOf = (selector: string) => {
				const el = window.document.querySelector(`#panel-map ${selector}`);
				if (el === null) throw new Error(`no ${selector}`);
				return window.getComputedStyle(el);
			};
			expect(styleOf('.wf-map').overflowX).toBe('auto');
			if (width !== 390) expect(styleOf('.lb-table').overflowX).toBe('auto');
			expect(styleOf('.wf-map').display === 'none').toBe(width === 390);
			expect(styleOf('.lb-stack').display).toBe(width === 390 ? 'block' : 'none');
			await window.happyDOM.close();
		}
	);

	// what the Logbook page's status box asks, beside the box of the factory's Your move
	const asksOf = async (code?: PullsView, watching = false, query = 'feature=1') => {
		const lists = await read(tracker());
		if (watching)
			status().doing({ kind: 'idle', nextPollAt: new Date(at.getTime() + 60_000).toISOString() });
		const more = { ...TAKES };
		const doc = documentOf(
			factory(lists, code, query, true, undefined, more).page()
		).getElementById('open');
		const id = /feature=(\d+)/.exec(query)?.[1] ?? '';
		const fixes = (code?.cache?.open ?? []).filter((p) => p.fixable === true).map((p) => p.url);
		const book = documentOf(
			logbookMain(
				readLogbook(root, id),
				seen(),
				{ ...links, fixesConflict: (url) => fixes.includes(url) },
				undefined,
				lists,
				['giveGo'],
				code,
				lists.last?.queue.some((q) => q.id === id) === true,
				true,
				sentReplies(root, id),
				true
			)
		);
		return {
			factory: wordsOf(doc?.querySelector('.move')),
			head: wordsOf(doc?.querySelector('.mover')),
			steps: [...(doc?.querySelectorAll('.dsteps > li[data-step="todo"] .dname') ?? [])].map(
				wordsOf
			),
			book: wordsOf(book.querySelector('.lb-standing'))
		};
	};
	const clashing = async (fixable: boolean): Promise<PullsView> => {
		const code = await drafts('1');
		const { cache } = code;
		if (cache == null) throw new Error('the Code host gave no answer');
		return {
			...code,
			cache: {
				...cache,
				open: cache.open.map(({ fixable: _own, ...p }) => ({
					...p,
					conflict: true as const,
					...(fixable ? { fixable: true as const } : {})
				}))
			}
		};
	};

	describe('asks for the same things as the status box', () => {
		it('a Review with questions, which a running --watch goes on from by itself', async () => {
			handedBack([{ cause: 'review', issues: [0, 1, 2] }]);
			const off = await asksOf();
			expect(off.steps).toEqual(['Pick a Choice', 'Give the Go']);
			expect(off.book).toContain('Then give the Go');
			const on = await asksOf(undefined, true);
			expect(on.steps).toEqual(['Pick a Choice']);
			expect(on.factory).toContain(
				'Nightjar goes on by itself once your picks are sent, with no Go.'
			);
			expect(on.book).toContain('Nightjar goes on by itself, with no Go');
			for (const n of ['1', '2']) picked(`comment:${n}`, 'A');
			const sent = await asksOf(undefined, true);
			expect([sent.head, sent.book.includes('Your picks are in')]).toEqual([
				'Your picks are in',
				true
			]);
		});

		it('a Review with none', async () => {
			handedBack([{ cause: 'review', issues: [0] }], [LEAK]);
			const { head, steps, book } = await asksOf();
			expect([head, ...steps]).toEqual(['Ready for the Go', 'Give the Go']);
			expect(book).toContain('Ready for the Go');
		});

		it.each([true, false])('a conflict (a Conflict fix takes it: %s)', async (fixable) => {
			const code = await clashing(fixable);
			handedBack([{ cause: 'review', issues: [0] }], [LEAK], code.cache?.open[0]?.url);
			const github = { type: 'github', repo: 'o/app' };
			writeFileSync(
				join(root, 'factory.json'),
				JSON.stringify({
					tracker: github,
					codeHost: github,
					check: 'npm test',
					allowedCommands: ['npm test'],
					conflicts: { enabled: true }
				})
			);
			const { steps, factory: box, book } = await asksOf(code);
			expect(steps).toHaveLength(fixable ? 1 : 2);
			expect(book).toContain(fixable ? 'Ready for the Go' : 'Nightjar leaves that to you');
			if (fixable) expect(box).toContain('nightjar --watch resolves that next');
		});

		it('a red check', async () => {
			redCheck();
			const { factory: box, book } = await asksOf();
			for (const words of ['See what failed', 'The work it stopped is on factory/1-x']) {
				expect(box).toContain(words);
				expect(book).toContain(words);
			}
		});

		it('a Go given while Nightjar is off', async () => {
			logged('4', [{ kind: 'stopped' }]);
			const { head, factory: box, book } = await asksOf(undefined, false, 'feature=4');
			expect(head).toBe('Start Nightjar');
			const words = 'Nightjar is off, so it builds this only once you start it.';
			expect(box).toContain(words);
			expect(book).toContain(words);
		});
	});

	it('does not carry a Logbook of 2,000 entries in an event for Your move', async () => {
		handedBack([{ cause: 'review', issues: [0, 1, 2] }]);
		const log = fileLogbook(root);
		for (let i = 0; i < 2000; i++)
			log.write({
				at: minutesAgo(29),
				feature: '1',
				kind: 'checkRed',
				report: `report ${String(i)} of many`,
				round: 1,
				rounds: 3,
				ticket: '71'
			});
		const lists = await read(tracker());
		const yours = factory(lists, undefined, 'feature=1').main();
		expect(yours).not.toContain('of many');
		expect(yours).toContain('2002<span class="sr"> entries');
		expect(factory(lists, undefined, 'feature=1&tab=entries').main()).toContain('report 1999');
		expect(yours.length).toBeLessThan(40_000);
	});

	it('opens a merged Feature with no window on the wall by its address, and marks nothing', async () => {
		logged('9', []);
		const code = await mergedPull('9');
		const lists = await read(tracker());
		const { last } = lists;
		if (last === null) throw new Error('the Tracker gave no answer');
		// so long ago that the wall has no window of it
		const wall = documentOf(factory(lists, code, 'feature=9').page());
		expect(wall.getElementById('win-9')).not.toBeNull();
		const later = new Date(at.getTime() + 60 * 24 * 3_600_000);
		const old = { ...code, now: later };
		const doc = documentOf(
			drawFactory(
				root,
				readFactory(root, { now: () => later, alive: () => true }),
				links,
				lists,
				true,
				old,
				{ repos: [], now: later, actions: true },
				factoryAsk(new URLSearchParams('feature=9'))
			).page()
		);
		expect(doc.getElementById('win-9')).toBeNull();
		expect(marksOf(doc)).toEqual(['name-yours']);
		expect(wordsOf(doc.querySelector('#open .mover'))).toBe('Nothing left to do');
		expect(tabsOf(doc)).toEqual(['> Summary', 'Map', 'Entries', 'Details']);
	});

	it('opens a Feature on no list from its Logbook, and says that no list names it', async () => {
		logged('88', [{ kind: 'fault', place: 'while building', why: 'no', passing: false }]);
		const code = await drafts();
		const { last } = await read(tracker());
		if (last === null) throw new Error('the Tracker gave no answer');
		const lists = { last: { ...last, closed: new Map([['88', true]]) }, fault: null };
		const doc = documentOf(factory(lists, code, 'feature=88').page());
		expect(marksOf(doc)).toEqual(['name-yours']);
		expect(wordsOf(panelOf(doc)?.querySelector('.move'))).toContain(
			'No list the page has read names this Feature: it may be closed, or not assigned to you. Its last Build: Failed.'
		);
		expect(tabsOf(doc)).toEqual(['> Summary', 'Map', 'Entries', 'Details']);
	});

	it('says what a Feature lacks: a record at all, lines of it, or the repo that has it', async () => {
		const lacks = (doc: Doc) =>
			[...doc.querySelectorAll('#open .lb-body > .note')].map((p) => wordsOf(p));
		const lists = await read(tracker());
		const none = documentOf(factory(lists, undefined, 'feature=5').page());
		expect(lacks(none)).toEqual([
			'Nightjar has recorded nothing for this Feature yet, so there is no record to read here.'
		]);
		expect(tabsOf(none)).toEqual(['> Summary', 'Details']);
		const asks = documentOf(factory(lists, undefined, 'feature=1').page());
		expect(tabsOf(asks)).toEqual(['> Your move', 'Details']);

		logged('5', []);
		appendFileSync(logbookPath(root, '5'), 'not a line\n');
		expect(lacks(documentOf(factory(lists, undefined, 'feature=5').page()))).toEqual([
			'1 Logbook line unreadable'
		]);

		const t = new FakeTracker('ann', () => at).add({
			id: '12',
			title: 'Billing',
			assignees: ['ann'],
			signals: ['human'],
			body: repoLine('o/other')
		});
		const theirs = await read(t);
		const away = documentOf(factory(theirs, undefined, 'feature=12').page());
		expect(lacks(away)).toEqual([
			'Its Logbook is in o/other, where no run on this machine has built, so there is no record to read here.'
		]);
		const other = mkdtempSync(join(tmpdir(), 'nightjar-factory-other-'));
		try {
			const url = 'https://github.com/o/other/pull/8';
			logged('12', [{ kind: 'pullOpened', url, created: true }], other);
			const repos = [{ name: 'o/other', root: other }];
			const built = factory(theirs, undefined, 'feature=12&tab=entries', true, undefined, {
				repos
			});
			const doc = documentOf(built.page());
			expect(lacks(doc)).toEqual([]);
			expect(wordsOf(panelOf(doc))).toContain('src/a.spec.ts is red');
			const summary = factory(theirs, undefined, 'feature=12&tab=summary', true, undefined, {
				repos
			});
			const hrefs = [...documentOf(summary.page()).querySelectorAll('.lb-story a')].map((a) =>
				a.getAttribute('href')
			);
			expect(hrefs).toContain('/factory?feature=12&repo=o%2Fother&tab=map&part=part-3');
			const map = factory(theirs, undefined, 'feature=12&tab=map', true, undefined, { repos });
			expect(wordsOf(documentOf(map.page()).getElementById('part-3'))).toContain(
				'Draft pull request'
			);
		} finally {
			rmSync(other, { recursive: true, force: true });
		}
	});

	it('keeps the repo a `**Repo:**` line names in the address, which opens the Feature from there once no list names it', async () => {
		const other = mkdtempSync(join(tmpdir(), 'nightjar-factory-other-'));
		try {
			logged('12', [], other);
			const repos = [{ name: 'o/other', root: other }];
			const t = new FakeTracker('ann', () => at).add({
				id: '12',
				title: 'Billing',
				assignees: ['ann'],
				body: repoLine('o/other')
			});
			const pageOf = (lists: TrackerLists, query: string) =>
				documentOf(factory(lists, undefined, query, true, undefined, { repos }).page());
			const wall = pageOf(await read(t), 'group=shelf');
			const window = wall.getElementById('win-12')?.getAttribute('href');
			expect(window).toBe('/factory?group=shelf&feature=12&repo=o%2Fother&tab=summary');

			// merged since, so the Tracker lists it no more
			const merged = await read(tracker());
			const doc = pageOf(merged, window?.split('?')[1] ?? '');
			expect(doc.getElementById('win-12')).toBeNull();
			expect(tabsOf(doc)).toEqual(['> Summary', 'Map', 'Entries', 'Details']);
			expect(wordsOf(doc.querySelector('#open .fy-in'))).toBe('o/other');
			// every way on from it keeps the repo
			const query = '?group=shelf&feature=12&repo=o%2Fother';
			expect(doc.getElementById('work')?.getAttribute('data-at')).toBe(`${query}&tab=summary`);
			expect(doc.getElementById('name-queue')?.getAttribute('href')).toBe(
				'/factory?group=queue&feature=12&repo=o%2Fother&tab=summary'
			);
			const entries = doc.getElementById('tab-entries')?.getAttribute('href');
			expect(entries).toBe(`/factory${query}&tab=entries`);
			expect(wordsOf(panelOf(pageOf(merged, `${query}&tab=entries`)))).toContain(
				'src/a.spec.ts is red'
			);
			// a repo no run recorded is read from nowhere
			const gone = pageOf(merged, 'feature=12&repo=o/gone');
			expect(openOf(gone).heading).toBe('The page does not know Feature #12');
		} finally {
			rmSync(other, { recursive: true, force: true });
		}
	});
});

describe('nightjar ui serving the factory', () => {
	it('takes a Go from the factory, and refuses one from another site', async () => {
		const mine = tracker();
		const ui = await startUi({
			root,
			port: 0,
			now: () => at,
			alive: () => true,
			env: {},
			every: () => () => {},
			tracker: () => readUpcoming({ tracker: mine, person: 'ann' }, () => at),
			signals: () => Promise.resolve(mine)
		});
		try {
			const from = `http://127.0.0.1:${String(ui.port)}`;
			await vi.waitFor(async () => {
				expect(await (await fetch(`${from}/factory?feature=1`)).text()).toContain('data-cgo="1"');
			});
			// as a browser sends it, which says what site the press was made on
			const press = (action: string, site: string) =>
				new Promise<number | undefined>((done, fail) => {
					const path = `/fleet/${action}?feature=1`;
					const headers = { 'sec-fetch-site': site };
					request({ host: '127.0.0.1', port: ui.port, path, method: 'POST', headers }, (res) => {
						res.resume();
						done(res.statusCode);
					})
						.on('error', fail)
						.end();
				});
			for (const action of ['giveGo', 'takeBack', 'stop', 'takeOver'])
				expect(await press(action, 'cross-site'), action).toBe(403);
			expect(mine.signalsOf('1')).toEqual(['needsInfo']);
			expect(await press('giveGo', 'same-origin')).toBe(200);
			expect(mine.signalsOf('1')).toEqual(['go']);
		} finally {
			await ui.close();
		}
	});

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
