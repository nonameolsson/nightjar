// Why a run would hand a Feature back as it takes it, read ahead of the run over the fakes.
import { describe, expect, it } from 'vitest';
import { handBackWhy, unbuildableWhy } from './claim.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTracker } from './fakes/tracker.js';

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

	it('says what is wrong with the Feature’s own body before it reads a Ticket', async () => {
		const tracker = feature(['41'], '**Repo:** not a repo name').add({ id: '41', title: 'Model' });
		const why = await whyBack(tracker, '40');
		expect(why).not.toBeNull();
		expect(why).toBe(unbuildableWhy({ id: '40', body: '**Repo:** not a repo name' }));
	});
});
