// What a Retro reads from the Logbooks: the issues each Review raised with how they ended, and the Preflights that asked questions or said out of reach.
import type { LogbookEntry } from './logbook.js';
import {
	retroEntryId,
	type RetroIssue,
	type RetroIssueEnd,
	type RetroPreflight,
	type ReviewAxis
} from './prompt.js';
import type { ItemId } from './tracker.js';

type ReviewEntry = Extract<LogbookEntry, { kind: 'review' }>;
type RoundEntry = Extract<LogbookEntry, { kind: 'reviewRound' }>;

// A Retro's window, as times in ms: after `from`, up to and with `to`.
export interface RetroWindow {
	readonly from: number;
	readonly to: number;
}

const inWindow = (at: string, w: RetroWindow) => {
	const t = Date.parse(at);
	return t > w.from && t <= w.to;
};

// The same issue in two Reviews, or in a Review and a round's declined list: the same file, line and problem.
const sameIssue = (
	a: { readonly file: string; readonly line?: number; readonly problem: string },
	b: { readonly file: string; readonly line?: number; readonly problem: string }
) => a.file === b.file && a.line === b.line && a.problem === b.problem;

// A Logbook cut into its builds: each starts at a `buildStarted`; entries before the first are a build of their own.
function builds(entries: readonly LogbookEntry[]): LogbookEntry[][] {
	const cut: LogbookEntry[][] = [[]];
	for (const e of entries) {
		if (e.kind === 'buildStarted' && (cut.at(-1)?.length ?? 0) > 0) cut.push([]);
		cut.at(-1)?.push(e);
	}
	return cut;
}

// One issue as it is followed through its build's Reviews: the Review that raised it first, its place there, and the last Review in a row that raised it.
interface Followed {
	readonly first: ReviewEntry;
	readonly index: number;
	readonly issue: ReviewEntry['issues'][number];
	last: number;
}

// The issues of one axis of one build, each once, and how each ended.
function issuesOfAxis(
	feature: ItemId,
	build: readonly LogbookEntry[],
	axis: ReviewAxis | undefined
): Omit<RetroIssue, 'ref'>[] {
	// the Reviews of the axis that finished, by their place in the build; one that did not finish says nothing of what was fixed
	const reviews = build.flatMap((e, pos) =>
		e.kind === 'review' && e.axis === axis && e.verdict !== null ? [{ e, pos }] : []
	);
	const followed: Followed[] = [];
	reviews.forEach(({ e }, n) => {
		e.issues.forEach((issue, index) => {
			const before = followed.find((f) => f.last === n - 1 && sameIssue(f.issue, issue));
			if (before === undefined) followed.push({ first: e, index, issue, last: n });
			else before.last = n;
		});
	});
	const endOf = (f: Followed): RetroIssueEnd => {
		// the Review rounds after the last Review that raised it, up to the next Review of the axis or the build's end
		const after = reviews[f.last]?.pos ?? 0;
		const next = reviews[f.last + 1];
		const rounds = build
			.slice(after + 1, next?.pos ?? build.length)
			.filter((e): e is RoundEntry => e.kind === 'reviewRound');
		const declined = rounds
			.flatMap((r) => r.declined)
			.find(
				(d) =>
					sameIssue(d, f.issue) && (d.axis === undefined || axis === undefined || d.axis === axis)
			);
		if (declined !== undefined) return { kind: 'declined', reason: declined.reason };
		if (next !== undefined) return { kind: 'fixed' };
		return f.issue.fix === 'person' ? { kind: 'person' } : { kind: 'open' };
	};
	return followed.map((f) => ({
		feature,
		at: f.first.at,
		entry: retroEntryId(feature, f.first.at, `review.${axis ?? 'any'}`, f.index + 1),
		axis: axis ?? null,
		fix: f.issue.fix ?? null,
		file: f.issue.file,
		line: f.issue.line ?? null,
		problem: f.issue.problem,
		end: endOf(f)
	}));
}

// Every issue the Reviews of the window raised, in every Logbook, newest first: each once per build and axis, with how it ended. A Review's time puts its issues in or out of the window; the build around it says how they ended.
export function reviewIssuesIn(
	books: ReadonlyMap<ItemId, readonly LogbookEntry[]>,
	w: RetroWindow
): Omit<RetroIssue, 'ref'>[] {
	const found: Omit<RetroIssue, 'ref'>[] = [];
	for (const [feature, entries] of books) {
		for (const build of builds(entries)) {
			const axes = new Set(
				build.flatMap((e) => (e.kind === 'review' && inWindow(e.at, w) ? [e.axis] : []))
			);
			for (const axis of axes) {
				found.push(...issuesOfAxis(feature, build, axis).filter((i) => inWindow(i.at, w)));
			}
		}
	}
	return found.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

// The Preflights of the window that asked questions or said out of reach, in every Logbook, oldest first, each with no Transcript's tail: the caller reads it for those it lists that kept neither questions nor reason.
export function preflightsIn(
	books: ReadonlyMap<ItemId, readonly LogbookEntry[]>,
	w: RetroWindow
): Omit<RetroPreflight, 'ref' | 'tail'>[] {
	const found: Omit<RetroPreflight, 'ref' | 'tail'>[] = [];
	for (const [feature, entries] of books) {
		for (const p of entries) {
			if (p.kind !== 'preflight' || !inWindow(p.at, w)) continue;
			if (p.answer !== 'questions' && p.answer !== 'out of reach') continue;
			const questions = p.answer === 'questions' ? (p.questions ?? null) : null;
			const reason = p.answer === 'out of reach' ? (p.reason ?? null) : null;
			const session = p.session ?? null;
			found.push({
				feature,
				at: p.at,
				entry: retroEntryId(feature, p.at, 'preflight'),
				answer: p.answer,
				questions,
				reason,
				session,
				transcript: session === null ? null : `.factory/logs/${session}.jsonl`
			});
		}
	}
	return found.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
