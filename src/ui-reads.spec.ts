// When the page last read the Tracker, as today's page and the factory say it. The Code host's line is held by src/ui-today.spec.ts and src/ui-pulls.spec.ts on the page that draws it.
import { describe, expect, it } from 'vitest';
import { FakeTracker } from './fakes/tracker.js';
import { clock, codeFirstFault, pullsRead, trackerFirstFault, trackerRead } from './ui-reads.js';
import { readUpcoming } from './ui-tracker.js';

const at = new Date(Date.UTC(2026, 10, 10, 9, 0));
const fault = { at: at.toISOString(), why: 'connect <ECONNREFUSED>' };

describe('when the page read the Tracker', () => {
	it('says nothing with no Tracker, and that it reads until the first answer', () => {
		expect(trackerRead(undefined)).toBe('');
		expect(pullsRead(undefined)).toBe('');
		expect(trackerRead({ last: null, fault: null })).toContain('reading the Tracker');
	});

	it('gives the time of the last read, and after a failed one since when the lists stand, with the fault escaped in its fold', async () => {
		const last = await readUpcoming(
			{ tracker: new FakeTracker('ann', () => at), person: 'ann' },
			() => at
		);
		const time = `<time datetime="${at.toISOString()}">${clock(at.toISOString())}</time>`;
		expect(trackerRead({ last, fault: null })).toContain(`Tracker read ${time}`);
		const stale = trackerRead({ last, fault });
		expect(stale).toContain(`<summary>Could not read the Tracker since ${time}</summary>`);
		expect(stale).not.toContain('<ECONNREFUSED>');
		expect(trackerRead({ last: null, fault })).toContain(
			'<summary>Could not read the Tracker</summary>'
		);
	});
});

describe('why the first read of a host failed', () => {
	const lost = {
		at: at.toISOString(),
		why: 'gh could not list: Get "https://api.github.com/x": dial tcp: connection refused'
	};
	const words = 'gh could not list: no connection to api.github.com';

	it('is said of the Tracker only while no read of it has gone well', async () => {
		const last = await readUpcoming(
			{ tracker: new FakeTracker('ann', () => at), person: 'ann' },
			() => at
		);
		expect(trackerFirstFault({ last: null, fault: lost })).toBe(words);
		expect(trackerFirstFault({ last, fault: lost })).toBeNull();
		expect(trackerFirstFault({ last: null, fault: null })).toBeNull();
		expect(trackerFirstFault(undefined)).toBeNull();
	});

	it('is said of the Code host only while the page has no answer of it', () => {
		const known = { reader: 'full', fault: lost } as const;
		const cache = { readAt: at.toISOString(), open: [], unsettled: [], settled: {} };
		expect(codeFirstFault({ known, now: at, cache: null })).toBe(words);
		expect(codeFirstFault({ known, now: at, cache })).toBeNull();
		expect(codeFirstFault({ known: { ...known, fault: null }, now: at, cache: null })).toBeNull();
		expect(codeFirstFault(undefined)).toBeNull();
	});
});
