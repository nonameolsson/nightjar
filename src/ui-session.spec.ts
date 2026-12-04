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

		it('draws a run of reads as one closed line that opens in place to the Moves in it', () => {
			const page = drawn([
				...call('a', 'Read', { file_path: 'src/a.ts' }),
				...call('b', 'Read', { file_path: 'src/b.ts' }),
				...call('c', 'Grep', { pattern: 'x' }),
				...edit('d'),
				...call('e', 'Read', { file_path: 'src/e.ts' })
			]);
			expect(page).toContain(
				'<li class="mv-fold" data-fold="reads"><details data-key="fold-1"><summary><span class="mv-n">1–3</span><span class="mv-kind">reads</span><span class="mv-target">read 2 files, 1 search</span></summary>'
			);
			const fold = foldOf(page, 1);
			// closed, with its three Moves inside, each on its own line with its own link
			expect(page).not.toContain('<details data-key="fold-1" open');
			expect(fold.match(/<li id="move-\d+"/g)).toEqual([
				'<li id="move-1"',
				'<li id="move-2"',
				'<li id="move-3"'
			]);
			expect(fold).toContain('<ol class="mv-fold-list" aria-label="Moves 1 to 3">');
			expect(lineOf(page, 2)).toContain(
				'<a href="#move-2" data-move="2" aria-controls="move-pane">'
			);
			// the edit and the read after it stay on lines of their own, outside any fold
			expect(fold).not.toContain('move-4');
			expect(page.match(/<details data-key="fold-/g)).toHaveLength(1);
			expect(page).toContain('<li id="move-4" class="mv" data-kind="edit">');
			expect(page).toContain('<li id="move-5" class="mv" data-kind="read">');
			// every Move in a fold has its detail in the pane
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
				'<li class="mv-fold" data-fold="repeat" data-loop="1"><details data-key="fold-1"><summary><span class="mv-n">1–3</span><span class="mv-kind">repeat</span><span class="mv-target" title="npm install &#60;x&#62;">npm install &#60;x&#62; · ran 3 times, same result</span><span class="mv-loop">loop 1</span></summary>'
			);
			expect(foldOf(page, 1).match(/<li id="move-\d+"/g)).toHaveLength(3);
		});

		it('keeps one fold in each resume, and its Moves in that resume’s list', () => {
			const init = JSON.stringify({ type: 'system', subtype: 'init' });
			const page = drawn([
				init,
				...call('a', 'Read', { file_path: 'a' }),
				...call('b', 'Read', { file_path: 'b' }),
				init,
				...call('c', 'Read', { file_path: 'c' }),
				...call('d', 'Read', { file_path: 'd' })
			]);
			expect(page.match(/<ol class="mv-list" /g)).toHaveLength(2);
			expect(page).toContain('<details data-key="fold-1">');
			expect(page).toContain('<details data-key="fold-3">');
			expect(page.split('<ol class="mv-list" aria-labelledby="resume-2">')[0]).not.toContain(
				'move-3'
			);
		});

		it('draws no fold where nothing folds', () => {
			const page = drawn([
				...call('a', 'Read', { file_path: 'a' }),
				...edit('b'),
				...call('c', 'Read', { file_path: 'c' })
			]);
			expect(page).not.toContain('mv-fold');
			expect(page).not.toContain('<details data-key="fold-');
		});

		it('opens the fold a Move is in when its address or the arrows select it, and walks the folds as lines', () => {
			expect(MOVES_SCRIPT).toContain("link.closest('.mv-fold > details')");
			expect(MOVES_SCRIPT).toContain('if (how.open && fold) fold.open = true;');
			// the address on load and a change of it open the fold; a click and the default selection do not
			expect(MOVES_SCRIPT).toContain(
				'{ scroll: first !== null, open: first !== null, person: first !== null }'
			);
			expect(MOVES_SCRIPT).toContain('{ scroll: true, open: true, person: true }');
			// the arrows pass over a Move in a closed fold, and stop at the fold's own line
			expect(MOVES_SCRIPT).toContain('.mv-list a[data-move], .mv-fold summary');
			expect(MOVES_SCRIPT).toContain("closest('details:not([open]) > ol')");
		});
	});

	describe('loops and jumps', () => {
		const call = (id: string, name: string, input: object, out = 'ok', isError = false) => [
			assistant([tool(id, name, input)]),
			user([{ ...result(id, out), ...(isError ? { is_error: true } : {}) }])
		];
		const barOf = (page: string) =>
			(page.split('<nav class="mv-bar" aria-label="Errors and loops">')[1] ?? '').split(
				'</nav>'
			)[0] ?? '';

		it('says in the bar that a Session has no error and no loop', () => {
			const page = drawn([...call('a', 'Read', { file_path: 'a' })]);
			expect(barOf(page)).toBe(
				'<p class="mv-jumps"><span class="mv-none">No Move errored.</span> <span class="mv-none">No loop.</span></p>'
			);
			expect(page).not.toContain('data-loop');
			expect(page).not.toContain('mv-loop');
		});

		it('offers a jump to the first error and to the first loop, and lists each loop with its Moves', () => {
			const page = drawn([
				assistant([{ type: 'text', text: 'Starting.' }]),
				...call('a', 'Bash', { command: 'npm test' }, 'FAIL <x>', true),
				...call('b', 'Edit', { file_path: 'x.ts', old_string: 'a', new_string: 'b' }),
				...call('c', 'Bash', { command: 'npm test' }, 'FAIL <x>', true),
				...call('d', 'Bash', { command: 'npm test' }, 'FAIL <x>', true)
			]);
			const bar = barOf(page);
			// the bar comes above the timeline's lines
			expect(page.indexOf('class="mv-bar"')).toBeLessThan(page.indexOf('<li id="move-1"'));
			expect(bar).toContain(
				'<p class="mv-jumps"><a href="#move-2" data-jump="2">First error <small>Move 2</small></a> <a href="#move-2" data-jump="2">First loop <small>Move 2</small></a></p>'
			);
			expect(bar).toContain(
				'<li data-loop="1"><span class="mv-loop">loop 1</span> <span class="mv-loop-text">Bash npm test · called 3 times with the same input</span> <span class="mv-loop-moves">Moves <a href="#move-2" data-jump="2">2</a>, <a href="#move-4" data-jump="4">4</a>, <a href="#move-5" data-jump="5">5</a></span></li>'
			);
			expect(bar).toContain(
				'<li data-loop="2"><span class="mv-loop">loop 2</span> <span class="mv-loop-text">npm test · failed 3 times with the same output</span>'
			);
			// each Move of a loop is marked on its line, in words, and one in two loops names both
			expect(page).toContain(
				'<li id="move-2" class="mv" data-kind="check" data-errored="true" data-loop="1 2">'
			);
			expect(lineOf(page, 2)).toContain('<span class="mv-loop">loops 1, 2</span>');
			expect(lineOf(page, 3)).not.toContain('mv-loop');
			// the pane says which loops the Move is in
			expect(detailOf(page, 4)).toContain(
				'<ul class="mv-in-loops" aria-label="Loops this Move is in"><li><span class="mv-loop">loop 1</span> Bash npm test · called 3 times with the same input</li><li><span class="mv-loop">loop 2</span> npm test · failed 3 times with the same output</li></ul>'
			);
			expect(detailOf(page, 3)).not.toContain('mv-in-loops');
		});

		it('names the first Moves of a long loop in the bar, and counts the rest', () => {
			const page = drawn(
				Array.from({ length: 10 }, (_, i) => [
					...call(`r${String(i)}`, 'Read', { file_path: 'a.ts' }),
					assistant([{ type: 'text', text: `Again ${String(i)}.` }])
				]).flat()
			);
			expect(barOf(page)).toContain('<a href="#move-15" data-jump="15">15</a> and 2 more</span>');
		});

		it('marks a fold that holds a Move of a loop, closed or open', () => {
			const page = drawn([
				...call('a', 'Read', { file_path: 'a.ts' }),
				...call('b', 'Read', { file_path: 'b.ts' }),
				...call('c', 'Read', { file_path: 'a.ts' }),
				...call('d', 'Edit', { file_path: 'x.ts', old_string: 'a', new_string: 'b' }),
				...call('e', 'Read', { file_path: 'a.ts' })
			]);
			expect(page).toContain(
				'<li class="mv-fold" data-fold="reads" data-loop="1"><details data-key="fold-1"><summary><span class="mv-n">1–3</span><span class="mv-kind">reads</span><span class="mv-target">read 3 files</span><span class="mv-loop">loop 1</span></summary>'
			);
			expect(lineOf(page, 3)).toContain('<span class="mv-loop">loop 1</span>');
			expect(lineOf(page, 2)).not.toContain('mv-loop');
		});

		it('selects a jump’s Move, opening the fold that holds it', () => {
			expect(MOVES_SCRIPT).toContain("e.target.closest('a[data-jump]')");
			expect(MOVES_SCRIPT).toContain(
				'select(jump.dataset.jump, { address: true, scroll: true, open: true, focus: true, person: true });'
			);
		});
	});

	it('runs as a script of its own in the browser', () => {
		expect(() => new Script(MOVES_SCRIPT)).not.toThrow();
		// in a block, so its names stay out of the scope the page's scripts share
		expect(MOVES_SCRIPT.trimStart().startsWith('{')).toBe(true);
		expect(MOVES_SCRIPT.trimEnd().endsWith('}')).toBe(true);
	});

	it('listens where a running Session’s push leaves it, and tells a person’s selection from the page’s', () => {
		// on `#panels`, which a push keeps, finding the Moves anew each time
		expect(MOVES_SCRIPT).toContain("const panels = document.getElementById('panels');");
		expect(MOVES_SCRIPT).toContain(
			"const links = () => Array.from(panels.querySelectorAll('.mv-list a[data-move]'));"
		);
		// the follow script names the Move to select once it has drawn the Moves again
		expect(MOVES_SCRIPT).toContain(
			"panels.addEventListener('moves-drawn', (e) => select(e.detail, {}));"
		);
		// a click, a key, a jump or the address is the person's choice, and stops following
		expect(MOVES_SCRIPT).toContain(
			"if (how.person) panels.dispatchEvent(new CustomEvent('move-chosen'));"
		);
		expect(MOVES_SCRIPT).toContain(
			'select(a.dataset.move, { address: true, pane: e.detail === 0 || stacked.matches, person: true });'
		);
		expect(MOVES_SCRIPT).toContain(
			'select(to.dataset.move, { address: true, focus: true, scroll: true, person: true });'
		);
	});
});
