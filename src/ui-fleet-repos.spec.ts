// The Fleet of `nightjar ui` over several repos: temporary .factory/ folders, one per repo, and a fake Tracker, as the page serves it over HTTP.
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { featureMarker } from './build.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTracker } from './fakes/tracker.js';
import { fileSpend, ledgerPath, record } from './ledger.js';
import { fileLogbook } from './logbook.js';
import { repoLine } from './repo-line.js';
import type { RecordedRepo } from './repo-record.js';
import { statusNoteText } from './status-note.js';
import { StatusFile, type Building } from './status.js';
import { startUi, type Ui } from './ui.js';
import { readUpcoming } from './ui-tracker.js';
import { defined } from './fakes/defined.js';
import { READ_WAIT, slowly } from './fakes/slow.js';

const HOME = 'contoso/Fabrikam/app';
const API = 'contoso/Fabrikam/api';
const WEB = 'contoso/Fabrikam/web';

// noon on the machine's own day, so a Session an hour before is on the same local day whatever the zone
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

// a repo's folder with its own factory.json, on GitHub's o/app unless it names its own Code host
function repo(codeHost: Record<string, unknown> = { type: 'github', repo: 'o/app' }): string {
	const root = mkdtempSync(join(tmpdir(), 'nightjar-fleet-repos-'));
	made.push(root);
	writeFileSync(
		join(root, 'factory.json'),
		JSON.stringify({
			tracker: { type: 'github', repo: 'o/app' },
			codeHost,
			check: 'npm run check',
			allowedCommands: ['npm run check']
		})
	);
	return root;
}

// a build begun `minutes` ago in the repo, which ended with a fault `lasted` minutes later when it has one
function built(root: string, feature: string, minutes: number, lasted: number | null) {
	const book = fileLogbook(root);
	book.write({
		at: ago(minutes),
		feature,
		kind: 'buildStarted',
		by: 'go',
		branch: `factory/${feature}`,
		base: 'main',
		workflow: null
	});
	if (lasted !== null) {
		book.write({
			at: ago(minutes - lasted),
			feature,
			kind: 'fault',
			place: 'while building Ticket #3',
			why: 'out of budget',
			passing: false
		});
	}
}

// what a Session of the repo cost, `minutes` ago
const spent = (root: string, name: string, feature: string, minutes: number, usd: number) =>
	record(ledgerPath(root), {
		at: ago(minutes),
		repo: name,
		feature,
		ticket: null,
		branch: `factory/${feature}`,
		step: 'build',
		session: `s-${feature}-${String(minutes)}`,
		costUsd: usd,
		outcome: 'ok',
		durationMs: 60_000
	});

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
function inASlot(root: string, feature: string) {
	new StatusFile({
		path: join(root, '.factory', 'status.json'),
		spend: fileSpend(ledgerPath(root)),
		now: () => at,
		pid: 42,
		dailyUsd: 20
	}).doing(slot(feature));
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
const get = async (path = '/') =>
	(await fetch(`http://127.0.0.1:${String(ui?.port)}${path}`)).text();

const rows = (html: string) =>
	html
		.split('<tr data-bstate=')
		.slice(1)
		.map((row) => row.split('</tr>')[0] ?? '');
const rowOf = (html: string, repoName: string, feature: string) =>
	rows(html).find((row) => row.includes(`data-repo="${repoName}" data-feature="${feature}"`)) ?? '';
const stat = (html: string, name: string) =>
	new RegExp(`data-stat="${name}"[^>]*><span>[^<]*</span> <b>(?:<i[^>]*></i>)?([^<]*)</b>`).exec(
		html
	)?.[1];

// the Tracker read as the page reads it, with a Feature that has the Go for each body
function queue(...features: readonly { id: string; title: string; body?: string }[]) {
	const mine = new FakeTracker('ann', () => at);
	for (const f of features) mine.add({ ...f, assignees: ['ann'], signals: ['go'] });
	return { tracker: () => readUpcoming({ tracker: mine, person: 'ann' }, () => at) };
}

describe('the Fleet over several repos', () => {
	it('lists the Builds of every recorded repo, each repo on a shelf of its own under its name', async () => {
		const [app, api, web] = [repo(), repo(), repo()];
		built(app, '1', 120, 10);
		built(api, '2', 90, 10);
		built(web, '3', 60, null);
		inASlot(web, '3');
		await open([
			{ name: HOME, root: app },
			{ name: API, root: api },
			{ name: WEB, root: web }
		]);
		const page = await get();
		expect(rows(page)).toHaveLength(3);
		expect(rowOf(page, HOME, '1')).toContain('Failed');
		expect(rowOf(page, API, '2')).toContain('Failed');
		expect(rowOf(page, WEB, '3')).toContain('Building');
		// one shelf per repo, the Failed first and the most recent of them first, each headed by its name
		const shelves = [...page.matchAll(/<section class="shelf" data-shelf="([^"]*)"/g)].map(
			(m) => m[1]
		);
		expect(shelves).toEqual([API, HOME, WEB]);
		expect(page).toContain(
			`<h3><span class="clip" title="${API}">${API}</span> <small>1 Feature, $0.00 today</small></h3>`
		);
	});

	it('names the Home repo by the record, and without one by its ledger', async () => {
		const app = repo();
		spent(app, HOME, '1', 30, 1);
		built(app, '1', 60, 5);
		await open([{ name: 'recorded/Name/app', root: app }]);
		expect(rowOf(await get(), 'recorded/Name/app', '1')).toContain('Failed');
		await ui?.close();
		ui = await startUi({
			root: app,
			port: 0,
			now: () => at,
			alive: () => true,
			every: () => () => {}
		});
		expect(rowOf(await get(), HOME, '1')).toContain('Failed');
	});

	it('opens each Build’s Logbook in its own repo, at that Build, and the Logbook page reads it from that repo', async () => {
		const [app, api] = [repo(), repo()];
		built(app, '1', 60, 5);
		built(api, '2', 60, 5);
		await open([
			{ name: HOME, root: app },
			{ name: API, root: api }
		]);
		const page = await get();
		expect(rowOf(page, HOME, '1')).toContain('href="/features/1?from=fleet#build-1"');
		const href = '/features/2?repo=contoso%2FFabrikam%2Fapi';
		expect(rowOf(page, API, '2')).toContain(`href="${href}&#38;from=fleet#build-1"`);

		// the page reads the api repo's Logbook, which the Home repo does not hold, and follows it live there
		const book = await get(href);
		expect(book).toContain('out of budget');
		expect(book).toContain(`data-events="/features/2/events?repo=contoso%2FFabrikam%2Fapi"`);
		expect(await get('/features/2')).not.toContain('out of budget');
		// its way back to the factory names the repo too
		expect(await get(`${href}&from=factory`)).toContain(
			'href="/factory?feature=2&#38;repo=contoso%2FFabrikam%2Fapi"'
		);
		const events = await fetch(
			`http://127.0.0.1:${String(ui?.port)}/features/2/events?repo=contoso%2FFabrikam%2Fapi`
		);
		expect(events.headers.get('content-type')).toBe('text/event-stream');
		const first = await defined(events.body, 'event stream')
			.pipeThrough(new TextDecoderStream())
			.getReader()
			.read();
		expect(first.value).toContain('out of budget');
		await events.body?.cancel().catch(() => undefined);

		// only a repo the run records is read: a name it does not hold, or a path, is no page
		const unknown = await fetch(
			`http://127.0.0.1:${String(ui?.port)}/features/2?repo=${encodeURIComponent(api)}`
		);
		expect(unknown.status).toBe(404);
		await unknown.body?.cancel();
	});

	it('links a Building Build in another repo to its branch’s compare view on that repo’s own Code host', async () => {
		const [app, api] = [repo(), repo({ type: 'github', repo: 'o/api' })];
		built(app, '1', 30, null);
		inASlot(app, '1');
		built(api, '3', 30, null);
		inASlot(api, '3');
		await open([
			{ name: HOME, root: app },
			{ name: API, root: api }
		]);
		const page = await get();
		expect(rowOf(page, HOME, '1')).toContain(
			'href="https://github.com/o/app/compare/main...factory/1"'
		);
		const other = rowOf(page, API, '3');
		expect(other).toContain('href="https://github.com/o/api/compare/main...factory/3"');
		expect(other).not.toContain('github.com/o/app/compare');
	});

	it('drops a Feature from the Fleet once its draft in another repo merged, read from that repo’s own Code host', async () => {
		const [app, api] = [repo(), repo({ type: 'github', repo: 'o/api' })];
		const apiHost = new FakeCodeHost();
		const pull = await apiHost.createDraft({
			title: 'Feature 12',
			head: 'factory/12-x',
			base: 'main',
			body: `Nightjar built #12.\n\n${featureMarker('12')}`
		});
		built(api, '12', 120, null);
		fileLogbook(api).write({
			at: ago(100),
			feature: '12',
			kind: 'pullOpened',
			url: pull.url,
			created: true
		});
		// its Pull-check fix gave up, so its latest Build is Handed back, and a person merged the draft
		fileLogbook(api).write({
			at: ago(90),
			feature: '12',
			kind: 'pullFix',
			round: 2,
			rounds: 2,
			failing: [],
			end: 'gaveUp',
			why: 'the checks still fail'
		});
		built(api, '13', 30, 10);
		apiHost.merge(pull, ago(60));
		const mine = new FakeTracker('ann', () => at);
		mine.add({ id: '12', title: 'Twelve', assignees: ['ann'], open: false });
		// the Home repo's Code host holds no pull request of the api repo
		const asked: string[] = [];
		await open(
			[
				{ name: HOME, root: app },
				{ name: API, root: api }
			],
			{
				tracker: () => readUpcoming({ tracker: mine, person: 'ann' }, () => at),
				codeHost: () => Promise.resolve(new FakeCodeHost()),
				codeHostOf: (name) => {
					asked.push(name);
					// late, so the page waits on the read as it does under load
					return slowly(name === API ? apiHost : undefined);
				}
			}
		);
		await vi.waitFor(async () => {
			expect(await get()).not.toContain(`data-fline="${API} 12"`);
		}, READ_WAIT);
		const page = await get();
		expect(rowOf(page, API, '12')).toBe('');
		expect(rowOf(page, API, '13')).toContain('Failed');
		// the Home repo is read through `codeHost`, never by name
		expect(asked).not.toContain(HOME);
	});

	it('says on the page of a Feature in another repo that its merge conflict is gone, read from that repo’s own Code host', async () => {
		const [app, api] = [repo(), repo({ type: 'github', repo: 'o/api' })];
		const apiHost = new FakeCodeHost();
		const pull = await apiHost.createDraft({
			title: 'Feature 12',
			head: 'factory/12-x',
			base: 'main',
			body: `Nightjar built #12.\n\n${featureMarker('12')}`
		});
		apiHost.setConflict(pull, 'no');
		built(api, '12', 120, null);
		const book = fileLogbook(api);
		book.write({ at: ago(100), feature: '12', kind: 'pullOpened', url: pull.url, created: true });
		book.write({
			at: ago(90),
			feature: '12',
			kind: 'conflictFix',
			round: 1,
			rounds: 3,
			conflicting: ['a.txt'],
			end: 'gaveUp',
			why: 'the Session is blocked'
		});
		await open(
			[
				{ name: HOME, root: app },
				{ name: API, root: api }
			],
			{
				codeHost: () => Promise.resolve(new FakeCodeHost()),
				codeHostOf: (name) => slowly(name === API ? apiHost : undefined)
			}
		);
		const href = `/features/12?repo=${encodeURIComponent(API)}`;
		expect(await get(href)).not.toContain('No conflict now');
		await vi.waitFor(async () => {
			expect(await get(href)).toContain('</svg>No conflict now</h2>');
		}, READ_WAIT);
	});

	it('holds no Go on the page of a Feature in another repo for a question whose pick the page does not read there', async () => {
		const [app, api] = [repo(), repo({ type: 'github', repo: 'o/api' })];
		const apiHost = new FakeCodeHost();
		const pull = await apiHost.createDraft({
			title: 'Feature 12',
			head: 'factory/12-x',
			base: 'main',
			body: `Nightjar built #12.\n\n${featureMarker('12')}`
		});
		apiHost.setChecks(pull, { pending: false, failed: [] });
		built(api, '12', 120, null);
		const book = fileLogbook(api);
		book.write({ at: ago(100), feature: '12', kind: 'pullOpened', url: pull.url, created: true });
		book.write({
			at: ago(90),
			feature: '12',
			kind: 'handed',
			to: 'human',
			why: 'its Review left an issue',
			cause: 'review',
			open: [
				{
					text: 'Keep or delete the spec',
					fix: 'person',
					choices: [{ letter: 'A', label: 'Keep it', consequence: '.', recommended: true }],
					question: 'comment:1'
				}
			],
			steps: [{ cause: 'review', issues: [0] }, { cause: 'note' }]
		});
		await open(
			[
				{ name: HOME, root: app },
				{ name: API, root: api }
			],
			{
				codeHost: () => Promise.resolve(new FakeCodeHost()),
				codeHostOf: (name) => slowly(name === API ? apiHost : undefined)
			}
		);
		const href = `/features/12?repo=${encodeURIComponent(API)}`;
		// the page has read the api repo's Code host once it says how the Pull checks stand
		await vi.waitFor(async () => {
			expect(await get(href)).toContain('Pull checks green');
		}, READ_WAIT);
		const page = await get(href);
		expect(page).toContain('<li data-step="todo" data-cause="review">');
		expect(page).toContain('Then the Go');
		// the button, as the page carries its stylesheet too
		expect(page).not.toContain('class="act go-held"');
	});

	it('lists a repo whose run is off from its .factory/, and the Queue from the Tracker by each Feature’s Repo line', async () => {
		const [app, api] = [repo(), repo()];
		// the api repo has no status.json: its run is off
		built(api, '2', 90, 10);
		await open(
			[
				{ name: HOME, root: app },
				{ name: API, root: api }
			],
			queue(
				{ id: '10', title: 'Queued in api', body: `${repoLine(API)}\n\nThe body.` },
				{ id: '11', title: 'Queued in app', body: `${repoLine(HOME)}\n\nThe body.` },
				{ id: '12', title: 'Names no repo' }
			)
		);
		await vi.waitFor(async () => {
			expect(rows(await get()).length).toBe(4);
		}, READ_WAIT);
		const page = await get();
		expect(rowOf(page, API, '2')).toContain('Failed');
		expect(rowOf(page, API, '10')).toContain('Queued');
		expect(rowOf(page, HOME, '11')).toContain('Queued');
		// the Home repo takes the Feature with no Repo line
		expect(rowOf(page, HOME, '12')).toContain('Queued');
		expect(rows(page).filter((r) => r.includes(`data-repo="${API}"`))).toHaveLength(2);
	});

	it('lists a repo the run has not fetched yet by its Queue, and says so', async () => {
		const app = repo();
		await open(
			[{ name: HOME, root: app }],
			queue(
				{ id: '30', title: 'First in web', body: repoLine(WEB) },
				{ id: '31', title: 'Second in web', body: repoLine('web') },
				{ id: '32', title: 'Outside the project', body: repoLine('elsewhere/other/repo') }
			)
		);
		await vi.waitFor(async () => {
			expect(rows(await get()).length).toBe(2);
		}, READ_WAIT);
		const page = await get();
		expect(rowOf(page, WEB, '30')).toContain('Queued');
		expect(rowOf(page, WEB, '31')).toContain('Queued');
		// each stands in the Queue, by the Go, so a Queued Build's Standing cell is left blank: never "Not on the Board"
		for (const id of ['30', '31']) {
			expect(rowOf(page, WEB, id), id).not.toContain('Not on the Board');
			expect(rowOf(page, WEB, id), id).not.toContain('col-state');
		}
		expect(page).toContain(`data-problem="unfetched"`);
		// a repo of another project is one the run skips, so the Fleet has no row for it
		expect(page).not.toContain('elsewhere/other/repo');
	});

	it('shows a recorded repo that is gone from disk as missing, with its Queue, not as an error page', async () => {
		const [app, api] = [repo(), repo()];
		rmSync(api, { recursive: true, force: true });
		await open(
			[
				{ name: HOME, root: app },
				{ name: API, root: api }
			],
			queue({ id: '10', title: 'Queued in api', body: repoLine(API) })
		);
		await vi.waitFor(async () => {
			expect(rows(await get()).length).toBe(1);
		}, READ_WAIT);
		const page = await get();
		expect(page).toContain(`data-repo="${API}" data-problem="missing"`);
		expect(page).toContain('is missing');
		expect(rowOf(page, API, '10')).toContain('Queued');
		// it stands in the Queue, by the Go, as the Tracker's Queue names it
		expect(rowOf(page, API, '10')).not.toContain('Not on the Board');
		expect(rowOf(page, API, '10')).not.toContain('col-state');
		// its spend is not a number it can give
		expect(page).toContain(
			`<li data-repo="${API}"><span class="clip" title="${API}">${API}</span> <b>missing</b></li>`
		);
		// the page and the events the live page listens to answer
		const res = await fetch(`http://127.0.0.1:${String(ui?.port)}/`);
		expect(res.status).toBe(200);
		await res.body?.cancel();
		const events = await fetch(`http://127.0.0.1:${String(ui?.port)}/events`);
		expect(events.status).toBe(200);
		await events.body?.cancel();
	});

	it('reads no Code host for a repo that is gone from disk, whose folder that read would make again', async () => {
		const [app, api] = [repo(), repo()];
		rmSync(api, { recursive: true, force: true });
		const mine = new FakeTracker('ann', () => at);
		mine.add({
			id: '12',
			title: 'Twelve',
			body: repoLine(API),
			assignees: ['ann'],
			signals: ['human']
		});
		// handed back for a merge conflict, so Today asks the api repo's Code host whether it is gone
		mine.say('12', {
			author: 'ann',
			trusted: true,
			at: ago(60),
			body: statusNoteText({
				state: 'waiting',
				sentence: 'Its pull request conflicts.',
				cause: 'conflict',
				tickets: [],
				pull: null,
				next: ['Resolve them.'],
				earlier: [],
				logbook: { feature: '12', session: null },
				at: ago(60)
			})
		});
		const asked: string[] = [];
		await open(
			[
				{ name: HOME, root: app },
				{ name: API, root: api }
			],
			{
				tracker: () => readUpcoming({ tracker: mine, person: 'ann' }, () => at),
				codeHost: () => Promise.resolve(new FakeCodeHost()),
				codeHostOf: (name) => {
					asked.push(name);
					return Promise.resolve(new FakeCodeHost());
				}
			}
		);
		await vi.waitFor(async () => {
			expect(await get()).toContain('<article class="yrow" data-id="12" data-cause="conflict"');
		}, READ_WAIT);
		// nor does the Feature's own page
		const page = await fetch(
			`http://127.0.0.1:${String(ui?.port)}/features/12?repo=${encodeURIComponent(API)}`
		);
		expect(page.status).toBe(200);
		await page.body?.cancel();
		expect(asked).toEqual([]);
		expect(existsSync(api)).toBe(false);
	});

	it('answers the page for a repo whose .factory/ is a file, not a folder', async () => {
		const [app, api] = [repo(), repo()];
		writeFileSync(join(api, '.factory'), 'not a folder');
		await open([
			{ name: HOME, root: app },
			{ name: API, root: api }
		]);
		expect(await get()).toContain('<div class="fleet">');
		const res = await fetch(`http://127.0.0.1:${String(ui?.port)}/`);
		expect(res.status).toBe(200);
		await res.body?.cancel();
	});

	it('counts the Builds building now, the Queued and the Failed in the last 24 hours across repos', async () => {
		const [app, api, web] = [repo(), repo(), repo()];
		built(app, '1', 60, 10);
		built(api, '2', 120, 10);
		// failed two days ago: not in the last 24 hours
		built(api, '3', 2 * DAY, 10);
		built(web, '4', 30, null);
		inASlot(web, '4');
		await open(
			[
				{ name: HOME, root: app },
				{ name: API, root: api },
				{ name: WEB, root: web }
			],
			queue({ id: '10', title: 'Waits', body: repoLine(API) }, { id: '11', title: 'Waits too' })
		);
		await vi.waitFor(async () => {
			expect(stat(await get(), 'queued')).toBe('2');
		}, READ_WAIT);
		const page = await get();
		expect(stat(page, 'building')).toBe('1');
		expect(stat(page, 'failed')).toBe('2');
		// a failure in the last day marks its count as one to look at
		expect(page).toContain('data-stat="failed" data-hot');
		expect(rows(page)).toHaveLength(6);
	});

	it('shows no failure in its count when none ended in the last 24 hours', async () => {
		const app = repo();
		built(app, '3', 3 * DAY, 10);
		await open([{ name: HOME, root: app }]);
		const page = await get();
		expect(stat(page, 'failed')).toBe('0');
		expect(page).not.toContain('data-stat="failed" data-hot');
		// an old failure still needs the person: its line stays washed until a new Build runs
		expect(stat(page, 'lookat')).toBe('1');
	});

	it('drops a Failed Feature of another repo once the Tracker every repo shares shows it closed', async () => {
		const [app, api] = [repo(), repo()];
		built(app, '1', 60, 10);
		built(api, '2', 60, 10);
		built(api, '3', 60, 10);
		const mine = new FakeTracker('ann', () => at);
		// #1 of the Home repo and #2 of api are closed; #3 of api is open but another person's, so on none of the lists
		mine.add({ id: '1', title: 'Closed 1', assignees: ['ann'], open: false });
		mine.add({ id: '2', title: 'Closed 2', assignees: ['ann'], open: false });
		mine.add({ id: '3', title: 'Not mine', assignees: ['bob'] });
		await open(
			[
				{ name: HOME, root: app },
				{ name: API, root: api }
			],
			{
				tracker: (candidates, ended) =>
					readUpcoming({ tracker: mine, person: 'ann' }, () => at, candidates, ended)
			}
		);
		await vi.waitFor(async () => {
			expect(rowOf(await get(), API, '2')).toBe('');
		}, READ_WAIT);
		const page = await get();
		expect(rowOf(page, HOME, '1')).toBe('');
		expect(rowOf(page, API, '3')).toContain('Failed');
		expect(rows(page)).toHaveLength(1);
		expect(stat(page, 'lookat')).toBe('1');
	});

	it('sums the spend of today across repos, and opens into each repo’s', async () => {
		const [app, api, web] = [repo(), repo(), repo()];
		spent(app, HOME, '1', 30, 1.5);
		spent(api, API, '2', 20, 2.25);
		spent(api, API, '3', 10, 0.25);
		// not today
		spent(api, API, '4', 3 * DAY, 9);
		await open([
			{ name: HOME, root: app },
			{ name: API, root: api },
			{ name: WEB, root: web }
		]);
		const page = await get();
		expect(page).toContain('<span>spent today</span> <b>$4.00</b> <small>across 3 repos</small>');
		const fold = /<details class="spend"[\s\S]*?<\/details>/.exec(page)?.[0] ?? '';
		expect(fold).toContain(
			`<li data-repo="${API}"><span class="clip" title="${API}">${API}</span> <b>$2.50</b></li>`
		);
		expect(fold).toContain(
			`<li data-repo="${HOME}"><span class="clip" title="${HOME}">${HOME}</span> <b>$1.50</b></li>`
		);
		expect(fold).toContain(
			`<li data-repo="${WEB}"><span class="clip" title="${WEB}">${WEB}</span> <b>$0.00</b></li>`
		);
		// the repo that spent most first
		expect(fold.indexOf(API)).toBeLessThan(fold.indexOf(HOME));
		expect(fold.indexOf(HOME)).toBeLessThan(fold.indexOf(WEB));
		// a native fold, which the page keeps open across a live swap, with a summary that takes focus back
		expect(page).toContain(
			'<details class="spend" data-key="fleet-spend"><summary data-fold="fleet-spend">'
		);
	});

	it('shows the health strip over the one repo when only the Home repo is known', async () => {
		const app = repo();
		built(app, '1', 60, null);
		inASlot(app, '1');
		ui = await startUi({
			root: app,
			port: 0,
			now: () => at,
			alive: () => true,
			every: () => () => {}
		});
		const page = await get();
		expect(stat(page, 'building')).toBe('1');
		expect(stat(page, 'queued')).toBe('0');
		expect(stat(page, 'failed')).toBe('0');
		// with one repo the spend is that repo's, so there is no fold to open
		expect(page).toContain(
			'<div class="stat" data-stat="spent"><span>spent today</span> <b>$0.00</b></div>'
		);
		expect(page).not.toContain('<details class="spend"');
	});

	it('reads the repos again for each drawing, so a repo a run fetched shows at once', async () => {
		const [app, api] = [repo(), repo()];
		built(api, '2', 90, 10);
		const known: RecordedRepo[] = [{ name: HOME, root: app }];
		ui = await startUi({
			root: app,
			port: 0,
			now: () => at,
			alive: () => true,
			every: () => () => {},
			repos: () => known
		});
		expect(rows(await get())).toHaveLength(0);
		known.push({ name: API, root: api });
		expect(rowOf(await get(), API, '2')).toContain('Failed');
	});

	it('writes a repo name, a folder and a title as text, never markup', async () => {
		const [app, api] = [repo(), repo()];
		const odd = 'contoso/Fabrikam/<b>';
		built(api, '2', 90, 10);
		mkdirSync(join(api, '.factory'), { recursive: true });
		await open([
			{ name: HOME, root: app },
			{ name: odd, root: api }
		]);
		const page = await get();
		expect(page).toContain('contoso/Fabrikam/&#60;b&#62;');
		expect(page).not.toContain('Fabrikam/<b>');
	});
});
