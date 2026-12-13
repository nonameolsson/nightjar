// The docs' search, one matcher for the docs site and `nightjar ui`'s Handbook: pure, so a spec covers it; the site's dialog (scripts/site/search-dialog.ts) ships its compiled text as site-dist/search.js, and the Handbook's page ships the functions here as their own source ahead of src/browser/handbook.ts (SEARCH_FUNCTIONS). This file holds no import and uses no Node API, and each function uses only the others by name, because the browser runs it as it is: no function is named inside one, as the build would tie a named one to a helper of its own.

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
	// the key terms of its section, which it also matches: the bold words and code spans written under the heading (under the title, before the first heading); absent where it has none
	readonly terms?: readonly string[];
}

// One result as a dialog shows it.
export interface SearchHit {
	readonly entry: SearchEntry;
	// where the words typed start words of the entry's text, as [from, to) ranges of it, to mark; none where folding changed the text's length
	readonly marks: readonly (readonly [number, number])[];
	// the key term it was found by, where its own words do not hold every word typed
	readonly term?: string;
}

// What a dialog shows for what was typed.
export interface SearchResult {
	// the best matches, at most the limit asked for
	readonly hits: readonly SearchHit[];
	// how many entries matched in all
	readonly total: number;
	// whether no entry held every word, so these hold only some of them
	readonly loose: boolean;
}

// Text as it is compared: lowercase, accents dropped.
export function fold(text: string): string {
	return text
		.normalize('NFD')
		.replace(/\p{M}+/gu, '')
		.toLowerCase();
}

// Where `word` starts a word of `text`: at its start, or after a character that is not a letter or a digit; -1 where it starts none.
export function startsWord(text: string, word: string): number {
	let at = text.indexOf(word);
	while (at > 0 && /[\p{L}\p{N}]/u.test(text.charAt(at - 1))) at = text.indexOf(word, at + 1);
	return at;
}

// Whether `word` is a whole word of `text`: starting one and ending it.
export function wholeWord(text: string, word: string): boolean {
	let at = startsWord(text, word);
	while (at >= 0) {
		if (!/[\p{L}\p{N}]/u.test(text.charAt(at + word.length))) return true;
		const next = startsWord(text.slice(at + 1), word);
		at = next < 0 ? -1 : at + 1 + next;
	}
	return false;
}

// The entries `typed` matches, best first. Every word of it must start a word of the entry's text, its Article's title, a title's situation or its section's key terms, in any order, case and accents ignored. An entry whose own words hold the words typed as one phrase ranks first, then one whose own words hold each of them, then one matched only through its Article, situation or terms; within each, one where each word typed is a whole word above one where it only starts one ("go" finds The Go before Going further), then a title above a heading, then an earlier match above a later one, then the Articles' own order. Nothing typed matches nothing.
export function rank(entries: readonly SearchEntry[], typed: string): SearchEntry[] {
	const words = fold(typed).split(/\s+/).filter(Boolean);
	if (words.length === 0) return [];
	const found: { entry: SearchEntry; own: number; whole: number; at: number; order: number }[] = [];
	entries.forEach((entry, order) => {
		const text = fold(entry.text);
		const context = `${text} ${fold(entry.article)} ${fold(entry.when ?? '')} ${fold((entry.terms ?? []).join(' '))}`;
		if (!words.every((w) => startsWord(context, w) >= 0)) return;
		const first = Math.min(
			...words.map((w) => {
				const at = startsWord(text, w);
				return at >= 0 ? at : text.length;
			})
		);
		const own =
			startsWord(text, words.join(' ')) >= 0
				? 0
				: words.every((w) => startsWord(text, w) >= 0)
					? 1
					: 2;
		const whole = words.every((w) => wholeWord(context, w)) ? 0 : 1;
		found.push({ entry, own, whole, at: first, order });
	});
	return found
		.sort(
			(a, b) =>
				a.own - b.own ||
				a.whole - b.whole ||
				(a.entry.kind === 'title' ? 0 : 1) - (b.entry.kind === 'title' ? 0 : 1) ||
				a.at - b.at ||
				a.order - b.order
		)
		.map((f) => f.entry);
}

// Where the words typed start words of `text`, as sorted [from, to) ranges that never overlap; none where folding changed its length, as the ranges would not line up.
export function marksOf(text: string, typed: string): [number, number][] {
	const folded = fold(text);
	if (folded.length !== text.length) return [];
	const words = fold(typed).split(/\s+/).filter(Boolean);
	const ranges: [number, number][] = [];
	for (const w of words) {
		let at = startsWord(folded, w);
		while (at >= 0) {
			ranges.push([at, at + w.length]);
			const next = startsWord(folded.slice(at + 1), w);
			at = next < 0 ? -1 : at + 1 + next;
		}
	}
	ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
	const merged: [number, number][] = [];
	for (const r of ranges) {
		const last = merged[merged.length - 1];
		if (last !== undefined && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
		else merged.push([r[0], r[1]]);
	}
	return merged;
}

// The key term an entry was found by: the first of its terms that a word typed starts, of the words its own text does not hold.
export function termOf(entry: SearchEntry, typed: string): string | undefined {
	const text = fold(entry.text);
	const missing = fold(typed)
		.split(/\s+/)
		.filter((w) => w !== '' && startsWord(text, w) < 0);
	return (entry.terms ?? []).find((t) => missing.some((w) => startsWord(fold(t), w) >= 0));
}

// What a dialog shows for `typed`, at most `limit` hits. Where no entry holds every word, the words a question carries ("why", "did", "my") are dropped and the rest tried again; where none holds those either, the entries that hold some of them, most first, ranked as `rank` ranks within each count.
export function searchFor(
	entries: readonly SearchEntry[],
	typed: string,
	limit: number
): SearchResult {
	const words = fold(typed).split(/\s+/).filter(Boolean);
	const small = [
		'a',
		'an',
		'and',
		'are',
		'can',
		'did',
		'do',
		'does',
		'for',
		'how',
		'i',
		'in',
		'is',
		'it',
		'my',
		'of',
		'on',
		'or',
		'the',
		'to',
		'was',
		'what',
		'when',
		'where',
		'which',
		'who',
		'why',
		'with'
	];
	const kept = words.filter((w) => !small.includes(w));
	const asked = kept.length > 0 && kept.length < words.length ? kept : words;
	let found = rank(entries, typed);
	if (found.length === 0 && asked !== words) found = rank(entries, asked.join(' '));
	let loose = false;
	if (found.length === 0 && asked.length > 1) {
		loose = true;
		const counts = new Map(
			entries.map((entry) => [entry, asked.filter((w) => rank([entry], w).length > 0).length])
		);
		const byWord = asked.flatMap((w) => rank(entries, w));
		found = [...new Set(byWord)]
			.map((entry, order) => ({ entry, count: counts.get(entry) ?? 0, order }))
			.sort((a, b) => b.count - a.count || a.order - b.order)
			.map((f) => f.entry);
	}
	const shown = asked.join(' ');
	return {
		hits: found.slice(0, limit).map((entry) => {
			const term = termOf(entry, shown);
			return { entry, marks: marksOf(entry.text, shown), ...(term === undefined ? {} : { term }) };
		}),
		total: found.length,
		loose
	};
}

/** Every function the Handbook's page ships, by name, for `serverValues`. */
export const SEARCH_FUNCTIONS = { fold, startsWord, wholeWord, rank, marksOf, termOf, searchFor };
