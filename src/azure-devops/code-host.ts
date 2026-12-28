// Azure Repos as a Code host: never completes, abandons or publishes a pull request, nor sets a work item's state (docs/adr/0002).
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { z } from 'zod';
import { failedCheckBody } from '../check-output.js';
import type {
	BotPull,
	ChangeRequest,
	CodeHost,
	ConflictState,
	DraftRequest,
	DraftsListing,
	EvidenceLink,
	FailedCheck,
	Feedback,
	MergedNightjarPull,
	NightjarDraft,
	OpenPull,
	PostedReview,
	Pull,
	PullChecks,
	PullCommit,
	PullState,
	ChoiceQuestion,
	QuestionScope,
	PushProtection,
	ReleaseState,
	Review
} from '../code-host.js';
import { answerText, endsWithFooter, REPLY_ARTICLE, withFooter } from '../footer.js';
import { pushFault, type Env, type Run } from '../git.js';
import { DEFAULT_MARK } from '../signals.js';
import { logTail, wholeLog } from '../log-tail.js';
import { publishedByNightjar } from '../publish.js';
import { REFERENCES_MARK, splitReferences, unionLines } from '../references-block.js';
import { why } from '../say.js';
import {
	isReviewText,
	pickedIn,
	placeIssues,
	questionsWith,
	readQuestion,
	resolvedByLaterReview,
	reviewText,
	threadText,
	type AskedQuestion,
	type ThreadComment
} from '../review-threads.js';
import type { TicketReference } from '../tracker.js';
import { BRANCH_PREFIX } from '../worktree.js';
import { AzureDevOpsFailure, type AzureDevOpsApi, type Sending } from './api.js';
import { workItem } from './tracker.js';
import { AzureTrust, IdentityRefSchema, type IdentityRef } from './trust.js';

// Runs git with `extra` added to its environment, which is how the sign-in reaches it.
export type AzureGitRunner = (args: readonly string[], cwd: string, extra: Env) => Promise<Run>;

// How a Ticket reference is placed: linked as a work item of the repo's own organization, or as body text.
export type ReferencesAs = 'work items' | 'text';

// What the Azure Repos Code host reads from `factory.json`'s `codeHost`: its project and repo, and whom and which checks it trusts.
export interface AzureReposSettings {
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

const API = 'api-version=7.1';

// Azure Repos keeps no more of a pull request's description than this.
export const DESCRIPTION_LIMIT = 4000;

export { REFERENCES_MARK };

const CUT = '\n\n(Cut short: Azure Repos keeps 4000 characters of a description.)';

const PullSchema = z.looseObject({
	pullRequestId: z.int(),
	title: z.string().nullish(),
	description: z.string().nullish(),
	artifactId: z.string().nullish(),
	// notSet, queued, conflicts, succeeded, rejectedByPolicy or failure
	mergeStatus: z.string().nullish(),
	// active, abandoned or completed; a completed pull request was merged
	status: z.string().nullish(),
	// when a completed or abandoned pull request was closed
	closedDate: z.string().nullish(),
	// the commit a completed pull request left on its target branch
	lastMergeCommit: z.looseObject({ commitId: z.string() }).nullish(),
	repository: z.looseObject({
		id: z.string(),
		project: z.looseObject({ id: z.string() }).nullish()
	})
});

// a file attached to a pull request: the address it is fetched by
const AttachmentSchema = z.looseObject({ url: z.string() });

// `objectId` is the commit a branch's head is at
const RefsSchema = z.looseObject({
	value: z.array(z.looseObject({ name: z.string(), objectId: z.string().nullish() }))
});

// `aheadCount` is how many commits the target has that the base lacks
const DiffSchema = z.looseObject({ aheadCount: z.int() });

// how far a commit is from a branch: `behindCount` counts the branch's commits the commit lacks
const BehindSchema = z.looseObject({ behindCount: z.int() });

const PullsSchema = z.looseObject({ value: z.array(PullSchema) });

// a repo, by the name Azure Repos spells it with
const RepositorySchema = z.looseObject({ name: z.string() });

// the labels on a pull request
const LabelsSchema = z.looseObject({ value: z.array(z.looseObject({ name: z.string() })) });

const LinkedSchema = z.looseObject({ value: z.array(z.looseObject({ id: z.coerce.string() })) });

const ListedSchema = z.looseObject({
	value: z.array(
		z.looseObject({
			pullRequestId: z.int(),
			isDraft: z.boolean().nullish(),
			sourceRefName: z.string(),
			// set when the source branch is in a fork
			forkSource: z.unknown().optional()
		})
	)
});

// a completed or abandoned pull request as the list of them gives it, with when it closed
const ClosedListedSchema = z.looseObject({
	value: z.array(
		z.looseObject({
			pullRequestId: z.int(),
			sourceRefName: z.string(),
			closedDate: z.string().nullish(),
			forkSource: z.unknown().optional()
		})
	)
});

const ReviewerSchema = z.looseObject({ id: z.string(), vote: z.number().nullish() });

const DraftSchema = PullSchema.extend({
	title: z.string().nullish(),
	creationDate: z.string().nullish(),
	repository: z.looseObject({ id: z.string(), project: z.looseObject({ id: z.string() }) }),
	lastMergeSourceCommit: z.looseObject({ commitId: z.string() }).nullish(),
	// the branch it merges into, as `refs/heads/main`
	targetRefName: z.string().nullish(),
	reviewers: z.array(ReviewerSchema).nullish()
});

type Draft = z.infer<typeof DraftSchema>;

// Only `conflicts` and `succeeded` say anything: the other statuses mean Azure Repos has not decided or could not merge for another reason.
const conflictOf = (mergeStatus: string | null | undefined): ConflictState => {
	if (mergeStatus === 'conflicts') return 'yes';
	return mergeStatus === 'succeeded' ? 'no' : 'unknown';
};

const CommitRefSchema = z.looseObject({ commitId: z.string() }).nullish();

// Each push to a pull request is an iteration; the last one is its head. Its diff runs from the commit the branch and its base share to the push's own.
const IterationsSchema = z.looseObject({
	value: z.array(
		z.looseObject({
			id: z.int(),
			sourceRefCommit: CommitRefSchema,
			commonRefCommit: CommitRefSchema,
			targetRefCommit: CommitRefSchema
		})
	)
});

type Iteration = z.infer<typeof IterationsSchema>['value'][number];

// The files a push's diff changes, a page at a time: each with the id a thread on it names, and its path from the repo's root with a leading slash.
const ChangesSchema = z.looseObject({
	changeEntries: z
		.array(
			z.looseObject({
				changeTrackingId: z.int().nullish(),
				item: z.looseObject({ path: z.string().nullish() }).nullish(),
				originalPath: z.string().nullish(),
				// add, edit, rename, delete and others, as names joined by commas or as flags
				changeType: z.union([z.string(), z.number()]).nullish()
			})
		)
		.nullish(),
	nextSkip: z.int().nullish()
});

const FileDiffSchema = z.looseObject({
	path: z.string().nullish(),
	// the blocks of lines that differ; a block of type none differs in nothing
	lineDiffBlocks: z
		.array(
			z.looseObject({
				changeType: z.union([z.string(), z.number()]).nullish(),
				modifiedLineNumberStart: z.int().nullish(),
				modifiedLinesCount: z.int().nullish()
			})
		)
		.nullish()
});

const FileDiffsSchema = z.union([
	z.array(FileDiffSchema),
	z.looseObject({ value: z.array(FileDiffSchema) })
]);

// A file of the latest push's diff: the change Azure Repos tracks it by, its path as Azure Repos spells it, and the lines its new side holds.
interface DiffedFile {
	readonly change: number;
	readonly path: string;
	readonly lines: ReadonlySet<number>;
}

const PostedThreadSchema = z.looseObject({ id: z.int() });

const StatusesSchema = z.looseObject({
	value: z.array(
		z.looseObject({
			id: z.int(),
			// notSet, pending, succeeded, failed, error or notApplicable
			state: z.string(),
			description: z.string().nullish(),
			context: z.looseObject({ name: z.string(), genre: z.string().nullish() }),
			// none when it was posted to the pull request, not to one push
			iterationId: z.int().nullish(),
			creationDate: z.string().nullish(),
			updatedDate: z.string().nullish()
		})
	)
});

type Status = z.infer<typeof StatusesSchema>['value'][number];

// what a build validation policy shows of its build's failure
const PreviewSchema = z.looseObject({
	jobName: z.string().nullish(),
	taskName: z.string().nullish(),
	errors: z.array(z.looseObject({ message: z.string().nullish() })).nullish()
});

const BuildContextSchema = z.looseObject({
	buildId: z.int().nullish(),
	buildDefinitionName: z.string().nullish(),
	// the build ran on an earlier push
	isExpired: z.boolean().nullish(),
	buildOutputPreview: PreviewSchema.nullish()
});

type BuildContext = z.infer<typeof BuildContextSchema>;

const EvaluationsSchema = z.looseObject({
	value: z.array(
		z.looseObject({
			// queued, running, approved, rejected, notApplicable or broken
			status: z.string().nullish(),
			configuration: z.looseObject({
				type: z.looseObject({ id: z.string() }),
				settings: z.looseObject({ displayName: z.string().nullish() }).nullish()
			}),
			context: BuildContextSchema.nullish()
		})
	)
});

const IssueSchema = z.looseObject({ type: z.string().nullish(), message: z.string().nullish() });

const RecordSchema = z.looseObject({
	id: z.string(),
	parentId: z.string().nullish(),
	// Stage, Phase, Job, Task or Checkpoint
	type: z.string(),
	name: z.string(),
	result: z.string().nullish(),
	order: z.number().nullish(),
	log: z.looseObject({ id: z.int() }).nullish(),
	issues: z.array(IssueSchema).nullish()
});

type TimelineRecord = z.infer<typeof RecordSchema>;

const TimelineSchema = z.looseObject({ records: z.array(RecordSchema).nullish() });

const timelineOf = (text: string) => TimelineSchema.parse(JSON.parse(text));

// a build log asked for as JSON: its lines
const LogLinesSchema = z.looseObject({ value: z.array(z.string()) });

const ThreadCommentSchema = z.looseObject({
	// only within its thread
	id: z.int(),
	author: IdentityRefSchema.nullish(),
	content: z.string().nullish(),
	publishedDate: z.string().nullish(),
	// text, codeChange, or system for what Azure Repos writes itself, such as a vote or a push
	commentType: z.union([z.string(), z.number()]).nullish(),
	isDeleted: z.boolean().nullish()
});

const PositionSchema = z.looseObject({ line: z.int().nullish() }).nullish();

const ThreadSchema = z.looseObject({
	id: z.int(),
	isDeleted: z.boolean().nullish(),
	publishedDate: z.string().nullish(),
	// active or pending while it is open; fixed, wontFix, closed or byDesign once resolved; unknown for one with no status
	status: z.union([z.string(), z.number()]).nullish(),
	// the file a line comment is on, and where its line is on the head push
	threadContext: z
		.looseObject({
			filePath: z.string().nullish(),
			rightFileStart: PositionSchema,
			leftFileStart: PositionSchema
		})
		.nullish(),
	// Azure Repos' own notes about a system thread, each as { $type, $value }
	properties: z.record(z.string(), z.unknown()).nullish(),
	comments: z.array(ThreadCommentSchema).nullish()
});

type Thread = z.infer<typeof ThreadSchema>;

const ThreadsSchema = z.looseObject({ value: z.array(ThreadSchema) });

const ReviewersSchema = z.looseObject({
	reviewers: z
		.array(
			z.looseObject({
				id: z.string(),
				vote: z.number().nullish(),
				uniqueName: z.string().nullish(),
				displayName: z.string().nullish()
			})
		)
		.nullish()
});

const DatedSchema = z.looseObject({ date: z.string().nullish() }).nullish();

const CommitsSchema = z.looseObject({
	value: z.array(
		z.looseObject({
			commitId: z.string(),
			comment: z.string().nullish(),
			// a list cuts a long message short; the commit itself has it whole
			commentTruncated: z.boolean().nullish(),
			author: DatedSchema,
			committer: DatedSchema
		})
	)
});

const CommitSchema = z.looseObject({ comment: z.string().nullish() });

const ConnectionSchema = z.looseObject({ authenticatedUser: z.looseObject({ id: z.string() }) });

// The policy type of a build validation policy, the same in every organization.
const BUILD_POLICY = '0609b952-1397-4640-95ec-e00a01b2c241';

// The results Azure Pipelines shows as a red mark.
const RED = new Set(['failed', 'canceled', 'abandoned']);

const LISTED = 100;

// The most commits of one pull request that one read takes.
const COMMITS_PAGE = 500;

const system = (type: string | number | null | undefined) => type === 'system' || type === 3;

// Only a comment a person typed is feedback: not what Azure Repos writes for a push or a code change.
const typed = (type: string | number | null | undefined) =>
	type === undefined || type === null || type === 'text' || type === 1;

type Enum = string | number | null | undefined;

// A thread a person can still resolve: active (1) or pending (6).
const unresolved = (status: Enum) =>
	status === 'active' || status === 'pending' || status === 1 || status === 6;

// A resolved thread, by a person or by Nightjar (it closes an earlier Review's threads, `closed`): fixed (2), wontFix (3), closed (4) or byDesign (5). One with no status, or an unknown one, is not.
const resolved = (status: Enum) =>
	status === 'fixed' ||
	status === 'wontFix' ||
	status === 'closed' ||
	status === 'byDesign' ||
	status === 2 ||
	status === 3 ||
	status === 4 ||
	status === 5;

// A file the push deleted has no new side to put a thread on; Azure Repos flags a delete with 16.
const deleted = (type: Enum) =>
	typeof type === 'number' ? (type & 16) !== 0 : typeof type === 'string' && /delete/i.test(type);

// A block of the diff of type none (0) differs in nothing.
const differs = (type: Enum) => type !== 'none' && type !== 0;

// The most pages of a push's changed files one review reads.
const MAX_CHANGE_PAGES = 50;

// What a reviewer's vote is worth, as Azure Repos numbers it.
const WAITING_FOR_AUTHOR = '-5';
const REJECTED = '-10';

// A vote is feedback when it is one of these, and a request for changes when it is waiting for author. A rejection is feedback a Go answers; Nightjar does not start a round on it by itself.
const FEEDBACK_VOTES: Readonly<Record<string, string>> = {
	[WAITING_FOR_AUTHOR]: 'Waiting for author',
	[REJECTED]: 'Rejected'
};

// What a pull request's thread carries in its properties when Azure Repos wrote it for a vote.
const VOTE_THREAD = 'VoteUpdate';

const FEEDBACK_ID = /^(comment|review|check):(.+)$/;

// Azure Repos names a status by its genre and name; the genre is the service that posted it.
const statusName = (s: Status) =>
	s.context.genre ? `${s.context.genre}/${s.context.name}` : s.context.name;

// Whether a comment or a vote's text has words of a person to answer: Nightjar's own and empty ones have none.
const hasWords = (text: string | null | undefined): text is string =>
	typeof text === 'string' && text.trim() !== '' && !endsWithFooter(text);

const byTime = (a: { at: string }, b: { at: string }) => a.at.localeCompare(b.at);

// A piece of feedback and where it sits on the pull request, so a reply can find its thread.
interface Located {
	readonly feedback: Feedback;
	// set for a comment: its thread and its place in it
	readonly thread?: number;
	readonly comment?: number;
	// set for a comment in a thread Nightjar started to ask a person's issue with Choices, with a file or none: its answer goes in that thread as a reply to a Review thread's does, not quoting it
	readonly asked?: true;
	// set for a comment in a resolved Review thread (a thread on a file) that picks no Choice: it is no feedback (GLOSSARY.md, Feedback), though a reply may still find it
	readonly settled?: true;
}

// A vote Azure Repos noted in a thread of its own.
interface Vote {
	readonly thread: number;
	readonly result: string;
	readonly by: IdentityRef | null | undefined;
	readonly text: string | null | undefined;
	readonly at: string;
}

function propertyOf(thread: Thread, name: string): string | undefined {
	const parsed = z.looseObject({ $value: z.unknown() }).safeParse(thread.properties?.[name]);
	const value = parsed.success ? parsed.data.$value : undefined;
	return typeof value === 'string' ? value : undefined;
}

// A line comment's file, spelled from the repo's root, and its line; a line the head push no longer has is an older version's.
function placeOf(thread: Thread): Pick<Feedback, 'path' | 'line' | 'outdated'> {
	const file = thread.threadContext?.filePath;
	if (file == null) return {};
	const path = file.replace(/^\//, '');
	const where = thread.threadContext;
	const line = where?.rightFileStart?.line ?? where?.leftFileStart?.line;
	return line == null ? { path, outdated: true } : { path, line };
}

// The person's issue with Choices a thread asks in its first comment, on a file or with none, with that comment's id as a Feedback id names it; null for any other thread.
function askedIn(thread: Thread): (AskedQuestion & { readonly id: string }) | null {
	const [first] = [...(thread.comments ?? [])]
		.filter((c) => c.isDeleted !== true && !system(c.commentType))
		.sort((a, b) => a.id - b.id);
	if (first === undefined) return null;
	const asked = readQuestion(first.content ?? '');
	return asked === null
		? null
		: { id: `comment:${String(thread.id)}.${String(first.id)}`, ...asked };
}

// Every vote of the pull request's threads, oldest first.
function votesIn(threads: readonly Thread[]): Vote[] {
	const votes: Vote[] = [];
	for (const t of threads) {
		if (propertyOf(t, 'CodeReviewThreadType') !== VOTE_THREAD) continue;
		const result = propertyOf(t, 'CodeReviewVoteResult');
		const first = (t.comments ?? []).find((c) => c.isDeleted !== true && system(c.commentType));
		if (result === undefined || first === undefined) continue;
		votes.push({
			thread: t.id,
			result,
			by: first.author,
			text: first.content,
			at: first.publishedDate ?? t.publishedDate ?? ''
		});
	}
	return votes;
}

// a Pull check that names no job
const alone = (check: string, logTail: string): FailedCheck => ({
	check,
	job: '',
	step: '',
	logTail
});

const lines = (...texts: (string | null | undefined)[]) =>
	texts.filter((t): t is string => typeof t === 'string' && t.trim() !== '').join('\n');

// Asked for as JSON, a build log is its lines; else it is the text itself.
function logText(text: string): string {
	try {
		const parsed = LogLinesSchema.safeParse(JSON.parse(text));
		if (parsed.success) return parsed.data.value.join('\n');
	} catch {
		// plain text
	}
	return text;
}

// The record that failed, before one that was only cancelled, in the order the build ran them.
function firstRed(records: readonly TimelineRecord[]): TimelineRecord | undefined {
	const ran = [...records].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
	return ran.find((r) => r.result === 'failed') ?? ran.find((r) => RED.has(r.result ?? ''));
}

// A line `placeReferences` writes: a bullet.
const isReference = (line: string) => /^- \S/.test(line);

const split = (body: string) => splitReferences(body, isReference);

// A body in GitHub's syntax as Azure Repos shows it, which documents neither alerts nor `<details>` for a pull request: an alert's marker line goes, leaving a plain blockquote, and each fold becomes a bold line of its summary followed by its content. A body already rewritten comes out the same.
export function azureMarkdown(body: string): string {
	return body
		.replaceAll(/^> ?\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*\n/gm, '')
		.replaceAll(
			/<details(?:\s[^>]*)?>\s*<summary>([^<]*)<\/summary>/g,
			(_, summary: string) => `**${summary.trim()}**`
		)
		.replaceAll('\n\n</details>', '')
		.replaceAll('</details>', '');
}

// The body with its references, in Azure Repos' syntax and cut to what Azure Repos keeps; the references are never cut.
function join(body: string, lines: readonly string[]): string {
	const text = azureMarkdown(body);
	const tail = lines.length === 0 ? '' : `\n\n${REFERENCES_MARK}\n${lines.join('\n')}`;
	if (text.length + tail.length <= DESCRIPTION_LIMIT) return `${text}${tail}`;
	return `${text.slice(0, Math.max(0, DESCRIPTION_LIMIT - tail.length - CUT.length)).trimEnd()}${CUT}${tail}`;
}

// The built-in Code host for an Azure Repos repo: draft pull requests, Pull checks from Azure Pipelines, and Feedback from its threads.
export class AzureReposCodeHost implements CodeHost {
	private readonly project: string;
	private readonly repo: string;
	// where git pushes: the repo on Azure DevOps
	private readonly remote: string;
	// a finished build's failure never changes, so its timeline and log are read once
	private readonly builds = new Map<number, Omit<FailedCheck, 'check'>>();
	// a commit never changes, so its whole message is read once; a read that failed is dropped, to be tried again
	private readonly messages = new Map<string, Promise<string>>();
	// the merge commit of each completed pull request, which never changes
	private readonly merges = new Map<number, string>();
	// each pull request found not yet in release, and the release branch and head it was found against: until either moves, it still is not
	private readonly notYet = new Map<number, { readonly branch: string; readonly head: string }>();
	// the signed-in identity's id, read once
	private signedInId: Promise<string> | undefined;
	// the Tracker's rule for whose words reach the Coding agent
	private readonly trust: AzureTrust;
	// how many screenshots it has uploaded, which keeps each upload's name its own
	private uploads = 0;
	// the lower-cased names whose failed statuses are feedback
	private readonly trustedChecks: ReadonlySet<string>;

	constructor(
		private readonly api: AzureDevOpsApi,
		private readonly settings: AzureReposSettings,
		private readonly git: AzureGitRunner,
		// a spec pushes to a folder instead
		remote?: string
	) {
		this.project = encodeURIComponent(settings.project);
		this.repo = encodeURIComponent(settings.repo);
		this.remote = remote ?? api.at(`${this.project}/_git/${this.repo}`);
		this.trust = new AzureTrust(api, settings.project, settings.trusted);
		this.trustedChecks = new Set(
			(settings.trustedChecks ?? ['Azure Pipelines']).map((name) => name.toLowerCase())
		);
		this.branchPrefixes = settings.branchPrefixes ?? [BRANCH_PREFIX];
	}

	readonly branchPrefixes: readonly string[];

	private at(path: string): string {
		return this.api.at(`${this.project}/_apis/git/repositories/${this.repo}/${path}`);
	}

	private pullUrl(id: number): string {
		return this.api.at(`${this.project}/_git/${this.repo}/pullrequest/${String(id)}`);
	}

	private toPull = (raw: z.infer<typeof PullSchema>): Pull => ({
		id: raw.pullRequestId,
		url: this.pullUrl(raw.pullRequestId)
	});

	// Reads the repo, so a run that cannot reach it stops before it builds anything.
	async check(): Promise<void> {
		await this.api.call(`read the repo ${this.settings.repo}`, {
			method: 'GET',
			url: this.api.at(`${this.project}/_apis/git/repositories/${this.repo}?${API}`)
		});
	}

	// The repo's name as Azure Repos spells it, which may differ in case from the name it was asked by; null when the project has no repo by that name.
	async spelledName(): Promise<string | null> {
		try {
			const got = await this.api.parse(
				`read the repo ${this.settings.repo}`,
				{
					method: 'GET',
					url: this.api.at(`${this.project}/_apis/git/repositories/${this.repo}?${API}`)
				},
				RepositorySchema
			);
			return got.name;
		} catch (fault) {
			if (fault instanceof AzureDevOpsFailure && fault.status === 404) return null;
			throw fault;
		}
	}

	// The sign-in rides in git's environment as a header for Azure DevOps alone, never in a URL or a config file.
	private async signedIn(): Promise<Env> {
		return {
			GIT_TERMINAL_PROMPT: '0',
			GIT_CONFIG_COUNT: '2',
			GIT_CONFIG_KEY_0: 'http.https://dev.azure.com/.extraHeader',
			GIT_CONFIG_VALUE_0: `Authorization: ${await this.api.signIn.authorization()}`,
			// no credential helper asks a person for a password, or stores one
			GIT_CONFIG_KEY_1: 'credential.helper',
			GIT_CONFIG_VALUE_1: ''
		};
	}

	async push(folder: string, branch: string): Promise<void> {
		const args = ['push', '-q', this.remote, `HEAD:refs/heads/${branch}`];
		let got = await this.git(args, folder, await this.signedIn());
		if (got.missing) throw new AzureDevOpsFailure('git is not on the PATH.');
		if (!got.ok) {
			// a token from az lasts an hour, and a run may outlast it
			await this.api.signIn.refresh();
			got = await this.git(args, folder, await this.signedIn());
		}
		if (!got.ok) {
			throw new AzureDevOpsFailure(
				`git could not push ${branch} to Azure Repos: ${pushFault(got.err)}`
			);
		}
	}

	// Azure Repos' Advanced Security push protection is a setting Nightjar does not read, so it cannot tell, and `nightjar doctor` says nothing.
	pushProtection(): Promise<PushProtection> {
		return Promise.resolve('unknown');
	}

	async openPull(branch: string): Promise<Pull | null> {
		const query = new URLSearchParams({
			'searchCriteria.sourceRefName': `refs/heads/${branch}`,
			'searchCriteria.status': 'active'
		});
		const got = await this.api.parse(
			`find the pull request of ${branch}`,
			{ method: 'GET', url: this.at(`pullrequests?${query.toString()}&${API}`) },
			PullsSchema
		);
		const first = got.value[0];
		return first ? this.toPull(first) : null;
	}

	async createDraft(request: DraftRequest): Promise<Pull> {
		const made = await this.api.parse(
			`open a pull request for ${request.head}`,
			{
				method: 'POST',
				url: this.at(`pullrequests?${API}`),
				body: {
					sourceRefName: `refs/heads/${request.head}`,
					targetRefName: `refs/heads/${request.base}`,
					title: request.title,
					description: join(request.body.trimEnd(), []),
					isDraft: true
				}
			},
			PullSchema
		);
		return this.toPull(made);
	}

	private read(pull: Pull) {
		return this.api.parse(
			`read pull request ${String(pull.id)}`,
			{ method: 'GET', url: this.at(`pullrequests/${String(pull.id)}?${API}`) },
			PullSchema
		);
	}

	private async setBody(pull: Pull, description: string): Promise<void> {
		await this.api.call(`update pull request ${String(pull.id)}`, {
			method: 'PATCH',
			url: this.at(`pullrequests/${String(pull.id)}?${API}`),
			body: { description }
		});
	}

	// The Nightjar mark as a pull request label. Azure Repos refuses a label the pull request already has, so the labels are read first and the mark is added only when it is missing.
	async markPull(pull: Pull): Promise<void> {
		const n = String(pull.id);
		const mark = this.settings.mark ?? DEFAULT_MARK;
		const have = await this.api.parse(
			`read the labels of pull request ${n}`,
			{ method: 'GET', url: this.at(`pullRequests/${n}/labels?${API}`) },
			LabelsSchema
		);
		if (have.value.some((l) => l.name.toLowerCase() === mark.toLowerCase())) return;
		await this.api.call(`label pull request ${n} ${mark}`, {
			method: 'POST',
			url: this.at(`pullRequests/${n}/labels?${API}`),
			body: { name: mark }
		});
	}

	async editBody(pull: Pull, body: string): Promise<void> {
		// `body` may hold references blocks already, as a body read back does: the one block is made from both
		const given = split(body);
		const { lines } = split((await this.read(pull)).description ?? '');
		await this.setBody(pull, join(given.text, unionLines(lines, given.lines)));
	}

	async conflicts(pull: Pull): Promise<ConflictState> {
		return conflictOf((await this.read(pull)).mergeStatus);
	}

	// Azure Repos calls a merged pull request completed; an abandoned one was closed without merging.
	async pullState(pull: Pull): Promise<PullState> {
		const { status, closedDate, title } = await this.read(pull);
		const merged = status === 'completed';
		return {
			merged,
			...(merged && closedDate != null ? { mergedAt: closedDate } : {}),
			...(title == null ? {} : { title }),
			commits: await this.commits(pull)
		};
	}

	// The repo's newest `release/` branch: the one whose name sorts last with its numbers read as numbers (`release/2026.10` after `release/2026.9`), or null when it has none.
	private async newestRelease(): Promise<{ name: string; head: string | null } | null> {
		const got = await this.api.parse(
			`list the release branches of ${this.settings.repo}`,
			{ method: 'GET', url: this.at(`refs?filter=${encodeURIComponent('heads/release/')}&${API}`) },
			RefsSchema
		);
		const branches = got.value
			.map((r) => ({ name: r.name.replace(/^refs\/heads\//, ''), head: r.objectId ?? null }))
			.filter((b) => b.name.startsWith('release/'));
		return (
			branches.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).at(-1) ??
			null
		);
	}

	// Whether the merged pull request's change is on the newest release branch (docs/adr/0023): its merge commit is reachable from the branch, or a commit on the branch's last page names it, as `git cherry-pick -x` does with `(cherry picked from commit <id>)`, read whole where the list cut its message short. A pull request with no merge commit is not yet. Read-only: the cherry-pick is the person's.
	async releaseState(pull: Pull): Promise<ReleaseState> {
		const newest = await this.newestRelease();
		if (newest === null) return 'no release branch';
		const branch = newest.name;
		// only the branch list is read again while the branch's head has not moved since this pull request was found not yet in it
		const seen = this.notYet.get(pull.id);
		if (seen?.branch === branch && seen.head === newest.head) return 'not yet';
		let merge = this.merges.get(pull.id);
		if (merge === undefined) {
			merge = (await this.read(pull)).lastMergeCommit?.commitId;
			if (merge === undefined) return 'not yet';
			this.merges.set(pull.id, merge);
		}
		const state = await this.releasedAs(branch, merge);
		if (state === 'not yet' && newest.head !== null) {
			this.notYet.set(pull.id, { branch, head: newest.head });
		} else {
			this.notYet.delete(pull.id);
		}
		return state;
	}

	// Whether the merge commit is on the release branch: reachable from it, or named by a cherry-pick on its last page.
	private async releasedAs(branch: string, merge: string): Promise<ReleaseState> {
		const diff = await this.api.parse(
			`compare ${merge.slice(0, 7)} with ${branch}`,
			{
				method: 'GET',
				url: this.at(
					`diffs/commits?baseVersion=${encodeURIComponent(branch)}&baseVersionType=branch&targetVersion=${encodeURIComponent(merge)}&targetVersionType=commit&${API}`
				)
			},
			DiffSchema
		);
		if (diff.aheadCount === 0) return 'in release';
		const onBranch = await this.api.parse(
			`list the newest commits of ${branch}`,
			{
				method: 'GET',
				url: this.at(
					`commits?searchCriteria.itemVersion.version=${encodeURIComponent(branch)}&searchCriteria.itemVersion.versionType=branch&searchCriteria.$top=${String(COMMITS_PAGE)}&${API}`
				)
			},
			CommitsSchema
		);
		for (const c of onBranch.value) {
			// the list cuts a long message short, and `-x` puts its line last: such a commit is read whole
			const message =
				c.commentTruncated === true ? await this.wholeMessage(c.commitId) : (c.comment ?? '');
			if (message.includes(merge)) return 'in release';
		}
		return 'not yet';
	}

	async placeReferences(pull: Pull, references: readonly TicketReference[]): Promise<void> {
		if (this.settings.referencesAs === 'work items') {
			await this.linkWorkItems(pull, references);
			return;
		}
		const { text, lines } = split((await this.read(pull)).description ?? '');
		const added = references.map((r) => `- ${r.text}`).filter((l) => !lines.includes(l));
		if (added.length === 0) return;
		await this.setBody(pull, join(text, [...new Set([...lines, ...added])]));
	}

	// Links each work item not linked yet, through an artifact link on the work item, as Azure Repos does itself.
	private async linkWorkItems(pull: Pull, references: readonly TicketReference[]): Promise<void> {
		if (references.length === 0) return;
		const raw = await this.read(pull);
		const artifact =
			raw.artifactId ??
			`vstfs:///Git/PullRequestId/${raw.repository.project?.id ?? ''}%2F${raw.repository.id}%2F${String(raw.pullRequestId)}`;
		const linked = await this.api.parse(
			`read the work items of pull request ${String(pull.id)}`,
			{ method: 'GET', url: this.at(`pullRequests/${String(pull.id)}/workitems?${API}`) },
			LinkedSchema
		);
		const done = new Set(linked.value.map((w) => w.id));
		for (const { id } of references) {
			if (done.has(id)) continue;
			done.add(id);
			await this.api.call(`link work item ${id} to pull request ${String(pull.id)}`, {
				method: 'PATCH',
				url: this.api.at(`_apis/wit/workitems/${String(workItem(id))}?${API}`),
				contentType: 'application/json-patch+json',
				body: [
					{
						op: 'add',
						path: '/relations/-',
						value: { rel: 'ArtifactLink', url: artifact, attributes: { name: 'Pull Request' } }
					}
				]
			});
		}
	}

	async comment(pull: Pull, body: string): Promise<void> {
		await this.api.call(`comment on pull request ${String(pull.id)}`, {
			method: 'POST',
			url: this.at(`pullRequests/${String(pull.id)}/threads?${API}`),
			body: { comments: [{ parentCommentId: 0, content: body, commentType: 1 }] }
		});
	}

	// Azure Repos keeps a file on the pull request itself, so each screenshot is uploaded as an attachment of the branch's open pull request and linked by the address Azure Repos answers; no ref is pushed (docs/adr/0025). With no pull request open yet it attaches nothing and answers no file, and the build asks again once its draft is open. Each upload gets a name of its own, so a later build's screenshot never meets an earlier one of the same file. A file it cannot read or upload is answered with why; it never throws.
	async attachEvidence(
		folder: string,
		branch: string,
		files: readonly string[]
	): Promise<EvidenceLink[]> {
		if (files.length === 0) return [];
		let pull: Pull | null;
		try {
			pull = await this.openPull(branch);
		} catch (fault) {
			return files.map((file) => ({ file, why: why(fault) }));
		}
		if (pull === null) return [];
		const n = String(pull.id);
		const links: EvidenceLink[] = [];
		for (const file of files) {
			this.uploads += 1;
			const name = `${Date.now().toString(36)}-${this.uploads.toString(36)}-${basename(file)}`;
			try {
				const bytes = await readFile(file);
				const got = await this.api.parse(
					`attach ${basename(file)} to pull request ${n}`,
					{
						method: 'POST',
						url: this.at(`pullRequests/${n}/attachments/${encodeURIComponent(name)}?${API}`),
						bytes
					},
					AttachmentSchema
				);
				links.push({ file, url: got.url });
			} catch (fault) {
				links.push({ file, why: why(fault) });
			}
		}
		return links;
	}

	// Azure Repos publishes a draft by setting it out of draft.
	async publish(pull: Pull): Promise<void> {
		await this.api.call(`publish pull request ${String(pull.id)}`, {
			method: 'PATCH',
			url: this.at(`pullrequests/${String(pull.id)}?${API}`),
			body: { isDraft: false }
		});
	}

	// The active pull requests from this repo's own branches, draft or not, oldest first: Azure Repos numbers pull requests as they are made.
	private async activePulls(
		what: string
	): Promise<{ id: number; branch: string; draft: boolean }[]> {
		const found: { id: number; branch: string; draft: boolean }[] = [];
		for (let skip = 0; ; skip += LISTED) {
			const query = new URLSearchParams({
				'searchCriteria.status': 'active',
				$top: String(LISTED),
				$skip: String(skip)
			});
			const page = await this.api.parse(
				what,
				{ method: 'GET', url: this.at(`pullrequests?${query.toString()}&${API}`) },
				ListedSchema
			);
			for (const p of page.value) {
				const branch = p.sourceRefName.replace(/^refs\/heads\//, '');
				if (p.forkSource != null || branch === p.sourceRefName) continue;
				found.push({ id: p.pullRequestId, branch, draft: p.isDraft === true });
			}
			if (page.value.length < LISTED) break;
		}
		return found.sort((a, b) => a.id - b.id);
	}

	// Azure Repos calls a merged pull request completed, and lists those closed at or after a time by itself; only one from this repo's own Nightjar branches is read again for its whole description, which the list cuts short.
	async mergedNightjarPulls(since: string): Promise<MergedNightjarPull[]> {
		const found: MergedNightjarPull[] = [];
		for (let skip = 0; ; skip += LISTED) {
			const query = new URLSearchParams({
				'searchCriteria.status': 'completed',
				'searchCriteria.queryTimeRangeType': 'closed',
				'searchCriteria.minTime': since,
				$top: String(LISTED),
				$skip: String(skip)
			});
			const page = await this.api.parse(
				"list Nightjar's merged pull requests",
				{ method: 'GET', url: this.at(`pullrequests?${query.toString()}&${API}`) },
				ClosedListedSchema
			);
			for (const p of page.value) {
				const branch = p.sourceRefName.replace(/^refs\/heads\//, '');
				if (p.forkSource != null || branch === p.sourceRefName) continue;
				if (!this.branchPrefixes.some((prefix) => branch.startsWith(prefix))) continue;
				const pull: Pull = { id: p.pullRequestId, url: this.pullUrl(p.pullRequestId) };
				if (p.closedDate != null && Date.parse(p.closedDate) < Date.parse(since)) continue;
				const { description, closedDate } = await this.read(pull);
				const at = closedDate ?? p.closedDate;
				if (at == null) continue;
				found.push({ pull, branch, body: description ?? '', mergedAt: at });
			}
			if (page.value.length < LISTED) break;
		}
		return found.sort((a, b) => Date.parse(b.mergedAt) - Date.parse(a.mergedAt));
	}

	// Open draft pull requests from this repo's own Nightjar branches, oldest first, and those Nightjar published itself.
	async nightjarDrafts(listing: DraftsListing = {}): Promise<NightjarDraft[]> {
		const listed = await this.activePulls("list Nightjar's draft pull requests");
		const drafts: NightjarDraft[] = [];
		for (const { id, branch, draft } of listed) {
			if (!this.branchPrefixes.some((prefix) => branch.startsWith(prefix))) continue;
			// one out of draft is Nightjar's only when its own body says it published it; the list cuts a description short
			if (!draft) {
				const read = await this.read({ id, url: this.pullUrl(id) });
				if (!publishedByNightjar(read.description ?? '')) continue;
			}
			drafts.push(await this.draft(id, branch, listing));
		}
		return drafts;
	}

	// Open pull requests, draft or not, from this repo's own branches that start with `prefix`, oldest first.
	async openPulls(prefix: string): Promise<OpenPull[]> {
		const listed = await this.activePulls('list the open pull requests');
		const found: OpenPull[] = [];
		for (const { id, branch } of listed) {
			if (!branch.startsWith(prefix)) continue;
			const pull: Pull = { id, url: this.pullUrl(id) };
			// the list cuts a description short
			const { title, description } = await this.read(pull);
			const headCommit = (await this.headPush(id))?.sourceRefCommit?.commitId;
			found.push({
				pull,
				branch,
				...(title == null ? {} : { title }),
				body: description ?? '',
				...(headCommit === undefined ? {} : { headCommit }),
				commits: await this.commits(pull),
				changesRequested: await this.changesRequested(pull)
			});
		}
		return found;
	}

	// The commits of a pull request's branch that its base lacks, oldest first, each with its whole message and its committer's time.
	private async commits(pull: Pull): Promise<PullCommit[]> {
		const n = String(pull.id);
		// one page: a branch with more commits than this is no branch for one run
		const got = await this.api.parse(
			`list the commits of pull request ${n}`,
			{
				method: 'GET',
				url: this.at(`pullRequests/${n}/commits?$top=${String(COMMITS_PAGE)}&${API}`)
			},
			CommitsSchema
		);
		const commits: PullCommit[] = [];
		for (const c of got.value) {
			const cut = c.commentTruncated === true;
			commits.push({
				id: c.commitId,
				message: cut ? await this.wholeMessage(c.commitId) : (c.comment ?? ''),
				at: c.committer?.date ?? c.author?.date ?? ''
			});
		}
		// by time, whichever way Azure Repos lists them
		return commits.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || 0);
	}

	private wholeMessage(commitId: string): Promise<string> {
		let message = this.messages.get(commitId);
		if (message === undefined) {
			message = this.api
				.parse(
					`read commit ${commitId.slice(0, 7)}`,
					{ method: 'GET', url: this.at(`commits/${encodeURIComponent(commitId)}?${API}`) },
					CommitSchema
				)
				.then((got) => got.comment ?? '');
			this.messages.set(commitId, message);
			message.catch(() => this.messages.delete(commitId));
		}
		return message;
	}

	// Every vote of waiting for author, oldest first, as a request for changes.
	private async changesRequested(pull: Pull): Promise<ChangeRequest[]> {
		const found: ChangeRequest[] = [];
		for (const v of votesIn(await this.threads(pull))) {
			if (v.result !== WAITING_FOR_AUTHOR) continue;
			const { name, trusted } = await this.trust.person(v.by);
			found.push({ id: `review:${String(v.thread)}`, author: name, at: v.at, trusted });
		}
		return found;
	}

	// The last push to a pull request, which is its head.
	private async headPush(id: number) {
		const n = String(id);
		const pushes = await this.api.parse(
			`read the pushes to pull request ${n}`,
			{ method: 'GET', url: this.at(`pullRequests/${n}/iterations?${API}`) },
			IterationsSchema
		);
		return [...pushes.value].sort((a, b) => a.id - b.id).at(-1);
	}

	// The list cuts a description short, so each draft is read whole.
	private async draft(id: number, branch: string, listing: DraftsListing): Promise<NightjarDraft> {
		const n = String(id);
		const raw = await this.api.parse(
			`read pull request ${n}`,
			{ method: 'GET', url: this.at(`pullrequests/${n}?${API}`) },
			DraftSchema
		);
		const { headCommit, checks, count } = await this.headChecks(raw);
		const pull = this.toPull(raw);
		return {
			pull,
			branch,
			headCommit,
			body: raw.description ?? '',
			checks,
			personEngaged: await this.personEngaged(raw),
			...(raw.creationDate == null ? {} : { openedAt: raw.creationDate }),
			checkCount: count,
			conflicts: conflictOf(raw.mergeStatus),
			...(listing.commits === true ? { commits: await this.commits(pull) } : {})
		};
	}

	// The head commit of a pull request, and the Pull checks on it: its statuses and its build validation policies.
	private async headChecks(
		raw: Draft
	): Promise<{ headCommit: string; checks: PullChecks; count: number }> {
		const head = await this.headPush(raw.pullRequestId);
		const statuses = await this.statusChecks(raw.pullRequestId, head?.id);
		const policies = await this.policyChecks(raw);
		return {
			headCommit: head?.sourceRefCommit?.commitId ?? raw.lastMergeSourceCommit?.commitId ?? '',
			checks: {
				pending: statuses.checks.pending || policies.checks.pending,
				failed: [...policies.checks.failed, ...statuses.checks.failed]
			},
			count: statuses.count + policies.count
		};
	}

	// Open pull requests from this repo's own branches under any of `prefixes`, oldest first, with the Pull checks on each head commit; activePulls leaves out a fork's.
	async botPulls(prefixes: readonly string[]): Promise<BotPull[]> {
		const listed = await this.activePulls('list the open pull requests');
		const found: BotPull[] = [];
		for (const { id, branch } of listed) {
			if (!prefixes.some((prefix) => branch.startsWith(prefix))) continue;
			const raw = await this.api.parse(
				`read pull request ${String(id)}`,
				{ method: 'GET', url: this.at(`pullrequests/${String(id)}?${API}`) },
				DraftSchema
			);
			const { headCommit, checks } = await this.headChecks(raw);
			const behind = await this.behindOf(raw.targetRefName, headCommit);
			found.push({
				pull: this.toPull(raw),
				title: raw.title ?? '',
				branch,
				headCommit,
				checks,
				...behind
			});
		}
		return found;
	}

	// Whether the base branch holds commits the head lacks; left out when the base or the head is unknown, so the pull request counts as up to date.
	private async behindOf(
		target: string | null | undefined,
		head: string
	): Promise<{ behind?: boolean }> {
		const base = target?.replace(/^refs\/heads\//, '') ?? '';
		if (base === '' || head === '') return {};
		const diff = await this.api.parse(
			`compare ${head.slice(0, 7)} with ${base}`,
			{
				method: 'GET',
				url: this.at(
					`diffs/commits?baseVersion=${encodeURIComponent(base)}&baseVersionType=branch&targetVersion=${encodeURIComponent(head)}&targetVersionType=commit&${API}`
				)
			},
			BehindSchema
		);
		return { behind: diff.behindCount > 0 };
	}

	// The latest status of each name, on the head push or on the pull request itself.
	private async latestStatuses(id: number, head: number | undefined): Promise<Status[]> {
		const got = await this.api.parse(
			`read the statuses of pull request ${String(id)}`,
			{ method: 'GET', url: this.at(`pullRequests/${String(id)}/statuses?${API}`) },
			StatusesSchema
		);
		const latest = new Map<string, Status>();
		for (const s of got.value) {
			if (head !== undefined && s.iterationId != null && s.iterationId !== head) continue;
			const known = latest.get(statusName(s));
			if (known === undefined || s.id > known.id) latest.set(statusName(s), s);
		}
		return [...latest.values()];
	}

	private async statusChecks(
		id: number,
		head: number | undefined
	): Promise<{ checks: PullChecks; count: number }> {
		const current = await this.latestStatuses(id, head);
		const red = current.filter((s) => s.state === 'failed' || s.state === 'error');
		return {
			checks: {
				pending: current.some((s) => s.state === 'pending'),
				failed: red.map((s) => alone(statusName(s), s.description ?? ''))
			},
			count: current.length
		};
	}

	// The build validation policies; a reviewer or work item policy is no Pull check.
	private async policyChecks(raw: Draft): Promise<{ checks: PullChecks; count: number }> {
		const artifact = `vstfs:///CodeReview/CodeReviewId/${raw.repository.project.id}/${String(raw.pullRequestId)}`;
		const got = await this.api.parse(
			`read the policies of pull request ${String(raw.pullRequestId)}`,
			{
				method: 'GET',
				url: this.api.at(
					`${this.project}/_apis/policy/evaluations?artifactId=${encodeURIComponent(artifact)}&api-version=7.1-preview.1`
				)
			},
			EvaluationsSchema
		);
		let pending = false;
		let count = 0;
		const failed: FailedCheck[] = [];
		for (const e of got.value) {
			if (e.configuration.type.id.toLowerCase() !== BUILD_POLICY) continue;
			const status = e.status ?? '';
			if (status !== 'notApplicable') count += 1;
			// a build of an earlier push says nothing of the head
			const stale = status !== 'notApplicable' && e.context?.isExpired === true;
			if (status === 'queued' || status === 'running' || stale) {
				pending = true;
			} else if (status === 'rejected' || status === 'broken') {
				const check =
					e.configuration.settings?.displayName?.trim() ||
					e.context?.buildDefinitionName?.trim() ||
					'Build';
				failed.push(await this.failedBuild(check, e.context ?? {}));
			}
		}
		return { checks: { pending, failed }, count };
	}

	// A build names its failed job, failed step and log; one that cannot be read, what the policy says of it.
	private async failedBuild(check: string, context: BuildContext): Promise<FailedCheck> {
		const preview = context.buildOutputPreview;
		const said: FailedCheck = {
			check,
			job: preview?.jobName ?? '',
			step: preview?.taskName ?? '',
			logTail: lines(...(preview?.errors ?? []).map((e) => e.message))
		};
		const buildId = context.buildId;
		if (buildId == null) return said;
		const known = this.builds.get(buildId);
		if (known) return { check, ...known };
		const build = `${this.project}/_apis/build/builds/${String(buildId)}`;
		const timeline = await this.quietly(`${build}/timeline?${API}`, timelineOf);
		if (timeline === null) return said;
		const records = timeline.records ?? [];
		const job = firstRed(records.filter((r) => r.type === 'Job'));
		if (job === undefined) return said;
		const step = firstRed(records.filter((r) => r.type === 'Task' && r.parentId === job.id));
		const logId = (step ?? job).log?.id;
		let log: string | null = null;
		if (logId != null) log = await this.quietly(`${build}/logs/${String(logId)}?${API}`, logText);
		const issues = [step, job].flatMap((r) => r?.issues ?? []);
		const errors = lines(...issues.filter((i) => i.type === 'error').map((i) => i.message));
		const read = log !== null && log.trim() !== '' ? log : null;
		const failure: Omit<FailedCheck, 'check'> = {
			job: job.name,
			step: step?.name ?? '',
			// an expired log, or a token that may not read it, leaves the errors the build reported
			logTail: read === null ? errors || said.logTail : logTail(read),
			...(read === null ? {} : { log: wholeLog(read) })
		};
		this.builds.set(buildId, failure);
		return { check, ...failure };
	}

	// A read whose failure leaves the Pull check named less fully, not the pass stopped.
	private async quietly<T>(path: string, read: (text: string) => T): Promise<T | null> {
		const sending: Sending = { method: 'GET', url: this.api.at(path) };
		try {
			return read(await this.api.text('read a build', sending));
		} catch {
			return null;
		}
	}

	// the identity Azure DevOps is signed in as, which is Nightjar's own
	private me(): Promise<string> {
		if (this.signedInId === undefined) {
			const got = this.api
				.parse(
					'read the signed-in person',
					{ method: 'GET', url: this.api.at(`_apis/connectionData?${API}-preview`) },
					ConnectionSchema
				)
				.then((c) => c.authenticatedUser.id.toLowerCase());
			this.signedInId = got;
			// a read that failed is forgotten, so the next asks again
			got.catch(() => {
				this.signedInId = undefined;
			});
		}
		return this.signedInId;
	}

	// A vote, or a comment that Azure Repos did not write itself, by any identity but the signed-in one.
	private async personEngaged(raw: Draft): Promise<boolean> {
		const me = await this.me();
		const other = (id: string | null | undefined) => id != null && id.toLowerCase() !== me;
		if ((raw.reviewers ?? []).some((r) => (r.vote ?? 0) !== 0 && other(r.id))) return true;
		const live = await this.threads(this.toPull(raw));
		const comments = live.flatMap((t) => t.comments ?? []);
		const others = comments.filter((c) => c.isDeleted !== true && other(c.author?.id));
		return others.some((c) => !system(c.commentType));
	}

	// The threads of a pull request that were not deleted; Azure Repos answers all of them in one list.
	private async threads(pull: Pull): Promise<Thread[]> {
		const n = String(pull.id);
		const got = await this.api.parse(
			`read the comments on pull request ${n}`,
			{ method: 'GET', url: this.at(`pullRequests/${n}/threads?${API}`) },
			ThreadsSchema
		);
		return got.value.filter((t) => t.isDeleted !== true);
	}

	async feedback(pull: Pull): Promise<Feedback[]> {
		const found = (await this.located(pull))
			.filter((l) => l.settled !== true)
			.map((l) => l.feedback);
		// stable, so what one moment shares stays in the order of the lists read
		return found.sort(byTime);
	}

	// Everything feedback and reply need: comments and votes from the threads, failed statuses of the head push.
	private async located(pull: Pull): Promise<Located[]> {
		const threads = await this.threads(pull);
		return [
			...(await this.commentsIn(threads)),
			...(await this.reviewsIn(pull, threads)),
			...(await this.failedStatuses(pull))
		];
	}

	// Each comment a person typed, in any thread: a line comment keeps its file and line, and a trusted reply in a Review thread with Choices that picks one carries its pick.
	private async commentsIn(threads: readonly Thread[]): Promise<Located[]> {
		const found: Located[] = [];
		for (const t of threads) {
			const where = placeOf(t);
			const asked = askedIn(t);
			const resolvedLine = t.threadContext?.filePath != null && resolved(t.status);
			for (const c of t.comments ?? []) {
				if (c.isDeleted === true || !typed(c.commentType) || !hasWords(c.content)) continue;
				const { name, trusted } = await this.trust.person(c.author);
				const said: Feedback = {
					id: `comment:${String(t.id)}.${String(c.id)}`,
					kind: 'comment',
					author: name,
					body: c.content,
					at: c.publishedDate ?? t.publishedDate ?? '',
					trusted,
					...where
				};
				const feedback = asked === null ? said : pickedIn(said, asked);
				found.push({
					feedback,
					thread: t.id,
					comment: c.id,
					...(asked === null ? {} : { asked: true as const }),
					...(resolvedLine && feedback.pick === undefined ? { settled: true as const } : {})
				});
			}
		}
		return found;
	}

	// The threads with Choices of the last review postReview posted (of every one, for `every`, oldest first): those the signed-in identity started after that review's own thread, as postReview starts them, the Review threads on a line in the Review's order, then those with no file.
	async questions(pull: Pull, scope: QuestionScope = 'last'): Promise<ChoiceQuestion[]> {
		const me = await this.me();
		const threads = await this.threads(pull);
		const last = this.lastReview(threads, me);
		if (last === undefined) return [];
		const asked = [...threads]
			.filter((t) => scope === 'every' || t.id > last.id)
			.filter((t) => AzureReposCodeHost.said(t)[0]?.author === me)
			.sort((a, b) => a.id - b.id)
			.flatMap((t) => {
				const question = askedIn(t);
				// the pull request's page opens the thread its discussion id names
				return question === null
					? []
					: [{ ...question, url: `${pull.url}?discussionId=${String(t.id)}` }];
			});
		if (asked.length === 0) return [];
		const feedback = (await this.commentsIn(threads)).map((l) => l.feedback);
		return questionsWith(asked, feedback);
	}

	// A vote of waiting for author or rejected is a review. Azure Repos notes each vote in a thread of its own; a vote it left no note of is read from the reviewer's current vote, with no time.
	private async reviewsIn(pull: Pull, threads: readonly Thread[]): Promise<Located[]> {
		const found: Located[] = [];
		const votes = votesIn(threads);
		for (const v of votes) {
			const label = FEEDBACK_VOTES[v.result];
			if (label === undefined) continue;
			const { name, trusted } = await this.trust.person(v.by);
			const body = v.text?.trim() ? v.text : `${name} voted ${label}`;
			if (!hasWords(body)) continue;
			found.push({
				feedback: {
					id: `review:${String(v.thread)}`,
					kind: 'review',
					author: name,
					body,
					at: v.at,
					trusted
				}
			});
		}
		const read = await this.api.parse(
			`read the reviewers of pull request ${String(pull.id)}`,
			{ method: 'GET', url: this.at(`pullrequests/${String(pull.id)}?${API}`) },
			ReviewersSchema
		);
		for (const r of read.reviewers ?? []) {
			const label = FEEDBACK_VOTES[String(r.vote ?? 0)];
			if (label === undefined) continue;
			const noted = votes.some(
				(v) => v.result === String(r.vote) && v.by?.id?.toLowerCase() === r.id.toLowerCase()
			);
			if (noted) continue;
			const { name, trusted } = await this.trust.person(r);
			found.push({
				feedback: {
					id: `review:${r.id.toLowerCase()}`,
					kind: 'review',
					author: name,
					body: `${name} voted ${label}`,
					at: '',
					trusted
				}
			});
		}
		return found;
	}

	// A failed status of the head push is a check. Its service is the genre it was posted under, else its name; only the names `trustedChecks` lists, else Azure Pipelines, are trusted.
	private async failedStatuses(pull: Pull): Promise<Located[]> {
		const head = await this.headPush(pull.id);
		const current = await this.latestStatuses(pull.id, head?.id);
		const found: Located[] = [];
		for (const s of current) {
			if (s.state !== 'failed' && s.state !== 'error') continue;
			found.push({
				feedback: {
					id: `check:${String(s.id)}`,
					kind: 'check',
					author: s.context.genre ? s.context.genre : s.context.name,
					body: failedCheckBody(statusName(s), s.description ?? ''),
					at: s.updatedDate ?? s.creationDate ?? '',
					trusted: this.trustedStatus(s)
				}
			});
		}
		return found;
	}

	// A status is trusted when the genre it was posted under, its name or both is on the list.
	private trustedStatus(s: Status): boolean {
		const names = [s.context.genre, s.context.name, statusName(s)];
		return names.some((n) => typeof n === 'string' && this.trustedChecks.has(n.toLowerCase()));
	}

	// A comment is answered in its own thread; anything else in a new thread on the pull request, quoting the start of what it answers.
	// A person's reply to their issue, in the thread that asks it (`comment:<thread>.<comment>`, as `questions` names it), as written and with no footer.
	async answer(pull: Pull, question: string, body: string): Promise<void> {
		const named = /^comment:(\d+)\.(\d+)$/.exec(question);
		if (named === null) throw new AzureDevOpsFailure(`${question} is no id of a question.`);
		const [, thread = '', comment = ''] = named;
		await this.api.call(`answer in thread ${thread}`, {
			method: 'POST',
			url: this.at(`pullRequests/${String(pull.id)}/threads/${thread}/comments?${API}`),
			body: { content: body, parentCommentId: Number(comment), commentType: 1 }
		});
	}

	async reply(pull: Pull, feedbackId: string, body: string): Promise<void> {
		const n = String(pull.id);
		if (!FEEDBACK_ID.test(feedbackId)) {
			throw new AzureDevOpsFailure(`${feedbackId} is no id of feedback.`);
		}
		const found = (await this.located(pull)).find((l) => l.feedback.id === feedbackId);
		if (found === undefined) {
			throw new AzureDevOpsFailure(`Azure DevOps has no ${feedbackId} on pull request ${n}.`);
		}
		const { feedback, thread, comment, asked } = found;
		if (thread === undefined || comment === undefined) {
			await this.comment(pull, answerText(feedback.body, body));
			return;
		}
		// a line comment's thread, and a thread Nightjar started to ask Choices, is the place for its answer; one in the conversation is quoted, as the thread may hold others
		const text =
			feedback.path === undefined && asked !== true
				? answerText(feedback.body, body)
				: withFooter(body, REPLY_ARTICLE);
		await this.api.call(`reply to comment ${feedbackId}`, {
			method: 'POST',
			url: this.at(`pullRequests/${n}/threads/${String(thread)}/comments?${API}`),
			body: { content: text, parentCommentId: comment, commentType: 1 }
		});
	}

	// The review is a thread of its own with no file, holding the top text; each issue on a line of the latest push's diff starts a thread on that file and line, as a person's line comment would. The verdict is words only: Nightjar never votes.
	async postReview(pull: Pull, review: Review): Promise<PostedReview> {
		const n = String(pull.id);
		const head = await this.headPush(pull.id);
		const named = new Set(review.issues.filter((i) => i.line !== undefined).map((i) => i.file));
		const files =
			head === undefined ? new Map<string, DiffedFile>() : await this.diffOf(pull, head, named);
		const onDiff = (file: string, line: number) => files.get(file)?.lines.has(line) === true;
		const { threads, apart, decisions } = placeIssues(review.issues, onDiff);
		// the new review replaces the earlier one, which stays as it was: its threads no person replied in are closed first, with no reply in them
		const me = await this.me();
		const live = await this.threads(pull);
		const earlier = this.earlierReview(pull, live, me);
		await this.closeEarlierThreads(pull, live, me);
		// an issue with Choices and no line is answered in a thread of its own, which the top text points to
		const text = reviewText(review, apart, earlier, () => 'Answer it in its own thread.');
		const top = await this.api.parse(
			`post the Review on pull request ${n}`,
			{
				method: 'POST',
				url: this.at(`pullRequests/${n}/threads?${API}`),
				body: { comments: [{ parentCommentId: 0, content: text, commentType: 1 }] }
			},
			PostedThreadSchema
		);
		for (const issue of threads) {
			const file = files.get(issue.file);
			if (file === undefined || head === undefined) continue;
			const at = { line: issue.line, offset: 1 };
			await this.api.call(`start a Review thread on pull request ${n}`, {
				method: 'POST',
				url: this.at(`pullRequests/${n}/threads?${API}`),
				body: {
					comments: [{ parentCommentId: 0, content: threadText(issue), commentType: 1 }],
					status: 'active',
					threadContext: { filePath: file.path, rightFileStart: at, rightFileEnd: at },
					pullRequestThreadContext: {
						changeTrackingId: file.change,
						iterationContext: { firstComparingIteration: 1, secondComparingIteration: head.id }
					}
				}
			});
		}
		// each person's issue with Choices that has no line on the diff: a thread with no file, worded as a Review thread with Choices, which a reply answers as it does one on a line
		for (const issue of decisions) {
			await this.api.call(`start a Review thread on pull request ${n}`, {
				method: 'POST',
				url: this.at(`pullRequests/${n}/threads?${API}`),
				body: {
					comments: [{ parentCommentId: 0, content: threadText(issue), commentType: 1 }],
					status: 'active'
				}
			});
		}
		return { url: this.threadUrl(pull, top.id) };
	}

	// Azure Repos opens a pull request at one of its threads by this link.
	private threadUrl(pull: Pull, thread: number): string {
		return `${this.pullUrl(pull.id)}?discussionId=${String(thread)}`;
	}

	// A thread's comments, oldest first, by the id of who wrote them, leaving out the deleted ones and the notes Azure Repos writes itself.
	private static said(thread: Thread): ThreadComment[] {
		return [...(thread.comments ?? [])]
			.filter((c) => c.isDeleted !== true && !system(c.commentType))
			.sort((a, b) => a.id - b.id)
			.map((c) => ({ author: c.author?.id?.toLowerCase() ?? '', body: c.content ?? '' }));
	}

	// The link of the last review postReview posted on the pull request.
	private earlierReview(pull: Pull, threads: readonly Thread[], me: string): string | undefined {
		const last = this.lastReview(threads, me);
		return last === undefined ? undefined : this.threadUrl(pull, last.id);
	}

	// The thread of the last review postReview posted on the pull request: a thread with no file that the signed-in identity started with a review's top text.
	private lastReview(threads: readonly Thread[], me: string): Thread | undefined {
		const reviews = threads.filter((t) => {
			if (t.threadContext?.filePath != null) return false;
			const [first] = AzureReposCodeHost.said(t);
			return first !== undefined && first.author === me && isReviewText(first.body);
		});
		return [...reviews].sort((a, b) => a.id - b.id).at(-1);
	}

	// Closes each open thread on a line that is a Review thread no person replied in, and each open thread with no file that asks Choices and none replied in, by its status alone; a review's own thread, with no file, stays as it was.
	private async closeEarlierThreads(
		pull: Pull,
		threads: readonly Thread[],
		me: string
	): Promise<void> {
		const n = String(pull.id);
		for (const t of threads) {
			if (!unresolved(t.status)) continue;
			if (t.threadContext?.filePath == null && askedIn(t) === null) continue;
			if (!resolvedByLaterReview(AzureReposCodeHost.said(t), me)) continue;
			await this.api.call(`close a Review thread on pull request ${n}`, {
				method: 'PATCH',
				url: this.at(`pullRequests/${n}/threads/${String(t.id)}?${API}`),
				body: { status: 'closed' }
			});
		}
	}

	// The files of the latest push's diff that `named` lists, each with the lines its new side holds: Azure Repos lists the files a push changed, and its file diffs say which lines differ.
	private async diffOf(
		pull: Pull,
		head: Iteration,
		named: ReadonlySet<string>
	): Promise<Map<string, DiffedFile>> {
		const found = new Map<string, DiffedFile>();
		const base = head.commonRefCommit?.commitId ?? head.targetRefCommit?.commitId;
		const target = head.sourceRefCommit?.commitId;
		if (named.size === 0 || base === undefined || target === undefined) return found;
		const changed = (await this.changesOf(pull, head)).filter((c) => named.has(c.file));
		if (changed.length === 0) return found;
		const got = await this.api.parse(
			`read the diff of pull request ${String(pull.id)}`,
			{
				method: 'POST',
				url: this.at(`FileDiffs?api-version=7.1-preview.1`),
				body: {
					baseVersionCommit: base,
					targetVersionCommit: target,
					fileDiffParams: changed.map((c) => ({ path: c.path, originalPath: c.originalPath }))
				}
			},
			FileDiffsSchema
		);
		const diffs = Array.isArray(got) ? got : got.value;
		for (const c of changed) {
			const diff = diffs.find((d) => d.path === c.path);
			const lines = new Set<number>();
			for (const block of diff?.lineDiffBlocks ?? []) {
				const start = block.modifiedLineNumberStart ?? 0;
				const count = block.modifiedLinesCount ?? 0;
				if (!differs(block.changeType) || start < 1) continue;
				for (let line = start; line < start + count; line += 1) lines.add(line);
			}
			found.set(c.file, { change: c.change, path: c.path, lines });
		}
		return found;
	}

	// The files the latest push's diff changes and did not delete, against the commit the branch and its base share.
	private async changesOf(
		pull: Pull,
		head: Iteration
	): Promise<{ file: string; path: string; originalPath: string; change: number }[]> {
		const n = String(pull.id);
		const found: { file: string; path: string; originalPath: string; change: number }[] = [];
		let skip = 0;
		for (let page = 1; page <= MAX_CHANGE_PAGES; page += 1) {
			const got = await this.api.parse(
				`list the changed files of pull request ${n}`,
				{
					method: 'GET',
					url: this.at(
						`pullRequests/${n}/iterations/${String(head.id)}/changes?$top=${String(LISTED)}&$skip=${String(skip)}&${API}`
					)
				},
				ChangesSchema
			);
			for (const c of got.changeEntries ?? []) {
				const path = c.item?.path;
				if (path == null || c.changeTrackingId == null || deleted(c.changeType)) continue;
				found.push({
					file: path.replace(/^\//, ''),
					path,
					originalPath: c.originalPath ?? path,
					change: c.changeTrackingId
				});
			}
			const next = got.nextSkip ?? 0;
			if (next <= skip) return found;
			skip = next;
		}
		throw new AzureDevOpsFailure(
			`Azure DevOps listed more than ${String(MAX_CHANGE_PAGES)} pages of changed files on pull request ${n}.`
		);
	}
}
