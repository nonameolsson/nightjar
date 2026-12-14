import { describe, expect, it } from 'vitest';
import * as run from './run.js';
import {
	GO_AFTER_REPLY,
	firstOpenIssueLine,
	handedForReview,
	reviewChoices
} from './review-choices.js';

describe('reviewChoices', () => {
	const ids = (open: Parameters<typeof reviewChoices>[0]) => reviewChoices(open).map((c) => c.id);

	it('puts Give the Go first when every Open issue is a Session’s to fix, and also when none was recorded', () => {
		const order = ['giveGo', 'replyThenGo', 'byHand', 'accept'];
		expect(ids([{ fix: 'agent' }, { fix: 'agent' }])).toEqual(order);
		expect(ids([])).toEqual(order);
		expect(ids(undefined)).toEqual(order);
	});

	it('puts the reply in the Review thread first when any Open issue is a person’s', () => {
		expect(ids([{ fix: 'agent' }, { fix: 'person' }])).toEqual([
			'replyThenGo',
			'giveGo',
			'byHand',
			'accept'
		]);
	});

	it('says in one line what each choice starts', () => {
		const lines = Object.fromEntries(reviewChoices().map((c) => [c.label, c.line]));
		expect(lines).toEqual({
			'Give the Go':
				'A Session fixes what it can: a new build acts on any replies, then runs the Review again with fresh Review rounds.',
			'Reply in the Review thread':
				'Start your reply with the letter of your Choice. Once each of your Open issues has one, a Feedback round acts on them: by itself under `--watch`, else at your next Give the Go.',
			'Fix it by hand': 'Push your fix to the branch, then mark the pull request ready.',
			Accept: 'Mark the pull request ready as it is; its Open issues stay listed on it.'
		});
	});

	it('says Give the Go comes after the reply while a person’s issue waits for it', () => {
		expect(GO_AFTER_REPLY).toMatch(/^Once you have replied/);
	});

	it('is exported for another UI through the run entry point', () => {
		expect(run.reviewChoices).toBe(reviewChoices);
	});
});

describe('firstOpenIssueLine', () => {
	it('names the first Open issue with its axis and counts the others', () => {
		expect(
			firstOpenIssueLine([
				{ axis: 'spec', text: 'The empty case is missing', fix: 'agent' },
				{ text: 'b', fix: 'person' },
				{ text: 'c', fix: 'agent' }
			])
		).toBe('Spec: The empty case is missing +2 more');
	});

	it('says nothing more for one issue, and nothing at all with none', () => {
		expect(firstOpenIssueLine([{ axis: 'standards', text: 'A name', fix: 'agent' }])).toBe(
			'Standards: A name'
		);
		expect(firstOpenIssueLine([])).toBeNull();
		expect(firstOpenIssueLine(undefined)).toBeNull();
	});
});

describe('handedForReview', () => {
	it('is true for a hand-back that recorded what the Review left, whatever its reason', () => {
		expect(handedForReview('anything', { rounds: { used: 1, limit: 2 } })).toBe(true);
		expect(handedForReview(null, { open: [] })).toBe(true);
	});

	it('is true for the three reasons a Review hand-back gives, where nothing was recorded', () => {
		for (const reason of [
			'its Review still asks for changes',
			'its Review left issues for a person to settle',
			'its Review round 2 was thrown away: the check stayed red'
		])
			expect(handedForReview(reason, null)).toBe(true);
	});

	it('is false for a hand-back for a question or a note', () => {
		expect(handedForReview('the Preflight asked 2 questions', null)).toBe(false);
		expect(handedForReview('its note is for a person to read', null)).toBe(false);
		expect(handedForReview(null, null)).toBe(false);
	});
});
