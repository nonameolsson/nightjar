// The closeItem contract (docs/custom-adapters.md, docs/adr/1658): run over a Tracker that has the optional method.
import assert from 'node:assert/strict';
import type { ClosedAs, ItemId, Tracker } from '../tracker.js';
import { has, type ContractCase } from './case.js';
import type { TrackerHarness, TrackerSubject, TrackerWorld } from './tracker.js';

const ANN = 'ann';

type Closing = Omit<TrackerSubject, 'tracker'> & {
	readonly tracker: Tracker & { closeItem: (id: ItemId, as: ClosedAs) => Promise<void> };
};

function closeItemCase(
	name: string,
	items: TrackerWorld['items'],
	check: (subject: Closing) => Promise<void>
): ContractCase<TrackerHarness> {
	return {
		name,
		run: async (harness) => {
			const subject = await harness({ person: ANN, trusted: [ANN], items });
			try {
				const { tracker } = subject;
				assert.ok(has(tracker, 'closeItem'), 'the Tracker has closeItem');
				await check({ ...subject, tracker });
			} finally {
				await subject.close?.();
			}
		}
	};
}

// two open Features with a Ticket each, one of them nobody's, so an item is closed whoever has it
const WORLD: TrackerWorld['items'] = [
	{ key: 'one', title: 'One', children: ['a'] },
	{ key: 'a', title: 'Ticket a' },
	{ key: 'two', title: 'Two', assignees: [ANN], signals: ['go'], children: ['b'] },
	{ key: 'b', title: 'Ticket b' }
];

const closed = async (tracker: Tracker, id: ItemId): Promise<boolean> =>
	(await tracker.standing(id)).closed === true;

// The cases a Tracker with the optional `closeItem` meets.
export const closeItemContract: readonly ContractCase<TrackerHarness>[] = [
	closeItemCase(
		'closes an item as done, and leaves every other item open',
		WORLD,
		async ({ tracker, id }) => {
			assert.equal(await closed(tracker, id('one')), false);
			await tracker.closeItem(id('one'), 'done');
			assert.equal(await closed(tracker, id('one')), true);
			assert.equal(await closed(tracker, id('two')), false);
		}
	),

	closeItemCase(
		'closes an item as not planned, one with the Go too',
		WORLD,
		async ({ tracker, id }) => {
			await tracker.closeItem(id('two'), 'not planned');
			assert.equal(await closed(tracker, id('two')), true);
			assert.equal(await closed(tracker, id('one')), false);
		}
	),

	closeItemCase(
		'closes the item alone: its Tickets stay as they were, and no comment is posted',
		WORLD,
		async ({ tracker, id }) => {
			await tracker.closeItem(id('one'), 'done');
			const tickets = await tracker.tickets(id('one'));
			assert.deepEqual(
				tickets.map((t) => [t.id, t.open]),
				[[id('a'), true]]
			);
			assert.deepEqual(await tracker.comments(id('one')), []);
		}
	),

	closeItemCase(
		'is no fault on an item already closed',
		[
			{ key: 'done', title: 'Done', open: false, children: ['a'] },
			{ key: 'a', title: 'Ticket a' }
		],
		async ({ tracker, id }) => {
			await tracker.closeItem(id('done'), 'done');
			await tracker.closeItem(id('done'), 'not planned');
			assert.equal(await closed(tracker, id('done')), true);
		}
	)
];
