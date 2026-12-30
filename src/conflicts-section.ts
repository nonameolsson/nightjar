// The Conflicts section of a draft pull request body: one block per Conflict fix that ran, added to it every fix, in the Build fold. It never says whether the draft conflicts now: the Code host's own page shows that, and stays current when the body does not (docs/adr/0049).
import { withBuildSection, withFixCounted } from './draft-folds.js';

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
const SECTION = new RegExp(`\\n\\n${START}\\n([\\s\\S]*?)\\n${END}(?=\\n|$)`);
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

// The body with its Conflicts section made of `blocks`: where the section is, unless it follows the first paragraph, where an earlier version put it, above Your move; then, and when it is new, with what the build records. No section at all when there are no blocks.
function withSection(body: string, blocks: string): string {
	if (blocks === '') return body.replace(SECTION, '');
	const section = `${START}\n## Conflicts\n\n${blocks}\n${END}`;
	const at = body.search(SECTION);
	return at >= 0 && at !== body.indexOf('\n\n')
		? body.replace(SECTION, () => `\n\n${section}`)
		: withBuildSection(body.replace(SECTION, ''), section);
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

// The body with `fix` added to the Conflicts section, after the fixes before it, and counted in the Build fold's title and cost; an old notice in the section goes.
export function withConflictFix(body: string, fix: ConflictFix): string {
	// a body a person saved on the Code host's page has CRLF line ends, which no section is found in
	const lf = body.replaceAll('\r\n', '\n');
	const earlier = blocksOf(lf);
	const blocks = earlier === '' ? block(fix) : `${earlier}\n\n${block(fix)}`;
	return withFixCounted(withSection(lf, blocks), {
		name: 'Conflict fix',
		round: fix.round,
		count: `\n${blocks}`.split(`\n${FIRST_BLOCK}`).length - 1,
		usd: fix.usd
	});
}
