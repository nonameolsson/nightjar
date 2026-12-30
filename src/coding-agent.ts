// Starts a Session for one piece of work and says how it ended; what the Coding agent is told and allowed lives here.
import { join, relative } from 'node:path';
import { withAnswerLimits } from './answer-limits.js';
import { gitShow, loadReviewRules, type BaseReader, type ReviewFiles } from './base-rules.js';
import { ConfigError } from './config.js';
import type { Env } from './git.js';
import type { ChoiceQuestion, Feedback } from './code-host.js';
import { DAILY_LIMIT, isoOf, pauseWords, type LimitFacts, type LimitReading } from './limit.js';
import type { LoginStart } from './login-moves.js';
import {
	BUILD_SCHEMA,
	CONFLICTS_SCHEMA,
	CUT_PROMPT,
	EXPLORE_SCHEMA,
	FEEDBACK_SCHEMA,
	JUDGE_SCHEMA,
	PREFLIGHT_SCHEMA,
	PROOF_SCHEMA,
	VERIFIER_SCHEMA,
	RETRO_SCHEMA,
	REVIEW_ROUND_SCHEMA,
	REVIEW_ROUND_TESTS_SCHEMA,
	REVIEW_SCHEMA,
	SHORTLIST_SCHEMA,
	SPEC_REVIEW_SCHEMA,
	SCOPED_REVIEW_SCHEMA,
	SCOPED_SPEC_REVIEW_SCHEMA,
	type RoundScope,
	STEP_SCHEMA,
	SURVEY_SCHEMA,
	TESTS_SCHEMA,
	buildPrompt,
	conflictsPrompt,
	explorePrompt,
	type EarlierWriteUp,
	feedbackPrompt,
	fixPrompt,
	freshPullChecksPrompt,
	judgePrompt,
	preflightPrompt,
	proofPrompt,
	pullChecksPrompt,
	quickPrompt,
	readBuildAnswer,
	readConflictsAnswer,
	readExploreAnswer,
	readFeedbackAnswer,
	readJudgeAnswer,
	readRetroAnswer,
	readPreflightAnswer,
	readVerifierAnswer,
	verifierPrompt,
	type VerifierContext,
	readCriteria,
	readReview,
	readReviewRoundAnswer,
	readStepAnswer,
	readShortlistAnswer,
	readSurveyAnswer,
	retroPrompt,
	reviewRoundPrompt,
	shortlistPrompt,
	specPrompt,
	standardsPrompt,
	stepPrompt,
	stepRoundPrompt,
	surveyPrompt,
	type ExploreAnswer,
	type FeedbackItem,
	type JudgedTake,
	type NotProven,
	type OnBase,
	type Page,
	type RetroContext,
	type RetroFindings,
	type ShortlistAnswer,
	type ShortlistContext,
	type SurveyCandidate,
	type TestNamed,
	type RoundTestNamed,
	type Question,
	type Declined,
	type Settled,
	type PreflightAnswer,
	type Review,
	type ReviewAxis,
	type GreenCheck,
	type ReviewEvidence
} from './prompt.js';
import type { ProofResult } from './proof.js';
import type { Failure, Session, SessionRequest, SessionResult } from './session.js';
import { PACKAGE_DIR } from './version.js';
import {
	BUILD_TOOLS,
	PREFLIGHT_TOOLS,
	REVIEW_TOOLS,
	VERIFIER_TOOLS,
	buildSettings,
	noteSettings,
	preflightSettings,
	reviewSettings,
	verifierSettings,
	sandboxFacts,
	stepTools,
	type StepExtras
} from './settings.js';
import { sessionFactsOf, type ModelUsage } from './spend.js';
import { ticketSettings } from './ticket-contract.js';
import type { Comment, Feature, ReferencedItem, Ticket } from './tracker.js';
import type { StepConfig, WorkflowConfig } from './workflow.js';
import type { VerifierAnswer } from './verifier.js';
import type { FeatureBranch } from './worktree.js';

// A model and effort, each named or left to the next in line.
export interface ModelEffort {
	readonly model?: string;
	readonly effort?: string;
}

// What of the run's setup a Session needs.
export interface AgentSetup {
	// the main checkout, which holds .factory/
	readonly root: string;
	readonly check: string;
	// factory.json's quickCheck, which a fix round runs before it answers
	readonly quickCheck?: string;
	readonly allowedCommands: readonly string[];
	// the text the Sessions but the Review carry, read from the checkout; the Review reads its own from the base branch
	readonly rules?: string;
	// the files the Review reads from the base branch besides CLAUDE.md and AGENTS.md
	readonly reviewFiles?: ReviewFiles;
	// reads a file of the base branch for the Review; git show when left out
	readonly readBase?: BaseReader;
	readonly plugins?: readonly string[];
	readonly portEnv?: Readonly<Record<string, string>>;
	readonly allowApiKey: boolean;
	readonly env: Env;
	// --model and --effort: they win over the work's own setting and over the defaults
	readonly model?: string;
	readonly effort?: string;
	readonly defaults?: ModelEffort;
	readonly review?: ModelEffort;
	readonly preflight?: ModelEffort;
	readonly verifier?: ModelEffort;
	readonly limits: {
		readonly ticketMinutes: number;
		readonly reviewMinutes: number;
		readonly fixRounds: number;
		readonly quickRounds: number;
	};
	readonly signal?: AbortSignal;
	// the clock a Pause's words count "from now" by; the machine's by default
	readonly now?: () => Date;
	// told each warning reading of a usage window a Session reads, for the status file
	readonly onLimit?: (reading: LimitReading) => void;
	// the person's `useOverage`: true lets a Session go on into paid overage, past the plan; else a Session that moves into it ends and the run pauses
	readonly useOverage?: boolean;
	// told each reading of spending past the plan a Session reads, for the status file
	readonly onOverage?: (reading: LimitReading) => void;
	// told the login of the Login pool each Session starts on
	readonly onLogin?: (start: LoginStart) => void;
}

// What every session and command of the run sees: the machine's environment and the reserved ports.
export const envOf = (setup: Pick<AgentSetup, 'env' | 'portEnv'>): Env => ({
	...setup.env,
	...setup.portEnv
});

export const logsPath = (root: string) => join(root, '.factory', 'logs');

// Nightjar's own plugin of Helpers (docs/adr/0018), found in Nightjar's install and never in the repo's worktree: every open Session loads it before the repo's `plugins`.
export const SESSION_PLUGIN = join(PACKAGE_DIR, 'plugin', 'nightjar-session');

export { ticketLine } from './ticket-contract.js';

// What every request carries: the Feature's worktree, and what is left of the work's budget.
interface Work {
	readonly at: FeatureBranch;
	readonly budgetUsd: number;
	// the Session Claude's usage limit cut off on this piece of work, which this request resumes after the reset (docs/adr/0019): it goes on with CUT_PROMPT in place of the request's own prompt, under the request's settings, schema and budget
	readonly cut?: string;
	// the most minutes the Session may run: what is left of its work's minutes after its earlier Tries; left out, the work's own minutes
	readonly minutes?: number;
}

// The model and effort of the Feature's Workflow (`workflow` of `workflowDefaults`), which stand in for the repo's defaults key by key. Only a Session that would run on the repo's defaults takes them: a build, a fresh Pull-check fix, a Feedback round and a Conflict fix; the Review, the judge and the Preflight never do.
interface OnWorkflow {
	readonly workflowDefaults?: ModelEffort;
}

export interface BuildRequest extends Work, OnWorkflow {
	readonly kind: 'build';
	readonly sessionId: string;
	readonly feature: Feature;
	readonly ticket: Ticket;
	// only Trusted comments
	readonly featureComments: readonly Comment[];
	readonly ticketComments: readonly Comment[];
	readonly built: readonly { readonly id: string; readonly title: string }[];
	// the Feature's Workflow, when it has a prompt, which joins the Session's instructions
	readonly workflow?: { readonly name: string; readonly prompt: string };
	// "note": the Feature's Workflow has `output: "note"`, so the Session may write only a note under docs/research/
	readonly output?: 'note';
	// factory.json has `tests`: the Session is asked to name each test file it writes with the acceptance criterion it shows (`tests` of its answer)
	readonly tests?: true;
	// the Feature's Workflow has `capture`, so the prompt asks the Session for the pages that show its work
	readonly capture?: true;
	// a Take's model, from a Takes line that lists models: it wins over the Ticket's Model line, and --model wins over it
	readonly model?: string;
}

// A Step's fix rounds run with the Step's own extras and model, so a fix can do what the Step could; a Pull-check fix runs as the build it fixes; a Feedback round's fix keeps its answer's shape.
// A build's fix rounds keep its `output`, so a note's fix may write only the note too.
export type Fixing =
	| { readonly kind: 'build'; readonly output?: 'note' }
	| { readonly kind: 'feedback' }
	// a Conflict fix's fix rounds keep its answer's shape
	| { readonly kind: 'conflicts' }
	| { readonly kind: 'reviewRound'; readonly output?: 'note' }
	| { readonly kind: 'step'; readonly step: StepConfig; readonly extras: StepExtras }
	// `fresh` is given when the head commit's Session is gone: the fix starts a new Session, which has only this to go on
	| {
			readonly kind: 'pullChecks';
			readonly fresh?: {
				readonly feature: Feature;
				readonly diff: { readonly text: string; readonly truncated: boolean };
			};
	  };

// A fresh Pull-check fix alone takes `workflowDefaults`: every other fix round resumes its Session, or runs on its Step's or the Review's model.
export interface FixRequest extends Work, OnWorkflow {
	readonly kind: 'fix';
	readonly of: Fixing;
	// the Session of the work it fixes, which the fix resumes; a Pull-check fix with `fresh` starts a new Session under this id
	readonly resume: string;
	readonly round: number;
	// the failing check's output; for a Pull-check fix, the failed Pull checks in the gate report's shape; for a Quick round, the quick command's
	readonly tail: string;
	// the file holding the whole output, relative to the worktree, when `tail` cut the output and names that file (the check's output log, or a Quick round's quick log): the prompt then offers the check reader for it. Left out when the output was not cut or not saved; a Pull-check fix's logs are `wholeLogs`.
	readonly whole?: string;
	// a Pull-check fix: the files holding the whole log of each failed check whose log `tail` cut and names (src/check.ts, `PULL_LOGS`), in the checks' order: the prompt offers the check reader for them. Left out where the report cut none that was saved, as for a Code host that gives only a log tail.
	readonly wholeLogs?: readonly string[];
	// set for a Quick round (GLOSSARY.md): factory.json's quickCheck, which failed, and `round` is its Quick round of limits.quickRounds
	readonly quick?: string;
	// set for a Proof round (GLOSSARY.md): the Ticket's test files that passed on the base commit, and `tail` is the Proof run's report of them
	readonly proof?: { readonly files: readonly string[] };
	// the failing tests in files the Feature's branch did not change: with `onBase`, the ones the base passes; without it, the ones that stayed red when the check ran again on the same commit. Left out for none
	readonly outside?: readonly string[];
	// what the Base run said, when one answered: the base passes `outside`, and `red` are the Base failures; left out with no answer
	readonly onBase?: OnBase;
	// the most minutes the Session may run, what is left of its work's own minutes; left out, a Ticket's minutes
	readonly minutes?: number;
}

export interface StepRequest extends Work {
	readonly kind: 'step';
	readonly sessionId: string;
	readonly workflow: string;
	readonly step: StepConfig;
	readonly extras: StepExtras;
	readonly round: number;
	readonly rounds: number;
	readonly feature: Feature;
	// the Ticket an afterEachTicket Step runs after
	readonly ticket: Ticket | null;
	// the Feature's built Tickets in Build order, for an afterEachTicket Step those built so far; left out for a Lone issue, which is its own Ticket
	readonly tickets?: readonly Ticket[];
	// the notes folder every Step of the run shares
	readonly notes: string;
	readonly diff?: { readonly text: string; readonly truncated: boolean };
	// what the last round left to do
	readonly left: readonly string[];
}

export interface FeedbackRequest extends Work, OnWorkflow {
	readonly kind: 'feedback';
	readonly sessionId: string;
	readonly feature: Feature;
	// only trusted feedback, none of it named in a Factory-Feedback trailer yet
	readonly feedback: readonly Feedback[];
	// the person's issues the picks among `feedback` answer, each with its problem and every Choice; left out when none picks
	readonly questions?: readonly Omit<ChoiceQuestion, 'pick'>[];
	readonly diff: { readonly text: string; readonly truncated: boolean };
	// the most minutes the Session may run, what is left of the round's own minutes; left out, a Ticket's minutes
	readonly minutes?: number;
}

export interface ReviewRoundRequest extends Work {
	readonly kind: 'reviewRound';
	readonly sessionId: string;
	readonly feature: Feature;
	// the Feature's built Tickets in Build order, as the Spec axis saw them; left out for a Lone issue, which is its own Ticket
	readonly tickets?: readonly Ticket[];
	// what the last Review asked to change
	readonly issues: Review['issues'];
	// the issues a Review round declined earlier in the build, each with its reason
	readonly declined: readonly Declined[];
	// the issues are an earlier build's, handed over by its hand-back, so the branch may have changed since
	readonly carried?: true;
	readonly diff: { readonly text: string; readonly truncated: boolean };
	// "note": the Feature's Workflow writes a note, so the round may revise only the note
	readonly output?: 'note';
	// factory.json has `tests`: the Session is asked to name each test file it writes with the Ticket and the criterion it shows (`tests` of its answer)
	readonly tests?: true;
	// the most minutes the Session may run, what is left of the round's own minutes; left out, a Ticket's minutes
	readonly minutes?: number;
}

// A Conflict fix: Nightjar's merge of the base into the branch stopped on `files`, which a new Session resolves, or stopped on none and the repo's check fails on it, which the Session fixes.
export interface ConflictsRequest extends Work, OnWorkflow {
	readonly kind: 'conflicts';
	readonly sessionId: string;
	readonly feature: Feature;
	readonly files: readonly string[];
	// the base's commits since the branch forked or was last merged
	readonly baseCommits: { readonly text: string; readonly truncated: boolean };
	// for a merge that stopped on no conflict, with `files` empty: the output of the repo's check, which fails on it
	readonly report?: string;
	// the most minutes the Session may run
	readonly minutes: number;
}

// One axis of the Review, a Session of its own: Standards is given the rules the base branch has and never the Feature, Spec the Feature and its Tickets and never the rules.
export interface ReviewRequest extends Work {
	readonly kind: 'review';
	readonly axis: ReviewAxis;
	readonly sessionId: string;
	readonly feature: Feature;
	readonly tickets: readonly Ticket[];
	// the issues of this axis a Review round declined earlier in the build, each with its reason
	readonly declined: readonly Declined[];
	// the person's issues a person settled by picking a Choice, which the Review is told not to raise again; left out when none is settled
	readonly settled?: readonly Settled[];
	// the build's per-file Proof results, given to the Spec axis only; the Standards axis is never given them
	readonly proofs?: readonly ProofResult[];
	// the Spec axis only: the check that passed on the commit under review; left out when none is known
	readonly check?: GreenCheck;
	// the Spec axis only, on the build's first Review: the screenshots the capture took, and the pages it did not; never on the Standards axis or after a Review round
	readonly evidence?: ReviewEvidence;
	// on a Review that follows a Review round: the last Review's issues on this axis and the round's diff; left out of a Review of the whole branch
	readonly since?: RoundScope;
}

// The judge (docs/adr/0027): one reading Session that picks among two or more green Takes of a Ticket, in the worktree at the commit the Takes started from. It sees each Take only as its diff.
export interface JudgeRequest extends Work {
	readonly kind: 'judge';
	readonly sessionId: string;
	readonly feature: Feature;
	readonly ticket: Ticket;
	// the green Takes, in the order they ran, each diff cut to an equal share of DIFF_CHARS
	readonly takes: readonly JudgedTake[];
}

// The Preflight: one reading Session before a Feature's first Ticket, which says whether the Feature can be built in the sandbox.
export interface PreflightRequest extends Work {
	readonly kind: 'preflight';
	readonly sessionId: string;
	readonly feature: Feature;
	// in Build order
	readonly tickets: readonly Ticket[];
	// only Trusted comments
	readonly featureComments: readonly Comment[];
	// the Feature's Workflow, whose Steps and sandbox the prompt describes; it changes nothing of the Session's own tools or settings
	readonly workflow?: { readonly name: string; readonly workflow: WorkflowConfig };
	// factory.json's setup, which ran in the worktree before it
	readonly setupCommand?: string;
	// the most minutes the Session may run
	readonly minutes: number;
}

// The Verifier (docs/adr/0058-the-verifier-proves-each-criterion-with-a-spec-nightjar-runs.md): one reading Session on the finished branch that writes a spec for each acceptance criterion from the Tickets alone, as the text of its answer, and sees none of the build: no diff, no Review, no Session of the build.
export interface VerifierRequest extends Work {
	readonly kind: 'verify';
	readonly sessionId: string;
	// the Tickets, and for a Lone issue the Feature itself, each with its acceptance criteria
	readonly tickets: VerifierContext['tickets'];
	// the criteria that name a check a person wrote, which need no spec
	readonly named: VerifierContext['named'];
	readonly tests: VerifierContext['tests'];
	// the most minutes the Session may run
	readonly minutes: number;
}

// The Retro works on no Feature: it reads the main checkout and writes nothing.
// What it reads is its prompt's context: the window's failures, Review issues, Preflight answers and Corrections.
export interface RetroRequest extends RetroContext {
	readonly kind: 'retro';
	readonly sessionId: string;
	// the main checkout, whose .factory/logs/ holds the Transcripts it reads
	readonly folder: string;
	readonly budgetUsd: number;
	readonly minutes: number;
}

// A Survey works on no Feature either: it reads the main checkout and writes nothing.
export interface SurveyRequest {
	readonly kind: 'survey';
	readonly sessionId: string;
	// the main checkout, which it reads
	readonly folder: string;
	readonly budgetUsd: number;
	readonly minutes: number;
	// the repo measured from git, as `measuresText` writes it
	readonly measures: string;
	// the repo-relative folder or file the Survey looks at, or null for the whole repo
	readonly path: string | null;
}

// A Shortlist works on no Feature: it reads the main checkout, with the issues' files in its .factory/, and writes nothing.
export interface ShortlistRequest extends ShortlistContext {
	readonly kind: 'shortlist';
	readonly sessionId: string;
	readonly folder: string;
	readonly budgetUsd: number;
	readonly minutes: number;
}

// An Exploration works in a worktree at the base branch, on no branch, which is thrown away after it.
export interface ExploreRequest {
	readonly kind: 'explore';
	readonly sessionId: string;
	readonly folder: string;
	// the ref the worktree was made at, such as origin/main
	readonly base: string;
	readonly budgetUsd: number;
	readonly minutes: number;
	readonly issue: Feature;
	// every comment on the issue, trusted or not: the prompt marks them all as untrusted data
	readonly comments: readonly Comment[];
	// the items the body and comments refer to, read by the Tracker: the agent has no network. Empty when the Tracker cannot read them.
	readonly referenced: readonly ReferencedItem[];
	// Nightjar's own earlier write-up of this issue, when there is one. It is not among `comments`; `seen` is how many of them came before it, so the rest are new.
	readonly earlier?: EarlierWriteUp;
	// factory.json's setup, which ran in the worktree before the Session
	readonly setupCommand?: string;
	// factory.json's explore.serve, running in the worktree: the Session may reach localhost
	readonly serve?: string;
}

// How any Session can end besides its answer.
export type Ended =
	// `notResumed`: it was to resume a Session that could not be resumed, so its piece of work starts again from the beginning (docs/adr/0019)
	| {
			readonly kind: 'failed';
			readonly why: string;
			readonly failure: Failure;
			readonly notResumed?: true;
	  }
	// a reason of the machine or the plan: the run goes on later, at `resetsAt` (epoch seconds) when the plan's usage limit gave one; `limit` says which limit it was, none for a pause that is no limit's (an API key in use, a failed login); `signedOut` when the Sessions' login failed to authenticate, which no wait mends
	| {
			readonly kind: 'paused';
			readonly why: string;
			readonly resetsAt?: number;
			readonly limit?: LimitFacts;
			readonly signedOut?: true;
	  }
	| { readonly kind: 'aborted' };

// What a pause carries from one outcome to the next besides its words: the reset (`resetsAt`), the limit's facts and `signedOut`; nothing it has none of.
export const pauseFacts = (pause: {
	readonly resetsAt?: number;
	readonly limit?: LimitFacts;
	readonly signedOut?: true;
}): { readonly resetsAt?: number; readonly limit?: LimitFacts; readonly signedOut?: true } => ({
	...(pause.resetsAt === undefined ? {} : { resetsAt: pause.resetsAt }),
	...(pause.limit === undefined ? {} : { limit: pause.limit }),
	...(pause.signedOut === true ? { signedOut: true as const } : {})
});

// `models`: what each model did in the Session, when it reported that; `refused`: each tool call its settings refused, when any was; `login`: the login of the Login pool it ran on
type Outcome<T> = (T | Ended) & {
	readonly sessionId: string;
	readonly costUsd: number;
	readonly models?: readonly ModelUsage[];
	readonly refused?: readonly string[];
	readonly login?: string;
};

export type BuildOutcome = Outcome<
	// `test`: the test the Session says shows the bug, when it reports one
	// `assumptions`: the Assumptions the Session named; left out when it named none
	// `tests`: the test files the Session says show an acceptance criterion, each with it, when it was asked and named any
	// `pages`: the pages it says show its work, when its Workflow captures them
	// `alreadyDone`: its evidence that the branch already does what the Ticket asks, when it says so in place of building
	| {
			readonly kind: 'built';
			readonly summary: string;
			readonly test?: string;
			readonly assumptions?: readonly string[];
			readonly tests?: readonly TestNamed[];
			readonly pages?: readonly Page[];
			readonly alreadyDone?: string;
	  }
	| { readonly kind: 'questions'; readonly questions: readonly Question[] }
>;

export type FixOutcome = Outcome<
	// `assumptions`: the Assumptions a build's fix or Quick round named; left out when it named none
	// `notProven`: in a Proof round, each test file the Session says cannot fail on the base, with why; left out when it named none
	| {
			readonly kind: 'fixed';
			readonly summary: string;
			readonly assumptions?: readonly string[];
			readonly notProven?: readonly NotProven[];
	  }
	| { readonly kind: 'gaveUp' }
>;

export type StepOutcome = Outcome<
	| {
			readonly kind: 'done';
			readonly summary: string;
			readonly left: readonly string[];
			readonly untilHolds: boolean;
	  }
	| { readonly kind: 'blocked'; readonly blocker: string }
>;

export type FeedbackOutcome = Outcome<
	| {
			readonly kind: 'answered';
			readonly summary: string;
			readonly items: readonly FeedbackItem[];
	  }
	| { readonly kind: 'blocked'; readonly blocker: string }
>;

export type ReviewRoundOutcome = Outcome<
	// `declined`: the issues it declined, each with its reason
	// `tests`: the test files it says show an acceptance criterion, each with it and its Ticket, when it was asked and named any
	| {
			readonly kind: 'fixed';
			readonly summary: string;
			readonly declined: readonly Declined[];
			readonly tests?: readonly RoundTestNamed[];
	  }
	| { readonly kind: 'blocked'; readonly blocker: string }
>;

export type ConflictsOutcome = Outcome<
	// `files`: the files the Session says it resolved
	| { readonly kind: 'resolved'; readonly summary: string; readonly files: readonly string[] }
	| { readonly kind: 'blocked'; readonly blocker: string }
>;

// `skipped`: the Standards axis, when the base branch has none of the files it reviews against; no Session ran
export type ReviewOutcome = Outcome<
	{ readonly kind: 'reviewed'; readonly review: Review } | { readonly kind: 'skipped' }
>;

// `winner`: always the number of a green Take the judge was shown; any other answer is a failure, out of shape
export type JudgeOutcome = Outcome<{
	readonly kind: 'picked';
	readonly winner: number;
	readonly reason: string;
}>;

export type PreflightOutcome = Outcome<{
	readonly kind: 'answered';
	readonly answer: PreflightAnswer;
}>;

// `answer`: the specs' text and the criteria it skipped, not yet checked against the Tickets' criteria or the repo's test files (`planSpecs`)
export type VerifierOutcome = Outcome<{
	readonly kind: 'answered';
	readonly answer: VerifierAnswer;
}>;

// How a Retro's or a Survey's Session ends, as far as the ledger reads it: it proposed, it found nothing to propose, or it ended without an answer.
export type PlanOutcome = Outcome<{ readonly kind: 'proposed' } | { readonly kind: 'nothing' }>;

// How a Survey's Session ends: the candidates it ranked, best first, or nothing to propose.
export type SurveyOutcome = Outcome<
	// `candidates`: 1 to 5, in the Session's words, their files not yet checked against the measures nor their Feature files against the Feature file's shape
	| {
			readonly kind: 'proposed';
			readonly summary: string;
			readonly candidates: readonly SurveyCandidate[];
	  }
	| { readonly kind: 'nothing'; readonly summary: string }
>;

// How a Shortlist's Session ends. `answer`: in the Session's words, not yet checked against the issues it was given nor the files it read.
export type ShortlistOutcome = Outcome<{
	readonly kind: 'ranked';
	readonly answer: ShortlistAnswer;
}>;

// `findings`: the category of each ref, the proposals and the For Nightjar text, whatever the outcome
export type RetroOutcome = Outcome<
	// `featureFile`: the Feature file's text, not yet checked against the Feature file's shape
	| {
			readonly kind: 'proposed';
			readonly summary: string;
			readonly featureFile: string;
			readonly findings: RetroFindings;
	  }
	| { readonly kind: 'nothing'; readonly summary: string; readonly findings: RetroFindings }
>;

export type ExploreOutcome = Outcome<{
	readonly kind: 'explored';
	readonly answer: ExploreAnswer;
}>;

export interface CodingAgent {
	build(req: BuildRequest): Promise<BuildOutcome>;
	fix(req: FixRequest): Promise<FixOutcome>;
	step(req: StepRequest): Promise<StepOutcome>;
	feedback(req: FeedbackRequest): Promise<FeedbackOutcome>;
	conflicts(req: ConflictsRequest): Promise<ConflictsOutcome>;
	review(req: ReviewRequest): Promise<ReviewOutcome>;
	reviewRound(req: ReviewRoundRequest): Promise<ReviewRoundOutcome>;
	judge(req: JudgeRequest): Promise<JudgeOutcome>;
	preflight(req: PreflightRequest): Promise<PreflightOutcome>;
	verify(req: VerifierRequest): Promise<VerifierOutcome>;
	retro(req: RetroRequest): Promise<RetroOutcome>;
	survey(req: SurveyRequest): Promise<SurveyOutcome>;
	shortlist(req: ShortlistRequest): Promise<ShortlistOutcome>;
	explore(req: ExploreRequest): Promise<ExploreOutcome>;
}

const API_KEY_PAUSE =
	'the session billed an API key; unset ANTHROPIC_API_KEY or pass --use-api-key';

const SIGNED_OUT_PAUSE = "the Sessions' Claude Code login failed to authenticate";

// How to sign the Sessions in again: under --profile in its folder, which no token reaches (account.ts); otherwise with a login or a token from `claude setup-token`.
function signedOutPause(env: Env): string {
	// a token wins over the config folder, so it is the login that failed whenever it is set; --profile drops it (account.ts)
	if (env.CLAUDE_CODE_OAUTH_TOKEN !== undefined) {
		return `${SIGNED_OUT_PAUSE}; CLAUDE_CODE_OAUTH_TOKEN was refused: make a new one with \`claude setup-token\`, or unset it and sign in with \`claude auth login\``;
	}
	if (env.CLAUDE_CONFIG_DIR !== undefined) {
		return `${SIGNED_OUT_PAUSE}; sign in again with \`CLAUDE_CONFIG_DIR=${env.CLAUDE_CONFIG_DIR} claude auth login\``;
	}
	return `${SIGNED_OUT_PAUSE}; sign in again with \`claude auth login\`, or for unattended runs set CLAUDE_CODE_OAUTH_TOKEN to a token from \`claude setup-token\``;
}

// The same once every login of the run's Login pool is signed out. These words reach the Tracker, so they name each login by its entry and hold no folder: the terminal gives the commands (`signedOutLines`, src/login-pool.ts).
const poolSignedOutPause = (logins: readonly string[]): string =>
	`no login in your Login pool is signed in any more (${logins.join(', ')}); sign one in on the machine that runs Nightjar, then start Nightjar again`;

// Why a session that could not go on pauses the run: the limit's words (limit.ts) with no work in them, as the build loop adds the work in flight.
const pauseWhy = (
	result:
		| { readonly kind: 'api-key' }
		| (Extract<SessionResult, { kind: 'rate-limited' }> & { readonly now: Date })
		| Extract<SessionResult, { kind: 'signed-out' }>,
	env: Env
) =>
	result.kind === 'api-key'
		? API_KEY_PAUSE
		: result.kind === 'signed-out'
			? result.logins === undefined
				? signedOutPause(env)
				: poolSignedOutPause(result.logins)
			: pauseWords(
					{
						limit: result.limit,
						window: result.window,
						fill: result.fill,
						...(result.reserve === undefined ? {} : { reserve: result.reserve }),
						...(result.overageUsedUp === true ? { overageUsedUp: true } : {}),
						...(result.logins === undefined ? {} : { logins: result.logins }),
						reset: isoOf(result.resetsAt),
						work: null
					},
					result.now
				);

export function codingAgent(setup: AgentSetup, session: Session): CodingAgent {
	// A CLI flag, then the work's own setting, then its Feature's Workflow's, then the repo's defaults; each key on its own.
	const pick = (own: ModelEffort = {}, workflow: ModelEffort = {}): ModelEffort => ({
		model: setup.model ?? own.model ?? workflow.model ?? setup.defaults?.model,
		effort: setup.effort ?? own.effort ?? workflow.effort ?? setup.defaults?.effort
	});

	// A request with a `cut` resumes that Session, whose transcript it goes on writing, and says only CUT_PROMPT.
	const request = (
		work: Pick<Work, 'budgetUsd' | 'cut' | 'minutes'> & {
			readonly at: Pick<FeatureBranch, 'folder'>;
		},
		over: Pick<SessionRequest, 'prompt' | 'sessionId'> & Partial<SessionRequest>
	): SessionRequest => {
		const cut =
			work.cut === undefined ? {} : { prompt: CUT_PROMPT, sessionId: work.cut, resume: work.cut };
		const id = work.cut ?? over.sessionId;
		const told = {
			cwd: work.at.folder,
			schema: BUILD_SCHEMA,
			tools: BUILD_TOOLS,
			settings: buildSettings(setup.allowedCommands),
			budgetUsd: work.budgetUsd,
			minutes: work.minutes ?? setup.limits.ticketMinutes,
			log: join(logsPath(setup.root), `${id}.jsonl`),
			plugins: [SESSION_PLUGIN, ...(setup.plugins ?? []).map((p) => join(work.at.folder, p))],
			allowApiKey: setup.allowApiKey,
			env: envOf(setup),
			signal: setup.signal,
			...(setup.onLimit === undefined ? {} : { onLimit: setup.onLimit }),
			...(setup.useOverage === true ? { useOverage: true } : {}),
			...(setup.onOverage === undefined ? {} : { onOverage: setup.onOverage }),
			...(setup.onLogin === undefined ? {} : { onLogin: setup.onLogin }),
			...over,
			...cut
		};
		return { ...told, prompt: withAnswerLimits(told.prompt, told.schema) };
	};

	// Starts one Session and says what its end means; `read` is null for an answer in a shape not known.
	async function outcomeOf<T>(
		req: SessionRequest,
		read: (output: unknown) => T | null
	): Promise<Outcome<T>> {
		const result: SessionResult = await session(req);
		const ended = {
			sessionId: result.sessionId,
			costUsd: 'costUsd' in result ? result.costUsd : 0,
			// a Session that a limit or a failed login ended has no facts of its own but the login it ran on
			...sessionFactsOf(
				result.kind === 'done' || result.kind === 'stopped' ? result : { login: result.login }
			)
		};
		if (setup.signal?.aborted === true) return { kind: 'aborted', ...ended };
		if (result.kind === 'day-over') {
			return { kind: 'paused', why: result.why, limit: DAILY_LIMIT, ...ended };
		}
		if (result.kind === 'api-key')
			return { kind: 'paused', why: pauseWhy(result, req.env), ...ended };
		if (result.kind === 'signed-out') {
			return { kind: 'paused', why: pauseWhy(result, req.env), signedOut: true, ...ended };
		}
		if (result.kind === 'rate-limited') {
			const { limit, window, fill, resetsAt, reserve, overageUsedUp, logins } = result;
			const { refused, cutOff } = result;
			return {
				kind: 'paused',
				why: pauseWhy({ ...result, now: (setup.now ?? (() => new Date()))() }, req.env),
				...(resetsAt === null ? {} : { resetsAt }),
				limit: {
					limit,
					window,
					fill,
					...(reserve === undefined ? {} : { reserve }),
					...(overageUsedUp === true ? { overageUsedUp } : {}),
					...(logins === undefined ? {} : { logins }),
					...(refused === true ? { refused } : {}),
					...(cutOff === true ? { cutOff } : {})
				},
				...ended
			};
		}
		if (result.kind === 'stopped') {
			const { why, failure, notResumed } = result;
			return { kind: 'failed', why, failure, ...(notResumed ? { notResumed } : {}), ...ended };
		}
		const answer = read(result.output);
		if (answer === null) {
			return {
				kind: 'failed',
				why: 'it answered in a shape not known',
				failure: 'lasting',
				...ended
			};
		}
		return { ...answer, ...ended };
	}

	// A note's Session runs none of the repo's commands, which could write outside the note's folder.
	const noting = (output: 'note' | undefined) =>
		output === 'note' ? { settings: noteSettings() } : {};

	const build = (req: BuildRequest) =>
		outcomeOf(
			request(req, {
				prompt: buildPrompt({
					feature: req.feature,
					ticket: req.ticket,
					featureComments: req.featureComments,
					ticketComments: req.ticketComments,
					built: req.built,
					allowed: req.output === 'note' ? [] : setup.allowedCommands,
					check: setup.check,
					rules: setup.rules,
					...(req.workflow === undefined ? {} : { workflow: req.workflow }),
					...(req.output === undefined ? {} : { output: req.output }),
					...(req.tests === true ? { tests: true as const } : {}),
					...(req.capture === true ? { capture: true as const } : {})
				}),
				...(req.tests === true ? { schema: TESTS_SCHEMA } : {}),
				...noting(req.output),
				sessionId: req.sessionId,
				...pick(
					{
						...ticketSettings(req.ticket.body),
						...(req.model === undefined ? {} : { model: req.model })
					},
					req.workflowDefaults
				)
			}),
			(output) => {
				const answer = readBuildAnswer(output);
				if (answer === null) return null;
				return answer.outcome === 'built'
					? {
							kind: 'built' as const,
							summary: answer.summary,
							...(answer.test === undefined ? {} : { test: answer.test }),
							...(answer.assumptions.length === 0 ? {} : { assumptions: answer.assumptions }),
							// only a Session that was asked names its tests
							...(req.tests !== true || answer.tests === undefined ? {} : { tests: answer.tests }),
							...(answer.pages === undefined ? {} : { pages: answer.pages }),
							// a note's Session has no code to be already done, so its claim counts for nothing
							...(answer.alreadyDone === undefined || req.output === 'note'
								? {}
								: { alreadyDone: answer.alreadyDone })
						}
					: { kind: 'questions' as const, questions: answer.questions };
			}
		);

	// What a Step's Session runs under, its fix rounds too.
	const stepSession = (step: StepConfig, extras: StepExtras) => ({
		schema: STEP_SCHEMA,
		tools: stepTools(extras),
		settings: buildSettings(setup.allowedCommands, extras),
		...pick(step)
	});

	// A build's fix round keeps the model the Session was resumed on: it names none.
	// A fresh Pull-check fix starts a Session of its own, so it runs on the defaults a build would.
	const fix = (req: FixRequest) => {
		const fresh = req.of.kind === 'pullChecks' ? req.of.fresh : undefined;
		const prompt = (): string => {
			if (req.proof !== undefined) {
				return proofPrompt(req.proof.files, setup.check, req.tail, setup.quickCheck);
			}
			if (req.quick !== undefined) {
				return quickPrompt(
					req.round,
					setup.limits.quickRounds,
					req.quick,
					setup.check,
					req.tail,
					req.of.kind === 'build',
					req.whole
				);
			}
			if (req.of.kind !== 'pullChecks') {
				return fixPrompt(
					req.round,
					setup.limits.fixRounds,
					setup.check,
					req.tail,
					setup.quickCheck,
					req.outside,
					req.onBase,
					req.of.kind === 'build',
					req.whole
				);
			}
			if (fresh === undefined) {
				return pullChecksPrompt(setup.check, req.tail, setup.quickCheck, req.wholeLogs);
			}
			return freshPullChecksPrompt({
				feature: fresh.feature,
				base: req.at.base,
				diff: fresh.diff,
				allowed: setup.allowedCommands,
				check: setup.check,
				...(setup.quickCheck === undefined ? {} : { quick: setup.quickCheck }),
				...(setup.rules === undefined ? {} : { rules: setup.rules }),
				report: req.tail,
				...(req.wholeLogs === undefined ? {} : { whole: req.wholeLogs })
			});
		};
		return outcomeOf(
			request(req, {
				prompt: prompt(),
				sessionId: req.resume,
				...(fresh === undefined ? { resume: req.resume } : pick({}, req.workflowDefaults)),
				...(req.minutes === undefined ? {} : { minutes: req.minutes }),
				...(req.of.kind === 'step' ? stepSession(req.of.step, req.of.extras) : {}),
				...(req.of.kind === 'feedback' ? { schema: FEEDBACK_SCHEMA } : {}),
				...(req.of.kind === 'conflicts' ? { schema: CONFLICTS_SCHEMA } : {}),
				// a Review round's fix rounds name the round's model and effort, as a Step's do
				...(req.of.kind === 'reviewRound'
					? { schema: REVIEW_ROUND_SCHEMA, ...pick(setup.review) }
					: {}),
				...(req.of.kind === 'build' || req.of.kind === 'reviewRound' ? noting(req.of.output) : {}),
				// a Proof round's answer is the build answer, which may say why a test cannot fail on the base
				...(req.proof === undefined ? {} : { schema: PROOF_SCHEMA })
			}),
			(output) => {
				if (req.of.kind === 'reviewRound') {
					const answer = readReviewRoundAnswer(output);
					if (answer === null) return null;
					return answer.outcome === 'fixed'
						? { kind: 'fixed' as const, summary: answer.summary }
						: { kind: 'gaveUp' as const };
				}
				if (req.of.kind === 'feedback') {
					const answer = readFeedbackAnswer(output);
					if (answer === null) return null;
					return answer.outcome === 'answered'
						? { kind: 'fixed' as const, summary: answer.summary }
						: { kind: 'gaveUp' as const };
				}
				if (req.of.kind === 'conflicts') {
					const answer = readConflictsAnswer(output);
					if (answer === null) return null;
					return answer.outcome === 'resolved'
						? { kind: 'fixed' as const, summary: answer.summary }
						: { kind: 'gaveUp' as const };
				}
				if (req.of.kind !== 'step') {
					const answer = readBuildAnswer(output);
					if (answer === null) return null;
					return answer.outcome === 'built'
						? {
								kind: 'fixed' as const,
								summary: answer.summary,
								// only a build's own rounds are told to name them
								...(req.of.kind !== 'build' || answer.assumptions.length === 0
									? {}
									: { assumptions: answer.assumptions }),
								// only a Proof round is asked why a test cannot fail on the base
								...(req.proof === undefined || answer.notProven === undefined
									? {}
									: { notProven: answer.notProven })
							}
						: { kind: 'gaveUp' as const };
				}
				const answer = readStepAnswer(output);
				if (answer === null) return null;
				return answer.outcome === 'done'
					? { kind: 'fixed' as const, summary: answer.summary }
					: { kind: 'gaveUp' as const };
			}
		);
	};

	// A Step without an `until` runs one round, on its first prompt.
	const step = (req: StepRequest) =>
		outcomeOf(
			request(req, {
				prompt:
					req.round === 1 || req.step.until === undefined
						? stepPrompt({
								workflow: req.workflow,
								step: req.step,
								rounds: req.rounds,
								feature: req.feature,
								...(req.ticket === null ? {} : { ticket: req.ticket }),
								...(req.tickets === undefined ? {} : { tickets: req.tickets }),
								allowed: [...setup.allowedCommands, ...(req.extras.allowedCommands ?? [])],
								check: setup.check,
								...(setup.rules === undefined ? {} : { rules: setup.rules }),
								notes: relative(req.at.folder, req.notes),
								base: req.at.base,
								...(req.diff === undefined ? {} : { diff: req.diff })
							})
						: stepRoundPrompt(req.round, req.rounds, req.step.until, req.left),
				sessionId: req.sessionId,
				...(req.round > 1 ? { resume: req.sessionId } : {}),
				...stepSession(req.step, req.extras)
			}),
			(output) => {
				const answer = readStepAnswer(output);
				if (answer === null) return null;
				return answer.outcome === 'done'
					? {
							kind: 'done' as const,
							summary: answer.summary,
							left: answer.left,
							untilHolds: req.step.until === undefined || answer.untilHolds
						}
					: { kind: 'blocked' as const, blocker: answer.blocker };
			}
		);

	// A Feedback round starts a Session of its own, on the defaults a build would run on.
	const feedback = (req: FeedbackRequest) =>
		outcomeOf(
			request(req, {
				prompt: feedbackPrompt({
					feature: req.feature,
					base: req.at.base,
					diff: req.diff,
					feedback: req.feedback,
					...(req.questions === undefined ? {} : { questions: req.questions }),
					allowed: setup.allowedCommands,
					check: setup.check,
					...(setup.rules === undefined ? {} : { rules: setup.rules })
				}),
				sessionId: req.sessionId,
				schema: FEEDBACK_SCHEMA,
				...(req.minutes === undefined ? {} : { minutes: req.minutes }),
				...pick({}, req.workflowDefaults)
			}),
			(output) => {
				const answer = readFeedbackAnswer(output);
				if (answer === null) return null;
				return answer.outcome === 'answered'
					? { kind: 'answered' as const, summary: answer.summary, items: answer.items }
					: { kind: 'blocked' as const, blocker: answer.blocker };
			}
		);

	// A Conflict fix starts a Session of its own, on the defaults a build would run on and the Conflict fix's own minutes.
	const conflicts = (req: ConflictsRequest) =>
		outcomeOf(
			request(req, {
				prompt: conflictsPrompt({
					feature: req.feature,
					base: req.at.base,
					files: req.files,
					baseCommits: req.baseCommits,
					...(req.report === undefined ? {} : { report: req.report }),
					allowed: setup.allowedCommands,
					check: setup.check,
					...(setup.rules === undefined ? {} : { rules: setup.rules })
				}),
				sessionId: req.sessionId,
				schema: CONFLICTS_SCHEMA,
				minutes: req.minutes,
				...pick({}, req.workflowDefaults)
			}),
			(output) => {
				const answer = readConflictsAnswer(output);
				if (answer === null) return null;
				return answer.outcome === 'resolved'
					? { kind: 'resolved' as const, summary: answer.summary, files: answer.files }
					: { kind: 'blocked' as const, blocker: answer.blocker };
			}
		);

	// A Review round starts a Session of its own, on a Ticket's minutes and the Review's model and effort.
	const reviewRound = (req: ReviewRoundRequest) =>
		outcomeOf(
			request(req, {
				prompt: reviewRoundPrompt({
					feature: req.feature,
					...(req.tickets === undefined ? {} : { tickets: req.tickets }),
					base: req.at.base,
					diff: req.diff,
					issues: req.issues,
					declined: req.declined,
					...(req.carried === undefined ? {} : { carried: req.carried }),
					allowed: req.output === 'note' ? [] : setup.allowedCommands,
					check: setup.check,
					...(setup.rules === undefined ? {} : { rules: setup.rules }),
					...(req.output === undefined ? {} : { output: req.output }),
					...(req.tests === true ? { tests: true as const } : {})
				}),
				...noting(req.output),
				sessionId: req.sessionId,
				schema: req.tests === true ? REVIEW_ROUND_TESTS_SCHEMA : REVIEW_ROUND_SCHEMA,
				...(req.minutes === undefined ? {} : { minutes: req.minutes }),
				...pick(setup.review)
			}),
			(output) => {
				const answer = readReviewRoundAnswer(output);
				if (answer === null) return null;
				if (answer.outcome === 'blocked') {
					return { kind: 'blocked' as const, blocker: answer.blocker };
				}
				const declined = answer.declined.flatMap(({ issue, reason }) => {
					const found = req.issues[issue - 1];
					return found === undefined ? [] : [{ ...found, reason }];
				});
				return {
					kind: 'fixed' as const,
					summary: answer.summary,
					declined,
					// only a Session that was asked names its tests
					...(req.tests !== true || answer.tests === undefined ? {} : { tests: answer.tests })
				};
			}
		);

	// The judge reads as the Review does, with its tools, settings and minutes, on the Review's model and effort; an answer that names no green Take it was shown is out of shape.
	const judge = (req: JudgeRequest) =>
		outcomeOf(
			request(req, {
				prompt: judgePrompt({ feature: req.feature, ticket: req.ticket, takes: req.takes }),
				sessionId: req.sessionId,
				schema: JUDGE_SCHEMA,
				tools: REVIEW_TOOLS,
				settings: reviewSettings(),
				minutes: req.minutes ?? setup.limits.reviewMinutes,
				plugins: [],
				...pick(setup.review)
			}),
			(output) => {
				const answer = readJudgeAnswer(
					output,
					req.takes.map((t) => t.k)
				);
				return answer === null ? null : { kind: 'picked' as const, ...answer };
			}
		);

	// The Preflight reads and writes nothing, in the sandbox, on its own model and effort: its tools, settings and rules are fixed here, and a Workflow reaches only the description of its Steps. It loads no plugin, as it has no Skill tool to use one with.
	const preflight = (req: PreflightRequest) => {
		const workflow = req.workflow;
		const steps = workflow === undefined ? [] : workflow.workflow.steps;
		return outcomeOf(
			request(req, {
				prompt: preflightPrompt({
					feature: req.feature,
					tickets: req.tickets,
					featureComments: req.featureComments,
					check: setup.check,
					...(setup.rules === undefined ? {} : { rules: setup.rules }),
					...(req.setupCommand === undefined ? {} : { setup: req.setupCommand }),
					sandbox:
						workflow?.workflow.output === 'note' ? 'note' : sandboxFacts(setup.allowedCommands),
					...(workflow === undefined || steps.length === 0
						? {}
						: {
								workflow: {
									name: workflow.name,
									steps,
									sandbox: sandboxFacts(setup.allowedCommands, {
										allowedCommands: workflow.workflow.allowedCommands,
										allowedTools: workflow.workflow.allowedTools,
										localNetwork: workflow.workflow.localNetwork
									}),
									...(workflow.workflow.serve === undefined
										? {}
										: { serve: workflow.workflow.serve })
								}
							})
				}),
				sessionId: req.sessionId,
				schema: PREFLIGHT_SCHEMA,
				tools: PREFLIGHT_TOOLS,
				settings: preflightSettings(),
				minutes: req.minutes,
				plugins: [],
				...pick(setup.preflight)
			}),
			(output) => {
				const answer = readPreflightAnswer(output);
				return answer === null ? null : { kind: 'answered' as const, answer };
			}
		);
	};

	// The Verifier reads and writes nothing, in the sandbox, on its own model and effort: its tools, settings and rules are fixed here, so no Workflow or factory.json input reaches them. It loads no plugin, as it has no Skill tool to use one with.
	const verify = (req: VerifierRequest) =>
		outcomeOf(
			request(req, {
				prompt: verifierPrompt({
					tickets: req.tickets,
					named: req.named,
					tests: req.tests,
					check: setup.check,
					...(setup.rules === undefined ? {} : { rules: setup.rules })
				}),
				sessionId: req.sessionId,
				schema: VERIFIER_SCHEMA,
				tools: VERIFIER_TOOLS,
				settings: verifierSettings(),
				minutes: req.minutes,
				plugins: [],
				...pick(setup.verifier)
			}),
			(output) => {
				const answer = readVerifierAnswer(output);
				return answer === null ? null : { kind: 'answered' as const, answer };
			}
		);

	// The Retro, the Survey and the Shortlist read as the review does, with its tools and settings: no Edit, no Write, and Bash only for git's read commands.
	const readOnly = (
		req: RetroRequest | SurveyRequest | ShortlistRequest,
		prompt: string,
		schema: object
	) =>
		request(
			{ at: { folder: req.folder }, budgetUsd: req.budgetUsd },
			{
				prompt,
				sessionId: req.sessionId,
				schema,
				tools: REVIEW_TOOLS,
				settings: reviewSettings(),
				minutes: req.minutes,
				plugins: [],
				...pick()
			}
		);

	const retro = (req: RetroRequest): Promise<RetroOutcome> =>
		outcomeOf(readOnly(req, retroPrompt(req), RETRO_SCHEMA), (output) => {
			const answer = readRetroAnswer(output);
			if (answer === null) return null;
			const findings = {
				evidence: answer.evidence,
				proposals: answer.proposals,
				forNightjar: answer.forNightjar
			};
			return answer.outcome === 'proposed'
				? {
						kind: 'proposed' as const,
						summary: answer.summary,
						featureFile: answer.featureFile,
						findings
					}
				: { kind: 'nothing' as const, summary: answer.summary, findings };
		});

	const survey = (req: SurveyRequest): Promise<SurveyOutcome> =>
		outcomeOf(
			readOnly(req, surveyPrompt({ measures: req.measures, path: req.path }), SURVEY_SCHEMA),
			(output) => {
				const answer = readSurveyAnswer(output);
				if (answer === null) return null;
				return answer.outcome === 'proposed'
					? { kind: 'proposed' as const, summary: answer.summary, candidates: answer.candidates }
					: { kind: 'nothing' as const, summary: answer.summary };
			}
		);

	const shortlist = (req: ShortlistRequest): Promise<ShortlistOutcome> =>
		outcomeOf(readOnly(req, shortlistPrompt(req), SHORTLIST_SCHEMA), (output) => {
			const answer = readShortlistAnswer(output);
			return answer === null ? null : { kind: 'ranked' as const, answer };
		});

	// An Exploration runs as a build does, with its tools and the repo's allowedCommands in the sandbox, on the build's defaults; with a serve command running, its commands reach localhost and nothing else.
	const explore = (req: ExploreRequest) =>
		outcomeOf(
			request(
				{ at: { folder: req.folder }, budgetUsd: req.budgetUsd },
				{
					prompt: explorePrompt({
						issue: req.issue,
						comments: req.comments,
						referenced: req.referenced,
						...(req.earlier === undefined ? {} : { earlier: req.earlier }),
						allowed: setup.allowedCommands,
						check: setup.check,
						base: req.base,
						...(setup.rules === undefined ? {} : { rules: setup.rules }),
						...(req.setupCommand === undefined ? {} : { setup: req.setupCommand }),
						...(req.serve === undefined ? {} : { serve: req.serve })
					}),
					sessionId: req.sessionId,
					schema: EXPLORE_SCHEMA,
					settings: buildSettings(
						setup.allowedCommands,
						req.serve === undefined ? {} : { localNetwork: true }
					),
					minutes: req.minutes,
					...pick()
				}
			),
			(output) => {
				const answer = readExploreAnswer(output);
				return answer === null ? null : { kind: 'explored' as const, answer };
			}
		);

	return {
		build,
		fix,
		step,
		feedback,
		conflicts,
		reviewRound,
		judge,
		preflight,
		verify,
		retro,
		survey,
		shortlist,
		explore,
		review: async (req) => {
			const schemas =
				req.since === undefined
					? { standards: REVIEW_SCHEMA, spec: SPEC_REVIEW_SCHEMA }
					: { standards: SCOPED_REVIEW_SCHEMA, spec: SCOPED_SPEC_REVIEW_SCHEMA };
			const ask = (prompt: string, spec = false) =>
				outcomeOf(
					request(req, {
						prompt,
						sessionId: req.sessionId,
						schema: spec ? schemas.spec : schemas.standards,
						tools: REVIEW_TOOLS,
						settings: reviewSettings(),
						minutes: req.minutes ?? setup.limits.reviewMinutes,
						// the branch under review has no say in how it is reviewed (docs/adr/0013, 0018)
						plugins: [],
						...pick(setup.review)
					}),
					(output) => {
						const review = readReview(output, req.since?.issues);
						if (review === null) return null;
						// only the Spec axis answers the acceptance criteria
						const criteria = spec ? readCriteria(output, review.prior) : [];
						return {
							kind: 'reviewed' as const,
							review: criteria.length === 0 ? review : { ...review, criteria }
						};
					}
				);
			// Spec carries no rules: Standards holds the code to them
			if (req.axis === 'spec') {
				return ask(
					specPrompt(
						req.feature,
						req.at.base,
						req.tickets,
						req.declined,
						req.evidence,
						req.proofs,
						req.settled,
						req.check,
						req.since
					),
					true
				);
			}
			// Standards' rules are the base branch's, so a Feature that edits them is reviewed against the version it started from.
			let rules: string | null;
			try {
				rules = await loadReviewRules(
					setup.readBase ?? gitShow(envOf(setup)),
					req.at.folder,
					req.at.base,
					setup.reviewFiles
				);
			} catch (fault) {
				if (!(fault instanceof ConfigError)) throw fault;
				return {
					kind: 'failed',
					why: fault.message,
					failure: 'lasting',
					sessionId: req.sessionId,
					costUsd: 0
				};
			}
			if (rules === null) return { kind: 'skipped', sessionId: req.sessionId, costUsd: 0 };
			return ask(standardsPrompt(req.at.base, rules, req.declined, req.settled, req.since));
		}
	};
}
