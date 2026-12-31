import { describe, expect, it } from 'vitest';
import { foldedWriteUp, unfoldedWriteUp } from './exploration-fold.js';

describe('unfoldedWriteUp', () => {
	it('leaves what was folded in its place, with nothing around it lost', () => {
		const body = `### Cause\n\nThe cache.\n\n${foldedWriteUp('### Reproduction\n\n1. Save twice')}\n\n---\n_foot_`;
		expect(unfoldedWriteUp(body)).toBe(
			'### Cause\n\nThe cache.\n\n### Reproduction\n\n1. Save twice\n\n---\n_foot_'
		);
	});

	it('leaves a comment with no write-up as it is, another fold in it too', () => {
		const body = 'Hello\n\n<details>\n<summary>Details</summary>\n\nx\n\n</details>';
		expect(unfoldedWriteUp(body)).toBe(body);
	});
});
