import { describe, expect, it } from 'vitest';
import { renderSession } from './session-render.js';

const assistant = (...content: object[]) =>
	JSON.stringify({ type: 'assistant', message: { content } });
const user = (...content: object[]) => JSON.stringify({ type: 'user', message: { content } });
const text = (value: string) => ({ type: 'text', text: value });
const tool = (name: string, input: object) => ({ type: 'tool_use', id: 't1', name, input });
const result = (content: unknown) => ({ type: 'tool_result', tool_use_id: 't1', content });

const transcript = [
	JSON.stringify({ type: 'system', subtype: 'init' }),
	assistant(text('Reading the\nmarks module.')),
	assistant(tool('Read', { file_path: 'src/marks.ts' })),
	user(result('export const marks = 1')),
	assistant(tool('Bash', { command: 'npm test' }), tool('Edit', { file_path: 'src/x.ts' })),
	user(result([{ type: 'text', text: 'ok\n3 passed' }])),
	JSON.stringify({ type: 'result', result: 'done' })
];

describe('renderSession', () => {
	it('summary shows the text and one line per Tool call, with its main argument', () => {
		expect(renderSession(transcript)).toEqual([
			{ kind: 'text', text: 'Reading the marks module.' },
			{ kind: 'tool', text: 'Read: src/marks.ts' },
			{ kind: 'tool', text: 'Bash: npm test' },
			{ kind: 'tool', text: 'Edit: src/x.ts' }
		]);
	});

	it('names a tool by its search pattern or url, and by itself when it has no main argument', () => {
		const lines = renderSession([
			assistant(
				tool('Grep', { pattern: 'marks', path: 'src' }),
				tool('WebFetch', { url: 'https://example.com/a' }),
				tool('TodoWrite', { todos: [] })
			)
		]);
		expect(lines.map((l) => l.text)).toEqual([
			'Grep: marks',
			'WebFetch: https://example.com/a',
			'TodoWrite'
		]);
	});

	it('cuts a Tool call to one line', () => {
		const command = `cat <<EOF\n${'x'.repeat(500)}\nEOF`;
		const [line] = renderSession([assistant(tool('Bash', { command }))]);
		expect(line?.text).not.toContain('\n');
		expect(Array.from(line?.text ?? '')).toHaveLength(200);
		expect(line?.text.startsWith('Bash: cat <<EOF xxx')).toBe(true);
		expect(line?.text.endsWith('…')).toBe(true);
	});

	it('full mode adds each tool result, in order, and cuts a long one', () => {
		const long = user(result('y'.repeat(5000)));
		const lines = renderSession([...transcript, long], 'full');
		expect(lines.map((l) => [l.kind, l.text.slice(0, 20)])).toEqual([
			['text', 'Reading the marks mo'],
			['tool', 'Read: src/marks.ts'],
			['result', 'export const marks ='],
			['tool', 'Bash: npm test'],
			['tool', 'Edit: src/x.ts'],
			['result', 'ok\n3 passed'],
			['result', 'yyyyyyyyyyyyyyyyyyyy']
		]);
		const last = lines.at(-1)?.text ?? '';
		expect(Array.from(last).length).toBeLessThanOrEqual(2000);
		expect(last.endsWith('…')).toBe(true);
	});

	it("marks a tool call the result line's permission_denials lists as refused, and no other", () => {
		const lines = [
			assistant(
				{
					type: 'tool_use',
					id: 'a',
					name: 'Bash',
					input: { command: 'npm test -- src/a.spec.ts' }
				},
				{ type: 'tool_use', id: 'b', name: 'Read', input: { file_path: 'src/a.ts' } }
			),
			JSON.stringify({
				type: 'result',
				permission_denials: [
					{ tool_name: 'Bash', tool_use_id: 'a', tool_input: { command: 'npm test' } },
					'not a denial'
				]
			})
		];
		expect(renderSession(lines)).toEqual([
			{ kind: 'tool', text: 'Bash: npm test -- src/a.spec.ts', refused: true },
			{ kind: 'tool', text: 'Read: src/a.ts' }
		]);
	});

	it('marks nothing in a transcript with no result line, as a running Session has', () => {
		const running = [
			assistant({ type: 'tool_use', id: 'a', name: 'Bash', input: { command: 'npm test' } })
		];
		expect(renderSession(running)).toEqual([{ kind: 'tool', text: 'Bash: npm test' }]);
	});

	it('marks a result the tool reported as an error, and only that one', () => {
		const lines = renderSession(
			[
				user({ ...result('exit code 1\n1 failed'), is_error: true }),
				user({ ...result('3 passed'), is_error: false }),
				user(result('ok')),
				// an empty result is skipped, but an empty failure still says the call failed
				user({ ...result(''), is_error: false }),
				user({ ...result(''), is_error: true })
			],
			'full'
		);
		expect(lines).toEqual([
			{ kind: 'result', text: 'exit code 1\n1 failed', failed: true },
			{ kind: 'result', text: '3 passed' },
			{ kind: 'result', text: 'ok' },
			{ kind: 'result', text: '', failed: true }
		]);
	});

	describe("a Helper's Moves", () => {
		const agent = { type: 'tool_use', id: 'a1', name: 'Agent', input: { description: 'read log' } };
		const by = (parent: string, type: 'assistant' | 'user', ...content: object[]) =>
			JSON.stringify({ type, parent_tool_use_id: parent, message: { content } });
		const withHelper = [
			assistant(text('Handing the log off.'), agent),
			by('a1', 'assistant', text('Reading the log'), {
				type: 'tool_use',
				id: 'h1',
				name: 'Read',
				input: { file_path: 'check.log' }
			}),
			by('a1', 'user', { type: 'tool_result', tool_use_id: 'h1', content: 'FAIL x' }),
			user({ type: 'tool_result', tool_use_id: 'a1', content: 'x fails' })
		];

		it('marks each line a Helper wrote with the Agent call that started it, in summary mode', () => {
			expect(renderSession(withHelper)).toEqual([
				{ kind: 'text', text: 'Handing the log off.' },
				{ kind: 'tool', text: 'Agent: read log', id: 'a1' },
				{ kind: 'text', text: 'Reading the log', helper: 'a1' },
				{ kind: 'tool', text: 'Read: check.log', helper: 'a1' }
			]);
		});

		it("adds the Helper's results, nested the same way, in full mode", () => {
			expect(renderSession(withHelper, 'full')).toEqual([
				{ kind: 'text', text: 'Handing the log off.' },
				{ kind: 'tool', text: 'Agent: read log', id: 'a1' },
				{ kind: 'text', text: 'Reading the log', helper: 'a1' },
				{ kind: 'tool', text: 'Read: check.log', helper: 'a1' },
				{ kind: 'result', text: 'FAIL x', helper: 'a1' },
				{ kind: 'result', text: 'x fails' }
			]);
		});

		it('renders a Helper line whose parent names no call, unnested', () => {
			expect(renderSession([by('gone', 'assistant', text('Lost'))])).toEqual([
				{ kind: 'text', text: 'Lost' }
			]);
		});

		it('renders an Agent call no Helper line names exactly as any other call', () => {
			expect(renderSession([assistant(agent)])).toEqual([
				{ kind: 'tool', text: 'Agent: read log' }
			]);
		});
	});

	it('skips a line that does not parse, and a kind it does not know', () => {
		const lines = [
			'{"type":"assistant","message":',
			'not json',
			'',
			JSON.stringify({ type: 'rate_limit_event' }),
			JSON.stringify({ type: 'user', message: { content: 'a prompt as a string' } }),
			assistant({ type: 'thinking', thinking: 'hm' }, { type: 'image' }, text('kept'))
		];
		expect(renderSession(lines, 'full')).toEqual([{ kind: 'text', text: 'kept' }]);
	});
});
