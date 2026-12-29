// A raw log on the page: what a program printed, told from the page's own words by its box and its monospace, with the few lines a person looks for marked in it. Used where the page shows why a build stopped, a gate report, a Tool call's output and the end of a running Session's Transcript.
import { escape, html, joinHtml, type Html } from './html.js';

// A line that looks like an error: `error`, `fail` or `failed` as a whole word in any case, or an error's own name (`TypeError:`), or the head of a Python trace. A count of none (`0 failed`) is no error. It is a guess about output from any toolchain, it marks and decides nothing, and the build loop never reads it.
const ERROR_WORD = /\b(?:error|fail|failed)\b|\b[A-Z]\w*(?:Error|Exception):/i;
const NONE_FAILED = /\b0 (?:errors?|fail|failed)\b/gi;
const TRACE_HEAD = /^\s*Traceback\b/;
export const looksLikeError = (line: string) =>
	ERROR_WORD.test(line.replace(NONE_FAILED, '')) || TRACE_HEAD.test(line);

// A line a person skips on the way to the error: a frame of a stack trace, or a test or step that passed
const FRAME = /^\s*at\s\S/;
const PASSED = /^\s*[✓✔√]\s/;
const isNoise = (line: string) => FRAME.test(line) || PASSED.test(line);

// A heading Nightjar writes over the parts of a gate report (src/gate.ts), so its words are told from the program's
const HEADING =
	/^(?:Red: .+|Failing tests \(\d+\):|Errors of the failing tests:|Files: .+|(?:The|End of the) output\b.*:|Tests the sandbox cannot run here .*:)$/;

const ERROR_SAID = 'looks like an error';

// A line that looks like an error: the fault mark (a shape) with the fault hue, and the words for a screen reader and on hover.
const errorLine = (line: string) =>
	html`<span class="tx-err" title="${ERROR_SAID}"><i class="tx-fail" aria-hidden="true"></i><span class="sr">${ERROR_SAID}: </span>${escape(line)}</span>`;

// The lines of what a failed command printed: an error marked, a stack frame or a pass in Muted, the rest plain.
export const failedLines = (text: string): Html[] =>
	text
		.split('\n')
		.map((line) =>
			looksLikeError(line)
				? errorLine(line)
				: isNoise(line)
					? html`<span class="log-noise">${escape(line)}</span>`
					: escape(line)
		);

// A failure's log in its box, whole. Its headings are read as Nightjar's only here, as a program may print the same words.
export const failureLog = (text: string): Html => {
	const lines = failedLines(text);
	const raw = text.split('\n');
	return html`<pre class="log-box">${joinHtml(
		lines.map((line, i) => {
			const said = raw[i] ?? '';
			return HEADING.test(said) ? html`<b>${escape(said)}</b>` : line;
		}),
		html`\n`
	)}</pre>`;
};

// A recorded reason, whole: a log once it has more than one line, else the sentence it is
export const reasonWhole = (raw: string): Html =>
	raw.includes('\n') ? failureLog(raw) : html`<p>${escape(raw)}</p>`;

// The first line of a recorded reason, for a place that says it within a sentence
export const reasonLine = (raw: string): string => raw.trim().split('\n')[0]?.trim() ?? '';

// A line of a Transcript's end that is a Tool call: the tool's name, then what it was called on
const CALL =
	/^(Agent|Bash|Edit|Glob|Grep|MultiEdit|NotebookEdit|Read|Skill|Task|TodoWrite|WebFetch|WebSearch|Write|mcp__\w+)(?=: |$)/;

// The end of a running Session's Transcript: its Tool calls in monospace with the tool's name first, the Coding agent's own words between them in the page's face
export const tailHtml = (lines: readonly string[]): Html =>
	lines.length === 0
		? html``
		: html`<pre class="log-tail">${joinHtml(
				lines.map((line) => {
					const name = CALL.exec(line)?.[0];
					return name === undefined
						? html`<span class="log-said">${escape(line)}</span>`
						: html`<b>${escape(name)}</b>${escape(line.slice(name.length))}`;
				}),
				html`\n`
			)}</pre>`;
