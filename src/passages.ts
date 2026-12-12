// A Session's Transcript (the Coding agent's stream-json) as its Passages (GLOSSARY.md): each stretch of the Coding agent's words, then the Tool calls it made before it next spoke, each with what came back. Known secrets are hidden in each line before any Passage is made, so none holds one; the Transcript itself is never changed.
import { relative, isAbsolute } from 'node:path';
import { z } from 'zod';
import { FAILURE_WORDS, sessionFailures, type Failure } from './failures.js';
import type { Env } from './git.js';
import { lineDiff, type DiffLine } from './line-diff.js';
import { refusedIds, renderSession, type SessionLine } from './session-render.js';
import { elapsed, idText, tokens as tokenCount } from './view-text.js';

export type CallKind =
	'read' | 'search' | 'edit' | 'write' | 'command' | 'check' | 'subagent' | 'other';

// The tokens of the assistant message the words or a Tool call came in; input counts the cached tokens as well.
export interface Tokens {
	readonly input: number;
	readonly output: number;
}

// One change an edit made: its lines, and whether it changed every match of its old text.
export interface CallDiff {
	readonly lines: readonly DiffLine[];
	readonly replaceAll: boolean;
}

export interface ToolCall {
	// 1 for the Session's first Tool call; a Transcript only grows, so a Tool call keeps its number
	readonly n: number;
	// the Passage it is in
	readonly passage: number;
	// the resume it belongs to, 1 for the Session's first process
	readonly resume: number;
	readonly kind: CallKind;
	// the tool's name
	readonly tool: string;
	// what it acted on, in one line: a file, a command, a pattern
	readonly target: string;
	// the tool's whole input, as JSON
	readonly input: string;
	// what came back, whole; empty for a call nothing has answered yet
	readonly result: string;
	// what the Coding agent thought before it, where the Transcript records it
	readonly thinking: string;
	// the tool result's error flag: the Tool call failed
	readonly failed: boolean;
	// a Tool call the Session's settings refused, as the Transcript's closing `result` line lists it in `permission_denials`; absent otherwise, and while the Session runs
	readonly refused?: true;
	// a Tool call nothing has answered yet, so it has neither failed nor succeeded; absent once its result came
	readonly pending?: true;
	// a failed Tool call's Failure class and the Tool call that recovered it (src/failures.ts); absent on one that did not fail
	readonly failure?: Failure;
	readonly durationMs?: number;
	readonly tokens?: Tokens;
	// what an Edit, a MultiEdit (one change per edit, in order) or a Write changed, from the call's own text; a Write has only added lines, as what the file held before is not recorded. Absent for any other Tool call, and for an edit whose input has no text to compare.
	readonly diff?: readonly CallDiff[];
	// on an `Agent` call a Helper's Moves name as their parent: what the Helper said, called and got back, in order, as the shared renderer gives them (`renderSession`, secrets hidden). Absent on any other call, and on an `Agent` call that started no Helper's Moves.
	readonly helper?: readonly SessionLine[];
}

export interface Passage {
	// 1 for the Session's first Passage
	readonly n: number;
	readonly resume: number;
	// what the Coding agent said, whole; empty for Tool calls made before it spoke in a resume
	readonly words: string;
	// what it thought before it spoke
	readonly thinking: string;
	readonly tokens?: Tokens;
	// its Tool calls, in order
	readonly calls: readonly ToolCall[];
}

export interface Resume {
	readonly n: number;
}

// A run of back-to-back Tool calls the timeline folds into one line. `first` to `last` are Tool call numbers, and a fold never crosses a Passage. An edit, a write, a check and any Tool call that failed are in no fold, and end the run.
interface FoldRange {
	readonly first: number;
	readonly last: number;
	// how many Tool calls it holds
	readonly count: number;
}

// Tool calls that only read, two or more in a row: how many of each kind of read they hold.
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

// How the Coding agent went round in circles: `same-call`, one tool called with the same input three times or more anywhere in the Session; `edit-back`, an edit to a file whose old and new text reverse an earlier edit's on that file; `same-error`, one command failing with the same output twice or more.
export type LoopKind = 'same-call' | 'edit-back' | 'same-error';

// A loop, worked out from the Transcript alone. It is only ever shown: the build loop never reads one.
export interface Loop {
	readonly kind: LoopKind;
	// the Tool call numbers in it, in order; a Tool call may be in more than one loop
	readonly calls: readonly number[];
}

// Where the page can jump to: the first failed Tool call the Session did not recover from (src/failures.ts), and the first Tool call of the loop that starts earliest; null where the Session has none. A Session whose failures were all recovered has no `failed`, as one that had none.
export interface Jumps {
	readonly failed: number | null;
	readonly loop: number | null;
}

export interface SessionPassages {
	// one per process start in the Transcript, in order, including one that made no Passage
	readonly resumes: readonly Resume[];
	readonly passages: readonly Passage[];
	// every Passage's Tool calls, in order
	readonly calls: readonly ToolCall[];
	// the runs of Tool calls that fold, in order, each Tool call in at most one
	readonly folds: readonly Fold[];
	// in the order they start
	readonly loops: readonly Loop[];
	readonly jumps: Jumps;
}

export interface PassagesOptions {
	// the machine's environment, whose secret-named values are hidden wherever they appear
	readonly env: Env;
	// the repo's check and quick commands: a command that runs either is a check
	readonly check: readonly string[];
}

const KIND_OF_TOOL: Readonly<Record<string, CallKind>> = {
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

function tokensOf(usage: Record<string, unknown> | undefined): Tokens | undefined {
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
	for (const key of ['durationMs', 'totalDurationMs']) {
		const value: unknown = key in toolResult ? Reflect.get(toolResult, key) : undefined;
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

function kindOf(tool: string, input: Record<string, unknown>, check: readonly string[]): CallKind {
	const kind = KIND_OF_TOOL[tool] ?? 'other';
	if (kind !== 'command') return kind;
	const command = typeof input.command === 'string' ? input.command : '';
	const runsCheck = check.some((c) => c.trim() !== '' && command.includes(c.trim()));
	return runsCheck ? 'check' : 'command';
}

const EditPart = z.looseObject({
	old_string: z.string(),
	new_string: z.string(),
	replace_all: z.boolean().optional()
});

// What a call changed, from its input, which is hidden already: an Edit's old and new text, each edit of a MultiEdit, a Write's content as added lines. An edit with no text to compare is left out of a MultiEdit's diff.
function diffOf(tool: string, input: Record<string, unknown>): readonly CallDiff[] | undefined {
	const change = (before: string, after: string, replaceAll: boolean): CallDiff => ({
		lines: lineDiff(before, after),
		replaceAll
	});
	let diff: CallDiff[] = [];
	if (tool === 'Edit') {
		const got = EditPart.safeParse(input);
		if (got.success)
			diff = [change(got.data.old_string, got.data.new_string, got.data.replace_all === true)];
	} else if (tool === 'MultiEdit' && Array.isArray(input.edits)) {
		const edits: readonly unknown[] = input.edits;
		for (const part of edits) {
			const got = EditPart.safeParse(part);
			if (got.success)
				diff.push(change(got.data.old_string, got.data.new_string, got.data.replace_all === true));
		}
	} else if (tool === 'Write' && typeof input.content === 'string') {
		diff = [change('', input.content, false)];
	}
	return diff.length === 0 ? undefined : diff;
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
const FIND_ACTS = /(^|\s)-(delete|exec|execdir|ok|okdir|fprint|fprint0|fprintf|fls)(\s|$)/;

// Whether a command only prints: every program in it (on either side of a pipe, `&&`, `||`, `;` or a lone `&`, which runs the part before it in the background) prints, and it has no redirection to a file nor command substitution. `cd` changes no file, so it may lead one. `2>&1` and a discard to /dev/null write nothing.
function printsOnly(command: string): boolean {
	const bare = command.replace(/\d*>&\d+|\d*>>?\s*\/dev\/null/g, '');
	if (/>|`|\$\(/.test(bare)) return false;
	let prints = false;
	for (const part of bare.split(/&&|\|\||[|;&\n]/)) {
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

// A Tool call that only reads, so a run of them folds: a Read, a search, or a command that only prints. One that failed never does.
const readsOnly = (call: ToolCall): boolean =>
	!call.failed &&
	(call.kind === 'read' ||
		call.kind === 'search' ||
		(call.kind === 'command' && printsOnly(callField(call, 'command') ?? '')));

// The runs of Tool calls that fold. A run of Tool calls that only read folds first, so a print command repeated inside one stays in it; the commands left over fold when the same one comes back to back with the same input and the same result. A run is two Tool calls or more, and ends with its Passage.
function foldCalls(calls: readonly ToolCall[]): Fold[] {
	const folds: Fold[] = [];
	const runFrom = (at: number, joins: (next: ToolCall) => boolean): number => {
		let end = at;
		for (;;) {
			const next = calls[end + 1];
			if (next === undefined || next.passage !== calls[at]?.passage || !joins(next)) return end;
			end += 1;
		}
	};
	for (let at = 0; at < calls.length;) {
		const call = calls[at];
		if (call === undefined) break;
		let end = at;
		if (readsOnly(call)) {
			end = runFrom(at, readsOnly);
			if (end > at) {
				const run = calls.slice(at, end + 1);
				const countOf = (kind: CallKind) => run.filter((m) => m.kind === kind).length;
				folds.push({
					kind: 'reads',
					first: call.n,
					last: run.at(-1)?.n ?? call.n,
					count: run.length,
					files: countOf('read'),
					searches: countOf('search'),
					commands: countOf('command')
				});
			}
		} else if (call.kind === 'command' && !call.failed) {
			end = runFrom(
				at,
				(next) =>
					next.kind === 'command' &&
					!next.failed &&
					next.input === call.input &&
					next.result === call.result
			);
			if (end > at)
				folds.push({
					kind: 'repeat',
					first: call.n,
					last: calls[end]?.n ?? call.n,
					count: end - at + 1
				});
		}
		at = end + 1;
	}
	return folds;
}

// A fold in one line, from its first Tool call: "read 14 files, 3 searches", or the command and how often it ran.
export function foldText(fold: Fold, first: ToolCall): string {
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

// The old and new text of each change an Edit or a MultiEdit made; none for any other Tool call, or one that failed and so changed nothing.
function editsOf(call: ToolCall): { before: string; after: string }[] {
	if (call.failed || (call.tool !== 'Edit' && call.tool !== 'MultiEdit')) return [];
	let input: unknown;
	try {
		input = JSON.parse(call.input);
	} catch {
		return [];
	}
	const multi = MultiEditParts.safeParse(input);
	const parts: unknown[] = call.tool === 'Edit' ? [input] : multi.success ? multi.data.edits : [];
	return parts.flatMap((part) => {
		const got = EditPart.safeParse(part);
		return got.success && got.data.old_string !== got.data.new_string
			? [{ before: got.data.old_string, after: got.data.new_string }]
			: [];
	});
}

// The loops of a Session, by the three rules of `LoopKind`, in the order they start (a tie in the order of the rules). Each rule groups Tool calls by a key; a group big enough is a loop of every Tool call in it.
function findLoops(calls: readonly ToolCall[]): Loop[] {
	const loops: Loop[] = [];
	const groups = (keys: (call: ToolCall) => readonly string[]) => {
		const found = new Map<string, number[]>();
		for (const call of calls)
			for (const key of keys(call)) {
				const ns = found.get(key) ?? [];
				if (ns.at(-1) !== call.n) ns.push(call.n);
				found.set(key, ns);
			}
		return found;
	};

	for (const ns of groups((m) => [JSON.stringify([m.tool, m.input])]).values())
		if (ns.length >= 3) loops.push({ kind: 'same-call', calls: ns });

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
		if (directions.get(key)?.size === 2) loops.push({ kind: 'edit-back', calls: ns });

	for (const ns of groups((m) =>
		m.tool === 'Bash' && m.failed
			? [JSON.stringify([callField(m, 'command') ?? m.input, m.result])]
			: []
	).values())
		if (ns.length >= 2) loops.push({ kind: 'same-error', calls: ns });

	return loops.sort((a, b) => (a.calls[0] ?? 0) - (b.calls[0] ?? 0));
}

// A loop in one line, from its first Tool call: what went round, and how often.
export function loopText(loop: Loop, first: ToolCall): string {
	const times = `${String(loop.calls.length)} times`;
	if (loop.kind === 'same-call')
		return `${[first.tool, first.target].filter((p) => p !== '').join(' ')} · called ${times} with the same input`;
	if (loop.kind === 'edit-back')
		return `${first.target} · edited back to what it was, ${String(loop.calls.length)} edits`;
	return `${first.target} · failed ${times} with the same output`;
}

interface CallDraft {
	n: number;
	passage: number;
	resume: number;
	kind: CallKind;
	tool: string;
	target: string;
	input: string;
	result: string;
	thinking: string;
	failed: boolean;
	refused?: true;
	pending?: true;
	failure?: Failure;
	durationMs?: number;
	tokens?: Tokens;
	diff?: readonly CallDiff[];
	helper?: readonly SessionLine[];
}

interface PassageDraft {
	n: number;
	resume: number;
	words: string;
	thinking: string;
	tokens?: Tokens;
	calls: CallDraft[];
}

// The Session as its Passages, in the order they happened. The Coding agent's words start a Passage; a Tool call joins the Passage it spoke last in that resume, or starts one with no words. A line that does not parse, or a kind this does not know, is skipped; so is a subagent's own line, which belongs to the Tool call that started it.
export function sessionPassages(
	lines: readonly string[],
	options: PassagesOptions
): SessionPassages {
	const passages: PassageDraft[] = [];
	const calls: CallDraft[] = [];
	const byCall = new Map<string, CallDraft>();
	// the calls nothing has answered yet, oldest first: a result whose id names no call goes to the first
	const unanswered: CallDraft[] = [];
	// the messages whose tokens the words or a Tool call already carry, as each of a message's blocks may come on a line of its own
	const counted = new Set<string>();
	let resumes = 0;
	let cwd: string | null = null;
	let thinking: string[] = [];
	// the Passage a Tool call joins; none at the start of a resume
	let current: PassageDraft | null = null;
	const hide = secretHider(options.env);

	const thought = () => {
		const said = thinking.join('\n\n');
		thinking = [];
		return said;
	};
	// the thinking before the words is theirs; a Passage with no words has none, as it goes to its first Tool call
	const startPassage = (words: string, tokens: { tokens?: Tokens }) => {
		if (resumes === 0) resumes = 1;
		const passage: PassageDraft = {
			n: passages.length + 1,
			resume: resumes,
			words,
			thinking: words === '' ? '' : thought(),
			...tokens,
			calls: []
		};
		passages.push(passage);
		current = passage;
		return passage;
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
			current = null;
			// a new process answers none of the calls an earlier one left open
			unanswered.length = 0;
			return;
		}
		if (typeof line.parent_tool_use_id === 'string') return;
		const blocks = Blocks.safeParse(line.message?.content);
		if (!blocks.success) return;

		if (line.type === 'assistant') {
			const message = line.message?.id ?? `line ${String(index)}`;
			// the message's tokens go on the first of its words or Tool calls only, so a sum counts them once
			const tokens = (): { tokens?: Tokens } => {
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
					startPassage(got.data.text.trim(), tokens());
				} else if (block.type === 'tool_use') {
					const got = ToolUse.safeParse(block);
					if (!got.success) continue;
					const input = got.data.input ?? {};
					const diff = diffOf(got.data.name, input);
					const spent = tokens();
					const passage: PassageDraft = current ?? startPassage('', {});
					const call: CallDraft = {
						n: calls.length + 1,
						passage: passage.n,
						resume: passage.resume,
						kind: kindOf(got.data.name, input, options.check),
						tool: got.data.name,
						target: targetOf(input, cwd),
						input: JSON.stringify(input, null, 2),
						result: '',
						thinking: thought(),
						failed: false,
						pending: true,
						...(diff === undefined ? {} : { diff }),
						...spent
					};
					calls.push(call);
					passage.calls.push(call);
					if (got.data.id !== undefined) byCall.set(got.data.id, call);
					unanswered.push(call);
				}
			}
		} else if (line.type === 'user') {
			for (const block of blocks.data) {
				if (block.type !== 'tool_result') continue;
				const got = ToolResult.safeParse(block);
				if (!got.success) continue;
				const id = got.data.tool_use_id;
				const call = (id === undefined ? undefined : byCall.get(id)) ?? unanswered[0];
				if (call === undefined) continue;
				const at = unanswered.indexOf(call);
				if (at >= 0) unanswered.splice(at, 1);
				call.result = resultText(got.data.content);
				call.failed = got.data.is_error === true;
				delete call.pending;
				const took = durationOf(line.tool_use_result);
				if (took !== undefined) call.durationMs = took;
			}
		}
	});

	for (const id of refusedIds(lines)) {
		const call = byCall.get(id);
		if (call !== undefined) call.refused = true;
	}
	for (const [n, failure] of sessionFailures(passages)) {
		const call = calls[n - 1];
		if (call !== undefined) call.failure = failure;
	}
	// a Helper's Moves, from the shared renderer over the lines with their secrets hidden, go to the `Agent` call they name
	if (lines.some((raw) => raw.includes('"parent_tool_use_id":"'))) {
		const hidden = lines.map((raw) => {
			try {
				return JSON.stringify(hiddenIn(JSON.parse(raw), hide));
			} catch {
				return raw;
			}
		});
		const moves = new Map<string, SessionLine[]>();
		for (const move of renderSession(hidden, 'full')) {
			if (move.helper !== undefined)
				moves.set(move.helper, [...(moves.get(move.helper) ?? []), move]);
		}
		for (const [id, helper] of moves) {
			const call = byCall.get(id);
			if (call !== undefined) call.helper = helper;
		}
	}
	const loops = findLoops(calls);
	return {
		resumes: Array.from({ length: resumes }, (_, i) => ({ n: i + 1 })),
		passages,
		calls,
		folds: foldCalls(calls),
		loops,
		jumps: {
			failed: calls.find((c) => c.failed && (c.failure?.recovered ?? null) === null)?.n ?? null,
			loop: loops.reduce<number | null>((at, l) => {
				const first = l.calls[0];
				return first === undefined || (at !== null && at <= first) ? at : first;
			}, null)
		}
	};
}

// A Tool call's kind in a word; a Tool call of no kind of its own is named by its tool.
export const callKindText = (call: ToolCall): string =>
	call.kind === 'other' ? call.tool : call.kind;

export const duration = (ms: number): string =>
	ms < 1000
		? `${String(Math.round(ms))}ms`
		: ms < 60_000
			? `${(ms / 1000).toFixed(1).replace(/\.0$/, '')}s`
			: elapsed(ms);

// What the words or a Tool call took, where the Transcript says: its duration and its message's tokens.
export function spentText(item: {
	readonly durationMs?: number;
	readonly tokens?: Tokens;
}): string {
	const parts: string[] = [];
	if (item.durationMs !== undefined) parts.push(duration(item.durationMs));
	if (item.tokens !== undefined)
		parts.push(`${tokenCount(item.tokens.input)} in, ${tokenCount(item.tokens.output)} out`);
	return parts.join(' · ');
}

// A field of a Tool call's input, where it is text.
export function callField(call: ToolCall, key: string): string | null {
	try {
		const input: unknown = JSON.parse(call.input);
		if (typeof input !== 'object' || input === null) return null;
		const value: unknown = key in input ? Reflect.get(input, key) : undefined;
		return typeof value === 'string' ? value : null;
	} catch {
		return null;
	}
}

// Where the words or a Tool call were, for its copied text: the Session, and the Feature and Ticket the ledger gives it.
export interface About {
	readonly session: string;
	// null when the ledger has no line for the Session yet
	readonly feature: string | null;
	// null for a Session over the whole Feature, and when the ledger has no line
	readonly ticket: string | null;
}

const whereText = (about: About) =>
	about.feature === null
		? ''
		: about.ticket === null
			? `, Feature ${idText(about.feature)}`
			: `, Ticket ${idText(about.ticket)} of Feature ${idText(about.feature)}`;

const part = (name: string, body: string) => `${name}:\n${body === '' ? '(nothing)' : body}`;

// A Tool call as plain text, to paste into an issue or a review where a link to this machine would not open. Its fields are hidden already, so the text holds no secret the page would not show.
export function callText(call: ToolCall, about: About): string {
	const what = call.kind === 'other' ? call.tool : `${call.kind} (${call.tool})`;
	const failure = call.failure;
	const facts = [
		call.failed ? 'failed' : 'done',
		failure === undefined ? '' : FAILURE_WORDS[failure.class],
		failure === undefined
			? ''
			: failure.recovered === null
				? 'not recovered'
				: `recovered at Tool call ${String(failure.recovered)}`,
		call.refused === true ? 'refused' : '',
		spentText(call)
	]
		.filter((f) => f !== '')
		.join(' · ');
	const result = call.result === '' ? 'Nothing came back.' : call.result;
	let body: string[];
	if (call.kind === 'command' || call.kind === 'check')
		body = [part('Command', `$ ${callField(call, 'command') ?? ''}`), part('Output', result)];
	else if (call.kind === 'subagent')
		body = [part('Prompt', callField(call, 'prompt') ?? call.input), part('Answer', result)];
	else body = [part('Input', call.input), part('Result', result)];
	return [
		[
			`Tool call ${String(call.n)} of Session ${about.session}${whereText(about)}`,
			`${what}${call.target === '' ? '' : `: ${call.target}`}`,
			facts
		].join('\n'),
		...(call.thinking === '' ? [] : [part('Thinking', call.thinking)]),
		...body
	].join('\n\n');
}

// A Passage's words as plain text, as `callText` gives a Tool call.
export function wordsText(passage: Passage, about: About): string {
	const spent = spentText(passage);
	return [
		[
			`Passage ${String(passage.n)} of Session ${about.session}${whereText(about)}`,
			"The Coding agent's words",
			...(spent === '' ? [] : [spent])
		].join('\n'),
		...(passage.thinking === '' ? [] : [part('Thinking', passage.thinking)]),
		passage.words
	].join('\n\n');
}
