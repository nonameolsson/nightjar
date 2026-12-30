import { describe, expect, it } from 'vitest';
import { baseTurns } from './base-turns.js';
import type { CheckResult } from './check.js';
import type { TestsConfig } from './config.js';
import type { LogbookEntry } from './logbook.js';
import {
	commandFor,
	keptTests,
	NOT_RUN,
	proofReport,
	proofRun,
	proofSection,
	proofsOf,
	provenFiles,
	roundResults,
	testsToProve,
	unprovenSection,
	verdictsOf,
	withCriteria,
	withReasons,
	type ProofResult,
	type ProofSeams
} from './proof.js';
import { LeftLine } from './turns.js';
import { GitFailure, type BaseWorktree } from './worktree.js';

const UNIT: TestsConfig = {
	files: ['**/*.spec.ts'],
	run: 'unit {files}',
	support: ['fixtures/**']
};
const E2E: TestsConfig = { files: ['e2e/**'], run: 'e2e {files}' };

describe('keptTests', () => {
	const criteria = ['one module exports escapeHtml', 'the old copy is gone'];

	it('keeps a covered file with a criterion of the Ticket, naming the criterion as the Ticket words it', () => {
		expect(
			keptTests(
				[
					{ file: ' ./src/a.spec.ts ', criterion: '- [ ] one module   exports escapeHtml' },
					{ file: 'e2e/b.spec.ts', criterion: 'the old copy is gone' }
				],
				['src/a.spec.ts', 'e2e/b.spec.ts'],
				criteria
			)
		).toEqual([
			{ file: 'src/a.spec.ts', criterion: 'one module exports escapeHtml' },
			{ file: 'e2e/b.spec.ts', criterion: 'the old copy is gone' }
		]);
	});

	it('drops a file the Proof run did not cover and a criterion that is not the Ticket’s', () => {
		expect(
			keptTests(
				[
					{ file: 'src/other.spec.ts', criterion: 'one module exports escapeHtml' },
					{ file: 'src/a.spec.ts', criterion: 'it is fast' }
				],
				['src/a.spec.ts'],
				criteria
			)
		).toEqual([]);
	});

	it('keeps the first entry for a file named twice', () => {
		expect(
			keptTests(
				[
					{ file: 'src/a.spec.ts', criterion: 'nope' },
					{ file: 'src/a.spec.ts', criterion: 'the old copy is gone' },
					{ file: 'src/a.spec.ts', criterion: 'one module exports escapeHtml' }
				],
				['src/a.spec.ts'],
				criteria
			)
		).toEqual([{ file: 'src/a.spec.ts', criterion: 'the old copy is gone' }]);
	});
});

describe('proofsOf', () => {
	const at = '2026-01-01T00:00:00.000Z';
	const proof = (ticket: string, files: Extract<LogbookEntry, { kind: 'proof' }>['files']) =>
		({
			kind: 'proof',
			feature: '1',
			at,
			ticket,
			base: 'abc',
			proven: 0,
			notProven: 0,
			notRun: 0,
			files
		}) satisfies LogbookEntry;

	it("takes an earlier run's last Proof run for a built Ticket this run did not prove, in the order built", () => {
		const entries: LogbookEntry[] = [
			proof('3', [{ file: 'b.spec.ts', verdict: 'not proven' }]),
			proof('3', [{ file: 'b.spec.ts', verdict: 'not run', reason: 'setup failed on the base' }]),
			proof('2', [{ file: 'a.spec.ts', verdict: 'proven' }]),
			{ kind: 'ticketStarted', feature: '1', at, ticket: '2' }
		];
		const current: ProofResult[] = [{ ticket: '4', file: 'c.spec.ts', verdict: 'proven' }];
		expect(proofsOf(current, entries, ['2', '3', '4'])).toEqual([
			{ ticket: '2', file: 'a.spec.ts', verdict: 'proven' },
			{ ticket: '3', file: 'b.spec.ts', verdict: 'not run', reason: 'setup failed on the base' },
			{ ticket: '4', file: 'c.spec.ts', verdict: 'proven' }
		]);
	});

	it("keeps this run's results for a Ticket it proved, and leaves out a Ticket the branch no longer holds", () => {
		const entries = [
			proof('2', [{ file: 'a.spec.ts', verdict: 'not proven' }]),
			proof('5', [{ file: 'z.spec.ts', verdict: 'proven' }])
		];
		const current: ProofResult[] = [{ ticket: '2', file: 'a.spec.ts', verdict: 'proven' }];
		expect(proofsOf(current, entries, ['2'])).toEqual(current);
		expect(proofsOf([], [], ['2'])).toEqual([]);
	});

	it("replaces a file's result with a Review round's and lets every other stand, the Ticket's own Proof run read before or in this run", () => {
		const entries: LogbookEntry[] = [
			proof('2', [
				{ file: 'a.spec.ts', verdict: 'not proven' },
				{ file: 'b.spec.ts', verdict: 'proven' }
			]),
			{ ...proof('2', [{ file: 'a.spec.ts', verdict: 'proven' }]), round: 1 }
		];
		const merged = [
			{ ticket: '2', file: 'a.spec.ts', verdict: 'proven', round: 1 },
			{ ticket: '2', file: 'b.spec.ts', verdict: 'proven' }
		];
		expect(proofsOf([], entries, ['2'])).toEqual(merged);

		const current: ProofResult[] = [
			{ ticket: '2', file: 'b.spec.ts', verdict: 'not run', round: 2 }
		];
		expect(proofsOf(current, entries, ['2'])).toEqual([
			merged[0],
			{ ...current[0], before: 'proven' }
		]);
	});

	it('keeps the verdict that stood before the rounds that did not run a file, and none for a file that had none', () => {
		const round = (n: number, file: string, verdict: ProofResult['verdict']) => ({
			...proof('2', [{ file, verdict }]),
			round: n
		});
		const entries = [
			proof('2', [{ file: 'a.spec.ts', verdict: 'not proven' }]),
			round(1, 'a.spec.ts', 'not run'),
			round(2, 'a.spec.ts', 'not run'),
			round(1, 'new.spec.ts', 'not run'),
			round(2, 'new.spec.ts', 'not run')
		];
		expect(proofsOf([], entries, ['2'])).toEqual([
			{ ticket: '2', file: 'a.spec.ts', verdict: 'not run', round: 2, before: 'not proven' },
			{ ticket: '2', file: 'new.spec.ts', verdict: 'not run', round: 2 }
		]);
	});

	it('keeps a round’s file that no Ticket is named for under the Feature, until a Ticket is', () => {
		const unnamed = { ...proof('1', [{ file: 'n.spec.ts', verdict: 'not proven' }]), round: 1 };
		expect(proofsOf([], [unnamed], ['2'], '1')).toEqual([
			{ ticket: '1', file: 'n.spec.ts', verdict: 'not proven', round: 1 }
		]);
		const named = { ...proof('2', [{ file: 'n.spec.ts', verdict: 'proven' }]), round: 2 };
		expect(proofsOf([], [unnamed, named], ['2'], '1')).toEqual([
			{ ticket: '2', file: 'n.spec.ts', verdict: 'proven', round: 2 }
		]);
	});
});

describe('roundResults', () => {
	const ran = (file: string): ProofResult => ({ ticket: '1', file, verdict: 'proven' });

	it('puts each file under every Ticket that has it or is named for it, else under the Feature', () => {
		expect(
			roundResults(
				[ran('a.spec.ts'), ran('n.spec.ts')],
				[{ ticket: '2', file: 'a.spec.ts', verdict: 'not proven' }],
				[{ ticket: '3', file: 'a.spec.ts', criterion: 'it works' }],
				2,
				'1'
			)
		).toEqual([
			{ ticket: '2', file: 'a.spec.ts', verdict: 'proven', round: 2 },
			{ ticket: '3', file: 'a.spec.ts', verdict: 'proven', round: 2 },
			{ ticket: '1', file: 'n.spec.ts', verdict: 'proven', round: 2 }
		]);
	});
});

describe('withCriteria', () => {
	const result = (ticket: string, file: string): ProofResult => ({
		ticket,
		file,
		verdict: 'proven'
	});

	it('puts each criterion the trailers name once beside that Ticket’s file alone', () => {
		expect(
			withCriteria(
				[result('2', 'a.spec.ts'), result('3', 'a.spec.ts'), result('3', 'b.spec.ts')],
				[
					{ ticket: '2', file: 'a.spec.ts', criterion: 'one' },
					{ ticket: '2', file: 'a.spec.ts', criterion: 'two' },
					{ ticket: '2', file: 'a.spec.ts', criterion: 'one' },
					{ ticket: '9', file: 'b.spec.ts', criterion: 'another Ticket’s' }
				]
			)
		).toEqual([
			{ ...result('2', 'a.spec.ts'), criteria: ['one', 'two'] },
			result('3', 'a.spec.ts'),
			result('3', 'b.spec.ts')
		]);
	});
});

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

	it('does not prove a file that did not load: its name in the failing list names no test in it', () => {
		expect(
			verdictsOf(
				'2',
				['src/a.spec.ts', 'src/b.spec.ts'],
				red(['src/a.spec.ts [ src/a.spec.ts ]', '|unit| src/b.spec.ts [ src/b.spec.ts ]'])
			)
		).toEqual([
			{ ticket: '2', file: 'src/a.spec.ts', verdict: 'not run', reason: NOT_RUN.unnamed },
			{ ticket: '2', file: 'src/b.spec.ts', verdict: 'not run', reason: NOT_RUN.unnamed }
		]);
		expect(
			verdictsOf(
				'2',
				['src/a.spec.ts'],
				red(['src/a.spec.ts [ src/a.spec.ts ]', 'src/a.spec.ts > a > fails'])
			)
		).toEqual([{ ticket: '2', file: 'src/a.spec.ts', verdict: 'proven' }]);
	});

	it('reads a repo’s own loadFailure pattern in place of Vitest’s', () => {
		const own = '^(\\S+) failed to load$';
		const failing = ['src/a.spec.ts failed to load', 'src/b.spec.ts > b > fails'];
		expect(verdictsOf('2', ['src/a.spec.ts', 'src/b.spec.ts'], red(failing), own)).toEqual([
			{ ticket: '2', file: 'src/a.spec.ts', verdict: 'not run', reason: NOT_RUN.unnamed },
			{ ticket: '2', file: 'src/b.spec.ts', verdict: 'proven' }
		]);
		// with the default pattern, that name is a test in the file
		expect(verdictsOf('2', ['src/a.spec.ts'], red(failing))).toEqual([
			{ ticket: '2', file: 'src/a.spec.ts', verdict: 'proven' }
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
		expect(got).toEqual({
			results: [
				{ ticket: '2', file: 'src/a.spec.ts', verdict: 'not run', reason: NOT_RUN.worktree }
			],
			commands: []
		});
	});

	it('gives each command it ran with its files and its report, a green one too', async () => {
		const tree: BaseWorktree = {
			at: { folder: '/w/.base' },
			setupStatus: () => Promise.resolve('done'),
			markSetUp: () => Promise.resolve(),
			copyIn: (_from, files) => Promise.resolve([...files]),
			putBack: () => Promise.resolve()
		};
		const got = await proofRun(
			seams({
				openBaseWorktree: () => Promise.resolve(tree),
				runCheck: () => Promise.resolve({ ok: true, tail: 'The output:\n1 passed' })
			}),
			work
		);
		expect(got.commands).toEqual([
			{ command: "unit 'src/a.spec.ts'", files: ['src/a.spec.ts'], report: 'The output:\n1 passed' }
		]);
	});

	it('runs no file again alone when the shared command could not run at all', async () => {
		const tree: BaseWorktree = {
			at: { folder: '/w/.base' },
			setupStatus: () => Promise.resolve('done'),
			markSetUp: () => Promise.resolve(),
			copyIn: (_from, files) => Promise.resolve([...files]),
			putBack: () => Promise.resolve()
		};
		const ran: string[] = [];
		const got = await proofRun(
			seams({
				openBaseWorktree: () => Promise.resolve(tree),
				runCheck: (command) => {
					ran.push(command);
					return Promise.resolve({ ok: false, tail: 'sh: unit: not found', broken: true });
				}
			}),
			{ ...work, changed: ['src/a.ts', 'src/a.spec.ts', 'src/b.spec.ts'] }
		);
		expect(ran).toEqual(["unit 'src/a.spec.ts' 'src/b.spec.ts'"]);
		expect(got.results.map((r) => r.reason)).toEqual([NOT_RUN.broken, NOT_RUN.broken]);
	});

	it('ends on a stop while a command waits for a Turn, with the base worktree put back, and on one while it waits for that worktree', async () => {
		const inBase = baseTurns();
		let putBack = 0;
		const tree: BaseWorktree = {
			at: { folder: '/w/.base' },
			setupStatus: () => Promise.resolve('done'),
			markSetUp: () => Promise.resolve(),
			copyIn: (_from, files) => Promise.resolve([...files]),
			putBack: () => Promise.resolve(void (putBack += 1))
		};
		// a command that waits for a Turn until its work is stopped
		const left = seams({
			turns: inBase,
			openBaseWorktree: () => Promise.resolve(tree),
			runCheck: () => Promise.reject(new LeftLine())
		});
		await expect(proofRun(left, work)).rejects.toThrow(LeftLine);
		expect(putBack).toBe(1);

		const stop = new AbortController();
		void inBase.take(() => new Promise(() => undefined));
		const waiting = proofRun(seams({ turns: inBase, signal: stop.signal }), work);
		stop.abort();
		await expect(waiting).rejects.toThrow(LeftLine);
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
		// a fault never stops the build: the file is not run, and the worktree is still put back
		expect(await running).toEqual({
			results: [{ ticket: '2', file: 'src/a.spec.ts', verdict: 'not run', reason: NOT_RUN.fault }],
			commands: []
		});
		expect(order).toEqual(['earlier use ends', 'copied', 'put back']);
	});
});

describe('proofReport', () => {
	it('holds the report of each command that ran a file not proven, and no other', () => {
		const report = proofReport(
			[
				{ command: "unit 'a.spec.ts'", files: ['a.spec.ts'], report: 'Failing tests (1)' },
				{ command: "e2e 'b.e2e.ts'", files: ['b.e2e.ts'], report: 'The output:\n1 passed' }
			],
			['b.e2e.ts']
		);
		expect(report).toBe("## `e2e 'b.e2e.ts'` on the base\n\nThe output:\n1 passed");
	});
});

describe('withReasons', () => {
	it('puts the reason beside a file still not proven, and leaves a file proven or not run alone', () => {
		const results: ProofResult[] = [
			{ ticket: '2', file: 'a.spec.ts', verdict: 'not proven' },
			{ ticket: '2', file: 'b.spec.ts', verdict: 'proven' },
			{ ticket: '2', file: 'c.spec.ts', verdict: 'not run', reason: NOT_RUN.unnamed }
		];
		const reasons = new Map([
			['a.spec.ts', 'The base already escapes quotes.'],
			['b.spec.ts', 'unused'],
			['c.spec.ts', 'unused']
		]);
		expect(withReasons(results, reasons)).toEqual([
			{
				ticket: '2',
				file: 'a.spec.ts',
				verdict: 'not proven',
				reason: 'The base already escapes quotes.'
			},
			{ ticket: '2', file: 'b.spec.ts', verdict: 'proven' },
			{ ticket: '2', file: 'c.spec.ts', verdict: 'not run', reason: NOT_RUN.unnamed }
		]);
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
			{ ticket: '2', file: 'a.spec.ts', verdict: 'proven', criteria: ['It escapes quotes'] },
			{ ticket: '2', file: 'b.spec.ts', verdict: 'not run', reason: NOT_RUN.setup },
			{ ticket: '3', file: 'c.spec.ts', verdict: 'not proven', reason: 'It only renames.' }
		];
		const section = proofSection(results, ref, titleOf);
		expect(section).toContain('/docs/proof/)');
		expect(section?.startsWith('## Proof\n\n')).toBe(true);
		expect(section).toContain(
			[
				'#2 Share the function',
				'',
				'- `a.spec.ts`: proven (shows: It escapes quotes)',
				'- `b.spec.ts`: not run: setup failed on the base',
				'',
				'#3',
				'',
				'- `c.spec.ts`: not proven: It only renames.'
			].join('\n')
		);
	});

	it('leaves a file not proven with no reason to the section a person sees, which holds nothing else', () => {
		const bare: ProofResult = {
			ticket: '2',
			file: 'a.spec.ts',
			verdict: 'not proven',
			criteria: ['It escapes quotes']
		};
		const reasoned: ProofResult = { ...bare, file: 'b.spec.ts', reason: 'It only renames.' };
		const seen = unprovenSection([bare, reasoned], ref, titleOf);
		expect(seen).toMatch(/^## Tests not proven\n\n/);
		expect(seen).toContain(
			'#2 Share the function\n\n- `a.spec.ts`: not proven (shows: It escapes quotes)'
		);
		expect(seen).not.toContain('b.spec.ts');
		expect(proofSection([bare, reasoned], ref, titleOf)).not.toContain('a.spec.ts');
		expect(proofSection([bare], ref, titleOf)).toBeNull();
		expect(unprovenSection([reasoned], ref, titleOf)).toBeNull();
	});

	it('counts a file two Tickets changed once', () => {
		const file = { file: 'a.spec.ts', verdict: 'proven' } as const;
		expect(
			provenFiles([
				{ ...file, ticket: '2' },
				{ ...file, ticket: '3' },
				{ ticket: '3', file: 'b.spec.ts', verdict: 'not run' }
			])
		).toEqual({ files: 2, proven: 1 });
	});
});
