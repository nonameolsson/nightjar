import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
	handedBlockedOf,
	handedBlockedShape,
	handedReviewOf,
	handedReviewShape,
	handedStepsOf,
	handedStepsShape,
	issuesHandedOver,
	openIssueOf,
	replyPlaces
} from './handed-review.js';
import type { LogbookEntry } from './logbook.js';

describe('issuesHandedOver', () => {
	const at = '2026-12-28T18:36:00.000Z';
	const base = { at, feature: '1' };
	const BRANCH = 'factory/1-marks';
	const started = (branch = BRANCH) =>
		({ ...base, kind: 'buildStarted', by: 'go', branch, workflow: null }) as const;
	const handed = {
		...base,
		kind: 'handed',
		to: 'human',
		why: 'its Review still asks for changes',
		cause: 'review',
		open: [
			{ axis: 'spec', text: 'It escapes twice.', path: 'src/marks.ts', line: 3, fix: 'agent' },
			{ text: 'Pick a cache size.', fix: 'person' },
			{ text: 'No spec.', fix: 'agent' }
		]
	} as const;
	const review: LogbookEntry = {
		...base,
		kind: 'review',
		axis: 'spec',
		verdict: 'changes',
		summary: null,
		issues: []
	};
	const round = (end: 'fixed' | 'thrownAway' | 'paused'): LogbookEntry => ({
		...base,
		kind: 'reviewRound',
		round: 1,
		end,
		declined: []
	});
	const AGENT = [
		{ file: 'src/marks.ts', line: 3, problem: 'It escapes twice.', fix: 'agent', axis: 'spec' },
		{ file: '', problem: 'No spec.', fix: 'agent' }
	];

	it('gives the issues a Session can fix, and never a person’s', () => {
		expect(issuesHandedOver([started(), review, handed, started()], BRANCH)).toEqual(AGENT);
	});

	it('gives none once a Review read the branch after the hand-back, or a round answered them', () => {
		expect(issuesHandedOver([started(), handed, started(), review], BRANCH)).toEqual([]);
		expect(issuesHandedOver([started(), handed, started(), round('fixed')], BRANCH)).toEqual([]);
	});

	it('gives them again after a round on them that was thrown away or paused', () => {
		for (const end of ['thrownAway', 'paused'] as const)
			expect(issuesHandedOver([started(), handed, started(), round(end)], BRANCH)).toEqual(AGENT);
	});

	it('gives none of another branch, and none with no hand-back', () => {
		expect(issuesHandedOver([started('factory/1-old'), handed, started()], BRANCH)).toEqual([]);
		expect(issuesHandedOver([started()], BRANCH)).toEqual([]);
	});
});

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

describe('the Choices of a person’s issue', () => {
	const choices = [
		{ letter: 'A', label: 'Keep 30 days', consequence: 'Nothing changes.', recommended: true },
		{
			letter: 'B',
			label: 'Sign out after 7 days',
			consequence: 'People sign in weekly.',
			recommended: false
		}
	];

	it('keeps the Choices the Review offered, in its order', () => {
		const open = openIssueOf({
			file: '',
			problem: 'Pick a session length.',
			fix: 'person',
			choices
		});
		expect(open.choices).toEqual(choices);
	});

	it('leaves the Choices out where the Review offered none', () => {
		expect(
			Object.keys(openIssueOf({ file: '', problem: 'Pick.', fix: 'person', choices: [] }))
		).toEqual(['text', 'fix']);
	});

	it('reads an issue whose Choices are spoiled as one without them', () => {
		const read = Record.parse({
			open: [{ text: 'Pick.', fix: 'person', choices: [{ letter: 1 }] }]
		});
		expect(read.open).toEqual([{ text: 'Pick.', fix: 'person' }]);
	});
});

describe('where a person replies to their issue', () => {
	const person = (problem: string) => ({ file: '', problem, fix: 'person' as const });

	it('matches each person’s issue to the question the Code host read back by its problem, each question once', () => {
		const issues = [
			{ file: 'a.ts', problem: 'It escapes twice.', fix: 'agent' as const },
			person('Pick a size.'),
			person('Pick a size.'),
			person('Pick a name.')
		];
		expect(
			replyPlaces(issues, [
				{ problem: 'Pick a name.', decision: 2, url: 'https://example.test/pull/9#c2' },
				{ problem: 'Pick a size.', url: 'https://example.test/pull/9#r1' }
			])
		).toEqual([
			undefined,
			{ url: 'https://example.test/pull/9#r1' },
			undefined,
			{ decision: 2, url: 'https://example.test/pull/9#c2' }
		]);
	});

	it('records the place on the Open issue, and nothing where there is none', () => {
		const open = openIssueOf(person('Pick a name.'), {
			url: 'https://example.test/c',
			decision: 1
		});
		expect(open).toEqual({
			text: 'Pick a name.',
			fix: 'person',
			replyUrl: 'https://example.test/c',
			decision: 1
		});
		expect(Object.keys(openIssueOf(person('Pick.'), {}))).toEqual(['text', 'fix']);
	});

	it('reads a spoiled place as none, keeping the issue', () => {
		const read = Record.parse({
			open: [{ text: 'Pick.', fix: 'person', replyUrl: 3, decision: 'x' }]
		});
		expect(read.open).toEqual([{ text: 'Pick.', fix: 'person' }]);
	});
});

describe('handedReviewOf', () => {
	it('keeps the fields that are there, and none that are not', () => {
		expect(handedReviewOf({})).toEqual({});
		expect(Object.keys(handedReviewOf({ head: 'abc1234', reviewUsd: 0 }))).toEqual([
			'head',
			'reviewUsd'
		]);
		expect(handedReviewOf({ feedback: { used: 5, limit: 5 } })).toEqual({
			feedback: { used: 5, limit: 5 }
		});
	});
});

describe('the record as a file reads it', () => {
	it('reads every field of a record that has them all', () => {
		const written = {
			open: [{ axis: 'standards', text: 'Split it.', path: 'a.ts', line: 1, fix: 'agent' }],
			rounds: { used: 1, limit: 2 },
			feedback: { used: 5, limit: 5 },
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
			feedback: { used: 'five' },
			head: 7,
			reviewUsd: 'much'
		});
		expect(read.open).toEqual([{ text: 'fine', fix: 'person' }]);
		expect(read.rounds).toBeUndefined();
		expect(read.feedback).toBeUndefined();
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

describe('the steps a hand-back recorded', () => {
	const Stepped = z.object(handedStepsShape);
	const steps = [
		{ cause: 'review', issues: [0] },
		{ cause: 'tripwire', tripwires: [{ file: 'package.json', content: null }] },
		{ cause: 'check', ticket: '2' },
		{ cause: 'note', workflow: 'exploration' },
		{ cause: 'question', blocking: ['471'] }
	];

	it('reads each step with its Cause and what it points at, in order', () => {
		expect(Stepped.parse({ steps })).toEqual({ steps });
	});

	it('reads an unknown Cause as unknown, drops a bad field or a step that is none, and reads a list left empty or spoiled as absent', () => {
		expect(
			Stepped.parse({
				steps: [{ cause: 'somethingNewer', ticket: 3 }, 'no step', { cause: 'review' }]
			})
		).toEqual({ steps: [{ cause: 'unknown' }, { cause: 'review' }] });
		expect(Stepped.parse({ steps: ['no step'] }).steps).toBeUndefined();
		expect(Stepped.parse({ steps: 'review' }).steps).toBeUndefined();
		expect(Stepped.parse({})).toEqual({});
	});

	it('keeps the steps when there are some, and nothing when there are none', () => {
		expect(handedStepsOf({ steps: [{ cause: 'tripwire' }] })).toEqual({
			steps: [{ cause: 'tripwire' }]
		});
		expect(handedStepsOf({})).toEqual({});
	});
});
