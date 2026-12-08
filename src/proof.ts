// The Proof run (GLOSSARY.md): the test files a Ticket added or changed, run on the base commit its branch holds, in the base worktree and outside the sandbox (ADR 0005, ADR 0029). A file red there with a failing test named in it is proven: it shows what the Feature changed. One green there is not proven: it passes without the change. One red with no failing test named in it is not run, once a command that ran it with other files has run it again alone. A Ticket with a file not proven gets one Proof round (src/build.ts), whose Session tightens the test or says why it cannot fail on the base. Proof is advisory: it changes no Signal, no verdict and no Publish.
import { posix } from 'node:path';
import type { BaseTurns } from './base-turns.js';
import type { CheckResult, RunCheck } from './check.js';
import { PROOF_FILES, type TestsConfig } from './config.js';
import type { Env } from './git.js';
import type { ItemId } from './tracker.js';
import { GitFailure, type OpenBaseWorktree, type TestShown, type TicketTest } from './worktree.js';

export const PROOF_VERDICTS = ['proven', 'not proven', 'not run'] as const;
export type ProofVerdict = (typeof PROOF_VERDICTS)[number];

// One test file's verdict: the shape the draft's Proof section and the Review's Spec axis share.
export interface ProofResult {
	readonly ticket: ItemId;
	readonly file: string;
	readonly verdict: ProofVerdict;
	// why a file was not run; for one not proven, why the Session says it cannot fail on the base
	readonly reason?: string;
	// the acceptance criterion the Session says the file shows
	readonly criterion?: string;
}

// Why a file was not run, as the draft and the Logbook say it.
export const NOT_RUN = {
	worktree: 'the base worktree could not open',
	setup: 'setup failed on the base',
	broken: 'its command could not run on the base',
	unnamed: 'it failed on the base with no failing test named in it',
	fault: 'the Proof run failed on the base'
} as const;

const matches = (file: string, globs: readonly string[]): boolean =>
	globs.some((glob) => posix.matchesGlob(file, glob));

// The entry that runs a file: the first whose `files` match it.
const entryOf = (file: string, tests: readonly TestsConfig[]): TestsConfig | undefined =>
	tests.find((entry) => matches(file, entry.files));

// A Ticket's test files, by the entry that runs them, in the entries' order. None when the Ticket changed no test file, or changed only test and support files: a Ticket that only adds tests is not asked to show a change it does not make.
export function testsToProve(
	changed: readonly string[],
	tests: readonly TestsConfig[]
): { readonly entry: TestsConfig; readonly files: readonly string[] }[] {
	const support = tests.flatMap((entry) => entry.support ?? []);
	const own = changed.filter(
		(file) => entryOf(file, tests) === undefined && !matches(file, support)
	);
	if (own.length === 0) return [];
	return tests
		.map((entry) => ({ entry, files: changed.filter((file) => entryOf(file, tests) === entry) }))
		.filter((group) => group.files.length > 0);
}

// A criterion as the Ticket words it and as a Session may copy it: whitespace folded, a leading list marker and checkbox dropped.
const criterionKey = (text: string): string =>
	text
		.replace(/^\s*(?:[-*]\s+)?(?:\[[ xX]\]\s+)?/, '')
		.replace(/\s+/g, ' ')
		.trim();

// The entries of a build answer's `tests` that Nightjar keeps: a file the Proof run covers (a test file the Ticket changed that an entry's `files` match, see `testsToProve`) with one of the Ticket's acceptance criteria. Each kept entry names the criterion as the Ticket words it. A file named twice keeps its first entry; the rest are dropped.
export function keptTests(
	named: readonly { readonly file: string; readonly criterion: string }[],
	covered: readonly string[],
	criteria: readonly string[]
): TestShown[] {
	const kept = new Map<string, TestShown>();
	for (const entry of named) {
		const file = entry.file.trim().replace(/^\.\//, '');
		const criterion = criteria.find((c) => criterionKey(c) === criterionKey(entry.criterion));
		if (criterion === undefined || !covered.includes(file) || kept.has(file)) continue;
		kept.set(file, { file, criterion });
	}
	return [...kept.values()];
}

// The results with the criterion beside each file a Ticket's commit names one for, read back from the branch's `Factory-Test` trailers; the last entry for a Ticket's file wins.
export function withCriteria(
	results: readonly ProofResult[],
	shown: readonly TicketTest[]
): ProofResult[] {
	return results.map((r) => {
		const found = shown.findLast((t) => t.ticket === r.ticket && t.file === r.file);
		return found === undefined ? r : { ...r, criterion: found.criterion };
	});
}

// A path quoted for the shell.
const quoted = (file: string) => `'${file.replaceAll("'", `'\\''`)}'`;

// An entry's command with its files in place of `{files}`, each quoted and relative to the worktree's root.
// A function replacement, so a `$&` or `$$` in a file name is copied as it is rather than read as a replacement pattern.
export const commandFor = (run: string, files: readonly string[]): string =>
	run.replaceAll(PROOF_FILES, () => files.map(quoted).join(' '));

// The line Vitest prints for a file that did not load, `FAIL x.spec.ts [ x.spec.ts ]` (with a project, `FAIL |unit| x.spec.ts [ x.spec.ts ]`): the gate reads its name as a failing test, but no test in the file failed, so it names the file and proves nothing.
const LOAD_FAILURE = /^(?:.*\s)?(\S+)\s+\[\s*\1\s*\]$/;

// Each file's verdict from its command's run on the base, read with the repo's gate as the check's output is.
export function verdictsOf(
	ticket: ItemId,
	files: readonly string[],
	check: CheckResult
): ProofResult[] {
	if (check.ok) return files.map((file) => ({ ticket, file, verdict: 'not proven' }));
	if (check.broken === true) return notRun(ticket, files, NOT_RUN.broken);
	const failing = (check.failing ?? []).filter((test) => !LOAD_FAILURE.test(test));
	return files.map((file) =>
		failing.some((test) => test.includes(file))
			? { ticket, file, verdict: 'proven' }
			: { ticket, file, verdict: 'not run', reason: NOT_RUN.unnamed }
	);
}

const notRun = (ticket: ItemId, files: readonly string[], reason: string): ProofResult[] =>
	files.map((file) => ({ ticket, file, verdict: 'not run', reason }));

// One entry's command as it ran on the base, with the files it ran and its report: the gate report of a red run, the output cut as a fix round's report is of a green one.
export interface ProofCommand {
	readonly command: string;
	readonly files: readonly string[];
	readonly report: string;
}

// What a Proof run gives: each file's verdict, and each command it ran, a file's lone re-run after the shared command too, which a Proof round is handed.
export interface ProofRunEnd {
	readonly results: readonly ProofResult[];
	readonly commands: readonly ProofCommand[];
}

const NOTHING: ProofRunEnd = { results: [], commands: [] };

export interface ProofSeams {
	readonly openBaseWorktree: OpenBaseWorktree;
	readonly runSetup: RunCheck;
	// runs an entry's command as the check runs, reading a red one with the repo's gate, and keeping a green one's output as its report too
	readonly runCheck: RunCheck;
	// the base worktree's turns, which the Base runs take too
	readonly turns: BaseTurns;
	readonly say: (line: string) => void;
}

export interface ProofWork {
	readonly ticket: ItemId;
	readonly tests: readonly TestsConfig[];
	// the files the Ticket's work changed since its starting commit
	readonly changed: readonly string[];
	// the files the Feature's branch changes, whose support files are copied with the tests
	readonly featureFiles: readonly string[];
	// the Feature's worktree, which the files are copied from
	readonly from: string;
	// the base commit the branch holds
	readonly commit: string;
	readonly root: string;
	readonly worktrees: string;
	// git's environment, and the one setup and the commands run in: the check's, with the reserved ports
	readonly gitEnv: Env;
	readonly runEnv: Env;
	readonly setupCommand?: string;
}

// The Ticket's Proof run, in its turn in the base worktree: setup when the worktree needs it, the Ticket's test files and the Feature's support files copied in, each entry's command on its own files, then again on each file alone that a red command over several files named no failing test in, and the worktree left as the base commit has it before the next turn. No result when there is nothing to prove.
export async function proofRun(seams: ProofSeams, work: ProofWork): Promise<ProofRunEnd> {
	const groups = testsToProve(work.changed, work.tests);
	if (groups.length === 0) return NOTHING;
	const all = groups.flatMap((g) => g.files);
	const short = work.commit.slice(0, 9);
	const none = (reason: string): ProofRunEnd => ({
		results: notRun(work.ticket, all, reason),
		commands: []
	});
	const inTurn = async (): Promise<ProofRunEnd> => {
		let tree;
		try {
			tree = await seams.openBaseWorktree(work.root, work.worktrees, work.commit, work.gitEnv);
		} catch (fault) {
			if (!(fault instanceof GitFailure)) throw fault;
			seams.say(`proof ${short}: the base worktree could not open: ${fault.message}`);
			return none(NOT_RUN.worktree);
		}
		try {
			const command = work.setupCommand;
			if (command !== undefined && (await tree.setupStatus()) !== 'done') {
				seams.say(`proof ${short}: setup: ${command}`);
				const got = await seams.runSetup(command, tree.at.folder, work.runEnv);
				if (!got.ok) return none(NOT_RUN.setup);
				await tree.markSetUp();
			}
			const support = work.tests.flatMap((entry) => entry.support ?? []);
			const helpers = work.featureFiles.filter((file) => matches(file, support));
			const copied = new Set(await tree.copyIn(work.from, [...new Set([...all, ...helpers])]));
			const results: ProofResult[] = [];
			const commands: ProofCommand[] = [];
			for (const group of groups) {
				// a file the Ticket deleted has nothing to run
				const files = group.files.filter((file) => copied.has(file));
				if (files.length === 0) continue;
				seams.say(`proof ${short}: running ${String(files.length)} test file(s) on the base`);
				const runOn = async (some: readonly string[]): Promise<CheckResult> => {
					const run = commandFor(group.entry.run, some);
					const check = await seams.runCheck(run, tree.at.folder, work.runEnv);
					commands.push({ command: run, files: some, report: check.tail });
					return check;
				};
				const check = await runOn(files);
				// a shared command red with no failing test named in a file may be red for another file: that file runs again alone, and that run gives its verdict
				const again = files.length > 1 && !check.ok && check.broken !== true;
				for (const result of verdictsOf(work.ticket, files, check)) {
					if (!again || result.verdict !== 'not run') {
						results.push(result);
						continue;
					}
					seams.say(`proof ${short}: running ${result.file} again alone on the base`);
					results.push(...verdictsOf(work.ticket, [result.file], await runOn([result.file])));
				}
			}
			return { results, commands };
		} finally {
			await tree.putBack();
		}
	};
	return seams.turns.take(async () => {
		try {
			return await inTurn();
		} catch (fault) {
			// Proof never stops a build: a fault past the base worktree's opening (a copy, a command, the put back) is said, and its files are not run
			seams.say(
				`proof ${short}: the Proof run failed: ${fault instanceof Error ? fault.message : String(fault)}`
			);
			return none(NOT_RUN.fault);
		}
	});
}

// What a Proof round is handed: each command that ran a file not proven, with its report on the base.
export function proofReport(
	commands: readonly ProofCommand[],
	notProven: readonly string[]
): string {
	return commands
		.filter((c) => c.files.some((file) => notProven.includes(file)))
		.map((c) => `## \`${c.command}\` on the base\n\n${c.report === '' ? '(no output)' : c.report}`)
		.join('\n\n');
}

// The results with the reason the Proof round gave beside each file still not proven.
export function withReasons(
	results: readonly ProofResult[],
	reasons: ReadonlyMap<string, string>
): ProofResult[] {
	return results.map((r) => {
		const reason = r.verdict === 'not proven' ? reasons.get(r.file) : undefined;
		return reason === undefined ? r : { ...r, reason };
	});
}

// The counts a Logbook's `proof` entry keeps.
export function proofCounts(results: readonly ProofResult[]): {
	proven: number;
	notProven: number;
	notRun: number;
} {
	const of = (verdict: ProofVerdict) => results.filter((r) => r.verdict === verdict).length;
	return { proven: of('proven'), notProven: of('not proven'), notRun: of('not run') };
}

// The draft's Proof section: each Ticket in the order built, with each of its test files and the verdict, the reason beside one not run or, as its Proof round gave it, one not proven, and the criterion it shows when named; null when no file ran.
export function proofSection(
	results: readonly ProofResult[],
	ref: (id: ItemId) => string,
	titleOf: (id: ItemId) => string | undefined
): string | null {
	if (results.length === 0) return null;
	const tickets = [...new Set(results.map((r) => r.ticket))];
	const each = tickets.map((ticket) => {
		const title = titleOf(ticket);
		const head = title === undefined ? ref(ticket) : `${ref(ticket)} ${title}`;
		const lines = results
			.filter((r) => r.ticket === ticket)
			.map((r) => {
				const reason = r.reason === undefined ? '' : `: ${r.reason}`;
				const shows = r.criterion === undefined ? '' : ` (shows: ${r.criterion})`;
				return `- \`${r.file}\`: ${r.verdict}${reason}${shows}`;
			});
		return `${head}\n\n${lines.join('\n')}`;
	});
	return `## Proof\n\nNightjar ran each Ticket's new and changed test files on the base commit this branch holds, outside the sandbox. A file that fails there is **proven**: it shows what the Feature changed. One that passes there is **not proven**: it passes without the change, and where the Session said why it cannot fail there, its reason follows. One that failed with no failing test named in it is **not run**. Proof changes no verdict.\n\n${each.join('\n\n')}`;
}
