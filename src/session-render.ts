// One rendering of a Session's Transcript (`.factory/logs/<session>.jsonl`, the Coding agent's stream-json) for every view.
import { z } from 'zod';

// summary: the Coding agent's text and one line per Tool call; full: each tool result as well
export type SessionMode = 'summary' | 'full';

// `refused`: a tool call the Session's settings refused, as the transcript's `result` line lists it in `permission_denials`; absent otherwise, and on every line of a Session still running, which has no `result` line yet
export interface SessionLine {
	readonly kind: 'text' | 'tool' | 'result';
	readonly text: string;
	readonly refused?: true;
	// a result the tool reported as an error (a command that exited non-zero, an edit that did not apply); set only when true
	readonly failed?: true;
	// the id of an `Agent` call, set on that call's own line when a Helper's Moves in the transcript name it
	readonly id?: string;
	// set on a line a Helper wrote: the id of the `Agent` call that started it. Absent on the Session's own lines, and on a Helper's line whose parent names no call in the transcript
	readonly helper?: string;
}

// The tool names the Coding agent has called a hand-off by
const AGENT_TOOLS = new Set(['Agent', 'Task']);

// a Tool call is cut to this many characters so it stays one line
const CALL_MAX = 200;
// a tool result is cut to this many characters
const RESULT_MAX = 2000;

// The argument that says most about a Tool call, the first of these that the call has.
const MAIN_ARGUMENTS = [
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
	message: z.looseObject({ content: z.unknown() }).optional(),
	parent_tool_use_id: z.string().nullable().optional()
});
const Blocks = z.array(z.looseObject({ type: z.string() }));
const Text = z.looseObject({ text: z.string() });
const ToolUse = z.looseObject({
	id: z.string().optional(),
	name: z.string(),
	input: z.record(z.string(), z.unknown()).optional()
});
const ToolResult = z.looseObject({
	content: z.unknown().optional(),
	is_error: z.boolean().optional()
});

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

const cut = (text: string, max: number) => {
	const chars = Array.from(text);
	return chars.length <= max ? text : `${chars.slice(0, max - 1).join('')}…`;
};

// A tool call as one line: its name and its main argument, as the transcript and a ledger line's `refused` both show it.
export function call(name: string, input: Record<string, unknown> | undefined): string {
	for (const key of MAIN_ARGUMENTS) {
		const value = input?.[key];
		if (typeof value === 'string' && oneLine(value) !== '') {
			return cut(`${name}: ${oneLine(value)}`, CALL_MAX);
		}
	}
	return cut(name, CALL_MAX);
}

// A tool result's content is a string or a list of text blocks.
function resultText(content: unknown): string {
	if (typeof content === 'string') return content;
	const blocks = z.array(z.looseObject({ text: z.string().optional() })).safeParse(content);
	return blocks.success ? blocks.data.map((b) => b.text ?? '').join('\n') : '';
}

const parsed = (raw: string): unknown => {
	try {
		return JSON.parse(raw);
	} catch {
		return undefined;
	}
};

const Denials = z.looseObject({
	type: z.literal('result'),
	permission_denials: z.array(z.unknown())
});
const Denial = z.looseObject({ tool_use_id: z.string() });

// The ids of the tool calls a transcript's `result` line lists in `permission_denials`; none without such a line.
export function refusedIds(lines: readonly string[]): Set<string> {
	const ids = new Set<string>();
	for (const raw of lines) {
		const line = Denials.safeParse(parsed(raw));
		if (!line.success) continue;
		for (const denial of line.data.permission_denials) {
			const got = Denial.safeParse(denial);
			if (got.success) ids.add(got.data.tool_use_id);
		}
	}
	return ids;
}

// The ids of the `Agent` calls a Helper's Moves name as their parent: the calls they nest under. An `Agent` call nothing names is not among them, so a transcript without Helpers renders as it always did.
function agentCallIds(lines: readonly string[]): Set<string> {
	const ids = new Set<string>();
	const parents = new Set<string>();
	for (const raw of lines) {
		const parent = Line.safeParse(parsed(raw));
		if (parent.success && typeof parent.data.parent_tool_use_id === 'string') {
			parents.add(parent.data.parent_tool_use_id);
		}
	}
	for (const raw of lines) {
		const line = Line.safeParse(parsed(raw));
		if (!line.success || line.data.type !== 'assistant') continue;
		const blocks = Blocks.safeParse(line.data.message?.content);
		if (!blocks.success) continue;
		for (const block of blocks.data) {
			const got = block.type === 'tool_use' ? ToolUse.safeParse(block) : undefined;
			if (
				got?.success &&
				got.data.id !== undefined &&
				parents.has(got.data.id) &&
				AGENT_TOOLS.has(got.data.name)
			) {
				ids.add(got.data.id);
			}
		}
	}
	return ids;
}

function shown(
	raw: string,
	mode: SessionMode,
	refused: ReadonlySet<string>,
	agents: ReadonlySet<string>
): SessionLine[] {
	const line = Line.safeParse(parsed(raw));
	if (!line.success) return [];
	const { type } = line.data;
	if (type !== 'assistant' && !(type === 'user' && mode === 'full')) return [];
	const blocks = Blocks.safeParse(line.data.message?.content);
	if (!blocks.success) return [];
	const parent = line.data.parent_tool_use_id;
	const nest: { helper?: string } =
		typeof parent === 'string' && agents.has(parent) ? { helper: parent } : {};
	const out: SessionLine[] = [];
	for (const block of blocks.data) {
		if (type === 'assistant' && block.type === 'text') {
			const got = Text.safeParse(block);
			if (got.success && oneLine(got.data.text) !== '') {
				out.push({ kind: 'text', text: oneLine(got.data.text), ...nest });
			}
		} else if (type === 'assistant' && block.type === 'tool_use') {
			const got = ToolUse.safeParse(block);
			if (got.success) {
				const text = call(got.data.name, got.data.input);
				const { id } = got.data;
				out.push({
					kind: 'tool',
					text,
					...(id !== undefined && refused.has(id) ? { refused: true as const } : {}),
					...(id !== undefined && agents.has(id) ? { id } : {}),
					...nest
				});
			}
		} else if (type === 'user' && block.type === 'tool_result') {
			const got = ToolResult.safeParse(block);
			const text = got.success ? resultText(got.data.content).trim() : '';
			const failed = got.success && got.data.is_error === true;
			// an empty result says nothing, but an empty failure still says the call failed
			if (text === '' && !failed) continue;
			out.push({
				kind: 'result',
				text: cut(text, RESULT_MAX),
				...(failed ? { failed } : {}),
				...nest
			});
		}
	}
	return out;
}

// A line as plain text for a view that draws no nesting (the Retro's tail, the live status tail): a Helper's line carries a mark, so what a Helper read is told from what the Session did.
export const HELPER_MARK = '[Helper] ';
export const markedText = (line: SessionLine): string =>
	line.helper === undefined ? line.text : `${HELPER_MARK}${line.text}`;

// What a view shows of a Transcript, in order. A line that does not parse, or a kind this does not know, is skipped. A tool call the `result` line lists as refused is marked so.
export function renderSession(
	lines: readonly string[],
	mode: SessionMode = 'summary'
): SessionLine[] {
	const refused = refusedIds(lines);
	const agents = agentCallIds(lines);
	return lines.flatMap((raw) => shown(raw, mode, refused, agents));
}
