// Many issues read in one GraphQL query, each by an alias, so `nightjar ui`'s poll makes one call for every MANY issues and not one for each (Tracker.readMany).
import { z } from 'zod';
import { firstLine } from '../git.js';
import { GitHubFailure, type GitHubApi } from './api.js';

// GitHub counts each list a query asks for as a hundredth of a point, so a query of 50 issues costs a point or two of the 5,000 an hour
export const MANY = 50;

// An issue as a query names it: its repo, `owner/name`, and its number.
export interface IssueAt {
	readonly repo: string;
	readonly n: string;
}

// What every read asks of an issue: what `feature` and `standing` give.
export const ISSUE_FIELDS =
	'number title body state labels(first: 100) { nodes { name } } assignees(first: 100) { nodes { login } } parent { number repository { nameWithOwner } } subIssuesSummary { total }';

// Its comments, oldest first, a hundred as the REST read takes; a Bot's login comes without the `[bot]` REST gives it
export const COMMENT_FIELDS =
	'comments(first: 100) { nodes { body createdAt authorAssociation author { __typename login } } }';

// Its sub-issues, and how many issues block it and each of them, so only those with blockers are asked for them
export const TICKET_FIELDS =
	'issueDependenciesSummary { totalBlockedBy } subIssues(first: 100) { nodes { number title state repository { nameWithOwner } issueDependenciesSummary { totalBlockedBy } } }';

// The issues that block it, open and closed
export const BLOCKER_FIELDS =
	'blockedBy(first: 100) { nodes { number state repository { nameWithOwner } } }';

const Nodes = <T extends z.ZodType>(node: T) => z.looseObject({ nodes: z.array(node) });

const RepoSchema = z.looseObject({ nameWithOwner: z.string() });

const BlockedSchema = z.looseObject({ totalBlockedBy: z.int() });

export const IssueNodeSchema = z.looseObject({
	number: z.int(),
	title: z.string(),
	body: z.string(),
	state: z.string(),
	labels: Nodes(z.looseObject({ name: z.string() })).nullable(),
	assignees: Nodes(z.looseObject({ login: z.string() })),
	parent: z.looseObject({ number: z.int(), repository: RepoSchema }).nullable(),
	subIssuesSummary: z.looseObject({ total: z.int() }),
	comments: Nodes(
		z.looseObject({
			body: z.string(),
			createdAt: z.string(),
			authorAssociation: z.string(),
			// null for a deleted account, as REST's `user` is
			author: z.looseObject({ __typename: z.string(), login: z.string() }).nullable()
		})
	).optional(),
	issueDependenciesSummary: BlockedSchema.optional(),
	subIssues: Nodes(
		z.looseObject({
			number: z.int(),
			title: z.string(),
			state: z.string(),
			repository: RepoSchema,
			issueDependenciesSummary: BlockedSchema
		})
	).optional()
});

export type IssueNode = z.infer<typeof IssueNodeSchema>;

export const BlockersSchema = z.looseObject({
	blockedBy: Nodes(z.looseObject({ number: z.int(), state: z.string(), repository: RepoSchema }))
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

// The query that reads each of `issues` with `fields`, each issue as i<number> under its repo's alias.
export function manyQuery(issues: readonly IssueAt[], fields: string): string {
	const aliases = repoAliases(issues);
	const blocks = [...aliases].map(([key, alias]) => {
		const inRepo = issues.filter((at) => at.repo.toLowerCase() === key);
		const [owner = '', name = ''] = (inRepo[0]?.repo ?? '').split('/');
		const each = [...new Set(inRepo.map((at) => at.n))]
			.map((n) => `i${n}: issue(number: ${n}) { ...F }`)
			.join(' ');
		return `${alias}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { ${each} }`;
	});
	return `query { ${blocks.join(' ')} } fragment F on Issue { ${fields} }`;
}

const AnswerSchema = z.looseObject({
	data: z.record(z.string(), z.record(z.string(), z.unknown()).nullable()).nullable().optional()
});

// Each of `issues` read with `fields`, MANY to a query, by `keyOf`. GitHub answers an issue it cannot find (or a pull request) with null and an error, and gh then fails; the others are still read, and that one is left out. A query that gives no answer at all fails.
export async function readIssues<T>(
	api: GitHubApi,
	what: string,
	issues: readonly IssueAt[],
	fields: string,
	schema: z.ZodType<T>
): Promise<Map<string, T>> {
	const found = new Map<string, T>();
	const unique = [...new Map(issues.map((at) => [keyOf(at), at])).values()];
	for (let from = 0; from < unique.length; from += MANY) {
		const chunk = unique.slice(from, from + MANY);
		const got = await api.raw(['-X', 'POST', 'graphql', '-f', `query=${manyQuery(chunk, fields)}`]);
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
			const parsed = schema.safeParse(data[aliases.get(at.repo.toLowerCase()) ?? '']?.[`i${at.n}`]);
			if (parsed.success) found.set(keyOf(at), parsed.data);
		}
	}
	return found;
}
