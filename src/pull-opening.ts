// The opening of a draft pull request body, after its ended line (docs/adr/0049): the Your move box, a line for each thing the build left to a person and how to hand the Feature back. Each line names the action and links to the section of the body, or the Review thread, where the person acts, and names the fold the section is in, as a link may not open a closed fold; the full sections stay further down. The box shows `MOST_LINES` lines and counts the rest, saying where they are. Like the ended line, it describes the commit the build ended at, never the Feature's state now. Plain lists, no checkboxes: a rebuild rewrites the body, and a person's ticks would be lost.
import { createHash } from 'node:crypto';
import { z } from 'zod';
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

// The most lines the box shows, the count of the rest and the hand-back line apart.
const MOST_LINES = 5;

// The most characters of a Step's item the box shows.
const MOST_ITEM = 160;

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
	// the items the Workflow's Steps left, which its section lists in full; null when no Workflow ran one
	readonly steps: { readonly workflow: string; readonly items: readonly string[] } | null;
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

// a term written without its link
const plain: Once = (term, text = term) => text;

// One line of the box: `say` writes it, and `place` is where the body tells of it in full, which the count names when the box has no room for it. `held`: the line as a box already says it.
interface Line {
	readonly place: string;
	readonly say: (once: Once) => string;
	readonly held?: string;
}

// The place of a line whose item is told in no part of the body, only in the Feature's comments.
const COMMENTS = 'the comments on';

// One line for each file the Tripwires are in: how many added lines tripped and which patterns, and whether the branch changed a guarded file. `where`: the Tripwires section, as a link.
function tripwireLines(found: readonly Tripwire[], where: string, place: string): Line[] {
	return [...new Set(found.map((t) => t.file))].map((file) => {
		const here = found.filter((t) => t.file === file);
		const added = here.flatMap((t) => (t.kind === 'pattern' ? [t.pattern] : []));
		const changed = added.length < here.length;
		const patterns = either([...new Set(added)].map(code), 'and');
		const tripped = plural(added.length, 'added line');
		const what =
			added.length === 0
				? `the branch changed ${code(file)}, and no Ticket names it`
				: changed
					? `the branch changed ${code(file)}, where ${tripped} tripped (${patterns}), and no Ticket names it`
					: `${tripped} in ${code(file)} tripped (${patterns}), and no Ticket names the file`;
		return {
			place,
			say: (once) => `**${once('Tripwire')}**: ${what}; keep it or undo it (${where}).`
		};
	});
}

// Where a first sentence ends: its mark, with what closes a quote or code after it, before a new sentence or the end. The stop of "e.g." and "i.e." ends none.
const SENTENCE_END = /(?<!\b(?:e\.g|i\.e|vs))[.!?]["'”’)\]`*]*(?=\s+["'“‘([`*]*\p{Lu}|\s+`|$)/u;

// A Step's item as the box says it: whole when it is short enough, else its first sentence, and else that sentence cut at a word. The Workflow's section holds it whole.
function shortened(item: string): string {
	if (item.length <= MOST_ITEM) return item;
	const end = SENTENCE_END.exec(item);
	const first = end === null ? item : item.slice(0, end.index + end[0].length);
	if (first.length <= MOST_ITEM) return first;
	// room for the "…", and for the backtick that closes code the cut went through
	const head = first.slice(0, MOST_ITEM - 1);
	const space = head.lastIndexOf(' ');
	const words = (
		space > 0
			? head.slice(0, space)
			: Array.from(first)
					.slice(0, MOST_ITEM - 2)
					.join('')
	).replace(/[\s,;:.]+$/, '');
	const open = words.split('`').length % 2 === 0;
	return `${words}${open ? '`' : ''}…`;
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

function handBackLine(
	o: Pick<LeftToAPerson, 'feature' | 'signals' | 'handBack'>,
	once: Once
): string {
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
function yourMoveLines(o: LeftToAPerson): Line[] {
	const review = o.posted === undefined ? section(OPEN_ISSUES) : `[the posted review](${o.posted})`;
	const issues = section(OPEN_ISSUES);
	const lines: Line[] = [
		...tripwireLines(o.tripwires, folded('Tripwires', 'Build'), 'Build'),
		...o.issues.map((p): Line => ({ place: issues, say: (once) => issueLine(p, o.posted, once) }))
	];
	const add = (place: string, say: Line['say']) => lines.push({ place, say });
	if (o.unfixed > 0)
		add(
			issues,
			(once) =>
				`The Review still asked for ${plural(o.unfixed, 'change')} after its ${once('Review round', 'Review rounds')}; make ${o.unfixed === 1 ? 'it' : 'them'} on the branch, or give the Go again (${review}).`
		);
	for (const c of o.unverified)
		add(
			'Review',
			() =>
				`Check by hand that #${String(c.ticket)} meets “${clause(c.criterion)}”: the Review could not verify it (${folded('Review', 'Review')}).`
		);
	if (o.steps !== null) {
		const where = folded(`Workflow ${code(o.steps.workflow)}`, 'Build');
		for (const item of o.steps.items) {
			const text = item.replaceAll(/\s+/g, ' ').trim();
			if (text !== '') add('Build', () => `${clause(shortened(text))} (${where}).`);
		}
	}
	if (o.red !== null) {
		const at = `after ${o.red.ticket}, at ${code(shortCommit(o.red.commit))}`;
		const heading = o.red.broken ? 'The check could not run' : 'The check fails';
		const said = o.red.broken
			? `The check could not run ${at}; make it run in the Feature's worktree`
			: `The check failed ${at}; fix it on the branch`;
		add(section(heading), () => `${said} (${section(heading)}).`);
	}
	if (o.onBase > 0)
		add(
			'Build',
			() =>
				`${plural(o.onBase, 'test')} failed on the base commit too; fix ${o.onBase === 1 ? 'it' : 'them'} on the base branch (${folded('Red on the base too', 'Build')}).`
		);
	if (o.waiting.length > 0) {
		const named = o.waiting.length <= MOST_NAMED ? `: ${either(o.waiting, 'and')}` : '';
		add(
			section('Waiting'),
			(once) =>
				`${String(o.waiting.length)} ${once('Ticket', o.waiting.length === 1 ? 'Ticket' : 'Tickets')} waited${named}; see what each waits on (${section('Waiting')}).`
		);
	}
	const { note, paused } = o;
	if (note !== null)
		add(
			section('A note, not code'),
			() =>
				`Read the note the Workflow ${code(note)} wrote under ${code(`${NOTES_FOLDER}/`)} (${section('A note, not code')}).`
		);
	if (paused !== null)
		add('Build', () => `The run paused because ${clause(paused)} (${folded('Paused', 'Build')}).`);
	return lines;
}

// The lines the box counts and does not show: under each place, a short mark of each line told there, by which a later pass knows an item it names again.
type Counted = ReadonlyMap<string, readonly string[]>;

// What tells whether two lines are of the same item: a Tripwire's file, else the failing Pull checks or the conflicts whatever they link, else the words.
function itemOf(line: string): string {
	const said = withoutTermLinks(line);
	const file = said.startsWith('**Tripwire**: ') ? /(``|`) ?(.+?) ?\1/.exec(said)?.[2] : undefined;
	if (file !== undefined) return `tripwire:${file.replace(/:\d+$/, '')}`;
	if (said.startsWith('Make the failing Pull checks green ')) return 'pullChecks';
	if (/^Merge `[^`]*` into the branch and resolve the conflicts/.test(said)) return 'conflicts';
	return said;
}

const markOf = (item: string) => createHash('sha1').update(item).digest('hex').slice(0, 8);

// The line that counts the rest: how many, where each is told, and, unseen, the mark of each.
const COUNT_LINE = /^and \d+ more\b.* <!-- nightjar-more: (\{.*\}) -->$/;

function countLine(counted: Counted): string {
	const n = [...counted.values()].reduce((sum, marks) => sum + marks.length, 0);
	const places = [...counted.keys()];
	const below = places.filter((p) => !p.startsWith(COMMENTS));
	const where = [
		...(below.length === 0 ? [] : [`under ${either(below, 'and')} below`]),
		...places.filter((p) => p.startsWith(COMMENTS)).map((p) => `in ${p}`)
	];
	return `and ${String(n)} more, ${either(where, 'and')}. <!-- nightjar-more: ${JSON.stringify(Object.fromEntries(counted))} -->`;
}

const CountedSchema = z.record(z.string(), z.array(z.string()));

// What a count line's hidden mark holds; nothing for one a person has broken.
function countedIn(mark: string): Counted {
	try {
		return new Map(Object.entries(CountedSchema.parse(JSON.parse(mark))));
	} catch {
		return new Map();
	}
}

// The box: GitHub's alert, the first `MOST_LINES` lines, a count of the rest with those `counted` before, and how to hand the Feature back.
function boxOf(
	lines: readonly Line[],
	counted: Counted,
	back: Pick<LeftToAPerson, 'feature' | 'signals' | 'handBack'>
): string {
	const shown = lines.slice(0, MOST_LINES);
	// a term a line in view holds linked already stays linked once
	const once = linker(shown.map((l) => l.held ?? '').join('\n'));
	const said = shown.map((l) => l.say(once));
	const more = new Map(counted);
	for (const l of lines.slice(MOST_LINES))
		more.set(l.place, [...(more.get(l.place) ?? []), markOf(itemOf(l.say(plain)))]);
	if (more.size > 0) said.push(countLine(more));
	return `${YOUR_MOVE}\n>\n${said.map((l) => `> - ${l}`).join('\n')}\n>\n> ${handBackLine(back, once)}`;
}

// The Your move box of what the build left to a person; null when it left nothing.
export function yourMove(o: LeftToAPerson): string | null {
	const lines = yourMoveLines(o);
	return lines.length === 0 ? null : boxOf(lines, new Map(), o);
}

// What a pass after the build (a Pull-check fix or a Conflict fix) leaves to a person when it hands the Feature over: the Tripwires its push trips, the Pull checks it could not make green, or the conflicts it could not resolve, with whether the body has a Conflicts section to point to.
export type PassLeft =
	| { readonly kind: 'tripwires'; readonly tripwires: readonly Tripwire[] }
	| { readonly kind: 'pullChecks' }
	| { readonly kind: 'conflicts'; readonly base: string; readonly section: boolean };

// What a pass left, as lines of the box. `folds`: the body has its sections in folds, which the words then name; one written before the folds has them in view.
function passLines(left: PassLeft, folds: boolean, feature: string): Line[] {
	const at = (heading: string) => (folds ? folded(heading, 'Build') : section(heading));
	const place = (heading: string) => (folds ? 'Build' : section(heading));
	switch (left.kind) {
		case 'tripwires':
			return tripwireLines(left.tripwires, at('Tripwires'), place('Tripwires'));
		case 'pullChecks':
			return [
				{
					place: place('Pull checks'),
					say: (once) =>
						`Make the failing ${once('Pull checks')} green on the branch, or review the pull request yourself (${at('Pull checks')}).`
				}
			];
		case 'conflicts':
			return [
				{
					place: left.section ? place('Conflicts') : `${COMMENTS} ${feature}`,
					say: () =>
						`Merge ${code(left.base)} into the branch and resolve the conflicts, or review the pull request yourself${left.section ? ` (${at('Conflicts')})` : ''}.`
				}
			];
	}
}

// Where the body tells of a line a box holds, read from what the line links.
function placeOfLine(line: string, feature: string): string {
	const fold = [...line.matchAll(/\(\[[^\]]*\]\(#[^)]*\) in the (Build|Review) fold\)/g)].at(-1);
	if (fold?.[1] !== undefined) return fold[1];
	const inView = [...line.matchAll(/\((\[[^\]]*\]\(#[^)]*\))\)/g)].at(-1);
	if (inView?.[1] !== undefined) return inView[1];
	if (/\[(?:its thread|the posted review)\]\(/.test(line) || line.includes(section(OPEN_ISSUES)))
		return section(OPEN_ISSUES);
	return itemOf(line) === 'conflicts' ? `${COMMENTS} ${feature}` : 'Build';
}

// The box's name line, and the alert's marker line before it, which Azure Repos drops.
const BOX_NAME = /^> \*\*Your move\*\*\s*$/;
const BOX_MARKER = /^> ?\[!IMPORTANT\]\s*$/;

// The box a body holds: its lines of the body, its own lines in view and those it counts; null when the body has none.
function boxIn(body: string) {
	const lines = body.split('\n');
	const named = lines.findIndex((l) => BOX_NAME.test(l));
	if (named === -1) return null;
	// the box runs from its marker, or its name where Azure Repos dropped the marker, through each line that opens with `>`
	const from = named > 0 && BOX_MARKER.test(lines[named - 1] ?? '') ? named - 1 : named;
	let to = named;
	while ((lines[to + 1] ?? '').startsWith('>')) to += 1;
	const held: string[] = [];
	let counted: Counted = new Map();
	for (const l of lines.slice(from, to + 1)) {
		if (!l.startsWith('> - ')) continue;
		const text = l.slice('> - '.length).trimEnd();
		const count = COUNT_LINE.exec(text)?.[1];
		if (count === undefined) held.push(text);
		else counted = countedIn(count);
	}
	return { from, to, held, counted };
}

// Whether the body's box asks a person about a file's Tripwire, in view or counted.
export function boxAsks(body: string): (file: string) => boolean {
	const box = boxIn(body);
	const held = new Set(box?.held.map(itemOf));
	const marks = new Set([...(box?.counted.values() ?? [])].flat());
	return (file) => held.has(`tripwire:${file}`) || marks.has(markOf(`tripwire:${file}`));
}

// The body with its Your move box said anew for a pass after the build that hands the Feature to a person, with needs a person: a line for each thing the pass left, then the box's lines, as what the build left is still the person's, and the hand-back line for the Signal the pass puts on. The box's limit holds, so the lines pushed out join its count, and an item it holds already is said once, by the pass's line. A body with no box, as one written before it or by a build that left nothing, gets one after its first line, the ended line. `feature`: the Feature as the Tracker names it.
export function withYourMove(
	body: string,
	left: PassLeft,
	o: { readonly feature: string; readonly signals: SignalNames }
): string {
	const lines = body.split('\n');
	const had = boxIn(body);
	const added = passLines(left, hasBuildFold(body), o.feature);
	const again = new Set(added.map((l) => itemOf(l.say(plain))));
	const marks = new Set([...again].map(markOf));
	const kept = (had?.held ?? [])
		.filter((text) => !again.has(itemOf(text)))
		.map((text): Line => ({
			place: placeOfLine(text, o.feature),
			say: () => text,
			held: text
		}));
	const counted = new Map(
		[...(had?.counted ?? [])]
			.map(([place, of]) => [place, of.filter((m) => !marks.has(m))] as const)
			.filter(([, of]) => of.length > 0)
	);
	const box = boxOf([...added, ...kept], counted, { ...o, handBack: 'human' });
	if (had !== null)
		return [...lines.slice(0, had.from), box, ...lines.slice(had.to + 1)].join('\n');
	const [first = '', ...rest] = lines;
	const after = rest.join('\n').replace(/^\n+/, '');
	return after === '' ? `${first}\n\n${box}` : `${first}\n\n${box}\n\n${after}`;
}
