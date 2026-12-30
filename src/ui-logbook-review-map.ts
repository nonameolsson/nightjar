// The Review of one run as the Logbook map draws it: one part, a header line over a column per round, the fix between two rounds as a chip on the arrow, and a dashed slot for each round not yet run, up to its limit. A loop of Sessions is drawn as columns, one per round; a loop inside one Session stays an arc over its box (DESIGN.md).
import { escape, html, joinHtml, type Html } from './html.js';
import { AXIS_NAMES, REVIEW_AXES, type ReviewAxis } from './prompt.js';
import {
	fixLastOf,
	stepsOf,
	type ReviewFix,
	type ReviewModel,
	type ReviewRoundOf,
	type RoundAxis,
	type RoundIssue
} from './ui-logbook-review.js';
import { arrowSvg, n, textWidth, wrapLines } from './ui-map.js';

// The map's text: 12px for every word in a round, as for a box's lines
const SMALL = 12;
const PAD = 10;
const LINE = 16;
const MARK_W = 16;
// a round's column: its inner pad, its least width, and the height of an axis's row
const COL_PAD = 8;
const COL_MIN = 156;
// the most the latest round widens to, so its issue text wraps in two lines of about 40 characters
const LATEST_MAX = 264;
const ROW = 20;
const ISSUE_LINE = 15;
// the gap between two columns, which holds the fix chip
const FIX_W = 64;
// the issues of an axis the latest round shows, each in at most two lines; the rest open with the round
const ISSUES_SHOWN = 2;
const ISSUE_LINES = 2;
// where the arrow and its fix chip run, down from a column's top
const ARROW_Y = 27;

// The Building mark: a ring half filled. Where it `turns` (the part in flight on the map) its half is a thick stroke round the centre, which the stylesheet turns in 1.6s, and holds still under reduced motion.
export function liveMark(cx: number, cy: number, turns = false): Html {
	const ring = html`<circle class="lb-live" cx="${n(cx)}" cy="${n(cy)}" r="4.5"/>`;
	return turns
		? html`${ring}<circle class="lb-turn" cx="${n(cx)}" cy="${n(cy)}" r="2.25" pathLength="100" stroke-dasharray="50 50"/>`
		: html`${ring}<path class="lb-live-half" d="M${n(cx)} ${n(cy - 4.5)}A4.5 4.5 0 0 1 ${n(cx)} ${n(cy + 4.5)}Z"/>`;
}

// How an axis or an issue is marked: approved Built's disc, an issue a Session can fix the grey loop (asked again), a person's issue Waiting on you's amber diamond, an axis reading the turning Building mark, one that did not finish Fault's ring with a cross, and anything else a small grey dot.
export type MarkKind = 'done' | 'loop' | 'yours' | 'reading' | 'cross' | 'dot';

export function markSvg(kind: MarkKind, cx: number, cy: number, size = 1): Html {
	const c = html`cx="${n(cx)}" cy="${n(cy)}"`;
	switch (kind) {
		case 'done':
			return html`<circle class="lb-done" ${c} r="${n(4.5 * size)}"/>`;
		case 'reading':
			// still: of the marks of one part in flight only its header's turns (Quiet Motion Rule: motion says where a thing went, once)
			return liveMark(cx, cy);
		case 'yours': {
			const r = 5 * size;
			return html`<path class="lb-yours" d="M${n(cx)} ${n(cy - r)}L${n(cx + r)} ${n(cy)}L${n(cx)} ${n(cy + r)}L${n(cx - r)} ${n(cy)}Z"/>`;
		}
		case 'loop': {
			// a ring with its end turned into an arrowhead: the round comes back to it
			const r = 4 * size;
			const ex = cx + r * 0.5;
			const ey = cy - r * 0.866;
			const h = 2 * size;
			// one group, so the arc and its arrowhead move about one centre when the mark arrives
			return html`<g class="lb-loopmark"><path class="lb-loop" d="M${n(cx + r)} ${n(cy)}A${n(r)} ${n(r)} 0 1 1 ${n(ex)} ${n(ey)}"/><path class="lb-loop-head" d="M${n(ex + h * 0.866)} ${n(ey + h * 0.5)}L${n(ex - h * 0.5)} ${n(ey + h * 0.866)}L${n(ex + h * 0.5)} ${n(ey - h * 0.866)}Z"/></g>`;
		}
		case 'cross': {
			const r = 4.5 * size;
			const d = 2 * size;
			return joinHtml([
				html`<circle class="lb-failed" ${c} r="${n(r)}"/>`,
				html`<path class="lb-cross" d="M${n(cx - d)} ${n(cy - d)}L${n(cx + d)} ${n(cy + d)}M${n(cx + d)} ${n(cy - d)}L${n(cx - d)} ${n(cy + d)}"/>`
			]);
		}
		default:
			return html`<circle class="lb-neutral" ${c} r="${n(3 * size)}"/>`;
	}
}

// A mark in a line of text: a small SVG of the one shape.
export const markIcon = (kind: MarkKind) =>
	html`<svg class="lb-mk" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true" focusable="false">${markSvg(kind, 7, 7)}</svg>`;

// The tone of a word: approved in Built green, yours in amber, reading in Blue Ink, a fault in red, the rest in Ink or Muted.
export type Tone = 'ok' | 'ask' | 'live' | 'fault' | 'plain' | 'quiet';

export interface Said {
	readonly mark: MarkKind;
	readonly word: string;
	readonly tone: Tone;
}

export const bold = (tone: Tone) => tone === 'ok' || tone === 'ask';

// What an axis of a round says, as its mark and word. An issue that is the person's makes the axis theirs: it wears the amber diamond and says yours; issues a Session can fix wear the grey loop and are counted.
export function axisSaid(a: RoundAxis): Said {
	switch (a.state) {
		case 'reading':
			return { mark: 'reading', word: 'reading', tone: 'live' };
		case 'approved':
			return { mark: 'done', word: 'approved', tone: 'ok' };
		case 'changes': {
			const person = a.issues.filter((i) => i.fix === 'person').length;
			const agent = a.issues.length - person;
			if (person > 0) {
				const yours = person === 1 ? 'yours' : `${String(person)} yours`;
				return {
					mark: 'yours',
					word:
						agent > 0 ? `${yours} + ${String(agent)} ${agent === 1 ? 'issue' : 'issues'}` : yours,
					tone: 'ask'
				};
			}
			return {
				mark: 'loop',
				word: agent === 0 ? 'changes' : `${String(agent)} ${agent === 1 ? 'issue' : 'issues'}`,
				tone: 'plain'
			};
		}
		case 'unfinished':
			return { mark: 'cross', word: 'did not finish', tone: 'fault' };
		case 'paused':
			return { mark: 'dot', word: 'paused', tone: 'quiet' };
		case 'skipped':
			return { mark: 'dot', word: 'skipped', tone: 'quiet' };
		case 'none':
			return { mark: 'dot', word: 'not run', tone: 'quiet' };
	}
}

// What a fix chip says under its pill: what it took on, that it runs, or how it ended. It never says fixed: the next round says whether they are.
export function fixSaid(fix: ReviewFix): Said {
	switch (fix.state) {
		case 'running':
			return { mark: 'reading', word: 'running', tone: 'live' };
		case 'done':
			// where the Logbook holds no round right before it, what it took on is not known, and the chip does not make up a count
			return {
				mark: 'dot',
				word: fix.taken === null ? 'done' : `took ${String(fix.taken)}`,
				tone: 'quiet'
			};
		case 'failed':
			return { mark: 'cross', word: 'failed', tone: 'fault' };
		case 'paused':
			return { mark: 'dot', word: 'paused', tone: 'quiet' };
		case 'stopped':
			return { mark: 'dot', word: 'stopped', tone: 'quiet' };
	}
}

// An acceptance criterion the Spec axis found nothing to show, or one whose only test passes without the change: the issue Nightjar makes of it (src/prompt.ts, `unverifiedIssue`). The latest round counts these in one line under Spec, and an opened round lists them apart.
export const isCriterion = (i: RoundIssue) =>
	i.axis === 'spec' &&
	i.problem.startsWith('Acceptance criterion of ') &&
	// a criterion that is not met is an issue of its own, never counted as unverified
	!/^Acceptance criterion of #\S+ is not met:/.test(i.problem);

// The line under Spec that counts its unverified criteria: "1 criterion unverified"
export const criteriaLine = (count: number) =>
	`${String(count)} ${count === 1 ? 'criterion' : 'criteria'} unverified`;

// One issue line of the latest round: its mark by who clears it, and its text in at most two lines
interface IssueLines {
	readonly issue: RoundIssue;
	readonly lines: readonly string[];
}

// An axis's row in a column, down from the column's top: its baseline, its issue lines' baselines, and the line that counts the rest
interface Row {
	readonly axis: ReviewAxis;
	readonly y: number;
	readonly issues: readonly { readonly at: IssueLines; readonly ys: readonly number[] }[];
	readonly more: number | null;
	// the baseline of the line that counts Spec's unverified criteria
	readonly criteria: number | null;
}

// A round not yet run, drawn as a dashed slot with what it waits on
export interface Slot {
	readonly kind: 'slot';
	readonly title: string;
	readonly line: string | null;
}

// A round drawn as a column, or a slot
type Column =
	| {
			readonly kind: 'round';
			readonly round: ReviewRoundOf;
			readonly title: string;
			// the issues it shows under each axis's row: the latest round's only
			readonly issues: Readonly<Record<ReviewAxis, readonly IssueLines[]>>;
			// how many of an axis's issues it does not show, its criteria aside
			readonly more: Readonly<Record<ReviewAxis, number>>;
			// how many of an axis's issues are unverified criteria, which the latest round counts in one line
			readonly criteria: Readonly<Record<ReviewAxis, number>>;
	  }
	| Slot;

// What the part draws under its header, left to right, each at `x` from the part's left: a column (a round or a slot, by its index), a fix in the gap after the round it follows (`onward` where something comes after it), or a plain arrow between two columns with no fix (`ahead` where it leads to a slot)
type Placed =
	| { readonly kind: 'col'; readonly i: number; readonly x: number }
	| { readonly kind: 'fix'; readonly fix: ReviewFix; readonly x: number; readonly onward: boolean }
	| { readonly kind: 'arrow'; readonly x: number; readonly ahead: boolean };

// The header of a Review part: what it says now, its cost, and its mark
export interface ReviewHead {
	readonly said: string;
	readonly note: string;
	readonly mark: (cx: number, cy: number) => Html;
}

// Where a Review's rounds and fixes open: the id its entries' panels take (`<prefix>-round-N`, `<prefix>-fix-N`, the address `#review-round-1` for the first run's Review) and the id of the part's own panel, which a closed round gives the page back to.
export interface ReviewIds {
	readonly prefix: string;
	readonly part: string;
}

export const roundIdOf = (ids: ReviewIds, round: number) => `${ids.prefix}-round-${String(round)}`;
export const fixIdOf = (ids: ReviewIds, fix: number) => `${ids.prefix}-fix-${String(fix)}`;

// What a round says in a word, as its control names it: approved, changes asked, or how it did not come to a verdict.
export function roundWord(round: ReviewRoundOf): string {
	const states = REVIEW_AXES.map((a) => round.axes[a].state);
	if (states.includes('reading')) return 'reading';
	if (round.verdict === 'approve') return 'approved';
	if (round.verdict === 'changes') return 'changes asked';
	return states.includes('paused') ? 'paused' : 'no verdict';
}

// What a round's control is named: the round's own title as it reads on the map, then what each axis says, so a screen reader hears what a sighted reader sees and a voice-control user can say "Round 2 of 3".
export function roundLabel(round: ReviewRoundOf, title: string): string {
	const axes = REVIEW_AXES.map((a) => `${AXIS_NAMES[a]} ${axisSaid(round.axes[a]).word}`);
	return `${title}: ${axes.join(', ')}. Open its entries`;
}

// What a fix says in a word or two, as its control names it.
export function fixWord(fix: ReviewFix): string {
	const said = fixSaid(fix).word;
	if (fix.state !== 'done') return said;
	return fix.taken === null
		? `${said}, its issues not logged`
		: `${said} ${fix.taken === 1 ? 'issue' : 'issues'}`;
}

// Of the issues a fix was given, how many it took on: "took 1 of 2 issues", or, where the Logbook holds no round right before it, that it does not say
export function takenLine(fix: ReviewFix): string {
	if (fix.given === null || fix.taken === null)
		return 'the issues it was given are not in the Logbook';
	return `took ${String(fix.taken)} of ${String(fix.given.length)} ${fix.given.length === 1 ? 'issue' : 'issues'}`;
}

// The attributes of a control that opens a round's or a fix's entries: a button, reached by Tab in the order the part is drawn, that says what it opens and whether it is open. `data-open` is the panel's id and `data-part` the part's own panel (src/browser/map.ts).
function openAttrs(id: string, part: string, label: string): Html {
	return html`role="button" tabindex="0" aria-expanded="false" aria-controls="${escape(id)}" aria-label="${escape(label)}" data-open="${escape(id)}" data-part="${escape(part)}"`;
}

export interface ReviewDrawing {
	readonly width: number;
	readonly height: number;
	// the part's box, its name, how it stands and its cost, its left at `x` and its top at `top`: the part's link wraps it
	readonly body: (x: number, top: number) => Html;
	// the rounds, the fixes between them and the arrows, drawn over the box and outside the part's link: each round and each fix is a button of its own
	readonly controls: (x: number, top: number) => Html;
}

export const roundTitle = (round: number, of: number | null) =>
	of === null ? `Round ${String(round)}` : `Round ${String(round)} of ${String(of)}`;

// The rounds the Review may still run while it is in flight, each a dashed slot with what it waits on: the first after a fix that runs says it runs after it; each other runs only if the round before it asks.
export function slotsOf(model: ReviewModel): Slot[] {
	if (model.end.kind !== 'inFlight' || model.limit === null) return [];
	const of = model.limit + 1;
	const ran = model.rounds.length;
	const fixLast = fixLastOf(model);
	const fixing = fixLast?.state === 'running';
	const slots: Slot[] = [];
	for (let round = ran + 1; round <= of; round += 1) {
		const line =
			round === ran + 1 && fixing
				? `runs after fix ${String(fixLast.fix)}`
				: round > 1
					? `only if round ${String(round - 1)} asks`
					: null;
		slots.push({ kind: 'slot', title: roundTitle(round, of), line });
	}
	return slots;
}

// The Review of one run as one part: its header (the part's name, its mark and what it says now, its cost) over a column per round with Standards above Spec, each with its mark and word; the latest round also shows its issues. A fix sits between two rounds as a chip; a round not yet run is a dashed slot. Every line is measured, so none runs past its box.
export function reviewDrawing(model: ReviewModel, head: ReviewHead, ids: ReviewIds): ReviewDrawing {
	const of = model.limit === null ? null : model.limit + 1;
	const latest = model.rounds.length - 1;
	const issueWidth = (w: number) => w - COL_PAD * 2 - MARK_W + 2;
	// the columns' width: the widest row of any, and never less than the least
	const rowWidth = (a: RoundAxis) => {
		const said = axisSaid(a);
		return (
			COL_PAD * 2 +
			MARK_W +
			textWidth(AXIS_NAMES[a.axis], SMALL) +
			10 +
			textWidth(said.word, SMALL, bold(said.tone))
		);
	};
	const slots = slotsOf(model);
	const colW = Math.ceil(
		Math.max(
			COL_MIN,
			...model.rounds.flatMap((r) => REVIEW_AXES.map((a) => rowWidth(r.axes[a]))),
			...[...model.rounds.map((r) => roundTitle(r.round, of)), ...slots.map((s) => s.title)].map(
				(t) => COL_PAD * 2 + textWidth(t, SMALL, true)
			),
			...slots.map((s) => COL_PAD * 2 + textWidth(s.line ?? '', SMALL))
		)
	);
	// the latest round is the one that shows its issues, so it takes the room they need, up to a cap; an earlier round shows only its rows and keeps the least
	const latestRound = model.rounds.at(-1);
	// an axis's issues shown one by one: its unverified criteria are counted in a line of their own
	const listed = (a: RoundAxis) => a.issues.filter((i) => !isCriterion(i));
	const issueNeed = Math.max(
		0,
		...REVIEW_AXES.flatMap((a) => {
			if (latestRound === undefined) return [];
			const criteria = latestRound.axes[a].issues.filter(isCriterion).length;
			return [
				...listed(latestRound.axes[a])
					.slice(0, ISSUES_SHOWN)
					.map((i) => textWidth(i.problem, SMALL)),
				criteria === 0 ? 0 : textWidth(criteriaLine(criteria), SMALL)
			];
		})
	);
	const latestW = Math.min(
		LATEST_MAX,
		Math.max(colW, Math.ceil(issueNeed) + COL_PAD * 2 + MARK_W - 2)
	);
	const columns: Column[] = [
		...model.rounds.map((round, i): Column => {
			const issues: Record<ReviewAxis, IssueLines[]> = { standards: [], spec: [] };
			const more: Record<ReviewAxis, number> = { standards: 0, spec: 0 };
			const criteria: Record<ReviewAxis, number> = { standards: 0, spec: 0 };
			if (i === latest) {
				for (const a of REVIEW_AXES) {
					const all = listed(round.axes[a]);
					issues[a] = all.slice(0, ISSUES_SHOWN).map((issue) => ({
						issue,
						lines: wrapLines(issue.problem, SMALL, issueWidth(latestW), ISSUE_LINES)
					}));
					more[a] = Math.max(0, all.length - ISSUES_SHOWN);
					criteria[a] = round.axes[a].issues.length - all.length;
				}
			}
			return { kind: 'round', round, title: roundTitle(round.round, of), issues, more, criteria };
		}),
		...slots
	];
	// each column's rows, down from its top: the title, then each axis's row and the issue lines under it
	const layout = (col: Column): { rows: Row[]; height: number } => {
		if (col.kind === 'slot') return { rows: [], height: col.line === null ? 30 : 46 };
		let y = 17;
		const rows: Row[] = [];
		for (const a of REVIEW_AXES) {
			y += ROW;
			const at = y;
			const issues = col.issues[a].map((lines) => ({
				at: lines,
				ys: lines.lines.map(() => (y += ISSUE_LINE))
			}));
			const more = col.more[a] > 0 ? (y += ISSUE_LINE) : null;
			const criteria = col.criteria[a] > 0 ? (y += ISSUE_LINE) : null;
			rows.push({ axis: a, y: at, issues, more, criteria });
		}
		return { rows, height: y + 9 };
	};
	const laid = columns.map(layout);
	// each round is as tall as its own rows, top-aligned so the arrows and chips line up; a dashed slot is as tall as the earlier rounds, never as the latest one's issues
	const earlier = Math.max(0, ...laid.slice(0, Math.max(0, latest)).map((l) => l.height));
	const heights = columns.map((col, i) =>
		col.kind === 'slot' ? Math.max(laid[i]?.height ?? 0, earlier) : (laid[i]?.height ?? 0)
	);
	const widths = columns.map((_, i) => (i === latest ? latestW : colW));
	// the rounds and fixes in the order they were logged, then the slots still to run, each from the part's own left: a fix in a gap of its own, so one this run resumed stands before round 1 and one that ended the Review after the last round; between two columns with no fix, an arrow
	const placed: Placed[] = [];
	const sequence: ({ kind: 'col'; i: number } | { kind: 'fix'; fix: ReviewFix })[] = [];
	let ranSoFar = 0;
	for (const step of stepsOf(model))
		sequence.push(step.kind === 'round' ? { kind: 'col', i: ranSoFar++ } : step);
	for (let i = model.rounds.length; i < columns.length; i += 1) sequence.push({ kind: 'col', i });
	let edge = PAD;
	for (const [j, step] of sequence.entries()) {
		if (step.kind === 'fix') {
			placed.push({ kind: 'fix', fix: step.fix, x: edge, onward: j < sequence.length - 1 });
			edge += FIX_W;
			continue;
		}
		if (sequence[j - 1]?.kind === 'col') {
			placed.push({ kind: 'arrow', x: edge, ahead: columns[step.i]?.kind === 'slot' });
			edge += FIX_W;
		}
		placed.push({ kind: 'col', i: step.i, x: edge });
		edge += widths[step.i] ?? colW;
	}
	const colH = Math.max(...heights);
	const width = Math.max(140, edge + PAD);
	const saidLines = wrapLines(head.said, SMALL, width - PAD * 2 - MARK_W, 3, true);
	// the header: the name, then what it says, then its cost; the columns under it
	const nameY = PAD + 12;
	const saidY = (i: number) => nameY + LINE * (i + 1);
	const noteY = saidY(saidLines.length);
	const colTop = noteY + 12;
	const height = colTop + colH + PAD;
	const body = (x: number, top: number): Html => {
		const parts: Html[] = [
			html`<rect class="wm-box" x="${n(x + 0.5)}" y="${n(top + 0.5)}" width="${n(width - 1)}" height="${n(height - 1)}" rx="6"/>`,
			html`<text class="wm-name" x="${n(x + PAD)}" y="${n(top + nameY)}">Review</text>`,
			head.mark(x + PAD + 5, top + saidY(0) - 4),
			html`<text class="wm-who wm-said">${joinHtml(saidLines.map((line, i) => html`<tspan x="${n(x + PAD + MARK_W)}" y="${n(top + saidY(i))}">${escape(line)}</tspan>`))}</text>`,
			html`<text class="wm-note" x="${n(x + PAD)}" y="${n(top + noteY)}">${escape(head.note)}</text>`
		];
		return joinHtml(parts);
	};
	// in the order Tab reaches them, the order they ran: round 1, fix 1, round 2, fix 2
	const controls = (x: number, top: number): Html => {
		const cy = top + colTop;
		const parts = placed.map((p): Html => {
			const at = x + p.x;
			if (p.kind === 'fix') return fixSvg(p.fix, at, cy + ARROW_Y, p.onward, ids);
			if (p.kind === 'arrow')
				return p.ahead
					? html`<g class="wm-ahead">${arrowSvg(at, at + FIX_W, cy + ARROW_Y)}</g>`
					: arrowSvg(at, at + FIX_W, cy + ARROW_Y);
			const col = columns[p.i];
			if (col === undefined) return html``;
			return columnSvg(
				col,
				laid[p.i]?.rows ?? [],
				at,
				cy,
				widths[p.i] ?? colW,
				heights[p.i] ?? colH,
				p.i === latest,
				ids
			);
		});
		return joinHtml(parts);
	};
	return { width, height, body, controls };
}

export const TONE_CLASS = {
	ok: 'wm-w lb-w-ok',
	ask: 'wm-w lb-w-ask',
	live: 'wm-w lb-w-live',
	fault: 'wm-w lb-w-fault',
	plain: 'wm-w',
	quiet: 'wm-w lb-w-quiet'
} as const satisfies Readonly<Record<Tone, string>>;

function columnSvg(
	col: Column,
	rows: readonly Row[],
	x: number,
	top: number,
	w: number,
	h: number,
	latest: boolean,
	ids: ReviewIds
): Html {
	if (col.kind === 'slot') {
		return joinHtml([
			html`<g class="wm-col wm-slot"><rect class="wm-slot-box" x="${n(x + 0.5)}" y="${n(top + 0.5)}" width="${n(w - 1)}" height="${n(h - 1)}" rx="5"/>`,
			html`<text class="wm-slot-t" x="${n(x + COL_PAD)}" y="${n(top + 17)}">${escape(col.title)}</text>`,
			col.line === null
				? html``
				: html`<text class="wm-slot-t" x="${n(x + COL_PAD)}" y="${n(top + 33)}">${escape(col.line)}</text>`,
			html`</g>`
		]);
	}
	const parts: Html[] = [
		html`<g class="wm-col${latest ? ' wm-latest' : ''}" data-round="${col.round.round}" ${openAttrs(roundIdOf(ids, col.round.round), ids.part, roundLabel(col.round, col.title))}><rect class="wm-round" x="${n(x + 0.5)}" y="${n(top + 0.5)}" width="${n(w - 1)}" height="${n(h - 1)}" rx="5"/>`,
		html`<text class="wm-rnd" x="${n(x + COL_PAD)}" y="${n(top + 17)}">${escape(col.title)}</text>`
	];
	for (const row of rows) {
		const said = axisSaid(col.round.axes[row.axis]);
		const y = top + row.y;
		parts.push(
			html`<g class="wm-axis" data-axis="${row.axis}" data-mark="${said.mark}">`,
			markSvg(said.mark, x + COL_PAD + 5, y - 4),
			html`<text class="wm-ax" x="${n(x + COL_PAD + MARK_W)}" y="${n(y)}">${escape(AXIS_NAMES[row.axis])}</text>`,
			html`<text class="${TONE_CLASS[said.tone]}" x="${n(x + w - COL_PAD)}" y="${n(y)}" text-anchor="end">${escape(said.word)}</text></g>`
		);
		for (const { at, ys } of row.issues) {
			const kind: MarkKind = at.issue.fix === 'person' ? 'yours' : 'loop';
			parts.push(
				html`<g class="wm-iss" data-fix="${at.issue.fix}"><title>${escape(at.issue.problem)}</title>`,
				markSvg(kind, x + COL_PAD + 5, top + (ys[0] ?? 0) - 4, 1),
				html`<text class="wm-issue">${joinHtml(at.lines.map((line, i) => html`<tspan x="${n(x + COL_PAD + MARK_W)}" y="${n(top + (ys[i] ?? 0))}">${escape(line)}</tspan>`))}</text></g>`
			);
		}
		if (row.more !== null) {
			parts.push(
				html`<text class="wm-issue" x="${n(x + COL_PAD + MARK_W)}" y="${n(top + row.more)}">${escape(`and ${String(col.more[row.axis])} more`)}</text>`
			);
		}
		// Spec's unverified criteria, counted in one line, marked by who clears them as an issue is: the grey loop where a fix takes them on, the amber diamond where one is the person's
		if (row.criteria !== null) {
			const fix = col.round.axes[row.axis].issues.some((i) => isCriterion(i) && i.fix === 'person')
				? 'person'
				: 'agent';
			const line =
				wrapLines(
					criteriaLine(col.criteria[row.axis]),
					SMALL,
					w - COL_PAD * 2 - MARK_W + 2,
					1
				)[0] ?? '';
			parts.push(
				html`<g class="wm-iss wm-crit" data-fix="${fix}">`,
				markSvg(fix === 'person' ? 'yours' : 'loop', x + COL_PAD + 5, top + row.criteria - 4, 1),
				html`<text class="wm-issue" x="${n(x + COL_PAD + MARK_W)}" y="${n(top + row.criteria)}">${escape(line)}</text></g>`
			);
		}
	}
	parts.push(html`</g>`);
	return joinHtml(parts);
}

// A fix between two rounds: "fix N" in a pill on the arrow, and under it what it took on, that it runs, or how it ended. A fix with no round after it draws no arrowhead, as nothing follows it.
function fixSvg(fix: ReviewFix, x: number, y: number, onward: boolean, ids: ReviewIds): Html {
	const label = `fix ${String(fix.fix)}`;
	const pillW = Math.ceil(textWidth(label, SMALL, true) + 14);
	const mid = x + FIX_W / 2;
	const said = fixSaid(fix);
	const marked = said.mark === 'cross' || said.mark === 'reading';
	const wordW = textWidth(said.word, SMALL, bold(said.tone));
	const wordX = marked ? mid - (wordW + 14) / 2 + 14 : mid - wordW / 2;
	return joinHtml([
		html`<g class="wm-fix wm-fix-${fix.state}" data-fix="${fix.fix}" ${openAttrs(fixIdOf(ids, fix.fix), ids.part, `Review fix ${String(fix.fix)}: ${fixWord(fix)}. Open its entries`)}>`,
		// under a pointer the chip says what its short word counts: of the issues it was given, how many it took on
		fix.state === 'done' ? html`<title>${escape(takenLine(fix))}</title>` : html``,
		// the pill's whole gap is its target, so a click on the arrow opens it too
		html`<rect class="wm-hit" x="${n(x)}" y="${n(y - 14)}" width="${FIX_W}" height="48"/>`,
		onward
			? arrowSvg(x, x + FIX_W, y)
			: html`<path class="wm-flow" d="M${n(x)} ${n(y)}H${n(mid - pillW / 2)}"/>`,
		html`<rect class="wm-pill" x="${n(mid - pillW / 2)}" y="${n(y - 9)}" width="${n(pillW)}" height="18" rx="9"/>`,
		html`<text class="wm-pill-t" x="${n(mid)}" y="${n(y + 4)}" text-anchor="middle">${escape(label)}</text>`,
		marked ? markSvg(said.mark, wordX - 9, y + 20, 0.8) : html``,
		html`<text class="${TONE_CLASS[said.tone]}" x="${n(wordX)}" y="${n(y + 24)}">${escape(said.word)}</text>`,
		html`</g>`
	]);
}
