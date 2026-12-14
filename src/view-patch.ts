// What a followed Session's page is sent of its Transcript view on each event: the view grows at the end of its list and changes a few lines elsewhere (the tally, a fold, a loop, the newest Passage's mark), so an event names each piece of the view it sent before that is still the same by its number and sends only the pieces that changed. The view is cut before each list item, which ends no piece inside a tag. Both functions are self-contained, as the page's script carries `viewPatched` as text (`serverValues`).

// A view as numbers of the pieces of `was` it still holds, and the text of those it does not, in order; consecutive new pieces are joined.
export function viewPatch(was: string, now: string): (number | string)[] {
	const cut = /(?=<li )/;
	const at = new Map<string, number>();
	was.split(cut).forEach((piece, i) => {
		if (!at.has(piece)) at.set(piece, i);
	});
	const parts: (number | string)[] = [];
	for (const piece of now.split(cut)) {
		const kept = at.get(piece);
		const last = parts.at(-1);
		if (kept !== undefined) parts.push(kept);
		else if (typeof last === 'string') parts[parts.length - 1] = last + piece;
		else parts.push(piece);
	}
	return parts;
}

// The view a patch makes of `was`, the view it was made against.
export function viewPatched(was: string, parts: readonly (number | string)[]): string {
	const pieces = was.split(/(?=<li )/);
	return parts.map((p) => (typeof p === 'number' ? (pieces[p] ?? '') : p)).join('');
}
