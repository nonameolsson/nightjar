// A press of Close on the Shortlist tab, over a stand-in Tracker: what it writes, what it refuses, and what it says of a write that failed.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defined } from './fakes/defined.js';
import { FakeTracker } from './fakes/tracker.js';
import { writeShortlistFile, type ShortlistFile } from './shortlist-file.js';
import type { ManyRead } from './tracker.js';
import { CLOSE_COMMENT_MOST, closeComment, closeKey, noClosePresses } from './ui-shortlist.js';
import {
	closeInput,
	closerOf,
	closeShortlisted,
	type CloseDeps,
	type ItemCloser
} from './ui-shortlist-close.js';

const MADE = new Date(2026, 10, 26, 9);
const NOW = new Date(2026, 10, 26, 12);
const NAME = 'shortlist-2026-11-26';

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-shortlist-close-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

type Closing = ShortlistFile['close'][number];

const shortlist = (close: readonly Closing[]): ShortlistFile => ({
	at: MADE.toISOString(),
	session: 's-1',
	costUsd: 1.5,
	summary: '',
	pulls: [],
	pullsUnread: [],
	next: [],
	close: [...close],
	dropped: []
});

// Issues 1 to 3 on the Tracker, and the newest Shortlist, which proposes to close 1 as done, 2 as replaced and 3 as doubled; issue 4 is on the Tracker alone.
async function world() {
	const tracker = new FakeTracker('ann', () => NOW).answerMany();
	for (const [id, title] of [
		['1', 'Dark mode'],
		['2', 'Old export'],
		['3', 'Export again'],
		['4', 'Not proposed']
	] as const)
		tracker.add({ id, title });
	const open = await tracker.openItems();
	const row = (id: string, as: Closing['as'], why: string): Closing => {
		const { title, author, trusted, updatedAt, labels, signals, milestone } = defined(
			open.find((i) => i.id === id)
		);
		const state = {
			updatedAt,
			labels: [...labels],
			signals: [...signals],
			milestone,
			tickets: []
		};
		return { issue: id, title, author, trusted, state, evidence: null, as, why };
	};
	const s = shortlist([
		row('1', 'done', 'Pull request #9 built it.'),
		row('2', 'replaced', 'The new export took its place.'),
		row('3', 'doubled', 'Issue 2 asks for the same.')
	]);
	writeShortlistFile(root, MADE, s);
	const deps: CloseDeps = {
		root,
		closer: () => Promise.resolve(closerOf(tracker)),
		presses: noClosePresses(),
		now: () => NOW
	};
	// that nothing was written: no comment, and the issue as it was
	const untouched = (id: string) => {
		expect(tracker.said(id)).toEqual([]);
		expect(tracker.closedAs.has(id)).toBe(false);
	};
	return { tracker, deps, untouched, s };
}

describe('a press of Close', () => {
	it('posts the comment, then closes the issue as done or as not planned, as its row says', async () => {
		const { tracker, deps } = await world();
		const order: string[] = [];
		const { comment, closeItem } = tracker;
		tracker.comment = (id, body) => {
			order.push(`comment ${id}`);
			return comment(id, body);
		};
		tracker.closeItem = (id, as) => {
			order.push(`close ${id}`);
			return closeItem(id, as);
		};
		const answer = await closeShortlisted(deps, NAME, '1', ' Built in #9, thanks. ');
		expect(answer).toEqual({ status: 200, body: { ok: true, said: 'Closed #1 as done.' } });
		expect(tracker.said('1')).toEqual(['Built in #9, thanks.']);
		expect(order).toEqual(['comment 1', 'close 1']);
		await closeShortlisted(deps, NAME, '2', 'Replaced.');
		await closeShortlisted(deps, NAME, '3', 'Doubled.');
		expect([...tracker.closedAs]).toEqual([
			['1', 'done'],
			['2', 'not planned'],
			['3', 'not planned']
		]);
		expect(tracker.items.get('4')?.open).toBe(true);
		expect(deps.presses.closed.get(closeKey(NAME, '1'))).toEqual(NOW);
	});

	it('leaves an issue that closed or changed since the Shortlist was made, and says what changed', async () => {
		const { tracker, deps, untouched } = await world();
		tracker.close('1');
		tracker.say('2', { author: 'bob', body: 'Still needed.', trusted: false });
		await tracker.addSignal('3', 'go');
		const why = async (id: string) => {
			const { status, body } = await closeShortlisted(deps, NAME, id, 'Bye.');
			expect(status).toBe(409);
			return body.why;
		};
		expect(await why('1')).toBe('it was closed since the Shortlist was made. Nothing was written.');
		untouched('1');
		expect(await why('2')).toBe(
			'it changed since the Shortlist was made: it was edited or commented on. Nothing was written.'
		);
		expect(tracker.said('2')).toEqual(['Still needed.']);
		expect(tracker.items.get('2')?.open).toBe(true);
		expect(await why('3')).toBe(
			'it changed since the Shortlist was made: it was given the Go. Nothing was written.'
		);
		untouched('3');
	});

	it('takes only an issue that the newest Shortlist proposes to close', async () => {
		const { tracker, deps, s } = await world();
		for (const id of ['4', '99', null])
			expect((await closeShortlisted(deps, NAME, id, 'Bye.')).status).toBe(404);
		for (const name of ['shortlist-2026-11-25', '../factory', null])
			expect((await closeShortlisted(deps, name, '1', 'Bye.')).status).toBe(409);
		// a newer one that proposes less takes the older one's place
		writeShortlistFile(root, NOW, { ...s, close: s.close.slice(1) });
		expect((await closeShortlisted(deps, NAME, '1', 'Bye.')).status).toBe(409);
		expect((await closeShortlisted(deps, `${NAME}-2`, '1', 'Bye.')).status).toBe(404);
		expect(tracker.closedAs.size).toBe(0);
		expect(tracker.said('1')).toEqual([]);
	});

	it('says that nothing was closed where the comment could not be posted, and takes another press', async () => {
		const { tracker, deps, untouched } = await world();
		const { comment } = tracker;
		tracker.comment = () => Promise.reject(new Error('gh: HTTP 502'));
		expect(await closeShortlisted(deps, NAME, '1', 'Built.')).toEqual({
			status: 502,
			body: {
				ok: false,
				why: 'the comment could not be posted: gh: HTTP 502. The issue is still open.'
			}
		});
		untouched('1');
		tracker.comment = comment;
		expect((await closeShortlisted(deps, NAME, '1', 'Built.')).status).toBe(200);
	});

	it('says the comment is posted and the issue still open where the close failed, and posts no second comment', async () => {
		const { tracker, deps } = await world();
		tracker.closeItem = () => Promise.reject(new Error('gh: HTTP 403'));
		const why = 'the comment is posted on #1, but the issue could not be closed: gh: HTTP 403.';
		expect(await closeShortlisted(deps, NAME, '1', 'Built.')).toEqual({
			status: 502,
			body: { ok: false, why }
		});
		expect(deps.presses.half.get(closeKey(NAME, '1'))).toBe(why);
		expect(await closeShortlisted(deps, NAME, '1', 'Built.')).toEqual({
			status: 409,
			body: { ok: false, why }
		});
		expect(tracker.said('1')).toEqual(['Built.']);
		expect(tracker.items.get('1')?.open).toBe(true);
	});

	it('takes one press of two made at once', async () => {
		const { tracker, deps } = await world();
		const answers = await Promise.all([
			closeShortlisted(deps, NAME, '1', 'Built.'),
			closeShortlisted(deps, NAME, '1', 'Built.')
		]);
		expect(answers.map((a) => a.status)).toEqual([200, 409]);
		expect(tracker.said('1')).toEqual(['Built.']);
		expect(deps.presses.closing.size).toBe(0);
	});

	it('refuses an empty comment and one that is too long', async () => {
		const { deps, untouched } = await world();
		for (const comment of ['', ' \n ', null, 'x'.repeat(CLOSE_COMMENT_MOST + 1)])
			expect((await closeShortlisted(deps, NAME, '1', comment)).status).toBe(400);
		untouched('1');
	});

	it('writes nothing where the Tracker cannot be opened, cannot close an item, or cannot say how the issue stands', async () => {
		const { tracker, deps, untouched } = await world();
		const by = async (closer: () => Promise<ItemCloser | string>) => {
			const { status, body } = await closeShortlisted({ ...deps, closer }, NAME, '1', 'Built.');
			return [status, body.why];
		};
		const own = closerOf(tracker);
		if (typeof own === 'string') throw new Error(own);
		const reads = (readMany: ItemCloser['readMany']) =>
			by(() => Promise.resolve({ ...own, readMany }));
		expect(await by(() => Promise.reject(new Error('gh is not signed in')))).toEqual([
			502,
			'the Tracker could not be opened: gh is not signed in. Nothing was written.'
		]);
		expect(await by(() => Promise.resolve('It cannot'))).toEqual([
			409,
			'It cannot. Nothing was written.'
		]);
		expect(await reads(() => Promise.reject(new Error('gh: HTTP 502')))).toEqual([
			502,
			'the Tracker could not say how it stands now: gh: HTTP 502. Nothing was written.'
		]);
		expect(await reads(() => Promise.resolve(new Map<string, ManyRead>()))).toEqual([
			502,
			'the Tracker could not say how it stands now. Nothing was written.'
		]);
		// a Tracker whose `readMany` knows no `state`
		expect(await reads((ids) => own.readMany(ids, {}))).toEqual([
			409,
			'the Tracker does not say when it last changed, so it may have changed since. Nothing was written.'
		]);
		untouched('1');
	});
});

describe('closerOf', () => {
	it('is why a Tracker cannot close an item: it is none, or lacks closeItem or readMany', () => {
		expect(closerOf(undefined)).toBe('The page holds no Tracker');
		const cannot = 'This Tracker can’t close an issue from the page';
		expect(closerOf(new FakeTracker('ann'))).toBe(cannot);
		const { closeItem: _gone, ...without } = new FakeTracker('ann').answerMany();
		expect(closerOf(without)).toBe(cannot);
		expect(typeof closerOf(new FakeTracker('ann').answerMany())).toBe('object');
	});
});

describe('the comment of a press', () => {
	it('is read from the body of the request, and nothing else is', () => {
		expect(closeInput('{"comment":"Built."}')).toBe('Built.');
		for (const raw of ['', 'Built.', '{}', '{"comment":3}', 'null'])
			expect(closeInput(raw)).toBeNull();
	});

	it('starts as how the row closes the issue, then the Shortlist’s reason', async () => {
		const { s } = await world();
		expect(s.close.map((r) => closeComment(r))).toEqual([
			'Closing this as done. Pull request #9 built it.',
			'Closing this as not planned, as something else replaced it. The new export took its place.',
			'Closing this as not planned, as another issue covers it. Issue 2 asks for the same.'
		]);
	});
});
