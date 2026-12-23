import { describe, expect, it } from 'vitest';
import { withAnswerLimits } from './answer-limits.js';

describe('withAnswerLimits', () => {
	it('names each limit after the prompt, by the path of its field', () => {
		const got = withAnswerLimits('Build it.', {
			type: 'object',
			properties: {
				outcome: { type: 'string', enum: ['built'] },
				summary: { type: 'string', maxLength: 600 },
				assumptions: { type: 'array', maxItems: 5, items: { type: 'string', maxLength: 300 } },
				questions: {
					type: 'array',
					items: { type: 'object', properties: { question: { type: 'string', maxLength: 200 } } }
				}
			}
		});
		expect(got.startsWith('Build it.\n\n# The limits of your answer\n')).toBe(true);
		expect(got.split('\n').filter((line) => line.startsWith('- '))).toEqual([
			'- `summary`: at most 600 characters',
			'- `assumptions`: at most 5 entries',
			'- `assumptions[]`: at most 300 characters',
			'- `questions[].question`: at most 200 characters'
		]);
	});

	it('reads a field named like a schema keyword as a field', () => {
		const got = withAnswerLimits('p', {
			type: 'object',
			properties: { items: { type: 'string', maxLength: 10 } }
		});
		expect(got).toContain('- `items`: at most 10 characters');
	});

	it('leaves the prompt as it is when the schema sets no limit', () => {
		expect(withAnswerLimits('p', { type: 'object', properties: { a: { type: 'string' } } })).toBe(
			'p'
		);
	});
});
