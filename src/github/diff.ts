// What GitHub's patch of one file says of its diff: the lines a review may comment on.

const HUNK = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

// The lines of the file's new side that the patch's hunks hold, added or kept; GitHub takes a line comment on the RIGHT side only on one of them. A patch GitHub leaves out, as it does for a binary or a very large file, holds none.
export function newSideLines(patch: string | null | undefined): Set<number> {
	const lines = new Set<number>();
	let next: number | null = null;
	for (const text of (patch ?? '').split('\n')) {
		const hunk = HUNK.exec(text);
		if (hunk !== null) {
			next = Number(hunk[1]);
			continue;
		}
		// before the first hunk, a removed line, `\ No newline at end of file`, or the end of the patch
		if (next === null || text === '' || text.startsWith('-') || text.startsWith('\\')) continue;
		lines.add(next);
		next += 1;
	}
	return lines;
}
