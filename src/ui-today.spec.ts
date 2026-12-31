// Today, the landing view of `nightjar ui`: Your move, Done since you left, Building, over a Code host stand-in.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runInStandIn } from './fakes/browser.js';
import { featureMarker } from './build.js';
import type { Pull } from './code-host.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTestMerges } from './fakes/test-merges.js';
import { factChip } from './ui-pull-facts.js';
import { statusFile } from './fakes/status.js';
import { FakeTracker } from './fakes/tracker.js';
import { causeOf, causeWords } from './cause.js';
import { escape } from './html.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { fileLoginPauses, loginPausePath, type PauseOwner } from './login-pause.js';
import { overageWords, pauseWords, warningWords } from './run.js';
import { fileLogbook } from './logbook.js';
import { readFactory } from './status-reader.js';
import { StatusFile } from './status.js';
import { readLogbook } from './logbook-reader.js';
import { logbookMain, renderPanels, startUi, type Ui } from './ui.js';
import { NO_LINKS, type Links } from './ui-links.js';
import { repoLine } from './repo-line.js';
import { statusNoteText } from './status-note.js';
import {
	pullsView,
	watchPulls,
	type CodeHostReader,
	type OpenFact,
	type PullsKnown,
	type PullsView
} from './ui-pulls.js';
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

async function look(
	h: CodeHostReader,
	onLists: readonly string[] = ['1', '2', '3', '4', '5'],
	when = at
): Promise<PullsKnown> {
	const watch = watchPulls({
		root,
		codeHost: () => Promise.resolve(h),
		onLists: () => new Set(onLists),
		changed: () => {},
		every: () => () => {},
		now: () => when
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

async function page(
	given?: CodeHostReader,
	t: FakeTracker = tracker(),
	onLists?: readonly string[],
	links: Links = NO_LINKS
): Promise<string> {
	const known = await look(given ?? (await host()), onLists);
	const lists = await read(t);
	const view = readFactory(root, { now: () => at, alive: () => true });
	return renderPanels(root, view, links, lists, false, undefined, pullsView(root, known, at), {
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
// Your move's rows, by Cause in the order they are listed: each Cause's key, its label and how many rows it has, and the Features in those rows. Rows are grouped into families on the page; a run of rows of one Cause reads here as one group.
const groupsOf = (part: string) => {
	const rows = [...part.matchAll(/<article class="yrow" data-id="([^"]+)" data-cause="(\w+)"/g)];
	const groups: { cause: string; heading: [string, string]; ids: string[] }[] = [];
	for (const [, id = '', cause = ''] of rows) {
		const last = groups.at(-1);
		if (last?.cause === cause) {
			last.ids.push(id);
			last.heading[1] = String(last.ids.length);
		} else groups.push({ cause, heading: [causeWords(causeOf(cause)).label, '1'], ids: [id] });
	}
	return groups;
};
// Your move's families: each family's key, its name and count, and the Causes of its rows
const familiesOf = (part: string) =>
	[
		...part.matchAll(
			/<div class="cfam" data-family="(\w+)"[^>]*><h3[^>]*>([^]*?)<\/h3>([^]*?)<\/div><\/div>/g
		)
	].map((m) => ({
		family: m[1],
		heading: /^(.+) (\d+)$/.exec((m[2] ?? '').replace(/<[^>]+>/g, ''))?.slice(1),
		causes: [...(m[3] ?? '').matchAll(/data-cause="(\w+)"/g)].map((c) => c[1])
	}));

describe('Today', () => {
	it('opens on three bands in the order a person comes back to them: Your move, Building, Done', async () => {
		const html = await page();
		const bands = [...todayOf(html).matchAll(/<section class="band" data-band="(\w+)"/g)];
		expect(bands.map((m) => m[1])).toEqual(['yours', 'running', 'done']);
		// it comes before the other views, and no other view repeats its first band as a line of its own
		expect(html.indexOf('<div class="today">')).toBeLessThan(html.indexOf('<div class="board">'));
		expect(html).not.toContain('id="yours"');
		expect(STYLE).not.toContain('#yours');
		// nothing builds: Building's sentence says so, and its head shows no 0 pill
		expect(bandOf(html, 'running')).toContain('<h2 id="band-running">Building</h2></div>');
	});

	it('puts in Your move what waits on the person, and a pull request that asks more of them than a review', async () => {
		const html = await page();
		const yours = bandOf(html, 'yours');
		expect(yours).toContain('<h2 id="band-yours">Your move</h2><i class="tally">2</i>');
		// the draft with a conflict asks the person; the plain draft only waits for review, so it is in Done alone. The conflict has a Cause of its own; the needs info Feature nothing recorded a Cause for is unknown, and last.
		expect(groupsOf(yours)).toEqual([
			{ cause: 'conflict', heading: ['Merge conflict', '1'], ids: ['2'] },
			{ cause: 'unknown', heading: ['Cause unknown', '1'], ids: ['4'] }
		]);
		// the run header and the tab's title count the same two, so every count of the person's move agrees
		expect(html).toMatch(/your move<\/span> <b data-moves="2">2<\/b>/);
	});

	it('says in the run header what its your move count is made of where it differs from Waiting on you’s: 2 waiting and 1 pull request make 3', async () => {
		// #4 and #6 carry needs info (2 in Waiting on you); #2's draft has a conflict
		const t = tracker();
		t.add({ id: '6', title: 'Digest', assignees: ['ann'], signals: ['needsInfo'] });
		const html = await page(undefined, t, ['1', '2', '3', '4', '5', '6']);
		const top = html.split('<!--main-->')[0] ?? '';
		expect(top).toMatch(/your move<\/span> <b data-moves="3">3<\/b>/);
		// the Waiting on you Mat says 2
		expect(html).toContain('<h2>Waiting on you</h2><i class="tally">2</i>');
		// in words, in its title and for a screen reader
		expect(top).toContain(
			'<span class="mix" data-mix><span aria-hidden="true">·</span><span class="sr">, made of</span> 2 waiting, 1 pull request</span>'
		);
		expect(top).toContain('title="Your move 3: 2 waiting, 1 pull request"');
		// Today's first band counts the same three
		expect(bandOf(html, 'yours')).toContain(
			'<h2 id="band-yours">Your move</h2><i class="tally">3</i>'
		);
	});

	it('links from the run header to Building, with how many build now, for Today to show in place of the count', async () => {
		const html = await page();
		expect(html.split('<!--main-->')[0]).toContain(
			'<div class="stat building-now"><a class="open" href="#today-building" data-to="today-building">building now</a> <b>0</b></div>'
		);
		expect(html).toContain('id="today-building" tabindex="-1"');
	});

	it('shows on a Your move row its Feature’s Last Build after its title, linked to that Build in its Logbook', async () => {
		// #4, which carries needs info, was handed back by its one Build
		fileLogbook(root).write({
			at: hoursAgo(2),
			feature: '4',
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/4',
			base: 'main',
			workflow: null
		});
		fileLogbook(root).write({
			at: hoursAgo(1),
			feature: '4',
			kind: 'handed',
			to: 'needsInfo',
			why: 'which export format?'
		});
		const yours = bandOf(await page(), 'yours');
		const row = yours.split('<article class="yrow" data-id="4"')[1]?.split('</article>')[0] ?? '';
		expect(row).toMatch(
			/<p class="who">[^]*?<span class="lastbuild"><span class="sr">Last Build: <\/span><a class="lb" href="\/features\/4[^"#]*#build-1" title="Open the Logbook at the 1st Build"><i class="bmark" data-bstate="handedBack" aria-hidden="true"><\/i>Handed back<\/a><\/span><\/p>/
		);
	});

	it('names the Cause the Logbook recorded for a waiting Feature whose Status note says none, as the Fleet does', async () => {
		const book = fileLogbook(root);
		book.write({
			at: hoursAgo(2),
			feature: '4',
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/4-x',
			base: 'main',
			workflow: null
		});
		book.write({
			at: hoursAgo(1),
			feature: '4',
			kind: 'handed',
			to: 'needsInfo',
			why: 'Which currency do invoices use?',
			cause: 'question'
		});
		const yours = bandOf(await page(), 'yours');
		expect(groupsOf(yours).find((g) => g.ids.includes('4'))?.cause).toBe('question');
		expect(yours).toContain('<article class="yrow" data-id="4" data-cause="question"');
	});

	describe('Your move, grouped by Cause family', () => {
		const GITHUB: Links = {
			...NO_LINKS,
			tracker: 'GitHub',
			issue: (id) => `https://github.com/o/app/issues/${id}`
		};
		const RED = {
			pending: false,
			failed: [{ check: 'CI / test', job: 'test', step: 'run', logTail: 'expected 200, got 500' }]
		};
		const GREEN = { pending: false, failed: [] };

		it('heads each family with its icon, name and count, and leads each row with its Cause’s icon and label', async () => {
			const html = await page();
			const yours = bandOf(html, 'yours');
			expect(yours).toContain(
				'<div class="cfam" data-family="code" role="group" aria-labelledby="family-code"><h3 id="family-code"><i class="fico" aria-hidden="true"></i>Fix the code <i class="tally">1</i></h3>'
			);
			expect(yours).toMatch(
				/<article class="yrow" data-id="2" data-cause="conflict"[^>]*><i class="cico" aria-hidden="true"><\/i><p class="who">[^]*?<p class="move"><b class="clabel">Merge conflict<\/b> <span class="cdo">[^<]+<\/span><\/p>/
			);
			// a Cause unknown row says no label, as its family's head is that label
			expect(yours).toContain(
				'<h3 id="family-unknown"><i class="fico" aria-hidden="true"></i>Cause unknown <i class="tally">1</i></h3>'
			);
			expect(yours).not.toContain('<b class="clabel">Cause unknown</b>');
		});

		it('groups the Causes into families, each with its name and count, every row keeping its own label', async () => {
			const t = tracker();
			t.add({ id: '7', title: 'Imports', assignees: ['ann'], signals: ['needsInfo'] })
				.add({ id: '8', title: 'Webhooks', assignees: ['ann'], signals: ['needsInfo'] })
				.add({ id: '9', title: 'Billing', assignees: ['ann'], signals: ['human'] });
			const s = status();
			for (const feature of ['7', '8'])
				s.happened({ kind: 'needs-info', feature, ticket: null, why: 'asks', cause: 'question' });
			s.happened({
				kind: 'needs-info',
				feature: '9',
				ticket: null,
				why: 'key',
				cause: 'secretFound'
			});
			const html = await page(undefined, t, ['1', '2', '3', '4', '5', '7', '8', '9']);
			const yours = bandOf(html, 'yours');
			expect(familiesOf(yours)).toEqual([
				{ family: 'held', heading: ['Held for safety', '1'], causes: ['secretFound'] },
				{ family: 'decide', heading: ['Answer or decide', '2'], causes: ['question', 'question'] },
				{ family: 'code', heading: ['Fix the code', '1'], causes: ['conflict'] },
				{ family: 'unknown', heading: ['Cause unknown', '1'], causes: ['unknown'] }
			]);
			// the label and the move the two share are said once, over them, and each row says its own reason
			expect(yours).not.toContain('<b class="clabel">Question to answer</b>');
			expect(
				yours.match(/Answer the questions on the Tracker, then give the Go again\.<\/span>/g)
			).toHaveLength(1);
			expect(yours).toContain(
				'<p class="cshared"><span><b>Question to answer</b> Answer the questions on the Tracker, then give the Go again.</span></p>'
			);
			expect(yours.match(/<span class="cwhy">asks<\/span><\/p>/g)).toHaveLength(2);
		});

		it('shows the rows of each Cause present together, with its label and count, in the order of the families and unknown last', async () => {
			const t = tracker();
			t.add({ id: '6', title: 'Billing', assignees: ['ann'], signals: ['human'] })
				.add({ id: '7', title: 'Imports', assignees: ['ann'], signals: ['needsInfo'] })
				.add({ id: '8', title: 'Webhooks', assignees: ['ann'], signals: ['needsInfo'] });
			const s = status();
			s.happened({
				kind: 'needs-info',
				feature: '8',
				ticket: null,
				why: 'asks',
				cause: 'question'
			});
			s.happened({
				kind: 'needs-info',
				feature: '7',
				ticket: null,
				why: 'asks',
				cause: 'question'
			});
			s.happened({
				kind: 'needs-info',
				feature: '6',
				ticket: null,
				why: 'reach',
				cause: 'outOfReach'
			});
			const html = await page(undefined, t, ['1', '2', '3', '4', '5', '6', '7', '8']);
			const yours = bandOf(html, 'yours');
			expect(groupsOf(yours).map((g) => [g.cause, g.heading, [...g.ids].sort()])).toEqual([
				['question', ['Question to answer', '2'], ['7', '8']],
				['outOfReach', ['Out of reach', '1'], ['6']],
				['conflict', ['Merge conflict', '1'], ['2']],
				['unknown', ['Cause unknown', '1'], ['4']]
			]);
			// the band's count is every row, as the run header's is
			expect(yours).toContain('<h2 id="band-yours">Your move</h2><i class="tally">5</i>');
			expect(html).toMatch(/your move<\/span> <b data-moves="5">5<\/b>/);
		});

		it('says in a row the Feature, its Cause’s label and move, then why it stopped, and the card’s action, and its title opens the drawer holding the whole reason and the Next step', async () => {
			status().happened({
				kind: 'needs-info',
				feature: '4',
				ticket: null,
				why: 'the Preflight has questions\nsecond line of a long reason',
				next: ['Answer them.', 'Give the Go again.'],
				cause: 'question'
			});
			const html = await page(undefined, tracker(), undefined, GITHUB);
			const row =
				bandOf(html, 'yours')
					.split('<article class="yrow" data-id="4" ')[1]
					?.split('</article>')[0] ?? '';
			expect(row).toContain('>#4</a></b>');
			expect(row).toContain('<button type="button" class="open" data-feature="4"');
			expect(row).toContain('>Audit log</button>');
			expect(row).toContain(
				'<p class="move"><b class="clabel">Question to answer</b> <span class="cdo">Answer the questions on the Tracker, then give the Go again.</span> <span class="cwhy">the Preflight has questions</span></p>'
			);
			expect(row).toContain(
				'<div class="act"><a class="act ext" href="https://github.com/o/app/issues/4"'
			);
			expect(row).toContain('>Answer</a>');
			// what the card used to say is not in the row, but a click away
			expect(row).not.toContain('second line of a long reason');
			const drawer = html.split('<div data-drawer="4">')[1]?.split('<div data-drawer=')[0] ?? '';
			expect(drawer).toContain('second line of a long reason');
			expect(drawer).toContain('Give the Go again.');
		});

		it('puts a pull request in the group of its Code host facts: a conflict, else red Pull checks, else a request for changes', async () => {
			const t = new FakeTracker('ann', () => at);
			for (const id of ['11', '12', '13', '14'])
				t.add({ id, title: `Feature ${id}`, assignees: ['ann'] });
			const h = new FakeCodeHost();
			// all three facts: the conflict says it
			const all = await drafted(h, '11', 6);
			h.setConflict(all, 'yes');
			h.setChecks(all, RED);
			h.requestChanges(all, { author: 'bob', trusted: true });
			// red checks and a request for changes: the checks say it
			const red = await drafted(h, '12', 5);
			h.setChecks(red, RED);
			h.requestChanges(red, { author: 'bob', trusted: true });
			const asked = await drafted(h, '13', 4);
			h.setChecks(asked, GREEN);
			h.requestChanges(asked, { author: 'bob', trusted: true });
			// nothing asks of the person but a review
			const plain = await drafted(h, '14', 3);
			h.setChecks(plain, GREEN);
			const html = await page(h, t, ['11', '12', '13', '14'], GITHUB);
			const yours = bandOf(html, 'yours');
			// a request for changes is the person's to answer or decide; red Pull checks and a conflict are code to fix
			expect(groupsOf(yours).map((g) => [g.cause, g.heading, g.ids])).toEqual([
				['changes', ['Changes requested', '1'], ['13']],
				['pullChecks', ['Pull checks red', '1'], ['12']],
				['conflict', ['Merge conflict', '1'], ['11']]
			]);
			expect(yours).toContain('>Open pull request</a>');
			expect(yours).not.toContain('data-id="14"');
			// each one's drawer says the row's move, with its action, and never to merge what cannot merge yet
			for (const [id, move, said, go] of [
				[
					'11',
					'Resolve the conflict on the branch, then give the Go again.',
					'Resolve the conflict on the branch',
					true
				],
				[
					'12',
					'Fix the failing Pull checks on the pull request.',
					'Fix the failing Pull checks on the pull request',
					false
				],
				[
					'13',
					'Answer the request for changes on the pull request, or give the Go to have Nightjar try again.',
					'Answer the request for changes on the pull request',
					true
				]
			] as const) {
				const drawer =
					html.split(`<div data-drawer="${id}">`)[1]?.split('<div data-drawer=')[0] ?? '';
				expect(yours, id).toContain(move);
				expect(drawer, id).toContain(said);
				expect(drawer, id).not.toContain('then merge it');
				expect(drawer.includes(`aria-label="Give the Go on GitHub: #${id}"`), id).toBe(go);
				expect(drawer, id).toContain('>Open pull request</a>');
			}
		});

		it('keeps a Feature handed back with an open pull request in Your move, in its hand-back Cause’s group, with the pull request as its action, and its drawer says the hand-back’s move', async () => {
			const t = new FakeTracker('ann', () => at);
			t.add({ id: '15', title: 'Sidebar', assignees: ['ann'], signals: ['human'] });
			const h = new FakeCodeHost();
			const pull = await drafted(h, '15', 2);
			// red checks would put a plain pull request under Pull checks red: the hand-back says why it waits
			h.setChecks(pull, RED);
			status().happened({
				kind: 'needs-info',
				feature: '15',
				ticket: null,
				why: 'its Review left 1 issue for a person to settle',
				next: ['Settle the issue on the pull request.'],
				cause: 'review'
			});
			const html = await page(h, t, ['15'], GITHUB);
			const yours = bandOf(html, 'yours');
			expect(groupsOf(yours)).toEqual([
				{ cause: 'review', heading: ['Review not satisfied', '1'], ids: ['15'] }
			]);
			const row = yours.split('<article class="yrow" data-id="15" ')[1] ?? '';
			expect(row.indexOf('>Open pull request</a>')).toBeGreaterThan(-1);
			// a Review not satisfied is settled on the pull request: nothing to answer on the Tracker
			expect(row.split('</article>')[0]).not.toContain('>Answer</a>');
			expect(html).toMatch(/your move<\/span> <b data-moves="1">1<\/b>/);
			const drawer = html.split('<div data-drawer="15">')[1]?.split('<div data-drawer=')[0] ?? '';
			expect(drawer).not.toContain('Review the pull request, then merge it.');
			expect(drawer).toContain('its Review left 1 issue for a person to settle');
			expect(drawer).toContain('Settle the issue on the pull request.');
			expect(drawer).toContain('>Open pull request</a>');
		});

		it('gives each row the action where its Cause’s move is made, and leaves Answer to a question', async () => {
			const t = new FakeTracker('ann', () => at);
			const causes = {
				'21': 'question',
				'22': 'outOfReach',
				'23': 'check',
				'24': 'machine',
				'25': 'passing',
				'27': 'contract'
			} as const;
			for (const id of Object.keys(causes))
				t.add({ id, title: `Feature ${id}`, assignees: ['ann'], signals: ['needsInfo'] });
			// one handed back before Causes were recorded
			t.add({ id: '26', title: 'Feature 26', assignees: ['ann'], signals: ['needsInfo'] });
			const s = status();
			for (const [feature, cause] of Object.entries(causes))
				s.happened({ kind: 'needs-info', feature, ticket: null, why: 'stopped', cause });
			const html = await page(new FakeCodeHost(), t, [...Object.keys(causes), '26'], GITHUB);
			const yours = bandOf(html, 'yours');
			// each button's words, in order
			const actsOf = (id: string) =>
				[
					...(
						yours.split(`<article class="yrow" data-id="${id}" `)[1]?.split('</article>')[0] ?? ''
					).matchAll(/<(?:a|button)[^>]* class="act[^"]*"[^>]*>([^<]+)<\/(?:a|button)>/g)
				].map((m) => m[1]);
			// the row says to give the Go after the answer, so it gives both
			expect(actsOf('21')).toEqual(['Answer', 'Give the Go on GitHub']);
			expect(actsOf('22')).toEqual(['Open on GitHub', 'Give the Go on GitHub']);
			// no draft to open: the reason first, then the Go, as something is to be fixed before it
			expect(actsOf('23')).toEqual(['See why', 'Give the Go on GitHub']);
			expect(actsOf('24')).toEqual(['See why', 'Give the Go on GitHub']);
			// a Passing fault leaves nothing to fix: the Go alone
			expect(actsOf('25')).toEqual(['Give the Go on GitHub']);
			// a Ticket that fails the contract is fixed on the Tracker, in its body, under the label Ticket to fix
			expect(actsOf('27')).toEqual(['Open on GitHub', 'Give the Go on GitHub']);
			expect(yours).toMatch(
				/<article class="yrow" data-id="27" data-cause="contract"[^>]*>[^]*?<b class="clabel">Ticket to fix<\/b>/
			);
			// a Cause nothing recorded keeps Answer for the Signal that asks; its title opens the drawer, so no button repeats it
			expect(actsOf('26')).toEqual(['Answer']);
			expect(yours).not.toContain('Open the Feature');
			// the drawer leads with the Cause's move and gives the same action, but no button to open itself
			const drawer = html.split('<div data-drawer="24">')[1]?.split('<div data-drawer=')[0] ?? '';
			expect(drawer).toContain(
				'Fix what failed on the machine that ran Nightjar (its setup, git, signing or the sandbox).'
			);
			expect(drawer).toContain('>Give the Go on GitHub</a>');
			expect(drawer).not.toContain('>Answer</a>');
			const unknown = html.split('<div data-drawer="26">')[1]?.split('<div data-drawer=')[0] ?? '';
			expect(unknown).toContain('>Answer</a>');
			expect(unknown).not.toContain('>Open the Feature<');
		});

		it('names no pull request on a row that has none, and still gives it a first control', async () => {
			const t = new FakeTracker('ann', () => at);
			const causes = { '31': 'review', '32': 'note', '33': 'tripwire' } as const;
			const s = status();
			for (const [id, cause] of Object.entries(causes)) {
				t.add({ id, title: `Feature ${id}`, assignees: ['ann'], signals: ['human'] });
				s.happened({ kind: 'needs-info', feature: id, ticket: null, why: 'stopped', cause });
			}
			const yours = bandOf(await page(new FakeCodeHost(), t, Object.keys(causes), GITHUB), 'yours');
			for (const id of Object.keys(causes)) {
				const row =
					yours.split(`<article class="yrow" data-id="${id}" `)[1]?.split('</article>')[0] ?? '';
				expect(row, id).not.toContain('pull request');
			}
			const lead = (id: string, words: string) =>
				expect(yours, id).toContain(`aria-label="${words} of #${id}">${words}</button>`);
			// the button says what the drawer shows
			lead('31', 'See the Review');
			lead('32', 'Read the note');
			lead('33', 'See the Tripwires');
			const review = yours.split('<article class="yrow" data-id="31" ')[1]?.split('</article>')[0];
			expect(review).toContain('Give the Go on GitHub');
		});

		it('is ready for the Go where a Session can fix all a Review left, after the conflict that is the person’s', async () => {
			const t = new FakeTracker('ann', () => at);
			const s = status();
			const host = new FakeCodeHost();
			const left = (feature: string, fix: 'agent' | 'person') => {
				t.add({ id: feature, title: `F ${feature}`, assignees: ['ann'], signals: ['human'] });
				s.happened({
					kind: 'needs-info',
					feature,
					ticket: null,
					why: 'its Review still asks for changes',
					cause: 'review',
					open: [{ text: 'no test', fix, axis: 'spec' }]
				});
			};
			left('31', 'agent');
			left('32', 'person');
			left('33', 'agent');
			host.setConflict(await drafted(host, '33', 2), 'yes');
			const rowsOf = async () => {
				const yours = bandOf(await page(host, t, ['31', '32', '33'], GITHUB), 'yours');
				return (id: string) =>
					yours.split(`<article class="yrow" data-id="${id}" `)[1]?.split('</article>')[0] ?? '';
			};
			const row = await rowsOf();
			// the Go is all that is left, so its button is the filled one and nothing leads it
			expect(row('31')).toContain('Ready for the Go: a Session can fix what the Review left open.');
			expect(row('31')).toMatch(/<a class="act ext go" data-alone [^>]*>Give the Go on GitHub</);
			expect(row('31')).not.toContain('See the Review');
			// one the person settles keeps its move
			expect(row('32')).toContain('Settle what the Review left open');
			expect(row('32')).not.toContain('data-alone');
			expect(row('33')).toContain('Resolve the conflict with the base branch, then give the Go');
			expect(row('33')).toContain('Give the Go on GitHub');
			expect(row('33')).not.toContain('data-alone');
			// a conflict that a Conflict fix takes is not the person's
			writeFileSync(
				join(root, 'factory.json'),
				JSON.stringify({
					tracker: { type: 'github', repo: 'o/app' },
					codeHost: { type: 'github', repo: 'o/app' },
					check: 'npm test',
					allowedCommands: ['npm test'],
					conflicts: { enabled: true }
				})
			);
			// with no hand-back on record in the Logbook the pass leaves it alone, so it stays the person's
			const unrecorded = await rowsOf();
			expect(unrecorded('33')).toContain('Resolve the conflict with the base branch');
			expect(unrecorded('33')).not.toContain('data-alone');
			fileLogbook(root).write({
				at: at.toISOString(),
				feature: '33',
				kind: 'handed',
				to: 'human',
				why: 'its Review still asks for changes',
				cause: 'review'
			});
			const taken = await rowsOf();
			expect(taken('33')).toContain('Ready for the Go:');
			expect(taken('33')).toContain('data-alone');
		});

		it('cuts a long recorded reason after a whole word, and never inside a name set as code', async () => {
			const t = new FakeTracker('ann', () => at);
			t.add({ id: '34', title: 'Keys', assignees: ['ann'], signals: ['human'] });
			const why = `the check failed on this branch, as the build could not read what it needs from the file \`src/${'long'.repeat(20)}.ts\``;
			status().happened({
				kind: 'needs-info',
				feature: '34',
				ticket: null,
				why,
				cause: 'check'
			});
			const yours = bandOf(await page(new FakeCodeHost(), t, ['34'], GITHUB), 'yours');
			expect(yours).toContain('what it needs from the file…</span>');
		});

		it('names the file or the place a hold for safety is about, uncut, and leaves out a Preflight’s repeated lead', async () => {
			const t = new FakeTracker('ann', () => at);
			const s = status();
			const place = `src/${'deep/'.repeat(20)}client.ts:12`;
			const back = [
				{
					feature: '35',
					cause: 'secretFound',
					why: `Nightjar could not push \`factory/35-keys\`: the Code host's push protection found a secret in \`${place}\`.`
				},
				{
					feature: '36',
					cause: 'tripwire',
					why: '1 Tripwire holds it for a person',
					steps: [{ cause: 'tripwire', tripwires: [{ file: 'package.json', content: 'abc' }] }]
				},
				{
					feature: '37',
					cause: 'question',
					why: 'Preflight: questions. Nightjar built nothing, as the Feature leaves these open.'
				}
			] as const;
			for (const b of back) {
				t.add({
					id: b.feature,
					title: `Feature ${b.feature}`,
					assignees: ['ann'],
					signals: ['human']
				});
				s.happened({ kind: 'needs-info', ticket: null, ...b });
			}
			const ids = back.map((b) => b.feature);
			const yours = bandOf(await page(new FakeCodeHost(), t, ids, GITHUB), 'yours');
			expect(yours).toContain(`found a secret in <code>${place}</code>.</span>`);
			expect(yours).not.toContain('factory/35-keys');
			expect(yours).toContain('It changes <code>package.json</code>, which a Tripwire guards.');
			expect(yours).toContain(
				'<span class="cwhy">Nightjar built nothing, as the Feature leaves questions open.</span>'
			);
		});

		it('says a Cause unknown row’s recorded reason in place of a move that points at the drawer', async () => {
			const t = new FakeTracker('ann', () => at);
			t.add({ id: '27', title: 'Locales', assignees: ['ann'], signals: ['needsInfo'] });
			status().happened({
				kind: 'needs-info',
				feature: '27',
				ticket: null,
				why: 'Ticket #9 asks which locale comes first\nthe rest of the log'
			});
			const html = await page(new FakeCodeHost(), t, ['27'], GITHUB);
			const yours = bandOf(html, 'yours');
			expect(groupsOf(yours).map((g) => g.cause)).toEqual(['unknown']);
			expect(yours).toContain('<p class="move">Ticket #9 asks which locale comes first</p>');
			expect(yours).not.toContain('Read the reason and the Next step');
		});

		it('puts a pull request handed back with no Cause recorded in the group of its Code host facts', async () => {
			const t = new FakeTracker('ann', () => at);
			t.add({ id: '28', title: 'Search', assignees: ['ann'], signals: ['needsInfo'] });
			const h = new FakeCodeHost();
			const pull = await drafted(h, '28', 2);
			h.setConflict(pull, 'yes');
			status().happened({ kind: 'needs-info', feature: '28', ticket: null, why: 'stuck' });
			const html = await page(h, t, ['28'], GITHUB);
			const yours = bandOf(html, 'yours');
			expect(groupsOf(yours).map((g) => [g.cause, g.ids])).toEqual([['conflict', ['28']]]);
			// a Merge conflict's move ends with the Go, and its pull request is linked
			const row = yours.split('<article class="yrow" data-id="28" ')[1] ?? '';
			expect(row.indexOf('>Open pull request</a>')).toBeGreaterThan(-1);
			expect(row.indexOf('>Open pull request</a>')).toBeLessThan(
				row.indexOf('>Give the Go on GitHub</a>')
			);
		});

		it('keeps the band’s “Nothing needs you” state and its count when no row is left', async () => {
			const t = new FakeTracker('ann', () => at);
			t.add({ id: '1', title: 'Reports', assignees: ['ann'] });
			const html = await page(new FakeCodeHost(), t);
			const yours = bandOf(html, 'yours');
			expect(yours).toContain('<p class="empty">Nothing needs you.</p>');
			expect(yours).not.toContain('class="cgroup"');
			expect(yours).toContain('<h2 id="band-yours">Your move</h2><i class="tally">0</i>');
		});

		it('names, under Not building, each item with the Go that a run will not build, as doctor does, each linked to its item on the Tracker', async () => {
			const t = new FakeTracker('ann', () => at);
			t.add({ id: '10', title: 'Child of 9' })
				.add({ id: '9', title: 'Export', signals: ['go'], children: ['10'] })
				.add({ id: '11', title: 'Dashboards', assignees: ['bob'], signals: ['go'] })
				.add({ id: '12', title: 'Mine', assignees: ['ann'], signals: ['go'] });
			const html = await page(new FakeCodeHost(), t, [], GITHUB);
			const yours = bandOf(html, 'yours');
			expect(yours).toContain('Not building <i class="tally">2</i>');
			expect(yours).toContain('<article class="yrow" data-not-building="9">');
			// a family and an action of its own, so it does not read as Answer or decide
			expect(yours).toContain('<div class="cfam" data-family="unbuilt"');
			expect(yours).toMatch(
				/<a class="act ext" href="https:\/\/github\.com\/o\/app\/issues\/9"[^>]*>Open on GitHub<\/a>/
			);
			expect(yours).toContain('carries the Go but is assigned to nobody; assign it to yourself');
			expect(yours).toContain('carries the Go but is assigned to @bob; a run of theirs builds it');
			// #12 is the person's own and builds, so it is not listed
			expect(yours).not.toContain('data-not-building="12"');
			expect(yours).not.toContain('Nothing needs you');
			// each waits on the person too, so the band's count is the sum of the groups under it
			expect(yours).toContain('<h2 id="band-yours">Your move</h2><i class="tally">2</i>');
		});

		it('says nothing of Not building when every item with the Go builds', async () => {
			const t = new FakeTracker('ann', () => at);
			t.add({ id: '12', title: 'Mine', assignees: ['ann'], signals: ['go'] });
			const yours = bandOf(await page(new FakeCodeHost(), t, [], GITHUB), 'yours');
			expect(yours).not.toContain('Not building');
		});

		it('keeps the band in its amber while it holds a row', () => {
			expect(STYLE).toContain('.band[data-band="yours"]:has(.yrow) {');
		});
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

	it('shows a Feature in one band only: a pull request in Your move has no card in Done, which counts only its rows', async () => {
		const html = await page();
		expect(ids(bandOf(html, 'yours'))).toContain('2');
		const done = bandOf(html, 'done');
		expect(done).not.toContain('data-id="2"');
		// Done's own line names it by its id, linked to its row in Your move, and the page script shows it when it sits inside the window
		expect(done).toContain(
			`<p class="meta said" data-done-yours hidden><span data-yours-sep hidden>, </span><a class="open" href="#yrow-2" data-to="yrow-2" title="Feature #2: Alerts" data-at="${hoursAgo(3)}" data-done="opened" data-yours hidden>#2</a> <span data-yours-verb>is</span> in Your move</p>`
		);
		expect(done).toContain('<i class="tally" data-done-count>2</i>');
		// the link lands on the row it names
		expect(bandOf(html, 'yours')).toContain(
			'<article class="yrow" data-id="2" data-cause="conflict" id="yrow-2" tabindex="-1">'
		);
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
		// when it next looks is the run header's to say, in whole minutes
		expect(idle).toContain('Nothing is being built.</p>');
		expect(idle).not.toContain('data-until');
		expect(await page()).toMatch(/next poll in <time data-until="[^"]+" data-whole>/);

		// a Pause is the banner's to say, above Your move; Running does not repeat it
		status().doing({ kind: 'paused', why: 'the day is over $8.00', until: hoursAgo(-3) });
		const paused = bandOf(await page(), 'running');
		expect(paused).not.toContain('Paused');
		expect(paused).not.toContain('the day is over');
		expect(paused).toContain('Nothing is being built.');
	});

	describe('a Feature Nightjar retries after a passing fault', () => {
		const minutesOn = (m: number) => new Date(at.getTime() + m * 60_000).toISOString();
		// #5 has the Go back on, as the run puts it after a passing fault, and its Logbook holds the retry
		const retrying = (attempt: number, why: string, until: string) =>
			fileLogbook(root).write({
				at: at.toISOString(),
				feature: '5',
				kind: 'retry',
				why,
				attempt,
				of: 3,
				until
			});

		it('shows in Running beside the Queue with its Cause, the fault, the try that comes and a countdown, and not in Your move', async () => {
			retrying(
				1,
				'gh could not read issue #5: Get "https://api.github.com/repos/o/app/issues/5": dial tcp 4.225.11.201:443: connect: network is unreachable\nmore',
				minutesOn(5)
			);
			const html = await page();
			const running = bandOf(html, 'running');
			expect(running).toMatch(
				/<p class="queue retry" data-retry="5">.*Saved filters.*: Passing fault: gh could not read issue #5: no connection to api\.github\.com; next try 2 of 3 in <time data-until="[^"]+"><\/time>/
			);
			expect(running).toContain(`data-until="${minutesOn(5)}"`);
			expect(running).not.toContain('more');
			expect(ids(bandOf(html, 'yours'))).not.toContain('5');
			// it is still in the Queue, though it is no one the run takes next
			expect(running).toMatch(/1 Feature in the Queue<\/span>/);
		});

		it('shows in the Board’s Queue with the same line, and not in Waiting on you', async () => {
			retrying(2, 'connect ECONNRESET', minutesOn(15));
			const html = await page();
			const board = html.split('<div class="board">')[1] ?? '';
			const queue = board.split('data-state="queue"')[1]?.split('data-state="building"')[0] ?? '';
			expect(queue).toMatch(
				/Saved filters.*Passing fault: connect ECONNRESET; next try 3 of 3 in <time data-until=/s
			);
			expect(queue).not.toContain('in line');
			expect(queue).not.toContain('last build failed');
			expect(board.split('data-state="waiting"')[1]?.split('data-state="pull"')[0]).not.toContain(
				'Saved filters'
			);
		});

		it('shows nothing once the next try has come', async () => {
			retrying(1, 'connect ECONNRESET', minutesOn(-1));
			const html = await page();
			expect(html).not.toContain('data-retry');
			expect(html).not.toContain('Passing fault');
		});

		it('puts a Feature whose tries ran out in Your move under Passing fault, with no retry shown', async () => {
			const t = tracker();
			t.add({ id: '6', title: 'Billing', assignees: ['ann'], signals: ['needsInfo'] });
			status().happened({
				kind: 'needs-info',
				feature: '6',
				ticket: null,
				why: 'read ECONNRESET',
				cause: 'passing'
			});
			const html = await page(undefined, t, ['1', '2', '3', '4', '5', '6']);
			expect(groupsOf(bandOf(html, 'yours')).find((g) => g.cause === 'passing')).toMatchObject({
				heading: ['Passing fault', '1'],
				ids: ['6']
			});
			expect(html).not.toContain('data-retry');
		});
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

		it('gives one time to go on when the Daily limit is reached too: the later of the two', async () => {
			const spend = () => {
				const file = new StatusFile({
					path: join(root, '.factory', 'status.json'),
					spend: { ...fileSpend(ledgerPath(root)), today: () => 9 },
					now: () => at,
					pid: 42,
					dailyUsd: 8
				});
				return file;
			};
			// a reset later today frees nothing before tomorrow
			pause(spend());
			const today = await page();
			expect(today).toContain('so no new build starts before tomorrow.</b>');
			// one notice, the limit that holds longest first
			expect(notices(today)).toEqual([]);
			expect(today).toMatch(
				/the run then goes on by itself\. Claude&#39;s five-hour usage limit is reached too, until \d\d:\d\d\. .*its work is kept\./
			);
			expect(todayOf(today)).not.toContain('the run goes on then');
			// one two days on outlasts it, so the header does not promise tomorrow
			const reset = new Date(at.getTime() + 48 * 60 * 60_000).toISOString();
			const weekly = { ...usage, window: 'weekly', reset } as const;
			spend().doing({ kind: 'paused', why: pauseWords(weekly, at), until: reset, ...weekly });
			const later = await page();
			expect(later).not.toContain('before tomorrow');
			expect(todayOf(later)).toContain('the run goes on then');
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

		it('names the fault of settings that do not load, with the way to them, for as long as it lasts', async () => {
			const file = status();
			const settingsFault =
				'/home/ann/.config/nightjar/config.json: dailyUsd: a dollar amount above 0';
			file.doing({ kind: 'idle', nextPollAt: hoursAgo(-0.05) });
			file.settingsRead({ dailyUsd: 8, settingsFault });
			const html = await page();
			expect(notices(html)).toEqual(['warning']);
			const today = todayOf(html);
			expect(today).toContain('<b>Settings not loaded.</b>');
			expect(today).toContain(escape(settingsFault));
			expect(today).toContain('<a href="/settings">Open Settings</a>');
			file.settingsRead({ dailyUsd: 8 });
			expect(notices(await page())).toEqual([]);
		});

		const pausedOn = (limit: 'daily' | 'usage' | 'reserve') =>
			status().doing({
				kind: 'paused',
				why: 'said when it paused',
				until: usage.reset,
				limit,
				window: limit === 'daily' ? null : 'weekly',
				fill: null,
				reset: usage.reset,
				work: null
			});
		const bannerOf = (html: string) =>
			/<section class="notice" data-notice="pause".*?<\/section>/s.exec(todayOf(html))?.[0] ?? '';

		it('links the banner of a Pause on the Daily limit to that setting’s field', async () => {
			pausedOn('daily');
			expect(bannerOf(await page())).toContain(
				'<a href="/settings#set-dailyUsd">Change the Daily limit</a>'
			);
		});

		it('links the banner of a Pause on the Usage reserve to that setting’s field', async () => {
			pausedOn('reserve');
			expect(bannerOf(await page())).toContain(
				'<a href="/settings#set-usageReserve">Change the Usage reserve</a>'
			);
		});

		it('gives a Pause on Claude’s own usage limit no link', async () => {
			pausedOn('usage');
			const banner = bannerOf(await page());
			expect(banner).toContain('Paused.');
			expect(banner).not.toContain('<a ');
		});

		describe('whose limit a Pause is on', () => {
			const known = (email: string, organization: string | null = null) =>
				({ kind: 'known', email, organization }) as const;
			const soon = new Date(at.getTime() + 26 * 3600_000).toISOString();

			it('names the account and gives each command on a line of its own, with a button that copies it', async () => {
				pause().pausedOn({
					account: known('ann@work.example', 'Acme'),
					profiles: [
						{ name: 'personal', account: known('ann@home.example'), pausedUntil: null },
						{ name: 'side', account: known('ann@side.example'), pausedUntil: soon }
					]
				});
				const banner = bannerOf(await page());
				expect(banner).toContain(
					'<p class="whose">This is ann@work.example&#39;s limit (Acme). To go on now, stop this run and start it on another account:</p>'
				);
				const command = 'nightjar --watch --profile personal';
				expect(banner).toContain(
					`<li><code>${command}</code> <button type="button" class="copy" data-copy="${command}" aria-label="Copy ${command}">copy</button> <span class="onto">ann@home.example</span></li>`
				);
				expect(banner).toMatch(
					/--profile side<\/code>.*ann@side\.example, its own Pause ends \w+ \d+ \w+ \d\d:\d\d</
				);
				// the Pause's own words are as they were
				expect(banner).toContain(escape(pauseWords(usage, at)));
			});

			it('says how to sign another account in, with both commands to copy, when there is none', async () => {
				pause().pausedOn({ account: known('ann@work.example'), profiles: [] });
				const banner = bannerOf(await page());
				expect(banner).toContain('No other account is signed in on this machine.');
				expect([...banner.matchAll(/data-copy="([^"]*)"/g)].map((c) => c[1])).toEqual([
					'CLAUDE_CONFIG_DIR=~/.claude-NAME claude auth login',
					'nightjar --watch --profile NAME'
				]);
			});

			it('says a saved token’s limit is a token’s', async () => {
				pause().pausedOn({ account: { kind: 'token' } });
				expect(bannerOf(await page())).toContain('This is a saved token&#39;s limit');
			});

			it('is not said of a Pause on the Daily limit', async () => {
				pausedOn('daily');
				const banner = bannerOf(await page());
				expect(banner).toContain('Paused.');
				expect(banner).not.toContain('class="whose"');
				expect(banner).not.toContain('data-copy');
			});

			it('keeps the copy button a full target to a finger', () => {
				const touch = STYLE.split('@media (pointer: coarse) {')[1]?.split('\n')[1] ?? '';
				expect(touch).toContain('button.copy,');
				expect(touch).toContain('min-height: 44px');
			});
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

		describe('a Login pool', () => {
			const known = (email: string) => ({ kind: 'known', email, organization: 'Acme' }) as const;
			const path = (name: string) => join(login, name, 'nightjar-pause.json');
			const until = new Date(at.getTime() + 3 * 3600_000).toISOString();
			const pool = () => [
				{ name: 'work', paths: [path('work')], account: known('ann@work.example') },
				{ name: 'home', paths: [path('home')], account: known('ann@home.example') },
				{ name: 'out', paths: [path('out')], account: known('ann@out.example'), signedOut: true }
			];
			const hold = (name: string, email: string) =>
				fileLoginPauses(path(name), { kind: 'account', email, organization: 'Acme' }).write(
					{
						limit: 'usage',
						window: 'fiveHour',
						fill: 100,
						reset: until,
						until,
						at: at.toISOString()
					},
					at
				);
			const build = {
				kind: 'building',
				feature: '5',
				title: 'Saved filters',
				ticket: null,
				step: 'review',
				round: null,
				rounds: null,
				session: 's-5',
				startedAt: hoursAgo(1)
			} as const;
			// the pool's part of the Building band, a login on each line, without its tags
			const poolOf = (html: string) =>
				[...bandOf(html, 'running').matchAll(/<li data-login="(\w+)">(.*?)<\/li>/g)].map(
					([, state, line = '']) => [state, line.replace(/<[^>]+>/g, '')]
				);

			it('shows the login of a build and what each login is, and no Paused notice while one is free', async () => {
				hold('work', 'ann@work.example');
				const on = { ...build, login: 'home' };
				statusFile(root, {
					pid: process.pid,
					claudeAccount: known('ann@work.example'),
					login: path('work'),
					pool: pool(),
					doing: on,
					builds: [on]
				});
				const html = await page();
				expect(poolOf(html)).toEqual([
					[
						'paused',
						expect.stringMatching(
							/^work Paused on Claude&#39;s five-hour usage limit until .+ ann@work\.example \(Acme\)$/
						)
					],
					['free', 'home Free ann@home.example (Acme)'],
					['signedOut', 'out Signed out, so this run skips it ann@out.example (Acme)']
				]);
				expect(html).toContain(`datetime="${until}"`);
				expect(bandOf(html, 'running')).toContain('<p class="ticket-now">Login: home</p>');
				expect(html).toContain('on the login home');
				expect(html).toContain('Claude: Login pool (work, home, out)');
				expect(notices(html)).toEqual([]);
				hold('home', 'ann@home.example');
				expect(notices(await page())).toEqual(['pause']);
			});

			it('is the person’s own with no run going, and nothing at all without one', async () => {
				mkdirSync(join(login, 'nightjar'));
				const config = join(login, 'nightjar', 'config.json');
				// each entry a folder of its own, as one by name is in the person's home folder
				const [work, home] = [join(login, 'work'), join(login, 'home')];
				writeFileSync(config, JSON.stringify({ profiles: [work, home] }));
				// no run says whose a login is or whether it is signed in, so the page says it does not know
				hold('work', 'ann@work.example');
				expect(poolOf(await page())).toEqual([
					[
						'paused',
						expect.stringMatching(
							/work Paused on Claude&#39;s five-hour usage limit until .+, sign-in not known account not known$/
						)
					],
					['free', `${home} Not paused, sign-in not known account not known`]
				]);
				writeFileSync(config, '{}');
				statusFile(root, { claudeAccount: known('ann@work.example'), doing: build });
				const html = await page();
				expect(html).not.toContain('class="pool"');
				expect(html).not.toMatch(/Login: |on the login|Login pool \(/);
				expect(html).toContain('Claude: ann@work.example (Acme)');
			});

			it('wraps its lines, and breaks a long email inside one, so a phone shows all of it', () => {
				expect(STYLE).toMatch(/\.pool li \{[^}]*flex-wrap: wrap/);
				expect(STYLE).toMatch(/\.pool li > span \{[^}]*overflow-wrap: anywhere/);
			});
		});

		describe("the Claude login's Pause, with no run going", () => {
			// stored as a run does, in the login the page reads
			const store = (reset: Date, owner: PauseOwner | null = null) =>
				fileLoginPauses(loginPausePath(process.env), owner).write(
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

			it('says nothing of a Pause that does not hold the run that is going, and says it once the run stops', async () => {
				const owner = { kind: 'account', email: 'bob@x.io', organization: 'Acme' } as const;
				store(weekly, owner);
				const claudeAccount = { kind: 'known', email: 'ann@x.io', organization: 'Acme' } as const;
				statusFile(root, { claudeAccount });
				expect(notices(await page())).toEqual([]);
				statusFile(root, { claudeAccount, doing: { kind: 'off' } });
				expect(notices(await page())).toEqual(['pause']);
			});

			it('names the account the file says it is on, and gives no command', async () => {
				store(weekly, { kind: 'account', email: 'bob@x.io', organization: 'Acme' });
				const named = bannerOf(await page());
				expect(named).toContain('<p class="whose">This is bob@x.io&#39;s limit (Acme).</p>');
				expect(named).not.toContain('data-copy');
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
		hidden: true
	});
	const node = () => ({ textContent: '', hidden: true });

	function run(
		html: string,
		kept: unknown,
		now: number,
		cards: ReturnType<typeof card>[],
		seps: ReturnType<typeof node>[] = []
	) {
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
			'[data-done-yours]': { ...node(), hidden: true },
			'[data-yours-verb]': node(),
			'[data-done-none]': node(),
			'[data-done-more]': { ...node(), querySelector: () => node() }
		};
		const band = {
			querySelectorAll: (sel: string) =>
				sel === '[data-at]'
					? cards
					: sel === 'span[data-since]'
						? since
						: sel === '[data-yours-sep]'
							? seps
							: [],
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
					sel === '#top .repo'
						? { textContent: 'o/app' }
						: sel === '[data-band="done"]'
							? band
							: null,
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

	it('counts only the cards it shows, and names a pull request in Your move by its link, which it shows with its verb, outside the count', async () => {
		const html = await served();
		const now = at.getTime();
		const cards = [
			card(hoursAgo(1), 'merged'),
			card(hoursAgo(1.5), 'opened', ''),
			card(hoursAgo(1.8), 'opened')
		];
		const { parts } = run(html, { since: 0, seen: now - 2 * 60 * 60_000 }, now, cards);
		// all three are inside the window: the two cards show, and so does the link that names the third
		expect(cards.map((c) => c.hidden)).toEqual([false, false, false]);
		expect(parts['[data-done-count]'].textContent).toBe('2');
		expect(parts['[data-done-said]'].textContent).toBe('1 pull request opened, 1 merged');
		expect(parts['[data-done-yours]'].hidden).toBe(false);
		expect(parts['[data-yours-verb]'].textContent).toBe('is');
		expect(parts['[data-done-none]'].hidden).toBe(true);
		expect(parts['[data-done-more]'].hidden).toBe(true);
	});

	it('says "are" of two pull requests in Your move, and leaves the line hidden for one outside the window', async () => {
		const html = await served();
		const now = at.getTime();
		const two = [card(hoursAgo(1), 'opened', ''), card(hoursAgo(1.2), 'opened', '')];
		const both = run(html, { since: 0, seen: now - 2 * 60 * 60_000 }, now, two);
		expect(both.parts['[data-done-count]'].textContent).toBe('0');
		expect(both.parts['[data-done-said]'].textContent).toBe('');
		expect(both.parts['[data-done-yours]'].hidden).toBe(false);
		expect(both.parts['[data-yours-verb]'].textContent).toBe('are');
		// a pull request that opened before the person left is not named
		const old = [card(hoursAgo(5), 'opened', '')];
		const none = run(html, { since: 0, seen: now - 2 * 60 * 60_000 }, now, old);
		expect(old[0]?.hidden).toBe(true);
		expect(none.parts['[data-done-yours]'].hidden).toBe(true);
	});

	it('puts ", " between the ids it names in Your move, and none before the first or beside one outside the window', async () => {
		const html = await served();
		const now = at.getTime();
		// the first (#0) opened before the person left, the next two inside the window: "#1, #2 are in Your move"
		const three = [
			card(hoursAgo(5), 'opened', ''),
			card(hoursAgo(1), 'opened', ''),
			card(hoursAgo(1.2), 'opened', '')
		];
		const seps = [node(), node(), node()];
		const { parts } = run(html, { since: 0, seen: now - 2 * 60 * 60_000 }, now, three, seps);
		expect(three.map((c) => c.hidden)).toEqual([true, false, false]);
		expect(seps.map((s) => s.hidden)).toEqual([true, true, false]);
		expect(parts['[data-yours-verb]'].textContent).toBe('are');
		// the line as a reader takes it, from the ids and separators shown
		const said = three
			.flatMap((c, i) => [seps[i]?.hidden === false ? ', ' : '', c.hidden ? '' : `#${String(i)}`])
			.join('');
		expect(said).toBe('#1, #2');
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

describe('a Feature handed back for a merge conflict', () => {
	// #2 handed back with its draft open, as a Conflict fix that gave up leaves it: the Signal, the hand-back in status.json and the fix in its Logbook
	async function handedBack(conflict: 'yes' | 'no' | 'unknown', why?: string) {
		const t = tracker();
		await t.addSignal('2', 'human');
		const h = await host();
		const pull = h.pulls.find((p) => p.head === 'factory/2-x');
		if (pull === undefined) throw new Error('no draft of #2');
		h.setConflict(pull, conflict);
		status().happened({
			kind: 'needs-info',
			feature: '2',
			ticket: null,
			why: why ?? 'Conflict fix 1 gave up: the Session is blocked',
			cause: 'conflict'
		});
		if (why === undefined)
			fileLogbook(root).write({
				at: hoursAgo(1),
				feature: '2',
				kind: 'conflictFix',
				round: 1,
				rounds: 3,
				conflicting: ['a.txt'],
				end: 'gaveUp',
				why: 'the Session is blocked'
			});
		return { t, h, pull };
	}

	async function drawn(h: CodeHostReader, t: FakeTracker) {
		const known = await look(h);
		const lists = await read(t);
		const view = readFactory(root, { now: () => at, alive: () => true });
		const code = pullsView(root, known, at);
		const html = renderPanels(root, view, NO_LINKS, lists, false, undefined, code, {
			repos: [],
			now: at,
			actions: true
		});
		const page = logbookMain(
			readLogbook(root, '2'),
			view,
			NO_LINKS,
			undefined,
			lists,
			['giveGo'],
			code
		);
		// the banner, above the map and the entries, which keep the history as it was
		return { html, banner: page.split('<div class="wf-body')[0] ?? '' };
	}

	const rowsOf = (html: string) => groupsOf(bandOf(html, 'yours')).map((g) => [g.cause, g.ids]);
	const drawerOf = (html: string) =>
		html.split('<div data-drawer="2">')[1]?.split('<div data-drawer=')[0] ?? '';

	it('leaves Your move and its count once the Code host says its pull request no longer conflicts, and no view asks for the Go', async () => {
		const { t, h } = await handedBack('no');
		const { html, banner } = await drawn(h, t);
		expect(rowsOf(html)).toEqual([['unknown', ['4']]]);
		expect(html).toMatch(/your move<\/span> <b data-moves="1">1<\/b>/);
		expect(html).not.toContain('Merge conflict');
		// not on its row, its drawer, nor on a Fleet line
		expect(html).not.toContain('data-cgo="2"');
		expect(html).not.toContain('data-ftarget="2"');
		expect(drawerOf(html)).toContain('Review the pull request, then merge it.');
		expect(banner).toContain('Its pull request no longer conflicts with its base branch.');
		expect(banner).not.toContain('Give the Go');
	});

	it('stays out of Your move once the person marks the draft ready, and comes back if it conflicts again', async () => {
		const { t, h, pull } = await handedBack('no');
		h.markReady(pull);
		const { html, banner } = await drawn(h, t);
		expect(rowsOf(html)).toEqual([['unknown', ['4']]]);
		expect(html).not.toContain('Merge conflict');
		expect(html).not.toContain('data-cgo="2"');
		expect(html).not.toContain('data-ftarget="2"');
		expect(banner).toContain('Its pull request no longer conflicts with its base branch.');
		h.setConflict(pull, 'yes');
		const again = await drawn(h, t);
		expect(rowsOf(again.html)).toEqual([
			['conflict', ['2']],
			['unknown', ['4']]
		]);
		expect(again.banner).not.toContain('no longer conflicts');
	});

	it('stands as recorded while the Code host cannot say whether it conflicts', async () => {
		const { t, h } = await handedBack('unknown');
		const { html, banner } = await drawn(h, t);
		expect(rowsOf(html)).toEqual([
			['conflict', ['2']],
			['unknown', ['4']]
		]);
		expect(html).toMatch(/your move<\/span> <b data-moves="2">2<\/b>/);
		expect(html).toContain('data-cgo="2"');
		expect(html).toContain('data-faction="giveGo" data-ftarget="2"');
		expect(banner).toContain('Handed back');
		expect(banner).not.toContain('no longer conflicts');
	});

	it('stands while the last read that says there is no conflict is from before the hand-back, as when the Code host is down since', async () => {
		const { t, h } = await handedBack('no');
		await look(h, undefined, new Date(hoursAgo(2)));
		const down: CodeHostReader = {
			openPulls: () => Promise.reject(new Error('HTTP 502'))
		};
		const { html, banner } = await drawn(down, t);
		expect(html).toContain('Could not read the Code host');
		expect(rowsOf(html)).toEqual([
			['conflict', ['2']],
			['unknown', ['4']]
		]);
		expect(html).toContain('data-cgo="2"');
		expect(html).toContain('data-faction="giveGo" data-ftarget="2"');
		expect(banner).toContain('Handed back');
		expect(banner).not.toContain('no longer conflicts');
	});

	it('still shows what else the pull request asks', async () => {
		const { t, h, pull } = await handedBack('no');
		h.setChecks(pull, {
			pending: false,
			failed: [{ check: 'CI', job: 'test', step: 'npm test', logTail: '' }]
		});
		const { html } = await drawn(h, t);
		expect(rowsOf(html)).toEqual([
			['pullChecks', ['2']],
			['unknown', ['4']]
		]);
	});

	it('keeps the hand-back of a branch a person pushed to, as Nightjar’s work still waits on a side branch', async () => {
		const { t, h } = await handedBack('no', 'factory/2-x moved on the Code host');
		const { html } = await drawn(h, t);
		expect(rowsOf(html)).toEqual([
			['conflict', ['2']],
			['unknown', ['4']]
		]);
	});

	// #6 builds in o/api, whose Code host's last read, at `readAt`, says this of its pull request; the Home repo's knows nothing of it
	async function inAnotherRepo(open: Partial<OpenFact>, readAt = at) {
		const t = tracker();
		t.add({
			id: '6',
			title: 'Digest',
			body: repoLine('o/api'),
			assignees: ['ann'],
			signals: ['human']
		});
		t.say('6', {
			author: 'ann',
			trusted: true,
			// the note is one comment edited in place, so its own time is long before the hand-back
			at: hoursAgo(50),
			body: statusNoteText({
				state: 'waiting',
				sentence: 'Nightjar could not resolve the conflicts of its pull request.',
				cause: 'conflict',
				tickets: [],
				pull: null,
				next: ['Resolve them.'],
				earlier: [],
				logbook: { feature: '6', session: null },
				at: hoursAgo(1)
			})
		});
		const known = await look(await host());
		const url = 'https://code.example/api/pull/9';
		const theirs: PullsView = {
			known: { reader: 'full', fault: null },
			now: at,
			cache: {
				readAt: readAt.toISOString(),
				open: [{ url, id: 9, feature: '6', draft: true, ...open }],
				unsettled: [],
				settled: {}
			}
		};
		const api = mkdtempSync(join(tmpdir(), 'nightjar-today-api-'));
		try {
			return renderPanels(
				root,
				readFactory(root, { now: () => at, alive: () => true }),
				NO_LINKS,
				await read(t),
				false,
				undefined,
				pullsView(root, known, at),
				{
					repos: [
						{ name: 'o/app', root },
						{ name: 'o/api', root: api }
					],
					now: at,
					actions: true,
					pullsOf: (_root, name) => (name === 'o/api' ? theirs : undefined)
				}
			);
		} finally {
			rmSync(api, { recursive: true, force: true });
		}
	}
	const rowOf6 = (html: string) => rowsOf(html).find(([, features]) => features?.includes('6'));

	it('leaves Your move for a Feature that builds in another repo too, by that repo’s Code host, and stands in Pull request', async () => {
		const html = await inAnotherRepo({ conflict: false });
		expect(rowOf6(html)).toBeUndefined();
		expect(html).not.toContain('data-cgo="6"');
		const card = html.split('<div data-drawer="6">')[1]?.split('<div data-drawer=')[0] ?? '';
		expect(card).toContain('Digest');
		expect(card).toContain('https://code.example/api/pull/9');
		expect(card).toContain('Review the pull request, then merge it.');
		// what else that pull request asks still shows
		expect(rowOf6(await inAnotherRepo({ conflict: false, checks: 'red' }))).toEqual([
			'pullChecks',
			['6']
		]);
	});

	it('keeps the row of a Feature that builds in another repo while its Code host cannot say, or last said so before the hand-back', async () => {
		for (const html of [
			await inAnotherRepo({}),
			await inAnotherRepo({ conflict: false }, new Date(hoursAgo(2)))
		]) {
			expect(rowOf6(html)?.[0]).toBe('conflict');
			expect(html).toContain('data-cgo="6"');
		}
	});
});

describe('a conflicting pull request in the Merge order', () => {
	const RED = {
		pending: false,
		failed: [{ check: 'CI', job: 'test', step: 'npm test', logTail: '' }]
	};
	const conflictMark = factChip('conflict');

	// #1, #2, #6 and #7 open drafts, numbered in that order; `conflicting` names those the Code host says conflict
	async function inLine(conflicting: readonly string[]) {
		const t = tracker();
		t.add({ id: '6', title: 'Digest', assignees: ['ann'] }).add({
			id: '7',
			title: 'Search',
			assignees: ['ann']
		});
		const h = new FakeCodeHost();
		const git = new FakeTestMerges();
		const pulls: Record<string, Pull> = {};
		for (const [feature, opened] of [
			['1', 8],
			['2', 7],
			['6', 6],
			['7', 5]
		] as const) {
			const pull = await drafted(h, feature, opened);
			pulls[feature] = pull;
			if (!conflicting.includes(feature)) continue;
			h.setConflict(pull, 'yes');
			git.conflicts.set(pull.id, ['src/a.ts']);
		}
		const of = (feature: string): Pull => {
			const pull = pulls[feature];
			if (pull === undefined) throw new Error(`no draft of #${feature}`);
			return pull;
		};
		return { t, h, git, of };
	}

	// `untested`: no test merge is made, as before the page's first one
	async function drawn({ t, h, git }: Awaited<ReturnType<typeof inLine>>, untested = false) {
		const watch = watchPulls({
			root,
			codeHost: () => Promise.resolve(h),
			onLists: () => new Set(['1', '2', '4', '6', '7']),
			...(untested ? {} : { testMerges: git.of }),
			changed: () => {},
			every: () => () => {},
			now: () => at
		});
		await watch.looking();
		watch.stop();
		const view = readFactory(root, { now: () => at, alive: () => true });
		return renderPanels(
			root,
			view,
			NO_LINKS,
			await read(t),
			false,
			undefined,
			pullsView(root, watch.known(), at),
			{ repos: [], now: at, actions: true }
		);
	}

	const rowsOf = (html: string) =>
		groupsOf(bandOf(html, 'yours')).map((g) => [g.cause, [...g.ids].sort()]);
	const header = (html: string) => /your move<\/span> <b data-moves="(\d+)"/.exec(html)?.[1];
	const cardOf = (html: string, id: string) =>
		html
			.split('<section class="mat" data-state="pull"')[1]
			?.split('</section>')[0]
			?.split('<article')
			.find((c) => c.includes(`data-id="${id}"`)) ?? '';
	const alsoInPull = (html: string) =>
		/\+(\d+) waiting on you, in Pull request<\/p>/.exec(html)?.[1];
	const tableYours = (html: string) =>
		[...html.matchAll(/<tr data-state="pull"[^>]* data-yours="true"[^>]* data-id="(\d+)"/g)]
			.map((m) => m[1])
			.sort();
	const drawerOf = (html: string, id: string) =>
		html.split(`<div data-drawer="${id}">`)[1]?.split('<div data-drawer=')[0] ?? '';
	const waits = (first: Pull) =>
		`Conflict waits its turn: merge pull request #${String(first.id)} first`;

	it('asks nothing while it waits behind another, and its card keeps the conflict mark and says which to merge first', async () => {
		const line = await inLine(['2']);
		const html = await drawn(line);
		// only #4, which needs info
		expect(rowsOf(html)).toEqual([['unknown', ['4']]]);
		expect(header(html)).toBe('1');
		expect(alsoInPull(html)).toBeUndefined();
		expect(tableYours(html)).toEqual([]);
		const card = cardOf(html, '2');
		expect(card).toContain(conflictMark);
		expect(card).toContain(waits(line.of('1')));
		expect(card).not.toContain('Resolve the conflict');
		const drawer = drawerOf(html, '2');
		expect(drawer).toContain('Waits its turn');
		expect(drawer).toContain(waits(line.of('1')));
		expect(drawer).not.toContain('class="move asks"');
		expect(drawer).not.toContain('Ready for your review');
		// the one ahead says nothing of waiting
		expect(cardOf(html, '1')).not.toContain('waits its turn');
	});

	it('is still in Your move with its own Cause for changes requested or red Pull checks, and every count agrees', async () => {
		const line = await inLine(['2', '6', '7']);
		line.h.setChecks(line.of('2'), RED);
		line.h.requestChanges(line.of('6'), { author: 'bob', trusted: true });
		const html = await drawn(line);
		expect(rowsOf(html)).toEqual([
			['changes', ['6']],
			['pullChecks', ['2']],
			['unknown', ['4']]
		]);
		expect(header(html)).toBe('3');
		// #4 in Waiting on you and two in Pull request
		expect(alsoInPull(html)).toBe('2');
		expect(tableYours(html)).toEqual(['2', '6']);
		for (const id of ['2', '6']) {
			expect(cardOf(html, id)).toContain(conflictMark);
			expect(cardOf(html, id)).toContain(waits(line.of('1')));
			// its conflict is no step of the person's yet
			expect(drawerOf(html, id)).not.toContain('Merge the base branch in');
		}
		expect(cardOf(html, '2')).toContain('Pull checks red');
		expect(cardOf(html, '6')).toContain('Changes requested');
	});

	it('stays in Your move for a Feature handed back with the Cause Merge conflict', async () => {
		const line = await inLine(['2']);
		await line.t.addSignal('2', 'human');
		status().happened({
			kind: 'needs-info',
			feature: '2',
			ticket: null,
			why: 'Conflict fix 1 gave up: the Session is blocked',
			cause: 'conflict'
		});
		const html = await drawn(line);
		expect(rowsOf(html)).toEqual([
			['conflict', ['2']],
			['unknown', ['4']]
		]);
		expect(header(html)).toBe('2');
		expect(tableYours(html)).toEqual(['2']);
		expect(cardOf(html, '2')).not.toContain('waits its turn');
	});

	it('is in Your move for the first in the order while every one conflicts, and not for those behind it', async () => {
		const line = await inLine(['1', '2', '6', '7']);
		const html = await drawn(line);
		expect(rowsOf(html)).toEqual([
			['conflict', ['1']],
			['unknown', ['4']]
		]);
		expect(header(html)).toBe('2');
		expect(tableYours(html)).toEqual(['1']);
		expect(cardOf(html, '1')).not.toContain('waits its turn');
		expect(cardOf(html, '2')).toContain(waits(line.of('1')));
	});

	it('is in Your move as before while the Merge order is not known', async () => {
		const line = await inLine(['2', '6']);
		line.git.fault = 'git is not on the PATH.';
		// git could not answer, and no test merge was made at all
		const faulted = await drawn(line);
		rmSync(join(root, '.factory', 'pulls.json'));
		for (const html of [faulted, await drawn(line, true)]) {
			expect(rowsOf(html)).toEqual([
				['conflict', ['2', '6']],
				['unknown', ['4']]
			]);
			expect(header(html)).toBe('3');
			expect(tableYours(html)).toEqual(['2', '6']);
			expect(html).not.toContain('waits its turn');
		}
	});
});
