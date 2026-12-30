// The Shortlist tab's page script (src/browser/shortlist.ts) on a press of Close, run in a stand-in page over the tab as the server draws it, with the page's own Idiomorph for a live event: what the first press shows, what the second posts, what Escape calls off, and that the comment being typed stays across a live swap.
import { Window } from 'happy-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserScript, joinScripts, MORPH_SCRIPT, serverValues } from './browser-script.js';
import { defined } from './fakes/defined.js';
import type { ShortlistFile } from './shortlist-file.js';
import { unansweredWhy } from './ui-fleet-actions.js';
import { NO_LINKS } from './ui-links.js';
import {
	CLOSE_WORDS,
	closeKey,
	noClosePresses,
	NOTHING_KNOWN,
	SHORTLIST_CLOSE_PATH,
	SHORTLIST_SCRIPT,
	shortlistTab
} from './ui-shortlist.js';

const NAME = 'shortlist-2026-11-26';
const MADE = '2026-11-26T09:00:00.000Z';
const NOW = new Date('2026-11-26T12:00:00.000Z');

const row = (issue: string, as: 'done' | 'doubled'): ShortlistFile['close'][number] => ({
	issue,
	title: `Issue ${issue}`,
	author: 'ann',
	trusted: true,
	state: { updatedAt: MADE, labels: [], signals: [], milestone: null, tickets: [] },
	evidence: null,
	as,
	why: 'Pull request #9 built it.'
});

const PLAN: ShortlistFile = {
	at: MADE,
	session: 's-1',
	costUsd: 1,
	summary: '',
	pulls: [],
	pullsUnread: [],
	next: [],
	close: [row('1', 'done'), row('2', 'doubled')],
	dropped: []
};

// The tab as the server draws it, with the issues of `closed` closed from the page and those of `gone` on the Tracker
const tab = (closed: readonly string[] = [], gone: readonly string[] = []): string => {
	const presses = noClosePresses();
	for (const id of closed) presses.closed.set(closeKey(NAME, id), new Date(NOW.getTime() + 1));
	const state = { updatedAt: MADE, labels: [], milestone: null, tickets: [] };
	const shortlisted = new Map(
		PLAN.close.map(
			(r) => [r.issue, { closed: gone.includes(r.issue), signals: [], state }] as const
		)
	);
	return String(
		shortlistTab(
			{ kind: 'read', name: NAME, plan: PLAN },
			{
				...NOTHING_KNOWN,
				now: NOW,
				links: NO_LINKS,
				tracker: {
					last: {
						at: NOW.toISOString(),
						person: 'ann',
						queue: [],
						waiting: [],
						trackerCannotList: false,
						shelf: null,
						shortlisted
					},
					fault: null
				},
				closing: { can: true, presses }
			}
		)
	);
};

type Answer = { ok: boolean; status: number; json: () => Promise<unknown> };

const windows: Window[] = [];
afterEach(() => {
	for (const w of windows.splice(0)) w.close();
});

function page(answer: () => Promise<Answer>) {
	const window = new Window({
		url: 'http://127.0.0.1/',
		settings: {
			enableJavaScriptEvaluation: true,
			suppressInsecureJavaScriptEnvironmentWarning: true
		}
	});
	windows.push(window);
	const { document } = window;
	document.body.innerHTML = `<p id="live"></p><main id="panels">${tab()}</main>`;
	const posted: { url: string; method: string; body: unknown }[] = [];
	const morph: unknown = window.eval(`${MORPH_SCRIPT.source};Idiomorph`);
	Object.assign(window, {
		Idiomorph: morph,
		fetch: (url: string, init: { method: string; body: string }) => {
			posted.push({ url, method: init.method, body: JSON.parse(init.body) });
			return answer();
		}
	});
	const script = joinScripts(
		serverValues({ unansweredWhy }),
		browserScript('morph'),
		SHORTLIST_SCRIPT
	).source;
	// what the page's other scripts give this one, and the panels' click as src/browser/page.ts hands it on
	window.eval(`
const fleetSay = (text) => { document.getElementById('live').textContent = text; };
const fleetWhy = async (res) => (await res.json()).why ?? '';
${script}
document.getElementById('panels').onclick = (e) => { closeClick(e.target); };
window.drawn = (html) => { swapIn(document.getElementById('panels'), html); applyClose(); };`);
	const rowAt = (id: string) => {
		const key = closeKey(NAME, id);
		const find = (name: string) =>
			[...document.querySelectorAll(`[data-${name}]`)].find(
				(n) => n.getAttribute(`data-${name}`) === key
			);
		return {
			ask: () => find('slask'),
			form: () => find('slform'),
			said: () => find('slresult')?.textContent ?? null,
			row: () => find('slrow')
		};
	};
	const click = (n: object) => {
		Object.assign(window, { pressed: n });
		window.eval('pressed.click()');
	};
	const field = (id: string) => defined(rowAt(id).form()?.querySelector('textarea'));
	return {
		document,
		posted,
		rowAt,
		field,
		click,
		open: (id: string) => click(defined(rowAt(id).ask())),
		send: (id: string) => click(defined(rowAt(id).form()?.querySelector('[type="submit"]'))),
		escape: () => {
			document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
		},
		live: (html: string) => {
			Object.assign(window, { markup: html });
			window.eval('drawn(markup)');
		}
	};
}

const answers = (status: number, body: object) => (): Promise<Answer> =>
	Promise.resolve({ ok: status === 200, status, json: () => Promise.resolve(body) });
const done = answers(200, { ok: true });
const hidden = (n: { hasAttribute: (name: string) => boolean } | undefined) =>
	defined(n).hasAttribute('hidden');

describe('Close on the Shortlist tab', () => {
	it('shows the comment it will post on the first press, and posts nothing', () => {
		const p = page(done);
		p.open('1');
		const { ask, form } = p.rowAt('1');
		expect(hidden(form())).toBe(false);
		expect(hidden(ask())).toBe(true);
		expect(p.field('1').value).toBe('Closing this as done. Pull request #9 built it.');
		expect(p.document.activeElement).toBe(p.field('1'));
		// one ask at a time
		expect(hidden(p.rowAt('2').form())).toBe(true);
		p.open('2');
		expect(hidden(form())).toBe(true);
		expect(hidden(p.rowAt('2').form())).toBe(false);
		expect(p.posted).toEqual([]);
	});

	it('is called off by Escape and by Leave it open, which keep what was typed and go back to the button', () => {
		const p = page(done);
		const { ask, form } = p.rowAt('1');
		p.open('1');
		p.field('1').value = 'My own words.';
		p.escape();
		expect(hidden(form())).toBe(true);
		expect(hidden(ask())).toBe(false);
		expect(p.document.activeElement).toBe(ask());
		// a live event between two presses leaves the words too
		p.live(tab());
		p.open('1');
		expect(p.field('1').value).toBe('My own words.');
		p.click(defined(form()?.querySelector('[data-slleave]')));
		expect(hidden(form())).toBe(true);
		expect(p.posted).toEqual([]);
	});

	it('posts the comment as the person changed it on the second press, once, and says the issue is closed', async () => {
		const p = page(done);
		p.open('2');
		p.field('2').value = 'Issue 7 has it.';
		p.send('2');
		p.send('2');
		p.escape();
		expect(p.rowAt('2').form()?.querySelector('[type="submit"]')?.textContent).toBe('Closing it');
		expect(p.posted).toEqual([
			{
				url: `${SHORTLIST_CLOSE_PATH}?shortlist=${NAME}&issue=2`,
				method: 'POST',
				body: { comment: 'Issue 7 has it.' }
			}
		]);
		await vi.waitFor(() => expect(p.rowAt('2').said()).toBe('Closed, and the comment is posted.'));
		expect(hidden(p.rowAt('2').form())).toBe(true);
		expect(hidden(p.rowAt('2').ask())).toBe(true);
		expect(p.document.getElementById('live')?.textContent).toBe(
			'Closed, and the comment is posted.'
		);
		expect(p.document.activeElement).toBe(p.rowAt('2').row());
		p.live(tab(['2']));
		expect(p.rowAt('2').form()).toBeUndefined();
		expect(p.rowAt('2').said()).toBe('Closed, and the comment is posted.');
	});

	it('posts no empty comment, and says why to a screen reader too until it is typed in', () => {
		const p = page(done);
		p.open('1');
		p.field('1').value = '  ';
		p.send('1');
		expect(p.posted).toEqual([]);
		const why = 'Not closed: write why it is closed first, as the comment is empty.';
		expect(p.rowAt('1').said()).toBe(why);
		expect(p.document.getElementById('live')?.textContent).toBe(why);
		expect(hidden(p.rowAt('1').form())).toBe(false);
		const field = p.field('1');
		expect(field.getAttribute('aria-invalid')).toBe('true');
		const described = (field.getAttribute('aria-describedby') ?? '')
			.split(' ')
			.map((id) => p.document.getElementById(id)?.textContent);
		expect(described).toContain(why);
		field.value = 'B';
		field.dispatchEvent(new (defined(p.document.defaultView).Event)('input', { bubbles: true }));
		expect(field.getAttribute('aria-invalid')).toBeNull();
		expect(p.rowAt('1').said()).toBe('');
	});

	it('drops what a failed press said once the row is closed on the Tracker', async () => {
		const why = 'the comment is posted on #1, but the issue could not be closed.';
		const p = page(answers(502, { ok: false, why }));
		p.open('1');
		p.send('1');
		await vi.waitFor(() => expect(p.rowAt('1').said()).toBe(`Not closed: ${why}`));
		p.live(tab([], ['1']));
		expect(p.rowAt('1').said()).toBe('');
		expect(hidden(p.document.querySelector('[data-slresult]') ?? undefined)).toBe(true);
	});

	it('says why a press was refused, keeps the comment for the next, and claims nothing where the page did not answer', async () => {
		const why = 'the comment could not be posted: gh: HTTP 502. The issue is still open.';
		const p = page(answers(502, { ok: false, why }));
		p.open('1');
		p.field('1').value = 'My own words.';
		p.send('1');
		await vi.waitFor(() => expect(p.rowAt('1').said()).toBe(`Not closed: ${why}`));
		p.live(tab());
		expect(p.rowAt('1').said()).toBe(`Not closed: ${why}`);
		expect(hidden(p.rowAt('1').form())).toBe(false);
		expect(p.field('1').value).toBe('My own words.');
		const lost = page(() => Promise.reject(new Error('gone')));
		lost.open('1');
		lost.send('1');
		await vi.waitFor(() => expect(lost.rowAt('1').said()).toBe(CLOSE_WORDS.lost));
		// nor where it hit a fault and gave no reason
		const broke = page(answers(500, {}));
		broke.open('1');
		broke.send('1');
		await vi.waitFor(() => expect(broke.rowAt('1').said()).toBe(CLOSE_WORDS.lost));
	});

	it('keeps the open form, its words and focus across a live swap, and moves focus to the row once it is closed', () => {
		const p = page(done);
		p.open('1');
		const field = p.field('1');
		field.value = 'Half a sent';
		p.live(tab());
		expect(p.field('1')).toBe(field);
		expect(field.value).toBe('Half a sent');
		expect(hidden(p.rowAt('1').form())).toBe(false);
		expect(hidden(p.rowAt('1').ask())).toBe(true);
		expect(p.document.activeElement).toBe(field);
		// closed from another window of the page
		p.live(tab(['1']));
		expect(p.rowAt('1').form()).toBeUndefined();
		expect(p.document.activeElement).toBe(p.rowAt('1').row());
	});
});
