// The Session page's context and results: above the Transcript what the Session was given (its prompt, folded, and the tools it was allowed), and under it a tab with what the check said of its work, as the Logbook holds it (src/session-context.ts). Both come in the view a running Session's page draws again on each push, so the fold is keyed (`data-key`) to stay open.
import { escapeHtml as escape } from './markdown.js';
import type { CheckResult, SessionContext } from './session-context.js';

const lineCount = (text: string) => {
	const n = text.split('\n').length;
	return `${String(n)} ${n === 1 ? 'line' : 'lines'}`;
};

const code = (text: string) => `<code>${escape(text)}</code>`;

// What the Session was given, apart from the Transcript's timeline, so a bad instruction can be told from a bad Tool call.
export function contextHtml(context: SessionContext): string {
	const { prompt, tools } = context;
	const head = '<h2 class="part" id="context-h">Context</h2>';
	if (prompt === null && tools === null)
		return `<section class="tx-context" aria-labelledby="context-h">${head}<p class="empty">Neither the prompt this Session was given nor its tools were recorded in its Transcript.</p></section>`;
	const given =
		prompt === null
			? '<p class="empty">The prompt this Session was given was not recorded: its Transcript is older than Nightjar’s record of it.</p>'
			: `<details class="tx-prompt" data-key="context-prompt"><summary>Prompt it was given <small>${lineCount(prompt)}</small></summary><div class="tx-prose" dir="auto">${escape(prompt)}</div></details>`;
	let allowed: string;
	if (tools === null) allowed = '<p class="empty">The Transcript does not name its tools.</p>';
	else if (tools.length === 0) allowed = '<p class="empty">It was allowed no tool.</p>';
	else
		allowed = `<ul class="tx-tools" aria-label="Tools it was allowed">${tools.map((t) => `<li>${code(t)}</li>`).join('')}</ul>`;
	return `<section class="tx-context" aria-labelledby="context-h">${head}${given}<h3>Tools it was allowed</h3>${allowed}</section>`;
}

const roundText = (round: number, rounds: number) => `${String(round)} of ${String(rounds)}`;

function resultItem(result: CheckResult): string {
	if (result.kind === 'check')
		return (
			`<li data-result="check"><h3>Check red <small>fix round ${roundText(result.round, result.rounds)}</small></h3>` +
			'<p class="meta">The gate report the fix round was handed.</p>' +
			`<pre class="tx-term">${escape(result.report)}</pre></li>`
		);
	if (result.kind === 'quick')
		return (
			`<li data-result="quick"><h3>Quick command failed <small>Quick round ${roundText(result.round, result.rounds)}</small></h3>` +
			`<p class="meta">${code(result.command)}</p>` +
			`<pre class="tx-term">${escape(result.report)}</pre></li>`
		);
	return (
		'<li data-result="flaky"><h3>Flake re-run <small>green</small></h3>' +
		'<p class="meta">The check failed only on tests outside the Feature’s change, and passed on a re-run of the same commit. No fix round was spent. The flaky tests:</p>' +
		`<ul>${result.tests.map((t) => `<li>${code(t)}</li>`).join('')}</ul></li>`
	);
}

// The tab under the Transcript: the red checks with their gate reports, the Flake re-runs and the Quick command's failures for this Session's work, or a line that says it has none. One tab, always selected, so it needs no script.
export function resultsHtml(results: readonly CheckResult[]): string {
	const body =
		results.length === 0
			? '<p class="empty">The Logbook holds no red check, Flake re-run or Quick command result for this Session’s work.</p>'
			: `<ol class="tx-results-list">${results.map(resultItem).join('')}</ol>`;
	return (
		'<section class="tx-results" aria-label="What the check said">' +
		'<div role="tablist" aria-label="Under the Transcript">' +
		`<button type="button" role="tab" id="results-tab" aria-selected="true" aria-controls="results-panel">Results <small>${String(results.length)}</small></button>` +
		'</div>' +
		`<div role="tabpanel" id="results-panel" aria-labelledby="results-tab" tabindex="0">${body}</div>` +
		'</section>'
	);
}
