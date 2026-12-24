// The drawer's content for each Feature on the Board: whose move it is, where it is, and the build in flight. Every spec draws the page in this process over a fake Tracker and a fake Code host, so none opens a port.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ownLogin } from './fakes/login.js';
import { featureMarker } from './build.js';
import type { Pull } from './code-host.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTracker } from './fakes/tracker.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { readFactory } from './status-reader.js';
import { StatusFile } from './status.js';
import { renderPanels } from './ui.js';
import { NO_LINKS, type Links } from './ui-links.js';
import { pullsView, watchPulls, type PullsKnown } from './ui-pulls.js';
import { STYLE } from './ui-style.js';
import { readUpcoming, type TrackerLists } from './ui-tracker.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();
let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-drawer-'));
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
async function look(host: FakeCodeHost, onLists: readonly string[]): Promise<PullsKnown> {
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

// `opens`: the page reads the Tracker for the Feature panel
function page(lists: TrackerLists, known?: PullsKnown, opens = true): string {
	const view = readFactory(root, { now: () => at, alive: () => true });
	return renderPanels(
		root,
		view,
		links,
		lists,
		opens,
		undefined,
		known === undefined ? undefined : pullsView(root, known, at)
	);
}

const board = (html: string) => html.split('<div class="table">')[0] ?? '';

// One Feature's drawer content, as the page holds it: after the views, up to the next drawer
function drawerOf(html: string, id: string): string {
	const part = html.split('<div class="drawers" hidden>')[1]?.split(`<div data-drawer="${id}">`)[1];
	return part?.split('<div data-drawer=')[0] ?? '';
}

const drafted = (host: FakeCodeHost, feature: string): Promise<Pull> =>
	host.createDraft({
		title: `Feature ${feature}`,
		head: `factory/${feature}-x`,
		base: 'main',
		body: `Nightjar built #${feature}.\n\n${featureMarker(feature)}`
	});

const GREEN = { pending: false, failed: [] };

// the Standing the track marks as where the Feature is
const here = (drawer: string) =>
	/<li class="here(?: merged)?" aria-current="step"><i class="tm"><\/i>([^<]*)<span/.exec(
		drawer
	)?.[1];

// the words of the Standings the track marks as passed, and as ahead, in order
const marked = (drawer: string, place: 'passed' | 'ahead') => {
	const mark = new RegExp(`<li class="${place}"><i class="tm"></i>([^<]*)<span`, 'g');
	return [...drawer.matchAll(mark)].map((m) => m[1]);
};

describe('the drawer of each Feature', () => {
	it('says whose move it is and what the action is, and marks where the Feature is, in every Standing', async () => {
		const host = new FakeCodeHost();
		const open = await drafted(host, '5');
		host.setChecks(open, GREEN);
		const landed = await drafted(host, '9');
		await look(host, ['5', '9']);
		host.merge(landed, ago(2));
		const t = tracker();
		mine(t, '1', 'Shelved');
		mine(t, '2', 'Asked', 'needsInfo');
		mine(t, '3', 'Queued', 'go');
		mine(t, '5', 'Open one');
		t.add({ id: '9', title: 'Landed', assignees: ['ann'], open: false });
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
		const html = page(await read(t), await look(host, ['5', '9']));
		const you = 'Your move';
		const nightjar = "Nightjar's move";
		const cases = [
			['1', 'Shelf', you, 'Nothing builds until you give it the Go.'],
			['3', 'Queue', nightjar, 'Nightjar builds it when a Slot is free: 1st in the Queue.'],
			['4', 'Building', nightjar, 'Nightjar is building it now.'],
			[
				'2',
				'Waiting on you',
				you,
				'Nightjar could not go on without an answer: answer what it asked, then give the Go again.'
			],
			['5', 'Pull request', you, 'Review the pull request, then merge it.']
		] as const;
		for (const [id, standing, who, action] of cases) {
			const drawer = drawerOf(html, id);
			expect(here(drawer), id).toBe(standing);
			expect(drawer, id).toContain(`</i>${who}</p>`);
			expect(drawer, id).toContain(`<p>${action}</p>`);
		}
		// the action links are the card's own
		const go =
			'aria-label="Give the Go on GitHub: #1" data-place="tracker">Give the Go on GitHub</a>';
		expect(drawerOf(html, '1')).toContain(go);
		expect(drawerOf(html, '2')).toContain('>Answer</a>');
		expect(drawerOf(html, '5')).toContain('>Open pull request</a>');
		// nothing is left to do for a merged one
		const merged = drawerOf(html, '9');
		expect(here(merged)).toBe('Merged');
		// its current step is Merged's bare check, not the accent diamond every other Standing's current step wears
		expect(merged).toContain('<li class="here merged" aria-current="step">');
		for (const [id] of cases) expect(drawerOf(html, id), id).not.toContain('class="here merged"');
		expect(merged).toContain('<p class="mover done">Nothing left to do</p>');
		expect(merged).not.toContain('Your move');
		expect(merged).not.toContain("Nightjar's move");
	});

	it('draws the track of the six Standings in the order a Feature moves, the ones passed and the ones ahead told apart', async () => {
		const t = tracker();
		mine(t, '2', 'Asked', 'needsInfo');
		const drawer = drawerOf(page(await read(t)), '2');
		expect(drawer).toContain('<ol class="track" aria-label="Where it is">');
		expect(here(drawer)).toBe('Waiting on you');
		expect(marked(drawer, 'passed')).toEqual(['Shelf', 'Queue', 'Building']);
		expect(marked(drawer, 'ahead')).toEqual(['Pull request', 'Merged']);
		// a screen reader hears each one's place
		expect(drawer).toContain('<span class="sr">: where it is now</span>');
		expect(drawer).toContain('<span class="sr">: passed</span>');
		expect(drawer).toContain('<span class="sr">: ahead</span>');
	});

	it('says Nightjar moves next in a pull request it still has work on, as its card does', async () => {
		const host = new FakeCodeHost();
		const running = await drafted(host, '5');
		host.setChecks(running, { pending: true, failed: [] });
		const t = tracker();
		mine(t, '5', 'Checking');
		statusFile(true).doing({ kind: 'idle', nextPollAt: at.toISOString() });
		const html = page(await read(t), await look(host, ['5']));
		const drawer = drawerOf(html, '5');
		expect(drawer).toContain(`</i>Nightjar's move</p>`);
		expect(drawer).toContain('Nightjar still has work on it');
		expect(html).toContain('class="mover nightjar"');
	});

	it('holds the build in flight in the drawer of the Feature a Slot holds, and in no other', async () => {
		statusFile().doing({
			kind: 'building',
			feature: '4',
			title: 'Building one',
			ticket: '7',
			step: 'build',
			round: 1,
			rounds: 2,
			session: null,
			startedAt: minutesAgo(30),
			tickets: [{ id: '7', title: 'First ticket', state: 'building' }]
		});
		const t = tracker();
		mine(t, '1', 'Shelved');
		const html = page(await read(t));
		const building = drawerOf(html, '4');
		expect(building).toContain('<aside class="detail" aria-label="Building now">');
		expect(building).toContain('First ticket');
		expect(building).toContain('data-since');
		expect(drawerOf(html, '1')).not.toContain('<aside');
		// the Board holds no panel: the drawer's content comes after the views, hidden until a title opens it
		expect(board(html)).not.toContain('<aside');
		expect(board(html)).not.toContain('has-detail');
		expect(html).toContain('<div class="drawers" hidden>');
	});

	it('opens from the title of every card, and reads the spec and Tickets from the Tracker only where the page reads it', async () => {
		const t = tracker();
		mine(t, '1', 'Shelved');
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
		const reads = page(await read(t), undefined, true);
		const quiet = page(await read(t), undefined, false);
		const button = (id: string, data: string) =>
			`<button type="button" class="open" data-feature="${id}"${data} aria-haspopup="dialog" aria-controls="feature"`;
		for (const id of ['1', '4']) {
			expect(board(reads)).toContain(button(id, ' data-read'));
			expect(board(quiet)).toContain(button(id, ''));
		}
		expect(quiet).not.toContain('data-read');
		// without a read of the Tracker the drawer links to the Logbook, which the fetched panel holds otherwise
		const book = '<a class="open" href="/features/1">Open its Logbook</a>';
		expect(drawerOf(quiet, '1')).toContain(book);
		expect(drawerOf(reads, '1')).not.toContain('Open its Logbook');
	});

	it('keeps one drawer per Feature, titled with its id and title', async () => {
		const t = tracker();
		mine(t, '1', 'Shelved <b>');
		const drawer = drawerOf(page(await read(t)), '1');
		expect(drawer).toContain('<h2 class="dt">');
		expect(drawer).toContain('Shelved &#60;b&#62;</h2>');
		expect(page(await read(t)).split('<div data-drawer="1">')).toHaveLength(2);
	});
});

describe('the drawer’s stylesheet', () => {
	const rule = (selector: string) =>
		STYLE.split('\n').find((l) => l.startsWith(`${selector} {`)) ?? '';

	it('slides in over the columns from the right and takes no room from them', () => {
		const drawer = rule('#feature');
		// a panel of its own, inset 8px from the window's edges as the content panel is
		expect(drawer).toContain('inset: 8px 8px 8px auto');
		expect(drawer).toContain('max-width: calc(100% - 16px)');
		// no column beside the Mats any more
		expect(STYLE).not.toContain('has-detail');
		expect(rule('.detail')).not.toContain('sticky');
	});

	it('draws the three places of the track in three shapes, in tokens only', () => {
		expect(rule('.track .passed .tm')).toContain('border-radius: 50%');
		expect(STYLE).toMatch(/\.track \.passed \.tm::after \{[^}]*rotate\(45deg\)/);
		expect(rule('.track .here .tm')).toContain('border-radius: 2px');
		expect(rule('.track .here .tm')).toContain('rotate(45deg)');
		expect(rule('.track .ahead .tm')).toContain('dashed');
		expect(rule('.track li.here')).toContain('font-weight: 600');
		for (const s of ['.move', '.track .passed .tm', '.track .here .tm', '.track .ahead .tm'])
			expect(rule(s), s).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
	});

	it('keeps the drawer’s controls at 24px, and 44px where the pointer is coarse', () => {
		const coarse = STYLE.split('@media (pointer: coarse) {')[1]?.split('\n}')[0] ?? '';
		for (const s of ['button.close', 'a.open', 'a.act', '.cost summary']) {
			const base = new RegExp(`${s.replace('.', '\\.')}[^{]*\\{[^}]*min-height: 24px`);
			expect(STYLE, s).toMatch(base);
			expect(coarse, s).toContain(s);
		}
		expect(coarse).toContain('min-height: 44px');
	});

	it('shows the Feature’s own title once: the fetched panel’s is hidden under the drawer’s', () => {
		expect(rule('#feature-body > h2')).toContain('display: none');
	});
});
