# `@nonameolsson/nightjar`

The types and contract suites a custom Adapter module is written and tested with, and the Adapters Nightjar ships. [Custom Adapter modules](../../custom-adapters.md) shows how to write one.

An item marked Unreleased is on `main` but not in the latest release yet.

## Functions

### `canCreate`

Whether a Tracker can make Features and Tickets too, as `nightjar create` and an Exploration need: true when it has every method of `FeatureWriter`.

```ts
function canCreate(tracker: Tracker): tracker is Tracker & FeatureWriter
```

### `canSweep`

Whether a Tracker can read and make Sweeps, as `nightjar sweep` needs: true when it has every method of `SweepMaker`.

```ts
function canSweep(tracker: Tracker): tracker is Tracker & SweepMaker
```

### `configJsonSchema`

`factory.json`'s schema as JSON Schema, the input it accepts: what `schema/factory.schema.json` holds.

```ts
function configJsonSchema(): object
```

### `decisionPointer`

What the top text says after an issue that has a Decision comment, as GitHub numbers it.

```ts
const decisionPointer: (decision: number) => string
```

### `decisionReply`

What a Decision comment tells a person under its Choices: its number and a letter, as a conversation comment has no thread to reply in.

```ts
const decisionReply: (decision: number) => string
```

### `decisionText`

The comment GitHub gets for a person's issue with Choices and no line on the diff (GLOSSARY.md, Choice), top level on the pull request: headed `Decision N`, then the issue as a Review thread asks it, but for the reply line, ending with the footer, so it is never Feedback. `review` is the link of the review `postReview` posted it for.

```ts
function decisionText(issue: DecisionIssue, review: string): string
```

### `footer`

Nightjar's signature on every comment and reply it posts, which links "Nightjar" to `article`, the Article of docs/articles/ (its file name without `.md`) that explains the text. Without a Nightjar App it signs in as a person, often the reviewer, so the footer alone tells its words from theirs; with one, the App's bot is its author first (docs/adr/0051), and the footer still marks its words. A comment written before the footer linked says `_Built by Nightjar._`, and still reads as Nightjar's.

```ts
function footer(article: string): string
```

### `isReviewThread`

Whether a thread is a Review thread: `me`, the signed-in account, started it with a comment that ends with the footer. A thread a person started is never one, even when Nightjar answered in it.

```ts
function isReviewThread(comments: readonly ThreadComment[], me: string): boolean
```

### `isStatusNote`

Whether a comment's body is a Status note: it opens with the marker.

```ts
const isStatusNote: (body: string) => boolean
```

### `loadConfig`

The repo's factory.json, or a ConfigError naming each field that is wrong. `version` is the running Nightjar's; the specs hand one in.

```ts
function loadConfig(root: string, version: string = packageVersion()): Config
```

### `openAzureDevOps`

A second organization's API passes the first one's `signIn`, so a person still signs in once.

```ts
function openAzureDevOps(
	organization: string,
	root: string,
	env: Env,
	signIn: AzureDevOpsSignIn = azureDevOpsSignIn(azRunner(root, env), env),
	request: AzureDevOpsRequest = fetchRequest
): AzureDevOpsApi
```

### `personReplied`

Whether a person replied in the thread: a comment after the first by another login, or one without the footer.

```ts
const personReplied: (comments: readonly ThreadComment[], me: string) => boolean
```

### `pickedIn`

A reply in the thread of `question`, with its pick set when it is trusted and picks one of the question's Choices; else as it was. An untrusted author's reply never picks.

```ts
function pickedIn(
	reply: Feedback,
	question: { readonly id: string; readonly choices: readonly Choice[] }
): Feedback
```

### `pickedInDecision`

A conversation comment, with its pick set when it is trusted and its first word is a Decision's number and a letter of that Decision's Choices (`2B`, `2 b`). `before` are the Decisions said above it on the conversation, oldest first: of two with one number it picks on the later, so a comment never answers a Decision posted after it. Any other comment, and an untrusted author's, is as it was.

```ts
function pickedInDecision(
	reply: Feedback,
	before: readonly (AskedDecision & { readonly id: string })[]
): Feedback
```

### `placeIssues`

Sorts the Review's issues before posting, since GitHub refuses a whole review when one of its line comments is off the diff. `onDiff` says whether a line of a file is on the new side of the pull request's diff.

```ts
function placeIssues(
	issues: readonly ReviewIssue[],
	onDiff: (file: string, line: number) => boolean
): PlacedIssues
```

### `questionsWith`

Each asked question with its trusted picks among `feedback`, oldest first, and the latest of them by time, the later of two at one moment as `feedback` lists them.

```ts
function questionsWith(
	asked: readonly (AskedQuestion & {
		readonly id: string;
		readonly url?: string;
		readonly number?: number;
	})[],
	feedback: readonly Feedback[]
): ChoiceQuestion[]
```

### `readDecision`

A Decision comment read back into its number, its review's link, the problem and the Choices `decisionText` wrote in it; null for any other comment, one that is not Nightjar's (it lacks the footer) included.

```ts
function readDecision(body: string): AskedDecision | null
```

### `readPick`

The Choice a reply picks, and the rest of it as the note: its first word is one of `choices`' letters, in either case, optionally followed by `.`, `)`, `:` or `,`. Null for any other reply, which is Feedback as before.

```ts
function readPick(
	body: string,
	choices: readonly Choice[]
): { readonly letter: string; readonly note: string } | null
```

### `readQuestion`

A Review thread's first comment read back into the problem and the Choices `threadText` wrote in it; null for one that offers no Choices, or that is not Nightjar's (it lacks the footer). A Code host keeps only the words it posted, so this is how it knows a thread's Choices. A label holding `. ` is split at its first one, which leaves the Choice's words whole when joined again.

```ts
function readQuestion(body: string): AskedQuestion | null
```

### `resolvedByLaterReview`

Whether a later Review resolves this unresolved thread: an earlier Review's thread no person replied in. One a person replied in stays open until a person resolves it.

```ts
const resolvedByLaterReview: (comments: readonly ThreadComment[], me: string) => boolean
```

### `reviewText`

The review's top text: the verdict, the summary, then each issue in `listed`, then a link to the `earlier` review it replaces when there is one, ending with the footer. Given every issue and no earlier review, it is the plain comment a Code host without postReview gets. An issue `placeIssues` gave a Decision is followed by what `pointer` says of its number; a Code host that answers it in a thread of its own says so instead.

```ts
function reviewText(
	review: Review,
	listed: readonly ApartIssue[] = review.issues,
	earlier?: string,
	pointer: (decision: number) => string = decisionPointer
): string
```

### `sourceMarker`

The hidden marker on each Feature a Source makes, by which the Tracker is searched.

```ts
const sourceMarker: (source: string, key: string) => string
```

### `statusNoteOf`

The Feature's Status note among its comments, oldest first: the first one `me`, the login Nightjar acts as, wrote, as the Adapter edits that one. Without one, the first that `owner` wrote with the marker and the footer: the note Nightjar wrote as its person before a Nightjar App acted for them (docs/adr/0051), which the App's next note carries over and never edits. Pass `tracker.owner`; left out, only `me`'s note counts.

```ts
function statusNoteOf<C extends Pick<Comment, 'author' | 'body'>>(
	comments: readonly C[],
	me: string,
	owner?: string
): C | undefined
```

### `threadText`

A Review thread's first comment: the axis that found the issue, when it has one, then its problem, marked when it is a person's to settle, then a line for each Choice and how to reply when it offers any, ending with the footer, so it is never Feedback.

```ts
function threadText(issue: ReviewIssue): string
```

## Classes

### `AzureBoardsTracker`

The built-in Tracker for Azure Boards: Features and Tickets are work items, and Signals are tags.

```ts
class AzureBoardsTracker implements Tracker, FeatureWriter, SweepMaker {
	constructor(
		private readonly api: AzureDevOpsApi,
		private readonly settings: AzureBoardsSettings,
		private readonly names: SignalNames,
		// factory.json's trusted list; when set it replaces the Contributors default
		trusted?: readonly string[],
		// the Nightjar mark's name, factory.json's `mark`
		private readonly mark: string = DEFAULT_MARK
	)
}
```

### `AzureDevOpsApi`

Calls to one Azure DevOps organization's REST API, signed in through `signIn`: what the Azure Boards Tracker and the Azure Repos Code host call through.

```ts
class AzureDevOpsApi {
	constructor(
		readonly organization: string,
		readonly signIn: AzureDevOpsSignIn,
		private readonly request: AzureDevOpsRequest = fetchRequest,
		// the clock a Retry-After counts from, injected so a spec can fix it
		private readonly now: () => number = Date.now
	)
}
```

### `AzureDevOpsFailure`

An Azure DevOps call Nightjar cannot do without; its message names the call and the reason.

```ts
class AzureDevOpsFailure extends Error {
	constructor(
		message: string,
		// the HTTP status Azure DevOps answered, when it answered one
		readonly status?: number
	)
}
```

### `AzureReposCodeHost`

The built-in Code host for an Azure Repos repo: draft pull requests, Pull checks from Azure Pipelines, and Feedback from its threads.

```ts
class AzureReposCodeHost implements CodeHost {
	constructor(
		private readonly api: AzureDevOpsApi,
		private readonly settings: AzureReposSettings,
		private readonly git: AzureGitRunner,
		// a spec pushes to a folder instead
		remote?: string
	)
}
```

### `ConfigError`

What `loadConfig` throws when `factory.json` is missing or wrong; its message says what to fix, in Nightjar's words.

```ts
class ConfigError extends Error {}
```

### `FakeCodeHost`

A Code host held in memory, which meets the Code host contract: for a spec or a harness that needs one without a network.

```ts
class FakeCodeHost implements CodeHost {}
```

### `FakeTracker`

A Tracker held in memory, which meets the Tracker contract: for a spec or a harness that needs one without a network. `add` puts an item in it.

```ts
class FakeTracker implements Tracker, FeatureWriter, SweepMaker {
	constructor(
		// the signed-in person, whose comments are trusted
		readonly person = 'ann',
		private readonly now: () => Date = () => new Date(),
		// what the ids it makes start with, such as PROJ- for keys as Jira spells them
		private readonly prefix = ''
	)
}
```

### `GitHubCodeHost`

The built-in Code host for a GitHub repo, through the `gh` command: draft pull requests, Pull checks and Feedback.

```ts
class GitHubCodeHost implements CodeHost {
	constructor(
		readonly repo: string,
		gh: GhRunner,
		private readonly git: GitRunner,
		options: GitHubCodeHostOptions = {}
	)
}
```

### `GitHubFailure`

A GitHub call Nightjar cannot do without; its message names the call and gh's reason.

```ts
class GitHubFailure extends Error {}
```

### `GitHubTracker`

The built-in Tracker for GitHub Issues, through the `gh` command: a Feature is an issue, its Tickets are its sub-issues, and Signals are labels.

```ts
class GitHubTracker implements Tracker, FeatureWriter, SweepMaker {
	constructor(
		readonly repo: string,
		private readonly gh: GhRunner,
		private readonly names: SignalNames,
		// factory.json's trusted list; when set it replaces the write-access default
		private readonly trusted?: readonly string[],
		// the Nightjar mark's name, factory.json's `mark`
		private readonly mark: string = DEFAULT_MARK,
		// the login Nightjar acts as when it is not the one gh is signed in as: a Nightjar App's bot, whose installation token cannot read `user` (app-token.ts)
		private readonly actingLogin?: () => Promise<string>,
		// the person a Nightjar App acts for, config.json's assignee (Tracker.owner); left out without an App
		readonly owner?: string,
		// factory.json's tracker.reach: "owner" reads the issues of every repo of the repo's owner (docs/adr/0026)
		reach: 'repo' | 'owner' = 'repo'
	)
}
```

## Contract suites

### `assignContract`

The cases a Tracker with the optional `assign` meets: how a `go: true` Source gives the Go in its owner's name.

```ts
const assignContract: readonly ContractCase<TrackerHarness>[]
```

### `botPullsContract`

The cases a Code host with the optional `botPulls` meets.

```ts
const botPullsContract: readonly ContractCase<CodeHostHarness>[]
```

### `closeFeatureContract`

The cases a Tracker with the optional `closeFeature` meets (docs/adr/0029).

```ts
const closeFeatureContract: readonly ContractCase<TrackerHarness>[]
```

### `closeItemContract`

Unreleased.

The cases a Tracker with the optional `closeItem` meets.

```ts
const closeItemContract: readonly ContractCase<TrackerHarness>[]
```

### `codeHostContract`

The cases every Code host meets, fake, built in or a repo's own (docs/adr/0001). `nightjar contract` runs them over a module's harness.

```ts
const codeHostContract: readonly ContractCase<CodeHostHarness>[]
```

### `commitChecksContract`

The cases a Code host with the optional `commitChecks` meets.

```ts
const commitChecksContract: readonly ContractCase<CodeHostHarness>[]
```

### `evidenceContract`

The cases a Code host with the optional `attachEvidence` meets (docs/adr/0025).

```ts
const evidenceContract: readonly ContractCase<CodeHostHarness>[]
```

### `explorationsContract`

The cases a Tracker with the optional `explorations` meets.

```ts
const explorationsContract: readonly ContractCase<TrackerHarness>[]
```

### `featureWriterContract`

The cases a Tracker that can make Features and Tickets meets (docs/ticket-contract.md): what it makes is read back through its own methods.

```ts
const featureWriterContract: readonly ContractCase<TrackerHarness>[]
```

### `feedbackContract`

The cases a Code host with the optional `feedback` and `reply` meets.

```ts
const feedbackContract: readonly ContractCase<CodeHostHarness>[]
```

### `mergedPullsContract`

The cases a Code host with the optional `mergedNightjarPulls` meets, which ends a merged Feature's wait (docs/adr/0048).

```ts
const mergedPullsContract: readonly ContractCase<CodeHostHarness>[]
```

### `nightjarDraftsContract`

The cases a Code host with the optional `nightjarDrafts` meets.

```ts
const nightjarDraftsContract: readonly ContractCase<CodeHostHarness>[]
```

### `openItemsContract`

Unreleased.

The cases a Tracker with the optional `openItems` meets.

```ts
const openItemsContract: readonly ContractCase<TrackerHarness>[]
```

### `openPullsContract`

The cases a Code host with the optional `openPulls`, besides `feedback` and `reply`, meets.

```ts
const openPullsContract: readonly ContractCase<CodeHostHarness>[]
```

### `publishContract`

The cases a Code host with the optional `publish` meets.

```ts
const publishContract: readonly ContractCase<CodeHostHarness>[]
```

### `pullStateContract`

The cases a Code host with the optional `pullState` meets.

```ts
const pullStateContract: readonly ContractCase<CodeHostHarness>[]
```

### `pushProtectionContract`

The cases a Code host with the optional `pushProtection` meets.

```ts
const pushProtectionContract: readonly ContractCase<CodeHostHarness>[]
```

### `referencedContract`

The cases a Tracker with the optional `referenced` meets.

```ts
const referencedContract: readonly ContractCase<TrackerHarness>[]
```

### `releaseStateContract`

The cases a Code host with the optional `releaseState` meets, run with a harness that gives `release`.

```ts
const releaseStateContract: readonly ContractCase<CodeHostHarness>[]
```

### `reviewThreadsContract`

The cases a Code host with the optional `postReview` meets: how a Review's threads are posted and read back.

```ts
const reviewThreadsContract: readonly ContractCase<CodeHostHarness>[]
```

### `shelfContract`

The cases a Tracker with the optional `shelf` meets.

```ts
const shelfContract: readonly ContractCase<TrackerHarness>[]
```

### `sourcesContract`

The cases a Tracker with the optional `featuresFrom` meets.

```ts
const sourcesContract: readonly ContractCase<TrackerHarness>[]
```

### `statusNoteContract`

The cases a Tracker with the optional `statusNote` meets (docs/adr/0012).

```ts
const statusNoteContract: readonly ContractCase<TrackerHarness>[]
```

### `sweepMakerContract`

The cases a Tracker that reads and makes Sweeps meets (docs/adr/0023): each read back through its own methods.

```ts
const sweepMakerContract: readonly ContractCase<TrackerHarness>[]
```

### `ticketCountsContract`

The cases a Tracker with the optional `ticketCounts` meets.

```ts
const ticketCountsContract: readonly ContractCase<TrackerHarness>[]
```

### `trackerContract`

The cases every Tracker meets, fake, built in or a repo's own (docs/adr/0001). `nightjar contract` runs them over a module's harness.

```ts
const trackerContract: readonly ContractCase<TrackerHarness>[]
```

### `waitingOnContract`

The cases a Tracker with the optional `waitingOn` meets.

```ts
const waitingOnContract: readonly ContractCase<TrackerHarness>[]
```

## Constants

### `ConfigSchema`

The zod schema of `factory.json`, which `loadConfig` reads it with and `schema/factory.schema.json` is written from.

```ts
const ConfigSchema: z.ZodObject<…>
```

### `DEFAULT_SIGNAL_NAMES`

The names factory.json leaves unset: the Go has a mark of its own; the rest match the triage roles.

```ts
const DEFAULT_SIGNAL_NAMES: SignalNames
```

### `SHELF_MAX`

The most Features the page asks a Shelf for; the rest are a link to the Tracker.

```ts
const SHELF_MAX: 50
```

### `SIGNALS`

The Signals (GLOSSARY.md): shown under names a Tracker configures, never as tracker states (docs/adr/0002).

```ts
const SIGNALS: readonly ["go", "ready", "working", "needsInfo", "human", "explore"]
```

### `STATUS_MARKER`

The hidden first line of a Status note, by which it is found among a Feature's comments.

```ts
const STATUS_MARKER: "<!-- nightjar:status -->"
```

## Types

### `Account`

The Tracker account the run is signed in as, which a client compares with the person it shows (docs/adr/0015); `id` is null where the Tracker gives only a name.

```ts
interface Account {
	readonly name: string;
	readonly id: string | null;
}
```

### `AdapterContext`

What Nightjar hands the function that builds an adapter.

```ts
interface AdapterContext {
	// the repo's root, which the module path is resolved from
	readonly root: string;
	// factory.json's `options` for this adapter, as written
	readonly options: Readonly<Record<string, unknown>>;
	// the name each Signal has on the Tracker
	readonly signals: SignalNames;
	// the name of the Nightjar mark, from factory.json's `mark`: what a Tracker's `addMark` adds
	readonly mark: string;
	// factory.json's `trusted`; left out, the Tracker's own default applies
	readonly trusted?: readonly string[];
}
```

### `ApartIssue`

An issue off the diff, with the number of its Decision when it is a person's issue that offers Choices.

```ts
type ApartIssue = ReviewIssue & { readonly decision?: number };
```

### `AskedDecision`

A Decision comment read back: its number and the review it is from, then the problem and the Choices as `readQuestion` reads a thread's.

```ts
interface AskedDecision extends AskedQuestion {
	readonly number: number;
	readonly review: string;
}
```

### `AskedQuestion`

A person's issue with Choices, as `readQuestion` reads it back from the comment that asks it.

```ts
interface AskedQuestion {
	// without its axis or the mark that it is a person's to settle
	readonly problem: string;
	readonly choices: readonly Choice[];
}
```

### `AzureBoardsSettings`

What the Azure Boards Tracker reads from `factory.json`'s `tracker`: its project, and the work item types that play a Feature and a Ticket.

```ts
interface AzureBoardsSettings {
	readonly project: string;
	// the work item type that plays the Feature
	readonly featureType: string;
	// the work item type a Ticket is made as; without one, no Ticket is made
	readonly ticketType?: string | undefined;
}
```

### `AzureDevOpsSignIn`

How Nightjar signs in to Azure DevOps: the Azure CLI's token or a personal access token, as `openAzureDevOps` picks.

```ts
interface AzureDevOpsSignIn {
	// the Authorization header every call carries
	authorization(): Promise<string>;
	// what it signed in with, for the preflight line and the refusals
	via(): Promise<string>;
	// asks for a fresh token after Azure DevOps refused one; a personal access token has none fresher
	refresh(): Promise<void>;
}
```

### `AzureReposSettings`

What the Azure Repos Code host reads from `factory.json`'s `codeHost`: its project and repo, and whom and which checks it trusts.

```ts
interface AzureReposSettings {
	readonly project: string;
	readonly repo: string;
	readonly referencesAs: ReferencesAs;
	// factory.json's trusted list; when set it replaces the Contributors default
	readonly trusted?: readonly string[] | undefined;
	// factory.json's codeHost.trustedChecks: the names whose failed statuses count; when set it replaces Azure Pipelines
	readonly trustedChecks?: readonly string[] | undefined;
	// the prefixes of Nightjar's branches (branchPrefixesOf); `factory/` alone when left out
	readonly branchPrefixes?: readonly string[] | undefined;
	// the Nightjar mark's name, factory.json's `mark`; `nightjar` when left out
	readonly mark?: string | undefined;
}
```

### `Blocker`

An item a Ticket is blocked by, and whether it is still open.

```ts
interface Blocker {
	readonly id: ItemId;
	readonly open: boolean;
}
```

### `BotPull`

An open pull request a dependency bot opened from one of this repo's own branches, as a botPulls Source reads it.

```ts
interface BotPull {
	readonly pull: Pull;
	// the bot's title, such as `Bump left-pad from 1.0.0 to 1.1.0`; outside text, so the Source cleans it
	readonly title: string;
	// its head branch, which starts with one of the Source's prefixes
	readonly branch: string;
	// the commit its head branch points at, which its Pull checks ran on
	readonly headCommit: string;
	readonly checks: PullChecks;
	// whether its base branch holds commits its head lacks, as when the bot branched before a fix reached the base; optional, so a Code host module written before it still loads, and its pull requests then count as up to date
	readonly behind?: boolean;
}
```

### `ChangeRequest`

A review that requested changes on a pull request.

```ts
interface ChangeRequest {
	// `review:` and the host's own id, as the review's feedback id is
	readonly id: string;
	readonly author: string;
	readonly at: string;
	// whether its author is trusted, by the rule feedback is trusted by
	readonly trusted: boolean;
}
```

### `Choice`

One of the 2 to 4 ways a Review offers to settle a person's issue (GLOSSARY.md, Choice). Nightjar letters them from A, the recommended one first; the Review's own answer carries no letters.

```ts
interface Choice {
	readonly letter: string;
	readonly label: string;
	// one sentence on what follows from it
	readonly consequence: string;
	readonly recommended: boolean;
}
```

### `ChoicePick`

A reply that picks a Choice: the person's issue it answers, the Choice's letter, and the rest of the reply.

```ts
interface ChoicePick {
	// the person's issue's id on the Code host, as `ChoiceQuestion.id` gives it
	readonly question: string;
	// the Choice's letter, `A` onward, in upper case whatever the reply wrote
	readonly letter: string;
	// the rest of the reply, empty when there is none
	readonly note: string;
}
```

### `ChoiceQuestion`

A person's issue with Choices on the last Review Nightjar posted, as the Code host reads it back.

```ts
interface ChoiceQuestion {
	// the id of the comment that asks it, as a Feedback id is written (`comment:123`); a pick's `question` names it
	readonly id: string;
	// the issue's problem, without its axis or the mark that it is a person's to settle
	readonly problem: string;
	// lettered from A, the recommended one first
	readonly choices: readonly Choice[];
	// where a person replies to it in a browser: its thread's first comment, or the Decision comment that asks it. Optional, so a Code host module written before it still loads; without it the page links the pull request
	readonly url?: string;
	// a Decision's number, for a person's issue with no line, which is asked in a Decision comment and picked by commenting the number and the letter (`1A`); left out for one asked in a Review thread
	readonly decision?: number;
	// the latest trusted Feedback that picks one of its Choices; left out while none does
	readonly pick?: Feedback;
	// every trusted Feedback that picks one of its Choices, oldest first, `pick` last: once a Feedback round answered one, a later reply in its thread is new Feedback and not a pick, which only the branch's trailers tell (`standingPick` in src/feedback-round.ts). Optional, so a Code host module written before it still loads; without it `pick` is read alone
	readonly picks?: readonly Feedback[];
}
```

### `ClosedAs`

Unreleased.

How `closeItem` closes an item: its work is done, or it will not be done.

```ts
type ClosedAs = 'done' | 'not planned';
```

### `CodeHost`

Where Nightjar pushes a Feature's branch and opens its draft pull request (GLOSSARY.md: Code host). Each method is one thing the build loop asks of it; an optional one may be left out, and Nightjar skips what needs it.

```ts
interface CodeHost {
	// pushes the worktree's HEAD in `folder` to `branch` on the host; a push the host refuses because it holds a secret is thrown as a SecretRefused (src/secret-refused.ts), as a Rate limit is a RateLimit; any other failure is an Error
	push(folder: string, branch: string): Promise<void>;
	// the open pull request whose head is `branch`, else null
	openPull(branch: string): Promise<Pull | null>;
	createDraft(request: DraftRequest): Promise<Pull>;
	// replaces the body; the references placed before stay, in one references block at its end, whatever body it is given: one that holds the block already, as a body read back does, or several, gives the one
	editBody(pull: Pull, body: string): Promise<void>;
	// links each Ticket not linked yet; never closes one or sets its state
	placeReferences(pull: Pull, references: readonly TicketReference[]): Promise<void>;
	comment(pull: Pull, body: string): Promise<void>;
	// optional, so a Code host module written before it still loads: the open draft pull requests whose head branch starts with Nightjar's branch prefix, oldest first, and those Nightjar published itself, whose body carries the mark `markPublished` writes (a pull request a person marked ready is left out); a Code host without it gets no Pull-check pass and never publishes
	nightjarDrafts?(listing?: DraftsListing): Promise<NightjarDraft[]>;
	// optional: the branch prefixes whose branches are Nightjar's, from factory.json's branchPrefix (worktree.ts's branchPrefixesOf); left out, `factory/` alone
	readonly branchPrefixes?: readonly string[];
	// Optional, both or neither. Every page of each list; whatever ends with the footer is left out, whoever wrote it.
	feedback?(pull: Pull): Promise<Feedback[]>;
	// A line comment is answered in its thread, anything else in the conversation quoting its start; the body ends with the footer.
	reply?(pull: Pull, feedbackId: string, body: string): Promise<void>;
	// optional, so a Code host module written before it still loads: posts a person's own reply to one of their issues, `question` as `questions` names it: in its Review thread, or, for a Decision, as a comment on the pull request. The body is posted as written, with no footer, so it reads back as the person's Feedback and its pick (docs/adr/0054). A Code host without it lets `nightjar ui` only link where to reply
	answer?(pull: Pull, question: string, body: string): Promise<void>;
	// optional, so a Code host module written before it still loads: the open pull requests, draft or not, of this repo's own branches that start with `prefix`, oldest first; a Code host without it, or without feedback and reply, gets no Feedback round a request for changes starts; without it, a rebuild drops the mark of a pull request Nightjar published
	openPulls?(prefix: string): Promise<OpenPull[]>;
	// optional, so a Code host module written before it still loads: whether the pull request conflicts with its base branch, read now; a Code host without it counts as unknown, and its drafts get no Conflicts section
	conflicts?(pull: Pull): Promise<ConflictState>;
	// optional, so a Code host module written before it still loads: takes Nightjar's own draft pull request out of draft (docs/adr/0006); one already out of draft stays so. It never merges, approves or closes one, and never turns one back into a draft. A Code host without it never publishes.
	publish?(pull: Pull): Promise<void>;
	// optional, so a Code host module written before it still loads: the open pull requests, draft or not, of this repo's own branches that start with any of `prefixes`, oldest first, with the Pull checks on each head commit; one from a fork is left out. A Code host without it cannot serve a botPulls Source.
	botPulls?(prefixes: readonly string[]): Promise<BotPull[]>;
	// optional, so a Code host module written before it still loads: whether the pull request was merged, and its commits, read now, whatever its state; a Code host without it shows no Autonomy in `nightjar ui`'s Measures
	pullState?(pull: Pull): Promise<PullState>;
	// optional, so a Code host module written before it still loads: whether the merged pull request's commits are on the repo's newest `release/` branch, read now; the Fleet's Sweep grid shows it, and a Code host without it leaves the release cell blank. Read-only: it never moves a change into a release branch.
	releaseState?(pull: Pull): Promise<ReleaseState>;
	// optional, so a Code host module written before it still loads: posts the build's last Review on the head commit as one code review. Its top text is the verdict, then the Standards and Spec axes side by side, each with its summary (`reviewText`). Each issue whose file and line are on the new side of the pull request's diff starts a Review thread of its own, whose first comment names the issue's axis, then its problem ending with the footer (`threadText`, which marks an issue whose `fix` is `person` as a person's to settle); every other issue goes in the top text as `file:line`, under its axis (`placeIssues`); one of them that is a person's with Choices also gets a place to be answered, which the top text points to: a top-level pull request comment headed `Decision N` (`decisionText`) on GitHub, a thread with no file on Azure Repos. The verdict is Nightjar's, as `Review.verdict` says, and changes none of this: it is never an approval or a request for changes. A Code host without it gets the Review as a plain comment.
	postReview?(pull: Pull, review: Review): Promise<PostedReview>;
	// optional, so a Code host module written before it still loads: each person's issue with Choices on the last Review `postReview` posted on the pull request, in the Review's order, with its latest trusted pick (`ChoiceQuestion`). The Review threads on a line come first, then the Decisions by their numbers. The Code host reads a pick from a trusted reply in the issue's Review thread (or its thread with no file) whose first word is one of its letters, in either case, optionally followed by `.`, `)`, `:` or `,` (`readPick`), and from a trusted conversation comment whose first word is a Decision's number and one of its letters (`2B`, `2 b`; `pickedInDecision`), and sets it on that reply's Feedback too. A Code host without it reads no picks, and its Feedback rounds answer a reply with a letter as any other Feedback. `scope` is `last` by default; with `every` it lists the person's issues of every Review Nightjar posted on the pull request, oldest Review first, each Review's in the order above, which is how a settled issue (`Settled`) is read after later Reviews replaced it as the last.
	questions?(pull: Pull, scope?: QuestionScope): Promise<ChoiceQuestion[]>;
	// optional, so a Code host module written before it still loads: the merged pull requests whose head is `branch`, newest first; a Code host without it leaves a branch whose pull request merged as it is, and the next build goes on from its old commits
	mergedPulls?(branch: string): Promise<MergedPull[]>;
	// optional, so a Code host module written before it still loads: the pull requests of this repo's own branches under Nightjar's branch prefixes (`branchPrefixes`) that merged at or after `since`, an ISO time, newest first, each with its whole body; one closed without merging, or from a fork, is left out. Read from the Code host's list of closed pull requests, most recently changed first, stopping at `since`, so a run that looks each poll costs one read of that list, not one per Feature. Read-only. A Code host without it leaves a merged Feature's Status note and Signals as they were (docs/adr/0048).
	mergedNightjarPulls?(since: string): Promise<MergedNightjarPull[]>;
	// optional, so a Code host module written before it still loads: what the Code host's own checks say of `commit`, read now (`CommitCheckState`), as the report of a red base asks it to tell a failure only this machine has from one the base has everywhere. Read-only. A caller treats a Code host without it, and a read that rejects, as "can't tell".
	commitChecks?(commit: string): Promise<CommitCheckState>;
	// optional, so a Code host module written before it still loads: whether the repo's push protection is on (`PushProtection`), read now, which `nightjar doctor` warns on when it is `no`. Read-only. A Code host without it, and a read that rejects, count as `unknown`, and doctor then says nothing.
	pushProtection?(): Promise<PushProtection>;
	// optional, so a Code host module written before it still loads: puts the Nightjar mark on Nightjar's own draft pull request, under the name factory.json's `mark` gave when the Code host was built (GLOSSARY.md). Adding it to a pull request that has it is no fault. Nightjar calls it each time the run opens or updates its draft, never on a bot's pull request or a person's. The mark is no Signal: Nightjar never reads it, never takes it off, and finds its drafts by their branch prefix, so a Code host has no method for either. Left out, the Code host never marks.
	markPull?(pull: Pull): Promise<void>;
	// optional, so a Code host module written before it still loads: asks the person `reviewer`, a login, to review the pull request, so the Code host notifies them (docs/adr/0051). The build calls it for Nightjar's own draft with the owner, when the draft opens and when Publish takes it out of draft, and only when a Nightjar App acts for that owner: a Code host refuses a request to a pull request's author. A refusal it throws is said and written to the Logbook, never a fault. Asking one already asked is no fault. It never approves, merges or changes the pull request. Left out, the Code host requests nothing.
	requestReview?(pull: Pull, reviewer: string): Promise<void>;
	// optional, so a Code host module written before it still loads: puts the Evidence's screenshots `files`, PNGs inside the worktree `folder`, where a person reading the draft pull request of `branch` sees them, and gives one `{ file, url }` per file it could attach, and `{ file, why }` for one it could not. It never touches the Feature's branch, its index or its working tree (docs/adr/0025), and a failure it gives as `why` rather than throws: the Evidence is advisory. A Code host without it leaves the draft naming each screenshot by its file.
	attachEvidence?(
		folder: string,
		branch: string,
		files: readonly string[]
	): Promise<EvidenceLink[]>;
}
```

### `CodeHostFactory`

What a repo's own Code host module exports as `createCodeHost`: it makes the Code host from the context Nightjar hands it (docs/custom-adapters.md).

```ts
type CodeHostFactory = (context: AdapterContext) => CodeHost | Promise<CodeHost>;
```

### `CodeHostHarness`

Makes a Code host with an empty repo that has only its base branch.

```ts
type CodeHostHarness = () => Promise<CodeHostSubject>;
```

### `CodeHostSubject`

A Code host under test, made by a `CodeHostHarness`, with what the contract needs to look behind it: the branches, commits and pull requests on the host itself.

```ts
interface CodeHostSubject {
	readonly codeHost: CodeHost;
	// a branch on the host that pull requests can target
	readonly base: string;
	// makes one more commit in a worktree of the repo, ready to push, on the ones made before; the openPulls suite gives its message
	readonly commit: (
		message?: string
	) => Promise<{ readonly folder: string; readonly commit: string }>;
	// the commit `branch` points at on the host, else null
	readonly branch: (name: string) => Promise<string | null>;
	readonly pull: (pull: Pull) => Promise<PullView>;
	// what the Code host's own runs and a person do to a pull request; the nightjarDrafts suite needs it
	readonly drafts?: DraftsWorld;
	// needed when the Code host has `feedback` and `reply`
	readonly bench?: FeedbackBench;
	// needed when the Code host has `postReview`
	readonly reviews?: ReviewBench;
	// needed when the Code host has `attachEvidence`
	readonly evidence?: EvidenceBench;
	// needed for the `releaseState` suite, which runs only when the harness gives it
	readonly release?: ReleaseWorld;
	// called after the case, pass or fail
	readonly close?: () => Promise<void>;
}
```

### `Comment`

A comment on an item: who wrote it, what it says, when, and whether its author is trusted.

```ts
interface Comment {
	readonly author: string;
	readonly body: string;
	readonly at: string;
	// whether its author is trusted, so the comment may reach the Coding agent
	readonly trusted: boolean;
}
```

### `CommitCheckState`

What the Code host's own checks say of one commit, whatever pull request it is on: `passed` when every check finished green, a skip or a neutral result, `failed` when one finished red (even while others still run), `pending` when none is red and one has not finished, and `none` when the Code host has no check on it.

```ts
type CommitCheckState = 'passed' | 'failed' | 'pending' | 'none';
```

### `Config`

A repo's `factory.json`, read and resolved with Nightjar's defaults, as `loadConfig` gives it.

```ts
type Config = Omit<z.infer<typeof ConfigSchema>, '$schema' | 'nightjar'> & {
	readonly signals: SignalNames;
};
```

### `ConflictState`

Whether a pull request conflicts with its base branch; unknown while the host has not worked it out.

```ts
type ConflictState = 'yes' | 'no' | 'unknown';
```

### `ContractCase`

One rule an Adapter must keep; any test runner runs it as `it(c.name, () => c.run(harness))`.

```ts
interface ContractCase<Harness> {
	readonly name: string;
	readonly run: (harness: Harness) => Promise<void>;
}
```

### `DecisionIssue`

A person's issue with Choices that has no line on the diff, numbered from 1 in the Review's order, which is answered apart from the Review threads (GLOSSARY.md, Choice).

```ts
interface DecisionIssue extends ReviewIssue {
	readonly decision: number;
	readonly choices: readonly Choice[];
}
```

### `DiffFile`

A file of a pull request's diff: the lines of its new side that its hunks hold, `from` to `to`.

```ts
interface DiffFile {
	readonly path: string;
	readonly hunks: readonly { readonly from: number; readonly to: number }[];
}
```

### `DraftRequest`

A draft pull request to open: its title, its head and base branches, and its body.

```ts
interface DraftRequest {
	readonly title: string;
	readonly head: string;
	readonly base: string;
	readonly body: string;
}
```

### `DraftsListing`

How `nightjarDrafts` lists Nightjar's drafts.

```ts
interface DraftsListing {
	// list each draft's commits too, which costs the Code host a read per draft
	readonly commits?: boolean;
}
```

### `DraftsWorld`

What happens to a pull request outside Nightjar, which a Code host Adapter only reads back.

```ts
interface DraftsWorld {
	// the Pull checks on the pull request's head commit: still running, or finished with these failed
	readonly checks: (pull: Pull, checks: PullChecks) => Promise<void>;
	// one Pull check finishes green on the pull request's head commit
	readonly passed: (pull: Pull) => Promise<void>;
	// one Pull check, and no other, is finished red on the pull request's head commit, its detail in annotations on lines of files, as code scanning reports its alerts; left out for a Code host that reads none
	readonly annotated?: (
		pull: Pull,
		failed: {
			readonly check: string;
			readonly summary: string;
			readonly annotations: readonly {
				readonly path: string;
				readonly line: number;
				readonly title: string;
				readonly message: string;
			}[];
		}
	) => Promise<void>;
	// an account other than the one the Adapter is signed in as reviews or comments on it
	readonly engage: (pull: Pull) => Promise<void>;
	// a person marks it ready for review
	readonly ready: (pull: Pull) => Promise<void>;
	// a person closes it
	readonly closePull: (pull: Pull) => Promise<void>;
	// the pull request's head branch moves to a fork of the repo, as one opened from a fork has it; the botPulls suite needs it
	readonly fork?: (pull: Pull) => Promise<void>;
	// the base branch gains a commit the pull request's head lacks, as when a fix reaches it after the bot branched; the botPulls suite needs it
	readonly behind?: (pull: Pull) => Promise<void>;
	// a person merges it, which closes it; the pullState suite needs it
	readonly merge?: (pull: Pull) => Promise<void>;
	// the Code host's own checks on a commit reach `state`, as `commitChecks` reads them; the commitChecks suite needs it
	readonly commitChecks?: (commit: string, state: CommitCheckState) => Promise<void>;
	// the repo's push protection reaches `state` (`unknown`: the Code host does not show the setting); the pushProtection suite needs it
	readonly pushProtection?: (state: PushProtection) => Promise<void>;
}
```

### `EvidenceBench`

What a harness adds for a Code host that has `attachEvidence`.

```ts
interface EvidenceBench {
	// what a person who opens `url` gets, as text; null when it shows them nothing
	readonly open: (url: string) => Promise<string | null>;
	// a stamp of the worktree `folder` as git sees it: its HEAD, its index and its working tree, which attachEvidence leaves as they were
	readonly worktree: (folder: string) => Promise<string>;
}
```

### `EvidenceLink`

One screenshot `attachEvidence` was given, by its file: the link a person opens it by on the Code host, or why the Code host could not attach it.

```ts
type EvidenceLink =
	{ readonly file: string; readonly url: string } | { readonly file: string; readonly why: string };
```

### `FailedCheck`

One failed Pull check, as the Code host shows a person why it is red.

```ts
interface FailedCheck {
	// the check's name, such as `CI / test`
	readonly check: string;
	// the job that failed, and its step that failed; empty when the Code host names none
	readonly job: string;
	readonly step: string;
	// the end of the failed job's log, cut to its last lines
	readonly logTail: string;
	// the whole of the failed job's log, unstamped as `logTail` is, when the Code host read it; left out when it read none (an expired log, a token that may not read it, a status with only a description). The Pull-check pass saves it to a file for the Session to grep, before `logTail`'s lines are cut. A Code host module that gives only `logTail` works as before, and its Pull-check fix is offered no file.
	readonly log?: string;
}
```

### `FakeItem`

An issue or work item as `FakeTracker` holds it.

```ts
interface FakeItem {
	readonly id: ItemId;
	readonly title: string;
	readonly body: string;
	readonly open: boolean;
	readonly assignees: readonly string[];
	readonly signals: readonly Signal[];
	// its Tickets, in its own order; an item with none is no Feature
	readonly children: readonly ItemId[];
	readonly blockedBy: readonly ItemId[];
	readonly comments: readonly Comment[];
	// when it was made, as an ISO date; left out, the order it was added in says
	readonly at?: string;
	// when it was last changed, as an ISO date; each change through the fake stamps it a minute after the change before
	readonly updated?: string;
	// who made it; left out, the signed-in person
	readonly author?: string;
	// its labels that are no Signal; the names of its Signals are not among them
	readonly labels?: readonly string[];
	readonly milestone?: string;
}
```

### `FakeLineThread`

A thread on a line of the diff: a Review thread, one issue of a posted Review, or one a person's line comment started; and the replies in it.

```ts
interface FakeLineThread {
	readonly pull: number;
	// the url of the review that started it; none for a thread a person started
	readonly review?: string;
	readonly path: string;
	// null for a line the head commit lost
	readonly line: number | null;
	// the comment that started it, then each reply, oldest first
	readonly comments: FakeThreadComment[];
	// set once a later Review resolves it
	resolved: boolean;
}
```

### `FakePull`

A pull request as `FakeCodeHost` holds it: the draft it was opened as, and what happened on it since.

```ts
interface FakePull extends Pull, DraftRequest {
	// false once a person marks it ready for review, or Nightjar publishes it
	readonly draft: boolean;
	// false once it is closed or merged
	readonly open: boolean;
	readonly references: readonly TicketReference[];
	// the comments Nightjar left
	readonly comments: readonly string[];
	// the Pull checks on its head commit; none until a spec sets them
	readonly checks: PullChecks;
	// whether a person other than Nightjar reviewed or commented on it
	readonly personEngaged: boolean;
	// the login that opened it, which the fake's drafts list; a spec sets it through `openedBy`, and it is left out until then, as from a Code host module that does not say
	readonly author?: string;
	// when it opened
	readonly openedAt: string;
	// how many Pull checks its head commit has; none until the Code host registers some
	readonly checkCount: number;
	// what the host says of a conflict with the base; `no` until a spec says otherwise
	readonly conflict: ConflictState;
	// whether its head branch is on a fork of the repo; a spec sets it
	readonly fromFork?: boolean;
	// whether a person merged it; a spec sets it
	readonly merged?: boolean;
	// when it merged; a spec sets it through `merge`
	readonly mergedAt?: string;
	// when it merged by the fake's own clock, which dates a merge whose spec gave no `mergedAt`
	readonly closedAt?: string;
	// once merged, the commit its branch was at and the commit the merge made on the base, as a squash merge makes it
	readonly mergedAs?: MergedPull;
}
```

### `FakeReview`

A Review the fake posted as a code review.

```ts
interface FakeReview {
	readonly pull: number;
	// the Review it was given
	readonly review: Review;
	readonly url: string;
	// its top text
	readonly body: string;
}
```

### `Feature`

A Feature (GLOSSARY.md): what Nightjar builds into one draft pull request, from its Tickets.

```ts
interface Feature {
	readonly id: ItemId;
	readonly title: string;
	readonly body: string;
	// a lone issue: an issue with no sub-issues, built as a Feature of one Ticket, itself
	readonly lone?: true;
}
```

### `FeatureWriter`

The optional half that makes Features, for `nightjar create`; apart, so a Tracker module written before it still loads.

```ts
interface FeatureWriter {
	// a Feature that carries no Signal and is assigned to no one; gives its id
	createFeature(feature: ItemText): Promise<ItemId>;
	// a Ticket made the Feature's last child, carrying no Signal; gives its id
	createTicket(featureId: ItemId, ticket: ItemText): Promise<ItemId>;
	// links `id` as blocked by `blocker`, so `tickets` gives `blocker` among its blockers
	block(id: ItemId, blocker: ItemId): Promise<void>;
}
```

### `Feedback`

Something said on a pull request that a Coding agent may be asked to answer.

```ts
interface Feedback {
	// the kind, a colon and the host's own id (`comment:123`, `review:45`, `check:678`): ids from different lists of one host never clash
	readonly id: string;
	readonly kind: FeedbackKind;
	// the person, or for a check the app that ran it
	readonly author: string;
	// a check's is its name and the end of its output
	readonly body: string;
	readonly at: string;
	// whether its author is trusted, so it may reach the Coding agent
	readonly trusted: boolean;
	// a line comment: its file, and its line while the line is on the head commit
	readonly path?: string;
	readonly line?: number;
	// a line comment on a line the head commit no longer has; it comes with `path` and no `line`
	readonly outdated?: true;
	// set on a trusted reply that picks one of the Choices of the person's issue it answers (GLOSSARY.md, Choice); left out of anything else
	readonly pick?: ChoicePick;
}
```

### `FeedbackBench`

What a harness adds for a Code host that has `feedback` and `reply`.

```ts
interface FeedbackBench {
	// puts `given` on the pull request; resolves to the id the Code host reads it back by
	readonly give: (pull: Pull, given: Given) => Promise<string>;
	// the bodies of the replies in the thread of line comment `id`, oldest first
	readonly thread: (pull: Pull, id: string) => Promise<readonly string[]>;
	// Optional, both or neither, so a harness written before them still loads and the cases that need them are left out. A person resolves, or reopens, the Review thread that holds the line comment `id` (the one that starts it or a reply), as the Code host lets them: the thread's own state, not a comment on it.
	readonly resolve?: (pull: Pull, id: string) => Promise<void>;
	readonly reopen?: (pull: Pull, id: string) => Promise<void>;
}
```

### `FeedbackKind`

What a piece of Feedback is: a comment, a review with a body, or a failed check on the head commit.

```ts
type FeedbackKind = 'comment' | 'review' | 'check';
```

### `GhRunner`

One gh call; `env` is what the call adds to gh's environment, such as the Nightjar App's GH_TOKEN (app-token.ts).

```ts
type GhRunner = (args: readonly string[], env?: Env) => Promise<Run>;
```

### `Given`

Feedback as a person or a check puts it on a pull request; the harness makes the host show it so.

```ts
type Given =
	| {
			readonly kind: 'comment';
			readonly author: string;
			readonly body: string;
			// whether the host trusts the author, as its own rule would say
			readonly trusted: boolean;
			// a line comment: its file, and its line, null for a line the head commit lost
			readonly on?: { readonly path: string; readonly line: number | null };
	  }
	| {
			readonly kind: 'review';
			readonly author: string;
			// an approval's may be empty
			readonly body: string;
			readonly trusted: boolean;
			readonly approval?: boolean;
			// a review that requests changes
			readonly changes?: boolean;
	  }
	| {
			readonly kind: 'check';
			readonly name: string;
			readonly output: string;
			readonly conclusion: 'failure' | 'timed_out' | 'success' | 'skipped' | 'neutral';
			// whether the host trusts what ran the check
			readonly trusted: boolean;
	  };
```

### `ItemId`

An item's id as its Tracker spells it (`42`, `PROJ-123`); Nightjar never reads meaning into it.

```ts
type ItemId = string;
```

### `ItemText`

The title and body of a Feature or Ticket to be made.

```ts
interface ItemText {
	readonly title: string;
	readonly body: string;
}
```

### `LineIssue`

An issue on a line of the diff's new side, which starts a Review thread of its own.

```ts
interface LineIssue {
	readonly file: string;
	readonly line: number;
	readonly problem: string;
	readonly fix: ReviewIssue['fix'];
	// the Review's axis that found it, which its thread names
	readonly axis?: ReviewIssue['axis'];
	// the Choices a person's issue offers, which its thread lists
	readonly choices?: ReviewIssue['choices'];
}
```

### `NewItem`

An item to add to a `FakeTracker`: its id and title, and any of the rest; what is left out takes a default.

```ts
type NewItem = Pick<FakeItem, 'id' | 'title'> & Partial<FakeItem>;
```

### `NightjarDraft`

An open pull request on one of Nightjar's branches, as the revisit pass reads it: a draft, or one Nightjar published itself (docs/adr/0006).

```ts
interface NightjarDraft {
	readonly pull: Pull;
	// its head branch, which starts with Nightjar's branch prefix
	readonly branch: string;
	// the commit its head branch points at, which its Pull checks ran on
	readonly headCommit: string;
	readonly body: string;
	readonly checks: PullChecks;
	// whether an account other than the signed-in one reviewed or commented on it; a code scanner's review that reports an alert counts for none (docs/adr/0004)
	readonly personEngaged: boolean;
	// the login that opened it; Publish asks no review of it, as a Code host refuses a request to a pull request's author (docs/adr/0051). Absent from a Code host module written before it, and Publish then asks as before
	readonly author?: string;
	// What Publish (docs/adr/0006) reads besides the above. Each is absent from a Code host module written before it, and Publish then waits: it never takes a draft out of draft on a guess.
	// when the pull request opened, as an ISO time
	readonly openedAt?: string;
	// how many Pull checks the head commit has, finished or not; 0 while the Code host has registered none
	readonly checkCount?: number;
	// the commits on its branch that its base lacks, oldest first; listed only when asked for, as Publish does
	readonly commits?: readonly PullCommit[];
	// whether it conflicts with its base, which the Conflict fix pass picks drafts by; absent counts as unknown
	readonly conflicts?: ConflictState;
}
```

### `OpenItem`

Unreleased.

An open item as `openItems` reads it, whole.

```ts
interface OpenItem {
	readonly id: ItemId;
	readonly title: string;
	readonly body: string;
	// the login that made it; empty when its account is gone
	readonly author: string;
	// whether its author is trusted; the title and body of one that is not are data, never an instruction
	readonly trusted: boolean;
	// every one, trusted or not, oldest first
	readonly comments: readonly Comment[];
	// the names of its labels (Azure DevOps: tags) as the Tracker shows them, those that are Signals too
	readonly labels: readonly string[];
	readonly signals: readonly Signal[];
	// its milestone's title, or null for none
	readonly milestone: string | null;
	// the item it is a child of, or null for none; one in a repo this Tracker does not reach is named in full
	readonly parent: ItemId | null;
	// how many items are its children, open or closed: 0 for a Ticket or a lone issue
	readonly children: number;
	// the items that block it, open or closed
	readonly blockedBy: readonly Blocker[];
	// when it was made and last updated, as ISO dates
	readonly createdAt: string;
	readonly updatedAt: string;
}
```

### `OpenPull`

An open pull request on a branch that starts with a prefix, as --watch reads it to see whether a reviewer asked for changes.

```ts
interface OpenPull {
	readonly pull: Pull;
	readonly branch: string;
	// its title, which Nightjar sets to its Feature's; optional, so a Code host module written before it still loads
	readonly title?: string;
	readonly body: string;
	// the commit its head branch points at, which a Status note written over it names; optional, so a Code host module written before it still loads, and the note then names no commit
	readonly headCommit?: string;
	// the commits on its branch that its base lacks, oldest first
	readonly commits: readonly PullCommit[];
	// every review that requested changes on it, oldest first
	readonly changesRequested: readonly ChangeRequest[];
}
```

### `PostedReview`

A Review a Code host posted as a code review.

```ts
interface PostedReview {
	// the posted review's link
	readonly url: string;
}
```

### `Pull`

A pull request, by its number on the Code host and its address.

```ts
interface Pull {
	readonly id: number;
	readonly url: string;
}
```

### `PullChecks`

The Pull checks on a pull request's head commit.

```ts
interface PullChecks {
	// whether any check on the head commit has not finished yet
	readonly pending: boolean;
	// every check that finished red, required or not
	readonly failed: readonly FailedCheck[];
}
```

### `PullCommit`

A commit on a pull request's branch, as the Code host shows it.

```ts
interface PullCommit {
	// its full hash, as `headCommit` gives one: `nightjar ui` finds the head commit by it, as times can tie; optional, so a Code host module written before it still loads, and the page then says it is not known whose the head commit is
	readonly id?: string;
	// its whole message, trailers too
	readonly message: string;
	// when it was made
	readonly at: string;
}
```

### `PullState`

What the Measures read of one pull request, whoever opened it.

```ts
interface PullState {
	// whether it was merged; a pull request still open, or closed without merging, is not
	readonly merged: boolean;
	// when it was merged, as an ISO time; optional, so a Code host module written before it still loads, and `nightjar ui` then dates a merge by the read that found it
	readonly mergedAt?: string;
	// its title, which Nightjar sets to its Feature's, so `nightjar ui` names a merged Feature the Tracker no longer lists; optional, so a Code host module written before it still loads
	readonly title?: string;
	// the commits on its branch that its base lacked, oldest first, as `commits` of a draft lists them. Nightjar makes its commits under the person's own git identity, so an author's name cannot tell them apart: a commit is Nightjar's when its message carries a `Factory-` trailer.
	readonly commits: readonly PullCommit[];
}
```

### `PullView`

A pull request as the host shows it to a person.

```ts
interface PullView {
	readonly title: string;
	readonly head: string;
	readonly base: string;
	readonly body: string;
	readonly draft: boolean;
	// the Ticket references the host links the pull request to, by their text
	readonly references: readonly string[];
	readonly comments: readonly string[];
}
```

### `PushProtection`

Whether the repo's push protection, the Code host's own refusal of a push that holds a secret (docs/adr/0050), is on: `yes`, `no`, or `unknown` when the Code host cannot tell (a token that may not read the settings, a Code host with no such setting).

```ts
type PushProtection = 'yes' | 'no' | 'unknown';
```

### `ReferencedItem`

An item another item refers to, as an Exploration reads it. Its comments are every one, trusted or not.

```ts
interface ReferencedItem {
	readonly id: ItemId;
	readonly title: string;
	readonly body: string;
	// oldest first
	readonly comments: readonly Comment[];
}
```

### `ReleaseState`

Where a merged pull request's change stands against the repo's release branches, as the Fleet's Sweep grid shows it (docs/adr/0023): its commits are on the repo's newest `release/` branch (`in release`), are not (`not yet`), or the repo has no `release/` branch at all. Nightjar never makes the cherry-pick that moves a change there.

```ts
type ReleaseState = 'in release' | 'not yet' | 'no release branch';
```

### `ReleaseWorld`

What a harness adds for a Code host that has `releaseState`: the release branches of the repo, which a person cuts and cherry-picks onto.

```ts
interface ReleaseWorld {
	// a branch `name` (`release/1.2`) is cut from the base as it stands, so it holds every pull request merged so far and none merged later
	readonly cut: (name: string) => Promise<void>;
	// a commit lands on branch `name`, which was cut already, with `message`
	readonly commit: (name: string, message: string) => Promise<void>;
	// merged pull request `pull`'s change is cherry-picked onto branch `name`, which makes a commit of its own; with `line`, `git cherry-pick -x` adds `(cherry picked from commit <the merge commit>)` to its message, else the message names no commit
	readonly pick: (name: string, pull: Pull, line: boolean) => Promise<void>;
}
```

### `Review`

What a Review found: its verdict, a summary per axis, and the issues it raised, as `postReview` posts it on the draft.

```ts
interface Review {
	// Nightjar's, never the model's: approve exactly when every axis that ran finished, no issue holds the Review back and no criterion is not met; Advisory issues do not count
	readonly verdict: 'approve' | 'changes';
	// one per axis, each on a paragraph of its own, for a Review on its axes
	readonly summary: string;
	// the issues that hold the Review back
	readonly issues: ReviewIssue[];
	// Advisory issues (GLOSSARY.md): shown to a person, given to no round, and no part of the verdict; on the build's Reviews, those the ones before noticed too
	readonly advisory?: readonly ReviewIssue[];
	// on one axis's answer alone: the last Review's issues, each fixed or still there
	readonly prior?: readonly PriorAnswer[];
	// what each axis came to; left out of a Review that ran on no axes, which shows as one
	readonly axes?: Readonly<Record<ReviewAxis, AxisReview>>;
	// the Spec axis's answer to each acceptance criterion, in the Tickets' order; left out of a Review that gave none
	readonly criteria?: readonly ReviewCriterion[];
	// the Verifier's results for criteria the Spec axis did not list, as each Ticket words them; left out when there are none
	readonly unlisted?: readonly VerifierResult[];
}
```

### `ReviewBench`

What a harness adds for a Code host that has `postReview`.

```ts
interface ReviewBench {
	// the pull request's diff becomes `files`, as the host shows it
	readonly diff: (pull: Pull, files: readonly DiffFile[]) => Promise<void>;
	// the reviews posted on the pull request, oldest first
	readonly reviews: (pull: Pull) => Promise<readonly ShownReview[]>;
	// the threads on lines of the pull request's diff, oldest first
	readonly threads: (pull: Pull) => Promise<readonly ShownThread[]>;
	// `said.author`, a person other than the one the Adapter is signed in as, replies in thread `thread`; resolves to the id the Code host's feedback reads the reply back by
	readonly reply: (
		pull: Pull,
		thread: string,
		said: { readonly author: string; readonly body: string; readonly trusted: boolean }
	) => Promise<string>;
	// Optional, both or neither, so a harness written before them still loads and the cases that need them are left out. `decisions` is the places the pull request has for an issue with Choices and no line on the diff, oldest first, so the Review's order; none of Nightjar's other comments is one.
	readonly decisions?: (pull: Pull) => Promise<readonly ShownDecision[]>;
	// `said.author`, a person other than the one the Adapter is signed in as, picks Choice `letter`, in either case, of the `number`th of `decisions`, counting from 1, then writes `note` when it is not empty, in the words the Code host takes it in: a conversation comment `2B note` on GitHub, a reply `B note` in the thread on Azure Repos. Resolves to the id the Code host's feedback reads the reply back by.
	readonly decide?: (
		pull: Pull,
		number: number,
		said: {
			readonly author: string;
			readonly letter: string;
			readonly note: string;
			readonly trusted: boolean;
		}
	) => Promise<string>;
}
```

### `ReviewIssue`

One thing a Review asks to change: where it sits, what is wrong, who should fix it, and the axis that found it.

```ts
interface ReviewIssue {
	readonly file: string;
	readonly line?: number;
	readonly problem: string;
	readonly fix: IssueFixer;
	// the Choices on a person's issue; left out of an agent's, and of a person's with none offered
	readonly choices?: readonly Choice[];
	// why the Review after a round calls it still there, for the next round; left out where that Review gave no reason
	readonly why?: string;
	// left out of a Review that ran on no axes, as one a Code host module or a spec builds by hand
	readonly axis?: ReviewAxis;
}
```

### `Shelf`

A person's Shelf: the Features listed, most recently updated first, and how many there are in all.

```ts
interface Shelf {
	readonly features: readonly ShelfFeature[];
	// the listed ones and those left out past the most asked for
	readonly total: number;
}
```

### `ShelfFeature`

A Feature on a person's Shelf.

```ts
interface ShelfFeature extends Feature {
	// whether it has Tickets, open or closed; one with none is a lone issue on a Tracker with `loneIssues`
	readonly hasTickets: boolean;
	// when it was last updated, as an ISO date
	readonly updated: string;
}
```

### `ShownDecision`

Where a person's issue with Choices and no line on the diff is answered, as a person sees it: a `Decision N` comment on GitHub, a thread with no file on Azure Repos.

```ts
interface ShownDecision {
	// the comment that asks it, as Nightjar wrote it
	readonly body: string;
}
```

### `ShownReview`

A review posted on a pull request, as a person sees it.

```ts
interface ShownReview {
	readonly url: string;
	// its top text
	readonly body: string;
}
```

### `ShownThread`

A thread on a line of a pull request's diff, as a person sees it.

```ts
interface ShownThread {
	// what the bench's `reply` takes
	readonly id: string;
	readonly path: string;
	readonly line: number;
	// the comment that started it, then each reply, oldest first
	readonly comments: readonly { readonly author: string; readonly body: string }[];
	readonly resolved: boolean;
}
```

### `Signal`

A Signal by its name in the code, whatever the repo calls it on its Tracker (GLOSSARY.md: Signal).

```ts
type Signal = (typeof SIGNALS)[number];
```

### `SignalNames`

The name each Signal goes by on the repo's Tracker: `DEFAULT_SIGNAL_NAMES`, or what `factory.json`'s `signals` renames.

```ts
type SignalNames = Readonly<Record<Signal, string>>;
```

### `SourcedFeature`

A Feature a Source made, found by the marker in its body.

```ts
interface SourcedFeature {
	readonly id: ItemId;
	// what the marker says is the event's key; empty when the Source has none
	readonly key: string;
	readonly open: boolean;
	// when the Tracker made it, as an ISO date
	readonly at: string;
}
```

### `Standing`

Who a Feature is assigned to and which Signals it carries.

```ts
interface Standing {
	readonly assignees: readonly string[];
	readonly signals: readonly Signal[];
	// the Feature that owns this item, when it has no Tickets of its own and is itself one; only a Tracker with `loneIssues` says it
	readonly parent?: ItemId;
	// set when the item is closed on the Tracker
	readonly closed?: true;
}
```

### `Sweep`

A Sweep as `nightjar sweep` reads it (docs/adr/0023): the item one level above the Feature's type, with the Tickets every repo gets and the Features already made under it.

```ts
interface Sweep {
	readonly id: ItemId;
	readonly title: string;
	readonly body: string;
	// its Tickets in Build order, each with its blockers; the Features under it are not among them
	readonly tickets: readonly Ticket[];
	// the Features under it, open or closed
	readonly features: readonly SweepFeature[];
}
```

### `SweepFeature`

A Feature that already stands under a Sweep.

```ts
interface SweepFeature {
	readonly id: ItemId;
	readonly title: string;
	readonly body: string;
}
```

### `SweepMaker`

The optional half that reads a Sweep and makes a Feature under it, for `nightjar sweep`; apart, so a Tracker module written before it still loads.

```ts
interface SweepMaker {
	// `id` read as a Sweep, or the reason it is none: an item that is not one level above the Feature's type
	sweep(id: ItemId): Promise<Sweep | string>;
	// a Feature made a child of the Sweep, carrying no Signal and assigned to no one, as `createFeature` makes one; gives its id
	createFeatureUnder(sweep: ItemId, feature: ItemText): Promise<ItemId>;
	// the open Sweeps the Fleet shows as grids: the open items one level above the Feature's type that carry a `**Repos:**` line, oldest first
	sweeps(): Promise<ItemId[]>;
}
```

### `ThreadComment`

A comment in a thread on a line of the diff, by the login that wrote it.

```ts
interface ThreadComment {
	readonly author: string;
	readonly body: string;
}
```

### `Ticket`

A Ticket (GLOSSARY.md): one piece of a Feature, which one Session builds.

```ts
interface Ticket {
	readonly id: ItemId;
	readonly title: string;
	readonly body: string;
	readonly open: boolean;
	readonly signals: readonly Signal[];
	// the Tickets that must be closed or built first
	readonly blockedBy: readonly Blocker[];
}
```

### `TicketReference`

How a Ticket is linked to a pull request: `text` goes where the Code host shows references.

```ts
interface TicketReference {
	readonly id: ItemId;
	readonly text: string;
}
```

### `Tracker`

Where Nightjar reads Features and Tickets and sets Signals (GLOSSARY.md: Tracker). Each method is one thing the build loop asks of it; an optional one may be left out, and Nightjar skips what needs it.

```ts
interface Tracker {
	// true when the Tracker can tell whether an issue has sub-issues, so an issue with none and no parent is a lone issue, a Feature of one Ticket; left out, it lists no such issue and builds nothing for one
	readonly loneIssues?: boolean;
	// the person Nightjar acts for when `me` is another login: config.json's `assignee` under a Nightjar App, whose bot `me` gives (docs/adr/0051). A Status note this person wrote, marker and footer both, is the Feature's until Nightjar writes its own (`statusNoteOf`). The comment that says a Feature waits on a person opens with an @mention of this person, and the Code host is asked to request their review of each draft (`CodeHost.requestReview`), as the acts of `me` never notify them. Left out where `me` is the person.
	readonly owner?: string;
	// the login Nightjar acts as: the signed-in person, or a Nightjar App's bot
	me(): Promise<string>;
	// optional, so a Tracker module written before it still loads: the signed-in account, with the name `me` gives and the Tracker's own id for it; left out, the run records `me`'s name with no id
	account?(): Promise<Account>;
	// the open Features assigned to `person` that carry the Go, oldest first
	assignedFeatures(person: string): Promise<Feature[]>;
	feature(id: ItemId): Promise<Feature>;
	// read before `nightjar <id>` claims a Feature; the signed-in person goes by the name `me` gives
	standing(id: ItemId): Promise<Standing>;
	// the Feature's Tickets in its own child order, each with its blockers
	tickets(featureId: ItemId): Promise<Ticket[]>;
	// the comments on a Feature or Ticket, oldest first
	comments(id: ItemId): Promise<Comment[]>;
	addSignal(id: ItemId, signal: Signal): Promise<void>;
	// a Signal the item does not carry is no fault
	removeSignal(id: ItemId, signal: Signal): Promise<void>;
	// A Tracker may resolve with the web address of the comment it made, or of the item it made it on, as a string; the Status note links a handed-back Ticket there. One that resolves with anything else leaves the link out.
	comment(id: ItemId, body: string): Promise<unknown>;
	reference(id: ItemId): TicketReference;
	// optional, so a Tracker module written before it still loads: the open Features assigned to `person` that carry needs info or needs a person, oldest first
	waitingOn?(person: string): Promise<WaitingFeature[]>;
	// optional, so a Tracker module written before it still loads: the Features, open or closed, whose body holds the marker of Source `source` (`nightjar:source=<name> key=<key>`), oldest first; the Tracker is the record of what a Source made
	featuresFrom?(source: string): Promise<SourcedFeature[]>;
	// optional, so a Tracker module written before it still loads: assigns the Feature to `person`, so a Source with `go: true` can give it the Go in their name
	assign?(id: ItemId, person: string): Promise<void>;
	// optional, so a Tracker module written before it still loads: whether `person` is trusted, by factory.json's trusted list when set, else the Tracker's own default (GitHub: write access; Azure DevOps: the project's Contributors group)
	trusts?(person: string): Promise<boolean>;
	// optional, so a Tracker module written before it still loads: how many Tickets each Feature has and how many are closed; every id asked about is answered, null for one whose count cannot be read
	ticketCounts?(featureIds: readonly ItemId[]): Promise<Map<ItemId, TicketCount | null>>;
	// optional, so a Tracker module written before it still loads: `person`'s Shelf, the open Features assigned to them that carry no Signal (a stray ready counts as none), most recently updated first, at most `max` of them, with how many there are in all (docs/adr/0009)
	shelf?(person: string, max: number): Promise<Shelf>;
	// optional, so a Tracker module written before it still loads: writes the Feature's Status note (docs/adr/0012), `body` with its marker first. The first call comments as the signed-in person; each later one edits that same comment in place, which notifies no one. A comment by anyone else is never touched, marker or not.
	statusNote?(id: ItemId, body: string): Promise<void>;
	// optional, so a Tracker module written before it still loads: closes the Feature as done, not as ruled out (GitHub: closed as completed; Azure DevOps: moved to its type's completed state), so it is no longer open anywhere `assignedFeatures`, `waitingOn` and `shelf` list. Closing one already closed is no fault. Only a Feature Nightjar made is closed this way (the base-red report, docs/adr/0029). Left out, the Feature stays open, and the caller says what it would have closed.
	closeFeature?(id: ItemId): Promise<void>;
	// optional, so a Tracker module written before it still loads: rewrites the title and body of a Feature Nightjar made, in place, so the report of a red base (docs/adr/0029) says what is true now. It touches nothing else (no Signal, no assignee, no state). Left out, the report keeps the text it was made with.
	rewriteFeature?(id: ItemId, text: ItemText): Promise<void>;
	// optional, so a Tracker module written before it still loads: up to `max` items that the body or a comment of `id` refers to, in the order they are first referred to (the body, then the comments oldest first), each with its title, body and comments. One level deep: what those items refer to is not followed. An item that cannot be read is skipped, and does not count toward `max`; `id` itself is never one of them. Read for an Exploration, whose agent has no network.
	referenced?(id: ItemId, max: number): Promise<ReferencedItem[]>;
	// optional, so a Tracker module written before it still loads: the open items assigned to `person` that carry the explore Signal and not the working Signal, oldest first, each with when the Tracker made it. Any item will do, a Feature or not. `--watch` runs these as Explorations, and `doctor` lists them; a Tracker without it is said to have no explore support, and `--watch` leaves Explorations on it alone.
	explorations?(person: string): Promise<WaitingExploration[]>;
	// optional, so a Tracker module written before it still loads: puts the Nightjar mark on the Feature, under the name factory.json's `mark` gave when the Tracker was built (GLOSSARY.md). Adding it to an item that has it is no fault. The mark is no Signal: Nightjar never reads it and never takes it off, so a Tracker has no method for either. Left out, the Tracker never marks.
	addMark?(id: ItemId): Promise<void>;
	// optional, so a Tracker module written before it still loads: writes `standing` to the item's own status, as a mirror for people (docs/adr/0043), mapped to the Tracker's own names (GitHub's issue status: queue is Todo, building and waiting are In progress, pull is In review). The run calls it only when factory.json's `issueStatus` is on, and only when the Standing changes; it never reads the status back, and it never asks for a status that closes the item. Left out, nothing is written.
	mirrorStanding?(id: ItemId, standing: MirroredStanding): Promise<void>;
	// optional, so a Tracker module written before it still loads: the Feature that owns the item, read now: the item itself when it is a Feature (GitHub: it has sub-issues; Azure DevOps: it is of the Feature's type), else its parent (GitHub: the sub-issue parent; Azure DevOps: the `Hierarchy-Reverse` link); null for an item with neither, such as a lone issue or a Ticket with no parent. The Blocking Features reader (src/blocking-features.ts) asks it of each open blocker outside a Feature; left out, a wait on another Feature names only the blocking item.
	featureOf?(id: ItemId): Promise<Feature | null>;
	// optional, so a Tracker module written before it still loads: many items read now in as few calls as the Tracker can (GitHub: one GraphQL query for each 50, and one more for the Tickets' blockers), each with what `feature` and `standing` give and, as `ask` says, what `comments` gives, its Tickets in outline, and the id of the Feature `featureOf` gives. `nightjar ui` reads its lists' Features, and the blockers of their Tickets, with it each minute, so those calls do not grow with them; the page's Not building list still reads the Tickets of each Feature of the Queue with `tickets`, as it needs their bodies and Signals. An item the Tracker cannot read is left out. Left out, the page reads each item alone.
	readMany?(ids: readonly ItemId[], ask: ManyAsk): Promise<Map<ItemId, ManyRead>>;
	// optional, so a Tracker module written before it still loads: the open items that carry the Go, whoever they are assigned to, oldest first, each with its kind and assignees. `assignedFeatures` lists only the Features assigned to one person, so a Go on a Ticket, on an unassigned Feature or on another person's never shows there; `doctor` and the page's Your move name each such item as not building with this. Left out, they say they cannot see those.
	carryingGo?(): Promise<GoCarrier[]>;
	// optional, so a Tracker module written before it still loads: the login that last put the Go on the item `id`, or null when the Tracker keeps no record of who did. A run moves the Go that a trusted person put on a Ticket to its Feature (`trusts` says who is trusted); with a Tracker that lacks this read, or that answers null, it moves none, and `doctor` says it cannot tell who gave the Go.
	goGivenBy?(id: ItemId): Promise<string | null>;
	// optional, so a Tracker module written before it still loads: every open item the Tracker reaches, oldest first, a Feature, a Ticket or any other issue, whoever it is assigned to and never a pull request, each whole: its text, every comment, its labels, milestone, parent and blockers. A Shortlist (docs/adr/1635) is made from it. An item whose comments or blockers cannot be read fails the read, as a comment left out unsaid could hide work not done. Left out, the Tracker has no Shortlist.
	openItems?(): Promise<OpenItem[]>;
	// optional, so a Tracker module written before it still loads: closes the item `id`, a Feature, a Ticket or any other, as done or as not planned (GitHub: closed as completed or as not planned). It touches nothing else: its Tickets stay as they are, and it posts no comment. Closing one already closed is no fault, and leaves it closed as it was. Called only for a person's press on the Shortlist tab of `nightjar ui` (docs/adr/1658). Left out, the tab links to the item and has no Close button.
	closeItem?(id: ItemId, as: ClosedAs): Promise<void>;
}
```

### `TrackerFactory`

What a repo's own Tracker module exports as `createTracker`: it makes the Tracker from the context Nightjar hands it (docs/custom-adapters.md).

```ts
type TrackerFactory = (context: AdapterContext) => Tracker | Promise<Tracker>;
```

### `TrackerHarness`

Makes a Tracker that holds `world` and nothing else.

```ts
type TrackerHarness = (world: TrackerWorld) => Promise<TrackerSubject>;
```

### `TrackerSubject`

A Tracker under test, made by a `TrackerHarness` to hold a world, with the id it gave each of the world's items.

```ts
interface TrackerSubject {
	readonly tracker: Tracker;
	// the id the Tracker gave the world's item `key`
	readonly id: (key: string) => ItemId;
	// called after the case, pass or fail
	readonly close?: () => Promise<void>;
}
```

### `TrackerWorld`

What a Tracker holds when a contract case starts: the signed-in person, whom the Tracker trusts, and its items.

```ts
interface TrackerWorld {
	// the signed-in person
	readonly person: string;
	// the people the Tracker trusts by its own default (on GitHub, those with write access)
	readonly trusted: readonly string[];
	// in the order they were made
	readonly items: readonly WorldItem[];
}
```

### `WaitingExploration`

An item that waits to be explored: it carries the explore Signal.

```ts
interface WaitingExploration {
	readonly id: ItemId;
	readonly title: string;
	// when the Tracker made it, as an ISO date
	readonly createdAt: string;
}
```

### `WorldComment`

A comment on an item of a `TrackerWorld`.

```ts
interface WorldComment {
	readonly author: string;
	readonly body: string;
}
```

### `WorldItem`

An item of a `TrackerWorld`, by the key the world names it with: a harness makes it on the Tracker and gives it its own id.

```ts
interface WorldItem {
	// how the world names the item; the harness gives it its id
	readonly key: string;
	readonly title: string;
	// none means an empty body
	readonly body?: string;
	// open unless false
	readonly open?: boolean;
	readonly assignees?: readonly string[];
	readonly signals?: readonly Signal[];
	// its Tickets by key, in its own child order
	readonly children?: readonly string[];
	// the items that block it, by key
	readonly blockedBy?: readonly string[];
	// oldest first
	readonly comments?: readonly WorldComment[];
	// who made it; the signed-in person when left out. Only a harness of a Tracker with `openItems` need set it, and the two below
	readonly author?: string;
	// labels that are no Signal
	readonly labels?: readonly string[];
	readonly milestone?: string;
}
```

Generated by `npm run reference` from the exports of `src/index.ts` and their doc comments. Do not edit.
