// Workflows (GLOSSARY.md): which one a Feature picks, how its Steps run, and what they leave for the pull request.
import type { BaseFailures } from './base-run.js';
import { excuseIn } from './changelog.js';
import type { CheckResult } from './check.js';
import {
	envOf,
	pauseFacts,
	type CodingAgent,
	type Ended,
	type Fixing,
	type ModelEffort,
	type StepOutcome
} from './coding-agent.js';
import { DEFAULT_ROUNDS, promptFileOf, type Config } from './config.js';
import { keepsWork, type CutState } from './cut.js';
import type { FixStop } from './fix-stop.js';
import { DAILY_LIMIT } from './limit.js';
import type { Env } from './git.js';
import type { Refusal } from './hand-back.js';
import { runSession } from './session-runner.js';
import { readTemplate } from './template.js';
import type { Allowance, LogEntry } from './spend.js';
import type { Serve, Served } from './serve.js';
import type { StepVerdict } from './step-standing.js';
import type { Feature, ItemId, Ticket } from './tracker.js';
import type { Worktree } from './worktree.js';

export type WorkflowConfig = NonNullable<Config['workflows']>[string];
export type StepConfig = WorkflowConfig['steps'][number];
export type StepPoint = StepConfig['point'];

// A Step as the status file and the Logbook name it: its name, its point, and for a Step with an `until` the most rounds it may run.
export const shownStep = (s: StepConfig) => ({
	name: s.name,
	point: s.point,
	...(s.until === undefined ? {} : { rounds: s.maxRounds ?? DEFAULT_ROUNDS })
});

// The name of the Step after all Tickets that writes the Feature's Changelog entry (docs/agents/changelog.md).
export const CHANGELOG_STEP = 'changelog';

// Whether `step` runs before its Workflow's `changelog` Step, which writes the Feature's Changelog entry: an afterEachTicket Step, or an afterAllTickets Step listed ahead of it. Its check is then a Ticket's (src/ticket-check.ts), as the entry is not written yet.
export function beforeChangelog(steps: readonly StepConfig[], step: StepConfig): boolean {
	const at = steps.findIndex((s) => s.name === CHANGELOG_STEP && s.point === 'afterAllTickets');
	if (at < 0) return false;
	return step.point === 'afterEachTicket' || steps.indexOf(step) < at;
}

// A Feature's own `**Workflow:**` line, as written; the bold is optional.
export function workflowLine(body: string): string | undefined {
	const match = /^(?:\*\*)?Workflow:(?:\*\*)?[ \t]*([^*\s].*?)\s*$/im.exec(body);
	return match?.[1]?.replace(/^`(.*)`$/, '$1').trim() || undefined;
}

export type Chosen =
	| { readonly kind: 'none' }
	| { readonly kind: 'workflow'; readonly name: string; readonly workflow: WorkflowConfig }
	// the Feature cannot be built; `why` is recorded on it, and `unusable` is what the comment says to change
	| ({ readonly kind: 'refused' } & Refusal);

export interface WorkflowSettings {
	readonly workflows?: Readonly<Record<string, WorkflowConfig>>;
	readonly defaultWorkflow?: string;
	// Workflows that cannot run on this machine, by name, with the reason
	readonly brokenWorkflows?: Readonly<Record<string, string>>;
}

export function chooseWorkflow(settings: WorkflowSettings, body: string): Chosen {
	const known = Object.keys(settings.workflows ?? {});
	const asked = workflowLine(body);
	const name =
		asked === undefined
			? settings.defaultWorkflow
			: (known.find((n) => n === asked) ??
				known.find((n) => n.toLowerCase() === asked.toLowerCase()));
	if (asked === undefined && name === undefined) return { kind: 'none' };
	const workflow = name === undefined ? undefined : settings.workflows?.[name];
	if (name === undefined || workflow === undefined) {
		const list =
			known.length === 0 ? 'factory.json names none' : known.map((n) => `\`${n}\``).join(', ');
		return {
			kind: 'refused',
			why: `its \`**Workflow:**\` line names \`${asked ?? ''}\`, which is no Workflow. The Workflows known: ${list}.`,
			unusable: { kind: 'workflow', named: asked ?? name ?? '', known }
		};
	}
	const broken = settings.brokenWorkflows?.[name];
	if (broken !== undefined) {
		return {
			kind: 'refused',
			why: `the Workflow \`${name}\` cannot run: ${broken}`,
			unusable: {
				kind: 'brokenWorkflow',
				named: name,
				said: broken,
				others: known.filter((n) => settings.brokenWorkflows?.[n] === undefined)
			}
		};
	}
	return { kind: 'workflow', name, workflow };
}

// Why a Source's template cannot build: its `**Workflow:**` line names a Workflow `settings` does not define, matched as a build matches it. Null when the template names none, names one that is defined, or cannot be read (`templateFaults` says that).
export function templateWorkflowFault(
	root: string,
	template: string,
	settings: WorkflowSettings
): string | null {
	let text: string;
	try {
		text = readTemplate(root, template);
	} catch {
		return null;
	}
	if (workflowLine(text) === undefined) return null;
	// only the Workflow the line names is asked about: a default Workflow and a broken one are the build's to say
	const chosen = chooseWorkflow({ workflows: settings.workflows ?? {} }, text);
	return chosen.kind === 'refused' ? `template ${template}: ${chosen.why}` : null;
}

// The model and effort a Feature's chosen Workflow sets, which its Sessions take in place of the repo's defaults, key by key; ready to spread into a request, and empty on no Workflow or one that sets neither.
export function workflowDefaults(workflow: Pick<WorkflowConfig, 'model' | 'effort'> | undefined): {
	readonly workflowDefaults?: ModelEffort;
} {
	const model = workflow?.model;
	const effort = workflow?.effort;
	if (model === undefined && effort === undefined) return {};
	return {
		workflowDefaults: {
			...(model === undefined ? {} : { model }),
			...(effort === undefined ? {} : { effort })
		}
	};
}

// A Step as it runs: with no model or effort of its own, it takes its Workflow's, each key on its own, and only then the repo's defaults.
export function onWorkflow(
	step: StepConfig,
	workflow: Pick<WorkflowConfig, 'model' | 'effort'>
): StepConfig {
	const model = step.model ?? workflow.model;
	const effort = step.effort ?? workflow.effort;
	return {
		...step,
		...(model === undefined ? {} : { model }),
		...(effort === undefined ? {} : { effort })
	};
}

// What a Step is called in a commit trailer, which tells a later run it is done.
export const stepKey = (workflow: string, step: string, ticket: ItemId | null) =>
	`${workflow}/${step}${ticket === null ? '' : ` #${ticket}`}`;

// One place decides what a Step's prompt says, so a Step and `doctor` agree on when an @file is missing; that is the `missing` path.
export async function promptOf(
	prompt: string,
	read: (path: string) => Promise<string | null>
): Promise<{ readonly text: string } | { readonly missing: string }> {
	const path = promptFileOf(prompt);
	if (path === null) return { text: prompt };
	const text = await read(path);
	return text === null ? { missing: path } : { text };
}

// The skills a Step's prompt names with a slash, such as `/some-skill args`.
export function skillsNamed(prompt: string): string[] {
	const names = [
		...prompt.matchAll(/(?<![\w/.:~-])\/([a-z][a-z0-9_-]*(?::[a-z][a-z0-9_-]*)?)(?![\w/.-])/g)
	];
	return [...new Set(names.flatMap((m) => (m[1] ? [m[1]] : [])))];
}

export interface StepReport {
	readonly step: StepConfig;
	// the Ticket an afterEachTicket Step ran after
	readonly ticket: ItemId | null;
	// unmet: it ran every round and its `until` still did not hold
	readonly state: 'done' | 'unmet' | 'undone';
	readonly why?: string;
	readonly rounds?: number;
	// what the Step left: what a person must decide when it is done, and what is still to do too when it is unmet
	readonly left: readonly string[];
}

// The items the Steps left, as the pull request's Your move box counts them.
export const leftBySteps = (reports: readonly StepReport[]): number =>
	reports.reduce((n, r) => n + r.left.length, 0);

// The line of the pull request's Workflow section that names the model and effort the Workflow gave its Sessions, or null when it set neither.
function gaveLine(gave: ModelEffort): string | null {
	const parts = [
		...(gave.model === undefined ? [] : [`model \`${gave.model}\``]),
		...(gave.effort === undefined ? [] : [`effort \`${gave.effort}\``])
	];
	if (parts.length === 0) return null;
	return `Built on the Workflow's ${parts.join(' and ')}, save where \`--model\` or \`--effort\`, a Ticket's own line, a Take's model or a Step's own named another. The Review ran on its own.`;
}

// The pull request's section on a Workflow, or null when it ran no Step and set no model or effort.
export function workflowSection(
	name: string,
	reports: readonly StepReport[],
	ref: (id: ItemId) => string,
	gave: ModelEffort = {}
): string | null {
	const settings = gaveLine(gave);
	if (reports.length === 0 && settings === null) return null;
	const lines = reports.map((r) => {
		const where = `\`${r.step.name}\`${r.ticket === null ? '' : ` (after ${ref(r.ticket)})`}`;
		// an item on one line, as a line break in it would end the list
		const left = r.left.map((l) => `\n  - ${l.replaceAll(/\s+/g, ' ').trim()}`).join('');
		if (r.state === 'done') return `- ${where}: done${left && `. Left for you:${left}`}`;
		if (r.state === 'undone')
			return `- ${where}: **not done**, ${r.why ?? 'it did not finish'}; its changes were thrown away`;
		return `- ${where}: its condition (${r.step.until ?? ''}) did not hold after ${String(r.rounds ?? 0)} round${r.rounds === 1 ? '' : 's'}. Left:${left || ' (it listed nothing)'}`;
	});
	const parts = [
		...(settings === null ? [] : [settings]),
		...(lines.length === 0 ? [] : [lines.join('\n')])
	];
	return `## Workflow \`${name}\`\n\n${parts.join('\n\n')}`;
}

// What ends a piece of work before its own end: the run goes on later, or a person stopped it.
export type Halt = Extract<Ended, { kind: 'paused' | 'aborted' }>;

// How the Steps at one point ended: the run goes on, or it halts.
export type StepsEnd = { readonly kind: 'next' } | Halt;

const NEXT: StepsEnd = { kind: 'next' };

// The fix rounds the build loop gives a Ticket, given a Step too: what to fix.
export interface FixWork {
	readonly ticket: ItemId | null;
	// what the run says it is fixing
	readonly name: string;
	readonly sessionId: string;
	// the most the whole piece of work may cost
	readonly cap: number;
	readonly spent: number;
	// the check's result when it already ran on the work as it stands, as after a merge with nothing to resolve; left out after a Session, when the quick command, its Quick rounds and then the check run first
	readonly check?: CheckResult;
	readonly of: Fixing;
	// when the whole piece of work must stop, in epoch milliseconds, asked afresh each time, as it moves on by what the work waits (src/check-wait.ts); left out, only each Session's own minutes hold
	readonly deadline?: () => number;
	// the Step round the fix rounds follow, whose cost they add to; none for any other work
	readonly stepRound?: StepRound;
	// on a piece of work whose Session the usage limit cut off and the build resumed, the fix rounds and Quick rounds that began on it before the cut: the counts go on from them, so the resumed Session spends none
	readonly resumed?: { readonly rounds: number; readonly quickRounds: number };
	// set on a Step after all Tickets that runs before its Workflow's `changelog` Step: its check is marked as a Ticket's is (src/ticket-check.ts), as no entry is written yet
	readonly ticketCheck?: true;
}

// Which Step a ledger line is from, as `workflow/step`, and which of its rounds, for the pull request's Cost section.
export interface StepRound {
	readonly name: string;
	readonly round: number;
}

// How the fix rounds ended: the last check, what the work has spent, and each round's summary, the Quick rounds' too, in the order they ran.
export interface FixEnd {
	// on a halt before the check ran, a stand-in nobody reads
	readonly check: CheckResult;
	readonly spent: number;
	readonly summaries: readonly string[];
	// the Assumptions a build's Quick and fix rounds named, in the order they ran, exact repeats kept; left out by a stand-in that names none
	readonly assumptions?: readonly string[];
	// how many fix rounds ran, one that gave up too; left out by a stand-in that does not count them
	readonly rounds?: number;
	// how many Quick rounds began on the piece of work in all, which a cut Session's note keeps; left out by a stand-in that does not count them
	readonly quickRounds?: number;
	readonly halt?: Halt;
	// the check is still red as a fix round's Session could not be resumed: no later round can run in it
	readonly notResumed?: true;
	// the limit that ended the rounds with the check still red; left out when a round gave up or a deadline ended them, and where the check was green or could not run
	readonly stop?: FixStop;
	// the failing tests the check showed that its re-run on the same commit did not: no fix round ran for them
	readonly flaky?: readonly string[];
	// the check passed on Base failures (docs/adr/0029): its only failing tests were ones the base fails too, and no fix round ran for them
	readonly base?: BaseFailures;
	// the check stayed red on tests the base fails too that are in files the Feature's branch changed, so nothing excused them (docs/adr/0070); left out for none, and when the base has no answer
	readonly ownOnBase?: BaseFailures;
}

// A Step's ledger line, which the build loop dates and files under the Feature.
export type StepLog = LogEntry;

// What of the Feature's worktree the Steps use.
export type StepsTree = Pick<
	Worktree,
	| 'at'
	| 'head'
	| 'notes'
	| 'read'
	| 'diff'
	| 'stepsDone'
	| 'commitStep'
	| 'revert'
	| 'snapshot'
	| 'restore'
>;

export interface StepsSetup {
	readonly check: string;
	readonly env: Env;
	// the reserved ports; the serve command listens on the first
	readonly portEnv?: Readonly<Record<string, string>>;
	// a Step without its own budget runs on a Ticket's, and each round's Tries together on a Ticket's minutes
	readonly limits: { readonly ticketUsd: number; readonly ticketMinutes: number };
}

// What the build loop lends a Workflow's Steps.
export interface StepsRun {
	readonly codingAgent: Pick<CodingAgent, 'step'>;
	readonly serve: Serve;
	readonly newId: () => string;
	// waits between the Tries of a Step round that ended on a Passing fault
	readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
	readonly now: () => Date;
	readonly signal?: AbortSignal;
	readonly say: (line: string) => void;
	readonly setup: StepsSetup;
	readonly feature: Feature;
	// the Feature's built Tickets now, in Build order, as written; none for a Lone issue, which is its own Ticket. Left out, a Step is given none.
	readonly tickets?: () => readonly Ticket[];
	readonly tree: StepsTree;
	readonly fix: (work: FixWork) => Promise<FixEnd>;
	readonly log: (entry: StepLog, of: StepRound) => void;
	// how a Step ended, with the Session that ran it when one did, for the Feature's Logbook
	readonly verdict: (report: StepReport, session?: string) => void;
	// how the Workflow's Steps last ended on the Feature, this run's and those before it, so the pull request a later run writes still lists what a Step it does not run again left; left out, none is known
	readonly ended?: () => readonly StepVerdict[];
	// how a round of a Step with an `until` ended, for the Feature's Logbook: its number, the most rounds the Step may run, whether its condition holds and what is left; left out, none is logged
	readonly roundEnded?: (ended: {
		readonly step: StepConfig;
		// the Ticket an afterEachTicket Step ran after
		readonly ticket: ItemId | null;
		readonly round: number;
		readonly rounds: number;
		readonly holds: boolean;
		readonly left: readonly string[];
		readonly session: string;
	}) => void;
	// tells the status file a Step's round has started, and which Step it is
	readonly building: (
		ticket: ItemId | null,
		session: string,
		rounds: { readonly round: number; readonly rounds: number },
		attempt?: number,
		step?: string
	) => void;
	// why the run pauses before another Session, else null
	readonly dailyPause: () => string | null;
	// what a piece of work that has spent `spent` of its `cap` may still spend
	readonly allowance: (cap: number, spent: number) => Allowance;
	readonly aborted: () => boolean;
	// the key (`stepKey`) of the Step whose Session a run before kept when the usage limit cut it off: the Steps at its point go on from it, as those before it ran in that run; null for none
	readonly heldStep?: () => string | null;
	// that Step's kept Session and the round it was cut in, taken as the Step starts: it goes on in place of a new Session; null when none is kept for `key`
	readonly resume?: (key: string) => Promise<StepCut | null>;
	// puts what that Session left onto an attempt branch when it could not be resumed; the Step then starts again in a new one
	readonly notResumed?: (session: string) => Promise<void>;
	// keeps a Step's Session the usage limit cut off in `round`, with the work it left in the worktree, for the next build to resume
	readonly keep?: (key: string, after: ItemId | null, cut: StepCut) => Promise<void>;
}

// A Step's Session the usage limit cut off, and the round of the Step it was cut in.
export type StepCut = CutState & { readonly round: number };

// A Step thrown away, and why.
interface Undone {
	readonly kind: 'undone';
	readonly why: string;
	// the Session whose work was thrown away; none when the Step never started one
	readonly session?: string;
}

// How one Step of a Workflow ended.
type StepEnd = { readonly kind: 'done' } | Undone | Halt;

// The most of a Feature's diff a Step's or a fresh Pull-check fix's prompt carries; the rest is in git.
export const DIFF_CHARS = 60_000;

// The port a Workflow's serve listens on: the first reserved one; null when the run reserves none.
export function servePort(portEnv: Readonly<Record<string, string>> | undefined): number | null {
	const first = Number(Object.values(portEnv ?? {})[0]);
	return Number.isInteger(first) ? first : null;
}

// One Feature's Workflow, with the Steps its branch holds already, by their trailers.
export async function openWorkflow(
	chosen: { readonly name: string; readonly workflow: WorkflowConfig },
	run: StepsRun
): Promise<WorkflowRun> {
	return new WorkflowRun(chosen.name, chosen.workflow, run, await run.tree.stepsDone());
}

export class WorkflowRun {
	private readonly kept: StepReport[] = [];

	constructor(
		readonly name: string,
		private readonly workflow: WorkflowConfig,
		private readonly run: StepsRun,
		private readonly done: Set<string>
	) {}

	// The Workflow's Steps at one point, in order; a Step that fails is thrown away and the next still runs.
	async runAt(point: StepPoint, ticket: Ticket | null): Promise<StepsEnd> {
		const { run } = this;
		const key = (s: StepConfig) => stepKey(this.name, s.name, ticket?.id ?? null);
		const undone = this.workflow.steps.filter((s) => s.point === point && !this.done.has(key(s)));
		// a Step a kept Session is of goes first: the Steps before it ran in the run that was cut, and one that did not finish was thrown away there
		const held = run.heldStep?.() ?? null;
		const from = undone.findIndex((s) => key(s) === held);
		const todo = from > 0 ? undone.slice(from) : undone;
		if (todo.length === 0) return NEXT;
		const served = await this.serve();
		try {
			for (const step of todo) {
				if (run.aborted()) return { kind: 'aborted' };
				const paused = run.dailyPause();
				if (paused !== null) return { kind: 'paused', why: paused, limit: DAILY_LIMIT };
				const end: StepEnd = served.ok
					? await this.runStep(step, ticket)
					: { kind: 'undone', why: `its serve command failed: ${served.tail}` };
				if (end.kind === 'paused' || end.kind === 'aborted') return end;
				if (end.kind === 'undone') {
					const report: StepReport = {
						step,
						ticket: ticket?.id ?? null,
						state: 'undone',
						why: end.why,
						left: []
					};
					this.kept.push(report);
					run.verdict(report, end.session);
					run.say(`${this.name}/${step.name}: not done, ${end.why}`);
				}
			}
			return NEXT;
		} finally {
			if (served.ok) await served.stop();
		}
	}

	// What the Steps did, from this run and from the branch's commits, for the Tickets `built`; a Step that did not run is listed too.
	reports(built: readonly ItemId[]): StepReport[] {
		const reports = [...this.kept];
		const seen = (step: StepConfig, ticket: ItemId | null) =>
			reports.some((r) => r.step === step && r.ticket === ticket);
		const pairs = this.workflow.steps.flatMap((step): [StepConfig, ItemId | null][] =>
			step.point === 'afterEachTicket' ? built.map((id) => [step, id]) : [[step, null]]
		);
		const ended = this.run.ended?.() ?? [];
		for (const [step, ticket] of pairs) {
			if (seen(step, ticket)) continue;
			if (this.done.has(stepKey(this.name, step.name, ticket))) {
				const last = ended.find((e) => e.step === step.name && (e.ticket ?? null) === ticket);
				// a Step on the branch was kept, so its verdict is done or unmet
				reports.push({
					step,
					ticket,
					state: last?.verdict === 'unmet' ? 'unmet' : 'done',
					...(last?.rounds === undefined ? {} : { rounds: last.rounds }),
					left: last?.left ?? []
				});
			} else if (step.point === 'afterAllTickets') {
				const why = 'it did not run, as the Feature is not complete';
				reports.push({ step, ticket, state: 'undone', why, left: [] });
			}
		}
		const order = (r: StepReport) => this.workflow.steps.indexOf(r.step);
		return reports.sort((a, b) => order(a) - order(b));
	}

	// The pull request's section on the Workflow, or null when it ran no Step and set no model or effort.
	section(built: readonly ItemId[], ref: (id: ItemId) => string): string | null {
		const { model, effort } = this.workflow;
		return workflowSection(this.name, this.reports(built), ref, {
			...(model === undefined ? {} : { model }),
			...(effort === undefined ? {} : { effort })
		});
	}

	private async serve(): Promise<Served> {
		const { run } = this;
		const command = this.workflow.serve;
		if (command === undefined) return { ok: true, stop: () => Promise.resolve() };
		run.say(`#${run.feature.id}: serving ${command}`);
		return run.serve(command, run.tree.at.folder, envOf(run.setup), servePort(run.setup.portEnv));
	}

	// The Tickets a Step is given: those built, in Build order. An afterEachTicket Step gets the Tickets built so far, which end at the one it runs after, as later ones may be built already when a kept Step goes on.
	private ticketsFor(after: Ticket | null): readonly Ticket[] {
		const built = this.run.tickets?.() ?? [];
		if (after === null) return built;
		const at = built.findIndex((t) => t.id === after.id);
		return at < 0 ? built : built.slice(0, at + 1);
	}

	// One Step: its rounds, the check and fix rounds after each, and its own commit.
	private async runStep(step: StepConfig, ticket: Ticket | null): Promise<StepEnd> {
		const { run, name, workflow } = this;
		const { tree, setup } = run;
		const after = ticket?.id ?? null;
		const key = stepKey(name, step.name, after);
		const label = `${name}/${step.name}`;
		const prompt = await promptOf(step.prompt, (path) => tree.read(path));
		if ('missing' in prompt) {
			const why = `its prompt file ${prompt.missing} is missing`;
			run.say(`${label}: ${why}`);
			return { kind: 'undone', why };
		}
		// the Step as its Sessions are given it, its fix rounds too: the prompt its file holds, and the Workflow's model and effort where it names none
		const runs = onWorkflow(step, workflow);
		const given: StepConfig = prompt.text === step.prompt ? runs : { ...runs, prompt: prompt.text };
		const before = await tree.head();
		// the Step's Session the usage limit cut off in a run before: the Step goes on from the round it was cut in, under what is left of its cap
		const resumed = (await run.resume?.(key)) ?? null;
		// the Session the Step's rounds run in: the cut one, else a new one for the first round, given by the runner, which each later round resumes
		let sessionId = resumed?.session ?? '';
		const rounds = step.until === undefined ? 1 : (step.maxRounds ?? DEFAULT_ROUNDS);
		const cap = step.budgetUsd ?? setup.limits.ticketUsd;
		const notes = await tree.notes();
		const diff = step.point === 'afterAllTickets' ? await tree.diff(DIFF_CHARS) : undefined;
		const tickets = this.ticketsFor(ticket);
		const extras = {
			allowedCommands: workflow.allowedCommands,
			allowedTools: workflow.allowedTools,
			localNetwork: workflow.localNetwork
		};
		const giveUp = async (why: string): Promise<StepEnd> => {
			await tree.revert(before);
			return { kind: 'undone', why, session: sessionId };
		};
		if (resumed !== null) run.say(`${label}: resuming session ${sessionId}`);

		const summaries: string[] = [...(resumed?.summaries ?? [])];
		let spent = resumed?.spent ?? 0;
		let left: readonly string[] = [];
		let holds = step.until === undefined;
		let ran = 0;
		// whether the Step's `Changelog: none, <why>` line is committed already
		let excused = false;
		const first = resumed?.round ?? 1;
		for (let round = first; round <= rounds && !(round > first && holds); round += 1) {
			const { usd: budget, enough } = run.allowance(cap, spent);
			if (round > first && !enough) break;
			// the round the usage limit cut off goes on in its own Session, spending no round of the Step
			const cut = resumed !== null && round === resumed.round ? resumed : null;
			// `ran` is true once the round's Session ran, so a Usage reserve that refuses its fix round keeps its work too
			const keep = async (halt: Halt, state: CutState, ran = false): Promise<boolean> => {
				if (run.keep === undefined || !keepsWork(halt, cut !== null, ran)) return false;
				await run.keep(key, after, { ...state, round });
				return true;
			};
			const stepRound: StepRound = { name: label, round };
			const log = (entry: StepLog) => {
				run.log(entry, stepRound);
			};
			// a Try after a Passing fault starts again from what the rounds before left
			const mark = await tree.snapshot();
			const tried = await runSession<StepOutcome>(
				{
					newId: run.newId,
					say: run.say,
					sleep: run.sleep,
					now: run.now,
					allowance: run.allowance,
					...(run.signal === undefined ? {} : { signal: run.signal }),
					tree
				},
				{
					name: label,
					// the first round is a new Session, each Try with an id of its own, as the one that failed may have kept its id; later rounds, and the round the usage limit cut off, resume their Session
					start:
						round === 1 && cut === null
							? { kind: 'fresh', said: (id) => `${label}: session ${id}` }
							: { kind: 'resume', sessionId },
					reset: { to: 'snapshot', mark },
					usd: budget,
					// every Try of the round together runs within a Ticket's minutes
					deadline: run.now().getTime() + setup.limits.ticketMinutes * 60_000,
					line: { step: 'step', ticket: after },
					building: (id, attempt) => run.building(after, id, { round, rounds }, attempt, step.name),
					request: (t) =>
						run.codingAgent.step({
							kind: 'step',
							at: tree.at,
							sessionId: t.sessionId,
							workflow: name,
							step: given,
							extras,
							round,
							rounds,
							feature: run.feature,
							ticket,
							...(tickets.length === 0 ? {} : { tickets }),
							notes,
							...(diff === undefined ? {} : { diff }),
							left,
							...(cut === null ? {} : { cut: cut.session }),
							...(t.minutes === undefined ? {} : { minutes: t.minutes }),
							budgetUsd: t.budgetUsd
						}),
					outcome: (answer) => {
						switch (answer.kind) {
							case 'aborted':
								return { outcome: `${label}: stopped by a person`, end: 'stopped' };
							case 'paused':
								return { outcome: `${label}: paused: ${answer.why}`, end: 'paused' };
							case 'failed':
								return { outcome: `${label}: failed: ${answer.why}`, end: 'failed' };
							case 'blocked':
								return { outcome: `${label}: blocked`, end: 'gaveUp' };
							case 'done':
								return { outcome: `${label}: round ${String(round)}`, end: 'done' };
						}
					},
					log
				}
			);
			const got = tried.answer;
			ran = round;
			sessionId = tried.sessionId;
			spent += tried.usd;
			switch (got.kind) {
				case 'aborted':
					await tree.revert(before);
					return { kind: 'aborted' };
				case 'paused': {
					const halt = { kind: 'paused' as const, why: got.why, ...pauseFacts(got) };
					const kept = await keep(halt, {
						session: sessionId,
						spent,
						rounds: cut?.rounds ?? 0,
						quickRounds: cut?.quickRounds ?? 0,
						summaries
					});
					if (!kept) await tree.revert(before);
					return halt;
				}
				case 'failed':
					// a later round's Session has the rounds before it to keep, so only the first starts again
					if (
						(cut === null && round > 1) ||
						got.notResumed !== true ||
						run.notResumed === undefined
					)
						return giveUp(got.why);
					await run.notResumed(sessionId);
					// the kept Session is dropped, so `resume` gives none this time
					return this.runStep(step, ticket);
				case 'blocked':
					return giveUp(`it reported itself blocked${got.blocker ? `: ${got.blocker}` : ''}`);
				case 'done':
					break;
			}
			summaries.push(got.summary);
			// A Step with no entry to write ends its answer `Changelog: none, <why>` (docs/agents/changelog.md). The branch check reads the branch's commit messages, so the excuse is committed before the check runs, as an empty commit when the Step changed no file; a Step thrown away (`revert`) takes it along.
			if (!excused && excuseIn(got.summary) !== null) {
				await tree.commitStep({
					workflow: name,
					step: step.name,
					key,
					after,
					summary: got.summary,
					session: sessionId,
					empty: true
				});
				excused = true;
			}
			// the quick command and then the check run first, in the fix's own hands
			const checked = await run.fix({
				ticket: after,
				name: label,
				sessionId,
				cap,
				spent,
				of: { kind: 'step', step: runs, extras },
				stepRound,
				...(beforeChangelog(workflow.steps, step) ? { ticketCheck: true as const } : {}),
				...(cut === null ? {} : { resumed: { rounds: cut.rounds, quickRounds: cut.quickRounds } })
			});
			spent = checked.spent;
			summaries.push(...checked.summaries);
			if (checked.halt !== undefined) {
				const kept = await keep(
					checked.halt,
					{
						session: sessionId,
						spent,
						rounds: checked.rounds ?? 0,
						quickRounds: checked.quickRounds ?? 0,
						summaries
					},
					true
				);
				if (!kept) await tree.revert(before);
				return checked.halt;
			}
			if (!checked.check.ok) return giveUp('its changes leave the check failing');
			left = got.left;
			holds = got.untilHolds;
			if (step.until !== undefined)
				run.roundEnded?.({ step, ticket: after, round, rounds, holds, left, session: sessionId });
		}
		await tree.commitStep({
			workflow: name,
			step: step.name,
			key,
			after,
			summary: summaries.join('\n\n'),
			session: sessionId
		});
		this.done.add(key);
		const report: StepReport = {
			step,
			ticket: after,
			state: holds ? 'done' : 'unmet',
			rounds: ran,
			left
		};
		this.kept.push(report);
		run.verdict(report, sessionId);
		return { kind: 'done' };
	}
}
