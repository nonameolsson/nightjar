// A small GitHub in memory behind a stand-in for `gh api`, answering as GitHub's REST API does.
import type { PushProtection } from '../code-host.js';
import type { Run } from '../git.js';
import type { GhRunner } from './api.js';
import { APP_PERMISSIONS } from './app-manifest.js';
import { failed, ok, readCall, type GhCall } from './fake-gh.js';

export interface NewIssue {
	readonly title: string;
	readonly body: string | null;
	readonly state: 'open' | 'closed';
	// why it was closed; a closed issue made with none was closed as completed
	readonly stateReason?: 'completed' | 'not_planned';
	readonly labels: readonly string[];
	readonly assignees: readonly string[];
	// who opened it: the signed-in person when left out, and null for an account since deleted
	readonly author?: string | null;
	// the title of its milestone
	readonly milestone?: string;
}

interface PullHead {
	readonly head: string;
	readonly base: string;
	readonly draft: boolean;
}

// One of a repo's issue statuses. Setting one whose category is `completed`, `not_planned` or `duplicate` closes the issue, as on GitHub.
interface PlanningStatus {
	readonly id: number;
	readonly name: string;
	readonly category: 'backlog' | 'planned' | 'started' | 'completed' | 'not_planned' | 'duplicate';
}

// Whether setting `status` closes the issue.
function closes(status: PlanningStatus): boolean {
	return (
		status.category === 'completed' ||
		status.category === 'not_planned' ||
		status.category === 'duplicate'
	);
}

// What GitHub gives a repo that has issue statuses on.
const DEFAULT_STATUSES: readonly PlanningStatus[] = [
	{ id: 101, name: 'Backlog', category: 'backlog' },
	{ id: 102, name: 'Todo', category: 'planned' },
	{ id: 103, name: 'In progress', category: 'started' },
	{ id: 104, name: 'In review', category: 'started' },
	{ id: 105, name: 'Done', category: 'completed' },
	{ id: 106, name: 'Not planned', category: 'not_planned' },
	{ id: 107, name: 'Duplicate', category: 'duplicate' }
];

// An issue of one of the owner's repos this fake holds: its repo's fake and its number.
interface IssueRef {
	readonly fake: FakeGitHub;
	readonly number: number;
}

// An issue as a spec reads it back: its text, state, labels and assignees, its sub-issues, each with the repo it lives in, and the issues of its own repo that block it.
export interface SeenIssue {
	readonly title: string;
	readonly body: string;
	readonly state: 'open' | 'closed';
	readonly labels: readonly string[];
	readonly assignees: readonly string[];
	readonly subIssues: readonly { readonly repo: string; readonly number: number }[];
	readonly blockedBy: readonly number[];
}

// On GitHub a pull request is an issue too, numbered with the issues.
interface Issue extends NewIssue {
	readonly number: number;
	// the name of its issue status, once one was set; else GitHub's own: Backlog while open, Done once closed
	readonly status?: string;
	// a sub-issue may live in another repo of the owner
	readonly subIssues: readonly IssueRef[];
	readonly blockedBy: readonly number[];
	readonly pull?: PullHead;
}

export interface ShownPull extends PullHead {
	readonly title: string;
	readonly body: string;
}

interface IssueComment {
	readonly id: number;
	readonly login: string;
	readonly body: string;
	readonly createdAt: string;
}

// A check run on a commit, as an app reports it.
export interface NewCheckRun {
	readonly name: string;
	// queued, in_progress or completed; completed by default
	readonly status?: string;
	// set once completed: success, failure, timed_out, cancelled, skipped and others
	readonly conclusion?: string | null;
	// the slug of the app that reports it, github-actions by default; null for a check no app made
	readonly app?: string | null;
	readonly output?: {
		readonly title?: string;
		readonly summary?: string;
		readonly text?: string;
	};
	// what it marks on lines of files; none by default, and 'unreadable' has GitHub refuse to list them
	readonly annotations?: readonly NewAnnotation[] | 'unreadable';
}

// An annotation of a check run, on the lines `startLine` to `line`; GitHub shows it at the last one.
export interface NewAnnotation {
	readonly path: string;
	readonly line: number;
	readonly startLine?: number;
	readonly title?: string;
	readonly message: string;
}

// A GitHub Actions job, reported as a check run whose id is the job's id.
export interface NewJob {
	readonly workflow: string;
	readonly name: string;
	readonly status?: string;
	readonly conclusion?: string | null;
	readonly steps: readonly { readonly name: string; readonly conclusion: string | null }[];
	// its whole log, each line stamped with its time as GitHub does; null once it has expired
	readonly log: string | null;
}

interface CheckRun extends NewCheckRun {
	readonly id: number;
	readonly commit: string;
	readonly completedAt: string;
}

// A commit status, the latest of its context.
export interface CommitStatus {
	readonly context: string;
	// error, failure, pending or success
	readonly state: string;
	readonly description?: string | null;
}

// A comment on a line of a pull request's diff; a reply names the comment it answers.
interface LineComment {
	readonly id: number;
	readonly pull: number;
	readonly login: string;
	readonly body: string;
	readonly createdAt: string;
	readonly path: string;
	// null once the head commit no longer has the line
	readonly line: number | null;
	readonly inReplyTo?: number;
	// the review it came in
	readonly review?: number;
}

// A file of a pull request's diff: the lines of its new side that its hunks hold, `from` to `to`.
export interface DiffedFile {
	readonly path: string;
	readonly hunks: readonly { readonly from: number; readonly to: number }[];
}

// A line thread as a person sees it on the pull request.
export interface LineThread {
	// the id of the comment that started it
	readonly id: number;
	readonly path: string;
	readonly line: number | null;
	// the comment that started it, then each reply, oldest first
	readonly comments: readonly { readonly login: string; readonly body: string }[];
	readonly resolved: boolean;
}

// A hunk as GitHub's patch shows it: a line kept, a line removed, then the lines added up to `to`, so the old side's count differs from the new side's.
function hunkPatch(from: number, to: number): string {
	const added = Array.from({ length: to - from }, (_, i) => `+added line ${String(from + 1 + i)}`);
	return [
		`@@ -${String(from)},2 +${String(from)},${String(to - from + 1)} @@ function f() {`,
		` kept line ${String(from)}`,
		'-removed line',
		...added
	].join('\n');
}

const patchOf = (file: DiffedFile) =>
	`${file.hunks.map((h) => hunkPatch(h.from, h.to)).join('\n')}\n\\ No newline at end of file`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

interface Review {
	readonly id: number;
	readonly pull: number;
	readonly login: string;
	readonly body: string | null;
	readonly state: string;
	readonly submittedAt: string;
}

// A commit a push brought, dated when GitHub first saw it.
interface PushedCommit {
	readonly sha: string;
	readonly message: string;
	readonly date: string;
}

const NOT_FOUND = failed('gh: Not Found (HTTP 404)');

const INVALID = (why: string) => failed(`gh: Validation Failed: ${why} (HTTP 422)`);

// GitHub's GraphQL id of a pull request, which its GraphQL mutations take, apart from its number.
const nodeId = (number: number) => `PR_kwDO${String(number)}`;

// GitHub's GraphQL id of a line thread, here named by the comment that started it.
const threadNodeId = (first: number) => `PRRT_kwDO${String(first)}`;

// A comment's or review's author as GraphQL gives it, which names a Bot without the `[bot]` REST gives it.
const graphAuthor = (login: string) =>
	login.endsWith('[bot]')
		? { __typename: 'Bot', login: login.slice(0, -'[bot]'.length) }
		: { __typename: 'User', login };

// GitHub's own paging: thirty to a page unless per_page says otherwise.
function page<T>(list: readonly T[], query: URLSearchParams): T[] {
	const size = Number(query.get('per_page') ?? 30);
	const at = Number(query.get('page') ?? 1);
	return list.slice((at - 1) * size, at * size);
}

// The commit a pull request's head branch points at, as far as the fake has one.
const headSha = (number: number) => `${String(number).padStart(8, '0')}${'ab'.repeat(16)}`;

// The commit merging pull request `number` made on its base.
const mergeSha = (number: number) => `${String(number).padStart(8, '0')}${'cd'.repeat(16)}`;

// What GitHub shows as the merge commit of a pull request not merged: the one a trial merge made.
const trialSha = (number: number) => `${String(number).padStart(8, '0')}${'ee'.repeat(16)}`;

// The tip of a release branch as the fake has it: its newest commit, else a stand-in named by its length.
const tipOf = (name: string, commits: readonly PushedCommit[]) =>
	commits[0]?.sha ?? `${String(name.length).padStart(8, '0')}${'aa'.repeat(16)}`;

function renderCheck(run: CheckRun) {
	const status = run.status ?? 'completed';
	return {
		id: run.id,
		name: run.name,
		head_sha: run.commit,
		status,
		conclusion: status === 'completed' ? (run.conclusion ?? null) : null,
		completed_at: status === 'completed' ? run.completedAt : null,
		app: run.app === null ? null : { slug: run.app ?? 'github-actions' },
		output: { title: null, summary: null, text: null, ...run.output }
	};
}

// An integer field, as `gh api -F` sends one; `-f` would send it as a string, which GitHub refuses.
function integerField(call: GhCall, name: string): number | null {
	for (let i = 0; i < call.args.length - 1; i += 1) {
		const field = call.args[i + 1] ?? '';
		if (call.args[i] === '-F' && field.startsWith(`${name}=`)) {
			const value = field.slice(name.length + 1);
			return /^\d+$/.test(value) ? Number(value) : null;
		}
	}
	return null;
}

export class FakeGitHub {
	private readonly issues = new Map<number, Issue>();
	private readonly comments = new Map<number, IssueComment[]>();
	private readonly permissions = new Map<string, string>();
	private signedCommits = false;
	private readonly lineComments: LineComment[] = [];
	private readonly reviews: Review[] = [];
	private readonly checkRuns: CheckRun[] = [];
	// one count for every kind of comment, so no two ids are alike
	private lastId = 0;
	private lastMinute = 0;
	// when each issue was last changed: made, labelled, commented on, given a sub-issue
	private readonly updated = new Map<number, string>();
	private lastUpdate = 0;
	private readonly repoLabels = new Set<string>();
	// the files committed to the default branch, by path
	private readonly committed = new Map<string, string>();
	// whether the owner is an organization, as against a user
	private organization = false;
	private archived = false;
	// whether the repo is private (`makePrivate`)
	private hidden = false;
	// the commit each branch points at, as pushed
	private readonly heads = new Map<string, string>();
	// the commits each branch holds that its base lacks, oldest first, as pushed
	private readonly branchCommits = new Map<string, PushedCommit[]>();
	// by commit
	private readonly statuses = new Map<string, CommitStatus[]>();
	// by id, the id of its check run
	private readonly jobs = new Map<number, NewJob>();
	// the `mergeable` of each pull request GitHub has worked out; true when not set, null while it works
	private readonly mergeable = new Map<number, boolean | null>();
	// the pull requests whose head branch is on a fork, which GitHub names by the fork's repo
	private readonly forked = new Set<number>();
	// the pull requests a person merged, each with when, ISO
	private readonly merged = new Map<number, string>();
	// the branches cut for a release, by name: the merge commits each was cut holding, and its commits newest first
	private readonly releases = new Map<
		string,
		{ readonly holds: ReadonlySet<string>; readonly commits: PushedCommit[] }
	>();
	// the login that opened each pull request the fake's own call opened; the signed-in person for any other
	private readonly pullAuthors = new Map<number, string>();
	// the logins asked to review each pull request, in order
	private readonly reviewers = new Map<number, string[]>();
	// the diff of each pull request; none until a spec sets one
	private readonly diffs = new Map<number, readonly DiffedFile[]>();
	// the line threads resolved, by the id of the comment that started each
	private readonly resolved = new Set<number>();
	// each thread resolved, in order, by the id of the comment that started it
	readonly resolutions: number[] = [];
	// how many line threads GraphQL lists to a page; GitHub takes up to a hundred
	threadsPage = 100;
	// the numeric id GitHub gives the signed-in user
	readonly personId = 583231;
	private signedOut = false;
	private labelsRefused = false;
	private glanceRefused = false;
	// what the repo's settings show of push protection; `unknown` leaves the security settings out, as GitHub does for a token that may not administer the repo
	private protection: PushProtection = 'unknown';
	// the repo's issue statuses; null for a repo that has none, which answers `planning-statuses` with a 404
	private planning: readonly PlanningStatus[] | null = DEFAULT_STATUSES;
	// the labels put on each issue after it was opened, in order, each with the login that put it on: what GitHub's events show. A label an issue was opened with has no event.
	private readonly labelEvents = new Map<number, { label: string; login: string }[]>();
	// every call gh was asked, in order
	readonly calls: GhCall[] = [];
	// the Nightjar App's bot a call carrying an installation token writes as; null, such a call writes as the person
	private bot: string | null = null;
	// what an installation token may do, by permission: what `nightjar app` asks for
	private permits: Readonly<Record<string, string>> = APP_PERMISSIONS;

	constructor(
		readonly repo: string,
		// the login gh is signed in as
		readonly person: string
	) {}

	// From now on a call that carries an installation token comments, reviews, replies and edits as `bot`, a Nightjar App's (docs/adr/0051).
	asApp(bot: string): void {
		this.bot = bot;
	}

	// From now on an installation token may do `permissions` alone, as an App made with fewer.
	permitApp(permissions: Readonly<Record<string, string>>): void {
		this.permits = permissions;
	}

	// What GitHub refuses an installation token, whatever the repo; undefined for a call it answers as a person's.
	private refusedToApp(call: GhCall): Run | undefined {
		if (call.token === undefined || call.method !== 'GET') return undefined;
		// the lists of the signed-in user's own, which an App has none of
		if (call.path === 'issues') return NOT_FOUND;
		const needs = [
			{ path: /^repos\/[^/]+\/[^/]+\/(commits\/[^/]+\/check-runs|check-runs\/.+)$/, of: 'checks' },
			{ path: /^repos\/[^/]+\/[^/]+\/commits\/[^/]+\/status$/, of: 'statuses' },
			{ path: /^repos\/[^/]+\/[^/]+\/actions\//, of: 'actions' }
		].find(({ path }) => path.test(call.path));
		const refused =
			call.path === 'user' ||
			call.path === 'user/repos' ||
			(needs !== undefined && this.permits[needs.of] === undefined);
		return refused ? failed('gh: Resource not accessible by integration (HTTP 403)') : undefined;
	}

	// `GET /installation/repositories`: every repo of the owner, private ones too, as the App is installed on them all; a person's token is refused it.
	private installed(call: GhCall): Run {
		if (call.token === undefined) {
			return failed('gh: You must authenticate with an installation access token (HTTP 403)');
		}
		const ownerOf = (repo: string) => repo.split('/')[0]?.toLowerCase();
		const all = [this, ...this.siblings.values()]
			.filter((fake) => ownerOf(fake.repo) === ownerOf(this.repo))
			.map((fake) => ({
				full_name: fake.repo,
				archived: fake.archived,
				has_issues: true,
				open_issues_count: [...fake.issues.values()].filter((i) => i.state === 'open').length
			}));
		return ok({ total_count: all.length, repositories: page(all, call.query) });
	}

	// the login call `call` writes as
	private author(call: Pick<GhCall, 'token'>): string {
		return call.token !== undefined && this.bot !== null ? this.bot : this.person;
	}

	// Opens an issue and gives back its number.
	issue(issue: NewIssue): number {
		const number = this.issues.size + 1;
		this.issues.set(number, { ...issue, number, subIssues: [], blockedBy: [] });
		this.updated.set(number, this.createdAt(number));
		return number;
	}

	// A person, `login`, puts `label` on issue `number`, as GitHub's events show.
	labeled(number: number, label: string, login: string): void {
		const issue = this.get(number);
		if (!issue.labels.includes(label))
			this.change(number, (i) => ({ labels: [...i.labels, label] }));
		this.labelEvents.set(number, [...(this.labelEvents.get(number) ?? []), { label, login }]);
	}

	// a time later than every issue's making and every change before, one minute on from the last
	private touch(number: number): void {
		this.lastUpdate += 1;
		this.updated.set(number, new Date(Date.UTC(2026, 10, 1, 0, this.lastUpdate)).toISOString());
	}

	// Issue `child` of the repo `from` holds (this one by default, or another repo of the owner) becomes the last sub-issue of `parent`.
	addSubIssue(parent: number, child: number, from: FakeGitHub = this): void {
		this.change(parent, (i) => ({ subIssues: [...i.subIssues, { fake: from, number: child }] }));
	}

	// Issue `number` as a spec reads it back.
	seen(number: number): SeenIssue {
		const issue = this.get(number);
		return {
			title: issue.title,
			body: issue.body ?? '',
			state: issue.state,
			labels: [...issue.labels],
			assignees: [...issue.assignees],
			subIssues: issue.subIssues.map((r) => ({ repo: r.fake.repo, number: r.number })),
			blockedBy: [...issue.blockedBy]
		};
	}

	// A person rewrites the body of issue `number`.
	setBody(number: number, body: string): void {
		this.change(number, () => ({ body }));
	}

	// The numbers of the issues this repo holds, in the order they were made.
	numbers(): number[] {
		return [...this.issues.keys()];
	}

	// GitHub's own id of issue `number`, which its sub-issue and dependency calls take, apart from its number; unique across the owner's repos.
	private databaseId(number: number): number {
		return this.idBase + number * 7;
	}

	// this repo and every other repo of the owner the fake holds
	private family(): FakeGitHub[] {
		const root = this.root ?? this;
		return [root, ...root.siblings.values()];
	}

	block(blocked: number, by: number): void {
		this.change(blocked, (i) => ({ blockedBy: [...i.blockedBy, by] }));
	}

	say(number: number, login: string, body: string): IssueComment {
		const at = new Date(Date.UTC(2026, 9, 30, 9, this.commentCount())).toISOString();
		const comment = { id: this.nextId(), login, body, createdAt: at };
		this.comments.set(number, [...(this.comments.get(number) ?? []), comment]);
		this.touch(number);
		return comment;
	}

	// A comment on a line of the diff of pull request `pull`; `line` null is a line the head commit lost. Gives its id.
	lineComment(
		pull: number,
		comment: { login: string; body: string; path: string; line: number | null }
	): number {
		this.pullAt(pull);
		const id = this.nextId();
		this.lineComments.push({ ...comment, id, pull, createdAt: this.stamp() });
		this.touch(pull);
		return id;
	}

	// A reply in the thread of line comment `answered`. Gives its id.
	replyTo(answered: number, login: string, body: string): number {
		const first = this.lineCommentAt(answered);
		if (first === undefined) {
			throw new Error(`the fake GitHub has no line comment ${String(answered)}`);
		}
		// GitHub puts a reply made on its own in a review of its own, with no body
		const review = this.review(first.pull, { login, body: '' });
		const id = this.nextId();
		this.lineComments.push({
			id,
			pull: first.pull,
			login,
			body,
			createdAt: this.stamp(),
			path: first.path,
			line: first.line,
			inReplyTo: first.inReplyTo ?? first.id,
			review
		});
		this.touch(first.pull);
		return id;
	}

	// Pull request `number`'s diff becomes `files`.
	files(number: number, files: readonly DiffedFile[]): void {
		this.pullAt(number);
		this.diffs.set(number, files);
	}

	// A person resolves the line thread that holds comment `comment`, the one that starts it or a reply, as the button on the pull request does; Nightjar's own resolutions are listed in `resolutions` and a person's are not.
	resolve(comment: number): void {
		this.resolved.add(this.threadStart(comment));
	}

	// A person reopens a resolved line thread, by any comment in it.
	reopen(comment: number): void {
		this.resolved.delete(this.threadStart(comment));
	}

	// The id of the comment that starts the thread of line comment `comment`.
	private threadStart(comment: number): number {
		const found = this.lineCommentAt(comment);
		if (found === undefined) {
			throw new Error(`the fake GitHub has no line comment ${String(comment)}`);
		}
		return found.inReplyTo ?? found.id;
	}

	// The line threads on pull request `number`, oldest first.
	lineThreads(number: number): LineThread[] {
		const on = this.lineComments.filter((c) => c.pull === number);
		return on
			.filter((c) => c.inReplyTo === undefined)
			.map((first) => ({
				id: first.id,
				path: first.path,
				line: first.line,
				comments: [first, ...on.filter((c) => c.inReplyTo === first.id)].map((c) => ({
					login: c.login,
					body: c.body
				})),
				resolved: this.resolved.has(first.id)
			}));
	}

	// The reviews of pull request `number` that a person sees as reviews, oldest first: submitted, with top text.
	postedReviews(number: number): { url: string; body: string }[] {
		return this.reviews
			.filter((r) => r.pull === number && r.state !== 'PENDING' && (r.body ?? '') !== '')
			.map((r) => ({ url: this.reviewUrl(r), body: r.body ?? '' }));
	}

	// A review of pull request `pull`; its body may be empty, as an approval's is. Gives its id.
	review(pull: number, review: { login: string; body: string | null; state?: string }): number {
		this.pullAt(pull);
		const id = this.nextId();
		this.reviews.push({
			id,
			pull,
			login: review.login,
			body: review.body,
			state: review.state ?? 'COMMENTED',
			submittedAt: this.stamp()
		});
		this.touch(pull);
		return id;
	}

	// An app reports a check run on `commit`, or on the head commit of pull request number `commit`. Gives its id.
	checkRun(commit: string | number, run: NewCheckRun): number {
		const on = typeof commit === 'number' ? this.shaOf(commit) : commit;
		const id = this.nextId();
		this.checkRuns.push({ ...run, id, commit: on, completedAt: this.stamp() });
		return id;
	}

	// The bodies of the replies in the thread of line comment `answered`, oldest first.
	thread(answered: number): string[] {
		return this.lineComments.filter((c) => c.inReplyTo === answered).map((c) => c.body);
	}

	private nextId(): number {
		this.lastId += 1;
		return this.lastId;
	}

	// a time later than every comment `say` dates, one minute on from the last
	private stamp(): string {
		this.lastMinute += 1;
		return new Date(Date.UTC(2026, 9, 31, 0, this.lastMinute)).toISOString();
	}

	private lineCommentAt(id: number): LineComment | undefined {
		return this.lineComments.find((c) => c.id === id);
	}

	// Makes the repo's branch rules require signed commits on every branch.
	requireSignedCommits(): void {
		this.signedCommits = true;
	}

	// Makes `login` a collaborator with `permission` (read, write, maintain, admin).
	grant(login: string, permission: string): void {
		this.permissions.set(login, permission);
	}

	// What GitHub says of `mergeable` on pull request `number`: false for a conflict with its base, null while it has not worked it out.
	setMergeable(number: number, mergeable: boolean | null): void {
		this.mergeable.set(number, mergeable);
	}

	// Pull request `number` as GitHub shows it.
	pullAt(number: number): ShownPull {
		const issue = this.issues.get(number);
		if (issue?.pull === undefined) {
			throw new Error(`the fake GitHub has no pull request #${String(number)}`);
		}
		return { ...issue.pull, title: issue.title, body: issue.body ?? '' };
	}

	// The names of the labels on issue or pull request `number`, in the order they were put on.
	labelsOf(number: number): string[] {
		const issue = this.issues.get(number);
		if (issue === undefined) throw new Error(`the fake GitHub has no issue #${String(number)}`);
		return [...issue.labels];
	}

	// The logins asked to review pull request `number`, in the order they were asked.
	reviewersOf(number: number): string[] {
		return [...(this.reviewers.get(number) ?? [])];
	}

	// The bodies of the comments on issue or pull request `number`, oldest first.
	said(number: number): string[] {
		return (this.comments.get(number) ?? []).map((c) => c.body);
	}

	// `branch` now points at `commit`, as a push to it leaves it; `commits` are those the branch holds that its base lacks, oldest first, and one GitHub has not seen yet is dated now.
	pushed(
		branch: string,
		commit: string,
		commits: readonly { readonly sha: string; readonly message: string }[] = []
	): void {
		this.heads.set(branch, commit);
		const known = new Map((this.branchCommits.get(branch) ?? []).map((c) => [c.sha, c]));
		this.branchCommits.set(
			branch,
			commits.map((c) => known.get(c.sha) ?? { ...c, date: this.stamp() })
		);
		// as GitHub has it, a push moves the updated_at of each pull request of the branch
		for (const issue of this.issues.values()) {
			if (issue.pull?.head === branch) this.touch(issue.number);
		}
	}

	// The head commits the base branch has moved past, which `compare/<base>...<commit>` puts behind; a push moves the branch to a commit that is not.
	private readonly behindHeads = new Set<string>();

	// The base branch gains a commit pull request `number`'s head lacks.
	fallBehind(number: number): void {
		this.behindHeads.add(this.shaOf(number));
	}

	// The commit pull request `number`'s head branch points at.
	headOf(number: number): string {
		return this.heads.get(this.pullAt(number).head) ?? '';
	}

	// The commit pull request `number` is at: the one its head branch was pushed to, else a stand-in.
	private shaOf(number: number): string {
		return this.heads.get(this.pullAt(number).head) ?? headSha(number);
	}

	// GitHub Actions runs a job on `commit`; gives back its id.
	actionsJob(commit: string, job: NewJob): number {
		const id = this.checkRun(commit, {
			name: job.name,
			status: job.status ?? 'completed',
			conclusion: job.conclusion ?? null,
			app: 'github-actions'
		});
		this.jobs.set(id, job);
		return id;
	}

	// A commit status on `commit`, in place of the one of its context.
	commitStatus(commit: string, status: CommitStatus): void {
		const others = (this.statuses.get(commit) ?? []).filter((s) => s.context !== status.context);
		this.statuses.set(commit, [...others, status]);
	}

	// No check run and no commit status on `commit`.
	clearChecks(commit: string): void {
		const kept = this.checkRuns.filter((r) => r.commit !== commit);
		this.checkRuns.splice(0, this.checkRuns.length, ...kept);
		this.statuses.delete(commit);
	}

	// A person marks pull request `number` ready for review.
	markReady(number: number): void {
		const pull = this.pullAt(number);
		this.change(number, () => ({
			pull: { head: pull.head, base: pull.base, draft: false }
		}));
	}

	// Pull request `number` comes from a fork of the repo.
	fork(number: number): void {
		this.forked.add(number);
	}

	// A person closes issue or pull request `number`, as completed unless they rule it out.
	close(number: number, reason: 'completed' | 'not_planned' = 'completed'): void {
		this.change(number, () => ({ state: 'closed', stateReason: reason }));
	}

	// Why issue `number` was closed, as GitHub's `state_reason` says; undefined while it is open.
	closedAs(number: number): 'completed' | 'not_planned' | undefined {
		const issue = this.get(number);
		return issue.state === 'closed' ? (issue.stateReason ?? 'completed') : undefined;
	}

	// A person merges pull request `number` at `at`, ISO, which closes it; by default at the fake's latest minute, which this does not move on.
	merge(number: number, at?: string): void {
		this.change(number, () => ({ state: 'closed' }));
		this.merged.set(
			number,
			at ?? new Date(Date.UTC(2026, 9, 31, 0, this.lastMinute)).toISOString()
		);
	}

	// The commit merging pull request `number` made on its base, once merged.
	mergeCommitOf(number: number): string {
		return mergeSha(number);
	}

	// A branch `name` (`release/1.2`) is cut from the base as it stands: it holds the merge commit of every pull request merged so far, and of none merged later.
	cutBranch(name: string): void {
		const holds = new Set([...this.merged.keys()].map(mergeSha));
		this.releases.set(name, { holds, commits: [] });
	}

	// A commit with `message` lands on branch `name`, which was cut already, as the newest of its commits.
	commitOnto(name: string, message: string): void {
		const branch = this.releases.get(name);
		if (branch === undefined) throw new Error(`the fake has no branch ${name}`);
		const sha = `${String(this.nextId()).padStart(8, '0')}${'ef'.repeat(16)}`;
		branch.commits.unshift({ sha, message, date: this.stamp() });
	}

	// The change of merged pull request `number` is cherry-picked onto branch `name`, which makes a commit of its own; `git cherry-pick -x` adds the line naming the merge commit, and a pick without it leaves none.
	cherryPick(name: string, number: number, withLine = true): void {
		const line = withLine ? `\n\n(cherry picked from commit ${mergeSha(number)})` : '';
		this.commitOnto(name, `Change of #${String(number)}${line}`);
	}

	// A label the repo has, as one a team made itself.
	addRepoLabel(name: string): void {
		this.repoLabels.add(name);
	}

	// The names of the labels the repo has.
	repoLabelNames(): string[] {
		return [...this.repoLabels];
	}

	// The repo has `text` committed as `path` on its default branch, as a team's factory.json is.
	commitFile(path: string, text: string): void {
		this.committed.set(path, text);
	}

	// The owner of this repo is an organization, which lists its repos under `orgs/`; by default it is a user.
	ownedByOrganization(): void {
		this.organization = true;
	}

	// The repo is archived, so it takes no label and a listing of the owner's repos marks it.
	archive(): void {
		this.archived = true;
	}

	// The repo is private, so `users/<owner>/repos`, which lists only public repos, leaves it out; the organization's listing and the signed-in person's own hold it.
	makePrivate(): void {
		this.hidden = true;
	}

	// The repo's issue statuses become `names`, in order; Done, Not planned and Duplicate close the issue they are set on. With none (null) the repo has no issue statuses, and `planning-statuses` answers 404.
	setIssueStatuses(names: readonly string[] | null): void {
		this.planning =
			names === null
				? null
				: names.map((name, i): PlanningStatus => {
						const known = DEFAULT_STATUSES.find((s) => s.name === name);
						return { id: 200 + i, name, category: known?.category ?? 'started' };
					});
	}

	// The name of the issue status of issue `number`: the one it was given, else GitHub's own (Backlog while open, Done once closed); undefined when the repo has no issue statuses.
	statusOf(number: number): string | undefined {
		return this.shownStatus(this.get(number))?.name;
	}

	private shownStatus(issue: Issue): PlanningStatus | undefined {
		if (this.planning === null) return undefined;
		const named = (name: string) => this.planning?.find((s) => s.name === name);
		if (issue.state === 'closed') {
			const closing = issue.status === undefined ? undefined : named(issue.status);
			const closed = closing !== undefined && closes(closing);
			const reason = issue.stateReason === 'not_planned' ? 'Not planned' : 'Done';
			return closed ? closing : named(reason);
		}
		return issue.status === undefined ? named('Backlog') : named(issue.status);
	}

	// Setting a status of a closing category (completed, not_planned, duplicate) closes the issue, and one of another category reopens a closed one.
	private setStatus(issue: Issue, asked: string): Run {
		// GitHub takes the status's name, not its id
		const status = this.planning?.find((s) => s.name === asked);
		if (status === undefined) return INVALID('status is not the name of an issue status');
		const closing = closes(status);
		this.change(issue.number, () => ({
			status: status.name,
			state: closing ? 'closed' : 'open',
			...(closing
				? { stateReason: status.category === 'completed' ? 'completed' : 'not_planned' }
				: {})
		}));
		return ok(this.render(this.get(issue.number)));
	}

	// From now on every call fails as gh does when it is not signed in.
	signOut(): void {
		this.signedOut = true;
	}

	// The person signs gh in again.
	signIn(): void {
		this.signedOut = false;
	}

	// From now on the repo refuses new labels, as a token without the right to write them does.
	refuseLabels(): void {
		this.labelsRefused = true;
	}

	// The repo's settings show secret scanning's push protection as on (`yes`), off (`no`), or not at all (`unknown`).
	setPushProtection(state: PushProtection): void {
		this.protection = state;
	}

	// GitHub refuses the GraphQL glance at the open pull requests, as a token without GraphQL would.
	refuseGlance(): void {
		this.glanceRefused = true;
	}

	// the other repos of the owner this fake holds, by their full name in lower case
	private readonly siblings = new Map<string, FakeGitHub>();
	// the fake whose `other` made this one; null for the first
	private root: FakeGitHub | null = null;
	// where this repo's issues' own ids start, so no two repos give one id
	private idBase = 4_000_000;

	// Every call that changed GitHub, in order: a GraphQL query reads though it is a POST, and a mutation writes.
	writes(): GhCall[] {
		return this.calls.filter(
			(c) =>
				c.method !== 'GET' && !(c.path === 'graphql' && /^\s*query\b/.test(String(c.fields.query)))
		);
	}

	// Another repo, `owner/name`, beside this one on the same GitHub, signed in as the same person: a call on it reaches its own fake, which this one's `gh` answers too, and the list of the person's issues across repos (`GET issues`), the owner's issue search and a sub-issue across repos reach its issues. Made once; asked again, the same one is given.
	other(repo: string): FakeGitHub {
		const key = repo.toLowerCase();
		let found = this.siblings.get(key);
		if (found === undefined) {
			found = new FakeGitHub(repo, this.person);
			found.root = this;
			found.idBase = 4_000_000 + 1_000_000 * (this.siblings.size + 1);
			this.siblings.set(key, found);
		}
		return found;
	}

	readonly gh: GhRunner = (args, env) => {
		const token = env?.GH_TOKEN;
		const call = token === undefined ? readCall(args) : { ...readCall(args), token };
		this.calls.push(call);
		return Promise.resolve(this.route(call));
	};

	// A call on another repo goes to that repo's fake; the list across repos reads them all.
	private route(call: GhCall): Run {
		if (!this.signedOut) {
			const refused = this.refusedToApp(call);
			if (refused !== undefined) return refused;
			if (call.method === 'GET' && call.path === 'installation/repositories') {
				return this.installed(call);
			}
		}
		const named = /^repos\/([^/]+\/[^/]+)(?:\/|$)/.exec(call.path)?.[1];
		const graphqlRepo =
			call.path === 'graphql' &&
			typeof call.fields.owner === 'string' &&
			typeof call.fields.name === 'string'
				? `${call.fields.owner}/${call.fields.name}`
				: undefined;
		const sibling = this.siblings.get((named ?? graphqlRepo ?? '').toLowerCase());
		if (sibling !== undefined)
			return this.signedOut ? sibling.signedOutRun() : sibling.answer(call);
		if (call.method === 'GET' && call.path === 'issues' && !this.signedOut) {
			return ok(this.acrossRepos(call.query));
		}
		return this.answer(call);
	}

	private signedOutRun(): Run {
		return failed('To get started with GitHub CLI, please run:  gh auth login');
	}

	// `GET /issues`: the open issues of every repo assigned to the signed-in person (`filter=assigned`, the default), with the labels named, sorted by when made or last updated, newest first by default, a page at a time.
	private acrossRepos(query: URLSearchParams) {
		const filter = query.get('filter') ?? 'assigned';
		const state = query.get('state') ?? 'open';
		const labels = (query.get('labels') ?? '').split(',').filter((l) => l !== '');
		const sort = query.get('sort') === 'updated' ? 'updated' : 'created';
		const found = [this, ...this.siblings.values()].flatMap((fake) =>
			[...fake.issues.values()]
				.filter(
					(i) =>
						(filter !== 'assigned' || i.assignees.includes(this.person)) &&
						(state === 'all' || i.state === state) &&
						labels.every((l) => i.labels.includes(l))
				)
				.map((i) => ({
					at: sort === 'updated' ? fake.updatedAt(i.number) : fake.createdAt(i.number),
					shown: fake.render(i)
				}))
		);
		found.sort((a, b) => a.at.localeCompare(b.at));
		if (query.get('direction') !== 'asc') found.reverse();
		return page(found, query).map((f) => f.shown);
	}

	private answer(call: GhCall): Run {
		const { method, path } = call;
		const repo = `repos/${this.repo}`;
		if (this.signedOut) {
			return failed('To get started with GitHub CLI, please run:  gh auth login');
		}
		if (method === 'GET' && path === 'user') {
			return ok({ login: this.person, id: this.personId });
		}
		if (method === 'GET' && path === repo) {
			const status = this.protection === 'yes' ? 'enabled' : 'disabled';
			return ok({
				name: this.repo.split('/').at(-1),
				full_name: this.repo,
				archived: this.archived,
				...(this.protection === 'unknown'
					? {}
					: { security_and_analysis: { secret_scanning_push_protection: { status } } })
			});
		}
		if (method === 'GET' && path.startsWith(`${repo}/rules/branches/`)) {
			return ok(this.signedCommits ? [{ type: 'required_signatures' }] : []);
		}
		if (method === 'POST' && path === 'graphql') return this.graphql(call);
		const account = this.accountRoute(call);
		if (account !== undefined) return account;
		if (method === 'POST' && path === `${repo}/labels`) return this.createLabel(call);
		if (method === 'GET' && path === `${repo}/labels`) {
			return ok(
				page(
					[...this.repoLabels].map((name) => ({ name })),
					call.query
				)
			);
		}
		const file = new RegExp(`^${repo}/contents/(.+)$`).exec(path);
		if (method === 'GET' && file) {
			const text = this.committed.get(file[1] ?? '');
			return text === undefined
				? NOT_FOUND
				: ok({ content: Buffer.from(text).toString('base64'), encoding: 'base64' });
		}
		const named = new RegExp(`^${repo}/labels/([^/]+)$`).exec(path);
		if (method === 'GET' && named) {
			return this.repoLabels.has(decodeURIComponent(named[1] ?? '')) ? ok({}) : NOT_FOUND;
		}
		if (method === 'GET' && path === `${repo}/planning-statuses`) {
			return this.planning === null ? NOT_FOUND : ok(this.planning);
		}
		const branches = this.branchRoute(call);
		if (branches !== undefined) return branches;
		if (method === 'GET' && path === `${repo}/issues`) return ok(this.list(call.query));
		if (method === 'GET' && path === 'search/issues') return this.search(call.query);
		if (method === 'POST' && path === `${repo}/issues`) return this.openIssue(call);
		if (method === 'GET' && path === `${repo}/pulls`) return ok(this.pulls(call.query));
		if (method === 'POST' && path === `${repo}/pulls`) return this.openPull(call);
		const checked = new RegExp(`^${repo}/commits/([^/]+)/(check-runs|status)$`).exec(path);
		if (method === 'GET' && checked) {
			return this.renderChecks(checked[1] ?? '', checked[2] ?? '', call.query);
		}
		const annotated = new RegExp(`^${repo}/check-runs/(\\d+)/annotations$`).exec(path);
		if (method === 'GET' && annotated) {
			return this.renderAnnotations(Number(annotated[1]), call.query);
		}
		const job = new RegExp(`^${repo}/actions/jobs/(\\d+)(/logs)?$`).exec(path);
		if (method === 'GET' && job) return this.renderJob(Number(job[1]), job[2] !== undefined);
		const commitsOf = new RegExp(`^${repo}/pulls/(\\d+)/commits$`).exec(path);
		if (method === 'GET' && commitsOf) return this.renderCommits(Number(commitsOf[1]), call.query);
		const reviewed = this.reviewRoute(call);
		if (reviewed !== undefined) return reviewed;
		const pullNumber = new RegExp(`^${repo}/pulls/(\\d+)$`).exec(path);
		const pull = pullNumber ? this.issues.get(Number(pullNumber[1])) : undefined;
		if (pull?.pull !== undefined && method === 'GET') return ok(this.renderPull(pull));
		if (pull?.pull !== undefined && method === 'PATCH') {
			const body = call.fields.body;
			if (typeof body === 'string') this.change(pull.number, () => ({ body }));
			return ok(this.renderPull(this.get(pull.number)));
		}
		const asked = new RegExp(`^${repo}/collaborators/([^/]+)/permission$`).exec(path);
		if (method === 'GET' && asked) {
			return ok({ permission: this.permissions.get(decodeURIComponent(asked[1] ?? '')) ?? 'none' });
		}
		const edited = new RegExp(`^${repo}/issues/comments/(\\d+)$`).exec(path);
		if (method === 'PATCH' && edited !== null) return this.editComment(Number(edited[1]), call);
		const feedback = this.feedbackRoute(call);
		if (feedback !== undefined) return feedback;
		const issue = this.issueAt(path, repo);
		if (issue === undefined) return NOT_FOUND;
		const rest = path.slice(`${repo}/issues/${String(issue.number)}`.length);
		if (method === 'GET' && rest === '') return ok(this.render(issue));
		if (method === 'GET' && rest === '/sub_issues') {
			return ok(issue.subIssues.flatMap((r) => r.fake.renderRef(r.number)));
		}
		if (method === 'GET' && rest === '/dependencies/blocked_by') {
			return ok(this.renderAll(issue.blockedBy));
		}
		if (method === 'POST' && rest === '/sub_issues') return this.adopt(issue, call);
		if (method === 'POST' && rest === '/dependencies/blocked_by') return this.blockBy(issue, call);
		if (method === 'GET' && rest === '/comments') {
			const listed = page(this.comments.get(issue.number) ?? [], call.query);
			return ok(listed.map((c) => this.renderComment(c, issue.number)));
		}
		if (method === 'GET' && rest === '/events') {
			const events = (this.labelEvents.get(issue.number) ?? []).map((e) => ({
				event: 'labeled',
				actor: { login: e.login },
				label: { name: e.label }
			}));
			return ok(page(events, call.query));
		}
		if (method === 'POST' && rest === '/comments') {
			return ok(
				this.renderComment(
					this.say(issue.number, this.author(call), String(call.fields.body)),
					issue.number
				)
			);
		}
		if (method === 'PATCH' && rest === '') return this.edit(issue, call);
		if (method === 'POST' && rest === '/labels') return this.label(issue, call);
		if (method === 'POST' && rest === '/assignees') return this.assign(issue, call);
		const label = /^\/labels\/([^/]+)$/.exec(rest);
		if (method === 'DELETE' && label)
			return this.unlabel(issue, decodeURIComponent(label[1] ?? ''));
		return NOT_FOUND;
	}

	// The release branches as GitHub lists them: `git/matching-refs/heads/<prefix>` names those by prefix, `compare/<commit>...<branch>` says whether the branch is ahead of the commit (it holds it) or has diverged from it, and `commits?sha=<branch>` lists its commits, newest first, each with its whole message.
	private branchRoute({ method, path, query }: GhCall): Run | undefined {
		if (method !== 'GET') return undefined;
		const repo = `repos/${this.repo}`;
		const matching = new RegExp(`^${repo}/git/matching-refs/(.+)$`).exec(path);
		if (matching !== null) {
			const prefix = decodeURIComponent(matching[1] ?? '').replace(/^heads\//, '');
			const names = [...this.releases.keys()].filter((n) => n.startsWith(prefix));
			return ok(
				page(
					names.map((n) => ({
						ref: `refs/heads/${n}`,
						object: { sha: tipOf(n, this.releases.get(n)?.commits ?? []) }
					})),
					query
				)
			);
		}
		// a pull request's head against its base branch: behind when the base has moved past it
		const againstBase = new RegExp(`^${repo}/compare/([^.]+)\\.\\.\\.([0-9a-f]{40})$`).exec(path);
		if (againstBase !== null && !/^[0-9a-f]{40}$/.test(againstBase[1] ?? '')) {
			const behind = this.behindHeads.has(againstBase[2] ?? '');
			return ok({ status: behind ? 'diverged' : 'ahead', ahead_by: 1, behind_by: behind ? 1 : 0 });
		}
		const compared = new RegExp(`^${repo}/compare/([0-9a-f]+)\\.\\.\\.(.+)$`).exec(path);
		if (compared !== null) {
			const branch = this.releases.get(decodeURIComponent(compared[2] ?? ''));
			const base = compared[1] ?? '';
			if (branch === undefined) return NOT_FOUND;
			const holds = branch.holds.has(base) || branch.commits.some((c) => c.sha === base);
			return ok({
				status: holds ? (branch.commits.length === 0 ? 'identical' : 'ahead') : 'diverged'
			});
		}
		if (path === `${repo}/commits`) {
			const branch = this.releases.get(query.get('sha') ?? '');
			if (branch === undefined) return NOT_FOUND;
			return ok(
				page(branch.commits, query).map((c) => {
					const who = { name: 'Test', email: 'test@example.com', date: c.date };
					return { sha: c.sha, commit: { message: c.message, author: who, committer: who } };
				})
			);
		}
		return undefined;
	}

	// What GitHub says of the owner of this repo and of the repos it lists: `users/o` for the account, and the repos of it (this one and its siblings) under `orgs/o/repos` for an organization and `user/repos` for the signed-in person's own, private ones too, and under `users/o/repos`, for a user or an organization, the public ones alone.
	private accountRoute(call: GhCall): Run | undefined {
		if (call.method !== 'GET') return undefined;
		const owner = this.repo.split('/')[0] ?? '';
		const path = call.path.toLowerCase();
		const mine = owner.toLowerCase();
		if (path === `users/${mine}`) {
			return ok({ login: owner, type: this.organization ? 'Organization' : 'User' });
		}
		const publicOnly = path === `users/${mine}/repos`;
		const lists =
			path === `orgs/${mine}/repos`
				? this.organization
				: path === 'user/repos'
					? mine === this.person.toLowerCase()
					: publicOnly;
		if (!lists) return path.endsWith('/repos') ? NOT_FOUND : undefined;
		const all = [this, ...this.siblings.values()]
			.filter((fake) => !(publicOnly && fake.hidden))
			.map((fake) => ({ full_name: fake.repo, archived: fake.archived }));
		return ok(page(all, call.query));
	}

	// GitHub answers 422 for a name the repo has, in the body as well as on stderr.
	private createLabel(call: GhCall): Run {
		const name = call.fields.name;
		if (typeof name !== 'string' || name === '') return INVALID('name is missing');
		if (this.repoLabels.has(name)) {
			return {
				...failed('gh: Validation Failed (HTTP 422)'),
				out: '{"message":"Validation Failed","errors":[{"code":"already_exists"}]}'
			};
		}
		if (this.labelsRefused) {
			return failed('gh: Resource not accessible by integration (HTTP 403)');
		}
		this.repoLabels.add(name);
		return ok({ name });
	}

	private openIssue(call: GhCall): Run {
		const title = call.fields.title;
		const body = call.fields.body;
		if (typeof title !== 'string' || title.trim() === '') return INVALID('title is missing');
		const number = this.issue({
			title,
			body: typeof body === 'string' ? body : null,
			state: 'open',
			labels: [],
			assignees: []
		});
		return ok(this.render(this.get(number)));
	}

	// The issue of this repo whose id `field` names, as GitHub takes it.
	private byId(call: GhCall, field: string): Issue | undefined {
		const id = integerField(call, field);
		return [...this.issues.values()].find((i) => this.databaseId(i.number) === id);
	}

	// The issue of any repo of the owner whose id `field` names.
	private byIdAcross(call: GhCall, field: string): IssueRef | undefined {
		for (const fake of this.family()) {
			const found = fake.byId(call, field);
			if (found !== undefined) return { fake, number: found.number };
		}
		return undefined;
	}

	// the issue that holds `child` as a sub-issue, in any repo of the owner
	private parentOf(child: IssueRef): IssueRef | undefined {
		for (const fake of this.family()) {
			for (const issue of fake.issues.values()) {
				if (issue.subIssues.some((r) => r.fake === child.fake && r.number === child.number)) {
					return { fake, number: issue.number };
				}
			}
		}
		return undefined;
	}

	// GitHub gives a sub-issue one parent, which may live in another repo of the same owner, and puts it last among the parent's; it holds 100 sub-issues under one parent at most.
	private adopt(parent: Issue, call: GhCall): Run {
		const child = this.byIdAcross(call, 'sub_issue_id');
		if (child === undefined) return INVALID('sub_issue_id is not the id of an issue');
		if (this.parentOf(child) !== undefined) return INVALID('the issue already has a parent');
		if (parent.subIssues.length >= 100) return INVALID('the parent has 100 sub-issues already');
		this.addSubIssue(parent.number, child.number, child.fake);
		return ok(this.render(this.get(parent.number)));
	}

	private blockBy(blocked: Issue, call: GhCall): Run {
		const blocker = this.byId(call, 'issue_id');
		if (blocker === undefined) return INVALID('issue_id is not the id of an issue');
		if (!blocked.blockedBy.includes(blocker.number)) this.block(blocked.number, blocker.number);
		return ok(this.render(blocker));
	}

	// GitHub refuses a second open pull request for one head branch.
	private openPull(call: GhCall): Run {
		const field = (name: string) => {
			const value = call.fields[name];
			return typeof value === 'string' ? value : '';
		};
		const head = field('head');
		const taken = [...this.issues.values()].some(
			(i) => i.state === 'open' && i.pull?.head === head
		);
		if (taken) return failed(`gh: A pull request already exists for ${head}. (HTTP 422)`);
		const number = this.issue({
			title: field('title'),
			body: field('body'),
			state: 'open',
			labels: [],
			assignees: []
		});
		const pull = { head, base: field('base'), draft: field('draft') === 'true' };
		this.change(number, () => ({ pull }));
		this.pullAuthors.set(number, this.author(call));
		return ok(this.renderPull(this.get(number)));
	}

	// GitHub's filters: state open by default, head as owner:branch, by creation or, with sort=updated, by last change, newest first unless asked otherwise.
	private pulls(query: URLSearchParams) {
		const state = query.get('state') ?? 'open';
		const head = query.get('head');
		const owner = this.repo.split('/')[0] ?? '';
		const found = [...this.issues.values()].filter(
			(i) =>
				i.pull !== undefined &&
				(state === 'all' || i.state === state) &&
				(head === null || head === `${owner}:${i.pull.head}`)
		);
		if (query.get('sort') === 'updated') {
			found.sort(
				(a, b) =>
					this.updatedAt(a.number).localeCompare(this.updatedAt(b.number)) || a.number - b.number
			);
		}
		if (query.get('direction') !== 'asc') found.reverse();
		// as GitHub has it, the list leaves `mergeable` out; only a single pull request says it
		return page(found, query).map((i) => {
			const { mergeable: _single, ...listed } = this.renderPull(i);
			return listed;
		});
	}

	// GraphQL as far as Nightjar asks: marking a draft pull request ready for review by its node id, listing a pull request's line threads, resolving one, and reading many issues at once (src/github/many.ts).
	private graphql(call: GhCall): Run {
		const query = call.fields.query;
		if (
			typeof query === 'string' &&
			(query.includes('fragment F on Issue') || query.includes('fragment P on PullRequest'))
		) {
			return this.renderMany(query);
		}
		if (typeof query === 'string' && query.includes('statusCheckRollup')) {
			return this.glance();
		}
		if (typeof query === 'string' && query.includes('resolveReviewThread')) {
			return this.resolveThread(call);
		}
		if (typeof query === 'string' && query.includes('reviewThreads')) {
			return this.renderThreads(call);
		}
		if (typeof query !== 'string' || !query.includes('markPullRequestReadyForReview')) {
			return failed('gh: the fake GitHub knows no such GraphQL query');
		}
		const pull = [...this.issues.values()].find(
			(i) => i.pull !== undefined && nodeId(i.number) === call.fields.id
		);
		if (pull?.pull === undefined) {
			return failed(
				`gh: Could not resolve to a node with the global id of '${String(call.fields.id)}'.`
			);
		}
		// a cautious stand-in: Nightjar reads the pull request first, and never asks of one out of draft
		if (!pull.pull.draft) return failed('gh: Pull request is not a draft');
		this.markReady(pull.number);
		return ok({ data: { markPullRequestReadyForReview: { pullRequest: { isDraft: false } } } });
	}

	// Each issue (or pull request) the query names by alias, under its repo's alias, with only the fields its fragment asks for, as GitHub answers. An issue there is none of (a pull request too, and for a pull request, an issue) is null with an error, and gh then fails though it prints the answer.
	private renderMany(query: string): Run {
		const pulls = query.includes('fragment P on PullRequest');
		const fragment = query.slice(query.indexOf('fragment '));
		const asks = (field: string) => new RegExp(`\\b${field}\\b`).test(fragment);
		const repos = [...query.matchAll(/(r\d+): repository\(owner: ("[^"]*"), name: ("[^"]*")\)/g)];
		const data: Record<string, Record<string, unknown> | null> = {};
		const errors: string[] = [];
		for (const [at, repo] of repos.entries()) {
			const [, alias = '', owner = '""', name = '""'] = repo;
			const full = `${String(JSON.parse(owner))}/${String(JSON.parse(name))}`;
			const fake = this.family().find((f) => f.repo.toLowerCase() === full.toLowerCase());
			const end = repos[at + 1]?.index ?? query.indexOf('fragment ');
			const inRepo: Record<string, unknown> = {};
			for (const [, n = ''] of query
				.slice(repo.index, end)
				.matchAll(/[ip]\d+: (?:issue|pullRequest)\(number: (\d+)\)/g)) {
				const issue = fake?.issues.get(Number(n));
				const alias = `${pulls ? 'p' : 'i'}${n}`;
				if (fake === undefined || issue === undefined || (issue.pull !== undefined) !== pulls) {
					inRepo[alias] = null;
					errors.push(
						`Could not resolve to ${pulls ? 'a PullRequest' : 'an Issue'} with the number of ${n}.`
					);
				} else {
					inRepo[alias] = pulls ? fake.renderPullNode(issue, asks) : fake.renderNode(issue, asks);
				}
			}
			data[alias] = inRepo;
		}
		const answer = {
			data,
			...(errors.length === 0 ? {} : { errors: errors.map((message) => ({ message })) })
		};
		return errors.length === 0
			? ok(answer)
			: { ok: false, out: JSON.stringify(answer), err: `gh: ${errors[0] ?? ''}`, missing: false };
	}

	// A pull request as GraphQL gives it, each field only when `asks` says the query names it: its commits, reviews and comments, and as `head` its head commit with the roll-up of its check runs and commit statuses.
	private renderPullNode(issue: Issue, asks: (field: string) => boolean): Record<string, unknown> {
		const head = issue.pull?.head ?? '';
		const oid = this.shaOf(issue.number);
		const commits = this.branchCommits.get(head) ?? [];
		const reviews = this.reviews.filter((r) => r.pull === issue.number);
		const runs = this.checkRuns
			.filter((r) => r.commit === oid)
			.map((r) => {
				const status = r.status ?? 'completed';
				return {
					__typename: 'CheckRun',
					databaseId: r.id,
					name: r.name,
					status: status.toUpperCase(),
					conclusion: status === 'completed' ? (r.conclusion ?? 'neutral').toUpperCase() : null,
					title: r.output?.title ?? null,
					summary: r.output?.summary ?? null,
					checkSuite: { app: r.app === null ? null : { slug: r.app ?? 'github-actions' } }
				};
			});
		const statuses = (this.statuses.get(oid) ?? []).map((st) => ({
			__typename: 'StatusContext',
			context: st.context,
			state: st.state.toUpperCase(),
			description: st.description ?? null
		}));
		const contexts = [...runs, ...statuses];
		const all: Record<string, unknown> = {
			number: issue.number,
			commits: {
				totalCount: commits.length,
				nodes: commits.slice(0, 100).map((c) => ({
					commit: { oid: c.sha, message: c.message, committedDate: c.date, authoredDate: c.date }
				}))
			},
			reviews: {
				totalCount: reviews.length,
				nodes: reviews.slice(0, 100).map((r) => ({
					databaseId: r.id,
					state: r.state,
					body: r.body ?? '',
					submittedAt: r.submittedAt,
					authorAssociation: this.association(r.login),
					author: graphAuthor(r.login)
				}))
			},
			comments: {
				totalCount: (this.comments.get(issue.number) ?? []).length,
				nodes: (this.comments.get(issue.number) ?? [])
					.slice(0, 100)
					.map((c) => ({ body: c.body, author: graphAuthor(c.login) }))
			},
			head: {
				nodes: [
					{
						commit: {
							oid,
							statusCheckRollup:
								contexts.length === 0
									? null
									: { contexts: { totalCount: contexts.length, nodes: contexts.slice(0, 100) } }
						}
					}
				]
			}
		};
		return Object.fromEntries(Object.entries(all).filter(([field]) => asks(field)));
	}

	// An issue as GraphQL gives it, each field only when `asks` says the query names it.
	private renderNode(issue: Issue, asks: (field: string) => boolean): Record<string, unknown> {
		const state = (i: Issue) => i.state.toUpperCase();
		const repository = { nameWithOwner: this.repo };
		const parent = this.parentOf({ fake: this, number: issue.number });
		const all: Record<string, unknown> = {
			number: issue.number,
			title: issue.title,
			body: issue.body ?? '',
			state: state(issue),
			labels: { nodes: issue.labels.map((name) => ({ name })) },
			assignees: { nodes: issue.assignees.map((login) => ({ login })) },
			updatedAt: this.updatedAt(issue.number),
			milestone: issue.milestone === undefined ? null : { title: issue.milestone },
			parent:
				parent === undefined
					? null
					: { number: parent.number, repository: { nameWithOwner: parent.fake.repo } },
			subIssuesSummary: { total: issue.subIssues.length },
			issueDependenciesSummary: { totalBlockedBy: issue.blockedBy.length },
			comments: {
				totalCount: (this.comments.get(issue.number) ?? []).length,
				nodes: (this.comments.get(issue.number) ?? []).slice(0, 100).map((c) => ({
					body: c.body,
					createdAt: c.createdAt,
					authorAssociation: this.association(c.login),
					author: graphAuthor(c.login)
				}))
			},
			subIssues: {
				nodes: issue.subIssues.flatMap((r) => {
					const sub = r.fake.issues.get(r.number);
					return sub === undefined
						? []
						: [
								{
									number: sub.number,
									title: sub.title,
									body: sub.body ?? '',
									state: state(sub),
									updatedAt: r.fake.updatedAt(sub.number),
									subIssuesSummary: { total: sub.subIssues.length },
									repository: { nameWithOwner: r.fake.repo },
									issueDependenciesSummary: { totalBlockedBy: sub.blockedBy.length }
								}
							];
				})
			},
			blockedBy: {
				totalCount: issue.blockedBy.length,
				nodes: issue.blockedBy.slice(0, 100).flatMap((n) => {
					const by = this.issues.get(n);
					return by === undefined ? [] : [{ number: n, state: state(by), repository }];
				})
			}
		};
		return Object.fromEntries(Object.entries(all).filter(([field]) => asks(field)));
	}

	// A pull request's line threads, oldest first, `threadsPage` to a page, each with its first hundred comments; `number` must come as an integer, as `gh api -F` sends it.
	private renderThreads(call: GhCall): Run {
		const { owner, name, cursor } = call.fields;
		const number = integerField(call, 'number');
		if (`${String(owner)}/${String(name)}` !== this.repo) {
			return failed(
				`gh: Could not resolve to a Repository with the name '${String(owner)}/${String(name)}'.`
			);
		}
		if (number === null || this.issues.get(number)?.pull === undefined) {
			return failed(`gh: Could not resolve to a PullRequest with the number of ${String(number)}.`);
		}
		const all = this.lineThreads(number);
		// the ids of a thread's comments, oldest first, as lineThreads lists them
		const idsIn = (first: number) => [
			first,
			...this.lineComments
				.filter((c) => c.pull === number && c.inReplyTo === first)
				.map((c) => c.id)
		];
		const from = typeof cursor === 'string' ? Number(cursor) : 0;
		const listed = all.slice(from, from + this.threadsPage);
		const end = from + listed.length;
		return ok({
			data: {
				viewer: { login: this.person },
				repository: {
					pullRequest: {
						reviewThreads: {
							pageInfo: { hasNextPage: end < all.length, endCursor: String(end) },
							nodes: listed.map((t) => ({
								id: threadNodeId(t.id),
								isResolved: t.resolved,
								comments: {
									totalCount: t.comments.length,
									nodes: t.comments.slice(0, 100).map((c, i) => ({
										// a BigInt, which GitHub's GraphQL sends as a string
										fullDatabaseId: String(idsIn(t.id)[i]),
										author: { login: c.login },
										body: c.body
									}))
								}
							}))
						}
					}
				}
			}
		});
	}

	// Resolves a line thread by its node id, adding no comment to it.
	private resolveThread(call: GhCall): Run {
		const thread = this.lineComments.find(
			(c) => c.inReplyTo === undefined && threadNodeId(c.id) === call.fields.id
		);
		if (thread === undefined) {
			return failed(
				`gh: Could not resolve to a node with the global id of '${String(call.fields.id)}'.`
			);
		}
		this.resolved.add(thread.id);
		this.resolutions.push(thread.id);
		return ok({ data: { resolveReviewThread: { thread: { isResolved: true } } } });
	}

	private renderPull(issue: Issue) {
		const head = issue.pull?.head ?? '';
		return {
			number: issue.number,
			node_id: nodeId(issue.number),
			html_url: this.url(issue.number),
			title: issue.title,
			body: issue.body,
			state: issue.state,
			user: { login: this.pullAuthors.get(issue.number) ?? this.person },
			draft: issue.pull?.draft ?? false,
			merged: this.merged.has(issue.number),
			merged_at: this.merged.get(issue.number) ?? null,
			merge_commit_sha: this.merged.has(issue.number)
				? mergeSha(issue.number)
				: trialSha(issue.number),
			created_at: this.createdAt(issue.number),
			updated_at: this.updatedAt(issue.number),
			head: {
				ref: head,
				sha: this.shaOf(issue.number),
				repo: {
					full_name: this.forked.has(issue.number)
						? `fork/${this.repo.split('/').at(-1) ?? ''}`
						: this.repo
				}
			},
			base: { ref: issue.pull?.base ?? '' },
			mergeable: this.mergeable.has(issue.number) ? this.mergeable.get(issue.number) : true
		};
	}

	// The commits of a pull request's head branch, oldest first, each dated by its committer.
	private renderCommits(number: number, query: URLSearchParams): Run {
		const head = this.issues.get(number)?.pull?.head;
		if (head === undefined) return NOT_FOUND;
		const commits = page(this.branchCommits.get(head) ?? [], query);
		return ok(
			commits.map((c) => {
				const who = { name: 'Test', email: 'test@example.com', date: c.date };
				return { sha: c.sha, commit: { message: c.message, author: who, committer: who } };
			})
		);
	}

	// The glance: each open pull request's mergeable and the roll-up of its head commit's check runs and commit statuses.
	private glance(): Run {
		if (this.glanceRefused) return failed('gh: Resource not accessible by integration (HTTP 403)');
		const mergeable = (n: number) => {
			const known = this.mergeable.has(n) ? this.mergeable.get(n) : true;
			if (known === null || known === undefined) return 'UNKNOWN';
			return known ? 'MERGEABLE' : 'CONFLICTING';
		};
		const counts = (states: readonly string[]) =>
			[...new Set(states)].map((state) => ({
				state,
				count: states.filter((s) => s === state).length
			}));
		const rollup = (oid: string) => {
			const runs = this.checkRuns
				.filter((r) => r.commit === oid)
				.map((r) => {
					const status = r.status ?? 'completed';
					return (status === 'completed' ? (r.conclusion ?? 'neutral') : status).toUpperCase();
				});
			const statuses = (this.statuses.get(oid) ?? []).map((st) => st.state.toUpperCase());
			if (runs.length + statuses.length === 0) return null;
			const all = [...runs, ...statuses];
			const red = all.some((x) => ['FAILURE', 'ERROR', 'TIMED_OUT', 'CANCELLED'].includes(x));
			const going = all.some((x) => ['QUEUED', 'IN_PROGRESS', 'PENDING'].includes(x));
			return {
				state: red ? 'FAILURE' : going ? 'PENDING' : 'SUCCESS',
				contexts: {
					totalCount: all.length,
					checkRunCountsByState: counts(runs),
					statusContextCountsByState: counts(statuses)
				}
			};
		};
		const nodes = [...this.issues.values()]
			.filter((i) => i.pull !== undefined && i.state === 'open')
			.map((i) => {
				const oid = this.shaOf(i.number);
				return {
					number: i.number,
					mergeable: mergeable(i.number),
					commits: { nodes: [{ commit: { oid, statusCheckRollup: rollup(oid) } }] }
				};
			});
		return ok({ data: { repository: { pullRequests: { nodes } } } });
	}

	// The check runs on a commit, or its combined status: the latest status of each context.
	private renderChecks(commit: string, what: string, query: URLSearchParams): Run {
		if (what === 'status') {
			const statuses = this.statuses.get(commit) ?? [];
			return ok({ sha: commit, total_count: statuses.length, statuses });
		}
		const runs = this.checkRuns.filter((r) => r.commit === commit);
		return ok({ total_count: runs.length, check_runs: page(runs, query).map(renderCheck) });
	}

	// The annotations of a check run; an 'unreadable' one is refused as a token that may not read it is.
	private renderAnnotations(id: number, query: URLSearchParams): Run {
		const run = this.checkRuns.find((r) => r.id === id);
		if (run === undefined) return NOT_FOUND;
		const annotations = run.annotations ?? [];
		if (annotations === 'unreadable') {
			return failed('gh: Resource not accessible by integration (HTTP 403)');
		}
		return ok(
			page(annotations, query).map((a) => ({
				path: a.path,
				start_line: a.startLine ?? a.line,
				end_line: a.line,
				annotation_level: 'failure',
				title: a.title ?? null,
				message: a.message,
				raw_details: null
			}))
		);
	}

	// A job, or its log as plain text; GitHub answers 410 for a log that has expired.
	private renderJob(id: number, log: boolean): Run {
		const job = this.jobs.get(id);
		if (job === undefined) return NOT_FOUND;
		if (log) {
			return job.log === null
				? failed('gh: Gone (HTTP 410)')
				: { ok: true, out: job.log, err: '', missing: false };
		}
		return ok({
			id,
			name: job.name,
			workflow_name: job.workflow,
			status: job.status ?? 'completed',
			conclusion: job.conclusion ?? null,
			steps: job.steps.map((s, i) => ({ ...s, number: i + 1 }))
		});
	}

	private url(number: number): string {
		return `https://github.com/${this.repo}/pull/${String(number)}`;
	}

	private label(issue: Issue, call: GhCall): Run {
		const asked = call.fields['labels[]'];
		const added = (Array.isArray(asked) ? asked : []).filter((l) => !issue.labels.includes(l));
		const labels = [...issue.labels, ...added];
		this.change(issue.number, () => ({ labels }));
		this.labelEvents.set(issue.number, [
			...(this.labelEvents.get(issue.number) ?? []),
			...added.map((label) => ({ label, login: this.author(call) }))
		]);
		return ok(labels.map((name) => ({ name })));
	}

	// Closes or reopens an issue, rewrites its title and body, or sets its issue status; `state_reason` says why, and GitHub answers 422 for one it does not know. Any other field is not Nightjar's to change, so the fake fails on it.
	private edit(issue: Issue, call: GhCall): Run {
		const { state, state_reason: reason, title, body, status, ...rest } = call.fields;
		if (Object.keys(rest).length > 0) {
			throw new Error(
				`the fake GitHub edits only state, state_reason, title, body and status: ${Object.keys(rest).join()}`
			);
		}
		if (status !== undefined) {
			return typeof status === 'string'
				? this.setStatus(issue, status)
				: INVALID('status is not a string');
		}
		if (state === undefined && (title !== undefined || body !== undefined)) {
			if (typeof title !== 'string' || title.trim() === '') return INVALID('title is missing');
			if (typeof body !== 'string') return INVALID('body is missing');
			this.change(issue.number, () => ({ title, body }));
			return ok(this.render(this.get(issue.number)));
		}
		if (state !== 'open' && state !== 'closed') return INVALID('state is not open or closed');
		if (reason !== undefined && reason !== 'completed' && reason !== 'not_planned') {
			return INVALID('state_reason is not known');
		}
		this.change(issue.number, () => ({
			state,
			...(state === 'closed' ? { stateReason: reason ?? 'completed' } : {})
		}));
		return ok(this.render(this.get(issue.number)));
	}

	// GitHub assigns only the signed-in person and the repo's collaborators, and drops anyone else without a word.
	private assign(issue: Issue, call: GhCall): Run {
		const asked = call.fields['assignees[]'];
		const added = (Array.isArray(asked) ? asked : []).filter(
			(login) =>
				!issue.assignees.includes(login) &&
				(login === this.person || (this.permissions.get(login) ?? 'none') !== 'none')
		);
		this.change(issue.number, (i) => ({ assignees: [...i.assignees, ...added] }));
		return ok(this.render(this.get(issue.number)));
	}

	// GitHub answers 404 for a label the issue lacks.
	private unlabel(issue: Issue, name: string): Run {
		if (!issue.labels.includes(name)) {
			return {
				...failed('gh: Label does not exist (HTTP 404)'),
				out: '{"message":"Label does not exist"}'
			};
		}
		const labels = issue.labels.filter((l) => l !== name);
		this.change(issue.number, () => ({ labels }));
		return ok(labels.map((l) => ({ name: l })));
	}

	// GitHub lets the signed-in person, or the App, edit their own comment, which keeps when it was made.
	private editComment(id: number, call: GhCall): Run {
		const body = call.fields.body;
		if (typeof body !== 'string') return INVALID('body is missing');
		for (const [number, listed] of this.comments) {
			const at = listed.findIndex((c) => c.id === id);
			const found = listed[at];
			if (found === undefined) continue;
			if (found.login !== this.author(call)) {
				return failed('gh: Resource not accessible by integration (HTTP 403)');
			}
			const changed = { ...found, body };
			this.comments.set(number, listed.with(at, changed));
			this.touch(number);
			return ok(this.renderComment(changed, number));
		}
		return NOT_FOUND;
	}

	// The issue a path such as repos/o/r/issues/7/comments names.
	private issueAt(path: string, repo: string): Issue | undefined {
		if (!path.startsWith(`${repo}/`)) return undefined;
		const match = /^\/issues\/(\d+)(?:\/|$)/.exec(path.slice(repo.length));
		return match ? this.issues.get(Number(match[1])) : undefined;
	}

	// GitHub's filters: state open by default, every label named, the assignee, sorted by when made or last updated, newest first by default, a page at a time.
	private list(query: URLSearchParams) {
		const state = query.get('state') ?? 'open';
		const labels = (query.get('labels') ?? '').split(',').filter((l) => l !== '');
		const assignee = query.get('assignee');
		const found = [...this.issues.values()].filter(
			(i) =>
				(state === 'all' || i.state === state) &&
				labels.every((l) => i.labels.includes(l)) &&
				(assignee === null || i.assignees.includes(assignee))
		);
		if (query.get('sort') === 'updated') {
			found.sort(
				(a, b) =>
					this.updatedAt(a.number).localeCompare(this.updatedAt(b.number)) || a.number - b.number
			);
		}
		if (query.get('direction') !== 'asc') found.reverse();
		return page(found, query).map((i) => this.render(i));
	}

	private updatedAt(number: number): string {
		return this.updated.get(number) ?? this.createdAt(number);
	}

	// GitHub's issue search as far as Nightjar asks: this repo, or every repo of the owner (`user:o`, or `org:o` for an organization), issues, the body, optionally only the open ones, and quoted phrases that must all be in it; sorted by when made, newest first unless `order` is asc.
	private search(query: URLSearchParams): Run {
		const phrases: string[] = [];
		let openOnly = false;
		let across = false;
		const owner = (this.repo.split('/')[0] ?? '').toLowerCase();
		for (const term of (query.get('q') ?? '').match(/"[^"]*"|\S+/g) ?? []) {
			const lower = term.toLowerCase();
			if (term.startsWith('"')) phrases.push(term.slice(1, -1).toLowerCase());
			else if (term === 'is:open') openOnly = true;
			else if (lower === `user:${owner}` || (this.organization && lower === `org:${owner}`)) {
				across = true;
			} else if (![`repo:${this.repo}`, 'is:issue', 'in:body'].includes(term)) {
				return INVALID(`the fake GitHub search does not know ${term}`);
			}
		}
		const found = (across ? this.family() : [this]).flatMap((fake) =>
			[...fake.issues.values()]
				.filter((i) => {
					const body = (i.body ?? '').toLowerCase();
					return (
						i.pull === undefined &&
						(!openOnly || i.state === 'open') &&
						phrases.every((p) => body.includes(p))
					);
				})
				.map((i) => ({ at: fake.createdAt(i.number), shown: fake.render(i) }))
		);
		// stable, so issues made in one minute keep the order of their repos
		found.sort((a, b) => a.at.localeCompare(b.at));
		if (query.get('order') !== 'asc') found.reverse();
		const size = Number(query.get('per_page') ?? '30');
		const from = (Number(query.get('page') ?? '1') - 1) * size;
		return ok({
			total_count: found.length,
			incomplete_results: false,
			items: found.slice(from, from + size).map((f) => f.shown)
		});
	}

	// each issue is made a minute after the one before
	private createdAt(number: number): string {
		return new Date(Date.UTC(2026, 9, 30, 8, number)).toISOString();
	}

	private renderComment(comment: IssueComment, number: number) {
		return {
			id: comment.id,
			issue_url: `https://api.github.com/repos/${this.repo}/issues/${String(number)}`,
			html_url: `https://github.com/${this.repo}/issues/${String(number)}#issuecomment-${String(comment.id)}`,
			body: comment.body,
			user: { login: comment.login },
			created_at: comment.createdAt,
			author_association: this.association(comment.login)
		};
	}

	private association(login: string): string {
		return (this.permissions.get(login) ?? 'none') === 'none' ? 'NONE' : 'COLLABORATOR';
	}

	// The routes of a pull request's feedback; undefined for any other call.
	private feedbackRoute(call: GhCall): Run | undefined {
		const { method, path, query, fields } = call;
		const repo = `repos/${this.repo}`;
		if (method === 'GET') {
			const inPull = new RegExp(`^${repo}/pulls/(\\d+)/(comments|reviews)$`).exec(path);
			const number = Number(inPull?.[1]);
			if (inPull?.[2] === 'comments') {
				const there = this.lineComments.filter((c) => c.pull === number);
				return ok(page(there, query).map((c) => this.renderLineComment(c)));
			}
			if (inPull?.[2] === 'reviews') {
				const there = this.reviews.filter((r) => r.pull === number);
				return ok(page(there, query).map((r) => this.renderReview(r)));
			}
			const line = new RegExp(`^${repo}/pulls/comments/(\\d+)$`).exec(path);
			if (line !== null) {
				const found = this.lineCommentAt(Number(line[1]));
				return found === undefined ? NOT_FOUND : ok(this.renderLineComment(found));
			}
			const review = new RegExp(`^${repo}/pulls/(\\d+)/reviews/(\\d+)$`).exec(path);
			if (review !== null) {
				const found = this.reviews.find(
					(r) => r.pull === Number(review[1]) && r.id === Number(review[2])
				);
				return found === undefined ? NOT_FOUND : ok(this.renderReview(found));
			}
			const check = new RegExp(`^${repo}/check-runs/(\\d+)$`).exec(path);
			if (check !== null) {
				const found = this.checkRuns.find((r) => r.id === Number(check[1]));
				return found === undefined ? NOT_FOUND : ok(renderCheck(found));
			}
			const said = new RegExp(`^${repo}/issues/comments/(\\d+)$`).exec(path);
			if (said !== null) {
				for (const [number, listed] of this.comments) {
					const found = listed.find((c) => c.id === Number(said[1]));
					if (found !== undefined) return ok(this.renderComment(found, number));
				}
				return NOT_FOUND;
			}
		}
		const replies = new RegExp(`^${repo}/pulls/(\\d+)/comments/(\\d+)/replies$`).exec(path);
		if (method === 'POST' && replies !== null) {
			const answered = this.lineCommentAt(Number(replies[2]));
			if (answered === undefined || answered.pull !== Number(replies[1])) return NOT_FOUND;
			const id = this.replyTo(answered.id, this.author(call), String(fields.body));
			const made = this.lineCommentAt(id);
			return made === undefined ? NOT_FOUND : ok(this.renderLineComment(made));
		}
		return undefined;
	}

	private renderLineComment(c: LineComment) {
		return {
			id: c.id,
			body: c.body,
			user: { login: c.login },
			created_at: c.createdAt,
			author_association: this.association(c.login),
			path: c.path,
			line: c.line,
			subject_type: 'line',
			...(c.inReplyTo === undefined ? {} : { in_reply_to_id: c.inReplyTo }),
			pull_request_review_id: c.review ?? null,
			pull_request_url: `https://api.github.com/repos/${this.repo}/pulls/${String(c.pull)}`,
			html_url: `https://github.com/${this.repo}/pull/${String(c.pull)}#discussion_r${String(c.id)}`
		};
	}

	// A pull request's files with their patches, and posting a review on it.
	private reviewRoute(call: GhCall): Run | undefined {
		const { method, path, query, input } = call;
		const repo = `repos/${this.repo}`;
		const files = new RegExp(`^${repo}/pulls/(\\d+)/files$`).exec(path);
		if (method === 'GET' && files !== null) {
			const number = Number(files[1]);
			if (this.issues.get(number)?.pull === undefined) return NOT_FOUND;
			const listed = page(this.diffs.get(number) ?? [], query);
			return ok(listed.map((f) => ({ filename: f.path, status: 'modified', patch: patchOf(f) })));
		}
		const reviews = new RegExp(`^${repo}/pulls/(\\d+)/reviews$`).exec(path);
		if (method === 'POST' && reviews !== null) {
			return this.submitReview(Number(reviews[1]), input, this.author(call));
		}
		const asked = new RegExp(`^${repo}/pulls/(\\d+)/requested_reviewers$`).exec(path);
		if (method === 'POST' && asked !== null) return this.requestReviewers(Number(asked[1]), call);
		return undefined;
	}

	// GitHub refuses a request to the pull request's author, and takes one already asked without a word.
	private requestReviewers(number: number, call: GhCall): Run {
		if (this.issues.get(number)?.pull === undefined) return NOT_FOUND;
		const asked = call.fields['reviewers[]'];
		const logins = Array.isArray(asked) ? asked : [];
		const author = this.pullAuthors.get(number) ?? this.person;
		if (logins.includes(author)) {
			return INVALID('Review cannot be requested from pull request author.');
		}
		const had = this.reviewers.get(number) ?? [];
		this.reviewers.set(number, [...had, ...logins.filter((l) => !had.includes(l))]);
		return ok(this.renderPull(this.get(number)));
	}

	// GitHub takes a review with its line comments whole or not at all. Every pull request here is the signed-in person's own, which they may not approve or request changes on; a review with no event stays pending, seen by its author alone.
	private submitReview(number: number, input: unknown, login: string): Run {
		if (this.issues.get(number)?.pull === undefined) return NOT_FOUND;
		if (!isRecord(input)) return INVALID('the review is no JSON object');
		const { event, body, commit_id: commit, comments = [] } = input;
		if (event === 'APPROVE' || event === 'REQUEST_CHANGES') {
			const what = event === 'APPROVE' ? 'approve' : 'request changes on';
			return failed(`gh: Unprocessable Entity: Can not ${what} your own pull request (HTTP 422)`);
		}
		if (event !== undefined && event !== 'COMMENT') return INVALID('event is not known');
		if (commit !== undefined && commit !== this.shaOf(number)) {
			return failed('gh: Unprocessable Entity: No commit found for SHA (HTTP 422)');
		}
		const text = typeof body === 'string' ? body : '';
		if (event === 'COMMENT' && text.trim() === '') return INVALID('body is needed to comment');
		if (!Array.isArray(comments)) return INVALID('comments is no array');
		const diff = this.diffs.get(number) ?? [];
		const lines: { path: string; line: number; body: string }[] = [];
		for (const c of comments) {
			if (!isRecord(c)) return INVALID('a comment is no JSON object');
			const { path, line, body: said, side = 'RIGHT' } = c;
			if (typeof path !== 'string' || typeof line !== 'number' || typeof said !== 'string') {
				return INVALID('a comment needs its path, line and body');
			}
			if (side !== 'RIGHT') return INVALID('a comment on the old side is not asked for');
			const file = diff.find((f) => f.path === path);
			if (file === undefined) {
				return failed(
					'gh: Unprocessable Entity: Pull request review thread path could not be resolved (HTTP 422)'
				);
			}
			if (!file.hunks.some((h) => h.from <= line && line <= h.to)) {
				return failed(
					'gh: Unprocessable Entity: Pull request review thread line must be part of the diff (HTTP 422)'
				);
			}
			lines.push({ path, line, body: said });
		}
		const review: Review = {
			id: this.nextId(),
			pull: number,
			login,
			body: text,
			state: event === undefined ? 'PENDING' : 'COMMENTED',
			submittedAt: this.stamp()
		};
		this.reviews.push(review);
		for (const l of lines) {
			this.lineComments.push({
				...l,
				id: this.nextId(),
				pull: number,
				login,
				createdAt: this.stamp(),
				review: review.id
			});
		}
		this.touch(number);
		return ok(this.renderReview(review));
	}

	private reviewUrl(r: Review): string {
		return `${this.url(r.pull)}#pullrequestreview-${String(r.id)}`;
	}

	private renderReview(r: Review) {
		return {
			id: r.id,
			html_url: this.reviewUrl(r),
			body: r.body,
			user: { login: r.login },
			state: r.state,
			submitted_at: r.submittedAt,
			author_association: this.association(r.login)
		};
	}

	private renderAll(numbers: readonly number[]) {
		return numbers.flatMap((n) => this.renderRef(n));
	}

	// issue `number` of this repo as GitHub shows it, none when there is no such issue
	private renderRef(number: number) {
		const issue = this.issues.get(number);
		return issue ? [this.render(issue)] : [];
	}

	private render(issue: Issue) {
		return {
			id: this.databaseId(issue.number),
			number: issue.number,
			title: issue.title,
			body: issue.body,
			state: issue.state,
			repository_url: `https://api.github.com/repos/${this.repo}`,
			state_reason: issue.state === 'closed' ? (issue.stateReason ?? 'completed') : null,
			created_at: this.createdAt(issue.number),
			updated_at: this.updatedAt(issue.number),
			labels: issue.labels.map((name) => ({ name })),
			assignees: issue.assignees.map((login) => ({ login })),
			user: issue.author === null ? null : { login: issue.author ?? this.person },
			author_association: this.association(issue.author ?? ''),
			milestone: issue.milestone === undefined ? null : { title: issue.milestone },
			...this.renderStatus(issue),
			parent_issue_url: this.parentUrl(issue.number),
			sub_issues_summary: {
				total: issue.subIssues.length,
				completed: issue.subIssues.filter((r) => r.fake.issues.get(r.number)?.state === 'closed')
					.length
			},
			...(issue.pull ? { pull_request: { html_url: this.url(issue.number) } } : {})
		};
	}

	// an issue's `status`, left out of a repo without issue statuses
	private renderStatus(issue: Issue) {
		const status = this.shownStatus(issue);
		return status === undefined ? {} : { status };
	}

	private parentUrl(number: number): string | null {
		const parent = this.parentOf({ fake: this, number });
		return parent === undefined
			? null
			: `https://api.github.com/repos/${parent.fake.repo}/issues/${String(parent.number)}`;
	}

	private commentCount(): number {
		return [...this.comments.values()].reduce((n, list) => n + list.length, 0);
	}

	private get(number: number): Issue {
		const issue = this.issues.get(number);
		if (issue === undefined) throw new Error(`the fake GitHub has no issue #${String(number)}`);
		return issue;
	}

	private change(number: number, over: (issue: Issue) => Partial<Issue>): void {
		const issue = this.get(number);
		this.issues.set(number, { ...issue, ...over(issue) });
		this.touch(number);
	}
}
