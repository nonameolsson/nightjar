// The mock Shortlist of `npm run ui:dev -- shortlist`: it fills each part of the tab, over the mock Tracker, with no port.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { FakeTracker } from '../src/fakes/tracker.js';
import { ShortlistFileSchema } from '../src/shortlist-file.js';
import { readUpcoming } from '../src/ui-tracker.js';
import { noClosePresses, NOTHING_KNOWN, shortlistAsk, shortlistTab } from '../src/ui-shortlist.js';
import { mockShortlist } from './ui-dev-shortlist.js';

const NOW = new Date(Date.UTC(2026, 10, 26, 12));
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

it('fills the finished work, the ranked issues and the ones to close, with a stranger’s issue and rows that changed since', async () => {
	// the two issues of the lists that it ranks beside its own
	const tracker = new FakeTracker('ann', () => NOW)
		.add({ id: '302', title: 'Fix a typo', assignees: ['ann'], signals: ['ready'] })
		.add({ id: '281', title: 'Audit log', assignees: ['ann'], signals: ['go'] })
		.answerMany();
	const plan = await mockShortlist(tracker, ago);
	expect(ShortlistFileSchema.parse(plan)).toEqual(plan);
	const read = { kind: 'read', name: 'shortlist-2026-11-26', plan } as const;
	const last = await readUpcoming(
		{ tracker, person: 'ann' },
		() => NOW,
		[],
		[],
		shortlistAsk(read)
	);
	const html = String(
		shortlistTab(read, {
			...NOTHING_KNOWN,
			now: NOW,
			tracker: { last, fault: null },
			closing: { can: true, presses: noClosePresses() }
		})
	);
	// one to close as done and one as not planned
	for (const as of ['done', 'not planned'])
		expect(html).toContain(`>Comment and close as ${as}</button>`);
	for (const kind of ['pull', 'next', 'close']) expect(html).toContain(`data-row="${kind}"`);
	for (const since of ['closed', 'changed']) expect(html).toContain(`data-since="${since}"`);
	expect(html).toContain('Not trusted');
	expect(html).toContain("Can't be built yet.");
});

it('is a scenario of ui:dev, and dev-loop.md lists it', () => {
	const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
	expect(read('./ui-dev.ts')).toContain("\t'shortlist',\n");
	expect(read('../docs/agents/dev-loop.md')).toContain('|shortlist|');
});
