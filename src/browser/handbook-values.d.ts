// What the server writes ahead of a Handbook page's script (`serverValues` in src/browser-script.ts): the docs' search (src/handbook/search.ts, SEARCH_FUNCTIONS) and what it looks through.
interface HandbookEntry {
	readonly kind: 'title' | 'heading';
	readonly text: string;
	readonly article: string;
	readonly url: string;
	readonly when?: string;
	readonly terms?: readonly string[];
}
interface HandbookHit {
	readonly entry: HandbookEntry;
	readonly marks: readonly (readonly [number, number])[];
	readonly term?: string;
}
declare const HANDBOOK_SEARCH: readonly HandbookEntry[];
declare function searchFor(
	entries: readonly HandbookEntry[],
	typed: string,
	limit: number
): { readonly hits: readonly HandbookHit[]; readonly total: number; readonly loose: boolean };
