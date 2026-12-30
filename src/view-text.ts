// What the terminal view and the web page both say: clocks, money, ids and the run's state.
import type { BuildView, FactoryView } from './status-reader.js';
import type { Entry } from './spend.js';
import { buildsOf, type PauseState } from './status.js';

export const two = (n: number) => String(n).padStart(2, '0');

// 1:12, or 30:00; the page runs this same function in the browser, so it uses nothing from outside but `two`
export const countdown = (ms: number) => {
	const s = Math.max(0, Math.ceil(ms / 1000));
	return `${String(Math.floor(s / 60))}:${two(s % 60)}`;
};

// 12m 04s, or 1h 02m; run in the browser too, like countdown
export const elapsed = (ms: number) => {
	const s = Math.max(0, Math.floor(ms / 1000));
	if (s >= 3600) return `${String(Math.floor(s / 3600))}h ${two(Math.floor((s % 3600) / 60))}m`;
	return `${String(Math.floor(s / 60))}m ${two(s % 60)}s`;
};

// How long a piece of work ran, in words a person reads at a glance: "<1m" under a minute, minutes and seconds under 10 minutes ("3m 20s"), whole minutes under an hour ("41m"), then hours and minutes ("1h 02m")
export const took = (ms: number) => {
	const s = Math.max(0, Math.floor(ms / 1000));
	if (s < 60) return '<1m';
	if (s < 600) return `${String(Math.floor(s / 60))}m ${two(s % 60)}s`;
	if (s < 3600) return `${String(Math.floor(s / 60))}m`;
	return elapsed(ms);
};

// How long ago, in the one unit that matters: "just now", 12m, 3h, 2d; run in the browser too, so a quiet row does not tick every second
export const ago = (ms: number) => {
	const m = Math.floor(Math.max(0, ms) / 60_000);
	if (m < 1) return 'just now';
	if (m < 60) return `${String(m)}m ago`;
	const h = Math.floor(m / 60);
	return h < 24 ? `${String(h)}h ago` : `${String(Math.floor(h / 24))}d ago`;
};

const STEP_TEXT: Readonly<Record<string, string>> = {
	quick: 'Quick round',
	proof: 'Proof round',
	rerun: 'Check re-run',
	pullChecks: 'Pull-check fix',
	conflicts: 'Conflict fix',
	feedback: 'Feedback round',
	reviewRound: 'Review round',
	preflight: 'Preflight',
	verify: 'Verifier'
};

// How a view names a build's step: the step as it is, but for a Quick round, a Proof round, a Pull-check fix round, a Conflict fix, a Feedback round and a Review round.
export const stepText = (step: string) => STEP_TEXT[step] ?? step;

// How a view names the kind of work a ledger line records.
// Every kind of Session has words, so a new kind can never show its code name.
export const KIND_TEXT: Readonly<Record<Entry['step'], string>> = {
	build: 'build',
	quick: 'Quick round',
	fix: 'fix round',
	proof: 'Proof round',
	judge: 'judge of the Takes',
	step: 'Step round',
	review: 'Review',
	pullChecks: 'Pull-check fix',
	conflicts: 'Conflict fix',
	feedback: 'Feedback round',
	reviewRound: 'Review round',
	preflight: 'Preflight',
	verify: 'Verifier',
	retro: 'Retro',
	survey: 'Survey',
	shortlist: 'Shortlist',
	explore: 'Exploration'
};

// The words for a Session tried again after a Passing fault.
export const retryText = (retry: { readonly attempt: number; readonly of: number }) =>
	`retrying after a passing fault, try ${String(retry.attempt)} of ${String(retry.of)}`;

export const dollars = (usd: number) => `$${usd.toFixed(2)}`;

// 1st, 2nd, 3rd, 4th, 11th, 22nd
export function ordinal(n: number): string {
	const rest = n % 100;
	if (rest >= 11 && rest <= 13) return `${String(n)}th`;
	switch (n % 10) {
		case 1:
			return `${String(n)}st`;
		case 2:
			return `${String(n)}nd`;
		case 3:
			return `${String(n)}rd`;
		default:
			return `${String(n)}th`;
	}
}

// 940, 12.3k or 1.2M tokens, with no `.0`
export const tokens = (n: number) => {
	const short = (v: number, unit: string) => `${v.toFixed(1).replace(/\.0$/, '')}${unit}`;
	if (n < 1000) return String(Math.round(n));
	if (n < 999_950) return short(n / 1000, 'k');
	return short(n / 1_000_000, 'M');
};

// A model's tokens in words: `1.2M in, 34k out, 9.8M cache read, 410k cache write`
export const tokensText = (m: {
	readonly inputTokens: number;
	readonly outputTokens: number;
	readonly cacheReadTokens: number;
	readonly cacheWriteTokens: number;
}) =>
	`${tokens(m.inputTokens)} in, ${tokens(m.outputTokens)} out, ${tokens(m.cacheReadTokens)} cache read, ${tokens(m.cacheWriteTokens)} cache write`;

// An id as a run's lines name it: `#12` or `#PROJ-1`, but a Feature of another repo (docs/adr/0026) is already `owner/name#12`, which takes no second `#`.
export const idMark = (id: string) => (/^[^/\s]+\/[^/\s]+#\d+$/.test(id) ? id : `#${id}`);

// a numeric id reads as #42; another Tracker's (PROJ-123) as it is
export const idText = (id: string) => (/^\d+$/.test(id) ? `#${id}` : id);

export type RunState = 'off' | 'stopped' | 'idle' | 'watching' | 'paused';

// The pause the run is under, which builds in other Slots may still run through; null when it is not paused.
export function pauseOf(view: FactoryView): PauseState | null {
	const status = view.status;
	if (status === null) return null;
	if (status.pause !== undefined) return status.pause;
	// an older file has no `pause`: its `doing` is the pause
	return status.doing.kind === 'paused' ? status.doing : null;
}

// Every busy Slot's build, oldest first. A hand-made view without `builds` gets the one build `doing` holds, with the view's own tail and cost, as an older file's reader would.
export function buildViews(view: FactoryView): readonly BuildView[] {
	if (view.builds !== undefined) return view.builds;
	const status = view.status;
	return status === null
		? []
		: buildsOf(status).map((build, i) => ({
				build,
				tail: i === 0 ? view.tail : [],
				costUsd: i === 0 ? view.featureCostUsd : 0,
				...(i === 0 && view.featureCost !== undefined ? { cost: view.featureCost } : {}),
				...(i === 0 && view.featureStages !== undefined ? { stages: view.featureStages } : {})
			}));
}

// A dead pid is stopped, whatever status.json says.
export function runState(view: FactoryView): RunState {
	if (view.status === null) return 'off';
	if (view.stopped) return 'stopped';
	if (pauseOf(view) !== null) return 'paused';
	switch (view.status.doing.kind) {
		case 'off':
			return 'off';
		case 'idle':
			return 'idle';
		case 'building':
			return 'watching';
		case 'paused':
			return 'paused';
	}
}

// What titlesOf reads of the Tracker's last read: the Features it listed, each by its id and title.
interface Listed {
	readonly shelf?: { readonly features: readonly Titled[] } | null;
	readonly waiting?: readonly Titled[];
	readonly queue?: readonly Titled[];
}
interface Titled {
	readonly id: string;
	readonly title?: string;
}

// The titles the view knows, by Feature: from the build in flight, the Queue, Waiting on you and the recent events; then, for a Feature none of them names, the Tracker's last read (`listed`), as the Board names it.
export function titlesOf(
	view: FactoryView,
	listed: Listed | null = null
): ReadonlyMap<string, string> {
	const titles = new Map<string, string>();
	const put = (id: string, title: string | undefined) => {
		if (title !== undefined && title !== '') titles.set(id, title);
	};
	for (const f of [
		...(listed?.shelf?.features ?? []),
		...(listed?.waiting ?? []),
		...(listed?.queue ?? [])
	])
		put(f.id, f.title);
	for (const done of view.completed) put(done.event.feature, done.event.title);
	for (const item of view.status?.waitingOnYou?.items ?? [])
		if (item.kind === 'feature') put(item.id, item.title);
	for (const q of view.status?.queue ?? []) put(q.id, q.title);
	for (const b of buildViews(view)) put(b.build.feature, b.build.title);
	return titles;
}

// With no run going, .factory/ holds no Queue, only history; the page's own read of the Tracker still has one.
export const running = (view: FactoryView) => {
	const state = runState(view);
	return state !== 'off' && state !== 'stopped';
};

// The Feature the next --watch poll waits for, or null when no Feature is being built under --watch.
export function pollAfter(
	view: FactoryView,
	named: (id: string) => string = idText
): string | null {
	const doing = view.status?.doing;
	return view.status?.watching === true &&
		doing?.kind === 'building' &&
		running(view) &&
		pauseOf(view) === null
		? named(doing.feature)
		: null;
}
