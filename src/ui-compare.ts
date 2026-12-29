// Comparing a Session with another try of its Ticket on the Session page (src/session-compare.ts): the "Compare with…" list on a Session's page, and a read-only timeline for each side of `/sessions/<id>?with=<other>`. A side's timeline has no pane and no script: each line links to that Tool call on the Session's own page, where it is read whole. The two sides are not aligned.
import { escape, html, type Html } from './html.js';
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
	cameAttribute,
	inLoops,
	loopAttribute,
	passageMark,
	passagesText,
	resumeHeading,
	wordsSummary,
	type InLoops
} from './ui-transcript.js';
import { dollars, elapsed } from './view-text.js';

// The other tries of this Session's work, newest first, each a link to the two side by side; nothing at all where it has none. `back` is what a link says of the page it stands on, for the way back there (`from=factory&tab=entries`).
export function compareHtml(session: string, tries: readonly Entry[], back = ''): Html | '' {
	if (tries.length === 0) return '';
	const from = back === '' ? '' : escape(`&${back}`);
	const items = tries.map((e) => {
		const took = e.durationMs === undefined ? '' : html`, ${escape(elapsed(e.durationMs))}`;
		return html`<li><a class="open" href="/sessions/${escape(session)}?with=${escape(e.session)}${from}">${stampHtml(e.at)} <code>${escape(e.session)}</code></a> <small>${escape(e.outcome)}, ${escape(dollars(e.costUsd))}${took}</small></li>`;
	});
	return html`<details class="tx-compare"><summary>Compare with…</summary><ul aria-label="Other tries of this Ticket">${items}</ul></details>`;
}

// A Tool call's line, a link to the call on its Session's own page.
function callLine(call: ToolCall, session: Html, loops: InLoops): Html {
	const mine = loops.get(call.n) ?? [];
	return html`<li class="tx-call" data-kind="${call.kind}"${cameAttribute(call)}${loopAttribute(mine)}><a href="/sessions/${session}#call-${call.n}">${callSummary(call, mine)}</a></li>`;
}

// A fold, closed until opened, as the timeline draws it; the Tool calls in it keep their lines.
function foldLine(fold: Fold, inside: readonly ToolCall[], session: Html, loops: InLoops): Html {
	const lead = inside[0];
	if (lead === undefined) return html``;
	const title = fold.kind === 'repeat' ? html` title="${escape(lead.target)}"` : '';
	return html`<li class="tx-fold" data-fold="${fold.kind}"><details><summary><span class="tx-n">${fold.first}–${fold.last}</span><span class="tx-kind">${fold.kind}</span><span class="tx-target"${title}>${escape(foldText(fold, lead))}</span></summary><ol class="tx-fold-list" aria-label="Tool calls ${fold.first} to ${fold.last}">${inside.map((c) => callLine(c, session, loops))}</ol></details></li>`;
}

function passageItem(
	passage: Passage,
	folds: ReadonlyMap<number, Fold>,
	session: Html,
	loops: InLoops
): Html {
	const words =
		passage.words === ''
			? ''
			: html`<p class="tx-words"><a href="/sessions/${session}#passage-${passage.n}">${wordsSummary(passage)}</a></p>`;
	const calls: Html[] = [];
	for (let at = 0; at < passage.calls.length;) {
		const call = passage.calls[at];
		if (call === undefined) break;
		const fold = folds.get(call.n);
		if (fold === undefined) {
			calls.push(callLine(call, session, loops));
			at += 1;
		} else {
			calls.push(foldLine(fold, passage.calls.slice(at, at + fold.count), session, loops));
			at += fold.count;
		}
	}
	return html`<li class="tx-passage${passageMark(passage)}">${words}${calls.length === 0 ? '' : html`<ol class="tx-calls" aria-label="Tool calls of Passage ${passage.n}">${calls}</ol>`}</li>`;
}

const count = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

// One side's Transcript: how much of it failed and looped, then its Passages split at each resume. Headings carry the Session's id, as the two sides of a page share no id.
export function compareTimeline(
	found: SessionPassages,
	runs: SessionView['runs'],
	session: string
): Html {
	if (found.passages.length === 0)
		return html`<p class="empty">The Transcript has nothing to show yet.</p>`;
	const loops = inLoops(found.loops);
	const folds = new Map(found.folds.map((f) => [f.first, f]));
	const failed = found.calls.filter((c) => c.failed).length;
	const tally = [
		passagesText(found.passages.length),
		callsText(found.calls.length),
		`${String(failed)} failed`,
		count(found.loops.length, 'loop', 'loops')
	].join(' · ');
	const own = escape(session);
	const parts = found.resumes.map((resume) => {
		const passages = found.passages.filter((p) => p.resume === resume.n);
		const id = html`${own}-resume-${resume.n}`;
		const list =
			passages.length === 0
				? html`<p class="empty">No Passage in this resume.</p>`
				: html`<ol class="tx-list" aria-labelledby="${id}">${passages.map((p) => passageItem(p, folds, own, loops))}</ol>`;
		return html`<div class="tx-part">${resumeHeading(resume.n, runs[resume.n - 1], passages.length, id)}${list}</div>`;
	});
	return html`<p class="meta">${escape(tally)}</p>${parts}`;
}
