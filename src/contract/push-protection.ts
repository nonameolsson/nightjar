// The pushProtection contract (docs/custom-adapters.md): run over a Code host that has the optional `pushProtection`.
import assert from 'node:assert/strict';
import type { CodeHost, PushProtection } from '../code-host.js';
import { has, type ContractCase } from './case.js';
import type { CodeHostHarness, CodeHostSubject } from './code-host.js';

type Reading = Omit<CodeHostSubject, 'codeHost' | 'drafts'> & {
	readonly codeHost: CodeHost & { pushProtection: () => Promise<PushProtection> };
	// the repo's push protection reaches `state`, as the Code host's settings would show it
	readonly set: (state: PushProtection) => Promise<void>;
};

function pushProtectionCase(
	name: string,
	check: (subject: Reading) => Promise<void>
): ContractCase<CodeHostHarness> {
	return {
		name,
		run: async (harness) => {
			const subject = await harness();
			try {
				const { codeHost, drafts } = subject;
				assert.ok(has(codeHost, 'pushProtection'), 'the Code host has pushProtection');
				const world = drafts?.pushProtection;
				assert.ok(world !== undefined, "the harness's drafts world sets the push protection");
				await check({ ...subject, codeHost, set: world });
			} finally {
				await subject.close?.();
			}
		}
	};
}

// The cases a Code host with the optional `pushProtection` meets.
export const pushProtectionContract: readonly ContractCase<CodeHostHarness>[] = [
	pushProtectionCase(
		'says yes for a repo whose push protection is on',
		async ({ codeHost, set }) => {
			await set('yes');
			assert.equal(await codeHost.pushProtection(), 'yes');
		}
	),

	pushProtectionCase(
		'says no for a repo whose push protection is off',
		async ({ codeHost, set }) => {
			await set('no');
			assert.equal(await codeHost.pushProtection(), 'no');
		}
	),

	pushProtectionCase(
		'says unknown for a repo whose settings the Code host does not show it',
		async ({ codeHost, set }) => {
			await set('unknown');
			assert.equal(await codeHost.pushProtection(), 'unknown');
		}
	),

	pushProtectionCase(
		'follows the setting as it is turned on and off',
		async ({ codeHost, set }) => {
			await set('no');
			assert.equal(await codeHost.pushProtection(), 'no');
			await set('yes');
			assert.equal(await codeHost.pushProtection(), 'yes');
			await set('no');
			assert.equal(await codeHost.pushProtection(), 'no');
		}
	)
];
