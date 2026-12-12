// The references block of a pull request's body (docs/adr/0001): the mark `placeReferences` writes, then one line for each Ticket reference, always at the end of the body.

export const REFERENCES_MARK = '<!-- nightjar:references -->';

// A body cut into its text and the reference lines of every references block in it. A block is the mark on a line of its own and the lines right after it that `isReference` accepts; any other line, such as a hidden mark of Nightjar's, stays in the text, where it was. A body that holds several blocks (an edit once piled them up) gives each reference line once, in the order first met.
export function splitReferences(
	body: string,
	isReference: (line: string) => boolean
): { text: string; lines: string[] } {
	const rows = body.split('\n');
	const kept: string[] = [];
	const lines: string[] = [];
	// a block was cut out and its gap is not closed yet: the next kept line follows one blank line
	let gap = false;
	for (let i = 0; i < rows.length; i++) {
		const row = rows[i] ?? '';
		if (row.trim() === REFERENCES_MARK) {
			while (kept.length > 0 && (kept.at(-1) ?? '').trim() === '') kept.pop();
			gap = true;
			while (i + 1 < rows.length && isReference((rows[i + 1] ?? '').trim())) {
				i++;
				const line = (rows[i] ?? '').trim();
				if (!lines.includes(line)) lines.push(line);
			}
			continue;
		}
		if (gap) {
			if (row.trim() === '') continue;
			if (kept.length > 0) kept.push('');
			gap = false;
		}
		kept.push(row);
	}
	return { text: kept.join('\n').trimEnd(), lines };
}

// The lines of `first`, then those of `then` that it lacks.
export const unionLines = (first: readonly string[], then: readonly string[]): string[] => [
	...new Set([...first, ...then])
];
