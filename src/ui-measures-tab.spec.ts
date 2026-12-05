import { describe, expect, it } from 'vitest';
import type { Build } from './builds.js';
import type { LogbookEntry } from './logbook.js';
import { measures, type Logbooks, type PullStates } from './measures.js';
import { WINDOW_DAYS, windowMeasures } from './measures-window.js';
import type { Entry } from './spend.js';
import type { MeasuresView } from './ui-measures.js';
import { measuresLine, measuresTab, spanText } from './ui-measures-tab.js';
import { elapsed } from './view-text.js';

const NOW = new Date('2026-11-26T12:00:00.000Z');
const DAY = 86_400_000;
const ago = (days: number, minutes = 0) =>
	new Date(NOW.getTime() - days * DAY + minutes * 60_000).toISOString();
const url = (feature: string) => `https://code.example/pull/${feature}`;

const line = (feature: string, at: string, costUsd: number, over: Partial<Entry> = {}): Entry => ({
	at,
	repo: 'o/app',
	feature,
	ticket: '1',
	branch: `factory/${feature}`,
	step: 'build',
	session: `s-${feature}-${at}`,
	costUsd,
	outcome: 'built',
	durationMs: 10 * 60_000,
	...over
});

const build = (
	feature: string,
	state: Build['state'],
	startedAt: string,
	over: Partial<Build> = {}
): Build => ({
	feature,
	title: `Feature ${feature}`,
	kind: 'build',
	state,
	nth: 1,
	startedAt,
	durationMs: 60 * 60_000,
	costUsd: 0,
	base: null,
	branch: null,
	lastStep: null,
	reason: null,
	pullUrl: null,
	lastActivityAt: null,
	sessionUsd: null,
	capUsd: null,
	...over
});

const claim = (feature: string, at: string): LogbookEntry => ({
	at,
	feature,
	kind: 'buildStarted',
	by: 'go',
	branch: `factory/${feature}`,
	workflow: null
});
const draft = (feature: string, at: string): LogbookEntry => ({
	at,
	feature,
	kind: 'pullOpened',
	url: url(feature),
	created: true
});

// #1 drafted for $2 and merged, all Nightjar's; #3 failed after $4, one of its tool calls refused. 40 days back, in the 30 before: #9, drafted for $1 and merged.
const ENTRIES: Entry[] = [
	line('9', ago(40, 30), 1),
	line('1', ago(10, 30), 2),
	line('3', ago(6, 10), 4, { refused: ['Bash: curl https://x'] })
];
const BOOKS: Logbooks = new Map([
	['9', [claim('9', ago(40)), draft('9', ago(40, 60))]],
	['1', [claim('1', ago(10)), draft('1', ago(10, 60))]],
	['3', [claim('3', ago(6))]]
]);
const BUILDS: Build[] = [
	build('9', 'draftOpened', ago(40), { pullUrl: url('9') }),
	build('1', 'draftOpened', ago(10), { pullUrl: url('1') }),
	build('3', 'failed', ago(6), { reason: 'the check stayed red' })
];
const ours = { message: 'Build #1\n\nFactory-Ticket: #1', at: ago(5) };
const STATES: PullStates = new Map([
	[url('9'), { merged: true, mergedAt: ago(39), commits: [ours] }],
	[url('1'), { merged: true, mergedAt: ago(9), commits: [ours] }]
]);

const view = (
	o: { entries?: Entry[]; pullStates?: PullStates; readAt?: string | null } = {}
): MeasuresView => {
	const entries = o.entries ?? ENTRIES;
	const logbooks: Logbooks = o.entries === undefined ? BOOKS : new Map();
	const pullStates = o.pullStates === undefined ? STATES : o.pullStates;
	return {
		measures: measures({ entries, logbooks, pullStates, now: NOW }),
		windows: WINDOW_DAYS.map((days) =>
			windowMeasures({
				entries,
				logbooks,
				builds: o.entries === undefined ? BUILDS : [],
				pullStates,
				now: NOW,
				days
			})
		),
		note: null,
		readAt: o.readAt === undefined ? NOW.toISOString() : o.readAt
	};
};

describe('spanText', () => {
	it('says a span under a day as elapsed does, and a longer one in days and hours', () => {
		expect(spanText(90 * 60_000)).toBe(elapsed(90 * 60_000));
		expect(spanText(36 * 3_600_000)).toBe('1d 12h');
	});
});

// One window's section of the tab, from its opening tag to the next window's
const windowOf = (html: string, days: number) =>
	html
		.split(`<section class="mwin" data-window="${String(days)}"`)[1]
		?.split('<section class="mwin"')[0] ?? '';

describe('measuresTab', () => {
	it('draws nothing without a view', () => {
		expect(measuresTab(undefined)).toBe('');
	});

	it('offers 7, 30 and 90 days, 30 pressed, and draws every window for the page script to pick', () => {
		const html = measuresTab(view());
		expect(html.match(/<button type="button" data-window="\d+"/g)).toHaveLength(3);
		expect(html).toContain('data-window="30" aria-pressed="true"');
		expect(html).toContain('data-window="7" aria-pressed="false"');
		for (const days of WINDOW_DAYS) {
			expect(html).toContain(`<section class="mwin" data-window="${String(days)}"`);
		}
		expect(html).toContain('Code host read');
	});

	it('says what an arrow compares with, or that the ledger reaches no further back', () => {
		const html = measuresTab(view());
		expect(html).toContain('Each arrow compares with the 30 days before.');
		expect(html).toContain('The ledger reaches no further back than these 90 days');
	});

	it('leads with both costs, the merged one over all the spend', () => {
		const html = measuresTab(view());
		expect(html).toContain('Merged pull requests');
		expect(html).toContain('Cost per pull request');
		expect(html).toContain('Cost per merged pull request');
		expect(html).toContain('$6.00 spent ÷ 1 merged');
	});

	it('lists what was lost, opening to the Feature behind it, with no code name on show', () => {
		const html = measuresTab(view());
		expect(html).toContain('Lost and reworked');
		expect(html).toContain('data-key="lost-30-unlanded"');
		expect(html).toContain('data-key="lost-30-refused"');
		expect(html).toContain('/features/3');
		expect(html).not.toContain('unlanded<');
		expect(html).not.toContain('draftOpened');
	});

	it('leads each window with what it lost or reworked, its share of the spend and its change, over the five figures', () => {
		const html = measuresTab(view());
		const win = windowOf(html, 30);
		// #3's failed Build, $4.00 of the $6.00 spent; the 30 days before lost nothing of their $1.00
		expect(win).toContain(
			'<div class="lead"><p><b>$4.00</b> lost or reworked, <b>67%</b> of the $6.00 spent</p>'
		);
		expect(win).toContain(
			'<i class="arrow" data-way="up" aria-hidden="true"></i>$4.00 more than the 30 days before</span> <small>(0% of spend then)</small>'
		);
		expect(win.indexOf('class="lead"')).toBeLessThan(win.indexOf('<dl class="headline">'));
		// no earlier data, no change
		const far = windowOf(html, 90);
		expect(far).toContain('<div class="lead"><p><b>$4.00</b> lost or reworked');
		expect(far).not.toContain('class="since"');
	});

	it('says nothing was lost, or nothing spent, in place of a total of nothing', () => {
		const calm = measuresTab(view({ entries: [line('1', ago(3), 2)], pullStates: null }));
		expect(calm).toContain('<p><b>Nothing</b> lost or reworked of the $2.00 spent</p>');
		const idle = measuresTab(view({ entries: [line('1', ago(20), 2)], pullStates: null }));
		expect(idle).toContain('<p>Nothing spent in the last 7 days</p>');
	});

	it('folds the kinds with nothing this time, but something before, into one line', () => {
		const html = measuresTab(
			view({
				entries: [line('1', ago(10), 2, { refused: ['Bash: x'] }), line('2', ago(3), 1)],
				pullStates: null
			})
		);
		const week = windowOf(html, 7);
		expect(week).toContain(
			'<p class="meta quiet">None this time: Tool calls the sandbox refused (1 before)</p>'
		);
		expect(week).not.toContain('data-key="lost-7-refused"');
	});

	it('closes each window on the rows to change first, each linked to its row', () => {
		const html = measuresTab(view());
		const win = windowOf(html, 30);
		expect(win).toContain(
			'<details class="lost" id="lost-30-unlanded" data-key="lost-30-unlanded">'
		);
		expect(win).toContain(
			'<section class="first"><h3>Change first</h3><ol><li><a class="open" href="#lost-30-unlanded" data-lost="lost-30-unlanded">'
		);
		// the refused call cost no dollars, so the costly row goes alone
		expect(win).not.toContain('data-lost="lost-30-refused"');
		expect(win.endsWith('</ol></section></section>')).toBe(true);
	});

	it('says how the Sessions ended in the Flow, with no tally of its own', () => {
		const html = measuresTab(view());
		const win = windowOf(html, 30);
		const flow = win.split('<section class="flow">')[1]?.split('</section>')[0] ?? '';
		expect(flow).toContain('<p class="meta sessions"><b>2 Sessions</b>: 2 done. A Session ran <b>');
		expect(html).not.toContain('Sessions by outcome');
		expect(html).not.toContain('class="ended"');
	});

	it('leads each Flow stage after the first with its chevron, so a narrow window wraps the two together', () => {
		const html = measuresTab(view());
		expect(html).toContain('<li class="stage" data-shape="began"><i class="shape"');
		expect(html).toContain(
			'<li class="stage" data-shape="pull"><i class="then" aria-hidden="true"></i><i class="shape"'
		);
		expect(html).not.toContain('<li class="then"');
	});

	it('says Draft pull requests, and leaves Autonomy out, when the Code host cannot say what merged', () => {
		const html = measuresTab(view({ pullStates: null, readAt: null }));
		expect(html).toContain('Draft pull requests');
		expect(html).not.toContain('<dt>Autonomy');
		expect(html).not.toContain('Code host read');
	});

	it('says how the numbers fill in, before any Session is recorded', () => {
		const html = measuresTab(view({ entries: [], pullStates: null }));
		expect(html).toContain('No Session is recorded yet.');
		expect(html).not.toContain('<section class="mwin"');
		expect(html).toContain('aria-pressed="true"');
	});
});

describe('measuresLine', () => {
	it("keeps the last 30 days' Lost and reworked first, then the merges and both costs, named as the tab names them, with the way to the tab", () => {
		const html = measuresLine(view());
		expect(html).toContain('<section id="measures-line"');
		expect(html).toContain(
			'<div class="stats"><div class="stat"><span>Lost or reworked</span> <b>$4.00</b> <small>67% of spend</small></div>'
		);
		expect(html).toContain('<span>Merged pull requests</span> <b>1</b> <small>of 1</small>');
		expect(html).toContain('<span>Autonomy</span> <b>100%</b>');
		expect(html).toContain('<span>Cost per pull request</span>');
		expect(html).toContain('<span>Cost per merged pull request</span>');
		expect(html).toContain('href="#measures"');
	});

	it('leaves Lost and reworked out of the line in a month that spent nothing', () => {
		const html = measuresLine(view({ entries: [line('1', ago(40), 2)], pullStates: null }));
		expect(html).not.toContain('Lost or reworked');
		expect(html).toContain('<span>Draft pull requests</span> <b>0</b>');
	});
});
