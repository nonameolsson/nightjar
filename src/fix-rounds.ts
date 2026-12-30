// The loop a piece of work goes through when its check fails: Quick rounds, the check run again, fix rounds, and the judgement by the Base run (docs/adr/0029). The build and the revisit passes in build.ts call it.
import type { BaseAsker, BaseFailures, BaseRun, BaseRunFor } from './base-run.js';
import type { BranchCheck, CheckedWork } from './branch-check.js';
import { inTurn, type TellWait } from './check-wait.js';
import type { Deps, Setup } from './build.js';
import type { CheckResult } from './check.js';
import { envOf, pauseFacts, type FixOutcome } from './coding-agent.js';
import { SetupFailure } from './fault.js';
import type { FixStop } from './fix-stop.js';
import { testFile } from './gate.js';
import type { Note } from './logbook.js';
import { quickSection } from './prompt.js';
import { runSession, type Runner } from './session-runner.js';
import type { Allowance, LogEntry, SessionEnd } from './spend.js';
import type { ItemId } from './tracker.js';
import type { FixEnd, FixWork, Halt } from './workflow.js';
import { GitFailure, type Worktree } from './worktree.js';

// The kind of work a Session's cost is split under in the pull request; a Step's fix rounds belong to 'steps', a Feedback round's to 'feedback', a Review round's to 'reviewRound'; a Ticket's Quick rounds are 'quick', its Proof round and the fix rounds after it 'proof', and the judge of its Takes 'judge'.
export type Work =
	| 'build'
	| 'quick'
	| 'fix'
	| 'proof'
	| 'judge'
	| 'steps'
	| 'review'
	| 'pullChecks'
	| 'conflicts'
	| 'feedback'
	| 'reviewRound'
	| 'preflight'
	| 'verify';

// What a piece of work with a `cap` that has spent `spent` may still spend. The day's limit with the other Slots' caps is checked where each Session starts (`heldSession`), which makes the Session wait for room rather than leave the work red.
export const allowanceOf =
	(deps: Pick<Deps, 'spend'>) =>
	(cap: number, spent: number): Allowance =>
		deps.spend.allowance(cap, spent);

// What the Session runner runs a piece of the build's work on: the run's seams, and the worktree it puts back between Tries.
export const runnerOf = (deps: Deps, setup: Pick<Setup, 'signal'>, tree: Worktree): Runner => ({
	newId: deps.newId,
	say: deps.say,
	sleep: deps.sleep,
	now: deps.now,
	allowance: allowanceOf(deps),
	...(setup.signal === undefined ? {} : { signal: setup.signal }),
	tree: { revert: (commit) => tree.revert(commit), restore: (mark) => tree.restore(mark) }
});

// How a fix or Quick round's Session ended, for the ledger: one that gave up, and so did one the Session reported failing or a person stopped, is named a round that gave up in its words, but the line says what really ended it.
export const fixRoundEnd = (kind: 'fixed' | 'gaveUp' | 'failed' | 'aborted'): SessionEnd => {
	switch (kind) {
		case 'fixed':
			return 'done';
		case 'failed':
			return 'failed';
		case 'aborted':
			return 'stopped';
		case 'gaveUp':
			return 'gaveUp';
	}
};

// What the fix rounds work with: the run's seams and worktree, and how the run shows and logs a round.
export interface FixContext {
	readonly deps: Deps;
	readonly setup: Setup;
	readonly tree: Worktree;
	readonly building: (
		ticket: ItemId | null,
		session: string,
		rounds: { readonly round: number; readonly rounds: number },
		attempt?: number
	) => void;
	// shows a Quick round, which resumes the same Session as a fix round does
	readonly quicking: (
		ticket: ItemId | null,
		session: string,
		rounds: { readonly round: number; readonly rounds: number },
		attempt?: number
	) => void;
	readonly log: (entry: LogEntry, work: Work) => void;
	// shows the check run again before the first fix round, which is no Session and no round
	readonly rerunning: (ticket: ItemId | null, session: string) => void;
	// whether the run reran setup for a red check that named no failing test yet; left out where no run counts it (a revisit pass's fix), which reruns none
	readonly setupAgain?: { used: boolean };
	// writes the Feature's Logbook
	readonly note: Note;
	// runs every check of the work, and logs each: the build's, or the pass's over an open draft
	readonly checks: BranchCheck;
}

// Whether a file the Feature changed is where a failing test lives; a test whose file the name does not give is taken to be in one, as nothing says it is not.
export const inChange = (test: string, changed: ReadonlySet<string>): boolean => {
	const file = testFile(test);
	return file === undefined || changed.has(file);
};

// The check on a piece of work. A Ticket's own (its build and fix rounds, and a Step after it) or a Step after all Tickets that runs before the Workflow's `changelog` Step (`ticketCheck`) gets the mark that tells the repo's check no Step has yet written the Feature's Changelog entry (src/ticket-check.ts).
const checkedWork = (o: FixWork, run: CheckedWork['run']): CheckedWork => ({
	run,
	ticket: o.ticket,
	session: o.sessionId,
	forTicket:
		o.ticketCheck === true || (o.ticket !== null && (o.of.kind === 'build' || o.of.kind === 'step'))
});

const checkWork = (ctx: FixContext, o: FixWork, run: CheckedWork['run']): Promise<CheckResult> =>
	ctx.checks.run(checkedWork(o, run));

// A red check that names no failing test, before any fix round, when the repo has a `setup` command: setup runs again in the worktree, outside the sandbox, and then the check. A check that fails on dependencies that are missing or half installed fails before it names a test, and the same way whatever the Feature's code holds, and no fix round can mend it, as a Session has no network. Nightjar matches no error text: the rerun's result tells the worktree's fault from the code's. A green check is the worktree's fault mended and the fix rounds never run; a red one is the code's, and they go on as they always did. A check that names a failing test is the Flake re-run's and the Base run's to judge, one that fails for a missing package too. Once per run (`ctx.setupAgain`), none for a check that could not run, a repo with no `setup`, or a context with no run to count it in. The time counts toward the run's, as it passes on its clock, and no Session is charged. A setup that fails here is thrown as a SetupFailure, the machine's, before any fix round.
async function rerunSetupFirst(
	ctx: FixContext,
	o: FixWork,
	check: CheckResult
): Promise<{ readonly check: CheckResult; readonly halt?: Halt }> {
	const { deps, setup, tree, setupAgain } = ctx;
	const command = setup.setupCommand;
	if (setupAgain === undefined || setupAgain.used || command === undefined) return { check };
	if (check.ok || check.broken === true || named(check)) return { check };
	setupAgain.used = true;
	const at = { ...(o.ticket === null ? {} : { ticket: o.ticket }), session: o.sessionId };
	deps.say(
		`${o.name}: the check fails and names no failing test, running setup again before any fix round: ${command}`
	);
	// a stop by a person may come while either command runs, and ends the run: what it cut short is no fault
	const stopped = () => setup.signal?.aborted === true;
	const got = await deps.runSetup(command, tree.at.folder, envOf(setup));
	ctx.checks.setupRan();
	if (stopped()) return { check, halt: { kind: 'aborted' } };
	if (!got.ok) {
		ctx.note({ kind: 'setup', command, ok: false, again: 'check', ...at });
		throw new SetupFailure(
			`the setup command \`${command}\` could not run again, since the check failed and no fix round can reinstall\n${got.tail}`,
			{ command, folder: tree.at.folder }
		);
	}
	await tree.markSetUp();
	deps.say(`${o.name}: setup ran again, running the check again`);
	ctx.rerunning(o.ticket, o.sessionId);
	const again = await checkWork(ctx, o, 'afterSetup');
	ctx.note({
		kind: 'setup',
		command,
		ok: true,
		again: 'check',
		...(stopped() ? {} : { checkAfter: again.ok ? 'green' : 'red' }),
		...at
	});
	if (stopped()) return { check: again, halt: { kind: 'aborted' } };
	return { check: again };
}

// The check run once more on the same commit when it is red on failing tests, none in a file the Feature changed: a failure the Feature cannot have caused may be a flake. Nightjar has only the check command, so it is the whole check, on the Feature's commit. `failing` are the tests it asks about, the check's own but for the Base failures already known, and `changed` the files the Feature's branch changes. `outside` is the re-run's failing tests outside the change when it stays red, which the fix rounds tell the Session; `flaky` when it is green.
async function rerunBeforeFixing(
	ctx: FixContext,
	o: FixWork,
	check: CheckResult,
	failing: readonly string[],
	changed: ReadonlySet<string>
): Promise<{
	readonly check: CheckResult;
	readonly outside: readonly string[];
	readonly flaky?: readonly string[];
	readonly halt?: Halt;
}> {
	const { deps, setup } = ctx;
	if (check.ok || check.broken === true || failing.length === 0) return { check, outside: [] };
	if (failing.some((test) => inChange(test, changed))) return { check, outside: [] };
	deps.say(`${o.name}: the check fails outside the Feature's change, running it again`);
	ctx.rerunning(o.ticket, o.sessionId);
	const again = await checkWork(ctx, o, 'flakeRerun');
	if (setup.signal?.aborted === true)
		return { check: again, outside: [], halt: { kind: 'aborted' } };
	if (again.ok) {
		ctx.note({
			kind: 'flaky',
			tests: [...failing],
			...(o.ticket === null ? {} : { ticket: o.ticket }),
			session: o.sessionId
		});
		return { check: again, outside: [], flaky: failing };
	}
	// the tests the fix rounds were handed as outside the change: the re-run's own, which is the report they get
	const outside = (again.failing ?? []).filter((test) => !inChange(test, changed));
	return { check: again, outside };
}

// What a check red only on Base failures ends as, and one skipped on files already green: passed, with no fix round.
const GREEN: CheckResult = { ok: true, tail: '' };

// The failing tests split by a Base run and the files the Feature's branch changes (docs/adr/0070): `red`, the Base failures, which the base fails too and which are outside those files; `own`, the rest, the Feature's; and `ownRed`, those of `own` the base fails too, which nothing excuses as they are inside those files. A test is the base's too only under the very same name.
export function byBase(
	failing: readonly string[],
	run: BaseRun | null,
	changed: ReadonlySet<string>
): { red: string[]; own: string[]; ownRed: string[] } {
	const base = new Set(run?.outcome === 'red' ? run.tests : []);
	const onBase = (test: string) => base.has(test);
	const excused = (test: string) => onBase(test) && !inChange(test, changed);
	const own = failing.filter((test) => !excused(test));
	return { red: failing.filter(excused), own, ownRed: own.filter(onBase) };
}

// The work `setup` is for, as it asks for a Base run; `waiting` is told what it waits for meanwhile.
export const askerOf = (
	setup: Pick<Setup, 'env' | 'portEnv' | 'signal'>,
	waiting?: TellWait
): BaseAsker => ({
	env: envOf(setup),
	signal: setup.signal,
	waiting
});

// The check once on `commit`, in the base worktree, outside the sandbox (ADR 0005): setup first when the worktree is fresh or a file setup installs from changed, and then the check in one of the run's Turns, which setup takes none of. It gets no re-run, so a test the base fails once is the base's. Each command runs for work that still waits for the answer (`by`); with none left it throws LeftLine, and what has not started never does.
export async function checkBase(
	deps: Pick<Deps, 'openBaseWorktree' | 'runSetup' | 'runCheck' | 'turns' | 'say'>,
	setup: Setup,
	commit: string,
	by: BaseRunFor
): Promise<BaseRun> {
	const none = (reason: 'setup' | 'broken' | 'unnamed'): BaseRun => ({
		base: commit,
		outcome: 'none',
		reason
	});
	const short = commit.slice(0, 9);
	let tree;
	try {
		tree = await deps.openBaseWorktree(setup.root, setup.worktrees, commit, setup.env);
	} catch (fault) {
		if (!(fault instanceof GitFailure)) throw fault;
		deps.say(`base ${short}: the base worktree could not open: ${fault.message}`);
		return none('broken');
	}
	const { folder } = tree.at;
	const command = setup.setupCommand;
	if (command !== undefined && (await tree.setupStatus()) !== 'done') {
		deps.say(`base ${short}: setup: ${command}`);
		const got = await by.as((env) => deps.runSetup(command, folder, env));
		if (!got.ok) return none('setup');
		await tree.markSetUp();
	}
	const check = await inTurn(
		deps.turns,
		{ kind: 'baseWorktree', signal: by.unasked },
		'baseRun',
		by.waits,
		() => {
			deps.say(`base ${short}: running the check on the base`);
			return by.as((env) => deps.runCheck(setup.check, folder, env));
		}
	);
	if (check.ok) return { base: commit, outcome: 'green' };
	if (check.broken === true) return none('broken');
	const failing = check.failing ?? [];
	return failing.length === 0 ? none('unnamed') : { base: commit, outcome: 'red', tests: failing };
}

// A piece of work's checks judged by the Base run of the base commit its branch holds (docs/adr/0029): a check red only on Base failures passes, none of them in a file the Feature's branch changed (docs/adr/0070), and the Logbook records the first answer the work gets.
class BaseJudge {
	private commit: string | null = null;
	// the Base run the work's checks are judged by, once it has one
	run: BaseRun | null = null;
	// the files the Feature's branch changes, as they stood at the last check that named failing tests
	changed: ReadonlySet<string> = new Set();

	constructor(
		private readonly ctx: FixContext,
		private readonly o: FixWork
	) {}

	private async baseCommit(): Promise<string> {
		this.commit ??= await this.ctx.tree.baseCommit();
		return this.commit;
	}

	// Takes up a check that names failing tests: the files the branch changes by now, and a Base run another Ticket or Feature recorded with Base failures for the branch's base commit.
	async take(check: CheckResult): Promise<void> {
		if (!named(check)) return;
		this.changed = new Set(await this.ctx.tree.branchFiles());
		if (this.run !== null) return;
		const got = this.ctx.deps.baseRuns.recorded(await this.baseCommit());
		if (got?.outcome !== 'red') return;
		this.run = got;
		this.note(check, true);
	}

	// The Base run of the branch's base commit: the one recorded or in flight, else one run now. None when the work is stopped first, which each caller looks at next.
	async ask(check: CheckResult): Promise<void> {
		const { deps, setup } = this.ctx;
		const commit = await this.baseCommit();
		// its commands are timed, so no wait for the base worktree or a Turn is counted; a Base run another ask started is not timed here
		let durationMs: number | undefined;
		const timed = (by: BaseRunFor): BaseRunFor => ({
			...by,
			as: (command) =>
				by.as(async (env) => {
					const began = deps.now().getTime();
					try {
						return await command(env);
					} finally {
						durationMs = (durationMs ?? 0) + deps.now().getTime() - began;
					}
				})
		});
		const got = await deps.baseRuns.of(
			commit,
			(by) => checkBase(deps, setup, commit, timed(by)),
			askerOf(setup, this.ctx.checks.waits)
		);
		if (got === null) return;
		this.run = got.run;
		this.note(check, got.shared, durationMs);
	}

	// Whether only the base can tell whose a red check is: it has not been asked, and every failing test is outside the change. A failing test inside it is the Feature's whatever the base says, so the base is not run for one.
	due(check: CheckResult): boolean {
		return (
			this.run === null &&
			named(check) &&
			(check.failing ?? []).every((test) => !inChange(test, this.changed))
		);
	}

	split(check: CheckResult): ReturnType<typeof byBase> {
		return byBase(check.failing ?? [], this.run, this.changed);
	}

	// Red only on Base failures, which passes the check.
	passes(check: CheckResult): boolean {
		return named(check) && this.run?.outcome === 'red' && this.split(check).own.length === 0;
	}

	// Whether the base answered: it passes or fails each test.
	get answered(): boolean {
		return this.run !== null && this.run.outcome !== 'none';
	}

	// The check passed on Base failures: what the work's end carries.
	failures(check: CheckResult): BaseFailures {
		return { commit: this.run?.base ?? '', tests: this.split(check).red };
	}

	// The Feature's own failing tests the base fails too, for the end of work left red on one.
	ownFailures(check: CheckResult): { readonly ownOnBase?: BaseFailures } {
		const { ownRed } = this.split(check);
		return this.run === null || ownRed.length === 0
			? {}
			: { ownOnBase: { commit: this.run.base, tests: ownRed } };
	}

	// Of `tests`, the ones outside the change that the base does not fail too.
	passedByBase(tests: readonly string[]): string[] {
		return byBase(tests, this.run, this.changed).own.filter((t) => !inChange(t, this.changed));
	}

	// Whether two red checks fail the Feature's own tests alike, the Base failures aside.
	sameOwn(a: CheckResult, b: CheckResult): boolean {
		const key = (c: CheckResult) => this.split(c).own.sort().join('\n');
		return named(a) && named(b) && key(a) === key(b);
	}

	private noted = false;

	private note(check: CheckResult, shared: boolean, durationMs?: number): void {
		const run = this.run;
		if (this.noted || run === null) return;
		this.noted = true;
		const { red } = this.split(check);
		this.ctx.note({
			kind: 'baseRun',
			base: run.base,
			outcome: run.outcome,
			...(run.outcome === 'none' ? { reason: run.reason } : {}),
			tests: run.outcome === 'red' ? [...run.tests] : [],
			verdicts:
				run.outcome === 'none'
					? []
					: (check.failing ?? []).map((test) => ({
							test,
							on: red.includes(test) ? ('base' as const) : ('feature' as const)
						})),
			shared,
			...(durationMs === undefined ? {} : { durationMs }),
			...(this.o.ticket === null ? {} : { ticket: this.o.ticket }),
			session: this.o.sessionId
		});
	}
}

// A red check that ran and names its failing tests.
export const named = (check: CheckResult): boolean =>
	!check.ok && check.broken !== true && (check.failing ?? []).length > 0;

// The check's result on a piece of work that was halted before the check ran; no caller reads it, as each looks at the halt first.
const NOT_RUN: CheckResult = { ok: false, tail: 'the check did not run' };

// Fix rounds while the check fails, each in the session that built the work; `cap` is the most the whole piece of work may cost. After every Session the check follows (the work's own, and each fix round) factory.json's quickCheck runs first, a red one starting a Quick round in that Session and skipping the check that time; at most limits.quickRounds Quick rounds run on the whole piece of work, and none counts as a fix round. A Session that left every file as the build's last green check found it gets neither (src/branch-check.ts). A `check` already run on the work is taken as it is; left out, the quick command and the check run first.
export async function fixUntilGreen(ctx: FixContext, o: FixWork): Promise<FixEnd> {
	const { deps, setup, tree } = ctx;
	const { limits } = setup;
	const allowance = allowanceOf(deps);
	const summaries: string[] = [];
	// what the Quick and fix rounds named as their Assumptions, in the order they ran
	const assumptions: string[] = [];
	const work: Work = o.of.kind === 'step' ? 'steps' : 'fix';
	let { spent } = o;
	// the Quick rounds that began on this piece of work, which its limit counts; a resumed piece of work goes on from those before its cut
	let quickRounds = o.resumed?.quickRounds ?? 0;
	// the quick command's last output, when its Quick rounds left it red and the check ran anyway: the next fix round's report starts with it
	let lead: string | undefined;
	// the quick command and its Quick rounds, then the check; neither on files the build's last check already found green
	const quickThenCheck = async (): Promise<{ check: CheckResult; halt?: Halt }> => {
		if (await ctx.checks.skips(checkedWork(o, 'work'), o.name)) return { check: GREEN };
		const quick = await quickUntilGreen(ctx, { ...o, spent }, quickRounds);
		({ spent, rounds: quickRounds } = quick);
		summaries.push(...quick.summaries);
		assumptions.push(...quick.assumptions);
		if (quick.halt !== undefined) return { check: NOT_RUN, halt: quick.halt };
		lead = quickLead(quick, setup.quickCheck);
		return { check: await checkWork(ctx, o, 'work') };
	};
	let check: CheckResult;
	if (o.check !== undefined) {
		check = o.check;
	} else {
		const first = await quickThenCheck();
		if (first.halt !== undefined) {
			const rounds = o.resumed?.rounds ?? 0;
			return {
				check: first.check,
				spent,
				summaries,
				assumptions,
				rounds,
				quickRounds,
				halt: first.halt
			};
		}
		check = first.check;
	}
	// a red check that names no failing test may be the worktree's fault: setup runs again, and the check, before any fix round
	const reinstalled = await rerunSetupFirst(ctx, o, check);
	check = reinstalled.check;
	if (reinstalled.halt !== undefined) {
		const rounds = o.resumed?.rounds ?? 0;
		return {
			check,
			spent,
			summaries,
			assumptions,
			rounds,
			quickRounds,
			halt: reinstalled.halt
		};
	}
	// the fix rounds that began, one that gave up too; a resumed piece of work goes on from those before its cut
	let rounds = o.resumed?.rounds ?? 0;
	// the limit that ended them with the check red, when one did
	let cause: FixStop['cause'] | undefined;
	// set when a round's Session could not be resumed, which ends them too
	let lost: Pick<FixEnd, 'notResumed'> = {};
	// the Base failures of the branch's base commit, once known, pass a check red only on them
	const judge = new BaseJudge(ctx, o);
	const passed = (on: CheckResult): FixEnd => ({
		check: GREEN,
		spent,
		summaries,
		rounds,
		base: judge.failures(on)
	});
	await judge.take(check);
	if (judge.passes(check)) return passed(check);
	// a failure outside the Feature's change may be a flake: the check runs once more before any round is spent
	const reran = await rerunBeforeFixing(ctx, o, check, judge.split(check).own, judge.changed);
	if (reran.halt !== undefined) {
		return {
			check: reran.check,
			spent,
			summaries,
			assumptions,
			rounds,
			quickRounds,
			halt: reran.halt
		};
	}
	if (reran.flaky !== undefined) {
		return {
			check: reran.check,
			spent,
			summaries,
			assumptions,
			rounds,
			quickRounds,
			flaky: reran.flaky
		};
	}
	check = reran.check;
	await judge.take(check);
	// a re-run still red only outside the change is checked on the base, which tells whose each failing test is
	if (judge.due(check)) {
		await judge.ask(check);
		if (setup.signal?.aborted === true)
			return { check, spent, summaries, rounds, halt: { kind: 'aborted' } };
	}
	if (judge.passes(check)) return passed(check);
	// a check that could not run gets no fix round: no Session can mend the machine
	for (let round = rounds + 1; !check.ok && check.broken !== true; round += 1) {
		if (round > limits.fixRounds) {
			cause = 'round count';
			break;
		}
		const { usd: budget, enough } = allowance(o.cap, spent);
		if (!enough) {
			cause = 'money cap';
			break;
		}
		const minutes = minutesLeft(deps.now, o.deadline);
		if (minutes !== undefined && minutes <= 0) break;
		rounds = round;
		deps.say(`${o.name}: the check fails, fix round ${String(round)}`);
		// the report starts with the quick output that stayed red before this check, when it did
		const report = lead === undefined ? check.tail : `${lead}\n\n${check.tail}`;
		ctx.note({
			kind: 'checkRed',
			report,
			round,
			rounds: limits.fixRounds,
			...(o.ticket === null ? {} : { ticket: o.ticket }),
			session: o.sessionId
		});
		// a Try after a Passing fault starts again from what the build and the rounds before left
		const mark = await tree.snapshot();
		const { red, ownRed } = judge.split(check);
		const onBase = judge.answered
			? { onBase: { red, ...(ownRed.length === 0 ? {} : { ownRed }) } }
			: {};
		// the tests outside the Feature's change that this round's red check fails: with the base's answer, the ones it passes, which the Session's change caused, a round before this one's too; without one, those that stayed red on the re-run, for the Session to fix only if its change caused them
		const failing = check.failing ?? [];
		const stayed = new Set(reran.outside);
		const outside = judge.passedByBase(
			judge.answered ? failing : failing.filter((test) => stayed.has(test))
		);
		const { answer: got, usd } = await runSession<FixOutcome>(runnerOf(deps, setup, tree), {
			name: o.name,
			start: { kind: 'resume', sessionId: o.sessionId },
			reset: { to: 'snapshot', mark },
			usd: budget,
			...(o.deadline === undefined ? {} : { deadline: o.deadline() }),
			line: { step: 'fix', ticket: o.ticket },
			building: (sessionId, attempt) =>
				ctx.building(o.ticket, sessionId, { round, rounds: limits.fixRounds }, attempt),
			request: (t) =>
				deps.codingAgent.fix({
					kind: 'fix',
					at: tree.at,
					of: o.of,
					resume: t.sessionId,
					round,
					tail: report,
					...wholeOf(check),
					...(outside.length === 0 ? {} : { outside }),
					...onBase,
					budgetUsd: t.budgetUsd,
					...(t.minutes === undefined ? {} : { minutes: t.minutes })
				}),
			// the ledger names a fix round that failed or was stopped as one that gave up
			outcome: (answer, retried) => {
				if (answer.kind === 'paused') return { outcome: `paused: ${answer.why}`, end: 'paused' };
				if (answer.kind === 'failed' && retried)
					return { outcome: `failed: ${answer.why}`, end: 'failed' };
				// the ledger names a fix round that failed or was stopped as one that gave up
				return {
					outcome: `round ${String(round)}${answer.kind === 'fixed' ? '' : ' gave up'}`,
					end: fixRoundEnd(answer.kind)
				};
			},
			log: (entry) => {
				ctx.log(entry, work);
			}
		});
		spent += usd;
		if (got.kind === 'paused') {
			return {
				check,
				spent,
				summaries,
				assumptions,
				rounds,
				quickRounds,
				halt: { kind: 'paused', why: got.why, ...pauseFacts(got) }
			};
		}
		if (got.kind === 'aborted') {
			return {
				check,
				spent,
				summaries,
				assumptions,
				rounds,
				quickRounds,
				halt: { kind: 'aborted' }
			};
		}
		if (got.kind === 'failed' && got.notResumed === true) lost = { notResumed: true };
		if (got.kind !== 'fixed') break;
		summaries.push(got.summary);
		assumptions.push(...(got.assumptions ?? []));
		const before = check;
		// the fix round's own work gets the quick command first, as the work it follows did
		const after = await quickThenCheck();
		if (after.halt !== undefined) {
			return { check, spent, summaries, assumptions, rounds, quickRounds, halt: after.halt };
		}
		check = after.check;
		await judge.take(check);
		// a round that left the check red only outside the change is judged as the work before any round is, whether or not another build had the base's answer on record; the fix rounds began on more than a flake, so no re-run comes first
		if (judge.due(check) && setup.signal?.aborted !== true) await judge.ask(check);
		// a stop while a command ran, which no Session reports
		if (setup.signal?.aborted === true) break;
		if (judge.passes(check)) return passed(check);
		// a round that leaves the failure the round before left changed nothing a further round could build on; with Base failures, only the Feature's own tests count
		if (judge.run?.outcome === 'red' ? judge.sameOwn(before, check) : sameFailure(before, check)) {
			cause = 'same failure';
			break;
		}
	}
	// a stop during the check, which no Session reports
	if (setup.signal?.aborted === true) {
		return { check, spent, summaries, assumptions, rounds, quickRounds, halt: { kind: 'aborted' } };
	}
	const own = judge.ownFailures(check);
	if (cause === undefined)
		return { check, spent, summaries, assumptions, rounds, quickRounds, ...own, ...lost };
	// the limit that ended the rounds is one value, told alike to the Logbook here and, through the end, to the draft and the Status note
	const stop: FixStop = { cause, rounds, limit: limits.fixRounds, spent, cap: o.cap };
	ctx.note({
		kind: 'fixStopped',
		...stop,
		...(o.ticket === null ? {} : { ticket: o.ticket }),
		session: o.sessionId
	});
	return { check, spent, summaries, assumptions, rounds, quickRounds, stop, ...own };
}

// What the Quick rounds work on: a piece of work's Session, which a Session's work or a fix round has just changed.
type QuickWork = Omit<FixWork, 'check' | 'stepRound'>;

// How the Quick rounds ended: what the work has spent, each round's summary, how many Quick rounds the piece of work has had in all, and the quick command's last result when the check runs with it still red.
interface QuickEnd {
	readonly spent: number;
	readonly summaries: readonly string[];
	// the Assumptions the rounds named, in order
	readonly assumptions: readonly string[];
	readonly rounds: number;
	readonly red?: CheckResult;
	readonly halt?: Halt;
}

// Quick rounds while factory.json's quickCheck fails, each in the Session that did the work, before the check runs: the work as a whole gets at most limits.quickRounds, of which `had` have run (after earlier Sessions of it), each started only while the work's `cap` allows, and none counted as a fix round. With no quickCheck, none: the check runs as it always did.
export async function quickUntilGreen(
	ctx: FixContext,
	o: QuickWork,
	had: number
): Promise<QuickEnd> {
	const { deps, setup, tree } = ctx;
	const command = setup.quickCheck;
	const allowance = allowanceOf(deps);
	const summaries: string[] = [];
	const assumptions: string[] = [];
	// a Step's Quick rounds add to the Step round's cost, as its fix rounds do
	const work: Work = o.of.kind === 'step' ? 'steps' : 'quick';
	let { spent } = o;
	let rounds = had;
	if (command === undefined) return { spent, summaries, assumptions, rounds };
	for (;;) {
		const round = rounds + 1;
		const quick = await deps.runQuick(command, tree.at.folder, envOf(setup));
		if (setup.signal?.aborted === true) {
			return { spent, summaries, assumptions, rounds, halt: { kind: 'aborted' } };
		}
		// a quick command that could not run is the machine's to mend, not a Session's: the check runs as it would without one
		if (quick.ok || quick.broken === true) return { spent, summaries, assumptions, rounds };
		// still red after its rounds, out of money or out of time: the check runs anyway, and its fix rounds see this output first
		const ran = { spent, summaries, assumptions, rounds, red: quick };
		if (round > setup.limits.quickRounds) return ran;
		const { usd: budget, enough } = allowance(o.cap, spent);
		if (!enough) return ran;
		const minutes = minutesLeft(deps.now, o.deadline);
		if (minutes !== undefined && minutes <= 0) return ran;
		rounds = round;
		deps.say(`${o.name}: the quick check fails, Quick round ${String(round)}`);
		ctx.note({
			kind: 'quickRed',
			command,
			report: quick.tail,
			round,
			rounds: setup.limits.quickRounds,
			...(o.ticket === null ? {} : { ticket: o.ticket }),
			session: o.sessionId
		});
		// a Try after a Passing fault starts again from what the work and the rounds before left
		const mark = await tree.snapshot();
		const { answer: got, usd } = await runSession<FixOutcome>(runnerOf(deps, setup, tree), {
			name: o.name,
			start: { kind: 'resume', sessionId: o.sessionId },
			reset: { to: 'snapshot', mark },
			usd: budget,
			...(o.deadline === undefined ? {} : { deadline: o.deadline() }),
			line: { step: 'quick', ticket: o.ticket },
			building: (sessionId, attempt) =>
				ctx.quicking(o.ticket, sessionId, { round, rounds: setup.limits.quickRounds }, attempt),
			request: (t) =>
				deps.codingAgent.fix({
					kind: 'fix',
					at: tree.at,
					of: o.of,
					resume: t.sessionId,
					round,
					tail: quick.tail,
					...wholeOf(quick),
					quick: command,
					budgetUsd: t.budgetUsd,
					...(t.minutes === undefined ? {} : { minutes: t.minutes })
				}),
			outcome: (answer, retried) => {
				if (answer.kind === 'paused') return { outcome: `paused: ${answer.why}`, end: 'paused' };
				if (answer.kind === 'failed' && retried)
					return { outcome: `failed: ${answer.why}`, end: 'failed' };
				// the ledger names a fix round that failed or was stopped as one that gave up
				return {
					outcome: `quick round ${String(round)}${answer.kind === 'fixed' ? '' : ' gave up'}`,
					end: fixRoundEnd(answer.kind)
				};
			},
			log: (entry) => {
				ctx.log(entry, work);
			}
		});
		spent += usd;
		if (got.kind === 'paused') {
			return {
				spent,
				summaries,
				assumptions,
				rounds,
				halt: { kind: 'paused', why: got.why, ...pauseFacts(got) }
			};
		}
		if (got.kind === 'aborted') {
			return { spent, summaries, assumptions, rounds, halt: { kind: 'aborted' } };
		}
		// a round that gave up leaves the work to the check and its fix rounds
		if (got.kind !== 'fixed') return { spent, summaries, assumptions, rounds, red: quick };
		summaries.push(got.summary);
		assumptions.push(...(got.assumptions ?? []));
	}
}

// The file holding a red result's whole output, for the round that reads its report: only when the report cut the output and the whole of it was saved, as a round that can read it all in the report needs no Helper for it.
const wholeOf = (red: CheckResult): { whole?: string } =>
	red.cut === true && red.saved !== undefined ? { whole: red.saved } : {};

// What the next fix round's report starts with: after Quick rounds that left the quick command, `quick`, still red, its last output.
function quickLead(end: QuickEnd, quick: string | undefined): string | undefined {
	if (end.red === undefined || quick === undefined) return undefined;
	return quickSection(quick, end.red.tail);
}

// Whether two red checks are the same failure by their fingerprints; a check with none (green, or one that could not run) is never the same as another.
const sameFailure = (a: CheckResult, b: CheckResult): boolean =>
	!a.ok &&
	!b.ok &&
	b.broken !== true &&
	a.fingerprint !== undefined &&
	a.fingerprint === b.fingerprint;

// What is left of the minutes before `deadline`; nothing for work without one.
const minutesLeft = (now: () => Date, deadline: FixWork['deadline']) =>
	deadline === undefined ? undefined : (deadline() - now().getTime()) / 60_000;
