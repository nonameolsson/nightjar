// Holds a branch to the Changelog (docs/agents/changelog.md): a branch that changes an Article brings an entry too, or says why in a `Changelog: none, <why>` line of a commit message; a new entry is a file of its own in changelog/, as only the release workflow adds entries to CHANGELOG.md; and only the release workflow writes a `Version:` line, so a branch adds none and never edits an entry that has one.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
	allEntries,
	CHANGELOG_ENTRIES,
	excuses,
	isEntryFile,
	readChangelog,
	readChangelogSources,
	readEntryFile,
	type ChangelogEntry
} from '../src/changelog.js';
import { CHANGELOG } from '../src/handbook/handbook.js';
import { branchSince, git, runAsScript, tryGit, type Verdict } from './branch-base.js';
import { onTicket } from '../src/ticket-check.js';
import { isArticle, isReference } from './docs-check.js';

// `Changelog: none, <why>`: the reason after the comma is what excuses the branch (src/changelog.ts, which the `changelog` Step's commit reads too)
export { excuses };

// A line that starts like the excuse but gives no reason, to tell the author what is missing.
const attempts = (line: string) => /^\s*Changelog:\s*none/i.test(line);

const why = (error: unknown) => `  ${error instanceof Error ? error.message : String(error)}`;

// The faults of CHANGELOG.md's entries against the base's: every entry that had a Version: line at the base and is changed or removed, every entry the branch adds or changes with a Version: line, and every entry it adds there at all.
function logFaults(before: readonly ChangelogEntry[], after: readonly ChangelogEntry[]): string[] {
	const faults: string[] = [];
	// an entry that shipped at the base is never edited or removed
	const shipped = new Set<string>();
	for (const entry of before) {
		if (entry.version === null) continue;
		const now = after.find((e) => e.anchor === entry.anchor);
		if (now === undefined) {
			faults.push(
				`  ${CHANGELOG}: the branch removes ${entry.anchor}, which shipped in ${entry.version}`
			);
		} else if (entry.markdown !== now.markdown) {
			faults.push(
				`  ${CHANGELOG}:${String(now.line)}: the branch changes ${entry.anchor}, which shipped in ${entry.version}`
			);
		}
		shipped.add(entry.anchor);
	}
	const known = new Set(before.map((e) => e.anchor));
	for (const entry of after) {
		// and no entry the branch adds or changes holds a Version: line
		if (entry.version !== null && !shipped.has(entry.anchor)) faults.push(stamped(entry));
		if (!known.has(entry.anchor))
			faults.push(
				`  ${CHANGELOG}:${String(entry.line)}: the branch adds ${entry.anchor} to ${CHANGELOG}, where only the release workflow adds entries: move it into a file of its own in ${CHANGELOG_ENTRIES}/`
			);
	}
	return faults;
}

const stamped = (entry: ChangelogEntry) =>
	`  ${entry.file}:${String(entry.line)}: ${entry.anchor} has a Version: line, which only the release workflow writes`;

// `ticket` says the check runs on a Ticket's work in a Nightjar build (`TICKET_CHECK`, src/ticket-check.ts): the `changelog` Step writes the Feature's entry only after all Tickets, so the missing-entry fault waits for it, and the other faults hold at once. CI and a branch built by hand get the whole check.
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
	const sources = readChangelogSources(cwd);
	// null where it does not read, and then nothing is compared with it
	let after: ChangelogEntry[] | null = [];
	try {
		if (sources.log !== null) after = readChangelog(CHANGELOG, sources.log);
	} catch (error) {
		after = null;
		faults.push(why(error));
	}
	let before: ChangelogEntry[] | null = [];
	try {
		const text = tryGit(cwd, ['show', `${base}:${CHANGELOG}`]);
		if (text !== null) before = readChangelog(CHANGELOG, text);
	} catch {
		// a base whose changelog does not read holds no shipped entry to protect
		before = null;
	}
	if (before !== null && after !== null) faults.push(...logFaults(before, after));

	let filesRead = true;
	for (const { file, text } of sources.entries) {
		try {
			const entry = readEntryFile(file, text);
			if (entry.version !== null && changed.includes(file)) faults.push(stamped(entry));
		} catch (error) {
			filesRead = false;
			faults.push(why(error));
		}
	}
	// two entries with one anchor, across the files
	if (filesRead && after !== null) {
		try {
			allEntries(sources);
		} catch (error) {
			faults.push(why(error));
		}
	}

	const articles = [...new Set(changed.filter((p) => isArticle(p) || isReference(p)))].sort();
	const lines = git(cwd, ['log', '--format=%B', `${base}..HEAD`]).split('\n');
	const excuse = lines.find(excuses);
	// an entry file the branch deletes brings no entry
	const touched = changed.some(
		(p) => p === CHANGELOG || (isEntryFile(p) && existsSync(join(cwd, p)))
	);
	if (articles.length > 0 && !touched && excuse === undefined && !ticket) {
		faults.push(
			`  this branch changes ${articles.length === 1 ? 'an Article' : 'Articles'} and brings no Changelog entry:`,
			...articles.map((p) => `    ${p}`),
			'',
			`  Pay for it in one of two ways:`,
			`    1. Add an entry in a file of its own in ${CHANGELOG_ENTRIES}/, as docs/agents/changelog.md says.`,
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
