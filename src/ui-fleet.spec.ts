// The Fleet of `nightjar ui`, over temporary .factory/ folders and a fake Tracker, as the page serves it over HTTP.
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { featureMarker } from './build.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTracker } from './fakes/tracker.js';
import { fileSpend, ledgerPath, record } from './ledger.js';
import { fileLogbook, type Decision } from './logbook.js';
import { STOPPED_BY_A_PERSON } from './standing.js';
import { StatusFile, type Building } from './status.js';
import { startUi, type Ui } from './ui.js';
import { readUpcoming } from './ui-tracker.js';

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
// the words of a Feature's Standing cell on its line, as a person reads them
// a line's Standing cell in words, each moment as its machine-readable `datetime` in braces, so no spec reads the host's locale
const standingText = (html: string, feature: string): string =>
	(/<td class="col-state"[^>]*>(.*?)<\/td>/.exec(lineOf(html, feature))?.[1] ?? '')
		.replace(/<time datetime="([^"]*)">.*?<\/time>/g, '{$1}')
		.replace(/<[^>]+>/g, '');

// a repo with a Build of each state and each kind
function world() {
	// 1: a build that opened a draft, then a Pull-check fix that pushed
	started('1', 0);
	session('1', 10, 'build', 1, 9);
	log('1', 30, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/9', created: true });
	session('1', 60, 'pullChecks', 0.25, 5, 'fix1');
	log(
		'1',
		60,
		{ kind: 'pullFix', round: 1, rounds: 2, failing: [], end: 'pushed' },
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
			/data-view="board">Board<\/a><a href="#table" data-view="table">Table<\/a><a href="#overview" data-view="overview">Overview<\/a><a href="#fleet" data-view="fleet">Fleet<\/a><a href="#measures" data-view="measures">Measures<\/a>/
		);
		expect(page).toContain(
			'const VIEWS = ["today","board","table","overview","fleet","measures"];'
		);
		expect(page).toContain('<div class="fleet">');
		expect(page).toContain('#panels[data-view="fleet"]');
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
		expect(page).toContain('<p class="meta">6 Features, 7 Builds</p>');
		// the Feature with two Builds draws both as its run of marks, oldest first, the latest ringed
		const run = /<span class="buildrun">(.*?)<\/span><\/td>/.exec(lineOf(page, '1'))?.[1] ?? '';
		expect([...run.matchAll(/data-bstate="(\w+)"/g)].map((m) => m[1])).toEqual([
			'draftOpened',
			'draftOpened'
		]);
		expect(run).toContain(
			'href="/features/1#build-2" aria-label="2nd Build, the latest, Pull-check fix: Draft opened"'
		);
		expect(run.split('data-last').length - 1).toBe(1);
		// each mark sits in a link the size of a fingertip, the mark itself hidden from a screen reader
		expect(run).toContain(
			'<a class="bhit" data-last href="/features/1#build-2" aria-label="2nd Build, the latest, Pull-check fix: Draft opened" title="2nd Build, the latest, Pull-check fix: Draft opened"><i class="bmark" data-bstate="draftOpened" aria-hidden="true"></i></a>'
		);
		// a Feature with one Build draws no run: its one mark would repeat the state beside it
		expect(lineOf(page, '5')).toContain('<td class="col-run"></td>');
		// its history row holds its Builds newest first, hidden until the person opens it
		const history =
			page.split('<tr class="fbuilds" data-fbuilds="o/app 1"')[1]?.split('</table>')[0] ?? '';
		expect(history.startsWith(' id="fleet-builds-')).toBe(true);
		expect(history).toContain(' hidden>');
		expect([...history.matchAll(/data-nth="(\d+)"/g)].map((m) => m[1])).toEqual(['2', '1']);
	});

	it('draws the one Build mark, by its state, in the chips, the line’s state cell, the run of marks and the Build rows, so the four change together', async () => {
		world();
		await open();
		const page = await get();
		const mark = (state: string) => `class="bmark" data-bstate="${state}" aria-hidden="true">`;
		// the chip that filters Failed
		expect(page).toContain(
			`<button type="button" data-fchip="failed" aria-pressed="false"><i ${mark('failed')}</i>Failed</button>`
		);
		// the line of a Feature whose latest Build Failed, in its state cell
		expect(lineOf(page, '2')).toContain(`<span ${mark('failed')}</span>Failed`);
		// the run of marks of the Feature with two Builds, the latest ringed by the stylesheet
		const run = /<span class="buildrun">(.*?)<\/span><\/td>/.exec(lineOf(page, '1'))?.[1] ?? '';
		expect(run).toContain(`data-last href="/features/1#build-2"`);
		expect(run).toContain(`<i ${mark('draftOpened')}</i>`);
		// the Build rows beneath a line
		expect(rowOf(page, '2', 1)).toContain(`<span ${mark('failed')}</span>Failed`);
		// one rule draws each state's glyph for every one of them: none is drawn apart for a place
		expect(page).not.toMatch(/\S \.bmark[^{]*::before/);
		expect(page).toContain(
			'.fleet .buildrun [data-last] .bmark { outline: 1.5px solid var(--ink);'
		);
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
		expect(first).toContain('<time class="took">30m 00s</time>');
		expect(first).toContain('$1.00');
		const fix = rowOf(page, '1', 2);
		expect(fix).toContain('data-kind="pullCheckFix"');
		expect(fix).toContain('Pull-check fix <small>2nd Build</small>');
		expect(fix).toContain('Draft opened');
		expect(fix).toContain('<time class="took">5m 00s</time>');
		expect(fix).toContain('$0.25');
	});

	it('says each state in words and with a mark of its own, and one line why a Build failed, was handed back or stopped', async () => {
		world();
		await open();
		const page = await get();
		const state = (feature: string, state: string, word: string, reason: string | null) => {
			const row = rowOf(page, feature, 1);
			expect(row).toContain(`data-bstate="${state}" aria-hidden="true"></span>${word}</td>`);
			if (reason !== null)
				expect(row).toContain(`<span class="clip" title="${reason}">${reason}</span>`);
		};
		state('2', 'failed', 'Failed', 'out of budget');
		state('3', 'handedBack', 'Handed back', 'the Preflight asked 2 questions');
		state('4', 'stopped', 'Stopped', STOPPED_BY_A_PERSON);
		state('5', 'building', 'Building', null);
		state('6', 'queued', 'Queued', null);
		// each state's mark has its shape in the stylesheet, so no state is told by its hue alone
		// a line glyph each (a mask over the hue, never a filled shape), each drawn differently
		const states = [
			'queued',
			'building',
			'handedBack',
			'draftOpened',
			'failed',
			'stopped',
			'paused'
		];
		const glyphs = states.map((s) => {
			const rule = page.match(
				new RegExp(`^\\.bmark\\[data-bstate="${s}"\\]::before \\{(.*)\\}$`, 'm')
			);
			expect(rule?.[1], s).toContain('mask: url("data:image/svg+xml,');
			return rule?.[1];
		});
		expect(new Set(glyphs).size).toBe(states.length);
		for (const s of states) expect(page).toContain(`.bmark[data-bstate="${s}"] { --bh: var(--`);
		expect(page).not.toMatch(/\.bmark[^{]*\{[^}]*(conic-gradient|clip-path)/);
		// the Handed back Build counts in the health strip as one to look at
		expect(page).toMatch(/data-stat="tolook"[^>]* data-ask[^>]*><span>to look at<\/span> <b>[1-9]/);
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
		expect(rowOf(page, '8', 3)).toContain(
			'<span class="clip" title="gh could not add the label">gh could not add the label</span>'
		);
		expect(rowOf(page, '8', 2)).toContain('>out of budget</span>');
		expect(rowOf(page, '8', 1)).toContain(
			'<span class="clip same" title="gh could not add the label">Same reason as the 3rd Build</span>'
		);
		// the line names its latest Build's reason on hover, not in a column of its own
		expect(lineOf(page, '8')).toContain(
			'<td class="col-bstate" title="gh could not add the label">'
		);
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
		expect(page).toMatch(
			/data-stat="failed"[^>]*><span>failed in the last 24 hours<\/span> <b>1<\/b>/
		);
	});

	it('counts as to look at what main’s need you counts, and its title says so', async () => {
		world();
		await open();
		const page = await get();
		// no Tracker is read, so no Feature has a Standing: its latest Build speaks, Failed, Handed back or Stopped
		expect(page).toContain(
			'title="Features in Your move, or whose latest Build Failed, or that are Stuck or Costly"><span>to look at</span> <b>3</b>'
		);
		expect(page).not.toContain('<span>need you</span>');
		for (const f of ['2', '3', '4']) expect(lineOf(page, f)).toContain(' data-look ');
		for (const f of ['1', '5', '6']) expect(lineOf(page, f)).not.toContain(' data-look');
	});

	it('counts a Feature in Pull request as to look at by Your move’s rule once its pull request is read, not by its Build', async () => {
		const host = new FakeCodeHost();
		const draft = (feature: string) =>
			host.createDraft({
				title: `Feature ${feature}`,
				head: `factory/${feature}-x`,
				base: 'main',
				body: `Nightjar built #${feature}.\n\n${featureMarker(feature)}`
			});
		// 17: its draft has a conflict, so it is in Your move, though its Build only opened the draft
		const conflicted = await draft('17');
		host.setConflict(conflicted, 'yes');
		started('17', 0);
		log('17', 20, { kind: 'pullOpened', url: conflicted.url, created: true });
		// 18: its latest Build handed back, the Signal since taken off, and its draft asks only a review
		const clean = await draft('18');
		started('18', 0);
		log('18', 20, { kind: 'pullOpened', url: clean.url, created: true });
		started('18', 30);
		log('18', 35, { kind: 'handed', to: 'needsInfo', why: 'the Preflight asked 2 questions' });
		const mine = new FakeTracker('ann', () => at);
		mine.add({ id: '17', title: 'Seventeen', assignees: ['ann'] });
		mine.add({ id: '18', title: 'Eighteen', assignees: ['ann'] });
		await open({
			tracker: () => readUpcoming({ tracker: mine, person: 'ann' }, () => at),
			codeHost: () => Promise.resolve(host)
		});
		await vi.waitFor(async () => {
			const page = await get();
			expect(lineOf(page, '17')).toContain('data-standing="pull"');
			expect(lineOf(page, '17')).toContain(' data-look ');
		});
		const page = await get();
		expect(lineOf(page, '17')).toContain('data-lstate="draftOpened"');
		expect(lineOf(page, '18')).toContain('data-lstate="handedBack"');
		expect(lineOf(page, '18')).toContain('data-standing="pull"');
		expect(lineOf(page, '18')).not.toContain(' data-look');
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
		expect(page).toMatch(
			/<button type="button" class="stat" data-stat="tolook" data-flook aria-pressed="false" data-ask title="[^"]+">/
		);
	});

	it('says under a Failed or Handed back Feature’s title why its latest Build ended, in place of its kind', async () => {
		world();
		await open();
		const page = await get();
		const titleCell = (f: string) =>
			/<td class="col-title">(.*?)<\/td>/.exec(lineOf(page, f))?.[1] ?? '';
		expect(titleCell('2')).toContain(
			'<small class="why" title="out of budget">out of budget</small>'
		);
		expect(titleCell('3')).toContain(
			'<small class="why" title="the Preflight asked 2 questions">the Preflight asked 2 questions</small>'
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

	it('says on a Feature’s line when its latest Build ended, or how long it has run, under Ended', async () => {
		world();
		await open();
		const page = await get();
		expect(page).toContain('<th class="col-time">Ended</th>');
		expect(lineOf(page, '5')).toContain(
			`<td class="col-time">running <time data-since="${t(90)}"></time></td>`
		);
	});

	it('sets Open every Feature beside the count, apart from the filters', async () => {
		world();
		await open();
		const page = await get();
		expect(page).toMatch(
			/<div class="fleetcount chips"><p class="meta">6 Features, 7 Builds<\/p><button type="button" data-fall aria-pressed="false">Open every Feature<\/button><\/div>/
		);
		const filters =
			/<div class="filters fleetfilters">.*?<p class="meta" data-fshown><\/p>/.exec(page)?.[0] ??
			'';
		expect(filters).not.toContain('data-fall');
	});

	it('shows each Feature’s Standing beside its latest Build’s state, and why where the two do not plainly agree', async () => {
		world();
		await open();
		const page = await get();
		const standing = (feature: string) => standingText(page, feature);
		expect(standing('1')).toBe("Pull request · its draft's state is not read yet");
		expect(standing('2')).toBe('Waiting on you · its last Build failed and it has no Go');
		// Building with Building and Queued with Queue say nothing more
		expect(standing('5')).toBe('Building');
		expect(standing('6')).toBe('Queue');
		expect(rowOf(page, '2', 1)).toContain('data-standing="waiting"');
		// the phrase is meta text after a middle dot a screen reader skips
		expect(lineOf(page, '2')).toContain(
			'<td class="col-state"><span class="sword">Waiting on you</span> <span class="sreason"><span aria-hidden="true">· </span>its last Build failed and it has no Go</span></td>'
		);
	});

	it('says "Not on the Board" and why for a Feature with no Standing, never a blank cell', async () => {
		world();
		await open();
		const page = await get();
		// the page has not read the Tracker, so it cannot tell where a handed-back or stopped Feature is
		for (const feature of ['3', '4']) {
			expect(standingText(page, feature)).toBe('Not on the Board · the Tracker is not read yet');
			expect(lineOf(page, feature)).toContain('<td class="col-state" data-off>');
			expect(lineOf(page, feature)).not.toContain('data-standing=');
		}
	});

	it('names the two kinds of state: the chips’ lead-in, each column header’s title, and the Key', async () => {
		world();
		await open();
		const page = await get();
		expect(page).toContain(
			'<div class="chips" role="group" aria-labelledby="fleet-latest"><span class="chips-label" id="fleet-latest">Latest Build:</span>'
		);
		expect(page).toContain(
			'<th title="How Nightjar&#39;s last piece of work on this Feature ended">Latest Build</th>'
		);
		expect(page).toContain(
			'<th title="Where the Feature is now: its Mat on the Board">Standing</th>'
		);
		const fleet = page.split('<div class="fleet">')[1] ?? '';
		expect(fleet).toContain(
			`<details class="key" data-key="key"><summary>Key</summary><p class="legend fleetaxes">A Build says how Nightjar's last piece of work on a Feature ended. The Standing says where the Feature is now, and is its Mat on the Board.</p>`
		);
	});

	it('reads a merged draft as Merged by its Standing, though its Build’s state is Draft opened', async () => {
		const host = new FakeCodeHost();
		const pull = await host.createDraft({
			title: 'Feature 12',
			head: 'factory/12-x',
			base: 'main',
			body: `Nightjar built #12.\n\n${featureMarker('12')}`
		});
		started('12', 0);
		log('12', 20, { kind: 'pullOpened', url: pull.url, created: true });
		host.merge(pull, new Date(at.getTime() - 24 * 60 * 60_000).toISOString());
		const mine = new FakeTracker('ann', () => at);
		mine.add({ id: '12', title: 'Twelve', assignees: ['ann'], open: false });
		await open({
			tracker: () => readUpcoming({ tracker: mine, person: 'ann' }, () => at),
			codeHost: () => Promise.resolve(host)
		});
		await vi.waitFor(async () => {
			expect(rowOf(await get(), '12', 1)).toContain('data-standing="merged"');
		});
		const row = rowOf(await get(), '12', 1);
		expect(row).toContain('Draft opened');
		const day = new Date(at.getTime() - 24 * 60 * 60_000).toISOString();
		expect(standingText(await get(), '12')).toBe(`Merged · its pull request merged on {${day}}`);
	});

	it('reads a draft merged more than 7 days ago as off the Board, with the day it merged', async () => {
		const host = new FakeCodeHost();
		const pull = await host.createDraft({
			title: 'Feature 12',
			head: 'factory/12-x',
			base: 'main',
			body: `Nightjar built #12.\n\n${featureMarker('12')}`
		});
		started('12', 0);
		log('12', 20, { kind: 'pullOpened', url: pull.url, created: true });
		const merged = new Date(at.getTime() - 9 * 24 * 60 * 60_000);
		host.merge(pull, merged.toISOString());
		const mine = new FakeTracker('ann', () => at);
		mine.add({ id: '12', title: 'Twelve', assignees: ['ann'], open: false });
		await open({
			tracker: () => readUpcoming({ tracker: mine, person: 'ann' }, () => at),
			codeHost: () => Promise.resolve(host)
		});
		await vi.waitFor(async () => {
			expect(standingText(await get(), '12')).toBe(
				`Not on the Board · its pull request merged on {${merged.toISOString()}}`
			);
		});
	});

	it('names the Signal a Feature waits on: needs a person after a draft, needs info after a failure', async () => {
		started('13', 0);
		log('13', 20, {
			kind: 'pullOpened',
			url: 'https://github.com/o/app/pull/13',
			created: true
		});
		started('14', 0);
		log('14', 12, { kind: 'fault', place: 'while building', why: 'no', passing: false });
		const mine = new FakeTracker('ann', () => at);
		mine.add({ id: '13', title: 'Thirteen', assignees: ['ann'], signals: ['human'] });
		mine.add({ id: '14', title: 'Fourteen', assignees: ['ann'], signals: ['needsInfo'] });
		await open({ tracker: () => readUpcoming({ tracker: mine, person: 'ann' }, () => at) });
		await vi.waitFor(async () => {
			expect(standingText(await get(), '13')).toBe('Waiting on you · it carries needs a person');
		});
		const page = await get();
		expect(lineOf(page, '13')).toContain('data-lstate="draftOpened"');
		expect(lineOf(page, '14')).toContain('data-lstate="failed"');
		expect(standingText(page, '14')).toBe('Waiting on you · it carries needs info');
	});

	it('says nothing more where the two plainly agree: Handed back on a Signal, and Draft opened on an open draft', async () => {
		const host = new FakeCodeHost();
		const pull = await host.createDraft({
			title: 'Feature 15',
			head: 'factory/15-x',
			base: 'main',
			body: `Nightjar built #15.\n\n${featureMarker('15')}`
		});
		started('15', 0);
		log('15', 20, { kind: 'pullOpened', url: pull.url, created: true });
		started('16', 0);
		log('16', 5, { kind: 'handed', to: 'needsInfo', why: 'the Preflight asked 2 questions' });
		const mine = new FakeTracker('ann', () => at);
		mine.add({ id: '15', title: 'Fifteen', assignees: ['ann'] });
		mine.add({ id: '16', title: 'Sixteen', assignees: ['ann'], signals: ['needsInfo'] });
		await open({
			tracker: () => readUpcoming({ tracker: mine, person: 'ann' }, () => at),
			codeHost: () => Promise.resolve(host)
		});
		await vi.waitFor(async () => {
			expect(standingText(await get(), '15')).toBe('Pull request');
		});
		expect(standingText(await get(), '16')).toBe('Waiting on you');
	});

	it('opens the Feature’s Logbook at the Build, links its draft, and while it builds its branch’s compare view', async () => {
		world();
		await open();
		const page = await get();
		const fix = rowOf(page, '1', 2);
		expect(fix).toContain('href="/features/1#build-2"');
		expect(fix).toContain('href="https://github.com/o/app/pull/9"');
		// a Build that ended has no compare view
		expect(fix).not.toContain('/compare/');
		const live = rowOf(page, '5', 1);
		expect(live).toContain('href="/features/5#build-1"');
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
		expect(lineOf(page, '2')).toContain('title="Open the Logbook of #2">#2</a>');
		for (const feature of ['1', '2', '3', '4', '5', '6'])
			expect(lineOf(page, feature)).not.toContain('>Logbook</a>');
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
		expect(book).toMatch(/<li class="decision buildStarted" id="build-1">/);
		expect(book).toMatch(/<li class="decision pullFix" id="build-2">/);
		expect(book).not.toContain('id="build-3"');
		// a decision that opens none has no anchor
		expect(book).not.toMatch(/<li class="decision pullOpened" id=/);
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

	it('orders the rows Failed, Handed back, Stuck, Costly, Building, Queued, then the rest newest first', async () => {
		// the rest: a draft opened at minute 40 and a Build a person stopped at minute 20
		started('27', 40);
		log('27', 50, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/27', created: true });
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
		expect(order(page)).toEqual(['21', '22', '23', '24', '25', '26', '27', '28']);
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
			await open({ limits: { stuckMs: 30 * 60_000, costlyShare: 0.8 } });
			const page = await get();
			expect(troubles(page, '58')).toBeNull();
			expect(troubles(page, '59')).toBe('stuck');
			expect(rowOf(page, '59', 1)).toContain(
				'title="No Logbook entry or Transcript line for 30m 00s or more"'
			);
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
			await open({ limits: { stuckMs: 10 * 60_000, costlyShare: 0.5 } });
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

	it('shows a Build both Stuck and Costly with both marks, ranked as Stuck', async () => {
		const file = slots();
		live(file, '71', { began: 100, logged: 140, spent: 14 });
		live(file, '72', { began: 100, logged: 140 });
		live(file, '73', { began: 170, logged: 178, spent: 14 });
		await open();
		const page = await get();
		expect(troubles(page, '71')).toBe('stuck costly');
		expect(order(page)).toEqual(['71', '72', '73']);
	});

	it('keeps in the Key, beside the table of Build states and the Standings they lead to, only the marks the chips do not name: Stuck and Costly', async () => {
		await open();
		const page = await get();
		const fleet = page.split('<div class="fleet">')[1] ?? '';
		const key = /<details class="key"[^>]*>(.*?)<\/details>/.exec(fleet)?.[1] ?? '';
		expect(key).toContain('<table class="legend buildkey">');
		expect(key.replace(/<table class="legend buildkey">.*?<\/table>/, '')).not.toContain(
			'data-bstate'
		);
		expect(key).toContain('A Build in a Slot that is:');
	});

	it('draws no shelf heading over the one repo: the run header names it and the strip holds its spend', async () => {
		world();
		await open();
		const page = await get();
		expect(page).toMatch(
			/<section class="shelf" data-shelf="o\/app" aria-label="o\/app"><div class="scroll"/
		);
	});

	it('gives Stuck and Costly each a mark of its own shape in the stylesheet and the Key, so no hue tells them alone', async () => {
		await open();
		const page = await get();
		expect(page).toContain('.tmark[data-trouble="stuck"] { background: linear-gradient(90deg');
		expect(page).toContain('.tmark[data-trouble="costly"] { background: linear-gradient(90deg');
		expect(page).toContain(
			'<i class="tmark" data-trouble="stuck" aria-hidden="true"></i>Stuck</span>'
		);
		expect(page).toContain(
			'<i class="tmark" data-trouble="costly" aria-hidden="true"></i>Costly</span>'
		);
	});
});
