// A Feature's `**Repo:**` line, the one repo it builds in, and whether a run in a repo keeps the Feature or skips it.

export const repoLine = (repo: string): string => `**Repo:** ${repo}`;

const LINE = /^(?:\*\*)?Repo:(?:\*\*)?[ \t]*(.*?)\s*$/im;

// a repo as a Code host spells it: one to three parts joined by `/` (`owner/name`, `project/repo`, `organization/project/repo`, or a repo's name alone)
const NAME = /^[^\s/]+(?:\/[^\s/]+){0,2}$/;

export type Repo = { readonly repo: string } | { readonly fault: string };

// The repo a Feature's `**Repo:**` line names, a fault when the line names none, or null when the body has no such line.
export function repoOf(body: string): Repo | null {
	const found = LINE.exec(body);
	if (found === null) return null;
	// a name in backticks is read as the name
	const repo = (found[1] ?? '').replace(/^`(.*)`$/, '$1').trim();
	if (repo === '') return { fault: 'its `**Repo:**` line names no repo' };
	if (!NAME.test(repo)) {
		return { fault: `its \`**Repo:**\` line names \`${repo}\`, which is no repo name` };
	}
	return { repo };
}

// Whether `named` is the repo `own`: the whole name or its last parts, whatever the case, so `app` and `proj/app` name `org/proj/app`.
export function namesRepo(named: string, own: string): boolean {
	const wanted = named.toLowerCase().split('/');
	const parts = own.toLowerCase().split('/');
	if (wanted.length > parts.length) return false;
	return wanted.every((part, i) => part === parts[parts.length - wanted.length + i]);
}

// Why a run in the repo `own` skips a Feature with this body, or null when it keeps it: the body has no `**Repo:**` line, the line names `own`, or it names no repo (a fault the build hands back, as it does a bad `**Base:**` line). A run that does not know its repo's name (`own` null) keeps every Feature.
export function skipWhy(body: string, own: string | null): string | null {
	if (own === null) return null;
	const named = repoOf(body);
	if (named === null || 'fault' in named || namesRepo(named.repo, own)) return null;
	return `its \`**Repo:**\` line names \`${named.repo}\`, and this run builds in \`${own}\``;
}
