// The Blocking Features reader by what it finds of a Feature's waits on other Features, over a fake Tracker and a fake Code host.
import { describe, expect, it, vi } from 'vitest';
import { blockerWaits, blockingFeatures, everyTicketWaits } from './blocking-features.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTracker } from './fakes/tracker.js';
import type { Signal } from './signals.js';
import { branchFor } from './worktree.js';

// Feature #1, ours, whose Ticket #2 is blocked by #11, a Ticket of Feature #10 that carries `signals`.
function world(signals: readonly Signal[] = []) {
	const tracker = new FakeTracker('ann')
		.add({ id: '11', title: 'Their Ticket' })
		.add({ id: '10', title: 'Other Feature', signals, children: ['11'] })
		.add({ id: '2', title: 'Ours', signals: ['ready'], blockedBy: ['11'] })
		.add({ id: '3', title: 'Ours too', signals: ['ready'] })
		.add({ id: '1', title: 'Our Feature', signals: ['go'], children: ['2', '3'] });
	return { tracker, host: new FakeCodeHost() };
}

// A draft open on Feature `id`'s branch, as Nightjar opens one.
const draft = (host: FakeCodeHost, id: string, title: string) =>
	host.createDraft({ title, head: branchFor(id, title), base: 'main', body: 'Built.' });

async function read(tracker: FakeTracker, host: FakeCodeHost, feature = '1') {
	return blockingFeatures(await tracker.tickets(feature), tracker, host);
}

const WAITS = {
	ticket: { id: '2', title: 'Ours' },
	blocker: '11',
	feature: { id: '10', title: 'Other Feature' }
};

describe('blockingFeatures', () => {
	it('finds a Blocking Feature with no Go and no pull request: no-go', async () => {
		const { tracker, host } = world();
		expect(await read(tracker, host)).toEqual([{ ...WAITS, pull: null, state: 'no-go' }]);
	});

	it('finds one with the Go and no pull request yet: queued', async () => {
		const { tracker, host } = world(['go']);
		expect(await read(tracker, host)).toEqual([{ ...WAITS, pull: null, state: 'queued' }]);
	});

	it('finds one being built as queued too', async () => {
		const { tracker, host } = world(['go', 'working']);
		expect((await read(tracker, host))[0]?.state).toBe('queued');
	});

	it('finds one whose pull request is open: draft, with the pull request', async () => {
		const { tracker, host } = world(['go']);
		const pull = await draft(host, '10', 'Other Feature');
		expect(await read(tracker, host)).toEqual([
			{ ...WAITS, pull: { reference: `#${String(pull.id)}`, url: pull.url }, state: 'draft' }
		]);
	});

	it('finds the draft under any of the Code host’s branch prefixes', async () => {
		const { tracker } = world(['go']);
		const host = Object.assign(new FakeCodeHost(), { branchPrefixes: ['ours/', 'factory/'] });
		const pull = await draft(host, '10', 'Other Feature');
		expect((await read(tracker, host))[0]?.pull?.url).toBe(pull.url);
	});

	it('finds one that waits on a person: waiting, with its pull request when it has one', async () => {
		for (const held of ['needsInfo', 'human'] as const) {
			const { tracker, host } = world([held]);
			expect(await read(tracker, host)).toEqual([{ ...WAITS, pull: null, state: 'waiting' }]);
			const pull = await draft(host, '10', 'Other Feature');
			expect((await read(tracker, host))[0]).toMatchObject({
				pull: { url: pull.url },
				state: 'waiting'
			});
		}
	});

	it('finds one whose pull request merged while the blocking Ticket is still open: merged-open', async () => {
		const { tracker, host } = world();
		host.merge(await draft(host, '10', 'Other Feature'));
		expect(await read(tracker, host)).toEqual([{ ...WAITS, pull: null, state: 'merged-open' }]);
	});

	it('cannot tell merged-open on a Code host without mergedPulls', async () => {
		const { tracker, host } = world();
		host.merge(await draft(host, '10', 'Other Feature'));
		const { openPull } = host;
		expect(
			(await blockingFeatures(await tracker.tickets('1'), tracker, { openPull }))[0]?.state
		).toBe('no-go');
	});

	it('finds a blocker with no Feature, a lone issue: no-feature', async () => {
		const { tracker, host } = world();
		tracker.add({ id: '20', title: 'A lone issue' });
		await tracker.block('3', '20');
		expect((await read(tracker, host))[1]).toEqual({
			ticket: { id: '3', title: 'Ours too' },
			blocker: '20',
			feature: null,
			pull: null,
			state: 'no-feature'
		});
	});

	it('takes a blocker that is itself a Feature as its own Blocking Feature, with its pull request', async () => {
		const { tracker, host } = world(['go']);
		await tracker.block('3', '10');
		const pull = await draft(host, '10', 'Other Feature');
		expect((await read(tracker, host))[1]).toEqual({
			ticket: { id: '3', title: 'Ours too' },
			blocker: '10',
			feature: { id: '10', title: 'Other Feature' },
			pull: { reference: `#${String(pull.id)}`, url: pull.url },
			state: 'draft'
		});
	});

	it('gives a lone issue blocked by another Feature’s Ticket the same entry', async () => {
		const { tracker, host } = world();
		tracker.add({ id: '5', title: 'Lone', signals: ['go'], blockedBy: ['11'] });
		expect(await read(tracker, host, '5')).toEqual([
			{ ...WAITS, ticket: { id: '5', title: 'Lone' }, pull: null, state: 'no-go' }
		]);
	});

	it('reads a Blocking Feature once however many Tickets wait on it', async () => {
		const { tracker, host } = world(['go']);
		tracker
			.add({ id: '12', title: 'Their other Ticket' })
			.add({ id: '10', title: 'Other Feature', signals: ['go'], children: ['11', '12'] });
		await tracker.block('3', '11');
		await tracker.block('3', '12');
		const featureOf = vi.spyOn(tracker, 'featureOf');
		const standing = vi.spyOn(tracker, 'standing');
		const openPull = vi.spyOn(host, 'openPull');
		const found = await read(tracker, host);
		expect(found.map((b) => [b.ticket.id, b.blocker, b.feature?.id, b.state])).toEqual([
			['2', '11', '10', 'queued'],
			['3', '11', '10', 'queued'],
			['3', '12', '10', 'queued']
		]);
		expect(featureOf.mock.calls).toEqual([['11'], ['12']]);
		expect(standing.mock.calls).toEqual([['10']]);
		expect(openPull).toHaveBeenCalledTimes(1);
	});

	it('names every Blocking Feature, each with where it stands', async () => {
		const { tracker, host } = world(['go']);
		tracker
			.add({ id: '31', title: 'A third Ticket' })
			.add({ id: '30', title: 'Third Feature', signals: ['human'], children: ['31'] });
		await tracker.block('3', '31');
		expect((await read(tracker, host)).map((b) => [b.ticket.id, b.feature?.id, b.state])).toEqual([
			['2', '10', 'queued'],
			['3', '30', 'waiting']
		]);
	});

	it('reads one level only: what the Blocking Feature itself waits on is not followed', async () => {
		const { tracker, host } = world(['go']);
		tracker
			.add({ id: '41', title: 'Far Ticket' })
			.add({ id: '40', title: 'Far Feature', children: ['41'] });
		await tracker.block('11', '41');
		await draft(host, '40', 'Far Feature');
		const featureOf = vi.spyOn(tracker, 'featureOf');
		const standing = vi.spyOn(tracker, 'standing');
		expect(await read(tracker, host)).toEqual([{ ...WAITS, pull: null, state: 'queued' }]);
		expect(featureOf.mock.calls).toEqual([['11']]);
		expect(standing.mock.calls).toEqual([['10']]);
	});

	it('leaves out a closed blocker, a blocker of its own Feature and a closed Ticket', async () => {
		const { tracker, host } = world();
		tracker
			.close('11')
			.add({ id: '4', title: 'Done', open: false, blockedBy: ['10'] })
			.add({ id: '1', title: 'Our Feature', signals: ['go'], children: ['2', '3', '4'] });
		await tracker.block('3', '2');
		expect(await read(tracker, host)).toEqual([]);
	});

	it('gives no Blocking Feature and no state on a Tracker without featureOf', async () => {
		const { tracker, host } = world(['go']);
		const found = await blockingFeatures(
			await tracker.tickets('1'),
			{ standing: tracker.standing },
			host
		);
		expect(found).toEqual([
			{ ticket: { id: '2', title: 'Ours' }, blocker: '11', feature: null, pull: null, state: null }
		]);
	});

	it('names only the blocker when the Tracker cannot read it, and goes on', async () => {
		const { tracker, host } = world(['go']);
		tracker
			.add({ id: '31', title: 'A third Ticket' })
			.add({ id: '30', title: 'Third', children: ['31'] });
		await tracker.block('3', '31');
		const featureOf = (id: string) =>
			id === '11' ? Promise.reject(new Error('no such item')) : tracker.featureOf(id);
		const found = await blockingFeatures(
			await tracker.tickets('1'),
			{ standing: tracker.standing, featureOf },
			host
		);
		expect(found.map((b) => [b.blocker, b.feature?.id, b.state])).toEqual([
			['11', undefined, null],
			['31', '30', 'no-go']
		]);
	});

	it('names a blocker as before when the Tracker throws before it answers, as the fake does for an item it lacks', async () => {
		const { tracker, host } = world();
		await tracker.block('3', '11');
		const featureOf = (id: string) => {
			if (id === '11') throw new Error('no such item');
			return tracker.featureOf(id);
		};
		const found = await blockingFeatures(
			await tracker.tickets('1'),
			{ standing: tracker.standing, featureOf },
			host
		);
		expect(found.map((b) => [b.ticket.id, b.blocker, b.state])).toEqual([
			['2', '11', null],
			['3', '11', null]
		]);
	});

	it('changes no Signal and posts nothing', async () => {
		const { tracker, host } = world(['go']);
		await draft(host, '10', 'Other Feature');
		const before = JSON.stringify([...tracker.items.values()]);
		const comments = host.pulls.map((p) => p.comments.length);
		await read(tracker, host);
		expect(JSON.stringify([...tracker.items.values()])).toBe(before);
		expect(host.pulls.map((p) => p.comments.length)).toEqual(comments);
	});
});

describe('blockerWaits', () => {
	const ticket = (id: string, open: boolean, blockedBy: [string, boolean][]) => ({
		id,
		title: `T${id}`,
		open,
		blockedBy: blockedBy.map(([by, isOpen]) => ({ id: by, open: isOpen }))
	});

	it("gives each open Ticket's wait on an open blocker outside the Feature, in order", () => {
		const tickets = [
			ticket('2', true, [
				['11', true],
				['3', true],
				['12', false],
				['13', true]
			]),
			ticket('3', true, []),
			ticket('4', false, [['14', true]])
		];
		// #3 is the Feature's own, #12 is closed, and #4 is closed, so its wait is no wait
		expect(blockerWaits(tickets).map((w) => [w.ticket.id, w.blocker])).toEqual([
			['2', '11'],
			['2', '13']
		]);
	});

	it('picks the waits blockingFeatures reads, so the page and the build agree', async () => {
		const { tracker, host } = world();
		const tickets = await tracker.tickets('1');
		expect(blockerWaits(tickets).map((w) => w.blocker)).toEqual(
			(await blockingFeatures(tickets, tracker, host)).map((b) => b.blocker)
		);
	});
});

describe('everyTicketWaits', () => {
	it('is false while an open Ticket can still be built', async () => {
		const { tracker, host } = world();
		const tickets = await tracker.tickets('1');
		expect(everyTicketWaits(tickets, await blockingFeatures(tickets, tracker, host))).toBe(false);
	});

	it('is true when every open Ticket waits, itself or through a Ticket of the Feature that does', async () => {
		const { tracker, host } = world();
		// #3 waits for #2, which waits on Feature #10
		await tracker.block('3', '2');
		const tickets = await tracker.tickets('1');
		expect(everyTicketWaits(tickets, await blockingFeatures(tickets, tracker, host))).toBe(true);
	});

	it('leaves a closed Ticket out, and is false with no open Ticket', async () => {
		const { tracker, host } = world();
		tracker.close('3');
		const tickets = await tracker.tickets('1');
		expect(everyTicketWaits(tickets, await blockingFeatures(tickets, tracker, host))).toBe(true);
		tracker.close('2');
		const none = await tracker.tickets('1');
		expect(everyTicketWaits(none, [])).toBe(false);
	});

	it('says the same of the waits blockerWaits picks from the Tickets alone, as the claim asks, even where a blocker cannot be read', async () => {
		const { tracker, host } = world();
		const refusing = {
			standing: tracker.standing,
			featureOf: () => Promise.reject(new Error('the Tracker refused'))
		};
		const both = async () => {
			const tickets = await tracker.tickets('1');
			const reader = await blockingFeatures(tickets, refusing, host);
			return [everyTicketWaits(tickets, blockerWaits(tickets)), everyTicketWaits(tickets, reader)];
		};
		// #3 can still be built, until it waits for #2, which waits on Feature #10
		expect(await both()).toEqual([false, false]);
		await tracker.block('3', '2');
		expect(await both()).toEqual([true, true]);
	});
});
