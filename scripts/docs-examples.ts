// The docs' code blocks, held to the code: every block names its language, and every `json` block is factory.json that the schema in src/config.ts accepts.
// A `json` block that is some other file says so after its language, with the reason: ```json not factory.json: your own config.json
import { readFileSync } from 'node:fs';
import { ConfigSchema, faultText } from '../src/config.js';

// The pages a person reads for factory.json: every Article (the reference included), the Ticket contract and the adapter guide.
export const EXAMPLE_PAGES = [
	'docs/articles',
	'docs/ticket-contract.md',
	'docs/custom-adapters.md'
];

// The marker a `json` block that is not factory.json carries after its language, followed by the reason.
const NOT_FACTORY = /^not factory\.json:\s*(\S.*)$/;

export type CodeBlock = {
	readonly line: number;
	readonly lang: string;
	// what follows the language on the fence line
	readonly meta: string;
	readonly text: string;
};

// The fenced code blocks of a Markdown file, each with the line of its opening fence. A fence closes on a fence of the same character at least as long, as CommonMark reads it.
export function codeBlocks(source: string): CodeBlock[] {
	const lines = source.replace(/\r\n?/g, '\n').split('\n');
	const blocks: CodeBlock[] = [];
	for (let i = 0; i < lines.length; i++) {
		const open = /^\s*(`{3,}|~{3,})[ \t]*([^`\s]*)[ \t]*([^`]*)$/.exec(lines[i] ?? '');
		if (open === null) continue;
		const fence = open[1] ?? '```';
		const body: string[] = [];
		let j = i + 1;
		for (; j < lines.length; j++) {
			const close = /^\s*(`{3,}|~{3,})[ \t]*$/.exec(lines[j] ?? '')?.[1] ?? '';
			if (close[0] === fence[0] && close.length >= fence.length) break;
			body.push(lines[j] ?? '');
		}
		blocks.push({
			line: i + 1,
			lang: open[2] ?? '',
			meta: (open[3] ?? '').trim(),
			text: body.join('\n')
		});
		i = j;
	}
	return blocks;
}

// The required keys a fragment may leave out, filled in so the schema judges only what the block shows.
const REST_OF_THE_FILE = {
	tracker: { type: 'github' },
	codeHost: { type: 'github' },
	check: 'make check',
	allowedCommands: ['make check']
};

// A block's JSON: a whole object, or a fragment of one with no outer braces, such as `"limits": { ... }, "review": { ... }`; null when it is neither.
export function parseExample(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		try {
			return JSON.parse(`{${text}}`);
		} catch {
			return null;
		}
	}
}

// What is wrong with one `json` block, as lines that name the file, the line and the fault; none when the block holds.
export function exampleFaults(page: string, block: CodeBlock): string[] {
	const at = `${page}:${String(block.line)}`;
	const value = parseExample(block.text);
	if (value === null)
		return [`${at}: not JSON, nor a fragment of factory.json; tag it \`text\` if it is not code`];
	if (block.meta !== '') {
		if (NOT_FACTORY.test(block.meta)) return [];
		return [
			`${at}: "${block.meta}" after json: the only marker is "not factory.json: <why>", for a block that is another file`
		];
	}
	if (typeof value !== 'object' || Array.isArray(value))
		return [`${at}: factory.json is an object, and this block is not one`];
	const file = { ...REST_OF_THE_FILE, ...value };
	const parsed = ConfigSchema.safeParse(file);
	if (parsed.success) return [];
	return parsed.error.issues.map((issue) => `${at}: factory.json: ${faultText(issue, file)}`);
}

// What stops a `bash` block's commands running as the Copy button copies them: a comment, which an interactive zsh passes on as arguments, and a usage line's optional part, such as `[--port PORT]`.
export function commandFaults(page: string, block: CodeBlock): string[] {
	return block.text.split('\n').flatMap((line, k) => {
		const at = `${page}:${String(block.line + 1 + k)}`;
		if (/(?:^|\s)#\s/.test(line))
			return [`${at}: a comment in a command someone copies; say it in the text instead`];
		return line.includes('[--')
			? [`${at}: a usage line, not a command; show one that runs, and link the flags`]
			: [];
	});
}

// What is wrong with every code block of one Markdown file: a block with no language, and each `json` and `bash` block's faults.
export function fileFaults(file: string, source: string = readFileSync(file, 'utf8')): string[] {
	return codeBlocks(source).flatMap((block) => {
		if (block.lang === '')
			return [
				`${file}:${String(block.line)}: a code block with no language; name one (bash, json, js, markdown, text)`
			];
		if (block.lang === 'bash') return commandFaults(file, block);
		return block.lang === 'json' ? exampleFaults(file, block) : [];
	});
}
