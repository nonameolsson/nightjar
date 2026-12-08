// The Azure Boards Tracker against the contract suite, over a fake Azure DevOps: no spec here reaches the network.
import { describe, it } from 'vitest';
import {
	DEFAULT_SIGNAL_NAMES,
	assignContract,
	explorationsContract,
	featureWriterContract,
	referencedContract,
	shelfContract,
	sourcesContract,
	statusNoteContract,
	closeFeatureContract,
	ticketCountsContract,
	trackerContract,
	waitingOnContract,
	type SignalNames,
	type TrackerWorld
} from '../index.js';
import { AzureDevOpsApi } from './api.js';
import { FakeAzureDevOps } from './fake-azure-devops.js';
import { AzureBoardsTracker } from './tracker.js';

// Signal names and a trusted list as a repo's factory.json may set them.
const CONFIGURED: SignalNames = {
	go: 'Build this',
	ready: 'agent-may-build',
	working: 'agent-on-it',
	needsInfo: 'agent-asks',
	human: 'for-a-person',
	explore: 'look-into-it'
};

// A project name with a space, as many have, so every address must encode it.
const PROJECT = 'Fabrikam Fiber';

// With a trusted list everyone is a Contributor, so only the list can make the world's trust.
const azureBoardsTracker =
	(names: SignalNames, trust: 'Contributors' | 'trusted list') => (world: TrackerWorld) => {
		const ado = new FakeAzureDevOps('contoso', PROJECT, world.person);
		const people = new Set([
			world.person,
			...world.trusted,
			...world.items.flatMap((i) => [
				...(i.assignees ?? []),
				...(i.comments ?? []).map((c) => c.author)
			])
		]);
		for (const person of people) {
			ado.join(person, { contributor: trust === 'trusted list' || world.trusted.includes(person) });
		}
		const ids = new Map<string, number>();
		const id = (key: string) => {
			const found = ids.get(key);
			if (found === undefined) throw new Error(`the world has no item ${key}`);
			return found;
		};
		for (const item of world.items) {
			const assignees = item.assignees ?? [];
			if (assignees.length > 1) throw new Error('an Azure DevOps work item has one assignee');
			ids.set(
				item.key,
				ado.workItem({
					type: (item.children ?? []).length > 0 ? 'Feature' : 'Product Backlog Item',
					title: item.title,
					...(item.body === undefined ? {} : { description: item.body }),
					...(assignees[0] === undefined ? {} : { assignedTo: assignees[0] }),
					tags: (item.signals ?? []).map((s) => names[s]),
					closed: item.open === false
				})
			);
		}
		for (const item of world.items) {
			for (const child of item.children ?? []) ado.addChild(id(item.key), id(child));
			for (const blocker of item.blockedBy ?? []) ado.precede(id(blocker), id(item.key));
			for (const c of item.comments ?? []) ado.say(id(item.key), c.author, c.body);
		}
		const api = new AzureDevOpsApi('contoso', ado.signIn(), ado.request);
		const list = trust === 'trusted list' ? world.trusted : undefined;
		const tracker = new AzureBoardsTracker(
			api,
			{ project: PROJECT, featureType: 'Feature', ticketType: 'Product Backlog Item' },
			names,
			list
		);
		return Promise.resolve({ tracker, id: (key: string) => String(id(key)) });
	};

describe('AzureBoardsTracker meets the Tracker contract', () => {
	describe("with the default Signal names and the project's Contributors as trust", () => {
		const harness = azureBoardsTracker(DEFAULT_SIGNAL_NAMES, 'Contributors');
		for (const c of trackerContract) it(c.name, () => c.run(harness));
	});

	describe("with factory.json's own Signal names and trusted list", () => {
		const harness = azureBoardsTracker(CONFIGURED, 'trusted list');
		for (const c of trackerContract) it(c.name, () => c.run(harness));
	});
});

describe('AzureBoardsTracker meets the creation contract', () => {
	const harness = azureBoardsTracker(DEFAULT_SIGNAL_NAMES, 'Contributors');
	for (const c of featureWriterContract) it(c.name, () => c.run(harness));
});

describe('AzureBoardsTracker meets the featuresFrom contract', () => {
	const harness = azureBoardsTracker(DEFAULT_SIGNAL_NAMES, 'Contributors');
	for (const c of sourcesContract) it(c.name, () => c.run(harness));
});

describe('AzureBoardsTracker meets the assign contract', () => {
	for (const trust of ['Contributors', 'trusted list'] as const) {
		describe(`with ${trust} as trust`, () => {
			const harness = azureBoardsTracker(DEFAULT_SIGNAL_NAMES, trust);
			for (const c of assignContract) it(c.name, () => c.run(harness));
		});
	}
});

describe('AzureBoardsTracker meets the ticketCounts contract', () => {
	const harness = azureBoardsTracker(DEFAULT_SIGNAL_NAMES, 'Contributors');
	for (const c of ticketCountsContract) it(c.name, () => c.run(harness));
});

describe('AzureBoardsTracker meets the waitingOn contract', () => {
	for (const [label, names, trust] of [
		['default', DEFAULT_SIGNAL_NAMES, 'Contributors'],
		['configured', CONFIGURED, 'trusted list']
	] as const) {
		describe(`with the ${label} Signal names`, () => {
			const harness = azureBoardsTracker(names, trust);
			for (const c of waitingOnContract) it(c.name, () => c.run(harness));
		});
	}
});

describe('AzureBoardsTracker meets the statusNote contract', () => {
	for (const trust of ['Contributors', 'trusted list'] as const) {
		describe(`with ${trust} as trust`, () => {
			const harness = azureBoardsTracker(DEFAULT_SIGNAL_NAMES, trust);
			for (const c of statusNoteContract) it(c.name, () => c.run(harness));
		});
	}
});

describe('AzureBoardsTracker meets the referenced contract', () => {
	for (const trust of ['Contributors', 'trusted list'] as const) {
		describe(`with ${trust} as trust`, () => {
			const harness = azureBoardsTracker(DEFAULT_SIGNAL_NAMES, trust);
			for (const c of referencedContract) it(c.name, () => c.run(harness));
		});
	}
});

describe('AzureBoardsTracker meets the explorations contract', () => {
	for (const [label, names, trust] of [
		['default', DEFAULT_SIGNAL_NAMES, 'Contributors'],
		['configured', CONFIGURED, 'trusted list']
	] as const) {
		describe(`with the ${label} Signal names`, () => {
			const harness = azureBoardsTracker(names, trust);
			for (const c of explorationsContract) it(c.name, () => c.run(harness));
		});
	}
});

describe('AzureBoardsTracker meets the shelf contract', () => {
	for (const [label, names, trust] of [
		['default', DEFAULT_SIGNAL_NAMES, 'Contributors'],
		['configured', CONFIGURED, 'trusted list']
	] as const) {
		describe(`with the ${label} Signal names`, () => {
			const harness = azureBoardsTracker(names, trust);
			for (const c of shelfContract) it(c.name, () => c.run(harness));
		});
	}
});

describe('AzureBoardsTracker meets the closeFeature contract', () => {
	for (const trust of ['Contributors', 'trusted list'] as const) {
		describe(`with ${trust} as trust`, () => {
			const harness = azureBoardsTracker(DEFAULT_SIGNAL_NAMES, trust);
			for (const c of closeFeatureContract) it(c.name, () => c.run(harness));
		});
	}
});
