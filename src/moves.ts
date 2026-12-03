// A Session's transcript (the Coding agent's stream-json) as its Moves (GLOSSARY.md): each stretch of the agent's own words, and each call of a tool with what came back.
import { relative, isAbsolute } from 'node:path';
import { z } from 'zod';
import type { Env } from './git.js';

export type MoveKind =
	'words' | 'read' | 'search' | 'edit' | 'write' | 'command' | 'check' | 'subagent' | 'other';

// The tokens of the assistant message a Move came in; input counts the cached tokens as well.
export interface MoveTokens {
	readonly input: number;
	readonly output: number;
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
}

export interface Resume {
	readonly n: number;
}

export interface SessionMoves {
	// one per process start in the transcript, in order, including one that made no Move
	readonly resumes: readonly Resume[];
	readonly moves: readonly Move[];
}

export interface MovesOptions {
	// the machine's environment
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
			value = JSON.parse(raw);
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
					const move = add({
						kind: kindOf(got.data.name, input, options.check),
						tool: got.data.name,
						target: targetOf(input, cwd),
						input: JSON.stringify(input, null, 2),
						result: '',
						errored: false,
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

	return {
		resumes: Array.from({ length: resumes }, (_, i) => ({ n: i + 1 })),
		moves
	};
}
