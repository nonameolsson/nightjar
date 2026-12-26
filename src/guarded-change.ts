// The change a Tripwire stopped on, read from the repo's own git so the person can judge it where they keep or undo it: the guarded file as the branch's base has it against the content the hand-back named, as the lines that differ. It only reads, and only what the repo holds already: no fetch, so a file git cannot give here is one the page links to on the pull request instead.
import { execFileSync } from 'node:child_process';
import { lineDiff, type DiffLine } from './line-diff.js';
import type { SteppedTripwire } from './status-shape.js';

// `n` lines both sides share, left out between two parts of the change
export interface SkippedLines {
	readonly op: 'skipped';
	readonly n: number;
}

export interface GuardedChange {
	// the branch adds the file, deletes it, or changes one its base has
	readonly kind: 'added' | 'deleted' | 'changed';
	readonly added: number;
	readonly removed: number;
	readonly lines: readonly (DiffLine | SkippedLines)[];
	// how many more lines the change has than `lines` shows
	readonly more: number;
}

// The branch a build works on and the branch that one is cut from, as the build's `buildStarted` entry names them
export interface BranchAt {
	readonly branch: string;
	readonly base: string;
}

// What git answered, or null where it could not
export type ReadGit = (args: readonly string[]) => string | null;

// The change to one guarded file, or null where git cannot give it or it is no text
export type ChangeReader = (at: BranchAt, tripwire: SteppedTripwire) => GuardedChange | null;

// the lines kept on each side of a changed one, as git's own diff keeps
const AROUND = 3;
// the most lines a page shows of one change: enough for a manifest's or a workflow's, and not a whole lockfile
const MOST_LINES = 80;
// a longer line is a generated one, which nobody reads to its end
const MOST_CHARS = 400;
const MOST_BYTES = 1024 * 1024;
const GIT_MS = 2000;

const gitIn =
	(root: string): ReadGit =>
	(args) => {
		try {
			return execFileSync('git', ['-C', root, ...args], {
				encoding: 'utf8',
				stdio: ['ignore', 'pipe', 'ignore'],
				timeout: GIT_MS,
				maxBuffer: MOST_BYTES
			});
		} catch {
			return null;
		}
	};

// The changed lines with those around them, and how many are left out between
function partsOf(diff: readonly DiffLine[]): (DiffLine | SkippedLines)[] {
	const near = new Set<number>();
	diff.forEach((line, i) => {
		if (line.op !== 'same')
			for (let at = i - AROUND; at <= i + AROUND; at++) if (at >= 0) near.add(at);
	});
	const parts: (DiffLine | SkippedLines)[] = [];
	let skipped = 0;
	const close = () => {
		if (skipped > 0) parts.push({ op: 'skipped', n: skipped });
		skipped = 0;
	};
	diff.forEach((line, i) => {
		if (!near.has(i)) {
			skipped++;
			return;
		}
		close();
		const { text } = line;
		parts.push(
			text.length > MOST_CHARS ? { ...line, text: `${text.slice(0, MOST_CHARS)}…` } : line
		);
	});
	close();
	return parts;
}

// A file's text as git holds it under a content id; null where it is not here, too large, or no text
function textOf(git: ReadGit, id: string): string | null {
	const text = /^[0-9a-f]{40,64}$/.test(id) ? git(['cat-file', 'blob', id]) : null;
	return text === null || text.includes('\0') ? null : text;
}

// The change to a guarded file since the branch left its base. The new side is the content the hand-back named, not the branch as it is now, as that content is what a Keep keeps.
export function guardedChange(
	git: ReadGit,
	at: BranchAt,
	tripwire: SteppedTripwire
): GuardedChange | null {
	const base = `refs/remotes/origin/${at.base}`;
	const from =
		git(['merge-base', base, `refs/heads/${at.branch}`]) ??
		git(['merge-base', base, `refs/remotes/origin/${at.branch}`]);
	if (from === null) return null;
	const listed = git([
		'--literal-pathspecs',
		'ls-tree',
		'-z',
		'--full-tree',
		from.trim(),
		'--',
		tripwire.file
	]);
	if (listed === null) return null;
	const had = /^\d+ blob ([0-9a-f]+)\t/.exec(listed)?.[1];
	// a folder or a submodule stands where the file does
	if (had === undefined && listed !== '') return null;
	const before = had === undefined ? '' : textOf(git, had);
	const after = tripwire.content === null ? '' : textOf(git, tripwire.content);
	if (before === null || after === null) return null;
	const diff = lineDiff(before, after);
	const added = diff.filter((l) => l.op === 'add').length;
	const removed = diff.filter((l) => l.op === 'remove').length;
	const kind = had === undefined ? 'added' : tripwire.content === null ? 'deleted' : 'changed';
	// the file's mode alone changed, or it is on neither side: there are no lines to show
	if (kind === 'changed' && added + removed === 0) return null;
	const parts = partsOf(diff);
	const lines = parts.slice(0, MOST_LINES);
	const left = parts.slice(MOST_LINES).filter((l) => l.op === 'add' || l.op === 'remove').length;
	return { kind, added, removed, lines, more: left };
}

// how long a change git could not give is left before it is asked for again, as a branch can still be fetched
const RETRY_MS = 60_000;
const MOST_KEPT = 50;

// Reads each change once, as the page draws a Feature again at every event and the content a hand-back named never changes
export function changeReader(root: string, now: () => Date, git = gitIn(root)): ChangeReader {
	const kept = new Map<string, { readonly change: GuardedChange | null; readonly at: number }>();
	return (at, tripwire) => {
		const key = JSON.stringify([at.branch, at.base, tripwire.file, tripwire.content]);
		const had = kept.get(key);
		const time = now().getTime();
		if (had !== undefined && (had.change !== null || time - had.at < RETRY_MS)) return had.change;
		const change = guardedChange(git, at, tripwire);
		kept.delete(key);
		kept.set(key, { change, at: time });
		const [oldest] = kept.keys();
		if (kept.size > MOST_KEPT && oldest !== undefined) kept.delete(oldest);
		return change;
	};
}
