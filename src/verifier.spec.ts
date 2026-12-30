import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { baseTurns } from './base-turns.js';
import type { CheckResult } from './check.js';
import type { TestsConfig } from './config.js';
import { memoryWorktrees } from './fakes/worktree.js';
import { LeftLine } from './turns.js';
import {
	criteriaToVerify,
	namedChecks,
	NO_SPEC,
	planSpecs,
	stageFiles,
	verifierText,
	verifyRun,
	type StageFiles,
	type VerifierAnswer,
	type VerifierSeams,
	type VerifierWork
} from './verifier.js';

const UNIT: TestsConfig = { files: ['**/*.spec.ts'], run: 'unit {files}' };
const E2E: TestsConfig = { files: ['e2e/**'], run: 'e2e {files}' };

const CRITERIA = [
	{ ticket: '2', criterion: 'it escapes' },
	{ ticket: '2', criterion: 'it reads well' }
];

const answer = (over: Partial<VerifierAnswer> = {}): VerifierAnswer => ({
	specs: [{ ticket: '2', criterion: 'it escapes', file: 'v/a.spec.ts', content: 'test()' }],
	skipped: [{ ticket: '2', criterion: 'it reads well', reason: 'prose about wording' }],
	...over
});

describe('criteriaToVerify', () => {
	it("lists each acceptance criterion of each Ticket, in the Tickets' order", () => {
		const body = (items: string[]) =>
			`Do it.\n\n### Acceptance criteria\n\n${items.map((i) => `- [ ] ${i}`).join('\n')}`;
		expect(
			criteriaToVerify([
				{ ticket: '3', title: 'Three', body: body(['c']) },
				{ ticket: '2', title: 'Two', body: body(['a', 'b']) },
				{ ticket: '4', title: 'Four', body: 'No criteria here.' }
			])
		).toEqual([
			{ ticket: '3', criterion: 'c' },
			{ ticket: '2', criterion: 'a' },
			{ ticket: '2', criterion: 'b' }
		]);
	});
});

describe('namedChecks', () => {
	it('finds the test files a criterion names in backticks, the ones a test entry runs', () => {
		expect(
			namedChecks('`src/a.spec.ts` passes and `README.md` is updated, as does `./e2e/x.ts`', [
				UNIT,
				E2E
			])
		).toEqual(['src/a.spec.ts', 'e2e/x.ts']);
	});

	it('leaves out a path that leaves the worktree', () => {
		expect(namedChecks('`../a.spec.ts` and `/etc/a.spec.ts` pass', [UNIT])).toEqual([]);
	});
});

describe('planSpecs', () => {
	it('keeps a spec for the criterion it names and says why another has none', () => {
		expect(planSpecs(CRITERIA, answer(), [UNIT])).toEqual({
			specs: [{ ...CRITERIA[0], file: 'v/a.spec.ts', content: 'test()' }],
			skipped: [{ ...CRITERIA[1], reason: 'prose about wording' }]
		});
	});

	it('matches a criterion as the Ticket words it, whatever its spacing or checkbox', () => {
		const got = planSpecs(
			CRITERIA,
			answer({
				specs: [
					{ ticket: '2', criterion: '- [ ]  it   escapes', file: 'v/a.spec.ts', content: 'test()' }
				]
			}),
			[UNIT]
		);
		expect(got.specs.map((s) => s.file)).toEqual(['v/a.spec.ts']);
	});

	it('gives a criterion nobody answered no spec, with the reason that the Session wrote none', () => {
		expect(
			planSpecs(CRITERIA, answer({ specs: [], skipped: [] }), [UNIT]).skipped.map((s) => s.reason)
		).toEqual([NO_SPEC.unwritten, NO_SPEC.unwritten]);
	});

	it('refuses a spec at a path no test entry runs, one that leaves the worktree, one taken twice and an empty one', () => {
		const spec = (criterion: string, file: string, content = 'test()') => ({
			ticket: '2',
			criterion,
			file,
			content
		});
		const got = planSpecs(
			[...CRITERIA, { ticket: '2', criterion: 'third' }, { ticket: '2', criterion: 'fourth' }],
			{
				specs: [
					spec('it escapes', 'notes.md'),
					spec('it reads well', '../x.spec.ts'),
					spec('third', 'v/t.spec.ts'),
					spec('fourth', 'v/t.spec.ts')
				],
				skipped: []
			},
			[UNIT]
		);
		expect(got.specs.map((s) => s.file)).toEqual(['v/t.spec.ts']);
		expect(got.skipped.map((s) => s.reason)).toEqual([
			NO_SPEC.unusable,
			NO_SPEC.unusable,
			NO_SPEC.taken
		]);
		expect(
			planSpecs(CRITERIA.slice(0, 1), answer({ specs: [spec('it escapes', 'v/e.spec.ts', ' ')] }), [
				UNIT
			]).skipped
		).toEqual([{ ...CRITERIA[0], reason: NO_SPEC.empty }]);
	});

	it('uses the check a person wrote in the Ticket in place of a spec, with no text', () => {
		const got = planSpecs(
			[{ ticket: '2', criterion: '`src/a.spec.ts` passes' }],
			answer({ specs: [], skipped: [] }),
			[UNIT]
		);
		expect(got.specs).toEqual([
			{ ticket: '2', criterion: '`src/a.spec.ts` passes', file: 'src/a.spec.ts' }
		]);
	});

	it('refuses a spec at the path of a check a person wrote, even for an earlier criterion', () => {
		const got = planSpecs(
			[
				{ ticket: '2', criterion: 'it escapes' },
				{ ticket: '2', criterion: '`src/a.spec.ts` passes' }
			],
			answer({
				specs: [{ ticket: '2', criterion: 'it escapes', file: 'src/a.spec.ts', content: 'test()' }],
				skipped: []
			}),
			[UNIT]
		);
		expect(got.specs).toEqual([
			{ ticket: '2', criterion: '`src/a.spec.ts` passes', file: 'src/a.spec.ts' }
		]);
		expect(got.skipped).toEqual([{ ticket: '2', criterion: 'it escapes', reason: NO_SPEC.taken }]);
	});

	it('gives every criterion no spec when the Session gave no answer', () => {
		expect(planSpecs(CRITERIA, null, [UNIT]).skipped.map((s) => s.reason)).toEqual([
			NO_SPEC.noAnswer,
			NO_SPEC.noAnswer
		]);
	});
});

// The run over the in-memory worktrees: the commit each is opened at says the side a spec runs on.
describe('verifyRun', () => {
	const WORKTREES = '/w';
	const FEATURE = '/w/feature';
	const base = 'origin/main@0';
	const head = 'abc123';
	const green: CheckResult = { ok: true, tail: '' };
	const red = (file: string): CheckResult => ({
		ok: false,
		tail: `FAIL ${file}`,
		failing: [`${file} > works`]
	});

	function bench(runs: (side: 'base' | 'branch', files: readonly string[]) => CheckResult) {
		const trees = memoryWorktrees();
		const state: { side: 'base' | 'branch' } = { side: 'base' };
		const ran: { side: string; command: string }[] = [];
		const stage: StageFiles = (files) => {
			for (const [file, text] of files) trees.write('/stage', file, text);
			return Promise.resolve({ folder: '/stage', remove: () => Promise.resolve() });
		};
		const seams: VerifierSeams = {
			openBaseWorktree: (root, worktrees, commit, env) => {
				state.side = commit === base ? 'base' : 'branch';
				return trees.openBase(root, worktrees, commit, env);
			},
			runSetup: () => Promise.resolve(green),
			holds: (folder, file) => Promise.resolve(trees.has(folder, file)),
			runCheck: (command) => {
				ran.push({ side: state.side, command });
				const files = [...command.matchAll(/'([^']+)'/g)].map((m) => m[1] ?? '');
				return Promise.resolve(runs(state.side, files));
			},
			turns: baseTurns(),
			stage,
			say: () => undefined
		};
		return { trees, seams, ran };
	}

	const work = (
		plan: ReturnType<typeof planSpecs>,
		over: Partial<VerifierWork> = {}
	): VerifierWork => ({
		criteria: CRITERIA,
		plan,
		tests: [UNIT],
		from: FEATURE,
		base,
		head,
		root: '/r',
		worktrees: WORKTREES,
		gitEnv: {},
		runEnv: {},
		...over
	});

	const twoSpecs = planSpecs(
		CRITERIA,
		answer({
			specs: [
				{ ticket: '2', criterion: 'it escapes', file: 'v/a.spec.ts', content: 'a' },
				{ ticket: '2', criterion: 'it reads well', file: 'v/b.spec.ts', content: 'b' }
			],
			skipped: []
		}),
		[UNIT]
	);

	it('marks a spec red on the base and green on the branch met, and one red on the branch not met', async () => {
		const { seams, ran } = bench((side, files) =>
			// the first spec passes on the branch only; the second fails everywhere
			side === 'base' || files.includes('v/b.spec.ts')
				? red(files.includes('v/b.spec.ts') ? 'v/b.spec.ts' : 'v/a.spec.ts')
				: green
		);
		const got = await verifyRun(seams, work(twoSpecs));
		expect(got).toEqual([
			{ ticket: '2', criterion: 'it escapes', result: 'met', spec: 'v/a.spec.ts' },
			{
				ticket: '2',
				criterion: 'it reads well',
				result: 'not met',
				spec: 'v/b.spec.ts',
				reason: 'FAIL v/b.spec.ts'
			}
		]);
		expect(ran.map((r) => r.side)).toContain('base');
		expect(ran.map((r) => r.side)).toContain('branch');
	});

	it('ends on a stop while a command waits for a Turn, or while it waits for the base worktree', async () => {
		const { seams, ran } = bench(() => green);
		const left = { ...seams, runCheck: () => Promise.reject(new LeftLine()) };
		await expect(verifyRun(left, work(twoSpecs))).rejects.toThrow(LeftLine);

		const stop = new AbortController();
		void seams.turns.take(() => new Promise(() => undefined));
		const waiting = verifyRun({ ...seams, signal: stop.signal }, work(twoSpecs));
		stop.abort();
		await expect(waiting).rejects.toThrow(LeftLine);
		expect(ran).toEqual([]);
	});

	it('marks a spec green on both sides not verified, saying it shows nothing of the change', async () => {
		const { seams } = bench(() => green);
		const got = await verifyRun(seams, work(twoSpecs));
		expect(got.map((r) => r.result)).toEqual(['not verified', 'not verified']);
		expect(got[0]?.reason).toBe(
			'its spec passes on the base too, so it shows nothing of the change'
		);
	});

	it('shows a criterion with no spec as not verified, with the Session’s reason, and runs nothing for it', async () => {
		const { seams, ran } = bench(() => green);
		const got = await verifyRun(seams, work(planSpecs(CRITERIA, answer(), [UNIT])));
		expect(got[1]).toEqual({
			ticket: '2',
			criterion: 'it reads well',
			result: 'not verified',
			reason: 'prose about wording'
		});
		// the one spec runs on each side, never the skipped criterion
		expect(ran.map((r) => r.command)).toEqual(["unit 'v/a.spec.ts'", "unit 'v/a.spec.ts'"]);
	});

	it('runs nothing and opens no worktree when no criterion has a spec', async () => {
		const { seams, ran } = bench(() => green);
		const got = await verifyRun(seams, work(planSpecs(CRITERIA, null, [UNIT])));
		expect(got.map((r) => r.result)).toEqual(['not verified', 'not verified']);
		expect(ran).toEqual([]);
	});

	it('runs the file a person named from the Feature’s worktree, and calls it not verified when the branch lacks it', async () => {
		const { trees, seams } = bench((side) => (side === 'base' ? red('src/a.spec.ts') : green));
		const plan = planSpecs([{ ticket: '2', criterion: '`src/a.spec.ts` passes' }], null, [UNIT]);
		const criteria = [{ ticket: '2', criterion: '`src/a.spec.ts` passes' }];
		// the Feature's worktree holds it: red on the base, green on the branch
		trees.write(FEATURE, 'src/a.spec.ts', 'test()');
		expect((await verifyRun(seams, work(plan, { criteria }))).map((r) => r.result)).toEqual([
			'met'
		]);
		// a worktree without it has nothing to run
		const empty = bench(() => green);
		const [missing] = await verifyRun(empty.seams, work(plan, { criteria }));
		expect(missing).toMatchObject({
			result: 'not verified',
			reason: 'the check the Ticket names is not on the branch'
		});
	});

	it('calls every spec not verified when the base command could not run at all', async () => {
		const { seams } = bench(() => ({ ok: false, tail: 'sh: unit: not found', broken: true }));
		const got = await verifyRun(seams, work(twoSpecs));
		expect(got.map((r) => r.result)).toEqual(['not verified', 'not verified']);
	});

	it('names the side a spec could not run on: the branch, when only the branch’s command is broken', async () => {
		const { seams } = bench((side, files) =>
			side === 'base'
				? red(files[0] ?? '')
				: { ok: false, tail: 'sh: unit: not found', broken: true }
		);
		const got = await verifyRun(seams, work(twoSpecs));
		expect(got.map((r) => r.reason)).toEqual([
			'its command could not run on the branch',
			'its command could not run on the branch'
		]);
	});

	it('names the side setup failed on, and keeps a base that could not run from reading as the branch', async () => {
		const setupOn = async (failing: 'base' | 'branch') => {
			const { trees, seams } = bench((side) => (side === 'base' ? red('v/a.spec.ts') : green));
			const side: { now: 'base' | 'branch' } = { now: 'base' };
			const got = await verifyRun(
				{
					...seams,
					openBaseWorktree: (root, worktrees, commit, env) => {
						side.now = commit === base ? 'base' : 'branch';
						// the branch's head moves the setup's inputs, so setup runs again there
						if (side.now === 'branch') trees.moveSetupInputs(`${WORKTREES}/.base`);
						return seams.openBaseWorktree(root, worktrees, commit, env);
					},
					runSetup: () =>
						Promise.resolve(side.now === failing ? { ok: false, tail: 'npm ci: failed' } : green)
				},
				work(twoSpecs, { setupCommand: 'npm ci' })
			);
			return got.map((r) => r.reason);
		};
		expect(await setupOn('branch')).toEqual([
			'setup failed on the branch',
			'setup failed on the branch'
		]);
		expect(await setupOn('base')).toEqual(['setup failed on the base', 'setup failed on the base']);
	});

	it('keeps a written spec off the path of a test the repo already holds, so it never copies over that test', async () => {
		const { trees, seams, ran } = bench((side) => (side === 'base' ? red('src/a.spec.ts') : green));
		const criteria = [{ ticket: '2', criterion: 'it escapes' }];
		const plan = planSpecs(
			criteria,
			answer({
				specs: [{ ticket: '2', criterion: 'it escapes', file: 'src/a.spec.ts', content: 'spec' }],
				skipped: []
			}),
			[UNIT]
		);
		// the Feature's worktree already holds a real test at that path
		trees.write(FEATURE, 'src/a.spec.ts', 'the real test');
		const got = await verifyRun(seams, work(plan, { criteria }));
		expect(ran).toEqual([]);
		expect(got.map((r) => r.result)).toEqual(['not verified']);
	});

	it('does not call a spec that failed to load not met, as no test of it ran', async () => {
		// red on both sides, naming each file as Vitest does a file that failed to load (a bad import)
		const { seams } = bench((_side, files) => ({
			ok: false,
			tail: files.map((f) => `FAIL ${f} [ ${f} ]`).join('\n'),
			failing: files.map((f) => `${f} [ ${f} ]`)
		}));
		const got = await verifyRun(seams, work(twoSpecs));
		expect(got.map((r) => r.result)).toEqual(['not verified', 'not verified']);
	});

	it('puts the base worktree back as its commit has it after the run', async () => {
		const { trees, seams } = bench(() => green);
		const got = await verifyRun(seams, work(twoSpecs));
		expect(got).toHaveLength(2);
		expect(trees.left(`${WORKTREES}/.base`)).toEqual([]);
	});
});

describe('stageFiles', () => {
	it('writes each spec at its path in a folder of its own, and removes the folder', async () => {
		const staged = await stageFiles(
			new Map([
				['v/deep/a.spec.ts', 'test("a")'],
				['b.spec.ts', 'test("b")']
			])
		);
		expect(await readFile(join(staged.folder, 'v/deep/a.spec.ts'), 'utf8')).toBe('test("a")');
		expect(await readFile(join(staged.folder, 'b.spec.ts'), 'utf8')).toBe('test("b")');
		await staged.remove();
		expect(existsSync(staged.folder)).toBe(false);
	});
});

describe('verifierText', () => {
	it('names the spec and its result, with a reason cut to one line', () => {
		expect(
			verifierText({
				ticket: '2',
				criterion: 'c',
				result: 'not met',
				spec: 'v/a.spec.ts',
				reason: 'FAIL v/a.spec.ts\nAssertionError: no'
			})
		).toBe('spec `v/a.spec.ts`: not met, FAIL v/a.spec.ts');
		expect(verifierText({ ticket: '2', criterion: 'c', result: 'met', spec: 'v/a.spec.ts' })).toBe(
			'spec `v/a.spec.ts`: met'
		);
		expect(
			verifierText({ ticket: '2', criterion: 'c', result: 'not verified', reason: 'prose' })
		).toBe('no spec: not verified, prose');
	});
});
