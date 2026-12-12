import { describe, expect, it } from 'vitest';
import { CAUSES, causeOf, causeWords } from './cause.js';
import * as run from './run.js';
import { causeText } from './status-note.js';

describe('the Causes', () => {
	it('gives every Cause a label and a move of its own, the move one sentence', () => {
		const labels = CAUSES.map((c) => causeWords(c).label);
		expect(new Set(labels).size).toBe(CAUSES.length);
		for (const cause of CAUSES) {
			const { label, move } = causeWords(cause);
			expect(label).not.toBe('');
			expect(move).toMatch(/^[A-Z].*\.$/);
			expect(move.split('. ')).toHaveLength(1);
		}
	});

	it('gives every Cause at least one act, each only once, and Answer to a question alone', () => {
		for (const cause of CAUSES) {
			const { acts } = causeWords(cause);
			expect(acts.length).toBeGreaterThan(0);
			expect(new Set(acts).size).toBe(acts.length);
		}
		expect(CAUSES.filter((c) => causeWords(c).acts.includes('answer'))).toEqual(['question']);
	});

	it("lists the person's own Causes first and unknown last", () => {
		expect(CAUSES[0]).toBe('question');
		expect(CAUSES.at(-1)).toBe('unknown');
	});

	it('reads a recorded Cause as it is, and none or one it does not know as unknown', () => {
		expect(causeOf('conflict')).toBe('conflict');
		expect(causeOf(undefined)).toBe('unknown');
		expect(causeOf('somethingNewer')).toBe('unknown');
		expect(causeOf(3)).toBe('unknown');
	});

	it('is what @nonameolsson/nightjar/run exports, and the words the Status note uses', () => {
		expect(run.causeWords).toBe(causeWords);
		expect(run.CAUSES).toBe(CAUSES);
		expect(causeText('passing')).toBe(`**Cause**: ${causeWords('passing').label}`);
	});
});
