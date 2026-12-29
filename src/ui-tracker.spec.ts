// The page's read of the Tracker, and what the page says for it, over a fake Tracker; no server, so it runs where no port may be bound.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ownLogin } from './fakes/login.js';
import { featureMarker } from './build.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { ConfigError } from './config.js';
import { appKey, FakeGitHubApp } from './github/fake-app.js';
import { FakeGitHub } from './github/fake-github.js';
import { GitHubTracker } from './github/tracker.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';
import { makeFeature } from './create.js';
import { readFeatureFile } from './feature-file.js';
import { FakeTracker } from './fakes/tracker.js';
import { oneRepo, repoLine } from './repo-line.js';
import { SHELF_MAX } from './tracker.js';
import { NO_LINKS, type Links } from './ui-links.js';
import { readFactory, unendedRuns } from './status-reader.js';
import { statusNoteText } from './status-note.js';
import { StatusFile } from './status.js';
import { fileSpend, ledgerPath, record } from './ledger.js';
import { fileLogbook, type Decision } from './logbook.js';
import { logbookMain, renderPanels } from './ui.js';
import { readLogbook } from './logbook-reader.js';
import type { PullsView } from './ui-pulls.js';
import {
	listsFrom,
	openOnce,
	openPageTracker,
	readFeature,
	readUpcoming,
	repoNamed,
	TRACKER_EVERY_MS,
	watchTracker,
	type PageTracker,
	type ReadingTracker,
	type TrackerLists,
	type Upcoming
} from './ui-tracker.js';
import { branchFor, ticketCommitMessage } from './worktree.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();
const at = new Date(Date.UTC(2026, 9, 30, 9, 0));

// #1 with the Go and two Tickets, one closed; #4 a lone issue that needs info; #5 a lone issue that needs a person
const fakeTracker = () =>
	new FakeTracker('ann', () => at)
		.add({
			id: '1',
			title: 'Saved filters',
			assignees: ['ann'],
			signals: ['go'],
			children: ['2', '3']
		})
		.add({ id: '2', title: 'Model', open: false })
		.add({ id: '3', title: 'View' })
		.add({ id: '4', title: 'Audit log', assignees: ['ann'], signals: ['needsInfo'] })
		.add({ id: '5', title: 'SSO', assignees: ['ann'], signals: ['human'] });

// the same, with two Features on the Shelf: #6 a lone issue, then #7 with a Ticket, updated later; #9 is Bob's and on no Shelf of Ann's
const shelfTracker = () =>
	fakeTracker()
		.add({ id: '6', title: 'Old idea', assignees: ['ann'] })
		.add({ id: '8', title: 'Export' })
		.add({ id: '7', title: 'Reports <b>', assignees: ['ann'], children: ['8'] })
		.add({ id: '9', title: 'Theirs', assignees: ['bob'] });

describe('repoNamed', () => {
	it.each([
		['its Repo line’s, over the one it lives in', 'o/other#8', '**Repo:** o/third', 'o/third'],
		['the one it lives in, with no Repo line', 'o/other#8', 'The body.', 'o/other'],
		['the one it lives in, with a Repo line that names none', 'o/other#8', '**Repo:**', 'o/other'],
		['none, with neither', '8', 'The body.', undefined]
	])('names the repo a Feature builds in: %s', (_what, id, body, repo) => {
		expect(repoNamed({ id, title: 'Reports', body }).repo).toBe(repo);
	});
});

describe('readUpcoming', () => {
	it('places a Feature that lives in another repo on that repo, unless its Repo line names one', async () => {
		const tracker = new FakeTracker('ann', () => at)
			.add({ id: 'o/other#7', title: 'Billing', assignees: ['ann'], signals: ['go'] })
			.add({
				id: 'o/other#8',
				title: 'Reports',
				body: '**Repo:** o/third',
				assignees: ['ann'],
				signals: ['go']
			})
			.add({ id: '9', title: 'Home', assignees: ['ann'], signals: ['go'] })
			// and those that wait on the person, whose cards hold the Go only in the Home repo
			.add({ id: 'o/other#10', title: 'Audit', assignees: ['ann'], signals: ['human'] })
			.add({
				id: '11',
				title: 'Imports',
				body: '**Repo:** o/third',
				assignees: ['ann'],
				signals: ['human']
			})
			.add({ id: '12', title: 'Exports', assignees: ['ann'], signals: ['human'] });
		const got = await readUpcoming({ tracker, person: 'ann' }, () => at);
		const repos = new Map(got.queue.map((q) => [q.id, q.repo]));
		expect(repos.get('o/other#7')).toBe('o/other');
		expect(repos.get('o/other#8')).toBe('o/third');
		expect(repos.get('9')).toBeUndefined();
		expect(repos.size).toBe(3);
		const waiting = new Map(got.waiting.map((w) => [w.id, w.repo]));
		expect(waiting.get('o/other#10')).toBe('o/other');
		expect(waiting.get('11')).toBe('o/third');
		expect(waiting.get('12')).toBeUndefined();
		expect(waiting.size).toBe(3);
	});

	it('reads the items that carry the Go and that a run will not build, as doctor lists them, and none when every one builds', async () => {
		const tracker = fakeTracker()
			.add({ id: '11', title: 'Nobody’s', signals: ['go'] })
			.add({ id: '12', title: 'Bob’s', assignees: ['bob'], signals: ['go'] });
		const got = await readUpcoming({ tracker, person: 'ann' }, () => at);
		expect(got.notBuilding).toEqual({
			cannotSee: false,
			items: [
				{
					id: '11',
					title: 'Nobody’s',
					why: 'carries the Go but is assigned to nobody; assign it to yourself'
				},
				{
					id: '12',
					title: 'Bob’s',
					why: 'carries the Go but is assigned to @bob; a run of theirs builds it'
				}
			]
		});
		const clean = await readUpcoming({ tracker: fakeTracker(), person: 'ann' }, () => at);
		expect('notBuilding' in clean).toBe(false);
	});

	it('names a Feature the run skips for its Repo line, and one it would hand back as it takes it, as doctor does', async () => {
		const tracker = new FakeTracker('ann', () => at)
			.add({
				id: '1',
				title: 'Elsewhere',
				body: '**Repo:** o/other',
				assignees: ['ann'],
				signals: ['go']
			})
			.add({ id: '2', title: 'Audit', assignees: ['ann'], signals: ['go'], children: ['3'] })
			.add({ id: '3', title: 'Not ready' })
			.add({ id: '4', title: 'Export', assignees: ['ann'], signals: ['go'], children: ['5'] })
			.add({ id: '5', title: 'Ready', signals: ['ready'] });
		const page = {
			tracker,
			person: 'ann',
			hosts: { tracker, codeHost: new FakeCodeHost() },
			workflows: [],
			reach: oneRepo('o/app')
		};
		const got = await readUpcoming(page, () => at);
		expect(got.notBuilding).toEqual({
			cannotSee: false,
			items: [
				{
					id: '1',
					title: 'Elsewhere',
					why: 'would be skipped: its `**Repo:**` line names `o/other`, and this run builds in `o/app`'
				},
				{
					id: '2',
					title: 'Audit',
					why: 'would be handed back: #3: It does not carry the ready Signal, so a build skips it; give it the Signal or close it.'
				}
			]
		});
	});

	it('leaves out a Feature of another repo on a Workflow that only that repo defines', async () => {
		const tracker = new FakeTracker('ann', () => at)
			.add({
				id: 'o/other#1',
				title: 'Elsewhere',
				body: '**Workflow:** theirs',
				assignees: ['ann'],
				signals: ['go'],
				children: ['2']
			})
			.add({ id: '2', title: 'Ready', signals: ['ready'] });
		const page = {
			tracker,
			person: 'ann',
			hosts: { tracker, codeHost: new FakeCodeHost() },
			workflows: [],
			reach: { own: 'o/app', others: true, owner: true }
		};
		const got = await readUpcoming(page, () => at);
		expect('notBuilding' in got).toBe(false);
	});

	it('leaves out a Go that a run moves to its Feature by itself', async () => {
		const tracker = fakeTracker().trust('cat');
		tracker.giveGo('3', 'cat');
		const got = await readUpcoming({ tracker, person: 'ann' }, () => at);
		expect('notBuilding' in got).toBe(false);
	});

	it('says so when the Tracker cannot list the items with the Go, though it names none', async () => {
		const { carryingGo: _gone, ...older } = fakeTracker();
		const fake = fakeTracker();
		const tracker: ReadingTracker = {
			...older,
			assignedFeatures: (person) => fake.assignedFeatures(person)
		};
		const got = await readUpcoming({ tracker, person: 'ann' }, () => at);
		expect(got.notBuilding).toEqual({ items: [], cannotSee: true });
	});

	it('says why the items with the Go could not be read, and keeps the lists whole, when that read fails', async () => {
		const tracker = fakeTracker();
		const refusing: ReadingTracker = {
			assignedFeatures: (person) => tracker.assignedFeatures(person),
			waitingOn: (person) => tracker.waitingOn(person),
			ticketCounts: (ids) => tracker.ticketCounts(ids),
			shelf: (person, max) => tracker.shelf(person, max),
			carryingGo: () => Promise.reject(new Error('the Tracker refused')),
			me: () => tracker.me()
		};
		const got = await readUpcoming({ tracker: refusing, person: 'ann' }, () => at);
		expect(got.notBuilding).toEqual({ unread: 'the Tracker refused' });
		expect(got.queue.map((q) => q.id)).toEqual(['1']);
	});

	it('reads the Queue and Waiting on you, with Ticket counts, and writes nothing', async () => {
		const tracker = fakeTracker();
		const before = structuredClone([...tracker.items.values()]);
		const got = await readUpcoming({ tracker, person: 'ann' }, () => at);
		expect(got).toEqual({
			queue: [{ id: '1', title: 'Saved filters', ticketCounts: { total: 2, closed: 1 } }],
			waiting: [
				{
					kind: 'feature',
					id: '4',
					title: 'Audit log',
					why: 'needs info',
					ticketCounts: { total: 1, closed: 0 }
				},
				{
					kind: 'feature',
					id: '5',
					title: 'SSO',
					why: 'needs a person',
					ticketCounts: { total: 1, closed: 0 }
				}
			],
			trackerCannotList: false,
			shelf: { features: [], total: 0 },
			person: 'ann',
			at: at.toISOString()
		});
		expect([...tracker.items.values()]).toEqual(before);
	});

	it("reads the person's Shelf, at most SHELF_MAX of it, with how many there are in all", async () => {
		const tracker = shelfTracker();
		for (let i = 0; i < SHELF_MAX; i += 1)
			tracker.add({ id: `1${String(i)}0`, title: `Idea ${String(i)}`, assignees: ['ann'] });
		const got = await readUpcoming({ tracker, person: 'ann' }, () => at);
		expect(got.shelf?.features).toHaveLength(SHELF_MAX);
		expect(got.shelf?.total).toBe(SHELF_MAX + 2);
		// the newest update first, and nothing of the Queue or of what waits
		expect(got.shelf?.features[0]?.title).toBe(`Idea ${String(SHELF_MAX - 1)}`);
		expect(got.shelf?.features.map((f) => f.id)).not.toContain('1');
		expect(got.shelf?.features.map((f) => f.id)).not.toContain('4');
	});

	it('says when the Tracker cannot list what waits, and leaves out counts it cannot read', async () => {
		const fake = fakeTracker();
		const tracker: ReadingTracker = { assignedFeatures: (p) => fake.assignedFeatures(p) };
		const got = await readUpcoming({ tracker, person: 'ann' }, () => at);
		expect(got.trackerCannotList).toBe(true);
		expect(got.shelf).toBeNull();
		expect(got.waiting).toEqual([]);
		expect(got.queue).toEqual([{ id: '1', title: 'Saved filters' }]);
	});

	it("reads a waiting Feature's Status note from the owner's login while a Nightjar App has written none of its own (docs/adr/0051)", async () => {
		const tracker = new FakeTracker('nightjar-ann[bot]', () => at)
			.actFor('ann')
			.add({ id: '4', title: 'Audit log', assignees: ['ann'], signals: ['needsInfo'] });
		const body = statusNoteText({
			state: 'waiting',
			sentence: 'It asked a question.',
			tickets: [],
			pull: null,
			next: ['Answer it.'],
			earlier: [],
			logbook: { feature: '4', session: null }
		});
		tracker.say('4', { author: 'ann', body, trusted: true });
		const got = await readUpcoming({ tracker, person: 'ann' }, () => at);
		expect(got.waiting[0]?.note).toMatchObject({
			why: 'It asked a question.',
			next: ['Answer it.']
		});
	});

	it('dates a waiting Feature’s hand-back by when its Status note was written, not by the comment, which is edited in place', async () => {
		const tracker = fakeTracker();
		const body = statusNoteText({
			state: 'waiting',
			sentence: 'It conflicts.',
			tickets: [],
			pull: null,
			next: null,
			earlier: [],
			logbook: { feature: '4', session: null },
			at: '2026-10-30T07:00:00.000Z'
		});
		tracker.say('4', { author: 'ann', body, trusted: true, at: '2026-10-01T07:00:00.000Z' });
		const got = await readUpcoming({ tracker, person: 'ann' }, () => at);
		expect(got.waiting[0]?.note?.at).toBe('2026-10-30T07:00:00.000Z');
	});

	it('gives each count as unknown when counting fails, and still gives the lists', async () => {
		const fake = fakeTracker();
		const tracker: ReadingTracker = {
			assignedFeatures: (p) => fake.assignedFeatures(p),
			waitingOn: (p) => fake.waitingOn(p),
			ticketCounts: () => Promise.reject(new Error('gh: HTTP 502'))
		};
		const got = await readUpcoming({ tracker, person: 'ann' }, () => at);
		expect(got.queue).toEqual([{ id: '1', title: 'Saved filters', ticketCounts: null }]);
		expect(got.waiting.map((w) => w.ticketCounts)).toEqual([null, null]);
	});
});

// a Code host with an open pull request for each Feature, its branch holding a commit per Ticket built and a merge from main
async function hostWith(built: Record<string, readonly string[]>): Promise<FakeCodeHost> {
	const host = new FakeCodeHost();
	for (const [feature, tickets] of Object.entries(built)) {
		const branch = `factory/${feature}-x`;
		host.commitsAt = () => [
			...tickets.map((t) => ticketCommitMessage(t, `Ticket ${t}`, 'Built it.', 's1')),
			"Merge branch 'main' into x"
		];
		await host.push(`/w/${feature}`, branch);
		await host.createDraft({
			title: `Feature ${feature}`,
			head: branch,
			base: 'main',
			body: `Nightjar built part of #${feature}.\n\n${featureMarker(feature)}`
		});
	}
	return host;
}

describe('readUpcoming with the Code host', () => {
	it("gives a Feature its open pull request and the Tickets its branch built, by its commits' trailers", async () => {
		const codeHost = await hostWith({ '1': ['3'], '4': ['4'] });
		const got = await readUpcoming({ tracker: fakeTracker(), person: 'ann', codeHost }, () => at);
		expect(got.queue[0]?.pull).toEqual({
			id: 100,
			url: 'https://code.example/pull/100',
			built: ['3']
		});
		expect(got.waiting.find((w) => w.id === '4')?.pull?.built).toEqual(['4']);
		expect(got.waiting.find((w) => w.id === '5')?.pull).toBeUndefined();
	});

	it('leaves out a pull request whose body names no Feature', async () => {
		const codeHost = new FakeCodeHost();
		codeHost.commitsAt = () => [ticketCommitMessage('3', 'View', 'Built it.', 's1')];
		await codeHost.push('/w', 'factory/1-x');
		await codeHost.createDraft({ title: 'x', head: 'factory/1-x', base: 'main', body: 'mine' });
		const got = await readUpcoming({ tracker: fakeTracker(), person: 'ann', codeHost }, () => at);
		expect(got.queue[0]?.pull).toBeUndefined();
	});

	it('still gives the lists when the Code host cannot list its pull requests', async () => {
		const codeHost = { openPulls: () => Promise.reject(new Error('gh: HTTP 502')) };
		const got = await readUpcoming({ tracker: fakeTracker(), person: 'ann', codeHost }, () => at);
		expect(got.queue).toEqual([
			{ id: '1', title: 'Saved filters', ticketCounts: { total: 2, closed: 1 } }
		]);
	});
});

// Ann's Features whose Tickets wait on Tickets of other Features: #20 is on her Shelf, #21 has the Go, #22 needs info and waits on two Features, #23 is on her Shelf with a Ticket built and one that waits; #10 is hers and #11 is Bob's, so on no page of hers
const blockedTracker = () =>
	new FakeTracker('ann', () => at)
		.add({ id: '101', title: 'Save a view' })
		.add({ id: '10', title: 'Saved views', assignees: ['ann'], children: ['101'] })
		.add({ id: '111', title: 'Chart a view' })
		.add({ id: '11', title: 'Team reports', assignees: ['bob'], children: ['111'] })
		.add({ id: '201', title: 'Export a view', signals: ['ready'], blockedBy: ['101'] })
		.add({ id: '20', title: 'Export views', assignees: ['ann'], children: ['201'] })
		.add({ id: '211', title: 'Copy a link', signals: ['ready'], blockedBy: ['101'] })
		.add({
			id: '21',
			title: 'Share views',
			assignees: ['ann'],
			signals: ['go'],
			children: ['211']
		})
		.add({ id: '221', title: 'Print a view', signals: ['ready'], blockedBy: ['101'] })
		.add({ id: '222', title: 'Print a chart', signals: ['ready'], blockedBy: ['111'] })
		.add({
			id: '22',
			title: 'Print views',
			assignees: ['ann'],
			signals: ['needsInfo'],
			children: ['221', '222']
		})
		.add({ id: '231', title: 'Rename a view', open: false })
		.add({ id: '232', title: 'Rename in a link', signals: ['ready'], blockedBy: ['101'] })
		.add({ id: '23', title: 'Rename views', assignees: ['ann'], children: ['231', '232'] });

describe('readUpcoming of the Blocking Features', () => {
	const read = (tracker: FakeTracker, codeHost = new FakeCodeHost()) =>
		readUpcoming({ tracker, person: 'ann', hosts: { tracker, codeHost } }, () => at);

	it('gives each Feature of the Queue, Waiting on you and the Shelf the Features its Tickets wait on, in the order of its Tickets', async () => {
		const got = await read(blockedTracker());
		expect(got.blocking).toEqual(
			new Map([
				['20', ['10']],
				['21', ['10']],
				['22', ['10', '11']],
				['23', ['10']]
			])
		);
	});

	it('gives a Feature with an open pull request its Blocking Features, though it is on no list of Ann’s', async () => {
		const tracker = blockedTracker()
			.add({ id: '241', title: 'Close it out', signals: ['ready'], blockedBy: ['101'] })
			.add({ id: '24', title: 'Closed out', assignees: ['bob'], children: ['241'] });
		const codeHost = new FakeCodeHost();
		await codeHost.push('/w/24', 'factory/24-closed-out');
		await codeHost.createDraft({
			title: 'Closed out',
			head: 'factory/24-closed-out',
			base: 'main',
			body: `Nightjar built part of #24.\n\n${featureMarker('24')}`
		});
		const got = await readUpcoming(
			{ tracker, person: 'ann', codeHost, hosts: { tracker, codeHost } },
			() => at
		);
		expect(got.blocking?.get('24')).toEqual(['10']);
	});

	it('reads the Feature of a blocker that several cards wait on once, and no Signals or pull requests of a Blocking Feature', async () => {
		const tracker = blockedTracker();
		const codeHost = new FakeCodeHost();
		const standing = vi.spyOn(tracker, 'standing');
		const featureOf = vi.spyOn(tracker, 'featureOf');
		const openPull = vi.spyOn(codeHost, 'openPull');
		const mergedPulls = vi.spyOn(codeHost, 'mergedPulls');
		await read(tracker, codeHost);
		// #101, a Ticket of #10, blocks a Ticket of #20, #21, #22 and #23, and its Feature is read once
		expect(featureOf.mock.calls.filter(([id]) => id === '101')).toHaveLength(1);
		// the card names the Blocking Feature only, so where it stands is not read
		expect(standing.mock.calls.filter(([id]) => id === '10' || id === '11')).toEqual([]);
		expect(openPull).not.toHaveBeenCalled();
		expect(mergedPulls).not.toHaveBeenCalled();
	});

	it('reads them again at the next read', async () => {
		const tracker = blockedTracker();
		const featureOf = vi.spyOn(tracker, 'featureOf');
		await read(tracker);
		await read(tracker);
		expect(featureOf.mock.calls.filter(([id]) => id === '101')).toHaveLength(2);
	});

	it('gives a Lone issue blocked by a Ticket of another Feature its wait, as a Feature of one Ticket', async () => {
		const tracker = blockedTracker()
			.add({ id: '30', title: 'One-off', assignees: ['ann'], blockedBy: ['101'] })
			.add({ id: '31', title: 'Idea', assignees: ['ann'] });
		const got = await read(tracker);
		expect(got.blocking?.get('30')).toEqual(['10']);
		expect(got.blocking?.has('31')).toBe(false);
	});

	it('gives none on a Tracker that cannot tell a Ticket’s Feature, and reads no Tickets for it', async () => {
		const tracker = blockedTracker();
		const tickets = vi.spyOn(tracker, 'tickets');
		// a Tracker module written before featureOf
		Object.defineProperty(tracker, 'featureOf', { value: undefined });
		const got = await read(tracker);
		expect(got.blocking).toBeUndefined();
		expect(tickets).not.toHaveBeenCalled();
	});

	it('gives none on a page that holds no Tracker and Code host whole', async () => {
		const got = await readUpcoming({ tracker: blockedTracker(), person: 'ann' }, () => at);
		expect(got.blocking).toBeUndefined();
	});

	it('leaves out a Feature whose Tickets cannot be read, and still gives the lists and the others', async () => {
		const tracker = blockedTracker();
		const tickets = tracker.tickets;
		// the Tickets of #21 cannot be read, as the Tracker answers a read of them with a fault
		Object.defineProperty(tracker, 'tickets', {
			value: (id: string) => (id === '21' ? Promise.reject(new Error('gh: HTTP 502')) : tickets(id))
		});
		const got = await read(tracker);
		expect(got.queue.map((q) => q.id)).toEqual(['21']);
		expect(got.blocking?.has('21')).toBe(false);
		expect(got.blocking?.get('20')).toEqual(['10']);
	});

	it('writes nothing', async () => {
		const tracker = blockedTracker();
		const before = structuredClone([...tracker.items.values()]);
		await read(tracker);
		expect([...tracker.items.values()]).toEqual(before);
	});
});

describe('readUpcoming of the Features a run took and left unended', () => {
	const tracker = () =>
		fakeTracker()
			.add({ id: '10', title: 'Digest', assignees: ['ann'], signals: ['working'] })
			.add({ id: '11', title: 'Theirs', assignees: ['bob'], signals: ['working'] });

	it("gives the Signals and title of those the lists do not hold that are the person's, and asks about no other", async () => {
		const fake = tracker();
		const got = await readUpcoming({ tracker: fake, person: 'ann' }, () => at, [
			'10',
			'11',
			'4',
			'1'
		]);
		// #4 waits and #1 has the Go, so a run did not leave them taken; #11 is Bob's
		expect([...(got.taken?.keys() ?? [])]).toEqual(['10']);
		expect(got.taken?.get('10')).toEqual({ title: 'Digest', signals: ['working'], note: null });
	});

	it('leaves a Feature the Tracker cannot read out, and the lists whole', async () => {
		const fake = tracker();
		const broken: ReadingTracker = {
			assignedFeatures: (p) => fake.assignedFeatures(p),
			standing: () => Promise.reject(new Error('gh: Bad Gateway (HTTP 502)')),
			feature: (id) => fake.feature(id)
		};
		const got = await readUpcoming({ tracker: broken, person: 'ann' }, () => at, ['10']);
		expect(got.queue.map((q) => q.id)).toEqual(['1']);
		expect(got.taken).toBeUndefined();
	});

	it('says nothing of them when the Tracker cannot read a Feature', async () => {
		const fake = tracker();
		const got = await readUpcoming(
			{ tracker: { assignedFeatures: (p) => fake.assignedFeatures(p) }, person: 'ann' },
			() => at,
			['10']
		);
		expect(got.taken).toBeUndefined();
	});
});

describe('readUpcoming of the Features whose latest Build ended on a person', () => {
	const tracker = () =>
		fakeTracker()
			.add({ id: '30', title: 'Closed', assignees: ['ann'], open: false })
			.add({ id: '31', title: 'Not mine', assignees: ['bob'] });

	it('says which the Tracker shows closed and which open, and asks about none the lists hold', async () => {
		const asked: string[] = [];
		const fake = tracker();
		const standing = fake.standing;
		fake.standing = (id) => {
			asked.push(id);
			return standing(id);
		};
		// #1 has the Go and #4 waits, so both are open on the lists; #99 is no issue of this Tracker
		const got = await readUpcoming(
			{ tracker: fake, person: 'ann' },
			() => at,
			[],
			['30', '31', '1', '4', '99']
		);
		expect(asked.sort()).toEqual(['30', '31', '99']);
		// a Feature the Tracker cannot read is left out, so the page can tell "cannot tell" from "open"
		expect(got.closed?.size).toBe(2);
		expect(got.closed?.get('30')).toBe(true);
		expect(got.closed?.get('31')).toBe(false);
	});

	it('gives no answer where the Tracker cannot read a Feature, or none was asked about', async () => {
		const fake = tracker();
		const blind = await readUpcoming(
			{ tracker: { assignedFeatures: (p) => fake.assignedFeatures(p) }, person: 'ann' },
			() => at,
			[],
			['30']
		);
		expect(blind.closed).toBeUndefined();
		expect((await readUpcoming({ tracker: fake, person: 'ann' }, () => at)).closed).toBeUndefined();
	});
});

describe('readUpcoming over GitHub', () => {
	// n Features of Ann's that need info, each with a Ticket and a Status note; n a run took and left with the working Signal; n of Bob's whose Build ended, closed; each waiting Feature's Ticket waits on a Ticket of a Feature of Bob's, its Blocking Feature
	const github = (n: number) => {
		const fake = new FakeGitHub('o/app', 'ann');
		const issue = (title: string, labels: string[], assignees: string[]) =>
			fake.issue({ title, body: '', state: 'open', labels, assignees });
		const note = statusNoteText({
			state: 'waiting',
			sentence: 'It asked a question.',
			tickets: [],
			pull: null,
			next: ['Answer it.'],
			earlier: [],
			logbook: { feature: '1', session: null }
		});
		const waiting: string[] = [];
		const taken: string[] = [];
		const ended: string[] = [];
		const blockers: string[] = [];
		for (let i = 0; i < n; i += 1) {
			const blocker = issue(`Theirs ${String(i)}`, [], ['bob']);
			const blockerTicket = issue(`Their Ticket ${String(i)}`, [DEFAULT_SIGNAL_NAMES.ready], []);
			fake.addSubIssue(blocker, blockerTicket);
			blockers.push(String(blocker));
			const feature = issue(`Waits ${String(i)}`, [DEFAULT_SIGNAL_NAMES.needsInfo], ['ann']);
			const ticket = issue(`Ticket ${String(i)}`, [DEFAULT_SIGNAL_NAMES.ready], []);
			fake.addSubIssue(feature, ticket);
			fake.block(ticket, blockerTicket);
			fake.say(feature, 'ann', note);
			waiting.push(String(feature));
			const left = issue(`Left ${String(i)}`, [DEFAULT_SIGNAL_NAMES.working], ['ann']);
			fake.addSubIssue(left, issue(`Its Ticket ${String(i)}`, [], []));
			taken.push(String(left));
			const done = issue(`Done ${String(i)}`, [], ['bob']);
			fake.close(done);
			ended.push(String(done));
		}
		const tracker = new GitHubTracker('o/app', fake.gh, DEFAULT_SIGNAL_NAMES);
		const page = {
			tracker,
			person: 'ann',
			hosts: { tracker, codeHost: new FakeCodeHost() }
		};
		const poll = () => readUpcoming(page, () => at, taken, ended);
		return { fake, poll, waiting, taken, ended, blockers };
	};

	// the calls one poll makes after the first, which reads who is signed in and whose words count
	const pollCalls = async (n: number) => {
		const { fake, poll } = github(n);
		await poll();
		const before = fake.calls.length;
		const got = await poll();
		return { got, calls: fake.calls.slice(before) };
	};

	it('makes as many calls for many Features as for few', async () => {
		const few = await pollCalls(2);
		const many = await pollCalls(6);
		expect(many.calls.length).toBe(few.calls.length);
	});

	it('reads who is signed in once, not at each poll', async () => {
		const { calls } = await pollCalls(3);
		expect(calls.filter((c) => c.path === 'user')).toEqual([]);
	});

	it('gives each Feature what reading it alone gives', async () => {
		const { fake, poll, waiting, taken, ended, blockers } = github(3);
		await poll();
		const got = await poll();
		expect(fake.calls.length).toBeGreaterThan(0);
		expect(got.waiting.map((w) => [w.id, w.note?.why])).toEqual(
			waiting.map((id) => [id, 'It asked a question.'])
		);
		expect([...(got.taken?.keys() ?? [])]).toEqual(taken);
		expect(got.taken?.get(taken[0] ?? '')).toEqual({
			title: 'Left 0',
			signals: ['working'],
			note: null
		});
		expect(got.closed).toEqual(new Map(ended.map((id) => [id, true])));
		expect(got.blocking).toEqual(new Map(waiting.map((id, i) => [id, [blockers[i]]])));
	});
});

describe('the issues of the newest Shortlist', () => {
	const read = (tracker: FakeTracker, more: Partial<PageTracker> = {}) =>
		readUpcoming(
			{
				tracker,
				person: 'ann',
				hosts: { tracker, codeHost: new FakeCodeHost() },
				workflows: [],
				...more
			},
			() => at,
			[],
			[],
			{ next: ['1', '2', '99'], others: ['3', '2'] }
		);
	const world = () =>
		new FakeTracker('ann')
			.add({ id: '1', title: 'Ready', assignees: ['ann'], milestone: 'Next', updated: 'u1' })
			.add({ id: '2', title: 'Theirs', assignees: ['bob'], updated: 'u2' })
			.add({ id: '3', title: 'Done', updated: 'u3' });

	it('are given as they stand now, the ranked ones with what they lack, and one not found left out', async () => {
		const tracker = world().close('3').answerMany();
		const { shortlisted } = await read(tracker);
		expect([...(shortlisted?.keys() ?? [])].sort()).toEqual(['1', '2', '3']);
		expect(shortlisted?.get('1')).toEqual({
			closed: false,
			signals: [],
			state: { updatedAt: 'u1', labels: [], milestone: 'Next', tickets: [] },
			lacks: []
		});
		expect(shortlisted?.get('2')?.lacks).toEqual([
			'is assigned to @bob; a run of theirs builds it'
		]);
		expect(shortlisted?.get('3')).toMatchObject({ closed: true });
		expect(shortlisted?.get('3')).not.toHaveProperty('lacks');
	});

	it('carry no state where the Tracker cannot say it, and no `lacks` where the page could not check', async () => {
		const plain = await read(world());
		expect(plain.shortlisted?.get('1')).toEqual({ closed: false, signals: [], lacks: [] });
		const { shortlisted } = await readUpcoming(
			{ tracker: world(), person: 'ann' },
			() => at,
			[],
			[],
			{
				next: ['1', '2'],
				others: []
			}
		);
		expect(shortlisted?.get('1')).not.toHaveProperty('lacks');
		// whose it is needs no more than the issue itself
		expect(shortlisted?.get('2')?.lacks).toHaveLength(1);
	});

	it('name the repo a run here does not build in', async () => {
		const tracker = world();
		tracker.add({ id: '1', title: 'Away', assignees: ['ann'], body: `${repoLine('o/other')}\n` });
		const { shortlisted } = await read(tracker, { reach: oneRepo('o/app') });
		expect(shortlisted?.get('1')?.lacks?.[0]).toMatch(/^would be skipped: /);
	});

	it('are left out when none are asked about', async () => {
		expect(await readUpcoming({ tracker: world(), person: 'ann' }, () => at)).not.toHaveProperty(
			'shortlisted'
		);
	});
});

describe('openOnce', () => {
	it('opens the Tracker once, and again after an open that failed', async () => {
		let opens = 0;
		const read = listsFrom(
			openOnce(() => {
				opens += 1;
				return opens === 1
					? Promise.reject(new Error('gh: not signed in'))
					: Promise.resolve({ tracker: fakeTracker(), person: 'ann' });
			})
		);
		await expect(read()).rejects.toThrow('gh: not signed in');
		expect((await read()).queue.map((q) => q.id)).toEqual(['1']);
		await read();
		expect(opens).toBe(2);
	});
});

describe('openPageTracker', () => {
	let root: string;
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), 'nightjar-page-tracker-'));
	});
	afterEach(() => rmSync(root, { recursive: true, force: true }));

	it('gives the Tracker the Survey tab makes a Feature with, which makes one with no Signal', async () => {
		writeFileSync(
			join(root, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm test',
				allowedCommands: ['npm test']
			})
		);
		const github = new FakeGitHub('o/app', 'ann');
		const page = await openPageTracker(root, { XDG_CONFIG_HOME: root }, { gh: github.gh });
		const { maker } = page;
		if (maker === undefined || typeof maker === 'string')
			throw new Error(`no maker: ${String(maker)}`);
		const made = await makeFeature(
			maker,
			readFeatureFile(
				'# Pull tax out\n\nWhy.\n\n## Ticket 1: Move it\n\n### Acceptance criteria\n\n- [ ] tax is its own module\n'
			),
			() => {}
		);
		expect(made).toEqual({ feature: '1', tickets: ['2'] });
		expect(github.labelsOf(1)).toEqual([]);
		expect(github.labelsOf(2)).toEqual(['ready-for-agent']);
	});

	it("gives a Code host that lists the open pull requests once for one poll's calls", async () => {
		writeFileSync(
			join(root, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm test',
				allowedCommands: ['npm test']
			})
		);
		const github = new FakeGitHub('o/app', 'ann');
		const { hosts } = await openPageTracker(root, { XDG_CONFIG_HOME: root }, { gh: github.gh });
		const from = github.calls.length;
		await hosts?.codeHost.openPulls?.('factory/');
		await hosts?.codeHost.nightjarDrafts?.();
		expect(
			github.calls.slice(from).filter((c) => c.method === 'GET' && c.path === 'repos/o/app/pulls')
		).toHaveLength(1);
	});

	it('gives a Code host that says whether a pull request marked ready conflicts', async () => {
		writeFileSync(
			join(root, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm test',
				allowedCommands: ['npm test']
			})
		);
		const github = new FakeGitHub('o/app', 'ann');
		const { codeHost, hosts } = await openPageTracker(
			root,
			{ XDG_CONFIG_HOME: root },
			{ gh: github.gh }
		);
		const pull = await hosts?.codeHost.createDraft({
			title: 'T',
			head: 'factory/1-a',
			base: 'main',
			body: 'b'
		});
		if (pull === undefined) throw new Error('no Code host');
		github.markReady(pull.id);
		github.setMergeable(pull.id, false);
		expect(await codeHost?.conflicts?.(pull)).toBe('yes');
	});

	it("gives a Code host that reads the picks on the Home repo's Reviews, as a pick made there frees the Go", async () => {
		writeFileSync(
			join(root, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm test',
				allowedCommands: ['npm test']
			})
		);
		const github = new FakeGitHub('o/app', 'ann');
		const { codeHost, hosts } = await openPageTracker(
			root,
			{ XDG_CONFIG_HOME: root },
			{ gh: github.gh }
		);
		const pull = await hosts?.codeHost.createDraft({
			title: 'T',
			head: 'factory/1-a',
			base: 'main',
			body: 'b'
		});
		if (pull === undefined) throw new Error('no Code host');
		expect(await codeHost?.questions?.(pull)).toEqual([]);
	});

	describe('with a Nightjar App', () => {
		const opened = (assignee?: string) => {
			writeFileSync(
				join(root, 'factory.json'),
				JSON.stringify({
					tracker: { type: 'github', repo: 'o/app' },
					codeHost: { type: 'github', repo: 'o/app' },
					check: 'npm test',
					allowedCommands: ['npm test']
				})
			);
			mkdirSync(join(root, 'nightjar'), { recursive: true });
			writeFileSync(
				join(root, 'nightjar', 'config.json'),
				JSON.stringify(assignee === undefined ? {} : { assignee })
			);
			const { keyFile, publicKey } = appKey(root);
			const app = new FakeGitHubApp(1234, publicKey);
			app.install('o/app');
			const github = new FakeGitHub('o/app', 'ann');
			return openPageTracker(
				root,
				{ XDG_CONFIG_HOME: root, NIGHTJAR_APP_ID: '1234', NIGHTJAR_APP_KEY_FILE: keyFile },
				{ gh: github.gh, request: app.request }
			);
		};

		it("refuses with no assignee, as the App's bot is no person to show Features for", async () => {
			const fault: unknown = await opened().catch((f: unknown) => f);
			expect(fault).toBeInstanceOf(ConfigError);
			expect(String(fault)).toContain(
				'Nightjar acts on GitHub as nightjar-ann[bot], which is no person'
			);
			expect(String(fault)).toContain(`set "assignee" in ${join(root, 'nightjar', 'config.json')}`);
		});

		it("shows config.json's assignee's Features", async () => {
			expect((await opened('ann')).person).toBe('ann');
		});
	});
});

describe('watchTracker', () => {
	let ticks: { ms: number; tick: () => void }[];
	let changes: number;
	beforeEach(() => {
		ticks = [];
		changes = 0;
	});
	const watching = (read: () => Promise<Upcoming>) =>
		watchTracker({
			read,
			changed: () => {
				changes += 1;
			},
			every: (ms, tick) => {
				ticks.push({ ms, tick });
				return () => {};
			},
			now: () => at
		});
	const tracker = fakeTracker();
	const upcoming = () => readUpcoming({ tracker, person: 'ann' }, () => at);

	it('reads at once and then each minute, one read at a time', async () => {
		let reads = 0;
		const watch = watching(() => {
			reads += 1;
			return upcoming();
		});
		expect(watch.lists()).toEqual({ last: null, fault: null });
		expect(ticks.map((t) => t.ms)).toEqual([TRACKER_EVERY_MS]);
		expect(TRACKER_EVERY_MS).toBe(60_000);
		// a minute that comes while a read is in flight starts no second one
		ticks[0]?.tick();
		await watch.reading();
		expect(reads).toBe(1);
		expect(changes).toBe(1);
		expect(watch.lists().last?.queue.map((q) => q.id)).toEqual(['1']);
		ticks[0]?.tick();
		await watch.reading();
		expect(reads).toBe(2);
		expect(changes).toBe(2);
	});

	it('keeps the last lists when a read fails, says why and when, and clears it on the next good read', async () => {
		let down = false;
		const watch = watching(() =>
			down ? Promise.reject(new Error('gh: Bad Gateway (HTTP 502)')) : upcoming()
		);
		await watch.reading();
		const last = watch.lists().last;
		down = true;
		ticks[0]?.tick();
		await watch.reading();
		expect(watch.lists()).toEqual({
			last,
			fault: { at: at.toISOString(), why: 'gh: Bad Gateway (HTTP 502)' }
		});
		down = false;
		ticks[0]?.tick();
		await watch.reading();
		expect(watch.lists().fault).toBeNull();
	});

	it('tells each read the Features a run took and left unended, as they are at that read', async () => {
		let strayed = ['10'];
		const asked: (readonly string[])[] = [];
		const watch = watchTracker({
			read: (candidates) => {
				asked.push(candidates);
				return upcoming();
			},
			strayed: () => strayed,
			changed: () => {},
			every: (ms, tick) => {
				ticks.push({ ms, tick });
				return () => {};
			},
			now: () => at
		});
		await watch.reading();
		strayed = ['10', '12'];
		ticks[0]?.tick();
		await watch.reading();
		expect(asked).toEqual([['10'], ['10', '12']]);
	});

	it('tells each read the issues of the Shortlist that is newest then', async () => {
		let next = ['1'];
		const asked: unknown[] = [];
		const watch = watchTracker({
			read: (_candidates, _ended, shortlist) => {
				asked.push(shortlist);
				return upcoming();
			},
			shortlist: () => ({ next, others: [] }),
			changed: () => {},
			every: (ms, tick) => {
				ticks.push({ ms, tick });
				return () => {};
			},
			now: () => at
		});
		await watch.reading();
		next = ['4'];
		ticks[0]?.tick();
		await watch.reading();
		expect(asked).toEqual([
			{ next: ['1'], others: [] },
			{ next: ['4'], others: [] }
		]);
	});

	it('tells no change once stopped, and reads no more', async () => {
		let reads = 0;
		const watch = watching(() => {
			reads += 1;
			return upcoming();
		});
		watch.stop();
		await watch.reading();
		ticks[0]?.tick();
		await watch.reading();
		expect(changes).toBe(0);
		expect(reads).toBe(1);
	});
});

describe('the page over what it read of the Tracker', () => {
	let root: string;
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), 'nightjar-ui-tracker-'));
	});
	afterEach(() => {
		rmSync(root, { recursive: true, force: true });
	});
	const panels = (tracker?: TrackerLists, links?: Links) =>
		renderPanels(root, readFactory(root, { now: () => at, alive: () => true }), links, tracker);
	const mat = (html: string, state: string) =>
		(html.split('<div class="table">')[0] ?? '')
			.split(`<section class="mat" data-state="${state}"`)[1]
			?.split('<section')[0] ?? '';
	const read = async (tracker: ReadingTracker = fakeTracker()) =>
		readUpcoming({ tracker, person: 'ann' }, () => at);

	it('shows the Queue and Waiting on you while nightjar is off, and when it read them', async () => {
		const html = panels({ last: await read(), fault: null });
		expect(html).toContain('<span class="state" data-yours>off</span>');
		expect(html).not.toContain('not known while nightjar is off');
		expect(mat(html, 'queue')).toContain('Saved filters');
		expect(mat(html, 'queue')).toContain('1 of 2 Tickets built');
		expect(mat(html, 'waiting')).toContain('Audit log');
		expect(mat(html, 'waiting')).toContain('needs a person');
		expect(html).toMatch(/your move<\/span> <b data-moves="2">2<\/b>/);
		expect(html).toContain(`Tracker read <time datetime="${at.toISOString()}">`);
		expect(html.split('<div class="table">')[1]).toContain('data-title="Saved filters"');
		expect(html.split('<div class="overview">')[1]).toContain('Audit log');
	});

	it("counts the Tickets built on a queued Feature's open pull request, and links it", async () => {
		const codeHost = await hostWith({ '1': ['3'] });
		const last = await readUpcoming({ tracker: fakeTracker(), person: 'ann', codeHost }, () => at);
		const queue = mat(panels({ last, fault: null }), 'queue');
		expect(queue).toContain('2 of 2 Tickets built');
		expect(queue).toContain(
			'1 Ticket built on <a class="ext" href="https://code.example/pull/100"'
		);
		expect(queue).toContain('pull request #100</a>');
	});

	it('counts them on a Feature that waits on the person too', async () => {
		const codeHost = await hostWith({ '4': ['4'] });
		const last = await readUpcoming({ tracker: fakeTracker(), person: 'ann', codeHost }, () => at);
		const waiting = mat(panels({ last, fault: null }), 'waiting');
		expect(waiting).toContain('1 of 1 Ticket built');
		expect(waiting).toContain('pull request #100</a>');
	});

	describe('a card that waits on a Blocking Feature', () => {
		const onTracker: Links = {
			...NO_LINKS,
			tracker: 'GitHub',
			issue: (id) => `https://github.com/o/app/issues/${id}`
		};
		const card = (html: string, state: string, title: string) =>
			mat(html, state)
				.split('<article')
				.find((c) => c.includes(title)) ?? '';
		const waits = (c: string) => /<p class="meta waits">.*?<\/p>/.exec(c)?.[0] ?? '';
		// a title's own button: it also reads the Feature's spec and Tickets (`data-read`) when the page reads the Tracker
		const opener = (id: string, read = true) =>
			`<button type="button" class="open" data-feature="${id}"${read ? ' data-read' : ''} aria-haspopup="dialog" aria-controls="feature" title="Show #${id}: ${read ? 'its spec and Tickets' : 'where it is'}">#${id}</button>`;
		const readBlocked = async (opens = true) => {
			const tracker = blockedTracker();
			const last = await readUpcoming(
				{ tracker, person: 'ann', hosts: { tracker, codeHost: new FakeCodeHost() } },
				() => at
			);
			return renderPanels(
				root,
				readFactory(root, { now: () => at, alive: () => true }),
				onTracker,
				{ last, fault: null },
				opens
			);
		};

		it('says "Waits on Feature #10" on a Shelf card and a Queue card, #10 opening its drawer as #10 is on the page', async () => {
			const html = await readBlocked();
			expect(waits(card(html, 'shelf', 'Export views'))).toBe(
				`<p class="meta waits">Waits on Feature ${opener('10')}</p>`
			);
			expect(waits(card(html, 'queue', 'Share views'))).toBe(
				`<p class="meta waits">Waits on Feature ${opener('10')}</p>`
			);
			// the drawer it opens is on the page
			expect(html).toContain('<div data-drawer="10">');
		});

		it('says "Waits on Features #10, #11" on a Waiting on you card, #11 linking to the Tracker as it is on no page of Ann’s', async () => {
			const html = await readBlocked();
			expect(waits(card(html, 'waiting', 'Print views'))).toBe(
				`<p class="meta waits">Waits on Features ${opener('10')}, <a class="ext" href="https://github.com/o/app/issues/11" target="_blank" rel="noreferrer noopener" title="Open #11 on GitHub">#11</a></p>`
			);
		});

		it('opens a drawer that holds only what the page knows, with no read of the Tracker, as a title does', async () => {
			const html = await readBlocked(false);
			expect(waits(card(html, 'queue', 'Share views'))).toBe(
				`<p class="meta waits">Waits on Feature ${opener('10', false)}</p>`
			);
		});

		it('names #11 as plain text where the Tracker has no page for it', async () => {
			const tracker = blockedTracker();
			const last = await readUpcoming(
				{ tracker, person: 'ann', hosts: { tracker, codeHost: new FakeCodeHost() } },
				() => at
			);
			const html = panels({ last, fault: null });
			expect(waits(card(html, 'waiting', 'Print views'))).toContain(`, #11</p>`);
		});

		it('marks no card that waits on nothing, the Blocking Feature’s own among them', async () => {
			const html = await readBlocked();
			expect(card(html, 'shelf', 'Saved views')).not.toContain('Waits on');
		});

		it('draws no line with no Blocking Feature read', async () => {
			const html = panels({ last: await read(blockedTracker()), fault: null });
			expect(html).not.toContain('Waits on Feature');
		});
	});

	describe('the Shelf', () => {
		const board = (html: string) => html.split('<div class="table">')[0] ?? '';
		const onGitHub: Links = {
			...NO_LINKS,
			tracker: 'GitHub',
			issues: 'https://github.com/o/app/issues',
			assigned: (person) =>
				`https://github.com/o/app/issues?q=${encodeURIComponent(`is:issue is:open assignee:${person}`)}`
		};

		it('is a Mat between Queue and Merged, newest update first, with its tally', async () => {
			const html = panels({ last: await read(shelfTracker()), fault: null });
			const states = ['shelf', 'queue', 'building', 'waiting', 'pull', 'merged'];
			const pos = (s: string) => board(html).indexOf(`<section class="mat" data-state="${s}"`);
			expect(pos('waiting')).toBeGreaterThanOrEqual(0);
			expect(states.map(pos)).toEqual(states.map(pos).sort((a, b) => a - b));
			const shelf = mat(html, 'shelf');
			expect(shelf).toContain('<h2>Shelf</h2><i class="tally">2</i>');
			expect(shelf.indexOf('Reports')).toBeGreaterThan(-1);
			expect(shelf.indexOf('Reports')).toBeLessThan(shelf.indexOf('Old idea'));
			expect(shelf).not.toContain('Theirs');
			// Features with the Go or a Signal are in their own Mats, not here
			expect(shelf).not.toContain('Saved filters');
			expect(shelf).not.toContain('Audit log');
			// the Tracker's text is shown as text
			expect(shelf).toContain('Reports &#60;b&#62;');
			expect(shelf).not.toContain('<b>Reports');
		});

		it('labels an item with no Tickets as a Lone issue, and one with Tickets not', async () => {
			const shelf = mat(panels({ last: await read(shelfTracker()), fault: null }), 'shelf');
			const [reports = '', idea = ''] = shelf.split('<article').slice(1);
			expect(idea).toContain('Old idea');
			expect(idea).toContain('Lone issue');
			expect(reports).toContain('Reports');
			expect(reports).not.toContain('Lone issue');
		});

		it('is a group in the Table and in the Overview too', async () => {
			const html = panels({ last: await read(shelfTracker()), fault: null });
			const [, rest = ''] = html.split('<div class="table">');
			const [table = '', overview = ''] = rest.split('<div class="overview">');
			expect(table).toContain('<button type="button" data-chip="shelf">Shelf</button>');
			expect(table).toMatch(/<tr data-state="shelf"[^>]*data-title="Old idea"/);
			expect(table).toMatch(/<tr data-state="shelf"[^>]*data-title="Reports &#60;b&#62;"/);
			const [, after = ''] = overview.split('<section id="shelf"');
			const [section = ''] = after.split('</section>');
			expect(section).toContain('<h2>Shelf <i class="tally">2</i></h2>');
			expect(section).toContain('Old idea');
			expect(section).toContain('Lone issue');
		});

		it('moves a Feature with finished runs off the Shelf to where its runs leave it, and one the Tracker lists nowhere off the Board', async () => {
			const file = new StatusFile({
				path: join(root, '.factory', 'status.json'),
				spend: fileSpend(ledgerPath(root)),
				now: () => at,
				pid: 42,
				dailyUsd: 8
			});
			file.happened({ kind: 'failed', feature: '6', title: 'Old idea', why: 'push refused' });
			file.happened({
				kind: 'pull',
				feature: '7',
				title: 'Reports',
				url: 'https://example.test/pull/7'
			});
			file.happened({
				kind: 'pull',
				feature: '7',
				title: 'Reports',
				url: 'https://example.test/pull/8'
			});
			// closed, or someone else's: the Tracker's whole lists hold it nowhere
			file.happened({
				kind: 'pull',
				feature: '40',
				title: 'Exports',
				url: 'https://example.test/pull/9'
			});
			const html = panels({ last: await read(shelfTracker()), fault: null });
			expect(mat(html, 'shelf')).toContain('<h2>Shelf</h2><i class="tally">0</i>');
			const waiting = mat(html, 'waiting');
			expect(waiting).toContain('Old idea');
			expect(waiting).toContain('last build failed');
			expect(waiting).toContain('push refused');
			const pull = mat(html, 'pull');
			expect(pull).toContain('<h2>Pull request</h2><i class="tally">1</i>');
			expect(pull).toContain('pull/8"');
			expect(pull).not.toContain('pull/7"');
			// its runs are counted in the drawer, which says what the row leaves out
			expect(pull).not.toContain('recent runs');
			expect(html.split('<div data-drawer="7">')[1]?.split('<div data-drawer=')[0]).toContain(
				'built in 2 recent runs'
			);
			expect(html).not.toContain('Exports');
			const [, rest = ''] = html.split('<div class="table">');
			const table = rest.split('<div class="overview">')[0] ?? '';
			const failedRow = /<tr data-state="waiting" data-failed="true"[^>]*data-title="Old idea"/;
			expect(table).toMatch(failedRow);
			expect(table).toMatch(/<tr data-state="pull"[^>]*data-title="Reports &#60;b&#62;"/);
		});

		it('lists at most 50, then "and N more in the Tracker" as a link to their open issues', async () => {
			const tracker = shelfTracker();
			for (let i = 0; i < SHELF_MAX; i += 1)
				tracker.add({ id: `1${String(i)}0`, title: `Idea ${String(i)}`, assignees: ['ann'] });
			const lists = { last: await read(tracker), fault: null };
			const shelf = mat(panels(lists, onGitHub), 'shelf');
			expect(shelf.match(/<article/g)).toHaveLength(SHELF_MAX);
			// the tally counts them all, the Mat lists 50
			expect(shelf).toContain(`<i class="tally">${String(SHELF_MAX + 2)}</i>`);
			expect(shelf).toContain(
				'<a class="ext" href="https://github.com/o/app/issues?q=is%3Aissue%20is%3Aopen%20assignee%3Aann" target="_blank" rel="noreferrer noopener">and 2 more in the Tracker</a>'
			);
			expect(shelf).not.toContain('Old idea');
			// no link when the page knows no Tracker page; the words stay
			const unlinked = mat(panels(lists), 'shelf');
			expect(unlinked).toContain('<p class="more">and 2 more in the Tracker</p>');
		});

		it('names no more when the whole Shelf is listed, and says when it is empty', async () => {
			const whole = mat(panels({ last: await read(shelfTracker()), fault: null }), 'shelf');
			expect(whole).not.toContain('more in the Tracker');
			const empty = mat(panels({ last: await read(), fault: null }), 'shelf');
			expect(empty).toContain('<p class="empty">none');
			expect(empty).toContain('<i class="tally">0</i>');
		});

		it('says it is not available from a Tracker without it, and the rest of the page works', async () => {
			const fake = shelfTracker();
			const tracker: ReadingTracker = {
				assignedFeatures: (p) => fake.assignedFeatures(p),
				waitingOn: (p) => fake.waitingOn(p)
			};
			const html = panels({ last: await read(tracker), fault: null });
			expect(mat(html, 'shelf')).toContain('Shelf is not available from this Tracker');
			expect(mat(html, 'shelf')).not.toContain('class="tally"');
			expect(mat(html, 'queue')).toContain('Saved filters');
			expect(mat(html, 'waiting')).toContain('Audit log');
			expect(mat(html, 'waiting')).not.toContain('not available');
			const rest = html.split('<div class="table">')[1] ?? '';
			expect(rest).toContain('Shelf is not available from this Tracker');
			expect(rest).toContain('data-title="Saved filters"');
		});

		it('says it is reading, or why it could not read, until a read has gone well', () => {
			expect(mat(panels({ last: null, fault: null }), 'shelf')).toContain('reading the Tracker');
			const failed = panels({ last: null, fault: { at: at.toISOString(), why: 'gh: down' } });
			expect(mat(failed, 'shelf')).toContain('could not read the Tracker: gh: down');
		});
	});

	it('marks the lists it kept with their age when the last read failed', async () => {
		const html = panels({
			last: await read(),
			fault: { at: at.toISOString(), why: 'gh: Bad Gateway (HTTP 502)' }
		});
		expect(mat(html, 'queue')).toContain('Saved filters');
		const header = html.split('<header>')[1]?.split('</header>')[0] ?? '';
		expect(header).toContain('class="read stale"');
		expect(header).toContain(
			`Could not read the Tracker since <time datetime="${at.toISOString()}">`
		);
		expect(header).toContain('gh: Bad Gateway (HTTP 502)');
	});

	it('says it is reading, or why it could not read, in place of the lists', () => {
		expect(mat(panels({ last: null, fault: null }), 'queue')).toContain('reading the Tracker');
		const failed = panels({ last: null, fault: { at: at.toISOString(), why: 'gh: <down>' } });
		expect(mat(failed, 'queue')).toContain('could not read the Tracker: gh: &#60;down&#62;');
		expect(mat(failed, 'waiting')).toContain('could not read the Tracker');
		expect(failed).not.toContain('not known while nightjar is off');
	});

	it('still says Waiting on you is not available from a Tracker without waitingOn', async () => {
		const fake = fakeTracker();
		const html = panels({
			last: await read({ assignedFeatures: (p) => fake.assignedFeatures(p) }),
			fault: null
		});
		expect(mat(html, 'waiting')).toContain('not available from this Tracker');
		expect(mat(html, 'queue')).toContain('Saved filters');
	});

	it("takes the Tracker's lists over status.json's, keeps the run's waiting Tickets, and queues no Feature being built", async () => {
		const file = new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(ledgerPath(root)),
			now: () => at,
			pid: 42,
			dailyUsd: 8
		});
		file.refreshed([{ id: '50', title: 'Old queue' }], { items: [], trackerCannotList: false });
		// while a Feature builds, status.json lists its own Tickets that wait
		file.doing({
			kind: 'building',
			feature: '1',
			title: 'Saved filters',
			ticket: '3',
			step: 'build',
			round: null,
			rounds: null,
			session: null,
			startedAt: at.toISOString(),
			tickets: [
				{ id: '3', title: 'View', state: 'building' },
				{ id: '12', title: 'Facets', state: 'waiting', why: 'needs info' }
			]
		});
		const html = panels({ last: await read(), fault: null });
		expect(html).not.toContain('Old queue');
		expect(mat(html, 'queue')).not.toContain('Saved filters');
		expect(mat(html, 'building')).toContain('Saved filters');
		expect(mat(html, 'waiting')).toContain('Audit log');
		// the building Feature's waiting Ticket sits on its Building card
		expect(mat(html, 'building')).toContain('Facets');
		expect(mat(html, 'waiting')).not.toContain('Facets');
	});

	it("shows status.json's lists while a run goes and no read has gone well yet", () => {
		const file = new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(ledgerPath(root)),
			now: () => at,
			pid: 42,
			dailyUsd: 8
		});
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		file.refreshed([{ id: '50', title: 'Old queue' }], { items: [], trackerCannotList: false });
		expect(mat(panels({ last: null, fault: null }), 'queue')).toContain('Old queue');
	});

	it('makes the title of each Feature on Waiting on you, the Queue and the Shelf a button that opens its panel, in every view', async () => {
		const file = new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(ledgerPath(root)),
			now: () => at,
			pid: 42,
			dailyUsd: 8
		});
		// #7 opened a draft, so it stands in Pull request, and still opens as a Shelf Feature does
		file.happened({ kind: 'pull', feature: '7', title: 'Reports', url: 'https://x.test/1' });
		const lists = { last: await read(shelfTracker()), fault: null };
		const view = readFactory(root, { now: () => at, alive: () => true });
		const html = renderPanels(root, view, NO_LINKS, lists, true);
		const opener = /<button type="button" class="open" data-feature="(\d+)"/g;
		const opened = (part: string) => [...part.matchAll(opener)].map((m) => m[1]);
		// the run header only counts what waits on the person: Today's Your move band opens them
		const [top = '', main = ''] = html.split('<!--main-->');
		expect(opened(top)).toEqual([]);
		const [today = '', views = ''] = main.split('<div class="board">');
		const [board = '', rest = ''] = views.split('<div class="table">');
		const [table = '', overview = ''] = rest.split('<div class="overview">');
		for (const part of [board, table, overview])
			expect(opened(part).sort()).toEqual(['1', '4', '5', '6', '7']);
		// Today opens what it shows: what waits on the person, the draft #7 opened, in Done, and the next in the Queue
		expect(opened(today).sort()).toEqual(['1', '4', '5', '7']);
		expect(mat(html, 'queue')).toContain('aria-haspopup="dialog" aria-controls="feature"');
		// the title is still text, never markup
		expect(mat(html, 'pull')).toContain('>Reports &#60;b&#62;</button>');
		// without a reader for the panel, a title opens the drawer but reads no spec or Tickets from the Tracker
		expect(renderPanels(root, view, NO_LINKS, lists)).not.toContain('data-read');
	});

	// Each Feature in its one Standing, by the one rule, over a FakeTracker and mock .factory/ files
	describe('Standings', () => {
		const STANDINGS = ['waiting', 'building', 'pull', 'queue', 'shelf', 'merged'];
		const WORDS: Record<string, string> = {
			waiting: 'Waiting on you',
			pull: 'Pull request',
			queue: 'Queue',
			shelf: 'Shelf'
		};
		const status = () => {
			const file = new StatusFile({
				path: join(root, '.factory', 'status.json'),
				spend: fileSpend(ledgerPath(root)),
				now: () => at,
				pid: 42,
				dailyUsd: 8
			});
			file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
			return file;
		};
		// a minute of the hour before `at`
		const minute = (m: number) => new Date(at.getTime() - (60 - m) * 60_000).toISOString();
		const log = (feature: string, m: number, decision: Decision) =>
			fileLogbook(root).write({ ...decision, at: minute(m), feature });
		const draft = (feature: string, m = 10) =>
			log(feature, m, {
				kind: 'pullOpened',
				url: `https://code.example/pull/${feature}`,
				created: true
			});
		const failed = (feature: string, m = 30) => {
			log(feature, m - 10, { kind: 'buildStarted', by: 'go', branch: 'b', workflow: null });
			log(feature, m, { kind: 'fault', place: 'check', why: 'push refused', passing: false });
		};
		const cards = (html: string, state: string) => mat(html, state).split('<article').slice(1);
		const card = (html: string, state: string, title: string) =>
			cards(html, state).find((c) => c.includes(title)) ?? '';
		// every Mat a Feature's card is on
		const where = (html: string, title: string) =>
			STANDINGS.filter((s) => cards(html, s).some((c) => c.includes(title)));
		const page = async () => panels({ last: await read(shelfTracker()), fault: null });

		it('puts a Feature a Slot holds in Building, even with an open pull request in its Logbook', async () => {
			draft('1');
			status().doing({
				kind: 'building',
				feature: '1',
				title: 'Saved filters',
				ticket: null,
				step: 'feedback',
				round: null,
				rounds: null,
				session: null,
				startedAt: minute(40)
			});
			expect(where(await page(), 'Saved filters')).toEqual(['building']);
		});

		it('puts a Feature with needs info or needs a person in Waiting on you, even with an open pull request', async () => {
			draft('4');
			draft('5');
			const html = await page();
			expect(where(html, 'Audit log')).toEqual(['waiting']);
			expect(where(html, 'SSO')).toEqual(['waiting']);
		});

		it('puts a Feature whose last build failed and that carries no Signal in Waiting on you, saying so', async () => {
			// from its Logbook, and from status.json alone
			failed('6');
			status().happened({ kind: 'failed', feature: '7', title: 'Reports', why: 'check red' });
			const html = await page();
			expect(where(html, 'Old idea')).toEqual(['waiting']);
			expect(where(html, 'Reports')).toEqual(['waiting']);
			expect(card(html, 'waiting', 'Old idea')).toContain('last build failed');
			expect(card(html, 'waiting', 'Old idea')).toContain('<p class="cause">push refused</p>');
			expect(card(html, 'waiting', 'Reports')).toContain('<p class="cause">check red</p>');
			expect(html).toMatch(/your move<\/span> <b data-moves="4">4<\/b>/);
		});

		it('keeps a failed Feature given the Go again in the Queue, with its failure on its card', async () => {
			failed('1');
			const html = await page();
			expect(where(html, 'Saved filters')).toEqual(['queue']);
			expect(card(html, 'queue', 'Saved filters')).toContain('last build failed');
			// a Queue row is not painted as a fault, nor matched by the failed filter
			expect(html).toMatch(
				/<tr data-state="queue"(?![^>]*data-failed)[^>]*data-title="Saved filters"/
			);
		});

		it('puts a paused Feature, which keeps the Go, in the Queue: Paused only while the run is paused, and until when the pause has an end', async () => {
			log('1', 20, { kind: 'buildStarted', by: 'go', branch: 'b', workflow: null });
			log('1', 30, { kind: 'paused', why: 'plan usage limit' });
			const file = status();
			let html = await page();
			expect(where(html, 'Saved filters')).toEqual(['queue']);
			// the pause has lifted, or Nightjar is off: nothing is paused now
			expect(card(html, 'queue', 'Saved filters')).not.toContain('Paused');
			file.doing({ kind: 'paused', why: 'plan usage limit', until: null });
			html = await page();
			expect(card(html, 'queue', 'Saved filters')).toContain('<p class="meta notes">Paused</p>');
			const until = '2026-10-30T12:00:00.000Z';
			file.doing({ kind: 'paused', why: 'plan usage limit', until });
			html = await page();
			expect(where(html, 'Saved filters')).toEqual(['queue']);
			expect(card(html, 'queue', 'Saved filters')).toContain(
				`Paused until <time datetime="${until}">`
			);
		});

		it('puts a Feature whose Logbook shows a draft opened in Pull request, not on the Shelf, its state unknown', async () => {
			draft('7');
			const html = await page();
			expect(where(html, 'Reports')).toEqual(['pull']);
			const pull = card(html, 'pull', 'Reports');
			// the row says the state is unknown, why in its tooltip; how long ago it opened, the time in its tooltip
			expect(pull).toContain(
				'<span class="unsure" title="state unknown: this Code host does not list pull requests">state unknown</span>'
			);
			expect(pull).toContain('href="https://code.example/pull/7"');
			expect(pull).toContain(`data-since="${minute(10)}" data-ago`);
			expect(mat(html, 'shelf')).toContain('<h2>Shelf</h2><i class="tally">1</i>');
			expect(mat(html, 'pull')).toContain('<h2>Pull request</h2><i class="tally">1</i>');
		});

		it('puts a stopped Feature in Pull request when its Logbook shows a draft, else on the Shelf, Stopped by you', async () => {
			log('7', 5, { kind: 'buildStarted', by: 'go', branch: 'b', workflow: null });
			draft('7');
			// a stop the ledger records, and one the Logbook does
			record(ledgerPath(root), {
				at: minute(30),
				repo: 'o/app',
				feature: '7',
				ticket: null,
				branch: 'b',
				step: 'review',
				session: 's',
				costUsd: 1,
				outcome: 'failed: stopped by a person'
			});
			log('6', 20, { kind: 'buildStarted', by: 'go', branch: 'b', workflow: null });
			log('6', 30, { kind: 'thrownAway', branch: null, why: 'stopped by a person' });
			const html = await page();
			expect(where(html, 'Reports')).toEqual(['pull']);
			expect(where(html, 'Old idea')).toEqual(['shelf']);
			expect(card(html, 'pull', 'Reports')).toContain('Stopped by you');
			expect(card(html, 'shelf', 'Old idea')).toContain('Stopped by you');
		});

		// a Feature a run took and never let go of (docs/adr/0024): the Tracker still shows it taken, and no live process holds the run
		describe('a Feature a run took and left unended', () => {
			const SENTENCE = 'Stranded: the next run repairs it, or give the Go again.';
			// the run's process is 4242, which is gone unless `alive` says it is; status.json's is 42
			const took = (feature: string, m: number, pid: number | null = 4242) => {
				log(feature, m, {
					kind: 'buildStarted',
					by: 'go',
					branch: `nightjar/${feature}`,
					workflow: null
				});
				log(feature, m, {
					kind: 'signal',
					signal: 'working',
					on: true,
					...(pid === null ? {} : { pid })
				});
			};
			const tracker = () =>
				shelfTracker()
					.add({ id: '10', title: 'Digest', assignees: ['ann'], signals: ['working'] })
					.add({ id: '11', title: 'Theirs, taken', assignees: ['bob'], signals: ['working'] });
			// the page as `nightjar ui` draws it: the Tracker read told which Features a run left unended
			const strandedPage = async (
				from: ReadingTracker = tracker(),
				alive: (pid: number) => boolean = () => false,
				links: Links = NO_LINKS
			) => {
				const last = await readUpcoming({ tracker: from, person: 'ann' }, () => at, [
					...unendedRuns(root, alive).keys()
				]);
				return renderPanels(root, readFactory(root, { now: () => at, alive }), links, {
					last,
					fault: null
				});
			};

			it('shows a Feature carrying working, which no list holds, in Waiting on you with the sentence and the last thing the run recorded', async () => {
				status();
				took('10', 20);
				log('10', 30, { kind: 'thrownAway', branch: null, why: 'stopped by a person' });
				const html = await strandedPage();
				expect(where(html, 'Digest')).toEqual(['waiting']);
				const digest = card(html, 'waiting', 'Digest');
				expect(digest).toContain(SENTENCE);
				expect(digest).toContain('stopped by a person');
				// the Table and the Overview say the same of it
				const [, rest = ''] = html.split('<div class="table">');
				const [table = '', overview = ''] = rest.split('<div class="overview">');
				expect(table).toMatch(/<tr data-state="waiting"[^>]*data-title="Digest"/);
				expect(table).toContain(`${SENTENCE} Last recorded: stopped by a person`);
				expect(overview).toContain(`${SENTENCE} Last recorded: stopped by a person`);
			});

			it('leads its card with what the run last recorded, and gives the Go on the Tracker as its action, in the drawer too', async () => {
				status();
				took('10', 20);
				log('10', 30, { kind: 'thrownAway', branch: null, why: 'stopped by a person' });
				const links: Links = {
					...NO_LINKS,
					tracker: 'GitHub',
					issue: (id) => `https://github.com/o/app/issues/${id}`
				};
				const html = await strandedPage(tracker(), () => false, links);
				const digest = card(html, 'waiting', 'Digest');
				expect(digest).toContain('<p class="cause">Last recorded: stopped by a person</p>');
				const go =
					'<a class="act ext go" href="https://github.com/o/app/issues/10" target="_blank" rel="noreferrer noopener" aria-label="Give the Go on GitHub: #10" data-place="tracker">Give the Go on GitHub</a>';
				expect(digest).toContain(go);
				expect(digest).not.toContain('>Answer</a>');
				const drawer =
					html.split('<div data-drawer="10">')[1]?.split('<section class="where">')[0] ?? '';
				// its Go is a button there, so it says only what the button does not
				expect(drawer).toContain('Stranded</b>');
				expect(drawer).toContain('The next run repairs it by itself.');
				expect(drawer).toContain('Last recorded: stopped by a person');
				expect(drawer).toContain(go);
			});

			it('shows it only once the Tracker was read of it, and never a Feature of another person or one whose run ended', async () => {
				status();
				took('10', 20);
				took('11', 20);
				took('1', 20);
				log('1', 25, { kind: 'signal', signal: 'working', on: false });
				// a read that was not told of #10 has nothing of it from the Tracker: it is not shown
				const unasked = panels({ last: await read(tracker()), fault: null });
				expect(where(unasked, 'Digest')).toEqual([]);
				const html = await strandedPage();
				expect(where(html, 'Digest')).toEqual(['waiting']);
				expect(html).not.toContain('Theirs, taken');
				// #1 let go of its Feature: it is in the Queue it has the Go in, as before
				expect(where(html, 'Saved filters')).toEqual(['queue']);
			});

			it('takes the process from status.json when the start names none', async () => {
				status();
				took('10', 20, null);
				// status.json names process 42, which is alive: the run goes on
				expect(where(await strandedPage(tracker(), (pid) => pid === 42), 'Digest')).toEqual([]);
				expect(where(await strandedPage(tracker(), () => false), 'Digest')).toEqual(['waiting']);
			});

			it('leaves a Feature whose run is alive building, and never Stranded', async () => {
				took('10', 20);
				status().doing({
					kind: 'building',
					feature: '10',
					title: 'Digest',
					ticket: null,
					step: 'build',
					round: null,
					rounds: null,
					session: null,
					startedAt: minute(20)
				});
				const html = await strandedPage(tracker(), (pid) => pid === 42 || pid === 4242);
				expect(where(html, 'Digest')).toEqual(['building']);
				expect(html).not.toContain(SENTENCE);
			});

			it('puts one on the Shelf, or with a draft in its Logbook, in Waiting on you', async () => {
				status();
				// #6 is on the Shelf with no Signal; #7's Logbook shows a draft
				took('6', 20);
				took('7', 20);
				draft('7', 25);
				const html = await strandedPage();
				expect(where(html, 'Old idea')).toEqual(['waiting']);
				expect(where(html, 'Reports')).toEqual(['waiting']);
				expect(card(html, 'waiting', 'Old idea')).toContain(SENTENCE);
			});

			it("shows a Stranded Feature's open draft facts on its Board card and its row in Your move, as a Pull request card does", async () => {
				status();
				took('7', 20);
				draft('7', 25);
				const code: PullsView = {
					known: { reader: 'full', fault: null },
					now: at,
					cache: {
						readAt: at.toISOString(),
						open: [
							{
								url: 'https://code.example/pull/7',
								id: 7,
								feature: '7',
								mine: true,
								draft: true,
								conflict: true
							}
						],
						unsettled: [],
						settled: {}
					}
				};
				const last = await readUpcoming({ tracker: tracker(), person: 'ann' }, () => at, [
					...unendedRuns(root, () => false).keys()
				]);
				const html = renderPanels(
					root,
					readFactory(root, { now: () => at, alive: () => false }),
					NO_LINKS,
					{ last, fault: null },
					false,
					undefined,
					code
				);
				const reports = card(html, 'waiting', 'Reports');
				expect(reports).toContain(SENTENCE);
				expect(reports).toMatch(
					/<p class="meta facts"><span class="pf cf">[^]*?<\/svg>conflict<\/span> <span class="kind"><i class="prk draft"><\/i>draft<\/span><\/p>/
				);
				const yours = html.split('data-band="yours"')[1]?.split('data-band=')[0] ?? '';
				expect(yours).toContain(
					'conflict</span> <span class="kind"><i class="prk draft"></i>draft</span>'
				);
			});

			it('says a Stranded Feature known only from a Logbook has its state not read yet, and one with no pull request says nothing of one', async () => {
				status();
				took('6', 20);
				took('7', 20);
				draft('7', 25);
				const html = await strandedPage();
				expect(card(html, 'waiting', 'Reports')).toContain('its state is not read yet');
				const old = card(html, 'waiting', 'Old idea');
				expect(old).not.toContain('not read yet');
				expect(old).not.toContain('class="meta facts"');
			});

			it('leaves a Feature handed back, or one with the Go, where it stands', async () => {
				status();
				// #4 needs info and #1 has the Go: neither is Stranded, though a run of each began
				took('4', 20);
				took('1', 20);
				const html = await strandedPage();
				expect(where(html, 'Audit log')).toEqual(['waiting']);
				expect(where(html, 'Saved filters')).toEqual(['queue']);
				expect(html).not.toContain(SENTENCE);
			});

			it("reads the Feature's Status note when it carries no Signal: Building is Stranded, the note a run's end wrote is not", async () => {
				status();
				took('6', 20);
				took('7', 20);
				const from = tracker();
				const note = (state: 'building' | 'pull') =>
					statusNoteText({
						state,
						sentence: 'x',
						tickets: [],
						pull: null,
						next: null,
						earlier: [],
						logbook: { feature: '6', session: null }
					});
				await from.statusNote('6', note('building'));
				await from.statusNote('7', note('pull'));
				const html = await strandedPage(from);
				expect(where(html, 'Old idea')).toEqual(['waiting']);
				expect(where(html, 'Reports')).toEqual(['shelf']);
			});

			it("says on the Feature's own page that it waits on the person, and why", async () => {
				status();
				took('10', 20);
				log('10', 25, { kind: 'setup', command: 'npm ci', ok: true });
				const alive = () => false;
				const last = await readUpcoming({ tracker: tracker(), person: 'ann' }, () => at, [
					...unendedRuns(root, alive).keys()
				]);
				const html = logbookMain(
					readLogbook(root, '10'),
					readFactory(root, { now: () => at, alive }),
					NO_LINKS,
					undefined,
					{ last, fault: null }
				);
				const box = html.slice(0, html.indexOf('<div class="lb-body">'));
				expect(box).toContain('Waiting on you</h2>');
				expect(box).toContain(
					`<p class="lb-why">${SENTENCE} Last recorded: it ran the setup command <code>npm ci</code></p>`
				);
				// a Feature that is not Stranded has no such line
				const calm = logbookMain(
					readLogbook(root, '10'),
					readFactory(root, { now: () => at, alive }),
					NO_LINKS,
					undefined,
					{ last: await read(tracker()), fault: null }
				);
				expect(calm).not.toContain(SENTENCE);
			});

			it('writes nothing to the Tracker', async () => {
				status();
				took('10', 20);
				const from = tracker();
				const before = structuredClone([...from.items.values()]);
				await strandedPage(from);
				expect([...from.items.values()]).toEqual(before);
			});

			it('keeps a stopped build on the Board, in Waiting on you, though status.json still says it was building', async () => {
				took('10', 20);
				status().doing({
					kind: 'building',
					feature: '10',
					title: 'Digest',
					ticket: null,
					step: 'build',
					round: null,
					rounds: null,
					session: null,
					startedAt: minute(20)
				});
				const html = await strandedPage(tracker(), () => false);
				expect(where(html, 'Digest')).toEqual(['waiting']);
				expect(card(html, 'waiting', 'Digest')).toContain(SENTENCE);
			});
		});

		it('shows each Feature in one Mat, the same Standing in the Table and the Overview, Merged unknown, and no Completed', async () => {
			draft('7');
			failed('6');
			draft('5');
			const html = await page();
			const [board = '', rest = ''] = html.split('<div class="table">');
			const [table = '', overview = ''] = rest.split('<div class="overview">');
			expect(mat(html, 'merged')).toContain('not available from this Code host');
			expect(html).not.toContain('Completed</h2>');
			expect(board).not.toContain('data-state="completed"');
			const titles = ['Saved filters', 'Audit log', 'SSO', 'Old idea', 'Reports &#60;b&#62;'];
			for (const title of titles) {
				const mats = where(html, title);
				expect(mats).toHaveLength(1);
				const row = new RegExp(`<tr data-state="([a-z]+)"[^>]*data-title="${title}"`);
				expect(row.exec(table)?.[1]).toBe(mats[0]);
			}
			for (const s of ['waiting', 'pull', 'queue', 'shelf']) {
				const n = String(cards(html, s).length);
				expect(mat(html, s)).toContain(`<i class="tally">${n}</i>`);
				const head = `<section id="${s}" data-list="${WORDS[s] ?? s}"><h2>${WORDS[s] ?? s} <i class="tally">${n}</i>`;
				expect(overview).toContain(head);
			}
		});
	});
});

describe('readFeature and the Blocking Features', () => {
	// Feature #1's Ticket #2 waits on #11, a Ticket of Feature #10, whose draft is open
	const world = async () => {
		const tracker = new FakeTracker('ann')
			.add({ id: '11', title: 'Their Ticket' })
			.add({ id: '10', title: 'Other Feature', signals: ['go'], children: ['11'] })
			.add({ id: '2', title: 'Ours', signals: ['ready'], blockedBy: ['11'] })
			.add({ id: '1', title: 'Our Feature', assignees: ['ann'], children: ['2'] });
		const codeHost = new FakeCodeHost();
		const pull = await codeHost.createDraft({
			title: 'Other Feature',
			head: branchFor('10', 'Other Feature'),
			base: 'main',
			body: 'Built.'
		});
		return { tracker, codeHost, pull };
	};

	it('names each waiting Ticket’s Blocking Feature and its pull request, and the check’s fault too', async () => {
		const { tracker, codeHost, pull } = await world();
		const detail = await readFeature(tracker, '1', [], { tracker, codeHost });
		expect(detail.blocking).toEqual([
			{
				ticket: { id: '2', title: 'Ours' },
				blocker: '11',
				feature: { id: '10', title: 'Other Feature' },
				pull: { reference: `#${String(pull.id)}`, url: pull.url },
				state: 'draft'
			}
		]);
		expect(detail.checks.tickets.get('2')?.join(' ')).toContain('Feature #10');
	});

	it('reads none without a Tracker and Code host to read them through', async () => {
		const { tracker } = await world();
		const detail = await readFeature(tracker, '1', []);
		expect(detail.blocking).toEqual([]);
		expect(detail.checks.tickets.get('2')?.join(' ')).toContain('It is blocked by #11');
	});
});
