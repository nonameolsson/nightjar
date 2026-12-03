// The change from one text to another, line by line. Pure: it knows nothing of git or of a file on disk.

export interface DiffLine {
	readonly op: 'add' | 'remove' | 'same';
	readonly text: string;
}

// Past this many pairs of lines, a change is shown as every old line removed and every new line added, rather than matched up: the table of matches would cost more than the page is worth.
const MATCH_LIMIT = 250_000;

// A text as its lines; a final line break ends the last line and does not start another.
function linesOf(text: string): string[] {
	if (text === '') return [];
	const lines = text.split('\n');
	if (lines.at(-1) === '') lines.pop();
	return lines;
}

// The lines that differ, once the lines both texts start and end with are set aside: the longest run of lines they share is kept, the rest removed or added, removed first.
function betweenLines(before: readonly string[], after: readonly string[]): DiffLine[] {
	const removed = (text: string): DiffLine => ({ op: 'remove', text });
	const added = (text: string): DiffLine => ({ op: 'add', text });
	if (before.length === 0 || after.length === 0 || before.length * after.length > MATCH_LIMIT)
		return [...before.map(removed), ...after.map(added)];
	const width = after.length + 1;
	// shared[i * width + j]: how many lines the rest of `before` from i and the rest of `after` from j share, in order
	const shared = new Uint32Array((before.length + 1) * width);
	for (let i = before.length - 1; i >= 0; i--)
		for (let j = after.length - 1; j >= 0; j--)
			shared[i * width + j] =
				before[i] === after[j]
					? (shared[(i + 1) * width + j + 1] ?? 0) + 1
					: Math.max(shared[(i + 1) * width + j] ?? 0, shared[i * width + j + 1] ?? 0);
	const out: DiffLine[] = [];
	let i = 0;
	let j = 0;
	while (i < before.length && j < after.length) {
		const [a, b] = [before[i] ?? '', after[j] ?? ''];
		if (a === b) {
			out.push({ op: 'same', text: a });
			i++;
			j++;
		} else if ((shared[(i + 1) * width + j] ?? 0) >= (shared[i * width + j + 1] ?? 0)) {
			out.push(removed(a));
			i++;
		} else {
			out.push(added(b));
			j++;
		}
	}
	return [...out, ...before.slice(i).map(removed), ...after.slice(j).map(added)];
}

// The lines that went and the lines that came, with the lines both share between them as they stood.
export function lineDiff(before: string, after: string): DiffLine[] {
	const a = linesOf(before);
	const b = linesOf(after);
	let start = 0;
	while (start < a.length && start < b.length && a[start] === b[start]) start++;
	let endA = a.length;
	let endB = b.length;
	while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
		endA--;
		endB--;
	}
	const same = (text: string): DiffLine => ({ op: 'same', text });
	return [
		...a.slice(0, start).map(same),
		...betweenLines(a.slice(start, endA), b.slice(start, endB)),
		...a.slice(endA).map(same)
	];
}
