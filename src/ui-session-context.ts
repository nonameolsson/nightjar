// The Session page's context and results: above the Transcript what the Session was given (its prompt, folded, and the tools it was allowed), and under it a tab with what the check said of its work, as the Logbook holds it (src/session-context.ts). Both come in the view a running Session's page draws again on each push, so the fold is keyed (`data-key`) to stay open.
import { escape, html, joinHtml, type Html } from './html.js';
import type { CheckResult, SessionContext } from './session-context.js';

const lineCount = (text: string) => {
	const n = text.split('\n').length;
	return html`${n} ${n === 1 ? 'line' : 'lines'}`;
};

const code = (text: string) => html`<code>${escape(text)}</code>`;

// What the Session was given, apart from the Transcript's timeline, so a bad instruction can be told from a bad Tool call.
export function contextHtml(context: SessionContext): Html {
	const { prompt, tools } = context;
	const head = html`<h2 class="part" id="context-h">Context</h2>`;
	if (prompt === null && tools === null)
		return html`<section class="tx-context" aria-labelledby="context-h">${head}<p class="empty">The starting prompt was not recorded in this Transcript, and it does not name the Session’s tools.</p></section>`;
	const given =
		prompt === null
			? html`<p class="empty">The starting prompt was not recorded in this Transcript.</p>`
			: html`<details class="tx-prompt" data-key="context-prompt"><summary>Prompt it was given <small>${lineCount(prompt)}</small></summary><div class="tx-prose" dir="auto">${escape(prompt)}</div></details>`;
	let allowed: Html;
	if (tools === null) allowed = html`<p class="empty">The Transcript does not name its tools.</p>`;
	else if (tools.length === 0) allowed = html`<p class="empty">It was allowed no tool.</p>`;
	else
		allowed = html`<ul class="tx-tools" aria-label="Tools it was allowed">${tools.map((t) => html`<li>${code(t)}</li>`)}</ul>`;
	return html`<section class="tx-context" aria-labelledby="context-h">${head}${given}<h3>Tools it was allowed</h3>${allowed}</section>`;
}

const roundText = (round: number, rounds: number) => html`${round} of ${rounds}`;

function resultItem(result: CheckResult, i: number): Html {
	const id = html` id="result-${i + 1}"`;
	if (result.kind === 'check')
		return html`<li data-result="check"${id}><h3>Check red <small>fix round ${roundText(result.round, result.rounds)}</small></h3><p class="meta">The gate report the fix round was handed.</p><pre class="tx-term">${escape(result.report)}</pre></li>`;
	if (result.kind === 'quick')
		return html`<li data-result="quick"${id}><h3>Quick command failed <small>Quick round ${roundText(result.round, result.rounds)}</small></h3><p class="meta">${code(result.command)}</p><pre class="tx-term">${escape(result.report)}</pre></li>`;
	return html`<li data-result="flaky"${id}><h3>Flake re-run <small>green</small></h3><p class="meta">The check failed only on tests outside the Feature’s change, and passed on a re-run of the same commit. No fix round was spent. The flaky tests:</p><ul>${result.tests.map((t) => html`<li>${code(t)}</li>`)}</ul></li>`;
}

// The tab under the Transcript: the red checks with their gate reports, the Flake re-runs and the Quick command's failures for this Session's work, or a line that says it has none. One tab, always selected, so it needs no script.
export function resultsHtml(results: readonly CheckResult[]): Html {
	const body =
		results.length === 0
			? html`<p class="empty">The Logbook holds no red check, Flake re-run or Quick command result for this Session’s work.</p>`
			: html`<ol class="tx-results-list">${joinHtml(results.map((r, i) => resultItem(r, i)))}</ol>`;
	return html`<section class="tx-results" aria-label="What the check said"><div role="tablist" aria-label="Under the Transcript"><button type="button" role="tab" id="results-tab" aria-selected="true" aria-controls="results-panel">Results <small>${results.length}</small></button></div><div role="tabpanel" id="results-panel" aria-labelledby="results-tab" tabindex="0">${body}</div></section>`;
}

// What the head leads with when the check or the Quick command ran red on the Session's work after it: the latest such result, in the words of its heading, linking down to it in the results tab, so the page says why the work went on before the Transcript says how. Nothing when none ran red; a Flake re-run is green.
export function verdictHtml(results: readonly CheckResult[]): Html {
	const at = results.findLastIndex((r) => r.kind !== 'flaky');
	const last = results[at];
	if (last === undefined || last.kind === 'flaky') return html``;
	const said =
		last.kind === 'check'
			? html`The check ran red <small>fix round ${roundText(last.round, last.rounds)}</small>`
			: html`The Quick command failed <small>Quick round ${roundText(last.round, last.rounds)}</small>`;
	return html`<p class="verdict"><a href="#result-${at + 1}">${said}</a></p>`;
}
