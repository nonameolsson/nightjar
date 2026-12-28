import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as fc from 'fast-check';
import { Window } from 'happy-dom';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MORPH_SCRIPT } from './browser-script.js';
import { ownLogin } from './fakes/login.js';
import { holds } from './fakes/property.js';
import { FakeTracker } from './fakes/tracker.js';
import { readFactory } from './status-reader.js';
import { NO_LINKS } from './ui-links.js';
import { clock } from './ui-reads.js';
import { readUpcoming, type TrackerLists } from './ui-tracker.js';
import { factoryAsk } from './ui-wall.js';
import { drawFactory } from './ui.js';

ownLogin();
const START = new Date(2026, 10, 10, 14, 2).getTime();
let root: string;
let lists: TrackerLists;
beforeAll(async () => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-factory-'));
	const tracker = new FakeTracker('ann', () => new Date(START))
		.add({ id: '1', title: 'Audit', assignees: ['ann'], signals: ['needsInfo'] })
		.add({ id: '2', title: 'Reports', assignees: ['ann'] });
	lists = {
		last: await readUpcoming({ tracker, person: 'ann' }, () => new Date(START)),
		fault: null
	};
});
afterAll(() => {
	rmSync(root, { recursive: true, force: true });
});
beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'], now: START });
});
afterEach(() => {
	vi.useRealTimers();
});

const pages = new Map<string, { readonly page: string; readonly main: string }>();
function drawn(query: string) {
	let found = pages.get(query);
	if (found === undefined) {
		const draw = drawFactory(
			root,
			readFactory(root, { now: () => new Date(START), alive: () => true }),
			NO_LINKS,
			lists,
			true,
			undefined,
			{ repos: [], now: new Date(START), actions: true, given: new Set() },
			factoryAsk(new URLSearchParams(query))
		);
		found = { page: draw.page(), main: draw.main() };
		pages.set(query, found);
	}
	return found;
}

// what happens to a page on its stream, and what the person does meanwhile
type Action =
	| { do: 'message' }
	| { do: 'fail'; gaveUp: boolean }
	| { do: 'wait'; ms: number }
	| { do: 'press'; on: string };
const action: fc.Arbitrary<Action> = fc.oneof(
	{ weight: 2, arbitrary: fc.constant({ do: 'message' as const }) },
	{ weight: 3, arbitrary: fc.record({ do: fc.constant('fail' as const), gaveUp: fc.boolean() }) },
	{
		weight: 4,
		arbitrary: fc.record({
			do: fc.constant('wait' as const),
			ms: fc.oneof(fc.constantFrom(0, 1, 1999, 2000, 2001), fc.integer({ min: 0, max: 600_000 }))
		})
	},
	{
		weight: 2,
		arbitrary: fc.record({
			do: fc.constant('press' as const),
			on: fc.constantFrom('#win-1', '#win-2', '#row-1', '#name-shelf', '#name-yours')
		})
	}
);

// a run that fails closes its window too, or the windows of a shrink fill the memory
async function follows(actions: readonly Action[]) {
	vi.setSystemTime(START);
	const window = new Window({
		url: 'http://127.0.0.1/factory',
		settings: {
			enableJavaScriptEvaluation: true,
			suppressInsecureJavaScriptEnvironmentWarning: true
		}
	});
	try {
		plays(window, actions);
	} finally {
		await window.happyDOM.close();
	}
}

function plays(window: Window, actions: readonly Action[]) {
	const streams: EventSource[] = [];
	class EventSource {
		static readonly CLOSED = 2;
		readyState = 1;
		closed = false;
		onmessage?: (e: { data: string }) => void;
		onerror?: () => void;
		constructor(readonly url: string) {
			streams.push(this);
		}
		close() {
			this.closed = true;
		}
	}
	// the page's own clock, which only a `wait` moves
	let now = START;
	let ids = 0;
	const timers = new Map<number, { at: number; run: () => void }>();
	const setTimeout = (run: () => void, ms = 0) => {
		timers.set(++ids, { at: now + ms, run });
		return ids;
	};
	const clearTimeout = (id: number) => timers.delete(id);
	const pass = (ms: number) => {
		const until = now + ms;
		for (;;) {
			const [next] = [...timers].filter(([, t]) => t.at <= until).sort((a, b) => a[1].at - b[1].at);
			if (next === undefined) break;
			timers.delete(next[0]);
			now = next[1].at;
			vi.setSystemTime(now);
			next[1].run();
		}
		now = until;
		vi.setSystemTime(now);
	};
	const morph: unknown = window.eval(`${MORPH_SCRIPT.source};Idiomorph`);
	Object.assign(window, {
		EventSource,
		Idiomorph: morph,
		setTimeout,
		clearTimeout,
		setInterval: () => 0,
		fetch: () => Promise.resolve({ ok: true, text: () => Promise.resolve('') }),
		Date
	});
	window.document.write(drawn('').page);

	const byId = (id: string) => window.document.getElementById(id);
	const live = () => streams.findLast((s) => !s.closed);
	// when the page last heard from `nightjar ui`, and since when its stream has failed with no message after
	let heard = START;
	let failed: number | null = null;
	let lost = false;
	for (const act of actions) {
		const stream = live();
		// a stream the browser gave up on sends nothing and fails no more
		const open = stream !== undefined && stream.readyState !== EventSource.CLOSED;
		if (act.do === 'message' && open) {
			stream.readyState = 1;
			const query = stream.url.split('/events')[1] ?? '';
			stream.onmessage?.({ data: JSON.stringify(drawn(query).main) });
			heard = now;
			failed = null;
		} else if (act.do === 'fail' && open) {
			stream.readyState = act.gaveUp ? EventSource.CLOSED : 0;
			stream.onerror?.();
			failed ??= now;
		} else if (act.do === 'wait') {
			pass(act.ms);
			// the page asks again itself where the browser gave up
			if (act.ms >= 2000) expect(live()?.readyState).not.toBe(EventSource.CLOSED);
		} else if (act.do === 'press') {
			window.document
				.querySelector(act.on)
				?.dispatchEvent(
					new window.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })
				);
		}

		const line = byId('fy-lost');
		const said = byId('fy-said');
		const shows = failed !== null && now - failed >= 2000;
		expect(line?.hasAttribute('hidden')).toBe(!shows);
		const words = `This page lost nightjar ui, so it shows what it knew at ${clock(new Date(heard).toISOString())}. Is it still running?`;
		if (shows) expect(line?.textContent).toBe(words);
		// a screen reader hears of each loss once, as it starts
		if (shows && !lost) expect(said?.textContent).toBe(words);
		else expect(said?.textContent).not.toContain('This page lost');
		lost = shows;
		if (said) said.textContent = '';
	}
}

describe('the line that says the page is cut off', () => {
	it('shows exactly while the stream has failed and stayed silent for two seconds, whatever is pressed', async () => {
		await holds(fc.property(fc.array(action, { maxLength: 16, size: 'max' }), follows), 1_000);
	}, 120_000);
});
