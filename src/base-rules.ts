// The rules the Review is held to, read from the Feature's base branch and never from the branch under review: a Feature that edits CLAUDE.md or the standards is reviewed against the version it started from.
import { CONFIG_FILE, ConfigError } from './config.js';
import { run, type Env } from './git.js';

// What the repo's default standards file is called.
export const DEFAULT_STANDARDS = 'CODING_STANDARDS.md';

// The text of `path` on `ref`, or null when the ref has no such file.
export type BaseReader = (folder: string, ref: string, path: string) => Promise<string | null>;

// `git show <ref>:<path>` in the worktree, never through a shell.
export const gitShow =
	(env: Env): BaseReader =>
	async (folder, ref, path) => {
		const got = await run('git', ['show', `${ref}:${path}`], folder, env);
		return got.ok ? got.out : null;
	};

// The factory.json names of the files the Review reads besides CLAUDE.md and AGENTS.md.
export interface ReviewFiles {
	// review.standards; left out, CODING_STANDARDS.md when the base has one
	readonly standards?: string;
	// rules
	readonly rules?: string;
}

// The files the Review reads its rules from, in the order it reads them: the standards file, CLAUDE.md, AGENTS.md and the rules file, when factory.json names one.
export function reviewRuleFiles(files: ReviewFiles = {}): string[] {
	return [
		files.standards ?? DEFAULT_STANDARDS,
		'CLAUDE.md',
		'AGENTS.md',
		...(files.rules === undefined ? [] : [files.rules])
	];
}

// The standards file, CLAUDE.md, AGENTS.md and the rules file as they are on `base`, each under its file name; null when none is there. A file the base lacks is left out, except a `review.standards` that is set: that names a file the repo must have, so its absence is a ConfigError.
export async function loadReviewRules(
	read: BaseReader,
	folder: string,
	base: string,
	files: ReviewFiles = {}
): Promise<string | null> {
	const parts: string[] = [];
	const add = (name: string, text: string | null) => {
		const body = text?.trim();
		if (body) parts.push(`## ${name}\n\n${body}`);
	};
	const standards = files.standards ?? DEFAULT_STANDARDS;
	const standardsText = await read(folder, base, standards);
	if (standardsText === null && files.standards !== undefined) {
		throw new ConfigError(`${CONFIG_FILE}: review.standards: cannot read ${standards} on ${base}`);
	}
	add(standards, standardsText);
	for (const name of ['CLAUDE.md', 'AGENTS.md']) add(name, await read(folder, base, name));
	if (files.rules !== undefined) add(files.rules, await read(folder, base, files.rules));
	return parts.length === 0 ? null : parts.join('\n\n');
}
