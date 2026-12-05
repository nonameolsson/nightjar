// What the Azure Boards Tracker does beyond the contract, over a fake Azure DevOps.
import { describe, expect, it } from 'vitest';
import { DEFAULT_SIGNAL_NAMES } from '../signals.js';
import { AzureDevOpsApi, AzureDevOpsFailure } from './api.js';
import { FakeAzureDevOps, type FakeProcess } from './fake-azure-devops.js';
import { AzureBoardsTracker } from './tracker.js';

const ANN = 'ann@contoso.com';

function setUp(trusted?: readonly string[]) {
	const ado = new FakeAzureDevOps('contoso', 'Fabrikam', ANN);
	const api = new AzureDevOpsApi('contoso', ado.signIn(), ado.request);
	const tracker = new AzureBoardsTracker(
		api,
		{ project: 'Fabrikam', featureType: 'Product Backlog Item' },
		DEFAULT_SIGNAL_NAMES,
		trusted
	);
	return { ado, tracker };
}

describe('AzureBoardsTracker', () => {
	it("gives the name and identity id its trust check reads as the signed-in person's account", async () => {
		const { tracker } = setUp();
		// the fake gives the person it was made for the first identity it makes
		expect(await tracker.account()).toEqual({
			name: ANN,
			id: '00000000-0000-0000-0000-000000000001'
		});
		expect((await tracker.account()).name).toBe(await tracker.me());
	});

	it("never reads or sets a work item's state: a closed item is one Azure DevOps has stamped closed", async () => {
		const { ado, tracker } = setUp();
		const feature = ado.workItem({
			type: 'Product Backlog Item',
			title: 'Feature',
			assignedTo: ANN,
			tags: [DEFAULT_SIGNAL_NAMES.go],
			state: 'Removed'
		});
		const done = ado.workItem({ type: 'Task', title: 'Done', state: 'Active', closed: true });
		const open = ado.workItem({ type: 'Task', title: 'Open', state: 'Done' });
		ado.addChild(feature, done);
		ado.addChild(feature, open);
		ado.precede(done, open);
		ado.say(open, ANN, 'A question.');

		expect((await tracker.assignedFeatures(ANN)).map((f) => f.id)).toEqual([String(feature)]);
		expect(
			(await tracker.tickets(String(feature))).map((t) => [t.title, t.open, t.blockedBy])
		).toEqual([
			['Done', false, []],
			['Open', true, [{ id: String(done), open: false }]]
		]);
		await tracker.feature(String(feature));
		await tracker.comments(String(open));
		await tracker.addSignal(String(open), 'working');
		await tracker.removeSignal(String(open), 'working');
		await tracker.comment(String(open), 'An answer.');
		expect(ado.asked.length).toBeGreaterThan(0);
		for (const call of ado.asked) {
			expect(`${call.url} ${JSON.stringify(call.body)}`).not.toMatch(/state/i);
		}
	});

	it('counts a Feature in two calls however many Tickets it has, and looks up no blockers', async () => {
		const { ado, tracker } = setUp();
		const feature = ado.workItem({ type: 'Product Backlog Item', title: 'Feature' });
		const kids = [0, 1, 2, 3, 4].map((n) =>
			ado.workItem({ type: 'Task', title: `T${String(n)}`, closed: n < 2 })
		);
		for (const k of kids) ado.addChild(feature, k);
		ado.precede(kids[0] as number, kids[4] as number);
		const before = ado.asked.length;
		const got = await tracker.ticketCounts([String(feature)]);
		expect(got.get(String(feature))).toEqual({ total: 5, closed: 2 });
		const calls = ado.asked.slice(before);
		expect(calls).toHaveLength(2);
		expect(calls.every((c) => c.method === 'GET')).toBe(true);
	});

	it("lists a person's Shelf from the open items of featureType, one with no Tickets too, changed last first", async () => {
		const { ado, tracker } = setUp();
		const mine = (title: string, more: { tags?: string[]; closed?: boolean } = {}) =>
			ado.workItem({ type: 'Product Backlog Item', title, assignedTo: ANN, ...more });
		const planned = mine('Planned');
		const bare = mine('No Tickets yet', { tags: ['someday'] });
		mine('Given the Go', { tags: [DEFAULT_SIGNAL_NAMES.go] });
		mine('Closed', { closed: true });
		ado.workItem({ type: 'Task', title: 'A Task of mine', assignedTo: ANN });
		ado.addChild(planned, ado.workItem({ type: 'Task', title: 'Ticket' }));
		const shelf = await tracker.shelf(ANN, 50);
		expect(shelf.features.map((f) => [f.title, f.hasTickets])).toEqual([
			// linking a Ticket changed it after the other was made
			['Planned', true],
			['No Tickets yet', false]
		]);
		expect(shelf.total).toBe(2);
		await tracker.comment(String(bare), 'Next week.');
		expect((await tracker.shelf(ANN, 1)).features.map((f) => f.id)).toEqual([String(bare)]);
		for (const call of ado.asked) {
			expect(`${call.url} ${JSON.stringify(call.body)}`).not.toMatch(/state/i);
		}
	});

	it('references a Ticket as AB#<id>, which the Azure Boards app links from a pull request', () => {
		const { tracker } = setUp();
		expect(tracker.reference('42')).toEqual({ id: '42', text: 'AB#42' });
	});

	it('trusts the sign-in names on the trusted list in any case, and no Contributor besides', async () => {
		const { ado, tracker } = setUp(['Bob@Contoso.com']);
		ado.join('bob@contoso.com', { contributor: false });
		const id = ado.workItem({ type: 'Task', title: 'A Ticket' });
		ado.say(id, 'bob@contoso.com', 'Do it this way.');
		ado.say(id, ANN, 'No, that way.');
		expect((await tracker.comments(String(id))).map((c) => [c.author, c.trusted])).toEqual([
			['bob@contoso.com', true],
			[ANN, false]
		]);
	});

	it('asks again who is trusted after a read that failed, so one fault does not last the whole watch', async () => {
		const { ado, tracker } = setUp();
		const id = ado.workItem({ type: 'Task', title: 'A Ticket' });
		ado.say(id, ANN, 'Go on.');
		ado.failNext(/identities\?searchFilter/, 503);
		await expect(tracker.comments(String(id))).rejects.toThrow(/HTTP 503/);
		ado.failNext(/identities\?identityIds/, 503);
		await expect(tracker.comments(String(id))).rejects.toThrow(/HTTP 503/);
		expect((await tracker.comments(String(id))).map((c) => c.trusted)).toEqual([true]);
	});

	it("asks for the signed-in person's Features as @Me, so no spelling of their name can miss them", async () => {
		const { ado, tracker } = setUp();
		await tracker.assignedFeatures(await tracker.me());
		await tracker.assignedFeatures('bob@contoso.com');
		const queries = ado.asked.flatMap((a) =>
			a.url.includes('/wiql') ? [(a.body as { query: string }).query] : []
		);
		expect(queries.map((q) => /\[System\.AssignedTo\] = (\S+)/.exec(q)?.[1])).toEqual([
			'@Me',
			"'bob@contoso.com'"
		]);
	});

	it('finds the Features of a person whose sign-in name holds a quote', async () => {
		const { ado, tracker } = setUp();
		const person = "o'neil@contoso.com";
		const feature = ado.workItem({
			type: 'Product Backlog Item',
			title: 'Theirs',
			assignedTo: person,
			tags: [DEFAULT_SIGNAL_NAMES.go]
		});
		ado.addChild(feature, ado.workItem({ type: 'Task', title: 'A Ticket' }));
		expect((await tracker.assignedFeatures(person)).map((f) => f.id)).toEqual([String(feature)]);
	});

	it('reads a description written in the HTML editor as plain text, so its Model line still reads', async () => {
		const { ado, tracker } = setUp();
		const id = ado.workItem({
			type: 'Product Backlog Item',
			title: 'A spec',
			html: true,
			description:
				'<div>Build the <b>thing</b>.</div><div><br></div><div><b>Model:</b> opus</div>' +
				'<ul><li>one</li><li>two &amp; three &lt;four&gt;</li></ul>'
		});
		expect((await tracker.feature(String(id))).body).toBe(
			'Build the thing.\n\nModel: opus\n- one\n- two & three <four>'
		);
	});

	it('reads a comment written in the HTML editor as plain text, keeping where a link goes', async () => {
		const { ado, tracker } = setUp();
		const id = ado.workItem({ type: 'Task', title: 'A Ticket' });
		ado.say(id, ANN, '<div>Use the <a href="https://example.com/api">old API</a>.</div>', {
			html: true
		});
		expect((await tracker.comments(String(id))).map((c) => c.body)).toEqual([
			'Use the [old API](https://example.com/api).'
		]);
	});

	it.each([
		['Stack Rank', 'Microsoft.VSTS.Common.StackRank'],
		['Backlog Priority', 'Microsoft.VSTS.Common.BacklogPriority']
	])(
		'gives the Tickets in the order of the backlog, by %s, and those not yet ordered last, as linked',
		async (_name, field) => {
			const { ado, tracker } = setUp();
			const feature = ado.workItem({ type: 'Product Backlog Item', title: 'Feature' });
			const unranked = ado.workItem({ type: 'Task', title: 'Not ordered yet' });
			const second = ado.workItem({ type: 'Task', title: 'Second', rank: { field, value: 2000 } });
			const first = ado.workItem({ type: 'Task', title: 'First', rank: { field, value: 1000 } });
			const later = ado.workItem({ type: 'Task', title: 'Also not ordered' });
			for (const child of [unranked, second, first, later]) ado.addChild(feature, child);
			expect((await tracker.tickets(String(feature))).map((t) => t.title)).toEqual([
				'First',
				'Second',
				'Not ordered yet',
				'Also not ordered'
			]);
		}
	);

	it('breaks rank ties by link order when the API answers the children in another order', async () => {
		const { ado, tracker } = setUp();
		ado.replyById = true;
		const field = 'Microsoft.VSTS.Common.StackRank';
		const feature = ado.workItem({ type: 'Product Backlog Item', title: 'Feature' });
		const unrankedB = ado.workItem({ type: 'Task', title: 'Unranked B' });
		const tiedB = ado.workItem({ type: 'Task', title: 'Tied B', rank: { field, value: 1000 } });
		const unrankedA = ado.workItem({ type: 'Task', title: 'Unranked A' });
		const tiedA = ado.workItem({ type: 'Task', title: 'Tied A', rank: { field, value: 1000 } });
		for (const child of [tiedA, unrankedA, tiedB, unrankedB]) ado.addChild(feature, child);
		expect((await tracker.tickets(String(feature))).map((t) => t.title)).toEqual([
			'Tied A',
			'Tied B',
			'Unranked A',
			'Unranked B'
		]);
	});

	it('lists the open Sweeps for the Fleet: items one level above the Feature type that carry a Repos line', async () => {
		const ado = new FakeAzureDevOps('contoso', 'Fabrikam', ANN);
		const tracker = new AzureBoardsTracker(
			new AzureDevOpsApi('contoso', ado.signIn(), ado.request),
			{ project: 'Fabrikam', featureType: 'Feature' },
			DEFAULT_SIGNAL_NAMES
		);
		const first = ado.workItem({ type: 'Epic', title: 'One', description: '**Repos:** app, api' });
		const second = ado.workItem({
			type: 'Epic',
			title: 'Two',
			description: 'Rename.\n\n**Repos:** web'
		});
		// the word alone is no Repos line, a closed Sweep is not shown, and a Feature is not one level above itself
		ado.workItem({ type: 'Epic', title: 'No line', description: 'The Repos are many.' });
		ado.workItem({ type: 'Epic', title: 'Done', description: '**Repos:** app', closed: true });
		ado.workItem({ type: 'Feature', title: 'A Feature', description: '**Repos:** app' });
		expect(await tracker.sweeps()).toEqual([String(first), String(second)]);
	});

	describe('closeFeature', () => {
		const stateOfAfterClosing = async (
			process: FakeProcess,
			type: string
		): Promise<[string | undefined, boolean]> => {
			const { ado, tracker } = setUp();
			ado.process = process;
			const id = ado.workItem({ type, title: 'Base is red', state: 'New' });
			await tracker.closeFeature(String(id));
			return [ado.stateOf(id), ado.isClosed(id)];
		};

		it("moves the work item to its type's completed state, and Azure DevOps stamps it closed", async () => {
			expect(await stateOfAfterClosing({ system: 'Agile' }, 'Feature')).toEqual(['Closed', true]);
			expect(await stateOfAfterClosing({ system: 'Scrum' }, 'Feature')).toEqual(['Done', true]);
			expect(await stateOfAfterClosing({ system: 'Scrum' }, 'Product Backlog Item')).toEqual([
				'Done',
				true
			]);
			expect(await stateOfAfterClosing({ system: 'CMMI' }, 'Requirement')).toEqual([
				'Closed',
				true
			]);
			expect(await stateOfAfterClosing({ system: 'Basic' }, 'Issue')).toEqual(['Done', true]);
			expect(
				await stateOfAfterClosing({ inherited: 'Fabrikam', from: 'Scrum' }, 'Feature')
			).toEqual(['Done', true]);
		});

		it('reads the completed state from the work item type, the one whose category is Completed', async () => {
			const { ado, tracker } = setUp();
			ado.setStates('Feature', [
				{ name: 'Proposed', category: 'Proposed' },
				{ name: 'Shipped', category: 'Completed' },
				{ name: 'Cut', category: 'Removed' }
			]);
			const id = ado.workItem({ type: 'Feature', title: 'Base is red' });
			await tracker.closeFeature(String(id));
			expect(ado.stateOf(id)).toBe('Shipped');
			// it is never moved to Removed, which rules the item out
			expect(ado.asked.map((c) => [c.method, c.body])).toContainEqual([
				'PATCH',
				[{ op: 'add', path: '/fields/System.State', value: 'Shipped' }]
			]);
		});

		it('changes nothing else on the work item and nothing on any other', async () => {
			const { ado, tracker } = setUp();
			const id = ado.workItem({
				type: 'Feature',
				title: 'Base is red',
				assignedTo: ANN,
				tags: ['someday']
			});
			const other = ado.workItem({ type: 'Feature', title: 'Another' });
			await tracker.closeFeature(String(id));
			expect(ado.tagsOf(id)).toEqual(['someday']);
			expect(ado.stateOf(other)).toBe('New');
			expect(ado.isClosed(other)).toBe(false);
		});

		it('leaves a work item already in a closed state as it is, and sends no change', async () => {
			const { ado, tracker } = setUp();
			const id = ado.workItem({ type: 'Feature', title: 'Done', state: 'Removed', closed: true });
			await tracker.closeFeature(String(id));
			expect(ado.stateOf(id)).toBe('Removed');
			expect(ado.asked.filter((c) => c.method === 'PATCH')).toEqual([]);
		});

		it('is a fault, naming the type, when the type has no completed state', async () => {
			const { ado, tracker } = setUp();
			ado.setStates('Feature', [{ name: 'New', category: 'Proposed' }]);
			const id = ado.workItem({ type: 'Feature', title: 'Base is red' });
			await expect(tracker.closeFeature(String(id))).rejects.toThrow(
				/Feature has no completed state/
			);
			expect(ado.stateOf(id)).toBe('New');
		});

		it('is a fault, naming the work item, when Azure DevOps refuses the change', async () => {
			const { ado, tracker } = setUp();
			const id = ado.workItem({ type: 'Feature', title: 'Base is red' });
			ado.failNext(/workitems\/1\?/, 403);
			const closing = tracker.closeFeature(String(id));
			await expect(closing).rejects.toThrow(AzureDevOpsFailure);
			await expect(closing).rejects.toThrow(/set work item 1 to Closed/);
			expect(ado.isClosed(id)).toBe(false);
		});

		it('refuses an id that is no work item number', async () => {
			const { tracker } = setUp();
			await expect(tracker.closeFeature('PROJ-1')).rejects.toThrow(AzureDevOpsFailure);
		});
	});
	describe('rewriteFeature', () => {
		it('rewrites the title and description as Markdown, and leaves the state, tags, assignee and every other work item as they are', async () => {
			const { ado, tracker } = setUp();
			const id = ado.workItem({
				type: 'Feature',
				title: 'Base is red',
				description: 'old',
				assignedTo: ANN,
				tags: ['someday']
			});
			const other = ado.workItem({ type: 'Feature', title: 'Another', description: 'same' });
			await tracker.rewriteFeature(String(id), { title: 'Base is green', body: 'new **body**' });
			expect(await tracker.feature(String(id))).toMatchObject({
				title: 'Base is green',
				body: 'new **body**'
			});
			expect(ado.tagsOf(id)).toEqual(['someday']);
			expect(ado.stateOf(id)).toBe('New');
			expect(await tracker.feature(String(other))).toMatchObject({
				title: 'Another',
				body: 'same'
			});
		});

		it('is a fault, naming the work item, when Azure DevOps refuses the change, and refuses an id that is no work item number', async () => {
			const { ado, tracker } = setUp();
			const id = ado.workItem({ type: 'Feature', title: 'Base is red' });
			ado.failNext(/workitems\/1\?/, 403);
			await expect(tracker.rewriteFeature(String(id), { title: 't', body: 'b' })).rejects.toThrow(
				/rewrite work item 1/
			);
			await expect(tracker.rewriteFeature('PROJ-1', { title: 't', body: 'b' })).rejects.toThrow(
				AzureDevOpsFailure
			);
		});
	});
});
