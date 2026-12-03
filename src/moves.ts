// A Session's transcript (the Coding agent's stream-json) as its Moves (GLOSSARY.md): each stretch of the agent's own words, and each call of a tool with what came back. Known secrets are hidden in each line before any Move is made, so no Move holds one; the transcript itself is never changed.
import { relative, isAbsolute } from 'node:path';
import { z } from 'zod';
import type { Env } from './git.js';
import { lineDiff, type DiffLine } from './line-diff.js';
import { elapsed, idText, tokens as tokenCount } from './view-text.js';

export type MoveKind =
	'words' | 'read' | 'search' | 'edit' | 'write' | 'command' | 'check' | 'subagent' | 'other';

// The tokens of the assistant message a Move came in; input counts the cached tokens as well.
export interface MoveTokens {
	readonly input: number;
	readonly output: number;
}

// One change an edit made: its lines, and whether it changed every match of its old text.
export interface MoveDiff {
	readonly lines: readonly DiffLine[];
	readonly replaceAll: boolean;
}

export interface Move {
	// 1 for the first Move of the Session; a transcript only grows, so a Move keeps its number
	readonly n: number;
	// the resume it belongs to, 1 for the Session's first process
	readonly resume: number;
	readonly kind: MoveKind;
	// the tool's name; empty for the agent's words
	readonly tool: string;
	// what it acted on, in one line: a file, a command, a pattern; the words' first line
	readonly target: string;
	// the agent's whole text for words; the tool's whole input, as JSON, for a call
	readonly input: string;
	// what came back, whole; empty for words, and for a call nothing has answered yet
	readonly result: string;
	// what the agent thought before it, where the transcript records it
	readonly thinking: string;
	// the tool result's error flag
	readonly errored: boolean;
	readonly durationMs?: number;
	readonly tokens?: MoveTokens;
	// what an Edit, a MultiEdit (one change per edit, in order) or a Write changed, from the call's own text; a Write has only added lines, as what the file held before is not recorded. Absent for any other Move, and for an edit whose input has no text to compare.
	readonly diff?: readonly MoveDiff[];
}

export interface Resume {
	readonly n: number;
}

// A run of back-to-back Moves the timeline folds into one line. `first` to `last` are Move numbers, and a fold never crosses a resume. An edit, a write, a check, the agent's words and any Move that errored are in no fold, and end the run.
interface FoldRange {
	readonly first: number;
	readonly last: number;
	// how many Moves it holds
	readonly count: number;
}

// Moves that only read, two or more in a row: how many of each kind of read they hold.
export interface ReadsFold extends FoldRange {
	readonly kind: 'reads';
	readonly files: number;
	readonly searches: number;
	readonly commands: number;
}

// The same command with the same input and the same result, two or more in a row.
export interface RepeatFold extends FoldRange {
	readonly kind: 'repeat';
}

export type Fold = ReadsFold | RepeatFold;

// How the Coding agent went round in circles: `same-call`, one tool called with the same input three times or more anywhere in the Session; `edit-back`, an edit to a file whose old and new text reverse an earlier edit's on that file; `same-error`, one command erroring with the same output twice or more.
export type LoopKind = 'same-call' | 'edit-back' | 'same-error';

// A loop, worked out from the transcript alone. It is only ever shown: the build loop never reads one.
export interface Loop {
	readonly kind: LoopKind;
	// the Move numbers in it, in order; a Move may be in more than one loop
	readonly moves: readonly number[];
}

// Where the page can jump to: the first Move that errored, and the first Move of the loop that starts earliest; null where the Session has none.
export interface Jumps {
	readonly error: number | null;
	readonly loop: number | null;
}

export interface SessionMoves {
	// one per process start in the transcript, in order, including one that made no Move
	readonly resumes: readonly Resume[];
	readonly moves: readonly Move[];
	// the runs of Moves that fold, in order, each Move in at most one
	readonly folds: readonly Fold[];
	// in the order they start
	readonly loops: readonly Loop[];
	readonly jumps: Jumps;
}

export interface MovesOptions {
	// the machine's environment, whose secret-named values are hidden wherever they appear
	readonly env: Env;
	// the repo's check and quick commands: a command that runs either is a check
	readonly check: readonly string[];
}

const KIND_OF_TOOL: Readonly<Record<string, MoveKind>> = {
	Read: 'read',
	NotebookRead: 'read',
	LS: 'read',
	WebFetch: 'read',
	Grep: 'search',
	Glob: 'search',
	WebSearch: 'search',
	Edit: 'edit',
	MultiEdit: 'edit',
	NotebookEdit: 'edit',
	Write: 'write',
	Bash: 'command',
	Task: 'subagent',
	Agent: 'subagent'
};

// The argument that names what a call acted on, the first of these that it has.
const TARGET_ARGUMENTS = [
	'command',
	'file_path',
	'notebook_path',
	'pattern',
	'path',
	'url',
	'query',
	'description'
];

// A test run in the common runners; the repo's own check and quick commands come from factory.json.
const TEST_RUN =
	/(^|[\s;&|(])((npm|pnpm|yarn|bun)\s+(run\s+)?test\b|npx\s+(vitest|jest)\b|vitest\b|jest\b|pytest\b|cargo\s+test\b|go\s+test\b|dotnet\s+test\b)/;

const Line = z.looseObject({
	type: z.string(),
	subtype: z.string().optional(),
	cwd: z.string().optional(),
	parent_tool_use_id: z.string().nullable().optional(),
	message: z
		.looseObject({
			id: z.string().optional(),
			content: z.unknown(),
			usage: z.looseObject({}).optional()
		})
		.optional(),
	tool_use_result: z.unknown().optional()
});
const Blocks = z.array(z.looseObject({ type: z.string() }));
const Text = z.looseObject({ text: z.string() });
const Thinking = z.looseObject({ thinking: z.string() });
const ToolUse = z.looseObject({
	id: z.string().optional(),
	name: z.string(),
	input: z.record(z.string(), z.unknown()).optional()
});
const ToolResult = z.looseObject({
	tool_use_id: z.string().optional(),
	content: z.unknown().optional(),
	is_error: z.boolean().optional()
});

// What stands where a secret was: the variable it came from where that is known, else the shape it had.
const hiddenMarker = (what: string) => `[secret hidden: ${what}]`;

// The shapes of secret the page knows, whatever variable they came from. A private key block with no end line is hidden to the end of its text.
const SECRET_SHAPES: readonly (readonly [RegExp, string])[] = [
	[
		/-----BEGIN ([A-Z0-9]+ )*PRIVATE KEY( BLOCK)?-----[\s\S]*?(-----END ([A-Z0-9]+ )*PRIVATE KEY( BLOCK)?-----|$)/g,
		'a private key'
	],
	[/(?<![A-Za-z0-9])(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g, 'a GitHub token'],
	[/(?<![A-Za-z0-9])sk-ant-[A-Za-z0-9_-]{8,}/g, 'an Anthropic key'],
	[/(?<![A-Za-z0-9])(AKIA|ASIA)[A-Z0-9]{16}(?![A-Za-z0-9])/g, 'an AWS access key id']
];

// A variable whose value is a secret by its name: TOKEN, SECRET, KEY or PASSWORD anywhere in it, PAT only as a word of its own (GH_PAT, not PATH).
const SECRET_NAME = /TOKEN|SECRET|KEY|PASSWORD|(^|[^A-Z0-9])PAT([^A-Z0-9]|$)/i;
// a shorter value would hide ordinary words
const SECRET_LENGTH = 8;

// Hides every known secret in a text: the value of each secret-named variable in `env`, named by the variable, then each known shape. The longest value goes first, so one value inside another is hidden whole.
export function secretHider(env: Env): (text: string) => string {
	const values = Object.entries(env)
		.filter(
			(e): e is [string, string] =>
				typeof e[1] === 'string' && e[1].length >= SECRET_LENGTH && SECRET_NAME.test(e[0])
		)
		.sort(([a, x], [b, y]) => y.length - x.length || a.localeCompare(b));
	return (text) => {
		let out = text;
		for (const [name, value] of values)
			if (out.includes(value)) out = out.split(value).join(hiddenMarker(`$${name}`));
		for (const [shape, what] of SECRET_SHAPES) out = out.replace(shape, hiddenMarker(what));
		return out;
	};
}

// A parsed line with every text in it hidden, keys and values alike.
function hiddenIn(value: unknown, hide: (text: string) => string): unknown {
	if (typeof value === 'string') return hide(value);
	if (Array.isArray(value)) return value.map((v) => hiddenIn(v, hide));
	if (typeof value === 'object' && value !== null)
		return Object.fromEntries(Object.entries(value).map(([k, v]) => [hide(k), hiddenIn(v, hide)]));
	return value;
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

const count = (value: unknown) => (typeof value === 'number' && value >= 0 ? value : 0);

// A tool result's content is a string or a list of text blocks.
function resultText(content: unknown): string {
	if (typeof content === 'string') return content;
	const blocks = z.array(z.looseObject({ text: z.string().optional() })).safeParse(content);
	return blocks.success ? blocks.data.map((b) => b.text ?? '').join('\n') : '';
}

function tokensOf(usage: Record<string, unknown> | undefined): MoveTokens | undefined {
	if (usage === undefined) return undefined;
	return {
		input:
			count(usage.input_tokens) +
			count(usage.cache_read_input_tokens) +
			count(usage.cache_creation_input_tokens),
		output: count(usage.output_tokens)
	};
}

// The time a tool's own result says it took, which Claude Code records for some tools only.
function durationOf(toolResult: unknown): number | undefined {
	if (typeof toolResult !== 'object' || toolResult === null) return undefined;
	const r = toolResult as Record<string, unknown>;
	for (const key of ['durationMs', 'totalDurationMs']) {
		const value = r[key];
		if (typeof value === 'number' && value >= 0) return value;
	}
	return undefined;
}

// A path under the Session's working directory, as the repo names it.
function shortPath(path: string, cwd: string | null): string {
	if (cwd === null || !isAbsolute(path)) return path;
	const rel = relative(cwd, path);
	return rel === '' || rel.startsWith('..') || isAbsolute(rel) ? path : rel;
}

function targetOf(input: Record<string, unknown>, cwd: string | null): string {
	for (const key of TARGET_ARGUMENTS) {
		const value = input[key];
		if (typeof value === 'string' && oneLine(value) !== '') {
			return key.endsWith('path') ? shortPath(oneLine(value), cwd) : oneLine(value);
		}
	}
	return '';
}

function kindOf(tool: string, input: Record<string, unknown>, check: readonly string[]): MoveKind {
	const kind = KIND_OF_TOOL[tool] ?? 'other';
	if (kind !== 'command') return kind;
	const command = typeof input.command === 'string' ? input.command : '';
	const runsCheck = check.some((c) => c.trim() !== '' && command.includes(c.trim()));
	return runsCheck || TEST_RUN.test(command) ? 'check' : 'command';
}

const EditPart = z.looseObject({
	old_string: z.string(),
	new_string: z.string(),
	replace_all: z.boolean().optional()
});

// What a call changed, from its input, which is hidden already: an Edit's old and new text, each edit of a MultiEdit, a Write's content as added lines. An edit with no text to compare is left out of a MultiEdit's diff.
function diffOf(tool: string, input: Record<string, unknown>): readonly MoveDiff[] | undefined {
	const change = (before: string, after: string, replaceAll: boolean): MoveDiff => ({
		lines: lineDiff(before, after),
		replaceAll
	});
	let diff: MoveDiff[] = [];
	if (tool === 'Edit') {
		const got = EditPart.safeParse(input);
		if (got.success)
			diff = [change(got.data.old_string, got.data.new_string, got.data.replace_all === true)];
	} else if (tool === 'MultiEdit' && Array.isArray(input.edits)) {
		for (const part of input.edits as unknown[]) {
			const got = EditPart.safeParse(part);
			if (got.success)
				diff.push(change(got.data.old_string, got.data.new_string, got.data.replace_all === true));
		}
	} else if (tool === 'Write' && typeof input.content === 'string') {
		diff = [change('', input.content, false)];
	}
	return diff.length === 0 ? undefined : diff;
}

interface Draft {
	n: number;
	resume: number;
	kind: MoveKind;
	tool: string;
	target: string;
	input: string;
	result: string;
	thinking: string;
	errored: boolean;
	durationMs?: number;
	tokens?: MoveTokens;
	diff?: readonly MoveDiff[];
}

// Programs that only print what they are asked about.
const PRINTERS = new Set([
	'cat',
	'ls',
	'grep',
	'egrep',
	'fgrep',
	'rg',
	'find',
	'head',
	'tail',
	'wc',
	'pwd',
	'tree',
	'stat',
	'file',
	'du',
	'which'
]);
const GIT_PRINTS = new Set(['status', 'diff', 'log', 'show', 'ls-files', 'rev-parse']);
// `find` can delete, run or write
const FIND_ACTS = /(^|\s)-(delete|exec|execdir|ok|okdir|fprint|fprintf|fls)(\s|$)/;

// Whether a command only prints: every program in it (on either side of a pipe, `&&`, `||` or `;`) prints, and it has no redirection to a file nor command substitution. `cd` changes no file, so it may lead one. `2>&1` and a discard to /dev/null write nothing.
function printsOnly(command: string): boolean {
	const bare = command.replace(/\d*>&\d+|\d*>>?\s*\/dev\/null/g, '');
	if (/>|`|\$\(/.test(bare)) return false;
	let prints = false;
	for (const part of bare.split(/&&|\|\||[|;\n]/)) {
		const words = part
			.trim()
			.replace(/^(\w+=\S*\s+)+/, '')
			.split(/\s+/);
		const program = (words[0] ?? '').split('/').pop() ?? '';
		if (program === 'cd') continue;
		const printer =
			program === 'git'
				? GIT_PRINTS.has(words[1] ?? '')
				: PRINTERS.has(program) && !(program === 'find' && FIND_ACTS.test(part));
		if (!printer) return false;
		prints = true;
	}
	return prints;
}

// A Move that only reads, so a run of them folds: a Read, a search, or a command that only prints. One that errored never does.
const readsOnly = (move: Move): boolean =>
	!move.errored &&
	(move.kind === 'read' ||
		move.kind === 'search' ||
		(move.kind === 'command' && printsOnly(moveField(move, 'command') ?? '')));

// The runs of Moves that fold. A run of Moves that only read folds first, so a print command repeated inside one stays in it; the commands left over fold when the same one comes back to back with the same input and the same result. A run is two Moves or more, and ends at a resume.
function foldMoves(moves: readonly Move[]): Fold[] {
	const folds: Fold[] = [];
	const runFrom = (at: number, joins: (next: Move) => boolean): number => {
		let end = at;
		for (;;) {
			const next = moves[end + 1];
			if (next === undefined || next.resume !== moves[at]?.resume || !joins(next)) return end;
			end += 1;
		}
	};
	for (let at = 0; at < moves.length;) {
		const move = moves[at];
		if (move === undefined) break;
		let end = at;
		if (readsOnly(move)) {
			end = runFrom(at, readsOnly);
			if (end > at) {
				const run = moves.slice(at, end + 1);
				const countOf = (kind: MoveKind) => run.filter((m) => m.kind === kind).length;
				folds.push({
					kind: 'reads',
					first: move.n,
					last: run.at(-1)?.n ?? move.n,
					count: run.length,
					files: countOf('read'),
					searches: countOf('search'),
					commands: countOf('command')
				});
			}
		} else if (move.kind === 'command' && !move.errored) {
			end = runFrom(
				at,
				(next) =>
					next.kind === 'command' &&
					!next.errored &&
					next.input === move.input &&
					next.result === move.result
			);
			if (end > at)
				folds.push({
					kind: 'repeat',
					first: move.n,
					last: moves[end]?.n ?? move.n,
					count: end - at + 1
				});
		}
		at = end + 1;
	}
	return folds;
}

// A fold in one line, from its first Move: "read 14 files, 3 searches", or the command and how often it ran.
export function foldText(fold: Fold, first: Move): string {
	const times = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;
	if (fold.kind === 'repeat')
		return `${first.target} · ran ${String(fold.count)} times, same result`;
	return [
		fold.files > 0 ? `read ${times(fold.files, 'file', 'files')}` : '',
		fold.searches > 0 ? times(fold.searches, 'search', 'searches') : '',
		fold.commands > 0 ? times(fold.commands, 'command', 'commands') : ''
	]
		.filter((part) => part !== '')
		.join(', ');
}

const MultiEditParts = z.looseObject({ edits: z.array(z.unknown()) });

// The old and new text of each change an Edit or a MultiEdit made; none for any other Move, or one that errored and so changed nothing.
function editsOf(move: Move): { before: string; after: string }[] {
	if (move.errored || (move.tool !== 'Edit' && move.tool !== 'MultiEdit')) return [];
	let input: unknown;
	try {
		input = JSON.parse(move.input);
	} catch {
		return [];
	}
	const multi = MultiEditParts.safeParse(input);
	const parts: unknown[] = move.tool === 'Edit' ? [input] : multi.success ? multi.data.edits : [];
	return parts.flatMap((part) => {
		const got = EditPart.safeParse(part);
		return got.success && got.data.old_string !== got.data.new_string
			? [{ before: got.data.old_string, after: got.data.new_string }]
			: [];
	});
}

// The loops of a Session, by the three rules of `LoopKind`, in the order they start (a tie in the order of the rules). Each rule groups Moves by a key; a group big enough is a loop of every Move in it.
function findLoops(moves: readonly Move[]): Loop[] {
	const loops: Loop[] = [];
	const groups = (keys: (move: Move) => readonly string[]) => {
		const found = new Map<string, number[]>();
		for (const move of moves)
			for (const key of keys(move)) {
				const ns = found.get(key) ?? [];
				if (ns.at(-1) !== move.n) ns.push(move.n);
				found.set(key, ns);
			}
		return found;
	};

	for (const ns of groups((m) =>
		m.tool === '' ? [] : [JSON.stringify([m.tool, m.input])]
	).values())
		if (ns.length >= 3) loops.push({ kind: 'same-call', moves: ns });

	// an edit and one that undoes it share a key, the file and its two texts in either order; the direction tells them apart
	const directions = new Map<string, Set<boolean>>();
	const edits = groups((m) =>
		editsOf(m).map(({ before, after }) => {
			const key = JSON.stringify(
				before < after ? [m.target, before, after] : [m.target, after, before]
			);
			const seen = directions.get(key) ?? new Set<boolean>();
			seen.add(before < after);
			directions.set(key, seen);
			return key;
		})
	);
	for (const [key, ns] of edits)
		if (directions.get(key)?.size === 2) loops.push({ kind: 'edit-back', moves: ns });

	for (const ns of groups((m) =>
		m.tool === 'Bash' && m.errored
			? [JSON.stringify([moveField(m, 'command') ?? m.input, m.result])]
			: []
	).values())
		if (ns.length >= 2) loops.push({ kind: 'same-error', moves: ns });

	return loops.sort((a, b) => (a.moves[0] ?? 0) - (b.moves[0] ?? 0));
}

// A loop in one line, from its first Move: what went round, and how often.
export function loopText(loop: Loop, first: Move): string {
	const times = `${String(loop.moves.length)} times`;
	if (loop.kind === 'same-call')
		return `${[first.tool, first.target].filter((p) => p !== '').join(' ')} · called ${times} with the same input`;
	if (loop.kind === 'edit-back')
		return `${first.target} · edited back to what it was, ${String(loop.moves.length)} edits`;
	return `${first.target} · failed ${times} with the same output`;
}

// The Session as its Moves, in the order they happened. A line that does not parse, or a kind this does not know, is skipped; so is a subagent's own line, which belongs to the subagent Move that started it.
export function sessionMoves(lines: readonly string[], options: MovesOptions): SessionMoves {
	const moves: Draft[] = [];
	const byCall = new Map<string, Draft>();
	// the calls nothing has answered yet, oldest first: a result whose id names no call goes to the first
	const unanswered: Draft[] = [];
	// the messages whose tokens a Move already carries, as each of a message's blocks may come on a line of its own
	const counted = new Set<string>();
	let resumes = 0;
	let cwd: string | null = null;
	let thinking: string[] = [];
	const hide = secretHider(options.env);

	const add = (move: Omit<Draft, 'n' | 'resume' | 'thinking'>) => {
		if (resumes === 0) resumes = 1;
		const draft: Draft = {
			...move,
			n: moves.length + 1,
			resume: resumes,
			thinking: thinking.join('\n\n')
		};
		thinking = [];
		moves.push(draft);
		return draft;
	};

	lines.forEach((raw, index) => {
		let value: unknown;
		try {
			value = hiddenIn(JSON.parse(raw), hide);
		} catch {
			return;
		}
		const parsed = Line.safeParse(value);
		if (!parsed.success) return;
		const line = parsed.data;
		if (line.type === 'system' && line.subtype === 'init') {
			resumes += 1;
			cwd = line.cwd ?? cwd;
			thinking = [];
			// a new process answers none of the calls an earlier one left open
			unanswered.length = 0;
			return;
		}
		if (typeof line.parent_tool_use_id === 'string') return;
		const blocks = Blocks.safeParse(line.message?.content);
		if (!blocks.success) return;

		if (line.type === 'assistant') {
			const message = line.message?.id ?? `line ${String(index)}`;
			// the message's tokens go on its first Move only, so a sum over Moves counts them once
			const tokens = () => {
				if (counted.has(message)) return {};
				const got = tokensOf(line.message?.usage);
				if (got === undefined) return {};
				counted.add(message);
				return { tokens: got };
			};
			for (const block of blocks.data) {
				if (block.type === 'thinking') {
					const got = Thinking.safeParse(block);
					if (got.success && got.data.thinking.trim() !== '')
						thinking.push(got.data.thinking.trim());
				} else if (block.type === 'text') {
					const got = Text.safeParse(block);
					if (!got.success || got.data.text.trim() === '') continue;
					const text = got.data.text.trim();
					add({
						kind: 'words',
						tool: '',
						target: oneLine(text.split('\n')[0] ?? ''),
						input: text,
						result: '',
						errored: false,
						...tokens()
					});
				} else if (block.type === 'tool_use') {
					const got = ToolUse.safeParse(block);
					if (!got.success) continue;
					const input = got.data.input ?? {};
					const diff = diffOf(got.data.name, input);
					const move = add({
						kind: kindOf(got.data.name, input, options.check),
						tool: got.data.name,
						target: targetOf(input, cwd),
						input: JSON.stringify(input, null, 2),
						result: '',
						errored: false,
						...(diff === undefined ? {} : { diff }),
						...tokens()
					});
					if (got.data.id !== undefined) byCall.set(got.data.id, move);
					unanswered.push(move);
				}
			}
		} else if (line.type === 'user') {
			for (const block of blocks.data) {
				if (block.type !== 'tool_result') continue;
				const got = ToolResult.safeParse(block);
				if (!got.success) continue;
				const id = got.data.tool_use_id;
				const move = (id === undefined ? undefined : byCall.get(id)) ?? unanswered[0];
				if (move === undefined) continue;
				const at = unanswered.indexOf(move);
				if (at >= 0) unanswered.splice(at, 1);
				move.result = resultText(got.data.content);
				move.errored = got.data.is_error === true;
				const took = durationOf(line.tool_use_result);
				if (took !== undefined) move.durationMs = took;
			}
		}
	});

	const loops = findLoops(moves);
	return {
		resumes: Array.from({ length: resumes }, (_, i) => ({ n: i + 1 })),
		moves,
		folds: foldMoves(moves),
		loops,
		jumps: {
			error: moves.find((m) => m.errored)?.n ?? null,
			loop: loops.reduce<number | null>((at, l) => {
				const first = l.moves[0];
				return first === undefined || (at !== null && at <= first) ? at : first;
			}, null)
		}
	};
}

// A Move's kind in a word; a Move of no kind of its own is named by its tool.
export const moveKindText = (move: Move): string =>
	move.kind === 'other' && move.tool !== '' ? move.tool : move.kind;

export const moveDuration = (ms: number): string =>
	ms < 1000
		? `${String(Math.round(ms))}ms`
		: ms < 60_000
			? `${(ms / 1000).toFixed(1).replace(/\.0$/, '')}s`
			: elapsed(ms);

// What a Move took, where the transcript says: its duration and its message's tokens.
export function moveSpent(move: Move): string {
	const parts: string[] = [];
	if (move.durationMs !== undefined) parts.push(moveDuration(move.durationMs));
	if (move.tokens !== undefined)
		parts.push(`${tokenCount(move.tokens.input)} in, ${tokenCount(move.tokens.output)} out`);
	return parts.join(' · ');
}

// A field of a call's input, where it is text.
export function moveField(move: Move, key: string): string | null {
	try {
		const input: unknown = JSON.parse(move.input);
		if (typeof input !== 'object' || input === null) return null;
		const value = (input as Record<string, unknown>)[key];
		return typeof value === 'string' ? value : null;
	} catch {
		return null;
	}
}

// Where a Move was made, for its copied text: the Session, and the Feature and Ticket the ledger gives it.
export interface MoveAbout {
	readonly session: string;
	// null when the ledger has no line for the Session yet
	readonly feature: string | null;
	// null for a Session over the whole Feature, and when the ledger has no line
	readonly ticket: string | null;
}

// A Move as plain text, to paste into an issue or a review where a link to this machine would not open. Its fields are hidden already, so the text holds no secret the page would not show.
export function moveText(move: Move, about: MoveAbout): string {
	const n = String(move.n);
	const where =
		about.feature === null
			? ''
			: about.ticket === null
				? `, Feature ${idText(about.feature)}`
				: `, Ticket ${idText(about.ticket)} of Feature ${idText(about.feature)}`;
	const what =
		move.tool === '' || move.kind === 'other' ? moveKindText(move) : `${move.kind} (${move.tool})`;
	const came = move.kind === 'words' ? '' : move.errored ? 'errored' : 'done';
	const facts = [came, moveSpent(move)].filter((f) => f !== '').join(' · ');
	const part = (name: string, body: string) => `${name}:\n${body === '' ? '(nothing)' : body}`;
	const result = move.result === '' ? 'Nothing came back.' : move.result;
	let body: string[];
	if (move.kind === 'words') body = [move.input];
	else if (move.kind === 'command' || move.kind === 'check')
		body = [part('Command', `$ ${moveField(move, 'command') ?? ''}`), part('Output', result)];
	else if (move.kind === 'subagent')
		body = [part('Prompt', moveField(move, 'prompt') ?? move.input), part('Answer', result)];
	else body = [part('Input', move.input), part('Result', result)];
	return [
		[
			`Move ${n} of Session ${about.session}${where}`,
			`${what}${move.target === '' ? '' : `: ${move.target}`}`,
			...(facts === '' ? [] : [facts])
		].join('\n'),
		...(move.thinking === '' ? [] : [part('Thinking', move.thinking)]),
		...body
	].join('\n\n');
}
