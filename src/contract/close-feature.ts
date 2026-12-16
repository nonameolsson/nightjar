// The closeFeature contract (docs/custom-adapters.md, docs/adr/0029): run over a Tracker that has the optional method.
import assert from 'node:assert/strict';
import type { ItemId, Tracker } from '../tracker.js';
import { has, type ContractCase } from './case.js';
import type { TrackerHarness, TrackerSubject, TrackerWorld } from './tracker.js';

const ANN = 'ann';

type Closing = Omit<TrackerSubject, 'tracker'> & {
	readonly tracker: Tracker & { closeFeature: (id: ItemId) => Promise<void> };
};

function closeCase(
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
				assert.ok(has(tracker, 'closeFeature'), 'the Tracker has closeFeature');
				await check({ ...subject, tracker: tracker });
			} finally {
				await subject.close?.();
			}
		}
	};
}

// two open Features with the Go and a Ticket each, so each is a Feature on every Tracker
const WORLD: TrackerWorld['items'] = [
	{ key: 'one', title: 'One', assignees: [ANN], signals: ['go'], children: ['a'] },
	{ key: 'a', title: 'Ticket a' },
	{ key: 'two', title: 'Two', assignees: [ANN], signals: ['go'], children: ['b'] },
	{ key: 'b', title: 'Ticket b' }
];

// the open Features assigned to ANN that carry the Go, as ids
const open = async (tracker: Tracker): Promise<ItemId[]> =>
	(await tracker.assignedFeatures(ANN)).map((f) => f.id);

// The cases a Tracker with the optional `closeFeature` meets (docs/adr/0029).
export const closeFeatureContract: readonly ContractCase<TrackerHarness>[] = [
	closeCase(
		'closes the Feature, so it is no longer among the open Features assigned to a person',
		WORLD,
		async ({ tracker, id }) => {
			assert.deepEqual(await open(tracker), [id('one'), id('two')]);
			await tracker.closeFeature(id('one'));
			assert.deepEqual(await open(tracker), [id('two')]);
		}
	),

	closeCase('leaves every other Feature open', WORLD, async ({ tracker, id }) => {
		await tracker.closeFeature(id('two'));
		assert.deepEqual(await open(tracker), [id('one')]);
	}),

	closeCase(
		'closes the Feature alone: its Tickets stay as they were',
		WORLD,
		async ({ tracker, id }) => {
			await tracker.closeFeature(id('one'));
			const tickets = await tracker.tickets(id('one'));
			assert.deepEqual(
				tickets.map((t) => [t.id, t.open]),
				[[id('a'), true]]
			);
		}
	),

	closeCase(
		'is no fault on a Feature already closed, whether a person closed it or it was closed here',
		[
			{ key: 'done', title: 'Done', assignees: [ANN], open: false, children: ['a'] },
			{ key: 'a', title: 'Ticket a' }
		],
		async ({ tracker, id }) => {
			await tracker.closeFeature(id('done'));
			await tracker.closeFeature(id('done'));
			assert.deepEqual(await open(tracker), []);
		}
	)
];
