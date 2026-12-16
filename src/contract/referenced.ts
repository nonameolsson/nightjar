// The referenced contract (docs/custom-adapters.md): run over a Tracker that has the optional method.
import assert from 'node:assert/strict';
import type { ItemId, ReferencedItem, Tracker } from '../tracker.js';
import { type ContractCase, has } from './case.js';
import type { TrackerHarness, TrackerSubject, TrackerWorld, WorldItem } from './tracker.js';

const ANN = 'ann';

// no item of any world has this id
const NO_SUCH = '987654';

// A world's texts name items by `[[key]]`, which stands for the Tracker's own spelling of a reference to that item (`reference(id).text`); `[[gone]]` stands for a reference to an item that does not exist. A harness gives an item its id only once the world is made, so the world is made twice: first to learn the ids, then with the references written in.
const GONE = 'gone';

const MARK = /\[\[([\w-]+)\]\]/g;

type Referring = Omit<TrackerSubject, 'tracker'> & {
	readonly tracker: Tracker & {
		referenced: (id: ItemId, max: number) => Promise<ReferencedItem[]>;
	};
};

const written = (text: string, say: (key: string) => string) =>
	text.replace(MARK, (_, key: string) => say(key));

const rewritten = (item: WorldItem, say: (key: string) => string): WorldItem => ({
	...item,
	...(item.body === undefined ? {} : { body: written(item.body, say) }),
	...(item.comments === undefined
		? {}
		: { comments: item.comments.map((c) => ({ ...c, body: written(c.body, say) })) })
});

async function made(harness: TrackerHarness, items: readonly WorldItem[]): Promise<TrackerSubject> {
	const world = (list: readonly WorldItem[]): TrackerWorld => ({
		person: ANN,
		trusted: [ANN],
		items: list
	});
	const probe = await harness(world(items.map((i) => rewritten(i, () => ''))));
	const ids = new Map<string, ItemId>();
	const spelled = new Map<string, string>([[GONE, '']]);
	try {
		for (const { key } of items) {
			ids.set(key, probe.id(key));
			spelled.set(key, probe.tracker.reference(probe.id(key)).text);
		}
		spelled.set(GONE, probe.tracker.reference(NO_SUCH).text);
	} finally {
		await probe.close?.();
	}
	const subject = await harness(
		world(items.map((i) => rewritten(i, (key) => spelled.get(key) ?? '')))
	);
	try {
		for (const { key } of items) {
			assert.equal(
				subject.id(key),
				ids.get(key),
				`a world made twice gives ${key} the same id both times`
			);
		}
	} catch (fault) {
		await subject.close?.();
		throw fault;
	}
	return subject;
}

function referCase(
	name: string,
	items: readonly WorldItem[],
	check: (subject: Referring) => Promise<void>
): ContractCase<TrackerHarness> {
	return {
		name,
		run: async (harness) => {
			const subject = await made(harness, items);
			try {
				const { tracker } = subject;
				assert.ok(has(tracker, 'referenced'), 'the Tracker has referenced');
				await check({ ...subject, tracker });
			} finally {
				await subject.close?.();
			}
		}
	};
}

const WORLD: readonly WorldItem[] = [
	{
		key: 'bug',
		title: 'The bug',
		body: 'It fails like [[a]]. See also [[b]].',
		assignees: [ANN],
		comments: [
			{ author: 'bob', body: 'The same as [[c]], I think.' },
			{ author: ANN, body: 'And [[a]] again.' }
		]
	},
	{
		key: 'a',
		title: 'Cause A',
		body: 'About A.',
		comments: [{ author: 'cat', body: 'A says so.' }]
	},
	{ key: 'b', title: 'Cause B', body: 'About B.', open: false },
	{ key: 'c', title: 'Cause C', comments: [{ author: 'bob', body: 'C says so.' }] },
	{ key: 'd', title: 'Nobody refers to D' }
];

// each item by id, title, body and the author and body of each comment
const shown = (items: readonly ReferencedItem[]) =>
	items.map((i) => [i.id, i.title, i.body, i.comments.map((c) => [c.author, c.body])]);

// The cases a Tracker with the optional `referenced` meets.
export const referencedContract: readonly ContractCase<TrackerHarness>[] = [
	referCase(
		'gives the items the body and the comments refer to, in the order they are first referred to, each once and open or closed, with its title, body and comments',
		WORLD,
		async ({ tracker, id }) => {
			assert.deepEqual(shown(await tracker.referenced(id('bug'), 5)), [
				[id('a'), 'Cause A', 'About A.', [['cat', 'A says so.']]],
				[id('b'), 'Cause B', 'About B.', []],
				[id('c'), 'Cause C', '', [['bob', 'C says so.']]]
			]);
		}
	),

	referCase('gives at most as many items as asked for', WORLD, async ({ tracker, id }) => {
		assert.deepEqual(
			(await tracker.referenced(id('bug'), 2)).map((i) => i.id),
			[id('a'), id('b')]
		);
		assert.deepEqual(
			(await tracker.referenced(id('bug'), 1)).map((i) => i.id),
			[id('a')]
		);
	}),

	referCase(
		'follows no reference of the items it gives, in their bodies or their comments',
		[
			{ key: 'bug', title: 'The bug', body: 'See [[a]].' },
			{
				key: 'a',
				title: 'Cause A',
				body: 'Caused by [[deep]].',
				comments: [{ author: ANN, body: 'Also [[deeper]].' }]
			},
			{ key: 'deep', title: 'Deep' },
			{ key: 'deeper', title: 'Deeper' }
		],
		async ({ tracker, id }) => {
			assert.deepEqual(
				(await tracker.referenced(id('bug'), 5)).map((i) => i.id),
				[id('a')]
			);
		}
	),

	referCase(
		'skips a reference it cannot read and gives the next in its place',
		[
			{ key: 'bug', title: 'The bug', body: 'See [[gone]], [[a]] and [[b]].' },
			{ key: 'a', title: 'Cause A' },
			{ key: 'b', title: 'Cause B' }
		],
		async ({ tracker, id }) => {
			assert.deepEqual(
				(await tracker.referenced(id('bug'), 2)).map((i) => i.id),
				[id('a'), id('b')]
			);
			assert.deepEqual(
				(await tracker.referenced(id('bug'), 5)).map((i) => i.id),
				[id('a'), id('b')]
			);
		}
	),

	referCase(
		'never gives the item itself, and gives nothing for one that refers to nothing',
		[
			{ key: 'bug', title: 'The bug', body: 'Mentions itself, [[bug]], and [[a]].' },
			{ key: 'a', title: 'Cause A' },
			{ key: 'plain', title: 'Plain', body: 'Nothing to see.' },
			{ key: 'lost', title: 'Lost', body: 'Only [[gone]].' }
		],
		async ({ tracker, id }) => {
			assert.deepEqual(
				(await tracker.referenced(id('bug'), 5)).map((i) => i.id),
				[id('a')]
			);
			assert.deepEqual(await tracker.referenced(id('plain'), 5), []);
			assert.deepEqual(await tracker.referenced(id('lost'), 5), []);
		}
	)
];
