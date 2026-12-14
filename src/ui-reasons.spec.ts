// Why a Feature stands where it does, as the Fleet's line says it beside the Standing: drawn from hand-made answers, with no server.
import { describe, expect, it } from 'vitest';
import type { Build, BuildState } from './builds.js';
import { html } from './html.js';
import { STANDING_BECAUSE, type OffBoard, type Standing, type StandingAnswer } from './standing.js';
import { DEFAULT_FLEET_LIMITS, fleetPanel, type FleetRepo } from './ui-fleet.js';
import { NO_LINKS } from './ui-links.js';
import { REASON_WORDS, reasonHtml, type Placement } from './ui-reasons.js';

const WORDS: Readonly<Record<Standing, string>> = {
	shelf: 'word of shelf',
	queue: 'word of queue',
	building: 'word of building',
	waiting: 'word of waiting',
	pull: 'word of pull',
	merged: 'word of merged'
};
const merged = '2026-11-02T12:00:00.000Z';
// the words of some markup, each moment as its machine-readable `datetime` in braces, so no spec reads the host's locale
const text = (html: string) =>
	html.replace(/<time datetime="([^"]*)">.*?<\/time>/g, '{$1}').replace(/<[^>]+>/g, '');

const build = (feature: string, state: BuildState): Build => ({
	feature,
	title: `Feature ${feature}`,
	kind: 'build',
	state,
	nth: 1,
	startedAt: state === 'queued' ? null : '2026-11-09T09:00:00.000Z',
	durationMs: null,
	costUsd: 0,
	base: null,
	branch: null,
	lastStep: null,
	reason: null,
	pullUrl: null,
	lastActivityAt: null,
	sessionUsd: null,
	capUsd: null
});

// the Fleet with one Feature, its latest Build in `state`, placed as `place` says
function fleetOf(state: BuildState, place: Placement): string {
	const repo: FleetRepo = {
		name: 'o/app',
		root: '/tmp/app',
		home: true,
		problem: null,
		compare: () => null,
		builds: [build('7', state)],
		spentTodayUsd: 0,
		standingOf: () => place
	};
	return fleetPanel({
		repos: [repo],
		standingWords: WORDS,
		links: NO_LINKS,
		now: new Date('2026-11-10T09:00:00.000Z'),
		limits: DEFAULT_FLEET_LIMITS
	});
}
// the words of that Feature's Standing cell
const cellOf = (state: BuildState, place: Placement): string =>
	text(/<td class="col-state"[^>]*>(.*?)<\/td>/.exec(fleetOf(state, place))?.[1] ?? 'no cell');
const on = (standing: Standing, because: StandingAnswer['because'], more = {}): Placement => ({
	on: { standing, because, ...more }
});
const off = (o: OffBoard): Placement => ({ off: o });

describe('the reason phrases', () => {
	it('words every reason, on the Board and off it', () => {
		for (const because of [...STANDING_BECAUSE, 'mergedLongAgo', 'unlisted', 'unknown'] as const)
			expect(text(REASON_WORDS[because]({ date: html``, carries: 'x' })), because).not.toBe('');
	});

	it('says the day of a merge is not known where the page cannot read it, never "merged on " alone', () => {
		for (const at of ['', 'not a time'])
			expect(
				text(reasonHtml({ on: { standing: 'merged', because: 'merged', since: at } })),
				at
			).toBe('its pull request merged, on a day the page cannot read');
		expect(text(reasonHtml({ off: { because: 'mergedLongAgo', at: 'not a time' } }))).toBe(
			'its pull request merged, on a day the page cannot read'
		);
	});

	it('names the Signal a waiting Feature carries where the page knows it, else both', () => {
		expect(text(reasonHtml({ on: { standing: 'waiting', because: 'signal' } }))).toBe(
			'it carries needs info or needs a person'
		);
		expect(
			text(reasonHtml({ on: { standing: 'waiting', because: 'signal' }, carries: 'needs info' }))
		).toBe('it carries needs info');
	});
});

describe('the Standing cell of a Fleet line', () => {
	it('says why after the word where the latest Build and the Standing do not plainly agree', () => {
		const pull = { url: 'https://code.example/pull/9', at: merged, state: 'merged' as const };
		expect(cellOf('draftOpened', on('merged', 'merged', { since: merged, pull }))).toBe(
			`word of merged · its pull request merged on {${merged}}`
		);
		expect(cellOf('failed', on('queue', 'go'))).toBe('word of queue · it has the Go');
		expect(cellOf('draftOpened', { ...on('waiting', 'signal'), carries: 'needs a person' })).toBe(
			'word of waiting · it carries needs a person'
		);
		expect(cellOf('failed', { ...on('waiting', 'signal'), carries: 'needs info' })).toBe(
			'word of waiting · it carries needs info'
		);
		expect(cellOf('failed', on('waiting', 'failed'))).toBe(
			'word of waiting · its last Build failed and it has no Go'
		);
		expect(cellOf('stopped', on('shelf', 'noSignal'))).toBe('word of shelf · it has no Signal yet');
		expect(cellOf('draftOpened', on('pull', 'pullOpen'))).toBe(
			'word of pull · its pull request is open and nothing waits on it'
		);
		expect(cellOf('queued', on('waiting', 'stranded'))).toBe(
			'word of waiting · the run that took it ended without an outcome'
		);
	});

	it('says nothing more where they plainly agree', () => {
		expect(cellOf('queued', on('queue', 'go'))).toBe('word of queue');
		expect(cellOf('building', on('building', 'held'))).toBe('word of building');
		expect(cellOf('handedBack', on('waiting', 'signal'))).toBe('word of waiting');
		expect(cellOf('draftOpened', on('pull', 'draftOpen'))).toBe('word of pull');
	});

	it('names the two kinds of state in the chips’ lead-in, the column headers and the Key', () => {
		const page = fleetOf('queued', on('queue', 'go'));
		expect(page).toContain(
			'<span class="chips-label" id="fleet-latest">Latest Build:</span><button type="button" data-fchip="queued"'
		);
		expect(page).toContain(
			'<th title="How Nightjar&#39;s last piece of work on this Feature ended">Latest Build</th>'
		);
		expect(page).toContain(
			'<th title="Where the Feature is now: its Mat on the Board">Standing</th>'
		);
		expect(page).toContain(
			'<summary>Key</summary><p class="legend fleetaxes">A Build says how Nightjar\'s last piece of work on a Feature ended. The Standing says where the Feature is now, and is its Mat on the Board.</p>'
		);
	});

	it('asks to look at a Feature in Your move, a Failed one not back in the Queue, and one whose Build left it with the person', () => {
		const looked = (state: BuildState, place: Placement) => {
			const page = fleetOf(state, place);
			const washed = page.includes(' data-look');
			// the strip counts exactly the lines that are washed
			expect(/<span>to look at<\/span> <b>(\d+)<\/b>/.exec(page)?.[1]).toBe(washed ? '1' : '0');
			return washed;
		};
		// in Waiting on you, whatever its latest Build
		expect(looked('failed', on('waiting', 'failed'))).toBe(true);
		expect(looked('handedBack', on('waiting', 'signal'))).toBe(true);
		expect(looked('queued', on('waiting', 'stranded'))).toBe(true);
		// Failed, and not taken up again by the Go or a Slot
		expect(looked('failed', off({ because: 'unknown' }))).toBe(true);
		expect(looked('failed', on('pull', 'pullOpen'))).toBe(true);
		expect(looked('failed', on('queue', 'go'))).toBe(false);
		expect(looked('failed', on('building', 'held'))).toBe(false);
		// in Pull request with its pull request not read, or off the Board, a Handed back or Stopped latest Build speaks for the person
		expect(looked('handedBack', on('pull', 'draftOpen'))).toBe(true);
		expect(looked('stopped', off({ because: 'unlisted' }))).toBe(true);
		expect(looked('draftOpened', on('pull', 'draftOpen'))).toBe(false);
		// the Queue and the Shelf are not the person's to look at
		expect(looked('handedBack', on('queue', 'go'))).toBe(false);
		expect(looked('stopped', on('shelf', 'noSignal'))).toBe(false);
	});

	it('titles the to look at switch with what it counts', () => {
		expect(fleetOf('failed', on('waiting', 'failed'))).toContain(
			'title="Features in Your move, or whose latest Build Failed, or that are Stuck or Costly"><span>to look at</span>'
		);
	});

	it('says "Not on the Board" and why for a Feature on no Mat, never a blank cell', () => {
		expect(cellOf('draftOpened', off({ because: 'mergedLongAgo', at: merged }))).toBe(
			`Not on the Board · its pull request merged on {${merged}}`
		);
		expect(cellOf('handedBack', off({ because: 'unlisted' }))).toBe(
			'Not on the Board · the Tracker lists it nowhere (closed, not yours, or a Signal the Shelf skips)'
		);
		expect(cellOf('stopped', off({ because: 'unknown' }))).toBe(
			'Not on the Board · the Tracker is not read yet'
		);
	});
});
