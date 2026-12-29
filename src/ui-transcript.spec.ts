import { Script } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { sessionPassages } from './passages.js';
import {
	TRANSCRIPT_SCRIPT,
	failuresLine,
	transcriptDetail,
	transcriptView
} from './ui-transcript.js';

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
	transcriptView(sessionPassages(lines, { env: {}, check: [] }), [], 'sess-1');
// a Tool call's line in the timeline, and its detail in the pane; `passage-<n>` for a Passage's words
const lineOf = (page: string, n: number) =>
	(page.split(`<li id="call-${String(n)}"`)[1] ?? '').split('</li>')[0] ?? '';
const detailOf = (page: string, n: number | string) =>
	(
		page.split(
			`<article class="tx-detail" data-at="${typeof n === 'number' ? `call-${String(n)}` : n}"`
		)[1] ?? ''
	).split('</article>')[0] ?? '';

describe('transcriptView', () => {
	it('draws a pane with only the first line’s detail when asked to, and serves any line’s detail whole and shown', () => {
		const lines = [
			assistant([{ type: 'text', text: 'Reading the views.' }]),
			assistant([tool('a', 'Bash', { command: 'npm test' })]),
			user([result('a', '3 passed')])
		];
		const found = sessionPassages(lines, { env: {}, check: [] });
		const page = transcriptView(found, [], 'sess-1', {
			kind: 'chosen',
			lines: '/sessions/sess-1/lines/'
		});
		expect(page).toContain('data-lines="/sessions/sess-1/lines/"');
		expect(page.match(/<article class="tx-detail"/g)).toHaveLength(1);
		expect(page).toContain('data-at="passage-1"');
		expect(page).not.toContain('3 passed');
		const call = String(transcriptDetail(found, [], 'sess-1', 'call-1'));
		expect(call).toContain(
			'<article class="tx-detail" data-at="call-1" aria-labelledby="call-1-h">'
		);
		expect(call).toContain('3 passed');
		expect(transcriptDetail(found, [], 'sess-1', 'call-9')).toBeNull();
		// drawn whole by default, every line's detail in the pane
		expect(drawn(lines).match(/<article class="tx-detail"/g)).toHaveLength(2);
	});

	it('says of a pane that it stands under its line, only when asked to', () => {
		const lines = [assistant([{ type: 'text', text: 'Reading the views.' }])];
		const found = sessionPassages(lines, { env: {}, check: [] });
		const paneOf = (page: string) => /<section id="tx-pane"[^>]*>/.exec(page)?.[0] ?? '';
		expect(paneOf(transcriptView(found, [], 'sess-1', { kind: 'all', under: true }))).toContain(
			' data-under>'
		);
		expect(paneOf(drawn(lines))).not.toContain('data-under');
	});

	it('says plainly when the Transcript has nothing to show yet', () => {
		const page = drawn([JSON.stringify({ type: 'system', subtype: 'init' })]);
		expect(page).toContain('The Transcript has nothing to show yet.');
		expect(page).not.toContain('tx-pane');
	});

	it('says its keys to a screen reader only, as the Article writes them and the page shows no legend', () => {
		const page = drawn([assistant([{ type: 'text', text: 'Reading the views.' }])]);
		expect(page).toContain(
			'<p class="tx-keys sr">Up and Down move through the Transcript, Enter opens a line, Escape comes back from it.</p>'
		);
	});

	it("tags a Tool call the Session's settings refused, on its line and in the pane", () => {
		const page = drawn([
			assistant([tool('a', 'Bash', { command: 'npm test -- src/x.spec.ts' })]),
			user([{ ...result('a', 'not granted'), is_error: true }]),
			assistant([tool('b', 'Bash', { command: 'ls' })]),
			user([result('b', 'ok')]),
			JSON.stringify({ type: 'result', permission_denials: [{ tool_use_id: 'a' }] })
		]);
		expect(lineOf(page, 1)).toContain('<span class="tx-refused">refused</span>');
		expect(detailOf(page, 1)).toContain('<span class="tx-refused">refused</span>');
		expect(lineOf(page, 2)).not.toContain('tx-refused');
	});

	it("shows a Helper's Moves in the pane of the Agent call that started them", () => {
		const page = drawn([
			assistant([tool('a', 'Agent', { description: 'read', prompt: 'Read the log' })]),
			JSON.stringify({
				type: 'assistant',
				parent_tool_use_id: 'a',
				message: {
					content: [{ type: 'text', text: 'FAIL <x>' }, tool('h', 'Read', { file_path: 'c.log' })]
				}
			}),
			user([result('a', 'x fails')])
		]);
		const pane = detailOf(page, 1);
		expect(pane).toContain('<h3>Helper\'s moves</h3><ol class="tx-helper"');
		expect(pane).toContain('<li class="said"><p dir="auto">FAIL &#60;x&#62;</p></li>');
		expect(pane).toContain('<code>Read: c.log</code>');
		expect(pane.indexOf("Helper's moves")).toBeLessThan(pane.indexOf('<h3>Answer</h3>'));
	});

	it('shows any other call with its input and result as code, named by its tool', () => {
		const page = drawn([
			assistant([tool('a', 'TodoWrite', { todos: [{ content: 'a <b>' }] })]),
			user([result('a', 'Todos updated')])
		]);
		expect(lineOf(page, 1)).toContain('<span class="tx-kind">TodoWrite</span>');
		expect(detailOf(page, 1)).toContain(
			'<h2 id="call-1-h">Tool call 1 <small>TodoWrite</small></h2>'
		);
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

	describe('highlighting', () => {
		const command = (cmd: string, out: string) => [
			assistant([tool('a', 'Bash', { command: cmd })]),
			user([result('a', out)])
		];

		it("highlights a Bash Tool call's command line in the pane, and leaves its output plain", () => {
			const page = drawn(command('git commit -m "x" # now', 'say "hi" # 3 if'));
			expect(detailOf(page, 1)).toContain(
				'<pre class="tx-term">$ git commit -m <span class="tk-string">&#34;x&#34;</span> <span class="tk-comment"># now</span></pre>'
			);
			expect(detailOf(page, 1)).toContain('<pre class="tx-term">say &#34;hi&#34; # 3 if</pre>');
		});

		it('escapes a command line it highlights', () => {
			const page = drawn(command('echo "<script>" && true', ''));
			expect(detailOf(page, 1)).toContain(
				'<span class="tk-string">&#34;&#60;script&#62;&#34;</span>'
			);
			expect(detailOf(page, 1)).not.toContain('<script>');
		});

		it("highlights a Read's result in the pane, with each line's number left plain", () => {
			const page = drawn([
				assistant([tool('a', 'Read', { file_path: 'src/a.ts' })]),
				user([result('a', '     1→const a = "x"; // <b>\n     2→return 42\n     3→')])
			]);
			expect(detailOf(page, 1)).toContain(
				'<h3>Result</h3><pre class="tx-code">     1→<span class="tk-keyword">const</span> a = <span class="tk-string">&#34;x&#34;</span>; <span class="tk-comment">// &#60;b&#62;</span>\n' +
					'     2→<span class="tk-keyword">return</span> <span class="tk-number">42</span>\n' +
					'     3→</pre>'
			);
		});

		it("highlights a Read's result with no line numbers too", () => {
			const page = drawn([
				assistant([tool('a', 'Read', { file_path: 'a.txt' })]),
				user([result('a', 'let n = 7')])
			]);
			expect(detailOf(page, 1)).toContain(
				'<pre class="tx-code"><span class="tk-keyword">let</span> n = <span class="tk-number">7</span></pre>'
			);
		});

		it('does not highlight the timeline', () => {
			const page = drawn([
				...command('echo "a" # b', 'ok'),
				assistant([tool('b', 'Read', { file_path: 'src/const.ts' })]),
				user([result('b', 'const a = 1')])
			]);
			const timeline = page.split('<section id="tx-pane"')[0] ?? '';
			expect(timeline).not.toContain('tk-');
		});

		it("leaves another tool's result plain", () => {
			const page = drawn([
				assistant([tool('a', 'Grep', { pattern: 'x' })]),
				user([result('a', 'const a = "x"')])
			]);
			expect(detailOf(page, 1)).not.toContain('tk-');
		});
	});

	describe('error marks and the jump to the end', () => {
		const output = [
			'ok line',
			'Error: no such file',
			'  at run (x.js:1)',
			'Traceback (most recent call last):',
			'build FAILED',
			'it failed',
			'errorHandler ran',
			'failure rate 3',
			'a < b'
		].join('\n');
		const run = (failed: boolean, out = output) =>
			drawn([
				assistant([tool('a', 'Bash', { command: 'npm test' })]),
				user([{ ...result('a', out), ...(failed ? { is_error: true } : {}) }])
			]);
		const mark = (line: string) =>
			`<span class="tx-err" title="looks like an error"><i class="tx-fail" aria-hidden="true"></i><span class="sr">looks like an error: </span>${line}</span>`;

		it('marks the lines of a failed Tool call that look like an error, and no other', () => {
			const out = detailOf(run(true), 1).split('<h3>Output</h3>')[1] ?? '';
			expect(out).toContain(`<pre class="tx-term">ok line\n${mark('Error: no such file')}\n`);
			expect(out).toContain(mark('  at run (x.js:1)'));
			expect(out).toContain(mark('Traceback (most recent call last):'));
			expect(out).toContain(mark('build FAILED'));
			expect(out).toContain(mark('it failed'));
			expect(out.split('class="tx-err"')).toHaveLength(6);
			// a word that only holds `error`, or `fail` in a longer word, is not marked
			expect(out).toContain('\nerrorHandler ran\nfailure rate 3\na &#60; b</pre>');
		});

		it('marks nothing in a Tool call that did not fail, with the same output', () => {
			const page = run(false);
			expect(page).not.toContain('tx-err');
			expect(detailOf(page, 1)).toContain(
				`<pre class="tx-term">${output.replace('<', '&#60;')}</pre>`
			);
		});

		it('marks an error in the result of any other failed call, and escapes it', () => {
			const page = drawn([
				assistant([tool('a', 'Grep', { pattern: 'x' })]),
				user([{ ...result('a', 'error: <b>'), is_error: true }])
			]);
			expect(detailOf(page, 1)).toContain(`<pre>${mark('error: &#60;b&#62;')}</pre>`);
		});

		it('offers a link to the last line of a long output, and none for a short one', () => {
			const long = Array.from({ length: 40 }, (_, i) => `line ${String(i + 1)}`).join('\n');
			const page = run(true, `${long}\nError: end`);
			expect(detailOf(page, 1)).toContain(
				'<p class="tx-jump"><a href="#call-1-end" data-end="call-1-end">Jump to the end of the output <small>41 lines</small></a></p><pre class="tx-term">line 1\n'
			);
			expect(detailOf(page, 1)).toContain(
				`\n<span id="call-1-end" tabindex="-1">${mark('Error: end')}</span></pre>`
			);
			expect(detailOf(run(true), 1)).not.toContain('tx-jump');
			expect(detailOf(run(true), 1)).not.toContain('-end');
		});

		it('offers the jump on a long output that did not fail, and on a long Read', () => {
			const long = Array.from({ length: 30 }, (_, i) => `const a${String(i)} = 1`).join('\n');
			expect(detailOf(run(false, long), 1)).toContain('data-end="call-1-end"');
			const page = drawn([
				assistant([tool('a', 'Read', { file_path: 'a.ts' })]),
				user([result('a', long)])
			]);
			expect(detailOf(page, 1)).toContain('data-end="call-1-end"');
			expect(detailOf(page, 1)).toContain('<span class="tk-keyword">const</span>');
		});

		it('does not take a failed Read for code', () => {
			const page = drawn([
				assistant([tool('a', 'Read', { file_path: 'a.ts' })]),
				user([{ ...result('a', 'File does not exist. return error'), is_error: true }])
			]);
			expect(detailOf(page, 1)).not.toContain('tk-');
			expect(detailOf(page, 1)).toContain('class="tx-err"');
		});

		it('scrolls the pane to the last line when the jump is followed', () => {
			expect(TRANSCRIPT_SCRIPT.source).toContain("closest('a[data-end]')");
			expect(TRANSCRIPT_SCRIPT.source).toContain("scrollIntoView({ block: 'end' })");
		});
	});

	it('shows a file name first and its folder after, with the whole path in the title', () => {
		const page = drawn([
			assistant([tool('a', 'Read', { file_path: 'src/deep/x.ts' })]),
			user([result('a', 'x')]),
			assistant([tool('b', 'Grep', { pattern: 'src/a' })]),
			user([result('b', 'x')])
		]);
		expect(lineOf(page, 1)).toContain(
			'<span class="tx-target" title="src/deep/x.ts">x.ts<span class="tx-dir"> src/deep</span></span>'
		);
		expect(lineOf(page, 2)).toContain('<span class="tx-target" title="src/a">src/a</span>');
	});

	it('gives a duration, never tokens, on a Tool call line, only where the transcript has it', () => {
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
		expect(lineOf(page, 1)).toContain('<span class="tx-spent">310ms</span>');
		expect(lineOf(page, 1)).not.toContain('in, 34 out');
		expect(lineOf(page, 2)).toContain('<span class="tx-spent">1m 35s</span>');
		expect(lineOf(page, 3)).not.toContain('tx-spent');
	});

	it('gives each Tool call "Copy as text", with its text as the server wrote it, escaped', () => {
		const page = transcriptView(
			sessionPassages(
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
			'<p class="tx-copy"><button type="button" class="copy" data-copy-line>Copy as text</button> <span class="tx-copied" role="status"></span></p>' +
				'<template data-copy-text>Tool call 1 of Session sess-1, Ticket #266 of Feature #261\ncommand (Bash): echo &#34;&#60;b&#62;&#34;\ndone\n\nCommand:\n$ echo &#34;&#60;b&#62;&#34;\n\nOutput:\n&#60;b&#62;</template>'
		);
		// the script copies the template's text and says it did
		expect(TRANSCRIPT_SCRIPT.source).toContain("closest('[data-copy-line]')");
		expect(TRANSCRIPT_SCRIPT.source).toContain(
			'template instanceof HTMLTemplateElement ? template.content.textContent'
		);
		expect(TRANSCRIPT_SCRIPT.source).toContain('navigator.clipboard.writeText(text)');
		expect(TRANSCRIPT_SCRIPT.source).toContain("tell('Copied.')");
	});

	describe('folds', () => {
		const call = (id: string, name: string, input: object, out = 'ok') => [
			assistant([tool(id, name, input)]),
			user([result(id, out)])
		];
		const edit = (id: string) =>
			call(id, 'Edit', { file_path: 'x.ts', old_string: 'a', new_string: 'b' });
		const foldOf = (page: string, first: number) =>
			(page.split(`<details data-key="fold-${String(first)}">`)[1] ?? '').split('</details>')[0] ??
			'';

		it('draws a run of reads as one closed line that opens in place to the Tool calls in it', () => {
			const page = drawn([
				...call('a', 'Read', { file_path: 'src/a.ts' }),
				...call('b', 'Read', { file_path: 'src/b.ts' }),
				...call('c', 'Grep', { pattern: 'x' }),
				...edit('d'),
				...call('e', 'Read', { file_path: 'src/e.ts' })
			]);
			expect(page).toContain(
				'<li class="tx-fold" data-fold="reads"><details data-key="fold-1"><summary><span class="tx-n">1–3</span><span class="tx-kind">reads</span><span class="tx-target">read 2 files, 1 search</span></summary>'
			);
			const fold = foldOf(page, 1);
			// closed, with its three Tool calls inside, each on its own line with its own link
			expect(page).not.toContain('<details data-key="fold-1" open');
			expect(fold.match(/<li id="call-\d+"/g)).toEqual([
				'<li id="call-1"',
				'<li id="call-2"',
				'<li id="call-3"'
			]);
			expect(fold).toContain('<ol class="tx-fold-list" aria-label="Tool calls 1 to 3">');
			expect(lineOf(page, 2)).toContain(
				'<a href="#call-2" data-at="call-2" aria-controls="tx-pane">'
			);
			// the edit and the read after it stay on lines of their own, outside any fold
			expect(fold).not.toContain('call-4');
			expect(page.match(/<details data-key="fold-/g)).toHaveLength(1);
			expect(page).toContain('<li id="call-4" class="tx-call" data-kind="edit">');
			expect(page).toContain('<li id="call-5" class="tx-call" data-kind="read">');
			// every Tool call in a fold has its detail in the pane
			for (let n = 1; n <= 5; n += 1) expect(detailOf(page, n), String(n)).not.toBe('');
		});

		it('draws the same command repeated as one line with the count and the command', () => {
			const page = drawn([
				...call('a', 'Bash', { command: 'npm install <x>' }, 'up to date'),
				...call('b', 'Bash', { command: 'npm install <x>' }, 'up to date'),
				...call('c', 'Bash', { command: 'npm install <x>' }, 'up to date')
			]);
			// three of the same call are a loop too, which the fold shows
			expect(page).toContain(
				'<li class="tx-fold" data-fold="repeat" data-loop="1"><details data-key="fold-1"><summary><span class="tx-n">1–3</span><span class="tx-kind">repeat</span><span class="tx-target" title="npm install &#60;x&#62;">npm install &#60;x&#62; · ran 3 times, same result</span><span class="tx-loop">loop 1</span></summary>'
			);
			expect(foldOf(page, 1).match(/<li id="call-\d+"/g)).toHaveLength(3);
		});

		it('keeps one fold in each resume, and its Tool calls in that resume’s list', () => {
			const init = JSON.stringify({ type: 'system', subtype: 'init' });
			const page = drawn([
				init,
				...call('a', 'Read', { file_path: 'a' }),
				...call('b', 'Read', { file_path: 'b' }),
				init,
				...call('c', 'Read', { file_path: 'c' }),
				...call('d', 'Read', { file_path: 'd' })
			]);
			expect(page.match(/<ol class="tx-list" /g)).toHaveLength(2);
			expect(page).toContain('<details data-key="fold-1">');
			expect(page).toContain('<details data-key="fold-3">');
			expect(page.split('<ol class="tx-list" aria-labelledby="resume-2">')[0]).not.toContain(
				'call-3'
			);
		});

		it('draws no fold where nothing folds', () => {
			const page = drawn([
				...call('a', 'Read', { file_path: 'a' }),
				...edit('b'),
				...call('c', 'Read', { file_path: 'c' })
			]);
			expect(page).not.toContain('tx-fold');
			expect(page).not.toContain('<details data-key="fold-');
		});

		it('opens the fold a Tool call is in when its address or the arrows select it, and walks the folds as lines', () => {
			expect(TRANSCRIPT_SCRIPT.source).toContain("link.closest('.tx-fold > details')");
			expect(TRANSCRIPT_SCRIPT.source).toContain('if (how.open && fold)');
			expect(TRANSCRIPT_SCRIPT.source).toContain('fold.open = true;');
			// the address on load and a change of it open the fold; a click and the default selection do not
			expect(TRANSCRIPT_SCRIPT.source).toContain(
				'{ scroll: first !== null, open: first !== null, person: first !== null }'
			);
			expect(TRANSCRIPT_SCRIPT.source).toContain('{ scroll: true, open: true, person: true }');
			// the arrows pass over a Tool call in a closed fold, and stop at the fold's own line
			expect(TRANSCRIPT_SCRIPT.source).toContain('.tx-list a[data-at], .tx-fold summary');
			expect(TRANSCRIPT_SCRIPT.source).toContain("closest('details:not([open]) > ol')");
		});
	});

	describe('loops and jumps', () => {
		const call = (id: string, name: string, input: object, out = 'ok', isError = false) => [
			assistant([tool(id, name, input)]),
			user([{ ...result(id, out), ...(isError ? { is_error: true } : {}) }])
		];
		const barOf = (page: string) =>
			(page.split('<nav class="tx-bar" aria-label="Failures and loops">')[1] ?? '').split(
				'</nav>'
			)[0] ?? '';

		it('says in the bar that a Session has no failure and no loop', () => {
			const page = drawn([...call('a', 'Read', { file_path: 'a' })]);
			expect(barOf(page)).toBe(
				'<p class="tx-jumps"><span class="tx-none">No failure.</span> <span class="tx-none">No loop.</span></p>'
			);
			expect(page).not.toContain('data-loop');
			expect(page).not.toContain('tx-loop');
		});

		it('says in the bar that every failure was recovered, and jumps to no Tool call, but still marks a loop of recovered failures', () => {
			const words = (text: string) => assistant([{ type: 'text', text }]);
			const page = drawn([
				words('Trying.'),
				...call('a', 'Bash', { command: 'npm test' }, 'FAIL <x>', true),
				words('Again.'),
				...call('b', 'Bash', { command: 'npm test' }, 'FAIL <x>', true),
				words('Once more.'),
				...call('c', 'Bash', { command: 'npm test' }, 'FAIL <x>', true),
				words('Fixed.'),
				...call('d', 'Bash', { command: 'npm test' }),
				words('Done.')
			]);
			const bar = barOf(page);
			expect(bar).toContain(
				'<p class="tx-jumps"><span class="tx-none">Every failure was recovered.</span> <a href="#call-1" data-jump="call-1">First loop <small>Tool call 1</small></a></p>'
			);
			expect(bar).not.toContain('First unrecovered failure');
			expect(bar).toContain('npm test · failed 3 times with the same output');
			expect(lineOf(page, 1)).toContain('<span class="tx-loop">loops 1, 2</span>');
			expect(page).not.toContain('data-failed');
		});

		it('jumps to the first failure the Session did not recover from, past one it did', () => {
			const words = (text: string) => assistant([{ type: 'text', text }]);
			const page = drawn([
				words('Trying.'),
				...call('a', 'Bash', { command: 'make' }, 'Exit 2', true),
				words('Again.'),
				...call('b', 'Bash', { command: 'make' }),
				...call('c', 'Bash', { command: 'make lint' }, 'Exit 1', true),
				words('Done.')
			]);
			expect(barOf(page)).toContain(
				'<a href="#call-3" data-jump="call-3">First unrecovered failure <small>Tool call 3</small></a>'
			);
		});

		it('offers a jump to the first unrecovered failure and to the first loop, and lists each loop with its Tool calls', () => {
			const page = drawn([
				assistant([{ type: 'text', text: 'Starting.' }]),
				...call('a', 'Bash', { command: 'npm test' }, 'FAIL <x>', true),
				...call('b', 'Edit', { file_path: 'x.ts', old_string: 'a', new_string: 'b' }),
				...call('c', 'Bash', { command: 'npm test' }, 'FAIL <x>', true),
				...call('d', 'Bash', { command: 'npm test' }, 'FAIL <x>', true)
			]);
			const bar = barOf(page);
			// the bar comes above the timeline's lines
			expect(page.indexOf('class="tx-bar"')).toBeLessThan(page.indexOf('<li id="call-1"'));
			expect(bar).toContain(
				'<p class="tx-jumps"><a href="#call-1" data-jump="call-1">First unrecovered failure <small>Tool call 1</small></a> <a href="#call-1" data-jump="call-1">First loop <small>Tool call 1</small></a></p>'
			);
			expect(bar).toContain(
				'<li data-loop="1"><span class="tx-loop">loop 1</span> <span class="tx-loop-text">Bash npm test · called 3 times with the same input</span> <span class="tx-loop-calls">Tool calls <a href="#call-1" data-jump="call-1">1</a>, <a href="#call-3" data-jump="call-3">3</a>, <a href="#call-4" data-jump="call-4">4</a></span></li>'
			);
			expect(bar).toContain(
				'<li data-loop="2"><span class="tx-loop">loop 2</span> <span class="tx-loop-text">npm test · failed 3 times with the same output</span>'
			);
			// the loops sit in a fold, closed, keyed so a running Session's push keeps it open
			expect(bar).toContain(
				'<details class="tx-loops-fold" data-key="loops"><summary>2 loops <small>each with its Tool calls</small></summary><ol class="tx-loops">'
			);
			expect(bar).not.toContain('<details class="tx-loops-fold" data-key="loops" open');
			// each Tool call of a loop is marked on its line, in words, and one in two loops names both
			expect(page).toContain(
				'<li id="call-1" class="tx-call" data-kind="command" data-failed="true" data-loop="1 2">'
			);
			expect(lineOf(page, 1)).toContain('<span class="tx-loop">loops 1, 2</span>');
			expect(lineOf(page, 2)).not.toContain('tx-loop');
			// the pane says which loops the Tool call is in
			expect(detailOf(page, 3)).toContain(
				'<ul class="tx-in-loops" aria-label="Loops this Tool call is in"><li><span class="tx-loop">loop 1</span> Bash npm test · called 3 times with the same input</li><li><span class="tx-loop">loop 2</span> npm test · failed 3 times with the same output</li></ul>'
			);
			expect(detailOf(page, 2)).not.toContain('tx-in-loops');
		});

		it('names the first Tool calls of a long loop in the bar, and counts the rest', () => {
			const page = drawn(
				Array.from({ length: 10 }, (_, i) => [
					...call(`r${String(i)}`, 'Read', { file_path: 'a.ts' }),
					assistant([{ type: 'text', text: `Again ${String(i)}.` }])
				]).flat()
			);
			expect(barOf(page)).toContain('<a href="#call-8" data-jump="call-8">8</a> and 2 more</span>');
		});

		it('marks a fold that holds a Tool call of a loop, closed or open', () => {
			const page = drawn([
				...call('a', 'Read', { file_path: 'a.ts' }),
				...call('b', 'Read', { file_path: 'b.ts' }),
				...call('c', 'Read', { file_path: 'a.ts' }),
				...call('d', 'Edit', { file_path: 'x.ts', old_string: 'a', new_string: 'b' }),
				...call('e', 'Read', { file_path: 'a.ts' })
			]);
			expect(page).toContain(
				'<li class="tx-fold" data-fold="reads" data-loop="1"><details data-key="fold-1"><summary><span class="tx-n">1–3</span><span class="tx-kind">reads</span><span class="tx-target">read 3 files</span><span class="tx-loop">loop 1</span></summary>'
			);
			expect(lineOf(page, 3)).toContain('<span class="tx-loop">loop 1</span>');
			expect(lineOf(page, 2)).not.toContain('tx-loop');
		});

		it('selects a jump’s Tool call, opening the fold that holds it', () => {
			expect(TRANSCRIPT_SCRIPT.source).toContain("target.closest('a[data-jump]')");
			expect(TRANSCRIPT_SCRIPT.source).toMatch(
				/select\(jump\.dataset\.jump \?\? null, \{\s*address: true,\s*scroll: true,\s*open: true,\s*focus: true,\s*person: true\s*\}\);/
			);
		});
	});

	it('runs as a script of its own in the browser', () => {
		expect(() => new Script(TRANSCRIPT_SCRIPT.source)).not.toThrow();
		// in a block, so its names stay out of the scope the page's scripts share
		expect(TRANSCRIPT_SCRIPT.source.trimStart().startsWith('{')).toBe(true);
		expect(TRANSCRIPT_SCRIPT.source.trimEnd().endsWith('}')).toBe(true);
	});

	it('listens where a running Session’s push leaves it, and tells a person’s selection from the page’s', () => {
		// on `#panels`, which a push keeps, finding the Tool calls anew each time
		expect(TRANSCRIPT_SCRIPT.source).toContain(
			"const panels = document.getElementById('panels') ?? document.createElement('div');"
		);
		expect(TRANSCRIPT_SCRIPT.source).toContain(
			"const links = () => Array.from(panels.querySelectorAll('.tx-list a[data-at]'));"
		);
		// the follow script names the Tool call to select once it has drawn the Tool calls again
		expect(TRANSCRIPT_SCRIPT.source).toMatch(
			/panels\.addEventListener\('transcript-drawn', \(e\) => \{\s*fetched\.clear\(\);\s*if \(e instanceof CustomEvent && typeof e\.detail === 'string'\)\s*select\(e\.detail, \{\}\);/
		);
		// a click, a key, a jump or the address is the person's choice, and stops following
		expect(TRANSCRIPT_SCRIPT.source).toMatch(
			/if \(how\.person\)\s*panels\.dispatchEvent\(new CustomEvent\('line-chosen'\)\);/
		);
		expect(TRANSCRIPT_SCRIPT.source).toMatch(
			/select\(a\.dataset\.at \?\? null, \{\s*address: true,\s*pane: e\.detail === 0 \|\| stacked\.matches,\s*person: true\s*\}\);/
		);
		expect(TRANSCRIPT_SCRIPT.source).toContain(
			'select(to.dataset.at, { address: true, focus: true, scroll: true, person: true });'
		);
	});
});

describe('transcriptView Passages', () => {
	const text = (value: string) => assistant([{ type: 'text', text: value }]);
	const call = (id: string, name: string, input: object, out = 'ok', isError = false) => [
		assistant([tool(id, name, input)]),
		user([{ ...result(id, out), ...(isError ? { is_error: true } : {}) }])
	];
	const passageOf = (page: string, n: number) =>
		(page.split(`<li id="passage-${String(n)}"`)[1] ?? '').split('</ol></li>')[0] ?? '';

	it('leads each Passage with the Coding agent’s words, then the Tool calls it made before it next spoke', () => {
		const page = drawn([
			text('Reading **the** spec'),
			...call('a', 'Read', { file_path: 'src/a.ts' }),
			text('Running the specs'),
			...call('b', 'Bash', { command: 'npm run lint' })
		]);
		expect(page).toContain(
			'<li id="passage-1" class="tx-passage"><p class="tx-words"><a href="#passage-1" data-at="passage-1" aria-controls="tx-pane" aria-current="true"><span class="tx-n">1</span><span class="tx-said" dir="auto">Reading the spec</span></a></p><ol class="tx-calls" aria-label="Tool calls of Passage 1"><li id="call-1" class="tx-call" data-kind="read">'
		);
		expect(passageOf(page, 2)).toContain(
			'<span class="tx-n">2</span><span class="tx-said" dir="auto">Running the specs</span>'
		);
		expect(passageOf(page, 2)).toContain('<li id="call-2" class="tx-call" data-kind="command">');
		expect(page).toContain(
			'<h2 class="part" id="transcript-h">Transcript <small>2 Passages · 2 Tool calls</small></h2>'
		);
		// the words whole in the pane, shown first, with their own Copy as text
		expect(detailOf(page, 'passage-1')).toContain(
			'<h2 id="passage-1-h">Passage 1 <small>the Coding agent\'s words</small></h2>'
		);
		expect(detailOf(page, 'passage-1')).not.toContain(' hidden');
		expect(detailOf(page, 'passage-1')).toContain(
			'<div class="tx-prose md" dir="auto"><p>Reading <strong>the</strong> spec</p></div>'
		);
		// Copy as text keeps the raw words, markers and all
		expect(detailOf(page, 'passage-1')).toContain(
			'<template data-copy-text>Passage 1 of Session sess-1\nThe Coding agent&#39;s words\n\nReading **the** spec</template>'
		);
		expect(detailOf(page, 1).startsWith(' aria-labelledby="call-1-h" hidden>')).toBe(true);
	});

	it('renders the words in the pane as Markdown: a heading, a list, a code span and a web link in a new tab', () => {
		const page = drawn([
			text(
				[
					'# Plan',
					'',
					'- read `src/a.ts`',
					'- see [the docs](https://example.com/docs)',
					'',
					'```ts',
					'const n = 1; // one',
					'```'
				].join('\n')
			)
		]);
		const pane = detailOf(page, 'passage-1');
		expect(pane).toContain('<h3>Plan</h3>');
		expect(pane).toContain(
			'<ul><li>read <code>src/a.ts</code></li><li>see <a class="ext" href="https://example.com/docs" target="_blank" rel="noreferrer noopener">the docs</a></li></ul>'
		);
		// a fenced block is highlighted, and its code stays escaped
		expect(pane).toContain(
			'<pre><code><span class="tk-keyword">const</span> n = <span class="tk-number">1</span>; <span class="tk-comment">// one</span></code></pre>'
		);
		// the pane keeps its own direction for the words
		expect(pane).toContain('<div class="tx-prose md" dir="auto">');
	});

	it('never renders raw HTML in the words as markup, and leaves a link of another scheme as text', () => {
		const page = drawn([
			text(
				'Hi <script>alert(1)</script><img src=x onerror=alert(1)> [a](javascript:void0) [b](data:text/html,x)'
			)
		]);
		const pane = detailOf(page, 'passage-1');
		const words = pane.split('<div class="tx-prose md" dir="auto">')[1]?.split('</div>')[0];
		expect(words).toBe('<p>Hi  a b</p>');
		// the raw words are still what Copy as text holds, and only as escaped text
		expect(pane).not.toContain('<script');
		expect(pane).toContain('&#60;script&#62;alert(1)&#60;/script&#62;');
	});

	it('shows the words in the timeline as plain sentences, without Markdown markers', () => {
		const page = drawn([
			text(
				'## Next\n\n- **Read** the `spec` in [the guide](https://example.com/g)\n- [x] done\n\n```\nnpm test\n```'
			),
			...call('a', 'Read', { file_path: 'a.ts' })
		]);
		expect(page).toContain(
			'<span class="tx-said" dir="auto">Next\n\nRead the spec in the guide\ndone\n\nnpm test</span>'
		);
	});

	it('renders a Helper’s prompt and answer as Markdown too', () => {
		const page = drawn([
			...call(
				'c',
				'Task',
				{ description: 'Find it', prompt: 'Where is **the** ledger?' },
				'- in `src/ledger.ts`'
			)
		]);
		expect(detailOf(page, 1)).toContain(
			'<h3>Prompt</h3><div class="tx-prose md" dir="auto"><p>Where is <strong>the</strong> ledger?</p></div><h3>Answer</h3><div class="tx-prose md" dir="auto"><ul><li>in <code>src/ledger.ts</code></li></ul></div>'
		);
	});

	it('marks each Passage in the gutter: failed where a Tool call failed, over changed where one edited a file, else plain', () => {
		const page = drawn([
			text('Editing'),
			...call('a', 'Edit', { file_path: 'x.ts', old_string: 'a', new_string: 'b' }),
			...call('b', 'Bash', { command: 'npm test' }, 'FAIL', true),
			text('Writing'),
			...call('c', 'Write', { file_path: 'y.ts', content: 'y' }),
			text('Reading'),
			...call('d', 'Read', { file_path: 'x.ts' }),
			text('Done.')
		]);
		expect(page).toContain('<li id="passage-1" class="tx-passage failed">');
		expect(page).toContain('<li id="passage-2" class="tx-passage changed">');
		expect(page).toContain('<li id="passage-3" class="tx-passage">');
		// a screen reader hears each mark after the Passage's words; the plain dot says nothing
		expect(page).toContain(
			'<span class="tx-said" dir="auto">Editing</span><span class="sr">, a Tool call failed</span>'
		);
		expect(page).toContain(
			'<span class="tx-said" dir="auto">Writing</span><span class="sr">, changed a file</span>'
		);
		expect(page).not.toContain('Reading</span><span class="sr">');
		// words with no Tool call after them are a Passage of their own, with no list
		expect(page).toContain(
			'<li id="passage-4" class="tx-passage"><p class="tx-words"><a href="#passage-4" data-at="passage-4" aria-controls="tx-pane"><span class="tx-n">4</span><span class="tx-said" dir="auto">Done.</span></a></p></li>'
		);
	});

	it('gives the words line its tokens where its message recorded them, and the Tool calls of that message none', () => {
		const page = drawn([
			assistant(
				[{ type: 'text', text: 'Reading the spec' }, tool('a', 'Read', { file_path: 'a.ts' })],
				{ id: 'm1', usage: { input_tokens: 1200, output_tokens: 34 } }
			),
			user([result('a', 'ok')]),
			text('Done.')
		]);
		expect(page).toContain(
			'<span class="tx-n">1</span><span class="tx-said" dir="auto">Reading the spec</span><span class="tx-spent">1.2k in, 34 out</span></a>'
		);
		expect(lineOf(page, 1)).not.toContain('in, 34 out');
		expect(page).toContain(
			'<span class="tx-n">2</span><span class="tx-said" dir="auto">Done.</span></a></p></li>'
		);
	});

	it('gives Tool calls made before the Coding agent spoke a Passage with no words, and selects its first Tool call', () => {
		const page = drawn([...call('a', 'Read', { file_path: 'a.ts' }), text('Read it.')]);
		expect(page).toContain(
			'<li id="passage-1" class="tx-passage"><ol class="tx-calls" aria-label="Tool calls of Passage 1"><li id="call-1"'
		);
		expect(lineOf(page, 1)).toContain('aria-current="true"');
		expect(detailOf(page, 1)).not.toContain(' hidden');
		expect(page).not.toContain('data-at="passage-1"');
	});

	it('selects the words or a Tool call by its address', () => {
		expect(TRANSCRIPT_SCRIPT.source).toContain('/^#((?:passage|call)-\\d+)$/.exec(location.hash)');
	});
});

describe('transcriptView failure classes', () => {
	const text = (value: string) => assistant([{ type: 'text', text: value }]);
	const call = (id: string, name: string, input: object, out = 'ok', isError = false) => [
		assistant([tool(id, name, input)]),
		user([{ ...result(id, out), ...(isError ? { is_error: true } : {}) }])
	];
	const missed = '<tool_use_error>String to replace not found in file.\nString: a</tool_use_error>';
	const edit = (id: string, out = 'The file has been updated.', isError = false) =>
		call(id, 'Edit', { file_path: 'src/x.ts', old_string: 'a', new_string: 'b' }, out, isError);
	const RECOVERED =
		'<span class="tx-came recovered"><i class="tx-mended" aria-hidden="true"></i>recovered</span>';
	const FAILED = '<span class="tx-came failed"><i class="tx-fail"></i>failed</span>';

	it('marks only an unrecovered failure failed on the timeline; a recovered one gets a quiet mark and its class in words', () => {
		const page = drawn([
			text('Working'),
			...edit('a', missed, true),
			...edit('b'),
			...call('c', 'Bash', { command: 'npm test' }, 'Exit code 1\n FAIL  src/x.spec.ts', true),
			text('Done.')
		]);
		expect(page).toContain(
			'<li id="call-1" class="tx-call" data-kind="edit" data-recovered="true">'
		);
		expect(lineOf(page, 1)).toContain(`${RECOVERED}<span class="tx-class">edit missed</span>`);
		expect(lineOf(page, 1)).not.toContain('tx-fail');
		expect(page).toContain(
			'<li id="call-3" class="tx-call" data-kind="command" data-failed="true">'
		);
		expect(lineOf(page, 3)).toContain(`${FAILED}<span class="tx-class">command failed</span>`);
		// a Tool call that did not fail names no class
		expect(page).toContain('<li id="call-2" class="tx-call" data-kind="edit">');
		expect(lineOf(page, 2)).not.toContain('tx-class');
	});

	it('says in the pane the class, and links to the Tool call that recovered it or says Not recovered', () => {
		const page = drawn([
			text('Working'),
			...edit('a', missed, true),
			...edit('b'),
			...call('c', 'Bash', { command: 'npm test' }, 'Exit code 1\n FAIL  src/x.spec.ts', true),
			text('Done.')
		]);
		expect(detailOf(page, 1)).toContain(
			`<p class="tx-facts">${RECOVERED}<span class="tx-class">edit missed</span> · <a href="#call-2" data-jump="call-2">Recovered at Tool call 2</a></p>`
		);
		expect(detailOf(page, 3)).toContain(
			`<p class="tx-facts">${FAILED}<span class="tx-class">command failed</span> · <span class="tx-unrecovered">Not recovered</span></p>`
		);
		expect(detailOf(page, 2)).not.toContain('Recovered at');
		expect(detailOf(page, 2)).not.toContain('Not recovered');
		// Copy as text says them too
		expect(detailOf(page, 1)).toContain('failed · edit missed · recovered at Tool call 2');
		expect(detailOf(page, 3)).toContain('failed · command failed · not recovered');
	});

	it('marks a Passage failed only where a failure in it was not recovered', () => {
		const page = drawn([
			text('Editing'),
			...edit('a', missed, true),
			...edit('b'),
			text('Testing'),
			...call('c', 'Bash', { command: 'npm test' }, 'Exit code 1\n FAIL  src/x.spec.ts', true),
			text('Done.')
		]);
		expect(page).toContain('<li id="passage-1" class="tx-passage changed">');
		expect(page).toContain('<li id="passage-2" class="tx-passage failed">');
	});
});

describe('failuresLine', () => {
	const text = (value: string) => assistant([{ type: 'text', text: value }]);
	const call = (id: string, name: string, input: object, out = 'ok', isError = false) => [
		assistant([tool(id, name, input)]),
		user([{ ...result(id, out), ...(isError ? { is_error: true } : {}) }])
	];
	const missed = '<tool_use_error>String to replace not found in file.\nString: a</tool_use_error>';
	const edit = (id: string, out = 'The file has been updated.', isError = false) =>
		call(id, 'Edit', { file_path: 'src/x.ts', old_string: 'a', new_string: 'b' }, out, isError);
	const red = (id: string, command = 'npm test') =>
		call(id, 'Bash', { command }, 'Exit code 1\n FAIL  src/x.spec.ts', true);
	const line = (lines: string[]) => failuresLine(sessionPassages(lines, { env: {}, check: [] }));
	const to = (n: number, words: string) =>
		`<a href="#call-${String(n)}" data-jump="call-${String(n)}">${words}</a>`;

	it('counts the failed Tool calls by class, recovered and not apart, each class linking to its first Tool call', () => {
		const page = line([
			text('Working'),
			...call(
				'a',
				'Bash',
				{ command: 'npm test' },
				'Exit code 1\nError: listen EPERM: operation not permitted',
				true
			),
			...call('b', 'Bash', { command: 'npm test -- src/x.spec.ts' }),
			...edit('c', missed, true),
			...edit('d'),
			...red('e'),
			text('Done.')
		]);
		expect(page).toBe(
			`<p class="tx-failures" aria-label="Failed Tool calls" data-short="3 Tool calls failed, 1 not recovered">3 Tool calls failed, 2 recovered: ${to(1, '1 refused by the sandbox')}, ${to(3, '1 edit missed')}. <span class="tx-unrecovered">1 not recovered</span>: ${to(5, 'command failed')}.</p>`
		);
	});

	it('names the first Tool call of a class in its group, and leaves the count out where a group holds one class', () => {
		const page = line([text('Working'), ...red('a'), ...red('b', 'npm run lint'), text('Done.')]);
		expect(page).toBe(
			`<p class="tx-failures" aria-label="Failed Tool calls" data-short="2 Tool calls failed, 2 not recovered">2 Tool calls failed, none recovered: ${to(1, 'command failed')}.</p>`
		);
	});

	it('says all recovered where the Session worked past every failure', () => {
		const page = line([text('Working'), ...edit('a', missed, true), ...edit('b'), text('Done.')]);
		expect(page).toBe(
			`<p class="tx-failures" aria-label="Failed Tool calls" data-short="1 Tool call failed, all recovered">1 Tool call failed, all recovered: ${to(1, 'edit missed')}.</p>`
		);
		expect(page).not.toContain('not recovered');
	});

	it('leaves the line out where no Tool call failed', () => {
		expect(line([text('Working'), ...edit('a'), text('Done.')])).toBe('');
		expect(line([text('Hello')])).toBe('');
	});

	it('counts what a running Session holds so far: a failure with nothing after it is not recovered', () => {
		const page = line([text('Working'), ...edit('a', missed, true)]);
		expect(page).toContain('1 Tool call failed, none recovered');
	});
});
