// The Fleet of `nightjar ui`, over temporary .factory/ folders and a fake Tracker, as the page serves it over HTTP.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { styleOf } from './fakes/page-style.js';
import { featureMarker } from './build.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTracker } from './fakes/tracker.js';
import { fileSpend, ledgerPath, record } from './ledger.js';
import { fileLogbook, type Decision } from './logbook.js';
import { STOPPED_BY_A_PERSON } from './standing.js';
import { causeWords } from './cause.js';
import { readBuilds, type Build } from './builds.js';
import { readFactory } from './status-reader.js';
import type { Standing, StandingReason } from './standing.js';
import type { Placed } from './ui-reasons.js';
import {
	DEFAULT_FLEET_LIMITS,
	FLEET_SCRIPT,
	fleetOffers,
	fleetPanel,
	reposByName,
	toLookAtByRepo,
	toLookAtOf,
	troublesOf,
	stampHtml,
	stampText,
	type FleetInput,
	type FleetRepo
} from './ui-fleet.js';
import { TAKE_BACK_WORDS } from './ui-fleet-actions.js';
import type { SweepRead } from './ui-sweeps.js';
import { StatusFile, type Building } from './status.js';
import { startUi, type Ui } from './ui.js';
import { readUpcoming } from './ui-tracker.js';
import { namedIn, NO_LINKS } from './ui-links.js';

let root: string;
let ui: Ui | null;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-fleet-'));
	ui = null;
	writeFileSync(
		join(root, 'factory.json'),
		JSON.stringify({
			tracker: { type: 'github', repo: 'o/app' },
			codeHost: { type: 'github', repo: 'o/app' },
			check: 'npm run check',
			allowedCommands: ['npm run check']
		})
	);
});
afterEach(async () => {
	await ui?.close();
	rmSync(root, { recursive: true, force: true });
});

const t = (minute: number) => new Date(Date.UTC(2026, 9, 30, 9, minute)).toISOString();
const at = new Date(Date.UTC(2026, 9, 30, 12, 0));

const log = (feature: string, minute: number, decision: Decision, place: object = {}) =>
	fileLogbook(root).write({ at: t(minute), feature, ...decision, ...place });

const session = (
	feature: string,
	minute: number,
	step: 'build' | 'pullChecks',
	usd: number,
	took: number,
	id = `s-${feature}-${String(minute)}`
) =>
	record(ledgerPath(root), {
		at: t(minute),
		repo: 'o/app',
		feature,
		ticket: null,
		branch: `factory/${feature}`,
		step,
		session: id,
		costUsd: usd,
		outcome: 'ok',
		durationMs: took * 60_000
	});

const started = (feature: string, minute: number) =>
	log(feature, minute, {
		kind: 'buildStarted',
		by: 'go',
		branch: `factory/${feature}`,
		base: 'main',
		workflow: null
	});

const building = (feature: string, session: string | null): Building => ({
	kind: 'building',
	feature,
	title: `Feature ${feature}`,
	ticket: null,
	step: 'build',
	round: null,
	rounds: null,
	session,
	startedAt: t(100),
	featureStartedAt: t(90)
});

const open = async (extra: Partial<Parameters<typeof startUi>[0]> = {}) => {
	ui = await startUi({
		root,
		port: 0,
		now: () => at,
		alive: () => true,
		every: () => () => {},
		...extra
	});
	return ui;
};
const get = async (path = '/') =>
	(await fetch(`http://127.0.0.1:${String(ui?.port)}${path}`)).text();

// the one row of a Feature's nth Build
const rowOf = (html: string, feature: string, nth: number): string =>
	html
		.split('<tr data-bstate=')
		.slice(1)
		.map((row) => row.split('</tr>')[0] ?? '')
		.find((row) => row.includes(`data-feature="${feature}" data-nth="${String(nth)}"`)) ?? '';
const rowsIn = (html: string) => html.split('<tr data-bstate=').length - 1;
// the line a Feature has on its repo's shelf, which speaks for its latest Build
const lineOf = (html: string, feature: string): string =>
	html
		.split('<tr class="fline" ')
		.slice(1)
		.map((row) => row.split('</tr>')[0] ?? '')
		.find((row) => row.includes(`data-feature="${feature}"`)) ?? '';

// the page from the Fleet's own markup on
const fleetOf = (page: string) => page.split('<div class="fleet">')[1] ?? '';

// a Standing as the rule answers it by the first rule that places a Feature there; none is a Feature the page cannot place
const FIRST_REASON = {
	shelf: 'noSignal',
	queue: 'go',
	building: 'held',
	waiting: 'signal',
	pull: 'openDraft',
	merged: 'merged'
} as const satisfies Record<Standing, StandingReason>;
// a line's Standing cell as it reads, its tags dropped; none where the line has no such cell
const standingText = (line: string): string | undefined =>
	/<td class="col-state">([^]*?)<\/td>/
		.exec(line)?.[1]
		?.replace(/<span class="sr">[^<]*<\/span>/g, '')
		.replace(/<[^>]+>/g, '')
		.replace(/&#39;/g, "'")
		.replace(/\s+/g, ' ')
		.trim();

const placedIn = (standing: Standing | null | undefined): Placed =>
	standing == null
		? { standing: null, because: 'unknown' }
		: { standing, because: FIRST_REASON[standing] };

// a repo with a Build of each state and each kind
function world() {
	// 1: a build that opened a draft, then a Pull-check fix that paused, so the Feature is still in play
	started('1', 0);
	session('1', 10, 'build', 1, 9);
	log('1', 30, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/9', created: true });
	session('1', 60, 'pullChecks', 0.25, 5, 'fix1');
	log(
		'1',
		60,
		{ kind: 'pullFix', round: 1, rounds: 2, failing: [], end: 'paused', why: 'the daily cap' },
		{ session: 'fix1' }
	);
	// 2: failed
	started('2', 0);
	log('2', 12, {
		kind: 'fault',
		place: 'while building Ticket #3',
		why: 'out of budget',
		passing: false
	});
	// 3: handed back
	started('3', 0);
	log('3', 5, { kind: 'handed', to: 'needsInfo', why: 'the Preflight asked 2 questions' });
	// 4: stopped
	started('4', 0);
	log('4', 6, { kind: 'thrownAway', branch: null, why: STOPPED_BY_A_PERSON });
	// 5: building, its Session's last Tool call in its Transcript
	started('5', 90);
	mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
	writeFileSync(
		join(root, '.factory', 'logs', 'live.jsonl'),
		`${JSON.stringify({
			type: 'assistant',
			message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: 'npm test' } }] }
		})}\n`
	);
	const file = new StatusFile({
		path: join(root, '.factory', 'status.json'),
		spend: fileSpend(ledgerPath(root)),
		now: () => at,
		pid: 42,
		dailyUsd: 20
	});
	file.doing(building('5', 'live'));
	// 6: waiting for a Slot
	file.refreshed([{ id: '6', title: 'Waits for a Slot' }], { items: [], trackerCannotList: false });
}

describe('the Fleet', () => {
	it('is a view of the page beside the Board, the Table and the Overview, drawn by the same stylesheet', async () => {
		await open();
		const page = await get();
		expect(page).toMatch(
			/data-view="board">Board<\/a><\/li><li><a href="#table" data-view="table">Table<\/a><\/li><li><a href="#overview" data-view="overview">Overview<\/a><\/li><li><a href="#fleet" data-view="fleet">Fleet<span data-count="fleet">.*?<\/span><\/a><\/li><li><a href="#measures" data-view="measures">Measures<\/a>/
		);
		expect(page).toContain(
			'const VIEWS = ["today","board","table","overview","fleet","measures","survey"];'
		);
		expect(page).toContain('<div class="fleet">');
		expect(styleOf(page)).toContain('#panels[data-view="fleet"]');
	});

	it('says so when the repo has no Build yet', async () => {
		await open();
		const page = await get();
		expect(page).toContain('<p class="empty">no Builds yet</p>');
		expect(rowsIn(page)).toBe(0);
	});

	it('shows one line per Feature and one row per Build in its history: six Features, seven Builds, two of them the same Feature’s', async () => {
		world();
		await open();
		const page = await get();
		expect(rowsIn(page)).toBe(7);
		expect(page.split('<tr class="fline" ').length - 1).toBe(6);
		// the count is of Features, which the person can act on, not of Builds
		expect(page).toContain('<p class="meta">6 Features in play</p>');
		// the Feature with two Builds draws both as its run of marks, oldest first, the latest ringed
		const run = /<span class="buildrun">(.*?)<\/span><\/td>/.exec(lineOf(page, '1'))?.[1] ?? '';
		expect([...run.matchAll(/data-bstate="(\w+)"/g)].map((m) => m[1])).toEqual([
			'draftOpened',
			'paused'
		]);
		expect(run).toContain(
			'href="/features/1?from=fleet#build-2" tabindex="-1" aria-label="2nd Build, the latest, Pull-check fix: Paused"'
		);
		expect(run.split('data-last').length - 1).toBe(1);
		// each mark sits in a link the size of a fingertip, the mark itself hidden from a screen reader, and out of the Tab order, as the opened Builds hold the same links
		expect(run).toContain(
			'<a class="bhit" data-last href="/features/1?from=fleet#build-2" tabindex="-1" aria-label="2nd Build, the latest, Pull-check fix: Paused" title="2nd Build, the latest, Pull-check fix: Paused"><i class="bmark" data-bstate="paused" aria-hidden="true"></i></a>'
		);
		// a Feature with one Build draws its one mark, ringed, so the column is never blank
		const one = /<span class="buildrun">(.*?)<\/span><\/td>/.exec(lineOf(page, '5'))?.[1] ?? '';
		expect([...one.matchAll(/data-bstate="(\w+)"/g)].map((m) => m[1])).toEqual(['building']);
		expect(one).toContain('<a class="bhit" data-last ');
		// its history row holds its Builds newest first, hidden until the person opens it
		const history =
			page.split('<tr class="fbuilds" data-fbuilds="o/app 1"')[1]?.split('</table>')[0] ?? '';
		expect(history.startsWith(' id="fleet-builds-')).toBe(true);
		expect(history).toContain(' hidden>');
		expect([...history.matchAll(/data-nth="(\d+)"/g)].map((m) => m[1])).toEqual(['2', '1']);
		// the latest Build's row rings its mark, as the run does, so the two orders read alike
		expect(rowOf(page, '1', 2)).toContain('data-nth="2" data-last');
		expect(rowOf(page, '1', 1)).not.toContain('data-last');
	});

	it('says each Build’s kind, which of its Feature’s Builds it is, its state, its base, its start, its time and its cost', async () => {
		world();
		await open();
		const page = await get();
		const first = rowOf(page, '1', 1);
		expect(first).toContain('data-kind="build"');
		expect(first).toContain('From the Go <small>1st Build</small>');
		expect(first).toContain('data-bstate="draftOpened" aria-hidden="true"></span>Draft opened');
		expect(first).toContain('<code>main</code>');
		expect(first).toContain(`<time datetime="${t(0)}">`);
		// how long it ran in whole minutes past 10, minutes and seconds below, with the seconds in its tooltip
		expect(first).toContain('<time class="took" title="30m 00s">30m</time>');
		expect(first).toContain('$1.00');
		const fix = rowOf(page, '1', 2);
		expect(fix).toContain('data-kind="pullCheckFix"');
		expect(fix).toContain('Pull-check fix <small>2nd Build</small>');
		expect(fix).toContain('Paused');
		expect(fix).toContain('<time class="took" title="5m 00s">5m 00s</time>');
		expect(fix).toContain('$0.25');
	});

	it('says each state in words and with a mark of its own, and one line why a Build failed, was handed back or stopped', async () => {
		world();
		await open();
		const page = await get();
		const state = (feature: string, state: string, word: string, reason: string | null) => {
			const row = rowOf(page, feature, 1);
			expect(row).toContain(`data-bstate="${state}" aria-hidden="true"></span>${word}</td>`);
			// the opened Builds hold the reason whole, wrapped, not cut to one line
			if (reason !== null) expect(row).toContain(`<span class="said">${reason}</span>`);
		};
		state('2', 'failed', 'Failed', 'out of budget');
		state('3', 'handedBack', 'Handed back', 'the Preflight asked 2 questions');
		state('4', 'stopped', 'Stopped', STOPPED_BY_A_PERSON);
		state('5', 'building', 'Building', null);
		state('6', 'queued', 'Queued', null);
		// each state's mark has its shape in the stylesheet, so no state is told by its hue alone
		// and is a line glyph of its own, none drawn as a Standing's filled shape
		const glyphs = (
			['queued', 'building', 'handedBack', 'draftOpened', 'failed', 'stopped', 'paused'] as const
		).map((s) => {
			const rule = new RegExp(`\\.bmark\\[data-bstate="${s}"\\] \\{[^\\n]*`).exec(
				styleOf(page)
			)?.[0];
			expect(rule, s).toBeDefined();
			return /--glyph: (url\("data:image\/svg\+xml,[^"]*"\))/.exec(rule ?? '')?.[1];
		});
		expect(glyphs.every((g) => g !== undefined)).toBe(true);
		expect(new Set(glyphs).size).toBe(7);
		expect(styleOf(page)).toContain('.bmark::before { background: var(--bh);');
		expect(styleOf(page)).not.toMatch(
			/\.bmark\[data-bstate[^\n]*(?:conic-gradient|clip-path|rotate\()/
		);
		// the Handed back Build counts in the health strip as one that needs the person
		expect(page).toMatch(
			/data-stat="lookat"[^>]* data-ask[^>]*><span>to look at<\/span> <b><i class="held-mark" aria-hidden="true"><\/i>[1-9]/
		);
	});

	it('says a Review hand-back’s first Open issue with its axis and “+N more” in the Feature’s line, and keeps the reason without one', async () => {
		const reason = 'its Review still asks for changes';
		started('7', 0);
		log('7', 5, {
			kind: 'handed',
			to: 'needsInfo',
			why: reason,
			open: [
				{ axis: 'spec', text: 'The empty case is missing', fix: 'agent' },
				{ axis: 'standards', text: 'Pick a cache size', fix: 'person' },
				{ axis: 'spec', text: 'A third thing', fix: 'agent' }
			],
			rounds: { used: 2, limit: 2 }
		});
		started('8', 0);
		log('8', 5, { kind: 'handed', to: 'needsInfo', why: reason });
		// a Review whose issues a Session can all fix asks nothing but the Go
		started('9', 0);
		log('9', 5, {
			kind: 'handed',
			to: 'human',
			why: reason,
			cause: 'review',
			open: [{ axis: 'spec', text: 'No test', fix: 'agent' }],
			rounds: { used: 2, limit: 2 }
		});
		await open();
		const page = await get();
		expect(lineOf(page, '7')).toContain(
			'<small class="why open-issue" title="Spec: The empty case is missing +2 more"><b>Cause unknown:</b> Spec: The empty case is missing +2 more</small>'
		);
		// a hand-back that recorded no Cause says Cause unknown and where to look, as every reason row says what to do
		expect(lineOf(page, '8')).toContain(
			`<small class="why" title="${reason}"><b>Cause unknown:</b> ${reason}</small><small class="fmove">Open its Logbook to see what failed, fix it, then give the Go again.</small>`
		);
		expect(lineOf(page, '8')).not.toContain('open-issue');
		expect(lineOf(page, '9')).toContain(
			'<small class="fmove">A Session can fix what the Review left open: give the Go again.</small>'
		);
	});

	it('says a reason once in a Feature’s history: an older Build that ended the same way names the newer one', async () => {
		const fault = (feature: string, minute: number, why: string) => {
			started(feature, minute);
			log(feature, minute + 5, { kind: 'fault', place: 'while building', why, passing: false });
		};
		fault('8', 0, 'gh could not add the label');
		fault('8', 20, 'out of budget');
		fault('8', 40, 'gh could not add the label');
		await open();
		const page = await get();
		expect(rowOf(page, '8', 3)).toContain('<span class="said">gh could not add the label</span>');
		expect(rowOf(page, '8', 2)).toContain('>out of budget</span>');
		expect(rowOf(page, '8', 1)).toContain(
			'<span class="said same" title="gh could not add the label">Same reason as the 3rd Build</span>'
		);
		// the line says its latest Build's reason in a row of its own beneath it, not on hover
		expect(lineOf(page, '8')).toContain('<td class="col-bstate"><div class="cell">');
		const why =
			/<tr class="fwhy" data-fwhy="[^"]* 8" data-lstate="failed" data-look>(.*?)<\/tr>/.exec(
				page
			)?.[1];
		expect(why).toBe(
			'<td colspan="2"></td><td colspan="5"><div class="whyline"><small class="why" title="gh could not add the label"><b>Cause unknown:</b> gh could not add the label</small><small class="fmove">Open its Logbook to see what failed, fix it, then give the Go again.</small></div></td>'
		);
	});

	it('names the Cause a Build was handed back for and its move under the line, so the line says what to do next', async () => {
		started('8', 0);
		log('8', 5, {
			kind: 'fault',
			place: 'the commit for Ticket 1',
			why: 'git commit failed: error: 1Password: agent returned an error',
			passing: false,
			cause: 'machine'
		});
		// a Build no entry ended and no live process holds: its run ended without an outcome, which is the Stranded Cause
		started('9', 10);
		await open({ alive: () => false });
		const page = await get();
		const whyOf = (f: string) =>
			new RegExp(`<tr class="fwhy" data-fwhy="[^"]* ${f}"[^>]*>(.*?)</tr>`).exec(page)?.[1] ?? '';
		const machine = causeWords('machine');
		expect(whyOf('8')).toContain(
			`<small class="why" title="git commit failed: error: 1Password: agent returned an error"><b>${machine.label}:</b> git commit failed: error: 1Password: agent returned an error</small><small class="fmove">${machine.move}</small>`
		);
		const stranded = causeWords('stranded');
		expect(whyOf('9')).toContain(
			`<b>${stranded.label}:</b> the run that took it ended without an outcome`
		);
		expect(whyOf('9')).toContain(`<small class="fmove">${stranded.move}</small>`);
		// the opened Build says the Cause with the whole reason
		expect(rowOf(page, '8', 1)).toContain(
			`<span class="said"><b>${machine.label}:</b> git commit failed: error: 1Password: agent returned an error</span>`
		);
		// the stacked line holds the same words in its title cell, which only a phone shows
		expect(lineOf(page, '8')).toContain(`<small class="fmove">${machine.move}</small>`);
	});

	it('keeps the Showing line after More filters, so its menus open beneath it and setting a filter moves nothing before it', async () => {
		world();
		await open();
		const count =
			/<div class="fleetcount chips">(.*?)<\/div><section class="shelf"/.exec(await get())?.[1] ??
			'';
		// the Showing line and Clear filters come after it, so setting a filter moves nothing before it
		expect(count).toMatch(
			/<\/details><p class="meta"><span data-fshown><\/span> <button type="button" class="fclear" data-fclear hidden>Clear filters<\/button><\/p>$/
		);
	});

	it('explains its marks nowhere on the page, as How this works does, and has words for filters that leave no line', async () => {
		world();
		await open();
		const page = await get();
		expect(page).not.toContain('fleetkey');
		expect(page).not.toContain('About the Fleet');
		expect(page).toContain(
			'<p class="empty fnone" data-fnone hidden>No Feature matches these filters. <button type="button" class="fclear" data-fclear>Clear filters</button></p>'
		);
		// the Article names each state a run of marks draws, and the keys that move between the lines
		const article = readFileSync(join(process.cwd(), 'docs', 'articles', 'fleet.md'), 'utf8');
		for (const word of [
			'Queued',
			'Building',
			'Handed back',
			'Draft opened',
			'Failed',
			'Stopped',
			'Paused'
		])
			expect(article).toContain(`**${word}**`);
		expect(article).toContain('**j** and **k** (or the up and down arrows');
	});

	it('counts Features in the health strip by their latest Build, so three failures of one Feature count once', async () => {
		const fault = (feature: string, minute: number) => {
			started(feature, minute);
			log(feature, minute + 5, {
				kind: 'fault',
				place: 'while building',
				why: 'no',
				passing: false
			});
		};
		fault('8', 0);
		fault('8', 20);
		fault('8', 40);
		await open();
		const page = await get();
		// with Failed's mark beside the figure, so the red is never all that says it
		expect(page).toMatch(
			/data-stat="failed"[^>]*><span>failed in the last 24 hours<\/span> <b><i class="bmark" data-bstate="failed" aria-hidden="true"><\/i>1<\/b>/
		);
	});

	it('counts as needing the person each Feature whose line is washed: Failed, Handed back or Stopped where the page cannot place it, Stuck or Costly', async () => {
		world();
		await open();
		const page = await get();
		// its figure beside Waiting on you's amber diamond
		expect(page).toMatch(
			/data-stat="lookat"[^>]*><span>to look at<\/span> <b><i class="held-mark" aria-hidden="true"><\/i>3<\/b>/
		);
		// a Stop puts needs a person on, so a Stopped Feature waits on the person too
		for (const f of ['2', '3', '4']) expect(lineOf(page, f)).toContain(' data-look');
		for (const f of ['1', '5', '6']) expect(lineOf(page, f)).not.toContain(' data-look');
	});

	describe('to look at, by where each Feature stands', () => {
		const build = (feature: string, state: Build['state']): Build => ({
			feature,
			title: `Feature ${feature}`,
			kind: 'build',
			state,
			nth: 1,
			startedAt: t(0),
			durationMs: 60_000,
			costUsd: 1,
			base: 'main',
			branch: null,
			lastStep: null,
			reason: 'why',
			pullUrl: null,
			lastActivityAt: null,
			sessionUsd: null,
			capUsd: null
		});
		const repo = (
			builds: Build[],
			standings: Record<string, Standing>,
			asks: string[] = []
		): FleetRepo => ({
			name: 'o/app',
			root: null,
			home: true,
			problem: null,
			compare: () => null,
			builds,
			spentTodayUsd: 0,
			standingOf: (f) => placedIn(standings[f]),
			pullAsksOf: (f) => asks.includes(f)
		});
		const count = (r: FleetRepo) =>
			toLookAtOf({ repos: [r], now: at, limits: DEFAULT_FLEET_LIMITS });

		it('names the repo in each id where its lists span repos, but in no bare number under another repo, whose Home repo nothing says', () => {
			const drawn = (r: FleetRepo) =>
				String(
					fleetPanel({
						repos: [r],
						standingWords: {
							shelf: 'Shelf',
							queue: 'Queue',
							building: 'Building',
							waiting: 'Waiting on you',
							pull: 'Pull request',
							merged: 'Merged'
						},
						links: { ...NO_LINKS, named: namedIn('o/app') },
						now: at,
						limits: DEFAULT_FLEET_LIMITS
					})
				);
			const ids = (html: string) =>
				[...html.matchAll(/<td class="col-id">([^<]*)</g)].map((m) => m[1]).sort();
			const builds = [build('1', 'failed'), build('o/other#2', 'failed')];
			const r = repo(builds, { '1': 'waiting', 'o/other#2': 'waiting' });
			expect(ids(drawn(r))).toEqual(['app#1', 'other#2']);
			expect(ids(drawn({ ...r, name: 'o/other', home: false }))).toEqual(['#1', 'other#2']);
		});

		it('counts what Today’s Your move counts: Waiting on you, and a pull request that asks more than a review', () => {
			const r = repo(
				[
					build('1', 'handedBack'),
					build('2', 'handedBack'),
					build('3', 'stopped'),
					build('4', 'paused')
				],
				{ '1': 'waiting', '2': 'pull', '3': 'waiting', '4': 'waiting' },
				[]
			);
			// 2's pull request asks only a review of the person, so it does not need them
			expect(count(r)).toBe(3);
			expect(count({ ...r, pullAsksOf: () => true })).toBe(4);
		});

		it('takes two folders of one repo as one repo, in the order first met', () => {
			const [one, two] = [repo([], {}), { ...repo([], {}), root: '/clone', home: false }];
			const other = { ...repo([], {}), name: 'o/other', home: false };
			expect(reposByName([one, other, two])).toEqual([[one, two], [other]]);
			expect(reposByName([])).toEqual([]);
		});

		it('counts a Failed Feature until it is back in the Queue or building, and nothing that waits in the Queue', () => {
			const r = repo(
				[build('1', 'failed'), build('2', 'failed'), build('3', 'queued'), build('4', 'stopped')],
				{ '1': 'pull', '2': 'queue', '3': 'queue', '4': 'queue' }
			);
			expect(count(r)).toBe(1);
			const panel = String(
				fleetPanel({
					repos: [r],
					standingWords: {
						shelf: 'Shelf',
						queue: 'Queue',
						building: 'Building',
						waiting: 'Waiting on you',
						pull: 'Pull request',
						merged: 'Merged'
					},
					links: NO_LINKS,
					now: at,
					limits: DEFAULT_FLEET_LIMITS
				})
			);
			expect(panel).toMatch(/data-feature="1"[^>]* data-look/);
			expect(panel).not.toMatch(/data-feature="2"[^>]* data-look/);
		});
	});

	it('makes the strip’s Building, Queued and to look at counts into switches that show only those Features', async () => {
		world();
		await open();
		const page = await get();
		expect(page).toContain(
			'<button type="button" class="stat" data-stat="building" data-fchip="building" aria-pressed="false">'
		);
		expect(page).toContain(
			'<button type="button" class="stat" data-stat="queued" data-fchip="queued" aria-pressed="false">'
		);
		// named for what it counts, which is not the header's "your move"
		expect(page).toContain(
			'<button type="button" class="stat look" data-stat="lookat" data-flook aria-pressed="false" data-ask title="Features in Your move, or whose latest Build Failed, or that are Stuck or Costly"><span>to look at</span>'
		);
		// the switches stand in a group of their own, apart from the two facts that are no switch
		const strip =
			/<div class="ftoggles"[^>]*>(.*?)<\/div><div class="facts">(.*?)<\/div><\/div>/.exec(page);
		expect(strip?.[1]).toContain('data-flook');
		expect(strip?.[1]).toContain('data-fchip="queued"');
		expect(strip?.[2]).toContain('data-stat="failed"');
		expect(strip?.[2]).toContain('data-stat="spent"');
		expect(strip?.[2]).not.toContain('<button');
	});

	it('says under a Failed or Handed back Feature’s title why its latest Build ended, in place of its kind', async () => {
		world();
		await open();
		const page = await get();
		const titleCell = (f: string) =>
			/<td class="col-title">(.*?)<\/td>/.exec(lineOf(page, f))?.[1] ?? '';
		expect(titleCell('2')).toContain(
			'<small class="why" title="out of budget"><b>Cause unknown:</b> out of budget</small>'
		);
		expect(titleCell('3')).toContain(
			'<small class="why" title="the Preflight asked 2 questions"><b>Cause unknown:</b> the Preflight asked 2 questions</small>'
		);
		// a later Build names its kind; a first Build from the Go says nothing the run of marks does not
		expect(titleCell('1')).toContain('<small>Pull-check fix, 2nd Build</small>');
		expect(titleCell('5')).not.toContain('<small');
	});

	it('shows a Building row’s clock and the Session’s latest Tool call, and a Queued one with no time or cost', async () => {
		world();
		await open();
		const page = await get();
		const live = rowOf(page, '5', 1);
		expect(live).toContain(`<time data-since="${t(90)}"></time>`);
		expect(live).toContain('<code class="clip" title="Bash: npm test">Bash: npm test</code>');
		const queued = rowOf(page, '6', 1);
		expect(lineOf(page, '6')).toContain('Waits for a Slot');
		// its open button names it by id and title to a screen reader
		expect(lineOf(page, '6')).toContain('aria-label="Show the 1 Build of #6, Waits for a Slot"');
		expect(queued).not.toContain('<time');
		expect(queued).toContain('<td class="cost"></td>');
	});

	it('says on a Feature’s line when its latest Build ended, or how long it has run, under When', async () => {
		world();
		await open();
		const page = await get();
		expect(page).toContain('<th class="col-time">When</th>');
		// one that ended today says how long ago, which the page counts, with the day and time in its tooltip; one that ended before today says the day and time
		const ended = /<td class="col-time">(.*?)<\/td>/.exec(lineOf(page, '2'))?.[1] ?? '';
		const end = /datetime="([^"]+)"/.exec(ended)?.[1] ?? '';
		expect(end).not.toBe('');
		if (new Date(end).toDateString() === at.toDateString())
			expect(ended).toBe(
				`<time data-since="${end}" data-ago datetime="${end}" title="${stampText(end)}"></time>`
			);
		else expect(ended).toBe(`<time datetime="${end}">${stampText(end)}</time>`);
		expect(lineOf(page, '5')).toContain(
			`<td class="col-time">running <time data-since="${t(90)}"></time></td>`
		);
	});

	it('sets Open every Feature beside the count, apart from the filters', async () => {
		world();
		await open();
		const page = await get();
		// in words that say what its press does: it shows every Feature's Builds, and once pressed hides them
		expect(page).toContain(
			'<div class="fleetcount chips"><p class="meta">6 Features in play</p><button type="button" data-fall>Show every Feature\'s Builds</button>'
		);
		const filters = /<details class="fleetfilters".*?<\/details>/.exec(page)?.[0] ?? '';
		expect(filters).not.toBe('');
		expect(filters).not.toContain('data-fall');
	});

	it('shows each Feature’s Standing beside its latest Build’s state, and why it stands there', async () => {
		world();
		await open();
		const page = await get();
		const standing = (feature: string) => standingText(lineOf(page, feature));
		expect(standing('1')).toBe("Pull request · its draft's state is not read yet");
		expect(standing('2')).toBe('Waiting on you · its last Build failed and it has no Go');
		// with no Tracker read, a Handed back or Stopped Feature is on no Mat, and its line says so and why, never a blank cell
		expect(standing('3')).toBe('Not on the Board · the Tracker is not read yet');
		expect(standing('4')).toBe('Not on the Board · the Tracker is not read yet');
		// Pull request links its draft, the newest a Build names, so a move made on it is one click from the line
		expect(/<td class="col-state">(.*?)<\/td>/.exec(lineOf(page, '1'))?.[1]).toMatch(
			/^<span class="sword"><a class="ext" href="[^"]+" target="_blank" rel="noreferrer noopener" title="Open the pull request">Pull request<span class="sr"> \(opens in a new tab\)<\/span><\/a><\/span> <small class="sreason">· its draft&#39;s state is not read yet<\/small>$/
		);
		// where the Standing says what the state says already (Building, Queue) its cell is blank, so the column says only what differs
		expect(standing('5')).toBeUndefined();
		expect(standing('6')).toBeUndefined();
		expect(lineOf(page, '5')).toContain('data-standing="building"');
		expect(lineOf(page, '6')).toContain('data-standing="queue"');
		expect(rowOf(page, '2', 1)).toContain('data-standing="waiting"');
	});

	// a Feature whose draft a person merged after its Pull-check fix gave up, so its latest Build is Handed back; one whose latest Build opened its draft; and, unless `alone`, one that failed
	async function settled(alone: boolean) {
		const host = new FakeCodeHost();
		const pull = await host.createDraft({
			title: 'Feature 12',
			head: 'factory/12-x',
			base: 'main',
			body: `Nightjar built #12.\n\n${featureMarker('12')}`
		});
		started('12', 0);
		log('12', 20, { kind: 'pullOpened', url: pull.url, created: true });
		log('12', 40, {
			kind: 'pullFix',
			round: 2,
			rounds: 2,
			failing: [],
			end: 'gaveUp',
			why: 'the checks still fail'
		});
		host.merge(pull, new Date(at.getTime() - 24 * 60 * 60_000).toISOString());
		started('13', 0);
		log('13', 30, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/13', created: true });
		if (!alone) {
			started('14', 0);
			log('14', 12, { kind: 'fault', place: 'while building', why: 'no', passing: false });
		}
		const mine = new FakeTracker('ann', () => at);
		mine.add({ id: '12', title: 'Twelve', assignees: ['ann'], open: false });
		await open({
			tracker: () => readUpcoming({ tracker: mine, person: 'ann' }, () => at),
			codeHost: () => Promise.resolve(host)
		});
	}

	it('lists no Feature whose latest Build opened its draft or whose draft merged: those are settled, and the Board shows them', async () => {
		await settled(false);
		// the merged one drops once its Standing reads Merged from the Code host
		await vi.waitFor(async () => {
			expect(await get()).toContain('<p class="meta">1 Feature in play</p>');
		});
		const page = await get();
		expect(lineOf(page, '14')).toContain('Failed');
		for (const f of ['12', '13']) {
			expect(lineOf(page, f)).toBe('');
			expect(fleetOf(page)).not.toContain(`data-fbuilds="o/app ${f}"`);
			// nor do the filter menus offer it
			expect(fleetOf(page)).not.toContain(`<option value="${f}">`);
		}
		expect(rowsIn(page)).toBe(1);
	});

	it('says nothing is in play when every Feature is settled', async () => {
		await settled(true);
		await vi.waitFor(async () => {
			expect(await get()).toContain(
				'<p class="empty">Nothing in play: no Feature is building, queued or waiting on you. Drafts opened and merged are on the Board.</p>'
			);
		});
		const page = await get();
		expect(rowsIn(page)).toBe(0);
		expect(page).not.toContain('<p class="empty">no Builds yet</p>');
		expect(page).not.toContain('<div class="fleetcount');
		expect(page).not.toContain('<details class="fleetfilters"');
	});

	it('folds the Started, Feature, Base and Sweep menus behind More filters, in the count’s row, and offers no Repo menu with one repo', async () => {
		world();
		await open();
		const page = await get();
		const count =
			/<div class="fleetcount chips">(.*?)<\/div><section class="shelf"/.exec(page)?.[1] ?? '';
		expect(count).toContain(
			'<details class="fleetfilters" data-key="fleet-filters"><summary data-fold="fleet-filters">More filters</summary><div class="chips">'
		);
		expect(count).toContain(
			'<p class="meta"><span data-fshown></span> <button type="button" class="fclear" data-fclear hidden>Clear filters</button></p>'
		);
		const folded = /<details class="fleetfilters".*?<\/details>/.exec(count)?.[0] ?? '';
		for (const menu of ['range', 'feature', 'base'])
			expect(folded).toContain(`data-ffilter="${menu}"`);
		// one repo has nothing to pick
		expect(folded).not.toContain('data-ffilter="repo"');
		// the fold starts shut, and no menu stands outside it
		expect(folded).not.toContain(' open');
		expect(fleetOf(page).split(folded).join('')).not.toContain('data-ffilter=');
	});

	it('marks what stands in a Pull request Feature’s draft beside its Standing, worst first, as the other views draw it', async () => {
		const host = new FakeCodeHost();
		const pull = await host.createDraft({
			title: 'Feature 12',
			head: 'factory/12-x',
			base: 'main',
			body: `Nightjar built #12.\n\n${featureMarker('12')}`
		});
		host.setChecks(pull, {
			pending: false,
			failed: [{ check: 'CI / test', job: 'test', step: 'run', logTail: '' }]
		});
		host.setConflict(pull, 'yes');
		started('12', 0);
		log('12', 20, { kind: 'pullOpened', url: pull.url, created: true });
		// handed back after its draft opened, so it is still in play on the Fleet
		log('12', 10, { kind: 'handed', to: 'human', why: 'the conflict needs a person' });
		const mine = new FakeTracker('ann', () => at);
		mine.add({ id: '12', title: 'Twelve', assignees: ['ann'] });
		await open({
			tracker: () => readUpcoming({ tracker: mine, person: 'ann' }, () => at),
			codeHost: () => Promise.resolve(host)
		});
		await vi.waitFor(async () => {
			expect(lineOf(await get(), '12')).toContain('class="pf cf"');
		});
		const cell = /<td class="col-state">[^]*?<\/td>/.exec(lineOf(await get(), '12'))?.[0] ?? '';
		expect(cell).toMatch(
			// what stands in the pull request's way comes straight after the word, before the prose of why; the word links its draft
			/^<td class="col-state"><span class="sword">(?:Pull request|<a class="ext"[^>]*>Pull request<span class="sr"> \(opens in a new tab\)<\/span><\/a>)<\/span> <span class="pfs"><span class="pf cf"><svg class="fm"[^]*?<\/svg>conflict<\/span> <span class="pf chk red"><svg class="fm"[^]*?<\/svg>Pull checks red<\/span><\/span> <small class="sreason">· its draft is open and nothing waits on it<\/small><\/td>$/
		);
	});

	it('says a Handed back Feature that carries needs a person with its pull request open stands in Pull request for that', async () => {
		const host = new FakeCodeHost();
		const pull = await host.createDraft({
			title: 'Feature 12',
			head: 'factory/12-x',
			base: 'main',
			body: `Nightjar built #12.\n\n${featureMarker('12')}`
		});
		started('12', 0);
		log('12', 20, { kind: 'pullOpened', url: pull.url, created: true });
		log('12', 30, { kind: 'handed', to: 'human', why: 'the Review left 2 Open issues' });
		const mine = new FakeTracker('ann', () => at);
		mine.add({ id: '12', title: 'Twelve', assignees: ['ann'], signals: ['human'] });
		await open({
			tracker: () => readUpcoming({ tracker: mine, person: 'ann' }, () => at),
			codeHost: () => Promise.resolve(host)
		});
		await vi.waitFor(async () => {
			expect(standingText(lineOf(await get(), '12'))).toMatch(
				/^Pull request · it carries needs a person and its pull request is open\b/
			);
		});
	});

	it('says why a Failed Feature stands where its Signal puts it, and why a closed one is on no Mat', async () => {
		const failed = (feature: string) => {
			started(feature, 0);
			log(feature, 12, { kind: 'fault', place: 'while building', why: 'no', passing: false });
		};
		failed('14');
		failed('15');
		started('16', 0);
		log('16', 5, { kind: 'handed', to: 'needsInfo', why: 'asked' });
		const mine = new FakeTracker('ann', () => at);
		mine.add({ id: '14', title: 'Fourteen', assignees: ['ann'], signals: ['go'] });
		mine.add({ id: '15', title: 'Fifteen', assignees: ['ann'], signals: ['needsInfo'] });
		mine.add({ id: '16', title: 'Sixteen', assignees: ['ann'], open: false });
		await open({ tracker: () => readUpcoming({ tracker: mine, person: 'ann' }, () => at) });
		await vi.waitFor(async () => {
			expect(standingText(lineOf(await get(), '15'))).toBe(
				'Waiting on you · it carries needs info'
			);
		});
		const page = await get();
		expect(standingText(lineOf(page, '16'))).toBe(
			'Not on the Board · the Tracker does not list it'
		);
		// the Go puts a Queued Build after the Failed one, and a Queued Build in the Queue says nothing the state does not
		expect(lineOf(page, '14')).toContain('data-lstate="queued"');
		expect(lineOf(page, '14')).toContain('data-standing="queue"');
		expect(standingText(lineOf(page, '14'))).toBeUndefined();
	});

	it('names its two axes: the switches’ lead-in and each column head’s sentence', async () => {
		world();
		await open();
		const page = await get();
		// to look at reads the Standing too, so it stands before the lead-in; the Build switches follow it
		expect(page).toMatch(
			/<div class="ftoggles" role="group" aria-label="Show only the Features that"><button[^>]*data-stat="lookat"[\s\S]*?<\/button><span class="chips-label" title="How Nightjar&#39;s last piece of work on this Feature ended">Latest Build:<\/span><button[^>]*data-stat="building"/
		);
		expect(page).toContain(
			'<th title="How Nightjar&#39;s last piece of work on this Feature ended">Latest Build</th>'
		);
		expect(page).toContain(
			'<th title="Where the Feature is now: its Mat on the Board">Standing</th>'
		);
	});

	it('opens the Feature’s Logbook at the Build, links its draft, and while it builds its branch’s compare view', async () => {
		world();
		await open();
		const page = await get();
		const fix = rowOf(page, '1', 2);
		expect(fix).toContain('href="/features/1?from=fleet#build-2"');
		expect(fix).toContain('href="https://github.com/o/app/pull/9"');
		// a Build that ended has no compare view
		expect(fix).not.toContain('/compare/');
		const live = rowOf(page, '5', 1);
		expect(live).toContain('href="/features/5?from=fleet#build-1"');
		expect(live).toContain('href="https://github.com/o/app/compare/main...factory/5"');
		expect(live).not.toContain('pull request</a>');
	});

	it('names a Build that recorded no title by its Feature’s title on the Tracker, else by its id, never by the word Logbook', async () => {
		world();
		const mine = new FakeTracker('ann', () => at);
		mine.add({ id: '3', title: 'Audit log', assignees: ['ann'], signals: ['needsInfo'] });
		await open({ tracker: () => readUpcoming({ tracker: mine, person: 'ann' }, () => at) });
		await vi.waitFor(async () => {
			expect(lineOf(await get(), '3')).toContain('>Audit log</a>');
		});
		const page = await get();
		// one with no title known says so in Muted, not its id a second time beside the id's own cell
		expect(lineOf(page, '2')).toContain(
			'<span class="clip" title="#2: title not read yet"><a class="open" href="/features/2?from=fleet" title="Open the Logbook of #2"><span class="untitled">title not read yet</span></a></span>'
		);
		expect(lineOf(page, '2')).not.toContain('>#2</a></span>');
		for (const feature of ['1', '2', '3', '4', '5', '6'])
			expect(lineOf(page, feature)).not.toContain('>Logbook</a>');
	});

	it("names a Build in a Slot's Workflow Steps beside its Feature's title, each by its mark, how each stands in words", async () => {
		started('5', 90);
		log(
			'5',
			100,
			{ kind: 'stepVerdict', workflow: 'w', step: 'lint', verdict: 'done', left: [] },
			{ ticket: '1' }
		);
		const file = new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(ledgerPath(root)),
			now: () => at,
			pid: 42,
			dailyUsd: 20
		});
		file.doing({
			...building('5', null),
			step: 'step',
			stepName: 'docs',
			ticket: null,
			tickets: [{ id: '1', title: 'One', state: 'built' }],
			workflow: {
				name: 'w',
				steps: [
					{ name: 'docs', point: 'afterAllTickets' },
					{ name: 'lint', point: 'afterEachTicket' }
				]
			}
		});
		await open();
		const line = lineOf(await get(), '5');
		// folded to the running Step and where it is among them, those after each Ticket first, as a build runs them; each in its tooltip and for a screen reader
		expect(line).toContain(
			'<small class="why fsteps" title="lint done on 1 of 1 Tickets, docs running now"><span class="wfrow wf-live"><svg class="wf-mark"'
		);
		expect(line).toContain(
			'docs</span>, <span class="stepof">Step 2 of 2</span><span class="sr">: lint done on 1 of 1 Tickets, docs running now</span></small>'
		);
		// in the Standing cell, which says nothing of a Building Feature, so the title keeps its room
		expect(line).toContain('<td class="col-steps"><small class="why fsteps"');
	});

	it('is a title and an id as text, never markup', async () => {
		const file = new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(ledgerPath(root)),
			now: () => at,
			pid: 42,
			dailyUsd: 20
		});
		file.doing(building('5', null));
		file.refreshed([{ id: '7', title: 'CSV <export>' }], { items: [], trackerCannotList: false });
		await open();
		const page = await get();
		expect(lineOf(page, '7')).toContain('CSV &#60;export&#62;');
		expect(page).not.toContain('<export>');
	});

	it('numbers the decisions that open a Build on the Logbook page as the Fleet numbers the Builds, so each row lands on its own', async () => {
		world();
		await open();
		const book = await get('/features/1');
		expect(book).toMatch(/<li class="decision buildStarted" id="build-1" tabindex="-1">/);
		expect(book).toMatch(/<li class="decision pullFix" id="build-2" tabindex="-1">/);
		expect(book).not.toContain('id="build-3"');
		// a decision that opens none has no anchor
		expect(book).not.toMatch(/<li class="decision pullOpened" id=/);
	});
});

describe('a Build that waits to run a command', () => {
	it('is never Stuck while it waits, and is Stuck only 10 minutes after the wait ends with nothing said', () => {
		let clock = new Date(at.getTime() - 5 * 3_600_000);
		const file = new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(ledgerPath(root)),
			now: () => clock,
			pid: 42,
			dailyUsd: 20
		});
		file.doing({ ...building('1', null), startedAt: clock.toISOString() });
		const troubles = (now: Date) =>
			readBuilds(root, readFactory(root, { now: () => now, alive: () => true }), {}).flatMap((b) =>
				troublesOf(b, now, DEFAULT_FLEET_LIMITS)
			);
		expect(troubles(at)).toEqual(['stuck']);

		file.waiting('1', { run: 'check', on: 'turn', ahead: 2 });
		expect(troubles(new Date(at.getTime() + 24 * 3_600_000))).toEqual([]);

		clock = at;
		file.waiting('1', null);
		expect(troubles(new Date(at.getTime() + 9 * 60_000))).toEqual([]);
		expect(troubles(new Date(at.getTime() + 10 * 60_000))).toEqual(['stuck']);
	});
});

// The clock is `at`, 12:00; `t(m)` is minute m after 09:00, so `t(180)` is `at`
describe('the Fleet puts problems first', () => {
	const slots = () =>
		new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(ledgerPath(root)),
			now: () => at,
			pid: 42,
			dailyUsd: 20
		});

	// a Transcript last written at minute `minute`
	const touch = (name: string, minute: number) => {
		mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
		const file = join(root, '.factory', 'logs', `${name}.jsonl`);
		writeFileSync(file, '{}\n');
		const when = new Date(t(minute));
		utimesSync(file, when, when);
	};

	// a Build in a Slot that began at `began`, whose Logbook last wrote at `entry`, whose log last wrote at `logged`, and whose Ticket's Sessions have cost `spent` dollars
	function live(
		file: StatusFile,
		feature: string,
		o: { began: number; entry?: number; logged: number; spent?: number }
	) {
		started(feature, o.entry ?? o.began);
		touch(`s-${feature}`, o.logged);
		file.doing({
			...building(feature, `s-${feature}`),
			ticket: '9',
			startedAt: t(o.began),
			featureStartedAt: t(o.began)
		});
		if (o.spent !== undefined)
			record(ledgerPath(root), {
				at: t(o.began + 1),
				repo: 'o/app',
				feature,
				ticket: '9',
				branch: `factory/${feature}`,
				step: 'build',
				session: `l-${feature}`,
				costUsd: o.spent,
				outcome: 'ok'
			});
	}

	// the Features in the order their lines are drawn
	const order = (html: string) =>
		[
			...html.matchAll(
				/<tr class="fline" data-fline="[^"]*" data-lstate="[^"]*" data-repo="[^"]*" data-feature="([^"]*)"/g
			)
		].map((m) => m[1]);
	const troubles = (html: string, feature: string) =>
		/data-trouble="([^"]*)"/.exec(rowOf(html, feature, 1))?.[1] ?? null;

	it('orders the rows that need the person first, those that spend money now (Costly, Stuck) before Failed, Handed back and Stopped; then Building, Queued, then the rest newest first', async () => {
		// the rest: a Build paused at minute 40 and a Build a person stopped at minute 20
		started('27', 40);
		log('27', 50, { kind: 'paused', why: 'the daily cap' });
		started('28', 20);
		log('28', 25, { kind: 'thrownAway', branch: null, why: STOPPED_BY_A_PERSON });
		started('22', 0);
		log('22', 5, { kind: 'handed', to: 'needsInfo', why: 'the Preflight asked 2 questions' });
		started('21', 0);
		log('21', 12, { kind: 'fault', place: 'while building', why: 'out of budget', passing: false });
		const file = slots();
		live(file, '25', { began: 175, logged: 178 });
		live(file, '24', { began: 170, logged: 178, spent: 13 });
		live(file, '23', { began: 100, logged: 150 });
		file.refreshed([{ id: '26', title: 'Waits for a Slot' }], {
			items: [],
			trackerCannotList: false
		});
		await open();
		const page = await get();
		expect(order(page)).toEqual(['24', '23', '21', '22', '28', '25', '26', '27']);
		expect(troubles(page, '23')).toBe('stuck');
		expect(troubles(page, '24')).toBe('costly');
		for (const plain of ['21', '22', '25', '26', '27', '28'])
			expect(troubles(page, plain)).toBeNull();
	});

	it('puts the Failed before the Handed back whatever their times, the latest to begin first within each', async () => {
		started('31', 10);
		log('31', 20, { kind: 'fault', place: 'while building', why: 'old', passing: false });
		started('32', 90);
		log('32', 95, { kind: 'fault', place: 'while building', why: 'new', passing: false });
		started('33', 100);
		log('33', 105, { kind: 'handed', to: 'human', why: 'newest' });
		await open();
		expect(order(await get())).toEqual(['32', '31', '33']);
	});

	it('keeps the Queued in the order the Queue holds them', async () => {
		const file = slots();
		// the Queue shows while the run is on, so one Build is in a Slot
		live(file, '43', { began: 175, logged: 178 });
		file.refreshed(
			[
				{ id: '42', title: 'Second by number, first in the Queue' },
				{ id: '41', title: 'First by number' }
			],
			{ items: [], trackerCannotList: false }
		);
		await open();
		expect(order(await get())).toEqual(['43', '42', '41']);
	});

	describe('Stuck', () => {
		it('is a Building Build that wrote no Logbook entry and no Transcript line for 10 minutes, by default', async () => {
			const file = slots();
			// 11 minutes without a line or an entry; 10, exactly; 9
			live(file, '51', { began: 100, logged: 169 });
			live(file, '52', { began: 100, logged: 170 });
			live(file, '53', { began: 100, logged: 171 });
			await open();
			const page = await get();
			expect(troubles(page, '51')).toBe('stuck');
			expect(troubles(page, '52')).toBe('stuck');
			expect(troubles(page, '53')).toBeNull();
			expect(rowOf(page, '51', 1)).toContain(
				'<i class="tmark" data-trouble="stuck" aria-hidden="true"></i>Stuck</span>'
			);
		});

		it('is never a long Build that moves: a line or a Logbook entry within the time keeps it Building', async () => {
			const file = slots();
			// two hours old, its Transcript written a minute ago
			live(file, '54', { began: 60, logged: 179 });
			// its Transcript silent for 40 minutes, its Logbook written 5 minutes ago
			live(file, '55', { began: 100, entry: 175, logged: 140 });
			await open();
			const page = await get();
			expect(troubles(page, '54')).toBeNull();
			expect(troubles(page, '55')).toBeNull();
			expect(rowOf(page, '54', 1)).toContain('Building');
		});

		it('counts from the start of its step when it has written nothing at all', async () => {
			const file = slots();
			started('56', 100);
			file.doing({ ...building('56', null), startedAt: t(100), featureStartedAt: t(100) });
			started('57', 175);
			file.doing({ ...building('57', null), startedAt: t(175), featureStartedAt: t(175) });
			await open();
			const page = await get();
			expect(troubles(page, '56')).toBe('stuck');
			expect(troubles(page, '57')).toBeNull();
		});

		it('takes the time from the person’s own config', async () => {
			const file = slots();
			live(file, '58', { began: 100, logged: 169 });
			live(file, '59', { began: 100, logged: 140 });
			let stuckMs = 30 * 60_000;
			await open({ limits: () => ({ stuckMs, costlyShare: 0.8 }) });
			const page = await get();
			expect(troubles(page, '58')).toBeNull();
			expect(troubles(page, '59')).toBe('stuck');
			expect(rowOf(page, '59', 1)).toContain(
				'title="No Logbook entry or Transcript line for 30m 00s or more"'
			);
			// a time changed while the page is up holds for the next drawing
			stuckMs = 10 * 60_000;
			expect(troubles(await get(), '58')).toBe('stuck');
		});

		it('marks no Build that is not in a Slot', async () => {
			started('60', 0);
			log('60', 10, { kind: 'fault', place: 'while building', why: 'out', passing: false });
			await open();
			expect(troubles(await get(), '60')).toBeNull();
		});
	});

	describe('Costly', () => {
		it('is a Building Build whose running work has passed 80% of its cap, by default', async () => {
			const file = slots();
			// of the $15 a Ticket may cost: $13 is 87%, $12 is exactly 80%, $11 is 73%
			live(file, '61', { began: 170, logged: 178, spent: 13 });
			live(file, '62', { began: 170, logged: 178, spent: 12 });
			live(file, '63', { began: 170, logged: 178, spent: 11 });
			await open();
			const page = await get();
			expect(troubles(page, '61')).toBe('costly');
			expect(troubles(page, '62')).toBeNull();
			expect(troubles(page, '63')).toBeNull();
			expect(rowOf(page, '61', 1)).toContain(
				'<i class="tmark" data-trouble="costly" aria-hidden="true"></i>Costly</span>'
			);
			expect(rowOf(page, '61', 1)).toContain(
				'title="The running work has cost about $13.00 of its $15.00 cap, the Session in flight estimated from its Transcript: more than 80%"'
			);
		});

		it('takes the share from the person’s own config', async () => {
			const file = slots();
			live(file, '64', { began: 170, logged: 178, spent: 8 });
			live(file, '65', { began: 170, logged: 178, spent: 5 });
			await open({ limits: () => ({ stuckMs: 10 * 60_000, costlyShare: 0.5 }) });
			const page = await get();
			expect(troubles(page, '64')).toBe('costly');
			expect(troubles(page, '65')).toBeNull();
		});

		it('reads the cap of the step from the repo’s factory.json: a Pull-check fix gets its own', async () => {
			writeFileSync(
				join(root, 'factory.json'),
				JSON.stringify({
					tracker: { type: 'github', repo: 'o/app' },
					codeHost: { type: 'github', repo: 'o/app' },
					check: 'npm run check',
					allowedCommands: ['npm run check'],
					pullChecks: { fixUsd: 2 }
				})
			);
			const file = slots();
			// a Pull-check fix in a Slot has no Logbook entry until it ends, so this Feature's one Build is the fix
			touch('s-66', 178);
			file.doing({
				...building('66', 's-66'),
				ticket: null,
				step: 'pullChecks',
				startedAt: t(170),
				featureStartedAt: t(150)
			});
			record(ledgerPath(root), {
				at: t(172),
				repo: 'o/app',
				feature: '66',
				ticket: null,
				branch: 'factory/66',
				step: 'pullChecks',
				session: 'fix-66',
				costUsd: 1.7,
				outcome: 'ok'
			});
			await open();
			expect(troubles(await get(), '66')).toBe('costly');
		});

		it('is none for a Build whose Sessions have cost nothing yet', async () => {
			const file = slots();
			live(file, '67', { began: 170, logged: 178 });
			await open();
			expect(troubles(await get(), '67')).toBeNull();
		});
	});

	it('shows a Build both Stuck and Costly with both marks, ranked as Costly', async () => {
		const file = slots();
		live(file, '71', { began: 100, logged: 140, spent: 14 });
		live(file, '72', { began: 100, logged: 140 });
		live(file, '73', { began: 170, logged: 178, spent: 14 });
		await open();
		const page = await get();
		expect(troubles(page, '71')).toBe('stuck costly');
		expect(order(page)).toEqual(['73', '71', '72']);
	});

	it('draws no Key: each state and trouble says its word beside its mark', async () => {
		world();
		await open();
		const page = await get();
		expect(fleetOf(page)).not.toContain('A Build in a Slot that is:');
		expect(fleetOf(page)).not.toContain('fleetlegend');
	});

	it('draws no shelf heading over the one repo: the run header names it and the strip holds its spend', async () => {
		world();
		await open();
		const page = await get();
		expect(page).toMatch(
			/<section class="shelf" data-shelf="o\/app" aria-label="o\/app"><div class="scroll"/
		);
	});

	it('says under a Stuck or Costly line what was seen and what to do, in words that do not change with the clock', async () => {
		const file = slots();
		live(file, '74', { began: 100, logged: 140 });
		live(file, '75', { began: 170, logged: 178, spent: 14 });
		await open();
		const page = await get();
		const whyOf = (f: string) =>
			new RegExp(`<tr class="fwhy" data-fwhy="[^"]* ${f}"[^>]*>(.*?)</tr>`).exec(page)?.[1] ?? '';
		expect(whyOf('74')).toContain(
			'<b>Stuck:</b> nothing written to its Logbook or its Transcript for 10 minutes or more</small><small class="fmove">Open its Logbook to see what it did last, and Stop it if it hangs.</small>'
		);
		expect(whyOf('75')).toMatch(
			/<b>Costly:<\/b> about \$14\.00 of its \$[\d.]+ cap \(\d+%\), the Session in flight estimated from its Transcript<\/small><small class="fmove">Stop it now, or let it run on: at its cap Nightjar hands it back to you\.<\/small>/
		);
		// the stacked phone line holds the same words between its title and its buttons
		expect(lineOf(page, '74')).toContain('<div class="whys"><div class="whyline">');
	});

	it('adds the Session in flight to a building line’s cost, marked as estimated', async () => {
		const file = slots();
		live(file, '76', { began: 170, logged: 178, spent: 2 });
		// a million output tokens on Claude Opus 5.5 is $20
		writeFileSync(
			join(root, '.factory', 'logs', 's-76.jsonl'),
			JSON.stringify({
				type: 'assistant',
				message: { id: 'm1', model: 'claude-opus-5-5', usage: { output_tokens: 1_000_000 } }
			}) + '\n'
		);
		await open();
		const cost = /<td class="cost"([^>]*)>([^<]*)<\/td>/.exec(lineOf(await get(), '76'));
		expect(cost?.[2]).toBe('~$22.00');
		expect(cost?.[1]).toContain('the Session in flight estimated from its Transcript');
	});

	it('gives Stuck and Costly each a mark of its own shape in the stylesheet and its word beside the state in the line, so no hue tells them alone', async () => {
		const file = slots();
		live(file, '74', { began: 100, logged: 140 });
		live(file, '75', { began: 170, logged: 178, spent: 14 });
		await open();
		const page = await get();
		// Stuck an hourglass, so it never reads as Paused's two strokes
		expect(styleOf(page)).toContain('.tmark[data-trouble="stuck"] { clip-path: polygon(');
		expect(styleOf(page)).toContain(
			'.tmark[data-trouble="costly"] { background: linear-gradient(90deg'
		);
		const state = (f: string) =>
			/<td class="col-bstate"[^>]*>(.*?)<\/td>/.exec(lineOf(page, f))?.[1] ?? '';
		expect(state('74')).toContain('Building');
		expect(state('74')).toContain(
			'<i class="tmark" data-trouble="stuck" aria-hidden="true"></i>Stuck</span>'
		);
		expect(state('75')).toContain(
			'<i class="tmark" data-trouble="costly" aria-hidden="true"></i>Costly</span>'
		);
	});
});

// A Build that Failed or was Handed back names the Session that ended it and that Session's last unrecovered failure: on the Fleet's history and on the Logbook (src/ui-ended-in.spec.ts draws the same without a server).
describe('the Fleet and the Logbook say where a Build ended', () => {
	// the Session's Transcript: a check that ran red in its last Passage, so the check is the failure it did not recover from
	const transcript = (id: string, lines: readonly object[]) => {
		mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
		writeFileSync(
			join(root, '.factory', 'logs', `${id}.jsonl`),
			lines.map((l) => JSON.stringify(l)).join('\n')
		);
	};
	const redCheck = (id: string) => [
		{ type: 'assistant', message: { content: [{ type: 'text', text: 'Checking' }] } },
		{
			type: 'assistant',
			message: {
				content: [{ type: 'tool_use', id, name: 'Bash', input: { command: 'npm run check' } }]
			}
		},
		{
			type: 'user',
			message: {
				content: [{ type: 'tool_result', tool_use_id: id, content: 'Exit code 1', is_error: true }]
			}
		}
	];

	// 7: failed in a build Session that ended on a red check; 8: failed in a Session with no Transcript; 9: opened a draft
	function failures() {
		started('7', 0);
		session('7', 6, 'build', 1, 5, 'sess-7');
		log(
			'7',
			7,
			{
				kind: 'fault',
				place: 'while building Ticket #3',
				why: 'the check stayed red after 3 fix rounds',
				passing: false
			},
			{ session: 'sess-7' }
		);
		transcript('sess-7', redCheck('c'));
		started('8', 0);
		session('8', 6, 'build', 1, 5, 'sess-8');
		log(
			'8',
			7,
			{ kind: 'fault', place: 'while building Ticket #3', why: 'out of budget', passing: false },
			{ session: 'sess-8' }
		);
		started('9', 0);
		session('9', 6, 'build', 1, 5, 'sess-9');
		log('9', 9, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/9', created: true });
		transcript('sess-9', redCheck('c'));
	}

	it("links a Failed Build's row to the Session that ended it at its last unrecovered Tool call, beside the reason", async () => {
		failures();
		await open();
		const page = await get();
		const row = rowOf(page, '7', 1);
		expect(row).toContain(
			'<span class="said">the check stayed red after 3 fix rounds</span><a class="endat" href="/sessions/sess-7?from=fleet#call-1" title="Open Session sess-7 at Tool call 1">Ended in a build, at Tool call 1 (check red)</a>'
		);
	});

	it('links the Session alone, with why it has no Tool call, where its Transcript is not on this machine, and links none for a Build that ended well', async () => {
		failures();
		await open();
		const page = await get();
		expect(rowOf(page, '8', 1)).toContain(
			'<a class="endat" href="/sessions/sess-8?from=fleet" title="Open Session sess-8">Ended in a build; its Transcript is not on this machine</a>'
		);
		expect(rowOf(page, '9', 1)).not.toContain('endat');
	});

	it('says it on the Logbook, under the decision that ended the Build, and keeps the view the page was opened from', async () => {
		failures();
		await open();
		const link =
			'<a class="endat" href="/sessions/sess-7#call-1" title="Open Session sess-7 at Tool call 1">Ended in a build, at Tool call 1 (check red)</a>';
		expect(await get('/features/7')).toContain(link);
		expect(await get('/features/7?from=fleet')).toContain(
			'<a class="endat" href="/sessions/sess-7?from=fleet#call-1"'
		);
		// the page's stylesheet names the class, so look for the element
		expect(await get('/features/9')).not.toContain('<a class="endat"');
	});

	it('adds no entry to the Logbook', async () => {
		failures();
		await open();
		const file = join(root, '.factory', 'logbook', '7.jsonl');
		const before = readFileSync(file, 'utf8');
		await get();
		await get('/features/7');
		expect(readFileSync(file, 'utf8')).toBe(before);
	});
});

describe('stampText', () => {
	it('writes an instant as the page does, in plain text for a tooltip, and the stamp wraps the same words', () => {
		const iso = '2026-10-31T09:18:00.000Z';
		const text = stampText(iso);
		expect(text).not.toBe(iso);
		expect(stampHtml(iso)).toBe(`<time datetime="${iso}">${text}</time>`);
		// a time that does not read stays as it came
		expect(stampText('soon')).toBe('soon');
	});
});

describe('the Fleet’s lines, as drawn', () => {
	const now = new Date(Date.UTC(2026, 9, 30, 12, 0));
	const build = (feature: string, over: Partial<Build> = {}): Build => ({
		feature,
		title: `Feature ${feature}`,
		kind: 'build',
		state: 'failed',
		nth: 1,
		startedAt: new Date(Date.UTC(2026, 9, 30, 11, 0)).toISOString(),
		durationMs: 60_000,
		costUsd: 1,
		base: 'main',
		branch: null,
		lastStep: null,
		reason: 'why',
		pullUrl: null,
		lastActivityAt: null,
		sessionUsd: null,
		capUsd: null,
		...over
	});
	const draw = (
		builds: Build[],
		standing: Standing | Placed | null = null,
		conflictGone?: (b: Build) => boolean
	) =>
		String(
			fleetPanel({
				repos: [
					{
						name: 'o/app',
						root: null,
						home: true,
						problem: null,
						compare: () => null,
						builds,
						...(conflictGone === undefined ? {} : { conflictGone }),
						spentTodayUsd: 2,
						standingOf: () =>
							typeof standing === 'object' && standing !== null ? standing : placedIn(standing)
					}
				],
				standingWords: {
					shelf: 'Shelf',
					queue: 'Queue',
					building: 'Building',
					waiting: 'Waiting on you',
					pull: 'Pull request',
					merged: 'Merged'
				},
				links: { ...NO_LINKS, issue: (id) => `https://example.test/issues/${id}` },
				now,
				limits: DEFAULT_FLEET_LIMITS,
				actions: { goes: new Set() }
			})
		);
	const lineIn = (page: string, feature: string) =>
		page.split(`data-feature="${feature}"`)[1]?.split('</tr>')[0] ?? '';

	it('leaves the reason unsaid where the Standing follows plainly from the latest Build', () => {
		// a Handed back Build of a Feature waiting on the Signal it carries
		const handed = draw([build('1', { state: 'handedBack' })], {
			standing: 'waiting',
			because: 'signal',
			asks: 'info'
		});
		expect(lineIn(handed, '1')).toContain(
			'<td class="col-state"><span class="sword">Waiting on you</span></td>'
		);
		// a Queued Build in the Queue and a Building one in Building leave the cell blank: no word, no reason
		for (const [state, placed] of [
			['queued', { standing: 'queue', because: 'go' }],
			['building', { standing: 'building', because: 'held' }]
		] as const) {
			const line = lineIn(draw([build('1', { state })], placed), '1');
			expect(line, state).not.toContain('col-state');
			expect(line, state).not.toContain('sreason');
		}
		// a Draft opened Build has left the Fleet, so it draws no line to say anything on
		const opened = draw([build('1', { state: 'draftOpened' })], {
			standing: 'pull',
			because: 'openDraft'
		});
		expect(opened).not.toContain('data-feature="1"');
	});

	it('leaves off a Feature whose Build stopped on a merge conflict that is gone, with no Go to give', () => {
		const builds = [build('1', { state: 'handedBack', cause: 'conflict' })];
		expect(draw(builds, 'pull')).toContain('data-faction="giveGo" data-ftarget="1"');
		const gone = draw(builds, 'pull', () => true);
		expect(gone).not.toContain('data-feature="1"');
		expect(gone).not.toContain('Merge conflict');
	});

	it('keeps the line on its hand-back after a Conflict fix left that as it was (docs/adr/1601)', () => {
		const page = draw(
			[
				build('1', { state: 'handedBack', cause: 'tripwire' }),
				build('1', { kind: 'conflictFix', state: 'draftOpened', nth: 2, besideHandBack: true })
			],
			'pull'
		);
		expect(page).toContain('data-fline="o/app 1" data-lstate="handedBack"');
		expect(page).toContain('data-faction="giveGo" data-ftarget="1"');
		// its history still lists the fix
		expect(page).toContain('data-bstate="draftOpened" data-kind="conflictFix"');
	});

	it('says why where the Standing does not follow plainly from the latest Build', () => {
		// a Handed back Build of a Stranded Feature
		const stranded = draw([build('1', { state: 'handedBack' })], {
			standing: 'waiting',
			because: 'stranded'
		});
		expect(standingText(lineIn(stranded, '1'))).toBe(
			'Waiting on you · the run that took it ended without an outcome'
		);
		// a Queued Build of a Feature the page cannot place
		const unknown = draw([build('1', { state: 'queued' })], { standing: null, because: 'unknown' });
		expect(standingText(lineIn(unknown, '1'))).toBe(
			'Not on the Board · the Tracker is not read yet'
		);
	});

	it('says a Failed Feature with the Go stands in the Queue because it has the Go', () => {
		const page = draw([build('1', { state: 'failed' })], { standing: 'queue', because: 'go' });
		expect(standingText(lineIn(page, '1'))).toBe('Queue · it has the Go');
	});

	it('says a Feature with no Standing is not on the Board, and why, never a blank cell', () => {
		const page = draw([build('1', { state: 'handedBack' })], {
			standing: null,
			because: 'unlisted'
		});
		// what that can mean opens with its Builds, so the line itself stays short
		expect(page).toMatch(
			/<tr class="fbuilds"[^>]*><td [^>]*><p class="meta">[^<]*closed[^<]*<\/p><table/
		);
		expect(lineIn(page, '1')).toContain(
			'<td class="col-state"><span class="sword">Not on the Board</span> <small class="sreason">· the Tracker does not list it</small></td>'
		);
	});

	it('names the Signal a waiting Feature carries where the page knows it, and both where it does not', () => {
		const page = (asks?: 'info' | 'person') =>
			standingText(
				lineIn(
					draw([build('1')], {
						standing: 'pull',
						because: 'signalOpen',
						...(asks === undefined ? {} : { asks })
					}),
					'1'
				)
			);
		expect(page('info')).toBe('Pull request · it carries needs info and its pull request is open');
		expect(page()).toBe(
			'Pull request · it carries needs info or needs a person and its pull request is open'
		);
	});

	it('says a Feature whose pull request merged long ago is not on the Board, and when it merged', () => {
		// noon on Oct 1 where the spec runs, so the day is Oct 1 in any time zone
		const merged = new Date(2026, 9, 1, 12).toISOString();
		const text = standingText(
			lineIn(
				draw([build('1', { state: 'stopped' })], {
					standing: null,
					because: 'mergedLongAgo',
					at: merged
				}),
				'1'
			)
		);
		expect(text).toBe('Not on the Board · its pull request merged on Oct 1');
	});

	it('heads the Fleet for a screen reader, and says an id opens the Tracker in a new tab', () => {
		const page = draw([build('1')]);
		expect(page).toContain('<div class="fleet"><h2 class="sr">Fleet</h2>');
		expect(lineIn(page, '1')).toContain('#1<span class="sr"> (opens in a new tab)</span></a></td>');
	});

	it('leaves a Queued Feature’s cost blank and says a running Build’s cost is not known before its first Session ends, never $0.00', () => {
		const page = draw([
			build('1', { state: 'queued', costUsd: 0, startedAt: null }),
			build('2', { state: 'building', costUsd: 0 })
		]);
		expect(lineIn(page, '1')).toContain('<td class="cost"></td>');
		expect(lineIn(page, '2')).toContain(
			'<td class="cost"><span class="none" title="Not known until its first Session ends">—</span></td>'
		);
		expect(page).not.toContain('$0.00</td>');
	});

	it('draws the action its Cause’s move names as the one to press, and a row beneath each line for what a press says', () => {
		const page = draw([build('1', { cause: 'machine' }), build('2', { cause: 'review' })]);
		expect(lineIn(page, '1')).toMatch(/class="fact go" data-suggested data-faction="giveGo"/);
		expect(lineIn(page, '1')).not.toMatch(/class="fact take" data-suggested/);
		expect(lineIn(page, '2')).not.toContain('data-suggested');
		expect(page).toContain(
			'<tr class="fres" data-fres="o/app 1" data-repo="o/app" data-feature="1" data-nth="1" data-lstate="failed" data-look hidden><td colspan="2"></td><td colspan="6"><span class="fresult" data-fresult role="status"></span> <button type="button" class="fdismiss" data-fresdismiss hidden>Dismiss</button></td></tr>'
		);
		// the Actions cell holds only the buttons, so a long fault never grows the line
		expect(lineIn(page, '1')).not.toContain('data-fresult');
	});

	it('says why a Stopped line that waits on the person is washed, as every washed line does', () => {
		const page = draw([build('1', { state: 'stopped', reason: 'stopped by a person' })], 'waiting');
		expect(page).toContain(
			'<div class="whyline"><small class="why" title="stopped by a person"><b>Stopped:</b> stopped by a person</small><small class="fmove">Give the Go to build it again, or build it yourself.</small></div>'
		);
	});

	it('offers on the reason row Give the Go to every Feature that shares its Cause, where more than one does', () => {
		const page = draw([
			build('1', { cause: 'machine' }),
			build('2', { cause: 'machine' }),
			build('3', { cause: 'check' })
		]);
		const why = (f: string) => page.split(`data-fwhy="o/app ${f}"`)[1]?.split('</tr>')[0] ?? '';
		for (const f of ['1', '2'])
			expect(why(f)).toContain(
				'<button type="button" class="fbatch go" data-fbatch="machine" data-ftargets="1 2" data-fnamed="#1, Feature 1; #2, Feature 2" title="#1, Feature 1; #2, Feature 2">Give the Go to the 2 Features with this Cause</button>'
			);
		expect(why('3')).not.toContain('fbatch');
	});

	it('links a pull request once in a Feature’s history, on the newest Build that shows it', () => {
		const url = 'https://example.test/pull/9';
		const page = draw([build('1', { nth: 1, pullUrl: url }), build('1', { nth: 2, pullUrl: url })]);
		const history = page.split('<tr class="fbuilds"')[1] ?? '';
		expect(history.split(`href="${url}"`).length - 1).toBe(1);
		expect(history.split('data-nth="2"')[1]?.split('</tr>')[0]).toContain(`href="${url}"`);
		// the link takes Pull requests' icon and hue, as the sidebar's entry does
		expect(history).toContain(
			`<a class="act ext" href="${url}" target="_blank" rel="noreferrer noopener" title="Open the draft pull request" data-place="pull">pull request</a>`
		);
	});
});

describe('a Sweep grid’s Pull request cell', () => {
	const words = {
		shelf: 'Shelf',
		queue: 'Queue',
		building: 'Building',
		waiting: 'Waiting on you',
		pull: 'Pull request',
		merged: 'Merged'
	} as const;
	const panelWith = (rows: SweepRead['rows']) =>
		fleetPanel({
			repos: [],
			standingWords: words,
			links: NO_LINKS,
			now: new Date('2026-05-01T12:00:00Z'),
			limits: DEFAULT_FLEET_LIMITS,
			sweeps: { reads: [{ id: '70', title: 'A Sweep', rows }], fault: null }
		});
	const row = {
		title: 'Feature 1',
		repo: 'o/app',
		inSweep: true,
		draft: 'draft',
		release: null
	} as const;
	const cellOf = (page: string) => /<td class="col-checks">([^]*?)<\/td>/.exec(page)?.[1] ?? '';

	it('puts a conflict and changes requested beside the Pull checks, worst first, each as its chip', () => {
		const cell = cellOf(
			panelWith([{ ...row, feature: '1', checks: 'green', conflict: true, changes: true }])
		);
		expect(cell.replace(/<[^>]*>/g, '')).toBe('conflict changes requested Green');
		expect(cell).toMatch(/^<span class="pfs"><span class="pf cf">/);
	});

	it('heads the column Pull request, as it holds more of the pull request than its checks', () => {
		const page = panelWith([{ ...row, feature: '1', checks: null }]);
		expect(page).toContain('<th>Draft</th><th>Pull request</th><th>Release</th>');
		expect(page).not.toContain('<th>Pull checks</th>');
	});

	it('says not known where it knows none of them', () => {
		expect(cellOf(panelWith([{ ...row, feature: '1', checks: null }]))).toContain('class="none"');
	});
});

describe('the Fleet’s Sweeps fault', () => {
	it('says a lost connection in a few words, and keeps the whole fault for a hover', () => {
		const why =
			'gh could not list the Sweeps: Get "https://api.github.com/repos/o/app/issues": dial tcp 4.225.11.201:443: connect: network is unreachable';
		const page = fleetPanel({
			repos: [],
			standingWords: {
				shelf: 'Shelf',
				queue: 'Queue',
				building: 'Building',
				waiting: 'Waiting on you',
				pull: 'Pull request',
				merged: 'Merged'
			},
			links: NO_LINKS,
			now: new Date('2026-05-01T12:00:00Z'),
			limits: DEFAULT_FLEET_LIMITS,
			sweeps: { reads: [], fault: { at: '2026-05-01T11:59:00Z', why } }
		});
		const note = /<p class="fleetnote" data-sweeps-fault[^>]*>([^<]*)<\/p>/.exec(page);
		expect(note?.[1]).toBe(
			'The Sweeps could not be read: gh could not list the Sweeps: no connection to api.github.com'
		);
		expect(note?.[0]).toContain(
			'title="gh could not list the Sweeps: Get &#34;https://api.github.com'
		);
	});
});

describe('a Feature closed on the Tracker', () => {
	const now = new Date(Date.UTC(2026, 9, 30, 12, 0));
	const build = (feature: string, state: Build['state']): Build => ({
		feature,
		title: `Feature ${feature}`,
		kind: 'build',
		state,
		nth: 1,
		startedAt: new Date(Date.UTC(2026, 9, 30, 11, 0)).toISOString(),
		durationMs: 60_000,
		costUsd: 1,
		base: 'main',
		branch: null,
		lastStep: null,
		reason: 'why',
		pullUrl: null,
		lastActivityAt: null,
		sessionUsd: null,
		capUsd: null
	});
	const words = {
		shelf: 'Shelf',
		queue: 'Queue',
		building: 'Building',
		waiting: 'Waiting on you',
		pull: 'Pull request',
		merged: 'Merged'
	} as const;
	// one repo whose Tracker answers `closed` for the Features it names: true closed, false open, none where it cannot tell
	// `closed` left out, the repo has no closedOf at all
	const input = (builds: Build[], closed?: Record<string, boolean>): FleetInput => ({
		repos: [
			{
				name: 'o/app',
				root: null,
				home: true,
				problem: null,
				compare: () => null,
				builds,
				spentTodayUsd: 0,
				standingOf: () => placedIn(null),
				...(closed === undefined ? {} : { closedOf: (f: string) => closed[f] })
			}
		],
		standingWords: words,
		links: NO_LINKS,
		now,
		limits: DEFAULT_FLEET_LIMITS
	});
	const lines = (page: string) => page.split('<tr class="fline" ').length - 1;
	const lookAt = (page: string) =>
		/data-stat="lookat"[^>]*>.*?<b>(?:<i[^>]*><\/i>)?(\d+)<\/b>/.exec(page)?.[1];

	it('leaves the Fleet when its latest Build Failed, and no longer counts toward to look at', () => {
		const given = input([build('1', 'failed'), build('2', 'failed')], { '1': true, '2': false });
		const page = String(fleetPanel(given));
		expect(page).not.toContain('data-feature="1"');
		expect(page).toContain('data-feature="2"');
		expect(lines(page)).toBe(1);
		expect(lookAt(page)).toBe('1');
		expect(toLookAtOf(given)).toBe(1);
		expect(toLookAtByRepo(given).get('o/app')).toBe(1);
	});

	it('leaves the Fleet when its latest Build was Handed back, or Stopped', () => {
		const given = input([build('1', 'handedBack'), build('2', 'stopped')], {
			'1': true,
			'2': true
		});
		const page = String(fleetPanel(given));
		expect(lines(page)).toBe(0);
		expect(page).toContain('Nothing in play');
		expect(lookAt(page)).toBe('0');
		expect(toLookAtOf(given)).toBe(0);
		expect(toLookAtByRepo(given).size).toBe(0);
	});

	it('stays while it is building, queued or paused, so the person can still Stop it', () => {
		const given = input([build('1', 'building'), build('2', 'queued'), build('3', 'paused')], {
			'1': true,
			'2': true,
			'3': true
		});
		const page = String(fleetPanel(given));
		for (const f of ['1', '2', '3']) expect(page).toContain(`data-feature="${f}"`);
		expect(lines(page)).toBe(3);
	});

	it('stays where the page cannot tell whether it is open, as it does without the Tracker’s word', () => {
		const given = input([build('1', 'failed'), build('2', 'handedBack')], { '2': false });
		const page = String(fleetPanel(given));
		expect(lines(page)).toBe(2);
		expect(lookAt(page)).toBe('2');
		// a repo that names no closedOf at all cannot tell either
		const blind = input([build('1', 'failed'), build('2', 'handedBack')]);
		expect(lines(String(fleetPanel(blind)))).toBe(2);
		expect(toLookAtOf(blind)).toBe(2);
	});

	it('is offered no action away from the Fleet either, nor is one whose draft opened', () => {
		const { repos } = input(
			[build('1', 'failed'), build('2', 'failed'), build('3', 'draftOpened')],
			{
				'1': true
			}
		);
		const offers = fleetOffers(repos, new Set());
		expect(['1', '2', '3'].map(offers)).toEqual([[], ['takeOver', 'giveGo'], []]);
	});
});

describe('the Fleet over the Tracker, for a Feature closed on it', () => {
	// the Tracker the page reads, asked as the page asks it: the Features the lists hold, and the Features whose latest Build ended here
	const reads = (mine: FakeTracker) => (candidates: readonly string[], ended: readonly string[]) =>
		readUpcoming({ tracker: mine, person: 'ann' }, () => at, candidates, ended);
	const fail = (feature: string) => {
		started(feature, 0);
		log(feature, 12, { kind: 'fault', place: 'while building', why: 'no', passing: false });
	};

	it('drops a Feature whose issue is closed, whatever its latest Build, and keeps what is open or unknown', async () => {
		// 20 and 22: closed, Failed and Handed back; 21: closed as not planned, Stopped
		fail('20');
		started('21', 0);
		log('21', 6, { kind: 'thrownAway', branch: null, why: STOPPED_BY_A_PERSON });
		started('22', 0);
		log('22', 5, { kind: 'handed', to: 'human', why: 'the Preflight asked 2 questions' });
		// 23: open but another person's, so on none of the lists; 24: the Tracker knows no such issue
		fail('23');
		fail('24');
		// 25: closed while its Build runs
		started('25', 90);
		const file = new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(ledgerPath(root)),
			now: () => at,
			pid: 42,
			dailyUsd: 20
		});
		file.doing(building('25', null));
		const mine = new FakeTracker('ann', () => at);
		for (const id of ['20', '21', '22', '25'])
			mine.add({ id, title: `Closed ${id}`, assignees: ['ann'], open: false });
		mine.add({ id: '23', title: 'Not mine', assignees: ['bob'] });
		await open({ tracker: reads(mine) });
		await vi.waitFor(async () => {
			expect(lineOf(await get(), '23')).not.toBe('');
		});
		const page = await get();
		for (const f of ['20', '21', '22']) expect(lineOf(page, f)).toBe('');
		for (const f of ['23', '24', '25']) expect(lineOf(page, f)).not.toBe('');
		expect(page).toContain('<p class="meta">3 Features in play</p>');
	});

	it('lists a Feature again while the Tracker read fails, and as the Tracker says once it reads', async () => {
		fail('20');
		const mine = new FakeTracker('ann', () => at);
		mine.add({ id: '20', title: 'Closed 20', assignees: ['ann'], open: false });
		let reading = true;
		let tick = () => {};
		await open({
			tracker: (c, e) =>
				reading ? reads(mine)(c, e) : Promise.reject(new Error('gh is signed out')),
			every: (_ms, run) => {
				tick = run;
				return () => {};
			}
		});
		await vi.waitFor(async () => {
			expect(await get()).toContain('Nothing in play');
		});
		expect(lineOf(await get(), '20')).toBe('');
		// the next read fails: the lists stay as they were, but the page can no longer say the issue is closed
		reading = false;
		tick();
		await ui?.trackerRead();
		await vi.waitFor(async () => {
			expect(lineOf(await get(), '20')).not.toBe('');
		});
	});
});

describe('the words of the Fleet’s script', () => {
	it('hold those of Take it back, which it posts for the Go given from Today and the drawer', () => {
		expect(FLEET_SCRIPT.source).toContain(`const TAKE_BACK = ${JSON.stringify(TAKE_BACK_WORDS)};`);
	});
});
