// The SweepMaker contract (docs/adr/0023, docs/adr/0026): reading a Sweep, making a Feature under it and listing the open Sweeps, each read back through the Tracker's own methods. In its worlds a Feature under a Sweep names its repo in a `**Repo:**` line, `r`, the repo the harness's Tracker reads (`o/r` on GitHub), and a Sweep is an item with a `**Repos:**` line; a harness whose Tracker tells a Sweep by more, such as its work item type, gives the world's Sweeps that type.
import assert from 'node:assert/strict';
import {
	canCreate,
	canSweep,
	type FeatureWriter,
	type SweepMaker,
	type Tracker
} from '../tracker.js';
import type { ContractCase } from './case.js';
import type { TrackerHarness, TrackerSubject, TrackerWorld } from './tracker.js';

const ANN = 'ann';

// the repo a Feature under a Sweep names in these worlds
const REPO = 'r';

type Sweeping = Omit<TrackerSubject, 'tracker'> & {
	readonly tracker: Tracker & FeatureWriter & SweepMaker;
};

function sweepCase(
	name: string,
	items: TrackerWorld['items'],
	check: (subject: Sweeping) => Promise<void>
): ContractCase<TrackerHarness> {
	return {
		name,
		run: async (harness) => {
			const subject = await harness({ person: ANN, trusted: [ANN], items });
			try {
				const { tracker } = subject;
				assert.ok(canCreate(tracker), 'the Tracker has createFeature, createTicket and block');
				assert.ok(canSweep(tracker), 'the Tracker has sweep, createFeatureUnder and sweeps');
				await check({ ...subject, tracker });
			} finally {
				await subject.close?.();
			}
		}
	};
}

const SPEC = 'Replace the print calls with the logger.';
const SWEEP_BODY = `${SPEC}\n\n**Repos:** ${REPO}, api`;

// A Sweep with two Tickets, the second blocking the first, and two Features: one of `r` with its own Ticket, and a closed one of `api`.
const SWEEP_WORLD: TrackerWorld['items'] = [
	{
		key: 'sweep',
		title: 'Use the logger',
		body: SWEEP_BODY,
		children: ['use', 'add', 'own', 'done']
	},
	{ key: 'use', title: 'Use it', body: 'Use the logger.', blockedBy: ['add'] },
	{ key: 'add', title: 'Add it', body: 'Add the logger.', signals: ['ready'] },
	{
		key: 'own',
		title: `Use the logger: ${REPO}`,
		body: `**Repo:** ${REPO}\n\n${SPEC}`,
		children: ['ownTicket']
	},
	{ key: 'ownTicket', title: 'Add it here', body: 'Add the logger.' },
	{ key: 'done', title: 'Use the logger: api', body: `**Repo:** api\n\n${SPEC}`, open: false }
];

const byTitle = <T extends { readonly title: string }>(list: readonly T[]): T[] =>
	[...list].sort((a, b) => a.title.localeCompare(b.title));

// The cases a Tracker that reads and makes Sweeps meets (docs/adr/0023): each read back through its own methods.
export const sweepMakerContract: readonly ContractCase<TrackerHarness>[] = [
	sweepCase(
		'reads a Sweep: its title and body, its Tickets with their blockers and Signals, and the Features under it, open or closed, apart from its Tickets',
		SWEEP_WORLD,
		async ({ tracker, id }) => {
			const sweep = await tracker.sweep(id('sweep'));
			if (typeof sweep === 'string') assert.fail(`the Sweep is read as none: ${sweep}`);
			assert.equal(sweep.id, id('sweep'));
			assert.equal(sweep.title, 'Use the logger');
			assert.equal(sweep.body, SWEEP_BODY);
			assert.deepEqual(byTitle(sweep.tickets), [
				{
					id: id('add'),
					title: 'Add it',
					body: 'Add the logger.',
					open: true,
					signals: ['ready'],
					blockedBy: []
				},
				{
					id: id('use'),
					title: 'Use it',
					body: 'Use the logger.',
					open: true,
					signals: [],
					blockedBy: [{ id: id('add'), open: true }]
				}
			]);
			assert.deepEqual(byTitle(sweep.features), [
				{ id: id('done'), title: 'Use the logger: api', body: `**Repo:** api\n\n${SPEC}` },
				{ id: id('own'), title: `Use the logger: ${REPO}`, body: `**Repo:** ${REPO}\n\n${SPEC}` }
			]);
		}
	),

	sweepCase(
		'makes a Feature under the Sweep with its title and body, carrying no Signal and assigned to no one, which the Sweep then lists among its Features and which takes Tickets',
		[
			{ key: 'sweep', title: 'Use the logger', body: SWEEP_BODY, children: ['add'] },
			{ key: 'add', title: 'Add it', body: 'Add the logger.', signals: ['ready'] }
		],
		async ({ tracker, id }) => {
			const body = `**Repo:** ${REPO}\n\n${SPEC}`;
			const feature = await tracker.createFeatureUnder(id('sweep'), {
				title: `Use the logger: ${REPO}`,
				body
			});
			assert.notEqual(feature, id('sweep'));
			assert.notEqual(feature, id('add'));
			assert.deepEqual(await tracker.feature(feature), {
				id: feature,
				title: `Use the logger: ${REPO}`,
				body
			});
			const ticket = await tracker.createTicket(feature, { title: 'Add it', body: 'Add it.' });
			const standing = await tracker.standing(feature);
			assert.deepEqual(standing.assignees, []);
			assert.deepEqual(standing.signals, []);
			assert.deepEqual(
				(await tracker.tickets(feature)).map((t) => t.id),
				[ticket]
			);
			const sweep = await tracker.sweep(id('sweep'));
			assert.ok(typeof sweep !== 'string');
			assert.deepEqual(sweep.features, [{ id: feature, title: `Use the logger: ${REPO}`, body }]);
			assert.deepEqual(
				sweep.tickets.map((t) => t.id),
				[id('add')]
			);
		}
	),

	sweepCase(
		'lists the open Sweeps oldest first: not a closed one, and not an item that only mentions repos',
		[
			{ key: 'first', title: 'First', body: SWEEP_BODY },
			{ key: 'closed', title: 'Closed', body: SWEEP_BODY, open: false },
			{ key: 'prose', title: 'Prose', body: 'Repos are many; this lists none.' },
			{ key: 'feature', title: 'Feature', body: `**Repo:** ${REPO}\n\n${SPEC}` },
			{ key: 'second', title: 'Second', body: `**Repos:** api\n\n${SPEC}` }
		],
		async ({ tracker, id }) => {
			assert.deepEqual(await tracker.sweeps(), [id('first'), id('second')]);
		}
	)
];
