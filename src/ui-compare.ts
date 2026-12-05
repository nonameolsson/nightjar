// Comparing a Session with another try of its Ticket on the Session page (src/session-compare.ts): the "Compare with…" list on a Session's page, and a read-only timeline for each side of `/sessions/<id>?with=<other>`. A side's timeline has no pane and no script: each line links to that Tool call on the Session's own page, where it is read whole. The two sides are not aligned.
import { escapeHtml as escape } from './markdown.js';
import type { SessionView } from './logbook-reader.js';
import {
	foldText,
	type Fold,
	type Passage,
	type SessionPassages,
	type ToolCall
} from './passages.js';
import type { Entry } from './spend.js';
import { stampHtml } from './ui-fleet.js';
import {
	callsText,
	callSummary,
	inLoops,
	loopAttribute,
	passageMark,
	passagesText,
	resumeHeading,
	type InLoops
} from './ui-transcript.js';
import { dollars, elapsed } from './view-text.js';

// The other tries of this Session's work, newest first, each a link to the two side by side; nothing at all where it has none.
export function compareHtml(session: string, tries: readonly Entry[]): string {
	if (tries.length === 0) return '';
	const items = tries.map((e) => {
		const took = e.durationMs === undefined ? '' : `, ${elapsed(e.durationMs)}`;
		return (
			`<li><a class="open" href="/sessions/${escape(session)}?with=${escape(e.session)}">${stampHtml(e.at)} <code>${escape(e.session)}</code></a> ` +
			`<small>${escape(e.outcome)}, ${dollars(e.costUsd)}${took}</small></li>`
		);
	});
	return (
		'<details class="tx-compare"><summary>Compare with…</summary>' +
		`<ul aria-label="Other tries of this Ticket">${items.join('')}</ul></details>`
	);
}

// A Tool call's line, a link to the call on its Session's own page.
function callLine(call: ToolCall, session: string, loops: InLoops): string {
	const mine = loops.get(call.n) ?? [];
	return (
		`<li class="tx-call" data-kind="${call.kind}"${call.failed ? ' data-failed="true"' : ''}${loopAttribute(mine)}>` +
		`<a href="/sessions/${session}#call-${String(call.n)}">${callSummary(call, mine)}</a></li>`
	);
}

// A fold, closed until opened, as the timeline draws it; the Tool calls in it keep their lines.
function foldLine(
	fold: Fold,
	inside: readonly ToolCall[],
	session: string,
	loops: InLoops
): string {
	const lead = inside[0];
	if (lead === undefined) return '';
	const title = fold.kind === 'repeat' ? ` title="${escape(lead.target)}"` : '';
	return (
		`<li class="tx-fold" data-fold="${fold.kind}"><details>` +
		`<summary><span class="tx-n">${String(fold.first)}–${String(fold.last)}</span>` +
		`<span class="tx-kind">${fold.kind}</span>` +
		`<span class="tx-target"${title}>${escape(foldText(fold, lead))}</span></summary>` +
		`<ol class="tx-fold-list" aria-label="Tool calls ${String(fold.first)} to ${String(fold.last)}">${inside.map((c) => callLine(c, session, loops)).join('')}</ol>` +
		'</details></li>'
	);
}

function passageItem(
	passage: Passage,
	folds: ReadonlyMap<number, Fold>,
	session: string,
	loops: InLoops
): string {
	const words =
		passage.words === ''
			? ''
			: `<p class="tx-words"><a href="/sessions/${session}#passage-${String(passage.n)}"><span dir="auto">${escape(passage.words)}</span></a></p>`;
	let calls = '';
	for (let at = 0; at < passage.calls.length;) {
		const call = passage.calls[at];
		if (call === undefined) break;
		const fold = folds.get(call.n);
		if (fold === undefined) {
			calls += callLine(call, session, loops);
			at += 1;
		} else {
			calls += foldLine(fold, passage.calls.slice(at, at + fold.count), session, loops);
			at += fold.count;
		}
	}
	return (
		`<li class="tx-passage${passageMark(passage)}">${words}` +
		(calls === ''
			? ''
			: `<ol class="tx-calls" aria-label="Tool calls of Passage ${String(passage.n)}">${calls}</ol>`) +
		'</li>'
	);
}

const count = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

// One side's Transcript: how much of it failed and looped, then its Passages split at each resume. Headings carry the Session's id, as the two sides of a page share no id.
export function compareTimeline(
	found: SessionPassages,
	runs: SessionView['runs'],
	session: string
): string {
	if (found.passages.length === 0)
		return '<p class="empty">The Transcript has nothing to show yet.</p>';
	const loops = inLoops(found.loops);
	const folds = new Map(found.folds.map((f) => [f.first, f]));
	const failed = found.calls.filter((c) => c.failed).length;
	const tally = [
		passagesText(found.passages.length),
		callsText(found.calls.length),
		`${String(failed)} failed`,
		count(found.loops.length, 'loop', 'loops')
	].join(' · ');
	const parts = found.resumes.map((resume) => {
		const passages = found.passages.filter((p) => p.resume === resume.n);
		const id = `${session}-resume-${String(resume.n)}`;
		const list =
			passages.length === 0
				? '<p class="empty">No Passage in this resume.</p>'
				: `<ol class="tx-list" aria-labelledby="${id}">${passages.map((p) => passageItem(p, folds, session, loops)).join('')}</ol>`;
		return `<div class="tx-part">${resumeHeading(resume.n, runs[resume.n - 1], passages.length, id)}${list}</div>`;
	});
	return `<p class="meta">${tally}</p>${parts.join('')}`;
}
