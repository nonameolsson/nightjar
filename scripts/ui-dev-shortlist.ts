// The Shortlist the `shortlist` and `building` scenarios of `npm run ui:dev` show at /#shortlist: made 40 minutes ago, with a row in each state the tab can draw. Finished work: a draft ready to merge, one with a conflict and one merged since. Ranked: an issue the page can give the Go, one assigned to nobody, one given the Go since, and a stranger's, commented on since. To close: one done, one closed since and a stranger's double.
import type { FakeTracker } from '../src/fakes/tracker.js';
import type { ShortlistFile, ShortlistRow } from '../src/shortlist-file.js';

const PULL = 'https://github.com/o/app/pull/';

// what the Code host showed of a pull request with nothing in its way
const CLEAR = { pullChecks: false, conflict: false, changes: false };

// Puts its issues on the Tracker and gives the Shortlist's file as it was read then; the issues that changed since are changed after. #302 and #281, the lists' own, are ranked beside them, and the rest are assigned to nobody, so no list but this one shows them.
export async function mockShortlist(
	tracker: FakeTracker,
	ago: (minutes: number) => string
): Promise<ShortlistFile> {
	tracker
		.add({ id: '700', title: 'Retry a webhook whose receiver is down', milestone: 'Stability' })
		.add({ id: '701', title: 'Export invoices to <b>Excel</b>', author: 'eve' })
		.add({ id: '702', title: 'Webhooks give up on the first timeout', milestone: 'Stability' })
		.add({ id: '703', title: 'Import contacts from a file' })
		.add({ id: '704', title: 'Dark theme please', author: 'eve' });
	const items = await tracker.openItems();
	const row = (id: string, evidence: ShortlistRow['evidence'] = null): ShortlistRow => {
		const item = items.find((i) => i.id === id);
		if (item === undefined) throw new Error(`no open issue ${id} for the mock Shortlist`);
		const { title, author, trusted, updatedAt, labels, signals, milestone } = item;
		return {
			issue: id,
			title,
			author,
			trusted,
			state: { updatedAt, labels, signals, milestone, tickets: [] },
			evidence
		};
	};
	const given = row('281');
	const shortlist: ShortlistFile = {
		at: ago(40),
		session: 's-shortlist',
		costUsd: 1.86,
		summary:
			'Merge the finished drafts before you start more. Of the issues, webhook retries cost the most Builds and come first among those with evidence; the typo leads as it is small and ready.',
		pulls: [
			{
				repo: 'o/app',
				number: 298,
				url: `${PULL}298`,
				title: 'Bulk edit',
				feature: '271',
				signals: [],
				standing: { kind: 'ready' },
				showed: CLEAR
			},
			{
				repo: 'o/app',
				number: 301,
				url: `${PULL}301`,
				title: 'Webhook retries',
				feature: '268',
				signals: [],
				standing: { kind: 'ready' },
				showed: CLEAR
			},
			{
				repo: 'o/app',
				number: 303,
				url: `${PULL}303`,
				title: 'Slack alerts',
				feature: '269',
				signals: [],
				standing: { kind: 'waiting', for: ['Merge conflict'] },
				showed: { ...CLEAR, conflict: true }
			},
			{
				repo: 'o/app',
				number: 1,
				url: `${PULL}1`,
				title: 'Saved filters v2',
				feature: '275',
				signals: ['go'],
				standing: { kind: 'building', why: 'Its Feature carries the Go' },
				showed: {}
			}
		],
		pullsUnread: [],
		next: [
			{ ...row('302'), reason: 'It is one line, every visitor sees it, and nothing waits on it.' },
			{
				...row('700', {
					handedBack: 3,
					failed: 1,
					costUsd: 9.4,
					since: ago(60 * 24 * 20),
					until: ago(60 * 24 * 2)
				}),
				reason: 'Its Builds keep coming back to you, and other issues wait on it.'
			},
			{
				...given,
				state: { ...given.state, signals: [] },
				reason: 'Support asks for it, and it is ready to build.'
			},
			{
				...row('701'),
				reason: 'It would settle the CSV questions too, but nothing recorded says it is needed.'
			}
		],
		close: [
			{ ...row('702'), as: 'done', why: 'Pull request #301 retries a webhook that timed out.' },
			{ ...row('703'), as: 'replaced', why: 'Bulk import, #266, took its place.' },
			{ ...row('704'), as: 'doubled', why: 'It asks for the same as #300, which has a Ticket.' }
		],
		dropped: [{ issue: '262', why: 'the Session did not read its whole file' }]
	};
	tracker.say('701', { author: 'eve', body: 'Any news?', trusted: false }).close('703');
	return shortlist;
}
