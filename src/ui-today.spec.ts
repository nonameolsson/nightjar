// Today, the landing view of `nightjar ui`: Your move, Done since you left, Running, over a Code host stand-in.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runInStandIn } from './fakes/browser.js';
import { featureMarker } from './build.js';
import type { Pull } from './code-host.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTracker } from './fakes/tracker.js';
import { escape } from './html.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { fileLoginPauses, loginPausePath } from './login-pause.js';
import { overageWords, pauseWords, warningWords } from './run.js';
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
// the Claude login the page reads a Pause of: a folder of the spec's own, so the machine's own login never reaches a page
let login: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-today-'));
	login = mkdtempSync(join(tmpdir(), 'nightjar-today-login-'));
	vi.stubEnv('CLAUDE_CONFIG_DIR', login);
	vi.stubEnv('XDG_CONFIG_HOME', login);
	ui = null;
});
afterEach(async () => {
	vi.unstubAllEnvs();
	await ui?.close();
	rmSync(root, { recursive: true, force: true });
	rmSync(login, { recursive: true, force: true });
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
	return renderPanels(root, view, NO_LINKS, lists, false, undefined, pullsView(root, known, at), {
		repos: [],
		now: at
	});
}

const todayOf = (html: string) =>
	html.split('<div class="today">')[1]?.split('<div class="board">')[0] ?? '';
const bandOf = (html: string, band: string) =>
	todayOf(html).split(`<section class="band" data-band="${band}"`)[1]?.split('</section>')[0] ?? '';
const ids = (part: string, attr = 'data-id') =>
	[...part.matchAll(new RegExp(`<article[^>]* ${attr}="([^"]+)"`, 'g'))].map((m) => m[1]);

describe('Today', () => {
	it('opens on three bands in the order a person comes back to them: Your move, Done, Running', async () => {
		const html = await page();
		const bands = [...todayOf(html).matchAll(/<section class="band" data-band="(\w+)"/g)];
		expect(bands.map((m) => m[1])).toEqual(['yours', 'done', 'running']);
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

	it('shows a Feature in one band only: a pull request in Your move has no card in Done, which still counts it', async () => {
		const html = await page();
		expect(ids(bandOf(html, 'yours'))).toContain('2');
		const done = bandOf(html, 'done');
		expect(done).not.toContain('data-id="2"');
		// what the page script counts, and says sits in Your move
		expect(done).toContain(`<i data-at="${hoursAgo(3)}" data-done="opened" data-yours hidden></i>`);
		expect(done).toContain('<i class="tally" data-done-count>3</i>');
	});

	it('says in Done that Merged is not known from a Code host that cannot say which pull requests merged', async () => {
		const h = await host();
		const listOnly: CodeHostReader = { openPulls: h.openPulls, nightjarDrafts: h.nightjarDrafts };
		const done = bandOf(await page(listOnly), 'done');
		expect(done).toContain('Merged is not known: not available from this Code host.');
		expect(done).not.toContain('data-done="merged"');
	});

	it('says in Running what the run is doing where no card does, then the Queue in a line', async () => {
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

		// a Pause is the banner's to say, above Your move; Running does not repeat it
		status().doing({ kind: 'paused', why: 'the day is over $8.00', until: hoursAgo(-3) });
		const paused = bandOf(await page(), 'running');
		expect(paused).not.toContain('Paused');
		expect(paused).not.toContain('the day is over');
		expect(paused).toContain('Nothing is being built.');
	});

	describe('the run’s banner, above Your move', () => {
		const usage = {
			limit: 'usage',
			window: 'fiveHour',
			fill: null,
			reset: new Date(at.getTime() + 3 * 60 * 60_000).toISOString(),
			work: { feature: '7', ticket: '9', kept: true }
		} as const;
		const pause = (file = status()) => {
			file.doing({ kind: 'paused', why: pauseWords(usage, at), until: usage.reset, ...usage });
			return file;
		};
		const notices = (html: string) =>
			[...todayOf(html).matchAll(/<section class="notice" data-notice="(\w+)"/g)].map((m) => m[1]);

		it('says a Pause first on Today: which limit, whose, when it goes on, and the work it kept, in the core’s words', async () => {
			pause();
			const html = await page();
			const today = todayOf(html);
			expect(notices(html)).toEqual(['pause']);
			expect(today.indexOf('data-notice="pause"')).toBeLessThan(today.indexOf('data-band="yours"'));
			// every fact in the core's one text of the Pause, not worked out by the page
			const words = pauseWords(usage, at);
			expect(words).toContain("Claude's five-hour usage limit");
			expect(words).toContain('your own use of Claude spends against it too');
			expect(words).toContain('(in 3 h)');
			expect(words).toContain('its work is kept');
			expect(today).toContain(escape(words));
		});

		it('says it once on Today: Running does not repeat the Pause line', async () => {
			pause();
			const html = await page();
			expect(bandOf(html, 'running')).not.toContain("Claude's five-hour");
			expect(todayOf(html).match(/five-hour usage limit/g)).toHaveLength(1);
		});

		it('says a quieter banner while a window’s latest reading is a warning: its fill, its reset and how old it is', async () => {
			const resetsAt = Math.floor(at.getTime() / 1000) + 2 * 24 * 3600;
			status().limitRead({ window: 'weekly', fill: 82, resetsAt });
			const html = await page();
			expect(notices(html)).toEqual(['warning']);
			const warning = { window: 'weekly', fill: 82, resetsAt, readAt: at.toISOString() } as const;
			expect(todayOf(html)).toContain(escape(warningWords(warning, at)));
			expect(warningWords(warning, at)).toContain('82% used');
			expect(warningWords(warning, at)).toContain('read just now');
			// no Pause is said while only a warning stands
			expect(todayOf(html)).not.toContain('data-notice="pause"');
		});

		it('says the run is spending past the plan, in the core’s words, while useOverage lets it and the window has not reset', async () => {
			const resetsAt = Math.floor(at.getTime() / 1000) + 3 * 3600;
			const file = new StatusFile({
				path: join(root, '.factory', 'status.json'),
				spend: fileSpend(ledgerPath(root)),
				now: () => at,
				pid: 42,
				dailyUsd: 8,
				useOverage: true
			});
			file.overageRead({ window: 'fiveHour', fill: 100, resetsAt });
			const html = await page();
			expect(notices(html)).toEqual(['warning']);
			const reading = {
				window: 'fiveHour',
				fill: 100,
				resetsAt,
				readAt: at.toISOString()
			} as const;
			const words = overageWords(reading, at);
			expect(words).toContain('Spending past your plan into paid overage');
			expect(todayOf(html)).toContain(escape(words));
			expect(todayOf(html)).not.toContain('data-notice="pause"');
			// the run is already past its plan, so it is not headed as nearly at a limit
			expect(todayOf(html)).toContain('aria-label="Past your plan"');
			expect(todayOf(html)).toContain('<b>Past your plan.</b>');
			expect(todayOf(html)).not.toContain('Nearly at a limit');
		});

		it('heads a window nearly full as nearly at a limit, not as past the plan', async () => {
			status().limitRead({
				window: 'weekly',
				fill: 82,
				resetsAt: Math.floor(at.getTime() / 1000) + 2 * 24 * 3600
			});
			const today = todayOf(await page());
			expect(today).toContain('<b>Nearly at a limit.</b>');
			expect(today).not.toContain('Past your plan');
		});

		it('puts the Pause before the warning when both stand', async () => {
			const file = pause();
			file.limitRead({
				window: 'weekly',
				fill: 82,
				resetsAt: Math.floor(at.getTime() / 1000) + 2 * 24 * 3600
			});
			expect(notices(await page())).toEqual(['pause', 'warning']);
		});

		describe("the Claude login's Pause, with no run going", () => {
			// stored as a run does, in the login the page reads
			const store = (reset: Date) =>
				fileLoginPauses(loginPausePath(process.env)).write(
					{
						limit: 'usage',
						window: 'weekly',
						fill: 100,
						reset: reset.toISOString(),
						until: reset.toISOString(),
						at: at.toISOString()
					},
					at
				);
			const weekly = new Date(at.getTime() + 2 * 24 * 3600_000);

			it('says the Pause in the core’s words with no status.json at all, on every page of that login', async () => {
				store(weekly);
				const html = await page();
				expect(notices(html)).toEqual(['pause']);
				const words = pauseWords(
					{ limit: 'usage', window: 'weekly', fill: 100, reset: weekly.toISOString(), work: null },
					at
				);
				expect(words).toContain("Claude's weekly usage limit");
				expect(words).toContain('your own use of Claude spends against it too');
				expect(todayOf(html)).toContain(escape(words));
			});

			it('says it beside an idle run, and once only when a run waits on it as its own Pause', async () => {
				store(weekly);
				const file = status();
				file.doing({ kind: 'idle', nextPollAt: hoursAgo(-0.05) });
				expect(notices(await page())).toEqual(['pause']);
				file.doing({
					kind: 'paused',
					why: 'waiting on the login',
					until: weekly.toISOString(),
					limit: 'usage',
					window: 'weekly',
					fill: 100,
					reset: weekly.toISOString(),
					work: null
				});
				expect(notices(await page())).toEqual(['pause']);
			});

			it('says nothing once its reset has passed', async () => {
				store(new Date(at.getTime() - 60_000));
				expect(notices(await page())).toEqual([]);
			});
		});

		it('says nothing while nothing is paused and no warning stands', async () => {
			expect(notices(await page())).toEqual([]);
			status().doing({ kind: 'idle', nextPollAt: hoursAgo(-0.05) });
			expect(todayOf(await page())).not.toContain('class="notice"');
		});

		it('keeps to the design: no hue, no amber, no banner image', () => {
			const rules = STYLE.split('\n').filter((line) => line.startsWith('.notice'));
			expect(rules.length).toBeGreaterThan(0);
			expect(rules.join('\n')).not.toMatch(/var\(--(ask|fault|built|blue|accent|purple)\)/);
		});
	});

	it('is the view a bare URL opens, with the Board one link away', async () => {
		ui = await startUi({ root, port: 0, now: () => at, alive: () => true });
		const got = await fetch(`http://127.0.0.1:${String(ui.port)}/`);
		const html = await got.text();
		expect(html).toContain('<main id="panels" data-view="today" tabindex="-1">');
		expect(html).toContain(
			'<a href="#today" data-view="today" data-on="true" aria-current="page">Today<span data-count="today"></span></a>'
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
			querySelector: (sel: string) => new Map(Object.entries(parts)).get(sel) ?? null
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
		runInStandIn(glance, {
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

	it('counts a pull request that sits in Your move, says so, and shows no card for it', async () => {
		const html = await served();
		const now = at.getTime();
		const cards = [
			card(hoursAgo(1), 'merged'),
			card(hoursAgo(1.5), 'opened', ''),
			card(hoursAgo(1.8), 'opened')
		];
		const { parts } = run(html, { since: 0, seen: now - 2 * 60 * 60_000 }, now, cards);
		expect(cards.map((c) => c.hidden)).toEqual([false, true, false]);
		expect(parts['[data-done-count]'].textContent).toBe('3');
		expect(parts['[data-done-said]'].textContent).toBe(
			'2 pull requests opened (1 in Your move), 1 merged'
		);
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
