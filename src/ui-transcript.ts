// The Session page's Transcript: a timeline of its Passages, split at each resume, each Passage the Coding agent's words then a line per Tool call; and the words or the Tool call selected, whole, in a pane beside it (under it on a narrow page).
import type { SessionView } from './logbook-reader.js';
import { escapeHtml as escape } from './markdown.js';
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
import { KIND_TEXT } from './view-text.js';

const count = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;
export const passagesText = (n: number) => count(n, 'Passage', 'Passages');
export const callsText = (n: number) => count(n, 'Tool call', 'Tool calls');

// How a Tool call came out; a call the Session's settings refused is tagged, so it reads apart from a call that ran and failed.
export const cameOut = (call: ToolCall) =>
	(call.failed
		? '<span class="tx-came failed"><i class="tx-fail"></i>failed</span>'
		: '<span class="tx-came">done</span>') +
	(call.refused === true ? '<span class="tx-refused">refused</span>' : '');

// The tools whose call changes a file in the worktree, as the Logbook's summary marks them.
const CHANGING_KINDS = new Set(['edit', 'write']);

// How a Passage is marked in the timeline's gutter, as the Logbook's summary marks one (src/ui.ts): failed where one of its Tool calls failed, changed where one changed a file, else plain. The newest Passage of a running Session gets Building's half ring from the stylesheet.
export function passageMark(passage: Passage): string {
	if (passage.calls.some((c) => c.failed)) return ' failed';
	if (passage.calls.some((c) => CHANGING_KINDS.has(c.kind))) return ' changed';
	return '';
}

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
	loops.length === 0 ? '' : ` data-loop="${loops.join(' ')}"`;
export const loopMark = (loops: readonly number[]) =>
	loops.length === 0 ? '' : `<span class="tx-loop">${loopWords(loops)}</span>`;

// The link a line of the timeline is: `at` names what it selects, `passage-<n>` for a Passage's words and `call-<n>` for a Tool call. The first line is selected until the page's script reads the address.
const lineLink = (at: string, selected: boolean, body: string) =>
	`<a href="#${at}" data-at="${at}" aria-controls="tx-pane"${selected ? ' aria-current="true"' : ''}>${body}</a>`;

// What a Tool call's line says: its number, kind, target, loops, how it came out, and what it spent. `mine` are the loops it is in.
export function callSummary(call: ToolCall, mine: readonly number[]): string {
	const cost = spent(call);
	const target = call.target === '' ? '' : escape(call.target);
	return (
		`<span class="tx-n">${String(call.n)}</span><span class="tx-kind">${escape(kindWord(call))}</span>` +
		`<span class="tx-target"${target === '' ? '' : ` title="${target}"`}>${target}</span>` +
		loopMark(mine) +
		cameOut(call) +
		(cost === '' ? '' : `<span class="tx-spent">${escape(cost)}</span>`)
	);
}

// What a Passage's words line says: its number, the words cut to three lines, and what its message spent, which sits on the words as the first block of that message.
// The Coding agent may answer in a right-to-left language: its words take their own direction.
export function wordsSummary(passage: Passage): string {
	const cost = spent(passage);
	return (
		`<span class="tx-n">${String(passage.n)}</span>` +
		`<span class="tx-said" dir="auto">${escape(passage.words)}</span>` +
		(cost === '' ? '' : `<span class="tx-spent">${escape(cost)}</span>`)
	);
}

// One Tool call's line in the timeline.
function callLine(call: ToolCall, first: string, loops: InLoops): string {
	const mine = loops.get(call.n) ?? [];
	const at = `call-${String(call.n)}`;
	return (
		`<li id="${at}" class="tx-call" data-kind="${call.kind}"${call.failed ? ' data-failed="true"' : ''}${loopAttribute(mine)}>` +
		lineLink(at, at === first, callSummary(call, mine)) +
		'</li>'
	);
}

// A run of Tool calls as one closed line that opens in place to the Tool calls in it, which keep their own lines and links; `data-key` names the fold by its first Tool call, so a push of the page can keep it open.
function foldLine(fold: Fold, inside: readonly ToolCall[], first: string, loops: InLoops): string {
	const lead = inside[0];
	if (lead === undefined) return '';
	const text = escape(foldText(fold, lead));
	const title = fold.kind === 'repeat' ? ` title="${escape(lead.target)}"` : '';
	// a fold shows the loops of the Tool calls it holds, so a closed one hides none
	const held = [...new Set(inside.flatMap((c) => loops.get(c.n) ?? []))].sort((a, b) => a - b);
	return (
		`<li class="tx-fold" data-fold="${fold.kind}"${loopAttribute(held)}><details data-key="fold-${String(fold.first)}">` +
		`<summary><span class="tx-n">${String(fold.first)}–${String(fold.last)}</span>` +
		`<span class="tx-kind">${fold.kind}</span>` +
		`<span class="tx-target"${title}>${text}</span>${loopMark(held)}</summary>` +
		`<ol class="tx-fold-list" aria-label="Tool calls ${String(fold.first)} to ${String(fold.last)}">${inside.map((c) => callLine(c, first, loops)).join('')}</ol>` +
		'</details></li>'
	);
}

// A Passage's Tool calls: each on a line of its own, and each fold in the place of the Tool calls it holds.
function callLines(
	calls: readonly ToolCall[],
	folds: ReadonlyMap<number, Fold>,
	first: string,
	loops: InLoops
): string {
	let html = '';
	for (let at = 0; at < calls.length;) {
		const call = calls[at];
		if (call === undefined) break;
		const fold = folds.get(call.n);
		if (fold === undefined) {
			html += callLine(call, first, loops);
			at += 1;
		} else {
			html += foldLine(fold, calls.slice(at, at + fold.count), first, loops);
			at += fold.count;
		}
	}
	return html;
}

// One Passage in the timeline: its mark in the gutter, the Coding agent's words, which say what the Session was doing, then its Tool calls, which are how.
function passageItem(
	passage: Passage,
	folds: ReadonlyMap<number, Fold>,
	first: string,
	loops: InLoops
): string {
	const n = String(passage.n);
	const at = `passage-${n}`;
	const words =
		passage.words === ''
			? ''
			: `<p class="tx-words">${lineLink(at, at === first, wordsSummary(passage))}</p>`;
	const calls =
		passage.calls.length === 0
			? ''
			: `<ol class="tx-calls" aria-label="Tool calls of Passage ${n}">${callLines(passage.calls, folds, first, loops)}</ol>`;
	return `<li id="${at}" class="tx-passage${passageMark(passage)}">${words}${calls}</li>`;
}

// A resume's heading: the ledger's line for it, in the order the resumes ran; a resume still running, or never recorded, has none and goes by its number.
// `id` is the heading's own, which a page holding two Transcripts gives each a prefix.
export function resumeHeading(
	n: number,
	run: SessionView['runs'][number] | undefined,
	passages: number,
	id = `resume-${String(n)}`
) {
	const kind = run === undefined ? null : KIND_TEXT[run.kind];
	const name =
		kind === null ? `Resume ${String(n)}` : `${kind.charAt(0).toUpperCase()}${kind.slice(1)}`;
	const about = run === undefined ? 'no ledger line' : run.outcome;
	return `<h3 id="${id}">${escape(name)} <small>${escape(about)} · ${passagesText(passages)}</small></h3>`;
}

// a loop names this many of its Tool calls in the bar; the timeline marks every one
const LOOP_CALLS_SHOWN = 8;

// A link that jumps to a Tool call: the page's script selects it, opening the fold it is in.
const jumpLink = (n: number, text: string) =>
	`<a href="#call-${String(n)}" data-jump="call-${String(n)}">${text}</a>`;

// The bar above the timeline: a jump to the first failed Tool call and to the first Tool call of the earliest loop, or a line that says the Session has none, then each loop with its Tool calls.
function loopBar(found: SessionPassages): string {
	const { failed, loop } = found.jumps;
	const jump = (n: number | null, name: string, none: string) =>
		n === null
			? `<span class="tx-none">${none}</span>`
			: jumpLink(n, `${name} <small>Tool call ${String(n)}</small>`);
	const byN = new Map(found.calls.map((c) => [c.n, c]));
	const loops = found.loops.map((l, i) => {
		const lead = byN.get(l.calls[0] ?? 0);
		const shown = l.calls.slice(0, LOOP_CALLS_SHOWN).map((n) => jumpLink(n, String(n)));
		const more = l.calls.length - shown.length;
		return (
			`<li data-loop="${String(i + 1)}"><span class="tx-loop">loop ${String(i + 1)}</span> ` +
			`<span class="tx-loop-text">${lead === undefined ? '' : escape(loopText(l, lead))}</span> ` +
			`<span class="tx-loop-calls">Tool calls ${shown.join(', ')}${more > 0 ? ` and ${String(more)} more` : ''}</span></li>`
		);
	});
	return (
		'<nav class="tx-bar" aria-label="Failures and loops">' +
		`<p class="tx-jumps">${jump(failed, 'First failure', 'No Tool call failed.')} ${jump(loop, 'First loop', 'No loop.')}</p>` +
		(loops.length === 0 ? '' : `<ol class="tx-loops">${loops.join('')}</ol>`) +
		'</nav>'
	);
}

// What the page selects before its script reads the address: the first Passage's words, or its first Tool call where it has none.
function firstLine(found: SessionPassages): string {
	const passage = found.passages[0];
	if (passage === undefined) return '';
	if (passage.words !== '') return `passage-${String(passage.n)}`;
	return `call-${String(passage.calls[0]?.n ?? 0)}`;
}

function timeline(found: SessionPassages, runs: SessionView['runs']): string {
	const loops = inLoops(found.loops);
	const folds = new Map(found.folds.map((f) => [f.first, f]));
	const first = firstLine(found);
	const parts = found.resumes.map((resume) => {
		const passages = found.passages.filter((p) => p.resume === resume.n);
		const list =
			passages.length === 0
				? '<p class="empty">No Passage in this resume.</p>'
				: `<ol class="tx-list" aria-labelledby="resume-${String(resume.n)}">${passages.map((p) => passageItem(p, folds, first, loops)).join('')}</ol>`;
		return `<div class="tx-part">${resumeHeading(resume.n, runs[resume.n - 1], passages.length)}${list}</div>`;
	});
	return (
		'<section class="tx-timeline" aria-labelledby="transcript-h">' +
		`<h2 class="part" id="transcript-h">Transcript <small>${passagesText(found.passages.length)} · ${callsText(found.calls.length)}</small></h2>` +
		loopBar(found) +
		'<p class="tx-keys"><small>Up and Down move through the Transcript, Enter opens a line, Escape comes back from it.</small></p>' +
		parts.join('') +
		'</section>'
	);
}

const linesText = (text: string) => count(text.split('\n').length, 'line', 'lines');

const prose = (text: string) => `<div class="tx-prose" dir="auto">${escape(text)}</div>`;
const nothing = '<p class="empty">Nothing came back.</p>';
const section = (name: string, body: string) => `<h3>${name}</h3>${body}`;

const DIFF_SIGN = { add: '+ ', remove: '- ', same: '  ' } as const;

// A change as lines, each marked by a sign as well as by its colour; a line is a block of its own, so no line break stands between them.
function diffPre(diff: CallDiff): string {
	if (diff.lines.length === 0) return '<p class="empty">An empty file.</p>';
	return `<pre class="tx-diff">${diff.lines
		.map((l) => `<span class="tx-${l.op}">${DIFF_SIGN[l.op]}${escape(l.text)}</span>`)
		.join('')}</pre>`;
}

// An edit as the change it made, one for each edit of a MultiEdit, in order; a Write as the lines it wrote, with a note that what the file held before is not recorded.
function diffBody(call: ToolCall, diff: readonly CallDiff[]): string {
	const written = call.kind === 'write';
	return (
		(call.target === '' ? '' : `<p class="meta">${escape(call.target)}</p>`) +
		diff
			.map((d, i) => {
				const name = written
					? 'Written'
					: diff.length === 1
						? 'Change'
						: `Edit ${String(i + 1)} of ${String(diff.length)}`;
				const note = written
					? '<p class="meta">What the file held before is not recorded.</p>'
					: d.replaceAll
						? '<p class="meta">Every match of the old text.</p>'
						: '';
				return section(name, note + diffPre(d));
			})
			.join('')
	);
}

// What a Tool call holds, whole, as its kind reads best: an edit or a write as its change, a command as a terminal log, a subagent's prompt and answer, any other call's input and result.
function callBody(call: ToolCall): string {
	const result = (log: boolean) =>
		call.result === ''
			? nothing
			: `<pre${log ? ' class="tx-term"' : ''}>${escape(call.result)}</pre>`;
	if (call.diff !== undefined) return diffBody(call, call.diff) + section('Result', result(false));
	if (call.kind === 'command' || call.kind === 'check') {
		const command = field(call, 'command') ?? '';
		const description = field(call, 'description');
		return (
			(description === null ? '' : `<p class="meta">${escape(description)}</p>`) +
			section('Command', `<pre class="tx-term">$ ${escape(command)}</pre>`) +
			section('Output', result(true))
		);
	}
	if (call.kind === 'subagent') {
		const prompt = field(call, 'prompt');
		return (
			section('Prompt', prompt === null ? `<pre>${escape(call.input)}</pre>` : prose(prompt)) +
			section('Answer', call.result === '' ? nothing : prose(call.result))
		);
	}
	return section('Input', `<pre>${escape(call.input)}</pre>`) + section('Result', result(false));
}

// "Copy as text", with the text in a template the page's script copies from and a status line that says it did.
const copyHtml = (text: string) =>
	'<p class="tx-copy"><button type="button" class="copy" data-copy-line>Copy as text</button> <span class="tx-copied" role="status"></span></p>' +
	`<template data-copy-text>${escape(text)}</template>`;

// The loops a Tool call is in, each in its words, under its facts in the pane.
function loopsNote(mine: readonly number[], found: SessionPassages): string {
	const said = mine.flatMap((i) => {
		const loop = found.loops[i - 1];
		// Tool calls are numbered from 1 in order, so Tool call n is at n - 1
		const lead = found.calls[(loop?.calls[0] ?? 0) - 1];
		return loop === undefined || lead === undefined
			? []
			: [`<li><span class="tx-loop">loop ${String(i)}</span> ${escape(loopText(loop, lead))}</li>`];
	});
	return said.length === 0
		? ''
		: `<ul class="tx-in-loops" aria-label="Loops this Tool call is in">${said.join('')}</ul>`;
}

const thinkingFold = (at: string, thinking: string) =>
	thinking === ''
		? ''
		: `<details class="tx-thinking" data-key="thinking-${at}"><summary>Thinking <small>${linesText(thinking)}</small></summary>${prose(thinking)}</details>`;

// One line of the pane, hidden until it is selected: a heading, its facts, Copy as text, its thinking folded, then what it holds.
const detail = (
	at: string,
	selected: boolean,
	heading: string,
	facts: readonly string[],
	rest: string
) =>
	`<article class="tx-detail" data-at="${at}" aria-labelledby="${at}-h"${selected ? '' : ' hidden'}>` +
	`<h2 id="${at}-h">${heading}</h2>` +
	(facts.length === 0 ? '' : `<p class="tx-facts">${facts.join(' · ')}</p>`) +
	rest +
	'</article>';

function wordsDetail(passage: Passage, selected: boolean, about: About): string {
	const at = `passage-${String(passage.n)}`;
	const cost = spent(passage);
	return detail(
		at,
		selected,
		`Passage ${String(passage.n)} <small>the Coding agent's words</small>`,
		cost === '' ? [] : [escape(cost)],
		copyHtml(wordsText(passage, about)) + thinkingFold(at, passage.thinking) + prose(passage.words)
	);
}

function callDetail(call: ToolCall, selected: boolean, about: About, loops: string): string {
	const at = `call-${String(call.n)}`;
	const kind = call.kind === 'other' ? kindWord(call) : `${call.kind} · ${call.tool}`;
	const cost = spent(call);
	return detail(
		at,
		selected,
		`Tool call ${String(call.n)} <small>${escape(kind)}</small>`,
		[cameOut(call), ...(cost === '' ? [] : [escape(cost)])],
		loops + copyHtml(callText(call, about)) + thinkingFold(at, call.thinking) + callBody(call)
	);
}

// The Session, Feature and Ticket a Passage's copied text names: from the ledger's line for its resume, or its first line where the resume has none yet.
function aboutOf(resume: number, session: string, runs: SessionView['runs']): About {
	const run = runs[resume - 1] ?? runs[0];
	return { session, feature: run?.feature ?? null, ticket: run?.ticket ?? null };
}

// The timeline and the pane, or a plain line when the Transcript has nothing to show yet.
export function transcriptView(
	found: SessionPassages,
	runs: SessionView['runs'],
	session: string
): string {
	if (found.passages.length === 0)
		return '<h2 class="part">Transcript</h2><p class="empty">The Transcript has nothing to show yet.</p>';
	const loops = inLoops(found.loops);
	const first = firstLine(found);
	const details = found.passages.flatMap((p) => {
		const about = aboutOf(p.resume, session, runs);
		return [
			...(p.words === '' ? [] : [wordsDetail(p, first === `passage-${String(p.n)}`, about)]),
			...p.calls.map((c) =>
				callDetail(
					c,
					first === `call-${String(c.n)}`,
					about,
					loopsNote(loops.get(c.n) ?? [], found)
				)
			)
		];
	});
	return (
		'<div class="tx-view">' +
		timeline(found, runs) +
		'<section id="tx-pane" class="tx-pane" role="region" aria-label="The selected line" tabindex="0">' +
		details.join('') +
		'</section></div>'
	);
}

// The page's own script: `#passage-<n>` or `#call-<n>` selects that line on load, opening the fold it is in, as a jump from the bar does; a click or Enter selects one, Up, Down, Home and End move through them, and Escape goes back from the pane to the timeline. "Copy as text" copies a line's text and says so.
// A running Session's page draws its Transcript again on each push (SESSION_SCRIPT), so the script listens on `#panels`, which stays, and finds the lines anew each time. It hears `transcript-drawn` (the line to select once the view is new) and says `line-chosen` when the person, not the page, selects one, which stops following. It runs in a block of its own, as every script of the page shares one scope.
export const TRANSCRIPT_SCRIPT = `{
const panels = document.getElementById('panels');
const stacked = matchMedia('(max-width: 899px)');
const links = () => Array.from(panels.querySelectorAll('.tx-list a[data-at]'));
const select = (at, how) => {
	const all = links();
	const link = all.find((a) => a.dataset.at === at) || all[0];
	if (!link) return;
	const pane = document.getElementById('tx-pane');
	// a Tool call inside a fold the person did not open: the address that names it opens its fold
	const fold = link.closest('.tx-fold > details');
	if (how.open && fold) fold.open = true;
	for (const a of all) {
		const on = a === link;
		a.tabIndex = on ? 0 : -1;
		if (on) a.setAttribute('aria-current', 'true');
		else a.removeAttribute('aria-current');
	}
	for (const d of pane.querySelectorAll('.tx-detail')) d.hidden = d.dataset.at !== link.dataset.at;
	pane.scrollTop = 0;
	if (how.address) history.replaceState(null, '', '#' + link.dataset.at);
	if (how.scroll) link.scrollIntoView({ block: 'nearest' });
	if (how.focus) link.focus({ preventScroll: !how.scroll });
	if (how.pane) {
		if (stacked.matches) pane.scrollIntoView({ block: 'start' });
		pane.focus({ preventScroll: true });
	}
	if (how.person) panels.dispatchEvent(new CustomEvent('line-chosen'));
};
const asked = () => {
	const m = /^#((?:passage|call)-\\d+)$/.exec(location.hash);
	return m ? m[1] : null;
};
const first = asked();
select(first, { scroll: first !== null, open: first !== null, person: first !== null });
// a running Session's page drew its Transcript again: the line it names is selected, as the page and not the person chose it
panels.addEventListener('transcript-drawn', (e) => select(e.detail, {}));
panels.addEventListener('click', (e) => {
	const copy = e.target.closest && e.target.closest('[data-copy-line]');
	if (copy) {
		// the line's text as the server wrote it, secrets already hidden
		const detail = copy.closest('.tx-detail');
		const said = detail.querySelector('.tx-copied');
		const tell = (text) => {
			said.textContent = text;
			setTimeout(() => { if (said.textContent === text) said.textContent = ''; }, 3000);
		};
		const text = detail.querySelector('template[data-copy-text]').content.textContent;
		try {
			navigator.clipboard.writeText(text).then(() => tell('Copied.'), () => tell('The browser would not copy it.'));
		} catch {
			tell('The browser would not copy it.');
		}
		return;
	}
	// a jump from the bar selects its Tool call, opening the fold it is in, and takes focus to its line
	const jump = e.target.closest && e.target.closest('a[data-jump]');
	if (jump) {
		e.preventDefault();
		select(jump.dataset.jump, { address: true, scroll: true, open: true, focus: true, person: true });
		return;
	}
	const a = e.target.closest && e.target.closest('.tx-list a[data-at]');
	if (!a) return;
	e.preventDefault();
	// Enter on a link is a click with no detail: it opens the line in the pane
	select(a.dataset.at, { address: true, pane: e.detail === 0 || stacked.matches, person: true });
});
panels.addEventListener('keydown', (e) => {
	const a = e.target.closest && e.target.closest('.tx-list a[data-at], .tx-fold summary');
	const pane = document.getElementById('tx-pane');
	if (a) {
		// the lines on show: a Tool call in a closed fold is not one, its fold's own line is
		const shown = Array.from(panels.querySelectorAll('.tx-list a[data-at], .tx-fold summary'))
			.filter((s) => !s.closest('details:not([open]) > ol'));
		const i = shown.indexOf(a);
		const to = e.key === 'ArrowDown' ? shown[i + 1] : e.key === 'ArrowUp' ? shown[i - 1]
			: e.key === 'Home' ? shown[0] : e.key === 'End' ? shown[shown.length - 1] : null;
		if (!to) return;
		e.preventDefault();
		if (to.dataset.at) select(to.dataset.at, { address: true, focus: true, scroll: true, person: true });
		else to.focus();
	} else if (e.key === 'Escape' && pane && pane.contains(e.target)) {
		const on = links().find((l) => l.tabIndex === 0);
		if (on) on.focus();
	}
});
addEventListener('hashchange', () => {
	const at = asked();
	if (at) select(at, { scroll: true, open: true, person: true });
});
}
`;
