import { describe, expect, it } from 'vitest';
import { baseTurns } from './base-turns.js';
import type { CheckResult } from './check.js';
import type { TestsConfig } from './config.js';
import {
	commandFor,
	NOT_RUN,
	proofRun,
	proofSection,
	testsToProve,
	verdictsOf,
	type ProofResult,
	type ProofSeams
} from './proof.js';
import { GitFailure, type BaseWorktree } from './worktree.js';

const UNIT: TestsConfig = {
	files: ['**/*.spec.ts'],
	run: 'unit {files}',
	support: ['fixtures/**']
};
const E2E: TestsConfig = { files: ['e2e/**'], run: 'e2e {files}' };

describe('testsToProve', () => {
	it('gives each test file to the first entry that matches it, at any depth, the root too', () => {
		const changed = ['a.spec.ts', 'e2e/flow.spec.ts', 'src/deep/b.spec.ts', 'src/b.ts'];
		expect(testsToProve(changed, [E2E, UNIT])).toEqual([
			{ entry: E2E, files: ['e2e/flow.spec.ts'] },
			{ entry: UNIT, files: ['a.spec.ts', 'src/deep/b.spec.ts'] }
		]);
	});

	it('gives nothing to prove when no test file changed, or only test and support files did', () => {
		expect(testsToProve(['src/b.ts'], [UNIT])).toEqual([]);
		expect(testsToProve(['src/b.spec.ts', 'fixtures/one.json'], [UNIT, E2E])).toEqual([]);
	});
});

describe('commandFor', () => {
	it('puts each file in place of {files}, quoted for the shell', () => {
		expect(
			commandFor('npx vitest run {files} --reporter dot', ['a b.spec.ts', "it's.spec.ts"])
		).toBe(`npx vitest run 'a b.spec.ts' 'it'\\''s.spec.ts' --reporter dot`);
	});
});

describe('verdictsOf', () => {
	const red = (failing: string[]): CheckResult => ({ ok: false, tail: '', failing });
	it('reads a red run by the failing tests the gate named in each file', () => {
		expect(
			verdictsOf('2', ['src/a.spec.ts', 'src/b.spec.ts'], red(['src/a.spec.ts > a > works']))
		).toEqual([
			{ ticket: '2', file: 'src/a.spec.ts', verdict: 'proven' },
			{ ticket: '2', file: 'src/b.spec.ts', verdict: 'not run', reason: NOT_RUN.unnamed }
		]);
	});

	it('calls every file not proven on a green run, and not run on one that could not start', () => {
		expect(verdictsOf('2', ['a.spec.ts'], { ok: true, tail: '' })).toEqual([
			{ ticket: '2', file: 'a.spec.ts', verdict: 'not proven' }
		]);
		expect(verdictsOf('2', ['a.spec.ts'], { ok: false, tail: '', broken: true })).toEqual([
			{ ticket: '2', file: 'a.spec.ts', verdict: 'not run', reason: NOT_RUN.broken }
		]);
	});
});

describe('proofRun', () => {
	const work = {
		ticket: '2',
		tests: [UNIT],
		changed: ['src/a.ts', 'src/a.spec.ts'],
		featureFiles: ['src/a.ts', 'src/a.spec.ts'],
		from: '/w/feature',
		commit: 'abc',
		root: '/r',
		worktrees: '/w',
		gitEnv: {},
		runEnv: {}
	};
	const seams = (over: Partial<ProofSeams>): ProofSeams => ({
		openBaseWorktree: () => Promise.reject(new Error('unused')),
		runSetup: () => Promise.resolve({ ok: true, tail: '' }),
		runCheck: () => Promise.resolve({ ok: true, tail: '' }),
		turns: baseTurns(),
		say: () => undefined,
		...over
	});

	it('calls every file not run when the base worktree cannot open', async () => {
		const got = await proofRun(
			seams({ openBaseWorktree: () => Promise.reject(new GitFailure('no git')) }),
			work
		);
		expect(got).toEqual([
			{ ticket: '2', file: 'src/a.spec.ts', verdict: 'not run', reason: NOT_RUN.worktree }
		]);
	});

	it('puts the base worktree back when a command throws, and waits for the turn before it', async () => {
		const order: string[] = [];
		const turns = baseTurns();
		let release = (): void => undefined;
		const held = new Promise<void>((done) => {
			release = done;
		});
		const before = turns.take(async () => {
			await held;
			order.push('earlier use ends');
		});
		const tree: BaseWorktree = {
			at: { folder: '/w/.base' },
			setupStatus: () => Promise.resolve('done'),
			markSetUp: () => Promise.resolve(),
			copyIn: (_from, files) => {
				order.push('copied');
				return Promise.resolve([...files]);
			},
			putBack: () => {
				order.push('put back');
				return Promise.resolve();
			}
		};
		const running = proofRun(
			seams({
				turns,
				openBaseWorktree: () => Promise.resolve(tree),
				runCheck: () => Promise.reject(new Error('boom'))
			}),
			work
		);
		release();
		await before;
		await expect(running).rejects.toThrow('boom');
		expect(order).toEqual(['earlier use ends', 'copied', 'put back']);
	});
});

describe('proofSection', () => {
	const ref = (id: string) => `#${id}`;
	const titleOf = (id: string) => (id === '2' ? 'Share the function' : undefined);

	it('is absent when no file ran', () => {
		expect(proofSection([], ref, titleOf)).toBeNull();
	});

	it('lists each Ticket with its files and verdicts, the reason and the criterion where it has them', () => {
		const results: ProofResult[] = [
			{ ticket: '2', file: 'a.spec.ts', verdict: 'proven', criterion: 'It escapes quotes' },
			{ ticket: '2', file: 'b.spec.ts', verdict: 'not run', reason: NOT_RUN.setup },
			{ ticket: '3', file: 'c.spec.ts', verdict: 'not proven' }
		];
		const section = proofSection(results, ref, titleOf) ?? '';
		expect(section.startsWith('## Proof\n\n')).toBe(true);
		expect(section).toContain(
			[
				'#2 Share the function',
				'',
				'- `a.spec.ts`: proven (shows: It escapes quotes)',
				'- `b.spec.ts`: not run: setup failed on the base',
				'',
				'#3',
				'',
				'- `c.spec.ts`: not proven'
			].join('\n')
		);
	});
});
