// The releaseState contract (docs/custom-adapters.md): run over a Code host that has the optional `releaseState`, with a harness that gives `release`.
import assert from 'node:assert/strict';
import type { CodeHost, Pull, ReleaseState } from '../code-host.js';
import { has, type ContractCase } from './case.js';
import type { CodeHostHarness, CodeHostSubject, DraftsWorld, ReleaseWorld } from './code-host.js';

type Reading = Omit<CodeHostSubject, 'codeHost' | 'drafts' | 'release'> & {
	readonly codeHost: CodeHost & { releaseState: (pull: Pull) => Promise<ReleaseState> };
	readonly drafts: DraftsWorld & { merge: (pull: Pull) => Promise<void> };
	readonly release: ReleaseWorld;
	// a pushed branch with a draft pull request on it
	readonly opened: (branch: string) => Promise<Pull>;
	// a pull request opened and merged
	readonly merged: (branch: string) => Promise<Pull>;
};

function releaseCase(
	name: string,
	check: (subject: Reading) => Promise<void>
): ContractCase<CodeHostHarness> {
	return {
		name,
		run: async (harness) => {
			const subject = await harness();
			try {
				const { codeHost, drafts, release } = subject;
				assert.ok(has(codeHost, 'releaseState'), 'the Code host has releaseState');
				assert.ok(
					drafts !== undefined && has(drafts, 'merge'),
					'the harness lets a person merge a pull request'
				);
				assert.ok(release !== undefined, 'the harness lets a person cut a release branch');
				const opened = async (branch: string) => {
					await codeHost.push((await subject.commit()).folder, branch);
					return codeHost.createDraft({
						title: branch,
						head: branch,
						base: subject.base,
						body: `Body of ${branch}`
					});
				};
				const merged = async (branch: string) => {
					const pull = await opened(branch);
					await drafts.merge(pull);
					return pull;
				};
				await check({ ...subject, codeHost, drafts, release, opened, merged });
			} finally {
				await subject.close?.();
			}
		}
	};
}

// The cases a Code host with the optional `releaseState` meets, run with a harness that gives `release`.
export const releaseStateContract: readonly ContractCase<CodeHostHarness>[] = [
	releaseCase(
		'says no release branch for a merged pull request when the repo has none',
		async ({ codeHost, merged }) => {
			const pull = await merged('factory/1-a');
			assert.equal(await codeHost.releaseState(pull), 'no release branch');
		}
	),

	releaseCase(
		'says in release for a merged pull request that a release branch was cut after, which holds its merge commit',
		async ({ codeHost, merged, release }) => {
			const pull = await merged('factory/1-a');
			await release.cut('release/1.0');
			assert.equal(await codeHost.releaseState(pull), 'in release');
		}
	),

	releaseCase(
		'says not yet for a merged pull request that a release branch was cut before',
		async ({ codeHost, merged, release }) => {
			await release.cut('release/1.0');
			const pull = await merged('factory/1-a');
			assert.equal(await codeHost.releaseState(pull), 'not yet');
		}
	),

	releaseCase(
		'says in release once a commit on the branch names the merge commit, as git cherry-pick -x writes it',
		async ({ codeHost, merged, release }) => {
			await release.cut('release/1.0');
			const pull = await merged('factory/1-a');
			assert.equal(await codeHost.releaseState(pull), 'not yet');
			await release.pick('release/1.0', pull, true);
			assert.equal(await codeHost.releaseState(pull), 'in release');
		}
	),

	releaseCase(
		'says not yet for a cherry-pick that names no commit, and for other commits on the branch',
		async ({ codeHost, merged, release }) => {
			await release.cut('release/1.0');
			const pull = await merged('factory/1-a');
			await release.pick('release/1.0', pull, false);
			await release.commit('release/1.0', 'Bump the version');
			assert.equal(await codeHost.releaseState(pull), 'not yet');
		}
	),

	releaseCase(
		'reads the newest release branch, its numbers sorted as numbers: release/2.10 after release/2.9',
		async ({ codeHost, merged, release }) => {
			await release.cut('release/2.10');
			const pull = await merged('factory/1-a');
			// release/2.9 is cut later and holds the pull request, but release/2.10 is the newest, and lacks it
			await release.cut('release/2.9');
			assert.equal(await codeHost.releaseState(pull), 'not yet');
			await release.pick('release/2.10', pull, true);
			assert.equal(await codeHost.releaseState(pull), 'in release');
		}
	),

	releaseCase(
		'says not yet for a pull request still open, even with a release branch',
		async ({ codeHost, opened, release }) => {
			await release.cut('release/1.0');
			const pull = await opened('factory/1-a');
			assert.equal(await codeHost.releaseState(pull), 'not yet');
		}
	),

	releaseCase(
		'reads the pull request it is given, not another',
		async ({ codeHost, merged, release }) => {
			const before = await merged('factory/1-a');
			await release.cut('release/1.0');
			const after = await merged('factory/2-b');
			assert.equal(await codeHost.releaseState(before), 'in release');
			assert.equal(await codeHost.releaseState(after), 'not yet');
		}
	)
];
