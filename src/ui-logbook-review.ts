// The Review of one run of a Feature as the Logbook map holds it: one part with its rounds (each Review pass, its two axes) and the fixes between them (each Review round, GLOSSARY.md), and how it ended, built from the Logbook's `review` and `reviewRound` entries and the Sessions the ledger kept.
import type { LoggedSession, LogbookItem, ReviewAxisRun, ReviewPass } from './logbook-reader.js';
import { axisOutcome } from './logbook-text.js';
import type { LogbookEntry } from './logbook.js';
import { REVIEW_AXES, type ReviewAxis } from './prompt.js';
import type { Building, OpenIssue } from './status-shape.js';

// One issue a round of the Review raised, or a hand-back left open. An entry logged before the Review had axes names none, and its issues stand under Standards, the axis that reviews the code as a whole; one logged before issues said who fixes them names no `fix`, and reads as a Session's, as every issue went to the Review round then.
export interface RoundIssue {
	readonly axis: ReviewAxis;
	readonly problem: string;
	// the file it sits in, empty where it names none, and its line where it has one
	readonly file: string;
	readonly line?: number;
	// who clears it: a Session (`agent`) or a person, who must settle it
	readonly fix: 'agent' | 'person';
}

// How one axis of a round stands: `reading` while its Session runs; `approved` or `changes` with its verdict; `unfinished` when its Session ended with none; `paused` when the usage limit cut it off; `skipped` when the base branch gave it nothing to review against; `none` when nothing of it was logged in the round, as Spec in a Review logged before the axes.
export type AxisState =
	'reading' | 'approved' | 'changes' | 'unfinished' | 'paused' | 'skipped' | 'none';

export interface RoundAxis {
	readonly axis: ReviewAxis;
	readonly state: AxisState;
	// null while it reads, and where it gave none
	readonly verdict: 'approve' | 'changes' | null;
	readonly summary: string | null;
	readonly issues: readonly RoundIssue[];
	// the Advisory issues it noticed, which hold nothing back
	readonly noticed: readonly RoundIssue[];
	readonly sessions: readonly LoggedSession[];
}

// One round of the Review: a pass of both axes. The first reads the built Feature; each one after it reads the fix before it.
export interface ReviewRoundOf {
	// from 1
	readonly round: number;
	readonly axes: Readonly<Record<ReviewAxis, RoundAxis>>;
	// approve only when every axis that ran approved; changes when one found an issue or did not finish; null while an axis reads, when one paused, and when none finished
	readonly verdict: 'approve' | 'changes' | null;
	readonly costUsd: number;
}

// An issue a fix declined, with its reason
export interface DeclinedIssue extends Omit<RoundIssue, 'fix'> {
	readonly reason: string;
}

// How a fix stands: `running` while its Session works; `done` when it ended fixed (its commit, or none where it declined every issue); `failed` when it was thrown away, or a fault ended it; `paused` when a limit paused it, its work kept for the next build; `stopped` when a person stopped it, or the run ended in it with no word of how.
export type FixState = 'running' | 'done' | 'failed' | 'paused' | 'stopped';

// One fix between two rounds: a Review round of the build, its Session and the Quick and fix rounds of its check.
export interface ReviewFix {
	// its Review round of the build, from 1: fix N follows round N
	readonly fix: number;
	// how many of this part's rounds were logged before it: where it is drawn. 0 for a fix the usage limit cut off in the run before and this run resumed, which comes before this part's round 1
	readonly after: number;
	readonly state: FixState;
	// the issues of the round before it that a Session should fix, which it was given; null where the Logbook holds no round right before it, as a fix the usage limit cut off in the run before, so what it was given is not known
	readonly given: readonly RoundIssue[] | null;
	// how many of them it took on: those it was given and did not decline; null where what it was given is not known
	readonly taken: number | null;
	readonly declined: readonly DeclinedIssue[];
	// its commit, on a `done` fix that changed a file
	readonly commit?: string;
	// why it was thrown away, paused or stopped, where the Logbook says
	readonly why?: string;
	readonly sessions: readonly LoggedSession[];
	readonly costUsd: number;
}

// Why a Review was handed back: its fixes ran out with changes still asked, a fix failed (thrown away), the Review left only a person's issues, or a person stopped it.
export type HandedWhy = 'ranOut' | 'fixFailed' | 'person' | 'stopped';

// How the Review ended. `inFlight` while a round reads or a fix runs; `approved`; `handedBack` with the issues still open, a person's apart from the rest. `unsettled` is a Review that ended neither way: it asked for changes with `review.fixRounds` 0 (`advisory`), it paused, a fault ended the run, a person merged the pull request or closed the Feature while it ran (`ended`: nothing was handed back), or the Logbook does not say (`unknown`, as a run that ended with no record of how).
export type ReviewEnd =
	| { readonly kind: 'inFlight' }
	| { readonly kind: 'approved' }
	| {
			readonly kind: 'handedBack';
			readonly why: HandedWhy;
			readonly person: readonly RoundIssue[];
			readonly rest: readonly RoundIssue[];
	  }
	| {
			readonly kind: 'unsettled';
			readonly why: 'advisory' | 'paused' | 'fault' | 'ended' | 'unknown';
	  };

// What stopped the Review after its last round or fix: a pause, a fault, a person's Stop (`stopped`), or a merge or a close while it ran (`ended`).
type Halt = 'paused' | 'fault' | 'stopped' | 'ended';

// The Review of one run: its rounds and the fixes between them, in the order they ran, and how it ended.
export interface ReviewModel {
	// the fixes the run may make (`review.fixRounds`), so at most limit + 1 rounds; null where the run did not record it and is not the one building now
	readonly limit: number | null;
	readonly rounds: readonly ReviewRoundOf[];
	readonly fixes: readonly ReviewFix[];
	readonly end: ReviewEnd;
	// every round's and fix's Sessions
	readonly costUsd: number;
}

// What the Review is built from beyond its own items.
export interface ReviewInputs {
	// the run's hand-back for its Review, which comes after the draft opens and so is in another part; null where the run made none
	readonly handed: Extract<LogbookEntry, { kind: 'handed' }> | null;
	// the build now, where it is in this Review: reading a round (`review`) or running a fix (`reviewRound`)
	readonly live: Building | null;
	// the limit the run recorded when it began (`review.fixRounds` on its `buildStarted`); left out for a run from before builds recorded it
	readonly recorded?: number;
	// the limit to fall back on for the run building now where it recorded none: factory.json's now. Left out for a finished run, whose limit is then not known and the map says "Round N", not "of M"
	readonly fixRounds?: number;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

const costOf = (sessions: readonly LoggedSession[]) =>
	sessions.reduce((sum, s) => sum + s.costUsd, 0);

// An issue as the model holds it: an older entry's with no axis under `axis` (the axis whose entry it is, else Standards), and one with no `fix` a Session's.
const issueOf = (
	i: {
		readonly file: string;
		readonly line?: number | undefined;
		readonly problem: string;
		readonly fix?: 'agent' | 'person' | undefined;
		readonly axis?: ReviewAxis | undefined;
	},
	axis: ReviewAxis
): RoundIssue => ({
	axis: i.axis ?? axis,
	problem: i.problem,
	file: i.file,
	...(i.line === undefined ? {} : { line: i.line }),
	fix: i.fix ?? 'agent'
});

const openIssueOf = (i: OpenIssue): RoundIssue => ({
	axis: i.axis ?? 'standards',
	problem: i.text,
	file: i.path ?? '',
	...(i.line === undefined ? {} : { line: i.line }),
	fix: i.fix
});

const STATE_OF = {
	approved: 'approved',
	changes: 'changes',
	unfinished: 'unfinished',
	skipped: 'skipped',
	paused: 'paused'
} as const satisfies Record<ReturnType<typeof axisOutcome>, AxisState>;

const noAxis = (axis: ReviewAxis): RoundAxis => ({
	axis,
	state: 'none',
	verdict: null,
	summary: null,
	issues: [],
	noticed: [],
	sessions: []
});

function axisOfRun(run: ReviewAxisRun): RoundAxis {
	const state = STATE_OF[axisOutcome(run)];
	const verdict =
		run.entry?.verdict ??
		(state === 'approved' ? 'approve' : state === 'changes' ? 'changes' : null);
	return {
		axis: run.axis,
		state,
		verdict,
		summary: run.entry?.summary ?? null,
		issues: (run.entry?.issues ?? []).map((i) => issueOf(i, run.axis)),
		noticed: (run.entry?.advisory ?? []).map((i) => issueOf(i, run.axis)),
		sessions: run.sessions
	};
}

// The Advisory issues of a Review, each once, in the order first noticed; one a later round held against the branch is none.
export function noticedOf(model: ReviewModel): RoundIssue[] {
	const noticed = new Map<string, RoundIssue>();
	const key = (i: RoundIssue) => `${i.file}\n${i.problem}`;
	for (const round of model.rounds) {
		const axes = REVIEW_AXES.map((a) => round.axes[a]);
		for (const i of axes.flatMap((a) => a.noticed)) noticed.set(key(i), i);
		for (const i of axes.flatMap((a) => a.issues)) noticed.delete(key(i));
	}
	return [...noticed.values()];
}

// A round's verdict from its axes, as Nightjar decides the Review's (`reviewOutcome`), and null while one reads.
function verdictOf(axes: Readonly<Record<ReviewAxis, RoundAxis>>): ReviewRoundOf['verdict'] {
	const ran = REVIEW_AXES.map((a) => axes[a]).filter(
		(a) => a.state !== 'skipped' && a.state !== 'none'
	);
	if (ran.length === 0 || ran.some((a) => a.state === 'reading' || a.state === 'paused'))
		return null;
	if (ran.every((a) => a.state === 'unfinished')) return null;
	return ran.every((a) => a.state === 'approved') ? 'approve' : 'changes';
}

const roundOf = (round: number, axes: Record<ReviewAxis, RoundAxis>): ReviewRoundOf => ({
	round,
	axes,
	verdict: verdictOf(axes),
	costUsd: costOf(REVIEW_AXES.flatMap((a) => axes[a].sessions))
});

function roundOfPass(pass: ReviewPass, round: number): ReviewRoundOf {
	const axes = { standards: noAxis('standards'), spec: noAxis('spec') };
	for (const run of pass.axes) axes[run.axis] = axisOfRun(run);
	return roundOf(round, axes);
}

const FIX_STATE = {
	fixed: 'done',
	thrownAway: 'failed',
	paused: 'paused',
	stopped: 'stopped'
} as const satisfies Record<Extract<LogbookEntry, { kind: 'reviewRound' }>['end'], FixState>;

// The Review of one run from its part's items, in the order they were logged: a Review of axes is a round; a Review round's Session starts a fix, and a Quick or fix round on no Ticket is a Session of the fix running (`fixOfCheck`); a `reviewRound` entry ends that fix. A Review logged before the axes (a `review` Session and entry with no axis) is a round of Standards alone.
export function reviewOf(items: readonly LogbookItem[], inputs: ReviewInputs): ReviewModel {
	const rounds: ReviewRoundOf[] = [];
	const fixes: Mutable<ReviewFix>[] = [];
	const now: {
		// what the Review did last: read a round, or fix
		last: 'round' | 'fix' | null;
		// what stopped the Review after its last round or fix, where something did
		halt: Halt | null;
	} = { last: null, halt: null };
	// a Review logged before the axes: its Session comes before its entry, which makes the round
	let older: LoggedSession[] = [];
	const nextFix = () => Math.max(rounds.length, (fixes.at(-1)?.fix ?? 0) + 1);
	const fixRunning = (): Mutable<ReviewFix> => {
		const open = fixes.at(-1);
		if (now.last === 'fix' && open?.state === 'running') return open;
		const latest = rounds.at(-1);
		// a fix right after a round was given that round's issues; one after another fix, or with no round before it, was given what the Logbook does not hold
		const given =
			now.last === 'round' && latest !== undefined
				? latest.verdict === 'changes'
					? agentOf(latest)
					: []
				: null;
		const fix: Mutable<ReviewFix> = {
			fix: nextFix(),
			after: rounds.length,
			state: 'running',
			given,
			taken: given === null ? null : given.length,
			declined: [],
			sessions: [],
			costUsd: 0
		};
		fixes.push(fix);
		now.last = 'fix';
		now.halt = null;
		return fix;
	};
	// the fix a Quick or fix round on no Ticket checks: the one running, or, in a Logbook from before a Review round had a Session of its own, a new one right after a round that asked for changes; null for a check that is no fix's, as one after the Review approved
	const fixOfCheck = (): Mutable<ReviewFix> | null => {
		const open = fixes.at(-1);
		if (now.last === 'fix' && open?.state === 'running') return open;
		return now.last === 'round' && rounds.at(-1)?.verdict === 'changes' ? fixRunning() : null;
	};
	const addRound = (round: ReviewRoundOf) => {
		rounds.push(round);
		now.last = 'round';
		now.halt = null;
	};
	for (const item of items) {
		if (item.kind === 'review') {
			addRound(roundOfPass(item.review, rounds.length + 1));
			continue;
		}
		if (item.kind === 'session') {
			const s = item.session;
			if (s.kind === 'review') older.push(s);
			else if (s.kind === 'reviewRound' || s.kind === 'quick' || s.kind === 'fix') {
				const fix = s.kind === 'reviewRound' ? fixRunning() : fixOfCheck();
				if (fix !== null) {
					fix.sessions = [...fix.sessions, s];
					fix.costUsd += s.costUsd;
				}
			}
			continue;
		}
		const e = item.entry;
		switch (e.kind) {
			// a Review logged before the Review had axes: Standards holds its verdict and issues
			case 'review': {
				const state: AxisState =
					e.verdict === null ? 'unfinished' : e.verdict === 'approve' ? 'approved' : 'changes';
				const axis = e.axis ?? 'standards';
				const axes = { standards: noAxis('standards'), spec: noAxis('spec') };
				axes[axis] = {
					axis,
					state,
					verdict: e.verdict,
					summary: e.summary,
					issues: e.issues.map((i) => issueOf(i, axis)),
					noticed: (e.advisory ?? []).map((i) => issueOf(i, axis)),
					sessions: older
				};
				older = [];
				addRound(roundOf(rounds.length + 1, axes));
				break;
			}
			case 'reviewRound': {
				const fix = fixRunning();
				fix.fix = e.round;
				fix.state = FIX_STATE[e.end];
				fix.declined = e.declined.map((d) => ({
					axis: d.axis ?? 'standards',
					problem: d.problem,
					file: d.file,
					...(d.line === undefined ? {} : { line: d.line }),
					reason: d.reason
				}));
				fix.taken = fix.given === null ? null : Math.max(0, fix.given.length - fix.declined.length);
				if (e.commit !== undefined) fix.commit = e.commit;
				if (e.why !== undefined) fix.why = e.why;
				break;
			}
			case 'paused':
				now.halt = 'paused';
				break;
			case 'stopped':
				now.halt = e.by === undefined ? 'stopped' : 'ended';
				break;
			case 'fault': {
				now.halt = 'fault';
				const open = fixes.at(-1);
				if (now.last === 'fix' && open?.state === 'running') {
					open.state = 'failed';
					open.why = e.why;
				}
				break;
			}
			default:
				break;
		}
	}
	const { live, handed } = inputs;
	const fixing = fixingNow(live);
	if (live?.step === 'review') {
		const latest = rounds.at(-1);
		const missing =
			now.last === 'round' && latest !== undefined
				? REVIEW_AXES.filter((a) => latest.axes[a].state === 'none')
				: [];
		if (latest !== undefined && missing.length > 0) {
			// an axis of the latest round has not ended yet: it reads now
			const axes = { ...latest.axes };
			for (const a of missing) axes[a] = { ...noAxis(a), state: 'reading' };
			rounds[rounds.length - 1] = roundOf(latest.round, axes);
		} else {
			addRound(
				roundOf(rounds.length + 1, {
					standards: { ...noAxis('standards'), state: 'reading' },
					spec: { ...noAxis('spec'), state: 'reading' }
				})
			);
		}
	} else if (fixing) {
		// a fix's own Session says its round; its Quick and fix rounds count theirs
		if (live?.step === 'reviewRound') {
			const fix = fixRunning();
			if (live.round !== null) fix.fix = live.round;
		} else fixOfCheck();
	}
	// a fix the run ended in with no word of how, and nothing building: a fault or a stop that left no entry, or a build from before the Logbook kept Review rounds, so it says nothing of how the Review ended
	const open = fixes.at(-1);
	const unlogged = !fixing && open?.state === 'running';
	if (unlogged) open.state = 'stopped';
	const limit =
		handed?.rounds?.limit ??
		(live?.step === 'reviewRound' ? live.rounds : null) ??
		inputs.recorded ??
		inputs.fixRounds ??
		null;
	return {
		limit,
		rounds,
		fixes,
		end: endOf(rounds, fixes, {
			live,
			handed,
			halt: now.halt,
			limit,
			fixLast: now.last === 'fix',
			unlogged
		}),
		costUsd: costOf([
			...rounds.flatMap((r) => REVIEW_AXES.flatMap((a) => r.axes[a].sessions)),
			...fixes.flatMap((f) => f.sessions)
		])
	};
}

// One round or one fix of a Review, as `stepsOf` gives them.
export type ReviewStep =
	| { readonly kind: 'round'; readonly round: ReviewRoundOf }
	| { readonly kind: 'fix'; readonly fix: ReviewFix };

// The rounds and fixes of a Review in the order they were logged: each fix after the rounds logged before it, so a fix this run resumed comes before its round 1. The map, its Tab order and the phone's list all walk them so.
export function stepsOf(model: ReviewModel): ReviewStep[] {
	const steps: ReviewStep[] = [];
	const fixes = [...model.fixes];
	const fixesUpTo = (ran: number) => {
		while (fixes[0] !== undefined && fixes[0].after <= ran) {
			const fix = fixes.shift();
			if (fix !== undefined) steps.push({ kind: 'fix', fix });
		}
	};
	for (const [i, round] of model.rounds.entries()) {
		fixesUpTo(i);
		steps.push({ kind: 'round', round });
	}
	fixesUpTo(Number.POSITIVE_INFINITY);
	return steps;
}

// The fix the Review did last, where it came after its latest round (no round has read it yet); else undefined.
export function fixLastOf(model: ReviewModel): ReviewFix | undefined {
	const last = model.fixes.at(-1);
	return last !== undefined && last.after >= model.rounds.length ? last : undefined;
}

// The build runs a fix of this Review: its Session (`reviewRound`), or the Quick, fix or re-run round of its check, which names no Ticket (src/review-round.ts hands the check to the fix rounds with `ticket: null`). The map gives this model the live build only where it works in this Review.
const fixingNow = (live: Building | null): boolean =>
	live !== null &&
	(live.step === 'reviewRound' ||
		(live.ticket === null &&
			(live.step === 'quick' || live.step === 'fix' || live.step === 'rerun')));

// The issues of a round a Session should fix: those a fix is given.
const agentOf = (round: ReviewRoundOf | undefined): RoundIssue[] =>
	round === undefined
		? []
		: REVIEW_AXES.flatMap((a) => round.axes[a].issues).filter((i) => i.fix === 'agent');

// How the Review ended: in flight while the build is in it; handed back where the run handed it back, a person stopped it or a fix failed; approved where its last round approved; else unsettled. A handed-back end lists the issues still open as the hand-back recorded them, else as the last round left them.
function endOf(
	rounds: readonly ReviewRoundOf[],
	fixes: readonly ReviewFix[],
	o: {
		readonly live: Building | null;
		readonly handed: ReviewInputs['handed'];
		readonly halt: Halt | null;
		readonly limit: number | null;
		// a fix came after the latest round: no round read it
		readonly fixLast: boolean;
		// the last fix has no entry to say how it ended
		readonly unlogged: boolean;
	}
): ReviewEnd {
	if (o.live?.step === 'review' || fixingNow(o.live)) return { kind: 'inFlight' };
	const latest = rounds.at(-1);
	const lastFix = o.fixLast ? fixes.at(-1) : undefined;
	const fixLast = lastFix !== undefined;
	const approved = latest?.verdict === 'approve' && !fixLast;
	// a merge or a close leaves nothing with a person, whatever issues or failed fix came before it
	if (o.halt === 'ended') {
		return approved ? { kind: 'approved' } : { kind: 'unsettled', why: 'ended' };
	}
	const openIssues =
		o.handed?.open?.map(openIssueOf) ??
		(latest === undefined ? [] : REVIEW_AXES.flatMap((a) => latest.axes[a].issues));
	const handedBack = (why: HandedWhy): ReviewEnd => ({
		kind: 'handedBack',
		why,
		person: openIssues.filter((i) => i.fix === 'person'),
		rest: openIssues.filter((i) => i.fix !== 'person')
	});
	if (o.halt === 'stopped' || (fixLast && lastFix.state === 'stopped' && !o.unlogged))
		return handedBack('stopped');
	if (fixLast && lastFix.state === 'failed') return handedBack('fixFailed');
	if (o.handed !== null) {
		if (openIssues.length > 0 && openIssues.every((i) => i.fix === 'person'))
			return handedBack('person');
		return handedBack('ranOut');
	}
	if (approved) return { kind: 'approved' };
	if (o.halt === 'paused' || (fixLast && lastFix.state === 'paused'))
		return { kind: 'unsettled', why: 'paused' };
	if (o.halt === 'fault') return { kind: 'unsettled', why: 'fault' };
	if (latest?.verdict === 'changes') {
		if (o.limit === 0) return { kind: 'unsettled', why: 'advisory' };
		const done = fixes.filter((f) => f.state === 'done').length;
		if (o.limit !== null && done >= o.limit) return handedBack('ranOut');
		// no issue for a Session to fix, so no fix ran: a person's issues wait on them
		const own = REVIEW_AXES.flatMap((a) => latest.axes[a].issues);
		if (own.length > 0 && agentOf(latest).length === 0) return handedBack('person');
	}
	return { kind: 'unsettled', why: 'unknown' };
}
