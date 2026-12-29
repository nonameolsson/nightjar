// Which files a Session read whole, from its Transcript: a Shortlist proposes to close no issue whose file its Session only skimmed (docs/adr/1635), and what the Session says it read is not evidence.
import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

const TextBlock = z.looseObject({ type: z.literal('text'), text: z.string() });

// The Transcript's lines this needs: the Coding agent's Read calls, and what each gave back. A helper's line names the call that started it, and is not the Session's own reading.
const CallSchema = z.looseObject({
	type: z.literal('assistant'),
	parent_tool_use_id: z.null().optional(),
	message: z.looseObject({ content: z.array(z.unknown()) })
});
const ReadSchema = z.looseObject({
	type: z.literal('tool_use'),
	id: z.string(),
	name: z.literal('Read'),
	input: z.looseObject({ file_path: z.string() })
});
const AnswerSchema = z.looseObject({
	type: z.literal('user'),
	parent_tool_use_id: z.null().optional(),
	message: z.looseObject({ content: z.array(z.unknown()) })
});
const ResultSchema = z.looseObject({
	type: z.literal('tool_result'),
	tool_use_id: z.string(),
	content: z.union([z.string(), z.array(z.unknown())]),
	is_error: z.boolean().optional()
});

function parsed(line: string): unknown {
	try {
		return JSON.parse(line);
	} catch {
		// a Session that was killed can leave half a line
		return null;
	}
}

// A path as it is on disk, through any link; as given when it is not there.
function real(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		return path;
	}
}

const resultText = (content: string | readonly unknown[]): string =>
	typeof content === 'string'
		? content
		: content
				.flatMap((block) => {
					const text = TextBlock.safeParse(block);
					return text.success ? [text.data.text] : [];
				})
				.join('\n');

// A line of what Read gives back: its number in the file, then a tab or an arrow, then the line.
const NUMBERED = /^\s*(\d+)(?:\t|→)(.*)$/s;

const linesOf = (text: string) => text.split('\n').map((line) => line.replace(/\r$/, ''));

// What each Read call that did not fail gave back, with the file it read, resolved from `folder`.
function readsIn(transcript: string, folder: string): { file: string; text: string }[] {
	const calls = new Map<string, string>();
	const reads: { file: string; text: string }[] = [];
	for (const line of transcript.split('\n')) {
		if (line.trim() === '') continue;
		const value = parsed(line);
		const call = CallSchema.safeParse(value);
		if (call.success) {
			for (const block of call.data.message.content) {
				const read = ReadSchema.safeParse(block);
				if (read.success) calls.set(read.data.id, real(resolve(folder, read.data.input.file_path)));
			}
			continue;
		}
		const answer = AnswerSchema.safeParse(value);
		if (!answer.success) continue;
		for (const block of answer.data.message.content) {
			const result = ResultSchema.safeParse(block);
			if (!result.success || result.data.is_error === true) continue;
			const file = calls.get(result.data.tool_use_id);
			if (file !== undefined) reads.push({ file, text: resultText(result.data.content) });
		}
	}
	return reads;
}

// The files of `files` whose every line came back from the Session's Read calls, in one call or in several. A line counts only when it is the file's own, so one that was cut short does not. With no Transcript to tell by, none was.
export function filesReadWhole(
	log: string,
	folder: string,
	files: readonly string[]
): ReadonlySet<string> {
	let transcript: string;
	try {
		transcript = readFileSync(log, 'utf8');
	} catch {
		return new Set();
	}
	const reads = readsIn(transcript, folder);
	return new Set(
		files.filter((file) => {
			const path = real(file);
			const own = linesOf(readFileSync(path, 'utf8'));
			// Read may leave out the empty lines at the end
			while (own.at(-1)?.trim() === '') own.pop();
			const seen = new Set<number>();
			for (const read of reads) {
				if (read.file !== path) continue;
				for (const line of linesOf(read.text)) {
					const [, n, text] = NUMBERED.exec(line) ?? [];
					if (n !== undefined && own[Number(n) - 1] === text) seen.add(Number(n));
				}
			}
			return own.every((_, i) => seen.has(i + 1));
		})
	);
}
