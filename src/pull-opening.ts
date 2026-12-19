// The opening of a draft pull request body, after its ended line (docs/adr/0049): the Your move box, one line for each thing the build left to a person and how to hand the Feature back, then the summary: the Feature's title and a table of what was built, the check, the Review and the cost. Each line names the action and links to the section of the body, or the Review thread, where the person acts; the full sections stay further down. Like the ended line, it describes the commit the build ended at, never the Feature's state now. Plain lists, no checkboxes: a rebuild rewrites the body, and a person's ticks would be lost.
import { termLink } from './footer.js';
import { bareLabel, type ReviewCriterion, type ReviewIssue, type Settled } from './prompt.js';
import { stillOpen, type ReviewSession } from './review-section.js';
import { NOTES_FOLDER } from './settings.js';
import type { SignalNames } from './signals.js';
import type { Tripwire } from './tripwires.js';
import { dollars } from './view-text.js';

// The box's first two lines: GitHub's alert, then its name.
export const YOUR_MOVE = '> [!IMPORTANT]\n> **Your move**';

// A name as inline code, whatever backticks it holds.
const code = (text: string) => (text.includes('`') ? `\`\` ${text} \`\`` : `\`${text}\``);
const plural = (n: number, word: string) => `${String(n)} ${word}${n === 1 ? '' : 's'}`;
// a text on one line, with no full stop of its own, to end a sentence with
const clause = (text: string) => text.replaceAll(/\s+/g, ' ').trim().replace(/\.+$/, '');
// "A", "A or B", "A, B or C"
const either = (items: readonly string[], word: 'and' | 'or') =>
	items.length < 2
		? items.join('')
		: `${items.slice(0, -1).join(', ')} ${word} ${items.at(-1) ?? ''}`;
const shortCommit = (commit: string) => commit.slice(0, 7);

// A section of the body by its heading, as GitHub anchors a heading: lower case, its punctuation dropped, a space a dash.
const section = (heading: string) =>
	`[${heading}](#${heading
		.toLowerCase()
		.replaceAll(/[^\p{L}\p{N}\s-]/gu, '')
		.replaceAll(' ', '-')})`;

// The most waiting Tickets a line names; more are counted.
const MOST_NAMED = 3;

// A person's issue the last Review left open, with its Review thread or Decision comment once the Code host read it back.
export interface PersonIssue {
	readonly issue: ReviewIssue;
	readonly url?: string;
}

// How the box tells the person to hand the Feature back: off the Signal the build left on it (needs info or needs a person) onto the Go; or, for a Workflow's note, to close or follow up; a pause that kept the Go; or nothing handed back, when only a fresh Go builds again.
export type HandBack = 'needsInfo' | 'human' | 'note' | 'paused' | 'none';

// What the build left to a person, as the box lists it.
export interface LeftToAPerson {
	// the Feature, as the Tracker names it
	readonly feature: string;
	readonly signals: SignalNames;
	readonly handBack: HandBack;
	readonly tripwires: readonly Tripwire[];
	// the person's issues the last Review left open that no one settled
	readonly issues: readonly PersonIssue[];
	// the agent's issues the last Review left once its rounds ran out or one was thrown away
	readonly unfixed: number;
	// the posted review's link, when the Code host posted it as one
	readonly posted?: string;
	// the last Review's criteria it could not verify
	readonly unverified: readonly ReviewCriterion[];
	// the check that stopped the build, after the Ticket named, at the commit it ran on
	readonly red: {
		readonly ticket: string;
		readonly commit: string;
		readonly broken: boolean;
	} | null;
	// how many tests failed on the base commit too
	readonly onBase: number;
	// the Tickets left waiting, as the Tracker names them
	readonly waiting: readonly string[];
	// the Workflow that wrote a note for a person to read
	readonly note: string | null;
	// why the run paused
	readonly paused: string | null;
}

// Links a term to its entry on the Words page the first time it is used, and writes it plain after: one link for each term in a box.
type Once = (term: string, text?: string) => string;
const linker = (): Once => {
	const seen = new Set<string>();
	return (term, text = term) => {
		if (seen.has(term)) return text;
		seen.add(term);
		return termLink(term, text);
	};
};

function tripwireLine(t: Tripwire, once: Once): string {
	const what =
		t.kind === 'path'
			? `the branch changed ${code(t.file)}, and no Ticket names it`
			: `${code(`${t.file}:${String(t.line)}`)} added ${code(t.pattern)}, and no Ticket names the file`;
	return `**${once('Tripwire')}**: ${what}; keep it or undo it (${section('Tripwires')}).`;
}

function issueLine(p: PersonIssue, posted: string | undefined, once: Once): string {
	const { issue } = p;
	const where =
		issue.file === ''
			? 'the pull request'
			: code(issue.line === undefined ? issue.file : `${issue.file}:${String(issue.line)}`);
	const link =
		p.url !== undefined
			? `[its thread](${p.url})`
			: posted !== undefined
				? `[the posted review](${posted})`
				: section('Review');
	const choices = issue.choices ?? [];
	const advised = choices.find((c) => c.recommended);
	if (choices.length < 2 || advised === undefined)
		return `Settle the Review's issue on ${where} in ${link}.`;
	const letters = either(
		choices.map((c) => c.letter),
		'or'
	);
	return `Pick a ${once('Choice')} (${letters}) for ${where} in ${link}; the Review recommends **${advised.letter}**: ${clause(bareLabel(advised.label))}.`;
}

function handBackLine(o: LeftToAPerson, once: Once): string {
	const go = () => `${code(o.signals.go)} (${once('Go', 'the Go')})`;
	switch (o.handBack) {
		case 'needsInfo':
		case 'human':
			return `Then hand it back: on ${o.feature}, remove ${code(o.signals[o.handBack])} and add ${go()}.`;
		case 'note':
			return `Then close ${o.feature} if the note settles it, or write a Feature for what it recommends.`;
		case 'paused':
			return `Nothing to hand back: the run left ${once('Go', 'the Go')} on ${o.feature}, so Nightjar goes on from the branch.`;
		case 'none':
			return `When you want Nightjar to build again, add ${go()} on ${o.feature}.`;
	}
}

// The lines of the box, one for each thing the build left to a person, in the order a person acts on them: what holds the draft, the Review's calls, then what stopped the build.
export function yourMoveLines(o: LeftToAPerson, once: Once = linker()): string[] {
	const review = o.posted === undefined ? section('Review') : `[the posted review](${o.posted})`;
	const lines = [
		...o.tripwires.map((t) => tripwireLine(t, once)),
		...o.issues.map((p) => issueLine(p, o.posted, once)),
		...(o.unfixed > 0
			? [
					`The Review still asked for ${plural(o.unfixed, 'change')} after its ${once('Review round', 'Review rounds')}; make ${o.unfixed === 1 ? 'it' : 'them'} on the branch, or give the Go again (${review}).`
				]
			: []),
		...o.unverified.map(
			(c) =>
				`Check by hand that #${String(c.ticket)} meets “${clause(c.criterion)}”: the Review could not verify it (${section('Review')}).`
		)
	];
	if (o.red !== null) {
		const at = `after ${o.red.ticket}, at ${code(shortCommit(o.red.commit))}`;
		lines.push(
			o.red.broken
				? `The check could not run ${at}; make it run in the Feature's worktree (${section('The check could not run')}).`
				: `The check failed ${at}; fix it on the branch (${section('The check fails')}).`
		);
	}
	if (o.onBase > 0)
		lines.push(
			`${plural(o.onBase, 'test')} failed on the base commit too; fix ${o.onBase === 1 ? 'it' : 'them'} on the base branch (${section('Red on the base too')}).`
		);
	if (o.waiting.length > 0) {
		const named = o.waiting.length <= MOST_NAMED ? `: ${either(o.waiting, 'and')}` : '';
		lines.push(
			`${String(o.waiting.length)} ${once('Ticket', o.waiting.length === 1 ? 'Ticket' : 'Tickets')} waited${named}; see what each waits on (${section('Waiting')}).`
		);
	}
	if (o.note !== null)
		lines.push(
			`Read the note the Workflow ${code(o.note)} wrote under ${code(`${NOTES_FOLDER}/`)} (${section('A note, not code')}).`
		);
	if (o.paused !== null)
		lines.push(`The run paused because ${clause(o.paused)} (${section('Paused')}).`);
	return lines;
}

// The Your move box: GitHub's alert, with a line for each thing the build left to a person and how to hand the Feature back; null when it left nothing.
export function yourMove(o: LeftToAPerson): string | null {
	const once = linker();
	const lines = yourMoveLines(o, once);
	if (lines.length === 0) return null;
	return `${YOUR_MOVE}\n>\n${lines.map((l) => `> - ${l}`).join('\n')}\n>\n> ${handBackLine(o, once)}`;
}

// What the summary table reads.
export interface SummaryFacts {
	// the Feature, as the Tracker names it, and its title
	readonly feature: string;
	readonly title: string;
	// the Tickets built, as the Tracker names them, in Build order
	readonly built: readonly string[];
	// how many Tickets were left waiting
	readonly waiting: number;
	// the commit the build ended at
	readonly head: string;
	readonly red: {
		readonly ticket: string;
		readonly commit: string;
		readonly broken: boolean;
	} | null;
	// how many tests failed on the base commit too
	readonly onBase: number;
	readonly reviews: readonly ReviewSession[] | 'off';
	readonly settled: readonly Settled[];
	readonly spent: number;
}

const cell = (text: string) => text.replaceAll('|', '\\|');

function builtRow(f: SummaryFacts): string {
	if (f.built.length === 0) return 'No Ticket';
	const every = f.waiting === 0 && f.red === null;
	return `${f.built.join(', ')}${every ? ', every Ticket' : f.waiting > 0 ? `; ${plural(f.waiting, 'Ticket')} waiting` : ''}`;
}

function checkRow(f: SummaryFacts): string {
	if (f.red !== null) {
		const at = `after ${f.red.ticket}, at ${code(shortCommit(f.red.commit))}`;
		return f.red.broken ? `Could not run ${at}` : `Red ${at}`;
	}
	if (f.built.length === 0) return 'Not run';
	const base = f.onBase === 0 ? '' : `, but for ${plural(f.onBase, 'test')} red on the base too`;
	return `Green at ${code(shortCommit(f.head))}${base}`;
}

function reviewRow(f: SummaryFacts): string {
	if (f.reviews === 'off') return 'Did not run';
	const reviews = f.reviews.filter((s) => s.kind === 'review');
	const last = reviews.at(-1);
	if (last === undefined) return 'Did not run';
	const rounds = f.reviews.length - reviews.length;
	const counts = `${plural(reviews.length, 'Review')}, ${plural(rounds, 'round')}.`;
	if (last.review === null) return `Did not finish: ${counts}`;
	const verdict = last.review.verdict === 'approve' ? 'Approved' : 'Changes asked';
	const criteria = last.review.criteria ?? [];
	const met = criteria.filter((c) => c.status === 'met').length;
	const left = stillOpen(f.reviews, f.settled).length;
	return [
		`${verdict}: ${counts}`,
		...(criteria.length === 0
			? []
			: [`${String(met)} of ${String(criteria.length)} criteria met.`]),
		...(left === 0 ? [] : [`${plural(left, 'issue')} left to a person.`])
	].join(' ');
}

// The summary: the Feature's title, then a table of what was built, the check, the Review and the cost.
export function summary(f: SummaryFacts): string {
	const rows: [string, string][] = [
		['Built', builtRow(f)],
		['Check', checkRow(f)],
		['Review', reviewRow(f)],
		['Cost', dollars(f.spent)]
	];
	const table = rows.map(([name, text]) => `| ${name} | ${cell(text)} |`).join('\n');
	return `**${f.feature} ${f.title}**\n\n| | |\n|---|---|\n${table}`;
}
