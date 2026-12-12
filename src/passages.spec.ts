import { describe, expect, it } from 'vitest';
import { defined } from './fakes/defined.js';
import {
	callField,
	callText,
	foldText,
	loopText,
	sessionPassages,
	wordsText,
	type ToolCall
} from './passages.js';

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
const callsOf = (lines: string[], check = options.check) =>
	sessionPassages(lines, { env: {}, check }).calls;

describe('sessionPassages', () => {
	it('gives each Tool call its number, kind, target, whole input and result, in order, in the Passage of the words before it', () => {
		const long = 'y'.repeat(5000);
		const { calls, passages } = sessionPassages(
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
		expect(calls.map((m) => [m.n, m.passage, m.kind, m.tool, m.target])).toEqual([
			[1, 1, 'read', 'Read', 'src/marks.ts'],
			[2, 1, 'search', 'Grep', 'marks'],
			[3, 1, 'edit', 'Edit', 'src/x.ts'],
			[4, 1, 'write', 'Write', '/elsewhere/y.ts'],
			[5, 1, 'command', 'Bash', 'ls -la src'],
			[6, 1, 'subagent', 'Task', 'Find the ledger'],
			[7, 1, 'other', 'TodoWrite', ''],
			[8, 1, 'search', 'Glob', '**/*.ts']
		]);
		// the words whole, with the Tool calls made before the Coding agent next spoke
		expect(passages).toHaveLength(1);
		expect(passages[0]?.words).toBe('Reading the\nmarks module.');
		expect(passages[0]?.calls).toEqual(calls);
		// the result not cut to 2,000 characters, the input whole as JSON
		expect(calls[0]?.result).toBe(long);
		expect(calls[1]?.result).toBe('src/a.ts\nsrc/b.ts');
		expect(JSON.parse(calls[2]?.input ?? '')).toEqual({
			file_path: '/work/app/src/x.ts',
			old_string: 'a',
			new_string: 'b'
		});
		expect(calls[5]?.result).toBe('It is in src/ledger.ts');
		// a call nothing has answered yet
		expect(calls[3]?.result).toBe('');
	});

	it('starts a Passage at each of the words, and one with no words for Tool calls made before the Coding agent spoke in a resume', () => {
		const { passages } = sessionPassages(
			[
				init(),
				assistant([tool('a', 'Read', { file_path: 'a' })]),
				assistant([text('First.'), tool('b', 'Read', { file_path: 'b' })]),
				assistant([text('Second.')]),
				assistant([text('Third.'), tool('c', 'Bash', { command: 'ls' })]),
				init(),
				assistant([tool('d', 'Bash', { command: 'ls' })])
			],
			options
		);
		expect(passages.map((p) => [p.n, p.resume, p.words, p.calls.map((c) => c.n)])).toEqual([
			[1, 1, '', [1]],
			[2, 1, 'First.', [2]],
			[3, 1, 'Second.', []],
			[4, 1, 'Third.', [3]],
			// a resume never continues the Passage the process before it was in
			[5, 2, '', [4]]
		]);
	});

	it("calls a command that runs the repo's check or quick command a check, and no other", () => {
		const calls = callsOf(
			[
				assistant([tool('a', 'Bash', { command: 'npm run check 2>&1 | tail -40' })]),
				assistant([tool('b', 'Bash', { command: 'npm run typecheck' })]),
				// a test runner the repo's factory.json does not name is a command like any other
				assistant([tool('c', 'Bash', { command: 'npx vitest run src/x.spec.ts' })]),
				assistant([tool('d', 'Bash', { command: 'cd app && pytest' })]),
				assistant([tool('e', 'Bash', { command: 'git status' })])
			],
			['npm run check', 'npm run typecheck']
		);
		expect(calls.map((m) => m.kind)).toEqual(['check', 'check', 'command', 'command', 'command']);
		expect(
			callsOf([assistant([tool('a', 'Bash', { command: 'make lint' })])], ['make lint'])
		).toEqual([expect.objectContaining({ kind: 'check' })]);
	});

	it("marks a Tool call the Session's settings refused, as the closing result line lists it", () => {
		const calls = callsOf([
			assistant([tool('a', 'Bash', { command: 'npm test -- src/x.spec.ts' })]),
			user([
				result(
					'a',
					"Claude requested permissions to use Bash, but you haven't granted it yet.",
					true
				)
			]),
			assistant([tool('b', 'Bash', { command: 'npm test' })]),
			user([result('b', 'ok')]),
			JSON.stringify({
				type: 'result',
				permission_denials: [{ tool_name: 'Bash', tool_use_id: 'a', tool_input: {} }]
			})
		]);
		expect(calls.map((c) => [c.n, c.failed, c.refused])).toEqual([
			[1, true, true],
			[2, false, undefined]
		]);
		const [first] = calls;
		if (first === undefined) throw new Error('no Tool call');
		expect(callText(first, { session: 's-1', feature: null, ticket: null })).toContain(
			// its class, and whether the Session recovered from it: not, as it is in the last Passage
			'failed · not allowed · not recovered · refused'
		);
	});

	it('takes the error flag from the tool result', () => {
		const calls = callsOf([
			assistant([tool('a', 'Bash', { command: 'false' }), tool('b', 'Read', { file_path: 'x' })]),
			user([result('a', 'Exit code 1', true)]),
			user([result('b', 'ok')])
		]);
		expect(calls.map((m) => [m.n, m.failed, m.result])).toEqual([
			[1, true, 'Exit code 1'],
			[2, false, 'ok']
		]);
	});

	it('gives a result by its call id, else to the oldest call nothing has answered', () => {
		const calls = callsOf([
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
		expect(calls.map((m) => [m.target, m.result])).toEqual([
			['a', 'of a'],
			['b', 'of b'],
			['c', 'of c'],
			['sleep 99', '']
		]);
	});

	it('folds the thinking recorded before the words or a Tool call into them', () => {
		const { calls, passages } = sessionPassages(
			[
				assistant([thinking('Which file?'), thinking('The marks one.')]),
				assistant([tool('a', 'Read', { file_path: 'src/marks.ts' })]),
				assistant([thinking('All read.')]),
				assistant([text('Done.')]),
				assistant([thinking('   ')])
			],
			options
		);
		expect(calls.map((m) => m.thinking)).toEqual(['Which file?\n\nThe marks one.']);
		expect(passages.map((p) => p.thinking)).toEqual(['', 'All read.']);
	});

	it('gives duration and tokens only where the transcript records them, tokens once per message', () => {
		const usage = {
			input_tokens: 10,
			cache_read_input_tokens: 1000,
			cache_creation_input_tokens: 200,
			output_tokens: 42
		};
		const { calls, passages } = sessionPassages(
			[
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
			],
			options
		);
		expect(passages[0]?.tokens).toEqual({ input: 1210, output: 42 });
		// the words came first in message m1, so its tokens are theirs
		expect(calls.map((m) => [m.n, m.tokens, m.durationMs])).toEqual([
			[1, undefined, 31],
			[2, { input: 5, output: 7 }, 9000],
			[3, undefined, undefined]
		]);
		expect('durationMs' in (calls[2] ?? {})).toBe(false);
		expect('tokens' in (calls[2] ?? {})).toBe(false);
	});

	it('splits the Passages at each process start, keeping a resume that made no Passage', () => {
		const { resumes, passages } = sessionPassages(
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
		expect(passages.map((p) => [p.n, p.resume, p.calls.map((c) => c.resume)])).toEqual([
			[1, 1, [1]],
			[2, 3, []]
		]);
	});

	it('counts a transcript that starts with no process start as its first resume', () => {
		const { resumes, passages } = sessionPassages(
			[assistant([text('a')]), init(), assistant([text('b')])],
			options
		);
		expect(resumes).toEqual([{ n: 1 }, { n: 2 }]);
		expect(passages.map((p) => p.resume)).toEqual([1, 2]);
		expect(sessionPassages([], options)).toEqual({
			resumes: [],
			passages: [],
			calls: [],
			folds: [],
			loops: [],
			jumps: { failed: null, loop: null }
		});
	});

	it("leaves a subagent's own lines to the subagent Tool call that started them", () => {
		const calls = callsOf([
			assistant([tool('t', 'Task', { description: 'look', prompt: 'p' })]),
			JSON.stringify({
				type: 'assistant',
				parent_tool_use_id: 't',
				message: { content: [tool('inner', 'Read', { file_path: 'x' })] }
			}),
			user([result('t', 'answer')])
		]);
		expect(calls.map((m) => [m.kind, m.result])).toEqual([['subagent', 'answer']]);
		// its Moves are kept on that call, for the Session page to nest under it
		expect(calls[0]?.helper).toEqual([{ kind: 'tool', text: 'Read: x', helper: 't' }]);
	});

	it('skips a line that does not parse, and a kind it does not know', () => {
		const { calls, passages } = sessionPassages(
			[
				'{"type":"assistant","message":',
				'not json',
				'',
				JSON.stringify({ type: 'rate_limit_event' }),
				JSON.stringify({ type: 'user', message: { content: 'a prompt as a string' } }),
				user([result('nobody', 'a result for no call')]),
				assistant([{ type: 'image' }, text('  '), text('kept')]),
				JSON.stringify({ type: 'result', result: 'done' })
			],
			options
		);
		expect(calls).toEqual([]);
		expect(passages.map((p) => [p.n, p.words])).toEqual([[1, 'kept']]);
	});
});

describe('sessionPassages folds', () => {
	// a call and its answer, as two transcript lines
	const ran = (id: string, name: string, input: object, out = 'ok', isError = false) => [
		assistant([tool(id, name, input)]),
		user([result(id, out, isError)])
	];
	const read = (id: string) => ran(id, 'Read', { file_path: `src/${id}.ts` }, 'text');
	const foldsOf = (lines: string[]) => sessionPassages(lines, options).folds;
	const range = (lines: string[]) => foldsOf(lines).map((f) => [f.kind, f.first, f.last, f.count]);

	it('folds back-to-back Tool calls that only read into one run that counts its reads, searches and commands', () => {
		const lines = [
			assistant([text('Looking.')]),
			...ran('a', 'Read', { file_path: 'src/a.ts' }),
			...ran('b', 'Read', { file_path: 'src/b.ts' }),
			...ran('c', 'Grep', { pattern: 'marks' }),
			...ran('d', 'Glob', { pattern: '**/*.ts' }),
			...ran('e', 'Bash', { command: 'cat a.ts | head -5' }),
			...ran('f', 'Edit', { file_path: 'src/a.ts', old_string: 'a', new_string: 'b' }),
			...ran('g', 'Read', { file_path: 'src/g.ts' })
		];
		const folds = foldsOf(lines);
		expect(folds).toEqual([
			{ kind: 'reads', first: 1, last: 5, count: 5, files: 2, searches: 2, commands: 1 }
		]);
		expect(foldText(defined(folds[0], 'fold'), defined(callsOf(lines)[0], 'Tool call'))).toBe(
			'read 2 files, 2 searches, 1 command'
		);
	});

	it('counts the files and searches of a longer run, and names only what it holds', () => {
		const files = Array.from({ length: 14 }, (_, i) => read(`f${String(i)}`)).flat();
		const searches = ['x', 'y', 'z'].flatMap((p) => ran(p, 'Grep', { pattern: p }));
		const both = sessionPassages([...files, ...searches], options);
		expect(both.folds).toEqual([
			{ kind: 'reads', first: 1, last: 17, count: 17, files: 14, searches: 3, commands: 0 }
		]);
		const [fold] = both.folds;
		expect(foldText(defined(fold, 'fold'), defined(both.calls[0], 'Tool call'))).toBe(
			'read 14 files, 3 searches'
		);
		const only = sessionPassages(searches, options);
		expect(foldText(defined(only.folds[0], 'fold'), defined(only.calls[0], 'Tool call'))).toBe(
			'3 searches'
		);
	});

	it('folds only a run of two or more, so a lone read keeps its line', () => {
		expect(
			range([
				assistant([text('a')]),
				...read('a'),
				assistant([text('b')]),
				...read('b'),
				...ran('c', 'Edit', { file_path: 'x', old_string: 'a', new_string: 'b' })
			])
		).toEqual([]);
	});

	it('never folds an edit, a write, a check or a Tool call that failed, and each ends a run, as the Coding agent’s words do', () => {
		expect(
			range([
				...read('a'),
				...read('b'),
				...ran('edit', 'Edit', { file_path: 'x', old_string: 'a', new_string: 'b' }),
				...read('c'),
				...read('d'),
				...ran('w', 'Write', { file_path: 'y', content: 'z' }),
				...read('e'),
				...read('f'),
				...ran('check', 'Bash', { command: 'npm run check' }),
				...read('g'),
				...read('h'),
				...ran('x', 'Read', { file_path: 'src/x.ts' }, 'ENOENT', true),
				...read('i'),
				...read('j'),
				...ran('missing', 'Bash', { command: 'ls missing' }, 'No such file', true),
				...read('k'),
				...read('l'),
				assistant([text('Now I know.')]),
				...read('m'),
				...read('n')
			])
		).toEqual([
			['reads', 1, 2, 2],
			['reads', 4, 5, 2],
			['reads', 7, 8, 2],
			['reads', 10, 11, 2],
			['reads', 13, 14, 2],
			// the words start a Passage, and a fold never crosses one
			['reads', 16, 17, 2],
			['reads', 18, 19, 2]
		]);
	});

	it('folds a command that only prints, and no other', () => {
		const folds = (command: string) =>
			range([...read('a'), ...ran('b', 'Bash', { command })]).length === 1;
		for (const command of [
			'cat a.ts',
			'ls -la src',
			'grep -rn x src | head -20',
			"find . -name '*.ts'",
			'head -5 f && tail f',
			'wc -l f',
			'cd app && ls',
			'ls 2>&1',
			'ls missing 2>/dev/null',
			'LC_ALL=C /usr/bin/cat f',
			'git status',
			'git log --oneline -5'
		])
			expect(folds(command), command).toBe(true);
		for (const command of [
			'echo hi > out.txt',
			'ls > files.txt',
			'cat a >> b',
			'find . -name x -delete',
			'find . -exec rm {} ;',
			'find . -fprint0 list',
			'cat a & rm -rf b',
			'ls &rm x',
			'sed -i s/a/b/ f',
			'npm install',
			'rm x',
			'ls && rm x',
			'cat $(whoami)',
			'git commit -m x',
			'cd app',
			''
		])
			expect(folds(command), command).toBe(false);
	});

	it('folds the same command back to back with the same input and result, with a count', () => {
		const lines = [
			...ran('a', 'Bash', { command: 'npm install' }, 'up to date'),
			...ran('b', 'Bash', { command: 'npm install' }, 'up to date'),
			...ran('c', 'Bash', { command: 'npm install' }, 'up to date'),
			...ran('d', 'Bash', { command: 'make build' }, 'built'),
			...ran('e', 'Bash', { command: 'make build' }, 'built differently'),
			...ran('f', 'Bash', { command: 'make build' }, 'built differently')
		];
		const { folds, calls } = sessionPassages(lines, options);
		expect(folds).toEqual([
			{ kind: 'repeat', first: 1, last: 3, count: 3 },
			{ kind: 'repeat', first: 5, last: 6, count: 2 }
		]);
		expect(foldText(defined(folds[0], 'fold'), defined(calls[0], 'Tool call'))).toBe(
			'npm install · ran 3 times, same result'
		);
	});

	it('does not fold a command that came back with another result, another input, or after another Tool call', () => {
		expect(
			range([
				...ran('a', 'Bash', { command: 'make build' }, 'one'),
				...ran('b', 'Bash', { command: 'make build' }, 'two'),
				...ran('c', 'Bash', { command: 'make build', description: 'again' }, 'two'),
				...ran('d', 'Bash', { command: 'make test-data' }, 'two'),
				...ran('e', 'TodoWrite', { todos: [] }, 'two'),
				...ran('f', 'TodoWrite', { todos: [] }, 'two'),
				...ran('g', 'Bash', { command: 'make build' }, 'two'),
				...ran('h', 'Edit', { file_path: 'x', old_string: 'a', new_string: 'b' }, 'two'),
				...ran('i', 'Bash', { command: 'make build' }, 'two')
			])
		).toEqual([]);
	});

	it('never folds a repeated check, or a repeated command that failed', () => {
		expect(
			range([
				...ran('a', 'Bash', { command: 'npm run check' }, 'ok'),
				...ran('b', 'Bash', { command: 'npm run check' }, 'ok'),
				...ran('c', 'Bash', { command: 'make build' }, 'Exit 1', true),
				...ran('d', 'Bash', { command: 'make build' }, 'Exit 1', true)
			])
		).toEqual([]);
	});

	it('keeps a print command that repeats inside the run of reads it is in', () => {
		expect(
			range([
				...read('a'),
				...ran('b', 'Bash', { command: 'ls' }),
				...ran('c', 'Bash', { command: 'ls' })
			])
		).toEqual([['reads', 1, 3, 3]]);
	});

	it('ends a fold at a resume, so no fold holds Tool calls of two resumes', () => {
		expect(range([init(), ...read('a'), ...read('b'), init(), ...read('c'), ...read('d')])).toEqual(
			[
				['reads', 1, 2, 2],
				['reads', 3, 4, 2]
			]
		);
		expect(
			range([
				init(),
				...ran('a', 'Bash', { command: 'make' }),
				init(),
				...ran('b', 'Bash', { command: 'make' })
			])
		).toEqual([]);
	});

	it('gives no fold for a Session with nothing to fold', () => {
		expect(range([assistant([text('Hello.')]), ...read('a')])).toEqual([]);
	});
});

describe('sessionPassages loops and jumps', () => {
	const ran = (id: string, name: string, input: object, out = 'ok', isError = false) => [
		assistant([tool(id, name, input)]),
		user([result(id, out, isError)])
	];
	const edit = (id: string, before: string, after: string, file = 'src/a.ts', out = 'edited') =>
		ran(
			id,
			'Edit',
			{ file_path: file, old_string: before, new_string: after },
			out,
			out !== 'edited'
		);
	const loopsOf = (lines: string[]) =>
		sessionPassages(lines, options).loops.map((l) => [l.kind, ...l.calls]);
	const jumpsOf = (lines: string[]) => sessionPassages(lines, options).jumps;

	it('finds the same tool with the same input three times anywhere in the Session, not only back to back', () => {
		const lines = [
			...ran('a', 'Read', { file_path: 'src/a.ts' }),
			assistant([text('Hmm.')]),
			...ran('b', 'Grep', { pattern: 'x' }),
			...ran('c', 'Read', { file_path: 'src/a.ts' }),
			...ran('d', 'Read', { file_path: 'src/b.ts' }),
			init(),
			...ran('e', 'Read', { file_path: 'src/a.ts' }, 'other text')
		];
		expect(loopsOf(lines)).toEqual([['same-call', 1, 3, 5]]);
		const { loops, calls } = sessionPassages(lines, options);
		expect(loopText(defined(loops[0], 'loop'), defined(calls[0], 'Tool call'))).toBe(
			'Read src/a.ts · called 3 times with the same input'
		);
	});

	it('takes two calls with the same input, or one error repeated once, as no loop of the same call', () => {
		expect(
			loopsOf([
				...ran('a', 'Read', { file_path: 'src/a.ts' }),
				...ran('b', 'Read', { file_path: 'src/a.ts' }),
				...ran('c', 'Read', { file_path: 'src/a.ts', limit: 5 }),
				...ran('d', 'Read', { file_path: 'src/x.ts' }, 'ENOENT', true),
				...ran('e', 'Read', { file_path: 'src/x.ts' }, 'ENOENT', true),
				assistant([text('Same words.')]),
				assistant([text('Same words.')]),
				assistant([text('Same words.')])
			])
		).toEqual([]);
	});

	it('finds an edit that puts a file back as an earlier edit found it, and no edit that does not', () => {
		const lines = [
			...edit('a', 'let x = 1;', 'let x = 2;'),
			...edit('b', 'let y = 1;', 'let y = 2;'),
			// the same texts on another file undo nothing here
			...edit('c', 'let x = 2;', 'let x = 1;', 'src/other.ts'),
			// one that failed changed nothing
			...edit('d', 'let y = 2;', 'let y = 1;', 'src/a.ts', 'old_string not found'),
			...edit('e', 'let x = 2;', 'let x = 1;')
		];
		expect(loopsOf(lines)).toEqual([['edit-back', 1, 5]]);
		const { loops, calls } = sessionPassages(lines, options);
		expect(loopText(defined(loops[0], 'loop'), defined(calls[0], 'Tool call'))).toBe(
			'src/a.ts · edited back to what it was, 2 edits'
		);
	});

	it('finds an edit undone by one edit of a MultiEdit, back and forth', () => {
		expect(
			loopsOf([
				...edit('a', 'A', 'B'),
				...ran('b', 'MultiEdit', {
					file_path: 'src/a.ts',
					edits: [
						{ old_string: 'p', new_string: 'q' },
						{ old_string: 'B', new_string: 'A' }
					]
				}),
				...edit('c', 'A', 'B')
			])
		).toEqual([['edit-back', 1, 2, 3]]);
	});

	it('finds one command erroring with the same output twice, and needs two of the same error', () => {
		const lines = [
			...ran('a', 'Bash', { command: 'npm run build', description: 'Build' }, 'tsc: 1 error', true),
			...ran('b', 'Bash', { command: 'npm run build' }, 'tsc: 2 errors', true),
			...ran('c', 'Bash', { command: 'make' }, 'tsc: 1 error', true),
			...ran('d', 'Bash', { command: 'npm run build' }, 'tsc: 1 error', true),
			...ran('e', 'Bash', { command: 'make' }, 'tsc: 1 error')
		];
		expect(loopsOf(lines)).toEqual([['same-error', 1, 4]]);
		const { loops, calls } = sessionPassages(lines, options);
		expect(loopText(defined(loops[0], 'loop'), defined(calls[0], 'Tool call'))).toBe(
			'npm run build · failed 2 times with the same output'
		);
		expect(loopsOf(lines.slice(0, 2))).toEqual([]);
	});

	it('puts a Tool call in each loop it is in, and lists the loops in the order they start', () => {
		const check = (id: string) =>
			ran(id, 'Bash', { command: 'npm run check' }, 'FAIL x.spec.ts', true);
		expect(
			loopsOf([
				...edit('a', 'A', 'B'),
				...check('b'),
				...edit('c', 'B', 'A'),
				...check('d'),
				...check('e')
			])
		).toEqual([
			['edit-back', 1, 3],
			['same-call', 2, 4, 5],
			['same-error', 2, 4, 5]
		]);
	});

	it('jumps to the first Tool call that failed and to the first Tool call of the loop that starts earliest', () => {
		expect(
			jumpsOf([
				assistant([text('Starting.')]),
				...ran('a', 'Bash', { command: 'ls' }),
				...ran('b', 'Bash', { command: 'make' }, 'Exit 2', true),
				...ran('c', 'Bash', { command: 'ls' }),
				...ran('d', 'Bash', { command: 'make' }, 'Exit 2', true),
				...ran('e', 'Bash', { command: 'ls' })
			])
		).toEqual({ failed: 2, loop: 1 });
	});

	it('jumps past a failure the Session recovered from, to the first one it did not', () => {
		expect(
			jumpsOf([
				assistant([text('Building.')]),
				...ran('a', 'Bash', { command: 'make' }, 'Exit 2', true),
				assistant([text('Again.')]),
				...ran('b', 'Bash', { command: 'make' }),
				...ran('c', 'Bash', { command: 'lint' }, 'Exit 1', true),
				assistant([text('Done.')]),
				...ran('d', 'Bash', { command: 'ls' })
			]).failed
		).toBe(3);
		// every failure recovered: nothing to jump to
		expect(
			jumpsOf([
				...ran('a', 'Bash', { command: 'make' }, 'Exit 2', true),
				assistant([text('Again.')]),
				...ran('b', 'Bash', { command: 'make' })
			]).failed
		).toBeNull();
	});

	it('gives no jump where the Session has no error, or no loop', () => {
		expect(jumpsOf([...ran('a', 'Read', { file_path: 'a' }), ...edit('b', 'A', 'B')])).toEqual({
			failed: null,
			loop: null
		});
		expect(jumpsOf([...ran('a', 'Bash', { command: 'make' }, 'Exit 2', true)])).toEqual({
			failed: 1,
			loop: null
		});
	});
});

describe('sessionPassages gives an edit its diff', () => {
	const shown = (diff: ToolCall['diff']) =>
		diff?.map((d) => d.lines.map((l) => `${{ add: '+', remove: '-', same: ' ' }[l.op]}${l.text}`));

	it('gives an Edit the lines its old text lost and its new text gained, with the lines between kept as they stood', () => {
		const [call] = callsOf([
			assistant([
				tool('a', 'Edit', {
					file_path: '/work/app/src/x.ts',
					old_string: 'const a = 1;\nconst b = 2;\nconst c = 3;\n',
					new_string: 'const a = 1;\nconst b = 20;\nconst b2 = 21;\nconst c = 3;\n'
				})
			]),
			user([result('a', 'updated')])
		]);
		expect(shown(call?.diff)).toEqual([
			[' const a = 1;', '-const b = 2;', '+const b = 20;', '+const b2 = 21;', ' const c = 3;']
		]);
		expect(call?.diff?.[0]?.replaceAll).toBe(false);
	});

	it('shows an Edit that only adds, or only removes, and says when it changed every match', () => {
		const [added, removed] = callsOf([
			assistant([tool('a', 'Edit', { file_path: 'x', old_string: '', new_string: 'new\nlines' })]),
			assistant([
				tool('b', 'Edit', { file_path: 'x', old_string: 'gone', new_string: '', replace_all: true })
			])
		]);
		expect(shown(added?.diff)).toEqual([['+new', '+lines']]);
		expect(shown(removed?.diff)).toEqual([['-gone']]);
		expect(removed?.diff?.[0]?.replaceAll).toBe(true);
	});

	it('gives a MultiEdit one diff for each of its edits, in order', () => {
		const [call] = callsOf([
			assistant([
				tool('a', 'MultiEdit', {
					file_path: 'x',
					edits: [
						{ old_string: 'one', new_string: 'uno' },
						{ old_string: 'two', new_string: 'dos', replace_all: true },
						{ old_string: 'three', new_string: 'tres' }
					]
				})
			])
		]);
		expect(shown(call?.diff)).toEqual([
			['-one', '+uno'],
			['-two', '+dos'],
			['-three', '+tres']
		]);
		expect(call?.diff?.map((d) => d.replaceAll)).toEqual([false, true, false]);
	});

	it('leaves out an edit of a MultiEdit that has no text to compare, and the diff of one that has none', () => {
		const calls = callsOf([
			assistant([
				tool('a', 'MultiEdit', {
					file_path: 'x',
					edits: [{ old_string: 'one', new_string: 'uno' }, { old_string: 'two' }, 'three']
				})
			]),
			assistant([tool('b', 'MultiEdit', { file_path: 'x', edits: [] })]),
			assistant([tool('c', 'Edit', { file_path: 'x' })]),
			assistant([tool('d', 'NotebookEdit', { notebook_path: 'n.ipynb', new_source: 'x' })])
		]);
		expect(shown(calls[0]?.diff)).toEqual([['-one', '+uno']]);
		expect(calls[1]?.diff).toBeUndefined();
		expect(calls[2]?.diff).toBeUndefined();
		expect(calls[3]?.diff).toBeUndefined();
	});

	it('gives a Write its content as added lines, and no removed ones, as what was there is not recorded', () => {
		const [call, empty] = callsOf([
			assistant([tool('a', 'Write', { file_path: 'x.ts', content: 'line 1\n\nline 3\n' })]),
			assistant([tool('b', 'Write', { file_path: 'empty.ts', content: '' })])
		]);
		expect(shown(call?.diff)).toEqual([['+line 1', '+', '+line 3']]);
		expect(empty?.diff).toEqual([{ lines: [], replaceAll: false }]);
	});

	it('gives no diff to a Tool call that is not an edit or a write', () => {
		const calls = callsOf([
			assistant([text('Editing.')]),
			assistant([tool('a', 'Read', { file_path: 'x', old_string: 'a', new_string: 'b' })]),
			assistant([tool('b', 'Bash', { command: 'sed -i s/a/b/ x' })])
		]);
		expect(calls.map((m) => m.diff)).toEqual([undefined, undefined]);
	});

	it('hides a secret in an edit in its diff, as in its input', () => {
		const sessionKey = 'my-own-deploy-secret';
		const { calls } = sessionPassages(
			[
				assistant([
					tool('a', 'Edit', {
						file_path: 'x',
						old_string: `token = "${fake.github}"`,
						new_string: `token = "${sessionKey}"`
					}),
					tool('b', 'MultiEdit', {
						file_path: 'x',
						edits: [{ old_string: 'a', new_string: fake.aws }]
					}),
					tool('c', 'Write', { file_path: '.env', content: `KEY=${sessionKey}\n${fake.key}\n` })
				])
			],
			{ env: { DEPLOY_SECRET: sessionKey }, check: [] }
		);
		expect(shown(calls[0]?.diff)).toEqual([
			['-token = "[secret hidden: a GitHub token]"', '+token = "[secret hidden: $DEPLOY_SECRET]"']
		]);
		expect(shown(calls[1]?.diff)).toEqual([['-a', '+[secret hidden: an AWS access key id]']]);
		expect(shown(calls[2]?.diff)).toEqual([
			['+KEY=[secret hidden: $DEPLOY_SECRET]', '+[secret hidden: a private key]']
		]);
		const everything = JSON.stringify(calls);
		for (const secret of [fake.github, fake.aws, sessionKey, 'BEGIN OPENSSH'])
			expect(everything).not.toContain(secret);
	});
});

// made up, and put together here so no scanner takes them for real ones
const fake = {
	github: `ghp_${'a1B2'.repeat(9)}`,
	githubPat: `github_pat_${'11ABC_'.repeat(8)}`,
	server: `ghs_${'Zz09'.repeat(9)}`,
	anthropic: `sk-ant-api03-${'Q-w_'.repeat(10)}`,
	aws: `AKIA${'Q7'.repeat(8)}`,
	key: [
		'-----BEGIN OPENSSH PRIVATE KEY-----',
		'b3BlbnNzaC1rZXktdjEAAAAABG5vbmU=',
		'-----END OPENSSH PRIVATE KEY-----'
	].join('\n')
};

describe('sessionPassages hides secrets', () => {
	const hidden = (what: string) => `[secret hidden: ${what}]`;

	it('hides each known shape in a Tool call’s input, its result and its thinking, and in the Coding agent’s words, with a marker', () => {
		const shapes: [string, string][] = [
			[fake.github, 'a GitHub token'],
			[fake.githubPat, 'a GitHub token'],
			[fake.server, 'a GitHub token'],
			[fake.anthropic, 'an Anthropic key'],
			[fake.aws, 'an AWS access key id'],
			[fake.key, 'a private key']
		];
		for (const [secret, what] of shapes) {
			const found = sessionPassages(
				[
					assistant([
						thinking(`It printed ${secret} there.`),
						tool('a', 'Bash', { command: `echo ${secret}` })
					]),
					user([result('a', `token=${secret}\nok`)]),
					assistant([text(`Found ${secret}.`)])
				],
				options
			);
			const [call] = found.calls;
			expect(call?.thinking, what).toBe(`It printed ${hidden(what)} there.`);
			expect(callField(defined(call, 'Tool call'), 'command'), what).toBe(`echo ${hidden(what)}`);
			expect(call?.target, what).toBe(`echo ${hidden(what)}`);
			expect(call?.result, what).toBe(`token=${hidden(what)}\nok`);
			expect(found.passages[1]?.words, what).toBe(`Found ${hidden(what)}.`);
			expect(JSON.stringify(found), what).not.toContain(secret);
		}
	});

	it('hides a private key block that has no end line to the end of its text', () => {
		const [call] = callsOf([
			assistant([tool('a', 'Read', { file_path: 'id_rsa' })]),
			user([result('a', 'before\n-----BEGIN RSA PRIVATE KEY-----\nMIIEpAIBAAKCAQEA')])
		]);
		expect(call?.result).toBe(`before\n${hidden('a private key')}`);
	});

	it('hides the value of a secret-named variable wherever it appears, naming the variable', () => {
		const env = {
			MY_SERVICE_TOKEN: 'plain-value-1234',
			DB_PASSWORD: 'hunter22hunter',
			AZURE_DEVOPS_EXT_PAT: 'azdopat0987654321',
			api_key: 'lower-case-name',
			CLIENT_SECRET: 'cl"ient\\secret',
			// a known shape under a secret name is named by the variable
			GH_TOKEN: fake.github
		};
		const { calls } = sessionPassages(
			[
				assistant([
					thinking('The token is plain-value-1234.'),
					tool('a', 'Bash', {
						command: 'curl -u me:hunter22hunter -H "x: azdopat0987654321" lower-case-name'
					})
				]),
				user([result('a', `cl"ient\\secret ${fake.github} plain-value-1234`)])
			],
			{ env, check: [] }
		);
		const [call] = calls;
		expect(call?.thinking).toBe(`The token is ${hidden('$MY_SERVICE_TOKEN')}.`);
		expect(callField(defined(call, 'Tool call'), 'command')).toBe(
			`curl -u me:${hidden('$DB_PASSWORD')} -H "x: ${hidden('$AZURE_DEVOPS_EXT_PAT')}" ${hidden('$api_key')}`
		);
		expect(call?.result).toBe(
			`${hidden('$CLIENT_SECRET')} ${hidden('$GH_TOKEN')} ${hidden('$MY_SERVICE_TOKEN')}`
		);
	});

	it('leaves a short value, and a variable of another name, as they are', () => {
		const env = {
			TOKEN: 'short12',
			PATH: '/usr/local/bin:/usr/bin',
			CDPATH: '/work/app/src',
			HOME: '/home/someone',
			EMPTY_SECRET: '',
			UNSET_KEY: undefined
		};
		const said = 'short12 /usr/local/bin:/usr/bin /work/app/src/x.ts /home/someone';
		const { passages } = sessionPassages([assistant([text(said)])], { env, check: [] });
		expect(passages[0]?.words).toBe(said);
	});

	it('leaves the transcript lines it was given as they were', () => {
		const lines = [assistant([text(`A ${fake.github}`)])];
		const before = [...lines];
		expect(sessionPassages(lines, options).passages[0]?.words).toBe(
			`A ${hidden('a GitHub token')}`
		);
		expect(lines).toEqual(before);
	});
});

describe('callText and wordsText', () => {
	const about = { session: 'sess-1', feature: '261', ticket: '266' };

	it('gives a Tool call as text with its Session, Ticket, Feature and number, its secrets hidden as the page hides them', () => {
		const { calls, passages } = sessionPassages(
			[
				assistant([text('Building.')], {
					id: 'm1',
					usage: { input_tokens: 900, output_tokens: 12 }
				}),
				assistant(
					[
						thinking(`Run it with ${fake.anthropic}.`),
						tool('b', 'Bash', { command: 'npm run build', description: 'Build' })
					],
					{ id: 'm2', usage: { input_tokens: 1200, output_tokens: 34 } }
				),
				user([result('b', `tsc: 1 error\nKEY=plain-value-1234`, true)], {
					tool_use_result: { durationMs: 2400 }
				})
			],
			{ env: { SOME_KEY: 'plain-value-1234' }, check: [] }
		);
		const [command] = calls;
		expect(callText(defined(command, 'Tool call'), about)).toBe(
			[
				'Tool call 1 of Session sess-1, Ticket #266 of Feature #261',
				'command (Bash): npm run build',
				'failed · command failed · not recovered · 2.4s · 1.2k in, 34 out',
				'',
				'Thinking:',
				'Run it with [secret hidden: an Anthropic key].',
				'',
				'Command:',
				'$ npm run build',
				'',
				'Output:',
				'tsc: 1 error',
				'KEY=[secret hidden: $SOME_KEY]'
			].join('\n')
		);
		expect(wordsText(defined(passages[0], 'Passage'), about)).toBe(
			"Passage 1 of Session sess-1, Ticket #266 of Feature #261\nThe Coding agent's words\n900 in, 12 out\n\nBuilding."
		);
	});

	it('names the Feature alone for a Session over the whole Feature, and neither where the ledger has no line', () => {
		const [call] = callsOf([
			assistant([tool('a', 'Task', { description: 'Look', prompt: 'Where?' })])
		]);
		expect(callText(defined(call, 'Tool call'), { ...about, ticket: null })).toBe(
			'Tool call 1 of Session sess-1, Feature #261\nsubagent (Task): Look\ndone\n\nPrompt:\nWhere?\n\nAnswer:\nNothing came back.'
		);
		const other = defined(
			callsOf([assistant([tool('b', 'TodoWrite', { todos: [] })])])[0],
			'Tool call'
		);
		expect(callText(other, { session: 'sess-1', feature: null, ticket: null })).toBe(
			'Tool call 1 of Session sess-1\nTodoWrite\ndone\n\nInput:\n{\n  "todos": []\n}\n\nResult:\nNothing came back.'
		);
	});
});
