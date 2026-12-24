import { describe, expect, it } from 'vitest';
import type { OpenIssue } from './status-shape.js';
import { stepFiles, stepIssues, stepName, stepWhy } from './step-words.js';

const issue = (fix: OpenIssue['fix']): OpenIssue => ({
	axis: 'spec',
	text: 'Keep or delete it?',
	path: 'README.md',
	fix
});

describe("a Hand-back step's words", () => {
	it('names and explains a Review by the issues only a person can settle', () => {
		const step = { cause: 'review', issues: [1] } as const;
		const open = [issue('agent'), issue('person')];
		expect(stepIssues(step, open)).toEqual([open[1]]);
		expect(stepName(step, open)).toBe('Settle your Open issues');
		expect(stepWhy(step, open)).toBe('The Review left 1 issue that only you can settle.');
		expect(stepWhy({ cause: 'review' }, [issue('agent')])).toBe(
			'The Review still asks for changes.'
		);
	});

	it('names the files of a Tripwire, each once', () => {
		const tripwires = [
			{ file: 'package.json', content: 'a' },
			{ file: 'package.json', content: 'a' }
		];
		const step = { cause: 'tripwire', tripwires } as const;
		expect(stepFiles(step)).toEqual(['package.json']);
		expect(stepName(step)).toBe('Keep or undo `package.json`');
		expect(stepWhy(step)).toBe('The branch changes a guarded file that no Ticket named.');
	});

	it('names the Ticket a red check came after, and the Workflow of a note', () => {
		expect(stepWhy({ cause: 'check', ticket: '2' })).toBe("The repo's check is red after #2.");
		expect(stepWhy({ cause: 'note', workflow: 'exploration' })).toBe(
			'The Workflow `exploration` wrote a note for you to read.'
		);
		expect(stepName({ cause: 'check' })).toBe('Make the check pass');
	});
});
