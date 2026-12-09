// The Conflicts section of a draft pull request body: one block per Conflict fix that ran, added to it every fix. It never says whether the draft conflicts now: the Code host's own page shows that, and stays current when the body does not (docs/adr/0041).

// What one Conflict fix did, as the section tells it.
export interface ConflictFix {
	readonly round: number;
	// a merge pushed to the branch, or a fix that gave up with nothing pushed
	readonly outcome: 'fixed' | 'gave up';
	// the Session's summary of the resolution, or why the fix gave up
	readonly summary: string;
	// the files the Session resolved; for a fix that gave up, those the merge stopped on
	readonly files: readonly string[];
	// what the fix cost, the check's fix rounds in it
	readonly usd: number;
}

const START = '<!-- nightjar-conflicts-section -->';
const END = '<!-- /nightjar-conflicts-section -->';
const SECTION = new RegExp(`\\n\\n${START}\\n([\\s\\S]*?)\\n${END}(?=\\n\\n|$)`);
const FIRST_BLOCK = '### Conflict fix ';

// The Conflict fix blocks the section holds, as written, or an empty string when it holds none. A notice an earlier version wrote ahead of them is not a block.
function blocksOf(body: string): string {
	const inner = SECTION.exec(body)?.[1] ?? '';
	const at = inner.indexOf(FIRST_BLOCK);
	return at < 0 ? '' : inner.slice(at);
}

// Whether the body holds the record of a Conflict fix.
export function hasConflictFixes(body: string): boolean {
	return blocksOf(body) !== '';
}

// The body with its Conflicts section made of `blocks`, after the first paragraph, where a reviewer reads it first; no section at all when there are none.
function withSection(body: string, blocks: string): string {
	const clean = body.replace(SECTION, '');
	if (blocks === '') return clean;
	const section = `${START}\n## Conflicts\n\n${blocks}\n${END}`;
	const at = clean.indexOf('\n\n');
	return at < 0
		? `${clean}\n\n${section}`
		: `${clean.slice(0, at)}\n\n${section}${clean.slice(at)}`;
}

// The body without the "Conflicts with <base>" notice an earlier version wrote while the draft conflicted, which went stale once a person merged the base; the blocks of the Conflict fixes stay.
export function withoutConflictsNotice(body: string): string {
	return withSection(body, blocksOf(body));
}

function block(f: ConflictFix): string {
	// a summary may not close the section early
	const summary = f.summary.trim().replaceAll('<!--', '<!- -');
	const label = f.outcome === 'fixed' ? 'Resolved files' : 'Files the merge stopped on';
	const files =
		f.files.length === 0
			? ''
			: `\n\n${label}:\n\n${f.files.map((file) => `- \`${file}\``).join('\n')}`;
	return `${FIRST_BLOCK}${String(f.round)}: ${f.outcome}, $${f.usd.toFixed(2)}\n\n${summary}${files}`;
}

// The body with `fix` added to the Conflicts section, after the fixes before it; an old notice in the section goes.
export function withConflictFix(body: string, fix: ConflictFix): string {
	const earlier = blocksOf(body);
	return withSection(body, earlier === '' ? block(fix) : `${earlier}\n\n${block(fix)}`);
}
