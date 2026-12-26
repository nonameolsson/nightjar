// The account a run reads for itself when it starts, over Trackers that give it and one that does not.
import { describe, expect, it } from 'vitest';
import { FakeTracker } from './fakes/tracker.js';
import { readTrackerAccount, trackerAccountWords } from './tracker-account.js';

describe('trackerAccountWords', () => {
	it('names the account by its Tracker, and by the word where the Tracker is the repo’s own or not known', () => {
		expect(trackerAccountWords('github', 'ann')).toBe('GitHub: ann');
		expect(trackerAccountWords('azure-devops', 'ann@contoso.com')).toBe(
			'Azure DevOps Boards: ann@contoso.com'
		);
		expect(trackerAccountWords('module', 'ann')).toBe('Tracker: ann');
		expect(trackerAccountWords(undefined, 'ann')).toBe('Tracker: ann');
	});
});

describe('readTrackerAccount', () => {
	it("gives a Tracker's own account, name and id", async () => {
		const tracker = {
			me: () => Promise.resolve('ann'),
			account: () => Promise.resolve({ name: 'ann', id: '1234567' })
		};
		expect(await readTrackerAccount(tracker)).toEqual({ name: 'ann', id: '1234567' });
	});

	it("gives the name `me` gives and a null id for a Tracker without `account`, such as a repo's own Adapter", async () => {
		const tracker = new FakeTracker('ann');
		expect('account' in tracker).toBe(false);
		expect(await readTrackerAccount(tracker)).toEqual({ name: 'ann', id: null });
	});

	it('keeps an id of null as null', async () => {
		const tracker = {
			me: () => Promise.resolve('ann@contoso.com'),
			account: () => Promise.resolve({ name: 'ann@contoso.com', id: null })
		};
		expect(await readTrackerAccount(tracker)).toEqual({ name: 'ann@contoso.com', id: null });
	});

	it('gives none when the read fails, and does not throw', async () => {
		const failing = () => Promise.reject(new Error('the network went away'));
		expect(await readTrackerAccount({ me: failing, account: failing })).toBeUndefined();
		expect(await readTrackerAccount({ me: failing })).toBeUndefined();
	});

	it('gives none when the Tracker answers no name', async () => {
		const tracker = {
			me: () => Promise.resolve(''),
			account: () => Promise.resolve({ name: '', id: '1' })
		};
		expect(await readTrackerAccount(tracker)).toBeUndefined();
	});
});
