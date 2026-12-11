// What `init` and `doctor` read of an owner's repos for the Signal labels (docs/adr/0026): GitHub keeps labels per repo, so each repo that holds Features, one with a committed factory.json, needs them.
import { z } from 'zod';
import { SIGNALS, type SignalNames } from '../signals.js';
import { GitHubApi, GitHubFailure, type GhRunner } from './api.js';

const FileSchema = z.looseObject({ content: z.string(), encoding: z.string() });
const AccountSchema = z.looseObject({ type: z.string() });
const ReposSchema = z.array(
	z.looseObject({ full_name: z.string(), archived: z.boolean().optional() })
);
const LabelsSchema = z.array(z.looseObject({ name: z.string() }));

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// The text of `path` on the default branch of `repo`, as committed; null when the repo has no such file (or no commit at all).
export async function committedFile(
	gh: GhRunner,
	repo: string,
	path: string
): Promise<string | null> {
	const api = new GitHubApi(repo, gh);
	const found = await api.find(
		`read ${path} of ${repo}`,
		[`repos/${repo}/contents/${path}`],
		FileSchema
	);
	if (found === null) return null;
	if (found.encoding !== 'base64') {
		throw new GitHubFailure(`GitHub gave ${path} of ${repo} as ${found.encoding}, not base64.`);
	}
	return Buffer.from(found.content, 'base64').toString('utf8');
}

// Every repo of `owner` that is not archived, which cannot take a label: the organization's, the signed-in person's own (private ones too), or another user's public ones.
export async function reposOfOwner(gh: GhRunner, owner: string, me: string): Promise<string[]> {
	const api = new GitHubApi(owner, gh);
	const account = await api.parse(`read the account ${owner}`, [`users/${owner}`], AccountSchema);
	const path =
		account.type === 'Organization'
			? `orgs/${owner}/repos?type=all`
			: same(owner, me)
				? 'user/repos?affiliation=owner'
				: `users/${owner}/repos`;
	const repos = await api.everyPage(`list the repos of ${owner}`, path, ReposSchema, (p) => p);
	return repos.filter((r) => r.archived !== true).map((r) => r.full_name);
}

// A repo that has a committed factory.json but lacks Signal labels, with the names of those it lacks.
export interface LabelGap {
	readonly repo: string;
	readonly missing: readonly string[];
}

// What a pass over an owner's repos found.
export interface LabelAudit {
	// the repos with a committed factory.json, which are the ones that hold Features
	readonly checked: readonly string[];
	readonly gaps: readonly LabelGap[];
}

// Each repo of `owner` with a committed factory.json, and which of the Signal labels it lacks, matched without regard to case as GitHub keeps label names. Reads only; it creates no label.
export async function auditSignalLabels(
	gh: GhRunner,
	owner: string,
	me: string,
	names: SignalNames,
	// the file that makes a repo one that holds Features
	configFile: string
): Promise<LabelAudit> {
	const checked: string[] = [];
	const gaps: LabelGap[] = [];
	for (const repo of await reposOfOwner(gh, owner, me)) {
		if ((await committedFile(gh, repo, configFile)) === null) continue;
		checked.push(repo);
		const missing = await labelsLacking(gh, repo, names);
		if (missing.length > 0) gaps.push({ repo, missing });
	}
	return { checked, gaps };
}

// The names of the Signal labels `repo` lacks, matched without regard to case as GitHub keeps label names; empty when it has them all.
export async function labelsLacking(
	gh: GhRunner,
	repo: string,
	names: SignalNames
): Promise<string[]> {
	const wanted = [...new Set(SIGNALS.map((s) => names[s]))];
	const api = new GitHubApi(repo, gh);
	const has = new Set(
		(
			await api.everyPage(
				`list the labels of ${repo}`,
				`repos/${repo}/labels`,
				LabelsSchema,
				(p) => p
			)
		).map((l) => l.name.toLowerCase())
	);
	return wanted.filter((name) => !has.has(name.toLowerCase()));
}
