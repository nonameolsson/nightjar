// A run that dies at any point, as a killed process does, and the next run on the same Feature, which must end where an unbroken run ends: no second draft, commit, Status note, comment or Signal.
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	buildFeature,
	fixConflicts,
	fixPullChecks,
	LIMITS,
	type Deps,
	type FeatureOutcome,
	type Setup
} from './build.js';
import { baseRuns } from './base-run.js';
import { baseTurns } from './base-turns.js';
import { fakeCapture } from './fakes/capture.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeCodingAgent } from './fakes/coding-agent.js';
import { memoryLogbook } from './fakes/logbook.js';
import { memorySpend } from './fakes/spend.js';
import { FakeTracker } from './fakes/tracker.js';
import { memoryWorktrees } from './fakes/worktree.js';
import type { ReviewIssue } from './prompt.js';
import { publishedByNightjar } from './publish.js';
import { conflictsPass, publishPass, pullChecksPass, queue, type QueueDeps } from './queue.js';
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
	// the worktrees the runs share, whose base branch a spec moves
	readonly trees: ReturnType<typeof memoryWorktrees>;
	readonly deps: Deps;
}

// An `agent` issue, with no line, which a Review round answers, so the build's last Review approves.
const AGENT_ISSUE: ReviewIssue = {
	file: 'ticket-3.txt',
	problem: 'The second Ticket does not use the shared function.',
	fix: 'agent'
};

// A person's issue on a line of the draft's diff, which no Review round answers, so the build's last Review keeps it as a Review thread.
const PERSON_ISSUE: ReviewIssue = {
	file: 'ticket-3.txt',
	line: 1,
	problem: 'Should marks escape quotes too?',
	fix: 'person'
};

// A Feature with two Tickets, given the Go. With `issue`, the Review's Spec axis raises it until a Review round has answered it.
function world(issue?: ReviewIssue): World {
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
	// the draft's diff holds the first line of each Ticket's file, as a real Code host shows it, so a Review issue on that line is a Review thread
	const open = host.createDraft;
	host.createDraft = async (request) => {
		const pull = await open(request);
		host.setDiff(
			pull,
			TICKETS.map((n) => ({ path: `ticket-${n}.txt`, hunks: [{ from: 1, to: 1 }] }))
		);
		return pull;
	};
	const agent = new FakeCodingAgent(
		(folder, file) => {
			trees.write(folder, file);
		},
		(folder, file) => trees.has(folder, file)
	);
	if (issue !== undefined) agent.issue = issue;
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
	return { tracker, host, agent, trees, deps };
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

// The Queue as `nightjar` starts it, over this World. Every real run begins with the Stranded take-in (`takeInStranded`, docs/adr/0024), so the Queue gets the Logbook the runs share, and an `alive` that reads each process the Logbook names as gone: the build logs this test process's own pid, which a killed run's is not.
const queueOf = (w: World, more: Partial<QueueDeps> = {}): QueueDeps => ({
	tracker: w.tracker,
	person: 'ann',
	logbook: w.deps.logbook,
	alive: () => false,
	build: ({ id }) => buildFeature(w.deps, SETUP, id),
	status: w.deps.status,
	now: w.deps.now,
	say: () => undefined,
	sleep: () => Promise.resolve(),
	...more
});

// The heading each Pull-check fix round and each Conflict fix opens its block in the body with.
const PULL_FIX_BLOCK = /^### Round \d+: /gm;
const CONFLICT_FIX_BLOCK = /^### Conflict fix \d+: /gm;

const blocksOf = (body: string, heading: RegExp): number => body.match(heading)?.length ?? 0;

// The comment the Stranded take-in leaves on a Feature whose run ended without an outcome (`strandedSentence`): the one comment a run that died has and an unbroken run has not.
const isStrandedAsk = (body: string): boolean => body.includes('ended without an outcome.');

// Where a run ended, as a person reads it on the Tracker and the Code host. The Stranded ask is counted apart (`strandedAsks`) and left out of what each item said, so the rest compares with an unbroken run.
function ending(w: World) {
	const pulls = w.host.pulls.filter((p) => p.open);
	const [pull] = pulls;
	const comments = w.tracker.items.get(FEATURE)?.comments ?? [];
	return {
		// whether it is a draft, and whether its body says Nightjar published it, which its Pull-check pass reads
		pulls: pulls.map((p) => ({
			head: p.head,
			draft: p.draft,
			publishedMark: publishedByNightjar(p.body),
			// how many blocks the body holds for a Pull-check fix round and a Conflict fix
			pullFixBlocks: blocksOf(p.body, PULL_FIX_BLOCK),
			conflictFixBlocks: blocksOf(p.body, CONFLICT_FIX_BLOCK)
		})),
		// each commit on the draft's branch, a Ticket's by its Ticket
		commits: (pull === undefined ? [] : (w.host.branchMessages(pull.head) ?? [])).map(
			(message) => trailersOf(message).get(TICKET_TRAILER) ?? message.split('\n')[0] ?? ''
		),
		statusNotes: comments.filter((c) => c.author === 'ann' && isStatusNote(c.body)).length,
		said: Object.fromEntries(
			ITEMS.map((n) => [n, w.tracker.said(n).filter((body) => !isStrandedAsk(body))])
		),
		strandedAsks: w.tracker.said(FEATURE).filter(isStrandedAsk).length,
		pullComments: pulls.map((p) => p.comments),
		reviews: w.host.reviews.length,
		// which Review each code review is, by its verdict, oldest first: the build's last Review approves where a Review round answered its issue
		verdicts: w.host.reviews.map((r) => r.review.verdict),
		threads: w.host.lineThreads.length,
		// the feedback each reply answers
		replied: w.host.threads.map((t) => t.id),
		signals: Object.fromEntries(ITEMS.map((n) => [n, [...w.tracker.signalsOf(n)].sort()]))
	};
}

type Ending = ReturnType<typeof ending>;

// How a run goes, for the points it holds: where the run that dies starts from, and what a run does. The same run is the unbroken one, the one that dies and the one after it.
interface Course {
	// brings the world to where the run that dies starts, before the point is armed
	readonly start: (w: World) => Promise<void>;
	// one run; it ends with a word the unbroken run's must equal
	readonly run: (w: World) => Promise<string>;
	// The run that dies has built the Feature by its point, so the Go given again builds it a second time, and every build posts a Review of its own. The unbroken run is then given the Go again too, so both hold the same builds.
	readonly buildsAgain?: true;
	// what the person does before the next run; gives the Go again when left out. A Feature the run that died left with working is Stranded: the next run takes it in, handing it back with needs info, so the person answers that ask, as its Next step says, and a run after it builds.
	readonly person?: (w: World) => Promise<void>;
}

// --once: the Queue takes in what a run left Stranded, then builds the Feature that has the Go into a draft.
const BUILDING: Course = {
	start: () => Promise.resolve(),
	run: async (w) => String(await queue(queueOf(w), true))
};

// A trusted comment on a line of the draft, which gives the feedback id the reply names.
const giveFeedback = (w: World): string => {
	const [pull] = w.host.pulls;
	if (pull === undefined) throw new Error('no draft was opened');
	return w.host.give(pull, {
		kind: 'comment',
		author: 'ann',
		body: 'Name it escapeHtml.',
		trusted: true,
		path: 'src/marks.ts',
		line: 3
	});
};

// A Feature built into a draft, on which a person left trusted feedback and then the Go; the run builds it again, which answers the feedback.
const FEEDBACK: Course = {
	start: async (w) => {
		await build(w);
		giveFeedback(w);
		await w.tracker.addSignal(FEATURE, 'go');
	},
	run: BUILDING.run
};

// --watch as the person left it: the queue builds the Feature that has the Go, and on its next look publishes the draft once its Pull checks are green, as the Code host's go green while it sleeps.
const PUBLISHING: Course = {
	buildsAgain: true,
	start: () => Promise.resolve(),
	run: async (w) => {
		const pass = publishPass(true, w.host);
		if (pass === null) throw new Error('the fake Code host cannot publish');
		const stop = new AbortController();
		let looks = 0;
		const code = await queue(
			queueOf(w, {
				sleep: () => {
					for (const pull of w.host.pulls) w.host.setChecks(pull, { pending: false, failed: [] });
					looks += 1;
					if (looks >= 2) stop.abort();
					return Promise.resolve();
				},
				signal: stop.signal,
				publish: pass
			}),
			false
		);
		return String(code);
	}
};

// What the Pull checks of a draft fail on, as the Code host reads them.
const FAILURES = [
	{
		check: 'CI / test',
		job: 'test',
		step: 'Run npm test',
		logTail: 'FAIL src/a.spec.ts\nError: TZ is not set'
	}
];

// --watch over a built draft, until its first idle tick, with the revisit pass `passes` gives: it fixes the draft it takes, as the Queue does when no Feature waits.
function watching(
	passes: (w: World) => Pick<QueueDeps, 'pullChecks' | 'conflicts'>
): Course['run'] {
	return async (w) => {
		const stop = new AbortController();
		const code = await queue(
			queueOf(w, {
				sleep: () => {
					stop.abort();
					return Promise.resolve();
				},
				signal: stop.signal,
				...passes(w)
			}),
			false
		);
		return String(code);
	};
}

// The person takes the Signal the run that died left on the Feature off, as the Tracker's refusal to build it asks, and starts --watch again. No Go is given: the Feature is built, and only a Feature with no Signal has its draft fixed.
const takeWorkingOff = (w: World): Promise<void> => w.tracker.removeSignal(FEATURE, 'working');

const builtDraft = async (w: World) => {
	await build(w);
	const [pull] = w.host.pulls;
	if (pull === undefined) throw new Error('no draft was opened');
	return pull;
};

// A Feature built into a draft whose Pull checks then failed; the Pull-check pass fixes it.
const RED: Course = {
	person: takeWorkingOff,
	start: async (w) => {
		w.host.setChecks(await builtDraft(w), { pending: false, failed: FAILURES });
	},
	run: watching((w) => {
		const pass = pullChecksPass({ enabled: true }, w.host, (red) =>
			fixPullChecks(w.deps, SETUP, red)
		);
		if (pass === null) throw new Error('the fake Code host cannot list drafts');
		return { pullChecks: pass };
	})
};

// A Feature built into a draft that then conflicts with its base, both having changed the first Ticket's file; the Conflict fix pass fixes it, and the Code host then sees no conflict.
const CONFLICTING: Course = {
	person: takeWorkingOff,
	start: async (w) => {
		const pull = await builtDraft(w);
		w.trees.moveBase('main', 'ticket-2.txt', 'from the base\n');
		w.trees.moveBase('main', 'base.txt', 'from the base\n');
		w.host.setConflict(pull, 'yes');
	},
	run: watching((w) => {
		const pass = conflictsPass({ enabled: true }, w.host, async (conflicting) => {
			const got = await fixConflicts(w.deps, SETUP, conflicting);
			if (got.kind === 'fixed') w.host.setConflict(conflicting.draft.pull, 'no');
			return got;
		});
		if (pass === null) throw new Error('the fake Code host cannot list drafts');
		return { conflicts: pass };
	})
};

// A point found broken: what came out twice or went missing, and `shows`, which holds the run that resumed to that very symptom against the unbroken run's end.
interface Broken {
	readonly what: string;
	readonly shows: (end: Ending, unbroken: Ending) => void;
}

// One point a run dies at: `die` arms it on the fakes and settles once a run reaches it. A point found broken runs as a known failure, and a plain case pins its symptom, so it fails for that reason and no other.
interface Point {
	readonly at: string;
	readonly die: (w: World) => Promise<void>;
	// the issue the Feature's Review raises: an `agent` one runs a Review round, a person's on a line stays as a Review thread
	readonly issue?: ReviewIssue;
	// how the runs go; the build loop alone when left out
	readonly course?: Course;
	readonly broken?: Broken;
}

// The Logbook pointers in the Feature's comments other than its Status note, one line each.
const logbookLines = (e: Ending): string[] =>
	(e.said[FEATURE] ?? []).flatMap((body) =>
		body.split('\n').filter((line) => line.startsWith('Logbook: '))
	);

// Found broken where a run dies in a Review that leaves a person's issue on a line: the Review and its thread are posted once, but the ask loses its Session.
const ASK_LOSES_SESSION: Broken = {
	what: "the Feature's ask for a person loses its Logbook pointer to a Session: the run after the one that died builds no Ticket, so it starts no Session the ask can name, where an unbroken run's ask names the last Ticket's Session",
	shows: (end, unbroken) => {
		// the Review is posted once, with its one Review thread, as an unbroken run posts it
		expect(unbroken.threads).toBe(1);
		expect(end.threads).toBe(1);
		expect(end.reviews).toBe(unbroken.reviews);
		expect(logbookLines(unbroken)).toEqual([
			'Logbook: nightjar ui → #1 · session session-2 (on the machine that ran it)'
		]);
		expect(logbookLines(end)).toEqual(['Logbook: nightjar ui → #1 (on the machine that ran it)']);
	}
};

// An unbroken run of the point's course, then a run that dies at the point and the run after it on the same world, and where each ended.
async function resume(point: Point) {
	const course = point.course ?? BUILDING;
	const unbroken = world(point.issue);
	await course.start(unbroken);
	let whole = await course.run(unbroken);
	if (course.buildsAgain === true) {
		await unbroken.tracker.addSignal(FEATURE, 'go');
		whole = await course.run(unbroken);
	}

	const w = world(point.issue);
	await course.start(w);
	const died = point.die(w);
	// the run that dies is dropped, never awaited past its point, as a killed process is
	const first = course.run(w).then(() => 'ended' as const);
	const reached = await Promise.race([died.then(() => 'died' as const), first]);
	// the person gives the Go again, or does what the course says
	await (course.person?.(w) ?? w.tracker.addSignal(FEATURE, 'go'));
	// a Feature still holding working is the one the run that died left Stranded, which the next run takes in before it takes any work
	const stranded = w.tracker.signalsOf(FEATURE).includes('working');
	let again = await course.run(w);
	if (stranded) {
		// that run handed the Feature to the person with needs info and built nothing; they answer it with the Go, and the run after it builds from the branch
		await w.tracker.removeSignal(FEATURE, 'needsInfo');
		await w.tracker.addSignal(FEATURE, 'go');
		again = await course.run(w);
	}
	return { reached, whole, again, stranded, end: ending(w), unbroken: ending(unbroken) };
}

// The commits that answer a Review: one for each Review round.
const REVIEW_COMMIT = 'Answer the Review';

// The commit that answers feedback on the pull request: one for each Feedback round.
const FEEDBACK_COMMIT = 'Answer feedback on the pull request';

// The commit of a Pull-check fix round, and the merge commit of a Conflict fix.
const PULL_FIX_COMMIT = 'Fix the Pull checks';
const CONFLICT_FIX_COMMIT = 'Merge origin/main into the branch';

// Adding a point is one more line here.
const POINTS: readonly Point[] = [
	{ at: "during the first Ticket's Session", die: (w) => w.agent.dies.at('build #2') },
	{ at: "during the second Ticket's Session", die: (w) => w.agent.dies.at('build #3') },
	{ at: "during the Review's Standards axis", die: (w) => w.agent.dies.at('review standards') },
	{ at: "during the Review's Spec axis", die: (w) => w.agent.dies.at('review spec') },
	{
		at: 'during a Review round',
		issue: AGENT_ISSUE,
		die: (w) => w.agent.dies.at('reviewRound')
	},
	{
		at: "during the Review after a Review round, once the round's commit is made",
		issue: AGENT_ISSUE,
		die: (w) => w.agent.dies.at('review standards', () => w.agent.started.includes('reviewRound'))
	},
	{
		at: "during the Review's Spec axis, on a Review that leaves a person's issue on a line",
		issue: PERSON_ISSUE,
		die: (w) => w.agent.dies.at('review spec'),
		broken: ASK_LOSES_SESSION
	},
	{
		at: "while the Review that leaves a person's issue on a line is posted",
		issue: PERSON_ISSUE,
		die: (w) => w.host.dies.at('postReview'),
		broken: ASK_LOSES_SESSION
	},
	{ at: "after the Tickets' commits, before the push", die: (w) => w.host.dies.at('push') },
	{ at: 'after the push, before the draft opens', die: (w) => w.host.dies.at('createDraft') },
	{
		at: 'after the draft opens, before the Status note is written',
		die: (w) => w.tracker.dies.at('statusNote', () => w.host.pulls.length > 0),
		broken: {
			what: 'the draft gets the Review twice: the run that died posted it, and the next run reviews the same commits again and posts a second one',
			shows: (end, unbroken) => {
				expect(end.reviews).toBe(unbroken.reviews + 1);
			}
		}
	},
	{
		at: 'during Publish, before the draft leaves draft',
		course: PUBLISHING,
		die: (w) => w.host.dies.at('publish')
	},
	{
		at: 'during Publish, after the draft leaves draft and before its body gets the Publish mark',
		course: PUBLISHING,
		die: (w) => w.host.dies.at('editBody', () => w.host.pulls.some((p) => !p.draft)),
		broken: {
			what: 'the pull request is out of draft and never gets the Publish mark: the next run sees a pull request that is no draft and has no mark, so Publish does not list it and its Pull-check pass does not keep to it',
			shows: (end, unbroken) => {
				expect(unbroken.pulls.map((p) => [p.draft, p.publishedMark])).toEqual([[false, true]]);
				expect(end.pulls.map((p) => [p.draft, p.publishedMark])).toEqual([[false, false]]);
			}
		}
	},
	{
		at: "during a Feedback round's Session",
		course: FEEDBACK,
		die: (w) => w.agent.dies.at('feedback')
	},
	{
		at: "after a Feedback round's commit, before the push",
		course: FEEDBACK,
		die: (w) => w.host.dies.at('push', () => w.agent.started.includes('feedback')),
		broken: {
			what: "the feedback the round answered gets no reply: only the run that made the round replies, and the next run finds the commit's Factory-Feedback trailer, starts no round and so posts none",
			shows: (end, unbroken) => {
				expect(unbroken.replied).toHaveLength(1);
				expect(end.replied).toEqual([]);
			}
		}
	},
	{
		at: "after a Feedback round's push, before the reply to its feedback",
		course: FEEDBACK,
		die: (w) => w.host.dies.at('reply'),
		broken: {
			what: "the feedback the round answered gets no reply: only the run that made the round replies, and the next run finds the pushed commit's Factory-Feedback trailer, starts no round and so posts none",
			shows: (end, unbroken) => {
				expect(unbroken.replied).toHaveLength(1);
				expect(end.replied).toEqual([]);
			}
		}
	},
	{
		at: "during a Pull-check fix's Session",
		course: RED,
		die: (w) => w.agent.dies.at('fix')
	},
	{
		at: "after a Pull-check fix's commit, before the push",
		course: RED,
		die: (w) => w.host.dies.at('push', () => w.agent.started.includes('fix')),
		broken: {
			what: "the Pull-check fix is lost: its commit stays unpushed on the machine's branch, and every later run leaves the draft alone as its branch holds a commit the Code host lacks, so the fix is never pushed or redone, and the body gets no block for the round",
			shows: (end, unbroken) => {
				expect(unbroken.commits.filter((c) => c.startsWith(PULL_FIX_COMMIT))).toHaveLength(1);
				expect(unbroken.pulls[0]?.pullFixBlocks).toBe(1);
				expect(end.commits.filter((c) => c.startsWith(PULL_FIX_COMMIT))).toEqual([]);
				expect(end.pulls[0]?.pullFixBlocks).toBe(0);
			}
		}
	},
	{
		at: "during a Conflict fix's Session",
		course: CONFLICTING,
		die: (w) => w.agent.dies.at('conflicts')
	},
	{
		at: "after a Conflict fix's merge commit, before the push",
		course: CONFLICTING,
		die: (w) => w.host.dies.at('push', () => w.agent.started.includes('conflicts')),
		broken: {
			what: "the Conflict fix is lost: its merge commit stays unpushed on the machine's branch, and every later run leaves the draft alone as its branch holds a commit the Code host lacks, so the conflict is never resolved and the body gets no block for the fix",
			shows: (end, unbroken) => {
				expect(unbroken.commits.filter((c) => c.startsWith(CONFLICT_FIX_COMMIT))).toHaveLength(1);
				expect(unbroken.pulls[0]?.conflictFixBlocks).toBe(1);
				expect(end.commits.filter((c) => c.startsWith(CONFLICT_FIX_COMMIT))).toEqual([]);
				expect(end.pulls[0]?.conflictFixBlocks).toBe(0);
			}
		}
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
		const w = world(AGENT_ISSUE);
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

	it('compares with an unbroken Feedback round, which answers the feedback with one commit and one reply, then reviews', async () => {
		const w = world();
		await build(w);
		const id = giveFeedback(w);
		await w.tracker.addSignal(FEATURE, 'go');
		// the exit code of a run that ended well
		expect(await FEEDBACK.run(w)).toBe('0');

		const end = ending(w);
		expect(end.pulls).toHaveLength(1);
		expect(end.commits.filter((c) => c.startsWith('#'))).toEqual(['#2', '#3']);
		expect(end.commits.filter((c) => c.startsWith(FEEDBACK_COMMIT))).toHaveLength(1);
		expect(w.agent.started.filter((s) => s === 'feedback')).toHaveLength(1);
		expect(end.replied).toEqual([id]);
		expect(end.statusNotes).toBe(1);
	});

	it('compares with an unbroken Pull-check fix, which pushes one fix commit and puts one round in the body', async () => {
		const w = world();
		await RED.start(w);
		await RED.run(w);

		const end = ending(w);
		expect(end.pulls).toHaveLength(1);
		expect(end.commits.filter((c) => c.startsWith('#'))).toEqual(['#2', '#3']);
		expect(end.commits.filter((c) => c.startsWith(PULL_FIX_COMMIT))).toHaveLength(1);
		expect(end.pulls[0]?.pullFixBlocks).toBe(1);
		expect(end.statusNotes).toBe(1);
	});

	it("compares with an unbroken Conflict fix, which pushes one merge commit and puts one fix's block in the body", async () => {
		const w = world();
		await CONFLICTING.start(w);
		await CONFLICTING.run(w);

		const end = ending(w);
		expect(end.pulls).toHaveLength(1);
		expect(end.commits.filter((c) => c.startsWith('#'))).toEqual(['#2', '#3']);
		expect(end.commits.filter((c) => c.startsWith(CONFLICT_FIX_COMMIT))).toHaveLength(1);
		expect(end.pulls[0]?.conflictFixBlocks).toBe(1);
		expect(end.statusNotes).toBe(1);
	});

	it("compares with an unbroken run whose Review leaves a person's issue on a line, which posts the Review once with one Review thread", async () => {
		const w = world(PERSON_ISSUE);
		await build(w);

		const end = ending(w);
		expect(end.pulls).toHaveLength(1);
		expect(end.commits.filter((c) => c.startsWith('#'))).toEqual(['#2', '#3']);
		expect(w.agent.started.filter((s) => s === 'reviewRound')).toEqual([]);
		expect(end.reviews).toBe(1);
		expect(end.threads).toBe(1);
		expect(end.statusNotes).toBe(1);
	});

	it("takes in a Feature whose run died in a Ticket's Session before it builds again, handing it back once with one ask", async () => {
		const first = POINTS[0];
		if (first === undefined) throw new Error('no point to run');
		const { stranded, end } = await resume(first);

		expect(stranded).toBe(true);
		expect(end.strandedAsks).toBe(1);
		expect(end.signals[FEATURE]).toEqual([]);
	});

	for (const point of POINTS) {
		const { broken } = point;
		// a point found broken runs as a known failure until its bug is fixed
		const test = broken === undefined ? it : it.fails;
		test(`resumes after a run dies ${point.at}, ending where an unbroken run ends`, async () => {
			const { reached, whole, again, stranded, end, unbroken: asUnbroken } = await resume(point);

			expect(reached).toBe('died');
			expect(again).toBe(whole);
			// the Feature the run left with working is taken in once, with one ask; an unbroken run posts none
			expect(asUnbroken.strandedAsks).toBe(0);
			expect(end.strandedAsks).toBe(stranded ? 1 : 0);
			expect(end.pulls).toHaveLength(1);
			expect(end.commits.filter((c) => c.startsWith('#'))).toEqual(['#2', '#3']);
			expect(end.statusNotes).toBe(1);
			// the pull request holds the code review of the build's last Review once, with no Review thread posted twice, and a Review round's commit at most once
			expect(end.reviews).toBe(asUnbroken.reviews);
			expect(end.verdicts).toEqual(asUnbroken.verdicts);
			expect(end.threads).toBe(asUnbroken.threads);
			expect(end.commits.filter((c) => c.startsWith(REVIEW_COMMIT)).length).toBeLessThanOrEqual(1);
			// a Feedback round's commit at most once, and each piece of feedback it answered gets one reply
			expect(end.commits.filter((c) => c.startsWith(FEEDBACK_COMMIT)).length).toBeLessThanOrEqual(
				1
			);
			expect(end.replied).toEqual(asUnbroken.replied);
			// a Pull-check fix's commit and a Conflict fix's merge commit at most once, each with its block in the body at most once
			expect(end.commits.filter((c) => c.startsWith(PULL_FIX_COMMIT)).length).toBeLessThanOrEqual(
				1
			);
			expect(
				end.commits.filter((c) => c.startsWith(CONFLICT_FIX_COMMIT)).length
			).toBeLessThanOrEqual(1);
			expect(end.pulls.map((p) => p.pullFixBlocks).every((n) => n <= 1)).toBe(true);
			expect(end.pulls.map((p) => p.conflictFixBlocks).every((n) => n <= 1)).toBe(true);
			expect(end).toEqual({ ...asUnbroken, strandedAsks: end.strandedAsks });
		});
		// The known failure above passes on any failed assertion; this pins it to the symptom it names, and fails once the bug is fixed, when the point drops `broken`.
		if (broken !== undefined) {
			it(`shows the bug found when a run dies ${point.at}: ${broken.what}`, async () => {
				const { reached, end, unbroken } = await resume(point);

				expect(reached).toBe('died');
				broken.shows(end, unbroken);
			});
		}
	}
});
