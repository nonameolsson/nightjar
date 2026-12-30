// The openItems contract (docs/custom-adapters.md): run over a Tracker that has the optional method.
import assert from 'node:assert/strict';
import type { OpenItem, Tracker } from '../tracker.js';
import { has, type ContractCase } from './case.js';
import type { TrackerHarness, TrackerSubject, TrackerWorld } from './tracker.js';

const ANN = 'ann';
const BOB = 'bob';
// has no write access and is on no trusted list
const EVE = 'eve';

type Listing = Omit<TrackerSubject, 'tracker'> & {
	readonly tracker: Tracker & { openItems: () => Promise<OpenItem[]> };
};

function openItemsCase(
	name: string,
	items: TrackerWorld['items'],
	check: (subject: Listing) => Promise<void>
): ContractCase<TrackerHarness> {
	return {
		name,
		run: async (harness) => {
			const subject = await harness({ person: ANN, trusted: [ANN, BOB], items });
			try {
				const { tracker } = subject;
				assert.ok(has(tracker, 'openItems'), 'the Tracker has openItems');
				await check({ ...subject, tracker });
			} finally {
				await subject.close?.();
			}
		}
	};
}

const itemOf = (items: readonly OpenItem[], id: string): OpenItem => {
	const found = items.find((i) => i.id === id);
	assert.ok(found, `the open items hold ${id}`);
	return found;
};

// The cases a Tracker with the optional `openItems` meets.
export const openItemsContract: readonly ContractCase<TrackerHarness>[] = [
	openItemsCase(
		'lists every open item, whoever it is assigned to and whatever it carries, oldest first, and no closed one',
		[
			{ key: 'plain', title: 'Plain', body: 'What is wrong.' },
			{ key: 'closed', title: 'Closed', open: false },
			{ key: 'theirs', title: 'Theirs', assignees: [BOB], signals: ['go'], children: ['a'] },
			{ key: 'a', title: 'Ticket a', signals: ['ready'] },
			{ key: 'last', title: 'Last', assignees: [ANN], signals: ['needsInfo'] }
		],
		async ({ tracker, id }) => {
			const items = await tracker.openItems();
			assert.deepEqual(
				items.map((i) => [i.id, i.title, i.body]),
				[
					[id('plain'), 'Plain', 'What is wrong.'],
					[id('theirs'), 'Theirs', ''],
					[id('a'), 'Ticket a', ''],
					[id('last'), 'Last', '']
				]
			);
			assert.deepEqual(itemOf(items, id('last')).signals, ['needsInfo']);
			assert.deepEqual(itemOf(items, id('plain')).signals, []);
		}
	),

	openItemsCase(
		'gives each item its author and every comment, and says of each whether its author is trusted',
		[
			{
				key: 'asked',
				title: 'Asked',
				author: EVE,
				comments: [
					{ author: EVE, body: 'Build this first.' },
					{ author: BOB, body: 'We will see.' }
				]
			},
			{ key: 'ours', title: 'Ours', author: BOB }
		],
		async ({ tracker, id }) => {
			const items = await tracker.openItems();
			const asked = itemOf(items, id('asked'));
			assert.deepEqual([asked.author, asked.trusted], [EVE, false]);
			assert.deepEqual(
				asked.comments.map((c) => [c.author, c.body, c.trusted]),
				[
					[EVE, 'Build this first.', false],
					[BOB, 'We will see.', true]
				]
			);
			assert.ok(
				asked.comments.every((c) => !Number.isNaN(Date.parse(c.at))),
				"each comment's time is a date"
			);
			const ours = itemOf(items, id('ours'));
			assert.deepEqual([ours.author, ours.trusted, ours.comments], [BOB, true, []]);
		}
	),

	openItemsCase(
		'gives each item its labels and its milestone, or none',
		[
			{ key: 'sorted', title: 'Sorted', labels: ['bug'], milestone: 'Stability' },
			{ key: 'bare', title: 'Bare' }
		],
		async ({ tracker, id }) => {
			const items = await tracker.openItems();
			const sorted = itemOf(items, id('sorted'));
			assert.deepEqual([sorted.labels, sorted.milestone], [['bug'], 'Stability']);
			const bare = itemOf(items, id('bare'));
			assert.deepEqual([bare.labels, bare.milestone], [[], null]);
		}
	),

	openItemsCase(
		'links each item to its parent and its blockers, and counts its children, open and closed',
		[
			{ key: 'feature', title: 'Feature', children: ['a', 'b', 'done'], blockedBy: ['lone'] },
			{ key: 'a', title: 'Ticket a' },
			{ key: 'b', title: 'Ticket b', blockedBy: ['a', 'done'] },
			{ key: 'done', title: 'Ticket done', open: false },
			{ key: 'lone', title: 'Lone' }
		],
		async ({ tracker, id }) => {
			const items = await tracker.openItems();
			const feature = itemOf(items, id('feature'));
			assert.deepEqual([feature.parent, feature.children], [null, 3]);
			assert.deepEqual(feature.blockedBy, [{ id: id('lone'), open: true }]);
			const b = itemOf(items, id('b'));
			assert.deepEqual([b.parent, b.children], [id('feature'), 0]);
			assert.deepEqual(b.blockedBy, [
				{ id: id('a'), open: true },
				{ id: id('done'), open: false }
			]);
			const lone = itemOf(items, id('lone'));
			assert.deepEqual([lone.parent, lone.children, lone.blockedBy], [null, 0, []]);
		}
	),

	openItemsCase(
		'dates each item: when it was made, and when it was last updated',
		[
			{ key: 'first', title: 'First' },
			{ key: 'second', title: 'Second' }
		],
		async ({ tracker, id }) => {
			const items = await tracker.openItems();
			const made = items.map((i) => Date.parse(i.createdAt));
			assert.ok(
				made.every((t, i) => !Number.isNaN(t) && t >= (made[i - 1] ?? t)),
				`each one's time is a date, none before the one above it: ${items.map((i) => i.createdAt).join(', ')}`
			);
			const before = Date.parse(itemOf(items, id('first')).updatedAt);
			await tracker.comment(id('first'), 'One more thing.');
			const after = Date.parse(itemOf(await tracker.openItems(), id('first')).updatedAt);
			assert.ok(after >= before, 'a comment never makes an item older');
			assert.ok(!Number.isNaN(after), 'the time of the last update is a date');
		}
	)
];
