// `nightjar ui`: a page about the repo, drawn from .factory/ and a read of the Tracker, pushed to the browser as server-sent events. It writes only when the person presses a button that says so, such as the Fleet's Give the Go (docs/adr/0021) or Save on the Settings page (docs/adr/0067); docs/architecture.md lists each write.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { logsPath } from './coding-agent.js';
import type { Remote } from './case-file-remote.js';
import { gatherCaseFile, renderCaseFile } from './case-file.js';
import { watchFactory } from './factory-watch.js';
import type { Env } from './git.js';
import { lastRepo, ledgerPath, readEntries } from './ledger.js';
import { localDay, onNoFeature, sessionEndOf, type Entry } from './spend.js';
import { inProject, namesRepo, repoOfItem, sameRepo } from './repo-line.js';
import type { RecordedRepo } from './repo-record.js';
import { claudeAccountWords } from './account.js';
import { trackerAccountWords } from './tracker-account.js';
import { DEFAULT_REVIEW_FIX_ROUNDS, loadConfig, publishOn, type Config } from './config.js';
import {
	buildsIn,
	checkCommands,
	featureTotals,
	isSessionId,
	listLogbooks,
	readEndedIn,
	readLogbook,
	sessionsOfItems,
	sessionSummary,
	type FeatureTotal,
	type LoggedSession,
	type LogbookListing,
	type LogbookView,
	type ReviewPass,
	type SessionView
} from './logbook-reader.js';
import { fileLogbook, type LogbookEntry } from './logbook.js';
import { tickSteps, UI_PORT, type Ticking } from './step-ticks.js';
import {
	axisOutcome,
	axisText,
	decisionText,
	issuesText,
	REVIEW_TEXT,
	reviewOutcome
} from './logbook-text.js';
import { AXIS_NAMES } from './prompt.js';
import {
	firstOpenIssueLine,
	handedForReview,
	REVIEW_AFTER_CONFLICT,
	REVIEW_READY
} from './review-choices.js';
import { NEEDS_A_PERSON, NEEDS_INFO, needsAPerson } from './plan.js';
import {
	escape,
	html,
	headScriptElement,
	joinHtml,
	scriptElement,
	splitHtml,
	withCode,
	withPlaces,
	type Html
} from './html.js';
import {
	conflictFixes,
	EXTERNAL,
	endedInHtml,
	featureHref,
	idHtml,
	namedId,
	ticketId,
	ticketIdHtml,
	inView,
	linksFor,
	NO_LINKS,
	fileDiffHref,
	queryOf,
	safeUrl,
	sessionHref,
	UNTITLED,
	type Links
} from './ui-links.js';
import {
	compareTrail,
	logbookTrail,
	sessionTrail,
	templateTrail,
	workflowTrail
} from './ui-trail.js';
import { FIRST_VIEW, VIEWS, viewOf, type View } from './ui-views.js';
import {
	aliveOf,
	buildOpenings,
	handedForConflict,
	queuedOnly,
	readBuilds,
	type Build,
	type BuildState,
	type FoldedBuild
} from './builds.js';
import {
	conflictWork,
	conflictWorkWords,
	latestPullBuilds,
	type ConflictWork
} from './conflict-work.js';
import type { EndedIn } from './ended-in.js';
import { capsOf } from './session-cap.js';
import {
	reposByName,
	BUILD_STATE_WORDS,
	buildAnchor,
	DEFAULT_FLEET_LIMITS,
	FLEET_SCRIPT,
	fleetOffers,
	fleetPanel,
	repoProblemWords,
	stampHtml,
	stampText,
	toLookAtByRepo,
	toLookAtOf,
	type FleetLimits,
	type FleetRepo,
	type RepoProblem
} from './ui-fleet.js';
import {
	factChip,
	factMark,
	PULL_FACT_CLASS,
	PULL_FACT_WORDS,
	PULL_MARKS,
	marksOf,
	type PullMark
} from './ui-pull-facts.js';
import { copyCommandForSession } from './session-copy.js';
import { alsoWords, localTime, loginLimitWords, workWords } from './limit.js';
import type { PoolLoginState } from './login-pause.js';
import type { PauseAside } from './pause-account.js';
import { bannersOf, loginPauseOfView, type PageBanner, type RunBanner } from './run-banner.js';
import { NO_WEEK } from './last-week.js';
import {
	pidAlive,
	readFactory,
	unendedRuns,
	endedFeatures,
	type BuildView,
	type Completed,
	type FactoryView
} from './status-reader.js';
import {
	standsAt,
	stepStands,
	workflowRanIn,
	type StepEnded,
	type StepStands
} from './step-standing.js';
import { followSession, type FollowCursor, type Followed } from './session-follow.js';
import {
	CAUSE_FAMILIES,
	causeMove,
	causeWords,
	type Cause,
	type CauseAct,
	type CauseFamily,
	type HandBackStep
} from './cause.js';
import { offlineWords } from './offline.js';
import type { Retrying } from './passing-retry.js';
import type {
	Doing,
	FeaturePull,
	HandBack,
	OpenIssue,
	Queued,
	SteppedTripwire,
	TicketCounts,
	TicketProgress,
	WaitingItem,
	WaitingOnYou,
	WorkflowShown
} from './status-shape.js';
import { buildOfSession, buildsOf, featureStart, readStatus, statusPath } from './status.js';
import { sessionsInOrder } from './session-order.js';
import { DEFAULT_WINDOW, WINDOW_DAYS } from './measures-window.js';
import {
	measuresGlance,
	measuresView,
	NO_CODE_HOST,
	watchMeasures,
	type MeasuresGlance,
	type MeasuresView
} from './ui-measures.js';
import { measuresLine, measuresTab } from './ui-measures-tab.js';
import { readNewestSurvey } from './survey-file.js';
import { NO_MAKER, NO_MAKING, SURVEY_SCRIPT, surveyTab, type SurveyMaking } from './ui-survey.js';
import {
	makeCandidate,
	noPresses,
	SURVEY_MAKE_PATH,
	type FeatureMaker,
	type MakeAnswer
} from './ui-survey-make.js';
import {
	factOfOpen,
	mergesSince,
	pickedOnCodeHost,
	pullFacts,
	pullsView,
	watchPulls,
	NO_PULLS_HOST,
	type CodeHostReader,
	type OpenFact,
	type PullsKnown,
	type PullsView,
	type PullsWatch
} from './ui-pulls.js';
import type { ItemId, Shelf, ShelfFeature } from './tracker.js';
import {
	FEATURE_DIALOG,
	FEATURE_PATH,
	FEATURE_SCRIPT,
	featureAnswer,
	foldHtml,
	goWaitsFor,
	heldGoHtml,
	stepFiles,
	stepsLineHtml,
	type Settled
} from './ui-feature.js';
import {
	askedFirst,
	buildFacts,
	causeStep,
	changeHtml,
	conflictAct,
	conflictStep,
	conflictTaken,
	drawerIssues,
	endsWithoutGo,
	failedChecksHtml,
	goStep,
	handBackLine,
	moveBoxHtml,
	moveHeadline,
	conflictLink,
	nextLines,
	reasonHtml,
	trackHtml,
	withoutGo,
	type DrawerStep,
	type MoveBox,
	type TrackStage,
	type StepAt
} from './ui-drawer.js';
import {
	askQuery,
	asksOfYou,
	cardCause,
	factoryAsk,
	pullCause,
	wallOf,
	yourMoveOf,
	type FactoryAsk
} from './ui-wall.js';
import {
	FACTORY_EVENTS,
	FACTORY_PATH,
	factoryMain,
	factoryPage,
	placeHere,
	type OpenBook,
	type OpenFeature,
	type OpenSession
} from './ui-factory.js';
import { clock, pullsRead, trackerRead } from './ui-reads.js';
import { PAGE_STYLE_LINK, PAGE_STYLE_PATH } from './stylesheet.js';
import { STYLE } from './ui-style.js';
import { pageStepLine, saysBranchMoved } from './next-step.js';
import { strandedOf, type Stranded } from './stranded.js';
import { requestWake } from './stop-request.js';
import { isPicked, picksAreEnough, WORDS_KEY } from './step-state.js';
import {
	NOTE_MOST,
	postReply,
	postWords,
	pullOf,
	QUESTIONS_FRESH_MS,
	recordSent,
	replyInput,
	sentReplies,
	sharedQuestions,
	type ReplyPoster,
	type SentReply
} from './ui-reply.js';
import {
	CALL_DONE,
	CALL_MOST,
	caller,
	TRIPWIRE_PATH,
	tripwireCallEntry,
	tripwireCallInput
} from './ui-tripwire.js';
import {
	actionOf,
	buildActions,
	fromAnotherSite,
	newestBuilds,
	NOT_OFFERED,
	performAction,
	ACTION_WORDS,
	goOffers,
	stillOffered,
	stopBuild,
	wakeRoots,
	type FleetAction,
	performTakeBack,
	TAKE_BACK_PATH,
	TAKE_BACK_WORDS,
	type HandedSignal,
	type SignalAction
} from './ui-fleet-actions.js';
import { why } from './say.js';
import { watchSweeps, type SweepRead, type SweepsKnown } from './ui-sweeps.js';
import { NOT_BUILDING, type NotBuilding } from './not-building.js';
import {
	repoNamed,
	watchTracker,
	type FeatureDetail,
	type NotBuildingRead,
	type Taken,
	type SignalWriter,
	type TrackerLists,
	type Upcoming
} from './ui-tracker.js';
import {
	ago,
	buildViews,
	countdown,
	dollars,
	elapsed,
	idText,
	ordinal,
	pauseOf,
	KIND_TEXT,
	pollAfter,
	running,
	retryText,
	runState,
	stepText,
	titlesOf,
	tokensText,
	two
} from './view-text.js';
import { STAGE_TEXT, type BuildCost, type Stage } from './build-cost.js';
import { STATE_TEXT, stoppedAt, type BuildStage } from './build-stages.js';
import {
	draftOf,
	moverOf,
	NO_HISTORY,
	offBoardOf,
	STANDINGS,
	standingOf,
	type BuildEnd,
	type Draft,
	type History,
	type Mover,
	type OffBoard,
	type PullFact,
	type Standing,
	type StandingAnswer,
	type StandingInput
} from './standing.js';
import { isSessions, personsOf, stepIssues } from './step-words.js';
import { changeReader, type ChangeReader, type GuardedChange } from './guarded-change.js';
import { PULL_NOT_READ, type Asks, type Placed } from './ui-reasons.js';
import { STATE_WORDS, untilText } from './status-note.js';
import {
	aboutCard,
	buildsCard,
	callsOf,
	partIdOf,
	partsOf,
	runCard,
	stateIcon,
	settledOf,
	settleHtml,
	withAnswers,
	withMerge,
	questionsFor,
	yoursHtml,
	standingOf as partStandingOf,
	type DraftRead,
	reviewFoldsHtml,
	staleLine,
	type GoAction,
	type EntriesHtml
} from './ui-logbook-map.js';
import { featureSummary } from './feature-summary.js';
import { summaryHtml, ticketsKnown } from './ui-logbook-summary.js';
import { askedIn, closed, redCheckOf, workBranchOf, type PageKnows } from './feature-status.js';
import { RED_CHECK, statusHtml, type StatusParts } from './ui-logbook-status.js';
import { tabsHtml, TABS_SCRIPT, type LogbookTab } from './ui-logbook-tabs.js';
import { appIcon, appManifest, ICON_SIZES, iconPath, MANIFEST_PATH } from './ui-app.js';
import { doneText, sinceText, tabIcon, tabTitle, windowStart } from './ui-glance.js';
import { MAP_SCRIPT, progressRing } from './ui-map.js';
import {
	NO_TEMPLATE_MAIN,
	NO_WORKFLOW_MAIN,
	TEMPLATES_PATH,
	templateMain,
	WORKFLOWS_PATH,
	workflowMain,
	workflowsMain
} from './ui-workflows.js';
import { secretHider, sessionPassages, type PassagesOptions } from './passages.js';
import {
	TRANSCRIPT_SCRIPT,
	failuresLine,
	failuresShort,
	transcriptDetail,
	transcriptView
} from './ui-transcript.js';
import {
	sessionWhere,
	type Alive,
	type RunningSession,
	type SessionWhere
} from './session-where.js';
import { linksHtml, sessionLogbookLink, whereFields, whereHtml } from './ui-session-head.js';
import {
	GO_AGAIN,
	GO_BEFORE_REPLY,
	SESSION_ACTION_RESULT,
	SESSION_ACTIONS_SCRIPT,
	sessionActionsHtml,
	takeBackAct
} from './ui-session-actions.js';
import { sessionContext, sessionResults } from './session-context.js';
import { contextHtml, resultsHtml, verdictHtml } from './ui-session-context.js';
import { compareWith, triesOf } from './session-compare.js';
import { pageMark, pacedRedraws } from './ui-redraw.js';
import { pageStreams } from './ui-streams.js';
import { sendText, streamTo } from './ui-gzip.js';
import { viewPatch, viewPatched } from './view-patch.js';
import { compareHtml, compareTimeline } from './ui-compare.js';
import { HANDBOOK_PATH, OLD_HANDBOOK_PATH, shippedHandbook } from './handbook/handbook.js';
import { CHANGELOG_PATH, changelogMain, shippedChangelog } from './ui-changelog.js';
import {
	goingRun,
	PERSON_SETTINGS_PATH,
	SETTINGS_MOST,
	SETTINGS_PATH,
	SETTINGS_SCRIPT,
	settingsAnswer,
	settingLink,
	settingPath,
	settingsMain
} from './ui-settings.js';
import { throughAllowHost } from './ui-settings-parts.js';
import {
	REPO_SETTINGS_MOST,
	REPO_SETTINGS_PATH,
	repoSettingsAnswer,
	type RepoState
} from './ui-repo-settings.js';
import { SettingsPulls, type SettingsHost, type SettingsStand } from './repo-settings.js';
import { staysDenied } from './settings.js';
import { lookAnswer } from './ui-look.js';
import { packageVersion, VERSION_FUNCTIONS } from './version.js';
import * as docsSearch from './handbook/search.js';
import {
	HOW_VIEWS,
	handbookPage as handbookContent,
	howBox,
	howButton,
	causeHelp,
	type HowPlace
} from './ui-handbook.js';
import {
	browserScript,
	joinScripts,
	MORPH_SCRIPT,
	SCROLLERS_SCRIPT,
	serverValues,
	type Script
} from './browser-script.js';

// declared beside the Status note's links to the page (src/step-ticks.ts), which name it
export { UI_PORT };
const HOST = '127.0.0.1';
// how long the Settings page waits for the Code host and origin to say how the settings pull requests stand, before it is drawn as they last stood
const SETTINGS_PULL_WAIT_MS = 4000;

// What lets the browser install the page as an app (`ui-app.ts`), and the colour of that window's bar in each scheme
// The switches' script runs here, in the head, so a held theme or look is set before the body is drawn (src/browser/theme.ts)
const THEME_SCRIPT = browserScript('theme');
const APP_HEAD = joinHtml([
	html`<link rel="manifest" href="${MANIFEST_PATH}">`,
	html`<meta name="theme-color" media="(prefers-color-scheme: light)" content="#f6f5f3">`,
	html`<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#131312">`,
	headScriptElement(THEME_SCRIPT)
]);

export interface Ui {
	readonly address: string;
	readonly port: number;
	// the Tracker read in flight, done at once when there is none or no Tracker
	readonly trackerRead: () => Promise<void>;
	readonly close: () => Promise<void>;
}

export interface UiOptions {
	// the repo root, whose .factory/ the page reads
	readonly root: string;
	readonly port: number;
	// one extra DNS name the page answers to, for a proxy that carries a private network to it (docs/adr/0031); the page still listens on 127.0.0.1 only
	readonly allowHost?: string;
	readonly now?: () => Date;
	// whether a pid is alive; the machine's own answer unless a spec passes one
	readonly alive?: (pid: number) => boolean;
	// reads the Queue and Waiting on you from the Tracker; left out, the page knows them only from a run's status.json
	// `candidates` are the Features a run took on this machine and left unended, which the read says what the Tracker shows of
	// `ended` are the Features whose latest Build here Failed, was Handed back or was Stopped, which the read says are closed on the Tracker or not
	readonly tracker?: (candidates: readonly ItemId[], ended: readonly ItemId[]) => Promise<Upcoming>;
	// reads one Feature for its detail panel, when the panel opens; left out, no Feature opens one
	readonly feature?: (id: ItemId) => Promise<FeatureDetail>;
	// the Tracker and the Code host a Feature's Case file reads, read-only, as `nightjar diagnose` reads them; a read that throws is a Case file whose Tracker and Pull request sections say it could not read. Left out, those sections say the page holds neither.
	readonly remote?: () => Promise<Remote>;
	// the environment the Case file's git reads and its home folder come from, whose secret-named values the Session page hides, and that names the Claude login whose Pause the core reads for the banner; the process's own unless a spec passes one
	readonly env?: Env;
	// the Code host, read-only (docs/adr/0014): its open pull requests once a minute with the Tracker, for Pull request, and whether one that left that list merged, for Merged; and the Measures' pull states, at most once an hour. Left out, or without `openPulls` or `pullState`, the page knows a pull request only from a Logbook, and the Measures show no Autonomy
	readonly codeHost?: () => Promise<CodeHostReader | undefined>;
	// the Code host of another repo the person's runs build in, by its recorded name, read as `codeHost` is and kept in that repo's .factory/, so its Features on the Fleet read Pull request and Merged; left out, or undefined for a repo, the Fleet knows its pull requests only from its Logbook
	readonly codeHostOf?: (repo: string) => Promise<CodeHostReader | undefined>;
	// calls `read` every `ms` and gives back how to stop; setInterval unless a spec passes its own
	readonly every?: (ms: number, read: () => void) => () => void;
	// the repos the person's runs build in (~/.nightjar/repos.json), read again for each drawing, so a repo a run fetched shows at once; the Fleet lists the Builds of each beside the Home repo's `root`. Left out, the Fleet lists `root` alone.
	readonly repos?: () => readonly RecordedRepo[];
	// the person's own limits for the Fleet's Stuck and Costly (their config's `stuckMinutes` and `costlyShare`), read again for each drawing, so a save on the Settings page shows at once; left out, 10 minutes and 80%
	readonly limits?: () => FleetLimits;
	// what Give the Go and Take over put a Signal on a Feature with (docs/adr/0021), opened when the person presses one; left out, the Fleet offers neither and the page writes nothing
	readonly signals?: () => Promise<SignalWriter>;
	// what a person's pick on one of their Open issues is posted with, as their reply on the pull request (docs/adr/0054), else why the Code host cannot; left out, the To settle tab only links where to reply and the page posts nothing
	readonly replies?: () => Promise<ReplyPoster | string>;
	// what the page ticks a Hand-back step in the Feature's Status note with, once a person's pick or Keep or Undo is recorded (docs/adr/0066); left out, the page leaves the note to `--watch`
	readonly notes?: () => Promise<Ticking['tracker']>;
	// what the Survey tab's Make this the Feature makes a candidate's Feature and its Tickets with, as `nightjar create` does, with no Signal; else why the Tracker cannot make one, which each card says in place of its button. Opened as the page starts and when the person presses it; left out, the tab draws no button and the page makes no Feature
	readonly features?: () => Promise<FeatureMaker | string>;
	// what a save of Repo settings on the Settings page pushes and opens its draft pull request with (docs/adr/0067), and what says whether one is open; left out, Repo settings are read-only
	readonly repoSettings?: () => Promise<SettingsHost>;
	// how long a Stop waits for the run that holds the Slot to answer; 10 seconds unless a spec passes its own
	readonly stopWaitMs?: number;
	// how long the Settings page waits for the Code host and origin before it is drawn as they last stood; 4 seconds unless a spec passes its own
	readonly settingsWaitMs?: number;
	// the Sweeps and what their Features' pull requests stand at (docs/adr/0023), read with the Tracker every minute and shown as grids on the Fleet; left out, the Fleet has none
	readonly sweeps?: () => Promise<readonly SweepRead[]>;
}

// What the Fleet needs to list more than the repo whose `.factory/` the page reads.
interface FleetOptions {
	// the Sweeps' grids as the last read left them; left out, the Fleet has none
	readonly sweeps?: SweepsKnown;
	readonly repos: readonly RecordedRepo[];
	readonly now: Date;
	readonly alive?: (pid: number) => boolean;
	readonly limits?: FleetLimits;
	// whether the rows offer Retry and Hand back
	readonly actions?: boolean;
	// the Features this page gave the Go, which it can take back while they wait in the Queue
	readonly given?: ReadonlySet<string>;
	// whether the Code host takes a person's pick from the factory (docs/adr/0054); left out, each Open issue there links where to reply
	readonly replies?: boolean;
	// the change to a file a Tripwire guards, which the factory shows beside Keep and Undo; left out, it links to the change alone
	readonly changes?: ChangeReader;
	// the links of another repo the run builds in, from its own factory.json; left out, read with no origin remote
	readonly linksOf?: (root: string) => Links;
	// the pull requests of another repo the run builds in, as the last read of its Code host left them; left out, or undefined, its Features read Merged from nothing and stand by their Logbook alone
	readonly pullsOf?: (root: string, name: string) => PullsView | undefined;
	// the environment whose secrets a Session's Transcript hides; left out, this process's own
	readonly env?: Env;
}

// The Queue, Waiting on you and the Shelf as the page shows them: the Tracker's last read when there is one, else what a running Nightjar wrote to status.json (which has no Shelf).
type Lists =
	| {
			readonly known: true;
			// each undefined while status.json has not got it yet
			readonly queue: readonly Queued[] | undefined;
			readonly waitingOnYou: WaitingOnYou | undefined;
			// undefined until the Tracker is read; null when the Tracker cannot list a Shelf
			readonly shelf: Shelf | null | undefined;
			// whose Shelf it is, once read
			readonly person: string | undefined;
			// when they were read
			readonly at: string | undefined;
			// whether a Feature's drawer also reads its spec and Tickets from the Tracker
			readonly opens: boolean;
			// what the Tracker shows of the Features a run took here and left unended, which neither the Queue nor Waiting on you holds; undefined with no Tracker read
			readonly taken: ReadonlyMap<string, Taken> | undefined;
			// the Blocking Features each Feature waits on, by its id, as the Tracker read found them; undefined with no Tracker read
			readonly blocking: ReadonlyMap<string, readonly string[]> | undefined;
			// the items that carry the Go and that a run will not build, as the Tracker read found them, or why it could not; absent with no Tracker read, and when there are none
			readonly notBuilding?: NotBuildingRead | undefined;
	  }
	// what the page says in their place
	| { readonly known: false; readonly empty: Html };

function listsOf(view: FactoryView, tracker: TrackerLists | undefined, opens: boolean): Lists {
	const on = running(view);
	const status = view.status;
	const last = tracker?.last ?? null;
	if (last !== null) {
		// a Feature claimed since the read is Building, not queued or waiting
		const building = new Set(on ? buildViews(view).map((b) => b.build.feature) : []);
		// the run knows which Tickets wait; the Tracker lists only Features
		const tickets = on
			? (status?.waitingOnYou?.items ?? []).filter((i) => i.kind === 'ticket')
			: [];
		return {
			known: true,
			queue: last.queue.filter((q) => !building.has(q.id)),
			waitingOnYou: {
				items: [...last.waiting.filter((w) => !building.has(w.id)), ...tickets],
				trackerCannotList: last.trackerCannotList
			},
			shelf: last.shelf,
			person: last.person,
			at: last.at,
			opens,
			taken: last.taken,
			blocking: last.blocking,
			notBuilding: last.notBuilding
		};
	}
	if (on) {
		return {
			known: true,
			queue: status?.queue,
			waitingOnYou: status?.waitingOnYou,
			shelf: undefined,
			person: undefined,
			at: status?.refreshedAt,
			opens,
			taken: undefined,
			blocking: undefined
		};
	}
	if (tracker === undefined) return { known: false, empty: OFF };
	return {
		known: false,
		empty:
			tracker.fault === null
				? html`<p class="empty">reading the Tracker</p>`
				: html`<p class="empty" title="${escape(tracker.fault.why)}">could not read the Tracker: ${escape(offlineWords(tracker.fault.why))}</p>`
	};
}

// The titles of the Features' pull requests, which Nightjar sets to the Feature's: the one name the page has for a Feature that merged after its run left the recent events, as the Tracker no longer lists it
function pullTitlesOf(code: PullsView | undefined): Map<string, string> {
	const titles = new Map<string, string>();
	for (const p of [...(code?.cache?.open ?? []), ...Object.values(code?.cache?.settled ?? {})])
		if (p.feature !== undefined && p.title !== undefined && p.title !== '')
			titles.set(p.feature, p.title);
	return titles;
}

// Each Feature's title as the page knows it: from .factory/ and the Tracker's last read, else from its pull request.
function featureTitles(
	view: FactoryView,
	listed: Upcoming | null,
	code: PullsView | undefined
): Map<string, string> {
	const titles = pullTitlesOf(code);
	for (const [id, title] of titlesOf(view, listed)) titles.set(id, title);
	return titles;
}

// The kind of Tracker the repo's factory.json names; undefined for a repo whose config cannot be read.
function trackerType(root: string): Config['tracker']['type'] | undefined {
	try {
		return loadConfig(root).tracker.type;
	} catch {
		return undefined;
	}
}

// The accounts the run uses, each by what it is: the Tracker account it builds as and the Claude account its Sessions bill, or on a Login pool, whose Sessions may each bill another, its logins by their entries. One that is not in the file, as in one from an older Nightjar, is left out.
function accountsHtml(root: string, { status, pool }: FactoryView): Html {
	const name = status?.trackerAccount?.name ?? '';
	const claude = status?.claudeAccount;
	const billed =
		pool === undefined
			? claude === undefined
				? []
				: [`Claude: ${claudeAccountWords(claude)}`]
			: [`Claude: Login pool (${pool.map((login) => login.name).join(', ')})`];
	const words = [...(name === '' ? [] : [trackerAccountWords(trackerType(root), name)]), ...billed];
	return joinHtml(words.map((w) => html` <span class="account">${escape(w)}</span>`));
}

function header(
	root: string,
	repo: string,
	view: FactoryView,
	tracker: TrackerLists | undefined,
	code: PullsView | undefined,
	now: Date,
	links: Links
): Html {
	const doing = view.status?.doing;
	const after = pollAfter(view, (id) => namedId(id, links));
	const pause = pauseOf(view);
	const held = heldBy(view);
	const poll =
		after !== null
			? html` <span>next poll after ${escape(after)}</span>`
			: doing?.kind === 'idle' && running(view)
				? html` <span>next poll in <time data-until="${escape(doing.nextPollAt)}" data-whole></time></span>`
				: pause !== null && running(view) && held === null
					? html` <span class="pausewhy">${escape(pause.why)}</span>${pause.until === null ? html`` : html` <span>until <time datetime="${escape(pause.until)}">${escape(localTime(new Date(pause.until), now))}</time></span>`}`
					: html``;
	return html`<header><h1>${VIEW_HEADS}</h1> <span class="repo">${escape(repo)}</span> <span class="state"${held === null ? '' : ' data-yours'}>${runState(view)}</span>${poll}${accountsHtml(root, view)}<span class="reads">${trackerRead(tracker)}${pullsRead(code)}</span>${HOW_BUTTONS}</header>${heldHtml(held, held === 'dailyLimit' ? alsoPaused(view, now) : '')}`;
}

// What holds a run until the person acts: off or stopped builds nothing until they start it, and a Pause on the Daily limit starts nothing new before tomorrow unless they raise it. A Pause on a Usage limit or a Rate limit goes on by itself, so it is not theirs.
type Held = 'off' | 'stopped' | 'dailyLimit';

function heldBy(view: FactoryView): Held | null {
	const state = runState(view);
	if (state === 'off' || state === 'stopped') return state;
	const status = view.status;
	return state === 'paused' &&
		status !== null &&
		status.spentTodayUsd >= status.dailyUsd &&
		!pausedPastToday(view, status.at)
		? 'dailyLimit'
		: null;
}

// Whether a Pause on another limit than the Daily one, the run's own or the Claude login's, outlasts the day of `at`: its notice then says when the run goes on, and "before tomorrow" beside it would name an earlier time that is not true
const pausedPastToday = (view: FactoryView, at: string): boolean =>
	[pauseOf(view), loginPauseOfView(view)].some((pause) => {
		if (pause === null || pause.limit === 'daily' || pause.limit == null) return false;
		const until = new Date(pause.until ?? '');
		const day = new Date(at);
		return until > day && until.toDateString() !== day.toDateString();
	});

// How to start a run that is off or stopped
const startIt = () => html`In this repo, run ${copyable('nightjar --watch')}`;

// Why no new build starts now: held until the person acts, or a Pause that ends by itself; null while a run takes the Queue
type Halt = Held | 'paused' | null;
const haltOf = (view: FactoryView): Halt =>
	heldBy(view) ?? (runState(view) === 'paused' ? 'paused' : null);

// What else a run Paused on the Daily limit says, after it in the same notice, so a Pause stands in one place: another limit that is reached too, and the work the Pause cut off
function alsoPaused(view: FactoryView, now: Date): string {
	const own = pauseOf(view);
	const others = [own, loginPauseOfView(view)].flatMap((p) =>
		p === null || p.limit === 'daily'
			? []
			: p.limit == null
				? // a Pause that is no limit's, or an older file's, says why in its run's words
					p.why === ''
					? []
					: [/[.!?]$/.test(p.why) ? p.why : `${p.why}.`]
				: [
						alsoWords(
							{
								limit: p.limit,
								window: p.window ?? null,
								fill: p.fill ?? null,
								reset: p.reset ?? null,
								...(p.logins == null ? {} : { logins: p.logins }),
								work: null
							},
							now
						)
					]
	);
	return [...new Set(others), ...(own?.work == null ? [] : [workWords(own.work)])].join(' ');
}

// The run header's line for a run held until the person acts, in Waiting on you's amber and diamond, with what they do to start it again; nothing for a run that goes on by itself
function heldHtml(held: Held | null, also: string): Html {
	if (held === null) return html``;
	const start = startIt();
	const said =
		held === 'off'
			? html`<b>Nightjar is off, so nothing is built until you start it.</b> ${start}`
			: held === 'stopped'
				? html`<b>Nightjar stopped, so nothing is built until you start it again.</b> ${start}`
				: html`<b>Paused on your Daily limit, so no new build starts before tomorrow.</b> To spend more today, raise the Daily limit in <a href="${settingPath('dailyUsd')}">Settings</a>; the run then goes on by itself.${also === '' ? '' : ` ${escape(also)}`}`;
	return html`<p class="held"><i class="held-mark" aria-hidden="true"></i><span>${said}</span></p>`;
}

// The items with the Go that a run will not build, as Today's Not building group lists them; none where they are not read
const notBuildingOf = (lists: Lists): readonly NotBuilding[] =>
	lists.known && lists.notBuilding !== undefined && 'items' in lists.notBuilding
		? lists.notBuilding.items
		: [];

// What that list leaves out, in words: all of it, where the read failed, or the items a Tracker cannot list; null where it is whole. Today and the factory both say it, so neither shows such a list as an empty one.
function notBuildingGap(lists: Lists): string | null {
	const read = lists.known ? lists.notBuilding : undefined;
	if (read === undefined) return null;
	if ('unread' in read)
		return `Could not read which items with the Go will not build: ${read.unread}`;
	return read.cannotSee
		? 'This Tracker cannot list the items that carry the Go and are not assigned to you, so none of those is named here.'
		: null;
}

// What the wall and Your move read of the lists
const askedOf = (lists: Lists) => ({
	known: lists.known,
	notBuilding: notBuildingOf(lists),
	gap: notBuildingGap(lists)
});

// What is the person's move (src/ui-wall.ts), one count for the run header, the tab's title, Today's first band and the factory. Not known (a hyphen) while the page has read nothing of what waits and holds none of it.
const yourMoveCount = (all: Features, lists: Lists): number | undefined =>
	yourMoveOf(all, askedOf(lists)).count;

// The anchor of Today's Building band, which the run header links to
const BUILDING_BAND = 'today-building';
// and of its Done band, which stands under them all
const DONE_BAND = 'today-done';

function cards(view: FactoryView, all: Features, lists: Lists): Html {
	const status = view.status;
	// at or past the daily limit (the run's own rule, `dayOver`), the stat takes the amber of Waiting on you with a mark of its own shape before the words, never before the money, where a plus reads as a sum (Laws of UX: Law of Prägnanz), and says "over" or "at" the Daily limit; the pause itself is the header's to say
	const limit = status !== null && status.spentTodayUsd >= status.dailyUsd;
	const spent =
		status === null
			? html`no spend recorded`
			: limit
				? html`<b>${escape(dollars(status.spentTodayUsd))}</b>, <i class="over-mark" aria-hidden="true"></i>${status.spentTodayUsd > status.dailyUsd ? 'over' : 'at'} the Daily limit of ${escape(dollars(status.dailyUsd))}`
				: html`${escape(dollars(status.spentTodayUsd))} of ${escape(dollars(status.dailyUsd))}`;
	const yours = yourMoveOf(all, askedOf(lists));
	const moves = yours.count;
	// where it differs from the Waiting on you Mat's count, what the count is made of, in words, a title and the line a screen reader reads
	const pulls = yours.pulls.length;
	const unbuilt = yours.unbuilt.length;
	const made =
		moves !== undefined && pulls + unbuilt > 0
			? [
					`${String(all.waiting.length)} waiting`,
					...(pulls === 0
						? []
						: [`${String(pulls)} ${pulls === 1 ? 'pull request' : 'pull requests'}`]),
					...(unbuilt === 0 ? [] : [`${String(unbuilt)} not building`])
				].join(', ')
			: null;
	const move =
		made === null
			? html`<div class="stat moves"><span>your move</span> <b data-moves="${moves ?? 0}">${moves === undefined ? '-' : moves}</b></div>`
			: html`<div class="stat moves" title="${escape(`Your move ${String(moves ?? 0)}: ${made}`)}"><span>your move</span> <b data-moves="${moves ?? 0}">${moves ?? 0}</b> <span class="mix" data-mix><span aria-hidden="true">·</span><span class="sr">, made of</span> ${escape(made)}</span></div>`;
	// on Today, where the sidebar and the first band say that count already, what builds now stands in its place (src/styles/header.css), linked to its band, which a long Your move pushes below the window
	const building = running(view) ? all.building.length : 0;
	const now = html`<div class="stat building-now"><a class="open" href="#${BUILDING_BAND}" data-to="${BUILDING_BAND}">building now</a> <b>${building}</b></div><div class="stat building-now"><a class="open" href="#${DONE_BAND}" data-to="${DONE_BAND}"><span>done <span data-since>today</span></span></a> <b data-done-total></b></div>`;
	return html`<section id="cards"><div class="stat${limit ? ' limit' : ''}"><span>spent today</span> ${spent}</div><div class="stat"><span>Tickets built today</span> <b>${view.builtToday}</b></div>${move}${now}</section>`;
}

// What the Table can be filtered to, in the Build words (Draft opened, Failed, Handed back); the page script reads the keys from here. A key is the name of the Build state it filters to, and a row is held to its own Last Build (`data-lstate`) so the filter and the word beside the row agree.
const OUTCOMES = [
	['any', 'Any'],
	['draftOpened', 'Draft opened'],
	['failed', 'Failed'],
	['handedBack', 'Handed back']
] as const;

// The last seven local days, which the Overview opens with. A count of Features is a link to the Table's outcome filter; the dollars are not, as no Feature is one.
// The filter shows the Table's rows whose latest Build (their Last Build word) has that outcome, of any date, not the week's, so each link says so rather than promise the same number.
function week(view: FactoryView): Html {
	const w = view.week ?? NO_WEEK;
	const count = (n: number, pick: (typeof OUTCOMES)[number][0], what: Html, shows: Html) =>
		html`<li><a class="count" href="#panels" data-goto="${pick}"><b>${n}</b> ${n === 1 ? 'Feature' : 'Features'} ${what}<span class="sr">, show ${shows} in the Table</span></a></li>`;
	return joinHtml([
		html`<section id="week"><h2 title="Features counted from their Logbooks, dollars from what each Session cost, by local day. A count opens the Table filtered by the same Build word, read from the latest Build of each Feature, of any day.">Last seven days</h2><ul class="week">`,
		count(
			w.completed,
			'draftOpened',
			html`opened a draft`,
			html`every Feature whose latest Build opened a draft, from any day`
		),
		count(
			w.failed,
			'failed',
			html`failed`,
			html`every Feature whose latest Build failed, from any day`
		),
		count(
			w.handed,
			'handedBack',
			html`handed back`,
			html`every Feature whose latest Build was handed back, from any day`
		),
		html`<li><b>${escape(dollars(w.spentUsd))}</b> spent</li></ul></section>`
	]);
}

// One Standing on the Overview: its word and its count pill, the same as its Mat's
const overviewSection = (s: Standing, count: number | null, body: Html, more: Html | '' = '') =>
	html`<section id="${s}" data-list="${escape(STANDING_WORDS[s])}"><h2>${escape(STANDING_WORDS[s])}${count === null ? html`` : html` <i class="tally">${count}</i>`}${more}</h2>${body}</section>`;

// `end`, what a row says last (its facts, its pull request), stays together at the row's end, and moves under the title as one where the line is short
const overviewItem = (card: FeatureCard, links: Links, rest: Html | '' = '', end: Html | '' = '') =>
	html`<li>${card.id === '' ? html`` : idHtml(card.id, links)} ${titleHtml(card, links)}${rest}${card.lastBuild === undefined ? html`` : html` ${lastBuildHtml(card, links, 'span')}`}${end === '' ? html`` : html` <span class="end">${end}</span>`}</li>`;

function overviewQueue(all: Features, lists: Lists, links: Links): Html {
	let body: Html;
	if (!lists.known) body = lists.empty;
	else if (all.queue === undefined) body = html`<p class="empty">not read yet</p>`;
	else if (all.queue.length === 0) body = emptyQueue(links);
	else
		body = html`<ul>${joinHtml(all.queue.map((q) => overviewItem(q, links, notesText(q))))}</ul>`;
	const refreshed =
		lists.known && lists.at !== undefined
			? html` <small>refreshed ${escape(clock(lists.at))}</small>`
			: html``;
	return overviewSection('queue', all.queue?.length ?? null, body, refreshed);
}

// Where a build stands, in words: `Ticket #3 (2 of 3), build, round 1 of 2`. The Ticket leads by its id, as every list names it, and its place among the Feature's Tickets follows in brackets, so the place never reads as an id.
function stepLine(doing: Building, links: Links): Html {
	const tickets = doing.tickets ?? [];
	const at = tickets.findIndex((t) => t.id === doing.ticket);
	const where =
		at < 0
			? html``
			: html`Ticket ${escape(ticketId(tickets[at]?.id ?? '', doing.feature, links))} (${at + 1} of ${tickets.length}), `;
	// a Step of one round says no round
	const round =
		doing.round === null || doing.rounds === null || (doing.step === 'step' && doing.rounds === 1)
			? html``
			: html`, round ${doing.round} of ${doing.rounds}`;
	const again = doing.retry === undefined ? '' : html`, ${escape(retryText(doing.retry))}`;
	return html`${where}${stepWord(doing)}${round}${again}`;
}

// A step by its words; a Step's round by the Step's name where the status file gives it (`Step changelog`)
const stepWord = (doing: Building): Html =>
	doing.step === 'step'
		? html`Step${doing.stepName === undefined ? '' : html` ${escape(doing.stepName)}`}`
		: escape(stepText(doing.step));

// The same on a card, in parts, so a Ticket never reads as a step of the build: `ticket` names which Ticket (`Ticket #3 (2 of 3)`), or is empty while no Ticket is in hand; `now` is what is done to it, or what the build does without one (`fix round 1 of 3`, `Review`). A Ticket's first build round says nothing more, as building it is what its card already says.
function stepParts(doing: Building, links: Links): { readonly ticket: Html; readonly now: Html } {
	const tickets = doing.tickets ?? [];
	const at = tickets.findIndex((t) => t.id === doing.ticket);
	const plain =
		doing.step === 'build' &&
		(doing.round === null || doing.round === 1) &&
		doing.retry === undefined;
	// a Step of one round, or a Ticket's first build round, says no round
	const round =
		doing.round === null ||
		doing.rounds === null ||
		(doing.step === 'build' && doing.round === 1) ||
		(doing.step === 'step' && doing.rounds === 1)
			? html``
			: html`, round ${doing.round} of ${doing.rounds}`;
	const again = doing.retry === undefined ? '' : html`, ${escape(retryText(doing.retry))}`;
	const said = stepText(doing.step);
	// a step that is itself a round counts it in its own name: `Review round 2 of 2`, never `Review round, round 2 of 2`
	const now =
		doing.step !== 'step' && said.endsWith(' round') && round !== ''
			? html`${escape(said)} ${doing.round ?? ''} of ${doing.rounds ?? ''}${again}`
			: html`${stepWord(doing)}${round}${again}`;
	if (at < 0) return { ticket: html``, now };
	return {
		ticket: html`Ticket ${escape(ticketId(tickets[at]?.id ?? '', doing.feature, links))} (${at + 1} of ${tickets.length})`,
		now: plain ? html`` : now
	};
}

// A paused run lets the Sessions it has finish; their panels say so.
const finishingText = (paused: boolean) => (paused ? 'Finishing: ' : '');

// What a Ticket's line says of it: its state, and for one that waits, why; only one left for a person says it needs one.
function ticketState(t: TicketProgress): Html {
	if (t.state !== 'waiting') return html`${t.state}`;
	if (needsAPerson(t)) return html`needs a person: ${escape(t.why ?? '')}`;
	return escape(t.why ?? 'not started');
}

// One `<li>` per Ticket, in order, led by the egg the card draws for it, with its state and why.
function ticketItems(tickets: readonly TicketProgress[], feature: string, links: Links): Html {
	return joinHtml(
		tickets.map((t) => {
			const egg = eggOf(t);
			return html`<li class="${egg}"><i class="egg ${egg}"></i>${ticketIdHtml(t.id, feature, links)} ${escape(t.title)} <small>${ticketState(t)}</small></li>`;
		})
	);
}

// `cards` are the Building Mat's cards, so each busy Slot's Feature names its latest Build as the Overview's other rows do
function current(view: FactoryView, links: Links, cards: readonly FeatureCard[] = []): Html {
	const builds = running(view) ? buildViews(view) : [];
	const paused = pauseOf(view) !== null;
	// one block per busy Slot, oldest first, each with the end of its own Session's Transcript
	const one = ({ build: doing, tail, costUsd }: BuildView) => {
		const progress = ticketItems(doing.tickets ?? [], doing.feature, links);
		const lines = joinHtml(
			tail.map(escape),
			html`
`
		);
		const card = cards.find((c) => c.id === doing.feature);
		const last =
			card?.lastBuild === undefined ? html`` : html` ${lastBuildHtml(card, links, 'span')}`;
		return joinHtml([
			html`<p>${idHtml(doing.feature, links)}${doing.title === undefined ? html`` : html` ${escape(doing.title)}`}${last} <small><time data-since="${escape(featureStart(doing))}"></time> ${escape(dollars(costUsd))}</small></p>`,
			html`<p>${finishingText(paused)}${stepLine(doing, links)}${doing.login === undefined ? html`` : html`, on the login ${escape(doing.login)}`}</p>`,
			progress === '' ? html`` : html`<ul>${progress}</ul>`,
			lines === '' ? html`` : html`<pre>${lines}</pre>`
		]);
	};
	const body =
		builds.length === 0
			? html`<p class="empty">nothing is being built</p>`
			: joinHtml(builds.map(one));
	return html`<section id="current"><h2>Building</h2>${body}</section>`;
}

// A reason, after a comma; nothing without one
const andWhy = (back: HandBack | undefined) =>
	back === undefined ? html`` : html`, ${escape(back.why)}`;

// What a waiting Feature says of itself with its reason after `join`. A Stranded Feature's sentence ends in a full stop, so its reason follows as a sentence of its own.
const waitingSaid = (card: WaitingCard, join: string) =>
	card.handBack === undefined
		? // its Last Build's word, beside it, says so already
			card.why === LAST_FAILED && card.lastBuild !== undefined
			? ''
			: card.why
		: card.answer?.stranded === undefined
			? `${card.why}${join}${card.handBack.why}`
			: `${card.why} Last recorded: ${card.handBack.why}`;

// Each Feature that waits, with why, and each of its Tickets that waits, with why Nightjar handed it back
function overviewWaiting(all: Features, lists: Lists, links: Links): Html {
	const ticket = (t: WaitingTicket, feature: string) =>
		html`<li>${ticketIdHtml(t.id, feature, links)} ${escape(t.title)}: ${escape(t.why)}${andWhy(t.handBack)}</li>`;
	const item = (c: WaitingCard) =>
		joinHtml([
			overviewItem(
				c,
				links,
				html`${waitingSaid(c, ', ') === '' ? '' : ': '}${escape(waitingSaid(c, ', '))}${notesText(c)}`
			),
			joinHtml(c.waitingTickets.map((t) => ticket(t, c.id)))
		]);
	const items = joinHtml(all.waiting.map(item));
	let note: Html | '' = '';
	if (!lists.known) note = lists.empty;
	else if (!all.waitingRead) note = html`<p class="empty">not read yet</p>`;
	else if (all.trackerCannotList) note = html`<p class="empty">not available from this Tracker</p>`;
	else if (items === '') note = html`<p class="empty">nothing</p>`;
	return overviewSection(
		'waiting',
		waitingTally(all, lists),
		// those that wait in Pull request are counted there, so the head's number is explained as the Board's Mat explains it
		html`${handedInPull(all)}${note}${items === '' ? html`` : html`<ul>${items}</ul>`}`
	);
}

function overviewShelf(all: Features, lists: Lists, links: Links): Html {
	const li = (c: ShelfCard) => {
		const note = shelfNote(c) === '' ? html`` : html` <small>${shelfNote(c)}</small>`;
		return overviewItem(c, links, html`${note}${notesText(c)}${earlierHtml(c)}`);
	};
	const items = joinHtml((all.shelf ?? []).map(li));
	const body = shelfEmpty(all, lists) ?? html`<ul>${items}</ul>${shelfMore(all, lists, links)}`;
	return overviewSection('shelf', shelfTally(all, lists), body);
}

// What a Pull request card says of its pull request, in plain words: what the Code host said of it, or that the page cannot tell
function pullSaid(c: PullCard): string {
	if (c.unsure !== undefined) return c.unsure;
	const words = pullBits(c.open).map((b) => b.text);
	return words.join(', ');
}

function overviewMerged(all: Features, links: Links): Html {
	const { merged } = all;
	const li = (c: MergedCard) =>
		overviewItem(
			c,
			links,
			'',
			html`<small>merged ${stampHtml(c.at)}</small> ${pullLinkHtml(c.url, html`pull request`)}`
		);
	const body =
		typeof merged === 'string' || merged.length === 0
			? mergedBody(all, links)
			: html`<ul>${joinHtml(merged.map(li))}</ul>`;
	// its count is a window's, so the heading names it, as every figure on the Overview does
	return overviewSection('merged', mergedTally(all), body, html` <small>last 7 days</small>`);
}

function overviewPull(all: Features, links: Links): Html {
	const li = (c: PullCard) => {
		// its cost in Muted, then each fact of its pull request by its mark, worst first, as the Table and the Board draw them; draft or published is left to the link, which says it
		const facts =
			c.unsure === undefined
				? pullBits(c.open, true, c.conflictWork)
						.filter((b) => b.kind !== undefined)
						.map((b) => b.html)
				: [html`<small>${escape(c.unsure)}</small>`];
		const cost =
			c.done === undefined ? [] : [html`<small>${escape(dollars(c.done.costUsd))}</small>`];
		const said = joinHtml([...cost, ...facts], html` `);
		return overviewItem(
			c,
			links,
			notesText(c),
			html`${said === '' ? html`` : html`${said} `}${pullCardLink(c)}`
		);
	};
	// those to fix first, and the head counts each fact by its mark
	const tally = pullTally(all.pull);
	const body =
		all.pull.length === 0
			? html`<p class="empty">none</p>`
			: html`<ul>${joinHtml(byHealth(all.pull).map(li))}</ul>`;
	return overviewSection(
		'pull',
		all.pull.length,
		body,
		tally === '' ? '' : html`<span class="gt">${tally}</span>`
	);
}

// A link to a pull request, a draft unless `text` says otherwise; a url that is not http stays text
// `plain`: an underlined link in its line, not a box, where the row's main action is another or nothing on the row asks to be pressed
const pullLinkHtml = (url: string, text: Html = html`draft pull request`, plain = false) =>
	safeUrl(url)
		? html`<a class="act ext${plain ? ' plain' : ''}" href="${escape(url)}" ${EXTERNAL} data-place="pull">${text}</a>`
		: escape(url);

// A pull request by its number, the last of its url; "open it" where the url ends in none
const pullNumberHtml = (url: string): Html => {
	const n = /\/(\d+)\/?$/.exec(url)?.[1];
	return n === undefined ? html`open it` : html`<span class="sr">pull request </span>#${escape(n)}`;
};

// What a Pull request card says it is asked: a person who asked for changes waits for the Go
const CHANGES_REQUESTED = 'changes requested: give the Go';

// The facts of an open pull request, each as its markup and in plain words (`short`, the Table's, names changes asked for without the step, which its tooltip keeps), what stands in the way first: a conflict, red Pull checks, changes asked for, Pull checks running, green ones, then draft or published. Each fact has a mark of its own shape as well as its hue (factMark), so no hue alone tells them apart; the mark and the word of draft or published differ in shape as well as in hue
// `conflicts`: the Feature's Conflict work, which the conflict mark says in its tooltip; a Pull request row (the Board's and Done today's), the Overview and the Table give it
function pullBits(
	lines: PullLines | undefined,
	short = false,
	conflicts?: ConflictWork
): PullBit[] {
	if (lines === undefined) return [];
	const bits: PullBit[] = [];
	const fact = (kind: PullMark, text: string = PULL_FACT_WORDS[kind], tip?: string) =>
		bits.push({
			html: factChip(kind, text, tip),
			text,
			kind
		});
	if (lines.conflict === true)
		fact(
			'conflict',
			PULL_FACT_WORDS.conflict,
			conflicts === undefined ? undefined : conflictWorkWords(conflicts)
		);
	if (lines.checks === 'red') fact('red');
	if (lines.changes === true) fact('changes', short ? PULL_FACT_WORDS.changes : CHANGES_REQUESTED);
	if (lines.checks === 'running') fact('running');
	if (lines.checks === 'green') fact('green');
	if (lines.draft !== undefined) {
		const word = lines.draft ? 'draft' : 'published';
		const mark = html`<i class="prk ${word}"></i>`;
		bits.push({ html: html`<span class="kind">${mark}${word}</span>`, text: word });
	}
	return bits;
}

// Where an open pull request stands, worst first, so the Table lists those to fix before those that are ready: to fix (a conflict or red Pull checks), changes asked for, checks running, ready (green), then unknown
const PULL_HEALTH = ['fix', 'changes', 'running', 'ready', 'unknown'] as const;
type PullHealth = (typeof PULL_HEALTH)[number];
function pullHealth(lines: PullLines | undefined): PullHealth {
	if (lines === undefined) return 'unknown';
	if (lines.conflict === true || lines.checks === 'red') return 'fix';
	if (lines.changes === true) return 'changes';
	if (lines.checks === 'running') return 'running';
	if (lines.checks === 'green') return 'ready';
	return 'unknown';
}

// Pull request's cards, those to fix first, then changes asked for, running checks, green ones and unknown; the sort is stable, so each keeps the order it had
const byHealth = (cards: readonly PullCard[]) =>
	[...cards].sort(
		(a, b) => PULL_HEALTH.indexOf(pullHealth(a.open)) - PULL_HEALTH.indexOf(pullHealth(b.open))
	);

// How many of Pull request's cards have each fact, by its mark, worst first: "1 conflict", or, `brief`, the Board's narrow Mat, the mark and the number with the words for a screen reader and a tooltip
function pullTally(cards: readonly PullCard[], brief = false): Html {
	return joinHtml(
		PULL_MARKS.flatMap((kind) => {
			const n = cards.filter(
				(c) => c.unsure === undefined && pullBits(c.open).some((b) => b.kind === kind)
			).length;
			if (n === 0) return [];
			const words = `${String(n)} ${PULL_FACT_WORDS[kind]}`;
			return [
				brief
					? html`<span class="pf ${PULL_FACT_CLASS[kind]}" title="${escape(words)}">${factMark(kind)}<span aria-hidden="true">${n}</span><span class="sr">${escape(words)}</span></span>`
					: factChip(kind, words)
			];
		}),
		html` `
	);
}

interface PullBit {
	readonly html: Html;
	readonly text: string;
	readonly kind?: PullMark;
}

// A Pull request card's pull request link: a draft, unless the Code host says it was published
const pullCardLink = (card: PullCard) =>
	pullLinkHtml(
		card.url,
		card.open?.draft === false ? html`pull request` : html`draft pull request`
	);

// A draft pull request link, or the failure and why
const outcomeHtml = (event: Completed['event']) =>
	event.kind === 'pull' ? pullLinkHtml(event.url) : html`failed: ${escape(event.why)}`;

// how long the build took; null for an event with no start, or a start that does not read
function tookMs(event: Completed['event']): number | null {
	const took =
		event.startedAt === undefined ? NaN : Date.parse(event.at) - Date.parse(event.startedAt);
	return Number.isNaN(took) ? null : took;
}

type Building = Extract<Doing, { kind: 'building' }>;

// The last hand-back of a Feature (ticket null) or of a Ticket, which says why it waits and what to do.
// A waiting Feature's hand-back with the Cause the Logbook's latest Build recorded where the hand-back names none (a Status note from before Nightjar recorded one), or made from that Build where nothing else said why: so Today names the Cause the Fleet does. As it was where the Build Failed or was Handed back with no Cause, or ended otherwise.
function withLoggedCause(
	back: HandBack | undefined,
	view: FactoryView,
	feature: string
): HandBack | undefined {
	const b = view.latest?.get(feature);
	const cause =
		b !== undefined && (b.state === 'failed' || b.state === 'handedBack') && b.cause !== 'unknown'
			? b.cause
			: undefined;
	if (b === undefined || cause === undefined) return back;
	// the Hand-back steps the Logbook's latest Build recorded, which a hand-back that records none takes where they lead with its Cause
	const steps = (taken: Cause) =>
		b.handBackSteps !== undefined &&
		b.handBackSteps.length > 1 &&
		b.handBackSteps[0]?.cause === taken
			? { steps: b.handBackSteps }
			: {};
	if (back === undefined)
		return b.reason === null
			? undefined
			: {
					feature,
					ticket: null,
					why: b.reason,
					cause,
					...steps(cause),
					at: b.endedAt ?? b.startedAt ?? ''
				};
	const taken = (back.cause ?? 'unknown') === 'unknown' ? { ...back, cause } : back;
	return taken.steps === undefined ? { ...taken, ...steps(taken.cause ?? cause) } : taken;
}

function lastHandBack(
	view: FactoryView,
	feature: string,
	ticket: string | null
): HandBack | undefined {
	const same = (h: HandBack) =>
		ticket === null ? h.ticket === null && h.feature === feature : h.ticket === ticket;
	return view.status?.handedBack?.findLast(same);
}

// A Ticket that waits on a person, with why Nightjar handed it back when it did
interface WaitingTicket extends WaitingItem {
	readonly handBack?: HandBack;
}

// A Blocking Feature a card names ("Waits on Feature #471"): its id, and how `#471` opens when the Feature is on the page, in its drawer, which also reads the Feature's spec and Tickets from the Tracker when `read`; left out, it links to the Feature on the Tracker.
interface WaitsOn {
	readonly id: string;
	readonly drawer?: { readonly read: boolean };
}

// A Feature as a view draws it; every view reads this one list.
interface FeatureCard {
	readonly id: string;
	readonly title?: string;
	// the Blocking Features it waits on, which a Shelf, Queue, Waiting on you or Pull request card names; never on a Building or Merged card
	readonly waits?: readonly WaitsOn[];
	// the Tickets that wait on a person, with why
	readonly waitingTickets: readonly WaitingTicket[];
	// Tickets built of the Feature's Tickets; null when there is no count to show
	readonly progress: Progress | null;
	// what its latest pull request's Conflict fixes came to; absent when none ran
	readonly conflictWork?: ConflictWork;
	// its title opens the drawer with the Feature's spec and Tickets, read from the Tracker, when the page reads the Tracker; without it the drawer holds only what the page knows
	readonly opens?: true;
	// the Feature's finished runs, on a card whose Standing is not the one a run left it in
	readonly earlier?: Earlier;
	// its open pull request, whose branch holds Tickets the Tracker still shows open
	readonly pull?: FeaturePull;
	// what the Code host says of its open pull request, on a Queue card or a Waiting on you card, as a Pull request card says it
	readonly pullState?: PullState;
	// how each stage of its own build went: the one in flight, or the run its card shows
	readonly stages?: readonly BuildStage[];
	// how each stage went on its last run, when the Preflight stopped that run: it left no pull request or failure to read them from
	readonly stoppedStages?: readonly BuildStage[];
	// its Standing and the facts the card shows with it
	readonly answer?: StandingAnswer;
	// it waits for its next try after a passing fault, which Nightjar makes on its own (docs/adr/0038): the fault, the try that comes and when. Only a Feature in the Queue has it; it is not in Your move.
	readonly retry?: Retrying;
	// its latest Build in the Home repo, as the Fleet reads it: which one and how it stands. Absent for a Feature with no Build.
	readonly lastBuild?: LastBuild;
}

// A Feature's latest Build as a card names it: its place among the Feature's Builds (the Logbook's anchor) and its state
interface LastBuild {
	readonly nth: number;
	readonly state: BuildState;
}

// The latest Build of each Feature among a repo's Builds: the one with the highest number
function lastBuildsOf(builds: readonly Build[]): ReadonlyMap<string, LastBuild> {
	const latest = new Map<string, LastBuild>();
	for (const b of builds) {
		const held = latest.get(b.feature);
		if (held === undefined || b.nth > held.nth)
			latest.set(b.feature, { nth: b.nth, state: b.state });
	}
	return latest;
}

// Every card of `all` marked with its Feature's latest Build, so each view says it the same way; a Feature with no Build keeps its card as it is
function withLastBuilds(all: Features, latest: ReadonlyMap<string, LastBuild>): Features {
	if (latest.size === 0) return all;
	const mark = <C extends FeatureCard>(card: C): C => {
		const lastBuild = latest.get(card.id);
		return lastBuild === undefined ? card : { ...card, lastBuild };
	};
	return {
		...all,
		building: all.building.map(mark),
		waiting: all.waiting.map(mark),
		pull: all.pull.map(mark),
		merged: typeof all.merged === 'string' ? all.merged : all.merged.map(mark),
		queue: all.queue?.map(mark),
		shelf: all.shelf?.map(mark)
	};
}

// What a card says of its Feature's latest Build: "Last Build", its mark and its state's word, the mark and word one link to that Build in the Feature's Logbook, as the Fleet's run of marks links. As a `span` (the Table's cell, the Overview's row) it leaves the label to a screen reader, for there is little room. Nothing for a Feature with no Build, or no id to open.
function lastBuildHtml(card: FeatureCard, links: Links, tag: 'p' | 'span' = 'p'): Html {
	const b = card.lastBuild;
	if (b === undefined || card.id === '') return html``;
	const title = escape(`Open the Logbook at the ${ordinal(b.nth)} Build`);
	const link = html`<a class="lb" href="${featureHref(card.id, undefined, links.from)}#${buildAnchor(b.nth)}" title="${title}"><i class="bmark" data-bstate="${b.state}" aria-hidden="true"></i>${BUILD_STATE_WORDS[b.state]}</a>`;
	return tag === 'p'
		? html`<p class="meta lastbuild">Last Build ${link}</p>`
		: html`<span class="lastbuild"><span class="sr">Last Build: </span>${link}</span>`;
}
// how many finished runs a Feature had in status.json's recent events, and the latest of them
interface Earlier {
	readonly runs: number;
	readonly done: Completed;
	// what the latest run built, when the Feature's Ticket count is known
	readonly progress: Progress | null;
}

// The earlier runs of a Feature on its active card, linking the latest one's pull request
function earlierHtml(card: FeatureCard): Html {
	const e = card.earlier;
	if (e === undefined) return html``;
	const count = html`${e.runs} earlier ${e.runs === 1 ? 'run' : 'runs'}`;
	const { event } = e.done;
	const latest =
		event.kind === 'pull'
			? html`, the latest: ${outcomeHtml(event)}`
			: html`, the latest failed${e.progress === null ? '' : html` (${escape(progressText(e.progress))})`}`;
	return html`<p class="meta runs" title="counted from the recent events only">${count}${latest}</p>`;
}
interface QueuedCard extends FeatureCard {
	readonly state: 'queue';
	// null when the count could not be read; undefined when the Tracker cannot count
	readonly ticketCounts: TicketCounts | null | undefined;
	// null when there is nothing to estimate from
	readonly estimateMs: number | null;
	// its place among the Features that stand in the Queue, from 1, in the Tracker's order
	readonly place?: number;
}

// An open Feature of the person's with no Signal: work they could give the Go
interface ShelfCard extends FeatureCard {
	readonly state: 'shelf';
	// a lone issue is built as itself; `none` is a Feature with no Tickets that the Tracker would not build alone
	readonly tickets: 'lone' | 'none' | 'some';
	// when it was last updated, as an ISO date
	readonly updated: string;
}

const estimateHtml = (ms: number | null) =>
	ms === null ? html`` : html`<time class="est">${escape(elapsed(ms))}</time> <small>est.</small>`;

// An estimate in the Table's Time column: a "~" and Muted text say it, so its figure ends on the column's right edge with the run times (Laws of UX: Aesthetic-Usability Effect); its tooltip and a screen reader say "estimated"
const tableEstimateHtml = (ms: number | null) =>
	ms === null
		? html``
		: html`<time class="est" title="estimated"><span aria-hidden="true">~</span>${escape(elapsed(ms))}</time><span class="sr">, estimated</span>`;
interface BuildingCard extends FeatureCard {
	readonly state: 'building';
	readonly doing: Building;
	// the end of the build's own Session's Transcript, and its cost
	readonly tail: readonly string[];
	readonly costUsd: number;
	readonly cost?: BuildCost;
	// the run is paused and this Session runs on to its end
	readonly finishing: boolean;
	// how each Step of its Workflow last ended on each Ticket
	readonly stepsEnded?: readonly StepEnded[];
}
interface Progress {
	readonly built: number;
	readonly total: number;
	// what the bar counts, after `k of N`: built now, or built in a past run
	readonly counts: string;
}
// the Tickets built as things stand
const BUILT_NOW = 'built now';

// The Tickets built of a Feature: those the Tracker shows closed, and those its open pull request's branch built, which stay open until it merges.
const builtOf = (counts: TicketCounts, pull: FeaturePull | undefined, label: string): Progress => ({
	built: Math.min(counts.closed + (pull?.built.length ?? 0), counts.total),
	total: counts.total,
	counts: label
});

// A link to the Feature's open pull request, which holds what was built so far; nothing without one
function pullHtml(card: FeatureCard): Html {
	const state = pullStateHtml(card.pullState);
	const facts = state === '' ? html`` : html`<p class="meta facts">${state}</p>`;
	const pull = card.pull;
	if (pull === undefined) return facts;
	const text = html`pull request #${pull.id}`;
	const link = safeUrl(pull.url)
		? html`<a class="ext" href="${escape(pull.url)}" ${EXTERNAL}>${text}</a>`
		: text;
	const n = pull.built.length;
	return html`<p class="meta pull">${n} ${n === 1 ? 'Ticket' : 'Tickets'} built on ${link}</p>${facts}`;
}

// A pull request's facts on a card that is not a Pull request card, each by its mark as a Pull request card draws them, worst first, draft or published last; or that its state is not read yet, with the reason (which Code host, what it has not said) in the tooltip. Nothing for a card with no pull request.
function pullStateHtml(state: PullState | undefined): Html {
	if (state === undefined) return html``;
	if (state.unsure !== undefined)
		return html`<span class="unsure" title="${escape(state.unsure)}">${PULL_NOT_READ}</span>`;
	return joinHtml(
		pullBits(state.open, true).map((b) => b.html),
		html` `
	);
}

// The same, in plain words, for a row's tooltip and its filter text; empty with no pull request
function pullStateText(state: PullState | undefined): string {
	if (state === undefined) return '';
	if (state.unsure !== undefined) return PULL_NOT_READ;
	return pullBits(state.open, true)
		.map((b) => b.text)
		.join(', ');
}
// the Tickets a failed run's own sessions built
const BUILT_IN_RUN = 'built in this run';
// the Tickets a pull request's branch held when its run ended, earlier runs' among them
const BUILT_BY_RUN_END = 'built by the end of this run';

interface WaitingCard extends FeatureCard {
	readonly state: 'waiting';
	// needs info, needs a person, or LAST_FAILED for a Feature whose last build failed and that carries no Signal
	readonly why: string;
	// why Nightjar handed the Feature itself back, or why its build failed, and what to do; absent when nothing recorded it
	readonly handBack?: HandBack;
	// the failed run, while status.json's recent events hold it
	readonly done?: Completed;
	// the repo it builds in, as the Tracker's read says it; absent for one that names none, which builds in the Home repo
	readonly repo?: string;
	// what the person has done on a hand-back of several steps (`withSettled`)
	readonly settled?: Settled;
}
// The words on a Feature whose last build failed
const LAST_FAILED = 'last build failed';
// The words on a Stranded Feature (docs/adr/0024): the run that took it ended without an outcome. The next run takes it in, or the Go again sends it on.
const STRANDED = 'Stranded: the next run repairs it, or give the Go again.';

interface PullCard extends FeatureCard {
	readonly state: 'pull';
	readonly url: string;
	// when it opened; empty when neither the Code host nor a Logbook says
	readonly since: string;
	// what the Code host says of it; absent while the page knows it only from a Logbook
	readonly open?: PullLines;
	// the run that opened it or last pushed to it, while status.json's recent events hold it, and how many of those runs were the Feature's
	readonly done?: Completed;
	readonly runs?: number;
	// what the page lacks to tell its state, while it knows it only from a Logbook
	readonly unsure?: string;
	// the Waiting on you card it would have, for a Feature that carries needs info or needs a person (docs/adr/0039): its hand-back, which the card, Your move and the drawer say
	readonly back?: WaitingCard;
	// set where its Feature's latest Build Failed after the draft opened (a Feedback round, a Pull-check fix that ended without an outcome): the Cause its Logbook recorded and why, so Today puts it in Your move as the Fleet counts it
	readonly failed?: { readonly cause: Cause; readonly why: string | null };
}
// A pull request's state as a card shows it: what the Code host said of it while it is open, or `unsure` while the page knows it only from a Logbook
interface PullState {
	readonly open?: PullLines;
	readonly unsure?: string;
}
// What a Pull request card says of its open pull request. Each is absent when the Code host cannot say.
interface PullLines {
	// a draft, or published (by Nightjar or a person)
	readonly draft?: boolean;
	readonly checks?: OpenFact['checks'];
	readonly conflict?: boolean;
	// its head branch, where it conflicts
	readonly branch?: string;
	// a trusted reviewer asked for changes and nothing is answering them: the person gives the Go
	readonly changes?: boolean;
	// the read it came from, while its Pull checks are red, for the drawer to list what failed
	readonly failing?: OpenFact;
}

// A Feature whose pull request merged in the last 7 days
interface MergedCard extends FeatureCard {
	readonly state: 'merged';
	readonly url: string;
	// when it merged
	readonly at: string;
	// what all the Feature's Sessions took, where the ledger has them
	readonly total?: FeatureTotal;
}
// Every card, told apart by its `state`
type Card = QueuedCard | ShelfCard | BuildingCard | WaitingCard | PullCard | MergedCard;
type PullOf = NonNullable<StandingAnswer['pull']>;
// What a Pull request card says of its state, while the page knows a pull request only from a Logbook: what is missing
function pullUnsure(reader: PullsKnown['reader'] | undefined): string {
	switch (reader) {
		case 'unread':
			return 'state unknown: the Code host has not been read yet';
		case 'listOnly':
			return 'state unknown: this Code host lists pull requests but does not say which merged';
		case 'full':
			return 'state unknown: the Code host has not said what became of this pull request yet';
		default:
			return 'state unknown: this Code host does not list pull requests';
	}
}
// What Merged says while the page cannot tell a merged pull request from an open one
const MERGED_UNKNOWN = 'not available from this Code host';

// The page's word for each Standing, from the table the Status note and the pull request body share (docs/adr/0012)
export const STANDING_WORDS: Readonly<Record<Standing, string>> = {
	shelf: STATE_WORDS.shelf,
	queue: STATE_WORDS.queue,
	building: STATE_WORDS.building,
	waiting: STATE_WORDS.waiting,
	pull: 'Pull request',
	merged: STATE_WORDS.merged
};

// The Mats in the page's source, so Tab and a screen reader meet them in the columns' order, left to right. Stacked they are moved by CSS, what needs the person first (src/ui-style.ts).
const BOARD_ORDER: Standing[] = ['shelf', 'queue', 'building', 'waiting', 'pull', 'merged'];

// What needs the person first, as the stacked Board orders its Mats: the Overview's sections and the Table's rows go in this order
const PERSON_FIRST: readonly Standing[] = [
	'waiting',
	'building',
	'pull',
	'queue',
	'shelf',
	'merged'
];

// What a Feature waiting for its next try after a passing fault says, in the Board's Queue, the Table and Today's Building alike: its Cause's label, the fault's first line, and the try that comes with when it starts. As a countdown the browser counts when `marked`, else as the time of day.
function retryHtml(retry: Retrying, marked: boolean): Html {
	const first = offlineWords(retry.why);
	const line = first.length > CAUSE_MAX ? `${first.slice(0, CAUSE_MAX - 1).trimEnd()}…` : first;
	const reason = line === '' ? html`` : html`: ${escape(line)}`;
	const when = marked
		? html`in <time data-until="${escape(retry.until)}"></time>`
		: html`at ${escape(clock(retry.until))}`;
	return html`${escape(causeWords('passing').label)}${reason}; next try ${retry.attempt} of ${retry.of} ${when}`;
}

// What happened to a Feature's last build, beside its Standing: it failed, paused or a person stopped it; a Feature Nightjar retries says that instead of its failure. As text unless `html`, which marks a time up for the browser. `caused`: a card whose recorded Cause says why it stopped leaves out that it failed.
function notesOf(card: FeatureCard, marked = false, caused = false): Html[] {
	const a = card.answer;
	const retry = card.retry === undefined ? [] : [retryHtml(card.retry, marked)];
	if (a === undefined) return retry;
	const notes: Html[] = [...retry];
	// a card that says so in its label says it once
	const label = 'why' in card ? card.why : undefined;
	if (a.failed !== undefined && label !== LAST_FAILED && !caused && card.retry === undefined)
		notes.push(escape(LAST_FAILED));
	if (a.paused !== undefined) {
		const until = a.paused.until;
		const when =
			until === null ? '' : html` until ${marked ? stampHtml(until) : escape(untilText(until))}`;
		notes.push(html`Paused${when}`);
	}
	if (a.stopped === true) notes.push(html`Stopped by you`);
	// a closed pull request sent the Feature back to the Shelf
	if (a.standing === 'shelf' && a.pull?.state === 'closed') notes.push(html`pull request closed`);
	return notes;
}

// `caused`: the card's recorded Cause says why its last build stopped, so "last build failed" is not said beside it
const notesHtml = (card: FeatureCard, caused = false) => {
	const notes = notesOf(card, true, caused);
	return notes.length === 0
		? html``
		: html`<p class="meta notes">${joinHtml(notes, html` · `)}</p>`;
};

// The same notes in a line, after a comma, without "last build failed" where the Last Build's word stands beside it
const notesText = (card: FeatureCard) => {
	const notes = notesOf(card, true, card.lastBuild !== undefined);
	return notes.length === 0 ? '' : html`, ${joinHtml(notes, html`, `)}`;
};

const MOVER_WORD = { you: 'You', nightjar: 'Nightjar' } as const satisfies Readonly<
	Record<Mover, string>
>;
// the short word a card shows beside the mark, so the mark needs no Key
const MOVER_SHOWN = { you: 'you', nightjar: 'Nightjar' } as const satisfies Readonly<
	Record<Mover, string>
>;

// Who moves next, as a mark and a word. The mark differs in shape, not only in hue: a disc for the person, a hexagon for Nightjar. A card (`p`) shows its word beside the mark; a `span` keeps the mark alone unless `said`. Nothing for a card with no next move (Merged).
function moverHtml(card: FeatureCard, tag: 'p' | 'span' = 'p', said = tag === 'p'): Html {
	const next = card.answer?.next;
	if (next === undefined) return html``;
	const shown = said
		? html`<span class="mw" aria-hidden="true">${MOVER_SHOWN[next]}</span>`
		: html``;
	return html`<${tag} class="mover ${next}" title="Moves next: ${MOVER_WORD[next]}"><i class="mv"></i>${shown}<span class="sr">Moves next: ${MOVER_WORD[next]}</span></${tag}>`;
}

// Where a Waiting on you Feature's last build stopped, from its stages; nothing when none ran
function stoppedText(card: FeatureCard): string {
	const stages = stagesOfCard(card);
	const at: Stage | null = stages === undefined ? null : stoppedAt(stages);
	return at === null ? '' : `stopped ${at === 'pullChecks' ? 'at' : 'in'} ${STAGE_TEXT[at]}`;
}

// `2 of 6 Tickets built now`: the count names what it counts, so the eggs above it read as Tickets and not as the build's stages
const progressText = (p: Progress | null) =>
	p === null
		? '?'
		: `${String(p.built)} of ${String(p.total)} ${p.total === 1 ? 'Ticket' : 'Tickets'} ${p.counts}`;

// counted from status.json's recent events only, so older runs are not in it
const runsText = (runs: number) =>
	runs === 1 ? html`1 recent run` : html`latest of ${runs} recent runs`;

// A Ticket as an egg: built, being built, needs a person, or not started
type Egg = 'built' | 'building' | 'need' | 'notStarted';
const EGGS_SHOWN = 16;

// a Ticket that is not built or building is marked as needing a person only when it does; one blocked or not reached yet is not started
const eggOf = (t: TicketProgress): Egg =>
	t.state === 'waiting' ? (needsAPerson(t) ? 'need' : 'notStarted') : t.state;

// A build's ring by its own Tickets: those built out of all it holds
const ticketsRing = (tickets: readonly TicketProgress[]) =>
	progressRing(tickets.filter((t) => t.state === 'built').length, tickets.length);

// `k of N` and what it counts under a row of eggs, one per Ticket; "?" and no eggs without a count
// `said`: the words a narrow cell shows in place of the full count (the Table's), which then stays in the line's tooltip and the eggs' label
function progressHtml(p: Progress | null, tickets?: readonly TicketProgress[], said?: Html): Html {
	if (p === null) return html`<p class="meta progress">count unknown</p>`;
	const slots: Egg[] =
		tickets !== undefined && tickets.length > 0
			? tickets.map(eggOf)
			: Array.from({ length: p.total }, (_, i): Egg => (i < p.built ? 'built' : 'notStarted'));
	const more =
		slots.length > EGGS_SHOWN ? html`<small>+${slots.length - EGGS_SHOWN}</small>` : html``;
	const eggs = joinHtml(
		slots.slice(0, EGGS_SHOWN).map((s) => html`<i class="slot"><i class="egg ${s}"></i></i>`)
	);
	const full = escape(progressText(p));
	return html`<span class="eggs" role="img" aria-label="${full}">${eggs}${more}</span>${said === undefined ? html`<p class="meta progress">${full}</p>` : html`<p class="meta progress" title="${full}">${said}</p>`}`;
}

// What a Steps bar segment says, in its tooltip and to a screen reader: the stage, how it went, its Sessions and their cost
// The Preflight also says what it answered, or that it gave none and the build went on without it.
// The Review stage, when its Sessions are a Review's axes, also says how many Reviews they make: one Review of two axes is two Sessions.
function segmentText(s: BuildStage): Html {
	const reviews =
		s.reviews === undefined
			? html``
			: html`${s.reviews} ${s.reviews === 1 ? 'Review' : 'Reviews'} in `;
	const spent =
		s.sessions === 0
			? html`no Session`
			: html`${reviews}${sessionsText(s.sessions)}, ${escape(dollars(s.usd))}`;
	const answered =
		s.stage !== 'preflight' || s.sessions === 0 || s.state === 'running'
			? html``
			: s.answer === undefined
				? html`, gave no answer, the build went on`
				: html`, answered ${s.answer}`;
	return html`${escape(STAGE_TEXT[s.stage])}: ${escape(STATE_TEXT[s.state])}${answered}, ${spent}`;
}

// The stages of a card's build: its own in flight, else those of the Preflight stop its card shows, else its latest finished run's.
const stagesOfCard = (card: FeatureCard) =>
	card.stages ?? card.stoppedStages ?? card.earlier?.done.stages;

// The Steps bar: one segment per stage of the Feature's latest build, its own or, on a card that is active again, its last run's.
// Nothing for a Feature with no build to show, or one whose build has no Session yet and nothing running. On a card (`caption`), the running segment is named in words beside the bar, so the stage in flight needs no Key.
function stepsBar(card: FeatureCard, caption = false): Html {
	const stages = stagesOfCard(card);
	if (stages?.some((s) => s.sessions > 0 || s.state === 'running') !== true) return html``;
	const of = card.stages === undefined ? 'its last run' : 'this build';
	const segments = joinHtml(
		stages.map((s) => {
			const text = segmentText(s);
			return html`<li class="seg ${s.state}" title="${text}"><span class="sr">${text}</span></li>`;
		})
	);
	// a build in flight, on its card, names every stage under its segment, so what the build has done and has still to do reads without How this works or the Logbook; the stage it is in is said in words
	if (caption && card.stages !== undefined && stages.some((s) => s.state === 'running'))
		return html`<ol class="stepsbar named" aria-label="Steps bar of ${of}">${joinHtml(
			stages.map((s) => {
				const text = segmentText(s);
				const now =
					s.state === 'running' ? html`<span class="segnow" aria-hidden="true">now</span>` : html``;
				return html`<li class="${s.state}" title="${text}"><i class="seg ${s.state}"></i><span class="segname" aria-hidden="true">${escape(STAGE_TEXT[s.stage])}${now}</span><span class="sr">${text}</span></li>`;
			})
		)}</ol>${runningCaption(stages)}`;
	return html`<ol class="stepsbar" aria-label="Steps bar of ${of}">${segments}</ol>`;
}

// The stage in flight named in words after a Board row's Steps bar, which is too narrow to name each segment under it (Laws of UX: Cognitive Load); a screen reader has each segment's words already
function runningCaption(
	stages: readonly { readonly stage: Stage; readonly state: string }[]
): Html {
	const run = stages.find((s) => s.state === 'running');
	return run === undefined
		? html``
		: html`<span class="steprun" aria-hidden="true">${escape(STAGE_TEXT[run.stage])} now</span>`;
}

interface Features {
	// each is undefined while the lists are not known or not read yet
	readonly queue: readonly QueuedCard[] | undefined;
	// one per busy Slot, oldest first
	readonly building: readonly BuildingCard[];
	// those the list of who waits names, then those whose last build failed and that carry no Signal, the latest failure first
	readonly waiting: readonly WaitingCard[];
	// whether the list of who waits was read; a failure is known without it
	readonly waitingRead: boolean;
	readonly trackerCannotList: boolean;
	// the latest run first
	readonly pull: readonly PullCard[];
	// those whose pull request merged in the last 7 days, newest first; `unavailable` when the Code host cannot say which merged, `unread` before it was read
	readonly merged: readonly MergedCard[] | 'unavailable' | 'unread';
	// newest update first; undefined while the Tracker has not been read
	readonly shelf: readonly ShelfCard[] | undefined;
	// how many Features stand on the Shelf in all, those listed and those the Tracker left out
	readonly shelfTotal: number;
	// how many the Tracker left out of its list
	readonly shelfLeftOut: number;
	readonly shelfCannotList: boolean;
	// every Feature's Standing, which the Fleet shows beside its Builds
	readonly standings: ReadonlyMap<string, StandingAnswer>;
	// where a Feature is and why, as the Fleet says it: its Standing's answer, or why it is on no Mat, with the Signal it carries where it waits on the person
	readonly placeOf: (id: string) => Placed;
	// whether a Build asked for a merge conflict the Code host now says its Feature's open pull request has not, which the Fleet asks nothing of the person for
	readonly conflictGone: (build: Build) => boolean;
}

// Each Feature's History: how its latest Build ended by the fold, as the Fleet says it, and the draft its Logbook and status.json say it opened. The pull and failed events of status.json count for the end only when they come after the latest Build's own: a fault that stopped a run before its Logbook could say so.
function historiesOf(view: FactoryView): Map<string, History> {
	const ends = new Map<string, BuildEnd>();
	for (const [id, b] of view.latest ?? [])
		// a Build whose run was lost is the Tracker's to judge, as Stranded (`strandedOf`), not an end the rule reads
		if (b.state !== 'building' && !b.unended)
			ends.set(id, { state: b.state, reason: b.reason, at: b.endedAt ?? b.startedAt ?? '' });
	const drafts = new Map<string, Draft[]>();
	for (const [id, d] of view.drafts ?? []) drafts.set(id, [...d]);
	for (const { event } of view.completed) {
		const { feature } = event;
		const latest = view.latest?.get(feature);
		const own = ends.get(feature);
		if (event.kind === 'pull')
			drafts.set(feature, [
				...(drafts.get(feature) ?? []),
				{ at: event.at, url: event.url, created: false }
			]);
		const end: BuildEnd =
			event.kind === 'pull'
				? { state: 'draftOpened', reason: null, at: event.at }
				: { state: 'failed', reason: event.why, at: event.at };
		// a Feature with a Build counts an event only past that Build's own end (or its start, while it runs)
		const since =
			latest === undefined ? -Infinity : Date.parse(latest.endedAt ?? latest.startedAt ?? '');
		if (own?.state === end.state || !(Date.parse(event.at) > since)) continue;
		ends.set(feature, end);
	}
	const found = new Map<string, History>();
	for (const id of new Set([...ends.keys(), ...drafts.keys()]))
		found.set(id, { last: ends.get(id) ?? null, pull: draftOf(drafts.get(id) ?? []) });
	return found;
}

// Whether the repo's factory.json has a watching run publish its ready drafts; false for a repo whose config cannot be read.
function publishes(root: string): boolean {
	try {
		return publishOn(loadConfig(root).publish);
	} catch {
		return false;
	}
}

// The Review rounds the repo's factory.json gives a build (`review.fixRounds`), for a Logbook map whose run recorded none; undefined where the Review is off or the config cannot be read.
function reviewFixRounds(root: string): number | undefined {
	try {
		const { review } = loadConfig(root);
		return review?.enabled === false ? undefined : (review?.fixRounds ?? DEFAULT_REVIEW_FIX_ROUNDS);
	} catch {
		return undefined;
	}
}

// What `features` reads beyond the view: the repo's own settings and ledger.
interface Extras {
	// the repo's `publish` setting: a watching run takes a ready draft out of draft
	readonly publishes?: boolean;
	// each Feature's total time and cost, for the Merged cards
	readonly totals?: ReadonlyMap<string, FeatureTotal>;
	// the pull requests of the other repo a waiting Feature builds in; undefined for one that builds in this repo, and where the page reads none of that repo's. Left out, every Feature is this repo's
	readonly pullsElsewhere?: (card: WaitingCard) => PullsView | undefined;
}

// The one list of Features, built from what the reader and the Tracker give.
function features(
	view: FactoryView,
	lists: Lists,
	code?: PullsView,
	extras: Extras = {}
): Features {
	const on = running(view);
	const finishing = pauseOf(view) !== null;
	// when the page reads the Tracker, every title opens a drawer that also reads the Feature's spec and Tickets
	const opens = lists.known && lists.opens ? { opens: true as const } : {};
	let building = (on ? buildViews(view) : []).map(
		({ build: doing, tail, costUsd, cost, stages, stepsEnded }) => {
			const tickets = doing.tickets ?? [];
			const card: BuildingCard = {
				state: 'building',
				id: doing.feature,
				...(doing.title === undefined ? {} : { title: doing.title }),
				...(doing.feature === '' ? {} : opens),
				// only those left for a person: a Ticket blocked or not reached yet just waits its turn
				waitingTickets: tickets
					.filter((t) => t.state === 'waiting' && needsAPerson(t))
					.map((t) => ({ kind: 'ticket', id: t.id, title: t.title, why: t.why ?? '' })),
				// from its own Ticket list, which is empty until the Tickets are planned
				progress:
					tickets.length === 0
						? null
						: {
								built: tickets.filter((t) => t.state === 'built').length,
								total: tickets.length,
								counts: BUILT_NOW
							},
				...(stages === undefined ? {} : { stages }),
				doing,
				tail,
				costUsd,
				...(cost === undefined ? {} : { cost }),
				...(stepsEnded === undefined ? {} : { stepsEnded }),
				finishing
			};
			return card;
		}
	);
	const found = lists.known ? lists.waitingOnYou : undefined;
	const listed = lists.known ? lists.queue : undefined;
	// a failure's total is known only while the Queue or Waiting on you counts that Feature again
	const totals = new Map<string, number>();
	for (const q of listed ?? []) if (q.ticketCounts) totals.set(q.id, q.ticketCounts.total);
	for (const i of found?.items ?? [])
		if (i.kind === 'feature' && i.ticketCounts) totals.set(i.id, i.ticketCounts.total);
	// what a finished run built
	const runProgress = (done: Completed): Progress | null => {
		const { event } = done;
		const built = done.builtTickets ?? 0;
		const total = totals.get(event.feature) ?? null;
		// a pull request says what its branch holds; this run's sessions may have built only part of it
		if (event.kind === 'pull')
			return event.tickets === undefined ? null : { ...event.tickets, counts: BUILT_BY_RUN_END };
		return total === null ? null : { built: Math.min(built, total), total, counts: BUILT_IN_RUN };
	};
	// each Feature's latest run in the recent events, and how many runs it had
	const latest = new Map<string, { done: Completed; runs: number }>();
	for (const done of view.completed) {
		const id = done.event.feature;
		const runs = (latest.get(id)?.runs ?? 0) + 1;
		// moved to the end, so the Map keeps the Features in the order of their latest run
		latest.delete(id);
		latest.set(id, { done, runs });
	}
	const titles = titlesOf(view);
	const backOf = (feature: string) => lastHandBack(view, feature, null);
	const waiting: WaitingCard[] = [];
	if (found !== undefined) {
		for (const i of found.items) {
			if (i.kind !== 'feature') continue;
			// the Status note on the Tracker first, then what this run wrote to status.json
			const recorded = backOf(i.id);
			// the Tracker's note lacks the Open issues and the Hand-back steps a run recorded in status.json
			const noted =
				i.note === undefined
					? recorded
					: {
							...i.note,
							...(i.note.open === undefined && recorded?.open !== undefined
								? { open: recorded.open }
								: {}),
							...(i.note.steps === undefined && recorded?.steps !== undefined
								? { steps: recorded.steps }
								: {})
						};
			// a note from before Nightjar recorded a Cause, or none, takes the one the Logbook's latest Build recorded, so Today names the Cause the Fleet does
			const cause = noted?.cause ?? recorded?.cause;
			const handBack = withLoggedCause(
				noted === undefined || cause === undefined ? noted : { ...noted, cause },
				view,
				i.id
			);
			const stopped = view.preflightStopped?.get(i.id);
			waiting.push({
				state: 'waiting',
				id: i.id,
				title: i.title,
				why: i.why,
				...(i.repo === undefined ? {} : { repo: i.repo }),
				...(handBack === undefined ? {} : { handBack }),
				...(stopped === undefined ? {} : { stoppedStages: stopped }),
				waitingTickets: [],
				progress: i.ticketCounts ? builtOf(i.ticketCounts, i.pull, 'built') : null,
				...(i.pull === undefined ? {} : { pull: i.pull }),
				...opens
			});
		}
		// an older file names no Feature on a Ticket: it is the one being built, else the one that just ended
		const owner = building[0]?.id ?? [...latest.keys()].at(-1) ?? '';
		const titleOf = (id: string) => building.find((b) => b.id === id)?.title ?? titles.get(id);
		const byFeature = new Map<string, WaitingTicket[]>();
		for (const t of found.items.filter((i) => i.kind === 'ticket')) {
			const id = t.feature ?? owner;
			const handBack = lastHandBack(view, id, t.id);
			const ticket: WaitingTicket = handBack === undefined ? t : { ...t, handBack };
			byFeature.set(id, [...(byFeature.get(id) ?? []), ticket]);
		}
		for (const [id, tickets] of byFeature) {
			// the building Feature's own waiting Tickets go on its Building card
			if (building.some((b) => b.id === id)) {
				building = building.map((b) => (b.id === id ? { ...b, waitingTickets: tickets } : b));
				continue;
			}
			const at = waiting.findIndex((w) => w.id === id);
			const own = at < 0 ? undefined : waiting[at];
			const title = titleOf(id);
			const handBack = backOf(id);
			if (own !== undefined) waiting[at] = { ...own, waitingTickets: tickets };
			else
				waiting.push({
					state: 'waiting',
					id,
					...(title === undefined ? {} : { title }),
					// Nightjar gives needs info to a Feature whenever one of its Tickets waits
					why: 'needs info',
					...(handBack === undefined ? {} : { handBack }),
					waitingTickets: tickets,
					progress: null,
					// an older file may name no Feature, so there is none to open
					...(id === '' ? {} : opens)
				});
		}
	}
	const queued = (q: Queued): QueuedCard => {
		const progress = q.ticketCounts ? builtOf(q.ticketCounts, q.pull, 'built') : null;
		const left = progress === null ? 0 : progress.total - progress.built;
		const retry = view.retrying?.get(q.id);
		return {
			state: 'queue',
			id: q.id,
			title: q.title,
			...(retry === undefined ? {} : { retry }),
			waitingTickets: [],
			ticketCounts: q.ticketCounts,
			progress,
			...(q.pull === undefined ? {} : { pull: q.pull }),
			// the median Ticket duration times the Tickets not built yet; none without history, a count, or a Ticket left
			estimateMs: view.medianTicketMs == null || left === 0 ? null : view.medianTicketMs * left,
			...opens
		};
	};
	const queue = listed?.map(queued);
	const onShelf = (f: ShelfFeature): ShelfCard => ({
		state: 'shelf',
		id: f.id,
		title: f.title,
		waitingTickets: [],
		progress: null,
		tickets: f.hasTickets ? 'some' : f.lone === true ? 'lone' : 'none',
		updated: f.updated,
		...opens
	});
	const shelved = lists.known ? lists.shelf : undefined;
	const shelfCards = shelved?.features.map(onShelf);

	// Each Feature's Standing, by the one rule, from its Slot, its Signals and its History
	const signals = new Map<string, 'go' | 'waiting'>();
	for (const q of queue ?? []) signals.set(q.id, 'go');
	// needs info or needs a person comes first, as the rule puts Waiting on you before the Queue
	for (const w of waiting) signals.set(w.id, 'waiting');
	// a Feature a run took here and left unended, which the Tracker still shows as taken, is Stranded: the Queue and Waiting on you hold a Feature the Tracker shows with the Go or a hand-back, so only the rest are judged
	const stranded = new Map<string, Stranded>();
	if (lists.known)
		for (const [id, lastBuild] of view.unended ?? []) {
			const seen = signals.has(id) ? undefined : lists.taken?.get(id);
			if (seen === undefined) continue;
			// the reader kept only runs no live process holds
			const found = strandedOf({ lastBuild, alive: () => false, tracker: seen });
			if (found !== null) stranded.set(id, found);
		}
	const shelfIds = new Set(shelfCards?.map((c) => c.id));
	// the Tracker's lists hold the person's open Features, save one that keeps a Signal other than the Go (the Shelf leaves it out); one on none of them is closed, someone else's, or such a Feature, so the rule shows it only for an open pull request of the person's or a recent merge
	const whole =
		found !== undefined &&
		!found.trackerCannotList &&
		listed !== undefined &&
		shelved != null &&
		shelved.total <= shelved.features.length;
	const held = new Map(building.map((b) => [b.id, featureStart(b.doing)]));
	const histories = historiesOf(view);
	const pause = on ? pauseOf(view) : null;
	// each Feature's pull request as the Code host says it; a Feature with none is left to its Logbook's draft
	const facts = pullFacts(code, histories);
	// a watching run answers a request for changes by itself; without one, the person gives the Go
	const answering = on && view.status?.watching === true;
	// the open pull requests of other repos that the list takes over, by url
	const elsewhere = new Map<string, OpenFact>();
	// the open pull request the Code host read gives for a fact, when the page has read one
	const readOf = (
		fact: { readonly state: string; readonly url: string } | undefined
	): OpenFact | undefined =>
		fact?.state === 'open'
			? (elsewhere.get(fact.url) ?? code?.cache?.open.find((o) => o.url === fact.url))
			: undefined;
	// whether Nightjar has work left on the pull request: Pull checks running, a request for changes to answer, or a Publish to come, all of which only a watching run does
	const pullWork = (fact: PullFact | undefined): boolean => {
		const read = readOf(fact);
		if (!answering || read === undefined) return false;
		return (
			read.checks === 'running' ||
			read.changes === true ||
			(extras.publishes === true && read.publish === true)
		);
	};
	// a merge conflict a hand-back asked for and the Code host has since said is gone asks nothing of the person any more; what else the Feature asks, such as a Ticket's question, stays
	const resolved = new Set<string>();
	for (const [at, card] of waiting.entries()) {
		if (!handedConflict(card)) continue;
		const theirs = extras.pullsElsewhere?.(card);
		const read =
			theirs === undefined
				? readOf(facts.get(card.id))
				: theirs.cache?.open.find((p) => p.feature === card.id);
		if (read === undefined || !mergesSince(read, theirs ?? code, card.handBack?.at)) continue;
		// this repo's Code host knows nothing of a pull request in another, which is where the Feature now stands
		if (theirs !== undefined) {
			elsewhere.set(read.url, read);
			facts.set(card.id, factOfOpen(read));
		}
		if (card.waitingTickets.length === 0) resolved.add(card.id);
		else {
			const { handBack: _gone, ...rest } = card;
			waiting[at] = rest;
		}
	}
	const answers = new Map<string, StandingAnswer>();
	// why each Feature the rule leaves off the Board is there
	const offBoard = new Map<string, OffBoard>();
	const ids = new Set([
		...held.keys(),
		...stranded.keys(),
		...signals.keys(),
		...shelfIds,
		...histories.keys(),
		...facts.keys()
	]);
	for (const id of ids) {
		const strandedHere = stranded.get(id);
		const input: StandingInput = {
			held: held.get(id) ?? null,
			signal: signals.get(id) ?? null,
			listed: signals.has(id) || shelfIds.has(id) ? true : whole ? false : undefined,
			history: histories.get(id) ?? NO_HISTORY,
			pause,
			pull: facts.get(id),
			pullWork: pullWork(facts.get(id)),
			...(code === undefined ? {} : { now: code.now.toISOString() }),
			...(strandedHere === undefined ? {} : { stranded: strandedHere })
		};
		const answer = standingOf(input);
		if (answer !== null && resolved.has(id)) {
			// its Signal is still on, but the pull request asks of the person only what the Code host says of it now
			const { waitsOnYou: _gone, ...rest } = answer;
			answers.set(id, rest);
		} else if (answer !== null) answers.set(id, answer);
		else {
			const off = offBoardOf(input);
			if (off !== null) offBoard.set(id, off);
		}
	}
	// which Signal each Feature on the Waiting on you list carries, as the Tracker gave it
	const asks = new Map<string, Asks>();
	for (const w of waiting) {
		const kind = asksOf(w.why);
		if (kind !== null) asks.set(w.id, kind);
	}
	// a Feature the page holds nothing of is on no list, no Slot and no Logbook: as the rule would judge it
	const unplaced: OffBoard = { standing: null, because: whole ? 'unlisted' : 'unknown' };
	const placeOf = (id: string): Placed => {
		const kind = asks.get(id);
		const found = answers.get(id) ?? offBoard.get(id) ?? unplaced;
		return kind === undefined ? found : { ...found, asks: kind };
	};
	function standsIn(standing: Standing): (card: FeatureCard) => boolean {
		return (card) => answers.get(card.id)?.standing === standing;
	}
	// what the Code host says of a Feature's pull request: its open facts, or that the page cannot tell while it knows the pull request only from a Logbook (or it is not open)
	const pullStateOf = (pull: PullOf): PullState => {
		const read = readOf(pull);
		return {
			...(pull.state === 'open' ? {} : { unsure: pullUnsure(code?.known.reader) }),
			...(read === undefined
				? {}
				: {
						open: {
							...(read.draft === undefined ? {} : { draft: read.draft }),
							...(read.checks === undefined ? {} : { checks: read.checks }),
							...(read.conflict === true ? { conflict: true } : {}),
							...(read.branch === undefined ? {} : { branch: read.branch }),
							...(read.changes === true && !answering ? { changes: true } : {}),
							...(read.failed === undefined ? {} : { failing: read })
						}
					})
		};
	};
	// the same facts for a Queue card or a Waiting on you card whose Feature has an open pull request (a Stranded one, or a Queue Feature with a draft the Tracker shows built Tickets on): as a Pull request card shows them
	const pullOn = (answer: StandingAnswer | undefined): { pullState?: PullState } => {
		const pull = answer?.pull;
		if (answer === undefined || pull === undefined) return {};
		if (answer.standing !== 'queue' && answer.standing !== 'waiting') return {};
		if (pull.state !== 'open' && pull.state !== 'unknown') return {};
		return { pullState: pullStateOf(pull) };
	};
	const conflictsOn = (id: string): { conflictWork?: ConflictWork } => {
		const work = view.conflicts?.get(id);
		return work === undefined ? {} : { conflictWork: work };
	};
	// a card the Tracker's lists gave: its Standing, its open pull request's facts, and its finished runs, which a run did not leave it where it stands with
	const placed = <C extends FeatureCard>(card: C): C => {
		const answer = answers.get(card.id);
		const run = latest.get(card.id);
		const here = {
			...(answer === undefined ? {} : { answer }),
			...pullOn(answer),
			...conflictsOn(card.id)
		};
		if (run === undefined) return { ...card, ...here };
		const earlier = { runs: run.runs, done: run.done, progress: runProgress(run.done) };
		return { ...card, ...here, earlier };
	};
	const pullTitles = pullTitlesOf(code);
	// a card the rule moved off the Shelf keeps its title, and opens as every card does
	const own = (id: string) => {
		const title =
			shelfCards?.find((c) => c.id === id)?.title ??
			waiting.find((c) => c.id === id)?.title ??
			titles.get(id) ??
			pullTitles.get(id) ??
			(lists.known ? lists.taken?.get(id)?.title : undefined);
		return { ...(title === undefined ? {} : { title }), ...opens, ...conflictsOn(id) };
	};
	const failedCard = (id: string, answer: StandingAnswer): WaitingCard => {
		const run = latest.get(id);
		const event = run?.done.event;
		// the run in the recent events is this failure, when it is the latest of the Feature's runs and failed
		const done = event?.kind === 'failed' ? run?.done : undefined;
		const next = event?.kind === 'failed' ? event.next : undefined;
		return {
			state: 'waiting',
			id,
			...own(id),
			why: LAST_FAILED,
			handBack: {
				feature: id,
				ticket: null,
				why: answer.failed ?? '',
				...(next === undefined ? {} : { next }),
				at: event?.at ?? ''
			},
			waitingTickets: [],
			progress: done === undefined ? null : runProgress(done),
			...(done === undefined ? {} : { done }),
			...(done?.stages === undefined ? {} : { stages: done.stages }),
			answer,
			...pullOn(answer)
		};
	};
	// a Stranded Feature waits on the person, though no Signal says so: its card says what the next run does and the last thing the run that took it recorded
	const strandedCard = (id: string, answer: StandingAnswer, s: Stranded): WaitingCard => ({
		state: 'waiting',
		id,
		...own(id),
		why: STRANDED,
		handBack: { feature: id, ticket: null, why: s.reason, at: s.startedAt },
		waitingTickets: [],
		progress: null,
		answer,
		...pullOn(answer)
	});
	const pullCard = (id: string, answer: StandingAnswer, pull: PullOf): PullCard => {
		const run = latest.get(id);
		const done = run?.done.event.kind === 'pull' ? run.done : undefined;
		const back = answer.waitsOnYou === true ? waiting.find((w) => w.id === id) : undefined;
		// a Build on the draft that Failed (a Feedback round, a Pull-check fix) leaves the person the move, as the Fleet says
		const last = view.latest?.get(id);
		const failed =
			last?.state === 'failed' ? { cause: last.cause ?? 'unknown', why: last.reason } : undefined;
		return {
			state: 'pull',
			id,
			...own(id),
			// the Tracker's title, which its Waiting on you list gave
			...(back?.title === undefined ? {} : { title: back.title }),
			url: pull.url,
			since: pull.at,
			...pullStateOf(pull),
			waitingTickets: [],
			progress: done === undefined ? null : runProgress(done),
			...(done === undefined || run === undefined ? {} : { done, runs: run.runs }),
			...(done?.stages === undefined ? {} : { stages: done.stages }),
			...(back === undefined ? {} : { back }),
			...(failed === undefined ? {} : { failed }),
			answer
		};
	};
	const listedWaiting = new Set(waiting.map((w) => w.id));
	const failed: WaitingCard[] = [];
	const pulls: PullCard[] = [];
	const merges: MergedCard[] = [];
	for (const [id, answer] of answers) {
		if (answer.standing === 'waiting' && !listedWaiting.has(id)) {
			const stranding = stranded.get(id);
			failed.push(
				stranding === undefined ? failedCard(id, answer) : strandedCard(id, answer, stranding)
			);
		}
		if (answer.standing === 'pull' && answer.pull !== undefined) {
			pulls.push(pullCard(id, answer, answer.pull));
		}
		if (answer.standing === 'merged' && answer.pull !== undefined) {
			const total = extras.totals?.get(id);
			merges.push({
				state: 'merged',
				id,
				...own(id),
				url: answer.pull.url,
				at: answer.pull.at,
				...(total === undefined ? {} : { total }),
				waitingTickets: [],
				progress: null,
				answer
			});
		}
	}
	merges.sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
	// Merged is known only when the Code host lists pull requests and says which merged; before its first read, or while it cannot be opened, the last read stands
	const reader = code?.known.reader;
	const merged =
		reader === 'full' || reader === 'unread'
			? code?.cache == null
				? 'unread'
				: merges
			: 'unavailable';
	// the latest run first: by its time, then by its place in the recent events
	const runs = [...latest.keys()];
	const lastAt = (c: FeatureCard) =>
		Date.parse(histories.get(c.id)?.last?.at ?? stranded.get(c.id)?.startedAt ?? '') || 0;
	const newest = (a: FeatureCard, b: FeatureCard) =>
		lastAt(b) - lastAt(a) || runs.indexOf(b.id) - runs.indexOf(a.id);
	const shelf = shelfCards?.filter(standsIn('shelf'));
	// the Tracker counts its Shelf, which held those the rule moved off it, and lists at most SHELF_MAX of it
	const total = shelved?.total ?? 0;
	const moved = (shelfCards?.length ?? 0) - (shelf?.length ?? 0);
	return withWaits(
		{
			// each with its place among those that stand in the Queue
			queue: queue?.filter(standsIn('queue')).map((q, i) => placed({ ...q, place: i + 1 })),
			building: building.map(placed),
			waiting: [...waiting.filter(standsIn('waiting')).map(placed), ...failed.sort(newest)],
			waitingRead: found !== undefined,
			trackerCannotList: found?.trackerCannotList ?? false,
			pull: pulls.sort(newest),
			merged,
			// the Tracker's order, newest update first, which its contract suite holds it to
			shelf: shelf?.map(placed),
			shelfTotal: total - moved,
			shelfLeftOut: Math.max(0, total - (shelfCards?.length ?? 0)),
			shelfCannotList: shelved === null,
			standings: answers,
			placeOf,
			conflictGone: (build) =>
				handedForConflict(build) &&
				mergesSince(
					readOf(facts.get(build.feature)),
					code,
					view.latest?.get(build.feature)?.endedAt
				)
		},
		lists.known ? lists.blocking : undefined
	);
}

// Marks the cards of the Mats that name a Blocking Feature (Shelf, Queue, Waiting on you, Pull request) with the ones their Feature waits on (`blocking`, by id); a Building or Merged card is left as it is. A Blocking Feature that has a card on the page, with a drawer, opens that drawer.
function withWaits(
	all: Features,
	blocking: ReadonlyMap<string, readonly string[]> | undefined
): Features {
	if (blocking === undefined || blocking.size === 0) return all;
	const cards: readonly FeatureCard[] = [
		...all.building,
		...all.waiting,
		...all.pull,
		...(typeof all.merged === 'string' ? [] : all.merged),
		...(all.queue ?? []),
		...(all.shelf ?? [])
	];
	// the title's own rule: a button for a card the page can open
	const openable = new Map(
		cards
			.filter((c) => c.id !== '' && (c.opens === true || c.answer !== undefined))
			.map((c) => [c.id, { read: c.opens === true }] as const)
	);
	const mark = <C extends FeatureCard>(card: C): C => {
		const ids = blocking.get(card.id) ?? [];
		if (ids.length === 0) return card;
		const waits = ids.map((id): WaitsOn => {
			const drawer = openable.get(id);
			return drawer === undefined ? { id } : { id, drawer };
		});
		return { ...card, waits };
	};
	return {
		...all,
		waiting: all.waiting.map(mark),
		pull: all.pull.map(mark),
		queue: all.queue?.map(mark),
		shelf: all.shelf?.map(mark)
	};
}

// A Feature's title; one the page has a drawer for is a button, so a mouse and a keyboard both reach it. `data-read` marks a Feature whose spec and Tickets the drawer also reads from the Tracker.
function titleHtml(card: FeatureCard, links: Links): Html {
	const { id, title } = card;
	const reads = card.opens === true;
	if (id === '' || (!reads && card.answer === undefined))
		return title === undefined ? html`` : escape(title);
	// the id already heads the card, so a Feature whose title the page has not read says so rather than repeat it
	const text =
		title === undefined ? html`<span class="untitled">${UNTITLED}</span>` : escape(title);
	const shows = reads ? 'its spec and Tickets' : 'where it is';
	return html`<button type="button" class="open" data-feature="${escape(id)}"${reads ? ' data-read' : ''} aria-haspopup="dialog" aria-controls="feature" title="Show ${escape(namedId(id, links))}: ${shows}">${text}</button>`;
}

// What a card says of the Blocking Features it waits on, one Muted line among its facts and no mark: "Waits on Feature #471", "Waits on Features #471, #480". `#471` opens that Feature's drawer when it is on the page, else its page on the Tracker; nothing for a card that waits on none.
function waitsHtml(card: FeatureCard, links: Links): Html {
	const waits = card.waits ?? [];
	if (waits.length === 0) return html``;
	const each = waits.map((w) => {
		if (w.drawer === undefined) return idHtml(w.id, links);
		const text = escape(namedId(w.id, links));
		return html`<button type="button" class="open" data-feature="${escape(w.id)}"${w.drawer.read ? ' data-read' : ''} aria-haspopup="dialog" aria-controls="feature" title="Show ${text}: ${w.drawer.read ? 'its spec and Tickets' : 'where it is'}">${text}</button>`;
	});
	return html`<p class="meta waits">Waits on ${waits.length === 1 ? 'Feature' : 'Features'} ${joinHtml(each, html`, `)}</p>`;
}

const feature = (card: FeatureCard, links: Links) =>
	html`<b>${card.id === '' ? html`` : idHtml(card.id, links)}</b> ${titleHtml(card, links)}`;

// A Next step as the Tracker comment numbers it, a Signal's `name` set as code: its first line in view, so the person's move is on the card, and the rest folded shut beneath it, kept open across a live swap by `key` (`rest` 'fold'), left to the drawer ('none') or listed open, as the drawer lists it ('open'). A line that points at the comment's own layout ("above", "here") is worded for the page, which shows the reason over the step when `shown`.
function nextStepHtml(
	back: HandBack | undefined,
	key: string,
	shown = false,
	rest: 'fold' | 'none' | 'open' = 'fold'
): Html {
	if (back?.next === undefined || back.next.length === 0) return html``;
	const line = (l: string) => withCode(pageStepLine(l, { shown }));
	const [first = '', ...later] = back.next;
	const items = (from: number, ls: readonly string[]) =>
		html`<ol${from === 1 ? html`` : html` start="${from}"`}>${joinHtml(ls.map((l) => html`<li>${line(l)}</li>`))}</ol>`;
	// listed open, every line is numbered under the heading, as the comment numbers them
	if (rest === 'open' && later.length > 0)
		return html`<div class="nexts"><p class="first"><span>Next step</span></p>${items(1, back.next)}</div>`;
	const more =
		later.length === 0 || rest === 'none'
			? html``
			: html`<details class="next" data-key="next-${escape(key)}"><summary>${later.length === 1 ? html`1 more step` : html`${later.length} more steps`}</summary>${items(2, later)}</details>`;
	return html`<div class="nexts"><p class="first"><span>Next step</span> ${line(first)}</p>${more}</div>`;
}

const waitingTicketsHtml = (card: FeatureCard, links: Links) =>
	card.waitingTickets.length === 0
		? html``
		: html`<ul class="tickets">${joinHtml(card.waitingTickets.map((t) => html`<li class="waiting">${ticketIdHtml(t.id, card.id, links)} ${escape(t.title)} <small>${escape(t.why)}</small>${t.handBack === undefined ? html`` : html` <span class="reason">${escape(t.handBack.why)}</span>`}${nextStepHtml(t.handBack, `${card.id}-${t.id}`)}</li>`))}</ul>`;

// The longest first line of a recorded reason a Waiting card shows; a longer one is cut, and the whole folds beneath it
const CAUSE_MAX = 160;

// What a waiting Feature stopped on, as its card leads with it: the recorded reason's first line in Ink (a Stranded Feature's as what its run last recorded), and the whole reason, often a raw log, folded under it when that line does not hold it all; nothing when no reason is recorded
function causeHtml(card: WaitingCard, links: Links): Html {
	// a Feature handed back for its Review says its first Open issue, not the reason's words
	const open = firstOpenIssueLine(card.handBack?.open);
	if (open !== null) return html`<p class="cause open-issue">${escape(open)}</p>`;
	// a Feature handed back for its Blocking Features says what they ask of the person; the drawer holds the recorded reason
	const blocked = blockedSentence(card, links);
	if (blocked !== null) return html`<p class="cause">${escape(blocked)}</p>`;
	const raw = (card.handBack?.why ?? '').trim();
	if (raw === '') return html``;
	const head = raw.split('\n')[0]?.trim() ?? '';
	const line = head.length > CAUSE_MAX ? `${head.slice(0, CAUSE_MAX - 1).trimEnd()}…` : head;
	const said = card.answer?.stranded === undefined ? line : `Last recorded: ${line}`;
	const whole =
		line === raw
			? html``
			: html`<details class="raw" data-key="why-${escape(card.id)}"><summary>Full reason</summary><p>${escape(raw)}</p></details>`;
	return html`<p class="cause">${escape(said)}</p>${whole}`;
}

// Whether a waiting Feature's hand-back asks for its pull request's merge conflict to be resolved; a branch a person pushed to first asks more, as Nightjar's work waits on a side branch
const handedConflict = (card: WaitingCard): boolean =>
	cardCause(card) === 'conflict' && !saysBranchMoved(card.handBack?.why ?? '');

// Every move a waiting Feature's hand-back asks, in order (GLOSSARY.md: Hand-back step): the steps it recorded, where they lead with the Cause its card shows; else one step of that Cause, as a hand-back from before steps were recorded reads.
function cardSteps(card: WaitingCard): readonly HandBackStep[] {
	const cause = cardCause(card);
	const steps = card.handBack?.steps ?? [];
	return steps[0]?.cause === cause ? steps : [{ cause }];
}

// A waiting Feature's steps as its card's numbered line, after its Cause's label; nothing for one step
const cardStepsHtml = (card: WaitingCard, tag: 'p' | 'span' = 'p'): Html =>
	stepsLineHtml(cardSteps(card), card.handBack?.open ?? [], tag);

// What is left to the person of a hand-back whose Review left only what a Session can fix: the Go alone, or the merge conflict no Conflict fix takes, then the Go
type ReviewLeaves = 'go' | 'conflict';

// Which of the two a card's hand-back is, as its Feature page says it (`reviewed`, src/feature-status.ts); none where the Review asks the person something, another step or a Blocking Feature comes first, or nothing recorded what it left
function reviewLeaves(card: WaitingCard | PullCard, links: Links): ReviewLeaves | undefined {
	const back = card.state === 'pull' ? card.back : card;
	if (back === undefined || blockedSentence(back, links) !== null) return undefined;
	const [step, ...more] = cardSteps(back);
	if (step === undefined || more.length > 0 || !isSessions(step, back.handBack?.open ?? []))
		return undefined;
	const { url, read } =
		card.state === 'pull'
			? { url: card.url, read: card.open }
			: { url: card.pull?.url, read: card.pullState?.open };
	return read?.conflict === true && url !== undefined && links.fixesConflict?.(url) !== true
		? 'conflict'
		: 'go';
}

const LEAVES_WORDS: Readonly<Record<ReviewLeaves, string>> = {
	go: REVIEW_READY,
	conflict: REVIEW_AFTER_CONFLICT
};

// The headline of a waiting Feature's card: its Cause's label, above what it stopped on, then its Hand-back steps where it has more than one
const causeLabelHtml = (card: WaitingCard): Html =>
	html`<p class="causelabel">${escape(causeWords(cardCause(card)).label)}</p>${cardStepsHtml(card)}`;

// A Cause whose one step left is the Go: nothing to fix, answer or read first. Only there is Give the Go filled (DESIGN.md, The One Filled Button Rule), so the buttons that say "just press this" stand out from those a fix comes before.
const goAlone = (cause: Cause | null) => cause === 'passing';

// What the armed button asks for a Cause held for safety, so the second press answers for the hold itself (Laws of UX: Mental Model); every other Cause asks the plain "Give the Go?"
const GO_ASKS: Partial<Record<Cause, string>> = {
	tripwire: 'Tripwires read? Give the Go',
	secretFound: 'Secret removed? Give the Go',
	check: 'Check fixed? Give the Go'
};

// Give the Go, one look and one behaviour wherever a Feature is drawn: a button that asks on the first press and gives the Go on the second (src/browser/go.ts), as the Fleet's does, with its result beneath it. Where the page cannot give it (it writes nothing to the Tracker, or the Feature may not take it now) it is a link to the Feature on the Tracker that says where it leads; none for a Tracker the page cannot link to.
function giveTheGo(
	card: FeatureCard,
	links: Links,
	cause: Cause | null = null,
	// whether giving it is all that is left to do, so the button is filled
	lone = goAlone(cause)
): Html {
	if (card.id === '') return html``;
	const id = namedId(card.id, links);
	const alone = lone ? ' data-alone' : '';
	const asks = cause === null ? undefined : GO_ASKS[cause];
	const ask = asks === undefined ? html`` : html` data-cask="${escape(asks)}"`;
	if (links.canGo?.(card.id) === true) {
		const named = card.title === undefined || card.title === '' ? id : `${id}, ${card.title}`;
		return html`<span class="goact"><button type="button" class="act go"${alone} data-cgo="${escape(card.id)}" data-cnamed="${escape(named)}"${ask} title="${escape(ACTION_WORDS.giveGo.hint)}" aria-label="${escape(`${ACTION_WORDS.giveGo.button} to ${named}`)}">${escape(ACTION_WORDS.giveGo.button)}</button><span class="fresult" data-cgosaid="${escape(card.id)}" hidden></span></span>`;
	}
	const href = links.issue(card.id);
	if (href === null) return html``;
	const on = `on ${onTracker(links)}`;
	return html`<a class="act ext go"${alone} href="${escape(href)}" ${EXTERNAL} aria-label="${escape(`${ACTION_WORDS.giveGo.button} ${on}: ${id}`)}" data-place="tracker">${escape(`${ACTION_WORDS.giveGo.button} ${on}`)}</a>`;
}

// Where a row's actions may lead: `pull`, the url of the Feature's pull request, which a row that links it already leaves out; `opens`, false where no drawer opens from a button (the drawer itself, the Table, a Logbook page)
interface ActsAt {
	readonly pull?: string;
	readonly opens: boolean;
	// the Open issues the hand-back left: where one of the person's has Choices, a Review's card links to the Feature page, which lists them and takes the pick
	readonly open?: HandBack['open'];
	// the pull request linked whatever the Cause's acts are, as each of Today's pull request rows does
	readonly alwaysPull?: true;
	// that link drawn as a quiet one, as a Board row in Pull request has it whatever its Cause
	readonly quietPull?: true;
	// what the person has done on the hand-back's steps, which frees Give the Go (`withSettled`)
	readonly settled?: Settled;
	// a row of Today's Your move: where no other act leads and the Go is not the whole move, it leads with See why, which opens the drawer, so what to do first has a control and the Go never stands alone before a fix
	readonly leads?: true;
	// Give the Go added where the Cause's move ends with it and its acts leave it out (`endsWithGo`): on Today, whose rows say that move whole, as the drawer's last step does. The Board and the Table keep the one act.
	readonly goToo?: true;
	// a Review hand-back that leaves the person only the Go, or the merge conflict before it (`reviewLeaves`)
	readonly leaves?: ReviewLeaves;
}

// Whether a Cause's move ends with "then give the Go again" though its acts name no Go: a question, a Feature Out of reach or a Ticket to fix, settled on the Tracker, and a Review with no pull request to settle it on. The page can't see a question answered, so it holds no Go for one (docs/adr/0066).
const endsWithGo = (cause: Cause, pull: boolean) =>
	cause === 'question' ||
	cause === 'contract' ||
	cause === 'outOfReach' ||
	(cause === 'review' && !pull);

// What the button that opens the drawer is called, by what the drawer shows for the Cause
const LEAD_WORDS: Partial<Record<Cause, string>> = {
	review: 'See the Review',
	note: 'Read the note',
	tripwire: 'See the Tripwires'
};

// The acts of a hand-back of several steps: each step's acts (cause.ts) in the steps' order, each once, and Give the Go last, as the move that comes after them all (docs/adr/0066). A step that waits on Blocking Features has no question to answer, so it gives none.
const stepActs = (steps: readonly HandBackStep[]): CauseAct[] => [
	...new Set(
		steps
			.filter((s) => s.blocking === undefined)
			.flatMap((s) => causeWords(s.cause).acts)
			.filter((a) => a !== 'go')
	),
	'go'
];

// A move made on the Tracker, as a link there: Answer for a question, or the Feature or Ticket itself; nothing for a Tracker the page cannot link to
function trackerAct(act: 'answer' | 'tracker', target: string, links: Links): Html {
	const href = target === '' ? null : links.issue(target);
	if (href === null) return html``;
	const on = escape(onTracker(links));
	return act === 'answer'
		? html`<a class="act ext" href="${escape(href)}" ${EXTERNAL} aria-label="Answer ${escape(namedId(target, links))} on ${on}" data-place="tracker">Answer</a>`
		: html`<a class="act ext" href="${escape(href)}" ${EXTERNAL} data-place="tracker">Open on ${on}</a>`;
}

// The actions a Feature that waits on the person gives, in the order of its Cause's acts (cause.ts), so the button is where its move is made: Answer for a question, the Feature on the Tracker for Out of reach, its pull request for a move made there, Give the Go for one the machine's next run makes, its drawer where the page must show more first. A Feature handed back for its Blocking Features has no question to answer: Give the Go, once they merge. One whose Cause nothing recorded keeps Answer where a Signal asks the person. The Go is always last, so the same button stands in the same place on every row. An act with nowhere to lead (no pull request, a Tracker the page cannot link, no drawer) is left out.
function causeActions(
	card: FeatureCard,
	cause: Cause,
	u: Unblock | null,
	blocked: boolean,
	links: Links,
	at: ActsAt,
	// every move its hand-back asks, the first of Cause `cause`: with more than one, the card gives each step's acts in their order and Give the Go last, held while a step before it is open
	steps: readonly HandBackStep[] = [{ cause }]
): Html {
	const lone = goAlone(cause) || at.leaves === 'go';
	const acts: readonly CauseAct[] = blocked
		? ['go']
		: at.leaves !== undefined
			? at.leaves === 'go'
				? ['go']
				: ['pull', 'go']
			: steps.length > 1
				? stepActs(steps)
				: cause === 'unknown' && u !== null
					? ['feature', 'answer']
					: at.goToo === true && endsWithGo(cause, at.pull !== undefined)
						? [...causeWords(cause).acts, 'go']
						: causeWords(cause).acts;
	const ordered: readonly CauseAct[] = [
		...acts.filter((act) => act !== 'go'),
		...(at.alwaysPull === true && !acts.includes('pull') ? (['pull'] as const) : []),
		...acts.filter((act) => act === 'go')
	];
	// why the Go waits, where an open step holds it, by what the person has done since the hand-back (`at.settled`)
	const waits = blocked ? null : goWaitsFor(steps, at.open ?? [], at.settled);
	const target = u?.target ?? card.id;
	const openFeature = (words: Html, label: Html = html``) =>
		card.id === ''
			? html``
			: html`<button type="button" class="act" data-feature="${escape(card.id)}"${card.opens === true ? ' data-read' : ''} aria-haspopup="dialog" aria-controls="feature"${label}>${words}</button>`;
	const one = (act: CauseAct): Html => {
		switch (act) {
			case 'answer':
			case 'tracker':
				return trackerAct(act, target, links);
			case 'pull':
				return at.pull === undefined
					? html``
					: pullLinkHtml(at.pull, html`Open pull request`, at.quietPull);
			case 'go':
				// filled only where the Go is the one move left, so never beside other steps
				return waits === null
					? giveTheGo(card, links, blocked || steps.length > 1 ? null : cause, lone)
					: heldGoHtml(waits);
			case 'feature':
				return at.opens ? openFeature(html`Open the Feature`) : html``;
		}
	};
	// a Review that left the person Choices to pick from, as any of its steps: the Feature page shows them and where to reply, so the card leads there, before its pull request
	const picks =
		steps.some((s) => s.cause === 'review') &&
		!blocked &&
		card.id !== '' &&
		(at.open ?? []).some((i) => i.fix === 'person' && (i.choices?.length ?? 0) > 0)
			? html`<a class="act" href="${featureHref(card.id, undefined, links.from)}">Pick a Choice</a>`
			: html``;
	const first = joinHtml([picks, ...ordered.filter((act) => act !== 'go').map(one)]);
	const lead =
		at.leads === true && !blocked && !lone && first === ''
			? openFeature(
					html`${escape(LEAD_WORDS[cause] ?? 'See why')}`,
					html` aria-label="${escape(LEAD_WORDS[cause] === undefined ? `See why ${namedId(card.id, links)} waits on you` : `${LEAD_WORDS[cause]} of ${namedId(card.id, links)}`)}"`
				)
			: first;
	const given = joinHtml([lead, ...ordered.filter((act) => act === 'go').map(one)]);
	// a move made where the page has no link (a Review with no draft yet) still opens the drawer, which holds what the page knows
	return given === '' && !acts.includes('feature') ? one('feature') : given;
}

// The actions a waiting Feature gives, by its Cause, with its pull request where its failed run left one
function waitingAction(
	card: WaitingCard,
	u: Unblock | null,
	links: Links,
	at: ActsAt = { opens: true, ...(card.pull === undefined ? {} : { pull: card.pull.url }) }
): Html {
	const leaves = at.leaves ?? reviewLeaves(card, links);
	at = {
		...at,
		...(leaves === undefined ? {} : { leaves }),
		...(card.handBack?.open === undefined ? {} : { open: card.handBack.open }),
		...(card.settled === undefined ? {} : { settled: card.settled })
	};
	const cause = cardCause(card);
	const blocked = blockedSentence(card, links) !== null;
	return causeActions(card, cause, u, blocked, links, at, cardSteps(card));
}

// A Feature that waits on a person. It leads, under its title, with its Cause's label as its headline, then what it stopped on, then the person's one move (its Next step's first line, else one plain sentence of it), then its action; the plain sentence of what happened and the later steps are in the drawer. A Stranded Feature's label says its move.
function waitingCard(card: WaitingCard, links: Links): Html {
	const u = unblock(card, links);
	// a recorded Cause is the card's headline and says why the build stopped, so the Signal's name and "last build failed" are not said again beside it
	const known = cardCause(card) !== 'unknown';
	return nest(
		card.why === LAST_FAILED ? html`waiting failed` : html`waiting`,
		card,
		links,
		progressHtml(card.progress),
		joinHtml([
			whyHtml(card, u, known),
			waitsHtml(card, links),
			stoppedHtml(card),
			notesHtml(card, known),
			pullHtml(card),
			earlierHtml(card)
		]),
		// no Open the Feature: the card's title opens the drawer, as on Today (Laws of UX: Occam's Razor)
		joinHtml([
			waitingAction(card, u, links, {
				opens: false,
				...(card.pull === undefined ? {} : { pull: card.pull.url })
			}),
			runClock(card.done)
		]),
		joinHtml([helpHtml(card, u, links), runFold(card.id, card.done)]),
		handBackHtml(card, links)
	);
}

// What a Feature that waits on a person says under its title, on its Waiting card or on its Pull request card: its Cause's label, what it stopped on, its waiting Tickets, and the person's one move
function handBackHtml(card: WaitingCard, links: Links): Html {
	const back = card.handBack;
	const known = back !== undefined || card.waitingTickets.some((t) => t.handBack !== undefined);
	const cause = causeHtml(card, links);
	const why =
		cause !== '' || known
			? cause
			: html`<p class="meta">no reason recorded; see its comments on the Tracker</p>`;
	// the recorded lines are for a Review the person settles
	const leaves = reviewLeaves(card, links);
	const step =
		leaves === undefined
			? nextStepHtml(back, card.id, cause !== '', 'none')
			: html`<p class="plain">${escape(LEAVES_WORDS[leaves])}</p>`;
	const move =
		step !== '' || card.answer?.stranded !== undefined
			? step
			: html`<p class="plain">${escape(remedyText(card, unblock(card, links), links))}</p>`;
	return joinHtml([causeLabelHtml(card), why, waitingTicketsHtml(card, links), move]);
}

// Where the Feature's last build stopped, as a line under its reason
function stoppedHtml(card: FeatureCard): Html {
	const text = stoppedText(card);
	return text === '' ? html`` : html`<p class="meta stopped">${escape(text)}</p>`;
}

// How long a finished run took, and what it cost; nothing without a run
function runClock(run: Completed | undefined): Html {
	if (run === undefined) return html``;
	const took = tookMs(run.event);
	const time = took === null ? html`` : html`<time class="took">${escape(elapsed(took))}</time> `;
	return html`${time}${escape(dollars(run.costUsd))}`;
}

// A finished run's cost by stage and by model, folded; nothing without a run
const runFold = (id: string, run: Completed | undefined) =>
	run === undefined ? html`` : costFold(run.cost, foldKey('card', id, run.event.at), SPLIT_SUMMARY);

// One Feature as a nest in the ledger: who, its egg row, where it stands, its clock; what sits `under` its title, in
// the Feature column beside the other cells; and what hangs `beneath` the whole row. `lead` is attributes written ahead of its class, as Done's dates.
function nest(
	cls: Html,
	card: FeatureCard,
	links: Links,
	eggs: Html | '',
	now: Html,
	meta: Html,
	beneath: Html | '' = '',
	under: Html | '' = '',
	lead: Html | '' = '',
	steps: Html | '' = '',
	quiet = false,
	// a Merged row's Build said "Draft opened", which the merge has since overtaken, so it says none (Laws of UX: Occam's Razor)
	merged = false
): Html {
	const below = under === '' ? html`` : html`<div class="under">${under}</div>`;
	// a quiet row (Pull request) leaves its Steps bar to the drawer and says who moves next only when it is not the person, the Mat's usual mover
	const bar = quiet ? html`` : stepsBar(card, true);
	const mover = quiet && card.answer?.next === 'you' ? html`` : moverHtml(card);
	return html`<article${lead} class="entry ${cls}"${card.id === '' ? html`` : html` data-id="${escape(card.id)}"`}><div class="who">${feature(card, links)}${logbookLink(card.id, links)}</div><div class="eggcell">${eggs}${bar}${steps}</div><div class="now">${mover}${now}${merged ? html`` : lastBuildHtml(card, links)}</div><div class="clock">${meta}</div>${below}${beneath}</article>`;
}

function buildingCard(card: BuildingCard, links: Links): Html {
	const { doing } = card;
	const tickets = doing.tickets ?? [];
	// the Ticket being built, by its title, as its id says nothing of what it is
	const named = tickets.find((t) => t.id === doing.ticket)?.title ?? '';
	const ticket = named === '' ? html`` : html`<p class="ticket-title">${escape(named)}</p>`;
	// which Ticket leads, its title under it, and what is done to it only when that is more than building it; with no Ticket in hand, what the build does leads alone
	const parts = stepParts(doing, links);
	const lead = parts.ticket === '' ? parts.now : parts.ticket;
	const now =
		parts.ticket === '' || parts.now === ''
			? html``
			: html`<p class="ticket-now">Now: ${parts.now}</p>`;
	const login =
		doing.login === undefined
			? html``
			: html`<p class="ticket-now">Login: ${escape(doing.login)}</p>`;
	return nest(
		html`building`,
		card,
		links,
		card.progress === null ? html`` : progressHtml(card.progress, tickets),
		html`<p class="label">${card.progress === null ? html`` : progressRing(card.progress.built, card.progress.total)}${card.finishing ? 'Finishing: ' : '<span class="sr">Building </span>'}<span class="tk">${lead}</span></p>${ticket}${now}${login}${earlierHtml(card)}`,
		html`<time data-since="${escape(featureStart(doing))}"></time>`,
		'',
		waitingTicketsHtml(card, links),
		'',
		workflowSteps(doing, card.stepsEnded ?? [])
	);
}

const POINT_TEXT = {
	afterEachTicket: 'After each Ticket',
	afterAllTickets: 'After all Tickets'
} as const;

// How the Steps of a Feature in a Slot last ended, as the reader read them from its Logbook
const stepsEndedOf = (view: FactoryView, feature: string): readonly StepEnded[] =>
	buildViews(view).find((b) => b.build.feature === feature)?.stepsEnded ?? [];

// Markup's text, as an attribute that escapes it again wants it
const textOf = (markup: Html): string =>
	markup.replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)));

// The Feature's Workflow in its Table row, after where the build stands: each Step by its mark and name on the row's one line, in the order a build runs them; the words of each, for its tooltip, as `text`. Nothing with no Workflow.
function workflowRow(
	doing: Building,
	ended: readonly StepEnded[]
): { readonly html: Html; readonly text: string } {
	const workflow = doing.workflow;
	if (workflow === undefined || workflow.steps.length === 0) return { html: html``, text: '' };
	const order = [
		...workflow.steps.filter((s) => s.point === 'afterEachTicket'),
		...workflow.steps.filter((s) => s.point === 'afterAllTickets')
	];
	const stands = order.map((s) => ({ step: s, ...stepStands(s, doing, ended) }));
	const items = joinHtml(
		stands.map(
			({ step, state, said }) =>
				html`<span class="wfrow wf-${state}">${stateIcon(state)}${escape(step.name)}<span class="sr">: ${escape(said)}</span></span>`
		)
	);
	return {
		html: html`<span class="sr">Workflow ${escape(workflow.name)}: </span>${items}`,
		text: `Workflow ${workflow.name}: ${stands.map(({ step, said }) => `${step.name} ${said}`).join(', ')}`
	};
}

const POINT_SAID = {
	afterEachTicket: 'after each Ticket',
	afterAllTickets: 'after all Tickets'
} as const;

// The Feature's Workflow in the drawer's Building now, under its Tickets, and in the Logbook page's Details tab: one line per Step in the order a build runs them (those after each Ticket, then those after all), each led by the card's mark, with when it runs and how it stands in words. Nothing with no Workflow.
function workflowList(
	workflow: WorkflowShown | undefined,
	stands: (step: WorkflowShown['steps'][number]) => StepStands,
	head = true
): Html {
	if (workflow === undefined) return html``;
	const order = [
		...workflow.steps.filter((s) => s.point === 'afterEachTicket'),
		...workflow.steps.filter((s) => s.point === 'afterAllTickets')
	];
	const items = joinHtml(
		order.map((s) => {
			const stand = stands(s);
			return html`<li class="wf-${stand.state}">${stateIcon(stand.state)}${escape(s.name)} <small>${POINT_SAID[s.point]} · ${escape(stand.said)}</small></li>`;
		})
	);
	const list =
		order.length === 0
			? html`<p class="sub">no Steps</p>`
			: html`<ol class="steps wflist">${items}</ol>`;
	return head ? html`<p class="dlist">Workflow ${escape(workflow.name)}</p>${list}` : list;
}

// The Feature's Workflow on its building card, under the Steps bar: its name, then its Steps by name at each point, in factory.json's order, each led by a mark of how it stands, the Logbook's own (a filled disc done, a half-filled ring running, a ring with a cross ended not done, a small dot not run yet). A Step after each Ticket counts the Tickets it is done on; the one whose round runs is in Blue Ink and said to be now. Nothing for a Feature with no Workflow, or a status file from before builds wrote it.
function workflowSteps(doing: Building, ended: readonly StepEnded[]): Html {
	const workflow = doing.workflow;
	if (workflow === undefined) return html``;
	const at = (point: keyof typeof POINT_TEXT): Html => {
		const steps = workflow.steps.filter((s) => s.point === point);
		if (steps.length === 0) return html``;
		const items = joinHtml(
			steps.map((s) => {
				const stands = stepStands(s, doing, ended);
				const now =
					stands.state === 'live'
						? html` <span class="segnow" aria-hidden="true">now</span>`
						: html``;
				const count =
					stands.count === undefined
						? html``
						: html` <small aria-hidden="true">${escape(stands.count)}</small>`;
				return html`<li class="wf-${stands.state}" title="${escape(s.name)}: ${escape(stands.said)}"><span class="wfname">${stateIcon(stands.state)}${escape(s.name)}</span>${now}${count}<span class="sr">: ${escape(stands.said)}</span></li>`;
			})
		);
		return html`<dt>${POINT_TEXT[point]}</dt><dd><ul>${items}</ul></dd>`;
	};
	return html`<dl class="wfsteps"><dt>Workflow</dt><dd>${escape(workflow.name)}</dd>${at('afterEachTicket')}${at('afterAllTickets')}</dl>`;
}

// What one build in flight is doing: its Tickets in order, its clock and cost, and the tail of its own Session. A paused run's build says it is finishing. `beside`: it stands under the Feature's own Logbook, which lists its Steps and needs no link.
function detail(card: BuildingCard, links: Links, beside = false): Html {
	const { doing } = card;
	const tickets = doing.tickets ?? [];
	const steps = ticketItems(tickets, card.id, links);
	const tail = joinHtml(
		card.tail.map(escape),
		html`
`
	);
	return joinHtml([
		html`<aside class="detail" aria-label="Building now"><p class="dk"><i></i>Building now</p>`,
		html`<h3>${feature(card, links)}</h3><p class="sub">${finishingText(card.finishing)}${stepLine(doing, links)}</p>`,
		steps === '' ? html`` : html`<p class="dlist">Tickets</p><ol class="steps">${steps}</ol>`,
		beside
			? html``
			: workflowList(doing.workflow, (s) => stepStands(s, doing, card.stepsEnded ?? [])),
		html`<div class="meters"><div><small>Elapsed</small><b><time data-since="${escape(featureStart(doing))}"></time></b></div><div><small>Cost</small><b>${escape(dollars(card.costUsd))}</b></div></div>`,
		costFold(card.cost, foldKey('now', doing.feature, featureStart(doing)), SPLIT_SUMMARY),
		tail === '' ? html`` : html`<pre>${tail}</pre>`,
		html`<p class="more">${sessionLink(doing.session)}${beside ? '' : html`<a class="open" href="${featureHref(doing.feature)}">Open its Logbook</a>`}</p>`,
		html`</aside>`
	]);
}

const MERGED_MOVE = {
	headline: 'Nothing left to do',
	body: html`<p>Its pull request merged.</p>`
};

// The one move of a Feature that is not in Your move, as its box says it in the drawer and on the factory: what happens next, and its action where the person has one. Its headline never says "Your move", which is kept for a Feature Today counts there.
function plainMove(
	card: Card,
	links: Links,
	halt: Halt
): Pick<MoveBox, 'headline' | 'body' | 'steps'> & { readonly who?: 'you' } {
	const said = (text: string) => html`<p>${escape(text)}</p>`;
	const nightjar = "Nightjar's move";
	switch (card.answer?.standing) {
		case 'shelf':
			return {
				headline: 'Yours to start',
				body: html`${said('Nothing builds until you give it the Go.')}${notRunning(halt)}<div class="dacts">${giveTheGo(card, links)}</div>`
			};
		case 'queue': {
			const place = card.state === 'queue' ? card.place : undefined;
			const queued = place === undefined ? '' : ` It is ${ordinal(place)} in the Queue.`;
			// the drawer covers the run header's line, so a run that takes nothing from the Queue is said here too
			if (halt === 'off' || halt === 'stopped')
				return {
					who: 'you',
					headline: 'Start Nightjar',
					body: html`${said(`${halt === 'off' ? 'Nightjar is off, so it builds this only once you start it.' : 'Nightjar stopped, so it builds this only once you start it again.'}${queued}`)}<p>${startIt()}</p>`
				};
			if (halt === 'dailyLimit')
				return {
					headline: nightjar,
					body: said(
						`Nightjar is paused on your Daily limit, so no new build starts before tomorrow.${queued}`
					)
				};
			if (card.answer.paused !== undefined)
				return {
					headline: nightjar,
					body: said('Waits for the pause to end, then Nightjar builds it.')
				};
			if (halt === 'paused')
				return {
					headline: nightjar,
					body: said(`Nightjar is paused, and builds it once the pause ends.${queued}`)
				};
			return {
				headline: nightjar,
				body: said(
					`Nightjar builds it when a Slot is free${place === undefined ? '' : `: ${ordinal(place)} in the Queue`}.`
				)
			};
		}
		case 'building':
			return { headline: nightjar, body: said('Nightjar is building it now.') };
		case 'merged':
			return MERGED_MOVE;
		default:
			return card.answer?.next === 'nightjar'
				? {
						headline: nightjar,
						body: said(
							'Nightjar still has work on it: its Pull checks, a request for changes or a Publish.'
						)
					}
				: {
						headline: 'Ready for your review',
						body: said('Review the pull request, then merge it.')
					};
	}
}

// Beside a Go that nothing would take now: that the run is off or stopped, and how to start it
const notRunning = (halt: Halt): Html =>
	halt === 'off' || halt === 'stopped'
		? html`<p class="dline">Nightjar ${halt === 'off' ? 'is off' : 'stopped'}, so the build starts once you start it. ${startIt()}</p>`
		: html``;

// The facts on the line under the box's headline: its Cause's label, its pull request with what the Code host says of it, and how many Review rounds it had. A conflict is left out where a step says it (`conflicts`).
function moveFacts(
	card: Card,
	cause: Cause | null,
	pull: string | undefined,
	conflicts: boolean,
	from: View | undefined,
	back?: HandBack,
	// the page's own address, where the Handbook's way back leads to it and not to a view
	here?: string
): Html[] {
	const read = card.state === 'pull' ? card : card.pullState;
	const bits =
		read?.unsure === undefined
			? pullBits(read?.open)
					.filter((b) => !conflicts || b.kind !== 'conflict')
					.map((b) => b.html)
			: [html`<span>${escape(read.unsure)}</span>`];
	const number = pull === undefined ? undefined : /(\d+)\/?$/.exec(pull)?.[1];
	const link =
		pull !== undefined && safeUrl(pull)
			? [
					html`<a class="ext" href="${escape(pull)}" ${EXTERNAL} data-place="pull">Pull request${number === undefined ? '' : escape(` #${number}`)}</a>`
				]
			: [];
	const used = back?.rounds?.used;
	return [
		...(cause === null
			? []
			: [
					html`<span><b class="clabel">${escape(causeWords(cause).label)}</b> <a class="cmeans" href="${escape(causeHelp(cause, here ?? `/#${from ?? 'today'}`))}">What this means<span class="sr">: ${escape(causeWords(cause).label)}</span></a></span>`
				]),
		...link,
		...bits,
		...(used === undefined
			? []
			: [html`<span>${used} ${used === 1 ? 'Review round' : 'Review rounds'}</span>`])
	];
}

// What the person has done on a hand-back's steps, as the Feature page takes it: the picks and calls the page knows, and where a press of Keep this change or Undo it posts
const actsOn = (card: FeatureCard, settled: Settled | undefined, links: Links): GoAction => ({
	...(settled?.picked == null ? {} : { picked: settled.picked }),
	...(settled?.calls === undefined ? {} : { calls: settled.calls }),
	...(links.canCall === true && settled?.called != null
		? { tripwire: `/features/${encodeURIComponent(card.id)}/tripwire` }
		: {})
});

// What the factory knows of the open Feature beyond the drawer, so its steps are settled where they stand: whether the page posts a pick, the picks it sent, by question, and the change to a guarded file
interface SettlesHere {
	readonly posts: boolean;
	readonly sent: ReadonlyMap<string, SentReply>;
	readonly change: (tripwire: SteppedTripwire) => GuardedChange | null;
	// a `--watch` run is on, which starts a Feedback round by itself once a Review's questions have their picks
	readonly watching: boolean;
	// where a failed check stopped the last build: the link to its output, and the branch that holds the work; null where the Logbook holds no such output
	readonly red: { readonly link: Html; readonly branch: string | null } | null;
}

// What a step of a Feature with nothing recorded is called: what its Signal asks, as there is no reason to read
const unrecordedName = (u: Unblock | null): string =>
	u === null
		? 'See why the last build failed'
		: u.kind === 'info'
			? 'Answer what it asked'
			: 'Do what only a person can';

// The box of a Feature that waits on the person, on a hand-back (`back`) or for what the Code host says of its pull request: each Hand-back step in the order and the words of its row, a conflict where no step says it, then Give the Go, last. It is a short version of the box at the top of the Feature page, which it links to. A Review that left only what a Session can fix is no step, as it asks nothing, and neither is a conflict a Conflict fix may take: the Go says what becomes of each. `here` settles each step in the box itself, as the factory does, and asks for what the Logbook page's status box asks (src/feature-status.ts).
function askedMove(
	card: WaitingCard | PullCard,
	links: Links,
	halt: Halt,
	here?: SettlesHere
): MoveBox {
	const back = card.state === 'pull' ? card.back : card;
	const pull = card.state === 'pull' ? card.url : card.pull?.url;
	const handed = back?.handBack;
	const open = handed?.open ?? [];
	const u = back === undefined ? null : unblock(back, links);
	const blocked = back === undefined ? null : blockedSentence(back, links);
	const cause = card.state === 'pull' ? pullCause(card) : cardCause(card);
	// a hand-back's steps, where they lead with the Cause the row shows
	const asked: readonly HandBackStep[] =
		blocked !== null
			? [{ cause, ...(handed?.blocking === undefined ? {} : { blocking: handed.blocking }) }]
			: back !== undefined && cardCause(back) === cause
				? cardSteps(back)
				: [{ cause }];
	// a Feature of another repo is settled on its pull request and its Tracker, as on its own page
	const home = back?.settled?.picked != null;
	const acts: GoAction = {
		...actsOn(card, back?.settled, links),
		...(here?.posts === true && home
			? { post: `/features/${encodeURIComponent(card.id)}/reply`, sent: here.sent }
			: {})
	};
	const at: StepAt = {
		open,
		...(pull === undefined ? {} : { pull }),
		go: acts,
		page: featureHref(card.id, undefined, links.from),
		...(here === undefined
			? {}
			: {
					inPlace: {
						answers: (issues) => yoursHtml(issues, questionsFor(issues.length), pull ?? null, acts),
						change: (tripwire) => {
							const change = home ? here.change(tripwire) : null;
							const whole = pull !== undefined && fileDiffHref(pull, tripwire.file) !== null;
							return change === null ? html`` : changeHtml(tripwire.file, change, whole);
						},
						tracker: trackerAct('tracker', card.id, links)
					}
				})
	};
	const sessions = blocked !== null ? [] : asked.filter((s) => isSessions(s, open));
	const moves = asked.filter((s) => !sessions.includes(s));
	const stranded = back?.answer?.stranded !== undefined;
	const why = handed?.why ?? (card.state === 'pull' ? (card.failed?.why ?? '') : '');
	// the sentence for Blocking Features says what its reason says, in full words
	const reason =
		blocked === null
			? reasonHtml(why, card.id, stranded ? 'Last recorded: ' : '', here !== undefined)
			: html``;
	// the recorded lines are the whole hand-back's, so a lone step says them and several say their Causes' moves
	const recorded = asked.length > 1 ? [] : nextLines(handed, reason !== '');
	const lines = [
		...(stranded ? [`${remedyText(back, u, links)} The next run repairs it by itself.`] : []),
		...(blocked === null ? [] : [withoutGo(blocked)]),
		...(cause === 'unknown' && recorded.length === 0 && !stranded
			? [withoutGo(back === undefined ? LOOK_INTO : remedyText(back, u, links))]
			: []),
		...recorded
	];
	const tickets = back === undefined ? html`` : waitingTicketsHtml(back, links);
	// the acts of a step that are not already in the box: its pull request is at the foot, the Go is the last step, and the drawer is open
	const actsOf = (step: HandBackStep): Html => {
		const acts =
			step.cause === 'unknown' && u !== null ? ['answer' as const] : causeWords(step.cause).acts;
		return blocked !== null
			? html``
			: joinHtml(
					acts
						.filter((a) => a === 'answer' || a === 'tracker')
						.map((a) => trackerAct(a, u?.target ?? card.id, links))
						.concat(step.cause === 'conflict' ? [conflictAct(pull)] : [])
						.concat(
							step.cause === 'check' && here?.red != null
								? [html`<a class="act" ${here.red.link}>See what failed</a>`]
								: []
						)
				);
	};
	// the work a failed check stopped, for the person to go on with
	const branch = here?.red?.branch ?? null;
	const workOf = (step: HandBackStep, drawn: DrawerStep): DrawerStep =>
		step.cause === 'check' && branch !== null
			? { ...drawn, body: html`${drawn.body ?? ''}<p class="dline">${workOnHtml(branch)}</p>` }
			: drawn;
	const pressAlone = goAlone(cause) && asked.length === 1;
	const steps = pressAlone
		? []
		: moves.map((step) =>
				workOf(
					step,
					causeStep(
						step,
						at,
						step === asked[0]
							? {
									...(step.cause === 'unknown' && reason === '' ? { name: unrecordedName(u) } : {}),
									reason: html`${reason}${tickets}`,
									lines
								}
							: {},
						actsOf(step)
					)
				)
			);
	const read = card.state === 'pull' ? card.open : card.pullState?.open;
	const conflicts = read?.conflict === true;
	const unsaid = conflicts && !asked.some((s) => s.cause === 'conflict');
	const builds = !asked.every((s) => endsWithoutGo(s.cause));
	const taken =
		unsaid && builds && pull !== undefined && links.fixesConflict?.(pull) === true
			? conflictTaken(pull)
			: null;
	const extra = unsaid && taken === null ? [conflictStep(pull, read.branch)] : [];
	const before = [...steps, ...extra];
	const gives = extra.length > 0 || builds;
	const waits = blocked === null ? goWaitsFor(asked, open, back?.settled) : null;
	const waitsOn = goComesBack(card, handed, links);
	// once each step is settled, the Go is all that is left; in the drawer also where there was none, but never while a Blocking Feature is a notice on it
	const allSettled =
		before.every((s) => (s.state ?? 'todo') !== 'todo') &&
		(here === undefined ? blocked === null && waitsOn === null : before.length > 0);
	// a Review's questions alone, each with Choices, while a `--watch` run is on: that run goes on once they have their picks, and needs no Go
	const [lone] = asked;
	const itself =
		here !== undefined &&
		home &&
		blocked === null &&
		extra.length === 0 &&
		asked.length === 1 &&
		lone?.cause === 'review' &&
		picksAreEnough(personsOf(lone, open), { watching: here.watching, on: false }, handed?.feedback);
	const again = links.canGo?.(card.id) === true ? null : handBackLine(handed);
	const allSessions = new Set(sessions.flatMap((s) => stepIssues(s, open))).size;
	const issues = allSessions === 1 ? '1 Open issue' : `${String(allSessions)} Open issues`;
	const go = goStep({
		act:
			waits === null
				? giveTheGo(
						card,
						links,
						blocked === null && asked.length === 1 ? cause : null,
						allSettled || (blocked === null && asked.length === 1 && goAlone(cause))
					)
				: heldGoHtml(waits),
		held: waits !== null,
		// with no button to press, the recorded words say which Signals to change
		line:
			again ??
			(pressAlone
				? (lines[0] ?? causeWords(cause).move)
				: waitsOn !== null
					? waitsOn
					: blocked !== null
						? 'Once it merges, a new build takes the Feature on.'
						: pull === undefined
							? 'A new build takes the Feature on.'
							: here === undefined && sessions.length > 0
								? `A Session fixes the ${allSessions === 1 ? 'Open issue' : issues}, then the Review runs again.`
								: 'A new build works on the same branch and gets its Review rounds again.'),
		...(pressAlone
			? { before: reason }
			: sessions.length === 0 || here === undefined
				? {}
				: {
						before: html`${asked[0] === sessions[0] ? reason : ''}<p class="dline">The Review left ${escape(issues)} a Session can fix. There is nothing for you to settle in ${allSessions === 1 ? 'it' : 'them'}.</p>`
					}),
		after: html`${taken ?? ''}${notRunning(halt)}`
	});
	const settled = waits === null && allSettled;
	// nothing is left but the Go, in the status box's words for it
	const ready =
		here !== undefined &&
		blocked === null &&
		waitsOn === null &&
		(settled || (before.length === 0 && sessions.length > 0));
	const said: Pick<MoveBox, 'who' | 'asks' | 'headline' | 'body' | 'steps'> = !itself
		? {
				who: 'you',
				asks: true,
				headline: ready ? 'Ready for the Go' : moveHeadline(before, gives),
				steps: gives ? [...before, go] : before
			}
		: settled
			? {
					who: 'nightjar',
					asks: false,
					headline: 'Your picks are in',
					body: html`<p>The running <code>--watch</code> starts a Feedback round from them by itself, so it needs no Go.</p>`,
					steps: [...before, go]
				}
			: {
					who: 'you',
					asks: true,
					headline: moveHeadline(before, false),
					body: html`<p>Nightjar goes on by itself once your picks are sent, with no Go.</p>${taken ?? ''}`,
					steps: before
				};
	return {
		...said,
		facts: moveFacts(
			card,
			blocked === null ? cause : null,
			pull,
			extra.length > 0 || cause === 'conflict',
			links.from,
			handed,
			here === undefined ? undefined : `${FACTORY_PATH}?feature=${encodeURIComponent(card.id)}`
		),
		...(here === undefined
			? {}
			: { holds: moves.flatMap((s) => (s.cause === 'review' ? personsOf(s, open) : [])) })
	};
}

// What a Go does while the Feature still waits on Blocking Features, as the last read of the Tracker found them: it is offered, as a Blocking Feature is a notice and no hold (docs/adr/0007), but the step says what comes of it. A hand-back that recorded them stopped before any Session, so a Go is handed back again until one merges; of any other, the page knows only that some of its Tickets wait. Null once it waits on none.
function goComesBack(
	card: WaitingCard | PullCard,
	handed: HandBack | undefined,
	links: Links
): string | null {
	const ids = (card.waits ?? []).map((w) => w.id);
	if (ids.length === 0) return null;
	const names = `${ids.length === 1 ? 'Feature' : 'Features'} ${allOf(ids, links)}`;
	const recorded = handed?.blocking ?? [];
	const all = recorded.length > 0 && recorded.every((id) => ids.includes(id));
	return all && card.state === 'waiting'
		? `Give it once ${ids.length === 1 ? names : `one of ${names}`} has merged: until then, Nightjar hands the Feature straight back.`
		: `Tickets of it wait on ${names}: a new build leaves those until ${ids.length === 1 ? 'it has' : 'they have'} merged.`;
}

const LOOK_INTO = 'Look into why the last build failed, then give the Go again.';

// Take it back: one press, as giving the Go again undoes it, with what a press that failed said beneath it (src/browser/go.ts); offered on a Go given from this page until a run takes the Feature
const takeBackHtml = (card: Card, links: Links): Html => {
	if (card.state !== 'queue' || links.canTakeBack?.(card.id) !== true) return html``;
	const id = namedId(card.id, links);
	const named = card.title === undefined || card.title === '' ? id : `${id}, ${card.title}`;
	return html`<span class="goact"><button type="button" class="act" data-ctake="${escape(card.id)}" data-cnamed="${escape(named)}" aria-label="${escape(`Take the Go back from ${named}`)}">${TAKE_BACK_WORDS.button}</button><span class="fresult" data-ctakesaid="${escape(card.id)}" hidden></span></span>`;
};

// The drawer's box saying whose move it is and what the move is. Only a Feature Today counts in Your move has its steps and Waiting on you's amber.
function moveBox(card: Card, links: Links, halt: Halt, here?: SettlesHere): MoveBox {
	const asked =
		(card.state === 'waiting' && card.answer?.standing === 'waiting') ||
		(card.state === 'pull' && asksOfYou(card))
			? askedMove(card, links, halt, here)
			: null;
	const pull =
		card.state === 'pull' || card.state === 'merged' ? card.url : (card.pull?.url ?? undefined);
	const foot = [
		// the build in flight links its Logbook where it says how it goes
		card.state === 'building'
			? html``
			: html`<a class="act" href="${featureHref(card.id, undefined, links.from)}">Open the Feature page</a>`,
		pull === undefined || !safeUrl(pull) ? html`` : pullLinkHtml(pull, html`Open pull request`)
	];
	if (asked !== null) return { ...asked, foot };
	const plain = plainMove(card, links, halt);
	const back = takeBackHtml(card, links);
	return {
		who: card.answer?.next ?? null,
		...plain,
		...(back === '' ? {} : { body: html`${plain.body ?? ''}<div class="dacts">${back}</div>` }),
		facts: card.state === 'pull' ? moveFacts(card, null, card.url, false, links.from) : [],
		foot
	};
}

// Whether anything the page holds tells of a build of the Feature: its pull request, a Build or a run of it, or a hand-back, which its Status note alone may tell of (a build on another machine, or in another repo)
const knownBuilt = (card: Card): boolean =>
	card.state === 'pull' ||
	card.state === 'merged' ||
	card.pull !== undefined ||
	card.lastBuild !== undefined ||
	card.earlier !== undefined ||
	(card.state === 'waiting' && (card.done !== undefined || card.handBack !== undefined));

// The stage a Feature is in, for "Where it is". One that waits on the person stands where its build left it: at its pull request where it has one, in Building where a build ran, else still on the Shelf.
function stageOf(card: Card, standing: Standing): TrackStage {
	if (standing !== 'waiting') return standing;
	if (card.pull !== undefined) return 'pull';
	return knownBuilt(card) ? 'building' : 'shelf';
}

// What the drawer says of the build under where it is, all a row leaves out: when its pull request opened or merged, the last run's time and cost, its Tickets, its runs, the Steps bar and the cost's split. `whole`: its Tickets and its cost are said for every Feature, in words where the page knows none, as the factory says them. `costs` false leaves its cost out, where the Feature's own Details stand over it with the cost of each Build and of them all.
function buildSection(card: Card, whole = false, costs = true): Html {
	const run =
		card.state === 'pull' || card.state === 'waiting'
			? (card.done ?? card.earlier?.done)
			: card.earlier?.done;
	const own = card.state === 'pull' || card.state === 'waiting' ? card.done : undefined;
	const progress = own === undefined ? (card.earlier?.progress ?? null) : card.progress;
	const facts: (readonly [string, Html])[] = [];
	if (card.state === 'pull' && card.since !== '') facts.push(['Opened', stampHtml(card.since)]);
	if (card.state === 'merged') {
		facts.push(['Merged', stampHtml(card.at)]);
		if (card.total?.ms != null)
			facts.push(['All runs', html`<time class="took">${escape(elapsed(card.total.ms))}</time>`]);
		if (card.total !== undefined) facts.push(['Cost', escape(dollars(card.total.costUsd))]);
	}
	if (run !== undefined) {
		const took = tookMs(run.event);
		if (took !== null)
			facts.push(['Last run', html`<time class="took">${escape(elapsed(took))}</time>`]);
		facts.push(['Cost', escape(dollars(run.costUsd))]);
		facts.push([
			'Tickets',
			progress === null
				? html`<span>count unknown</span>`
				: html`<span title="${escape(progressText(progress))}">${progress.built} of ${progress.total} built</span>`
		]);
	}
	if (whole) {
		const says = (name: string) => facts.some(([n]) => n === name);
		if (!says('Tickets'))
			facts.push([
				'Tickets',
				card.progress === null
					? html`count not known`
					: html`${card.progress.built} of ${card.progress.total} built`
			]);
		if (!says('Cost'))
			facts.push(['Cost', html`${knownBuilt(card) ? 'not recorded' : 'nothing, no build yet'}`]);
	}
	const runs =
		card.state !== 'pull' || card.runs === undefined || card.runs < 2
			? html``
			: html`<p class="meta runs" title="counted from the recent events only">built in ${card.runs} recent runs</p>`;
	const bar = run === undefined ? html`` : stepsBar(card);
	const split =
		run === undefined
			? html``
			: costFold(run.cost, foldKey('drawer', card.id, run.event.at), SPLIT_SUMMARY);
	return buildFacts(
		costs ? facts : facts.filter(([name]) => name !== 'Cost'),
		html`${bar}${runs}${split}`
	);
}

// What the drawer shows of one Feature, from what the page already holds: its title, whose move it is, its Open issues, where it is, and what is known of its build, the one in flight when a Slot holds it. A Feature the page reads from the Tracker (`data-read`) has its spec, Tickets and Logbook added when the drawer opens; the Feature page the box links to has the Logbook of any other.
function drawerHtml(card: Card, links: Links, halt: Halt): Html {
	const a = card.answer;
	if (card.id === '' || a === undefined) return html``;
	const title = html`<h2 class="dt"><b>${idHtml(card.id, links)}</b> ${card.title === undefined ? html`` : escape(card.title)}</h2>`;
	return html`<div data-drawer="${escape(card.id)}">${title}${moveBoxHtml(moveBox(card, links, halt))}${underTheMove(card, a.standing, links)}</div>`;
}

// What stands under the box of whose move it is in the drawer: the Open issues, where the Feature is, and its build. The factory has each in a tab of its own.
const underTheMove = (card: Card, standing: Standing, links: Links): Html =>
	html`${leftOpen(card)}${whereItIs(card, standing)}${buildNow(card, standing, links) ?? buildSection(card)}${conflictWorkLine(card.conflictWork)}`;

// The failed Pull checks and the Open issues. `whole` is the factory's, and `holds` are the issues its box takes the answer to, left out here.
function leftOpen(card: Card, whole = false, holds: readonly OpenIssue[] = []): Html {
	const back = card.state === 'pull' ? card.back : card.state === 'waiting' ? card : undefined;
	const pull = card.state === 'pull' ? card.url : card.pull?.url;
	const open = (back?.handBack?.open ?? []).filter((i) => !holds.includes(i));
	const lines = card.state === 'pull' ? card.open : card.pullState?.open;
	return html`${failedChecksHtml(lines?.failing)}${drawerIssues(card.id, open, pull, whole)}`;
}

const whereItIs = (card: Card, standing: Standing): Html =>
	trackHtml(
		stageOf(card, standing),
		standing === 'waiting' || (card.state === 'pull' && asksOfYou(card)),
		STANDING_WORDS
	);

// The build in flight; null for a Feature that is not building
const buildNow = (card: Card, standing: Standing, links: Links, beside = false): Html | null =>
	standing === 'building' && card.state === 'building' ? detail(card, links, beside) : null;

// What a pull request's Conflict fixes came to, on a line of its own; nothing when none ran
const conflictWorkLine = (work: ConflictWork | undefined): Html =>
	work === undefined
		? html``
		: html`<p class="meta conflictwork">Conflict work: ${escape(conflictWorkWords(work))}</p>`;

// The Fleet's own actions on a Feature, as the factory draws them under its box: Stop and Take over, as Give the Go is in the box. A page that writes nothing to the Tracker has Take over as a link there, and no Stop, as a Session cannot be stopped from the Tracker (docs/adr/0021).
function fleetActsHtml(
	card: FeatureCard,
	links: Links,
	offered: readonly FleetAction[],
	writes: boolean
): Html {
	const id = namedId(card.id, links);
	const named = card.title === undefined || card.title === '' ? id : `${id}, ${card.title}`;
	const href = links.issue(card.id);
	const act = (a: FleetAction): Html => {
		const words = ACTION_WORDS[a];
		if (a === 'giveGo') return html``;
		if (writes)
			return html`<span class="goact"><button type="button" class="fact ${a === 'stop' ? 'stop' : 'take'}" data-faction="${a}" data-ftarget="${escape(card.id)}" data-cnamed="${escape(named)}" title="${escape(words.hint)}" aria-label="${escape(`${words.button} ${named}`)}">${escape(words.button)}</button><span class="fresult" hidden></span></span>`;
		if (a === 'stop' || href === null) return html``;
		const on = `on ${onTracker(links)}`;
		return html`<a class="act ext" href="${escape(href)}" ${EXTERNAL} aria-label="${escape(`${words.button} ${on}: ${id}`)}" data-place="tracker">${escape(`${words.button} ${on}`)}</a>`;
	};
	return joinHtml(offered.map(act));
}

// Where the open Feature's Logbook is read: in the repo it is built in, with that repo's links and pull requests
interface BookAt {
	readonly root: string;
	readonly view: FactoryView;
	readonly links: Links;
	readonly code: PullsView | undefined;
	// the repo's name, where it is not the Home repo
	readonly repo: string | null;
}

// The repo at `named`, as a run recorded it; one built in from two folders is read where the Logbook of `feature` was written last (docs/adr/0065)
function recordedRoot(
	repos: readonly RecordedRepo[],
	home: string,
	named: (name: string) => boolean,
	feature: string | null
): string | null {
	const roots = repos.filter((r) => r.root !== home && named(r.name)).map((r) => r.root);
	if (feature === null || roots.length < 2) return roots[0] ?? null;
	const lastAt = (root: string) => fileLogbook(root).read(feature)?.at(-1)?.at ?? '';
	return roots.reduce((best, root) => (lastAt(root) > lastAt(best) ? root : best));
}

// Why the open Feature has no Logbook to read: it is in a repo (`elsewhere`) no run on this machine recorded, it was built on another machine, or nothing built it yet
function noBookWords(card: Card | undefined, elsewhere: string | undefined): Html {
	const why =
		elsewhere !== undefined
			? html`Its Logbook is in <code>${escape(elsewhere)}</code>, where no run on this machine has built, so there is no record to read here.`
			: card !== undefined && knownBuilt(card)
				? html`This machine has no Logbook of its build, so there is no record to read here.`
				: html`Nightjar has recorded nothing for this Feature yet, so there is no record to read here.`;
	return html`<p class="empty note">${why}</p>`;
}

// What the page takes on a Feature of the Home repo and what the person did there, as its Logbook page is given them (`logbookShown`), so a question answered here is open on neither page
interface TakesHere {
	// left out where the page writes nothing to the Tracker
	readonly actions: readonly FleetAction[] | undefined;
	readonly goOn: boolean;
	readonly canReply: boolean;
	readonly sent: ReadonlyMap<string, SentReply>;
}

// The Feature's Logbook as the factory's tabs draw it: each part as its own page does, worked out when the first of them is drawn, and its links to a place on that page leading to the place here (`placeHere`). `takes` is null for a Feature of another repo, whose page takes nothing. Null where nothing is recorded and nothing builds.
function openBook(
	at: BookAt,
	id: string,
	tracker: TrackerLists | undefined,
	ask: FactoryAsk,
	takes: TakesHere | null
): {
	readonly tabs: OpenBook;
	readonly book: LogbookView;
	readonly shown: () => LogbookShown;
} | null {
	const book = readLogbook(at.root, id);
	if (book.items.length === 0 && liveBuild(at.view, id) === null) return null;
	let worked: LogbookShown | undefined;
	const shown = () =>
		(worked ??= logbookShown(
			book,
			at.view,
			at.links,
			undefined,
			tracker,
			takes?.actions,
			at.code,
			takes?.goOn,
			takes?.canReply,
			takes?.sent,
			takes !== null,
			reviewFixRounds(at.root)
		));
	const here = (part: Html) =>
		withPlaces(part, (name) =>
			placeHere({ group: ask.group, feature: id, repo: at.repo, find: ask.find }, name)
		);
	return {
		tabs: {
			entries: book.items.length,
			draw: {
				summary: () => here(summaryPart(shown())),
				map: () => here(mapPart(shown())),
				entries: () => here(entriesPart(shown())),
				details: () => here(detailsPart(shown()))
			}
		},
		book,
		shown
	};
}

// A Feature the page has a Logbook of and no card: merged a while ago, closed, or on no list the page has read. Its box says which, as far as the Code host and the lists tell.
function unlistedFeature(
	id: string,
	{ tabs, book, shown }: NonNullable<ReturnType<typeof openBook>>,
	repo: string | null,
	read: boolean,
	reads: boolean
): OpenFeature {
	const { title, merged, folded, doing } = shown();
	const last = folded.at(-1);
	const stands =
		merged !== null
			? STATE_WORDS.merged
			: doing !== null
				? STATE_WORDS.building
				: read
					? 'On no list now'
					: 'Not read yet';
	const move =
		merged !== null
			? MERGED_MOVE
			: doing !== null
				? { headline: "Nightjar's move", body: html`<p>Nightjar is building it now.</p>` }
				: {
						headline: stands,
						body: html`<p>${
							read
								? 'No list the page has read names this Feature: it may be closed, or not assigned to you.'
								: 'The page has not read every list yet, so where it stands may still turn up.'
						}${last === undefined ? '' : escape(` Its last Build: ${BUILD_STATE_WORDS[last.state]}.`)}</p>`
					};
	const opened = book.items
		.flatMap((i) => (i.kind === 'decision' && i.entry.kind === 'pullOpened' ? [i.entry.url] : []))
		.at(-1);
	return {
		asked: null,
		move: moveBoxHtml({ who: null, ...move }),
		under: html``,
		where: merged === null ? html`` : trackHtml('merged', false, STANDING_WORDS),
		facts: () => html``,
		takeBack: html``,
		acts: html``,
		pull: merged?.url ?? opened,
		reads,
		book: tabs,
		lacks: bookLacks(book),
		unlisted: {
			id,
			title: title === undefined || title === '' ? null : title,
			state: stands,
			...(repo === null ? {} : { repo })
		}
	};
}

// One Feature as the factory opens it, from the drawer's own parts and its Logbook page's, so it reads the same in each: what is asked first, whose move it is, what stands under it, and its record. Its links stand at the head there, so the box has no foot. `offers` are the Fleet's actions on it, `writes` whether the page takes them, and `here` what settles its steps in the box. Undefined for a Feature the page has no card or no Standing for.
function openedFeature(
	card: Card | undefined,
	links: Links,
	halt: Halt,
	offered: readonly FleetAction[],
	writes: boolean,
	here: SettlesHere,
	book: OpenBook | null,
	lacks: Html
): OpenFeature | undefined {
	const standing = card?.answer?.standing;
	if (card === undefined || standing === undefined) return undefined;
	const box = moveBox(card, links, halt, here);
	return {
		asked: askedFirst(box),
		move: moveBoxHtml({ ...box, foot: [] }),
		under: leftOpen(card, true, box.holds),
		where: whereItIs(card, standing),
		facts: () =>
			html`${buildNow(card, standing, links, book !== null) ?? buildSection(card, true, (book?.entries ?? 0) === 0)}${conflictWorkLine(card.conflictWork)}`,
		takeBack: takeBackHtml(card, links),
		acts: fleetActsHtml(card, links, offered, writes),
		pull: card.state === 'pull' || card.state === 'merged' ? card.url : card.pull?.url,
		reads: card.opens === true,
		book,
		lacks
	};
}

// Every card of the page, a Feature's first the one that stands for it
const cardsOf = (all: Features): readonly Card[] => [
	...all.building,
	...all.waiting,
	...all.pull,
	...(typeof all.merged === 'string' ? [] : all.merged),
	...(all.queue ?? []),
	...(all.shelf ?? [])
];

// The drawer's content for every Feature on the Board, kept out of sight in the page. Each event brings it again, so the build in flight stays live; the page's script copies the one a title opens into the drawer.
function drawers(all: Features, links: Links, halt: Halt): Html {
	const cards = cardsOf(all);
	const seen = new Set<string>();
	const out: Html[] = [];
	for (const card of cards) {
		if (seen.has(card.id)) continue;
		seen.add(card.id);
		out.push(drawerHtml(card, links, halt));
	}
	return html`<div class="drawers" hidden>${joinHtml(out)}</div>`;
}

// A link to a Session's own page; nothing for a build that has no Session yet
// `apart`: it opens in a tab of its own, as from the Feature detail panel, which a click on a link would otherwise leave
// `from`: the view the link is in, which the Session's page keeps for its trail
function sessionLink(
	session: string | null,
	text: Html = html`Open this Session`,
	apart = false,
	from?: View
): Html {
	if (session === null || !isSessionId(session)) return html``;
	const tab = apart ? ' target="_blank" rel="noopener"' : '';
	return html`<a class="open" href="${sessionHref(session, from)}"${tab}>${text}</a>`;
}

// The link to a Feature's Logbook on its card and its row, naming the view the card is in; none for a card that names no Feature
const logbookLink = (id: string, links: Links) =>
	id === ''
		? html``
		: html` <a class="open book-link" href="${featureHref(id, undefined, links.from)}" aria-label="Logbook of ${escape(namedId(id, links))}">Logbook</a>`;

// A fold's key: its place on the page and its Feature's build, so a live swap keeps it open and the same Feature in another view keeps its own
const foldKey = (place: string, id: string, at: string) => escape(`${place}:${id}:${at}`);

// A build's cost by stage and by model, folded under `summary`; nothing for a build the ledger has no line of
function costFold(cost: BuildCost | undefined, key: Html, summary: Html): Html {
	if (cost === undefined || cost.stages.length === 0) return html``;
	const row = (name: Html, usd: number, note: string) =>
		html`<div><dt>${name}</dt><dd>${escape(dollars(usd))} <small>${escape(note)}</small></dd></div>`;
	const stages = joinHtml(
		cost.stages.map((s) => row(escape(STAGE_TEXT[s.stage]), s.usd, sessionsText(s.sessions)))
	);
	const models = joinHtml(
		cost.models.map((m) => row(escape(m.model), m.costUsd, `tokens: ${tokensText(m)}`))
	);
	const { unrecorded } = cost;
	let note: Html | '' = '';
	if (cost.models.length === 0)
		note = html`<p class="empty">Models were not recorded for these Sessions.</p>`;
	else if (unrecorded.sessions > 0)
		note = html`<p class="empty">Models were not recorded for ${sessionsText(unrecorded.sessions)}, ${escape(dollars(unrecorded.usd))}.</p>`;
	return joinHtml([
		html`<details class="cost" data-key="${key}"><summary data-fold="${key}">${summary}</summary><div class="split">`,
		html`<p class="split-head">By part of the build</p><dl>${stages}</dl>`,
		html`<p class="split-head">By model</p>${models === '' ? html`` : html`<dl>${models}</dl>`}${note}`,
		html`</div></details>`
	]);
}

const SPLIT_WORDS = 'Cost by part of the build and by model';
const SPLIT_SUMMARY = escape(SPLIT_WORDS);

// A Feature in the Queue: its Ticket count, `k of N` built (closed, or on its open pull request) and its eggs; "?" and no eggs when the count failed; nothing when the Tracker cannot count.
function queuedCard(card: QueuedCard, links: Links): Html {
	const counts = card.ticketCounts;
	let count: Html | '' = '';
	if (counts === null) count = html`<p class="meta count">? Tickets</p>`;
	else if (counts !== undefined) count = progressHtml(card.progress);
	const est = card.estimateMs === null ? html`` : estimateHtml(card.estimateMs);
	// a paused build says so in place of its place: it waits for the pause to end, not for its turn
	const place =
		card.place === undefined || card.answer?.paused !== undefined || card.retry !== undefined
			? html``
			: html`<p class="meta place">${escape(ordinal(card.place))} in line</p>`;
	return nest(
		html`queue`,
		card,
		links,
		count,
		html`${place}${waitsHtml(card, links)}${notesHtml(card)}${pullHtml(card)}${earlierHtml(card)}`,
		est
	);
}

// The one fact a Pull request row says of its pull request: the worst the Code host said, from what stops a merge to what only waits; null when nothing is wrong or nothing is known
// pullBits lists the facts worst first, so the first with a mark is the worst; in its short words, as a row's line is narrow, the drawer saying the whole
function worstBit(lines: PullLines | undefined, conflicts?: ConflictWork): PullBit | null {
	return pullBits(lines, true, conflicts).find((b) => b.kind !== undefined) ?? null;
}

// How long ago a pull request opened, in one unit the browser keeps current ("2h ago"), the exact time in its tooltip; nothing where the page does not know
const openedAgo = (iso: string) =>
	Number.isNaN(Date.parse(iso))
		? html``
		: html`<time class="in" data-since="${escape(iso)}" data-ago datetime="${escape(iso)}" title="opened ${escape(stampText(iso))}"></time>`;

// A Pull request row's second line: draft or published by its mark, the one worst fact, and how long ago it opened; while the page knows it only from a Logbook, that its state is unknown, the reason in the tooltip and the drawer
function pullStatusHtml(card: PullCard): Html {
	const bits = pullBits(card.open);
	const kind = bits.find((b) => b.text === 'draft' || b.text === 'published');
	const worst = worstBit(card.open, card.conflictWork);
	const unsure =
		card.unsure === undefined
			? []
			: [html`<span class="unsure" title="${escape(card.unsure)}">state unknown</span>`];
	const age = openedAgo(card.since);
	const items = [
		...(kind === undefined ? [] : [kind.html]),
		...unsure,
		...(worst === null ? [] : [worst.html]),
		...(age === '' ? [] : [age])
	];
	return items.length === 0 ? html`` : html`<p class="meta facts status">${joinHtml(items)}</p>`;
}

// What a Review hand-back says on a Pull request row: how many Open issues it left and on which axes; the issues themselves are in the drawer and on the Feature's page
function openIssuesSummary(open: readonly OpenIssue[]): string {
	const axes = [
		...new Set(open.flatMap((o) => (o.axis === undefined ? [] : [AXIS_NAMES[o.axis]])))
	];
	const n = open.length;
	return `${String(n)} Open ${n === 1 ? 'issue' : 'issues'}${axes.length === 0 ? '' : ` (${axes.join(', ')})`}`;
}

// A hand-back on a Pull request row (docs/adr/0042): its Cause's label beside Waiting on you's diamond, then one short line of why (its Open issues counted, else its reason's first line, cut); the whole reason, the Open issues and the Next step are in the drawer
function pullBackHtml(back: WaitingCard, leaves?: ReviewLeaves): Html {
	const label = html`<p class="causelabel"><i class="ask-mark" aria-hidden="true"></i>${escape(causeWords(cardCause(back)).label)}</p>`;
	const open = back.handBack?.open ?? [];
	const raw = (back.handBack?.why ?? '').trim().split('\n')[0]?.trim() ?? '';
	const line =
		open.length > 0
			? openIssuesSummary(open)
			: raw.length > CAUSE_MAX
				? `${raw.slice(0, CAUSE_MAX - 1).trimEnd()}…`
				: raw;
	return joinHtml([
		label,
		cardStepsHtml(back),
		line === '' ? html`` : html`<p class="cause">${escape(line)}</p>`,
		leaves === undefined ? html`` : html`<p class="cause">${escape(LEAVES_WORDS[leaves])}</p>`
	]);
}

// Why a pull request with no hand-back asks the person for more than a review, on its Pull request row: its Cause's label beside Waiting on you's diamond, then its move in Muted, as a hand-back's row says its why
function pullAskHtml(cause: Cause): Html {
	const words = causeWords(cause);
	return html`<p class="causelabel"><i class="ask-mark" aria-hidden="true"></i>${escape(words.label)}</p><p class="cause">${escape(words.move)}</p>`;
}

// A Feature whose pull request is open, as a Board row and a Done row: its title, then one line of the worst fact and how long ago it opened, then its one action. A Feature handed back with it open leads with its Cause, and Answer comes first. Its runs, time and cost, Tickets and Steps bar are in the drawer.
function pullRequestCard(card: PullCard, links: Links, lead: Html | '' = '', done = false): Html {
	const back = card.back;
	// in Done, its link stands where a Merged row's does, on its state's line, by its number, as the state's word is "Pull request" already
	const inline = done
		? html`<p class="merged-pr">${pullLinkHtml(card.url, pullNumberHtml(card.url))}</p>`
		: html``;
	const now = html`<p class="label">${escape(STANDING_WORDS.pull)}</p>${inline}${pullStatusHtml(card)}`;
	// its link stands before the Go, which is last on every row
	const leaves = reviewLeaves(card, links);
	const at: ActsAt = {
		...(done
			? { opens: false }
			: { opens: false, pull: card.url, alwaysPull: true, quietPull: true }),
		...(leaves === undefined ? {} : { leaves })
	};
	// a pull request Today counts in Your move with no hand-back (a conflict, red Pull checks, a request for changes) says so on the Board too, with its Cause and the move, so the Board's moves add up to the header's (Laws of UX: Mental Model)
	const asks = !done && back === undefined && asksOfYou(card);
	// no Open the Feature: the row's title opens the drawer (Laws of UX: Occam's Razor)
	const actions =
		back !== undefined
			? waitingAction(back, unblock(back, links), links, at)
			: asks
				? causeActions(card, pullCause(card), null, false, links, at)
				: done
					? html``
					: pullLinkHtml(card.url, html`Open pull request`, true);
	const said =
		back !== undefined ? pullBackHtml(back, leaves) : asks ? pullAskHtml(pullCause(card)) : '';
	return nest(
		back === undefined && !asks ? html`pull` : html`pull handed`,
		card,
		links,
		html``,
		joinHtml([now, waitsHtml(card, links), notesHtml(card)]),
		actions,
		'',
		said,
		lead,
		'',
		true
	);
}

// A Feature whose pull request merged: when and how long ago, the link, and what all its Sessions took, where the ledger has them
function mergedCard(card: MergedCard, links: Links, lead: Html | '' = ''): Html {
	const when = html`merged ${stampHtml(card.at)}${Number.isNaN(Date.parse(card.at)) ? html`` : html`, <time data-since="${escape(card.at)}" data-ago></time>`}`;
	const now = html`<p class="label">${escape(STANDING_WORDS.merged)}</p><p class="merged-pr">${pullLinkHtml(card.url, html`pull request`)} <small>${when}</small></p>`;
	const { total } = card;
	const took =
		total?.ms == null ? html`` : html`<time class="took">${escape(elapsed(total.ms))}</time> `;
	const clock = total === undefined ? html`` : html`${took}${escape(dollars(total.costUsd))}`;
	return nest(
		html`merged`,
		card,
		links,
		html``,
		joinHtml([now, notesHtml(card)]),
		clock,
		'',
		'',
		lead,
		'',
		false,
		true
	);
}

const SHELF_CANNOT = 'Shelf is not available from this Tracker';

// What a Shelf item says of its Tickets: a lone issue is built as itself
const shelfNote = (card: ShelfCard) =>
	card.tickets === 'lone' ? 'Lone issue' : card.tickets === 'none' ? 'no Tickets yet' : '';

// The day a Feature was last updated; nothing when the Tracker gave none
const updatedHtml = (iso: string) =>
	Number.isNaN(Date.parse(iso))
		? html``
		: html`updated <time datetime="${escape(iso)}">${escape(new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' }))}</time>`;

// What a Shelf card says of the Feature's Tickets: it is a lone issue, or has Tickets (the Tracker's list gives no count, and counting costs a read per Feature)
const shelfLine = (card: ShelfCard) => {
	const note = shelfNote(card);
	return note === '' ? 'Has Tickets' : note;
};

function shelfCard(card: ShelfCard, links: Links): Html {
	const updated = updatedHtml(card.updated);
	return nest(
		html`shelf`,
		card,
		links,
		html`<p class="meta count">${shelfLine(card)}</p>`,
		html`${waitsHtml(card, links)}${notesHtml(card)}${earlierHtml(card)}`,
		// the date and Give the Go each a flex item, so they sit apart and the button wraps under the date where the card is narrow
		joinHtml([updated === '' ? html`` : html`<span>${updated}</span>`, giveTheGo(card, links)])
	);
}

// The Shelf lists at most SHELF_MAX Features; the rest are one link to the person's open issues on the Tracker.
function shelfMore(all: Features, lists: Lists, links: Links): Html {
	const more = all.shelfLeftOut;
	if (more <= 0) return html``;
	const text = html`and ${more} more in the Tracker`;
	const href = lists.known && lists.person !== undefined ? links.assigned(lists.person) : null;
	return html`<p class="more">${href === null ? text : html`<a class="ext" href="${escape(href)}" ${EXTERNAL}>${text}</a>`}</p>`;
}

// What the Shelf says in place of Features: why it is not there, or that it is empty; null when it lists some
function shelfEmpty(all: Features, lists: Lists): Html | null {
	if (!lists.known) return lists.empty;
	if (all.shelfCannotList) return html`<p class="empty">${SHELF_CANNOT}</p>`;
	if (all.shelf === undefined) return html`<p class="empty">not read yet</p>`;
	if (all.shelf.length === 0)
		return html`<p class="empty">none${hint(html`Features assigned to you that carry no Signal show here.`)}</p>`;
	return null;
}

// One sentence under each Mat's name: what puts a Feature there
const STANDING_SENTENCES = {
	shelf: 'Yours, with no Go yet. Give the Go to build it.',
	queue: 'Has the Go. Waits for a free Slot.',
	building: 'A Slot holds it. Nightjar is building it now.',
	waiting: 'Needs info, needs a person, or its last build failed.',
	pull: 'Its pull request is open, draft or published.',
	merged: 'Its pull request merged in the last 7 days.'
} as const satisfies Readonly<Record<Standing, string>>;

// Merged starts folded; the page's script keeps what the person chose in the browser
const STARTS_FOLDED: Standing = 'merged';

// A Mat: its dot, name, count, for Pull request how many of its cards have each fact (by its mark), and fold control, the sentence, and its Features. The fold control is a button; its state is `aria-expanded`.
// `also`: a line under the Mat's head, before its Features, as Waiting on you's count of those handed back that stand in Pull request
function group(
	state: Standing,
	count: number | null,
	body: Html,
	tally: Html | '' = '',
	also: Html | '' = ''
): Html {
	const word = escape(STANDING_WORDS[state]);
	const folded = state === STARTS_FOLDED;
	const shown = count === null ? html`` : html`<i class="tally">${count}</i>`;
	const fold = html`<button type="button" class="fold" data-mat="${state}" aria-expanded="${folded ? 'false' : 'true'}" aria-controls="mat-${state}" aria-label="${word} Features"></button>`;
	return html`<section class="mat" data-state="${state}" data-folded="${folded ? 'true' : 'false'}" data-list="${word}"><div class="tab"><h2>${word}</h2>${shown}${tally === '' ? html`` : html`<span class="facts-tally">${tally}</span>`}${fold}</div><p class="sentence">${STANDING_SENTENCES[state]}</p><div class="lines" id="mat-${state}">${also}${body}</div></section>`;
}

// `label` names the button to a screen reader where several stand together
const copyable = (command: string, label?: string) =>
	html`<code>${escape(command)}</code> <button type="button" class="copy" data-copy="${escape(command)}"${label === undefined ? html`` : html` aria-label="${escape(label)}"`}>copy</button>`;

const hint = (inner: Html) => html` <span class="hint">${inner}</span>`;

const OFF = html`<p class="empty">not known while nightjar is off${hint(html`Start it in this repo: ${copyable('nightjar --watch')}`)}</p>`;

function emptyQueue(links: Links): Html {
	const where =
		links.issues === null
			? html``
			: html` <a class="ext" href="${escape(links.issues)}" ${EXTERNAL}>Open the Tracker</a>.`;
	return html`<p class="empty">none${hint(html`Assign a Feature to yourself and give it the Go (<code>${escape(links.signals.go)}</code>).${where}`)}</p>`;
}

// What a waiting Feature needs from the person: which kind of help, and the page to give it on
interface Unblock {
	readonly kind: 'info' | 'person';
	readonly target: string;
	readonly href: string | null;
}

// Which Signal a why names: needs info or needs a person; null for a why that names neither, such as a failed last build
function asksOf(why: string): Asks | null {
	return why === NEEDS_INFO ? 'info' : why === NEEDS_A_PERSON ? 'person' : null;
}

function unblock(card: WaitingCard, links: Links): Unblock | null {
	const first = card.waitingTickets[0];
	const kind = asksOf(first?.why ?? card.why);
	if (kind === null) return null;
	const target = first?.id ?? card.id;
	return { kind, target, href: links.issue(target) };
}

const onTracker = (links: Links) => links.tracker ?? 'the Tracker';

// Ids as a sentence lists them: "#471", "#471 and #480"
function allOf(ids: readonly string[], links: Links): string {
	const names = ids.map((id) => namedId(id, links));
	const last = names.at(-1) ?? '';
	return names.length < 2 ? last : `${names.slice(0, -1).join(', ')} and ${last}`;
}

// The sentence of a Feature handed back with needs info because Tickets of it wait on Blocking Features, which names each one its build recorded: "Another Feature has to merge first: see to Feature #471, then give the Go again."; null for any other waiting Feature, which needs info alone does not tell from
function blockedSentence(card: WaitingCard, links: Links): string | null {
	const ids = card.handBack?.blocking ?? [];
	const first = card.waitingTickets[0];
	if (ids.length === 0 || card.answer?.stranded !== undefined) return null;
	if ((first?.why ?? card.why) !== NEEDS_INFO) return null;
	const one = ids.length === 1;
	return `${one ? 'Another Feature has' : 'Other Features have'} to merge first: see to ${one ? 'Feature' : 'Features'} ${allOf(ids, links)}, then give the Go again.`;
}

// What happened to a waiting Feature and the person's move, in one plain sentence: a Waiting card leads with it and the drawer's move box says the same, above its Next step. Only what the page already knows: a Blocking Feature, its recorded Cause's move, the kind of help a Signal asks for, else the failed build
function remedyText(card: WaitingCard, u: Unblock | null, links: Links): string {
	// the card's label says what the next run does; this says why
	if (card.answer?.stranded !== undefined)
		return 'The run that took it ended without saying how the Feature stands.';
	// needs info for a Blocking Feature is no question to answer
	const blocked = blockedSentence(card, links);
	if (blocked !== null) return blocked;
	// a recorded Cause says the move in the words its Your move row and its Cause's label use
	const cause = card.handBack?.cause;
	if (cause !== undefined && cause !== 'unknown') return causeWords(cause).move;
	if (u === null) return 'Look into why the last build failed, then give the Go again.';
	return u.kind === 'info'
		? 'Nightjar could not go on without an answer: answer what it asked, then give the Go again.'
		: 'Nightjar reached something only a person can do: do it, then give the Go again.';
}

// The Feature or Ticket whose question or fix waits on the Tracker, for the Logbook page's status box: the one the Board's card sends to, and nothing where the page cannot link to it
function asksAt(card: WaitingCard, links: Links): StatusParts['asks'] {
	const id = unblock(card, links)?.target ?? card.id;
	const url = links.issue(id);
	return url === null ? undefined : { id, url, name: onTracker(links) };
}

// The Feature on the Tracker, for the Logbook page's Give the Go where the page writes nothing: nothing where the Tracker has no page for it
const trackerOf = (feature: string, links: Links): GoAction => {
	const url = links.issue(feature);
	return url === null || links.tracker === null ? {} : { tracker: { url, name: links.tracker } };
};

// Where the Board has a Feature that waits on somebody, for the status box of one with no Build recorded here
function standsOf(feature: string, all: Features): PageKnows['stands'] {
	const its = (c: FeatureCard) => c.id === feature;
	const waits = all.waiting.find(its) ?? all.pull.find(its)?.back;
	// the headline says that it waits, so its Signal is left out before the reason a hand-back gave
	const said =
		waits === undefined
			? ''
			: (waits.answer?.stranded === undefined && waits.handBack !== undefined
					? waits.handBack.why
					: waitingSaid(waits, ': ')
				).replace(/[\s.]+$/, '');
	if (waits !== undefined)
		return {
			at: 'waiting',
			why: closed(said.charAt(0).toUpperCase() + said.slice(1)),
			cause: cardCause(waits)
		};
	const queued = all.queue?.find(its);
	if (queued !== undefined) return { at: 'queue', place: queued.place };
	return all.shelf?.some(its) === true ? { at: 'shelf' } : undefined;
}

// Whether no run is on, so a Go waits until the person starts Nightjar
function haltedOf(view: FactoryView): 'off' | 'stopped' | undefined {
	const state = runState(view);
	return state === 'off' || state === 'stopped' ? state : undefined;
}

// The label of a waiting Feature: a button that opens the steps to unblock it, when the page knows them
// `quiet`: the card's recorded Cause says why it waits, so the button that opens the steps says what to do alone, not the Signal's name beside it
function whyHtml(card: WaitingCard, u: Unblock | null, quiet = false): Html {
	const egg = '<i class="egg need"></i>';
	if (u === null) return html`<p class="label">${egg}${escape(card.why)}</p>`;
	const id = escape(card.id);
	const panel = html`help-${id}`;
	return html`<p class="label"><button type="button" class="why" data-help="${id}" data-panel="${panel}" aria-expanded="false" aria-controls="${panel}">${egg}${quiet ? html`` : escape(card.why)}<span>what to do</span></button></p>`;
}

// The steps that put a stopped Feature back in the Queue, in the repo's own Signal names
function helpHtml(card: WaitingCard, u: Unblock | null, links: Links): Html {
	if (u === null) return html``;
	const s = links.signals;
	const id = escape(namedId(u.target, links));
	const where =
		u.href === null
			? id
			: html`<a class="ext" href="${escape(u.href)}" ${EXTERNAL}>${id} on ${escape(onTracker(links))}</a>`;
	const code = (name: string) => html`<code>${escape(name)}</code>`;
	// a recorded Cause other than a question names the move itself, as no comment waits for an answer
	const cause = cardCause(card);
	const steps = [
		html`Open ${where} and read Nightjar's last comment.`,
		cause !== 'unknown' && cause !== 'question'
			? reviewLeaves(card, links) === 'go'
				? html`There is nothing to answer: a Session can fix what the Review left open.`
				: escape(causeWords(cause).move.replace(/,? then give the Go again\.$/, '.'))
			: u.kind === 'info'
				? html`Answer in a comment. Only Trusted comments reach the agent.`
				: html`Do what the comment asks, then say so in a comment.`,
		html`Take ${code(u.kind === 'info' ? s.needsInfo : s.human)} off, put ${code(s.ready)} back on, and give the Go (${code(s.go)}) again.`
	];
	// what happened is the card's plain sentence already; the box holds the how
	return html`<div class="help" id="help-${escape(card.id)}" hidden><ol>${joinHtml(steps.map((x) => html`<li>${x}</li>`))}</ol><p>The next run continues on the same branch and pull request.</p></div>`;
}

// Waiting on you's head says how many Features in Pull request wait on the person (docs/adr/0042): those handed back, and those whose pull request asks more of them than a review, as Today's Your move counts them, so the Board adds up to the header's your move
function handedInPull(all: Features): Html | '' {
	const n = all.pull.filter((c) => c.back !== undefined || asksOfYou(c)).length;
	return n === 0
		? ''
		: html`<p class="also"><i class="ask-mark" aria-hidden="true"></i>+${n} waiting on you, in Pull request</p>`;
}

function board(view: FactoryView, all: Features, lists: Lists, links: Links): Html {
	const on = running(view);
	const { known } = lists;
	const none = (text: Html) => html`<p class="empty">${text}</p>`;
	const queued = !lists.known
		? lists.empty
		: all.queue === undefined
			? none(html`not read yet`)
			: all.queue.length === 0
				? emptyQueue(links)
				: joinHtml(all.queue.map((q) => queuedCard(q, links)));
	const building =
		all.building.length === 0
			? none(html`none`)
			: joinHtml(all.building.map((b) => buildingCard(b, links)));
	const cards = joinHtml(all.waiting.map((c) => waitingCard(c, links)));
	let note: Html | '' = '';
	if (!lists.known) note = lists.empty;
	else if (!all.waitingRead) note = none(html`not read yet`);
	else if (all.trackerCannotList) note = none(html`not available from this Tracker`);
	else if (cards === '') note = none(html`none`);
	const pulls = joinHtml(byHealth(all.pull).map((c) => pullRequestCard(c, links)));
	const shelfCards = joinHtml((all.shelf ?? []).map((c) => shelfCard(c, links)));
	const shelf = shelfEmpty(all, lists) ?? joinHtml([shelfCards, shelfMore(all, lists, links)]);
	const mats: Record<Standing, Html> = {
		waiting: group(
			'waiting',
			waitingTally(all, lists),
			html`${note}${cards}`,
			'',
			handedInPull(all)
		),
		building: group('building', on ? all.building.length : null, building),
		pull: group(
			'pull',
			all.pull.length,
			pulls === '' ? none(html`none`) : pulls,
			pullTally(all.pull, true)
		),
		queue: group('queue', known ? (all.queue?.length ?? null) : null, queued),
		shelf: group('shelf', shelfTally(all, lists), shelf),
		merged: group('merged', mergedTally(all), mergedBody(all, links))
	};
	return joinHtml([
		html`<div class="board"><div class="cols"><div class="left">`,
		html`<div class="head" aria-hidden="true"><span>Feature</span><span>Tickets</span><span>Standing</span><span>Time and cost</span></div>`,
		html`<div class="mats">${joinHtml(BOARD_ORDER.map((s) => mats[s]))}</div>`,
		html`</div></div></div>`
	]);
}

// The most Today's Done shows at once; the page script hides the rest and links the Table
const DONE_SHOWN = 8;

// A Today band's head: its icon on a tile of its hue (by `data-band`), its name, and a count pill where it has one
const bandHead = (band: Html, name: Html, count: number | null, attrs: Html | '' = '') =>
	html`<div class="tab"><i class="bico" aria-hidden="true"></i><h2 id="band-${band}">${name}</h2>${count === null ? html`` : html`<i class="tally"${attrs}>${count}</i>`}</div>`;

// One Feature in Your move: its Cause's icon in its family's hue, its id and title (the title opens the drawer, which holds the whole reason, the Cause's move and the Next step), its Cause's label, the Cause's move, then what its build recorded of why, and the card's own action. Where two or more rows share a move it is said once over them (`sharedMove`), so each row says only what is its own (Laws of UX: Cognitive Load).
// `move` is a sentence of the Feature's own, said on the row in place of its label: a Feature handed back for its Blocking Features is no question to answer, and one whose Cause nothing recorded says its recorded reason. A Cause unknown row says no label, as its family's head is that label.
function yourRow(
	card: FeatureCard,
	cause: Cause,
	action: Html,
	links: Links,
	move: string | null = null,
	// its hand-back's steps as a numbered line, which stands after its Cause's label in place of that Cause's move; nothing for one step
	steps: Html = html``,
	// what its build recorded of why it stopped, its first line; its Cause's move; and whether that move is said once over the rows that share it
	said: { readonly why: string; readonly move: string; readonly shared: boolean } = {
		why: '',
		move: causeWords(cause).move,
		shared: false
	}
): Html {
	const id = card.id === '' ? html`` : html` data-id="${escape(card.id)}"`;
	const act = action === '' ? html`` : html`<div class="act">${action}</div>`;
	// its open pull request's facts, which a Stranded Feature's row shows as a Pull request card does, ending the line so the row's grid stays as it is
	const pullFacts = pullStateHtml(card.pullState);
	const facts = pullFacts === '' ? html`` : html` <span class="cmove">${pullFacts}</span>`;
	// a note's label and its button say to read it, so with a reason beside them the move would say it a third time
	const says = cause === 'note' && said.why !== '';
	// a sentence of the Feature's own stands in place of its Cause's label, which a Blocking Feature's would contradict
	const line =
		move !== null
			? html`<p class="move">${escape(move)}${facts}</p>`
			: cause === 'unknown'
				? facts === ''
					? html``
					: html`<p class="move">${facts}</p>`
				: steps !== ''
					? html`<p class="move"><b class="clabel">${escape(causeWords(cause).label)}</b> ${steps}${facts}</p>`
					: html`<p class="move">${said.shared && said.why !== '' ? html`` : html`<b class="clabel">${escape(causeWords(cause).label)}</b>`}${said.shared || says ? html`` : html` <span class="cdo">${escape(said.move)}</span>`}${said.why === '' ? html`` : html` <span class="cwhy">${withCode(said.why)}</span>`}${facts}</p>`;
	// Done's line names a pull request in Your move by its id and links here
	const anchor = card.id === '' ? html`` : html` id="${yourRowId(card.id)}" tabindex="-1"`;
	// its latest Build's mark and word after the title, as every Feature card shows it; nothing for one with no Build
	const last = card.lastBuild === undefined ? html`` : html` ${lastBuildHtml(card, links, 'span')}`;
	// a fault of its Give the Go, under the row rather than in the button's column, which it would widen over the words (src/browser/go.ts fills it)
	const fault =
		card.id !== '' && links.canGo?.(card.id) === true
			? html`<p class="fresult" data-cgosaid="${escape(card.id)}" hidden></p>`
			: html``;
	return html`<article class="yrow"${id} data-cause="${cause}"${anchor}><i class="cico" aria-hidden="true"></i><p class="who">${feature(card, links)}${last}</p>${line}${act}${fault}</article>`;
}

// What a Your move row says of a Feature whose Cause nothing recorded, in place of a move that points at the drawer: the first line of its recorded reason, else its Next step's first line, else the plain sentence its Waiting card says; null where it has no hand-back, as a pull request the Code host told too little of
function unknownMove(card: WaitingCard | undefined, links: Links): string | null {
	if (card === undefined) return null;
	const first = (text: string | undefined) => (text ?? '').trim().split('\n')[0]?.trim() ?? '';
	const line = first(card.handBack?.why) || first(card.handBack?.next?.[0]);
	if (line === '') return remedyText(card, unblock(card, links), links);
	return line.length > CAUSE_MAX ? `${line.slice(0, CAUSE_MAX - 1).trimEnd()}…` : line;
}

// The longest reason a Your move row says; the drawer holds the whole
const ROW_WHY_MAX = 110;

// What a Your move row says of its own: how many Open issues its Review left, else the first line of the reason its build recorded, cut; empty where nothing recorded one
function rowWhy(back: WaitingCard | undefined, failed?: string | null): string {
	const open = back?.handBack?.open ?? [];
	if (open.length > 0) return openIssuesSummary(open);
	const first = (back?.handBack?.why ?? failed ?? '').trim().split('\n')[0]?.trim() ?? '';
	const cause = back === undefined ? 'unknown' : cardCause(back);
	// a hold for safety names what it holds and is never cut: the files of its Tripwires, or where the secret is
	if (back !== undefined && cause === 'tripwire') {
		const files = [...new Set((back.handBack?.steps ?? []).flatMap((s) => stepFiles(s)))];
		return files.length === 0
			? first
			: `It changes ${files.map((f) => `\`${f}\``).join(', ')}, which a Tripwire guards.`;
	}
	if (cause === 'secretFound') return first.replace(/^Nightjar could not push `[^`]*`: t/, 'T');
	// a Stranded run's last record is half a sentence, as the hand-back says it after its own lead
	if (cause === 'stranded' && first !== '') {
		const said = /^(?:it|the) /.test(first) ? `When the run ended, ${first}` : first;
		return /[.!?…]$/.test(said) ? said : `${said}.`;
	}
	// the Preflight's lead says the Cause's label again
	const line = first
		.replace(/^Preflight: (?:questions|out of reach)\. /, '')
		.replace('leaves these open', 'leaves questions open');
	if (line.length <= ROW_WHY_MAX) return line;
	// cut after a whole word, and never inside a name set as code
	const cut = line.slice(0, ROW_WHY_MAX - 1).replace(/\s+\S*$/, '');
	const whole = cut.split('`').length % 2 === 1 ? cut : cut.slice(0, cut.lastIndexOf('`'));
	return `${whole.trimEnd()}…`;
}

// The move that two or more rows of a Cause share, said once over them
const sharedMove = (cause: Cause, move: string): Html =>
	html`<p class="cshared"><span><b>${escape(causeWords(cause).label)}</b> ${escape(move)}</span></p>`;

// The Causes one fix clears for every Feature they hold: the machine's. A red check, a Tripwire or a secret is each Feature's own to fix, so one press for all of them would start builds nobody has fixed anything for (Laws of UX: Mental Model).
const oneFix = (cause: Cause) =>
	CAUSE_FAMILIES.some((f) => f.family === 'machine' && f.causes.includes(cause));

// Give the Go to every Feature a Cause of the machine's holds, where two or more offer it in place: one button on the family's head that names the Cause and how many, asks on the first press and gives them one after another on the second (src/browser/go.ts), as the Fleet's reason row does.
function goToAll(cause: Cause, cards: readonly FeatureCard[], links: Links): Html {
	const able = cards.filter((c) => c.id !== '' && links.canGo?.(c.id) === true);
	if (able.length < 2 || !oneFix(cause)) return html``;
	const named = able
		.map((c) =>
			c.title === undefined ? namedId(c.id, links) : `${namedId(c.id, links)}, ${c.title}`
		)
		.join('; ');
	const words = `${ACTION_WORDS.giveGo.button} to all ${String(able.length)}: ${causeWords(cause).label}`;
	return html`<span class="goact"><button type="button" class="act go" data-cgoall="${cause}" data-ctargets="${escape(able.map((c) => c.id).join(' '))}" data-cnamed="${escape(named)}" data-cwords="${escape(words)}" title="${escape(named)}">${escape(words)}</button><span class="fresult" data-cgosaid data-call="${cause}" hidden></span></span>`;
}

// A family of Your move: its icon on a tile of its hue, its name and how many rows it holds, with what acts on several of them at once, then its rows, each with its own Cause's icon and label. A `div`, not a `section`, so the band stays the one section.
const causeFamily = (
	family: CauseFamily,
	name: string,
	rows: readonly Html[],
	acts: Html
): Html => {
	const over = rows.length - ROWS_SHOWN;
	// past the first few, the rows wait behind a button that says how many, so what is under the family stays in reach; one row alone is no saving
	const more =
		over < 2
			? html``
			: html`<button type="button" class="act rowsmore" data-cmore="${family}" data-cwords="Show ${over} more" aria-expanded="false">Show ${over} more</button>`;
	const head = html`<h3 id="family-${family}"><i class="fico" aria-hidden="true"></i>${escape(name)} <i class="tally">${rows.length}</i></h3>`;
	return html`<div class="cfam" data-family="${family}" role="group" aria-labelledby="family-${family}">${acts === '' ? head : html`<div class="cfhead">${head}${acts}</div>`}<div class="rows"${over < 2 ? '' : ' data-long'}>${joinHtml(rows)}</div>${more}</div>`;
};

// How many rows of a family stand before the rest fold; the style sheet hides those after it (src/styles/today.css)
const ROWS_SHOWN = 5;

// Today's first band: each Feature in Waiting on you and each pull request that asks the person for more than a review, one row each, grouped by Cause family (CAUSE_FAMILIES), each family's rows in the order of its Causes. Only this band carries Waiting on you's amber.
function todayYours(all: Features, lists: Lists, links: Links): Html {
	// each Cause's rows, drawn once it is known whether they share a move, and the move of each that says its Cause's
	const rows = new Map<Cause, ((shared: boolean) => Html)[]>();
	const moves = new Map<Cause, string[]>();
	const held = new Map<Cause, FeatureCard[]>();
	const add = (
		cause: Cause,
		card: WaitingCard | PullCard,
		row: (shared: boolean) => Html,
		steps: number,
		move: string | null
	) => {
		if (move !== null) moves.set(cause, [...(moves.get(cause) ?? []), move]);
		rows.set(cause, [...(rows.get(cause) ?? []), row]);
		// one that waits for its Blocking Features, or whose hand-back asks more than one step, has another move first, so no press for its Cause gives it the Go
		const back = card.state === 'pull' ? card.back : card;
		if (steps === 1 && (back === undefined || blockedSentence(back, links) === null))
			held.set(cause, [...(held.get(cause) ?? []), card]);
	};
	// a row's move: a Blocking Feature's sentence, else its Cause's, else for a Cause nothing recorded what the Feature itself says
	const moveOf = (cause: Cause, back: WaitingCard | undefined) =>
		(back === undefined ? null : blockedSentence(back, links)) ??
		(cause === 'unknown' ? unknownMove(back, links) : null);
	for (const c of all.waiting) {
		const cause = cardCause(c);
		// no Open the Feature: the row's title opens the drawer
		const action = waitingAction(c, unblock(c, links), links, {
			opens: false,
			leads: true,
			goToo: true,
			...(c.pull === undefined ? {} : { pull: c.pull.url })
		});
		const move = moveOf(cause, c);
		const leaves = reviewLeaves(c, links);
		const said =
			leaves === undefined ? causeMove(cause, c.pull !== undefined) : LEAVES_WORDS[leaves];
		// the row stays in its first step's family, one row however many steps it has
		add(
			cause,
			c,
			(shared) =>
				yourRow(c, cause, action, links, move, cardStepsHtml(c, 'span'), {
					why: rowWhy(c),
					move: said,
					shared
				}),
			cardSteps(c).length,
			move === null && cause !== 'unknown' && cardSteps(c).length === 1 ? said : null
		);
	}
	for (const c of all.pull.filter(asksOfYou)) {
		const cause = pullCause(c);
		const back = c.back;
		const u = back === undefined ? null : unblock(back, links);
		const blocked = back !== undefined && blockedSentence(back, links) !== null;
		// a hand-back's steps, where they lead with the row's Cause
		const steps = back === undefined || cardCause(back) !== cause ? [{ cause }] : cardSteps(back);
		const leaves = cause === 'review' ? reviewLeaves(c, links) : undefined;
		// its pull request is linked on every row, before the Go where the Cause gives it
		const action = causeActions(
			c,
			cause,
			u,
			blocked,
			links,
			{
				opens: false,
				pull: c.url,
				alwaysPull: true,
				...(back?.handBack?.open === undefined ? {} : { open: back.handBack.open }),
				...(back?.settled === undefined ? {} : { settled: back.settled }),
				...(leaves === undefined ? {} : { leaves })
			},
			steps
		);
		const move = moveOf(cause, back);
		const line = stepsLineHtml(steps, back?.handBack?.open ?? [], 'span');
		const said = leaves === undefined ? causeMove(cause, true) : LEAVES_WORDS[leaves];
		add(
			cause,
			c,
			(shared) =>
				yourRow(c, cause, action, links, move, line, {
					why: rowWhy(back, c.failed?.why),
					move: said,
					shared
				}),
			steps.length,
			move === null && cause !== 'unknown' && steps.length === 1 ? said : null
		);
	}
	const groups = joinHtml(
		CAUSE_FAMILIES.flatMap(({ family, name, causes }) => {
			const drawn = causes.flatMap((cause) => {
				const [move, ...others] = moves.get(cause) ?? [];
				const shared =
					move !== undefined && others.length > 0 && others.every((other) => other === move);
				const own = (rows.get(cause) ?? []).map((row) => row(shared));
				return shared ? [html`${sharedMove(cause, move)}${own[0] ?? ''}`, ...own.slice(1)] : own;
			});
			const acts = joinHtml(causes.map((cause) => goToAll(cause, held.get(cause) ?? [], links)));
			return drawn.length === 0 ? [] : [causeFamily(family, name, drawn, acts)];
		})
	);
	const yours = yourMoveOf(all, askedOf(lists));
	const notBuilding = notBuildingGroup(yours.unbuilt, notBuildingGap(lists), links);
	let note: Html | '' = '';
	if (!lists.known) note = lists.empty;
	else if (!all.waitingRead) note = html`<p class="empty">not read yet</p>`;
	else if (groups === '' && notBuilding === '')
		note = html`<p class="empty">Nothing needs you.</p>`;
	return html`<section class="band" data-band="yours" aria-labelledby="band-yours" data-list="Your move">${bandHead(html`yours`, html`Your move`, yours.count ?? null)}<div class="causes">${note}${groups}${notBuilding}</div></section>`;
}

// One item that carries the Go and that a run will not build: its id and title, then the reason and the fix, as `nightjar doctor` says them.
function notBuildingRow(item: NotBuilding, links: Links): Html {
	const href = links.issue(item.id);
	const who = html`<b>${idHtml(item.id, links)}</b> ${escape(item.title)}`;
	const act =
		href === null
			? html``
			: html`<div class="act"><a class="act ext" href="${escape(href)}" ${EXTERNAL} aria-label="${escape(`Open ${namedId(item.id, links)} on ${onTracker(links)}`)}" data-place="tracker">Open on ${escape(onTracker(links))}</a></div>`;
	return html`<article class="yrow" data-not-building="${escape(item.id)}"><i class="cico" aria-hidden="true"></i><p class="who">${who}</p><p class="move" title="${escape(item.why)}">${escape(item.why)}</p>${act}</article>`;
}

// Today's Not building group, in Your move: the same items `nightjar doctor` lists under that heading, which carry the Go and which a run will not build, each with its reason and fix. `items` are those the band has no other row for (`yourMoveOf`), so its count is the sum of its groups'. What the list leaves out (`gap`) is said under the rows, or alone with no row. Empty when there is neither.
function notBuildingGroup(items: readonly NotBuilding[], gap: string | null, links: Links): Html {
	if (items.length === 0 && gap === null) return html``;
	const tally = items.length === 0 ? html`` : html` <i class="tally">${items.length}</i>`;
	const rows =
		items.length === 0
			? html``
			: html`<div class="rows">${joinHtml(items.map((item) => notBuildingRow(item, links)))}</div>`;
	const left = gap === null ? html`` : html`<p class="meta">${escape(gap)}</p>`;
	return html`<div class="cfam" data-family="unbuilt" role="group" aria-labelledby="family-not-building"><h3 id="family-not-building"><i class="fico" aria-hidden="true"></i>${escape(NOT_BUILDING)}${tally}</h3>${rows}${left}</div>`;
}

// A Feature's card in Done carries when it finished, which the page script holds against the window
const doneAt = (at: string, done: 'opened' | 'merged'): Html =>
	html` data-at="${escape(at)}" data-done="${done}"`;

// A pull request in Your move that opened, by when: no card in Done, as a Feature shows in one band only, so Done leaves it out of its count and names it by its id, linked to its row in Your move (`yourRow`'s anchor); the page script shows the ones inside the window
const doneInYours = (c: PullCard, links: Links) => {
	const at = html` data-at="${escape(c.since)}" data-done="opened" data-yours hidden`;
	return c.id === ''
		? html`<span${at}>a pull request</span>`
		: html`<a class="open" href="#${yourRowId(c.id)}" data-to="${yourRowId(c.id)}" title="${escape(`Feature ${namedId(c.id, links)}${c.title === undefined || c.title === '' ? '' : `: ${c.title}`}`)}"${at}>${escape(namedId(c.id, links))}</a>`;
};

// The anchor of a Feature's row in Your move, which Done's line links to
const yourRowId = (id: string): Html => escape(`yrow-${id}`);

// Today's last band: every Feature whose pull request opened or merged, newest first; the page script shows those inside the window since the person left, counts the rows it shows and says the window. A pull request that sits in Your move has no row here and is no part of the count: a line of its own names it by its id, linked to its row there. A pull request whose opening the page cannot date is left out, as it cannot be placed in a window.
function todayDone(all: Features, links: Links): Html {
	const merged = typeof all.merged === 'string' ? [] : all.merged;
	const items = [
		...all.pull
			.filter((c) => c.since !== '')
			.map((c) => ({
				at: c.since,
				row: !asksOfYou(c),
				html: asksOfYou(c)
					? doneInYours(c, links)
					: pullRequestCard(c, links, doneAt(c.since, 'opened'), true)
			})),
		...merged.map((c) => ({
			at: c.at,
			row: true,
			html: mergedCard(c, links, doneAt(c.at, 'merged'))
		}))
	].sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
	// Merged is known only from a Code host that says which pull requests merged
	const unknown =
		all.merged === 'unavailable'
			? html`<p class="meta">Merged is not known: ${MERGED_UNKNOWN}.</p>`
			: all.merged === 'unread'
				? html`<p class="meta">Merged is not known yet: the Code host has not been read.</p>`
				: html``;
	return joinHtml([
		html`<section class="band" data-band="done" aria-labelledby="band-done" id="${DONE_BAND}" tabindex="-1" data-list="Done">`,
		bandHead(
			html`done`,
			html`Done <span data-since>today</span>`,
			items.filter((i) => i.row).length,
			html` data-done-count`
		),
		html`<p class="meta said" data-done-said></p>`,
		// the pull requests that ask the person for more sit in Your move, with no card here: named by id, each linked to its row there; each id has a ", " before it, which the page script shows only between the ids inside the window
		html`<p class="meta said" data-done-yours hidden>${joinHtml(items.filter((i) => !i.row).map((i) => html`<span data-yours-sep hidden>, </span>${i.html}`))} <span data-yours-verb>is</span> in Your move</p>${unknown}`,
		html`<div class="lines">${joinHtml(items.filter((i) => i.row).map((i) => i.html))}<p class="empty" data-done-none hidden>Nothing finished <span data-since>today</span>.</p></div>`,
		html`<p class="more" data-done-more hidden><a class="count" href="#table" data-goto="draftOpened"></a></p>`,
		html`</section>`
	]);
}

// What the run is doing, in words, where Building has no card to say it: off, stopped, or building nothing. When it next looks for work is the run header's to say; a Pause is said once, in the banner at the top of Today.
function runSaid(view: FactoryView, builds: number): Html {
	const state = runState(view);
	// how to start it again is the run header's to say, on every view
	if (state === 'off') return html`<p class="said">Nightjar is off, so nothing is being built.</p>`;
	if (state === 'stopped')
		return html`<p class="said">Nightjar stopped, so nothing is being built.</p>`;
	if (builds > 0) return html``;
	return html`<p class="said">Nothing is being built.</p>`;
}

// The Queue in one line: how many, and the next Feature to build, with a link to the Board's Queue
function queueLine(all: Features, lists: Lists, links: Links): Html {
	const mark = '<i class="sm" data-state="queue"></i>';
	if (!lists.known || all.queue === undefined) return html``;
	// a Feature waiting for its next try is no one the run takes next
	const [next] = all.queue.filter((c) => c.retry === undefined);
	const n = all.queue.length;
	const first =
		next === undefined
			? html``
			: html`; next ${next.id === '' ? html`` : html`${idHtml(next.id, links)} `}${titleHtml(next, links)}`;
	const said =
		n === 0
			? html`The Queue is empty.`
			: html`${n} ${n === 1 ? 'Feature' : 'Features'} in the Queue${first}`;
	return html`<p class="queue">${mark}<span>${said}</span> <a class="open" href="#board">Board</a></p>`;
}

// The Features Nightjar retries after a passing fault, one line each beside the Queue, though each is in it: not Your move, as nothing waits on the person. Each says its Cause, the fault, the try that comes and a countdown to it, and its title opens the drawer.
function retryLines(all: Features, links: Links): Html {
	const mark = '<i class="sm" data-state="queue"></i>';
	return joinHtml(
		(all.queue ?? []).flatMap((c) =>
			c.retry === undefined
				? []
				: [
						html`<p class="queue retry" data-retry="${escape(c.id)}">${mark}<span>${c.id === '' ? html`` : html`${idHtml(c.id, links)} `}${titleHtml(c, links)}: ${retryHtml(c.retry, true)}</span></p>`
					]
		)
	);
}

// What a login of the Login pool is now; a paused one says its limit and until when. Only a run finds out whether a login is signed in, so with none `going` none is called free.
function loginStateHtml({ state, pause }: PoolLoginState, going: boolean): Html {
	if (state === 'signedOut') return html`Signed out, so this run skips it`;
	const unsure = going ? html`` : html`, sign-in not known`;
	if (pause === null) return going ? html`Free` : html`Not paused${unsure}`;
	return html`Paused on ${escape(loginLimitWords(pause))} until ${stampHtml(pause.until)}${unsure}`;
}

// The Login pool, a line for each login in the pool's order: its entry, what it is now and whose it is, or that nothing says whose. Nothing with no pool.
function poolHtml(pool: FactoryView['pool'], going: boolean): Html {
	if (pool === undefined) return html``;
	const lines = pool.map(
		(login) =>
			html`<li data-login="${escape(login.state)}"><b>${escape(login.name)}</b> <span>${loginStateHtml(login, going)}</span> <span class="onto">${escape(claudeAccountWords(login.account ?? { kind: 'unknown' }))}</span></li>`
	);
	return html`<div class="pool"><h3 id="login-pool">Login pool</h3><ul aria-labelledby="login-pool">${joinHtml(lines)}</ul></div>`;
}

// Today's second band: each build in flight as its Board card, what the run is doing where no card says it, the Login pool where there is one, then the Queue in a line
function todayRunning(view: FactoryView, all: Features, lists: Lists, links: Links): Html {
	const on = running(view);
	const cards = joinHtml(all.building.map((b) => buildingCard(b, links)));
	return joinHtml([
		html`<section class="band" data-band="running" aria-labelledby="band-running" id="${BUILDING_BAND}" tabindex="-1" data-list="Building">`,
		// no pill at zero: Building's sentence says nothing builds
		bandHead(
			html`running`,
			html`Building`,
			on && all.building.length > 0 ? all.building.length : null
		),
		runSaid(view, all.building.length),
		cards === '' ? html`` : html`<div class="lines">${cards}</div>`,
		poolHtml(view.pool, on),
		lists.known ? retryLines(all, links) : html``,
		queueLine(all, lists, links),
		html`</section>`
	]);
}

// The heading of a notice: a Pause, settings that do not load, the run already spending past its plan, or a window nearly full.
const noticeName = (
	b: RunBanner
): 'Paused' | 'Settings not loaded' | 'Past your plan' | 'Nearly at a limit' => {
	if (b.kind === 'pause') return 'Paused';
	if (b.settings === true) return 'Settings not loaded';
	return b.overage === true ? 'Past your plan' : 'Nearly at a limit';
};

// What the run says before anything else, as the core says it (`runBanners`): a Pause, and the warning of settings that do not load, of a window that is nearly full or of spending past the plan, quieter. The page works out nothing of them. None while nothing is paused and no warning stands.
function todayBanners(banners: readonly PageBanner[]): Html {
	const pauses = banners.filter((b) => b.kind === 'pause');
	const rest = pauses.slice(1);
	return joinHtml(
		banners
			.filter((b) => !rest.includes(b))
			.map((b) => {
				const name = noticeName(b);
				// where the person puts the file right and sees every other setting, or changes the limit a Pause is on
				let fix = b.setting === undefined ? html`` : html` ${settingLink(b.setting)}`;
				if (b.settings === true) fix = html` <a href="${SETTINGS_PATH}">Open Settings</a>`;
				// a second limit the run is Paused on is said in the same notice, as a paragraph of its own once either says whose limit it is
				const more = b.kind === 'pause' ? rest : [];
				const apart = b.aside !== undefined || more.some((r) => r.aside !== undefined);
				const same = apart ? html`` : joinHtml(more.map((r) => html` ${escape(r.text)}`));
				const next = apart
					? joinHtml(more.map((r) => html`<p>${escape(r.text)}</p>${asideHtml(r.aside)}`))
					: html``;
				return html`<section class="notice" data-notice="${b.kind}" aria-label="${name}"><i class="notice-bar"></i><div><p><b>${name}.</b> ${escape(b.text)}${fix}${same}</p>${asideHtml(b.aside)}${next}</div></section>`;
			})
	);
}

// Whose limit a Pause is on, and how to go on with another Claude account, each command on a line of its own with its copy button beside it
function asideHtml(aside: PauseAside | undefined): Html {
	if (aside === undefined) return html``;
	const commands = aside.commands.map(
		({ command, note }) =>
			html`<li>${copyable(command, `Copy ${command}`)}${note === '' ? html`` : html` <span class="onto">${escape(note)}</span>`}</li>`
	);
	return html`<p class="whose">${escape(aside.whose)}${aside.lead === null ? html`` : html` ${escape(aside.lead)}`}</p>${commands.length === 0 ? html`` : html`<ul class="goon">${joinHtml(commands)}</ul>`}`;
}

// Today, the landing view: what a person who comes back asks, in order. Does anything need me (Your move), what got done since I left (Done), and is it still going (Building). The run's Pause and warnings come first, above Your move.
function today(
	view: FactoryView,
	all: Features,
	lists: Lists,
	links: Links,
	banners: readonly PageBanner[]
): Html {
	return html`<div class="today">${todayBanners(heldBy(view) === 'dailyLimit' ? banners.filter((b) => b.kind !== 'pause') : banners)}${todayYours(all, lists, links)}${todayRunning(view, all, lists, links)}${todayDone(all, links)}</div>`;
}

// Merged's count; none while the Code host cannot say which pull requests merged, or has not been read
const mergedTally = (all: Features) => (typeof all.merged === 'string' ? null : all.merged.length);

// Merged's cards, or why there are none
function mergedBody(all: Features, links: Links): Html {
	const { merged } = all;
	if (merged === 'unavailable') return html`<p class="empty">${MERGED_UNKNOWN}</p>`;
	if (merged === 'unread') return html`<p class="empty">not read yet</p>`;
	return merged.length === 0
		? html`<p class="empty">none</p>`
		: joinHtml(merged.map((c) => mergedCard(c, links)));
}

// Waiting on you's count: shown once its list is read, or a failure stands there
const waitingTally = (all: Features, lists: Lists) =>
	(lists.known && all.waitingRead) || all.waiting.length > 0 ? all.waiting.length : null;

const shelfTally = (all: Features, lists: Lists) =>
	lists.known && all.shelf !== undefined ? all.shelfTotal : null;

// The Table's state filter, in the order a Feature moves
const STATES = STANDINGS.map((s) => [s, escape(STANDING_WORDS[s])] as const);

// no State column: each Standing heads its own rows, and a row sorted among other Standings shows its mark before its title
const COLUMNS = [
	['id', 'Id'],
	['title', 'Title'],
	['time', 'Time'],
	['cost', 'Cost'],
	['outcome', 'Outcome'],
	['progress', 'Progress']
] as const;

// One row per Feature, what needs the person first (PERSON_FIRST), then in Queue order; the page script sorts and filters them in the browser.
function table(all: Features, lists: Lists, links: Links): Html {
	interface Row {
		readonly card: Card;
		readonly state: Standing;
		readonly time: number | null;
		readonly timeText: Html;
		readonly cost: number | null;
		// the cost by stage and by model, and where the build began, when the ledger has its lines
		readonly split?: { readonly cost: BuildCost | undefined; readonly at: string };
		readonly outcome: string;
		readonly outcomeText: Html;
		// the step the person can take on the Tracker, kept beside the outcome so a cut-off outcome never hides it
		readonly action?: Html;
		// a link the row offers but does not ask for (its pull request), shown with its Logbook link on hover or focus
		readonly link?: Html;
		readonly progress: Progress | null;
		// a Pull request row's open pull request, worst first
		readonly health?: PullHealth;
		// in the person's move, as the run header counts it: every Waiting on you row, and a Pull request row handed back or whose pull request asks more than a review
		readonly yours?: boolean;
	}
	// the cell's dollars, opening into the split when there is one
	const costCell = (r: Row) => {
		if (r.cost === null) return html``;
		const fold =
			r.split === undefined
				? html``
				: costFold(
						r.split.cost,
						foldKey('row', r.card.id, r.split.at),
						html`${escape(dollars(r.cost))}<span class="sr">, ${escape(SPLIT_WORDS.toLowerCase())}</span>`
					);
		return fold === '' ? escape(dollars(r.cost)) : fold;
	};
	// gathered in the order a Feature moves, then sorted below
	const rows: Row[] = [];
	for (const card of all.shelf ?? []) {
		const said = [shelfNote(card), ...notesOf(card)].filter((n) => n !== '').join(', ');
		rows.push({
			card,
			state: 'shelf',
			time: null,
			timeText: html``,
			cost: null,
			outcome: said,
			outcomeText: html`${escape(said)} <small>${updatedHtml(card.updated)}</small>${earlierHtml(card)}`,
			progress: null
		});
	}
	// a card's open pull request, in the Outcome cell as on its card: its facts by their marks, or that its state is not read yet
	const pullOutcome = (card: FeatureCard, said: string) => {
		const text = pullStateText(card.pullState);
		const marks = pullStateHtml(card.pullState);
		return {
			outcome: [said, text].filter((s) => s !== '').join(', '),
			marks: marks === '' ? html`` : html` ${marks}`
		};
	};
	for (const card of all.queue ?? []) {
		const pulled = pullOutcome(card, notesOf(card).join(', '));
		rows.push({
			card,
			state: 'queue',
			time: card.estimateMs,
			timeText: tableEstimateHtml(card.estimateMs),
			cost: null,
			outcome: pulled.outcome,
			outcomeText: html`${joinHtml(notesOf(card), html`, `)}${pulled.marks}${earlierHtml(card)}`,
			progress: card.progress
		});
	}
	for (const card of all.building) {
		// its Tickets that wait on the person, as the Waiting rows say why
		const waits = card.waitingTickets
			.map((t) => `${ticketId(t.id, card.id, links)} ${t.title}: ${t.why}`)
			.join('; ');
		// where the build stands, then its Workflow's Steps, each by its mark and name
		const steps = workflowRow(card.doing, card.stepsEnded ?? []);
		const where = [textOf(stepLine(card.doing, links)), steps.text, waits].filter((t) => t !== '');
		// the elapsed time is counted by the browser, so the row stays the same between events
		rows.push({
			card,
			state: 'building',
			time: null,
			timeText: html`<time data-since="${escape(featureStart(card.doing))}"></time>`,
			cost: card.costUsd,
			split: { cost: card.cost, at: featureStart(card.doing) },
			outcome: where.join('; '),
			// the line has room for the Steps by name; where the build stands is in its tooltip, as its eggs and Steps bar show it
			outcomeText: joinHtml([
				steps.html,
				waits === '' ? html`` : html`${steps.html === '' ? '' : '; '}${escape(waits)}`,
				earlierHtml(card)
			]),
			progress: card.progress
		});
	}
	// how long a finished run took, and its cost with the split, for a card that shows one
	const ranFor = (run: Completed | undefined) => {
		const took = run === undefined ? null : tookMs(run.event);
		return {
			time: took,
			timeText: took === null ? html`` : html`<time class="took">${escape(elapsed(took))}</time>`,
			cost: run?.costUsd ?? null,
			...(run === undefined ? {} : { split: { cost: run.cost, at: run.event.at } })
		};
	};
	for (const card of all.waiting) {
		// a recorded Cause says why the build stopped in Today's and the Board's words ("Machine problem"), so the Signal's name and "last build failed" are not said beside it (Laws of UX: Mental Model)
		const cause = card.handBack?.cause;
		const said = [
			cause === undefined
				? waitingSaid(card, ': ')
				: `${causeWords(cause).label}: ${card.handBack?.why ?? ''}`,
			...notesOf(card, false, cause !== undefined)
		].join(', ');
		const pulled = pullOutcome(card, said);
		// a hand-back of several steps lists them, numbered, after what it says
		const steps = cardStepsHtml(card, 'span');
		rows.push({
			card,
			state: 'waiting',
			...ranFor(card.done),
			outcome: pulled.outcome,
			outcomeText: html`${escape(said)}${steps === '' ? html`` : html` ${steps}`}${pulled.marks}${earlierHtml(card)}`,
			action: waitingAction(card, unblock(card, links), links, { opens: false }),
			progress: card.progress,
			yours: true
		});
	}
	for (const card of all.pull) {
		const said = [pullSaid(card), ...notesOf(card)].filter((s) => s !== '').join(', ');
		const runs = card.runs === undefined ? html`` : html` <small>${runsText(card.runs)}</small>`;
		// each fact by its mark, so a conflict or red Pull checks stand out from green ones without reading; what the page cannot tell stays words
		const facts =
			card.unsure === undefined
				? joinHtml(
						// draft or published is left to the link, which says it
						pullBits(card.open, true, card.conflictWork)
							.filter((b) => b.kind !== undefined)
							.map((b) => b.html),
						html` `
					)
				: html`<small>${escape(card.unsure)}</small>`;
		// a pull request in the person's move, handed back or asking more than a review, leads with Waiting on you's diamond, its Cause and why or its move, and the move's button, as the Board's row does, so the Table shows every move the header counts (Laws of UX: Mental Model); its facts stay in the tooltip
		const back = card.back;
		const asks = back === undefined && asksOfYou(card);
		const yours = pullYours(card, links);
		rows.push({
			card,
			state: 'pull',
			health: pullHealth(card.open),
			...ranFor(card.done),
			outcome: yours === undefined ? said : [yours.said, said].filter((x) => x !== '').join('; '),
			outcomeText:
				yours === undefined
					? html`<span class="pfs">${facts}${notesText(card)}${runs}</span>`
					: yours.html,
			...(yours === undefined ? {} : { action: yours.action }),
			link: pullCardLink(card),
			progress: card.progress,
			yours: back !== undefined || asks
		});
	}
	for (const card of typeof all.merged === 'string' ? [] : all.merged) {
		rows.push({
			card,
			state: 'merged',
			time: null,
			timeText: html``,
			cost: null,
			outcome: `merged ${card.at}`,
			// the group says merged; the row says when
			outcomeText: html`<small>${stampHtml(card.at)}</small>`,
			link: pullLinkHtml(card.url, html`pull request`),
			progress: null
		});
	}
	// the lead of a Pull request row in the person's move: its Cause's label beside the diamond, then why it was handed back or the Cause's move, and its button
	function pullYours(
		card: PullCard,
		at: Links
	): { readonly said: string; readonly html: Html; readonly action: Html } | undefined {
		const back = card.back;
		if (back === undefined && !asksOfYou(card)) return undefined;
		const cause = back === undefined ? pullCause(card) : cardCause(back);
		const words = causeWords(cause);
		const open = back?.handBack?.open ?? [];
		const leaves = reviewLeaves(card, at);
		const why =
			back === undefined
				? words.move
				: open.length > 0
					? openIssuesSummary(open)
					: ((back.handBack?.why ?? '').trim().split('\n')[0]?.trim() ?? '');
		const steps = back === undefined ? html`` : cardStepsHtml(back, 'span');
		return {
			said: [words.label, why].filter((x) => x !== '').join(': '),
			html: html`<i class="ask-mark" aria-hidden="true"></i><b class="causelabel">${escape(words.label)}</b> ${steps === '' ? html`` : html`${steps} `}${escape(why)}`,
			action:
				back === undefined
					? causeActions(card, cause, null, false, at, { opens: false })
					: waitingAction(back, unblock(back, at), at, {
							opens: false,
							...(leaves === undefined ? {} : { leaves })
						})
		};
	}
	// what a row's Progress says in its narrow cell (Laws of UX: Cognitive Load): the stage in flight beside the Steps bar, as the Board's row names it, since the eggs count the Tickets; else the count alone, its full words in the tooltip
	const runningNow = (card: Card): Html | '' => {
		const run =
			'stages' in card && card.stages !== undefined
				? card.stages.find((s) => s.state === 'running')
				: undefined;
		return run === undefined
			? ''
			: html`<span class="steprun">${escape(STAGE_TEXT[run.stage])} now</span>`;
	};
	const progressSaid = (card: Card, p: Progress): Html => {
		const now = runningNow(card);
		return now === ''
			? html`${p.built} of ${p.total} ${p.total === 1 ? 'Ticket' : 'Tickets'}`
			: now;
	};
	// a row's Progress: its eggs and their words, else, with no Ticket count, the stage in flight alone after its Steps bar
	const progressCell = (r: Row): Html => {
		if (r.state === 'shelf' || r.state === 'merged') return html`${stepsBar(r.card)}`;
		if (r.progress === null) {
			const now = runningNow(r.card);
			return html`${stepsBar(r.card)}${now === '' ? html`` : html`<p class="meta progress">${now}</p>`}`;
		}
		const tickets =
			r.state === 'building' && r.card.state === 'building' ? r.card.doing.tickets : undefined;
		return html`${progressHtml(r.progress, tickets, progressSaid(r.card, r.progress))}${stepsBar(r.card)}`;
	};
	const label = (state: Standing) => STANDING_WORDS[state];
	const chips = joinHtml(
		STATES.map(([s, name]) => html`<button type="button" data-chip="${s}">${name}</button>`)
	);
	const outcomes = joinHtml(
		OUTCOMES.map(([k, name]) => html`<button type="button" data-pick="${k}">${name}</button>`)
	);
	const head = joinHtml(
		COLUMNS.map(
			([k, name]) =>
				html`<th class="col-${k}"><button type="button" data-sort="${k}">${name}</button></th>`
		)
	);
	// what needs the person first, as the stacked Board; the sort is stable, so each Standing keeps its own order
	// and within Pull request, those to fix before those that are ready
	const healthRank = (r: Row) => (r.health === undefined ? 0 : PULL_HEALTH.indexOf(r.health));
	rows.sort(
		(a, b) =>
			PERSON_FIRST.indexOf(a.state) - PERSON_FIRST.indexOf(b.state) || healthRank(a) - healthRank(b)
	);
	// a head row before each Standing's rows, while the Table keeps its own order: the Standing's mark, name and count, and for Pull request how many of each fact, by its mark; its name is a button that folds the Standing's rows away and back
	const groupHead = (state: Standing, lead: boolean) => {
		const mine = rows.filter((r) => r.state === state);
		// Waiting on you's head says how many in Pull request wait on the person too, as the Board's Mat does, so the Table adds up to the header's your move
		const alsoYours = rows.filter((r) => r.state === 'pull' && r.yours === true).length;
		const tally =
			state === 'pull'
				? pullTally(mine.flatMap((r) => (r.card.state === 'pull' ? [r.card] : [])))
				: state === 'waiting' && alsoYours > 0
					? html`<span class="also">+${alsoYours} waiting on you, in Pull request</span>`
					: html``;
		return html`<tr class="group" data-group="${state}"${lead ? html` data-lead="true"` : html``}><th colspan="${COLUMNS.length}" scope="rowgroup"><span class="gh"><button type="button" class="gfold" data-gfold="${state}" aria-expanded="true"><i class="chev" aria-hidden="true"></i><i class="gm"></i>${escape(label(state))} <span class="gn" data-group-count>${mine.length}</span></button>${tally === '' ? html`` : html`<span class="gt">${tally}</span>`}</span></th></tr>`;
	};
	// who moves next, only where it is not who usually moves in the row's Standing (Nightjar fixing a pull request)
	const moverCell = (r: Row) =>
		r.card.answer?.next === undefined || r.card.answer.next === moverOf(r.state, false)
			? html``
			: moverHtml(r.card, 'span', true);
	// the links every row has, its pull request and its Logbook, kept out of sight until the row is pointed at or focused
	const rowLinks = (r: Row) => {
		const book = logbookLink(r.card.id, links);
		const pull = r.link ?? '';
		return book === '' && pull === '' ? html`` : html`<span class="ra">${pull}${book}</span>`;
	};
	const body = joinHtml(
		rows.map((r, i) =>
			joinHtml([
				i > 0 && rows[i - 1]?.state === r.state ? html`` : groupHead(r.state, i === 0),
				html`<tr data-state="${r.state}"${r.card.lastBuild === undefined ? html`` : html` data-lstate="${r.card.lastBuild.state}"`}${r.health === undefined ? html`` : html` data-health="${r.health}"`}${r.state !== 'waiting' || r.card.answer?.failed === undefined ? '' : ' data-failed="true"'}${r.yours === true ? ' data-yours="true"' : ''} data-order="${i}" data-rank="${PERSON_FIRST.indexOf(r.state)}" data-id="${escape(r.card.id)}" data-named="${r.card.id === '' ? '' : escape(namedId(r.card.id, links))}" data-title="${escape(r.card.title ?? '')}" data-time="${r.time ?? ''}"${r.state === 'building' && r.card.state === 'building' ? html` data-since="${escape(featureStart(r.card.doing))}"` : html``} data-cost="${r.cost ?? ''}" data-outcome="${escape(r.outcome)}" data-progress="${r.progress === null ? '' : r.progress.total === 0 ? 0 : r.progress.built / r.progress.total}" data-built="${r.progress === null ? '' : r.progress.built}">`,
				html`<td>${r.card.id === '' ? html`` : idHtml(r.card.id, links)}</td><td class="col-title"><div class="cell"><i class="gm" title="${escape(label(r.state))}"></i><span class="sr">${escape(label(r.state))}: </span><span class="clip" title="${escape(r.card.title ?? '')}">${titleHtml(r.card, links)}</span>${lastBuildHtml(r.card, links, 'span')}</div></td><td class="col-time">${r.timeText}</td><td class="cost">${costCell(r)}</td><td class="col-outcome"><div class="cell">${moverCell(r)}<span class="clip" title="${escape(r.outcome)}">${r.outcomeText}</span>${r.action === undefined || r.action === '' ? '' : html` ${r.action}`}</div></td><td class="progress"><div class="cell">${progressCell(r)}</div>${rowLinks(r)}</td></tr>`
			])
		)
	);
	let note: Html | '' = '';
	if (!lists.known) note = lists.empty;
	else {
		if (all.trackerCannotList)
			note = html`${note}<p class="empty">Waiting on you is not available from this Tracker</p>`;
		if (all.shelfCannotList) note = html`${note}<p class="empty">${SHELF_CANNOT}</p>`;
	}
	// on a phone the filters fold behind one button that says how many are on, so the first Feature is in the first screen (Laws of UX: Pareto Principle); a filter that matches nothing offers the way back (Choice Overload)
	return html`<div class="table"><button type="button" class="act ffold" data-ffold aria-expanded="false" aria-controls="table-filters">Filters <span data-fon>none on</span></button><div class="filters" id="table-filters" data-filters><div class="chips" role="group" aria-label="Standing"><span class="chips-label">Standing</span>${chips}</div><div class="chips" role="group" aria-label="Outcome"><span class="chips-label">Outcome</span>${outcomes}</div></div><p class="meta" data-shown></p>${note}<div class="scroll" tabindex="0" role="region" aria-label="Feature table" data-list="the Table"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div><p class="empty" data-none hidden>No Feature matches these filters. <button type="button" class="act" data-clear>Clear filters</button></p>${rows.length === 0 ? html`<p class="empty">no Features</p>` : ''}${shelfMore(all, lists, links)}</div>`;
}

const sessionsText = (n: number) => (n === 1 ? html`1 Session` : html`${n} Sessions`);

// Every Feature with a Logbook or ledger lines, the one touched last first, so a Feature off the Board stays reachable.
function allLogbooks(
	found: readonly LogbookListing[],
	titles: ReadonlyMap<string, string>,
	links: Links
): Html {
	const items = joinHtml(
		found.map((f) => {
			const title = titles.get(f.feature);
			return html`<li class="book-item"><a class="open" href="${featureHref(f.feature, undefined, links.from)}">${escape(namedId(f.feature, links))}${title === undefined ? html`` : html` ${escape(title)}`}</a> <small>${sessionsText(f.sessions)}, ${escape(dollars(f.costUsd))}, last ${stampHtml(f.lastAt)}</small></li>`;
		})
	);
	return html`<section id="logbooks"><h2>All Logbooks</h2>${items === '' ? html`<p class="empty">no Logbook yet</p>` : html`<ul>${items}</ul>`}</section>`;
}

// Splits what stays in view (the run's state and numbers) from the content that scrolls beneath it.
const MAIN = html`<!--main-->`;

// Splits the sidebar's counts from the run's state and numbers before them: an event carries the top, then this, then the counts, then the main, and a drawing with no counts part leaves the sidebar's as they are
const SIDE = html`<!--side-->`;

// What the repo's Sessions cost on the local day of `now`, from its ledger.
function spentOn(root: string, now: Date): number {
	const day = localDay(now);
	let sum = 0;
	for (const e of readEntries(ledgerPath(root))) {
		if (localDay(new Date(e.at)) === day) sum += e.costUsd;
	}
	return sum;
}

// Where a Failed or Handed back Build of the repo at `root` ended: the Session that ended it and its last unrecovered failure, read from that Session's Transcript in the repo's own .factory/ (cached while the file is unchanged). The repo's check commands are read once, for the first such Build.
function endedInAt(root: string): (build: Build) => EndedIn | null {
	let check: string[] | undefined;
	return (build) => {
		if (build.endSession === undefined) return null;
		check ??= checkCommands(root);
		return readEndedIn(root, build.endSession, check);
	};
}

// Whether the Tracker shows a Feature as closed, as the last read that went well says: true closed, false open, undefined where the page cannot tell (no read yet, the last read failed, or the Feature was not asked about). Every repo the Fleet lists shares the Home repo's Tracker (docs/adr/0022), so one answer serves them all.
function closedFrom(tracker: TrackerLists | undefined): FleetRepo['closedOf'] {
	if (tracker === undefined || tracker.fault !== null) return () => undefined;
	return (f) => tracker.last?.closed?.get(f);
}

// The Features whose latest Build Failed, was Handed back or was Stopped, in the Home repo and each other recorded repo, each once: the ones a Tracker read asks about, so the Fleet can drop those closed. A repo whose .factory/ cannot be read names none, and the Fleet lists it as it can.
function endedInEvery(root: string, repos: readonly RecordedRepo[]): ItemId[] {
	const ended = new Set<ItemId>();
	for (const at of new Set([root, ...repos.map((r) => r.root)])) {
		try {
			for (const f of endedFeatures(at)) ended.add(f);
		} catch {
			// unreadable: the Fleet says why it lists no more of it
		}
	}
	return [...ended];
}

// The Home repo's name: as the runs recorded it, else as its ledger names it, else its folder's
const homeNameOf = (root: string, fleet: FleetOptions): string =>
	fleet.repos.find((r) => r.root === root)?.name ?? lastRepo(ledgerPath(root)) ?? basename(root);

// The repos the Fleet lists (docs/adr/0022): the Home repo, whose `view` and `all` are the page's own, each other repo the person's runs have built in, read through its own .factory/ and the Tracker the Home repo reads, and each repo that only a Queued Feature names, which the run has not fetched yet. A Feature of the Queue goes to the repo its `**Repo:**` line names, else to the Home repo. A repo whose folder is gone, or whose .factory/ cannot be read, lists the Queued Builds the Tracker names and says why it lists no more.
function fleetRepos(
	root: string,
	view: FactoryView,
	all: Features,
	links: Links,
	tracker: TrackerLists | undefined,
	fleet: FleetOptions
): FleetRepo[] {
	const named = new Map((tracker?.last?.queue ?? []).map((q) => [q.id, q.repo]));
	const queued = (all.queue ?? []).map((c) => ({
		id: c.id,
		...(c.title === undefined ? {} : { title: c.title }),
		repo: named.get(c.id)
	}));
	const homeName = homeNameOf(root, fleet);
	const others = new Map(fleet.repos.filter((r) => r.root !== root).map((r) => [r.root, r.name]));
	const known = [
		{ name: homeName, root, home: true },
		...[...others].map(([at, name]) => ({ name, root: at, home: false }))
	];
	const queues = known.map(() => new Array<(typeof queued)[number]>());
	const unfetched = new Map<string, { name: string; queue: typeof queued }>();
	for (const q of queued) {
		const at = q.repo === undefined ? 0 : known.findIndex((k) => namesRepo(q.repo ?? '', k.name));
		if (at >= 0) {
			queues[at]?.push(q);
			continue;
		}
		// a Feature naming a repo outside the Home repo's project is one the run skips, so the Fleet has no row for it
		const full = q.repo === undefined ? null : inProject(q.repo, homeName);
		if (full === null) continue;
		const key = full.toLowerCase();
		unfetched.set(key, { name: full, queue: [...(unfetched.get(key)?.queue ?? []), q] });
	}
	const standingOf = all.placeOf;
	// a Feature's open pull request's facts, worst first, from its repo's Pull request cards
	const factsIn =
		(pulls: readonly PullCard[]) =>
		(f: string): readonly PullMark[] => {
			const card = pulls.find((c) => c.id === f);
			return card === undefined || card.unsure !== undefined
				? []
				: pullBits(card.open).flatMap((b) => (b.kind === undefined ? [] : [b.kind]));
		};
	// whether a Feature's open pull request asks more of the person than a review, as Today's Your move counts it
	const asksIn =
		(pulls: readonly PullCard[]) =>
		(f: string): boolean =>
			pulls.some((c) => c.id === f && asksOfYou(c));
	const queueOnly = (
		name: string,
		at: string | null,
		problem: 'missing' | 'unreadable' | 'unfetched',
		queue: typeof queued
	): FleetRepo => {
		// the Home repo's answers hold none of this repo's Features: each one it lists is in the Queue, as the Tracker's Queue named it, so it stands there by the Go
		const ids = new Set(queue.map((q) => q.id));
		return {
			name,
			root: at,
			home: false,
			problem,
			compare: () => null,
			builds: queuedOnly(queue),
			spentTodayUsd: 0,
			standingOf: (id) => (ids.has(id) ? { standing: 'queue', because: 'go' } : standingOf(id))
		};
	};
	const repos = known.map((k, i): FleetRepo => {
		const queue = queues[i] ?? [];
		if (k.home) {
			return {
				name: k.name,
				root: k.root,
				home: true,
				problem: null,
				compare: links.compare,
				builds: readBuilds(k.root, view, {
					signals: links.signals,
					queue,
					capOf: capsOf(k.root)
				}),
				spentTodayUsd: spentOn(k.root, fleet.now),
				standingOf,
				closedOf: closedFrom(tracker),
				pullFactsOf: factsIn(all.pull),
				pullAsksOf: asksIn(all.pull),
				conflictGone: all.conflictGone,
				endedIn: endedInAt(k.root)
			};
		}
		if (!existsSync(k.root)) return queueOnly(k.name, k.root, 'missing', queue);
		try {
			const own = readFactory(k.root, {
				now: () => fleet.now,
				...(fleet.alive === undefined ? {} : { alive: fleet.alive })
			});
			// its Features' Standing, with its own Code host's pull requests, so a merged draft reads Merged
			const placed = features(own, listsOf(own, tracker, false), fleet.pullsOf?.(k.root, k.name), {
				publishes: publishes(k.root),
				totals: featureTotals(k.root)
			});
			return {
				name: k.name,
				root: k.root,
				home: false,
				problem: null,
				// its branches are pushed to its own Code host, which its own factory.json names
				compare: (fleet.linksOf ?? ((at) => linksFor(at, null)))(k.root).compare,
				builds: readBuilds(k.root, own, {
					signals: links.signals,
					queue,
					capOf: capsOf(k.root)
				}),
				spentTodayUsd: spentOn(k.root, fleet.now),
				standingOf: placed.placeOf,
				closedOf: closedFrom(tracker),
				pullFactsOf: factsIn(placed.pull),
				pullAsksOf: asksIn(placed.pull),
				conflictGone: placed.conflictGone,
				endedIn: endedInAt(k.root)
			};
		} catch {
			return queueOnly(k.name, k.root, 'unreadable', queue);
		}
	});
	for (const { name, queue } of unfetched.values())
		repos.push(queueOnly(name, null, 'unfetched', queue));
	return repos;
}

// The lists and the one list of Features, each in its one Standing, which every view reads
function placedFeatures(
	root: string,
	view: FactoryView,
	tracker: TrackerLists | undefined,
	opens: boolean,
	code: PullsView | undefined,
	fleet: FleetOptions
) {
	const lists = listsOf(view, tracker, opens);
	const home = homeNameOf(root, fleet);
	const all = features(view, lists, code, {
		publishes: publishes(root),
		totals: featureTotals(root),
		pullsElsewhere: (card) => {
			const named = card.repo ?? repoOfItem(card.id);
			if (named === null || sameRepo(named, home)) return undefined;
			const other = fleet.repos.find((r) => r.root !== root && namesRepo(named, r.name));
			return other === undefined ? undefined : fleet.pullsOf?.(other.root, other.name);
		}
	});
	return { lists, all: withSettled(root, home, code, all) };
}

// The replies the page posted on a Feature's Open issues that still answer its last hand-back
const repliesNow = (root: string, id: string) =>
	sentReplies(
		root,
		id,
		() =>
			(fileLogbook(root).read(id) ?? []).findLast(
				(e) => e.kind === 'handed' && e.ticket === undefined
			)?.at
	);

// Each waiting Feature whose steps a person settles on the page, with what the person has done on them, so its card frees or holds Give the Go as its page does: the picks the page sent or the Code host shows, and the files with a Keep or Undo in its Logbook. A Feature that builds or lives in another repo has neither here, and its page takes neither, so its card holds no Go (docs/adr/0066).
function withSettled(
	root: string,
	home: string,
	code: PullsView | undefined,
	all: Features
): Features {
	const elsewhere = (card: WaitingCard) =>
		[card.repo, repoOfItem(card.id)].some((r) => r != null && !sameRepo(r, home));
	const mark = (card: WaitingCard): WaitingCard => {
		// a lone Review holds the Go until each Choice has its pick, and a lone Tripwire's drawer says a call that is made
		const steps = cardSteps(card);
		if (steps.length < 2 && !steps.some((s) => s.cause === 'review' || s.cause === 'tripwire'))
			return card;
		if (elsewhere(card)) return { ...card, settled: { picked: null, called: null } };
		const picked = new Set([
			...repliesNow(root, card.id).keys(),
			...pickedOnCodeHost(code, card.id)
		]);
		const calls = callsOf(fileLogbook(root).read(card.id) ?? []);
		return { ...card, settled: { picked, called: new Set(calls.keys()), calls } };
	};
	return {
		...all,
		waiting: all.waiting.map(mark),
		pull: all.pull.map((p) => (p.back === undefined ? p : { ...p, back: mark(p.back) }))
	};
}

// The repos the Fleet lists, with their Builds, and the Features that carry the Go, as `renderPanels` reads them with the same arguments: what a press of Give the Go or Take over is checked against when it is posted
function fleetNow(
	root: string,
	view: FactoryView,
	links: Links,
	tracker: TrackerLists | undefined,
	opens: boolean,
	code: PullsView | undefined,
	fleet: FleetOptions
): { repos: FleetRepo[]; goes: Set<string> } {
	const { all } = placedFeatures(root, view, tracker, opens, code, fleet);
	return {
		repos: fleetRepos(root, view, all, links, tracker, fleet),
		goes: new Set((all.queue ?? []).map((c) => c.id))
	};
}

// Which pull requests' conflicts a Conflict fix takes, by the Code host's last read
const conflictsTaken = (root: string, code: PullsView | undefined) =>
	conflictFixes(root, code?.cache?.open.flatMap((p) => (p.fixable === true ? [p.url] : [])) ?? []);

// What every drawing of the page starts from: the Features, each marked with its latest Build, the Fleet's repos, the Features that carry the Go, and the links with what the page may press on each
function drawnFrom(
	root: string,
	view: FactoryView,
	given: Links,
	tracker: TrackerLists | undefined,
	opens: boolean,
	code: PullsView | undefined,
	fleet: FleetOptions
) {
	const { lists, all: placed } = placedFeatures(root, view, tracker, opens, code, fleet);
	// the Fleet's Queued Builds are the Features the Queue holds as the page knows it: none while a stopped run's file is all it has, as the Board's Queue is
	const repos = fleetRepos(root, view, placed, given, tracker, fleet);
	// the Home repo's Builds are read once for the drawing, and every card names its Feature's latest one
	const all = withLastBuilds(placed, lastBuildsOf(repos.find((r) => r.home)?.builds ?? []));
	// the Features with the Go are those the Queue holds, as the page knows it
	const goes = new Set((all.queue ?? []).map((c) => c.id));
	const known: Links = {
		...given,
		fixesConflict: conflictsTaken(root, code)
	};
	const links: Links =
		fleet.actions === true
			? {
					...known,
					canGo: goOffers(repos, goes),
					canCall: true,
					canTakeBack: (id: string) => goes.has(id) && fleet.given?.has(id) === true
				}
			: known;
	return { lists, all, repos, goes, links };
}

// The repo a Feature lives or builds in, where that is not the Home repo: its `**Repo:**` line's, as the Tracker's last read has it; for one on none of those lists, as once it merged, the repo the page's address names with it (`asked`); else its id's
function repoElsewhere(
	home: string,
	last: Upcoming | null | undefined,
	asked: Pick<FactoryAsk, 'feature' | 'repo'>
): (id: string) => string | undefined {
	const named = new Map([
		...(last?.shelf?.features ?? []).map((f) => [f.id, repoNamed(f).repo] as const),
		...[...(last?.queue ?? []), ...(last?.waiting ?? [])].map((f) => [f.id, f.repo] as const)
	]);
	return (id) => {
		const line = named.has(id) ? named.get(id) : id === asked.feature ? asked.repo : null;
		const repo = line ?? repoOfItem(id);
		return repo === null || sameRepo(repo, home) ? undefined : repo;
	};
}

// The Session `id` in the first of `roots` that has its Transcript; null where none has. A Session id is the run's own and names one Session wherever it ran.
function findSession(
	roots: readonly string[],
	id: string,
	cursor: FollowCursor | null,
	alive: (pid: number) => boolean
): { readonly at: string; readonly followed: Followed } | null {
	for (const at of new Set(roots)) {
		const followed = followSession(at, id, cursor, alive);
		if (followed !== null) return { at, followed };
	}
	return null;
}

// Where a Session sits: which Build of its Feature, in which repo, read from the .factory/ that holds it as the Fleet reads the Builds, on each drawing so a Build that began shows at once.
function standsIn(
	at: string,
	followed: Followed,
	home: string,
	code: PullsView | undefined,
	{ repos, now, alive = pidAlive, limits }: Pick<FleetOptions, 'repos' | 'now' | 'alive' | 'limits'>
): SessionWhere {
	const slot =
		followed.state === 'going'
			? (buildOfSession(readStatus(statusPath(at)), followed.session.id) ?? null)
			: null;
	const where = sessionWhere({
		session: followed.session,
		entries: readEntries(ledgerPath(at)),
		builds: () => readBuilds(at, readFactory(at, { alive, now: () => now }), {}),
		book: (feature) => fileLogbook(at).read(feature) ?? [],
		slot,
		repo: repos.find((r) => r.root === at)?.name ?? lastRepo(ledgerPath(at)),
		home: at === home,
		wroteAt: slot === null ? null : transcriptWrote(at, followed.session.id),
		readAt: now.toISOString(),
		...(limits === undefined ? {} : { stuckMs: limits.stuckMs })
	});
	// the draft's facts, as the Code host's last read of the Home repo has them, as its Logbook page reads them
	const read =
		at === home && where.pullUrl !== null
			? code?.cache?.open.find((p) => p.url === where.pullUrl)
			: undefined;
	return read === undefined ? where : { ...where, pullFacts: marksOf(read) };
}

// The Feature's Logbook, which the results tab reads for the Session's work; empty for a Session that works on no Feature.
const bookOfSession = (at: string, where: SessionWhere): readonly LogbookEntry[] =>
	where.feature === null ? [] : (fileLogbook(at).read(where.feature) ?? []);

// The Fleet's actions on the Session's Build, on the Builds its line offers them on: none for a Session of no Feature or no Build, or of a repo the Fleet does not list.
function actionsOnSession(
	at: string,
	where: SessionWhere,
	repos: readonly FleetRepo[],
	goes: ReadonlySet<string>
): FleetAction[] {
	if (where.feature === null || where.build === null) return [];
	const repo = repos.find((r) => r.root === at);
	return repo === undefined ? [] : buildActions(where.feature, where.build, repo, repos, goes);
}

// The Sessions of the Feature `id` recorded at `at`, in the order they started, those a run has going now included
function sessionsAt(at: string, id: string): readonly string[] {
	const status = readStatus(statusPath(at));
	return sessionsInOrder(readEntries(ledgerPath(at)), status === null ? [] : buildsOf(status), id);
}

// The factory (src/ui-factory.ts), drawn from the reads the panels are drawn from: its whole page, its <main> alone, which its event stream sends, and the Session its address names (`session`), as the stream brings it into the place <main> leaves for it (`factorySessionEvents`); null where it names none, or one that is not to be read there. `ask` is what its address asks to list, open and find. `opens`: the page reads a Feature's spec and Tickets from the Tracker. `cursor` is where a stream's follower of that Session is.
export function drawFactory(
	root: string,
	view: FactoryView,
	given: Links,
	tracker: TrackerLists | undefined,
	opens: boolean,
	code: PullsView | undefined,
	fleet: FleetOptions,
	ask: FactoryAsk,
	cursor: FollowCursor | null = null
): {
	readonly page: () => string;
	readonly main: () => string;
	readonly session: () => { readonly update: SessionUpdate; readonly cursor: FollowCursor } | null;
} {
	const { lists, all, repos, goes, links } = drawnFrom(
		root,
		view,
		given,
		tracker,
		opens,
		code,
		fleet
	);
	const home = homeNameOf(root, fleet);
	const elsewhere = repoElsewhere(home, tracker?.last, ask);
	const wall = wallOf(all, askedOf(lists), elsewhere);
	// where the Feature `id` has its Logbook; null for another repo no run has recorded
	const bookAt = (id: string): BookAt | null => {
		const repo = elsewhere(id);
		if (repo === undefined) return { root, view, links, code, repo: null };
		const at = recordedRoot(fleet.repos, root, (name) => sameRepo(name, repo), id);
		if (at === null) return null;
		const pulls = fleet.pullsOf?.(at, repo);
		return {
			root: at,
			view: readFactory(at, {
				...(fleet.alive === undefined ? {} : { alive: fleet.alive }),
				now: () => fleet.now
			}),
			links: {
				...(fleet.linksOf?.(at) ?? linksFor(at, null)),
				fixesConflict: conflictsTaken(at, pulls),
				otherRun: true
			},
			code: pulls,
			repo: fleet.repos.find((r) => r.root === at)?.name ?? repo
		};
	};
	// what settles the steps of the Feature `id` in its box; a guarded file's change is read from the branch its last build worked on
	const here = (id: string, at: BookAt | null, book: LogbookView | undefined): SettlesHere => {
		const doing = at === null ? null : liveBuild(at.view, id);
		const last =
			book === undefined
				? undefined
				: buildsIn(book, doing === null ? null : aliveOf(doing)).at(-1);
		return {
			posts: fleet.replies === true,
			sent: repliesNow(root, id),
			change: (tripwire) => {
				const began = (fileLogbook(root).read(id) ?? []).findLast((e) => e.kind === 'buildStarted');
				return began?.kind !== 'buildStarted' || began.base === undefined
					? null
					: (fleet.changes?.({ branch: began.branch, base: began.base }, tripwire) ?? null);
			},
			watching: ['idle', 'watching'].includes(runState(view)),
			red:
				last === undefined || redCheckOf(last) === undefined
					? null
					: {
							link: placeHere(
								{ group: ask.group, feature: id, repo: at?.repo ?? null, find: ask.find },
								RED_CHECK
							),
							branch: workBranchOf(last)
						}
		};
	};
	const halt = haltOf(view);
	const offers = fleetOffers(repos, goes);
	const onWall = (id: string) => wall.groups.some((g) => g.windows.some((w) => w.id === id));
	const open = (id: string): OpenFeature | undefined => {
		const card = cardsOf(all).find((c) => c.id === id);
		const at = bookAt(id);
		const takes: TakesHere | null =
			at?.repo === null
				? {
						actions: fleet.actions === true ? offers(id) : undefined,
						goOn: goes.has(id),
						canReply: fleet.replies === true,
						sent: repliesNow(root, id)
					}
				: null;
		const read = at === null ? null : openBook(at, id, tracker, ask, takes);
		const lacks =
			read === null
				? noBookWords(card, at === null ? elsewhere(id) : undefined)
				: bookLacks(read.book);
		const opened = openedFeature(
			card,
			links,
			halt,
			offers(id),
			fleet.actions === true,
			here(id, at, read?.book),
			read?.tabs ?? null,
			lacks
		);
		if (opened !== undefined) return opened;
		if (read !== null) {
			const known = wall.groups.every((g) => g.lacks !== 'unread');
			return unlistedFeature(id, read, at?.repo ?? null, known, opens);
		}
		// an item with the Go that a run will not build has a window, which says why, and no card
		return onWall(id)
			? {
					asked: null,
					move: html``,
					under: html``,
					where: html``,
					facts: () => html``,
					takeBack: html``,
					acts: html``,
					pull: undefined,
					reads: opens,
					book: null,
					lacks
				}
			: undefined;
	};
	// The Session `id` in the open Feature, read where that Feature is built, else wherever it ran. `back` is the address the way back to the tabs leads to, which two tries compared keep.
	const readSession = (feature: string, id: string) => {
		const own = bookAt(feature)?.root;
		const roots = [...(own === undefined ? [] : [own]), root, ...fleet.repos.map((r) => r.root)];
		const found = findSession(roots, id, cursor, fleet.alive ?? pidAlive);
		const order = own === undefined ? [] : sessionsAt(own, feature);
		const nth = order.indexOf(id);
		const beside = {
			id,
			at: nth === -1 || order.length < 2 ? '' : `${String(nth + 1)} of ${String(order.length)}`,
			before: nth === -1 ? null : (order[nth - 1] ?? null),
			after: nth === -1 ? null : (order[nth + 1] ?? null)
		};
		const none = (heading: Html, words: Html) => ({
			update: null,
			drawn: (): OpenSession => ({
				...beside,
				live: false,
				found: false,
				stands: '',
				work: '',
				failed: '',
				go: false,
				body: () => html`<header>${heading}</header><p class="empty">${words}</p>`
			})
		});
		if (found === null)
			return none(sessionHeading(id, html`Session not found`), html`${NO_SESSION_TEXT}`);
		const { at, followed } = found;
		const where = standsIn(at, followed, root, code, fleet);
		if (where.feature !== feature) {
			// a Session read under another Feature would say of this one what is not its own
			if (where.feature !== null) {
				const named = escape(namedId(where.feature, links));
				const there = askQuery({
					feature: where.feature,
					repo: where.home ? null : where.repo,
					session: id
				});
				return none(
					sessionHeading(id),
					html`It worked on ${named}, not on this Feature. <a class="open" data-go href="${FACTORY_PATH}${escape(there)}">Open it in ${named}</a>`
				);
			}
			// only a Retro or a Survey is known to work on none: a Session whose run was killed before its ledger line names nothing
			const kind = followed.session.runs.at(-1)?.kind;
			const why =
				kind !== undefined && onNoFeature(kind)
					? 'It worked on no Feature.'
					: 'Which Feature it worked on is not known, as nothing on this machine recorded it.';
			return none(
				sessionHeading(id),
				html`${why} <a class="open" href="${sessionHref(id)}">Open it on its own page</a>`
			);
		}
		const live = followed.state === 'going';
		const env = fleet.env ?? process.env;
		const offered = fleet.actions === true ? actionsOnSession(at, where, repos, goes) : undefined;
		const session = sessionShown(
			followed.session,
			at === root ? given : (fleet.linksOf?.(at) ?? linksFor(at, null)),
			{
				live,
				passages: { env, check: checkCommands(at) },
				where,
				book: bookOfSession(at, where),
				// the Go is given beside the questions it depends on, never over a Session
				...(offered === undefined ? {} : { actions: offered.filter((a) => a !== 'giveGo') })
			}
		);
		const head = sessionHeadPart(session, sessionHeading(id));
		const view = sessionView(session, 'under');
		return {
			update: { update: { head, view, done: !live }, cursor: followed.cursor },
			drawn: (back: string): OpenSession => {
				const copy = copyCommandForSession(at, followed.session, env);
				const tries = triesOf(readEntries(ledgerPath(at)), followed.session);
				const lead = html`${offered === undefined ? '' : SESSION_ACTION_RESULT}${copy === null ? '' : resumeHtml(copy)}${compareHtml(id, tries, `from=factory&${back}`)}`;
				const last = followed.session.runs.at(-1);
				// a running Session has no ledger line yet, so its Slot says what it works on
				const of = last ?? where.running;
				const work =
					of === null
						? ''
						: of.ticket !== null
							? `Ticket ${namedId(of.ticket, links)}`
							: of.kind === null
								? ''
								: KIND_TEXT[of.kind];
				const axis = last?.axis === undefined ? '' : `, ${AXIS_NAMES[last.axis]}`;
				return {
					...beside,
					live,
					found: true,
					stands: live ? 'running' : last === undefined ? '' : outcomeText(last),
					work: `${work}${axis}`,
					failed: failuresShort(session.found),
					go: offered?.includes('giveGo') === true || links.canGo?.(feature) === true,
					body: (filled) =>
						html`<div id="session-head">${filled ? head : ''}</div>${lead}<div id="session-view"${live ? ' class="live"' : ''}>${filled ? view : ''}</div>${live ? FOLLOW_BAR : ''}`
				};
			}
		};
	};
	// one drawing reads the Session once, whichever of its parts is asked for
	let session: ReturnType<typeof readSession> | undefined;
	// whether <main> has a place for it: a Feature the page does not know has none
	let hasPlace = false;
	const sessionAt = () =>
		ask.feature === null || ask.session === null
			? null
			: (session ??= readSession(ask.feature, ask.session));
	const shown = {
		wall,
		session: (back: string) => {
			hasPlace = true;
			return sessionAt()?.drawn(back) ?? null;
		},
		// a Go taken back settles nothing, whatever an address from before it says
		ask: { ...ask, after: ask.after.filter((id) => fleet.given?.has(id) === true) },
		opened: open,
		links,
		run: runState(view),
		building: all.building.length,
		tracker,
		code,
		now: fleet.now
	};
	return {
		page: () => factoryPage(home, APP_HEAD, shown),
		main: () => factoryMain(shown),
		// asked for after `main`, which has the place it goes into
		session: () => (hasPlace ? (sessionAt()?.update ?? null) : null)
	};
}

// The panels, which the page replaces whole each time an event brings new ones.
// `tracker` is what the page read of the Tracker; left out, the page reads no Tracker. `opens`: a Feature's drawer also reads its spec and Tickets from the Tracker. `measures`: the Measures tab and its line on the Overview; left out, the page has neither. `fleet`: the repos the Fleet lists besides this one; left out, it lists this one alone.
export function renderPanels(
	root: string,
	view: FactoryView,
	links: Links = NO_LINKS,
	tracker?: TrackerLists,
	opens = false,
	measures?: MeasuresView | MeasuresGlance,
	code?: PullsView,
	fleet: FleetOptions = { repos: [], now: new Date() }
): Html {
	return drawPanels(root, view, links, tracker, opens, measures, code, fleet).panels;
}

// The panels as `renderPanels` draws them, with the sidebar's counts as they were worked out for them, so the page's first drawing puts the same numbers in the sidebar as the part of each event does
function drawPanels(
	root: string,
	view: FactoryView,
	given: Links,
	tracker: TrackerLists | undefined,
	opens: boolean,
	measures: MeasuresView | MeasuresGlance | undefined,
	code: PullsView | undefined,
	fleet: FleetOptions,
	survey: Omit<SurveyMaking, 'links'> = NO_MAKING
): { panels: Html; counts: SideCounts } {
	const { lists, all, repos, goes, links } = drawnFrom(
		root,
		view,
		given,
		tracker,
		opens,
		code,
		fleet
	);
	// each view's links to a Logbook or a Session name that view, so the page they open leads back to it
	const overviewLinks = inView(links, 'overview');
	const overview = joinHtml(
		[
			week(view),
			// the Measures' line sits under the week's counts, the two the Overview's own figures
			...(measures === undefined ? [] : [measuresLine(measures)]),
			// what needs the person first, as the stacked Board (PERSON_FIRST)
			overviewWaiting(all, lists, overviewLinks),
			current(view, overviewLinks, all.building),
			overviewPull(all, overviewLinks),
			overviewQueue(all, lists, overviewLinks),
			overviewShelf(all, lists, overviewLinks),
			overviewMerged(all, overviewLinks),
			allLogbooks(listLogbooks(root), titlesOf(view), overviewLinks)
		],
		html`
`
	);
	const counts = sideCountsOf(view, all, lists, repos, fleet);
	const panels = joinHtml(
		[
			header(
				root,
				lastRepo(ledgerPath(root)) ?? basename(root),
				view,
				tracker,
				code,
				fleet.now,
				links
			),
			cards(view, all, lists),
			SIDE,
			sideCountsPart(counts),
			MAIN,
			today(view, all, lists, inView(links, 'today'), bannersOf(view, fleet.now)),
			board(view, all, lists, inView(links, 'board')),
			table(all, lists, inView(links, 'table')),
			html`<div class="overview">${overview}</div>`,
			fleetPanel({
				repos,
				standingWords: STANDING_WORDS,
				links,
				// a Build that recorded no title is named as the Board names its Feature, from the Tracker where the run did not say
				titles: titlesOf(view, tracker?.last ?? null),
				now: fleet.now,
				limits: fleet.limits ?? DEFAULT_FLEET_LIMITS,
				...(fleet.sweeps === undefined ? {} : { sweeps: fleet.sweeps }),
				...(fleet.actions === true ? { actions: { goes } } : {})
			}),
			measuresTab(measures),
			// the newest Survey, read again on each drawing, so one written while the page is open shows at the next
			surveyTab(readNewestSurvey(root), { ...survey, links }),
			// the drawer's content for every Feature, after the views, so it takes no room from the columns
			drawers(all, links, haltOf(view))
		],
		html`\n`
	);
	return { panels, counts };
}

// What the sidebar counts as of now, for a page that draws no panels (a Logbook, a Session, the Workflows): the same numbers `drawPanels` works out, from the same reads
function sideCountsNow(
	root: string,
	view: FactoryView,
	links: Links,
	tracker: TrackerLists | undefined,
	opens: boolean,
	code: PullsView | undefined,
	fleet: FleetOptions
): SideCounts {
	const { lists, all } = placedFeatures(root, view, tracker, opens, code, fleet);
	const repos = fleetRepos(root, view, all, links, tracker, fleet);
	return sideCountsOf(view, all, lists, repos, fleet);
}

// Where a page stands in the sidebar: the page itself (`views`), whose script marks the view in view; a Workflow page or its 404 (`workflows`); the Changelog (`changelog`); Settings (`settings`); or a page of one Feature or Session (`none`), which marks no entry
type Place = 'views' | 'workflows' | 'changelog' | 'settings' | 'none';

// The Nightjar that runs, which the sidebar's Changelog link carries for What's new (src/browser/whats-new.ts)
const RUNNING = packageVersion();

// The Changelog link's New mark, shown by What's new after an upgrade until the Changelog is opened; a screen reader hears it as part of the link
const NEW_MARK = html`<span class="side-new" data-new hidden><span aria-hidden="true">New</span><span class="sr">, new entries</span></span>`;

// What the sidebar counts beside its entries, each a number the page already shows elsewhere and counts once: Today's is the Your move count (the run header's, Today's first band), the Fleet's is the health strip's "to look at", the Features in Your move, whose latest Build Failed, or that are Stuck or Costly. Nothing for a count the page does not know yet.
export interface SideCounts {
	readonly moves: number;
	readonly look: number;
	// whether the run builds now, for the bird on the Dusk look's roof (src/styles/dusk.css); the run header says it in words
	readonly building?: boolean;
	// the run's repos, in the order the Repos section lists them (`sideRepos`); left out, the run has the one repo and the sidebar no Repos section
	readonly repos?: readonly SideRepo[];
}

// One repo of the Repos section: how many of its Features are to look at (the health strip's "to look at", for this repo), and why the Fleet lists no more than its Queue when it cannot read it, in the Fleet's own words
export interface SideRepo {
	readonly name: string;
	readonly look: number;
	readonly why: Html | null;
	// which problem it is, for the short word on its entry
	readonly problem?: RepoProblem | null;
	// the Home repo, which leads the list whatever its count, and says so
	readonly home?: boolean;
}

const NO_SIDE_COUNTS: SideCounts = { moves: 0, look: 0 };

// The repos as the section lists them: the Home repo first, then the others by their to-look-at count, highest first, then by name. A repo built in from two folders, a checkout and Nightjar's own clone (docs/adr/0065), is one line, whose count is of both; it has a problem only where no folder of it can be read.
function sideRepos(repos: readonly FleetRepo[], input: Parameters<typeof toLookAtByRepo>[0]) {
	const looks = toLookAtByRepo(input);
	const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
	return reposByName(repos)
		.map((same) => same.find((r) => r.home) ?? same.find((r) => r.problem === null) ?? same[0])
		.sort(
			(a, b) =>
				Number(b.home) - Number(a.home) ||
				(looks.get(b.name) ?? 0) - (looks.get(a.name) ?? 0) ||
				natural(a.name, b.name)
		)
		.map((r): SideRepo => ({
			name: r.name,
			look: looks.get(r.name) ?? 0,
			why: repoProblemWords(r),
			problem: r.problem,
			home: r.home
		}));
}

function sideCountsOf(
	view: FactoryView,
	all: Features,
	lists: Lists,
	repos: readonly FleetRepo[],
	fleet: FleetOptions
): SideCounts {
	const input = { repos, now: fleet.now, limits: fleet.limits ?? DEFAULT_FLEET_LIMITS };
	return {
		moves: yourMoveCount(all, lists) ?? 0,
		look: toLookAtOf(input),
		building: runState(view) === 'watching',
		repos: sideRepos(repos, input)
	};
}

// A count's place on an entry of the sidebar: its mark (Waiting on you's amber diamond, on Today's Your move count only, so the Fleet's to look at, which counts other Features, never reads as the same count disagreeing with itself; the Fleet's is a plain Muted number), the words a screen reader hears in place of the mark and the number, which are hidden from it, and the same words as the number's tooltip, so two counts side by side say what each counts.
interface SideSlot {
	readonly mark: Html;
	readonly words: (n: number) => string;
	readonly of: (counts: SideCounts) => number;
}

// The counts the sidebar holds, one slot each, in the order of their entries; a count joins by its key here, its slot below and its entry in `sidebar`
const SIDE_SLOT_KEYS = ['today', 'fleet'] as const;
type SideSlotKey = (typeof SIDE_SLOT_KEYS)[number];

const SIDE_SLOTS: Record<SideSlotKey, SideSlot> = {
	today: {
		mark: html`<i class="held-mark"></i>`,
		words: (n) => `${String(n)} waiting on you`,
		of: (c) => c.moves
	},
	fleet: {
		mark: html``,
		words: (n) => `${String(n)} to look at`,
		of: (c) => c.look
	}
};

// One slot, `data-count` its key: the mark and the number with the words beside them, or empty at zero, so a quiet run shows nothing. The slot is what the page script replaces, never the entry that holds it.
function countSlot(key: SideSlotKey, counts: SideCounts): Html {
	const slot = SIDE_SLOTS[key];
	const n = slot.of(counts);
	const body =
		n > 0
			? html`<span class="sr">, ${escape(slot.words(n))}</span><span class="cnt${slot.mark === '' ? ' plain' : ''}" aria-hidden="true" title="${escape(slot.words(n))}">${slot.mark}${n}</span>`
			: html``;
	return html`<span data-count="${key}">${body}</span>`;
}

// A repo's slot, keyed `repo:` and its name: the to-look-at count as a plain Muted number, as the Fleet's own, with words for a screen reader, nothing at zero; a repo the Fleet could not read shows the diamond alone with its reason, on the mark for a pointer and in words for a screen reader. `data-look` is the figure the repo select's option writes in its label, which the page script keeps with the slot.
const repoKey = (name: string) => `repo:${name}`;
// the word on the entry of a repo the Fleet cannot read, beside the diamond, short enough for a 176px column; the full sentence is its title and its words for a screen reader
const PROBLEM_SHORT: Readonly<Record<RepoProblem, string>> = {
	missing: 'missing',
	unreadable: 'unreadable',
	unfetched: 'not fetched'
};
function repoSlot(repo: SideRepo): Html {
	const mark = html`<i class="held-mark"></i>`;
	let body = html``;
	if (repo.why !== null)
		body = html`<span class="sr">, ${repo.why}</span><span class="cnt" aria-hidden="true" title="${repo.why}">${mark}<span class="cnt-why">${escape(PROBLEM_SHORT[repo.problem ?? 'unreadable'])}</span></span>`;
	else if (repo.look > 0)
		body = html`<span class="sr">, ${repo.look} to look at</span><span class="cnt plain" aria-hidden="true" title="${repo.look} to look at">${repo.look}</span>`;
	return html`<span data-count="${escape(repoKey(repo.name))}" data-look="${repo.look}">${body}</span>`;
}

// The run's slot in the sidebar's foot: no count and nothing to see or hear, a mark the Dusk look's bird is awake by
const runSlot = (counts: SideCounts): Html =>
	html`<span data-count="run" hidden>${counts.building === true ? html`<i data-building></i>` : html``}</span>`;

// The slots of every count, as one part of an event beside the top and the main; each slot is found on the page by its key, so a count joins by getting a slot here and on its entry
const sideCountsPart = (counts: SideCounts): Html =>
	joinHtml([
		...SIDE_SLOT_KEYS.map((key) => countSlot(key, counts)),
		runSlot(counts),
		// a run with one repo has no Repos section, so no slot for it either
		...((counts.repos ?? []).length > 1 ? (counts.repos ?? []) : []).map(repoSlot)
	]);

// The Repos section: a repo to a line, its name with the shared part of it before the last `/` left to a screen and the full name on hover, each opening the Fleet with its repo in the URL, which the Fleet's script takes over its stored choice (`/?repo=` alone is all repos). At 760px and below the same repos are a native select, which the page script turns into the same address. Only with more than one repo.
function repoSection(repos: readonly SideRepo[]): { list: Html; pick: Html } {
	if (repos.length < 2) return { list: html``, pick: html`` };
	const to = (name: string) => html`/?repo=${escape(encodeURIComponent(name))}#fleet`;
	const shortOf = (name: string) => name.slice(name.lastIndexOf('/') + 1);
	// two repos that share a short name show the part before it too, so they can be told apart
	const dup = (name: string) => repos.filter((o) => shortOf(o.name) === shortOf(name)).length > 1;
	const entries = repos.map((r) => {
		const cut = r.name.lastIndexOf('/') + 1;
		return html`<li><a href="${to(r.name)}" title="${escape(r.name)}" data-repo="${escape(r.name)}"><span class="side-name"><span class="side-org${dup(r.name) ? ' side-dup' : ''}">${escape(r.name.slice(0, cut))}</span>${escape(r.name.slice(cut))}</span>${r.home === true ? html`<span class="side-home">home</span>` : html``}${repoSlot(r)}</a></li>`;
	});
	const options = repos.map(
		(r) =>
			html`<option value="${escape(r.name)}" data-side-opt="${escape(repoKey(r.name))}">${escape(dup(r.name) ? r.name : shortOf(r.name))}${r.look > 0 ? html` (${r.look} to look at)` : html``}</option>`
	);
	return {
		list: html`<p class="side-h" id="side-repos">Repos</p><ul class="side-repos" aria-labelledby="side-repos">${joinHtml(entries)}</ul>`,
		// drawn right after the mark, so it comes first in the compact bar in the source too, and Tab reaches it first
		pick: html`<select class="side-pick" aria-label="Repos" data-side-repos><option value="">All repos</option>${joinHtml(options)}</select>`
	};
}

// The two switches at the sidebar's foot, kept in the browser (src/browser/theme.ts), each choice a pressed button: the look, Quiet (DESIGN.md's own), Dusk (the docs site's colours and typefaces) or Dusk 2 (its sizes, spacing and shapes too), in words; and the theme, System (the machine's scheme), Light or Dark, each an icon with its word for a screen reader and its title
const LOOKS = [
	['quiet', 'Quiet'],
	['dusk', 'Dusk'],
	['dusk2', 'Dusk 2']
] as const;
const THEMES = [
	['system', 'System'],
	['light', 'Light'],
	['dark', 'Dark']
] as const;
const pressed = (first: boolean) => (first ? 'true' : 'false');
const LOOK_SWITCH = html`<div class="theme look" role="group" aria-label="Look">${joinHtml(
	LOOKS.map(
		([key, word]) =>
			html`<button type="button" data-look-set="${key}" aria-pressed="${pressed(key === 'quiet')}">${word}</button>`
	)
)}</div>`;
const THEME_SWITCH = html`<div class="theme" role="group" aria-label="Theme">${joinHtml(
	THEMES.map(
		([key, word]) =>
			html`<button type="button" data-theme-set="${key}" aria-pressed="${pressed(key === 'system')}" title="${word} theme"><span class="sr">${word}</span></button>`
	)
)}</div>`;
const SWITCHES = html`<div class="side-switches">${LOOK_SWITCH}${THEME_SWITCH}</div>`;

// The one navigation of every page, down its left side (a top bar on a narrower window): the mark, the views, the pages, and at its foot the Tracker and the Code host, which open elsewhere, and the look and theme switches. From a page of its own, a view links to the page with its hash. A view with a count carries its slot.
function sidebar(links: Links, place: Place, counts: SideCounts): Html {
	const here = place === 'views';
	const repos = repoSection(counts.repos ?? []);
	const entry = ([view, word]: (typeof VIEWS)[number]) =>
		html`<li><a href="${here ? '' : '/'}#${view}" data-view="${view}"${here && view === FIRST_VIEW ? ' data-on="true" aria-current="page"' : ''}>${word}${view === 'today' || view === 'fleet' ? countSlot(view, counts) : html``}</a></li>`;
	const views = VIEWS.map(entry);
	const away = (href: string | null, text: Html, title: string) =>
		href === null
			? html``
			: html`<li><a class="away" href="${escape(href)}" ${EXTERNAL} title="${escape(title)}">${text}<span class="sr"> (opens in a new tab)</span></a></li>`;
	const out = joinHtml([
		away(links.issues, html`Tracker`, `Open the Features and Tickets on ${onTracker(links)}`),
		away(links.pulls, html`Pull requests`, 'Open the pull requests on the Code host')
	]);
	const factory = html`<ul aria-label="To try"><li><a class="side-factory" href="${FACTORY_PATH}">Try the factory</a></li></ul>`;
	const foot = html`<div class="side-foot">${factory}${out === '' ? html`` : html`<ul aria-label="Elsewhere">${out}</ul>`}${SWITCHES}${runSlot(counts)}</div>`;
	return html`<nav class="side" aria-label="Views and pages"><p class="mark">nightjar</p><ul class="side-quick" aria-label="Main views">${joinHtml(views)}</ul>${repos.pick}<button type="button" class="side-menu" popovertarget="side-in">More</button><div class="side-in" id="side-in" popover><ul id="views" aria-label="Views">${joinHtml(views)}</ul>${repos.list}<ul class="side-pages" aria-label="Pages"><li><a href="${WORKFLOWS_PATH}"${place === 'workflows' ? ' aria-current="page"' : ''}>Workflows</a></li><li><a href="${CHANGELOG_PATH}" data-running="${escape(RUNNING)}"${place === 'changelog' ? ' aria-current="page"' : ''}>Changelog${NEW_MARK}</a></li><li><a href="${SETTINGS_PATH}"${place === 'settings' ? ' aria-current="page"' : ''}>Settings</a></li></ul>${foot}</div></nav>`;
}

// Each view's name in the run header, its icon on a wash of its hue, as the sidebar's current entry is; the page shows the open view's (src/ui-style.ts), which is then the page's one heading, with the repo beside it
const VIEW_HEADS = joinHtml(
	VIEWS.map(
		([v, word]) =>
			html`<span class="view-head" data-place="${v}"><i aria-hidden="true"></i>${word}</span>`
	)
);

// Each view's ? button, in the run header; the page shows the open view's (src/ui-style.ts)
const HOW_BUTTONS = joinHtml(HOW_VIEWS.map((v) => howButton(v, true)));

// Each view's How this works, outside the header so an event that draws the header again leaves an open one be
const howBoxes = () => joinHtml(HOW_VIEWS.map((v) => howBox(shippedHandbook(), v, `/#${v}`)));

const PAGE = (panels: Html, links: Links, counts: SideCounts) => {
	const [before = html``, main = ''] = splitHtml(panels, MAIN);
	// the counts part is in the sidebar already, from the counts it was worked out from
	const [top = ''] = splitHtml(before, SIDE);
	return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${APP_HEAD}
<title>nightjar</title>
${PAGE_STYLE_LINK}
</head>
<body>
<a class="skip" href="#panels">Skip to content</a>
<p id="live" class="sr" role="status"></p>
${sidebar(links, 'views', counts)}
<div id="top">${top}</div>
<div id="scroll" role="region" aria-label="${VIEWS.find(([v]) => v === FIRST_VIEW)?.[1] ?? ''}" tabindex="0"><main id="panels" data-view="${FIRST_VIEW}" tabindex="-1">${main}</main></div>
${howBoxes()}
${FEATURE_DIALOG}
${scriptElement(MORPH_SCRIPT)}
${scriptElement(SCRIPT)}
${scriptElement(TRIPWIRE_SCRIPT)}
${scriptElement(FEATURE_SCRIPT)}
${scriptElement(GLANCE_SCRIPT)}
${scriptElement(WHATS_NEW_SCRIPT)}
${scriptElement(SCROLLERS_SCRIPT)}
</body>
</html>
`;
};

// The browser replaces the panels with each event and counts the clocks itself, so the server pushes only on a change.
const SCRIPT = joinScripts(
	serverValues({
		two,
		elapsed,
		ago,
		countdown,
		VIEWS: VIEWS.map(([v]) => v),
		FIRST_VIEW,
		WINDOWS: WINDOW_DAYS.map(String),
		DEFAULT_WINDOW: String(DEFAULT_WINDOW),
		OUTCOMES: OUTCOMES.map(([k]) => k),
		STARTS_FOLDED
	}),
	browserScript('morph'),
	FLEET_SCRIPT,
	SURVEY_SCRIPT,
	browserScript('rows'),
	browserScript('go'),
	browserScript('page')
);

// The page's glance: the tab's title and icon, the cards that land on a live event, and Today's window since the person left. The panels script calls glanceBefore and glanceAfter around each swap.
const GLANCE_SCRIPT = joinScripts(
	serverValues({ windowStart, sinceText, doneText, tabTitle, tabIcon, DONE_SHOWN }),
	browserScript('glance')
);
// The Logbook's live updates (src/browser/logbook.ts), which the Logbook page starts over its content: each event brings the page's content again, and the folds the person opened and the link they were on stay as they were.
const LOGBOOK_SCRIPT = joinScripts(
	serverValues({ two, elapsed }),
	browserScript('morph'),
	browserScript('logbook')
);

// a Feature page that posts a person's pick on their Open issues (docs/adr/0054)
const REPLY_SCRIPT = browserScript('reply');

// a Feature page that posts a person's call on a Tripwire, Keep this change or Undo it (docs/adr/0066)
const TRIPWIRE_SCRIPT = browserScript('tripwire');

// The script that follows a running Session, each event bringing the head again, which `swapIn` morphs in, and what changed of the Transcript view (src/browser/session.ts). It runs after the Transcript's script (TRANSCRIPT_SCRIPT), which selects a line and answers the keys.
const SESSION_SCRIPT = joinScripts(
	serverValues({ two, elapsed, ago, viewPatched }),
	browserScript('morph'),
	browserScript('session')
);

// Every page marks what is new in the Changelog since this browser last opened it (src/browser/whats-new.ts), after the sidebar is drawn, comparing versions by the server's own `isOlder`.
export const WHATS_NEW_SCRIPT = joinScripts(
	serverValues(VERSION_FUNCTIONS),
	browserScript('whats-new')
);
// Every page of its own runs this first: its region leaves the tab order when the whole page scrolls, a copy button copies, and What's new marks the Changelog.
const SHELL_SCRIPT = joinScripts(browserScript('shell'), WHATS_NEW_SCRIPT);
// the Handbook's sidebar: its Contents as a sheet on a narrow window, the open Article and the section being read marked, and its filter (src/browser/handbook.ts)
const HANDBOOK_SCRIPT = browserScript('handbook');
// a term's definition beside the word, where an Article links one (src/browser/term-popover.ts, ADR 0053)
const TERM_SCRIPT = browserScript('term-popover');

// A page of its own, in the Board's stylesheet: the sidebar every page has, and what the page shows. `events` is where a live page gets its content again, `scripts` what it runs to take it (each in a tag of its own), and `place` which entry of the sidebar it is.
function shell(
	title: string,
	region: Html,
	main: Html,
	links: Links,
	{
		events = null,
		// a live Logbook page takes its content with these; a page with no events runs only the ones it names
		scripts = events === null ? [] : [MORPH_SCRIPT, LOGBOOK_SCRIPT, MAP_SCRIPT, TABS_SCRIPT],
		place = 'none',
		actions = '',
		trail = '',
		counts = NO_SIDE_COUNTS,
		help = null,
		side = null,
		after = html``
	}: {
		events?: Html | null;
		scripts?: readonly Script[];
		place?: Place;
		// what the sidebar counts as of the request: a page of its own has no event that brings new ones
		counts?: SideCounts;
		// what the page does for the person, apart from the links that move between pages: in a strip of their own over the content, which a live page never redraws
		actions?: Html | '';
		// the way back to where the person came from (src/ui-trail.ts), at the left of the same strip, which is the page's head
		trail?: Html | '';
		// the place whose How this works the ? button at the strip's end opens, and the page's own path for the Handbook's way back
		help?: { readonly place: HowPlace; readonly from: string } | null;
		// a sidebar in place of the page's own, as the Handbook's
		side?: Html | null;
		// what stands after the content, outside every landmark, as the Handbook's Search dialog
		after?: Html;
	} = {}
): Html {
	const box = help === null ? html`` : howBox(shippedHandbook(), help.place, help.from);
	const ask = box === '' || help === null ? '' : howButton(help.place);
	const bar =
		trail === '' && actions === '' && ask === ''
			? html``
			: html`<div class="pagebar">${trail}${actions === '' ? '' : html`<div class="pagebar-do" role="group" aria-label="Case file">${actions}</div>`}${ask}</div>`;
	return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${APP_HEAD}
<title>${escape(title)}</title>
${PAGE_STYLE_LINK}
</head>
<body>
<a class="skip" href="#panels">Skip to the ${region}</a>
${side ?? sidebar(links, place, counts)}${bar}
<div id="scroll" role="region" aria-label="${region}" tabindex="0"><main id="panels" tabindex="-1"${events === null ? '' : html` data-events="${events}"`}>${main}</main></div>
${box}${after}${scriptElement(SHELL_SCRIPT)}
${joinHtml(scripts.map((s) => html`${scriptElement(s)}\n`))}</body>
</html>
`;
}

// When a Session's Transcript was last written, as the Fleet reads a Build's last activity (src/builds.ts); null before its first line.
function transcriptWrote(root: string, id: string): string | null {
	try {
		return new Date(statSync(join(logsPath(root), `${id}.jsonl`)).mtimeMs).toISOString();
	} catch {
		return null;
	}
}

// A page of one Session, or of two compared, running only the scripts it names.
const sessionShell = (
	title: string,
	main: Html,
	links: Links,
	scripts: readonly Script[] = [],
	counts: SideCounts = NO_SIDE_COUNTS,
	trail: Html | '' = '',
	help: { readonly place: HowPlace; readonly from: string } | null = null
) => shell(title, html`Session`, main, links, { scripts, counts, trail, help });

const headField = (name: Html, value: Html) => html`<div><dt>${name}</dt><dd>${value}</dd></div>`;

// A running Session the ledger has no line for yet, as the Slot that holds it says: its Feature and Ticket and the kind of work, where the Slot names one.
function runningRun(running: RunningSession, links: Links): Html {
	const ticket =
		running.ticket === null
			? html`the whole Feature`
			: ticketIdHtml(running.ticket, running.feature, links);
	return html`<section class="run"><dl>${headField(html`Feature`, idHtml(running.feature, links))}${headField(html`Ticket`, ticket)}${running.kind === null ? '' : headField(html`Kind`, escape(KIND_TEXT[running.kind]))}</dl></section>`;
}

// The tool calls a Session's settings refused, each in <code>, with where to allow one, or that one writing to a file cannot be; nothing when none was. `hide` hides a secret a refused call holds, as the Session page's timeline hides it.
function refusedField(
	refused: readonly string[] | undefined,
	hide: (text: string) => string = (text) => text
): Html {
	if (refused === undefined || refused.length === 0) return html``;
	const calls = joinHtml(
		refused.map((c) => html`<code>${escape(hide(c))}</code>`),
		html` `
	);
	const toFile = refused.filter((c) => staysDenied(c) === 'redirect').length;
	const why = [
		...(toFile > 0
			? [
					html`A Session may not write a command's output to a file with <code>&gt;</code>, even for a command in <code>allowedCommands</code>`
				]
			: []),
		...(toFile < refused.length
			? [
					html`${toFile > 0 ? html`The rest: not` : html`Not`} allowed by this Session's settings: see <code>allowedCommands</code> in <code>factory.json</code>`
				]
			: [])
	];
	return html`<div class="refused"><dt>Refused</dt><dd>${calls}${hint(joinHtml(why, html`. `))}</dd></div>`;
}

// One ledger line of a Session: its Feature and Ticket, the kind of work, how it ended, the tool calls it had refused (their secrets hidden by `hide`), what it cost and how long it ran. `where` says which Build it belongs to, so its Logbook link opens there; `book` false leaves that link out, on a page whose trail already holds it.
function sessionRun(
	run: SessionView['runs'][number],
	links: Links,
	where: SessionWhere | null,
	hide: (text: string) => string,
	withBook = true
): Html {
	let about: Html | '' = '';
	let book: Html | '' = '';
	// a Retro or a Survey works on no Feature, so it names none and has no Logbook to open
	if (!onNoFeature(run.kind)) {
		const ticket =
			run.ticket === null ? html`the whole Feature` : ticketIdHtml(run.ticket, run.feature, links);
		about = html`${headField(html`Feature`, idHtml(run.feature, links))}${headField(html`Ticket`, ticket)}`;
		if (withBook)
			book = html`<p class="more"><a class="open" href="${sessionLogbookLink(run.feature, where, links.from)}">Open the Logbook of ${escape(namedId(run.feature, links))}</a></p>`;
	}
	return html`<section class="run"><dl>${about}${headField(html`Kind`, escape(KIND_TEXT[run.kind]))}${run.axis === undefined ? '' : headField(html`Axis`, escape(AXIS_NAMES[run.axis]))}${endFields(run, hide)}</dl>${book}</section>`;
}

// What a Review's ledger line records as its outcome is its verdict, one word; the head says it as a sentence, so "changes" beside done's green disc reads as the Review done and asking for changes, not as the Feature approved.
const VERDICT_WORDS: Readonly<Record<string, string>> = {
	approve: 'done: approved',
	changes: 'done: asked for changes'
};

const outcomeText = (run: SessionView['runs'][number]): string =>
	run.kind === 'review' ? (VERDICT_WORDS[run.outcome] ?? run.outcome) : run.outcome;

// How one ledger line ended: its outcome, led by that end's mark (read as the Measures read it: done, failed, stopped, paused, questions, gave up), what it cost, how long it ran and the tool calls it had refused.
function endFields(run: SessionView['runs'][number], hide: (text: string) => string): Html {
	return joinHtml([
		html`<div><dt>Outcome</dt><dd data-end="${sessionEndOf(run)}">${escape(outcomeText(run))}</dd></div>`,
		headField(html`Cost`, escape(dollars(run.costUsd))),
		run.durationMs === undefined
			? html``
			: headField(html`Duration`, escape(elapsed(run.durationMs))),
		run.login === undefined ? html`` : headField(html`Login`, escape(run.login)),
		refusedField(run.refused, hide)
	]);
}

// A Tool call's line is `Tool: argument` (src/session-render.ts); the tool's name is set apart so an Edit stands out from a run of Bash.
function toolName(text: string): string {
	const at = text.indexOf(': ');
	return at === -1 ? text : text.slice(0, at);
}

// The tools whose call changes a file in the worktree: a Passage with one is marked with a Muted square.
const CHANGING_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);

// How a Passage is marked in the Transcript's gutter, in the Logbook's marks: a red ring with a cross where a Tool call failed, a Muted square where it changed a file, else a grey dot. The Passage the Coding agent is on while the Session runs gets Building's half ring from the stylesheet.
function passageMark(calls: readonly SessionView['lines'][number][]): '' | ' failed' | ' changed' {
	if (calls.some((c) => c.failed === true)) return ' failed';
	if (calls.some((c) => c.kind === 'tool' && CHANGING_TOOLS.has(toolName(c.text))))
		return ' changed';
	return '';
}

// What a fold of Tool calls says while closed: how many, then each tool and its count in the order first used, then how many failed ("3 Tool calls · Bash ×2, Edit · 1 failed"; the dots are the stylesheet's).
function tallyHtml(calls: readonly SessionView['lines'][number][]): Html {
	const counts = new Map<string, number>();
	for (const call of calls) {
		if (call.kind !== 'tool') continue;
		const name = toolName(call.text);
		counts.set(name, (counts.get(name) ?? 0) + 1);
	}
	const n = [...counts.values()].reduce((a, b) => a + b, 0);
	const failed = calls.filter((c) => c.failed === true).length;
	const bad = failed === 0 ? html`` : html` <em>${failed} failed</em>`;
	if (n === 0) return html`Output${bad}`;
	const each = joinHtml(
		[...counts].map(([name, c]) => escape(c === 1 ? name : `${name} ×${String(c)}`)),
		html`, `
	);
	return html`${n} tool ${n === 1 ? 'call' : 'calls'} <small>${each}</small>${bad}`;
}

// A Helper's Moves nested under the `Agent` call that started them: its own list, in its own treatment (`.helper` in the stylesheet).
function helperHtml(moves: readonly SessionView['lines'][number][]): Html {
	if (moves.length === 0) return html``;
	const items = moves.map((m) =>
		m.kind === 'text'
			? html`<li class="said"><p dir="auto">${escape(m.text)}</p></li>`
			: callItem(m, [])
	);
	return html`<ol class="helper" aria-label="Helper's moves">${joinHtml(items)}</ol>`;
}

function callItem(
	line: SessionView['lines'][number],
	helped: readonly SessionView['lines'][number][]
): Html {
	if (line.kind === 'tool') {
		const name = toolName(line.text);
		const rest = line.text.slice(name.length + 2);
		const change = CHANGING_TOOLS.has(name) ? ' change' : '';
		// a call the Session's settings refused is tagged, so it reads apart from a call that ran and failed
		const refused = line.refused === true ? ' refused' : '';
		const tag = line.refused === true ? ' <span class="tag">refused</span>' : '';
		return html`<li class="call${change}${refused}" data-tool="${escape(name)}"><b>${escape(name)}</b>${rest === '' ? html`` : html` ${escape(rest)}`}${tag}${helperHtml(helped)}</li>`;
	}
	// a failure that printed nothing has nothing to unfold
	if (line.text === '')
		return html`<li class="out failed"><span>Failed <small>no output</small></span></li>`;
	const count = line.text.split('\n').length;
	const lines = html`<small>${count} ${count === 1 ? 'line' : 'lines'}</small>`;
	if (line.failed === true) {
		return html`<li class="out failed"><details><summary>Failed ${lines}</summary><pre dir="auto">${escape(line.text)}</pre></details></li>`;
	}
	return html`<li class="out"><details><summary>Output ${lines}</summary><pre dir="auto">${escape(line.text)}</pre></details></li>`;
}

// The list items of Transcript lines in the shared rendering, one per Passage: what the Coding agent said, then the Tool calls it made before it next spoke, folded under a count of them, each result folded again. The words say what the Session was doing; the calls are how. Tool calls before any words are a Passage with none (`cont`).
function transcriptItems(lines: SessionView['lines']): Html {
	const passages: { text: string | null; calls: SessionView['lines'][number][] }[] = [];
	// a Helper's Moves wait under the id of the call that started them
	const helped = new Map<string, SessionView['lines'][number][]>();
	for (const line of lines) {
		if (line.helper !== undefined) {
			helped.set(line.helper, [...(helped.get(line.helper) ?? []), line]);
			continue;
		}
		const last = passages.at(-1);
		if (line.kind === 'text') passages.push({ text: line.text, calls: [] });
		else if (last === undefined) passages.push({ text: null, calls: [line] });
		else last.calls.push(line);
	}
	return joinHtml(
		passages.map(({ text, calls }) => {
			// the Coding agent may answer in a right-to-left language: its words take their own direction
			const said = text === null ? html`` : html`<p dir="auto">${escape(text)}</p>`;
			const work =
				calls.length === 0
					? html``
					: html`<details class="calls"><summary>${tallyHtml(calls)}</summary><ol>${joinHtml(calls.map((c) => callItem(c, c.id === undefined ? [] : (helped.get(c.id) ?? []))))}</ol></details>`;
			return html`<li class="say${text === null ? ' cont' : ''}${passageMark(calls)}">${said}${work}</li>`;
		})
	);
}

function transcriptHtml(lines: SessionView['lines']): Html {
	if (lines.length === 0) return html`<p class="empty">${NO_TRANSCRIPT_TEXT}</p>`;
	return html`<ol class="log" aria-label="Transcript">${transcriptItems(lines)}</ol>`;
}

const NO_TRANSCRIPT_TEXT = 'The Transcript has nothing to show yet.';

// How long a running Session has run and when it last wrote a line, so a page left open tells a Session at work from one that hangs: the Session page's script ticks both, and once the newer of the two passes the person's Stuck limit says Stuck in the status beside them, as the Fleet would.
function aliveHtml(alive: Alive): Html {
	const limit = html` data-stuck="${alive.stuckMs}"`;
	const now = Date.parse(alive.readAt);
	// each figure is written as of the page's read, so it reads before the script ticks it and with no script at all
	const since = (at: string, said: (ms: number) => string) => escape(said(now - Date.parse(at)));
	const wrote =
		alive.wroteAt === null
			? ''
			: html` · last line <time data-since="${escape(alive.wroteAt)}" data-ago datetime="${escape(alive.wroteAt)}"${limit}>${since(alive.wroteAt, ago)}</time>`;
	const quiet = now - Date.parse(alive.wroteAt ?? alive.startedAt) >= alive.stuckMs;
	const minutes = Math.round(alive.stuckMs / 60_000);
	const stuck = quiet
		? html`<i class="tmark" data-trouble="stuck"></i>Stuck<span class="sr">: nothing written to its Transcript for ${minutes} minutes or more</span>`
		: '';
	return html`<span class="alive">for <time data-since="${escape(alive.startedAt)}" datetime="${escape(alive.startedAt)}"${alive.wroteAt === null ? limit : ''}>${since(alive.startedAt, elapsed)}</time>${wrote}</span><span class="stuck" role="status" data-minutes="${minutes}"${quiet ? html` title="Nothing written to its Transcript for ${minutes} minutes or more"` : ''}>${stuck}</span>`;
}

// That a Session is running, for how long, and when it last wrote; nothing on one that is not. `role` makes it a status on a page that follows it.
function runningHtml(live: boolean, where: SessionWhere | null, role: Html = html``): Html {
	if (!live) return html``;
	const alive = where?.alive ?? null;
	return html` <span class="state"${role}>running</span>${alive === null ? '' : aliveHtml(alive)}`;
}

// What a Session's page shows, worked out once from what the page read. Its head, its Transcript and its results are each drawn from it alone (`sessionHeadPart` and the ones after it), so a page may draw one and not the rest; the Session page and each event of its stream (`sessionUpdate`) are put together from the same ones.
export function sessionShown(
	session: SessionView,
	links: Links = NO_LINKS,
	{
		live = false,
		passages = { env: {}, check: [] },
		where = null,
		book = [],
		actions
	}: Pick<SessionPageOptions, 'live' | 'passages' | 'where' | 'book' | 'actions'> = {}
) {
	return {
		session,
		links,
		live,
		where,
		// the environment whose secrets the refused calls hide, as the Passages hide them
		env: passages.env,
		// the Fleet's actions on the Session's Build (`buildActions`); undefined where the page writes nothing
		actions,
		// what the check said of its work, whose latest red the head leads with
		results: sessionResults(book, session.id, passages.env),
		// its Passages, whose failed Tool calls the head counts by class under that red
		found: sessionPassages(session.transcript, passages)
	};
}
type SessionShown = ReturnType<typeof sessionShown>;

// The head alone, what `/sessions/<id>` shows above the Transcript: the header, which says running while the Session is followed, the Fleet's actions offered on its Build, the latest red Result, the line counting its failed Tool calls by class, the ledger's lines for it, and where it sits (its repo and branches, which Build and try it is, its model, and the links on from it). A fact `where` lacks is left out.
export function sessionHeadPart(
	{ session, links, live, where, env, actions = [], results, found }: SessionShown,
	// the heading, which a page that shows more than the Session draws as one of its own (`sessionHeading`)
	heading: Html = html`<h1>Session <span>${escape(session.id)}</span></h1>`
): Html {
	let runs: Html;
	const last = session.runs.length - 1;
	const hide = secretHider(env);
	if (session.runs.length > 0)
		runs = joinHtml(
			session.runs.map((r, i) =>
				// the Build is the newest line's: an older line of a resumed Session keeps the page's Logbook link
				sessionRun(
					r,
					links,
					where === null || i === last ? where : { ...where, build: null },
					hide,
					// a page whose trail runs through this Feature's Logbook needs no second link to it
					(where?.feature ?? null) !== r.feature
				)
			)
		);
	else if (live) {
		const running = where?.running ?? null;
		runs = html`${running === null ? '' : runningRun(running, links)}<p class="empty">Its outcome and cost are recorded once it ends.</p>`;
	} else runs = html`<p class="empty">No outcome or cost was recorded for this Session.</p>`;
	const state = runningHtml(live, where, html` role="status"`);
	const sits = where === null ? '' : whereHtml(where, links);
	const feature = where?.feature ?? null;
	const act = feature === null ? '' : sessionActionsHtml(feature, actions, where?.review === true);
	// the Fleet's actions stand on the heading's line, at its end, as the page's one move
	// the id is in the heading, so a list of the page's headings says which Session it is
	return html`<header>${heading}${state}${act}</header>${verdictHtml(results)}${failuresLine(found)}${runs}${sits}`;
}

// A Session's heading inside another page, which takes the focus as the Session opens
const sessionHeading = (id: string, words = html`Session`): Html =>
	html`<h2 id="session-name" tabindex="-1">${words} <span>${escape(id)}</span></h2>`;

// Where the selected line's detail stands: beside the Transcript, as on the Session page, or under the line it belongs to, on a page too narrow for a second pane
export type LineDetail = 'beside' | 'under';

// The Transcript alone: the timeline, and the pane with the selected line's detail
export const sessionTranscriptPart = (
	{ session, found }: Pick<SessionShown, 'session' | 'found'>,
	detail: LineDetail = 'beside'
): Html =>
	transcriptView(found, session.runs, session.id, {
		kind: 'chosen',
		lines: `/sessions/${encodeURIComponent(session.id)}/lines/`,
		under: detail === 'under'
	});

// The results alone: what the check said of the Session's work
export const sessionResultsPart = ({ results }: Pick<SessionShown, 'results'>): Html =>
	resultsHtml(results);

// The Session's context, its Transcript and the results tab: what a running Session's page draws again on each push.
const sessionView = (shown: SessionShown, detail?: LineDetail): Html =>
	html`${contextHtml(sessionContext(shown.session.transcript, shown.env))}${sessionTranscriptPart(shown, detail)}${sessionResultsPart(shown)}`;

// Follow, under the Transcript of a running Session and kept in view as the page scrolls: it says whether the page follows the end of the Transcript, and brings it back to following once paused.
const FOLLOW_BAR = html`<p class="tx-follow" id="follow-bar"><button type="button" id="follow">Follow</button> <span id="follow-said" role="status">Following the end of the Transcript.</span></p>`;

// A whole Session, as the Session page has it in its <main>, for any element of a page. A running one stands in the boxes its script fills again (src/browser/session.ts), with Follow under them. `open` is what leads on from it, between the head and the Transcript; a page that can write carries the place a press's result shows.
export function sessionMain(
	shown: SessionShown,
	open: Html = html``,
	detail: LineDetail = 'beside'
): Html {
	const head = sessionHeadPart(shown);
	const view = sessionView(shown, detail);
	const said = shown.actions === undefined ? '' : SESSION_ACTION_RESULT;
	return shown.live
		? html`<div id="session-head">${head}</div>${said}${open}<div id="session-view" class="live">${view}</div>${FOLLOW_BAR}`
		: html`${head}${said}${open}${view}`;
}

// How `/sessions/<id>` draws a Session: `live` is a Session still being written, `copy` the command that opens a copy in Claude Code (null where Claude Code or the worktree no longer has it), `passages` what its Passages are read with, `where` which Build and repo it sits in (left out, the header says only what the ledger does), `book` its Feature's Logbook, oldest first, which the results tab reads for this Session's work (left out, the tab says it holds none), and `tries` the ledger lines of its work's other tries, newest first, which "Compare with…" lists (left out, it is not offered), and `actions` the Fleet's actions offered on its Build now, which its header holds (left out, the page writes nothing to the Tracker and carries neither the buttons nor their script).
export interface SessionPageOptions {
	readonly live?: boolean;
	readonly copy?: string | null;
	readonly passages?: PassagesOptions;
	readonly where?: SessionWhere | null;
	readonly book?: readonly LogbookEntry[];
	readonly tries?: readonly Entry[];
	readonly actions?: readonly FleetAction[];
	// what the sidebar counts as of the request; left out, it counts nothing
	readonly counts?: SideCounts;
	// the Feature's title, for the trail through its Logbook; left out, the trail names the Feature by its id
	readonly title?: string;
}

// The command that opens a copy of the Session in Claude Code: a path, a resume id and flags, too long for a line of prose, so it stands as its own block under its label, wrapping anywhere, with the copy button beside the label.
const resumeHtml = (command: string): Html =>
	html`<div class="resume"><span id="resume-h">Open a copy in Claude Code</span><button type="button" class="copy" data-copy="${escape(command)}" aria-describedby="resume-h">copy</button><code>${escape(command)}</code></div>`;

// `/sessions/<id>`: what the ledger says of the Session, and its Transcript as Passages. A live Session's page opens its own events, which bring the head and the Transcript again as it grows, and follows its end.
export function sessionPage(
	session: SessionView,
	links: Links = NO_LINKS,
	{
		live = false,
		copy = null,
		passages = { env: {}, check: [] },
		where = null,
		book = [],
		tries = [],
		actions,
		counts = NO_SIDE_COUNTS,
		title: featureTitle
	}: SessionPageOptions = {}
): Html {
	// the trail starts at the view the link named, which `links` carries; its Logbook link keeps it
	const trail = sessionTrail(where, featureTitle, links);
	const open = html`${copy === null ? '' : resumeHtml(copy)}${compareHtml(session.id, tries)}`;
	const shown = sessionShown(session, links, {
		live,
		passages,
		where,
		book,
		...(actions === undefined ? {} : { actions })
	});
	// how the Session stands, kept in sight in the strip the Transcript scrolls under: a running one opens at its end, past the line that counts its failures
	const short = failuresShort(shown.found);
	const stands = html`<p class="bar-said" data-bar-said${short === '' ? ' hidden' : ''}>${escape(short)}</p>`;
	const main = sessionMain(shown, open);
	// a page that can write carries the script that posts a press
	const acts = actions === undefined ? [] : [SESSION_ACTIONS_SCRIPT];
	const title = `nightjar: Session ${session.id}`;
	if (!live)
		return sessionShell(title, main, links, [TRANSCRIPT_SCRIPT, ...acts], counts, trail, {
			place: 'session',
			from: `/sessions/${encodeURIComponent(session.id)}`
		});
	return shell(title, html`Session`, main, links, {
		events: escape(`/sessions/${session.id}/events${queryOf(undefined, links.from)}`),
		scripts: [MORPH_SCRIPT, TRANSCRIPT_SCRIPT, SESSION_SCRIPT, ...acts],
		counts,
		trail: html`${trail}${stands}`,
		help: { place: 'session', from: `/sessions/${encodeURIComponent(session.id)}` }
	});
}

// One side of a compared pair: a Session, whether it is still running, and where it sits.
export interface CompareSide {
	readonly session: SessionView;
	readonly live: boolean;
	readonly where?: SessionWhere | null;
}

// The facts two tries of one piece of work may share, each its name and markup: the Feature, Ticket, kind and axis of the Session's first ledger line (the work it is a try of), then where it sits. A Retro or a Survey has no Feature, and is never compared.
function triedFacts(
	session: SessionView,
	links: Links,
	where: SessionWhere | null
): (readonly [string, Html])[] {
	const first = session.runs[0];
	const facts: (readonly [string, Html])[] = [];
	if (first !== undefined) {
		if (!onNoFeature(first.kind)) {
			const ticket =
				first.ticket === null
					? html`the whole Feature`
					: ticketIdHtml(first.ticket, first.feature, links);
			facts.push(['Feature', headField(html`Feature`, idHtml(first.feature, links))]);
			facts.push(['Ticket', headField(html`Ticket`, ticket)]);
		}
		facts.push(['Kind', headField(html`Kind`, escape(KIND_TEXT[first.kind]))]);
		if (first.axis !== undefined)
			facts.push(['Axis', headField(html`Axis`, escape(AXIS_NAMES[first.axis]))]);
	}
	return where === null ? facts : [...facts, ...whereFields(where)];
}

// `/sessions/<id>?with=<other>`: two tries of one Ticket side by side. What the two share (their Feature, Ticket and kind by definition, and where they sit when it is the same) is said once under the page's heading; each side says only what is its own, how each of its ledger lines ended and what it cost, then its Transcript's timeline, with no alignment between them. The trail goes back through the first try's page. It follows nothing: a running Session is shown as it stood when the page was drawn.
export function comparePage(
	sides: readonly [CompareSide, CompareSide],
	links: Links = NO_LINKS,
	passages: PassagesOptions = { env: {}, check: [] },
	counts: SideCounts = NO_SIDE_COUNTS,
	// the Feature's title, for the trail through its Logbook; left out, the trail names the Feature by its id
	title?: string
): Html {
	const [first, second] = sides;
	const hide = secretHider(passages.env);
	const facts = sides.map((side) => triedFacts(side.session, links, side.where ?? null));
	const theirs = new Map(facts[1]);
	const shared = (facts[0] ?? []).filter(([name, h]) => theirs.get(name) === h).map(([n]) => n);
	const isShared = (name: string) => shared.includes(name);
	// one Feature has one draft pull request, so it is linked once for both
	const pull = first.where?.pullUrl ?? null;
	const samePull = pull !== null && pull === (second.where?.pullUrl ?? null);
	const side = ({ session, live, where = null }: CompareSide, i: number) => {
		const id = escape(session.id);
		const own = joinHtml((facts[i] ?? []).filter(([name]) => !isShared(name)).map(([, h]) => h));
		const ends = joinHtml(
			session.runs.map(
				(r, at) =>
					html`<dl>${at === 0 ? '' : headField(html`Kind`, escape(KIND_TEXT[r.kind]))}${endFields(r, hide)}</dl>`
			)
		);
		const runs =
			session.runs.length === 0
				? html`<p class="empty">Its outcome and cost are recorded once it ends.</p>`
				: ends;
		const more = where === null ? '' : linksHtml(where, links, !samePull);
		return html`<section class="cmp-side" aria-labelledby="${id}-h"><header><h2 id="${id}-h">Session <a href="${sessionHref(session.id, links.from)}">${id}</a></h2>${runningHtml(live, where)}</header><section class="run">${own === '' ? '' : html`<dl>${own}</dl>`}${runs}${more}</section><div class="cmp-tl">${compareTimeline(sessionPassages(session.transcript, passages), session.runs, session.id)}</div></section>`;
	};
	const both = joinHtml((facts[0] ?? []).filter(([name]) => isShared(name)).map(([, h]) => h));
	const pullLink =
		samePull && first.where !== undefined && first.where !== null
			? linksHtml({ ...first.where, commit: null, building: false }, links)
			: '';
	const common =
		both === '' && pullLink === ''
			? ''
			: html`<section class="run cmp-both" aria-label="What both tries share">${both === '' ? '' : html`<dl>${both}</dl>`}${pullLink}</section>`;
	const running =
		first.live || second.live
			? html`<p class="empty">A running Session is shown as it stood when the page was drawn: reload to see more.</p>`
			: '';
	return sessionShell(
		`nightjar: Session ${first.session.id} and ${second.session.id}`,
		html`<header><h1>Compare two tries</h1></header>${common}${running}<div class="cmp">${side(first, 0)}${side(second, 1)}</div>`,
		links,
		[],
		counts,
		compareTrail(first.where ?? null, title, links, first.session.id),
		{
			place: 'compare',
			from: `/sessions/${encodeURIComponent(first.session.id)}?with=${encodeURIComponent(second.session.id)}`
		}
	);
}

// What one event of a followed Session brings: its head, its whole Transcript view (a new Tool call can change a fold or a loop already drawn), and whether the Session has ended, after which nothing more is sent.
export interface SessionUpdate {
	readonly head: string;
	readonly view: string;
	readonly done: boolean;
}

// The update for a followed Session; `followed` null is a Transcript that is no longer on this machine. Whether the Session goes on is `followSession`'s (src/session-follow.ts). `actions` are the Fleet's actions offered on its Build now, which the head holds.
export function sessionUpdate(
	followed: Followed | null,
	links: Links = NO_LINKS,
	passages: PassagesOptions = { env: {}, check: [] },
	where: SessionWhere | null = null,
	book: readonly LogbookEntry[] = [],
	actions: readonly FleetAction[] = [],
	// where the page that takes the events has a line's detail
	detail: LineDetail = 'beside'
): SessionUpdate {
	if (followed === null) {
		return {
			head: html`<header><h1>Session not found</h1></header><p class="empty">${NO_SESSION_TEXT}</p>`,
			view: '',
			done: true
		};
	}
	const live = followed.state === 'going';
	const shown = sessionShown(followed.session, links, { live, passages, where, book, actions });
	return {
		// the head counts the failed Tool calls, so it changes as the Transcript grows
		head: sessionHeadPart(shown),
		view: sessionView(shown, detail),
		done: !live
	};
}

// What one event of a running Session says to the page's script (`take` in src/browser/session.ts): the head, and the view as a patch of the one the event before it brought.
export interface SessionEvent {
	readonly head: string;
	readonly view: readonly (number | string)[];
	readonly done: boolean;
}

// The events of one stream that carries a running Session, whichever page's it is: each update as what changed since the one before, the first of them whole, and null for one that says nothing new.
export function sessionChanges(): (update: SessionUpdate) => SessionEvent | null {
	let sent: SessionUpdate | null = null;
	return (update) => {
		if (sent !== null && !update.done && update.view === sent.view && update.head === sent.head)
			return null;
		const view = viewPatch(sent?.view ?? '', update.view);
		sent = update;
		return { head: update.head, view, done: update.done };
	};
}

// What a Session open in the factory brings: the page's <main> when that changed, else null, and what changed of the Session, else null
interface FactoryEvent {
	readonly main: string | null;
	readonly session: SessionEvent | null;
}

// The events of one stream of the factory whose address names a Session: `draw` draws the page as it stands now, from where the stream's follower of the Session is. The page comes with the Session's place in it empty, and the Session as on its own page: whole in the first event, then what changed, and nothing more once it ended. Each is the event before it again while nothing changed, which `listen` does not send.
export function factorySessionEvents(
	draw: (cursor: FollowCursor | null) => ReturnType<typeof drawFactory>
): () => string {
	let changes = sessionChanges();
	let cursor: FollowCursor | null = null;
	let isOver = false;
	let main = '';
	let previous = '';
	return () => {
		const drawn = draw(cursor);
		const now = drawn.main();
		const read = drawn.session();
		const goesOn = read?.update.done === false;
		// a Transcript that went, or a fix round that took an ended Session up again, starts the Session's place in the page anew, so it comes whole
		if (read === null || (isOver && goesOn)) changes = sessionChanges();
		const session = read === null || (isOver && !goesOn) ? null : changes(read.update);
		cursor = read?.cursor ?? null;
		isOver = read?.update.done === true;
		if (now !== main || session !== null) {
			const event: FactoryEvent = { main: now === main ? null : now, session };
			previous = JSON.stringify(event);
			main = now;
		}
		return previous;
	};
}

// What every page says of a Session id with no Transcript here
const NO_SESSION_TEXT = 'There is no Transcript for this Session on this machine.';

// An address the page serves nothing at: what happened, and the way back, in the page's own frame
export function noSuchPage(
	path: string,
	links: Links = NO_LINKS,
	counts: SideCounts = NO_SIDE_COUNTS
): Html {
	return shell(
		'nightjar: no such page',
		html`Page`,
		html`<header><h1>There is no page here</h1></header><p class="empty">Nightjar serves nothing at <code>${escape(path)}</code>. Check the address, or go to <a class="open" href="/#today">Today</a> or the <a class="open" href="/#board">Board</a>.</p>`,
		links,
		{ counts }
	);
}

export function noSessionPage(
	id: string,
	links: Links = NO_LINKS,
	counts: SideCounts = NO_SIDE_COUNTS
): Html {
	return sessionShell(
		'nightjar: no such Session',
		html`<header><h1>Session not found</h1> <span>${escape(id)}</span></header><p class="empty">${NO_SESSION_TEXT}</p>`,
		links,
		[],
		counts
	);
}

// A fold of a Logbook item: closed until opened, keyed so a live swap keeps it open
const fold = (key: string, label: Html, body: Html) =>
	html`<details data-key="${escape(key)}"><summary>${label}</summary>${body}</details>`;

const linesText = (n: number) => (n === 1 ? html`1 line` : html`${n} lines`);

// One Session in a Logbook: its kind, Ticket, outcome, cost and duration, a link to its page, and its summary folded. `summary` null is the Feature detail panel's entry, which holds no summary: the link to the whole Transcript, in a tab of its own, is how it opens.
function logbookSession(
	session: LoggedSession,
	key: string,
	links: Links,
	summary: SessionView['lines'] | null
): Html {
	const field = (name: Html, value: Html) => html`<div><dt>${name}</dt><dd>${value}</dd></div>`;
	const kind = escape(KIND_TEXT[session.kind]);
	// a Review's Session is named by its axis, as two Sessions of one Review are told apart by it
	const axis = session.axis === undefined ? html`` : escape(AXIS_NAMES[session.axis]);
	const open = sessionLink(
		session.id,
		html`Open the ${axis === '' ? kind : axis} Session`,
		summary === null,
		links.from
	);
	let shown: Html | '' = '';
	if (summary !== null) {
		const label = html`Summary <small>${linesText(summary.length)}</small>`;
		shown =
			summary.length === 0
				? html`<p class="empty">No Transcript of this Session on this machine.</p>`
				: fold(key, label, transcriptHtml(summary));
	}
	return joinHtml([
		html`<li class="session"><section class="run" aria-label="${axis === '' ? html`` : html`${axis} axis, `}${kind} Session">`,
		html`<p class="when">${stampHtml(session.at)} ${open}</p><dl>`,
		field(html`Kind`, kind),
		axis === '' ? html`` : field(html`Axis`, axis),
		field(
			html`Ticket`,
			session.ticket === null ? html`the whole Feature` : idHtml(session.ticket, links)
		),
		field(html`Outcome`, escape(session.outcome)),
		field(html`Cost`, escape(dollars(session.costUsd))),
		session.durationMs === undefined
			? html``
			: field(html`Duration`, escape(elapsed(session.durationMs))),
		session.login === undefined ? html`` : field(html`Login`, escape(session.login)),
		refusedField(session.refused),
		html`</dl>${shown}</section></li>`
	]);
}

// One Review in a Logbook: how it came out, then a line for each axis (its outcome and cost, "Standards: 2 issues"), with the axis's summary, its issues folded, and its Sessions, each with its own link, cost and Transcript summary. `summaryOf` null is the Feature detail panel's, which holds no summaries.
function logbookReview(
	pass: ReviewPass,
	key: string,
	links: Links,
	summaryOf: ((session: LoggedSession) => SessionView['lines']) | null
): Html {
	const outcome = reviewOutcome(pass);
	const axes = joinHtml(
		pass.axes.map((run) => {
			const own = `${key}-${run.axis}`;
			const cost = run.sessions.reduce((sum, s) => sum + s.costUsd, 0);
			const spent =
				run.sessions.length === 0 ? html`` : html` <small>${escape(dollars(cost))}</small>`;
			const said = run.entry?.summary;
			const issues = run.entry?.issues ?? [];
			const issueFold =
				issues.length === 0
					? html``
					: fold(
							`${own}-issues`,
							html`${issues.length === 1 ? html`1 issue` : html`${issues.length} issues`} <small>${linesText(issues.length)}</small>`,
							html`<pre>${escape(issuesText(issues))}</pre>`
						);
			const sessions = joinHtml(
				run.sessions.map((s, i) =>
					logbookSession(s, `${own}-${String(i)}`, links, summaryOf === null ? null : summaryOf(s))
				)
			);
			return joinHtml([
				html`<li class="axis ${axisOutcome(run)}">`,
				html`<p>${escape(axisText(run))}${spent}</p>`,
				said === undefined || said === null || said === ''
					? html``
					: html`<p class="axis-summary">${escape(said)}</p>`,
				issueFold,
				sessions === '' ? html`` : html`<ol class="axis-sessions">${sessions}</ol>`,
				html`</li>`
			]);
		})
	);
	return joinHtml([
		html`<li class="review ${outcome}"><p>${stampHtml(pass.at)} <b>${escape(REVIEW_TEXT[outcome])}</b></p>`,
		html`<ul class="axes" aria-label="The axes of the Review">${axes}</ul></li>`
	]);
}

// One decision in a Logbook, in a line, with what it holds folded beneath it.
function logbookDecision(
	entry: LogbookEntry,
	key: string,
	links: Links,
	// the number of the Build this decision opens, which the Fleet's row links to
	build?: number,
	// where the Build this decision ended, a Failed or Handed back one, went wrong
	ended?: EndedIn,
	// the red check the status box's button opens
	red = false
): Html {
	const said = decisionText(entry, links.signals);
	// a Ticket's title is a person's text, so a backtick in it stays a backtick
	let line = entry.kind === 'ticketStarted' ? escape(said.line) : withCode(said.line);
	// the draft's address as a link, where the line names it
	const at = entry.kind === 'pullOpened' && safeUrl(entry.url) ? said.line.indexOf(entry.url) : -1;
	if (entry.kind === 'pullOpened' && at !== -1) {
		const url = escape(entry.url);
		line = html`${withCode(said.line.slice(0, at))}<a class="ext" href="${url}" ${EXTERNAL}>${url}</a>${withCode(said.line.slice(at + entry.url.length))}`;
	}
	const ticket =
		entry.ticket === undefined
			? html``
			: html`${ticketIdHtml(entry.ticket, entry.feature, links, 'Ticket')}: `;
	let more: Html | '' = '';
	if (said.more !== undefined) {
		const lines = linesText(said.more.text.split('\n').length);
		more = fold(
			key,
			html`${escape(said.more.label)} <small>${lines}</small>`,
			html`<pre>${escape(said.more.text)}</pre>`
		);
	}
	// a link to a Build brings the focus here, from the Details tab's list of Builds too
	const anchor = red
		? html` id="${RED_CHECK}" tabindex="-1"`
		: build === undefined
			? html``
			: html` id="${buildAnchor(build)}" tabindex="-1"`;
	const failed = partStandingOf(entry)?.state === 'failed' ? ' failed' : '';
	const where =
		ended === undefined
			? html``
			: html`<p class="endat-line">${endedInHtml(ended, links.from)}</p>`;
	return html`<li class="decision ${entry.kind}${failed}"${anchor}><p>${stampHtml(entry.at)} ${ticket}${line}</p>${where}${more}</li>`;
}

// The Feature's build in flight, if it is building now.
function liveBuild(view: FactoryView, feature: string): Building | null {
	const doing = view.status?.doing;
	if (doing?.kind !== 'building' || doing.feature !== feature || !running(view)) return null;
	return doing;
}

// The build of the Feature in flight, at the end of its Logbook, as the ledger has no line for its Session yet
function buildingNow(view: FactoryView, feature: string, links: Links): Html {
	const doing = liveBuild(view, feature);
	if (doing === null) return html``;
	return html`<li class="live"><p><span class="label">Building now</span> ${stepLine(doing, links)} ${sessionLink(doing.session, undefined, false, links.from)}</p></li>`;
}

// The Fleet's Give the Go on the Feature's own page, whose second press asks, where a Go now would miss what comes before it, whether that is done
function goButton(
	feature: string,
	last: FoldedBuild | undefined,
	sent: ReadonlyMap<string, SentReply>,
	read: OpenFact | undefined
): Html | '' {
	// a Go before the person's reply only raises their issue again
	const unanswered =
		(last?.handed !== undefined && last.handed.open === undefined && askedIn(last) > 0) ||
		last?.handed?.open?.some(
			(i) => i.fix === 'person' && !isPicked(i, new Set([...sent.keys(), ...(read?.picked ?? [])]))
		);
	// a Tripwire has its two calls on this page, so its Go asks nothing more
	const [step, ...more] = last?.handBackSteps ?? [];
	const held =
		step === undefined || more.length > 0 || step.cause === 'tripwire'
			? undefined
			: GO_ASKS[step.cause];
	return sessionActionsHtml(
		feature,
		['giveGo'],
		handedForReview(last?.reason ?? null, last?.handed ?? null),
		unanswered === true ? GO_BEFORE_REPLY : (held ?? GO_AGAIN)
	);
}

// What a Feature's Logbook shows, worked out once from what the page read. Its Summary, Map, Entries and Details are each drawn from it alone (`summaryPart` and the three after it), so a page may draw one and not the rest; the Logbook page (`logbookMain`) is put together from the same four.
export function logbookShown(
	book: LogbookView,
	view: FactoryView,
	links: Links = NO_LINKS,
	summaryOf: (session: LoggedSession) => SessionView['lines'] = sessionSummary,
	// the Tracker's lists: its last read names a Feature .factory/ has no title for
	tracker?: TrackerLists,
	// the Fleet's actions offered on the Feature's latest Build now: the page draws Give the Go where it is among them; left out, the page writes nothing to the Tracker and links to the Feature there
	actions?: readonly FleetAction[],
	// the pull requests as the Code host's last read left them: whether the draft conflicts, whether its Pull checks are red, and whether its branch moved since a hand-back
	code?: PullsView,
	// the Feature has the Go, as the Fleet's last read of the Tracker says: the page then offers no Give the Go and says the next run builds it
	goOn = false,
	// the page posts a person's pick on their Open issues as their reply (docs/adr/0054): To settle draws each one's Choices as a form
	canReply = false,
	// the replies the page posted on the Feature's Open issues, by question (`.factory/replies.json`), so the form says what it sent
	sent: ReadonlyMap<string, SentReply> = new Map(),
	// the page writes a person's call on a Tripwire, Keep this change or Undo it, to the Feature's Logbook (docs/adr/0066): a Tripwire's step offers both
	canCall = false,
	// the Review rounds factory.json gives a build (`reviewFixRounds`): the map's limit where the Logbook records none
	fixRounds?: number
) {
	// a merged Feature is on none of the Tracker's lists: its pull request names it, as the Board does
	const title = featureTitles(view, tracker?.last ?? null, code).get(book.feature);
	// a Session's summary shows in its part on the Map tab and in the Entries tab, read once
	const summaries = new Map<LoggedSession, SessionView['lines']>();
	const summary = (session: LoggedSession) => {
		const had = summaries.get(session) ?? summaryOf(session);
		summaries.set(session, had);
		return had;
	};
	// the decisions that open a Build, numbered as the Fleet numbers the Feature's Builds
	const opens = new Map<LogbookEntry, number>(
		buildOpenings(book.items.flatMap((item) => (item.kind === 'decision' ? [item.entry] : []))).map(
			(entry, i) => [entry, i + 1]
		)
	);
	const doing = liveBuild(view, book.feature);
	const folded = buildsIn(book, doing === null ? null : aliveOf(doing));
	const red = redCheckOf(folded.at(-1));
	// only the Entries tab holds the anchors, as a part's entries show the same decisions again
	const itemHtml = (item: LogbookView['items'][number], key: string, anchored = false) => {
		if (item.kind === 'session')
			return logbookSession(item.session, key, links, summary(item.session));
		if (item.kind === 'review') return logbookReview(item.review, key, links, summary);
		return logbookDecision(
			item.entry,
			key,
			links,
			anchored ? opens.get(item.entry) : undefined,
			book.ends?.get(item.entry),
			anchored && item.entry === red
		);
	};
	const parts = partsOf(book, doing, fixRounds);
	// the open pull request the Feature's latest Build opened, as the Code host's last read has it
	// or, where no Build of the Feature is known, the pull request its Logbook last records opening
	const pullUrl =
		view.latest?.get(book.feature)?.pullUrl ??
		book.items
			.flatMap((i) => (i.kind === 'decision' && i.entry.kind === 'pullOpened' ? [i.entry.url] : []))
			.at(-1);
	const read = pullUrl == null ? undefined : code?.cache?.open.find((o) => o.url === pullUrl);
	const draftRead: DraftRead | null =
		read === undefined
			? null
			: {
					...(read.head === undefined ? {} : { head: read.head })
				};
	// the Code host says the pull request merged: the Board stands the Feature in Merged, and the page leads with it, whatever the last build left
	const settled = pullUrl == null ? undefined : code?.cache?.settled[pullUrl];
	// the person's calls on the Tripwires of the last hand-back, and where the page posts one
	const calls = {
		calls: callsOf(book.items.flatMap((i) => (i.kind === 'decision' ? [i.entry] : []))),
		...(canCall && actions !== undefined
			? { tripwire: `/features/${encodeURIComponent(book.feature)}/tripwire` }
			: {})
	};
	// the picks the Code host shows on its pull request; a page that reads no pull request says nothing of them
	const picks =
		code?.cache == null || code.noPicks === true ? {} : { picked: new Set(read?.picked) };
	const merged =
		doing === null && settled?.state === 'merged' && pullUrl != null
			? { url: pullUrl, at: settled.at }
			: null;
	const latest = view.latest?.get(book.feature);
	// the Code host has since said the pull request no longer has the merge conflict the latest Build was handed back for
	const conflictGone =
		doing === null &&
		latest !== undefined &&
		handedForConflict(latest) &&
		mergesSince(read, code, latest.endedAt);
	const last = folded.at(-1);
	const placed = features(view, listsOf(view, tracker, false), code);
	const card = placed.waiting.find((c) => c.id === book.feature);
	const boardHas = standsOf(book.feature, placed);
	const { tracker: onIt } = trackerOf(book.feature, links);
	const takesBack = goOn && doing === null && links.canTakeBack?.(book.feature) === true;
	const go: GoAction =
		actions === undefined
			? // a page that cannot write to the Tracker points to the Feature there, where the Go is given
				{ ...(onIt === undefined ? {} : { tracker: onIt }), ...calls, ...picks }
			: {
					...calls,
					...picks,
					button:
						actions.includes('giveGo') && !goOn ? goButton(book.feature, last, sent, read) : '',
					on: goOn,
					// a `--watch` run, waiting or building, starts a Feedback round by itself once each person's issue has its pick
					watching: ['idle', 'watching'].includes(runState(view)),
					...(canReply
						? { post: `/features/${encodeURIComponent(book.feature)}/reply`, sent }
						: {}),
					// with the Go on, the box itself says so, and only a Go taken back has more to say
					...(goOn && !takesBack ? {} : { result: SESSION_ACTION_RESULT })
				};
	const asks = card === undefined ? undefined : asksAt(card, links);
	const { waiting = [], queue = [] } = tracker?.last ?? {};
	const { status, ...story } = featureSummary({
		builds: folded,
		entries: book.record?.entries ?? [],
		lines: book.record?.lines ?? [],
		merged: merged !== null,
		...(doing === null ? {} : { live: doing }),
		unreadable: book.unreadable,
		...ticketsKnown(book.feature, title, view, [...waiting, ...queue]),
		page: {
			conflictGone,
			stranded: card?.answer?.stranded === undefined ? undefined : waitingSaid(card, ': '),
			go: goOn
				? 'on'
				: go.button !== undefined && go.button !== ''
					? 'offered'
					: // the Fleet offers no Go, yet the Board says the Feature waits for one
						onIt !== undefined &&
						  (actions === undefined || card !== undefined || boardHas?.at === 'shelf')
						? 'elsewhere'
						: undefined,
			watching: go.watching,
			halted: links.otherRun === true ? undefined : haltedOf(view),
			stands: boardHas,
			asks: asks !== undefined,
			settled: settledOf(go),
			pull:
				read === undefined
					? // one no read has answered for stays undefined, and the box says so
						settled?.state === 'closed'
						? { closed: true }
						: undefined
					: {
							published: read.draft === false,
							conflict: read.conflict,
							fixesConflict: links.fixesConflict?.(read.url) === true,
							red: read.checks === 'red',
							changes: read.changes
						}
		}
	});
	const { picked } = settledOf(go);
	const answered = (last?.handed?.open ?? []).filter(
		(i) => i.fix === 'person' && isPicked(i, picked)
	).length;
	return {
		book,
		view,
		links,
		code,
		title,
		// the build in flight, and every Build of the Feature by the one fold
		doing,
		folded,
		// the map's parts, the questions the person answered taken off and the merge last; none where nothing is recorded
		parts: withAnswers(withMerge(parts, merged), answered),
		// the Summary's figures and rows, and how the Feature stands
		story,
		status,
		itemHtml,
		// the open pull request as the Code host's last read has it, and the merged one
		read,
		draftRead,
		merged,
		// Give the Go and the person's answers, as the page can take them
		go,
		takesBack,
		onIt,
		asks
	};
}
type LogbookShown = ReturnType<typeof logbookShown>;

// The Summary alone: the Feature's figures and its story, each row linked to its part of the Map
export const summaryPart = ({ story, parts }: Pick<LogbookShown, 'story' | 'parts'>): Html =>
	summaryHtml(story, (key) => partIdOf(parts, key));

// The Map alone, with the entries of each part and the table; nothing where nothing is recorded
export function mapPart({
	parts,
	links,
	itemHtml
}: Pick<LogbookShown, 'parts' | 'links' | 'itemHtml'>): Html {
	const entries: EntriesHtml = (part, key) =>
		joinHtml(part.map(({ item, at }) => itemHtml(item, `${key}-${String(at)}`)));
	return runCard(parts, entries, links.from);
}

// The Entries alone: every one the Logbook has, in order, and the build in flight after them; nothing where there is neither
export function entriesPart({
	book,
	view,
	links,
	itemHtml
}: Pick<LogbookShown, 'book' | 'view' | 'links' | 'itemHtml'>): Html {
	const list = joinHtml([
		...book.items.map((item, i) => itemHtml(item, html`i${i}`, true)),
		buildingNow(view, book.feature, links)
	]);
	return list === '' ? html`` : html`<ol class="book" aria-label="Logbook">${list}</ol>`;
}

// The Details alone: the Feature's Builds, and what it is and what it cost
export function detailsPart({
	book,
	view,
	doing,
	folded,
	read
}: Pick<LogbookShown, 'book' | 'view' | 'doing' | 'folded' | 'read'>): Html {
	const facts = pullBits(
		read === undefined
			? undefined
			: {
					...(read.checks === undefined ? {} : { checks: read.checks }),
					...(read.conflict === true ? { conflict: true } : {}),
					...(read.changes === true ? { changes: true } : {})
				},
		true
	);
	const about = aboutCard(
		book,
		stampHtml,
		doing !== null,
		stepsNow(book, doing, stepsEndedOf(view, book.feature)),
		joinHtml(
			facts.map((b) => b.html),
			html` `
		),
		folded.length > 0
	);
	return html`${buildsCard(folded)}${about}`;
}

// That a Logbook holds Sessions alone, as its builds are from before decisions were recorded
const sessionsOnly = (book: LogbookView): Html =>
	book.items.length > 0 && !book.recorded
		? html`<p class="empty note">Builds before the Logbook did not record Nightjar's decisions, so this shows the Feature's Sessions only.</p>`
		: html``;

// A gap in the history is never silent: shown up top, not in the list
const linesLost = (book: LogbookView): Html =>
	book.unreadable !== undefined && book.unreadable > 0
		? html`<p class="empty note">${book.unreadable} Logbook ${book.unreadable === 1 ? 'line' : 'lines'} unreadable</p>`
		: html``;

// What a Logbook lacks, in the page's own words
const bookLacks = (book: LogbookView): Html => html`${linesLost(book)}${sessionsOnly(book)}`;

// The branch that holds the work a failed check stopped, for the person to copy
const workOnHtml = (branch: string): Html =>
	html`The work it stopped is on ${copyable(branch, `Copy the branch ${branch}`)}`;

// What the Logbook page shows, which each event brings again while the Feature builds: the heading, the status box, and the tabs over the four parts.
export function logbookMain(...asked: Parameters<typeof logbookShown>): Html {
	const shown = logbookShown(...asked);
	const { book, view, links, code, title, doing, folded, parts, status, draftRead, merged } = shown;
	const { go, takesBack, onIt, asks } = shown;
	const last = folded.at(-1);
	const nothing = book.items.length === 0 && doing === null;
	let note: Html;
	if (nothing) {
		// with no title either, the page has never heard of the Feature: a wrong number, more often than one yet to be built
		note =
			title === undefined
				? html`<p class="empty">Nightjar knows no Feature ${escape(namedId(book.feature, links))}: no list it read from the Tracker names it, and it has no Logbook on this machine. Check the number, or <a class="open" href="/#board">open the Board</a>.</p>`
				: html`<p class="empty">Nightjar has recorded nothing for this Feature yet.</p>`;
	} else {
		note = sessionsOnly(book);
	}
	const lost = linesLost(book);
	const conflicts = conflictWork(latestPullBuilds(folded)) ?? undefined;
	// the failed checks are those of the pull request the drawer lists them for, which another machine may have opened since the Logbook's
	const stands = pullFacts(code, historiesOf(view)).get(book.feature);
	const failing = failedChecksHtml(
		stands?.state === 'open' ? code?.cache?.open.find((o) => o.url === stands.url) : undefined
	);
	// with nothing recorded and nothing building, a count of nothing says no more than the note
	const head =
		// the Feature leads by its id, which links to it on the Tracker, and its title, as the Board names it; the trail above says the page is its Logbook
		joinHtml([
			html`<header><h1>${title === undefined ? idHtml(book.feature, links) : html`<b>${idHtml(book.feature, links)}</b> ${escape(title)}`}</h1></header>`,
			nothing
				? html``
				: // the cost is the Summary's figure and Details', so the line has it only where neither is drawn
					html`<p class="meta">${countText(sessionsOfItems(book.items), doing !== null, parts.length === 0)}</p>`,
			conflictWorkLine(conflicts)
		]);
	const box =
		status === null
			? html``
			: statusHtml(status, {
					...(doing === null
						? {}
						: {
								ring: ticketsRing(doing.tickets ?? []),
								doing: html`${stepLine(doing, links)} ${sessionLink(doing.session, undefined, false, links.from)}`
							}),
					...(merged === null ? {} : { mergedAt: stampHtml(merged.at) }),
					go: go.button ?? '',
					...(takesBack ? { takeBack: takeBackAct(book.feature) } : {}),
					tracker: onIt,
					asks,
					start: startIt(),
					...(status.workOn === undefined ? {} : { work: workOnHtml(status.workOn) }),
					...(status.folds === undefined
						? {}
						: {
								folds: reviewFoldsHtml(
									last?.handed?.open ?? [],
									status.folds,
									status.move?.kind === 'conflict',
									go,
									staleLine(last?.handed?.head, draftRead)
								)
							}),
					result: go.result ?? ''
				});
	const settle: LogbookTab[] =
		status === null || status.toSettle === 0 || last === undefined
			? []
			: [
					{
						name: 'settle',
						label: 'To settle',
						// what is left may need no answer, as a note to read, and then there is no number
						...(status.answers === 0 ? {} : { count: status.answers }),
						body: settleHtml(
							last,
							go,
							draftRead,
							status.thenConflict === true ? conflictLink(last.pullUrl ?? undefined) : null
						)
					}
				];
	if (parts.length === 0) {
		return html`${head}${lost}${box}${note}${failing}${entriesPart(shown)}`;
	}
	return joinHtml([
		head,
		// over the tabs, so a gap shows whichever is open
		lost,
		note,
		box,
		failing,
		tabsHtml([
			{ name: 'summary', label: 'Summary', body: summaryPart(shown) },
			...settle,
			{ name: 'map', label: 'Map', body: mapPart(shown) },
			{
				name: 'entries',
				label: 'Entries',
				count: book.items.length,
				body: entriesPart(shown)
			},
			{ name: 'details', label: 'Details', body: detailsPart(shown) }
		])
	]);
}

// The Steps the Logbook's Details tab lists: while the Feature builds, how each of its Workflow's Steps stands now; once it is over, how each stood when its last build ended
function stepsNow(book: LogbookView, doing: Building | null, ended: readonly StepEnded[]): Html {
	if (doing !== null)
		return workflowList(doing.workflow, (s) => stepStands(s, doing, ended), false);
	const ran = workflowRanIn(book.items.flatMap((i) => (i.kind === 'decision' ? [i.entry] : [])));
	return ran === null
		? html``
		: workflowList(ran.workflow, (s) => standsAt(s, ran.at, ran.ended), false);
}

// A Logbook's Sessions and their cost. While the Feature builds, its running Session has no ledger line yet: it counts as running, and its cost waits for its end, as the live part says.
function countText(sessions: readonly LoggedSession[], building: boolean, priced = true): Html {
	const cost = dollars(sessions.reduce((sum, s) => sum + s.costUsd, 0));
	if (!building)
		return html`${sessionsText(sessions.length)}${priced ? html`, ${escape(cost)}` : ''}`;
	return sessions.length === 0
		? html`1 Session running`
		: html`${sessionsText(sessions.length)} done, 1 running${priced ? html`, ${escape(cost)} so far` : ''}`;
}

// The Logbook section of the Feature detail panel, read when the panel opens: each Session and each decision of Nightjar's, in order, and a link to the Logbook's own page. It is built from .factory/ alone, so it shows for a Feature whose build has ended, and never goes to the Tracker.
export function logbookSection(
	book: LogbookView,
	links: Links = NO_LINKS,
	building = false,
	// another repo the person's run builds in, whose Logbook this is; left out, the Home repo's
	repo?: string
): Html {
	const sessions = sessionsOfItems(book.items);
	if (book.items.length === 0) {
		return foldHtml(
			'Logbook',
			'nothing recorded',
			html`<p class="empty">Nightjar has recorded nothing for this Feature on this machine.</p>`
		);
	}
	const note = book.recorded
		? html``
		: html`<p class="empty note">Builds before the Logbook did not record Nightjar's decisions, so this shows the Feature's Sessions only.</p>`;
	const items = joinHtml(
		book.items.map((item, i) => {
			const key = html`p${i}`;
			if (item.kind === 'session') return logbookSession(item.session, key, links, null);
			if (item.kind === 'review') return logbookReview(item.review, key, links, null);
			return logbookDecision(item.entry, key, links, undefined, book.ends?.get(item.entry));
		})
	);
	return foldHtml(
		'Logbook',
		sessions.length === 1 ? '1 Session' : `${String(sessions.length)} Sessions`,
		joinHtml([
			html`<p class="meta">${countText(sessions, building)}</p>${note}`,
			html`<ol class="book" aria-label="Logbook">${items}</ol>`,
			html`<p class="more"><a class="open" href="${featureHref(book.feature, repo)}" target="_blank" rel="noopener">Open the Logbook page</a></p>`
		])
	);
}

// The Feature's title for a page's <title>, ahead of what the page is, when the page knows it.
const titleOf = (feature: string, view: FactoryView, listed: Upcoming | null, code?: PullsView) => {
	const title = featureTitles(view, listed, code).get(feature);
	return title === undefined ? '' : `${title}, `;
};

// `/features/<id>`: the Feature's Logbook, which follows the build live
export function logbookPage(
	book: LogbookView,
	view: FactoryView,
	links: Links = NO_LINKS,
	summaryOf?: (session: LoggedSession) => SessionView['lines'],
	tracker?: TrackerLists,
	// another repo the person's run builds in, whose Logbook this is; left out, the Home repo's
	repo?: string,
	// the Fleet's actions offered on the Feature's latest Build now (`logbookMain`); left out, the page writes nothing and carries no script to post one
	actions?: readonly FleetAction[],
	// the Code host's last read (`logbookMain`)
	code?: PullsView,
	// what the sidebar counts as of the request; the page's events bring no new ones
	counts: SideCounts = NO_SIDE_COUNTS,
	// the Feature has the Go (`logbookMain`)
	goOn = false,
	// the page posts a person's pick on their Open issues (`logbookMain`)
	canReply = false,
	// the replies it posted there (`logbookMain`)
	sent: ReadonlyMap<string, SentReply> = new Map(),
	// the page writes a person's call on a Tripwire (`logbookMain`)
	canCall = false,
	// the Review rounds factory.json gives a build (`logbookMain`)
	fixRounds?: number
): Html {
	// the events bring the page's content again, whose links to a Session name the same view as the page's own
	const events = escape(
		`/features/${encodeURIComponent(book.feature)}/events${queryOf(repo, links.from)}`
	);
	// the Case file is made of what Nightjar recorded or is building, so a Feature with neither has none to copy
	const hasCaseFile = book.items.length > 0 || liveBuild(view, book.feature) !== null;
	return shell(
		`nightjar: ${titleOf(book.feature, view, tracker?.last ?? null, code)}Logbook of ${namedId(book.feature, links)}`,
		html`Logbook`,
		logbookMain(
			book,
			view,
			links,
			summaryOf,
			tracker,
			actions,
			code,
			goOn,
			canReply,
			sent,
			canCall,
			fixRounds
		),
		links,
		{
			events,
			actions: hasCaseFile ? caseFileButton(caseFileHref(book.feature, repo)) : '',
			help: { place: 'logbook', from: `/features/${encodeURIComponent(book.feature)}` },
			trail: logbookTrail(
				book.feature,
				titlesOf(view, tracker?.last ?? null).get(book.feature),
				links,
				repo
			),
			counts,
			...(actions === undefined
				? {}
				: {
						scripts: [
							MORPH_SCRIPT,
							LOGBOOK_SCRIPT,
							MAP_SCRIPT,
							TABS_SCRIPT,
							SESSION_ACTIONS_SCRIPT,
							...(canReply ? [REPLY_SCRIPT] : []),
							...(canCall ? [TRIPWIRE_SCRIPT] : [])
						]
					})
		}
	);
}

// The last part of the path the page serves a Feature's Case file at: the Markdown `nightjar diagnose` prints.
const CASE_FILE_NAME = 'case-file.md';

const caseFileHref = (feature: string, repo?: string) =>
	`/features/${encodeURIComponent(feature)}/${CASE_FILE_NAME}${repo === undefined ? '' : `?repo=${encodeURIComponent(repo)}`}`;

// The "Copy Case file" button, in the strip over the content so a live page never redraws it, and the line beside it that says the copy happened (read out as it changes).
const caseFileButton = (href: string) =>
	html`<button type="button" class="copy" data-case-file="${escape(href)}">Copy Case file</button><span class="hint sr" role="status"></span>`;

// `/docs` and `/docs/<slug>`: an Article shipped with Nightjar, with the Handbook's own sidebar in place of the page's, its way back leading to `from` (src/ui-handbook.ts)
export function handbookPage(
	slug: string,
	from: string | null,
	links: Links = NO_LINKS
): { status: number; page: string } {
	const got = handbookContent(shippedHandbook(), slug, from ?? '/', SWITCHES);
	// the content is named for what it holds, the Article, so it is not a second landmark called Docs beside the sidebar
	const page = shell(got.title, html`Article`, got.main, links, {
		side: got.side,
		after: got.dialog,
		scripts: [
			serverValues({
				HANDBOOK_SEARCH: got.search,
				...docsSearch.SEARCH_FUNCTIONS
			}),
			HANDBOOK_SCRIPT,
			TERM_SCRIPT,
			SCROLLERS_SCRIPT
		]
	});
	return { status: got.status, page };
}

// `/workflows`: one Workflow map per Workflow in the checkout's factory.json, read again on every request; no live state, so no event stream
export async function workflowsPage(
	root: string,
	links: Links = NO_LINKS,
	counts: SideCounts = NO_SIDE_COUNTS
): Promise<string> {
	return shell('nightjar: Workflows', html`Workflows`, await workflowsMain(root), links, {
		place: 'workflows',
		counts,
		help: { place: 'workflows', from: WORKFLOWS_PATH }
	});
}

// `/changelog`: the Changelog shipped with this Nightjar, grouped by release, read again on every request; no live state, so no event stream. `changelog` stands in for its files (a text is CHANGELOG.md alone), null for an install that lacks it.
export function changelogPage(
	links: Links = NO_LINKS,
	counts: SideCounts = NO_SIDE_COUNTS,
	changelog: Parameters<typeof changelogMain>[0] = shippedChangelog()
): string {
	return shell(
		'nightjar: Changelog',
		html`Changelog`,
		changelogMain(changelog, RUNNING, shippedHandbook()),
		links,
		{ place: 'changelog', counts, help: { place: 'changelog', from: CHANGELOG_PATH } }
	);
}

// `/settings`: Your settings, as a form, and Repo settings, each file read again on every request, as is what a run going says of them; no live state, so no event stream. `env` says where the person's file is and whether it names the App, `repo` whether the page was opened through the `--allow-host` name, can save Repo settings and how the settings pull requests stand, and `alive` whether the run that wrote status.json still lives.
export function settingsPage(
	root: string,
	env: Env,
	links: Links = NO_LINKS,
	counts: SideCounts = NO_SIDE_COUNTS,
	repo: Partial<RepoState> = {},
	alive?: (pid: number) => boolean
): string {
	const state: RepoState = { away: false, saves: false, open: null, merged: [], ...repo };
	const main = settingsMain(root, env, state, alive);
	return shell('nightjar: Settings', html`Settings`, main, links, {
		place: 'settings',
		counts,
		scripts: [SETTINGS_SCRIPT],
		help: { place: 'settings', from: SETTINGS_PATH }
	});
}

// `/workflows/<anchor>`: one Workflow, what it adds to the build loop and its map, read again on every request; 404 when factory.json has no Workflow at the anchor
export async function workflowPage(
	root: string,
	anchor: string,
	links: Links = NO_LINKS,
	counts: SideCounts = NO_SIDE_COUNTS
): Promise<{ status: number; page: string }> {
	const got = await workflowMain(root, anchor);
	if (got === null) {
		const page = shell('nightjar: No such Workflow', html`Workflow`, NO_WORKFLOW_MAIN, links, {
			place: 'workflows',
			counts
		});
		return { status: 404, page };
	}
	const page = shell(`nightjar: ${got.title}`, html`Workflow`, got.main, links, {
		place: 'workflows',
		counts,
		help: { place: 'workflows', from: `${WORKFLOWS_PATH}/${encodeURIComponent(anchor)}` },
		trail: got.name === undefined ? '' : workflowTrail(got.name)
	});
	return { status: 200, page };
}

// `/workflows/templates/<name>`: a Workflow template Nightjar ships, its map drawn on the checkout's factory.json and its entry to copy, read again on every request; 404 when Nightjar ships no template by the name
export async function templatePage(
	root: string,
	name: string,
	links: Links = NO_LINKS,
	counts: SideCounts = NO_SIDE_COUNTS
): Promise<{ status: number; page: string }> {
	const got = await templateMain(root, name);
	if (got === null) {
		const page = shell('nightjar: No such template', html`Workflow`, NO_TEMPLATE_MAIN, links, {
			place: 'workflows',
			counts
		});
		return { status: 404, page };
	}
	const page = shell(`nightjar: ${got.title}`, html`Workflow`, got.main, links, {
		place: 'workflows',
		counts,
		help: { place: 'workflows', from: `${TEMPLATES_PATH}/${encodeURIComponent(name)}` },
		trail: got.name === undefined ? '' : templateTrail(got.name)
	});
	return { status: 200, page };
}

// Where a person's pick is posted: `/features/<id>/reply`
const REPLY_PATH = /^\/features\/([^/]+)\/reply$/;

// A Feature id from a path: decoded, one to 128 characters, none of them a control character; null otherwise
function featureId(raw: string): string | null {
	let id: string;
	try {
		id = decodeURIComponent(raw);
	} catch {
		return null;
	}
	// eslint-disable-next-line no-control-regex
	return /^[^\u0000-\u001f\u007f]{1,128}$/.test(id) ? id : null;
}

// The Host header must name this machine, or a DNS name rebound to 127.0.0.1 could read the page from another site. `allowHost` is the one extra name the person typed (docs/adr/0031), with or without the proxy's port.
const hostOk = (host: string | undefined, port: number, allowHost?: string) =>
	host === html`127.0.0.1:${port}` ||
	host === html`localhost:${port}` ||
	(allowHost !== undefined &&
		host !== undefined &&
		(host === allowHost ||
			(host.startsWith(`${allowHost}:`) && /^\d{1,5}$/.test(host.slice(allowHost.length + 1)))));

// A request's path and query, read against this machine as the Host check has made sure it is; a target that does not read is no path the page serves.
const urlOf = (url: string | undefined) => {
	try {
		return new URL(url ?? '/', html`http://${HOST}`);
	} catch {
		return new URL('http://invalid/-');
	}
};
const pathOf = (url: string | undefined) => urlOf(url).pathname;
const searchOf = (url: string | undefined) => urlOf(url).searchParams;

// The origin remote's url, which names the GitHub repo when factory.json does not; null with no remote
function originOf(root: string): string | null {
	try {
		const url = execFileSync('git', ['-C', root, 'config', '--get', 'remote.origin.url'], {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore']
		}).trim();
		return url === '' ? null : url;
	} catch {
		return null;
	}
}

// The Features the Tracker's last read lists for the person: the Queue, Waiting on you and the Shelf
function featuresListed(last: Upcoming | null): Set<string> {
	if (last === null) return new Set();
	const ids = [...last.queue, ...last.waiting, ...(last.shelf?.features ?? [])].map((f) => f.id);
	return new Set(ids);
}

export function startUi(o: UiOptions): Promise<Ui> {
	const origin = originOf(o.root);
	// each other repo's origin remote, read once, as the Home repo's is; its factory.json is read again on each drawing
	const origins = new Map<string, string | null>();
	const linksOf = (at: string): Links => {
		if (!origins.has(at)) origins.set(at, originOf(at));
		const links = linksFor(at, origins.get(at) ?? null);
		// a bare number in another repo's .factory/ is an issue of the Home repo its run started in, which nothing there says, so it names no repo
		const { named } = links;
		return named === undefined
			? links
			: { ...links, named: (id) => (repoOfItem(id) === null ? idText(id) : named(id)) };
	};
	// Another repo the person's runs build in, by the name the Fleet gives it: only a recorded repo's root is ever read, never a path from the request. Null for a name no record holds.
	const otherRoot = (name: string, feature: string | null): string | null =>
		recordedRoot(o.repos?.() ?? [], o.root, (recorded) => recorded === name, feature);
	// The recorded repo a Feature of another repo of the GitHub owner lives and is built in, by its id `owner/name#N`; null for a Feature of the Home repo, or of a repo no run has recorded
	const homeOf = (id: string): { readonly name: string; readonly root: string } | null => {
		const named = repoOfItem(id)?.toLowerCase();
		if (named === undefined) return null;
		return (
			(o.repos?.() ?? []).find((r) => r.root !== o.root && r.name.toLowerCase() === named) ?? null
		);
	};
	const factoryAt = (at: string) =>
		readFactory(at, {
			...(o.alive === undefined ? {} : { alive: o.alive }),
			...(o.now === undefined ? {} : { now: o.now })
		});
	const factoryNow = () =>
		readFactory(o.root, {
			...(o.alive === undefined ? {} : { alive: o.alive }),
			...(o.now === undefined ? {} : { now: o.now }),
			...(o.env === undefined ? {} : { env: o.env })
		});
	// The Tracker is read on open and once a minute, never on a file change; each read pushes the panels when they changed.
	const read = o.tracker;
	const tracker =
		read === undefined
			? null
			: watchTracker({
					read,
					// the Features no live process holds a run of, which a Tracker read says are Stranded or not
					strayed: () => [...unendedRuns(o.root, o.alive).keys()],
					// the Features the Fleet lists as Failed, Handed back or Stopped, in the Home repo and each other repo the runs built in, which the Tracker every repo shares (docs/adr/0022) says are closed or not
					endedHere: () => endedInEvery(o.root, o.repos?.() ?? []),
					changed: () => redraws.changed(),
					...(o.every === undefined ? {} : { every: o.every }),
					...(o.now === undefined ? {} : { now: o.now })
				});
	// The pull states are read from the Code host when an hour old, and looked at again every minute.
	const codeHost = o.codeHost;
	const pulls =
		codeHost === undefined
			? null
			: watchMeasures({
					root: o.root,
					codeHost,
					changed: () => redraws.changed(),
					...(o.every === undefined ? {} : { every: o.every }),
					...(o.now === undefined ? {} : { now: o.now })
				});
	// The open pull requests are read with the Tracker, once a minute, and each one that left the list asked about once; read-only (docs/adr/0014).
	const onCodeHost =
		codeHost === undefined
			? null
			: watchPulls({
					root: o.root,
					codeHost,
					onLists: () => featuresListed(tracker?.lists().last ?? null),
					changed: () => redraws.changed(),
					...(o.every === undefined ? {} : { every: o.every }),
					...(o.now === undefined ? {} : { now: o.now })
				});
	// The Sweeps are read with the Tracker, once a minute, read-only (docs/adr/0023).
	const sweeps =
		o.sweeps === undefined
			? null
			: watchSweeps({
					read: o.sweeps,
					changed: () => redraws.changed(),
					...(o.every === undefined ? {} : { every: o.every }),
					...(o.now === undefined ? {} : { now: o.now })
				});
	const clockNow = () => (o.now ?? (() => new Date()))();
	// the Measures name a Feature as the rest of the page does: by the title .factory/, the Tracker or its pull request gives
	const measuresNow = (view: FactoryView, code: PullsView, tabOpen: boolean) =>
		(tabOpen ? measuresView : measuresGlance)(
			o.root,
			pulls?.known() ?? NO_CODE_HOST,
			clockNow(),
			view,
			featureTitles(view, tracker?.lists().last ?? null, code)
		);
	const pullsNow = () => pullsView(o.root, onCodeHost?.known() ?? NO_PULLS_HOST, clockNow());
	// Each other repo's open pull requests, read as the Home repo's are by a watch of its own, begun the first time a page draws from that repo; each keeps its answers in that repo's .factory/pulls.json.
	const otherWatches = new Map<string, PullsWatch>();
	let othersStopped = false;
	const codeHostOf = o.codeHostOf;
	const otherPulls =
		codeHostOf === undefined
			? undefined
			: (at: string, name: string): PullsView => {
					let watch = otherWatches.get(at);
					// a page that has closed begins no watch, nor does one of a repo whose folder is gone, as its answers would make the folder again
					if (watch === undefined && (othersStopped || !existsSync(at)))
						return pullsView(at, NO_PULLS_HOST, clockNow());
					if (watch === undefined) {
						watch = watchPulls({
							root: at,
							codeHost: () => codeHostOf(name),
							onLists: () => featuresListed(tracker?.lists().last ?? null),
							changed: () => redraws.changed(),
							...(o.every === undefined ? {} : { every: o.every }),
							...(o.now === undefined ? {} : { now: o.now })
						});
						otherWatches.set(at, watch);
					}
					return { ...pullsView(at, watch.known(), clockNow()), noPicks: true };
				};
	// the pull requests of the recorded repo at `at`, which its Features' pages say the merge and the conflict from, as the Fleet does
	const pullsAt = (at: string): PullsView | undefined => {
		const name = (o.repos?.() ?? []).find((r) => r.root === at)?.name;
		return name === undefined ? undefined : otherPulls?.(at, name);
	};
	const stopOthers = () => {
		othersStopped = true;
		for (const watch of otherWatches.values()) watch.stop();
		otherWatches.clear();
	};
	// the Features this page gave the Go, each with the Signal it waited by, which that Go took off and Take it back puts on again; kept while the page runs, as nothing else says who gave a Go
	const given = new Map<string, readonly HandedSignal[]>();
	// whether the Code host takes a person's reply from the page, known once `replies` opens it at the start: until then, and where it cannot, an Open issue links where to reply
	let canPost = false;
	void o.replies?.().then(
		(host) => {
			canPost = typeof host !== 'string';
			// a factory opened before it was known draws the Choices to pick
			if (canPost) redraws.changed();
		},
		() => {}
	);
	const changes = changeReader(o.root, clockNow);
	const fleetOptions = (): FleetOptions => ({
		env: o.env ?? process.env,
		replies: canPost,
		changes,
		repos: o.repos?.() ?? [],
		...(sweeps === null ? {} : { sweeps: sweeps.known() }),
		now: clockNow(),
		actions: o.signals !== undefined,
		given: new Set(given.keys()),
		linksOf,
		...(otherPulls === undefined ? {} : { pullsOf: otherPulls }),
		...(o.alive === undefined ? {} : { alive: o.alive }),
		...(o.limits === undefined ? {} : { limits: o.limits() })
	});
	// Make this the Feature on the Survey tab: the presses in flight and the last failure of each candidate, and whether the Tracker makes a Feature, learnt as it is opened (as the page starts, and at each press). Until it is known, or where it cannot be opened, the button is drawn, and a press says what went wrong.
	const presses = noPresses();
	let canMake: true | string | null = o.features === undefined ? NO_MAKER : null;
	const openMaker = async (): Promise<FeatureMaker | string> => {
		if (o.features === undefined) return NO_MAKER;
		const maker = await o.features();
		const can = typeof maker === 'string' ? maker : true;
		if (can !== canMake) {
			canMake = can;
			refresh();
		}
		return maker;
	};
	if (o.features !== undefined)
		openMaker().catch(() => {
			// a Tracker that cannot be opened now leaves the button drawn; a press opens it again
		});
	const surveyNow = (): Omit<SurveyMaking, 'links'> => ({ can: canMake ?? true, presses });
	// `tabOpen`: the page has the Measures tab open, so its figures are drawn too
	const drawNow = (tabOpen = false) => {
		const view = factoryNow();
		const code = pullsNow();
		return drawPanels(
			o.root,
			view,
			linksFor(o.root, origin),
			tracker?.lists(),
			o.feature !== undefined,
			measuresNow(view, code, tabOpen),
			code,
			fleetOptions(),
			surveyNow()
		);
	};
	// The Fleet's actions on the Feature's latest Build in the repo at `at`, as the Fleet draws them now: only Give the Go, as the Feature page offers no other. Undefined where the page writes nothing to the Tracker; none for a Feature with no Build there, or a repo the Fleet does not list.
	const featureActions = (at: string, feature: string): FleetAction[] | undefined => {
		if (o.signals === undefined) return undefined;
		const { repos, goes } = fleetRead();
		const repo = repos.find((r) => r.root === at);
		const latest =
			repo === undefined ? undefined : newestBuilds(repo.builds).find((b) => b.feature === feature);
		// one never built here is on no line of the Fleet, so it is offered the Go as its card on the Board is
		if (repo === undefined || latest === undefined)
			return goOffers(repos, goes)(feature) ? ['giveGo'] : [];
		return buildActions(feature, latest.nth, repo, repos, goes).filter((a) => a === 'giveGo');
	};
	// whether the Feature carries the Go, as the Fleet's last read of the Tracker says
	const featureGo = (feature: string): boolean =>
		o.signals !== undefined && fleetRead().goes.has(feature);
	const panelsNow = (tabOpen: boolean) => drawNow(tabOpen).panels;
	const drawFactoryNow = (ask: FactoryAsk, cursor: FollowCursor | null = null) =>
		drawFactory(
			o.root,
			factoryNow(),
			linksFor(o.root, origin),
			tracker?.lists(),
			o.feature !== undefined,
			pullsNow(),
			fleetOptions(),
			ask,
			cursor
		);
	// what the sidebar of a page that draws no panels counts, as of its request, from the reads the panels are drawn from
	const sideNow = (): SideCounts =>
		sideCountsNow(
			o.root,
			factoryNow(),
			linksFor(o.root, origin),
			tracker?.lists(),
			o.feature !== undefined,
			pullsNow(),
			fleetOptions()
		);
	// links that name the view a page was opened from, for the Session links of its content; none when the address named none
	const fromView = (links: Links, from: View | null): Links =>
		from === null ? links : inView(links, from);
	// a Feature page's links, which also know whether a Conflict fix takes its pull request's conflict
	const featureLinks = (
		links: Links,
		from: View | null,
		root: string,
		code: PullsView | undefined
	): Links => ({
		...fromView(links, from),
		fixesConflict: conflictsTaken(root, code),
		// a run writes how it stands in the Home repo alone, and only the Home repo's page keeps the Go it gave
		...(root === o.root
			? { canTakeBack: (id: string) => given.has(id) && featureGo(id) }
			: { otherRun: true })
	});
	const logbookNow = (feature: string, from: View | null) =>
		logbookMain(
			readLogbook(o.root, feature),
			factoryNow(),
			featureLinks(linksFor(o.root, origin), from, o.root, pullsNow()),
			undefined,
			tracker?.lists(),
			featureActions(o.root, feature),
			pullsNow(),
			featureGo(feature),
			canPost,
			repliesNow(o.root, feature),
			true,
			reviewFixRounds(o.root)
		);
	// a Feature's Logbook in another repo the run builds in, read from that repo's root
	const otherLogbookNow = (feature: string, at: string, from: View | null) =>
		logbookMain(
			readLogbook(at, feature),
			factoryAt(at),
			featureLinks(linksOf(at), from, at, pullsAt(at)),
			undefined,
			tracker?.lists(),
			featureActions(at, feature),
			pullsAt(at),
			featureGo(feature),
			false,
			new Map(),
			false,
			reviewFixRounds(at)
		);
	// A Feature's Case file as `nightjar diagnose` prints it (src/case-file.ts renders both), read from `.factory/` and git and from the Tracker and Code host the page holds; null when nothing is recorded for the Feature. A Tracker or Code host that cannot be reached is no reason to lose the rest: the Case file says "could not read" in its place. `at` is another repo the run builds in, whose Tracker and Code host the page does not hold.
	const caseFileNow = async (feature: string, at: string | null): Promise<string | null> => {
		let remote: Remote;
		if (at !== null) {
			remote = {
				kind: 'failed',
				reason:
					"the page reads the Tracker and the Code host of the Home repo only, not of the repo this Feature builds in; run `nightjar diagnose` in that repo's checkout"
			};
		} else if (o.remote === undefined) {
			remote = { kind: 'failed', reason: 'this page holds no Tracker or Code host' };
		} else {
			try {
				remote = await o.remote();
			} catch (fault) {
				remote = { kind: 'failed', reason: why(fault) };
			}
		}
		const found = await gatherCaseFile({
			root: at ?? o.root,
			feature,
			env: o.env ?? process.env,
			remote,
			...(o.alive === undefined ? {} : { alive: o.alive }),
			...(o.now === undefined ? {} : { now: o.now })
		});
		return found === null ? null : renderCaseFile(found);
	};
	// each page that listens, pushed to only when what it shows has changed, and held back while it does not read (src/ui-streams.ts)
	const { listen, refresh } = pageStreams();
	// what the page read or a file says changed is drawn at a pace; what the person just did on the page is drawn at once, by `refresh`
	const redraws = pacedRedraws({
		draw: refresh,
		mark: () =>
			pageMark([...new Set([o.root, ...(o.repos?.() ?? []).map((r) => r.root)])], {
				env: o.env ?? process.env,
				alive: o.alive ?? pidAlive,
				now: clockNow()
			})
	});
	// The Passages are read with the machine's environment, whose secrets they hide, and the repo's check commands.
	const passagesOptions = (at: string): PassagesOptions => ({
		env: o.env ?? process.env,
		check: checkCommands(at)
	});
	// A followed Session's stream: its head and whole Transcript view as it grows, sent only when they change, and then nothing once the ledger has its line or the run has stopped. Each stream says when it is over, so its key is its own.
	let followers = 0;
	// the links of the repo whose .factory/ holds a Session: the Home repo's, or another repo's the run builds in
	const linksAt = (at: string) => (at === o.root ? linksFor(o.root, origin) : linksOf(at));
	// whether the run's process is alive, which a followed Session asks; the machine's own answer unless a spec passes one
	const pidIsAlive = o.alive ?? pidAlive;
	const whereOf = (at: string, followed: Followed): SessionWhere =>
		standsIn(at, followed, o.root, pullsNow(), {
			repos: o.repos?.() ?? [],
			now: o.now?.() ?? new Date(),
			alive: pidIsAlive,
			...(o.limits === undefined ? {} : { limits: o.limits() })
		});
	// The Fleet's actions on the Session's Build, read from the Fleet as it is drawn now: undefined where the page writes nothing to the Tracker, as the Fleet then offers none.
	const sessionActions = (at: string, where: SessionWhere): FleetAction[] | undefined => {
		if (o.signals === undefined) return undefined;
		// a Session of no Feature or no Build has none, with no read of the Fleet
		if (where.feature === null || where.build === null) return [];
		const { repos, goes } = fleetRead();
		return actionsOnSession(at, where, repos, goes);
	};
	const streamSession = (
		req: IncomingMessage,
		res: ServerResponse,
		id: string,
		at = o.root,
		from: View | null = null
	) => {
		// the step's start is fixed by the first read that finds a build naming the Session
		let cursor: FollowCursor | null = null;
		let previous = '';
		let done = false;
		// each event sends only the pieces of the view that changed since the one before (src/view-patch.ts)
		const changes = sessionChanges();
		const passages = passagesOptions(at);
		const render = () => {
			if (done) return previous;
			const followed = followSession(at, id, cursor, pidIsAlive);
			const where = followed === null ? null : whereOf(at, followed);
			const update = sessionUpdate(
				followed,
				fromView(linksAt(at), from),
				passages,
				where,
				where === null ? [] : bookOfSession(at, where),
				where === null ? [] : (sessionActions(at, where) ?? [])
			);
			if (followed !== null) cursor = followed.cursor;
			done = update.done;
			// nothing new: the same event as before, which is not sent again
			const event = changes(update);
			if (event !== null) previous = JSON.stringify(event);
			return previous;
		};
		listen(streamTo(req, res), `/sessions/${id}#${String(followers++)}`, render, {
			over: () => done,
			json: true
		});
	};
	const sendPage = (
		req: IncomingMessage,
		res: ServerResponse,
		status: number,
		live: boolean,
		page: string
	) => {
		sendText(
			req,
			res,
			status,
			{
				'content-type': 'text/html; charset=utf-8',
				'cache-control': 'no-store',
				'content-security-policy': html`default-src 'none'; script-src 'unsafe-inline'; style-src 'self' 'unsafe-inline';${live ? " connect-src 'self';" : ''} img-src 'self' data:; font-src 'self'; manifest-src 'self'`
			},
			page
		);
	};
	// an address with nothing behind it: a page for a person who opened it, and nothing more for a script or a stylesheet that asked
	const sendNothing = (req: IncomingMessage, res: ServerResponse) => {
		if (!(req.headers.accept ?? '').includes('text/html')) {
			res.writeHead(404).end();
			return;
		}
		sendPage(
			req,
			res,
			404,
			false,
			noSuchPage(pathOf(req.url), linksFor(o.root, origin), sideNow())
		);
	};
	// the app's manifest and icons, drawn once
	const icons = new Map<string, Buffer>();
	const icon = (path: string) => {
		const size = ICON_SIZES.find((s) => iconPath(s) === path);
		if (size === undefined) return null;
		const drawn = icons.get(path) ?? appIcon(size);
		icons.set(path, drawn);
		return drawn;
	};

	// Whether the Fleet, read afresh as it is drawn, offers the Signal action on the Feature's line now: the page's lines are as old as the last read of the Tracker, so a press is checked again as it is posted
	const fleetRead = () =>
		fleetNow(
			o.root,
			factoryNow(),
			linksFor(o.root, origin),
			tracker?.lists(),
			o.feature !== undefined,
			pullsNow(),
			fleetOptions()
		);
	const offeredNow = (action: SignalAction, feature: string) => {
		const { repos, goes } = fleetRead();
		return (
			stillOffered(action, feature, repos, goes) ||
			(action === 'giveGo' && goOffers(repos, goes)(feature))
		);
	};

	// The Fleet's write (docs/adr/0021): `POST /fleet/<action>?feature=<id>`, the person's own press of Stop, Give the Go or Take over, on a Fleet line or in a Session page's header. Give the Go and Take over put a Signal on the Feature in their name; Stop asks the run that holds the Build's Slot to end it, and answers once that run has. Give the Go and Take over are checked against the Fleet as it is now and refused with 409 where its line no longer offers them. A request that shows another site is refused before anything is read or written.
	const answerAction = (
		req: IncomingMessage,
		res: ServerResponse,
		action: FleetAction,
		port: number
	) => {
		req.resume();
		const say = (status: number, body: { ok: boolean; why?: string }) => {
			res.writeHead(status, {
				'content-type': 'application/json; charset=utf-8',
				'cache-control': 'no-store',
				'x-content-type-options': 'nosniff'
			});
			res.end(JSON.stringify(body));
		};
		const id = featureId(encodeURIComponent(searchOf(req.url).get('feature') ?? ''));
		if (fromAnotherSite(req.headers, port, o.allowHost)) {
			say(403, { ok: false, why: 'the request came from another site' });
		} else if (action === 'stop') {
			if (id === null) {
				say(400, { ok: false, why: 'not a Feature id' });
				return;
			}
			// the Home repo and each repo the person's runs build in, whichever run holds the Slot
			const roots = [o.root, ...(o.repos?.() ?? []).map((r) => r.root)];
			void stopBuild(roots, id, {
				...(o.alive === undefined ? {} : { alive: o.alive }),
				...(o.stopWaitMs === undefined ? {} : { waitMs: o.stopWaitMs })
			}).then(
				({ status, body }) => say(status, body),
				(fault: unknown) => say(500, { ok: false, why: why(fault) })
			);
		} else if (o.signals === undefined) {
			say(404, { ok: false, why: 'this page writes nothing to the Tracker' });
		} else if (id === null) {
			say(400, { ok: false, why: 'not a Feature id' });
		} else if (!offeredNow(action, id)) {
			// the row the press was made on is out of date, or the press was made by hand
			say(409, { ok: false, why: NOT_OFFERED });
		} else {
			// read before the write, as the Go takes them off
			const carried = (tracker?.lists().last?.waiting ?? [])
				.filter((w) => w.kind === 'feature' && w.id === id)
				.flatMap((w): HandedSignal[] =>
					w.why === NEEDS_INFO ? ['needsInfo'] : w.why === NEEDS_A_PERSON ? ['human'] : []
				);
			void o
				.signals()
				.then((writer) => performAction(writer, action, id))
				.then(
					() => {
						// the run that builds in the row's repo looks for work now, not on its next poll; a wake that fails is no fault, as the run finds the Go then
						if (action === 'giveGo') {
							given.set(id, carried);
							for (const root of wakeRoots(
								[o.root, ...(o.repos?.() ?? []).map((r) => r.root)],
								id
							)) {
								try {
									requestWake(root);
								} catch {
									// the Go is on the Feature all the same
								}
							}
						}
						// the Queue and Waiting on you now show the Signal, rather than a minute from now
						tracker?.refresh();
						say(200, { ok: true });
					},
					(fault: unknown) => say(502, { ok: false, why: why(fault) })
				);
		}
	};

	// Take it back, `POST /fleet/takeBack?feature=<id>`: the Go this page gave comes off while the Feature still waits in the Queue, and the Signal it waited by goes back on. Checked against the Queue and the Slots as they are now, and refused with 409 once a run has taken the Feature.
	const answerTakeBack = (req: IncomingMessage, res: ServerResponse, port: number) => {
		req.resume();
		const say = (status: number, body: { ok: boolean; why?: string }) => {
			res.writeHead(status, {
				'content-type': 'application/json; charset=utf-8',
				'cache-control': 'no-store',
				'x-content-type-options': 'nosniff'
			});
			res.end(JSON.stringify(body));
		};
		if (fromAnotherSite(req.headers, port, o.allowHost)) {
			say(403, { ok: false, why: 'the request came from another site' });
			return;
		}
		if (o.signals === undefined) {
			say(404, { ok: false, why: 'this page writes nothing to the Tracker' });
			return;
		}
		const id = featureId(encodeURIComponent(searchOf(req.url).get('feature') ?? ''));
		if (id === null) {
			say(400, { ok: false, why: 'not a Feature id' });
			return;
		}
		const carried = given.get(id);
		const { repos, goes } = fleetRead();
		const builds = repos.some((r) =>
			r.builds.some((b) => b.feature === id && b.state === 'building')
		);
		if (carried === undefined || !goes.has(id) || builds) {
			say(409, { ok: false, why: TAKE_BACK_WORDS.late });
			return;
		}
		void o
			.signals()
			.then((writer) => performTakeBack(writer, id, carried))
			.then(
				() => {
					given.delete(id);
					tracker?.refresh();
					say(200, { ok: true });
				},
				(fault: unknown) => say(502, { ok: false, why: why(fault) })
			);
	};

	// The steps the page now knows are done, ticked in the Feature's Status note (src/step-ticks.ts). The pick or call is recorded whether or not this lands, so a note it cannot write is left for `--watch` to tick.
	const tickNote = (id: string) => {
		void o
			.notes?.()
			.then((tracker) =>
				tickSteps({
					tracker,
					feature: id,
					entries: fileLogbook(o.root).read(id) ?? [],
					picked: () =>
						Promise.resolve(
							new Set([...repliesNow(o.root, id).keys(), ...pickedOnCodeHost(pullsNow(), id)])
						)
				})
			)
			.catch(() => {});
	};

	// The Feature page's write to the Code host (docs/adr/0054), `POST /features/<id>/reply?question=<id>` with `{ letter, note }`: the person's pick on one of their Open issues, posted as their reply on the Feature's draft pull request (src/ui-reply.ts). A request that shows another site is refused before anything is read or written; a run under `--watch` is woken, so a Feedback round that the pick completes starts now.
	// the picks a press of Send posts together check their questions against one read of the Code host (src/ui-reply.ts)
	const askedOnce = sharedQuestions(QUESTIONS_FRESH_MS, () => clockNow().getTime());
	const answerReply = (req: IncomingMessage, res: ServerResponse, port: number) => {
		const say = ({ status, body }: { status: number; body: object }) => {
			res.writeHead(status, {
				'content-type': 'application/json; charset=utf-8',
				'cache-control': 'no-store',
				'x-content-type-options': 'nosniff'
			});
			res.end(JSON.stringify(body));
		};
		if (fromAnotherSite(req.headers, port, o.allowHost)) {
			req.resume();
			say({ status: 403, body: { ok: false, why: 'the request came from another site' } });
			return;
		}
		const replies = o.replies;
		if (replies === undefined) {
			req.resume();
			say({ status: 404, body: { ok: false, why: 'this page posts nothing to the Code host' } });
			return;
		}
		const id = featureId(REPLY_PATH.exec(pathOf(req.url))?.[1] ?? '');
		const question = searchOf(req.url).get('question') ?? '';
		const chunks: Buffer[] = [];
		let size = 0;
		req.on('data', (chunk: Buffer) => {
			size += chunk.length;
			if (size <= NOTE_MOST * 4 + 256) chunks.push(chunk);
		});
		req.on('end', () => {
			const input =
				size > NOTE_MOST * 4 + 256 ? null : replyInput(Buffer.concat(chunks).toString('utf8'));
			const pull = id === null ? null : pullOf(factoryNow().latest?.get(id)?.pullUrl ?? null);
			if (id === null || question === '' || input === null) {
				say({ status: 400, body: { ok: false, why: 'not a reply to an Open issue' } });
				return;
			}
			if (pull === null) {
				say({ status: 409, body: { ok: false, why: 'the Feature has no draft pull request' } });
				return;
			}
			const openNow = factoryNow().latest?.get(id)?.handed?.open ?? [];
			void replies()
				.then((host) =>
					typeof host === 'string'
						? { status: 404, body: { ok: false, why: host } }
						: question.startsWith(WORDS_KEY)
							? postWords(host, pull, openNow, question, input.note)
							: postReply(askedOnce(host), pull, question, input)
				)
				.then(
					(answer) => {
						if (answer.status === 200) {
							try {
								recordSent(o.root, id, question, {
									said: answer.body.said ?? '',
									letter: input.letter,
									note: input.note.trim(),
									at: new Date().toISOString()
								});
							} catch {
								// the reply is on the pull request all the same; only a page drawn again forgets it was sent
							}
							try {
								requestWake(o.root);
							} catch {
								// the run finds the reply on its next poll all the same
							}
							tickNote(id);
						}
						say(answer);
					},
					(fault: unknown) => say({ status: 502, body: { ok: false, why: why(fault) } })
				);
		});
	};

	// The Feature page's write to the Logbook (docs/adr/0066), `POST /features/<id>/tripwire` with `{ file, call }`: the person's Keep this change or Undo it on a Tripwire of the Feature's latest hand-back, recorded in its Logbook as theirs (src/ui-tripwire.ts), which the next build reads. A request that shows another site is refused before anything is read or written, as the Fleet's writes are (docs/adr/0021, docs/adr/0031).
	const answerTripwire = (req: IncomingMessage, res: ServerResponse, port: number) => {
		const say = ({ status, body }: { status: number; body: object }) => {
			res.writeHead(status, {
				'content-type': 'application/json; charset=utf-8',
				'cache-control': 'no-store',
				'x-content-type-options': 'nosniff'
			});
			res.end(JSON.stringify(body));
		};
		if (fromAnotherSite(req.headers, port, o.allowHost)) {
			req.resume();
			say({ status: 403, body: { ok: false, why: 'the request came from another site' } });
			return;
		}
		const id = featureId(TRIPWIRE_PATH.exec(pathOf(req.url))?.[1] ?? '');
		const chunks: Buffer[] = [];
		let size = 0;
		req.on('data', (chunk: Buffer) => {
			size += chunk.length;
			if (size <= CALL_MOST) chunks.push(chunk);
		});
		req.on('end', () => {
			const input =
				size > CALL_MOST ? null : tripwireCallInput(Buffer.concat(chunks).toString('utf8'));
			if (id === null || input === null) {
				say({ status: 400, body: { ok: false, why: 'not a call on a Tripwire' } });
				return;
			}
			const made = tripwireCallEntry(
				id,
				factoryNow().latest?.get(id),
				input,
				caller(),
				clockNow().toISOString()
			);
			if (!('entry' in made)) {
				say(made);
				return;
			}
			try {
				fileLogbook(o.root).write(made.entry);
			} catch (fault) {
				say({ status: 500, body: { ok: false, why: why(fault) } });
				return;
			}
			tickNote(id);
			say({ status: 200, body: { ok: true, said: CALL_DONE[input.call] } });
		});
	};

	// The Survey tab's one write, `POST /survey/make?survey=<name>&rank=<n>`: the person's own press of Make this the Feature, which makes the candidate's Feature and its Tickets on the Tracker with no Signal and records it in the Survey file (src/ui-survey-make.ts). A request that shows another site is refused before anything is read or written; the cards are drawn again with what the press did.
	const answerMake = (req: IncomingMessage, res: ServerResponse, port: number) => {
		req.resume();
		const say = ({ status, body }: MakeAnswer) => {
			res.writeHead(status, {
				'content-type': 'application/json; charset=utf-8',
				'cache-control': 'no-store',
				'x-content-type-options': 'nosniff'
			});
			res.end(JSON.stringify(body));
		};
		if (fromAnotherSite(req.headers, port, o.allowHost)) {
			say({ status: 403, body: { ok: false, why: 'the request came from another site' } });
			return;
		}
		if (o.features === undefined) {
			say({ status: 404, body: { ok: false, why: NO_MAKER } });
			return;
		}
		const query = searchOf(req.url);
		void makeCandidate(
			{ root: o.root, maker: openMaker, presses, now: clockNow },
			query.get('survey'),
			query.get('rank')
		).then(
			(answer) => {
				refresh();
				say(answer);
			},
			(fault: unknown) => {
				refresh();
				say({ status: 500, body: { ok: false, why: why(fault) } });
			}
		);
	};

	// The Settings page's write (docs/adr/0067), `POST /settings/person` with `{ held, changes }`: the person's Save or Undo of Your settings, written to their config.json (`settingsAnswer` in src/ui-settings.ts, which refuses another site, a key the page may not change there and a file changed since). The Fleet's Stuck and Costly follow at once.
	const answerSettings = (req: IncomingMessage, res: ServerResponse, port: number) => {
		const chunks: Buffer[] = [];
		let size = 0;
		req.on('data', (chunk: Buffer) => {
			size += chunk.length;
			if (size <= SETTINGS_MOST) chunks.push(chunk);
		});
		req.on('end', () => {
			const { status, body } = settingsAnswer({
				env: o.env ?? process.env,
				headers: req.headers,
				port,
				allowHost: o.allowHost,
				raw: size > SETTINGS_MOST ? null : Buffer.concat(chunks).toString('utf8'),
				root: o.root,
				alive: o.alive
			});
			res.writeHead(status, {
				'content-type': 'application/json; charset=utf-8',
				'cache-control': 'no-store',
				'x-content-type-options': 'nosniff'
			});
			res.end(JSON.stringify(body));
			if (status === 200) refresh();
		});
	};

	// The Settings page's other write (docs/adr/0067), `POST /settings/repo` with `{ changes }`: the person's Save of Repo settings, opened as a draft pull request or added to the open one (`repoSettingsAnswer` in src/ui-repo-settings.ts, which refuses another site and the `--allow-host` name). The checkout is left as it is.
	const settingsPulls =
		o.repoSettings === undefined
			? null
			: new SettingsPulls({
					root: o.root,
					env: o.env ?? process.env,
					host: o.repoSettings,
					now: clockNow,
					running: () => goingRun(o.root, o.alive)?.factoryAtStart ?? null
				});
	const answerRepoSettings = (req: IncomingMessage, res: ServerResponse, port: number) => {
		const chunks: Buffer[] = [];
		let size = 0;
		req.on('data', (chunk: Buffer) => {
			size += chunk.length;
			if (size <= REPO_SETTINGS_MOST) chunks.push(chunk);
		});
		req.on('end', () => {
			void repoSettingsAnswer({
				root: o.root,
				headers: req.headers,
				port,
				allowHost: o.allowHost,
				raw: size > REPO_SETTINGS_MOST ? null : Buffer.concat(chunks).toString('utf8'),
				pulls: settingsPulls
			}).then(({ status, body }) => {
				res.writeHead(status, {
					'content-type': 'application/json; charset=utf-8',
					'cache-control': 'no-store',
					'x-content-type-options': 'nosniff'
				});
				res.end(JSON.stringify(body));
			});
		});
	};
	// The settings pull requests as the page is drawn. While the Code host or origin fails or is slow, the page is drawn as they last stood, and says so: a save asks again, and goes by what it hears then.
	const settingsPullsNow = async (): Promise<SettingsStand & Pick<RepoState, 'unasked'>> => {
		if (settingsPulls === null) return { open: null, merged: [] };
		let timer: NodeJS.Timeout | undefined;
		const late = new Promise<null>((done) => {
			timer = setTimeout(() => done(null), o.settingsWaitMs ?? SETTINGS_PULL_WAIT_MS);
		});
		try {
			const stand = await Promise.race([settingsPulls.stand(), late]);
			return stand ?? { ...settingsPulls.seen, unasked: {} };
		} catch (caught) {
			return { ...settingsPulls.seen, unasked: { why: why(caught) } };
		} finally {
			clearTimeout(timer);
		}
	};

	const server = createServer((req, res) => {
		const where = server.address();
		// a server that listens on no port answers nothing
		if (where === null || typeof where === 'string') {
			res.writeHead(500).end();
			return;
		}
		const { port } = where;
		const action = req.method === 'POST' ? actionOf(pathOf(req.url)) : null;
		if (!hostOk(req.headers.host, port, o.allowHost)) {
			res.writeHead(403).end();
		} else if (action !== null) {
			answerAction(req, res, action, port);
		} else if (req.method === 'POST' && pathOf(req.url) === TAKE_BACK_PATH) {
			answerTakeBack(req, res, port);
		} else if (req.method === 'POST' && REPLY_PATH.test(pathOf(req.url))) {
			answerReply(req, res, port);
		} else if (req.method === 'POST' && TRIPWIRE_PATH.test(pathOf(req.url))) {
			answerTripwire(req, res, port);
		} else if (req.method === 'POST' && pathOf(req.url) === SURVEY_MAKE_PATH) {
			answerMake(req, res, port);
		} else if (req.method === 'POST' && pathOf(req.url) === PERSON_SETTINGS_PATH) {
			answerSettings(req, res, port);
		} else if (req.method === 'POST' && pathOf(req.url) === REPO_SETTINGS_PATH) {
			answerRepoSettings(req, res, port);
		} else if (req.method !== 'GET' && req.method !== 'HEAD') {
			res.writeHead(405, { allow: 'GET, HEAD' }).end();
		} else if (pathOf(req.url) === MANIFEST_PATH) {
			res.writeHead(200, {
				'content-type': 'application/manifest+json',
				'cache-control': 'no-cache',
				'x-content-type-options': 'nosniff'
			});
			res.end(req.method === 'HEAD' ? undefined : appManifest());
		} else if (icon(pathOf(req.url)) !== null) {
			res.writeHead(200, {
				'content-type': 'image/png',
				'cache-control': 'no-cache',
				'x-content-type-options': 'nosniff'
			});
			res.end(req.method === 'HEAD' ? undefined : icon(pathOf(req.url)));
		} else if (pathOf(req.url) === PAGE_STYLE_PATH) {
			// kept for good: other styles have another address
			sendText(
				req,
				res,
				200,
				{
					'content-type': 'text/css; charset=utf-8',
					'cache-control': 'max-age=31536000, immutable',
					'x-content-type-options': 'nosniff'
				},
				STYLE
			);
		} else if (lookAnswer(pathOf(req.url)) !== null) {
			const file = lookAnswer(pathOf(req.url));
			res.writeHead(200, {
				'content-type': file?.type,
				'cache-control': 'max-age=86400',
				'x-content-type-options': 'nosniff'
			});
			res.end(req.method === 'HEAD' ? undefined : file?.body);
		} else if (pathOf(req.url) === '/events') {
			const tabOpen = searchOf(req.url).get('view') === 'measures';
			listen(streamTo(req, res), tabOpen ? '/#measures' : '/', () => panelsNow(tabOpen));
		} else if (pathOf(req.url) === FACTORY_EVENTS) {
			const ask = factoryAsk(searchOf(req.url));
			const key = `${FACTORY_PATH}${askQuery(ask)}`;
			if (ask.feature === null || ask.session === null)
				listen(streamTo(req, res), key, () => drawFactoryNow(ask).main());
			// what an event brings of a Session is told from what this stream sent before, so its key is its own
			else
				listen(
					streamTo(req, res),
					`${key}#${String(followers++)}`,
					factorySessionEvents((cursor) => drawFactoryNow(ask, cursor)),
					{ json: true }
				);
		} else if (pathOf(req.url) === FACTORY_PATH) {
			const page =
				req.method === 'HEAD' ? '' : drawFactoryNow(factoryAsk(searchOf(req.url))).page();
			sendPage(req, res, 200, true, page);
		} else if (o.feature !== undefined && pathOf(req.url) === FEATURE_PATH) {
			// read from the Tracker as the panel opens; the read gives no Signal and writes nothing
			const links = linksFor(o.root, origin);
			const answered = featureAnswer(
				searchOf(req.url),
				o.feature,
				links,
				(id) => {
					// the factory has the Logbook in tabs of its own (`in=factory`, src/browser/factory.ts)
					if (searchOf(req.url).get('in') === 'factory') return '';
					// a Feature built in another repo of the owner has its Logbook in that repo
					const built = homeOf(id);
					return built === null
						? logbookSection(readLogbook(o.root, id), links, liveBuild(factoryNow(), id) !== null)
						: logbookSection(
								readLogbook(built.root, id),
								links,
								liveBuild(factoryAt(built.root), id) !== null,
								built.name
							);
				},
				(id) => readLogbook(homeOf(id)?.root ?? o.root, id).items.length > 0
			);
			void answered.then(({ status, body }) => {
				res.writeHead(status, {
					'content-type': 'text/html; charset=utf-8',
					'cache-control': 'no-store',
					'x-content-type-options': 'nosniff',
					// opened as a page of its own, the panel's markup may run and load nothing
					'content-security-policy': "default-src 'none'"
				});
				res.end(req.method === 'HEAD' ? undefined : body);
			});
		} else if (pathOf(req.url) === '/') {
			// the page with a query is the page: `/?repo=<name>#fleet` is the sidebar's link to one repo's Fleet, which the page's script reads
			if (req.method === 'HEAD') sendPage(req, res, 200, true, '');
			else {
				const { panels, counts } = drawNow();
				sendPage(req, res, 200, true, PAGE(panels, linksFor(o.root, origin), counts));
			}
		} else if (
			pathOf(req.url) === OLD_HANDBOOK_PATH ||
			pathOf(req.url).startsWith(`${OLD_HANDBOOK_PATH}/`)
		) {
			// the browser keeps the address's anchor
			const url = urlOf(req.url);
			const rest = url.pathname.slice(OLD_HANDBOOK_PATH.length);
			res.writeHead(301, { location: `${HANDBOOK_PATH}${rest}${url.search}` });
			res.end();
		} else if (
			pathOf(req.url) === HANDBOOK_PATH ||
			pathOf(req.url).startsWith(`${HANDBOOK_PATH}/`)
		) {
			// the rest of the path names an Article by its file's name, `cli`; anything the Handbook lacks is its 404
			const url = urlOf(req.url);
			const slug = url.pathname.slice(HANDBOOK_PATH.length + 1).replace(/\/+$/, '');
			const { status, page } = handbookPage(
				/^[a-z0-9-]*$/.test(slug) ? slug : '\0',
				url.searchParams.get('from'),
				linksFor(o.root, origin)
			);
			sendPage(req, res, status, false, page);
		} else if (pathOf(req.url) === WORKFLOWS_PATH) {
			// the page reads each Step's prompt file, which takes a turn
			void workflowsPage(o.root, linksFor(o.root, origin), sideNow()).then(
				(page) => {
					sendPage(req, res, 200, false, page);
				},
				() => res.destroy()
			);
		} else if (pathOf(req.url) === CHANGELOG_PATH) {
			sendPage(req, res, 200, false, changelogPage(linksFor(o.root, origin), sideNow()));
		} else if (pathOf(req.url) === SETTINGS_PATH) {
			const away = throughAllowHost(req.headers, port);
			void settingsPullsNow()
				.then((stand) => {
					const page = settingsPage(
						o.root,
						o.env ?? process.env,
						linksFor(o.root, origin),
						sideNow(),
						{ away, saves: settingsPulls !== null, ...stand },
						o.alive
					);
					// its forms post to this server, so its policy lets it connect here
					sendPage(req, res, 200, true, page);
				})
				.catch(() => res.destroy());
		} else if (pathOf(req.url).startsWith(html`${TEMPLATES_PATH}/`)) {
			// one segment after the templates' path, decoded, which names a shipped template
			let name: string | null;
			try {
				name = decodeURIComponent(pathOf(req.url).slice(TEMPLATES_PATH.length + 1));
			} catch {
				name = null;
			}
			if (name === null || name === '' || name.includes('/')) {
				sendNothing(req, res);
				return;
			}
			void templatePage(o.root, name, linksFor(o.root, origin), sideNow()).then(
				({ status, page }) => {
					sendPage(req, res, status, false, page);
				},
				() => res.destroy()
			);
		} else if (pathOf(req.url).startsWith(html`${WORKFLOWS_PATH}/`)) {
			// one segment, decoded, which names a map by its anchor
			let anchor: string | null;
			try {
				anchor = decodeURIComponent(pathOf(req.url).slice(WORKFLOWS_PATH.length + 1));
			} catch {
				anchor = null;
			}
			if (anchor === null || anchor === '' || anchor.includes('/')) {
				sendNothing(req, res);
				return;
			}
			void workflowPage(o.root, anchor, linksFor(o.root, origin), sideNow()).then(
				({ status, page }) => {
					sendPage(req, res, status, false, page);
				},
				() => res.destroy()
			);
		} else if (req.url?.startsWith('/features/')) {
			// `<id>`, `<id>/events` or `<id>/case-file.md`; the id is decoded, and reaches a file only through logbookPath, which encodes it again
			const path = req.url.slice('/features/'.length).split(/[?#]/)[0] ?? '';
			const [raw = '', events, ...more] = path.split('/');
			const id = featureId(raw);
			const wantsCaseFile = events === CASE_FILE_NAME;
			// `?repo=<name>`: the Logbook of a Build in another repo the run builds in, read from that repo's recorded root
			// a Feature of another repo of the owner (an id `owner/name#N`, docs/adr/0026) is built, and recorded, in that repo, so its Logbook is read there when the run has recorded the repo
			const repo =
				searchOf(req.url).get('repo') ?? (id === null ? null : (homeOf(id)?.name ?? null));
			const at = repo === null ? null : otherRoot(repo, id);
			// `?from=<view>`: the view the link was in, where the page's trail starts; none, or one the page does not have, starts it at the Board
			const from = viewOf(searchOf(req.url).get('from'));
			// `?from=factory`: the factory is no view, so its crumb is handed to the trail
			const fromFactory = searchOf(req.url).get('from') === 'factory';
			const trailOf = (links: Links): Links =>
				fromFactory && id !== null
					? {
							...links,
							back: {
								text: 'Factory',
								href: `${FACTORY_PATH}${askQuery({ feature: id, repo })}`
							}
						}
					: links;
			if (more.length > 0 || (events !== undefined && events !== 'events' && !wantsCaseFile)) {
				sendNothing(req, res);
			} else if (id === null) {
				res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
				res.end('Not a Feature id\n');
			} else if (repo !== null && at === null) {
				res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
				res.end('No such repo in this run\n');
			} else if (wantsCaseFile) {
				void caseFileNow(id, at).then(
					(text) => {
						if (text === null) {
							res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
							res.end(
								req.method === 'HEAD'
									? undefined
									: 'Nothing is recorded for this Feature on this machine\n'
							);
							return;
						}
						res.writeHead(200, {
							'content-type': 'text/markdown; charset=utf-8',
							'cache-control': 'no-store',
							'x-content-type-options': 'nosniff'
						});
						res.end(req.method === 'HEAD' ? undefined : text);
					},
					() => res.destroy()
				);
			} else if (repo !== null && at !== null) {
				if (events !== undefined) {
					listen(streamTo(req, res), `/features/${id}?repo=${repo}&from=${from ?? ''}`, () =>
						otherLogbookNow(id, at, from)
					);
				} else {
					const page = logbookPage(
						readLogbook(at, id),
						factoryAt(at),
						trailOf(featureLinks(linksOf(at), from, at, pullsAt(at))),
						undefined,
						tracker?.lists(),
						repo,
						featureActions(at, id),
						pullsAt(at),
						sideNow(),
						featureGo(id),
						false,
						new Map(),
						false,
						reviewFixRounds(at)
					);
					sendPage(req, res, 200, true, page);
				}
			} else if (events !== undefined) {
				listen(streamTo(req, res), `/features/${id}?from=${from ?? ''}`, () =>
					logbookNow(id, from)
				);
			} else {
				const links = trailOf(featureLinks(linksFor(o.root, origin), from, o.root, pullsNow()));
				const page = logbookPage(
					readLogbook(o.root, id),
					factoryNow(),
					links,
					undefined,
					tracker?.lists(),
					undefined,
					featureActions(o.root, id),
					pullsNow(),
					sideNow(),
					featureGo(id),
					canPost,
					repliesNow(o.root, id),
					true,
					reviewFixRounds(o.root)
				);
				sendPage(req, res, 200, true, page);
			}
		} else if (req.url?.startsWith('/sessions/')) {
			// `<id>`, `<id>/events` or `<id>/lines/<passage-n|call-n>`; the id is taken as it is, never decoded: only letters, digits, `-` and `_` name a Transcript
			const path = req.url.slice('/sessions/'.length).split(/[?#]/)[0] ?? '';
			const [id = '', events, ...more] = path.split('/');
			if (!isSessionId(id)) {
				res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
				res.end('Not a Session id\n');
				return;
			}
			const line = events === 'lines' && more.length === 1 ? (more[0] ?? '') : null;
			if (line === null && (more.length > 0 || (events !== undefined && events !== 'events'))) {
				sendNothing(req, res);
				return;
			}
			// a Session of the Home repo, else of another repo the run builds in, whose Logbook links to it; a Session id is the run's own and names one Session wherever it ran
			const found = findSession(
				[o.root, ...(o.repos?.() ?? []).map((r) => r.root)],
				id,
				null,
				pidIsAlive
			);
			const at = found?.at ?? o.root;
			const followed = found?.followed ?? null;
			// `?from=<view>`: the view the link was in, where the page's trail starts, and which its link to the Logbook keeps
			const from = viewOf(searchOf(req.url).get('from'));
			// one line's pane detail, which the page's script asks for when the line is selected
			if (line !== null) {
				const detail =
					followed === null || !/^(?:passage|call)-\d+$/.test(line)
						? null
						: transcriptDetail(
								sessionPassages(followed.session.transcript, passagesOptions(at)),
								followed.session.runs,
								followed.session.id,
								line
							);
				if (detail === null) sendNothing(req, res);
				else {
					res.writeHead(200, {
						'content-type': 'text/html; charset=utf-8',
						'cache-control': 'no-store',
						'content-security-policy': "default-src 'none'"
					});
					res.end(req.method === 'HEAD' ? undefined : detail);
				}
				return;
			}
			if (events !== undefined) {
				if (followed === null) sendNothing(req, res);
				else streamSession(req, res, id, at, from);
				return;
			}
			// `?from=factory` on two tries compared: the way back is the Session open there, as the rest of the address says
			const inFactory = factoryAsk(searchOf(req.url));
			const links: Links = {
				...fromView(linksAt(at), from),
				...(searchOf(req.url).get('from') === 'factory' && inFactory.feature !== null
					? {
							back: {
								text: 'Factory',
								href: `${FACTORY_PATH}${askQuery({ ...inFactory, session: id })}`
							}
						}
					: {})
			};
			// the sidebar is the Home repo's, whichever repo the Session ran in
			const counts = sideNow();
			const live = followed?.state === 'going';
			// `?with=<other>` puts another try of the same Ticket beside it; the address is taken as it is, never decoded further
			const query = req.url.includes('?')
				? req.url.slice(req.url.indexOf('?') + 1).split('#')[0]
				: '';
			const asked = new URLSearchParams(query).getAll('with');
			let compared: CompareSide | null = null;
			if (followed !== null && asked.length > 0) {
				const ok = compareWith(readEntries(ledgerPath(at)), followed.session, asked);
				if (!ok.ok) {
					res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
					res.end(`${ok.message}\n`);
					return;
				}
				const other = followSession(at, ok.other, null, pidIsAlive);
				if (other === null) {
					sendPage(req, res, 404, false, noSessionPage(ok.other, links, counts));
					return;
				}
				compared = {
					session: other.session,
					live: other.state === 'going',
					where: whereOf(at, other)
				};
			}
			let page: string;
			if (followed === null) page = noSessionPage(id, links, counts);
			else {
				const where = whereOf(at, followed);
				const actions = compared === null ? sessionActions(at, where) : undefined;
				// the Feature's title for the trail, from the Tracker's last read where the ledger has none
				const featureTitle =
					where.feature === null
						? undefined
						: titlesOf(
								at === o.root ? factoryNow() : factoryAt(at),
								tracker?.lists().last ?? null
							).get(where.feature);
				page =
					compared === null
						? sessionPage(followed.session, links, {
								live,
								copy: copyCommandForSession(at, followed.session),
								passages: passagesOptions(at),
								where,
								book: bookOfSession(at, where),
								tries: triesOf(readEntries(ledgerPath(at)), followed.session),
								counts,
								...(featureTitle === undefined ? {} : { title: featureTitle }),
								...(actions === undefined ? {} : { actions })
							})
						: comparePage(
								[{ session: followed.session, live, where }, compared],
								links,
								passagesOptions(at),
								counts,
								featureTitle
							);
			}
			// a Session's own page asks for each line's detail as it is selected, so it may fetch from this server, as a live page's events and a press of its actions do
			sendPage(
				req,
				res,
				followed === null ? 404 : 200,
				followed !== null && compared === null,
				page
			);
		} else {
			sendNothing(req, res);
		}
	});

	// The file change brings the event; the slow look also catches what no file says, a run whose process died. The watch is the one `watchRun` uses.
	const watcher = watchFactory(
		o.root,
		(why) => {
			if (why === 'file') redraws.changed();
			else redraws.slowLook();
		},
		o.env
	);

	return new Promise((done, fail) => {
		// a port that is taken leaves nothing running behind it
		server.once('error', (fault) => {
			tracker?.stop();
			pulls?.stop();
			onCodeHost?.stop();
			stopOthers();
			sweeps?.stop();
			watcher.close();
			redraws.stop();
			fail(fault);
		});
		server.listen(o.port, HOST, () => {
			const where = server.address();
			if (where === null || typeof where === 'string') {
				server.close();
				server.emit('error', new Error('nightjar ui listens on no port'));
				return;
			}
			const { address, port } = where;
			// every page's How this works reads the Handbook: read it now, once, so the first request does not wait on every Article being parsed
			shippedHandbook();
			done({
				address,
				port,
				trackerRead: () => tracker?.reading() ?? Promise.resolve(),
				close: () =>
					new Promise<void>((ended) => {
						tracker?.stop();
						pulls?.stop();
						onCodeHost?.stop();
						stopOthers();
						sweeps?.stop();
						watcher.close();
						redraws.stop();
						server.closeAllConnections();
						server.close(() => ended());
					})
			});
		});
	});
}
