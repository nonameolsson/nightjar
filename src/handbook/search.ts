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
	// its Article is one of the index's Help group, which a question lifts ("why did my build stop" finds Troubleshooting first)
	readonly help?: boolean;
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
	// the words searched for, where they are not the words typed: a question's own words ("why", "did", "my") dropped, or a word put in the Articles' own
	readonly searched?: string;
	// the words searched for that no entry holds, where some hold the others
	readonly missing?: readonly string[];
	// what was typed with each word nothing holds put right, where one letter put it right ("bublewrap" for bubblewrap) and the words so put find something
	readonly suggest?: string;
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

// The words of what was typed as they are compared: folded, quotes and brackets dropped, and a stop or comma that ends one (`"factory.json"` is factory.json).
export function wordsOf(typed: string): string[] {
	return fold(typed)
		.replace(/["“”‘’'`()[\]{}<>]+/g, ' ')
		.split(/\s+/)
		.map((w) => w.replace(/[.,;:!?]+$/, ''))
		.filter(Boolean);
}

// A key term as it is compared: a code span's placeholders dropped (FEATURE in `nightjar doctor FEATURE` stands for a number, not the word), folded.
export function termText(term: string): string {
	return fold(
		term.startsWith('`') && /[a-z]/.test(term) ? term.replace(/\b[A-Z][A-Z0-9_]+\b/g, ' ') : term
	);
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

// The entries `typed` matches, best first. Every word of it must start a word of the entry's text, its Article's title, a title's situation or its section's key terms, in any order, case and accents ignored; a heading must hold one of them in its own words or terms, as its Article's title stands for the rest of it. An entry whose own words hold the words typed as one phrase ranks first, then one whose own words hold each of them, then one matched only through its Article, situation or terms, the more of the words its own words hold the higher; within each, one where each word typed is a whole word above one where it only starts one ("go" finds The Go before Going further), then one found by a bold term, which a section defines, above one found by a code span it only mentions, then a title above a heading, then an earlier match above a later one, then the Articles' own order. Nothing typed matches nothing.
export function rank(entries: readonly SearchEntry[], typed: string): SearchEntry[] {
	const words = wordsOf(typed);
	if (words.length === 0) return [];
	const found: {
		entry: SearchEntry;
		own: number;
		mine: number;
		whole: number;
		defined: number;
		at: number;
		order: number;
	}[] = [];
	entries.forEach((entry, order) => {
		const text = fold(entry.text);
		const terms = (entry.terms ?? []).map((t) => termText(t));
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
		const mine = words.filter((w) => startsWord(text, w) >= 0).length;
		const own = startsWord(text, words.join(' ')) >= 0 ? 0 : mine === words.length ? 1 : 2;
		const whole = words.every((w) => wholeWord(context, w)) ? 0 : 1;
		const defined = (entry.terms ?? []).some(
			(t, i) =>
				!t.startsWith('`') &&
				words.some((w) => startsWord(text, w) < 0 && startsWord(terms[i] ?? '', w) >= 0)
		)
			? 0
			: 1;
		found.push({ entry, own, mine, whole, defined, at: first, order });
	});
	return found
		.sort(
			(a, b) =>
				a.own - b.own ||
				b.mine - a.mine ||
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
	const words = wordsOf(typed);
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

// The key term an entry was found by: of its terms that a word typed starts, of the words its result does not show (its own text, and a heading's Article, which the result names under it), the first bold one, else the first.
export function termOf(entry: SearchEntry, typed: string): string | undefined {
	const shown = `${fold(entry.text)} ${entry.kind === 'heading' ? fold(entry.article) : ''}`;
	const missing = wordsOf(typed).filter((w) => startsWord(shown, w) < 0);
	const terms = (entry.terms ?? []).filter((t) =>
		missing.some((w) => startsWord(termText(t), w) >= 0)
	);
	return terms.find((t) => !t.startsWith('`')) ?? terms[0];
}

// Whether two words are one letter apart: one added, dropped, changed, or two side by side swapped.
export function oneOff(a: string, b: string): boolean {
	if (a === b || Math.abs(a.length - b.length) > 1) return false;
	let i = 0;
	while (i < a.length && i < b.length && a.charAt(i) === b.charAt(i)) i++;
	if (a.length === b.length)
		return (
			a.slice(i + 1) === b.slice(i + 1) ||
			(a.charAt(i) === b.charAt(i + 1) &&
				a.charAt(i + 1) === b.charAt(i) &&
				a.slice(i + 2) === b.slice(i + 2))
		);
	return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

// How many of `words` start words of an entry's own text.
export function ownHolds(entry: SearchEntry, words: readonly string[]): number {
	const text = fold(entry.text);
	return words.filter((w) => startsWord(text, w) >= 0).length;
}

// After a question, the Help group's entries first, the rest in their order; else the entries as they are.
export function helpFirst(question: boolean, list: readonly SearchEntry[]): SearchEntry[] {
	return question
		? list.filter((e) => e.help === true).concat(list.filter((e) => e.help !== true))
		: [...list];
}

// The Articles' own words for a word readers bring from elsewhere, or none; and a dotted key's parts, as `limits.dailyUsd` is no key but both its words are.
export function otherWords(word: string): string | undefined {
	const known = new Map([
		['bitbucket', 'another tracker'],
		['delete', 'remove'],
		['docker', 'sandbox'],
		['gitlab', 'another tracker'],
		['jira', 'another tracker'],
		['linear', 'another tracker'],
		['monorepo', 'many repos'],
		['timeout', 'minutes'],
		['uninstall', 'remove'],
		['upgrade', 'update'],
		['windows', 'install']
	]);
	return (
		known.get(word) ?? (/^[^.]+(\.[^.]+)+$/.test(word) ? word.split('.').join(' ') : undefined)
	);
}

// What a dialog shows for `typed`, at most `limit` hits. The words a question carries ("why", "did", "my") are dropped where something else is typed. First come the entries that hold every word and some in their own words, then those that hold every word only through their Article, situation or terms; where all of those are fewer than six, the entries whose own words hold some of the words come between the two, most first, and those that hold some only that way follow; within each, after a question, an Article of the Help group first. A word that nothing holds is searched for in the Articles' own words, where there are some (`otherWords`). A word of five letters or more that nothing holds is put right where one letter would find it.
export function searchFor(
	entries: readonly SearchEntry[],
	typed: string,
	limit: number
): SearchResult {
	const words = wordsOf(typed);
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
	const question = asked !== words;
	const shown = asked.join(' ');
	const strict = rank(entries, shown);
	// with more than one word, an entry that holds them all only through its Article or terms says less than one whose own words hold some
	const strong = asked.length > 1 ? strict.filter((e) => ownHolds(e, asked) > 0) : strict;
	const weak = strict.filter((e) => !strong.includes(e));
	let found = helpFirst(question, strong).concat(helpFirst(question, weak));
	let missing: string[] = [];
	const lists = asked.map((w) => rank(entries, w));
	if (strict.length < 6 && asked.length > 1) {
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
			.map(([entry, b]) => ({ entry, mine: ownHolds(entry, asked), ...b }))
			.sort((a, b) => b.mine - a.mine || b.count - a.count || a.at - b.at)
			.map((s) => s.entry);
		found = helpFirst(question, strong).concat(
			helpFirst(
				question,
				some.filter((e) => ownHolds(e, asked) > 0)
			),
			helpFirst(question, weak),
			helpFirst(
				question,
				some.filter((e) => ownHolds(e, asked) === 0)
			)
		);
	}
	// a word nothing holds that the Articles say another way: search for that instead, and say so
	const lost = asked.filter((_, i) => (lists[i] ?? []).length === 0);
	const said = asked.map((w) => (lost.includes(w) ? (otherWords(w) ?? w) : w)).join(' ');
	if (said !== shown) {
		const got = searchFor(entries, said, limit);
		if (got.total > 0) return { ...got, searched: got.searched ?? said };
	}
	// each word nothing holds, put right where one letter finds a word the Articles hold
	let suggest: string | undefined;
	if (lost.some((w) => w.length >= 5)) {
		const seen = new Map<string, number>();
		for (const e of entries)
			for (const w of fold(`${e.text} ${(e.terms ?? []).map((t) => termText(t)).join(' ')}`).split(
				/[^\p{L}\p{N}]+/u
			))
				if (w.length >= 4) seen.set(w, (seen.get(w) ?? 0) + 1);
		const put = asked.map((w) => {
			if (!lost.includes(w) || w.length < 5) return w;
			let near = w;
			let most = 0;
			seen.forEach((n, v) => {
				if (n > most && oneOff(w, v)) {
					near = v;
					most = n;
				}
			});
			return near;
		});
		const right = put.join(' ');
		if (right !== shown && searchFor(entries, right, 1).total > 0) suggest = right;
	}
	return {
		hits: found.slice(0, limit).map((entry) => {
			const term = termOf(entry, shown);
			return { entry, marks: marksOf(entry.text, shown), ...(term === undefined ? {} : { term }) };
		}),
		whole: Math.min(strong.length, limit),
		total: found.length,
		...(question ? { searched: shown } : {}),
		...(missing.length > 0 && missing.length < asked.length ? { missing } : {}),
		...(suggest === undefined ? {} : { suggest })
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
	wordsOf,
	termText,
	startsWord,
	wholeWord,
	rank,
	marksOf,
	termOf,
	oneOff,
	ownHolds,
	helpFirst,
	otherWords,
	searchFor,
	segmentsOf
};
