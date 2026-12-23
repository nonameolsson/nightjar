import { describe, expect, it } from 'vitest';
import { fromAny } from '@total-typescript/shoehorn';
import type { Feedback } from './code-host.js';
import { FOOTER } from './fakes/footer.js';
import { joinAxes, SKIPPED_TEXT, type Review, type ReviewIssue } from './prompt.js';
import {
	decisionText,
	isReviewThread,
	personReplied,
	pickedInDecision,
	pickText,
	placeIssues,
	readDecision,
	readPick,
	readQuestion,
	resolvedByLaterReview,
	reviewText,
	threadText,
	type ThreadComment
} from './review-threads.js';

const onDiff = (file: string, line: number) => file === 'src/a.ts' && line >= 1 && line <= 5;

describe("placing a Review's issues", () => {
	it('gives each issue on a line of the diff a thread, two on one line two, and keeps the order', () => {
		const issues: ReviewIssue[] = [
			{ file: 'src/a.ts', line: 2, problem: 'One.', fix: 'agent' },
			{ file: 'src/a.ts', line: 2, problem: 'Two.', fix: 'person' },
			{ file: 'src/a.ts', line: 5, problem: 'Three.', fix: 'agent' }
		];
		expect(placeIssues(issues, onDiff)).toEqual({ threads: issues, apart: [], decisions: [] });
	});

	it('leaves an issue with no line, off the diff, in another file, or with a line that is no line number, apart', () => {
		const apart: ReviewIssue[] = [
			{ file: 'src/a.ts', problem: 'No line.', fix: 'agent' },
			{ file: 'src/a.ts', line: 6, problem: 'Off the diff.', fix: 'agent' },
			{ file: 'src/b.ts', line: 2, problem: 'Another file.', fix: 'agent' },
			{ file: 'src/a.ts', line: 2.5, problem: 'Half a line.', fix: 'agent' },
			{ file: 'src/a.ts', line: 0, problem: 'Line zero.', fix: 'agent' },
			// the Review is the Coding agent's answer, whose line may be anything
			fromAny({ file: 'src/a.ts', line: '2', problem: 'A string.', fix: 'agent' })
		];
		expect(placeIssues(apart, onDiff)).toEqual({ threads: [], apart, decisions: [] });
	});
});

describe("a Review's text", () => {
	const review: Review = {
		verdict: 'changes',
		summary: 'Two bugs.',
		issues: [
			{ file: 'src/a.ts', line: 3, problem: 'Escape it.', fix: 'agent' },
			{ file: 'README.md', problem: 'Say how.', fix: 'agent' }
		]
	};

	it('is the verdict, the summary and every issue as a line, ending with the footer, for a plain comment', () => {
		expect(reviewText(review)).toBe(
			`**Nightjar review: changes**\n\nTwo bugs.\n\n- \`src/a.ts:3\`: Escape it.\n- \`README.md\`: Say how.${FOOTER}`
		);
	});

	it('lists only the issues it is given, and none for a review whose issues all sit on lines', () => {
		expect(reviewText(review, review.issues.slice(1))).toBe(
			`**Nightjar review: changes**\n\nTwo bugs.\n\n- \`README.md\`: Say how.${FOOTER}`
		);
		expect(reviewText({ ...review, verdict: 'approve' }, [])).toBe(
			`**Nightjar review: approve**\n\nTwo bugs.${FOOTER}`
		);
	});

	it('links the earlier review it replaces after the issues', () => {
		const earlier = 'https://code.example/pull/1#review-1';
		expect(reviewText(review, review.issues.slice(1), earlier)).toBe(
			`**Nightjar review: changes**\n\nTwo bugs.\n\n- \`README.md\`: Say how.\n\nReplaces [the earlier review](${earlier}).${FOOTER}`
		);
	});

	it("starts a Review thread with the issue's problem, ending with the footer", () => {
		expect(threadText({ file: 'src/a.ts', line: 3, problem: 'Escape it.', fix: 'agent' })).toBe(
			`Escape it.${FOOTER}`
		);
	});

	it("marks an issue that is a person's to settle, in its line and in its thread", () => {
		const call = { file: 'src/a.ts', line: 3, problem: 'Pick a size.', fix: 'person' } as const;
		expect(reviewText({ ...review, issues: [call] })).toContain(
			"- `src/a.ts:3`: Pick a size. (a person's to settle)"
		);
		expect(threadText(call)).toBe(`Pick a size. (a person's to settle)${FOOTER}`);
	});
});

describe("a person's Choices in a Review thread", () => {
	const choices = [
		{ letter: 'A', label: 'Accept', consequence: 'Nothing changes.', recommended: true },
		{ letter: 'B', label: 'Write it.', consequence: 'The Queue writes it.', recommended: false }
	];
	const call: ReviewIssue = {
		file: 'src/a.ts',
		line: 3,
		problem: 'Accept or write?',
		fix: 'person',
		choices
	};

	it('carries the Choices from the issue to its thread', () => {
		expect(placeIssues([call], onDiff).threads).toEqual([call]);
	});

	it('lists a line for each Choice, then how to reply, before the footer', () => {
		const [thread] = placeIssues([call], onDiff).threads;
		expect(thread === undefined ? '' : threadText(thread)).toBe(
			`Accept or write? (a person's to settle)\n\n**A** (recommended): Accept. Nothing changes.\n\n**B**: Write it. The Queue writes it.\n\nReply with a letter, or in your own words.${FOOTER}`
		);
	});

	it('reads the problem and the Choices back from the thread, with or without an axis, and nothing from a thread with none', () => {
		const read = {
			problem: 'Accept or write?',
			choices: [choices[0], { ...choices[1], label: 'Write it' }]
		};
		expect(readQuestion(threadText({ ...call, line: 3 }))).toEqual(read);
		expect(readQuestion(threadText({ ...call, line: 3, axis: 'spec' }))).toEqual(read);
		const { choices: _none, ...open } = call;
		expect(readQuestion(threadText({ ...open, line: 3 }))).toBeNull();
		expect(
			readQuestion(
				'**A** (recommended): x. y\n\n**B**: z. w\n\nReply with a letter, or in your own words.'
			)
		).toBeNull();
	});

	it.each([
		['b) keep the log line', { letter: 'B', note: 'keep the log line' }],
		['B: but keep it', { letter: 'B', note: 'but keep it' }],
		['a.', { letter: 'A', note: '' }],
		['  A  ', { letter: 'A', note: '' }],
		['B, but keep the log line', { letter: 'B', note: 'but keep the log line' }],
		['C', null],
		['Because it reads better.', null],
		['(B)', null],
		['Ba', null]
	])('reads %j as %j', (body, pick) => {
		expect(readPick(body, choices)).toEqual(pick);
	});
});

describe("a person's Choices in a Decision", () => {
	const choices = [
		{ letter: 'A', label: 'Accept', consequence: 'Nothing changes.', recommended: true },
		{ letter: 'B', label: 'Write it', consequence: 'The Queue writes it.', recommended: false }
	];
	const review = 'https://code.example/pull/1#review-1';
	const asks = (problem: string, file = 'README.md'): ReviewIssue => ({
		file,
		problem,
		fix: 'person',
		choices
	});

	it('numbers the issues that offer Choices and have no place on the diff from 1, in the Review order, and no other', () => {
		const issues: ReviewIssue[] = [
			asks('On a line.', 'src/a.ts'),
			{ file: 'README.md', problem: 'An agent fixes it.', fix: 'agent' },
			asks('First.'),
			{ file: 'README.md', problem: 'Open question.', fix: 'person' },
			asks('Second.', 'src/b.ts')
		];
		const placed = placeIssues(
			issues.map((i) => (i.problem === 'On a line.' ? { ...i, line: 2 } : i)),
			onDiff
		);
		expect(placed.threads.map((t) => t.problem)).toEqual(['On a line.']);
		expect(placed.decisions.map((d) => [d.decision, d.problem])).toEqual([
			[1, 'First.'],
			[2, 'Second.']
		]);
		expect(placed.apart.map((i) => i.decision)).toEqual([undefined, 1, undefined, 2]);
	});

	it('is headed with its number, then asks the issue and how to reply with the number, before the footer', () => {
		const [decision] = placeIssues([asks('Accept or write?')], onDiff).decisions;
		expect(decision === undefined ? '' : decisionText(decision, review)).toBe(
			`**Decision 1**: \`README.md\` ([the Review](${review}))\n\nAccept or write? (a person's to settle)\n\n**A** (recommended): Accept. Nothing changes.\n\n**B**: Write it. The Queue writes it.\n\nReply with 1 and a letter, or in your own words.${FOOTER}`
		);
	});

	it('reads its number, its review, the problem and the Choices back, and nothing from a Review thread', () => {
		const [decision] = placeIssues(
			[{ ...asks('Accept or write?'), axis: 'spec' }],
			onDiff
		).decisions;
		expect(decision === undefined ? null : readDecision(decisionText(decision, review))).toEqual({
			number: 1,
			review,
			problem: 'Accept or write?',
			choices
		});
		expect(readDecision(threadText({ ...asks('Accept or write?'), line: 3 }))).toBeNull();
		expect(
			readQuestion(decisionText({ ...asks('Accept?'), decision: 2, choices }, review))
		).toBeNull();
		expect(readDecision('Reply with 2B.')).toBeNull();
	});

	it('points to its Decision after the issue in the top text, or as the Code host words it', () => {
		const { apart } = placeIssues([asks('Accept or write?')], onDiff);
		const review1: Review = { verdict: 'changes', summary: 'One call.', issues: [] };
		expect(reviewText(review1, apart)).toContain(
			"- `README.md`: Accept or write? (a person's to settle) See Decision 1."
		);
		expect(reviewText(review1, apart, undefined, () => 'In its own thread.')).toContain(
			"(a person's to settle) In its own thread."
		);
	});

	describe('a pick', () => {
		const decision = (id: string, number: number, picks = choices) => ({
			id,
			number,
			review,
			problem: 'x',
			choices: picks
		});
		const said = (body: string, trusted = true): Feedback => ({
			id: 'comment:9',
			kind: 'comment',
			author: 'bea',
			body,
			at: '2026-11-01T00:00:00Z',
			trusted
		});

		it.each([
			['', 'B', { letter: 'B', note: '' }],
			['with a note', 'A', { letter: 'A', note: 'but keep the log line' }]
		])(
			'reads the words the page posts for a pick %s back as that pick, in a thread and on a Decision',
			(_, letter, pick) => {
				expect(readPick(pickText(letter, pick.note), choices)).toEqual(pick);
				expect(
					pickedInDecision(said(pickText(letter, pick.note, 2)), [decision('comment:2', 2)]).pick
				).toEqual({ question: 'comment:2', ...pick });
			}
		);

		it.each([
			['2B', { letter: 'B', note: '' }],
			['2 b', { letter: 'B', note: '' }],
			['2b) but keep the log line', { letter: 'B', note: 'but keep the log line' }],
			['2 A, thanks', { letter: 'A', note: 'thanks' }],
			['  2A  ', { letter: 'A', note: '' }]
		])('reads %j as a pick of Decision 2', (body, pick) => {
			expect(pickedInDecision(said(body), [decision('comment:2', 2)]).pick).toEqual({
				question: 'comment:2',
				...pick
			});
		});

		it.each([['B'], ['3B'], ['2C'], ['2 because it reads better'], ['2 Bx'], ['Pick 2B'], ['2']])(
			'reads %j as no pick',
			(body) => {
				expect(pickedInDecision(said(body), [decision('comment:2', 2)]).pick).toBeUndefined();
			}
		);

		it('is never an untrusted author', () => {
			const reply = said('2B', false);
			expect(pickedInDecision(reply, [decision('comment:2', 2)])).toBe(reply);
		});

		it('answers the latest Decision of its number among those above it', () => {
			const above = [decision('comment:2', 2), decision('comment:7', 2), decision('comment:8', 1)];
			expect(pickedInDecision(said('2A'), above).pick?.question).toBe('comment:7');
			expect(pickedInDecision(said('2A'), above.slice(0, 1)).pick?.question).toBe('comment:2');
			expect(pickedInDecision(said('2A'), [])).toEqual(said('2A'));
		});
	});
});

describe("a Review's text on its two axes", () => {
	const style: ReviewIssue = {
		file: 'README.md',
		problem: 'Wrap at 100.',
		fix: 'agent',
		axis: 'standards'
	};
	const bug: ReviewIssue = {
		file: 'src/a.ts',
		line: 3,
		problem: 'Escape it.',
		fix: 'agent',
		axis: 'spec'
	};
	const review = joinAxes({
		standards: { kind: 'reviewed', summary: 'One rule broken.', issues: [style] },
		spec: { kind: 'reviewed', summary: 'One bug.', issues: [bug] }
	});

	it('shows Standards and Spec side by side, each with its summary and its own issues', () => {
		expect(review === null ? '' : reviewText(review)).toBe(
			`**Nightjar review: changes**\n\n**Standards**: One rule broken.\n\n- \`README.md\`: Wrap at 100.\n\n**Spec**: One bug.\n\n- \`src/a.ts:3\`: Escape it.${FOOTER}`
		);
	});

	it('says an axis was skipped, or did not finish, in its place', () => {
		const skipped = joinAxes({
			standards: { kind: 'skipped' },
			spec: { kind: 'reviewed', summary: 'Reads well.', issues: [] }
		});
		expect(skipped === null ? '' : reviewText(skipped)).toBe(
			`**Nightjar review: approve**\n\n**Standards**: ${SKIPPED_TEXT}\n\n**Spec**: Reads well.${FOOTER}`
		);
		const unfinished = joinAxes({
			standards: { kind: 'reviewed', summary: 'Reads well.', issues: [] },
			spec: { kind: 'unfinished' }
		});
		expect(unfinished === null ? '' : reviewText(unfinished)).toBe(
			`**Nightjar review: changes**\n\n**Standards**: Reads well.\n\n**Spec**: did not finish.${FOOTER}`
		);
	});

	it("starts a Review thread naming the issue's axis", () => {
		const [thread] = placeIssues([bug], onDiff).threads;
		expect(thread === undefined ? '' : threadText(thread)).toBe(`**Spec**: Escape it.${FOOTER}`);
	});
});

describe('which threads a later Review resolves', () => {
	// the signed-in account is ann
	const nightjar = (body: string) => ({ author: 'ann', body: `${body}${FOOTER}` });
	const byHand = (body: string) => ({ author: 'ann', body });
	const person = (body: string) => ({ author: 'bea', body });
	const resolves = (...comments: ThreadComment[]) => resolvedByLaterReview(comments, 'ann');

	it("resolves a Review thread nobody replied in, Nightjar's own replies aside", () => {
		expect(resolves(nightjar('Escape it.'))).toBe(true);
		expect(resolves(nightjar('Escape it.'), nightjar('Done.'))).toBe(true);
	});

	it('keeps a Review thread a person replied in, or one the signed-in account replied in without the footer', () => {
		expect(personReplied([nightjar('Escape it.'), person('Intended.')], 'ann')).toBe(true);
		expect(resolves(nightjar('Escape it.'), person('Intended.'), nightjar('Kept.'))).toBe(false);
		expect(resolves(nightjar('Escape it.'), byHand('By hand.'))).toBe(false);
	});

	it('never takes a thread a person started for a Review thread, even one Nightjar answered in', () => {
		expect(isReviewThread([person('Why?')], 'ann')).toBe(false);
		expect(resolves(person('Why?'), nightjar('Renamed it.'))).toBe(false);
		expect(isReviewThread([byHand('A note.')], 'ann')).toBe(false);
		// the footer, but another login's
		expect(isReviewThread([{ author: 'bea', body: `Copied.${FOOTER}` }], 'ann')).toBe(false);
		expect(resolves()).toBe(false);
	});
});
