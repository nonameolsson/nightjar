// --once, --watch, nightjar <id> and doctor: which Feature to build next, which conflicting or red draft pull request the revisit passes fix first, and what happens to a Feature whose build fails on a fault.
import {
	askAPerson,
	askForReview,
	conflictsHandedOver,
	featureOfBody,
	handedEnd,
	handedOver,
	letGo,
	mirrorQueued,
	noteTickets,
	pauseDetail,
	payOwedWrites,
	payRateLimit,
	rateLimitPause,
	type ConflictFixOutcome,
	type FeatureOutcome,
	type Pause,
	type PausedNote,
	type PullFixOutcome,
	type RevisitedDraft
} from './build.js';
import { RateLimit } from './rate-limit.js';
import {
	nightjarPulls,
	type ChoiceQuestion,
	type CodeHost,
	type ConflictState,
	type NightjarDraft,
	type OpenPull,
	type Pull
} from './code-host.js';
import type { ExploreEnd } from './explore.js';
import { AUTOMATIC_ROUNDS, feedbackHistory, newPicks, newRequest } from './feedback-round.js';
import {
	BuildFault,
	faultAsk,
	faultCause,
	faultLine,
	passingFault,
	placeText,
	revisitFix,
	SetupFailure
} from './fault.js';
import { footer, withoutTermLinks } from './footer.js';
import { noResetWaitMs, pauseWords, type LimitFacts } from './limit.js';
import {
	isLoginLimit,
	loginPauseData,
	loginPauseOf,
	type LoginPause,
	type LoginPauses
} from './login-pause.js';
import { faultStep, feedbackLimitStep, retryStep, strandedStep } from './next-step.js';
import { nextTryOf, passingNext, type PassingNext } from './passing-retry.js';
import { NEEDS_A_PERSON, NEEDS_INFO } from './plan.js';
import { handedDraftOf, handedSignal, type HandedBack } from './handed-draft.js';
import { noteFor, type Logbook, type LogbookEntry, type Note } from './logbook.js';
import { owedOf } from './owed.js';
import {
	cannotSeeLine,
	NOT_BUILDING,
	notBuildingLine,
	notBuildingOf,
	skipsOf,
	type NotBuildingDeps
} from './not-building.js';
import { moveGos, moveLine, ticketGosOf } from './go-move.js';
import { conflictFixTurn, mergeOrder } from './merge-order.js';
import { lookForMerges, mergesMemory, type MergesPass } from './merges.js';
import { markPublished, readyToPublish } from './publish.js';
import { noChecksWaitMs, publishOn, type Config } from './config.js';
import {
	manyRepos,
	otherRepo,
	repoOf,
	reposOf,
	skipWhy,
	sweepNeverBuilt,
	type RepoReach
} from './repo-line.js';
import { DEFAULT_SIGNAL_NAMES, featureSignals, type Signal, type SignalNames } from './signals.js';
import {
	readStatusNote,
	retryCommentText,
	strandedSentence,
	untilText,
	type NoteState
} from './status-note.js';
import { pidAlive } from './status-reader.js';
import { tickSteps } from './step-ticks.js';
import { strandedOf, unendedBuildOf, type UnendedBuild } from './stranded.js';
import { BRANCH_PREFIX, builtOn, isFeatureBranch } from './worktree.js';
import {
	waitingTickets,
	type Named,
	type StatusReport,
	type TicketCounts,
	type WaitingItem
} from './status.js';
import type { PullBranch, TestMergeAnswer } from './test-merges.js';
import {
	statusNoteOf,
	type ItemId,
	type Standing,
	type Tracker,
	type WaitingExploration
} from './tracker.js';
import { why } from './say.js';
import { idMark } from './view-text.js';
import type { Newer } from './stale.js';
import type { PortLease } from './ports.js';

import { DEFAULT_POLL_SECONDS } from './person-config.js';

export const POLL_MS = DEFAULT_POLL_SECONDS * 1000;
// how long --watch waits after a pause that gave no reset time before it looks again; the daily limit's and a usage limit that said when it resets wait until then
export const PAUSE_MS = 30 * 60_000;
// how long the first Rate limit with no reset time of its own pauses the run; each such one after it doubles, up to PAUSE_MS
export const BACKOFF_MS = 60_000;

// The person's own pause and backoff (config.json's pauseMinutes and backoffSeconds), else PAUSE_MS and BACKOFF_MS.
export const pauseMsOf = (person: { readonly pauseMinutes?: number }): number =>
	person.pauseMinutes === undefined ? PAUSE_MS : person.pauseMinutes * 60_000;
export const backoffMsOf = (person: { readonly backoffSeconds?: number }): number =>
	person.backoffSeconds === undefined ? BACKOFF_MS : person.backoffSeconds * 1000;

// 09:05, the hour and minute on this machine's clock, as a person at its terminal reads the time
const clock = (at: Date) =>
	`${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;

export type Say = (line: string) => void;

// The variables that hand a piece of work its block of ports.
export type PortEnv = Readonly<Record<string, string>>;

// Where a piece of work runs, so its Slot claims the block of ports of that repo: a build or Feedback round in the repo the Feature's `**Repo:**` line names, a Pull-check fix or Conflict fix in the repo its draft is on, and an Exploration in the Home repo.
export type WorkPlace =
	| { readonly kind: 'feature'; readonly feature: ItemId }
	| { readonly kind: 'draft'; readonly draft: NightjarDraft }
	| { readonly kind: 'home' };

// What tells a --watch run to look for work now (docs/adr/0021): the page's Give the Go, through a wake request the run finds. `on` registers a listener for as long as the Queue sleeps, and returns the call that removes it; a wake that came while none listened is heard at once. `clear` forgets such a wake, as each poll does at its start, since that poll reads the Go.
export interface Wake {
	readonly on: (listener: () => void) => () => void;
	readonly clear: () => void;
}

// A Wake and the call that fires it: every listener registered at that moment hears it, or, with none, the next one registered before a `clear`
export function wakeSource(): Wake & { readonly fire: () => void } {
	const listeners = new Set<() => void>();
	let pending = false;
	return {
		on: (listener) => {
			listeners.add(listener);
			if (pending) {
				pending = false;
				listener();
			}
			return () => listeners.delete(listener);
		},
		clear: () => {
			pending = false;
		},
		fire: () => {
			if (listeners.size === 0) pending = true;
			for (const listener of [...listeners]) listener();
		}
	};
}

// The person's settings as --watch follows them while it runs (docs/adr/0067). The values themselves are read through `QueueDeps` each time they are used.
export interface FollowedSettings {
	// reads the file again; called before each look for work
	readonly reread: () => void;
	// registers a listener for a change of a value in force, and returns the call that removes it
	readonly onChange: (listener: () => void) => () => void;
	// whether the values in force leave room to go on past a Pause on this limit before its reset
	readonly leavesRoom: (limit: LimitFacts) => boolean;
}

export interface QueueDeps {
	readonly tracker: Tracker;
	// left out, the Queue polls only on its own clock
	readonly wake?: Wake;
	// --watch only: a change ends the sleep for the next poll, and a Pause it leaves room past; left out, the settings stay those the run started with
	readonly settings?: FollowedSettings;
	// whose Features to build
	readonly person: string;
	// the repos the run builds in, as a Feature's `**Repo:**` line names them, read afresh on each look: a Feature whose line names another repo is skipped, and so is one with no line where the run builds in more than one. Left out when the Code host names no repo, which skips none.
	readonly reach?: () => RepoReach;
	// the Logbook a skipped Feature's reason is written to, and the writes the run owes a Feature are recorded in and made again from on each tick; left out, a skip is said alone, and a write the Tracker refuses is said and not kept
	readonly logbook?: Logbook;
	// `say` is the Slot's own, which marks each line with the Feature's id when the run holds several Slots; `portEnv` is the block of ports the Slot claimed for this work, when the repo reserves ports
	readonly build: (feature: Named, say: Say, portEnv?: PortEnv) => Promise<FeatureOutcome>;
	// Claims the block of ports of the repo a Slot's work runs in, as that repo's factory.json reserves it: `none` when that repo reserves none, null when no block is free. Left out, no work claims one. The queue releases the lease when the work ends.
	readonly claimPorts?: (place: WorkPlace) => Promise<PortLease | 'none' | null>;
	readonly status: StatusReport;
	readonly now: () => Date;
	readonly say: Say;
	readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
	readonly signal?: AbortSignal;
	// how long --watch waits when idle; POLL_MS when left out
	readonly pollMs?: number;
	// how long a pause with no reset time lasts, and the first Rate limit backoff (config.json's pauseMinutes and backoffSeconds); PAUSE_MS and BACKOFF_MS when left out
	readonly pauseMs?: number;
	readonly backoffMs?: number;
	// the prefixes of Nightjar's branches (branchPrefixesOf), which a Feature's pull request may be on; `factory/` alone when left out
	readonly branchPrefixes?: readonly string[];
	// how many Slots the run holds (--parallel, else config.json's parallel); 1 when left out
	readonly slots?: number;
	// --watch only: newer Nightjar code than the one running, checked while idle
	readonly newer?: Newer;
	// factory.json's Signal names, for the Next step of a Feature handed back on a fault
	readonly signals?: SignalNames;
	// factory.json's `issueStatus`: true has each Status note the queue writes with a state, a hand-back or a pause, also mirror the Feature's Standing to the Tracker's own status, as the build loop's do (docs/adr/0043)
	readonly issueStatus?: boolean;
	// the revisit pass, when factory.json turns it on and the Code host can list Nightjar's drafts
	readonly pullChecks?: PullChecksPass;
	// the Conflict fix pass, when factory.json turns `conflicts` on and the Code host can list Nightjar's drafts; --watch only
	readonly conflicts?: ConflictsPass;
	// Feedback rounds a trusted request for changes starts, when the Code host can list Nightjar's open pull requests and answer their feedback
	readonly feedback?: FeedbackPass;
	// Publish (docs/adr/0006), when factory.json sets `publish` and the Code host can publish and list Nightjar's drafts; --watch only
	readonly publish?: PublishPass;
	// the merges each look reads, which end their Features' wait (docs/adr/0048), when the Code host can list Nightjar's merged pull requests; left out, a merged Feature's Status note and Signals stay as they were
	readonly merges?: MergesPass;
	// the Claude login's Pause (docs/adr/0019), shared by every run on the login: a Pause on a limit that is the login's is stored here when a Session reaches it, and a run that finds one still ahead takes no work until it passes
	readonly login?: LoginPauses;
	// Called as the run begins a Pause on a limit of a Claude login, with the stored Pause that holds it, or null for a limit the run reached itself: it gives the lines that say whose limit it is and how to go on with another account. They name accounts, so they are said on this machine alone and are no part of the Pause's own words. Left out, only the Pause is said.
	readonly pausedOn?: (held: LoginPause | null) => Promise<readonly string[]>;
	// --watch only: one Exploration of the issue `id` (docs/adr/0033), on the block of ports its Slot claimed; left out, --watch takes none. The issues to explore come from the Tracker's `explorations`, so a Tracker without it has none.
	readonly explore?: (id: ItemId, say: Say, portEnv?: PortEnv) => Promise<ExploreEnd>;
	// whether a process runs, which tells a run still going from one that ended without an outcome; `pidAlive` when left out
	readonly alive?: (pid: number) => boolean;
	// this run's own process id, which a Logbook start naming it cannot be a live run of: an earlier run's pid came round again; left out, no pid is taken for this run's
	readonly pid?: number;
	// the pid status.json named when this run began, the run's before it: it judges a run whose Logbook start names no process
	readonly lastPid?: number | null;
	// whether the head of the local branch `branch` is on the remote, which the comment on a Stranded Feature says; left out, it says nothing was pushed
	readonly branchPushed?: (branch: string) => Promise<boolean>;
	// the head of the local branch `branch` when it holds a commit `base` does not, which the Status note of a Stranded Feature names; left out, it names none
	readonly branchHead?: (branch: string, base: string) => Promise<string | undefined>;
}

// A Pause the login's store holds, as the run takes it on: its words, its limit and the reset it gave.
function pauseOfLogin(stored: LoginPause, now: Date): Pause {
	return {
		why: pauseWords(loginPauseData(stored), now),
		...(stored.reset === null ? {} : { resetsAt: Date.parse(stored.reset) / 1000 }),
		limit: {
			limit: stored.limit,
			window: stored.window,
			fill: stored.fill,
			...(stored.reserve === undefined ? {} : { reserve: stored.reserve }),
			...(stored.overageUsedUp === true ? { overageUsedUp: true } : {}),
			...(stored.logins === undefined ? {} : { logins: stored.logins })
		}
	};
}

// Stores a Pause that belongs to the Claude login, so every run and page on it sees it; a Pause on the daily limit, or on no limit, is the repo's or the run's and stays out. A Pause on the Usage reserve comes from a stored one that refused the run a Session (src/reserve.ts), which may be another account's: that one stays as it is, and is given back. Null for a limit the run reached itself. A store that fails is said and the run goes on. On a Login pool each login's own was stored as its Session reached the limit (src/pool-session.ts), so nothing is stored here, and the pool's Pause is given back, null once one of its logins is free.
export function rememberPause(
	login: LoginPauses | undefined,
	paused: Pause,
	now: Date,
	say: Say,
	pauseMs: number = PAUSE_MS
): LoginPause | null {
	if (login === undefined) return null;
	const stored = loginPauseOf(paused, now, pauseMs);
	if (stored === null) return null;
	if (login.pooled === true) return login.read(now);
	const held = stored.limit === 'reserve' ? login.read(now) : null;
	if (held?.limit === 'reserve') return held;
	try {
		login.write(stored, now);
	} catch (error) {
		say(`could not store the pause for the Claude login's other runs: ${why(error)}`);
	}
	return null;
}

// What a run says and does on starting, or on looking for work, when the login holds a Pause still ahead: its words, the Pause itself as the run takes it on and as it is stored, and how long it waits. Null when the login holds none.
export function loginHold(
	login: LoginPauses | undefined,
	now: Date
): { readonly pause: Pause; readonly stored: LoginPause; readonly waitMs: number } | null {
	const stored = login?.read(now) ?? null;
	if (stored === null) return null;
	const waitMs = Date.parse(stored.until) - now.getTime();
	return { pause: pauseOfLogin(stored, now), stored, waitMs };
}

export interface PublishPass {
	// the Code host's open drafts on Nightjar's branches
	readonly drafts: () => Promise<NightjarDraft[]>;
	// takes one draft out of draft, and marks its body so the Pull-check pass keeps to it
	readonly publish: (draft: NightjarDraft) => Promise<void>;
	// with the Conflict fix on, a draft the Code host says conflicts waits for it
	readonly conflicts?: boolean;
	// how long a draft's head commit with no Pull checks waits before it counts as green; NO_CHECKS_WAIT_MS when left out
	readonly noChecksMs?: number;
	// asks the owner a Nightjar App acts for to review a draft just published, so the Code host notifies them (docs/adr/0051); left out where Nightjar acts as the owner or the Code host cannot ask
	readonly review?: {
		readonly reviewer: string;
		readonly request: (draft: NightjarDraft) => Promise<void>;
	};
}

// The pass, or null when factory.json leaves `publish` off or the Code host cannot publish or list Nightjar's drafts; `conflicts` is factory.json's conflicts block. `owner` is `Tracker.owner`: the owner a Nightjar App acts for, whom each published draft asks for a review when the Code host can.
export function publishPass(
	publish: Config['publish'],
	codeHost: CodeHost,
	conflicts?: { readonly enabled?: boolean | undefined },
	owner?: string
): PublishPass | null {
	const list = codeHost.nightjarDrafts?.bind(codeHost);
	const take = codeHost.publish?.bind(codeHost);
	if (!publishOn(publish) || list === undefined || take === undefined) return null;
	const ask = codeHost.requestReview?.bind(codeHost);
	return {
		conflicts: conflicts?.enabled === true,
		noChecksMs: noChecksWaitMs(publish),
		...(owner === undefined || ask === undefined
			? {}
			: { review: { reviewer: owner, request: (draft) => ask(draft.pull, owner) } }),
		// only Publish reads the commits, to see that no person pushed
		drafts: () => list({ commits: true }),
		publish: async (draft) => {
			await take(draft.pull);
			// its own Publish is no person engaging: the mark is what tells the Pull-check pass it may still fix this pull request
			await codeHost.editBody(draft.pull, markPublished(draft.body));
		}
	};
}

export interface FeedbackPass {
	// the open pull requests on Nightjar's branches
	readonly pulls: () => Promise<OpenPull[]>;
	// the Feature built with no Go, its Feedback round started by the request for changes `asked`
	readonly answer: (
		feature: Named,
		asked: string,
		say: Say,
		portEnv?: PortEnv
	) => Promise<FeatureOutcome>;
	// how many automatic Feedback rounds `open` may get, from its repo's factory.json (limits.feedbackRounds); AUTOMATIC_ROUNDS when left out
	readonly rounds?: (open: OpenPull) => number;
	// the person's issues with Choices of `open`'s last Review and their picks; left out when its Code host reads none, and then only a request for changes starts a round
	readonly questions?: QuestionsOf;
}

// Reads the person's issues with Choices of an open pull request's last Review.
type QuestionsOf = (open: OpenPull) => Promise<ChoiceQuestion[]>;

// How the Code host reads the Choices on an open pull request, or undefined when it reads none.
function questionsOf(codeHost: CodeHost): QuestionsOf | undefined {
	const read = codeHost.questions?.bind(codeHost);
	return read === undefined ? undefined : (open) => read(open.pull);
}

// How the Code host lists the open pull requests on Nightjar's branches, or null when it cannot.
function listedPulls(codeHost: CodeHost): FeedbackPass['pulls'] | null {
	const list = codeHost.openPulls?.bind(codeHost);
	if (list === undefined) return null;
	return () => nightjarPulls({ branchPrefixes: codeHost.branchPrefixes, openPulls: list });
}

// Nightjar's open pull requests, or null when the Code host cannot list them or cannot answer their feedback.
function openPullsOf(codeHost: CodeHost): FeedbackPass['pulls'] | null {
	if (codeHost.feedback === undefined || codeHost.reply === undefined) return null;
	return listedPulls(codeHost);
}

// The pass, or null when the Code host cannot list Nightjar's open pull requests or answer their feedback.
export function feedbackPass(
	codeHost: CodeHost,
	answer: FeedbackPass['answer'],
	rounds: number = AUTOMATIC_ROUNDS
): FeedbackPass | null {
	const pulls = openPullsOf(codeHost);
	if (pulls === null) return null;
	const questions = questionsOf(codeHost);
	return { pulls, answer, rounds: () => rounds, ...(questions === undefined ? {} : { questions }) };
}

// A revisit pass: the Code host's open drafts on Nightjar's branches, and one fix of a draft it takes.
export interface DraftsPass<O> {
	readonly drafts: () => Promise<NightjarDraft[]>;
	readonly fix: (taken: RevisitedDraft, say: Say, portEnv?: PortEnv) => Promise<O>;
}

// The Pull-check pass: one Pull-check fix round on a red draft.
export type PullChecksPass = DraftsPass<PullFixOutcome>;

// The test merges of one repo's pull requests, given the answer of the last time.
export type TestMergesOf = (
	pulls: readonly PullBranch[],
	before: TestMergeAnswer | undefined
) => Promise<TestMergeAnswer>;

// One repo's pull requests, as the Conflict fix pass reads them to work out the Merge order.
export interface MergeLine {
	// the repo's name, which tells the repos of a run apart
	readonly repo: string;
	// the open pull requests on Nightjar's branches, drafts or not; left out when the Code host cannot list them, and the line is then its drafts alone
	readonly pulls?: () => Promise<readonly OpenPull[]>;
	// what the Code host says of a pull request that is no longer a draft; left out when it cannot say
	readonly conflicts?: (pull: Pull) => Promise<ConflictState>;
	readonly testMerges: TestMergesOf;
}

// The Conflict fix pass: one Conflict fix on the draft whose turn it is, by the Merge order of the repo it is in.
export interface ConflictsPass extends DraftsPass<ConflictFixOutcome> {
	// the pull requests of the repo a listed draft is in
	readonly line: (draft: NightjarDraft) => MergeLine;
}

// A revisit pass, or null when its block of factory.json leaves it off or the Code host cannot list Nightjar's drafts.
function draftsPass<O>(
	block: { readonly enabled?: boolean | undefined } | undefined,
	codeHost: CodeHost,
	fix: DraftsPass<O>['fix']
): DraftsPass<O> | null {
	const list = codeHost.nightjarDrafts?.bind(codeHost);
	if (block?.enabled !== true || list === undefined) return null;
	return { drafts: list, fix };
}

// The Pull-check pass, as factory.json's pullChecks sets it.
export const pullChecksPass = (
	pullChecks: { readonly enabled?: boolean | undefined } | undefined,
	codeHost: CodeHost,
	fix: PullChecksPass['fix']
): PullChecksPass | null => draftsPass(pullChecks, codeHost, fix);

// The Conflict fix pass over the drafts of `repo`, as factory.json's conflicts sets it.
export function conflictsPass(
	conflicts: { readonly enabled?: boolean | undefined } | undefined,
	codeHost: CodeHost,
	fix: ConflictsPass['fix'],
	repo: { readonly name: string; readonly testMerges: TestMergesOf }
): ConflictsPass | null {
	const pass = draftsPass(conflicts, codeHost, fix);
	if (pass === null) return null;
	const pulls = listedPulls(codeHost);
	const said = codeHost.conflicts?.bind(codeHost);
	const line: MergeLine = {
		repo: repo.name,
		...(pulls === null ? {} : { pulls }),
		...(said === undefined ? {} : { conflicts: said }),
		testMerges: repo.testMerges
	};
	return { ...pass, line: () => line };
}

// What a pass holds a draft to beyond the four conditions: its Conflict fix setting and its wait for Pull checks.
export const readinessOf = (pass: Pick<PublishPass, 'conflicts' | 'noChecksMs'>) => ({
	conflicts: pass.conflicts === true,
	...(pass.noChecksMs === undefined ? {} : { noChecksMs: pass.noChecksMs })
});

// The drafts the pass would publish, oldest first.
const readyDrafts = (pass: PublishPass, drafts: readonly NightjarDraft[], now: Date) =>
	drafts
		.filter((d) => readyToPublish(d, now, readinessOf(pass)))
		.sort((a, b) => a.pull.id - b.pull.id);

// One draft Publish takes out of draft, the oldest that meets its four conditions, or null when none does. A pull request whose publishing failed is not tried again in this run.
async function publishNext(
	deps: QueueDeps,
	pass: PublishPass,
	failed: Set<number>
): Promise<NightjarDraft | null> {
	let drafts: NightjarDraft[];
	try {
		drafts = await pass.drafts();
	} catch (fault) {
		// a Rate limit pauses the run, and the draft is read again after it
		if (fault instanceof RateLimit) throw fault;
		deps.say(`could not read Nightjar's draft pull requests: ${why(fault)}`);
		return null;
	}
	const next = readyDrafts(pass, drafts, deps.now()).find((d) => !failed.has(d.pull.id));
	if (next === undefined) return null;
	try {
		await pass.publish(next);
		deps.say(`published ${next.pull.url}`);
		await askOwnerToReview(deps, pass, next);
		return next;
	} catch (fault) {
		// a Rate limit is no failure that keeps the draft off for the run: it is published after the pause
		if (fault instanceof RateLimit) throw fault;
		failed.add(next.pull.id);
		deps.say(`could not publish ${next.pull.url}: ${why(fault)}`);
		return null;
	}
}

// Writes a Feature's Logbook entries, or nothing where the run has no Logbook.
const noteOf = (deps: Pick<QueueDeps, 'logbook' | 'now'>, feature: ItemId): Note | undefined =>
	deps.logbook === undefined ? undefined : noteFor(deps.logbook, feature, deps.now);

// The owner's review of a draft Publish just took out of draft, when the pass has an owner to ask; a refusal goes to the Feature's Logbook, the Feature being the one the pull request body names. A draft the owner opened, as Nightjar did as them before a Nightjar App, is not asked: the Code host refuses a request to a pull request's author.
async function askOwnerToReview(
	deps: Pick<QueueDeps, 'say' | 'logbook' | 'now'>,
	pass: PublishPass,
	draft: NightjarDraft
): Promise<void> {
	if (pass.review === undefined) return;
	const { reviewer, request } = pass.review;
	if (draft.author?.toLowerCase() === reviewer.toLowerCase()) return;
	const feature = featureOfBody(draft.body);
	await askForReview(deps, {
		reviewer,
		pull: draft.pull,
		feature,
		when: 'published',
		request: () => request(draft),
		note: feature === undefined ? undefined : noteOf(deps, feature)
	});
}

// Hands a Feature back to a person after a fault: the Status note and a new comment naming where the fault happened, from a BuildFault, and whether giving the Go again is likely to help, needs info on, and the Go and the claim off, working last. A write the Tracker refuses is owed: the Logbook says so and the run makes it on its next tick. The stack trace is in the Logbook, never here.
// The Go comes off, so a fault on a Feature that carries it is not built again on every pass.
// `ranOut`, when given, is the tries the run made in a row, each stopped on a passing fault, which ran out (docs/adr/0038); the comment says so.
export async function handBack(
	deps: QueueDeps,
	feature: Named,
	fault: unknown,
	startedAt?: string,
	ranOut?: number
): Promise<void> {
	const { id, title } = feature;
	const reason = why(fault);
	const at = fault instanceof BuildFault ? fault : null;
	const cause = faultCause(fault, at?.place ?? null);
	// a setup rerun that failed names the worktree and the command that repair it
	const inner = at === null ? fault : at.fault;
	const repair = inner instanceof SetupFailure ? inner.repair : undefined;
	const next =
		deps.signals === undefined
			? undefined
			: faultStep(deps.signals, {
					passing: passingFault(fault),
					...(at === null ? {} : { place: at.place.kind }),
					...(repair === undefined ? {} : { repair })
				});
	deps.say(`${idMark(id)} failed: ${reason}`);
	deps.status.happened({
		kind: 'failed',
		feature: id,
		title,
		why: reason,
		...(startedAt === undefined ? {} : { startedAt }),
		...(next === undefined ? {} : { next }),
		cause
	});
	// a Rate limit on the Tracker is owed as a refusal is, with every write after it: the hand-back has no pause to leave them to, and the next tick makes them
	await letGo(
		deps,
		{ id },
		handedEnd(deps.tracker, id, 'needsInfo', {
			ask: faultAsk({
				fault,
				place: at?.place ?? null,
				pull: at?.pull ?? null,
				next: next ?? [],
				...(ranOut === undefined ? {} : { ranOut })
			}),
			cause,
			tickets: at?.tickets ?? [],
			session: at?.session ?? null,
			...(at?.commit === undefined ? {} : { commit: at.commit })
		}),
		noteOf(deps, id),
		{ owesRateLimit: true }
	);
}

// A build that stopped on a passing fault, tried again (docs/adr/0038): the Logbook's `retry` entry, which holds the run off the Feature until its next try, then the Status note saying Paused until then with the Cause passing fault, the Go back on, and a comment naming the Cause, the fault, the try and the time of the next, working off last, as a Pause lets go. A write the Tracker refuses is owed, as a hand-back's is.
export async function retryLater(
	deps: QueueDeps,
	feature: Named,
	fault: unknown,
	next: Extract<PassingNext, { readonly kind: 'retry' }>
): Promise<void> {
	const { id } = feature;
	const at = fault instanceof BuildFault ? fault : null;
	const reason = faultLine(fault);
	const where = at === null ? '' : ` ${placeText(at.place)}`;
	const attempt = `try ${String(next.attempt)} of ${String(next.of)}`;
	const step = retryStep(deps.signals ?? DEFAULT_SIGNAL_NAMES, {
		at: untilText(next.until),
		attempt: next.attempt,
		of: next.of
	});
	deps.say(
		`${idMark(id)} stopped on a passing fault (${attempt}): ${reason}; the Go is back on, and the run tries it again at ${clock(new Date(next.until))}`
	);
	const note = noteOf(deps, id);
	try {
		note?.({
			kind: 'retry',
			why: why(fault),
			attempt: next.attempt,
			of: next.of,
			until: next.until
		});
	} catch (error) {
		deps.say(`${idMark(id)}: could not write its next try to the Logbook: ${why(error)}`);
	}
	const sentence = `Nightjar stopped on a passing fault${where} (${attempt})${reason === '' ? '' : `: ${reason}`}.`;
	const session = at?.session ?? null;
	const pull = at?.pull ?? null;
	await letGo(
		deps,
		{ id },
		{
			signal: 'go',
			note: {
				state: 'paused',
				until: next.until,
				sentence,
				cause: 'passing',
				tickets: at?.tickets ?? [],
				pull: pull === null ? null : { url: pull },
				next: step,
				session,
				...(at?.commit === undefined ? {} : { commit: at.commit })
			},
			comment: retryCommentText({
				sentence,
				until: next.until,
				next: step,
				...(pull === null ? {} : { pull }),
				logbook: { feature: id, session }
			})
		},
		note,
		{ owesRateLimit: true }
	);
}

// A build stopped on a fault: one that looks passing is tried again while it has tries left (`retryLater`), and handed back as any fault is once they ran out. With no Logbook to keep the count in, the Feature is handed back at once, as before.
async function stoppedOnFault(
	deps: QueueDeps,
	feature: Named,
	fault: unknown,
	startedAt: string
): Promise<void> {
	const { logbook } = deps;
	if (logbook === undefined || !passingFault(fault)) {
		await handBack(deps, feature, fault, startedAt);
		return;
	}
	const next = passingNext(logbook.read(feature.id) ?? [], deps.now());
	if (next.kind === 'retry') await retryLater(deps, feature, fault, next);
	else await handBack(deps, feature, fault, startedAt, next.of);
}

// What the Status note of a Feature lists when a Rate limit stopped its build before the build knew its Tickets.
const NOTHING_LISTED: PausedNote = { tickets: [], session: null, pull: null };

// One Feature; a fault after the claim leaves it with the person, not stuck as being worked on, unless it looks passing and the build has tries left, when the Go goes back on for the run to try it again (docs/adr/0038). A Rate limit is no fault: the build pauses, and nothing is written while it holds.
export async function buildOne(
	deps: QueueDeps,
	feature: Named,
	build: (feature: Named) => Promise<FeatureOutcome> = (f) => deps.build(f, deps.say)
): Promise<FeatureOutcome | null> {
	const startedAt = deps.now().toISOString();
	try {
		return await build(feature);
	} catch (fault) {
		if (fault instanceof RateLimit) {
			return { kind: 'paused', ...rateLimitPause(fault), owed: NOTHING_LISTED };
		}
		await stoppedOnFault(deps, feature, fault, startedAt);
		return null;
	}
}

// The Features the run builds: those whose `**Repo:**` line names a repo it builds in, and those with no line where it builds in one repo. Each one skipped is said, and written to its Logbook, once for each time it is added to `told`; it keeps its Go and its Signals, and nothing is pushed or commented. A line that names no repo is no skip: the build hands that Feature back with the fault.
function inRepo<F extends { readonly id: ItemId; readonly title: string; readonly body: string }>(
	deps: Pick<QueueDeps, 'reach' | 'say' | 'logbook' | 'now'>,
	features: readonly F[],
	told: Set<string> = new Set(),
	building: readonly string[] = []
): F[] {
	const skips = skipsOf(deps, features, building);
	return features.filter((f) => {
		const reason = skips.get(f.id) ?? null;
		if (reason === null) return true;
		if (!told.has(`${f.id} ${reason}`)) {
			told.add(`${f.id} ${reason}`);
			deps.say(`skipped ${idMark(f.id)} ${f.title}: ${reason}`);
			if (deps.logbook !== undefined) {
				try {
					noteFor(deps.logbook, f.id, deps.now)({ kind: 'skipped', why: reason });
				} catch {
					// the line above says it; a Logbook that cannot be written never stops the run
				}
			}
		}
		return false;
	});
}

const samePerson = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// Why `nightjar <id>` may not claim this Feature, or null when it may. Working comes first: a claim takes the Go off.
export async function cannotClaim(
	deps: Pick<QueueDeps, 'tracker' | 'person' | 'reach'>,
	id: ItemId
): Promise<string | null> {
	const { assignees, signals, parent } = await deps.tracker.standing(id);
	// a Ticket is built by its Feature, so building it alone would build it twice
	if (parent !== undefined) {
		return `${idMark(id)} is a Ticket of ${idMark(parent)}, so that Feature owns it and Nightjar leaves it alone. Build ${idMark(parent)} instead.`;
	}
	// a Sweep is never built (docs/adr/0023), whatever it carries
	const { body } = await deps.tracker.feature(id);
	if (reposOf(body) !== null) return sweepNeverBuilt(id);
	if (signals.includes('working')) {
		return `${idMark(id)} already carries the working Signal: another run is building it, or one stopped without clearing it. If none is running, take the Signal off and run again.`;
	}
	if (!assignees.some((a) => samePerson(a, deps.person))) {
		return `${idMark(id)} is not assigned to ${deps.person}, so Nightjar leaves it alone. Assign it to ${deps.person} first.`;
	}
	if (!signals.includes('go')) {
		return `${idMark(id)} does not carry the Go, so Nightjar leaves it alone. Give it the Go first.`;
	}
	// a Feature of a repo this run does not build in is built by a run there, with its Go and Signals as they are
	const reach = deps.reach?.();
	if (reach === undefined) return null;
	// the run builds in more than one repo when a Feature the Tracker holds for the person names another, as a pass over the Queue reads it; `nightjar <id>` holds the run lock and has built nothing yet, so no Feature of this run is in a Slot to add
	const held = (await deps.tracker.assignedFeatures(deps.person)).map((f) => f.body);
	const other = skipWhy(body, reach, manyRepos(reach, [body, ...held]));
	if (other === null) return null;
	const fix =
		repoOf(body) === null
			? 'Add a `**Repo:**` line naming the repo it builds in.'
			: 'Run Nightjar in that repo instead.';
	return `${idMark(id)} is skipped: ${other}. ${fix}`;
}

// Takes in the Features this machine's runs left Stranded (docs/adr/0024), before the run takes any work: each gets needs info, a Status note saying the run that took it ended without an outcome, and a comment, which notifies the person, naming the last thing that run recorded and whether anything was pushed, working off last (`letGo`); then a `stranded` entry ends that run. Only a Feature whose latest local Build (`unendedBuildOf`) was never let go is read from the Tracker, so one no run on this machine took is never touched; `strandedOf` judges the rest. A Rate limit is thrown, for the run to pause on; another fault on one Feature is said, and the others are still taken in.
export async function takeInStranded(deps: QueueDeps): Promise<void> {
	const { logbook } = deps;
	if (logbook?.features === undefined) return;
	const live = deps.alive ?? pidAlive;
	// this run has taken nothing yet, so a run whose start names this process is an earlier one whose pid came round again
	const alive = (pid: number) => pid !== deps.pid && live(pid);
	let me: string | null = null;
	for (const id of logbook.features()) {
		const entries = logbook.read(id) ?? [];
		const run = unendedBuildOf(entries);
		if (run === null) continue;
		try {
			me ??= await deps.tracker.me();
			await takeIn(deps, { id, entries, run }, { alive, me, logbook });
		} catch (fault) {
			if (fault instanceof RateLimit) throw fault;
			deps.say(
				`${idMark(id)}: could not take in the run that ended without an outcome: ${why(fault)}`
			);
		}
	}
}

// The commit the Status note of a Stranded Feature names, as no run has its worktree open: the head of this machine's `branch`, when it holds a commit the base of the Feature's last Build does not. None where no entry says that base, as one logged before it was kept.
async function localHead(
	deps: Pick<QueueDeps, 'branchHead'>,
	entries: readonly LogbookEntry[],
	branch: string
): Promise<string | undefined> {
	const base = entries.findLast((e) => e.kind === 'buildStarted')?.base;
	return base === undefined ? undefined : deps.branchHead?.(branch, base);
}

// The state the Feature's Status note says, null with no note or one whose headline cannot be read.
async function noteStateOf(
	deps: Pick<QueueDeps, 'tracker' | 'now'>,
	id: ItemId,
	me: string
): Promise<NoteState | null> {
	if (deps.tracker.statusNote === undefined) return null;
	const found = statusNoteOf(await deps.tracker.comments(id), me, deps.tracker.owner);
	if (found === undefined) return null;
	return readStatusNote(found.body, deps.now().toISOString()).current?.state ?? null;
}

// One Feature whose last local run never ended: repaired when `strandedOf` says it is Stranded, else left as it is.
async function takeIn(
	deps: QueueDeps,
	of: {
		readonly id: ItemId;
		readonly entries: readonly LogbookEntry[];
		readonly run: UnendedBuild;
	},
	o: { readonly alive: (pid: number) => boolean; readonly me: string; readonly logbook: Logbook }
): Promise<void> {
	const { tracker } = deps;
	const { id, entries, run } = of;
	const { assignees, signals, parent } = await tracker.standing(id);
	if (parent !== undefined || !assignees.some((a) => samePerson(a, deps.person))) return;
	if (run.whileHandedBack) {
		const pid = run.pid ?? deps.lastPid ?? null;
		if ((pid !== null && o.alive(pid)) || !signals.includes('working')) return;
		await letGo(deps, { id }, { signal: null, note: null }, noteFor(o.logbook, id, deps.now));
		deps.say(
			`${idMark(id)}: the run that took it at ${clock(new Date(run.startedAt))} for a Conflict fix ended without an outcome; working is off, and its hand-back stands`
		);
		return;
	}
	const note = signals.includes('working') ? null : await noteStateOf(deps, id, o.me);
	const pushed =
		run.branch === null || deps.branchPushed === undefined
			? false
			: await deps.branchPushed(run.branch);
	const stranded = strandedOf({
		lastBuild: { ...run, pid: run.pid ?? deps.lastPid ?? null, pushed },
		alive: o.alive,
		tracker: { signals, note }
	});
	if (stranded === null) return;
	const feature = await tracker.feature(id);
	const built = new Set(
		entries.flatMap((e) => (e.kind === 'ticketBuilt' && e.ticket !== undefined ? [e.ticket] : []))
	);
	const tickets = noteTickets(feature, await tracker.tickets(id), built);
	const pull = entries.findLast((e) => e.kind === 'pullOpened');
	const session = run.entries.findLast((e) => e.session !== undefined)?.session ?? null;
	const next = strandedStep(deps.signals ?? DEFAULT_SIGNAL_NAMES);
	const left =
		run.branch === null
			? 'Nothing was pushed.'
			: pushed
				? `Its branch \`${run.branch}\` was pushed as the run left it.`
				: `Nothing it left on \`${run.branch}\` since that branch's last push was pushed: it stays on the machine that ran it, and the next build goes on from it there.`;
	const log = noteFor(o.logbook, id, deps.now);
	const commit = run.branch === null ? undefined : await localHead(deps, entries, run.branch);
	await letGo(
		deps,
		{ id },
		handedEnd(deps.tracker, id, 'needsInfo', {
			ask: {
				sentence: strandedSentence(stranded.startedAt),
				cause: `It stopped before it said how the Feature stands, and the next run found it still taken. The last thing it recorded: ${stranded.reason}. ${left}`,
				...(pull?.kind === 'pullOpened' ? { pull: { url: pull.url } } : {}),
				next
			},
			cause: 'stranded',
			tickets,
			session,
			...(commit === undefined ? {} : { commit })
		}),
		log
	);
	deps.status.happened({
		kind: 'needs-info',
		feature: id,
		ticket: null,
		why: `the run that took it ended without an outcome: ${stranded.reason}`,
		next,
		cause: 'stranded'
	});
	log({
		kind: 'stranded',
		started: stranded.startedAt,
		why: stranded.reason,
		pushed: stranded.pushed
	});
	deps.say(
		`${idMark(id)}: the run that took it at ${clock(new Date(stranded.startedAt))} ended without an outcome (${stranded.reason}); handed back with needs info`
	);
}

// The Features waiting on the person, each with the Signal it carries; the last answer when the Tracker fails, so a bad poll does not empty the panel.
async function readWaitingFeatures(
	deps: QueueDeps,
	previous: WaitingItem[]
): Promise<WaitingItem[]> {
	try {
		return ((await deps.tracker.waitingOn?.(deps.person)) ?? []).map((f) => ({
			kind: 'feature',
			id: f.id,
			title: f.title,
			why: f.signal === 'needsInfo' ? NEEDS_INFO : NEEDS_A_PERSON
		}));
	} catch (fault) {
		if (fault instanceof RateLimit) throw fault;
		deps.say(`could not read what waits on ${deps.person}: ${why(fault)}`);
		return previous;
	}
}

// Tells the status file the Queue and Waiting on you, keeping the Features that wait from one read to the next.
function waitingOnYou(deps: QueueDeps) {
	const canList = deps.tracker.waitingOn !== undefined;
	let features: WaitingItem[] = [];
	// null for a Feature whose count could not be read; empty when the Tracker cannot count
	let counts = new Map<ItemId, TicketCounts | null>();
	// the counts of the Features in the Queue and in Waiting on you; a fault leaves every one unread, never the refresh broken
	const readCounts = async (queue: readonly Named[]) => {
		const count = deps.tracker.ticketCounts?.bind(deps.tracker);
		if (count === undefined) return;
		const ids = [...new Set([...queue, ...features].map((f) => f.id))];
		try {
			const got = await count(ids);
			counts = new Map(ids.map((id) => [id, got.get(id) ?? null]));
		} catch (fault) {
			if (fault instanceof RateLimit) throw fault;
			deps.say(`could not count the Tickets of the Features: ${why(fault)}`);
			counts = new Map(ids.map((id) => [id, null]));
		}
	};
	const withCount = <T extends Named>(item: T): T =>
		counts.has(item.id) ? { ...item, ticketCounts: counts.get(item.id) ?? null } : item;
	return {
		read: async (queue: readonly Named[]) => {
			if (canList) features = await readWaitingFeatures(deps, features);
			await readCounts(queue);
		},
		// `tickets` are those of `built`, the Feature just built, which only a Feature that ended well says
		tell: (queue: Named[], outcome: FeatureOutcome | null = null, built: Named | null = null) => {
			const tickets =
				built !== null && (outcome?.kind === 'pull' || outcome?.kind === 'nothing')
					? waitingTickets(outcome.waiting, built.id)
					: [];
			deps.status.refreshed(queue.map(withCount), {
				items: [...features.map(withCount), ...tickets],
				trackerCannotList: !canList
			});
		}
	};
}

// How long the next Rate limit with no reset time of its own pauses for: `ms` starts at BACKOFF_MS and doubles on each such pause, up to PAUSE_MS.
interface Backoff {
	ms: number;
}

// Waits out one pause: until the limit's reset time when it gave one still ahead, else PAUSE_MS. A Rate limit that gave no reset time, or one already past, backs off instead, for `backoff.ms`. A Rate limit's pause says so, as no build said it. `early` ends it before its time, as the person's settings leave room again. Answers when the pause ends, as an ISO date.
async function waitOutPause(
	deps: Pick<QueueDeps, 'now' | 'status' | 'say' | 'sleep' | 'signal' | 'pauseMs'>,
	paused: Pause,
	backoff: Backoff,
	waitMs?: number,
	early?: AbortSignal
): Promise<string> {
	const over = () => early?.aborted === true && deps.signal?.aborted !== true;
	const goOn = (): string => {
		deps.say('your settings leave room again, so the run goes on');
		deps.status.unpaused?.();
		return deps.now().toISOString();
	};
	// a sleep never sees a signal that ended before it began
	if (over()) return goOn();
	const { why: reason, resetsAt, rateLimit } = paused;
	const now = deps.now().getTime();
	const reset = resetsAt === undefined ? 0 : resetsAt * 1000 - now;
	const most = deps.pauseMs ?? PAUSE_MS;
	let ms = waitMs ?? (reset > 0 ? reset : noResetWaitMs(paused.limit, most));
	// a reset already behind the clock means the quota is likely back: back off, so a stale reset or a skewed clock cannot loop
	if (rateLimit === true && (resetsAt === undefined || reset <= 0)) {
		ms = Math.min(backoff.ms, most);
		backoff.ms = Math.min(backoff.ms * 2, most);
	}
	const until = new Date(now + ms);
	deps.status.doing({
		kind: 'paused',
		why: reason,
		until: until.toISOString(),
		...pauseDetail(paused)
	});
	if (rateLimit === true) deps.say(`paused until ${clock(until)}: ${reason}`);
	const ends = [deps.signal, early].filter((s) => s !== undefined);
	await deps.sleep(ms, early === undefined ? deps.signal : AbortSignal.any(ends));
	if (over()) return goOn();
	return until.toISOString();
}

// What a Rate limit's pause owes a Feature once it ends. A build owes the Go back and its Status note (`note`, what the note lists). A revisit pass's fix took no Go and left the Feature none, so it owes only the working Signal off (`note` null), and the draft is taken again.
interface Owing {
	readonly pause: Pause;
	readonly note: PausedNote | null;
}

const payOwing = (deps: QueueDeps, feature: ItemId, { pause, note }: Owing, until: string) =>
	note === null
		? letGo(deps, { id: feature }, { signal: null, note: null }, noteOf(deps, feature))
		: payRateLimit(deps, feature, pause, note, until, noteOf(deps, feature));

// Makes the writes the Logbook says the run owes the Features in `suspects`, those not in `busy`: each in the order letting go makes them, working last. A Feature owed nothing leaves `suspects`. A Rate limit is thrown, for the run to pause on.
async function payLogged(
	deps: QueueDeps,
	suspects: Set<ItemId>,
	busy: ReadonlySet<ItemId>
): Promise<void> {
	const { logbook } = deps;
	if (logbook === undefined) return;
	for (const id of [...suspects]) {
		if (busy.has(id)) continue;
		const owed = owedOf(logbook.read(id) ?? []);
		if (owed === null) {
			suspects.delete(id);
			continue;
		}
		await payOwedWrites(deps, { id }, owed, noteFor(logbook, id, deps.now));
	}
}

// `nightjar <id>`: the Rate limit that stopped the build is waited out, then what its pause owes the Feature is written, so it is left with the Go and not with working, which only a person could clear. A Rate limit on those writes is waited out in turn. A person's stop ends the wait, and writes nothing.
async function waitOutRateLimit(deps: QueueDeps, feature: ItemId, owing: Owing): Promise<void> {
	const backoff = { ms: deps.backoffMs ?? BACKOFF_MS };
	let paused: Pause = owing.pause;
	for (;;) {
		const until = await waitOutPause(deps, paused, backoff);
		if (deps.signal?.aborted === true) return;
		try {
			await payOwing(deps, feature, { ...owing, pause: paused }, until);
			return;
		} catch (fault) {
			if (fault instanceof RateLimit) {
				paused = rateLimitPause(fault);
				continue;
			}
			deps.say(`${idMark(feature)}: could not put the Go back after the pause: ${why(fault)}`);
			return;
		}
	}
}

const named = ({ id, title }: Named): Named => ({ id, title });

// A draft is taken once per head commit in a run: a new commit, such as a pushed fix, makes it new again.
const triedKey = (d: NightjarDraft) => `${String(d.pull.id)} ${d.headCommit}`;

// A draft the Pull-check pass fixes: its Pull checks done and one red, and the pass has not handed it to a person, which it stays with once they take needs a person off. The Conflict fix pass's mark does not keep it off.
const isRed = ({ checks, body }: NightjarDraft) =>
	!checks.pending && checks.failed.length > 0 && !handedOver(body);

// A draft the Conflict fix pass takes at its turn: the Code host says it conflicts with its base, and the pass has not handed it to a person; the Pull-check pass's mark does not keep it off. One it cannot say of, or one only behind its base, is left alone.
const isConflicting = (draft: NightjarDraft) =>
	draft.conflicts === 'yes' && !conflictsHandedOver(draft.body);

const byNumber = (a: { readonly pull: Pull }, b: { readonly pull: Pull }) => a.pull.id - b.pull.id;

// The standing of the Feature `pull` names when it is assigned to the person, else null; a fault in reading it is said, and is null too.
async function ownStanding(
	deps: Pick<QueueDeps, 'tracker' | 'person' | 'say'>,
	feature: ItemId,
	pull: Pull
): Promise<Standing | null> {
	try {
		const standing = await deps.tracker.standing(feature);
		return standing.assignees.some((a) => samePerson(a, deps.person)) ? standing : null;
	} catch (fault) {
		if (fault instanceof RateLimit) throw fault;
		deps.say(`could not read ${idMark(feature)} of ${pull.url}: ${why(fault)}`);
		return null;
	}
}

// Whether a Feature holds no Signal (a stray ready counts as none).
const isFree = ({ signals }: Standing) => featureSignals(signals).length === 0;

// The oldest draft a revisit pass may take: one `wanted` picks, no person engaged, its body naming a Feature assigned to the person that holds no Signal (a stray ready counts as none).
async function nextDraft(
	deps: Pick<QueueDeps, 'tracker' | 'person' | 'say'>,
	listed: readonly NightjarDraft[],
	wanted: (draft: NightjarDraft) => boolean,
	tried: ReadonlySet<string>,
	// the Features in a Slot, which no other Slot takes
	busy: ReadonlySet<ItemId>,
	// `nightjar <id>`: only this Feature's draft
	only?: ItemId
): Promise<RevisitedDraft | null> {
	const drafts = [...listed].sort(byNumber);
	for (const draft of drafts) {
		if (!wanted(draft) || draft.personEngaged) continue;
		if (tried.has(triedKey(draft))) continue;
		const feature = featureOfBody(draft.body);
		if (feature === undefined || (only !== undefined && feature !== only)) continue;
		if (busy.has(feature)) continue;
		const standing = await ownStanding(deps, feature, draft.pull);
		if (standing === null || !isFree(standing)) continue;
		return { draft, feature };
	}
	return null;
}

// What the looks for a Conflict fix keep between them: each repo's last test merges, which the next look takes back, and the lines said, so none is said twice.
interface ConflictMemory {
	readonly merges: Map<string, TestMergeAnswer>;
	readonly told: Set<string>;
}

const conflictMemory = (): ConflictMemory => ({ merges: new Map(), told: new Set() });

function sayOnce(deps: Pick<QueueDeps, 'say'>, told: Set<string>, key: string, line: string): void {
	if (told.has(key)) return;
	told.add(key);
	deps.say(line);
}

// What keeps a conflicting draft from the pass, whatever the Merge order says.
interface ConflictLimits {
	// the drafts taken this run, by `triedKey`
	readonly tried: ReadonlySet<string>;
	// the Features in a Slot
	readonly busy: ReadonlySet<ItemId>;
	// the repos a Conflict fix runs in, which get no other meanwhile
	readonly resolving: ReadonlySet<string>;
}

// A conflicting draft the pass would take, held back until `until` is merged, or, with `forFix`, until that handed-back draft has had its Conflict fix.
interface HeldDraft extends RevisitedDraft {
	readonly until: Pull;
	readonly forFix?: true;
}

// What a held draft waits for, as the run and doctor say it.
const untilWords = ({ until, forFix }: Pick<HeldDraft, 'until' | 'forFix'>) =>
	forFix === true ? `until ${until.url} has had its Conflict fix` : `until ${until.url} is merged`;

// Where a pull request's Feature stands for the Conflict fix pass: in line, as one that waits on nobody; handed back, on terms a Conflict fix may run beside or not (docs/adr/1601); or neither, as one closed, in a Slot, another person's, or with the Go or working.
type LinePlace =
	| { readonly kind: 'inLine'; readonly feature: ItemId }
	| { readonly kind: 'handedBack'; readonly feature: ItemId; readonly back: HandedBack }
	| { readonly kind: 'leftAlone'; readonly feature: ItemId; readonly why: string }
	| { readonly kind: 'out' };

type PlaceOf = (open: Pick<OpenPull, 'pull' | 'body'>) => Promise<LinePlace>;

// Whose turn it is in one repo: the draft to fix, null while a clean pull request is there to merge, and the drafts held back.
interface ConflictTurn {
	readonly repo: string;
	readonly fix: RevisitedDraft | null;
	readonly held: readonly HeldDraft[];
}

// Whether the Code host says an open pull request that is no draft conflicts; a fault in reading it is said, and counts as no word of a conflict.
async function saidConflicting(
	deps: Pick<QueueDeps, 'say'>,
	line: MergeLine,
	pull: Pull
): Promise<boolean> {
	try {
		return (await line.conflicts?.(pull)) === 'yes';
	} catch (fault) {
		if (fault instanceof RateLimit) throw fault;
		deps.say(`could not read whether ${pull.url} conflicts with its base: ${why(fault)}`);
		return false;
	}
}

// One of `line`'s pull requests in the order its test merges give.
interface Ordered {
	readonly pull: Pull;
	readonly branch: string;
	readonly conflicting: boolean;
}

// The Merge order among `pulls`, from their test merges; `key` names what the memory keeps the merges under. Without git's answer it goes by what the Code host says, said once.
async function orderOf(
	deps: Pick<QueueDeps, 'say'>,
	line: MergeLine,
	pulls: readonly Ordered[],
	memory: ConflictMemory,
	key: string
) {
	const answer = await line.testMerges(
		pulls.map(({ pull, branch }) => ({ number: pull.id, branch })),
		memory.merges.get(key)
	);
	memory.merges.set(key, answer);
	if (answer.kind === 'fault') {
		sayOnce(
			deps,
			memory.told,
			`${line.repo} ${answer.reason}`,
			`could not test-merge the open pull requests of ${line.repo}, so its Conflict fixes go by what the Code host says: ${answer.reason}`
		);
	}
	return mergeOrder(
		pulls.map(({ pull, conflicting }) => ({ number: pull.id, conflicting })),
		answer
	);
}

// The turn among the handed-back drafts that conflict, once no draft in line has one: the first of them by the Merge order's rules. The test merges run only where there is an order to find.
async function handedBackTurn(
	deps: Pick<QueueDeps, 'say'>,
	line: MergeLine,
	handed: readonly RevisitedDraft[],
	memory: ConflictMemory
): Promise<ConflictTurn> {
	const pulls = handed.map(({ draft: { pull, branch } }) => ({ pull, branch, conflicting: true }));
	const order =
		pulls.length < 2 ? [] : await orderOf(deps, line, pulls, memory, `${line.repo} handed back`);
	const first = order[0]?.number;
	const fix = handed.find((t) => t.draft.pull.id === first) ?? handed[0] ?? null;
	return {
		repo: line.repo,
		fix,
		held:
			fix === null
				? []
				: handed
						.filter((t) => t !== fix)
						.map((t) => ({ ...t, until: fix.draft.pull, forFix: true as const }))
	};
}

// Whose turn it is among the pull requests of `line`, whose drafts are `listed`: `placeOf` says where each one's Feature stands, and `mayTake` picks the drafts the pass may take. Those in line come first (docs/adr/0079): only when none of them is clean or can be fixed is it a handed-back one's turn.
async function turnOf(
	deps: Pick<QueueDeps, 'say'>,
	line: MergeLine,
	listed: readonly NightjarDraft[],
	placeOf: PlaceOf,
	mayTake: (draft: NightjarDraft) => boolean,
	memory: ConflictMemory
): Promise<ConflictTurn> {
	const drafts = new Map(listed.map((d) => [d.pull.id, d]));
	const published = ((await line.pulls?.()) ?? []).filter((p) => !drafts.has(p.pull.id));
	const inLine: Ordered[] = [];
	const takeable: RevisitedDraft[] = [];
	const handed: RevisitedDraft[] = [];
	for (const open of [...listed, ...published].sort(byNumber)) {
		const place = await placeOf(open);
		const { pull, branch } = open;
		const draft = drafts.get(pull.id);
		if (place.kind === 'handedBack' && draft !== undefined && mayTake(draft))
			handed.push({ draft, feature: place.feature, handedBack: place.back });
		if (place.kind !== 'inLine') continue;
		const { feature } = place;
		const conflicting =
			draft === undefined ? await saidConflicting(deps, line, pull) : draft.conflicts === 'yes';
		inLine.push({ pull, branch, conflicting });
		if (draft !== undefined && mayTake(draft)) takeable.push({ draft, feature });
	}
	if (inLine.length === 0) return handedBackTurn(deps, line, handed, memory);
	const order = await orderOf(deps, line, inLine, memory, line.repo);
	const turn = conflictFixTurn(order, new Set(takeable.map((t) => t.draft.pull.id)));
	if (turn.kind === 'none') return handedBackTurn(deps, line, handed, memory);
	const first = inLine.find((p) => p.pull.id === turn.number);
	const fix =
		turn.kind === 'fix' ? takeable.find((t) => t.draft.pull.id === turn.number) : undefined;
	return {
		repo: line.repo,
		fix: fix ?? null,
		held:
			first === undefined
				? []
				: [...takeable, ...handed]
						.filter((t) => t !== fix)
						.map((t) => ({ ...t, until: first.pull }))
	};
}

// Whose turn it is in each repo with a conflicting draft the pass may take, the repo of the lowest number first. A repo with none, or with a Conflict fix running, costs no read but the listing and the standings the drafts themselves need.
async function* conflictTurns(
	deps: Pick<QueueDeps, 'tracker' | 'person' | 'say' | 'logbook'>,
	pass: ConflictsPass,
	{ tried, busy, resolving }: ConflictLimits,
	memory: ConflictMemory,
	placeOf: PlaceOf = linePlaces(deps, busy)
): AsyncGenerator<ConflictTurn> {
	const listed = [...(await pass.drafts())].sort(byNumber);
	const mayTake = (d: NightjarDraft) =>
		isConflicting(d) && !d.personEngaged && !tried.has(triedKey(d));
	const looked = new Set(resolving);
	for (const draft of listed.filter(mayTake)) {
		const line = pass.line(draft);
		if (looked.has(line.repo)) continue;
		const { kind } = await placeOf(draft);
		if (kind !== 'inLine' && kind !== 'handedBack') continue;
		looked.add(line.repo);
		const own = listed.filter((d) => pass.line(d).repo === line.repo);
		yield await turnOf(deps, line, own, placeOf, mayTake, memory);
	}
}

// Where each pull request's Feature stands for one look, its standing read once; a handed-back one is judged by its Logbook on this machine, which costs the Tracker no read.
function linePlaces(
	deps: Pick<QueueDeps, 'tracker' | 'person' | 'say' | 'logbook'>,
	busy: ReadonlySet<ItemId>
): PlaceOf {
	const read = new Map<ItemId, LinePlace>();
	const placed = async (feature: ItemId, pull: Pull): Promise<LinePlace> => {
		const standing = await ownStanding(deps, feature, pull);
		if (standing === null || standing.closed === true) return { kind: 'out' };
		if (isFree(standing)) return { kind: 'inLine', feature };
		const signal = handedSignal(standing.signals);
		if (signal === null) return { kind: 'out' };
		const handed = handedDraftOf(deps.logbook?.read(feature) ?? []);
		return handed.kind === 'leftAlone'
			? { ...handed, feature }
			: { kind: 'handedBack', feature, back: { signal, ...handed.back } };
	};
	return async ({ pull, body }) => {
		const feature = featureOfBody(body);
		if (feature === undefined || busy.has(feature)) return { kind: 'out' };
		const place = read.get(feature) ?? (await placed(feature, pull));
		read.set(feature, place);
		return place;
	};
}

// The draft the Conflict fix pass takes next and the repo it is in, or null when it is no draft's turn; each draft held back is said once per head commit and pull request it waits for. A fault is said, and the Queue goes on. A Rate limit is thrown, for the run to pause on.
async function findConflicting(
	deps: QueueDeps,
	pass: ConflictsPass,
	limits: ConflictLimits,
	memory: ConflictMemory
): Promise<(RevisitedDraft & { readonly repo: string }) | null> {
	try {
		for await (const { repo, fix, held } of conflictTurns(deps, pass, limits, memory)) {
			for (const { draft, feature, ...wait } of held) {
				sayOnce(
					deps,
					memory.told,
					`${draft.pull.url} ${draft.headCommit} ${wait.until.url}`,
					`${idMark(feature)}: ${draft.pull.url} conflicts with its base, and its Conflict fix waits ${untilWords(wait)}`
				);
			}
			if (fix !== null) return { ...fix, repo };
		}
		return null;
	} catch (fault) {
		if (fault instanceof RateLimit) throw fault;
		deps.say(`could not read Nightjar's draft pull requests: ${why(fault)}`);
		return null;
	}
}

// The draft a revisit pass takes next, one `wanted` picks, or null when none waits; a fault is said, and the Queue goes on. A Rate limit is thrown, for the run to pause on.
async function findDraft(
	deps: QueueDeps,
	pass: DraftsPass<unknown>,
	wanted: (draft: NightjarDraft) => boolean,
	tried: ReadonlySet<string>,
	busy: ReadonlySet<ItemId>,
	only?: ItemId
): Promise<RevisitedDraft | null> {
	try {
		return await nextDraft(deps, await pass.drafts(), wanted, tried, busy, only);
	} catch (fault) {
		if (fault instanceof RateLimit) throw fault;
		deps.say(`could not read Nightjar's draft pull requests: ${why(fault)}`);
		return null;
	}
}

// A Conflict fix that faulted on a Feature that was handed back takes working off and no more: the Feature waits on that hand-back as it did (docs/adr/1601), and the fault is in its Logbook.
async function letGoAfterFault(deps: QueueDeps, id: ItemId): Promise<void> {
	await letGo(deps, { id }, { signal: null, note: null }, noteOf(deps, id), {
		owesRateLimit: true
	});
}

// One fix of a draft a revisit pass took, the fix `kind` names; a fault is said, the Feature is handed back naming the fix, unless it was handed back already, and the fix is skipped. A Rate limit is no fault: the fix pauses, the draft is not marked taken, and it is taken again after the pause.
async function fixDraft<O extends PullFixOutcome | ConflictFixOutcome>(
	deps: QueueDeps,
	pass: DraftsPass<O>,
	tried: Set<string>,
	taken: RevisitedDraft,
	kind: 'pullFix' | 'conflictFix',
	say: Say,
	portEnv?: PortEnv
): Promise<
	| O
	| { readonly kind: 'skipped'; readonly why: string }
	| Extract<PullFixOutcome, { readonly kind: 'paused' }>
> {
	try {
		const got = await pass.fix(taken, say, portEnv);
		const ended: PullFixOutcome | ConflictFixOutcome = got;
		// the day's limit holds it back, so it is taken once the day is over
		if (ended.kind !== 'paused') tried.add(triedKey(taken.draft));
		// a fix whose push failed on a fault is handed back as a build is, so the Feature carries a Signal and a comment
		if (ended.kind === 'faulted') {
			if (taken.handedBack !== undefined) {
				say(
					`the ${revisitFix(kind) ?? ''} of ${taken.draft.pull.url} stopped on a fault: ${why(ended.fault)}`
				);
				await letGoAfterFault(deps, taken.feature);
			} else await handBack(deps, { id: taken.feature, title: ended.title }, ended.fault);
		}
		return got;
	} catch (fault) {
		if (fault instanceof RateLimit) return { kind: 'paused', ...rateLimitPause(fault) };
		tried.add(triedKey(taken.draft));
		const reason = why(fault);
		say(`the ${revisitFix(kind) ?? ''} of ${taken.draft.pull.url} stopped on a fault: ${reason}`);
		if (taken.handedBack !== undefined) {
			await letGoAfterFault(deps, taken.feature);
			return { kind: 'skipped', why: reason };
		}
		// a fault from before the fix named itself is still the fix's
		const at =
			fault instanceof BuildFault
				? fault
				: new BuildFault(fault, {
						place: { kind, round: null },
						tickets: [],
						session: null,
						pull: taken.draft.pull.url
					});
		const title = await deps.tracker.feature(taken.feature).then(
			(f) => f.title,
			() => ''
		);
		await handBack(deps, { id: taken.feature, title }, at);
		return { kind: 'skipped', why: reason };
	}
}

// One red draft's Pull-check fix round, or null when none waits.
async function revisit(
	deps: QueueDeps,
	pass: PullChecksPass,
	tried: Set<string>,
	only?: ItemId,
	portEnv?: PortEnv
): Promise<PullFixOutcome | null> {
	let red: RevisitedDraft | null;
	try {
		red = await findDraft(deps, pass, isRed, tried, new Set(), only);
	} catch (fault) {
		// the read was refused: the command pauses as it does when the fix is
		if (fault instanceof RateLimit) return { kind: 'paused', ...rateLimitPause(fault) };
		throw fault;
	}
	return red === null ? null : fixDraft(deps, pass, tried, red, 'pullFix', deps.say, portEnv);
}

// Whether a round did a piece of work; a skipped one left the pull request alone, so the Queue's next work is still due.
const didWork = (got: PullFixOutcome | null): got is PullFixOutcome =>
	got !== null && got.kind !== 'skipped';

const REVISIT_GOOD_ENDS: readonly (PullFixOutcome | ConflictFixOutcome)['kind'][] = [
	'fixed',
	'gaveUp',
	'atLimit',
	'diverged'
];

// The exit code of a run that ended on a revisit pass's fix: a fix pushed, or the Feature handed to a person, is a good end.
export function revisitExit(got: PullFixOutcome | ConflictFixOutcome): number {
	return REVISIT_GOOD_ENDS.includes(got.kind) ? 0 : 1;
}

const FEATURE_GOOD_ENDS: readonly FeatureOutcome['kind'][] = ['pull', 'nothing', 'diverged'];

// The exit code of `nightjar <id>` after a build: a pull request opened, nothing to build, or the Feature handed to a person is a good end.
export function featureExit(got: FeatureOutcome | null): number {
	return got !== null && FEATURE_GOOD_ENDS.includes(got.kind) ? 0 : 1;
}

// `nightjar <id>`, the first thing it does: the machine's Stranded Features taken in, as every run that takes work takes them in first (a fault in that is said, and the command goes on), then the Feature's red draft fixed, or null when the pass is off or that Feature has none to fix, so the Feature is built as today. `portEnv` is the block of ports the caller claimed for it.
export async function fixNamed(
	deps: QueueDeps,
	id: ItemId,
	portEnv?: PortEnv
): Promise<PullFixOutcome | null> {
	try {
		await takeInStranded(deps);
	} catch (fault) {
		deps.say(`could not take in the Stranded Features: ${why(fault)}`);
	}
	const pass = deps.pullChecks;
	if (pass === undefined) return null;
	const got = await revisit(deps, pass, new Set(), id, portEnv);
	if (got?.kind === 'paused') {
		// a Rate limit ends within the hour: it is waited out, so the Feature is not left with working
		if (got.rateLimit === true) await waitOutRateLimit(deps, id, { pause: got, note: null });
		else deps.say(got.why);
	}
	return didWork(got) ? got : null;
}

// What starts a Feedback round with no Go: a trusted request for changes, or the picks of the Choices of the last Review.
interface RoundStart {
	// the id its commit's `Factory-Feedback-Asked` trailer names: the request's review, or the last pick
	readonly id: string;
	readonly author: string;
	// whether picks started it, rather than a request for changes
	readonly picks: boolean;
}

// A Feature with no Go whose open pull request a trusted reviewer asked changes of, or whose Review's person's issues with Choices all have a pick, since its last Feedback round.
interface AskedFeature {
	readonly feature: Named;
	readonly open: OpenPull;
	// the newest request, or the last pick
	readonly start: RoundStart;
	readonly signals: readonly Signal[];
	// the Feedback rounds a request or the picks started on the pull request, counted from its branch's trailers
	readonly rounds: number;
	// the most it may get, from its repo's factory.json
	readonly limit: number;
}

// What starts a round on `open`: a trusted request for changes since its last Feedback round, else the picks on every person's issue of its last Review when some is since then; null for neither. A fault in reading the Choices is said, and a request still starts one.
async function startOf(
	deps: Pick<QueueDeps, 'say'>,
	open: OpenPull,
	questions: QuestionsOf | undefined
): Promise<RoundStart | null> {
	const request = newRequest(open);
	if (request !== null) return { id: request.id, author: request.author, picks: false };
	if (questions === undefined) return null;
	try {
		const pick = newPicks(await questions(open), open.commits);
		return pick === null ? null : { id: pick.id, author: pick.author, picks: true };
	} catch (fault) {
		if (fault instanceof RateLimit) throw fault;
		deps.say(`could not read the Choices on ${open.pull.url}: ${why(fault)}`);
		return null;
	}
}

// The Features a trusted request for changes, or the picks of every Choice of the last Review, may start a Feedback round on, oldest pull request first: each assigned to the person, with no Go, not being worked on and not waiting on needs info, and on the branch its title names.
async function askedFeatures(
	deps: Pick<QueueDeps, 'tracker' | 'person' | 'say' | 'feedback' | 'branchPrefixes'>,
	pulls: readonly OpenPull[],
	questions: QuestionsOf | undefined = deps.feedback?.questions
): Promise<AskedFeature[]> {
	const limitOf = deps.feedback?.rounds ?? (() => AUTOMATIC_ROUNDS);
	const found: AskedFeature[] = [];
	for (const open of [...pulls].sort((a, b) => a.pull.id - b.pull.id)) {
		const id = featureOfBody(open.body);
		if (id === undefined) continue;
		const start = await startOf(deps, open, questions);
		if (start === null) continue;
		try {
			const { assignees, signals } = await deps.tracker.standing(id);
			if (!assignees.some((a) => samePerson(a, deps.person))) continue;
			// a Feature with the Go is built as one, and its build answers the feedback
			if (signals.some((s) => s === 'go' || s === 'working' || s === 'needsInfo')) continue;
			const { title } = await deps.tracker.feature(id);
			// the build works on the branch the title names, so a pull request on another is not the one it would answer
			if (!isFeatureBranch(open.branch, id, title, deps.branchPrefixes ?? [BRANCH_PREFIX]))
				continue;
			const rounds = feedbackHistory(open.commits).automatic;
			found.push({ feature: { id, title }, open, start, signals, rounds, limit: limitOf(open) });
		} catch (fault) {
			if (fault instanceof RateLimit) throw fault;
			deps.say(`could not read ${idMark(id)} of ${open.pull.url}: ${why(fault)}`);
		}
	}
	return found;
}

const atLimit = (a: AskedFeature) => a.rounds >= a.limit;

const askedKey = (a: AskedFeature) => `${String(a.open.pull.id)} ${a.start.id}`;

// what the run says as it starts the round, and what the Feature's comment says at the limit
const startedBy = (a: AskedFeature) =>
	a.start.picks
		? `${a.start.author} picked a Choice on every person's issue of the Review on ${a.open.pull.url}`
		: `${a.start.author} asked for changes on ${a.open.pull.url}`;

// the words that open the limit's sentence for picks, which `limitSaid` finds it by
const PICKS_LIMIT = 'Nightjar did not act on the Choices';

const limitWhy = (a: AskedFeature) =>
	`its pull request has had its ${String(a.limit)} automatic Feedback rounds`;

// Whether the Feature was told already that its pull request is at the limit. Needs a person says so for a request for changes. Picks wait on a Review that left a person's issue, which gives the Feature needs a person before any limit, so for them only the limit's words say so: in its Status note, which the next build rewrites, or in any comment on a Tracker that keeps no note.
async function limitSaid(deps: QueueDeps, a: AskedFeature): Promise<boolean> {
	if (!a.signals.includes('human')) return false;
	if (!a.start.picks) return true;
	const comments = await deps.tracker.comments(a.feature.id);
	const read =
		deps.tracker.statusNote === undefined
			? comments
			: [statusNoteOf(comments, await deps.tracker.me(), deps.tracker.owner)].filter(
					(c) => c !== undefined
				);
	// read without the links to the Words page the words carry, such as on "Choices"
	return read.some((c) => {
		const words = withoutTermLinks(c.body);
		return words.includes(PICKS_LIMIT) && words.includes(a.open.pull.url);
	});
}

// A request for changes, or a set of picks on every person's issue, past the limit starts no round: the Feature gets needs a person and a comment saying why, once (`limitSaid`).
async function feedbackLimit(deps: QueueDeps, a: AskedFeature): Promise<void> {
	const { id } = a.feature;
	const { author } = a.start;
	const { url } = a.open.pull;
	try {
		if (await limitSaid(deps, a)) return;
	} catch (fault) {
		if (fault instanceof RateLimit) throw fault;
		deps.say(`could not read #${id}'s comments: ${why(fault)}`);
		return;
	}
	const because = limitWhy(a);
	deps.say(`${idMark(id)}: ${startedBy(a)}, and ${because}; handed to a person`);
	const next = deps.signals === undefined ? [] : feedbackLimitStep(deps.signals);
	try {
		await deps.tracker.addSignal(id, 'human');
		const feature = await deps.tracker.feature(id);
		const tickets = await deps.tracker.tickets(id);
		// as the Code host lists it: this machine's branch may lack what a person pushed since
		const { headCommit } = a.open;
		await askAPerson(
			deps,
			feature,
			{
				ask: {
					sentence: a.start.picks
						? `${PICKS_LIMIT} ${author} picked on its pull request.`
						: `Nightjar did not answer the changes ${author} asked for on its pull request.`,
					cause: `${because.charAt(0).toUpperCase()}${because.slice(1)}, and only a Go starts another.`,
					pull: { url },
					next
				},
				cause: 'changes',
				tickets: noteTickets(feature, tickets, builtOn(a.open.commits)),
				session: null,
				...(headCommit === undefined ? {} : { commit: headCommit })
			},
			noteOf(deps, id)
		);
	} catch (fault) {
		if (fault instanceof RateLimit) throw fault;
		deps.say(`could not hand ${idMark(id)} to a person: ${why(fault)}`);
	}
}

// The same read, asked of the Code host once for each pull request.
function readOnce(questions: QuestionsOf | undefined): QuestionsOf | undefined {
	if (questions === undefined) return undefined;
	const reads = new Map<OpenPull, Promise<ChoiceQuestion[]>>();
	return (open) => {
		const read = reads.get(open) ?? questions(open);
		reads.set(open, read);
		return read;
	};
}

// Ticks in each Feature's Status note the Hand-back steps done since the build wrote it (src/step-ticks.ts): a pick a person made on the Code host, and a Keep or Undo the Logbook holds. A Feature a Slot is building is left alone, as its build writes the note afresh. A fault is said, and the Queue goes on.
async function tickPicked(
	deps: Pick<QueueDeps, 'tracker' | 'logbook' | 'say'>,
	pulls: readonly OpenPull[],
	questions: QuestionsOf | undefined,
	busy: ReadonlySet<ItemId>
): Promise<void> {
	const { logbook, tracker } = deps;
	if (logbook === undefined) return;
	for (const open of pulls) {
		const id = featureOfBody(open.body);
		if (id === undefined || busy.has(id)) continue;
		try {
			await tickSteps({
				tracker,
				feature: id,
				entries: logbook.read(id) ?? [],
				picked: async () =>
					new Set(
						((await questions?.(open)) ?? []).flatMap((q) => (q.pick === undefined ? [] : [q.id]))
					)
			});
		} catch (fault) {
			if (fault instanceof RateLimit) throw fault;
			deps.say(`could not tick the Status note of ${idMark(id)}: ${why(fault)}`);
		}
	}
}

// The Feature whose Feedback round a trusted request for changes starts next, or null when none waits. A pull request is taken once per request in a run, so a round that lands no commit is not started again and again.
async function findAsked(
	deps: QueueDeps,
	pass: FeedbackPass,
	tried: Set<string>,
	busy: ReadonlySet<ItemId>
): Promise<AskedFeature | null> {
	let found: AskedFeature[];
	try {
		const pulls = await pass.pulls();
		// the ticks and the look for a round read each pull request's Choices once between them
		const questions = readOnce(pass.questions);
		await tickPicked(deps, pulls, questions, busy);
		found = await askedFeatures(deps, pulls, questions);
	} catch (fault) {
		if (fault instanceof RateLimit) throw fault;
		deps.say(`could not read Nightjar's open pull requests: ${why(fault)}`);
		return null;
	}
	for (const a of found) {
		if (busy.has(a.feature.id)) continue;
		const key = askedKey(a);
		if (tried.has(key)) continue;
		if (atLimit(a)) {
			await feedbackLimit(deps, a);
			continue;
		}
		tried.add(key);
		return a;
	}
	return null;
}

// The oldest issue waiting to be explored that no Slot holds and no earlier Exploration of this run ended without a write-up on, or null when none waits. An issue that left the list is explored afresh when it comes back, as when a person adds the explore Signal again. A fault is said, and the Queue goes on.
async function findExploration(
	deps: Pick<QueueDeps, 'tracker' | 'person' | 'say'>,
	failed: Set<ItemId>,
	busy: ReadonlySet<ItemId>
): Promise<WaitingExploration | null> {
	const list = deps.tracker.explorations?.bind(deps.tracker);
	if (list === undefined) return null;
	let found: WaitingExploration[];
	try {
		found = await list(deps.person);
	} catch (fault) {
		deps.say(`could not read what waits to be explored: ${why(fault)}`);
		return null;
	}
	for (const id of [...failed]) {
		if (!found.some((f) => f.id === id)) failed.delete(id);
	}
	return found.find((f) => !busy.has(f.id) && !failed.has(f.id)) ?? null;
}

const none = (deps: Pick<QueueDeps, 'person'>) =>
	`no Feature with the Go is assigned to ${deps.person}`;

// With several Slots, each line a Slot's work says starts with its Feature's id, so the lines of work running at once can be told apart.
export function slotSay(id: ItemId, say: Say): Say {
	const mark = idMark(id);
	const marked = (line: string) => line.startsWith(mark) && !/^\w/.test(line.slice(mark.length));
	return (line) => say(marked(line) ? line : `${mark}: ${line}`);
}

// How a Slot's work ended: the exit code it gives --once, or null when it did no work, so the Slot takes the next; the pause it asks of the run; and the Feature it built, for Waiting on you.
interface Ended {
	readonly code: number | null;
	readonly paused?: Pause;
	// a Rate limit's pause: what the Feature's Status note lists once the run writes it
	readonly owed?: PausedNote;
	// the pause is a revisit fix's: the Feature was given no Go, so the run owes it only the working Signal off
	readonly revisit?: true;
	readonly built?: { readonly feature: Named; readonly outcome: FeatureOutcome | null };
	// an Exploration ended it: a pause is no comment on a Feature that holds the Go
	readonly explored?: true;
}

// A piece of work a free Slot takes: the Feature (or, for an Exploration, the issue) it holds the Slot for, where it runs, and the work, which runs on the block of ports its Slot claimed there. `untake` puts the work back, for a Slot that could not claim a block.
interface Work {
	readonly feature: ItemId;
	readonly place: WorkPlace;
	readonly run: (say: Say, portEnv?: PortEnv) => Promise<Ended>;
	readonly untake?: () => void;
	// a Feature of the Queue: its body, which counts as held while the work runs (it carries the working Signal, so the Queue no longer lists it)
	readonly body?: string;
	// a Conflict fix: the repo it runs in, which gets no other while it does
	readonly resolves?: string;
}

const pauseOf = ({ why, resetsAt, limit, work, rateLimit, signedOut }: Pause): Pause => ({
	why,
	...(resetsAt === undefined ? {} : { resetsAt }),
	...(limit === undefined ? {} : { limit }),
	...(work === undefined ? {} : { work }),
	...(rateLimit === true ? { rateLimit } : {}),
	...(signedOut === true ? { signedOut } : {})
});

// A Feature that ended on a pause asks it of the run, even when its pull request was opened first.
const builtPause = (
	outcome: FeatureOutcome | null
): { readonly paused?: Pause; readonly owed?: PausedNote } => {
	if (outcome?.kind === 'paused') {
		return {
			paused: pauseOf(outcome),
			...(outcome.rateLimit === true ? { owed: outcome.owed ?? NOTHING_LISTED } : {})
		};
	}
	if (outcome?.kind === 'pull' && outcome.pause !== undefined) {
		return { paused: pauseOf(outcome.pause) };
	}
	return {};
};

// A Build a person stopped from the Fleet gives --once no exit code, so its Slot takes the next Feature, as it does under --watch.
const builtEnd = (feature: Named, outcome: FeatureOutcome | null): Ended => ({
	code:
		outcome?.kind === 'stopped' && outcome.freed === true
			? null
			: outcome === null || outcome.kind === 'paused'
				? 1
				: 0,
	...builtPause(outcome),
	built: { feature, outcome }
});

// How a Slot's revisit fix ended: one that left the draft alone did no work, so the Slot takes the next.
const revisitEnd = (got: PullFixOutcome | ConflictFixOutcome): Ended =>
	got.kind === 'skipped'
		? { code: null }
		: {
				code: revisitExit(got),
				...(got.kind === 'paused'
					? { paused: pauseOf(got), ...(got.rateLimit === true ? { revisit: true as const } : {}) }
					: {})
			};

// Up to `slots` pieces of work at once, one per Slot and a Feature in one Slot at most. A free Slot takes, in order, the conflicting draft whose turn it is by the Merge order (--watch only), the oldest red draft, the oldest Exploration (--watch only), the oldest Feature assigned to the person with the Go, then a Feedback round; it looks on each tick and whenever another Slot frees up. --once takes up to `slots` and returns when they end; 130 once stopped.
export async function queue(deps: QueueDeps, once: boolean): Promise<number> {
	const stop = deps.signal;
	const { settings } = deps;
	// read each time they are used, as --watch picks up a change of the person's settings
	const slots = () => Math.max(1, deps.slots ?? 1);
	const pollMs = () => deps.pollMs ?? POLL_MS;
	const waiting = waitingOnYou(deps);
	let told: string | null = null;
	// once per version; Nightjar never restarts itself
	const warnIfStale = async () => {
		const newer = await deps.newer?.();
		if (newer === undefined || newer === null || newer === told) return;
		told = newer;
		deps.say(
			`a newer Nightjar is available (${newer}); this run keeps the code it started with, restart it to use it`
		);
		deps.status.happened({ kind: 'stale', commit: newer });
		deps.status.codeMoved(newer);
	};
	// a signal that ends with `signal`, `also`, a wake or a change of the settings, and the call that stops listening; any number of wakes end one sleep, and so cause one poll. Only a sleep for the next poll holds one: a pause does not, so a wake never shortens it. A wake taken between polls ends the next sleep at once, as the poll before may have read the Tracker before the Go: the signal is then already aborted, and the caller skips the sleep.
	const wakeable = (signal: AbortSignal | undefined, also?: AbortSignal) => {
		const woken = new AbortController();
		const offWake = deps.wake?.on(() => woken.abort());
		const offSettings = settings?.onChange(() => woken.abort());
		const all = [signal, also, woken.signal].filter((s) => s !== undefined);
		return {
			signal: AbortSignal.any(all),
			off: () => {
				offWake?.();
				offSettings?.();
			}
		};
	};
	// only with every Slot empty, so the newer-code check never runs beside a build
	const idle = async () => {
		await warnIfStale();
		const ms = pollMs();
		const nextPollAt = new Date(deps.now().getTime() + ms).toISOString();
		deps.status.doing({ kind: 'idle', nextPollAt });
		const woken = wakeable(stop);
		try {
			if (!woken.signal.aborted) await deps.sleep(ms, woken.signal);
		} finally {
			woken.off();
		}
	};
	// how long the next Rate limit with no reset time pauses for, doubling on each such pause this run
	let firstBackoff = deps.backoffMs ?? BACKOFF_MS;
	const backoff = { ms: firstBackoff };
	// Every Slot waits out one pause together, as `waitOutPause` has it: until the limit's reset time when it gave one still ahead (the daily limit's is the next local midnight), else PAUSE_MS. A Pause the login's store gave waits until the store forgets it (`waitMs`), which is the reset or a look later. One on a limit of the person's own ends before that, once their settings leave room past it.
	const pause = async (paused: Pause, waitMs?: number): Promise<string> => {
		// a changed backoffSeconds starts the doubling anew
		const first = deps.backoffMs ?? BACKOFF_MS;
		if (first !== firstBackoff) {
			firstBackoff = first;
			backoff.ms = first;
		}
		const { limit } = paused;
		if (settings === undefined || limit === undefined)
			return waitOutPause(deps, paused, backoff, waitMs);
		const early = new AbortController();
		const look = () => {
			if (settings.leavesRoom(limit)) early.abort();
		};
		const off = settings.onChange(look);
		try {
			// the settings may have changed since the work that paused read them
			look();
			return await waitOutPause(deps, paused, backoff, waitMs, early.signal);
		} finally {
			off();
		}
	};
	// the drafts the revisit passes took this run, at their head commit then; a draft a Conflict fix took is not fixed for its Pull checks at that same commit
	const tried = new Set<string>();
	// the pull requests a request for changes started a round on this run, by that request
	const asked = new Set<string>();
	// the pull requests Publish failed on this run
	const unpublished = new Set<number>();
	// the issues an Exploration of this run ended on without a write-up, so they are not explored again and again while they carry the explore Signal
	const unexplored = new Set<ItemId>();
	// the Features of other repos this run said it skips, with why, so a tick does not say it again
	const skipped = new Set<string>();
	// the Features in a Slot, each with a promise that settles once its work ended and was told
	const running = new Map<ItemId, Promise<void>>();
	// the bodies of the Queue's Features in a Slot, by id: they carry working, so the Queue no longer lists them, but they are held until their work ends (docs/adr/0022)
	const building = new Map<ItemId, string>();
	// the repo of each Conflict fix in a Slot, by its Feature: that draft carries working and so is out of line, which must not let another Slot start the next one there
	const resolving = new Map<ItemId, string>();
	const conflictLooks = conflictMemory();
	// the Features this run said wait for their next try, with its time, so a tick does not say it again
	const waitingTry = new Set<string>();
	// Whether the Feature waits for its next try after a passing fault (docs/adr/0038), as its local Logbook says, so a restarted run holds it too; said once per try.
	const waitsForTry = (f: Named): boolean => {
		const until = nextTryOf(deps.logbook?.read(f.id) ?? [], deps.now());
		if (until === null) return false;
		if (!waitingTry.has(`${f.id} ${until}`)) {
			waitingTry.add(`${f.id} ${until}`);
			deps.say(
				`${idMark(f.id)} ${f.title} waits for its next try at ${clock(new Date(until))}, after a passing fault`
			);
		}
		return true;
	};
	// Whether the run still owes the Feature the Signal that hands it to a person, the Go off with it, as after a Stop whose Go the Tracker would not take off: the Go it still carries starts no build (docs/adr/0024).
	const owesHandOver = (f: Named): boolean => {
		const signal = owedOf(deps.logbook?.read(f.id) ?? [])?.signal;
		return signal !== undefined && signal !== 'go';
	};
	// the Features that wait for a Go on a Ticket of theirs to finish its move (`moveGos`), as the last tick that read the Gos left them
	const goHeld = new Set<ItemId>();
	// the Features whose Standing this run wrote as Queue, when `issueStatus` is on, so a poll does not write it again
	const queuedMirrored = new Set<ItemId>();
	// the Queue last read, less the Features in a Slot
	let queued: Named[] = [];

	// The next piece of work in today's order, skipping the Features in a Slot, or null when none waits. A Tracker fault is thrown.
	const pick = async (): Promise<Work | null> => {
		const busy = new Set(running.keys());
		// --watch only: a conflicting draft is resolved before any red one, as its Pull checks may not run at all until it is
		const conflicts = deps.conflicts;
		if (!once && conflicts !== undefined) {
			// the repos are read with `busy`, so a fix that ends during the look leaves both or neither
			const limits = { tried, busy, resolving: new Set(resolving.values()) };
			const found = await findConflicting(deps, conflicts, limits, conflictLooks);
			if (found !== null) {
				return {
					feature: found.feature,
					place: { kind: 'draft', draft: found.draft },
					resolves: found.repo,
					run: async (say, portEnv) =>
						revisitEnd(await fixDraft(deps, conflicts, tried, found, 'conflictFix', say, portEnv))
				};
			}
		}
		const pass = deps.pullChecks;
		if (pass !== undefined) {
			const red = await findDraft(deps, pass, isRed, tried, busy);
			if (red !== null) {
				return {
					feature: red.feature,
					place: { kind: 'draft', draft: red.draft },
					run: async (say, portEnv) => {
						const got = await fixDraft(deps, pass, tried, red, 'pullFix', say, portEnv);
						// a Rate limit's pause says itself, with its end time, as the run waits it out
						if (once && got.kind === 'paused' && got.rateLimit !== true) say(got.why);
						return revisitEnd(got);
					}
				};
			}
		}
		// --watch only: a draft that is ready is published before the next Feature is taken, and on each idle tick
		if (!once && deps.publish !== undefined) {
			while ((await publishNext(deps, deps.publish, unpublished)) !== null) {
				// each ready draft, oldest first
			}
		}
		// --watch only: an Exploration comes before any Feature, the oldest first
		const explore = deps.explore;
		const exploring =
			once || explore === undefined ? null : await findExploration(deps, unexplored, busy);
		const features = inRepo(deps, await deps.tracker.assignedFeatures(deps.person), skipped, [
			...building.values()
		]).filter((f) => !busy.has(f.id));
		// each Feature listed in the Queue gets its Standing written once for the run, before any build claims it (docs/adr/0043); a Rate limit is thrown, so it is written after the pause
		for (const f of features) {
			if (queuedMirrored.has(f.id)) continue;
			await mirrorQueued(deps, f.id, noteOf(deps, f.id));
			queuedMirrored.add(f.id);
		}
		// a Feature waiting for its next try after a passing fault, for a Ticket's Go to finish its move, or for the Signal that hands it to a person, keeps its place in the Queue, and is not taken before then
		const next =
			exploring === null
				? features.find((f) => !goHeld.has(f.id) && !owesHandOver(f) && !waitsForTry(f))
				: undefined;
		// the Feature about to build is current, so it is not in the Queue; nothing refreshes it mid-build
		queued = (exploring === null ? features.filter((f) => f !== next) : features).map(named);
		await waiting.read(queued);
		waiting.tell(queued);
		if (exploring !== null && explore !== undefined) {
			const { id } = exploring;
			return {
				feature: id,
				place: { kind: 'home' },
				run: async (say, portEnv) => {
					let end: ExploreEnd;
					try {
						end = await explore(id, say, portEnv);
					} catch (fault) {
						// the issue keeps whatever Signals it holds, as the command leaves them; this run does not take it again, and goes on
						say(`${idMark(id)}: the Exploration stopped on a fault: ${why(fault)}`);
						unexplored.add(id);
						return { code: 1, explored: true };
					}
					// only a day's pause is tried again: the other ends took the issue off the list or refused it
					if (end.paused === undefined && end.code !== 0) unexplored.add(id);
					return {
						code: end.code,
						explored: true,
						...(end.paused === undefined
							? {}
							: {
									paused: {
										why: end.paused,
										...(end.resetsAt === undefined ? {} : { resetsAt: end.resetsAt }),
										...(end.limit === undefined ? {} : { limit: end.limit }),
										...(end.signedOut === true ? { signedOut: end.signedOut } : {})
									}
								})
					};
				}
			};
		}
		if (next !== undefined) {
			const feature = named(next);
			return {
				feature: feature.id,
				place: { kind: 'feature', feature: feature.id },
				body: next.body,
				run: async (say, portEnv) =>
					builtEnd(
						feature,
						await buildOne({ ...deps, say }, feature, (f) => deps.build(f, say, portEnv))
					)
			};
		}
		// with no Feature with the Go, a trusted request for changes on one of Nightjar's pull requests is next
		const feedback = deps.feedback;
		const a = feedback === undefined ? null : await findAsked(deps, feedback, asked, busy);
		if (feedback === undefined || a === null) return null;
		return {
			feature: a.feature.id,
			place: { kind: 'feature', feature: a.feature.id },
			// the request is taken once per run, so a Slot that finds no ports puts it back
			untake: () => asked.delete(askedKey(a)),
			run: async (say, portEnv) => {
				say(`${idMark(a.feature.id)}: ${startedBy(a)}`);
				const answer = (f: Named) => feedback.answer(f, a.start.id, say, portEnv);
				return builtEnd(a.feature, await buildOne({ ...deps, say }, a.feature, answer));
			}
		};
	};

	// what the Slots' work changes as it ends: the pause under way, in which no Slot takes work, a fault the run ends on once its Slots are empty, and why --watch ends once they are, on a pause no wait mends
	const run: {
		pausing: Promise<void> | null;
		fault: { readonly error: unknown } | null;
		ends: string | null;
	} = {
		pausing: null,
		fault: null,
		ends: null
	};
	// --once: the pieces of work taken, the exit code of those that ended, and whether it takes more
	let taken = 0;
	let code = 0;
	let takesMore = true;
	// --once: whether a read of the Queue's own was refused on a Rate limit, which ends the run on the pause
	const limited = { read: false };

	// the Features told why they paused on this run, so a retry after each pause does not comment each time
	const toldPaused = new Set<string>();
	const tellPaused = async (feature: ItemId, { why: reason }: Pause) => {
		const key = `${feature} ${reason}`;
		// a Tracker with a Status note says the pause there, as the build's note does
		if (deps.tracker.statusNote !== undefined || toldPaused.has(key)) return;
		toldPaused.add(key);
		try {
			await deps.tracker.comment(
				feature,
				`Nightjar paused: ${reason.replace(/\.$/, '')}.\n\nNothing to do. Nightjar tries this Feature again by itself when the pause ends, and the Go stays on it.${footer('limits')}`
			);
		} catch {
			// the pause goes on without the comment
		}
	};

	// the Features a Rate limit stopped, whose pause's writes the run owes them once the limit lifts; in memory only
	const owed = new Map<ItemId, Owing>();
	// Each owed Feature's writes, before any Slot takes work again: a Rate limit on the way is the pause the run waits out next, and the Features not yet written stay owed. Another fault is said, and the Feature is no longer owed.
	const payOwed = async (until: string): Promise<Pause | null> => {
		// a Feature a Slot owes meanwhile is paid in this same pass
		for (;;) {
			const [first] = owed;
			if (first === undefined) return null;
			const [feature, owing] = first;
			try {
				await payOwing(deps, feature, owing, until);
			} catch (fault) {
				if (fault instanceof RateLimit) return rateLimitPause(fault);
				deps.say(`${idMark(feature)}: could not put the Go back after the pause: ${why(fault)}`);
			}
			owed.delete(feature);
		}
	};

	const forgetLogin = () => {
		try {
			deps.login?.forget(deps.now());
		} catch {
			// a file that stays is read as passed anyway
		}
	};

	// what the person is told of the Pause under way beside its own words, once per Pause: another Slot's that joins it adds nothing
	const account: { telling: Promise<void> | null } = { telling: null };
	// Not awaited while the run waits a Pause out, as asking the profiles takes a moment; by then the Pause may be over, and nothing is said.
	const tellAccount = (held: LoginPause | null) => {
		if (deps.pausedOn === undefined || account.telling !== null) return;
		account.telling = deps
			.pausedOn(held)
			.then((lines) => {
				if (stop?.aborted === true || (!once && run.pausing === null)) return;
				for (const line of lines) deps.say(line);
			})
			.catch((error: unknown) =>
				deps.say(`could not say whose limit the pause is on: ${why(error)}`)
			);
	};

	// A further pause while one is under way joins it. Once it ends, the run first pays what it owes, unless a person stopped it.
	const pauseAll = (why: Pause, waitMs?: number) => {
		if (run.pausing !== null) return;
		run.pausing = pause(why, waitMs).then(async (until) => {
			const again = stop?.aborted === true ? null : await payOwed(until);
			run.pausing = null;
			account.telling = null;
			// the Pause the login held has passed: its file goes
			if (waitMs !== undefined) forgetLogin();
			if (again !== null) pauseAll(again);
		});
	};

	// While the login holds a Pause still ahead, no Slot takes work: --watch waits it out and says so, --once says so and ends with 1. True while the run is held.
	const heldByLogin = (): boolean => {
		const held = loginHold(deps.login, deps.now());
		if (held === null) return false;
		deps.say(`paused: ${held.pause.why}`);
		if (once) {
			takesMore = false;
			blocked.login = true;
		} else pauseAll(held.pause, held.waitMs);
		// after the status says paused, which it is written beside
		tellAccount(held.stored);
		return true;
	};

	// the Features whose Slot found no block of ports, so the line saying why comes once, not on every tick
	const portless = new Set<ItemId>();
	// --once: whether a Slot found no block of ports, which ends a run that took nothing, and whether the login's Pause held the run
	const blocked = { ports: false, login: false };

	// the Features whose Logbook may say the run owes them a write: those with a Logbook when the run starts, which an earlier run may have left owing, and each whose work ended since
	const suspects = new Set<ItemId>(deps.logbook?.features?.() ?? []);
	// Makes the writes owed, before any Slot takes work. A Rate limit pauses --watch as any other does; --once says it and leaves the writes owed. Any other fault ends --once, and --watch says it and tries again on the next tick.
	const payTick = async () => {
		if (run.pausing !== null || run.fault !== null || stop?.aborted === true) return;
		try {
			await payLogged(deps, suspects, new Set(running.keys()));
		} catch (error) {
			if (error instanceof RateLimit && !once) pauseAll(rateLimitPause(error));
			else if (once && !(error instanceof RateLimit)) run.fault = { error };
			else deps.say(`could not make the writes owed: ${why(error)}`);
		}
	};

	// what this run remembers of its looks for merges
	const merged = mergesMemory();
	// Ends the wait of each Feature whose pull request merged since the last look, before any Slot takes work, so a Feature merged with the Go still on is not built. A Rate limit pauses --watch, which looks again once the pause ends; --once says it and goes on.
	const mergesTick = async () => {
		const pass = deps.merges;
		if (pass === undefined || run.pausing !== null || run.fault !== null) return;
		if (stop?.aborted === true) return;
		try {
			await lookForMerges(deps, pass, merged, new Set(running.keys()));
		} catch (error) {
			if (error instanceof RateLimit && !once) pauseAll(rateLimitPause(error));
			else deps.say(`could not look for merged pull requests: ${why(error)}`);
		}
	};

	// the Gos on Tickets this run said it leaves, so a tick does not say them again
	const goLeftTold = new Set<string>();
	// Moves each Go a trusted person gave a Ticket to its Feature, before any Slot takes work, so the Feature is built on this same tick (a Tracker without `carryingGo` has none to find). A Rate limit pauses --watch, which looks again once the pause ends; --once says it and goes on, as does any other fault.
	const goTick = async () => {
		const carryingGo = deps.tracker.carryingGo?.bind(deps.tracker);
		if (carryingGo === undefined) return;
		try {
			const gos = await ticketGosOf(deps.tracker, await carryingGo());
			await moveGos(deps, gos, new Set(running.keys()), goLeftTold, goHeld);
		} catch (error) {
			if (error instanceof RateLimit && !once) pauseAll(rateLimitPause(error));
			else deps.say(`could not move a Go from a Ticket to its Feature: ${why(error)}`);
		}
	};

	// whether the Stranded Features are still to be taken in: once, before any Slot takes work
	let strandedLeft = true;
	// Takes in the Stranded Features. A Rate limit pauses --watch, which takes them in once the pause ends; --once says it and goes on, as does a fault of any other kind.
	const strandedTick = async () => {
		if (!strandedLeft || run.pausing !== null || stop?.aborted === true) return;
		try {
			await takeInStranded(deps);
		} catch (error) {
			if (error instanceof RateLimit && !once) {
				pauseAll(rateLimitPause(error));
				return;
			}
			deps.say(`could not take in the Stranded Features: ${why(error)}`);
		}
		strandedLeft = false;
	};

	const start = (work: Work, lease: PortLease | null) => {
		taken += 1;
		const say = slots() > 1 ? slotSay(work.feature, deps.say) : deps.say;
		if (lease !== null) say(`ports ${lease.ports}`);
		if (work.body !== undefined) building.set(work.feature, work.body);
		if (work.resolves !== undefined) resolving.set(work.feature, work.resolves);
		// the block goes back once the work has ended, so the next work can claim it
		const ended = work
			.run(say, lease?.env)
			.then(async (end) => {
				running.delete(work.feature);
				building.delete(work.feature);
				resolving.delete(work.feature);
				suspects.add(work.feature);
				deps.status.finished(work.feature);
				if (end.code === null) taken -= 1;
				else code = Math.max(code, end.code);
				if (end.paused !== undefined) {
					// --once ends on a pause; --watch pauses every Slot, the running ones finishing
					const held = rememberPause(deps.login, end.paused, deps.now(), deps.say, deps.pauseMs);
					const onLogin = isLoginLimit(end.paused.limit?.limit);
					// on a Login pool, as its logins stand now: one of them may have freed while the work ended
					const pool =
						onLogin && deps.login?.pooled === true
							? { hold: loginHold(deps.login, deps.now()) }
							: null;
					if (end.paused.rateLimit === true) {
						// nothing is written while the limit holds; --once waits it out too, so the Feature is not left with working
						owed.set(work.feature, {
							pause: end.paused,
							note: end.revisit === true ? null : (end.owed ?? NOTHING_LISTED)
						});
						if (once) takesMore = false;
						pauseAll(end.paused);
					} else if (once) takesMore = false;
					else if (end.paused.signedOut === true) {
						// the Sessions' login failed, or on a Login pool every login of it: every Session would fail the same way, so --watch ends, the Go back on the Feature
						run.ends ??= end.paused.why;
					} else if (pool?.hold === null) {
						// a login is free: the work keeps its Go, and the next tick takes it again
						if (run.pausing === null) deps.status.unpaused?.();
					} else {
						if (end.explored !== true) await tellPaused(work.feature, end.paused);
						const { work: kept } = end.paused;
						if (pool === null) pauseAll(end.paused);
						else
							pauseAll(
								{ ...pool.hold.pause, ...(kept === undefined ? {} : { work: kept }) },
								pool.hold.waitMs
							);
					}
					if (onLogin && pool?.hold !== null) tellAccount(held);
				}
				if (end.built !== undefined) {
					const rest = queued.filter((f) => !running.has(f.id));
					waiting.tell(rest, end.built.outcome, end.built.feature);
				}
			})
			.catch((error: unknown) => {
				running.delete(work.feature);
				building.delete(work.feature);
				resolving.delete(work.feature);
				suspects.add(work.feature);
				deps.status.finished(work.feature);
				run.fault ??= { error };
			})
			.finally(() => lease?.release());
		running.set(work.feature, ended);
	};

	// The block of ports for the work a Slot is about to take, in the repo it runs in: null with no claim when that repo reserves none, and `false` with the work put back and a line saying why when no block is free.
	const claim = async (work: Work): Promise<PortLease | null | false> => {
		if (deps.claimPorts === undefined) return null;
		let lease: PortLease | 'none' | null;
		try {
			lease = await deps.claimPorts(work.place);
		} catch (error) {
			work.untake?.();
			throw error;
		}
		if (lease !== null) {
			portless.delete(work.feature);
			return lease === 'none' ? null : lease;
		}
		work.untake?.();
		blocked.ports = true;
		if (!portless.has(work.feature)) {
			portless.add(work.feature);
			deps.say(
				`${idMark(work.feature)} waits: no block of reserved ports is free; it starts once another Slot or run gives its block back (a lower ports.count in factory.json fits more blocks)`
			);
		}
		return false;
	};

	const mayTake = () =>
		running.size < slots() &&
		stop?.aborted !== true &&
		run.fault === null &&
		run.ends === null &&
		run.pausing === null &&
		(!once || (takesMore && taken < slots()));

	// Free Slots take work until none waits. A Tracker fault ends --once, and --watch says it and looks again on the next tick.
	const fill = async () => {
		// the login's Pause comes before any pick: a Tracker read or a build would only find the limit again
		if (mayTake() && heldByLogin()) return;
		while (mayTake()) {
			let work: Work | null;
			try {
				work = await pick();
			} catch (error) {
				if (error instanceof RateLimit) {
					// a read of the Queue's own, with no Feature in hand: the run pauses, and no Feature is owed a write. --once waits it out and ends on the pause.
					pauseAll(rateLimitPause(error));
					if (once) {
						takesMore = false;
						code = Math.max(code, 1);
						limited.read = true;
					}
					return;
				}
				if (once) run.fault = { error };
				else deps.say(why(error));
				return;
			}
			if (work === null) {
				if (once) takesMore = false;
				return;
			}
			let lease: PortLease | null | false;
			try {
				lease = await claim(work);
			} catch (error) {
				if (once) run.fault = { error };
				else deps.say(why(error));
				return;
			}
			// the Slot stays empty until the next tick, or until another Slot lets its block go
			if (lease === false) return;
			start(work, lease);
		}
	};

	for (;;) {
		// the person's settings come before any work is taken under them
		settings?.reread();
		await strandedTick();
		await payTick();
		await mergesTick();
		// not awaited at all while a pause holds the run or it is stopping, so those paths take as many turns as before
		if (run.pausing === null && run.fault === null && stop?.aborted !== true) await goTick();
		// this poll reads the Tracker afresh, so a wake that came before it is spent; one taken during it still ends the next sleep
		deps.wake?.clear();
		await fill();
		const stopped = stop?.aborted === true;
		if (running.size === 0 && (run.pausing === null || stopped)) {
			if (stopped || once || run.fault !== null || run.ends !== null) break;
			await idle();
			continue;
		}
		const waits: Promise<void>[] = [...running.values()];
		if (run.pausing !== null) waits.push(run.pausing);
		// a free Slot looks again on the next tick, or as soon as another Slot frees up
		const tick = new AbortController();
		let off: () => void = () => undefined;
		if (!once && mayTake()) {
			const woken = wakeable(stop, tick.signal);
			off = woken.off;
			waits.push(woken.signal.aborted ? Promise.resolve() : deps.sleep(pollMs(), woken.signal));
		} else if (settings !== undefined && run.pausing === null) {
			// every Slot is busy, so nothing else looks again before one frees up: a raised `parallel` does
			waits.push(
				new Promise((changed) => {
					off = settings.onChange(changed);
				})
			);
		}
		await Promise.race(waits);
		tick.abort();
		off();
	}
	// --once ends on the Pause, so it says the rest of it first
	if (once && stop?.aborted !== true) await account.telling;
	if (run.fault !== null) throw run.fault.error;
	if (run.ends !== null) {
		deps.say(`stopped: ${run.ends}`);
		return 1;
	}
	if (!once) return 130;
	if (taken > 0) return code;
	if (stop?.aborted === true) return 130;
	// the login's Pause was said, as a pause ends --once with 1
	if (blocked.login) return 1;
	if (limited.read) return 1;
	// the line saying why came when the Slot found no block; nothing was built
	if (blocked.ports) return 2;
	deps.say(none(deps));
	return 0;
}

// `nightjar <id>`: the Queue and Waiting on you read once, then the one Feature built, on the block of ports `portEnv` the caller claimed for it. A Tracker fault before the claim is thrown.
export async function buildNamed(
	deps: QueueDeps,
	id: ItemId,
	portEnv?: PortEnv
): Promise<FeatureOutcome | null> {
	const waiting = waitingOnYou(deps);
	const { title } = await deps.tracker.feature(id);
	const rest = (await deps.tracker.assignedFeatures(deps.person))
		.filter((f) => f.id !== id)
		.map(named);
	await waiting.read(rest);
	waiting.tell(rest);
	const outcome = await buildOne(deps, { id, title }, (f) => deps.build(f, deps.say, portEnv));
	deps.status.finished(id);
	// the daily limit and the plan's usage limit end the command at once; a Rate limit ends within the hour
	if (outcome?.kind === 'paused' && outcome.rateLimit === true) {
		await waitOutRateLimit(deps, id, { pause: outcome, note: outcome.owed ?? NOTHING_LISTED });
	}
	// the one command has no next tick: what its build left owed is made now, once
	try {
		await payLogged(deps, new Set([id]), new Set());
	} catch (fault) {
		deps.say(`${idMark(id)}: could not make the writes it is owed: ${why(fault)}`);
	}
	waiting.tell(rest, outcome, { id, title });
	return outcome;
}

// What doctor says of a Tracker that cannot find Explorations.
export const EXPLORE_NOT_SUPPORTED = 'explore: not supported';

// doctor and init: the issues it would explore, the Gos on Tickets it would move, then the Features with the Go it would build, then those it would answer feedback on with no Go, when the Code host can list Nightjar's open pull requests. A Tracker without `explorations` is said to have no explore support.
export async function dryRun(
	// `logbook` says why a handed-back Feature waits, for the drafts a Conflict fix would take
	deps: Pick<QueueDeps, 'tracker' | 'person' | 'say' | 'reach' | 'logbook'> & {
		readonly codeHost?: CodeHost;
		// why a run would hand a Feature back as it takes it, so it is listed under Not building and not as one it would build; left out, none is checked
		readonly handBack?: NotBuildingDeps['handBack'];
		// when factory.json sets `publish`: the drafts it would publish are listed too
		readonly publish?: PublishPass;
		// when factory.json sets `conflicts`: the draft whose turn a Conflict fix is, and those that wait for theirs, are listed too, ahead of those it would publish
		readonly conflicts?: ConflictsPass;
		readonly now?: () => Date;
	}
): Promise<void> {
	const explorable = deps.tracker.explorations?.bind(deps.tracker);
	const exploring = explorable === undefined ? [] : await explorable(deps.person);
	const listed = await deps.tracker.assignedFeatures(deps.person);
	const notBuilding = await notBuildingOf(deps, listed);
	const features = listed.filter((f) => !notBuilding.items.some((i) => i.id === f.id));
	const reach = deps.reach?.();
	// a Feature of another repo of the run says which
	const where = (body: string) => {
		const other = reach === undefined ? null : otherRepo(body, reach);
		return other === null ? '' : ` in ${other}`;
	};
	const pulls = deps.codeHost === undefined ? null : openPullsOf(deps.codeHost);
	const asked =
		pulls === null || deps.codeHost === undefined
			? []
			: await askedFeatures(deps, await pulls(), questionsOf(deps.codeHost));
	const resolving = deps.conflicts === undefined ? [] : await resolvable(deps, deps.conflicts);
	const publishing = deps.publish === undefined ? [] : await publishable(deps, deps.publish);
	if (
		exploring.length === 0 &&
		notBuilding.moves.length === 0 &&
		listed.length === 0 &&
		asked.length === 0 &&
		resolving.length === 0 &&
		publishing.length === 0
	) {
		deps.say(none(deps));
	}
	// --watch takes these before the Features
	for (const e of exploring) deps.say(`would explore ${idMark(e.id)} ${e.title}`);
	// a run moves these before it takes any Feature
	for (const m of notBuilding.moves) deps.say(moveLine(m));
	for (const f of features) {
		deps.say(
			`would build ${idMark(f.id)} ${f.title}${f.lone === true ? ' (a lone issue)' : ''}${where(f.body)}`
		);
	}
	for (const a of asked) {
		const { id, title } = a.feature;
		if (!atLimit(a)) {
			deps.say(`would answer feedback on ${idMark(id)} ${title}, on ${a.open.pull.url}`);
		} else if (!a.signals.includes('human')) {
			deps.say(`would hand ${idMark(id)} ${title} to a person: ${limitWhy(a)}`);
		}
	}
	for (const { draft, feature, title, wait, alone } of resolving) {
		const on = `${idMark(feature)}${title === '' ? '' : ` ${title}`}, on ${draft.pull.url}`;
		if (alone !== undefined) deps.say(`would not resolve conflicts on ${on}: ${alone}`);
		else if (wait !== undefined) deps.say(`would wait to resolve conflicts on ${on}, ${wait}`);
		else deps.say(`would resolve conflicts on ${on}`);
	}
	for (const { draft, feature, title } of publishing) {
		deps.say(
			`would publish ${idMark(feature)}${title === '' ? '' : ` ${title}`}, on ${draft.pull.url}`
		);
	}
	if (notBuilding.items.length > 0 || notBuilding.cannotSee) {
		deps.say(NOT_BUILDING);
		for (const item of notBuilding.items) deps.say(`  ${notBuildingLine(item)}`);
		if (notBuilding.cannotSee) deps.say(`  ${cannotSeeLine(deps.person)}`);
	}
	if (explorable === undefined) deps.say(EXPLORE_NOT_SUPPORTED);
}

// A conflicting draft as doctor lists it: one a Conflict fix would take now, one that waits for its turn (`wait` says for what), or a handed-back one that gets none (`alone` says why).
interface Resolvable extends Pick<RevisitedDraft, 'draft' | 'feature'> {
	readonly title: string;
	readonly wait?: string;
	readonly alone?: string;
}

// The draft a Conflict fix pass would take now, then those that wait for their turn, on the terms the pass takes them, then the handed-back ones it leaves alone, each with its Feature and that Feature's title when the Tracker gives it.
async function resolvable(
	deps: Pick<QueueDeps, 'tracker' | 'person' | 'say' | 'logbook'>,
	pass: ConflictsPass
): Promise<Resolvable[]> {
	const limits: ConflictLimits = { tried: new Set(), busy: new Set(), resolving: new Set() };
	const listed = await pass.drafts();
	const placeOf = linePlaces(deps, limits.busy);
	const found: Resolvable[] = [];
	const add = async (
		{ draft, feature }: Pick<RevisitedDraft, 'draft' | 'feature'>,
		why: Pick<Resolvable, 'wait' | 'alone'> = {}
	) => {
		const title = await deps.tracker.feature(feature).then(
			(f) => f.title,
			() => ''
		);
		found.push({ draft, feature, title, ...why });
	};
	const once: ConflictsPass = { ...pass, drafts: () => Promise.resolve(listed) };
	for await (const turn of conflictTurns(deps, once, limits, conflictMemory(), placeOf)) {
		if (turn.fix !== null) await add(turn.fix);
		for (const one of turn.held) await add(one, { wait: untilWords(one) });
	}
	for (const draft of [...listed].sort(byNumber)) {
		if (draft.conflicts !== 'yes' || found.some((f) => f.draft === draft)) continue;
		const place = await placeOf(draft);
		if (place.kind !== 'handedBack' && place.kind !== 'leftAlone') continue;
		await add({ draft, feature: place.feature }, { alone: aloneWhy(draft, place) });
	}
	return found;
}

// Why the Conflict fix pass leaves a handed-back draft alone.
function aloneWhy(
	draft: NightjarDraft,
	place: Extract<LinePlace, { readonly kind: 'handedBack' | 'leftAlone' }>
): string {
	if (draft.personEngaged) return 'a person engaged with it';
	return place.kind === 'leftAlone' ? place.why : 'a Conflict fix already handed it to a person';
}

// The drafts a Publish pass would take out of draft, oldest first, each with the Feature its body names and that Feature's title when the Tracker gives it.
async function publishable(
	deps: Pick<QueueDeps, 'tracker'> & { readonly now?: () => Date },
	pass: PublishPass
) {
	const found: { draft: NightjarDraft; feature: ItemId; title: string }[] = [];
	for (const draft of readyDrafts(pass, await pass.drafts(), deps.now?.() ?? new Date())) {
		const feature = featureOfBody(draft.body);
		if (feature === undefined) continue;
		const title = await deps.tracker.feature(feature).then(
			(f) => f.title,
			() => ''
		);
		found.push({ draft, feature, title });
	}
	return found;
}
