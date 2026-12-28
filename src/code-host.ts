// The Code host seam (docs/adr/0001): the build loop calls nothing else there.
import type { Choice, Review } from './prompt.js';
import type { TicketReference } from './tracker.js';

export type { Choice, Review, ReviewIssue } from './prompt.js';

// A Review a Code host posted as a code review.
export interface PostedReview {
	// the posted review's link
	readonly url: string;
}

// A pull request, by its number on the Code host and its address.
export interface Pull {
	readonly id: number;
	readonly url: string;
}

// A draft pull request to open: its title, its head and base branches, and its body.
export interface DraftRequest {
	readonly title: string;
	readonly head: string;
	readonly base: string;
	readonly body: string;
}

// One failed Pull check, as the Code host shows a person why it is red.
export interface FailedCheck {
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

// The Pull checks on a pull request's head commit.
export interface PullChecks {
	// whether any check on the head commit has not finished yet
	readonly pending: boolean;
	// every check that finished red, required or not
	readonly failed: readonly FailedCheck[];
}

// What the Code host's own checks say of one commit, whatever pull request it is on: `passed` when every check finished green, a skip or a neutral result, `failed` when one finished red (even while others still run), `pending` when none is red and one has not finished, and `none` when the Code host has no check on it.
export type CommitCheckState = 'passed' | 'failed' | 'pending' | 'none';

// Whether the repo's push protection, the Code host's own refusal of a push that holds a secret (docs/adr/0050), is on: `yes`, `no`, or `unknown` when the Code host cannot tell (a token that may not read the settings, a Code host with no such setting).
export type PushProtection = 'yes' | 'no' | 'unknown';

// An open pull request on one of Nightjar's branches, as the revisit pass reads it: a draft, or one Nightjar published itself (docs/adr/0006).
export interface NightjarDraft {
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

// How `nightjarDrafts` lists Nightjar's drafts.
export interface DraftsListing {
	// list each draft's commits too, which costs the Code host a read per draft
	readonly commits?: boolean;
}

// What a piece of Feedback is: a comment, a review with a body, or a failed check on the head commit.
export type FeedbackKind = 'comment' | 'review' | 'check';

// Something said on a pull request that a Coding agent may be asked to answer.
export interface Feedback {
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

// A reply that picks a Choice: the person's issue it answers, the Choice's letter, and the rest of the reply.
export interface ChoicePick {
	// the person's issue's id on the Code host, as `ChoiceQuestion.id` gives it
	readonly question: string;
	// the Choice's letter, `A` onward, in upper case whatever the reply wrote
	readonly letter: string;
	// the rest of the reply, empty when there is none
	readonly note: string;
}

// A person's issue with Choices on the last Review Nightjar posted, as the Code host reads it back.
export interface ChoiceQuestion {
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

// Which Reviews' person's issues `questions` lists: those of the last Review posted, or of every one.
export type QuestionScope = 'last' | 'every';

// A commit on a pull request's branch, as the Code host shows it.
export interface PullCommit {
	// its full hash, as `headCommit` gives one: `nightjar ui` finds the head commit by it, as times can tie; optional, so a Code host module written before it still loads, and the page then says it is not known whose the head commit is
	readonly id?: string;
	// its whole message, trailers too
	readonly message: string;
	// when it was made
	readonly at: string;
}

// A review that requested changes on a pull request.
export interface ChangeRequest {
	// `review:` and the host's own id, as the review's feedback id is
	readonly id: string;
	readonly author: string;
	readonly at: string;
	// whether its author is trusted, by the rule feedback is trusted by
	readonly trusted: boolean;
}

// An open pull request on a branch that starts with a prefix, as --watch reads it to see whether a reviewer asked for changes.
export interface OpenPull {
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

// An open pull request a dependency bot opened from one of this repo's own branches, as a botPulls Source reads it.
export interface BotPull {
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

// Whether a pull request conflicts with its base branch; unknown while the host has not worked it out.
export type ConflictState = 'yes' | 'no' | 'unknown';

// What the Measures read of one pull request, whoever opened it.
export interface PullState {
	// whether it was merged; a pull request still open, or closed without merging, is not
	readonly merged: boolean;
	// when it was merged, as an ISO time; optional, so a Code host module written before it still loads, and `nightjar ui` then dates a merge by the read that found it
	readonly mergedAt?: string;
	// its title, which Nightjar sets to its Feature's, so `nightjar ui` names a merged Feature the Tracker no longer lists; optional, so a Code host module written before it still loads
	readonly title?: string;
	// the commits on its branch that its base lacked, oldest first, as `commits` of a draft lists them. Nightjar makes its commits under the person's own git identity, so an author's name cannot tell them apart: a commit is Nightjar's when its message carries a `Factory-` trailer.
	readonly commits: readonly PullCommit[];
}

// Where a merged pull request's change stands against the repo's release branches, as the Fleet's Sweep grid shows it (docs/adr/0023): its commits are on the repo's newest `release/` branch (`in release`), are not (`not yet`), or the repo has no `release/` branch at all. Nightjar never makes the cherry-pick that moves a change there.
export type ReleaseState = 'in release' | 'not yet' | 'no release branch';

// A pull request of a branch that a person merged: the commit its branch was at, and the commit the merge made on the base, which a squash or rebase merge makes under another hash.
export interface MergedPull {
	readonly head: string;
	readonly mergeCommit: string;
	// its web address and when it merged, as an ISO time; optional, so a Code host module written before them still loads. A Go handed back over a merged branch that cannot take its base in links the pull request and dates it from them.
	readonly url?: string;
	readonly mergedAt?: string;
}

// A pull request of one of Nightjar's branches that a person merged, as the run reads it to end its Feature's wait (docs/adr/0048).
export interface MergedNightjarPull {
	readonly pull: Pull;
	// its head branch, which starts with one of Nightjar's branch prefixes
	readonly branch: string;
	// its whole body, whose `nightjar-feature` marker names its Feature
	readonly body: string;
	// when it merged, as an ISO time
	readonly mergedAt: string;
}

// One screenshot `attachEvidence` was given, by its file: the link a person opens it by on the Code host, or why the Code host could not attach it.
export type EvidenceLink =
	{ readonly file: string; readonly url: string } | { readonly file: string; readonly why: string };

// Where Nightjar pushes a Feature's branch and opens its draft pull request (GLOSSARY.md: Code host). Each method is one thing the build loop asks of it; an optional one may be left out, and Nightjar skips what needs it.
export interface CodeHost {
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
	// optional, so a Code host module written before it still loads: posts the build's last Review on the head commit as one code review. Its top text is the verdict, then the Standards and Spec axes side by side, each with its summary (`reviewText`). Each issue whose file and line are on the new side of the pull request's diff starts a Review thread of its own, whose first comment names the issue's axis, then its problem ending with the footer (`threadText`, which marks an issue whose `fix` is `person` as a person's to settle); every other issue goes in the top text as `file:line`, under its axis (`placeIssues`); one of them that is a person's with Choices also gets a place to be answered, which the top text points to: a top-level pull request comment headed `Decision N` (`decisionText`) on GitHub, a thread with no file on Azure Repos. The verdict is Nightjar's, approve exactly when both axes finished and found no issue, and changes none of this: it is never an approval or a request for changes. A Code host without it gets the Review as a plain comment.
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

// The open pull requests on Nightjar's branches, under each of the Code host's branch prefixes (`factory/` when it names none): one prefix's as the Code host lists them, several's oldest first.
export async function nightjarPulls(
	host: Pick<CodeHost, 'branchPrefixes'> & { openPulls(prefix: string): Promise<OpenPull[]> }
): Promise<OpenPull[]> {
	const prefixes = host.branchPrefixes ?? ['factory/'];
	const found: OpenPull[] = [];
	for (const prefix of prefixes) found.push(...(await host.openPulls(prefix)));
	return prefixes.length === 1 ? found : found.sort((a, b) => a.pull.id - b.pull.id);
}
