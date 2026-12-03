import { Script } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { sessionMoves } from './moves.js';
import { MOVES_SCRIPT, movesHtml } from './ui-session.js';

const assistant = (content: object[], message: object = {}) =>
	JSON.stringify({ type: 'assistant', message: { ...message, content } });
const user = (content: object[], over: object = {}) =>
	JSON.stringify({ type: 'user', message: { content }, ...over });
const tool = (id: string, name: string, input: object) => ({ type: 'tool_use', id, name, input });
const result = (id: string, content: string) => ({
	type: 'tool_result',
	tool_use_id: id,
	content
});

const drawn = (lines: string[]) =>
	movesHtml(sessionMoves(lines, { env: {}, check: [] }), [], 'sess-1');
const lineOf = (page: string, n: number) =>
	(page.split(`<li id="move-${String(n)}"`)[1] ?? '').split('</li>')[0] ?? '';
const detailOf = (page: string, n: number) =>
	(page.split(`<article class="mv-detail" data-move="${String(n)}"`)[1] ?? '').split(
		'</article>'
	)[0] ?? '';

describe('movesHtml', () => {
	it('says plainly when the transcript has no Move yet', () => {
		const page = drawn([JSON.stringify({ type: 'system', subtype: 'init' })]);
		expect(page).toContain('The transcript has nothing to show yet.');
		expect(page).not.toContain('move-pane');
	});

	it('shows any other call with its input and result as code, named by its tool', () => {
		const page = drawn([
			assistant([tool('a', 'TodoWrite', { todos: [{ content: 'a <b>' }] })]),
			user([result('a', 'Todos updated')])
		]);
		expect(lineOf(page, 1)).toContain('<span class="mv-kind">TodoWrite</span>');
		expect(detailOf(page, 1)).toContain('<h2 id="move-1-h">Move 1 <small>TodoWrite</small></h2>');
		expect(detailOf(page, 1)).toContain(
			'<h3>Input</h3><pre>{\n  &#34;todos&#34;: [\n    {\n      &#34;content&#34;: &#34;a &#60;b&#62;&#34;\n    }\n  ]\n}</pre>'
		);
		expect(detailOf(page, 1)).toContain('<h3>Result</h3><pre>Todos updated</pre>');
	});

	it('says when nothing came back for a call', () => {
		const page = drawn([
			assistant([tool('a', 'Bash', { command: 'sleep 99', description: 'Wait' })])
		]);
		expect(detailOf(page, 1)).toContain('<p class="meta">Wait</p>');
		expect(detailOf(page, 1)).toContain('<h3>Output</h3><p class="empty">Nothing came back.</p>');
	});

	it('gives a duration and tokens on the line only where the transcript has them', () => {
		const page = drawn([
			assistant([tool('a', 'Grep', { pattern: 'x' })], {
				id: 'm1',
				usage: { input_tokens: 1200, output_tokens: 34 }
			}),
			user([result('a', 'none')], { tool_use_result: { durationMs: 310 } }),
			assistant([tool('b', 'Task', { description: 'look', prompt: 'p' })]),
			user([result('b', 'found')], { tool_use_result: { totalDurationMs: 95_000 } }),
			assistant([tool('c', 'Read', { file_path: 'x' })]),
			user([result('c', 'x')])
		]);
		expect(lineOf(page, 1)).toContain('<span class="mv-spent">310ms · 1.2k in, 34 out</span>');
		expect(lineOf(page, 2)).toContain('<span class="mv-spent">1m 35s</span>');
		expect(lineOf(page, 3)).not.toContain('mv-spent');
	});

	it('gives each Move "Copy as text", with its text as the server wrote it, escaped', () => {
		const page = movesHtml(
			sessionMoves(
				[assistant([tool('a', 'Bash', { command: 'echo "<b>"' })]), user([result('a', '<b>')])],
				{ env: {}, check: [] }
			),
			[
				{
					at: '2026-10-30T09:00:00.000Z',
					id: 'sess-1',
					kind: 'build',
					ticket: '266',
					feature: '261',
					outcome: 'built',
					costUsd: 1,
					transcript: '.factory/logs/sess-1.jsonl'
				}
			],
			'sess-1'
		);
		expect(detailOf(page, 1)).toContain(
			'<p class="mv-copy"><button type="button" class="copy" data-copy-move>Copy as text</button> <span class="mv-copied" role="status"></span></p>' +
				'<template data-copy-text>Move 1 of Session sess-1, Ticket #266 of Feature #261\ncommand (Bash): echo &#34;&#60;b&#62;&#34;\ndone\n\nCommand:\n$ echo &#34;&#60;b&#62;&#34;\n\nOutput:\n&#60;b&#62;</template>'
		);
		// the script copies the template's text and says it did
		expect(MOVES_SCRIPT).toContain("closest('[data-copy-move]')");
		expect(MOVES_SCRIPT).toContain(
			"detail.querySelector('template[data-copy-text]').content.textContent"
		);
		expect(MOVES_SCRIPT).toContain('navigator.clipboard.writeText(text)');
		expect(MOVES_SCRIPT).toContain("tell('Copied.')");
	});

	it('runs as a script of its own in the browser', () => {
		expect(() => new Script(MOVES_SCRIPT)).not.toThrow();
		// it does nothing on a page with no Moves
		expect(
			MOVES_SCRIPT.trimStart().startsWith(
				"const view = document.querySelector('.mv-view');\nif (view) {"
			)
		).toBe(true);
	});
});
