// Fails a branch that changes what the site's page of how Nightjar works inside (website/inside/) is drawn from, and leaves the page as it was, unless a line of a commit message says why: `Inside: none, <why>`. It cannot tell whether the page is right, only that somebody looked.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { onTicket } from '../src/ticket-check.js';
import { branchSince, git, runAsScript, tryGit, type Verdict } from './branch-base.js';

export const PAGE = 'website/inside/index.html';
export const BUILD = 'docs/articles/learn/one-build.md';
export const MAP = 'docs/architecture.md';

// The sections of the module map the page draws. The rest, such as the views of `nightjar ui`, changes often and is not on it.
export const MAP_SECTIONS: readonly string[] = [
	'Rules that cross modules',
	'A build, in order',
	'The run',
	'Sessions and money',
	'The check and the base',
	'Adapters',
	'Where things are kept'
];

export const excuses = (line: string) => /^\s*Inside:\s*none\s*,\s*\S/i.test(line);
// a line that starts like the excuse but gives no reason
const attempts = (line: string) => /^\s*Inside:\s*none\b/i.test(line);

// the text under each `##` heading of a Markdown text
export function sections(text: string): Map<string, string> {
	const found = new Map<string, string>();
	let name = '';
	for (const line of text.split('\n')) {
		const heading = /^## (.+?)\s*$/.exec(line)?.[1];
		if (heading !== undefined) name = heading;
		else found.set(name, `${found.get(name) ?? ''}${line.trimEnd()}\n`);
	}
	return found;
}

// `ticket` says the check runs on a Ticket's work in a Nightjar build (src/ticket-check.ts): a Session cannot commit, and its excuse reaches a commit message only once this check is green, so the fault waits for the checks after it.
export function insideCheck(
	cwd: string,
	against = 'origin/main',
	ticket = onTicket(process.env)
): Verdict {
	const pass = (message: string): Verdict => ({ ok: true, message: `inside check: ${message}` });
	const since = branchSince(cwd, against);
	if ('nothing' in since) return pass(since.nothing);
	const { base, changed } = since;

	const moved: string[] = changed.includes(BUILD) ? [BUILD] : [];
	if (changed.includes(MAP)) {
		const file = join(cwd, MAP);
		const before = sections(tryGit(cwd, ['show', `${base}:${MAP}`]) ?? '');
		const after = sections(existsSync(file) ? readFileSync(file, 'utf8') : '');
		moved.push(
			...MAP_SECTIONS.filter((s) => before.get(s) !== after.get(s)).map((s) => `${MAP}, "${s}"`)
		);
	}
	if (moved.length === 0) return pass('this branch leaves what the page is drawn from as it was.');
	if (changed.includes(PAGE)) return pass('this branch changes the page too.');

	const lines = git(cwd, ['log', '--format=%B', `${base}..HEAD`]).split('\n');
	const excuse = lines.find(excuses);
	if (excuse !== undefined)
		return pass(`the page stays as it is, as a commit message says: ${excuse.trim()}`);

	const unexplained = lines.filter(attempts).map((l) => l.trim());
	const message = [
		`this branch changes what ${PAGE} is drawn from since ${base.slice(0, 7)} (its merge base with ${against}), and not the page:`,
		'',
		...moved.map((m) => `  ${m}`),
		'',
		'Read the page, then do one of two things:',
		'  1. Change what it now says or draws wrongly: a station, a story, or a box of the map.',
		'  2. Or, when it still holds, give a line of a commit message of the branch `Inside: none, <why>`, with the reason after the comma. A Session puts the line in its summary.',
		...(unexplained.length === 0
			? []
			: [
					'',
					`An Inside line needs a reason after "none,"; this branch has: ${unexplained.join('; ')}`
				])
	].join('\n');
	return ticket ? pass(message) : { ok: false, message: `inside check: ${message}` };
}

if (import.meta.filename === process.argv[1]) runAsScript(insideCheck, 'DOCS_BASE');
