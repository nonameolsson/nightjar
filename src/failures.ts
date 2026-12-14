// Each failed Tool call's Failure class and whether the Session Recovered from it (GLOSSARY.md), read from the Tool call's tool, its input and its result alone. Pure: no AI, no Session, no spend. It is only ever read and shown: the build loop never reads it. Every page and command that shows a class or a recovery reads it from here.
import type { CallKind, Passage, ToolCall } from './passages.js';

// The fixed list. A failure that matches no pattern is `other`, never a guess.
export type FailureClass =
	| 'sandbox'
	| 'not allowed'
	| 'edit missed'
	| 'not found'
	| 'check red'
	| 'command failed'
	| 'other';

// A class in the words the page uses.
export const FAILURE_WORDS: Readonly<Record<FailureClass, string>> = {
	sandbox: 'refused by the sandbox',
	'not allowed': 'not allowed',
	'edit missed': 'edit missed',
	'not found': 'not found',
	'check red': 'check red',
	'command failed': 'command failed',
	other: 'other'
};

export interface Failure {
	readonly class: FailureClass;
	// the number of the later Tool call that recovered it; null where none did, or none has yet
	readonly recovered: number | null;
}

// The words of a refusal by the Coding agent's own permissions, as Claude Code writes them: a tool or command not in its allowed list, one that chains or pipes, a directory it may not go to.
const NOT_ALLOWED = [
	/Claude requested permissions to .+, but you haven't granted it yet/i,
	/\bpermission to use \S+.* has been denied\b/i,
	/\bThis command requires approval\b/i,
	/\bFor security, Claude Code may only\b/i
];

// What the sandbox says when it refuses: a port or a path (EPERM, `Operation not permitted`, a read-only file system outside the worktree) or the network (a refused connection, a host it cannot resolve).
const SANDBOX = [
	/\bEPERM\b/,
	/\boperation not permitted\b/i,
	/\bEROFS\b|\bread-only file system\b/i,
	/\bECONNREFUSED\b|\bconnection refused\b/i,
	/\bENOTFOUND\b|\bEAI_AGAIN\b|\bgetaddrinfo\b|\bcould not resolve host\b/i,
	/\bENETUNREACH\b|\bnetwork is unreachable\b/i
];

// An Edit whose old text was not in the file, or matched more than once and was not asked to change every match.
const EDIT_MISSED = [
	/\bString to replace not found in file\b/i,
	/\bFound \d+ matches of the string to replace, but replace_all is false\b/i
];
const EDIT_TOOLS = new Set(['Edit', 'MultiEdit', 'NotebookEdit']);

// A file tool on a path that does not exist.
const NOT_FOUND =
	/\b(?:File|Path|Directory) does not exist\b|\bENOENT\b|\bno such file or directory\b/i;

// A command's last line saying a path does not exist, and where it names the path, that path: `ls: cannot access 'x'`, `cat: x: No such file or directory`, zsh's `no such file or directory: x`, Python's `No such file or directory: 'x'`.
const COMMAND_NOT_FOUND = /\bno such file or directory\b|\bENOENT\b/i;
const PATH_IN_ERROR = [
	/cannot access '([^']+)'/,
	/No such file or directory: '([^']+)'/i,
	/^[\w./-]+: (?:line \d+: )?([^:\s][^:]*): No such file or directory/i,
	/no such file or directory: (\S+)\s*$/i
];

const matches = (patterns: readonly RegExp[], text: string) => patterns.some((p) => p.test(text));

const lastLine = (text: string) =>
	text
		.split('\n')
		.map((l) => l.trim())
		.filter((l) => l !== '')
		.at(-1) ?? '';

// The path a command's last line names as missing; null where it names none this knows.
function missingPath(result: string): string | null {
	const line = lastLine(result);
	if (!COMMAND_NOT_FOUND.test(line)) return null;
	for (const pattern of PATH_IN_ERROR) {
		const path = pattern.exec(line)?.[1]?.trim();
		if (path !== undefined && path !== '') return path;
	}
	return null;
}

const isCommand = (call: ToolCall) => call.kind === 'command' || call.kind === 'check';

// The command a Bash Tool call ran, from its input; empty where it has none.
function commandOf(call: ToolCall): string {
	try {
		const input: unknown = JSON.parse(call.input);
		if (typeof input !== 'object' || input === null) return '';
		const value: unknown = 'command' in input ? Reflect.get(input, 'command') : undefined;
		return typeof value === 'string' ? value.trim() : '';
	} catch {
		return '';
	}
}

// A failed Tool call's class, by the first rule that holds: the Coding agent's permissions, then the sandbox, which a check run in it hits as well, then a missed edit, a missing file, a red check, any other command, and anything else.
export function failureClass(call: ToolCall): FailureClass {
	const text = call.result;
	if (call.refused === true || matches(NOT_ALLOWED, text)) return 'not allowed';
	if (matches(SANDBOX, text)) return 'sandbox';
	if (EDIT_TOOLS.has(call.tool) && matches(EDIT_MISSED, text)) return 'edit missed';
	if (!isCommand(call) && NOT_FOUND.test(text)) return 'not found';
	if (call.kind === 'check') return 'check red';
	if (call.kind === 'command' && COMMAND_NOT_FOUND.test(lastLine(text))) return 'not found';
	if (call.kind === 'command') return 'command failed';
	return 'other';
}

// A Tool call that came back and did not fail; one nothing has answered yet has not succeeded.
const succeeded = (call: ToolCall) => !call.failed && call.pending !== true;

// Whether a later Tool call is one that recovers a failure of this class: of the same kind, on the same target. `sandbox` and `not allowed` are worked out apart, from the next Tool call of the same kind.
function recovers(failure: ToolCall, cls: FailureClass, later: ToolCall): boolean {
	const sameKind = (kind: CallKind) => later.kind === kind;
	switch (cls) {
		case 'edit missed':
			return sameKind(failure.kind) && later.target === failure.target;
		case 'not found': {
			if (failure.kind !== 'command')
				return sameKind(failure.kind) && later.target === failure.target;
			const path = missingPath(failure.result);
			if (!sameKind('command')) return false;
			return path === null
				? commandOf(later) === commandOf(failure)
				: commandOf(later).includes(path);
		}
		case 'check red':
			return sameKind('check');
		case 'command failed':
			return sameKind('command') && commandOf(later) === commandOf(failure);
		case 'other':
			return later.tool === failure.tool && later.target === failure.target;
		default:
			return false;
	}
}

// The Tool call that recovered a failure, or null. A failure in the Session's last Passage is never recovered; a `sandbox` or `not allowed` one is recovered by the Session's next Tool call of the same kind, where that succeeded, as the Session is expected to go another way and not try again; any other by the first later Tool call that succeeded on the same target.
function recoveredBy(
	at: number,
	calls: readonly ToolCall[],
	cls: FailureClass,
	lastPassage: number
): number | null {
	const failure = calls[at];
	if (failure === undefined || failure.passage === lastPassage) return null;
	const later = calls.slice(at + 1);
	if (cls === 'sandbox' || cls === 'not allowed') {
		const next = later.find((c) => c.kind === failure.kind);
		return next !== undefined && succeeded(next) ? next.n : null;
	}
	return later.find((c) => succeeded(c) && recovers(failure, cls, c))?.n ?? null;
}

// Each failed Tool call of a Session, by its number: its class and the Tool call that recovered it. While the Session runs, a failure with nothing after it yet is unrecovered, as one in the last Passage always is.
export function sessionFailures(passages: readonly Passage[]): ReadonlyMap<number, Failure> {
	const calls = passages.flatMap((p) => p.calls);
	const lastPassage = passages.at(-1)?.n ?? 0;
	const found = new Map<number, Failure>();
	calls.forEach((call, at) => {
		if (!call.failed) return;
		const cls = failureClass(call);
		found.set(call.n, { class: cls, recovered: recoveredBy(at, calls, cls, lastPassage) });
	});
	return found;
}
