// The issues a text of this repo refers to, for an Exploration's prompt.
import type { ItemId } from '../tracker.js';

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// `#12`, `o/r#12` and `https://github.com/o/r/issues/12` (or `/pull/12`), where `o/r` is this repo. Not `abc#12` or `&#39;`, which `#` follows a word or an entity, and no number that starts with 0: those are not issues.
function pattern(repo: string): RegExp {
	const r = escaped(repo);
	return new RegExp(
		`https://github\\.com/${r}/(?:issues|pull)/([1-9]\\d*)\\b|(?<![\\w&/])(?:${r})?#([1-9]\\d*)\\b`,
		'gi'
	);
}

// The numbers of the issues `text` refers to, in the order they first appear, each once.
export function referencesIn(text: string, repo: string): ItemId[] {
	const found = new Set<ItemId>();
	for (const m of text.matchAll(pattern(repo))) {
		const n = m[1] ?? m[2];
		if (n !== undefined) found.add(n);
	}
	return [...found];
}
