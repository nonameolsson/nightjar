// An Exploration end to end over the Azure Boards Tracker and a fake Azure DevOps: the Session is played by a stand-in.
import { describe, expect, it } from 'vitest';
import type { ExploreOutcome, ExploreRequest } from '../coding-agent.js';
import { DEFAULT_EXPLORE } from '../config.js';
import { EXPLORATION_MARKER, runExplore, type ExploreDeps } from '../explore.js';
import { memorySpend } from '../fakes/spend.js';
import type { ExploreAnswer } from '../prompt.js';
import { DEFAULT_SIGNAL_NAMES } from '../signals.js';
import { AzureDevOpsApi } from './api.js';
import { FakeAzureDevOps } from './fake-azure-devops.js';
import { AzureBoardsTracker } from './tracker.js';

const ANN = 'ann@contoso.com';

const ANSWER: ExploreAnswer = {
	cause: 'The cache keys drafts by title (src/cache.ts:12).',
	ruledOut: [],
	reproduction: { steps: ['Save twice'], failingTest: null },
	fix: 'Key the cache by id.',
	sideEffects: [],
	confidence: 'high',
	reversible: true,
	blastRadius: ['src/cache.ts']
};

function setUp() {
	const ado = new FakeAzureDevOps('contoso', 'Fabrikam', ANN);
	const api = new AzureDevOpsApi('contoso', ado.signIn(), ado.request);
	const tracker = new AzureBoardsTracker(
		api,
		{ project: 'Fabrikam', featureType: 'Feature' },
		DEFAULT_SIGNAL_NAMES
	);
	const bug = ado.workItem({
		type: 'Bug',
		title: 'Drafts vanish',
		description: 'Saving twice loses the draft; see AB#2.',
		assignedTo: ANN,
		tags: ['perf', DEFAULT_SIGNAL_NAMES.explore]
	});
	const other = ado.workItem({ type: 'Bug', title: 'Cache keys', description: 'Keyed by title.' });
	const asked: ExploreRequest[] = [];
	const got: ExploreOutcome = { kind: 'explored', answer: ANSWER, sessionId: 's-1', costUsd: 1 };
	const deps: ExploreDeps = {
		tracker,
		person: ANN,
		agent: {
			explore: (req) => {
				asked.push(req);
				return Promise.resolve(got);
			}
		},
		openScratch: () =>
			Promise.resolve({ folder: '/scratch', base: 'origin/main', remove: () => Promise.resolve() }),
		runSetup: () => Promise.resolve({ ok: true, tail: '' }),
		serve: () => Promise.resolve({ ok: true, stop: () => Promise.resolve() }),
		spend: memorySpend(),
		dailyUsd: 50,
		repo: 'contoso/Fabrikam',
		signals: DEFAULT_SIGNAL_NAMES,
		usd: DEFAULT_EXPLORE.usd,
		minutes: DEFAULT_EXPLORE.minutes,
		env: { PATH: '/bin' },
		port: null,
		now: () => new Date('2026-12-01T12:00:00Z'),
		newId: () => 's-1',
		say: () => undefined,
		error: () => undefined
	};
	return { ado, tracker, bug, other, deps, asked };
}

describe('nightjar explore over Azure DevOps Boards', () => {
	it('explores a work item that is no Feature, hands the Session the work items it refers to, and posts the write-up as a comment', async () => {
		const { ado, tracker, bug, other, deps, asked } = setUp();
		expect(await runExplore(deps, String(bug))).toBe(0);
		expect(asked).toHaveLength(1);
		expect(asked[0]?.issue.title).toBe('Drafts vanish');
		expect(asked[0]?.referenced.map((r) => [r.id, r.title])).toEqual([
			[String(other), 'Cache keys']
		]);
		const [written] = await tracker.comments(String(bug));
		expect(written?.body).toContain('### Cause');
		expect(written?.body).toContain('The cache keys drafts by title');
		expect(written?.body).toContain(EXPLORATION_MARKER);
		// both Signals are off, and a tag that is no Signal stays
		expect(ado.tagsOf(bug)).toEqual(['perf']);
	});

	it('refuses a work item not assigned to the person, and one without the explore tag', async () => {
		const { ado, tracker, bug, deps, asked } = setUp();
		const theirs = ado.workItem({
			type: 'Bug',
			title: 'Theirs',
			assignedTo: 'bob@contoso.com',
			tags: [DEFAULT_SIGNAL_NAMES.explore]
		});
		const plain = ado.workItem({ type: 'Bug', title: 'Plain', assignedTo: ANN });
		expect(await runExplore(deps, String(theirs))).toBe(2);
		expect(await runExplore(deps, String(plain))).toBe(2);
		expect(asked).toEqual([]);
		expect(await tracker.comments(String(theirs))).toEqual([]);
		expect(ado.tagsOf(bug)).toEqual(['perf', DEFAULT_SIGNAL_NAMES.explore]);
	});
});
