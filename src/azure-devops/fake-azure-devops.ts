// Azure DevOps in memory behind the request seam; it throws on a call it does not know, and on any call that names a state but the two that close a work item: the states of its type, and its move to a completed one (docs/adr/0002).
import type { AzureDevOpsCall, AzureDevOpsReply, AzureDevOpsRequest } from './api.js';
import type { AzureDevOpsSignIn } from './sign-in.js';
import { z } from 'zod';

// A JSON body's own fields, each unknown until checked; none for a body that is no object.
const Fields = z.record(z.string(), z.unknown()).catch({});
const fieldsOf = (value: unknown): Readonly<Record<string, unknown>> => Fields.parse(value);
// A JSON list's items, each unknown until checked; none for anything that is no list.
const itemsOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

export interface NewWorkItem {
	readonly type: string;
	readonly title: string;
	// Markdown unless `html` is set; none leaves the field empty
	readonly description?: string;
	readonly html?: boolean;
	readonly assignedTo?: string;
	readonly tags?: readonly string[];
	// Azure DevOps stamps a Closed Date when an item reaches a closed state of the team's process
	readonly closed?: boolean;
	// the state on the team's board, New unless named; Nightjar never reads it
	readonly state?: string;
	// its place in the backlog, as a team's process ranks it; none until someone orders the backlog
	readonly rank?: { readonly field: string; readonly value: number };
}

interface Link {
	readonly rel: string;
	readonly id: number;
}

interface WorkItem {
	readonly id: number;
	readonly rev: number;
	readonly fields: Readonly<Record<string, unknown>>;
	readonly markdown: boolean;
	readonly links: readonly Link[];
}

interface Person {
	readonly id: string;
	readonly uniqueName: string;
	readonly contributor: boolean;
}

interface StoredComment {
	readonly id: number;
	readonly text: string;
	readonly markdown: boolean;
	readonly author: Person;
	readonly createdDate: string;
}

// A pull request on Azure Repos, as the fake keeps it.
export interface FakePullRequest {
	readonly pullRequestId: number;
	readonly repository: string;
	readonly sourceRefName: string;
	readonly targetRefName: string;
	readonly title: string;
	readonly description: string;
	readonly isDraft: boolean;
	readonly status: 'active' | 'abandoned' | 'completed';
	// the first comment of each thread, oldest first
	readonly comments: readonly string[];
}

// A status another service posts to a pull request.
export interface NewPullStatus {
	readonly name: string;
	readonly genre?: string;
	// notSet, pending, succeeded, failed, error or notApplicable
	readonly state: string;
	readonly description?: string;
	// the push it is for: the latest unless named; null posts it to the pull request itself
	readonly iteration?: number | null;
}

// A policy's evaluation on a pull request: a build validation policy, or one about reviewers.
export interface NewPolicy {
	readonly type: 'build' | 'reviewers';
	// queued, running, approved, rejected, notApplicable or broken
	readonly status: string;
	readonly displayName?: string;
	readonly definition?: string;
	readonly buildId?: number;
	readonly isExpired?: boolean;
	readonly preview?: {
		readonly jobName?: string;
		readonly taskName?: string;
		readonly errors?: readonly string[];
	};
}

interface NewTask {
	readonly name: string;
	// succeeded, failed, canceled, skipped or succeededWithIssues
	readonly result: string;
	readonly log?: string;
	readonly errors?: readonly string[];
}

// A Pipelines job and the tasks it ran, in order.
export interface NewJob extends NewTask {
	readonly steps: readonly NewTask[];
}

interface PullComment {
	readonly author: Person;
	readonly content: string;
	// written by Azure Repos itself, such as a vote or a push
	readonly system: boolean;
	readonly at: string;
}

// A thread of comments on a pull request; its first comment starts it.
interface PullThread {
	readonly comments: PullComment[];
	// the file a line comment is on, and its line; null for a line the head push no longer has
	readonly on: { readonly path: string; readonly line: number | null } | null;
	// set on the thread Azure Repos writes when a reviewer votes: the vote
	readonly vote?: number;
	// active, pending, fixed, wontFix, closed or byDesign; none shows a line comment as active and any other as unknown
	status?: string;
}

// A file of a diff: the lines of its new side that its hunks hold, `from` to `to`.
export interface FakeDiffFile {
	readonly path: string;
	readonly hunks: readonly { readonly from: number; readonly to: number }[];
}

// A thread on a pull request as a person sees it.
export interface ShownPullThread {
	// as the API numbers it
	readonly id: number;
	readonly on: { readonly path: string; readonly line: number | null } | null;
	// as renderThreads shows it
	readonly status: string;
	readonly comments: readonly { readonly author: string; readonly content: string }[];
}

interface StoredStatus extends Omit<NewPullStatus, 'iteration'> {
	readonly id: number;
	readonly iterationId: number | null;
	readonly at: string;
}

// A commit a push brought, dated when Azure Repos first saw it.
interface PushedCommit {
	readonly sha: string;
	readonly message: string;
	readonly date: string;
}

interface SaidOnPull {
	// a note Azure Repos writes for a person's action, not a person's comment
	readonly system?: boolean;
	// a comment on a line of a file's diff; a null line is one the head push no longer has
	readonly on?: { readonly path: string; readonly line: number | null } | null;
	// the thread's status, when it is started with one
	readonly status?: string;
}

// what a reviewer's vote is called
const VOTES: Readonly<Record<number, string>> = {
	10: 'Approved',
	5: 'Approved with suggestions',
	[-5]: 'Waiting for author',
	[-10]: 'Rejected'
};

// a list of commits cuts each message to this many characters
const COMMIT_COMMENT_LIMIT = 400;

interface StoredRecord {
	readonly id: string;
	readonly parentId: string | null;
	readonly type: 'Stage' | 'Job' | 'Task';
	readonly name: string;
	readonly result: string;
	readonly order: number;
	readonly logId: number | null;
	readonly errors: readonly string[];
}

interface StoredBuild {
	readonly records: readonly StoredRecord[];
	readonly logs: ReadonlyMap<number, string>;
}

interface Repository {
	readonly id: string;
	readonly name: string;
}

// A state of a work item type and the category Azure DevOps files it under; a process may name its states as it likes, but every one is in a category.
export interface FakeState {
	readonly name: string;
	readonly category: 'Proposed' | 'InProgress' | 'Resolved' | 'Completed' | 'Removed';
}

export type SystemProcess = 'Agile' | 'Scrum' | 'Basic' | 'CMMI';

// The project's process: a system one, one that inherits from a system one, or one uploaded as XML.
export type FakeProcess =
	| { readonly system: SystemProcess }
	| { readonly inherited: string; readonly from: SystemProcess }
	| { readonly custom: string };

const SYSTEM_PROCESSES: readonly SystemProcess[] = ['Agile', 'Scrum', 'Basic', 'CMMI'];

const states = (...named: readonly (readonly [string, FakeState['category']])[]): FakeState[] =>
	named.map(([name, category]) => ({ name, category }));

// The states a system process gives a work item type, as the process templates have them: the ones a spec reaches, not every type.
function systemStates(system: SystemProcess, type: string): FakeState[] {
	switch (system) {
		case 'Basic':
			return states(['To Do', 'Proposed'], ['Doing', 'InProgress'], ['Done', 'Completed']);
		case 'CMMI':
			return states(
				['Proposed', 'Proposed'],
				['Active', 'InProgress'],
				['Resolved', 'Resolved'],
				['Closed', 'Completed'],
				['Removed', 'Removed']
			);
		case 'Scrum':
			if (type === 'Product Backlog Item') {
				return states(
					['New', 'Proposed'],
					['Approved', 'Proposed'],
					['Committed', 'InProgress'],
					['Done', 'Completed'],
					['Removed', 'Removed']
				);
			}
			return states(
				['New', 'Proposed'],
				['In Progress', 'InProgress'],
				['Done', 'Completed'],
				['Removed', 'Removed']
			);
		default:
			return states(
				['New', 'Proposed'],
				['Active', 'InProgress'],
				['Resolved', 'Resolved'],
				['Closed', 'Completed'],
				['Removed', 'Removed']
			);
	}
}

export interface Asked {
	readonly method: AzureDevOpsCall['method'];
	readonly url: string;
	readonly body: unknown;
}

const TOKEN = 'Bearer fake-azure-devops';
const API = '7.1';
const COMMENTS_API = '7.1-preview.4';

const STATE = /System\.State/i;
const CHILD = 'System.LinkTypes.Hierarchy-Forward';
const PARENT = 'System.LinkTypes.Hierarchy-Reverse';
const SUCCESSOR = 'System.LinkTypes.Dependency-Forward';
const PREDECESSOR = 'System.LinkTypes.Dependency-Reverse';
const RELATED = 'System.LinkTypes.Related';

const json = (status: number, body?: unknown): AzureDevOpsReply => ({
	status,
	text: body === undefined ? '' : JSON.stringify(body)
});

const refusal = (status: number, message: string) => json(status, { message, typeKey: 'Fault' });

// What Azure DevOps keeps of Markdown: a bare < or > becomes its entity.
const storedMarkdown = (text: string) => text.replace(/</g, '&lt;').replace(/>/g, '&gt;');

const fault = (message: string) => new Error(`the fake Azure DevOps: ${message}`);

const guid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;

export class FakeAzureDevOps {
	private readonly items = new Map<number, WorkItem>();
	private readonly people = new Map<string, Person>();
	private readonly discussion = new Map<number, StoredComment[]>();
	private clock = Date.UTC(2026, 9, 30, 9, 0);
	// a clock of its own for System.ChangedDate, later than every item's making, so the other dates are as before
	private changeClock = Date.UTC(2026, 10, 1, 9, 0);
	// every call it answered, in order
	readonly asked: Asked[] = [];
	// the batch read answers in id order, not the order asked: the API does not promise the order asked
	replyById = false;
	private readonly faults: { match: RegExp; status: number }[] = [];
	private readonly repositories = new Map<string, Repository>();
	private readonly pulls: FakePullRequest[] = [];
	// the `mergeStatus` of each pull request Azure Repos has settled; succeeded when not set
	private readonly mergeStatuses = new Map<number, string>();
	// the pull requests whose source branch is in a fork
	private readonly forked = new Set<number>();
	// the artifact links on each work item, such as one to a pull request
	private readonly artifacts = new Map<number, string[]>();
	// the commit each pushed branch points at
	private readonly heads = new Map<string, string>();
	// the commits each branch holds that its base lacks, oldest first, as pushed
	private readonly branchCommits = new Map<string, PushedCommit[]>();
	// the commit a completed pull request left on its target branch, where a spec says; else its head push stands for it
	private readonly mergeCommits = new Map<number, string>();
	// when each completed or abandoned pull request closed, as Azure Repos stamps its closedDate
	private readonly closedDates = new Map<number, string>();
	// the commit of each push to a pull request: iteration n is at n - 1
	private readonly iterations = new Map<number, string[]>();
	private readonly threads = new Map<number, PullThread[]>();
	// the labels on each pull request, in the order they were put on
	private readonly labels = new Map<number, string[]>();
	// the files attached to each pull request, by name
	private readonly attachments = new Map<number, Map<string, Uint8Array>>();
	// the diff from the commit a pull request's branch shares with its base to each pushed commit; none until a spec sets one
	private readonly diffs = new Map<string, readonly FakeDiffFile[]>();
	// each pull request's reviewers by id, with their vote
	private readonly votes = new Map<number, Map<string, { person: Person; vote: number }>>();
	private readonly statuses = new Map<number, StoredStatus[]>();
	private readonly policies = new Map<number, NewPolicy[]>();
	private readonly builds = new Map<number, StoredBuild>();
	// the states a spec gave a type, in place of its process's
	private readonly stateSets = new Map<string, readonly FakeState[]>();
	// Agile, as a new project has it, until a spec sets another
	process: FakeProcess = { system: 'Agile' };

	// What Azure Repos says of `mergeStatus` on a pull request: conflicts, succeeded, queued, notSet, rejectedByPolicy or failure.
	setMergeStatus(pullRequestId: number, status: string): void {
		this.mergeStatuses.set(pullRequestId, status);
	}

	constructor(
		readonly organization: string,
		readonly project: string,
		// the sign-in name the token is for
		readonly person: string
	) {
		this.join(person, { contributor: true });
	}

	// Adds a person to the organization; a Contributor is in the project's Contributors group by way of its team.
	join(uniqueName: string, { contributor }: { contributor: boolean }): void {
		const known = this.people.get(uniqueName.toLowerCase());
		const id = known?.id ?? guid(this.people.size + 1);
		this.people.set(uniqueName.toLowerCase(), { id, uniqueName, contributor });
	}

	// Makes a work item and gives back its id.
	workItem(item: NewWorkItem): number {
		const id = this.items.size + 1;
		const created = this.tick();
		const fields: Record<string, unknown> = {
			'System.Id': id,
			'System.TeamProject': this.project,
			'System.WorkItemType': item.type,
			'System.Title': item.title,
			'System.State': item.state ?? 'New',
			'System.CreatedDate': created,
			'System.ChangedDate': created
		};
		if (item.description !== undefined) {
			fields['System.Description'] = item.html
				? item.description
				: storedMarkdown(item.description);
		}
		if (item.assignedTo !== undefined) fields['System.AssignedTo'] = this.identity(item.assignedTo);
		if (item.tags !== undefined && item.tags.length > 0)
			fields['System.Tags'] = item.tags.join('; ');
		if (item.closed === true) fields['Microsoft.VSTS.Common.ClosedDate'] = this.tick();
		if (item.rank !== undefined) fields[item.rank.field] = item.rank.value;
		this.items.set(id, { id, rev: 1, fields, markdown: item.html !== true, links: [] });
		return id;
	}

	// The states of a work item type are `states`, in place of the ones its process gives it.
	setStates(type: string, states: readonly FakeState[]): void {
		this.stateSets.set(type, states);
	}

	// The states of a work item type: the ones a spec gave it, else its process's.
	private statesOf(type: string): readonly FakeState[] {
		const own = this.stateSets.get(type);
		if (own !== undefined) return own;
		const process = this.process;
		const system: SystemProcess =
			'system' in process ? process.system : 'inherited' in process ? process.from : 'Agile';
		return systemStates(system, type);
	}

	// The state a work item is in.
	stateOf(id: number): string | undefined {
		const state = this.get(id).fields['System.State'];
		return typeof state === 'string' ? state : undefined;
	}

	// Whether Azure DevOps has stamped the work item closed.
	isClosed(id: number): boolean {
		return this.get(id).fields['Microsoft.VSTS.Common.ClosedDate'] !== undefined;
	}

	// Closes a work item, as a person does while a run works on it.
	close(id: number): void {
		const item = this.get(id);
		const fields = { ...item.fields, 'Microsoft.VSTS.Common.ClosedDate': this.tick() };
		this.items.set(id, { ...item, rev: item.rev + 1, fields });
		this.touch(id);
	}

	// Rewrites a work item's description, as a person editing its spec does.
	setDescription(id: number, description: string): void {
		const item = this.get(id);
		const fields = { ...item.fields, 'System.Description': storedMarkdown(description) };
		this.items.set(id, { ...item, rev: item.rev + 1, fields });
		this.touch(id);
	}

	// Links `child` under `parent`, last among its children.
	addChild(parent: number, child: number): void {
		this.link(parent, CHILD, child);
		this.link(child, PARENT, parent);
	}

	// Links `successor` after `predecessor`: the predecessor blocks it.
	precede(predecessor: number, successor: number): void {
		this.link(predecessor, SUCCESSOR, successor);
		this.link(successor, PREDECESSOR, predecessor);
	}

	// Relates two work items to each other, as a person does with a Related link.
	relate(a: number, b: number): void {
		this.link(a, RELATED, b);
		this.link(b, RELATED, a);
	}

	say(id: number, author: string, text: string, { html = false } = {}): void {
		this.get(id);
		const list = this.discussion.get(id) ?? [];
		list.push({
			id: list.length + 1,
			text: html ? text : storedMarkdown(text),
			markdown: !html,
			author: this.who(author),
			createdDate: this.tick()
		});
		this.discussion.set(id, list);
		this.touch(id);
	}

	// Azure DevOps stamps System.ChangedDate on every change to an item.
	private touch(id: number): void {
		const item = this.get(id);
		this.changeClock += 60_000;
		const changed = new Date(this.changeClock).toISOString();
		this.items.set(id, { ...item, fields: { ...item.fields, 'System.ChangedDate': changed } });
	}

	// The tags on a work item, as Azure DevOps lists them.
	tagsOf(id: number): string[] {
		return tagList(this.get(id).fields['System.Tags']);
	}

	// The updates that changed each work item's tags after it was made, oldest first, each with who made it: what its updates list shows. Tags a work item was made with are in no update here.
	private readonly tagUpdates = new Map<
		number,
		{ readonly by: string; readonly oldValue: string; readonly newValue: string }[]
	>();

	private noteTags(id: number, by: string, before: readonly string[], after: readonly string[]) {
		const list = this.tagUpdates.get(id) ?? [];
		list.push({ by, oldValue: before.join('; '), newValue: after.join('; ') });
		this.tagUpdates.set(id, list);
	}

	// A person, `by`, puts `tag` on work item `id`, as its updates list shows.
	tag(id: number, tag: string, by: string): void {
		const item = this.get(id);
		const before = tagList(item.fields['System.Tags']);
		if (before.some((t) => t.toLowerCase() === tag.toLowerCase())) return;
		const after = [...before, tag];
		this.who(by);
		this.items.set(id, {
			...item,
			rev: item.rev + 1,
			fields: { ...item.fields, 'System.Tags': after.join('; ') }
		});
		this.touch(id);
		this.noteTags(id, by, before, after);
	}

	// The updates of a work item that changed its tags, as Azure DevOps lists them.
	private renderUpdates(id: number): AzureDevOpsReply {
		const value = (this.tagUpdates.get(id) ?? []).map((u, i) => ({
			id: i + 2,
			workItemId: id,
			rev: i + 2,
			revisedBy: this.identity(u.by),
			fields: { 'System.Tags': { oldValue: u.oldValue, newValue: u.newValue } }
		}));
		return json(200, { count: value.length, value });
	}

	// Makes a Git repo in the project, on Azure Repos.
	repository(name: string): void {
		const id = guid(5000 + this.repositories.size + 1);
		this.repositories.set(name.toLowerCase(), { id, name });
	}

	// A pull request as the fake keeps it.
	pullRequestAt(id: number): FakePullRequest {
		const found = this.pulls.find((p) => p.pullRequestId === id);
		if (found === undefined) throw fault(`no pull request ${String(id)}`);
		return found;
	}

	// The names of the labels on pull request `id`, in the order they were put on.
	labelsOf(id: number): string[] {
		this.pullRequestAt(id);
		return [...(this.labels.get(id) ?? [])];
	}

	// The work items linked to a pull request, by id.
	linkedWorkItems(pullId: number): number[] {
		const link = this.artifactOf(this.pullRequestAt(pullId));
		return [...this.artifacts.entries()]
			.filter(([, links]) => links.some((l) => l.toLowerCase() === link.toLowerCase()))
			.map(([id]) => id)
			.sort((a, b) => a - b);
	}

	// Azure Repos learns of a push: each active pull request from `branch` gains an iteration. `commits` are those the branch holds that its base lacks, oldest first; one Azure Repos has not seen yet is dated now, unless it says when it was committed.
	pushed(
		branch: string,
		commit: string,
		commits: readonly {
			readonly sha: string;
			readonly message: string;
			readonly date?: string;
		}[] = []
	): void {
		this.heads.set(branch, commit);
		const known = new Map((this.branchCommits.get(branch) ?? []).map((c) => [c.sha, c]));
		this.branchCommits.set(
			branch,
			commits.map((c) => known.get(c.sha) ?? { ...c, date: c.date ?? this.tick() })
		);
		for (const p of this.pulls) {
			if (p.status !== 'active' || p.sourceRefName !== `refs/heads/${branch}`) continue;
			this.iterations.set(p.pullRequestId, [...this.pushesTo(p.pullRequestId), commit]);
		}
	}

	// The commit a pull request's latest push is at.
	headOf(id: number): string {
		const head = this.pushesTo(id).at(-1);
		if (head === undefined) throw fault(`no push to pull request ${String(id)}`);
		return head;
	}

	// A person publishes the draft, abandons it, or completes it.
	markReady(id: number): void {
		this.replacePull({ ...this.pullRequestAt(id), isDraft: false });
	}

	// the head commits the base branch has moved past, which `diffs/commits` puts behind; a push moves the pull request to a commit that is not
	private readonly behindHeads = new Set<string>();

	// The base branch gains a commit the pull request's latest push lacks.
	fallBehind(id: number): void {
		this.behindHeads.add(this.headOf(id));
	}

	// The pull request comes from a fork of the repo.
	fork(id: number): void {
		this.pullRequestAt(id);
		this.forked.add(id);
	}

	abandon(id: number): void {
		this.replacePull({ ...this.pullRequestAt(id), status: 'abandoned' });
		this.closedDates.set(id, this.tick());
	}

	// `mergeCommit` is the commit it leaves on its target branch; left out, its head push stands for it. `at`, ISO, is when it closed; left out, the fake's next minute.
	complete(id: number, mergeCommit?: string, at?: string): void {
		this.replacePull({ ...this.pullRequestAt(id), status: 'completed', isDraft: false });
		if (mergeCommit !== undefined) this.mergeCommits.set(id, mergeCommit);
		this.closedDates.set(id, at ?? this.tick());
	}

	// A person comments on a pull request in a thread of their own, on a line of a file when `on` says so; `system` is a note Azure Repos writes for their action. Gives the thread and the comment, as the ids spell them.
	sayOnPull(
		id: number,
		author: string,
		text: string,
		options: SaidOnPull = {}
	): { thread: number; comment: number } {
		const { system = false, on = null, status } = options;
		const pull = this.pullRequestAt(id);
		const threads = this.threadsOf(id);
		const comments = [{ author: this.who(author), content: text, system, at: this.tick() }];
		threads.push({ comments, on, ...(status === undefined ? {} : { status }) });
		this.replacePull({ ...pull, comments: [...pull.comments, text] });
		return { thread: threads.length, comment: 1 };
	}

	// The diff of the pull request's latest push becomes `files`, as Azure Repos shows it.
	diff(id: number, files: readonly FakeDiffFile[]): void {
		this.diffs.set(this.headOf(id), files);
	}

	// Every thread on the pull request, oldest first, as a person sees it.
	pullThreads(id: number): ShownPullThread[] {
		this.pullRequestAt(id);
		return this.threadsOf(id).map((t, i) => {
			const typed = t.comments.filter((c) => !c.system);
			return {
				id: i + 1,
				on: t.on,
				status: statusOf(t),
				comments: typed.map((c) => ({ author: c.author.uniqueName, content: c.content }))
			};
		});
	}

	// A person sets thread `thread`'s status, as the status menu on the pull request does: `fixed` unless `status` says another, `wontFix`, `closed` or `byDesign`. Nightjar's own closing of a thread is not this, and goes through the API.
	resolveThread(
		id: number,
		thread: number,
		status: 'fixed' | 'wontFix' | 'closed' | 'byDesign' = 'fixed'
	): void {
		this.threadAt(id, thread).status = status;
	}

	// A person sets thread `thread` back to active.
	reopenThread(id: number, thread: number): void {
		this.threadAt(id, thread).status = 'active';
	}

	// The link that opens the pull request at one of its threads.
	threadUrl(id: number, thread: number): string {
		const pull = this.pullRequestAt(id);
		const repo = [...this.repositories.values()].find((r) => r.id === pull.repository);
		if (repo === undefined) throw fault('a pull request without its repo');
		return `${this.renderRepository(repo).webUrl}/pullrequest/${String(id)}?discussionId=${String(thread)}`;
	}

	// A person answers in a thread already on the pull request. Gives the comment's id.
	replyOnPull(id: number, thread: number, author: string, text: string): number {
		this.pullRequestAt(id);
		const found = this.threadAt(id, thread);
		found.comments.push({
			author: this.who(author),
			content: text,
			system: false,
			at: this.tick()
		});
		return found.comments.length;
	}

	// A reviewer is added (vote 0), or votes: 10 approves, 5 with suggestions, -5 waits, -10 rejects. A vote leaves a note from Azure Repos in a thread of its own, whose text is `said` or says who voted how; gives that thread's id, none for vote 0 or when `said` is null, a vote Azure Repos left no note of.
	vote(id: number, reviewer: string, vote: number, said?: string | null): number | null {
		this.pullRequestAt(id);
		const person = this.who(reviewer);
		const reviewers = this.votes.get(id) ?? new Map<string, { person: Person; vote: number }>();
		reviewers.set(person.id, { person, vote });
		this.votes.set(id, reviewers);
		if (vote === 0 || said === null) return null;
		const content = said ?? `${person.uniqueName} voted ${VOTES[vote] ?? String(vote)}`;
		const threads = this.threadsOf(id);
		const comments = [{ author: person, content, system: true, at: this.tick() }];
		threads.push({ comments, on: null, vote });
		return threads.length;
	}

	// Another service posts a status; gives its id.
	status(id: number, status: NewPullStatus): number {
		this.pullRequestAt(id);
		const { iteration, ...rest } = status;
		const list = this.statuses.get(id) ?? [];
		const made = {
			...rest,
			id: list.length + 1,
			iterationId: iteration === undefined ? this.pushesTo(id).length : iteration,
			at: this.tick()
		};
		list.push(made);
		this.statuses.set(id, list);
		return made.id;
	}

	// What a person sees in the pull request's conversation, oldest first: what people typed outside any file, in every thread.
	conversation(id: number): string[] {
		this.pullRequestAt(id);
		const outside = this.threadsOf(id).filter((t) => t.on === null);
		const said = outside.flatMap((t) => t.comments).filter((c) => !c.system);
		return said.sort((a, b) => a.at.localeCompare(b.at)).map((c) => c.content);
	}

	// The comments after the first in thread `thread`, oldest first.
	repliesIn(id: number, thread: number): string[] {
		const { comments } = this.threadAt(id, thread);
		return comments.slice(1).map((c) => c.content);
	}

	private threadAt(id: number, thread: number): PullThread {
		this.pullRequestAt(id);
		const found = this.threadsOf(id)[thread - 1];
		if (found === undefined) {
			throw fault(`no thread ${String(thread)} on pull request ${String(id)}`);
		}
		return found;
	}

	policy(id: number, policy: NewPolicy): void {
		this.pullRequestAt(id);
		this.policies.set(id, [...(this.policies.get(id) ?? []), policy]);
	}

	// Takes away every status and policy evaluation on a pull request.
	clearChecks(id: number): void {
		this.statuses.delete(id);
		this.policies.delete(id);
	}

	// A finished Pipelines build of one stage; gives back its id.
	build(jobs: readonly NewJob[]): number {
		const id = 900 + this.builds.size + 1;
		const logs = new Map<number, string>();
		const records: StoredRecord[] = [];
		let n = 0;
		const record = (type: StoredRecord['type'], parentId: string | null, task: NewTask) => {
			n += 1;
			if (task.log !== undefined) logs.set(n, task.log);
			const made: StoredRecord = {
				id: guid(7000 + n),
				parentId,
				type,
				name: task.name,
				result: task.result,
				order: n,
				logId: task.log === undefined ? null : n,
				errors: task.errors ?? []
			};
			records.push(made);
			return made.id;
		};
		const failed = jobs.some((j) => j.result !== 'succeeded');
		const stage = record('Stage', null, { name: 'Build', result: failed ? 'failed' : 'succeeded' });
		for (const job of jobs) {
			const jobId = record('Job', stage, job);
			for (const step of job.steps) record('Task', jobId, step);
		}
		this.builds.set(id, { records, logs });
		return id;
	}

	// The next call whose address `match` finds answers `status` and changes nothing.
	failNext(match: RegExp, status: number): void {
		this.faults.push({ match, status });
	}

	// A sign-in whose token this fake takes.
	signIn(): AzureDevOpsSignIn {
		return {
			authorization: () => Promise.resolve(TOKEN),
			via: () => Promise.resolve('the fake sign-in'),
			refresh: () => Promise.resolve()
		};
	}

	readonly request: AzureDevOpsRequest = (url, call) => {
		// a file's bytes, such as an attachment's, are kept as they came
		const text = typeof call.body === 'string' ? call.body : '';
		const body: unknown =
			call.body === undefined || call.body instanceof Uint8Array
				? call.body
				: JSON.parse(call.body);
		// a change to a work item may name its state: `patch` allows only a move to a completed one
		if (STATE.test(url) || (STATE.test(text) && call.method !== 'PATCH')) {
			throw fault(`Nightjar never reads or sets a work item's state (docs/adr/0002): ${url}`);
		}
		this.asked.push({ method: call.method, url, body });
		if (call.headers.Authorization !== TOKEN) return Promise.resolve(json(401));
		const scripted = this.faults.find((f) => f.match.test(url));
		if (scripted !== undefined) {
			this.faults.splice(this.faults.indexOf(scripted), 1);
			return Promise.resolve(refusal(scripted.status, 'the fake Azure DevOps: a scripted fault'));
		}
		return Promise.resolve(this.answer(new URL(url), call, body));
	};

	private answer(url: URL, call: AzureDevOpsCall, body: unknown): AzureDevOpsReply {
		const org = `/${encodeURIComponent(this.organization)}`;
		const project = `${org}/${encodeURIComponent(this.project)}`;
		const path = url.pathname;
		const route = `${call.method} ${url.host}`;
		if (route === 'GET vssps.dev.azure.com' && path === `${org}/_apis/identities`) {
			return this.identities(url.searchParams);
		}
		if (url.host !== 'dev.azure.com') throw fault(`no host ${url.host}`);
		if (call.method === 'GET' && path === `${org}/_apis/connectionData`) {
			const me = this.who(this.person);
			return json(200, {
				authenticatedUser: {
					id: me.id,
					providerDisplayName: me.uniqueName,
					properties: { Account: { $type: 'System.String', $value: me.uniqueName } }
				}
			});
		}
		if (call.method === 'POST' && path === `${project}/_apis/wit/wiql`) {
			this.query(url, { 'api-version': API });
			return this.wiql(body);
		}
		if (call.method === 'GET' && path === `${org}/_apis/wit/workitems`) {
			return this.batch(url.searchParams);
		}
		const made = new RegExp(`^${project}/_apis/wit/workitems/(?:\\$|%24)(.+)$`).exec(path);
		if (call.method === 'POST' && made) {
			this.query(url, { 'api-version': API });
			if (call.headers['Content-Type'] !== 'application/json-patch+json') {
				throw fault('a work item is made with application/json-patch+json');
			}
			return this.create(decodeURIComponent(made[1] ?? ''), body);
		}
		const one = new RegExp(`^${project}/_apis/wit/workitems/(\\d+)$`).exec(path);
		if (call.method === 'PATCH' && one) {
			this.query(url, { 'api-version': API });
			if (call.headers['Content-Type'] !== 'application/json-patch+json') {
				throw fault('a work item is patched with application/json-patch+json');
			}
			return this.patch(Number(one[1]), body);
		}
		const updates = new RegExp(`^${project}/_apis/wit/workitems/(\\d+)/updates$`, 'i').exec(path);
		if (call.method === 'GET' && updates) {
			this.query(url, { 'api-version': API }, ['$top', '$skip']);
			const id = Number(updates[1]);
			if (!this.items.has(id)) {
				return refusal(404, `TF401232: Work item ${String(id)} does not exist.`);
			}
			return this.renderUpdates(id);
		}
		const typeStates = new RegExp(`^${project}/_apis/wit/workitemtypes/([^/]+)/states$`, 'i').exec(
			path
		);
		if (call.method === 'GET' && typeStates) {
			this.query(url, { 'api-version': API });
			const value = this.statesOf(decodeURIComponent(typeStates[1] ?? '')).map((s) => ({
				name: s.name,
				category: s.category,
				color: '009ccc'
			}));
			return json(200, { count: value.length, value });
		}
		const thread = new RegExp(`^${project}/_apis/wit/workItems/(\\d+)/comments$`).exec(path);
		if (thread) {
			const id = Number(thread[1]);
			if (!this.items.has(id))
				return refusal(404, `TF401232: Work item ${String(id)} does not exist.`);
			if (call.method === 'GET') return this.comments(id, url.searchParams);
			if (call.method === 'POST') return this.addComment(id, url.searchParams, body);
		}
		const named = `${org}/_apis/projects/${encodeURIComponent(this.project)}`;
		if (call.method === 'GET' && path === named) {
			this.query(url, { 'api-version': API, includeCapabilities: 'true' });
			return this.renderProject();
		}
		if (call.method === 'GET' && path === `${project}/_apis/work/backlogconfiguration`) {
			this.query(url, { 'api-version': API });
			return this.renderBacklogs();
		}
		const process = new RegExp(`^${org}/_apis/work/processes/([^/]+)$`).exec(path);
		if (call.method === 'GET' && process) {
			this.query(url, { 'api-version': API });
			return this.renderProcess(process[1] ?? '');
		}
		const edited = new RegExp(`^${project}/_apis/wit/workItems/(\\d+)/comments/(\\d+)$`).exec(path);
		if (edited && call.method === 'PATCH') {
			const id = Number(edited[1]);
			if (!this.items.has(id))
				return refusal(404, `TF401232: Work item ${String(id)} does not exist.`);
			return this.editComment(id, Number(edited[2]), url.searchParams, body);
		}
		const repos = this.reposAnswer(url, call, body, project);
		if (repos !== null) return repos;
		if (call.method === 'GET' && path === `${project}/_apis/policy/evaluations`) {
			this.query(url, { 'api-version': '7.1-preview.1' }, ['artifactId']);
			return this.evaluations(url.searchParams.get('artifactId') ?? '');
		}
		const builds = `${project}/_apis/build/builds`;
		const build = new RegExp(`^${builds}/(\\d+)/(timeline|logs/(\\d+))$`).exec(path);
		if (call.method === 'GET' && build) {
			this.query(url, { 'api-version': API });
			return this.buildAnswer(Number(build[1]), build[3] === undefined ? null : Number(build[3]));
		}
		const linking = new RegExp(`^${org}/_apis/wit/workitems/(\\d+)$`, 'i').exec(path);
		if (call.method === 'PATCH' && linking) {
			this.query(url, { 'api-version': API });
			if (call.headers['Content-Type'] !== 'application/json-patch+json') {
				throw fault('a work item is patched with application/json-patch+json');
			}
			return this.linkArtifact(Number(linking[1]), body);
		}
		throw fault(`no route answers ${call.method} ${url.href}`);
	}

	// Azure Repos: a repo, its pull requests, their threads and linked work items. Null for another route.
	private reposAnswer(
		url: URL,
		call: AzureDevOpsCall,
		body: unknown,
		project: string
	): AzureDevOpsReply | null {
		const commit = new RegExp(
			`^${project}/_apis/git/repositories/([^/]+)/commits/([0-9a-f]+)$`,
			'i'
		).exec(url.pathname);
		if (commit && call.method === 'GET') {
			this.query(url, { 'api-version': API });
			return this.renderWholeCommit(commit[2] ?? '');
		}
		const branches = new RegExp(
			`^${project}/_apis/git/repositories/([^/]+)/(refs|diffs/commits|commits)$`,
			'i'
		).exec(url.pathname);
		if (branches && call.method === 'GET') return this.branchAnswer(url, branches[2] ?? '');
		const diffsAt = `^${project}/_apis/git/repositories/([^/]+)/FileDiffs$`;
		const fileDiffs = new RegExp(diffsAt).exec(url.pathname);
		if (fileDiffs && call.method === 'POST') {
			this.query(url, { 'api-version': '7.1-preview.1' });
			const name = decodeURIComponent(fileDiffs[1] ?? '');
			if (!this.repositories.has(name.toLowerCase())) {
				return refusal(404, `TF401019: The Git repository ${name} does not exist.`);
			}
			return this.renderFileDiffs(body);
		}
		const attaching = new RegExp(
			`^${project}/_apis/git/repositories/([^/]+)/pullrequests/(\\d+)/attachments/([^/]+)$`,
			'i'
		).exec(url.pathname);
		if (attaching && call.method === 'POST') {
			this.query(url, { 'api-version': API });
			return this.attach(
				decodeURIComponent(attaching[1] ?? ''),
				Number(attaching[2]),
				decodeURIComponent(attaching[3] ?? ''),
				call
			);
		}
		const shape = new RegExp(
			`^${project}/_apis/git/repositories/([^/]+)(?:/(pullrequests)(?:/(\\d+)(?:/(workitems|threads|statuses|iterations|commits|labels)(?:/(\\d+)(?:/(comments|changes))?)?)?)?)?$`,
			'i'
		).exec(url.pathname);
		if (!shape) return null;
		this.query(url, { 'api-version': API }, [
			'searchCriteria.sourceRefName',
			'searchCriteria.status',
			'searchCriteria.minTime',
			'searchCriteria.queryTimeRangeType',
			'$top',
			'$skip'
		]);
		const repo = this.repositories.get(decodeURIComponent(shape[1] ?? '').toLowerCase());
		if (repo === undefined) {
			return refusal(
				404,
				`TF401019: The Git repository with name or identifier ${shape[1] ?? ''} does not exist.`
			);
		}
		const [, , pulls, idText, part, threadText, answer] = shape;
		if (pulls === undefined) {
			if (call.method !== 'GET') throw fault(`${call.method} on a repo`);
			return json(200, this.renderRepository(repo));
		}
		if (idText === undefined) {
			if (call.method === 'GET') return this.listPulls(repo, url.searchParams);
			if (call.method === 'POST') return this.createPull(repo, body);
			throw fault(`${call.method} on the pull requests`);
		}
		const pull = this.pulls.find(
			(p) => p.pullRequestId === Number(idText) && p.repository === repo.id
		);
		if (pull === undefined) {
			return refusal(404, `TF401180: The requested pull request was not found.`);
		}
		if (part === undefined) {
			if (call.method === 'GET') return json(200, this.renderPull(pull));
			if (call.method === 'PATCH') return this.updatePull(pull, body);
		} else if (part.toLowerCase() === 'workitems' && call.method === 'GET') {
			const value = this.linkedWorkItems(pull.pullRequestId).map((id) => ({
				id: String(id),
				url: this.itemUrl(id)
			}));
			return json(200, { count: value.length, value });
		} else if (part.toLowerCase() === 'labels' && threadText === undefined) {
			const id = pull.pullRequestId;
			const names = this.labels.get(id) ?? [];
			if (call.method === 'GET') {
				const value = names.map((name, i) => ({ id: guid(7000 + i), name, active: true }));
				return json(200, { count: value.length, value });
			}
			if (call.method === 'POST') {
				const name = fieldsOf(body).name;
				if (typeof name !== 'string' || name === '') throw fault('a label carries { name }');
				// Azure Repos names a label once on a pull request, whatever its case
				if (names.some((n) => n.toLowerCase() === name.toLowerCase())) {
					return refusal(409, `The label ${name} is already on the pull request.`);
				}
				this.labels.set(id, [...names, name]);
				return json(200, { id: guid(7000 + names.length), name, active: true });
			}
		} else if (part.toLowerCase() === 'threads' && threadText === undefined) {
			if (call.method === 'GET') return this.renderThreads(pull.pullRequestId);
			if (call.method === 'POST') return this.startThread(pull.pullRequestId, body);
		} else if (
			part.toLowerCase() === 'threads' &&
			answer === undefined &&
			call.method === 'PATCH'
		) {
			return this.setThreadStatus(pull.pullRequestId, Number(threadText), body);
		} else if (
			part.toLowerCase() === 'threads' &&
			answer?.toLowerCase() === 'comments' &&
			call.method === 'POST'
		) {
			const thread = Number(threadText);
			if (this.threadsOf(pull.pullRequestId)[thread - 1] === undefined) {
				return refusal(404, `TF401081: The thread ${String(thread)} was not found.`);
			}
			const content = fieldsOf(body).content;
			if (typeof content !== 'string') throw fault('a reply carries { content }');
			const comment = this.replyOnPull(pull.pullRequestId, thread, this.person, content);
			return json(200, { id: comment, content });
		} else if (part.toLowerCase() === 'commits' && call.method === 'GET') {
			return this.renderCommits(pull, url.searchParams);
		} else if (part.toLowerCase() === 'statuses' && call.method === 'GET') {
			const value = (this.statuses.get(pull.pullRequestId) ?? []).map((s) => ({
				id: s.id,
				state: s.state,
				...(s.description === undefined ? {} : { description: s.description }),
				context: { name: s.name, ...(s.genre === undefined ? {} : { genre: s.genre }) },
				...(s.iterationId === null ? {} : { iterationId: s.iterationId }),
				creationDate: s.at,
				updatedDate: s.at,
				createdBy: this.identity(this.person)
			}));
			return json(200, { count: value.length, value });
		} else if (
			part.toLowerCase() === 'iterations' &&
			answer?.toLowerCase() === 'changes' &&
			call.method === 'GET'
		) {
			return this.renderChanges(pull.pullRequestId, Number(threadText), url.searchParams);
		} else if (
			part.toLowerCase() === 'iterations' &&
			threadText === undefined &&
			call.method === 'GET'
		) {
			const value = this.pushesTo(pull.pullRequestId).map((commitId, i) => ({
				id: i + 1,
				sourceRefCommit: { commitId },
				commonRefCommit: { commitId: BASE_COMMIT },
				targetRefCommit: { commitId: BASE_COMMIT }
			}));
			return json(200, { count: value.length, value });
		}
		throw fault(`no route answers ${call.method} ${url.href}`);
	}

	// Threads as Azure Repos shows them: a file's path starts with a slash, a line comment on a line the head push still has says where, and a vote's thread carries the notes Azure Repos keeps of it.
	private renderThreads(id: number): AzureDevOpsReply {
		const value = this.threadsOf(id).map((t, i) => ({
			id: i + 1,
			publishedDate: t.comments[0]?.at,
			isDeleted: false,
			status: statusOf(t),
			threadContext:
				t.on === null
					? null
					: {
							filePath: `/${t.on.path}`,
							...(t.on.line === null
								? {}
								: {
										rightFileStart: { line: t.on.line, offset: 1 },
										rightFileEnd: { line: t.on.line, offset: 1 }
									})
						},
			...(t.vote === undefined
				? {}
				: {
						properties: {
							CodeReviewThreadType: { $type: 'System.String', $value: 'VoteUpdate' },
							CodeReviewVoteResult: { $type: 'System.String', $value: String(t.vote) }
						}
					}),
			comments: t.comments.map((c, n) => ({
				id: n + 1,
				parentCommentId: n === 0 ? 0 : 1,
				author: this.identity(c.author.uniqueName),
				content: c.content,
				publishedDate: c.at,
				commentType: c.system ? 'system' : 'text',
				isDeleted: false
			}))
		}));
		return json(200, { count: value.length, value });
	}

	// Nightjar starts a thread in the conversation, or on a line of the latest push's diff with the status active: never on a line off the diff, nor on an earlier push.
	private startThread(id: number, body: unknown): AzureDevOpsReply {
		const got = fieldsOf(body);
		const content = fieldsOf(itemsOf(got.comments)[0]).content;
		if (typeof content !== 'string') throw fault('a thread carries { comments: [{ content }] }');
		if (got.status !== undefined && got.status !== 'active') {
			throw fault(`a thread Nightjar starts with status ${JSON.stringify(got.status)}`);
		}
		const on =
			got.threadContext === undefined
				? null
				: this.lineOf(id, got.threadContext, got.pullRequestThreadContext);
		const made = this.sayOnPull(id, this.person, content, {
			on,
			...(got.status === 'active' ? { status: 'active' } : {})
		});
		const thread = this.threadAt(id, made.thread);
		return json(200, {
			id: made.thread,
			status: statusOf(thread),
			comments: [{ id: made.comment, content }]
		});
	}

	// Where a line thread sits: a file of the latest push's diff against the base, as its change names it, on one line of the new side.
	private lineOf(
		id: number,
		context: unknown,
		pullContext: unknown
	): { path: string; line: number } {
		const where = fieldsOf(context);
		const on = fieldsOf(pullContext);
		const pushes = this.pushesTo(id).length;
		const compared = fieldsOf(on.iterationContext);
		if (compared.firstComparingIteration !== 1 || compared.secondComparingIteration !== pushes) {
			throw fault(
				`a line thread is on the diff of iterations 1 to ${String(pushes)}: ${JSON.stringify(pullContext)}`
			);
		}
		const files = this.diffs.get(this.headOf(id)) ?? [];
		const at = files.findIndex((f) => `/${f.path}` === where.filePath);
		const file = files[at];
		const line = fieldsOf(where.rightFileStart).line;
		if (file === undefined || on.changeTrackingId !== at + 1) {
			throw fault(`a line thread on a file the diff lacks: ${JSON.stringify(context)}`);
		}
		if (
			typeof line !== 'number' ||
			fieldsOf(where.rightFileEnd).line !== line ||
			!holds(file, line)
		) {
			throw fault(`a line thread on a line the diff lacks: ${JSON.stringify(context)}`);
		}
		return { path: file.path, line };
	}

	// Nightjar only closes a thread: any other change to one is a fault.
	private setThreadStatus(id: number, thread: number, body: unknown): AzureDevOpsReply {
		const found = this.threadsOf(id)[thread - 1];
		if (found === undefined) {
			return refusal(404, `TF401081: The thread ${String(thread)} was not found.`);
		}
		const got = fieldsOf(body);
		if (Object.keys(got).join() !== 'status' || got.status !== 'closed') {
			throw fault(`a thread update Nightjar may not send: ${JSON.stringify(body)}`);
		}
		found.status = 'closed';
		return json(200, { id: thread, status: found.status });
	}

	// The files a push changed against the commit its branch shares with the base, a page at a time.
	private renderChanges(id: number, iteration: number, search: URLSearchParams): AzureDevOpsReply {
		const commit = this.pushesTo(id)[iteration - 1];
		if (commit === undefined) {
			return refusal(404, `TF401178: The iteration ${String(iteration)} was not found.`);
		}
		const all = this.diffs.get(commit) ?? [];
		const skip = Number(search.get('$skip') ?? '0');
		const top = Number(search.get('$top') ?? '100');
		const more = skip + top < all.length;
		return json(200, {
			changeEntries: all.slice(skip, skip + top).map((f, i) => ({
				changeTrackingId: skip + i + 1,
				changeId: skip + i + 1,
				item: { path: `/${f.path}` },
				changeType: 'edit'
			})),
			...(more ? { nextSkip: skip + top, nextTop: top } : {})
		});
	}

	// The blocks of lines that differ in each file asked for, from the commit the branch shares with its base to a pushed one.
	private renderFileDiffs(body: unknown): AzureDevOpsReply {
		const got = fieldsOf(body);
		if (got.baseVersionCommit !== BASE_COMMIT) {
			throw fault(`a diff from ${String(got.baseVersionCommit)}, not from the base`);
		}
		const target = got.targetVersionCommit;
		const files = typeof target === 'string' ? this.diffs.get(target) : undefined;
		if (files === undefined) throw fault(`no diff to ${String(target)}`);
		const value = itemsOf(got.fileDiffParams).map((asked) => {
			const p = fieldsOf(asked);
			const file = files.find((f) => `/${f.path}` === p.path);
			return {
				path: p.path,
				originalPath: p.originalPath,
				lineDiffBlocks: (file?.hunks ?? []).map((h) => ({
					changeType: 'edit',
					originalLineNumberStart: h.from,
					originalLinesCount: h.to - h.from + 1,
					modifiedLineNumberStart: h.from,
					modifiedLinesCount: h.to - h.from + 1
				}))
			};
		});
		return json(200, { count: value.length, value });
	}

	private renderCommits(pull: FakePullRequest, search: URLSearchParams): AzureDevOpsReply {
		return this.renderBranchCommits(pull.sourceRefName.replace(/^refs\/heads\//, ''), search);
	}

	// The commits a branch holds, newest first; a branch's list is `$top` of its own, a pull request's `$top` and `$skip`.
	private renderBranchCommits(branch: string, search: URLSearchParams): AzureDevOpsReply {
		// newest first, as `git log` lists them
		const all = [...(this.branchCommits.get(branch) ?? [])].reverse();
		const skip = Number(search.get('$skip') ?? '0');
		const top = Number(search.get('$top') ?? search.get('searchCriteria.$top') ?? '100');
		const value = all.slice(skip, skip + top).map((c) => {
			const who = { name: 'Test', email: 'test@example.com', date: c.date };
			const cut = c.message.length > COMMIT_COMMENT_LIMIT;
			return {
				commitId: c.sha,
				author: who,
				committer: who,
				comment: c.message.slice(0, COMMIT_COMMENT_LIMIT),
				...(cut ? { commentTruncated: true } : {})
			};
		});
		return json(200, { count: value.length, value });
	}

	// What the Fleet's release cell asks of a repo's branches: the `release/` refs, whether a commit is on a branch, and a branch's newest commits.
	private branchAnswer(url: URL, route: string): AzureDevOpsReply {
		switch (route.toLowerCase()) {
			case 'refs': {
				this.query(url, { 'api-version': API, filter: 'heads/release/' });
				const value = [...this.heads]
					.filter(([branch]) => branch.startsWith('release/'))
					.map(([branch, objectId]) => ({ name: `refs/heads/${branch}`, objectId }));
				return json(200, { count: value.length, value });
			}
			case 'diffs/commits': {
				this.query(
					url,
					{ 'api-version': API, baseVersionType: 'branch', targetVersionType: 'commit' },
					['baseVersion', 'targetVersion']
				);
				const base = url.searchParams.get('baseVersion') ?? '';
				const target = url.searchParams.get('targetVersion') ?? '';
				const held =
					this.heads.get(base) === target ||
					(this.branchCommits.get(base) ?? []).some((c) => c.sha === target);
				return json(200, {
					aheadCount: held ? 0 : 1,
					behindCount: this.behindHeads.has(target) ? 1 : 0,
					commonCommit: BASE_COMMIT
				});
			}
			default: {
				this.query(
					url,
					{ 'api-version': API, 'searchCriteria.itemVersion.versionType': 'branch' },
					['searchCriteria.itemVersion.version', 'searchCriteria.$top']
				);
				const branch = url.searchParams.get('searchCriteria.itemVersion.version') ?? '';
				return this.renderBranchCommits(branch, url.searchParams);
			}
		}
	}

	// A commit on its own: its whole message.
	private renderWholeCommit(sha: string): AzureDevOpsReply {
		const found = [...this.branchCommits.values()].flat().find((c) => c.sha === sha);
		if (found === undefined) {
			return refusal(404, `TF401175: The commit ${sha} could not be found.`);
		}
		const who = { name: 'Test', email: 'test@example.com', date: found.date };
		return json(200, { commitId: found.sha, author: who, committer: who, comment: found.message });
	}

	private renderProject(): AzureDevOpsReply {
		const own = this.process;
		const templateName =
			'system' in own ? own.system : 'inherited' in own ? own.inherited : own.custom;
		const processTemplate = { templateName, templateTypeId: processId(own) };
		return json(200, { id: PROJECT_ID, name: this.project, capabilities: { processTemplate } });
	}

	// The backlog levels of the project's process, as Azure DevOps ranks them: Task 0, the requirement level, then the portfolio levels. An inherited process has its system process's; one uploaded as XML is shaped as Agile.
	private renderBacklogs(): AzureDevOpsReply {
		const own = this.process;
		const system: SystemProcess =
			'system' in own ? own.system : 'inherited' in own ? own.from : 'Agile';
		const level = (rank: number, ...types: string[]) => ({
			rank,
			workItemTypes: types.map((name) => ({ name }))
		});
		const requirement = {
			Agile: 'User Story',
			Scrum: 'Product Backlog Item',
			CMMI: 'Requirement',
			Basic: 'Issue'
		};
		return json(200, {
			portfolioBacklogs:
				system === 'Basic' ? [level(2, 'Epic')] : [level(3, 'Epic'), level(2, 'Feature')],
			requirementBacklog: level(1, requirement[system]),
			taskBacklog: level(0, 'Task')
		});
	}

	// A process by id: the project's own, or a system one.
	private renderProcess(id: string): AzureDevOpsReply {
		const own = this.process;
		const system = SYSTEM_PROCESSES.find((name) => processId({ system: name }) === id);
		const found: FakeProcess | null =
			system !== undefined ? { system } : processId(own) === id ? own : null;
		if (found === null) return refusal(404, `VS402805: Cannot find process ${id}.`);
		const none = '00000000-0000-0000-0000-000000000000';
		const shown =
			'system' in found
				? { name: found.system, customizationType: 'system', parentProcessTypeId: none }
				: 'inherited' in found
					? {
							name: found.inherited,
							customizationType: 'inherited',
							parentProcessTypeId: processId({ system: found.from })
						}
					: { name: found.custom, customizationType: 'custom', parentProcessTypeId: none };
		return json(200, { typeId: id, ...shown });
	}

	// The policy evaluations on a pull request, named as Azure Repos names its code review.
	private evaluations(artifactId: string): AzureDevOpsReply {
		const shape = /^vstfs:\/\/\/CodeReview\/CodeReviewId\/([^/]+)\/(\d+)$/.exec(artifactId);
		if (shape?.[1] !== PROJECT_ID) throw fault(`artifactId=${artifactId}`);
		const value = (this.policies.get(Number(shape[2])) ?? []).map((p, i) => ({
			evaluationId: guid(8000 + i),
			artifactId,
			status: p.status,
			configuration: {
				id: i + 1,
				isEnabled: true,
				isBlocking: true,
				type: { id: POLICY_TYPES[p.type] },
				settings: { ...(p.displayName === undefined ? {} : { displayName: p.displayName }) }
			},
			...(p.type === 'build' ? { context: this.buildContext(p) } : {})
		}));
		return json(200, { count: value.length, value });
	}

	// What a build validation policy says of its build.
	private buildContext(p: NewPolicy) {
		const errors = (p.preview?.errors ?? []).map((message) => ({ message }));
		return {
			buildDefinitionName: p.definition ?? 'app-ci',
			isExpired: p.isExpired === true,
			...(p.buildId === undefined ? {} : { buildId: p.buildId }),
			...(p.preview === undefined ? {} : { buildOutputPreview: { ...p.preview, errors } })
		};
	}

	// A build's timeline, or one of its logs as Azure DevOps answers it to Accept: application/json, its lines.
	private buildAnswer(id: number, logId: number | null): AzureDevOpsReply {
		const build = this.builds.get(id);
		if (build === undefined) {
			return refusal(404, `The requested build ${String(id)} could not be found.`);
		}
		if (logId !== null) {
			const log = build.logs.get(logId);
			if (log === undefined) return refusal(404, `Build log ${String(logId)} could not be found.`);
			const value = log.split('\n');
			return json(200, { count: value.length, value });
		}
		const records = build.records.map((r) => ({
			id: r.id,
			parentId: r.parentId,
			type: r.type,
			name: r.name,
			state: 'completed',
			result: r.result,
			order: r.order,
			log: r.logId === null ? null : { id: r.logId, type: 'Container' },
			issues: r.errors.map((message) => ({ type: 'error', category: 'General', message }))
		}));
		return json(200, { id: guid(6000 + id), records });
	}

	private pushesTo(id: number): string[] {
		return this.iterations.get(id) ?? [];
	}

	private threadsOf(id: number): PullThread[] {
		const list = this.threads.get(id) ?? [];
		this.threads.set(id, list);
		return list;
	}

	private listPulls(repo: Repository, search: URLSearchParams): AzureDevOpsReply {
		const source = search.get('searchCriteria.sourceRefName');
		const status = search.get('searchCriteria.status') ?? 'active';
		if (status !== 'active' && status !== 'completed')
			throw fault(`searchCriteria.status=${status}`);
		// a time range is of when each pull request closed, the only range Nightjar asks for
		const minTime = search.get('searchCriteria.minTime');
		const range = search.get('searchCriteria.queryTimeRangeType');
		if (minTime !== null && range !== 'closed') {
			throw fault('searchCriteria.minTime without searchCriteria.queryTimeRangeType=closed');
		}
		const closedSince = (p: FakePullRequest) => {
			if (minTime === null) return true;
			const closed = this.closedDates.get(p.pullRequestId);
			return closed !== undefined && Date.parse(closed) >= Date.parse(minTime);
		};
		// newest first, a page at a time; Azure Repos cuts a listed description short
		const skip = Number(search.get('$skip') ?? '0');
		const top = Number(search.get('$top') ?? '101');
		const shown = this.pulls.filter((p) => p.repository === repo.id && p.status === status);
		const value = shown
			.filter((p) => (source === null || p.sourceRefName === source) && closedSince(p))
			.reverse()
			.slice(skip, skip + top)
			.map((p) => ({ ...this.renderPull(p), description: p.description.slice(0, 400) }));
		return json(200, { count: value.length, value });
	}

	private createPull(repo: Repository, body: unknown): AzureDevOpsReply {
		const got = fieldsOf(body);
		const { sourceRefName, targetRefName, title, description, isDraft } = got;
		for (const name of Object.keys(got)) {
			if (!['sourceRefName', 'targetRefName', 'title', 'description', 'isDraft'].includes(name))
				throw fault(`a new pull request Nightjar may not send with ${name}`);
		}
		if (typeof sourceRefName !== 'string' || typeof targetRefName !== 'string')
			throw fault('a pull request names its sourceRefName and targetRefName');
		if (typeof title !== 'string' || typeof description !== 'string')
			throw fault('a pull request carries a title and a description');
		if (description.length > DESCRIPTION_LIMIT) {
			return refusal(
				400,
				'The pull request description is too long; it must be 4000 characters or less.'
			);
		}
		if (
			this.pulls.some(
				(p) =>
					p.repository === repo.id &&
					p.status === 'active' &&
					p.sourceRefName === sourceRefName &&
					p.targetRefName === targetRefName
			)
		) {
			return refusal(
				409,
				'TF401179: An active pull request for the source and target branch already exists.'
			);
		}
		const made: FakePullRequest = {
			pullRequestId: 100 + this.pulls.length + 1,
			repository: repo.id,
			sourceRefName,
			targetRefName,
			title,
			description,
			isDraft: isDraft === true,
			status: 'active',
			comments: []
		};
		this.pulls.push(made);
		const head = this.heads.get(sourceRefName.replace(/^refs\/heads\//, ''));
		this.iterations.set(made.pullRequestId, head === undefined ? [] : [head]);
		return json(201, this.renderPull(made));
	}

	// Only the title and description are Nightjar's to change: a pull request is never completed, abandoned or published.
	private updatePull(pull: FakePullRequest, body: unknown): AzureDevOpsReply {
		const got = fieldsOf(body);
		for (const name of Object.keys(got)) {
			if (!['title', 'description', 'isDraft'].includes(name))
				throw fault(`a pull request update Nightjar may not send: ${name}`);
		}
		const { description, title, isDraft } = got;
		// Nightjar publishes a draft, and never turns a pull request back into one
		if (isDraft !== undefined && isDraft !== false) {
			throw fault(
				`a pull request update Nightjar may not send: isDraft ${JSON.stringify(isDraft)}`
			);
		}
		if (typeof description === 'string' && description.length > DESCRIPTION_LIMIT) {
			return refusal(
				400,
				'The pull request description is too long; it must be 4000 characters or less.'
			);
		}
		const changed = {
			...pull,
			...(typeof description === 'string' ? { description } : {}),
			...(typeof title === 'string' ? { title } : {}),
			...(isDraft === false ? { isDraft } : {})
		};
		this.replacePull(changed);
		return json(200, this.renderPull(changed));
	}

	// Only a link to a pull request is Nightjar's to add this way: any other patch is a fault.
	private linkArtifact(id: number, body: unknown): AzureDevOpsReply {
		const item = this.items.get(id);
		if (item === undefined)
			return refusal(404, `TF401232: Work item ${String(id)} does not exist.`);
		if (!Array.isArray(body)) throw fault('a patch is a list of operations');
		const links = [...(this.artifacts.get(id) ?? [])];
		for (const item of itemsOf(body)) {
			const op = fieldsOf(item);
			const value = fieldsOf(op.value);
			const url = value.url;
			if (
				op.op !== 'add' ||
				op.path !== '/relations/-' ||
				value.rel !== 'ArtifactLink' ||
				typeof url !== 'string' ||
				!url.startsWith('vstfs:///Git/PullRequestId/')
			) {
				throw fault(`a patch Nightjar may not send: ${JSON.stringify(op)}`);
			}
			if (links.some((l) => l.toLowerCase() === url.toLowerCase())) {
				return refusal(
					400,
					`TF201036: You cannot add a link of this type: the link already exists.`
				);
			}
			links.push(url);
		}
		this.artifacts.set(id, links);
		const changed = { ...item, rev: item.rev + 1 };
		this.items.set(id, changed);
		return json(200, this.render(changed, undefined, false));
	}

	private replacePull(pull: FakePullRequest): void {
		const at = this.pulls.findIndex((p) => p.pullRequestId === pull.pullRequestId);
		this.pulls[at] = pull;
	}

	// A file uploaded as an attachment of a pull request, as its bytes: Azure Repos refuses a second of one name on the same pull request, and answers the address the file is fetched by.
	private attach(
		repoName: string,
		id: number,
		name: string,
		call: AzureDevOpsCall
	): AzureDevOpsReply {
		const repo = this.repositories.get(repoName.toLowerCase());
		if (repo === undefined) {
			return refusal(404, `TF401019: The Git repository ${repoName} does not exist.`);
		}
		const pull = this.pulls.find((p) => p.pullRequestId === id && p.repository === repo.id);
		if (pull === undefined)
			return refusal(404, 'TF401180: The requested pull request was not found.');
		if (!(call.body instanceof Uint8Array)) throw fault('an attachment is uploaded as its bytes');
		if (call.headers['Content-Type'] !== 'application/octet-stream') {
			throw fault('an attachment is uploaded as application/octet-stream');
		}
		const kept = this.attachments.get(id) ?? new Map<string, Uint8Array>();
		if (kept.has(name)) {
			return refusal(409, `An attachment named ${name} already exists on this pull request.`);
		}
		kept.set(name, Uint8Array.from(call.body));
		this.attachments.set(id, kept);
		return json(201, {
			id: kept.size,
			displayName: name,
			createdDate: this.tick(),
			author: this.identity(this.person),
			url: this.attachmentUrl(repo, id, name)
		});
	}

	private attachmentUrl(repo: Repository, id: number, name: string): string {
		return `https://dev.azure.com/${encodeURIComponent(this.organization)}/${PROJECT_ID}/_apis/git/repositories/${repo.id}/pullRequests/${String(id)}/attachments/${encodeURIComponent(name)}`;
	}

	// The bytes of the attachment `url` fetches, as a person opening it gets them; null when it fetches none.
	attachmentAt(url: string): Uint8Array | null {
		for (const repo of this.repositories.values()) {
			for (const [id, kept] of this.attachments) {
				for (const [name, bytes] of kept) {
					if (this.attachmentUrl(repo, id, name) === url) return bytes;
				}
			}
		}
		return null;
	}

	// The names of the files attached to a pull request, in the order they came.
	attachmentsOf(id: number): string[] {
		return [...(this.attachments.get(id)?.keys() ?? [])];
	}

	private artifactOf(pull: FakePullRequest): string {
		return `vstfs:///Git/PullRequestId/${PROJECT_ID}%2F${pull.repository}%2F${String(pull.pullRequestId)}`;
	}

	private renderRepository(repo: Repository) {
		const web = `https://dev.azure.com/${encodeURIComponent(this.organization)}/${encodeURIComponent(this.project)}/_git/${encodeURIComponent(repo.name)}`;
		return {
			id: repo.id,
			name: repo.name,
			project: { id: PROJECT_ID, name: this.project },
			remoteUrl: web,
			webUrl: web
		};
	}

	private renderPull(pull: FakePullRequest) {
		const repo = [...this.repositories.values()].find((r) => r.id === pull.repository);
		if (repo === undefined) throw fault('a pull request without its repo');
		const head = this.pushesTo(pull.pullRequestId).at(-1);
		const reviewers = [...(this.votes.get(pull.pullRequestId)?.values() ?? [])];
		return {
			pullRequestId: pull.pullRequestId,
			repository: this.renderRepository(repo),
			status: pull.status,
			title: pull.title,
			description: pull.description,
			sourceRefName: pull.sourceRefName,
			targetRefName: pull.targetRefName,
			...(this.forked.has(pull.pullRequestId)
				? { forkSource: { repository: { name: 'fork' } } }
				: {}),
			isDraft: pull.isDraft,
			...(this.closedDates.has(pull.pullRequestId)
				? { closedDate: this.closedDates.get(pull.pullRequestId) }
				: {}),
			mergeStatus: this.mergeStatuses.get(pull.pullRequestId) ?? 'succeeded',
			// each pull request opens a minute after the one before
			creationDate: new Date(Date.UTC(2026, 9, 30, 8, pull.pullRequestId)).toISOString(),
			...(head === undefined ? {} : { lastMergeSourceCommit: { commitId: head } }),
			...(pull.status === 'completed' &&
			(this.mergeCommits.has(pull.pullRequestId) || head !== undefined)
				? {
						lastMergeCommit: {
							commitId: this.mergeCommits.get(pull.pullRequestId) ?? head ?? ''
						}
					}
				: {}),
			reviewers: reviewers.map((r) => ({ ...this.identity(r.person.uniqueName), vote: r.vote })),
			createdBy: this.identity(this.person),
			artifactId: this.artifactOf(pull),
			url: `https://dev.azure.com/${encodeURIComponent(this.organization)}/_apis/git/repositories/${repo.id}/pullRequests/${String(pull.pullRequestId)}`
		};
	}

	// The query a call carries must be exactly `wanted`, besides the `optional` names.
	private query(url: URL, wanted: Record<string, string>, optional: readonly string[] = []) {
		for (const [name, value] of Object.entries(wanted)) {
			if (url.searchParams.get(name) !== value) throw fault(`${url.href} needs ${name}=${value}`);
		}
		for (const name of url.searchParams.keys()) {
			if (!(name in wanted) && !optional.includes(name))
				throw fault(`${url.href} takes no ${name}`);
		}
	}

	// The clauses Nightjar writes, joined by AND; any other WIQL is a fault, not an empty answer.
	private wiql(body: unknown): AzureDevOpsReply {
		const query = fieldsOf(body).query;
		if (typeof query !== 'string') throw fault('a WIQL call carries { query }');
		const shape = /^SELECT \[System\.Id\] FROM WorkItems WHERE (.+) ORDER BY \[System\.Id\]$/s.exec(
			query.trim()
		);
		if (!shape) throw fault(`WIQL of a shape not known: ${query}`);
		const clause = /\s*(?:AND\s+)?\[([\w.]+)\]\s+(=|CONTAINS)\s+('(?:[^']|'')*'|@project|@Me)\s*/y;
		const tests: ((item: WorkItem) => boolean)[] = [];
		const where = shape[1] ?? '';
		while (clause.lastIndex < where.length) {
			const at = clause.lastIndex;
			const found = clause.exec(where);
			if (!found) throw fault(`WIQL clause not known at "${where.slice(at)}"`);
			tests.push(this.clause(found[1] ?? '', found[2] ?? '', found[3] ?? ''));
		}
		const ids = [...this.items.values()].filter((i) => tests.every((t) => t(i))).map((i) => i.id);
		return json(200, {
			queryType: 'flat',
			workItems: ids.sort((a, b) => a - b).map((id) => ({ id, url: this.itemUrl(id) }))
		});
	}

	private clause(field: string, op: string, raw: string): (item: WorkItem) => boolean {
		if (raw === '@project') {
			if (field !== 'System.TeamProject' || op !== '=') throw fault(`@project with ${field}`);
			return () => true;
		}
		if (raw === '@Me') {
			if (field !== 'System.AssignedTo' || op !== '=') throw fault(`@Me with ${field}`);
			return this.clause(field, op, `'${this.person.replace(/'/g, "''")}'`);
		}
		const value = raw.slice(1, -1).replace(/''/g, "'").toLowerCase();
		const text = (item: WorkItem) => {
			const got = item.fields[field];
			const shown = typeof got === 'object' && got !== null ? fieldsOf(got).uniqueName : got;
			return typeof shown === 'string' ? shown.toLowerCase() : '';
		};
		if (op === 'CONTAINS' && field === 'System.Tags') {
			return (item) => tagList(item.fields['System.Tags']).some((t) => t.toLowerCase() === value);
		}
		// Contains on a Description finds the text anywhere in it, as stored
		if (op === 'CONTAINS' && field === 'System.Description') {
			return (item) => {
				const stored = item.fields['System.Description'];
				const shown = typeof stored === 'string' ? stored : '';
				return shown.replace(/&lt;/g, '<').replace(/&gt;/g, '>').toLowerCase().includes(value);
			};
		}
		if (op === '=' && ['System.WorkItemType', 'System.AssignedTo'].includes(field)) {
			return (item) => text(item) === value;
		}
		throw fault(`WIQL clause not known: [${field}] ${op} ${raw}`);
	}

	// Azure DevOps refuses $expand beside a field list; errorPolicy=omit puts a null for an id it cannot show.
	private batch(search: URLSearchParams): AzureDevOpsReply {
		const url = new URL(`https://dev.azure.com/?${search.toString()}`);
		this.query(url, { 'api-version': API }, ['ids', '$expand', 'fields', 'errorPolicy']);
		const expand = search.get('$expand');
		const fields = search.get('fields')?.split(',');
		if (expand !== null && fields !== undefined) {
			return refusal(
				400,
				'VS403062: The expand parameter can not be used with the fields parameter.'
			);
		}
		if (expand !== null && expand !== 'relations') throw fault(`$expand=${expand}`);
		const omit = search.get('errorPolicy');
		if (omit !== null && omit !== 'omit') throw fault(`errorPolicy=${omit}`);
		const ids = (search.get('ids') ?? '')
			.split(',')
			.filter((s) => s !== '')
			.map(Number);
		if (ids.length === 0 || ids.length > 200)
			throw fault(`ids takes 1 to 200 ids, not ${String(ids.length)}`);
		const value = [];
		for (const id of this.replyById ? [...ids].sort((x, y) => x - y) : ids) {
			const item = this.items.get(id);
			if (item === undefined && omit === null) {
				return refusal(
					404,
					`TF401232: Work item ${String(id)} does not exist, or you do not have permissions to read it.`
				);
			}
			value.push(item === undefined ? null : this.render(item, fields, expand !== null));
		}
		return json(200, { count: value.length, value });
	}

	// Only the tags, the assignee, dependency links and a move to a completed state are Nightjar's to write: any other patch is a fault.
	private patch(id: number, body: unknown): AzureDevOpsReply {
		const item = this.items.get(id);
		if (item === undefined)
			return refusal(404, `TF401232: Work item ${String(id)} does not exist.`);
		if (!Array.isArray(body)) throw fault('a patch is a list of operations');
		const fields = { ...item.fields };
		let description: string | undefined;
		let markdown = false;
		let retagged: readonly string[] | null = null;
		for (const item of itemsOf(body)) {
			const op = fieldsOf(item);
			const dependency = op.op === 'add' && op.path === '/relations/-' ? relation(op.value) : null;
			if (dependency?.rel === PREDECESSOR) {
				const blocker = this.items.get(dependency.id);
				if (blocker === undefined) {
					return refusal(404, `TF401232: Work item ${String(dependency.id)} does not exist.`);
				}
				this.precede(blocker.id, id);
				continue;
			}
			if ((op.op === 'add' || op.op === 'replace') && op.path === '/fields/System.Tags') {
				const tags: string[] = [];
				for (const tag of tagList(op.value)) {
					if (!tags.some((t) => t.toLowerCase() === tag.toLowerCase())) tags.push(tag);
				}
				if (tags.length === 0) delete fields['System.Tags'];
				else fields['System.Tags'] = tags.join('; ');
				retagged = tags;
			} else if (
				(op.op === 'add' || op.op === 'replace') &&
				op.path === '/fields/System.AssignedTo' &&
				typeof op.value === 'string' &&
				op.value !== ''
			) {
				fields['System.AssignedTo'] = this.identity(op.value);
			} else if (
				(op.op === 'add' || op.op === 'replace') &&
				op.path === '/fields/System.State' &&
				typeof op.value === 'string'
			) {
				const type = String(fields['System.WorkItemType']);
				const named = this.statesOf(type).find((s) => s.name === op.value);
				if (named === undefined) {
					return refusal(
						400,
						`TF401320: Rule Error for field State. Error code: InvalidListValue, ${op.value} is not a state of ${type}.`
					);
				}
				if (named.category !== 'Completed') {
					throw fault(`Nightjar moves a work item only to a completed state, not ${op.value}`);
				}
				fields['System.State'] = op.value;
				// Azure DevOps stamps the date its own rules set when an item reaches a completed state
				fields['Microsoft.VSTS.Common.ClosedDate'] ??= this.tick();
			} else if (
				(op.op === 'add' || op.op === 'replace') &&
				op.path === '/fields/System.Title' &&
				typeof op.value === 'string' &&
				op.value.trim() !== ''
			) {
				fields['System.Title'] = op.value;
			} else if (
				(op.op === 'add' || op.op === 'replace') &&
				op.path === '/fields/System.Description' &&
				typeof op.value === 'string'
			) {
				description = op.value;
			} else if (
				(op.op === 'add' || op.op === 'replace') &&
				op.path === '/multilineFieldsFormat/System.Description'
			) {
				markdown = typeof op.value === 'string' && op.value.toLowerCase() === 'markdown';
			} else {
				throw fault(`a patch Nightjar may not send: ${JSON.stringify(op)}`);
			}
		}
		// a description is stored as its format says: Markdown is kept as Azure DevOps keeps it, else as it came
		if (description !== undefined) {
			fields['System.Description'] = markdown ? storedMarkdown(description) : description;
		}
		this.items.set(id, {
			...this.get(id),
			rev: item.rev + 1,
			fields,
			...(description === undefined ? {} : { markdown })
		});
		this.touch(id);
		// the signed-in person's write is an update of theirs
		if (retagged !== null)
			this.noteTags(id, this.person, tagList(item.fields['System.Tags']), retagged);
		return json(200, this.render(this.get(id), undefined, false));
	}

	// A work item made with fields and a parent link, as Nightjar makes a Feature or Ticket; any other field is a fault.
	private create(type: string, body: unknown): AzureDevOpsReply {
		if (!Array.isArray(body)) throw fault('a work item is made from a list of operations');
		let title: string | undefined;
		let description: string | undefined;
		let markdown = false;
		let parent: number | undefined;
		for (const item of itemsOf(body)) {
			const op = fieldsOf(item);
			if (op.op !== 'add') throw fault(`a work item is made with add, not ${JSON.stringify(op)}`);
			const value = op.value;
			if (op.path === '/fields/System.Title' && typeof value === 'string') title = value;
			else if (op.path === '/fields/System.Description' && typeof value === 'string') {
				description = value;
			} else if (op.path === '/multilineFieldsFormat/System.Description') {
				markdown = typeof value === 'string' && value.toLowerCase() === 'markdown';
			} else if (op.path === '/relations/-' && relation(value)?.rel === PARENT) {
				parent = relation(value)?.id;
				if (parent === undefined || !this.items.has(parent)) {
					return refusal(404, `TF401232: Work item ${String(parent)} does not exist.`);
				}
			} else throw fault(`a field Nightjar may not make: ${JSON.stringify(op)}`);
		}
		if (title === undefined || title.trim() === '') {
			return refusal(400, 'TF401320: Rule Error for field Title. Error code: Required.');
		}
		const id = this.workItem({
			type,
			title,
			...(description === undefined ? {} : { description, html: !markdown })
		});
		if (parent !== undefined) this.addChild(parent, id);
		return json(200, this.render(this.get(id), undefined, true));
	}

	// Azure DevOps answers newest first unless asked otherwise, a page at a time.
	private comments(id: number, search: URLSearchParams): AzureDevOpsReply {
		const url = new URL(`https://dev.azure.com/?${search.toString()}`);
		this.query(url, { 'api-version': COMMENTS_API }, ['$top', 'order', 'continuationToken']);
		const all = [...(this.discussion.get(id) ?? [])];
		if (search.get('order') !== 'asc') all.reverse();
		const top = Number(search.get('$top') ?? '200');
		const from = Number(search.get('continuationToken') ?? '0');
		const page = all.slice(from, from + top);
		return json(200, {
			totalCount: all.length,
			count: page.length,
			comments: page.map((c) => this.renderComment(id, c)),
			...(from + top < all.length ? { continuationToken: String(from + top) } : {})
		});
	}

	private addComment(id: number, search: URLSearchParams, body: unknown): AzureDevOpsReply {
		const url = new URL(`https://dev.azure.com/?${search.toString()}`);
		this.query(url, { 'api-version': COMMENTS_API }, ['format']);
		const text = fieldsOf(body).text;
		if (typeof text !== 'string') throw fault('a comment carries { text }');
		const html = search.get('format') !== 'markdown';
		this.say(id, this.person, text, { html });
		const list = this.discussion.get(id) ?? [];
		const made = list[list.length - 1];
		if (made === undefined) throw fault('the comment was not kept');
		return json(200, this.renderComment(id, made));
	}

	// Azure DevOps lets a person update only their own comment; it keeps when the comment was made.
	private editComment(
		id: number,
		commentId: number,
		search: URLSearchParams,
		body: unknown
	): AzureDevOpsReply {
		const url = new URL(`https://dev.azure.com/?${search.toString()}`);
		this.query(url, { 'api-version': COMMENTS_API }, ['format']);
		const text = fieldsOf(body).text;
		if (typeof text !== 'string') throw fault('a comment carries { text }');
		const list = this.discussion.get(id) ?? [];
		const at = list.findIndex((c) => c.id === commentId);
		const found = list[at];
		if (found === undefined) {
			return refusal(404, `TF401321: Comment ${String(commentId)} does not exist.`);
		}
		if (found.author.id !== this.who(this.person).id) {
			return refusal(403, 'TF401322: Only the author of a comment may update it.');
		}
		const html = search.get('format') !== 'markdown';
		const changed = { ...found, text: html ? text : storedMarkdown(text), markdown: !html };
		this.discussion.set(id, list.with(at, changed));
		this.touch(id);
		return json(200, this.renderComment(id, changed));
	}

	// Three reads of the identity host: a person by sign-in name, the project's Contributors group by name, and a person by id with every group above them.
	private identities(search: URLSearchParams): AzureDevOpsReply {
		const url = new URL(`https://vssps.dev.azure.com/?${search.toString()}`);
		const contributors = `[${this.project}]\\Contributors`;
		if (search.get('searchFilter') === 'AccountName') {
			const name = search.get('filterValue') ?? '';
			this.query(url, {
				'api-version': API,
				searchFilter: 'AccountName',
				filterValue: name,
				queryMembership: 'None'
			});
			const person = this.people.get(name.toLowerCase());
			const value =
				person === undefined
					? []
					: [
							{
								id: person.id,
								descriptor: `Microsoft.IdentityModel.Claims.ClaimsIdentity;contoso\\${person.uniqueName}`,
								providerDisplayName: person.uniqueName,
								isContainer: false
							}
						];
			return json(200, { count: value.length, value });
		}
		if (search.has('searchFilter')) {
			this.query(url, {
				'api-version': API,
				searchFilter: 'General',
				filterValue: contributors,
				queryMembership: 'None'
			});
			return json(200, {
				count: 1,
				value: [
					{
						id: guid(9001),
						descriptor: CONTRIBUTORS,
						providerDisplayName: contributors,
						isContainer: true
					}
				]
			});
		}
		this.query(url, { 'api-version': API, identityIds: search.get('identityIds') ?? '' }, [
			'queryMembership'
		]);
		const ids = (search.get('identityIds') ?? '').split(',');
		const expanded = search.get('queryMembership') === 'ExpandedUp';
		const value = ids.map((id) => {
			const person = [...this.people.values()].find((p) => p.id === id);
			if (person === undefined) return null;
			// a person reaches Contributors through their team's group, so only an expanded read shows it
			const groups = person.contributor ? [TEAM, ...(expanded ? [CONTRIBUTORS] : [])] : [READERS];
			return {
				id: person.id,
				descriptor: `Microsoft.IdentityModel.Claims.ClaimsIdentity;contoso\\${person.uniqueName}`,
				providerDisplayName: person.uniqueName,
				isContainer: false,
				memberOf: groups
			};
		});
		return json(200, { count: value.length, value });
	}

	private render(item: WorkItem, fields: readonly string[] | undefined, relations: boolean) {
		const shown = fields
			? Object.fromEntries(Object.entries(item.fields).filter(([name]) => fields.includes(name)))
			: item.fields;
		return {
			id: item.id,
			rev: item.rev,
			fields: shown,
			...(item.markdown && 'System.Description' in shown
				? { multilineFieldsFormat: { 'System.Description': 'markdown' } }
				: {}),
			...(relations && item.links.length > 0
				? {
						relations: item.links.map((l) => ({
							rel: l.rel,
							url: this.itemUrl(l.id),
							attributes: { isLocked: false, name: l.rel === CHILD ? 'Child' : 'Other' }
						}))
					}
				: {}),
			url: this.itemUrl(item.id)
		};
	}

	private renderComment(workItemId: number, c: StoredComment) {
		const by = {
			id: c.author.id,
			displayName: c.author.uniqueName,
			uniqueName: c.author.uniqueName
		};
		return {
			workItemId,
			id: c.id,
			version: 1,
			text: c.text,
			format: c.markdown ? 'markdown' : 'html',
			createdBy: by,
			createdDate: c.createdDate,
			modifiedBy: by,
			modifiedDate: c.createdDate,
			isDeleted: false
		};
	}

	private identity(uniqueName: string) {
		const p = this.who(uniqueName);
		return { displayName: p.uniqueName, uniqueName: p.uniqueName, id: p.id };
	}

	// A person the organization knows; one it does not yet is added without Contributors.
	private who(uniqueName: string): Person {
		const found = this.people.get(uniqueName.toLowerCase());
		if (found) return found;
		this.join(uniqueName, { contributor: false });
		return this.who(uniqueName);
	}

	private link(from: number, rel: string, to: number): void {
		const item = this.get(from);
		this.get(to);
		this.items.set(from, { ...item, links: [...item.links, { rel, id: to }] });
		this.touch(from);
	}

	private itemUrl(id: number): string {
		return `https://dev.azure.com/${encodeURIComponent(this.organization)}/_apis/wit/workItems/${String(id)}`;
	}

	private get(id: number): WorkItem {
		const item = this.items.get(id);
		if (item === undefined) throw fault(`no work item ${String(id)}`);
		return item;
	}

	private tick(): string {
		this.clock += 60_000;
		return new Date(this.clock).toISOString();
	}
}

const CONTRIBUTORS = 'Microsoft.TeamFoundation.Identity;S-1-9-1551374245-1-contributors';
const TEAM = 'Microsoft.TeamFoundation.Identity;S-1-9-1551374245-2-team';
const READERS = 'Microsoft.TeamFoundation.Identity;S-1-9-1551374245-3-readers';
const PROJECT_ID = guid(4000);
// a system process has an id of its own in every organization; any other has this fake's one
const processId = (of: FakeProcess) =>
	guid('system' in of ? 4100 + SYSTEM_PROCESSES.indexOf(of.system) : 4200);
// the policy types, the same in every organization
const POLICY_TYPES = {
	build: '0609b952-1397-4640-95ec-e00a01b2c241',
	reviewers: 'fa4e907d-c16b-4a4c-9dfa-4906e5d171dd'
};
// the most characters Azure Repos keeps in a pull request's description
const DESCRIPTION_LIMIT = 4000;

// A thread's status: the one it was started with or set to, else active for a line comment and unknown for any other.
const statusOf = (t: PullThread) => t.status ?? (t.on === null ? 'unknown' : 'active');

// the commit every pull request's branch shares with its base, as this fake has it
const BASE_COMMIT = 'ba5e'.padEnd(40, '0');

// Whether the new side of a file's diff holds the line.
const holds = (file: FakeDiffFile, line: number) =>
	file.hunks.some((h) => h.from <= line && line <= h.to);

function tagList(value: unknown): string[] {
	if (typeof value !== 'string') return [];
	return value
		.split(';')
		.map((t) => t.trim())
		.filter((t) => t !== '');
}

// The link a patch adds: its type and the id its address names.
function relation(value: unknown): { rel: string; id: number } | null {
	const link = fieldsOf(value);
	if (typeof link.rel !== 'string' || typeof link.url !== 'string') return null;
	const id = /\/workItems\/(\d+)$/i.exec(link.url)?.[1];
	return id === undefined ? null : { rel: link.rel, id: Number(id) };
}
