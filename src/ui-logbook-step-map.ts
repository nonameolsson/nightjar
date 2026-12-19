// A Step that goes round as the Logbook map draws it, as it draws the Review (src/ui-logbook-review-map.ts): one part, a header line over a column per round with how many items it left, an "again" arrow between two rounds, and a dashed slot for each round it may still run, up to its limit. A loop of Sessions is columns, one per round; a loop inside one Session stays an arc over its box (DESIGN.md).
import { escape, html, joinHtml, type Html } from './html.js';
import {
	bold,
	markIcon,
	markSvg,
	roundTitle,
	TONE_CLASS,
	type Said,
	type Slot
} from './ui-logbook-review-map.js';
import type { StepModel, StepRoundOf } from './ui-logbook-step.js';
import { arrowSvg, n, textWidth, wrapLines } from './ui-map.js';

const SMALL = 12;
const PAD = 10;
const LINE = 16;
const MARK_W = 16;
// a round's column: its inner pad, its least width and its height (the title, then one row with its mark and word)
const COL_PAD = 8;
const COL_MIN = 112;
const COL_H = 46;
// the gap between two columns, which holds the "again" arrow
const AGAIN_W = 56;
const ARROW_Y = 30;

// What a round says, as its mark and word: running now, done (its condition held), the items it left, or how it ended without saying. The same marks as the Review's: the grey loop is asked again.
export function roundSaid(round: StepRoundOf): Said {
	switch (round.state) {
		case 'running':
			return { mark: 'reading', word: 'running', tone: 'live' };
		case 'met':
			return { mark: 'done', word: 'done', tone: 'ok' };
		case 'left': {
			const left = round.left ?? 0;
			return {
				mark: 'loop',
				word: left === 0 ? 'again' : `${String(left)} left`,
				tone: 'plain'
			};
		}
		case 'failed':
			return { mark: 'cross', word: 'did not finish', tone: 'fault' };
		case 'paused':
			return { mark: 'dot', word: 'paused', tone: 'quiet' };
		case 'stopped':
			return { mark: 'dot', word: 'stopped', tone: 'quiet' };
		case 'ran':
			return { mark: 'dot', word: 'ran', tone: 'quiet' };
	}
}

// The rounds the Step may still run while it is in flight, each a dashed slot that says what it waits on: it runs again only if items are left.
export function stepSlotsOf(model: StepModel): Slot[] {
	if (model.end.kind !== 'inFlight' || model.limit === null) return [];
	const slots: Slot[] = [];
	for (let round = model.rounds.length + 1; round <= model.limit; round += 1) {
		slots.push({ kind: 'slot', title: roundTitle(round, model.limit), line: 'if items left' });
	}
	return slots;
}

// What the header of a Step part says now: the round that runs, how it ended and in which round.
export function stepSaid(model: StepModel): string | null {
	const last = model.rounds.at(-1);
	const of = model.limit === null ? '' : ` of ${String(model.limit)}`;
	const rounds = (count: number) => `${String(count)} ${count === 1 ? 'round' : 'rounds'}`;
	switch (model.end.kind) {
		case 'inFlight':
			return last === undefined
				? 'running'
				: last.state === 'running'
					? `running round ${String(last.round)}${of}`
					: `after round ${String(last.round)}${of}, going again`;
		case 'done':
			return last === undefined ? 'done' : `done in ${rounds(last.round)}`;
		case 'unmet':
			return `condition unmet after ${rounds(last?.round ?? model.limit ?? 1)}`;
		case 'undone':
			return last === undefined ? 'not done' : `not done after ${rounds(last.round)}`;
		case 'unsettled':
			return null;
	}
}

// What the header of a Step part carries beyond the model: its name, how it stands in words, its cost and its mark
export interface StepHead {
	readonly name: string;
	readonly said: string;
	readonly note: string;
	readonly mark: (cx: number, cy: number) => Html;
}

export interface StepDrawing {
	readonly width: number;
	readonly height: number;
	// the part's box, its header and its columns, its left at `x` and its top at `top`: all of it inside the part's link
	readonly body: (x: number, top: number) => Html;
}

type Column =
	{ readonly kind: 'round'; readonly round: StepRoundOf; readonly title: string } | Slot;

export function stepDrawing(model: StepModel, head: StepHead): StepDrawing {
	const of = model.limit;
	const slots = stepSlotsOf(model);
	const columns: Column[] = [
		...model.rounds.map((round): Column => ({
			kind: 'round',
			round,
			title: roundTitle(round.round, of)
		})),
		...slots
	];
	const colW = Math.ceil(
		Math.max(
			COL_MIN,
			...model.rounds.map((r) => {
				const said = roundSaid(r);
				return COL_PAD * 2 + MARK_W + textWidth(said.word, SMALL, bold(said.tone));
			}),
			...columns.map((c) => COL_PAD * 2 + textWidth(c.title, SMALL, true)),
			...slots.map((s) => COL_PAD * 2 + textWidth(s.line ?? '', SMALL))
		)
	);
	const gaps = Math.max(0, columns.length - 1);
	const width = Math.max(140, PAD * 2 + columns.length * colW + gaps * AGAIN_W);
	const saidLines = wrapLines(head.said, SMALL, width - PAD * 2 - MARK_W, 3, true);
	const nameY = PAD + 12;
	const saidY = (i: number) => nameY + LINE * (i + 1);
	const noteY = saidY(saidLines.length);
	const colTop = noteY + 12;
	const height = colTop + COL_H + PAD;
	const body = (x: number, top: number): Html => {
		const parts: Html[] = [
			html`<rect class="wm-box" x="${n(x + 0.5)}" y="${n(top + 0.5)}" width="${n(width - 1)}" height="${n(height - 1)}" rx="6"/>`,
			html`<text class="wm-name" x="${n(x + PAD)}" y="${n(top + nameY)}">${escape(head.name)}</text>`,
			head.mark(x + PAD + 5, top + saidY(0) - 4),
			html`<text class="wm-who wm-said">${joinHtml(saidLines.map((line, i) => html`<tspan x="${n(x + PAD + MARK_W)}" y="${n(top + saidY(i))}">${escape(line)}</tspan>`))}</text>`,
			html`<text class="wm-note" x="${n(x + PAD)}" y="${n(top + noteY)}">${escape(head.note)}</text>`
		];
		const cy = top + colTop;
		for (const [i, col] of columns.entries()) {
			const cx = x + PAD + i * (colW + AGAIN_W);
			parts.push(columnSvg(col, cx, cy, colW));
			const next = columns[i + 1];
			if (next === undefined) continue;
			const gapX = cx + colW;
			const again = html`${arrowSvg(gapX, gapX + AGAIN_W, cy + ARROW_Y)}<text class="wm-loop" x="${n(gapX + AGAIN_W / 2)}" y="${n(cy + ARROW_Y - 6)}" text-anchor="middle">again</text>`;
			parts.push(next.kind === 'slot' ? html`<g class="wm-ahead">${again}</g>` : again);
		}
		return joinHtml(parts);
	};
	return { width, height, body };
}

function columnSvg(col: Column, x: number, top: number, w: number): Html {
	if (col.kind === 'slot') {
		return joinHtml([
			html`<g class="wm-col wm-slot"><rect class="wm-slot-box" x="${n(x + 0.5)}" y="${n(top + 0.5)}" width="${n(w - 1)}" height="${n(COL_H - 1)}" rx="5"/>`,
			html`<text class="wm-slot-t" x="${n(x + COL_PAD)}" y="${n(top + 17)}">${escape(col.title)}</text>`,
			col.line === null
				? html``
				: html`<text class="wm-slot-t" x="${n(x + COL_PAD)}" y="${n(top + 33)}">${escape(col.line)}</text>`,
			html`</g>`
		]);
	}
	const said = roundSaid(col.round);
	const y = top + 37;
	return joinHtml([
		html`<g class="wm-col" data-round="${col.round.round}"><rect class="wm-round" x="${n(x + 0.5)}" y="${n(top + 0.5)}" width="${n(w - 1)}" height="${n(COL_H - 1)}" rx="5"/>`,
		html`<text class="wm-rnd" x="${n(x + COL_PAD)}" y="${n(top + 17)}">${escape(col.title)}</text>`,
		html`<g class="wm-axis" data-mark="${said.mark}">`,
		markSvg(said.mark, x + COL_PAD + 5, y - 4),
		html`<text class="${TONE_CLASS[said.tone]}" x="${n(x + COL_PAD + MARK_W)}" y="${n(y)}">${escape(said.word)}</text></g></g>`
	]);
}

// The Step as a list for a phone, in the order it ran: a row for each round with its mark and word, and a dashed row for each round it may still run. The round in flight is the only one ringed.
export function stepStack(model: StepModel): Html {
	const rows: Html[] = [];
	for (const r of model.rounds) {
		const said = roundSaid(r);
		const on = r.state === 'running';
		rows.push(
			html`<li class="lb-rr${on ? ' lb-here' : ''}"${on ? html` aria-current="step"` : html``}><span class="lb-rrs"><span class="lb-rn">${escape(roundTitle(r.round, model.limit))}</span><span class="lb-ax2">${markIcon(said.mark)}<b>${escape(said.word)}</b></span></span></li>`
		);
	}
	for (const slot of stepSlotsOf(model)) {
		rows.push(
			html`<li class="lb-slotrow"><span class="lb-rn">${escape(slot.title)}</span>${slot.line === null ? html`` : html`<span class="lb-ax2">${escape(slot.line)}</span>`}</li>`
		);
	}
	return html`<ol class="lb-rows" aria-label="Rounds of the Step">${joinHtml(rows)}</ol>`;
}
