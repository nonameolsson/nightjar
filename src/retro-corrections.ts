// What a Retro reads as Corrections: each pull request Nightjar opened that merged in the window, with a person's commits on it, from what the Code host said of it, and the Feedback its Feedback rounds answered, from its Feature's Logbook.
import type { LogbookEntry } from './logbook.js';
import type { PullStates } from './measures.js';
import type { RetroCorrection, RetroFeedback } from './prompt.js';
import { hasTrailer } from './publish.js';
import type { RetroWindow } from './retro-logbook.js';
import type { ItemId } from './tracker.js';

// A person's commit message, as the prompt holds it, cut to this many characters.
const MESSAGE_CHARS = 500;

const cut = (text: string) =>
	text.length > MESSAGE_CHARS ? `${text.slice(0, MESSAGE_CHARS - 1)}…` : text;

// A reply that picks one of a Review's Choices (docs/adr/0020): a comment whose first word is a Choice's letter, or a number and a letter for a `Decision N` comment. A pick is a decision, not a Correction. The letter must stand alone or have punctuation after it ("B", "B. keep it"), so Feedback that opens with the article ("A test is missing.") stays a Correction.
export const isPick = (f: Pick<RetroFeedback, 'id' | 'text'>): boolean =>
	f.id.startsWith('comment:') && /^\s*(?:\d+\s+)?[A-D](?=\s*$|[.:,;)!?])/.test(f.text);

// The pull requests the Logbooks record that merged in the window with a person's commit or answered Feedback, newest merged first. A pull request merged in the window counts whenever it was opened; one the Code host has not said merged, or not said when, does not.
export function correctionsIn(
	books: ReadonlyMap<ItemId, readonly LogbookEntry[]>,
	states: PullStates,
	w: RetroWindow
): Omit<RetroCorrection, 'ref'>[] {
	if (states === null) return [];
	const found: Omit<RetroCorrection, 'ref'>[] = [];
	for (const [feature, entries] of books) {
		const urls = new Set(entries.flatMap((e) => (e.kind === 'pullOpened' ? [e.url] : [])));
		for (const url of urls) {
			const state = states.get(url);
			const merged = Date.parse(state?.mergedAt ?? '');
			if (state?.merged !== true || state.mergedAt === undefined || Number.isNaN(merged)) continue;
			if (merged <= w.from || merged > w.to) continue;
			const before = entries.filter((e) => Date.parse(e.at) <= merged);
			const commits = state.commits
				.filter((c) => !hasTrailer(c.message))
				.map((c) => cut(c.message));
			const feedback: RetroFeedback[] = [];
			const unkept: string[] = [];
			// a Feedback round answers on the pull request the latest pullOpened before it names
			let on: string | null = null;
			for (const e of before) {
				if (e.kind === 'pullOpened') on = e.url;
				if (e.kind !== 'feedbackRound' || e.end !== 'answered' || on !== url) continue;
				const kept = e.feedback ?? [];
				feedback.push(...kept.filter((f) => !isPick(f)));
				unkept.push(...e.answered.filter((id) => !kept.some((f) => f.id === id)));
			}
			if (commits.length === 0 && feedback.length === 0 && unkept.length === 0) continue;
			// the commits the Logbook records: each Ticket's, each Review round's, each answering Feedback round's, and each Pull-check fix's and Conflict fix's
			const recorded = before.flatMap((e) =>
				(e.kind === 'ticketBuilt' ||
					e.kind === 'reviewRound' ||
					e.kind === 'feedbackRound' ||
					e.kind === 'pullFix' ||
					e.kind === 'conflictFix') &&
				e.commit !== undefined &&
				e.commit !== ''
					? [e.commit]
					: []
			);
			found.push({
				feature,
				url,
				mergedAt: state.mergedAt,
				lastCommit: recorded.at(-1) ?? null,
				commits,
				feedback,
				unkept
			});
		}
	}
	return found.sort((a, b) => Date.parse(b.mergedAt) - Date.parse(a.mergedAt));
}
