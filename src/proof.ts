// The Proof run (GLOSSARY.md): a Ticket's test files run on the base commit, outside the sandbox (ADR 0005, ADR 0029); advisory, it changes no Signal, verdict or Publish.
import { posix } from 'node:path';
import type { BaseTurns } from './base-turns.js';
import type { CheckResult, RunCheck } from './check.js';
import { PROOF_FILES, type TestsConfig } from './config.js';
import { DOCS_SITE } from './footer.js';
import { DEFAULT_LOAD_FAILURE } from './gate.js';
import type { Env } from './git.js';
import type { LogbookEntry } from './logbook.js';
import { criterionKey } from './prompt.js';
import type { ItemId } from './tracker.js';
import { LeftLine } from './turns.js';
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
	// the acceptance criteria the Sessions say the file shows, never empty
	readonly criteria?: readonly string[];
	// the Review round whose Proof run gave the result; left out for a Ticket's
	readonly round?: number;
	// for a Review round's file not run: the verdict that stood for the file before, past any other round that did not run it; left out when it had none
	readonly before?: ProofVerdict;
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
export const entryOf = (file: string, tests: readonly TestsConfig[]): TestsConfig | undefined =>
	tests.find((entry) => matches(file, entry.files));

// A Ticket's test files by entry; none when it changed only test and support files, as it makes no change to show.
export function testsToProve(
	changed: readonly string[],
	tests: readonly TestsConfig[]
): { readonly entry: TestsConfig; readonly files: readonly string[] }[] {
	const support = tests.flatMap((entry) => entry.support ?? []);
	const own = changed.filter(
		(file) => entryOf(file, tests) === undefined && !matches(file, support)
	);
	return own.length === 0 ? [] : testsByEntry(changed, tests);
}

// The test files among `changed`, by entry, whatever else changed: a Review round's, which may add a test and nothing more.
export function testsByEntry(
	changed: readonly string[],
	tests: readonly TestsConfig[]
): { readonly entry: TestsConfig; readonly files: readonly string[] }[] {
	return tests
		.map((entry) => ({ entry, files: changed.filter((file) => entryOf(file, tests) === entry) }))
		.filter((group) => group.files.length > 0);
}

// The answer's `tests` entries kept: a covered file with one of the Ticket's criteria, first entry per file.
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

// The results with every criterion the branch's `Factory-Test` trailers name for their file, each once.
export function withCriteria(
	results: readonly ProofResult[],
	shown: readonly TicketTest[]
): ProofResult[] {
	return results.map((r) => {
		const criteria = new Map(
			shown
				.filter((t) => t.ticket === r.ticket && t.file === r.file)
				.map((t) => [criterionKey(t.criterion), t.criterion])
		);
		return criteria.size === 0 ? r : { ...r, criteria: [...criteria.values()] };
	});
}

// The Proof results a draft and the Spec axis show: this run's for the Tickets it proved, and for each other Ticket built on the branch the last Proof run the Feature's Logbook holds, in the order built, so a later run that writes the draft again keeps them. A Review round's result replaces the one for its file alone, and every other stands. `other` is the Feature, which holds a round's files that no Ticket is named for.
export function proofsOf(
	current: readonly ProofResult[],
	entries: readonly LogbookEntry[],
	built: readonly ItemId[],
	other?: ItemId
): ProofResult[] {
	// a Ticket's own Proof run in this run stands for all the Logbook holds of it
	const proved = new Set(current.filter((r) => r.round === undefined).map((r) => r.ticket));
	const held = new Map<ItemId, Map<string, ProofResult>>();
	const put = (r: ProofResult) => {
		const files = held.get(r.ticket) ?? new Map<string, ProofResult>();
		const was = files.get(r.file);
		const unread = (o: ProofResult) => o.round !== undefined && o.verdict === 'not run';
		const before = was !== undefined && unread(was) ? was.before : was?.verdict;
		held.set(r.ticket, files.set(r.file, unread(r) && before !== undefined ? { ...r, before } : r));
	};
	for (const e of entries) {
		const ticket = e.ticket;
		if (e.kind !== 'proof' || ticket === undefined || proved.has(ticket)) continue;
		// a Ticket's Proof run is the whole of it; a round's is merged in file by file
		if (e.round === undefined) held.delete(ticket);
		for (const f of e.files) {
			put({
				ticket,
				file: f.file,
				verdict: f.verdict,
				...(f.reason === undefined ? {} : { reason: f.reason }),
				...(e.round === undefined ? {} : { round: e.round })
			});
		}
	}
	for (const r of current) put(r);
	const ids = new Set([
		...built.filter((id) => !proved.has(id)),
		...current.map((r) => r.ticket),
		...built,
		...(other === undefined ? [] : [other])
	]);
	const all = [...ids].flatMap((id) => [...(held.get(id)?.values() ?? [])]);
	// a file a later round named a Ticket for is that Ticket's, not the Feature's too
	return all.filter(
		(r) => r.ticket !== other || !all.some((o) => o.ticket !== other && o.file === r.file)
	);
}

// A Review round's results by Ticket: each file under every Ticket that has a result for it or that a trailer of the branch names it for, and under `other` when none does.
export function roundResults(
	results: readonly ProofResult[],
	earlier: readonly ProofResult[],
	shown: readonly TicketTest[],
	round: number,
	other: ItemId
): ProofResult[] {
	return results.flatMap(({ file, verdict, reason }) => {
		const tickets = new Set(
			[...earlier, ...shown]
				.filter((t) => t.file === file && t.ticket !== other)
				.map((t) => t.ticket)
		);
		return (tickets.size === 0 ? [other] : [...tickets]).map((ticket) => ({
			ticket,
			file,
			verdict,
			...(reason === undefined ? {} : { reason }),
			round
		}));
	});
}

// A path quoted for the shell.
const quoted = (file: string) => `'${file.replaceAll("'", `'\\''`)}'`;

// A function replacement, so `$&` in a file name is copied as it is.
export const commandFor = (run: string, files: readonly string[]): string =>
	run.replaceAll(PROOF_FILES, () => files.map(quoted).join(' '));

// A name `loadFailure` matches is a file failing to load, which proves nothing.
export const didNotLoad = (test: string, file: string, loadFailure: RegExp): boolean => {
	const named = loadFailure.exec(test)?.[1];
	return named !== undefined && (file.endsWith(named) || named.endsWith(file));
};

// Each file's verdict from its command's run, read with the repo's gate.
export function verdictsOf(
	ticket: ItemId,
	files: readonly string[],
	check: CheckResult,
	loadFailure: string = DEFAULT_LOAD_FAILURE
): ProofResult[] {
	if (check.ok) return files.map((file) => ({ ticket, file, verdict: 'not proven' }));
	if (check.broken === true) return notRun(ticket, files, NOT_RUN.broken);
	const load = new RegExp(loadFailure);
	const failing = check.failing ?? [];
	return files.map((file) =>
		failing.some((test) => test.includes(file) && !didNotLoad(test, file, load))
			? { ticket, file, verdict: 'proven' }
			: { ticket, file, verdict: 'not run', reason: NOT_RUN.unnamed }
	);
}

const notRun = (ticket: ItemId, files: readonly string[], reason: string): ProofResult[] =>
	files.map((file) => ({ ticket, file, verdict: 'not run', reason }));

// One command as it ran on the base: its files and its report.
export interface ProofCommand {
	readonly command: string;
	readonly files: readonly string[];
	readonly report: string;
}

// A Proof run's verdicts and the commands it ran, which a Proof round is handed.
export interface ProofRunEnd {
	readonly results: readonly ProofResult[];
	readonly commands: readonly ProofCommand[];
}

const NOTHING: ProofRunEnd = { results: [], commands: [] };

export interface ProofSeams {
	readonly openBaseWorktree: OpenBaseWorktree;
	readonly runSetup: RunCheck;
	// runs an entry's command as the check runs, in one of the run's Turns, reading a red one with the repo's gate, and keeping a green one's output as its report too
	readonly runCheck: RunCheck;
	// the base worktree's turns, which the Base runs take too
	readonly turns: BaseTurns;
	// stops the work the Proof run is for
	readonly signal?: AbortSignal | undefined;
	readonly say: (line: string) => void;
}

export interface ProofWork {
	readonly ticket: ItemId;
	readonly tests: readonly TestsConfig[];
	// the files the Ticket's work changed since its starting commit
	readonly changed: readonly string[];
	// a Review round's: its test files run though it changed nothing but test and support files
	readonly testsAlone?: true;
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
	// the gate's loadFailure pattern; Vitest's when left out
	readonly loadFailure?: string;
}

// The Proof run of a Ticket or a Review round, in its turn in the base worktree, which is put back before the next turn. It throws LeftLine when a stop ended the work while it waited for the worktree or a Turn.
export async function proofRun(seams: ProofSeams, work: ProofWork): Promise<ProofRunEnd> {
	const groups = (work.testsAlone === true ? testsByEntry : testsToProve)(work.changed, work.tests);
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
				// a shared run may be red for another file, so a file it names no test in runs alone
				const again = files.length > 1 && !check.ok && check.broken !== true;
				for (const result of verdictsOf(work.ticket, files, check, work.loadFailure)) {
					if (!again || result.verdict !== 'not run') {
						results.push(result);
						continue;
					}
					seams.say(`proof ${short}: running ${result.file} again alone on the base`);
					const alone = await runOn([result.file]);
					results.push(...verdictsOf(work.ticket, [result.file], alone, work.loadFailure));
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
			if (fault instanceof LeftLine) throw fault;
			// Proof never stops a build: a fault past the base worktree's opening (a copy, a command, the put back) is said, and its files are not run
			seams.say(
				`proof ${short}: the Proof run failed: ${fault instanceof Error ? fault.message : String(fault)}`
			);
			return none(NOT_RUN.fault);
		}
	}, seams.signal);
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

// A file not proven with no reason given: the one result that asks a person to look, so the draft shows it outside its folds.
const unexplained = (r: ProofResult): boolean =>
	r.verdict === 'not proven' && r.reason === undefined;

// How many test files the results judge, a file two Tickets changed once, and how many of them are proven.
export function provenFiles(results: readonly ProofResult[]): { files: number; proven: number } {
	const files = (of: readonly ProofResult[]) => new Set(of.map((r) => r.file)).size;
	return { files: files(results), proven: files(results.filter((r) => r.verdict === 'proven')) };
}

// Each Ticket with its files' verdicts under it.
function byTicket(
	results: readonly ProofResult[],
	ref: (id: ItemId) => string,
	titleOf: (id: ItemId) => string | undefined
): string {
	const tickets = [...new Set(results.map((r) => r.ticket))];
	const each = tickets.map((ticket) => {
		const title = titleOf(ticket);
		const head = title === undefined ? ref(ticket) : `${ref(ticket)} ${title}`;
		const lines = results
			.filter((r) => r.ticket === ticket)
			.map((r) => {
				const reason = r.reason === undefined ? '' : `: ${r.reason}`;
				const shows = r.criteria === undefined ? '' : ` (shows: ${r.criteria.join('; ')})`;
				return `- \`${r.file}\`: ${r.verdict}${reason}${shows}`;
			});
		return `${head}\n\n${lines.join('\n')}`;
	});
	return each.join('\n\n');
}

const PROOF_ARTICLE = `${DOCS_SITE}/proof/`;

// The draft's Proof section, per Ticket, but for the files `unprovenSection` shows; null when there is none to list.
export function proofSection(
	results: readonly ProofResult[],
	ref: (id: ItemId) => string,
	titleOf: (id: ItemId) => string | undefined
): string | null {
	const told = results.filter((r) => !unexplained(r));
	if (told.length === 0) return null;
	return `## Proof\n\nEach new and changed test file, run on the base commit ([what each verdict means](${PROOF_ARTICLE})):\n\n${byTicket(told, ref, titleOf)}`;
}

// The draft's section on the files that are not proven and give no reason, per Ticket; null when there is none.
export function unprovenSection(
	results: readonly ProofResult[],
	ref: (id: ItemId) => string,
	titleOf: (id: ItemId) => string | undefined
): string | null {
	const open = results.filter(unexplained);
	if (open.length === 0) return null;
	return `## Tests not proven\n\nThese test files pass without the change too, and no Session said why ([what that means](${PROOF_ARTICLE})):\n\n${byTicket(open, ref, titleOf)}`;
}
