import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Build } from './builds.js';
import type { LogbookEntry } from './logbook.js';
import { measures, type Logbooks, type PullStates } from './measures.js';
import type { MergedRetro, RetroMeasures, RetroSide } from './measures-retros.js';
import { changeMeasures, WINDOW_DAYS, windowMeasures } from './measures-window.js';
import type { Entry } from './spend.js';
import type { MeasuresView } from './ui-measures.js';
import { measuresLine, measuresTab, spanText } from './ui-measures-tab.js';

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
	o: {
		entries?: Entry[];
		pullStates?: PullStates;
		readAt?: string | null;
		retros?: RetroMeasures;
	} = {}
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
		changes: changeMeasures({
			entries,
			logbooks,
			builds: o.entries === undefined ? BUILDS : [],
			pullStates,
			now: NOW
		}),
		note: null,
		fault: null,
		readAt: o.readAt === undefined ? NOW.toISOString() : o.readAt,
		retros: o.retros ?? { merged: [], unlinked: [] }
	};
};

describe('spanText', () => {
	it('says a median to no finer than it means: whole minutes under an hour, hours and minutes under a day, then days and hours', () => {
		expect(spanText(38.5 * 60_000)).toBe('39 min');
		expect(spanText(2 * 60_000)).toBe('2 min');
		expect(spanText(5 * 60_000 + 21_000)).toBe('5 min');
		expect(spanText(20_000)).toBe('&lt;1 min');
		expect(spanText(0)).toBe('0 min');
		expect(spanText(59.6 * 60_000)).toBe('1h 00m');
		expect(spanText(15 * 3_600_000 + 21 * 60_000 + 40_000)).toBe('15h 22m');
		expect(spanText(36 * 3_600_000)).toBe('1d 12h');
		expect(spanText(3 * 86_400_000 + 5.6 * 3_600_000)).toBe('3d 6h');
	});
});

// One headline figure, from its name to its end, its definition included
const figureOf = (win: string, name: string) =>
	win.split(`>${name}</`)[1]?.split('</div>')[0] ?? '';

// One window's section of the tab, from its opening tag to the next window's
const windowOf = (html: string, days: number) =>
	html
		.split(`<section class="mwin" data-window="${String(days)}"`)[1]
		?.split('<section class="mwin"')[0] ?? '';

describe('measuresTab', () => {
	it('draws nothing without a view', () => {
		expect(measuresTab(undefined)).toBe('');
	});

	it('lists under Conflict fixes the costliest pull requests, costliest first, and the most conflicted files, most first', () => {
		const fix = (feature: string, days: number, conflictUsd: number, conflicting: string[]) =>
			build(feature, 'draftOpened', ago(days), {
				kind: 'conflictFix',
				pullUrl: url(feature),
				conflictUsd,
				conflictFix: { gaveUp: false, conflicting }
			});
		const tab = windowOf(
			measuresTab({
				...view(),
				windows: WINDOW_DAYS.map((days) =>
					windowMeasures({
						entries: ENTRIES,
						logbooks: BOOKS,
						builds: [fix('6', 3, 0.25, ['src/b.ts']), fix('5', 2, 4, ['src/a.ts', 'src/b.ts'])],
						pullStates: null,
						now: NOW,
						days
					})
				)
			}),
			30
		);
		const listed = (name: string) =>
			(tab.split(`<ul class="items ${name}">`)[1]?.split('</ul>')[0] ?? '')
				.split('</li>')
				.map((item) =>
					item
						.replace(/<[^>]*>/g, ' ')
						.replace(/\s+/g, ' ')
						.trim()
				)
				.filter((item) => item !== '');
		expect(listed('conflictpulls')).toEqual([
			'#5 Feature 5 pull request #5 1 Conflict fix, $4.00',
			'#6 Feature 6 pull request #6 1 Conflict fix, $0.25'
		]);
		expect(listed('conflictfiles')).toEqual([
			'src/b.ts in 2 Conflict fixes',
			'src/a.ts in 1 Conflict fix'
		]);
	});

	it('links a costly pull request over http too, and says one its Logbook does not name is not known', () => {
		const fix = (feature: string, pullUrl: string | null) =>
			build(feature, 'draftOpened', ago(2), {
				kind: 'conflictFix',
				pullUrl,
				conflictUsd: 1,
				conflictFix: { gaveUp: false, conflicting: ['src/a.ts'] }
			});
		const rowOf = (pullUrl: string | null) => {
			const tab = measuresTab({
				...view(),
				windows: [
					windowMeasures({
						entries: ENTRIES,
						logbooks: BOOKS,
						builds: [fix('5', pullUrl)],
						pullStates: null,
						now: NOW,
						days: 30
					})
				]
			});
			return tab.split('<ul class="items conflictpulls">')[1]?.split('</ul>')[0] ?? '';
		};
		expect(rowOf('http://code.example/pull/5')).toContain('href="http://code.example/pull/5"');
		expect(rowOf(null)).toContain('pull request not known');
		// an address that is no web page is named, never linked
		expect(rowOf('javascript:alert(5)')).toContain('<span class="said">pull request</span>');
		expect(rowOf('javascript:alert(5)')).not.toContain('javascript:');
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
			`<h2><span class="sr">Measures</span> <small>merges read ${clock(NOW)}, once an hour</small></h2>`
		);
		expect(html).not.toContain('Code host read');
		// heard as a choice of period, not of a window on the screen
		expect(html).toContain('<div class="windows" role="group" aria-label="Period">');
	});

	it('says how many drafts the Code host has not been asked about yet, and leaves when it next is to the heading', () => {
		// #1's draft opened after the last read, so only #9's state is known
		const html = measuresTab(
			view({ pullStates: new Map([...STATES].filter(([u]) => u === url('9'))) })
		);
		expect(windowOf(html, 30)).toContain('<small>of 1 draft, 1 not read yet</small>');
		expect(html).not.toContain('next read');
		expect(html).toContain(`<small>merges read ${clock(NOW)}, once an hour</small>`);
		// the figure's definition says what is read, and from where
		expect(windowOf(html, 30)).toContain(
			'<p class="sr">Of the drafts opened in these days, those the Code host says merged. It is asked once an hour.</p>'
		);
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
		// the lede says only how to read the rows; how a Session is counted folds under it, as a figure's definition does
		expect(win).toContain(
			'<div class="lede"><p>Costliest first. Open a row for what is behind it and what to change.</p> <details class="define" data-key="define-30-lost"><summary data-fold="define-30-lost">How each Session is counted</summary><p>In one row only: a round inside a Build that did not land counts with that Build. The rows of dollars add up to the total above.</p></details></div>'
		);
		expect(windowOf(html, 7)).toContain('data-key="define-7-lost"');
		// every Session by its kind of work; a kind of rework says what of it was in Builds that did not land, so its row in Lost or reworked and its bar reconcile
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
			'<span class="name">Review rounds</span><span class="meter" aria-hidden="true"><i style="inline-size:11%"></i></span><span class="val"><b>$0.75</b> <small>2 Sessions, $0.50 of it in Builds that did not land</small></span>'
		);
		// a kind of rework draws its bar in Fault Red, as Lost or reworked's bars are, and the list's heading says what the red bar is
		expect(win2).toContain('<li data-rework="true"><span class="name">Review rounds</span>');
		expect(win2).toContain('<li><span class="name">Building Tickets</span>');
		expect(win2).toContain(
			'<h4>By kind of work <small><i class="rework-key" aria-hidden="true"></i>rework, counted in Lost or reworked</small></h4>'
		);
		expect(win2).toContain(
			'<span class="what">Review rounds</span><span class="amount"><b>$0.25</b> <small>1 Session</small></span>'
		);
		// a kind with no row of its own in Lost or reworked needs no such note
		expect(win2).toContain('<b>$6.00</b> <small>2 Sessions</small>');
	});

	it('names each kind of work so none reads as a count or as another', () => {
		const html = measuresTab(
			view({
				entries: [
					line('1', ago(1), 2),
					line('1', ago(1, 10), 1, { step: 'review' }),
					line('1', ago(1, 20), 0.5, { step: 'reviewRound' }),
					line('', ago(1, 30), 0.5, { step: 'shortlist' })
				],
				pullStates: null
			})
		);
		expect(html).toContain('<span class="name">Shortlists</span>');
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

	it("opens each figure's definition from its name, a fold a keyboard and a finger reach, kept open across a swap by its window's key", () => {
		const html = measuresTab(view());
		const win = windowOf(html, 30);
		expect(win).toContain(
			'<dt><details class="define" data-key="define-30-autonomy"><summary data-fold="define-30-autonomy">Autonomy</summary><p class="sr">The share of merged pull requests whose commits are all Nightjar&#39;s: one commit by a person counts against it.</p></details></dt><dd><b>100%</b>'
		);
		// the eye reads it under the figure's change, so opening it leaves the value where it was
		expect(figureOf(win, 'Autonomy')).toMatch(
			/<\/dd><dd><span class="delta">[\s\S]*<\/dd><dd class="def" aria-hidden="true">The share of merged pull requests whose commits are all Nightjar&#39;s: one commit by a person counts against it.<\/dd>$/
		);
		for (const figure of ['merged', 'cost-per-pull', 'cost-per-merged']) {
			expect(win).toContain(`<details class="define" data-key="define-30-${figure}">`);
		}
		expect(figureOf(win, 'Median cost per pull request')).toContain(
			'<p class="sr">The middle of what each draft cost: the Sessions behind it, from its Build&#39;s start through the rounds on the draft.</p>'
		);
		expect(figureOf(win, 'Spend per merged pull request')).toContain(
			'<p class="sr">Everything these days spent, failed work included, divided by the pull requests that merged.</p>'
		);
		// each window keeps its own folds
		expect(windowOf(html, 7)).toContain('data-key="define-7-autonomy"');
		// nothing is said on hover alone
		expect(html).not.toContain('<div class="figure" title=');
		// the time to a pull request says what it is in its small line
		expect(win).toContain('<dt>Time to pull request</dt>');
	});

	it("draws each Lost row's bar as long as its share of the window's spend, and none on a row that cost nothing", () => {
		const entries = [
			...ENTRIES,
			line('3', ago(6, 20), 0.5, { step: 'reviewRound' }),
			line('1', ago(10, 40), 0.25, { step: 'reviewRound' }),
			line('1', ago(10, 50), 0, { step: 'conflicts' })
		];
		const html = measuresTab({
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
		const win = windowOf(html, 30);
		const row = (key: string) => win.split(`id="${key}"`)[1]?.split('</summary>')[0] ?? '';
		// $4.50 of the $6.75 spent, and $0.25 of it: not as long as the costliest row, but as its share
		expect(row('lost-30-unlanded')).toContain(
			'<span class="lostbar" aria-hidden="true"><i style="inline-size:67%"></i></span>'
		);
		// under 5% it is marked small, so a phone leaves out what would be a stray tick
		expect(row('lost-30-review-rounds')).toContain(
			'<span class="lostbar" data-small="true" aria-hidden="true"><i style="inline-size:4%"></i></span>'
		);
		// a row that cost nothing says so, and draws no bar
		expect(row('lost-30-conflicts')).toContain(
			'<span class="amount"><b>$0.00</b> <small>1 Session</small></span><span class="share">none</span>'
		);
		expect(row('lost-30-conflicts')).not.toContain('lostbar');
		// nor does its bar under Where the money went
		expect(win).toContain(
			'<span class="name">Conflict fixes</span><span class="meter" aria-hidden="true"></span>'
		);
		// a kind that answered a pull request's fact wears that fact's mark before its name, as every view draws it; the others wear none
		expect(row('lost-30-conflicts')).toMatch(
			/<span class="what"><svg class="fm"[^]*?<\/svg>Conflict fixes<\/span>/
		);
		expect(row('lost-30-review-rounds')).toContain('<span class="what">Review rounds</span>');
	});

	it('labels the daily chart with the costliest day and the Daily limit, dates it every so often, and says in its table which days passed the limit', () => {
		const entries = [line('1', ago(2), 4), line('1', ago(1), 1)];
		const daily = (dailyUsd: number) =>
			measuresTab({
				...view({ entries, pullStates: null }),
				windows: WINDOW_DAYS.map((days) =>
					windowMeasures({
						entries,
						logbooks: new Map(),
						builds: [],
						pullStates: null,
						now: NOW,
						days,
						dailyUsd
					})
				)
			});
		const week = windowOf(daily(3), 7);
		// $4.00 at the top, the $3.00 limit at 75%: far enough apart for each to sit on its height
		expect(week).toContain(
			'<div class="scale"><span style="inset-block-end:100%">$4.00</span><span style="inset-block-end:75%">limit $3.00</span></div>'
		);
		expect(week).toContain(
			'<small>the dashed line is the Daily limit, $3.00; <i class="over-mark" aria-hidden="true"></i>1 day over it</small>'
		);
		expect(week).not.toContain('up to $');
		// every day's dollars sit in a fold under the chart, kept open across a swap by its window's key, so a keyboard and a finger read a day the columns only show, and a screen reader hears which day went over
		expect(week).toContain(
			'<details class="days" data-key="days-7"><summary data-fold="days-7">Every day</summary><table><caption class="sr">Spend each day</caption><tbody>'
		);
		expect(windowOf(daily(3), 30)).toContain('<details class="days" data-key="days-30">');
		expect(week).not.toContain('<table class="sr">');
		expect(week).toContain(
			`<tr><th scope="row">${new Date(NOW.getTime() - 2 * DAY).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</th><td>$4.00, over the Daily limit</td></tr>`
		);
		expect(week.match(/over the Daily limit<\/td>/g)).toHaveLength(1);
		// two labels close enough to touch part, the higher above its height, the lower below
		expect(windowOf(daily(3.5), 7)).toContain(
			'<span data-place="above" style="inset-block-end:100%">$4.00</span><span data-place="below" style="inset-block-end:88%">limit $3.50</span>'
		);
		// a date for each of the 7 days, today last under its column
		const ticks = (days: number) =>
			windowOf(daily(3), days).split('<div class="ticks">')[1]?.split('</div>')[0] ?? '';
		expect(ticks(7).match(/<span/g)).toHaveLength(7);
		expect(ticks(7)).toMatch(/<span style="left:92\.9%">today<\/span>$/);
		expect(ticks(7).match(/data-minor/g)).toHaveLength(3);
		// each week over 30 days, today at the right end; each fortnight over 90, every other one going on a phone
		expect(ticks(30).match(/<span/g)).toHaveLength(5);
		expect(ticks(30)).toMatch(/<span data-end="true">today<\/span>$/);
		expect(ticks(30)).not.toContain('data-minor');
		expect(ticks(90).match(/<span/g)).toHaveLength(7);
		expect(ticks(90).match(/data-minor/g)).toHaveLength(3);
	});

	it('heads the Flow with the Builds that began in the window, so its count of drafts reads as a set apart from the figures above', () => {
		const html = measuresTab(view());
		const win = windowOf(html, 30);
		expect(win).toContain(
			'<h3>Flow <small>of the Builds that began from the Go in these 30 days</small></h3>'
		);
		expect(win).toContain('<b>2</b> Builds began</li>');
		expect(win).toContain(
			'<i class="shape" aria-hidden="true"></i>of them, <b>1</b> opened a draft</li>'
		);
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
		// the figures count the draft opened in the window; the Flow, none, as no Build that began in it opened one, and no line has to reconcile them
		expect(windowOf(late, 30)).toContain('<small>of 1 draft</small>');
		expect(windowOf(late, 30)).toContain('of them, <b>0</b> opened a draft</li>');
		expect(late).not.toContain('above counts the');
	});

	it('says what an arrow compares with, or that no Session is recorded before the window', () => {
		const html = measuresTab(view());
		expect(html).toContain('Each arrow compares with the 30 days before');
		expect(html).toContain('No Session is recorded before these 90 days, so nothing is compared.');
		expect(html).not.toContain('ledger');
	});

	it('gives the time from a draft to its merge, the wait on your review, as a figure beside the time to a pull request, and not again in the Flow', () => {
		const win = windowOf(measuresTab(view()), 30);
		// #1 merged 23 hours after its draft
		expect(figureOf(win, 'Time to merge')).toContain(
			'<dd><b>23h 00m</b> <small>1 merge</small></dd><dd><span class="delta">1 merge, too few to compare</span></dd>'
		);
		expect(win).toContain(
			'<details class="define" data-key="define-30-time-to-merge"><summary data-fold="define-30-time-to-merge">Time to merge</summary><p class="sr">From a draft opening to its merge: the time it waited on your review.</p></details>'
		);
		expect(win.indexOf('Time to pull request')).toBeLessThan(win.indexOf('>Time to merge<'));
		expect(win).not.toContain('From a draft to its merge:');
		// 3 merges in each 30 days: now a day slower, 47 hours after each draft against 23
		const feats = ['11', '12', '13', '21', '22', '23'];
		const at = (f: string) => (f.startsWith('2') ? 40 : 10);
		const entries = feats.map((f) => line(f, ago(at(f), 30), 1));
		const logbooks: Logbooks = new Map(
			feats.map((f) => [f, [claim(f, ago(at(f))), draft(f, ago(at(f), 60))]])
		);
		const merged = new Map(
			feats.map((f) => [
				url(f),
				{ merged: true, mergedAt: ago(at(f) - (f.startsWith('2') ? 1 : 2)), commits: [ours] }
			])
		);
		const slower = windowOf(
			measuresTab({
				...view(),
				windows: WINDOW_DAYS.map((days) =>
					windowMeasures({ entries, logbooks, builds: [], pullStates: merged, now: NOW, days })
				)
			}),
			30
		);
		expect(figureOf(slower, 'Time to merge')).toContain(
			'<dd><b>1d 23h</b> <small>median of 3 merges</small></dd><dd><span class="delta"><i class="arrow" data-way="up" aria-hidden="true"></i>1d 0h slower<span class="sr"> than the 30 days before</span></span></dd>'
		);
		// with no Code host that says what merged, there is no figure
		expect(measuresTab(view({ pullStates: null, readAt: null }))).not.toContain('Time to merge');
	});

	it('draws no change on a figure that rests on too few merges or drafts, and says so in words', () => {
		const win = windowOf(measuresTab(view()), 30);
		// 1 merge of 1 draft now, 1 of 1 the 30 days before
		const fig = (name: string) => figureOf(win, name);
		expect(fig('Autonomy')).toContain(
			'<dd><span class="delta">1 merge, too few to compare</span></dd>'
		);
		expect(fig('Spend per merged pull request')).toContain('1 merge, too few to compare');
		expect(fig('Median cost per pull request')).toContain('1 draft, too few to compare');
		expect(fig('Time to pull request')).toContain('1 draft, too few to compare');
		expect(fig('Merged pull requests')).toContain('1 draft, too few to compare');
		const headline = win.split('<dl class="headline">')[1]?.split('</dl>')[0] ?? '';
		expect(headline).not.toContain('class="arrow"');
		// the window's line names the rule once
		expect(win).toContain(
			'Each arrow compares with the 30 days before; none is drawn on fewer than 3 merges or drafts, or on more drafts not read yet than merges.'
		);
		// Lost or reworked's dollars over the whole window keep their arrow
		expect(win).toContain('<p class="since"><span class="delta"><i class="arrow" data-way="up"');
	});

	it('says a figure on merges is too soon to compare while most of its drafts are not read yet', () => {
		// 3 drafts and 3 merges in each 30 days, then 4 drafts more this week the Code host has not been asked about
		const feats = ['11', '12', '13', '21', '22', '23', '31', '32', '33', '34'];
		const at = (f: string) => (f.startsWith('2') ? 40 : f.startsWith('3') ? 2 : 10);
		const entries = feats.map((f) => line(f, ago(at(f), 30), 1));
		const logbooks: Logbooks = new Map(
			feats.map((f) => [f, [claim(f, ago(at(f))), draft(f, ago(at(f), 60))]])
		);
		const merged = new Map(
			feats
				.filter((f) => !f.startsWith('3'))
				.map((f) => [url(f), { merged: true, mergedAt: ago(at(f) - 1), commits: [ours] }])
		);
		const html = measuresTab({
			...view(),
			windows: WINDOW_DAYS.map((days) =>
				windowMeasures({ entries, logbooks, builds: [], pullStates: merged, now: NOW, days })
			)
		});
		const win = windowOf(html, 30);
		const fig = (name: string) => figureOf(win, name);
		// the Merged figure says how many are not read, so its change only says it is too soon
		expect(fig('Merged pull requests')).toContain('<small>of 7 drafts, 4 not read yet</small>');
		expect(fig('Merged pull requests')).toContain(
			'<dd><span class="delta">too soon to compare</span></dd>'
		);
		expect(fig('Autonomy')).toContain('4 drafts not read yet, too soon to compare');
		expect(fig('Spend per merged pull request')).toContain(
			'4 drafts not read yet, too soon to compare'
		);
		expect(fig('Time to merge')).toContain('4 drafts not read yet, too soon to compare');
		// the figures on drafts compare
		expect(fig('Median cost per pull request')).toContain('the same');
		expect(fig('Median cost per pull request')).not.toContain('to compare');
	});

	it('says nothing was spent before in place of a change in what was lost, when the window before spent nothing', () => {
		const entries = [
			line('9', ago(40, 30), 0),
			line('3', ago(6, 10), 4, { refused: ['Bash: curl https://x'] })
		];
		const html = measuresTab({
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
		const win = windowOf(html, 30);
		expect(win).toContain(
			'<p class="since"><span class="delta">nothing spent the 30 days before</span></p>'
		);
		expect(win).not.toContain('of spend then');
		expect(win).toContain(
			'<span class="what">Builds that failed, were handed back or were stopped</span><span class="amount"><b>$4.00</b> <small>1 Build</small></span><span class="share" title="Of $4.00 spent in the window">100% of spend</span><span class="delta">nothing spent the 30 days before</span>'
		);
	});

	it('groups the Builds that did not land by reason, each reason with its Builds linked to their Logbooks', () => {
		const builds = [
			build('5', 'failed', ago(5), { reason: 'git commit failed: the index is locked' }),
			build('6', 'failed', ago(4), { reason: 'git commit failed: the index is locked' }),
			build('7', 'handedBack', ago(3), { reason: '' })
		];
		const entries = [line('5', ago(5, 5), 3), line('6', ago(4, 5), 1), line('7', ago(3, 5), 2)];
		const html = measuresTab({
			...view(),
			windows: WINDOW_DAYS.map((days) =>
				windowMeasures({
					entries,
					logbooks: new Map(),
					builds,
					pullStates: new Map(),
					now: NOW,
					days
				})
			)
		});
		const win = windowOf(html, 7);
		expect(win).toContain(
			'<li class="reason"><span class="why">Failed: git commit failed: the index is locked <span class="said">2 Builds</span></span><b>$4.00</b><ul class="builds"><li><a class="open" href="/features/5?from=measures">#5 Feature 5</a> <small>$3.00</small></li><li><a class="open" href="/features/6?from=measures">#6 Feature 6</a> <small>$1.00</small></li></ul></li>'
		);
		expect(win).toContain(
			'<span class="why">Handed back: no reason recorded <span class="said">1 Build</span></span><b>$2.00</b>'
		);
		// the costliest reason first
		expect(win.indexOf('the index is locked')).toBeLessThan(win.indexOf('no reason recorded'));
	});

	it('names a Feature by the title the page knows where its Builds recorded none', () => {
		const html = measuresTab({
			...view(),
			windows: WINDOW_DAYS.map((days) =>
				windowMeasures({
					entries: ENTRIES,
					logbooks: new Map([
						[
							'3',
							[
								claim('3', ago(6)),
								{ at: ago(6, 1), feature: '3', kind: 'setup', command: 'npm ci', ok: false }
							]
						]
					]),
					builds: BUILDS.map((b) => ({ ...b, title: null })),
					pullStates: STATES,
					now: NOW,
					days,
					titles: new Map([['3', 'Saved views']])
				})
			)
		});
		const win = windowOf(html, 30);
		expect(win).toContain(
			'<a class="open" href="/features/3?from=measures">#3 Saved views</a> <small>$4.00</small>'
		);
		expect(win).toContain(
			'<code>npm ci</code> <span class="said">failed 1 time</span> <a class="open" href="/features/3?from=measures">#3 Saved views</a>'
		);
	});

	it('opens the rest of a long row in place, a fold that keeps its key across a swap', () => {
		// twelve Features, each with a fix round on a Build that opened its draft
		const feats = Array.from({ length: 12 }, (_, i) => String(40 + i));
		const entries = feats.map((f, i) => line(f, ago(2, i), 1 + i / 100, { step: 'fix' }));
		const builds = feats.map((f) => build(f, 'draftOpened', ago(3)));
		const html = measuresTab({
			...view(),
			windows: WINDOW_DAYS.map((days) =>
				windowMeasures({
					entries,
					logbooks: new Map(),
					builds,
					pullStates: null,
					now: NOW,
					days
				})
			)
		});
		const row =
			windowOf(html, 7).split('id="lost-7-fix-rounds"')[1]?.split('</div></details>')[0] ?? '';
		const shown = row.split('<details class="rest"')[0] ?? '';
		expect(shown.match(/<li>/g)).toHaveLength(8);
		expect(row).toContain(
			'<details class="rest" data-key="lost-7-fix-rounds-more"><summary data-fold="lost-7-fix-rounds-more">and 4 more</summary><ul class="items"><li>'
		);
		expect(row.split('<details class="rest"')[1]?.match(/<li>/g)).toHaveLength(4);
		expect(html).not.toContain('<li class="meta">and');
	});

	it('leads with both costs, the merged one over all the spend', () => {
		const html = measuresTab(view());
		expect(html).toContain('Merged pull requests');
		expect(html).toContain('Median cost per pull request');
		expect(html).toContain('Spend per merged pull request');
		expect(html).toContain('$6.00 spent ÷ 1 merged');
	});

	it('says in each row what to change, or that there is nothing to change, and names its rounds as the money list does', () => {
		// on #1, whose draft opened: a Quick round, a Fix round, a Session that failed on an overloaded model and was tried again, a flaky test and a Pause
		const entries = [
			...ENTRIES,
			line('1', ago(10, 40), 0.3, { step: 'quick' }),
			line('1', ago(10, 45), 0.2, { step: 'fix' }),
			line('1', ago(10, 50), 0.1, { outcome: 'failed: overloaded', failure: 'passing' })
		];
		const logbooks: Logbooks = new Map([
			...BOOKS,
			[
				'1',
				[
					...(BOOKS.get('1') ?? []),
					{ at: ago(10, 55), feature: '1', kind: 'flaky', tests: ['src/a.spec.ts > waits'] },
					{ at: ago(9), feature: '1', kind: 'paused', why: 'Daily limit: resets at midnight' }
				]
			]
		]);
		const win = windowOf(
			measuresTab({
				...view(),
				windows: WINDOW_DAYS.map((days) =>
					windowMeasures({ entries, logbooks, builds: BUILDS, pullStates: STATES, now: NOW, days })
				)
			}),
			30
		);
		const fixOf = (name: string) =>
			win
				.split(`<span class="what">${name}</span>`)[1]
				?.split('<p class="fix">')[1]
				?.split('</p>')[0] ?? '';
		// one Lost row holds both kinds of round the money list splits, named after them both
		expect(win).toContain('<span class="name">Quick rounds</span>');
		expect(win).toContain('<span class="name">Fix rounds</span>');
		expect(win).toContain(
			'<span class="what">Fix and Quick rounds</span><span class="amount"><b>$0.50</b> <small>2 Sessions</small></span>'
		);
		expect(win).not.toContain('after a red check');
		expect(fixOf('Sessions that failed and were tried again')).toBe(
			"A passing fault, such as an overloaded model, needs nothing. A Session that reached its budget had too much to do: split such Tickets smaller, or raise limits.ticketUsd in factory.json. A lasting fault is in the Session's Transcript; open it to see what broke."
		);
		expect(fixOf('Flaky tests')).toBe(
			"Fix or quarantine each test named here, or name it in the repo's guidance so Sessions do not chase it. Each ran the check again, though no Fix round was spent."
		);
		expect(fixOf('Pauses')).toBe(
			'A Pause on the Daily limit: raise <code>dailyUsd</code> in your own settings, or give the Go to fewer Features a day. One on a Rate limit or a Usage limit is set outside Nightjar: nothing to change.'
		);
		// the retro reads the last 30 days whichever period is picked, so the row says so rather than "these"
		expect(fixOf('Builds that failed, were handed back or were stopped')).toContain(
			"it reads the last 30 days' failed and handed-back Sessions and proposes changes"
		);
	});

	it('explains nothing beside the period switch: How this works says what each measure counts', () => {
		const html = measuresTab(view());
		expect(html).toContain(
			'<div class="mtools"><div class="windows" role="group" aria-label="Period">'
		);
		expect(html).not.toContain('How these are counted');
		expect(html).not.toContain('class="keys"');
		// the ? button's Article says what the keys do, in its own Article
		const article = readFileSync('docs/articles/measures.md', 'utf8');
		expect(article).toMatch(/^# Measures$/m);
		expect(article).toContain('the keys 7, 3 and 9 pick 7, 30 and 90 days');
	});

	it('lists what was lost, opening to the Feature behind it, with no code name on show', () => {
		const html = measuresTab(view());
		expect(html).toContain('Lost or reworked');
		expect(html).toContain('data-key="lost-30-unlanded"');
		expect(html).toContain('data-key="lost-30-refused"');
		// each refused call's link says to a screen reader which call it is for, so five read as five
		expect(html).toContain(
			`<code>Bash: curl https://x</code> <span class="said">1 time, stays denied: network</span> <a class="open" href="/sessions/${encodeURIComponent(`s-3-${ago(6, 10)}`)}?from=measures">last Session<span class="sr"> for Bash: curl https://x</span></a>`
		);
		expect(html).not.toMatch(/>last Session<\/a>/);
		expect(html).toContain('/features/3');
		expect(html).not.toContain('unlanded<');
		expect(html).not.toContain('draftOpened');
	});

	it('leads each window with what it lost or reworked, its share of the spend and its change, over the figures', () => {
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
		// a window that spent and lost nothing is the factory running clean: washed in Built Green, not Fault Red
		expect(calm).toContain('<div class="lead" data-lost="clean"><p><b>Nothing</b>');
		expect(windowOf(calm, 7).match(/lost or reworked/g)).toHaveLength(1);
		expect(windowOf(calm, 7)).toContain(
			'<p class="empty">No refused tool calls, flaky tests, failed setups or pauses either.</p>'
		);
		const idle = measuresTab(view({ entries: [line('1', ago(20), 2)], pullStates: null }));
		expect(idle).toContain('<p>Nothing spent in the last 7 days</p>');
		// one that spent nothing has nothing to praise: it stays on Paper Wash
		expect(idle).toContain('<div class="lead" data-lost="idle"><p>Nothing spent');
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

	it('puts the rows to change first straight under the lead, a line each of its name linked to its row and its dollars, with no repeat of what to change', () => {
		const html = measuresTab(view());
		const win = windowOf(html, 30);
		expect(win).toContain(
			'<details class="lost" id="lost-30-unlanded" data-key="lost-30-unlanded">'
		);
		const first =
			'<section class="first" id="first-30"><h3>Change first</h3><ol><li><a class="open" href="#lost-30-unlanded" data-lost="lost-30-unlanded">Builds that failed, were handed back or were stopped</a> <b>$4.00</b></li></ol></section>';
		expect(win).toContain(first);
		// after the lead, before the figures
		expect(win.indexOf('<div class="lead">')).toBeLessThan(win.indexOf(first));
		expect(win.indexOf(first)).toBeLessThan(win.indexOf('<dl class="headline">'));
		// what to change is said once, in the row the link opens
		expect(win.match(/nightjar retro/g)).toHaveLength(1);
		// the refused call cost no dollars, so the costly row goes alone
		expect(win).not.toContain('data-lost="lost-30-refused"');
		// the row it names offers the way back; a row it does not name has none
		const row = (key: string) => win.split(`id="${key}"`)[1]?.split('</details>')[0] ?? '';
		expect(row('lost-30-unlanded')).toContain(
			'<a class="open back" href="#first-30" data-back="lost-30-unlanded">Back to Change first</a></div>'
		);
		expect(row('lost-30-refused')).not.toContain('data-back');
	});

	it('offers to open every Lost row at once beside its heading, where there is more than one', () => {
		const html = measuresTab(view());
		expect(windowOf(html, 30)).toContain(
			'<div class="losthead"><h3>Lost or reworked</h3><button type="button" class="openall" data-openall="30">Open all</button></div>'
		);
		// one row has its own fold, and needs no button
		const one = measuresTab(view({ entries: [line('1', ago(1), 2, { refused: ['Bash: x'] })] }));
		expect(windowOf(one, 7)).toContain('<div class="losthead"><h3>Lost or reworked</h3></div>');
	});

	it('says a fault in reading the Code host over the figures it leaves stale, in Ink with the amber mark, and what to do', () => {
		const html = measuresTab({
			...view(),
			fault: 'Autonomy may be out of date: could not read the Code host: gh is signed out'
		});
		const win = windowOf(html, 30);
		const fault =
			'<p class="fault"><span>Autonomy may be out of date: could not read the Code host: gh is signed out. Check the Code host\'s sign-in: <code>nightjar doctor</code> says what is wrong, and for GitHub, <code>gh auth status</code>.</span></p>';
		expect(win).toContain(`${fault}<dl class="headline">`);
		// not in the Muted line under the figures
		expect(win).not.toContain('<p class="empty">Autonomy');
		expect(windowOf(measuresTab(view()), 30)).not.toContain('class="fault"');
	});

	// A view of the given history, its windows read as the page reads them
	const viewOf = (o: {
		entries: Entry[];
		builds?: Build[];
		logbooks?: Logbooks;
		quickCheck?: boolean;
	}): MeasuresView => {
		const logbooks = o.logbooks ?? new Map();
		return {
			measures: measures({ entries: o.entries, logbooks, pullStates: null, now: NOW }),
			windows: WINDOW_DAYS.map((days) =>
				windowMeasures({
					entries: o.entries,
					logbooks,
					builds: o.builds ?? [],
					pullStates: null,
					now: NOW,
					days,
					...(o.quickCheck === undefined ? {} : { quickCheck: o.quickCheck })
				})
			),
			changes: [],
			note: null,
			fault: null,
			readAt: null,
			retros: { merged: [], unlinked: [] }
		};
	};

	it('says how much of the lost total is yours to fix, and in the Builds row what was stopped or met a passing fault', () => {
		// #3 failed on what the repo can fix ($4), #5 was stopped ($2), #1 landed ($2)
		const entries = [line('1', ago(10, 30), 2), line('3', ago(6, 10), 4), line('5', ago(5, 10), 2)];
		const builds = [
			build('1', 'draftOpened', ago(10)),
			build('3', 'failed', ago(6), { reason: 'the check stayed red' }),
			build('5', 'stopped', ago(5), { reason: 'stopped by a person' })
		];
		const win = windowOf(measuresTab(viewOf({ entries, builds })), 30);
		expect(win).toContain(
			'<div class="lead"><p><b>$6.00</b> lost or reworked, <b>75%</b> of the $8.00 spent; <b>$4.00</b> of it yours to fix</p>'
		);
		expect(win).toContain(
			'<span class="amount"><b>$6.00</b> <small>2 Builds</small></span><small class="notyours">$2.00 of it stopped</small>'
		);
		// Change first gives what a change to the repo could save
		expect(win).toContain('data-lost="lost-30-unlanded">');
		expect(win.split('<section class="first"')[1]).toContain(
			'</a> <b>$4.00<small> yours to fix</small></b>'
		);
		// a Passing fault is not the repo's either
		const overloaded = builds.map((b) =>
			b.feature === '5'
				? {
						...b,
						state: 'failed' as const,
						reason: 'API Error: 529 overloaded',
						passingFault: true as const
					}
				: b
		);
		expect(windowOf(measuresTab(viewOf({ entries, builds: overloaded })), 30)).toContain(
			'<small class="notyours">$2.00 of it failed on a passing fault</small>'
		);
		// with all of it stopped, none is yours, and Change first names no row of it
		const stopped = builds.map((b) =>
			b.feature === '3' ? { ...b, state: 'stopped' as const } : b
		);
		const calm = windowOf(measuresTab(viewOf({ entries, builds: stopped })), 30);
		expect(calm).toContain('of the $8.00 spent; none of it yours to fix</p>');
		expect(calm).not.toContain('<section class="first"');
		// with none of it stopped, the lead says the total alone
		expect(windowOf(measuresTab(view()), 30)).toContain('of the $6.00 spent</p>');
	});

	it('marks the refused calls allowedCommands cannot allow, and offers the rest ready to copy', () => {
		const entries = [
			line('1', ago(3), 1, {
				refused: [
					'Bash: git push',
					'Bash: npm run e2e',
					'Bash: curl https://registry.example.com/pkg',
					'Bash: docker compose up -d'
				]
			})
		];
		const win = windowOf(measuresTab(viewOf({ entries })), 30);
		const row = win.split('id="lost-30-refused"')[1]?.split('</details>')[0] ?? '';
		expect(row).toContain(
			'<code>Bash: git push</code> <span class="said">1 time, stays denied: git writes</span>'
		);
		expect(row).toContain(
			'<code>Bash: curl https://registry.example.com/pkg</code> <span class="said">1 time, stays denied: network</span>'
		);
		expect(row).toContain('<code>Bash: npm run e2e</code> <span class="said">1 time</span>');
		const list = '&#34;npm run e2e&#34;, &#34;docker compose up -d&#34;';
		expect(row).toContain(
			`in factory.json: <code class="paste">${list}</code> <button type="button" class="copy" data-copy="${list}" aria-label="Copy the commands for allowedCommands">copy</button> <span class="denied">The calls marked as staying denied cannot be added:`
		);
		// with none it could allow, it offers none
		const denied = windowOf(
			measuresTab(viewOf({ entries: [line('1', ago(3), 1, { refused: ['Bash: git push'] })] })),
			30
		);
		expect(denied).toContain('None of these can be added to <code>allowedCommands</code>');
		expect(denied).not.toContain('class="copy"');
	});

	it('offers no command that writes its output to a file for allowedCommands, and says why', () => {
		const refused = ['Bash: npm test > out.log 2>&1', 'Bash: npm run e2e'];
		const win = windowOf(measuresTab(viewOf({ entries: [line('1', ago(3), 1, { refused })] })), 30);
		const row = win.split('id="lost-30-refused"')[1]?.split('</details>')[0] ?? '';
		expect(row).toContain('1 time, stays denied: writes to a file</span>');
		expect(row).toContain('data-copy="&#34;npm run e2e&#34;"');
		expect(row).toContain('writes its output to a file with <code>&#62;</code> is refused');
	});

	it('points Fix rounds at the repo guidance, not at a quickCheck, once the repo has one', () => {
		const entries = [
			line('1', ago(3), 1),
			line('1', ago(3, 20), 0.5, { step: 'fix', outcome: 'round 1' })
		];
		const builds = [build('1', 'draftOpened', ago(3))];
		const fix = (v: MeasuresView) =>
			windowOf(measuresTab(v), 30).split('id="lost-30-fix-rounds"')[1]?.split('</p>')[0] ?? '';
		expect(fix(viewOf({ entries, builds }))).toContain('A <code>quickCheck</code> in factory.json');
		const has = fix(viewOf({ entries, builds, quickCheck: true }));
		expect(has).toContain('already catches the cheap failures');
		expect(has).not.toContain('A <code>quickCheck</code> in factory.json');
		// a Quick round in the window shows the repo has one
		const ran = [...entries, line('1', ago(3, 10), 0.1, { step: 'quick', outcome: 'round 1' })];
		expect(fix(viewOf({ entries: ran, builds }))).toContain('already catches the cheap failures');
	});

	it('gives no median from a draft to its merge on fewer than three merges', () => {
		const html = measuresTab(view());
		const merge = (days: number) => figureOf(windowOf(html, days), 'Time to merge');
		expect(merge(30)).toContain('<small>1 merge</small>');
		expect(merge(90)).toContain('<small>average of 2 merges</small>');
		expect(html).not.toContain('median of 1 merge');
		expect(html).not.toContain('median of 2 merges');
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

	it('says how the numbers fill in, before any Session is recorded, with no period to pick yet', () => {
		const html = measuresTab(view({ entries: [], pullStates: null }));
		expect(html).toContain('No Session is recorded yet.');
		expect(html).not.toContain('<section class="mwin"');
		expect(html).not.toContain('aria-label="Period"');
		expect(html).not.toContain('<button');
	});
});

describe('the Since switch', () => {
	const under = (model: string) => ({ model, effort: 'high', guidance: {}, nightjar: '1.0.0' });
	const changed = [
		line('9', ago(40, 30), 1, { fingerprint: under('sonnet') }),
		line('1', ago(10, 30), 2, { fingerprint: under('opus') })
	];
	const shown = () =>
		measuresTab(
			view({
				entries: changed,
				pullStates: new Map()
			})
		);
	const id = String(Date.parse(ago(10, 20)));

	it('lists each change in the periods that reach it, and draws its section beside the periods', () => {
		const html = shown();
		const option = `<option value="${id}">model changed on Nov 16</option>`;
		// a change 10 days back is in the 30 and the 90, not in the 7
		expect(html).toContain('<span class="mpick" data-window="7">No setup change found</span>');
		expect(html).toContain(
			`<select data-msince="30"><option value="">no change picked</option>${option}`
		);
		expect(html).toContain(
			`<select data-msince="90"><option value="">no change picked</option>${option}`
		);
		const section = html.split(`<section class="mwin msince" data-window="since-${id}"`)[1] ?? '';
		expect(section).toContain(`data-change="${id}"`);
		expect(section).toContain('Builds that began since model changed on Nov 16');
	});

	it('says why a figure has no arrow', () => {
		const section = shown().split('class="mwin msince"')[1] ?? '';
		expect(section).toContain('no drafts, too few to compare');
		expect(section).not.toContain('data-way=');
	});
});

describe('the Retros section', () => {
	const side = (from: number, to: number, over: Partial<RetroSide> = {}): RetroSide => ({
		from: ago(from),
		to: ago(to),
		builds: 6,
		sessions: 20,
		failed: 5,
		tickets: 8,
		fixRounds: 4,
		spec: 3,
		standards: 9,
		noAxis: 0,
		reviewRounds: 3,
		merged: 4,
		personCommits: 2,
		...over
	});
	// before the merge, 6 Builds; after it, 3, none of whose pull requests merged
	const retro = (over: Partial<MergedRetro> = {}): MergedRetro => ({
		retro: 'retro-2026-09-30',
		feature: '50',
		title: 'Tighten the lint rules',
		url: url('50'),
		mergedAt: ago(45),
		before: side(75, 45),
		after: side(45, 15, {
			builds: 3,
			sessions: 7,
			failed: 1,
			tickets: 3,
			fixRounds: 2,
			spec: 0,
			standards: 2,
			reviewRounds: 1,
			merged: 0,
			personCommits: 0
		}),
		soFar: false,
		...over
	});
	const OPEN = '<section class="retros" id="measures-retros" tabindex="-1">';
	const retrosOf = (r: RetroMeasures) =>
		measuresTab(view({ retros: r }))
			.split(OPEN)[1]
			?.split('</section>')[0] ?? '';
	const rowOf = (html: string, name: string) =>
		html.split(`<tr><th scope="row">${name}</th>`)[1]?.split('</tr>')[0] ?? '';
	const NO_CHANGE = '<td class="change"></td>';

	it('draws one table a merged Retro Feature, under every period, with the five numbers before its merge and after it', () => {
		const html = measuresTab(view({ retros: { merged: [retro()], unlinked: [] } }));
		// once, after the periods, not inside one
		expect(html.split(OPEN)).toHaveLength(2);
		expect(html.lastIndexOf('<section class="mwin"')).toBeLessThan(html.indexOf(OPEN));
		const r = retrosOf({ merged: [retro()], unlinked: [] });
		expect(r).toContain(
			"<h3>Retros <small>the 30 days either side of each Retro's Feature merging, whichever period is picked</small></h3>"
		);
		// the Feature first, by its title, then the Retro that made it
		expect(r).toContain(
			'<h4><a class="open" href="/features/50?from=measures">#50 Tighten the lint rules</a> <small>from <code>retro-2026-09-30</code>, merged Oct 12</small></h4>'
		);
		// the after side has 3 Builds, too few for a change
		expect(r).toContain(
			'<thead><tr><td></td><th scope="col">Before <small>30 days, 6 Builds</small></th><th scope="col">After <small>30 days, 3 Builds</small></th><th scope="col">Change <small>too few Builds to compare</small></th></tr></thead>'
		);
		expect(rowOf(r, 'Sessions that failed or were handed back')).toBe(
			`<td><b>25%</b> <small>5 of 20 Sessions</small></td><td>1 of 7 Sessions</td>${NO_CHANGE}`
		);
		expect(rowOf(r, 'Fix rounds per Ticket')).toBe(
			`<td><b>0.5</b> <small>4 fix rounds, 8 Tickets</small></td><td>2 fix rounds, 3 Tickets</td>${NO_CHANGE}`
		);
		expect(rowOf(r, 'Spec issues per Build')).toBe(
			`<td><b>0.5</b> <small>3 issues, 6 Builds</small></td><td>0 issues, 3 Builds</td>${NO_CHANGE}`
		);
		expect(rowOf(r, 'Standards issues per Build')).toBe(
			`<td><b>1.5</b> <small>9 issues, 6 Builds</small></td><td>2 issues, 3 Builds</td>${NO_CHANGE}`
		);
		expect(rowOf(r, 'Review rounds per Build')).toBe(
			`<td><b>0.5</b> <small>3 Review rounds, 6 Builds</small></td><td>1 Review round, 3 Builds</td>${NO_CHANGE}`
		);
		expect(rowOf(r, 'A person&#39;s commits per merged pull request')).toBe(
			`<td><b>0.5</b> <small>2 commits, 4 merged</small></td><td>none merged</td>${NO_CHANGE}`
		);
		// issues of no axis get a row only where a side has some
		expect(r).not.toContain('of no axis');
		const old = retrosOf({
			merged: [retro({ before: side(75, 45, { noAxis: 2 }) })],
			unlinked: []
		});
		expect(rowOf(old, 'Review issues of no axis per Build')).toContain(
			'<b>0.3</b> <small>2 issues, 6 Builds</small>'
		);
	});

	it('shows a side of fewer than five Builds as counts, with no share or rate', () => {
		const r = retrosOf({
			merged: [retro({ before: side(75, 45, { builds: 4 }) })],
			unlinked: []
		});
		expect(r).toContain(
			'A side of fewer than 5 Builds shows its counts alone, and no change is drawn.'
		);
		expect(rowOf(r, 'Sessions that failed or were handed back')).toBe(
			`<td>5 of 20 Sessions</td><td>1 of 7 Sessions</td>${NO_CHANGE}`
		);
		expect(rowOf(r, 'Spec issues per Build')).toBe(
			`<td>3 issues, 4 Builds</td><td>0 issues, 3 Builds</td>${NO_CHANGE}`
		);
		expect(r).not.toContain('<b>');
		expect(r).not.toContain('%');
		expect(r).not.toContain('class="arrow"');
	});

	it('says how each figure changed, by an arrow and words, where both sides have five Builds', () => {
		const r = retrosOf({
			merged: [
				retro({
					after: side(45, 15, {
						builds: 8,
						sessions: 20,
						failed: 2,
						tickets: 8,
						fixRounds: 4,
						spec: 3,
						standards: 4,
						reviewRounds: 4,
						merged: 0
					})
				})
			],
			unlinked: []
		});
		expect(r).toContain('<th scope="col">Change</th>');
		const change = (name: string) => rowOf(r, name).split('<td class="change">')[1];
		expect(change('Sessions that failed or were handed back')).toBe(
			'<span class="delta"><i class="arrow" data-way="down" aria-hidden="true"></i>15 points lower</span></td>'
		);
		// 0.5 per Ticket on both sides
		expect(change('Fix rounds per Ticket')).toBe('<span class="delta">the same</span></td>');
		// 0.5 per Build before, 0.375 after: 0.4 as shown
		expect(change('Spec issues per Build')).toBe(
			'<span class="delta"><i class="arrow" data-way="down" aria-hidden="true"></i>0.1 fewer per Build</span></td>'
		);
		expect(change('Review rounds per Build')).toBe('<span class="delta">the same</span></td>');
		// nothing merged after, so nothing to divide by
		expect(change('A person&#39;s commits per merged pull request')).toBe(
			'<span class="delta">none to compare</span></td>'
		);
	});

	it('says so far on an after side short of its 30 days', () => {
		const r = retrosOf({
			merged: [retro({ mergedAt: ago(12), after: side(12, 0, { builds: 3 }), soFar: true })],
			unlinked: []
		});
		expect(r).toContain('<th scope="col">After <small>12 days so far, 3 Builds</small></th>');
		const today = retrosOf({
			merged: [
				retro({ mergedAt: ago(0, -60), after: side(0, 0, { from: ago(0, -60) }), soFar: true })
			],
			unlinked: []
		});
		expect(today).toContain(
			'<th scope="col">After <small>under a day so far, 6 Builds</small></th>'
		);
	});

	it('names a Retro whose Feature is not linked as not measured, with the command that makes it from its file', () => {
		const r = retrosOf({
			merged: [retro()],
			unlinked: [
				{ retro: 'retro-2026-11-10', at: ago(16), plan: '.factory/plans/retro-2026-11-10.md' }
			]
		});
		expect(r).toContain(
			'<div class="unlinked"><p>Not measured: no Feature is linked to this Retro. Make one from its file:</p><ul><li><code>retro-2026-11-10</code> <code class="paste">nightjar create .factory/plans/retro-2026-11-10.md</code> <button type="button" class="copy" data-copy="nightjar create .factory/plans/retro-2026-11-10.md" aria-label="Copy the command that makes the Feature of retro-2026-11-10">copy</button></li></ul><p class="meta">A Feature already made without its file cannot be linked afterwards; do not make it again.</p></div>'
		);
		const two = retrosOf({
			merged: [],
			unlinked: [
				{ retro: 'retro-2026-11-10', at: ago(16), plan: null },
				{ retro: 'retro-2026-11-02', at: ago(24), plan: '.factory/plans/retro-2026-11-02.md' }
			]
		});
		expect(two).toContain('no Feature is linked to these Retros.');
		expect(two).toContain(
			'<li><code>retro-2026-11-10</code> <span class="said">its Feature file is gone</span></li>'
		);
	});

	it('links from the advice to run a Retro to this section', () => {
		const html = measuresTab(view({ retros: { merged: [retro()], unlinked: [] } }));
		expect(html).toContain(
			'<a class="open" href="#measures-retros" data-to="measures-retros">see how past Retros did</a>'
		);
	});

	it('says there is none yet with no merged Retro Feature, and why none is measured when merges are not known', () => {
		const none = retrosOf({ merged: [], unlinked: [] });
		expect(none).toContain(
			'<p class="empty">No Retro\'s Feature has merged yet. When one does, this compares the Builds of the 30 days before its merge with those after it.</p>'
		);
		expect(none).not.toContain('<table>');
		const unknown = retrosOf({ merged: null, unlinked: [] });
		expect(unknown).toContain(
			'<p class="empty">Retros are measured from merges, and no Code host here can say which pull requests merged.</p>'
		);
	});
});

describe('measuresLine', () => {
	it("keeps the last 30 days' Lost or reworked first, then the merges and both costs, named as the tab names them, with the way to the tab", () => {
		const html = measuresLine(view());
		expect(html).toContain('<section id="measures-line"');
		expect(html).toContain(
			'<div class="stats"><div class="stat"><span>Lost or reworked</span> <b>$4.00</b> <small>67% of $6.00</small></div>'
		);
		expect(html).toContain('<span>Merged pull requests</span> <b>1</b> <small>of 1</small>');
		expect(html).toContain('<span>Autonomy</span> <b>100%</b>');
		expect(html).toContain('<span>Median cost per pull request</span>');
		expect(html).toContain('<span>Spend per merged pull request</span>');
		expect(html).toContain('href="#measures"');
	});

	it('leaves Lost or reworked out of the line in a month that spent nothing', () => {
		const html = measuresLine(view({ entries: [line('1', ago(40), 2)], pullStates: null }));
		expect(html).not.toContain('Lost or reworked');
		expect(html).toContain('<span>Draft pull requests</span> <b>0</b>');
	});
});
