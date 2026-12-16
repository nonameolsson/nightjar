// The explorations contract (docs/custom-adapters.md): run over a Tracker that has the optional method.
import assert from 'node:assert/strict';
import type { Tracker, WaitingExploration } from '../tracker.js';
import { has, type ContractCase } from './case.js';
import type { TrackerHarness, TrackerSubject, TrackerWorld } from './tracker.js';

const ANN = 'ann';

type Listing = Omit<TrackerSubject, 'tracker'> & {
	readonly tracker: Tracker & { explorations: (person: string) => Promise<WaitingExploration[]> };
};

function explorationCase(
	name: string,
	items: TrackerWorld['items'],
	check: (subject: Listing) => Promise<void>
): ContractCase<TrackerHarness> {
	return {
		name,
		run: async (harness) => {
			const subject = await harness({ person: ANN, trusted: [ANN], items });
			try {
				const { tracker } = subject;
				assert.ok(has(tracker, 'explorations'), 'the Tracker has explorations');
				await check({ ...subject, tracker: tracker });
			} finally {
				await subject.close?.();
			}
		}
	};
}

// The cases a Tracker with the optional `explorations` meets.
export const explorationsContract: readonly ContractCase<TrackerHarness>[] = [
	explorationCase(
		'lists the open items assigned to a person that carry the explore Signal and not the working Signal, oldest first',
		[
			{ key: 'first', title: 'First', assignees: [ANN], signals: ['explore'] },
			{ key: 'theirs', title: 'Theirs', assignees: ['bob'], signals: ['explore'] },
			{ key: 'busy', title: 'Busy', assignees: [ANN], signals: ['explore', 'working'] },
			{
				key: 'closed',
				title: 'Closed',
				open: false,
				assignees: [ANN],
				signals: ['explore']
			},
			{ key: 'go', title: 'Go only', assignees: [ANN], signals: ['go'], children: ['a'] },
			{ key: 'unassigned', title: 'Unassigned', signals: ['explore'] },
			// a Feature is explored as any issue is
			{
				key: 'feature',
				title: 'Feature',
				body: 'Why is it slow?',
				assignees: [ANN],
				signals: ['explore', 'go'],
				children: ['a']
			},
			{ key: 'a', title: 'Ticket a' },
			{ key: 'last', title: 'Last', assignees: [ANN], signals: ['explore'] }
		],
		async ({ tracker, id }) => {
			const found = await tracker.explorations(ANN);
			assert.deepEqual(
				found.map(({ id, title }) => ({ id, title })),
				[
					{ id: id('first'), title: 'First' },
					{ id: id('feature'), title: 'Feature' },
					{ id: id('last'), title: 'Last' }
				]
			);
			const times = found.map((f) => Date.parse(f.createdAt));
			assert.ok(
				times.every((t, i) => !Number.isNaN(t) && t >= (times[i - 1] ?? t)),
				`each one's time is a date, none before the one above it: ${found.map((f) => f.createdAt).join(', ')}`
			);
			assert.deepEqual(
				(await tracker.explorations('bob')).map((f) => f.id),
				[id('theirs')]
			);
		}
	),

	explorationCase(
		'follows the Signals on the item as they are added and taken off',
		[{ key: 'issue', title: 'Issue', assignees: [ANN] }],
		async ({ tracker, id }) => {
			const listed = async () => (await tracker.explorations(ANN)).map((f) => f.id);
			assert.deepEqual(await listed(), []);
			await tracker.addSignal(id('issue'), 'explore');
			assert.deepEqual(await listed(), [id('issue')]);
			// the claim of a run that explores it
			await tracker.addSignal(id('issue'), 'working');
			assert.deepEqual(await listed(), []);
			await tracker.removeSignal(id('issue'), 'working');
			assert.deepEqual(await listed(), [id('issue')]);
			await tracker.removeSignal(id('issue'), 'explore');
			assert.deepEqual(await listed(), []);
		}
	)
];
