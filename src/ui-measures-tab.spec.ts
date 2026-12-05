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
	it("keeps the last 30 days' merges and both costs on the Overview, with the way to the tab", () => {
		const html = measuresLine(view());
		expect(html).toContain('<section id="measures-line"');
		expect(html).toContain('<span>merged</span> <b>1</b> <small>of 1</small>');
		expect(html).toContain('cost per merged pull request');
		expect(html).toContain('href="#measures"');
	});
});
