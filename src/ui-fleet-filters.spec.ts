// The Fleet's filters and the histories its Features open, over temporary .factory/ folders of three repos, as the page serves it over HTTP, with the page's script run against the rows it served.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeTracker } from './fakes/tracker.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { fileLogbook } from './logbook.js';
import { repoLine } from './repo-line.js';
import type { RecordedRepo } from './repo-record.js';
import { STOPPED_BY_A_PERSON } from './standing.js';
import { StatusFile } from './status.js';
import { startUi, type Ui } from './ui.js';
import { readUpcoming } from './ui-tracker.js';
import { Idiomorph, runInStandIn } from './fakes/browser.js';

// noon on the machine's own day, so the minutes before it are on the same local day whatever the zone
const at = new Date(2026, 9, 30, 12, 0);
const ago = (minutes: number) => new Date(at.getTime() - minutes * 60_000).toISOString();
const DAY = 24 * 60;

let made: string[];
let ui: Ui | null;
beforeEach(() => {
	made = [];
	ui = null;
});
afterEach(async () => {
	await ui?.close();
	for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function repo(): string {
	const root = mkdtempSync(join(tmpdir(), 'nightjar-fleet-filters-'));
	made.push(root);
	writeFileSync(
		join(root, 'factory.json'),
		JSON.stringify({
			tracker: { type: 'github', repo: 'o/app' },
			codeHost: { type: 'github', repo: 'o/app' },
			check: 'npm run check',
			allowedCommands: ['npm run check']
		})
	);
	return root;
}

type Ending =
	{ fault: number } | { draft: number } | { handed: number } | { stopped: number } | null;

// a Build begun `minutes` ago on `base`, which ended as `ending` says, that many minutes after it began
function built(root: string, feature: string, minutes: number, base: string, ending: Ending) {
	const book = fileLogbook(root);
	book.write({
		at: ago(minutes),
		feature,
		kind: 'buildStarted',
		by: 'go',
		branch: `factory/${feature}`,
		base,
		workflow: null
	});
	if (ending === null) return;
	if ('fault' in ending)
		book.write({
			at: ago(minutes - ending.fault),
			feature,
			kind: 'fault',
			place: 'while building Ticket #3',
			why: 'out of budget',
			passing: false
		});
	else if ('draft' in ending)
		book.write({
			at: ago(minutes - ending.draft),
			feature,
			kind: 'pullOpened',
			url: `https://github.com/o/app/pull/${feature}`,
			created: true
		});
	else if ('stopped' in ending)
		book.write({
			at: ago(minutes - ending.stopped),
			feature,
			kind: 'thrownAway',
			branch: null,
			why: STOPPED_BY_A_PERSON
		});
	else
		book.write({
			at: ago(minutes - ending.handed),
			feature,
			kind: 'handed',
			to: 'needsInfo',
			why: 'the Preflight asked 2 questions'
		});
}

const HOME = 'contoso/Fabrikam/app';
const API = 'contoso/Fabrikam/api';
const WEB = 'contoso/Fabrikam/web';

// Seven Builds in three repos, the Feature 11's two apart in the problems-first order:
//   app: 11 opened a draft 3 days ago and failed 20 minutes ago; 12 was handed back 2 hours ago
//   api: 21 failed 4 days ago; 22 was stopped on release/1, 10 minutes ago
//   web: 31 is in a Slot, begun 5 minutes ago; 32 waits for one, as the Tracker's Queue says (`served`)
function world(): readonly RecordedRepo[] {
	const app = repo();
	const api = repo();
	const web = repo();
	built(app, '11', 3 * DAY, 'main', { draft: 30 });
	built(app, '11', 20, 'main', { fault: 5 });
	built(app, '12', 120, 'main', { handed: 2 });
	built(api, '21', 4 * DAY, 'main', { fault: 5 });
	built(api, '22', 10, 'release/1', { stopped: 5 });
	built(web, '31', 5, 'main', null);
	new StatusFile({
		path: join(web, '.factory', 'status.json'),
		spend: fileSpend(ledgerPath(web)),
		now: () => at,
		pid: 42,
		dailyUsd: 20
	}).doing({
		kind: 'building',
		feature: '31',
		title: 'Feature 31',
		ticket: null,
		step: 'build',
		round: null,
		rounds: null,
		session: null,
		startedAt: ago(5),
		featureStartedAt: ago(5)
	});
	mkdirSync(join(web, '.factory', 'logs'), { recursive: true });
	return [
		{ name: HOME, root: app },
		{ name: API, root: api },
		{ name: WEB, root: web }
	];
}

const open = async (
	repos: readonly RecordedRepo[],
	extra: Partial<Parameters<typeof startUi>[0]> = {}
) => {
	const home = repos[0];
	if (home === undefined) throw new Error('the Home repo comes first');
	ui = await startUi({
		root: home.root,
		port: 0,
		now: () => at,
		alive: () => true,
		every: () => () => {},
		repos: () => repos,
		...extra
	});
	return ui;
};
const get = async () => (await fetch(`http://127.0.0.1:${String(ui?.port)}/`)).text();

// the Fleet's own markup of the page
const fleetOf = (html: string) => html.split('<div class="fleet">')[1]?.split('</main>')[0] ?? '';

describe('the Fleet’s filters and shelves, as served', () => {
	it('offers each filter as a native button or menu, so a keyboard reaches and presses it', async () => {
		const fleet = fleetOf(await served());
		// the latest Build's state: to look at, building now and queued, as pressable counts in the health strip, to look at first
		const toggles = [
			...fleet.matchAll(
				/<button type="button" class="stat(?: look)?" data-stat="(\w+)" (data-fchip="\w+"|data-flook) aria-pressed="false"/g
			)
		];
		expect(toggles.map((m) => `${m[1] ?? ''} ${m[2] ?? ''}`)).toEqual([
			'lookat data-flook',
			'building data-fchip="building"',
			'queued data-fchip="queued"'
		]);
		// and no row of a chip per state beside them
		expect(fleet).not.toContain('<button type="button" data-fchip');
		// the switch that opens every Feature's history, named for what its press does
		expect(fleet).toContain(
			'<button type="button" data-fall>Show every Feature\'s Builds</button>'
		);
		// each menu is a labelled select, "any" first
		const menu = (key: string) =>
			[
				...(fleet.split(`<select data-ffilter="${key}">`)[1]?.split('</select>')[0] ?? '').matchAll(
					/<option value="([^"]*)">([^<]*)</g
				)
			].map((m) => `${m[1] ?? ''}=${m[2] ?? ''}`);
		expect(menu('repo')).toEqual([
			'=Any repo',
			`${API}=${API}`,
			`${HOME}=${HOME}`,
			`${WEB}=${WEB}`
		]);
		// a Feature is its id, and its title where a file says it (web's status file does for 31), else says the title is not read yet, as its line does
		expect(menu('feature')).toEqual([
			'=Any Feature',
			'11=#11 (title not read yet)',
			'12=#12 (title not read yet)',
			'21=#21 (title not read yet)',
			'22=#22 (title not read yet)',
			'31=#31 Feature 31',
			'32=#32 Waits for a Slot'
		]);
		expect(menu('base')).toEqual(['=Any base', 'main=main', 'release/1=release/1']);
		// the time range is a menu too, so the filter bar stays short, with no limit first
		expect(menu('range')).toEqual([
			'any=Any time',
			'hour=Last hour',
			'day=Last 24 hours',
			'week=Last 7 days'
		]);
		expect(fleet).not.toContain('data-frange');
		for (const label of ['Started', 'Repo', 'Feature', 'Base'])
			expect(fleet).toContain(`<span class="chips-label">${label}</span><select`);
		// the line that says how many show is empty until a filter is on
		expect(fleet).toContain(
			'<p class="meta"><span data-fshown></span> <button type="button" class="fclear" data-fclear hidden>Clear filters</button></p>'
		);
	});

	it('draws no filter where there is no Build', async () => {
		await open([{ name: HOME, root: repo() }]);
		const fleet = fleetOf(await get());
		expect(fleet).toContain('<p class="empty">no Builds yet</p>');
		expect(fleet).not.toContain('data-ffilter');
		expect(fleet).not.toContain('data-fclear');
	});

	it('puts each repo on a shelf, the worst trouble first, its Features in the problems-first order of their latest Build, each with its history hidden beneath', async () => {
		const fleet = fleetOf(await served());
		expect(
			[...fleet.matchAll(/<section class="shelf" data-shelf="([^"]*)"/g)].map((m) => m[1])
		).toEqual([HOME, API, WEB]);
		// each line is followed by its history, hidden until the person opens it
		const rows = [
			...fleet.matchAll(/<tr class="(fline|fbuilds)" data-(?:fline|fbuilds)="([^"]*)"([^>]*)>/g)
		].map((m) => `${m[1] ?? ''}:${m[2] ?? ''}${(m[3] ?? '').includes(' hidden') ? ':hidden' : ''}`);
		const both = (key: string) => [`fline:${key}`, `fbuilds:${key}:hidden`];
		expect(rows).toEqual([
			...both(`${HOME} 11`),
			...both(`${HOME} 12`),
			...both(`${API} 21`),
			...both(`${API} 22`),
			...both(`${WEB} 31`),
			...both(`${WEB} 32`)
		]);
		// 11's line speaks for its latest Build, the Failed one, and its history holds both, newest first
		const line =
			fleet.split(`<tr class="fline" data-fline="${HOME} 11"`)[1]?.split('</tr>')[0] ?? '';
		expect(line).toContain('data-lstate="failed"');
		expect(line).toContain('data-bases="main"');
		expect(line).toContain('href="/features/11?from=fleet"');
		const history = fleet.split(`data-fbuilds="${HOME} 11"`)[1]?.split('</table>')[0] ?? '';
		expect(
			[...history.matchAll(/<tr data-bstate="(\w+)"[^>]*data-nth="(\d+)"/g)].map(
				(m) => `${m[2] ?? ''}:${m[1] ?? ''}`
			)
		).toEqual(['2:failed', '1:draftOpened']);
		// each Feature links to its Logbook in its own repo
		expect(fleet).toContain('href="/features/21?repo=contoso%2FFabrikam%2Fapi&#38;from=fleet"');
		// the button that opens a history says which, and points at it
		expect(line).toMatch(
			/<button type="button" class="fopen" data-fopen="contoso\/Fabrikam\/app 11" aria-expanded="false" aria-controls="fleet-builds-0" aria-label="Show the 2 Builds of #11"/
		);
	});
});

// the page's script, run against the lines, histories, shelves and controls of the served Fleet
function sandbox(html: string, store: Record<string, string>, nowAt: Date = at) {
	const fleet = fleetOf(html);
	const dataset = (attrs: string) => {
		const out: Record<string, string> = {};
		for (const a of attrs.matchAll(/data-([\w-]+)(?:="([^"]*)")?/g))
			out[(a[1] ?? '').replace(/-(\w)/g, (_, c: string) => c.toUpperCase())] = a[2] ?? '';
		return out;
	};
	const unescape = (s: string) =>
		s.replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)));
	interface Node {
		dataset: Record<string, string>;
		hidden: boolean;
		attrs: Record<string, string>;
		setAttribute: (name: string, value: string) => void;
	}
	const node = (attrs: string, hidden: boolean): Node => {
		const n: Node = {
			dataset: dataset(attrs),
			hidden,
			attrs: {},
			setAttribute: (name, value) => {
				n.attrs[name] = value;
			}
		};
		return n;
	};
	// what the server drew: every line shown, every history hidden
	const drawn = () => ({
		lines: [...fleet.matchAll(/<tr class="fline" ([^>]*)>/g)].map((m) => node(m[1] ?? '', false)),
		histories: [...fleet.matchAll(/<tr class="fbuilds" ([^>]*)>/g)].map((m) =>
			node(m[1] ?? '', true)
		),
		shelves: [...fleet.matchAll(/<section class="shelf" ([^>]*)>/g)].map((m) =>
			node(m[1] ?? '', false)
		),
		openers: [...fleet.matchAll(/<button type="button" class="fopen" ([^>]*)>/g)].map((m) =>
			node(m[1] ?? '', false)
		)
	});
	let dom = drawn();
	const button = (attr: string) =>
		[
			...fleet.matchAll(
				new RegExp(
					`<button type="button"(?: class="stat(?: look)?" data-stat="\\w+")? data-${attr}(?:="([^"]*)")?`,
					'g'
				)
			)
		].map((m) => ({ dataset: { [attr]: m[1] ?? '' }, textContent: '' }));
	const chips = button('fchip');
	const alls = button('fall');
	const needs = [
		...fleet.matchAll(/<button type="button" class="stat look" data-stat="lookat" data-flook/g)
	].map((): { dataset: Record<string, string> } => ({ dataset: { flook: '' } }));
	// the words that say no line is left, which the server draws hidden
	const none = { hidden: true };
	const menus = [...fleet.matchAll(/<select data-ffilter="(\w+)">(.*?)<\/select>/g)].map((m) => ({
		dataset: { ffilter: m[1] ?? '' },
		options: [...(m[2] ?? '').matchAll(/<option value="([^"]*)"/g)].map((o) => ({
			value: unescape(o[1] ?? '')
		})),
		value: ''
	}));
	const shown = { textContent: '' };
	const cleared: Record<string, string> = { fclear: '' };
	const clear = { hidden: true, dataset: cleared };
	let message: ((e: { data: string }) => void) | undefined;
	const panels: {
		dataset: Record<string, string>;
		onclick?: (e: unknown) => void;
		onchange?: (e: unknown) => void;
	} = { dataset: {} };
	const code = html.split('<script>')[2]?.split('</script>')[0] ?? '';
	const load = (): void => {
		runInStandIn(code, {
			matchMedia: () => ({ matches: false, addEventListener: () => {} }),
			document: {
				getElementById: () => panels,
				querySelectorAll: (sel: string) =>
					({
						'tr[data-fline]': dom.lines,
						'tr[data-fbuilds]': dom.histories,
						'[data-shelf]': dom.shelves,
						'button[data-fopen]': dom.openers,
						'button[data-fchip]': chips,
						'button[data-fall]': alls,
						'button[data-flook]': needs,
						'select[data-ffilter]': menus,
						'[data-fshown]': [shown],
						'[data-fnone]': [none],
						'button[data-fclear]': [clear]
					})[sel] ?? []
			},
			localStorage: {
				getItem: (k: string) => store[k] ?? null,
				setItem: (k: string, v: string) => (store[k] = v)
			},
			Idiomorph,
			EventSource: function EventSource() {
				return {
					set onmessage(f: (e: { data: string }) => void) {
						message = f;
					}
				};
			},
			setInterval: () => 0,
			Date: { now: () => nowAt.getTime(), parse: Date.parse }
		});
	};
	const press = (
		item: { dataset: Record<string, string> },
		attr: 'fchip' | 'fall' | 'fopen' | 'flook' | 'fclear'
	) =>
		panels.onclick?.({
			target: { closest: (sel: string) => (sel === `[data-${attr}]` ? item : null) }
		});
	const choose = (menu: (typeof menus)[number], value: string) => {
		menu.value = value;
		panels.onchange?.({
			target: { closest: (sel: string) => (sel === '[data-ffilter]' ? menu : null) }
		});
	};
	// a live swap draws the panels again as the server drew them: every line shown, every history hidden, every control unset
	const swap = () => {
		dom = drawn();
		for (const c of [...chips, ...alls, ...needs]) c.dataset['on'] = 'false';
		for (const m of menus) m.value = '';
		shown.textContent = '';
		message?.({ data: JSON.stringify('') });
	};
	const opener = (feature: string) =>
		must(
			dom.openers.find((o) => (o.dataset['fopen'] ?? '').endsWith(` ${feature}`)),
			`button that opens ${feature}`
		);
	return {
		load,
		press,
		choose,
		swap,
		chips,
		alls,
		needs,
		clear,
		none,
		menus,
		shown,
		opener,
		// the Features whose lines show, in the order they are drawn
		features: () => dom.lines.filter((n) => !n.hidden).map((n) => n.dataset['feature'] ?? ''),
		// the Features whose histories are open
		opened: () =>
			dom.histories
				.filter((n) => !n.hidden)
				.map((n) => (n.dataset['fbuilds'] ?? '').split(' ')[1] ?? ''),
		shelvesShown: () => dom.shelves.filter((n) => !n.hidden).map((n) => n.dataset['shelf'] ?? ''),
		pressed: () =>
			[
				...chips.map((c) => [c, c.dataset['fchip']] as const),
				...needs.map((c) => [c, 'need'] as const)
			]
				.filter(([c]) => c.dataset['on'] === 'true')
				.map(([, name]) => name ?? '')
				// the switch that opens every Feature is on while it offers to hide them
				.concat(alls.filter((c) => c.textContent.startsWith('Hide')).map(() => 'all'))
	};
}

const must = <T>(found: T | undefined, what: string): T => {
	if (found === undefined) throw new Error(`the page has no ${what}`);
	return found;
};
type Sandbox = ReturnType<typeof sandbox>;
const chip = (s: Sandbox, state: string) =>
	must(
		s.chips.find((c) => c.dataset['fchip'] === state),
		`chip ${state}`
	);
const menu = (s: Sandbox, key: string) =>
	must(
		s.menus.find((m) => m.dataset['ffilter'] === key),
		`menu ${key}`
	);
// picks a time range in its menu
const range = (s: Sandbox, key: string) => {
	s.choose(menu(s, 'range'), key);
};
const every = (s: Sandbox) => must(s.alls[0], 'switch that opens every Feature');

// the world, with web's Feature 32 waiting in the Queue the Tracker holds
const served = async () => {
	const mine = new FakeTracker('ann', () => at);
	mine.add({
		id: '32',
		title: 'Waits for a Slot',
		body: repoLine(WEB),
		assignees: ['ann'],
		signals: ['go']
	});
	await open(world(), {
		tracker: () => readUpcoming({ tracker: mine, person: 'ann' }, () => at)
	});
	// each try draws the whole page and waits for the Tracker's first read, which on a busy machine (the whole suite at once) takes longer than waitFor's default second
	return vi.waitFor(
		async () => {
			const html = await get();
			expect(html).toContain(`data-fline="${WEB} 32"`);
			return html;
		},
		{ timeout: 30_000, interval: 100 }
	);
};

// every Feature, in the order the shelves draw them: app's 11 and 12, api's 21 and 22, web's 31 and 32
const ALL = ['11', '12', '21', '22', '31', '32'];

describe('the Fleet’s filters', () => {
	it('shows every Feature, shelf by shelf, and says nothing of a filter, while none is on', async () => {
		const s = sandbox(await served(), {});
		s.load();
		expect(s.features()).toEqual(ALL);
		expect(s.shown.textContent).toBe('');
		expect(s.pressed()).toEqual([]);
		expect(menu(s, 'range').value).toBe('any');
	});

	it('narrows the Features to the states of their latest Builds chosen, and says how many show', async () => {
		const s = sandbox(await served(), {});
		s.load();
		s.press(chip(s, 'building'), 'fchip');
		expect(s.features()).toEqual(['31']);
		expect(s.shown.textContent).toBe('Showing 1 of 6 Features');
		expect(s.pressed()).toEqual(['building']);
		// a second state adds to the first
		s.press(chip(s, 'queued'), 'fchip');
		expect(s.features()).toEqual(['31', '32']);
		expect(s.shown.textContent).toBe('Showing 2 of 6 Features');
		s.press(chip(s, 'building'), 'fchip');
		expect(s.features()).toEqual(['32']);
		// pressing a toggle again takes it off
		s.press(chip(s, 'queued'), 'fchip');
		expect(s.features()).toEqual(ALL);
		expect(s.shown.textContent).toBe('');
	});

	it('offers Clear filters while a filter is on, and it takes every filter off', async () => {
		const s = sandbox(await served(), {});
		s.load();
		expect(s.clear.hidden).toBe(true);
		s.press(chip(s, 'building'), 'fchip');
		s.press(must(s.needs[0], 'to look at switch'), 'flook');
		s.choose(menu(s, 'repo'), API);
		range(s, 'day');
		expect(s.clear.hidden).toBe(false);
		s.press(s.clear, 'fclear');
		expect(s.features()).toEqual(ALL);
		expect(s.pressed()).toEqual([]);
		expect(menu(s, 'repo').value).toBe('');
		expect(menu(s, 'range').value).toBe('any');
		expect(s.shown.textContent).toBe('');
		expect(s.clear.hidden).toBe(true);
	});

	it('shows only the Features to look at when to look at is pressed in the health strip', async () => {
		const s = sandbox(await served(), {});
		s.load();
		s.press(must(s.needs[0], 'to look at switch'), 'flook');
		// 11 and 21 failed, 12 was handed back, 22 was stopped (a Stop puts needs a person on); 31 builds and 32 is queued
		expect(s.features()).toEqual(['11', '12', '21', '22']);
		expect(s.shown.textContent).toBe('Showing 4 of 6 Features');
		expect(s.pressed()).toEqual(['need']);
		s.press(must(s.needs[0], 'to look at switch'), 'flook');
		expect(s.features()).toEqual(ALL);
	});

	it('narrows the Features to a repo, a Feature and a base branch, and hides a shelf with none left', async () => {
		const s = sandbox(await served(), {});
		s.load();
		s.choose(menu(s, 'repo'), API);
		expect(s.features()).toEqual(['21', '22']);
		expect(s.shelvesShown()).toEqual([API]);
		expect(s.shown.textContent).toBe('Showing 2 of 6 Features');
		s.choose(menu(s, 'repo'), '');
		s.choose(menu(s, 'feature'), '11');
		expect(s.features()).toEqual(['11']);
		s.choose(menu(s, 'feature'), '');
		s.choose(menu(s, 'base'), 'release/1');
		expect(s.features()).toEqual(['22']);
		s.choose(menu(s, 'base'), '');
		expect(s.features()).toEqual(ALL);
		expect(s.shelvesShown()).toEqual([HOME, API, WEB]);
		expect(s.shown.textContent).toBe('');
	});

	it('narrows the Features to those whose latest Build began within a time range, but never hides one in a Slot or waiting for one', async () => {
		const s = sandbox(await served(), {});
		s.load();
		// the latest Builds began 20 minutes, 2 hours, 4 days, 10 minutes and 5 minutes ago, and 32's has not begun
		range(s, 'hour');
		expect(s.features()).toEqual(['11', '22', '31', '32']);
		expect(s.shown.textContent).toBe('Showing 4 of 6 Features');
		range(s, 'day');
		expect(s.features()).toEqual(['11', '12', '22', '31', '32']);
		range(s, 'week');
		expect(s.features()).toEqual(ALL);
		// "Last 7 days" is a filter, so it says so; "Any time" is not
		expect(s.shown.textContent).toBe('Showing 6 of 6 Features');
		range(s, 'any');
		expect(s.shown.textContent).toBe('');
		expect(menu(s, 'range').value).toBe('any');
	});

	it('keeps a Feature whose Build is in a Slot in view over a range that began before it', async () => {
		// the Building Build of web began 5 minutes ago, so the hour keeps it; the same Build seen two hours on is still in view
		const page = await served();
		const later = new Date(at.getTime() + 2 * 60 * 60_000);
		const s = sandbox(page, {}, later);
		s.load();
		range(s, 'hour');
		expect(s.features()).toEqual(['31', '32']);
	});

	it('combines every filter, each narrowing what the others leave', async () => {
		const s = sandbox(await served(), {});
		s.load();
		s.press(must(s.needs[0], 'to look at switch'), 'flook');
		expect(s.features()).toEqual(['11', '12', '21', '22']);
		s.choose(menu(s, 'repo'), HOME);
		expect(s.features()).toEqual(['11', '12']);
		range(s, 'hour');
		expect(s.features()).toEqual(['11']);
		expect(s.shown.textContent).toBe('Showing 1 of 6 Features');
		expect(s.none.hidden).toBe(true);
		s.choose(menu(s, 'base'), 'release/1');
		expect(s.features()).toEqual([]);
		expect(s.shelvesShown()).toEqual([]);
		expect(s.shown.textContent).toBe('Showing 0 of 6 Features');
		// with no line left, the words that say so show where the lines were
		expect(s.none.hidden).toBe(false);
		s.choose(menu(s, 'base'), 'main');
		s.choose(menu(s, 'feature'), '11');
		expect(s.features()).toEqual(['11']);
		// the strip's switches add up, as they look alike: to look at and building now show the Features of either, within the range and base still chosen
		s.choose(menu(s, 'feature'), '');
		s.choose(menu(s, 'repo'), '');
		s.press(chip(s, 'building'), 'fchip');
		expect(s.features()).toEqual(['11', '31']);
		s.press(must(s.needs[0], 'to look at switch'), 'flook');
		expect(s.features()).toEqual(['31']);
		range(s, 'any');
		s.choose(menu(s, 'base'), '');
		s.press(must(s.needs[0], 'to look at switch'), 'flook');
		expect(s.features()).toEqual(['11', '12', '21', '22', '31']);
	});

	it('keeps the filters over a live swap and a reload', async () => {
		const page = await served();
		const store: Record<string, string> = {};
		const s = sandbox(page, store);
		s.load();
		s.press(chip(s, 'queued'), 'fchip');
		s.choose(menu(s, 'repo'), WEB);
		range(s, 'day');
		expect(s.features()).toEqual(['32']);
		s.swap();
		expect(s.features()).toEqual(['32']);
		expect(s.shown.textContent).toBe('Showing 1 of 6 Features');
		expect(menu(s, 'repo').value).toBe(WEB);
		expect(s.pressed()).toEqual(['queued']);
		expect(menu(s, 'range').value).toBe('day');
		// a reload reads the choices back from local storage
		const again = sandbox(page, store);
		again.load();
		expect(again.features()).toEqual(['32']);
		expect(menu(again, 'repo').value).toBe(WEB);
		expect(again.pressed()).toEqual(['queued']);
		expect(menu(again, 'range').value).toBe('day');
	});

	it('drops a repo, a Feature or a base the Fleet no longer lists, and what an older page or a stranger stored', async () => {
		const page = await served();
		const gone = sandbox(page, {
			'nightjar-fleet': JSON.stringify({
				states: ['failed', 'bogus'],
				range: 'bogus',
				repo: 'o/gone',
				feature: 99,
				base: 'gone',
				group: true,
				open: [`${HOME} 11`, 'o/gone 1', 7]
			})
		});
		gone.load();
		// a state the strip has no toggle for, as an older page's chips stored, is dropped with the unknown one, and no menu hides every line behind an "Any"
		expect(gone.features()).toEqual(ALL);
		expect(menu(gone, 'repo').value).toBe('');
		expect(gone.pressed()).toEqual([]);
		expect(gone.shown.textContent).toBe('');
		expect(gone.clear.hidden).toBe(true);
		expect(menu(gone, 'range').value).toBe('any');
		// an opened Feature the Fleet still lists stays open
		expect(gone.opened()).toEqual(['11']);
		for (const kept of ['not json', '[]', 'null', '{"states":"all"}', '{"open":"all"}']) {
			const s = sandbox(page, { 'nightjar-fleet': kept });
			s.load();
			expect(s.features()).toEqual(ALL);
			expect(s.opened()).toEqual([]);
		}
	});
});

describe('a Feature’s history on the Fleet', () => {
	it('opens beneath its line on its button, says so to a screen reader, and closes on a second press', async () => {
		const s = sandbox(await served(), {});
		s.load();
		expect(s.opened()).toEqual([]);
		const eleven = s.opener('11');
		s.press(eleven, 'fopen');
		expect(s.opened()).toEqual(['11']);
		expect(eleven.attrs['aria-expanded']).toBe('true');
		expect(s.opener('21').attrs['aria-expanded']).toBe('false');
		s.press(s.opener('22'), 'fopen');
		expect(s.opened()).toEqual(['11', '22']);
		s.press(eleven, 'fopen');
		expect(s.opened()).toEqual(['22']);
		expect(eleven.attrs['aria-expanded']).toBe('false');
		// opening is no filter: no count of Features shown
		expect(s.shown.textContent).toBe('');
	});

	it('opens every Feature on the switch, and closing one then leaves the others open', async () => {
		const s = sandbox(await served(), {});
		s.load();
		s.press(every(s), 'fall');
		expect(s.opened()).toEqual(ALL);
		expect(s.pressed()).toEqual(['all']);
		s.press(s.opener('21'), 'fopen');
		expect(s.opened()).toEqual(['11', '12', '22', '31', '32']);
		expect(s.pressed()).toEqual([]);
	});

	it('hides with its line when a filter hides the Feature, and opens again when the filter comes off', async () => {
		const s = sandbox(await served(), {});
		s.load();
		s.press(s.opener('11'), 'fopen');
		s.choose(menu(s, 'repo'), API);
		expect(s.opened()).toEqual([]);
		s.choose(menu(s, 'repo'), '');
		expect(s.opened()).toEqual(['11']);
	});

	it('stays open over a live swap and a reload', async () => {
		const page = await served();
		const store: Record<string, string> = {};
		const s = sandbox(page, store);
		s.load();
		s.press(s.opener('12'), 'fopen');
		s.swap();
		expect(s.opened()).toEqual(['12']);
		expect(s.opener('12').attrs['aria-expanded']).toBe('true');
		const again = sandbox(page, store);
		again.load();
		expect(again.opened()).toEqual(['12']);
	});
});
