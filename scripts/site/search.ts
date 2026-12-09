// The docs site's search: pure, so a spec covers it and the dialog (scripts/site/search-dialog.ts) ships the same code to the browser as site-dist/search.js. This file holds no import and uses no Node API, because that script is its compiled text.

// One line of search.json: an Article's title, or one of its `##` and `###` headings.
export interface SearchEntry {
	readonly kind: 'title' | 'heading';
	// the title's or the heading's words
	readonly text: string;
	// the title of the Article it is in
	readonly article: string;
	// its page and anchor, relative to the site's root, such as `install/#node`
	readonly url: string;
}

// Text as it is compared: lowercase, accents dropped.
export function fold(text: string): string {
	return text
		.normalize('NFD')
		.replace(/\p{M}+/gu, '')
		.toLowerCase();
}

// The entries `typed` matches, best first. Every word of it must be in the entry's text or its Article's title, in any order, case and accents ignored; a title match ranks above a heading match, then an earlier match above a later one, then the Articles' own order. Nothing typed matches nothing.
export function rank(entries: readonly SearchEntry[], typed: string): SearchEntry[] {
	const words = fold(typed).split(/\s+/).filter(Boolean);
	if (words.length === 0) return [];
	const found: { entry: SearchEntry; at: number; order: number }[] = [];
	entries.forEach((entry, order) => {
		const text = fold(entry.text);
		const context = `${text} ${fold(entry.article)}`;
		if (!words.every((w) => context.includes(w))) return;
		const first = Math.min(...words.map((w) => (text.includes(w) ? text.indexOf(w) : text.length)));
		// a title entry's own words, or a heading's, beat a match found only in the Article's title
		const own = words.every((w) => text.includes(w)) ? 0 : 1;
		found.push({ entry, at: own * 1000 + first, order });
	});
	const kind = (e: SearchEntry) => (e.kind === 'title' ? 0 : 1);
	return found
		.sort((a, b) => kind(a.entry) - kind(b.entry) || a.at - b.at || a.order - b.order)
		.map((f) => f.entry);
}
