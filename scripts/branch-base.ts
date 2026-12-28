// What the branch checks (docs:check, changelog:check, inside:check) share: the base a branch is compared with, and what it changed since.
import { execFileSync } from 'node:child_process';

export interface Verdict {
	readonly ok: boolean;
	readonly message: string;
}

export const git = (cwd: string, args: readonly string[]) =>
	execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

export const tryGit = (cwd: string, args: readonly string[]): string | null => {
	try {
		return git(cwd, args);
	} catch {
		return null;
	}
};

export type Branch =
	// no base, or a branch with nothing on it: why there is nothing to check
	| { readonly nothing: string }
	// the merge base's commit, and every path the working tree changed since it
	| { readonly base: string; readonly changed: readonly string[] };

// The base is the merge base of HEAD with `against`; the diff runs from it to the working tree, so a change not yet committed counts.
export function branchSince(cwd: string, against: string): Branch {
	if (tryGit(cwd, ['rev-parse', '--verify', '--quiet', `${against}^{commit}`]) === null) {
		const shallow = tryGit(cwd, ['rev-parse', '--is-shallow-repository'])?.trim() === 'true';
		return {
			nothing: `no ${against} to compare with${shallow ? ' in this shallow clone' : ''}, so there is no base and nothing to check.`
		};
	}
	// A merge not yet committed, as Nightjar checks a resolved one, already holds what it merges in: the base is the one the merge commit will have, or the base's own changes would count as the branch's.
	const merging = tryGit(cwd, ['rev-parse', '--verify', '--quiet', 'MERGE_HEAD']) !== null;
	const heads = merging ? ['HEAD', 'MERGE_HEAD'] : ['HEAD'];
	// with `against` first, git reads the other commits as one merge of them
	const base = tryGit(cwd, ['merge-base', against, ...heads])?.trim();
	if (base === undefined || base === '') {
		return {
			nothing: `HEAD shares no commit with ${against} in this clone (a shallow one?), so there is no base and nothing to check.`
		};
	}
	const head = git(cwd, ['rev-parse', 'HEAD']).trim();
	const changed = [
		...git(cwd, ['diff', '--name-only', '--no-renames', '-z', base, '--']).split('\0'),
		...git(cwd, ['ls-files', '--others', '--exclude-standard', '-z']).split('\0')
	].filter(Boolean);
	if (base === head && changed.length === 0) {
		return {
			nothing: `HEAD is ${against} itself, with no branch on it, so there is nothing to check.`
		};
	}
	return { base, changed };
}

// Runs a check as a script: the base is the branch `envName` names, or origin/main.
export function runAsScript(
	check: (cwd: string, against?: string) => Verdict,
	envName: string
): void {
	const base = process.env[envName];
	const verdict = check(process.cwd(), base === undefined || base === '' ? undefined : base);
	if (verdict.ok) console.log(verdict.message);
	else {
		console.error(verdict.message);
		process.exit(1);
	}
}
