// How each Step of a build's Workflow stands while it builds: read from the status file's Workflow and the Feature's Logbook, for the card, the drawer, the Table, the Logbook page and the Fleet alike.
import type { LogbookEntry } from './logbook.js';
import type { WorkflowShown } from './status-shape.js';
import type { Building } from './status.js';
import type { ItemId } from './tracker.js';
import { idText } from './view-text.js';

// How a Step last ended on a Ticket, or after all Tickets (`ticket` null)
export interface StepEnded {
	readonly step: string;
	readonly ticket: ItemId | null;
	readonly verdict: 'done' | 'unmet' | 'undone';
}

// How a Step ended, as the Logbook holds it
export type StepVerdict = Extract<LogbookEntry, { kind: 'stepVerdict' }>;

// The last verdict of each of a Workflow's Steps on each Ticket, from the Feature's Logbook. Every run of the Feature counts, as a Step done in a run before stays done on the branch and is not run again.
export function lastVerdicts(entries: readonly LogbookEntry[], workflow: string): StepVerdict[] {
	const last = new Map<string, StepVerdict>();
	for (const e of entries) {
		if (e.kind !== 'stepVerdict' || e.workflow !== workflow) continue;
		last.set(`${e.step} ${e.ticket ?? ''}`, e);
	}
	return [...last.values()];
}

export const stepsEndedIn = (entries: readonly LogbookEntry[], workflow: string): StepEnded[] =>
	lastVerdicts(entries, workflow).map((e) => ({
		step: e.step,
		ticket: e.ticket ?? null,
		verdict: e.verdict
	}));

// How one Step of a build in flight stands: running now, done, ended not done, or not run yet, with its words for a screen reader and a tooltip
export interface StepStands {
	readonly state: 'live' | 'done' | 'failed' | 'neutral';
	readonly said: string;
	// for a Step after each Ticket, on how many of the Feature's Tickets it is done
	readonly count?: string;
}

const MISSED_TEXT = { unmet: 'its condition unmet', undone: 'not done' } as const;

// Where a build stands for its Steps: the Step whose round runs now, if any, the Feature's Tickets, and whether the build is over, when a Step never run will not run in it
export interface StepsAt {
	readonly running: string | null;
	readonly tickets: number;
	readonly over: boolean;
}

// Where a build in flight stands for its Steps, from its status
export const stepsAtOf = (doing: Building): StepsAt => ({
	running: doing.step === 'step' ? (doing.stepName ?? null) : null,
	tickets: doing.tickets?.length ?? 0,
	over: false
});

export const stepStands = (
	step: WorkflowShown['steps'][number],
	doing: Building,
	ended: readonly StepEnded[]
): StepStands => standsAt(step, stepsAtOf(doing), ended);

// How one Step stands at `at`
export function standsAt(
	step: WorkflowShown['steps'][number],
	at: StepsAt,
	ended: readonly StepEnded[]
): StepStands {
	const mine = ended.filter((e) => e.step === step.name);
	const missed = mine.find((e) => e.verdict !== 'done');
	const running = at.running === step.name;
	const never: StepStands = { state: 'neutral', said: at.over ? 'not run' : 'not run yet' };
	if (step.point === 'afterAllTickets') {
		const last = mine.find((e) => e.ticket === null);
		if (running) return { state: 'live', said: 'running now' };
		if (last === undefined) return never;
		return last.verdict === 'done'
			? { state: 'done', said: 'done' }
			: { state: 'failed', said: MISSED_TEXT[last.verdict] };
	}
	const total = at.tickets;
	const done = mine.filter((e) => e.verdict === 'done' && e.ticket !== null).length;
	const count = total === 0 || done === 0 ? undefined : `${String(done)} of ${String(total)}`;
	const on = count === undefined ? '' : `, done on ${count} Tickets`;
	if (running)
		return { state: 'live', said: `running now${on}`, ...(count === undefined ? {} : { count }) };
	if (missed !== undefined && missed.verdict !== 'done')
		return {
			state: 'failed',
			said: `${MISSED_TEXT[missed.verdict]} on ${idText(missed.ticket ?? '')}${on}`,
			...(count === undefined ? {} : { count })
		};
	if (count === undefined) return never;
	return { state: 'done', said: `done on ${count} Tickets`, count };
}

// Every Step of the build's Workflow in the order a build runs them, those after each Ticket first, each with how it stands; none with no Workflow
export function stepStandings(
	doing: Building,
	ended: readonly StepEnded[]
): readonly (StepStands & { readonly name: string; readonly point: StepPoint })[] {
	const steps = doing.workflow?.steps ?? [];
	return [
		...steps.filter((s) => s.point === 'afterEachTicket'),
		...steps.filter((s) => s.point === 'afterAllTickets')
	].map((s) => ({ name: s.name, point: s.point, ...stepStands(s, doing, ended) }));
}

type StepPoint = WorkflowShown['steps'][number]['point'];

// The Workflow the Feature's last build ran, from its Logbook, and where its Steps stood when it ended: its Steps as its `buildStarted` entry names them, or, in an entry from before builds named them, the Steps its verdicts name (one with a Ticket ran after each Ticket). Null when the last build ran no Workflow.
export function workflowRanIn(
	entries: readonly LogbookEntry[]
): { readonly workflow: WorkflowShown; readonly at: StepsAt; readonly ended: StepEnded[] } | null {
	const started = entries.findLast((e) => e.kind === 'buildStarted');
	if (started?.kind !== 'buildStarted' || started.workflow === null) return null;
	const name = started.workflow;
	const ended = stepsEndedIn(entries, name);
	const named = new Map<string, StepPoint>();
	for (const e of ended)
		if (!named.has(e.step))
			named.set(e.step, e.ticket === null ? 'afterAllTickets' : 'afterEachTicket');
	const steps = started.steps ?? [...named].map(([step, point]) => ({ name: step, point }));
	const tickets = new Set(
		entries.flatMap((e) => (e.kind === 'ticketBuilt' && e.ticket !== undefined ? [e.ticket] : []))
	);
	return {
		workflow: { name, steps },
		at: { running: null, tickets: tickets.size, over: true },
		ended
	};
}
