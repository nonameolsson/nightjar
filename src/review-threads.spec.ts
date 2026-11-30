import { describe, expect, it } from 'vitest';
import { FOOTER } from './footer.js';
import type { Review, ReviewIssue } from './prompt.js';
import { placeIssues, reviewText, threadText } from './review-threads.js';

const onDiff = (file: string, line: number) => file === 'src/a.ts' && line >= 1 && line <= 5;

describe("placing a Review's issues", () => {
	it('gives each issue on a line of the diff a thread, two on one line two, and keeps the order', () => {
		const issues: ReviewIssue[] = [
			{ file: 'src/a.ts', line: 2, problem: 'One.' },
			{ file: 'src/a.ts', line: 2, problem: 'Two.' },
			{ file: 'src/a.ts', line: 5, problem: 'Three.' }
		];
		expect(placeIssues(issues, onDiff)).toEqual({ threads: issues, apart: [] });
	});

	it('leaves an issue with no line, off the diff, in another file, or with a line that is no line number, apart', () => {
		const apart = [
			{ file: 'src/a.ts', problem: 'No line.' },
			{ file: 'src/a.ts', line: 6, problem: 'Off the diff.' },
			{ file: 'src/b.ts', line: 2, problem: 'Another file.' },
			{ file: 'src/a.ts', line: 2.5, problem: 'Half a line.' },
			{ file: 'src/a.ts', line: 0, problem: 'Line zero.' },
			// the Review is the Coding agent's answer, whose line may be anything
			{ file: 'src/a.ts', line: '2', problem: 'A string.' } as unknown as ReviewIssue
		];
		expect(placeIssues(apart, onDiff)).toEqual({ threads: [], apart });
	});
});

describe("a Review's text", () => {
	const review: Review = {
		verdict: 'changes',
		summary: 'Two bugs.',
		issues: [
			{ file: 'src/a.ts', line: 3, problem: 'Escape it.' },
			{ file: 'README.md', problem: 'Say how.' }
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

	it("starts a Review thread with the issue's problem, ending with the footer", () => {
		expect(threadText({ file: 'src/a.ts', line: 3, problem: 'Escape it.' })).toBe(
			`Escape it.${FOOTER}`
		);
	});
});
