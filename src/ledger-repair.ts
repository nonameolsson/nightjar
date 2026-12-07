// The repair of a ledger written before Nightjar recorded a resumed run's own spend: such a line holds what Claude Code reported, the whole Session's cost so far, so it counts the Session's earlier runs again. Each Session's Transcript says what every run of it reported, and so which lines to set to their run's own spend.
import { ownSpend, resultLines, spentBy } from './session.js';

// One ledger line the repair set to its run's own spend.
export interface Repair {
	readonly at: string;
	readonly step: string;
	readonly session: string;
	readonly was: number;
	readonly now: number;
}

export interface Repaired {
	// the ledger's text, its repaired lines rewritten and every other line as it was
	readonly text: string;
	readonly repairs: readonly Repair[];
	// the Sessions with more than one line whose Transcript is gone, so their lines are left as they are
	readonly unread: readonly string[];
}

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

interface Line {
	readonly index: number;
	readonly value: Record<string, unknown>;
}

// The ledger's text repaired. `transcript` gives the text of a Session's Transcript, null when there is none.
// Each run of a Session that ended on a `result` line has one ledger line, in the same order; a line whose cost is its run's reported total, where the run reported more than its own spend, is set to its own spend (`ownSpend`, as a run records it now). A line already at its own spend is left alone, so a second repair changes nothing.
export function repairLedger(
	text: string,
	transcript: (session: string) => string | null
): Repaired {
	const raw = text.split('\n');
	const bySession = new Map<string, Line[]>();
	raw.forEach((source, index) => {
		if (source.trim() === '') return;
		let value: unknown;
		try {
			value = JSON.parse(source);
		} catch {
			return;
		}
		if (!isObject(value) || typeof value.session !== 'string') return;
		if (typeof value.costUsd !== 'number') return;
		const lines = bySession.get(value.session) ?? [];
		lines.push({ index, value });
		bySession.set(value.session, lines);
	});
	const repairs: (Repair & { readonly index: number })[] = [];
	const unread: string[] = [];
	for (const [session, lines] of bySession) {
		// a Session of one line was never resumed
		if (lines.length < 2) continue;
		const said = transcript(session);
		if (said === null) {
			unread.push(session);
			continue;
		}
		const results = resultLines(said);
		let next = 0;
		results.forEach((result, k) => {
			const before = results[k - 1];
			const reported = spentBy(result).costUsd;
			const own = ownSpend(result, before === undefined ? undefined : spentBy(before));
			if (reported === 0) return;
			// the run's line: the next one at what it reported, or at its own spend already; a run that spent nothing of its own is not looked for at $0, the cost of a line whose run was stopped before its result
			const at = lines.findIndex(
				(l, i) =>
					i >= next &&
					(l.value.costUsd === reported || (own.costUsd > 0 && l.value.costUsd === own.costUsd))
			);
			if (at < 0) return;
			next = at + 1;
			const line = lines[at];
			if (line === undefined || line.value.costUsd !== reported || own.costUsd === reported) return;
			const value: Record<string, unknown> = { ...line.value, costUsd: own.costUsd };
			if ('models' in value) {
				if (own.models === undefined) delete value.models;
				else value.models = own.models;
			}
			raw[line.index] = JSON.stringify(value);
			repairs.push({
				index: line.index,
				at: typeof value.at === 'string' ? value.at : '',
				step: typeof value.step === 'string' ? value.step : '',
				session,
				was: reported,
				now: own.costUsd
			});
		});
	}
	const inOrder = repairs
		.sort((a, b) => a.index - b.index)
		.map(({ index: _, ...repair }) => repair);
	return { text: raw.join('\n'), repairs: inOrder, unread };
}
