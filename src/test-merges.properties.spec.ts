import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import { testMerges } from './test-merges.js';

const env = {
	...process.env,
	GIT_CONFIG_GLOBAL: '/dev/null',
	GIT_CONFIG_NOSYSTEM: '1',
	GIT_AUTHOR_NAME: 'Test',
	GIT_AUTHOR_EMAIL: 'test@example.com',
	GIT_COMMITTER_NAME: 'Test',
	GIT_COMMITTER_EMAIL: 'test@example.com'
};

// one file name, with what git would quote or a shell would read
const name = fc
	.string({
		unit: fc.constantFrom('a', 'b', ' ', '"', "'", '\\', '\n', '\t', 'å', '-', '*', ':', '~'),
		minLength: 1,
		maxLength: 8
	})
	.map((s) => `${s}.t`);
const names = fc.uniqueArray(name, { minLength: 1, maxLength: 5 });

describe('testMerges over real git', () => {
	it('gives every file it conflicts or clashes in by the name it was written with', async () => {
		await holds(
			fc.property(names, names, async (clashing, conflicting) => {
				const folder = mkdtempSync(join(tmpdir(), 'nightjar-test-merges-property-'));
				const author = join(folder, 'author');
				const sh = (cwd: string, ...args: string[]) =>
					execFileSync('git', args, { cwd, env, stdio: 'pipe' });
				try {
					const origin = join(folder, 'origin.git');
					sh(folder, 'init', '-q', '--bare', '-b', 'main', origin);
					sh(folder, 'clone', '-q', origin, author);
					const commit = (files: readonly string[], body: string) => {
						for (const file of files) writeFileSync(join(author, file), `${body}\n`);
						sh(author, 'add', '-A');
						sh(author, 'commit', '-q', '--allow-empty', '-m', body);
					};
					const push = (branch: string, files: readonly string[]) => {
						sh(author, 'checkout', '-q', '-B', branch, 'main');
						commit(files, branch);
						sh(author, 'push', '-q', 'origin', branch);
						sh(author, 'checkout', '-q', 'main');
					};
					commit([], 'start');
					sh(author, 'push', '-q', 'origin', 'main');
					// the prefix keeps these names apart from the clashing ones, which never start with it
					const onBase = conflicting.map((f) => `base-${f}`);
					push('one', [...clashing, ...onBase]);
					push('two', clashing);
					commit(onBase, 'base');
					sh(author, 'push', '-q', 'origin', 'main');
					const root = join(folder, 'app');
					sh(folder, 'clone', '-q', origin, root);

					const got = await testMerges(
						root,
						'main',
						[
							{ number: 2, branch: 'two' },
							{ number: 1, branch: 'one' }
						],
						env
					);

					if (got.kind === 'fault') throw new Error(got.reason);
					expect(got.pulls.map((p) => p.conflicts)).toEqual([[...onBase].sort(), []]);
					expect(got.clashes).toEqual([{ pulls: [1, 2], files: [...clashing].sort() }]);
				} finally {
					rmSync(folder, { recursive: true, force: true });
				}
			}),
			100,
			6
		);
	}, 300_000);
});
