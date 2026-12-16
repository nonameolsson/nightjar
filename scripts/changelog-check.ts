// Holds a branch to the Changelog (docs/agents/changelog.md): a branch that changes an Article changes CHANGELOG.md too, or says why in a `Changelog: none, <why>` line of a commit message; and only the release workflow writes a `Version:` line, so a branch adds none and never edits an entry that has one.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { excuses, readChangelog, type ChangelogEntry } from '../src/changelog.js';
import { branchSince, git, runAsScript, tryGit, type Verdict } from './branch-base.js';
import { onTicket } from '../src/ticket-check.js';
import { isArticle, isReference } from './docs-check.js';

const CHANGELOG = 'CHANGELOG.md';

// `Changelog: none, <why>`: the reason after the comma is what excuses the branch (src/changelog.ts, which the `changelog` Step's commit reads too)
export { excuses };

// A line that starts like the excuse but gives no reason, to tell the author what is missing.
const attempts = (line: string) => /^\s*Changelog:\s*none/i.test(line);

// An entry's own text: from its heading to the next entry's, or the end.
function textsOf(text: string, entries: readonly ChangelogEntry[]): Map<string, string> {
	const lines = text.split('\n');
	const texts = new Map<string, string>();
	entries.forEach((entry, i) => {
		const next = entries[i + 1];
		texts.set(
			entry.anchor,
			lines
				.slice(entry.line - 1, next ? next.line - 1 : undefined)
				.join('\n')
				.trim()
		);
	});
	return texts;
}

interface Read {
	readonly entries: readonly ChangelogEntry[];
	readonly texts: ReadonlyMap<string, string>;
}

const read = (text: string): Read => {
	const entries = readChangelog(CHANGELOG, text);
	return { entries, texts: textsOf(text, entries) };
};

// The Version: faults of a branch: every entry it adds or changes with a Version: line, and every entry that had one at the base and is changed or removed.
function versionFaults(before: Read, after: Read): string[] {
	const faults: string[] = [];
	// an entry that shipped at the base is never edited or removed
	const shipped = new Set<string>();
	for (const entry of before.entries) {
		if (entry.version === null) continue;
		const now = after.entries.find((e) => e.anchor === entry.anchor);
		if (now === undefined) {
			faults.push(
				`  ${CHANGELOG}: the branch removes ${entry.anchor}, which shipped in ${entry.version}`
			);
		} else if (before.texts.get(entry.anchor) !== after.texts.get(entry.anchor)) {
			faults.push(
				`  ${CHANGELOG}:${String(now.line)}: the branch changes ${entry.anchor}, which shipped in ${entry.version}`
			);
		}
		shipped.add(entry.anchor);
	}
	// and no entry the branch adds or changes holds a Version: line
	for (const entry of after.entries) {
		if (entry.version === null || shipped.has(entry.anchor)) continue;
		faults.push(
			`  ${CHANGELOG}:${String(entry.line)}: ${entry.anchor} has a Version: line, which only the release workflow writes`
		);
	}
	return faults;
}

// `ticket` says the check runs on a Ticket's work in a Nightjar build (`TICKET_CHECK`, src/ticket-check.ts): the `changelog` Step writes the Feature's entry only after all Tickets, so the missing-entry fault waits for it, and the Version faults hold at once. CI and a branch built by hand get the whole check.
export function changelogCheck(
	cwd: string,
	against = 'origin/main',
	ticket = onTicket(process.env)
): Verdict {
	const pass = (message: string): Verdict => ({ ok: true, message: `changelog check: ${message}` });
	const since = branchSince(cwd, against);
	if ('nothing' in since) return pass(since.nothing);
	const { base, changed } = since;

	const faults: string[] = [];
	const file = join(cwd, CHANGELOG);
	let after: Read = { entries: [], texts: new Map() };
	try {
		if (existsSync(file)) after = read(readFileSync(file, 'utf8'));
	} catch (error) {
		faults.push(`  ${error instanceof Error ? error.message : String(error)}`);
	}
	let before: Read = { entries: [], texts: new Map() };
	try {
		before = read(tryGit(cwd, ['show', `${base}:${CHANGELOG}`]) ?? '');
	} catch {
		// a base whose changelog does not read holds no shipped entry to protect
	}
	faults.push(...versionFaults(before, after));

	const articles = [...new Set(changed.filter((p) => isArticle(p) || isReference(p)))].sort();
	const lines = git(cwd, ['log', '--format=%B', `${base}..HEAD`]).split('\n');
	const excuse = lines.find(excuses);
	const touched = changed.includes(CHANGELOG);
	if (articles.length > 0 && !touched && excuse === undefined && !ticket) {
		faults.push(
			`  this branch changes ${articles.length === 1 ? 'an Article' : 'Articles'} and not ${CHANGELOG}:`,
			...articles.map((p) => `    ${p}`),
			'',
			`  Pay for it in one of two ways:`,
			`    1. Add an entry to ${CHANGELOG}, as docs/agents/changelog.md says.`,
			'    2. Or, when no entry is due, give a line of a commit message of the branch `Changelog: none, <why>`, with the reason after the comma.'
		);
		const unexplained = lines.filter((l) => attempts(l) && !excuses(l)).map((l) => l.trim());
		if (unexplained.length > 0) {
			faults.push(
				'',
				`  A Changelog line needs a reason after "none,"; this branch has: ${unexplained.join('; ')}`
			);
		}
	}

	if (faults.length > 0) {
		return {
			ok: false,
			message: [
				`changelog check: this branch breaks the Changelog's rules since ${base.slice(0, 7)} (its merge base with ${against}):`,
				'',
				...faults
			].join('\n')
		};
	}
	if (articles.length > 0 && !touched && ticket && excuse === undefined) {
		return pass(
			'this branch changes an Article and no entry yet; the changelog Step writes it after all Tickets.'
		);
	}
	if (articles.length > 0 && !touched) {
		return pass(
			`this branch changes an Article and no entry, as its commit message says: ${excuse?.trim() ?? ''}`
		);
	}
	return pass('this branch holds to the Changelog.');
}

if (import.meta.filename === process.argv[1]) runAsScript(changelogCheck, 'DOCS_BASE');
