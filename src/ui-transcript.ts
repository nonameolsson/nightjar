// The Session page's Transcript: a timeline of its Passages, split at each resume, each Passage the Coding agent's words then a line per Tool call; and the words or the Tool call selected, whole, in a pane beside it (under it on a narrow page).
import type { SessionView } from './logbook-reader.js';
import { browserScript } from './browser-script.js';
import { highlight } from './highlight.js';
import { escape, html, joinHtml, type Html } from './html.js';
import {
	callField as field,
	callKindText as kindWord,
	callText,
	foldText,
	loopText,
	spentText as spent,
	wordsText,
	type About,
	type CallDiff,
	type Fold,
	type Loop,
	type Passage,
	type SessionPassages,
	type ToolCall
} from './passages.js';
import { FAILURE_WORDS } from './failures.js';
import { markdown, plainText } from './markdown.js';
import { KIND_TEXT } from './view-text.js';

const count = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;
export const passagesText = (n: number) => count(n, 'Passage', 'Passages');
export const callsText = (n: number) => count(n, 'Tool call', 'Tool calls');

// A failed Tool call the Session went on to recover from (src/failures.ts).
const recovered = (call: ToolCall) =>
	call.failed && call.failure !== undefined && call.failure.recovered !== null;

// A failed Tool call the Session did not recover from: the failure that mattered.
export const unrecovered = (call: ToolCall) => call.failed && !recovered(call);

// How a Tool call came out: done; failed, with the fault mark, where the Session did not recover from it; recovered, with a quiet mark, where it did. A failed one names its Failure class beside the mark, and a call the Session's settings refused is tagged as well, so it reads apart from a call that ran and failed.
export function cameOut(call: ToolCall): Html {
	const came = !call.failed
		? html`<span class="tx-came">done</span>`
		: recovered(call)
			? html`<span class="tx-came recovered"><i class="tx-mended" aria-hidden="true"></i>recovered</span>`
			: html`<span class="tx-came failed"><i class="tx-fail"></i>failed</span>`;
	const cls =
		call.failure === undefined
			? ''
			: html`<span class="tx-class">${escape(FAILURE_WORDS[call.failure.class])}</span>`;
	return html`${came}${cls}${call.refused === true ? html`<span class="tx-refused">refused</span>` : ''}`;
}

// A Tool call's line marked for how it came out: `data-failed` only where the Session did not recover from it, `data-recovered` where it did.
export const cameAttribute = (call: ToolCall) =>
	unrecovered(call) ? ' data-failed="true"' : recovered(call) ? ' data-recovered="true"' : '';

// The tools whose call changes a file in the worktree, as the Logbook's summary marks them.
const CHANGING_KINDS = new Set(['edit', 'write']);

// How a Passage is marked in the timeline's gutter, as the Logbook's summary marks one (src/ui.ts): failed where one of its Tool calls failed and the Session did not recover from it (Fault Red's ring with a cross), changed where one changed a file (a Muted square), else plain (a grey dot). The newest Passage of a running Session gets Building's half ring from the stylesheet.
export function passageMark(passage: Passage): '' | ' failed' | ' changed' {
	if (passage.calls.some(unrecovered)) return ' failed';
	if (passage.calls.some((c) => CHANGING_KINDS.has(c.kind))) return ' changed';
	return '';
}

// What a Passage's mark says, for a screen reader, which hears it after the words of the Passage's line; nothing for the plain dot.
const MARK_WORDS = {
	' failed': 'a Tool call failed',
	' changed': 'changed a file',
	'': ''
} as const satisfies Readonly<Record<ReturnType<typeof passageMark>, string>>;

const markWords = (passage: Passage): Html => {
	const said = MARK_WORDS[passageMark(passage)];
	return said === '' ? html`` : html`<span class="sr">, ${said}</span>`;
};

// The loops each Tool call is in, by their number on the page (1 for the first loop in the bar).
export type InLoops = ReadonlyMap<number, readonly number[]>;

export function inLoops(loops: readonly Loop[]): InLoops {
	const found = new Map<number, number[]>();
	loops.forEach((loop, i) => {
		for (const n of loop.calls) found.set(n, [...(found.get(n) ?? []), i + 1]);
	});
	return found;
}

const loopWords = (loops: readonly number[]) =>
	loops.length === 1 ? `loop ${String(loops[0])}` : `loops ${loops.join(', ')}`;

// A Tool call's or a fold's loops, as `data-loop` and as words on its line, so the mark is read and not only seen.
export const loopAttribute = (loops: readonly number[]) =>
	loops.length === 0 ? '' : html` data-loop="${escape(loops.join(' '))}"`;
export const loopMark = (loops: readonly number[]) =>
	loops.length === 0 ? '' : html`<span class="tx-loop">${escape(loopWords(loops))}</span>`;

// The link a line of the timeline is: `at` names what it selects, `passage-<n>` for a Passage's words and `call-<n>` for a Tool call. The first line is selected until the page's script reads the address.
const lineLink = (at: Html, selected: boolean, body: Html) =>
	html`<a href="#${at}" data-at="${at}" aria-controls="tx-pane"${selected ? ' aria-current="true"' : ''}>${body}</a>`;

// What the words or a Tool call spent, on its line; nothing where the Transcript does not say.
const spentMark = (cost: string) =>
	cost === '' ? '' : html`<span class="tx-spent">${escape(cost)}</span>`;

// The tools whose target is a file path.
const PATH_KINDS = new Set(['read', 'edit', 'write']);

// A path target as its file name, then the folder it sits in, so a cut takes the folder and keeps the name.
function targetHtml(call: ToolCall): Html {
	const path = call.target;
	const slash = path.lastIndexOf('/');
	if (!PATH_KINDS.has(call.kind) || slash <= 0 || slash === path.length - 1) return escape(path);
	return html`${escape(path.slice(slash + 1))}<span class="tx-dir"> ${escape(path.slice(0, slash))}</span>`;
}

// What a Tool call's line says: its number, kind, target, loops, how it came out, and how long it took (its tokens stay in the detail pane). `mine` are the loops it is in.
export function callSummary(call: ToolCall, mine: readonly number[]): Html {
	const cost = spent(call.durationMs === undefined ? {} : { durationMs: call.durationMs });
	const target = escape(call.target);
	return html`<span class="tx-n">${call.n}</span><span class="tx-kind">${escape(kindWord(call))}</span><span class="tx-target"${target === '' ? '' : html` title="${target}"`}>${targetHtml(call)}</span>${loopMark(mine)}${cameOut(call)}${spentMark(cost)}`;
}

// What a Passage's words line says: its number, the words as plain sentences (no Markdown markers) cut to three lines, and what its message spent, which sits on the words as the first block of that message.
// The Coding agent may answer in a right-to-left language: its words take their own direction.
export function wordsSummary(passage: Passage): Html {
	return html`<span class="tx-n">${passage.n}</span><span class="tx-said" dir="auto">${escape(plainText(passage.words))}</span>${markWords(passage)}${spentMark(spent(passage))}`;
}

// One Tool call's line in the timeline.
function callLine(call: ToolCall, first: string, loops: InLoops): Html {
	const mine = loops.get(call.n) ?? [];
	const at = html`call-${call.n}`;
	return html`<li id="${at}" class="tx-call" data-kind="${call.kind}"${cameAttribute(call)}${loopAttribute(mine)}>${lineLink(at, at === first, callSummary(call, mine))}</li>`;
}

// A run of Tool calls as one closed line that opens in place to the Tool calls in it, which keep their own lines and links; `data-key` names the fold by its first Tool call, so a push of the page can keep it open.
function foldLine(fold: Fold, inside: readonly ToolCall[], first: string, loops: InLoops): Html {
	const lead = inside[0];
	if (lead === undefined) return html``;
	const text = escape(foldText(fold, lead));
	const title = fold.kind === 'repeat' ? html` title="${escape(lead.target)}"` : '';
	// a fold shows the loops of the Tool calls it holds, so a closed one hides none
	const held = [...new Set(inside.flatMap((c) => loops.get(c.n) ?? []))].sort((a, b) => a - b);
	return html`<li class="tx-fold" data-fold="${fold.kind}"${loopAttribute(held)}><details data-key="fold-${fold.first}"><summary><span class="tx-n">${fold.first}–${fold.last}</span><span class="tx-kind">${fold.kind}</span><span class="tx-target"${title}>${text}</span>${loopMark(held)}</summary><ol class="tx-fold-list" aria-label="Tool calls ${fold.first} to ${fold.last}">${inside.map((c) => callLine(c, first, loops))}</ol></details></li>`;
}

// A Passage's Tool calls: each on a line of its own, and each fold in the place of the Tool calls it holds.
function callLines(
	calls: readonly ToolCall[],
	folds: ReadonlyMap<number, Fold>,
	first: string,
	loops: InLoops
): Html {
	const lines: Html[] = [];
	for (let at = 0; at < calls.length;) {
		const call = calls[at];
		if (call === undefined) break;
		const fold = folds.get(call.n);
		if (fold === undefined) {
			lines.push(callLine(call, first, loops));
			at += 1;
		} else {
			lines.push(foldLine(fold, calls.slice(at, at + fold.count), first, loops));
			at += fold.count;
		}
	}
	return joinHtml(lines);
}

// One Passage in the timeline: its mark in the gutter, the Coding agent's words, which say what the Session was doing, then its Tool calls, which are how.
function passageItem(
	passage: Passage,
	folds: ReadonlyMap<number, Fold>,
	first: string,
	loops: InLoops
): Html {
	const n = passage.n;
	const at = html`passage-${n}`;
	const words =
		passage.words === ''
			? ''
			: html`<p class="tx-words">${lineLink(at, at === first, wordsSummary(passage))}</p>`;
	const calls =
		passage.calls.length === 0
			? ''
			: html`<ol class="tx-calls" aria-label="Tool calls of Passage ${n}">${callLines(passage.calls, folds, first, loops)}</ol>`;
	return html`<li id="${at}" class="tx-passage${passageMark(passage)}">${words}${calls}</li>`;
}

// A resume's heading: the ledger's line for it, in the order the resumes ran; a resume still running, or never recorded, has none and goes by its number.
// `id` is the heading's own, which a page holding two Transcripts gives each a prefix.
export function resumeHeading(
	n: number,
	run: SessionView['runs'][number] | undefined,
	passages: number,
	id: Html = html`resume-${n}`
): Html {
	const kind = run === undefined ? null : KIND_TEXT[run.kind];
	const name =
		kind === null ? `Resume ${String(n)}` : `${kind.charAt(0).toUpperCase()}${kind.slice(1)}`;
	const about = run === undefined ? 'no ledger line' : run.outcome;
	return html`<h3 id="${id}">${escape(name)} <small>${escape(about)} · ${escape(passagesText(passages))}</small></h3>`;
}

// a loop names this many of its Tool calls in the bar; the timeline marks every one
const LOOP_CALLS_SHOWN = 8;

// A link that jumps to a Tool call: the page's script selects it, opening the fold it is in.
const jumpLink = (n: number, text: Html) =>
	html`<a href="#call-${n}" data-jump="call-${n}">${text}</a>`;

// A failed Tool call's number and class, as the header's line counts them.
interface Failed {
	readonly n: number;
	readonly cls: string;
	readonly recovered: boolean;
}

// The classes of a group of failed Tool calls, in the fixed order of the list, each a link to its first Tool call in the group. Where the group holds one class its count is left out: the line has said it.
function classLinks(group: readonly Failed[]): Html {
	const by = new Map<string, number[]>();
	for (const { n, cls } of group) by.set(cls, [...(by.get(cls) ?? []), n]);
	const links = Object.entries(FAILURE_WORDS).flatMap(([cls, word]) => {
		const calls = by.get(cls);
		const first = calls?.[0];
		if (calls === undefined || first === undefined) return [];
		return [jumpLink(first, escape(by.size === 1 ? word : `${String(calls.length)} ${word}`))];
	});
	return joinHtml(links, html`, `);
}

// The same count in a few words, for the strip that stays in sight while the Transcript scrolls: "9 Tool calls failed, 4 not recovered"; empty where none failed.
export function failuresShort(found: SessionPassages): string {
	const failed = found.calls.filter((c) => c.failed && c.failure !== undefined);
	if (failed.length === 0) return '';
	const open = failed.filter((c) => c.failure?.recovered === null).length;
	return `${callsText(failed.length)} failed, ${open === 0 ? 'all recovered' : `${String(open)} not recovered`}`;
}

// The line above the Transcript that counts the Session's failed Tool calls by class, recovered and not apart: "6 Tool calls failed, 5 recovered: 3 refused by the sandbox, 1 not allowed, 1 edit missed. 1 not recovered: check red." Each class links to its first Tool call in its group. Nothing where no Tool call failed; "all recovered" where the Session worked past every one. It is worked out from the Transcript as it stands, so a running Session's line follows it.
export function failuresLine(found: SessionPassages): Html {
	const failed: Failed[] = found.calls.flatMap((c) =>
		c.failed && c.failure !== undefined
			? [{ n: c.n, cls: c.failure.class, recovered: c.failure.recovered !== null }]
			: []
	);
	if (failed.length === 0) return html``;
	const mended = failed.filter((f) => f.recovered);
	const open = failed.filter((f) => !f.recovered);
	const lead =
		mended.length === 0
			? 'none recovered'
			: open.length === 0
				? 'all recovered'
				: `${String(mended.length)} recovered`;
	const first = html`${escape(`${callsText(failed.length)} failed, ${lead}: `)}${classLinks(mended.length === 0 ? open : mended)}.`;
	const rest =
		mended.length > 0 && open.length > 0
			? html` <span class="tx-unrecovered">${open.length} not recovered</span>: ${classLinks(open)}.`
			: '';
	return html`<p class="tx-failures" aria-label="Failed Tool calls" data-short="${escape(failuresShort(found))}">${first}${rest}</p>`;
}

// The bar above the timeline: a jump to the first failure the Session did not recover from and to the first Tool call of the earliest loop, or a line that says the Session has none (and, for failures, whether none happened or all were recovered), then each loop with its Tool calls. A loop is marked whether or not its failures were recovered.
function loopBar(found: SessionPassages): Html {
	const { failed, loop } = found.jumps;
	const jump = (n: number | null, name: Html, none: Html) =>
		n === null
			? html`<span class="tx-none">${none}</span>`
			: jumpLink(n, html`${name} <small>Tool call ${n}</small>`);
	const noFailure = found.calls.some((c) => c.failed)
		? html`Every failure was recovered.`
		: html`No failure.`;
	const byN = new Map(found.calls.map((c) => [c.n, c]));
	const loops = found.loops.map((l, i) => {
		const lead = byN.get(l.calls[0] ?? 0);
		const shown = l.calls.slice(0, LOOP_CALLS_SHOWN).map((n) => jumpLink(n, html`${n}`));
		const more = l.calls.length - shown.length;
		return html`<li data-loop="${i + 1}"><span class="tx-loop">loop ${i + 1}</span> <span class="tx-loop-text">${lead === undefined ? '' : escape(loopText(l, lead))}</span> <span class="tx-loop-calls">Tool calls ${joinHtml(shown, html`, `)}${more > 0 ? html` and ${more} more` : ''}</span></li>`;
	});
	// the loops fold closed: the timeline marks each of their Tool calls, and the pane names a selected Tool call's loops
	const list =
		loops.length === 0
			? ''
			: html`<details class="tx-loops-fold" data-key="loops"><summary>${escape(count(loops.length, 'loop', 'loops'))} <small>each with its Tool calls</small></summary><ol class="tx-loops">${loops}</ol></details>`;
	return html`<nav class="tx-bar" aria-label="Failures and loops"><p class="tx-jumps">${jump(failed, html`First unrecovered failure`, noFailure)} ${jump(loop, html`First loop`, html`No loop.`)}</p>${list}</nav>`;
}

// What the page selects before its script reads the address: the first Passage's words, or its first Tool call where it has none.
function firstLine(found: SessionPassages): Html {
	const passage = found.passages[0];
	if (passage === undefined) return html``;
	if (passage.words !== '') return html`passage-${passage.n}`;
	return html`call-${passage.calls[0]?.n ?? 0}`;
}

function timeline(found: SessionPassages, runs: SessionView['runs']): Html {
	const loops = inLoops(found.loops);
	const folds = new Map(found.folds.map((f) => [f.first, f]));
	const first = firstLine(found);
	const parts = found.resumes.map((resume) => {
		const passages = found.passages.filter((p) => p.resume === resume.n);
		const list =
			passages.length === 0
				? html`<p class="empty">No Passage in this resume.</p>`
				: html`<ol class="tx-list" aria-labelledby="resume-${resume.n}">${passages.map((p) => passageItem(p, folds, first, loops))}</ol>`;
		return html`<div class="tx-part">${resumeHeading(resume.n, runs[resume.n - 1], passages.length)}${list}</div>`;
	});
	return html`<section class="tx-timeline" aria-labelledby="transcript-h"><h2 class="part" id="transcript-h">Transcript <small>${escape(passagesText(found.passages.length))} · ${escape(callsText(found.calls.length))}</small></h2>${loopBar(found)}<p class="tx-keys sr">Up and Down move through the Transcript, Enter opens a line, Escape comes back from it.</p>${parts}</section>`;
}

const linesText = (text: string) => count(text.split('\n').length, 'line', 'lines');

const prose = (text: string) => html`<div class="tx-prose" dir="auto">${escape(text)}</div>`;
// The Coding agent's words, or a Helper's prompt or answer, as the safe Markdown subset the Feature page uses for Tracker text; the words keep their own direction.
const wordsProse = (text: string) =>
	html`<div class="tx-prose md" dir="auto">${markdown(text)}</div>`;
const nothing = html`<p class="empty">Nothing came back.</p>`;
const section = (name: Html, body: Html) => html`<h3>${name}</h3>${body}`;

const DIFF_SIGN = { add: '+ ', remove: '- ', same: '  ' } as const;

// A change as lines, each marked by a sign as well as by its colour; a line is a block of its own, so no line break stands between them.
function diffPre(diff: CallDiff): Html {
	if (diff.lines.length === 0) return html`<p class="empty">An empty file.</p>`;
	return html`<pre class="tx-diff">${diff.lines.map(
		(l) => html`<span class="tx-${l.op}">${DIFF_SIGN[l.op]}${highlight(l.text)}</span>`
	)}</pre>`;
}

// An edit as the change it made, one for each edit of a MultiEdit, in order; a Write as the lines it wrote, with a note that what the file held before is not recorded.
function diffBody(call: ToolCall, diff: readonly CallDiff[]): Html {
	const written = call.kind === 'write';
	const changes = diff.map((d, i) => {
		const name = written
			? html`Written`
			: diff.length === 1
				? html`Change`
				: html`Edit ${i + 1} of ${diff.length}`;
		const note = written
			? html`<p class="meta">What the file held before is not recorded.</p>`
			: d.replaceAll
				? html`<p class="meta">Every match of the old text.</p>`
				: '';
		return section(name, html`${note}${diffPre(d)}`);
	});
	return html`${call.target === '' ? '' : html`<p class="meta">${escape(call.target)}</p>`}${changes}`;
}

// A line of a Read's result as Claude Code numbers it: spaces, the line number, then an arrow or a tab before the file's own line.
const NUMBERED = /^(\s*\d+[→\t])([\s\S]*)$/;

// A Read's result highlighted line by line, each line's number left plain so it is not taken for a number in the code.
function readLines(text: string): Html[] {
	return text.split('\n').map((line) => {
		const numbered = NUMBERED.exec(line);
		return numbered === null
			? highlight(line)
			: html`${escape(numbered[1] ?? '')}${highlight(numbered[2] ?? '')}`;
	});
}

// A line of a failed Tool call's output that looks like an error: `error`, `fail` or `failed` as a whole word in any case, or the start of a stack trace (a first word `at`, or `Traceback`). It is a guess about output from any toolchain, it marks and decides nothing, and the build loop never reads it.
const ERROR_WORD = /\b(?:error|fail|failed)\b/i;
const STACK_START = /^\s*(?:at\s|Traceback)/;
export const looksLikeError = (line: string) => ERROR_WORD.test(line) || STACK_START.test(line);

const ERROR_SAID = 'looks like an error';

// A line that looks like an error: the fault mark (a shape) with the fault hue, and the words for a screen reader and on hover.
const errorLine = (line: string) =>
	html`<span class="tx-err" title="${ERROR_SAID}"><i class="tx-fail" aria-hidden="true"></i><span class="sr">${ERROR_SAID}: </span>${escape(line)}</span>`;

// An output as its lines, plain; on a Tool call that failed, the lines that look like an error are marked, and on one that did not, none is.
function outputLines(call: ToolCall, text: string): Html[] {
	return text
		.split('\n')
		.map((line) => (call.failed && looksLikeError(line) ? errorLine(line) : escape(line)));
}

// An output longer than this many lines offers a jump to its end; the pane scrolls where it is taller than the page.
const LONG_OUTPUT = 24;

// A Tool call's output in a `pre`, one entry for each line. Where it is long, a link to its last line comes before it: a link, so the keyboard reaches it, which the page's script follows by scrolling the pane to that line.
function outputPre(
	call: ToolCall,
	className: '' | ' class="tx-term"' | ' class="tx-code"',
	lines: readonly Html[]
): Html {
	const last = lines[lines.length - 1];
	if (lines.length <= LONG_OUTPUT || last === undefined)
		return html`<pre${className}>${joinHtml(lines, html`\n`)}</pre>`;
	const end = html`call-${call.n}-end`;
	const shown = [...lines.slice(0, -1), html`<span id="${end}" tabindex="-1">${last}</span>`];
	return html`<p class="tx-jump"><a href="#${end}" data-end="${end}">Jump to the end of the output <small>${escape(count(lines.length, 'line', 'lines'))}</small></a></p><pre${className}>${joinHtml(shown, html`\n`)}</pre>`;
}

// A Helper's Moves, nested under the `Agent` call that started them and set apart from the Session's own: what it said, each call it made, and in full what came back.
function helperMoves(call: ToolCall): Html {
	const moves = call.helper ?? [];
	if (moves.length === 0) return html``;
	const items = moves.map((m) =>
		m.kind === 'text'
			? html`<li class="said"><p dir="auto">${escape(m.text)}</p></li>`
			: m.kind === 'tool'
				? html`<li class="call"><code>${escape(m.text)}</code>${m.refused === true ? html` <span class="tag">refused</span>` : ''}</li>`
				: html`<li class="out${m.failed === true ? ' failed' : ''}"><details><summary>${m.failed === true ? 'Failed' : 'Output'}</summary><pre dir="auto">${escape(m.text)}</pre></details></li>`
	);
	return section(
		html`Helper's moves`,
		html`<ol class="tx-helper" aria-label="Helper's moves">${joinHtml(items)}</ol>`
	);
}

// What a Tool call holds, whole, as its kind reads best: an edit or a write as its change, a command as a terminal log, a subagent's prompt and answer, any other call's input and result.
function callBody(call: ToolCall): Html {
	const result = (log: boolean) =>
		call.result === ''
			? nothing
			: outputPre(call, log ? ' class="tx-term"' : '', outputLines(call, call.result));
	if (call.diff !== undefined)
		return html`${diffBody(call, call.diff)}${section(html`Result`, result(false))}`;
	if (call.kind === 'command' || call.kind === 'check') {
		const command = field(call, 'command') ?? '';
		const description = field(call, 'description');
		// the command line is code; what the program printed is not, so the output stays plain
		return html`${description === null ? '' : html`<p class="meta">${escape(description)}</p>`}${section(html`Command`, html`<pre class="tx-term">$ ${highlight(command)}</pre>`)}${section(html`Output`, result(true))}`;
	}
	// a Read that failed returns an error message, not the file, so it is not code
	if (call.tool === 'Read' && !call.failed)
		return html`${section(html`Input`, html`<pre>${escape(call.input)}</pre>`)}${section(html`Result`, call.result === '' ? nothing : outputPre(call, ' class="tx-code"', readLines(call.result)))}`;
	if (call.kind === 'subagent') {
		const prompt = field(call, 'prompt');
		return html`${section(html`Prompt`, prompt === null ? html`<pre>${escape(call.input)}</pre>` : wordsProse(prompt))}${helperMoves(call)}${section(html`Answer`, call.result === '' ? nothing : wordsProse(call.result))}`;
	}
	return html`${section(html`Input`, html`<pre>${escape(call.input)}</pre>`)}${section(html`Result`, result(false))}`;
}

// "Copy as text", with the text in a template the page's script copies from and a status line that says it did.
const copyHtml = (text: string) =>
	html`<p class="tx-copy"><button type="button" class="copy" data-copy-line>Copy as text</button> <span class="tx-copied" role="status"></span></p><template data-copy-text>${escape(text)}</template>`;

// The loops a Tool call is in, each in its words, under its facts in the pane.
function loopsNote(mine: readonly number[], found: SessionPassages): Html {
	const said = mine.flatMap((i) => {
		const loop = found.loops[i - 1];
		// Tool calls are numbered from 1 in order, so Tool call n is at n - 1
		const lead = found.calls[(loop?.calls[0] ?? 0) - 1];
		return loop === undefined || lead === undefined
			? []
			: [html`<li><span class="tx-loop">loop ${i}</span> ${escape(loopText(loop, lead))}</li>`];
	});
	return said.length === 0
		? html``
		: html`<ul class="tx-in-loops" aria-label="Loops this Tool call is in">${said}</ul>`;
}

const thinkingFold = (at: Html, thinking: string) =>
	thinking === ''
		? ''
		: html`<details class="tx-thinking" data-key="thinking-${at}"><summary>Thinking <small>${escape(linesText(thinking))}</small></summary>${prose(thinking)}</details>`;

// One line of the pane, hidden until it is selected: a heading, its facts, Copy as text, its thinking folded, then what it holds.
const detail = (at: Html, selected: boolean, heading: Html, facts: readonly Html[], rest: Html) =>
	html`<article class="tx-detail" data-at="${at}" aria-labelledby="${at}-h"${selected ? '' : ' hidden'}><h2 id="${at}-h">${heading}</h2>${facts.length === 0 ? '' : html`<p class="tx-facts">${joinHtml(facts, html` · `)}</p>`}${rest}</article>`;

function wordsDetail(passage: Passage, selected: boolean, about: About): Html {
	const at = html`passage-${passage.n}`;
	const cost = spent(passage);
	return detail(
		at,
		selected,
		html`Passage ${passage.n} <small>the Coding agent's words</small>`,
		cost === '' ? [] : [escape(cost)],
		html`${copyHtml(wordsText(passage, about))}${thinkingFold(at, passage.thinking)}${wordsProse(passage.words)}`
	);
}

// Whether the Session recovered from a failed Tool call: a link that selects the Tool call that recovered it, or "Not recovered"; nothing for one that did not fail.
function recoveryFact(call: ToolCall): Html[] {
	if (call.failure === undefined) return [];
	const by = call.failure.recovered;
	return by === null
		? [html`<span class="tx-unrecovered">Not recovered</span>`]
		: [jumpLink(by, html`Recovered at Tool call ${by}`)];
}

function callDetail(call: ToolCall, selected: boolean, about: About, loops: Html): Html {
	const at = html`call-${call.n}`;
	const kind = call.kind === 'other' ? kindWord(call) : `${call.kind} · ${call.tool}`;
	const cost = spent(call);
	return detail(
		at,
		selected,
		html`Tool call ${call.n} <small>${escape(kind)}</small>`,
		[cameOut(call), ...recoveryFact(call), ...(cost === '' ? [] : [escape(cost)])],
		html`${loops}${copyHtml(callText(call, about))}${thinkingFold(at, call.thinking)}${callBody(call)}`
	);
}

// The Session, Feature and Ticket a Passage's copied text names: from the ledger's line for its resume, or its first line where the resume has none yet.
function aboutOf(resume: number, session: string, runs: SessionView['runs']): About {
	const run = runs[resume - 1] ?? runs[0];
	return { session, feature: run?.feature ?? null, ticket: run?.ticket ?? null };
}

// Every line's pane detail, in the Transcript's order, each with its address; `first` is the one shown before any is chosen.
function details(
	found: SessionPassages,
	runs: SessionView['runs'],
	session: string,
	first: string
): { readonly at: string; readonly html: Html }[] {
	const loops = inLoops(found.loops);
	return found.passages.flatMap((p) => {
		const about = aboutOf(p.resume, session, runs);
		const words = `passage-${String(p.n)}`;
		return [
			...(p.words === '' ? [] : [{ at: words, html: wordsDetail(p, first === words, about) }]),
			...p.calls.map((c) => {
				const at = `call-${String(c.n)}`;
				return {
					at,
					html: callDetail(c, first === at, about, loopsNote(loops.get(c.n) ?? [], found))
				};
			})
		];
	});
}

// How the pane is drawn: `all` holds every line's detail, hidden but the first; `chosen` holds only the first, and the page's script asks `lines` (`/sessions/<id>/lines/`) for a line's detail when it is selected, so a Transcript of hundreds of Tool calls is not drawn, nor sent again on each push of a running Session, in full.
// `under` stands the pane under the line it belongs to, where the page's script puts it (`data-under`), instead of beside the timeline.
export type PaneDetails = (
	{ readonly kind: 'all' } | { readonly kind: 'chosen'; readonly lines: string }
) & { readonly under?: boolean };

// The timeline and the pane, or a plain line when the Transcript has nothing to show yet.
export function transcriptView(
	found: SessionPassages,
	runs: SessionView['runs'],
	session: string,
	pane: PaneDetails = { kind: 'all' }
): Html {
	if (found.passages.length === 0)
		return html`<h2 class="part">Transcript</h2><p class="empty">The Transcript has nothing to show yet.</p>`;
	const first = String(firstLine(found));
	const all = details(found, runs, session, first);
	const shown = pane.kind === 'all' ? all : all.filter((d) => d.at === first);
	const lines = pane.kind === 'all' ? '' : html` data-lines="${escape(pane.lines)}"`;
	// under its line none is open until the script opens one
	const under = pane.under === true ? html` hidden data-under` : '';
	return html`<div class="tx-view">${timeline(found, runs)}<section id="tx-pane" class="tx-pane" role="region" aria-label="The selected line" tabindex="0"${lines}${under}>${joinHtml(shown.map((d) => d.html))}</section></div>`;
}

// One line's pane detail, shown, as `/sessions/<id>/lines/<passage-n|call-n>` serves it to the page's script; null for an address the Transcript has no line at.
export function transcriptDetail(
	found: SessionPassages,
	runs: SessionView['runs'],
	session: string,
	at: string
): Html | null {
	return details(found, runs, session, at).find((d) => d.at === at)?.html ?? null;
}

// The Transcript's own script, src/browser/transcript.ts: it selects a line, answers the keys and copies a line as text.
export const TRANSCRIPT_SCRIPT = browserScript('transcript');
