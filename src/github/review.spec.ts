// The GitHub Code host's postReview, over the fake GitHub; the reviewThreads contract holds what every Code host keeps.
import { describe, expect, it } from 'vitest';
import type { Review } from '../code-host.js';
import { FOOTER } from '../fakes/footer.js';
import type { Run } from '../git.js';
import { failed, fakeGh, ok, on, type GhCall } from './fake-gh.js';
import { GitHubFailure } from './api.js';
import { GitHubCodeHost, type GitRunner } from './code-host.js';
import { FakeGitHub } from './fake-github.js';

const noGit: GitRunner = () => Promise.resolve(failed('no git here'));

const REVIEW: Review = {
	verdict: 'changes',
	summary: 'One bug.',
	issues: [
		{ file: 'src/a.ts', line: 2, problem: 'Escape it.', fix: 'agent' },
		{ file: 'src/a.ts', line: 9, problem: 'Off the diff.', fix: 'agent' }
	]
};

const DRAFT = { title: 'T', head: 'factory/1-a', base: 'main', body: 'b' };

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

	it('resolves the earlier Review threads through GraphQL, a page at a time, before it posts the new review', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		github.threadsPage = 1;
		const host = new GitHubCodeHost('o/r', github.gh, noGit);
		const pull = await host.createDraft(DRAFT);
		github.files(pull.id, [{ path: 'src/a.ts', hunks: [{ from: 1, to: 3 }] }]);
		const issues = [1, 2, 3].map((line) => ({
			file: 'src/a.ts',
			line,
			problem: 'Here.',
			fix: 'agent' as const
		}));
		const first = await host.postReview(pull, { ...REVIEW, issues });
		const before = github.calls.length;

		await host.postReview(pull, REVIEW);
		const calls = github.calls.slice(before);
		const kinds = calls.flatMap((c) => {
			if (c.path === 'graphql') {
				return String(c.fields.query).includes('resolveReviewThread') ? ['resolve'] : ['list'];
			}
			return c.method === 'POST' && c.path.endsWith('/reviews') ? ['post'] : [];
		});
		expect(kinds.join(' ')).toBe('list resolve list resolve list resolve post');
		const ids = github.lineThreads(pull.id).map((t) => t.id);
		expect(github.resolutions).toEqual(ids.slice(0, 3));
		const list = calls.find((c) => c.path === 'graphql');
		expect(list?.args).toContain(`number=${String(pull.id)}`);
		const last = github.postedReviews(pull.id).at(-1);
		expect(last?.body).toContain(`Replaces [the earlier review](${first.url}).`);
	});

	it("takes the earlier review's link from the signed-in account's last review that ends with the footer", async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const host = new GitHubCodeHost('o/r', github.gh, noGit);
		const pull = await host.createDraft(DRAFT);
		const first = await host.postReview(pull, REVIEW);
		// a person's review, and the empty review GitHub makes of a reply on its own
		github.review(pull.id, { login: 'bea', body: `Looks good.${FOOTER}` });
		github.review(pull.id, { login: 'ann', body: '' });
		await host.postReview(pull, REVIEW);
		const ours = github.postedReviews(pull.id).filter((r) => r.body.startsWith('**Nightjar'));
		expect(ours[1]?.body).toContain(`Replaces [the earlier review](${first.url}).`);
	});

	it('names the call that failed', async () => {
		const { gh } = fakeGh(
			on('GET', 'user', ok({ login: 'ann' })),
			on('GET', 'repos/o/r/pulls/9', ok({ number: 9, html_url: 'u', head: { sha: 'abc' } })),
			on('GET', 'repos/o/r/pulls/9/files', ok([])),
			on('GET', 'repos/o/r/pulls/9/reviews', ok([])),
			on('POST', 'graphql', ok(threads([]))),
			on('POST', 'repos/o/r/pulls/9/reviews', failed('gh: Bad credentials (HTTP 401)'))
		);
		const host = new GitHubCodeHost('o/r', gh, noGit);
		await expect(host.postReview({ id: 9, url: 'u' }, REVIEW)).rejects.toThrow(
			new GitHubFailure(
				'gh could not post the Review on pull request #9: gh: Bad credentials (HTTP 401)'
			)
		);
	});

	it('posts no review when an earlier thread cannot be resolved', async () => {
		const graphql = (call: GhCall): Run => {
			if (String(call.fields.query).includes('resolveReviewThread')) {
				return failed('gh: Resource not accessible by integration');
			}
			return ok(threads([{ id: 'T1', author: 'ann', body: `Escape it.${FOOTER}` }]));
		};
		const { gh, calls } = fakeGh(
			on('GET', 'user', ok({ login: 'ann' })),
			on('GET', 'repos/o/r/pulls/9', ok({ number: 9, html_url: 'u', head: { sha: 'abc' } })),
			on('GET', 'repos/o/r/pulls/9/files', ok([])),
			on('GET', 'repos/o/r/pulls/9/reviews', ok([])),
			on('POST', 'graphql', graphql)
		);
		const host = new GitHubCodeHost('o/r', gh, noGit);
		await expect(host.postReview({ id: 9, url: 'u' }, REVIEW)).rejects.toThrow(
			new GitHubFailure(
				'gh could not resolve a Review thread on pull request #9: gh: Resource not accessible by integration'
			)
		);
		const posts = calls.filter((c) => c.method === 'POST' && c.path.endsWith('/reviews'));
		expect(posts).toEqual([]);
	});
});

// GraphQL's answer listing one page of a pull request's line threads, each open with one comment
function threads(list: readonly { id: string; author: string; body: string }[]) {
	return {
		data: {
			viewer: { login: 'ann' },
			repository: {
				pullRequest: {
					reviewThreads: {
						pageInfo: { hasNextPage: false, endCursor: null },
						nodes: list.map((t) => ({
							id: t.id,
							isResolved: false,
							comments: { totalCount: 1, nodes: [{ author: { login: t.author }, body: t.body }] }
						}))
					}
				}
			}
		}
	};
}
