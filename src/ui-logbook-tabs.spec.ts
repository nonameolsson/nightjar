// The Logbook page's tabs: their markup, and the script (src/browser/tabs.ts) run by happy-dom beside the page's others, over the page `logbookMain` draws from a mock .factory/, with an EventSource the spec sends the next drawing through as the server does on a live event.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	HTMLElement,
	HTMLInputElement,
	SVGElement,
	Window,
	type Element as DomElement
} from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browserScript, joinScripts, MORPH_SCRIPT, serverValues } from './browser-script.js';
import { html } from './html.js';
import { fileSpend, ledgerPath, record } from './ledger.js';
import { readLogbook } from './logbook-reader.js';
import { fileLogbook, type Decision, type Place } from './logbook.js';
import { readFactory } from './status-reader.js';
import { StatusFile } from './status.js';
import { TABS_SCRIPT, tabsHtml } from './ui-logbook-tabs.js';
import { MAP_SCRIPT } from './ui-map.js';
import type { SentReply } from './ui-reply.js';
import { SESSION_ACTIONS_SCRIPT } from './ui-session-actions.js';
import { logbookMain } from './ui.js';
import { elapsed, two } from './view-text.js';

describe('the tabs, drawn', () => {
	const drawn = tabsHtml([
		{ name: 'map', label: 'Map', body: html`<p>the map</p>` },
		{ name: 'entries', label: 'Entries', count: 64, body: html`<p>the entries</p>` }
	]);

	it('opens the first tab, names each panel by its tab, and leaves one Tab stop in the row', () => {
		expect(drawn).toContain('<div class="lb-tabs" role="tablist" aria-label="The Logbook">');
		expect(drawn).toContain(
			'<button type="button" role="tab" id="lb-map-tab" data-tab="map" aria-controls="lb-map" aria-selected="true" tabindex="0"><span data-text="Map">Map</span></button>'
		);
		expect(drawn).toContain(
			'<button type="button" role="tab" id="lb-entries-tab" data-tab="entries" aria-controls="lb-entries" aria-selected="false" tabindex="-1"><span data-text="Entries">Entries</span> <small>64<span class="sr"> entries</span></small></button>'
		);
		expect(drawn).toContain(
			'<div class="lb-panel" role="tabpanel" id="lb-map" aria-labelledby="lb-map-tab" tabindex="0"><p>the map</p></div>'
		);
		expect(drawn).toContain(
			'<div class="lb-panel" role="tabpanel" id="lb-entries" aria-labelledby="lb-entries-tab" tabindex="0" hidden><p>the entries</p></div>'
		);
	});
});

describe('the tabs’ script', () => {
	const pages: Window[] = [];
	let root: string;
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), 'nightjar-tabs-'));
		seed();
	});
	afterEach(async () => {
		for (const page of pages.splice(0)) await page.happyDOM.close();
		rmSync(root, { recursive: true, force: true });
	});

	const at = (m: number) => new Date(Date.UTC(2026, 0, 1, 9, m)).toISOString();
	const note = (m: number, entry: Decision & Place) =>
		fileLogbook(root).write({ at: at(m), feature: '9', ...entry });
	const ran = (m: number, over: Partial<Parameters<typeof record>[1]>) =>
		record(ledgerPath(root), {
			at: at(m),
			repo: 'o/app',
			feature: '9',
			ticket: null,
			branch: 'factory/9-tabs',
			step: 'build',
			session: `s-${String(m)}`,
			costUsd: 1,
			outcome: 'built',
			durationMs: 60_000,
			...over
		});
	const choices = [
		{ letter: 'A', label: 'Keep it', consequence: 'Nothing changes.', recommended: true },
		{ letter: 'B', label: 'Halve it', consequence: 'It fits.', recommended: false }
	];
	// two Builds: the first handed back, the second reviewed, fixed, reviewed again and handed back with a question for the person
	const seed = () => {
		const go = {
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/9-tabs',
			workflow: null
		} as const;
		note(0, go);
		note(1, { kind: 'ticketStarted', ticket: '1' });
		note(2, { kind: 'handed', to: 'human', why: 'its check failed' });
		note(10, go);
		note(11, { kind: 'ticketStarted', ticket: '1' });
		ran(12, { ticket: '1' });
		note(12, { kind: 'checkRed', report: 'lint\nfailed', round: 1, rounds: 3, ticket: '1' });
		note(13, { kind: 'ticketBuilt', commit: 'abc1234', ticket: '1' });
		const review = (m: number, problem: string) => {
			ran(m, { step: 'review', outcome: 'changes', axis: 'standards' });
			note(m, {
				kind: 'review',
				axis: 'standards',
				verdict: 'changes',
				summary: null,
				issues: [{ file: 'src/a.ts', problem, fix: 'agent', axis: 'standards' }],
				session: `s-${String(m)}`
			});
		};
		review(14, 'no test');
		ran(15, { step: 'reviewRound', outcome: 'fixed' });
		note(15, { kind: 'reviewRound', round: 1, end: 'fixed', declined: [], commit: 'def5678' });
		review(16, 'no name');
		note(17, { kind: 'pullOpened', url: 'https://example.test/pull/31', created: true });
		note(18, {
			kind: 'handed',
			to: 'human',
			why: 'its Review still asks for changes',
			open: [{ text: 'Pick a cache size.', fix: 'person', choices, question: 'comment:1' }]
		});
	};
	// the picks the page sent, and whether the Feature has the Go, as the server knows them when it draws
	const sent = new Map<string, SentReply>();
	let goOn = false;
	beforeEach(() => {
		sent.clear();
		goOn = false;
	});
	const picked = () => sent.set('comment:1', { said: 'B', letter: 'B', note: '', at: at(19) });
	const drawnNow = (): string =>
		String(
			logbookMain(
				readLogbook(root, '9'),
				readFactory(root, { alive: () => true }),
				undefined,
				undefined,
				undefined,
				['giveGo'],
				undefined,
				goOn,
				true,
				sent
			)
		);

	const open = (hash = '') => {
		const window = new Window({
			url: `http://127.0.0.1/features/9${hash}`,
			settings: { enableJavaScriptEvaluation: true }
		});
		pages.push(window);
		let message: ((e: { data: string }) => void) | undefined;
		class EventSource {
			set onmessage(f: (e: { data: string }) => void) {
				message = f;
			}
		}
		// happy-dom runs each script in a scope of its own, so the page's Idiomorph goes on the window as a browser has it, and the scripts that share a scope run as one
		const morph: unknown = window.eval(`${MORPH_SCRIPT.source};Idiomorph`);
		Object.assign(window, {
			EventSource,
			Idiomorph: morph,
			matchMedia: () => ({ matches: false })
		});
		const doc = window.document;
		doc.body.innerHTML = `<main id="panels" data-events="/features/9/events">${drawnNow()}</main>`;
		window.eval(
			joinScripts(
				serverValues({ two, elapsed }),
				browserScript('morph'),
				browserScript('logbook'),
				MAP_SCRIPT,
				TABS_SCRIPT,
				browserScript('reply'),
				SESSION_ACTIONS_SCRIPT
			).source
		);
		const all = (selector: string) =>
			[...doc.querySelectorAll(selector)].filter((e) => e instanceof HTMLElement);
		const one = (selector: string) => {
			const [found] = all(selector);
			if (found === undefined) throw new Error(`nothing at ${selector}`);
			return found;
		};
		const visible = (e: DomElement) => e.closest('[hidden]') === null;
		return {
			window,
			doc,
			one,
			tab: (name: string) => one(`[data-tab="${name}"]`),
			// the status box: its headline and its one button
			box: () => ({
				headline: one('.lb-standing .lb-head').textContent,
				buttons: all('.lb-standing .lb-do :is(a, button)').map((b) => b.textContent)
			}),
			// the tab marked open, the Tab stop, and the panel that shows: always the same one
			open: () => {
				const by = (names: (string | null | undefined)[]) => names.join(' ');
				return {
					selected: by(all('[role="tab"][aria-selected="true"]').map((t) => t.dataset['tab'])),
					stop: by(all('[role="tab"][tabindex="0"]').map((t) => t.dataset['tab'])),
					panel: by(
						all('[role="tabpanel"]')
							.filter(visible)
							.map((p) => p.id)
					)
				};
			},
			parts: () =>
				all('.wf-box')
					.filter((p) => !p.hasAttribute('hidden'))
					.map((p) => p.id),
			press: (key: string, more: { altKey?: boolean } = {}) => {
				const e = new window.KeyboardEvent('keydown', {
					key,
					bubbles: true,
					cancelable: true,
					...more
				});
				doc.activeElement.dispatchEvent(e);
				return e.defaultPrevented;
			},
			go: (to: string) => {
				window.location.hash = to;
				window.dispatchEvent(new window.Event('hashchange'));
			},
			live: () => message?.({ data: JSON.stringify(drawnNow()) })
		};
	};
	const on = (name: string) => ({ selected: name, stop: name, panel: `lb-${name}` });

	it('opens on the Summary, and on the Map with no part of it open', () => {
		const page = open();
		expect(page.open()).toEqual(on('summary'));
		expect(page.window.location.hash).toBe('');
		page.tab('map').click();
		expect(page.open()).toEqual(on('map'));
		expect(page.parts()).toEqual([]);
	});

	it('brings the part in flight into view the first time the Map opens, as it could not be measured before', () => {
		note(20, { kind: 'buildStarted', by: 'go', branch: 'factory/9-tabs', workflow: null });
		const page = open();
		const map = page.one('.wf-map');
		// the ring of the part in flight, right of what the region shows
		const ring = page.doc.createElement('b');
		ring.className = 'wm-run';
		map.append(ring);
		const box = (left: number, width: number) => new page.window.DOMRect(left, 0, width, 10);
		map.getBoundingClientRect = () => box(0, 400);
		ring.getBoundingClientRect = () => box(900, 100);
		Object.defineProperties(map, { scrollWidth: { value: 1200 }, clientWidth: { value: 400 } });
		page.tab('map').click();
		expect(map.scrollLeft).toBe(750);
	});

	it('moves by the arrow keys round the row, and to its ends by Home and End, with the focus and the address', () => {
		const page = open();
		page.tab('summary').focus();
		const steps = [
			['ArrowRight', 'settle'],
			['ArrowRight', 'map'],
			['ArrowRight', 'entries'],
			['ArrowRight', 'details'],
			['ArrowRight', 'summary'],
			['ArrowLeft', 'details'],
			['Home', 'summary'],
			['End', 'details'],
			['ArrowLeft', 'entries']
		] as const;
		for (const [key, name] of steps) {
			expect(page.press(key), key).toBe(true);
			expect(page.open(), key).toEqual(on(name));
			expect(page.doc.activeElement, key).toBe(page.tab(name));
			expect(page.window.location.hash, key).toBe(`#${name}`);
		}
		// another key is not the row's, nor one pressed with Alt, which goes back in the browser
		expect(page.press('ArrowDown')).toBe(false);
		expect(page.press('ArrowLeft', { altKey: true })).toBe(false);
		expect(page.open()).toEqual(on('entries'));
	});

	it('opens a tab on a press, and names the part open on the map when the person comes back to it', () => {
		const page = open();
		page.tab('entries').click();
		expect(page.open()).toEqual(on('entries'));
		page.tab('map').click();
		expect(page.window.location.hash).toBe('#map');
		page.one('.wf-table a[data-box="part-2"]').click();
		expect(page.window.location.hash).toBe('#part-2');
		page.tab('details').click();
		expect(page.window.location.hash).toBe('#details');
		page.tab('map').click();
		expect(page.window.location.hash).toBe('#part-2');
		expect(page.parts()).toEqual(['part-2']);
	});

	it.each([
		['#summary', 'summary', null],
		['#map', 'map', null],
		['#entries', 'entries', null],
		['#details', 'details', null],
		['#settle', 'settle', null],
		['#build-2', 'entries', null],
		['#part-2', 'map', 'part-2'],
		// the second run's Review, as the Feature was built again
		['#review-2-round-2', 'map', 'review-2-round-2'],
		['#review-2-fix-1', 'map', 'review-2-fix-1'],
		// an address that names nothing here is left alone
		['#nowhere', 'summary', null]
	])('loads %s on its tab, showing what it names', (hash, name, part) => {
		const page = open(hash);
		expect(page.open()).toEqual(on(name));
		expect(page.parts()).toEqual(part === null ? [] : [part]);
		expect(page.window.location.hash).toBe(hash);
		if (hash === '#build-2')
			expect(page.doc.getElementById('build-2')?.closest('#lb-entries')).not.toBeNull();
	});

	it('follows an address that changes on the open page, and takes the focus along from the tab it closes', () => {
		const page = open('#details');
		const link = page.one('#lb-details a[href="#build-2"]');
		link.focus();
		page.go('#build-2');
		expect(page.open()).toEqual(on('entries'));
		expect(page.doc.activeElement).toBe(page.one('#build-2'));
		page.go('#review-2-round-1');
		expect(page.open()).toEqual(on('map'));
		expect(page.parts()).toEqual(['review-2-round-1']);
	});

	it('opens the red check the status box leads to, its output shown and the focus on it', () => {
		note(20, { kind: 'buildStarted', by: 'go', branch: 'factory/9-tabs', workflow: null });
		note(21, { kind: 'checkRed', report: 'lint failed again', round: 1, rounds: 3, ticket: '1' });
		note(22, { kind: 'handed', to: 'human', why: 'the check failed', cause: 'check' });
		const page = open();
		page.one('.lb-standing a[href="#red-check"]').focus();
		page.go('#red-check');
		expect(page.open()).toEqual(on('entries'));
		const red = page.one('#red-check');
		expect(red.querySelector('details')?.hasAttribute('open')).toBe(true);
		expect(red.textContent).toContain('lint failed again');
		expect(page.doc.activeElement).toBe(red);
	});

	it('brings the last part that is the person’s into view as the Map opens, with nothing in flight', () => {
		const page = open();
		const map = page.one('.wf-map');
		const box = (left: number, width: number) => new page.window.DOMRect(left, 0, width, 10);
		map.getBoundingClientRect = () => box(0, 400);
		const yours = [...page.doc.querySelectorAll('.wf-map .lb-is-handed > a')];
		expect(yours.map((a) => a.querySelector('title')?.textContent)).toEqual([
			'Review',
			'Draft pull request'
		]);
		for (const [i, a] of yours.entries()) a.getBoundingClientRect = () => box(300 + i * 600, 100);
		Object.defineProperties(map, { scrollWidth: { value: 1200 }, clientWidth: { value: 400 } });
		page.tab('map').click();
		expect(map.scrollLeft).toBe(750);
	});

	it('takes a row of the Summary to its part on the Map, open, with the focus on it', () => {
		const page = open();
		const link = page.one('#lb-summary .lb-story a.lb-on-map');
		const to = link.getAttribute('href') ?? '';
		expect(link.textContent).toBe('Ticket #1');
		link.focus();
		page.go(to);
		expect(page.open()).toEqual(on('map'));
		expect(page.parts()).toEqual([to.slice(1)]);
		expect(page.one(to).getAttribute('aria-label')).toBe('Ticket #1');
		expect(page.doc.activeElement).toBe(page.one(to));
	});

	it('keeps the focus on the part a followed row opened where the browser drops it from the link first', () => {
		const page = open();
		const link = page.one('#lb-summary .lb-story a.lb-on-map');
		link.focus();
		link.click();
		link.blur();
		const to = link.getAttribute('href') ?? '';
		page.go(to);
		expect(page.doc.activeElement).toBe(page.one(to));
	});

	it('keeps the open tab, an open fold, the focus and a pick not yet sent through a live event', () => {
		const page = open('#entries');
		const fold = page.one('#lb-entries details[data-key]');
		fold.setAttribute('open', '');
		const key = fold.dataset['key'] ?? '';
		const summary = fold.querySelector('summary');
		if (!(summary instanceof HTMLElement)) throw new Error('no summary');
		const pick = page.one('form[data-reply] input[name="pick"][value="B"]');
		if (!(pick instanceof HTMLInputElement)) throw new Error('no pick');
		pick.checked = true;
		pick.dispatchEvent(new page.window.Event('change', { bubbles: true }));
		summary.focus();

		note(20, { kind: 'signal', signal: 'go', on: true });
		page.live();

		// the seed's 10 decisions, its 2 Reviews, each one entry with its Session, and its 2 other Sessions; then the Signal just logged
		expect(page.tab('entries').textContent).toBe('Entries 15 entries');
		expect(page.open()).toEqual(on('entries'));
		expect(page.window.location.hash).toBe('#entries');
		const after = page.one(`#lb-entries details[data-key="${key}"]`);
		expect(after.hasAttribute('open')).toBe(true);
		expect(page.doc.activeElement).toBe(after.querySelector('summary'));
		const kept = page.one('form[data-reply] input[name="pick"][value="B"]');
		expect(kept instanceof HTMLInputElement && kept.checked).toBe(true);
	});

	it('updates the Summary’s figures and rows in place while a build runs, keeping an open fold and its focus', () => {
		const status = new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(ledgerPath(root)),
			now: () => new Date(at(30)),
			pid: process.pid,
			dailyUsd: 8
		});
		const doing = (ticket: string) => {
			status.doing({
				kind: 'building',
				feature: '9',
				ticket,
				step: 'build',
				round: null,
				rounds: null,
				session: null,
				startedAt: at(25),
				tickets: ['2', '3', '4'].map((id) => ({
					id,
					title: `Title ${id}`,
					state: id < ticket ? 'built' : id === ticket ? 'building' : 'waiting'
				}))
			});
		};
		const smooth = (m: number, ticket: string) => {
			note(m, { kind: 'ticketStarted', ticket });
			note(m + 1, { kind: 'ticketBuilt', commit: 'c', ticket });
		};
		note(20, { kind: 'buildStarted', by: 'go', branch: 'factory/9-tabs', workflow: null });
		smooth(21, '2');
		smooth(23, '3');
		note(25, { kind: 'ticketStarted', ticket: '4' });
		doing('4');
		const page = open();
		const figures = () => page.one('#lb-summary .lb-figures').textContent;
		const rows = () => page.doc.querySelector('#lb-summary .lb-story')?.textContent ?? '';
		// Ticket 1 was built before this Build
		expect(figures()).toContain('3 of 4 Tickets built');
		expect(figures()).toContain('so far');
		expect(rows()).toContain('Title 4, Building now since');
		const fold = page.one('#lb-summary details[data-key="smooth"]');
		fold.setAttribute('open', '');
		const summary = page.one('#lb-summary details[data-key="smooth"] > summary');
		summary.focus();

		note(26, { kind: 'ticketBuilt', commit: 'd', ticket: '4' });
		page.live();

		expect(figures()).toContain('4 of 4 Tickets built');
		const after = page.one('#lb-summary details[data-key="smooth"]');
		expect(after.textContent).toContain('3 Tickets built without problems');
		expect(after.hasAttribute('open')).toBe(true);
		expect(page.doc.activeElement).toBe(after.querySelector('summary'));
	});

	it('closes a part picked on the map by a second press or Escape, back to the map’s own address', () => {
		const page = open('#part-2');
		page
			.one('[data-box="part-2"]')
			.dispatchEvent(new page.window.MouseEvent('click', { bubbles: true, cancelable: true }));
		expect(page.parts()).toEqual([]);
		expect(page.window.location.hash).toBe('#map');
		page
			.one('[data-box="part-2"]')
			.dispatchEvent(new page.window.MouseEvent('click', { bubbles: true, cancelable: true }));
		expect(page.parts()).toEqual(['part-2']);
		page.doc.dispatchEvent(
			new page.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
		);
		expect(page.parts()).toEqual([]);
	});

	it('keeps the focus on the tab, the part open on the map and the map’s sideways scroll through a live event', () => {
		const page = open('#part-2');
		const map = page.one('.wf-map');
		map.scrollLeft = 240;
		note(20, { kind: 'signal', signal: 'go', on: true });
		page.live();
		expect(page.parts()).toEqual(['part-2']);
		expect(page.one('.wf-map').scrollLeft).toBe(240);
		// and through one that comes while the map is closed, though a browser drops the scroll of what it does not draw
		page.tab('details').click();
		page.tab('details').focus();
		page.one('.wf-map').scrollLeft = 0;
		note(21, { kind: 'signal', signal: 'go', on: false });
		page.live();
		expect(page.open()).toEqual(on('details'));
		expect(page.doc.activeElement).toBe(page.tab('details'));
		page.tab('map').click();
		expect(page.parts()).toEqual(['part-2']);
		expect(page.one('.wf-map').scrollLeft).toBe(240);
	});

	describe('To settle', () => {
		it('opens from the status box’s one button, a button of its own the keyboard reaches, with the focus on what the tab holds', () => {
			const page = open('#details');
			expect(page.box()).toEqual({ headline: 'Waiting on you', buttons: ['Answer the question'] });
			const button = page.one('.lb-standing [data-opens-tab]');
			expect(button.tagName).toBe('BUTTON');
			expect(button.tabIndex).toBe(0);
			button.click();
			expect(page.open()).toEqual(on('settle'));
			expect(page.tab('settle').textContent).toBe('To settle 1 answer needed');
			expect(page.doc.activeElement).toBe(page.one('#lb-settle'));
			expect(page.window.location.hash).toBe('#settle');
			expect(page.one('#lb-settle form[data-reply]').closest('[hidden]')).toBeNull();
		});

		it('keeps a pick not yet sent, and the tab, through a live event that settles nothing', () => {
			const page = open('#settle');
			const pick = page.one('input[name="pick"][value="B"]');
			if (!(pick instanceof HTMLInputElement)) throw new Error('no pick');
			pick.checked = true;
			pick.dispatchEvent(new page.window.Event('change', { bubbles: true }));
			note(20, { kind: 'signal', signal: 'human', on: true });
			page.live();
			expect(page.open()).toEqual(on('settle'));
			const kept = page.one('input[name="pick"][value="B"]');
			expect(kept instanceof HTMLInputElement && kept.checked).toBe(true);
			expect(page.box().buttons).toEqual(['Answer the question']);
		});

		it('says what happened when a live event settles the last thing while it is open, and goes once the person leaves it', () => {
			const page = open('#settle');
			page.one('input[name="pick"][value="B"]').focus();
			picked();
			page.live();
			// the box moved on to the next move, and the open tab is no blank panel
			expect(page.box().headline).toBe('Ready for the Go');
			expect(page.box().buttons).toEqual(['Give the Go']);
			expect(page.open()).toEqual(on('settle'));
			expect(page.one('#lb-settle').textContent).toContain('Everything here is settled.');
			expect(page.doc.activeElement).toBe(page.one('#lb-settle'));
			// it stays through the next event too, as nobody left it
			note(20, { kind: 'signal', signal: 'human', on: false });
			page.live();
			expect(page.open()).toEqual(on('settle'));
			expect(page.doc.activeElement).toBe(page.one('#lb-settle'));
			page.tab('map').click();
			expect(page.open()).toEqual(on('map'));
			expect(page.doc.querySelector('[data-tab="settle"], #lb-settle')).toBeNull();
			// and it does not come back with the next one
			page.live();
			expect(page.open()).toEqual(on('map'));
			expect(page.doc.querySelector('[data-tab="settle"], #lb-settle')).toBeNull();
		});

		it('empties without a word of the old steps once a later Build opened its draft, and takes no focus the person had elsewhere', () => {
			const page = open('#settle');
			page.one('.lb-standing [data-opens-tab]').focus();
			note(20, { kind: 'buildStarted', by: 'go', branch: 'factory/9-tabs', workflow: null });
			note(21, { kind: 'pullOpened', url: 'https://example.test/pull/31', created: false });
			page.live();
			expect(page.open()).toEqual(on('settle'));
			expect(page.one('#lb-settle').textContent).toContain('Everything here is settled.');
			expect(page.doc.activeElement).not.toBe(page.one('#lb-settle'));
		});

		it('is there again, with its count, when a later event brings something to settle', () => {
			const page = open('#settle');
			picked();
			page.live();
			sent.clear();
			page.live();
			expect(page.open()).toEqual(on('settle'));
			expect(page.tab('settle').textContent).toBe('To settle 1 answer needed');
			expect(page.doc.querySelectorAll('#lb-settle')).toHaveLength(1);
			expect(page.doc.querySelector('[data-emptied]')).toBeNull();
		});

		it('leaves the person on their own tab when it goes while closed', () => {
			const page = open('#entries');
			picked();
			page.live();
			expect(page.open()).toEqual(on('entries'));
			expect(page.doc.querySelector('[data-tab="settle"]')).toBeNull();
		});
	});

	describe('Give the Go in the status box', () => {
		const ready = () => {
			picked();
			const page = open();
			const posts: string[] = [];
			Object.assign(page.window, {
				fetch: (url: string) => {
					posts.push(url);
					return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
				}
			});
			const go = page.one('.lb-standing [data-saction="giveGo"]');
			go.focus();
			return { page, posts, go };
		};

		it('calls the ask off on Escape and when the focus moves on, and leaves the map as it was', () => {
			const { page, posts, go } = ready();
			go.click();
			expect(go.textContent).toBe('Press again to give the Go');
			expect(go.getAttribute('aria-label')).toBe('Press again to give the Go #9');
			expect(page.press('Escape')).toBe(true);
			expect(go.textContent).toBe('Give the Go');
			expect(page.doc.activeElement).toBe(go);
			// with nothing asked, Escape is the page's again
			expect(page.press('Escape')).toBe(false);
			go.click();
			page.tab('summary').focus();
			expect(go.textContent).toBe('Give the Go');
			expect(posts).toEqual([]);
		});

		it('hands the focus to the headline once the Go is on and the button is gone', async () => {
			const { page, posts, go } = ready();
			go.click();
			go.click();
			expect(posts).toEqual(['/fleet/giveGo?feature=9']);
			// the button keeps the focus while the press is on its way
			expect(go.getAttribute('aria-disabled')).toBe('true');
			expect(page.doc.activeElement).toBe(go);
			await vi.waitFor(() => {
				expect(go.getAttribute('aria-disabled')).toBe('false');
			});
			goOn = true;
			page.live();
			// Nightjar is off here, so the box has the command that starts it, with its copy button
			expect(page.box()).toEqual({ headline: 'The Go is on', buttons: ['copy'] });
			expect(page.doc.activeElement).toBe(page.one('#lb-status'));
		});
	});

	it('leaves the round open on the map alone when Escape is pressed on another tab', () => {
		const page = open('#review-2-round-2');
		page.tab('entries').click();
		page.tab('entries').focus();
		page.press('Escape');
		expect(page.window.location.hash).toBe('#entries');
		const round = page.doc.querySelector('g[data-open="review-2-round-2"]');
		expect(round instanceof SVGElement && round.getAttribute('aria-expanded')).toBe('true');
	});
});
