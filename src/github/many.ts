// Many issues, or pull requests, read in one GraphQL query, each by an alias, so `nightjar ui`'s poll makes one call for every MANY and not one for each (Tracker.readMany, and the GitHub Code host's batched read of its pull requests).
import { z } from 'zod';
import { firstLine } from '../git.js';
import { GitHubFailure, type GitHubApi } from './api.js';

// GitHub counts each list a query asks for as a hundredth of a point, so a query of 50 issues costs a point or two of the 5,000 an hour
export const MANY = 50;

// An issue or pull request as a query names it: its repo, `owner/name`, and its number.
export interface IssueAt {
	readonly repo: string;
	readonly n: string;
}

// What a query reads: an issue as i<number> with fragment F, or a pull request as p<number> with fragment P.
interface Kind {
	readonly field: 'issue' | 'pullRequest';
	readonly alias: 'i' | 'p';
	readonly fragment: 'F on Issue' | 'P on PullRequest';
}

export const ISSUE: Kind = { field: 'issue', alias: 'i', fragment: 'F on Issue' };
export const PULL: Kind = { field: 'pullRequest', alias: 'p', fragment: 'P on PullRequest' };

// The login REST gives the author of a comment or review: GraphQL names a Bot without the `[bot]` REST, and so `me`, gives it
export const restLogin = (
	author: { readonly __typename: string; readonly login: string } | null
): string =>
	author === null ? '' : author.__typename === 'Bot' ? `${author.login}[bot]` : author.login;

// What every read asks of an issue: what `feature` and `standing` give.
export const ISSUE_FIELDS =
	'number title body state labels(first: 100) { nodes { name } } assignees(first: 100) { nodes { login } } parent { number repository { nameWithOwner } } subIssuesSummary { total }';

// Its comments, oldest first, a hundred as the REST read takes; a Bot's login comes without the `[bot]` REST gives it
export const COMMENT_FIELDS =
	'comments(first: 100) { nodes { body createdAt authorAssociation author { __typename login } } }';

// Its sub-issues, and how many issues block it and each of them, so only those with blockers are asked for them
export const TICKET_FIELDS =
	'issueDependenciesSummary { totalBlockedBy } subIssues(first: 100) { nodes { number title state repository { nameWithOwner } issueDependenciesSummary { totalBlockedBy } } }';

// When it and each sub-issue last changed, its milestone, and what tells a sub-issue that is a Ticket from one that is a Feature (`isTicketUnder`). A query that asks for TICKET_FIELDS too has its sub-issues named twice, which GraphQL reads as one list with the fields of both
export const STATE_FIELDS =
	'updatedAt milestone { title } subIssues(first: 100) { nodes { number title body state updatedAt subIssuesSummary { total } repository { nameWithOwner } issueDependenciesSummary { totalBlockedBy } } }';

// The issues that block it, open and closed
export const BLOCKER_FIELDS =
	'blockedBy(first: 100) { nodes { number state repository { nameWithOwner } } }';

const Nodes = <T extends z.ZodType>(node: T) => z.looseObject({ nodes: z.array(node) });

const RepoSchema = z.looseObject({ nameWithOwner: z.string() });

const BlockedSchema = z.looseObject({ totalBlockedBy: z.int() });

const CommentNodes = Nodes(
	z.looseObject({
		body: z.string(),
		createdAt: z.string(),
		authorAssociation: z.string(),
		// null for a deleted account, as REST's `user` is
		author: z.looseObject({ __typename: z.string(), login: z.string() }).nullable()
	})
);

export type CommentNode = z.infer<typeof CommentNodes>['nodes'][number];

export const IssueNodeSchema = z.looseObject({
	number: z.int(),
	title: z.string(),
	body: z.string(),
	state: z.string(),
	labels: Nodes(z.looseObject({ name: z.string() })).nullable(),
	assignees: Nodes(z.looseObject({ login: z.string() })),
	parent: z.looseObject({ number: z.int(), repository: RepoSchema }).nullable(),
	subIssuesSummary: z.looseObject({ total: z.int() }),
	comments: CommentNodes.optional(),
	issueDependenciesSummary: BlockedSchema.optional(),
	updatedAt: z.string().optional(),
	milestone: z.looseObject({ title: z.string() }).nullish(),
	subIssues: Nodes(
		z.looseObject({
			number: z.int(),
			title: z.string(),
			state: z.string(),
			// these three only with STATE_FIELDS
			body: z.string().optional(),
			updatedAt: z.string().optional(),
			subIssuesSummary: z.looseObject({ total: z.int() }).optional(),
			repository: RepoSchema,
			issueDependenciesSummary: BlockedSchema
		})
	).optional()
});

export type IssueNode = z.infer<typeof IssueNodeSchema>;

export const BlockersSchema = z.looseObject({
	blockedBy: Nodes(z.looseObject({ number: z.int(), state: z.string(), repository: RepoSchema }))
});

// What `openItems` reads of each issue beside its place in the list: its comments and what blocks it; each list's totalCount says when a hundred did not hold it all
export const TALK_FIELDS =
	'comments(first: 100) { totalCount nodes { body createdAt authorAssociation author { __typename login } } } blockedBy(first: 100) { totalCount nodes { number state repository { nameWithOwner } } }';

export const TalkSchema = z.looseObject({
	comments: CommentNodes.extend({ totalCount: z.int() }),
	blockedBy: BlockersSchema.shape.blockedBy.extend({ totalCount: z.int() })
});

// The key an issue is found by in what `readIssues` gives.
export const keyOf = (at: IssueAt): string => `${at.repo.toLowerCase()}#${at.n}`;

// Each repo of `issues` by its alias in the query, r0, r1…, in the order the issues first name it.
function repoAliases(issues: readonly IssueAt[]): Map<string, string> {
	const aliases = new Map<string, string>();
	for (const at of issues) {
		const key = at.repo.toLowerCase();
		if (!aliases.has(key)) aliases.set(key, `r${String(aliases.size)}`);
	}
	return aliases;
}

// The query that reads each of `issues` with `fields`, each as i<number> (or p<number>) under its repo's alias.
export function manyQuery(issues: readonly IssueAt[], fields: string, kind: Kind = ISSUE): string {
	const aliases = repoAliases(issues);
	const blocks = [...aliases].map(([key, alias]) => {
		const inRepo = issues.filter((at) => at.repo.toLowerCase() === key);
		const [owner = '', name = ''] = (inRepo[0]?.repo ?? '').split('/');
		const each = [...new Set(inRepo.map((at) => at.n))]
			.map(
				(n) =>
					`${kind.alias}${n}: ${kind.field}(number: ${n}) { ...${kind.fragment.split(' ')[0] ?? ''} }`
			)
			.join(' ');
		return `${alias}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { ${each} }`;
	});
	return `query { ${blocks.join(' ')} } fragment ${kind.fragment} { ${fields} }`;
}

const AnswerSchema = z.looseObject({
	data: z.record(z.string(), z.record(z.string(), z.unknown()).nullable()).nullable().optional()
});

// Each of `issues` (or, with PULL, pull requests) read with `fields`, MANY to a query, by `keyOf`. GitHub answers an issue it cannot find (or a pull request) with null and an error, and gh then fails; the others are still read, and that one is left out. A query that gives no answer at all fails.
export async function readIssues<T>(
	api: GitHubApi,
	what: string,
	issues: readonly IssueAt[],
	fields: string,
	schema: z.ZodType<T>,
	kind: Kind = ISSUE
): Promise<Map<string, T>> {
	const found = new Map<string, T>();
	const unique = [...new Map(issues.map((at) => [keyOf(at), at])).values()];
	for (let from = 0; from < unique.length; from += MANY) {
		const chunk = unique.slice(from, from + MANY);
		const got = await api.raw([
			'-X',
			'POST',
			'graphql',
			'-f',
			`query=${manyQuery(chunk, fields, kind)}`
		]);
		let answer: unknown = null;
		try {
			answer = JSON.parse(got.out);
		} catch {
			// no JSON: said below
		}
		const data = AnswerSchema.safeParse(answer).data?.data;
		if (data === undefined || data === null) {
			throw new GitHubFailure(
				`gh could not ${what}: ${got.ok ? 'GitHub gave no answer' : firstLine(got.err)}`
			);
		}
		const aliases = repoAliases(chunk);
		for (const at of chunk) {
			const parsed = schema.safeParse(
				data[aliases.get(at.repo.toLowerCase()) ?? '']?.[`${kind.alias}${at.n}`]
			);
			if (parsed.success) found.set(keyOf(at), parsed.data);
		}
	}
	return found;
}

// What the GitHub Code host reads of a pull request whose kept answers are stale: its commits, its reviews and comments, and the check runs and commit statuses on its head commit; each list's totalCount says when a hundred did not hold it all
export const PULL_FIELDS =
	'number commits(first: 100) { totalCount nodes { commit { oid message committedDate authoredDate } } } reviews(first: 100) { totalCount nodes { databaseId state body submittedAt authorAssociation author { __typename login } } } comments(first: 100) { totalCount nodes { body author { __typename login } } } head: commits(last: 1) { nodes { commit { oid statusCheckRollup { contexts(first: 100) { totalCount nodes { __typename ... on CheckRun { databaseId name status conclusion title summary checkSuite { app { slug } } } ... on StatusContext { context state description } } } } } } }';

// A check run or a commit status in a commit's roll-up
const RollupContextSchema = z.looseObject({
	__typename: z.string(),
	// a CheckRun's
	databaseId: z.int().nullish(),
	name: z.string().optional(),
	status: z.string().optional(),
	conclusion: z.string().nullish(),
	title: z.string().nullish(),
	summary: z.string().nullish(),
	checkSuite: z.looseObject({ app: z.looseObject({ slug: z.string() }).nullable() }).nullish(),
	// a StatusContext's
	context: z.string().optional(),
	state: z.string().optional(),
	description: z.string().nullish()
});

export type RollupContext = z.infer<typeof RollupContextSchema>;

const Login = z.looseObject({ __typename: z.string(), login: z.string() }).nullable();

export const PullNodeSchema = z.looseObject({
	number: z.int(),
	commits: z.looseObject({
		totalCount: z.int(),
		nodes: z.array(
			z.looseObject({
				commit: z.looseObject({
					oid: z.string(),
					message: z.string(),
					committedDate: z.string().nullish(),
					authoredDate: z.string().nullish()
				})
			})
		)
	}),
	reviews: z.looseObject({
		totalCount: z.int(),
		nodes: z.array(
			z.looseObject({
				databaseId: z.int().nullable(),
				state: z.string(),
				body: z.string(),
				submittedAt: z.string().nullable(),
				authorAssociation: z.string(),
				author: Login
			})
		)
	}),
	comments: z.looseObject({
		totalCount: z.int(),
		nodes: z.array(z.looseObject({ body: z.string(), author: Login }))
	}),
	head: Nodes(
		z.looseObject({
			commit: z.looseObject({
				oid: z.string(),
				statusCheckRollup: z
					.looseObject({
						contexts: z.looseObject({
							totalCount: z.int(),
							nodes: z.array(RollupContextSchema)
						})
					})
					.nullable()
			})
		})
	)
});

export type PullNode = z.infer<typeof PullNodeSchema>;
