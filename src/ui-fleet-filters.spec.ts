// The Fleet's filters and its grouping by Feature, over temporary .factory/ folders of three repos, as the page serves it over HTTP, with the page's script run against the rows it served.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fileSpend, ledgerPath } from './ledger.js';
import { fileLogbook } from './logbook.js';
import type { RecordedRepo } from './repo-record.js';
import { StatusFile } from './status.js';
import { startUi, type Ui } from './ui.js';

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

type Ending = { fault: number } | { draft: number } | { handed: number } | null;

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

// Six Builds in three repos, the Feature 11's two apart in the problems-first order:
//   app: 11 opened a draft 3 days ago and failed 20 minutes ago; 12 was handed back 2 hours ago
//   api: 21 failed 4 days ago; 22 opened a draft on release/1, 10 minutes ago
//   web: 31 is in a Slot, begun 5 minutes ago
function world(): readonly RecordedRepo[] {
	const [app, api, web] = [repo(), repo(), repo()] as [string, string, string];
	built(app, '11', 3 * DAY, 'main', { draft: 30 });
	built(app, '11', 20, 'main', { fault: 5 });
	built(app, '12', 120, 'main', { handed: 2 });
	built(api, '21', 4 * DAY, 'main', { fault: 5 });
	built(api, '22', 10, 'release/1', { draft: 5 });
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

const open = async (repos: readonly RecordedRepo[]) => {
	const home = repos[0];
	if (home === undefined) throw new Error('the Home repo comes first');
	ui = await startUi({
		root: home.root,
		port: 0,
		now: () => at,
		alive: () => true,
		every: () => () => {},
		repos: () => repos
	});
	return ui;
};
const get = async () => (await fetch(`http://127.0.0.1:${String(ui?.port)}/`)).text();

// the Fleet's own markup of the page
const fleetOf = (html: string) => html.split('<div class="fleet">')[1]?.split('</main>')[0] ?? '';

describe('the Fleet’s filters and grouping, as served', () => {
	it('offers each filter as a native button or menu, so a keyboard reaches and presses it', async () => {
		await open(world());
		const fleet = fleetOf(await get());
		// the Build's state: one pressable chip per state, with the state's own mark
		const chips = [
			...fleet.matchAll(/<button type="button" data-fchip="(\w+)" aria-pressed="false">/g)
		];
		expect(chips.map((m) => m[1])).toEqual([
			'queued',
			'building',
			'handedBack',
			'draftOpened',
			'failed',
			'stopped'
		]);
		expect(fleet).toContain(
			'<button type="button" data-fchip="failed" aria-pressed="false"><i class="bmark" data-bstate="failed" aria-hidden="true"></i>Failed</button>'
		);
		// the time range, in a labelled group
		expect(fleet).toContain('role="group" aria-label="Started"');
		const ranges = [...fleet.matchAll(/data-frange="(\w+)" aria-pressed="false">([^<]*)</g)];
		expect(ranges.map((m) => `${m[1] ?? ''}:${m[2] ?? ''}`)).toEqual([
			'any:Any time',
			'hour:Last hour',
			'day:Last 24 hours',
			'week:Last 7 days'
		]);
		// the grouping
		expect(fleet).toContain(
			'<button type="button" data-fgroup="feature" aria-pressed="false">Group by Feature</button>'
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
		// a Feature is its id, and its title where a file says it (web's status file does for 31)
		expect(menu('feature')).toEqual([
			'=Any Feature',
			'11=#11',
			'12=#12',
			'21=#21',
			'22=#22',
			'31=#31 Feature 31'
		]);
		expect(menu('base')).toEqual(['=Any base', 'main=main', 'release/1=release/1']);
		for (const label of ['Repo', 'Feature', 'Base'])
			expect(fleet).toContain(`<span class="chips-label">${label}</span><select`);
		// the line that says how many show is empty until a filter is on
		expect(fleet).toContain('<p class="meta" data-fshown></p>');
	});

	it('draws no filter where there is no Build', async () => {
		await open([{ name: HOME, root: repo() }]);
		const fleet = fleetOf(await get());
		expect(fleet).toContain('<p class="empty">no Builds yet</p>');
		expect(fleet).not.toContain('data-fchip');
	});

	it('numbers the rows in the problems-first order and gives each Feature in a repo a hidden heading with its Standing', async () => {
		await open(world());
		const fleet = fleetOf(await get());
		const rows = [
			...fleet.matchAll(
				/<tr data-bstate="[^"]*"[^>]*data-feature="(\w+)"[^>]*data-order="(\d+)" data-group="(\d+)">/g
			)
		];
		// the Failed (11's second Build, then 21), the Handed back, the Building, then the rest newest first
		expect(rows.map((m) => `${m[1] ?? ''}:${m[2] ?? ''}:${m[3] ?? ''}`)).toEqual([
			'11:0:0',
			'21:1:1',
			'12:2:2',
			'31:3:3',
			'22:4:4',
			'11:5:0'
		]);
		const heads = [
			...fleet.matchAll(/<tr class="ghead" data-ghead="(\d+)" hidden([^>]*)>(.*?)<\/tr>/g)
		];
		expect(heads.map((m) => m[1])).toEqual(['0', '1', '2', '3', '4']);
		const first = heads[0]?.[0] ?? '';
		// the heading says the Standing its Feature's rows say
		const standing =
			/data-feature="11"[^>]*data-standing="(\w+)"[^>]*>.*?<td class="col-state">([^<]*)<\/td>/.exec(
				fleet
			);
		expect(standing?.[2]).toBeTruthy();
		expect(first).toContain(`data-standing="${standing?.[1] ?? ''}"`);
		expect(first).toContain(`<span class="gstate">${standing?.[2] ?? ''}</span>`);
		expect(first).toContain(HOME);
		// only the Home repo's Feature links to its Logbook
		expect(first).toContain('href="/features/11"');
		expect(heads[1]?.[0]).not.toContain('href="/features/21"');
	});
});

// the page's script, run against the rows, headings and controls of the served Fleet
function sandbox(html: string, store: Record<string, string>, nowAt: Date = at) {
	const fleet = fleetOf(html);
	const dataset = (attrs: string) => {
		const out: Record<string, string> = {};
		for (const a of attrs.matchAll(/data-([\w-]+)="([^"]*)"/g))
			out[(a[1] ?? '').replace(/-(\w)/g, (_, c: string) => c.toUpperCase())] = a[2] ?? '';
		return out;
	};
	const unescape = (s: string) =>
		s.replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)));
	interface Node {
		dataset: Record<string, string>;
		hidden: boolean;
		parentNode: Body;
	}
	interface Body {
		list: Node[];
		appendChild: (n: Node) => void;
	}
	const body: Body = {
		list: [],
		appendChild(n) {
			body.list = body.list.filter((x) => x !== n);
			body.list.push(n);
		}
	};
	const server = [...fleet.matchAll(/<tr ([^>]*)>/g)]
		.filter((m) => /data-(bstate|ghead)=/.test(m[1] ?? ''))
		.map((m): Node => ({ dataset: dataset(m[1] ?? ''), hidden: false, parentNode: body }));
	body.list = [...server];
	const button = (attr: string) =>
		[...fleet.matchAll(new RegExp(`<button type="button" data-${attr}="([^"]*)"`, 'g'))].map(
			(m) => ({ dataset: { [attr]: m[1] ?? '' }, focused: false })
		);
	const chips = button('fchip');
	const ranges = button('frange');
	const groups = button('fgroup');
	const menus = [...fleet.matchAll(/<select data-ffilter="(\w+)">(.*?)<\/select>/g)].map((m) => ({
		dataset: { ffilter: m[1] ?? '' },
		options: [...(m[2] ?? '').matchAll(/<option value="([^"]*)"/g)].map((o) => ({
			value: unescape(o[1] ?? '')
		})),
		value: ''
	}));
	const shown = { textContent: '' };
	let message: ((e: { data: string }) => void) | undefined;
	const panels: {
		dataset: Record<string, string>;
		onclick?: (e: unknown) => void;
		onchange?: (e: unknown) => void;
	} = { dataset: {} };
	const code = html.split('<script>')[1]?.split('</script>')[0] ?? '';
	const nodes = (pick: (n: Node) => boolean) => body.list.filter(pick);
	const rowNodes = () => nodes((n) => 'bstate' in n.dataset);
	const headNodes = () => nodes((n) => 'ghead' in n.dataset);
	const load = (): void => {
		runInNewContext(code, {
			matchMedia: () => ({ matches: false, addEventListener: () => {} }),
			document: {
				getElementById: () => panels,
				querySelectorAll: (sel: string) =>
					sel === 'tr[data-bstate]'
						? rowNodes()
						: sel === 'tr[data-ghead]'
							? headNodes()
							: sel === 'button[data-fchip]'
								? chips
								: sel === 'button[data-frange]'
									? ranges
									: sel === 'button[data-fgroup]'
										? groups
										: sel === 'select[data-ffilter]'
											? menus
											: sel === '[data-fshown]'
												? [shown]
												: []
			},
			localStorage: {
				getItem: (k: string) => store[k] ?? null,
				setItem: (k: string, v: string) => (store[k] = v)
			},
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
	const press = (item: { dataset: Record<string, string> }, attr: 'fchip' | 'frange' | 'fgroup') =>
		panels.onclick?.({
			target: { closest: (sel: string) => (sel === `[data-${attr}]` ? item : null) }
		});
	const choose = (menu: (typeof menus)[number], value: string) => {
		menu.value = value;
		panels.onchange?.({
			target: { closest: (sel: string) => (sel === '[data-ffilter]' ? menu : null) }
		});
	};
	// a live swap draws the panels again as the server drew them: every row shown, in the server's order, every control unset
	const swap = () => {
		body.list = [...server];
		for (const n of server) n.hidden = n.dataset['ghead'] !== undefined;
		for (const c of [...chips, ...ranges, ...groups]) c.dataset['on'] = 'false';
		for (const m of menus) m.value = '';
		shown.textContent = '';
		message?.({ data: JSON.stringify('') });
	};
	return {
		load,
		press,
		choose,
		swap,
		chips,
		ranges,
		groups,
		menus,
		shown,
		panels,
		// the features of the rows on show, in the order they are drawn, headings as `#feature`
		drawn: () =>
			body.list
				.filter((n) => !n.hidden)
				.map((n) =>
					n.dataset['ghead'] === undefined ? (n.dataset['feature'] ?? '') : `#${n.dataset['ghead']}`
				),
		shownRows: () => rowNodes().filter((n) => !n.hidden),
		pressed: () =>
			[...chips, ...ranges, ...groups]
				.filter((c) => c.dataset['on'] === 'true')
				.map((c) => Object.values(c.dataset)[0] ?? '')
	};
}

type Sandbox = ReturnType<typeof sandbox>;
const must = <T>(found: T | undefined, what: string): T => {
	if (found === undefined) throw new Error(`the page has no ${what}`);
	return found;
};
const chip = (s: Sandbox, state: string) =>
	must(
		s.chips.find((c) => c.dataset['fchip'] === state),
		`chip ${state}`
	);
const range = (s: Sandbox, key: string) =>
	must(
		s.ranges.find((c) => c.dataset['frange'] === key),
		`range ${key}`
	);
const menu = (s: Sandbox, key: string) =>
	must(
		s.menus.find((m) => m.dataset['ffilter'] === key),
		`menu ${key}`
	);
const grouping = (s: Sandbox) => must(s.groups[0], 'grouping switch');
const features = (s: Sandbox) => s.shownRows().map((n) => n.dataset['feature']);

const served = async () => {
	await open(world());
	return get();
};

describe('the Fleet’s filters', () => {
	it('shows every Build, in the problems-first order, and says nothing of a filter, while none is on', async () => {
		const s = sandbox(await served(), {});
		s.load();
		expect(features(s)).toEqual(['11', '21', '12', '31', '22', '11']);
		expect(s.shown.textContent).toBe('');
		expect(s.pressed()).toEqual(['any']);
	});

	it('narrows the rows to the Build states chosen, and says how many of the Builds show', async () => {
		const s = sandbox(await served(), {});
		s.load();
		s.press(chip(s, 'failed'), 'fchip');
		expect(features(s)).toEqual(['11', '21']);
		expect(s.shown.textContent).toBe('Showing 2 of 6 Builds');
		expect(s.pressed()).toContain('failed');
		// a second state adds to the first
		s.press(chip(s, 'draftOpened'), 'fchip');
		expect(features(s)).toEqual(['11', '21', '22', '11']);
		expect(s.shown.textContent).toBe('Showing 4 of 6 Builds');
		// pressing a chip again takes it off
		s.press(chip(s, 'failed'), 'fchip');
		s.press(chip(s, 'draftOpened'), 'fchip');
		expect(features(s)).toEqual(['11', '21', '12', '31', '22', '11']);
		expect(s.shown.textContent).toBe('');
	});

	it('narrows the rows to a repo, a Feature and a base branch', async () => {
		const s = sandbox(await served(), {});
		s.load();
		s.choose(menu(s, 'repo'), API);
		expect(features(s)).toEqual(['21', '22']);
		expect(s.shown.textContent).toBe('Showing 2 of 6 Builds');
		s.choose(menu(s, 'repo'), '');
		s.choose(menu(s, 'feature'), '11');
		expect(features(s)).toEqual(['11', '11']);
		s.choose(menu(s, 'feature'), '');
		s.choose(menu(s, 'base'), 'release/1');
		expect(features(s)).toEqual(['22']);
		s.choose(menu(s, 'base'), '');
		expect(features(s)).toEqual(['11', '21', '12', '31', '22', '11']);
		expect(s.shown.textContent).toBe('');
	});

	it('narrows the rows to the Builds that began within a time range, but never hides a Build in a Slot or waiting for one', async () => {
		const s = sandbox(await served(), {});
		s.load();
		// began 3 days, 20 minutes, 2 hours, 4 days, 10 minutes and 5 minutes ago
		s.press(range(s, 'hour'), 'frange');
		expect(features(s)).toEqual(['11', '31', '22']);
		expect(s.shown.textContent).toBe('Showing 3 of 6 Builds');
		s.press(range(s, 'day'), 'frange');
		expect(features(s)).toEqual(['11', '12', '31', '22']);
		s.press(range(s, 'week'), 'frange');
		expect(features(s)).toEqual(['11', '21', '12', '31', '22', '11']);
		// "Last 7 days" is a filter, so it says so; "Any time" is not
		expect(s.shown.textContent).toBe('Showing 6 of 6 Builds');
		s.press(range(s, 'any'), 'frange');
		expect(s.shown.textContent).toBe('');
		expect(s.pressed()).toEqual(['any']);
	});

	it('keeps a Build in a Slot in view over a range that began before it', async () => {
		// the Building Build of web began 5 minutes ago, so the hour keeps it; the same Build seen two hours on is still in view
		const page = await served();
		const later = new Date(at.getTime() + 2 * 60 * 60_000);
		const s = sandbox(page, {}, later);
		s.load();
		s.press(range(s, 'hour'), 'frange');
		expect(features(s)).toEqual(['31']);
	});

	it('combines every filter, each narrowing what the others leave', async () => {
		const s = sandbox(await served(), {});
		s.load();
		s.press(chip(s, 'failed'), 'fchip');
		s.press(chip(s, 'draftOpened'), 'fchip');
		s.choose(menu(s, 'repo'), HOME);
		expect(features(s)).toEqual(['11', '11']);
		s.press(range(s, 'day'), 'frange');
		expect(features(s)).toEqual(['11']);
		expect(s.shown.textContent).toBe('Showing 1 of 6 Builds');
		s.choose(menu(s, 'base'), 'release/1');
		expect(features(s)).toEqual([]);
		expect(s.shown.textContent).toBe('Showing 0 of 6 Builds');
		s.choose(menu(s, 'base'), 'main');
		s.choose(menu(s, 'feature'), '11');
		expect(features(s)).toEqual(['11']);
	});

	it('keeps the filters over a live swap and a reload', async () => {
		const page = await served();
		const store: Record<string, string> = {};
		const s = sandbox(page, store);
		s.load();
		s.press(chip(s, 'failed'), 'fchip');
		s.choose(menu(s, 'repo'), HOME);
		s.press(range(s, 'day'), 'frange');
		expect(features(s)).toEqual(['11']);
		s.swap();
		expect(features(s)).toEqual(['11']);
		expect(s.shown.textContent).toBe('Showing 1 of 6 Builds');
		expect(menu(s, 'repo').value).toBe(HOME);
		expect(s.pressed()).toEqual(['failed', 'day']);
		// a reload reads the choices back from local storage
		const again = sandbox(page, store);
		again.load();
		expect(features(again)).toEqual(['11']);
		expect(menu(again, 'repo').value).toBe(HOME);
		expect(again.pressed()).toEqual(['failed', 'day']);
	});

	it('drops a repo, a Feature or a base the Fleet no longer lists, and what an older page or a stranger stored', async () => {
		const page = await served();
		const gone = sandbox(page, {
			'nightjar-fleet': JSON.stringify({
				states: ['failed', 'bogus'],
				range: 'bogus',
				repo: 'o/gone',
				feature: 99,
				base: 'gone'
			})
		});
		gone.load();
		// only the known state is kept, and no menu hides every row behind an "Any"
		expect(features(gone)).toEqual(['11', '21']);
		expect(menu(gone, 'repo').value).toBe('');
		expect(gone.pressed()).toEqual(['failed', 'any']);
		for (const kept of ['not json', '[]', 'null', '{"states":"all"}']) {
			const s = sandbox(page, { 'nightjar-fleet': kept });
			s.load();
			expect(features(s)).toEqual(['11', '21', '12', '31', '22', '11']);
		}
	});
});

describe('the Fleet grouped by Feature', () => {
	it('puts each Feature’s Builds under one heading, the groups in the order of their first problem', async () => {
		const s = sandbox(await served(), {});
		s.load();
		expect(s.drawn()).toEqual(['11', '21', '12', '31', '22', '11']);
		s.press(grouping(s), 'fgroup');
		// 11's Failed Build comes first, so both of its Builds sit there, under its heading
		expect(s.drawn()).toEqual(['#0', '11', '11', '#1', '21', '#2', '12', '#3', '31', '#4', '22']);
		expect(s.pressed()).toEqual(['any', 'feature']);
		// grouping is no filter: no count of Builds shown
		expect(s.shown.textContent).toBe('');
		// within a group the Builds keep the problems-first order: the Failed before the draft
		const states = s.shownRows().map((n) => n.dataset['bstate']);
		expect(states.slice(0, 2)).toEqual(['failed', 'draftOpened']);
		// turning it off puts the rows back in their order and hides the headings
		s.press(grouping(s), 'fgroup');
		expect(s.drawn()).toEqual(['11', '21', '12', '31', '22', '11']);
	});

	it('keeps the problems-first order inside a filter: a group is placed by its first Build that shows', async () => {
		const s = sandbox(await served(), {});
		s.load();
		s.press(grouping(s), 'fgroup');
		// only the drafts: 22 first, since 11's draft is the oldest of the rest
		s.press(chip(s, 'draftOpened'), 'fchip');
		expect(s.drawn()).toEqual(['#4', '22', '#0', '11']);
		expect(s.shown.textContent).toBe('Showing 2 of 6 Builds');
		// a group with no Build on show has no heading
		s.press(chip(s, 'draftOpened'), 'fchip');
		s.choose(menu(s, 'repo'), API);
		expect(s.drawn()).toEqual(['#1', '21', '#4', '22']);
	});

	it('keeps the grouping over a live swap and a reload', async () => {
		const page = await served();
		const store: Record<string, string> = {};
		const s = sandbox(page, store);
		s.load();
		s.press(grouping(s), 'fgroup');
		s.press(chip(s, 'failed'), 'fchip');
		expect(s.drawn()).toEqual(['#0', '11', '#1', '21']);
		s.swap();
		expect(s.drawn()).toEqual(['#0', '11', '#1', '21']);
		expect(s.pressed()).toEqual(['failed', 'any', 'feature']);
		const again = sandbox(page, store);
		again.load();
		expect(again.drawn()).toEqual(['#0', '11', '#1', '21']);
	});
});
