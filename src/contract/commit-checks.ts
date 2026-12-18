// The commitChecks contract (docs/custom-adapters.md): run over a Code host that has the optional `commitChecks`.
import assert from 'node:assert/strict';
import type { CodeHost, CommitCheckState } from '../code-host.js';
import { has, type ContractCase } from './case.js';
import type { CodeHostHarness, CodeHostSubject } from './code-host.js';

type Reading = Omit<CodeHostSubject, 'codeHost' | 'drafts'> & {
	readonly codeHost: CodeHost & { commitChecks: (commit: string) => Promise<CommitCheckState> };
	// the Code host's own runs: its checks on a commit reach a state
	readonly checked: (commit: string, state: CommitCheckState) => Promise<void>;
	// a commit pushed to a branch of the host, which no check has run on
	readonly pushed: (branch: string) => Promise<string>;
};

function commitChecksCase(
	name: string,
	check: (subject: Reading) => Promise<void>
): ContractCase<CodeHostHarness> {
	return {
		name,
		run: async (harness) => {
			const subject = await harness();
			try {
				const { codeHost, drafts } = subject;
				assert.ok(has(codeHost, 'commitChecks'), 'the Code host has commitChecks');
				const world = drafts?.commitChecks;
				assert.ok(world !== undefined, "the harness's drafts world sets the checks on a commit");
				const pushed = async (branch: string) => {
					const made = await subject.commit();
					await codeHost.push(made.folder, branch);
					return made.commit;
				};
				await check({
					...subject,
					codeHost,
					checked: world,
					pushed
				});
			} finally {
				await subject.close?.();
			}
		}
	};
}

// The cases a Code host with the optional `commitChecks` meets.
export const commitChecksContract: readonly ContractCase<CodeHostHarness>[] = [
	commitChecksCase('says none for a commit no check has run on', async ({ codeHost, pushed }) => {
		const commit = await pushed('factory/1-a');
		assert.equal(await codeHost.commitChecks(commit), 'none');
	}),

	commitChecksCase(
		'says passed for a commit whose checks all finished green',
		async ({ codeHost, pushed, checked }) => {
			const commit = await pushed('factory/1-a');
			await checked(commit, 'passed');
			assert.equal(await codeHost.commitChecks(commit), 'passed');
		}
	),

	commitChecksCase(
		'says failed for a commit with a check that finished red',
		async ({ codeHost, pushed, checked }) => {
			const commit = await pushed('factory/1-a');
			await checked(commit, 'failed');
			assert.equal(await codeHost.commitChecks(commit), 'failed');
		}
	),

	commitChecksCase(
		'says pending for a commit whose checks have not all finished',
		async ({ codeHost, pushed, checked }) => {
			const commit = await pushed('factory/1-a');
			await checked(commit, 'pending');
			assert.equal(await codeHost.commitChecks(commit), 'pending');
		}
	),

	commitChecksCase(
		'reads the commit it is given, not another',
		async ({ codeHost, pushed, checked }) => {
			const red = await pushed('factory/1-a');
			const green = await pushed('factory/2-b');
			await checked(red, 'failed');
			await checked(green, 'passed');
			assert.equal(await codeHost.commitChecks(red), 'failed');
			assert.equal(await codeHost.commitChecks(green), 'passed');
		}
	),

	commitChecksCase(
		'follows the commit as its checks go on, and when they are run again',
		async ({ codeHost, pushed, checked }) => {
			const commit = await pushed('factory/1-a');
			await checked(commit, 'pending');
			assert.equal(await codeHost.commitChecks(commit), 'pending');
			await checked(commit, 'failed');
			assert.equal(await codeHost.commitChecks(commit), 'failed');
			await checked(commit, 'passed');
			assert.equal(await codeHost.commitChecks(commit), 'passed');
		}
	)
];
