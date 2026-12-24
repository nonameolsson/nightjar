// The Fleet's Sweep grids (docs/adr/0023), over temporary .factory/ folders, a fake Tracker holding the Sweeps and a fake Code host for each repo, as the page serves them over HTTP: a row per Feature under a Sweep with its latest Build, draft, Pull checks and release, the mark for a repo no longer on the Sweep, the problems-first order, and the Sweep filter.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { featureMarker } from './build.js';
import type { Pull } from './code-host.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTracker } from './fakes/tracker.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { fileLogbook, type Decision } from './logbook.js';
import { repoLine, sameRepo } from './repo-line.js';
import type { RecordedRepo } from './repo-record.js';
import { StatusFile, type Building } from './status.js';
import { startUi, type Ui } from './ui.js';
import { sweepsReader, type SweepRead } from './ui-sweeps.js';
import type { SweepAccess } from './ui-tracker.js';
import { Idiomorph, runInStandIn } from './fakes/browser.js';

const HOME = 'contoso/Fabrikam/app';
const API = 'contoso/Fabrikam/api';
const WEB = 'contoso/Fabrikam/web';
const SHOP = 'contoso/Fabrikam/shop';
const LIB = 'contoso/Fabrikam/lib';

// noon on the machine's own day
const at = new Date(2026, 9, 30, 12, 0);
const ago = (minutes: number) => new Date(at.getTime() - minutes * 60_000).toISOString();

let made: string[];
let ui: Ui | null;
let hosts: Map<string, FakeCodeHost>;
let repos: RecordedRepo[];
beforeEach(() => {
	made = [];
	ui = null;
	hosts = new Map();
	repos = [];
});
afterEach(async () => {
	await ui?.close();
	for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

// a repo's folder with its own factory.json, and the Code host the page reads it through
function repo(name: string): string {
	const root = mkdtempSync(join(tmpdir(), 'nightjar-fleet-sweeps-'));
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
	repos.push({ name, root });
	hosts.set(name, new FakeCodeHost());
	return root;
}

const host = (name: string): FakeCodeHost => {
	const found = hosts.get(name);
	if (found === undefined) throw new Error(`no Code host for ${name}`);
	return found;
};
const rootOf = (name: string): string => {
	const found = repos.find((r) => r.name === name);
	if (found === undefined) throw new Error(`no repo ${name}`);
	return found.root;
};

// a line of the repo's Logbook, `minutes` before noon
const log = (name: string, feature: string, minutes: number, decision: Decision) =>
	fileLogbook(rootOf(name)).write({ at: ago(minutes), feature, ...decision });

const started = (name: string, feature: string, minutes: number) =>
	log(name, feature, minutes, {
		kind: 'buildStarted',
		by: 'go',
		branch: `factory/${feature}-x`,
		base: 'main',
		workflow: null
	});

// the Feature's draft pull request on the repo's Code host, its Logbook showing it opened `minutes` before noon
async function drafted(name: string, feature: string, minutes: number): Promise<Pull> {
	const pull = await host(name).createDraft({
		title: `Feature ${feature}`,
		head: `factory/${feature}-x`,
		base: 'main',
		body: `Nightjar built #${feature}.\n\n${featureMarker(feature)}`
	});
	log(name, feature, minutes, { kind: 'pullOpened', url: pull.url, created: true });
	return pull;
}

const slot = (feature: string): Building => ({
	kind: 'building',
	feature,
	title: `Feature ${feature}`,
	ticket: null,
	step: 'build',
	round: null,
	rounds: null,
	session: null,
	startedAt: ago(5),
	featureStartedAt: ago(5)
});

// the repo's run has the Feature in a Slot
function inASlot(name: string, feature: string) {
	const root = rootOf(name);
	new StatusFile({
		path: join(root, '.factory', 'status.json'),
		spend: fileSpend(ledgerPath(root)),
		now: () => at,
		pid: 42,
		dailyUsd: 20
	}).doing(slot(feature));
}

// Two Sweeps as `nightjar sweep` leaves them. The first lists app, api, shop and lib: its Feature in web stands, kept, though web is off the line.
function tracker(): FakeTracker {
	const t = new FakeTracker('ann', () => at);
	t.add({
		id: '40',
		title: 'Rename the header',
		body: '**Repos:** app, api, shop, lib\n\nRename it.',
		children: ['41', '50', '51', '52', '53', '54']
	});
	t.add({ id: '41', title: 'Rename it' });
	const feature = (id: string, title: string, repoName: string) => {
		t.add({ id, title, body: repoLine(repoName), children: [`${id}0`] });
		t.add({ id: `${id}0`, title: `Ticket of ${id}` });
	};
	feature('50', 'Rename the header: app', HOME);
	feature('51', 'Rename the header: api', API);
	feature('52', 'Rename the header: web', WEB);
	feature('53', 'Rename the header: shop', SHOP);
	feature('54', 'Rename the header: lib', LIB);
	t.add({
		id: '42',
		title: 'Add the footer',
		body: '**Repos:** api\n\nAdd it.',
		children: ['43', '60']
	});
	t.add({ id: '43', title: 'Add it' });
	feature('60', 'Add the footer: api', API);
	return t;
}

// The page over the repos made so far, the Sweeps read from `t` through each repo's Code host unless a spec gives its own read.
async function open(
	t: FakeTracker | null,
	extra: Partial<Parameters<typeof startUi>[0]> = {}
): Promise<Ui> {
	const home = repos[0];
	if (home === undefined) throw new Error('the Home repo comes first');
	const access: SweepAccess | null =
		t === null
			? null
			: {
					tracker: t,
					home: HOME,
					codeHostOf: (name) => {
						const known = repos.find((r) => sameRepo(r.name, name));
						return known === undefined ? undefined : host(known.name);
					}
				};
	ui = await startUi({
		root: home.root,
		port: 0,
		now: () => at,
		alive: () => true,
		every: () => () => {},
		repos: () => repos,
		...(access === null
			? {}
			: {
					sweeps: sweepsReader({
						access,
						rootOf: (name) => repos.find((r) => sameRepo(r.name, name))?.root ?? null
					})
				}),
		...extra
	});
	return ui;
}
// how long a spec waits for the page to read the Sweeps: vi.waitFor's 1 s default is too short for the first read on a busy machine
const WAIT = { timeout: 10_000 };

const get = async (path = '/') =>
	(await fetch(`http://127.0.0.1:${String(ui?.port)}${path}`)).text();

// the grids of the page, each from its section
const grids = (html: string) =>
	html
		.split('<section class="sweepgrid"')
		.slice(1)
		.map((s) => s.split('</section>')[0] ?? '');
const gridOf = (html: string, sweep: string) =>
	grids(html).find((g) => g.includes(`data-sweepgrid="${sweep}"`)) ?? '';
const rowsOf = (grid: string) =>
	grid
		.split('<tr data-sstate=')
		.slice(1)
		.map((r) => r.split('</tr>')[0] ?? '');
const rowOf = (grid: string, feature: string) =>
	rowsOf(grid).find((r) => r.includes(`data-feature="${feature}"`)) ?? '';
const cell = (row: string, cls: string) =>
	new RegExp(`<td class="${cls}">(.*?)</td>`, 's').exec(row)?.[1] ?? '';

// the world: one Feature of the first Sweep in each repo, in the state a Sweep is in across them
async function sweeping() {
	for (const name of [HOME, API, WEB, SHOP, LIB]) repo(name);
	// app: its Build failed, with a draft whose Pull checks are red
	started(HOME, '50', 120);
	const red = await drafted(HOME, '50', 115);
	host(HOME).setChecks(red, {
		pending: false,
		failed: [{ check: 'CI / test', job: 'test', step: 'run', logTail: 'boom' }]
	});
	log(HOME, '50', 110, {
		kind: 'fault',
		place: 'while building Ticket #500',
		why: 'out of budget',
		passing: false
	});
	// api: a draft opened and merged, its change in release
	started(API, '51', 100);
	const merged = await drafted(API, '51', 95);
	host(API).merge(merged);
	host(API).setRelease(merged, 'in release');
	// web: handed back, its draft closed; web is off the Sweep's line
	started(WEB, '52', 90);
	const closed = await drafted(WEB, '52', 85);
	host(WEB).close(closed);
	log(WEB, '52', 80, { kind: 'handed', to: 'human', why: 'the check stayed red' });
	// shop: no Build yet, no pull request
	// lib: building now, its draft's Pull checks running
	started(LIB, '54', 6);
	const running = await drafted(LIB, '54', 5);
	host(LIB).setChecks(running, { pending: true, failed: [] });
	inASlot(LIB, '54');
	// api: the second Sweep's Feature has built and not opened a draft
	started(API, '60', 30);
	log(API, '60', 25, { kind: 'handed', to: 'needsInfo', why: 'a question' });
}

describe('the Fleet’s Sweep grid', () => {
	it('lists one row per Feature under a Sweep, each with its repo and the cells of its Build, draft, Pull checks and release', async () => {
		await sweeping();
		await open(tracker());
		await vi.waitFor(async () => {
			expect(grids(await get()).length).toBe(2);
		}, WAIT);
		const grid = gridOf(await get(), '40');
		expect(rowsOf(grid)).toHaveLength(5);
		const app = rowOf(grid, '50');
		expect(cell(app, 'col-repo')).toContain(HOME);
		expect(cell(app, 'col-bstate')).toContain('Failed');
		expect(cell(app, 'col-draft')).toContain('Draft');
		expect(cell(app, 'col-checks')).toContain('Red');
		// a change is in release only once it merged
		expect(cell(app, 'col-release')).not.toContain('release');
		const api = rowOf(grid, '51');
		expect(cell(api, 'col-bstate')).toContain('Draft opened');
		expect(cell(api, 'col-draft')).toContain('Merged');
		expect(cell(api, 'col-release')).toContain('In release');
		const web = rowOf(grid, '52');
		expect(cell(web, 'col-bstate')).toContain('Handed back');
		expect(cell(web, 'col-draft')).toContain('Closed');
		const shop = rowOf(grid, '53');
		expect(cell(shop, 'col-bstate')).toContain('No Build yet');
		expect(shop).not.toContain('data-draft=');
		expect(shop).not.toContain('data-checks=');
		const lib = rowOf(grid, '54');
		expect(cell(lib, 'col-bstate')).toContain('Building');
		expect(cell(lib, 'col-draft')).toContain('Draft');
		expect(cell(lib, 'col-checks')).toContain('Running');
		// the second Sweep has its own grid, with its own Feature
		expect(
			rowsOf(gridOf(await get(), '42')).map((r) => /data-feature="(\w+)"/.exec(r)?.[1])
		).toEqual(['60']);
	});

	it('links the draft pull request of a row, and each Feature to its Logbook in its own repo', async () => {
		await sweeping();
		await open(tracker());
		await vi.waitFor(async () => {
			expect(grids(await get()).length).toBe(2);
		}, WAIT);
		const grid = gridOf(await get(), '40');
		expect(cell(rowOf(grid, '51'), 'col-links')).toContain('href="https://code.example/pull/100"');
		expect(rowOf(grid, '50')).toContain('href="/features/50?from=fleet"');
		expect(rowOf(grid, '51')).toContain(
			`href="/features/51?repo=${encodeURIComponent(API)}&#38;from=fleet"`
		);
		expect(rowOf(grid, '53')).not.toContain('href="https://code.example');
	});

	it('links a draft no Build of this machine opened, as the Code host lists it', async () => {
		await sweeping();
		// shop's draft, opened elsewhere: no Logbook line here, so no Build names it
		const elsewhere = await host(SHOP).createDraft({
			title: 'Feature 53',
			head: 'factory/53-x',
			base: 'main',
			body: `Nightjar built #53.\n\n${featureMarker('53')}`
		});
		await open(tracker());
		await vi.waitFor(async () => {
			const grid = gridOf(await get(), '40');
			expect(cell(rowOf(grid, '53'), 'col-draft')).toContain('Draft');
		}, WAIT);
		const row = rowOf(gridOf(await get(), '40'), '53');
		expect(cell(row, 'col-bstate')).toContain('No Build yet');
		expect(cell(row, 'col-links')).toContain(`href="${elsewhere.url}"`);
	});

	it('marks a Feature whose repo is no longer on the Sweep’s Repos line, and no other', async () => {
		await sweeping();
		await open(tracker());
		await vi.waitFor(async () => {
			expect(grids(await get()).length).toBe(2);
		}, WAIT);
		const grid = gridOf(await get(), '40');
		expect(rowOf(grid, '52')).toContain('data-insweep="false"');
		expect(cell(rowOf(grid, '52'), 'col-repo')).toContain('no longer in the Sweep');
		for (const feature of ['50', '51', '53', '54']) {
			expect(rowOf(grid, feature)).toContain('data-insweep="true"');
			expect(cell(rowOf(grid, feature), 'col-repo')).not.toContain('no longer in the Sweep');
		}
		expect(grid).toContain('1 no longer in the Sweep');
	});

	it('puts the failing repos first, as the Fleet orders its Builds: Failed, Handed back, Building, the rest, and a repo with no Build last', async () => {
		await sweeping();
		await open(tracker());
		await vi.waitFor(async () => {
			expect(grids(await get()).length).toBe(2);
		}, WAIT);
		const order = rowsOf(gridOf(await get(), '40')).map((r) => /data-feature="(\w+)"/.exec(r)?.[1]);
		expect(order).toEqual(['50', '52', '54', '51', '53']);
	});

	it('says each draft, Pull checks and release in its word beside a mark of its own shape', async () => {
		repo(HOME);
		const row = (
			feature: string,
			draft: SweepRead['rows'][number]['draft'],
			checks: SweepRead['rows'][number]['checks'],
			release: SweepRead['rows'][number]['release']
		) => ({
			feature,
			title: `Feature ${feature}`,
			repo: HOME,
			inSweep: true,
			draft,
			checks,
			release
		});
		await open(null, {
			sweeps: () =>
				Promise.resolve([
					{
						id: '70',
						title: 'Every cell',
						rows: [
							row('1', 'draft', 'running', null),
							row('2', 'published', 'green', null),
							row('3', 'merged', null, 'in release'),
							row('4', 'merged', null, 'not yet'),
							row('5', 'merged', null, 'no release branch'),
							row('6', 'closed', 'red', null),
							{ ...row('7', 'draft', 'red', null), conflict: true, changes: true },
							{ ...row('8', 'draft', null, null), conflict: true }
						]
					}
				])
		});
		await vi.waitFor(async () => {
			expect(grids(await get()).length).toBe(1);
		}, WAIT);
		const grid = gridOf(await get(), '70');
		const words = (feature: string, cls: string) =>
			cell(rowOf(grid, feature), cls).replace(/<[^>]*>/g, '');
		expect(words('1', 'col-draft')).toBe('Draft');
		expect(words('2', 'col-draft')).toBe('Published');
		expect(words('3', 'col-draft')).toBe('Merged');
		expect(words('6', 'col-draft')).toBe('Closed');
		expect(words('1', 'col-checks')).toBe('Running');
		expect(words('2', 'col-checks')).toBe('Green');
		expect(words('6', 'col-checks')).toBe('Red');
		expect(words('3', 'col-release')).toBe('In release');
		expect(words('4', 'col-release')).toBe('Not yet');
		expect(words('5', 'col-release')).toBe('No release branch');
		// a mark of its own shape for each, so no state is told by its hue alone
		expect(cell(rowOf(grid, '1'), 'col-draft')).toContain('class="prk draft"');
		expect(cell(rowOf(grid, '2'), 'col-draft')).toContain('class="prk published"');
		// the Pull checks by the same marks as the other views draw a pull request's facts
		expect(cell(rowOf(grid, '1'), 'col-checks')).toContain(
			'<span class="pf chk running"><svg class="fm"'
		);
		expect(cell(rowOf(grid, '2'), 'col-checks')).toContain(
			'<span class="pf chk green"><svg class="fm"'
		);
		expect(cell(rowOf(grid, '6'), 'col-checks')).toContain(
			'<span class="pf chk red"><svg class="fm"'
		);
		expect(cell(rowOf(grid, '4'), 'col-release')).toContain('data-release="not-yet"');
		// in the Pull request column, a conflict and changes requested sit beside the Pull checks, worst first, with the marks every view draws them with
		expect(words('7', 'col-checks')).toBe('conflict Red changes requested');
		expect(cell(rowOf(grid, '7'), 'col-checks')).toMatch(
			/^<span class="pfs"><span class="pf cf">[^]*<\/span> <span class="pf chk red">[^]*<\/span> <span class="pf ask">[^]*<\/span><\/span>$/
		);
		// with no Pull checks known, they still show
		expect(words('8', 'col-checks')).toBe('conflict');
	});

	it('draws no grid and offers no Sweep filter while the page reads no Sweep', async () => {
		repo(HOME);
		started(HOME, '1', 30);
		log(HOME, '1', 20, { kind: 'handed', to: 'human', why: 'a question' });
		await open(null);
		const page = await get();
		expect(grids(page)).toEqual([]);
		expect(page).not.toContain('data-ffilter="sweep"');
		expect(page).toContain('data-bstate="handedBack"');
	});

	it('keeps the grids of the last read and says why when a later read fails', async () => {
		await sweeping();
		const ticks: (() => void)[] = [];
		let failing = false;
		const read = sweepsReader({
			access: {
				tracker: tracker(),
				home: HOME,
				codeHostOf: (name) => {
					const known = repos.find((r) => sameRepo(r.name, name));
					return known === undefined ? undefined : host(known.name);
				}
			},
			rootOf: (name) => repos.find((r) => sameRepo(r.name, name))?.root ?? null
		});
		await open(null, {
			every: (_ms, tick) => {
				ticks.push(tick);
				return () => {};
			},
			sweeps: () => (failing ? Promise.reject(new Error('the Tracker is down')) : read())
		});
		await vi.waitFor(async () => {
			expect(grids(await get()).length).toBe(2);
		}, WAIT);
		failing = true;
		for (const tick of ticks) tick();
		await vi.waitFor(async () => {
			expect(await get()).toContain('The Sweeps could not be read: the Tracker is down');
		}, WAIT);
		expect(grids(await get()).length).toBe(2);
	});
});

describe('the Fleet’s Sweep filter', () => {
	it('offers each Sweep in a menu, and stamps each Feature’s line with the Sweep it stands under', async () => {
		await sweeping();
		// a Build of a Feature under no Sweep
		started(HOME, '99', 40);
		log(HOME, '99', 35, { kind: 'handed', to: 'human', why: 'a question' });
		await open(tracker());
		await vi.waitFor(async () => {
			expect(await get()).toContain('data-ffilter="sweep"');
		}, WAIT);
		const page = await get();
		expect(page).toMatch(
			/<select data-ffilter="sweep"><option value="">Any Sweep<\/option><option value="40">#40 Rename the header<\/option><option value="42">#42 Add the footer<\/option><\/select>/
		);
		const lines = page
			.split('<tr class="fline" ')
			.slice(1)
			.map((r) => r.split('</tr>')[0] ?? '');
		const sweepOf = (feature: string) =>
			/data-sweep="(\w+)"/.exec(
				lines.find((r) => r.includes(`data-feature="${feature}"`)) ?? ''
			)?.[1];
		expect(sweepOf('50')).toBe('40');
		expect(sweepOf('54')).toBe('40');
		expect(sweepOf('60')).toBe('42');
		expect(sweepOf('99')).toBeUndefined();
	});

	it('narrows the Features, and the grids, to the Sweep chosen, and shows all again when it is left on Any', async () => {
		await sweeping();
		started(HOME, '99', 40);
		log(HOME, '99', 35, { kind: 'handed', to: 'human', why: 'a question' });
		await open(tracker());
		await vi.waitFor(async () => {
			expect(await get()).toContain('data-ffilter="sweep"');
		}, WAIT);
		const html = await get();
		const s = sandbox(html);
		s.load();
		// 51's draft merged, so it has no line on the Fleet, though its Sweep's grid still has its row
		expect(s.features().sort()).toEqual(['50', '52', '54', '60', '99']);
		expect(html).toMatch(/<tr data-sstate="draftOpened" data-feature="51"/);
		expect(s.gridsShown()).toEqual(['40', '42']);
		s.choose('40');
		expect(s.features().sort()).toEqual(['50', '52', '54']);
		expect(s.gridsShown()).toEqual(['40']);
		expect(s.shown.textContent).toBe('Showing 3 of 5 Features');
		s.choose('42');
		expect(s.features()).toEqual(['60']);
		expect(s.gridsShown()).toEqual(['42']);
		s.choose('');
		expect(s.features()).toHaveLength(5);
		expect(s.gridsShown()).toEqual(['40', '42']);
		expect(s.shown.textContent).toBe('');
	});
});

// the page's script, run against the Build rows, the grids and the Sweep menu of the served Fleet
function sandbox(html: string) {
	const fleet = html.slice(html.indexOf('<div class="fleet">'));
	const dataset = (attrs: string) => {
		const out: Record<string, string> = {};
		for (const a of attrs.matchAll(/data-([\w-]+)="([^"]*)"/g))
			out[(a[1] ?? '').replace(/-(\w)/g, (_, c: string) => c.toUpperCase())] = a[2] ?? '';
		return out;
	};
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
	body.list = [...fleet.matchAll(/<tr ([^>]*)>/g)]
		.filter((m) => /data-fline=/.test(m[1] ?? ''))
		.map((m): Node => ({ dataset: dataset(m[1] ?? ''), hidden: false, parentNode: body }));
	const sweepGrids = [...fleet.matchAll(/<section class="sweepgrid" ([^>]*)>/g)].map((m) => ({
		dataset: dataset(m[1] ?? ''),
		hidden: false
	}));
	const menus = [...fleet.matchAll(/<select data-ffilter="(\w+)">(.*?)<\/select>/g)].map((m) => ({
		dataset: { ffilter: m[1] ?? '' },
		options: [...(m[2] ?? '').matchAll(/<option value="([^"]*)"/g)].map((o) => ({
			value: o[1] ?? ''
		})),
		value: ''
	}));
	const shown = { textContent: '' };
	const panels: { dataset: Record<string, string>; onchange?: (e: unknown) => void } = {
		dataset: {}
	};
	const code = html.split('<script>')[2]?.split('</script>')[0] ?? '';
	const rows = () => body.list.filter((n) => 'fline' in n.dataset);
	return {
		shown,
		load: (): void => {
			runInStandIn(code, {
				matchMedia: () => ({ matches: false, addEventListener: () => {} }),
				document: {
					getElementById: () => panels,
					querySelectorAll: (sel: string) =>
						sel === 'tr[data-fline]'
							? rows()
							: sel === '[data-sweepgrid]'
								? sweepGrids
								: sel === 'select[data-ffilter]'
									? menus
									: sel === '[data-fshown]'
										? [shown]
										: []
				},
				localStorage: { getItem: () => null, setItem: () => undefined },
				Idiomorph,
				EventSource: function EventSource() {
					return {};
				},
				setInterval: () => 0,
				Date: { now: () => at.getTime(), parse: Date.parse }
			});
		},
		choose: (value: string) => {
			const menu = menus.find((m) => m.dataset.ffilter === 'sweep');
			if (menu === undefined) throw new Error('the page has no Sweep menu');
			menu.value = value;
			panels.onchange?.({
				target: { closest: (sel: string) => (sel === '[data-ffilter]' ? menu : null) }
			});
		},
		features: () =>
			rows()
				.filter((n) => !n.hidden)
				.map((n) => n.dataset.feature ?? ''),
		gridsShown: () => sweepGrids.filter((g) => !g.hidden).map((g) => g.dataset.sweepgrid ?? '')
	};
}
