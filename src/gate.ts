// What a red check gives: the fix round's report (the red stages, every failing test once with its error block, then the output cut from the middle), a short excerpt of it for a person on the draft, and the failure's fingerprint, by which two red results are the same failure.
import type { FailedCheck } from './code-host.js';

export interface Gate {
	// a line naming a failing test; its first group is the name
	readonly failingTest?: string;
	// a line that says nothing about why the check is red, dropped from the output
	readonly ignore?: string;
	// a failing-test name that is a file failing to load, not a test failing; its first group is the file (read by the Proof run)
	readonly loadFailure?: string;
	readonly stages?: {
		// a line naming a red stage; its first group is the stage
		readonly red: string;
		// where the stage's whole log is, relative to the worktree, with {stage} for its name
		readonly log?: string;
	};
}

// matches a FAIL line such as ` FAIL  src/a.spec.ts > a > works`
const DEFAULT_FAILING_TEST = '^\\s*FAIL\\s+(.+?)\\s*$';

// Vitest's `x.spec.ts [ x.spec.ts ]`, also with a project: `|unit| x.spec.ts [ x.spec.ts ]`
export const DEFAULT_LOAD_FAILURE = '^(?:.*\\s)?(\\S+)\\s+\\[\\s*\\1\\s*\\]$';

// The most characters of a command's output a fix round's report holds, cut from the middle so its head and its tail both stay.
export const OUTPUT_CHARS = 30_000;

// A longer line is cut, so one line cannot take the whole budget.
const LINE_CHARS = 2_000;

// The most lines of one failing test's error block, its first line too: the message, the diff and the top of the stack.
const BLOCK_LINES = 40;

// The most characters the error blocks hold together; the rest are in the output.
const BLOCKS_CHARS = 15_000;

// The end of the output a person's excerpt shows, and a fingerprint holds when it names no test and no stage.
const TAIL = 40;

// The most failing tests a fix round's report lists.
const MOST_LISTED = 100;

// The most failing tests, and the most files, a person's excerpt names.
const MOST_NAMED = 10;

// Vitest ends each error block with a rule of these, such as `⎯⎯⎯⎯[1/2]⎯`.
const RULE = /^\s*\u23af{3,}/;

const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-?]*[ -/]*[@-~]`, 'g');

export const plain = (text: string): string => text.replace(ANSI, '');

// A path relative to the worktree, such as `src/a.ts`; never an absolute one.
const PATH = '(?<![\\w./@:-])((?:[\\w@-][\\w@.-]*/)*[\\w@-][\\w@.-]*\\.[A-Za-z][A-Za-z0-9]*)';

// A path with a line after it, as an error names its place: `src/a.ts:3:1`, `src/a.ts(3,1)`.
const LOCATED = new RegExp(`${PATH}(?=:\\d|\\(\\d)`, 'g');

// A line that says what failed, whose places name the files a person looks at.
const FAILING_LINE = /\berror\b|\bfail|[❯×✗]/i;

// What a red result says: the red stages, the failing tests, and each test's error block.
interface Found {
	readonly red: readonly string[];
	readonly failing: readonly string[];
	readonly blocks: ReadonlyMap<string, readonly string[]>;
}

// An error block: the failing test's line, then the lines up to the next failing test or Vitest's rule, and whether the rule ended it.
interface Block {
	readonly lines: readonly string[];
	readonly ruled: boolean;
}

// Each failing test in `lines` the pattern names, once each, in order, with the error block after its line; a block Vitest's rule ends is preferred to one it does not, as the run's own early FAIL lines carry none.
function failuresIn(
	lines: readonly string[],
	pattern: RegExp,
	into: Map<string, Block | null>,
	nameOf = (printed: string) => printed
) {
	lines.forEach((line, at) => {
		const printed = pattern.exec(line)?.[1];
		if (printed === undefined) return;
		const name = nameOf(printed);
		let end = at + 1;
		while (end < lines.length && !pattern.test(lines[end] ?? '') && !RULE.test(lines[end] ?? '')) {
			end += 1;
		}
		const body = trimBlank(lines.slice(at + 1, end));
		const block =
			body.length === 0 ? null : { lines: [line, ...body], ruled: RULE.test(lines[end] ?? '') };
		const had = into.get(name);
		if (
			had === undefined ||
			(had === null && block !== null) ||
			(had?.ruled === false && block?.ruled === true)
		) {
			into.set(name, block);
		}
	});
}

function trimBlank(lines: readonly string[]): string[] {
	let from = 0;
	let to = lines.length;
	while (from < to && (lines[from] ?? '').trim() === '') from += 1;
	while (to > from && (lines[to - 1] ?? '').trim() === '') to -= 1;
	return lines.slice(from, to);
}

// The first group of each line the pattern matches, once each, in order.
function firstGroups(lines: readonly string[], pattern: string): string[] {
	const found = new Set<string>();
	const re = new RegExp(pattern);
	for (const line of lines) {
		const name = re.exec(line)?.[1];
		if (name !== undefined) found.add(name);
	}
	return [...found];
}

const clip = (line: string) =>
	line.length > LINE_CHARS
		? `${line.slice(0, LINE_CHARS)} … (${String(line.length - LINE_CHARS)} more characters)`
		: line;

// The lines within `budget` characters: as many from the head as fit half of it, then as many from the tail as fit the rest, with a line between that says how many were cut.
export function middleCut(lines: readonly string[], budget: number): { text: string; cut: number } {
	const kept = lines.map(clip);
	const size = (line: string | undefined) => (line ?? '').length + 1;
	if (kept.reduce((n, line) => n + size(line), 0) <= budget)
		return { text: kept.join('\n'), cut: 0 };
	let used = 0;
	let head = 0;
	while (head < kept.length && used + size(kept[head]) <= budget / 2) {
		used += size(kept[head]);
		head += 1;
	}
	let tail = 0;
	while (tail < kept.length - head && used + size(kept[kept.length - 1 - tail]) <= budget) {
		used += size(kept[kept.length - 1 - tail]);
		tail += 1;
	}
	const cut = kept.length - head - tail;
	const marker = `… ${String(cut)} line${cut === 1 ? '' : 's'} cut here …`;
	return {
		text: [...kept.slice(0, head), marker, ...kept.slice(kept.length - tail)].join('\n'),
		cut
	};
}

// The output under `label`, cut from the middle to the budget, saying how many lines were cut.
function outputSection(label: string, lines: readonly string[]): { text: string; cut: boolean } {
	const { text, cut } = middleCut(lines, OUTPUT_CHARS);
	const said =
		cut === 0
			? label
			: `${label}, ${String(cut)} of its ${String(lines.length)} lines cut from the middle`;
	return { text: `${said}:\n${text}`, cut: cut > 0 };
}

// The names, one a line, the first `most` of them, saying how many more there are.
function listed(names: readonly string[], most: number): string {
	const more = names.length - most;
	const shown = names.slice(0, most).map((name) => `- ${name}`);
	return [...shown, ...(more > 0 ? [`- and ${String(more)} more`] : [])].join('\n');
}

const failingSection = (failing: readonly string[], most: number) =>
	`Failing tests (${String(failing.length)}):\n${listed(failing, most)}`;

// Each failing test's error block, at most BLOCK_LINES lines each and BLOCKS_CHARS together; null when no test has one.
function blocksSection(blocks: ReadonlyMap<string, readonly string[]>): string | null {
	const all = [...blocks.values()].map((lines) => {
		const over = lines.length - BLOCK_LINES;
		const kept = lines.slice(0, BLOCK_LINES).map(clip);
		return over > 0
			? [...kept, `… ${String(over)} more lines of it in the output`].join('\n')
			: kept.join('\n');
	});
	if (all.length === 0) return null;
	const shown: string[] = [];
	let used = 0;
	for (const block of all) {
		if (shown.length > 0 && used + block.length > BLOCKS_CHARS) break;
		shown.push(block);
		used += block.length + 2;
	}
	const more = all.length - shown.length;
	const rest = more > 0 ? `\n\n… and the blocks of ${String(more)} more tests, in the output` : '';
	return `Errors of the failing tests:\n\n${shown.join('\n\n')}${rest}`;
}

// The files a person looks at first: each failing test's file, then the places the failing lines and the error blocks name, never in node_modules.
function filesOf(lines: readonly string[], found: Found): string[] {
	const files = new Set<string>();
	for (const name of found.failing) {
		const first = /^\s*(\S+\.[A-Za-z]\w*)(?=\s|$)/.exec(name)?.[1];
		if (first !== undefined) files.add(first);
	}
	const failingLines = [
		...lines.filter((l) => FAILING_LINE.test(l)),
		...[...found.blocks.values()].flat()
	];
	for (const line of failingLines) {
		for (const m of line.matchAll(LOCATED)) if (m[1] !== undefined) files.add(m[1]);
	}
	return [...files].filter((f) => !f.split('/').includes('node_modules'));
}

// Clock times, dates and durations, which differ between two runs of the same failure.
const DATE = /\b\d{4}-\d\d-\d\d(?:[T ]\d\d:\d\d(?::\d\d)?(?:\.\d+)?Z?)?/g;
const CLOCK = /(?<![:\w.])\d{1,2}:\d\d(?::\d\d)?(?:\.\d+)?(?![:\d])/g;
const DURATION =
	/\b\d+(?:\.\d+)?\s?(?:ns|µs|us|ms|s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?)\b/gi;

// How long a test took, where a runner prints it after the name: `12ms`, `(0.00s)`, `[0.12ms]`.
const RUN_TIME = /\s+[([]?\d+(?:\.\d+)?\s?(?:ns|µs|us|ms|s|m)[)\]]?$/;

// A failing test's name without the run time a configured pattern took in at its end. A time anywhere else is part of the name, which tells two tests apart.
const withoutRunTime = (name: string) => name.replace(RUN_TIME, '');

// A line without its clock times, dates and durations, so two runs print it alike.
const untimed = (line: string) =>
	line.replace(DATE, '#').replace(CLOCK, '#').replace(DURATION, '#').replace(/\s+/g, ' ').trim();

// The failing tests, else the red stages, else the end of the output without its timings; sorted, so the order a run prints them in does not count.
function fingerprintOf(lines: readonly string[], found: Found): string {
	if (found.failing.length > 0) return `tests:\n${[...found.failing].sort().join('\n')}`;
	if (found.red.length > 0) return `stages:\n${[...found.red].sort().join('\n')}`;
	return `output:\n${lines.slice(-TAIL).map(untimed).join('\n')}`;
}

// The file a failing test's name starts with, as Vitest names it (` src/a.spec.ts > a > works`, or `|unit| src/a.spec.ts > a` with a project); undefined for a name that names no file.
export function testFile(name: string): string | undefined {
	const head = name.split('>')[0] ?? '';
	const file = head.split(/\s+/).find((word) => /^[^\s|]*[\w@-]\.[A-Za-z]\w*$/.test(word));
	return file?.replace(/^\.\//, '');
}

export interface GateReport {
	// the failing tests the report names, once each, in order
	readonly failing: readonly string[];
	// what a fix round gets: the red stages, the failing tests and their error blocks, where the whole output is, and the output cut from the middle
	readonly report: string;
	// whether the report cut the output from the middle: its lines did not all fit
	readonly cut: boolean;
	// what a person reads on the draft: the red stages, the failing tests and the files the failing lines name, and the end of the output
	readonly excerpt: string;
	// the failure as the stop rule and the flake re-run compare it: the failing tests if any are named, else the red stages, else the end of the output, without timings
	readonly fingerprint: string;
}

// `readLog` gives a stage log's text by its path in the worktree, or null when there is none; `saved` is where the whole output was written, relative to the worktree.
// Without a gate, as for the setup command, it reads no test and no stage; with one, the default FAIL pattern finds Vitest's failing tests where the gate names no pattern.
export function gateReport(
	output: string,
	gate: Gate | undefined,
	readLog: (path: string) => string | null,
	saved?: string
): GateReport {
	const ignore = gate?.ignore === undefined ? null : new RegExp(gate.ignore);
	const keep = (lines: string[]) => lines.filter((line) => ignore?.test(line) !== true);
	const lines = keep(plain(output).replaceAll('\r\n', '\n').trimEnd().split('\n'));
	const failures = new Map<string, Block | null>();
	let red: string[] = [];
	if (gate !== undefined) {
		const failingTest = new RegExp(gate.failingTest ?? DEFAULT_FAILING_TEST);
		red = gate.stages === undefined ? [] : firstGroups(lines, gate.stages.red);
		// Vitest's FAIL lines, which the default pattern reads, hold no run time
		const nameOf = gate.failingTest === undefined ? undefined : withoutRunTime;
		failuresIn(lines, failingTest, failures, nameOf);
		const logPath = gate.stages?.log;
		for (const stage of logPath === undefined ? [] : red) {
			const log = readLog((logPath ?? '').replaceAll('{stage}', stage));
			if (log !== null) {
				failuresIn(keep(plain(log).trimEnd().split('\n')), failingTest, failures, nameOf);
			}
		}
	}
	const found: Found = {
		red,
		failing: [...failures.keys()],
		blocks: new Map(
			[...failures].flatMap(([name, block]) => (block === null ? [] : [[name, block.lines]]))
		)
	};
	const full = report(lines, found, saved);
	return {
		failing: found.failing,
		report: full.text,
		cut: full.cut,
		excerpt: excerpt(lines, found),
		fingerprint: fingerprintOf(lines, found)
	};
}

// What an error says of a test the sandbox cannot run: a port it may not open (`listen EPERM`), or a browser it cannot start.
const SANDBOX_BLOCKED = [
	/\bEPERM\b[^\n]*\b(?:listen|bind)\b|\b(?:listen|bind)\b[^\n]*\bEPERM\b/i,
	/operation not permitted[^\n]*\b(?:listen|bind)\b|\b(?:listen|bind)\b[^\n]*operation not permitted/i,
	/browserType\.launch|Failed to launch (?:the )?(?:\w+ )?browser|Executable doesn't exist|Could not find (?:Chrome|Chromium|Firefox)|Failed to launch[^\n]*chrom/i
];

// The heading of the report's list of tests the sandbox cannot run, which `sandboxBlockedIn` reads back.
const BLOCKED_HEADING =
	"Tests the sandbox cannot run here (their errors are above, from Nightjar's own run):";

const blockedBy = (lines: readonly string[]) =>
	lines.some((line) => SANDBOX_BLOCKED.some((re) => re.test(line)));

// The failing tests whose error block shows the sandbox is why they cannot run.
const sandboxBlocked = (found: Found): string[] =>
	[...found.blocks].filter(([, lines]) => blockedBy(lines)).map(([name]) => name);

// The tests a report names as ones the sandbox cannot run, read from its list; none in a report with no such list.
export function sandboxBlockedIn(report: string): string[] {
	const lines = report.split('\n');
	const at = lines.indexOf(BLOCKED_HEADING);
	if (at === -1) return [];
	const names: string[] = [];
	for (const line of lines.slice(at + 1)) {
		if (!line.startsWith('- ')) break;
		if (!/^- and \d+ more$/.test(line)) names.push(line.slice(2));
	}
	return names;
}

function report(
	lines: readonly string[],
	found: Found,
	saved: string | undefined
): { text: string; cut: boolean } {
	const parts: string[] = [];
	if (found.red.length > 0) parts.push(`Red: ${found.red.join(', ')}`);
	if (found.failing.length > 0) parts.push(failingSection(found.failing, MOST_LISTED));
	const blocks = blocksSection(found.blocks);
	if (blocks !== null) parts.push(blocks);
	const blocked = sandboxBlocked(found);
	if (blocked.length > 0) parts.push(`${BLOCKED_HEADING}\n${listed(blocked, MOST_LISTED)}`);
	if (saved !== undefined) {
		parts.push(
			`The whole output, without colour codes, is in \`${saved}\`: grep it for what is cut here.`
		);
	}
	const output = outputSection('The output', lines);
	parts.push(output.text);
	return { text: parts.join('\n\n'), cut: output.cut };
}

// Short, for a person reading the draft at a glance (#442).
// The line an excerpt's end of the output starts under.
const END_OF_OUTPUT = 'End of the output';

function excerpt(lines: readonly string[], found: Found): string {
	const parts: string[] = [];
	if (found.red.length > 0) parts.push(`Red: ${found.red.join(', ')}`);
	if (found.failing.length > 0) parts.push(failingSection(found.failing, MOST_NAMED));
	const files = filesOf(lines, found);
	if (files.length > 0) {
		const more = files.length - MOST_NAMED;
		parts.push(
			`Files: ${files.slice(0, MOST_NAMED).join(', ')}${more > 0 ? `, and ${String(more)} more` : ''}`
		);
	}
	const cut = lines.length > TAIL ? ` (last ${String(TAIL)} lines)` : '';
	parts.push(`${END_OF_OUTPUT}${cut}:\n${lines.slice(-TAIL).map(clip).join('\n')}`);
	return parts.join('\n\n');
}

// What an excerpt quotes of the output after its red stages, failing tests and files, for a place that names those itself; the whole text when it is no excerpt of a gate report.
export function outputEndOf(excerpt: string): string {
	const at = excerpt.lastIndexOf(`\n\n${END_OF_OUTPUT}`);
	const from = at >= 0 ? at + 2 : excerpt.startsWith(END_OF_OUTPUT) ? 0 : -1;
	if (from < 0) return excerpt;
	const line = excerpt.indexOf('\n', from);
	return line < 0 ? '' : excerpt.slice(line + 1);
}

// Where a Pull check failed, such as `job test, step Run npm test`; empty when the Code host names neither.
export function failedAt(f: FailedCheck): string {
	return [f.job === '' ? null : `job ${f.job}`, f.step === '' ? null : `step ${f.step}`]
		.filter((w) => w !== null)
		.join(', ');
}

// The failed Pull checks in the fix round's report's shape: the red checks, then for each its job and step, its failing tests with their error blocks, its log cut from the middle to the same budget, and the file holding its whole log when saved. With the report goes `whole`: the saved files of the logs it cut from the middle, in the checks' order, which the Pull-check fix's prompt offers the check reader for. A log that fit the report, or has no file, is not among them.
export function pullChecksGate(
	failed: readonly FailedCheck[],
	saved: readonly (string | undefined)[] = []
): { report: string; whole: string[] } {
	const parts = [`Red: ${failed.map((f) => f.check).join(', ')}`];
	const whole: string[] = [];
	for (const [i, f] of failed.entries()) {
		const lines = plain(f.logTail).replaceAll('\r\n', '\n').trimEnd().split('\n');
		const failures = new Map<string, Block | null>();
		failuresIn(lines, new RegExp(DEFAULT_FAILING_TEST), failures);
		const where = failedAt(f);
		const own = [`## ${f.check}${where === '' ? '' : `: ${where}`}`];
		if (failures.size > 0) own.push(failingSection([...failures.keys()], MOST_LISTED));
		const blocks = blocksSection(
			new Map([...failures].flatMap(([name, b]) => (b === null ? [] : [[name, b.lines]])))
		);
		if (blocks !== null) own.push(blocks);
		const file = saved[i];
		if (file !== undefined) {
			own.push(
				`The whole log, without colour codes or times, is in \`${file}\`: grep it for what is cut here.`
			);
		}
		const output = outputSection('The log', lines);
		own.push(output.text);
		if (output.cut && file !== undefined) whole.push(file);
		parts.push(own.join('\n\n'));
	}
	return { report: parts.join('\n\n'), whole };
}
