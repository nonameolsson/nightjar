// Edits the text of a factory.json one key at a time, so a pull request shows only what was changed.
import { isDeepStrictEqual } from 'node:util';
import { CONFIG_FILE, ConfigSchema, faultText } from './config.js';
import { why } from './say.js';

export type Json =
	string | number | boolean | null | readonly Json[] | { readonly [key: string]: Json };

// The keys lead from the top of the file through objects only; a list is set whole.
export type ConfigChange = { readonly path: readonly [string, ...string[]] } & (
	{ readonly value: Json } | { readonly remove: true }
);

export interface ConfigFault {
	readonly path: readonly string[];
	readonly text: string;
}

export type ConfigEdit = { readonly text: string } | { readonly faults: readonly ConfigFault[] };

// Where a value starts and ends in the text; `members` is null for all but an object.
interface Node {
	readonly start: number;
	readonly end: number;
	readonly members: readonly Member[] | null;
}

interface Member {
	readonly key: string;
	readonly start: number;
	readonly keyEnd: number;
	readonly value: Node;
}

const TOKEN = /"(?:[^"\\]|\\.)*"|[{}[\]:,]|[^\s{}[\]:,"]+/g;

// Only for text JSON.parse has taken.
function treeOf(text: string): Node {
	const tokens = text.matchAll(TOKEN);
	const next = (): RegExpExecArray => {
		const step = tokens.next();
		if (step.done === true) throw new Error(`${CONFIG_FILE} ends early`);
		return step.value;
	};
	const node = (first: RegExpExecArray): Node => {
		const open = first[0];
		if (open !== '{' && open !== '[') {
			return { start: first.index, end: first.index + open.length, members: null };
		}
		const members: Member[] = [];
		let token = next();
		while (token[0] !== '}' && token[0] !== ']') {
			if (token[0] !== ',') {
				if (open === '[') node(token);
				else {
					next(); // the colon
					members.push({
						key: String(JSON.parse(token[0])),
						start: token.index,
						keyEnd: token.index + token[0].length,
						value: node(next())
					});
				}
			}
			token = next();
		}
		return { start: first.index, end: token.index + 1, members: open === '{' ? members : null };
	};
	return node(next());
}

const splice = (text: string, start: number, end: number, put: string) =>
	text.slice(0, start) + put + text.slice(end);

const onOneLine = (text: string, node: Node) => !text.slice(node.start, node.end).includes('\n');

const lineIndent = (text: string, at: number) =>
	/^[ \t]*/.exec(text.slice(text.lastIndexOf('\n', at) + 1))?.[0] ?? '';

// The way Prettier writes a short value: [1, 2] and { "a": 1 }
function inline(value: Json): string {
	if (typeof value !== 'object' || value === null) return JSON.stringify(value);
	if (Array.isArray(value)) return `[${value.map(inline).join(', ')}]`;
	const entries = Object.entries(value).map(
		([key, entry]) => `${JSON.stringify(key)}: ${inline(entry)}`
	);
	return entries.length === 0 ? '{}' : `{ ${entries.join(', ')} }`;
}

// The file's line ending, and one level of its indentation.
const eolOf = (text: string) => (text.includes('\r\n') ? '\r\n' : '\n');
const unitOf = (text: string) => /^[ \t]+(?=\S)/m.exec(text)?.[0] ?? '\t';

// A value as the file would write it, on a line that starts with `indent`.
const written = (text: string, value: Json, indent: string) =>
	JSON.stringify(value, null, unitOf(text))
		.split('\n')
		.join(`${eolOf(text)}${indent}`);

function added(text: string, object: Node, key: string, value: Json): string {
	const [first, second] = object.members ?? [];
	const last = object.members?.at(-1);
	const name = JSON.stringify(key);
	const eol = eolOf(text);
	if (last === undefined) {
		// an empty object has no layout of its own, so it takes the file's
		if (!text.trimEnd().includes('\n')) {
			return splice(text, object.start, object.end, inline({ [key]: value }));
		}
		const indent = lineIndent(text, object.start);
		const deeper = indent + unitOf(text);
		const member = `${name}: ${written(text, value, deeper)}`;
		return splice(text, object.start, object.end, `{${eol}${deeper}${member}${eol}${indent}}`);
	}
	let put: string;
	if (onOneLine(text, object)) {
		const comma =
			first === undefined || second === undefined
				? ', '
				: text.slice(first.value.end, second.start);
		put = `${comma}${name}${text.slice(last.keyEnd, last.value.start)}${inline(value)}`;
	} else {
		const indent = lineIndent(text, last.start);
		put = `,${eol}${indent}${name}: ${written(text, value, indent)}`;
	}
	return splice(text, last.value.end, last.value.end, put);
}

function removed(text: string, object: Node, members: readonly Member[], at: number): string {
	const member = members[at];
	if (member === undefined) return text;
	if (members.length === 1) return splice(text, object.start, object.end, '{}');
	const after = members[at + 1];
	if (after !== undefined) return splice(text, member.start, after.start, '');
	return splice(text, members[at - 1]?.value.end ?? member.start, member.value.end, '');
}

function replaced(text: string, object: Node, old: Node, value: Json): string {
	const had = text.slice(old.start, old.end);
	if (isDeepStrictEqual(JSON.parse(had), value)) return text;
	const short = onOneLine(text, object) || (/^[[{]\s*[^\s\]}]/.test(had) && onOneLine(text, old));
	const put = short ? inline(value) : written(text, value, lineIndent(text, old.start));
	return splice(text, old.start, old.end, put);
}

function changed(text: string, change: ConfigChange): string | ConfigFault {
	let object = treeOf(text);
	for (const [depth, key] of change.path.entries()) {
		const { members } = object;
		if (members === null) {
			if ('remove' in change) return text;
			const above = change.path.slice(0, depth);
			const name = above.length === 0 ? CONFIG_FILE : above.join('.');
			return { path: above, text: `${name} is not an object, so ${key} cannot be set in it` };
		}
		// JSON.parse takes the last of a key written twice
		const at = members.findLastIndex((m) => m.key === key);
		const member = members[at];
		if (member === undefined) {
			if ('remove' in change) return text;
			const nested = change.path
				.slice(depth + 1)
				.reduceRight<Json>((inner, parent) => ({ [parent]: inner }), change.value);
			return added(text, object, key, nested);
		}
		if (depth === change.path.length - 1) {
			return 'remove' in change
				? removed(text, object, members, at)
				: replaced(text, object, member.value, change.value);
		}
		object = member.value;
	}
	return text;
}

// The text with each change made in turn, or the faults ConfigSchema finds in the result.
// What no change names stays as written.
export function editConfigText(text: string, changes: readonly ConfigChange[]): ConfigEdit {
	try {
		JSON.parse(text);
	} catch (fault) {
		return { faults: [{ path: [], text: `${CONFIG_FILE} is not JSON: ${why(fault)}` }] };
	}
	let result = text;
	for (const change of changes) {
		const next = changed(result, change);
		if (typeof next !== 'string') return { faults: [next] };
		result = next;
	}
	const value: unknown = JSON.parse(result);
	const parsed = ConfigSchema.safeParse(value);
	if (parsed.success) return { text: result };
	return {
		faults: parsed.error.issues.map((issue) => ({
			path: issue.path.map(String),
			text: faultText(issue, value)
		}))
	};
}
