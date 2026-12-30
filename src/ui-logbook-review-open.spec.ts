import { fromPartial } from '@total-typescript/shoehorn';
import { SVGElement, Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { browserScript } from './browser-script.js';
import { html } from './html.js';
import type { LoggedSession, LogbookItem, LogbookView, ReviewAxisRun } from './logbook-reader.js';
import type { Decision, Place } from './logbook.js';
import type { ReviewAxis } from './prompt.js';
import type { Building } from './status.js';
import { partsOf, runCard, type Part } from './ui-logbook-map.js';
import { STYLE } from './ui-style.js';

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
interface Issue {
	readonly file: string;
	readonly line?: number;
	readonly problem: string;
	readonly fix: 'agent' | 'person';
}
const issue = (problem: string, fix: 'agent' | 'person' = 'agent'): Issue => ({
	file: 'src/a.ts',
	line: 12,
	problem,
	fix
});
const axis = (a: ReviewAxis, issues: Issue[], summary: string | null = null): ReviewAxisRun => {
	const verdict = issues.length === 0 ? 'approve' : 'changes';
	return {
		axis: a,
		sessions: [
			{
				id: `${a}-${String(minute)}`,
				at: at(),
				kind: 'review',
				ticket: null,
				outcome: verdict,
				costUsd: 0.5,
				durationMs: 60_000,
				transcript: '/dev/null',
				axis: a
			}
		],
		skipped: false,
		entry: {
			at: at(),
			feature: '9',
			kind: 'review',
			axis: a,
			verdict,
			summary,
			issues: issues.map((i) => ({ ...i, axis: a }))
		}
	};
};
const pass = (standards: Issue[], spec: Issue[], summary: string | null = null): LogbookItem => ({
	kind: 'review',
	review: { at: at(), axes: [axis('standards', standards, summary), axis('spec', spec)] }
});
const fix = (
	round: number,
	declined: { file: string; problem: string; reason: string }[] = []
): LogbookItem[] => [
	session({ id: `fix-${String(round)}`, kind: 'reviewRound', ticket: null, outcome: 'fixed' }),
	decision({ kind: 'reviewRound', round, end: 'fixed', declined, commit: `c0ffee${String(round)}` })
];
const built = () => [
	decision({ kind: 'ticketStarted', ticket: '1' }),
	session(),
	decision({ kind: 'ticketBuilt', commit: 'abc', ticket: '1' })
];
// the run's `review.fixRounds` as its `buildStarted` records it: 2, so three rounds
const started = () =>
	decision({
		kind: 'buildStarted',
		by: 'go',
		branch: 'nightjar/9',
		workflow: null,
		reviewFixRounds: 2
	});
const opened = () =>
	decision({ kind: 'pullOpened', url: 'https://example.test/pull/9', created: true });
const UNVERIFIED: Issue = {
	file: '#1',
	problem:
		'Acceptance criterion of #1 is unverified, nothing in the diff or the specs shows it: "it saves". Add or change the test, or the code, that shows it, and name it.',
	fix: 'agent'
};
const card = (parts: readonly Part[]) => runCard(parts, () => html``, 'fleet');

// round 1 asked for two things (one the person's, one a criterion), fix 1 declined one issue, round 2 approved
const asked = () =>
	book(
		started(),
		...built(),
		pass(
			[issue('It escapes twice.'), issue('Pick a cache size.', 'person')],
			[UNVERIFIED],
			'Two things to change.'
		),
		...fix(1, [
			{ file: 'src/a.ts', problem: 'It escapes twice.', reason: 'It is escaped once already.' }
		]),
		pass([], []),
		opened()
	);

// the part of a card's svg that is the Review part's link, and the rest of its svg
const svgOf = (c: string) => c.slice(c.indexOf('<svg class="wm-svg"'), c.indexOf('</svg>'));

describe('opening a round or a fix of the Review', () => {
	it('draws each round and each fix as a button that names what it opens, outside the part’s link, in the order Tab reaches them', () => {
		const svg = svgOf(card(partsOf(asked(), null, 2)));
		expect(svg.match(/data-open="[^"]+"/g)).toEqual([
			'data-open="review-round-1"',
			'data-open="review-fix-1"',
			'data-open="review-round-2"'
		]);
		expect(svg).toContain(
			'role="button" tabindex="0" aria-expanded="false" aria-controls="review-round-1" aria-label="Round 1 of 3: Standards yours + 1 issue, Spec 1 issue. Open its entries" data-open="review-round-1" data-part="part-3"'
		);
		// the name starts with the round's visible title and says what each axis says (WCAG Label in Name)
		expect(svg).toContain(
			'aria-label="Round 2 of 3: Standards approved, Spec approved. Open its entries"'
		);
		expect(svg).toContain('aria-label="Review fix 1: took 1 issue. Open its entries"');
		// a button is no part of a link: the part's own link holds its box and its words only
		const link = svg.slice(
			svg.indexOf('<a href="#part-3"'),
			svg.indexOf('</a>', svg.indexOf('<a href="#part-3"'))
		);
		expect(link).not.toContain('role="button"');
		expect(link).toContain('>Review</text>');
	});

	it('holds a panel for each round and fix under the map, hidden, each a panel the map script can show by its id', () => {
		const c = card(partsOf(asked(), null, 2));
		for (const id of ['review-round-1', 'review-fix-1', 'review-round-2']) {
			expect(c).toMatch(
				new RegExp(`<section class="wf-box lb-rnd" id="${id}" aria-label="[^"]+" hidden>`)
			);
		}
		// the panels sit with the parts' own, in the map's one list of them
		expect(c.indexOf('id="review-round-1"')).toBeGreaterThan(c.indexOf('<div class="wf-boxes">'));
	});

	it('lists what an axis also noticed apart from its issues, with nothing to decide on it', () => {
		const spec = axis('spec', []);
		const noted: LogbookItem = {
			kind: 'review',
			review: {
				at: at(),
				axes: [
					{
						...spec,
						entry: fromPartial<NonNullable<ReviewAxisRun['entry']>>({
							...spec.entry,
							advisory: [issue('A typo.', 'person')]
						})
					}
				]
			}
		};
		const c = card(partsOf(book(started(), ...built(), noted), null, 2));
		const panel = c.slice(c.indexOf('id="review-round-1"'));
		expect(panel).toMatch(/<h5>Also noticed<\/h5>[^]*?A typo\./);
		expect(panel).toContain('<p class="empty">No issues.</p>');
		expect(panel).not.toContain('yours to decide');
	});

	it('lists each axis’s issues in an opened round, names a person’s issue as yours to decide, and lists the unverified criteria apart', () => {
		const c = card(partsOf(asked(), null, 2));
		const panel = c.slice(c.indexOf('id="review-round-1"'), c.indexOf('id="review-round-2"'));
		expect(panel).toContain('<h3>Review round 1</h3>');
		expect(panel).toContain('aria-label="Standards"');
		expect(panel).toContain('aria-label="Spec"');
		expect(panel).toContain('Two things to change.');
		// the issues with their file and line, each by who clears it
		expect(panel).toContain('<code>src/a.ts:12</code> It escapes twice.</span>');
		// an issue a Session can fix says nothing more: its grey loop already does
		expect(panel).toMatch(
			/<li data-fix="person">[^]*?<code>src\/a\.ts:12<\/code> Pick a cache size\. <small class="lb-yours-t">yours to decide<\/small>/
		);
		// the criterion the Spec axis found unshown is under its own heading, with the Ticket it names
		expect(panel).toMatch(
			/<h5>Unverified criteria<\/h5>[^]*?<code>#1<\/code> Acceptance criterion of #1 is unverified/
		);
		expect(panel.indexOf('Unverified criteria')).toBeGreaterThan(
			panel.indexOf('aria-label="Spec"')
		);
		// a round that approved says there is nothing to list
		const approved = c.slice(c.indexOf('id="review-round-2"'), c.indexOf('id="review-fix-1"'));
		expect(approved).toContain('<p class="empty">No issues.</p>');
	});

	it('lists the issues an opened fix was given and declined, with the reason, and links its Session and Transcript', () => {
		const c = card(partsOf(asked(), null, 2));
		const panel = c.slice(c.indexOf('id="review-fix-1"'));
		expect(panel).toContain('<h3>Review fix 1</h3>');
		// it was given the issues of round 1 a Session can fix, not the person's: one of Standards, one criterion of Spec
		expect(panel).toContain('took 1 of 2 issues');
		expect(panel).toContain('commit c0ffee1');
		expect(panel).toMatch(
			/Declined<\/h4>[^]*?It escapes twice\. <small>declined: It is escaped once already\.<\/small>/
		);
		expect(panel).toContain('href="/sessions/fix-1?from=fleet"');
		expect(panel).toContain('href="/sessions/fix-1?from=fleet#transcript-h"');
		// a round links the Sessions that read it, one for each axis
		const round = c.slice(c.indexOf('id="review-round-1"'), c.indexOf('id="review-round-2"'));
		expect(
			round.match(/href="\/sessions\/(standards|spec)-\d+\?from=fleet#transcript-h"/g)
		).toHaveLength(2);
	});

	it('gives the Review of each run its own ids, so a link to round 1 means one Review', () => {
		const second = book(
			started(),
			...built(),
			pass([issue('One.')], []),
			...fix(1),
			pass([], []),
			opened(),
			started(),
			pass([issue('Two.')], []),
			...fix(1),
			pass([], [])
		);
		const c = card(partsOf(second, null, 2));
		expect(c.match(/<section class="wf-box lb-rnd" id="[^"]+"/g)).toEqual([
			'<section class="wf-box lb-rnd" id="review-round-1"',
			'<section class="wf-box lb-rnd" id="review-round-2"',
			'<section class="wf-box lb-rnd" id="review-fix-1"',
			'<section class="wf-box lb-rnd" id="review-2-round-1"',
			'<section class="wf-box lb-rnd" id="review-2-round-2"',
			'<section class="wf-box lb-rnd" id="review-2-fix-1"'
		]);
	});

	it('names the map region by the part in flight', () => {
		const reading = fromPartial<Building>({
			kind: 'building',
			ticket: null,
			step: 'review',
			round: null,
			rounds: null,
			startedAt: '2026-01-01T10:00:00.000Z'
		});
		const live = card(
			partsOf(book(started(), ...built(), pass([issue('x')], []), ...fix(1)), reading, 2)
		);
		expect(live).toContain(
			'role="region" aria-label="The map of the build, in flight: Review, reading round 2 of 3. Scrolls sideways"'
		);
		const done = card(partsOf(asked(), null, 2));
		expect(done).toContain('role="region" aria-label="The map of the build, scrolls sideways"');
	});
});

describe('the Review as a list for a phone', () => {
	const reading = fromPartial<Building>({
		kind: 'building',
		ticket: null,
		step: 'reviewRound',
		round: 1,
		rounds: 2,
		startedAt: '2026-01-01T10:00:00.000Z'
	});
	const stack = (c: string) =>
		c.slice(c.indexOf('<ol class="lb-stack"'), c.indexOf('<div class="scroll wf-table'));

	it('draws each part as an h3 with its mark and word, in the order of the build, and each round as a row with its axes and words', () => {
		const s = stack(card(partsOf(asked(), null, 2)));
		expect(
			[...s.matchAll(/<h3><a [^>]*>[^]*?<span class="lb-sn">([^<]*)<\/span>/g)].map((m) => m[1])
		).toEqual(['Start', 'Ticket #1', 'Review', 'Draft pull request']);
		expect(s).toContain('<span class="lb-sw">approved in round 2</span>');
		// round 1: Standards 2 issues (one yours), Spec 1 issue; the fix between; round 2 approved
		// a row's button is named by its visible words, with a hidden "Open its entries" after them
		const rows = [...s.matchAll(/<button type="button" [^>]*>([^]*?)<\/button>/g)].map((m) =>
			m[1]
				?.replace(/<[^>]*>/g, ' ')
				.replace(/\s+/g, ' ')
				.trim()
		);
		expect(rows).toEqual([
			'Round 1 of 3 Standards yours + 1 issue Spec 1 issue Open its entries',
			'fix 1 took 1 issue Open its entries',
			'Round 2 of 3 Standards approved Spec approved Open its entries'
		]);
		expect(s).not.toContain('aria-label="Review round ');
		expect(s).toContain('<span class="lb-rn">Round 1 of 3</span>');
		expect(s).toContain('Standards <b>yours + 1 issue</b>');
		expect(s).toContain('Spec <b>1 issue</b>');
		expect(s).toContain('data-open="review-round-1" data-part="part-3"');
	});

	it('rings only the round or fix in flight, and the dashed rounds to come are no control', () => {
		const s = stack(card(partsOf(book(started(), ...built(), pass([issue('x')], [])), reading, 2)));
		expect(s.match(/lb-here/g)).toHaveLength(1);
		expect(s).toMatch(
			/<li class="lb-rr lb-fixrow lb-here" aria-current="step"><button [^>]*><span class="lb-rn">fix 1<\/span>[^]*?running/
		);
		expect(s).toContain(
			'<li class="lb-slotrow"><span class="lb-rn">Round 2 of 3</span><span class="lb-ax2">runs after fix 1</span></li>'
		);
		expect(s.match(/<button /g)).toHaveLength(2);
	});

	it('rings a part that is not a Review in flight, and no other', () => {
		const ticket = fromPartial<Building>({
			kind: 'building',
			ticket: '2',
			step: 'build',
			startedAt: '2026-01-01T10:00:00.000Z'
		});
		const s = stack(card(partsOf(book(started(), ...built()), ticket, 2)));
		expect(s.match(/lb-here/g)).toHaveLength(1);
		expect(s).toMatch(/<a href="#part-3" data-box="part-3" class="lb-here" aria-current="step">/);
	});

	it('is shown in place of the map below 760px, with every control 44px tall, and never in the Table view', () => {
		expect(STYLE).toMatch(/\.lb-stack \{ display: none;/);
		const phone = STYLE.split('@media (max-width: 760px) {')[1]?.split('\n}\n')[0] ?? '';
		expect(phone).toContain('.lb-body .wf-loop[data-view="map"] .wf-map { display: none; }');
		expect(phone).toContain('.lb-body .wf-loop[data-view="map"] .lb-stack { display: block; }');
		for (const rule of ['.lb-rr button {', '.lb-sp h3 a {', '.lb-slotrow {']) {
			const line = STYLE.split('\n').find((l) => l.startsWith(rule)) ?? '';
			expect(line, rule).toContain('min-height: 44px');
		}
	});

	// happy-dom lays nothing out, so the 390px phone is held by its rules: every row of the list and of the entries it opens wraps or breaks its words, and none is given a width, so none is wider than the window and the page never scrolls sideways
	it('fits a 390px phone with no sideways scroll: every row wraps, long words break, and nothing sets a width', () => {
		const phone = STYLE.split('@media (max-width: 760px) {')[1]?.split('\n}\n')[0] ?? '';
		expect(phone).toContain('.lb-body .wf-loop[data-view="map"] .wf-map { display: none; }');
		const own = [
			'.lb-stack',
			'.lb-sp',
			'.lb-sn',
			'.lb-sw',
			'.lb-fixrow',
			'.lb-rows',
			'.lb-rr',
			'.lb-rrs',
			'.lb-rn',
			'.lb-ax2',
			'.lb-slotrow',
			'.lb-here',
			'.lb-axis',
			'.lb-ax-w',
			'.lb-sum',
			'.lb-iss',
			'.lb-sess',
			'.lb-back'
		];
		const rules = STYLE.split('\n').filter((l) => own.some((s) => l.trimStart().startsWith(s)));
		expect(rules.length).toBeGreaterThan(own.length);
		for (const rule of rules) {
			expect(rule, rule).not.toMatch(/white-space: nowrap|(?<![-\w])(?:min-)?width: \d+px/);
		}
		const line = (start: string) => STYLE.split('\n').find((l) => l.startsWith(start)) ?? '';
		// each row lays out as a wrapping flex line
		for (const row of ['.lb-sp h3 a {', '.lb-rr button {', '.lb-rrs {', '.lb-slotrow {'])
			expect(line(row), row).toContain('flex-wrap: wrap');
		// a part's name, an issue's path and problem, and a Session's line break where they must
		expect(line('.lb-sn {')).toContain('overflow-wrap: anywhere');
		expect(line('.lb-iss li > span, .lb-sess li {')).toContain(
			'min-width: 0; overflow-wrap: anywhere;'
		);
		// a row is the full width of the list, never more
		expect(line('.lb-rr button {')).toContain('width: 100%');
	});

	it('tints the opened round with the Accent and leaves the ring to the part in flight', () => {
		const line =
			STYLE.split('\n').find((l) => l.includes('.wm-col[aria-expanded="true"] > .wm-round')) ?? '';
		expect(line).toContain('fill: color-mix(in oklab, var(--accent)');
		expect(line).not.toContain('stroke');
		expect(STYLE).toContain('.lb-here, .lb-sp h3 a.lb-here { outline: 2px solid var(--blue);');
	});

	it('draws the here ring of a part in flight solid and still, as the Feature and DESIGN.md say', () => {
		const ring = STYLE.split('\n').find((l) => l.startsWith('.wm-run {')) ?? '';
		expect(ring).toContain('stroke: var(--blue)');
		expect(ring).not.toMatch(/animation|stroke-dasharray/);
		// nothing is left of the marching it had
		expect(STYLE).not.toContain('@keyframes march');
	});
});

describe('the script that opens a round', () => {
	const open = (hash = '') => {
		const window = new Window({
			url: `http://127.0.0.1/features/9${hash}`,
			settings: { enableJavaScriptEvaluation: true }
		});
		window.document.body.innerHTML = `<div class="lb-body">${card(partsOf(asked(), null, 2))}</div>`;
		window.eval(browserScript('map').source);
		const doc = window.document;
		const control = (id: string) => {
			const found: unknown = doc.querySelector(`g[data-open="${id}"]`);
			if (found instanceof SVGElement) return found;
			throw new Error(`no control ${id}`);
		};
		const key = (el: SVGElement, k: string) =>
			el.dispatchEvent(
				new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })
			);
		const shown = () =>
			[...doc.querySelectorAll('.wf-box')]
				.filter((p) => !p.hasAttribute('hidden'))
				.map((p) => p.id);
		return { window, doc, control, key, shown };
	};

	it('opens a round with Enter, keeps the focus on it, says it is open, and puts it in the address; Escape closes it and keeps the focus', () => {
		const { window, doc, control, key, shown } = open();
		const round = control('review-round-1');
		round.focus();
		// the page opens with no part chosen
		expect(shown()).toEqual([]);
		key(round, 'Enter');
		expect(shown()).toEqual(['review-round-1']);
		expect(round.getAttribute('aria-expanded')).toBe('true');
		expect(doc.activeElement).toBe(round);
		expect(window.location.hash).toBe('#review-round-1');
		// the other rounds and the fix stay shut
		expect(control('review-round-2').getAttribute('aria-expanded')).toBe('false');
		key(round, 'Escape');
		expect(round.getAttribute('aria-expanded')).toBe('false');
		expect(shown()).toEqual(['part-3']);
		expect(doc.activeElement).toBe(round);
		expect(window.location.hash).toBe('#part-3');
		window.close();
	});

	it('opens a fix on a click, and another round in its place', () => {
		const { window, control, shown } = open();
		control('review-fix-1').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
		expect(shown()).toEqual(['review-fix-1']);
		expect(window.location.hash).toBe('#review-fix-1');
		control('review-round-2').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
		expect(shown()).toEqual(['review-round-2']);
		expect(control('review-fix-1').getAttribute('aria-expanded')).toBe('false');
		expect(control('review-round-2').getAttribute('aria-expanded')).toBe('true');
		// a click on the open one closes it
		control('review-round-2').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
		expect(shown()).toEqual(['part-3']);
		window.close();
	});

	it('tells a screen reader which part or round shows in the map’s own live line, never in the line beside To settle’s Send button', () => {
		const { window, doc, control, key } = open();
		// the To settle tab comes before the map on the page, with a line of its own
		doc
			.querySelector('.lb-body')
			?.insertAdjacentHTML('afterbegin', '<span role="status" data-said></span>');
		const heard = () => doc.querySelector('.wf-loop [aria-live="polite"]')?.textContent;
		expect(heard()).toBe('');
		const ticket = doc.querySelector('.lb-stack a[data-box="part-2"]');
		ticket?.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
		expect(heard()).toBe('Showing Ticket #1');
		key(control('review-round-1'), 'Enter');
		expect(heard()).toBe('Showing Review round 1');
		// Escape gives the page back to the Review, then to no part at all
		key(control('review-round-1'), 'Escape');
		expect(heard()).toBe('Showing Review');
		key(control('review-round-1'), 'Escape');
		expect(heard()).toBe('');
		expect(doc.querySelector('[data-said]')?.textContent).toBe('');
		window.close();
	});

	it('opens round 1 on load from #review-round-1', () => {
		const { window, control, shown } = open('#review-round-1');
		expect(shown()).toEqual(['review-round-1']);
		expect(control('review-round-1').getAttribute('aria-expanded')).toBe('true');
		window.close();
	});

	it('opens from a row of the phone’s list as it does from the map, and a row closes it again', () => {
		const { window, doc, shown } = open();
		const row = doc.querySelector('.lb-stack button[data-open="review-round-2"]');
		if (row === null) throw new Error('no row');
		row.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
		expect(shown()).toEqual(['review-round-2']);
		// the row and the map's round say so together
		expect(row.getAttribute('aria-expanded')).toBe('true');
		expect(doc.querySelector('g[data-open="review-round-2"]')?.getAttribute('aria-expanded')).toBe(
			'true'
		);
		window.close();
	});
});
