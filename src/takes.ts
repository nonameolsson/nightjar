// A Ticket built more than once (its Takes, GLOSSARY.md): how each Take ended, the fixed rule that picks the winner when the judge does not (docs/adr/0027), and how the pull request and the Logbook say it.
import type { ItemId } from './tracker.js';
import { dollars } from './view-text.js';

// How one Take ended: its check green or red after its fix rounds, its Session failed or asked questions, it said it built but changed no file, or the day's allowance could not cover it, so it never started.
export const TAKE_OUTCOMES = [
	'green',
	'red',
	'failed',
	'questions',
	'noChange',
	'notStarted'
] as const;
export type TakeOutcome = (typeof TAKE_OUTCOMES)[number];

// What picked the winner: the judge named it among two or more green Takes; it was the only green Take; it had the fewest fix rounds of the green Takes; then the fewest changed lines; then it was the earliest; or no Take was green, and it was the earliest that built.
export const PICK_RULES = [
	'judge',
	'alone',
	'fixRounds',
	'lines',
	'earliest',
	'noneGreen'
] as const;
export type PickRule = (typeof PICK_RULES)[number];

// How the winner was picked: by the judge, with its reason, or by `rule`, with why the judge left the pick to it when a judge ran.
export interface Picked {
	readonly k: number;
	readonly rule: PickRule;
	// the judge's reason, when it picked
	readonly reason?: string;
	// why the judge left the pick to the fixed rule: it failed, reached its cap, answered out of shape, or the run paused or was stopped
	readonly unjudged?: string;
}

// One Take as the run keeps it.
export interface TakeRun {
	// its number, from 1, in the order the Takes ran
	readonly k: number;
	// the model it ran on; null when nothing named one, so it ran on the Coding agent's own
	readonly model: string | null;
	readonly outcome: TakeOutcome;
	// the fix rounds its check had
	readonly rounds: number;
	// the lines its commit changes against the commit the Takes started from; 0 for a Take with no commit
	readonly lines: number;
	// what its Sessions cost
	readonly usd: number;
	// the side branch its commit is kept on; null for a Take that left no commit, and for the winner once its commit is the Ticket's
	readonly side: string | null;
	// why it failed or was not started
	readonly why?: string;
}

// The winner by the fixed rule: green Takes only, the fewest fix rounds, then the fewest changed lines, then the earliest; with no green Take, the earliest that built, whose check is red. Null when no Take built. `takes` are in the order they ran.
export function pickTake<T extends TakeRun>(
	takes: readonly T[]
): { readonly take: T; readonly rule: PickRule } | null {
	const green = takes.filter((t) => t.outcome === 'green');
	if (green.length === 0) {
		const red = takes.find((t) => t.outcome === 'red');
		return red === undefined ? null : { take: red, rule: 'noneGreen' };
	}
	const [only] = green;
	if (only !== undefined && green.length === 1) return { take: only, rule: 'alone' };
	const fewestRounds = Math.min(...green.map((t) => t.rounds));
	const byRounds = green.filter((t) => t.rounds === fewestRounds);
	const [fewest] = byRounds;
	if (fewest !== undefined && byRounds.length === 1) return { take: fewest, rule: 'fixRounds' };
	const fewestLines = Math.min(...byRounds.map((t) => t.lines));
	const byLines = byRounds.filter((t) => t.lines === fewestLines);
	const [earliest] = byLines;
	if (earliest === undefined) return null;
	return { take: earliest, rule: byLines.length === 1 ? 'lines' : 'earliest' };
}

// Each diff cut to an equal share of `chars`, and marked truncated when cut, so the judge sees as much of every Take.
export function shareDiffs(
	diffs: readonly { readonly text: string; readonly truncated: boolean }[],
	chars: number
): { readonly text: string; readonly truncated: boolean }[] {
	const share = Math.floor(chars / Math.max(1, diffs.length));
	return diffs.map((d) =>
		d.text.length > share ? { text: d.text.slice(0, share), truncated: true } : d
	);
}

// Why the winner won, after "Take 2 won: ".
export const PICK_RULE_TEXT: Readonly<Record<PickRule, string>> = {
	judge: 'the judge picked it',
	alone: 'it was the only green Take',
	fixRounds: 'of the green Takes, it needed the fewest fix rounds',
	lines: 'of the green Takes with the fewest fix rounds, it changed the fewest lines',
	earliest: 'the green Takes tied on fix rounds and changed lines, and it was the earliest',
	noneGreen: 'no Take was green, and it was the earliest that built, so its check is red'
};

// A reason as the end of a sentence: on one line, with no full stop of its own.
const clause = (text: string) => text.replaceAll(/\s+/g, ' ').trim().replace(/\.+$/, '');

// Why the winner won, after "Take 2 won: ", with no full stop at the end: the judge's reason, else the fixed rule's, and why the judge left the pick to it when one ran.
export function wonText(p: Omit<Picked, 'k'>): string {
	const rule = PICK_RULE_TEXT[p.rule];
	if (p.rule === 'judge') return p.reason === undefined ? rule : `${rule}: ${clause(p.reason)}`;
	return p.unjudged === undefined
		? rule
		: `${rule}. The judge left the pick to the fixed rule: ${clause(p.unjudged)}`;
}

const OUTCOME_TEXT: Readonly<Record<TakeOutcome, string>> = {
	green: 'green',
	red: 'red',
	failed: 'failed',
	questions: 'asked questions',
	noChange: 'changed no file',
	notStarted: 'not started'
};

const plural = (n: number, word: string) => `${String(n)} ${word}${n === 1 ? '' : 's'}`;

// How a Take ended in a few words, with why it failed or was not started: "green", "not started: the daily limit".
export const takeOutcomeText = (outcome: TakeOutcome, why?: string): string =>
	`${OUTCOME_TEXT[outcome]}${why === undefined ? '' : `: ${why.replaceAll(/\s+/g, ' ').trim()}`}`;

// The model a Take ran on, in a line.
export const takeModelText = (model: string | null): string => model ?? 'the default model';

// Where a Ticket's Takes came from, after a Take's model in the Logbook: its Workflow's `takes`, by the Workflow's name; nothing when its own `**Takes:**` line gave them.
export const takesFrom = (workflow: string | undefined): string =>
	workflow === undefined ? '' : ` (Takes from Workflow ${workflow})`;

// What the run kept of one Ticket's Takes, for the pull request.
export interface TicketTakes {
	readonly ticket: ItemId;
	// the Workflow whose `takes` gave the Ticket its Takes; left out when its own `**Takes:**` line did
	readonly workflow?: string;
	readonly takes: readonly TakeRun[];
	// the winner and how it was picked; null when no Take built, so the Ticket was handed back
	readonly picked: Picked | null;
}

// One Take's line: its model, how it ended, its fix rounds, its cost and where it is kept.
function takeLine(t: TakeRun, winner: boolean): string {
	const head = `- Take ${String(t.k)} on ${takeModelText(t.model)}: ${takeOutcomeText(t.outcome, t.why)}`;
	if (t.outcome === 'notStarted') return head;
	const kept = winner
		? ', **the winner**, now the Ticket’s commit'
		: t.side === null
			? ''
			: `, kept on \`${t.side}\``;
	return `${head}, ${plural(t.rounds, 'fix round')}, ${dollars(t.usd)}${kept}`;
}

// The pull request's Takes section: per Ticket built more than once, each Take and why the winner won.
export function takesSection(
	blocks: readonly TicketTakes[],
	ref: (id: ItemId) => string,
	titleOf: (id: ItemId) => string | undefined
): string {
	const parts = blocks.map((b) => {
		const title = titleOf(b.ticket);
		const lines = b.takes.map((t) => takeLine(t, b.picked?.k === t.k)).join('\n');
		const won =
			b.picked === null
				? 'No Take built, so the Ticket was handed back.'
				: `Take ${String(b.picked.k)} won: ${wonText(b.picked)}.`;
		const from =
			b.workflow === undefined
				? ''
				: `The Ticket has no **Takes:** line, so its Takes came from the Workflow \`${b.workflow}\`.\n\n`;
		return `### ${ref(b.ticket)}${title === undefined ? '' : ` ${title}`}\n\n${from}${lines}\n\n${won}`;
	});
	return `## Takes\n\nNightjar built ${blocks.length === 1 ? 'this Ticket' : 'these Tickets'} more than once from the same commit and kept the best Take.\n\n${parts.join('\n\n')}`;
}
