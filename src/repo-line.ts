// A Feature's `**Repo:**` line, the one repo it builds in, and whether a run in a repo keeps the Feature or skips it.

export const repoLine = (repo: string): string => `**Repo:** ${repo}`;

// the rest of the line, trimmed where it is read: no two parts of the pattern take the same space, so a long run of spaces or tabs costs linear time
const LINE = /^(?:\*\*)?Repo:(?:\*\*)?(.*)$/im;

// a repo as a Code host spells it: one to three parts joined by `/` (`owner/name`, `project/repo`, `organization/project/repo`, or a repo's name alone)
const NAME = /^[^\s/]+(?:\/[^\s/]+){0,2}$/;

export type Repo = { readonly repo: string } | { readonly fault: string };

// The repo a Feature's `**Repo:**` line names, a fault when the line names none, or null when the body has no such line.
export function repoOf(body: string): Repo | null {
	const found = LINE.exec(body);
	if (found === null) return null;
	// a name in backticks is read as the name
	const repo = (found[1] ?? '')
		.trim()
		.replace(/^`(.*)`$/, '$1')
		.trim();
	if (repo === '') return { fault: 'its `**Repo:**` line names no repo' };
	if (!NAME.test(repo)) {
		return { fault: `its \`**Repo:**\` line names \`${repo}\`, which is no repo name` };
	}
	return { repo };
}

const QUALIFIED_ITEM = /^([^/\s#]+\/[^/\s#]+)#\d+$/;

// The repo an item lives in when its id names one: on GitHub with `tracker.reach` "owner" (docs/adr/0026) an issue of another repo of the owner is `owner/name#N`, while one of the Tracker's own repo is its number alone. Null for a number, and for an id of any other form.
export function repoOfItem(id: string): string | null {
	return QUALIFIED_ITEM.exec(id)?.[1] ?? null;
}

const REPOS_LINE = /^(?:\*\*)?Repos:(?:\*\*)?(.*)$/im;

export type Repos = { readonly repos: readonly string[] } | { readonly fault: string };

// The repos a Sweep's `**Repos:**` line lists (docs/adr/0023), separated by commas or spaces and each named as `**Repo:**` names one, once whatever the case; a fault when the line lists none or a bad name, or null when the body has no such line.
export function reposOf(body: string): Repos | null {
	const found = REPOS_LINE.exec(body);
	if (found === null) return null;
	const repos: string[] = [];
	for (const part of (found[1] ?? '').split(/[,\s]+/)) {
		const name = part.replace(/^`(.*)`$/, '$1');
		if (name === '') continue;
		const named = repoOf(repoLine(name));
		if (named === null || 'fault' in named) {
			return { fault: `its \`**Repos:**\` line names \`${name}\`, which is no repo name` };
		}
		if (!repos.some((r) => r.toLowerCase() === named.repo.toLowerCase())) repos.push(named.repo);
	}
	return repos.length === 0 ? { fault: 'its `**Repos:**` line names no repo' } : { repos };
}

// Whether an item with a parent is a Ticket of it, so a Shortlist reads it as part of the parent, and is no Feature of its own: it has no children, and under a Sweep no `**Repo:**` line, which makes it one of the Sweep's Features.
export const isTicketUnder = (
	item: { readonly body: string; readonly children: number },
	parentBody: string
): boolean => item.children === 0 && !(reposOf(parentBody) !== null && repoOf(item.body) !== null);

// A Sweep's spec as each of its Features carries it: without the `**Repos:**` line, which lists many repos where a Feature builds in one.
export const withoutReposLine = (body: string): string =>
	body.replace(/^(?:\*\*)?Repos:(?:\*\*)?[^\n]*(?:\n[ \t]*\n|\n|$)/im, '').trim();

// Why a run never builds an item that has a `**Repos:**` line.
export const sweepNeverBuilt = (id: string): string =>
	`${repoOfItem(id) === null ? '#' : ''}${id} is a Sweep, as its \`**Repos:**\` line says, and a Sweep is never built. Run \`nightjar sweep ${id}\` to make its Features, and build those.`;

// Whether `named` is the repo `own`: the whole name or its last parts, whatever the case, so `app` and `proj/app` name `org/proj/app`.
export function namesRepo(named: string, own: string): boolean {
	const wanted = named.toLowerCase().split('/');
	const parts = own.toLowerCase().split('/');
	if (wanted.length > parts.length) return false;
	return wanted.every((part, i) => part === parts[parts.length - wanted.length + i]);
}

// Whether two names, either of which may leave off leading parts, name one repo.
export const sameRepo = (a: string, b: string): boolean => namesRepo(a, b) || namesRepo(b, a);

// The full name of the repo `named` names in the project of `own`, or null when it names one outside it. Its leading parts must be own's, whatever the case, so `other`, `proj/other` and `org/proj/other` all name `org/proj/other` beside `org/proj/app`.
export function inProject(named: string, own: string): string | null {
	const wanted = named.split('/');
	const parts = own.split('/');
	if (wanted.length > parts.length) return null;
	const lead = parts.slice(parts.length - wanted.length, -1);
	if (!wanted.slice(0, -1).every((part, i) => part.toLowerCase() === lead[i]?.toLowerCase())) {
		return null;
	}
	return [...parts.slice(0, -1), wanted.at(-1) ?? ''].join('/');
}

// Which repos a run builds in (docs/adr/0022): its Home repo, and with an Azure Repos Code host every other repo of the Home repo's project; on GitHub with `tracker.reach` "owner" (docs/adr/0026), every other repo of the Home repo's owner.
export interface RepoReach {
	// the Home repo, as its Code host names it
	readonly own: string;
	// whether the run may build in another repo of own's project, fetching it into ~/.nightjar/
	readonly others: boolean;
	// GitHub with `tracker.reach` "owner": the others are the repos of own's owner, and a Feature with no `**Repo:**` line builds in the repo it lives in, so it is never skipped for lacking one
	readonly owner?: boolean;
}

// A run that builds in its one repo, as before ADR 0022: it skips a Feature that names another.
export const oneRepo = (own: string): RepoReach => ({ own, others: false });

// The full name of the repo other than the Home repo that a Feature's body names and the run may build in, or null: the body names none, names the Home repo, or names one the run does not reach.
export function otherRepo(body: string, reach: RepoReach): string | null {
	const named = repoOf(body);
	if (named === null || 'fault' in named || namesRepo(named.repo, reach.own)) return null;
	return reach.others ? inProject(named.repo, reach.own) : null;
}

// The full name of the repo other than the Home repo that a Feature builds in, or null when it builds in the Home repo: the one its body names, else, on GitHub with `tracker.reach` "owner" (docs/adr/0026), the one it lives in (`livesIn`, null where its id names none).
export function awayRepo(body: string, livesIn: string | null, reach: RepoReach): string | null {
	if (repoOf(body) !== null || livesIn === null || reach.owner !== true) {
		return otherRepo(body, reach);
	}
	const full = inProject(livesIn, reach.own);
	return full === null || namesRepo(full, reach.own) ? null : full;
}

// Whether the run builds in more than one repo (docs/adr/0022): it reaches others, and one of `bodies`, the Features it holds now, names a repo other than the Home repo that it reaches. What ~/.nightjar/ records does not count: nothing removes a repo from it, so it would skip Features with no line for good.
export function manyRepos(reach: RepoReach, bodies: readonly string[]): boolean {
	return reach.others && bodies.some((b) => otherRepo(b, reach) !== null);
}

// Why a run skips a Feature with this body, or null when it keeps it. It keeps a Feature whose `**Repo:**` line names a repo it builds in, or names no repo (a fault the build hands back, as it does a bad `**Base:**` line). With no line, it keeps the Feature unless it builds in more than one repo (`many`), as it never guesses which; on GitHub with `tracker.reach` "owner" it keeps it, as the Feature builds in the repo it lives in. A run that does not know its repo's name (`reach` null) keeps every Feature.
export function skipWhy(body: string, reach: RepoReach | null, many = false): string | null {
	if (reach === null) return null;
	const named = repoOf(body);
	if (named === null) {
		return many && reach.owner !== true
			? 'it has no `**Repo:**` line, and this run builds in more than one repo, so it does not guess which'
			: null;
	}
	if ('fault' in named || namesRepo(named.repo, reach.own)) return null;
	if (!reach.others) {
		return `its \`**Repo:**\` line names \`${named.repo}\`, and this run builds in \`${reach.own}\``;
	}
	if (inProject(named.repo, reach.own) !== null) return null;
	const project = reach.own.split('/').slice(0, -1).join('/');
	const what = reach.owner === true ? 'owner' : 'project';
	return `its \`**Repo:**\` line names \`${named.repo}\`, which is not a repo of \`${project}\`, the ${what} this run builds in`;
}
