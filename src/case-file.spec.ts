// The Case file's cleaning and its cap, as pure functions; the command over files and git is src/diagnose-command.spec.ts.
import { describe, expect, it } from 'vitest';
import { capLines, cleanText, SECTION_BYTES } from './case-file.js';

describe('cleanText', () => {
	it('writes the home folder as ~, and leaves a folder that only starts with its name', () => {
		expect(cleanText('/home/ann/app and /home/ann and /home/anna/x', '/home/ann/')).toBe(
			'~/app and ~ and /home/anna/x'
		);
	});

	it('replaces each token shape and keeps the words around it', () => {
		const text = [
			`gho_${'Z'.repeat(36)} ghs_${'Y'.repeat(36)}`,
			'curl -H "Authorization: token abc123def456" https://ann:s3cret@example.com/x',
			'Bearer eyJhbGciOiJIUzI1NiJ9.e30.sig'
		].join('\n');

		expect(cleanText(text, null)).toBe(
			[
				'[redacted] [redacted]',
				'curl -H "Authorization: token [redacted]" https://[redacted]@example.com/x',
				'Bearer [redacted]'
			].join('\n')
		);
	});

	it('leaves a URL without credentials as it is', () => {
		expect(cleanText('see https://example.com/a@b and git@example.com:o/app', null)).toBe(
			'see https://example.com/a@b and git@example.com:o/app'
		);
	});
});

describe('capLines', () => {
	const lines = ['aaaa', 'bbbb', 'cccc', 'dddd'];

	it('keeps lines that fit whole', () => {
		expect(capLines(lines, 100, 'start')).toEqual({ lines, cutLines: 0, cutBytes: 0 });
	});

	it('keeps the start or the end, and counts what it cut', () => {
		expect(capLines(lines, 10, 'start')).toEqual({
			lines: ['aaaa', 'bbbb'],
			cutLines: 2,
			cutBytes: 10
		});
		expect(capLines(lines, 10, 'end').lines).toEqual(['cccc', 'dddd']);
	});

	it('cuts a line too long alone to fit', () => {
		const got = capLines(['x'.repeat(50)], 11, 'end');
		expect(got.lines).toEqual([`…${'x'.repeat(7)}`]);
		expect(got.cutLines).toBe(1);
	});

	it('gives the sections about 60 KB in all', () => {
		const total = Object.values(SECTION_BYTES).reduce((sum, n) => sum + n, 0);
		expect(total).toBeGreaterThan(55 * 1024);
		expect(total).toBeLessThanOrEqual(60 * 1024);
	});
});
