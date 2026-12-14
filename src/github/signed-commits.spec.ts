import { describe, expect, it } from 'vitest';
import { FakeGitHub } from './fake-github.js';
import { requiresSignedCommits } from './signed-commits.js';

describe('requiresSignedCommits', () => {
	it('is true when the branch rules require signatures', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		github.requireSignedCommits();
		expect(await requiresSignedCommits('o/r', github.gh, 'main')).toBe(true);
	});

	it('is false when the branch rules do not', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		expect(await requiresSignedCommits('o/r', github.gh, 'main')).toBe(false);
	});
});
