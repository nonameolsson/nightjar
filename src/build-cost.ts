// What a build cost, split by the stages of the build loop and by the models its Sessions ran on, from its ledger lines.
import type { Entry, ModelUsage } from './spend.js';

// The hidden line a draft body's cost opens with, at the end of its Build fold (`draft-folds.ts`): a section added to the body later, such as Tripwires or Pull checks, goes before it.
export const COST_MARK = '<!-- nightjar-cost -->';

// Where the cost part of a draft body starts, at the blank line before it: its hidden line, the last one, as a check's output above may quote a body; or the `## Cost` heading of a body written before that line; -1 when it has neither.
export function costStart(body: string): number {
	const mark = body.lastIndexOf(`\n\n${COST_MARK}`);
	return mark >= 0 ? mark : body.indexOf('\n\n## Cost');
}

// A stage of the build loop.
export type Stage =
	'preflight' | 'tickets' | 'steps' | 'review' | 'reviewRounds' | 'pullChecks' | 'feedback';

// The stages in the build loop's order; a stage before the Tickets goes first.
export const STAGES: readonly Stage[] = [
	'preflight',
	'tickets',
	'steps',
	'review',
	'reviewRounds',
	'pullChecks',
	'feedback'
];

export const STAGE_TEXT: Readonly<Record<Stage, string>> = {
	preflight: 'Preflight',
	tickets: 'Tickets',
	steps: 'Steps',
	review: 'Review',
	reviewRounds: 'Review rounds',
	pullChecks: 'Pull checks',
	feedback: 'Feedback'
};

// What of a ledger line the split reads.
export type CostLine = Pick<Entry, 'ticket' | 'step' | 'session' | 'costUsd' | 'models'>;

// A Quick round, a fix round and a Proof round resume the Session of the work they mend, so they have no stage of their own.
export const resumes = (step: Entry['step']): step is 'quick' | 'fix' | 'proof' =>
	step === 'quick' || step === 'fix' || step === 'proof';

const OWN: Readonly<Record<Exclude<Entry['step'], 'quick' | 'fix' | 'proof'>, Stage>> = {
	build: 'tickets',
	// the judge picks the Ticket's commit among its Takes, so it is part of building the Ticket
	judge: 'tickets',
	step: 'steps',
	review: 'review',
	// the Verifier's specs go to the Review, so what it costs is part of the Review's
	verify: 'review',
	reviewRound: 'reviewRounds',
	pullChecks: 'pullChecks',
	// a Conflict fix, like a Pull-check fix, fixes the draft after the pull request opens
	conflicts: 'pullChecks',
	feedback: 'feedback',
	preflight: 'preflight',
	// a Retro or a Survey works on no Feature, so no build's lines hold one; the entry only keeps the table total
	retro: 'tickets',
	survey: 'tickets',
	// an Exploration builds nothing, and its line sits on the issue before any build of it; the entry only keeps the table total
	explore: 'tickets'
};

// The stage of each line, in order. A Quick round or a fix round belongs to the work whose Session it resumes; one whose Session the lines do not hold is a Ticket's, or with no Ticket a Step's after all Tickets.
export function stagesOf(lines: readonly CostLine[]): Stage[] {
	const bySession = new Map<string, Stage>();
	return lines.map((line) => {
		const { step } = line;
		if (resumes(step)) {
			return bySession.get(line.session) ?? (line.ticket === null ? 'steps' : 'tickets');
		}
		const stage = OWN[step];
		bySession.set(line.session, stage);
		return stage;
	});
}

export interface StageCost {
	readonly stage: Stage;
	readonly usd: number;
	// the ledger lines of the stage, one per Session or fix round, as the Logbook counts them
	readonly sessions: number;
}

export interface BuildCost {
	readonly usd: number;
	// the stages that ran, in the build loop's order
	readonly stages: readonly StageCost[];
	// each model the lines name, summed, the dearest first
	readonly models: readonly ModelUsage[];
	// the lines that did not record their models: older lines, or a Session that reported none
	readonly unrecorded: { readonly sessions: number; readonly usd: number };
}

// Each model's tokens and dollars over the lines, the dearest first.
export function byModel(lines: readonly Pick<CostLine, 'models'>[]): ModelUsage[] {
	const sums = new Map<string, ModelUsage>();
	for (const used of lines.flatMap((l) => l.models ?? [])) {
		const was = sums.get(used.model);
		sums.set(
			used.model,
			was === undefined
				? { ...used }
				: {
						model: used.model,
						inputTokens: was.inputTokens + used.inputTokens,
						outputTokens: was.outputTokens + used.outputTokens,
						cacheReadTokens: was.cacheReadTokens + used.cacheReadTokens,
						cacheWriteTokens: was.cacheWriteTokens + used.cacheWriteTokens,
						costUsd: was.costUsd + used.costUsd
					}
		);
	}
	return [...sums.values()].sort((a, b) => b.costUsd - a.costUsd);
}

// One build's cost, from its ledger lines in the order they were written.
export function buildCost(lines: readonly CostLine[]): BuildCost {
	const stages = stagesOf(lines);
	const split = STAGES.flatMap((stage): StageCost[] => {
		const own = lines.filter((_, i) => stages[i] === stage);
		return own.length === 0
			? []
			: [{ stage, usd: own.reduce((n, l) => n + l.costUsd, 0), sessions: own.length }];
	});
	const bare = lines.filter((l) => l.models === undefined);
	return {
		usd: lines.reduce((n, l) => n + l.costUsd, 0),
		stages: split,
		models: byModel(lines),
		unrecorded: { sessions: bare.length, usd: bare.reduce((n, l) => n + l.costUsd, 0) }
	};
}
