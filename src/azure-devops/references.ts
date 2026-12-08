// The work items a text of this organization refers to, for an Exploration's prompt.
import type { ItemId } from '../tracker.js';

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// `AB#12`, `#12` and `https://dev.azure.com/<organization>/<project>/_workitems/edit/12`, where `<organization>` is this one. Not `abc#12` or `&#39;`, which `#` follows a word or an entity, and no number that starts with 0: those are not work items.
function pattern(organization: string): RegExp {
	const o = escaped(encodeURIComponent(organization));
	return new RegExp(
		`https://dev\\.azure\\.com/${o}/[^/\\s]+/_workitems/edit/([1-9]\\d*)\\b|(?<![\\w&/])(?:AB)?#([1-9]\\d*)\\b`,
		'gi'
	);
}

// The numbers of the work items `text` refers to, in the order they first appear, each once.
export function referencesIn(text: string, organization: string): ItemId[] {
	const found = new Set<ItemId>();
	for (const m of text.matchAll(pattern(organization))) {
		const n = m[1] ?? m[2];
		if (n !== undefined) found.add(n);
	}
	return [...found];
}
