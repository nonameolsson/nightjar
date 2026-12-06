import { describe, expect, it } from 'vitest';
import type { CheckResult } from './session-context.js';
import { contextHtml, resultsHtml } from './ui-session-context.js';

describe('contextHtml', () => {
	it('folds the prompt under a key a live push keeps open, and lists the tools', () => {
		const html = contextHtml({ prompt: 'one\ntwo <b>', tools: ['Read', 'mcp__a&b'] });
		expect(html).toContain('<h2 class="part" id="context-h">Context</h2>');
		expect(html).toContain(
			'<details class="tx-prompt" data-key="context-prompt"><summary>Prompt it was given <small>2 lines</small></summary>'
		);
		expect(html).not.toMatch(/<details[^>]* open/);
		// the prompt and the tool names are text, never markup
		expect(html).toContain('one\ntwo &#60;b&#62;');
		expect(html).not.toContain('<b>');
		expect(html).toContain(
			'<ul class="tx-tools" aria-label="Tools it was allowed"><li><code>Read</code></li><li><code>mcp__a&#38;b</code></li></ul>'
		);
	});

	it('counts one line in the singular', () => {
		expect(contextHtml({ prompt: 'only', tools: [] })).toContain('<small>1 line</small>');
	});

	it('says what the Transcript lacks, each apart', () => {
		expect(contextHtml({ prompt: null, tools: ['Read'] })).toContain(
			'The prompt this Session was given was not recorded: its Transcript is older than Nightjar’s record of it.'
		);
		expect(contextHtml({ prompt: 'p', tools: null })).toContain(
			'The Transcript does not name its tools.'
		);
		expect(contextHtml({ prompt: 'p', tools: [] })).toContain('It was allowed no tool.');
		expect(contextHtml({ prompt: null, tools: null })).toContain(
			'Neither the prompt this Session was given nor its tools were recorded in its Transcript.'
		);
	});
});

describe('resultsHtml', () => {
	const at = '2026-12-05T10:00:00.000Z';
	const results: CheckResult[] = [
		{ kind: 'quick', at, command: 'npm run typecheck', round: 1, rounds: 2, report: 'TS <1>' },
		{ kind: 'check', at, round: 2, rounds: 3, report: 'FAIL a.spec.ts' },
		{ kind: 'flaky', at, tests: ['a > b', 'c'] }
	];

	it('is one tab, selected, whose panel is labelled by it', () => {
		const html = resultsHtml(results);
		expect(html).toContain('role="tablist"');
		expect(html).toContain(
			'<button type="button" role="tab" id="results-tab" aria-selected="true" aria-controls="results-panel">Results <small>3</small></button>'
		);
		expect(html).toContain('role="tabpanel" id="results-panel" aria-labelledby="results-tab"');
	});

	it('shows each result in the order given: the Quick command, the gate report of a red check, the flaky tests', () => {
		const html = resultsHtml(results);
		const at = (text: string) => html.indexOf(text);
		expect(at('Quick command failed')).toBeGreaterThan(-1);
		expect(at('Quick command failed')).toBeLessThan(at('Check red'));
		expect(at('Check red')).toBeLessThan(at('Flake re-run'));
		expect(html).toContain('Quick round 1 of 2');
		expect(html).toContain('<code>npm run typecheck</code>');
		expect(html).toContain('<pre class="tx-term">TS &#60;1&#62;</pre>');
		expect(html).toContain('Check red <small>fix round 2 of 3</small>');
		expect(html).toContain('<pre class="tx-term">FAIL a.spec.ts</pre>');
		expect(html).toContain('<li><code>a &#62; b</code></li><li><code>c</code></li>');
	});

	it('says in the tab that a Session has none', () => {
		const html = resultsHtml([]);
		expect(html).toContain('Results <small>0</small>');
		expect(html).toContain(
			'The Logbook holds no red check, Flake re-run or Quick command result for this Session’s work.'
		);
		expect(html).not.toContain('<ol');
	});
});
