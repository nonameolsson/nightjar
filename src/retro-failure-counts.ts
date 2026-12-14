// The Retro's count of failed Tool calls by Failure class (src/failures.ts) over the Transcripts of every Session the ledger names in its window, ended well or not: Nightjar's own, without a model, so the Retro starts from "the sandbox refused 14 of 20 failed Sessions" and not from the ends of Transcripts. The caps on what the prompt lists do not touch it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { logsPath } from './coding-agent.js';
import type { FailureClass } from './failures.js';
import { checkCommands, isSessionId } from './logbook-reader.js';
import { sessionPassages, type ToolCall } from './passages.js';
import type { RetroClassCount, RetroFailureCounts } from './prompt.js';
import type { Entry } from './spend.js';

// How many Sessions the prompt names for each class.
const TOP_SESSIONS = 3;

// A Session of the window and its Tool calls; null when it has no Transcript on this machine.
export interface CountedSession {
	// its F ref when the prompt lists it as failed; null for any other Session
	readonly ref: string | null;
	readonly session: string;
	readonly calls: readonly ToolCall[] | null;
}

// The classes in their fixed order, which the prompt lists them in; the spec holds it to `FAILURE_WORDS`' keys.
export const CLASSES: readonly FailureClass[] = [
	'sandbox',
	'not allowed',
	'edit missed',
	'not found',
	'check red',
	'command failed',
	'other'
];

// Each Session the ledger names in `window` once, the oldest first, whatever its step and however it ended.
export function sessionsIn(
	entries: readonly Entry[],
	window: { readonly from: number; readonly to: number }
): string[] {
	const seen = new Set<string>();
	for (const e of entries) {
		const at = Date.parse(e.at);
		if (at > window.from && at <= window.to && e.session !== '') seen.add(e.session);
	}
	return [...seen];
}

// The Tool calls of a Session's Transcript in `root`'s .factory/logs/; null when it has none here.
export function callsOfTranscript(
	root: string,
	session: string,
	check: readonly string[] = checkCommands(root)
): readonly ToolCall[] | null {
	if (!isSessionId(session)) return null;
	let text: string;
	try {
		text = readFileSync(join(logsPath(root), `${session}.jsonl`), 'utf8');
	} catch {
		return null;
	}
	// secrets are not hidden: only a class and a count leave this
	return sessionPassages(text.split('\n'), { env: {}, check }).calls;
}

// The failed Tool calls of `sessions` by class, Recovered and not apart; a Session with no Transcript is left out and counted in `left`.
export function failureCountsOf(sessions: readonly CountedSession[]): RetroFailureCounts {
	const counted = sessions.flatMap((s) => (s.calls === null ? [] : [{ ...s, calls: s.calls }]));
	const classes: RetroClassCount[] = [];
	for (const cls of CLASSES) {
		const held = counted.flatMap((s) => {
			const failures = s.calls.flatMap((c) => (c.failure?.class === cls ? [c.failure] : []));
			if (failures.length === 0) return [];
			const recovered = failures.filter((f) => f.recovered !== null).length;
			return [
				{ ref: s.ref, session: s.session, recovered, unrecovered: failures.length - recovered }
			];
		});
		if (held.length === 0) continue;
		classes.push({
			class: cls,
			recovered: held.reduce((sum, h) => sum + h.recovered, 0),
			unrecovered: held.reduce((sum, h) => sum + h.unrecovered, 0),
			sessions: held.length,
			// the most first; a tie keeps the older Session first, as the sort is stable over the oldest-first list
			top: [...held]
				.sort((a, b) => b.recovered + b.unrecovered - (a.recovered + a.unrecovered))
				.slice(0, TOP_SESSIONS)
		});
	}
	return { read: counted.length, left: sessions.length - counted.length, classes };
}
