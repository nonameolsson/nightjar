// The run view of a Feature's Logbook page: the parts of its build left to right as a map (its start, each Ticket, the Steps, the Review and its rounds, the draft pull request and the fixes after it), each with how it stands, its Sessions and what they cost; a table of the same; the open part's entries under the map; and a side with what the build is and what it cost. The Logbook's own list of every entry stays under it.
import { resumes } from './build-cost.js';
import type { BuildState, LatestBuild } from './builds.js';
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
import { AXIS_NAMES } from './prompt.js';
import { handbookHref } from './handbook/handbook.js';
import { slug } from './handbook/reader.js';
import { GO_AFTER_REPLY, handedForReview, reviewChoices } from './review-choices.js';
import type { Building } from './status.js';
import type { HandedReview, OpenChoice, OpenIssue, ReviewRounds } from './status-shape.js';
import { BUILD_STATE_WORDS, stampHtml } from './ui-fleet.js';
import { arrowSvg, loopSvg, mapRegion, n, nameLines, viewSwitchHead } from './ui-map.js';
import { dollars, elapsed, KIND_TEXT } from './view-text.js';
import { factChip } from './ui-pull-facts.js';
import { WORKFLOWS_PATH } from './ui-workflows.js';
import type { SentReply } from './ui-reply.js';
import {
	goWaitsFor,
	heldGoHtml,
	holdsTheGo,
	stepFiles,
	stepIssues,
	stepName
} from './ui-feature.js';
import { fileDiffHref } from './ui-links.js';
import type { TripwireCall } from './tripwires.js';

// What part of a build an entry or a Session belongs to.
type PartKind =
	| 'start'
	| 'preflight'
	| 'ticket'
	| 'step'
	| 'review'
	| 'reviewRounds'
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
}

// The parts with the merge drawn last, where the Code host says the Feature's pull request merged: the build ended there, not at a hand-back the merge settled.
export function withMerge(parts: readonly Part[], merged: MergedPull | null): Part[] {
	if (merged === null || parts.length === 0) return [...parts];
	return [
		...parts,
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

// The live build's step, as the part it works in.
function liveKey(doing: Building): string {
	if (doing.ticket !== null && ['build', 'quick', 'rerun', 'fix', 'proof'].includes(doing.step)) {
		return `ticket:${doing.ticket}`;
	}
	const own: Readonly<Record<string, string>> = {
		review: 'review',
		reviewRound: 'reviewRounds',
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
	reviewRounds: 'Review rounds',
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
	const kind = Object.keys(PART_NAME).find(
		(k): k is keyof typeof PART_NAME => Object.hasOwn(PART_NAME, k) && k === key
	);
	// every key entryKey gives is a part's; one it does not know reads as a Step of that name
	return kind === undefined ? { kind: 'step', name: key } : { kind, name: PART_NAME[kind] };
}

// Which part a decision is about; null for one that belongs where the build already is, as a Signal or a pause.
function entryKey(e: LogbookEntry, current: string | null): string | null {
	switch (e.kind) {
		case 'setup':
			// a setup run again for a red check belongs to the Ticket whose check it was
			return e.again === undefined || e.ticket === undefined ? 'start' : `ticket:${e.ticket}`;
		case 'buildStarted':
		case 'madeBySource':
		case 'standingGo':
		case 'skipped':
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
			return `step:${e.step}`;
		case 'review':
		case 'reviewSkipped':
			return 'review';
		case 'reviewRound':
			return 'reviewRounds';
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

// Which part a Session works in: a Ticket's build, Quick round, fix round or judge of its Takes, else by its kind. A Review round, or a Quick or fix round on no Ticket after the Review, is in the Review rounds; a build on no Ticket is in the part before it; a Step round belongs to the Step its verdict names after it, so it takes a part of its own until then.
function sessionKey(s: LoggedSession, current: string | null, reviewed: boolean): string {
	if (s.ticket !== null && (s.kind === 'build' || s.kind === 'judge' || resumes(s.kind))) {
		return `ticket:${s.ticket}`;
	}
	switch (s.kind) {
		case 'quick':
		case 'fix':
			return reviewed ? 'reviewRounds' : (current ?? 'start');
		case 'step':
			return current?.startsWith('step') === true ? current : 'step:?';
		case 'reviewRound':
			return 'reviewRounds';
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
		case 'reviewRound':
			if (e.end === 'fixed') return { state: 'done', said: 'fixed' };
			return e.end === 'thrownAway'
				? { state: 'failed', said: 'thrown away' }
				: { state: 'neutral', said: e.end };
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

// The parts of a build, in the order the build first reached each, with the live build's part last when the Logbook has none for it yet.
export function partsOf(book: LogbookView, live: Building | null): Part[] {
	const parts = new Map<string, Part>();
	let current: string | null = null;
	let reviewed = false;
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
			into(sessionKey(item.session, current, reviewed), item, at);
			if (item.session.kind === 'review') reviewed = true;
			continue;
		}
		// a Review of axes is one item of the Review part, whose standing it sets
		if (item.kind === 'review') {
			into('review', item, at);
			reviewed = true;
			const part = parts.get('review');
			if (part !== undefined) Object.assign(part, reviewStanding(item.review));
			continue;
		}
		const e = item.entry;
		let key = entryKey(e, current);
		// a Step's verdict names the part its rounds ran in before it
		if (e.kind === 'stepVerdict' && current === 'step:?') {
			const pending = parts.get('step:?');
			if (pending !== undefined) {
				parts.delete('step:?');
				const named = { ...pending, key: `step:${e.step}`, name: e.step };
				parts.set(named.key, named);
				current = named.key;
				const was = settled.get('step:?');
				if (was !== undefined) settled.set(named.key, was);
			}
		}
		if (e.kind === 'review') reviewed = true;
		key ??= current ?? 'start';
		into(key, item, at);
		const standing = standingOf(e);
		const part = parts.get(key);
		if (standing !== null && part !== undefined) {
			part.state = standing.state;
			part.said = standing.said;
			settled.set(key, at);
		}
		// a Feature handed back for its Review: the Review that asked for changes says how many Open issues it left, where the Feedback round before it stays answered
		const left = e.kind === 'handed' ? (e.open?.length ?? 0) : 0;
		const review = parts.get('review');
		if (
			left > 0 &&
			review !== undefined &&
			(review.said === 'asked for changes' || key === 'review')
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
	if (live !== null) {
		const key = liveKey(live);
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

// The map box's last line: its Sessions and their cost, or that its Session is running.
function noteText(part: Part, sessions: readonly LoggedSession[]): Html {
	if (part.state === 'live') {
		return sessions.length === 0 ? html`Session running` : html`${sessions.length} done, 1 running`;
	}
	return sessions.length === 0
		? html`no Session`
		: html`${sessionsWord(sessions.length)} · ${escape(dollars(costOf(sessions)))}`;
}

// How many text lines a part's box holds: its name, how it stands, what came of a failure the build got past, and its Sessions.
const boxLines = (part: Part) => nameLines(part.name).length + (part.then === null ? 2 : 3);

// The rounds a part went round, as its loop says them: a Ticket's Quick rounds, fix rounds and Proof round, another part's Sessions past its first, or else its visits. The fix rounds after a Proof round are logged under it, and its own line says `proof round`.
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
	} else if (roundsIn(part) > 1) {
		return html`${roundsIn(part)} rounds`;
	}
	return part.visits > 1 ? html`×${part.visits} visits` : null;
}

// A part's mark, centred on (cx, cy): a filled disc for done, a half-filled ring for building, a disc with a bang for handed to a person, a ring with a cross for failed, a small dot for anything else. Each a shape of its own, so no hue alone tells them apart.
export function stateMark(state: PartState, cx: number, cy: number): Html {
	const c = html`cx="${n(cx)}" cy="${n(cy)}"`;
	switch (state) {
		case 'done':
			return html`<circle class="lb-done" ${c} r="5"/>`;
		case 'live':
			return joinHtml([
				html`<circle class="lb-live" ${c} r="4.5"/>`,
				html`<path class="lb-live-half" d="M${n(cx)} ${n(cy - 4.5)}A4.5 4.5 0 0 1 ${n(cx)} ${n(cy + 4.5)}Z"/>`
			]);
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

// The map's drawing, in viewBox units: the parts left to right, a loop over a part that went round again.
const BOX_W = 140;
const PITCH = BOX_W + 32;
const PAD = 10;
const LINE = 16;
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

function partBox(part: Part, x: number, top: number, height: number, id: Html): Html {
	const sessions = sessionsIn(part);
	const names = nameLines(part.name);
	const lines = [
		...names.map((text) => ({ cls: 'wm-name' as const, text: escape(text) })),
		{ cls: 'wm-who' as const, text: escape(part.then === null ? part.said : `${part.said},`) },
		...(part.then === null ? [] : [{ cls: 'wm-who wm-then' as const, text: escape(part.then) }]),
		{ cls: 'wm-note' as const, text: noteText(part, sessions) }
	];
	const base = (i: number) => top + PAD + 12 + i * LINE;
	const spans = joinHtml(
		lines.map(({ cls, text }, i) => {
			const space = i < lines.length - 1 ? ' ' : '';
			const left = cls.startsWith('wm-who') ? x + PAD + MARK_W : x + PAD;
			return html`<tspan class="${cls}" x="${n(left)}" y="${n(base(i))}">${text}${space}</tspan>`;
		})
	);
	const group = html` class="${stateClass(part)}${part.state === 'live' ? ' lb-now' : ''}"`;
	// the part in flight wears a dashed ring just outside its box, which runs round it while the build works
	const run =
		part.state === 'live'
			? html`<rect class="wm-run" x="${n(x - RUN_GAP + 0.5)}" y="${n(top - RUN_GAP + 0.5)}" width="${n(BOX_W + RUN_GAP * 2 - 1)}" height="${n(height + RUN_GAP * 2 - 1)}" rx="9" pathLength="100"/>`
			: html``;
	return joinHtml([
		html`<g${group}><a href="#${id}" data-box="${id}"><title>${escape(part.name)}</title>`,
		run,
		html`<rect class="wm-box" x="${n(x + 0.5)}" y="${n(top + 0.5)}" width="${n(BOX_W - 1)}" height="${n(height - 1)}" rx="6"/>`,
		stateMark(part.state, x + PAD + 5, base(names.length) - 4),
		html`<text>${spans}</text></a></g>`
	]);
}

function mapSvg(parts: readonly Part[]): Html {
	const height = PAD * 2 + Math.max(...parts.map(boxLines)) * LINE;
	const looped = parts.some((p) => roundsText(p) !== null);
	const top = looped ? LOOPS_TOP : BARE_TOP;
	const mid = top + height / 2;
	const xs = parts.map((_, i) => i * PITCH);
	const flows: Html[] = [];
	for (let i = 1; i < xs.length; i += 1)
		flows.push(arrowSvg((xs[i - 1] ?? 0) + BOX_W, xs[i] ?? 0, mid));
	const loops = parts.flatMap((p, i) => {
		const text = roundsText(p);
		const x = xs[i] ?? 0;
		return text === null
			? []
			: [loopSvg({ start: x + BOX_W - 28, end: x + 28, top, y: LOOP_Y, text, off: false })];
	});
	const width = (xs.at(-1) ?? 0) + BOX_W + 2;
	const total = top + height + 4;
	return joinHtml([
		html`<svg class="wm-svg" role="group" aria-label="The parts of the build" viewBox="0 0 ${n(width)} ${n(total)}" width="${n(width)}" height="${n(total)}" focusable="false">`,
		joinHtml(flows),
		joinHtml(loops),
		joinHtml(parts.map((p, i) => partBox(p, xs[i] ?? 0, top, height, partId(i)))),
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
				html`<td>${stateIcon(p.state)} ${escape(saidText(p))}</td>`,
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

function partPanel(part: Part, at: number, open: boolean, entries: EntriesHtml): Html {
	const sessions = sessionsIn(part);
	const field = (label: Html, value: Html) => html`<div><dt>${label}</dt><dd>${value}</dd></div>`;
	const rounds = roundsText(part);
	const list =
		part.merged !== undefined
			? html`<p class="empty">The pull request merged ${stampHtml(part.merged.at)}.</p>`
			: part.items.length === 0
				? html`<p class="empty">The Logbook has nothing for this part yet: its Session is running.</p>`
				: html`<ol class="book" aria-label="Entries of ${escape(part.name)}">${entries(part.items, html`m${at}`)}</ol>`;
	return joinHtml([
		html`<section class="wf-box" id="${partId(at)}" aria-label="${escape(part.name)}"${open ? '' : ' hidden'}>`,
		html`<h3>${escape(part.name)}</h3>`,
		html`<p class="wf-box-who">${stateIcon(part.state)}${escape(saidText(part))}</p>`,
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

// The part a page opens on: the one building now, else the last failure that ended the build, else the last.
const openAt = (parts: readonly Part[]) => {
	const live = parts.findIndex((p) => p.state === 'live');
	if (live >= 0) return live;
	const ended = parts.findLastIndex((p) => p.state === 'failed' && !p.past);
	return ended >= 0 ? ended : parts.length - 1;
};

// The run card: the map of the build's parts, the table of the same, and the open part's entries.
export function runCard(parts: readonly Part[], entries: EntriesHtml): Html {
	if (parts.length === 0) return html``;
	const open = openAt(parts);
	return joinHtml([
		html`<section class="wf-card wf-loop" aria-labelledby="run" data-view="map" data-first="${partId(open)}">`,
		viewSwitchHead(html`run`, html`The build`, html`the build`),
		mapRegion(mapSvg(parts)),
		tableHtml(parts),
		html`<div class="wf-boxes">${joinHtml(parts.map((p, i) => partPanel(p, i, i === open, entries)))}</div>`,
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
				? html`Draft pull request opened <a class="ext" href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(url.replace(/^https:\/\//, ''))}</a>`
				: html`Draft pull request opened`;
	}
	// a hand-back that asks more than one move lists them all, numbered, with the Go after them, and so does a lone Tripwire, whose step holds Keep this change and Undo it (docs/adr/0058)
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

// The replies the page sent, where it posts them; a page that posts none knows of none
const sentOf = (go: GoAction) => (go.post === undefined ? undefined : go.sent);

// Where the page knows a step stands: `done`, a Review step whose every person's issue has a reply the page sent, or a Tripwire step whose every file the person kept; `asked`, a Tripwire step whose every file has the person's call and one of them is to undo, which the next build does before anything else; else `todo`, as the page cannot tell any other step done until the next build.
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
	const person = stepIssues(step, open).filter((i) => i.fix === 'person');
	return person.length > 0 && !holdsTheGo(step, open, sentOf(go)) ? 'done' : 'todo';
}

// How a step stands, in the words its row says it
const STEP_STANDING = { done: 'Done', asked: 'Undo on the next build' } as const;

// The banner of a hand-back that asks more than one move, or a lone Tripwire (docs/adr/0058): its headline counts the steps still to do ("Waiting on you: 2 steps, then the Go"), then one Muted line of facts, then the steps, numbered in the order they are done, each opening where it is acted on, the first still to do opened; then Give the Go, last, held with its reason while a step before it is open.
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
	return html`<p class="lb-reply">${withCode(causeWords(step.cause).move)}</p>`;
}

// A guarded file's call, under its link: what the person called on it, by whom, and Keep this change and Undo it where the page posts calls, the one they pressed marked pressed. Either can be pressed again to change the call, as the latest one holds.
function callHtml(file: string, go: GoAction): Html {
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

// The latest call a person made on each file of the hand-back the page shows, from the Feature's Logbook entries (oldest first): those after its last `buildStarted`, as a call made before the build that handed it back was settled by that build.
export function callsOf(entries: readonly LogbookEntry[]): ReadonlyMap<string, CallMade> {
	const calls = new Map<string, CallMade>();
	for (const e of entries) {
		if (e.kind === 'buildStarted') calls.clear();
		else if (e.kind === 'tripwireCall') calls.set(e.file, { call: e.call, by: e.by, at: e.at });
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
	const waits = goWaitsFor(steps, open, sentOf(go));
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
		const name =
			button !== ''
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
	// the Feature on the Tracker, where a page that cannot write to it says to give the Go
	readonly tracker?: { readonly url: string; readonly name: string };
	// where the page posts a person's call on a Tripwire, Keep this change or Undo it (`/features/<id>/tripwire`, docs/adr/0058); left out, the page posts none, and a Tripwire's step says how to lift it on the branch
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
	const stateOf = (i: OpenIssue) =>
		formed(i) && go.sent?.has(i.question) === true ? 'sent' : hasChoices(i) ? 'todo' : 'words';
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
				? `Sent: ${sent?.said ?? ''}`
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
const CHECK_SVG = html`<svg viewBox="0 0 12 12" width="12" height="12" focusable="false"><path d="M2.5 6.2 5 8.6l4.5-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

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

// The side card: what the build is (how it started, its branch, the Workflow of its last build, its pull request) and what its Sessions cost, by kind. While the Feature builds (`building`), its running Session has no ledger line yet, so the total is of the Sessions done so far and the running one's cost waits for its end, as the page's heading says.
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
		html`<section class="wf-card" aria-labelledby="about"><h2 id="about">This build</h2>`,
		facts.length === 0 ? html`` : html`<dl class="wf-sum">${joinHtml(facts)}</dl>`,
		steps === '' ? html`` : html`<h3>Steps</h3>${steps}`,
		html`<h3>Cost</h3>`,
		sessions.length === 0
			? html`<p class="wm-line">No Session has ended yet${building ? ': 1 is running, and its cost is known when it ends' : ''}.</p>`
			: html`<table class="lb-cost"><tbody>${rows}</tbody><tfoot><tr><th scope="row">${total}${spent}</th><td>${escape(dollars(costOf(sessions)))}</td></tr></tfoot></table>${running}`,
		html`</section>`
	]);
}
