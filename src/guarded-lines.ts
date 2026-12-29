// Which guarded pattern an added line holds, for `src/tripwires.ts`: the line's quoted text left out, and `.skip(` and `.only(` told from the code's own methods. A line is read alone, so one that can be read two ways counts. Imports nothing, so a spec can load it in a worker.

// The added lines that skip a test or quiet a check, each by the words the draft names it with. `xit(` and `t.Skip` stand on their own, so `exit(` and `last.Skip` are not them.
const PATTERNS: readonly {
	readonly pattern: string;
	readonly re: RegExp;
	// a method name other code has too, read as a test's by `onTestChain` outside a test file
	readonly method?: string;
}[] = [
	{ pattern: '.skip(', re: /\.skip\(/, method: 'skip' },
	{ pattern: '.only(', re: /\.only\(/, method: 'only' },
	{ pattern: 'xit(', re: /(^|[^\w.$])xit\(/ },
	{ pattern: 'xdescribe(', re: /(^|[^\w.$])xdescribe\(/ },
	{ pattern: '@pytest.mark.skip', re: /@pytest\.mark\.skip/ },
	{ pattern: 't.Skip', re: /(^|[^\w.])t\.Skip/ },
	{ pattern: 'eslint-disable', re: /eslint-disable/ },
	{ pattern: '@ts-expect-error', re: /@ts-expect-error/ },
	{ pattern: '@ts-ignore', re: /@ts-ignore/ }
];

// The guarded patterns, in the words the draft and the docs name them.
export const GUARDED_PATTERNS: readonly string[] = PATTERNS.map((p) => p.pattern);

// Where a `/` starts a regex literal rather than divides: at the line's start, after punctuation or a keyword a value follows, or after a `)` or an operator when it is spaced as no division is (`if (ok) /'/.test(s)`).
const REGEX_START = String.raw`(?<=(?:^|[=(,:[!&|?{};>]|(?<![\w$.])(?:return|typeof|case|in|of|do|else|void|delete|throw|new|await|yield|instanceof))\s*\/|[)+*%~^\-]\s+\/(?!\s))`;

// What the quotes of a line are part of, in turn: a block comment, a regex literal and a tagged template (a backtick right after a letter or digit), matched so that no quote in or at the end of one pairs with a later one and hides the code between; text between a pair of quotes, its quote in group 1; and a backtick with no partner, in group 2. A quote right after a letter or digit (an apostrophe) or a backslash opens nothing.
const QUOTES = new RegExp(
	[
		String.raw`\/\*[^]*?\*\/`,
		String.raw`\/${REGEX_START}(?![/*])(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\[])+\/`,
		'(?<=[\\p{L}\\p{N}])`(?:\\\\.|[^`\\\\])*`',
		'(?<![\\p{L}\\p{N}\\\\])([\'"`])(?:\\\\.|(?!\\1)[^\\\\])*\\1',
		'(?<!\\\\)(`)'
	].join('|'),
	'gu'
);

// The line without its quoted text, and whether a backtick of it has no partner. A comment, regex or tagged template that holds a pattern stays, as it may be code misread as one.
function unquoted(text: string): { readonly code: string; readonly open: boolean } {
	let open = false;
	const code = text.replace(QUOTES, (found: string, quote?: string, lone?: string) => {
		if (lone !== undefined) {
			open = true;
			return found;
		}
		return quote === undefined && PATTERNS.some((p) => p.re.test(found)) ? found : ' ';
	});
	return { code, open };
}

// The ways to read the line. Of an odd number of backticks one is a template's that runs over several lines, and it may be the first, which then closes what a line above opened: `` `.skip(`adds $a`, fn) `` ends an `it.each` table.
function readings(text: string): readonly string[] {
	const { code, open } = unquoted(text);
	return open ? [code, unquoted(text.slice(text.search(/(?<!\\)`/) + 1)).code] : [code];
}

const TEST_FUNCTIONS = new Set(['it', 'test', 'describe', 'suite', 'context', 'bench']);
const TOKENS = /[\w$]+|\.{3}|\??\.|=>|[^\s'"`]/g;
// a line that starts inside a chain, whose head is on a line above
const CARRIES_ON = /^[\s'"`]*(?:\??\.(?!\.)|>)/;

// Whether the code calls `method` on a chain a test function's name is in, through any members, calls, indexes and type arguments between (`test.describe.skip(`), or on one that began on a line above, whose head is not known. One pass, as a line can be megabytes long.
function onTestChain(code: string, method: string): boolean {
	const around: { readonly angle: boolean; readonly chain: boolean }[] = [];
	let chain = CARRIES_ON.test(code);
	let dot = false;
	for (const { 0: token, index } of code.matchAll(TOKENS)) {
		const member = dot;
		dot = token === '.' || token === '?.';
		if (dot) continue;
		if (/^[\w$]/.test(token)) {
			const onChain = member && chain;
			if (onChain && token === method && code[index + token.length] === '(') return true;
			chain = onChain || TEST_FUNCTIONS.has(token);
		} else if ('([{<'.includes(token)) {
			around.push({ angle: token === '<', chain });
			chain = false;
		} else if (token === '>') {
			// one that closes nothing is a comparison, or ends type arguments from a line above
			if (around.at(-1)?.angle === true) chain = around.pop()?.chain ?? chain;
		} else if (')]}'.includes(token)) {
			// a `<` still open in the brackets was a comparison
			while (around.at(-1)?.angle === true) around.pop();
			chain = around.pop()?.chain ?? true;
		} else chain = false;
	}
	return false;
}

// The first guarded pattern an added line holds as code, by either reading of it; undefined when it holds none.
export function guardedPattern(text: string, inTestFile: boolean): string | undefined {
	const codes = readings(text);
	return PATTERNS.find(({ re, method }) =>
		codes.some(
			(code) => re.test(code) && (inTestFile || method === undefined || onTestChain(code, method))
		)
	)?.pattern;
}
