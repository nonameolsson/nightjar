import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
	handedBlockedOf,
	handedBlockedShape,
	handedReviewOf,
	handedReviewShape,
	openIssueOf
} from './handed-review.js';

const Record = z.object(handedReviewShape);

describe('openIssueOf', () => {
	it("takes a Review issue's problem as the text and its file as the path, with its axis, line and who fixes it", () => {
		expect(
			openIssueOf({
				file: 'src/marks.ts',
				line: 3,
				problem: 'It escapes twice.',
				fix: 'agent',
				axis: 'spec'
			})
		).toEqual({
			axis: 'spec',
			text: 'It escapes twice.',
			path: 'src/marks.ts',
			line: 3,
			fix: 'agent'
		});
	});

	it('leaves out what the issue does not have: no axis, no line, and no file', () => {
		const open = openIssueOf({ file: '', problem: 'Pick a cache size.', fix: 'person' });
		expect(open).toEqual({ text: 'Pick a cache size.', fix: 'person' });
		expect(Object.keys(open)).toEqual(['text', 'fix']);
	});
});

describe('handedReviewOf', () => {
	it('keeps the fields that are there, and none that are not', () => {
		expect(handedReviewOf({})).toEqual({});
		expect(Object.keys(handedReviewOf({ head: 'abc1234', reviewUsd: 0 }))).toEqual([
			'head',
			'reviewUsd'
		]);
	});
});

describe('the record as a file reads it', () => {
	it('reads every field of a record that has them all', () => {
		const written = {
			open: [{ axis: 'standards', text: 'Split it.', path: 'a.ts', line: 1, fix: 'agent' }],
			rounds: { used: 1, limit: 2 },
			head: 'abc1234',
			reviewUsd: 1.5
		};
		expect(Record.parse(written)).toEqual(written);
	});

	it('reads a record with none of them, as an older file is', () => {
		expect(Record.parse({})).toEqual({});
	});

	it('reads a field that is not what it should be as absent, and an Open issue that is not one as left out', () => {
		const read = Record.parse({
			open: [{ text: 'fine', fix: 'person' }, { text: 'no fixer' }, 'not an issue'],
			rounds: 'two',
			head: 7,
			reviewUsd: 'much'
		});
		expect(read.open).toEqual([{ text: 'fine', fix: 'person' }]);
		expect(read.rounds).toBeUndefined();
		expect(read.head).toBeUndefined();
		expect(read.reviewUsd).toBeUndefined();
	});

	it('reads an axis it does not know as none, and keeps the issue', () => {
		const read = Record.parse({ open: [{ axis: 'style', text: 'x', fix: 'agent' }] });
		expect(read.open).toEqual([{ text: 'x', fix: 'agent' }]);
	});

	it('reads an open that is no list as absent', () => {
		expect(Record.parse({ open: 'none' }).open).toBeUndefined();
	});
});

describe('the Blocking Features a hand-back records', () => {
	const Blocked = z.object(handedBlockedShape);

	it('reads their ids, none in an older file, and a list that is not one as absent', () => {
		expect(Blocked.parse({ blocking: ['471', '480'] })).toEqual({ blocking: ['471', '480'] });
		expect(Blocked.parse({})).toEqual({});
		expect(Blocked.parse({ blocking: '471' }).blocking).toBeUndefined();
	});

	it('keeps the ids when there are some, and nothing when there are none', () => {
		expect(handedBlockedOf({ blocking: ['471'] })).toEqual({ blocking: ['471'] });
		expect(handedBlockedOf({})).toEqual({});
	});
});
