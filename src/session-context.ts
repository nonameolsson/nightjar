// What a Session was given and what the check said of its work, for its page: the prompt and the tools at the start of its Transcript, and the Logbook entries that name it. Pure; known secrets are hidden in everything it gives (src/passages.ts), and the Transcript and the Logbook are never changed.
import { z } from 'zod';
import type { Env } from './git.js';
import type { LogbookEntry } from './logbook.js';
import { secretHider } from './passages.js';

// What the Session started with: the prompt, and the tools it was allowed. Each is null where the Transcript does not hold it.
export interface SessionContext {
	readonly prompt: string | null;
	readonly tools: readonly string[] | null;
}

const Line = z.looseObject({
	type: z.string(),
	subtype: z.string().optional(),
	prompt: z.unknown().optional(),
	tools: z.unknown().optional(),
	message: z.looseObject({ content: z.unknown() }).optional()
});
const Blocks = z.array(z.looseObject({ type: z.string(), text: z.string().optional() }));

// The text a user line gives the Coding agent: a string, or the text blocks of a list. A list of tool results has none.
function promptText(content: unknown): string {
	if (typeof content === 'string') return content.trim();
	const blocks = Blocks.safeParse(content);
	if (!blocks.success) return '';
	return blocks.data
		.flatMap((b) => (b.type === 'text' && b.text !== undefined ? [b.text.trim()] : []))
		.filter((t) => t !== '')
		.join('\n\n');
}

// The Session's context from its Transcript's start: the tools its first process was started with (its `init` line) and the prompt it was given: Nightjar's own prompt line (src/session.ts), else, in a Transcript written before that line, the first user text before the Coding agent first spoke. What a resume was handed afterwards is a Passage's business, not the context. A line that does not parse is skipped.
export function sessionContext(lines: readonly string[], env: Env): SessionContext {
	const hide = secretHider(env);
	let given: string | null = null;
	let prompt: string | null = null;
	let tools: readonly string[] | null = null;
	for (const raw of lines) {
		let value: unknown;
		try {
			value = JSON.parse(raw);
		} catch {
			continue;
		}
		const parsed = Line.safeParse(value);
		if (!parsed.success) continue;
		const line = parsed.data;
		if (line.type === 'assistant') break;
		if (line.type === 'nightjar' && line.subtype === 'prompt') {
			if (given === null && typeof line.prompt === 'string' && line.prompt.trim() !== '')
				given = hide(line.prompt.trim());
		} else if (line.type === 'system' && line.subtype === 'init' && tools === null) {
			if (Array.isArray(line.tools))
				tools = line.tools.flatMap((t: unknown) => (typeof t === 'string' ? [hide(t)] : []));
		} else if (line.type === 'user' && prompt === null) {
			const text = promptText(line.message?.content);
			if (text !== '') prompt = hide(text);
		}
	}
	return { prompt: given ?? prompt, tools };
}

// One thing the check said of the Session's work, as the Logbook holds it.
export type CheckResult =
	// the check failed, and `report` is the gate report fix round `round` of `rounds` was handed
	| {
			readonly kind: 'check';
			readonly at: string;
			readonly round: number;
			readonly rounds: number;
			readonly report: string;
	  }
	// the quick command failed before the check ran, and `report` is its output as Quick round `round` of `rounds` was handed it
	| {
			readonly kind: 'quick';
			readonly at: string;
			readonly command: string;
			readonly round: number;
			readonly rounds: number;
			readonly report: string;
	  }
	// the check was red on failing tests outside the Feature's change, and its re-run on the same commit was green: `tests` are the flaky ones
	| { readonly kind: 'flaky'; readonly at: string; readonly tests: readonly string[] };

// The results the Feature's Logbook (oldest first) holds for one Session's work: each red check with its gate report, each Flake re-run and each Quick command that failed. The entries of another Session of the Feature are not this one's, and a fix round that resumed the Session counts as it.
export function sessionResults(
	book: readonly LogbookEntry[],
	session: string,
	env: Env
): CheckResult[] {
	const hide = secretHider(env);
	return book.flatMap((e): CheckResult[] => {
		if (e.session !== session) return [];
		if (e.kind === 'checkRed')
			return [
				{ kind: 'check', at: e.at, round: e.round, rounds: e.rounds, report: hide(e.report) }
			];
		if (e.kind === 'quickRed')
			return [
				{
					kind: 'quick',
					at: e.at,
					command: hide(e.command),
					round: e.round,
					rounds: e.rounds,
					report: hide(e.report)
				}
			];
		if (e.kind === 'flaky') return [{ kind: 'flaky', at: e.at, tests: e.tests.map(hide) }];
		return [];
	});
}
