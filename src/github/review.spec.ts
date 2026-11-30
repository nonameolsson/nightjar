// The GitHub Code host's postReview, over the fake GitHub; the reviewThreads contract holds what every Code host keeps.
import { describe, expect, it } from 'vitest';
import { FOOTER } from '../footer.js';
import { failed, fakeGh, ok, on } from './fake-gh.js';
import { GitHubFailure } from './api.js';
import { GitHubCodeHost, type GitRunner } from './code-host.js';
import { FakeGitHub } from './fake-github.js';

const noGit: GitRunner = () => Promise.resolve(failed('no git here'));

const REVIEW = {
	verdict: 'changes' as const,
	summary: 'One bug.',
	issues: [
		{ file: 'src/a.ts', line: 2, problem: 'Escape it.' },
		{ file: 'src/a.ts', line: 9, problem: 'Off the diff.' }
	]
};

describe('GitHubCodeHost postReview', () => {
	it('posts one review on the head commit as COMMENT, with each issue on the diff on its line of the new side', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const host = new GitHubCodeHost('o/r', github.gh, noGit);
		const pull = await host.createDraft({
			title: 'T',
			head: 'factory/1-a',
			base: 'main',
			body: 'b'
		});
		github.pushed('factory/1-a', 'c0ffee');
		github.files(pull.id, [{ path: 'src/a.ts', hunks: [{ from: 1, to: 3 }] }]);

		const posted = await host.postReview(pull, REVIEW);
		const posts = github.calls.filter((c) => c.method === 'POST' && c.path.endsWith('/reviews'));
		const [post, ...more] = posts;
		expect(more).toEqual([]);
		expect(post?.input).toEqual({
			commit_id: 'c0ffee',
			event: 'COMMENT',
			body: `**Nightjar review: changes**\n\nOne bug.\n\n- \`src/a.ts:9\`: Off the diff.${FOOTER}`,
			comments: [{ path: 'src/a.ts', line: 2, side: 'RIGHT', body: `Escape it.${FOOTER}` }]
		});
		expect(posted.url).toMatch(/^https:\/\/github\.com\/o\/r\/pull\/\d+#pullrequestreview-\d+$/);
		expect(github.said(pull.id)).toEqual([]);
	});

	it('names the call that failed', async () => {
		const { gh } = fakeGh(
			on('GET', 'repos/o/r/pulls/9', ok({ number: 9, html_url: 'u', head: { sha: 'abc' } })),
			on('GET', 'repos/o/r/pulls/9/files', ok([])),
			on('POST', 'repos/o/r/pulls/9/reviews', failed('gh: Bad credentials (HTTP 401)'))
		);
		const host = new GitHubCodeHost('o/r', gh, noGit);
		await expect(host.postReview({ id: 9, url: 'u' }, REVIEW)).rejects.toThrow(
			new GitHubFailure(
				'gh could not post the Review on pull request #9: gh: Bad credentials (HTTP 401)'
			)
		);
	});
});
