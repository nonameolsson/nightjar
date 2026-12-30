// The opening of a draft pull request body, after its ended line (docs/adr/0049): the Your move box, one line for each thing the build left to a person and how to hand the Feature back. Each line names the action and links to the section of the body, or the Review thread, where the person acts, and names the fold the section is in, as a link may not open a closed fold; the full sections stay further down. Like the ended line, it describes the commit the build ended at, never the Feature's state now. Plain lists, no checkboxes: a rebuild rewrites the body, and a person's ticks would be lost.
import { hasBuildFold } from './draft-folds.js';
import { termLink, withoutTermLinks } from './footer.js';
import { bareLabel, type ReviewCriterion, type ReviewIssue } from './prompt.js';
import { OPEN_ISSUES } from './review-section.js';
import { NOTES_FOLDER } from './settings.js';
import type { SignalNames } from './signals.js';
import type { Tripwire } from './tripwires.js';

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

// A section of the body by its heading, as GitHub anchors a heading: lower case, its punctuation but `_` dropped, a space a dash.
const section = (heading: string) =>
	`[${heading}](#${heading
		.toLowerCase()
		.replaceAll(/[^\p{L}\p{N}\s_-]/gu, '')
		.replaceAll(' ', '-')})`;

// A section inside one of the body's folds, which the words name.
const folded = (heading: string, fold: 'Build' | 'Review') =>
	`${section(heading)} in the ${fold} fold`;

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
	// how many items the Workflow's Steps left, which its section lists; null when they left none
	readonly steps: { readonly workflow: string; readonly left: number } | null;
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

// Links a term to its entry on the Words page the first time it is used, and writes it plain after: one link for each term in a box. `before` is what the box already says, whose links count as used.
type Once = (term: string, text?: string) => string;
const linker = (before = ''): Once => {
	const seen = new Set<string>();
	return (term, text = term) => {
		// the link's address, `(…)`, after the empty text `[]`
		if (seen.has(term) || before.includes(termLink(term, '').slice(2))) return text;
		seen.add(term);
		return termLink(term, text);
	};
};

// `where`: the Tripwires section, as a link.
function tripwireLine(t: Tripwire, where: string, once: Once): string {
	const what =
		t.kind === 'path'
			? `the branch changed ${code(t.file)}, and no Ticket names it`
			: `${code(`${t.file}:${String(t.line)}`)} added ${code(t.pattern)}, and no Ticket names the file`;
	return `**${once('Tripwire')}**: ${what}; keep it or undo it (${where}).`;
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
				: section(OPEN_ISSUES);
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

// The lines of the box, one for each thing the build left to a person, in the order a person acts on them: what holds the draft, the Review's calls, what the Workflow's Steps left, then what stopped the build.
export function yourMoveLines(o: LeftToAPerson, once: Once = linker()): string[] {
	const review = o.posted === undefined ? section(OPEN_ISSUES) : `[the posted review](${o.posted})`;
	const lines = [
		...o.tripwires.map((t) => tripwireLine(t, folded('Tripwires', 'Build'), once)),
		...o.issues.map((p) => issueLine(p, o.posted, once)),
		...(o.unfixed > 0
			? [
					`The Review still asked for ${plural(o.unfixed, 'change')} after its ${once('Review round', 'Review rounds')}; make ${o.unfixed === 1 ? 'it' : 'them'} on the branch, or give the Go again (${review}).`
				]
			: []),
		...o.unverified.map(
			(c) =>
				`Check by hand that #${String(c.ticket)} meets “${clause(c.criterion)}”: the Review could not verify it (${folded('Review', 'Review')}).`
		)
	];
	if (o.steps !== null)
		lines.push(
			`Look at ${plural(o.steps.left, 'item')} the ${once('Workflow')}'s ${once('Step', 'Steps')} left for you (${folded(`Workflow ${code(o.steps.workflow)}`, 'Build')}).`
		);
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
			`${plural(o.onBase, 'test')} failed on the base commit too; fix ${o.onBase === 1 ? 'it' : 'them'} on the base branch (${folded('Red on the base too', 'Build')}).`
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
		lines.push(`The run paused because ${clause(o.paused)} (${folded('Paused', 'Build')}).`);
	return lines;
}

// The Your move box: GitHub's alert, with a line for each thing the build left to a person and how to hand the Feature back; null when it left nothing.
export function yourMove(o: LeftToAPerson): string | null {
	const once = linker();
	const lines = yourMoveLines(o, once);
	if (lines.length === 0) return null;
	return `${YOUR_MOVE}\n>\n${lines.map((l) => `> - ${l}`).join('\n')}\n>\n> ${handBackLine(o, once)}`;
}

// What a pass after the build (a Pull-check fix or a Conflict fix) leaves to a person when it hands the Feature over: the Tripwires its push trips, the Pull checks it could not make green, or the conflicts it could not resolve, with whether the body has a Conflicts section to point to.
export type PassLeft =
	| { readonly kind: 'tripwires'; readonly tripwires: readonly Tripwire[] }
	| { readonly kind: 'pullChecks' }
	| { readonly kind: 'conflicts'; readonly base: string; readonly section: boolean };

// `at` links a section the pass wrote, in the words the body's layout has for it.
function passLines(left: PassLeft, at: (heading: string) => string, once: Once): string[] {
	switch (left.kind) {
		case 'tripwires':
			return left.tripwires.map((t) => tripwireLine(t, at('Tripwires'), once));
		case 'pullChecks':
			return [
				`Make the failing ${once('Pull checks')} green on the branch, or review the pull request yourself (${at('Pull checks')}).`
			];
		case 'conflicts':
			return [
				`Merge ${code(left.base)} into the branch and resolve the conflicts, or review the pull request yourself${left.section ? ` (${at('Conflicts')})` : ''}.`
			];
	}
}

// The box's name line, and the alert's marker line before it, which Azure Repos drops.
const BOX_NAME = /^> \*\*Your move\*\*\s*$/;
const BOX_MARKER = /^> ?\[!IMPORTANT\]\s*$/;

// The body with its Your move box said anew for a pass after the build that hands the Feature to a person, with needs a person: the box's lines kept, as what the build left is still the person's, then a line for each thing the pass left, and the hand-back line for the Signal the pass puts on. A body with no box, as one written before it or by a build that left nothing, gets one after its first line, the ended line. `feature`: the Feature as the Tracker names it.
export function withYourMove(
	body: string,
	left: PassLeft,
	o: { readonly feature: string; readonly signals: SignalNames }
): string {
	const lines = body.split('\n');
	const named = lines.findIndex((l) => BOX_NAME.test(l));
	// the box runs from its marker, or its name where Azure Repos dropped the marker, through each line that opens with `>`
	const from = named > 0 && BOX_MARKER.test(lines[named - 1] ?? '') ? named - 1 : named;
	let to = named;
	while (named !== -1 && (lines[to + 1] ?? '').startsWith('>')) to += 1;
	const kept =
		named === -1
			? []
			: lines
					.slice(from, to + 1)
					.filter((l) => l.startsWith('> - '))
					.map((l) => l.slice('> - '.length).trimEnd());
	// a term the kept lines link stays linked once
	const once = linker(kept.join('\n'));
	// a line the box holds already, whether or not it links its terms, is not written twice
	const said = new Set(kept.map(withoutTermLinks));
	// a body written before the folds has its sections in view, and its box names no fold
	const at = hasBuildFold(body) ? (heading: string) => folded(heading, 'Build') : section;
	const added = passLines(left, at, once).filter((l) => !said.has(withoutTermLinks(l)));
	const facts: LeftToAPerson = {
		feature: o.feature,
		signals: o.signals,
		handBack: 'human',
		tripwires: [],
		issues: [],
		unfixed: 0,
		unverified: [],
		steps: null,
		red: null,
		onBase: 0,
		waiting: [],
		note: null,
		paused: null
	};
	const box = `${YOUR_MOVE}\n>\n${[...kept, ...added].map((l) => `> - ${l}`).join('\n')}\n>\n> ${handBackLine(facts, once)}`;
	if (named !== -1) return [...lines.slice(0, from), box, ...lines.slice(to + 1)].join('\n');
	const [first = '', ...rest] = lines;
	const after = rest.join('\n').replace(/^\n+/, '');
	return after === '' ? `${first}\n\n${box}` : `${first}\n\n${box}\n\n${after}`;
}
