// The run view of a Feature's Logbook page: the parts of its build left to right as a map (its start, each Ticket, the Steps, the Review and its rounds, the draft pull request and the fixes after it), each with how it stands, its Sessions and what they cost; a table of the same; the open part's entries under the map; and a side with what the build is and what it cost. The Logbook's own list of every entry stays under it.
import { resumes } from './build-cost.js';
import type { BuildState, LatestBuild } from './builds.js';
import {
	sessionsOfItems,
	type LoggedSession,
	type LogbookItem,
	type LogbookView,
	type ReviewPass
} from './logbook-reader.js';
import { reviewOutcome } from './logbook-text.js';
import type { LogbookEntry } from './logbook.js';
import { escapeHtml as escape } from './markdown.js';
import type { Building } from './status.js';
import { BUILD_STATE_WORDS } from './ui-fleet.js';
import { arrowSvg, keyOf, loopSvg, mapRegion, n, nameLines, viewSwitchHead } from './ui-map.js';
import { dollars, elapsed, KIND_TEXT } from './view-text.js';
import { WORKFLOWS_PATH } from './ui-workflows.js';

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
	| 'conflicts';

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
}

// The live build's step, as the part it works in.
function liveKey(doing: Building): string {
	if (doing.ticket !== null && ['build', 'quick', 'rerun', 'fix'].includes(doing.step)) {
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
	return own[doing.step] ?? `step:${doing.step}`;
}

const PART_NAME: Readonly<Record<Exclude<PartKind, 'ticket' | 'step'>, string>> = {
	start: 'Start',
	preflight: 'Preflight',
	review: 'Review',
	reviewRounds: 'Review rounds',
	pull: 'Draft pull request',
	feedback: 'Feedback round',
	pullChecks: 'Pull-check fix',
	conflicts: 'Conflict fix'
};

function partOfKey(key: string): { kind: PartKind; name: string } {
	if (key.startsWith('ticket:')) return { kind: 'ticket', name: `Ticket #${key.slice(7)}` };
	if (key.startsWith('step:')) return { kind: 'step', name: key.slice(5) };
	const kind = key as Exclude<PartKind, 'ticket' | 'step'>;
	return { kind, name: PART_NAME[kind] };
}

// Which part a decision is about; null for one that belongs where the build already is, as a Signal or a pause.
function entryKey(e: LogbookEntry, current: string | null): string | null {
	switch (e.kind) {
		case 'buildStarted':
		case 'setup':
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
		case 'fixStopped':
			return e.ticket === undefined ? null : `ticket:${e.ticket}`;
		case 'stepVerdict':
			return `step:${e.step}`;
		case 'review':
		case 'reviewSkipped':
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
				said: `quick check red, Quick round ${String(e.round)} of ${String(e.rounds)}`
			};
		case 'checkRed':
			return {
				state: 'neutral',
				said: `check red, fix round ${String(e.round)} of ${String(e.rounds)}`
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
			return { state: 'neutral', said: `fix rounds ended: ${e.cause}` };
		case 'thrownAway':
			return { state: 'failed', said: 'thrown away' };
		case 'stepVerdict':
			return e.verdict === 'done'
				? { state: 'done', said: 'done' }
				: { state: 'failed', said: e.verdict === 'unmet' ? 'condition unmet' : 'not done' };
		case 'preflight':
			return e.answer === null
				? { state: 'neutral', said: 'no answer' }
				: { state: 'done', said: `answered ${e.answer}` };
		case 'review':
			if (e.verdict === null) return { state: 'failed', said: 'did not finish' };
			return e.verdict === 'approve'
				? { state: 'done', said: 'approved' }
				: { state: 'neutral', said: 'asked for changes' };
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
	book.items.forEach((item, at) => {
		if (item.kind === 'session') {
			into(sessionKey(item.session, current, reviewed), item, at);
			if (item.session.kind === 'review') reviewed = true;
			return;
		}
		// a Review of axes is one item of the Review part, whose standing it sets
		if (item.kind === 'review') {
			into('review', item, at);
			reviewed = true;
			const part = parts.get('review');
			if (part !== undefined) Object.assign(part, reviewStanding(item.review));
			return;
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
	});
	for (const part of parts.values()) {
		if (part.said !== '') continue;
		// a part with Sessions only, as a build before the Logbook kept decisions: its last Session's outcome
		const last = [...part.items].reverse().find((i) => i.item.kind === 'session')?.item;
		part.said = last?.kind === 'session' ? last.session.outcome : '';
	}
	if (live !== null) {
		const key = liveKey(live);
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

const sessionsWord = (count: number) => (count === 1 ? '1 Session' : `${String(count)} Sessions`);

// How a part stands in words: a failure the build got past also says what came of it.
const saidText = (part: Part) => (part.then === null ? part.said : `${part.said}, ${part.then}`);

// A part that ran no Session, such as Start or the draft pull request: it has no Session figures to show, so it says so once instead of a zero of each.
const idle = (part: Part, sessions: readonly LoggedSession[]) =>
	part.state !== 'live' && sessions.length === 0;

// A part's Sessions, cost and time, as its panel and its row say them. The part building now also has its running Session, which the ledger has no line for until it ends: it counts as running, its time ticks from when its step began, and its cost waits for its end, so no zero stands for it.
function sessionsText(part: Part, sessions: readonly LoggedSession[]): string {
	if (part.state !== 'live') return String(sessions.length);
	return sessions.length === 0 ? '1 running' : `${String(sessions.length)} done, 1 running`;
}

function costText(part: Part, sessions: readonly LoggedSession[]): string {
	if (part.state !== 'live') return dollars(costOf(sessions));
	return sessions.length === 0
		? 'known when it ends'
		: `${dollars(costOf(sessions))}, more when it ends`;
}

// `none` is what a part with no time in Sessions says.
function timeHtml(part: Part, sessions: readonly LoggedSession[], none: string): string {
	const time = timeOf(sessions);
	const done = time === 0 ? none : elapsed(time);
	if (part.state !== 'live' || part.since === undefined) return done;
	const running = `<time data-since="${escape(part.since)}"></time> running`;
	return sessions.length === 0 ? running : `${elapsed(time)} done, ${running}`;
}

// The map box's last line: its Sessions and their cost, or that its Session is running.
function noteText(part: Part, sessions: readonly LoggedSession[]): string {
	if (part.state === 'live') {
		return sessions.length === 0 ? 'Session running' : `${String(sessions.length)} done, 1 running`;
	}
	return sessions.length === 0
		? 'no Session'
		: `${sessionsWord(sessions.length)} · ${dollars(costOf(sessions))}`;
}

// How many text lines a part's box holds: its name, how it stands, what came of a failure the build got past, and its Sessions.
const boxLines = (part: Part) => nameLines(part.name).length + (part.then === null ? 2 : 3);

// The rounds a part went round, as its loop says them: a Ticket's Quick rounds and fix rounds, another part's Sessions past its first, or else its visits.
function roundsText(part: Part): string | null {
	const sessions = sessionsIn(part);
	if (part.kind === 'ticket') {
		const count = (kind: LoggedSession['kind'], word: string) => {
			const n = sessions.filter((s) => s.kind === kind).length;
			return n === 0 ? [] : [`${String(n)} ${word}${n === 1 ? '' : 's'}`];
		};
		const rounds = [...count('quick', 'Quick round'), ...count('fix', 'fix round')];
		if (rounds.length > 0) return rounds.join(', ');
	} else if (roundsIn(part) > 1) {
		return `${String(roundsIn(part))} rounds`;
	}
	return part.visits > 1 ? `×${String(part.visits)} visits` : null;
}

// A part's mark, centred on (cx, cy): a filled disc for done, a half-filled ring for building, a disc with a bang for handed to a person, a ring with a cross for failed, a small dot for anything else. Each a shape of its own, so no hue alone tells them apart.
export function stateMark(state: PartState, cx: number, cy: number): string {
	const c = `cx="${n(cx)}" cy="${n(cy)}"`;
	switch (state) {
		case 'done':
			return `<circle class="lb-done" ${c} r="5"/>`;
		case 'live':
			return (
				`<circle class="lb-live" ${c} r="4.5"/>` +
				`<path class="lb-live-half" d="M${n(cx)} ${n(cy - 4.5)}A4.5 4.5 0 0 1 ${n(cx)} ${n(cy + 4.5)}Z"/>`
			);
		case 'handed':
			return (
				`<circle class="lb-handed" ${c} r="5.5"/>` +
				`<path class="lb-bang" d="M${n(cx)} ${n(cy - 3)}V${n(cy + 0.5)}M${n(cx)} ${n(cy + 2.2)}V${n(cy + 2.8)}"/>`
			);
		case 'failed':
			return (
				`<circle class="lb-failed" ${c} r="4.5"/>` +
				`<path class="lb-cross" d="M${n(cx - 2)} ${n(cy - 2)}L${n(cx + 2)} ${n(cy + 2)}M${n(cx + 2)} ${n(cy - 2)}L${n(cx - 2)} ${n(cy + 2)}"/>`
			);
		default:
			return `<circle class="lb-neutral" ${c} r="3"/>`;
	}
}

// A mark on its own, for a line of text: a small SVG of the one shape.
export const stateIcon = (state: PartState) =>
	`<svg class="wf-mark" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true" focusable="false">${stateMark(state, 7, 7)}</svg>`;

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
const stateClass = (part: Part) => `lb-is-${part.state}${part.past ? ' lb-past' : ''}`;

// The id of a part's detail on the page.
const partId = (at: number) => `part-${String(at + 1)}`;

function partBox(part: Part, x: number, top: number, height: number, id: string): string {
	const sessions = sessionsIn(part);
	const names = nameLines(part.name);
	const lines = [
		...names.map((text) => ({ cls: 'wm-name', text })),
		{ cls: 'wm-who', text: part.then === null ? part.said : `${part.said},` },
		...(part.then === null ? [] : [{ cls: 'wm-who wm-then', text: part.then }]),
		{ cls: 'wm-note', text: noteText(part, sessions) }
	];
	const base = (i: number) => top + PAD + 12 + i * LINE;
	const spans = lines
		.map(({ cls, text }, i) => {
			const space = i < lines.length - 1 ? ' ' : '';
			const left = cls.startsWith('wm-who') ? x + PAD + MARK_W : x + PAD;
			return `<tspan class="${cls}" x="${n(left)}" y="${n(base(i))}">${escape(text)}${space}</tspan>`;
		})
		.join('');
	const group = ` class="${stateClass(part)}${part.state === 'live' ? ' lb-now' : ''}"`;
	// the part in flight wears a dashed ring just outside its box, which runs round it while the build works
	const run =
		part.state === 'live'
			? `<rect class="wm-run" x="${n(x - RUN_GAP + 0.5)}" y="${n(top - RUN_GAP + 0.5)}" width="${n(BOX_W + RUN_GAP * 2 - 1)}" height="${n(height + RUN_GAP * 2 - 1)}" rx="9" pathLength="100"/>`
			: '';
	return (
		`<g${group}><a href="#${id}" data-box="${id}"><title>${escape(part.name)}</title>` +
		run +
		`<rect class="wm-box" x="${n(x + 0.5)}" y="${n(top + 0.5)}" width="${n(BOX_W - 1)}" height="${n(height - 1)}" rx="6"/>` +
		stateMark(part.state, x + PAD + 5, base(names.length) - 4) +
		`<text>${spans}</text></a></g>`
	);
}

function mapSvg(parts: readonly Part[]): string {
	const height = PAD * 2 + Math.max(...parts.map(boxLines)) * LINE;
	const looped = parts.some((p) => roundsText(p) !== null);
	const top = looped ? LOOPS_TOP : BARE_TOP;
	const mid = top + height / 2;
	const xs = parts.map((_, i) => i * PITCH);
	const flows: string[] = [];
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
	return (
		`<svg class="wm-svg" role="group" aria-label="The parts of the build" viewBox="0 0 ${n(width)} ${n(total)}" width="${n(width)}" height="${n(total)}" focusable="false">` +
		flows.join('') +
		loops.join('') +
		parts.map((p, i) => partBox(p, xs[i] ?? 0, top, height, partId(i))).join('') +
		'</svg>'
	);
}

// The parts as a table, a row per part, for a narrow page or a reader who wants it in rows.
function tableHtml(parts: readonly Part[]): string {
	const rows = parts
		.map((p, i) => {
			const sessions = sessionsIn(p);
			return (
				`<tr class="${stateClass(p)}"><td><a href="#${partId(i)}" data-box="${partId(i)}">${escape(p.name)}</a></td>` +
				`<td>${stateIcon(p.state)} ${escape(saidText(p))}</td>` +
				(idle(p, sessions)
					? '<td>none</td><td></td><td></td>'
					: `<td>${sessionsText(p, sessions)}</td><td>${costText(p, sessions)}</td><td>${timeHtml(p, sessions, '')}</td>`) +
				`<td>${escape(roundsText(p) ?? '')}</td></tr>`
			);
		})
		.join('');
	return (
		'<div class="scroll wf-table lb-table"><table><thead><tr><th>Part</th><th>State</th><th>Sessions</th><th>Cost</th><th>Time</th><th>Rounds</th></tr></thead>' +
		`<tbody>${rows}</tbody></table></div>`
	);
}

// The legend: each state's mark and its words, and the loop.
function legendHtml(): string {
	const item = (state: PartState, text: string) => `<li>${stateIcon(state)}${text}</li>`;
	return (
		'<div class="wf-key">' +
		keyOf(
			'<ul class="wf-legend" aria-label="Legend">' +
				item('live', 'Building now') +
				item('done', 'Done') +
				item('handed', 'Handed back') +
				item('failed', 'Did not pass') +
				item('neutral', 'Started or in between') +
				'<li><span class="wf-loop-key" aria-hidden="true"></span>Went round again</li>' +
				'</ul>'
		) +
		'</div>'
	);
}

// What the page draws a part's entries with: the Logbook's own lines, keyed apart from the full list so a fold keeps its own state.
export type EntriesHtml = (items: Part['items'], key: string) => string;

function partPanel(part: Part, at: number, open: boolean, entries: EntriesHtml): string {
	const sessions = sessionsIn(part);
	const field = (label: string, value: string) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
	const rounds = roundsText(part);
	const list =
		part.items.length === 0
			? '<p class="empty">The Logbook has nothing for this part yet: its Session is running.</p>'
			: `<ol class="book" aria-label="Entries of ${escape(part.name)}">${entries(part.items, `m${String(at)}`)}</ol>`;
	return (
		`<section class="wf-box" id="${partId(at)}" aria-label="${escape(part.name)}"${open ? '' : ' hidden'}>` +
		`<h3>${escape(part.name)}</h3>` +
		`<p class="wf-box-who">${stateIcon(part.state)}${escape(saidText(part))}</p>` +
		'<dl class="wf-facts">' +
		(idle(part, sessions)
			? field('Sessions', 'none, so no cost') +
				(rounds === null ? '' : field('Rounds', escape(rounds)))
			: field('Sessions', sessionsText(part, sessions)) +
				field('Cost', costText(part, sessions)) +
				field('Time in Sessions', timeHtml(part, sessions, 'none')) +
				field('Rounds', escape(rounds ?? '1'))) +
		'</dl>' +
		list +
		'</section>'
	);
}

// The part a page opens on: the one building now, else the last failure that ended the build, else the last.
const openAt = (parts: readonly Part[]) => {
	const live = parts.findIndex((p) => p.state === 'live');
	if (live >= 0) return live;
	const ended = parts.findLastIndex((p) => p.state === 'failed' && !p.past);
	return ended >= 0 ? ended : parts.length - 1;
};

// The run card: the map of the build's parts, the table of the same, the legend, and the open part's entries.
export function runCard(parts: readonly Part[], entries: EntriesHtml): string {
	if (parts.length === 0) return '';
	const open = openAt(parts);
	return (
		`<section class="wf-card wf-loop" aria-labelledby="run" data-view="map" data-first="${partId(open)}">` +
		viewSwitchHead('run', 'The build', 'the build') +
		mapRegion(mapSvg(parts)) +
		tableHtml(parts) +
		legendHtml() +
		`<div class="wf-boxes">${parts.map((p, i) => partPanel(p, i, i === open, entries)).join('')}</div>` +
		'</section>'
	);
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
	liveText: string | null,
	ring = '',
	answer = '',
	stranded = ''
): string {
	if (liveText !== null) {
		return `<p class="lb-standing lb-is-live">${ring === '' ? stateIcon('live') : ring}<strong>Building now</strong> <span>${liveText}</span></p>`;
	}
	// a run that took the Feature ended without an outcome: it waits on the person, whatever its last decision says
	if (stranded !== '' && parts.length > 0)
		return `<p class="lb-standing lb-is-handed">${stateIcon('handed')}<strong>Waiting on you</strong> <span>${stranded}</span></p>`;
	if (latest === null || parts.length === 0) return '';
	const { state } = latest;
	if (state === 'building') return '';
	const mark = ENDED_MARK[state];
	let said = escape(latest.reason ?? '').replace(/`([^`]*)`/g, '<code>$1</code>');
	if (state === 'draftOpened') {
		const url = latest.pullUrl;
		said =
			url !== null && /^https:\/\//.test(url)
				? `Draft pull request opened <a class="ext" href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(url.replace(/^https:\/\//, ''))}</a>`
				: 'Draft pull request opened';
	}
	// a Build handed back carries the Answer its Board card gives, so the fix is on the Logbook too
	const act = state === 'handedBack' ? answer : '';
	return `<p class="lb-standing lb-is-${mark}">${stateIcon(mark)}<strong>${BUILD_STATE_WORDS[state]}</strong>${said === '' ? '' : ` <span>${said}</span>`}${act}</p>`;
}

// The side card: what the build is (how it started, its branch, its Workflow, its pull request) and what its Sessions cost, by kind. While the Feature builds (`building`), its running Session has no ledger line yet, so the total is of the Sessions done so far and the running one's cost waits for its end, as the page's heading says.
export function aboutCard(
	book: LogbookView,
	stamp: (at: string) => string,
	building = false
): string {
	const sessions = sessionsOfItems(book.items);
	const decisions = book.items.flatMap((i) => (i.kind === 'decision' ? [i.entry] : []));
	const started = decisions.find((e) => e.kind === 'buildStarted');
	const pull = [...decisions].reverse().find((e) => e.kind === 'pullOpened');
	const field = (label: string, value: string, cls = '') =>
		`<div${cls === '' ? '' : ` class="${cls}"`}><dt>${label}</dt><dd>${value}</dd></div>`;
	const facts: string[] = [];
	if (started?.kind === 'buildStarted') {
		facts.push(field('Started', stamp(started.at)));
		facts.push(field('By', started.by === 'go' ? 'the Go' : 'a request for changes'));
		facts.push(field('Branch', `<code>${escape(started.branch)}</code>`, 'wf-wide'));
		const workflow =
			started.workflow === null
				? '<span class="wf-none">none</span>'
				: `<a href="${WORKFLOWS_PATH}">${escape(started.workflow)}</a>`;
		facts.push(field('Workflow', workflow));
	}
	if (pull?.kind === 'pullOpened' && /^https:\/\//.test(pull.url)) {
		facts.push(
			field(
				'Pull request',
				`<a class="ext" href="${escape(pull.url)}" target="_blank" rel="noopener noreferrer">${escape(pull.url.replace(/^https:\/\//, ''))}</a>`,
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
	const rows = [...kinds.entries()]
		.map(
			([kind, { count, usd }]) =>
				`<tr><td>${escape(KIND_TEXT[kind])} <span>× ${String(count)}</span></td><td>${dollars(usd)}</td></tr>`
		)
		.join('');
	const time = timeOf(sessions);
	const total = building ? 'Total so far' : 'Total';
	const spent = time === 0 ? '' : `, ${elapsed(time)} in Sessions${building ? ' done' : ''}`;
	const running = building
		? '<p class="wm-line">1 Session running: its cost is known when it ends.</p>'
		: '';
	return (
		'<section class="wf-card" aria-labelledby="about"><h2 id="about">This build</h2>' +
		(facts.length === 0 ? '' : `<dl class="wf-sum">${facts.join('')}</dl>`) +
		'<h3>Cost</h3>' +
		(sessions.length === 0
			? `<p class="wm-line">No Session has ended yet${building ? ': 1 is running, and its cost is known when it ends' : ''}.</p>`
			: `<table class="lb-cost"><tbody>${rows}</tbody><tfoot><tr><th scope="row">${total}${spent}</th><td>${dollars(costOf(sessions))}</td></tr></tfoot></table>${running}`) +
		'</section>'
	);
}
