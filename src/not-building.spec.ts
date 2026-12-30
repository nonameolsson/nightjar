// Not building: the items that carry the Go and that a run will not build, each with its reason and fix.
import { describe, expect, it } from 'vitest';
import { FakeTracker } from './fakes/tracker.js';
import {
	cannotSeeLine,
	notBuildingLine,
	notBuildingOf,
	notTheirs,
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

// why a run in o/app skips a Feature whose body reads `**Repo:** other`
const ELSEWHERE = 'its `**Repo:**` line names `other`, and this run builds in `o/app`';

const reasons = (items: readonly NotBuilding[]) => items.map((i) => [i.id, i.why]);

describe('notBuildingOf', () => {
	it('names an item assigned to nobody, one assigned to someone else, and the Go on a Ticket, each with its fix', async () => {
		const t = world();
		const listed = await t.assignedFeatures('ann');
		const { items, cannotSee } = await notBuildingOf({ tracker: t, person: 'ann' }, listed);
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

	it('says to reopen a Ticket’s closed Feature or take the Go off, whether or not the giver is trusted', async () => {
		const t = new FakeTracker('ann');
		t.add({ id: '41', title: 'The Ticket', signals: ['go'] }).add({
			id: '40',
			title: 'Done',
			assignees: ['ann'],
			children: ['41']
		});
		t.close('40');
		const { items, moves } = await notBuildingOf({ tracker: t, person: 'ann' }, []);
		expect(moves).toEqual([]);
		expect(reasons(items)).toEqual([
			[
				'41',
				'the Go is on Ticket #41; reopen its Feature, #40, or take the Go off (a run does not move it: its Feature, #40, is closed)'
			]
		]);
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
		const { items } = await notBuildingOf({ tracker: t, person: 'ann' }, listed);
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
		const deps = { tracker: t, person: 'ann', reach: () => oneRepo('o/app') };
		const { items } = await notBuildingOf(deps, listed);
		expect(reasons(items)).toEqual([['5', `would be skipped: ${ELSEWHERE}`]]);
	});

	it('names a Feature a Ticket’s Go moves to that the run then skips for its Repo line, and asks no hand-back of it', async () => {
		const t = new FakeTracker('ann').trust('cat');
		t.add({ id: '41', title: 'Ticket', signals: ['ready'] })
			.add({
				id: '40',
				title: 'Elsewhere',
				assignees: ['ann'],
				children: ['41'],
				body: '**Repo:** other'
			})
			.giveGo('41', 'cat');
		const asked: string[] = [];
		const handBack = (f: { readonly id: string }) => {
			asked.push(f.id);
			return Promise.resolve(null);
		};
		const deps = { tracker: t, person: 'ann', reach: () => oneRepo('o/app'), handBack };
		const { items, moves } = await notBuildingOf(deps, []);
		expect(moves).toMatchObject([{ ticket: { id: '41' }, feature: { id: '40' }, already: false }]);
		expect(reasons(items)).toEqual([
			[
				'40',
				`will carry the Go once it moves here from Ticket #41, but would be skipped: ${ELSEWHERE}`
			]
		]);
		expect(asked).toEqual([]);
	});

	it('skips a Feature with no Repo line when the Go moves to one that names another repo of the project', async () => {
		const t = new FakeTracker('ann').trust('cat');
		t.add({ id: '41', title: 'Ticket', signals: ['ready'] })
			.add({
				id: '40',
				title: 'Other repo',
				assignees: ['ann'],
				children: ['41'],
				body: '**Repo:** other'
			})
			.add({ id: '50', title: 'No line', assignees: ['ann'], signals: ['go'] })
			.giveGo('41', 'cat');
		const listed = await t.assignedFeatures('ann');
		const deps = { tracker: t, person: 'ann', reach: () => ({ own: 'org/p/app', others: true }) };
		const { items } = await notBuildingOf(deps, listed);
		expect(reasons(items)).toEqual([
			[
				'50',
				'would be skipped: it has no `**Repo:**` line, and this run builds in more than one repo, so it does not guess which'
			]
		]);
	});

	it('names a Feature of the person’s that a run would hand back as it takes it, and asks of none that it skips', async () => {
		const t = world().add({
			id: '5',
			title: 'Elsewhere',
			assignees: ['ann'],
			signals: ['go'],
			body: '**Repo:** other'
		});
		const listed = await t.assignedFeatures('ann');
		const asked: string[] = [];
		const handBack = (f: { readonly id: string }) => {
			asked.push(f.id);
			return Promise.resolve(f.id === '8' ? 'It has no criteria.' : null);
		};
		const deps = { tracker: t, person: 'ann', reach: () => oneRepo('o/app'), handBack };
		const { items } = await notBuildingOf(deps, listed);
		expect(asked.toSorted()).toEqual(['2', '8']);
		expect(reasons(items)).toContainEqual(['8', 'would be handed back: It has no criteria.']);
		expect(reasons(items)).toContainEqual(['5', `would be skipped: ${ELSEWHERE}`]);
	});

	it('gives a Go that a run moves by itself beside the list, not in it', async () => {
		const t = world().trust('cat').giveGo('4', 'cat');
		const listed = await t.assignedFeatures('ann');
		const got = await notBuildingOf({ tracker: t, person: 'ann' }, listed);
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
		const { items, moves } = await notBuildingOf({ tracker, person: 'ann' }, []);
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
		const { items } = await notBuildingOf({ tracker, person: 'ann' }, []);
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
			body: '**Repo:** other'
		});
		const listed = await t.assignedFeatures('ann');
		// a Tracker module written before the read has no such method
		const older: Pick<Tracker, 'carryingGo'> = {};
		const deps = { tracker: older, person: 'ann', reach: () => oneRepo('o/app') };
		const got = await notBuildingOf(deps, listed);
		expect(got.cannotSee).toBe(true);
		expect(reasons(got.items)).toEqual([['5', `would be skipped: ${ELSEWHERE}`]]);
	});

	it('lists items in the Tracker’s own order of ids, the longer number last', async () => {
		const t = new FakeTracker('ann');
		t.add({ id: '10', title: 'Ten', signals: ['go'] }).add({
			id: '9',
			title: 'Nine',
			signals: ['go']
		});
		const { items } = await notBuildingOf({ tracker: t, person: 'ann' }, []);
		expect(items.map((i) => i.id)).toEqual(['9', '10']);
	});
});

it('says whose an item is, and nothing of one that is the person’s, in any letter case', () => {
	expect(notTheirs(['bob', 'Ann'], 'ann')).toBeNull();
	expect(notTheirs([], 'ann')).toBe('is assigned to nobody; assign it to yourself');
	expect(notTheirs(['bob', 'cat'], 'ann')).toBe(
		'is assigned to @bob, @cat; a run of theirs builds it'
	);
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
