// The Sessions of one Feature in the order they started, which Before and After on the factory go through (src/ui-factory.ts). Pure over what `.factory/` keeps: the ledger's lines, and the Sessions the run has going now, which the ledger has no line for yet.
import { isSessionId } from './logbook-reader.js';
import { onNoFeature, type Entry } from './spend.js';
import type { Building } from './status-shape.js';

// A ledger line is written as its Session ends, so a Session started its duration before that; one from before durations were recorded counts from its end. A fix round resumes a Session, which then has several lines and started with the first of them. Two that started at once, as a Review's axes do, stand in the ledger's order.
export function sessionsInOrder(
	entries: readonly Entry[],
	running: readonly Pick<Building, 'feature' | 'session' | 'startedAt'>[],
	feature: string
): readonly string[] {
	const started = new Map<string, number>();
	const note = (id: string, at: number) => {
		if (!isSessionId(id) || Number.isNaN(at)) return;
		started.set(id, Math.min(started.get(id) ?? at, at));
	};
	for (const e of entries)
		if (e.feature === feature && !onNoFeature(e.step))
			note(e.session, Date.parse(e.at) - (e.durationMs ?? 0));
	for (const b of running)
		if (b.feature === feature && b.session !== null) note(b.session, Date.parse(b.startedAt));
	return [...started].sort(([, a], [, b]) => a - b).map(([id]) => id);
}
