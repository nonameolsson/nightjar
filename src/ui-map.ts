// The drawing a map of `nightjar ui` is made of, shared by a Workflow's page and a Feature's Logbook: boxes left to right joined by arrows, a dashed line over the top for a box that goes round again, a Map and Table switch, and the script that opens a box's detail under the map.
import { browserScript } from './browser-script.js';
import { escape, html, joinHtml, type Html } from './html.js';

// A number for an SVG attribute, to a tenth.
export const n = (value: number): Html => html`${Math.round(value * 10) / 10}`;

// A build in flight, as a ring that fills by its Tickets built out of all, from the top round to the right: the mark is the measure, and never fuller than the count. A fainter arc runs round the track to say the build is moving. No Tickets, no ring.
export function progressRing(built: number, total: number): Html {
	if (total <= 0) return html``;
	const share = Math.min(1, Math.max(0, built / total));
	const said = html`${built} of ${total} ${total === 1 ? 'Ticket' : 'Tickets'} built`;
	const done =
		share === 0
			? html``
			: html`<circle class="ring-done" cx="7" cy="7" r="5" pathLength="100" stroke-dasharray="${n(share * 100)} 100" transform="rotate(-90 7 7)"/>`;
	return joinHtml([
		html`<svg class="ring" viewBox="0 0 14 14" width="14" height="14" role="img" aria-label="${said}">`,
		html`<circle class="ring-track" cx="7" cy="7" r="5"/><circle class="ring-run" cx="7" cy="7" r="5" pathLength="100" stroke-dasharray="24 76"/>${done}</svg>`
	]);
}

// the characters of a 13px name that fit on one line of a 140-wide box
export const FITS = 16;
// a name takes at most two lines in its box; the whole name is in its detail
const NAME_LINES = 2;

// A name broken into lines that fit a box, at spaces where it can be, else mid-word.
export function wrap(text: string, fits = FITS): string[] {
	const lines: string[] = [];
	let line = '';
	for (const word of text.split(/\s+/).filter((w) => w !== '')) {
		let rest = word;
		while (rest.length > fits) {
			if (line !== '') lines.push(line);
			lines.push(rest.slice(0, fits));
			line = '';
			rest = rest.slice(fits);
		}
		const next = line === '' ? rest : `${line} ${rest}`;
		if (next.length > fits) {
			lines.push(line);
			line = rest;
		} else {
			line = next;
		}
	}
	if (line !== '') lines.push(line);
	return lines.length === 0 ? [''] : lines;
}

// A name in at most two lines, the second ending in an ellipsis when it runs on.
export function nameLines(name: string): string[] {
	const lines = wrap(name);
	if (lines.length <= NAME_LINES) return lines;
	const kept = lines.slice(0, NAME_LINES);
	const last = kept[NAME_LINES - 1] ?? '';
	kept[NAME_LINES - 1] = `${last.slice(0, FITS - 1)}…`;
	return kept;
}

// How wide each character is, in thousandths of an em: Helvetica's widths, which `textWidth` widens to the widest face the page draws in, so a line measured by them errs toward room. A character not listed counts as an M's width.
const each = (chars: string, width: number) =>
	Object.fromEntries(Array.from(chars, (c) => [c, width]));
const EM_WIDTHS: Readonly<Record<string, number>> = {
	...each('abdeghnopqu0123456789#$?_', 556),
	...each('cksvxyz', 500),
	...each('ijl|', 222),
	...each(' ftI!.,:;/\\[]', 278),
	...each('r()-', 333),
	...each('ABEKPSVXY&', 667),
	...each('CDHNRUw', 722),
	...each('FTZJL', 611),
	...each('GOQ', 778),
	...each('mM', 833),
	W: 944,
	'@': 1015,
	'%': 889,
	'"': 355,
	"'": 191,
	'’': 222,
	'‘': 222,
	'…': 1000,
	'·': 278,
	'×': 584,
	'+': 584,
	'=': 584,
	'<': 584,
	'>': 584
};

// How much wider than Helvetica the widest face the page draws in runs: Inter, which some systems name as their system sans, and a little less Dusk's Schibsted Grotesk
const WIDEST = 1.08;
const WIDEST_BOLD = 1.1;

// How wide a line of text draws at `px`, its weight 600 when `bold`, in the map's units.
export function textWidth(text: string, px: number, bold = false): number {
	let em = 0;
	for (const c of text) em += EM_WIDTHS[c] ?? 833;
	return (em / 1000) * px * (bold ? WIDEST_BOLD : WIDEST);
}

// A line cut to fit `width`, ending in an ellipsis where it was cut.
export function fitLine(text: string, px: number, width: number, bold = false): string {
	if (textWidth(text, px, bold) <= width) return text;
	const chars = Array.from(text);
	while (chars.length > 0 && textWidth(`${chars.join('').trimEnd()}…`, px, bold) > width)
		chars.pop();
	return `${chars.join('').trimEnd()}…`;
}

// Text broken into at most `most` lines that each fit `width`, at spaces where it can be, the last ending in an ellipsis where the text runs on.
export function wrapLines(
	text: string,
	px: number,
	width: number,
	most: number,
	bold = false
): string[] {
	const words = text.split(/\s+/).filter((w) => w !== '');
	if (most <= 1) return [fitLine(words.join(' '), px, width, bold)];
	const lines: string[] = [];
	let line = '';
	for (const [i, word] of words.entries()) {
		const next = line === '' ? word : `${line} ${word}`;
		if (textWidth(next, px, bold) <= width) {
			line = next;
			continue;
		}
		if (line !== '') lines.push(fitLine(line, px, width, bold));
		line = word;
		if (lines.length === most - 1) {
			// the last line takes the rest, cut where it runs past the box
			lines.push(fitLine(words.slice(i).join(' '), px, width, bold));
			return lines;
		}
	}
	if (line !== '') lines.push(fitLine(line, px, width, bold));
	return lines.length === 0 ? [''] : lines;
}

// The line from `x1` to `x2` along `y`, with its arrowhead.
export function arrowSvg(x1: number, x2: number, y: number): Html {
	return html`<path class="wm-flow" d="M${n(x1)} ${n(y)}H${n(x2 - 5)}"/><path class="wm-head" d="M${n(x2 - 6)} ${n(y - 4)}V${n(y + 4)}L${n(x2)} ${n(y)}Z"/>`;
}

// Where a loop runs: out of the top of a box at `start`, up to `y`, over to `end` and down into the box whose top is at `top`.
export interface Loop {
	readonly start: number;
	readonly end: number;
	readonly top: number;
	readonly y: number;
	readonly text: string;
	// a round on a box that is off is dotted, with a hollow head
	readonly off: boolean;
}

// A dashed line back over the top, with its words over it.
export function loopSvg({ start, end, top, y, text, off }: Loop): Html {
	const dotted = off ? ' wm-return-off' : '';
	const head = off ? 'wm-head-off' : 'wm-return-head';
	return joinHtml([
		html`<path class="wm-return${dotted}" d="M${n(start)} ${n(top)}V${n(y)}H${n(end)}V${n(top - 6)}"/>`,
		html`<path class="${head}" d="M${n(end - 4)} ${n(top - 6)}L${n(end)} ${n(top)}L${n(end + 4)} ${n(top - 6)}Z"/>`,
		html`<text class="wm-loop" x="${n((start + end) / 2)}" y="${n(y - 6)}" text-anchor="middle">${escape(text)}</text>`
	]);
}

// A card's head: its heading, and the switch between the map and the table, the map shown first.
export function viewSwitchHead(id: Html, heading: Html, what: Html): Html {
	return joinHtml([
		html`<div class="wf-card-head"><h2 id="${id}">${heading}</h2>`,
		html`<div class="wf-views" role="group" aria-label="Show ${what} as">`,
		html`<button type="button" data-show="table" aria-pressed="false">Table</button>`,
		html`<button type="button" data-show="map" aria-pressed="true">Map</button></div></div>`
	]);
}

// The map in a region of its own that scrolls sideways, so the page never does, and a keyboard reaches. `label` names it where the map knows where the build is: by the part in flight.
export const mapRegion = (svg: Html, label: Html = html`The map, scrolls sideways`) =>
	html`<div class="wf-map" tabindex="0" role="region" aria-label="${label}">${svg}</div>`;

// Following a box's link, in the drawing, the table or a list, opens its detail under the map and marks its box; the Map and Table switch shows one or the other. What the person chose is kept, so `mapRestore()` puts it back after a live page's content comes again.
export const MAP_SCRIPT = browserScript('map');
