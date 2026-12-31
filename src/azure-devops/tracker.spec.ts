// What the Azure Boards Tracker does beyond the contract, over a fake Azure DevOps.
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ticketGosOf } from '../go-move.js';
import { EXPLORATION_MARKER, explorationText } from '../explore.js';
import { handBackCommentText, setupWords } from '../hand-back.js';
import { notBuildingOf } from '../not-building.js';
import { DEFAULT_SIGNAL_NAMES } from '../signals.js';
import { defined } from '../fakes/defined.js';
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

	it('posts the Details of a Hand-back comment last under a plain heading, as it cannot fold text', async () => {
		const { ado, tracker } = setUp();
		const id = ado.workItem({ type: 'Product Backlog Item', title: 'Feature' });
		const comment = handBackCommentText(
			{
				words: setupWords({
					signals: DEFAULT_SIGNAL_NAMES,
					command: 'npm ci',
					built: 0,
					output: 'npm ERR! network'
				})
			},
			'machine'
		);
		await tracker.comment(String(id), comment);
		const [posted = ''] = (await tracker.comments(String(id))).map((c) => c.body);
		expect(posted).not.toContain('<details>');
		expect(posted).toContain('**Details**\n\n```\nnpm ERR! network\n```');
		expect(posted.indexOf('**Details**')).toBeGreaterThan(posted.indexOf('Why Nightjar stops'));
	});

	it("posts an Exploration's write-up with no fold tags, all of it under its headings", async () => {
		const { ado, tracker } = setUp();
		const id = ado.workItem({ type: 'Product Backlog Item', title: 'A bug' });
		const text = explorationText(
			{
				cause: 'The cache is keyed by title.',
				ruledOut: [],
				reproduction: { steps: ['Save it twice'], failingTest: null },
				fix: 'Key it by id.',
				sideEffects: [],
				confidence: 'high',
				reversible: true,
				blastRadius: []
			},
			DEFAULT_SIGNAL_NAMES
		);
		await tracker.comment(String(id), text);
		const [posted = ''] = (await tracker.comments(String(id))).map((c) => c.body);
		expect(posted).not.toMatch(/<\/?(?:details|summary)>/);
		expect(posted).toContain('### Reproduction\n\n1. Save it twice');
		expect(posted).toContain('### Probable fix\n\nKey it by id.');
		expect(posted).toContain(EXPLORATION_MARKER);
	});

	it('counts a Feature in two calls however many Tickets it has, and looks up no blockers', async () => {
		const { ado, tracker } = setUp();
		const feature = ado.workItem({ type: 'Product Backlog Item', title: 'Feature' });
		const kids = [0, 1, 2, 3, 4].map((n) =>
			ado.workItem({ type: 'Task', title: `T${String(n)}`, closed: n < 2 })
		);
		for (const k of kids) ado.addChild(feature, k);
		ado.precede(defined(kids[0], 'first Ticket'), defined(kids[4], 'last Ticket'));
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

	it('lists every open item that carries the Go, whoever it is assigned to, and names each a run of ann will not build', async () => {
		const { ado, tracker } = setUp();
		const go = [DEFAULT_SIGNAL_NAMES.go];
		const feature = (title: string, assignedTo?: string) =>
			ado.workItem({
				type: 'Product Backlog Item',
				title,
				tags: go,
				...(assignedTo === undefined ? {} : { assignedTo })
			});
		const mine = feature('Mine', ANN);
		const nobody = feature('Nobody’s');
		const theirs = feature('Bob’s', 'bob@contoso.com');
		for (const f of [mine, nobody, theirs]) {
			ado.addChild(f, ado.workItem({ type: 'Task', title: `Ticket of ${String(f)}` }));
		}
		// the Go on a Ticket of a Feature of ann's, and on a Feature that is closed
		const ticket = ado.workItem({ type: 'Task', title: 'Ticket with the Go', tags: go });
		const owner = ado.workItem({ type: 'Product Backlog Item', title: 'Owner', assignedTo: ANN });
		ado.addChild(owner, ticket);
		ado.workItem({ type: 'Product Backlog Item', title: 'Closed', tags: go, closed: true });

		const carriers = await tracker.carryingGo();
		expect(carriers.map((c) => [c.id, c.kind, c.assignees])).toEqual([
			[String(mine), 'feature', [ANN]],
			[String(nobody), 'feature', []],
			[String(theirs), 'feature', ['bob@contoso.com']],
			[String(ticket), 'ticket', []]
		]);
		expect(carriers.find((c) => c.kind === 'ticket')?.feature).toBe(String(owner));

		const listed = await tracker.assignedFeatures(ANN);
		const { items, cannotSee } = await notBuildingOf({ tracker, person: ANN }, listed);
		expect(cannotSee).toBe(false);
		expect(items.map((i) => [i.id, i.why])).toEqual([
			[String(nobody), 'carries the Go but is assigned to nobody; assign it to yourself'],
			[
				String(theirs),
				'carries the Go but is assigned to @bob@contoso.com; a run of theirs builds it'
			],
			[
				String(ticket),
				`the Go is on Ticket #${String(ticket)}; put it on its Feature, #${String(owner)} (a run does not move it: the Tracker keeps no record of who gave the Go)`
			]
		]);
		expect(listed.map((f) => f.id)).toEqual([String(mine)]);
	});

	it('names no Feature for an item with the Go whose parent is of another type, so a run never moves the Go to an Epic', async () => {
		const { ado, tracker } = setUp();
		ado.join('cat@contoso.com', { contributor: true });
		const epic = ado.workItem({ type: 'Epic', title: 'Above' });
		const story = ado.workItem({ type: 'Bug', title: 'A bug under an Epic', assignedTo: ANN });
		ado.addChild(epic, story);
		ado.tag(story, DEFAULT_SIGNAL_NAMES.go, 'cat@contoso.com');

		const [carrier, ...rest] = await tracker.carryingGo();
		expect(rest).toEqual([]);
		expect(carrier).toMatchObject({ id: String(story), kind: 'ticket' });
		expect(carrier).not.toHaveProperty('feature');
		const { items, moves } = await notBuildingOf({ tracker, person: ANN }, []);
		expect(moves).toEqual([]);
		expect(items.map((i) => i.why)).toEqual([
			`the Go is on Ticket #${String(story)}; take it off and give it to a Feature (a run does not move it: the Tracker names no Feature of it that this run reaches)`
		]);
	});

	it('names a Sweep that carries the Go as a Sweep, not as a Ticket', async () => {
		const { ado, tracker } = setUp();
		const sweep = ado.workItem({
			type: 'Feature',
			title: 'Use the logger',
			description: '**Repos:** app, api',
			assignedTo: ANN,
			tags: [DEFAULT_SIGNAL_NAMES.go]
		});
		const carriers = await tracker.carryingGo();
		expect(carriers.map((c) => c.kind)).toEqual(['feature']);
		// a run has no Go on a Ticket to move or to speak of
		expect(await ticketGosOf(tracker, carriers)).toEqual({ moves: [], left: [] });
		const { items } = await notBuildingOf({ tracker, person: ANN }, []);
		const id = String(sweep);
		expect(items.map((i) => i.why)).toEqual([
			`carries the Go, but #${id} is a Sweep, as its \`**Repos:**\` line says, and a Sweep is never built. Run \`nightjar sweep ${id}\` to make its Features, and build those.`
		]);
	});

	it('lists an item of another type with no parent that carries the Go, as nothing builds it', async () => {
		const { ado, tracker } = setUp();
		const bug = ado.workItem({
			type: 'Bug',
			title: 'A bug on its own',
			assignedTo: ANN,
			tags: [DEFAULT_SIGNAL_NAMES.go]
		});
		expect(await tracker.assignedFeatures(ANN)).toEqual([]);
		const { items, moves } = await notBuildingOf({ tracker, person: ANN }, []);
		expect(moves).toEqual([]);
		expect(items).toEqual([
			{
				id: String(bug),
				title: 'A bug on its own',
				why: `the Go is on Ticket #${String(bug)}; take it off and give it to a Feature (a run does not move it: the Tracker names no Feature of it that this run reaches)`
			}
		]);
	});

	describe('goGivenBy', () => {
		const ticket = (ado: FakeAzureDevOps) => ado.workItem({ type: 'Task', title: 'A Ticket' });

		it('names the person who last added the Go tag, by their sign-in name, from the work item’s updates', async () => {
			const { ado, tracker } = setUp();
			const item = ticket(ado);
			ado.tag(item, 'ready-for-agent', 'bea@contoso.com');
			ado.tag(item, DEFAULT_SIGNAL_NAMES.go, 'cat@contoso.com');
			expect(await tracker.goGivenBy(String(item))).toBe('cat@contoso.com');
			// a person puts it on again after it came off: the latest counts
			await tracker.removeSignal(String(item), 'go');
			ado.tag(item, DEFAULT_SIGNAL_NAMES.go, 'dan@contoso.com');
			expect(await tracker.goGivenBy(String(item))).toBe('dan@contoso.com');
		});

		it('names the signed-in person, by the name `me` gives, for a Go the run itself put on', async () => {
			const { ado, tracker } = setUp();
			const item = ticket(ado);
			await tracker.addSignal(String(item), 'go');
			expect(await tracker.goGivenBy(String(item))).toBe(ANN);
		});

		it('answers null for a tag the work item was made with, which no update shows added', async () => {
			const { ado, tracker } = setUp();
			const item = ado.workItem({
				type: 'Task',
				title: 'Made with it',
				tags: [DEFAULT_SIGNAL_NAMES.go]
			});
			expect(await tracker.goGivenBy(String(item))).toBeNull();
		});

		it('says whether the person is trusted: a Contributor is, anyone else is not', async () => {
			const { ado, tracker } = setUp();
			ado.join('cat@contoso.com', { contributor: true });
			ado.join('eve@contoso.com', { contributor: false });
			const item = ticket(ado);
			ado.tag(item, DEFAULT_SIGNAL_NAMES.go, 'cat@contoso.com');
			expect(await tracker.trusts((await tracker.goGivenBy(String(item))) ?? '')).toBe(true);
			const other = ticket(ado);
			ado.tag(other, DEFAULT_SIGNAL_NAMES.go, 'eve@contoso.com');
			expect(await tracker.trusts((await tracker.goGivenBy(String(other))) ?? '')).toBe(false);
		});

		it('makes no write', async () => {
			const { ado, tracker } = setUp();
			const item = ticket(ado);
			ado.tag(item, DEFAULT_SIGNAL_NAMES.go, 'cat@contoso.com');
			const before = ado.asked.length;
			await tracker.goGivenBy(String(item));
			expect(ado.asked.slice(before).every((c) => c.method === 'GET')).toBe(true);
		});
	});

	it('names the Feature that owns a work item by its Hierarchy-Reverse link, itself for one of featureType, none for neither', async () => {
		const { ado, tracker } = setUp();
		const epic = ado.workItem({ type: 'Epic', title: 'Above' });
		const feature = ado.workItem({ type: 'Product Backlog Item', title: 'Feature' });
		const ticket = ado.workItem({ type: 'Task', title: 'Ticket' });
		const alone = ado.workItem({ type: 'Task', title: 'No parent' });
		ado.addChild(epic, feature);
		ado.addChild(feature, ticket);
		const owner = { id: String(feature), title: 'Feature', body: '' };
		expect(await tracker.featureOf(String(ticket))).toEqual(owner);
		expect(await tracker.featureOf(String(feature))).toEqual(owner);
		expect(await tracker.featureOf(String(alone))).toBeNull();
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
			a.url.includes('/wiql') ? [z.object({ query: z.string() }).parse(a.body).query] : []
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

describe('AzureBoardsTracker.addMark', () => {
	const markedBy = (mark?: string) => {
		const ado = new FakeAzureDevOps('contoso', 'Fabrikam', ANN);
		const api = new AzureDevOpsApi('contoso', ado.signIn(), ado.request);
		const tracker = new AzureBoardsTracker(
			api,
			{ project: 'Fabrikam', featureType: 'Product Backlog Item' },
			DEFAULT_SIGNAL_NAMES,
			undefined,
			mark
		);
		return { ado, tracker };
	};

	it('tags the work item with nightjar, beside its Signals, and tags no other item', async () => {
		const { ado, tracker } = markedBy();
		const feature = ado.workItem({
			type: 'Product Backlog Item',
			title: 'Feature',
			tags: [DEFAULT_SIGNAL_NAMES.go]
		});
		const ticket = ado.workItem({ type: 'Task', title: 'Ticket' });
		ado.addChild(feature, ticket);
		await tracker.addMark(String(feature));
		expect(ado.tagsOf(feature)).toEqual([DEFAULT_SIGNAL_NAMES.go, 'nightjar']);
		expect(ado.tagsOf(ticket)).toEqual([]);
	});

	it('tags it with the name factory.json gives', async () => {
		const { ado, tracker } = markedBy('built-by-nightjar');
		const feature = ado.workItem({ type: 'Product Backlog Item', title: 'Feature' });
		await tracker.addMark(String(feature));
		expect(ado.tagsOf(feature)).toEqual(['built-by-nightjar']);
	});

	it('is no fault when the work item already has the tag, whatever its case, and writes nothing', async () => {
		const { ado, tracker } = markedBy();
		const feature = ado.workItem({
			type: 'Product Backlog Item',
			title: 'Feature',
			tags: ['Nightjar']
		});
		await tracker.addMark(String(feature));
		await tracker.addMark(String(feature));
		expect(ado.tagsOf(feature)).toEqual(['Nightjar']);
		expect(ado.asked.filter((c) => c.method === 'PATCH')).toEqual([]);
	});

	it('names the work item in the fault when Azure DevOps refuses', async () => {
		const { ado, tracker } = markedBy();
		const feature = ado.workItem({ type: 'Product Backlog Item', title: 'Feature' });
		ado.failNext(/workitems\/\d+\?/, 403);
		await expect(tracker.addMark(String(feature))).rejects.toThrow(/tag work item/);
	});
});

describe('AzureBoardsTracker explorations', () => {
	it('says a closed work item is closed, and says nothing of an open one', async () => {
		const { ado, tracker } = setUp();
		const open = ado.workItem({ type: 'Bug', title: 'Open' });
		const done = ado.workItem({ type: 'Bug', title: 'Done', closed: true });
		expect((await tracker.standing(String(open))).closed).toBeUndefined();
		expect((await tracker.standing(String(done))).closed).toBe(true);
	});

	it('shows the explore Signal as a tag, set and cleared as the other Signals are', async () => {
		const { ado, tracker } = setUp();
		const bug = ado.workItem({ type: 'Bug', title: 'Slow', assignedTo: ANN, tags: ['perf'] });
		await tracker.addSignal(String(bug), 'explore');
		expect(ado.tagsOf(bug)).toEqual(['perf', DEFAULT_SIGNAL_NAMES.explore]);
		expect((await tracker.standing(String(bug))).signals).toEqual(['explore']);
		await tracker.removeSignal(String(bug), 'explore');
		expect(ado.tagsOf(bug)).toEqual(['perf']);
	});

	it('explores a work item of any type, not only the type that plays the Feature', async () => {
		const { ado, tracker } = setUp();
		const tagged = { assignedTo: ANN, tags: [DEFAULT_SIGNAL_NAMES.explore] };
		const bug = ado.workItem({ type: 'Bug', title: 'A bug', ...tagged });
		const task = ado.workItem({ type: 'Task', title: 'A task', ...tagged });
		const pbi = ado.workItem({ type: 'Product Backlog Item', title: 'A PBI', ...tagged });
		expect((await tracker.explorations(ANN)).map((e) => e.id)).toEqual(
			[bug, task, pbi].map(String)
		);
	});

	it('asks for the assigned items that carry the tag the name in factory.json gives', async () => {
		const { ado, tracker } = setUp();
		await tracker.explorations(ANN);
		const query = JSON.stringify(ado.asked.at(-1)?.body);
		expect(query).toContain(`[System.Tags] CONTAINS '${DEFAULT_SIGNAL_NAMES.explore}'`);
		expect(query).toContain('[System.AssignedTo] = @Me');
		expect(query).not.toContain('WorkItemType');
	});

	it('gives each its id, title and creation time, with the oldest first', async () => {
		const { ado, tracker } = setUp();
		const tagged = { type: 'Bug', assignedTo: ANN, tags: [DEFAULT_SIGNAL_NAMES.explore] };
		const first = ado.workItem({ ...tagged, title: 'First' });
		const second = ado.workItem({ ...tagged, title: 'Second' });
		const found = await tracker.explorations(ANN);
		expect(found.map(({ id, title }) => ({ id, title }))).toEqual([
			{ id: String(first), title: 'First' },
			{ id: String(second), title: 'Second' }
		]);
		expect(found.every((e) => !Number.isNaN(Date.parse(e.createdAt)))).toBe(true);
	});
});

describe('AzureBoardsTracker referenced', () => {
	const EDIT = 'https://dev.azure.com/contoso/Fabrikam/_workitems/edit';

	// work item 1 is the subject, with the description given; items 2 to 7 follow
	function world(subject: string) {
		const { ado, tracker } = setUp();
		ado.workItem({ type: 'Bug', title: 'Subject', description: subject });
		for (let n = 2; n <= 7; n += 1) {
			ado.workItem({ type: 'Bug', title: `Item ${String(n)}`, description: `Body ${String(n)}` });
		}
		// the ids of the work items read, in one call or more
		const read = () =>
			ado.asked.flatMap((c) => {
				const ids = /\/workitems\?ids=([\d,]+)/i.exec(c.url)?.[1];
				return ids === undefined ? [] : ids.split(',').map(Number);
			});
		return { ado, tracker, read };
	}

	it('reads each work item the description names, as AB#N, #N or a link of this organization', async () => {
		const { tracker } = world(
			`See AB#2, #3, ${EDIT}/4 and https://dev.azure.com/other/Fabrikam/_workitems/edit/5.`
		);
		expect((await tracker.referenced('1', 5)).map((r) => r.id)).toEqual(['2', '3', '4']);
	});

	it('reads a mention in a comment the web editor wrote as HTML', async () => {
		const { ado, tracker } = world('Nothing here.');
		ado.say(1, ANN, `<div>See <a href="${EDIT}/3" data-vss-mention="version:2.0,3">#3</a>.</div>`, {
			html: true
		});
		expect((await tracker.referenced('1', 5)).map((r) => r.id)).toEqual(['3']);
	});

	it("reads the work items it links to, but not its children, before the texts' references", async () => {
		const { ado, tracker } = world('Mentions #7.');
		ado.relate(1, 4);
		ado.addChild(1, 2);
		ado.precede(3, 1);
		ado.say(1, ANN, 'Also #5.');
		expect((await tracker.referenced('1', 5)).map((r) => r.id)).toEqual(['4', '3', '7', '5']);
	});

	it('gives each its title, description and every comment, trusted or not', async () => {
		const { ado, tracker } = world('See #2.');
		ado.say(2, ANN, 'First.');
		ado.say(2, 'stranger@contoso.com', 'Second.');
		const [got] = await tracker.referenced('1', 5);
		expect([got?.id, got?.title, got?.body]).toEqual(['2', 'Item 2', 'Body 2']);
		expect(got?.comments.map((c) => [c.author, c.body, c.trusted])).toEqual([
			[ANN, 'First.', true],
			['stranger@contoso.com', 'Second.', false]
		]);
	});

	it('reads at most as many as asked for, and follows no reference of what it reads', async () => {
		const { ado, tracker } = world('See #2 #3 #4 #5 #6 #7.');
		ado.say(2, ANN, 'Also #1 and #7.');
		expect((await tracker.referenced('1', 2)).map((r) => r.id)).toEqual(['2', '3']);
	});

	it('skips a reference Azure DevOps gives no work item for, and reads the next in its place', async () => {
		const { tracker } = world('See #99, #2 and #3.');
		expect((await tracker.referenced('1', 2)).map((r) => r.id)).toEqual(['2', '3']);
	});

	it('tries only a few unreadable references for each one asked for', async () => {
		const missing = Array.from({ length: 30 }, (_, i) => `#${String(100 + i)}`).join(' ');
		const { tracker, read } = world(`${missing} #2`);
		expect(await tracker.referenced('1', 2)).toEqual([]);
		// the subject, then 2 * 4 tries
		expect(read()).toHaveLength(1 + 8);
	});

	it('gives nothing for a work item that refers to nothing, and fails for one it cannot read', async () => {
		const { tracker } = world('Nothing to see.');
		expect(await tracker.referenced('1', 5)).toEqual([]);
		await expect(tracker.referenced('77', 5)).rejects.toThrow();
		await expect(tracker.referenced('PROJ-1', 5)).rejects.toThrow();
	});
});
