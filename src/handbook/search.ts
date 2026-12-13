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
	// the key terms of its section, which it also matches: the bold words and code spans written under the heading (under the title, before the first heading), a code span between backticks (`` `factory.json` ``), a bold word bare; absent where it has none
	readonly terms?: readonly string[];
	// where the text holds code, as [from, to) ranges of it (`nightjar ui`), so a result shows it as the Contents do; absent where it holds none
	readonly code?: readonly (readonly [number, number])[];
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
	// the best matches, at most the limit asked for: first those that hold every word searched for, then, where they are few, those that hold some
	readonly hits: readonly SearchHit[];
	// how many of the hits hold every word searched for; the rest hold some of them
	readonly whole: number;
	// how many entries matched in all
	readonly total: number;
	// the words searched for, where they are not the words typed: a question's own words ("why", "did", "my") dropped
	readonly searched?: string;
	// the words searched for that no entry holds, where some hold the others
	readonly missing?: readonly string[];
}

// One run of a result's text as a dialog draws it: in code or not, marked or not.
export interface Segment {
	readonly text: string;
	readonly code: boolean;
	readonly mark: boolean;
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

// The entries `typed` matches, best first. Every word of it must start a word of the entry's text, its Article's title, a title's situation or its section's key terms, in any order, case and accents ignored; a heading must hold one of them in its own words or terms, as its Article's title stands for the rest of it. An entry whose own words hold the words typed as one phrase ranks first, then one whose own words hold each of them, then one matched only through its Article, situation or terms; within each, one where each word typed is a whole word above one where it only starts one ("go" finds The Go before Going further), then one found by a bold term, which a section defines, above one found by a code span it only mentions, then a title above a heading, then an earlier match above a later one, then the Articles' own order. Nothing typed matches nothing.
export function rank(entries: readonly SearchEntry[], typed: string): SearchEntry[] {
	const words = fold(typed).split(/\s+/).filter(Boolean);
	if (words.length === 0) return [];
	const found: {
		entry: SearchEntry;
		own: number;
		whole: number;
		defined: number;
		at: number;
		order: number;
	}[] = [];
	entries.forEach((entry, order) => {
		const text = fold(entry.text);
		const terms = (entry.terms ?? []).map((t) => fold(t));
		const held = `${text} ${terms.join(' ')}`;
		const context = `${held} ${fold(entry.article)} ${fold(entry.when ?? '')}`;
		if (!words.every((w) => startsWord(context, w) >= 0)) return;
		if (entry.kind === 'heading' && !words.some((w) => startsWord(held, w) >= 0)) return;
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
		const defined = terms.some(
			(t) =>
				!t.startsWith('`') && words.some((w) => startsWord(text, w) < 0 && startsWord(t, w) >= 0)
		)
			? 0
			: 1;
		found.push({ entry, own, whole, defined, at: first, order });
	});
	return found
		.sort(
			(a, b) =>
				a.own - b.own ||
				a.whole - b.whole ||
				a.defined - b.defined ||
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

// The key term an entry was found by: of its terms that a word typed starts, of the words its own text does not hold, the first bold one, else the first.
export function termOf(entry: SearchEntry, typed: string): string | undefined {
	const text = fold(entry.text);
	const missing = fold(typed)
		.split(/\s+/)
		.filter((w) => w !== '' && startsWord(text, w) < 0);
	const terms = (entry.terms ?? []).filter((t) => missing.some((w) => startsWord(fold(t), w) >= 0));
	return terms.find((t) => !t.startsWith('`')) ?? terms[0];
}

// What a dialog shows for `typed`, at most `limit` hits. The words a question carries ("why", "did", "my") are dropped where something else is typed. The entries that hold every word come first; where they are fewer than six, the entries that hold some of the words follow, most words first, then in the order each word ranks them.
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
	const shown = asked.join(' ');
	const strict = rank(entries, shown);
	let found = strict;
	let missing: string[] = [];
	if (strict.length < 6 && asked.length > 1) {
		const lists = asked.map((w) => rank(entries, w));
		missing = asked.filter((_, i) => (lists[i] ?? []).length === 0);
		const best = new Map<SearchEntry, { count: number; at: number }>();
		lists.forEach((list) =>
			list.forEach((entry, at) => {
				const was = best.get(entry);
				best.set(entry, { count: (was?.count ?? 0) + 1, at: Math.min(was?.at ?? at, at) });
			})
		);
		const some = [...best.entries()]
			.filter(([entry]) => !strict.includes(entry))
			.sort((a, b) => b[1].count - a[1].count || a[1].at - b[1].at)
			.map(([entry]) => entry);
		found = [...strict, ...some];
	}
	return {
		hits: found.slice(0, limit).map((entry) => {
			const term = termOf(entry, shown);
			return { entry, marks: marksOf(entry.text, shown), ...(term === undefined ? {} : { term }) };
		}),
		whole: Math.min(strict.length, limit),
		total: found.length,
		...(asked === words ? {} : { searched: shown }),
		...(missing.length > 0 && missing.length < asked.length ? { missing } : {})
	};
}

// A result's text in runs, split where its code or its marks start or end, so a dialog draws each as code, marked, both or neither.
export function segmentsOf(
	text: string,
	marks: readonly (readonly [number, number])[],
	code: readonly (readonly [number, number])[]
): Segment[] {
	const cuts = [
		...new Set(
			[0, text.length, ...marks.flat(), ...code.flat()].filter((n) => n >= 0 && n <= text.length)
		)
	].sort((a, b) => a - b);
	const runs: Segment[] = [];
	for (let i = 0; i + 1 < cuts.length; i++) {
		const from = cuts[i] ?? 0;
		const to = cuts[i + 1] ?? from;
		const run = {
			text: text.slice(from, to),
			code: code.some((r) => r[0] <= from && to <= r[1]),
			mark: marks.some((r) => r[0] <= from && to <= r[1])
		};
		const last = runs[runs.length - 1];
		if (last !== undefined && last.code === run.code && last.mark === run.mark)
			runs[runs.length - 1] = { ...last, text: last.text + run.text };
		else runs.push(run);
	}
	return runs;
}

/** Every function the Handbook's page ships, by name, for `serverValues`. */
export const SEARCH_FUNCTIONS = {
	fold,
	startsWord,
	wholeWord,
	rank,
	marksOf,
	termOf,
	searchFor,
	segmentsOf
};
