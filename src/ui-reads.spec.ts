// When the page last read the Tracker, as today's page and the factory say it. The Code host's line is held by src/ui-today.spec.ts and src/ui-pulls.spec.ts on the page that draws it.
import { describe, expect, it } from 'vitest';
import { FakeTracker } from './fakes/tracker.js';
import { clock, pullsRead, trackerRead } from './ui-reads.js';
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
