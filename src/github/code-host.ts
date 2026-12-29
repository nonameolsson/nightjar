// GitHub as a Code host: the branch goes to origin and each Ticket reference into the draft pull request.
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join as joinPath } from 'node:path';
import { z } from 'zod';
import { failedCheckBody } from '../check-output.js';
import type {
	BotPull,
	ChangeRequest,
	CodeHost,
	CommitCheckState,
	ConflictState,
	DraftRequest,
	DraftsListing,
	EvidenceLink,
	FailedCheck,
	Feedback,
	MergedNightjarPull,
	MergedPull,
	NightjarDraft,
	OpenPull,
	PostedReview,
	Pull,
	PullChecks,
	PullCommit,
	PullState,
	ChoiceQuestion,
	QuestionScope,
	ReleaseState,
	PushProtection,
	Review
} from '../code-host.js';
import { answerText, endsWithFooter, REPLY_ARTICLE, withFooter } from '../footer.js';
import { firstLine, pushFault, type Env, type Run } from '../git.js';
import { logTail, wholeLog } from '../log-tail.js';
import { publishedByNightjar } from '../publish.js';
import { REFERENCES_MARK, splitReferences, unionLines } from '../references-block.js';
import {
	decisionText,
	pickedIn,
	pickedInDecision,
	placeIssues,
	questionsWith,
	readDecision,
	readQuestion,
	resolvedByLaterReview,
	reviewText,
	threadText,
	type AskedDecision
} from '../review-threads.js';
import { SecretRefused } from '../secret-refused.js';
import { DEFAULT_MARK } from '../signals.js';
import type { TicketReference } from '../tracker.js';
import { BRANCH_PREFIX, evidenceBranchFor } from '../worktree.js';
import { GitHubApi, GitHubFailure, PAGE, type GhRunner } from './api.js';
import { newSideLines } from './diff.js';
import { Kept, type KeptRead } from './kept.js';
import {
	keyOf,
	PULL,
	PULL_FIELDS,
	PullNodeSchema,
	readIssues,
	restLogin,
	type PullNode,
	type RollupContext
} from './many.js';
import { secretSpots } from './push-protection.js';
import { GitHubTrust } from './trust.js';

// git in `cwd`, reading `input` on stdin when it is given, with `env` added to its environment when it is given
export type GitRunner = (
	args: readonly string[],
	cwd: string,
	input?: string,
	env?: Env
) => Promise<Run>;

// What a git push says when GitHub refused the token it carried: a token it does not know, or one that may not write the repo.
const TOKEN_REFUSED =
	/Authentication failed|Invalid username or token|returned error: 40[13]|Permission to .* denied/i;

// What one git command of the evidence commit gave: its output, trimmed, or why it failed.
type Plumbed =
	{ readonly ok: true; readonly out: string } | { readonly ok: false; readonly why: string };

// Where a push goes and what it adds to git's environment, or why it must not go at all.
type PushTo =
	| { readonly remote: string; readonly upstream: string[]; readonly env: Env | undefined }
	| { readonly refused: string };

// The address git pushes to when told to push to `url`, given its config as `git config -z --list` lists it. As git does it: the longest `pushInsteadOf` value `url` starts with, else the longest `insteadOf` one, swapped for its rule's base; else `url` itself.
export function pushedTo(url: string, rules: string): string {
	const longest = (name: string) => {
		let best: { base: string; value: string } | null = null;
		for (const entry of rules.split('\0')) {
			const at = entry.indexOf('\n');
			if (at < 0) continue;
			const key = entry.slice(0, at);
			const value = entry.slice(at + 1);
			// the base may hold dots; the variable's name is after the last
			const dot = key.lastIndexOf('.');
			if (!key.startsWith('url.') || key.slice(dot + 1).toLowerCase() !== name) continue;
			if (!url.startsWith(value) || value.length <= (best?.value.length ?? 0)) continue;
			best = { base: key.slice('url.'.length, dot), value };
		}
		return best === null ? null : best.base + url.slice(best.value.length);
	};
	return longest('pushinsteadof') ?? longest('insteadof') ?? url;
}

export interface GitHubCodeHostOptions {
	// factory.json's trusted list; when set it replaces the write-access default
	readonly trusted?: readonly string[] | undefined;
	// factory.json's codeHost.trustedChecks: app slugs whose failed checks count besides GitHub Actions
	readonly trustedChecks?: readonly string[] | undefined;
	// the clock the kept answers run out by; Date.now when left out
	readonly now?: () => number;
	// the prefixes of Nightjar's branches (branchPrefixesOf); `factory/` alone when left out
	readonly branchPrefixes?: readonly string[];
	// the Nightjar mark's name, factory.json's `mark`; `nightjar` when left out
	readonly mark?: string;
	// the login Nightjar acts as when it is not the one gh is signed in as: a Nightjar App's bot, whose installation token cannot read `user` (app-token.ts)
	readonly actingLogin?: () => Promise<string>;
	// the person a Nightjar App acts for, config.json's assignee (Tracker.owner): what they posted ending with the footer is Nightjar's, as before the App it acted as them; left out without an App
	readonly owner?: string;
	// a token of the Nightjar App for this repo, which a push carries as a header (docs/adr/0051); left out without an App, when git pushes with its own credentials
	readonly pushToken?: () => Promise<string>;
	// how long one list of the open pull requests serves `openPulls`, `nightjarDrafts` and `botPulls`; left out, each call lists them, so a run sees a person's comment or push at once
	readonly listShareMs?: number;
}

// How long a kept answer about something that changes without touching the pull request lasts, when the glance could not be read: its Pull checks, which a re-run changes on the same commit, and whether it conflicts, which a push to its base changes.
export const RECHECK_MS = 5 * 60_000;

// One GraphQL read of every open pull request's conflict state and the roll-up of its head commit's Pull checks, check runs and commit statuses alike. The REST list says neither, and neither moves updated_at.
export const GLANCE = `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    pullRequests(states: OPEN, first: 100) {
      nodes {
        number
        mergeable
        commits(last: 1) {
          nodes {
            commit {
              oid
              statusCheckRollup {
                state
                contexts(first: 1) {
                  totalCount
                  checkRunCountsByState { state count }
                  statusContextCountsByState { state count }
                }
              }
            }
          }
        }
      }
    }
  }
}`;

const CountsSchema = z.array(z.looseObject({ state: z.string(), count: z.int() })).nullish();

const GlanceSchema = z.looseObject({
	data: z.looseObject({
		repository: z
			.looseObject({
				pullRequests: z.looseObject({
					nodes: z.array(
						z.looseObject({
							number: z.int(),
							// MERGEABLE, CONFLICTING, or UNKNOWN while GitHub works it out
							mergeable: z.string(),
							commits: z.looseObject({
								nodes: z.array(
									z.looseObject({
										commit: z.looseObject({
											oid: z.string(),
											// null for a commit nothing reported a check on yet
											statusCheckRollup: z
												.looseObject({
													state: z.string(),
													contexts: z.looseObject({
														totalCount: z.int(),
														checkRunCountsByState: CountsSchema,
														statusContextCountsByState: CountsSchema
													})
												})
												.nullable()
										})
									})
								)
							})
						})
					)
				})
			})
			.nullable()
	})
});

// What the glance says of one open pull request: its head commit, whether it conflicts, and a stamp of its Pull checks that a re-run, a finish and a check that registers late each change.
interface Glanced {
	readonly sha: string;
	readonly mergeable: string;
	readonly checks: string;
}

const counted = (counts: z.infer<typeof CountsSchema>) =>
	(counts ?? [])
		.map((c) => `${c.state}=${String(c.count)}`)
		.sort()
		.join(',');

const PullSchema = z.looseObject({
	number: z.int(),
	html_url: z.string(),
	body: z.string().nullable().optional(),
	// null while GitHub has not worked out whether the pull request merges; only a single pull request carries it
	mergeable: z.boolean().nullable().optional()
});

const conflictOf = (mergeable: boolean | null | undefined): ConflictState => {
	if (mergeable === true) return 'no';
	return mergeable === false ? 'yes' : 'unknown';
};

// a pull request as publishing reads it: GraphQL names it by its node id
const PublishedSchema = z.looseObject({ node_id: z.string(), draft: z.boolean().optional() });

// a single pull request says whether it merged
// a closed pull request as GitHub lists it: merged when it has a merge time
const ClosedPullSchema = z.looseObject({
	merged_at: z.string().nullish(),
	merge_commit_sha: z.string().nullish(),
	html_url: z.string().nullish(),
	head: z.looseObject({ sha: z.string() })
});

const MergedSchema = z.looseObject({
	title: z.string().nullish(),
	merged: z.boolean().optional(),
	merged_at: z.string().nullish(),
	// the commit the merge made on the base; of a pull request not merged, the commit of a trial merge
	merge_commit_sha: z.string().nullish()
});

// the branches under a prefix, each with the commit it is at
const RefsSchema = z.array(
	z.looseObject({ ref: z.string(), object: z.looseObject({ sha: z.string() }) })
);

// whether a branch holds a commit: `ahead` or `identical` says it does, `behind` or `diverged` that it does not
const CompareSchema = z.looseObject({ status: z.string() });

// how far a pull request's head is from its base branch: `behind_by` counts the base's commits the head lacks
const BehindSchema = z.looseObject({ behind_by: z.int() });

const BranchCommitsSchema = z.array(
	z.looseObject({ sha: z.string(), commit: z.looseObject({ message: z.string() }) })
);

const READY_FOR_REVIEW =
	'mutation($id: ID!) { markPullRequestReadyForReview(input: { pullRequestId: $id }) { pullRequest { isDraft } } }';

const ListedPullSchema = PullSchema.extend({
	title: z.string().nullish(),
	draft: z.boolean().optional(),
	// who opened it; null for a deleted account
	user: z.looseObject({ login: z.string() }).nullish(),
	created_at: z.string().nullish(),
	// moves with each push, comment and review, so an answer read at one updated_at holds while it does
	updated_at: z.string().nullish(),
	head: z.looseObject({
		ref: z.string(),
		sha: z.string(),
		// null when the fork it came from is gone
		repo: z.looseObject({ full_name: z.string() }).nullable().optional()
	}),
	// the branch it merges into
	base: z.looseObject({ ref: z.string() }).optional()
});

// a closed pull request as the list of them gives it: merged when it has a merge time
const ClosedListedSchema = ListedPullSchema.extend({ merged_at: z.string().nullish() });

// How many pull requests the list gives to a page, which `PAGE` asks for.
const PAGE_SIZE = 100;

type ListedPull = z.infer<typeof ListedPullSchema>;

// What a listed pull request's kept answers are kept under: they hold while its updated_at and head commit do.
// Whether gh call `args` may change GitHub: any method but GET, a field or a body, which make gh POST; a GraphQL query reads, a mutation writes.
function writes(args: readonly string[]): boolean {
	const at = args.indexOf('-X');
	const method =
		at >= 0
			? (args[at + 1] ?? 'GET')
			: args.some((a) => a === '-f' || a === '-F' || a === '--input')
				? 'POST'
				: 'GET';
	if (method.toUpperCase() === 'GET') return false;
	return !(args.includes('graphql') && args.some((a) => /^query=\s*query\b/.test(a)));
}

const pullStamp = (p: ListedPull): string => `${String(p.updated_at)} ${p.head.sha}`;

// The check runs and commit statuses of a commit's GraphQL roll-up as REST's `check-runs?filter=latest` and `status` give them. A status GitHub expects and no one has reported is in neither REST list, so it is left out.
function restChecks(
	nodes: readonly RollupContext[]
): [z.infer<typeof CheckRunsSchema>, z.infer<typeof StatusesSchema>] {
	const lower = (s: string | null | undefined) => (s == null ? null : s.toLowerCase());
	const runs = nodes.flatMap((n) =>
		n.__typename === 'CheckRun' && n.databaseId != null
			? [
					{
						id: n.databaseId,
						name: n.name ?? '',
						status: lower(n.status) ?? '',
						conclusion: lower(n.conclusion),
						app: n.checkSuite?.app == null ? null : { slug: n.checkSuite.app.slug },
						output: { title: n.title ?? null, summary: n.summary ?? null }
					}
				]
			: []
	);
	// as `filter=latest` keeps them: the newest run of each name and app, so an earlier attempt of a re-run never counts
	const newest = new Map<string, (typeof runs)[number]>();
	for (const r of runs) {
		const key = `${r.app?.slug ?? ''} ${r.name}`;
		if ((newest.get(key)?.id ?? -1) < r.id) newest.set(key, r);
	}
	const statuses = nodes.flatMap((n) =>
		n.__typename === 'StatusContext' && n.state !== 'EXPECTED'
			? [{ context: n.context ?? '', state: lower(n.state) ?? '', description: n.description }]
			: []
	);
	return [
		{ check_runs: runs.filter((r) => newest.get(`${r.app?.slug ?? ''} ${r.name}`) === r) },
		{ statuses }
	];
}

// The most pages of closed pull requests one look for merges reads (50 pages of 100, so 5,000 pull requests): a run off for long enough to need more misses the merges past them.
const MERGED_PAGES = 50;

// The combined status: the latest status of each context.
const StatusesSchema = z.looseObject({
	statuses: z.array(
		z.looseObject({
			context: z.string(),
			// error, failure, pending or success
			state: z.string(),
			description: z.string().nullable().optional()
		})
	)
});

const JobSchema = z.looseObject({
	name: z.string(),
	workflow_name: z.string().nullable().optional(),
	steps: z
		.array(z.looseObject({ name: z.string(), conclusion: z.string().nullable().optional() }))
		.nullable()
		.optional()
});

// a review or a comment; a deleted account is null, and a review with no words has an empty body
const AuthoredSchema = z.array(
	z.looseObject({
		user: z.looseObject({ login: z.string() }).nullable(),
		body: z.string().nullable().optional()
	})
);

// the signed-in account
const SignedInSchema = z.looseObject({ login: z.string() });

// The conclusions GitHub shows as a red mark on the pull request.
const RED = new Set(['failure', 'timed_out', 'cancelled', 'startup_failure', 'action_required']);

// The app that runs GitHub Actions; its check run's id is the job's id.
const ACTIONS = 'github-actions';

// GitHub's code-scanning bot, which reviews a pull request to report its alerts: its review is no person engaging (docs/adr/0004).
const CODE_SCANNING = 'github-advanced-security[bot]';

// What a check run marks on a line of a file, such as a code-scanning alert; `end_line` is where GitHub shows it.
const AnnotationsSchema = z.array(
	z.looseObject({
		path: z.string(),
		end_line: z.int(),
		title: z.string().nullish(),
		message: z.string().nullish()
	})
);

const lines = (...texts: (string | null | undefined)[]) =>
	texts.filter((t): t is string => typeof t === 'string' && t.trim() !== '').join('\n');

const HeadSchema = z.looseObject({ head: z.looseObject({ sha: z.string() }) });

// A file of a pull request; its patch is left out for a binary file or one too large to show.
const PullFileSchema = z.looseObject({ filename: z.string(), patch: z.string().nullish() });

const PostedReviewSchema = z.looseObject({ html_url: z.string() });

// A review as the list of a pull request's reviews gives it, with its link.
const ListedReviewSchema = z.looseObject({
	id: z.int(),
	html_url: z.string(),
	body: z.string().nullable(),
	// a deleted account is null
	user: z.looseObject({ login: z.string() }).nullable(),
	state: z.string()
});

// The line threads of a pull request, which only GitHub's GraphQL API says are resolved, a hundred at a time; `viewer` is the signed-in account as GraphQL names it, and a comment's `fullDatabaseId` is the id REST gives it, a BigInt that GraphQL sends as a string (its `databaseId`, a 32-bit Int, cannot hold a review comment's id today, and asking for it fails the read).
const REVIEW_THREADS = `query($owner: String!, $name: String!, $number: Int!, $cursor: String) {
  viewer { login }
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      reviewThreads(first: 100, after: $cursor) {
        pageInfo { hasNextPage endCursor }
        nodes { id isResolved comments(first: 100) { totalCount nodes { fullDatabaseId author { login } body } } }
      }
    }
  }
}`;

const ThreadsSchema = z.looseObject({
	data: z.looseObject({
		viewer: z.looseObject({ login: z.string() }),
		repository: z
			.looseObject({
				pullRequest: z
					.looseObject({
						reviewThreads: z.looseObject({
							pageInfo: z.looseObject({
								hasNextPage: z.boolean(),
								endCursor: z.string().nullish()
							}),
							nodes: z.array(
								z.looseObject({
									id: z.string(),
									isResolved: z.boolean(),
									comments: z.looseObject({
										totalCount: z.int(),
										nodes: z.array(
											z.looseObject({
												// a BigInt, sent as a string; a number is taken too
												fullDatabaseId: z.union([z.string(), z.int()]).nullish(),
												// a deleted account is null
												author: z.looseObject({ login: z.string() }).nullable(),
												body: z.string()
											})
										)
									})
								})
							)
						})
					})
					.nullable()
			})
			.nullable()
	})
});

const RESOLVE_THREAD =
	'mutation($id: ID!) { resolveReviewThread(input: { threadId: $id }) { thread { isResolved } } }';

// A pull request with more line threads than this is no pull request one build reads.
const MAX_THREAD_PAGES = 100;

// `gh api` takes an array of objects, as a review's line comments are, only as a JSON body, which it reads from a file.
async function withJsonFile<T>(value: unknown, use: (file: string) => Promise<T>): Promise<T> {
	const folder = await mkdtemp(joinPath(tmpdir(), 'nightjar-gh-'));
	const file = joinPath(folder, 'body.json');
	try {
		await writeFile(file, JSON.stringify(value));
		return await use(file);
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
}

// A deleted account comes back as null.
const UserSchema = z.looseObject({ login: z.string() }).nullable();

const ConversationCommentSchema = z.looseObject({
	id: z.int(),
	body: z.string().nullable(),
	user: UserSchema,
	created_at: z.string(),
	author_association: z.string().optional(),
	// where the comment shows in a browser
	html_url: z.string().optional()
});

type ConversationComment = z.infer<typeof ConversationCommentSchema>;

const LineCommentSchema = z.looseObject({
	...ConversationCommentSchema.shape,
	path: z.string(),
	// null once the line is gone from the head commit, and for a comment on a whole file
	line: z.int().nullable().optional(),
	subject_type: z.string().optional(),
	in_reply_to_id: z.int().nullable().optional(),
	// the review it came in, which names the Review a Review thread's first comment belongs to
	pull_request_review_id: z.int().nullable().optional(),
	pull_request_url: z.string().optional()
});

type LineComment = z.infer<typeof LineCommentSchema>;

const ReviewSchema = z.looseObject({
	id: z.int(),
	body: z.string().nullable(),
	user: UserSchema,
	state: z.string(),
	submitted_at: z.string().nullable().optional(),
	author_association: z.string().optional()
});

const DatedSchema = z.looseObject({ date: z.string() }).nullable().optional();

const PullCommitSchema = z.looseObject({
	sha: z.string(),
	commit: z.looseObject({ message: z.string(), author: DatedSchema, committer: DatedSchema })
});

const CheckRunSchema = z.looseObject({
	id: z.int(),
	name: z.string(),
	// queued, in_progress, completed, and waiting, requested or pending
	status: z.string(),
	conclusion: z.string().nullable(),
	started_at: z.string().nullable().optional(),
	completed_at: z.string().nullable().optional(),
	app: z.looseObject({ slug: z.string() }).nullable().optional(),
	output: z
		.looseObject({
			title: z.string().nullable().optional(),
			summary: z.string().nullable().optional(),
			text: z.string().nullable().optional()
		})
		.nullable()
		.optional()
});

type CheckRun = z.infer<typeof CheckRunSchema>;

const CheckRunsSchema = z.looseObject({ check_runs: z.array(CheckRunSchema) });

// The repo's security settings, which GitHub shows only to a token that may administer the repo: `security_and_analysis` is left out of the answer for any other.
const RepoSecuritySchema = z.looseObject({
	security_and_analysis: z
		.looseObject({
			secret_scanning_push_protection: z.looseObject({ status: z.string() }).nullish()
		})
		.nullish()
});

// What a check ends in when it is feedback; a pass, a skip and a neutral one say nothing to answer.
const FAILED = ['failure', 'timed_out'];

function checkBody(run: CheckRun): string {
	const output = [run.output?.title, run.output?.summary, run.output?.text]
		.filter((part): part is string => part !== null && part !== undefined && part.trim() !== '')
		.join('\n\n');
	return failedCheckBody(run.name, output);
}

interface Spoken {
	readonly body: string | null;
}

// Whether a comment or review has words of a person to answer: Nightjar's own and empty ones have none.
const hasWords = (raw: Spoken): boolean =>
	raw.body !== null && raw.body.trim() !== '' && !endsWithFooter(raw.body);

const FEEDBACK_ID = /^(comment|review|check):(\d+)$/;

const BodySchema = z.looseObject({ body: z.string().nullable() });

const ConversationBodySchema = z.looseObject({
	body: z.string().nullable(),
	issue_url: z.string().optional()
});

const gone = (feedbackId: string, n: string) =>
	new GitHubFailure(`GitHub has no ${feedbackId} on pull request #${n}.`);

// A GitHub issue gets `Closes` so GitHub closes it on merge: `#N`, and one of `repo` named in full, as `#N`; one of another repo stays `owner/name#N`, which GitHub closes too. Any other Tracker's reference, such as AB#N, stays as written.
function placed(r: TicketReference, repo: string): string {
	if (/^#\d+$/.test(r.text)) return `Closes ${r.text}`;
	const full = /^([^/\s#]+\/[^/\s#]+)#(\d+)$/.exec(r.text);
	if (full === null) return r.text;
	const [, named = '', n = ''] = full;
	return named.toLowerCase() === repo.toLowerCase() ? `Closes #${n}` : `Closes ${r.text}`;
}

// A line `placed` writes: `Closes #N`, or a Tracker's reference, one word that is no hidden mark.
const isReference = (line: string) => /^(?:Closes\s+)?[^\s<]\S*$/.test(line);

const toPull = (raw: z.infer<typeof PullSchema>): Pull => ({ id: raw.number, url: raw.html_url });

const split = (body: string) => splitReferences(body, isReference);

const join = (text: string, lines: readonly string[]) =>
	lines.length === 0 ? text : `${text}\n\n${REFERENCES_MARK}\n${lines.join('\n')}`;

const RepoNameSchema = z.looseObject({ name: z.string() });

// The built-in Code host for a GitHub repo, through the `gh` command: draft pull requests, Pull checks and Feedback.
export class GitHubCodeHost implements CodeHost {
	private readonly api: GitHubApi;
	// a finished job's failure never changes, so its log is read once
	private readonly jobs = new Map<number, FailedCheck>();
	// the signed-in login, read once
	private signedIn: Promise<string> | undefined;
	private readonly trust: GitHubTrust;
	private readonly trustedChecks: readonly string[];
	private readonly kept: Kept;
	private readonly now: () => number;
	private readonly listShareMs: number;
	// the list of open pull requests and when it was asked for, shared for LIST_SHARE_MS; null when none is shared
	private listed: { readonly at: number; readonly list: Promise<ListedPull[]> } | null = null;
	private readonly mark: string;
	// the merge commit of each merged pull request, which never changes
	private readonly merges = new Map<number, string>();
	// each pull request found not yet in release, and the release branch and head it was found against: until either moves, it still is not
	private readonly notYet = new Map<number, { readonly branch: string; readonly head: string }>();

	constructor(
		readonly repo: string,
		gh: GhRunner,
		private readonly git: GitRunner,
		options: GitHubCodeHostOptions = {}
	) {
		// a write of its own may change what the open list says, so the shared list goes, before it and after it
		this.api = new GitHubApi(repo, async (args, env) => {
			if (!writes(args)) return gh(args, env);
			this.listed = null;
			try {
				return await gh(args, env);
			} finally {
				this.listed = null;
			}
		});
		this.now = options.now ?? Date.now;
		this.listShareMs = options.listShareMs ?? 0;
		this.trust = new GitHubTrust(this.api, options.trusted, options.actingLogin);
		this.trustedChecks = (options.trustedChecks ?? []).map((slug) => slug.toLowerCase());
		this.kept = new Kept(this.now);
		this.branchPrefixes = options.branchPrefixes ?? [BRANCH_PREFIX];
		this.mark = options.mark ?? DEFAULT_MARK;
		this.actingLogin = options.actingLogin;
		this.owner = options.actingLogin === undefined ? undefined : options.owner;
		this.pushToken = options.pushToken;
	}

	private readonly actingLogin: (() => Promise<string>) | undefined;
	private readonly owner: string | undefined;
	private readonly pushToken: (() => Promise<string>) | undefined;

	readonly branchPrefixes: readonly string[];

	// The repo's name as GitHub spells it, which may differ in case from the name it was asked by; null when GitHub has no such repo that gh's login can see.
	async spelledName(): Promise<string | null> {
		const got = await this.api.find(
			`read the repo ${this.repo}`,
			[`repos/${this.repo}`],
			RepoNameSchema
		);
		return got?.name ?? null;
	}

	// What `read` says of listed pull request `p`, kept while its updated_at and head commit hold; read each time when GitHub gave no updated_at.
	private ofPull<T>(
		what: string,
		p: z.infer<typeof ListedPullSchema>,
		read: () => Promise<T>,
		options?: KeptRead<T>
	): Promise<T> {
		if (p.updated_at == null) return read();
		return this.kept.get(`${what} ${String(p.number)}`, pullStamp(p), read, options);
	}

	// The commits, reviews and comments, and the head commit's checks, of each of `ps` whose kept answer `want` names is stale, read in one GraphQL query for each 50 (src/github/many.ts) and kept as `ofPull` and `pullChecks` keep them, so a poll after many pushes makes one call and not several for each. A pull request GitHub gave no updated_at for, one whose list ran past a hundred, and one the query could not answer are left to those reads, which read it alone.
	private async readStale(
		ps: readonly ListedPull[],
		want: {
			readonly commits?: boolean;
			readonly asked?: boolean;
			readonly engaged?: boolean;
			readonly checks?: (p: ListedPull) => Glanced | undefined;
		}
	): Promise<void> {
		const stale = (what: string, p: ListedPull) =>
			p.updated_at != null && !this.kept.holds(`${what} ${String(p.number)}`, pullStamp(p));
		const staleChecks = (p: ListedPull) => {
			const glanced = want.checks?.(p);
			return glanced !== undefined && !this.kept.holds(`checks ${p.head.sha}`, glanced.checks);
		};
		const asked = ps.filter(
			(p) =>
				(want.commits === true && stale('commits', p)) ||
				(want.asked === true && stale('asked', p)) ||
				(want.engaged === true && stale('engaged', p)) ||
				staleChecks(p)
		);
		if (asked.length === 0) return;
		let nodes: Map<string, PullNode>;
		try {
			nodes = await readIssues(
				this.api,
				'read the open pull requests',
				asked.map((p) => ({ repo: this.repo, n: String(p.number) })),
				PULL_FIELDS,
				PullNodeSchema,
				PULL
			);
		} catch (fault) {
			// each is then read alone, as before
			if (fault instanceof GitHubFailure) return;
			throw fault;
		}
		for (const p of asked) {
			const node = nodes.get(keyOf({ repo: this.repo, n: String(p.number) }));
			if (node === undefined) continue;
			const put = (what: string, value: unknown) =>
				this.kept.put(`${what} ${String(p.number)}`, pullStamp(p), value);
			if (want.commits === true && stale('commits', p) && node.commits.totalCount <= PAGE_SIZE) {
				put(
					'commits',
					node.commits.nodes.map(({ commit }): PullCommit => ({
						id: commit.oid,
						message: commit.message,
						at: commit.committedDate ?? commit.authoredDate ?? ''
					}))
				);
			}
			const reviews = node.reviews.nodes.map((r) => ({
				id: r.databaseId ?? 0,
				body: r.body,
				user: r.author === null ? null : { login: restLogin(r.author) },
				state: r.state,
				submitted_at: r.submittedAt,
				author_association: r.authorAssociation
			}));
			if (want.asked === true && stale('asked', p) && node.reviews.totalCount <= PAGE_SIZE) {
				put('asked', await this.requestsIn(reviews));
			}
			if (
				want.engaged === true &&
				stale('engaged', p) &&
				node.reviews.totalCount <= PAGE_SIZE &&
				node.comments.totalCount <= PAGE_SIZE
			) {
				const comments = node.comments.nodes.map((c) => ({
					body: c.body,
					user: c.author === null ? null : { login: restLogin(c.author) }
				}));
				put('engaged', await this.engagedBy(reviews, comments));
			}
			const glanced = want.checks?.(p);
			const head = node.head.nodes[0]?.commit;
			if (glanced !== undefined && staleChecks(p) && head?.oid === p.head.sha) {
				const contexts = head.statusCheckRollup?.contexts ?? { totalCount: 0, nodes: [] };
				if (contexts.totalCount <= PAGE_SIZE) {
					this.kept.put(
						`checks ${p.head.sha}`,
						glanced.checks,
						await this.checksFrom(...restChecks(contexts.nodes))
					);
				}
			}
		}
	}

	// Where a push goes and what it adds to git's environment. Without a Nightjar App it goes to origin with git's own credentials. With one, it goes to the repo's https address, as an origin that is an ssh remote would ignore a header and push as the person, and carries the App's token as a header for github.com alone: never in a URL or a config file, and with no credential helper to ask the person's login once the token is refused.
	private async pushTo(folder: string): Promise<PushTo> {
		if (this.pushToken === undefined) return { remote: 'origin', upstream: ['-u'], env: undefined };
		const remote = `https://github.com/${this.repo}.git`;
		const rewritten = await this.rewrittenPush(folder, remote);
		if (rewritten !== null) return { refused: rewritten };
		const basic = Buffer.from(`x-access-token:${await this.pushToken()}`).toString('base64');
		return {
			remote,
			upstream: [],
			env: {
				GIT_TERMINAL_PROMPT: '0',
				GIT_CONFIG_COUNT: '2',
				GIT_CONFIG_KEY_0: 'http.https://github.com/.extraHeader',
				GIT_CONFIG_VALUE_0: `Authorization: Basic ${basic}`,
				GIT_CONFIG_KEY_1: 'credential.helper',
				GIT_CONFIG_VALUE_1: ''
			}
		};
	}

	// Why git would not push `remote` as itself, or null when it would. git applies the person's `url.<base>.insteadOf` and `pushInsteadOf` rules to an address on the command line too, so a rule that sends github.com to ssh would drop the header and push with the person's key. git has no command that says where a push to an address goes, so the rules are read from its config and applied as git applies them (`pushedTo`).
	private async rewrittenPush(folder: string, remote: string): Promise<string | null> {
		const got = await this.plumbing(folder, ['config', '-z', '--list']);
		if (!got.ok) return `git could not read its url rules: ${firstLine(got.why)}`;
		if (pushedTo(remote, got.out) === remote) return null;
		// the address it goes to is not said, as a rule may carry a password in it
		return `git's url.<base>.insteadOf or pushInsteadOf config sends a push to ${remote} to another address, where the Nightjar App's token would not go and the push could go out as you; Nightjar does not push as you instead, so remove that rule for github.com`;
	}

	// A refused push said as one: of the App's token, when the push carried it and GitHub did not take it.
	private pushRefusal(err: string): string {
		if (this.pushToken !== undefined && TOKEN_REFUSED.test(err)) {
			return `GitHub refused the Nightjar App's token (${pushFault(err)}); Nightjar does not push as you instead, so check that the App is installed on ${this.repo} with write access to its contents`;
		}
		return pushFault(err);
	}

	async push(folder: string, branch: string): Promise<void> {
		// a push moves the head commit the list gives
		this.listed = null;
		const to = await this.pushTo(folder);
		if ('refused' in to) throw new GitHubFailure(`git could not push ${branch}: ${to.refused}`);
		const got = await this.git(
			['push', '-q', ...to.upstream, to.remote, `HEAD:refs/heads/${branch}`],
			folder,
			undefined,
			to.env
		);
		if (got.missing) throw new GitHubFailure('git is not on the PATH.');
		if (!got.ok) {
			// push protection's refusal is read from what GitHub said, here and nowhere else; any other failure is git's to sort
			const spots = secretSpots(got.err);
			if (spots !== null) throw new SecretRefused('GitHub', spots);
			throw new GitHubFailure(`git could not push ${branch}: ${this.pushRefusal(got.err)}`);
		}
		// A push to the repo's address, not to origin, moves no remote-tracking ref, so origin's ref for the branch is moved to what was pushed, as a push to origin would: `branchPushed` reads it. The push stands if git cannot, so its failure is not one.
		if (to.remote !== 'origin') {
			await this.plumbing(folder, ['update-ref', `refs/remotes/origin/${branch}`, 'HEAD']);
		}
		this.listed = null;
	}

	// Every page of the open pull requests, oldest first, one list shared by `openPulls`, `nightjarDrafts` and `botPulls` for `listShareMs`, so one poll of the page lists them once; with none, each call lists them. A write or push of its own drops it, so a call after one lists again; a list that failed is not shared.
	private openList(): Promise<ListedPull[]> {
		const at = this.now();
		if (this.listed !== null && at - this.listed.at < this.listShareMs) return this.listed.list;
		const query = new URLSearchParams({ state: 'open', sort: 'created', direction: 'asc' });
		const list = this.api.everyPage(
			'list the open pull requests',
			`repos/${this.repo}/pulls?${query.toString()}`,
			z.array(ListedPullSchema),
			(page) => page
		);
		const shared = { at, list };
		this.listed = shared;
		list.catch(() => {
			if (this.listed === shared) this.listed = null;
		});
		return list;
	}

	// GitHub has no API to put an image in a pull request's body, so the screenshots go on a branch of their own (docs/adr/0025): one commit with no parent, holding only them, force-pushed to EVIDENCE_PREFIX and the branch's name. It is made with git's plumbing, which writes objects and nothing else, so the Feature's branch, index and working tree are never touched. Each link names the commit, so a later build's push leaves an earlier draft's images where they were.
	async attachEvidence(
		folder: string,
		branch: string,
		files: readonly string[]
	): Promise<EvidenceLink[]> {
		// the commit's tree is flat, so each screenshot is named by its file's name; a second of one name is left out
		const named = new Map<string, string>();
		const twice: EvidenceLink[] = [];
		for (const file of files) {
			const name = basename(file);
			if (named.has(name)) twice.push({ file, why: `another screenshot is named ${name}` });
			else named.set(name, file);
		}
		const each = [...named];
		if (each.length === 0) return twice;
		const ref = evidenceBranchFor(branch);
		const unattached = (why: string) => [...each.map(([, file]) => ({ file, why })), ...twice];
		const made = await this.evidenceCommit(folder, branch, each);
		if (!made.ok)
			return unattached(`git could not make the commit of ${ref}: ${firstLine(made.why)}`);
		const to = await this.pushTo(folder);
		if ('refused' in to) return unattached(`git could not push ${ref}: ${to.refused}`);
		const pushed = await this.plumbing(
			folder,
			['push', '-q', '--force', to.remote, `${made.out}:refs/heads/${ref}`],
			undefined,
			to.env
		);
		if (!pushed.ok) return unattached(`git could not push ${ref}: ${this.pushRefusal(pushed.why)}`);
		return [
			...each.map(([name, file]) => ({
				file,
				url: `https://github.com/${this.repo}/blob/${made.out}/${encodeURIComponent(name)}?raw=true`
			})),
			...twice
		];
	}

	// The parentless commit holding `each` file under its name, made in `folder` as hash-object, mktree and commit-tree; its hash, or why git could not make it.
	private async evidenceCommit(
		folder: string,
		branch: string,
		each: readonly (readonly [string, string])[]
	): Promise<Plumbed> {
		// --no-filters keeps a repo's own filters, such as Git LFS, from storing anything but the PNG's bytes
		const blobs = await this.plumbing(folder, [
			'hash-object',
			'-w',
			'--no-filters',
			'--',
			...each.map(([, file]) => file)
		]);
		if (!blobs.ok) return blobs;
		const hashes = blobs.out.split('\n').filter((line) => line !== '');
		if (hashes.length !== each.length) {
			return {
				ok: false,
				why: `git hash-object gave ${String(hashes.length)} hashes for ${String(each.length)} files`
			};
		}
		const entries = each.map(([name], i) => `100644 blob ${hashes[i] ?? ''}\t${name}\0`).join('');
		const tree = await this.plumbing(folder, ['mktree', '-z'], entries);
		if (!tree.ok) return tree;
		const message = `Evidence of ${branch}\n\nThe screenshots Nightjar took of the app, which its draft pull request shows. Never merged (docs/adr/0025).`;
		return this.plumbing(folder, ['commit-tree', tree.out, '-m', message]);
	}

	// One git command in `folder`: its output, trimmed, or why it failed; it never throws.
	private async plumbing(
		folder: string,
		args: readonly string[],
		input?: string,
		env?: Env
	): Promise<Plumbed> {
		const got = await this.git(args, folder, input, env).catch((fault: unknown): Run => ({
			ok: false,
			out: '',
			err: fault instanceof Error ? fault.message : String(fault),
			missing: false
		}));
		if (got.missing) return { ok: false, why: 'git is not on the PATH' };
		if (!got.ok) return { ok: false, why: got.err.trim() || `git ${args[0] ?? ''} failed` };
		return { ok: true, out: got.out.trim() };
	}

	async openPull(branch: string): Promise<Pull | null> {
		const owner = this.repo.split('/')[0] ?? '';
		const query = new URLSearchParams({ head: `${owner}:${branch}`, state: 'open' });
		const raw = await this.api.parse(
			`find the pull request of ${branch}`,
			[`repos/${this.repo}/pulls?${query.toString()}`],
			z.array(PullSchema)
		);
		const first = raw[0];
		return first ? toPull(first) : null;
	}

	async mergedPulls(branch: string): Promise<MergedPull[]> {
		const owner = this.repo.split('/')[0] ?? '';
		const query = new URLSearchParams({ head: `${owner}:${branch}`, state: 'closed' });
		const raw = await this.api.parse(
			`find the merged pull requests of ${branch}`,
			[`repos/${this.repo}/pulls?${query.toString()}`],
			z.array(ClosedPullSchema)
		);
		return raw.flatMap((p) =>
			p.merged_at == null || p.merge_commit_sha == null
				? []
				: [
						{
							head: p.head.sha,
							mergeCommit: p.merge_commit_sha,
							mergedAt: p.merged_at,
							...(p.html_url == null ? {} : { url: p.html_url })
						}
					]
		);
	}

	// The closed pull requests, most recently changed first, a page at a time until one changed before `since`: a merge changes a pull request, so no merge since then is further down. Those from this repo's own branches under Nightjar's prefixes that merged at or after `since` are kept.
	async mergedNightjarPulls(since: string): Promise<MergedNightjarPull[]> {
		const from = Date.parse(since);
		const own = (full: string | undefined) => full?.toLowerCase() === this.repo.toLowerCase();
		const query = new URLSearchParams({ state: 'closed', sort: 'updated', direction: 'desc' });
		const found: MergedNightjarPull[] = [];
		for (let page = 1; page <= MERGED_PAGES; page += 1) {
			const raw = await this.api.parse(
				"list Nightjar's merged pull requests",
				[`repos/${this.repo}/pulls?${query.toString()}&${PAGE}&page=${String(page)}`],
				z.array(ClosedListedSchema)
			);
			for (const p of raw) {
				const merged = p.merged_at == null ? NaN : Date.parse(p.merged_at);
				if (!(merged >= from) || !own(p.head.repo?.full_name)) continue;
				if (!this.branchPrefixes.some((prefix) => p.head.ref.startsWith(prefix))) continue;
				found.push({
					pull: toPull(p),
					branch: p.head.ref,
					body: p.body ?? '',
					mergedAt: p.merged_at ?? ''
				});
			}
			const last = raw.at(-1)?.updated_at;
			if (raw.length < PAGE_SIZE || (last != null && Date.parse(last) < from)) break;
		}
		return found.sort((a, b) => Date.parse(b.mergedAt) - Date.parse(a.mergedAt));
	}

	// What the commit's check runs and commit statuses say, whatever pull request it is on, with a red one before a pending one (a failure already known does not wait for the rest), the same red conclusions the Pull checks show, and every page of both lists.
	async commitChecks(commit: string): Promise<CommitCheckState> {
		const path = `repos/${this.repo}/commits/${commit}`;
		const short = commit.slice(0, 7);
		const runs = await this.api.everyPage(
			`read the check runs of ${short}`,
			`${path}/check-runs?filter=latest`,
			CheckRunsSchema,
			(page) => page.check_runs
		);
		const statuses = await this.api.everyPage(
			`read the commit statuses of ${short}`,
			`${path}/status`,
			StatusesSchema,
			(page) => page.statuses
		);
		if (runs.length + statuses.length === 0) return 'none';
		const red =
			runs.some((r) => r.status === 'completed' && RED.has(r.conclusion ?? '')) ||
			statuses.some((s) => s.state === 'failure' || s.state === 'error');
		if (red) return 'failed';
		const pending =
			runs.some((r) => r.status !== 'completed') || statuses.some((s) => s.state === 'pending');
		return pending ? 'pending' : 'passed';
	}

	// Secret scanning's push protection, as the repo's settings say: `enabled` is yes, `disabled` is no, and a token that cannot see the settings, or a status GitHub gives that is neither, is unknown.
	async pushProtection(): Promise<PushProtection> {
		const repo = await this.api.parse(
			'read the repo settings',
			[`repos/${this.repo}`],
			RepoSecuritySchema
		);
		const status = repo.security_and_analysis?.secret_scanning_push_protection?.status;
		if (status === 'enabled') return 'yes';
		return status === 'disabled' ? 'no' : 'unknown';
	}

	async createDraft(request: DraftRequest): Promise<Pull> {
		const made = await this.api.parse(
			`open a pull request for ${request.head}`,
			[
				'-X',
				'POST',
				`repos/${this.repo}/pulls`,
				'-f',
				`title=${request.title}`,
				'-f',
				`head=${request.head}`,
				'-f',
				`base=${request.base}`,
				'-f',
				`body=${request.body}`,
				'-F',
				'draft=true'
			],
			PullSchema
		);
		return toPull(made);
	}

	private async body(pull: Pull): Promise<string> {
		const n = String(pull.id);
		const raw = await this.api.parse(
			`read pull request #${n}`,
			[`repos/${this.repo}/pulls/${n}`],
			PullSchema
		);
		return raw.body ?? '';
	}

	private async setBody(pull: Pull, body: string): Promise<void> {
		const n = String(pull.id);
		await this.api.call(`update pull request #${n}`, [
			'-X',
			'PATCH',
			`repos/${this.repo}/pulls/${n}`,
			'-f',
			`body=${body}`
		]);
	}

	async editBody(pull: Pull, body: string): Promise<void> {
		// `body` may hold references blocks already, as a body read back does: the one block is made from both
		const given = split(body);
		const { lines } = split(await this.body(pull));
		await this.setBody(pull, join(given.text, unionLines(lines, given.lines)));
	}

	async conflicts(pull: Pull): Promise<ConflictState> {
		const n = String(pull.id);
		const raw = await this.api.parse(
			`read pull request #${n}`,
			[`repos/${this.repo}/pulls/${n}`],
			PullSchema
		);
		return conflictOf(raw.mergeable);
	}

	async pullState(pull: Pull): Promise<PullState> {
		const n = String(pull.id);
		const raw = await this.api.parse(
			`read pull request #${n}`,
			[`repos/${this.repo}/pulls/${n}`],
			MergedSchema
		);
		return {
			merged: raw.merged === true || raw.merged_at != null,
			...(raw.merged_at == null ? {} : { mergedAt: raw.merged_at }),
			...(raw.title == null ? {} : { title: raw.title }),
			commits: await this.commits(pull)
		};
	}

	// The repo's newest `release/` branch: the one whose name sorts last with its numbers read as numbers (`release/2026.10` after `release/2026.9`), or null when it has none.
	private async newestRelease(): Promise<{ name: string; head: string } | null> {
		const refs = await this.api.everyPage(
			`list the release branches of ${this.repo}`,
			`repos/${this.repo}/git/matching-refs/heads/release/`,
			RefsSchema,
			(refs) => refs
		);
		const branches = refs
			.map((r) => ({ name: r.ref.replace(/^refs\/heads\//, ''), head: r.object.sha }))
			.filter((b) => b.name.startsWith('release/'));
		return (
			branches.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).at(-1) ??
			null
		);
	}

	// Whether the merged pull request's change is on the newest release branch (docs/adr/0023): its merge commit is on the branch, by the compare API, or a commit on the branch's last page names it, as `git cherry-pick -x` does with `(cherry picked from commit <id>)`. A pull request not merged is not yet. Read-only: the cherry-pick is the person's.
	async releaseState(pull: Pull): Promise<ReleaseState> {
		const newest = await this.newestRelease();
		if (newest === null) return 'no release branch';
		const branch = newest.name;
		// only the branch list is read again while the branch's head has not moved since this pull request was found not yet in it
		const seen = this.notYet.get(pull.id);
		if (seen?.branch === branch && seen.head === newest.head) return 'not yet';
		let merge = this.merges.get(pull.id);
		if (merge === undefined) {
			const n = String(pull.id);
			const raw = await this.api.parse(
				`read pull request #${n}`,
				[`repos/${this.repo}/pulls/${n}`],
				MergedSchema
			);
			// an open pull request carries the commit of a trial merge, which no branch holds
			if (raw.merged !== true && raw.merged_at == null) return 'not yet';
			if (raw.merge_commit_sha == null) return 'not yet';
			merge = raw.merge_commit_sha;
			this.merges.set(pull.id, merge);
		}
		const state = await this.releasedAs(branch, merge);
		if (state === 'not yet') this.notYet.set(pull.id, { branch, head: newest.head });
		else this.notYet.delete(pull.id);
		return state;
	}

	// Whether the merge commit is on the release branch: the compare API puts it there, or a commit of the branch's newest hundred names it. GitHub's list gives each message whole, so the `-x` line is never cut off.
	private async releasedAs(branch: string, merge: string): Promise<ReleaseState> {
		const at = branch.split('/').map(encodeURIComponent).join('/');
		const compared = await this.api.find(
			`compare ${merge.slice(0, 7)} with ${branch}`,
			[`repos/${this.repo}/compare/${merge}...${at}?per_page=1`],
			CompareSchema
		);
		if (compared?.status === 'ahead' || compared?.status === 'identical') return 'in release';
		const onBranch = await this.api.parse(
			`list the newest commits of ${branch}`,
			[`repos/${this.repo}/commits?sha=${encodeURIComponent(branch)}&${PAGE}`],
			BranchCommitsSchema
		);
		return onBranch.some((c) => c.commit.message.includes(merge)) ? 'in release' : 'not yet';
	}

	async placeReferences(pull: Pull, references: readonly TicketReference[]): Promise<void> {
		const { text, lines } = split(await this.body(pull));
		const added = references.map((r) => placed(r, this.repo)).filter((l) => !lines.includes(l));
		if (added.length === 0) return;
		await this.setBody(pull, join(text, [...lines, ...added]));
	}

	async comment(pull: Pull, body: string): Promise<void> {
		const n = String(pull.id);
		await this.api.call(`comment on pull request #${n}`, [
			'-X',
			'POST',
			`repos/${this.repo}/issues/${n}/comments`,
			'-f',
			`body=${body}`
		]);
	}

	// The Nightjar mark as a label: a pull request is an issue on GitHub. GitHub takes a label the pull request already has without a fault, and makes a label the repo lacks.
	async markPull(pull: Pull): Promise<void> {
		const n = String(pull.id);
		await this.api.call(`label pull request #${n} ${this.mark}`, [
			'-X',
			'POST',
			`repos/${this.repo}/issues/${n}/labels`,
			'-f',
			`labels[]=${this.mark}`
		]);
	}

	// Asks `reviewer` for a review, which notifies them. GitHub refuses a request to the pull request's author (HTTP 422), so the build asks only when a Nightjar App opened it (docs/adr/0051); one already asked stays asked.
	async requestReview(pull: Pull, reviewer: string): Promise<void> {
		const n = String(pull.id);
		await this.api.call(`request a review of pull request #${n} from ${reviewer}`, [
			'-X',
			'POST',
			`repos/${this.repo}/pulls/${n}/requested_reviewers`,
			'-f',
			`reviewers[]=${reviewer}`
		]);
	}

	// One review on the head commit, its event COMMENT: the pull request's author and its reviewer are the same account, which GitHub lets neither approve nor request changes. GitHub refuses a whole review when one line comment is off the diff, so the issues are sorted by the diff first.
	async postReview(pull: Pull, review: Review): Promise<PostedReview> {
		const n = String(pull.id);
		const head = await this.api.parse(
			`read pull request #${n}`,
			[`repos/${this.repo}/pulls/${n}`],
			HeadSchema
		);
		const files = await this.api.everyPage(
			`list the files of pull request #${n}`,
			`repos/${this.repo}/pulls/${n}/files`,
			z.array(PullFileSchema),
			(page) => page
		);
		const lines = new Map(files.map((f) => [f.filename, newSideLines(f.patch)]));
		const onDiff = (file: string, line: number) => lines.get(file)?.has(line) === true;
		const { threads, apart, decisions } = placeIssues(review.issues, onDiff);
		// the new review replaces the earlier one, which stays as it was: its threads no person replied in are resolved first, with no reply in them
		const earlier = await this.earlierReview(pull);
		await this.resolveEarlierThreads(pull);
		const body = {
			commit_id: head.head.sha,
			event: 'COMMENT',
			body: reviewText(review, apart, earlier),
			comments: threads.map((issue) => ({
				path: issue.file,
				line: issue.line,
				side: 'RIGHT',
				body: threadText(issue)
			}))
		};
		const posted = await withJsonFile(body, (file) =>
			this.api.parse(
				`post the Review on pull request #${n}`,
				['-X', 'POST', `repos/${this.repo}/pulls/${n}/reviews`, '--input', file],
				PostedReviewSchema
			)
		);
		// each person's issue with Choices that has no line on the diff gets a Decision comment, which names the review it is from
		for (const issue of decisions) await this.comment(pull, decisionText(issue, posted.html_url));
		return { url: posted.html_url };
	}

	// The link of the last review postReview posted on the pull request: the signed-in account's, with a top text that ends with the footer. A reply Nightjar made in a thread is a review of its own too, with no body.
	private async earlierReview(pull: Pull): Promise<string | undefined> {
		const me = await this.login();
		const n = String(pull.id);
		const raw = await this.api.everyPage(
			`list the reviews of pull request #${n}`,
			`repos/${this.repo}/pulls/${n}/reviews`,
			z.array(ListedReviewSchema),
			(page) => page
		);
		const own = raw.filter(
			(r) => this.nightjars(r, me) && r.state !== 'PENDING' && endsWithFooter(r.body ?? '')
		);
		return own.at(-1)?.html_url;
	}

	// One page of the pull request's line threads, through GraphQL, from `cursor` on (null for the first page).
	private readThreads(n: string, cursor: string | null): Promise<z.infer<typeof ThreadsSchema>> {
		const [owner = '', name = ''] = this.repo.split('/');
		return this.api.parse(
			`list the line threads of pull request #${n}`,
			[
				'-X',
				'POST',
				'graphql',
				'-f',
				`query=${REVIEW_THREADS}`,
				'-f',
				`owner=${owner}`,
				'-f',
				`name=${name}`,
				'-F',
				`number=${n}`,
				...(cursor === null ? [] : ['-f', `cursor=${cursor}`])
			],
			ThreadsSchema
		);
	}

	// The ids, as REST numbers them, of the line comments in a resolved Review thread, whoever resolved it (GitHub does not say, and Nightjar resolves an earlier Review's threads as the signed-in person): the comment that starts it and every reply. Comments past the first hundred of a thread are left out, as GraphQL lists no more of them here, so they count as open.
	private async resolvedLineComments(pull: Pull): Promise<ReadonlySet<string>> {
		const n = String(pull.id);
		const resolved = new Set<string>();
		let cursor: string | null = null;
		for (let page = 1; page <= MAX_THREAD_PAGES; page += 1) {
			const got: z.infer<typeof ThreadsSchema> = await this.readThreads(n, cursor);
			const listed = got.data.repository?.pullRequest?.reviewThreads;
			if (listed === undefined) throw new GitHubFailure(`GitHub has no pull request #${n}.`);
			for (const thread of listed.nodes) {
				if (!thread.isResolved) continue;
				for (const c of thread.comments.nodes) {
					if (c.fullDatabaseId != null) resolved.add(String(c.fullDatabaseId));
				}
			}
			const next = listed.pageInfo.endCursor;
			if (!listed.pageInfo.hasNextPage || next == null) return resolved;
			cursor = next;
		}
		throw new GitHubFailure(
			`gh could not list the line threads of pull request #${n}: more than ${String(MAX_THREAD_PAGES)} pages.`
		);
	}

	// Resolves each unresolved Review thread on the pull request that no person replied in, through GraphQL, as only it can.
	private async resolveEarlierThreads(pull: Pull): Promise<void> {
		const n = String(pull.id);
		let cursor: string | null = null;
		for (let page = 1; page <= MAX_THREAD_PAGES; page += 1) {
			const got: z.infer<typeof ThreadsSchema> = await this.readThreads(n, cursor);
			const me = got.data.viewer.login;
			const listed = got.data.repository?.pullRequest?.reviewThreads;
			if (listed === undefined) throw new GitHubFailure(`GitHub has no pull request #${n}.`);
			for (const thread of listed.nodes) {
				if (thread.isResolved) continue;
				// a thread with more comments than one page holds has replies past it, so it is left open
				if (thread.comments.totalCount > thread.comments.nodes.length) continue;
				const comments = thread.comments.nodes.map((c) => ({
					author: c.author?.login ?? '',
					body: c.body
				}));
				if (!resolvedByLaterReview(comments, me)) continue;
				await this.api.call(`resolve a Review thread on pull request #${n}`, [
					'-X',
					'POST',
					'graphql',
					'-f',
					`query=${RESOLVE_THREAD}`,
					'-f',
					`id=${thread.id}`
				]);
			}
			const next = listed.pageInfo.endCursor;
			if (!listed.pageInfo.hasNextPage || next == null) return;
			cursor = next;
		}
		throw new GitHubFailure(
			`gh could not list the line threads of pull request #${n}: more than ${String(MAX_THREAD_PAGES)} pages.`
		);
	}

	// GitHub's REST API cannot take a pull request out of draft, so this asks its GraphQL API to mark it ready for review.
	async publish(pull: Pull): Promise<void> {
		const n = String(pull.id);
		const raw = await this.api.parse(
			`read pull request #${n}`,
			[`repos/${this.repo}/pulls/${n}`],
			PublishedSchema
		);
		if (raw.draft !== true) return;
		await this.api.call(`publish pull request #${n}`, [
			'-X',
			'POST',
			'graphql',
			'-f',
			`query=${READY_FOR_REVIEW}`,
			'-f',
			`id=${raw.node_id}`
		]);
	}

	// Open draft pull requests from this repo's own Nightjar branches, oldest first.
	async nightjarDrafts(listing: DraftsListing = {}): Promise<NightjarDraft[]> {
		const raw = await this.openList();
		const own = (full: string | undefined) => full?.toLowerCase() === this.repo.toLowerCase();
		const drafts: NightjarDraft[] = [];
		const ours = raw.filter(
			(p) =>
				// a draft, or a pull request Nightjar published itself, which its body's mark says
				(p.draft === true || publishedByNightjar(p.body ?? '')) &&
				this.branchPrefixes.some((prefix) => p.head.ref.startsWith(prefix)) &&
				own(p.head.repo?.full_name)
		);
		const glanceAt = ours.length === 0 ? () => undefined : await this.glance();
		await this.readStale(ours, {
			engaged: true,
			checks: glanceAt,
			commits: listing.commits === true
		});
		for (const p of ours) {
			const pull = toPull(p);
			const glanced = glanceAt(p);
			const { checks, count } = await this.pullChecks(p.head.sha, glanced);
			drafts.push({
				pull,
				branch: p.head.ref,
				headCommit: p.head.sha,
				body: p.body ?? '',
				checks,
				personEngaged: await this.ofPull('engaged', p, () => this.personEngaged(pull)),
				...(p.user == null ? {} : { author: p.user.login }),
				...(p.created_at == null ? {} : { openedAt: p.created_at }),
				checkCount: count,
				// GitHub's list leaves `mergeable` out
				conflicts: await this.listedConflicts(p, glanced),
				...(listing.commits === true
					? { commits: await this.ofPull('commits', p, () => this.commits(pull)) }
					: {})
			});
		}
		return drafts;
	}

	// Open pull requests, draft or not, from this repo's own branches that start with `prefix`, oldest first.
	async openPulls(prefix: string): Promise<OpenPull[]> {
		const raw = await this.openList();
		const own = (full: string | undefined) => full?.toLowerCase() === this.repo.toLowerCase();
		const found: OpenPull[] = [];
		const ours = raw.filter((p) => p.head.ref.startsWith(prefix) && own(p.head.repo?.full_name));
		// the reviews it reads for requests for changes say whether a person engaged too, which `nightjarDrafts` asks next
		await this.readStale(ours, { commits: true, asked: true, engaged: true });
		for (const p of ours) {
			const pull = toPull(p);
			found.push({
				pull,
				branch: p.head.ref,
				...(p.title == null ? {} : { title: p.title }),
				body: p.body ?? '',
				headCommit: p.head.sha,
				commits: await this.ofPull('commits', p, () => this.commits(pull)),
				changesRequested: await this.ofPull('asked', p, () => this.changesRequested(pull))
			});
		}
		return found;
	}

	// Open pull requests from this repo's own branches under any of `prefixes`, oldest first, with the Pull checks on each head commit.
	async botPulls(prefixes: readonly string[]): Promise<BotPull[]> {
		const raw = await this.openList();
		const own = (full: string | undefined) => full?.toLowerCase() === this.repo.toLowerCase();
		const found: BotPull[] = [];
		const theirs = raw.filter(
			(p) => prefixes.some((prefix) => p.head.ref.startsWith(prefix)) && own(p.head.repo?.full_name)
		);
		const glanceAt = theirs.length === 0 ? () => undefined : await this.glance();
		await this.readStale(theirs, { checks: glanceAt });
		for (const p of theirs) {
			found.push({
				pull: toPull(p),
				title: p.title ?? '',
				branch: p.head.ref,
				headCommit: p.head.sha,
				checks: (await this.pullChecks(p.head.sha, glanceAt(p))).checks,
				...(await this.behindOf(p.base?.ref, p.head.sha))
			});
		}
		return found;
	}

	// Whether the base branch holds commits the head lacks, by the compare API; left out when GitHub cannot compare them (404), so the pull request counts as up to date.
	private async behindOf(base: string | undefined, head: string): Promise<{ behind?: boolean }> {
		if (base === undefined || base === '') return {};
		const at = base.split('/').map(encodeURIComponent).join('/');
		const compared = await this.api.find(
			`compare ${head.slice(0, 7)} with ${base}`,
			[`repos/${this.repo}/compare/${at}...${head}?per_page=1`],
			BehindSchema
		);
		return compared === null ? {} : { behind: compared.behind_by > 0 };
	}

	// GitHub lists at most 250 commits of a pull request, oldest first; each is dated by its committer.
	private async commits(pull: Pull): Promise<PullCommit[]> {
		const n = String(pull.id);
		const raw = await this.api.everyPage(
			`list the commits of pull request #${n}`,
			`repos/${this.repo}/pulls/${n}/commits`,
			z.array(PullCommitSchema),
			(page) => page
		);
		return raw.map(({ sha, commit }) => ({
			id: sha,
			message: commit.message,
			at: commit.committer?.date ?? commit.author?.date ?? ''
		}));
	}

	private async changesRequested(pull: Pull): Promise<ChangeRequest[]> {
		const n = String(pull.id);
		const raw = await this.api.everyPage(
			`list the reviews of pull request #${n}`,
			`repos/${this.repo}/pulls/${n}/reviews`,
			z.array(ReviewSchema),
			(page) => page
		);
		return this.requestsIn(raw);
	}

	private async requestsIn(raw: readonly z.infer<typeof ReviewSchema>[]): Promise<ChangeRequest[]> {
		const found: ChangeRequest[] = [];
		for (const r of raw.filter((r) => r.state === 'CHANGES_REQUESTED')) {
			const { id, author, at, trusted } = await this.said('review', r.id, r, r.submitted_at ?? '');
			found.push({ id, author, at, trusted });
		}
		return found;
	}

	// The check runs and commit statuses on `sha`, and how many there are. With the glance's stamp they are kept until it changes. Without it, green ones are kept a while; pending or red ones, which a person may re-run, and none yet, before GitHub registers the first, are read each time.
	private pullChecks(
		sha: string,
		glanced?: Glanced
	): Promise<{ checks: PullChecks; count: number }> {
		const read = () => this.readChecks(sha);
		if (glanced !== undefined) return this.kept.get(`checks ${sha}`, glanced.checks, read);
		return this.kept.get(`checks ${sha}`, sha, read, {
			lasts: RECHECK_MS,
			keep: ({ checks, count }) => count > 0 && !checks.pending && checks.failed.length === 0
		});
	}

	// The glance at every open pull request, by number, each only while its head commit is the one the REST list gave; empty when GitHub could not answer it, so each pull request is read as without it. A Rate limit is thrown.
	private async glance(): Promise<(p: z.infer<typeof ListedPullSchema>) => Glanced | undefined> {
		const [owner = '', name = ''] = this.repo.split('/');
		let got: z.infer<typeof GlanceSchema>;
		try {
			got = await this.api.parse(
				'glance at the open pull requests',
				[
					'-X',
					'POST',
					'graphql',
					'-f',
					`query=${GLANCE}`,
					'-f',
					`owner=${owner}`,
					'-f',
					`name=${name}`
				],
				GlanceSchema
			);
		} catch (fault) {
			if (fault instanceof GitHubFailure) return () => undefined;
			throw fault;
		}
		const byNumber = new Map<number, Glanced>();
		for (const node of got.data.repository?.pullRequests.nodes ?? []) {
			const commit = node.commits.nodes[0]?.commit;
			if (commit === undefined) continue;
			const rollup = commit.statusCheckRollup;
			const checks =
				rollup === null
					? `${commit.oid} none`
					: [
							commit.oid,
							rollup.state,
							String(rollup.contexts.totalCount),
							counted(rollup.contexts.checkRunCountsByState),
							counted(rollup.contexts.statusContextCountsByState)
						].join(' ');
			byNumber.set(node.number, { sha: commit.oid, mergeable: node.mergeable, checks });
		}
		return (p) => {
			const found = byNumber.get(p.number);
			return found?.sha === p.head.sha ? found : undefined;
		};
	}

	// Whether listed pull request `p` conflicts: from the list when it says, else from the glance, else from a read of the pull request, which also has GitHub work it out.
	private async listedConflicts(
		p: z.infer<typeof ListedPullSchema>,
		glanced: Glanced | undefined
	): Promise<ConflictState> {
		if (p.mergeable !== undefined) return conflictOf(p.mergeable);
		if (glanced?.mergeable === 'CONFLICTING') return 'yes';
		if (glanced?.mergeable === 'MERGEABLE') return 'no';
		const pull = toPull(p);
		return this.ofPull('conflicts', p, () => this.conflicts(pull), {
			lasts: RECHECK_MS,
			keep: (c) => c !== 'unknown'
		});
	}

	private async readChecks(sha: string): Promise<{ checks: PullChecks; count: number }> {
		const commit = `repos/${this.repo}/commits/${sha}`;
		const short = sha.slice(0, 7);
		const runs = await this.api.parse(
			`read the check runs of ${short}`,
			[`${commit}/check-runs?filter=latest&${PAGE}`],
			CheckRunsSchema
		);
		const statuses = await this.api.parse(
			`read the commit statuses of ${short}`,
			[`${commit}/status?${PAGE}`],
			StatusesSchema
		);
		return this.checksFrom(runs, statuses);
	}

	// What the check runs and commit statuses on a commit say, as REST gives them.
	private async checksFrom(
		runs: z.infer<typeof CheckRunsSchema>,
		statuses: z.infer<typeof StatusesSchema>
	): Promise<{ checks: PullChecks; count: number }> {
		const pending =
			runs.check_runs.some((r) => r.status !== 'completed') ||
			statuses.statuses.some((s) => s.state === 'pending');
		const failed: FailedCheck[] = [];
		for (const r of runs.check_runs) {
			if (r.status === 'completed' && RED.has(r.conclusion ?? '')) {
				failed.push(await this.failedRun(r));
			}
		}
		for (const s of statuses.statuses) {
			if (s.state === 'failure' || s.state === 'error') {
				failed.push({ check: s.context, job: '', step: '', logTail: s.description ?? '' });
			}
		}
		return {
			checks: { pending, failed },
			count: runs.check_runs.length + statuses.statuses.length
		};
	}

	// An Actions job names its workflow, failed step and log; any other app's check run only itself, with what it says and its annotations.
	private async failedRun(r: CheckRun): Promise<FailedCheck> {
		const alone = {
			check: r.name,
			job: '',
			step: '',
			logTail: lines(r.output?.title, r.output?.summary)
		};
		if (r.app?.slug !== ACTIONS) {
			return { ...alone, logTail: lines(alone.logTail, ...(await this.annotations(r.id))) };
		}
		const known = this.jobs.get(r.id);
		if (known) return known;
		const job = await this.read(`repos/${this.repo}/actions/jobs/${String(r.id)}`, JobSchema);
		if (job === null) return alone;
		const log = await this.api.raw([`repos/${this.repo}/actions/jobs/${String(r.id)}/logs`]);
		const workflow = job.workflow_name ?? '';
		const read = log.ok && log.out.trim() !== '';
		const failure: FailedCheck = {
			check: workflow === '' ? job.name : `${workflow} / ${job.name}`,
			job: job.name,
			step: (job.steps ?? []).find((s) => RED.has(s.conclusion ?? ''))?.name ?? '',
			// an expired log, or a token that may not read it, leaves what the check run says
			logTail: read ? logTail(log.out) : alone.logTail,
			...(read ? { log: wholeLog(log.out) } : {})
		};
		this.jobs.set(r.id, failure);
		return failure;
	}

	// The first hundred annotations of check run `id`, each as `path:line  title` over its message; none when they cannot be read.
	private async annotations(id: number): Promise<string[]> {
		const found = await this.read(
			`repos/${this.repo}/check-runs/${String(id)}/annotations?${PAGE}`,
			AnnotationsSchema
		);
		return (found ?? []).map((a) => {
			const title = a.title == null || a.title === '' ? '' : `  ${a.title}`;
			return lines(`${a.path}:${String(a.end_line)}${title}`, a.message);
		});
	}

	// A call whose failure leaves the Pull check named less fully, not the pass stopped.
	private async read<T>(path: string, schema: z.ZodType<T>): Promise<T | null> {
		const got = await this.api.raw([path]);
		if (!got.ok) return null;
		try {
			const parsed = schema.safeParse(JSON.parse(got.out));
			return parsed.success ? parsed.data : null;
		} catch {
			return null;
		}
	}

	// the login gh is signed in as, or the Nightjar App's bot, which is Nightjar's own
	private login(): Promise<string> {
		if (this.actingLogin !== undefined) return this.actingLogin();
		if (this.signedIn === undefined) {
			const user = this.api.parse('read the signed-in account', ['user'], SignedInSchema);
			this.signedIn = user.then((u) => u.login);
		}
		return this.signedIn;
	}

	// Whether Nightjar wrote `a`: the login it acts as did, or, under a Nightjar App, the owner did and it ends with the footer, as Nightjar's words on a draft opened before the App were posted as the owner (docs/adr/0051).
	private nightjars(
		a: { readonly user?: { readonly login: string } | null; readonly body?: string | null },
		me: string
	): boolean {
		const login = a.user?.login;
		if (login === me) return true;
		return this.owner !== undefined && login === this.owner && endsWithFooter(a.body ?? '');
	}

	// A review or comment by any login but the one Nightjar acts as, save a review by the code-scanning bot; an inline comment is part of a review. Under a Nightjar App that is its bot, so the owner's own words engage the draft too (docs/adr/0004, 0051), save what the owner's login posted ending with the footer, which is Nightjar's (`nightjars`).
	private async personEngaged(pull: Pull): Promise<boolean> {
		const n = String(pull.id);
		// every page of both, as a hundred of the code scanner's reviews or Nightjar's comments, which count for none, may come before a person's
		const reviews = await this.api.everyPage(
			`read the reviews of pull request #${n}`,
			`repos/${this.repo}/pulls/${n}/reviews`,
			AuthoredSchema,
			(page) => page
		);
		const comments = await this.api.everyPage(
			`read the comments on pull request #${n}`,
			`repos/${this.repo}/issues/${n}/comments`,
			AuthoredSchema,
			(page) => page
		);
		return this.engagedBy(reviews, comments);
	}

	// Whether any of a pull request's `reviews` and `comments` is a person's, as `personEngaged` reads them.
	private async engagedBy(
		reviews: z.infer<typeof AuthoredSchema>,
		comments: z.infer<typeof AuthoredSchema>
	): Promise<boolean> {
		const me = await this.login();
		const said = [...reviews.filter((r) => r.user?.login !== CODE_SCANNING), ...comments];
		return said.some((a) => !this.nightjars(a, me));
	}

	async feedback(pull: Pull): Promise<Feedback[]> {
		const found = [
			...(await this.lineComments(pull)),
			...(await this.conversation(pull)),
			...(await this.reviews(pull)),
			...(await this.failedChecks(pull))
		];
		// stable, so what one moment shares stays in the order of the lists above
		return found.sort((a, b) => a.at.localeCompare(b.at));
	}

	// Each line comment a person wrote, but those in a resolved Review thread (GLOSSARY.md, Feedback): a reply that picks a Choice stays, as a person is told to reply with the letter or resolve the thread, and may do both. Only GraphQL says a thread is resolved, so it is read when there is a line comment to judge, and a failed read fails this one.
	private async lineComments(pull: Pull): Promise<Feedback[]> {
		const found = await this.lineFeedback(await this.listLineComments(pull));
		if (found.length === 0) return found;
		const resolved = await this.resolvedLineComments(pull);
		// a line comment's id is `comment:` and the number REST gives it, compared as a string as GraphQL sends it
		return found.filter(
			(f) => f.pick !== undefined || !resolved.has(f.id.slice('comment:'.length))
		);
	}

	private listLineComments(pull: Pull): Promise<LineComment[]> {
		const n = String(pull.id);
		return this.api.everyPage(
			`list the line comments on pull request #${n}`,
			`repos/${this.repo}/pulls/${n}/comments`,
			z.array(LineCommentSchema),
			(page) => page
		);
	}

	// Each line comment a person wrote; a trusted reply in a Review thread with Choices that picks one carries its pick.
	private async lineFeedback(raw: readonly LineComment[]): Promise<Feedback[]> {
		const byId = new Map(raw.map((c) => [c.id, c]));
		const found: Feedback[] = [];
		for (const c of raw.filter(hasWords)) {
			// a comment on a whole file has no line and is no older version
			const gone = c.line == null && c.subject_type !== 'file';
			const said: Feedback = {
				...(await this.said('comment', c.id, c, c.created_at)),
				path: c.path,
				...(c.line == null ? {} : { line: c.line }),
				...(gone ? { outdated: true as const } : {})
			};
			const first = c.in_reply_to_id == null ? undefined : byId.get(c.in_reply_to_id);
			const asked = first === undefined ? null : readQuestion(first.body ?? '');
			found.push(
				first === undefined || asked === null
					? said
					: pickedIn(said, { id: `comment:${String(first.id)}`, choices: asked.choices })
			);
		}
		return found;
	}

	// The person's issues with Choices of the last review postReview posted (of every one, for `every`, oldest first): the Review threads that review holds, each the line comment that starts it, in the Review's order, then the Decision comments it was posted with, by their numbers.
	async questions(pull: Pull, scope: QuestionScope = 'last'): Promise<ChoiceQuestion[]> {
		const me = await this.login();
		const n = String(pull.id);
		const reviews = await this.api.everyPage(
			`list the reviews of pull request #${n}`,
			`repos/${this.repo}/pulls/${n}/reviews`,
			z.array(ListedReviewSchema),
			(page) => page
		);
		const mine = reviews.filter(
			(r) => this.nightjars(r, me) && r.state !== 'PENDING' && endsWithFooter(r.body ?? '')
		);
		const chosen = scope === 'every' ? mine : mine.slice(-1);
		if (chosen.length === 0) return [];
		const raw = await this.listLineComments(pull);
		const conversation = await this.listConversation(pull);
		const everyDecision = await this.decisionsIn(conversation);
		const asked = chosen.flatMap((review) => {
			const threads = raw.flatMap((c) => {
				if (c.pull_request_review_id !== review.id || c.in_reply_to_id != null) return [];
				const question = readQuestion(c.body ?? '');
				return question === null
					? []
					: [
							{
								id: `comment:${String(c.id)}`,
								...question,
								...(c.html_url === undefined ? {} : { url: c.html_url })
							}
						];
			});
			const decisions = everyDecision
				.filter((d) => d.review === review.html_url)
				.sort((a, b) => a.number - b.number);
			return [...threads, ...decisions];
		});
		if (asked.length === 0) return [];
		const feedback = [
			...(await this.lineFeedback(raw)),
			...(await this.conversationFeedback(conversation))
		];
		return questionsWith(asked, feedback);
	}

	private listConversation(pull: Pull): Promise<ConversationComment[]> {
		const n = String(pull.id);
		return this.api.everyPage(
			`list the comments on pull request #${n}`,
			`repos/${this.repo}/issues/${n}/comments`,
			z.array(ConversationCommentSchema),
			(page) => page
		);
	}

	// The Decision comments among the conversation comments, oldest first: those Nightjar wrote (`nightjars`).
	private async decisionsIn(
		raw: readonly ConversationComment[]
	): Promise<(AskedDecision & { readonly id: string })[]> {
		const found: (AskedDecision & { readonly id: string })[] = [];
		for (const c of raw) {
			const asked = readDecision(c.body ?? '');
			if (asked !== null && this.nightjars(c, await this.login())) {
				found.push({
					id: `comment:${String(c.id)}`,
					...asked,
					...(c.html_url === undefined ? {} : { url: c.html_url })
				});
			}
		}
		return found;
	}

	private async conversation(pull: Pull): Promise<Feedback[]> {
		return this.conversationFeedback(await this.listConversation(pull));
	}

	// Each conversation comment a person wrote; a trusted one that picks a Choice of a Decision above it carries its pick.
	private async conversationFeedback(raw: readonly ConversationComment[]): Promise<Feedback[]> {
		const found: Feedback[] = [];
		// GitHub lists a pull request's comments oldest first; a comment picks only among the Decisions above it
		const above: (AskedDecision & { readonly id: string })[] = [];
		for (const c of raw) {
			const asked = readDecision(c.body ?? '');
			// the login is read only once a comment reads as a Decision
			if (asked !== null && this.nightjars(c, await this.login())) {
				above.push({ id: `comment:${String(c.id)}`, ...asked });
			} else if (hasWords(c)) {
				found.push(pickedInDecision(await this.said('comment', c.id, c, c.created_at), above));
			}
		}
		return found;
	}

	private async reviews(pull: Pull): Promise<Feedback[]> {
		const n = String(pull.id);
		const raw = await this.api.everyPage(
			`list the reviews of pull request #${n}`,
			`repos/${this.repo}/pulls/${n}/reviews`,
			z.array(ReviewSchema),
			(page) => page
		);
		const found: Feedback[] = [];
		for (const r of raw.filter(hasWords)) {
			// a review still being written is seen by its author alone
			if (r.state === 'PENDING') continue;
			found.push(await this.said('review', r.id, r, r.submitted_at ?? ''));
		}
		return found;
	}

	private async said(
		kind: 'comment' | 'review',
		id: number,
		raw: z.infer<typeof ConversationCommentSchema> | z.infer<typeof ReviewSchema>,
		at: string
	): Promise<Feedback> {
		const author = raw.user?.login ?? '';
		return {
			id: `${kind}:${String(id)}`,
			kind,
			author,
			body: raw.body ?? '',
			at,
			trusted: author !== '' && (await this.trust.isTrusted(author, raw.author_association))
		};
	}

	private async failedChecks(pull: Pull): Promise<Feedback[]> {
		const n = String(pull.id);
		const head = await this.api.parse(
			`read pull request #${n}`,
			[`repos/${this.repo}/pulls/${n}`],
			HeadSchema
		);
		const runs = await this.api.everyPage(
			`list the check runs of pull request #${n}`,
			`repos/${this.repo}/commits/${head.head.sha}/check-runs`,
			CheckRunsSchema,
			(page) => page.check_runs
		);
		return runs
			.filter((run) => FAILED.includes(run.conclusion ?? ''))
			.map((run): Feedback => {
				const slug = (run.app?.slug ?? '').toLowerCase();
				return {
					id: `check:${String(run.id)}`,
					kind: 'check',
					author: slug,
					body: checkBody(run),
					at: run.completed_at ?? run.started_at ?? '',
					trusted: slug === ACTIONS || this.trustedChecks.includes(slug)
				};
			});
	}

	// A person's reply to their issue: in the Review thread its first comment starts, else (a Decision) on the conversation, as written and with no footer.
	async answer(pull: Pull, question: string, body: string): Promise<void> {
		const n = String(pull.id);
		const named = /^comment:(\d+)$/.exec(question);
		if (named === null) throw new GitHubFailure(`${question} is no id of a question.`);
		const number = named[1] ?? '';
		const line = await this.api.find(
			`read comment ${number}`,
			[`repos/${this.repo}/pulls/comments/${number}`],
			LineCommentSchema
		);
		if (line !== null && (line.pull_request_url ?? '').endsWith(`/pulls/${n}`)) {
			await this.api.call(`reply to comment ${number}`, [
				'-X',
				'POST',
				`repos/${this.repo}/pulls/${n}/comments/${String(line.in_reply_to_id ?? line.id)}/replies`,
				'-f',
				`body=${body}`
			]);
			return;
		}
		await this.comment(pull, body);
	}

	async reply(pull: Pull, feedbackId: string, body: string): Promise<void> {
		const n = String(pull.id);
		const named = FEEDBACK_ID.exec(feedbackId);
		if (named === null) throw new GitHubFailure(`${feedbackId} is no id of feedback.`);
		const [, kind, number = ''] = named;
		if (kind === 'comment') {
			const line = await this.api.find(
				`read comment ${number}`,
				[`repos/${this.repo}/pulls/comments/${number}`],
				LineCommentSchema
			);
			// a conversation comment may share a number with a line comment of another pull request
			if (line !== null && (line.pull_request_url ?? '').endsWith(`/pulls/${n}`)) {
				const thread = String(line.in_reply_to_id ?? line.id);
				await this.api.call(`reply to comment ${number}`, [
					'-X',
					'POST',
					`repos/${this.repo}/pulls/${n}/comments/${thread}/replies`,
					'-f',
					`body=${withFooter(body, REPLY_ARTICLE)}`
				]);
				return;
			}
		}
		await this.comment(pull, answerText(await this.answered(n, kind, number, feedbackId), body));
	}

	// the text a reply on the conversation quotes, as feedback() gives it
	private async answered(
		n: string,
		kind: string | undefined,
		number: string,
		feedbackId: string
	): Promise<string> {
		const what = `read ${feedbackId}`;
		if (kind === 'check') {
			const run = await this.api.find(
				what,
				[`repos/${this.repo}/check-runs/${number}`],
				CheckRunSchema
			);
			if (run === null) throw gone(feedbackId, n);
			return checkBody(run);
		}
		if (kind === 'review') {
			const review = await this.api.find(
				what,
				[`repos/${this.repo}/pulls/${n}/reviews/${number}`],
				BodySchema
			);
			if (review === null) throw gone(feedbackId, n);
			return review.body ?? '';
		}
		const said = await this.api.find(
			what,
			[`repos/${this.repo}/issues/comments/${number}`],
			ConversationBodySchema
		);
		// the comments endpoint is the whole repo's, so one of another pull request is found too
		if (said === null || !(said.issue_url ?? '').endsWith(`/issues/${n}`))
			throw gone(feedbackId, n);
		return said.body ?? '';
	}
}
