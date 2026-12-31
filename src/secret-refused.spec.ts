import { describe, expect, it } from 'vitest';
import { SecretRefused, spotText } from './secret-refused.js';

describe('spotText', () => {
	it('says the file and its line, or the file alone', () => {
		expect(spotText({ file: 'src/a.ts', line: 3 })).toBe('src/a.ts:3');
		expect(spotText({ file: '.env', line: null })).toBe('.env');
	});
});

describe('SecretRefused', () => {
	it('names the Code host and each place it gave, and carries the places', () => {
		const spots = [
			{ file: 'src/a.ts', line: 3 },
			{ file: '.env', line: null }
		];
		const fault = new SecretRefused('GitHub', spots);
		expect(fault.name).toBe('SecretRefused');
		expect(fault.spots).toEqual(spots);
		// the Hand-back comment names the Code host from here
		expect(fault.host).toBe('GitHub');
		expect(fault.message).toBe(
			"GitHub's push protection refused the push: it holds a secret (src/a.ts:3, .env)"
		);
	});

	it('says no place when the Code host gave none', () => {
		expect(new SecretRefused('GitHub', []).message).toBe(
			"GitHub's push protection refused the push: it holds a secret"
		);
	});
});
