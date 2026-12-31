// Why a run would hand a Feature back as it takes it, read ahead of the run over the fakes.
import { describe, expect, it } from 'vitest';
import { claimStop, handBackWhy, unbuildable } from './claim.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTracker } from './fakes/tracker.js';
import type { RepoReach } from './repo-line.js';

const NOT_READY =
	'It does not carry the ready Signal, so a build skips it; give it the Signal or close it.';

// why ann's run would hand Feature `id` of `tracker` back
async function whyBack(tracker: FakeTracker, id: string) {
	const listed = await tracker.assignedFeatures('ann');
	const feature = listed.find((f) => f.id === id);
	if (feature === undefined) throw new Error(`#${id} is not in the Queue`);
	return handBackWhy({ tracker, codeHost: new FakeCodeHost(), workflows: [] }, feature);
}

// Feature #40 of ann's with the Go and these Tickets
const feature = (children: readonly string[], body?: string) =>
	new FakeTracker('ann').add({
		id: '40',
		title: 'Audit',
		assignees: ['ann'],
		signals: ['go'],
		children: [...children],
		...(body === undefined ? {} : { body })
	});

describe('what a stop at claim says to change', () => {
	it('puts each gap of the Ticket contract on the item that has it', async () => {
		const tracker = feature(['41']).add({ id: '41', title: 'Model' });
		const [one] = await tracker.assignedFeatures('ann');
		if (one === undefined) throw new Error('no Feature in the Queue');
		const stop = claimStop(one, await tracker.tickets('40'), [], (id) => `#${id}`);
		expect(stop).toMatchObject({ kind: 'contract', gaps: [{ on: '41', gap: { kind: 'ready' } }] });
	});

	it('names the line that cannot be used, with what it was written as', () => {
		const unusable = (body: string) => unbuildable({ id: '40', body })?.unusable;
		expect(unusable('**Base:** a..b')).toEqual({ kind: 'base', named: 'a..b' });
		expect(unusable('**Repo:**')).toEqual({ kind: 'noRepo' });
		expect(unusable('**Repo:** not a repo')).toEqual({ kind: 'badRepo', named: 'not a repo' });
		expect(unbuildable({ id: '40', body: 'Nothing to say.' })).toBeNull();
	});
});

describe('handBackWhy', () => {
	it('is null for a Feature a run would build, and writes nothing', async () => {
		const tracker = feature(['41']).add({ id: '41', title: 'Model', signals: ['ready'] });
		const before = structuredClone([...tracker.items.values()]);
		expect(await whyBack(tracker, '40')).toBeNull();
		expect([...tracker.items.values()]).toEqual(before);
	});

	it('names each Ticket that fails the Ticket contract, with its fix', async () => {
		const tracker = feature(['41', '42'])
			.add({ id: '41', title: 'Model' })
			.add({ id: '42', title: 'View' });
		expect(await whyBack(tracker, '40')).toBe(`#41: ${NOT_READY} #42: ${NOT_READY}`);
	});

	it('names the Ticket and what it waits on when every open Ticket waits on another Feature', async () => {
		const tracker = feature(['41'])
			.add({ id: '41', title: 'Model', signals: ['ready'], blockedBy: ['12'] })
			.add({ id: '10', title: 'First', assignees: ['ann'], children: ['12'] })
			.add({ id: '12', title: 'Base', signals: ['ready'] });
		const why = await whyBack(tracker, '40');
		expect(why).toMatch(/^#41: /);
		expect(why).toContain('#12');
	});

	it('is null when one Ticket waits on another Feature and another can be built', async () => {
		const tracker = feature(['41', '42'])
			.add({ id: '41', title: 'Model', signals: ['ready'], blockedBy: ['12'] })
			.add({ id: '42', title: 'View', signals: ['ready'] })
			.add({ id: '12', title: 'Base', signals: ['ready'] });
		expect(await whyBack(tracker, '40')).toBeNull();
	});

	it('names no Ticket for a lone issue, which is its own', async () => {
		const tracker = new FakeTracker('ann').add({
			id: '9',
			title: 'Fix a typo',
			body: 'No criteria.',
			assignees: ['ann'],
			signals: ['go']
		});
		expect(await whyBack(tracker, '9')).toMatch(/^It has no "Acceptance criteria" heading/);
	});

	describe('the Workflow line of a Feature, where the run builds in many repos', () => {
		const OWNER: RepoReach = { own: 'o/app', others: true, owner: true };
		const why = (id: string, repo = '') =>
			handBackWhy(
				{
					tracker: new FakeTracker('ann')
						.add({ id, title: 'Audit', assignees: ['ann'], signals: ['go'], children: ['41'] })
						.add({ id: '41', title: 'Model', signals: ['ready'] }),
					codeHost: new FakeCodeHost(),
					workflows: ['quick'],
					reach: OWNER
				},
				{ id, title: 'Audit', body: `**Workflow:** theirs\n${repo}` }
			);

		it('is held against the Home repo’s Workflows when it builds there', async () => {
			expect(await why('40')).toContain('names `theirs`, which factory.json does not have');
			expect(await why('o/other#40', '**Repo:** app')).toContain('names `theirs`');
		});

		it('is not checked when it builds in another repo, whose own Workflows the run reads', async () => {
			expect(await why('o/other#40')).toBeNull();
			expect(await why('40', '**Repo:** other')).toBeNull();
		});
	});

	it('says what is wrong with the Feature’s own body before it reads a Ticket', async () => {
		const tracker = feature(['41'], '**Repo:** not a repo name').add({ id: '41', title: 'Model' });
		expect(await whyBack(tracker, '40')).toBe(
			'its `**Repo:**` line names `not a repo name`, which is no repo name'
		);
	});
});
