// GitHubCodeHost.releaseState over the fake GitHub, which branch and which commits it reads; `code-host.spec.ts` holds the calls it makes and keeps, the GitHub contract suite what it answers.
import { describe, expect, it } from 'vitest';
import { failed } from './fake-gh.js';
import { GitHubCodeHost, type GitRunner } from './code-host.js';
import { FakeGitHub } from './fake-github.js';

const noGit: GitRunner = () => Promise.resolve(failed('no git here'));

// a pull request on a repo that has one release branch, cut before the pull request merged
async function world() {
	const github = new FakeGitHub('o/r', 'nightjar-bot');
	const host = new GitHubCodeHost('o/r', github.gh, noGit);
	github.cutBranch('release/1.0');
	const pull = await host.createDraft({
		title: 'A change',
		head: 'factory/1-a',
		base: 'main',
		body: ''
	});
	return { github, host, pull };
}

describe('GitHubCodeHost.releaseState reads', () => {
	it('a pull request that merged after the first look found it open', async () => {
		const { github, host, pull } = await world();
		expect(await host.releaseState(pull)).toBe('not yet');
		github.merge(pull.id);
		github.cutBranch('release/1.1');
		expect(await host.releaseState(pull)).toBe('in release');
	});

	it('only the newest hundred commits of the branch for a cherry-pick', async () => {
		const { github, host, pull } = await world();
		github.merge(pull.id);
		github.cherryPick('release/1.0', pull.id, true);
		for (let i = 0; i < 100; i += 1) github.commitOnto('release/1.0', `Later change ${String(i)}`);
		expect(await host.releaseState(pull)).toBe('not yet');
	});

	it('a branch with a slash and a dot as one branch', async () => {
		const { github, host, pull } = await world();
		github.merge(pull.id);
		github.cutBranch('release/2026.10');
		expect(await host.releaseState(pull)).toBe('in release');
		expect(github.calls.some((c) => c.path.endsWith('...release/2026.10'))).toBe(true);
	});

	it('the newest branch by its numbers, not by its letters: release/2.10 after release/2.9', async () => {
		const { github, host, pull } = await world();
		github.cutBranch('release/2.10');
		github.merge(pull.id);
		// cut later, so it holds the change, but it is not the newest
		github.cutBranch('release/2.9');
		expect(await host.releaseState(pull)).toBe('not yet');
		expect(github.calls.some((c) => c.path.endsWith('...release/2.10'))).toBe(true);
	});

	it('the whole of a cherry-pick message, whose -x line comes after the commit’s own text', async () => {
		const { github, host, pull } = await world();
		github.merge(pull.id);
		github.commitOnto(
			'release/1.0',
			`Fix the header\n\n${'A long explanation.\n'.repeat(50)}\n(cherry picked from commit ${github.mergeCommitOf(pull.id)})`
		);
		expect(await host.releaseState(pull)).toBe('in release');
	});
});
