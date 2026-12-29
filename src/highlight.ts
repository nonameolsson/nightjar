// Code as the Session page and an Article show it: text in, escaped HTML out, with a span around each string, comment, number and keyword. The same for every language: it never picks one from a file extension (CODING_STANDARDS.md, "No toolchain assumed"), only the marks most languages share. The page's stylesheet tells the kinds apart by ink strength, weight and italic, never by a hue (DESIGN.md); the docs site's gives each a color.
// The text is escaped before anything else is added, so a span is the only markup it makes. A token never crosses a line break: a string or comment left open at a line's end runs to that line's end.

import { escape, html, joinHtml, type Html } from './html.js';

type Kind = 'key' | 'flag' | 'string' | 'comment' | 'number' | 'keyword';

// Words that mean the same in most languages, and in shell.
const KEYWORDS: ReadonlySet<string> = new Set([
	'function',
	'return',
	'if',
	'else',
	'elif',
	'for',
	'while',
	'do',
	'done',
	'then',
	'fi',
	'esac',
	'switch',
	'case',
	'break',
	'continue',
	'try',
	'catch',
	'finally',
	'throw',
	'class',
	'interface',
	'extends',
	'implements',
	'static',
	'import',
	'export',
	'from',
	'def',
	'lambda',
	'yield',
	'async',
	'await',
	'const',
	'let',
	'var',
	'new',
	'true',
	'false',
	'null',
	'undefined',
	'None',
	'True',
	'False'
]);

const WORD_CHAR = /[\p{L}\p{N}_$]/u;
const WORD = /[\p{L}\p{N}_$]+(?:-[\p{L}\p{N}_$]+)*/uy;
const NUMBER = /(?:0[xX][0-9a-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)(?![\p{L}\p{N}_$])/uy;
// a command's flag, which is no keyword and no number: `--from`, `-n`
const FLAG = /--?[A-Za-z][\w-]*/y;

// what follows a JSON object's key
const KEY_END = /^\s*:/;

const token = (kind: Kind, text: string) => html`<span class="tk-${kind}">${escape(text)}</span>`;

const matchAt = (re: RegExp, text: string, at: number): string | null => {
	re.lastIndex = at;
	return re.exec(text)?.[0] ?? null;
};

// Where a comment that opens at `at` ends: after its closing mark where it has one on the line, else at the line's end.
const commentEnd = (text: string, at: number, open: string, close: string | null): number => {
	if (close === null) return text.length;
	const end = text.indexOf(close, at + open.length);
	return end === -1 ? text.length : end + close.length;
};

// Where a string that opens at `at` ends: after its closing quote, skipping an escaped one, else at the line's end.
function stringEnd(text: string, at: number): number {
	const quote = text[at];
	for (let i = at + 1; i < text.length; i += 1) {
		if (text[i] === '\\') i += 1;
		else if (text[i] === quote) return i + 1;
	}
	return text.length;
}

interface Marks {
	// a string before a colon is a key and not a value, for text known to be JSON
	readonly keys?: boolean;
	// a flag such as `--from` takes a span, for a command that wraps but not inside one
	readonly flags?: boolean;
}

function highlightLine(text: string, { keys = false, flags = false }: Marks): Html {
	const parts: Html[] = [];
	let plain = '';
	const flush = () => {
		if (plain !== '') parts.push(escape(plain));
		plain = '';
	};
	const emit = (kind: Kind, to: number, from: number) => {
		flush();
		parts.push(token(kind, text.slice(from, to)));
		return to;
	};
	let i = 0;
	while (i < text.length) {
		const c = text[i] ?? '';
		const prev = i === 0 ? '' : (text[i - 1] ?? '');
		if (text.startsWith('<!--', i)) i = emit('comment', commentEnd(text, i, '<!--', '-->'), i);
		else if (text.startsWith('/*', i)) i = emit('comment', commentEnd(text, i, '/*', '*/'), i);
		// `//` after a colon is a web address, not a comment
		else if (text.startsWith('//', i) && prev !== ':') i = emit('comment', text.length, i);
		// `#` opens a comment at a line's start or after a space, not inside `a#b` or `#fff` after a word
		else if (c === '#' && (prev === '' || /\s/.test(prev))) i = emit('comment', text.length, i);
		// an apostrophe inside a word (`don't`) is no quote
		else if (c === '"' || c === '`' || (c === "'" && !WORD_CHAR.test(prev))) {
			const end = stringEnd(text, i);
			i = emit(keys && KEY_END.test(text.slice(end)) ? 'key' : 'string', end, i);
		} else if (WORD_CHAR.test(c)) {
			const number = /\d/.test(c) ? matchAt(NUMBER, text, i) : null;
			if (number !== null) i = emit('number', i + number.length, i);
			else {
				const word = matchAt(WORD, text, i) ?? c;
				// a word after a dot is a member's name (`a.new`), not a keyword
				if (KEYWORDS.has(word) && prev !== '.') i = emit('keyword', i + word.length, i);
				else {
					plain += word;
					i += word.length;
				}
			}
		} else {
			const flag = c === '-' && (prev === '' || /\s/.test(prev)) ? matchAt(FLAG, text, i) : null;
			if (flags && flag !== null) i = emit('flag', i + flag.length, i);
			else {
				plain += flag ?? c;
				i += flag?.length ?? 1;
			}
		}
	}
	flush();
	return joinHtml(parts);
}

// Text as highlighted, escaped markup, line by line. `marks` adds what only a known language has.
export function highlight(text: string, marks: Marks = {}): Html {
	return joinHtml(
		text.split('\n').map((line) => highlightLine(line, marks)),
		html`\n`
	);
}
