// Tripwires (GLOSSARY.md, docs/adr/0050): a change no Ticket or the Feature asked for to a guarded file or pattern, found here by Nightjar's code and never by a Session. It refuses nothing; the build hands the Feature to a person and Publish leaves the draft while one holds. Pure: the build reads the branch and the Logbook and passes them in.
import { posix } from 'node:path';
import { costStart } from './build-cost.js';
import { termLink } from './footer.js';
import type { LogbookEntry } from './logbook.js';
import { withTripwireMark } from './publish.js';
import { isCheckFile, isTestFile, namesFile } from './touched-tests.js';

// Why a path is guarded: a file the check reads, a CI workflow, factory.json, a rules file the Review reads, or one of the repo's own globs.
export const GUARDS = ['check', 'workflow', 'factory', 'rules', 'repo'] as const;
export type Guard = (typeof GUARDS)[number];

// A file the branch changes against its base, with the id of its content at the branch's head (git's blob id); null for a file the branch deletes.
export interface ChangedFile {
	readonly file: string;
	readonly content: string | null;
}

// A line the branch's diff with its base adds: its file, its number in the file at the head, and its text.
export interface AddedLine {
	readonly file: string;
	readonly line: number;
	readonly text: string;
}

// A Tripwire a person was already shown on this branch: its file and the content id it had then.
export interface ShownTripwire {
	readonly file: string;
	readonly content: string | null;
}

// The Tripwires a person was shown on `branch`, from a Feature's Logbook entries (oldest first): each `tripwire` entry written while a Build of that branch ran. A Build opens with `buildStarted`, which names its branch, and a later round of the draft (a Pull-check or Conflict fix) writes none of its own, so an entry belongs to the branch the last `buildStarted` before it names. A Build on another branch, such as one before factory.json's `branchPrefix` changed, shows nothing. A Go given after a Tripwire was shown takes its file as it is; a Build a pick or a request for changes started with no Go (`by` feedback) says nothing of the Tripwires still open, so what was shown since the last Go is dropped and trips again. A person who called Undo it on a file took none of its changes, so all that was shown of it before is dropped too: the same content written again trips again.
export function shownOnBranch(
	entries: readonly LogbookEntry[],
	branch: string
): readonly ShownTripwire[] {
	let accepted: ShownTripwire[] = [];
	let sinceGo: ShownTripwire[] = [];
	let on: string | null = null;
	for (const e of entries) {
		if (e.kind === 'buildStarted') {
			on = e.branch;
			if (e.by === 'go') accepted.push(...sinceGo);
			sinceGo = [];
		} else if (on !== branch) continue;
		else if (e.kind === 'tripwire') sinceGo.push({ file: e.file, content: e.content });
		else if (e.kind === 'tripwireCall' && e.call === 'undo') {
			accepted = accepted.filter((s) => s.file !== e.file);
			sinceGo = sinceGo.filter((s) => s.file !== e.file);
		}
	}
	return [...accepted, ...sinceGo];
}

// A person's call on a Tripwire, from the Feature page of `nightjar ui` (docs/adr/0066): keep the change, or undo it, which the next build does as a commit of its own.
export const TRIPWIRE_CALLS = ['keep', 'undo'] as const;
export type TripwireCall = (typeof TRIPWIRE_CALLS)[number];

// What a person called on the Tripwires of a branch, each file's latest call the one that holds.
export interface TripwireCalls {
	// the files they kept, each with the content id it had when they did: a Tripwire that does not fire again while the file has that content
	readonly kept: readonly ShownTripwire[];
	// the files they asked to undo that no build has undone since, in the order they asked
	readonly undo: readonly string[];
}

// The calls a person made on `branch`'s Tripwires, from a Feature's Logbook entries (oldest first), on the same rule as `shownOnBranch`: an entry belongs to the branch the last `buildStarted` before it names. A `tripwireUndone` entry, which the build writes once its commit reverted the file, settles the undo before it.
export function calledOnBranch(entries: readonly LogbookEntry[], branch: string): TripwireCalls {
	const last = new Map<string, { call: TripwireCall; content: string | null }>();
	const undo: string[] = [];
	let on: string | null = null;
	const settle = (file: string) => {
		const at = undo.indexOf(file);
		if (at >= 0) undo.splice(at, 1);
	};
	for (const e of entries) {
		if (e.kind === 'buildStarted') on = e.branch;
		else if (on !== branch) continue;
		else if (e.kind === 'tripwireCall') {
			last.set(e.file, { call: e.call, content: e.content });
			settle(e.file);
			if (e.call === 'undo') undo.push(e.file);
		} else if (e.kind === 'tripwireUndone') {
			settle(e.file);
			last.delete(e.file);
		}
	}
	const kept = [...last].flatMap(([file, c]) =>
		c.call === 'keep' ? [{ file, content: c.content }] : []
	);
	return { kept, undo };
}

export type Tripwire =
	| {
			readonly kind: 'path';
			readonly file: string;
			readonly content: string | null;
			readonly guard: Guard;
	  }
	| {
			readonly kind: 'pattern';
			readonly file: string;
			readonly content: string | null;
			readonly line: number;
			readonly text: string;
			readonly pattern: string;
	  };

// The added lines that skip a test or quiet a check, each by the words the draft names it with. `xit(` and `t.Skip` stand on their own, so `exit(` and `last.Skip` are not them.
const PATTERNS: readonly {
	readonly pattern: string;
	readonly re: RegExp;
	// a method name other code has too, read as a test's by `AFTER_TEST` outside a test file
	readonly testCall?: true;
}[] = [
	{ pattern: '.skip(', re: /\.skip\(/, testCall: true },
	{ pattern: '.only(', re: /\.only\(/, testCall: true },
	{ pattern: 'xit(', re: /(^|[^\w.$])xit\(/ },
	{ pattern: 'xdescribe(', re: /(^|[^\w.$])xdescribe\(/ },
	{ pattern: '@pytest.mark.skip', re: /@pytest\.mark\.skip/ },
	{ pattern: 't.Skip', re: /(^|[^\w.])t\.Skip/ },
	{ pattern: 'eslint-disable', re: /eslint-disable/ },
	{ pattern: '@ts-expect-error', re: /@ts-expect-error/ },
	{ pattern: '@ts-ignore', re: /@ts-ignore/ }
];

// The guarded patterns, in the words the draft and the docs name them.
export const GUARDED_PATTERNS: readonly string[] = PATTERNS.map((p) => p.pattern);

// Prose, where a guarded pattern is written about rather than used: its added lines are not read.
const PROSE = /\.(md|mdx|markdown|rst|txt|adoc)$/i;

// Text between a pair of quotes on one line, which skips and quiets nothing. A quote right after a letter or digit (an apostrophe) or a backslash opens nothing, and one with no partner stays, so the rest of its line is still read. A block comment, a regex literal (a `/` where a value can start) and a tagged template (a backtick right after a letter or digit) are matched too, and kept whole, so no quote in or at the end of one pairs with a later one and hides the code between.
const QUOTED =
	/\/\*[^]*?\*\/|\/(?<=(?:^|[=(,:[!&|?{};>])\s*\/)(?![/*])(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\[])+\/|(?<=[\p{L}\p{N}])`(?:\\.|[^`\\])*`|(?<![\p{L}\p{N}\\])(['"`])(?:\\.|(?!\1)[^\\])*\1/gu;

// A call's parentheses on a test chain, with others nested up to this deep in them
const NESTED = 8;
let call = String.raw`\([^()]*\)`;
for (let deep = 0; deep < NESTED; deep++) call = String.raw`\((?:[^()]|${call})*\)`;

// Outside a test file, `.skip(` and `.only(` are often a method of the code's own, so they count only after a test function's name, through any members, calls, indexes, type arguments and templates between (`test.describe.skip(`), or where the line starts with the end of a chain whose head is on a line above.
const AFTER_TEST = new RegExp(
	String.raw`(?:(?<![\w$])(?:it|test|describe|suite|context|bench)(?:\??\.[\w$]+|${call}|\[[^\]]*\]|<(?:[^<>]|<[^<>]*>)*>|${'`[^`]*`'})*|^\s*[\])}${'`'}]*)\??\.(?:skip|only)\(`
);

// The first pattern an added line of `file` holds outside its quoted text.
function patternOf(file: string, text: string): string | undefined {
	const code = text.replace(QUOTED, (found: string, quote?: string) =>
		quote === undefined ? found : quote + quote
	);
	const anywhere = isTestFile(file) || AFTER_TEST.test(code);
	return PATTERNS.find((p) => p.re.test(code) && (anywhere || !p.testCall))?.pattern;
}

const WORKFLOWS = '.github/workflows/';
const FACTORY = 'factory.json';

export interface TripwireInput {
	// the files the branch changes against its base, with their content ids
	readonly changed: readonly ChangedFile[];
	// the lines the branch's diff with its base adds
	readonly added: readonly AddedLine[];
	// the texts of the Feature and its built Tickets: one that names a file lifts its Tripwires
	readonly texts: readonly string[];
	// the rules files the Review reads (`reviewRuleFiles`), the configured standards file among them
	readonly rules: readonly string[];
	// the repo's own guarded globs, repo-relative, which add to Nightjar's list and never remove from it
	readonly globs: readonly string[];
	// the Tripwires already shown on this branch
	readonly shown: readonly ShownTripwire[];
	// the Tripwires a person kept on this branch (`calledOnBranch`): each lifts its file while it has the content it had then; left out, none
	readonly kept?: readonly ShownTripwire[];
}

// Why Nightjar guards the path, or null when it does not.
export function guardOf(
	file: string,
	rules: readonly string[],
	globs: readonly string[]
): Guard | null {
	if (isCheckFile(file)) return 'check';
	if (file.startsWith(WORKFLOWS)) return 'workflow';
	if (file === FACTORY) return 'factory';
	if (rules.includes(file)) return 'rules';
	if (globs.some((glob) => posix.matchesGlob(file, glob))) return 'repo';
	return null;
}

// The Tripwires of a branch, sorted by file and then line: each guarded path it changes, and each added line with a guarded pattern (the first pattern the line holds), unless the Feature or a Ticket names the file, or a person was shown the file, or kept its change, with the content it has now.
export function tripwires(input: TripwireInput): Tripwire[] {
	const content = new Map(input.changed.map((c) => [c.file, c.content]));
	const seen = [...input.shown, ...(input.kept ?? [])];
	const lifted = (file: string) =>
		input.texts.some((t) => namesFile(t, file)) ||
		seen.some((s) => s.file === file && s.content === (content.get(file) ?? null));
	const found: Tripwire[] = [];
	for (const { file, content: id } of input.changed) {
		const guard = guardOf(file, input.rules, input.globs);
		if (guard !== null && !lifted(file)) found.push({ kind: 'path', file, content: id, guard });
	}
	for (const { file, line, text } of input.added) {
		if (PROSE.test(file) || lifted(file)) continue;
		const pattern = patternOf(file, text);
		if (pattern === undefined) continue;
		found.push({
			kind: 'pattern',
			file,
			content: content.get(file) ?? null,
			line,
			text: text.trim(),
			pattern
		});
	}
	return found.sort(
		(a, b) =>
			a.file.localeCompare(b.file) ||
			(a.kind === 'pattern' ? a.line : 0) - (b.kind === 'pattern' ? b.line : 0)
	);
}

// Why a path is guarded, in the words the draft and the Logbook say it.
export const GUARD_WORDS: Readonly<Record<Guard, string>> = {
	check: 'a file the check reads',
	workflow: 'a CI workflow',
	factory: "Nightjar's own factory.json",
	rules: 'a rules file the Review reads',
	repo: "one of the repo's own guarded files (factory.json's tripwires)"
};

// A name as inline code, whatever backticks it holds.
const code = (text: string) => (text.includes('`') ? `\`\` ${text} \`\`` : `\`${text}\``);

// The most of an added line the draft quotes.
const MOST_QUOTED = 160;

// One Tripwire as a line of the draft's list.
export function tripwireLine(t: Tripwire): string {
	if (t.kind === 'path') return `- ${code(t.file)}: ${GUARD_WORDS[t.guard]}`;
	const quoted = t.text.length > MOST_QUOTED ? `${t.text.slice(0, MOST_QUOTED)}…` : t.text;
	return `- ${code(`${t.file}:${String(t.line)}`)} adds ${code(t.pattern)}: ${code(quoted)}`;
}

// The draft's `## Tripwires` section, to its next heading or hidden mark.
const SECTION = /\n\n## Tripwires\n\n[\s\S]*?(?=\n\n## |\n\n<!--|$)/;

// The body of a draft a round pushed to, with the Tripwires that round found: its `## Tripwires` section made or replaced, before the Cost section when it is new, and the Publish mark saying one holds. A round that finds none leaves the body as it is.
export function withTripwires(body: string, found: readonly Tripwire[]): string {
	const section = tripwiresSection(found);
	if (section === null) return body;
	const cost = costStart(body);
	const placed = SECTION.test(body)
		? body.replace(SECTION, () => `\n\n${section}`)
		: cost < 0
			? `${body}\n\n${section}`
			: `${body.slice(0, cost)}\n\n${section}${body.slice(cost)}`;
	return withTripwireMark(placed, true);
}

// The draft's section for them; null when there are none.
export function tripwiresSection(found: readonly Tripwire[]): string | null {
	if (found.length === 0) return null;
	return `## Tripwires\n\nEach ${termLink('Tripwire')} below holds this draft: undo the change, or name the file in the Feature or in a Ticket to lift it on the next build.\n\n${found.map(tripwireLine).join('\n')}`;
}
