import { HTMLElement, Window } from 'happy-dom';
import { afterEach, describe, expect, it } from 'vitest';
import type { SessionView } from './logbook-reader.js';
import { MORPH_SCRIPT } from './browser-script.js';
import type { Alive, SessionWhere } from './session-where.js';
import { sessionPage, sessionUpdate } from './ui.js';
import { viewPatch } from './view-patch.js';

// An element the happy-dom page holds, as one a spec can click and focus; anything else, nothing included, fails the spec where it was looked for.
function element(found: unknown): HTMLElement {
	if (found instanceof HTMLElement) return found;
	throw new Error(`no HTML element: ${String(found)}`);
}

// The scripts a followed Session page runs (TRANSCRIPT_SCRIPT.source in src/ui-transcript.ts, then SESSION_SCRIPT in src/ui.ts), run by happy-dom against the page `sessionPage` draws, with an EventSource the spec sends events through. Each event brings the whole Transcript view again; what the page shows after it is held to what the server draws for all the lines at once.

const assistant = (content: object) =>
	JSON.stringify({ type: 'assistant', message: { content: [content] } });
const text = (t: string) => assistant({ type: 'text', text: t });
const read = (id: string, file: string) =>
	assistant({ type: 'tool_use', id, name: 'Read', input: { file_path: file } });
const answer = (id: string, content: string, failed = false) =>
	JSON.stringify({
		type: 'user',
		message: {
			content: [
				{ type: 'tool_result', tool_use_id: id, content, ...(failed ? { is_error: true } : {}) }
			]
		}
	});

const session = (transcript: readonly string[]): SessionView => ({
	id: 'sess-1',
	runs: [],
	lines: [],
	transcript
});

let opened: Window[] = [];
afterEach(async () => {
	await Promise.all(opened.map((w) => w.happyDOM.close()));
	opened = [];
});

// The page drawn with `drawn` at `hash`, its scripts run; `send` gives it the event that brings `added` as the server would, and `view` is the Transcript as the page has it.
function follow(drawn: readonly string[], hash = '', where: SessionWhere | null = null) {
	const window = new Window({
		url: `http://127.0.0.1/sessions/sess-1${hash}`,
		settings: { enableJavaScriptEvaluation: true }
	});
	opened.push(window);
	const sources: { url: string; onmessage?: (e: { data: string }) => void; closed: boolean }[] = [];
	class EventSource {
		url: string;
		onmessage?: (e: { data: string }) => void;
		onerror?: () => void;
		closed = false;
		constructor(url: string) {
			this.url = url;
			sources.push(this);
		}
		close() {
			this.closed = true;
		}
	}
	// happy-dom runs each of the page's scripts in a scope of its own, where a browser shares one, so the page's Idiomorph goes on the window here
	const morph: unknown = window.eval(`${MORPH_SCRIPT.source};Idiomorph`);
	// the lines whose detail the pane asks the server for; an answer never comes, so the pane keeps the line it showed
	const asked: string[] = [];
	const fetch = (url: unknown) => {
		asked.push(String(url));
		return new Promise(() => undefined);
	};
	Object.assign(window, { EventSource, Idiomorph: morph, fetch });
	const document = window.document;
	document.write(sessionPage(session(drawn), undefined, { live: true, where }));
	const view = document.getElementById('session-view');
	if (view === null) throw new Error('the page has no #session-view');
	let all = [...drawn];
	// the view the stream sent last, so each event brings only the pieces that changed, as the server's stream sends it; a stream's first event brings it whole
	let sent = '';
	const send = (added: readonly string[], state: 'going' | 'ended' = 'going') => {
		all = [...all, ...added];
		const update = sessionUpdate({
			session: session(all),
			lines: [],
			cursor: { start: null, given: all.length },
			state
		});
		const event = { head: update.head, view: viewPatch(sent, update.view), done: update.done };
		sent = update.view;
		sources.at(-1)?.onmessage?.({ data: JSON.stringify(event) });
	};
	// the line the page shows selected
	const selected = () =>
		view.querySelector('.tx-list a[aria-current="true"]')?.getAttribute('data-at') ?? null;
	const shown = () =>
		[...view.querySelectorAll('.tx-detail')]
			.filter((d) => !d.hasAttribute('hidden'))
			.map((d) => d.getAttribute('data-at'));
	return {
		document,
		view,
		send,
		sources,
		selected,
		shown,
		asked,
		head: document.getElementById('session-head')
	};
}

describe('a followed Session page', () => {
	// a Session of no Feature, running, as `sessionWhere` reads one: begun 5 minutes ago, its Transcript last written `quiet` ago
	const alive = (quietMs: number, over: Partial<Alive> = {}): SessionWhere => ({
		feature: null,
		repo: null,
		home: true,
		base: null,
		branch: null,
		build: null,
		building: false,
		attempt: null,
		model: null,
		effort: null,
		commit: null,
		pullUrl: null,
		running: null,
		review: false,
		alive: {
			startedAt: new Date(Date.now() - 5 * 60_000).toISOString(),
			wroteAt: new Date(Date.now() - quietMs).toISOString(),
			stuckMs: 10 * 60_000,
			readAt: new Date().toISOString(),
			...over
		}
	});
	const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

	it('says how long a running Session has run and when it last wrote, and Stuck once it has written nothing for the limit', () => {
		const at = follow([text('Reading')], '', alive(20_000));
		const times = [...(at.head?.querySelectorAll('.alive time') ?? [])].map((t) => t.textContent);
		expect(times).toEqual([expect.stringMatching(/^5m 0\ds$/), 'just now']);
		expect(at.head?.querySelector('.stuck')?.textContent).toBe('');
		const quiet = follow([text('Reading')], '', alive(11 * 60_000));
		const stuck = quiet.head?.querySelector('.stuck');
		expect(stuck?.textContent).toBe(
			'Stuck: nothing written to its Transcript for 10 minutes or more'
		);
		expect(stuck?.querySelector('.tmark')?.getAttribute('data-trouble')).toBe('stuck');
		expect(quiet.head?.querySelector('.alive time[data-ago]')?.textContent).toBe('11m ago');
	});

	it('says what its Build waits for and never Stuck while it waits to run a command, however long its Transcript is quiet', () => {
		const wait = 'Waiting to run the check, 2 ahead';
		const where = alive(5 * 3_600_000, { wait });
		// as the server writes it, and after the script has judged it
		const drawn = sessionPage(session([text('Reading')]), undefined, { live: true, where });
		expect(drawn).toContain(`· ${wait}</span>`);
		expect(drawn).not.toContain('data-trouble="stuck"');
		const { head } = follow([text('Reading')], '', where);
		expect(head?.querySelector('.alive')?.textContent).toContain(wait);
		expect(head?.querySelector('.stuck')?.textContent).toBe('');
	});

	it('counts the end of a wait as a sign of life, and says Stuck once the limit has passed since', () => {
		const said = (waitedUntil: string) => {
			const where = alive(5 * 3_600_000, { waitedUntil });
			const drawn = sessionPage(session([text('Reading')]), undefined, { live: true, where });
			const { head } = follow([text('Reading')], '', where);
			const stuck = head?.querySelector('.stuck')?.textContent ?? '';
			return [drawn.includes('data-trouble="stuck"'), stuck.startsWith('Stuck')];
		};
		expect(said(minutesAgo(1))).toEqual([false, false]);
		expect(said(minutesAgo(11))).toEqual([true, true]);
	});

	it('writes how long it has run and when it last wrote into the page, so they read with no script', () => {
		const page = sessionPage(session([text('Reading')]), undefined, {
			live: true,
			where: alive(11 * 60_000)
		});
		expect(page).toMatch(/<span class="alive">for <time [^>]*>5m 0\ds<\/time>/);
		expect(page).toMatch(/data-ago [^>]*>11m ago<\/time>/);
		expect(page).toContain(
			'Stuck<span class="sr">: nothing written to its Transcript for 10 minutes or more</span>'
		);
	});

	it('is sent only the pieces of the view that changed, and draws the whole', () => {
		const many = Array.from({ length: 30 }, (_, i) => [
			read(`r${String(i)}`, `f${String(i)}.ts`),
			answer(`r${String(i)}`, 'x'),
			text(`Step ${String(i)}`)
		]).flat();
		const { view, send, sources } = follow([text('Reading'), ...many]);
		const events: string[] = [];
		const source = sources.at(-1);
		const heard = source?.onmessage;
		if (source !== undefined && heard !== undefined)
			source.onmessage = (e) => {
				events.push(e.data);
				heard(e);
			};
		send([]);
		send([answer('a', 'x'), text('Running'), read('b', 'b.ts')]);
		const [first, second] = events.map((e) => {
			const got: unknown = JSON.parse(e);
			return typeof got === 'object' && got !== null && 'view' in got
				? JSON.stringify(got.view)
				: '';
		});
		// the second names the pieces it shares with the first by their numbers
		expect(second).toMatch(/[[,]\d+[,\]]/);
		expect(second?.length ?? 0).toBeLessThan((first?.length ?? 0) / 2);
		expect(view.querySelectorAll('.tx-passage')).toHaveLength(32);
	});

	it('morphs the head an event brings, so what it kept stays the same element', () => {
		const { send, head } = follow([text('Reading the ticket')]);
		const title = head?.querySelector('h1');
		expect(head?.querySelector('.state')?.textContent).toBe('running');
		send([], 'ended');
		expect(head?.querySelector('.state')).toBeNull();
		expect(head?.textContent).toContain('No outcome or cost was recorded');
		expect(head?.querySelector('h1')).toBe(title);
		expect(title?.isConnected).toBe(true);
	});

	it('opens its events, and follows the end of the Transcript from the first', () => {
		const { sources, selected, shown, asked, document } = follow([
			text('Reading'),
			read('a', 'a.ts')
		]);
		expect(sources.map((s) => s.url)).toEqual(['/sessions/sess-1/events']);
		expect(selected()).toBe('call-1');
		// the pane was drawn with the first line's words; the newest line's detail is asked for, and the words stay until it comes
		expect(asked.at(-1)).toBe('/sessions/sess-1/lines/call-1');
		expect(shown()).toEqual(['passage-1']);
		expect(document.getElementById('follow-said')?.textContent).toBe(
			'Following the end of the Transcript.'
		);
	});

	it('draws the whole view an event brings, and selects the newest line while following', () => {
		const { view, send, selected, asked } = follow([text('Reading'), read('a', 'a.ts')]);
		send([answer('a', 'x'), text('Running'), read('b', 'b.ts')]);
		expect(view.querySelectorAll('.tx-passage')).toHaveLength(2);
		expect(selected()).toBe('call-2');
		expect(asked.at(-1)).toBe('/sessions/sess-1/lines/call-2');
	});

	it('keeps an open fold open and the line the person chose, and pauses following', () => {
		const { view, send, selected, document } = follow([
			text('Reading'),
			read('a', 'a.ts'),
			answer('a', 'x'),
			read('b', 'b.ts'),
			answer('b', 'y')
		]);
		const fold = view.querySelector('details[data-key="fold-1"]');
		fold?.setAttribute('open', '');
		element(view.querySelector('a[data-at="passage-1"]')).click();
		expect(selected()).toBe('passage-1');
		expect(document.getElementById('follow-said')?.textContent).toBe(
			'Paused. Follow goes back to the end of the Transcript.'
		);
		send([read('c', 'c.ts')]);
		expect(view.querySelector('details[data-key="fold-1"]')?.hasAttribute('open')).toBe(true);
		expect(selected()).toBe('passage-1');
		// Follow goes back to the newest line
		element(document.getElementById('follow')).click();
		expect(selected()).toBe('call-3');
	});

	it('opens paused at the line its address names', () => {
		const { send, selected } = follow([text('Reading'), read('a', 'a.ts')], '#passage-1');
		expect(selected()).toBe('passage-1');
		send([read('b', 'b.ts')]);
		expect(selected()).toBe('passage-1');
	});

	it('marks a Passage failed when an event says its Tool call failed', () => {
		const { view, send } = follow([text('Testing'), read('a', 'a.ts')]);
		expect(view.querySelector('#passage-1')?.className).toBe('tx-passage');
		send([answer('a', 'ENOENT', true)]);
		expect(view.querySelector('#passage-1')?.className).toBe('tx-passage failed');
	});

	it('takes off the live mark, hides Follow and closes the stream once the Session is done', () => {
		const { view, send, sources, document } = follow([text('One')]);
		expect(view.classList.contains('live')).toBe(true);
		send([read('a', 'a.ts')]);
		expect(view.classList.contains('live')).toBe(true);
		send([], 'ended');
		expect(view.classList.contains('live')).toBe(false);
		expect(document.getElementById('follow-bar')?.hasAttribute('hidden')).toBe(true);
		expect(sources.at(-1)?.closed).toBe(true);
	});
});
