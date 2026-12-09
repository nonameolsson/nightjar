// The Logbook's in-memory adapter, which the build loop's specs assert over in place of .factory/logbook/.
import { parseLogbook, type Logbook, type LogbookEntry } from '../logbook.js';
import type { ItemId } from '../tracker.js';

export interface MemoryLogbook extends Logbook {
	// every entry written, of every Feature, oldest first
	readonly all: () => readonly LogbookEntry[];
}

export function memoryLogbook(): MemoryLogbook {
	const lines: LogbookEntry[] = [];
	return {
		write: (entry) => {
			// a copy, read back as the file's line is, as the file keeps what was written and not the object
			lines.push(...parseLogbook(JSON.stringify(entry)));
		},
		read: (feature: ItemId) => {
			const own = lines.filter((e) => e.feature === feature);
			return own.length === 0 ? null : own;
		},
		features: () => [...new Set(lines.map((e) => e.feature))],
		all: () => [...lines]
	};
}
