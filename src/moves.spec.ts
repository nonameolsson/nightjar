import { describe, expect, it } from 'vitest';
import { sessionMoves } from './moves.js';

const init = (cwd = '/work/app') => JSON.stringify({ type: 'system', subtype: 'init', cwd });
const assistant = (content: object[], message: object = {}) =>
	JSON.stringify({ type: 'assistant', message: { ...message, content } });
const user = (content: object[], over: object = {}) =>
	JSON.stringify({ type: 'user', message: { content }, ...over });
const text = (value: string) => ({ type: 'text', text: value });
const thinking = (value: string) => ({ type: 'thinking', thinking: value, signature: 'x' });
const tool = (id: string, name: string, input: object) => ({ type: 'tool_use', id, name, input });
const result = (id: string, content: unknown, isError = false) => ({
	type: 'tool_result',
	tool_use_id: id,
	content,
	...(isError ? { is_error: true } : {})
});

const options = { env: {}, check: ['npm run check', 'npm run typecheck'] };
const movesOf = (lines: string[], check = options.check) =>
	sessionMoves(lines, { env: {}, check }).moves;

describe('sessionMoves', () => {
	it('gives each Move its number, kind, target, whole input and result, in order', () => {
		const long = 'y'.repeat(5000);
		const { moves } = sessionMoves(
			[
				init(),
				assistant([text('Reading the\nmarks module.')]),
				assistant([tool('t1', 'Read', { file_path: '/work/app/src/marks.ts' })]),
				user([result('t1', long)]),
				assistant([
					tool('t2', 'Grep', { pattern: 'marks', path: 'src' }),
					tool('t3', 'Edit', {
						file_path: '/work/app/src/x.ts',
						old_string: 'a',
						new_string: 'b'
					})
				]),
				user([result('t2', [{ type: 'text', text: 'src/a.ts\nsrc/b.ts' }])]),
				user([result('t3', 'edited')]),
				assistant([tool('t4', 'Write', { file_path: '/elsewhere/y.ts', content: 'z' })]),
				assistant([tool('t5', 'Bash', { command: 'ls -la\nsrc' })]),
				assistant([tool('t6', 'Task', { description: 'Find the ledger', prompt: 'Look' })]),
				user([result('t6', [{ type: 'text', text: 'It is in src/ledger.ts' }])]),
				assistant([tool('t7', 'TodoWrite', { todos: [] })]),
				assistant([tool('t8', 'Glob', { pattern: '**/*.ts' })])
			],
			options
		);
		expect(moves.map((m) => [m.n, m.kind, m.tool, m.target])).toEqual([
			[1, 'words', '', 'Reading the'],
			[2, 'read', 'Read', 'src/marks.ts'],
			[3, 'search', 'Grep', 'marks'],
			[4, 'edit', 'Edit', 'src/x.ts'],
			[5, 'write', 'Write', '/elsewhere/y.ts'],
			[6, 'command', 'Bash', 'ls -la src'],
			[7, 'subagent', 'Task', 'Find the ledger'],
			[8, 'other', 'TodoWrite', ''],
			[9, 'search', 'Glob', '**/*.ts']
		]);
		// the words whole, the result not cut to 2,000 characters, the input whole as JSON
		expect(moves[0]?.input).toBe('Reading the\nmarks module.');
		expect(moves[1]?.result).toBe(long);
		expect(moves[2]?.result).toBe('src/a.ts\nsrc/b.ts');
		expect(JSON.parse(moves[3]?.input ?? '')).toEqual({
			file_path: '/work/app/src/x.ts',
			old_string: 'a',
			new_string: 'b'
		});
		expect(moves[6]?.result).toBe('It is in src/ledger.ts');
		// a call nothing has answered yet
		expect(moves[4]?.result).toBe('');
	});

	it("calls a command that runs the repo's check or quick command, or a test run, a check", () => {
		const moves = movesOf([
			assistant([tool('a', 'Bash', { command: 'npm run check 2>&1 | tail -40' })]),
			assistant([tool('b', 'Bash', { command: 'npm run typecheck' })]),
			assistant([tool('c', 'Bash', { command: 'npx vitest run src/x.spec.ts' })]),
			assistant([tool('d', 'Bash', { command: 'cd app && npm test' })]),
			assistant([tool('e', 'Bash', { command: 'git status' })]),
			assistant([tool('f', 'Bash', { command: 'cat latest.txt' })])
		]);
		expect(moves.map((m) => m.kind)).toEqual([
			'check',
			'check',
			'check',
			'check',
			'command',
			'command'
		]);
		expect(
			movesOf([assistant([tool('a', 'Bash', { command: 'make lint' })])], ['make lint'])
		).toEqual([expect.objectContaining({ kind: 'check' })]);
	});

	it('takes the error flag from the tool result', () => {
		const moves = movesOf([
			assistant([tool('a', 'Bash', { command: 'false' }), tool('b', 'Read', { file_path: 'x' })]),
			user([result('a', 'Exit code 1', true)]),
			user([result('b', 'ok')])
		]);
		expect(moves.map((m) => [m.n, m.errored, m.result])).toEqual([
			[1, true, 'Exit code 1'],
			[2, false, 'ok']
		]);
	});

	it('gives a result by its call id, else to the oldest call nothing has answered', () => {
		const moves = movesOf([
			assistant([tool('a', 'Read', { file_path: 'a' }), tool('b', 'Read', { file_path: 'b' })]),
			user([result('b', 'of b')]),
			assistant([{ type: 'tool_use', name: 'Read', input: { file_path: 'c' } }]),
			user([{ type: 'tool_result', content: 'of a' }]),
			user([result('t', 'of c')]),
			// a call the process left open when it ended, which the next one cannot answer
			assistant([{ type: 'tool_use', name: 'Bash', input: { command: 'sleep 99' } }]),
			init(),
			user([result('t', 'of nothing')])
		]);
		expect(moves.map((m) => [m.target, m.result])).toEqual([
			['a', 'of a'],
			['b', 'of b'],
			['c', 'of c'],
			['sleep 99', '']
		]);
	});

	it('folds the thinking recorded before a Move into that Move', () => {
		const moves = movesOf([
			assistant([thinking('Which file?'), thinking('The marks one.')]),
			assistant([tool('a', 'Read', { file_path: 'src/marks.ts' })]),
			assistant([text('Done.')]),
			assistant([thinking('   ')])
		]);
		expect(moves.map((m) => m.thinking)).toEqual(['Which file?\n\nThe marks one.', '']);
	});

	it('gives duration and tokens only where the transcript records them, tokens once per message', () => {
		const usage = {
			input_tokens: 10,
			cache_read_input_tokens: 1000,
			cache_creation_input_tokens: 200,
			output_tokens: 42
		};
		const moves = movesOf([
			// one message whose blocks come on lines of their own, each repeating its usage
			assistant([text('Looking.')], { id: 'm1', usage }),
			assistant([tool('a', 'Grep', { pattern: 'x' })], { id: 'm1', usage }),
			user([result('a', 'none')], { tool_use_result: { durationMs: 31, numFiles: 0 } }),
			assistant([tool('b', 'Task', { description: 'look', prompt: 'p' })], {
				id: 'm2',
				usage: { input_tokens: 5, output_tokens: 7 }
			}),
			user([result('b', 'found')], { tool_use_result: { totalDurationMs: 9000 } }),
			// a line with no usage and a result that says no time
			assistant([tool('c', 'Bash', { command: 'ls' })]),
			user([result('c', 'a b')], { tool_use_result: { stdout: 'a b', stderr: '' } })
		]);
		expect(moves.map((m) => [m.n, m.tokens, m.durationMs])).toEqual([
			[1, { input: 1210, output: 42 }, undefined],
			[2, undefined, 31],
			[3, { input: 5, output: 7 }, 9000],
			[4, undefined, undefined]
		]);
		expect('durationMs' in (moves[3] ?? {})).toBe(false);
		expect('tokens' in (moves[3] ?? {})).toBe(false);
	});

	it('splits the Moves at each process start, keeping a resume that made no Move', () => {
		const { resumes, moves } = sessionMoves(
			[
				init(),
				assistant([text('Building.')]),
				assistant([tool('a', 'Edit', { file_path: 'x' })]),
				init(),
				init(),
				assistant([text('Fixing the check.')])
			],
			options
		);
		expect(resumes).toEqual([{ n: 1 }, { n: 2 }, { n: 3 }]);
		expect(moves.map((m) => [m.n, m.resume])).toEqual([
			[1, 1],
			[2, 1],
			[3, 3]
		]);
	});

	it('counts a transcript that starts with no process start as its first resume', () => {
		const { resumes, moves } = sessionMoves(
			[assistant([text('a')]), init(), assistant([text('b')])],
			options
		);
		expect(resumes).toEqual([{ n: 1 }, { n: 2 }]);
		expect(moves.map((m) => m.resume)).toEqual([1, 2]);
		expect(sessionMoves([], options)).toEqual({ resumes: [], moves: [] });
	});

	it("leaves a subagent's own lines to the subagent Move that started them", () => {
		const moves = movesOf([
			assistant([tool('t', 'Task', { description: 'look', prompt: 'p' })]),
			JSON.stringify({
				type: 'assistant',
				parent_tool_use_id: 't',
				message: { content: [tool('inner', 'Read', { file_path: 'x' })] }
			}),
			user([result('t', 'answer')])
		]);
		expect(moves.map((m) => [m.kind, m.result])).toEqual([['subagent', 'answer']]);
	});

	it('skips a line that does not parse, and a kind it does not know', () => {
		const moves = movesOf([
			'{"type":"assistant","message":',
			'not json',
			'',
			JSON.stringify({ type: 'rate_limit_event' }),
			JSON.stringify({ type: 'user', message: { content: 'a prompt as a string' } }),
			user([result('nobody', 'a result for no call')]),
			assistant([{ type: 'image' }, text('  '), text('kept')]),
			JSON.stringify({ type: 'result', result: 'done' })
		]);
		expect(moves.map((m) => [m.n, m.kind, m.input])).toEqual([[1, 'words', 'kept']]);
	});
});
