// Today, the landing view of `nightjar ui`: Your move, Done since you left, Building, over a Code host stand-in.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { featureMarker } from './build.js';
import type { Pull } from './code-host.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTracker } from './fakes/tracker.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { fileLogbook } from './logbook.js';
import { readFactory } from './status-reader.js';
import { StatusFile } from './status.js';
import { renderPanels, startUi, type Ui } from './ui.js';
import { NO_LINKS } from './ui-links.js';
import { pullsView, watchPulls, type CodeHostReader, type PullsKnown } from './ui-pulls.js';
import { STYLE } from './ui-style.js';
import { readUpcoming, type TrackerLists } from './ui-tracker.js';

let root: string;
let ui: Ui | null;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-today-'));
	ui = null;
});
afterEach(async () => {
	await ui?.close();
	rmSync(root, { recursive: true, force: true });
});

const at = new Date(Date.UTC(2026, 10, 10, 9, 0));
const hoursAgo = (h: number) => new Date(at.getTime() - h * 60 * 60_000).toISOString();

// Ann's Tracker: #1 and #2 open with no Signal (their drafts put them in Pull request), #3 closed by its merge, #4 needs info, #5 has the Go
function tracker(): FakeTracker {
	const t = new FakeTracker('ann', () => at);
	t.add({ id: '1', title: 'Reports', assignees: ['ann'] })
		.add({ id: '2', title: 'Alerts', assignees: ['ann'] })
		.add({ id: '3', title: 'Exports', assignees: ['ann'], open: false })
		.add({ id: '4', title: 'Audit log', assignees: ['ann'], signals: ['needsInfo'] })
		.add({ id: '5', title: 'Saved filters', assignees: ['ann'], signals: ['go'] });
	return t;
}

const read = async (t: FakeTracker): Promise<TrackerLists> => ({
	last: await readUpcoming({ tracker: t, person: 'ann' }, () => at),
	fault: null
});

// A Feature's draft, opened `opened` hours before `at`, as its Logbook shows it
async function drafted(host: FakeCodeHost, feature: string, opened: number): Promise<Pull> {
	const pull = await host.createDraft({
		title: `Feature ${feature}`,
		head: `factory/${feature}-x`,
		base: 'main',
		body: `Nightjar built #${feature}.\n\n${featureMarker(feature)}`
	});
	host.pulls = host.pulls.map((p) => (p.id === pull.id ? { ...p, openedAt: hoursAgo(opened) } : p));
	fileLogbook(root).write({
		at: hoursAgo(opened),
		feature,
		kind: 'pullOpened',
		url: pull.url,
		created: true
	});
	return pull;
}

// #1 opened 5 hours ago, #2 3 hours ago with a conflict, #3 opened 30 hours ago and merged an hour ago
async function host(): Promise<FakeCodeHost> {
	const h = new FakeCodeHost();
	await drafted(h, '1', 5);
	const conflicting = await drafted(h, '2', 3);
	h.pulls = h.pulls.map((p) => (p.id === conflicting.id ? { ...p, conflict: 'yes' as const } : p));
	const merged = await drafted(h, '3', 30);
	h.merge(merged, hoursAgo(1));
	return h;
}

async function look(h: CodeHostReader): Promise<PullsKnown> {
	const watch = watchPulls({
		root,
		codeHost: () => Promise.resolve(h),
		onLists: () => new Set(['1', '2', '3', '4', '5']),
		changed: () => {},
		every: () => () => {},
		now: () => at
	});
	await watch.looking();
	watch.stop();
	return watch.known();
}

const status = () =>
	new StatusFile({
		path: join(root, '.factory', 'status.json'),
		spend: fileSpend(ledgerPath(root)),
		now: () => at,
		pid: 42,
		dailyUsd: 8
	});

async function page(given?: CodeHostReader): Promise<string> {
	const known = await look(given ?? (await host()));
	const lists = await read(tracker());
	const view = readFactory(root, { now: () => at, alive: () => true });
	return renderPanels(root, view, NO_LINKS, lists, false, undefined, pullsView(root, known, at));
}

const todayOf = (html: string) =>
	html.split('<div class="today">')[1]?.split('<div class="board">')[0] ?? '';
const bandOf = (html: string, band: string) =>
	todayOf(html).split(`<section class="band" data-band="${band}"`)[1]?.split('</section>')[0] ?? '';
const ids = (part: string, attr = 'data-id') =>
	[...part.matchAll(new RegExp(`<article[^>]* ${attr}="([^"]+)"`, 'g'))].map((m) => m[1]);

describe('Today', () => {
	it('opens on three bands in the order a person comes back to them: Your move, Done, Building', async () => {
		const html = await page();
		const bands = [...todayOf(html).matchAll(/<section class="band" data-band="(\w+)"/g)];
		expect(bands.map((m) => m[1])).toEqual(['yours', 'done', 'running']);
		// the third band is named for the Standing it holds, as the Board's Mat is, never "Running"
		expect(bandOf(html, 'running')).toContain('<h2 id="band-running">Building</h2>');
		expect(todayOf(html)).not.toContain('>Running<');
		// it comes before the other views, and no other view repeats its first band as a line of its own
		expect(html.indexOf('<div class="today">')).toBeLessThan(html.indexOf('<div class="board">'));
		expect(html).not.toContain('id="yours"');
		expect(STYLE).not.toContain('#yours');
	});

	it('puts in Your move what waits on the person, and a pull request that asks more of them than a review', async () => {
		const html = await page();
		const yours = bandOf(html, 'yours');
		expect(yours).toContain('<h2 id="band-yours">Your move</h2><i class="tally">2</i>');
		// the needs info Feature as its Board card, its help box apart from the Board's
		expect(yours).toContain('class="entry waiting"');
		expect(yours).toContain(
			'data-panel="help-today-4" aria-expanded="false" aria-controls="help-today-4"'
		);
		expect(yours).toContain('id="help-today-4"');
		// the draft with a conflict asks the person; the plain draft only waits for review, so it is in Done alone
		expect(ids(yours)).toEqual(['4', '2']);
		// the run header and the tab's title count the same two, so every count of the person's move agrees
		expect(html).toMatch(/your move<\/span> <b data-moves="2">2<\/b>/);
	});

	it('lists in Done every pull request opened and merged, newest first, with when for the window', async () => {
		const done = bandOf(await page(), 'done');
		// #2's pull request opened, but it asks the person, so its card is in Your move alone
		expect(ids(done)).toEqual(['3', '1']);
		expect(ids(done, 'data-done')).toEqual(['merged', 'opened']);
		expect(done).toContain(`data-at="${hoursAgo(1)}"`);
		expect(done).toContain(`data-at="${hoursAgo(5)}"`);
		// each card keeps its Standing's words; the page script fills the window's words and count
		expect(done).toContain('<p class="label">Merged</p>');
		expect(done).toContain('<p class="label">Pull request</p>');
		expect(done).toContain('Done <span data-since>today</span>');
		expect(done).toContain('data-done-none hidden>Nothing finished <span data-since>today</span>.');
	});

	it('shows a Feature in one band only: Done counts only its own cards, and names a pull request in Your move by its id, linked to its card there', async () => {
		const html = await page();
		const yours = bandOf(html, 'yours');
		expect(ids(yours)).toContain('2');
		expect(yours).toContain('<article id="yours-2" class="entry pull"');
		const done = bandOf(html, 'done');
		expect(done).not.toContain('data-id="2"');
		// the count equals the cards it shows
		expect(done).toContain('<i class="tally" data-done-count>2</i>');
		expect(ids(done)).toHaveLength(2);
		// the page script shows the line while the opening is inside the window
		expect(done).toContain(
			`<p class="meta" data-at="${hoursAgo(3)}" data-yours hidden><a href="#yours-2">#2</a> is in Your move</p>`
		);
	});

	it('says in Done that Merged is not known from a Code host that cannot say which pull requests merged', async () => {
		const h = await host();
		const listOnly: CodeHostReader = { openPulls: h.openPulls, nightjarDrafts: h.nightjarDrafts };
		const done = bandOf(await page(listOnly), 'done');
		expect(done).toContain('Merged is not known: not available from this Code host.');
		expect(done).not.toContain('data-done="merged"');
	});

	it('says in Building what the run is doing where no card does, then the Queue in a line', async () => {
		const html = await page();
		const off = bandOf(html, 'running');
		expect(off).toContain('Nightjar is off, so nothing is being built.');
		// how to start it is the run header's to say, once, on every view
		expect(off).not.toContain('data-copy="nightjar --watch"');
		expect(html).toMatch(/<\/header><p class="held">.*data-copy="nightjar --watch"/);
		expect(off).toMatch(/1 Feature in the Queue; next .*Saved filters/);
		expect(off).toContain('<a class="open" href="#board">Board</a>');

		status().doing({ kind: 'idle', nextPollAt: hoursAgo(-0.05) });
		const idle = bandOf(await page(), 'running');
		expect(idle).toContain('Nothing is being built. The next poll is in <time data-until=');

		status().doing({ kind: 'paused', why: 'the day is over $8.00', until: hoursAgo(-3) });
		const paused = bandOf(await page(), 'running');
		expect(paused).toMatch(
			/Paused until <time[^>]*>[^<]*<\/time>: the day is over \$8\.00\. No new build starts\./
		);
	});

	it('is the view a bare URL opens, with the Board one link away', async () => {
		ui = await startUi({ root, port: 0, now: () => at, alive: () => true });
		const got = await fetch(`http://127.0.0.1:${String(ui.port)}/`);
		const html = await got.text();
		expect(html).toContain('<main id="panels" data-view="today" tabindex="-1">');
		expect(html).toContain(
			'<a href="#today" data-view="today" data-on="true" aria-current="page">Today</a>'
		);
		expect(html).toContain('<a href="#board" data-view="board">Board</a>');
	});
});

describe("Today's window, in the browser", () => {
	// the whole page as `nightjar ui` serves it, with its scripts
	const served = async () => {
		ui = await startUi({ root, port: 0, now: () => at, alive: () => true });
		return (await fetch(`http://127.0.0.1:${String(ui.port)}/`)).text();
	};
	// Done's cards as the page script finds them, each with when it finished and whether it merged
	const card = (at: string, done: string, yours?: '') => ({
		dataset: yours === undefined ? { at, done } : { at, done, yours },
		hidden: yours !== undefined
	});
	const node = () => ({ textContent: '', hidden: true });

	function run(html: string, kept: unknown, now: number, cards: ReturnType<typeof card>[]) {
		const glance =
			html
				.split('<script>')
				.slice(1)
				.map((c) => c.split('</script>')[0] ?? '')
				.find((c) => c.includes('function glanceAfter(')) ?? '';
		const store: Record<string, string> = { 'nightjar-left:o/app': JSON.stringify(kept) };
		const since = [node(), node()];
		const parts = {
			'[data-done-count]': node(),
			'[data-done-said]': node(),
			'[data-done-none]': node(),
			'[data-done-more]': { ...node(), querySelector: () => node() }
		};
		const band = {
			querySelectorAll: (sel: string) =>
				sel === '[data-at]' ? cards : sel === '[data-since]' ? since : [],
			querySelector: (sel: string) => (sel in parts ? parts[sel as keyof typeof parts] : null)
		};
		const element = () => ({ append: () => {} });
		class FixedDate extends Date {
			constructor(...args: [] | [number]) {
				super(args[0] ?? now);
			}
			static override now() {
				return now;
			}
		}
		runInNewContext(glance, {
			Date: FixedDate,
			JSON,
			Map,
			Set,
			Array,
			String,
			matchMedia: () => ({ matches: false, addEventListener: () => {} }),
			getComputedStyle: () => ({ getPropertyValue: () => '#000' }),
			addEventListener: () => {},
			setInterval: () => 0,
			localStorage: {
				getItem: (k: string) => store[k] ?? null,
				setItem: (k: string, v: string) => (store[k] = v)
			},
			document: {
				documentElement: {},
				head: element(),
				visibilityState: 'visible',
				addEventListener: () => {},
				getElementById: () => ({ href: '' }),
				createElement: element,
				querySelector: (sel: string) =>
					sel === '#top h1' ? { textContent: 'o/app' } : sel === '[data-band="done"]' ? band : null,
				querySelectorAll: () => []
			}
		});
		return { since, parts, store };
	}

	it('shows only what finished since the person left, counts it, says the window, and keeps it for next time', async () => {
		const html = await served();
		const now = at.getTime();
		const left = now - 2 * 60 * 60_000;
		const cards = [
			card(hoursAgo(1), 'merged'),
			card(hoursAgo(1.5), 'opened'),
			card(hoursAgo(5), 'opened')
		];
		// away for two hours: the window moves on by itself to when they left
		const { since, parts, store } = run(html, { since: 0, seen: left }, now, cards);
		expect(cards.map((c) => c.hidden)).toEqual([false, false, true]);
		expect(parts['[data-done-count]'].textContent).toBe('2');
		expect(parts['[data-done-said]'].textContent).toBe('1 pull request opened, 1 merged');
		expect(parts['[data-done-none]'].hidden).toBe(true);
		expect(since[0]?.textContent).toMatch(/^since /);
		expect(JSON.parse(store['nightjar-left:o/app'] ?? '{}')).toEqual({ since: left, seen: now });
	});

	it('leaves a pull request that sits in Your move out of the count, and shows the line that names it while it is inside the window', async () => {
		const html = await served();
		const now = at.getTime();
		const cards = [
			card(hoursAgo(1), 'merged'),
			card(hoursAgo(1.5), 'opened', ''),
			card(hoursAgo(1.8), 'opened'),
			card(hoursAgo(5), 'opened', '')
		];
		const { parts } = run(html, { since: 0, seen: now - 2 * 60 * 60_000 }, now, cards);
		expect(cards.map((c) => c.hidden)).toEqual([false, false, false, true]);
		expect(parts['[data-done-count]'].textContent).toBe('2');
		expect(parts['[data-done-said]'].textContent).toBe('1 pull request opened, 1 merged');
		expect(parts['[data-done-more]'].hidden).toBe(true);
	});

	it('says nothing finished, and keeps the band, when nothing did', async () => {
		const html = await served();
		const now = at.getTime();
		const cards = [card(hoursAgo(5), 'opened')];
		const { parts } = run(html, { since: now - 60_000, seen: now - 60_000 }, now, cards);
		expect(cards[0]?.hidden).toBe(true);
		expect(parts['[data-done-count]'].textContent).toBe('0');
		expect(parts['[data-done-said]'].textContent).toBe('');
		expect(parts['[data-done-none]'].hidden).toBe(false);
	});
});
