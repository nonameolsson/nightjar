import { describe, expect, it } from 'vitest';
import { isCheckFile, isTestFile, unaskedChanges, unaskedSection } from './touched-tests.js';

describe('a test file', () => {
	it.each([
		'src/build.spec.ts',
		'web/a.test.jsx',
		'pkg/a_test.go',
		'app/test_views.py',
		'src/__tests__/a.ts',
		'tests/helpers.py',
		'spec/models/user.rb'
	])('is %s', (path) => {
		expect(isTestFile(path)).toBe(true);
	});

	it.each(['src/build.ts', 'docs/testing.md', 'src/contest.ts', 'tests.md', 'src/latest/a.ts'])(
		'is not %s',
		(path) => {
			expect(isTestFile(path)).toBe(false);
		}
	);
});

describe('a file the check reads', () => {
	it.each([
		'package.json',
		'web/package.json',
		'tsconfig.json',
		'tsconfig.build.json',
		'vitest.config.ts',
		'eslint.config.js',
		'.eslintrc.cjs',
		'.prettierrc',
		'pyproject.toml',
		'.golangci.yml',
		'Makefile'
	])('is %s', (path) => {
		expect(isCheckFile(path)).toBe(true);
	});

	it.each(['package-lock.json', 'src/config.ts', 'README.md'])('is not %s', (path) => {
		expect(isCheckFile(path)).toBe(false);
	});
});

describe('the changes no Ticket asked for', () => {
	it('flags an edited test and any changed check file, sorted, and nothing else', () => {
		expect(
			unaskedChanges(
				['src/a.ts', 'src/a.spec.ts', 'src/new.spec.ts', 'vitest.config.ts', 'package.json'],
				['src/a.ts', 'src/a.spec.ts', 'package.json'],
				['Make it faster.']
			)
		).toEqual([
			{ file: 'package.json', kind: 'check' },
			{ file: 'src/a.spec.ts', kind: 'test' },
			{ file: 'vitest.config.ts', kind: 'check' }
		]);
	});

	it('leaves out a file a Ticket names by its path or by its name alone', () => {
		const edited = ['src/a.spec.ts', 'src/b.spec.ts', 'src/c.spec.ts'];
		expect(
			unaskedChanges(edited, edited, ['Fix `src/a.spec.ts`.', 'Then b.spec.ts, as before.'])
		).toEqual([{ file: 'src/c.spec.ts', kind: 'test' }]);
	});

	it('does not take a longer name for the file', () => {
		expect(unaskedChanges(['src/a.spec.ts'], ['src/a.spec.ts'], ['See data.spec.ts.'])).toEqual([
			{ file: 'src/a.spec.ts', kind: 'test' }
		]);
	});

	it('writes no section when there is nothing to flag', () => {
		expect(unaskedSection([])).toBeNull();
		expect(unaskedSection([{ file: 'src/a.spec.ts', kind: 'test' }])).toContain(
			'- `src/a.spec.ts` (a test)'
		);
	});
});
