import { fromPartial } from '@total-typescript/shoehorn';
import { Element as DomElement, Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browserScript, joinScripts, MORPH_SCRIPT, serverValues } from './browser-script.js';
import { html } from './html.js';
import type { LoggedSession, LogbookItem, LogbookView, ReviewAxisRun } from './logbook-reader.js';
import type { Decision, Place } from './logbook.js';
import type { ReviewAxis } from './prompt.js';
import type { Building } from './status.js';
import { partsOf, runCard } from './ui-logbook-map.js';
import { elapsed, two } from './view-text.js';

// The Logbook page's motion on its map (src/browser/logbook.ts, DESIGN.md's Quiet Motion Rule), run by happy-dom against the map `runCard` draws, with an EventSource the spec sends the next drawing through, as the server does on a live event. Each animation the page starts is recorded where `Element.animate` is.

let minute = 0;
const at = () => new Date(Date.UTC(2026, 0, 1, 9, (minute += 1))).toISOString();
const decision = (entry: Decision & Place): LogbookItem => ({
	kind: 'decision',
	entry: { at: at(), feature: '9', ...entry }
});
const session = (over: Partial<LoggedSession> = {}): LogbookItem => ({
	kind: 'session',
	session: {
		id: `s${String(minute)}`,
		at: at(),
		kind: 'build',
		ticket: '1',
		outcome: 'built',
		costUsd: 1,
		durationMs: 60_000,
		transcript: '/dev/null',
		...over
	}
});
const book = (...items: LogbookItem[]): LogbookView => ({ feature: '9', recorded: true, items });
const axis = (a: ReviewAxis, problems: string[]): ReviewAxisRun => {
	const verdict = problems.length === 0 ? 'approve' : 'changes';
	return {
		axis: a,
		sessions: [],
		skipped: false,
		entry: {
			at: at(),
			feature: '9',
			kind: 'review',
			axis: a,
			verdict,
			summary: null,
			issues: problems.map((problem) => ({ file: 'src/a.ts', problem, fix: 'agent', axis: a }))
		}
	};
};
const pass = (standards: string[]): LogbookItem => ({
	kind: 'review',
	review: { at: at(), axes: [axis('standards', standards), axis('spec', [])] }
});
const fix = (end: 'fixed' | 'thrownAway'): LogbookItem[] => [
	session({ kind: 'reviewRound', ticket: null, outcome: 'fixed' }),
	decision({
		kind: 'reviewRound',
		round: 1,
		end,
		declined: [],
		...(end === 'fixed' ? { commit: 'c1' } : { why: 'the check stayed red.' })
	})
];
const started = () =>
	decision({ kind: 'buildStarted', by: 'go', branch: 'nightjar/9', workflow: null });
const built = (ticket: string) => [
	decision({ kind: 'ticketStarted', ticket }),
	session({ ticket }),
	decision({ kind: 'ticketBuilt', commit: 'abc', ticket })
];
const opened = () =>
	decision({ kind: 'pullOpened', url: 'https://example.test/pull/9', created: true });
const building = (over: Partial<Building>) =>
	fromPartial<Building>({
		kind: 'building',
		ticket: null,
		round: null,
		rounds: null,
		startedAt: '2026-01-01T10:00:00.000Z',
		...over
	});
const map = (b: LogbookView, live: Building | null): string =>
	String(runCard(partsOf(b, live, 2), () => html``));

// The Review's fix 1 running, then the ways it may go on
const fixing = () =>
	map(
		book(started(), ...built('1'), pass(['It escapes twice.'])),
		building({ step: 'reviewRound', round: 1, rounds: 2 })
	);
const handedBack = () =>
	map(
		book(
			started(),
			...built('1'),
			pass(['It escapes twice.']),
			...fix('thrownAway'),
			opened(),
			decision({
				kind: 'handed',
				to: 'human',
				why: 'its Review round 1 was thrown away',
				cause: 'review',
				rounds: { used: 1, limit: 2 }
			})
		),
		null
	);
const approved = () =>
	map(
		book(
			started(),
			...built('1'),
			pass(['It escapes twice.']),
			...fix('fixed'),
			pass([]),
			opened()
		),
		null
	);

interface Played {
	readonly cls: string;
	readonly keyframes: readonly Record<string, unknown>[];
	readonly duration: number;
}

describe('the Logbook map’s motion', () => {
	let played: Played[] = [];
	beforeEach(() => {
		played = [];
		vi.spyOn(DomElement.prototype, 'animate').mockImplementation(function (
			this: DomElement,
			keyframes,
			options
		) {
			played.push({
				cls: this.getAttribute('class') ?? '',
				keyframes: Array.isArray(keyframes) ? keyframes : [],
				duration: typeof options === 'object' ? Number(options.duration) : Number(options)
			});
			return fromPartial({ onfinish: null });
		});
		// where a box stands, from its own attributes, as happy-dom lays nothing out
		vi.spyOn(DomElement.prototype, 'getBoundingClientRect').mockImplementation(function (
			this: DomElement
		) {
			const v = (a: string) => Number(this.getAttribute(a) ?? 0);
			return fromPartial({ left: v('x'), top: v('y'), width: v('width'), height: v('height') });
		});
	});
	afterEach(() => {
		vi.restoreAllMocks();
	});

	// the Logbook page over a first drawing, its script run as the page runs it; `next` sends the server's next drawing
	const page = (first: string, calm = false) => {
		const window = new Window({
			url: 'http://127.0.0.1/features/9',
			settings: { enableJavaScriptEvaluation: true }
		});
		let message: ((e: { data: string }) => void) | undefined;
		class EventSource {
			set onmessage(f: (e: { data: string }) => void) {
				message = f;
			}
		}
		// happy-dom runs each script in a scope of its own, so the page's Idiomorph goes on the window as a browser has it
		const morph: unknown = window.eval(`${MORPH_SCRIPT.source};Idiomorph`);
		Object.assign(window, {
			EventSource,
			Idiomorph: morph,
			matchMedia: (q: string) => ({ matches: calm && q.includes('reduce') })
		});
		window.document.body.innerHTML = `<div id="panels" data-events="/features/9/events">${first}</div>`;
		window.eval(
			joinScripts(serverValues({ two, elapsed }), browserScript('morph'), browserScript('logbook'))
				.source
		);
		const next = (drawn: string) => {
			message?.({ data: JSON.stringify(drawn) });
		};
		return { window, next };
	};
	// each keyframe of each animation moves only these properties
	const moves = (only: readonly string[]) =>
		played
			.flatMap((p) => p.keyframes.flatMap((k) => Object.keys(k)))
			.every((k) => only.includes(k));

	it('moves nothing on a page load, even where the map is handed back', () => {
		const { window } = page(handedBack());
		expect(played).toEqual([]);
		void window.happyDOM.close();
	});

	it('turns the handed mark in once with one amber ring when the Review is handed back, and draws the failed fix’s cross', () => {
		const { window, next } = page(fixing());
		next(handedBack());
		// the Review's header and the draft pull request's box both take the handed mark: each disc and bang turns in, and each disc opens one amber ring of about 760ms
		const handed = played.filter((p) => p.cls === 'lb-handed');
		expect(handed).toHaveLength(2);
		for (const h of handed) expect(JSON.stringify(h.keyframes)).toContain('rotate(-90deg)');
		expect(played.filter((p) => p.cls === 'lb-bang')).toHaveLength(2);
		const rings = played.filter((p) => p.cls === 'lb-ring lb-ring-ask');
		expect(rings.map((r) => r.duration)).toEqual([760, 760]);
		// the fix's red cross draws once, growing from its centre
		expect(played.some((p) => p.cls === 'lb-cross')).toBe(true);
		// the issue's grey loop was there before: it does not move again
		expect(played.some((p) => p.cls === 'lb-loopmark')).toBe(false);
		expect(moves(['opacity', 'transform'])).toBe(true);
		void window.happyDOM.close();
	});

	it('settles each mark that just turned done with one soft green ring', () => {
		const { window, next } = page(fixing());
		next(approved());
		const rings = played.filter((p) => p.cls === 'lb-ring lb-ring-done');
		// round 2's Standards and Spec, and the draft pull request that opened
		expect(rings.length).toBeGreaterThanOrEqual(3);
		for (const r of rings) expect(r.duration).toBe(600);
		expect(played.some((p) => p.cls.includes('lb-ask'))).toBe(false);
		expect(moves(['opacity', 'transform'])).toBe(true);
		void window.happyDOM.close();
	});

	it('runs each animation once per change: the same drawing again moves nothing', () => {
		const { window, next } = page(fixing());
		next(handedBack());
		const once = played.length;
		expect(once).toBeGreaterThan(0);
		next(handedBack());
		expect(played).toHaveLength(once);
		void window.happyDOM.close();
	});

	it('plays nothing while the map is in a tab that is closed, and nothing late once it opens', () => {
		const closed = (drawn: string) => `<div role="tabpanel" hidden>${drawn}</div>`;
		const { window, next } = page(closed(fixing()));
		next(closed(handedBack()));
		expect(played).toEqual([]);
		// the tab opened, and the next event brings no change
		next(handedBack());
		next(handedBack());
		expect(played).toEqual([]);
		void window.happyDOM.close();
	});

	it('slides the here ring to the next part, by transform alone', () => {
		const ticket1 = map(
			book(started(), decision({ kind: 'ticketStarted', ticket: '1' })),
			building({ step: 'build', ticket: '1' })
		);
		const ticket2 = map(
			book(started(), ...built('1'), decision({ kind: 'ticketStarted', ticket: '2' })),
			building({ step: 'build', ticket: '2' })
		);
		const { window, next } = page(ticket1);
		next(ticket2);
		const ring = played.filter((p) => p.cls === 'wm-run');
		expect(ring).toHaveLength(1);
		expect(JSON.stringify(ring[0]?.keyframes)).toMatch(/translate\(-\d+(\.\d+)?px, 0px\)/);
		expect(moves(['opacity', 'transform'])).toBe(true);
		void window.happyDOM.close();
	});

	it('fades each change in under reduced motion, and changes nothing but opacity', () => {
		const { window, next } = page(fixing(), true);
		next(handedBack());
		expect(played.length).toBeGreaterThan(0);
		// no ring opens, as a ring grows
		expect(played.some((p) => p.cls.startsWith('lb-ring'))).toBe(false);
		expect(moves(['opacity'])).toBe(true);
		void window.happyDOM.close();
	});
});
