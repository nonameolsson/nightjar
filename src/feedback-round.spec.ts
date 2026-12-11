import { describe, expect, it } from 'vitest';
import type { ChangeRequest, Feedback, PullCommit } from './code-host.js';
import type { Entry } from './spend.js';
import {
	AUTOMATIC_ROUNDS,
	feedbackHistory,
	feedbackLine,
	feedbackRounds,
	feedbackSection,
	newRequest,
	replyText,
	thrownAwayAsk,
	type FeedbackRoundEnd,
	type Unanswered
} from './feedback-round.js';

// A piece of trusted feedback from a person, with the fields a test does not vary set.
const comment = (over: Partial<Feedback> = {}): Feedback => ({
	id: 'comment:1',
	kind: 'comment',
	author: 'ann',
	body: 'Please rename it.',
	at: '2026-12-01T09:00:00Z',
	trusted: true,
	...over
});

// A commit on the pull request's branch, made at `at`, with the message given.
const commit = (message: string, at: string): PullCommit => ({ message, at });

// A request for changes, made at `at`.
const request = (over: Partial<ChangeRequest> = {}): ChangeRequest => ({
	id: 'review:1',
	author: 'ann',
	at: '2026-12-02T09:00:00Z',
	trusted: true,
	...over
});

// One ledger line, with the fields a test does not vary set.
const line = (over: Partial<Entry> = {}): Entry => ({
	at: '2026-12-03T09:00:00Z',
	repo: 'o/app',
	feature: '1071',
	ticket: null,
	branch: 'factory/1071-a',
	step: 'feedback',
	session: 's-1',
	costUsd: 0,
	outcome: 'answered 1 of 1',
	...over
});

describe('feedbackHistory', () => {
	it('has no round and none asked for a pull request with no commits', () => {
		expect(feedbackHistory([])).toEqual({ lastAt: null, automatic: 0 });
	});

	it('ignores commits that carry no Factory-Feedback trailer', () => {
		const commits = [commit('Build the Ticket\n\nFactory-Ticket: #1072', '2026-12-01T09:00:00Z')];
		expect(feedbackHistory(commits)).toEqual({ lastAt: null, automatic: 0 });
	});

	it('takes the time of the last commit with a Factory-Feedback trailer', () => {
		const commits = [
			commit(
				'Answer feedback on the pull request\n\nFixed.\n\nFactory-Feedback: comment:1\nFactory-Session: s-1',
				'2026-12-01T09:00:00Z'
			),
			commit('Build the Ticket\n\nFactory-Ticket: #1072', '2026-12-02T09:00:00Z'),
			commit(
				'Answer feedback on the pull request\n\nFixed again.\n\nFactory-Feedback: review:2\nFactory-Session: s-2',
				'2026-12-03T09:00:00Z'
			)
		];
		expect(feedbackHistory(commits)).toEqual({ lastAt: '2026-12-03T09:00:00Z', automatic: 0 });
	});

	it('counts the rounds a request for changes started, by their Factory-Feedback-Asked trailer', () => {
		const asked = (at: string) =>
			commit(
				'Answer feedback on the pull request\n\nDone.\n\nFactory-Feedback: review:2\nFactory-Feedback-Asked: review:2\nFactory-Session: s-2',
				at
			);
		const plain = commit(
			'Answer feedback on the pull request\n\nDone.\n\nFactory-Feedback: comment:1\nFactory-Session: s-1',
			'2026-12-01T09:00:00Z'
		);
		expect(
			feedbackHistory([plain, asked('2026-12-02T09:00:00Z'), asked('2026-12-03T09:00:00Z')])
		).toEqual({
			lastAt: '2026-12-03T09:00:00Z',
			automatic: 2
		});
	});

	it('does not count a Factory-Feedback-Asked trailer on a commit with no Factory-Feedback trailer', () => {
		const commits = [commit('Build\n\nFactory-Feedback-Asked: review:2', '2026-12-01T09:00:00Z')];
		expect(feedbackHistory(commits)).toEqual({ lastAt: null, automatic: 0 });
	});
});

describe('newRequest', () => {
	it('has no request when none was made', () => {
		expect(newRequest({ commits: [], changesRequested: [] })).toBeNull();
	});

	it('takes the newest trusted request when no Feedback round has run', () => {
		const older = request({ id: 'review:1', at: '2026-12-01T09:00:00Z' });
		const newer = request({ id: 'review:2', at: '2026-12-02T09:00:00Z' });
		expect(newRequest({ commits: [], changesRequested: [older, newer] })).toEqual(newer);
	});

	it('leaves out an untrusted request, however new', () => {
		const trusted = request({ id: 'review:1', at: '2026-12-01T09:00:00Z' });
		const stranger = request({ id: 'review:2', at: '2026-12-05T09:00:00Z', trusted: false });
		expect(newRequest({ commits: [], changesRequested: [trusted, stranger] })).toEqual(trusted);
	});

	it('has no request when every one was made before the last Feedback round', () => {
		const commits = [
			commit(
				'Answer feedback on the pull request\n\nDone.\n\nFactory-Feedback: comment:1\nFactory-Session: s-1',
				'2026-12-04T09:00:00Z'
			)
		];
		const before = request({ at: '2026-12-03T09:00:00Z' });
		expect(newRequest({ commits, changesRequested: [before] })).toBeNull();
	});

	it('takes a request made after the last Feedback round', () => {
		const commits = [
			commit(
				'Answer feedback on the pull request\n\nDone.\n\nFactory-Feedback: comment:1\nFactory-Session: s-1',
				'2026-12-04T09:00:00Z'
			)
		];
		const after = request({ at: '2026-12-05T09:00:00Z' });
		expect(newRequest({ commits, changesRequested: [after] })).toEqual(after);
	});

	it('never takes a request whose time cannot be read', () => {
		const unreadable = request({ at: 'not a time' });
		expect(newRequest({ commits: [], changesRequested: [unreadable] })).toBeNull();
	});

	it('keeps the automatic rounds at five', () => {
		expect(AUTOMATIC_ROUNDS).toBe(5);
	});
});

describe('feedbackLine', () => {
	const unanswered = (feedback: Feedback, why: string): Unanswered => ({ feedback, why });

	it('names the id, the author and the reason, with no place when the feedback has no path', () => {
		expect(feedbackLine(unanswered(comment(), 'out of scope'))).toBe(
			'- `comment:1` by ann: out of scope'
		);
	});

	it('names the file when the feedback has a path and no line', () => {
		const at = comment({ path: 'src/a.ts' });
		expect(feedbackLine(unanswered(at, 'out of scope'))).toBe(
			'- `comment:1` by ann on `src/a.ts`: out of scope'
		);
	});

	it('names the file and the line when the feedback has both', () => {
		const at = comment({ path: 'src/a.ts', line: 12 });
		expect(feedbackLine(unanswered(at, 'out of scope'))).toBe(
			'- `comment:1` by ann on `src/a.ts:12`: out of scope'
		);
	});

	it('says an outdated line comment is on an earlier version', () => {
		const at = comment({ path: 'src/a.ts', outdated: true });
		expect(feedbackLine(unanswered(at, 'out of scope'))).toBe(
			'- `comment:1` by ann on `src/a.ts` (an earlier version): out of scope'
		);
	});

	it('does not name a line when the feedback has no path', () => {
		const at = comment({ line: 12 });
		expect(feedbackLine(unanswered(at, 'out of scope'))).toBe('- `comment:1` by ann: out of scope');
	});
});

describe('replyText', () => {
	it('says the commit that answers the feedback, then the note', () => {
		expect(replyText('abc1234', 'renamed it')).toBe('Answered in abc1234: renamed it');
	});
});

describe('thrownAwayAsk', () => {
	const pull = { id: 7, url: 'https://code.example/pull/7' };
	const left = [{ feedback: comment(), why: 'out of scope' }];

	it('says the round was thrown away and lists what it left, with no branch when nothing was kept', () => {
		const end: Extract<FeedbackRoundEnd, { kind: 'failed' }> = {
			kind: 'failed',
			pull,
			why: 'it answered none of the feedback',
			left,
			side: null
		};
		expect(thrownAwayAsk(end)).toEqual({
			sentence:
				'Nightjar could not answer the feedback on its pull request: it answered none of the feedback.',
			cause:
				'Its Feedback round was thrown away.\n\nLeft unanswered:\n\n- `comment:1` by ann: out of scope',
			pull: { url: 'https://code.example/pull/7', section: 'Feedback' }
		});
	});

	it('names the branch the attempt is kept on', () => {
		const end: Extract<FeedbackRoundEnd, { kind: 'failed' }> = {
			kind: 'failed',
			pull,
			why: 'it answered none of the feedback',
			left,
			side: 'factory/1071-a-feedback'
		};
		expect(thrownAwayAsk(end).cause).toBe(
			'Its Feedback round was thrown away. The attempt is kept on branch `factory/1071-a-feedback`.\n\nLeft unanswered:\n\n- `comment:1` by ann: out of scope'
		);
	});
});

describe('feedbackRounds', () => {
	it('counts the Sessions of the branch, not its ledger lines, and sums their cost', () => {
		const entries = [
			line({ session: 's-1', costUsd: 1.25 }),
			// a fix round of the same Session: another line, the same Session
			line({ session: 's-1', costUsd: 0.5 }),
			line({ session: 's-2', costUsd: 0.25 })
		];
		expect(feedbackRounds(entries, 'o/app', 'factory/1071-a')).toEqual({ rounds: 2, usd: 2 });
	});

	it('leaves out other repos, other branches and other steps', () => {
		const entries = [
			line({ session: 's-1', costUsd: 1 }),
			line({ session: 's-2', costUsd: 10, repo: 'o/other' }),
			line({ session: 's-3', costUsd: 10, branch: 'factory/9-b' }),
			line({ session: 's-4', costUsd: 10, step: 'build' })
		];
		expect(feedbackRounds(entries, 'o/app', 'factory/1071-a')).toEqual({ rounds: 1, usd: 1 });
	});

	it('has no round and no cost for a branch with no ledger lines', () => {
		expect(feedbackRounds([], 'o/app', 'factory/1071-a')).toEqual({ rounds: 0, usd: 0 });
	});
});

describe('feedbackSection', () => {
	it('says one round in the singular, with its cost to the cent', () => {
		expect(feedbackSection({ rounds: 1, usd: 0.5 }, [])).toBe(
			'## Feedback\n\n1 Feedback round on this branch, $0.50.'
		);
	});

	it('says several rounds in the plural, rounding the cost', () => {
		expect(feedbackSection({ rounds: 2, usd: 1.234 }, [])).toBe(
			'## Feedback\n\n2 Feedback rounds on this branch, $1.23.'
		);
	});

	it('says none in the plural', () => {
		expect(feedbackSection({ rounds: 0, usd: 0 }, [])).toBe(
			'## Feedback\n\n0 Feedback rounds on this branch, $0.00.'
		);
	});

	it('lists what was left unanswered, after the rounds', () => {
		const left = [
			{ feedback: comment({ id: 'comment:2', author: 'bob' }), why: 'it said nothing' }
		];
		expect(feedbackSection({ rounds: 1, usd: 0.5 }, left)).toBe(
			'## Feedback\n\n1 Feedback round on this branch, $0.50.\n\nLeft unanswered:\n\n- `comment:2` by bob: it said nothing'
		);
	});
});
