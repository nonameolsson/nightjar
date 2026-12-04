// The Session page's Moves: a timeline of one line per Move, split at each resume, and the selected Move whole in a pane beside it (under it on a narrow page).
import type { SessionView } from './logbook-reader.js';
import { escapeHtml as escape } from './markdown.js';
import {
	foldText,
	loopText,
	moveField as field,
	moveKindText as kindWord,
	moveSpent as spent,
	moveText,
	type Fold,
	type Loop,
	type Move,
	type MoveAbout,
	type MoveDiff,
	type SessionMoves
} from './moves.js';
import { KIND_TEXT } from './view-text.js';

// How a Move came out, and what it took where the transcript says; words come out as nothing but themselves.
function cameOut(move: Move): string {
	if (move.kind === 'words') return '';
	if (move.errored) return '<span class="mv-came errored"><i class="mv-err"></i>errored</span>';
	return '<span class="mv-came">done</span>';
}

const movesText = (n: number) => (n === 1 ? '1 Move' : `${String(n)} Moves`);

// The loops each Move is in, by their number on the page (1 for the first loop in the bar).
type InLoops = ReadonlyMap<number, readonly number[]>;

function inLoops(loops: readonly Loop[]): InLoops {
	const found = new Map<number, number[]>();
	loops.forEach((loop, i) => {
		for (const n of loop.moves) found.set(n, [...(found.get(n) ?? []), i + 1]);
	});
	return found;
}

const loopWords = (loops: readonly number[]) =>
	loops.length === 1 ? `loop ${String(loops[0])}` : `loops ${loops.join(', ')}`;

// A Move's or a fold's loops, as `data-loop` and as words on its line, so the mark is read and not only seen.
const loopAttribute = (loops: readonly number[]) =>
	loops.length === 0 ? '' : ` data-loop="${loops.join(' ')}"`;
const loopMark = (loops: readonly number[]) =>
	loops.length === 0 ? '' : `<span class="mv-loop">${loopWords(loops)}</span>`;

// One line of the timeline; the first Move is selected until the page's script reads the address.
function moveLine(move: Move, selected: boolean, loops: InLoops): string {
	const n = String(move.n);
	const cost = spent(move);
	const target = move.target === '' ? '' : escape(move.target);
	const mine = loops.get(move.n) ?? [];
	return (
		`<li id="move-${n}" class="mv" data-kind="${move.kind}"${move.errored ? ' data-errored="true"' : ''}${loopAttribute(mine)}>` +
		`<a href="#move-${n}" data-move="${n}" aria-controls="move-pane"${selected ? ' aria-current="true"' : ''}>` +
		`<span class="mv-n">${n}</span><span class="mv-kind">${escape(kindWord(move))}</span>` +
		`<span class="mv-target"${target === '' ? '' : ` title="${target}"`}>${target}</span>` +
		loopMark(mine) +
		cameOut(move) +
		(cost === '' ? '' : `<span class="mv-spent">${escape(cost)}</span>`) +
		'</a></li>'
	);
}

// A resume's heading: the ledger's line for it, in the order the resumes ran; a resume still running, or never recorded, has none and goes by its number.
function resumeHeading(n: number, run: SessionView['runs'][number] | undefined, count: number) {
	const kind = run === undefined ? null : KIND_TEXT[run.kind];
	const name =
		kind === null ? `Resume ${String(n)}` : `${kind.charAt(0).toUpperCase()}${kind.slice(1)}`;
	const about = run === undefined ? 'no ledger line' : run.outcome;
	return `<h3 id="resume-${String(n)}">${escape(name)} <small>${escape(about)} · ${movesText(count)}</small></h3>`;
}

// A run of Moves as one closed line that opens in place to the Moves in it, which keep their own lines and links; `data-key` names the fold by its first Move, so a push of the page can keep it open.
function foldLine(fold: Fold, inside: readonly Move[], loops: InLoops): string {
	const first = inside[0];
	if (first === undefined) return '';
	const text = escape(foldText(fold, first));
	const title = fold.kind === 'repeat' ? ` title="${escape(first.target)}"` : '';
	// a fold shows the loops of the Moves it holds, so a closed one hides none
	const held = [...new Set(inside.flatMap((m) => loops.get(m.n) ?? []))].sort((a, b) => a - b);
	return (
		`<li class="mv-fold" data-fold="${fold.kind}"${loopAttribute(held)}><details data-key="fold-${String(fold.first)}">` +
		`<summary><span class="mv-n">${String(fold.first)}–${String(fold.last)}</span>` +
		`<span class="mv-kind">${fold.kind}</span>` +
		`<span class="mv-target"${title}>${text}</span>${loopMark(held)}</summary>` +
		`<ol class="mv-fold-list" aria-label="Moves ${String(fold.first)} to ${String(fold.last)}">${inside.map((m) => moveLine(m, m.n === 1, loops)).join('')}</ol>` +
		'</details></li>'
	);
}

// The lines of one resume: each Move on a line of its own, and each fold in the place of the Moves it holds.
function moveLines(moves: readonly Move[], folds: readonly Fold[], loops: InLoops): string {
	const foldAt = new Map(folds.map((f) => [f.first, f]));
	let html = '';
	for (let at = 0; at < moves.length;) {
		const move = moves[at];
		if (move === undefined) break;
		const fold = foldAt.get(move.n);
		if (fold === undefined) {
			html += moveLine(move, move.n === 1, loops);
			at += 1;
		} else {
			html += foldLine(fold, moves.slice(at, at + fold.count), loops);
			at += fold.count;
		}
	}
	return html;
}

// a loop names this many of its Moves in the bar; the timeline marks every one
const LOOP_MOVES_SHOWN = 8;

// A link that jumps to a Move: the page's script selects it, opening the fold it is in.
const jumpLink = (n: number, text: string) =>
	`<a href="#move-${String(n)}" data-jump="${String(n)}">${text}</a>`;

// The bar above the timeline: a jump to the first error and to the first Move of the earliest loop, or a line that says the Session has none, then each loop with its Moves.
function loopBar(found: SessionMoves): string {
	const { error, loop } = found.jumps;
	const jump = (n: number | null, name: string, none: string) =>
		n === null
			? `<span class="mv-none">${none}</span>`
			: jumpLink(n, `${name} <small>Move ${String(n)}</small>`);
	const byN = new Map(found.moves.map((m) => [m.n, m]));
	const loops = found.loops.map((l, i) => {
		const first = byN.get(l.moves[0] ?? 0);
		const shown = l.moves.slice(0, LOOP_MOVES_SHOWN).map((n) => jumpLink(n, String(n)));
		const more = l.moves.length - shown.length;
		return (
			`<li data-loop="${String(i + 1)}"><span class="mv-loop">loop ${String(i + 1)}</span> ` +
			`<span class="mv-loop-text">${first === undefined ? '' : escape(loopText(l, first))}</span> ` +
			`<span class="mv-loop-moves">Moves ${shown.join(', ')}${more > 0 ? ` and ${String(more)} more` : ''}</span></li>`
		);
	});
	return (
		'<nav class="mv-bar" aria-label="Errors and loops">' +
		`<p class="mv-jumps">${jump(error, 'First error', 'No Move errored.')} ${jump(loop, 'First loop', 'No loop.')}</p>` +
		(loops.length === 0 ? '' : `<ol class="mv-loops">${loops.join('')}</ol>`) +
		'</nav>'
	);
}

function timeline(found: SessionMoves, runs: SessionView['runs']): string {
	const loops = inLoops(found.loops);
	const parts = found.resumes.map((resume) => {
		const moves = found.moves.filter((m) => m.resume === resume.n);
		const list =
			moves.length === 0
				? '<p class="empty">No Move in this resume.</p>'
				: `<ol class="mv-list" aria-labelledby="resume-${String(resume.n)}">${moveLines(moves, found.folds, loops)}</ol>`;
		return `<div class="mv-part">${resumeHeading(resume.n, runs[resume.n - 1], moves.length)}${list}</div>`;
	});
	return (
		'<section class="mv-timeline" aria-labelledby="moves-h">' +
		`<h2 class="part" id="moves-h">Moves <small>${movesText(found.moves.length)}</small></h2>` +
		loopBar(found) +
		'<p class="mv-keys"><small>Up and Down move through the Moves, Enter opens one, Escape comes back from it.</small></p>' +
		parts.join('') +
		'</section>'
	);
}

const linesText = (text: string) => {
	const n = text.split('\n').length;
	return n === 1 ? '1 line' : `${String(n)} lines`;
};

const prose = (text: string) => `<div class="mv-prose">${escape(text)}</div>`;
const nothing = '<p class="empty">Nothing came back.</p>';
const section = (name: string, body: string) => `<h3>${name}</h3>${body}`;

const DIFF_SIGN = { add: '+ ', remove: '- ', same: '  ' } as const;

// A change as lines, each marked by a sign as well as by its colour; a line is a block of its own, so no line break stands between them.
function diffPre(diff: MoveDiff): string {
	if (diff.lines.length === 0) return '<p class="empty">An empty file.</p>';
	return `<pre class="mv-diff">${diff.lines
		.map((l) => `<span class="mv-${l.op}">${DIFF_SIGN[l.op]}${escape(l.text)}</span>`)
		.join('')}</pre>`;
}

// An edit as the change it made, one for each edit of a MultiEdit, in order; a Write as the lines it wrote, with a note that what the file held before is not recorded.
function diffBody(move: Move, diff: readonly MoveDiff[]): string {
	const written = move.kind === 'write';
	return (
		(move.target === '' ? '' : `<p class="meta">${escape(move.target)}</p>`) +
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

// What a Move holds, whole, as its kind reads best: words as prose, an edit or a write as its change, a command as a terminal log, a subagent's prompt and answer, any other call's input and result.
function moveBody(move: Move): string {
	if (move.kind === 'words') return prose(move.input);
	const result = (log: boolean) =>
		move.result === ''
			? nothing
			: `<pre${log ? ' class="mv-term"' : ''}>${escape(move.result)}</pre>`;
	if (move.diff !== undefined) return diffBody(move, move.diff) + section('Result', result(false));
	if (move.kind === 'command' || move.kind === 'check') {
		const command = field(move, 'command') ?? '';
		const description = field(move, 'description');
		return (
			(description === null ? '' : `<p class="meta">${escape(description)}</p>`) +
			section('Command', `<pre class="mv-term">$ ${escape(command)}</pre>`) +
			section('Output', result(true))
		);
	}
	if (move.kind === 'subagent') {
		const prompt = field(move, 'prompt');
		return (
			section('Prompt', prompt === null ? `<pre>${escape(move.input)}</pre>` : prose(prompt)) +
			section('Answer', move.result === '' ? nothing : prose(move.result))
		);
	}
	return section('Input', `<pre>${escape(move.input)}</pre>`) + section('Result', result(false));
}

// "Copy as text", with the Move's text in a template the page's script copies from and a status line that says it did.
const copyHtml = (move: Move, about: MoveAbout) =>
	'<p class="mv-copy"><button type="button" class="copy" data-copy-move>Copy as text</button> <span class="mv-copied" role="status"></span></p>' +
	`<template data-copy-text>${escape(moveText(move, about))}</template>`;

// The loops a Move is in, each in its words, under the Move's facts in the pane.
function loopsNote(mine: readonly number[], found: SessionMoves): string {
	const said = mine.flatMap((i) => {
		const loop = found.loops[i - 1];
		// Moves are numbered from 1 in order, so Move n is at n - 1
		const first = found.moves[(loop?.moves[0] ?? 0) - 1];
		return loop === undefined || first === undefined
			? []
			: [
					`<li><span class="mv-loop">loop ${String(i)}</span> ${escape(loopText(loop, first))}</li>`
				];
	});
	return said.length === 0
		? ''
		: `<ul class="mv-in-loops" aria-label="Loops this Move is in">${said.join('')}</ul>`;
}

function moveDetail(move: Move, selected: boolean, about: MoveAbout, loops: string): string {
	const n = String(move.n);
	const facts = [cameOut(move), spent(move) === '' ? '' : escape(spent(move))].filter(
		(f) => f !== ''
	);
	const thinking =
		move.thinking === ''
			? ''
			: `<details class="mv-thinking" data-key="thinking-${n}"><summary>Thinking <small>${linesText(move.thinking)}</small></summary>${prose(move.thinking)}</details>`;
	const kind =
		move.tool === '' || move.kind === 'other' ? kindWord(move) : `${move.kind} · ${move.tool}`;
	return (
		`<article class="mv-detail" data-move="${n}" aria-labelledby="move-${n}-h"${selected ? '' : ' hidden'}>` +
		`<h2 id="move-${n}-h">Move ${n} <small>${escape(kind)}</small></h2>` +
		(facts.length === 0 ? '' : `<p class="mv-facts">${facts.join(' · ')}</p>`) +
		loops +
		copyHtml(move, about) +
		thinking +
		moveBody(move) +
		'</article>'
	);
}

// The Session, Feature and Ticket a Move's copied text names: from the ledger's line for its resume, or its first line where the resume has none yet.
function aboutOf(move: Move, session: string, runs: SessionView['runs']): MoveAbout {
	const run = runs[move.resume - 1] ?? runs[0];
	return { session, feature: run?.feature ?? null, ticket: run?.ticket ?? null };
}

// The timeline and the pane, or a plain line when the transcript has no Move yet.
export function movesHtml(found: SessionMoves, runs: SessionView['runs'], session: string): string {
	if (found.moves.length === 0)
		return '<h2 class="part">Moves</h2><p class="empty">The transcript has nothing to show yet.</p>';
	const loops = inLoops(found.loops);
	return (
		'<div class="mv-view">' +
		timeline(found, runs) +
		'<section id="move-pane" class="mv-pane" role="region" aria-label="The selected Move" tabindex="0">' +
		found.moves
			.map((m) =>
				moveDetail(m, m.n === 1, aboutOf(m, session, runs), loopsNote(loops.get(m.n) ?? [], found))
			)
			.join('') +
		'</section></div>'
	);
}

// The page's own script: `#move-<n>` selects that Move on load, opening the fold it is in, as a jump from the bar does; a click or Enter selects one, Up, Down, Home and End move through them, and Escape goes back from the pane to the timeline. "Copy as text" copies a Move's text and says so.
// A running Session's page draws its Moves again on each push (SESSION_SCRIPT), so the script listens on `#panels`, which stays, and finds the Moves anew each time. It hears `moves-drawn` (the Move to select once the view is new) and says `move-chosen` when the person, not the page, selects one, which stops following. It runs in a block of its own, as every script of the page shares one scope.
export const MOVES_SCRIPT = `{
const panels = document.getElementById('panels');
const stacked = matchMedia('(max-width: 899px)');
const links = () => Array.from(panels.querySelectorAll('.mv-list a[data-move]'));
const select = (n, how) => {
	const all = links();
	const link = all.find((a) => a.dataset.move === String(n)) || all[0];
	if (!link) return;
	const pane = document.getElementById('move-pane');
	// a Move inside a fold the person did not open: the address that names it opens its fold
	const fold = link.closest('.mv-fold > details');
	if (how.open && fold) fold.open = true;
	for (const a of all) {
		const on = a === link;
		a.tabIndex = on ? 0 : -1;
		if (on) a.setAttribute('aria-current', 'true');
		else a.removeAttribute('aria-current');
	}
	for (const d of pane.querySelectorAll('.mv-detail')) d.hidden = d.dataset.move !== link.dataset.move;
	pane.scrollTop = 0;
	if (how.address) history.replaceState(null, '', '#move-' + link.dataset.move);
	if (how.scroll) link.scrollIntoView({ block: 'nearest' });
	if (how.focus) link.focus({ preventScroll: !how.scroll });
	if (how.pane) {
		if (stacked.matches) pane.scrollIntoView({ block: 'start' });
		pane.focus({ preventScroll: true });
	}
	if (how.person) panels.dispatchEvent(new CustomEvent('move-chosen'));
};
const asked = () => {
	const m = /^#move-(\\d+)$/.exec(location.hash);
	return m ? m[1] : null;
};
const first = asked();
select(first, { scroll: first !== null, open: first !== null, person: first !== null });
// a running Session's page drew its Moves again: the Move it names is selected, as the page and not the person chose it
panels.addEventListener('moves-drawn', (e) => select(e.detail, {}));
panels.addEventListener('click', (e) => {
	const copy = e.target.closest && e.target.closest('[data-copy-move]');
	if (copy) {
		// the Move's text as the server wrote it, secrets already hidden
		const detail = copy.closest('.mv-detail');
		const said = detail.querySelector('.mv-copied');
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
	// a jump from the bar selects its Move, opening the fold it is in, and takes focus to its line
	const jump = e.target.closest && e.target.closest('a[data-jump]');
	if (jump) {
		e.preventDefault();
		select(jump.dataset.jump, { address: true, scroll: true, open: true, focus: true, person: true });
		return;
	}
	const a = e.target.closest && e.target.closest('.mv-list a[data-move]');
	if (!a) return;
	e.preventDefault();
	// Enter on a link is a click with no detail: it opens the Move in the pane
	select(a.dataset.move, { address: true, pane: e.detail === 0 || stacked.matches, person: true });
});
panels.addEventListener('keydown', (e) => {
	const a = e.target.closest && e.target.closest('.mv-list a[data-move], .mv-fold summary');
	const pane = document.getElementById('move-pane');
	if (a) {
		// the lines on show: a Move in a closed fold is not one, its fold's own line is
		const shown = Array.from(panels.querySelectorAll('.mv-list a[data-move], .mv-fold summary'))
			.filter((s) => !s.closest('details:not([open]) > ol'));
		const i = shown.indexOf(a);
		const to = e.key === 'ArrowDown' ? shown[i + 1] : e.key === 'ArrowUp' ? shown[i - 1]
			: e.key === 'Home' ? shown[0] : e.key === 'End' ? shown[shown.length - 1] : null;
		if (!to) return;
		e.preventDefault();
		if (to.dataset.move) select(to.dataset.move, { address: true, focus: true, scroll: true, person: true });
		else to.focus();
	} else if (e.key === 'Escape' && pane && pane.contains(e.target)) {
		const on = links().find((l) => l.tabIndex === 0);
		if (on) on.focus();
	}
});
addEventListener('hashchange', () => {
	const n = asked();
	if (n) select(n, { scroll: true, open: true, person: true });
});
}
`;
