// The docs' search, one matcher for the docs site and `nightjar ui`'s Handbook: pure, so a spec covers it; the site's dialog (scripts/site/search-dialog.ts) ships its compiled text as site-dist/search.js, and the Handbook's page ships `fold`, `startsWord` and `rank` as their own source ahead of src/browser/handbook.ts. This file holds no import and uses no Node API, and each function uses only the others by name, because the browser runs it as it is.

// One line of search.json: an Article's title, or one of its `##` and `###` headings.
export interface SearchEntry {
	readonly kind: 'title' | 'heading';
	// the title's or the heading's words
	readonly text: string;
	// the title of the Article it is in
	readonly article: string;
	// its page and anchor: relative to the site's root on the docs site, such as `install/#node`, a path of the page in the Handbook, such as `/handbook/install#node`
	readonly url: string;
	// a title's situation from the index ("you are setting up your machine"), which it also matches; absent on a heading
	readonly when?: string;
}

// Text as it is compared: lowercase, accents dropped.
export function fold(text: string): string {
	return text
		.normalize('NFD')
		.replace(/\p{M}+/gu, '')
		.toLowerCase();
}

// Whether `word` starts a word of `text`: at its start, or after a character that is not a letter or a digit.
export function startsWord(text: string, word: string): number {
	let at = text.indexOf(word);
	while (at > 0 && /[\p{L}\p{N}]/u.test(text.charAt(at - 1))) at = text.indexOf(word, at + 1);
	return at;
}

// The entries `typed` matches, best first. Every word of it must start a word of the entry's text, its Article's title or a title's situation, in any order, case and accents ignored; a title match ranks above a heading match, then an earlier match above a later one, then the Articles' own order. Nothing typed matches nothing.
export function rank(entries: readonly SearchEntry[], typed: string): SearchEntry[] {
	const words = fold(typed).split(/\s+/).filter(Boolean);
	if (words.length === 0) return [];
	const found: { entry: SearchEntry; at: number; order: number }[] = [];
	entries.forEach((entry, order) => {
		const text = fold(entry.text);
		const context = `${text} ${fold(entry.article)} ${fold(entry.when ?? '')}`;
		if (!words.every((w) => startsWord(context, w) >= 0)) return;
		const first = Math.min(
			...words.map((w) => {
				const at = startsWord(text, w);
				return at >= 0 ? at : text.length;
			})
		);
		// a title entry's own words, or a heading's, beat a match found only in the Article's title or the situation
		const own = words.every((w) => startsWord(text, w) >= 0) ? 0 : 1;
		found.push({ entry, at: own * 1000 + first, order });
	});
	// no function is named inside: the page ships this function's own source, which a named one would tie to a helper of the build
	return found
		.sort(
			(a, b) =>
				(a.entry.kind === 'title' ? 0 : 1) - (b.entry.kind === 'title' ? 0 : 1) ||
				a.at - b.at ||
				a.order - b.order
		)
		.map((f) => f.entry);
}
