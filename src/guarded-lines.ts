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

// The keywords a value follows, so a `/` after one starts a regex literal and a `(` after one calls nothing.
const KEYWORDS =
	'return|typeof|case|in|of|do|else|void|delete|throw|new|await|yield|instanceof|default';

// Where a `/` starts a regex literal rather than divides: at the line's start, after punctuation or a keyword a value follows, or after a `)` or an operator when it is spaced as no division is (`if (ok) /'/.test(s)`).
const REGEX_START = String.raw`(?<=(?:^|[=(,:[!&|?{};>]|(?<![\w$.])(?:${KEYWORDS}))\s*\/|[)+*%~^\-]\s+\/(?!\s))`;

// Text between a pair of quotes, its quote in group 1. A quote right after a letter or digit (an apostrophe) or a backslash opens nothing.
const PAIR = '(?<![\\p{L}\\p{N}\\\\])([\'"`])(?:\\\\.|(?!\\1)[^\\\\])*\\1';
const PAIRS = new RegExp(PAIR, 'gu');

// What the quotes of a line are part of, in turn: a block comment, a regex literal and a tagged template (a backtick right after a letter or digit), matched so that no quote in or at the end of one pairs with a later one and hides the code between; a pair of quotes, in group 1; and a backtick with no partner, in group 2.
const QUOTES = new RegExp(
	[
		String.raw`\/\*[^]*?\*\/`,
		String.raw`\/${REGEX_START}(?![/*])(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\[])+\/`,
		'(?<=[\\p{L}\\p{N}])`(?:\\\\.|[^`\\\\])*`',
		PAIR,
		'(?<!\\\\)(`)'
	].join('|'),
	'gu'
);

// The line without its quoted text, a comment's included, and whether a backtick of it has no partner. A comment, regex or tagged template that still holds a pattern stays, as it may be code misread as one.
function unquoted(text: string): { readonly code: string; readonly open: boolean } {
	let open = false;
	const code = text.replace(QUOTES, (found: string, quote?: string, lone?: string) => {
		if (lone !== undefined) {
			open = true;
			return found;
		}
		if (quote !== undefined) return ' ';
		const rest = found.startsWith('/*') ? found.replace(PAIRS, ' ') : found;
		return PATTERNS.some((p) => p.re.test(rest)) ? rest : ' ';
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
const KEYWORD = new RegExp(`^(?:${KEYWORDS})$`);

// Where the reader of a chain is, inside one pair of brackets
interface Place {
	// what was just read is on a test function's chain
	readonly chain: boolean;
	// something read in these brackets was
	readonly held: boolean;
	// what was just read is a value, so a `(` after it calls it
	readonly value: boolean;
}
const START: Place = { chain: false, held: false, value: false };

// Whether the code calls `method` on a chain a test function's name is in, through any members, calls, indexes and type arguments between (`test.describe.skip(`), on brackets that group one (`(it as any).skip(`), or on a chain that began on a line above, whose head is not known. One pass, as a line can be megabytes long.
function onTestChain(code: string, method: string): boolean {
	const around: { readonly opener: string; readonly before: Place }[] = [];
	let at: Place = { ...START, chain: CARRIES_ON.test(code) };
	let dot = false;
	for (const { 0: token, index } of code.matchAll(TOKENS)) {
		const member = dot;
		dot = token === '.' || token === '?.';
		// a `!` after a test function says it is not null
		if (dot || (token === '!' && at.chain)) continue;
		if (/^[\w$]/.test(token)) {
			const onChain = member && at.chain;
			if (onChain && token === method && code[index + token.length] === '(') return true;
			const chain = onChain || TEST_FUNCTIONS.has(token);
			at = { chain, held: at.held || chain, value: member || !KEYWORD.test(token) };
		} else if ('([{<'.includes(token)) {
			around.push({ opener: token, before: { ...at, value: at.value || member } });
			at = START;
		} else if (token === '>') {
			// one that closes nothing is a comparison, or ends type arguments from a line above
			at = around.at(-1)?.opener === '<' ? (around.pop()?.before ?? at) : { ...at, value: false };
		} else if (')]}'.includes(token)) {
			let held = at.held;
			// a `<` still open in the brackets was a comparison
			while (around.at(-1)?.opener === '<') held = around.pop()?.before.held === true || held;
			const open = around.pop();
			const { before } = open ?? { before: { ...START, chain: true } };
			const chain = before.chain || (open?.opener === '(' && !before.value && held);
			// a `(` after a `)` may call it or start a statement, as after `if (ok)`, so it is read as grouping
			at = { chain, held: before.held || chain, value: token === ']' };
		} else at = { ...at, chain: false, value: false };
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
