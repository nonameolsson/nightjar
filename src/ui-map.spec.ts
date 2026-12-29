import { html } from './html.js';
import { createContext, runInContext, Script } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
	arrowSvg,
	fitLine,
	loopSvg,
	MAP_SCRIPT,
	mapRegion,
	nameLines,
	progressRing,
	textWidth,
	viewSwitchHead,
	wrap,
	wrapLines
} from './ui-map.js';

describe('the drawing a map is made of', () => {
	it('breaks a name at spaces to fit a box, mid-word only when one word is too long', () => {
		expect(wrap('Build each Ticket')).toEqual(['Build each', 'Ticket']);
		expect(wrap('Pull-check fix')).toEqual(['Pull-check fix']);
		expect(wrap('abcdefghijklmnopqrstuvwxyz')).toEqual(['abcdefghijklmnop', 'qrstuvwxyz']);
		expect(wrap('')).toEqual(['']);
	});

	it('measures a line by its characters, and cuts or wraps it to fit a width, never past it', () => {
		expect(textWidth('iii', 12)).toBeLessThan(textWidth('mmm', 12));
		expect(textWidth('Review', 13, true)).toBeGreaterThan(textWidth('Review', 13));
		expect(fitLine('approved', 12, 200)).toBe('approved');
		const cut = fitLine('the access token is written to the log', 12, 80);
		expect(cut).toMatch(/…$/);
		expect(textWidth(cut, 12)).toBeLessThanOrEqual(80);
		const lines = wrapLines('the access token is written to the log on every sign-in', 12, 90, 2);
		expect(lines).toHaveLength(2);
		expect(lines[1]).toMatch(/…$/);
		for (const line of lines) expect(textWidth(line, 12)).toBeLessThanOrEqual(90);
		expect(wrapLines('fix 1 done', 12, 200, 3)).toEqual(['fix 1 done']);
		expect(wrapLines('one two', 12, 200, 1)).toEqual(['one two']);
		expect(wrapLines('', 12, 200, 2)).toEqual(['']);
	});

	it('measures a line at least as wide as Inter draws it, the widest of the page’s faces', () => {
		expect(textWidth('a', 1000)).toBeCloseTo(556 * 1.08);
		expect(textWidth('a', 1000, true)).toBeCloseTo(556 * 1.1);
	});

	it('keeps a name to two lines, the second ending in an ellipsis when it runs on', () => {
		const lines = nameLines('Read every screen of the app against the design system');
		expect(lines).toHaveLength(2);
		expect(lines[1]).toMatch(/…$/);
		expect(nameLines('Review')).toEqual(['Review']);
	});

	it('draws an arrow to its end, and a loop dashed, or dotted with a hollow head when it is off, with its words over it', () => {
		expect(arrowSvg(0, 32, 10)).toBe(
			'<path class="wm-flow" d="M0 10H27"/><path class="wm-head" d="M26 6V14L32 10Z"/>'
		);
		const on = loopSvg({
			start: 112,
			end: 28,
			top: 46,
			y: 30,
			text: 'up to 2 <rounds>',
			off: false
		});
		expect(on).toContain('<path class="wm-return" d="M112 46V30H28V40"/>');
		expect(on).toContain('<path class="wm-return-head"');
		expect(on).toContain('>up to 2 &#60;rounds&#62;</text>');
		const off = loopSvg({ start: 112, end: 28, top: 46, y: 30, text: 'x', off: true });
		expect(off).toContain('class="wm-return wm-return-off"');
		expect(off).toContain('class="wm-head-off"');
	});

	it('heads a card with a Map and Table switch, the map shown first, and puts the map in a region that scrolls', () => {
		const head = viewSwitchHead(html`run`, html`The build`, html`the build`);
		expect(head).toContain('<h2 id="run">The build</h2>');
		expect(head).toContain('aria-label="Show the build as"');
		expect(head).toContain(
			'<button type="button" data-show="map" aria-pressed="true">Map</button>'
		);
		expect(mapRegion(html`<svg/>`)).toBe(
			'<div class="wf-map" tabindex="0" role="region" aria-label="The map, scrolls sideways"><svg/></div>'
		);
	});

	it('opens a box’s detail and keeps what the person chose, so a live page puts it back after its content comes again', () => {
		expect(MAP_SCRIPT.source).toContain('function mapRestore(x)');
		expect(MAP_SCRIPT.source).toContain('mapChosen = box');
		expect(MAP_SCRIPT.source).toContain('mapView = show');
		expect(MAP_SCRIPT.source).toContain('p.hidden = p !== panel');
		// the open box is scrolled into the map's region, and the region fades at its right edge while the map runs on past it
		expect(MAP_SCRIPT.source).toContain('function mapReveal()');
		expect(MAP_SCRIPT.source).toContain("region.classList.toggle('wf-more'");
		// a live swap keeps the map's sideways scroll rather than jumping to the open box
		expect(MAP_SCRIPT.source.replace(/\s+/g, ' ')).toContain(
			'if (region && kept) region.scrollLeft = x;'
		);
		// it runs as written in the page: no backtick or template in it to break the string it lives in
		expect(() => new Script(MAP_SCRIPT.source)).not.toThrow();
	});

	it('claims one name in the scope the page’s other scripts share', () => {
		// a page that starts its parts itself, and whose other script declares the names the map's script works with
		const page = createContext({ document: { body: { dataset: { holdsParts: '' } } } });
		const names = [
			...['mapChosen', 'mapView', 'mapLoop', 'mapEdge', 'mapReveal', 'mapSelect', 'mapClose'],
			...['mapSay', 'mapShow', 'mapRestore', 'mapOpen', 'narrowLoop', 'mapHash']
		];
		runInContext(names.map((name) => `const ${name} = 'theirs';`).join('\n'), page);
		runInContext(MAP_SCRIPT.source, page);
		expect(runInContext('typeof startMap', page)).toBe('function');
		expect(runInContext(`[${names.join()}].every((held) => held === 'theirs')`, page)).toBe(true);
	});
});

describe('the ring of a build in flight', () => {
	it('fills by the Tickets built out of all, and says so in words', () => {
		const ring = progressRing(2, 3);
		expect(ring).toContain('role="img" aria-label="2 of 3 Tickets built"');
		// the arc runs two thirds of the way round, from the top
		expect(ring).toMatch(
			/<circle class="ring-done"[^>]*pathLength="100" stroke-dasharray="66\.7 100"/
		);
		expect(ring).toContain('<circle class="ring-track"');
	});

	it('is empty with nothing built, full with all built, and never fuller than the count', () => {
		expect(progressRing(0, 4)).not.toContain('ring-done');
		expect(progressRing(4, 4)).toContain('stroke-dasharray="100 100"');
		expect(progressRing(5, 4)).toContain('stroke-dasharray="100 100"');
		expect(progressRing(1, 1)).toContain('aria-label="1 of 1 Ticket built"');
	});

	it('carries an arc that runs round the track, under the built share, even with nothing built yet', () => {
		expect(progressRing(0, 4)).toMatch(
			/<circle class="ring-track"[^>]*\/><circle class="ring-run"[^>]*stroke-dasharray="24 76"\/><\/svg>/
		);
		expect(progressRing(2, 3)).toMatch(/class="ring-run"[^>]*\/><circle class="ring-done"/);
	});

	it('draws no ring when there is no Ticket to count', () => {
		expect(progressRing(0, 0)).toBe('');
	});
});
