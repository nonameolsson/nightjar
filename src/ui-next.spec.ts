// Who moves next on each card, and what each Standing adds to its card, over a fake Tracker and a fake Code host; every spec draws the page in this process, so none opens a port.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ownLogin } from './fakes/login.js';
import { featureMarker } from './build.js';
import type { Pull } from './code-host.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTracker } from './fakes/tracker.js';
import { fileSpend, ledgerPath, record } from './ledger.js';
import { fileLogbook } from './logbook.js';
import { publishMark } from './publish.js';
import { readFactory } from './status-reader.js';
import { StatusFile } from './status.js';
import { renderPanels } from './ui.js';
import { NO_LINKS, type Links } from './ui-links.js';
import { pullsView, watchPulls, type CodeHostReader, type PullsKnown } from './ui-pulls.js';
import { STYLE } from './ui-style.js';
import { readUpcoming, type TrackerLists } from './ui-tracker.js';
import { elapsed } from './view-text.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();
let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-next-'));
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

const at = new Date(Date.UTC(2026, 10, 10, 9, 0));
const minutesAgo = (m: number) => new Date(at.getTime() - m * 60_000).toISOString();
const ago = (days: number) => new Date(at.getTime() - days * 24 * 60 * 60_000).toISOString();

const links: Links = {
	...NO_LINKS,
	tracker: 'GitHub',
	issue: (id) => `https://github.com/o/app/issues/${id}`
};

const tracker = () => new FakeTracker('ann', () => at);
const mine = (
	t: FakeTracker,
	id: string,
	title: string,
	signals: 'go' | 'needsInfo' | null = null
) => t.add({ id, title, assignees: ['ann'], signals: signals === null ? [] : [signals] });

const read = async (t: FakeTracker): Promise<TrackerLists> => ({
	last: await readUpcoming({ tracker: t, person: 'ann' }, () => at),
	fault: null
});

const statusFile = (watching = false) =>
	new StatusFile({
		path: join(root, '.factory', 'status.json'),
		spend: fileSpend(ledgerPath(root)),
		now: () => at,
		pid: 42,
		dailyUsd: 8,
		watching
	});

// One look of the watch at `at`, over the Features the person has on their lists
async function look(host: CodeHostReader, onLists: readonly string[]): Promise<PullsKnown> {
	const watch = watchPulls({
		root,
		codeHost: () => Promise.resolve(host),
		onLists: () => new Set(onLists),
		changed: () => {},
		every: () => () => {},
		now: () => at
	});
	await watch.looking();
	watch.stop();
	return watch.known();
}

function page(lists: TrackerLists, known?: PullsKnown): string {
	const view = readFactory(root, { now: () => at, alive: () => true });
	return renderPanels(
		root,
		view,
		links,
		lists,
		true,
		undefined,
		known === undefined ? undefined : pullsView(root, known, at)
	);
}

const board = (html: string) => html.split('<div class="table">')[0] ?? '';
const tableOf = (html: string) =>
	(html.split('<div class="table">')[1] ?? '').split('<div class="overview">')[0] ?? '';

// the cards of a Mat, each from its opening tag
function cardOf(html: string, state: string, text: string): string {
	const mat = board(html).split(`<section class="mat" data-state="${state}"`)[1] ?? '';
	const cards = mat.split('<section')[0]?.split('<article').slice(1) ?? [];
	return cards.find((c) => c.includes(text)) ?? '';
}

const rowOf = (html: string, id: string) =>
	tableOf(html)
		.split('<tr ')
		.slice(1)
		.find((r) => r.includes(`data-id="${id}"`)) ?? '';

// A Feature's draft pull request, its body marked as the build that wrote it marks one Publish may take out of draft
async function drafted(host: FakeCodeHost, feature: string, ready = false): Promise<Pull> {
	const mark = ready
		? `\n\n${publishMark({ complete: true, approved: true, tripwire: false })}`
		: '';
	return host.createDraft({
		title: `Feature ${feature}`,
		head: `factory/${feature}-x`,
		base: 'main',
		body: `Nightjar built #${feature}.\n\n${featureMarker(feature)}${mark}`
	});
}

const GREEN = { pending: false, failed: [] };

// factory.json with Publish on or off
function configure(publish: boolean): void {
	writeFileSync(
		join(root, 'factory.json'),
		JSON.stringify({
			tracker: { type: 'github', repo: 'o/app' },
			codeHost: { type: 'github', repo: 'o/app' },
			check: 'npm test',
			allowedCommands: ['npm test'],
			publish
		})
	);
}

describe('every card says who moves next', () => {
	it('says You on the Shelf and in Waiting on you, with a disc, and Nightjar in the Queue and Building, with a hexagon', async () => {
		const t = tracker();
		mine(t, '1', 'Shelved');
		mine(t, '2', 'Asked', 'needsInfo');
		mine(t, '3', 'Queued', 'go');
		statusFile().doing({
			kind: 'building',
			feature: '4',
			title: 'Building one',
			ticket: null,
			step: 'build',
			round: null,
			rounds: null,
			session: null,
			startedAt: minutesAgo(30)
		});
		const html = page(await read(t));
		for (const [state, title] of [
			['shelf', 'Shelved'],
			['waiting', 'Asked']
		] as const) {
			const card = cardOf(html, state, title);
			// the mark and a short word beside it say who moves; the whole words are for a screen reader and a pointer's tooltip
			expect(card).toContain(
				'<p class="mover you" title="Moves next: You"><i class="mv"></i><span class="mw" aria-hidden="true">you</span><span class="sr">Moves next: You</span></p>'
			);
		}
		for (const [state, title] of [
			['queue', 'Queued'],
			['building', 'Building one']
		] as const) {
			const card = cardOf(html, state, title);
			expect(card).toContain(
				'<p class="mover nightjar" title="Moves next: Nightjar"><i class="mv"></i><span class="mw" aria-hidden="true">Nightjar</span><span class="sr">Moves next: Nightjar</span></p>'
			);
		}
		// the Table's row leaves its Standing's usual mover unsaid, as its group's head names the Standing
		expect(rowOf(html, '2')).not.toContain('class="mover');
	});

	it("leaves the word beside a Today card's mover room in its corner, and ends a Board row's line with it", () => {
		expect(STYLE).toMatch(
			/\.mover \.mw \{[^}]*color: var\(--muted\);[^}]*font-size: var\(--text-xs\)/
		);
		expect(STYLE).toContain(
			'.band .entry:has(.now > .mover.you) .clock { padding-right: var(--space-10); }'
		);
		expect(STYLE).toContain(
			'.band .entry:has(.now > .mover.nightjar) .clock { padding-right: 70px; }'
		);
		// a Board row says who moves next at the end of its second line, in flow, so nothing needs room kept for it
		expect(STYLE).toContain('.mat .now .mover { order: 9; }');
		expect(STYLE).not.toMatch(/\.mat[^{]*\.mover[^{]*\{[^}]*position: absolute/);
	});

	it("keeps the held Give the Go's dashed edge on a Today row, where every act after the first is plain", () => {
		expect(STYLE).toMatch(/\.act\.go-held, [^{]*\{[^}]*border-style: dashed/);
		const plain = STYLE.split('\n').filter((l) => l.trim().startsWith('.yrow .act > .act:not('));
		expect(plain).toHaveLength(1);
		expect(plain[0]).toContain('.yrow .act > .act:not(.go, .go-held):not(:first-child) {');
		// Give the Go after another act takes no outline either, until it asks for its second press
		expect(STYLE).toContain(
			'.yrow .act > :not(:first-child) .act.go:not([data-alone], [data-armed="true"]), .yrow .act > a.act.go:not(:first-child, [data-alone]) { background: none; border-color: transparent;'
		);
	});

	it('draws the two marks in different shapes, not by hue alone', () => {
		expect(STYLE).toMatch(/\.mover\.you \.mv \{[^}]*border-radius: 50%/);
		expect(STYLE).toMatch(/\.mover\.nightjar \.mv \{[^}]*clip-path: polygon/);
		// every colour is a token
		expect(STYLE).not.toMatch(/\.mv[^{]*\{[^}]*#[0-9a-f]{3,6}/i);
	});

	it('says Nightjar for a pull request whose Pull checks run under --watch, and You once they are green', async () => {
		const host = new FakeCodeHost();
		const running = await drafted(host, '5');
		host.setChecks(running, { pending: true, failed: [] });
		const green = await drafted(host, '6');
		host.setChecks(green, GREEN);
		const t = tracker();
		mine(t, '5', 'Checking');
		mine(t, '6', 'Settled');
		const lists = await read(t);
		const known = await look(host, ['5', '6']);
		// nothing watches: nobody runs the checks' next step, so the person moves; a Pull request row leaves the person, its Mat's usual mover, unsaid, and the drawer says it
		const idle = page(lists, known);
		expect(cardOf(idle, 'pull', 'Checking')).not.toContain('class="mover');
		statusFile(true).doing({ kind: 'idle', nextPollAt: at.toISOString() });
		const html = page(lists, known);
		expect(cardOf(html, 'pull', 'Checking')).toContain('class="mover nightjar"');
		expect(cardOf(html, 'pull', 'Settled')).not.toContain('class="mover');
		// the Table says the same: Nightjar by its mark and word, the person left unsaid
		expect(rowOf(html, '5')).toContain(
			'<span class="mover nightjar" title="Moves next: Nightjar"><i class="mv"></i><span class="mw" aria-hidden="true">Nightjar</span>'
		);
		expect(rowOf(html, '6')).not.toContain('class="mover');
	});

	it('says Nightjar for a ready draft only while Publish is on and a run watches', async () => {
		const host = new FakeCodeHost();
		const ready = await drafted(host, '7', true);
		host.setChecks(ready, GREEN);
		const t = tracker();
		mine(t, '7', 'Ready');
		const lists = await read(t);
		const known = await look(host, ['7']);
		statusFile(true).doing({ kind: 'idle', nextPollAt: at.toISOString() });
		// Publish is off by default, so every pull request stays a draft for the person
		expect(cardOf(page(lists, known), 'pull', 'Ready')).not.toContain('class="mover');
		configure(false);
		expect(cardOf(page(lists, known), 'pull', 'Ready')).not.toContain('class="mover');
		configure(true);
		expect(cardOf(page(lists, known), 'pull', 'Ready')).toContain('class="mover nightjar"');
		// a person engaging takes the Publish away
		host.engage(ready);
		const engaged = await look(host, ['7']);
		expect(cardOf(page(lists, engaged), 'pull', 'Ready')).not.toContain('class="mover');
	});

	it('says You for a request for changes while no run watches, and Nightjar while one answers it', async () => {
		const host = new FakeCodeHost();
		const asked = await drafted(host, '8');
		host.setChecks(asked, GREEN);
		host.requestChanges(asked, { author: 'bob', trusted: true });
		const t = tracker();
		mine(t, '8', 'Asked for changes');
		const lists = await read(t);
		const known = await look(host, ['8']);
		expect(cardOf(page(lists, known), 'pull', 'Asked for changes')).not.toContain('class="mover');
		statusFile(true).doing({ kind: 'idle', nextPollAt: at.toISOString() });
		expect(cardOf(page(lists, known), 'pull', 'Asked for changes')).toContain(
			'class="mover nightjar"'
		);
	});

	it('says nobody moves next in Merged', async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, '9');
		// the page saw it open on the person's lists, then it merged
		await look(host, ['9']);
		host.merge(pull, ago(2));
		const t = tracker();
		t.add({ id: '9', title: 'Landed', assignees: ['ann'], open: false });
		const known = await look(host, ['9']);
		const html = page(await read(t), known);
		// a closed Feature is on none of the lists, so its card has an id and no title
		const card = cardOf(html, 'merged', '#9<');
		expect(card).not.toBe('');
		expect(card).not.toContain('class="mover');
		expect(tableOf(html)).not.toContain('class="mover');
	});
});

describe('what each Standing adds to its card', () => {
	it('gives a Shelf card its Tickets line, when it was updated, and Give the Go, a link to the Feature on the Tracker', async () => {
		const t = tracker();
		mine(t, '10', 'Alone');
		t.add({ id: '11', title: 'Has parts', assignees: ['ann'], children: ['12'] });
		t.add({ id: '12', title: 'A part' });
		const html = page(await read(t));
		const alone = cardOf(html, 'shelf', 'Alone');
		expect(alone).toContain('Lone issue');
		expect(alone).toMatch(/updated <time datetime="[^"]+">/);
		expect(alone).toContain(
			'<a class="act ext go" href="https://github.com/o/app/issues/10" target="_blank" rel="noreferrer noopener" aria-label="Give the Go on GitHub: #10" data-place="tracker">Give the Go on GitHub</a>'
		);
		expect(cardOf(html, 'shelf', 'Has parts')).toContain('Has Tickets');
		// the page gives no Go itself: a Tracker with no page for the Feature leaves no link
		const unlinked = renderPanels(
			root,
			readFactory(root, { now: () => at }),
			NO_LINKS,
			await read(t)
		);
		expect(cardOf(unlinked, 'shelf', 'Alone')).not.toContain('Give the Go');
	});

	it('gives a Queue card its place among the Features that stand there', async () => {
		const t = tracker();
		mine(t, '13', 'First', 'go');
		mine(t, '14', 'Second', 'go');
		mine(t, '15', 'Third', 'go');
		const html = page(await read(t));
		expect(cardOf(html, 'queue', 'First')).toContain('1st in line');
		expect(cardOf(html, 'queue', 'Second')).toContain('2nd in line');
		expect(cardOf(html, 'queue', 'Third')).toContain('3rd in line');
	});

	it('says what runs now on a Building card, and counts its time from the claim', async () => {
		const t = tracker();
		statusFile().doing({
			kind: 'building',
			feature: '16',
			title: 'Sixteen',
			ticket: '3',
			step: 'reviewRound',
			round: 1,
			rounds: 2,
			session: null,
			startedAt: minutesAgo(30),
			featureStartedAt: minutesAgo(90),
			tickets: [
				{ id: '1', title: 'One', state: 'built' },
				{ id: '2', title: 'Two', state: 'built' },
				{ id: '3', title: 'Three', state: 'building' }
			]
		});
		const html = page(await read(t));
		const card = cardOf(html, 'building', 'Sixteen');
		// the Ticket leads alone, and what is done to it follows its title, a round named once
		expect(card).toContain('<span class="tk">Ticket #3 (3 of 3)</span>');
		expect(card).toContain('<p class="ticket-now">Now: Review round 1 of 2</p>');
		expect(card).toContain(`data-since="${minutesAgo(90)}"`);
	});

	it('shows time in the Standing on Building, Pull request and Merged cards, and none on Queue, Waiting on you and Shelf', async () => {
		const host = new FakeCodeHost();
		const open = await drafted(host, '17');
		host.setChecks(open, GREEN);
		const landed = await drafted(host, '18');
		await look(host, ['17', '18']);
		host.merge(landed, ago(2));
		const t = tracker();
		mine(t, '17', 'Open one');
		t.add({ id: '18', title: 'Landed one', assignees: ['ann'], open: false });
		mine(t, '19', 'Queued one', 'go');
		mine(t, '20', 'Asked one', 'needsInfo');
		mine(t, '21', 'Shelved one');
		statusFile().doing({
			kind: 'building',
			feature: '22',
			title: 'Building one',
			ticket: null,
			step: 'build',
			round: null,
			rounds: null,
			session: null,
			startedAt: minutesAgo(5)
		});
		const html = page(await read(t), await look(host, ['17', '18']));
		for (const [state, title] of [
			['building', 'Building one'],
			['pull', 'Open one'],
			['merged', '#18<']
		] as const) {
			expect(cardOf(html, state, title)).toContain('data-since="');
		}
		for (const [state, title] of [
			['queue', 'Queued one'],
			['waiting', 'Asked one'],
			['shelf', 'Shelved one']
		] as const) {
			expect(cardOf(html, state, title)).not.toContain('data-since=');
		}
	});

	it('gives a Pull request card the action Open pull request', async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, '23');
		host.setChecks(pull, GREEN);
		const t = tracker();
		mine(t, '23', 'Open one');
		const card = cardOf(page(await read(t), await look(host, ['23'])), 'pull', 'Open one');
		expect(card).toContain(`href="${pull.url}"`);
		expect(card).toContain('>Open pull request</a>');
	});

	it('gives a Merged card when it merged, how long ago, and what all its Sessions took', async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, '24');
		fileLogbook(root).write({
			at: ago(3),
			feature: '24',
			kind: 'pullOpened',
			url: pull.url,
			created: true
		});
		host.merge(pull, ago(2));
		for (const [session, usd, ms] of [
			['s-1', 1.5, 60_000],
			['s-2', 2, 120_000]
		] as const) {
			record(ledgerPath(root), {
				at: ago(3),
				repo: 'o/app',
				feature: '24',
				ticket: '1',
				branch: 'factory/24-x',
				step: 'build',
				session,
				costUsd: usd,
				outcome: 'built',
				durationMs: ms
			});
		}
		const t = tracker();
		t.add({ id: '24', title: 'Landed', assignees: ['ann'], open: false });
		const card = cardOf(page(await read(t), await look(host, ['24'])), 'merged', '#24<');
		expect(card).toContain(`merged <time datetime="${ago(2)}">`);
		expect(card).toContain(`, <time data-since="${ago(2)}" data-ago></time></small>`);
		expect(card).toContain(`<time class="took">${elapsed(180_000)}</time> $3.50`);
	});

	it('says where the last build stopped on a Waiting on you card, from its last stage', async () => {
		mkdirSync(join(root, '.factory'), { recursive: true });
		const line = (
			over: Partial<Parameters<typeof record>[1]>,
			minutes: number
		): Parameters<typeof record>[1] => ({
			at: minutesAgo(minutes),
			repo: 'o/app',
			feature: '25',
			ticket: '1',
			branch: 'factory/25-x',
			step: 'build',
			session: `s-${String(minutes)}`,
			costUsd: 1,
			outcome: 'built',
			...over
		});
		record(ledgerPath(root), line({}, 40));
		record(ledgerPath(root), line({ ticket: null, step: 'review', outcome: 'failed' }, 20));
		// a second Feature whose draft opened and whose Pull-check fix then gave up, so it needs a person; a fix round's line falls after the run's pull event
		const other = (over: Partial<Parameters<typeof record>[1]>, minutes: number) =>
			line(
				{ feature: '26', branch: 'factory/26-x', session: `t-${String(minutes)}`, ...over },
				minutes
			);
		record(ledgerPath(root), other({}, 40));
		record(ledgerPath(root), other({ ticket: null, step: 'pullChecks', outcome: 'failed' }, -5));
		const file = statusFile();
		file.happened({ kind: 'failed', feature: '25', title: 'Failed in review', why: 'it broke' });
		file.happened({
			kind: 'pull',
			feature: '26',
			title: 'Failed at checks',
			url: 'https://code.example/pull/9'
		});
		const t = tracker();
		mine(t, '25', 'Failed in review');
		mine(t, '26', 'Failed at checks', 'needsInfo');
		const html = page(await read(t));
		const review = cardOf(html, 'waiting', 'Failed in review');
		expect(review).toContain('<p class="meta stopped">stopped in Review</p>');
		expect(review).toContain('last build failed');
		// the card keeps its id, title and Steps bar
		expect(review).toContain('#25');
		expect(review).toContain('class="stepsbar"');
		expect(cardOf(html, 'waiting', 'Failed at checks')).toContain(
			'<p class="meta stopped">stopped at Pull checks</p>'
		);
	});

	it('gives a Waiting on you card the action Answer', async () => {
		const t = tracker();
		mine(t, '27', 'Asked one', 'needsInfo');
		const card = cardOf(page(await read(t)), 'waiting', 'Asked one');
		expect(card).toContain('aria-label="Answer #27 on GitHub"');
		expect(card).toContain('>Answer</a>');
		expect(card).toContain('#27');
	});
});
