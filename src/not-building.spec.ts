// Not building: the items that carry the Go and that a run will not build, each with its reason and fix.
import { describe, expect, it } from 'vitest';
import { FakeTracker } from './fakes/tracker.js';
import {
	cannotSeeLine,
	notBuildingLine,
	notBuildingOf,
	skipsOf,
	type NotBuilding
} from './not-building.js';
import { oneRepo } from './repo-line.js';
import type { GoCarrier, Tracker } from './tracker.js';

// ann's world: #2 is hers with Tickets, #3 and #4 are Tickets of #2 (#4 carries the Go), #6 is bob's, #7 nobody's, #8 a lone issue of ann's
function world() {
	const t = new FakeTracker('ann');
	t.add({ id: '3', title: 'Ticket 3', signals: ['ready'] })
		.add({ id: '4', title: 'Ticket 4', signals: ['go'] })
		.add({ id: '2', title: 'Older', assignees: ['ann'], signals: ['go'], children: ['3', '4'] })
		.add({ id: '6', title: 'Not mine', assignees: ['bob'], signals: ['go'] })
		.add({ id: '7', title: 'Unassigned', signals: ['go'] })
		.add({ id: '8', title: 'Fix a typo', assignees: ['ann'], signals: ['go'] });
	return t;
}

const reasons = (items: readonly NotBuilding[]) => items.map((i) => [i.id, i.why]);

describe('notBuildingOf', () => {
	it('names an item assigned to nobody, one assigned to someone else, and the Go on a Ticket, each with its fix', async () => {
		const t = world();
		const listed = await t.assignedFeatures('ann');
		const { items, cannotSee } = await notBuildingOf(
			{ tracker: t, person: 'ann' },
			listed,
			new Map()
		);
		expect(cannotSee).toBe(false);
		expect(reasons(items)).toEqual([
			[
				'4',
				'the Go is on Ticket #4; put it on its Feature, #2 (a run does not move it: the Tracker keeps no record of who gave the Go)'
			],
			['6', 'carries the Go but is assigned to @bob; a run of theirs builds it'],
			['7', 'carries the Go but is assigned to nobody; assign it to yourself']
		]);
		// #2 and the lone issue #8 are ann's own and are built
		expect(listed.map((f) => f.id)).toEqual(['2', '8']);
	});

	it('names every assignee of an item that is not the person’s, and takes the person’s name without regard to case', async () => {
		const t = new FakeTracker('ann');
		t.add({ id: '1', title: 'Shared', assignees: ['bob', 'cy'], signals: ['go'] }).add({
			id: '2',
			title: 'Mine',
			assignees: ['Ann'],
			signals: ['go']
		});
		// the Tracker lists #2 for `ann` as GitHub does, whichever way its login is cased
		const listed = [{ id: '2', title: 'Mine', body: '' }];
		const { items } = await notBuildingOf({ tracker: t, person: 'ann' }, listed, new Map());
		expect(reasons(items)).toEqual([
			['1', 'carries the Go but is assigned to @bob, @cy; a run of theirs builds it']
		]);
	});

	it('names a Feature the run skips, with the reason the run gives, ahead of the items the Tracker adds', async () => {
		const t = new FakeTracker('ann');
		t.add({
			id: '5',
			title: 'Elsewhere',
			assignees: ['ann'],
			signals: ['go'],
			body: '**Repo:** other'
		});
		const listed = await t.assignedFeatures('ann');
		const skips = skipsOf({ reach: () => oneRepo('o/app') }, listed);
		expect(skips.size).toBe(1);
		const { items } = await notBuildingOf({ tracker: t, person: 'ann' }, listed, skips);
		expect(items).toHaveLength(1);
		expect(items[0]?.why).toBe(`would be skipped: ${skips.get('5') ?? ''}`);
	});

	it('names a Feature of the person’s that a run would hand back as it takes it, and asks of none that it skips', async () => {
		const t = world();
		const listed = await t.assignedFeatures('ann');
		const asked: string[] = [];
		const handBack = (f: { readonly id: string }) => {
			asked.push(f.id);
			return Promise.resolve(f.id === '8' ? 'It has no criteria.' : null);
		};
		const deps = { tracker: t, person: 'ann', handBack };
		const { items } = await notBuildingOf(deps, listed, new Map([['2', 'it names another repo']]));
		expect(asked).toEqual(['8']);
		expect(reasons(items)).toContainEqual(['8', 'would be handed back: It has no criteria.']);
		expect(reasons(items)).toContainEqual(['2', 'would be skipped: it names another repo']);
	});

	it('gives a Go that a run moves by itself beside the list, not in it', async () => {
		const t = world().trust('cat').giveGo('4', 'cat');
		const listed = await t.assignedFeatures('ann');
		const got = await notBuildingOf({ tracker: t, person: 'ann' }, listed, new Map());
		expect(got.items.map((i) => i.id)).toEqual(['6', '7']);
		expect(got.moves).toMatchObject([{ ticket: { id: '4' }, feature: { id: '2' }, already: true }]);
	});

	it('says to take the Go off a Ticket whose parent is no Feature the run reaches', async () => {
		const carrier: GoCarrier = {
			id: '9',
			title: 'Story',
			body: '',
			kind: 'ticket',
			assignees: ['ann']
		};
		const tracker: Pick<Tracker, 'carryingGo'> = { carryingGo: () => Promise.resolve([carrier]) };
		const { items, moves } = await notBuildingOf({ tracker, person: 'ann' }, [], new Map());
		expect(moves).toEqual([]);
		expect(reasons(items)).toEqual([
			[
				'9',
				'the Go is on Ticket #9; take it off and give it to a Feature (a run does not move it: the Tracker names no Feature of it that this run reaches)'
			]
		]);
	});

	it('says an item of the person’s that the Tracker lists but no run takes has no Tickets', async () => {
		const carrier: GoCarrier = {
			id: '9',
			title: 'Bare',
			body: '',
			kind: 'feature',
			assignees: ['ann']
		};
		const tracker: Pick<Tracker, 'carryingGo'> = { carryingGo: () => Promise.resolve([carrier]) };
		const { items } = await notBuildingOf({ tracker, person: 'ann' }, [], new Map());
		expect(reasons(items)).toEqual([
			['9', 'carries the Go but has no Tickets, so there is nothing to build; give it Tickets']
		]);
	});

	it('says what it cannot see for a Tracker without the read, and still names the skips', async () => {
		const t = new FakeTracker('ann');
		t.add({
			id: '5',
			title: 'Elsewhere',
			assignees: ['ann'],
			signals: ['go'],
			body: '**Repo:** x'
		});
		const listed = await t.assignedFeatures('ann');
		const skips = new Map([['5', 'it names another repo']]);
		// a Tracker module written before the read has no such method
		const older: Pick<Tracker, 'carryingGo'> = {};
		const got = await notBuildingOf({ tracker: older, person: 'ann' }, listed, skips);
		expect(got.cannotSee).toBe(true);
		expect(reasons(got.items)).toEqual([['5', 'would be skipped: it names another repo']]);
	});

	it('lists items in the Tracker’s own order of ids, the longer number last', async () => {
		const t = new FakeTracker('ann');
		t.add({ id: '10', title: 'Ten', signals: ['go'] }).add({
			id: '9',
			title: 'Nine',
			signals: ['go']
		});
		const { items } = await notBuildingOf({ tracker: t, person: 'ann' }, [], new Map());
		expect(items.map((i) => i.id)).toEqual(['9', '10']);
	});
});

describe('the lines of the list', () => {
	it('puts the id and title before the reason', () => {
		expect(
			notBuildingLine({ id: '40', title: 'Audit', why: 'carries the Go but is assigned to nobody' })
		).toBe('#40 Audit: carries the Go but is assigned to nobody');
	});

	it('names the person whose Tracker cannot list the rest', () => {
		expect(cannotSeeLine('ann')).toBe(
			'this Tracker cannot list the items that carry the Go and are not assigned to ann, so none of those is named here'
		);
	});
});
