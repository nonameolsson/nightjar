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

const clock = (at: Date | number) =>
	new Date(at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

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
		// the hourly read of merges, named apart from the run header's read of the open pull requests
		expect(html).toContain(
			`<h2>Measures <small>merges read ${clock(NOW)}, once an hour</small></h2>`
		);
		expect(html).not.toContain('Code host read');
		// heard as a choice of period, not of a window on the screen
		expect(html).toContain('<div class="windows" role="group" aria-label="Period">');
	});

	it('says how many drafts the Code host has not been asked about yet, and when it next is', () => {
		// #1's draft opened after the last read, so only #9's state is known
		const html = measuresTab(
			view({ pullStates: new Map([...STATES].filter(([u]) => u === url('9'))) })
		);
		const next = clock(NOW.getTime() + 60 * 60_000);
		expect(windowOf(html, 30)).toContain(
			`<small>of 1 draft opened, 1 not read from the Code host yet; next read ${next}</small>`
		);
		expect(html).not.toContain('not read yet');
	});

	it('says its figures plainly, with no word of the ledger or of a claim', () => {
		const win = windowOf(measuresTab(view()), 30);
		expect(win).toContain('<small>1 of 1 merged with no commit by a person</small>');
		expect(win).toContain("<small>median, from its Build's start to the draft</small>");
		expect(win).not.toContain('ledger line');
		expect(win).not.toContain('claim');
		expect(win).not.toContain("commit of a person's");
	});

	it('says why its figures and its rows differ: each Session counted once, a round in a Build that did not land with that Build', () => {
		const html = measuresTab(view());
		const win = windowOf(html, 30);
		expect(win).toContain(
			'Each Session is counted in one row only: a round inside a Build that did not land counts with that Build.'
		);
		// every Session by its kind of work; a kind of rework says what of it was in Builds that did not land, so its row in Lost and reworked and its bar reconcile
		const entries = [
			...ENTRIES,
			line('3', ago(6, 20), 0.5, { step: 'reviewRound' }),
			line('1', ago(10, 40), 0.25, { step: 'reviewRound' })
		];
		const html2 = measuresTab({
			...view(),
			windows: WINDOW_DAYS.map((days) =>
				windowMeasures({
					entries,
					logbooks: BOOKS,
					builds: BUILDS,
					pullStates: STATES,
					now: NOW,
					days
				})
			)
		});
		const win2 = windowOf(html2, 30);
		expect(win2).toContain(
			'<span class="name">Review rounds</span><span class="meter" aria-hidden="true"><i style="inline-size:13%"></i></span><span class="val"><b>$0.75</b> <small>2 Sessions, $0.50 of it in Builds that did not land</small></span>'
		);
		expect(win2).toContain(
			'<span class="what">Review rounds</span><span class="amount"><b>$0.25</b> <small>1 Session</small></span>'
		);
		// a kind with no row of its own in Lost and reworked needs no such note
		expect(win2).toContain('<b>$6.00</b> <small>2 Sessions</small>');
	});

	it('names each kind of work so none reads as a count or as another', () => {
		const html = measuresTab(
			view({
				entries: [
					line('1', ago(1), 2),
					line('1', ago(1, 10), 1, { step: 'review' }),
					line('1', ago(1, 20), 0.5, { step: 'reviewRound' })
				],
				pullStates: null
			})
		);
		expect(html).toContain('<span class="name">Building Tickets</span>');
		expect(html).toContain('<span class="name">Reviewing the diff</span>');
		expect(html).toContain('<span class="name">Review rounds</span>');
		expect(html).not.toContain('<span class="name">Tickets</span>');
		expect(html).not.toContain('<span class="name">Review</span>');
	});

	it('says how many Sessions recorded their models, when not all did', () => {
		const models = [
			{
				model: 'big',
				inputTokens: 1,
				outputTokens: 1,
				cacheReadTokens: 0,
				cacheWriteTokens: 0,
				costUsd: 1
			}
		];
		const html = measuresTab(
			view({ entries: [line('1', ago(1), 1, { models }), line('1', ago(2), 1)], pullStates: null })
		);
		expect(windowOf(html, 7)).toContain(
			'<p class="meta">1 of 2 Sessions recorded their models; the split by model is read from those.</p>'
		);
	});

	it('says a share under half a percent as under 1%, never as 0%', () => {
		// a $0.01 fix round of the $10.01 spent
		const html = measuresTab(
			view({
				entries: [line('1', ago(1), 10), line('1', ago(1, 10), 0.01, { step: 'fix' })],
				pullStates: null
			})
		);
		const week = windowOf(html, 7);
		expect(week).toContain('&lt;1% of spend');
		expect(week).toContain('<b>&lt;1%</b> of the $10.01 spent');
		expect(week).not.toContain('>0% of spend');
	});

	it('heads the Flow with the Builds that began in the window, and says why its count of drafts differs from the figures above', () => {
		const html = measuresTab(view());
		const win = windowOf(html, 30);
		expect(win).toContain('<b>2</b> Builds began from the Go in these 30 days</li>');
		// both drafts in the 30 days came from Builds that began in them, so the counts agree
		expect(win).not.toContain('above counts the');
		// #1's Build began 31 days back and its draft opened in the window
		const late = measuresTab({
			...view(),
			windows: WINDOW_DAYS.map((days) =>
				windowMeasures({
					entries: ENTRIES,
					logbooks: BOOKS,
					builds: [
						build('9', 'draftOpened', ago(40), { pullUrl: url('9') }),
						build('1', 'draftOpened', ago(31), { pullUrl: url('1') }),
						build('3', 'failed', ago(6))
					],
					pullStates: STATES,
					now: NOW,
					days
				})
			)
		});
		expect(windowOf(late, 30)).toContain(
			'<p class="meta">Merged pull requests above counts the 1 draft opened in these days, whenever its Build began.</p>'
		);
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

	it('says nothing was lost, or nothing spent, in place of a total of nothing, and says it once', () => {
		const calm = measuresTab(view({ entries: [line('1', ago(3), 2)], pullStates: null }));
		expect(calm).toContain('<p><b>Nothing</b> lost or reworked of the $2.00 spent</p>');
		expect(windowOf(calm, 7).match(/lost or reworked/g)).toHaveLength(1);
		expect(windowOf(calm, 7)).toContain(
			'<p class="empty">No refused tool calls, flaky tests, failed setups or pauses either.</p>'
		);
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
		expect(html).not.toContain('merges read');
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
