// The drawing a map of `nightjar ui` is made of, shared by a Workflow's page and a Feature's Logbook: boxes left to right joined by arrows, a dashed line over the top for a box that goes round again, a Map and Table switch, and the script that opens a box's detail under the map.
import { escapeHtml as escape } from './markdown.js';

// A number for an SVG attribute, to a tenth.
export const n = (value: number) => String(Math.round(value * 10) / 10);

// What a page's marks mean, under Key: open on a person's first visit, then folded unless they opened it last (KEY_SCRIPT), and kept across a live swap.
export const keyOf = (legend: string) =>
	`<details class="key" data-key="key"><summary>Key</summary>${legend}</details>`;

// Every page's Key opens on a person's first visit, which notes it as seen and shut, so it no longer pushes the cards down on the next one; after that it keeps the fold they last chose, one choice for every page, in local storage. Each read and write is wrapped, so the page works without it. The Keys on a page fold together.
export const KEY_SCRIPT = `
(() => {
	let keyOpen = true;
	try {
		const kept = localStorage.getItem('nightjar-key');
		if (kept === 'open' || kept === 'shut') keyOpen = kept === 'open';
		else localStorage.setItem('nightjar-key', 'shut');
	} catch {}
	const keys = () => Array.from(document.querySelectorAll('details.key'));
	const applyKey = () => { for (const d of keys()) if (d.open !== keyOpen) d.open = keyOpen; };
	if (document.addEventListener) document.addEventListener('toggle', (e) => {
		const d = e.target;
		if (!d || !d.matches || !d.matches('details.key') || d.open === keyOpen) return;
		keyOpen = d.open;
		try { localStorage.setItem('nightjar-key', keyOpen ? 'open' : 'shut'); } catch {}
		applyKey();
	}, true);
	applyKey();
	// a live swap brings the Key again as the server draws it
	const panels = document.getElementById ? document.getElementById('panels') : null;
	if (panels && typeof MutationObserver === 'function') new MutationObserver(applyKey).observe(panels, { childList: true });
})();
`;

// A build in flight, as a ring that fills by its Tickets built out of all, from the top round to the right: the mark is the measure, and never fuller than the count. A fainter arc runs round the track to say the build is moving. No Tickets, no ring.
export function progressRing(built: number, total: number): string {
	if (total <= 0) return '';
	const share = Math.min(1, Math.max(0, built / total));
	const said = `${String(built)} of ${String(total)} ${total === 1 ? 'Ticket' : 'Tickets'} built`;
	const done =
		share === 0
			? ''
			: `<circle class="ring-done" cx="7" cy="7" r="5" pathLength="100" stroke-dasharray="${n(share * 100)} 100" transform="rotate(-90 7 7)"/>`;
	return (
		`<svg class="ring" viewBox="0 0 14 14" width="14" height="14" role="img" aria-label="${said}">` +
		`<circle class="ring-track" cx="7" cy="7" r="5"/><circle class="ring-run" cx="7" cy="7" r="5" pathLength="100" stroke-dasharray="24 76"/>${done}</svg>`
	);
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

// The line from `x1` to `x2` along `y`, with its arrowhead.
export function arrowSvg(x1: number, x2: number, y: number): string {
	return `<path class="wm-flow" d="M${n(x1)} ${n(y)}H${n(x2 - 5)}"/><path class="wm-head" d="M${n(x2 - 6)} ${n(y - 4)}V${n(y + 4)}L${n(x2)} ${n(y)}Z"/>`;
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
export function loopSvg({ start, end, top, y, text, off }: Loop): string {
	const dotted = off ? ' wm-return-off' : '';
	const head = off ? 'wm-head-off' : 'wm-return-head';
	return (
		`<path class="wm-return${dotted}" d="M${n(start)} ${n(top)}V${n(y)}H${n(end)}V${n(top - 6)}"/>` +
		`<path class="${head}" d="M${n(end - 4)} ${n(top - 6)}L${n(end)} ${n(top)}L${n(end + 4)} ${n(top - 6)}Z"/>` +
		`<text class="wm-loop" x="${n((start + end) / 2)}" y="${n(y - 6)}" text-anchor="middle">${escape(text)}</text>`
	);
}

// A card's head: its heading, and the switch between the map and the table, the map shown first.
export function viewSwitchHead(id: string, heading: string, what: string): string {
	return (
		`<div class="wf-card-head"><h2 id="${id}">${heading}</h2>` +
		`<div class="wf-views" role="group" aria-label="Show ${what} as">` +
		'<button type="button" data-show="table" aria-pressed="false">Table</button>' +
		'<button type="button" data-show="map" aria-pressed="true">Map</button></div></div>'
	);
}

// The map in a region of its own that scrolls sideways, so the page never does, and a keyboard reaches.
export const mapRegion = (svg: string) =>
	`<div class="wf-map" tabindex="0" role="region" aria-label="The map, scrolls sideways">${svg}</div>`;

// Following a box's link, in the drawing, the table or a list, opens its detail under the map and marks its box; the Map and Table switch shows one or the other. What the person chose is kept, so `mapRestore()` puts it back after a live page's content comes again.
export const MAP_SCRIPT = `
let mapChosen = null;
let mapView = null;
const mapLoop = () => document.querySelector('.wf-loop');
// whether the map runs on past the region's left or right edge, which fades it on that side
function mapEdge() {
	const region = document.querySelector('.wf-map');
	if (!region) return;
	region.classList.toggle('wf-less', region.scrollLeft > 1);
	region.classList.toggle('wf-more', region.scrollWidth - 1 > region.scrollLeft + region.clientWidth);
}
// scrolls the map sideways so the open box shows clear of the edges' fades, in the middle of the region, unless it shows already
function mapReveal() {
	const region = document.querySelector('.wf-map');
	const box = region ? region.querySelector('a.wm-on') : null;
	if (!region || !box) return;
	const b = box.getBoundingClientRect();
	const r = region.getBoundingClientRect();
	const fade = 56;
	const clipped = (r.left + fade > b.left && region.scrollLeft > 1) || (b.right > r.right - fade && region.scrollWidth - 1 > region.scrollLeft + region.clientWidth);
	if (clipped) region.scrollLeft += b.left + b.width / 2 - (r.left + r.width / 2);
	mapEdge();
}
function mapSelect(id, reveal = true) {
	const loop = mapLoop();
	const panel = id ? document.getElementById(id) : null;
	if (!loop || !panel || !panel.classList.contains('wf-box')) return false;
	for (const p of loop.querySelectorAll('.wf-box')) p.hidden = p !== panel;
	for (const a of document.querySelectorAll('[data-box]')) {
		const on = a.dataset.box === id;
		a.classList.toggle('wm-on', on);
		if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
	}
	if (reveal) {
		// a box the person picks brings its detail in; a live swap keeps it still
		panel.classList.remove('wf-in');
		void panel.offsetWidth;
		panel.classList.add('wf-in');
		mapReveal();
	}
	return true;
}
function mapShow(view) {
	const loop = mapLoop();
	if (!loop) return;
	loop.dataset.view = view;
	for (const x of loop.querySelectorAll('button[data-show]')) x.setAttribute('aria-pressed', String(x.dataset.show === view));
}
// after a live page's content comes again: the view and the open box the person chose, and the map's sideways scroll where it was
function mapRestore(x) {
	if (mapView) mapShow(mapView);
	const loop = mapLoop();
	const kept = typeof x === 'number';
	if (!mapSelect(mapChosen, !kept) && loop) mapSelect(loop.dataset.first, !kept);
	const region = document.querySelector('.wf-map');
	if (region && kept) region.scrollLeft = x;
	mapEdge();
}
document.addEventListener('click', (e) => {
	const a = e.target instanceof Element ? e.target.closest('a[data-box]') : null;
	if (a && mapSelect(a.dataset.box)) {
		e.preventDefault();
		mapChosen = a.dataset.box;
		history.replaceState(null, '', '#' + encodeURIComponent(a.dataset.box));
	}
	const b = e.target instanceof Element ? e.target.closest('button[data-show]') : null;
	if (b) {
		mapView = b.dataset.show;
		mapShow(mapView);
	}
});
document.addEventListener('scroll', (e) => {
	if (e.target instanceof Element && e.target.classList.contains('wf-map')) mapEdge();
}, true);
addEventListener('resize', mapEdge);
addEventListener('hashchange', () => {
	const id = decodeURIComponent(location.hash.slice(1));
	if (mapSelect(id)) mapChosen = id;
});
const mapHash = decodeURIComponent(location.hash.slice(1));
if (mapSelect(mapHash)) mapChosen = mapHash;
else mapRestore();
`;
