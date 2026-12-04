// What a run still owes a Feature (docs/adr/0024): the writes the Tracker refused as the run let go of it, which its Logbook says as `owed` and clears as `paid`.
import type { NoteWrite } from './build.js';
import type { LogbookEntry, OwedWrite } from './logbook.js';

type Owing = Extract<LogbookEntry, { kind: 'owed' }>;

// The writes a Feature is still owed, with what is needed to make each again.
export interface Owed {
	// which writes are owed, in the order they are made
	readonly whats: readonly OwedWrite[];
	readonly note?: NoteWrite;
	readonly signal?: 'go' | 'needsInfo' | 'human';
	readonly comment?: string;
}

const ORDER: readonly OwedWrite[] = ['note', 'signal', 'comment', 'working'];

// What the Feature's Logbook says is owed, or null when nothing is. Only the build since the last one that began counts: a new build writes the Feature's Signals itself, so what an earlier run owed is no longer true. A write owed again after it was paid is owed; the latest `owed` entry of a write holds what to make.
export function owedOf(entries: readonly LogbookEntry[]): Owed | null {
	let from = 0;
	entries.forEach((e, i) => {
		if (e.kind === 'buildStarted') from = i + 1;
	});
	const standing = new Map<OwedWrite, Owing>();
	for (const e of entries.slice(from)) {
		if (e.kind === 'owed') standing.set(e.what, e);
		else if (e.kind === 'paid') standing.delete(e.what);
	}
	const whats = ORDER.filter((w) => standing.has(w));
	if (whats.length === 0) return null;
	const note = standing.get('note')?.note;
	const signal = standing.get('signal')?.signal;
	const comment = standing.get('comment')?.comment;
	return {
		whats,
		...(note === undefined ? {} : { note }),
		...(signal === undefined ? {} : { signal }),
		...(comment === undefined ? {} : { comment })
	};
}
