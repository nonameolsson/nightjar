// Fails a branch whose diff changes the generated reference (docs/articles/reference/) and no other Article, unless a commit says why with a `Docs: none, <why>` trailer.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const REFERENCE = 'docs/articles/reference/';
// the Articles that live outside docs/articles/, as code and the npm package name their paths
const OTHER_ARTICLES = new Set(['docs/ticket-contract.md', 'docs/custom-adapters.md']);

export interface Verdict {
	readonly ok: boolean;
	readonly message: string;
}

const git = (cwd: string, args: readonly string[]) =>
	execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

const tryGit = (cwd: string, args: readonly string[]): string | null => {
	try {
		return git(cwd, args);
	} catch {
		return null;
	}
};

const isReference = (path: string) => path.startsWith(REFERENCE) && path.endsWith('.md');

export const isArticle = (path: string) =>
	OTHER_ARTICLES.has(path) ||
	(path.startsWith('docs/articles/') && !path.startsWith(REFERENCE) && path.endsWith('.md'));

// `Docs: none, <why>`: the reason after the comma is what excuses the branch
export const excuses = (value: string) => /^none\s*,\s*\S/i.test(value.trim());

// the headings of a Markdown text, outside its code fences
export function headings(text: string): string[] {
	const found: string[] = [];
	let fenced = false;
	for (const line of text.split('\n')) {
		if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
		const heading = fenced ? null : /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
		if (heading?.[1] !== undefined) found.push(heading[1]);
	}
	return found;
}

// The base is the merge base of HEAD with origin/main, or with the branch DOCS_BASE names; the diff runs from it to the working tree, so a change not yet committed counts.
export function docsCheck(cwd: string, against = 'origin/main'): Verdict {
	const pass = (message: string): Verdict => ({ ok: true, message: `docs check: ${message}` });
	if (tryGit(cwd, ['rev-parse', '--verify', '--quiet', `${against}^{commit}`]) === null) {
		const shallow = tryGit(cwd, ['rev-parse', '--is-shallow-repository'])?.trim() === 'true';
		return pass(
			`no ${against} to compare with${shallow ? ' in this shallow clone' : ''}, so there is no base and nothing to check.`
		);
	}
	const base = tryGit(cwd, ['merge-base', 'HEAD', against])?.trim();
	if (base === undefined || base === '') {
		return pass(
			`HEAD shares no commit with ${against} in this clone (a shallow one?), so there is no base and nothing to check.`
		);
	}
	const head = git(cwd, ['rev-parse', 'HEAD']).trim();
	const changed = [
		...git(cwd, ['diff', '--name-only', '--no-renames', '-z', base, '--']).split('\0'),
		...git(cwd, ['ls-files', '--others', '--exclude-standard', '-z']).split('\0')
	].filter(Boolean);
	if (base === head && changed.length === 0) {
		return pass(`HEAD is ${against} itself, with no branch on it, so there is nothing to check.`);
	}
	const reference = [...new Set(changed.filter(isReference))].sort();
	if (reference.length === 0) return pass('this branch leaves the reference as it was.');
	if (changed.some(isArticle)) return pass('this branch changes the reference and an Article.');

	const trailers = git(cwd, [
		'log',
		'--format=%(trailers:key=Docs,valueonly,unfold,separator=%x00)%x00',
		`${base}..HEAD`
	])
		.split('\0')
		.map((v) => v.trim())
		.filter(Boolean);
	const excuse = trailers.find(excuses);
	if (excuse !== undefined) {
		return pass(
			`this branch changes the reference with no Article, as its trailer says: Docs: ${excuse}`
		);
	}

	const lines = [
		`docs check: this branch changes the generated reference since ${base.slice(0, 7)} (its merge base with ${against}), and no Article.`,
		''
	];
	for (const path of reference) {
		lines.push(`  ${path}`);
		const before = new Set(headings(tryGit(cwd, ['show', `${base}:${path}`]) ?? ''));
		const file = join(cwd, path);
		const after = new Set(headings(existsSync(file) ? readFileSync(file, 'utf8') : ''));
		const added = [...after].filter((h) => !before.has(h));
		const removed = [...before].filter((h) => !after.has(h));
		for (const h of added) lines.push(`    + ${h}`);
		for (const h of removed) lines.push(`    - ${h}`);
		if (added.length + removed.length === 0) lines.push('    (no heading added or removed)');
	}
	const unexplained = trailers.filter((v) => !excuses(v));
	lines.push(
		'',
		'Pay for it in one of two ways:',
		'  1. Change the Article that tells a person about the change: a file in docs/articles/ outside reference/, docs/ticket-contract.md or docs/custom-adapters.md.',
		'  2. Or, when no Article needs to change, give a commit of the branch the trailer `Docs: none, <why>`, with the reason after the comma.'
	);
	if (unexplained.length > 0) {
		lines.push(
			'',
			`A Docs trailer needs a reason after "none,"; this branch has: ${unexplained.map((v) => `Docs: ${v}`).join('; ')}`
		);
	}
	return { ok: false, message: lines.join('\n') };
}

if (import.meta.filename === process.argv[1]) {
	const base = process.env['DOCS_BASE'];
	const verdict = docsCheck(process.cwd(), base === undefined || base === '' ? undefined : base);
	if (verdict.ok) console.log(verdict.message);
	else {
		console.error(verdict.message);
		process.exit(1);
	}
}
