// What the server writes ahead of a Handbook page's script (`serverValues` in src/browser-script.ts): the docs' search (src/handbook/search.ts) and what it looks through.
interface HandbookEntry {
	readonly kind: 'title' | 'heading';
	readonly text: string;
	readonly article: string;
	readonly url: string;
	readonly when?: string;
}
declare const HANDBOOK_SEARCH: readonly HandbookEntry[];
declare function rank(entries: readonly HandbookEntry[], typed: string): HandbookEntry[];
