// How each Step of a build's Workflow stands while it builds: read from the status file's Workflow and the Feature's Logbook, for the card, the drawer, the Table, the Logbook page and the Fleet alike.
import type { LogbookEntry } from './logbook.js';
import type { Building } from './status.js';
import type { ItemId } from './tracker.js';
import { idText } from './view-text.js';

// How a Step last ended on a Ticket, or after all Tickets (`ticket` null)
export interface StepEnded {
	readonly step: string;
	readonly ticket: ItemId | null;
	readonly verdict: 'done' | 'unmet' | 'undone';
}

// The last verdict of each of a Workflow's Steps on each Ticket, from the Feature's Logbook. Every run of the Feature counts, as a Step done in a run before stays done on the branch and is not run again.
export function stepsEndedIn(entries: readonly LogbookEntry[], workflow: string): StepEnded[] {
	const last = new Map<string, StepEnded>();
	for (const e of entries) {
		if (e.kind !== 'stepVerdict' || e.workflow !== workflow) continue;
		const ticket = e.ticket ?? null;
		last.set(`${e.step} ${ticket ?? ''}`, { step: e.step, ticket, verdict: e.verdict });
	}
	return [...last.values()];
}

// How one Step of a build in flight stands: running now, done, ended not done, or not run yet, with its words for a screen reader and a tooltip
export interface StepStands {
	readonly state: 'live' | 'done' | 'failed' | 'neutral';
	readonly said: string;
	// for a Step after each Ticket, on how many of the Feature's Tickets it is done
	readonly count?: string;
}

const MISSED_TEXT = { unmet: 'its condition unmet', undone: 'not done' } as const;

export function stepStands(
	step: NonNullable<Building['workflow']>['steps'][number],
	doing: Building,
	ended: readonly StepEnded[]
): StepStands {
	const mine = ended.filter((e) => e.step === step.name);
	const missed = mine.find((e) => e.verdict !== 'done');
	const running = doing.step === 'step' && doing.stepName === step.name;
	if (step.point === 'afterAllTickets') {
		const last = mine.find((e) => e.ticket === null);
		if (running) return { state: 'live', said: 'running now' };
		if (last === undefined) return { state: 'neutral', said: 'not run yet' };
		return last.verdict === 'done'
			? { state: 'done', said: 'done' }
			: { state: 'failed', said: MISSED_TEXT[last.verdict] };
	}
	const total = doing.tickets?.length ?? 0;
	const done = mine.filter((e) => e.verdict === 'done' && e.ticket !== null).length;
	const count = total === 0 || done === 0 ? undefined : `${String(done)} of ${String(total)}`;
	const on = count === undefined ? '' : `, done on ${count} Tickets`;
	if (running)
		return { state: 'live', said: `running now${on}`, ...(count === undefined ? {} : { count }) };
	if (missed !== undefined)
		return {
			state: 'failed',
			said: `${MISSED_TEXT[missed.verdict as 'unmet' | 'undone']} on ${idText(missed.ticket ?? '')}${on}`,
			...(count === undefined ? {} : { count })
		};
	if (count === undefined) return { state: 'neutral', said: 'not run yet' };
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

type StepPoint = NonNullable<Building['workflow']>['steps'][number]['point'];
