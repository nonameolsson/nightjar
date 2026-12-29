// The Verifier (GLOSSARY.md): a Session that never saw the build writes one spec per acceptance criterion from the Tickets alone, and Nightjar runs each spec itself, outside the sandbox (ADR 0005), on the base commit and on the branch. Red on the base and green on the branch is `met`; green on both is `not verified`; red on the branch is `not met`. A criterion with no spec is `not verified`. The specs are never committed: they are kept in memory for the build and thrown away with it.
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import type { BaseTurns } from './base-turns.js';
import type { CheckResult, RunCheck } from './check.js';
import type { TestsConfig } from './config.js';
import { DEFAULT_LOAD_FAILURE } from './gate.js';
import type { Env } from './git.js';
import { commandFor, didNotLoad, entryOf } from './proof.js';
import { criterionKey } from './prompt.js';
import { criteriaOf } from './ticket-contract.js';
import type { ItemId } from './tracker.js';
import { LeftLine } from './turns.js';
import { GitFailure, type OpenBaseWorktree } from './worktree.js';

export const VERIFIER_RESULTS = ['met', 'not met', 'not verified'] as const;
export type VerifierResultName = (typeof VERIFIER_RESULTS)[number];

// What the Verifier came to for one acceptance criterion of one Ticket.
export interface VerifierResult {
	readonly ticket: ItemId;
	readonly criterion: string;
	readonly result: VerifierResultName;
	// the spec's path; left out when the criterion has none
	readonly spec?: string;
	// why it is `not verified`, or what the spec reported on the branch when it is `not met`
	readonly reason?: string;
}

// A Ticket the Verifier holds the branch to: the Feature itself for a Lone issue.
export interface VerifierTarget {
	readonly ticket: ItemId;
	readonly title: string;
	readonly body: string;
}

// One acceptance criterion, as its Ticket words it.
export interface VerifierCriterion {
	readonly ticket: ItemId;
	readonly criterion: string;
}

// Each acceptance criterion of each Ticket, in the Tickets' order.
export const criteriaToVerify = (targets: readonly VerifierTarget[]): VerifierCriterion[] =>
	targets.flatMap((t) => criteriaOf(t.body).map((criterion) => ({ ticket: t.ticket, criterion })));

// One spec of the run: the file it is run as, and its text. A check a person wrote in the Ticket has no text: the branch holds the file.
export interface VerifierSpec extends VerifierCriterion {
	readonly file: string;
	readonly content?: string;
}

// What the Session answered: a spec for each criterion a test can show, and why it wrote none for the others.
export interface VerifierAnswer {
	readonly specs: readonly (VerifierCriterion & {
		readonly file: string;
		readonly content: string;
	})[];
	readonly skipped: readonly (VerifierCriterion & { readonly reason: string })[];
}

// Why a criterion has no spec, as the draft says it.
export const NO_SPEC = {
	unwritten: 'the Session wrote no spec for it',
	unusable: 'its spec was not a file the repo runs as a test',
	taken: 'another criterion already has a spec in that file',
	noTests: 'factory.json names no `tests` to run a spec with',
	noAnswer: 'the Verifier gave no answer',
	empty: 'the spec was empty',
	exists: 'the repo already holds a test at its path, which a spec would replace'
} as const;

// Why a spec has no result on one side.
const ABSENT = {
	named: 'the check the Ticket names is not on the branch',
	unloaded: 'its spec did not load, so no test of it ran'
} as const;

// The side a spec runs on: the base commit the branch holds, or the branch's head.
export type VerifierSide = 'base' | 'branch';

// Why a side ran no spec, naming that side, so a run that failed on the branch never reads as the base's.
export const notRunOn = (side: VerifierSide) =>
	({
		worktree: `the worktree could not open on the ${side}`,
		setup: `setup failed on the ${side}`,
		broken: `its command could not run on the ${side}`,
		fault: `the run failed on the ${side}`
	}) as const;

// The test files a criterion names in backticks, which a person wrote in the Ticket: each is used in place of a spec written for it.
export function namedChecks(criterion: string, tests: readonly TestsConfig[]): string[] {
	const named = [...criterion.matchAll(/`([^`\s]+)`/g)].map((m) =>
		(m[1] ?? '').replace(/^\.\//, '')
	);
	return named.filter((file) => safePath(file) && entryOf(file, tests) !== undefined);
}

// A path inside the worktree: relative, no `..`, no backslash, as written.
const safePath = (file: string): boolean =>
	file !== '' &&
	!file.includes('\\') &&
	!file.includes('\0') &&
	!posix.isAbsolute(file) &&
	posix.normalize(file) === file &&
	!file.startsWith('../') &&
	file !== '..' &&
	!file.startsWith('.git/');

// What a criterion got: a spec, or why it has none.
export interface VerifierPlan {
	readonly specs: readonly VerifierSpec[];
	// the reason each criterion without a spec has none, in the criteria's order
	readonly skipped: readonly (VerifierCriterion & { readonly reason: string })[];
}

// Nightjar's reading of the Session's answer against the criteria: a criterion that names a check a person wrote uses that file; otherwise it takes the answer's first spec for it whose file is a path the repo runs as a test, that no check a person wrote holds and that no earlier criterion took. The answer's `skipped` reason, or `unwritten`, says why a criterion has none.
export function planSpecs(
	criteria: readonly VerifierCriterion[],
	answer: VerifierAnswer | null,
	tests: readonly TestsConfig[]
): VerifierPlan {
	const specs: VerifierSpec[] = [];
	const skipped: (VerifierCriterion & { readonly reason: string })[] = [];
	const same = (a: VerifierCriterion, b: VerifierCriterion) =>
		a.ticket === b.ticket && criterionKey(a.criterion) === criterionKey(b.criterion);
	const namedOf = criteria.map((c) => namedChecks(c.criterion, tests)[0]);
	// a check a person wrote holds its path first: a written spec there would be copied over by that file and never run
	const taken = new Set(namedOf.filter((f) => f !== undefined));
	for (const [i, c] of criteria.entries()) {
		const named = namedOf[i];
		if (named !== undefined) {
			specs.push({ ...c, file: named });
			continue;
		}
		if (answer === null) {
			skipped.push({ ...c, reason: NO_SPEC.noAnswer });
			continue;
		}
		const written = answer.specs.find((s) => same(s, c));
		if (written !== undefined) {
			const file = written.file.trim().replace(/^\.\//, '');
			const why =
				!safePath(file) || entryOf(file, tests) === undefined
					? NO_SPEC.unusable
					: taken.has(file)
						? NO_SPEC.taken
						: written.content.trim() === ''
							? NO_SPEC.empty
							: null;
			if (why === null) {
				taken.add(file);
				specs.push({ ...c, file, content: written.content });
			} else {
				skipped.push({ ...c, reason: why });
			}
			continue;
		}
		const left = answer.skipped.find((s) => same(s, c));
		skipped.push({
			...c,
			reason:
				left === undefined || left.reason.trim() === '' ? NO_SPEC.unwritten : left.reason.trim()
		});
	}
	return { specs, skipped };
}

// A folder of the specs' text, written for the run and removed after it.
export interface Staged {
	readonly folder: string;
	remove(): Promise<void>;
}
export type StageFiles = (files: ReadonlyMap<string, string>) => Promise<Staged>;

// The real stage: a new folder under the machine's temp folder, which holds each file at its path and is removed after the run.
export const stageFiles: StageFiles = async (files) => {
	const folder = await mkdtemp(join(tmpdir(), 'nightjar-verify-'));
	for (const [file, text] of files) {
		const target = join(folder, file);
		await mkdir(dirname(target), { recursive: true });
		await writeFile(target, text);
	}
	return { folder, remove: () => rm(folder, { recursive: true, force: true }) };
};

// Whether a folder holds a file, as the real run asks it.
export const holdsFile = (folder: string, file: string): Promise<boolean> =>
	access(join(folder, file)).then(
		() => true,
		() => false
	);

export interface VerifierSeams {
	readonly holds: (folder: string, file: string) => Promise<boolean>;
	readonly openBaseWorktree: OpenBaseWorktree;
	readonly runSetup: RunCheck;
	// runs a `tests` command as the check runs, in one of the run's Turns, reading a red one with the repo's gate
	readonly runCheck: RunCheck;
	// the base worktree's turns, which the Base runs and the Proof runs take too
	readonly turns: BaseTurns;
	// stops the work the specs are for
	readonly signal?: AbortSignal | undefined;
	readonly stage: StageFiles;
	readonly say: (line: string) => void;
}

export interface VerifierWork {
	// every criterion of the Tickets, each of which gets a result
	readonly criteria: readonly VerifierCriterion[];
	readonly plan: VerifierPlan;
	readonly tests: readonly TestsConfig[];
	// the Feature's worktree, which a check a person wrote is copied from
	readonly from: string;
	// the base commit the branch holds, and the branch's head
	readonly base: string;
	readonly head: string;
	readonly root: string;
	readonly worktrees: string;
	readonly gitEnv: Env;
	readonly runEnv: Env;
	readonly setupCommand?: string;
	// the gate's loadFailure pattern; Vitest's when left out
	readonly loadFailure?: string;
}

// How one spec file ran on one side.
type Ran =
	// `loaded` is false when the run names the file as one that failed to load, which shows nothing of the change
	| { readonly state: 'red'; readonly report: string; readonly loaded: boolean }
	| { readonly state: 'green' }
	| { readonly state: 'absent'; readonly why: string };

// How much of a report a result keeps.
const REPORT_CHARS = 600;

const reportOf = (check: CheckResult): string => {
	const text = check.tail.trim();
	return text.length <= REPORT_CHARS ? text : `…${text.slice(text.length - REPORT_CHARS)}`;
};

// The specs run on one side, at its commit, in a turn of the base worktree, which is put back after.
async function runAt(
	seams: VerifierSeams,
	work: VerifierWork,
	side: VerifierSide,
	staged: Staged | null
): Promise<Map<string, Ran>> {
	const commit = side === 'base' ? work.base : work.head;
	const NOT_RUN = notRunOn(side);
	const { specs } = work.plan;
	const files = [...new Set(specs.map((s) => s.file))];
	const none = (why: string) =>
		new Map<string, Ran>(files.map((f) => [f, { state: 'absent', why }]));
	const short = commit.slice(0, 9);
	const load = new RegExp(work.loadFailure ?? DEFAULT_LOAD_FAILURE);
	const redOf = (file: string, check: CheckResult): Ran => ({
		state: 'red',
		report: reportOf(check),
		loaded: !(check.failing ?? []).some((test) => didNotLoad(test, file, load))
	});
	const inTurn = async (): Promise<Map<string, Ran>> => {
		let tree;
		try {
			tree = await seams.openBaseWorktree(work.root, work.worktrees, commit, work.gitEnv);
		} catch (fault) {
			if (!(fault instanceof GitFailure)) throw fault;
			seams.say(`verifier ${short}: the worktree could not open: ${fault.message}`);
			return none(NOT_RUN.worktree);
		}
		try {
			const command = work.setupCommand;
			if (command !== undefined && (await tree.setupStatus()) !== 'done') {
				seams.say(`verifier ${short}: setup: ${command}`);
				const got = await seams.runSetup(command, tree.at.folder, work.runEnv);
				if (!got.ok) return none(NOT_RUN.setup);
				await tree.markSetUp();
			}
			const written = [...new Set(specs.filter((s) => s.content !== undefined).map((s) => s.file))];
			const named = [...new Set(specs.filter((s) => s.content === undefined).map((s) => s.file))];
			const copied = new Set<string>();
			if (staged !== null && written.length > 0) {
				for (const f of await tree.copyIn(staged.folder, written)) copied.add(f);
			}
			if (named.length > 0) for (const f of await tree.copyIn(work.from, named)) copied.add(f);
			const ran = new Map<string, Ran>();
			for (const file of files) {
				if (!copied.has(file)) ran.set(file, { state: 'absent', why: ABSENT.named });
			}
			for (const entry of work.tests) {
				const group = files.filter((f) => copied.has(f) && entryOf(f, work.tests) === entry);
				if (group.length === 0) continue;
				const runIt = (some: readonly string[]) =>
					seams.runCheck(commandFor(entry.run, some), tree.at.folder, work.runEnv);
				seams.say(`verifier ${short}: running ${String(group.length)} spec file(s)`);
				const first = await runIt(group);
				if (first.ok) {
					for (const f of group) ran.set(f, { state: 'green' });
					continue;
				}
				if (first.broken === true) {
					for (const f of group) ran.set(f, { state: 'absent', why: NOT_RUN.broken });
					continue;
				}
				for (const f of group) {
					// a shared run names the failing test: a file it names none in runs alone, as the Proof run does
					const named = (first.failing ?? []).some((test) => test.includes(f));
					if (named || group.length === 1) {
						ran.set(f, redOf(f, first));
						continue;
					}
					seams.say(`verifier ${short}: running ${f} again alone`);
					const alone = await runIt([f]);
					ran.set(
						f,
						alone.ok
							? { state: 'green' }
							: alone.broken === true
								? { state: 'absent', why: NOT_RUN.broken }
								: redOf(f, alone)
					);
				}
			}
			return ran;
		} finally {
			await tree.putBack();
		}
	};
	return seams.turns.take(async () => {
		try {
			return await inTurn();
		} catch (fault) {
			if (fault instanceof LeftLine) throw fault;
			// the Verifier never stops a build: a fault past the worktree's opening is said, and its specs are not run
			seams.say(
				`verifier ${short}: the run failed: ${fault instanceof Error ? fault.message : String(fault)}`
			);
			return none(NOT_RUN.fault);
		}
	}, seams.signal);
}

const firstLine = (text: string): string =>
	text
		.split('\n')
		.find((l) => l.trim() !== '')
		?.trim() ?? '';

// A criterion's result from how its spec ran on each side.
export function resultOf(
	c: VerifierCriterion,
	spec: VerifierSpec,
	base: Ran | undefined,
	branch: Ran | undefined
): VerifierResult {
	const result = (name: VerifierResultName, reason?: string): VerifierResult => ({
		ticket: c.ticket,
		criterion: c.criterion,
		result: name,
		spec: spec.file,
		...(reason === undefined ? {} : { reason })
	});
	if (branch?.state === 'red') {
		return branch.loaded
			? result('not met', branch.report)
			: result('not verified', ABSENT.unloaded);
	}
	if (branch?.state !== 'green') {
		return result(
			'not verified',
			branch?.state === 'absent' ? branch.why : notRunOn('branch').fault
		);
	}
	if (base?.state === 'red') return result('met');
	if (base?.state === 'green') {
		return result(
			'not verified',
			'its spec passes on the base too, so it shows nothing of the change'
		);
	}
	return result('not verified', base === undefined ? notRunOn('base').fault : base.why);
}

// Runs the plan's specs on the base commit and on the branch, and says how each criterion stands: every criterion has one result. A Verifier with no spec runs nothing. The specs' text is staged in a folder of its own for the run, and the folder removed after it. It throws LeftLine when a stop ended the work while it waited for the base worktree or a Turn.
export async function verifyRun(
	seams: VerifierSeams,
	work: VerifierWork
): Promise<VerifierResult[]> {
	// a written spec at a path the Feature's worktree already holds would replace that test on both sides
	const held = new Set<string>();
	for (const s of work.plan.specs) {
		if (s.content !== undefined && (await seams.holds(work.from, s.file))) held.add(s.file);
	}
	const plan: VerifierPlan = {
		specs: work.plan.specs.filter((s) => s.content === undefined || !held.has(s.file)),
		skipped: [
			...work.plan.skipped,
			...work.plan.specs
				.filter((s) => s.content !== undefined && held.has(s.file))
				.map((s) => ({ ticket: s.ticket, criterion: s.criterion, reason: NO_SPEC.exists }))
		]
	};
	work = { ...work, plan };
	const none = plan.skipped.map((s): VerifierResult => ({
		ticket: s.ticket,
		criterion: s.criterion,
		result: 'not verified',
		reason: s.reason
	}));
	const unspecced = (c: VerifierCriterion) =>
		none.find(
			(r) => r.ticket === c.ticket && criterionKey(r.criterion) === criterionKey(c.criterion)
		);
	if (plan.specs.length === 0) return work.criteria.flatMap((c) => unspecced(c) ?? []);
	const text = new Map(
		plan.specs.flatMap((s): [string, string][] =>
			s.content === undefined ? [] : [[s.file, s.content]]
		)
	);
	const staged = text.size === 0 ? null : await seams.stage(text);
	let base: Map<string, Ran>;
	let branch: Map<string, Ran>;
	try {
		base = await runAt(seams, work, 'base', staged);
		branch = await runAt(seams, work, 'branch', staged);
	} finally {
		await staged?.remove();
	}
	return work.criteria.flatMap((c) => {
		const spec = plan.specs.find(
			(s) => s.ticket === c.ticket && criterionKey(s.criterion) === criterionKey(c.criterion)
		);
		if (spec === undefined) return unspecced(c) ?? [];
		return [resultOf(c, spec, base.get(spec.file), branch.get(spec.file))];
	});
}

// What a result shows beside its criterion in the draft's Review section, on one line.
export function verifierText(r: VerifierResult): string {
	const spec = r.spec === undefined ? 'no spec' : `spec \`${r.spec}\``;
	const why = r.reason === undefined ? '' : `, ${firstLine(r.reason).slice(0, 160)}`;
	return `${spec}: ${r.result}${why}`;
}
