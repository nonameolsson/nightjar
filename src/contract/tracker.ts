// The Tracker contract (docs/adr/0001): what every Tracker Adapter must do, fake, built in or a repo's own.
import assert from 'node:assert/strict';
import { SIGNALS, type Signal } from '../signals.js';
import type { ItemId, Tracker } from '../tracker.js';
import type { ContractCase } from './case.js';

// A comment on an item of a `TrackerWorld`.
export interface WorldComment {
	readonly author: string;
	readonly body: string;
}

// An item of a `TrackerWorld`, by the key the world names it with: a harness makes it on the Tracker and gives it its own id.
export interface WorldItem {
	// how the world names the item; the harness gives it its id
	readonly key: string;
	readonly title: string;
	// none means an empty body
	readonly body?: string;
	// open unless false
	readonly open?: boolean;
	readonly assignees?: readonly string[];
	readonly signals?: readonly Signal[];
	// its Tickets by key, in its own child order
	readonly children?: readonly string[];
	// the items that block it, by key
	readonly blockedBy?: readonly string[];
	// oldest first
	readonly comments?: readonly WorldComment[];
	// who made it; the signed-in person when left out. Only a harness of a Tracker with `openItems` need set it, and the two below
	readonly author?: string;
	// labels that are no Signal
	readonly labels?: readonly string[];
	readonly milestone?: string;
}

// What a Tracker holds when a contract case starts: the signed-in person, whom the Tracker trusts, and its items.
export interface TrackerWorld {
	// the signed-in person
	readonly person: string;
	// the people the Tracker trusts by its own default (on GitHub, those with write access)
	readonly trusted: readonly string[];
	// in the order they were made
	readonly items: readonly WorldItem[];
}

// A Tracker under test, made by a `TrackerHarness` to hold a world, with the id it gave each of the world's items.
export interface TrackerSubject {
	readonly tracker: Tracker;
	// the id the Tracker gave the world's item `key`
	readonly id: (key: string) => ItemId;
	// called after the case, pass or fail
	readonly close?: () => Promise<void>;
}

// Makes a Tracker that holds `world` and nothing else.
export type TrackerHarness = (world: TrackerWorld) => Promise<TrackerSubject>;

const ANN = 'ann';

function given(world: Partial<TrackerWorld>): TrackerWorld {
	return { person: ANN, trusted: [ANN], items: [], ...world };
}

function trackerCase(
	name: string,
	world: TrackerWorld,
	check: (subject: TrackerSubject) => Promise<void>
): ContractCase<TrackerHarness> {
	return {
		name,
		run: async (harness) => {
			const subject = await harness(world);
			try {
				await check(subject);
			} finally {
				await subject.close?.();
			}
		}
	};
}

// The cases every Tracker meets, fake, built in or a repo's own (docs/adr/0001). `nightjar contract` runs them over a module's harness.
export const trackerContract: readonly ContractCase<TrackerHarness>[] = [
	trackerCase('names the signed-in person', given({ person: 'ann' }), async ({ tracker }) => {
		assert.equal(await tracker.me(), 'ann');
	}),

	trackerCase(
		'gives, when it has an account, the signed-in name that `me` gives and an id that is a string or null',
		given({ person: 'ann' }),
		async ({ tracker }) => {
			if (tracker.account === undefined) return;
			const account = await tracker.account();
			assert.equal(account.name, await tracker.me());
			assert.ok(
				account.id === null || (typeof account.id === 'string' && account.id !== ''),
				`the id is a string or null: ${String(account.id)}`
			);
		}
	),

	trackerCase(
		'lists the open Features assigned to a person that carry the Go, oldest first',
		given({
			items: [
				{ key: 'first', title: 'First', assignees: [ANN], signals: ['go'], children: ['a'] },
				{ key: 'theirs', title: 'Theirs', assignees: ['bob'], signals: ['go'], children: ['b'] },
				{ key: 'no-go', title: 'No Go', assignees: [ANN], signals: ['ready'], children: ['c'] },
				{
					key: 'closed',
					title: 'Closed',
					open: false,
					assignees: [ANN],
					signals: ['go'],
					children: ['d']
				},
				// one assignee each, as an Azure DevOps work item has
				{
					key: 'second',
					title: 'Second',
					body: 'The spec.',
					assignees: [ANN],
					signals: ['go'],
					children: ['e']
				},
				...['a', 'b', 'c', 'd', 'e'].map((key) => ({ key, title: `Ticket ${key}` }))
			]
		}),
		async ({ tracker, id }) => {
			assert.deepEqual(await tracker.assignedFeatures(ANN), [
				{ id: id('first'), title: 'First', body: '' },
				{ id: id('second'), title: 'Second', body: 'The spec.' }
			]);
			assert.deepEqual(
				(await tracker.assignedFeatures('bob')).map((f) => f.id),
				[id('theirs')]
			);
		}
	),

	trackerCase(
		'reads a Feature with its title and body',
		given({
			items: [
				{ key: 'spec', title: 'A spec', body: 'What to build.\n\n- [ ] it works', children: ['a'] },
				{ key: 'bare', title: 'No body', children: ['a'] },
				{ key: 'a', title: 'Ticket a' }
			]
		}),
		async ({ tracker, id }) => {
			assert.deepEqual(await tracker.feature(id('spec')), {
				id: id('spec'),
				title: 'A spec',
				body: 'What to build.\n\n- [ ] it works'
			});
			assert.deepEqual(await tracker.feature(id('bare')), {
				id: id('bare'),
				title: 'No body',
				body: ''
			});
		}
	),

	trackerCase(
		'says who a Feature is assigned to and which Signals it carries',
		given({
			items: [
				{ key: 'mine', title: 'Mine', assignees: [ANN], signals: ['go'], children: ['a'] },
				{ key: 'theirs', title: 'Theirs', assignees: ['bob'], children: ['a'] },
				{ key: 'nobody', title: 'Nobody', signals: ['working'], children: ['a'] },
				{ key: 'a', title: 'Ticket a' }
			]
		}),
		async ({ tracker, id }) => {
			assert.deepEqual(await tracker.standing(id('mine')), {
				assignees: [ANN],
				signals: ['go']
			});
			assert.deepEqual(await tracker.standing(id('theirs')), { assignees: ['bob'], signals: [] });
			assert.deepEqual(await tracker.standing(id('nobody')), {
				assignees: [],
				signals: ['working']
			});
		}
	),

	trackerCase(
		"reads a Feature's Tickets in its own child order, open or closed, with their Signals",
		given({
			items: [
				{ key: 'feature', title: 'Feature', children: ['c', 'a', 'b'] },
				{ key: 'a', title: 'Ticket a', body: 'Build a.', open: false },
				{ key: 'b', title: 'Ticket b', signals: ['ready'] },
				{ key: 'c', title: 'Ticket c', body: '**Model:** opus', signals: ['needsInfo'] },
				{ key: 'other', title: 'Another Feature', children: ['d'] },
				{ key: 'd', title: 'Ticket d' }
			]
		}),
		async ({ tracker, id }) => {
			assert.deepEqual(await tracker.tickets(id('feature')), [
				{
					id: id('c'),
					title: 'Ticket c',
					body: '**Model:** opus',
					open: true,
					signals: ['needsInfo'],
					blockedBy: []
				},
				{
					id: id('a'),
					title: 'Ticket a',
					body: 'Build a.',
					open: false,
					signals: [],
					blockedBy: []
				},
				{ id: id('b'), title: 'Ticket b', body: '', open: true, signals: ['ready'], blockedBy: [] }
			]);
		}
	),

	trackerCase(
		'gives each Ticket the items that block it, open or closed, in this Feature or another',
		given({
			items: [
				{ key: 'feature', title: 'Feature', children: ['a', 'b', 'c'] },
				{ key: 'a', title: 'Ticket a' },
				{ key: 'b', title: 'Ticket b', blockedBy: ['a'] },
				{ key: 'c', title: 'Ticket c', blockedBy: ['elsewhere', 'a'] },
				{ key: 'other', title: 'Another Feature', children: ['elsewhere'] },
				{ key: 'elsewhere', title: 'Ticket elsewhere', open: false }
			]
		}),
		async ({ tracker, id }) => {
			const tickets = await tracker.tickets(id('feature'));
			assert.deepEqual(
				tickets.map((t) => ({
					id: t.id,
					blockedBy: [...t.blockedBy].sort((x, y) => x.id.localeCompare(y.id))
				})),
				[
					{ id: id('a'), blockedBy: [] },
					{ id: id('b'), blockedBy: [{ id: id('a'), open: true }] },
					{
						id: id('c'),
						blockedBy: [
							{ id: id('a'), open: true },
							{ id: id('elsewhere'), open: false }
						].sort((x, y) => x.id.localeCompare(y.id))
					}
				]
			);
		}
	),

	trackerCase(
		'reads the comments on a Feature or Ticket oldest first, each trusted only if its author is',
		given({
			trusted: [ANN, 'cat'],
			items: [
				{
					key: 'feature',
					title: 'Feature',
					children: ['a', 'b'],
					comments: [
						{ author: ANN, body: 'First' },
						{ author: 'bob', body: 'Second' },
						{ author: 'cat', body: 'Third' },
						{ author: ANN, body: 'Fourth' }
					]
				},
				{ key: 'a', title: 'Ticket a', comments: [{ author: 'bob', body: 'Do it my way.' }] },
				{ key: 'b', title: 'Ticket b' }
			]
		}),
		async ({ tracker, id }) => {
			const onFeature = await tracker.comments(id('feature'));
			assert.deepEqual(
				onFeature.map((c) => [c.author, c.body, c.trusted]),
				[
					[ANN, 'First', true],
					['bob', 'Second', false],
					['cat', 'Third', true],
					[ANN, 'Fourth', true]
				]
			);
			const times = onFeature.map((c) => Date.parse(c.at));
			assert.ok(
				times.every((t, i) => !Number.isNaN(t) && t >= (times[i - 1] ?? t)),
				`each comment's time is a date, none before the one above it: ${onFeature.map((c) => c.at).join(', ')}`
			);
			assert.deepEqual(
				(await tracker.comments(id('a'))).map((c) => [c.author, c.body, c.trusted]),
				[['bob', 'Do it my way.', false]]
			);
			assert.deepEqual(await tracker.comments(id('b')), []);
		}
	),

	trackerCase(
		'adds each Signal to a Ticket as a mark of its own',
		given({
			items: [
				{ key: 'feature', title: 'Feature', children: [...SIGNALS] },
				...SIGNALS.map((s) => ({ key: s, title: `Ticket ${s}` }))
			]
		}),
		async ({ tracker, id }) => {
			for (const s of SIGNALS) await tracker.addSignal(id(s), s);
			assert.deepEqual(
				(await tracker.tickets(id('feature'))).map((t) => t.signals),
				SIGNALS.map((s) => [s])
			);
		}
	),

	trackerCase(
		'keeps a Signal added twice once, takes one off, and takes off one the item lacks without a fault',
		given({
			items: [
				{ key: 'feature', title: 'Feature', children: ['a'] },
				{ key: 'a', title: 'Ticket a', signals: ['ready'] }
			]
		}),
		async ({ tracker, id }) => {
			const signals = async () =>
				[...((await tracker.tickets(id('feature')))[0]?.signals ?? [])].sort();
			await tracker.addSignal(id('a'), 'working');
			await tracker.addSignal(id('a'), 'working');
			assert.deepEqual(await signals(), ['ready', 'working']);
			await tracker.removeSignal(id('a'), 'ready');
			assert.deepEqual(await signals(), ['working']);
			await tracker.removeSignal(id('a'), 'needsInfo');
			assert.deepEqual(await signals(), ['working']);
		}
	),

	trackerCase(
		'gives a Feature the Go and takes it off again',
		given({
			items: [
				{ key: 'feature', title: 'Feature', assignees: [ANN], children: ['a'] },
				{ key: 'a', title: 'Ticket a' }
			]
		}),
		async ({ tracker, id }) => {
			const listed = async () => (await tracker.assignedFeatures(ANN)).map((f) => f.id);
			assert.deepEqual(await listed(), []);
			await tracker.addSignal(id('feature'), 'go');
			assert.deepEqual(await listed(), [id('feature')]);
			await tracker.removeSignal(id('feature'), 'go');
			assert.deepEqual(await listed(), []);
		}
	),

	trackerCase(
		'comments as the signed-in person, below the comments already there, with the body unchanged',
		given({
			items: [
				{ key: 'feature', title: 'Feature', children: ['a'] },
				{ key: 'a', title: 'Ticket a', comments: [{ author: 'bob', body: 'Before.' }] }
			]
		}),
		async ({ tracker, id }) => {
			const body = 'Two questions:\n\n1. "Which" one?\n2. `$(rm -rf /)` @here & <b>this</b>';
			await tracker.comment(id('a'), body);
			await tracker.comment(id('feature'), 'Built nothing.');
			const me = await tracker.me();
			assert.deepEqual(
				(await tracker.comments(id('a'))).map((c) => [c.author, c.body, c.trusted]),
				[
					['bob', 'Before.', false],
					[me, body, true]
				]
			);
			assert.deepEqual(
				(await tracker.comments(id('feature'))).map((c) => [c.author, c.body]),
				[[me, 'Built nothing.']]
			);
		}
	),

	trackerCase(
		'gives each Ticket a reference of its own that names its id, for the Code host to place',
		given({
			items: [
				{ key: 'feature', title: 'Feature', children: ['a', 'b'] },
				{ key: 'a', title: 'Ticket a' },
				{ key: 'b', title: 'Ticket b' }
			]
		}),
		({ tracker, id }) => {
			const a = tracker.reference(id('a'));
			const b = tracker.reference(id('b'));
			assert.equal(a.id, id('a'));
			assert.equal(b.id, id('b'));
			assert.ok(a.text.includes(id('a')), `${a.text} names ${id('a')}`);
			assert.notEqual(a.text, b.text);
			assert.deepEqual(tracker.reference(id('a')), a);
			return Promise.resolve();
		}
	),

	trackerCase(
		'lists an issue with no sub-issues as a lone issue, or, when it cannot tell, lists nothing for it',
		given({
			items: [
				{ key: 'lone', title: 'Lone', body: 'Do it.', assignees: [ANN], signals: ['go'] },
				{ key: 'ready', title: 'Ready', assignees: [ANN], signals: ['go', 'ready'] },
				{ key: 'feature', title: 'Feature', children: ['owned', 'a'] },
				// a Ticket of a Feature belongs to it: it never builds alone
				{ key: 'owned', title: 'Owned', assignees: [ANN], signals: ['go'] },
				{ key: 'a', title: 'Ticket a' },
				// a Feature whose sub-issues are all closed is no lone issue
				{
					key: 'emptied',
					title: 'Emptied',
					assignees: [ANN],
					signals: ['go'],
					children: ['done']
				},
				{ key: 'done', title: 'Done', open: false },
				{ key: 'no-go', title: 'No Go', assignees: [ANN] },
				{ key: 'theirs', title: 'Theirs', assignees: ['bob'], signals: ['go'] }
			]
		}),
		async ({ tracker, id }) => {
			const listed = await tracker.assignedFeatures(ANN);
			if (tracker.loneIssues !== true) {
				assert.deepEqual(
					listed.map((f) => f.id),
					[id('emptied')]
				);
				return;
			}
			assert.deepEqual(listed, [
				{ id: id('lone'), title: 'Lone', body: 'Do it.', lone: true },
				{ id: id('ready'), title: 'Ready', body: '', lone: true },
				{ id: id('emptied'), title: 'Emptied', body: '' }
			]);
			assert.deepEqual(await tracker.feature(id('lone')), listed[0]);
			assert.deepEqual(await tracker.feature(id('emptied')), listed[2]);
		}
	),

	trackerCase(
		"reads a lone issue's one Ticket, itself, ready with or without the ready Signal, with its blockers",
		given({
			items: [
				{
					key: 'lone',
					title: 'Lone',
					body: 'Do it.\n\n**Model:** opus',
					assignees: [ANN],
					signals: ['go'],
					blockedBy: ['open', 'closed']
				},
				{ key: 'ready', title: 'Ready', signals: ['go', 'ready'] },
				{ key: 'open', title: 'Open blocker' },
				{ key: 'closed', title: 'Closed blocker', open: false }
			]
		}),
		async ({ tracker, id }) => {
			if (tracker.loneIssues !== true) return;
			assert.deepEqual(await tracker.tickets(id('lone')), [
				{
					id: id('lone'),
					title: 'Lone',
					body: 'Do it.\n\n**Model:** opus',
					open: true,
					signals: ['go', 'ready'],
					blockedBy: [
						{ id: id('open'), open: true },
						{ id: id('closed'), open: false }
					]
				}
			]);
			assert.deepEqual(
				(await tracker.tickets(id('ready')))[0]?.signals,
				['go', 'ready'],
				'the ready Signal is not added twice'
			);
		}
	),

	trackerCase(
		'names the parent of a lone issue that is a sub-issue, and of nothing else',
		given({
			items: [
				{ key: 'feature', title: 'Feature', assignees: [ANN], signals: ['go'], children: ['a'] },
				{ key: 'a', title: 'Ticket a', assignees: [ANN], signals: ['go'] },
				{ key: 'lone', title: 'Lone', assignees: [ANN], signals: ['go'] }
			]
		}),
		async ({ tracker, id }) => {
			if (tracker.loneIssues !== true) return;
			assert.deepEqual(await tracker.standing(id('a')), {
				assignees: [ANN],
				signals: ['go'],
				parent: id('feature')
			});
			assert.deepEqual(await tracker.standing(id('feature')), {
				assignees: [ANN],
				signals: ['go']
			});
			assert.deepEqual(await tracker.standing(id('lone')), {
				assignees: [ANN],
				signals: ['go']
			});
		}
	),

	trackerCase(
		'names, when it can, the Feature that owns an item: its parent, itself for a Feature, and none for an item with neither',
		given({
			items: [
				{ key: 'feature', title: 'Feature', body: 'The spec.', children: ['a', 'b'] },
				{ key: 'a', title: 'Ticket a' },
				{ key: 'b', title: 'Ticket b', open: false },
				{ key: 'alone', title: 'No parent, no Tickets' }
			]
		}),
		async ({ tracker, id }) => {
			if (tracker.featureOf === undefined) return;
			const owner = async (key: string) => {
				const found = await tracker.featureOf?.(id(key));
				return found === null || found === undefined
					? null
					: { id: found.id, title: found.title, body: found.body };
			};
			const feature = { id: id('feature'), title: 'Feature', body: 'The spec.' };
			assert.deepEqual(await owner('a'), feature);
			assert.deepEqual(await owner('b'), feature, 'a closed Ticket has its Feature too');
			assert.deepEqual(await owner('feature'), feature);
			assert.equal(await owner('alone'), null);
		}
	)
];
