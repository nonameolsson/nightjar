import { describe, expect, it } from 'vitest';
import { STANDING_REASONS } from './standing.js';
import { NOT_ON_BOARD, PULL_NOT_READ, REASON_WORDS, reasonText } from './ui-reasons.js';

describe('why a Feature stands where it does, in words', () => {
	it('has a phrase for every rule that places a Feature, and every reason one is on no Mat', () => {
		for (const reason of [...STANDING_REASONS, 'mergedLongAgo', 'unlisted', 'unknown'] as const)
			expect(REASON_WORDS[reason]({}).length, reason).toBeGreaterThan(0);
		expect(NOT_ON_BOARD).toBe('Not on the Board');
	});

	it('says each rule as the page words it', () => {
		const say = (because: (typeof STANDING_REASONS)[number]) => REASON_WORDS[because]({});
		expect(say('held')).toBe('a Slot holds it');
		expect(say('stranded')).toBe('the run that took it ended without an outcome');
		expect(say('lastFailed')).toBe('its last Build failed and it has no Go');
		expect(say('go')).toBe('it has the Go');
		expect(say('unlistedOpen')).toBe(
			'its pull request is open, though the Feature is closed or not yours'
		);
		expect(say('openDraft')).toBe('its draft is open and nothing waits on it');
		expect(say('openPublished')).toBe('its pull request is open and nothing waits on it');
		expect(say('logbookOnly')).toBe("its draft's state is not read yet");
		// a card and the factory's wall name the pull request first, then say this of it
		expect(PULL_NOT_READ).toBe('its state is not read yet');
		expect(say('noSignal')).toBe('it has no Signal yet');
		expect(say('closedPull')).toBe('its pull request closed without merging');
	});

	it('names the Signal a waiting Feature carries where the page knows it, and both where it does not', () => {
		expect(reasonText({ standing: 'waiting', because: 'signal', asks: 'info' })).toBe(
			'it carries needs info'
		);
		expect(reasonText({ standing: 'waiting', because: 'signal', asks: 'person' })).toBe(
			'it carries needs a person'
		);
		expect(reasonText({ standing: 'waiting', because: 'signal' })).toBe(
			'it carries needs info or needs a person'
		);
		expect(
			reasonText({ standing: 'pull', because: 'signalOpen', waitsOnYou: true, asks: 'person' })
		).toBe('it carries needs a person and its pull request is open');
		expect(reasonText({ standing: 'pull', because: 'signalOpen', asks: 'info' })).toBe(
			'it carries needs info and its pull request is open'
		);
	});

	it('says the day a pull request merged, in Merged and off the Board', () => {
		// noon on Nov 3 where the spec runs, so the day is Nov 3 in any time zone
		const at = new Date(2026, 10, 3, 12).toISOString();
		expect(
			reasonText({
				standing: 'merged',
				because: 'merged',
				since: at,
				pull: { url: 'https://code.example/pull/9', at, state: 'merged' }
			})
		).toBe('its pull request merged on Nov 3');
		expect(reasonText({ standing: null, because: 'mergedLongAgo', at })).toBe(
			'its pull request merged on Nov 3'
		);
		// a date the page cannot read is said as it was written
		expect(reasonText({ standing: null, because: 'mergedLongAgo', at: 'not a date' })).toBe(
			'its pull request merged on not a date'
		);
		// a merge with no day says the day is not known, never "merged on " and nothing
		expect(reasonText({ standing: null, because: 'mergedLongAgo', at: '' })).toBe(
			'its pull request merged, on a day not known'
		);
		expect(REASON_WORDS.merged({})).toBe('its pull request merged, on a day not known');
	});

	it('says why a Feature is on no Mat when the Tracker lists it nowhere, or is not read', () => {
		expect(reasonText({ standing: null, because: 'unlisted' })).toBe(
			'the Tracker does not list it'
		);
		expect(reasonText({ standing: null, because: 'unknown' })).toBe('the Tracker is not read yet');
	});
});
