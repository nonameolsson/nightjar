import { Window } from 'happy-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { MORPH_SCRIPT } from './browser-script.js';
import type { SessionLine } from './session-render.js';
import { sessionPage, sessionUpdate } from './ui.js';

// The script a followed Session page runs (SESSION_SCRIPT in src/ui.ts), run by happy-dom against the page `sessionPage` draws, with an EventSource the spec sends events through. What the page shows after an event is held to what the server draws for all the lines at once.

const text = (t: string): SessionLine => ({ kind: 'text', text: t });
const tool = (t: string): SessionLine => ({ kind: 'tool', text: t });
const result = (t: string, failed = false): SessionLine =>
	failed ? { kind: 'result', text: t, failed: true } : { kind: 'result', text: t };

const session = (lines: readonly SessionLine[]) => ({ id: 'sess-1', runs: [], lines });

let opened: Window[] = [];
afterEach(async () => {
	await Promise.all(opened.map((w) => w.happyDOM.close()));
	opened = [];
});

// The page drawn with `drawn`, its scripts run; `send` gives it the event that brings `added` as the server would, and `log` is the Transcript as the page has it.
function follow(drawn: readonly SessionLine[]) {
	const window = new Window({
		url: 'http://127.0.0.1/sessions/sess-1',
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
	const morph: unknown = window.eval(`${MORPH_SCRIPT};Idiomorph`);
	Object.assign(window, { EventSource, Idiomorph: morph });
	const document = window.document;
	document.write(sessionPage(session(drawn), undefined, true));
	const log = document.getElementById('log');
	if (log === null) throw new Error('the page has no #log');
	let given = drawn.length;
	let all = [...drawn];
	const send = (added: readonly SessionLine[], state: 'going' | 'ended' = 'going') => {
		all = [...all, ...added];
		const update = sessionUpdate(
			{
				session: session(all),
				lines: added,
				cursor: { start: null, given: all.length },
				state
			},
			given
		);
		given = all.length;
		const source = sources.at(-1);
		source?.onmessage?.({ data: JSON.stringify(update) });
	};
	// the server's drawing of every line so far, parsed by the same document so both are serialised alike
	const expected = () => {
		const page = new window.DOMParser().parseFromString(
			sessionPage(session(all), undefined, true),
			'text/html'
		);
		return page.getElementById('log')?.innerHTML;
	};
	return { log, send, expected, sources, head: document.getElementById('session-head') };
}

describe('a followed Session page', () => {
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

	it('opens its events from the line it was drawn with', () => {
		const { sources } = follow([text('Reading the ticket')]);
		expect(sources.map((s) => s.url)).toEqual(['/sessions/sess-1/events?from=1']);
	});

	it('moves the calls an event starts with into the fold of the Passage before, recounts it, and marks it failed', () => {
		const { log, send, expected } = follow([
			text('Reading the ticket'),
			tool('Bash: ls'),
			result('src')
		]);
		send([tool('Bash: npm test'), result('boom', true), text('Fixing it'), tool('Read: a.ts')]);
		expect(log.querySelector('.cont')).toBeNull();
		const passages = log.querySelectorAll(':scope > li');
		expect(passages).toHaveLength(2);
		const first = passages[0];
		expect(first?.querySelectorAll('details.calls')).toHaveLength(1);
		expect(first?.querySelectorAll('li.call')).toHaveLength(2);
		expect(first?.querySelector('summary')?.innerHTML).toBe(
			'2 tool calls <small>Bash ×2</small> <em>1 failed</em>'
		);
		expect(first?.className).toBe('say failed');
		expect(log.innerHTML).toBe(expected());
	});

	it('gives a Passage that had no calls the fold an event starts with, and marks it changed', () => {
		const { log, send, expected } = follow([text('Writing the fix')]);
		send([tool('Edit: src/a.ts'), result('ok')]);
		expect(log.querySelector('.cont')).toBeNull();
		const passages = log.querySelectorAll(':scope > li');
		expect(passages).toHaveLength(1);
		expect(passages[0]?.className).toBe('say changed');
		expect(passages[0]?.querySelector('summary')?.innerHTML).toBe(
			'1 tool call <small>Edit</small>'
		);
		expect(log.innerHTML).toBe(expected());
	});

	it('takes a failure an event brings over a change the Passage already had', () => {
		const { log, send, expected } = follow([text('Editing'), tool('Write: b.ts')]);
		expect(log.querySelector(':scope > li')?.className).toBe('say changed');
		send([result('', true)]);
		expect(log.querySelector(':scope > li')?.className).toBe('say failed');
		expect(log.innerHTML).toBe(expected());
	});

	// each split is the calls the page was drawn with, then those an event joins to them; the script's count must read as the server's tallyHtml for them all
	it.each([
		['one tool, then more of it', [tool('Bash: a')], [tool('Bash: b'), tool('Bash: c')]],
		[
			'tools in the order first used',
			[tool('Read: a'), tool('Bash: b')],
			[tool('Read: c'), tool('Edit: d'), tool('Bash: e')]
		],
		['output with no call', [result('hi')], [result('more', true)]],
		[
			'failures on both sides',
			[tool('Bash: a'), result('x', true)],
			[tool('Bash: b'), result('', true), tool('Grep: c')]
		],
		['a tool whose name needs escaping', [tool('A&B: x')], [tool('A&B: y'), tool('<C>: z')]]
	])('counts a joined fold as the server does: %s', (_name, drawn, added) => {
		const { log, send, expected } = follow([text('Working'), ...drawn]);
		send([...added, text('Done')]);
		expect(log.querySelector('.cont')).toBeNull();
		expect(log.innerHTML).toBe(expected());
	});

	it('leaves an event that starts with words as its own Passage', () => {
		const { log, send, expected } = follow([text('One'), tool('Bash: a')]);
		send([text('Two'), tool('Edit: b')]);
		expect(log.querySelectorAll(':scope > li')).toHaveLength(2);
		expect(log.innerHTML).toBe(expected());
	});

	it('stops marking the newest Passage as worked on, and closes the stream, once the Session is done', () => {
		const { log, send, sources } = follow([text('One')]);
		expect(log.classList.contains('live')).toBe(true);
		send([tool('Bash: a')]);
		expect(log.classList.contains('live')).toBe(true);
		send([], 'ended');
		expect(log.classList.contains('live')).toBe(false);
		expect(sources.at(-1)?.closed).toBe(true);
	});
});
