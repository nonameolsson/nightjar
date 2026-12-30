// The factory's wall, worked out from the Features the page reads: groups, windows, counts and words.
import { describe, expect, it } from 'vitest';
import { CAUSE_FAMILIES, type Cause } from './cause.js';
import {
	askQuery,
	asksOfYou,
	cardCause,
	factoryAsk,
	findIn,
	leftOutOf,
	listOf,
	opensAfter,
	placeOf,
	pullCause,
	unsearched,
	wallGroupOf,
	wallOf,
	yourMoveOf,
	type Wall,
	type WallFeatures,
	type WallGroupKey
} from './ui-wall.js';

const NONE: WallFeatures = {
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
};
const features = (some: Partial<WallFeatures>): WallFeatures => ({
	...NONE,
	...(some.shelf === undefined ? {} : { shelfTotal: some.shelf.length }),
	...some
});
const READ = { known: true, notBuilding: [], gap: null };
const wall = (some: Partial<WallFeatures>, lists = READ) => wallOf(features(some), lists);
const group = (w: Wall, key: WallGroupKey) => {
	const found = w.groups.find((g) => g.key === key);
	if (found === undefined) throw new Error(`the wall has no group ${key}`);
	return found;
};
const ids = (w: Wall, key: WallGroupKey) => group(w, key).windows.map((x) => x.id);
const states = (w: Wall, key: WallGroupKey) => group(w, key).windows.map((x) => x.state);
const many = (n: number, from = 1) =>
	Array.from({ length: n }, (_, i) => ({ id: String(from + i), title: `Feature ${String(i)}` }));
const waitsFor = (cause: Cause) => ({ handBack: { cause } });

// one Feature in each place, a handed-back pull request and an item with the Go that no run builds among them
const FULL = features({
	waiting: [{ id: '1', title: 'Search', ...waitsFor('question') }],
	building: [{ id: '2', title: 'Export', progress: { built: 1, total: 3 } }],
	pull: [
		{ id: '3', title: 'Reports', open: { draft: true }, answer: { next: 'you' } },
		{
			id: '4',
			title: 'Invites',
			open: { draft: true },
			answer: { next: 'you', waitsOnYou: true },
			back: waitsFor('review')
		}
	],
	queue: [
		{ id: '5', title: 'Alerts', place: 1 },
		{ id: '6', title: 'Exports', place: 2 }
	],
	shelf: [{ id: '7', title: 'Audit log' }],
	merged: [{ id: '8', title: 'Filters' }]
});
const WITH_GO = {
	...READ,
	notBuilding: [{ id: '6', title: 'Exports', why: 'would be skipped: it names o/other' }]
};

describe('the wall', () => {
	it('puts every Feature in exactly one group, Your move first, and gives each group its name and whole count', () => {
		const w = wallOf(FULL, WITH_GO);
		expect(w.groups.map((g) => [g.name, g.count])).toEqual([
			['Your move', 3],
			['Building', 1],
			['Pull request', 1],
			['Queue', 1],
			['Shelf', 1],
			['Merged', 1]
		]);
		const all = w.groups.flatMap((g) => g.windows.map((x) => x.id));
		expect([...all].sort()).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
	});

	it('adds to a building window’s state what its build waits for', () => {
		const doing = { wait: { words: 'Waiting to run the check, 2 ahead' } };
		const building = [
			{ id: '1', progress: null, doing },
			{ id: '2', progress: { built: 1, total: 3 }, doing },
			{ id: '3', progress: null, doing: {} }
		];
		expect(states(wall({ building }), 'building')).toEqual([
			'Building, no Ticket planned yet, Waiting to run the check, 2 ahead',
			'Building, 1 of 3 Tickets built, Waiting to run the check, 2 ahead',
			'Building, no Ticket planned yet'
		]);
	});

	it('counts in Your move what Today counts: who waits, a handed-back pull request and an item no run will build, each once', () => {
		const w = wallOf(FULL, WITH_GO);
		expect(ids(w, 'yours').sort()).toEqual(['1', '4', '6']);
		expect(w.moves).toBe(yourMoveOf(FULL, WITH_GO).count);
		expect(group(w, 'yours').count).toBe(w.moves);
		// the handed-back pull request is not in Pull request too, nor the unbuilt one in the Queue
		expect(ids(w, 'pull')).toEqual(['3']);
		expect(ids(w, 'queue')).toEqual(['5']);
		// one that waits and that no run will build is one Feature, so one window and one of the count
		const twice = { ...READ, notBuilding: [{ id: '1', title: 'Search', why: 'nobody' }] };
		expect(wallOf(FULL, twice).moves).toBe(2);
		expect(ids(wallOf(FULL, twice), 'yours').sort()).toEqual(['1', '4']);
	});

	it('orders Your move as Today does, by Cause family and Cause, what no run will build last', () => {
		const causes = CAUSE_FAMILIES.flatMap((f) => f.causes);
		const waiting = [...causes].reverse().map((cause) => ({ id: cause, ...waitsFor(cause) }));
		expect(ids(wall({ waiting }), 'yours')).toEqual(causes);
		expect(ids(wallOf(features({ waiting }), WITH_GO), 'yours').at(-1)).toBe('6');
	});

	it('says each window’s state in words', () => {
		const w = wallOf(FULL, WITH_GO);
		expect(states(w, 'yours')).toEqual([
			'Your move: Question to answer',
			'Your move: Review not satisfied',
			'Your move: Not building'
		]);
		expect(group(w, 'yours').windows.at(-1)?.why).toBe('would be skipped: it names o/other');
		expect(states(w, 'pull')).toEqual(['Pull request, draft']);
		expect(states(w, 'queue')).toEqual(['Queue, number 1']);
		expect(states(w, 'shelf')).toEqual(['Shelf, no Go yet']);
		expect(states(w, 'merged')).toEqual(['Merged']);
		expect(states(wall({ queue: [{ id: '1', place: 2, retry: {} }] }), 'queue')).toEqual([
			'Queue, Nightjar tries it again by itself'
		]);
		expect(states(wall({ pull: [{ id: '1', open: { draft: false } }] }), 'pull')).toEqual([
			'Pull request, published'
		]);
		expect(states(wall({ pull: [{ id: '1', open: {} }] }), 'pull')).toEqual(['Pull request']);
		// known only from a Logbook
		expect(states(wall({ pull: [{ id: '1' }] }), 'pull')).toEqual([
			'Pull request, its state is not read yet'
		]);
	});

	it('tells how many Tickets of a building Feature are built: none planned yet, none, some and all', () => {
		const building = [null, 0, 1, 3].map((built, i) => ({
			id: String(i),
			progress: built === null ? null : { built, total: 3 }
		}));
		const { windows } = group(wall({ building }), 'building');
		expect(windows.map((x) => x.built)).toEqual([
			undefined,
			{ built: 0, total: 3 },
			{ built: 1, total: 3 },
			{ built: 3, total: 3 }
		]);
		expect(windows.map((x) => x.state)).toEqual([
			'Building, no Ticket planned yet',
			'Building, 0 of 3 Tickets built',
			'Building, 1 of 3 Tickets built',
			'Building, 3 of 3 Tickets built'
		]);
	});

	it.each([
		[12, 12],
		[13, 12],
		[200, 12]
	])('shows of %i Features on the Shelf %i, and counts them all', (n, shown) => {
		const shelf = group(wall({ shelf: many(n) }), 'shelf');
		expect(shelf).toMatchObject({ count: n, shown });
		expect(shelf.windows).toHaveLength(n);
	});

	it('cuts Pull request, Queue, Shelf and Merged at 12, and neither Your move nor Building', () => {
		const w = wall({
			waiting: many(40),
			building: many(14, 100).map((f) => ({ ...f, progress: null })),
			pull: many(14, 200),
			queue: many(14, 300),
			shelf: many(14, 400),
			merged: many(14, 500)
		});
		expect(w.groups.map((g) => [g.key, g.count, g.shown])).toEqual([
			['yours', 40, 40],
			['building', 14, 14],
			['pull', 14, 12],
			['queue', 14, 12],
			['shelf', 14, 12],
			['merged', 14, 12]
		]);
	});

	it('calls every group quiet but Your move and Building, whatever it holds', () => {
		const quiet = (w: ReturnType<typeof wall>) => w.groups.filter((g) => g.quiet).map((g) => g.key);
		for (const w of [wall({}), wall({ shelf: many(14), merged: many(1, 500) })])
			expect(quiet(w)).toEqual(['pull', 'queue', 'shelf', 'merged']);
	});

	it('counts the Features the Tracker left out of its Shelf list', () => {
		const shelf = group(wall({ shelf: many(20), shelfTotal: 200 }), 'shelf');
		expect(shelf).toMatchObject({ count: 200, shown: 12 });
	});

	it('keeps Features of two repos with the same number apart', () => {
		const w = wall({
			waiting: [{ id: '12', title: 'Here' }],
			shelf: [{ id: 'o/other#12', title: 'There' }]
		});
		expect(ids(w, 'yours')).toEqual(['12']);
		expect(ids(w, 'shelf')).toEqual(['o/other#12']);
	});

	it('says there is no Feature only when every list was read and is empty', () => {
		expect(wall({}).none).toBe(true);
		expect(wall({}).moves).toBe(0);
		expect(wall({ merged: 'unavailable' }).none).toBe(true);
		expect(wall({ merged: 'unread' }).none).toBe(false);
		expect(wall({ shelf: many(1) })).toMatchObject({ none: false, moves: 0 });
		// an item with the Go may be missing from Your move, so the wall is not known to be empty
		expect(wallOf(NONE, { ...READ, gap: 'Could not read them' })).toMatchObject({
			none: false,
			moves: 0,
			gap: 'Could not read them'
		});
	});

	it('says that a Tracker cannot list what waits, with what else Your move may lack', () => {
		const cannot = 'The list of what waits on you is not available from this Tracker.';
		const lacks = (some: Partial<WallFeatures>, gap: string | null = null) =>
			wallOf(features({ trackerCannotList: true, ...some }), { ...READ, gap });
		expect(lacks({})).toMatchObject({ none: false, moves: 0, gap: cannot });
		expect(lacks({}, 'Could not read them').gap).toBe(`${cannot} Could not read them`);
		// what the page knows of without the list is still counted
		expect(lacks({ waiting: many(1) })).toMatchObject({ moves: 1, gap: cannot });
		// a list not read yet is not one the Tracker cannot give
		expect(lacks({ waitingRead: false }).gap).toBeNull();
		expect(wall({}).gap).toBeNull();
	});

	it('knows no count for a list that is not read, and says whether it will be', () => {
		const w = wallOf(
			{ ...NONE, waitingRead: false, queue: undefined, shelf: undefined, merged: 'unread' },
			{ ...READ, known: false }
		);
		expect(w.moves).toBeUndefined();
		expect(w.none).toBe(false);
		expect(w.groups.map((g) => [g.key, g.count, g.missing])).toEqual([
			['yours', null, 'unread'],
			['building', 0, null],
			['pull', 0, null],
			['queue', null, 'unread'],
			['shelf', null, 'unread'],
			['merged', null, 'unread']
		]);
		expect(group(wall({ shelfCannotList: true }), 'shelf').missing).toBe('cannot');
		expect(group(wall({ merged: 'unavailable' }), 'merged').missing).toBe('cannot');
		// what waits is known without the list, where a build failed: that much is counted
		expect(yourMoveOf({ ...NONE, waiting: many(1), waitingRead: false }, READ).count).toBe(1);
	});

	it('reads the group an address names, and none for one it does not have', () => {
		expect(wallGroupOf('shelf')).toBe('shelf');
		expect(wallGroupOf('waiting')).toBeNull();
		expect(wallGroupOf(null)).toBeNull();
	});
});

// the parts of a list, each as its name and its Features' ids
const parts = (list: ReturnType<typeof listOf>) =>
	list.map((p) => [p.name, p.rows.map((r) => r.id)]);
const ask = (query: string) => factoryAsk(new URLSearchParams(query));

describe('the list', () => {
	it('groups Your move in Today’s Cause families and order, what no run will build last', () => {
		const waiting = (['unknown', 'machine', 'check', 'note', 'question', 'tripwire'] as const).map(
			(cause) => ({ id: cause, ...waitsFor(cause) })
		);
		const w = wallOf(features({ waiting }), WITH_GO);
		expect(parts(listOf(w, 'yours'))).toEqual([
			['Held for safety', ['tripwire']],
			['Answer or decide', ['question', 'note']],
			['Fix the code', ['check']],
			['Fix the machine', ['machine']],
			['Cause unknown', ['unknown']],
			['Not building', ['6']]
		]);
		expect(listOf(w, 'yours')[1]?.rows[0]?.cause).toBe('Question to answer');
	});

	it('shows every other group as one part, all its Features in it', () => {
		const w = wall({ waiting: many(1), shelf: many(13, 100) });
		expect(listOf(w, 'shelf').map((p) => [p.name, p.rows.length])).toEqual([[null, 13]]);
		expect(listOf(w, 'queue')).toEqual([]);
	});

	it('names what is building and which pull requests are ready to read, with nothing in Your move', () => {
		const pull = [
			{ id: '3', open: { draft: true }, answer: { next: 'you' } },
			{ id: '4', open: { draft: true }, answer: { next: 'nightjar' } },
			// known only from a Logbook, so it may be merged or closed by now
			{ id: '5', answer: { next: 'you' } }
		] as const;
		const building = [{ id: '2', progress: null }];
		expect(parts(listOf(wall({ building, pull }), 'yours'))).toEqual([
			['Building now', ['2']],
			['Pull requests ready to read', ['3']],
			['Pull requests not read yet', ['5']]
		]);
		expect(listOf(wall({}), 'yours')).toEqual([]);
		// not known is not nothing
		const unread = wallOf({ ...features({ building }), waitingRead: false }, READ);
		expect(listOf(unread, 'yours')).toEqual([]);
	});

	it('finds a Feature by title or number in every group, and by its whole id', () => {
		const w = wall({
			waiting: [{ id: '51', title: 'Faster search' }],
			shelf: [
				{ id: '518', title: 'Search again' },
				{ id: 'o/other#51', title: 'Notes of 518' }
			]
		});
		expect(parts(findIn(w, ' SEARCH '))).toEqual([
			['Your move', ['51']],
			['Shelf', ['518']]
		]);
		expect(parts(findIn(w, '#51'))).toEqual([
			['Your move', ['51']],
			['Shelf', ['518', 'o/other#51']]
		]);
		expect(parts(findIn(w, '518'))).toEqual([['Shelf', ['518', 'o/other#51']]]);
		expect(parts(findIn(w, 'o/other#51'))).toEqual([['Shelf', ['o/other#51']]]);
		expect(findIn(w, 'nothing')).toEqual([]);
	});

	it('knows which groups a search cannot look through whole', () => {
		const skipped = (w: Wall) => unsearched(w).map((g) => [g.key, g.lacks, leftOutOf(g)]);
		expect(skipped(wallOf(FULL, WITH_GO))).toEqual([]);
		expect(skipped(wall({ shelf: many(50), shelfTotal: 200 }))).toEqual([['shelf', null, 150]]);
		expect(skipped(wall({ queue: undefined, merged: 'unavailable' }))).toEqual([
			['queue', 'unread', 0],
			['merged', 'cannot', 0]
		]);
		// a failed build gives Your move a count, and does not make its list read
		const failed = wall({ waiting: many(1), waitingRead: false });
		expect(group(failed, 'yours').count).toBe(1);
		expect(skipped(failed)).toEqual([['yours', 'unread', 0]]);
		expect(skipped(wall({ trackerCannotList: true }))).toEqual([['yours', 'cannot', 0]]);
	});

	it('names the repo of a Feature outside the one the page started in, and of no other', () => {
		const shelf = [{ id: '12' }, { id: 'o/other#12' }];
		const w = wallOf(features({ shelf }), READ, (id) => (id === '12' ? undefined : 'o/other'));
		expect(group(w, 'shelf').windows.map((x) => x.repo)).toEqual([undefined, 'o/other']);
	});
});

describe('the place an address opens', () => {
	const at = (w: Wall, query: string) => {
		const place = placeOf(w, ask(query));
		return [place?.group.key, place?.feature, place?.window?.id];
	};

	it('is Your move with its first Feature, where it names nothing', () => {
		expect(at(wallOf(FULL, WITH_GO), '')).toEqual(['yours', '1', '1']);
		expect(at(wall({}), '')).toEqual(['yours', null, undefined]);
	});

	it('is the group and the Feature it names, whichever group holds the Feature', () => {
		const w = wallOf(FULL, WITH_GO);
		expect(at(w, 'group=shelf')).toEqual(['shelf', '7', '7']);
		expect(at(w, 'feature=5')).toEqual(['queue', '5', '5']);
		expect(at(w, 'group=shelf&feature=5')).toEqual(['shelf', '5', '5']);
		expect(at(w, 'group=nowhere')).toEqual(['yours', '1', '1']);
	});

	it('keeps an id it does not know, beside a list', () => {
		expect(at(wallOf(FULL, WITH_GO), 'feature=999')).toEqual(['yours', '999', undefined]);
	});

	it('passes over the Features just settled, and opens none where no other waits', () => {
		const w = wallOf(FULL, WITH_GO);
		expect(at(w, 'group=yours&after=1')).toEqual(['yours', '4', '4']);
		expect(at(w, 'group=yours&after=1&after=4&after=6')).toEqual(['yours', null, undefined]);
		// one that is named opens all the same
		expect(at(w, 'feature=1&after=1')).toEqual(['yours', '1', '1']);
	});

	it('forgets a settled Feature once it has left Your move, so one that comes back opens', () => {
		const after = (w: Wall, query: string) => placeOf(w, ask(query))?.after;
		const both = wall({ waiting: many(2) });
		expect(after(both, 'group=yours&after=1&after=2')).toEqual(['1', '2']);
		expect(after(wall({ waiting: many(1), queue: many(1, 2) }), 'after=1&after=2')).toEqual(['1']);
		expect(after(wall({ queue: many(2) }), 'after=1&after=2')).toEqual([]);
		// with a Feature open there is nothing to pass over
		expect(after(both, 'group=yours&after=1')).toEqual([]);
	});

	it('reads back the address it writes, whatever is in it', () => {
		const wanted = {
			group: 'pull',
			feature: 'o/other#12',
			find: 'a & b "c"',
			after: ['1', 'o/other#1']
		} as const;
		expect(ask(askQuery(wanted))).toEqual(wanted);
		expect(askQuery({ group: null, feature: null, find: null })).toBe('');
		expect(ask(`find=${'x'.repeat(201)}`).find).toBeNull();
	});
});

describe('the Feature that opens next', () => {
	const w = wall({ waiting: many(4), shelf: many(2, 100) });

	it('is the one after in the list, and the first after the last', () => {
		expect(opensAfter(w, '2')).toEqual(['3', '4', '1']);
		expect(opensAfter(w, '4')).toEqual(['1', '2', '3']);
	});

	it('is none after the only one, or with nothing in Your move', () => {
		expect(opensAfter(wall({ waiting: many(1) }), '1')).toEqual([]);
		expect(opensAfter(wall({ shelf: many(2) }), '1')).toEqual([]);
	});

	it('is the first in Your move after one that left the list by itself', () => {
		expect(opensAfter(w, '9')).toEqual(['1', '2', '3', '4']);
		expect(opensAfter(w, '100')[0]).toBe('1');
	});

	it('follows the list’s order: Today’s Cause families, what no run will build last', () => {
		expect(opensAfter(wallOf(FULL, WITH_GO), '1')).toEqual(['4', '6']);
	});
});

describe('the rule for a pull request in Your move', () => {
	it('asks the person for a hand-back, a failed Build, a conflict, red checks or a request for changes, and not for a review', () => {
		const you = { next: 'you' } as const;
		expect(asksOfYou({ answer: you, open: { draft: true, checks: 'green' } })).toBe(false);
		expect(asksOfYou({ answer: { next: 'nightjar' }, open: { conflict: true } })).toBe(false);
		expect(asksOfYou({ answer: { ...you, waitsOnYou: true } })).toBe(true);
		expect(asksOfYou({ failed: { cause: 'machine' } })).toBe(true);
		for (const open of [{ conflict: true }, { checks: 'red' }, { changes: true }])
			expect(asksOfYou({ answer: you, open }), JSON.stringify(open)).toBe(true);
	});

	it('takes the recorded Cause first, then the failure’s, then what the Code host says', () => {
		const open = { conflict: true, checks: 'red', changes: true };
		expect(pullCause({ back: waitsFor('tripwire'), failed: { cause: 'machine' }, open })).toBe(
			'tripwire'
		);
		expect(pullCause({ back: {}, failed: { cause: 'machine' }, open })).toBe('machine');
		expect(pullCause({ failed: { cause: 'unknown' }, open })).toBe('conflict');
		expect(pullCause({ open: { ...open, conflict: false } })).toBe('pullChecks');
		expect(pullCause({ open: { changes: true } })).toBe('changes');
		expect(pullCause({})).toBe('unknown');
		expect(cardCause({})).toBe('unknown');
	});

	it('leaves a conflict that waits behind another in the Merge order out, and keeps what else is asked', () => {
		const you = { next: 'you' } as const;
		const inOrder = { waitsFor: 1 };
		const open = { conflict: true };
		expect(asksOfYou({ answer: you, open, inOrder })).toBe(false);
		// one with a place in the order that waits for no other is at its turn
		expect(asksOfYou({ answer: you, open, inOrder: {} })).toBe(true);
		expect(pullCause({ open, inOrder: {} })).toBe('conflict');
		for (const [more, cause] of [
			[{ checks: 'red' }, 'pullChecks'],
			[{ changes: true }, 'changes']
		] as const) {
			const card = { answer: you, open: { ...open, ...more }, inOrder };
			expect(asksOfYou(card), cause).toBe(true);
			expect(pullCause(card)).toBe(cause);
		}
		expect(pullCause({ back: waitsFor('conflict'), open, inOrder })).toBe('conflict');
	});

	it('leaves out a conflict Nightjar resolves on a handed-back draft, which waits on the person all the same', () => {
		const card = {
			answer: { next: 'you', waitsOnYou: true },
			back: {},
			open: { conflict: true },
			conflictTurn: { handedBack: true }
		} as const;
		expect(asksOfYou(card)).toBe(true);
		expect(pullCause(card)).toBe('unknown');
		// one in line, at its turn, is said as before
		expect(pullCause({ ...card, conflictTurn: { handedBack: false } })).toBe('conflict');
	});
});
