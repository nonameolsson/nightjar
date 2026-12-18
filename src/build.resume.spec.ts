// A run that dies at any point, as a killed process does, and the next run on the same Feature, which must end where an unbroken run ends: no second draft, commit, Status note, comment or Signal.
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildFeature, LIMITS, type Deps, type FeatureOutcome, type Setup } from './build.js';
import { baseRuns } from './base-run.js';
import { baseTurns } from './base-turns.js';
import { fakeCapture } from './fakes/capture.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeCodingAgent } from './fakes/coding-agent.js';
import { memoryLogbook } from './fakes/logbook.js';
import { memorySpend } from './fakes/spend.js';
import { FakeTracker } from './fakes/tracker.js';
import { memoryWorktrees } from './fakes/worktree.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';
import { isStatusNote } from './tracker.js';
import { TICKET_TRAILER, trailersOf } from './worktree.js';

const FEATURE = '1';
const TICKETS = ['2', '3'];
const ITEMS = [FEATURE, ...TICKETS];
const ROOT = join('/work', 'app');

// One machine a run dies on and the next run goes on from: the fakes, the worktrees, the ledger and the Logbook are the same for both, as the disk and the Tracker and Code host are.
interface World {
	readonly tracker: FakeTracker;
	readonly host: FakeCodeHost;
	readonly agent: FakeCodingAgent;
	readonly deps: Deps;
}

// A Feature with two Tickets, given the Go. With `issue`, the Review's Spec axis raises an `agent` issue until a Review round has answered it.
function world(issue = false): World {
	const tracker = new FakeTracker('ann', () => new Date(2026, 9, 30, 8));
	tracker.add({
		id: FEATURE,
		title: 'One escape',
		assignees: ['ann'],
		signals: ['go'],
		children: TICKETS
	});
	tracker.add({ id: '2', title: 'Share the function', signals: ['ready'] });
	tracker.add({ id: '3', title: 'Use it in marks', signals: ['ready'] });
	const host = new FakeCodeHost();
	// the branch here fetches what the Code host holds, and a push brings the branch's commits to it
	const trees = memoryWorktrees((branch) => host.branchMessages(branch));
	host.commitsAt = (folder) => [...trees.messages(folder)].reverse();
	const agent = new FakeCodingAgent(
		(folder, file) => {
			trees.write(folder, file);
		},
		(folder, file) => trees.has(folder, file)
	);
	if (issue) {
		agent.issue = {
			file: 'ticket-3.txt',
			problem: 'The second Ticket does not use the shared function.',
			fix: 'agent'
		};
	}
	const turns = baseTurns();
	// Session ids run on across runs, as each Session's is new
	let id = 0;
	const deps: Deps = {
		tracker,
		codeHost: host,
		codingAgent: agent,
		runCheck: () => Promise.resolve({ ok: true, tail: '' }),
		runQuick: () => Promise.resolve({ ok: true, tail: '' }),
		runProof: () => Promise.resolve({ ok: true, tail: '' }),
		runSetup: () => Promise.resolve({ ok: true, tail: '' }),
		serve: () => Promise.resolve({ ok: true, stop: () => Promise.resolve() }),
		capture: fakeCapture().capture,
		spend: memorySpend(),
		logbook: memoryLogbook(),
		openWorktree: trees.open,
		openBaseWorktree: trees.openBase,
		baseRuns: baseRuns(undefined, turns),
		baseTurns: turns,
		holds: (folder, file) => Promise.resolve(trees.has(folder, file)),
		now: () => new Date(2026, 9, 30, 9),
		sleep: () => Promise.resolve(),
		newId: () => `session-${String((id += 1))}`,
		sessionExists: () => true,
		say: () => undefined,
		status: {
			doing: () => undefined,
			finished: () => undefined,
			happened: () => undefined,
			codeMoved: () => undefined,
			refreshed: () => undefined
		}
	};
	return { tracker, host, agent, deps };
}

const SETUP: Setup = {
	root: ROOT,
	repo: 'o/app',
	worktrees: join(ROOT, '..', 'worktrees'),
	baseBranch: 'main',
	check: 'make check',
	allowedCommands: ['make test'],
	allowApiKey: false,
	env: {},
	limits: LIMITS,
	signals: DEFAULT_SIGNAL_NAMES
};

const build = (w: World): Promise<FeatureOutcome> => buildFeature(w.deps, SETUP, FEATURE);

// Where a run ended, as a person reads it on the Tracker and the Code host.
function ending(w: World) {
	const pulls = w.host.pulls.filter((p) => p.open);
	const [pull] = pulls;
	const comments = w.tracker.items.get(FEATURE)?.comments ?? [];
	return {
		pulls: pulls.map((p) => ({ head: p.head, draft: p.draft })),
		// each commit on the draft's branch, a Ticket's by its Ticket
		commits: (pull === undefined ? [] : (w.host.branchMessages(pull.head) ?? [])).map(
			(message) => trailersOf(message).get(TICKET_TRAILER) ?? message.split('\n')[0] ?? ''
		),
		statusNotes: comments.filter((c) => c.author === 'ann' && isStatusNote(c.body)).length,
		said: Object.fromEntries(ITEMS.map((n) => [n, w.tracker.said(n)])),
		pullComments: pulls.map((p) => p.comments),
		reviews: w.host.reviews.length,
		threads: w.host.lineThreads.length,
		replies: w.host.threads.length,
		signals: Object.fromEntries(ITEMS.map((n) => [n, [...w.tracker.signalsOf(n)].sort()]))
	};
}

// One point a run dies at: `die` arms it on the fakes and settles once a run reaches it. `broken` says what came out twice or went missing, for a point found broken, which runs as a known failure.
interface Point {
	readonly at: string;
	readonly die: (w: World) => Promise<void>;
	// the Feature's Review raises an `agent` issue, so a Review round runs
	readonly issue?: true;
	readonly broken?: string;
}

// The commits that answer a Review: one for each Review round.
const REVIEW_COMMIT = 'Answer the Review';

// Adding a point is one more line here.
const POINTS: readonly Point[] = [
	{ at: "during the first Ticket's Session", die: (w) => w.agent.dies.at('build #2') },
	{ at: "during the second Ticket's Session", die: (w) => w.agent.dies.at('build #3') },
	{ at: "during the Review's Standards axis", die: (w) => w.agent.dies.at('review standards') },
	{ at: "during the Review's Spec axis", die: (w) => w.agent.dies.at('review spec') },
	{
		at: 'during a Review round',
		issue: true,
		die: (w) => w.agent.dies.at('reviewRound')
	},
	{
		at: "during the Review after a Review round, once the round's commit is made",
		issue: true,
		die: (w) => w.agent.dies.at('review standards', () => w.agent.started.includes('reviewRound'))
	},
	{ at: "after the Tickets' commits, before the push", die: (w) => w.host.dies.at('push') },
	{ at: 'after the push, before the draft opens', die: (w) => w.host.dies.at('createDraft') },
	{
		at: 'after the draft opens, before the Status note is written',
		die: (w) => w.tracker.dies.at('statusNote', () => w.host.pulls.length > 0),
		broken:
			'the draft gets the Review twice: the run that died posted it, and the next run reviews the same commits again and posts a second one'
	}
];

describe('a run that dies at any point', () => {
	it('compares with an unbroken run, which opens one draft with each Ticket once and one Status note', async () => {
		const w = world();
		const got = await build(w);

		expect(got.kind).toBe('pull');
		const end = ending(w);
		expect(end.pulls).toHaveLength(1);
		expect(end.commits.filter((c) => c.startsWith('#'))).toEqual(['#2', '#3']);
		expect(end.statusNotes).toBe(1);
		expect(end.reviews).toBe(1);
		expect(end.commits.filter((c) => c.startsWith(REVIEW_COMMIT))).toEqual([]);
	});

	it('compares with an unbroken run whose Review raises an issue, which runs one Review round and posts the last Review once', async () => {
		const w = world(true);
		const got = await build(w);

		expect(got.kind).toBe('pull');
		const end = ending(w);
		expect(end.pulls).toHaveLength(1);
		expect(end.commits.filter((c) => c.startsWith('#'))).toEqual(['#2', '#3']);
		expect(end.commits.filter((c) => c.startsWith(REVIEW_COMMIT))).toHaveLength(1);
		expect(w.agent.started.filter((s) => s === 'reviewRound')).toHaveLength(1);
		expect(end.reviews).toBe(1);
		expect(w.host.reviews[0]?.review.verdict).toBe('approve');
	});

	for (const point of POINTS) {
		// a point found broken runs as a known failure until its bug is fixed
		const test = point.broken === undefined ? it : it.fails;
		test(`resumes after a run dies ${point.at}, ending where an unbroken run ends`, async () => {
			const unbroken = world(point.issue === true);
			const whole = await build(unbroken);

			const w = world(point.issue === true);
			const died = point.die(w);
			// the run that dies is dropped, never awaited past its point, as a killed process is
			const first = build(w).then(() => 'ended' as const);
			expect(await Promise.race([died.then(() => 'died' as const), first])).toBe('died');
			// the person gives the Go again
			await w.tracker.addSignal(FEATURE, 'go');
			const again = await build(w);

			expect(again.kind).toBe(whole.kind);
			const end = ending(w);
			expect(end.pulls).toHaveLength(1);
			expect(end.commits.filter((c) => c.startsWith('#'))).toEqual(['#2', '#3']);
			expect(end.statusNotes).toBe(1);
			// the pull request holds the code review of the build's last Review once, and a Review round's commit at most once
			expect(end.reviews).toBe(1);
			expect(end.commits.filter((c) => c.startsWith(REVIEW_COMMIT)).length).toBeLessThanOrEqual(1);
			expect(end).toEqual(ending(unbroken));
		});
	}
});
