// The run view of a Feature's Logbook page: the parts of its build left to right as a map (its start, each Ticket, the Steps, the Review and its rounds, the draft pull request and the fixes after it), each with how it stands, its Sessions and what they cost; a table of the same; and the entries of the part a person picks, under the map. Beside it on the page's Details tab: the Feature's Builds, and what the Feature is and what it cost. The page's tabs are src/ui-logbook-tabs.ts.
import { resumes } from './build-cost.js';
import type { BuildKind, BuildState, FoldedBuild, LatestBuild } from './builds.js';
import { causeWords, type HandBackStep } from './cause.js';
import {
	sessionsOfItems,
	type LoggedSession,
	type LogbookItem,
	type LogbookView,
	type ReviewPass
} from './logbook-reader.js';
import { reviewOutcome } from './logbook-text.js';
import type { LogbookEntry } from './logbook.js';
import { escape, html, joinHtml, withCode, type Html } from './html.js';
import { fixLastOf, reviewOf, type ReviewModel } from './ui-logbook-review.js';
import { reviewPanels, reviewStack } from './ui-logbook-review-open.js';
import { liveMark, reviewDrawing, type ReviewIds } from './ui-logbook-review-map.js';
import { stepOf, type StepModel } from './ui-logbook-step.js';
import { stepDrawing, stepSaid, stepStack } from './ui-logbook-step-map.js';
import type { View } from './ui-views.js';
import { AXIS_NAMES } from './prompt.js';
import { handbookHref } from './handbook/handbook.js';
import { slug } from './handbook/reader.js';
import { GO_AFTER_REPLY, handedForReview, reviewChoices } from './review-choices.js';
import type { Building } from './status.js';
import type { HandedReview, OpenChoice, OpenIssue, ReviewRounds } from './status-shape.js';
import { BUILD_STATE_WORDS, buildAnchor, stampHtml } from './ui-fleet.js';
import {
	arrowSvg,
	fitLine,
	loopSvg,
	mapRegion,
	n,
	textWidth,
	viewSwitchHead,
	wrapLines
} from './ui-map.js';
import { dollars, elapsed, KIND_TEXT, ordinal } from './view-text.js';
import { factChip } from './ui-pull-facts.js';
import { WORKFLOWS_PATH } from './ui-workflows.js';
import type { SentReply } from './ui-reply.js';
import {
	goWaitsFor,
	heldGoHtml,
	personsOf,
	stepFiles,
	stepIssues,
	stepName,
	type Settled
} from './ui-feature.js';
import { stepWhy } from './step-words.js';
import { fileDiffHref } from './ui-links.js';
import type { TripwireCall } from './tripwires.js';

// What part of a build an entry or a Session belongs to. The Review holds its rounds and the fixes between them (`ReviewModel`), one Review part for each run that reviewed.
type PartKind =
	| 'start'
	| 'preflight'
	| 'ticket'
	| 'step'
	| 'review'
	| 'pull'
	| 'feedback'
	| 'pullChecks'
	| 'conflicts'
	// the end the Code host reports after the build: its pull request merged
	| 'merged';

// How a part stands, each drawn with a mark of its own shape: done a filled disc, building a half-filled ring, handed to a person a disc with a bang, failed a ring with a cross, and anything else a small grey dot.
export type PartState = 'done' | 'live' | 'handed' | 'failed' | 'neutral';

export interface Part {
	readonly key: string;
	readonly kind: PartKind;
	readonly name: string;
	// the Logbook's items in this part, each with its place in the whole Logbook
	readonly items: { readonly item: LogbookItem; readonly at: number }[];
	// how many times the build came back to it after another part
	visits: number;
	state: PartState;
	// how it stands, in a few words
	said: string;
	// a part that failed which the build got past: a later part was done, handed to a person or is building now
	past: boolean;
	// what came of a failure the build got past, in words: `then passed` when the part itself ran again and passed (a setup run again), else `then went on`; null for any other part
	then: string | null;
	// the part building now: when its step began, from status, as the ledger has no line for its running Session yet
	since?: string;
	// the Merged part: the pull request, and when it merged
	merged?: MergedPull;
	// a Review part: its rounds, the fixes between them and how it ended
	review?: ReviewModel;
	// a Step that goes round (it has an `until`): its rounds, as the Logbook and the status file say them, up to its limit
	steps?: StepModel;
	// a Review the run building now has not reached yet, or a Step that goes round, drawn dashed with the rounds it may run
	ahead?: true;
	// a second line under how it stands: the draft pull request of a Review handed back counts the issues Still open
	also?: string;
}

// The parts with the merge drawn last, where the Code host says the Feature's pull request merged: the build ended there, not at a hand-back the merge settled.
export function withMerge(parts: readonly Part[], merged: MergedPull | null): Part[] {
	if (merged === null || parts.length === 0) return [...parts];
	return [
		// the merge settled what the hand-back left: neither the Review handed back nor its draft is the person's move any more, so the Review says only that it was handed back (`reviewSaid`) and the draft that it opened
		...parts.map((p): Part => {
			if (p.state !== 'handed' || (p.kind !== 'pull' && p.kind !== 'review')) return p;
			if (p.kind === 'review') return { ...p, state: 'neutral' };
			const settled: Part = { ...p, state: 'done', said: 'opened' };
			delete settled.also;
			return settled;
		}),
		{
			key: 'merged',
			kind: 'merged',
			name: PART_NAME.merged,
			items: [],
			visits: 1,
			state: 'done',
			said: 'pull request merged',
			past: false,
			then: null,
			merged
		}
	];
}

// The steps of the check's own rounds, which name a Ticket when they check one
const CHECKING: readonly Building['step'][] = ['quick', 'fix', 'rerun'];

// The live build's step, as the part it works in; `review` for the Review of the run building now, reading a round or running a fix. A Quick, fix or re-run round on no Ticket is the check of the work the build is in (`current`, the part it last logged): a Review fix's (src/review-round.ts hands its check to the fix rounds with no Ticket), a Feedback round's or a Step's after all Tickets.
function liveKey(doing: Building, current: string | null): string {
	if (doing.ticket !== null && ['build', 'quick', 'rerun', 'fix', 'proof'].includes(doing.step)) {
		return `ticket:${doing.ticket}`;
	}
	if (doing.ticket === null && CHECKING.includes(doing.step)) return current ?? 'start';
	const own: Readonly<Record<string, string>> = {
		review: 'review',
		reviewRound: 'review',
		pullChecks: 'pullChecks',
		conflicts: 'conflicts',
		feedback: 'feedback',
		preflight: 'preflight'
	};
	// a Step's round is the part of the Step it runs, by its name where the status file gives it
	if (doing.step === 'step')
		return doing.stepName === undefined ? 'step:?' : `step:${doing.stepName}`;
	return own[doing.step] ?? html`step:${doing.step}`;
}

const PART_NAME = {
	start: 'Start',
	preflight: 'Preflight',
	review: 'Review',
	pull: 'Draft pull request',
	feedback: 'Feedback round',
	pullChecks: 'Pull-check fix',
	conflicts: 'Conflict fix',
	merged: 'Merged'
} as const satisfies Readonly<Record<Exclude<PartKind, 'ticket' | 'step'>, string>>;

function partOfKey(key: string): { kind: PartKind; name: string } {
	if (key.startsWith('ticket:')) return { kind: 'ticket', name: `Ticket #${key.slice(7)}` };
	// a Step whose name is not known yet: its rounds ran, its verdict has not come
	if (key === 'step:?') return { kind: 'step', name: 'Step' };
	if (key.startsWith('step:')) return { kind: 'step', name: key.slice(5) };
	// the Review of a later run (`reviewKey`)
	if (key.startsWith('review:')) return { kind: 'review', name: PART_NAME.review };
	const kind = Object.keys(PART_NAME).find(
		(k): k is keyof typeof PART_NAME => Object.hasOwn(PART_NAME, k) && k === key
	);
	// every key entryKey gives is a part's; one it does not know reads as a Step of that name
	return kind === undefined ? { kind: 'step', name: key } : { kind, name: PART_NAME[kind] };
}

// The parts of a build before its Review, while the build works in which the map draws the Review ahead
const BEFORE_REVIEW_PARTS: readonly PartKind[] = ['start', 'preflight', 'ticket', 'step'];

// The key of the Review part of the Feature's `run`th run, counted by its `buildStarted` entries: `review` for the first (and for a Logbook with none), `review:<run>` for each later one, so a later run's Review is a part of its own and never adds rounds to an earlier one's.
const reviewKey = (run: number) => (run <= 1 ? 'review' : `review:${String(run)}`);

// Which part a decision is about; null for one that belongs where the build already is, as a Signal or a pause. `review` is the Review of the run the entry is in (`reviewKey`).
function entryKey(e: LogbookEntry, current: string | null): string | null {
	switch (e.kind) {
		case 'setup':
			// a setup run again for a red check belongs to the Ticket whose check it was
			return e.again === undefined || e.ticket === undefined ? 'start' : `ticket:${e.ticket}`;
		case 'buildStarted':
		case 'baseMerge':
		case 'catchUp':
		case 'madeBySource':
		case 'standingGo':
		case 'skipped':
		case 'goMoved':
			return 'start';
		case 'preflight':
			return 'preflight';
		case 'ticketStarted':
		case 'ticketBuilt':
		case 'take':
		case 'picked':
		case 'thrownAway':
		case 'quickRed':
		case 'checkRed':
		case 'flaky':
		case 'baseRun':
		case 'proof':
		case 'fixStopped':
			return e.ticket === undefined ? null : `ticket:${e.ticket}`;
		case 'stepVerdict':
		case 'stepRound':
			return `step:${e.step}`;
		case 'review':
		case 'reviewSkipped':
			return 'review';
		case 'reviewRound':
			return 'review';
		case 'pullOpened':
			return 'pull';
		case 'feedbackRound':
			return 'feedback';
		case 'pullFix':
			return 'pullChecks';
		case 'conflictFix':
			return 'conflicts';
		case 'handed':
			return e.ticket === undefined ? current : `ticket:${e.ticket}`;
		default:
			return null;
	}
}

// Which part a Session works in: a Ticket's build, Quick round, fix round or judge of its Takes, else by its kind. A Review round is a fix inside the Review (`review`, the run's own: `reviewKey`); a Quick or fix round on no Ticket checks the work of the part the build is in, as `liveKey` reads it: a Review fix's inside the Review, and a Pull-check fix's, a Conflict fix's, a Feedback round's or a Step's in that part, never the Review the run had before; a build on no Ticket is in the part before it; a Step round belongs to the Step its verdict names after it, so it takes a part of its own until then.
function sessionKey(
	s: LoggedSession,
	current: string | null,
	// the Step the build was in ended with its verdict: a Step round after it is another Step's
	stepEnded: boolean
): string {
	if (s.ticket !== null && (s.kind === 'build' || s.kind === 'judge' || resumes(s.kind))) {
		return `ticket:${s.ticket}`;
	}
	switch (s.kind) {
		case 'quick':
		case 'fix':
			return current ?? 'start';
		case 'step':
			return current?.startsWith('step') === true && !stepEnded ? current : 'step:?';
		case 'reviewRound':
			return 'review';
		case 'build':
		case 'retro':
		case 'survey':
		case 'explore':
			return current ?? 'start';
		default:
			return s.kind;
	}
}

// How a decision leaves its part, if it says; null for one that does not.
export function standingOf(e: LogbookEntry): { state: PartState; said: string } | null {
	switch (e.kind) {
		case 'buildStarted':
			return { state: 'neutral', said: 'started' };
		case 'setup':
			return e.ok ? null : { state: 'failed', said: 'setup failed' };
		case 'ticketStarted':
			return { state: 'neutral', said: 'started' };
		case 'ticketBuilt':
			return { state: 'done', said: 'built' };
		case 'quickRed':
			return {
				state: 'neutral',
				said: html`quick check red, Quick round ${e.round} of ${e.rounds}`
			};
		case 'checkRed':
			return {
				state: 'neutral',
				said: html`check red, fix round ${e.round} of ${e.rounds}`
			};
		case 'flaky':
			return { state: 'neutral', said: 'check flaky, green on re-run' };
		case 'baseRun':
			return {
				state: 'neutral',
				said: e.verdicts.some((v) => v.on === 'feature')
					? 'check red, base run'
					: 'check red on the base too'
			};
		case 'fixStopped':
			return { state: 'neutral', said: html`fix rounds ended: ${e.cause}` };
		case 'thrownAway':
			return { state: 'failed', said: 'thrown away' };
		case 'stepVerdict':
			return e.verdict === 'done'
				? { state: 'done', said: 'done' }
				: { state: 'failed', said: e.verdict === 'unmet' ? 'condition unmet' : 'not done' };
		case 'preflight':
			return e.answer === null
				? { state: 'neutral', said: 'no answer' }
				: { state: 'done', said: html`answered ${e.answer}` };
		case 'review':
			if (e.verdict === null) return { state: 'failed', said: 'did not finish' };
			return e.verdict === 'approve'
				? { state: 'done', said: 'approved' }
				: { state: 'neutral', said: 'asked for changes' };
		// a fix inside the Review, which the next round reads: it settles nothing by itself
		case 'reviewRound':
			if (e.end === 'fixed') return { state: 'neutral', said: html`fix ${e.round} done` };
			return e.end === 'thrownAway'
				? { state: 'failed', said: html`fix ${e.round} thrown away` }
				: { state: 'neutral', said: html`fix ${e.round} ${e.end}` };
		case 'pullOpened':
			return { state: 'done', said: e.created ? 'opened' : 'updated' };
		case 'feedbackRound':
			if (e.end === 'answered') return { state: 'done', said: 'answered' };
			return e.end === 'thrownAway'
				? { state: 'failed', said: 'thrown away' }
				: { state: 'neutral', said: e.end };
		case 'pullFix':
		case 'conflictFix':
			if (e.end === 'pushed') return { state: 'done', said: 'pushed' };
			if (e.end === 'gaveUp' || e.end === 'faulted') {
				return { state: 'failed', said: e.end === 'gaveUp' ? 'gave up' : 'could not push' };
			}
			return { state: 'neutral', said: e.end === 'diverged' ? 'set aside' : e.end };
		case 'handed':
			return { state: 'handed', said: 'with a person' };
		case 'stopped':
			return { state: 'handed', said: 'stopped by a person' };
		case 'fault':
			return { state: 'failed', said: 'stopped by a fault' };
		case 'paused':
			return { state: 'neutral', said: 'paused' };
		default:
			return null;
	}
}

// A hand-back is the Review's when it was for its Review: its Cause says so, or it recorded what the Review left, or its reason is one `handReview` gives.
const forReview = (e: Extract<LogbookEntry, { kind: 'handed' }>) =>
	e.cause === 'review' ||
	handedForReview(e.why, e.open === undefined && e.rounds === undefined ? null : e);

// How a Review of axes leaves the Review part: approved only when every axis that ran approved.
function reviewStanding(pass: ReviewPass): { state: PartState; said: string } {
	switch (reviewOutcome(pass)) {
		case 'approved':
			return { state: 'done', said: 'approved' };
		case 'changes':
			return { state: 'neutral', said: 'asked for changes' };
		case 'paused':
			return { state: 'neutral', said: 'paused' };
		case 'unfinished':
			return { state: 'failed', said: 'did not finish' };
	}
}

// The parts of a build, in the order the build first reached each, with the live build's part last when the Logbook has none for it yet. Each run that reviewed has a Review part of its own, placed where that run first reached it (after its Feedback round, when it had one), holding its model (`reviewOf`); `fixRounds` is the limit of a run whose Logbook records none.
export function partsOf(book: LogbookView, live: Building | null, fixRounds?: number): Part[] {
	const parts = new Map<string, Part>();
	let current: string | null = null;
	// the run the Logbook is in, by its `buildStarted` entries
	let run = 0;
	// the Step the build was in ended with its verdict, so a Step round now is another Step's
	let stepEnded = false;
	// the round limit of each Step that goes round, as the Workflow of the latest build names it, and its Steps in order (`buildStarted`)
	const limits = new Map<string, number>();
	let stepList: readonly { name: string; point: string; rounds?: number | undefined }[] = [];
	// each run's hand-back for its Review, by its Review part: it comes after the draft opens, so it is in another part
	const handedBack = new Map<string, Extract<LogbookEntry, { kind: 'handed' }>>();
	// the Review limit each run recorded (`review.fixRounds` on its `buildStarted`), by its Review part; a run from before builds recorded it has none
	const recorded = new Map<string, number>();
	// `review` is the Review of the run the Logbook is in
	const ofRun = (key: string) => (key === 'review' ? reviewKey(run) : key);
	// where in the Logbook each part last took its standing
	const settled = new Map<string, number>();
	const into = (key: string, item: LogbookItem, at: number) => {
		let part = parts.get(key);
		if (part === undefined) {
			part = {
				key,
				...partOfKey(key),
				items: [],
				visits: 1,
				state: 'neutral',
				said: '',
				past: false,
				then: null
			};
			parts.set(key, part);
		} else if (current !== key) {
			part.visits += 1;
		}
		part.items.push({ item, at });
		current = key;
	};
	for (const [at, item] of book.items.entries()) {
		if (item.kind === 'session') {
			into(ofRun(sessionKey(item.session, current, stepEnded)), item, at);
			if (item.session.kind === 'step') stepEnded = false;
			continue;
		}
		// a Review of axes is one item of the Review part, whose standing it sets
		if (item.kind === 'review') {
			const key = reviewKey(run);
			into(key, item, at);
			const part = parts.get(key);
			if (part !== undefined) Object.assign(part, reviewStanding(item.review));
			continue;
		}
		const e = item.entry;
		// a new run: its Review, if it reviews, is a part of its own
		if (e.kind === 'buildStarted') {
			run += 1;
			if (e.reviewFixRounds !== undefined) recorded.set(reviewKey(run), e.reviewFixRounds);
			stepList = e.steps ?? [];
			for (const s of stepList) if (s.rounds !== undefined) limits.set(s.name, s.rounds);
		}
		let key = entryKey(e, current);
		if (key !== null) key = ofRun(key);
		// a Step's verdict, or the end of one of its rounds, names the part its rounds ran in before it; a Step that ran before, after another Ticket, goes on in its part
		if ((e.kind === 'stepVerdict' || e.kind === 'stepRound') && current === 'step:?') {
			const pending = parts.get('step:?');
			if (pending !== undefined) {
				parts.delete('step:?');
				const named = `step:${e.step}`;
				const before = parts.get(named);
				if (before === undefined) parts.set(named, { ...pending, key: named, name: e.step });
				else {
					before.items.push(...pending.items);
					before.visits += 1;
				}
				current = named;
				const was = settled.get('step:?');
				if (was !== undefined) settled.set(named, was);
			}
		}
		key ??= current ?? 'start';
		into(key, item, at);
		if (e.kind === 'stepVerdict') stepEnded = true;
		const standing = standingOf(e);
		const part = parts.get(key);
		if (standing !== null && part !== undefined) {
			part.state = standing.state;
			part.said = standing.said;
			settled.set(key, at);
		}
		const review = parts.get(reviewKey(run));
		// the run's hand-back for its Review ends the run's Review
		if (e.kind === 'handed' && e.ticket === undefined && review !== undefined && forReview(e))
			handedBack.set(review.key, e);
		// a Feature handed back for its Review: the Review that asked for changes says how many Open issues it left, where the Feedback round before it stays answered
		const left = e.kind === 'handed' ? (e.open?.length ?? 0) : 0;
		if (
			left > 0 &&
			review !== undefined &&
			(review.said === 'asked for changes' || key === review.key)
		) {
			review.said = `changes: ${String(left)} Open issue${left === 1 ? '' : 's'}`;
		}
	}
	for (const part of parts.values()) {
		if (part.said !== '') continue;
		// a part with Sessions only, as a build before the Logbook kept decisions: its last Session's outcome
		const last = [...part.items].reverse().find((i) => i.item.kind === 'session')?.item;
		part.said = last?.kind === 'session' ? last.session.outcome : '';
	}
	// the part the build works in now, by the part it last logged
	const liveIn = live === null ? null : ofRun(liveKey(live, current));
	// the build is before the run's Review while it works in a part that comes before it: the start, Preflight, a Ticket or a Step. A Quick, fix or re-run round on no Ticket is the check of the part it is in (`liveKey`), so a Feedback round's, a Pull-check fix's or a Review fix's check is never before the Review, even in a later run that has not reviewed yet
	const beforeReview = liveIn !== null && BEFORE_REVIEW_PARTS.includes(partOfKey(liveIn).kind);
	if (live !== null && liveIn !== null) {
		const key = liveIn;
		// the earlier rounds of the Step running now, which wait for its verdict to be named, are its part
		const pending = parts.get('step:?');
		if (
			key !== 'step:?' &&
			key.startsWith('step:') &&
			current === 'step:?' &&
			pending !== undefined
		) {
			parts.delete('step:?');
			const named = parts.get(key);
			if (named === undefined) parts.set(key, { ...pending, key, ...partOfKey(key) });
			else {
				named.items.push(...pending.items);
				named.visits += 1;
			}
			current = key;
		}
		const part = parts.get(key) ?? {
			key,
			...partOfKey(key),
			items: [],
			visits: 1,
			state: 'live' as const,
			said: '',
			past: false,
			then: null
		};
		part.state = 'live';
		part.said = 'building now';
		part.since = live.startedAt;
		parts.set(key, part);
		settled.set(key, Infinity);
	}
	// the Steps of the build now, in the order it runs them, with the most rounds each that goes round may run: the status file's, else the latest build's in the Logbook
	const workflowSteps = live?.workflow?.steps ?? stepList;
	for (const s of workflowSteps) if (s.rounds !== undefined) limits.set(s.name, s.rounds);
	// a Step that goes round the build has not reached yet is drawn dashed, with the rounds it may run, before the Review it comes ahead of
	if (live !== null && beforeReview) {
		const order = [
			...workflowSteps.filter((s) => s.point === 'afterEachTicket'),
			...workflowSteps.filter((s) => s.point === 'afterAllTickets')
		];
		const now = live.step === 'step' ? order.findIndex((s) => s.name === live.stepName) : -1;
		for (const [i, s] of order.entries()) {
			const key = `step:${s.name}`;
			if (s.rounds === undefined || i <= now || parts.has(key) || key === liveIn) continue;
			parts.set(key, {
				key,
				...partOfKey(key),
				items: [],
				visits: 1,
				state: 'neutral',
				said: `up to ${String(s.rounds)} ${s.rounds === 1 ? 'round' : 'rounds'}`,
				past: false,
				then: null,
				ahead: true
			});
		}
	}
	// a Step that goes round is its rounds, up to its limit; a Step that runs once stays a box
	for (const part of parts.values()) {
		if (part.kind !== 'step' || part.ahead === true || part.key === 'step:?') continue;
		const model = stepOf(
			part.items.map(({ item }) => item),
			{ limit: limits.get(part.name), live: liveIn === part.key ? live : null }
		);
		if (model !== null) part.steps = model;
	}
	// the run building now is before its Review: the Review it will reach is drawn ahead, dashed, with the rounds it may run
	const own = reviewKey(run);
	// its limit is what the run recorded, else factory.json's now
	const aheadRounds = recorded.get(own) ?? fixRounds;
	if (live !== null && aheadRounds !== undefined && !parts.has(own) && beforeReview) {
		parts.set(own, {
			key: own,
			kind: 'review',
			name: PART_NAME.review,
			items: [],
			visits: 1,
			state: 'neutral',
			said: `up to ${String(aheadRounds + 1)} ${aheadRounds === 0 ? 'round' : 'rounds'}`,
			past: false,
			then: null,
			ahead: true
		});
	}
	for (const part of parts.values()) {
		if (part.kind !== 'review') continue;
		const saw = recorded.get(part.key);
		part.review = reviewOf(
			part.items.map(({ item }) => item),
			{
				handed: handedBack.get(part.key) ?? null,
				live: liveIn === part.key ? live : null,
				...(saw === undefined ? {} : { recorded: saw }),
				// factory.json's limit stands in only for the run building now: a finished run's is what it recorded, or not known
				...(fixRounds === undefined || live === null || part.key !== own ? {} : { fixRounds })
			}
		);
		if (part.review.end.kind === 'approved' && part.ahead !== true) part.state = 'done';
	}
	// the last run's Review handed back (its rounds ran out, a fix failed, or it left a person's issues), with nothing building since, is the person's move: it and its draft pull request, which counts the issues Still open on it. Only the last run's own: a later run that failed or paused before its Review ended elsewhere, and the earlier run's hand-back is no longer what the person is asked
	const ownReview = parts.get(own);
	const lastReview = ownReview?.ahead === true ? undefined : ownReview;
	const draft = parts.get('pull');
	const ended = lastReview?.review?.end;
	if (lastReview !== undefined && ended?.kind === 'handedBack' && live === null) {
		lastReview.state = 'handed';
	}
	if (draft !== undefined && ended?.kind === 'handedBack' && live === null) {
		const open = ended.person.length + ended.rest.length;
		draft.state = 'handed';
		draft.said = 'opened: your move';
		if (open > 0) draft.also = `${String(open)} ${open === 1 ? 'issue' : 'issues'} Still open`;
	}
	const all = [...parts.values()];
	for (const part of all) {
		if (part.state !== 'failed') continue;
		const failedAt = settled.get(part.key) ?? -1;
		part.past = all.some(
			(other) =>
				other !== part &&
				['done', 'handed', 'live'].includes(other.state) &&
				(settled.get(other.key) ?? -1) > failedAt
		);
		if (!part.past) continue;
		// the Logbook shows the part ran again and passed only for a setup that failed and then passed
		const passed = part.items.some(
			({ item, at }) =>
				at > failedAt && item.kind === 'decision' && item.entry.kind === 'setup' && item.entry.ok
		);
		part.then = passed ? 'then passed' : 'then went on';
	}
	return all;
}

// The Sessions of a part, a Review's axes' too.
const sessionsIn = (part: Part) => sessionsOfItems(part.items.map(({ item }) => item));

// What a part went through, a Review of axes counting as one: its Sessions and its Reviews, not its decisions.
const roundsIn = (part: Part) => part.items.filter(({ item }) => item.kind !== 'decision').length;

const costOf = (sessions: readonly LoggedSession[]) =>
	sessions.reduce((sum, s) => sum + s.costUsd, 0);

const timeOf = (sessions: readonly LoggedSession[]) =>
	sessions.reduce((sum, s) => sum + (s.durationMs ?? 0), 0);

const sessionsWord = (count: number) => (count === 1 ? html`1 Session` : html`${count} Sessions`);

// How a part stands in words: a failure the build got past also says what came of it.
const saidText = (part: Part) => (part.then === null ? part.said : `${part.said}, ${part.then}`);

// A part that ran no Session, such as Start or the draft pull request: it has no Session figures to show, so it says so once instead of a zero of each.
const idle = (part: Part, sessions: readonly LoggedSession[]) =>
	part.state !== 'live' && sessions.length === 0;

// A part's Sessions, cost and time, as its panel and its row say them. The part building now also has its running Session, which the ledger has no line for until it ends: it counts as running, its time ticks from when its step began, and its cost waits for its end, so no zero stands for it.
function sessionsText(part: Part, sessions: readonly LoggedSession[]): string {
	if (part.state !== 'live') return String(sessions.length);
	return sessions.length === 0 ? html`1 running` : html`${sessions.length} done, 1 running`;
}

function costText(part: Part, sessions: readonly LoggedSession[]): string {
	if (part.state !== 'live') return dollars(costOf(sessions));
	return sessions.length === 0
		? 'known when it ends'
		: `${dollars(costOf(sessions))}, more when it ends`;
}

// `none` is what a part with no time in Sessions says.
function timeHtml(part: Part, sessions: readonly LoggedSession[], none: string): Html {
	const time = timeOf(sessions);
	const done = escape(time === 0 ? none : elapsed(time));
	if (part.state !== 'live' || part.since === undefined) return done;
	const running = html`<time data-since="${escape(part.since)}"></time> running`;
	return sessions.length === 0 ? running : html`${escape(elapsed(time))} done, ${running}`;
}

// The map box's last line: its Sessions and their cost, or that its Session is running. A Review says its cost so far while it runs.
function noteText(part: Part, sessions: readonly LoggedSession[]): string {
	if (part.ahead === true) return 'not run yet';
	const cost = dollars(costOf(sessions));
	if (part.state === 'live') {
		if (sessions.length === 0) return 'Session running';
		return part.kind === 'review'
			? `${cost} so far, 1 running`
			: `${String(sessions.length)} done, 1 running`;
	}
	return sessions.length === 0 ? 'no Session' : `${sessionsWord(sessions.length)} · ${cost}`;
}

// The words of a part's box, each line measured to fit it: its name in two lines at most, how it stands (with what came of a failure the build got past, and its second line), and its Sessions.
function boxText(part: Part, width: number) {
	const inner = width - PAD * 2;
	const who = (text: string, cls: 'wm-who' | 'wm-who wm-then' | 'wm-who wm-also') =>
		wrapLines(text, SMALL, inner - MARK_W, 2, true).map((line) => ({ cls, line }));
	return {
		names: wrapLines(part.name, NAME, inner, 2, true),
		who: [
			...who(part.then === null ? part.said : `${part.said},`, 'wm-who'),
			...(part.then === null ? [] : who(part.then, 'wm-who wm-then')),
			...(part.also === undefined ? [] : who(part.also, 'wm-who wm-also'))
		],
		note: fitLine(noteText(part, sessionsIn(part)), SMALL, inner)
	};
}

// How many text lines a part's box holds.
const boxLines = (part: Part) => {
	const { names, who } = boxText(part, BOX_W);
	return names.length + who.length + 1;
};

// The rounds a part went round, as its loop says them: a Ticket's Quick rounds, fix rounds and Proof round, a Review's rounds, another part's Sessions past its first, or else its visits. The fix rounds after a Proof round are logged under it, and its own line says `proof round`.
function roundsText(part: Part): string | null {
	const sessions = sessionsIn(part);
	if (part.kind === 'ticket') {
		const count = (
			kind: LoggedSession['kind'],
			word: string,
			own = (_s: LoggedSession) => true
		) => {
			const n = sessions.filter((s) => s.kind === kind && own(s)).length;
			return n === 0 ? [] : [`${String(n)} ${word}${n === 1 ? '' : 's'}`];
		};
		const rounds = [
			...count('quick', 'Quick round'),
			...count('fix', 'fix round'),
			...count('proof', 'Proof round', (s) => s.outcome.startsWith('proof round'))
		];
		if (rounds.length > 0) return rounds.join(', ');
	} else if (part.review !== undefined) {
		// a Review's rounds are its passes, its fixes inside them
		const read = part.review.rounds.length;
		if (read > 1) return html`${read} rounds`;
	} else if (roundsIn(part) > 1) {
		return html`${roundsIn(part)} rounds`;
	}
	return part.visits > 1 ? html`×${part.visits} visits` : null;
}

// A part's mark, centred on (cx, cy): a filled disc for done, a half-filled ring for building, a disc with a bang for handed to a person, a ring with a cross for failed, a small dot for anything else. Each a shape of its own, so no hue alone tells them apart. The part in flight on the map `turns` its half (`liveMark`).
export function stateMark(state: PartState, cx: number, cy: number, turns = false): Html {
	const c = html`cx="${n(cx)}" cy="${n(cy)}"`;
	switch (state) {
		case 'done':
			return html`<circle class="lb-done" ${c} r="5"/>`;
		case 'live':
			return liveMark(cx, cy, turns);
		case 'handed':
			return joinHtml([
				html`<circle class="lb-handed" ${c} r="5.5"/>`,
				html`<path class="lb-bang" d="M${n(cx)} ${n(cy - 3)}V${n(cy + 0.5)}M${n(cx)} ${n(cy + 2.2)}V${n(cy + 2.8)}"/>`
			]);
		case 'failed':
			return joinHtml([
				html`<circle class="lb-failed" ${c} r="4.5"/>`,
				html`<path class="lb-cross" d="M${n(cx - 2)} ${n(cy - 2)}L${n(cx + 2)} ${n(cy + 2)}M${n(cx + 2)} ${n(cy - 2)}L${n(cx - 2)} ${n(cy + 2)}"/>`
			]);
		default:
			return html`<circle class="lb-neutral" ${c} r="3"/>`;
	}
}

// A mark on its own, for a line of text: a small SVG of the one shape.
export const stateIcon = (state: PartState) =>
	html`<svg class="wf-mark" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true" focusable="false">${stateMark(state, 7, 7)}</svg>`;

// The map's drawing, in viewBox units: the parts left to right, a loop over a part that went round again in one Session, the Review's rounds as columns. Its text is 13px for a name and 12px for the rest.
const BOX_W = 150;
const GAP = 32;
const PAD = 10;
const LINE = 16;
const NAME = 13;
const SMALL = 12;
// the most Tickets a folded box lists one by one
const FOLD_ROWS = 6;
const FOLD_MAX_W = 220;
// the pitch of a folded Ticket's row, which is its link's height: 24px, the least a target of the map may be
const FOLD_ROW = 24;
const LOOP_Y = 30;
// the boxes' top: under the loops' band, or at the top when no part went round again
const LOOPS_TOP = 46;
const BARE_TOP = 4;
const MARK_W = 16;
// how far outside its box the ring of the part in flight runs
const RUN_GAP = 4;

// How a part stands, as its class: a failure the build got past also says so, which quiets it.
const stateClass = (part: Part) => html`lb-is-${part.state}${part.past ? ' lb-past' : ''}`;

// The id of a part's detail on the page.
const partId = (at: number) => html`part-${at + 1}`;

// The group a part's box is drawn in, its link to its detail, and the ring of the part in flight: a solid ring just outside its box, which stands still (the part's turning Building mark says it works).
function boxGroup(
	part: Part,
	cls: '' | 'lb-review' | 'lb-ahead',
	x: number,
	top: number,
	size: { readonly width: number; readonly height: number },
	id: Html,
	inner: Html,
	// what is drawn over the box and outside its link: a Review's rounds and fixes, each a button of its own
	over: Html = html``
): Html {
	const group = html` class="${stateClass(part)}${part.state === 'live' ? ' lb-now' : ''}${cls === '' ? '' : html` ${cls}`}"`;
	const run =
		part.state === 'live'
			? html`<rect class="wm-run" x="${n(x - RUN_GAP + 0.5)}" y="${n(top - RUN_GAP + 0.5)}" width="${n(size.width + RUN_GAP * 2 - 1)}" height="${n(size.height + RUN_GAP * 2 - 1)}" rx="9"/>`
			: html``;
	return html`<g${group}><a href="#${id}" data-box="${id}"><title>${escape(part.name)}</title>${run}${inner}</a>${over}</g>`;
}

// Where a Review part's rounds and fixes open: its panels take ids by the part's key (`review-round-1` for the first run's Review, `review-2-round-1` for the second's), and a closed one gives the page back to the part's own panel.
const reviewIdsOf = (part: Part, id: Html): ReviewIds => ({
	prefix: part.key.replace(':', '-'),
	part: id
});

// A part's box: its name, its mark and how it stands, and its Sessions. A Review the build has not reached yet is dashed.
function partBox(part: Part, x: number, top: number, height: number, id: Html): Html {
	const { names, who, note } = boxText(part, BOX_W);
	const lines = [
		...names.map((line) => ({ cls: 'wm-name' as const, line })),
		...who,
		{ cls: 'wm-note' as const, line: note }
	];
	const base = (i: number) => top + PAD + 12 + i * LINE;
	const spans = joinHtml(
		lines.map(({ cls, line }, i) => {
			const space = i < lines.length - 1 ? ' ' : '';
			const left = cls.startsWith('wm-who') ? x + PAD + MARK_W : x + PAD;
			return html`<tspan class="${cls}" x="${n(left)}" y="${n(base(i))}">${escape(line)}${space}</tspan>`;
		})
	);
	return boxGroup(
		part,
		part.ahead === true ? 'lb-ahead' : '',
		x,
		top,
		{ width: BOX_W, height },
		id,
		joinHtml([
			html`<rect class="wm-box" x="${n(x + 0.5)}" y="${n(top + 0.5)}" width="${n(BOX_W - 1)}" height="${n(height - 1)}" rx="6"/>`,
			stateMark(part.state, x + PAD + 5, base(names.length) - 4, part.state === 'live'),
			html`<text>${spans}</text>`
		])
	);
}

// What a Review part's header says now: the round it reads or the fix that runs, approved in which round, or handed back and why, with the person's move.
export function reviewSaid(part: Part): string {
	const model = part.review;
	if (model === undefined) return saidText(part);
	const of = model.limit === null ? null : model.limit + 1;
	const last = model.rounds.at(-1);
	const round = (r: number) =>
		of === null ? `round ${String(r)}` : `round ${String(r)} of ${String(of)}`;
	const fixLast = fixLastOf(model);
	// the person's move only where it still is: the last Review handed back with nothing building since (`partsOf` makes it `handed`); a Review of an earlier run, handed back and then built again, says only that it was handed back
	const yours = part.state === 'handed' ? 'Handed back: your move' : 'Handed back';
	const { end } = model;
	switch (end.kind) {
		case 'inFlight':
			if (fixLast?.state === 'running') return `fix ${String(fixLast.fix)} running`;
			return `reading ${round(last?.round ?? 1)}`;
		case 'approved':
			return last === undefined ? 'approved' : `approved in round ${String(last.round)}`;
		case 'handedBack': {
			if (end.why === 'fixFailed') {
				const failed = model.fixes.at(-1);
				const why = (failed?.why ?? '').trim().replace(/[\s.]+$/, '');
				return `${yours}. Fix ${String(failed?.fix ?? 1)} failed${why === '' ? '' : `: ${why}`}.`;
			}
			if (end.why === 'stopped') return `${yours}. Stopped by a person.`;
			// the person's move leads, as the First Line Says What You Must Do Rule has it; the reason follows
			const at = round(last?.round ?? 1).replace(/^r/, 'R');
			return end.why === 'person'
				? `${yours}. ${at} left issues for you.`
				: `${yours}. ${at} asked again.`;
		}
		case 'unsettled':
			switch (end.why) {
				case 'advisory':
					return 'asked for changes, with no Review rounds';
				case 'paused':
					return 'paused';
				case 'fault':
					return 'stopped by a fault';
				case 'unknown':
					return saidText(part);
			}
	}
}

// A Review that has run a round is drawn as one part with a column per round; any other part, a Review not reached yet among them, as a box.
const drawnAsRounds = (part: Part): part is Part & { review: ReviewModel } =>
	part.review !== undefined && part.ahead !== true && part.review.rounds.length > 0;

// A Step that goes round and has run is drawn as columns too, one per round; a Step not yet run, or one that runs once, is a box.
const drawnAsSteps = (part: Part): part is Part & { steps: StepModel } =>
	part.steps !== undefined && part.ahead !== true && part.steps.rounds.length > 0;

// How a part stands in words where the table and its detail say it: a Review or a Step that goes round as its header says it.
function partSaid(part: Part): string {
	if (drawnAsRounds(part)) return reviewSaid(part);
	if (drawnAsSteps(part)) return stepSaid(part.steps) ?? saidText(part);
	return saidText(part);
}

// The Tickets fold into one stacked box once every one is built and the build has gone on past them: they are at its first Ticket's place, and nothing building or failed hides in it.
function foldOf(parts: readonly Part[]): number[] {
	const tickets = parts.flatMap((p, i) => (p.kind === 'ticket' ? [i] : []));
	const lastTicket = tickets.at(-1);
	if (tickets.length < 2 || lastTicket === undefined) return [];
	const built = tickets.every((i) => parts[i]?.state === 'done');
	const onward = parts.slice(lastTicket + 1).some((p) => p.kind !== 'ticket');
	return built && onward ? tickets : [];
}

// The built Tickets folded: a stacked box that says how many are built, then a line for each Ticket (its mark, its number and the rounds it took), each a link to its own detail.
function foldBox(parts: readonly Part[], folded: readonly number[]) {
	const shown = folded.slice(0, FOLD_ROWS);
	const rowText = (part: Part) => {
		const rounds = roundsText(part);
		const id = part.name.replace(/^Ticket /, '');
		return rounds === null || rounds.startsWith('×') ? id : `${id} took ${rounds}`;
	};
	const rows = shown.flatMap((i) => {
		const part = parts[i];
		return part === undefined ? [] : [{ at: i, part, text: rowText(part) }];
	});
	const head = `${String(folded.length)} of ${String(folded.length)} built`;
	const width = Math.ceil(
		Math.min(
			FOLD_MAX_W,
			Math.max(
				BOX_W,
				PAD * 2 + MARK_W + textWidth(head, SMALL, true),
				...rows.map((r) => PAD * 2 + MARK_W + textWidth(r.text, SMALL))
			)
		)
	);
	const more = folded.length - shown.length;
	// each Ticket's row is a link 24px tall (WCAG 2.5.8), the header's two lines are the map's usual pitch
	const height = PAD * 2 + 2 * LINE + rows.length * FOLD_ROW - 4 + (more > 0 ? LINE : 0);
	const draw = (x: number, top: number): Html => {
		const head2 = (i: number) => top + PAD + 12 + i * LINE;
		const base = (i: number) => (i < 2 ? head2(i) : head2(2) + 4 + (i - 2) * FOLD_ROW);
		const inner = width - PAD * 2 - MARK_W;
		return joinHtml([
			html`<g class="lb-is-done lb-fold">`,
			html`<rect class="wm-stack" x="${n(x + 6.5)}" y="${n(top + 6.5)}" width="${n(width - 1)}" height="${n(height - 1)}" rx="6"/>`,
			html`<rect class="wm-stack" x="${n(x + 3.5)}" y="${n(top + 3.5)}" width="${n(width - 1)}" height="${n(height - 1)}" rx="6"/>`,
			html`<rect class="wm-box" x="${n(x + 0.5)}" y="${n(top + 0.5)}" width="${n(width - 1)}" height="${n(height - 1)}" rx="6"/>`,
			html`<text class="wm-name" x="${n(x + PAD)}" y="${n(base(0))}">Tickets</text>`,
			stateMark('done', x + PAD + 5, base(1) - 4),
			html`<text class="wm-who" x="${n(x + PAD + MARK_W)}" y="${n(base(1))}">${escape(head)}</text>`,
			joinHtml(
				rows.map(({ at, part, text }, i) => {
					const id = partId(at);
					return html`<a href="#${id}" data-box="${id}"><title>${escape(part.name)}</title><rect class="wm-hit" x="${n(x + 4)}" y="${n(base(i + 2) - 16)}" width="${n(width - 8)}" height="${FOLD_ROW}" rx="3"/><circle class="lb-done" cx="${n(x + PAD + 5)}" cy="${n(base(i + 2) - 4)}" r="3.5"/><text class="wm-tk" x="${n(x + PAD + MARK_W)}" y="${n(base(i + 2))}">${escape(fitLine(text, SMALL, inner))}</text></a>`;
				})
			),
			more > 0
				? html`<text class="wm-note" x="${n(x + PAD + MARK_W)}" y="${n(base(rows.length + 1) + 18)}">${escape(`and ${String(more)} more`)}</text>`
				: html``,
			html`</g>`
		]);
	};
	return { width, height, draw };
}

// One thing the map draws left to right: a part's box, a Review with its rounds, or the folded Tickets
interface Placed {
	readonly width: number;
	readonly height: number;
	readonly draw: (x: number, top: number) => Html;
	// the words of a loop over it: a part that went round again inside one Session
	readonly loop: string | null;
}

function mapSvg(parts: readonly Part[]): Html {
	const folded = foldOf(parts);
	const boxes = parts.filter(
		(p, i) => !drawnAsRounds(p) && !drawnAsSteps(p) && !folded.includes(i)
	);
	const boxH = PAD * 2 + Math.max(4, ...boxes.map(boxLines)) * LINE;
	const placed: Placed[] = [];
	for (const [i, part] of parts.entries()) {
		if (folded.includes(i)) {
			if (i === folded[0]) placed.push({ ...foldBox(parts, folded), loop: null });
			continue;
		}
		const id = partId(i);
		if (drawnAsRounds(part)) {
			const drawn = reviewDrawing(
				part.review,
				{
					said: reviewSaid(part),
					note: noteText(part, sessionsIn(part)),
					mark: (cx, cy) => stateMark(part.state, cx, cy, part.state === 'live')
				},
				reviewIdsOf(part, id)
			);
			placed.push({
				width: drawn.width,
				height: drawn.height,
				draw: (x, top) =>
					boxGroup(
						part,
						'lb-review',
						x,
						top,
						drawn,
						id,
						drawn.body(x, top),
						drawn.controls(x, top)
					),
				loop: null
			});
			continue;
		}
		if (drawnAsSteps(part)) {
			const drawn = stepDrawing(part.steps, {
				name: part.name,
				said: partSaid(part),
				note: noteText(part, sessionsIn(part)),
				mark: (cx, cy) => stateMark(part.state, cx, cy, part.state === 'live')
			});
			placed.push({
				width: drawn.width,
				height: drawn.height,
				draw: (x, top) => boxGroup(part, '', x, top, drawn, id, drawn.body(x, top)),
				loop: null
			});
			continue;
		}
		placed.push({
			width: BOX_W,
			height: boxH,
			draw: (x, top) => partBox(part, x, top, boxH, id),
			// a loop of Sessions (the Review's fixes, a Step's rounds) is drawn as columns, never an arc
			loop: part.kind === 'review' || part.steps !== undefined ? null : roundsText(part)
		});
	}
	const looped = placed.some((p) => p.loop !== null);
	const top = looped ? LOOPS_TOP : BARE_TOP;
	const mid = top + boxH / 2;
	const xs: number[] = [];
	let at = 0;
	for (const p of placed) {
		xs.push(at);
		at += p.width + GAP;
	}
	const flows: Html[] = [];
	for (let i = 1; i < placed.length; i += 1)
		flows.push(arrowSvg((xs[i - 1] ?? 0) + (placed[i - 1]?.width ?? 0), xs[i] ?? 0, mid));
	const loops = placed.flatMap((p, i) => {
		const x = xs[i] ?? 0;
		return p.loop === null
			? []
			: [
					loopSvg({
						start: x + p.width - 28,
						end: x + 28,
						top,
						y: LOOP_Y,
						text: p.loop,
						off: false
					})
				];
	});
	const width = (xs.at(-1) ?? 0) + (placed.at(-1)?.width ?? 0) + 8;
	const total = top + Math.max(...placed.map((p) => p.height)) + 8;
	return joinHtml([
		html`<svg class="wm-svg" role="group" aria-label="The parts of the build" viewBox="0 0 ${n(width)} ${n(total)}" width="${n(width)}" height="${n(total)}" focusable="false">`,
		joinHtml(flows),
		joinHtml(loops),
		joinHtml(placed.map((p, i) => p.draw(xs[i] ?? 0, top))),
		html`</svg>`
	]);
}

// The parts as a table, a row per part, for a narrow page or a reader who wants it in rows.
function tableHtml(parts: readonly Part[]): Html {
	const rows = joinHtml(
		parts.map((p, i) => {
			const sessions = sessionsIn(p);
			return joinHtml([
				html`<tr class="${stateClass(p)}"><td><a href="#${partId(i)}" data-box="${partId(i)}">${escape(p.name)}</a></td>`,
				html`<td>${stateIcon(p.state)} ${escape(partSaid(p))}</td>`,
				idle(p, sessions)
					? html`<td>none</td><td></td><td></td>`
					: html`<td>${escape(sessionsText(p, sessions))}</td><td>${escape(costText(p, sessions))}</td><td>${timeHtml(p, sessions, '')}</td>`,
				html`<td>${escape(roundsText(p) ?? '')}</td></tr>`
			]);
		})
	);
	return joinHtml([
		html`<div class="scroll wf-table lb-table"><table><thead><tr><th>Part</th><th>State</th><th>Sessions</th><th>Cost</th><th>Time</th><th>Rounds</th></tr></thead>`,
		html`<tbody>${rows}</tbody></table></div>`
	]);
}

// What the page draws a part's entries with: the Logbook's own lines, keyed apart from the full list so a fold keeps its own state.
export type EntriesHtml = (items: Part['items'], key: string) => Html;

function partPanel(part: Part, at: number, entries: EntriesHtml): Html {
	const sessions = sessionsIn(part);
	const field = (label: Html, value: Html) => html`<div><dt>${label}</dt><dd>${value}</dd></div>`;
	const rounds = roundsText(part);
	const list =
		part.merged !== undefined
			? html`<p class="empty">The pull request merged ${stampHtml(part.merged.at)}.</p>`
			: part.ahead === true
				? part.kind === 'step'
					? html`<p class="empty">The Step has not run yet. It goes round again while items are left, ${escape(part.said)}.</p>`
					: html`<p class="empty">The Review has not run yet. It reads the Feature once every Ticket is built, ${escape(part.said)}.</p>`
				: part.items.length === 0
					? html`<p class="empty">The Logbook has nothing for this part yet: its Session is running.</p>`
					: html`<ol class="book" aria-label="Entries of ${escape(part.name)}">${entries(part.items, html`m${at}`)}</ol>`;
	return joinHtml([
		html`<section class="wf-box" id="${partId(at)}" aria-label="${escape(part.name)}" hidden>`,
		html`<h3>${escape(part.name)}</h3>`,
		html`<p class="wf-box-who">${stateIcon(part.state)}${escape(partSaid(part))}</p>`,
		html`<dl class="wf-facts">`,
		idle(part, sessions)
			? joinHtml([
					field(html`Sessions`, html`none, so no cost`),
					rounds === null ? html`` : field(html`Rounds`, escape(rounds))
				])
			: joinHtml([
					field(html`Sessions`, escape(sessionsText(part, sessions))),
					field(html`Cost`, escape(costText(part, sessions))),
					field(html`Time in Sessions`, timeHtml(part, sessions, 'none')),
					field(html`Rounds`, escape(rounds ?? '1'))
				]),
		html`</dl>`,
		list,
		html`</section>`
	]);
}

// How the map names itself to a reader of a screen: by the part in flight, where one is.
function mapLabel(parts: readonly Part[]): Html {
	const live = parts.find((p) => p.state === 'live');
	return live === undefined
		? html`The map of the build, scrolls sideways`
		: html`The map of the build, in flight: ${escape(live.name)}, ${escape(partSaid(live))}. Scrolls sideways`;
}

// The parts as a stacked list for a phone, in the order the build ran: each part an `h3` with its mark and how it stands, a Review's rounds and fixes as rows under its own. The stylesheet shows it in place of the map below 760 px. The part in flight is ringed, a Review's round or fix in flight and no more.
function stackHtml(parts: readonly Part[]): Html {
	const items = parts.map((p, i) => {
		const id = partId(i);
		const rounds = drawnAsRounds(p)
			? reviewStack(p.review, reviewIdsOf(p, id))
			: drawnAsSteps(p)
				? stepStack(p.steps)
				: html``;
		// the part is ringed unless one of its rounds is, which is the one in flight
		const here =
			p.state === 'live' &&
			!drawnAsRounds(p) &&
			!(drawnAsSteps(p) && p.steps.rounds.some((r) => r.state === 'running'));
		return html`<li class="lb-sp ${stateClass(p)}"><h3><a href="#${id}" data-box="${id}"${here ? html` class="lb-here" aria-current="step"` : html``}>${stateIcon(p.state)}<span class="lb-sn">${escape(p.name)}</span> <span class="lb-sw">${escape(partSaid(p))}</span></a></h3>${rounds}</li>`;
	});
	return html`<ol class="lb-stack" aria-label="The parts of the build, in order">${joinHtml(items)}</ol>`;
}

// The panels of each Review's rounds and fixes, hidden until one opens; they sit with the parts' own, so the same script shows one.
function reviewPanelsOf(parts: readonly Part[], from?: View): Html {
	return joinHtml(
		parts.map((p, i) =>
			drawnAsRounds(p) ? reviewPanels(p.review, reviewIdsOf(p, partId(i)), from) : html``
		)
	);
}

// The run card: the map of the build's parts, the same as a list for a phone, the table of the same, and each part's entries, every one hidden until a person picks its part (src/browser/map.ts). `from` is the view the page is in, which the links to a Session keep.
export function runCard(parts: readonly Part[], entries: EntriesHtml, from?: View): Html {
	if (parts.length === 0) return html``;
	return joinHtml([
		html`<section class="wf-card wf-loop" aria-labelledby="run" data-view="map">`,
		viewSwitchHead(html`run`, html`The build`, html`the build`),
		mapRegion(mapSvg(parts), mapLabel(parts)),
		stackHtml(parts),
		tableHtml(parts),
		html`<div class="wf-boxes"><p class="lb-pick">Pick a part to read its entries.</p>${joinHtml(parts.map((p, i) => partPanel(p, i, entries)))}${reviewPanelsOf(parts, from)}</div>`,
		html`</section>`
	]);
}

// How each end of a Build draws on the standing line: the mark of the part it is nearest to.
const ENDED_MARK: Readonly<Record<Exclude<BuildState, 'queued' | 'building'>, PartState>> = {
	draftOpened: 'done',
	handedBack: 'handed',
	failed: 'failed',
	stopped: 'handed',
	paused: 'neutral'
};

// Where the build stands, as a line under the page's heading (what it says is one span, so its words and code flow as a sentence in the line's flex row): building now (led by its Tickets' ring when it has any), or how the Feature's latest Build ended, by the fold's states and the Fleet's words (`latest`, which the Fleet shows too): Draft opened, Handed back, Failed, Stopped or Paused, each with its reason. A Build handed back ends with `answer`, the Answer link the Board's card gives it. A Stranded Feature (`stranded`, the text its Board card says, as HTML) stands as waiting on the person.
export function standingLine(
	parts: readonly Part[],
	latest: LatestBuild | null,
	liveText: Html | null,
	ring: Html | '' = '',
	answer: Html | '' = '',
	stranded: Html | '' = '',
	// what the Build recorded when it handed the Feature back for its Review; the banner lists its Open issues under the headline
	handed: HandedReview | null = null,
	// the Give the Go button and the place its result shows, of a page that can write; left out, the choice is only words
	go: GoAction = {},
	// the draft pull request as the Code host read it live: whether it conflicts with its base, and its head commit; null where the page has no read of it
	draft: DraftRead | null = null
): Html {
	if (liveText !== null) {
		return html`<p class="lb-standing lb-is-live">${ring === '' ? stateIcon('live') : ring}<strong>Building now</strong> <span>${liveText}</span></p>`;
	}
	// a run that took the Feature ended without an outcome: it waits on the person, whatever its last decision says
	if (stranded !== '' && parts.length > 0)
		return html`<p class="lb-standing lb-is-handed">${stateIcon('handed')}<strong>Waiting on you</strong> <span>${stranded}</span></p>`;
	if (latest === null || parts.length === 0) return html``;
	const { state } = latest;
	if (state === 'building') return html``;
	const mark = ENDED_MARK[state];
	let said = withCode(latest.reason ?? '');
	if (state === 'draftOpened') {
		const url = latest.pullUrl;
		said =
			url !== null && /^https:\/\//.test(url)
				? html`<a class="act ext" href="${escape(url)}" target="_blank" rel="noopener noreferrer" data-place="pull">Open pull request<span class="sr"> (opens in a new tab)</span></a>`
				: html`Draft pull request opened`;
	}
	// a hand-back that asks more than one move lists them all, numbered, with the Go after them, and so does a lone Tripwire, whose step holds Keep this change and Undo it (docs/adr/0066)
	const steps = state === 'handedBack' ? (latest.handBackSteps ?? []) : [];
	const loneTripwire =
		steps.length === 1 && steps[0] !== undefined && stepFiles(steps[0]).length > 0;
	if (steps.length > 1 || loneTripwire)
		return stepsBanner(steps, latest.pullUrl, handed, go, draft);
	// a Build handed back carries the Answer its Board card gives, so the fix is on the Logbook too
	const act = state === 'handedBack' ? answer : '';
	const headline = html`${stateIcon(mark)}<strong>${escape(BUILD_STATE_WORDS[state])}</strong>${said === '' ? '' : html` <span>${said}</span>`}${act}`;
	// any other hand-back (a question, a note, a person's push) keeps the one line
	if (state !== 'handedBack' || !handedForReview(latest.reason, handed))
		return html`<p class="lb-standing lb-is-${mark}">${headline}</p>`;
	const open = handed?.open ?? [];
	// a hand-back for its Review says what the person must do, not the Answer the Board card gives: the reply belongs on the pull request, which each issue and the move link
	const task = reviewTask(open, go, handed?.feedback);
	const head =
		task === null
			? html`${stateIcon(mark)}<strong>${escape(BUILD_STATE_WORDS[state])}</strong>${said === '' ? '' : html` <span>${said}</span>`}`
			: html`${stateIcon(mark)}<span class="lb-state">${escape(BUILD_STATE_WORDS[state])}</span> <strong class="lb-task">${escape(task)}</strong>`;
	// the banner, in the order the person reads it: the headline, which says what the person must do; one Muted line of facts; the Open issues, a person's first and open, each with its Choices and where to reply, a Session's folded, and whether the branch moved since; and last the person's move, as numbered steps. A hand-back from before Open issues were recorded has the headline and the move
	return html`<div class="lb-standing lb-has-open lb-is-${mark}"><h2 class="lb-head">${head}</h2>${factsLine(handed?.rounds, handed?.reviewUsd, latest.pullUrl)}${issuesHtml(open, latest.pullUrl, go)}${open.length === 0 ? '' : staleLine(handed?.head, draft)}${moveHtml(open, latest.pullUrl, go, draft, handed?.feedback)}</div>`;
}

// The questions the page knows a person picked on: the replies it sent, and the picks read back from the Code host
const pickedOf = (go: GoAction) => new Set([...(go.sent?.keys() ?? []), ...(go.picked ?? [])]);

// What holds or frees the Go here: a page that neither posts a pick nor reads one back holds none for a Review, and one that takes no call holds none for a Tripwire
const settledOf = (go: GoAction): Settled => ({
	picked: go.post === undefined && go.picked === undefined ? null : pickedOf(go),
	called: go.tripwire === undefined ? null : new Set(go.calls?.keys())
});

// Where the page knows a step stands: `done`, a Review step whose every person's issue has a pick, sent from the page or read back from the Code host, or a Tripwire step whose every file the person kept; `asked`, a Tripwire step whose every file has the person's call and one of them is to undo, which the next build does before anything else; else `todo`, as the page cannot tell any other step done until the next build.
export function stepState(
	step: HandBackStep,
	open: readonly OpenIssue[],
	go: GoAction
): 'todo' | 'asked' | 'done' {
	if (step.cause === 'tripwire') {
		const calls = stepFiles(step).map((f) => go.calls?.get(f)?.call);
		if (calls.length === 0 || calls.includes(undefined)) return 'todo';
		return calls.every((c) => c === 'keep') ? 'done' : 'asked';
	}
	if (step.cause !== 'review') return 'todo';
	const person = personsOf(step, open);
	const picked = pickedOf(go);
	return person.length > 0 &&
		person.every((i) => i.question !== undefined && picked.has(i.question))
		? 'done'
		: 'todo';
}

// How a step stands, in the words its row says it
const STEP_STANDING = { done: 'Done', asked: 'Undo on the next build' } as const;

// The banner of a hand-back that asks more than one move, or a lone Tripwire (docs/adr/0066): its headline counts the steps still to do ("Waiting on you: 2 steps, then the Go"), then one Muted line of facts, then the steps, numbered in the order they are done, each opening where it is acted on, the first still to do opened; then Give the Go, last, held with its reason while a step before it is open.
function stepsBanner(
	steps: readonly HandBackStep[],
	pullUrl: string | null,
	handed: HandedReview | null,
	go: GoAction,
	draft: DraftRead | null
): Html {
	const open = handed?.open ?? [];
	const states = steps.map((s) => stepState(s, open, go));
	const left = states.filter((s) => s === 'todo').length;
	const task =
		left === 0
			? 'Ready for the Go'
			: `Waiting on you: ${left === 1 ? '1 step' : `${String(left)} steps`}, then the Go`;
	const head = html`${stateIcon(ENDED_MARK.handedBack)}<span class="lb-state">${escape(BUILD_STATE_WORDS.handedBack)}</span> <strong class="lb-task">${escape(task)}</strong>`;
	const first = states.indexOf('todo');
	const rows = steps.map((s, i) => {
		const body = stepBody(s, open, pullUrl, go, handed, draft);
		const state = states[i] ?? 'todo';
		const standing = state === 'todo' ? causeWords(s.cause).label : STEP_STANDING[state];
		return html`<li data-step="${state}" data-cause="${s.cause}"><details name="lb-hsteps" data-key="${escape(`lb-hstep-${String(i + 1)}`)}"${i === first ? html` open` : html``}><summary><span class="lb-ix" aria-hidden="true"><span>${i + 1}</span>${CHECK_SVG}</span><span class="lb-q">${withCode(stepName(s, open))}</span><span class="lb-st">${escape(standing)}</span></summary><div class="lb-row">${body}</div></details></li>`;
	});
	return html`<div class="lb-standing lb-has-open lb-has-steps lb-is-${ENDED_MARK.handedBack}"><h2 class="lb-head">${head}</h2>${factsLine(handed?.rounds, handed?.reviewUsd, pullUrl)}<ol class="lb-list lb-hsteps" aria-label="Your steps, in order">${joinHtml(rows)}</ol>${goAfterSteps(steps, open, go)}</div>`;
}

// Where a step is acted on, as its row opens to: a Review's Open issues for the person, each with its Choices and where to reply, and whether the branch moved since; each file a Tripwire guards, linked to its change on the pull request; else what its Cause asks.
function stepBody(
	step: HandBackStep,
	open: readonly OpenIssue[],
	pullUrl: string | null,
	go: GoAction,
	handed: HandedReview | null,
	draft: DraftRead | null
): Html {
	if (step.cause === 'review') {
		const issues = stepIssues(step, open);
		if (issues.length > 0)
			return html`${issuesHtml(issues, pullUrl, go)}${staleLine(handed?.head, draft)}`;
	}
	if (step.cause === 'tripwire') {
		const files = stepFiles(step);
		const link = (file: string) => {
			const href = pullUrl === null ? null : fileDiffHref(pullUrl, file);
			return href === null
				? html`<code>${escape(file)}</code>`
				: html`<a class="ext" href="${escape(href)}" target="_blank" rel="noopener noreferrer" data-place="pull">See the change to <code>${escape(file)}</code><span class="sr"> (opens in a new tab)</span></a>`;
		};
		const list =
			files.length === 0
				? html``
				: html`<ul class="lb-files" aria-label="Guarded files">${joinHtml(files.map((f) => html`<li>${link(f)}${callHtml(f, go)}</li>`))}</ul>`;
		const how =
			go.tripwire === undefined
				? html`<p class="lb-reply">Undo the change on the branch if you do not want it, or name the file in the Feature, which lifts its Tripwire.</p>`
				: html`<p class="lb-reply">Keep the change if you want it: its Tripwire stays lifted while the file stays as it is. Undo it, and the next build puts the file back as the base has it, as a commit of its own, before anything else. Naming the file in the Feature or a Ticket lifts it too.</p><p class="lb-said" role="status" data-call-said></p>`;
		return html`<p class="lb-note">The branch changes ${files.length === 1 ? 'a guarded file' : 'guarded files'} that neither the Feature nor any of its Tickets names.</p>${list}${how}`;
	}
	// a wait on Blocking Features has no question to answer, so it says why it waits
	const said = step.blocking === undefined ? causeWords(step.cause).move : stepWhy(step, open);
	return html`<p class="lb-reply">${withCode(said)}</p>`;
}

// A guarded file's call, under its link: what the person called on it, by whom, and Keep this change and Undo it where the page posts calls, the one they pressed marked pressed. Either can be pressed again to change the call, as the latest one holds.
export function callHtml(file: string, go: GoAction): Html {
	const made = go.calls?.get(file);
	const said =
		made === undefined
			? html``
			: made.call === 'keep'
				? html`<p class="lb-note">Kept by ${escape(made.by)}: no Tripwire for it while the file stays as it is.</p>`
				: html`<p class="lb-note">Undo asked by ${escape(made.by)}: the next build puts it back as the base has it.</p>`;
	if (go.tripwire === undefined) return said;
	const button = (call: TripwireCall, words: string) =>
		html`<button type="button" class="fact" data-tripwire-call="${call}" data-file="${escape(file)}" data-post="${escape(go.tripwire ?? '')}" aria-pressed="${made?.call === call ? 'true' : 'false'}" aria-label="${escape(`${words}: ${file}`)}">${escape(words)}</button>`;
	return html`<div class="lb-calls" role="group" aria-label="${escape(`Your call on ${file}`)}">${button('keep', 'Keep this change')} ${button('undo', 'Undo it')}</div>${said}`;
}

// The latest call a person made on each file of the hand-back the page shows, from the Feature's Logbook entries (oldest first): those after its last `buildStarted`, as a call made before the build that handed it back was settled by that build. A fix after the draft that hands the Feature back again starts no build: the file it names has changed since a Keep, so that Keep is over, while an Undo still waits for the next build.
export function callsOf(entries: readonly LogbookEntry[]): ReadonlyMap<string, CallMade> {
	const calls = new Map<string, CallMade>();
	for (const e of entries) {
		if (e.kind === 'buildStarted') calls.clear();
		else if (e.kind === 'handed' && e.ticket === undefined) {
			for (const [file, made] of calls) if (made.call === 'keep') calls.delete(file);
		} else if (e.kind === 'tripwireCall') calls.set(e.file, { call: e.call, by: e.by, at: e.at });
	}
	return calls;
}

// Give the Go, after the steps: held, with why in words, while a step before it is open; else as a lone hand-back's last step gives it, its button, that the Go is on already, or its name linked to the Feature on the Tracker.
function goAfterSteps(
	steps: readonly HandBackStep[],
	open: readonly OpenIssue[],
	go: GoAction
): Html {
	const { button = '', result = '', on = false, tracker } = go;
	const label = 'Give the Go';
	const waits = goWaitsFor(steps, open, settledOf(go));
	const item = (name: Html, line: string) =>
		html`<li><span class="lb-step">${name}</span><span class="lb-line">${escape(line)}</span></li>`;
	const step =
		waits !== null
			? item(
					heldGoHtml(waits),
					'The Go comes after the steps above: a build before them goes without your answer.'
				)
			: on
				? item(
						html`<strong>${escape(label)}</strong> <small class="lb-given">on</small>`,
						'The Go is on already: the next run builds it again.'
					)
				: item(
						button !== ''
							? button
							: tracker !== undefined && /^https:\/\//.test(tracker.url)
								? html`<a class="ext lb-to" href="${escape(tracker.url)}" target="_blank" rel="noopener noreferrer" data-place="tracker">${escape(`${label} on ${tracker.name}`)}<span class="sr"> (opens in a new tab)</span></a>`
								: html`<strong>${escape(label)}</strong>`,
						'A new build takes the Feature on from the steps above.'
					);
	return html`<section class="lb-move" aria-labelledby="lb-move"><h3 class="lb-label" id="lb-move">Then the Go</h3><ul class="lb-steps lb-one" aria-label="Then the Go">${step}</ul>${result}</section>`;
}

// What a hand-back for its Review asks of the person, as the headline's bold clause says it: pick a Choice on (or settle) the Open issues that are theirs; else, every one a Session's, give the Go so one fixes them, or that the next build does where the Go is on; null with no Open issue recorded, so the headline keeps the Build's reason.
function reviewTask(
	open: readonly OpenIssue[],
	go: GoAction,
	feedback?: ReviewRounds
): string | null {
	const count = (n: number) => (n === 1 ? '1 Open issue' : `${String(n)} Open issues`);
	const person = open.filter((i) => i.fix === 'person');
	// every reply sent from the page: what is left is what moves the Feature on
	if (person.length > 0 && allSent(person, go))
		return replyIsEnough(person, go, feedback)
			? 'Replies sent: a Feedback round starts next'
			: go.on === true
				? 'Replies sent: the next build acts on them'
				: 'Replies sent: give the Go';
	if (person.length > 0) {
		// the headline counts down: an issue whose pick the page sent is no longer the person's to do
		const left = person.filter((i) => !sentFrom(i, go));
		const picks = left.filter(hasChoices).length;
		if (picks === left.length) return `Pick a Choice for ${count(left.length)}`;
		if (picks === 0)
			return left.length === 1
				? 'Settle 1 Open issue in its Review thread'
				: `Settle ${count(left.length)} in their Review threads`;
		// some to pick and some to answer in words: the headline counts each, so neither kind hides behind the other
		return `Settle ${count(left.length)}: ${String(picks)} to pick, ${String(left.length - picks)} to answer`;
	}
	if (open.length === 0) return null;
	return go.on === true
		? `The next build takes ${count(open.length)}: the Go is on`
		: `Give the Go so a Session fixes ${count(open.length)}`;
}

const hasChoices = (issue: OpenIssue) => issue.choices !== undefined && issue.choices.length > 0;

// Whether the reply alone moves the Feature on: a `--watch` run is on, the Go is not, and every person's issue has Choices, so each reply can pick one and a Feedback round starts by itself once each has its pick (GLOSSARY.md, Feedback round). An issue with no Choices has no pick to make, so its reply waits for a Go.
const replyIsEnough = (person: readonly OpenIssue[], go: GoAction, feedback?: ReviewRounds) =>
	go.watching === true &&
	go.on !== true &&
	person.length > 0 &&
	person.every(hasChoices) &&
	!atFeedbackLimit(feedback);

// The pull request has had every automatic Feedback round it may (`limits.feedbackRounds`), so picks start no round and only a Go acts on them
const atFeedbackLimit = (feedback?: ReviewRounds) =>
	feedback !== undefined && feedback.used >= feedback.limit;

// Each of the person's Open issues has a reply the page posted
// Whether the page sent the pick on this issue already
const sentFrom = (issue: OpenIssue, go: GoAction) =>
	go.post !== undefined && postable(issue) && go.sent?.has(issue.question) === true;
const allSent = (person: readonly OpenIssue[], go: GoAction) =>
	person.every((i) => sentFrom(i, go));
// The pull request of the Feature merged, as the Code host's read says (the Board's Merged Standing)
export interface MergedPull {
	readonly url: string;
	// when it merged
	readonly at: string;
}

// How a Feature's last build ended, as history under its merge
const ENDED_WORDS = {
	handedBack: 'was handed back',
	failed: 'failed',
	stopped: 'was stopped',
	paused: 'paused'
} as const satisfies Readonly<
	Record<Exclude<BuildState, 'queued' | 'building' | 'draftOpened'>, string>
>;

// The standing line of a Feature whose pull request merged: the merge leads, as the Board says it, and how the last build ended is history under it, with no choice left to make. A hand-back for its Review keeps its Open issues in a fold.
export function mergedLine(
	merged: MergedPull,
	latest: LatestBuild | null,
	handed: HandedReview | null = null
): Html {
	const link = /^https:\/\//.test(merged.url)
		? html` <a class="ext" href="${escape(merged.url)}" target="_blank" rel="noopener noreferrer">${escape(merged.url.replace(/^https:\/\//, ''))}</a>`
		: '';
	const head = html`<p class="lb-head">${stateIcon('done')}<strong>Merged</strong> <span>${stampHtml(merged.at)}${link}</span></p>`;
	const state = latest?.state;
	// a build that opened its draft, or one the page knows nothing of, left nothing to tell
	if (state === undefined || state === 'draftOpened' || state === 'building')
		return html`<div class="lb-standing lb-merged lb-is-done">${head}</div>`;
	const words = ENDED_WORDS[state];
	// the reason reads on inside the sentence: no stop of its own, and a lower-case start unless it opens with a name
	const told = (latest?.reason ?? '').trim().replace(/[\s.]+$/, '');
	const reason =
		told === ''
			? ''
			: html`: ${withCode(/^[A-Z][a-z]/.test(told) ? told.charAt(0).toLowerCase() + told.slice(1) : told)}`;
	const open =
		state === 'handedBack' && handedForReview(latest?.reason ?? null, handed)
			? (handed?.open ?? [])
			: [];
	const issues =
		open.length === 0
			? ''
			: html`<details class="lb-was"><summary>${open.length === 1 ? 'The Open issue' : html`The ${open.length} Open issues`} it left</summary>${openIssuesHtml(open)}</details>`;
	return html`<div class="lb-standing lb-merged lb-is-done">${head}<p class="lb-note">Before it merged, its last build ${words}${reason}.</p>${issues}</div>`;
}

// The person's move, under its heading, as numbered steps in the order they are done (DESIGN.md, The One Button Rule): reply to a person's Open issues, where any is open; merge the base in, where the draft conflicts with it; then give the Go, the one button where the page offers it, drawn quiet after a reply step, as a Go before the reply only raises the issue again. Where the reply alone moves the Feature on (`replyIsEnough`) the last step says so instead, with no button. Where the Go is on already the step says the next run takes it; where the page cannot write to the Tracker, its name links to the Feature there. The other ways to finish fold under "Other ways to finish it".
function moveHtml(
	open: readonly OpenIssue[],
	pullUrl: string | null,
	go: GoAction,
	draft: DraftRead | null,
	feedback?: ReviewRounds
): Html {
	const { button = '', result = '', on = false, tracker } = go;
	const person = open.filter((i) => i.fix === 'person');
	const pull = pullUrl !== null && /^https:\/\//.test(pullUrl) ? pullUrl : null;
	const step = (name: Html, line: Html | '', cls = '') =>
		html`<li${cls === '' ? html`` : html` class="${escape(cls)}"`}><span class="lb-step">${name}</span>${line === '' ? '' : html`<span class="lb-line">${line}</span>`}</li>`;
	const steps: Html[] = [];
	if (person.length > 0 && go.post !== undefined && person.some(postable)) {
		// the page posts the pick on some or all of them: say how many are sent, that every one needs its pick (the folded ones too), and where the rest are answered
		const forms = person.filter(postable);
		const sentCount = forms.filter((i) => go.sent?.has(i.question) === true).length;
		const others = person.length - forms.length;
		const done = sentCount === forms.length && others === 0;
		const name = done
			? person.length === 1
				? 'Your reply is sent'
				: 'Your replies are sent'
			: others > 0
				? `Settle each of the ${String(person.length)} above`
				: person.length === 1
					? 'Pick a Choice above and send it'
					: `Pick a Choice on each of the ${String(person.length)} above, then send`;
		const said = done
			? person.length === 1
				? 'Pick again and send to change it.'
				: 'Pick again on one and send to change it.'
			: [
					others > 0
						? `Send a pick on the ${forms.length === 1 ? 'one' : String(forms.length)} with Choices, and reply to ${others === 1 ? 'the other in its thread' : `the other ${String(others)} in their threads`}.`
						: '',
					`Send posts ${forms.length === 1 ? 'it' : 'every pick at once'} as your reply, through the account Nightjar signs in with.`,
					forms.length > 1 && sentCount > 0
						? `${String(sentCount)} of ${String(forms.length)} sent.`
						: ''
				]
					.filter((line) => line !== '')
					.join(' ');
		steps.push(step(html`<strong>${escape(name)}</strong>`, escape(said), done ? 'lb-sent' : ''));
	} else if (person.length > 0) {
		const placed = person.every((i) => i.replyUrl !== undefined || i.decision !== undefined);
		const name = escape(
			person.length === 1 ? 'Reply to your Open issue' : 'Reply to each of your Open issues'
		);
		steps.push(
			placed || pull === null
				? step(
						html`<strong>${name}</strong>`,
						escape(
							placed
								? 'Each one above says where to reply and what to write.'
								: 'Reply in its Review thread on the pull request.'
						)
					)
				: step(
						html`<a class="ext lb-to" href="${escape(pull)}" target="_blank" rel="noopener noreferrer" data-place="pull">${name}<span class="sr"> (opens the pull request in a new tab)</span></a>`,
						escape(
							person.every(hasChoices)
								? 'In each Review thread, start your reply with the letter of your Choice.'
								: 'Reply in each Review thread, in your own words.'
						)
					)
		);
	}
	if (draft?.conflict === true)
		steps.push(
			step(
				html`${factChip('conflict')} <strong>Merge the base branch into the branch</strong>`,
				escape(
					'The draft conflicts with its base branch, so it cannot merge as it is. Nightjar does not merge it in while the Feature waits on you.'
				)
			)
		);
	const label = 'Give the Go';
	if (replyIsEnough(person, go, feedback))
		steps.push(
			step(
				html`<strong>Nightjar takes it from there</strong>`,
				withCode(
					'The running `--watch` starts a Feedback round by itself once each of your Open issues has its pick: no Go needed.'
				)
			)
		);
	else if (on)
		steps.push(
			step(
				html`<strong>${escape(label)}</strong> <small class="lb-given">on</small>`,
				escape(
					person.length > 0
						? 'The Go is on already: the next run builds it again and acts on the replies in by then.'
						: 'The Go is on already: the next run builds it again.'
				)
			)
		);
	else {
		// a Go before each Choice has its pick builds without the person's answer (docs/adr/0066), so it is held here as in the drawer
		const waits = goWaitsFor([{ cause: 'review' }], open, settledOf(go));
		const name =
			waits !== null
				? heldGoHtml(waits)
				: button !== ''
					? button
					: tracker !== undefined && /^https:\/\//.test(tracker.url)
						? html`<a class="ext lb-to" href="${escape(tracker.url)}" target="_blank" rel="noopener noreferrer" data-place="tracker">${escape(`${label} on ${tracker.name}`)}<span class="sr"> (opens in a new tab)</span></a>`
						: html`<strong>${escape(label)}</strong>`;
		const line = reviewChoices(open).find((c) => c.id === 'giveGo')?.line ?? '';
		// at the limit a `--watch` run would start a round from the picks but for it, so the Go's line says why it is needed
		const limited =
			person.length > 0 && go.watching === true && atFeedbackLimit(feedback)
				? ` Its pull request has had its ${String(feedback?.limit ?? 0)} automatic Feedback rounds, so your picks start none by themselves.`
				: '';
		// every reply sent from the page: the Go is the move now, drawn as the one button
		const replied = allSent(person, go);
		steps.push(
			step(
				name,
				withCode(
					`${person.length === 0 ? line : replied ? goOnReplies(person.length) : GO_AFTER_REPLY}${limited}`
				),
				person.length > 0 && !replied && button !== '' ? 'lb-after' : ''
			)
		);
	}
	// a hand-back from before Open issues were recorded may hold a person's issue the page cannot see, so its fold keeps the reply too
	const rest = reviewChoices(open).filter(
		(c) => c.id === 'byHand' || c.id === 'accept' || (c.id === 'replyThenGo' && open.length === 0)
	);
	const more = html`<details class="lb-more" data-key="lb-ways"><summary>Other ways to finish it</summary><ul class="lb-choices" aria-label="Other ways to finish it">${joinHtml(rest.map(({ label: l, line }) => html`<li><strong>${escape(l)}</strong><span class="sr">: </span> <span>${withCode(line)}</span></li>`))}</ul></details>`;
	const list =
		steps.length === 1
			? html`<ul class="lb-steps lb-one" aria-label="Your move">${steps[0] ?? ''}</ul>`
			: html`<ol class="lb-steps" aria-label="Your move, in order">${joinHtml(steps)}</ol>`;
	return html`<section class="lb-move" aria-labelledby="lb-move"><h3 class="lb-label" id="lb-move">Your move</h3>${list}${more}${result}</section>`;
}

// The Logbook Article's section on a hand-back, which the facts line's "How this works" opens
const HOW_HREF = handbookHref(
	'logbook',
	slug('When a build hands a Feature back, and when it merges')
);

// One Muted line of facts under the headline: the draft pull request by its number, "Review rounds: 2 of 2", what this run's Review cost (a fact and no forecast), each left out where the hand-back recorded none, and How this works.
function factsLine(
	rounds: ReviewRounds | undefined,
	reviewUsd: number | undefined,
	pullUrl: string | null
): Html {
	const facts: Html[] = [];
	if (pullUrl !== null && /^https:\/\//.test(pullUrl)) {
		const number = /(\d+)\/?$/.exec(pullUrl)?.[1];
		facts.push(
			html`<a class="ext" href="${escape(pullUrl)}" target="_blank" rel="noopener noreferrer" data-place="pull">${escape(number === undefined ? 'Pull request' : `Pull request #${number}`)}<span class="sr"> (opens in a new tab)</span></a>`
		);
	}
	if (rounds !== undefined)
		facts.push(html`<span>Review rounds: ${rounds.used} of ${rounds.limit}</span>`);
	if (reviewUsd !== undefined)
		facts.push(html`<span>Review cost ${escape(dollars(reviewUsd))}</span>`);
	facts.push(html`<a href="${escape(HOW_HREF)}">How this works</a>`);
	return html`<p class="lb-facts">${joinHtml(facts)}</p>`;
}

// The Open issues by who clears them, each group in the Review's order: a person's first, under their heading, each with its Choices and where to reply, the first two open and the rest folded; a Session's folded, as Give the Go hands them to one.
function issuesHtml(open: readonly OpenIssue[], pullUrl: string | null, go: GoAction = {}): Html {
	const person = open.filter((i) => i.fix === 'person');
	const agent = open.filter((i) => i.fix === 'agent');
	const label = 'Open issues for you to settle';
	const yours =
		person.length === 0
			? ''
			: html`<section class="lb-issues" aria-labelledby="lb-yours"><h3 class="lb-label" id="lb-yours">For you to settle</h3>${yoursHtml(person, label, pullUrl, go)}</section>`;
	const count = `${String(agent.length)} ${agent.length === 1 ? 'Open issue' : 'Open issues'}`;
	const sessions =
		agent.length === 0
			? ''
			: html`<details class="lb-issues lb-more" data-key="lb-agent"><summary>${escape(person.length === 0 ? `What the Review still asks for: ${count}` : `And ${count} a Session can fix`)}</summary>${openIssuesHtml(agent, 'Open issues a Session can fix')}</details>`;
	return html`${yours}${sessions}`;
}

// What the Feature page's banner holds of Give the Go: its button where the Fleet offers it now, and where a press's result shows
export interface GoAction {
	readonly button?: Html | '';
	readonly result?: Html | '';
	// the Feature has the Go already, as the Fleet's last read of the Tracker says, so the page offers no button
	readonly on?: boolean;
	// a `--watch` run is on, so a Feedback round starts by itself once each person's issue has its pick
	readonly watching?: boolean;
	// where the page posts a person's pick on one of their Open issues (`/features/<id>/reply`, docs/adr/0054); left out, the page posts none and each issue links where to reply
	readonly post?: string;
	// the replies the page posted on the Open issues, by question (`.factory/replies.json`): each one's form says it was sent
	readonly sent?: ReadonlyMap<string, SentReply>;
	// the questions the Code host shows a pick on, as the page's last read of the pull request has them; left out, the page reads none
	readonly picked?: ReadonlySet<string>;
	// the Feature on the Tracker, where a page that cannot write to it says to give the Go
	readonly tracker?: { readonly url: string; readonly name: string };
	// where the page posts a person's call on a Tripwire, Keep this change or Undo it (`/features/<id>/tripwire`, docs/adr/0066); left out, the page posts none, and a Tripwire's step says how to lift it on the branch
	readonly tripwire?: string;
	// the calls the person made on the Tripwires of the hand-back the page shows, the latest of each file (`callsOf`): a kept file's step is done, and one to undo waits for the next build
	readonly calls?: ReadonlyMap<string, CallMade>;
}

// A person's call on a Tripwire's file, as the Feature page shows it: keep or undo, who made it and when
export interface CallMade {
	readonly call: TripwireCall;
	readonly by: string;
	readonly at: string;
}

// The words for who clears an Open issue, where its list does not group them (the merged fold).
const FIX_WORDS: Readonly<Record<OpenIssue['fix'], string>> = {
	agent: 'a Session should fix it',
	person: 'a person must settle it'
};

// Each Open issue, in the Review's order: its axis, its text, and its file and line where it has them, and who clears it where the list does not say.
function openIssuesHtml(
	open: readonly OpenIssue[],
	// the list's name; the banner's groups name who clears their issues, so only the merged fold, which keeps them in one list, says it of each
	label = 'Open issues',
	// the draft pull request, where a person's issue whose thread the hand-back did not record is replied to
	pullUrl: string | null = null
): Html {
	const grouped = label !== 'Open issues';
	const item = (issue: OpenIssue) => {
		const where =
			issue.path === undefined
				? ''
				: html` <code>${escape(issue.line === undefined ? issue.path : `${issue.path}:${String(issue.line)}`)}</code>`;
		const axis = issue.axis === undefined ? '' : html`<b>${escape(AXIS_NAMES[issue.axis])}</b> `;
		const who = grouped ? '' : html` <small>${escape(FIX_WORDS[issue.fix])}</small>`;
		const picks = grouped ? choicesOf(issue.choices) : '';
		const reply = grouped && issue.fix === 'person' ? replyLine(issue, pullUrl) : '';
		return html`<li>${axis}${escape(issue.text)}${where}${who}${picks}${reply}</li>`;
	};
	return html`<ul class="lb-open" aria-label="${escape(label)}">${joinHtml(open.map(item))}</ul>`;
}

// The person's Open issues as a checklist: each one a line of its own, numbered, with its question and where it stands (to pick, sent and what, or to answer in its thread), which opens to answer it; one open at a time (`name`), the first not yet answered open to start. Where the page posts picks, one Send button under the list posts every pick not yet sent (src/browser/reply.ts), and says what it sent.
function yoursHtml(
	person: readonly OpenIssue[],
	label: string,
	pullUrl: string | null,
	go: GoAction
): Html {
	const { post } = go;
	const formed = (i: OpenIssue): i is OpenIssue & { readonly question: string } =>
		post !== undefined && postable(i);
	// picked on the Code host rather than here
	const readBack = (i: OpenIssue) =>
		i.question !== undefined && go.picked?.has(i.question) === true;
	const stateOf = (i: OpenIssue) =>
		(formed(i) && go.sent?.has(i.question) === true) || readBack(i)
			? 'sent'
			: hasChoices(i)
				? 'todo'
				: 'words';
	const first =
		person.find((i) => stateOf(i) === 'todo') ?? person.find((i) => stateOf(i) === 'words');
	const row = (issue: OpenIssue, n: number) => {
		const state = stateOf(issue);
		const sent = formed(issue) ? go.sent?.get(issue.question) : undefined;
		const where =
			issue.path === undefined
				? ''
				: html`<code>${escape(issue.line === undefined ? issue.path : `${issue.path}:${String(issue.line)}`)}</code>`;
		const axis = issue.axis === undefined ? '' : html`<b>${escape(AXIS_NAMES[issue.axis])}</b> `;
		const standing =
			state === 'sent'
				? sent === undefined
					? 'Picked on the pull request'
					: `Sent: ${sent.said}`
				: state === 'words'
					? 'Reply in its thread'
					: formed(issue)
						? 'To pick'
						: `Reply with ${(issue.choices ?? []).map((c) => c.letter).join(' or ')}`;
		const body = formed(issue)
			? answerForm(issue, pullUrl, post ?? '', sent)
			: html`${choicesOf(issue.choices)}${replyLine(issue, pullUrl)}`;
		return html`<li data-state="${state}"><details name="lb-yours" data-key="${escape(`lb-yours-${String(n)}`)}"${issue === first ? html` open` : html``}><summary><span class="lb-ix" aria-hidden="true"><span>${escape(String(n))}</span>${CHECK_SVG}</span><span class="lb-q">${axis}${escape(issue.text)}</span><span class="lb-st" data-st>${escape(standing)}</span></summary><div class="lb-row">${where}${body}</div></details></li>`;
	};
	const forms = person.filter(formed);
	const sendAll =
		forms.length === 0
			? ''
			: html`<div class="lb-sendall"><button type="button" class="fact go" data-send-all disabled>Send replies</button> <span class="lb-said" role="status" data-said></span></div>`;
	return html`<ol class="lb-list" aria-label="${escape(label)}">${joinHtml(person.map((i, at) => row(i, at + 1)))}</ol>${sendAll}`;
}

// A check, drawn: the mark of an issue whose reply is sent
export const CHECK_SVG = html`<svg viewBox="0 0 12 12" width="12" height="12" focusable="false"><path d="M2.5 6.2 5 8.6l4.5-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

// A person's issue's Choices, each its letter, its label, "recommended" on the one the Review advises and what follows from it; nothing where the issue has none.
function choicesOf(choices: readonly OpenChoice[] | undefined): Html | '' {
	if (choices === undefined || choices.length === 0) return '';
	const item = (c: OpenChoice) =>
		html`<li><b>${escape(c.letter)}</b><span class="sr">:</span> ${escape(c.label.replace(/[\s.]+$/, ''))}${c.recommended ? html` <small class="lb-rec">recommended</small>` : html``}<span class="sr">.</span> <span>${escape(c.consequence)}</span></li>`;
	return html`<ol class="lb-picks" aria-label="Choices">${joinHtml(choices.map(item))}</ol>`;
}

// A person's issue the page can post a pick on: it has Choices, and the hand-back recorded the question the Code host names it by
const postable = (issue: OpenIssue): issue is OpenIssue & { readonly question: string } =>
	issue.fix === 'person' && hasChoices(issue) && issue.question !== undefined;

// A person's issue's Choices as a form the page posts (src/browser/reply.ts): one radio for each Choice, none picked, so the pick is the person's, or the one sent checked; a note, if they want one; and the link to write it on the Code host. The checklist's one Send button posts every form whose pick is not yet sent (`yoursHtml`).
function answerForm(
	issue: OpenIssue & { readonly question: string },
	pullUrl: string | null,
	post: string,
	// the reply the page posted on it already: its pick is checked, its note filled in, and the form says it was sent
	sent?: SentReply
): Html {
	const item = (c: OpenChoice) =>
		html`<li><label><input type="radio" name="pick" value="${escape(c.letter)}"${sent?.letter === c.letter ? html` checked data-was` : html``}> <b>${escape(c.letter)}</b><span class="sr">:</span> ${escape(c.label.replace(/[\s.]+$/, ''))}${c.recommended ? html` <small class="lb-rec">recommended</small>` : html``}<span class="sr">.</span> <span>${escape(c.consequence)}</span></label></li>`;
	return html`<form class="lb-answer" data-reply="${escape(`${post}?question=${encodeURIComponent(issue.question)}`)}"${sent === undefined ? html`` : html` data-sent="true"`}><fieldset><legend class="sr">Your Choice</legend><ol class="lb-picks">${joinHtml((issue.choices ?? []).map(item))}</ol></fieldset><label class="lb-note-field"><span>Note, if you want one</span><textarea name="note" rows="2" maxlength="2000" placeholder="Why, or what the next build should know"${sent === undefined ? html`` : html` data-was="${escape(sent.note)}"`}>${escape(sent?.note ?? '')}</textarea></label><p class="lb-via">${replyLine(issue, pullUrl, true)}</p></form>`;
}

// The Go's line once every reply is sent from the page
const goOnReplies = (n: number) =>
	`A new build acts on your ${n === 1 ? 'reply' : 'replies'}, then runs the Review again.`;

// Where and how a person replies to one of their Open issues: a Decision (an issue with no line) by commenting its number and a Choice's letter on the pull request, with the recommended pick to copy; one in a Review thread by replying there with the letter; one with no Choices in its own words. The link goes to its thread or Decision comment where the hand-back recorded it, else to the pull request.
function replyLine(issue: OpenIssue, pullUrl: string | null, inline = false): Html {
	const url = [issue.replyUrl, pullUrl].find(
		(u): u is string => u !== undefined && u !== null && /^https:\/\//.test(u)
	);
	const choices = issue.choices ?? [];
	const letters = (prefix: string) =>
		joinHtml(
			choices.map((c) => html`<code>${escape(`${prefix}${c.letter}`)}</code>`),
			html` or `
		);
	const to = (words: string) =>
		url === undefined
			? escape(words)
			: html`<a class="ext" href="${escape(url)}" target="_blank" rel="noopener noreferrer" data-place="pull">${escape(words)}<span class="sr"> (opens in a new tab)</span></a>`;
	// under the page's own form: only where to write it by hand
	if (inline)
		return html`<span>Or ${to(issue.decision === undefined ? 'reply in its thread' : 'comment on the pull request')} yourself.</span>`;
	if (issue.decision !== undefined && choices.length > 0) {
		const n = String(issue.decision);
		const pick = `${n}${(choices.find((c) => c.recommended) ?? choices[0])?.letter ?? 'A'}`;
		return html`<p class="lb-reply">${to('Comment on the pull request')} with ${letters(n)}<span class="sr">.</span> <button type="button" class="copy" data-copy="${escape(pick)}" data-copy-what="the reply" aria-label="${escape(`Copy ${pick}`)}">copy ${escape(pick)}</button></p>`;
	}
	const where = issue.replyUrl === undefined ? 'Reply in its Review thread' : 'Reply in its thread';
	return choices.length > 0
		? html`<p class="lb-reply">${to(where)}, starting with ${letters('')}<span class="sr">.</span></p>`
		: html`<p class="lb-reply">${to(where)}, in your own words<span class="sr">.</span></p>`;
}

// What the page's live read of the draft pull request tells the banner. `conflict` is set only where the Code host said the draft conflicts with its base; a Code host that cannot tell leaves it out, as it leaves out `head`.
export interface DraftRead {
	readonly conflict?: true;
	readonly head?: string;
}

// The branch moved since the Review the hand-back records: with no head recorded, or none read, nothing is known to have changed.
const staleLine = (recorded: string | undefined, draft: DraftRead | null): Html =>
	recorded !== undefined && draft?.head !== undefined && draft.head !== recorded
		? html`<p class="lb-note">The branch changed after this Review, so some of these Open issues may be fixed already: the next build's Review says which.</p>`
		: html``;

// What started each kind of Build, as the Details tab's list says it: what the person or the pull request did, where the Fleet names the kind of work (`KIND_WORDS`)
const STARTED_BY = {
	build: 'the Go',
	pullCheckFix: 'red Pull checks',
	conflictFix: 'a conflict with the base branch',
	feedbackRound: 'a request for changes'
} as const satisfies Readonly<Record<BuildKind, string>>;

// Each Build of the Feature, in the order they began: its place, which links to its entries, what started it, how it ended with its reason, and its cost. `builds` are the one fold's (`buildsIn`), so a Build ends here as it does on the Fleet. Nothing where no Build is known, as in a Logbook from before Builds were recorded.
export function buildsCard(builds: readonly FoldedBuild[]): Html {
	if (builds.length === 0) return html``;
	const row = (b: FoldedBuild, i: number) => {
		const place = `${ordinal(i + 1)} Build`;
		// the work in flight has no entry to go to before the Logbook records it
		const name =
			b.opener === null
				? html`<span class="lb-nth">${escape(place)}</span>`
				: html`<a class="lb-nth" href="#${buildAnchor(i + 1)}">${escape(place)}</a>`;
		const mark = b.state === 'building' ? 'live' : ENDED_MARK[b.state];
		const why = b.reason === null ? '' : html`: ${withCode(b.reason)}`;
		const cost = `${dollars(b.costUsd)}${b.state === 'building' ? ' so far' : ''}`;
		return html`<li>${name} <span>Started by ${STARTED_BY[b.kind]}</span> <span class="lb-end">${stateIcon(mark)}<span>${escape(BUILD_STATE_WORDS[b.state])}${why}</span></span> <span class="lb-usd">${escape(cost)}</span></li>`;
	};
	return html`<section class="wf-card" aria-labelledby="builds"><h2 id="builds">Builds</h2><ol class="lb-builds">${joinHtml(builds.map(row))}</ol></section>`;
}

// What the Feature is, under its Builds: how it started, its branch, the Workflow of its last build, its pull request, and what its Sessions cost, by kind. While the Feature builds (`building`), its running Session has no ledger line yet, so the total is of the Sessions done so far and the running one's cost waits for its end, as the page's heading says.
export function aboutCard(
	book: LogbookView,
	stamp: (at: string) => Html,
	building = false,
	// the Workflow's Steps and how each stands: now, while the Feature builds, else when its last build ended
	steps: Html | '' = '',
	// the open pull request's facts, worst first, as the Code host's last read has them: the same chips as the Table's
	pullFacts: Html | '' = ''
): Html {
	const sessions = sessionsOfItems(book.items);
	const decisions = book.items.flatMap((i) => (i.kind === 'decision' ? [i.entry] : []));
	const started = decisions.find((e) => e.kind === 'buildStarted');
	const pull = [...decisions].reverse().find((e) => e.kind === 'pullOpened');
	const field = (label: Html, value: Html, cls: '' | 'wf-wide' = '') =>
		html`<div${cls === '' ? html`` : html` class="${cls}"`}><dt>${label}</dt><dd>${value}</dd></div>`;
	const facts: Html[] = [];
	if (started?.kind === 'buildStarted') {
		facts.push(field(html`Started`, stamp(started.at)));
		facts.push(field(html`By`, started.by === 'go' ? html`the Go` : html`a request for changes`));
		facts.push(field(html`Branch`, html`<code>${escape(started.branch)}</code>`, 'wf-wide'));
		// the Workflow of the last build, whose Steps the card lists
		const last = decisions.findLast((e) => e.kind === 'buildStarted');
		const name = last?.kind === 'buildStarted' ? last.workflow : started.workflow;
		const workflow =
			name === null
				? html`<span class="wf-none">none</span>`
				: html`<a href="${WORKFLOWS_PATH}">${escape(name)}</a>`;
		facts.push(field(html`Workflow`, workflow));
	}
	if (pull?.kind === 'pullOpened' && /^https:\/\//.test(pull.url)) {
		facts.push(
			field(
				html`Pull request`,
				html`<a class="ext" href="${escape(pull.url)}" target="_blank" rel="noopener noreferrer">${escape(pull.url.replace(/^https:\/\//, ''))}</a>${pullFacts === '' ? html`` : html`<span class="pfs">${pullFacts}</span>`}`,
				'wf-wide'
			)
		);
	}
	// a Review of axes is counted once, as one Review
	const kinds = new Map<LoggedSession['kind'], { count: number; usd: number }>();
	for (const item of book.items) {
		if (item.kind === 'decision') continue;
		const kind = item.kind === 'session' ? item.session.kind : 'review';
		const usd = sessionsOfItems([item]).reduce((sum, s) => sum + s.costUsd, 0);
		const was = kinds.get(kind) ?? { count: 0, usd: 0 };
		kinds.set(kind, { count: was.count + 1, usd: was.usd + usd });
	}
	const rows = joinHtml(
		[...kinds.entries()].map(
			([kind, { count, usd }]) =>
				html`<tr><td>${escape(KIND_TEXT[kind])} <span>× ${count}</span></td><td>${escape(dollars(usd))}</td></tr>`
		)
	);
	const time = timeOf(sessions);
	const total = building ? 'Total so far' : 'Total';
	const spent =
		time === 0 ? html`` : html`, ${escape(elapsed(time))} in Sessions${building ? ' done' : ''}`;
	const running = building
		? '<p class="wm-line">1 Session running: its cost is known when it ends.</p>'
		: '';
	return joinHtml([
		html`<section class="wf-card" aria-labelledby="about"><h2 id="about">This Feature</h2>`,
		facts.length === 0 ? html`` : html`<dl class="wf-sum">${joinHtml(facts)}</dl>`,
		steps === '' ? html`` : html`<h3>Steps</h3>${steps}`,
		html`<h3>Cost</h3>`,
		sessions.length === 0
			? html`<p class="wm-line">No Session has ended yet${building ? ': 1 is running, and its cost is known when it ends' : ''}.</p>`
			: html`<table class="lb-cost"><tbody>${rows}</tbody><tfoot><tr><th scope="row">${total}${spent}</th><td>${escape(dollars(costOf(sessions)))}</td></tr></tfoot></table>${running}`,
		html`</section>`
	]);
}
