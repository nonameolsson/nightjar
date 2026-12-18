// Calls through `gh api`: as the person gh is signed in as, or, with a Nightjar App, as the App through the GH_TOKEN its runner adds (app-token.ts); no token is read or kept here.
import { homedir } from 'node:os';
import { z } from 'zod';
import { firstLine, run, type Env, type Run } from '../git.js';
import { RateLimit } from '../rate-limit.js';
import { ghGate, ghLimitOf, ghSlotsPath, inMachineSlot, type Gate } from './gh-limit.js';

// A GitHub call Nightjar cannot do without; its message names the call and gh's reason.
export class GitHubFailure extends Error {}

// What gh says of a call refused on the person's primary or secondary rate limit, and how a Rate limit names each.
const PRIMARY_LIMIT = /API rate limit exceeded/i;
const SECONDARY_LIMIT = /secondary rate limit/i;
const GITHUB_RATE_LIMIT = "GitHub's rate limit";
const GITHUB_SECONDARY_RATE_LIMIT = "GitHub's secondary rate limit";

// What `gh api rate_limit` answers that a Rate limit needs: each resource's reset, in epoch seconds.
const RateLimitSchema = z.looseObject({
	resources: z.record(z.string(), z.looseObject({ reset: z.number() }))
});

// One gh call; `env` is what the call adds to gh's environment, such as the Nightjar App's GH_TOKEN (app-token.ts).
export type GhRunner = (args: readonly string[], env?: Env) => Promise<Run>;

// Each call waits its turn at the process's one gate, then for a slot shared by every Nightjar process on the machine (gh-limit.ts), so a poll's burst of reads opens a few connections at a time.
export const ghRunner = (cwd: string, env: Env, gate: Gate = ghGate): GhRunner => {
	const limit = ghLimitOf(env);
	gate.limit = limit;
	const slots = ghSlotsPath(env.HOME ?? homedir());
	return (args, extra) =>
		gate.run(() =>
			inMachineSlot(slots, limit, () =>
				run('gh', args, cwd, extra === undefined ? env : { ...env, ...extra })
			)
		);
};

export const IssueSchema = z.looseObject({
	// GitHub's own id, which the sub-issue and dependency calls take
	id: z.int().optional(),
	number: z.int(),
	title: z.string(),
	body: z.string().nullable(),
	state: z.string(),
	labels: z.array(z.looseObject({ name: z.string() })),
	assignees: z
		.array(z.looseObject({ login: z.string() }))
		.nullable()
		.optional(),
	user: z.looseObject({ login: z.string() }).nullable(),
	sub_issues_summary: z.looseObject({ total: z.int(), completed: z.int().optional() }).optional(),
	// the issue this one is a sub-issue of; null or left out for an issue with no parent
	parent_issue_url: z.string().nullable().optional(),
	// the issues list also returns pull requests, which carry this
	pull_request: z.unknown().optional(),
	// the API address of the repo the issue lives in, such as https://api.github.com/repos/o/r
	repository_url: z.string().optional()
});

export type RawIssue = z.infer<typeof IssueSchema>;

// A Feature with more than 100 Tickets or comments is no Feature for one run.
const PAGE_SIZE = 100;

export const PAGE = `per_page=${String(PAGE_SIZE)}`;

// A list that long is no list a build can read.
const MAX_PAGES = 100;

export class GitHubApi {
	constructor(
		readonly repo: string,
		private readonly gh: GhRunner
	) {}

	// gh's own answer, for a caller that reads a refusal itself. A refusal on a rate limit, primary or secondary, is never the caller's to read: it is thrown as a RateLimit.
	async raw(args: readonly string[]): Promise<Run> {
		const got = await this.gh(['api', ...args]);
		if (got.missing) throw new GitHubFailure('gh is not on the PATH.');
		if (!got.ok) {
			// the secondary limit first: GitHub gives no reset for it, and `rate_limit` does not report it, so asking would only spend a call
			if (SECONDARY_LIMIT.test(got.err)) throw new RateLimit(GITHUB_SECONDARY_RATE_LIMIT);
			if (PRIMARY_LIMIT.test(got.err)) throw await this.rateLimit(args);
		}
		return got;
	}

	// The Rate limit a refused call ran into, with the reset of the resource it used; asking costs nothing against the quota. No reset when GitHub does not give one.
	private async rateLimit(args: readonly string[]): Promise<RateLimit> {
		const resource = args.includes('graphql') ? 'graphql' : 'core';
		const got = await this.gh(['api', 'rate_limit']);
		let reset: number | undefined;
		try {
			reset = got.ok
				? RateLimitSchema.parse(JSON.parse(got.out)).resources[resource]?.reset
				: undefined;
		} catch {
			reset = undefined;
		}
		return new RateLimit(GITHUB_RATE_LIMIT, reset === undefined ? undefined : reset * 1000);
	}

	private json(what: string, got: Run): unknown {
		if (!got.ok) throw new GitHubFailure(`gh could not ${what}: ${firstLine(got.err)}`);
		if (got.out.trim() === '') return null;
		try {
			const answer: unknown = JSON.parse(got.out);
			return answer;
		} catch {
			throw new GitHubFailure(`gh printed no JSON when asked to ${what}.`);
		}
	}

	private shaped<T>(what: string, value: unknown, schema: z.ZodType<T>): T {
		const parsed = schema.safeParse(value);
		if (!parsed.success) throw new GitHubFailure(`GitHub answered ${what} in a shape not known.`);
		return parsed.data;
	}

	async call(what: string, args: readonly string[]): Promise<unknown> {
		return this.json(what, await this.raw(args));
	}

	async parse<T>(what: string, args: readonly string[], schema: z.ZodType<T>): Promise<T> {
		return this.shaped(what, await this.call(what, args), schema);
	}

	// null when GitHub has no such thing (404); any other refusal is a failure.
	async find<T>(what: string, args: readonly string[], schema: z.ZodType<T>): Promise<T | null> {
		const got = await this.raw(args);
		if (!got.ok && /HTTP 404/.test(got.err)) return null;
		return this.shaped(what, this.json(what, got), schema);
	}

	// Every page of a list, a hundred to a page; `items` takes a page's items out of what GitHub answers.
	async everyPage<P, T>(
		what: string,
		path: string,
		schema: z.ZodType<P>,
		items: (page: P) => readonly T[]
	): Promise<T[]> {
		const joined = path.includes('?') ? '&' : '?';
		const all: T[] = [];
		for (let page = 1; page <= MAX_PAGES; page += 1) {
			const got = items(
				await this.parse(what, [`${path}${joined}${PAGE}&page=${String(page)}`], schema)
			);
			all.push(...got);
			if (got.length < PAGE_SIZE) return all;
		}
		throw new GitHubFailure(`gh could not ${what}: more than ${String(MAX_PAGES)} pages.`);
	}
}

const GH_INSTALL = 'https://cli.github.com/';

// A failed call said with how to install gh or sign it in, whichever it may need.
export const ghFix = (message: string): string =>
	message.includes('is not on the PATH')
		? `${message} Install it from ${GH_INSTALL}, then run \`gh auth login\`.`
		: `${message} If gh is not signed in, run \`gh auth login\`.`;

// owner/name from an origin such as git@github.com:o/r.git or https://github.com/o/r
export function repoFromRemote(url: string): string | null {
	const match = /github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(url.trim());
	return match ? `${match[1] ?? ''}/${match[2] ?? ''}` : null;
}

// The remote of the repo `name` of origin's owner, in the form origin is in (git@github.com:o/name.git, https://github.com/o/name), so the login that fetches the Home repo fetches it; null for an origin that is no GitHub repo.
export function siblingRemote(url: string, name: string): string | null {
	const trimmed = url.trim();
	const match = /^(.*github\.com[:/][^/\s]+\/)([^/\s]+?)((?:\.git)?\/?)$/.exec(trimmed);
	if (match === null) return null;
	return `${match[1] ?? ''}${name}${match[3] ?? ''}`;
}

// owner/name of the repo a GitHub API address names, such as https://api.github.com/repos/o/r or one of its issues; null for any other address.
export function repoOfApiUrl(url: string): string | null {
	return /\/repos\/([^/\s]+\/[^/\s?#]+)/.exec(url)?.[1] ?? null;
}
