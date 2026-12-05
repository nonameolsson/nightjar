// The Rate limit's own shape: an Error whose message is its reason, so whatever says a fault says the limit in the adapter's words.
import { describe, expect, it } from 'vitest';
import { RateLimit } from './rate-limit.js';
import { why } from './say.js';

describe('RateLimit', () => {
	it('says its reason as its message, and keeps the reset time when the host gave one', () => {
		const limit = new RateLimit("GitHub's rate limit", 1_793_000_000_000);
		expect(limit).toBeInstanceOf(Error);
		expect(why(limit)).toBe("GitHub's rate limit");
		expect(limit.resetsAt).toBe(1_793_000_000_000);
	});

	it('has no reset time when the host gave none', () => {
		expect(new RateLimit("GitHub's secondary rate limit").resetsAt).toBeUndefined();
	});
});
