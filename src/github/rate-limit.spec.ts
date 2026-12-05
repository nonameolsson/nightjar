// What the GitHub adapters throw when GitHub refuses a call on the person's rate limit: a RateLimit with GitHub's reset, never the ordinary failure.
import { describe, expect, it } from 'vitest';
import { RateLimit } from '../rate-limit.js';
import { DEFAULT_SIGNAL_NAMES } from '../signals.js';
import { GitHubFailure } from './api.js';
import { GitHubCodeHost } from './code-host.js';
import { failed, fakeGh, ok, on, type Route } from './fake-gh.js';
import { GitHubTracker } from './tracker.js';

const LIMITED =
	'gh: API rate limit exceeded for user ID 1. If you reach out to GitHub Support for help, please include the request ID ABCD. (HTTP 403)';

const SECONDARY =
	'gh: You have exceeded a secondary rate limit. Please wait a few minutes before you try again. If you reach out to GitHub Support for help, please include the request ID ABCD. (HTTP 403)';

// GitHub's reset for each resource, in epoch seconds
const CORE_RESET = 1_793_000_000;
const GRAPHQL_RESET = 1_793_000_900;

const rateLimit = on(
	'GET',
	'rate_limit',
	ok({
		resources: {
			core: { limit: 5000, used: 5000, remaining: 0, reset: CORE_RESET },
			graphql: { limit: 5000, used: 12, remaining: 4988, reset: GRAPHQL_RESET }
		}
	})
);

// every call but `rate_limit` refused with `err`
const refusing =
	(err: string): Route =>
	(call) =>
		call.path === 'rate_limit' ? undefined : failed(err);

const tracker = (...routes: Route[]) => {
	const gh = fakeGh(...routes);
	return { tracker: new GitHubTracker('o/r', gh.gh, DEFAULT_SIGNAL_NAMES), calls: gh.calls };
};

const codeHost = (...routes: Route[]) => {
	const gh = fakeGh(...routes);
	const git = () => Promise.resolve({ ok: true, out: '', err: '', missing: false });
	return { codeHost: new GitHubCodeHost('o/r', gh.gh, git), calls: gh.calls };
};

const thrown = async (call: () => Promise<unknown>): Promise<unknown> => {
	try {
		await call();
	} catch (fault) {
		return fault;
	}
	throw new Error('the call did not fail');
};

describe('a call GitHub refuses on the rate limit', () => {
	it("throws a RateLimit named GitHub's rate limit, with the REST reset from gh api rate_limit", async () => {
		const { tracker: t, calls } = tracker(rateLimit, refusing(LIMITED));
		const fault = await thrown(() => t.feature('7'));
		expect(fault).toBeInstanceOf(RateLimit);
		expect(fault).toMatchObject({ why: "GitHub's rate limit", resetsAt: CORE_RESET * 1000 });
		expect(calls.filter((c) => c.path === 'rate_limit')).toHaveLength(1);
	});

	it('takes the GraphQL reset for a GraphQL call', async () => {
		const { codeHost: host } = codeHost(
			rateLimit,
			on('GET', 'repos/o/r/pulls/9', ok({ draft: true, node_id: 'PR_9' })),
			refusing(LIMITED)
		);
		const fault = await thrown(() => host.publish({ id: 9, url: 'https://example.test/pull/9' }));
		expect(fault).toMatchObject({ why: "GitHub's rate limit", resetsAt: GRAPHQL_RESET * 1000 });
	});

	it("throws one from the Code host's pull request calls too, such as openPull", async () => {
		const { codeHost: host } = codeHost(rateLimit, refusing(LIMITED));
		const fault = await thrown(() => host.openPull('factory/7-a'));
		expect(fault).toBeInstanceOf(RateLimit);
		expect(fault).toMatchObject({ resetsAt: CORE_RESET * 1000 });
	});

	it('throws one with no reset when gh api rate_limit gives none', async () => {
		for (const answer of [failed('gh: Bad credentials (HTTP 401)'), ok({ rate: {} })]) {
			const { tracker: t } = tracker(on('GET', 'rate_limit', answer), refusing(LIMITED));
			const fault = await thrown(() => t.feature('7'));
			if (!(fault instanceof RateLimit)) throw new Error('no RateLimit was thrown');
			expect(fault.why).toBe("GitHub's rate limit");
			expect(fault.resetsAt).toBeUndefined();
		}
	});

	it("throws a RateLimit named GitHub's secondary rate limit with no reset, and does not ask rate_limit", async () => {
		const { tracker: t, calls } = tracker(rateLimit, refusing(SECONDARY));
		const fault = await thrown(() => t.feature('7'));
		if (!(fault instanceof RateLimit)) throw new Error('no RateLimit was thrown');
		expect(fault.why).toBe("GitHub's secondary rate limit");
		expect(fault.resetsAt).toBeUndefined();
		expect(calls.filter((c) => c.path === 'rate_limit')).toEqual([]);
	});

	it("throws a secondary RateLimit from the Code host's calls too", async () => {
		const { codeHost: host } = codeHost(rateLimit, refusing(SECONDARY));
		const fault = await thrown(() => host.openPull('factory/7-a'));
		expect(fault).toBeInstanceOf(RateLimit);
		expect(fault).toMatchObject({ why: "GitHub's secondary rate limit" });
	});

	it('still throws the ordinary failure for any other refusal, and asks nothing of rate_limit', async () => {
		const { tracker: t, calls } = tracker(
			rateLimit,
			refusing('gh: Resource not accessible by integration (HTTP 403)')
		);
		const fault = await thrown(() => t.feature('7'));
		expect(fault).toBeInstanceOf(GitHubFailure);
		expect(fault).not.toBeInstanceOf(RateLimit);
		expect(calls.filter((c) => c.path === 'rate_limit')).toEqual([]);
	});
});
