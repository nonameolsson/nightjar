// Only Nightjar commits in the worktree or saves a failed attempt; the Code host pushes.
import { createHash } from 'node:crypto';
import {
	appendFileSync,
	copyFileSync,
	existsSync,
	lstatSync,
	mkdirSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	statSync,
	utimesSync,
	writeFileSync
} from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { savePullLogs } from './check.js';
import type { MergedPull } from './code-host.js';
import { firstLine, run, type Env, type RunOptions } from './git.js';
import { isPagePath, type Page } from './prompt.js';
import type { AddedLine, ChangedFile } from './tripwires.js';

// A git command Nightjar cannot go on without.
export class GitFailure extends Error {}

// The file in git's folder for a worktree that holds the note of a Session the usage limit cut off.
const CUT_NOTE = 'nightjar-cut';

// Names the Ticket a commit built, so a later run on the branch knows what is done.
export const TICKET_TRAILER = 'Factory-Ticket';

// Names which Take of a Ticket with a Takes line a commit holds, as `2/3`: on each Take's side branch, and on the winner's commit on the Feature's branch.
export const TAKE_TRAILER = 'Factory-Take';

// One Take of a Ticket built more than once: the `k`th of `of`.
export interface TakeOf {
	readonly k: number;
	readonly of: number;
}

// One page a Ticket's Session named for the capture, as `<path> <shows>`, so a later run on the branch still has it.
export const PAGE_TRAILER = 'Factory-Page';

// A page a Ticket's Session named, with the Ticket.
export interface TicketPage extends Page {
	readonly ticket: string;
}

// Names the Workflow Step a commit holds, so a later run knows it is done.
export const STEP_TRAILER = 'Factory-Step';

// Counts the Pull-check fixes pushed to a branch, so a later run knows how many rounds it had.
export const PULL_FIX_TRAILER = 'Factory-Pull-Fix';

// Counts the Conflict fixes pushed to a branch, so a later run knows how many rounds it had.
export const CONFLICTS_TRAILER = 'Factory-Conflicts';

// Lists the feedback a Feedback round answered, by id; feedback no such trailer names is unanswered.
export const FEEDBACK_TRAILER = 'Factory-Feedback';

// Names the Review round of the build a commit holds.
export const REVIEW_TRAILER = 'Factory-Review';

// Names the Session a commit came from, so a later round can resume it.
export const SESSION_TRAILER = 'Factory-Session';

// The trailer of the merge commit that takes a merged pull request's base in; its value is the merge's commit on the base.
export const MERGED_TRAILER = 'Factory-Merged';

// The trailer of a Base merge's commit; its value is the base commit the merge took in. It carries no Ticket, round or Session, so no count of Tickets or fix rounds reads it.
export const BASE_TRAILER = 'Factory-Base';

// Names a test file a Ticket's commit holds and the acceptance criterion its Session says the file shows, as `<file> :: <criterion>`; one trailer for each such file, so a later run reads them back from the branch. A Review round's commit has no Ticket of its own, so there each names it first: `#<ticket> <file> :: <criterion>`.
export const TEST_TRAILER = 'Factory-Test';

// What a TEST_TRAILER holds: the separator between the file and the criterion.
const TEST_SEPARATOR = ' :: ';

// A test file and the acceptance criterion it shows.
export interface TestShown {
	readonly file: string;
	readonly criterion: string;
}

// Every trailer Nightjar writes starts with it; a head commit without one is not Nightjar's.
export const TRAILER_PREFIX = 'Factory-';

// The notes the Steps of a run share, in the worktree and never committed.
const NOTES = '.factory/notes';

// Every branch Nightjar builds on starts with it, unless factory.json's branchPrefix names another; a branch under it stays Nightjar's after the change (docs/adr/0037).
export const BRANCH_PREFIX = 'factory/';

// Where a Code host that pushes the Evidence puts a Feature's screenshots (docs/adr/0025): beside its branch, never under BRANCH_PREFIX, which every listing of Nightjar's branches and pull requests reads as a Feature's.
export const EVIDENCE_PREFIX = 'factory-evidence/';

// The evidence branch of the Feature's branch `branch`: its name after BRANCH_PREFIX, under EVIDENCE_PREFIX.
export const evidenceBranchFor = (branch: string): string =>
	`${EVIDENCE_PREFIX}${branch.startsWith(BRANCH_PREFIX) ? branch.slice(BRANCH_PREFIX.length) : branch}`;

// The prefixes whose branches are Nightjar's: the repo's own (`branchPrefix`), and the default's, so the drafts opened before a change are still found.
export const branchPrefixesOf = (prefix: string | undefined): readonly string[] =>
	prefix === undefined || prefix === BRANCH_PREFIX ? [BRANCH_PREFIX] : [prefix, BRANCH_PREFIX];

// Whether `branch` is the branch of the Feature `id` titled `title`, under any of `prefixes`.
export const isFeatureBranch = (
	branch: string,
	id: string,
	title: string,
	prefixes: readonly string[]
): boolean => prefixes.some((prefix) => branchFor(id, title, prefix) === branch);

// An item id as a piece of a branch name: whatever a ref may not hold becomes a dash.
const refPart = (id: string) => id.replace(/[^A-Za-z0-9_-]+/g, '-');

export function branchFor(id: string, title: string, prefix: string = BRANCH_PREFIX): string {
	const slug = title
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 40)
		.replace(/-+$/, '');
	return `${prefix}${refPart(id)}${slug ? `-${slug}` : ''}`;
}

// Out of the checkout, so the one a person works in is never touched; the hash keeps two checkouts of one name apart.
export function worktreesFor(home: string, root: string): string {
	const hash = createHash('sha256').update(root).digest('hex').slice(0, 8);
	return join(home, '.nightjar', 'worktrees', `${basename(root)}-${hash}`);
}

export interface FeatureBranch {
	readonly branch: string;
	readonly folder: string;
	// the ref the Feature is built on and its diff is read against, such as origin/main
	readonly base: string;
}

// A trailer's value on one line: no newline, and no whitespace at its ends.
const oneLine = (text: string) => text.replace(/\s*[\r\n]+\s*/g, ' ').trim();

// The heading of the paragraph of a Ticket's commit message that lists its Assumptions.
const ASSUMPTIONS_HEADING = 'Assumptions:';

// The TEST_TRAILER lines of a commit message, each on a line of its own; a Review round's name their Ticket.
const testTrailers = (shown: readonly (TestShown & { readonly ticket?: string })[]): string =>
	shown
		.map((t) => ({
			ticket: t.ticket === undefined ? '' : `#${t.ticket} `,
			file: t.file.trim(),
			criterion: t.criterion.replace(/\s+/g, ' ').trim()
		}))
		.filter((t) => t.file !== '' && t.criterion !== '')
		.map((t) => `\n${TEST_TRAILER}: ${t.ticket}${t.file}${TEST_SEPARATOR}${t.criterion}`)
		.join('');

// What a commit says, so the real and the in-memory worktree word it alike; a Take's commit names the Take too, and each page its Session named. A Ticket's Assumptions are a paragraph of `- ` lines between the summary and the trailers, which stay the last paragraph; one Assumption is one line, so its whitespace is folded, and a blank one is left out.
export function ticketCommitMessage(
	id: string,
	title: string,
	summary: string,
	session: string,
	take?: TakeOf,
	assumptions: readonly string[] = [],
	pages: readonly Page[] = [],
	shown: readonly TestShown[] = []
): string {
	const taken = take === undefined ? '' : `\n${TAKE_TRAILER}: ${String(take.k)}/${String(take.of)}`;
	const named = pages.map((p) => `\n${PAGE_TRAILER}: ${oneLine(`${p.path} ${p.shows}`)}`).join('');
	const tests = testTrailers(shown);
	const lines = assumptions.map((a) => a.replace(/\s+/g, ' ').trim()).filter((a) => a !== '');
	const listed =
		lines.length === 0
			? ''
			: `${ASSUMPTIONS_HEADING}\n${lines.map((a) => `- ${a}`).join('\n')}\n\n`;
	return `${title} (#${id})\n\n${summary.trim()}\n\n${listed}${TICKET_TRAILER}: #${id}\n${SESSION_TRAILER}: ${session}${taken}${named}${tests}`;
}

// The test files a Ticket's commit message names with the criterion each shows: its `Factory-Test` trailers, in the order written.
export function testsShownOf(message: string): TestShown[] {
	const last =
		message
			.trimEnd()
			.split(/\n\s*\n/)
			.at(-1) ?? '';
	return last.split('\n').flatMap((line) => {
		const value = new RegExp(`^${TEST_TRAILER}:\\s*(.*)$`).exec(line)?.[1] ?? '';
		const at = value.indexOf(TEST_SEPARATOR);
		if (at < 0) return [];
		const file = value.slice(0, at).trim();
		const criterion = value.slice(at + TEST_SEPARATOR.length).trim();
		return file === '' || criterion === '' ? [] : [{ file, criterion }];
	});
}

// A built Ticket's test file and the criterion its commit says it shows.
export interface TicketTest extends TestShown {
	readonly ticket: string;
}

// The test files the Tickets and Review rounds of the given commit messages name in `Factory-Test` trailers, each under its Ticket, in the order given. A Ticket's commit replaces what an earlier commit named for its file; a Review round's adds to it.
export function ticketTestsOf(messages: readonly string[]): TicketTest[] {
	return messages.reduce<TicketTest[]>((found, message) => {
		const trailers = trailersOf(message);
		const ticket = trailers.get(TICKET_TRAILER);
		if (ticket?.startsWith('#') === true) {
			const own = testsShownOf(message).map((t) => ({ ticket: ticket.slice(1), ...t }));
			const replaced = (t: TicketTest) =>
				own.some((o) => o.ticket === t.ticket && o.file === t.file);
			return [...found.filter((t) => !replaced(t)), ...own];
		}
		if (!trailers.has(REVIEW_TRAILER)) return found;
		const added = testsShownOf(message).flatMap(({ file, criterion }) => {
			const named = /^#(\S+) (.+)$/.exec(file);
			return named?.[1] === undefined || named[2] === undefined
				? []
				: [{ ticket: named[1], file: named[2], criterion }];
		});
		return [...found, ...added];
	}, []);
}

// The Assumptions a Ticket's commit message lists: the `- ` lines of the paragraph just before its trailers.
export function assumptionsOf(message: string): string[] {
	const paragraphs = message.trimEnd().split(/\n\s*\n/);
	const before = paragraphs.at(-2)?.split('\n') ?? [];
	if (before[0]?.trim() !== ASSUMPTIONS_HEADING) return [];
	return before.slice(1).flatMap((line) => {
		const item = /^- (.*)$/.exec(line)?.[1]?.trim();
		return item === undefined || item === '' ? [] : [item];
	});
}

// What the branch's own commits hold of a built Ticket's Assumptions, oldest first; a Ticket that named none has an empty list.
export interface TicketAssumptions {
	readonly ticket: string;
	readonly assumptions: readonly string[];
}

// The Tickets a list of commit messages built, each with its Assumptions, in the order given.
export function ticketAssumptionsOf(messages: readonly string[]): TicketAssumptions[] {
	return messages.flatMap((message) => {
		const ticket = trailersOf(message).get(TICKET_TRAILER);
		return ticket?.startsWith('#') === true
			? [{ ticket: ticket.slice(1), assumptions: assumptionsOf(message) }]
			: [];
	});
}

// A built Ticket with the first line of the summary its commit holds, which says what it changed.
export interface TicketSummary {
	readonly ticket: string;
	readonly line: string;
}

// The first line of the summary a Ticket's commit message holds; its subject, less the Ticket's number, when it holds none.
function summaryLineOf(message: string): string {
	const [subject = '', ...rest] = message.trim().split(/\n\s*\n/);
	// the last paragraph is the trailers
	const line = rest.slice(0, -1).join('\n').trim().split('\n')[0]?.trim() ?? '';
	if (line === '' || line === ASSUMPTIONS_HEADING)
		return oneLine(subject).replace(/ \(#\S+\)$/, '');
	// a heading's or a list item's mark would show inside the list the line goes in
	return line.replace(/^(?:#+|[-*])\s+/, '');
}

// The Tickets a list of commit messages built, each once with the line of its last commit, in the order given.
export function ticketSummariesOf(messages: readonly string[]): TicketSummary[] {
	const lines = new Map<string, string>();
	for (const message of messages) {
		const ticket = trailersOf(message).get(TICKET_TRAILER);
		if (ticket?.startsWith('#') === true) lines.set(ticket.slice(1), summaryLineOf(message));
	}
	return [...lines].map(([ticket, line]) => ({ ticket, line }));
}

// The commit of one Pull-check fix round, the `round`th on the branch.
export function pullFixCommitMessage(round: number, summary: string, session: string): string {
	return `Fix the Pull checks, round ${String(round)}\n\n${summary.trim()}\n\n${PULL_FIX_TRAILER}: ${String(round)}\n${SESSION_TRAILER}: ${session}`;
}

// The merge commit of one Conflict fix, the `round`th on the branch; `base` is the ref it merged in.
export function conflictFixCommitMessage(
	round: number,
	base: string,
	summary: string,
	session: string
): string {
	return `Merge ${base} into the branch, conflict fix round ${String(round)}\n\n${summary.trim()}\n\n${CONFLICTS_TRAILER}: ${String(round)}\n${SESSION_TRAILER}: ${session}`;
}

// What merging the base into the branch came to: it completed, or it stopped on the files it names.
export type MergeOutcome =
	{ readonly kind: 'clean' } | { readonly kind: 'conflicts'; readonly files: readonly string[] };

// What taking in the base that holds the branch's merged pull request came to: a merge commit, nothing to do, or a clash that left the branch as it was.
export type CatchUp = 'merged' | 'none' | 'conflicts';

// What `catchUpMerged` came to, and whether the branch's merged work is still not taken in: `pending` is true when the branch holds the merged pull request's head but not its merge commit, and the base holds the merge commit with that head only under other hashes (a squash or rebase merge), after the catch-up as well (a clash). It is false when the catch-up took the base in, when the branch already holds the merge commit, when the branch does not hold the merged head at all (it was rebuilt from the base), when the base holds the merged head itself (a true merge, which any Base merge takes in), and when the base lacks the merge commit (it does not hold the merged work, so the branch holds nothing the base has). Git's adapter answers `pending` only with `conflicts`, as it replays every other pending branch; the build loop still hands back a pending branch whose Base merge clashes, for an adapter that answers `none` with it. Any branch that is not pending keeps its Conflict fix.
export interface CatchUpResult {
	readonly end: CatchUp;
	readonly pending: boolean;
}

// The merge commit `catchUpMerged` makes; `base` is the ref it merged in.
export function catchUpCommitMessage(base: string, merged: MergedPull): string {
	return `Merge ${base}, which holds this branch's merged pull request\n\nWhat the branch did after ${merged.head.slice(0, 9)} stays on top of the base.\n\n${MERGED_TRAILER}: ${merged.mergeCommit}`;
}

// Names each file a commit put back as its base, as a person's Undo it on a Tripwire asked; one trailer for each file.
export const UNDO_TRAILER = 'Factory-Undo';

// The commit that undoes the branch's change to `files`, as a person asked on the Feature page.
export function undoCommitMessage(files: readonly string[]): string {
	const named = files.length === 1 ? `\`${files[0] ?? ''}\`` : `${String(files.length)} files`;
	return `Undo the change to ${named}\n\nA person asked on the Feature page of \`nightjar ui\` to undo it: the ${files.length === 1 ? 'file is' : 'files are'} back as the base has ${files.length === 1 ? 'it' : 'them'}.\n\n${files.map((f) => `${UNDO_TRAILER}: ${f}`).join('\n')}`;
}

// What a Base merge came to: the base was taken in, the branch already held it, or the merge would have conflicted and was undone, the branch left as it stood.
export type BaseMerge = 'merged' | 'none' | 'conflicts';

// The merge commit of a Base merge; `base` is the ref it merged in, `commit` the base commit it took in.
export function baseMergeCommitMessage(base: string, commit: string): string {
	return `Merge ${base} into the branch\n\n${BASE_TRAILER}: ${commit}`;
}

// The commit of one Review round, the `round`th of its build; each test file it names with the criterion it shows (`shown`) is a Factory-Test trailer.
export function reviewCommitMessage(
	round: number,
	summary: string,
	session: string,
	shown: readonly TicketTest[] = []
): string {
	return `Answer the Review, round ${String(round)}\n\n${summary.trim()}\n\n${REVIEW_TRAILER}: ${String(round)}\n${SESSION_TRAILER}: ${session}${testTrailers(shown)}`;
}

// Names the request for changes that started a Feedback round with no Go; the branch's automatic rounds are counted by it.
export const FEEDBACK_ASKED_TRAILER = 'Factory-Feedback-Asked';

// The commit of one Feedback round, its trailer naming only the feedback it answered; `asked` is the request for changes that started a round with no Go.
export function feedbackCommitMessage(
	answered: readonly string[],
	summary: string,
	session: string,
	asked?: string
): string {
	const started = asked === undefined ? '' : `\n${FEEDBACK_ASKED_TRAILER}: ${asked}`;
	return `Answer feedback on the pull request\n\n${summary.trim()}\n\n${FEEDBACK_TRAILER}: ${answered.join(', ')}${started}\n${SESSION_TRAILER}: ${session}`;
}

// The feedback ids the values of Factory-Feedback trailers name.
export const feedbackIds = (values: string): string[] =>
	values.split(/[\s,]+/).filter((id) => id !== '');

export interface StepCommit {
	readonly workflow: string;
	readonly step: string;
	readonly key: string;
	readonly after: string | null;
	readonly summary: string;
	readonly session: string;
	// commit even when the Step changed no file, so its message (a `Changelog: none, <why>` line) and its trailer stay on the branch
	readonly empty?: boolean;
}

export function stepCommitMessage(o: StepCommit): string {
	const subject = `${o.workflow}: ${o.step}${o.after === null ? '' : ` (after #${o.after})`}`;
	return `${subject}\n\n${o.summary.trim()}\n\n${STEP_TRAILER}: ${o.key}\n${SESSION_TRAILER}: ${o.session}`;
}

// The side branch a failed attempt at a Ticket is kept on.
export function attemptBranch(branch: string, ticket: string): string {
	return `${branch}-attempt-${refPart(ticket)}`;
}

// The side branch the `k`th Take of a Ticket is kept on, one commit on the commit the Takes started from.
export function takeBranch(branch: string, ticket: string, k: number): string {
	return `${branch}-take-${refPart(ticket)}-${String(k)}`;
}

// The Feature's folder under `worktrees`: its branch name without the default prefix, as it always was; under another prefix, the whole name with its slashes as dashes, so two prefixes never share a folder.
export function folderFor(worktrees: string, branch: string): string {
	const name = branch.startsWith(BRANCH_PREFIX)
		? branch.slice(BRANCH_PREFIX.length)
		: branch.replace(/\//g, '-');
	return join(worktrees, name);
}

// An Exploration's throwaway folder under `worktrees`, apart from every Feature's, whose folder starts with its id.
export function exploreFolder(worktrees: string, id: string): string {
	return join(worktrees, `explore-${refPart(id)}`);
}

export type SetupStatus = 'fresh' | 'done' | 'lost' | 'stale';

// The files at a worktree's root that setup installs from: each package manager's lock file, and the files that pin the Node version. When one of them changes after setup ran (a merge of the base, a pull), the installed dependencies no longer match it, so setup runs again.
export const SETUP_INPUTS = [
	'package-lock.json',
	'npm-shrinkwrap.json',
	'pnpm-lock.yaml',
	'yarn.lock',
	'bun.lock',
	'bun.lockb',
	'.nvmrc',
	'mise.toml',
	'Gemfile.lock',
	'poetry.lock',
	'uv.lock',
	'Pipfile.lock',
	'Cargo.lock',
	'go.sum',
	'composer.lock'
] as const;

// The git in a Feature's worktree, behind the seam `Deps.openWorktree` hands the build loop.
export interface Worktree {
	readonly at: FeatureBranch;
	// Where the worktree's setup command stands: never run here (`fresh`), run and its result still there (`done`), run but a folder it left, such as `node_modules`, is gone (`lost`), which a reused worktree can show, or run and its folders there but a file it installs from (`SETUP_INPUTS`) changed since (`stale`), as a merge of the base can bring.
	setupStatus(): Promise<SetupStatus>;
	// A note that setup ran, with the ignored folders it left and a fingerprint of the files it installs from, which `setupStatus` compares later.
	markSetUp(): Promise<void>;
	// The note the build keeps of a Session Claude's usage limit cut off (src/cut.ts), in git's own folder for the worktree; null when there is none. While it is there, the worktree is opened as it stands, so the work the Session left waits for it.
	cutNote(): Promise<string | null>;
	// Writes that note, or removes it when `text` is null.
	writeCutNote(text: string | null): Promise<void>;
	// where the branch stands now, as an opaque mark `revert` and `discard` go back to
	head(): Promise<string>;
	// how many commits the branch holds that its base does not
	ahead(): Promise<number>;
	// The Tickets the branch's own commits built, from their trailers.
	built(): Promise<Set<string>>;
	// The Tickets the branch's own commits built, each with the Assumptions its commit lists, oldest first.
	assumptions(): Promise<TicketAssumptions[]>;
	// The same Tickets, each with the first line of the summary its commit holds, oldest first.
	summaries(): Promise<TicketSummary[]>;
	// The test files the branch's own Ticket and Review round commits name in `Factory-Test` trailers, each with its Ticket and the criterion it shows, oldest first.
	testsShown(): Promise<TicketTest[]>;
	// One commit of everything the session left, or false when it left nothing; its message lists the Ticket's Assumptions, a Take's names the Take in its trailers, each page its Session named is a Factory-Page trailer, and each test file with the criterion it shows (`shown`) is a Factory-Test trailer. `empty` commits even when the session left nothing, for a Ticket the branch already did: a commit with no change that is the Ticket's record.
	commitTicket(
		id: string,
		title: string,
		summary: string,
		session: string,
		take?: TakeOf,
		assumptions?: readonly string[],
		pages?: readonly Page[],
		shown?: readonly TestShown[],
		empty?: boolean
	): Promise<boolean>;
	// The pages the Sessions of the branch's own commits named, from their trailers, in Build order.
	pages(): Promise<TicketPage[]>;
	// A side branch `side` at the head commit, overwriting one of that name kept before; the branch itself stays where it is.
	keep(side: string): Promise<void>;
	// Moves the branch to the commit the side branch `side` holds, with nothing left in the folder, and deletes `side`.
	adopt(side: string): Promise<void>;
	// How many lines the branch's head changes against `before`, added and removed, as `git diff --numstat` counts them.
	linesSince(before: string): Promise<number>;
	// The diff of the branch's head against `before`, cut at `limit` characters.
	diffSince(before: string, limit: number): Promise<{ text: string; truncated: boolean }>;
	// The folder the Steps share, made, and kept out of the branch.
	notes(): Promise<string>;
	// A file of the worktree, by its path from the root, or null when there is none.
	read(path: string): Promise<string | null>;
	// The whole log of each failed Pull check written to a file of its own, in a folder no commit holds (src/check.ts): `logs[i]` is the `i`th check's, undefined where the Code host read none. Gives each file's path from the root, undefined where nothing was written.
	savePullLogs(logs: readonly (string | undefined)[]): Promise<(string | undefined)[]>;
	// The Steps the branch's own commits hold, as their trailers name them.
	stepsDone(): Promise<Set<string>>;
	// The Feature's diff against its base, cut at `limit` characters.
	diff(limit: number): Promise<{ text: string; truncated: boolean }>;
	// One commit of what a Step left; false when it changed no file, unless the commit says `empty`.
	commitStep(o: StepCommit): Promise<boolean>;
	// Everything in the worktree now, committed or not, as an opaque mark `restore` goes back to; a try of a fix round starts from what the build left, which no commit holds.
	snapshot(): Promise<string>;
	restore(mark: string): Promise<void>;
	// One id for every file in the worktree now, committed or not, but those git ignores: the same files give the same id, whatever commits hold them. It leaves what is staged as it is, as a check may read that.
	fingerprint(): Promise<string>;
	// The commit the head commit was made on, when the head is Nightjar's own commit of the files `files` (a `fingerprint`). Null for any other head: a merge, a commit with no change in it, one of other files, or one with no trailer of Nightjar's.
	committedOn(files: string): Promise<string | null>;
	// Throws away what a Step left, keeping nothing: the Step is listed as not done.
	revert(before: string): Promise<void>;
	// Keeps what the session left on a side branch, which it names; null when it left nothing.
	discard(before: string, ticket: string): Promise<string | null>;
	// Moves the branch on to the commit the remote holds, when that loses no commit of its own; false when the remote has no such branch or the branch holds commits the remote lacks.
	toRemote(): Promise<boolean>;
	// After a push that failed, the branch fetched again: the remote holds the commit, each side has commits the other lacks, or neither.
	pushOutcome(): Promise<PushOutcome>;
	// Keeps the branch's commits on its -attempt-push side branch, overwriting one kept before, and takes the remote's head; the side branch's name, or null when no remote head is known to go back to.
	setAsidePush(): Promise<string | null>;
	// Keeps a copy of the branch's commits on its -attempt-secret side branch, overwriting one kept before, for a push the Code host refused over a secret; the branch itself stays as it is, for a person to take the secret out of its history. The side branch's name.
	setAsideSecret(): Promise<string>;
	// Whether a commit the remote lacks, as of the last fetch, is a Ticket's.
	holdsUnpushedTicket(): Promise<boolean>;
	// The trailers of the head commit, by key; the last value of a key given twice.
	headTrailers(): Promise<ReadonlyMap<string, string>>;
	// How many Pull-check fixes the branch's own commits hold, from their trailers.
	pullFixes(): Promise<number>;
	// One commit of what a Pull-check fix round left, the `round`th; false when it changed no file.
	commitPullFix(round: number, summary: string, session: string): Promise<boolean>;
	// The feedback the branch's own commits answered, as their Factory-Feedback trailers name it.
	answeredFeedback(): Promise<Set<string>>;
	// The branch's own commit that answered each piece of feedback: its id, as a Factory-Feedback trailer names it, to the commit's short id, as `commitFeedback` gives it.
	feedbackCommits(): Promise<ReadonlyMap<string, string>>;
	// How many of the branch's own Feedback rounds a request for changes or a person's picks started, rather than a Go, from their Factory-Feedback-Asked trailers: what `limits.feedbackRounds` counts.
	feedbackAsked(): Promise<number>;
	// One commit of what a Feedback round left, naming the feedback it answered and, for a round with no Go, the request for changes that started it; its short id, or null when it changed no file. With `empty`, as a round whose every piece is a picked Choice is, a round that changed no file still makes the commit, with no change in it.
	commitFeedback(
		answered: readonly string[],
		summary: string,
		session: string,
		asked?: string,
		empty?: boolean
	): Promise<string | null>;
	// One commit of what a Review round left, the `round`th of its build, with a Factory-Test trailer for each test file in `shown`; false when it changed no file.
	commitReview(
		round: number,
		summary: string,
		session: string,
		shown?: readonly TicketTest[]
	): Promise<boolean>;
	// Merges the base, as the worktree last fetched it, into the branch without committing, never a rebase; the merge is left pending for `commitConflictFix`, with the files it stopped on holding conflict markers. Clean when the merge completed, or when the branch already holds the base.
	mergeBase(): Promise<MergeOutcome>;
	// One merge commit of the pending merge and what the Session left, the `round`th Conflict fix, keeping every earlier commit; false when no merge is pending.
	commitConflictFix(round: number, summary: string, session: string): Promise<boolean>;
	// How many Conflict fixes the branch's own commits hold, from their trailers.
	conflictFixes(): Promise<number>;
	// The base's commits the branch lacks, the ones since it forked or was last merged, each naming the files it writes, as a log cut at `limit` characters; the same while a merge of them is pending.
	baseCommits(limit: number): Promise<{ text: string; truncated: boolean }>;
	// After a person merged the branch's pull request under other hashes (a squash or a rebase merge), one merge commit of the base whose content is the base and what the branch did after the merged head, so merging the base again clashes with nothing it already holds, and the Tickets built before stay built by their trailers. `end` is `none` when the merged head is not on the branch, is on the base itself (a true merge), or the base was taken in since; `conflicts` when what the branch did since clashes with the base, the branch left as it was. `pending` says why a `none` left the merged work alone: false when the branch does not hold the merged head (it was rebuilt from the base) or already holds the merge commit, true when it holds the head but not the merge commit and the catch-up did not take it in.
	catchUpMerged(merged: MergedPull): Promise<CatchUpResult>;
	// A build run's Base merge (docs/adr/0034): when the base holds commits the branch lacks, merges the base as the worktree last fetched it into the branch as one commit, `Merge <base> into the branch`, with a `Factory-Base` trailer naming the base commit, never a rebase. A branch with no commit of its own is moved to the base instead, with no commit. A merge that stops on conflicts is undone, so the head, the files and the merge state are as they were, and says `conflicts`. `none` when the branch holds the base. A merge git refuses for another reason throws.
	baseMerge(): Promise<BaseMerge>;
	// Whether the base holds commits the branch lacks, as the worktree last fetched it.
	behindBase(): Promise<boolean>;
	// The base commit the branch holds, where a Base run checks the base: its merge-base with the base, or, while a merge of the base is pending, the commit being merged in, as the files hold that one's work already.
	baseCommit(): Promise<string>;
	// The files the worktree now changes against the branch's head commit, a pending merge's and those not yet added too, sorted.
	changed(): Promise<string[]>;
	// The files the branch changes against its base, in its commits and in the worktree now, sorted. A file that a pending merge took from the base as it is there is the base's change, so it is not one.
	branchFiles(): Promise<string[]>;
	// The files the branch's commits change or delete that its base already had, sorted: an added file is not one.
	branchEdits(): Promise<string[]>;
	// The files the worktree now changes against `before`, a mark `head` gave: in the commits since and in the worktree, sorted. A Ticket's own files, which its Proof run reads.
	filesSince(before: string): Promise<string[]>;
	// What the branch's commits change against its base, as the Tripwire check reads it: each file, sorted, with the id of its content at the head (null for one deleted), and each line the diff adds. A file that stands as the base has it now is no change, though the branch was cut before the base wrote it: merging the branch would leave the base's file as it is.
	branchChanges(): Promise<BranchChanges>;
	// One commit that puts each of `files` back as its base has it (`baseCommit`), deleting one the base lacks, as a person's Undo it on a Tripwire asks (docs/adr/0066); its short id, or null when every file already stood as its base.
	undoFiles(files: readonly string[]): Promise<string | null>;
}

export interface BranchChanges {
	readonly changed: readonly ChangedFile[];
	readonly added: readonly AddedLine[];
}

// A path as git writes it in a diff: as is, or between quotes with C escapes when it holds a quote, a backslash or a control character.
function diffPath(text: string): string {
	if (!text.startsWith('"')) return text;
	const ESCAPES: Readonly<Record<string, string>> = { n: '\n', t: '\t', '"': '"', '\\': '\\' };
	return text.slice(1, -1).replace(/\\(.)/g, (_, c: string) => ESCAPES[c] ?? c);
}

// The files of `git diff --raw -z --no-abbrev`, each with its new blob id; null for a file deleted, whose new id is all zeros.
export function rawDiffFiles(out: string): ChangedFile[] {
	const parts = out.split('\0');
	const files: ChangedFile[] = [];
	for (let i = 0; i + 1 < parts.length; i += 2) {
		const meta = parts[i]?.split(' ') ?? [];
		const file = parts[i + 1] ?? '';
		const id = meta[3] ?? '';
		if (file === '') continue;
		files.push({ file, content: /^0+$/.test(id) || id === '' ? null : id });
	}
	return files.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
}

// The lines a unified diff (`git diff -U0`, with the `b/` prefix) adds, each with its file and its number in the new file.
export function addedLinesOf(diff: string): AddedLine[] {
	const added: AddedLine[] = [];
	let file: string | null = null;
	let line = 0;
	let inHunk = false;
	for (const text of diff.split('\n')) {
		if (text.startsWith('diff --git ')) {
			file = null;
			inHunk = false;
		} else if (!inHunk && text.startsWith('+++ ')) {
			// a deleted file's is /dev/null, which adds no line
			// git ends the header of a path with a space with a TAB, so a reader that splits on whitespace finds where the name stops; a tab inside a name is quoted, so this one is never the name's
			const header = text.slice(4);
			const path = diffPath(header.startsWith('"') ? header : header.replace(/\t$/, ''));
			file = path.startsWith('b/') ? path.slice(2) : null;
		} else if (text.startsWith('@@ ')) {
			const m = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text);
			line = Number(m?.[1] ?? 0);
			inHunk = true;
		} else if (inHunk && text.startsWith('+')) {
			if (file !== null) added.push({ file, line, text: text.slice(1) });
			line++;
		}
	}
	return added;
}

// Every trailer of a commit message, in order, a key given twice included: the `Key: value` lines of its last paragraph.
function trailerLines(message: string): [string, string][] {
	const paragraphs = message.trimEnd().split(/\n\s*\n/);
	const last = paragraphs.at(-1) ?? '';
	return last.split('\n').flatMap((line): [string, string][] => {
		const m = /^([A-Za-z0-9-]+):\s*(.*)$/.exec(line);
		return m?.[1] === undefined ? [] : [[m[1], (m[2] ?? '').trim()]];
	});
}

// The trailers of a commit message: the `Key: value` lines of its last paragraph, by key; the last value of a key given twice.
export function trailersOf(message: string): Map<string, string> {
	return new Map(trailerLines(message));
}

// The Tickets a branch's commits built, from the trailers of their messages, for a pull request's commits as the Code host lists them.
export function builtOn(commits: readonly { readonly message: string }[]): Set<string> {
	const built = new Set<string>();
	for (const { message } of commits) {
		const ticket = trailersOf(message).get(TICKET_TRAILER);
		if (ticket?.startsWith('#') === true) built.add(ticket.slice(1));
	}
	return built;
}

// The pages each Ticket's Session named, from the Factory-Page trailers of the branch's commits, oldest first, which is Build order; a value that is not a page the capture may open is left out.
export function pagesOn(commits: readonly { readonly message: string }[]): TicketPage[] {
	return commits.flatMap(({ message }) => {
		const trailers = trailerLines(message);
		const ticket = new Map(trailers).get(TICKET_TRAILER);
		if (ticket?.startsWith('#') !== true) return [];
		return trailers.flatMap(([key, value]): TicketPage[] => {
			if (key !== PAGE_TRAILER) return [];
			const space = value.search(/\s/);
			const path = space === -1 ? value : value.slice(0, space);
			const shows = space === -1 ? '' : value.slice(space).trim();
			return isPagePath(path) ? [{ ticket: ticket.slice(1), path, shows }] : [];
		});
	});
}

// What a push that failed turns out to be: the remote holds the commit after all, a person pushed to the branch, or anything else.
export type PushOutcome = 'pushed' | 'diverged' | 'fault';

// The side branch a push the remote rejected keeps Nightjar's commits on.
export const pushAttemptBranch = (branch: string) => attemptBranch(branch, 'push');

// The side branch a push the Code host refused for a secret keeps a copy of Nightjar's commits on.
export const secretAttemptBranch = (branch: string) => attemptBranch(branch, 'secret');

// Opens the worktree of a Feature's branch, reusing what a run before left. `say` names a folder it set aside, which a person may want back.
export type OpenWorktree = (
	root: string,
	worktrees: string,
	branch: string,
	baseBranch: string,
	env: Env,
	say?: (line: string) => void
) => Promise<Worktree>;

// The folder under the worktrees where a Feature's folder that git no longer knows is moved, with whatever it holds. It cannot clash with a Feature's folder, as `folderFor` names one after a branch and git refuses a branch name that starts with a dot, nor with `BASE_WORKTREE`, which is `.base`.
export const SET_ASIDE = '.set-aside';

// Whether git knows `folder` as a worktree of its own: the top of the work tree git finds there is the folder itself. A folder that lost its `.git` file has none, or finds the checkout of a folder above it.
async function isWorktree(folder: string, env: Env): Promise<boolean> {
	const got = await run('git', ['rev-parse', '--show-toplevel'], folder, env);
	if (got.missing) throw new GitFailure('git is not on the PATH.');
	if (!got.ok) return false;
	try {
		return realpathSync(got.out.trim()) === realpathSync(folder);
	} catch {
		return false;
	}
}

// Moves a folder that is no worktree to the set-aside folder under `worktrees`, kept whole, and gives where it went.
function setAside(worktrees: string, folder: string): string {
	const shelf = join(worktrees, SET_ASIDE);
	const name = relative(worktrees, folder).replace(/[\\/]+/g, '-');
	const stamp = new Date().toISOString().replace(/[:.]/g, '-');
	let target = join(shelf, `${name}-${stamp}`);
	for (let n = 2; existsSync(target); n++) target = join(shelf, `${name}-${stamp}-${String(n)}`);
	try {
		mkdirSync(shelf, { recursive: true });
		renameSync(folder, target);
	} catch (fault) {
		const why = fault instanceof Error ? fault.message : String(fault);
		throw new GitFailure(`${folder} is no git worktree and could not be set aside: ${why}`);
	}
	return target;
}

// A list of the worktree's files grows with the repo: a setup that rewrote a tracked node_modules can change hundreds of thousands, past `OUTPUT_LIMIT`.
const FILE_LIST: RunOptions = { maxBuffer: 1024 * 1024 * 1024 };

export class GitWorktree implements Worktree {
	constructor(
		readonly at: FeatureBranch,
		private readonly env: Env
	) {}

	async git(args: readonly string[], options: RunOptions = {}): Promise<string> {
		const got = await run('git', args, this.at.folder, this.env, options);
		if (got.missing) throw new GitFailure('git is not on the PATH.');
		if (!got.ok) {
			throw new GitFailure(
				`git ${args[0] ?? ''} failed in ${this.at.folder}: ${firstLine(got.err)}`
			);
		}
		return got.out;
	}

	// Nightjar's check is the gate on what a Session left, so the repo's own commit hooks, written for people, neither refuse nor slow this commit. `empty` makes one with no change in it.
	private commit(message: string, empty = false): Promise<string> {
		return this.git([
			'commit',
			'-q',
			'--no-verify',
			...(empty ? ['--allow-empty'] : []),
			'-m',
			message
		]);
	}

	// In git's own folder for the worktree, so neither `git clean` nor a commit touches it.
	private async setupMarker(): Promise<string> {
		const path = (await this.git(['rev-parse', '--git-path', 'nightjar-setup'])).trim();
		return resolve(this.at.folder, path);
	}

	// The marker is JSON: `left`, each top-level folder git ignores that setup left (`node_modules`, `.venv`, `vendor`), found without naming any package manager, and `inputs`, the fingerprint of `SETUP_INPUTS` when it ran. A marker an older run wrote, one folder a line and no fingerprint, reads as stale once its folders are there, so setup runs again and writes the new one.
	async setupStatus(): Promise<SetupStatus> {
		const marker = await this.setupMarker();
		if (!existsSync(marker)) return 'fresh';
		const { left, inputs } = readMarker(readFileSync(marker, 'utf8'));
		if (!left.every((dir) => existsSync(join(this.at.folder, dir)))) return 'lost';
		return inputs === this.setupInputs() ? 'done' : 'stale';
	}

	async markSetUp(): Promise<void> {
		const ignored = await this.git([
			'ls-files',
			'--others',
			'--ignored',
			'--exclude-standard',
			'--directory'
		]);
		const left = ignored
			.split('\n')
			.filter((l) => l.endsWith('/') && !l.slice(0, -1).includes('/'))
			.map((l) => l.slice(0, -1));
		const marker: SetupMarker = { left, inputs: this.setupInputs() };
		writeFileSync(await this.setupMarker(), `${JSON.stringify(marker)}\n`);
	}

	async cutNote(): Promise<string | null> {
		try {
			return readFileSync(await this.cutPath(), 'utf8');
		} catch {
			return null;
		}
	}

	async writeCutNote(text: string | null): Promise<void> {
		const path = await this.cutPath();
		if (text === null) rmSync(path, { force: true });
		else writeFileSync(path, text);
	}

	// In git's own folder for the worktree, as the setup marker is.
	private async cutPath(): Promise<string> {
		const path = (await this.git(['rev-parse', '--git-path', CUT_NOTE])).trim();
		return resolve(this.at.folder, path);
	}

	// One hash of each `SETUP_INPUTS` file at the worktree's root, by name and content; a file added or removed changes it too.
	private setupInputs(): string {
		const hash = createHash('sha256');
		for (const name of SETUP_INPUTS) {
			let body: Buffer;
			try {
				body = readFileSync(join(this.at.folder, name));
			} catch {
				continue;
			}
			hash.update(`${name}\0${String(body.length)}\0`).update(body);
		}
		return hash.digest('hex');
	}

	head = async () => (await this.git(['rev-parse', 'HEAD'])).trim();

	ahead = async () =>
		Number((await this.git(['rev-list', '--count', `${this.at.base}..HEAD`])).trim());

	// The Tickets the branch's own commits built, from their trailers, oldest first.
	async built(): Promise<Set<string>> {
		const out = await this.git([
			'log',
			'--reverse',
			`--format=%(trailers:key=${TICKET_TRAILER},valueonly)`,
			`${this.at.base}..HEAD`
		]);
		return new Set([...out.matchAll(/^#(\S+)$/gm)].flatMap((m) => (m[1] ? [m[1]] : [])));
	}

	// The Tickets the branch's own commits built, each with the Assumptions its message lists, oldest first.
	async assumptions(): Promise<TicketAssumptions[]> {
		const out = await this.git([
			'log',
			'--reverse',
			// a record separator before each message, which no message holds
			'--format=%x1e%B',
			`${this.at.base}..HEAD`
		]);
		return ticketAssumptionsOf(out.split('\x1e').filter((m) => m.trim() !== ''));
	}

	// The Tickets the branch's own commits built, each with the first line of its summary, oldest first.
	async summaries(): Promise<TicketSummary[]> {
		const out = await this.git(['log', '--reverse', '--format=%x1e%B', `${this.at.base}..HEAD`]);
		return ticketSummariesOf(out.split('\x1e').filter((m) => m.trim() !== ''));
	}

	// The test files the branch's own commits name, each with the criterion it shows, oldest first.
	async testsShown(): Promise<TicketTest[]> {
		const out = await this.git(['log', '--reverse', '--format=%x1e%B', `${this.at.base}..HEAD`]);
		return ticketTestsOf(out.split('\x1e').filter((m) => m.trim() !== ''));
	}

	// One commit of everything the session left, or false when it left nothing.
	async commitTicket(
		id: string,
		title: string,
		summary: string,
		session: string,
		take?: TakeOf,
		assumptions: readonly string[] = [],
		pages?: readonly Page[],
		shown: readonly TestShown[] = [],
		empty = false
	): Promise<boolean> {
		await this.git(['add', '-A']);
		if (!empty && (await this.git(['diff', '--cached', '--name-only'])).trim() === '') return false;
		await this.commit(
			ticketCommitMessage(id, title, summary, session, take, assumptions, pages, shown),
			empty
		);
		return true;
	}

	async pages(): Promise<TicketPage[]> {
		const out = await this.git(
			['log', '--reverse', '--format=%B%x1e', `${this.at.base}..HEAD`],
			FILE_LIST
		);
		return pagesOn(out.split('\x1e').map((message) => ({ message })));
	}

	async keep(side: string): Promise<void> {
		await this.git(['branch', '-f', side, 'HEAD']);
	}

	async adopt(side: string): Promise<void> {
		await this.resetTo(side);
		await this.git(['branch', '-D', side]);
	}

	// A binary file counts no line, as numstat gives it `-`.
	async linesSince(before: string): Promise<number> {
		const out = await this.git(['diff', '--numstat', before, 'HEAD'], FILE_LIST);
		let lines = 0;
		for (const row of out.split('\n')) {
			const [added = '', removed = ''] = row.split('\t');
			lines += (Number.parseInt(added, 10) || 0) + (Number.parseInt(removed, 10) || 0);
		}
		return lines;
	}

	async diffSince(before: string, limit: number): Promise<{ text: string; truncated: boolean }> {
		const text = await this.git(['diff', before, 'HEAD']);
		return text.length > limit
			? { text: text.slice(0, limit), truncated: true }
			: { text, truncated: false };
	}

	// The folder the Steps share, made, and kept out of every `git add` and `git clean` by the checkout's exclude file.
	async notes(): Promise<string> {
		const folder = join(this.at.folder, NOTES);
		mkdirSync(folder, { recursive: true });
		const path = (await this.git(['rev-parse', '--git-path', 'info/exclude'])).trim();
		const exclude = resolve(this.at.folder, path);
		const line = `/${NOTES}/`;
		const text = existsSync(exclude) ? readFileSync(exclude, 'utf8') : '';
		if (!text.split('\n').includes(line)) {
			mkdirSync(dirname(exclude), { recursive: true });
			appendFileSync(exclude, `${text === '' || text.endsWith('\n') ? '' : '\n'}${line}\n`);
		}
		return folder;
	}

	read(path: string): Promise<string | null> {
		return Promise.resolve(readInside(this.at.folder, path));
	}

	savePullLogs(logs: readonly (string | undefined)[]): Promise<(string | undefined)[]> {
		return Promise.resolve(savePullLogs(this.at.folder, logs));
	}

	// The Steps the branch's own commits hold, as their trailers name them.
	async stepsDone(): Promise<Set<string>> {
		const out = await this.git([
			'log',
			`--format=%(trailers:key=${STEP_TRAILER},valueonly)`,
			`${this.at.base}..HEAD`
		]);
		return new Set(out.split('\n').flatMap((l) => (l.trim() === '' ? [] : [l.trim()])));
	}

	// The Feature's diff against its base, cut at `limit` characters.
	async diff(limit: number): Promise<{ text: string; truncated: boolean }> {
		const text = await this.git(['diff', `${this.at.base}...HEAD`]);
		return text.length > limit
			? { text: text.slice(0, limit), truncated: true }
			: { text, truncated: false };
	}

	// One commit of what a Step left, naming the Workflow and the Step; false when it changed no file, unless `o.empty` asks for the commit all the same.
	async commitStep(o: StepCommit): Promise<boolean> {
		await this.git(['add', '-A']);
		const empty = o.empty === true;
		if (!empty && (await this.git(['diff', '--cached', '--name-only'])).trim() === '') return false;
		await this.commit(stepCommitMessage(o), empty);
		return true;
	}

	async snapshot(): Promise<string> {
		await this.git(['add', '-A']);
		return (await this.git(['write-tree'])).trim();
	}

	// Git's own tree of the files, as `snapshot` makes, but in an index of its own beside the worktree's.
	async fingerprint(): Promise<string> {
		const pathOf = async (name: string) =>
			resolve(this.at.folder, (await this.git(['rev-parse', '--git-path', name])).trim());
		const index = await pathOf('index');
		const own = await pathOf('nightjar-index');
		// a run killed here leaves git's lock on this index behind, which would fail every later one
		rmSync(`${own}.lock`, { force: true });
		if (existsSync(index)) {
			// a copy, so git reads again only the files that changed since it was written
			copyFileSync(index, own);
			// git takes a file as unchanged by its size and time, and reads one again when the index is no newer than it; the copy keeps the index's age, to the second before, so an edit made just after the index was written is still seen
			const wrote = Math.floor(statSync(index).mtimeMs / 1000);
			utimesSync(own, wrote, wrote);
		}
		try {
			const apart = new GitWorktree(this.at, { ...this.env, GIT_INDEX_FILE: own });
			return await apart.snapshot();
		} finally {
			rmSync(own, { force: true });
		}
	}

	async committedOn(files: string): Promise<string | null> {
		const heads = (await this.git(['rev-list', '--parents', '-n', '1', 'HEAD'])).trim().split(' ');
		const [, parent] = heads;
		if (parent === undefined || heads.length > 2) return null;
		const trees = await this.git(['rev-parse', 'HEAD^{tree}', `${parent}^{tree}`]);
		const [now, before] = trees.trim().split('\n');
		if (now !== files || before === files) return null;
		const trailers = [...(await this.headTrailers()).keys()];
		return trailers.some((key) => key.startsWith(TRAILER_PREFIX)) ? parent : null;
	}

	// The commit a pending merge is merging in, or null when none is pending.
	private async mergeHead(): Promise<string | null> {
		const got = await run(
			'git',
			['rev-parse', '--verify', '--quiet', 'MERGE_HEAD'],
			this.at.folder,
			this.env
		);
		return got.ok ? got.out.trim() : null;
	}

	async restore(mark: string): Promise<void> {
		// `reset --hard` ends a pending merge, which a try of a fix round must not
		const merging = await this.mergeHead();
		await this.git(['reset', '-q', '--hard', 'HEAD']);
		await this.git(['clean', '-q', '-fd']);
		await this.git(['read-tree', '-u', '--reset', mark]);
		if (merging !== null) {
			// git has no command to begin a merge, so the file it keeps the merge in is written
			const path = (await this.git(['rev-parse', '--git-path', 'MERGE_HEAD'])).trim();
			writeFileSync(resolve(this.at.folder, path), `${merging}\n`);
		}
	}

	// Throws away what a Step left, keeping nothing: the Step is listed as not done.
	async revert(before: string): Promise<void> {
		await this.resetTo(before);
	}

	// Keeps what the session left on a side branch, which it names; null when it left nothing.
	async discard(before: string, ticket: string): Promise<string | null> {
		await this.git(['add', '-A']);
		const moved = (await this.head()) !== before;
		const staged = (await this.git(['diff', '--cached', '--name-only'])).trim() !== '';
		let side: string | null = null;
		if (moved || staged) {
			const tree = (await this.git(['write-tree'])).trim();
			const saved = (
				await this.git([
					'commit-tree',
					'-p',
					'HEAD',
					'-m',
					`nightjar: the failed attempt at #${ticket}`,
					tree
				])
			).trim();
			side = attemptBranch(this.at.branch, ticket);
			await this.git(['branch', '-f', side, saved]);
		}
		await this.resetTo(before);
		return side;
	}

	private get remote() {
		return `refs/remotes/origin/${this.at.branch}`;
	}

	// The commit of the remote branch as last fetched, or null when there is none.
	private async remoteHead(): Promise<string | null> {
		const found = await run(
			'git',
			['rev-parse', '--verify', '--quiet', `${this.remote}^{commit}`],
			this.at.folder,
			this.env
		);
		return found.ok ? found.out.trim() : null;
	}

	private async isAncestor(ancestor: string, of: string): Promise<boolean> {
		const got = await run(
			'git',
			['merge-base', '--is-ancestor', ancestor, of],
			this.at.folder,
			this.env
		);
		return got.ok;
	}

	// Moves the branch to `commit` and drops what is left in the folder.
	private async resetTo(commit: string): Promise<void> {
		await this.git(['reset', '-q', '--hard', commit]);
		await this.git(['clean', '-q', '-fd']);
	}

	// The remote branch was fetched when the worktree opened; a branch that is behind it moves on, one ahead of it stays.
	async toRemote(): Promise<boolean> {
		const theirs = await this.remoteHead();
		if (theirs === null) return false;
		if (theirs === (await this.head())) return true;
		if (!(await this.isAncestor('HEAD', this.remote))) return false;
		await this.git(['reset', '-q', '--hard', this.remote]);
		return true;
	}

	// A branch with commits of its own and the remote's: the remote's merged in when the two do not clash, else the branch left as it was.
	async mergeRemote(): Promise<boolean> {
		if ((await this.remoteHead()) === null) return false;
		const merged = await run(
			'git',
			['merge', '-q', '--no-edit', this.remote],
			this.at.folder,
			this.env
		);
		if (merged.ok) return true;
		await run('git', ['merge', '--abort'], this.at.folder, this.env);
		return false;
	}

	// Sorted by git's view of the two heads, not by what the push said, so it reads alike on every Code host.
	async pushOutcome(): Promise<PushOutcome> {
		const refspec = `+refs/heads/${this.at.branch}:${this.remote}`;
		const fetched = await run('git', ['fetch', '-q', 'origin', refspec], this.at.folder, this.env);
		if (!fetched.ok) return 'fault';
		if (await this.isAncestor('HEAD', this.remote)) return 'pushed';
		if (await this.isAncestor(this.remote, 'HEAD')) return 'fault';
		return 'diverged';
	}

	async setAsidePush(): Promise<string | null> {
		if ((await this.remoteHead()) === null) return null;
		const side = pushAttemptBranch(this.at.branch);
		await this.git(['branch', '-f', side, 'HEAD']);
		await this.resetTo(this.remote);
		return side;
	}

	async setAsideSecret(): Promise<string> {
		const side = secretAttemptBranch(this.at.branch);
		await this.git(['branch', '-f', side, 'HEAD']);
		return side;
	}

	async holdsUnpushedTicket(): Promise<boolean> {
		const from = (await this.remoteHead()) === null ? this.at.base : this.remote;
		const out = await this.git([
			'log',
			`--format=%(trailers:key=${TICKET_TRAILER},valueonly)`,
			`${from}..HEAD`
		]);
		return out.trim() !== '';
	}

	async headTrailers(): Promise<ReadonlyMap<string, string>> {
		const out = await this.git(['log', '-1', '--format=%(trailers:only,unfold)']);
		const found = new Map<string, string>();
		for (const line of out.split('\n')) {
			const m = /^([^:\s]+):\s*(.*)$/.exec(line);
			if (m?.[1] !== undefined) found.set(m[1], (m[2] ?? '').trim());
		}
		return found;
	}

	async pullFixes(): Promise<number> {
		const out = await this.git([
			'log',
			`--format=%(trailers:key=${PULL_FIX_TRAILER},valueonly)`,
			`${this.at.base}..HEAD`
		]);
		return out.split('\n').filter((l) => l.trim() !== '').length;
	}

	async commitPullFix(round: number, summary: string, session: string): Promise<boolean> {
		await this.git(['add', '-A']);
		if ((await this.git(['diff', '--cached', '--name-only'])).trim() === '') return false;
		await this.commit(pullFixCommitMessage(round, summary, session));
		return true;
	}

	async answeredFeedback(): Promise<Set<string>> {
		const out = await this.git([
			'log',
			`--format=%(trailers:key=${FEEDBACK_TRAILER},valueonly,unfold)`,
			`${this.at.base}..HEAD`
		]);
		return new Set(feedbackIds(out));
	}

	async feedbackCommits(): Promise<ReadonlyMap<string, string>> {
		const out = await this.git([
			'log',
			`--format=%h%x09%(trailers:key=${FEEDBACK_TRAILER},valueonly,unfold)`,
			`${this.at.base}..HEAD`
		]);
		const found = new Map<string, string>();
		// a line is a commit's short id, a tab, and the ids its trailer names; the trailer's own newline leaves a blank line after it
		for (const line of out.split('\n')) {
			const [commit = '', ids = ''] = line.split('\t');
			if (commit === '') continue;
			for (const id of feedbackIds(ids)) found.set(id, commit);
		}
		return found;
	}

	async feedbackAsked(): Promise<number> {
		const out = await this.git([
			'log',
			`--format=%x00%(trailers:key=${FEEDBACK_ASKED_TRAILER},valueonly,unfold)`,
			`${this.at.base}..HEAD`
		]);
		return out.split('\0').filter((commit) => commit.trim() !== '').length;
	}

	async commitFeedback(
		answered: readonly string[],
		summary: string,
		session: string,
		asked?: string,
		empty = false
	): Promise<string | null> {
		await this.git(['add', '-A']);
		const changed = (await this.git(['diff', '--cached', '--name-only'])).trim() !== '';
		if (!changed && !empty) return null;
		const message = feedbackCommitMessage(answered, summary, session, asked);
		await this.commit(message, !changed);
		return (await this.git(['rev-parse', '--short', 'HEAD'])).trim();
	}

	async commitReview(
		round: number,
		summary: string,
		session: string,
		shown?: readonly TicketTest[]
	): Promise<boolean> {
		await this.git(['add', '-A']);
		if ((await this.git(['diff', '--cached', '--name-only'])).trim() === '') return false;
		await this.commit(reviewCommitMessage(round, summary, session, shown));
		return true;
	}

	async mergeBase(): Promise<MergeOutcome> {
		const merged = await run(
			'git',
			['merge', '--no-commit', '--no-ff', this.at.base],
			this.at.folder,
			this.env
		);
		if (merged.missing) throw new GitFailure('git is not on the PATH.');
		if (merged.ok) return { kind: 'clean' };
		const out = await this.git(['diff', '--name-only', '--diff-filter=U']);
		const files = out.split('\n').filter((l) => l !== '');
		// a merge that stopped on no file did not stop on conflicts: git refused it
		if (files.length === 0) {
			const why = firstLine(merged.err) || firstLine(merged.out);
			throw new GitFailure(`git merge failed in ${this.at.folder}: ${why}`);
		}
		return { kind: 'conflicts', files };
	}

	async catchUpMerged(merged: MergedPull): Promise<CatchUpResult> {
		const base = this.at.base;
		// a branch rebuilt from the base does not hold the merged head, and one that holds the merge commit took it in already: neither has merged work outstanding
		if (!(await this.isAncestor(merged.head, 'HEAD'))) return { end: 'none', pending: false };
		if (await this.isAncestor(merged.mergeCommit, 'HEAD')) return { end: 'none', pending: false };
		// a true merge: the base holds the branch's merged head under the same hash, so the merged work is taken in by any Base merge and a clash there is only over later work, a Conflict fix's
		if (await this.isAncestor(merged.head, base)) return { end: 'none', pending: false };
		// a base that lacks the merge commit (the pull request merged into another branch, or the base was fetched before it merged) does not hold the merged work: the branch holds nothing the base has, so a clashing Base merge is an ordinary conflict, a Conflict fix's
		if (!(await this.isAncestor(merged.mergeCommit, base))) return { end: 'none', pending: false };
		// from here the branch holds the merged head and not its merge commit, and the base holds the merge commit, with the head only under other hashes: its merged work is not taken in until the replay lands
		const before = await this.head();
		// the replay runs off the branch, so a clash leaves the branch where it was
		await this.git(['checkout', '-q', '--detach']);
		const replayed = await run(
			'git',
			['rebase', '-q', '--onto', base, merged.head],
			this.at.folder,
			this.env
		);
		if (replayed.missing) throw new GitFailure('git is not on the PATH.');
		if (!replayed.ok) {
			await run('git', ['rebase', '--abort'], this.at.folder, this.env);
			await this.git(['checkout', '-q', '-f', this.at.branch]);
			return { end: 'conflicts', pending: true };
		}
		const tree = (await this.git(['rev-parse', 'HEAD^{tree}'])).trim();
		await this.git(['checkout', '-q', this.at.branch]);
		const message = catchUpCommitMessage(base, merged);
		const commit = await this.git(['commit-tree', tree, '-p', before, '-p', base, '-m', message]);
		await this.git(['reset', '-q', '--hard', commit.trim()]);
		return { end: 'merged', pending: false };
	}

	async baseMerge(): Promise<BaseMerge> {
		if (!(await this.behindBase())) return 'none';
		const base = this.at.base;
		const tip = (await this.git(['rev-parse', `${base}^{commit}`])).trim();
		// a branch with no commit of its own is moved to the base: a merge commit would make it look as if it held work
		if (await this.isAncestor('HEAD', base)) {
			await this.git(['merge', '-q', '--ff-only', base]);
			return 'merged';
		}
		const merged = await run(
			'git',
			['merge', '--no-commit', '--no-ff', base],
			this.at.folder,
			this.env
		);
		if (merged.missing) throw new GitFailure('git is not on the PATH.');
		if (!merged.ok) {
			const out = await this.git(['diff', '--name-only', '--diff-filter=U']);
			// undone either way, so the head, the files and the merge state are as they were
			await run('git', ['merge', '--abort'], this.at.folder, this.env);
			if (out.split('\n').some((l) => l !== '')) return 'conflicts';
			// a merge that stopped on no file did not stop on conflicts: git refused it
			const why = firstLine(merged.err) || firstLine(merged.out);
			throw new GitFailure(`git merge failed in ${this.at.folder}: ${why}`);
		}
		await this.commit(baseMergeCommitMessage(base, tip));
		return 'merged';
	}

	async commitConflictFix(round: number, summary: string, session: string): Promise<boolean> {
		if ((await this.mergeHead()) === null) return false;
		await this.git(['add', '-A']);
		const message = conflictFixCommitMessage(round, this.at.base, summary, session);
		await this.commit(message);
		return true;
	}

	async conflictFixes(): Promise<number> {
		const out = await this.git([
			'log',
			`--format=%(trailers:key=${CONFLICTS_TRAILER},valueonly)`,
			`${this.at.base}..HEAD`
		]);
		return out.split('\n').filter((l) => l.trim() !== '').length;
	}

	async baseCommits(limit: number): Promise<{ text: string; truncated: boolean }> {
		const text = await this.git(['log', '--stat', '--format=%h %s%n%n%b', `HEAD..${this.at.base}`]);
		return text.length > limit
			? { text: text.slice(0, limit), truncated: true }
			: { text, truncated: false };
	}

	async behindBase(): Promise<boolean> {
		return (await this.git(['rev-list', '--count', `HEAD..${this.at.base}`])).trim() !== '0';
	}

	async baseCommit(): Promise<string> {
		const merging = await this.mergeHead();
		return merging ?? (await this.git(['merge-base', 'HEAD', this.at.base])).trim();
	}

	// The paths a git command that takes `-z` lists: without it git writes a path with a character outside ASCII between quotes, with escapes, which matches no file's name.
	private async paths(command: string, ...args: readonly string[]): Promise<string[]> {
		const out = await this.git([command, '-z', ...args], FILE_LIST);
		return out.split('\0').filter((path) => path !== '');
	}

	async branchFiles(): Promise<string[]> {
		const committed = await this.paths('diff', '--name-only', `${this.at.base}...HEAD`);
		// against HEAD, a pending merge would list every file it brings in from the base
		const now = await this.filesSince((await this.mergeHead()) ?? 'HEAD');
		return [...new Set([...committed, ...now])].sort();
	}

	async branchEdits(): Promise<string[]> {
		const range = `${this.at.base}...HEAD`;
		const edits = await this.paths(
			'diff',
			'--name-only',
			'--no-renames',
			'--diff-filter=MDT',
			range
		);
		return [...new Set(edits)].sort();
	}

	async changed(): Promise<string[]> {
		return this.filesSince('HEAD');
	}

	async filesSince(before: string): Promise<string[]> {
		const tracked = await this.paths('diff', '--name-only', before);
		const untracked = await this.paths('ls-files', '--others', '--exclude-standard');
		return [...new Set([...tracked, ...untracked])].sort();
	}

	// The prefixes and quoting are set here, so a person's diff.noprefix or core.quotePath does not change what is parsed; renames are a delete and an add, so a renamed guarded file still counts.
	async branchChanges(): Promise<BranchChanges> {
		const range = `${this.at.base}...HEAD`;
		const quiet = [
			'-c',
			'core.quotePath=false',
			'diff',
			'--no-color',
			'--no-ext-diff',
			'--no-renames'
		];
		const raw = await this.git([...quiet, '--raw', '-z', '--no-abbrev', range], FILE_LIST);
		const diff = await this.git(
			[...quiet, '-U0', '--src-prefix=a/', '--dst-prefix=b/', range],
			FILE_LIST
		);
		// `range` starts at the commit the branch was cut from, so a file copied from the base since is in it; this diff is with the base's own head.
		const apart = await this.git([...quiet, '--name-only', '-z', this.at.base, 'HEAD'], FILE_LIST);
		const differs = new Set(apart.split('\0'));
		return {
			changed: rawDiffFiles(raw).filter((c) => differs.has(c.file)),
			added: addedLinesOf(diff).filter((l) => differs.has(l.file))
		};
	}

	// Each path is taken literally, so a name with `*` or `:` is one file; only those files are staged, so nothing else in the folder rides along.
	async undoFiles(files: readonly string[]): Promise<string | null> {
		if (files.length === 0) return null;
		const base = await this.baseCommit();
		for (const file of files) {
			const onBase = await run(
				'git',
				['cat-file', '-e', `${base}:${file}`],
				this.at.folder,
				this.env
			);
			await this.git(
				onBase.ok
					? ['--literal-pathspecs', 'checkout', base, '--', file]
					: ['--literal-pathspecs', 'rm', '-q', '--ignore-unmatch', '--', file]
			);
		}
		const staged = (
			await this.git(
				[
					'-c',
					'core.quotePath=false',
					'--literal-pathspecs',
					'diff',
					'--cached',
					'--name-only',
					'-z',
					'--',
					...files
				],
				FILE_LIST
			)
		)
			.split('\0')
			.filter((f) => f !== '');
		if (staged.length === 0) return null;
		await this.git([
			'--literal-pathspecs',
			'commit',
			'-q',
			'--no-verify',
			'-m',
			undoCommitMessage(files),
			'--',
			...staged
		]);
		return (await this.git(['rev-parse', '--short', 'HEAD'])).trim();
	}
}

// A file under `root`, or null when it is missing, unreadable, or a link leads out of `root`: a Step's prompt file is the repo's, not the machine's.
export function readInside(root: string, path: string): string | null {
	try {
		const base = realpathSync(root);
		const real = realpathSync(resolve(base, path));
		return real.startsWith(base + sep) ? readFileSync(real, 'utf8') : null;
	} catch {
		return null;
	}
}

function inRoot(root: string, args: readonly string[], env: Env) {
	return run('git', ['-C', root, ...args], root, env);
}

const hasRef = async (root: string, ref: string, env: Env) =>
	(await inRoot(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], env)).ok;

// Whether the head of the local branch `branch` is on the remote, as git last fetched or pushed it: the remote branch holds it. A branch with no local head has nothing unpushed, so it is pushed when the remote has the branch at all. Nothing is fetched.
export async function branchPushed(root: string, branch: string, env: Env): Promise<boolean> {
	const remote = `refs/remotes/origin/${branch}`;
	if (!(await hasRef(root, remote, env))) return false;
	const local = `refs/heads/${branch}`;
	if (!(await hasRef(root, local, env))) return true;
	return (await inRoot(root, ['merge-base', '--is-ancestor', local, remote], env)).ok;
}

// The head of the local branch `branch`, when it holds a commit that `base`, as git last fetched it from the remote, does not; undefined with no such commit, and when either branch is not there. Nothing is fetched.
export async function branchHead(
	root: string,
	branch: string,
	base: string,
	env: Env
): Promise<string | undefined> {
	const local = `refs/heads/${branch}`;
	const ahead = await inRoot(
		root,
		['rev-list', '--count', `refs/remotes/origin/${base}..${local}`],
		env
	);
	if (!ahead.ok || Number(ahead.out) === 0) return undefined;
	const head = await inRoot(root, ['rev-parse', '--verify', '--quiet', `${local}^{commit}`], env);
	return head.ok ? head.out.trim() : undefined;
}

// Reuses the worktree a run before left, else the pushed branch; a worktree a stopped run left dirty is cleaned. One that keeps a Session the usage limit cut off (`cutNote`) is left as it stands, the remote branch not taken in either, so the work that Session left waits for it to go on; the next open after it takes the remote in.
export const openWorktree: OpenWorktree = async (root, worktrees, branch, baseBranch, env, say) => {
	const must = async (args: readonly string[]) => {
		const got = await inRoot(root, args, env);
		if (got.missing) throw new GitFailure('git is not on the PATH.');
		if (!got.ok) throw new GitFailure(`git ${args[0] ?? ''} failed: ${firstLine(got.err)}`);
	};
	await must(['fetch', '-q', 'origin', baseBranch]);
	// the branch a run before pushed, which may not be there yet
	await inRoot(
		root,
		['fetch', '-q', 'origin', `refs/heads/${branch}:refs/remotes/origin/${branch}`],
		env
	);
	const base = `origin/${baseBranch}`;
	const folder = folderFor(worktrees, branch);
	const tree = new GitWorktree({ branch, folder, base }, env);
	// a folder git no longer knows, such as one whose worktree was removed while a Build wrote into it, holds what a person may need: it is moved aside whole, and the worktree made again
	if (existsSync(folder) && !(await isWorktree(folder, env))) {
		const target = setAside(worktrees, folder);
		say?.(`${folder} was no git worktree, so it is set aside as ${target}, and made again`);
	}
	if (existsSync(folder) && (await tree.cutNote()) !== null) return tree;
	if (existsSync(folder)) {
		await tree.git(['reset', '-q', '--hard']);
		await tree.git(['clean', '-q', '-fd']);
	} else {
		await must(['worktree', 'prune']);
		if (await hasRef(root, `refs/heads/${branch}`, env)) {
			await must(['worktree', 'add', '-q', folder, branch]);
		} else if (await hasRef(root, `refs/remotes/origin/${branch}`, env)) {
			await must(['worktree', 'add', '-q', '--no-track', '-b', branch, folder, `origin/${branch}`]);
		} else {
			await must(['worktree', 'add', '-q', '--no-track', '-b', branch, folder, base]);
		}
	}
	// what a person pushed to the branch since, such as a fix to its check, so the next push is not rejected;
	// a branch with commits on both sides takes the remote's in by a merge, and one that clashes stays as it is, and its push says so
	if (!(await tree.toRemote())) await tree.mergeRemote();
	return tree;
};

// A worktree at the base branch on no branch of its own, for work whose changes are never kept, such as an Exploration.
export interface Scratch {
	readonly folder: string;
	// the ref it was made at, such as origin/main
	readonly base: string;
	// removes the worktree and everything in it; safe to call twice
	remove(): Promise<void>;
}

// Makes a Scratch at `folder`, at what origin's `baseBranch` holds now; one a run that died left there is removed first.
export type OpenScratch = (
	root: string,
	folder: string,
	baseBranch: string,
	env: Env
) => Promise<Scratch>;

export const openScratch: OpenScratch = async (root, folder, baseBranch, env) => {
	const must = async (args: readonly string[]) => {
		const got = await inRoot(root, args, env);
		if (got.missing) throw new GitFailure('git is not on the PATH.');
		if (!got.ok) throw new GitFailure(`git ${args[0] ?? ''} failed: ${firstLine(got.err)}`);
	};
	// --force, as what ran in it may have left files git ignores or does not know
	const remove = async () => {
		if (existsSync(folder)) await inRoot(root, ['worktree', 'remove', '--force', folder], env);
		rmSync(folder, { recursive: true, force: true });
		await inRoot(root, ['worktree', 'prune'], env);
	};
	await must(['fetch', '-q', 'origin', baseBranch]);
	await remove();
	const base = `origin/${baseBranch}`;
	try {
		await must(['worktree', 'add', '-q', '--detach', folder, base]);
	} catch (fault) {
		// an add that fails late, as on a full disk or a red post-checkout hook, leaves a worktree nobody has the handle of
		await remove();
		throw fault;
	}
	return { folder, base, remove };
};

// One commit in the Scratch at `folder` of its change to `file` alone, for work whose one commit is pushed and whose worktree is not kept, such as a save of Repo settings (docs/adr/0067). It is on no branch: the push names one.
export async function commitScratch(
	folder: string,
	file: string,
	message: string,
	env: Env
): Promise<void> {
	const args = ['--literal-pathspecs', 'commit', '-q', '--no-verify', '-m', message, '--', file];
	const got = await run('git', args, folder, env);
	if (got.missing) throw new GitFailure('git is not on the PATH.');
	if (!got.ok) throw new GitFailure(`git commit failed: ${firstLine(got.err)}`);
}

// The base worktree's folder under the worktrees: a branch's folder never starts with a dot, so no Feature's is the same.
export const BASE_WORKTREE = '.base';

// The worktree a Base run checks a base commit in, and a Proof run runs a Ticket's tests in: one per repo, beside the Feature worktrees, with the setup marker a Feature worktree has.
export type BaseWorktree = Pick<Worktree, 'setupStatus' | 'markSetUp'> & {
	readonly at: { readonly folder: string };
	// Copies each of `files`, by its path from the root, from the worktree at `from` to the same path here; the ones copied, as a file `from` lacks, or one that is not a plain file, is left out.
	copyIn(from: string, files: readonly string[]): Promise<string[]>;
	// Leaves the worktree as its commit has it: each file copied in removed or put back, and what a run left cleaned away, the ignored folders setup left kept.
	putBack(): Promise<void>;
};

// Opens the base worktree detached at `commit`, which the repo already holds: reused, reset and cleaned when a Base run before left it, and the ignored folders setup left are kept.
export type OpenBaseWorktree = (
	root: string,
	worktrees: string,
	commit: string,
	env: Env
) => Promise<BaseWorktree>;

export const openBaseWorktree: OpenBaseWorktree = async (root, worktrees, commit, env) => {
	const folder = join(worktrees, BASE_WORKTREE);
	const tree = new GitWorktree({ branch: commit, folder, base: commit }, env);
	const clean = async () => {
		await tree.git(['reset', '-q', '--hard']);
		await tree.git(['clean', '-q', '-fd']);
	};
	if (existsSync(folder)) {
		await tree.git(['checkout', '-q', '--force', '--detach', commit]);
		await clean();
	} else {
		const pruned = await inRoot(root, ['worktree', 'prune'], env);
		if (pruned.missing) throw new GitFailure('git is not on the PATH.');
		const got = await inRoot(root, ['worktree', 'add', '-q', '--detach', folder, commit], env);
		if (!got.ok) throw new GitFailure(`git worktree failed: ${firstLine(got.err)}`);
	}
	// the files copied in that the commit did not have here, which `git clean` leaves when they are ignored
	const added = new Set<string>();
	return {
		at: tree.at,
		setupStatus: () => tree.setupStatus(),
		markSetUp: () => tree.markSetUp(),
		copyIn(from, files) {
			const copied: string[] = [];
			for (const file of files) {
				const source = join(from, file);
				const target = join(folder, file);
				// a link could lead out of the Feature's worktree, so only a plain file is copied
				if (!existsSync(source) || !lstatSync(source).isFile()) continue;
				if (!existsSync(target)) added.add(file);
				mkdirSync(dirname(target), { recursive: true });
				copyFileSync(source, target);
				copied.push(file);
			}
			return Promise.resolve(copied);
		},
		async putBack() {
			for (const file of added) rmSync(join(folder, file), { force: true });
			added.clear();
			await clean();
		}
	};
};

// The branch origin's HEAD points at, such as main, or null when origin names none.
export async function defaultBranch(root: string, env: Env): Promise<string | null> {
	const got = await inRoot(root, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], env);
	return got.ok ? got.out.trim().replace(/^origin\//, '') || null : null;
}

// How git signs a commit here: a locked signing key fails every commit of the run.
export async function signing(root: string, env: Env): Promise<'signs' | 'unsigned' | 'fails'> {
	const sign = await inRoot(root, ['config', '--bool', 'commit.gpgsign'], env);
	if (sign.out.trim() !== 'true') return 'unsigned';
	const probe = ['commit-tree', '-S', '-p', 'HEAD', '-m', 'nightjar preflight', 'HEAD^{tree}'];
	return (await inRoot(root, probe, env)).ok ? 'signs' : 'fails';
}

// What the setup marker holds; `inputs` is null for a marker an older run wrote.
interface SetupMarker {
	readonly left: readonly string[];
	readonly inputs: string | null;
}

function readMarker(text: string): SetupMarker {
	try {
		const got: unknown = JSON.parse(text);
		if (typeof got === 'object' && got !== null && 'left' in got && 'inputs' in got) {
			const { left, inputs } = got;
			if (
				Array.isArray(left) &&
				left.every((d) => typeof d === 'string') &&
				typeof inputs === 'string'
			) {
				return { left, inputs };
			}
		}
	} catch {
		// an older marker: one folder a line
	}
	return { left: text.split('\n').filter((l) => l !== ''), inputs: null };
}
