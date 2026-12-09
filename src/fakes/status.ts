// A status.json of the spec's own, typed as the run writes one, so a file a spec writes by hand lacks nothing a reader needs: a key added to `Status` is a type error here, not a spec that reads `undefined`.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Status } from '../status-shape.js';
import { statusPath } from '../status.js';

// Writes under `root` the status.json of an idle run, with `over` in its place; it gives back what it wrote. A file meant to be broken or old is written raw, as this one is always whole.
export function statusFile(root: string, over: Partial<Status> = {}): Status {
	const status: Status = {
		at: '2026-01-01T00:00:00.000Z',
		pid: 42,
		spentTodayUsd: 0,
		dailyUsd: 60,
		doing: { kind: 'idle', nextPollAt: '2026-01-01T00:00:00.000Z' },
		recent: [],
		...over
	};
	const path = statusPath(root);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, `${JSON.stringify(status)}\n`);
	return status;
}
