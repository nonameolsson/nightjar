// The Fleet of `nightjar ui`, over temporary .factory/ folders and a fake Tracker, as the page serves it over HTTP.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
	// 5: building, its Session's last tool call in its log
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
			/data-view="board">Board<\/button><button type="button" data-view="table">Table<\/button><button type="button" data-view="overview">Overview<\/button><button type="button" data-view="fleet">Fleet<\/button>/
		);
		expect(page).toContain("const VIEWS = ['board', 'table', 'overview', 'fleet'];");
		expect(page).toContain('<div class="fleet">');
		expect(page).toContain('#panels[data-view="fleet"]');
	});

	it('says so when the repo has no Build yet', async () => {
		await open();
		const page = await get();
		expect(page).toContain('<p class="empty">no Builds yet</p>');
		expect(rowsIn(page)).toBe(0);
	});

	it('shows one row per Build: seven here, two of them the same Feature’s', async () => {
		world();
		await open();
		const page = await get();
		expect(rowsIn(page)).toBe(7);
		expect(page).toContain('<p class="meta">7 Builds</p>');
	});

	it('says each Build’s kind, which of its Feature’s Builds it is, its state, its base, its start, its time and its cost', async () => {
		world();
		await open();
		const page = await get();
		const first = rowOf(page, '1', 1);
		expect(first).toContain('data-kind="build"');
		expect(first).toContain('Build <small>1st Build</small>');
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
		for (const s of ['queued', 'building', 'handedBack', 'draftOpened', 'failed', 'stopped'])
			expect(page).toContain(`.bmark[data-bstate="${s}"]`);
	});

	it('shows a Building row’s clock and the Session’s latest tool call, and a Queued one with no time or cost', async () => {
		world();
		await open();
		const page = await get();
		const live = rowOf(page, '5', 1);
		expect(live).toContain(`<time data-since="${t(90)}"></time>`);
		expect(live).toContain('<code class="clip" title="Bash: npm test">Bash: npm test</code>');
		const queued = rowOf(page, '6', 1);
		expect(queued).toContain('Waits for a Slot');
		expect(queued).not.toContain('<time');
		expect(queued).toContain('<td class="cost"></td>');
	});

	it('shows each Feature’s Standing beside the Build’s state', async () => {
		world();
		await open();
		const page = await get();
		const standing = (feature: string) =>
			/<td class="col-state">([^<]*)<\/td>/.exec(rowOf(page, feature, 1))?.[1];
		expect(standing('1')).toBe('Pull request');
		expect(standing('2')).toBe('Waiting on you');
		expect(standing('5')).toBe('Building');
		expect(standing('6')).toBe('Queue');
		expect(rowOf(page, '2', 1)).toContain('data-standing="waiting"');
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
		expect(row).toContain('<td class="col-state">Merged</td>');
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
		expect(rowOf(page, '7', 1)).toContain('CSV &#60;export&#62;');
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
