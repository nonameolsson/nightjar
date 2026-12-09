// "Did the last Retro help?": the last Retro whose Feature's pull request merged, and Nightjar's counts of the categories it proposed in, before the merge and after, from its record and the new one. The new Feature file opens with them, and the new record keeps them.
import type { LogbookEntry } from './logbook.js';
import type { PullStates } from './measures.js';
import type { RetroHelp, RetroLast, RetroRecord } from './prompt.js';
import { everyRetroRecord, recordFile } from './retro-record.js';
import type { ItemId } from './tracker.js';

export const HELP_HEADING = '## Did the last Retro help?';

type Books = ReadonlyMap<ItemId, readonly LogbookEntry[]>;

const timeOf = (at: string): number | null => {
	const t = Date.parse(at);
	return Number.isNaN(t) ? null : t;
};

// The first of a Feature's pull requests, as its Logbook records them, to merge after `after` and up to `until`.
export function mergeOf(
	entries: readonly LogbookEntry[],
	states: NonNullable<PullStates>,
	after: number,
	until: number
): { readonly url: string; readonly mergedAt: string } | null {
	let first: { readonly url: string; readonly mergedAt: string; readonly t: number } | null = null;
	for (const e of entries) {
		if (e.kind !== 'pullOpened') continue;
		const state = states.get(e.url);
		if (state?.merged !== true || state.mergedAt === undefined) continue;
		const t = timeOf(state.mergedAt);
		if (t === null || t <= after || t > until) continue;
		if (first === null || t < first.t) first = { url: e.url, mergedAt: state.mergedAt, t };
	}
	return first === null ? null : { url: first.url, mergedAt: first.mergedAt };
}

// The newest record in `.factory/retros/` whose Feature's pull request merged after that Retro ran, up to `now`: record, Feature id, the Logbook's `pullOpened` url, and the merge the Code host said. Null when none did, or the Code host cannot say what merged.
export function lastMergedRetro(
	root: string,
	books: Books,
	states: PullStates,
	now: Date
): RetroLast | null {
	if (states === null) return null;
	let newest: { readonly ran: number; readonly last: RetroLast } | null = null;
	for (const { name, record } of everyRetroRecord(root)) {
		const ran = timeOf(record.at);
		const feature = record.feature;
		if (ran === null || feature === undefined || ran >= now.getTime()) continue;
		if (newest !== null && ran <= newest.ran) continue;
		const merge = mergeOf(books.get(feature) ?? [], states, ran, now.getTime());
		if (merge === null) continue;
		newest = { ran, last: { name, file: recordFile(name), record, feature, ...merge } };
	}
	return newest?.last ?? null;
}

// The builds every Logbook started after `from` and up to `to`.
function buildsIn(books: Books, from: number, to: number): number {
	let n = 0;
	for (const entries of books.values()) {
		for (const e of entries) {
			const t = timeOf(e.at);
			if (e.kind === 'buildStarted' && t !== null && t > from && t <= to) n += 1;
		}
	}
	return n;
}

// For each category the last Retro proposed in, in the order it first proposed it: the evidence its record labelled with it, before the merge; and the evidence `record`, this Retro's, labelled with it and dated after the merge. The after window starts at the merge, or at this Retro's window's start when the merge is older; each window counts the builds started in it.
export function retroHelp(last: RetroLast, record: RetroRecord, books: Books): RetroHelp {
	const before = last.record.window;
	const merged = timeOf(last.mergedAt) ?? 0;
	const afterFrom = Math.max(merged, timeOf(record.window.from) ?? merged);
	const afterTo = timeOf(record.window.to) ?? afterFrom;
	const aimed = [...new Set(last.record.proposals.map((p) => p.category))];
	return {
		retro: last.name,
		feature: last.feature,
		url: last.url,
		mergedAt: last.mergedAt,
		before: {
			from: before.from,
			to: before.to,
			builds: buildsIn(books, timeOf(before.from) ?? 0, timeOf(before.to) ?? 0)
		},
		after: {
			from: new Date(afterFrom).toISOString(),
			to: record.window.to,
			builds: buildsIn(books, afterFrom, afterTo)
		},
		categories: aimed.map((category) => ({
			category,
			before: last.record.evidence.filter((e) => e.category === category).length,
			after: record.evidence.filter(
				(e) => e.category === category && (timeOf(e.at) ?? -Infinity) > afterFrom
			).length
		}))
	};
}

const day = (iso: string) => iso.slice(0, 10);
const builds = (n: number) => `${String(n)} build${n === 1 ? '' : 's'}`;

// The section, under its heading: the counts as a table, one row a category.
export function helpSection(h: RetroHelp): string[] {
	const head = `The last Retro, \`${h.retro}\`, made Feature #${h.feature}, whose pull request merged on ${day(h.mergedAt)} (${h.url}).`;
	if (h.categories.length === 0) {
		return [HELP_HEADING, '', `${head} It proposed in no category, so there is nothing to count.`];
	}
	return [
		HELP_HEADING,
		'',
		`${head} For each category it proposed in, the evidence Nightjar counted before the merge (its record, ${day(h.before.from)} to ${day(h.before.to)}, ${builds(h.before.builds)}) and after it (this Retro, ${day(h.after.from)} to ${day(h.after.to)}, ${builds(h.after.builds)}):`,
		'',
		'| Category | Before | After |',
		'| --- | --- | --- |',
		...h.categories.map((c) => `| ${c.category} | ${String(c.before)} | ${String(c.after)} |`)
	];
}

// The Feature file with the section at its top, after its title line; at the very top when it has no title.
export function withHelp(text: string, h: RetroHelp): string {
	const lines = text.replace(/\r\n/g, '\n').split('\n');
	const first = lines.findIndex((l) => l.trim() !== '');
	const titled = first >= 0 && /^#\s/.test(lines[first] ?? '');
	const at = titled ? first + 1 : 0;
	const rest = lines.slice(at);
	while (rest.length > 0 && rest[0]?.trim() === '') rest.shift();
	const head = titled ? [...lines.slice(0, at), ''] : [];
	return [...head, ...helpSection(h), '', ...rest].join('\n');
}
