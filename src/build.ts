// The build loop: one Feature from the Go to a draft pull request, through the Tracker and Code host seams alone.
import { branchCheck, type BranchCheck } from './branch-check.js';
import { rankSteps, stepsOf, type Cause } from './cause.js';
import type { CheckResult, RunCheck } from './check.js';
import type {
	CodeHost,
	EvidenceLink,
	MergedPull,
	NightjarDraft,
	PostedReview,
	Pull
} from './code-host.js';
import {
	envOf,
	pauseFacts,
	type BuildOutcome,
	type CodingAgent,
	type ConflictsOutcome,
	type Fixing,
	type FixOutcome,
	type JudgeOutcome,
	type ReviewOutcome
} from './coding-agent.js';
import {
	DEFAULT_CONFLICTS,
	DEFAULT_LIMITS,
	DEFAULT_PULL_CHECKS,
	DEFAULT_REVIEW,
	DEFAULT_REVIEW_FIX_ROUNDS,
	type Config,
	type TestsConfig
} from './config.js';
import {
	BuildFault,
	faultCause,
	passingFault,
	placeText,
	stackOf,
	type FaultPlace,
	type FaultRun
} from './fault.js';
import {
	allowanceOf,
	askerOf,
	byBase,
	checkBase,
	fixRoundEnd,
	fixUntilGreen,
	inChange,
	named,
	runnerOf,
	type Work
} from './fix-rounds.js';
import { outputEndOf, pullChecksGate } from './gate.js';
import { namesFile, unaskedChanges, unaskedSection, type Unasked } from './touched-tests.js';
import {
	calledOnBranch,
	shownOnBranch,
	tripwireLine,
	tripwires,
	tripwiresSection,
	withTripwires,
	type Tripwire,
	type TripwireCalls
} from './tripwires.js';
import type { BaseFailures, BaseRuns } from './base-run.js';
import type { BaseTurns } from './base-turns.js';
import { LeftLine, type Turns } from './turns.js';
import { inTurn, waitTeller } from './check-wait.js';
import {
	flakeSection,
	ownOnBaseText,
	redOnBaseSection,
	withPassedOn,
	type FlakyTests,
	type PassedOn
} from './check-sections.js';
import {
	keptTests,
	proofCounts,
	proofReport,
	proofRun,
	proofSection,
	proofsOf,
	roundResults,
	testsByEntry,
	testsToProve,
	withCriteria,
	withReasons,
	type ProofResult,
	type ProofRunEnd
} from './proof.js';
import {
	PREFLIGHT_SENTENCE,
	preflightRetrySentence,
	OUT_OF_REACH_FIX,
	preflight,
	preflightMissText,
	preflightRemembered
} from './preflight.js';
import {
	criteriaToVerify,
	namedChecks,
	NO_SPEC,
	planSpecs,
	holdsFile,
	stageFiles,
	verifyRun,
	VERIFIER_RESULTS,
	type StageFiles,
	type VerifierPlan,
	type VerifierResult,
	type VerifierTarget
} from './verifier.js';
import { verifierSession } from './verifier-session.js';
import {
	feedbackRound,
	feedbackRounds,
	feedbackSection,
	replyText,
	settledOf,
	thrownAwayAsk,
	type FeedbackRoundEnd,
	type Unanswered
} from './feedback-round.js';
import { footer, linkTerms, withFooter } from './footer.js';
import { baseOf, botPullOf } from './base-line.js';
import { cutState, cutText, keepsWork, readCut, type Cut, type CutState } from './cut.js';
import {
	DAILY_LIMIT,
	isoOf,
	localMidnightAfter,
	noResetWaitMs,
	pauseWords,
	type LimitFacts,
	type LimitReading,
	type PauseWork
} from './limit.js';
import type { Env } from './git.js';
import type { Fingerprinter } from './fingerprint.js';
import { stopSentence, type FixStop } from './fix-stop.js';
import { noteFor, type Logbook, type LogbookEntry, type Note, type OwedWrite } from './logbook.js';
import type { Owed } from './owed.js';
import { DEFAULT_DAILY_USD } from './person-config.js';
import { buildOrder, nextTicket, progress, waiting, type Waiting } from './plan.js';
import {
	type ConflictFix,
	hasConflictFixes,
	withConflictFix,
	withoutConflictsNotice
} from './conflicts-section.js';
import { asClause, endedLine, withEndedLine } from './ended-line.js';
import { RateLimit } from './rate-limit.js';
import { SecretRefused, spotText, type SecretSpot } from './secret-refused.js';
import { why } from './say.js';
import { failingLine, withPullRound, type PullRound } from './pull-checks-section.js';
import {
	agentIssues,
	AXIS_NAMES,
	isUnverifiedIssue,
	joinAxes,
	QUESTIONS_MARK,
	questionList,
	questionRounds,
	SKIPPED_TEXT,
	type AxisReview,
	type Declined,
	type Settled,
	type Page,
	type PreflightAnswer,
	type Question,
	type Review,
	type ReviewIssue,
	type ReviewAxis,
	type TestNamed,
	type RoundTestNamed,
	type GreenCheck,
	type ReviewEvidence,
	type RoundScope,
	priorIssues,
	REVIEW_AXES,
	sameIssue,
	unmetIssues,
	verdictOf
} from './prompt.js';
import type { Serve } from './serve.js';
import { findBrowser, type Capture } from './capture.js';
import {
	evidenceSection,
	NOT_ATTACHED,
	reviewEvidence,
	takeEvidence,
	takenFiles,
	type Captured
} from './evidence.js';
import type { Failure } from './session.js';
import { issuesHandedOver, openIssueOf, replyPlaces, type ReplyPlace } from './handed-review.js';
import { withSteps, type HandedBack } from './handed-draft.js';
import type { HandBackStep, HandedReview, SteppedTripwire } from './status-shape.js';
import { lastVerdicts } from './step-standing.js';
import { NOTES_FOLDER } from './settings.js';
import {
	issuesLeft,
	summary,
	withYourMove,
	yourMove,
	type HandBack,
	type LeftToAPerson,
	type PassLeft
} from './pull-opening.js';
import { blockingFeatures } from './blocking-features.js';
import { claimStop, unbuildableWhy } from './claim.js';
import {
	blockingHeadline,
	blockingIds,
	blockingLine,
	blockingSteps,
	blockingStop,
	type BlockedTicket
} from './blocking-words.js';
import {
	blockedStep,
	branchMovedWhy,
	closedStep,
	conflictsStep,
	draftStep,
	featureAfterRunStep,
	featureContractStep,
	featureStopStep,
	goRefusedStep,
	mergedClashStep,
	feedbackStep,
	fleetStoppedStep,
	loneContractStep,
	mergedStep,
	nextStepText,
	noteStep,
	pausedStep,
	preflightOutOfReachStep,
	preflightQuestionsStep,
	pullChecksStep,
	pushRejectedStep,
	reviewStep,
	secretFoundStep,
	stoppedStep,
	ticketStep,
	tripwireStep,
	type NextStep,
	type TicketHandBack
} from './next-step.js';
import { reviewRuleFiles } from './base-rules.js';
import { markPublished, publishedByNightjar, publishMark } from './publish.js';
import type { Signal, SignalNames } from './signals.js';
import {
	criteriaOf,
	takesPlan,
	ticketFaults,
	ticketSettings,
	workflowTakes,
	type Takes,
	type TakesPlan
} from './ticket-contract.js';
import {
	pickTake,
	shareDiffs,
	takesSection,
	type Picked,
	type TakeRun,
	type TicketTakes
} from './takes.js';
import {
	ledgerWriter,
	NOT_RESUMED,
	runSession,
	TRIES,
	type LedgerWriter,
	type RoundWork,
	type Start,
	type Tried
} from './session-runner.js';
import { reviewRound } from './review-round.js';
import { reviewSection, stillOpen, type ReviewSession } from './review-section.js';
import { reviewText } from './review-threads.js';
import { COST_MARK } from './build-cost.js';
import {
	sessionFactsOf,
	type Fingerprint,
	type LogEntry,
	type ModelUsage,
	type Spend
} from './spend.js';
import type { Doing, PauseDetail, StatusReport, TicketProgress } from './status.js';
import { dollars, idMark } from './view-text.js';
import {
	buildingSentence,
	goRefusedCommentText,
	feedbackAnsweredSentence,
	mergedSentence,
	NOT_BUILT,
	quotedOutput,
	readStatusNote,
	shortCommit,
	STATE_WORDS,
	statusNoteText,
	ticketsOfNote,
	waitingCommentText,
	type NoteState,
	type NoteStep,
	type NoteTicket,
	type StatusNote,
	type WaitingComment
} from './status-note.js';
import {
	handedSteps,
	noteStepsOf,
	pageOf,
	settledSteps,
	stepsLeft,
	tickSteps
} from './step-ticks.js';
import { tripKey } from './step-state.js';
import { stepName, stepWhy } from './step-words.js';
import { stoppedFromFleet } from './stop-request.js';
import {
	isStatusNote,
	statusNoteOf,
	type Comment,
	type Feature,
	type ItemId,
	type MirroredStanding,
	type Ticket,
	type Tracker
} from './tracker.js';
import {
	SESSION_TRAILER,
	TRAILER_PREFIX,
	BRANCH_PREFIX,
	branchFor,
	takeBranch,
	type BaseMerge,
	type CatchUpResult,
	type OpenBaseWorktree,
	type OpenWorktree,
	type TicketAssumptions,
	type TakeOf,
	type TestShown,
	type TicketTest,
	type Worktree
} from './worktree.js';
import {
	DIFF_CHARS,
	chooseWorkflow,
	openWorkflow,
	servePort,
	workflowDefaults,
	type Chosen,
	type FixEnd,
	type FixWork,
	type Halt,
	leftBySteps,
	shownStep,
	type StepRound,
	type WorkflowConfig,
	type WorkflowRun,
	type WorkflowSettings
} from './workflow.js';

export interface Limits {
	readonly ticketUsd: number;
	readonly ticketMinutes: number;
	readonly fixRounds: number;
	readonly reviewUsd: number;
	readonly reviewMinutes: number;
	readonly questionRounds: number;
	// how many Quick rounds one piece of work may get while its quickCheck is red
	readonly quickRounds: number;
	// how many automatic Feedback rounds one pull request may get, counted from its branch's trailers
	readonly feedbackRounds: number;
	readonly dailyUsd: number;
	// how many Pull-check fix rounds one pull request may get, counted from its branch's trailers
	readonly pullFixRounds: number;
	// the most one Pull-check fix round may cost and run, its check's fix rounds too
	readonly pullFixUsd: number;
	readonly pullFixMinutes: number;
	// how many Conflict fixes one pull request may get, counted from its branch's trailers
	readonly conflictFixRounds: number;
	// the most one Conflict fix may cost and run, its check's fix rounds too
	readonly conflictFixUsd: number;
	readonly conflictFixMinutes: number;
}

// The limits when factory.json and config.json name none.
export const LIMITS: Limits = {
	ticketUsd: DEFAULT_LIMITS.ticketUsd,
	ticketMinutes: DEFAULT_LIMITS.ticketMinutes,
	fixRounds: DEFAULT_LIMITS.fixRounds,
	reviewUsd: DEFAULT_REVIEW.usd,
	reviewMinutes: DEFAULT_REVIEW.minutes,
	questionRounds: DEFAULT_LIMITS.questionRounds,
	quickRounds: DEFAULT_LIMITS.quickRounds,
	feedbackRounds: DEFAULT_LIMITS.feedbackRounds,
	dailyUsd: DEFAULT_DAILY_USD,
	pullFixRounds: DEFAULT_PULL_CHECKS.fixRounds,
	pullFixUsd: DEFAULT_PULL_CHECKS.fixUsd,
	pullFixMinutes: DEFAULT_PULL_CHECKS.fixMinutes,
	conflictFixRounds: DEFAULT_CONFLICTS.fixRounds,
	conflictFixUsd: DEFAULT_CONFLICTS.fixUsd,
	conflictFixMinutes: DEFAULT_CONFLICTS.fixMinutes
};

// The limits a repo's factory.json sets, each one it leaves out at its default; the day's limit is the person's own (config.json's dailyUsd), so `dailyUsd` names it.
export function limitsOf(
	config: Pick<Config, 'limits' | 'review' | 'pullChecks' | 'conflicts'> | null,
	dailyUsd: number = LIMITS.dailyUsd
): Limits {
	const own = config?.limits;
	return {
		ticketUsd: own?.ticketUsd ?? LIMITS.ticketUsd,
		ticketMinutes: own?.ticketMinutes ?? LIMITS.ticketMinutes,
		fixRounds: own?.fixRounds ?? LIMITS.fixRounds,
		reviewUsd: config?.review?.usd ?? LIMITS.reviewUsd,
		reviewMinutes: config?.review?.minutes ?? LIMITS.reviewMinutes,
		questionRounds: own?.questionRounds ?? LIMITS.questionRounds,
		quickRounds: own?.quickRounds ?? LIMITS.quickRounds,
		feedbackRounds: own?.feedbackRounds ?? LIMITS.feedbackRounds,
		dailyUsd,
		...pullFixLimits(config?.pullChecks),
		...conflictFixLimits(config?.conflicts)
	};
}

// What factory.json's pullChecks, or its conflicts block, says of a pass's limits.
interface FixSettings {
	readonly fixRounds?: number | undefined;
	readonly fixUsd?: number | undefined;
	readonly fixMinutes?: number | undefined;
}

// The Pull-check limits factory.json sets, each one it leaves out at its default.
export function pullFixLimits(
	pullChecks: FixSettings | undefined
): Pick<Limits, 'pullFixRounds' | 'pullFixUsd' | 'pullFixMinutes'> {
	return {
		pullFixRounds: pullChecks?.fixRounds ?? LIMITS.pullFixRounds,
		pullFixUsd: pullChecks?.fixUsd ?? LIMITS.pullFixUsd,
		pullFixMinutes: pullChecks?.fixMinutes ?? LIMITS.pullFixMinutes
	};
}

// The Conflict fix limits factory.json's conflicts block sets, each one it leaves out at its default.
export function conflictFixLimits(
	conflicts: FixSettings | undefined
): Pick<Limits, 'conflictFixRounds' | 'conflictFixUsd' | 'conflictFixMinutes'> {
	return {
		conflictFixRounds: conflicts?.fixRounds ?? LIMITS.conflictFixRounds,
		conflictFixUsd: conflicts?.fixUsd ?? LIMITS.conflictFixUsd,
		conflictFixMinutes: conflicts?.fixMinutes ?? LIMITS.conflictFixMinutes
	};
}

export interface Deps {
	readonly tracker: Tracker;
	readonly codeHost: CodeHost;
	// the build loop starts no Retro, no Survey and no Exploration
	readonly codingAgent: Omit<CodingAgent, 'retro' | 'survey' | 'explore'>;
	readonly runCheck: RunCheck;
	// factory.json's quickCheck, run through the same shell and environment as the check, outside the sandbox
	readonly runQuick: RunCheck;
	// a `tests` command, run as the check is; a green run keeps its output for the Proof round
	readonly runProof: RunCheck;
	// the worktree setup command, run through the same shell as the check
	readonly runSetup: RunCheck;
	// starts a Workflow's serve command
	readonly serve: Serve;
	// takes the screenshots of a Workflow's capture in the browser findBrowser found, while serve runs
	readonly capture: Capture;
	// records each Session's cost and answers for the caps
	readonly spend: Spend;
	// each Feature's Logbook, where every decision between its Sessions is written
	readonly logbook: Logbook;
	// opens the Feature's worktree: real git, or in memory
	readonly openWorktree: OpenWorktree;
	// opens the repo's base worktree, where a Base run checks a base commit: real git, or in memory
	readonly openBaseWorktree: OpenBaseWorktree;
	// the run's Base runs in this repo, one per base commit, which every Slot shares (src/base-run.ts)
	readonly baseRuns: BaseRuns;
	// the turns in the repo's base worktree, which the Base runs take too: a Proof run takes one (src/proof.ts)
	readonly baseTurns: BaseTurns;
	// the run's Turns, which every repo it builds in shares (src/turns.ts): each command given to `runCheck` or `runProof` is run in one, and none given to `runQuick` or `runSetup`
	readonly turns: Turns;
	// writes the Verifier's specs into a folder of their own for a run; a folder under the machine's temp folder when left out (src/verifier.ts)
	readonly stage?: StageFiles;
	// whether the Feature's worktree already holds a file, which keeps a Verifier spec off that test's path; the disk when left out (src/verifier.ts)
	readonly holds?: (folder: string, file: string) => Promise<boolean>;
	readonly now: () => Date;
	// waits between the Tries of a Session that ended on a Passing fault; a spec swaps it for a stand-in
	readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
	readonly newId: () => string;
	// whether the Coding agent still has the Session of this id on this machine, to resume
	readonly sessionExists: (id: string) => boolean;
	readonly say: (line: string) => void;
	readonly status: StatusReport;
	// how long the run waits after a pause before it tries the Feature again, which the Status note gives as the time it is paused until; left out where nothing tries it again on its own, as under --once
	readonly pauseMs?: number;
	// the IANA time zone a Pause's words and the Status note's "until" are said in, and the daily limit's local midnight falls in; the machine's when left out, as a run has it. A spec pins one, so it reads no host state.
	readonly zone?: string;
	// factory.json's `issueStatus`: true has each Status note written with a state also write the Feature's Standing to the Tracker's own status, on a Tracker with `mirrorStanding` (docs/adr/0043); left out, nothing is mirrored
	readonly issueStatus?: boolean;
	// what each ledger line says it ran under (src/fingerprint.ts); left out, a line says nothing
	readonly fingerprint?: Fingerprinter;
}

export interface Setup extends WorkflowSettings {
	// the main checkout, which holds .factory/
	readonly root: string;
	// what the ledger names the repo by
	readonly repo: string;
	readonly worktrees: string;
	readonly baseBranch: string;
	// factory.json's branchPrefix, which a new Feature's branch starts with; `factory/` when left out
	readonly branchPrefix?: string;
	// factory.json's check and allowedCommands
	readonly check: string;
	readonly allowedCommands: readonly string[];
	// factory.json's quickCheck: run after a Ticket's build and before the check, a red one starting a Quick round; none leaves the check alone
	readonly quickCheck?: string;
	// the text of factory.json's rules file, added to the prompts of every Session but the Review
	readonly rules?: string;
	// the files the Review reads from the base branch, besides CLAUDE.md and AGENTS.md: factory.json's review.standards and rules
	readonly reviewFiles?: { readonly standards?: string; readonly rules?: string };
	// factory.json's tripwires: the repo's own guarded globs, which add to Nightjar's list and never remove from it
	readonly tripwires?: readonly string[];
	// factory.json's setup: run once in each new worktree, before the first session
	readonly setupCommand?: string;
	// factory.json's tests: the test files and how to run them, which a Ticket's Proof run reads; none, no Proof run
	readonly tests?: readonly TestsConfig[];
	// factory.json's gate.loadFailure, which the Proof run reads; Vitest's when left out
	readonly loadFailure?: string;
	// the reserved ports as environment variables, held by the run for its whole life
	readonly portEnv?: Readonly<Record<string, string>>;
	readonly allowApiKey: boolean;
	readonly env: Env;
	// --model and --effort: they win over a Ticket's lines and over the defaults
	readonly model?: string;
	readonly effort?: string;
	// factory.json's model and effort: what a Ticket without its own lines runs on
	readonly defaults?: { readonly model?: string; readonly effort?: string };
	// factory.json's review settings; the review is on when it says nothing
	readonly review?: {
		readonly enabled?: boolean;
		readonly model?: string;
		readonly effort?: string;
		// how many Review rounds a build gets; DEFAULT_REVIEW_FIX_ROUNDS when it says nothing
		readonly fixRounds?: number;
	};
	// factory.json's preflight settings; the Preflight is off unless `enabled` is true, and no Workflow reaches them
	readonly preflight?: {
		readonly enabled?: boolean;
		// DEFAULT_PREFLIGHT's when it says nothing
		readonly usd?: number;
		readonly minutes?: number;
		readonly model?: string;
		readonly effort?: string;
	};
	// factory.json's verifier settings; the Verifier is off unless `enabled` is true, and no Workflow reaches them
	readonly verifier?: {
		readonly enabled?: boolean;
		// DEFAULT_VERIFIER's when it says nothing
		readonly usd?: number;
		readonly minutes?: number;
		readonly model?: string;
		readonly effort?: string;
	};
	readonly signals: SignalNames;
	readonly limits: Limits;
	readonly signal?: AbortSignal;
	// the clock a Pause's words count "from now" by, and where a Session's warning of a usage window is told; as `AgentSetup` has them
	readonly now?: () => Date;
	readonly onLimit?: (reading: LimitReading) => void;
	// the person's `useOverage`, and where a Session's reading of spending past the plan is told; as `AgentSetup` has them
	readonly useOverage?: boolean;
	readonly onOverage?: (reading: LimitReading) => void;
	// why the repo the Feature names cannot be built in, such as a repo with no committed factory.json (docs/adr/0022): the Feature is handed back with it, with needs info, and no Ticket is started
	readonly refused?: string;
}

export type FeatureOutcome =
	| {
			readonly kind: 'pull';
			readonly pull: Pull;
			readonly built: ItemId[];
			readonly waiting: Waiting[];
			// a Session ended on a reason of the machine or the plan after the pull request was opened: the Feature has the Go back, and the run pauses
			readonly pause?: Pause;
	  }
	| { readonly kind: 'nothing'; readonly waiting: Waiting[] }
	// the run stopped for a reason of the machine or the plan, not of the Feature; it goes on later. A Rate limit's pause wrote nothing, and `owed` is what its Status note lists once the run writes it.
	| ({ readonly kind: 'paused'; readonly owed?: PausedNote } & Pause)
	// `freed`: a person stopped this one Build from the Fleet, not the whole run, so its Slot takes the next Feature. `by`: they had merged its pull request, or closed the Feature, before the stop, so it waits on no one
	| {
			readonly kind: 'stopped';
			readonly freed?: true;
			readonly by?: EndedByPerson['kind'];
	  }
	// a person pushed to the branch first: the work waits on the local branch `side`, and the Feature is theirs
	| { readonly kind: 'diverged'; readonly side: string };

// Why the run pauses, and when it may go on (`signedOut`: never by itself): `resetsAt` (epoch seconds) is the limit's or the Rate limit's reset time, when it gave one: the daily limit's is the next local midnight. `limit` says which limit it was and `work` what was in flight and what became of it; a Pause that is no limit's has no `limit`. `why` is the words (limit.ts) every surface says. `rateLimit`: the Tracker or the Code host refused a call, so the run writes nothing to either until the pause ends, and then what the pause would have written.
export interface Pause {
	readonly why: string;
	readonly resetsAt?: number;
	readonly limit?: LimitFacts;
	readonly work?: PauseWork;
	readonly rateLimit?: true;
	// the Sessions' Claude login failed to authenticate: no wait mends it, so --watch ends rather than tries again
	readonly signedOut?: true;
}

// What the Status note of a Feature a Rate limit stopped lists, as the run had it then.
export interface PausedNote {
	readonly tickets: readonly NoteTicket[];
	readonly session: string | null;
	readonly pull: string | null;
	// the head of the Feature's branch, left out where it held no commit of its own
	readonly commit?: string;
}

// The commit a Status note names: the head of the Feature's branch, undefined while the branch holds no commit of its own. It never throws, as a run may be ending on a fault of git's, and its note is still to write.
export async function noteCommit(
	tree: Pick<Worktree, 'ahead' | 'head'>
): Promise<string | undefined> {
	try {
		return (await tree.ahead()) > 0 ? await tree.head() : undefined;
	} catch {
		return undefined;
	}
}

// `of` with the commit it names; as it was where there is none
const withCommit = <T extends object>(of: T, commit: string | undefined) =>
	commit === undefined ? of : { ...of, commit };

// A Pause on the daily limit with what it carries: the amount of the limit and its reset, the next local midnight, where the Pause has none (one that has is left as it is). Any other Pause is returned as it is. Its words are not made here: `spoken` makes them.
const dailySettled = (pause: Pause, now: Date, dailyUsd: number, zone?: string): Pause =>
	pause.limit?.limit !== 'daily'
		? pause
		: {
				...pause,
				resetsAt: pause.resetsAt ?? localMidnightAfter(now, zone),
				limit: { ...pause.limit, usd: dailyUsd }
			};

// A Pause with a limit, its words made from its own data (limit.ts), so the terminal, the Status note, the Logbook and the status file all say it alike; the work it cut off is in them where it has any.
const spoken = (pause: Pause, now: Date, zone?: string): Pause =>
	pause.limit === undefined
		? pause
		: {
				...pause,
				why: pauseWords(
					{ ...pause.limit, reset: isoOf(pause.resetsAt), work: pause.work ?? null },
					now,
					zone
				)
			};

// A Pause of a revisit pass's fix (Pull checks, Conflicts): no Feature build finishes it, so a Pause on the daily limit is settled and put into words here, as `withWork` does for a build's. Any other Pause is as its Session said it.
const dailyPaused = (
	pause: Pause,
	deps: Pick<Deps, 'now' | 'zone'>,
	setup: Pick<Setup, 'limits'>
): Pause => {
	if (pause.limit?.limit !== 'daily') return pause;
	const now = deps.now();
	return spoken(dailySettled(pause, now, setup.limits.dailyUsd, deps.zone), now, deps.zone);
};

// What a Pause says as data in the status file, beside its words; none for a Pause that is no limit's.
export const pauseDetail = (pause: Pause): PauseDetail => {
	if (pause.limit === undefined) return {};
	const { refused: _refused, ...facts } = pause.limit;
	return { ...facts, reset: isoOf(pause.resetsAt), work: pause.work ?? null };
};

// A comment for a person: what happened, then what they do next.
const withNext = (body: string, step: NextStep, article: string) =>
	`${body}\n\n${nextStepText(step)}${footer(article)}`;

const hash = (id: ItemId) => idMark(id);

// What this run spent on one kind of work, after one Ticket or, with no Ticket, after all of them.
interface Cost {
	readonly ticket: ItemId | null;
	readonly work: Work;
	readonly usd: number;
	// the Step and its round, for a Step's Session and its fix rounds
	readonly stepRound?: StepRound;
	// the models its Session ran on, when it said
	readonly models?: readonly ModelUsage[];
}

// A Retro's line (`retro`) is never a build's, so it has no kind of work here; it reads as a build's.
const workOf = (step: LogEntry['step']): Work =>
	step === 'step' ? 'steps' : step === 'retro' ? 'build' : step;

// What building one Ticket left the run to do next.
type Step =
	| { readonly kind: 'next' }
	| Halt
	| {
			readonly kind: 'red';
			// what the draft shows of the red check: its short excerpt, not the fix round's whole report
			readonly tail: string;
			// the fix rounds that ran on the Ticket before the run stopped
			readonly rounds: number;
			// the limit that ended the fix rounds, when one did
			readonly stop?: FixStop;
			readonly broken?: true;
			// the failing tests the check named, once each
			readonly failing?: readonly string[];
			// those of them the base fails too, which nothing excused as they are in files the branch changed
			readonly ownOnBase?: BaseFailures;
			// the Ticket's commit, the one the check ran on
			readonly commit: string;
	  }
	| { readonly kind: 'repeated'; readonly why: string; readonly tickets: readonly ItemId[] };

type Failed = Extract<BuildOutcome, { readonly kind: 'failed' }>;

// A Take that built: its commit's check and fix rounds, and its diff against the commit the Takes started from, cut at DIFF_CHARS, which the judge is shown.
interface BuiltEnd {
	readonly kind: 'built';
	readonly session: string;
	readonly fixed: FixEnd;
	readonly test?: string;
	// the Take's commit is empty: the Session said the branch already does what the Ticket asks, and the check agreed
	readonly alreadyDone?: true;
	readonly diff: { readonly text: string; readonly truncated: boolean };
}

// One Take that ran, with what the run needs to end the Ticket on it: its check and fix rounds once it built, else its questions, its failure, or its Session that changed no file.
interface TakeEnd extends TakeRun {
	readonly end?:
		| BuiltEnd
		| {
				readonly kind: 'questions';
				readonly session: string;
				readonly questions: readonly Question[];
				readonly round: number;
		  }
		| { readonly kind: 'failed'; readonly session: string; readonly failed: Failed }
		| { readonly kind: 'noChange'; readonly session: string; readonly said: Said };
}

// What a build Session said when it changed no file: its summary, and its evidence when it said the branch already does what the Ticket asks.
interface Said {
	readonly summary: string;
	readonly alreadyDone?: string;
}

// The evidence of a Session that said the branch already does what the Ticket asks, as a field to spread; nothing for any other.
const alreadyDoneOf = (got: {
	readonly alreadyDone?: string;
}): { readonly alreadyDone?: string } =>
	got.alreadyDone === undefined ? {} : { alreadyDone: got.alreadyDone };

// A Ticket's commit message summary, with a Session's evidence that the branch already did the work after it.
const withEvidence = (summary: string, alreadyDone: string | undefined): string =>
	alreadyDone === undefined ? summary : `${summary}\n\nAlready done on the branch:\n${alreadyDone}`;

// How many Takes a Takes line asks for.
const takesCount = (takes: Takes) => ('count' in takes ? takes.count : takes.models.length);

// The Takes a Ticket is built with, from its own line or its Workflow's `takes` (see `takesPlan`); null builds it once.
function takesOfTicket(ticket: Ticket, workflow: WorkflowConfig | undefined): TakesPlan | null {
	return takesPlan(
		ticket.body,
		workflow?.takes === undefined ? undefined : workflowTakes(workflow.takes)
	);
}

// The Take as the pull request and the Logbook keep it, without what the run ended the Ticket on.
const takeRun = ({ end: _end, ...take }: TakeEnd): TakeRun => take;

// A Take that built and is kept on its side branch, which the pick can make the Ticket's commit.
type KeptTake = TakeEnd & { readonly end: BuiltEnd; readonly side: string };

const isKept = (t: TakeEnd | undefined): t is KeptTake =>
	t?.end?.kind === 'built' && t.side !== null;

// What the judge came to: the Take it named, with its reason, or why it left the pick to the fixed rule; `halt` when the run paused or was stopped in it, which ends the run once the fixed rule's winner is committed.
type Judged =
	| { readonly kind: 'picked'; readonly k: number; readonly reason: string }
	| { readonly kind: 'unjudged'; readonly why: string; readonly halt?: Halt };

// A Preflight answer that stops the build, which the run turns into a hand-back to a person.
interface PreflightStop {
	readonly kind: 'preflight';
	readonly answer: Exclude<PreflightAnswer, { readonly answer: 'buildable' }>;
}

// The sentence of the Status note and the comment for each Preflight answer that stops a build.
const PREFLIGHT_QUESTIONS =
	'Preflight: questions. Nightjar built nothing, as the Feature leaves these open.';
const PREFLIGHT_OUT_OF_REACH =
	'Preflight: out of reach. Nightjar built nothing, as its Sessions cannot build this Feature.';

// What the comment and the Status note tell a person of a Preflight answer that stops the build: the numbered questions, or the reason and where a fix usually goes.
function preflightAsk(answer: PreflightStop['answer'], next: NextStep): Ask {
	if (answer.answer === 'questions') {
		return {
			sentence: PREFLIGHT_QUESTIONS,
			cause: answer.questions.map((q, i) => `${String(i + 1)}. ${q}`).join('\n'),
			next
		};
	}
	return {
		sentence: PREFLIGHT_OUT_OF_REACH,
		cause: `${answer.reason}\n\n${OUT_OF_REACH_FIX}`,
		next
	};
}

// What a Session's failure means for the person who reads the hand-back, in plain words.
const failureCause: Record<Failure, string> = {
	passing: 'This kind of fault often goes away by itself, so another try may work.',
	budget: 'The Session used up its budget or its time before it finished.',
	lasting: 'This fault will probably repeat, so fix what the reason names before another try.'
};

// The Cause of a Ticket a Session's failure handed back: a passing fault; a budget or time the Ticket did not fit in, which only a smaller or plainer Ticket mends; a lasting failure of the Session itself, such as the sandbox or the Coding agent, which is the machine's.
const FAILURE_CAUSES: Record<Failure, Cause> = {
	passing: 'passing',
	budget: 'outOfReach',
	lasting: 'machine'
};

// How many Tickets in a row failing with the same lasting reason stop the run.
const REPEATED_FAILURES = 3;

// The Cause of a run those Tickets stopped: their failure is lasting, which is the machine's.
const REPEATED_CAUSE: Cause = FAILURE_CAUSES.lasting;

// What hands a Feature to a person as its run ends: the Signal it gets, the comment that asks, and its Cause.
interface HandsTo {
	readonly signal: 'needsInfo' | 'human';
	readonly ask: Ask;
	readonly cause: Cause;
	// what a Lone issue lacks against the Ticket contract, which its Status note lists under the Cause
	readonly faults?: readonly string[];
	// the Hand-back steps its Status note lists, when the hand-back asks more than one
	readonly steps?: readonly NoteStep[];
}

// One move a run's end hands a person, as the Hand-back step it records (GLOSSARY.md), with what it comes from: the stop on a red check or waiting Tickets, the branch's Tripwires, the Review left open, the Feedback round thrown away, or the Workflow's note. `cause` is the step's, by which `rankSteps` orders the moves.
interface Move {
	readonly cause: Cause;
	readonly from: 'stop' | 'tripwire' | 'review' | 'feedback' | 'note';
	readonly step: HandBackStep;
}

const move = (from: Move['from'], step: HandBackStep): Move => ({ cause: step.cause, from, step });

// What the first move of a run's end hands a person by: its Signal, why in the Logbook's words, and the comment that asks.
interface Hand {
	readonly signal: 'needsInfo' | 'human';
	readonly why: string;
	readonly ask: Ask;
}

// The Tripwires a step points at: each file once with its content id, in the order the draft lists them.
const steppedTripwires = (found: readonly Tripwire[]): SteppedTripwire[] =>
	found.flatMap((t, i) =>
		found.findIndex((u) => u.file === t.file && u.content === t.content) === i
			? [{ file: t.file, content: t.content }]
			: []
	);

// The Open issues a Review step asks a person to settle, by their place in the Review's issues: its person's issues, or, when it left none, every issue, which a person settles by the Go or a merge.
function settledBy(review: Review): number[] {
	const all = review.issues.map((_, i) => i);
	const person = all.filter((i) => review.issues[i]?.fix === 'person');
	return person.length > 0 ? person : all;
}

const NEXT: Step = { kind: 'next' };

// A step shown with no round of its own.
const NO_ROUND = { round: null, rounds: null };

// why work a person stopped was thrown away
const STOPPED = 'stopped by a person';

const haltWhy = (halt: Halt) => (halt.kind === 'paused' ? `paused: ${halt.why}` : STOPPED);

// A build with no Go, which a trusted request for changes on the Feature's pull request started: its id, which the Feedback round's commit names.
export interface Asked {
	readonly asked: string;
}

// What a fault that escapes the build names: where the run is now, what its Status note lists, and the commit it names, once the build has a worktree.
interface Whereabouts {
	now: () => FaultRun;
	commit: () => Promise<string | undefined>;
}

const SETUP: FaultPlace = { kind: 'setup' };

// A fault that escaped the build, written to the Feature's Logbook with its stack trace and thrown again as a BuildFault that names where it happened. `note` is null before the Feature is known.
function faultAt(fault: unknown, run: FaultRun, note: Note | null): BuildFault {
	if (fault instanceof BuildFault) return fault;
	const stack = stackOf(fault);
	try {
		note?.({
			kind: 'fault',
			place: placeText(run.place),
			where: run.place,
			why: why(fault),
			passing: passingFault(fault),
			cause: faultCause(fault, run.place),
			...(stack === undefined ? {} : { stack }),
			...(run.session === null ? {} : { session: run.session })
		});
	} catch {
		// the Logbook itself may be the fault
	}
	return new BuildFault(fault, run);
}

// One Feature built. A fault that escapes it is thrown as a BuildFault, which names where in the build it happened.
export async function buildFeature(
	deps: Deps,
	setup: Setup,
	id: ItemId,
	started?: Asked
): Promise<FeatureOutcome> {
	const feature = await deps.tracker.feature(id);
	const note = noteFor(deps.logbook, feature.id, deps.now);
	const where: Whereabouts = {
		now: () => ({ place: SETUP, tickets: [], session: null, pull: null }),
		commit: () => Promise.resolve(undefined)
	};
	try {
		return await startFeature(deps, setup, feature, note, where, started);
	} catch (fault) {
		const run = withCommit(where.now(), await where.commit());
		if (fault instanceof RateLimit) return rateLimited(fault, run, note);
		throw faultAt(fault, run, note);
	}
}

// A build a Rate limit stopped ends as a pause, not a fault: no Signal, comment or Status note, as none can be written while the limit holds, and no attempt branch, as the worktree keeps its commits. The Logbook says it paused, and until when.
function rateLimited(limit: RateLimit, run: FaultRun, note: Note): FeatureOutcome {
	note(rateLimitEntry(limit));
	return {
		kind: 'paused',
		...rateLimitPause(limit),
		owed: withCommit({ tickets: run.tickets, session: run.session, pull: run.pull }, run.commit)
	};
}

// What the Logbook says of a Rate limit: it paused, and until when. A limit with no reset time of its own is waited out by the run's backoff, which the build cannot know, so the entry names no end time.
const rateLimitEntry = (limit: RateLimit) => ({
	kind: 'paused' as const,
	why: limit.why,
	...(limit.resetsAt === undefined ? {} : { until: new Date(limit.resetsAt).toISOString() })
});

// The pause a Rate limit asks of the run, its reset time in epoch seconds as a Pause keeps it.
export const rateLimitPause = (limit: RateLimit): Pause => ({
	why: limit.why,
	...(limit.resetsAt === undefined ? {} : { resetsAt: Math.ceil(limit.resetsAt / 1000) }),
	rateLimit: true
});

// What a Rate limit's pause owes a Feature once it ends: the Status note saying Paused, why, and `until`, when the run picks it up again, the Go back so the run builds it again, and working off. No comment, on any Tracker: a pause that ended by itself notifies no one.
export async function payRateLimit(
	deps: Pick<Deps, 'tracker' | 'say' | 'now' | 'issueStatus'>,
	feature: ItemId,
	pause: Pause,
	owed: PausedNote,
	until: string,
	note?: Note
): Promise<LetGoFailure[]> {
	return letGo(
		deps,
		{ id: feature },
		{
			signal: 'go',
			note: {
				state: 'paused',
				until,
				sentence: pausedSentence(pause.why),
				tickets: owed.tickets,
				pull: owed.pull === null ? null : { url: owed.pull },
				next: pausedStep(true),
				session: owed.session,
				...(owed.commit === undefined ? {} : { commit: owed.commit })
			}
		},
		note
	);
}

// The branch a Feature builds on: the one its Logbook says its last build was on, when that is its branch under the default prefix (a draft opened before factory.json's branchPrefix changed goes on there), else its branch under the repo's prefix.
export function featureBranch(
	logbook: Pick<Logbook, 'read'>,
	feature: Pick<Feature, 'id' | 'title'>,
	prefix: string = BRANCH_PREFIX
): string {
	const branch = branchFor(feature.id, feature.title, prefix);
	if (prefix === BRANCH_PREFIX) return branch;
	const before = branchFor(feature.id, feature.title, BRANCH_PREFIX);
	const last = (logbook.read(feature.id) ?? []).filter((e) => e.kind === 'buildStarted').at(-1);
	return last?.kind === 'buildStarted' && last.branch === before ? before : branch;
}

async function startFeature(
	deps: Deps,
	setup: Setup,
	feature: Feature,
	note: Note,
	where: Whereabouts,
	started?: Asked
): Promise<FeatureOutcome> {
	const { tracker } = deps;
	const { id } = feature;
	const branch = featureBranch(deps.logbook, feature, setup.branchPrefix);
	// a Go on a hand-back with a step still open is handed straight back, before anything is claimed or written that would start a build
	if (started === undefined) {
		const refused = await refuseGo(deps, setup, feature, branch, note);
		if (refused !== null) return refused;
	}
	deps.say(`${hash(id)} ${feature.title}: building on ${branch}`);
	beginRun(tracker, id);
	// the Feature's start, before anything else reads the clock
	const timed = buildingOf(feature, deps.now);
	const signals = signalsOf(tracker, feature.id, note);
	const chosen: ReturnType<typeof chooseWorkflow> =
		setup.refused === undefined
			? chooseWorkflow(setup, feature.body)
			: { kind: 'refused', why: setup.refused };
	const show = withWorkflow(timed, chosen);
	// a botPulls Source's Feature is built on the bot's branch, so the new versions are in it
	const base = baseOf(feature.body);
	const baseBranch = base !== null && 'branch' in base ? base.branch : setup.baseBranch;
	note({
		kind: 'buildStarted',
		by: started === undefined ? 'go' : 'feedback',
		...(started === undefined ? {} : { asked: started.asked }),
		branch,
		// the branch its own is cut from, which the Fleet shows beside the Build
		base: baseBranch,
		workflow: chosen.kind === 'workflow' ? chosen.name : null,
		...(chosen.kind === 'workflow' ? { steps: chosen.workflow.steps.map(shownStep) } : {}),
		// the Review's round limit as this run saw it, so its Logbook map says "of M" for this run and not for today's factory.json
		...(setup.review?.enabled === false
			? {}
			: { reviewFixRounds: setup.review?.fixRounds ?? DEFAULT_REVIEW_FIX_ROUNDS })
	});
	const standing = await tracker.standing(id);
	// an accepted Go ends the wait (docs/adr/0048), before working goes on: a run that dies here leaves the Feature with the Go and no working, so a later run builds it
	if (started === undefined) await endWait(signals, standing.signals);
	await signals.on('working');
	await signals.off('go');
	// ready belongs to a Ticket: one a triage put on a Lone issue or a Feature would sit beside the hand-back's Signal for good
	if (standing.signals.includes('ready')) await signals.off('ready');
	// a request for changes is no Go, and starts no round on a Feature with needs info, so only needs a person can be on
	if (started !== undefined && standing.signals.includes('human')) {
		await signals.off('human');
	}
	await markFeature(deps, feature.id, note);
	const settingUp = (tickets?: TicketProgress[]): Doing =>
		show({
			ticket: null,
			step: 'setup',
			round: null,
			rounds: null,
			session: null,
			...(tickets === undefined ? {} : { tickets })
		});
	deps.status.doing(settingUp());
	const tickets = await tracker.tickets(id);
	// a run that died could not take working off its Ticket; the claim does, before anything is built. A lone issue is its own Ticket, and its working is the Feature's, just added.
	for (const ticket of tickets) {
		if (ticket.id !== id && ticket.signals.includes('working')) {
			await signals.off('working', ticket.id);
		}
	}
	// a Feature Nightjar cannot build as it stands is out of reach: its Workflow, its Base or Repo line, its repo, or a Sweep, which is never built
	const unbuildable = (why: string) =>
		needsInfoStop(
			deps,
			{ feature, note, tickets, built: new Set() },
			why,
			'outOfReach',
			{ text: 'No Ticket was started.' },
			setup.signals
		);
	// a merged branch that cannot take its base in is out of reach too, with its own words and Next step
	const mergedClashStop = (why: string, pull: MergedPull, onto: string, tree: Worktree) =>
		needsInfoStop(
			deps,
			{ feature, note, tickets, built: new Set(), tree },
			why,
			'outOfReach',
			{ text: mergedClashDetail(pull, onto) },
			setup.signals,
			mergedClashStep(setup.signals)
		);
	if (chosen.kind === 'refused') {
		return unbuildable(
			setup.refused === undefined ? `its Workflow cannot be used: ${chosen.why}` : setup.refused
		);
	}
	const cannot = unbuildableWhy(feature);
	if (cannot !== null) return unbuildable(cannot);
	// what its Tickets wait on outside it, read before any worktree, setup, Preflight or Session: a Feature none of whose Tickets can be built yet is handed back now. That is a notice, not a hold: the Go is off, and the run does not take it again by itself (docs/adr/0007). A Feedback round's build answers its pull request whatever its Tickets wait on.
	const blocked = await blockingFeatures(tickets, tracker, deps.codeHost);
	// the Ticket contract, as `nightjar doctor FEATURE` checks it, is held here too, so nothing is spent on a Session bound to stop. A Feedback round's build has no Go: it hands back each Ticket that fails as it reaches it
	if (started === undefined) {
		const stop = claimStop(
			feature,
			tickets,
			Object.keys(setup.workflows ?? {}),
			(n) => tracker.reference(n).text
		);
		if (stop?.kind === 'waits') {
			return blockedStop(deps, { feature, note, tickets }, blocked, setup.signals);
		}
		if (stop?.kind === 'contract') {
			return contractStop(deps, { feature, note, tickets }, stop.faults, setup.signals);
		}
	}
	const tree = await deps.openWorktree(
		setup.root,
		setup.worktrees,
		branch,
		baseBranch,
		setup.env,
		(line) => deps.say(`${hash(id)}: ${line}`)
	);
	where.commit = () => noteCommit(tree);
	// whether the build put a guarded file back, as a commit no check has seen yet
	let undone = false;
	// what had merged before this build, so a merge it finds at its end is one a person made while it ran
	const mergedBefore = (await deps.codeHost.mergedPulls?.(tree.at.branch)) ?? [];
	// a Code host that lists no merged pull requests is asked at the end about the one open now
	const openBefore =
		deps.codeHost.mergedPulls === undefined ? await deps.codeHost.openPull(tree.at.branch) : null;
	// a worktree that keeps a Session the usage limit cut off stays as it stands until that Session goes on
	if ((await tree.cutNote()) === null) {
		const caught = await catchUpMerged(deps, tree, id, note, mergedBefore[0]);
		// a Go on a branch whose pull request merged, and which cannot take its base in, is handed back before any setup, Preflight or Session: the branch holds work the base has, and a Conflict fix cannot help
		if (started === undefined && caught?.end === 'conflicts') {
			return mergedClashStop(
				mergedClash(tree.at.base, 'catch-up'),
				caught.pull,
				tree.at.base,
				tree
			);
		}
		undone = await undoTripwires(deps, tree, id, note);
		// a build that a request for changes starts, with no Go, is a revisit pass: it merges no base (docs/adr/0034)
		if (started === undefined) {
			// only a branch whose merged work is still not taken in is handed back for a clashing Base merge: one caught up earlier, or rebuilt from the base, keeps its Conflict fix
			const pending = caught?.pending === true;
			const merged = await baseMerge(deps, tree, id, note, pending);
			if (caught !== null && pending && merged === 'conflicts') {
				return mergedClashStop(mergedClash(tree.at.base, 'merge'), caught.pull, tree.at.base, tree);
			}
		}
	}
	const built = await tree.built();
	where.now = () => ({
		place: SETUP,
		tickets: noteTickets(feature, tickets, built, null, undefined, blocked),
		session: null,
		pull: null
	});
	// the Tickets are planned once the branch says which are built
	deps.status.doing(settingUp(progress(tickets, built, null)));
	const picked =
		started === undefined
			? 'Nightjar picked this Feature up and is building it.'
			: 'Nightjar is building this Feature again, for a request for changes on its pull request.';
	await writeStatusNote(
		deps,
		feature,
		{
			state: 'building',
			// a Feature blocked partway says from the start where the build stops, and on what
			sentence: withStop(picked, blocked),
			tickets: noteTickets(feature, tickets, built, null, undefined, blocked),
			pull: null,
			next: null,
			session: null
		},
		note
	);
	const ran = await ensureSetUp(deps, setup, tree, id, note);
	if (ran !== null && !ran.ok) {
		const why = `the setup command \`${ran.command}\` ${ran.again === undefined ? 'failed' : 'could not run again'}`;
		// setup is the machine's: no Session ran, and the code is not to blame
		return needsInfoStop(
			deps,
			{ feature, note, tickets, built, tree },
			why,
			'machine',
			{
				text: `Nightjar ran it ${ran.again ? `again in the Feature's worktree, since ${ran.again}` : 'in the new worktree for this Feature'}, and no Ticket was started. This is the end of what it printed:`,
				output: ran.tail
			},
			setup.signals
		);
	}
	const workflow = chosen.kind === 'workflow' ? chosen : null;
	const atStart: AtStart = {
		merged: new Set(mergedBefore.map((m) => m.mergeCommit)),
		pull: openBefore,
		closed: standing.closed === true,
		head: await tree.head(),
		// read once the worktree has fetched the base branch
		fingerprint: await deps.fingerprint?.(workflow)
	};
	const run = new FeatureRun(
		deps,
		setup,
		feature,
		tree,
		tickets,
		built,
		workflow,
		show,
		blocked,
		undone,
		atStart,
		started
	);
	where.now = () => run.whereabouts();
	return run.build();
}

// A Go on a Feature whose last hand-back still has a step a person has not done (`settledSteps`, docs/adr/0066) starts no build: the Logbook records it, the Status note ticks what is done, and the Feature gets needs a person back, the Go off, with a comment that names the open steps and links the page. No Session runs, so nothing is spent. Null when the Go may build: no such step, or no open pull request left for the steps to be about, as once a person merged it.
async function refuseGo(
	deps: Deps,
	setup: Setup,
	feature: Feature,
	branch: string,
	note: Note
): Promise<FeatureOutcome | null> {
	const { tracker, codeHost } = deps;
	const { id } = feature;
	const entries = deps.logbook.read(id) ?? [];
	const handed = handedSteps(entries);
	if (handed === null) return null;
	const pull = await codeHost.openPull(branch);
	if (pull === null) return null;
	const tickets = await tracker.tickets(id);
	let picks: Promise<ReadonlySet<string>> | undefined;
	const picked = () =>
		(picks ??= (async () =>
			new Set(
				((await codeHost.questions?.(pull)) ?? []).flatMap((q) =>
					q.pick === undefined ? [] : [q.id]
				)
			))());
	const texts = [feature.body, ...tickets.map((t) => t.body)];
	const base = baseOf(feature.body);
	// opened only when the calls and picks leave a step open, and then it says what a person pushed since
	let tree: Worktree | undefined;
	const open = async () =>
		(tree ??= await deps.openWorktree(
			setup.root,
			setup.worktrees,
			branch,
			base !== null && 'branch' in base ? base.branch : setup.baseBranch,
			setup.env,
			(line) => deps.say(`${hash(id)}: ${line}`)
		));
	const { waiting: left, done } = await settledSteps(handed, {
		picked,
		named: (file) => texts.some((text) => namesFile(text, file)),
		branch: async () => {
			const at = await open();
			const { changed } = await at.branchChanges();
			const since = handed.head === undefined ? [] : await at.filesSince(handed.head);
			return {
				changed,
				since: new Set(since),
				contentAt: (commit, file, side) => at.contentAt(commit, file, side)
			};
		}
	});
	if (left.length === 0) return null;
	const names = left.map((step) => stepName(step, handed.open));
	deps.say(`${hash(id)}: Go handed back, nothing built: still open: ${names.join(', ')}`);
	note({ kind: 'goRefused', steps: names });
	// the note is what a person reads of the steps, so it ticks what they did; a Tracker that refuses the edit does not stop the hand-back
	try {
		await tickSteps({ tracker, feature: id, entries, picked, learned: done });
	} catch (fault) {
		if (fault instanceof RateLimit) throw fault;
		deps.say(`${hash(id)}: could not tick the Status note: ${why(fault)}`);
	}
	await mirrorStanding(deps, id, 'waiting', note);
	// a Review's question and a Tripwire, the only steps that wait, both hand back with needs a person
	await letGo(
		deps,
		feature,
		{
			signal: 'human',
			note: null,
			comment: goRefusedCommentText({
				...(tracker.owner === undefined ? {} : { mention: tracker.owner }),
				steps: left.map((step, i) => ({
					title: names[i] ?? '',
					why: stepWhy(step, handed.open)
				})),
				page: pageOf(id),
				pull: pull.url,
				next: goRefusedStep(setup.signals),
				logbook: { feature: id, session: null }
			})
		},
		note
	);
	const built = (await tree?.built()) ?? new Set<ItemId>();
	return { kind: 'nothing', waiting: waiting(tickets, built) };
}

// A person pressed Undo it on a Tripwire on the Feature page (docs/adr/0066): before setup, the Preflight or any Ticket, the build puts each file they asked to undo back as its base has it, as one commit of its own, and the Logbook says the undo landed, which settles the call. The push after the build's Tickets takes the commit to the draft. Returns whether it made a commit, which the build checks when no Ticket is left to do so.
async function undoTripwires(
	deps: Pick<Deps, 'logbook' | 'say'>,
	tree: Pick<Worktree, 'at' | 'undoFiles'>,
	feature: ItemId,
	note: Note
): Promise<boolean> {
	const { undo } = calledOnBranch(deps.logbook.read(feature) ?? [], tree.at.branch);
	if (undo.length === 0) return false;
	const commit = await tree.undoFiles(undo);
	deps.say(
		`${hash(feature)}: ${commit === null ? 'nothing to undo in' : `undid the change to`} ${undo.join(', ')}${commit === null ? ', which already stood as the base has it' : `, as asked on the Feature page (${commit})`}`
	);
	for (const file of undo)
		note({ kind: 'tripwireUndone', file, ...(commit === null ? {} : { commit }) });
	return commit !== null;
}

// A person merged the branch's pull request, and the Feature still has Tickets to build: the base that holds the merge is taken in first, so the next draft holds only the new work and merging the base later clashes with nothing the branch already holds.
// `merged` is the branch's newest merged pull request. Returns what the catch-up came to, whether the branch's merged work is still not taken in (`pending`), and the merged pull request, or null when the branch has no merged pull request, where it writes no entry.
async function catchUpMerged(
	deps: Pick<Deps, 'say'>,
	tree: Pick<Worktree, 'at' | 'catchUpMerged'>,
	id: ItemId,
	note: Note,
	merged: MergedPull | undefined
): Promise<(CatchUpResult & { readonly pull: MergedPull }) | null> {
	if (merged === undefined) return null;
	const { end: got, pending } = await tree.catchUpMerged(merged);
	note({ kind: 'catchUp', end: got, base: tree.at.base });
	if (got === 'merged') {
		deps.say(`${hash(id)}: took in ${tree.at.base}, which holds the branch's merged pull request`);
	} else if (got === 'conflicts') {
		deps.say(
			`${hash(id)}: the branch's merged pull request is in ${tree.at.base}, and what the branch did since clashes with it`
		);
	} else {
		deps.say(
			`${hash(id)}: the branch's merged pull request needed no catch-up into ${tree.at.base}`
		);
	}
	return { end: got, pending, pull: merged };
}

// The comment's words for a Go handed back over a merged branch that cannot take its base in: the merged pull request, linked and dated when the Code host says so, what holds of the branch, and that nothing was built or spent.
function mergedClashDetail(pull: MergedPull, base: string): string {
	const date = pull.mergedAt === undefined ? '' : ` on ${pull.mergedAt.slice(0, 10)}`;
	const merged =
		pull.url === undefined
			? `This Feature's pull request merged into ${base}${date}.`
			: `This Feature's pull request merged into ${base}${date}: ${pull.url}`;
	return `${merged}\n\nThe branch holds work ${base} already has, and it cannot be brought up to date without a clash, so building on it would repeat that work on old code. Nightjar built nothing and spent nothing: no Session ran.`;
}

// Why a Go on a branch whose pull request merged is handed back: the branch cannot take its base in, so what it holds of the merged work would be built again on old code.
function mergedClash(base: string, step: 'catch-up' | 'merge'): string {
	return step === 'catch-up'
		? `the branch's pull request merged into ${base}, and what the branch did since clashes with it, so the branch cannot be brought up to date`
		: `the branch's pull request merged into ${base}, and merging ${base} into the branch would conflict, so the branch cannot be brought up to date`;
}

// The Base merge (docs/adr/0034): a branch that is behind its base takes the base in before its first Ticket, so no Ticket is built, checked or reviewed over code the base has since replaced. A clean merge is one commit that goes out with the run's next push, and setup runs again after it when a file it installs from changed. A merge that would conflict is undone and the run builds on the branch as it stood: the conflict is the Conflict fix's, unless the branch's pull request merged and its merged work is still not taken in, which the caller hands back. No check runs for it alone. Returns what the merge came to.
async function baseMerge(
	deps: Pick<Deps, 'say'>,
	tree: Pick<Worktree, 'at' | 'baseMerge'>,
	id: ItemId,
	note: Note,
	handBack: boolean
): Promise<BaseMerge> {
	const got = await tree.baseMerge();
	if (got === 'none') return got;
	const base = tree.at.base;
	note(
		got === 'merged'
			? { kind: 'baseMerge', end: 'merged', base }
			: handBack
				? { kind: 'baseMerge', end: 'undone', base, handedBack: true }
				: { kind: 'baseMerge', end: 'undone', base }
	);
	const goes = handBack
		? "; the branch's pull request merged and its work is not taken in, so the Go is handed back"
		: '; it goes on as it was, and a Conflict fix takes the conflict';
	deps.say(
		got === 'merged'
			? `${hash(id)}: merged ${base} into the branch, which was behind it`
			: `${hash(id)}: merging ${base} into the branch would conflict${goes}`
	);
	return got;
}

// Why setup runs again in a worktree it ran in before: the whole reason, which the comment on a failure gives, and the short one the line said gives.
const SETUP_AGAIN: Record<'lost' | 'stale', { readonly why: string; readonly short: string }> = {
	lost: { why: 'what the last setup left there was gone', short: 'its result was gone' },
	stale: {
		why: 'a lock file, `.nvmrc` or `mise.toml` had changed after it last ran',
		short: 'a file it installs from changed'
	}
};

// Runs the repo's `setup` outside the sandbox when the worktree was never set up, when what a run before set up is gone (a reused worktree whose `node_modules` was removed), or when a file it installs from changed since (a merge of the base that bumped a lock file; the check would run over the old install, and no fix round in the sandbox can install), and notes that it ran. Nothing when no setup is configured or its result is still there. A failure is the setup's own, not the code's: the caller stops before any Session or check, so no fix round is spent. `again` says what was gone, when this is a rerun.
export async function ensureSetUp(
	deps: Pick<Deps, 'say' | 'runSetup'>,
	setup: Pick<Setup, 'setupCommand' | 'env' | 'portEnv'>,
	tree: Pick<Worktree, 'at' | 'setupStatus' | 'markSetUp'>,
	id: ItemId,
	note: Note
): Promise<{ ok: boolean; command: string; tail: string; again?: string } | null> {
	const command = setup.setupCommand;
	if (command === undefined) return null;
	const status = await tree.setupStatus();
	if (status === 'done') return null;
	const rerun = status === 'fresh' ? undefined : SETUP_AGAIN[status];
	const again = rerun?.why;
	deps.say(
		`${hash(id)}: setup: ${command}${rerun === undefined ? '' : ` (again: ${rerun.short})`}`
	);
	const got = await deps.runSetup(command, tree.at.folder, envOf(setup));
	note({ kind: 'setup', command, ok: got.ok });
	if (got.ok) await tree.markSetUp();
	return { ok: got.ok, command, tail: got.tail, ...(again === undefined ? {} : { again }) };
}

// A Feature stopped before it built anything, with the reason and its Cause on it; a later Go builds it again. `detail` says in plain words what the reason means; `output` is what a failed command printed, which the comment quotes the end of, since no pull request holds it yet.
async function needsInfoStop(
	deps: Deps,
	of: {
		readonly feature: Feature;
		readonly note: Note;
		readonly tickets: readonly Ticket[];
		readonly built: ReadonlySet<ItemId>;
		// left out on a stop before the worktree is opened, whose Status note names no commit
		readonly tree?: Worktree;
	},
	why: string,
	cause: Cause,
	detail: { readonly text: string; readonly output?: string },
	names: SignalNames,
	step?: NextStep
): Promise<FeatureOutcome> {
	const { feature, note, tickets, built, tree } = of;
	const id = feature.id;
	const next = step ?? featureStopStep(names);
	deps.status.happened({ kind: 'needs-info', feature: id, ticket: null, why, next, cause });
	note({ kind: 'handed', to: 'needsInfo', why, cause });
	const commit = tree === undefined ? undefined : await noteCommit(tree);
	const asking: Asking = {
		ask: {
			sentence: `Nightjar built nothing: ${why}.`,
			cause: detail.text,
			...(detail.output === undefined ? {} : { output: detail.output }),
			next
		},
		cause,
		tickets: noteTickets(feature, tickets, built),
		session: null,
		...(commit === undefined ? {} : { commit })
	};
	await letGo(deps, feature, handedEnd(deps.tracker, id, 'needsInfo', asking), note);
	return { kind: 'nothing', waiting: waiting(tickets, built) };
}

// A Building sentence of a Feature with Tickets that wait on Blocking Features, with where the build stops and on what; as it was when none waits.
function withStop(sentence: string, blocked: readonly BlockedTicket[]): string {
	const stop = blockingStop(blocked, hash);
	if (stop === null) return sentence;
	// a Ticket's Building sentence ends on its title, with no full stop
	return `${sentence}${/[.!?]$/.test(sentence) ? '' : '.'} ${stop}`;
}

// The reason a hand-back records of Tickets that wait on Blocking Features, naming each once.
const blockedWhy = (blocked: readonly BlockedTicket[]): string => {
	const ids = blockingIds(blocked).map(hash);
	return `its Tickets wait on ${ids.length === 1 ? 'another Feature' : 'other Features'}: ${ids.join(', ')}`;
};

// A Feature every open Ticket of which waits on a Blocking Feature, handed back as soon as the run took it: no worktree, setup, Preflight or Session. Needs info, as any Feature that built nothing; the headline names each Blocking Feature and where it stands, the comment each waiting Ticket's line, and the status and the Logbook record their ids, so the page tells this hand-back from others. The Go stays off: a person gives it again once the Blocking Features moved (docs/adr/0007).
async function blockedStop(
	deps: Deps,
	of: { readonly feature: Feature; readonly note: Note; readonly tickets: readonly Ticket[] },
	blocked: readonly BlockedTicket[],
	names: SignalNames
): Promise<FeatureOutcome> {
	const { feature, note, tickets } = of;
	const id = feature.id;
	const built = new Set<ItemId>();
	const left = waiting(tickets, built);
	const next = blockedStep(names, blockingSteps(blocked, hash));
	const why = blockedWhy(blocked);
	// the Cause a Feature that built nothing with Tickets waiting has always had
	const cause: Cause = 'question';
	const blocking = blockingIds(blocked);
	deps.status.happened({
		kind: 'needs-info',
		feature: id,
		ticket: null,
		why,
		next,
		cause,
		blocking
	});
	note({ kind: 'handed', to: 'needsInfo', why, cause, blocking });
	const asking: Asking = {
		ask: {
			sentence: blockingHeadline(blocked, hash) ?? 'Nightjar built nothing for this Feature.',
			cause: `Nightjar built nothing and started no Session: no Ticket of this Feature can be built until another Feature moves. It did not keep the Go, so it will not take this Feature again by itself.\n\n${waitingList(left, hash, blocked)}`,
			next
		},
		cause,
		tickets: noteTickets(feature, tickets, built, null, undefined, blocked),
		session: null
	};
	await letGo(deps, feature, handedEnd(deps.tracker, id, 'needsInfo', asking), note);
	return { kind: 'nothing', waiting: left };
}

// A Feature that fails the Ticket contract as the run takes it (`claimStop` in src/claim.ts), handed back with needs info and nothing spent: its comment and Status note open with the faults, and the Logbook records them. Its Tickets keep their Signals.
async function contractStop(
	deps: Deps,
	of: { readonly feature: Feature; readonly note: Note; readonly tickets: readonly Ticket[] },
	faults: readonly string[],
	names: SignalNames
): Promise<FeatureOutcome> {
	const { feature, note, tickets } = of;
	const id = feature.id;
	const lone = feature.lone === true;
	const built = new Set<ItemId>();
	const next = lone ? loneContractStep(names) : featureContractStep(names);
	const why = `it fails the Ticket contract: ${faults.join(' ')}`;
	const cause: Cause = 'contract';
	deps.status.happened({ kind: 'needs-info', feature: id, ticket: null, why, next, cause });
	note({ kind: 'handed', to: 'needsInfo', why, cause });
	const asking: Asking = {
		ask: {
			sentence: `Nightjar built nothing: this ${lone ? 'issue' : 'Feature'} does not meet the Ticket contract.`,
			cause: faults.map((f) => `- ${f}`).join('\n'),
			next
		},
		cause,
		faults,
		tickets: noteTickets(feature, tickets, built),
		session: null
	};
	await letGo(deps, feature, handedEnd(deps.tracker, id, 'needsInfo', asking), note);
	return { kind: 'nothing', waiting: waiting(tickets, built) };
}

// What a comment that needs a person says, before it names the Logbook.
type Ask = Omit<WaitingComment, 'logbook'>;

// A comment, and the web address the Tracker gives it, when it gives one.
async function postComment(
	tracker: Tracker,
	to: ItemId,
	body: string
): Promise<string | undefined> {
	const link = await tracker.comment(to, body);
	return typeof link === 'string' ? link : undefined;
}

// The new comment that tells a person they are needed. It is a comment, not an edit, so it notifies them, and it stands on its own: the headline, the cause, the Next step and where the Logbook is, the Feature's.
// With a Nightjar App acting for an owner (`Tracker.owner`, passed as `owner`), it opens with an @mention of them, as GitHub notifies a person of another login's mention and never of their own act (docs/adr/0051).
const askText = (
	feature: ItemId,
	ask: Ask,
	session: string | null,
	cause: Cause,
	owner?: string
): string =>
	waitingCommentText(
		{
			...ask,
			...(owner === undefined ? {} : { mention: owner }),
			logbook: { feature, session }
		},
		cause
	);

// The comment that asks, posted on `to`, the Feature or the Ticket it goes on.
function postAsk(
	tracker: Tracker,
	o: {
		readonly to: ItemId;
		readonly feature: ItemId;
		readonly ask: Ask;
		readonly cause: Cause;
		readonly session: string | null;
	}
): Promise<string | undefined> {
	return postComment(tracker, o.to, askText(o.feature, o.ask, o.session, o.cause, tracker.owner));
}

// What a Feature that needs a person is told, its Cause, and the Tickets and Session its Status note shows.
interface Asking {
	readonly ask: Ask;
	readonly cause: Cause;
	readonly tickets: readonly NoteTicket[];
	readonly session: string | null;
	// what a Lone issue, or a Feature as a run takes it, lacks against the Ticket contract, which its note lists under the Cause
	readonly faults?: readonly string[];
	// the Hand-back steps its note lists, when there is more than one
	readonly steps?: readonly NoteStep[];
	// the commit its note names, as `StatusNote.commit`
	readonly commit?: string;
}

// The Status note of a Feature that needs a person: Waiting on you, with the same sentence and Next step as the comment that asked, its Cause and the commit it was written for.
const waitingNote = ({
	ask,
	cause,
	tickets,
	session,
	faults,
	steps,
	commit
}: Asking): NoteWrite => ({
	state: 'waiting',
	...(commit === undefined ? {} : { commit }),
	sentence: ask.sentence,
	cause,
	...(faults === undefined ? {} : { faults }),
	...(steps === undefined ? {} : { steps }),
	tickets,
	pull:
		ask.pull === undefined
			? null
			: { url: ask.pull.url, ...(ask.pull.yourMove === true ? { yourMove: true } : {}) },
	next: ask.next.length > 0 ? ask.next : null,
	session
});

// A run handing a Feature to a person: the Status note saying Waiting on you, the Signal, and a new comment that notifies them, then working off.
export const handedEnd = (
	tracker: Pick<Tracker, 'owner'>,
	feature: ItemId,
	signal: 'needsInfo' | 'human',
	o: Asking
): FeatureEnd => ({
	signal,
	note: waitingNote(o),
	comment: askText(feature, o.ask, o.session, o.cause, tracker.owner)
});

// A Feature that needs a person, with no run on it: a new comment that notifies them, and its Status note saying Waiting on you.
export async function askAPerson(
	deps: Pick<Deps, 'tracker' | 'say' | 'now' | 'issueStatus'>,
	feature: Pick<Feature, 'id'>,
	o: Asking,
	note?: Note
): Promise<void> {
	const { ask, cause, session } = o;
	await postAsk(deps.tracker, { to: feature.id, feature: feature.id, ask, cause, session });
	await writeStatusNote(deps, feature, waitingNote(o), note);
}

// The end a run leaves a Feature on: `signal` the Signal it carries then, null for none; `note` what its Status note says, null to leave the note as it is; `comment` a new comment, which notifies a person.
export interface FeatureEnd {
	readonly signal: 'go' | 'needsInfo' | 'human' | null;
	readonly note: NoteWrite | null;
	readonly comment?: string;
}

// A write letting go of a Feature could not make, and why.
export interface LetGoFailure {
	readonly what: OwedWrite;
	readonly why: string;
}

// What a write is called when the run owes it.
const OWED_NAMES: Record<OwedWrite, string> = {
	note: 'Status note',
	signal: 'Signal',
	comment: 'comment',
	working: 'working Signal off'
};

// The terminal's word that a write is still owed.
const saidOwed = (deps: Pick<Deps, 'say'>, feature: ItemId, { what, why: reason }: LetGoFailure) =>
	deps.say(`${hash(feature)}: owes its ${OWED_NAMES[what]}: ${reason}`);

// What it takes to make an owed write again, from the end that was being written.
function owedPayload(what: OwedWrite, end: FeatureEnd) {
	if (what === 'note' && end.note !== null) return { note: end.note };
	if (what === 'signal' && end.signal !== null) return { signal: end.signal };
	if (what === 'comment' && end.comment !== undefined) return { comment: end.comment };
	return {};
}

// Every path that ends a run on a Feature lets go through here, and no other code takes the Feature's working Signal off. In this order: the Status note, the Signal it ends on (and the Go off when that Signal hands it to a person), the comment, and working last, so a run that dies partway leaves working on, which shows. A write the Tracker refuses is never thrown and never silent: the terminal says the run owes it, `note` writes it to the Feature's Logbook as `owed` with what is needed to make it again (the run makes it on its next tick, `payOwedWrites`), and the others are still made; working stays on after one. A Rate limit is thrown, for the run to pause on: working stays on until the end of the pause lets go; with `owesRateLimit`, it is owed as a refusal is, with every write after it. `note`, when given, also writes each Signal to the Feature's Logbook.
export async function letGo(
	deps: Pick<Deps, 'tracker' | 'say' | 'now' | 'issueStatus'>,
	feature: Pick<Feature, 'id'>,
	end: FeatureEnd,
	note?: Note,
	o: LetGoOptions = {}
): Promise<LetGoFailure[]> {
	const failures = await makeEnd(deps, feature, end, note, o);
	for (const failure of failures) saidOwed(deps, feature.id, failure);
	recordOwed(deps, feature, failures, end, note);
	return failures;
}

// Writes each refused write to the Feature's Logbook as `owed`, once, with what makes it again; `already` names the writes an earlier `owed` entry still holds, which stay as they are.
function recordOwed(
	deps: Pick<Deps, 'say'>,
	feature: Pick<Feature, 'id'>,
	failures: readonly LetGoFailure[],
	end: FeatureEnd,
	note: Note | undefined,
	already: readonly OwedWrite[] = []
): void {
	if (note === undefined) return;
	for (const failure of failures) {
		// a write that failed twice is owed once
		if (failures.find((f) => f.what === failure.what) !== failure) continue;
		if (already.includes(failure.what)) continue;
		try {
			note({
				kind: 'owed',
				what: failure.what,
				why: failure.why,
				...owedPayload(failure.what, end)
			});
		} catch (fault) {
			deps.say(
				`${hash(feature.id)}: could not record that it owes its ${OWED_NAMES[failure.what]}: ${why(fault)}`
			);
		}
	}
}

// The writes a Feature is owed, made again in the order letting go makes them, working last and only once every one before it landed. A write that lands is written to the Logbook as `paid`; one the Tracker refuses again stays owed, and one it refuses for the first time here is written as `owed`; the terminal says so of each. A Rate limit is thrown, as `letGo` throws it.
export async function payOwedWrites(
	deps: Pick<Deps, 'tracker' | 'say' | 'now' | 'issueStatus'>,
	feature: Pick<Feature, 'id'>,
	owed: Owed,
	note?: Note
): Promise<LetGoFailure[]> {
	const end: FeatureEnd = {
		signal: owed.signal ?? null,
		note: owed.note ?? null,
		...(owed.comment === undefined ? {} : { comment: owed.comment })
	};
	const failures = await makeEnd(deps, feature, end, note);
	for (const failure of failures) saidOwed(deps, feature.id, failure);
	// a write refused for the first time here, working once the rest landed, is owed from now on
	recordOwed(deps, feature, failures, end, note, owed.whats);
	for (const what of owed.whats) {
		if (!failures.some((f) => f.what === what)) note?.({ kind: 'paid', what });
	}
	return failures;
}

// How letting go treats a Rate limit: `owesRateLimit` makes it, and every write after it, owed instead of thrown, for a path with no pause to hand the writes to.
export interface LetGoOptions {
	readonly owesRateLimit?: boolean;
}

// The writes of an end, in order, and the ones the Tracker refused. The Standing is mirrored right after the note, from the note's state, and is never owed. With `owesRateLimit`, a Rate limit refuses its write and every one after it, which are not tried while it holds.
async function makeEnd(
	deps: Pick<Deps, 'tracker' | 'say' | 'now' | 'issueStatus'>,
	feature: Pick<Feature, 'id'>,
	end: FeatureEnd,
	note?: Note,
	o: LetGoOptions = {}
): Promise<LetGoFailure[]> {
	const { tracker } = deps;
	const { id } = feature;
	const failures: LetGoFailure[] = [];
	let limited: string | null = null;
	const failed = (what: OwedWrite, reason: string) => {
		failures.push({ what, why: reason });
	};
	const made = async (what: OwedWrite, write: () => Promise<unknown>) => {
		if (limited !== null) {
			failed(what, limited);
			return false;
		}
		try {
			await write();
			return true;
		} catch (fault) {
			if (fault instanceof RateLimit) {
				if (o.owesRateLimit !== true) throw fault;
				limited = why(fault);
			}
			failed(what, why(fault));
			return false;
		}
	};
	const set = async (what: 'signal' | 'working', signal: Signal, on: boolean) => {
		const write = () => (on ? tracker.addSignal(id, signal) : tracker.removeSignal(id, signal));
		if (await made(what, write)) note?.({ kind: 'signal', signal, on });
	};
	// a note refused on a Rate limit is owed, and paying it mirrors its state then
	const mirror = async (state: NoteState | undefined) => {
		if (limited === null) limited = await mirrorStanding(deps, id, state, note, o);
	};
	if (end.note !== null) {
		const { note: text } = end;
		await made('note', async () => {
			const refused = await tryStatusNote(deps, feature, text);
			if (refused !== null) throw new Error(refused);
		});
		await mirror(text.state);
	}
	const { signal, comment } = end;
	if (signal !== null) {
		await set('signal', signal, true);
		// a build took the Go off when it claimed the Feature, so this one is kept out of the Logbook
		if (signal !== 'go') await made('signal', () => tracker.removeSignal(id, 'go'));
	}
	if (comment !== undefined) await made('comment', () => tracker.comment(id, comment));
	if (failures.length === 0) await set('working', 'working', false);
	return failures;
}

// The Features whose build has begun and whose Status note has not been written since, by Tracker: the next write moves the note's headline under Earlier runs, and the writes after it do not.
const newRuns = new WeakMap<Tracker, Set<ItemId>>();

// The Standing this process last tried to mirror for each Feature, by Tracker: the same one is not tried again, so each Building note of a run writes the status once, a refusal is said once, and a status a person set stays until the next change.
const mirrored = new WeakMap<Tracker, Map<ItemId, MirroredStanding>>();

function beginRun(tracker: Tracker, feature: ItemId): void {
	const begun = newRuns.get(tracker) ?? new Set<ItemId>();
	begun.add(feature);
	newRuns.set(tracker, begun);
	// a claim is a change of Standing, so it is written whatever was mirrored before: a status a person set since stays only until then
	mirrored.get(tracker)?.delete(feature);
}

// The Standing each Status note state is mirrored as (docs/adr/0043): a pause puts the Go back, so it is the Queue's, and a Stop waits on the person. null for a state never mirrored: the Shelf is the person's, and Merged is the merge's, which closes the item.
const MIRRORED: Record<NoteState, MirroredStanding | null> = {
	shelf: null,
	queue: 'queue',
	building: 'building',
	waiting: 'waiting',
	paused: 'queue',
	pull: 'pull',
	merged: null,
	stopped: 'waiting'
};

// The Feature's Standing, from the state its Status note was just written with, written to the Tracker's own status when factory.json's `issueStatus` is on and the Tracker has `mirrorStanding`; nothing when it says what the last write said. It is a mirror for people: nothing reads it, so a refusal is said and written to the Logbook, and the build goes on, never owed. A Rate limit is thrown, so the run pauses; with `owesRateLimit` it is refused as any other refusal is instead, and its reason given back, so the writes after it are owed.
async function mirrorStanding(
	deps: Pick<Deps, 'tracker' | 'say' | 'issueStatus'>,
	feature: ItemId,
	state: NoteState | undefined,
	note?: Note,
	o: LetGoOptions = {}
): Promise<string | null> {
	const { tracker } = deps;
	if (deps.issueStatus !== true || tracker.mirrorStanding === undefined || state === undefined)
		return null;
	const standing = MIRRORED[state];
	if (standing === null) return null;
	return mirrorTo(deps, feature, standing, note, o);
}

// The Standing of an item (a Feature, or one of its Tickets), written as `mirrorStanding` above does: the same on/off, the same once for each change, the same refusal said and recorded. A Rate limit that is thrown leaves the Standing untried, so it is written after the pause.
async function mirrorTo(
	deps: Pick<Deps, 'tracker' | 'say' | 'issueStatus'>,
	item: ItemId,
	standing: MirroredStanding,
	note?: Note,
	o: LetGoOptions = {}
): Promise<string | null> {
	const { tracker } = deps;
	if (deps.issueStatus !== true || tracker.mirrorStanding === undefined) return null;
	const last = mirrored.get(tracker) ?? new Map<ItemId, MirroredStanding>();
	mirrored.set(tracker, last);
	if (last.get(item) === standing) return null;
	// kept tried, not written: a refused Standing is tried again at the next change, not at each note that says it again
	last.set(item, standing);
	try {
		await tracker.mirrorStanding(item, standing);
		return null;
	} catch (fault) {
		const limit = fault instanceof RateLimit;
		if (limit && o.owesRateLimit !== true) {
			last.delete(item);
			throw fault;
		}
		const reason = why(fault);
		deps.say(
			`${hash(item)}: could not write its status, ${STATE_WORDS[standing]}, to the Tracker: ${reason}`
		);
		try {
			note?.({ kind: 'mirrorFailed', standing, why: reason });
		} catch (error) {
			deps.say(`${hash(item)}: could not record the refused status: ${why(error)}`);
		}
		return limit ? reason : null;
	}
}

// The Standing of a Feature, written when the run first lists it in its Queue (docs/adr/0043): no build runs when a person gives the Go, so nothing else says it. A Tracker with no `mirrorStanding`, or `issueStatus` off, makes no call. A refusal is said and recorded, and the run goes on; a Rate limit is thrown, so the run pauses and the Standing is written after it. The caller keeps which Features it has written for: the queue holds that to once for each run.
export async function mirrorQueued(
	deps: Pick<Deps, 'tracker' | 'say' | 'issueStatus'>,
	feature: ItemId,
	note?: Note
): Promise<void> {
	await mirrorTo(deps, feature, 'queue', note);
}

// What a Status note is written with: the Logbook line names `session`, and the history and time are the write's own.
export type NoteWrite = Omit<StatusNote, 'logbook' | 'earlier' | 'at'> & {
	readonly session: string | null;
};

// The Feature's Status note, on a Tracker that keeps one; a Tracker without `statusNote` gets no word of a quiet update, as before it. A note that cannot be written is said, and the build goes on: it notifies no one, so nothing waits on it. Its state is then mirrored to the Tracker's own status (`mirrorStanding`), written or not; `logged`, when given, records a refused mirror in the Feature's Logbook.
export async function writeStatusNote(
	deps: Pick<Deps, 'tracker' | 'say' | 'now' | 'zone' | 'issueStatus'>,
	feature: Pick<Feature, 'id'>,
	note: NoteWrite,
	logged?: Note
): Promise<void> {
	const refused = await tryStatusNote(deps, feature, note);
	if (refused !== null)
		deps.say(`${hash(feature.id)}: could not write its Status note: ${refused}`);
	await mirrorStanding(deps, feature.id, note.state, logged);
}

// The Merged Status note of a Feature whose pull request a person merged (docs/adr/0048): it links the pull request, keeps `tickets`, and says nothing is left to do; the headline it replaces moves under Earlier runs, as a new run's does. Null once written, or on a Tracker that keeps no note; else why the Tracker refused it. A Rate limit is thrown.
export function writeMergedNote(
	deps: Pick<Deps, 'tracker' | 'now' | 'zone'>,
	feature: Pick<Feature, 'id'>,
	merged: {
		readonly url: string;
		readonly mergedAt: string;
		readonly tickets: readonly NoteTicket[];
	}
): Promise<string | null> {
	beginRun(deps.tracker, feature.id);
	return tryStatusNote(deps, feature, {
		state: 'merged',
		sentence: mergedSentence(merged.mergedAt),
		tickets: merged.tickets,
		pull: { url: merged.url },
		next: mergedStep(),
		session: null
	});
}

// The Status note written, or why the Tracker refused it; null too on a Tracker that keeps none. A Rate limit is thrown: the run pauses on it, and writes the note once the limit lifts.
async function tryStatusNote(
	deps: Pick<Deps, 'tracker' | 'now' | 'zone'>,
	feature: Pick<Feature, 'id'>,
	note: NoteWrite
): Promise<string | null> {
	const { tracker } = deps;
	if (tracker.statusNote === undefined) return null;
	const { session, ...rest } = note;
	const at = deps.now().toISOString();
	const beginning = newRuns.get(tracker)?.has(feature.id) === true;
	try {
		// the history is the note's own: what it holds now stays, and a new run adds the headline it replaces; a Nightjar App carries over the owner's note from before it into its own (docs/adr/0051)
		const found = statusNoteOf(
			await tracker.comments(feature.id),
			await tracker.me(),
			tracker.owner
		);
		const read = found === undefined ? null : readStatusNote(found.body, at);
		const earlier = [...(read?.earlier ?? [])];
		const current = read?.current ?? null;
		if (beginning && current !== null && current.sentence !== NOT_BUILT) earlier.push(current);
		await tracker.statusNote(
			feature.id,
			statusNoteText({ ...rest, earlier, at, logbook: { feature: feature.id, session } }, deps.zone)
		);
		if (beginning) newRuns.get(tracker)?.delete(feature.id);
		return null;
	} catch (fault) {
		if (fault instanceof RateLimit) throw fault;
		return why(fault);
	}
}

// A Lone issue is its own Ticket, so its note lists none. The others are listed in Build order, `current` the one being built.
// `links` are the comments that handed Tickets back, by Ticket; a Ticket still waiting links its comment.
// `blocked`, what the Blocking Features reader found of them, names the Blocking Feature of a Ticket that waits outside the Feature, as the comment's waiting line does.
export const noteTickets = (
	feature: Feature,
	tickets: readonly Ticket[],
	built: ReadonlySet<ItemId>,
	current: ItemId | null = null,
	links: ReadonlyMap<ItemId, string> = new Map(),
	blocked: readonly BlockedTicket[] = []
): NoteTicket[] =>
	feature.lone === true
		? []
		: progress(buildOrder(tickets), built, current).map((t) => {
				const handBack = t.state === 'waiting' ? links.get(t.id) : undefined;
				const waits = blocked.find(
					(b) => b.ticket.id === t.id && b.state !== null && t.why === `blocked by #${b.blocker}`
				);
				const said =
					waits === undefined ? t : { ...t, why: `${t.why ?? ''}${blockingLine(waits, hash)}` };
				return handBack === undefined ? said : { ...said, handBack };
			});

// The Signal calls on a Feature and its Tickets, each written to the Feature's Logbook once the Tracker has it; with `ticket`, the Signal is that Ticket's. Working put on the Feature names this process, which a later run asks to tell a run still going from one that ended without an outcome (`strandedOf`).
interface FeatureSignals {
	on(signal: Signal, ticket?: ItemId): Promise<void>;
	off(signal: Signal, ticket?: ItemId): Promise<void>;
}

function signalsOf(tracker: Tracker, feature: ItemId, note: Note): FeatureSignals {
	const set = async (signal: Signal, on: boolean, ticket?: ItemId) => {
		const item = ticket ?? feature;
		await (on ? tracker.addSignal(item, signal) : tracker.removeSignal(item, signal));
		const taken = on && signal === 'working' && ticket === undefined;
		note({
			kind: 'signal',
			signal,
			on,
			...(taken ? { pid: process.pid } : {}),
			...(ticket === undefined ? {} : { ticket })
		});
	};
	return {
		on: (signal, ticket) => set(signal, true, ticket),
		off: (signal, ticket) => set(signal, false, ticket)
	};
}

// The Feature's wait on a person is over: needs info and needs a person come off it, where `carried`, the Signals it has, holds them.
async function endWait(signals: FeatureSignals, carried: readonly Signal[]): Promise<void> {
	for (const signal of ['needsInfo', 'human'] as const) {
		if (carried.includes(signal)) await signals.off(signal);
	}
}

// The Nightjar mark on a Feature a build took, on a Tracker that has `addMark`. Each take puts it on again, so a Feature built before the mark existed gets it. A refusal is written to the Logbook and the build goes on: the mark is for people to filter on, no Signal, and nothing waits on it, so it is not an owed write. A Rate limit is thrown, so the run Pauses.
async function markFeature(
	deps: Pick<Deps, 'tracker' | 'say'>,
	feature: ItemId,
	note: Note
): Promise<void> {
	const { tracker } = deps;
	if (tracker.addMark === undefined) return;
	try {
		await tracker.addMark(feature);
	} catch (fault) {
		if (fault instanceof RateLimit) throw fault;
		const reason = why(fault);
		deps.say(`${hash(feature)}: could not put the Nightjar mark on it: ${reason}`);
		note({ kind: 'markFailed', why: reason });
	}
}

// The Nightjar mark on the Feature's own draft pull request, on a Code host that has `markPull`: each time the run opens or updates the draft, so a draft opened before the mark existed gets it on its next update. Only Nightjar's draft comes here, never a bot's pull request or a person's. A refusal is written to the Logbook and the build goes on, as for the Feature's mark; it is no owed write. A Rate limit is thrown, so the run Pauses.
async function markDraft(
	deps: Pick<Deps, 'codeHost' | 'say'>,
	pull: Pull,
	feature: ItemId,
	note: Note
): Promise<void> {
	const { codeHost } = deps;
	if (codeHost.markPull === undefined) return;
	try {
		await codeHost.markPull(pull);
	} catch (fault) {
		if (fault instanceof RateLimit) throw fault;
		const reason = why(fault);
		deps.say(`${hash(feature)}: could not put the Nightjar mark on ${pull.url}: ${reason}`);
		note({ kind: 'markFailed', why: reason, on: 'pull' });
	}
}

// Asks `reviewer`, the owner a Nightjar App acts for, to review Nightjar's own draft, so the Code host notifies them (docs/adr/0051): `request` is the Code host's call. A refusal is said and written to the Logbook (`when` says at which end of the draft's life), and the build goes on; it is no owed write and no fault. A Rate limit is thrown, so the run Pauses.
export async function askForReview(
	deps: Pick<Deps, 'say'>,
	o: {
		readonly reviewer: string;
		readonly pull: Pull;
		// left out for a pull request whose body names no Feature, which has no Logbook
		readonly feature?: ItemId | undefined;
		readonly when: 'opened' | 'published';
		readonly request: () => Promise<void>;
		readonly note: Note | undefined;
	}
): Promise<void> {
	try {
		await o.request();
	} catch (fault) {
		if (fault instanceof RateLimit) throw fault;
		const reason = why(fault);
		const at = o.feature === undefined ? '' : `${hash(o.feature)}: `;
		deps.say(`${at}could not ask ${o.reviewer} to review ${o.pull.url}: ${reason}`);
		o.note?.({ kind: 'reviewRequestFailed', reviewer: o.reviewer, when: o.when, why: reason });
	}
}

// The owner's review of a draft Nightjar just opened, asked for when a Nightjar App acts for them and the Code host can ask (`Tracker.owner` is left out otherwise, where the acting login is the owner, whom the Code host would refuse as the pull request's author).
async function askOwnerToReview(
	deps: Pick<Deps, 'tracker' | 'codeHost' | 'say'>,
	pull: Pull,
	feature: ItemId,
	note: Note
): Promise<void> {
	const reviewer = deps.tracker.owner;
	const { codeHost } = deps;
	if (reviewer === undefined || codeHost.requestReview === undefined) return;
	const ask = codeHost.requestReview.bind(codeHost);
	await askForReview(deps, {
		reviewer,
		pull,
		feature,
		when: 'opened',
		request: () => ask(pull, reviewer),
		note
	});
}

type Building = Extract<Doing, { kind: 'building' }>;
type ShowBuilding = (
	at: Pick<Building, 'ticket' | 'step' | 'round' | 'rounds' | 'session' | 'tickets'> &
		Partial<Pick<Building, 'retry' | 'stepName'>>
) => Building;

// The Feature's Workflow as its building states show it, so the page can name each Step: nothing with no Workflow.
function withWorkflow(show: ShowBuilding, chosen: Chosen): ShowBuilding {
	if (chosen.kind !== 'workflow') return show;
	const workflow = {
		name: chosen.name,
		steps: chosen.workflow.steps.map(shownStep)
	};
	return (at) => ({ ...show(at), workflow });
}

// One Feature's building states: the Feature's start in every one, and a fresh start for each step.
function buildingOf(feature: Feature, now: () => Date): ShowBuilding {
	const featureStartedAt = now().toISOString();
	return (at) => ({
		kind: 'building',
		feature: feature.id,
		title: feature.title,
		featureStartedAt,
		startedAt: now().toISOString(),
		...at
	});
}

// What held when a build began, which its end is read against: the merge commits of the branch's merged pull requests, its open pull request (read only on a Code host without `mergedPulls`), whether the Feature was closed, and the branch's head.
interface AtStart {
	readonly merged: ReadonlySet<string>;
	readonly pull: Pull | null;
	readonly closed: boolean;
	readonly head: string;
	readonly fingerprint: Fingerprint | undefined;
}

// What a person did while the build ran that leaves no draft for it to open: its pull request merged, or the Feature closed with no pull request open.
type EndedByPerson =
	| { readonly kind: 'merged'; readonly pull: Pick<MergedPull, 'url' | 'mergedAt'> }
	| { readonly kind: 'closed' };

class FeatureRun {
	private readonly costs: Cost[] = [];
	// the test each Ticket's Session said shows its bug, for the pull request
	private readonly tests = new Map<ItemId, string>();
	// the failing tests a check showed that its re-run on the same commit did not, which the pull request's check section lists
	private readonly flaky: FlakyTests[] = [];
	// the Base failures its checks passed on this run, by base commit (docs/adr/0029)
	private readonly baseRed = new Map<string, Set<string>>();
	// whether the run reran setup for a red check that named no failing test, which it does once
	private readonly setupAgain = { used: false };
	// each file's Proof verdict this run, for the draft's Proof section
	private readonly proofs: ProofResult[] = [];
	// the specs the Verifier wrote this build, kept in memory for each Review's run and thrown away with the build: never written to the branch
	private verifierPlan: VerifierPlan | null = null;
	private featureComments: Comment[] = [];
	// the run's Feedback round that landed, whose feedback gets its replies after the push
	private answered: Extract<FeedbackRoundEnd, { kind: 'answered' }> | null = null;
	// the feedback the run's Feedback round left unanswered, which the pull request lists
	private unanswered: readonly Unanswered[] = [];
	// the person's issues a person settled by picking a Choice, read from the pull request before the run's first Review: every Review is told them, and the pull request's Review section lists them
	private settled: readonly Settled[] = [];
	// the Feature's Workflow, which runs its own Steps
	private steps: WorkflowRun | null = null;
	// what the status file shows now, so a Ticket built can change its Tickets alone
	private shown: Doing | null = null;
	// when the Feature's build began
	private readonly startedAt: Date;
	// writes each Session's ledger line, timed from when it started
	private readonly ledger: LedgerWriter;
	// the Session the run was last in, which the Status note's Logbook line names
	private session: string | null = null;
	// the comments that handed Tickets back this run, by Ticket, which the Status note's Ticket list links
	private readonly handBackLinks = new Map<ItemId, string>();
	// the Cause of each Ticket handed back this run, which the Feature's Cause comes from when it ends with Tickets waiting
	private readonly ticketCauses = new Map<ItemId, Cause>();
	// the Tickets handed back this run for failing the Ticket contract, with each one's faults, which the Feature's comment names; a Lone issue's is held for the run's end, which posts its one comment
	private readonly contractFaults = new Map<ItemId, readonly string[]>();
	// what a Feedback round that was thrown away asked of a person, whose comment is posted; the Status note at the end of the run says it, as one of the hand-back's steps when the run leaves another move
	private feedbackHand: Hand | null = null;
	// where in the build the run is, which a fault that escapes it names
	private place: FaultPlace = SETUP;
	// whether the Logbook says a person stopped this Build yet
	private stopNoted = false;
	// why the run's Preflight gave no answer, once it gave none
	private preflightMiss: string | null = null;
	// the Feature's draft pull request, once the run has opened or updated it
	private pullUrl: string | null = null;
	// the Tickets handed back in a row with a lasting failure, and why; any other end of a Ticket clears it
	// the reason the Ticket just built failed for, when its failure is lasting
	private lastFailure: string | null = null;
	private streak: { readonly ticket: ItemId; readonly why: string }[] = [];
	// the Take now building, of a Ticket with a Takes line: the Status note and each Session's ledger line name it
	private take: (TakeOf & { readonly ticket: ItemId }) | null = null;
	// each Ticket built more than once this run, with its Takes and the winner, for the pull request
	private readonly takes: TicketTakes[] = [];
	// writes the Feature's Logbook, and its Signal calls with it
	private readonly note: Note;
	private readonly signals: FeatureSignals;
	// runs every check of the build, and logs each
	private readonly checks: BranchCheck;
	// the Ticket a pause cut off, whose work was set aside; none when the pause came between Tickets or in a round that is no Ticket's
	private cutOff: ItemId | null = null;
	// what a person did that ends the run with no draft, once a look found it: it stays the run's end, so no more Tickets are built
	private ended: EndedByPerson | null = null;
	// the Session a run before kept when the usage limit cut it off, which this build resumes in place of the Session it would start for that piece of work; null once taken, thrown away, or when there was none
	private held: Cut | null = null;
	// the Session `resuming` gave last, for a resume that fails
	private resumed: Cut | null = null;
	// the Tickets built again since a fix round could not resume their Session, each once a run
	private readonly rebuilt = new Set<ItemId>();
	// the Session the usage limit cut off in this run, kept for the next build, and its Ticket when it was a Ticket's
	private kept: { readonly session: string; readonly ticket: ItemId | null } | null = null;

	constructor(
		private readonly deps: Deps,
		private readonly setup: Setup,
		private readonly feature: Feature,
		private readonly tree: Worktree,
		private readonly tickets: Ticket[],
		private readonly built: Set<ItemId>,
		private readonly workflow: { readonly name: string; readonly workflow: WorkflowConfig } | null,
		private readonly show: ShowBuilding,
		// what the Feature's Tickets wait on outside it, which the Status note, the comment and the draft name
		private readonly blocked: readonly BlockedTicket[],
		// whether this build put a guarded file back before its Tickets
		private readonly undone: boolean,
		private readonly atStart: AtStart,
		private readonly started?: Asked
	) {
		this.startedAt = deps.now();
		this.ledger = ledgerWriter(
			{ now: deps.now, record: (e) => deps.spend.record(e) },
			{
				repo: setup.repo,
				feature: feature.id,
				branch: tree.at.branch,
				fingerprint: atStart.fingerprint
			}
		);
		this.note = noteFor(deps.logbook, feature.id, deps.now);
		this.signals = signalsOf(deps.tracker, feature.id, this.note);
		this.checks = branchCheck(
			deps,
			setup,
			tree,
			this.note,
			waitTeller(deps, feature.id, hash(feature.id))
		);
	}

	private get aborted() {
		return this.setup.signal?.aborted === true;
	}

	// Whether a person stopped this one Build from the Fleet, not the whole run.
	private get fleetStopped() {
		return stoppedFromFleet(this.setup.signal);
	}

	// The run ends on its Feature: the end written, its Status note naming the commit the run ended on, working off last, each Signal in the Logbook.
	private async letGo(end: FeatureEnd, o?: LetGoOptions): Promise<LetGoFailure[]> {
		const named =
			end.note === null ? end : { ...end, note: withCommit(end.note, await noteCommit(this.tree)) };
		return letGo(this.deps, this.feature, named, this.note, o);
	}

	// Where the run is and what its Status note lists, for a fault that escapes it.
	whereabouts(): FaultRun {
		return {
			place: this.place,
			tickets: this.listed(),
			session: this.session,
			pull: this.pullUrl
		};
	}

	// The Tickets built so far in Build order, which a Review round and a Step are given as written. None for a Lone issue, which is its own Ticket and whose body the Feature holds.
	private builtTickets(): Ticket[] {
		return this.feature.lone === true
			? []
			: buildOrder(this.tickets).filter((t) => this.built.has(t.id));
	}

	// The Workflow's Steps at one point, the place a fault would name.
	private runSteps(steps: WorkflowRun, ticket: Ticket | null): Promise<Step> {
		const workflow = this.workflow?.name ?? null;
		this.place = { kind: 'step', workflow, ticket: ticket?.id ?? null };
		return ticket === null
			? steps.runAt('afterAllTickets', null)
			: steps.runAt('afterEachTicket', ticket);
	}

	// "note" when the Feature's Workflow writes a note under docs/research/, not code
	private get output(): { readonly output?: 'note' } {
		const output = this.workflow?.workflow.output;
		return output === undefined ? {} : { output };
	}

	async build(): Promise<FeatureOutcome> {
		this.featureComments = await this.trusted(this.feature.id);
		if (this.workflow !== null) this.steps = await this.openSteps(this.workflow);
		const first = await this.runPreflight();
		if (first.kind === 'preflight') {
			const ended = await this.endedByPerson();
			return ended === null ? this.stopForPreflight(first.answer) : this.endForPerson(ended, null);
		}
		let last: Step = first;
		// a Session a run before kept takes the build straight to its piece of work: what came before it in that run is done or was tried
		const held = await this.takeHeld();
		const at = held?.work === 'step' && held.ticket === null ? 'allSteps' : (held?.work ?? null);
		if (held?.work === 'step' && held.ticket !== null && last.kind === 'next' && !this.aborted) {
			// an afterEachTicket Step runs after its Ticket's commit, so no Ticket the loop builds reaches it
			const after = this.tickets.find((t) => t.id === held.ticket) ?? null;
			if (this.steps !== null && after !== null) last = await this.runSteps(this.steps, after);
			if (last.kind === 'next' && this.held !== null) {
				await this.dropHeld('its Step did not run again');
			}
		}
		if (last.kind === 'next' && !this.aborted) last = await this.checkUndo();
		const later = at === 'allSteps' || at === 'feedback' || at === 'reviewRound';
		while (!later && last.kind === 'next' && !this.aborted) {
			const paused = this.dailyPause();
			if (paused !== null) {
				last = { kind: 'paused', why: paused, limit: DAILY_LIMIT };
				break;
			}
			const ticket = nextTicket(this.tickets, this.built);
			if (ticket === null) break;
			last = await this.buildTicket(ticket);
			// a Ticket the pause cut off has had its work set aside by now, unless the usage limit cut its Session off and it was kept
			if (last.kind === 'paused' && this.kept?.ticket !== ticket.id) this.cutOff = ticket.id;
			if (this.ended !== null) return this.finish(last);
			if (last.kind === 'next') last = this.repeated(ticket, last);
		}
		// the Steps of "all Tickets" run on a Feature whose Tickets are all built
		const whole = this.built.size > 0 && waiting(this.tickets, this.built).length === 0;
		const stepsDue = at !== 'feedback' && at !== 'reviewRound';
		if (last.kind === 'next' && !this.aborted && whole && this.steps !== null && stepsDue) {
			last = await this.runSteps(this.steps, null);
		}
		if (at === 'allSteps' && last.kind === 'next' && this.held !== null) {
			await this.dropHeld('its Step did not run again');
		}
		if (last.kind === 'next' && !this.aborted && at !== 'reviewRound') {
			last = await this.answerFeedback();
			if (at === 'feedback' && last.kind === 'next' && this.held !== null) {
				await this.dropHeld('its pull request has no feedback left to answer');
			}
		}
		return this.finish(last);
	}

	// The check on a guarded file put back (`undoTripwires`) when no Ticket is left to build: a Ticket's own check covers the undo, and with none the draft would say the check passed on a branch it never ran on. No Session wrote the undo, so a red check has none to resume for a fix round: the run ends on it and hands the Feature to a person. Base failures pass it, as they do a Ticket's check (docs/adr/0029), so one failing test in a file the branch changed ends the run whatever the base says, and the base is not run for it (docs/adr/0070).
	private async checkUndo(): Promise<Step> {
		if (!this.undone || this.built.size === 0) return NEXT;
		if (nextTicket(this.tickets, this.built) !== null) return NEXT;
		const { deps, setup, tree } = this;
		deps.say(`${hash(this.feature.id)}: running the check on the undone change`);
		// a Step after all Tickets may still have the Changelog entry to write, as in a Ticket's check
		const forTicket = this.steps !== null;
		const check = await this.checks.run({ run: 'work', ticket: null, forTicket });
		if (this.aborted) return { kind: 'aborted' };
		if (check.ok) return NEXT;
		let ownOnBase: BaseFailures | undefined;
		if (named(check)) {
			const failing = check.failing ?? [];
			const changed = new Set(await tree.branchFiles());
			const base = await tree.baseCommit();
			let run = deps.baseRuns.recorded(base) ?? null;
			if (!failing.some((test) => inChange(test, changed))) {
				const got = await deps.baseRuns.of(
					base,
					(by) => checkBase(deps, setup, base, by),
					askerOf(setup, this.checks.waits)
				);
				run = got?.run ?? null;
			}
			if (setup.signal?.aborted === true) return { kind: 'aborted' };
			const { red, own, ownRed } = byBase(failing, run, changed);
			if (own.length === 0) {
				this.baseRed.set(base, new Set([...(this.baseRed.get(base) ?? []), ...red]));
				return NEXT;
			}
			if (ownRed.length > 0) ownOnBase = { commit: base, tests: ownRed };
		}
		return {
			kind: 'red',
			tail: check.excerpt ?? check.tail,
			rounds: 0,
			...(check.broken === true ? { broken: true } : {}),
			...(check.failing === undefined || check.failing.length === 0
				? {}
				: { failing: check.failing }),
			...(ownOnBase === undefined ? {} : { ownOnBase }),
			commit: await tree.head()
		};
	}

	// The Session a run before kept when the usage limit cut it off, held for this build to resume. One this build cannot resume is thrown away first, onto an attempt branch, so its work never joins another's: its note cannot be read, the Coding agent no longer has the Session on this machine, or its piece of work is not where the build goes next.
	private async takeHeld(): Promise<Cut | null> {
		const text = await this.tree.cutNote();
		if (text === null) return null;
		const cut = readCut(text);
		this.held = cut;
		if (cut === null) {
			await this.dropHeld('its note could not be read', 'cut');
			return null;
		}
		const unbuilt = nextTicket(this.tickets, this.built);
		const whole = this.built.size > 0 && waiting(this.tickets, this.built).length === 0;
		const reached = (() => {
			switch (cut.work) {
				case 'ticket':
					return unbuilt?.id === cut.ticket;
				case 'step':
					return this.steps !== null && (cut.ticket === null ? whole : this.built.has(cut.ticket));
				case 'feedback':
					return true;
				case 'reviewRound':
					return whole && this.setup.review?.enabled !== false;
			}
		})();
		if (!this.deps.sessionExists(cut.session)) {
			await this.dropHeld('its Session can no longer be resumed on this machine');
		} else if (!reached) {
			await this.dropHeld('its piece of work is no longer where the build goes next');
		}
		return this.held;
	}

	// The held Session, for the piece of work `of` matches, taken: its note is removed, and the Logbook says it goes on. Null when the build holds none for it.
	private async resuming(of: (cut: Cut) => boolean): Promise<Cut | null> {
		const cut = this.held;
		if (cut === null || !of(cut)) return null;
		this.held = null;
		this.resumed = cut;
		await this.tree.writeCutNote(null);
		this.note({
			kind: 'sessionResumed',
			session: cut.session,
			...(cut.ticket === null ? {} : { ticket: cut.ticket })
		});
		return cut;
	}

	// The Session `session` could not be resumed after all, whether `resuming` gave it or it was to go on at once on another login of the Login pool (docs/adr/0076): it is dropped as one the build holds and will not resume, so its piece of work starts again.
	private async notResumed(
		work: Cut['work'],
		session: string,
		ticket: ItemId | null = null
	): Promise<void> {
		this.held =
			this.resumed?.session === session
				? this.resumed
				: { work, ticket, session, spent: 0, rounds: 0, quickRounds: 0, summaries: [] };
		this.resumed = null;
		await this.dropHeld(NOT_RESUMED);
	}

	// A held Session this build will not resume: what it left goes onto an attempt branch, which the Logbook names with why, and the piece of work runs again from its start if the build goes on. Answers the attempt branch, or null when the Session left nothing.
	private async dropHeld(why: string, name?: string): Promise<string | null> {
		const cut = this.held;
		this.held = null;
		const attempt = name ?? cut?.ticket ?? cut?.work ?? 'cut';
		const head = await this.tree.head();
		const side = await this.tree.discard(head, attempt);
		const said = `the Session the usage limit cut off was not resumed: ${why}`;
		if (side !== null) {
			this.note({
				kind: 'thrownAway',
				branch: side,
				why: said,
				...(cut === null ? {} : { session: cut.session }),
				...(cut === null || cut.ticket === null ? {} : { ticket: cut.ticket })
			});
		}
		this.deps.say(`${hash(this.feature.id)}: ${said}`);
		await this.tree.writeCutNote(null);
		return side;
	}

	// Keeps a Session the usage limit cut off: the work it left stays in the worktree as it is, and the note beside it tells the next build to resume it.
	private async keepCut(cut: Cut): Promise<void> {
		await this.tree.writeCutNote(cutText(cut));
		this.kept = { session: cut.session, ticket: cut.work === 'ticket' ? cut.ticket : null };
	}

	// The Preflight, when factory.json switches it on, before the Feature's first Ticket: a rebuild with a Ticket built on the branch goes straight to building. The day's limit holds it as it holds any Session. It fails open: one that gives no answer lets the build go on, and the run's Status note line and pull request say why. Questions and out of reach stop the build: the run says which, for `stopForPreflight`.
	private async runPreflight(): Promise<Step | PreflightStop> {
		const on = this.setup.preflight;
		if (on?.enabled !== true || this.built.size > 0) return NEXT;
		// a `buildable` this machine's ledger holds for the branch is not asked for twice, so a Go after a pause at the day's limit goes on to the Tickets
		if (preflightRemembered(this.deps.spend.entries(), this.setup.repo, this.tree.at.branch)) {
			return NEXT;
		}
		const day = this.dailyPause();
		if (day !== null) return { kind: 'paused', why: day, limit: DAILY_LIMIT };
		this.place = { kind: 'preflight' };
		const noted = (sentence: string) =>
			writeStatusNote(
				this.deps,
				this.feature,
				{
					state: 'building',
					sentence,
					tickets: this.listed(),
					pull: null,
					next: null,
					session: this.session
				},
				this.note
			);
		await noted(PREFLIGHT_SENTENCE);
		const end = await preflight({
			codingAgent: this.deps.codingAgent,
			newId: this.deps.newId,
			say: this.deps.say,
			sleep: this.deps.sleep,
			now: this.deps.now,
			allowance: allowanceOf(this.deps),
			...(this.setup.signal === undefined ? {} : { signal: this.setup.signal }),
			caps: {
				...(on.usd === undefined ? {} : { usd: on.usd }),
				...(on.minutes === undefined ? {} : { minutes: on.minutes })
			},
			...(this.setup.setupCommand === undefined ? {} : { setupCommand: this.setup.setupCommand }),
			feature: this.feature,
			tickets: buildOrder(this.tickets),
			featureComments: this.featureComments,
			workflow:
				this.workflow === null
					? null
					: { name: this.workflow.name, workflow: this.workflow.workflow },
			tree: this.tree,
			log: (entry) => this.log(entry),
			note: this.note,
			building: (session, attempt) => this.building(null, 'preflight', session, NO_ROUND, attempt),
			retrying: (attempt) => noted(preflightRetrySentence(attempt, TRIES))
		});
		switch (end.kind) {
			case 'paused':
			case 'aborted':
				return end;
			case 'none':
				this.preflightMiss = end.why;
				return NEXT;
			case 'answered':
				return end.answer.answer === 'buildable' ? NEXT : { kind: 'preflight', answer: end.answer };
		}
	}

	// The Preflight said questions or out of reach: nothing is built, pushed or opened as a pull request. The worktree and its `setup` stay and each Ticket keeps its Signals; only the Feature changes: its working Signal comes off, needs info (questions) or needs a person (out of reach) goes on, and one new comment tells the person what to do. The Status note says the same.
	private async stopForPreflight(answer: PreflightStop['answer']): Promise<FeatureOutcome> {
		const id = this.feature.id;
		const names = this.setup.signals;
		const asks = answer.answer === 'questions';
		const next = asks ? preflightQuestionsStep(names) : preflightOutOfReachStep(names);
		const why = asks ? 'the Preflight has questions' : 'the Preflight says it is out of reach';
		const signal = asks ? 'needsInfo' : 'human';
		const cause: Cause = asks ? 'question' : 'outOfReach';
		this.deps.status.happened({ kind: 'needs-info', feature: id, ticket: null, why, next, cause });
		this.note({ kind: 'handed', to: signal, why, cause });
		await this.letGo(
			handedEnd(this.deps.tracker, id, signal, {
				ask: preflightAsk(answer, next),
				cause,
				tickets: this.listed(),
				session: this.session
			})
		);
		return { kind: 'nothing', waiting: waiting(this.tickets, this.built) };
	}

	// A sentence of the run's Status note or its pull request's headline, with why the Preflight gave no answer once it gave none.
	private said(sentence: string): string {
		return this.preflightMiss === null
			? sentence
			: `${sentence} ${preflightMissText(this.preflightMiss)}`;
	}

	// One Feedback round when the branch's open pull request has trusted feedback no commit answers yet; one that fails is thrown away and handed to a person, and the run goes on.
	private async answerFeedback(): Promise<Step> {
		const { deps } = this;
		this.place = { kind: 'feedback' };
		const end = await feedbackRound({
			codeHost: deps.codeHost,
			codingAgent: deps.codingAgent,
			say: deps.say,
			now: deps.now,
			setup: this.setup,
			feature: this.feature,
			tree: this.tree,
			dailyPause: () => this.dailyPause(),
			allowance: allowanceOf(deps),
			fix: (work) => this.fixFeedback(work),
			session: (work) =>
				runSession(runnerOf(deps, this.setup, this.tree), {
					...work,
					building: (session, attempt) =>
						this.building(null, 'feedback', session, NO_ROUND, attempt),
					log: (entry) => {
						this.log(entry);
					}
				}),
			note: this.note,
			resume: () => this.resuming((c) => c.work === 'feedback'),
			notResumed: (session) => this.notResumed('feedback', session),
			keep: (state) => this.keepCut({ work: 'feedback', ticket: null, ...state }),
			started: (round, retry) => this.noteFeedbackRound(round, retry),
			...(this.started === undefined ? {} : { asked: this.started.asked }),
			...workflowDefaults(this.workflow?.workflow)
		});
		switch (end.kind) {
			case 'none':
				return NEXT;
			case 'paused':
			case 'aborted':
				return end;
			case 'answered':
				this.answered = end;
				this.unanswered = end.left;
				return NEXT;
			case 'failed': {
				this.unanswered = end.left;
				// with the pull request merged, or the Feature closed, nobody is left to ask: the run's end says which
				if ((await this.endedByPerson()) !== null) return NEXT;
				const next = feedbackStep(this.setup.signals);
				const why = `its Feedback round was thrown away: ${end.why}`;
				// the request for changes still stands, unanswered
				const cause: Cause = 'changes';
				deps.status.happened({
					kind: 'needs-info',
					feature: this.feature.id,
					ticket: null,
					why,
					next,
					cause
				});
				this.note({ kind: 'handed', to: 'needsInfo', why, cause });
				// the comment notifies now; needs info and the Status note come as the run lets go (`pullEnd`), so a run that dies before then still shows working
				const ask: Ask = { ...thrownAwayAsk(end), next };
				this.feedbackHand = { signal: 'needsInfo', why, ask };
				await postAsk(deps.tracker, {
					to: this.feature.id,
					feature: this.feature.id,
					ask,
					cause,
					session: this.session
				});
				return NEXT;
			}
		}
	}

	// The Status note while a Feedback round runs: Building, which pull request it answers and how many replies. It rewrites the note and posts no comment.
	private async noteFeedbackRound(
		round: { pull: number; replies: number },
		retry?: { attempt: number; of: number }
	): Promise<void> {
		await writeStatusNote(
			this.deps,
			this.feature,
			{
				state: 'building',
				sentence: this.said(
					buildingSentence({
						ticket: null,
						feedbackRound: round,
						...(retry === undefined ? {} : { retry })
					})
				),
				tickets: this.listed(),
				pull: null,
				next: null,
				session: this.session
			},
			this.note
		);
	}

	// A Feedback round's fix rounds show and are logged as the round they belong to.
	private async fixFeedback(o: FixWork): Promise<FixEnd> {
		const ended = await fixUntilGreen(
			{
				deps: this.deps,
				setup: this.setup,
				tree: this.tree,
				building: (ticket, session, rounds, attempt) =>
					this.building(ticket, 'feedback', session, rounds, attempt),
				quicking: (ticket, session, rounds, attempt) =>
					this.building(ticket, 'quick', session, rounds, attempt),
				rerunning: (ticket, session) => this.rerunning(ticket, session),
				setupAgain: this.setupAgain,
				log: (entry) => this.log({ ...entry, step: 'feedback' }),
				note: this.note,
				checks: this.checks
			},
			o
		);
		this.noteCheck(o.ticket, ended);
		return ended;
	}

	// Each piece of feedback the round answered gets a reply naming its commit, and a pick the Choice it acted on, once the commit is pushed. The replies go to the pull request the feedback was read from, and none once it is no longer open, as when a person closed it and the run opened another.
	private async replyToFeedback(): Promise<void> {
		const { codeHost } = this.deps;
		const round = this.answered;
		if (round === null || codeHost.reply === undefined) return;
		if ((await codeHost.openPull(this.tree.at.branch))?.id !== round.pull.id) {
			this.deps.say(
				`${hash(this.feature.id)}: no reply to the feedback on ${round.pull.url}, which is no longer open`
			);
			return;
		}
		for (const { feedback, note, choice, noChange } of round.answered) {
			const text = replyText(round.commit, note, choice, noChange);
			await codeHost.reply(round.pull, feedback.id, text);
		}
	}

	// Read from the Code host and the Tracker as they stand now, as a person may act at any time while a Session runs. A pull request that merged before this build began is not this build's end. Null when the run goes on to its draft.
	private async endedByPerson(): Promise<EndedByPerson | null> {
		this.ended ??= await this.readEnded();
		return this.ended;
	}

	private async readEnded(): Promise<EndedByPerson | null> {
		const { codeHost, tracker } = this.deps;
		const { branch } = this.tree.at;
		const merged = await this.mergedSince();
		if (merged !== null) return { kind: 'merged', pull: merged };
		if (this.atStart.closed || (await tracker.standing(this.feature.id)).closed !== true) {
			return null;
		}
		return (await codeHost.openPull(branch)) === null ? { kind: 'closed' } : null;
	}

	// The branch's pull request that merged since this build began. A Code host without `mergedPulls`, as Azure Repos, is asked for the state of the one that was open then.
	private async mergedSince(): Promise<Pick<MergedPull, 'url' | 'mergedAt'> | null> {
		const { codeHost } = this.deps;
		if (codeHost.mergedPulls !== undefined) {
			const merged = await codeHost.mergedPulls(this.tree.at.branch);
			return merged.find((m) => !this.atStart.merged.has(m.mergeCommit)) ?? null;
		}
		const { pull } = this.atStart;
		if (pull === null) return null;
		const state = await codeHost.pullState?.(pull);
		if (state?.merged !== true) return null;
		return { url: pull.url, ...(state.mergedAt === undefined ? {} : { mergedAt: state.mergedAt }) };
	}

	// The end of a build whose pull request a person merged, or whose Feature they closed: nothing is pushed, no draft opens, no reply or comment is posted, and the Status note says which happened.
	private async endForPerson(ended: EndedByPerson, paused: Pause | null): Promise<FeatureOutcome> {
		const { tracker } = this.deps;
		const id = this.feature.id;
		const { branch } = this.tree.at;
		const merged = ended.kind === 'merged' ? ended.pull : null;
		// no kept Session goes on toward a draft that will not open, so what it left is set aside before its note goes: the next open of the worktree cleans one with no note
		const cut = await this.tree.cutNote();
		let cutSide: string | null = null;
		if (cut !== null) {
			this.held = readCut(cut);
			cutSide = await this.dropHeld(
				merged === null ? 'its Feature was closed' : "its Feature's pull request merged"
			);
		}
		if (merged !== null) {
			await endWait(this.signals, (await tracker.standing(id)).signals);
		}
		const unpushed =
			(await this.tree.head()) === this.atStart.head
				? ''
				: ` What this run committed was not pushed; it stays on the local branch \`${branch}\`.`;
		const setAside =
			cutSide === null
				? ''
				: ` The unfinished work of the Session the usage limit cut off is on the local branch \`${cutSide}\`.`;
		const sentence =
			merged === null
				? 'Nightjar opened no draft pull request: the Feature was closed while it was building.'
				: mergedSentence(merged.mergedAt ?? this.deps.now().toISOString());
		this.deps.say(
			`${hash(id)}: ${merged === null ? 'the Feature was closed' : 'its pull request merged'} during the run: no draft opened, nothing pushed`
		);
		// the Build's end as structure (docs/adr/0030), with a pause too: no work of this Feature waits for the limit to lift
		this.note({ kind: 'stopped', by: ended.kind });
		await this.letGo({
			signal: null,
			note: {
				state: merged === null ? 'stopped' : 'merged',
				sentence: `${sentence}${unpushed}${setAside}`,
				tickets: this.listed(),
				pull: merged?.url === undefined ? null : { url: merged.url },
				next: merged === null ? closedStep(this.setup.signals) : mergedStep(),
				session: this.session
			}
		});
		if (paused === null) return { kind: 'nothing', waiting: [] };
		// the limit still pauses the run, but no work of this Feature waits for it to end
		const { work: _, ...pause } = paused;
		return { kind: 'paused', ...spoken(pause, this.deps.now(), this.deps.zone) };
	}

	private openSteps(workflow: { readonly name: string; readonly workflow: WorkflowConfig }) {
		const { deps } = this;
		return openWorkflow(workflow, {
			codingAgent: deps.codingAgent,
			serve: deps.serve,
			newId: deps.newId,
			sleep: deps.sleep,
			now: deps.now,
			signal: this.setup.signal,
			say: deps.say,
			setup: this.setup,
			feature: this.feature,
			tickets: () => this.builtTickets(),
			tree: this.tree,
			fix: (work) => this.fixUntilGreen(work),
			log: (entry, of) => {
				this.log(entry, workOf(entry.step), of);
			},
			ended: () => lastVerdicts(deps.logbook.read(this.feature.id) ?? [], workflow.name),
			verdict: (report, session) =>
				this.note({
					kind: 'stepVerdict',
					workflow: workflow.name,
					step: report.step.name,
					verdict: report.state,
					...(report.why === undefined ? {} : { why: report.why }),
					...(report.rounds === undefined ? {} : { rounds: report.rounds }),
					left: [...report.left],
					...(report.ticket === null ? {} : { ticket: report.ticket }),
					...(session === undefined ? {} : { session })
				}),
			roundEnded: ({ step, ticket, round, rounds, holds, left, session }) =>
				this.note({
					kind: 'stepRound',
					workflow: workflow.name,
					step: step.name,
					round,
					rounds,
					holds,
					left: [...left],
					...(ticket === null ? {} : { ticket }),
					session
				}),
			building: (ticket, session, rounds, attempt, step) =>
				this.building(ticket, 'step', session, rounds, attempt, step),
			dailyPause: () => this.dailyPause(),
			allowance: allowanceOf(this.deps),
			aborted: () => this.aborted,
			heldStep: () => (this.held?.work === 'step' ? (this.held.step?.key ?? null) : null),
			resume: async (key) => {
				const cut = await this.resuming((c) => c.work === 'step' && c.step?.key === key);
				return cut?.step === undefined ? null : { ...cutState(cut), round: cut.step.round };
			},
			notResumed: (session) => this.notResumed('step', session),
			keep: (key, after, { round, ...state }) =>
				this.keepCut({ work: 'step', ticket: after, ...state, step: { key, round } })
		});
	}

	// Why the day is over, once its spend reached the limit; the caps of the Sessions running in other Slots only make a Session wait where it starts.
	private dailyPause(): string | null {
		return this.deps.spend.dayOver(this.deps.now(), this.setup.limits.dailyUsd);
	}

	// the Status note is Nightjar's own summary, so it never reaches the Coding agent
	private async trusted(id: ItemId): Promise<Comment[]> {
		const comments = await this.deps.tracker.comments(id);
		return comments.filter((c) => c.trusted && !isStatusNote(c.body));
	}

	// What the Sessions logged since the `from`th cost line spent on one kind of work.
	private spentSince(from: number, work: Work): number {
		return this.costs
			.slice(from)
			.filter((c) => c.work === work)
			.reduce((n, c) => n + c.usd, 0);
	}

	// A Take's Sessions say which Take they ran in, as "built, take 2 of 3".
	private log(logged: LogEntry, work: Work = workOf(logged.step), stepRound?: StepRound) {
		const take = this.take;
		const entry =
			take !== null && logged.ticket === take.ticket
				? { ...logged, outcome: `${logged.outcome}, take ${String(take.k)} of ${String(take.of)}` }
				: logged;
		this.costs.push({
			ticket: entry.ticket,
			work,
			usd: entry.costUsd,
			...(stepRound === undefined ? {} : { stepRound }),
			...sessionFactsOf(entry)
		});
		this.ledger.write(entry);
	}

	// Hands a Ticket to a person: no code kept on the branch, the reason on the Ticket in a comment that stands on its own. `session` is the Session that ended the Ticket, when one ran; `ask.output` is quoted only while no pull request holds the Feature's output. Its Cause is remembered, for the Feature's own when the run ends with Tickets waiting. Once the pull request merged or the Feature closed, nobody is left to ask: the attempt is kept the same way, the Ticket keeps its Signals, and the run ends there (`endForPerson`).
	private async handBack(
		ticket: Ticket,
		before: string,
		ask: Pick<WaitingComment, 'mark' | 'sentence' | 'cause' | 'output'>,
		kind: TicketHandBack,
		cause: Cause,
		why: string,
		session: string | null
	) {
		if ((await this.endedByPerson()) !== null) {
			await this.throwAway(before, ticket.id, why);
			await this.mirrorTicket(ticket.id, 'queue');
			return;
		}
		const signal = kind === 'human' ? 'human' : 'needsInfo';
		const next = ticketStep(this.setup.signals, kind);
		this.ticketCauses.set(ticket.id, cause);
		this.deps.status.happened({
			kind: 'needs-info',
			feature: this.feature.id,
			ticket: ticket.id,
			why,
			next,
			cause
		});
		this.note({ kind: 'handed', to: signal, why, cause, ticket: ticket.id });
		const side = await this.throwAway(before, ticket.id, why);
		const kept = side ? `\n\nThe attempt is kept on branch \`${side}\`.` : '';
		const { output, ...rest } = ask;
		const quoted =
			output !== undefined && (await this.deps.codeHost.openPull(this.tree.at.branch)) === null;
		const link = await postAsk(this.deps.tracker, {
			to: ticket.id,
			feature: this.feature.id,
			ask: { ...rest, cause: `${ask.cause}${kept}`, ...(quoted ? { output } : {}), next },
			cause,
			session
		});
		if (link !== undefined) this.handBackLinks.set(ticket.id, link);
		await this.signals.off('ready', ticket.id);
		await this.signals.on(signal, ticket.id);
		await this.mirrorTicket(ticket.id, 'queue');
		const i = this.tickets.indexOf(ticket);
		this.tickets[i] = {
			...ticket,
			signals: [...ticket.signals.filter((s) => s !== 'ready'), signal]
		};
	}

	// A Lone issue that fails the Ticket contract: it is its own Feature, so the run's end hands it back in one comment that lists each fault, and its Status note says the same (`finish`). It gets no comment as a Ticket, and none asks for the ready Signal, which a Lone issue does not need. Here it only stops being built, and is counted as waiting on a person.
	private holdLone(ticket: Ticket): void {
		this.ticketCauses.set(ticket.id, 'contract');
		const i = this.tickets.indexOf(ticket);
		this.tickets[i] = {
			...ticket,
			signals: [...ticket.signals.filter((s) => s !== 'ready'), 'needsInfo']
		};
	}

	// Takes the branch back to `before`; what the Ticket's work left is kept on an attempt branch, which the Logbook names with `why`.
	private async throwAway(before: string, ticket: ItemId, why: string): Promise<string | null> {
		const side = await this.tree.discard(before, ticket);
		if (side !== null) this.note({ kind: 'thrownAway', branch: side, why, ticket });
		return side;
	}

	// Remembers how the Ticket ended; three in a row failing for the same lasting reason stop the run.
	private repeated(ticket: Ticket, step: Step): Step {
		const failed = this.lastFailure;
		this.lastFailure = null;
		if (failed === null) {
			this.streak = [];
			return step;
		}
		this.streak = [
			...this.streak.filter((f) => f.why === failed),
			{ ticket: ticket.id, why: failed }
		].slice(-REPEATED_FAILURES);
		if (this.streak.length < REPEATED_FAILURES) return step;
		return { kind: 'repeated', why: failed, tickets: this.streak.map((f) => f.ticket) };
	}

	// The Tickets as the Status note lists them, `current` the one being built.
	private listed(current: ItemId | null = null): NoteTicket[] {
		return noteTickets(
			this.feature,
			this.tickets,
			this.built,
			current,
			this.handBackLinks,
			this.blocked
		);
	}

	// What the Tickets left waiting wait on outside the Feature.
	private blockedOf(left: readonly Waiting[]): BlockedTicket[] {
		return this.blocked.filter((b) => left.some((w) => w.id === b.ticket.id));
	}

	// The Blocking Features a hand-back records as its cause: only when waiting on them is all that stopped the run, as the page says "Another Feature has to merge first" of it. A red check, repeated failures, or a Ticket this run handed back with a question or a note stopped it too, and its own cause stands.
	private blockingRecord(
		left: readonly Waiting[],
		stoppedBy: { red: boolean; repeated: boolean }
	): { blocking?: ItemId[] } {
		if (stoppedBy.red || stoppedBy.repeated) return {};
		if (left.some((t) => this.ticketCauses.has(t.id))) return {};
		const outside = this.blockedOf(left);
		return outside.length === 0 ? {} : { blocking: blockingIds(outside) };
	}

	// The Status note while `ticket` builds: Building, which Ticket of the Feature's it is, and the Tickets with their states. It rewrites the note and posts no comment.
	private async noteBuilding(
		ticket: Ticket,
		at: Omit<Parameters<typeof buildingSentence>[0], 'ticket'> = {}
	): Promise<void> {
		const listed = this.listed(ticket.id);
		const place = listed.findIndex((t) => t.id === ticket.id) + 1;
		const listing = place > 0 ? { place, of: listed.length, title: ticket.title } : null;
		const take =
			this.take?.ticket === ticket.id ? { take: { k: this.take.k, of: this.take.of } } : {};
		await writeStatusNote(
			this.deps,
			this.feature,
			{
				state: 'building',
				sentence: this.said(
					withStop(buildingSentence({ ticket: listing, ...take, ...at }), this.blocked)
				),
				tickets: listed,
				pull: null,
				next: null,
				session: this.session
			},
			this.note
		);
	}

	// A Ticket's Standing, written to the Tracker's own status when `issueStatus` is on: building as its Session starts, pull once the draft holding its commit opens, queue when it is handed back (docs/adr/0043). A Lone issue is its own Ticket, so it gets the Feature's calls alone. A refusal is said and recorded under the Ticket, and the build goes on.
	private async mirrorTicket(ticket: ItemId, standing: MirroredStanding): Promise<void> {
		if (ticket === this.feature.id) return;
		await mirrorTo(this.deps, ticket, standing, (entry) => {
			this.note({ ...entry, ticket });
		});
	}

	// The Ticket carries the working Signal from just before its build Session starts until it ends any way: built, handed back, paused or stopped.
	private async buildTicket(ticket: Ticket): Promise<Step> {
		this.place = { kind: 'ticket', ticket: ticket.id };
		this.note({ kind: 'ticketStarted', ticket: ticket.id, title: ticket.title });
		const before = await this.tree.head();
		const faults = ticketFaults(ticket.body);
		const takes = faults.length === 0 ? takesOfTicket(ticket, this.workflow?.workflow) : null;
		if (takes !== null) this.take = { ticket: ticket.id, k: 1, of: takesCount(takes.takes) };
		// a Ticket that fails its contract starts no Session, so it is not shown as building
		if (faults.length === 0) await this.noteBuilding(ticket);
		if (faults.length === 0) {
			// each build of the Ticket is a change of its Standing, so it is written whatever was mirrored before; a Lone issue's is the Feature's, whose claim did so
			if (ticket.id !== this.feature.id) mirrored.get(this.deps.tracker)?.delete(ticket.id);
			await this.mirrorTicket(ticket.id, 'building');
			await this.signals.on('working', ticket.id);
		}
		let limited = false;
		try {
			return await this.buildWorking(ticket, before, faults, takes);
		} catch (fault) {
			limited = fault instanceof RateLimit;
			throw fault;
		} finally {
			this.take = null;
			// nothing is written while a Rate limit holds: the next build's claim takes working off the Ticket
			if (faults.length === 0 && !limited) await this.ticketOff(ticket.id);
		}
	}

	// The working Signal off a Ticket whose build ended. A Lone issue's working is the Feature's own, which `letGo` alone takes off, last: the Review and the Steps still run on it. After a Stop from the Fleet a refusal here is said and no more, as a fault or a pause would give the Go back to a Feature the person stopped: the next build's claim takes it off.
	private async ticketOff(ticket: ItemId): Promise<void> {
		if (ticket === this.feature.id) return;
		if (!this.fleetStopped) return this.signals.off('working', ticket);
		try {
			await this.signals.off('working', ticket);
		} catch (fault) {
			this.deps.say(`${hash(ticket)}: could not take the working Signal off: ${why(fault)}`);
		}
	}

	private async buildWorking(
		ticket: Ticket,
		before: string,
		faults: readonly string[],
		takes: TakesPlan | null
	): Promise<Step> {
		if (faults.length > 0) {
			this.contractFaults.set(ticket.id, faults);
			if (ticket.id === this.feature.id) {
				this.holdLone(ticket);
				return NEXT;
			}
			await this.handBack(
				ticket,
				before,
				{
					sentence: 'Nightjar did not start this Ticket: it does not meet the Ticket contract.',
					cause: faults.map((f) => `- ${f}`).join('\n')
				},
				'contract',
				// the Ticket's body is what to fix
				'contract',
				`it fails the Ticket contract: ${faults.join(' ')}`,
				null
			);
			return NEXT;
		}
		const ticketComments = await this.trusted(ticket.id);
		if (takes !== null) return this.buildTakes(ticket, before, takes, ticketComments);
		// the Session the usage limit cut off on this Ticket, in its build, a Quick round or a fix round: it goes on as the Ticket's Session, under what is left of the Ticket's cap
		const resumed = await this.resuming((c) => c.work === 'ticket' && c.ticket === ticket.id);
		const {
			answer: got,
			sessionId,
			usd
		} = await this.buildSession(ticket, before, ticketComments, undefined, resumed);
		switch (got.kind) {
			case 'aborted':
				await this.throwAway(before, ticket.id, STOPPED);
				return { kind: 'aborted' };
			case 'paused': {
				const halt = { kind: 'paused' as const, why: got.why, ...pauseFacts(got) };
				if (keepsWork(halt, resumed !== null)) {
					await this.keepCut({
						work: 'ticket',
						ticket: ticket.id,
						session: sessionId,
						spent: (resumed?.spent ?? 0) + usd,
						rounds: resumed?.rounds ?? 0,
						quickRounds: resumed?.quickRounds ?? 0,
						summaries: resumed?.summaries ?? [],
						...(resumed?.test === undefined ? {} : { test: resumed.test })
					});
				} else {
					await this.throwAway(before, ticket.id, `paused: ${got.why}`);
				}
				return halt;
			}
			case 'failed': {
				// with nothing handed back, the Ticket is still the next to build
				if (got.notResumed === true) await this.notResumed('ticket', sessionId, ticket.id);
				else await this.handBackFailed(ticket, before, got);
				return NEXT;
			}
			case 'questions': {
				const round = questionRounds(ticketComments) + 1;
				await this.askAbout(ticket, before, got.questions, round, sessionId);
				return NEXT;
			}
			case 'built': {
				const test = got.test ?? resumed?.test;
				return this.checkAndCommit(ticket, before, {
					sessionId,
					summaries: [...(resumed?.summaries ?? []), got.summary],
					cost: (resumed?.spent ?? 0) + usd,
					...(test === undefined ? {} : { test }),
					...(got.assumptions === undefined ? {} : { assumptions: got.assumptions }),
					...(got.tests === undefined ? {} : { tests: got.tests }),
					...(got.pages === undefined ? {} : { pages: got.pages }),
					...alreadyDoneOf(got),
					...(resumed === null
						? {}
						: { resumed: { rounds: resumed.rounds, quickRounds: resumed.quickRounds } })
				});
			}
		}
	}

	// The Ticket's build Session, through the Session runner; `model` is a Take's, from a Takes line that lists models. `resumed`: the Session the usage limit cut off on this Ticket, which goes on in each Try from the work the cut left, under what is left of the Ticket's cap.
	private async buildSession(
		ticket: Ticket,
		before: string,
		ticketComments: readonly Comment[],
		model?: string,
		resumed: Cut | null = null
	) {
		const prompt = this.workflow?.workflow.prompt;
		const workflow =
			this.workflow !== null && prompt !== undefined ? { name: this.workflow.name, prompt } : null;
		const rounds = {
			round: questionRounds(ticketComments) + 1,
			rounds: this.setup.limits.questionRounds + 1
		};
		const cap = this.setup.limits.ticketUsd;
		if (resumed !== null)
			this.deps.say(`${hash(ticket.id)} ${ticket.title}: resuming session ${resumed.session}`);
		return runSession<BuildOutcome>(runnerOf(this.deps, this.setup, this.tree), {
			name: hash(ticket.id),
			start:
				resumed === null
					? {
							kind: 'fresh',
							said: (sessionId) => `${hash(ticket.id)} ${ticket.title}: session ${sessionId}`
						}
					: { kind: 'resume', sessionId: resumed.session },
			reset:
				resumed === null
					? { to: 'commit', commit: before }
					: { to: 'snapshot', mark: await this.tree.snapshot() },
			usd: resumed === null ? cap : allowanceOf(this.deps)(cap, resumed.spent).usd,
			// every Try together runs within the Ticket's minutes
			deadline: this.deps.now().getTime() + this.setup.limits.ticketMinutes * 60_000,
			line: { step: 'build', ticket: ticket.id },
			building: (sessionId, attempt) =>
				this.building(ticket.id, 'build', sessionId, rounds, attempt),
			request: ({ sessionId, budgetUsd, minutes }) =>
				this.deps.codingAgent.build({
					kind: 'build',
					at: this.tree.at,
					sessionId,
					feature: this.feature,
					ticket,
					featureComments: this.featureComments,
					ticketComments,
					built: this.tickets.filter((t) => this.built.has(t.id)),
					...(workflow === null ? {} : { workflow }),
					...this.output,
					// a repo with `tests` has its Sessions name each test file with the criterion it shows
					...((this.setup.tests ?? []).length > 0 && this.output.output !== 'note'
						? { tests: true as const }
						: {}),
					...(this.workflow?.workflow.capture === undefined ? {} : { capture: true as const }),
					...(model === undefined ? {} : { model }),
					...workflowDefaults(this.workflow?.workflow),
					...(resumed === null ? {} : { cut: resumed.session }),
					...(minutes === undefined ? {} : { minutes }),
					budgetUsd
				}),
			outcome: (got) => {
				switch (got.kind) {
					case 'aborted':
						return { outcome: STOPPED, end: 'stopped' };
					case 'paused':
						return { outcome: `paused: ${got.why}`, end: 'paused' };
					case 'failed':
						return { outcome: `failed: ${got.why}`, end: 'failed' };
					case 'questions':
						return { outcome: `questions, round ${String(rounds.round)}`, end: 'questions' };
					case 'built':
						return { outcome: 'built', end: 'done' };
				}
			},
			log: (entry) => {
				this.log(entry);
			},
			retrying: (attempt) => this.noteBuilding(ticket, { retry: { attempt, of: TRIES } }),
			// a Take starts again within itself; a Ticket with none is built again by the build loop (`notResumed`)
			...(this.take === null
				? {}
				: {
						again: async (_session: string, why: string) => {
							await this.throwAway(before, ticket.id, why);
						}
					})
		});
	}

	// A build Session that failed, handed back with its reason; a lasting one counts toward the Tickets failing alike.
	private async handBackFailed(ticket: Ticket, before: string, got: Failed) {
		if (got.failure === 'lasting') this.lastFailure = got.why;
		// a reason of one line is the headline's; any more it printed is the output
		const [first = '', ...more] = got.why.split('\n');
		await this.handBack(
			ticket,
			before,
			{
				sentence: `Nightjar could not build this Ticket: ${first.trim()}.`,
				cause: failureCause[got.failure],
				...(more.join('\n').trim() === '' ? {} : { output: more.join('\n') })
			},
			'retry',
			FAILURE_CAUSES[got.failure],
			got.why,
			got.sessionId
		);
	}

	// A build Session that said it built the Ticket and changed no file, handed back with what the Session said, so the reason is on the Ticket. A Session that said the branch already does what the Ticket asks (`alreadyDone`, its evidence) was handed back because Nightjar's check is red on the branch.
	private async handBackUnchanged(
		ticket: Ticket,
		before: string,
		sessionId: string,
		said: { readonly summary: string; readonly alreadyDone?: string }
	) {
		const quote = (text: string) =>
			text
				.trim()
				.split('\n')
				.map((line) => `> ${line}`.trimEnd())
				.join('\n');
		const claimed = said.alreadyDone !== undefined;
		await this.handBack(
			ticket,
			before,
			claimed
				? {
						sentence:
							"Nightjar's Session said the branch already does what this Ticket asks, but Nightjar's check is red on it.",
						cause: `A Ticket is counted as built only when the check passes, and no fix round changed a file, so the Ticket is still unbuilt.\n\nWhat the Session said:\n\n${quote(said.summary)}\n\nIts evidence:\n\n${quote(said.alreadyDone ?? '')}`
					}
				: {
						sentence: "Nightjar's Session said it built this Ticket but changed no file.",
						cause: `Nothing was committed, so the Ticket is still unbuilt.\n\nWhat the Session said:\n\n${quote(said.summary)}`
					},
			'retry',
			// a Session that cannot change a file for it has not reached what the Ticket asks; one that claims the work done is stopped by the red check
			claimed ? 'check' : 'outOfReach',
			claimed
				? 'it said the branch already does what the Ticket asks, but the check is red'
				: 'it said it built the Ticket but changed no file',
			sessionId
		);
	}

	// A Ticket with a Takes line (docs/adr/0027): each Take built from `before` in turn, one after another in the Feature's worktree, and kept as one commit on its side branch; then the winner by the fixed rule becomes the Ticket's commit. A pause or a stop in any Take ends the Ticket as it ends a build, the side branches already made kept.
	private async buildTakes(
		ticket: Ticket,
		before: string,
		plan: TakesPlan,
		ticketComments: readonly Comment[]
	): Promise<Step> {
		const { takes } = plan;
		const of = takesCount(takes);
		// the Workflow whose `takes` gave the Ticket its Takes, which the pull request and the Logbook say
		const from = plan.fromWorkflow ? this.workflow?.name : undefined;
		const ran: TakeEnd[] = [];
		for (let k = 1; k <= of; k += 1) {
			const listed = 'models' in takes ? takes.models[k - 1] : undefined;
			// what the Take runs on: --model, else the list's, else the Ticket's own line, else its Workflow's, else factory.json's
			const model =
				this.setup.model ??
				listed ??
				ticketSettings(ticket.body).model ??
				this.workflow?.workflow.model ??
				this.setup.defaults?.model ??
				null;
			if (k > 1 && !this.dayCovers()) {
				const skipped = { k, model, outcome: 'notStarted' as const, why: 'the daily limit' };
				ran.push(
					this.noteTake(ticket, of, from, {
						...skipped,
						rounds: 0,
						lines: 0,
						usd: 0,
						side: null
					})
				);
				continue;
			}
			this.take = { ticket: ticket.id, k, of };
			if (k > 1) await this.noteBuilding(ticket);
			const got = await this.runTake(ticket, before, { k, of }, model, listed, ticketComments);
			if ('kind' in got) return got;
			ran.push(this.noteTake(ticket, of, from, got));
		}
		this.take = null;
		return this.pickTakes(ticket, before, ran, from);
	}

	// Whether what is left of the day's limit covers another Take at the Ticket's own cap, which a Take may spend in all.
	private dayCovers(): boolean {
		const { dailyUsd, ticketUsd } = this.setup.limits;
		const left = dailyUsd - this.deps.spend.today(this.deps.now());
		return left >= ticketUsd && allowanceOf(this.deps)(ticketUsd, 0).enough;
	}

	// One Take: the build Session, its fix rounds when it built, and one commit of what it left on its side branch; the worktree goes back to `before` after it. A pause or a stop is the Step the Ticket ends on.
	private async runTake(
		ticket: Ticket,
		before: string,
		take: TakeOf,
		model: string | null,
		listed: string | undefined,
		ticketComments: readonly Comment[]
	): Promise<TakeEnd | Halt> {
		const spentBefore = this.costs.length;
		const flakyBefore = this.flaky.length;
		const usd = () => this.costs.slice(spentBefore).reduce((n, c) => n + c.usd, 0);
		const {
			answer: got,
			sessionId: session,
			usd: spent
		} = await this.buildSession(ticket, before, ticketComments, listed);
		const ran = { k: take.k, model, rounds: 0, lines: 0, side: null };
		switch (got.kind) {
			case 'aborted':
				await this.throwAway(before, ticket.id, STOPPED);
				return { kind: 'aborted' };
			case 'paused':
				await this.throwAway(before, ticket.id, `paused: ${got.why}`);
				return { kind: 'paused', why: got.why, ...pauseFacts(got) };
			case 'failed': {
				await this.tree.revert(before);
				const why = got.why.split('\n')[0]?.trim() ?? '';
				const end = { kind: 'failed' as const, session, failed: got };
				return { ...ran, outcome: 'failed', why, usd: usd(), end };
			}
			case 'questions': {
				const round = questionRounds(ticketComments) + 1;
				await this.tree.revert(before);
				const end = { kind: 'questions' as const, session, questions: got.questions, round };
				return { ...ran, outcome: 'questions', usd: usd(), end };
			}
			case 'built':
				break;
		}
		const fixed = await this.fixUntilGreen({
			ticket: ticket.id,
			name: hash(ticket.id),
			sessionId: session,
			cap: this.setup.limits.ticketUsd,
			spent,
			of: { kind: 'build' as const, ...this.output }
		});
		if (fixed.halt !== undefined) {
			await this.throwAway(before, ticket.id, haltWhy(fixed.halt));
			return fixed.halt;
		}
		// only the winner's flaky tests reach the pull request, which `pickTakes` notes
		this.flaky.splice(flakyBefore);
		const rounds = fixed.rounds ?? 0;
		const summary = withEvidence([got.summary, ...fixed.summaries].join('\n\n'), got.alreadyDone);
		// as in `checkAndCommit`: the build Session's Assumptions, then each round's, an exact repeat kept once
		const assumptions = [...new Set([...(got.assumptions ?? []), ...(fixed.assumptions ?? [])])];
		const shown = await this.testsShown(ticket, before, got.tests);
		if (
			!(await this.tree.commitTicket(
				ticket.id,
				ticket.title,
				summary,
				session,
				take,
				assumptions,
				got.pages,
				shown,
				// a green check on the branch as it stands is what counts the Ticket as built
				got.alreadyDone !== undefined && fixed.check.ok
			))
		) {
			await this.tree.revert(before);
			const said = { summary: got.summary, ...alreadyDoneOf(got) };
			const end = { kind: 'noChange' as const, session, said };
			return { ...ran, outcome: 'noChange', rounds, usd: usd(), end };
		}
		const already = await this.alreadyDoneBy(got, before);
		const lines = await this.tree.linesSince(before);
		const diff = await this.tree.diffSince(before, DIFF_CHARS);
		const side = takeBranch(this.tree.at.branch, ticket.id, take.k);
		await this.tree.keep(side);
		await this.tree.revert(before);
		const end = {
			kind: 'built' as const,
			session,
			fixed,
			...(got.test === undefined ? {} : { test: got.test }),
			...(already ? { alreadyDone: true as const } : {}),
			diff
		};
		const outcome = fixed.check.ok ? ('green' as const) : ('red' as const);
		return { ...ran, outcome, rounds, lines, side, usd: usd(), end };
	}

	// The Logbook's line of one Take, as it ended.
	private noteTake(ticket: Ticket, of: number, workflow: string | undefined, t: TakeEnd): TakeEnd {
		this.note({
			kind: 'take',
			ticket: ticket.id,
			take: t.k,
			of,
			...(workflow === undefined ? {} : { workflow }),
			model: t.model,
			outcome: t.outcome,
			...(t.why === undefined ? {} : { why: t.why }),
			rounds: t.rounds,
			lines: t.lines,
			branch: t.side,
			...(t.end === undefined ? {} : { session: t.end.session })
		});
		return t;
	}

	// The winner becomes the Ticket's commit, and the run goes on as after any Ticket's commit: among two or more green Takes the judge's, else the fixed rule's. With no Take built, the Ticket ends as one build would: the earliest Take's questions, else its failure, are handed back. A pause or a stop in the judge ends the run once the fixed rule's winner is committed.
	private async pickTakes(
		ticket: Ticket,
		before: string,
		ran: readonly TakeEnd[],
		workflow: string | undefined
	): Promise<Step> {
		const ruled = pickTake(ran);
		const from = workflow === undefined ? {} : { workflow };
		if (ruled === null || !isKept(ruled.take)) {
			this.takes.push({ ticket: ticket.id, ...from, takes: ran.map(takeRun), picked: null });
			return this.handBackTakes(ticket, before, ran);
		}
		const green = ran.filter((t): t is KeptTake => t.outcome === 'green' && isKept(t));
		const judged = green.length > 1 ? await this.judge(ticket, before, green) : null;
		const named = judged?.kind === 'picked' ? green.find((t) => t.k === judged.k) : undefined;
		const take = named ?? ruled.take;
		const picked: Picked =
			judged?.kind === 'picked' && named !== undefined
				? { k: take.k, rule: 'judge', reason: judged.reason }
				: {
						k: take.k,
						rule: ruled.rule,
						...(judged?.kind === 'unjudged' ? { unjudged: judged.why } : {})
					};
		const won = take.end;
		await this.tree.adopt(take.side);
		const { k, ...how } = picked;
		this.note({ kind: 'picked', ticket: ticket.id, take: k, ...how, session: won.session });
		this.takes.push({
			ticket: ticket.id,
			...from,
			takes: ran.map((t) => takeRun(t.k === take.k ? { ...t, side: null } : t)),
			picked
		});
		this.noteCheck(ticket.id, won.fixed);
		// the winning Take's alone, already committed, so it gets no Proof round
		if (won.fixed.check.ok) await this.prove(ticket, before);
		const halt = judged?.kind === 'unjudged' ? judged.halt : undefined;
		return this.committed(ticket, won.session, won.fixed, won.test, halt, won.alreadyDone === true);
	}

	// The judge (docs/adr/0027): one reading Session among the green Takes, each shown as its diff cut to an equal share of DIFF_CHARS, on the Review's model and cap, through the Session runner. Its ledger line is the Ticket's, as `judge`.
	private async judge(ticket: Ticket, before: string, green: readonly KeptTake[]): Promise<Judged> {
		const diffs = shareDiffs(
			green.map((t) => t.end.diff),
			DIFF_CHARS
		);
		const takes = green.map((t, i) => ({
			k: t.k,
			rounds: t.rounds,
			lines: t.lines,
			diff: diffs[i] ?? t.end.diff
		}));
		const cap = this.setup.limits.reviewUsd;
		const { answer: got } = await runSession<JudgeOutcome>(
			runnerOf(this.deps, this.setup, this.tree),
			{
				name: `${hash(ticket.id)}: judge`,
				start: {
					kind: 'fresh',
					said: (sessionId) =>
						`${hash(ticket.id)}: judge of ${plural(green.length, 'green Take')}, session ${sessionId}`
				},
				reset: { to: 'commit', commit: before },
				usd: cap,
				// every Try together runs within the review's minutes, as the judge reads as the Review does
				deadline: this.deps.now().getTime() + this.setup.limits.reviewMinutes * 60_000,
				line: { step: 'judge', ticket: ticket.id },
				// shown as the Ticket's build, which it ends
				building: (sessionId, attempt) =>
					this.building(ticket.id, 'build', sessionId, { round: null, rounds: null }, attempt),
				request: ({ sessionId, budgetUsd, minutes }) =>
					this.deps.codingAgent.judge({
						kind: 'judge',
						at: this.tree.at,
						sessionId,
						feature: this.feature,
						ticket,
						takes,
						...(minutes === undefined ? {} : { minutes }),
						budgetUsd
					}),
				outcome: (answer) => {
					switch (answer.kind) {
						case 'picked':
							return { outcome: `picked take ${String(answer.winner)}`, end: 'done' };
						case 'failed':
							return { outcome: `failed: ${answer.why}`, end: 'failed' };
						case 'paused':
							return { outcome: `paused: ${answer.why}`, end: 'paused' };
						case 'aborted':
							return { outcome: STOPPED, end: 'stopped' };
					}
				},
				log: (entry) => {
					this.log(entry);
				},
				again: () => undefined
			}
		);
		switch (got.kind) {
			case 'picked':
				return { kind: 'picked', k: got.winner, reason: got.reason };
			case 'failed': {
				const why =
					got.failure === 'budget'
						? `it reached its cap of ${dollars(cap)}`
						: `it failed: ${got.why.split('\n')[0]?.trim() ?? ''}`;
				return { kind: 'unjudged', why };
			}
			case 'paused':
				return {
					kind: 'unjudged',
					why: `the run paused: ${got.why}`,
					halt: { kind: 'paused', why: got.why, ...pauseFacts(got) }
				};
			case 'aborted':
				return { kind: 'unjudged', why: `it was ${STOPPED}`, halt: { kind: 'aborted' } };
		}
	}

	// No Take built: the earliest Take's questions are handed back, else the earliest failure, as one build's would be.
	private async handBackTakes(
		ticket: Ticket,
		before: string,
		ran: readonly TakeEnd[]
	): Promise<Step> {
		const ends = ran.flatMap((t) => (t.end === undefined ? [] : [t.end]));
		const asked = ends.find((e) => e.kind === 'questions');
		if (asked !== undefined) {
			await this.askAbout(ticket, before, asked.questions, asked.round, asked.session);
			return NEXT;
		}
		const failed = ends.find((e) => e.kind === 'failed' || e.kind === 'noChange');
		if (failed?.kind === 'failed') await this.handBackFailed(ticket, before, failed.failed);
		if (failed?.kind === 'noChange') {
			await this.handBackUnchanged(ticket, before, failed.session, failed.said);
		}
		return NEXT;
	}

	private async askAbout(
		ticket: Ticket,
		before: string,
		questions: readonly Question[],
		round: number,
		session: string
	) {
		const limit = this.setup.limits.questionRounds;
		if (round <= limit) {
			const asked = `it asked ${String(questions.length)} question${questions.length === 1 ? '' : 's'}, round ${String(round)}`;
			await this.handBack(
				ticket,
				before,
				{
					// the mark is how the next run counts the question rounds
					mark: QUESTIONS_MARK,
					sentence: `Nightjar needs answers before it builds this Ticket (round ${String(round)}).`,
					cause: questionList(questions)
				},
				'answer',
				'question',
				asked,
				session
			);
			return;
		}
		const asked = questions.map((q, i) => `${String(i + 1)}. ${q.question}`).join('\n');
		await this.handBack(
			ticket,
			before,
			{
				sentence: `Nightjar asked about this Ticket ${String(limit)} times and still has questions, so it needs a person.`,
				cause: asked
			},
			'human',
			'question',
			`still unclear after ${String(limit)} question rounds, so a person builds it`,
			session
		);
	}

	// The quick command and its Quick rounds while it fails, the repo's check, the fix rounds while it fails, and the Ticket's one commit.
	private async checkAndCommit(
		ticket: Ticket,
		before: string,
		o: {
			readonly sessionId: string;
			readonly summaries: readonly string[];
			readonly cost: number;
			readonly test?: string;
			readonly assumptions?: readonly string[];
			// the test files the build Session says show an acceptance criterion, each with it
			readonly tests?: readonly TestNamed[];
			// the pages the build Session named for the capture, kept as trailers on the Ticket's commit
			readonly pages?: readonly Page[];
			// the build Session's evidence that the branch already does what the Ticket asks, when it said so in place of building
			readonly alreadyDone?: string;
			readonly resumed?: FixWork['resumed'];
		}
	): Promise<Step> {
		const { sessionId, test } = o;
		// the quick command and its Quick rounds, then the check, come first in the fix rounds' own hands, as after every Session
		const checked = await this.fixUntilGreen({
			ticket: ticket.id,
			name: hash(ticket.id),
			sessionId,
			cap: this.setup.limits.ticketUsd,
			spent: o.cost,
			of: { kind: 'build' as const, ...this.output },
			...(o.resumed === undefined ? {} : { resumed: o.resumed })
		});
		// the work is red and its Session is lost, so the Ticket is built again, once: the build loop takes it next
		if (checked.notResumed === true && !this.rebuilt.has(ticket.id)) {
			this.rebuilt.add(ticket.id);
			const said = `the Session of its fix round was not resumed: ${NOT_RESUMED}`;
			await this.throwAway(before, ticket.id, said);
			this.deps.say(`${hash(ticket.id)}: ${said}; building the Ticket again`);
			return NEXT;
		}
		// a pause after a green check is the run's once the Ticket is committed
		const proved =
			checked.halt === undefined && checked.check.ok
				? await this.proveWithRound(ticket, before, sessionId, checked)
				: { fixed: checked };
		const { fixed } = proved;
		const summaries = [...o.summaries, ...fixed.summaries];
		const summary = withEvidence(summaries.join('\n\n'), o.alreadyDone);
		if (fixed.halt !== undefined) {
			// the build's Session ran, so a Usage reserve that refuses its Quick or fix round keeps its work too
			if (keepsWork(fixed.halt, o.resumed !== undefined, true)) {
				await this.keepCut({
					work: 'ticket',
					ticket: ticket.id,
					session: sessionId,
					spent: fixed.spent,
					rounds: fixed.rounds ?? 0,
					quickRounds: fixed.quickRounds ?? 0,
					summaries,
					...(test === undefined ? {} : { test })
				});
			} else {
				await this.throwAway(before, ticket.id, haltWhy(fixed.halt));
			}
			return fixed.halt;
		}
		// the build Session's Assumptions, then each Quick and fix round's in order, an exact repeat kept once
		const assumptions = [...new Set([...(o.assumptions ?? []), ...(fixed.assumptions ?? [])])];
		const shown = await this.testsShown(ticket, before, o.tests);
		if (
			!(await this.tree.commitTicket(
				ticket.id,
				ticket.title,
				summary,
				sessionId,
				undefined,
				assumptions,
				o.pages,
				shown,
				// the branch as it stands is the Ticket's work when Nightjar's check is green on it: the commit then has no change in it
				o.alreadyDone !== undefined && fixed.check.ok
			))
		) {
			await this.handBackUnchanged(ticket, before, sessionId, {
				summary: summaries.join('\n\n'),
				...alreadyDoneOf(o)
			});
			return NEXT;
		}
		const already = await this.alreadyDoneBy(o, before);
		return this.committed(ticket, sessionId, fixed, test, proved.after, already);
	}

	// The Ticket's Proof run once its check is green, and, when it leaves a file not proven, the Ticket's one Proof round (GLOSSARY.md): its Session resumed with those files and the Proof run's report of them, within what is left of the Ticket's cap and of the day, counted as no fix round. A round that changed files gets the quick command, the check and its fix rounds, logged under it, and then the Proof run once more. A file still not proven keeps the reason the round gave for it. Proof stops no build: a round that gave up, failed, was paused, or left the check red is undone, so the Ticket commits the green work from before it with the first Proof run's results, and a pause in it (`after`) comes once the Ticket is committed. Only a person's stop is a halt before the commit, as in any Session.
	private async proveWithRound(
		ticket: Ticket,
		before: string,
		sessionId: string,
		fixed: FixEnd
	): Promise<{ readonly fixed: FixEnd; readonly after?: Halt }> {
		const first = await this.proofRunOf(ticket.id, before);
		if (first === null) return { fixed };
		if (first === 'stopped') return { fixed: { ...fixed, halt: { kind: 'aborted' } } };
		const notProven = first.results.filter((r) => r.verdict === 'not proven').map((r) => r.file);
		const keepFirst = (spent: number, after?: Halt) => {
			this.noteProof(ticket.id, first.commit, first.results);
			return { fixed: { ...fixed, spent }, ...(after === undefined ? {} : { after }) };
		};
		if (notProven.length === 0) return keepFirst(fixed.spent);
		const name = hash(ticket.id);
		const allowance = allowanceOf(this.deps);
		const cap = this.setup.limits.ticketUsd;
		// what is left of the Ticket's cap, and of the day's limit, is the most the round may spend
		const dayLeft = this.setup.limits.dailyUsd - this.deps.spend.today(this.deps.now());
		const budget = Math.min(allowance(cap, fixed.spent).usd, dayLeft);
		if (!allowance(budget, 0).enough) {
			this.deps.say(
				`${name}: ${String(notProven.length)} test file(s) pass on the base, and what is left of the Ticket's cap or the day leaves no room for a Proof round`
			);
			return keepFirst(fixed.spent);
		}
		this.deps.say(
			`${name}: ${String(notProven.length)} test file(s) pass on the base, Proof round`
		);
		const mark = await this.tree.snapshot();
		const of = { kind: 'build' as const, ...this.output };
		// a Try after a Passing fault starts again from the green work the Ticket had before the round
		const { answer: got, usd } = await runSession<FixOutcome>(
			runnerOf(this.deps, this.setup, this.tree),
			{
				name,
				start: { kind: 'resume', sessionId },
				reset: { to: 'snapshot', mark },
				usd: budget,
				line: { step: 'proof', ticket: ticket.id },
				building: (id, attempt) =>
					this.building(ticket.id, 'proof', id, { round: null, rounds: null }, attempt),
				request: (t) =>
					this.deps.codingAgent.fix({
						kind: 'fix',
						at: this.tree.at,
						of,
						resume: t.sessionId,
						round: 1,
						tail: proofReport(first.commands, notProven),
						proof: { files: notProven },
						budgetUsd: t.budgetUsd
					}),
				outcome: (answer, retried) => {
					if (answer.kind === 'paused') return { outcome: `paused: ${answer.why}`, end: 'paused' };
					if (answer.kind === 'failed' && retried)
						return { outcome: `failed: ${answer.why}`, end: 'failed' };
					return {
						outcome: `proof round${answer.kind === 'fixed' ? '' : ' gave up'}`,
						end: fixRoundEnd(answer.kind)
					};
				},
				log: (entry) => {
					this.log(entry);
				}
			}
		);
		const spent = fixed.spent + usd;
		if (got.kind === 'paused') {
			await this.tree.restore(mark);
			return keepFirst(spent, { kind: 'paused', why: got.why, ...pauseFacts(got) });
		}
		if (got.kind === 'aborted') return { fixed: { ...fixed, spent, halt: { kind: 'aborted' } } };
		if (got.kind !== 'fixed') {
			await this.tree.restore(mark);
			return keepFirst(spent);
		}
		// the reasons the round gave, for the files it was handed alone
		const reasons = new Map(
			(got.notProven ?? [])
				.map((n) => ({ file: n.file.replace(/^\.\//, ''), reason: n.reason }))
				.filter((n) => notProven.includes(n.file))
				.map((n) => [n.file, n.reason])
		);
		const withRound = (end: FixEnd): FixEnd => ({
			...end,
			summaries: [...fixed.summaries, got.summary, ...end.summaries],
			assumptions: [
				...(fixed.assumptions ?? []),
				...(got.assumptions ?? []),
				...(end.assumptions ?? [])
			]
		});
		// a round that only said why changed nothing for the check or the base to see
		if ((await this.tree.snapshot()) === mark) {
			this.noteProof(ticket.id, first.commit, withReasons(first.results, reasons));
			return { fixed: withRound({ ...fixed, spent, summaries: [], assumptions: [] }) };
		}
		const checked = await this.fixProof({
			ticket: ticket.id,
			name,
			sessionId,
			cap,
			spent,
			of
		});
		if (checked.halt?.kind === 'aborted') {
			return { fixed: { ...fixed, spent: checked.spent, halt: checked.halt } };
		}
		if (checked.halt !== undefined || !checked.check.ok) {
			this.deps.say(
				`${name}: the check ${checked.halt === undefined ? 'stayed red' : 'was paused'} after the Proof round, so the Ticket keeps its work from before it`
			);
			await this.tree.restore(mark);
			return keepFirst(checked.spent, checked.halt);
		}
		const again = await this.proofRunOf(ticket.id, before);
		if (again === 'stopped') return { fixed: { ...withRound(checked), halt: { kind: 'aborted' } } };
		// a second run that gave nothing leaves the first run's verdicts standing
		this.noteProof(
			ticket.id,
			again?.commit ?? first.commit,
			withReasons(again?.results ?? first.results, reasons)
		);
		return { fixed: withRound(checked) };
	}

	// The `tests` entries kept as `Factory-Test` trailers; none for a repo without `tests` or a note Workflow.
	private async testsShown(
		ticket: Ticket,
		before: string,
		named: readonly TestNamed[] | undefined
	): Promise<TestShown[]> {
		const tests = this.setup.tests ?? [];
		if (named === undefined || !this.proves()) return [];
		const present = await this.presentSince(before);
		const covered = testsToProve(present, tests).flatMap((g) => g.files);
		return keptTests(named, covered, criteriaOf(ticket.body));
	}

	// The `tests` entries of a Review round kept as `Factory-Test` trailers: a test file the round changed, with each criterion it names of a built Ticket.
	private async roundShown(
		before: string,
		named: readonly RoundTestNamed[]
	): Promise<TicketTest[]> {
		if (named.length === 0) return [];
		const present = await this.presentSince(before);
		const covered = testsByEntry(present, this.setup.tests ?? []).flatMap((g) => g.files);
		return this.verifierTargets(this.builtTickets()).flatMap(({ ticket, body }) => {
			const own = named.filter((n) => n.ticket === ticket);
			// one criterion at a time, as keptTests keeps one entry per file and a round's file may show several
			return criteriaOf(body)
				.flatMap((criterion) => keptTests(own, covered, [criterion]))
				.map((shown) => ({ ticket, ...shown }));
		});
	}

	// Whether this build runs Proof: a repo with `tests`, whose Workflow writes code.
	private proves(): boolean {
		return (this.setup.tests ?? []).length > 0 && this.output.output !== 'note';
	}

	// The files changed since `before` that are still there: a deleted one has nothing to run, so it shows no criterion either; filesSince lists it, read does not find it.
	private async presentSince(before: string): Promise<string[]> {
		const changed = await this.tree.filesSince(before);
		const found = await Promise.all(changed.map((file) => this.tree.read(file)));
		return changed.filter((_, i) => found[i] !== null);
	}

	// A Review round's Proof run (GLOSSARY.md): the test files it added or changed, on the base, before the next Review. No Proof round follows.
	private async proveRound(round: number, before: string): Promise<void> {
		const run = await this.proofRunOf(this.feature.id, before, true);
		// the round is committed, so a stop is for the Review after it to end on
		if (run === null || run === 'stopped') return;
		const results = roundResults(
			run.results,
			await this.proofsFor(this.builtTickets()),
			await this.tree.testsShown(),
			round,
			this.feature.id
		);
		for (const ticket of new Set(results.map((r) => r.ticket))) {
			this.noteProof(
				ticket,
				run.commit,
				results.filter((r) => r.ticket === ticket),
				round
			);
		}
	}

	// The Proof round's quick command, check and fix rounds: shown as the Ticket's, and logged under the Proof round.
	private async fixProof(o: FixWork): Promise<FixEnd> {
		const ended = await fixUntilGreen(
			{
				deps: this.deps,
				setup: this.setup,
				tree: this.tree,
				building: (ticket, session, rounds, attempt) =>
					this.building(ticket, 'fix', session, rounds, attempt),
				quicking: (ticket, session, rounds, attempt) =>
					this.building(ticket, 'quick', session, rounds, attempt),
				rerunning: (ticket, session) => this.rerunning(ticket, session),
				setupAgain: this.setupAgain,
				log: (entry) => this.log({ ...entry, step: 'proof' }),
				note: this.note,
				checks: this.checks
			},
			o
		);
		this.noteCheck(o.ticket, ended);
		return ended;
	}

	// The winning Take's Proof run, with no Proof round.
	private async prove(ticket: Ticket, before: string): Promise<void> {
		const run = await this.proofRunOf(ticket.id, before);
		// the Take is committed, so a stop is for the build loop to end on
		if (run !== null && run !== 'stopped') this.noteProof(ticket.id, run.commit, run.results);
	}

	// The Proof run (src/proof.ts) of the work since `before`, its results under `ticket`; null when there is nothing to prove, and `stopped` when a person stopped the work while it waited for the base worktree or a Turn. A Review round's (`round`) runs its test files though it changed nothing else.
	private async proofRunOf(
		ticket: ItemId,
		before: string,
		round = false
	): Promise<(ProofRunEnd & { readonly commit: string }) | 'stopped' | null> {
		const tests = this.setup.tests ?? [];
		if (!this.proves()) return null;
		let commit: string;
		let changed: string[];
		let featureFiles: string[];
		try {
			commit = await this.tree.baseCommit();
			changed = await (round ? this.presentSince(before) : this.tree.filesSince(before));
			featureFiles = await this.tree.branchFiles();
		} catch (fault) {
			this.deps.say(
				`${ticket}: the Proof run could not read the branch: ${fault instanceof Error ? fault.message : String(fault)}`
			);
			return null;
		}
		let ran: ProofRunEnd;
		try {
			ran = await proofRun(
				{ ...this.inBaseWorktree('proofRun'), say: this.deps.say },
				{
					ticket,
					tests,
					changed,
					...(round ? { testsAlone: true as const } : {}),
					featureFiles,
					from: this.tree.at.folder,
					commit,
					root: this.setup.root,
					worktrees: this.setup.worktrees,
					gitEnv: this.setup.env,
					runEnv: envOf(this.setup),
					...(this.setup.setupCommand === undefined
						? {}
						: { setupCommand: this.setup.setupCommand }),
					...(this.setup.loadFailure === undefined ? {} : { loadFailure: this.setup.loadFailure })
				}
			);
		} catch (fault) {
			if (fault instanceof LeftLine) return 'stopped';
			throw fault;
		}
		return ran.results.length === 0 ? null : { ...ran, commit };
	}

	// What a Proof run and the Verifier's specs (`run`) run on: the base worktree in its turn and, with it held, a Turn of the run's for each `tests` command and none for `setup`. A stop ends a wait for either, and each wait is told.
	private inBaseWorktree(run: 'proofRun' | 'verifier') {
		const { deps, setup } = this;
		const { signal } = setup;
		const tell = this.checks.waits;
		const runCheck: RunCheck = (command, cwd, env) =>
			inTurn(deps.turns, { kind: 'baseWorktree', signal }, run, tell, () =>
				deps.runProof(command, cwd, env)
			);
		const turns: BaseTurns = {
			take: async (use, stop) => {
				try {
					return await deps.baseTurns.take(
						() => {
							tell(null);
							return use();
						},
						stop,
						() => {
							tell({ run, on: 'worktree' });
						}
					);
				} finally {
					tell(null);
				}
			}
		};
		return {
			openBaseWorktree: deps.openBaseWorktree,
			runSetup: deps.runSetup,
			runCheck,
			turns,
			signal
		};
	}

	// The Proof results of the Tickets built on the branch: this run's, and an earlier run's from the Logbook for a Ticket this run did not prove, with a Review round's in place of the one for its file, each with the criteria its file shows read back from the branch's trailers, so a Take's winner and an earlier run's commit show it too.
	private async proofsFor(built: readonly Ticket[]): Promise<ProofResult[]> {
		const earlier = this.deps.logbook.read(this.feature.id) ?? [];
		return withCriteria(
			proofsOf(
				this.proofs,
				earlier,
				built.map((t) => t.id),
				this.feature.id
			),
			await this.tree.testsShown()
		);
	}

	// Keeps a Ticket's last Proof run, or a Review round's results for it, for the draft and the Logbook; advisory only.
	private noteProof(
		ticket: ItemId,
		commit: string,
		results: readonly ProofResult[],
		round?: number
	): void {
		this.proofs.push(...results);
		this.note({
			kind: 'proof',
			ticket,
			base: commit,
			...(round === undefined ? {} : { round }),
			...proofCounts(results),
			files: results.map((r) => ({
				file: r.file,
				verdict: r.verdict,
				...(r.reason === undefined ? {} : { reason: r.reason })
			}))
		});
	}

	// The Ticket's commit is on the branch: it is built, and the run stops on a red check, else on `halt`, a pause or a stop that came after the commit, else runs the Steps after it.
	private async committed(
		ticket: Ticket,
		sessionId: string,
		fixed: FixEnd,
		test?: string,
		halt?: Halt,
		// the commit has no change in it: the branch already did the Ticket's work, and the check is green on it
		alreadyDone = false
	): Promise<Step> {
		const { check } = fixed;
		const commit = await this.tree.head();
		this.note({
			kind: 'ticketBuilt',
			commit,
			...(alreadyDone ? { alreadyDone: true as const } : {}),
			ticket: ticket.id,
			session: sessionId
		});
		this.built.add(ticket.id);
		if (test !== undefined) this.tests.set(ticket.id, test);
		if (this.shown?.kind === 'building') {
			// no round of its own any more, so it is not counted as another fix round
			const { retry: _retry, ...shown } = this.shown;
			this.deps.status.doing({
				...shown,
				step: 'build',
				round: null,
				rounds: null,
				tickets: progress(this.tickets, this.built, null)
			});
		}
		this.deps.status.happened({ kind: 'built', feature: this.feature.id, ticket: ticket.id });
		await this.noteBuilding(ticket, { built: true });
		// later Tickets would build on red, so the run stops here and a person looks
		if (!check.ok) {
			return {
				kind: 'red',
				tail: check.excerpt ?? check.tail,
				rounds: fixed.rounds ?? 0,
				...(fixed.stop === undefined ? {} : { stop: fixed.stop }),
				...(check.broken === true ? { broken: true } : {}),
				...(check.failing === undefined || check.failing.length === 0
					? {}
					: { failing: check.failing }),
				...(fixed.ownOnBase === undefined ? {} : { ownOnBase: fixed.ownOnBase }),
				commit
			};
		}
		if (halt !== undefined) return halt;
		return this.steps === null ? NEXT : this.runSteps(this.steps, ticket);
	}
	// Whether the Ticket just committed is one the branch already did: its Session said so, and the commit changes no file against `before`.
	private async alreadyDoneBy(said: { readonly alreadyDone?: string }, before: string) {
		return said.alreadyDone !== undefined && (await this.tree.filesSince(before)).length === 0;
	}

	// A Ticket's or a Step's Quick rounds show and are logged as their own kind of Session; the fix rounds too.
	private async fixUntilGreen(o: FixWork): Promise<FixEnd> {
		const ended = await fixUntilGreen(
			{
				deps: this.deps,
				setup: this.setup,
				tree: this.tree,
				building: (ticket, session, rounds, attempt) =>
					this.building(ticket, 'fix', session, rounds, attempt),
				quicking: (ticket, session, rounds, attempt) =>
					this.building(ticket, 'quick', session, rounds, attempt),
				rerunning: (ticket, session) => this.rerunning(ticket, session),
				setupAgain: this.setupAgain,
				log: (entry, work) => {
					this.log(entry, work, o.stepRound);
				},
				note: this.note,
				checks: this.checks
			},
			o
		);
		this.noteCheck(o.ticket, ended);
		return ended;
	}

	// The tests a check showed red that its re-run did not, for the pull request's check section, and the Base failures a check passed on, for its Red on the base too section.
	private noteCheck(ticket: ItemId | null, ended: FixEnd): void {
		if (ended.flaky !== undefined) this.flaky.push({ ticket, tests: ended.flaky });
		if (ended.base !== undefined) {
			const tests = this.baseRed.get(ended.base.commit) ?? new Set<string>();
			for (const test of ended.base.tests) tests.add(test);
			this.baseRed.set(ended.base.commit, tests);
		}
	}

	// Forgets the Base failures an earlier check passed on whose files the branch has changed since: the later checks held the Feature to those tests, so nothing excuses them any more (docs/adr/0070).
	private async dropOwnFailures(): Promise<void> {
		if (this.baseRed.size === 0) return;
		const changed = new Set(await this.tree.branchFiles());
		for (const [commit, tests] of this.baseRed) {
			for (const test of tests) if (inChange(test, changed)) tests.delete(test);
			if (tests.size === 0) this.baseRed.delete(commit);
		}
	}

	// The Base failures the Feature's checks passed on, by base commit; while any remain, the Feature is not complete.
	private baseFailures(): BaseFailures[] {
		return [...this.baseRed].map(([commit, tests]) => ({ commit, tests: [...tests] }));
	}

	// The check run again before a fix round, shown as the work it belongs to, with no round of its own.
	private rerunning(ticket: ItemId | null, session: string): void {
		this.building(ticket, 'rerun', session, { round: null, rounds: null });
	}

	private building(
		ticket: ItemId | null,
		step:
			| 'build'
			| 'quick'
			| 'rerun'
			| 'fix'
			| 'proof'
			| 'step'
			| 'feedback'
			| 'reviewRound'
			| 'preflight'
			| 'verify',
		session: string,
		rounds: { readonly round: number | null; readonly rounds: number | null },
		attempt = 1,
		stepName?: string
	) {
		this.ledger.started();
		this.session = session;
		this.shown = this.show({
			ticket,
			step,
			...rounds,
			...(attempt > 1 ? { retry: { attempt, of: TRIES } } : {}),
			...(stepName === undefined ? {} : { stepName }),
			session,
			tickets: progress(this.tickets, this.built, ticket)
		});
		this.deps.status.doing(this.shown);
	}

	// The Workflow's capture of the Feature's pages, when it has one: the screenshots taken and not taken, none when it has no capture or skipped it. Advisory: it changes no Signal and posts no comment.
	private async captureEvidence(): Promise<Captured | null> {
		const flow = this.workflow?.workflow;
		if (flow?.capture === undefined || flow.serve === undefined) return null;
		const { deps, setup } = this;
		const evidence = await takeEvidence({
			capture: deps.capture,
			serve: deps.serve,
			say: deps.say,
			note: this.note,
			feature: this.feature.id,
			command: flow.serve,
			config: flow.capture,
			folder: this.tree.at.folder,
			env: envOf(setup),
			port: servePort(setup.portEnv),
			browser: findBrowser(setup.env),
			files: () => this.tree.branchFiles(),
			named: () => this.tree.pages()
		});
		return evidence?.kind === 'captured' ? evidence : null;
	}

	// The Code host's links to the screenshots the capture took, so the draft shows them; null when it took none or the Code host cannot attach them. Advisory: a Code host that throws leaves each screenshot not attached, with why.
	private async attachEvidence(captured: Captured | null): Promise<readonly EvidenceLink[] | null> {
		const { codeHost, say } = this.deps;
		if (captured === null || codeHost.attachEvidence === undefined) return null;
		const files = takenFiles(captured);
		if (files.length === 0) return null;
		const { folder, branch } = this.tree.at;
		let links: readonly EvidenceLink[];
		try {
			links = await codeHost.attachEvidence(folder, branch, files);
		} catch (fault) {
			const why = fault instanceof Error ? fault.message : String(fault);
			links = files.map((file) => ({ file, why }));
		}
		// a Code host that attaches to the draft itself answers nothing before the draft opens, and is asked again once it has (attachToDraft)
		if (links.length === 0) return links;
		const attached = links.filter((l) => 'url' in l).length;
		const id = hash(this.feature.id);
		say(`${id}: attached ${String(attached)} of ${String(files.length)} screenshots to the draft`);
		const missed = links.find((l) => 'why' in l);
		if (missed !== undefined && 'why' in missed) say(`${id}: not attached: ${missed.why}`);
		else if (attached < files.length) say(`${id}: not attached: ${NOT_ATTACHED}`);
		return links;
	}

	// A Code host that attaches the screenshots to the pull request itself, as Azure Repos does, had no draft to attach them to before this build opened it, and answered for none of them: it is asked again now the draft is open, and the body's Evidence section shows what it attached. Answers the body the draft is left with.
	private async attachToDraft(
		pull: Pull,
		body: string,
		captured: Captured | null,
		attached: readonly EvidenceLink[] | null
	): Promise<string> {
		if (captured === null || attached === null || attached.length > 0) return body;
		const again = await this.attachEvidence(captured);
		if (again === null || again.length === 0) return body;
		const ref = (n: ItemId) => this.deps.tracker.reference(n).text;
		const before = evidenceSection(captured, ref, attached);
		const after = evidenceSection(captured, ref, again);
		if (before === null || after === null) return body;
		const edited = body.replace(before, () => after);
		if (edited !== body) await this.deps.codeHost.editBody(pull, edited);
		return edited;
	}

	private async finish(last: Step): Promise<FeatureOutcome> {
		const { tracker, codeHost } = this.deps;
		const id = this.feature.id;
		const left = waiting(this.tickets, this.built);
		let paused: Pause | null =
			last.kind === 'paused' ? this.withWork({ why: last.why, ...pauseFacts(last) }) : null;
		this.place = { kind: 'pull' };
		if (this.aborted || last.kind === 'aborted') return this.stopped();
		if (paused) this.pause(paused);
		// read before the Review, so none is spent on work that will get no draft
		const ended = await this.endedByPerson();
		if (ended !== null) return this.endForPerson(ended, paused);
		const repeated =
			last.kind === 'repeated'
				? `${String(last.tickets.length)} Tickets in a row failed with the same reason, ${last.tickets.map(hash).join(', ')}: ${last.why}.\n\n`
				: '';
		if ((await this.tree.ahead()) === 0) {
			if (paused) {
				await this.letGo(this.pausedEnd(paused.why, this.pausedUntil(paused)));
				return { kind: 'paused', ...paused };
			}
			// a Lone issue that fails the Ticket contract is its own Feature: the one comment names its faults, and its Next step is an edit of its body
			const loneFaults = this.feature.lone === true ? this.contractFaults.get(id) : undefined;
			const next =
				loneFaults === undefined
					? featureAfterRunStep(this.setup.signals, {
							waiting: left,
							red: false,
							contract: [...this.contractFaults.keys()]
						})
					: loneContractStep(this.setup.signals);
			const why =
				last.kind === 'repeated'
					? `Tickets keep failing: ${last.why}`
					: loneFaults === undefined
						? 'it built nothing'
						: `it fails the Ticket contract: ${loneFaults.join(' ')}`;
			const cause: Cause =
				last.kind === 'repeated'
					? REPEATED_CAUSE
					: loneFaults === undefined
						? this.ticketsCause(left)
						: 'contract';
			const outside = this.blockedOf(left);
			const blocking = this.blockingRecord(left, {
				red: false,
				repeated: last.kind === 'repeated'
			});
			this.deps.status.happened({
				kind: 'needs-info',
				feature: id,
				ticket: null,
				why,
				next,
				cause,
				...blocking
			});
			this.note({ kind: 'handed', to: 'needsInfo', why, cause, ...blocking });
			const waitsOn = last.kind === 'repeated' ? null : blockingHeadline(outside, hash);
			const nothing: Ask =
				loneFaults === undefined
					? {
							sentence:
								last.kind === 'repeated'
									? 'Nightjar stopped building this Feature and built nothing.'
									: `Nightjar built nothing for this Feature.${waitsOn === null ? '' : ` ${waitsOn}`}`,
							cause: `${repeated}${waitingList(left, hash, this.blocked, this.contractFaults)}`,
							next
						}
					: {
							sentence: 'Nightjar built nothing: this issue does not meet the Ticket contract.',
							cause: loneFaults.map((f) => `- ${f}`).join('\n'),
							next
						};
			await this.letGo(this.askEnd('needsInfo', nothing, cause, loneFaults));
			return { kind: 'nothing', waiting: left };
		}

		const red =
			last.kind === 'red'
				? {
						ticket: [...this.built].at(-1) ?? '',
						tail: last.tail,
						commit: last.commit,
						rounds: last.rounds,
						...(last.stop === undefined ? {} : { stop: last.stop }),
						...(last.broken === true ? { broken: true as const } : {}),
						...(last.failing === undefined ? {} : { failing: last.failing }),
						...(last.ownOnBase === undefined ? {} : { ownOnBase: last.ownOnBase })
					}
				: null;
		const done = [...this.built].flatMap((n) => this.tickets.filter((t) => t.id === n));
		// the Evidence, on the conditions a Review round runs on, before the Review's first Session
		const captured =
			left.length === 0 && red === null && paused === null ? await this.captureEvidence() : null;
		let review: Review | 'off' | null = 'off';
		let open: ReviewLeftOpen | null = null;
		let declined: readonly Declined[] = [];
		let reviewSessions: readonly ReviewSession[] | 'off' = 'off';
		// a Review round a run before kept goes on where it was cut, with the issues of the Review that asked for it; no Review runs before it
		const cutRound =
			left.length === 0 && red === null && paused === null
				? await this.resuming((c) => c.work === 'reviewRound')
				: null;
		if (this.held?.work === 'reviewRound' && paused === null) {
			await this.dropHeld('the Feature no longer goes on to its Review rounds');
		}
		// the decisions people made on the pull request, which every Review of the run is told and the body lists
		if (cutRound !== null || this.setup.review?.enabled !== false) {
			this.settled = await this.readSettled();
		}
		// the issues the last hand-back left a Session, which a Review of the whole branch might not find again: this build's first round is given them, and the first Review reads what it left
		const carried =
			cutRound === null && left.length === 0 && red === null && paused === null
				? await this.issuesCarried()
				: [];
		if (cutRound !== null || carried.length > 0) {
			const rounds = await this.reviewRounds(
				{ review: null, usd: 0 },
				done,
				cutRound ?? undefined,
				carried
			);
			review = rounds.review;
			open = rounds.open;
			declined = rounds.declined;
			reviewSessions = rounds.sessions;
			if (rounds.stopped) return this.stopped();
			if (rounds.paused !== null) {
				paused = this.withWork(rounds.paused);
				this.pause(paused);
			}
		} else if (this.setup.review?.enabled !== false) {
			// only this first Review gets the Evidence: a Review round may change the code after it
			const evidence = captured === null ? null : reviewEvidence(captured, this.tree.at.folder);
			const reviewed = this.costs.length;
			const got = await this.review(done, [], evidence ?? undefined);
			const usd = this.spentSince(reviewed, 'review');
			// a Review stopped with Ctrl-C does not end the run on its own: it is past its last Ticket, and the draft still goes up. One stopped from the Fleet ends it below.
			this.noteStopIfAborted();
			if (got !== null && 'paused' in got) {
				// the pull request's Paused section says why, so it gets no Review section
				if (paused === null) {
					paused = this.withWork(got.paused);
					this.pause(paused);
				}
			} else if (left.length === 0 && red === null && paused === null) {
				const rounds = await this.reviewRounds({ review: got, usd }, done);
				review = rounds.review;
				open = rounds.open;
				declined = rounds.declined;
				reviewSessions = rounds.sessions;
				// a round a person stopped ends the run as any Session they stop does
				if (rounds.stopped) return this.stopped();
				if (rounds.paused !== null) {
					paused = this.withWork(rounds.paused);
					this.pause(paused);
				}
			} else {
				review = got;
				reviewSessions = [{ kind: 'review', review: got, usd }];
				// a stop on a red check or waiting Tickets runs no Review round, but a person's issues are theirs to settle whatever stopped the build; an advisory Review (review.fixRounds 0) hands over nothing
				if (paused === null && this.setup.review?.fixRounds !== 0) open = personsLeft(got);
			}
		}
		// a Stop from the Fleet that came since, as in a Review, leaves the Feature waiting on the person as one in a Ticket does, with nothing pushed: the next Go reviews the branch again
		if (this.fleetStopped) return this.stopped();
		this.place = { kind: 'pull' };
		// read again, as the Review and its rounds take long enough for a person to merge meanwhile
		const endedSince = await this.endedByPerson();
		if (endedSince !== null) return this.endForPerson(endedSince, paused);
		const carries = this.answered === null ? 'build' : 'feedbackRound';
		const of = { feature: id, note: this.note };
		const pushed = await pushBranch(this.deps, this.tree, of, carries);
		if (pushed.kind === 'diverged') {
			const { side, secret } = pushed;
			const branch = this.tree.at.branch;
			branchMovedHappened(this.deps, id, branch, side, this.setup.signals, secret);
			// the Feature is now with a person, with no Go even when the run paused; the Status note stays as it was, but for a secret the Code host found, which says so in the note and the comment
			await this.letGo(
				secret === undefined
					? {
							signal: 'human',
							note: null,
							comment: branchMovedComment(this.setup.signals, branch, side)
						}
					: this.askEnd(
							'human',
							secretFoundAsk(this.setup.signals, branch, side, secret, this.pullUrl ?? undefined),
							'secretFound'
						)
			);
			// no kept Session goes on in a branch that is now a person's
			await this.tree.writeCutNote(null);
			return { kind: 'diverged', side: pushed.side };
		}
		if (pushed.kind === 'fault') throw pushed.fault;
		// the screenshots go where the draft can show them, once the branch is pushed and the draft is sure to be written
		const attached = await this.attachEvidence(captured);
		// every Ticket built and the check green, but for Base failures, which keep the Feature from complete
		const whole = left.length === 0 && red === null && paused === null;
		await this.dropOwnFailures();
		const onBase = this.baseFailures();
		const complete = whole && onBase.length === 0;
		const ids = done.map((t) => t.id);
		const workflow = this.steps?.section(ids, (n) => tracker.reference(n).text) ?? null;
		// every round the branch had, from the ledger, so a run without one still shows the earlier ones
		const rounds = feedbackRounds(this.deps.spend.entries(), this.setup.repo, this.tree.at.branch);
		const pausedUntil = paused === null ? undefined : this.pausedUntil(paused);
		// what hands the Feature to a person, if anything; its sentence is the one the comment, the Status note and the pull request body all open with
		const handsReview = open !== null && review !== null && review !== 'off';
		const noteName =
			complete && this.workflow?.workflow.output === 'note' ? this.workflow.name : null;
		// what the Tickets left waiting wait on outside the Feature, which a stop on waiting Tickets names as its cause
		const blocked = this.blockedOf(left);
		const waitsOn =
			red === null && last.kind !== 'repeated'
				? blockingHeadline(blocked, (n) => tracker.reference(n).text)
				: null;
		// one sentence, naming Tickets by the Tracker's reference, so the comment and the Status note read identically; the pull request body says it in the past tense, and leaves out what the Tickets wait on, which is the Feature's state and goes stale
		const stops = !paused && (left.length > 0 || red !== null || repeated !== '');
		// a Lone issue that fails the Ticket contract, on a branch that holds commits already (a person's, or an earlier run's), is handed back as with nothing ahead: its faults, and an edit of its body as the Next step
		const loneFaults =
			this.feature.lone === true && red === null && last.kind !== 'repeated'
				? this.contractFaults.get(id)
				: undefined;
		const stoppedIn = (tense: Tense) =>
			loneFaults !== undefined
				? `${tense === 'now' ? 'Stopped' : 'it stopped'}: this issue does not meet the Ticket contract.`
				: stoppedSentence(
						{
							left,
							red,
							repeated: last.kind === 'repeated' ? last.why : null,
							name: (n) => tracker.reference(n).text,
							lone: this.feature.lone === true
						},
						tense
					);
		const stopped = stops ? `${stoppedIn('now')}${waitsOn === null ? '' : ` ${waitsOn}`}` : null;
		// what the pushed branch changes that no Ticket asked for, found by this code and never by a Session (docs/adr/0050); it runs whether the Review or Publish is on or off
		const tripped = await this.tripwires(done);
		// a paused run gets the Go back and checks again at its next push, so only a run that lets the Feature go hands it back for them, whatever else stopped it
		const handsTripwire = tripped.length > 0 && paused === null;
		// a stop records Blocking Features only when waiting on them is all that stopped it
		const blocking = stops
			? this.blockingRecord(left, { red: red !== null, repeated: last.kind === 'repeated' })
			: {};
		// what the run's end hands a person, one Hand-back step each
		const atEnd: readonly Move[] = [
			...(stops
				? [
						move('stop', {
							cause: this.stopCause(red, last.kind === 'repeated', left),
							...(red === null || red.ticket === '' ? {} : { ticket: red.ticket }),
							...blocking
						})
					]
				: []),
			...(handsTripwire
				? [move('tripwire', { cause: 'tripwire', tripwires: steppedTripwires(tripped) })]
				: []),
			...(handsReview && review !== null && review !== 'off'
				? [move('review', { cause: 'review', issues: settledBy(review) })]
				: []),
			...(noteName === null ? [] : [move('note', { cause: 'note', workflow: noteName })])
		];
		// a Feedback round thrown away earlier in the run handed the Feature back as it ended, so on its own it asks nothing new here (`pullEnd`); beside another move it is a step too, as its request still stands
		const { feedbackHand } = this;
		// every move, in the fixed order of `STEP_RANK`: the first one's Cause is the hand-back's, and gives its Signal, sentence and comment
		const moves = rankSteps(
			atEnd.length === 0 || feedbackHand === null
				? atEnd
				: [...atEnd, move('feedback', { cause: 'changes' })]
		);
		const firstMove = moves[0]?.from ?? null;
		const handedIn = (tense: Tense) =>
			firstMove === 'stop'
				? stoppedIn(tense)
				: firstMove === 'tripwire'
					? tripwireSentence(tripped.length, tense)
					: firstMove === 'review' && open !== null
						? reviewSentence(open, tense)
						: firstMove === 'feedback' && feedbackHand !== null
							? tense === 'now'
								? feedbackHand.ask.sentence
								: asClause(feedbackHand.ask.sentence)
							: firstMove === 'note' && noteName !== null
								? noteSentence(noteName, tense)
								: null;
		// the branch was pushed, so its head is the draft's
		const head = await this.tree.head();
		// read from the branch's Ticket commits, so a Ticket an earlier run built is listed too
		const assumptions = await this.tree.assumptions();
		const unasked = unaskedChanges(await this.tree.branchEdits(), [
			this.feature.body,
			...done.map((t) => t.body)
		]);
		// what the build leaves to a person, which the Your move box lists: the last Review's issues still open, its criteria it could not verify, and how the Feature is handed back, by what the run's end leaves on it
		const lastReview =
			reviewSessions === 'off' ? undefined : reviewSessions.findLast((s) => s.kind === 'review');
		const openIssues = reviewSessions === 'off' ? [] : stillOpen(reviewSessions, this.settled);
		const personal = openIssues.filter((i) => i.fix === 'person');
		const unverified =
			lastReview?.kind === 'review'
				? (lastReview.review?.criteria ?? []).filter((c) => c.status === 'unverified')
				: [];
		// an agent's issue an unverified criterion made is asked once, by the criterion's own line
		const unfixed = openIssues.filter(
			(i) => i.fix !== 'person' && !unverified.some((c) => isUnverifiedIssue(i, c))
		).length;
		// the first move gives the Signal the hand-back leaves on
		const handBack: HandBack =
			firstMove === 'stop' || firstMove === 'feedback'
				? 'needsInfo'
				: firstMove === 'tripwire' || firstMove === 'review'
					? 'human'
					: noteName !== null
						? 'note'
						: paused !== null
							? 'paused'
							: feedbackHand !== null
								? 'needsInfo'
								: 'none';
		const leftSteps = leftBySteps(this.steps?.reports(ids) ?? []);
		const leftToAPerson: LeftToAPerson = {
			feature: tracker.reference(id).text,
			signals: this.setup.signals,
			handBack,
			tripwires: tripped,
			issues: personal.map((issue) => ({ issue })),
			// an agent's issue is a person's only once no Review round is left to fix it; a stopped build ran none
			unfixed: handsReview && !stops ? unfixed : 0,
			unverified,
			steps:
				leftSteps === 0 || this.steps === null
					? null
					: { workflow: this.steps.name, left: leftSteps },
			red:
				red === null
					? null
					: {
							ticket: tracker.reference(red.ticket).text,
							commit: red.commit,
							broken: red.broken === true
						},
			onBase: onBase.reduce((n, b) => n + b.tests.length, 0),
			waiting: left.map((w) => tracker.reference(w.id).text),
			note: noteName,
			paused: paused?.why ?? null
		};
		// the box the body opens with; while there is one, a hand-back's comment and Status note point to it in one line
		const box = yourMove(leftToAPerson);
		const body = pullBody({
			assumptions,
			unasked,
			tripwires: tripped,
			ended: endedLine(head, this.endedClause(handedIn('then'), paused?.why ?? null)),
			head,
			move: box,
			tracker,
			feature: this.feature,
			check: this.setup.check,
			complete,
			done,
			left,
			blocked: this.blocked,
			red,
			flaky: this.flaky,
			onBase,
			reviewSessions,
			declined,
			settled: this.settled,
			issuesLeft: issuesLeft(leftToAPerson),
			spent: this.costs.reduce((n, c) => n + c.usd, 0),
			costs: this.costs,
			titleOf: (id) => this.tickets.find((t) => t.id === id)?.title,
			paused: paused?.why ?? null,
			workflow,
			feedback: rounds.rounds === 0 ? null : feedbackSection(rounds, this.unanswered),
			note: this.workflow?.workflow.output === 'note' ? this.workflow.name : null,
			tests: done.flatMap((t) => {
				const test = this.tests.get(t.id);
				return test === undefined ? [] : [{ ticket: t.id, test }];
			}),
			proofs: await this.proofsFor(done),
			evidence: captured === null ? null : { captured, attached },
			takes: this.takes
		});
		const { pull, written } = await this.openDraft(body);
		// the Tickets whose commits the draft holds are in review; a refusal goes on to the next
		for (const t of done) await this.mirrorTicket(t.id, 'pull');
		const standing = await this.attachToDraft(pull, written, captured, attached);
		// every Ticket built and the check green: the merge closes the Feature with its Tickets, even while Base failures keep it from complete, as a red base is no reason to leave it open; a lone issue is its own Ticket, so it is named once
		const linked = [...new Set([...(whole ? [id] : []), ...done.map((t) => t.id)])];
		await codeHost.placeReferences(
			pull,
			linked.map((n) => tracker.reference(n))
		);
		await this.replyToFeedback();
		// where a person replies to each issue of the posted Review, read once for the body's Your move and the hand-back
		let places: readonly (ReplyPlace | undefined)[] | undefined;
		if (review !== 'off' && review) {
			const posted = await postReview(codeHost, pull, review);
			// the body was written before the review was posted, so it links the review now, and Your move each person's issue to its thread
			if (posted !== null && reviewSessions !== 'off') {
				const plain = reviewSection(reviewSessions, declined, undefined, this.settled);
				const section = reviewSection(reviewSessions, declined, posted.url, this.settled);
				let linkedBody = standing.replace(plain, () => section);
				if (personal.length > 0) places = await this.replyPlacesOf(pull, review);
				const plainMove = box;
				const linkedMove = yourMove({
					...leftToAPerson,
					posted: posted.url,
					issues: personal.map((issue) => {
						const url = places?.[review.issues.indexOf(issue)]?.url;
						return url === undefined ? { issue } : { issue, url };
					})
				});
				if (plainMove !== null && linkedMove !== null)
					linkedBody = linkedBody.replace(plainMove, () => linkedMove);
				if (linkedBody !== standing) await codeHost.editBody(pull, linkedBody);
			}
		}
		this.deps.say(`${hash(id)}: draft pull request ${pull.url}`);
		this.deps.status.happened({
			kind: 'pull',
			feature: id,
			title: this.feature.title,
			url: pull.url,
			startedAt: this.startedAt.toISOString(),
			tickets: {
				built: this.tickets.filter((t) => this.built.has(t.id)).length,
				total: this.tickets.length
			}
		});
		// each Tripwire the draft now shows a person, so the Case file and the Retro can tell what held the Feature
		if (handsTripwire) this.noteTripwires(tripped);
		// what hands the Feature to a person, with its own Next step: one new comment, and the Status note says it; the first move gives the comment, the Signal and the Cause, and the hand-back records every move as its steps
		let ask: HandsTo | null = null;
		const first = moves[0];
		let hand: Hand | null = null;
		if (first?.from === 'stop' && stopped !== null) {
			const waits = `${String(left.length)} Ticket${left.length === 1 ? '' : 's'} wait`;
			const branch = this.tree.at.branch;
			const next =
				loneFaults === undefined
					? featureAfterRunStep(this.setup.signals, {
							waiting: left,
							red: red !== null,
							broken: red?.broken === true,
							contract: [...this.contractFaults.keys()],
							check: { command: this.setup.check, branch }
						})
					: loneContractStep(this.setup.signals);
			const why = red
				? `the check ${red.broken === true ? 'could not run' : 'fails'} after ${hash(red.ticket)}`
				: last.kind === 'repeated'
					? `Tickets keep failing: ${last.why}`
					: loneFaults === undefined
						? waits
						: `it fails the Ticket contract: ${loneFaults.join(' ')}`;
			const failed =
				red === null
					? ''
					: whatFailed({
							check: this.setup.check,
							branch,
							broken: red.broken === true,
							ticket: hash(red.ticket),
							title: this.tickets.find((t) => t.id === red.ticket)?.title,
							failing: red.failing ?? [],
							output: red.tail
						});
			// with a red check, a list of waiting Tickets only when there are some; a stop on waiting Tickets is the list
			const waitingPart =
				loneFaults !== undefined
					? loneFaults.map((f) => `- ${f}`).join('\n')
					: red === null || left.length > 0
						? waitingList(left, hash, this.blocked, this.contractFaults)
						: '';
			hand = {
				signal: 'needsInfo',
				why,
				ask: {
					sentence: stopped,
					cause: [repeated.trim(), failed, waitingPart].filter((p) => p !== '').join('\n\n'),
					// the pull request body holds the check's output, or the list of waiting Tickets, and its Your move box what to do about them; a Ticket or a Lone issue that fails the Ticket contract is fixed by an edit of its body, whose faults only the comment lists, so it keeps them
					pull: {
						url: pull.url,
						section: red
							? red.broken === true
								? 'The check could not run'
								: 'The check fails'
							: 'Waiting',
						...(box === null ||
						loneFaults !== undefined ||
						left.some((w) => this.contractFaults.has(w.id))
							? {}
							: { yourMove: true })
					},
					next
				}
			};
		} else if (first?.from === 'tripwire') {
			hand = this.handTripwire(pull, tripped);
		} else if (first?.from === 'review' && open !== null && review !== null && review !== 'off') {
			hand = this.handReview(pull, open, review);
		} else if (first?.from === 'feedback') {
			hand = feedbackHand;
		} else if (first?.from === 'note' && noteName !== null) {
			hand = this.handNote(pull, noteName, box !== null);
		}
		if (first !== undefined && hand !== null) {
			// what the Review left is recorded whenever the Review is one of the steps, so the page has its Choices whichever step comes first
			const reviewed: HandedReview =
				handsReview && open !== null && review !== null && review !== 'off'
					? await this.reviewRecord(pull, open, review, head, places)
					: {};
			const { cause } = first;
			const { why, signal } = hand;
			const steps = moves.map((m) => m.step);
			// the hand-back is for its Blocking Features only when they are all it asks about, as the page then offers the Go alone; beside another move, the stop's own step names them
			const waits = steps.length === 1 ? blocking : {};
			// what a Lone issue lacks, which the Status note lists whichever move comes first
			const faults = stops ? loneFaults : undefined;
			this.deps.status.happened({
				kind: 'needs-info',
				feature: id,
				ticket: null,
				why,
				next: hand.ask.next,
				cause,
				...reviewed,
				...waits,
				steps
			});
			this.note({ kind: 'handed', to: signal, why, cause, ...reviewed, ...waits, steps });
			// more than one move, and the Status note lists them with a box each, which is ticked as they are done
			const listed =
				steps.length > 1
					? noteStepsOf(steps, {
							feature: id,
							pull: pull.url,
							...(reviewed.open === undefined ? {} : { open: reviewed.open })
						})
					: undefined;
			ask = {
				signal,
				cause,
				...(faults === undefined ? {} : { faults }),
				...(listed === undefined ? {} : { steps: listed }),
				ask: hand.ask
			};
		}
		await this.letGo(this.pullEnd(pull, ask, paused, pausedUntil));
		return {
			kind: 'pull',
			pull,
			built: [...this.built],
			waiting: left,
			...(paused === null ? {} : { pause: paused })
		};
	}

	// Records that a person stopped the Build, from Ctrl-C as from the Fleet's Stop, as structure the readers need no words for (docs/adr/0030). Once per Build: a Session stopped in the Review and the end the stop gives the run both come here.
	private noteStop() {
		if (this.stopNoted) return;
		this.stopNoted = true;
		this.note({ kind: 'stopped' });
	}

	// The stop the signal carries, if a Session was running when it came.
	private noteStopIfAborted() {
		if (this.aborted) this.noteStop();
	}

	// What a person did before they stopped the run. A look that fails is said and never thrown, so a stop still ends as one.
	private async endedBeforeStop(): Promise<EndedByPerson | null> {
		try {
			return await this.endedByPerson();
		} catch (fault) {
			this.deps.say(
				`${hash(this.feature.id)}: could not read whether its pull request merged before the stop: ${why(fault)}`
			);
			return null;
		}
	}

	// A stop notifies no one: the Status note says Stopped, with how to run the Feature again. A Tracker without a Status note hears it in a comment, as before it kept one. A pull request that merged, or a Feature closed, before the stop is the run's end instead: no new Go is asked for. A Stop from the Fleet ends on needs a person, so the Feature waits on them (docs/adr/0021), and owes even a write a Rate limit refuses, as the end of a pause would give the Go back. Ctrl-C ends on no Signal.
	private async stopped(): Promise<FeatureOutcome> {
		const ended = await this.endedBeforeStop();
		if (ended !== null) {
			await this.endForPerson(ended, null);
			return { kind: 'stopped', by: ended.kind };
		}
		this.noteStop();
		const fleet = this.fleetStopped;
		const next = (fleet ? fleetStoppedStep : stoppedStep)(this.setup.signals);
		await this.letGo(
			{
				signal: fleet ? 'human' : null,
				note: {
					state: 'stopped',
					sentence: this.said('by a person.'),
					tickets: this.listed(),
					pull: this.pullUrl === null ? null : { url: this.pullUrl },
					next,
					session: this.session
				},
				...(this.deps.tracker.statusNote === undefined
					? { comment: withNext('The Nightjar run was stopped by a person.', next, 'the-go') }
					: {})
			},
			{ owesRateLimit: fleet }
		);
		return { kind: 'stopped' };
	}

	// What a run that opened or updated its draft ends on: what hands the Feature to a person, else a Feedback round thrown away earlier in the run, which already told the person and now gets needs info, its words staying in the note; else a pause, else the draft.
	private pullEnd(
		pull: Pull,
		ask: HandsTo | null,
		paused: Pause | null,
		pausedUntil: string | undefined
	): FeatureEnd {
		if (ask !== null) return this.askEnd(ask.signal, ask.ask, ask.cause, ask.faults, ask.steps);
		// a pause still puts the Go back
		if (this.feedbackHand !== null) {
			return {
				signal: paused === null ? this.feedbackHand.signal : 'go',
				note: this.waitingNote(this.feedbackHand.ask, 'changes')
			};
		}
		// the note reads Paused, now with its pull request
		if (paused !== null) return this.pausedEnd(paused.why, pausedUntil);
		return {
			signal: null,
			note: {
				state: 'pull',
				sentence: this.said(this.builtSentence()),
				tickets: this.listed(),
				pull: { url: pull.url },
				next: draftStep(pull.url),
				session: this.session
			}
		};
	}

	// The Status note of a Feature this run hands to a person, its sentence with why the Preflight gave no answer, and its Cause.
	private waitingNote(
		ask: Ask,
		cause: Cause,
		faults?: readonly string[],
		steps?: readonly NoteStep[]
	): NoteWrite {
		return waitingNote({
			ask: { ...ask, sentence: this.said(ask.sentence) },
			cause,
			tickets: this.listed(),
			session: this.session,
			...(faults === undefined ? {} : { faults }),
			...(steps === undefined ? {} : { steps })
		});
	}

	// The run hands its Feature to a person: the Status note with its Cause, `signal`, and the comment that asks. `faults`, of a Lone issue that fails the Ticket contract, the note lists under its Cause as the comment does. `steps`, of a hand-back that asks more than one move, the note lists, and the one comment says how many there are.
	private askEnd(
		signal: 'needsInfo' | 'human',
		ask: Ask,
		cause: Cause,
		faults?: readonly string[],
		steps?: readonly NoteStep[]
	): FeatureEnd {
		const asked = steps === undefined ? ask : { ...ask, steps: steps.length };
		return {
			signal,
			note: this.waitingNote(ask, cause, faults, steps),
			comment: askText(this.feature.id, asked, this.session, cause, this.deps.tracker.owner)
		};
	}

	// The Cause of a Feature whose run ends with Tickets waiting: the first of them, in Build order, that this run handed back; a question to answer when it handed none back, as a Ticket that still waits from an earlier run waits on a person's answer.
	private ticketsCause(left: readonly Waiting[]): Cause {
		return left.map((t) => this.ticketCauses.get(t.id)).find((c) => c !== undefined) ?? 'question';
	}

	// Whether the limit gave a reset time still ahead (epoch seconds).
	private resetAhead(resetsAt: number | undefined): resetsAt is number {
		return resetsAt !== undefined && resetsAt * 1000 > this.deps.now().getTime();
	}

	// When a paused run tries the Feature again, as an ISO date: the limit's reset time when it gave one still ahead, else now + pauseMs, or the window's full length for a Pause on the Usage reserve, as the queue waits it out (`noResetWaitMs`); nothing when nothing does so on its own, as for a signed-out login, which ends --watch.
	private pausedUntil({ resetsAt, limit, signedOut }: Pause): string | undefined {
		const { pauseMs, now } = this.deps;
		if (pauseMs === undefined || signedOut === true) return undefined;
		if (this.resetAhead(resetsAt)) return new Date(resetsAt * 1000).toISOString();
		return new Date(now().getTime() + noResetWaitMs(limit, pauseMs)).toISOString();
	}

	// What the Status note says of a Feature built into a draft pull request; `then`, what the pull request body says of the build that ended there.
	private builtSentence(tense: Tense = 'now'): string {
		// a run that answered feedback says what it answered, so the note never stays on the round's Building words
		if (this.answered !== null) {
			return feedbackAnsweredSentence({
				pull: this.answered.pull.id,
				answered: this.answered.answered.length,
				noChange: this.answered.answered.filter((a) => a.noChange === true).length,
				left: this.answered.left.length
			});
		}
		const total = this.tickets.length;
		const builtHere = this.tickets.filter((t) => this.built.has(t.id)).length;
		const what =
			this.feature.lone === true
				? 'this issue'
				: `${String(builtHere)} of ${String(total)} Ticket${total === 1 ? '' : 's'}`;
		if (tense === 'then') {
			const onBase = this.baseRed.size === 0 ? '' : ' but for tests that fail on the base too';
			return `it built ${what}, and the check passed${onBase}.`;
		}
		const redOnBase = this.baseRed.size === 0 ? '' : ', and the check is red on the base too';
		return `Nightjar built ${what} into a draft pull request${redOnBase}.`;
	}

	// Why the build ended, as the pull request body's first line says it after the commit (docs/adr/0049): in the past tense, so it stays true once the branch moves or the pull request merges. It follows the order `finish` chooses what the run ends in, as the Status note's headline does, and never says the Feature's state.
	private endedClause(
		// what hands the Feature to a person, in the past tense; null when nothing does
		handedFor: string | null,
		paused: string | null
	): string {
		if (handedFor !== null) return this.said(handedFor);
		if (this.feedbackHand !== null) return this.said(asClause(this.feedbackHand.ask.sentence));
		if (paused !== null) return this.said(`it paused because ${clause(paused)}.`);
		return this.said(this.builtSentence('then'));
	}

	// A paused run ends on the Go back, so a later run goes on from the branch, and the Status note saying Paused, until the run tries the Feature again when it does so on its own, and why. It notifies no one.
	private pausedEnd(why: string, until: string | undefined): FeatureEnd {
		return {
			signal: 'go',
			note: {
				state: 'paused',
				...(until === undefined ? {} : { until }),
				sentence: this.said(pausedSentence(why)),
				tickets: this.listed(),
				pull: this.pullUrl === null ? null : { url: this.pullUrl },
				next: pausedStep(until !== undefined),
				session: this.session
			}
		};
	}

	// Where a person replies to each person's issue of the Review just posted, read back from the Code host so the page can link each one: nothing on a Code host that reads no questions, with no person's issue, or when the read fails.
	private async replyPlacesOf(pull: Pull, review: Review): Promise<(ReplyPlace | undefined)[]> {
		const { codeHost, say } = this.deps;
		if (codeHost.questions === undefined || !review.issues.some((i) => i.fix === 'person')) {
			return [];
		}
		try {
			return replyPlaces(review.issues, await codeHost.questions(pull));
		} catch (fault) {
			say(
				`${hash(this.feature.id)}: could not read where to reply on the pull request: ${why(fault)}`
			);
			return [];
		}
	}

	// The person's issues of every Review on the pull request that a person settled by picking a Choice and a Feedback round answered (`settledOf`): read from every Review, as each build posts a new one that no longer holds what was settled. Nothing is settled before the pull request opens, on a Code host that reads no questions, or when the read fails: the Review then runs as it would without them.
	private async readSettled(): Promise<readonly Settled[]> {
		const { codeHost, say } = this.deps;
		if (codeHost.questions === undefined) return [];
		try {
			const pull = await codeHost.openPull(this.tree.at.branch);
			if (pull === null) return [];
			return settledOf(await codeHost.questions(pull, 'every'), await this.tree.feedbackCommits());
		} catch (fault) {
			say(
				`${hash(this.feature.id)}: could not read the settled Choices of the pull request: ${why(fault)}`
			);
			return [];
		}
	}

	// The Open issues a Session can fix that the last build handed over on this branch, while its pull request is open; none where this build runs no Review round (docs/adr/0077).
	private async issuesCarried(): Promise<readonly ReviewIssue[]> {
		const { review } = this.setup;
		if (review?.enabled === false || review?.fixRounds === 0) return [];
		const { branch } = this.tree.at;
		const issues = issuesHandedOver(this.deps.logbook.read(this.feature.id) ?? [], branch);
		if (issues.length === 0 || (await this.deps.codeHost.openPull(branch)) === null) return [];
		this.deps.say(
			`${hash(this.feature.id)}: the last build left ${plural(issues.length, 'issue')} a Session can fix, given to the first Review round`
		);
		return issues;
	}

	private async review(
		done: readonly Ticket[],
		declined: readonly Declined[] = [],
		evidence?: ReviewEvidence,
		// what scopes an axis to the Review round before; an axis left out reads the whole branch
		since: Scopes = {}
	) {
		this.place = { kind: 'review' };
		// the Spec axis is shown the Proof results
		const proofs = await this.proofsFor(done);
		// and the check that passed on this commit, as it can run none
		const check = await this.checks.greenAtHead();
		// the Verifier's specs run before each Review, so a Review round's change is held to them again
		const verified = await this.verify(done);
		if (verified.kind === 'paused') return { paused: verified.pause };
		return reviewFeature(
			this.deps,
			this.setup,
			this.tree,
			this.feature,
			done,
			declined,
			this.settled,
			progress(this.tickets, this.built, null),
			this.show,
			(e) => this.log(e),
			this.note,
			evidence,
			proofs,
			verified.results,
			check,
			since
		);
	}

	// The scope of the Review after a round, on each axis but those in `whole`: the issues of the Review that asked for the round, how the round answered each, and what it changed from the commit `from` before it.
	private async scopesAfter(o: {
		readonly whole: readonly ReviewAxis[];
		readonly issues: readonly ReviewIssue[];
		readonly declined: readonly Declined[];
		readonly noticed: readonly ReviewIssue[];
		readonly from: string;
	}): Promise<Scopes> {
		const to = await this.tree.head();
		const diff = await this.tree.diffSince(o.from, DIFF_CHARS);
		const scopes: Partial<Record<ReviewAxis, RoundScope>> = {};
		for (const axis of REVIEW_AXES.filter((a) => !o.whole.includes(a))) {
			scopes[axis] = {
				issues: priorIssues(o.issues, axis, o.declined, this.settled),
				noticed: o.noticed.filter((i) => i.axis === undefined || i.axis === axis),
				from: o.from,
				to,
				diff
			};
		}
		return scopes;
	}

	// The Tickets the Verifier holds the branch to: those built, in the order built, or for a Lone issue the Feature itself.
	private verifierTargets(done: readonly Ticket[]): VerifierTarget[] {
		return this.feature.lone === true
			? [{ ticket: this.feature.id, title: this.feature.title, body: this.feature.body }]
			: done.map((t) => ({ ticket: t.id, title: t.title, body: t.body }));
	}

	// The Verifier (src/verifier.ts), when factory.json switches it on: one result for each acceptance criterion of the Tickets built. Its Session runs once in a build, and writes the specs, which are kept in memory and never committed; each Review runs them again, on the base and on the branch as it stands. It fails open: it never stops a build, and a Session that gives no answer, a worktree that will not open or a spec that cannot run leaves its criteria `not verified`, with why. Only a pause ends it. A note Feature has no code to verify.
	private async verify(
		done: readonly Ticket[]
	): Promise<
		| { readonly kind: 'results'; readonly results: readonly VerifierResult[] }
		| { readonly kind: 'paused'; readonly pause: Pause }
	> {
		const { deps, setup } = this;
		const none = { kind: 'results', results: [] } as const;
		if (setup.verifier?.enabled !== true || this.output.output === 'note') return none;
		const targets = this.verifierTargets(done);
		const criteria = criteriaToVerify(targets);
		if (criteria.length === 0) return none;
		const tests = setup.tests ?? [];
		const say = (line: string) => deps.say(`${hash(this.feature.id)}: ${line}`);
		const unverified = (reason: string) => ({
			kind: 'results' as const,
			results: criteria.map((c): VerifierResult => ({ ...c, result: 'not verified', reason }))
		});
		if (tests.length === 0) {
			say('Verifier: factory.json names no `tests` to run a spec with');
			return unverified(NO_SPEC.noTests);
		}
		let plan = this.verifierPlan;
		if (plan === null) {
			const day = this.dailyPause();
			if (day !== null) {
				say(`Verifier: not run, ${day}`);
				return unverified(NO_SPEC.noAnswer);
			}
			const end = await verifierSession({
				codingAgent: deps.codingAgent,
				newId: deps.newId,
				say: deps.say,
				sleep: deps.sleep,
				now: deps.now,
				allowance: allowanceOf(deps),
				...(setup.signal === undefined ? {} : { signal: setup.signal }),
				caps: {
					...(setup.verifier.usd === undefined ? {} : { usd: setup.verifier.usd }),
					...(setup.verifier.minutes === undefined ? {} : { minutes: setup.verifier.minutes })
				},
				feature: this.feature,
				tickets: targets.map((t) => ({
					id: t.ticket,
					title: t.title,
					criteria: criteriaToVerify([t]).map((c) => c.criterion)
				})),
				named: criteria.filter((c) => namedChecks(c.criterion, tests).length > 0),
				tests,
				tree: this.tree,
				log: (entry) => this.log(entry),
				building: (session, attempt) => this.building(null, 'verify', session, NO_ROUND, attempt)
			});
			if (end.kind === 'paused')
				return { kind: 'paused', pause: { why: end.why, ...pauseFacts(end) } };
			// a stop by a person ends the Review's own Sessions too, and nothing is written of it
			if (end.kind === 'aborted') return unverified(NO_SPEC.noAnswer);
			plan = planSpecs(criteria, end.kind === 'answered' ? end.answer : null, tests);
			this.verifierPlan = plan;
		}
		let results: VerifierResult[];
		try {
			results = await verifyRun(
				{
					...this.inBaseWorktree('verifier'),
					holds: deps.holds ?? holdsFile,
					stage: deps.stage ?? stageFiles,
					say: deps.say
				},
				{
					criteria,
					plan,
					tests,
					from: this.tree.at.folder,
					base: await this.tree.baseCommit(),
					head: await this.tree.head(),
					root: setup.root,
					worktrees: setup.worktrees,
					gitEnv: setup.env,
					runEnv: envOf(setup),
					...(setup.setupCommand === undefined ? {} : { setupCommand: setup.setupCommand }),
					...(setup.loadFailure === undefined ? {} : { loadFailure: setup.loadFailure })
				}
			);
		} catch (fault) {
			// the Review after it ends on the stop
			if (fault instanceof LeftLine) return unverified('a person stopped the run first');
			say(`Verifier: the run failed: ${why(fault)}`);
			return unverified('the Verifier run failed');
		}
		const count = (name: (typeof VERIFIER_RESULTS)[number]) =>
			results.filter((r) => r.result === name).length;
		say(`Verifier: ${VERIFIER_RESULTS.map((n) => `${String(count(n))} ${n}`).join(', ')}`);
		return { kind: 'results', results };
	}

	// On a complete Feature, while the Review has issues a Session should fix: a Review round on those, then the Review again, up to review.fixRounds in the build. A round that fails ends them, the Review before it the last; one a person stops ends the run. `open` says why a person must look: a round that failed, rounds that ran out on changes, or issues only a person can settle. With review.fixRounds 0 the Review is advisory, and hands nothing to a person.
	// `cut` is a Review round the usage limit cut off in a run before: the rounds go on from it, its Session resumed, with the issues and declines it had.
	private async reviewRounds(
		// the Review before the rounds, and what it cost
		first: { readonly review: Review | null; readonly usd: number },
		done: readonly Ticket[],
		cut?: Cut,
		// the issues the last build handed over (`issuesCarried`): the first round is given them, before any Review of this build
		carried: readonly ReviewIssue[] = []
	): Promise<{
		readonly review: Review | null;
		readonly sessions: readonly ReviewSession[];
		readonly paused: Pause | null;
		// a person stopped a round, whose work is thrown away
		readonly stopped: boolean;
		readonly open: ReviewLeftOpen | null;
		// the issues the rounds declined, in the order they did
		readonly declined: readonly Declined[];
	}> {
		const { deps } = this;
		const rounds = this.setup.review?.fixRounds ?? DEFAULT_REVIEW_FIX_ROUNDS;
		const from = cut?.review;
		let declined: readonly Declined[] = from?.declined ?? [];
		// the Review that asked for a cut or a carried round ran in a build before, so this run's list starts with the round
		const asked = from?.issues ?? (carried.length > 0 ? [...carried] : undefined);
		// the Advisory issues the build's Reviews noticed: each Review from here on carries them all
		let noticed: readonly ReviewIssue[] = from?.advisory ?? [];
		let review: Review | null =
			asked === undefined ? first.review : { verdict: 'changes', summary: '', issues: asked };
		// the axes the Review after the next round reads whole, as no Review of this build read them: both after a round on the issues an earlier build handed over (docs/adr/0077)
		let whole: readonly ReviewAxis[] =
			asked === undefined
				? unread(review)
				: (from?.whole ?? (carried.length > 0 ? REVIEW_AXES : []));
		let ran = 0;
		const sessions: ReviewSession[] =
			asked === undefined ? [{ kind: 'review', review, usd: first.usd }] : [];
		let resumed: CutState | undefined = cut === undefined ? undefined : cutState(cut);
		// a round is given only the issues a Session should fix; a person's go to the pull request
		for (
			let round = from?.round ?? 1;
			round <= rounds && review !== null && agentIssues(review.issues).length > 0;
			round += 1
		) {
			if (this.aborted)
				return { review, sessions, paused: null, stopped: true, open: null, declined };
			this.place = { kind: 'reviewRound', round };
			const before = this.costs.length;
			const given = { round, issues: review.issues, declined };
			// a round a run before kept left its work uncommitted, so the branch stands where it started
			const start = await this.tree.head();
			const end = await reviewRound({
				codingAgent: deps.codingAgent,
				say: deps.say,
				now: deps.now,
				setup: this.setup,
				feature: this.feature,
				tickets: this.builtTickets(),
				tree: this.tree,
				round,
				issues: agentIssues(review.issues),
				declined,
				...(carried.length > 0 && round === 1 ? { carried: true as const } : {}),
				...this.output,
				dailyPause: () => this.dailyPause(),
				allowance: allowanceOf(deps),
				fix: (work) => this.fixReviewRound(work, { round, rounds }),
				...(this.proves() ? { shown: (before, named) => this.roundShown(before, named) } : {}),
				session: (work) =>
					runSession(runnerOf(deps, this.setup, this.tree), {
						...work,
						building: (session, attempt) =>
							this.building(null, 'reviewRound', session, { round, rounds }, attempt),
						log: (entry) => {
							this.log(entry);
						}
					}),
				note: this.note,
				...(resumed === undefined ? {} : { resumed }),
				notResumed: (session) => this.notResumed('reviewRound', session),
				keep: (state) =>
					this.keepCut({
						work: 'reviewRound',
						ticket: null,
						...state,
						review: {
							...given,
							issues: [...given.issues],
							declined: [...given.declined],
							...(noticed.length === 0 ? {} : { advisory: [...noticed] }),
							...(whole.length === 0 ? {} : { whole: [...whole] })
						}
					})
			});
			resumed = undefined;
			if (end.kind === 'paused') {
				return {
					review,
					sessions,
					paused: { why: end.why, ...pauseFacts(end) },
					stopped: false,
					open: null,
					declined
				};
			}
			if (end.kind === 'aborted') {
				return { review, sessions, paused: null, stopped: true, open: null, declined };
			}
			// what the round and its fix rounds cost
			const usd = this.spentSince(before, 'reviewRound');
			sessions.push({
				kind: 'round',
				round,
				...(end.kind === 'fixed'
					? { outcome: 'fixed', text: end.summary }
					: { outcome: 'thrown away', text: end.why }),
				usd,
				...(noticed.length === 0 ? {} : { advisory: noticed })
			});
			if (end.kind === 'failed') {
				return {
					review,
					sessions,
					paused: null,
					stopped: false,
					open: { kind: 'failed', round, why: end.why, side: end.side },
					declined
				};
			}
			ran = round;
			declined = [...declined, ...end.declined];
			// the next Review's Spec axis joins what the round's tests show
			await this.proveRound(round, start);
			const reviewed = this.costs.length;
			const since = await this.scopesAfter({
				whole,
				issues: review.issues,
				declined: end.declined,
				noticed,
				from: start
			});
			const again = await this.review(done, declined, undefined, since);
			if (again !== null && 'paused' in again) {
				return { review, sessions, paused: again.paused, stopped: false, open: null, declined };
			}
			review = again;
			if (again !== null) {
				noticed = noticedAfter(noticed, again);
				if (noticed.length > 0) review = { ...again, advisory: noticed };
				whole = unread(again);
			}
			sessions.push({ kind: 'review', review, usd: this.spentSince(reviewed, 'review') });
		}
		const open = rounds === 0 ? null : leftOpen(review, ran);
		return { review, sessions, paused: null, stopped: false, open, declined };
	}

	// A Review round's fix rounds show as the round they belong to, its round of the build's, and are logged as it.
	private async fixReviewRound(
		o: FixWork,
		rounds: { readonly round: number; readonly rounds: number }
	): Promise<FixEnd> {
		const ended = await fixUntilGreen(
			{
				deps: this.deps,
				setup: this.setup,
				tree: this.tree,
				building: (ticket, session, _fix, attempt) =>
					this.building(ticket, 'reviewRound', session, rounds, attempt),
				quicking: (ticket, session, quick, attempt) =>
					this.building(ticket, 'quick', session, quick, attempt),
				rerunning: (ticket, session) => this.rerunning(ticket, session),
				setupAgain: this.setupAgain,
				log: (entry) => this.log({ ...entry, step: 'reviewRound' }),
				note: this.note,
				checks: this.checks
			},
			o
		);
		this.noteCheck(o.ticket, ended);
		return ended;
	}

	// The Feature is a person's now: the Review still asks for changes, and Nightjar's Review rounds could not, or did not get to, answer them. The run's end gives it needs a person.
	private handReview(pull: Pull, open: ReviewLeftOpen, review: Review): Hand {
		const next = reviewStep(this.setup.signals);
		const why =
			open.kind === 'failed'
				? `its Review round ${String(open.round)} was thrown away: ${open.why}`
				: open.kind === 'person'
					? 'its Review left issues for a person to settle'
					: 'its Review still asks for changes';
		return {
			signal: 'human',
			why,
			ask: {
				sentence: reviewSentence(open),
				cause: reviewOpenCause(open, review),
				// the pull request body holds the issues the Review found, and its Your move box what to do about them
				pull: { url: pull.url, yourMove: true },
				next
			}
		};
	}

	// What the page says of the Review's Open issues, which a hand-back records whenever its Review is one of its steps: they stand as the build leaves them, with where a person replies to each, the rounds it used and what the Review and its rounds cost.
	private async reviewRecord(
		pull: Pull,
		open: ReviewLeftOpen,
		review: Review,
		head: string,
		// where to reply to each issue, when the build already read it back for the body
		read?: readonly (ReplyPlace | undefined)[]
	): Promise<HandedReview> {
		const places = read ?? (await this.replyPlacesOf(pull, review));
		return {
			open: review.issues.map((issue, i) => openIssueOf(issue, places[i])),
			rounds: {
				used: open.kind === 'failed' ? open.round : open.rounds,
				limit: this.setup.review?.fixRounds ?? DEFAULT_REVIEW_FIX_ROUNDS
			},
			feedback: {
				used: await this.tree.feedbackAsked(),
				limit: this.setup.limits.feedbackRounds
			},
			head,
			reviewUsd: this.costs
				.filter((c) => c.work === 'review' || c.work === 'reviewRound')
				.reduce((n, c) => n + c.usd, 0)
		};
	}

	// The Tripwires of the branch as it was pushed (docs/adr/0050): its whole diff with its base, read against the texts of the Feature and the Tickets built.
	private tripwires(done: readonly Ticket[]): Promise<Tripwire[]> {
		return branchTripwires(this.setup, this.deps.logbook, this.feature, this.tree, [
			this.feature.body,
			...done.map((t) => t.body)
		]);
	}

	// One Logbook entry for each Tripwire shown on the draft.
	private noteTripwires(found: readonly Tripwire[]): void {
		noteTripwires(this.note, found);
	}

	// A Tripwire holds the Feature for a person: the draft is open with its Review and lists each one, and the run's end gives it needs a person. Publish leaves the draft, as the body's mark says a Tripwire holds.
	private handTripwire(pull: Pull, found: readonly Tripwire[]): Hand {
		const next = tripwireStep(this.setup.signals);
		return {
			signal: 'human',
			why: `its branch trips ${plural(found.length, 'Tripwire')}`,
			ask: {
				sentence: tripwireSentence(found.length),
				cause: found.map(tripwireLine).join('\n'),
				// the pull request body lists each Tripwire, and its Your move box what to do about them
				pull: { url: pull.url, yourMove: true },
				next
			}
		};
	}

	// A note is findings for a person, never a change to merge unread: the Feature is handed to them to read it, with needs a person at the run's end. `moves`: the body opens with a Your move box, which the comment and the Status note point to in one line.
	private handNote(pull: Pull, workflow: string, moves: boolean): Hand {
		return {
			signal: 'human',
			why: 'its note is for a person to read',
			ask: {
				sentence: noteSentence(workflow),
				cause: `The note is under \`${NOTES_FOLDER}/\` in ${pull.url}. It holds findings, not code.`,
				pull: { url: pull.url, ...(moves ? { yourMove: true } : {}) },
				next: noteStep(pull.url)
			}
		};
	}

	// The Cause of a run's end that stops on a red check, Tickets that keep failing or Tickets left waiting: a check that could not run at all is the machine's, and one that ran and stayed red the code's.
	private stopCause(
		red: { readonly broken?: boolean } | null,
		repeated: boolean,
		left: readonly Waiting[]
	): Cause {
		if (red !== null) return red.broken === true ? 'machine' : 'check';
		return repeated ? REPEATED_CAUSE : this.ticketsCause(left);
	}

	// The run pauses: the Logbook and the run's status say so now, and the run's end puts the Go back with the Paused note (`pausedEnd`). A Session the usage limit cut off and kept is named, so the Logbook shows the Pause between its two halves.
	private pause(pause: Pause): void {
		const { why, resetsAt } = pause;
		const kept = this.kept;
		this.note({
			kind: 'paused',
			why,
			...(kept === null ? {} : { session: kept.session }),
			...(kept === null || kept.ticket === null ? {} : { ticket: kept.ticket })
		});
		this.deps.say(`paused: ${why}`);
		const until = this.pausedUntil(pause);
		// the run's status carries only a reset time the limit gave; the queue's own pause says now + PAUSE_MS when there is none
		this.deps.status.doing({
			kind: 'paused',
			why,
			until: until !== undefined && this.resetAhead(resetsAt) ? until : null,
			...pauseDetail(pause)
		});
	}

	// The Pause with the work it cut off: the Feature, the Ticket in flight and whether its work was kept. A limit with facts has its words made again with that work in them; the daily limit's gets its amount and its reset, the next local midnight, first.
	private withWork(pause: Pause): Pause {
		// a Pause that is no limit's (an API key in use) names no work
		if (pause.limit === undefined) return pause;
		const work: PauseWork = {
			feature: this.feature.id,
			ticket: this.cutOff ?? this.kept?.ticket ?? null,
			kept: this.cutOff === null
		};
		const { now: clock, zone } = this.deps;
		const now = clock();
		return spoken(
			{ ...dailySettled(pause, now, this.setup.limits.dailyUsd, zone), work },
			now,
			zone
		);
	}

	// The branch's open pull request with a new body, else a new draft.
	// Whether Nightjar published the open pull request a rebuild rewrites, which its body's mark says; a Code host that cannot list its open pull requests has none to tell.
	private async publishedBefore(open: Pull): Promise<boolean> {
		const pulls = await this.deps.codeHost.openPulls?.(this.tree.at.branch);
		const body = pulls?.find((p) => p.pull.id === open.id)?.body ?? '';
		return publishedByNightjar(body);
	}

	// The pull request, and the body it was left with.
	private async openDraft(body: string): Promise<{ pull: Pull; written: string }> {
		const { codeHost } = this.deps;
		const open = await codeHost.openPull(this.tree.at.branch);
		if (open) {
			const written = (await this.publishedBefore(open)) ? markPublished(body) : body;
			await codeHost.editBody(open, written);
			this.note({ kind: 'pullOpened', url: open.url, created: false });
			this.pullUrl = open.url;
			await markDraft(this.deps, open, this.feature.id, this.note);
			return { pull: open, written };
		}
		const made = await codeHost.createDraft({
			title: this.feature.title,
			head: this.tree.at.branch,
			base: this.setup.baseBranch,
			body
		});
		this.note({ kind: 'pullOpened', url: made.url, created: true });
		this.pullUrl = made.url;
		await markDraft(this.deps, made, this.feature.id, this.note);
		await askOwnerToReview(this.deps, made, this.feature.id, this.note);
		await this.pointBotAt(made);
		return { pull: made, written: body };
	}

	// The bot's pull request a botPulls Source made the Feature for gets one comment, when the draft opens, linking it; Nightjar never pushes to it or closes it.
	private async pointBotAt(made: Pull): Promise<void> {
		const bot = botPullOf(this.feature.body);
		if (bot === null) return;
		const text = withFooter(
			`Nightjar opened ${made.url} with a fix for the red checks here. It holds this pull request's commits too. Merge it, then close this one.`,
			'pull-request'
		);
		try {
			await this.deps.codeHost.comment(bot, text);
		} catch (fault) {
			// the comment is written once, so the build pauses and redoes this step
			if (fault instanceof RateLimit) throw fault;
			this.deps.say(`could not comment on ${bot.url}: ${why(fault)}`);
		}
	}
}

// A draft pull request a revisit pass takes: unengaged, and on a Feature of the person's that holds no Signal (a stray ready counts as none), or, for a Conflict fix alone, one that was handed back.
export interface RevisitedDraft {
	readonly draft: NightjarDraft;
	// the Feature its body's marker names
	readonly feature: ItemId;
	// the hand-back the Feature waits on, which a Conflict fix leaves as it was (docs/adr/1601)
	readonly handedBack?: HandedBack;
}

// One the Pull-check pass takes: its Pull checks finished, and one red.
export type RedDraft = RevisitedDraft;

// How a revisit pass's fix ended, whichever pass it is; `Pushed` and `GaveUp` are what one pass adds to its own pushed and given-up ends.
type RevisitOutcome<Pushed extends object, GaveUp extends object> =
	// a green fix pushed to the branch as its `round`th, which cost `usd`
	| ({
			readonly kind: 'fixed';
			readonly pull: Pull;
			readonly round: number;
			readonly summary: string;
			readonly usd: number;
	  } & PassedOn &
			Pushed)
	// nothing pushed: the work, if any, is kept on an attempt branch, and the Feature is handed to a person
	| ({
			readonly kind: 'gaveUp';
			readonly pull: Pull;
			readonly round: number;
			readonly why: string;
			readonly usd: number;
	  } & GaveUp)
	// the pull request has had its `rounds` fixes: no Session, and the Feature is handed to a person
	| { readonly kind: 'atLimit'; readonly pull: Pull; readonly rounds: number }
	// a green fix whose push was rejected because a person pushed to the branch: it waits on `side`, and the Feature is handed to a person; with `secret`, the Code host refused it for a secret at those places, and the branch keeps its commits
	| {
			readonly kind: 'diverged';
			readonly pull: Pull;
			readonly round: number;
			readonly side: string;
			readonly secret?: readonly SecretSpot[];
			readonly usd: number;
	  }
	// a green fix whose push failed on a fault: the queue hands the Feature back with needs info
	| {
			readonly kind: 'faulted';
			readonly pull: Pull;
			readonly round: number;
			readonly fault: unknown;
			readonly title: string;
			readonly usd: number;
	  }
	// the pull request is not Nightjar's to fix after all; nothing was done
	| { readonly kind: 'skipped'; readonly why: string }
	| ({ readonly kind: 'paused' } & Pause)
	| { readonly kind: 'stopped' };

export type PullFixOutcome = RevisitOutcome<object, object>;

// How a fix that ran ended: the outcomes that are not about one that never began.
type RoundEnd<O> = Exclude<O, { readonly kind: 'atLimit' | 'skipped' }>;

type PullFixRound = RoundEnd<PullFixOutcome>;

// Where a revisit pass's fix is, for a fault that escapes it: what the run names, and the Feature's Logbook once it is open.
interface Where {
	run: FaultRun;
	note: Note | null;
	// the commit a fault's Status note names, once the fix has a worktree
	commit?: () => Promise<string | undefined>;
}

// One fix of a revisit pass; a fault that escapes it is thrown as a BuildFault that names the fix, and its round once counted. A Rate limit is no fault: the fix ends as a pause, with no give-up mark, no Signal and no attempt branch, so the draft is taken again once the limit lifts and the round does not count against the pass's rounds.
async function revisiting<O>(
	kind: 'pullFix' | 'conflictFix',
	{ draft }: RevisitedDraft,
	fix: (where: Where) => Promise<O>
): Promise<O | ({ readonly kind: 'paused' } & Pause)> {
	const where: Where = {
		run: { place: { kind, round: null }, tickets: [], session: null, pull: draft.pull.url },
		note: null
	};
	try {
		return await fix(where);
	} catch (fault) {
		if (fault instanceof RateLimit) {
			try {
				where.note?.(rateLimitEntry(fault));
			} catch {
				// the Logbook itself may be the fault
			}
			return { kind: 'paused', ...rateLimitPause(fault) };
		}
		throw faultAt(fault, withCommit(where.run, await where.commit?.()), where.note);
	}
}

// One Pull-check fix round on a red draft pull request: a Session that resumes the head commit's, or a new one where this machine lacks it, the repo's check with the usual fix rounds, and a new commit pushed only when it is green. No review and no Step runs after it.
// A fault that escapes it is thrown as a BuildFault that names the round.
export function fixPullChecks(deps: Deps, setup: Setup, red: RedDraft): Promise<PullFixOutcome> {
	return revisiting('pullFix', red, (where) => fixRedDraft(deps, setup, red, where));
}

async function fixRedDraft(
	deps: Deps,
	setup: Setup,
	red: RedDraft,
	where: Where
): Promise<PullFixOutcome> {
	const { draft } = red;
	const { pull } = draft;
	const opened = await openRevisit(deps, setup, red, where, builtOn);
	if (opened.kind !== 'open') return opened;
	const { feature, note, signals, tree } = opened;
	const trailers = await tree.headTrailers();
	const headSession = trailers.get(SESSION_TRAILER);
	// counted from the branch, so neither a new run nor taking needs a person off resets it
	const used = await tree.pullFixes();
	const rounds = setup.limits.pullFixRounds;
	if (used >= rounds) {
		const why = `it has had its ${String(rounds)} Pull-check fix round${rounds === 1 ? '' : 's'}`;
		deps.say(`${hash(feature.id)}: the Pull checks of ${pull.url} fail, and ${why}`);
		await handOverPullChecks(
			deps,
			setup,
			{
				feature,
				note,
				built: await tree.built(),
				session: headSession ?? null,
				head: await tree.head()
			},
			draft,
			why,
			draft.body
		);
		return { kind: 'atLimit', pull, rounds };
	}
	const round = used + 1;
	deps.say(`${hash(feature.id)}: the Pull checks of ${pull.url} fail, fix ${String(round)}`);
	// the head commit's Session where this machine still has it, else a new one
	const session: PullFixSession =
		headSession !== undefined && deps.sessionExists(headSession)
			? { kind: 'resume', id: headSession }
			: { kind: 'fresh', id: deps.newId() };
	where.run = { ...where.run, place: { kind: 'pullFix', round }, session: session.id };
	if (session.kind === 'fresh') {
		deps.say(
			`${hash(feature.id)}: ${headSession === undefined ? 'the head commit names no Session' : `Session ${headSession} is not on this machine`}, starting a new one`
		);
	}
	await signals.on('working');
	// a fault, thrown or of the push, leaves working on for the hand-back to let go, and a Rate limit for the end of the pause
	const got = await pullFixRound(deps, setup, {
		feature,
		tree,
		pull,
		draft,
		session,
		round,
		note,
		where
	});
	// the Session the round ended in: a fresh round's last Try's
	const last = where.run.session ?? session.id;
	note({
		kind: 'pullFix',
		round,
		rounds: setup.limits.pullFixRounds,
		failing: draft.checks.failed.map((f) => ({ check: f.check, job: f.job, step: f.step })),
		...revisitEnd(got),
		...(got.kind === 'fixed' ? { commit: await tree.head() } : {}),
		session: last
	});
	// a push that faulted ends the round as any fault does: in the Logbook with its stack, naming the round for the hand-back
	if (got.kind === 'faulted') {
		const run = withCommit(where.run, await noteCommit(tree));
		return { ...got, fault: faultAt(got.fault, run, note) };
	}
	// every round that ran says so in the body, the one that gave up too; a Conflicts notice an earlier version wrote goes, as the Code host's page says whether the draft conflicts
	const ran = (r: Pick<PullRound, 'outcome' | 'summary' | 'usd'>) =>
		withoutConflictsNotice(withPullRound(draft.body, { round, failed: draft.checks.failed, ...r }));
	if (got.kind === 'gaveUp') {
		const why = `Pull-check fix ${String(round)} gave up: ${got.why}`;
		const body = ran({ outcome: 'gave up', summary: `It gave up: ${got.why}.`, usd: got.usd });
		await handOverPullChecks(
			deps,
			setup,
			{ feature, note, built: await tree.built(), session: last, head: await tree.head() },
			draft,
			why,
			body
		);
		return got;
	}
	if (got.kind === 'fixed') {
		const pushed = withPassedOn(
			ran({ outcome: 'pushed', summary: got.summary, usd: got.usd }),
			setup.check,
			got
		);
		// the push may have added what no Ticket asked for: a Tripwire holds the Feature for a person, here as in a build (docs/adr/0050)
		const { found, built } = await revisitTripwires(deps, setup, feature, tree);
		if (found.length === 0) {
			await deps.codeHost.editBody(pull, pushed);
			await markDraft(deps, pull, feature.id, note);
		} else {
			await markDraft(deps, pull, feature.id, note);
			await holdOnTripwires(
				deps,
				setup,
				{ feature, note, built, session: last, head: await tree.head() },
				pull,
				found,
				pushed
			);
			return got;
		}
	}
	if (got.kind === 'diverged')
		branchMovedHappened(deps, feature.id, tree.at.branch, got.side, setup.signals, got.secret);
	await letGoOfRevisit(deps, setup, { feature, tree, note }, got);
	return got;
}

// A Conflict fix of a draft that was handed back leaves the hand-back as it was (docs/adr/1601). Each entry it writes to the Logbook says so, and a hand-back it writes adds its steps to those that were open, and keeps what the Review left.
const notedBeside =
	(note: Note, back: HandedBack): Note =>
	(entry) => {
		if (entry.kind === 'handed') {
			const asked = stillAsked(back, stepsOf(entry));
			note({ ...entry, to: back.signal, ...asked, whileHandedBack: true });
		} else note({ ...entry, whileHandedBack: true });
	};

// What a hand-back asks once a Conflict fix adds `added` to its steps, in the shape the Logbook and status.json record it.
function stillAsked(back: HandedBack, added: readonly HandBackStep[]) {
	const steps = withSteps(back.steps, added);
	return { cause: steps[0]?.cause ?? 'unknown', steps: [...steps], ...back.review };
}

// How many Tripwires `steps` ask about, as a build counts them: a step names each file once, and the Logbook holds each Tripwire of the file, such as every guarded line it adds.
function tripwiresHolding(
	steps: readonly HandBackStep[],
	entries: readonly LogbookEntry[]
): number {
	const files = new Set(steps.flatMap((s) => s.tripwires ?? []).map(tripKey));
	const noted = entries.flatMap((e) =>
		e.kind === 'tripwire' && files.has(tripKey(e))
			? [`${tripKey(e)}\n${e.tripped}\n${String(e.line)}`]
			: []
	);
	return Math.max(files.size, new Set(noted).size);
}

// The names of the Signals, with the hand-back's own in the place of needs a person, so that the words of how to hand the Feature back name the Signal it carries.
const signalsBeside = (signals: SignalNames, back: HandedBack | undefined): SignalNames =>
	back === undefined ? signals : { ...signals, human: signals[back.signal] };

// How a Conflict fix of a draft that was handed back lets go of the Feature when it leaves a new step: no Signal, as the hand-back's was never taken off, so one the person took off stays off and a Go they gave stays on. What the Tracker shows now says the rest: with the Go on, a build comes next and nothing is asked; with the hand-back's Signal off, the comment alone; else the Status note lists every step too, those the person has settled ticked (`stepsLeft`).
async function letGoBeside(
	deps: Deps,
	of: Pick<HandingOver, 'feature' | 'note' | 'session'> & {
		readonly tree: Pick<Worktree, 'built'>;
		readonly back: HandedBack;
		readonly pull: Pull;
		readonly commit?: string;
	},
	o: { readonly ask: Ask; readonly added: readonly HandBackStep[] }
): Promise<void> {
	const { tracker } = deps;
	const { feature, note, back, session, pull } = of;
	const { id } = feature;
	const { signals } = await tracker.standing(id);
	if (signals.includes('go')) {
		await letGo(deps, feature, { signal: null, note: null }, note);
		return;
	}
	const { open } = back.review;
	const { cause, steps } = stillAsked(back, o.added);
	const written = statusNoteOf(await tracker.comments(id), await tracker.me(), tracker.owner);
	// a step the person has settled is not asked again, and keeps its tick
	const entries = deps.logbook.read(id) ?? [];
	const left = stepsLeft(back.steps, { added: o.added, entries, written: written?.body });
	const earlier = left.open.map((s) => stepName(s, open)).join(', ');
	const comment = askText(
		id,
		earlier === ''
			? o.ask
			: {
					...o.ask,
					cause: `${o.ask.cause}\n\nWhat the Feature was handed back with before is still open too: ${earlier}.`
				},
		session,
		o.added[0]?.cause ?? cause,
		tracker.owner
	);
	if (!signals.includes(back.signal)) {
		await letGo(deps, feature, { signal: null, note: null, comment }, note);
		return;
	}
	const read = written === undefined ? null : readStatusNote(written.body, '').current;
	const listed = written === undefined ? [] : ticketsOfNote(written.body);
	// the first step gives the note its Cause and its sentence, which stay while it stays first; a Tripwire step that takes in the fix's own counts them all anew
	const sentence =
		cause === 'tripwire' && o.added.some((s) => s.cause === 'tripwire')
			? tripwireSentence(tripwiresHolding([...left.open, ...o.added], entries))
			: read?.state === 'waiting' && cause === back.steps[0]?.cause
				? read.sentence
				: o.ask.sentence;
	const asking: Asking = {
		ask: { ...o.ask, sentence },
		cause,
		tickets:
			listed.length > 0
				? listed
				: noteTickets(feature, await tracker.tickets(id), await of.tree.built()),
		session,
		...(steps.length < 2
			? {}
			: {
					steps: noteStepsOf(steps, {
						feature: id,
						pull: pull.url,
						done: left.done,
						...(open === undefined ? {} : { open })
					})
				}),
		...(of.commit === undefined ? {} : { commit: of.commit })
	};
	await letGo(deps, feature, { signal: null, note: waitingNote(asking), comment }, note);
}

// Lets go of the Feature of a revisit pass's fix that no hand-back let go of. One a Stop from the Fleet ended waits on the person: it ends on needs a person, the Status note as it was, and owes even a write a Rate limit refuses, as the end of a pause takes working off and no more. One that was handed back (`back`) keeps the Signal it has.
async function letGoOfRevisit(
	deps: Deps,
	setup: Pick<Setup, 'signals' | 'signal'>,
	of: {
		readonly feature: Feature;
		readonly tree: Worktree;
		readonly note: Note;
		readonly back?: HandedBack;
		readonly session?: string;
	},
	got: RoundEnd<RevisitOutcome<object, object>>
): Promise<void> {
	const { feature, tree, note, back } = of;
	if (got.kind === 'stopped' && stoppedFromFleet(setup.signal)) {
		const signal = back === undefined ? 'human' : null;
		await letGo(deps, feature, { signal, note: null }, note, { owesRateLimit: true });
		return;
	}
	if (back !== undefined && got.kind === 'diverged') {
		const { branch } = tree.at;
		const { pull, side, secret } = got;
		const names = signalsBeside(setup.signals, back);
		const commit = await noteCommit(tree);
		await letGoBeside(
			deps,
			{
				feature,
				note,
				tree,
				back,
				pull,
				session: of.session ?? null,
				...(commit === undefined ? {} : { commit })
			},
			secret === undefined
				? { ask: branchMovedAsk(names, branch, side), added: [{ cause: 'conflict' }] }
				: {
						ask: secretFoundAsk(names, branch, side, secret, pull.url),
						added: [{ cause: 'secretFound' }]
					}
		);
		return;
	}
	await letGo(deps, feature, await revisitLetGo(deps, setup, feature, tree, got), note);
}

// What a revisit pass's fix ends its Feature on when neither a hand-back nor a Stop from the Fleet did: needs a person and the comment saying so when a person pushed to the branch first, else working off alone; the Status note stays as it was. A push the Code host refused for a secret is the one that writes the Status note too, with its Cause.
async function revisitLetGo(
	deps: Pick<Deps, 'tracker'>,
	setup: Pick<Setup, 'signals'>,
	feature: Feature,
	tree: Pick<Worktree, 'at' | 'built' | 'ahead' | 'head'>,
	got: RoundEnd<RevisitOutcome<object, object>>
): Promise<FeatureEnd> {
	if (got.kind !== 'diverged') return { signal: null, note: null };
	if (got.secret !== undefined) {
		const commit = await noteCommit(tree);
		return handedEnd(deps.tracker, feature.id, 'human', {
			ask: secretFoundAsk(setup.signals, tree.at.branch, got.side, got.secret, got.pull.url),
			cause: 'secretFound',
			tickets: noteTickets(feature, await deps.tracker.tickets(feature.id), await tree.built()),
			session: null,
			...(commit === undefined ? {} : { commit })
		});
	}
	return {
		signal: 'human',
		note: null,
		comment: branchMovedComment(setup.signals, tree.at.branch, got.side)
	};
}

// How a revisit pass's fix that ran ended, as its Logbook entry says, with why for one that stopped short of a push.
function revisitEnd(got: RoundEnd<RevisitOutcome<object, object>>) {
	switch (got.kind) {
		case 'fixed':
			return { end: 'pushed' as const };
		case 'gaveUp':
			return { end: 'gaveUp' as const, why: got.why };
		case 'paused':
			return { end: 'paused' as const, why: got.why };
		case 'stopped':
			return { end: 'stopped' as const };
		case 'diverged':
			return {
				end: 'diverged' as const,
				why:
					got.secret === undefined
						? `a person pushed to the branch first; the fix is kept on ${got.side}`
						: `the Code host refused the push for a secret; the fix is kept on ${got.side}`
			};
		case 'faulted':
			return { end: 'faulted' as const, why: why(got.fault) };
	}
}

const HANDED_OVER = '<!-- nightjar-pull-checks: handed to a person -->';

// Whether the revisit pass handed this pull request to a person; a normal build rewrites the body, and so takes the mark off.
export function handedOver(body: string): boolean {
	return body.includes(HANDED_OVER);
}

// The body with the hidden mark that the pass handed the pull request to a person.
export function markHandedOver(body: string): string {
	return handedOver(body) ? body : `${body}\n\n${HANDED_OVER}`;
}

const CONFLICTS_HANDED_OVER = '<!-- nightjar-conflicts: handed to a person -->';

// Whether the Conflict fix pass handed this pull request to a person, which keeps that pass off it; the Pull-check pass reads its own mark. A normal build rewrites the body, and so takes the mark off.
export function conflictsHandedOver(body: string): boolean {
	return body.includes(CONFLICTS_HANDED_OVER);
}

// Whether a Conflict fix may take this draft, whatever its Feature waits on (`draftPlace`, src/handed-draft.ts): the Code host says it conflicts with its base, no person has engaged, and the pass has not handed it to one; the Pull-check pass's mark does not keep it off. One the Code host cannot say of, or one only behind its base, is left alone.
export const mayGetConflictFix = (
	draft: Pick<NightjarDraft, 'conflicts' | 'personEngaged' | 'body'>
): boolean => draft.conflicts === 'yes' && !draft.personEngaged && !conflictsHandedOver(draft.body);

// The body with the hidden mark that the Conflict fix pass handed the pull request to a person.
export function markConflictsHandedOver(body: string): string {
	return conflictsHandedOver(body) ? body : `${body}\n\n${CONFLICTS_HANDED_OVER}`;
}

// A Feature a revisit pass hands to a person, and what its Status note shows.
interface HandingOver {
	readonly feature: Feature;
	readonly note: Note;
	// the Tickets the branch built
	readonly built: ReadonlySet<ItemId>;
	// the Session the round ran in, when one did
	readonly session: string | null;
	// the commit the branch is at as the pass hands it over, which the body's first line and the Status note name
	readonly head: string;
	// the hand-back the Feature already waits on, whose steps stay open beside the pass's (docs/adr/1601)
	readonly back?: HandedBack;
}

// What a person handed a pull request is told: `why` is what the Logbook and the run say, and `cause` its Cause; `detail` says in plain words what the reason means; the comment pointing at the pull request, and at its `section` when one holds the full report.
interface HandOverAsk {
	readonly why: string;
	readonly cause: Cause;
	// the Hand-back steps it records, where a step points at something the page acts on (a Tripwire's files); left out, it reads as one step of its Cause
	readonly steps?: HandBackStep[];
	readonly sentence: string;
	readonly detail: string;
	readonly section?: string;
	readonly next: NextStep;
	// the clause the body's first line says it in, in the past tense; the sentence with "Nightjar" as "it" when left out
	readonly ended?: string;
	// what the pass leaves to a person, which the body's Your move box lists
	readonly left: PassLeft;
	// the detail holds what the body does not, such as the side branch a Conflict fix kept its try on, so the comment keeps it with the numbered Next step rather than pointing to Your move alone
	readonly detailOnlyHere?: true;
}

// The Feature is a person's now: the body as given, which carries the pass's mark so it leaves the pull request alone once the Signal comes off, under a first line that says in the past tense why the pass ended, at its commit, then its Your move box said anew with what the pass left and how to hand back needs a person, and no Conflicts notice; then the pass lets go of the Feature with the Status note saying Waiting on you, needs a person on it, and a comment of the headline and a link to the pull request, whose Your move says what to do (or, with `detailOnlyHere`, the comment saying why with its numbered Next step).
async function handOver(
	deps: Deps,
	setup: Pick<Setup, 'signals'>,
	of: HandingOver,
	pull: Pull,
	ask: HandOverAsk,
	// the pull request body as it is to stay, its mark in it
	body: string
): Promise<void> {
	const { feature, note, back } = of;
	const { why, cause, sentence, detail, section, next } = ask;
	const added = stepsOf(ask);
	const steps = ask.steps === undefined ? {} : { steps: ask.steps };
	deps.status.happened({
		kind: 'needs-info',
		feature: feature.id,
		ticket: null,
		why,
		next,
		cause,
		...steps,
		...(back === undefined ? {} : stillAsked(back, added))
	});
	note({ kind: 'handed', to: 'human', why, cause, ...steps });
	const tickets = await deps.tracker.tickets(feature.id);
	const bare = withoutConflictsNotice(body);
	await deps.codeHost.editBody(
		pull,
		withYourMove(
			// the first line of a draft that was handed back keeps saying why its build ended
			back === undefined
				? withEndedLine(bare, endedLine(of.head, ask.ended ?? asClause(sentence)))
				: bare,
			ask.left,
			{
				feature: deps.tracker.reference(feature.id).text,
				signals: signalsBeside(setup.signals, back)
			}
		)
	);
	const asked: Ask = {
		sentence,
		cause: detail,
		pull: {
			url: pull.url,
			...(section === undefined ? {} : { section }),
			...(ask.detailOnlyHere === true ? {} : { yourMove: true })
		},
		next
	};
	if (back !== undefined) {
		const tree = { built: () => Promise.resolve(new Set(of.built)) };
		await letGoBeside(
			deps,
			{ feature, note, tree, back, pull, session: of.session, commit: of.head },
			{ ask: asked, added }
		);
		deps.say(`${hash(feature.id)}: its hand-back has one more step, ${why}`);
		return;
	}
	const asking: Asking = {
		ask: asked,
		cause,
		tickets: noteTickets(feature, tickets, of.built),
		session: of.session,
		commit: of.head
	};
	await letGo(deps, feature, handedEnd(deps.tracker, feature.id, 'human', asking), note);
	deps.say(`${hash(feature.id)}: handed to a person, ${why}`);
}

// A red draft handed to a person: the comment names its failing Pull checks, and the body holds each round in its Pull checks section.
function handOverPullChecks(
	deps: Deps,
	setup: Setup,
	of: HandingOver,
	draft: NightjarDraft,
	why: string,
	// the pull request body as it is to stay, before the mark
	body: string
): Promise<void> {
	const failing = draft.checks.failed.map(failingLine);
	return handOver(
		deps,
		setup,
		of,
		draft.pull,
		{
			why,
			cause: 'pullChecks',
			sentence: `Nightjar could not make the Pull checks of its pull request green: ${why}.`,
			detail: `Failing Pull checks:\n\n${failing.join('\n')}`,
			section: 'Pull checks',
			next: pullChecksStep(setup.signals),
			left: { kind: 'pullChecks' }
		},
		markHandedOver(body)
	);
}

// "1 Conflict fix", "3 Conflict fixes"
const conflictFixes = (n: number) => `${String(n)} Conflict fix${n === 1 ? '' : 'es'}`;

// A conflicting draft handed to a person: the comment names the files the merge stopped on and the side branch what the Conflict fix tried is kept on, and points to the Conflicts section when the body holds a Conflict fix. A Conflict fix that gave up says Nightjar could not resolve the conflicts; a draft at its limit (`atLimit`, the count its fixes reached, each of which pushed) says only that it conflicts again.
function handOverConflicts(
	deps: Deps,
	setup: Setup,
	of: HandingOver & { readonly base: string },
	pull: Pull,
	why: string,
	tried: { readonly files: readonly string[] | null; readonly side: string | null },
	// the pull request body as it is to stay, before the mark
	body: string,
	atLimit?: number
): Promise<void> {
	const code = (s: string) => `\`${s}\``;
	const said =
		atLimit === undefined
			? {
					sentence: `Nightjar could not resolve the conflicts of its pull request with ${code(of.base)}: ${why}.`
				}
			: {
					sentence: `Its pull request conflicts with ${code(of.base)} again, and ${why}.`,
					ended: `its pull request conflicted with ${code(of.base)} again, after it had had its ${conflictFixes(atLimit)}.`
				};
	const detail = [
		tried.files === null
			? `Nightjar did not try another merge of ${code(of.base)}.`
			: tried.files.length === 0
				? `The merge of ${code(of.base)} had no conflict to resolve.`
				: `The merge of ${code(of.base)} stopped on conflicts in ${tried.files.map(code).join(', ')}.`,
		...(tried.side === null
			? []
			: [
					`What the Conflict fix tried is kept on ${code(tried.side)}, a local branch in the checkout Nightjar runs in.`
				])
	].join(' ');
	return handOver(
		deps,
		setup,
		of,
		pull,
		{
			why,
			cause: 'conflict',
			...said,
			detail,
			...(hasConflictFixes(body) ? { section: 'Conflicts' } : {}),
			next: conflictsStep(signalsBeside(setup.signals, of.back), of.base),
			left: { kind: 'conflicts', base: of.base, section: hasConflictFixes(body) },
			detailOnlyHere: true
		},
		markConflictsHandedOver(body)
	);
}

// The Tripwires of a Feature's branch as it stands (docs/adr/0050): its whole diff with its base, read against `texts`, the Feature's and its built Tickets', and against the Tripwires the Feature's Logbook says a person was shown or kept on this branch, which do not fire again while their file's content is the same. Every push of the branch is followed by this, whichever round made it.
async function branchTripwires(
	setup: Pick<Setup, 'reviewFiles' | 'tripwires'>,
	logbook: Pick<Logbook, 'read'>,
	feature: Pick<Feature, 'id'>,
	tree: Worktree,
	texts: readonly string[]
): Promise<Tripwire[]> {
	const { changed, added } = await tree.branchChanges();
	const book = logbook.read(feature.id) ?? [];
	return tripwires({
		changed,
		added,
		texts,
		rules: reviewRuleFiles(setup.reviewFiles),
		globs: setup.tripwires ?? [],
		shown: shownOnBranch(book, tree.at.branch),
		kept: calledOnBranch(book, tree.at.branch).kept
	});
}

// One Logbook entry for each Tripwire a draft shows a person.
function noteTripwires(note: Note, found: readonly Tripwire[]): void {
	for (const t of found) {
		note({
			kind: 'tripwire',
			file: t.file,
			content: t.content,
			tripped: t.kind,
			...(t.kind === 'path' ? { guard: t.guard } : { line: t.line, pattern: t.pattern })
		});
	}
}

// The Tripwires a revisit pass's pushed fix leaves on its branch, and the Tickets the branch built.
async function revisitTripwires(deps: Deps, setup: Setup, feature: Feature, tree: Worktree) {
	const built = await tree.built();
	const tickets = await deps.tracker.tickets(feature.id);
	const done = tickets.filter((t) => built.has(t.id));
	const found = await branchTripwires(setup, deps.logbook, feature, tree, [
		feature.body,
		...done.map((t) => t.body)
	]);
	return { found, built };
}

// Those of `found` that a hand-back does not already ask about: a file with an open Tripwire step, or one a person asked to undo, still waits as it did, whatever a Conflict fix made of its content.
function newTripwires(
	found: readonly Tripwire[],
	back: HandedBack,
	calls: TripwireCalls
): readonly Tripwire[] {
	const kept = new Set(calls.kept.map((k) => k.file));
	const open = back.steps.flatMap((s) => s.tripwires ?? []).filter((t) => !kept.has(t.file));
	const asked = new Set([...open.map((t) => t.file), ...calls.undo]);
	return found.filter((t) => !asked.has(t.file));
}

// A revisit pass's fix pushed and left Tripwires on the branch: the draft's body gets them, with the Publish mark saying one holds, and the Feature goes to a person with the Cause tripwire, as a build's does.
async function holdOnTripwires(
	deps: Deps,
	setup: Setup,
	of: HandingOver,
	pull: Pull,
	found: readonly Tripwire[],
	// the pull request body as the fix wrote it
	body: string
): Promise<void> {
	noteTripwires(of.note, found);
	await handOver(
		deps,
		setup,
		of,
		pull,
		{
			why: `its branch trips ${plural(found.length, 'Tripwire')}`,
			cause: 'tripwire',
			steps: [{ cause: 'tripwire', tripwires: steppedTripwires(found) }],
			sentence: tripwireSentence(found.length),
			ended: tripwireSentence(found.length, 'then'),
			detail: found.map(tripwireLine).join('\n'),
			section: 'Tripwires',
			next: tripwireStep(signalsBeside(setup.signals, of.back)),
			left: { kind: 'tripwires', tripwires: found }
		},
		withTripwires(body, found, of.back !== undefined)
	);
}

// The Session a Pull-check fix round runs in: the head commit's, resumed, or a new one when this machine has none.
type PullFixSession = { readonly kind: 'resume' | 'fresh'; readonly id: string };

// The branch a Feature's own branch is cut from: the one its **Base:** line names, else the base branch. Its draft still opens against the base branch, which is the branch it conflicts with.
function builtOn(feature: Feature, setup: Setup): string {
	const base = baseOf(feature.body);
	return base !== null && 'branch' in base ? base.branch : setup.baseBranch;
}

// The branch a revisit pass opens a draft's worktree on, for its Feature: the one it is built on for a Pull-check fix, the draft's own base for a Conflict fix.
type RevisitBase = (feature: Feature, setup: Setup) => string;

// The draft's own base, the branch the Code host says it conflicts with.
const pullBase: RevisitBase = (_feature, setup) => setup.baseBranch;

// A draft a revisit pass leaves alone after all, said so.
function leftAlone(deps: Deps, pull: Pull, why: string) {
	deps.say(`${pull.url}: left alone, ${why}`);
	return { kind: 'skipped' as const, why };
}

// A revisit pass's fix as it opens: the Feature with its Logbook and Signals, and the worktree of the draft's branch moved on to the remote's. Or why it goes no further: the day has spent its limit, or the draft is left alone, as one whose branch here holds commits the Code host lacks or whose head commit is not Nightjar's.
async function openRevisit(
	deps: Deps,
	setup: Setup,
	{ draft, feature: id, handedBack }: RevisitedDraft,
	where: Where,
	base: RevisitBase
): Promise<
	| ({ readonly kind: 'paused' } & Pause)
	| { readonly kind: 'skipped'; readonly why: string }
	| {
			readonly kind: 'open';
			readonly feature: Feature;
			readonly note: Note;
			readonly signals: FeatureSignals;
			readonly tree: Worktree;
	  }
> {
	const day = deps.spend.dayOver(deps.now(), setup.limits.dailyUsd);
	if (day !== null) {
		return { kind: 'paused', ...dailyPaused({ why: day, limit: DAILY_LIMIT }, deps, setup) };
	}
	const feature = await deps.tracker.feature(id);
	const plain = noteFor(deps.logbook, feature.id, deps.now);
	const note = handedBack === undefined ? plain : notedBeside(plain, handedBack);
	where.note = note;
	const signals = signalsOf(deps.tracker, feature.id, note);
	const tree = await deps.openWorktree(
		setup.root,
		setup.worktrees,
		draft.branch,
		base(feature, setup),
		setup.env,
		(line) => deps.say(`${hash(feature.id)}: ${line}`)
	);
	where.commit = () => noteCommit(tree);
	if (!(await tree.toRemote())) {
		return leftAlone(deps, draft.pull, 'its branch here holds commits the Code host lacks');
	}
	// the worktree may be new, or reused with its dependencies gone; its check would fail on that, and no fix round mends it
	const ran = await ensureSetUp(deps, setup, tree, feature.id, note);
	if (ran !== null && !ran.ok) {
		return leftAlone(deps, draft.pull, `the setup command \`${ran.command}\` failed`);
	}
	const trailers = await tree.headTrailers();
	if (![...trailers.keys()].some((k) => k.startsWith(TRAILER_PREFIX))) {
		return leftAlone(deps, draft.pull, "its head commit is not Nightjar's");
	}
	return { kind: 'open', feature, note, signals, tree };
}

// The model and effort a revisited Feature's Workflow gives a new Session of a revisit pass, as it gave the build's; empty on no Workflow, and on one the Feature can no longer pick.
function revisitDefaults(setup: WorkflowSettings, feature: Feature) {
	const chosen = chooseWorkflow(setup, feature.body);
	return workflowDefaults(chosen.kind === 'workflow' ? chosen.workflow : undefined);
}

// A round of a revisit pass's fix: the Feature, the worktree of its draft's branch, the pull request, and the Session the round is named by until its own runs: the resumed one, or the id its first fresh Try runs under.
interface RevisitRun {
	readonly feature: Feature;
	readonly tree: Worktree;
	readonly pull: Pull;
	readonly session: string;
	readonly round: number;
	readonly note: Note;
	// where the fix is, for a fault that escapes it: it names the Session the round is in
	readonly where: Where;
}

// What a round's Session is to its revisit pass: how it starts, its Coding agent call and how its ledger line words each answer. The pass adds the rest: the reset to the commit before the round, its dollars and minutes, its building mark and its ledger lines.
type RevisitSession<R extends Tried> = Pick<RoundWork<R>, 'start' | 'request' | 'outcome'>;

// What one pass's rounds are: the ledger step they are logged under and shown as, their limits, and the attempt branch a round that does not finish is kept on.
interface RevisitPass {
	readonly step: 'pullChecks' | 'conflicts';
	// how the run names the round, such as "Pull-check fix 1"
	readonly name: string;
	readonly rounds: number;
	readonly cap: number;
	readonly minutes: number;
	// what the attempt branch's name ends in, after `-attempt-`
	readonly attempt: string;
	readonly carries: 'pullFix' | 'conflictFix';
}

// What a round of either revisit pass does alike, from its start: it shows itself, its check's fix rounds too, as its pass's round; runs its Session through the Session runner, each Try after a Passing fault from the commit before the round; logs each Session to the ledger under its pass's step; keeps to its pass's dollars and minutes; throws what it left away onto its attempt branch when it does not finish; and pushes a fix that is green and committed.
async function revisitRound(deps: Deps, setup: Setup, o: RevisitRun, pass: RevisitPass) {
	const { feature, tree, pull, round, note, where } = o;
	const { name, cap, minutes } = pass;
	const show = buildingOf(feature, deps.now);
	// the Session the round is in: once its own ran, the one its last Try ran under, which its fix rounds resume and its commit names
	let session = o.session;
	const chosen = chooseWorkflow(setup, feature.body);
	const fingerprint = await deps.fingerprint?.(chosen.kind === 'workflow' ? chosen : null);
	const ledger = ledgerWriter(
		{ now: deps.now, record: (e) => deps.spend.record(e) },
		{ repo: setup.repo, feature: feature.id, branch: tree.at.branch, fingerprint }
	);
	const building = (id: string, attempt = 1) => {
		ledger.started();
		deps.status.doing(
			show({
				ticket: null,
				step: pass.step,
				round,
				rounds: pass.rounds,
				...(attempt > 1 ? { retry: { attempt, of: TRIES } } : {}),
				session: id
			})
		);
	};
	// every line of the round, its check's fix rounds' too, under the pass's step
	const log = (entry: LogEntry) => {
		ledger.write({ ...entry, step: pass.step });
	};
	// the round, and a fault that escapes it, are in Session `id` from here on
	const inSession = (id: string) => {
		session = id;
		where.run = { ...where.run, session: id };
	};
	const checks = branchCheck(
		deps,
		setup,
		tree,
		note,
		waitTeller(deps, feature.id, hash(feature.id))
	);
	const before = await tree.head();
	// Takes the branch back to `before`; what the round left is kept on its attempt branch, which the Logbook names with `why`.
	const throwAway = async (why: string): Promise<string | null> => {
		const side = await tree.discard(before, pass.attempt);
		if (side !== null) note({ kind: 'thrownAway', branch: side, why, session });
		return side;
	};
	building(session);
	const due = deps.now().getTime() + minutes * 60_000;
	// the pass's minutes leave out what the round waited for a Turn or the base (docs/adr/0069)
	const deadline = () => due + checks.waited();
	return {
		// the Session the round is in now
		session: () => session,
		throwAway,
		// The round's own Session: a Try that ends on a Passing fault is followed by another from the commit before the round, while the pass's dollars and minutes leave room after the wait. A new Session that could not go on on another login is followed by one more, what it left thrown away.
		run: async <R extends Tried>(work: RevisitSession<R>) => {
			const ran = await runSession<R>(runnerOf(deps, setup, tree), {
				...work,
				name,
				reset: { to: 'commit', commit: before },
				usd: cap,
				deadline: deadline(),
				line: { step: pass.step, ticket: null },
				building: (id, attempt) => {
					inSession(id);
					building(id, attempt);
				},
				log,
				again: async (_session, why) => {
					await throwAway(why);
				}
			});
			inSession(ran.sessionId);
			return ran;
		},
		// The round given up, what it left thrown away; the attempt branch that keeps it, if any, is in the end.
		gaveUp: async (why: string, usd: number) => {
			const side = await throwAway(why);
			deps.say(
				`${hash(feature.id)}: ${name} gave up: ${why}${side === null ? '' : `; the attempt is kept on ${side}`}`
			);
			return { kind: 'gaveUp' as const, pull, round, why, usd, side };
		},
		// The round a pause or a person stopped, what it left thrown away.
		halted: async (halt: Halt) => {
			await throwAway(haltWhy(halt));
			if (halt.kind === 'paused') {
				return {
					kind: 'paused' as const,
					...dailyPaused({ why: halt.why, ...pauseFacts(halt) }, deps, setup)
				};
			}
			// the Logbook records a stop as structure, whoever asked for it (docs/adr/0030); the pass lets go of the Feature once, after the round's own entry (`letGoOfRevisit`)
			note({ kind: 'stopped' });
			return { kind: 'stopped' as const };
		},
		// The repo's check on work no Session has changed yet: a merge that stopped on no conflict.
		check: () => checks.run({ run: 'work', ticket: null, session, forTicket: false }),
		// `setup` ran in the worktree, so the round's next check runs.
		setupRan: () => {
			checks.setupRan();
		},
		// The quick command and the repo's check with their usual rounds, in the round's Session, within what is left of its dollars and minutes; `check` is its result when it already ran on the work as it stands, left out when a Session has just changed it.
		fixRounds: (spent: number, check: CheckResult | undefined, of: Fixing) =>
			fixUntilGreen(
				{
					deps,
					setup,
					tree,
					building: (_ticket, id, _rounds, attempt) => {
						building(id, attempt);
					},
					quicking: (_ticket, id, quick, attempt) => {
						ledger.started();
						deps.status.doing(
							show({
								ticket: null,
								step: 'quick',
								...quick,
								...(attempt !== undefined && attempt > 1 ? { retry: { attempt, of: TRIES } } : {}),
								session: id
							})
						);
					},
					rerunning: (_ticket, id) => {
						ledger.started();
						deps.status.doing(
							show({ ticket: null, step: 'rerun', round: null, rounds: null, session: id })
						);
					},
					log: (e) => log(e),
					note,
					checks
				},
				{
					ticket: null,
					name,
					sessionId: session,
					cap,
					spent,
					...(check === undefined ? {} : { check }),
					of,
					deadline
				}
			),
		// Why the fix rounds stopped short of a green check: one of the round's own caps, else they ran out.
		stillRed: (spent: number) => {
			if (!allowanceOf(deps)(cap, spent).enough) return `it reached its cap of ${dollars(cap)}`;
			if (deps.now().getTime() >= deadline()) return `it ran past its ${String(minutes)} minutes`;
			return `\`${setup.check}\` still fails after the fix rounds`;
		},
		// The green fix, committed, pushed: on the Code host, set aside because a person pushed first, or failed on a fault. A pushed one says what its check passed on, for the body.
		push: async (summary: string, fixed: FixEnd) => {
			const of = { feature: feature.id, note };
			const { spent: usd, flaky, base } = fixed;
			let pushed: PushEnd;
			try {
				pushed = await pushBranch(deps, tree, of, pass.carries);
			} catch (fault) {
				// the commit is dropped, with no attempt branch: a branch ahead of the Code host's would leave the draft alone, and its trailer would count as a round used. The fix runs again after the pause.
				if (fault instanceof RateLimit) await tree.revert(before);
				throw fault;
			}
			if (pushed.kind === 'diverged') {
				return {
					kind: 'diverged' as const,
					pull,
					round,
					side: pushed.side,
					...(pushed.secret === undefined ? {} : { secret: pushed.secret }),
					usd
				};
			}
			if (pushed.kind === 'fault') {
				const { fault } = pushed;
				return { kind: 'faulted' as const, pull, round, fault, title: feature.title, usd };
			}
			deps.say(`${hash(feature.id)}: ${name} pushed to ${pull.url}`);
			const passed: PassedOn = {
				...(flaky === undefined ? {} : { flaky }),
				...(base === undefined ? {} : { base })
			};
			return { kind: 'fixed' as const, pull, round, summary, usd, ...passed };
		}
	};
}

type Round = Awaited<ReturnType<typeof revisitRound>>;

async function pullFixRound(
	deps: Deps,
	setup: Setup,
	o: Omit<RevisitRun, 'session'> & {
		readonly draft: NightjarDraft;
		readonly session: PullFixSession;
	}
): Promise<PullFixRound> {
	const { feature, tree, draft, round } = o;
	const { pullFixUsd: cap, pullFixMinutes: minutes } = setup.limits;
	// the whole round, the check's own fix rounds too, shows as the Pull-check fix it is
	const r = await revisitRound(
		deps,
		setup,
		{ ...o, session: o.session.id },
		{
			step: 'pullChecks',
			name: `Pull-check fix ${String(round)}`,
			rounds: setup.limits.pullFixRounds,
			cap,
			minutes,
			attempt: `pull-fix-${String(round)}`,
			carries: 'pullFix'
		}
	);
	// a new Session knows nothing of the work: it is given the Feature and the branch's diff as it stands
	const fresh =
		o.session.kind === 'fresh' ? { feature, diff: await tree.diff(DIFF_CHARS) } : undefined;
	// the whole log of each failed check the Code host read, saved before the report cuts it; a check whose log could not be read saves nothing and its section names no file
	const failed = draft.checks.failed;
	const saved = await tree.savePullLogs(failed.map((f) => f.log));
	const { report, whole } = pullChecksGate(failed, saved);
	// a fresh round's every Try is a new Session, the first under the id the round was opened with; a resumed round's resumes the head commit's each Try
	const start: Start =
		o.session.kind === 'fresh'
			? { kind: 'fresh', first: o.session.id }
			: { kind: 'resume', sessionId: o.session.id };
	const { answer: got, usd } = await r.run<FixOutcome>({
		start,
		request: (t) =>
			deps.codingAgent.fix({
				kind: 'fix',
				at: tree.at,
				of: fresh === undefined ? { kind: 'pullChecks' } : { kind: 'pullChecks', fresh },
				resume: t.sessionId,
				round,
				tail: report,
				...(whole.length === 0 ? {} : { wholeLogs: whole }),
				...(fresh === undefined ? {} : revisitDefaults(setup, feature)),
				budgetUsd: t.budgetUsd,
				...(t.minutes === undefined ? {} : { minutes: t.minutes })
			}),
		outcome: (answer) => {
			switch (answer.kind) {
				case 'paused':
					return { outcome: `paused: ${answer.why}`, end: 'paused' };
				case 'aborted':
					return { outcome: STOPPED, end: 'stopped' };
				case 'failed':
					return { outcome: `pull checks ${String(round)} failed: ${answer.why}`, end: 'failed' };
				case 'gaveUp':
					return { outcome: `pull checks ${String(round)} gave up`, end: 'gaveUp' };
				case 'fixed':
					return { outcome: `pull checks ${String(round)}`, end: 'done' };
			}
		}
	});
	switch (got.kind) {
		case 'paused':
		case 'aborted':
			return r.halted(got);
		case 'failed': {
			// a new Session that was lost on its way to another login has started again already, once
			if (got.notResumed !== true || o.session.kind === 'fresh') return r.gaveUp(got.why, usd);
			// as where this machine lacks the head commit's Session; one that moved to another login may have left work
			const said = `Session ${o.session.id} was not resumed: ${NOT_RESUMED}`;
			await r.throwAway(said);
			deps.say(`${hash(feature.id)}: ${said}, starting a new one`);
			return pullFixRound(deps, setup, { ...o, session: { kind: 'fresh', id: deps.newId() } });
		}
		case 'gaveUp':
			return r.gaveUp('the Session could not fix the Pull checks', usd);
	}
	// the quick command and then the check run first, in the fix rounds' own hands, which resume the Session the last Try ran under
	const fixed = await r.fixRounds(usd, undefined, { kind: 'build' });
	if (fixed.halt !== undefined) return r.halted(fixed.halt);
	if (!fixed.check.ok) return r.gaveUp(r.stillRed(fixed.spent), fixed.spent);
	const summary = [got.summary, ...fixed.summaries].join('\n\n');
	if (!(await tree.commitPullFix(round, summary, r.session()))) {
		return r.gaveUp('the Session changed no file', fixed.spent);
	}
	return r.push(summary, fixed);
}

// One the Conflict fix pass takes: the Code host says it conflicts with its base.
export type ConflictingDraft = RevisitedDraft;

export type ConflictFixOutcome = RevisitOutcome<
	// the files the Session resolved
	{ readonly files: readonly string[] },
	// the merge and what the Session left are kept on the -attempt-conflicts side branch `side`; `conflicting` are the files the merge stopped on
	{ readonly side: string | null; readonly conflicting: readonly string[] }
>;

type ConflictFixRound = RoundEnd<ConflictFixOutcome>;

// What a Conflict fix that did not finish is kept on: the Feature's branch with this after `-attempt-`.
const CONFLICTS_ATTEMPT = 'conflicts';

// One Conflict fix on a draft that conflicts with its base (docs/adr/0011): Nightjar merges the base into the branch, a new Session resolves the conflicts the merge stopped on, or fixes the check that fails on a merge that stopped on none, the repo's check runs with the usual fix rounds in that Session, and one merge commit with a Factory-Conflicts trailer is pushed only when it is green. No Review and no Step runs after it; the pull request body gains the fix's block in its Conflicts section, and that is all.
// A fault that escapes it is thrown as a BuildFault that names the Conflict fix.
export function fixConflicts(
	deps: Deps,
	setup: Setup,
	conflicting: ConflictingDraft
): Promise<ConflictFixOutcome> {
	return revisiting('conflictFix', conflicting, (where) =>
		resolveConflicting(deps, setup, conflicting, where)
	);
}

async function resolveConflicting(
	deps: Deps,
	setup: Setup,
	conflicting: ConflictingDraft,
	where: Where
): Promise<ConflictFixOutcome> {
	const { draft, handedBack: back } = conflicting;
	const { pull } = draft;
	const beside = back === undefined ? {} : { back };
	const opened = await openRevisit(deps, setup, conflicting, where, pullBase);
	if (opened.kind !== 'open') return opened;
	const { feature, note, signals, tree } = opened;
	// the Code host's word was stale: there is nothing to merge
	if (!(await tree.behindBase())) return leftAlone(deps, pull, `its branch holds ${tree.at.base}`);
	const base = tree.at.base;
	const handing = async (session: string | null) => ({
		feature,
		note,
		built: await tree.built(),
		session,
		base,
		head: await tree.head(),
		...beside
	});
	// counted from the branch, so neither a new run nor taking needs a person off resets it
	const used = await tree.conflictFixes();
	const rounds = setup.limits.conflictFixRounds;
	if (used >= rounds) {
		const why = `it has had its ${conflictFixes(rounds)}`;
		deps.say(`${hash(feature.id)}: ${pull.url} conflicts with ${base}, and ${why}`);
		const trailers = await tree.headTrailers();
		const of = await handing(trailers.get(SESSION_TRAILER) ?? null);
		const tried = { files: null, side: null };
		await handOverConflicts(deps, setup, of, pull, why, tried, draft.body, rounds);
		return { kind: 'atLimit', pull, rounds };
	}
	const round = used + 1;
	// a new Session, as the head commit's knows nothing of the base's changes
	const session = deps.newId();
	where.run = { ...where.run, place: { kind: 'conflictFix', round }, session };
	deps.say(
		`${hash(feature.id)}: ${pull.url} conflicts with ${base}, Conflict fix ${String(round)}`
	);
	await signals.on('working');
	// a fault, thrown or of the push, leaves working on for the hand-back to let go, and a Rate limit for the end of the pause
	const got = await conflictFixRound(deps, setup, {
		feature,
		tree,
		pull,
		session,
		round,
		note,
		where
	});
	// the Session the fix ended in: its last Try's
	const last = where.run.session ?? session;
	// a push that faulted ends the fix as any fault does: in the Logbook with its stack, naming the fix for the hand-back
	if (got.kind === 'faulted') {
		const run = withCommit(where.run, await noteCommit(tree));
		return { ...got, fault: faultAt(got.fault, run, note) };
	}
	// every Conflict fix that ran says so in the body, the one that gave up too
	const ran = (f: Pick<ConflictFix, 'outcome' | 'summary' | 'files' | 'usd'>) =>
		withConflictFix(draft.body, { round, ...f });
	if (got.kind === 'gaveUp') {
		const why = `Conflict fix ${String(round)} gave up: ${got.why}`;
		const tried = { files: got.conflicting, side: got.side };
		const body = ran({
			outcome: 'gave up',
			summary: `It gave up: ${got.why}${got.why.endsWith('.') ? '' : '.'}`,
			files: got.conflicting,
			usd: got.usd
		});
		await handOverConflicts(deps, setup, await handing(last), pull, why, tried, body);
		return got;
	}
	if (got.kind === 'fixed') {
		const fixed = withPassedOn(
			ran({ outcome: 'fixed', summary: got.summary, files: got.files, usd: got.usd }),
			setup.check,
			got
		);
		// the merge and the resolution may have added what no Ticket asked for: a Tripwire holds the Feature for a person, here as in a build (docs/adr/0050)
		const { found, built } = await revisitTripwires(deps, setup, feature, tree);
		const calls = calledOnBranch(deps.logbook.read(feature.id) ?? [], tree.at.branch);
		const fresh = back === undefined ? found : newTripwires(found, back, calls);
		// the content a person already waits to look at changed under them: the next build takes it as shown
		noteTripwires(
			note,
			found.filter((t) => !fresh.includes(t))
		);
		if (fresh.length === 0) {
			await deps.codeHost.editBody(pull, fixed);
			await markDraft(deps, pull, feature.id, note);
		} else {
			await markDraft(deps, pull, feature.id, note);
			await holdOnTripwires(
				deps,
				setup,
				{ feature, note, built, session: last, head: await tree.head(), ...beside },
				pull,
				fresh,
				fixed
			);
			return got;
		}
	}
	if (got.kind === 'diverged') {
		branchMovedHappened(
			deps,
			feature.id,
			tree.at.branch,
			got.side,
			signalsBeside(setup.signals, back),
			got.secret,
			back
		);
	}
	await letGoOfRevisit(deps, setup, { feature, tree, note, session: last, ...beside }, got);
	return got;
}

// One Conflict fix from its start: the merge of the base, what came of it, and its Logbook entry.
async function conflictFixRound(
	deps: Deps,
	setup: Setup,
	o: RevisitRun
): Promise<ConflictFixRound> {
	const { round } = o;
	// the whole Conflict fix, the check's own fix rounds too, shows as the Conflict fix it is
	const r = await revisitRound(deps, setup, o, {
		step: 'conflicts',
		name: `Conflict fix ${String(round)}`,
		rounds: setup.limits.conflictFixRounds,
		cap: setup.limits.conflictFixUsd,
		minutes: setup.limits.conflictFixMinutes,
		attempt: CONFLICTS_ATTEMPT,
		carries: 'conflictFix'
	});
	const merged = await o.tree.mergeBase();
	const conflicting = merged.kind === 'conflicts' ? merged.files : [];
	const got = await resolveMerge(deps, setup, o, r, conflicting);
	o.note({
		kind: 'conflictFix',
		round,
		rounds: setup.limits.conflictFixRounds,
		conflicting: [...conflicting],
		...revisitEnd(got),
		...(got.kind === 'fixed' ? { commit: await o.tree.head() } : {}),
		session: r.session()
	});
	return got;
}

// A merge that stopped on the files `conflicting`, or on none, resolved: a new Session for the conflicts, or for a check that fails on a merge with none; the repo's check with the usual fix rounds in that Session; and one merge commit pushed only when it is green and holds no conflict marker.
async function resolveMerge(
	deps: Deps,
	setup: Setup,
	o: RevisitRun,
	r: Round,
	conflicting: readonly string[]
): Promise<ConflictFixRound> {
	const { feature, tree, session, round } = o;
	const { conflictFixMinutes: minutes } = setup.limits;
	const gaveUp = async (why: string, usd: number): Promise<ConflictFixRound> => ({
		...(await r.gaveUp(why, usd)),
		conflicting
	});
	// a resolution that leaves a conflict marker in any file it changes resolved nothing there
	const markers = async (): Promise<string | null> => {
		const marked = await withMarkers(tree, await tree.changed());
		return marked.length === 0
			? null
			: `it left conflict markers in ${marked.map((f) => `\`${f}\``).join(', ')}`;
	};
	// a merge that took in a changed lock file, `.nvmrc` or `mise.toml` leaves the install behind it, and the check would run over the old one, which no fix round in the sandbox can mend: setup runs again first
	const setUp = async (usd: number): Promise<ConflictFixRound | null> => {
		const ran = await ensureSetUp(deps, setup, tree, feature.id, o.note);
		if (ran !== null) r.setupRan();
		if (ran === null || ran.ok) return null;
		return gaveUp(
			`the setup command \`${ran.command}\` could not run again after the merge, since ${ran.again ?? 'the worktree was never set up'}`,
			usd
		);
	};
	const stopped = conflicting.length > 0;
	if (!stopped) {
		const failed = await setUp(0);
		if (failed !== null) return failed;
	}
	// a merge with no conflict to resolve goes straight to the check, which no Session has changed the work for
	let first: CheckResult | undefined = stopped ? undefined : await r.check();
	let summary = `Merged ${tree.at.base}, which had no conflict to resolve.`;
	let files: readonly string[] = [];
	let spent = 0;
	// a new Session resolves the conflicts the merge stopped on, or fixes a check that fails on a merge with none; the usual fix rounds resume it
	if (first === undefined || !first.ok) {
		if (stopped) deps.say(`${hash(feature.id)}: the merge stopped on ${conflicting.join(', ')}`);
		const baseCommits = await tree.baseCommits(DIFF_CHARS);
		const report = first === undefined ? {} : { report: first.tail };
		// every Session is a new one, the first under the id the fix was opened with; each after it starts again from the commit before the merge, so it merges the base once more
		const { answer: got, usd } = await r.run<ConflictsOutcome>({
			start: { kind: 'fresh', first: session },
			request: async (t) => {
				if (t.sessionId !== session) await tree.mergeBase();
				return deps.codingAgent.conflicts({
					kind: 'conflicts',
					at: tree.at,
					sessionId: t.sessionId,
					feature,
					files: conflicting,
					baseCommits,
					...report,
					...revisitDefaults(setup, feature),
					budgetUsd: t.budgetUsd,
					minutes: t.minutes ?? minutes
				});
			},
			outcome: (answer) => {
				switch (answer.kind) {
					case 'paused':
						return { outcome: `paused: ${answer.why}`, end: 'paused' };
					case 'aborted':
						return { outcome: STOPPED, end: 'stopped' };
					case 'failed':
						return { outcome: `conflicts ${String(round)} failed: ${answer.why}`, end: 'failed' };
					case 'blocked':
						return { outcome: `conflicts ${String(round)} blocked`, end: 'gaveUp' };
					case 'resolved':
						return { outcome: `conflicts ${String(round)}`, end: 'done' };
				}
			}
		});
		switch (got.kind) {
			case 'paused':
			case 'aborted':
				return r.halted(got);
			case 'failed':
				return gaveUp(got.why, usd);
			case 'blocked':
				return gaveUp(`the Session is blocked: ${got.blocker}`, usd);
			case 'resolved':
				summary = got.summary;
				files = got.files;
				spent = usd;
		}
		if (stopped) {
			if (files.length === 0) return gaveUp('the Session resolved no file', spent);
			const marked = await markers();
			if (marked !== null) return gaveUp(marked, spent);
			const failed = await setUp(spent);
			if (failed !== null) return failed;
		}
		// the Session changed the work: the quick command and then the check run on it first, in the fix rounds' own hands
		first = undefined;
	}
	const fixed = await r.fixRounds(spent, first, { kind: 'conflicts' });
	if (fixed.halt !== undefined) return r.halted(fixed.halt);
	if (!fixed.check.ok) return gaveUp(r.stillRed(fixed.spent), fixed.spent);
	// the check's fix rounds may have written a marker back
	const marked = await markers();
	if (marked !== null) return gaveUp(marked, fixed.spent);
	const all = [summary, ...fixed.summaries].join('\n\n');
	if (!(await tree.commitConflictFix(round, all, r.session()))) {
		return gaveUp('no merge was left to commit', fixed.spent);
	}
	const pushed = await r.push(all, fixed);
	return pushed.kind === 'fixed' ? { ...pushed, files } : pushed;
}

// A line git writes to mark a conflict: the start of our side or the end of theirs.
const CONFLICT_MARKER = /^(?:<{7}|>{7})(?: |$)/m;

// Those of `files` that still hold a conflict marker.
async function withMarkers(tree: Worktree, files: readonly string[]): Promise<string[]> {
	const marked: string[] = [];
	for (const file of files) {
		const text = await tree.read(file);
		if (text !== null && CONFLICT_MARKER.test(text)) marked.push(file);
	}
	return marked.sort();
}

// How a push ended: on the Code host; set aside on `side` because a person pushed first, or, with `secret`, because the Code host refused it for a secret at those places (the work is on `side`, and the branch keeps its commits for a person to take the secret out of); or failed on a fault.
export type PushEnd =
	| { readonly kind: 'pushed' }
	| { readonly kind: 'diverged'; readonly side: string; readonly secret?: readonly SecretSpot[] }
	| { readonly kind: 'fault'; readonly fault: unknown };

// What a push carries: on a fault a Pull-check fix or a Conflict fix is set aside, and a Feedback round's commit too unless an unpushed Ticket's commit lies under it.
type Carries = 'build' | 'feedbackRound' | 'pullFix' | 'conflictFix';

// Every push of a Feature's branch; a failure is sorted by git, never by the message (ADR 0010). A branch that moved on the Code host hands the Feature to a person: the caller lets go of it with needs a person and `branchMovedComment`.
async function pushBranch(
	deps: Deps,
	tree: Worktree,
	of: { readonly feature: ItemId; readonly note: Note },
	carries: Carries
): Promise<PushEnd> {
	const { feature, note } = of;
	const { branch } = tree.at;
	try {
		await deps.codeHost.push(tree.at.folder, branch);
		return { kind: 'pushed' };
	} catch (fault) {
		// the commits stay on the branch, unpushed, and go out when the build runs again after the pause
		if (fault instanceof RateLimit) throw fault;
		// the Code host's push protection found a secret: the one failure sorted by what the Code host said, which its adapter reads (docs/adr/0050)
		if (fault instanceof SecretRefused) {
			const side = await tree.setAsideSecret();
			const where = fault.spots.map(spotText).join(', ');
			const found = `the Code host refused the push: it found a secret${where === '' ? '' : ` in ${where}`}`;
			note({ kind: 'thrownAway', branch: side, why: found });
			note({ kind: 'handed', to: 'human', why: found, cause: 'secretFound' });
			deps.say(`${hash(feature)}: handed to a person, ${found}; the work is kept on ${side}`);
			return { kind: 'diverged', side, secret: fault.spots };
		}
		const outcome = await tree.pushOutcome();
		if (outcome === 'pushed') {
			deps.say(
				`${hash(feature)}: the push of ${branch} failed, yet the Code host holds it: ${why(fault)}`
			);
			return { kind: 'pushed' };
		}
		if (outcome === 'fault') {
			return { kind: 'fault', fault: await setAsideOnFault(tree, note, carries, fault) };
		}
		const side = await tree.setAsidePush();
		// a branch that diverged has a remote head, so none to go back to is a fault like any other
		if (side === null) return { kind: 'fault', fault };
		const moved = branchMovedWhy(branch);
		note({ kind: 'thrownAway', branch: side, why: moved });
		// the person's commits and Nightjar's have to be brought together, as a merge conflict's are
		note({ kind: 'handed', to: 'human', why: moved, cause: 'conflict' });
		deps.say(
			`${hash(feature)}: handed to a person, ${branch} moved on the Code host; the work is kept on ${side}`
		);
		return { kind: 'diverged', side };
	}
}

// The fault a push ended on, naming the side branch when the work was set aside so that no unpushed commit counts as done or holds a pass back.
async function setAsideOnFault(
	tree: Worktree,
	note: Note,
	carries: Carries,
	fault: unknown
): Promise<unknown> {
	const keeps =
		carries === 'build' || (carries === 'feedbackRound' && (await tree.holdsUnpushedTicket()));
	const side = keeps ? null : await tree.setAsidePush();
	if (side === null) return fault;
	note({ kind: 'thrownAway', branch: side, why: `its push failed: ${why(fault)}` });
	return new Error(`${why(fault)}; the work is kept on ${side}`);
}

// The Review: its Standards and Spec axes, each a Session of its own on the Review's cap and with its own retry, run at the same time and joined by Nightjar (`joinAxes`). A pause of either pauses the run; null when neither axis finished.
async function reviewFeature(
	deps: Deps,
	setup: Setup,
	tree: Worktree,
	feature: Feature,
	built: readonly Ticket[],
	declined: readonly Declined[],
	settled: readonly Settled[],
	tickets: TicketProgress[],
	show: ShowBuilding,
	log: (entry: LogEntry) => void,
	note: Note,
	// the screenshots the build's capture took, for the Spec axis alone
	evidence?: ReviewEvidence,
	proofs: readonly ProofResult[] = [],
	// the Verifier's result for each acceptance criterion, when it ran; they join the Review as the Proof results do
	verified: readonly VerifierResult[] = [],
	// the check that passed on the commit under review, for the Spec axis alone
	check: GreenCheck | null = null,
	since: Scopes = {}
): Promise<Review | null | { readonly paused: Pause }> {
	const before = await tree.head();
	const review = (axis: ReviewAxis) =>
		reviewAxis({
			deps,
			setup,
			tree,
			before,
			feature,
			built,
			// an axis is shown only the issues it raised that a round declined; one logged before the axes is shown to both
			declined: declined.filter((d) => d.axis === undefined || d.axis === axis),
			settled,
			tickets,
			show,
			log,
			note,
			axis,
			proofs,
			// Standards judges the code against the rules, never what the app looks like
			...(axis === 'spec' && evidence !== undefined ? { evidence } : {}),
			...(axis === 'spec' && check !== null ? { check } : {}),
			...(since[axis] === undefined ? {} : { since: since[axis] })
		});
	const [standards, spec] = await Promise.all([review('standards'), review('spec')]);
	if (standards.kind === 'paused') return { paused: standards.pause };
	if (spec.kind === 'paused') return { paused: spec.pause };
	// the Proof results and the declines take part in the join: an unverified criterion is an issue a round may decline
	return joinAxes({ standards, spec }, proofs, declined, verified);
}

// One axis of the Review: its Session, through the Session runner, logged with its axis.
async function reviewAxis(o: {
	readonly deps: Deps;
	readonly setup: Setup;
	readonly tree: Worktree;
	readonly before: string;
	readonly feature: Feature;
	readonly built: readonly Ticket[];
	readonly declined: readonly Declined[];
	// the issues a person settled by picking a Choice, which the axis is told not to raise again
	readonly settled: readonly Settled[];
	readonly tickets: TicketProgress[];
	readonly show: ShowBuilding;
	readonly log: (entry: LogEntry) => void;
	readonly note: Note;
	readonly axis: ReviewAxis;
	// the Proof results; only the Spec axis's request carries them
	readonly proofs: readonly ProofResult[];
	readonly check?: GreenCheck;
	readonly evidence?: ReviewEvidence;
	readonly since?: RoundScope;
}): Promise<AxisReview | { readonly kind: 'paused'; readonly pause: Pause }> {
	const {
		deps,
		setup,
		tree,
		before,
		feature,
		built,
		declined,
		settled,
		tickets,
		show,
		note,
		axis
	} = o;
	const name = AXIS_NAMES[axis];
	// each issue the axis found, tagged with the axis, and on a scoped Review those Nightjar makes of the criteria it calls not met
	const issuesOf = (review: Review) =>
		[...review.issues, ...(o.since === undefined ? [] : unmetIssues(review.criteria ?? []))].map(
			(i) => ({ ...i, axis })
		);
	const { answer: got, sessionId } = await runSession<ReviewOutcome>(runnerOf(deps, setup, tree), {
		name: `${hash(feature.id)}: ${name} axis`,
		start: {
			kind: 'fresh',
			said: (id) => `${hash(feature.id)}: review, ${name} axis, session ${id}`
		},
		reset: { to: 'commit', commit: before },
		usd: setup.limits.reviewUsd,
		// every Try together runs within the review's minutes
		deadline: deps.now().getTime() + setup.limits.reviewMinutes * 60_000,
		// each axis's ledger line is its own, so its cost and Session read apart
		line: { step: 'review', ticket: null, axis },
		building: (id, attempt) =>
			deps.status.doing(
				show({
					ticket: null,
					step: 'review',
					round: null,
					rounds: null,
					...(attempt > 1 ? { retry: { attempt, of: TRIES } } : {}),
					session: id,
					tickets
				})
			),
		request: ({ sessionId: id, budgetUsd, minutes }) =>
			deps.codingAgent.review({
				kind: 'review',
				axis,
				at: tree.at,
				sessionId: id,
				feature,
				tickets: built,
				declined,
				...(settled.length === 0 ? {} : { settled }),
				...(axis === 'spec' && o.proofs.length > 0 ? { proofs: o.proofs } : {}),
				...(o.check === undefined ? {} : { check: o.check }),
				...(o.evidence === undefined ? {} : { evidence: o.evidence }),
				...(o.since === undefined ? {} : { since: o.since }),
				...(minutes === undefined ? {} : { minutes }),
				budgetUsd
			}),
		outcome: (answer) => {
			switch (answer.kind) {
				case 'paused':
					return { outcome: `paused: ${answer.why}`, end: 'paused' };
				// no Session ran, so the ledger has no line
				case 'skipped':
					return null;
				// Nightjar's verdict on the axis, whatever the Coding agent's answer says: approve exactly when no issue of it holds the Review back
				case 'reviewed':
					return { outcome: verdictOf(issuesOf(answer.review)), end: 'done' };
				// a stopped review is one that did not finish: the run is past its last Ticket
				case 'aborted':
					return { outcome: `failed: ${STOPPED}`, end: 'stopped' };
				case 'failed':
					return { outcome: `failed: ${answer.why}`, end: 'failed' };
			}
		},
		log: o.log,
		again: () => undefined
	});
	const unfinished = (): AxisReview => {
		note({
			kind: 'review',
			axis,
			verdict: null,
			summary: null,
			issues: [],
			session: sessionId
		});
		return { kind: 'unfinished' };
	};
	switch (got.kind) {
		case 'paused':
			return { kind: 'paused', pause: { why: got.why, ...pauseFacts(got) } };
		// the Logbook says it was skipped
		case 'skipped':
			deps.say(`${hash(feature.id)}: review, ${name} axis ${SKIPPED_TEXT}`);
			note({ kind: 'reviewSkipped', axis });
			return { kind: 'skipped' };
		case 'reviewed': {
			const { summary } = got.review;
			const issues = issuesOf(got.review);
			// Nightjar's verdict, as the ledger line has it
			const verdict = verdictOf(issues);
			const advisory = (got.review.advisory ?? []).map((i) => ({ ...i, axis }));
			// only a scoped Review has prior issues, so their presence says it was one
			const scoped =
				o.since === undefined
					? {}
					: { prior: (got.review.prior ?? []).map((i) => ({ ...i, axis })) };
			const also = advisory.length === 0 ? {} : { advisory };
			note({
				kind: 'review',
				axis,
				verdict,
				summary,
				issues,
				...scoped,
				...also,
				session: sessionId
			});
			return {
				kind: 'reviewed',
				summary,
				issues,
				...scoped,
				...also,
				...(got.review.criteria === undefined ? {} : { criteria: got.review.criteria })
			};
		}
		case 'aborted':
		case 'failed':
			return unfinished();
	}
}

// The sentences a Feature with a draft pull request is handed to a person in, said by both the new comment and the Status note's headline. Each names the cause, and where the build stopped when that is known, on one line: the Board reads the Status note's sentence back as its reason.
// Each is said `now`, as the comment and the note say the Feature's state, or `then`: in the past tense, after "Nightjar's build ended at <commit>:" in the pull request body, which stays true once the branch moves (docs/adr/0049).
type Tense = 'now' | 'then';

// A reason as the end of a sentence: on one line, since the Status note's headline is one, and with no full stop of its own.
const clause = (text: string) => text.replaceAll(/\s+/g, ' ').trim().replace(/\.+$/, '');
const plural = (n: number, word: string) => `${String(n)} ${word}${n === 1 ? '' : 's'}`;

// The most waiting Tickets the sentence names; more are counted.
const MOST_NAMED = 3;

// Why the build stopped with a draft pull request: the check, else Tickets that keep failing, else Tickets left waiting. A red check leads, as it is what stopped the build.
function stoppedSentence(
	o: {
		readonly left: readonly Waiting[];
		readonly red: {
			readonly ticket: ItemId;
			readonly broken?: true;
			readonly rounds: number;
			readonly stop?: FixStop;
		} | null;
		// why Tickets in a row failed alike, when they did
		readonly repeated: string | null;
		// how a Ticket is named
		readonly name: (id: ItemId) => string;
		// a Lone issue is its own Ticket, so the sentence names none
		readonly lone?: boolean;
	},
	tense: Tense = 'now'
): string {
	const now = tense === 'now';
	if (o.red !== null) {
		const after = o.lone === true ? '' : ` after Ticket ${o.name(o.red.ticket)}`;
		const check = now ? 'The check' : 'the check';
		if (o.red.broken === true) return `${check} could not run${after}.`;
		const still = now ? 'still fails' : 'still failed';
		// a limit that ended the rounds is named, as the person must know which one to change
		if (o.red.stop !== undefined) return `${check} ${still}${after}. ${stopSentence(o.red.stop)}`;
		if (o.red.rounds === 0)
			return `${check} ${now ? 'fails' : 'failed'}${after}, and no fix round ran.`;
		return `${check} ${still}${after}, and ${plural(o.red.rounds, 'fix round')} did not mend it.`;
	}
	if (o.repeated !== null)
		return now
			? `Stopped: Tickets keep failing: ${clause(o.repeated)}.`
			: `Tickets kept failing: ${clause(o.repeated)}.`;
	const named = o.left.map((w) => o.name(w.id)).join(', ');
	const which = o.left.length <= MOST_NAMED ? `: ${named}` : '';
	return `${now ? 'Stopped' : 'it stopped'} with ${plural(o.left.length, 'Ticket')} waiting${which}.`;
}

// Why the Review needs a person: its rounds ran out, one was thrown away, or it left issues only a person can settle.
function reviewSentence(open: ReviewLeftOpen, tense: Tense = 'now'): string {
	const its = tense === 'now' ? 'Its' : 'its';
	switch (open.kind) {
		case 'failed':
			return `Review round ${String(open.round)} was thrown away: ${clause(open.why)}.`;
		case 'exhausted':
			return `${its} Review still ${tense === 'now' ? 'asks' : 'asked'} for changes after ${plural(open.rounds, 'Review round')}.`;
		case 'person':
			return `${its} Review left ${plural(open.issues, 'issue')} for a person to settle.`;
	}
}

// Why Tripwires hold the Feature: its branch changes what judges it, and no Ticket names the file.
const tripwireSentence = (n: number, tense: Tense = 'now'): string =>
	tense === 'now'
		? `${plural(n, 'Tripwire')} ${n === 1 ? 'holds' : 'hold'} it for a person: its branch changes a guarded file or adds a guarded line that neither the Feature nor its Tickets name.`
		: `${plural(n, 'Tripwire')} held it for a person, as its branch changes what no Ticket names.`;

// Which Workflow wrote the note, and where it is.
const noteSentence = (workflow: string, tense: Tense = 'now'): string =>
	tense === 'now'
		? `The Workflow \`${workflow}\` wrote a note under \`${NOTES_FOLDER}/\` in this pull request, and it waits for a person to read it.`
		: `the Workflow \`${workflow}\` wrote a note under \`${NOTES_FOLDER}/\` in this pull request for a person to read.`;

const pausedSentence = (why: string) =>
	`${why.charAt(0).toUpperCase()}${why.slice(1)}${/[.!?]$/.test(why) ? '' : '.'}`;

// The most failing tests the comment names; more are counted, and the pull request lists them.
const MOST_FAILING = 5;

// A name as inline code, whatever backticks it holds.
const inlineCode = (text: string) => (text.includes('`') ? `\`\` ${text} \`\`` : `\`${text}\``);

// What failed, for the comment that hands a red check to a person: the command, the branch and the Ticket it failed after, so they can run it themselves; the failing tests the check named; and the end of its output, so the notification alone shows the failure, though the pull request holds more.
function whatFailed(o: {
	readonly check: string;
	readonly branch: string;
	readonly broken: boolean;
	readonly ticket: string;
	readonly title: string | undefined;
	readonly failing: readonly string[];
	readonly output: string;
}): string {
	const ticket = o.title === undefined ? o.ticket : `${o.ticket}, “${o.title}”`;
	const lines = [
		`**What failed**\n\n${inlineCode(o.check)} ${o.broken ? 'could not run' : 'fails'} on the branch ${inlineCode(o.branch)} after Nightjar built ${ticket}.`
	];
	if (o.failing.length > 0) {
		const more = o.failing.length - MOST_FAILING;
		const named = o.failing.slice(0, MOST_FAILING).map((t) => `- ${inlineCode(t)}`);
		if (more > 0) named.push(`- and ${String(more)} more, listed in the pull request`);
		lines.push(`Failing tests (${String(o.failing.length)}):\n\n${named.join('\n')}`);
	}
	// the failing tests are listed above, so only the end of the output is quoted
	const quoted = quotedOutput(outputEndOf(o.output));
	if (quoted !== '') lines.push(quoted);
	return lines.join('\n\n');
}

// `name` is how the place the list goes names a Ticket: #N on the Tracker, its reference on the Code host. `blocked`, what the Blocking Features reader found, names the Blocking Feature of a Ticket that waits outside the Feature; with none found for it, the line says only that its blocker is outside.
// `contract`, the faults of each Ticket this run handed back for failing the Ticket contract, are listed under its line, so the comment alone names what to fix.
function waitingList(
	left: readonly Waiting[],
	name: (id: ItemId) => string,
	blocked: readonly BlockedTicket[],
	contract: ReadonlyMap<ItemId, readonly string[]> = new Map()
): string {
	if (left.length === 0) return 'No Ticket is waiting.';
	const faultsOf = (w: Waiting) => {
		const faults = contract.get(w.id);
		return faults === undefined
			? ''
			: `, it fails the Ticket contract:\n${faults.map((f) => `  - ${f}`).join('\n')}`;
	};
	const outside = (w: Waiting) =>
		blockingLine(
			blocked.find((b) => b.ticket.id === w.id && b.blocker === w.blocker),
			name
		);
	const line = (w: Waiting) =>
		`- ${name(w.id)} ${w.title}: ${w.why}${w.blocker === undefined ? '' : ` ${name(w.blocker)}`}${w.outside ? outside(w) : ''}${faultsOf(w)}`;
	return `Waiting:\n\n${left.map(line).join('\n')}`;
}

// The Assumptions section, `## Check these choices`: one sentence, then each Ticket that named any, in the order built, with its Assumptions as `- ` lines; null when no Ticket named one.
function assumptionsSection(
	assumptions: readonly TicketAssumptions[],
	ref: (id: ItemId) => string,
	titleOf: (id: ItemId) => string | undefined
): string | null {
	const named = assumptions.filter((t) => t.assumptions.length > 0);
	if (named.length === 0) return null;
	const each = named.map((t) => {
		const title = titleOf(t.ticket);
		const head = title === undefined ? ref(t.ticket) : `${ref(t.ticket)} ${title}`;
		return `${head}\n\n${t.assumptions.map((a) => `- ${a}`).join('\n')}`;
	});
	return `## Check these choices\n\nWhere a Ticket left the answer open, the Sessions chose. Check that each is the one you want.\n\n${each.join('\n\n')}`;
}

function pullBody(p: {
	// what each Ticket's commit on the branch lists as its Assumptions, in the order built, with the earlier runs' Tickets
	assumptions: readonly TicketAssumptions[];
	// the tests the branch edited or deleted that no Ticket names
	unasked: readonly Unasked[];
	// the Tripwires of the pushed branch: listed after the Review, and the publish mark says one holds
	tripwires: readonly Tripwire[];
	// the line the body opens with: why the build ended, at the commit it ended on, never the Feature's state (docs/adr/0049)
	ended: string;
	// the commit the build ended at, which the summary's Check row names
	head: string;
	// the Your move box that follows the ended line, null when the build left nothing to a person
	move: string | null;
	tracker: Tracker;
	feature: Feature;
	check: string;
	// every Ticket built, the check green and no Base failure left: the publish mark's complete
	complete: boolean;
	// the Base failures the checks passed on, by base commit; while any remain the Feature is not complete
	onBase: readonly BaseFailures[];
	// in the order they were built, which is the order of the branch's commits
	done: readonly Ticket[];
	left: readonly Waiting[];
	// what the Tickets wait on outside the Feature, which the Waiting section names
	blocked: readonly BlockedTicket[];
	// `commit` is the one the check ran on, named so the section stays true once the branch moves; `ownOnBase`, the failing tests in the branch's changed files that the base fails too
	red: {
		ticket: ItemId;
		tail: string;
		commit: string;
		stop?: FixStop;
		broken?: true;
		ownOnBase?: BaseFailures;
	} | null;
	// the tests a check showed red that its re-run did not, by the Ticket whose check it was; none for a check that never flaked
	flaky: readonly FlakyTests[];
	// the Reviews and Review rounds of the build in order, or 'off' when the Review is switched off or paused
	reviewSessions: readonly ReviewSession[] | 'off';
	// the issues the Review rounds declined, with their reasons
	declined: readonly Declined[];
	// the person's issues a person settled by picking a Choice, with the commit that acted on each
	settled: readonly Settled[];
	// how many of the Review's issues the Your move box hands a person, which the summary's Review row counts
	issuesLeft: number;
	spent: number;
	costs: readonly Cost[];
	titleOf: (id: ItemId) => string | undefined;
	paused: string | null;
	// the Workflow's section, when it ran or left a Step
	workflow: string | null;
	// the Feedback section, once the branch has had a Feedback round
	feedback: string | null;
	// the tests the Sessions said show a bug, by Ticket
	tests: readonly { ticket: ItemId; test: string }[];
	// each test file the Tickets' Proof runs ran, with its verdict, in the order built
	proofs: readonly ProofResult[];
	// the pages the build's capture opened and the screenshots it took and did not take, with the Code host's links to them, null when it cannot attach any; null when it ran no capture
	evidence: { captured: Captured; attached: readonly EvidenceLink[] | null } | null;
	// each Ticket built more than once, with its Takes and the winner
	takes: readonly TicketTakes[];
	// the name of the Workflow, when its output is a note rather than code
	note: string | null;
}): string {
	const ref = (id: ItemId) => p.tracker.reference(id).text;
	// the ended line, then what is left to a person, then the summary, whose title and Built row say what the build made
	const parts = [
		p.ended,
		...(p.move === null ? [] : [p.move]),
		summary({
			feature: ref(p.feature.id),
			title: p.feature.title,
			built: p.done.map((t) => ref(t.id)),
			waiting: p.left.length,
			head: p.head,
			red:
				p.red === null
					? null
					: { ticket: ref(p.red.ticket), commit: p.red.commit, broken: p.red.broken === true },
			onBase: p.onBase.reduce((n, b) => n + b.tests.length, 0),
			reviews: p.reviewSessions,
			issuesLeft: p.issuesLeft,
			spent: p.spent
		})
	];
	const assumed = assumptionsSection(p.assumptions, ref, p.titleOf);
	if (assumed !== null) parts.push(assumed);
	if (p.note !== null) {
		parts.push(
			`## A note, not code\n\nThe Workflow \`${p.note}\` writes findings, not code: this pull request holds a note under \`${NOTES_FOLDER}/\`. Read it, then close the Feature or follow up on what it recommends. It is not meant to be merged unread.`
		);
	}
	const flagged = unaskedSection(p.unasked);
	if (flagged !== null) parts.push(flagged);
	const at =
		p.red === null ? '' : `After ${ref(p.red.ticket)}, at \`${shortCommit(p.red.commit)}\``;
	if (p.red?.broken === true) {
		parts.push(
			`## The check could not run\n\n${at}, \`${p.check}\` could not start or could not find a command it needs, so no fix round was spent on it. This is the machine's to fix, such as a worktree without its dependencies:\n\n\`\`\`\n${p.red.tail}\n\`\`\``
		);
	} else if (p.red) {
		const still =
			p.red.stop === undefined
				? 'still fails after the fix rounds:'
				: `still fails. ${stopSentence(p.red.stop)}`;
		parts.push(
			`## The check fails\n\n${at}, \`${p.check}\` ${still}\n\n\`\`\`\n${p.red.tail}\n\`\`\`${p.red.ownOnBase === undefined ? '' : `\n\n${ownOnBaseText(p.red.ownOnBase)}`}`
		);
	}
	if (p.flaky.length > 0) parts.push(flakeSection(p.check, p.flaky, ref));
	if (p.onBase.length > 0) parts.push(redOnBaseSection(p.check, p.onBase));
	if (p.left.length > 0) parts.push(`## ${linkTerms(waitingList(p.left, ref, p.blocked))}`);
	if (p.paused)
		parts.push(
			`## Paused\n\nThe run paused because ${p.paused}. It goes on from here when the Feature gets the Go again.`
		);
	if (p.tests.length > 0) {
		const many = p.tests.length > 1;
		const lines = p.tests.map((t) => `- ${ref(t.ticket)}: ${t.test}`).join('\n');
		parts.push(`## ${many ? 'Tests that show the bugs' : 'Test that shows the bug'}\n\n${lines}`);
	}
	const proof = proofSection(p.proofs, ref, p.titleOf);
	if (proof !== null) parts.push(proof);
	const evidence =
		p.evidence === null ? null : evidenceSection(p.evidence.captured, ref, p.evidence.attached);
	if (evidence !== null) parts.push(evidence);
	if (p.takes.length > 0) parts.push(takesSection(p.takes, ref, p.titleOf));
	if (p.workflow !== null) parts.push(p.workflow);
	if (p.feedback !== null) parts.push(p.feedback);
	if (p.reviewSessions !== 'off')
		parts.push(reviewSection(p.reviewSessions, p.declined, undefined, p.settled));
	const tripped = tripwiresSection(p.tripwires);
	if (tripped !== null) parts.push(tripped);
	parts.push(costSection(p.spent, p.costs, ref, p.titleOf));
	parts.push(featureMarker(p.feature.id));
	// the last Review of the build, whatever a round did after it
	const last =
		p.reviewSessions === 'off' ? undefined : p.reviewSessions.findLast((r) => r.kind === 'review');
	const approved = last?.kind === 'review' && last.review?.verdict === 'approve';
	parts.push(publishMark({ complete: p.complete, approved, tripwire: p.tripwires.length > 0 }));
	return `${parts.join('\n\n')}${footer('pull-request')}`;
}

const MARKER = /<!-- nightjar-feature: (\S+) -->/;

// The hidden line that names the Feature a pull request belongs to.
export function featureMarker(id: ItemId): string {
	return `<!-- nightjar-feature: ${id} -->`;
}

// The Feature id a pull request body names; nothing for a body written without the marker.
export function featureOfBody(body: string): string | undefined {
	return MARKER.exec(body)?.[1];
}

// Each Step after all Tickets on a line of its own, in the order they ran: `- w/polish: $9.80 (3 rounds: $4.10, $3.20, $2.50)`; a round's fix rounds count in it.
function stepLines(costs: readonly Cost[]): string[] {
	const after = costs.filter((c) => c.ticket === null && c.work === 'steps');
	const nameOf = (c: Cost) => c.stepRound?.name ?? 'Steps after all Tickets';
	return [...new Set(after.map(nameOf))].map((name) => {
		const own = after.filter((c) => nameOf(c) === name);
		const rounds = new Map<number, number>();
		for (const c of own) {
			const round = c.stepRound?.round ?? 1;
			rounds.set(round, (rounds.get(round) ?? 0) + c.usd);
		}
		const total = own.reduce((n, c) => n + c.usd, 0);
		const each = [...rounds].sort(([a], [b]) => a - b).map(([, usd]) => dollars(usd));
		const split = each.length > 1 ? ` (${String(each.length)} rounds: ${each.join(', ')})` : '';
		return `- ${name}: ${dollars(total)}${split}`;
	});
}

// The cost fold: a hidden line that sections added later go before, then under `<details>` titled with the total (which the summary's Cost row also shows) what each Ticket cost by kind of work, each Step after all Tickets with its rounds, the Feedback round, the review and its rounds; a kind with no Session is left out. Tokens and models stay in the Logbook and on the page; with no Session at all there is nothing to fold.
function costSection(
	spent: number,
	costs: readonly Cost[],
	ref: (id: ItemId) => string,
	titleOf: (id: ItemId) => string | undefined
): string {
	const sum = (ticket: ItemId | null, work: Work) =>
		costs.filter((c) => c.ticket === ticket && c.work === work).reduce((n, c) => n + c.usd, 0);
	const has = (ticket: ItemId | null, work: Work) =>
		costs.some((c) => c.ticket === ticket && c.work === work);
	// a Ticket's Steps are the ones after it; the ones after all Tickets log no Ticket
	const tickets = [...new Set(costs.flatMap((c) => (c.ticket === null ? [] : [c.ticket])))];
	const lines = tickets.map((id) => {
		const kinds: [string, Work][] = [
			['build', 'build'],
			['Quick rounds', 'quick'],
			['fix', 'fix'],
			['Proof round', 'proof'],
			['judge', 'judge'],
			['Steps', 'steps']
		];
		const parts = kinds
			.filter(([, w]) => has(id, w))
			.map(([name, w]) => `${name} ${dollars(sum(id, w))}`);
		const title = titleOf(id);
		return `- ${ref(id)}${title === undefined ? '' : ` ${title}`}: ${parts.join(', ')}`;
	});
	// the Preflight runs before every Ticket
	if (has(null, 'preflight')) lines.unshift(`- Preflight: ${dollars(sum(null, 'preflight'))}`);
	lines.push(...stepLines(costs));
	if (has(null, 'feedback')) lines.push(`- Feedback round: ${dollars(sum(null, 'feedback'))}`);
	if (has(null, 'verify')) lines.push(`- Verifier: ${dollars(sum(null, 'verify'))}`);
	if (has(null, 'review')) lines.push(`- Review: ${dollars(sum(null, 'review'))}`);
	if (has(null, 'reviewRound')) lines.push(`- Review rounds: ${dollars(sum(null, 'reviewRound'))}`);
	if (lines.length === 0) return COST_MARK;
	return `${COST_MARK}\n<details>\n<summary>Cost: ${dollars(spent)}</summary>\n\n${lines.join('\n')}\n\n</details>`;
}

// Why the Feature needs a person after its Review rounds: one failed and was thrown away, or the rounds ran out with the Review still saying changes.
type ReviewLeftOpen =
	| {
			readonly kind: 'failed';
			readonly round: number;
			readonly why: string;
			// the branch the thrown-away attempt is kept on, when it left anything
			readonly side: string | null;
	  }
	| { readonly kind: 'exhausted'; readonly rounds: number }
	// every issue the last Review left is a person's, which no round is given; `rounds` ran before it
	| { readonly kind: 'person'; readonly rounds: number; readonly issues: number };

// What scopes each axis of a Review to the Review round before it.
type Scopes = Readonly<Partial<Record<ReviewAxis, RoundScope>>>;

// The axes a Review did not read, so the Review after a round has nothing of theirs to check and reads the whole branch.
const unread = (review: Review | null): readonly ReviewAxis[] =>
	REVIEW_AXES.filter((a) => review?.axes !== undefined && review.axes[a].kind !== 'reviewed');

// The Advisory issues of the build once `review` read the branch: the ones noticed before and its own, each once, less any it now holds against the branch.
function noticedAfter(before: readonly ReviewIssue[], review: Review): ReviewIssue[] {
	const all = [...before, ...(review.advisory ?? [])];
	return all.filter(
		(a, n) =>
			all.findIndex((b) => sameIssue(a, b)) === n && !review.issues.some((i) => sameIssue(a, i))
	);
}

// What the build's last Review leaves a person, once no round is to run: its issues, unless it found none or did not finish. `ran` is how many rounds ran.
function leftOpen(review: Review | null, ran: number): ReviewLeftOpen | null {
	if (review === null || review.issues.length === 0) return null;
	return agentIssues(review.issues).length > 0
		? { kind: 'exhausted', rounds: ran }
		: { kind: 'person', rounds: ran, issues: review.issues.length };
}

// What a Review of a branch that no round is to run on leaves a person: only the issues that are a person's to settle, as a Session's wait for the build that goes on.
function personsLeft(review: Review | null): ReviewLeftOpen | null {
	const issues = review?.issues.filter((i) => i.fix === 'person').length ?? 0;
	return issues === 0 ? null : { kind: 'person', rounds: 0, issues };
}

// What the last Review left open, in a line or two: the pull request's Review section holds the issues.
function reviewOpenCause(open: ReviewLeftOpen, review: Review): string {
	const ran = (rounds: number) => `Nightjar ran ${plural(rounds, 'Review round')}`;
	const cause =
		open.kind === 'failed'
			? `Review round ${String(open.round)} was thrown away: ${open.why}.${open.side === null ? '' : ` Its work is kept on the branch \`${open.side}\`.`} No more Review rounds ran. The last Review said changes`
			: open.kind === 'exhausted'
				? `${ran(open.rounds)}, and the last Review still says changes`
				: `${open.rounds === 0 ? 'The Review' : `${ran(open.rounds)}, and the last Review`} left ${plural(open.issues, 'issue')} for a person to settle, a decision or a trade-off no Review round is given`;
	// a Review on its axes has a paragraph per axis
	return review.axes === undefined
		? `${cause}: ${review.summary}`
		: `${cause}:\n\n${review.summary}`;
}

// A branch that moved on the Code host, or whose push the Code host refused for a secret at `secret`, in status.json as every hand-back is, so the page shows its Cause and not an older one; the Logbook's note is pushBranch's.
function branchMovedHappened(
	deps: Pick<Deps, 'status'>,
	feature: ItemId,
	branch: string,
	side: string,
	signals: SignalNames,
	secret?: readonly SecretSpot[],
	// the hand-back the Feature already waits on, whose steps the event keeps (docs/adr/1601)
	back?: HandedBack
): void {
	const cause: Cause = secret === undefined ? 'conflict' : 'secretFound';
	deps.status.happened({
		kind: 'needs-info',
		feature,
		ticket: null,
		why:
			secret === undefined
				? branchMovedWhy(branch)
				: `the Code host refused the push of ${branch}: it found a secret${secretIn(secret)}`,
		next:
			secret === undefined
				? pushRejectedStep(signals, side)
				: secretFoundStep(signals, branch, side),
		cause,
		...(back === undefined ? {} : stillAsked(back, [{ cause }]))
	});
}

// Where the Code host found a secret, as a phrase after "a secret": " in `src/a.ts:3`, `b.ts`", or nothing when it named no place. Only the file and line, never the value.
const secretIn = (spots: readonly SecretSpot[]): string =>
	spots.length === 0 ? '' : ` in ${spots.map((s) => `\`${spotText(s)}\``).join(', ')}`;

// What a Feature is told when a push of its branch is refused because it holds a secret (docs/adr/0050): the file and line the Code host gave, the side branch that keeps the work, and what to do. `pull` is the Feature's draft when it has one.
export function secretFoundAsk(
	n: SignalNames,
	branch: string,
	side: string,
	spots: readonly SecretSpot[],
	pull?: string
): Ask {
	return {
		sentence: `Nightjar could not push \`${branch}\`: the Code host's push protection found a secret${secretIn(spots)}.`,
		cause: `Nothing was pushed. Nightjar names the file and line the Code host gave and never the secret itself. It kept a copy of its work on the local branch \`${side}\`, and \`${branch}\` still holds its commits, with the secret in them, unpushed.`,
		...(pull === undefined ? {} : { pull: { url: pull } }),
		next: secretFoundStep(n, branch, side)
	};
}

// The same, of a Conflict fix of a draft that was handed back, as one more step of that hand-back.
const branchMovedAsk = (n: SignalNames, branch: string, side: string): Ask => ({
	sentence: `Nightjar could not push its Conflict fix: \`${branch}\` moved on the Code host while Nightjar worked, so a person has pushed to it.`,
	cause: `Nightjar set its own work aside on the local branch \`${side}\`, and put \`${branch}\` back at the Code host's head.`,
	next: pushRejectedStep(n, side)
});

// What a Feature is told when a push of its branch is rejected because a person pushed to it, whatever the push followed.
export function branchMovedComment(n: SignalNames, branch: string, side: string): string {
	return withNext(
		`Nightjar could not push to \`${branch}\`: the branch moved on the Code host while Nightjar worked, so a person has pushed to it. Nightjar set its own work aside on the local branch \`${side}\`, put \`${branch}\` back at the Code host's head, and will not push to it again on its own.`,
		pushRejectedStep(n, side),
		'the-go'
	);
}

// The build's last Review on its pull request: a code review with a Review thread for each issue on a line of the diff, or the plain comment of a Code host without postReview. Answers the posted review, and null for the plain comment, which has no link.
async function postReview(
	codeHost: CodeHost,
	pull: Pull,
	review: Review
): Promise<PostedReview | null> {
	if (codeHost.postReview) return codeHost.postReview(pull, review);
	await codeHost.comment(pull, reviewText(review));
	return null;
}
