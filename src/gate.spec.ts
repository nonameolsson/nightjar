import { describe, expect, it } from 'vitest';
import {
	gateReport,
	OUTPUT_CHARS,
	outputEndOf,
	pullChecksGate,
	sandboxBlockedIn,
	testFile,
	type Gate
} from './gate.js';

const ESC = '\u001b';
const red = (text: string) => `${ESC}[31m${ESC}[1m${text}${ESC}[22m${ESC}[39m`;

// a stage's whole log, far longer than the tail the check prints
const LOG = [
	` ${red('FAIL')}  src/a.spec.ts > a > opens the dialog`,
	...Array.from({ length: 200 }, (_, i) => `  noise line ${String(i)}`),
	` ${red('FAIL')}  src/b.spec.ts > b > splits the items`,
	` ${red('FAIL')}  src/c.spec.ts > c > walks with j`,
	` ${red('FAIL')}  src/a.spec.ts > a > opens the dialog`
].join('\n');

// a check that prints one line per stage, then the red stage's own tail
const OUTPUT = [
	`types  ${red('green')}  3s`,
	`unit   ${red('red')}  15s`,
	'--- unit (last 150 lines; all of it in .cache/unit.log)',
	'budget: 6.1s of 5.0s  src/slow.spec.ts',
	...Array.from({ length: 80 }, (_, i) => `  tail line ${String(i)}`),
	'---',
	'check: red in 18s'
].join('\n');

const STAGED: Gate = {
	stages: { red: '^(\\S+)\\s+red\\b', log: '.cache/{stage}.log' },
	ignore: '^budget: '
};
const logs: Record<string, string> = { '.cache/unit.log': LOG };
const read = (path: string) => logs[path] ?? null;

// Vitest's own output for a run with two failing tests, as `vitest run` prints it
const vitest = (o: { duration?: string; start?: string } = {}) =>
	[
		'',
		' RUN  v3.2.4 /work/app',
		'',
		` ${red('❯')} src/a.spec.ts (3 tests | 1 failed) 12ms`,
		`   ${red('×')} a > adds 5ms`,
		` ✓ src/c.spec.ts (4 tests) 3ms`,
		` ${red('❯')} src/b.spec.ts (1 test | 1 failed) 4ms`,
		'',
		red('⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯'),
		'',
		` ${red('FAIL')}  src/a.spec.ts > a > adds`,
		'AssertionError: expected 3 to be 4 // Object.is equality',
		'',
		'- Expected',
		'+ Received',
		'',
		'- 4',
		'+ 3',
		'',
		' ❯ src/a.spec.ts:5:15',
		'      3| describe("a", () => {',
		'      4|   it("adds", () => {',
		'      5|     expect(add(1, 2)).toBe(4);',
		'       |               ^',
		'',
		'⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯',
		'',
		` ${red('FAIL')}  src/b.spec.ts > b > reads the file`,
		"Error: ENOENT: no such file or directory, open 'data.json'",
		' ❯ readData src/b.ts:9:11',
		' ❯ src/b.spec.ts:4:5',
		'',
		'⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/2]⎯',
		'',
		' Test Files  2 failed | 1 passed (3)',
		'      Tests  2 failed | 6 passed (8)',
		`   Start at  ${o.start ?? '09:12:33'}`,
		`   Duration  ${o.duration ?? '1.23s'} (transform 80ms, setup 0ms, collect 120ms, tests 19ms)`
	].join('\n');

// an output of `n` numbered lines, each about 100 characters
const long = (n: number) =>
	Array.from({ length: n }, (_, i) => `line ${String(i + 1)} ${'x'.repeat(90)}`).join('\n');

describe('gateReport', () => {
	it('names the red stage, and every failing test once from the stage log, before the output', () => {
		const { report } = gateReport(OUTPUT, STAGED, read);
		expect(report).toContain('Red: unit');
		expect(report).not.toContain('Red: types');
		expect(report).toContain(
			[
				'Failing tests (3):',
				'- src/a.spec.ts > a > opens the dialog',
				'- src/b.spec.ts > b > splits the items',
				'- src/c.spec.ts > c > walks with j'
			].join('\n')
		);
		expect(report.indexOf('Failing tests')).toBeLessThan(report.indexOf('check: red in 18s'));
	});

	it('carries no colour codes, and no line the ignore pattern matches', () => {
		const { report, excerpt } = gateReport(OUTPUT, STAGED, read);
		for (const text of [report, excerpt]) {
			expect(text).not.toContain(ESC);
			expect(text).not.toMatch(/^budget:/m);
		}
	});

	it('keeps the whole output while it fits the budget, and says nothing was cut', () => {
		expect(gateReport('one\ntwo\n', undefined, () => null).report).toBe('The output:\none\ntwo');
		const { report } = gateReport(OUTPUT, STAGED, read);
		expect(report).toContain('The output:\ntypes  green  3s');
		expect(report).toContain('tail line 0\n');
		expect(report).toContain('check: red in 18s');
	});

	it('with or without a gate, keeps the head and the tail of a long output within the budget, and says how many lines were cut from the middle', () => {
		const gates: readonly (Gate | undefined)[] = [undefined, {}];
		for (const gate of gates) {
			const { report } = gateReport(long(1000), gate, () => null);
			const cut = /The output, (\d+) of its 1000 lines cut from the middle:/.exec(report);
			expect(cut).not.toBeNull();
			const lines = Number(cut?.[1]);
			expect(report).toContain(`… ${String(lines)} lines cut here …`);
			expect(report).toMatch(/:\nline 1 x+\nline 2 x/);
			expect(report).toMatch(/line 1000 x+$/);
			expect(report).not.toContain('line 500 ');
			// about the budget: neither far over it nor far under it
			expect(report.length).toBeLessThanOrEqual(OUTPUT_CHARS + 200);
			expect(report.length).toBeGreaterThan(OUTPUT_CHARS - 500);
			// the head and the tail are about even
			const head = report.split('… ')[0] ?? '';
			expect(head.length).toBeGreaterThan(OUTPUT_CHARS / 2 - 500);
		}
	});

	it("gives each failing test of Vitest's output its error block, with no gate configured", () => {
		const { report } = gateReport(vitest(), {}, () => null);
		expect(report).toContain(
			'Failing tests (2):\n- src/a.spec.ts > a > adds\n- src/b.spec.ts > b > reads the file'
		);
		expect(report).toContain(
			[
				'Errors of the failing tests:',
				'',
				' FAIL  src/a.spec.ts > a > adds',
				'AssertionError: expected 3 to be 4 // Object.is equality',
				'',
				'- Expected',
				'+ Received',
				'',
				'- 4',
				'+ 3',
				'',
				' ❯ src/a.spec.ts:5:15'
			].join('\n')
		);
		expect(report).toContain(
			[
				' FAIL  src/b.spec.ts > b > reads the file',
				"Error: ENOENT: no such file or directory, open 'data.json'",
				' ❯ readData src/b.ts:9:11',
				' ❯ src/b.spec.ts:4:5',
				'',
				'The output:'
			].join('\n')
		);
		// a block ends at Vitest's rule, which it leaves out
		expect(report.split('The output:')[0]).not.toContain('⎯');
	});

	it('cuts a long error block, and gives a test its block once, from the run that has one', () => {
		const output = [
			' FAIL  src/a.spec.ts > a',
			' FAIL  src/a.spec.ts > a',
			'Error: big',
			...Array.from({ length: 100 }, (_, i) => `  at frame ${String(i)}`),
			'⎯⎯⎯⎯[1/1]⎯'
		].join('\n');
		const { report } = gateReport(output, {}, () => null);
		const blocks = report.split('The output')[0] ?? '';
		expect(blocks.match(/ FAIL {2}src\/a\.spec\.ts > a/g)).toHaveLength(1);
		expect(blocks).toContain('Error: big\n  at frame 0');
		// the test's line, the message and 38 frames make its 40 lines
		expect(blocks).toContain('  at frame 37\n… 62 more lines of it in the output');
		expect(blocks).not.toContain('at frame 38');
	});

	it('gives the error blocks from a red stage log, and from a failingTest pattern the repo configures', () => {
		const tap = 'not ok 1 - parses\n  ---\n  message: bad token\n  ...\nok 2 - prints';
		const { report } = gateReport(tap, { failingTest: '^not ok \\d+ - (.+)$' }, () => null);
		expect(report).toContain('Failing tests (1):\n- parses');
		expect(report).toContain('not ok 1 - parses\n  ---\n  message: bad token');
		const staged = gateReport(OUTPUT, STAGED, read).report;
		expect(staged).toContain(' FAIL  src/a.spec.ts > a > opens the dialog\n  noise line 0');
	});

	it('adds no code excerpt for an error that names a file, line and column', () => {
		const output = "src/a.ts:3:7 - error TS2339: Property 'click' does not exist";
		expect(gateReport(output, {}, () => null).report).toBe(`The output:\n${output}`);
	});

	it('names the file the whole output was written to, when it was', () => {
		const saved = '.factory/check/output.log';
		expect(gateReport(long(1000), {}, () => null, saved).report).toContain(
			`The whole output, without colour codes, is in \`${saved}\``
		);
		expect(gateReport(long(1000), {}, () => null).report).not.toContain('whole output');
	});

	it('finds failing tests in the whole output by default, with no stages configured', () => {
		const output = [
			' FAIL  src/a.spec.ts > one',
			...Array.from({ length: 100 }, (_, i) => `line ${String(i)}`),
			' FAIL  src/b.spec.ts > two',
			' FAIL  src/a.spec.ts > one',
			'done'
		].join('\n');
		const { report } = gateReport(output, {}, () => null);
		expect(report).toContain('Failing tests (2):\n- src/a.spec.ts > one\n- src/b.spec.ts > two');
		expect(report).not.toContain('Red:');
	});

	it('names no stage when none is red, and drops ignored lines from a stage log too', () => {
		const logs: Record<string, string> = {
			'unit.log': ' FAIL  a > kept\n FAIL  budget: dropped\n'
		};
		const gate = { stages: { red: '^(\\S+)\\s+red\\b', log: '{stage}.log' }, ignore: 'budget' };
		expect(gateReport('types  green\n', gate, () => null).report).not.toContain('Red:');
		const { report } = gateReport('unit  red\n', gate, (path) => logs[path] ?? null);
		expect(report).toContain('- a > kept');
		expect(report).not.toContain('dropped');
	});

	it('names a red stage it has no test names for, and keeps the output', () => {
		const output = 'types  red  3s\nunit   green  2s\nsrc/a.ts:3:1 Error: no\ncheck: red in 5s';
		const { report } = gateReport(output, STAGED, () => null);
		expect(report).toContain('Red: types');
		expect(report).not.toContain('Failing tests');
		expect(report).toContain('src/a.ts:3:1 Error: no');
	});

	it('hands back the failing tests it names, once each, in order, for the flake re-run', () => {
		const output = [
			' FAIL  src/a.spec.ts > one',
			' FAIL  src/b.spec.ts > two',
			' FAIL  src/a.spec.ts > one'
		];
		expect(gateReport(output.join('\n'), {}, () => null).failing).toEqual([
			'src/a.spec.ts > one',
			'src/b.spec.ts > two'
		]);
		expect(gateReport('build failed\n', {}, () => null).failing).toEqual([]);
		expect(gateReport(' FAIL  src/a.spec.ts > one', undefined, () => null).failing).toEqual([]);
	});

	it('keeps a time that is part of a test’s name, as Vitest’s FAIL lines hold no run time', () => {
		const output = ' FAIL  src/a.spec.ts > waits 5ms\n FAIL  src/a.spec.ts > waits 10ms';
		expect(gateReport(output, {}, () => null).failing).toEqual([
			'src/a.spec.ts > waits 5ms',
			'src/a.spec.ts > waits 10ms'
		]);
	});

	it.each(['12ms', '3.4s', '(12 ms)', '(0.00s)', '[0.12ms]'])(
		'drops the run time %s that a configured pattern takes in at the end of a name',
		(took) => {
			const gate = { failingTest: '^not ok (.+)$' };
			const { failing } = gateReport(`not ok waits 5s for a.ts ${took}`, gate, () => null);
			expect(failing).toEqual(['waits 5s for a.ts']);
		}
	);

	it('reads no failing test without a gate, as for the setup command', () => {
		const { report } = gateReport(' FAIL  setup > step', undefined, () => null);
		expect(report).toBe('The output:\n FAIL  setup > step');
	});

	it('lists the failing tests the sandbox cannot run: a port it refuses, a browser it cannot start', () => {
		const output = [
			' FAIL  e2e/a.spec.ts > opens the page',
			'Error: listen EPERM: operation not permitted 127.0.0.1:4000',
			' FAIL  e2e/b.spec.ts > draws the chart',
			"browserType.launch: Executable doesn't exist at /home/u/.cache/ms-playwright/chromium",
			' FAIL  src/c.spec.ts > adds',
			'AssertionError: expected 1 to be 2',
			''
		].join('\n');
		const { report } = gateReport(output, {}, () => null);
		expect(sandboxBlockedIn(report)).toEqual([
			'e2e/a.spec.ts > opens the page',
			'e2e/b.spec.ts > draws the chart'
		]);
	});

	it('lists no test the sandbox cannot run when no error says so', () => {
		const { report } = gateReport(
			' FAIL  src/c.spec.ts > adds\nExpected 1 to be 2\n',
			{},
			() => null
		);
		expect(sandboxBlockedIn(report)).toEqual([]);
		expect(report).not.toContain('sandbox cannot run');
	});
});

describe('gateReport cut', () => {
	it('says whether the report cut the output from the middle', () => {
		const long = Array.from({ length: 5000 }, (_, i) => `line ${String(i)}`).join('\n');
		expect(gateReport(long, {}, () => null).cut).toBe(true);
		expect(gateReport('short', {}, () => null).cut).toBe(false);
	});
});

describe('testFile', () => {
	it("gives the file a failing test's name starts with", () => {
		expect(testFile('src/a.spec.ts > one > works')).toBe('src/a.spec.ts');
		expect(testFile('src/a.spec.ts')).toBe('src/a.spec.ts');
		expect(testFile('./e2e/b.spec.js > draws')).toBe('e2e/b.spec.js');
	});

	it('skips a Vitest project name before the file', () => {
		expect(testFile('|unit| src/a.spec.ts > one')).toBe('src/a.spec.ts');
	});

	it('gives none for a name that names no file, or a dot only after the first >', () => {
		expect(testFile('works > one')).toBeUndefined();
		expect(testFile('adds > v1.2 works')).toBeUndefined();
		expect(testFile('')).toBeUndefined();
	});
});

describe("gateReport's excerpt, for a person on the draft", () => {
	it('names the red stage, the failing tests and the files their failing lines name, then the end of the output', () => {
		const { excerpt } = gateReport(vitest(), { stages: { red: '^(\\S+)\\s+red\\b' } }, () => null);
		expect(excerpt).toContain(
			'Failing tests (2):\n- src/a.spec.ts > a > adds\n- src/b.spec.ts > b > reads the file'
		);
		expect(excerpt).toContain('Files: src/a.spec.ts, src/b.spec.ts, src/b.ts');
		expect(excerpt).toMatch(/End of the output:\n[\s\S]*Duration {2}1\.23s/);
		// no error block: the fix round has those
		expect(excerpt).not.toContain('Errors of the failing tests');
		const staged = gateReport(OUTPUT, STAGED, read).excerpt;
		expect(staged).toMatch(/^Red: unit[^\n]*\n\nFailing tests \(3\):/);
		expect(staged).toContain('Files: src/a.spec.ts, src/b.spec.ts, src/c.spec.ts');
	});

	it('stays short however long the output and however many tests fail', () => {
		const output = [
			...Array.from({ length: 300 }, (_, i) => ` FAIL  src/t${String(i)}.spec.ts > works`),
			long(2000)
		].join('\n');
		const { excerpt, report } = gateReport(output, {}, () => null);
		expect(excerpt.split('\n').length).toBeLessThan(70);
		expect(excerpt).toContain('- and 290 more');
		expect(excerpt).toContain(', and 290 more');
		expect(excerpt).toContain('line 2000 ');
		expect(report).toContain('- and 200 more');
	});

	it('names the files of type errors, and none in node_modules or outside the worktree', () => {
		const output = [
			'src/a.ts(3,7): error TS2339: Property click does not exist',
			'src/b.ts:4:1 - error TS2304: Cannot find name x',
			'  at node_modules/vite/dist/x.js:1:2 error',
			'  at /usr/lib/node/x.js:1:2 error',
			'src/c.ts:9:1 is fine'
		].join('\n');
		expect(gateReport(output, {}, () => null).excerpt).toContain('Files: src/a.ts, src/b.ts\n');
	});
});

describe('outputEndOf', () => {
	it('gives the end of the output an excerpt quotes, without its failing tests and files', () => {
		const { excerpt } = gateReport(vitest(), {}, () => null);
		const end = outputEndOf(excerpt);
		expect(end).toContain('Duration  1.23s');
		expect(end).not.toContain('Failing tests');
		expect(end).not.toContain('Files:');
		expect(end).not.toContain('End of the output');
	});

	it('gives back text that is no excerpt as it is', () => {
		expect(outputEndOf('lint: 1 problem')).toBe('lint: 1 problem');
	});
});

describe("gateReport's failure fingerprint", () => {
	const print = (output: string, gate: Gate | undefined = {}) =>
		gateReport(output, gate, () => null).fingerprint;

	it('is the same for two outputs that differ only in timings and durations', () => {
		expect(print(vitest({ duration: '1.23s', start: '09:12:33' }))).toBe(
			print(vitest({ duration: '987ms', start: '14:01:02' }))
		);
		const untested = (s: string) =>
			`compiling\nbuild took ${s}\n2026-11-04T06:53:39.123Z done\nexit 1`;
		expect(print(untested('3.2s'), undefined)).toBe(print(untested('12 seconds'), undefined));
		expect(print(untested('3.2s'), undefined)).not.toBe(print('compiling\nexit 2', undefined));
	});

	it('is the set of failing tests when any are named, in any order', () => {
		const one = ' FAIL  a > one\n FAIL  b > two';
		expect(print(one)).toBe(print(' FAIL  b > two\nother noise\n FAIL  a > one'));
		expect(print(one)).not.toBe(print(' FAIL  a > one'));
		expect(print(' FAIL  a > waits 5s')).not.toBe(print(' FAIL  a > waits 10s'));
	});

	it('is the red stages when no test is named, and the end of the output when neither is', () => {
		const gate = { stages: { red: '^(\\S+)\\s+red\\b' } };
		expect(print('types  red\nsrc/a.ts:1 one', gate)).toBe(
			print('types  red\nsrc/b.ts:9 two', gate)
		);
		expect(print('types  red', gate)).not.toBe(print('unit  red', gate));
		expect(print('src/a.ts:1 one')).not.toBe(print('src/b.ts:9 two'));
	});
});

describe('pullChecksGate', () => {
	it('gives each failed Pull check its job and step, its failing tests with their error blocks, and its log within the same budget', () => {
		const { report } = pullChecksGate([
			{ check: 'CI / test', job: 'test', step: 'Run npm test', logTail: vitest() },
			{ check: 'CI / big', job: 'big', step: 'Run it', logTail: long(1000) },
			{ check: 'sonar', job: '', step: '', logTail: 'Coverage is 40%' }
		]);
		expect(
			report.startsWith(
				'Red: CI / test, CI / big, sonar\n\n## CI / test: job test, step Run npm test'
			)
		).toBe(true);
		expect(report).toContain('Failing tests (2):\n- src/a.spec.ts > a > adds');
		expect(report).toContain(
			'Errors of the failing tests:\n\n FAIL  src/a.spec.ts > a > adds\nAssertionError'
		);
		expect(report).toMatch(
			/## CI \/ big: job big, step Run it\n\nThe log, \d+ of its 1000 lines cut from the middle:/
		);
		expect(report).toContain('line 1000 ');
		expect(report).toContain('## sonar\n\nThe log:\nCoverage is 40%');
		expect(report).not.toContain(ESC);
	});

	it('names each saved log in the section of its check, and lists the files of the logs it cut', () => {
		const { report, whole } = pullChecksGate(
			[
				{ check: 'CI / big', job: 'big', step: 'Run it', logTail: long(1000) },
				{ check: 'CI / small', job: 'small', step: 'Run it', logTail: 'one line' },
				{ check: 'CI / huge', job: 'huge', step: 'Run it', logTail: long(2000) },
				{ check: 'sonar', job: '', step: '', logTail: 'Coverage is 40%' }
			],
			['.factory/check/pull/1.log', '.factory/check/pull/2.log', '.factory/check/pull/3.log']
		);
		const section = (name: string) => report.split('\n\n## ').find((s) => s.startsWith(name)) ?? '';
		expect(section('CI / big')).toContain(
			'is in `.factory/check/pull/1.log`: grep it for what is cut'
		);
		expect(section('CI / small')).toContain('`.factory/check/pull/2.log`');
		expect(section('CI / huge')).toContain('`.factory/check/pull/3.log`');
		expect(section('sonar')).not.toContain('grep it');
		// a log that fit the report is not offered to the reader; a check with no file never is
		expect(whole).toEqual(['.factory/check/pull/1.log', '.factory/check/pull/3.log']);
	});

	it('names no file where none was saved, as for a Code host that gives only a log tail', () => {
		const failed = [{ check: 'CI / big', job: 'big', step: 'Run it', logTail: long(1000) }];
		expect(pullChecksGate(failed)).toMatchObject({ whole: [] });
		expect(pullChecksGate(failed).report).not.toContain('grep it');
		expect(pullChecksGate(failed, [undefined])).toEqual(pullChecksGate(failed));
	});
});
