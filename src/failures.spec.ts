import { describe, expect, it } from 'vitest';
import { FAILURE_WORDS, sessionFailures, type FailureClass } from './failures.js';
import { sessionPassages } from './passages.js';

const assistant = (content: object[]) =>
	JSON.stringify({ type: 'assistant', message: { content } });
const user = (content: object[]) => JSON.stringify({ type: 'user', message: { content } });
const text = (value: string) => ({ type: 'text', text: value });
const tool = (id: string, name: string, input: object) => ({ type: 'tool_use', id, name, input });
const result = (id: string, content: string, isError: boolean) => ({
	type: 'tool_result',
	tool_use_id: id,
	content,
	...(isError ? { is_error: true } : {})
});

// The result text of each kind of failure, as Claude Code and the tools it runs write it, with placeholder names and paths.
const FIXTURES = {
	// a spec that opens a port, run in the sandbox
	portRefused: [
		'Exit code 1',
		' FAIL  src/ui.spec.ts > nightjar ui page > serves the page',
		'Error: listen EPERM: operation not permitted 127.0.0.1:4000',
		'    at Server.setupListenHandle [as _listen2] (node:net:1917:21)',
		' Test Files  1 failed | 41 passed (42)'
	].join('\n'),
	// an install that reaches for the network
	networkRefused: [
		'Exit code 1',
		'npm error code ENOTFOUND',
		'npm error syscall getaddrinfo',
		'npm error errno ENOTFOUND',
		'npm error network request to https://registry.npmjs.org/left-pad failed, reason: getaddrinfo ENOTFOUND registry.npmjs.org'
	].join('\n'),
	// a client that dials a server the sandbox keeps it from
	connectionRefused: 'Exit code 1\nError: connect ECONNREFUSED 127.0.0.1:5432',
	// a write outside the worktree
	outsideWorktree: 'Exit code 1\ntouch: /home/someone/.npmrc: Operation not permitted',
	// a command Claude Code's permissions do not allow: not in `allowedCommands`, with a pipe, `;` or `&&`, or writing to a file
	notGranted: "Claude requested permissions to use Bash, but you haven't granted it yet.",
	denied: 'Permission to use Bash with command npx vitest run src/x.spec.ts has been denied.',
	dontAsk:
		"Permission to use Bash has been denied because Claude Code is running in don't ask mode. IMPORTANT: You *may* attempt to accomplish this action using other tools that might naturally be used to accomplish this goal, e.g. using head instead of cat.",
	// an Edit whose old text is not in the file, or is in it more than once
	editNotFound:
		'<tool_use_error>String to replace not found in file.\nString: const a = 1;</tool_use_error>',
	editNotUnique:
		'<tool_use_error>Found 3 matches of the string to replace, but replace_all is false. To replace all occurrences, set replace_all to true. To replace only one occurrence, please provide more context to uniquely identify the instance.\nString: return null;</tool_use_error>',
	// a missing file, to the Read tool and to a command
	readMissing: '<tool_use_error>File does not exist.</tool_use_error>',
	catMissing: 'Exit code 1\ncat: src/missing.ts: No such file or directory',
	lsMissing: "Exit code 2\nls: cannot access 'docs/guide': No such file or directory",
	// the repo's check, red
	checkRed: [
		'Exit code 2',
		'',
		'> app@1.0.0 check',
		'> npm run typecheck && npm test',
		'',
		"src/x.ts(3,7): error TS2322: Type 'string' is not assignable to type 'number'."
	].join('\n'),
	// any other command, failing
	testRed: [
		'Exit code 1',
		' FAIL  src/x.spec.ts > adds two numbers',
		'AssertionError: expected 3 to be 4 // Object.is equality',
		" ❯ src/x.spec.ts:5:17 (also: ENOENT in a fixture's name is no missing file)",
		' Test Files  1 failed (1)'
	].join('\n'),
	// a tool's own refusal that is none of the above
	notReadYet:
		'<tool_use_error>File has not been read yet. Read it first before writing to it.</tool_use_error>'
};

const options = { env: {}, check: ['npm run check', 'npm run quick'] };

// one Tool call and what came back; a call with no result is one nothing has answered yet
let ids = 0;
const call = (name: string, input: object, out?: string, failed = false) => {
	ids += 1;
	const id = `t${String(ids)}`;
	return [
		assistant([tool(id, name, input)]),
		...(out === undefined ? [] : [user([result(id, out, failed)])])
	];
};
const bash = (command: string, out = 'ok', failed = false) =>
	call('Bash', { command }, out, failed);
const read = (path: string, out = '1→x', failed = false) =>
	call('Read', { file_path: path }, out, failed);
const edit = (path: string, out = 'The file has been updated.', failed = false) =>
	call('Edit', { file_path: path, old_string: 'a', new_string: 'b' }, out, failed);
const said = (words: string) => assistant([text(words)]);

// A Session that says what it is doing, makes its Tool calls, and closes with words of its own, so none of the Tool calls is in its last Passage.
const session = (...calls: string[][]) => [said('Working on it.'), ...calls.flat(), said('Done.')];

// each failed Tool call: its number, class and the Tool call that recovered it
const failuresOf = (lines: string[]) =>
	sessionPassages(lines, options).calls.flatMap((c) =>
		c.failure === undefined ? [] : [[c.n, c.failure.class, c.failure.recovered]]
	);

describe('failureClass, over result text from real Transcripts', () => {
	const classOf = (name: string, input: object, out: string) =>
		failuresOf(session(call(name, input, out, true)))[0]?.[1];

	it.each<[keyof typeof FIXTURES, string, object, FailureClass]>([
		['portRefused', 'Bash', { command: 'npm test' }, 'sandbox'],
		['portRefused', 'Bash', { command: 'npm run check' }, 'sandbox'],
		['networkRefused', 'Bash', { command: 'npm install left-pad' }, 'sandbox'],
		['connectionRefused', 'Bash', { command: 'node scripts/seed.js' }, 'sandbox'],
		['outsideWorktree', 'Bash', { command: 'touch ~/.npmrc' }, 'sandbox'],
		['notGranted', 'Bash', { command: 'npm test 2>&1 | tail -20' }, 'not allowed'],
		['denied', 'Bash', { command: 'npx vitest run src/x.spec.ts' }, 'not allowed'],
		['dontAsk', 'Bash', { command: 'git grep -n x -- docs' }, 'not allowed'],
		['editNotFound', 'Edit', { file_path: 'src/x.ts' }, 'edit missed'],
		['editNotUnique', 'Edit', { file_path: 'src/x.ts' }, 'edit missed'],
		['editNotFound', 'MultiEdit', { file_path: 'src/x.ts', edits: [] }, 'edit missed'],
		['readMissing', 'Read', { file_path: 'src/missing.ts' }, 'not found'],
		['readMissing', 'Edit', { file_path: 'src/missing.ts' }, 'not found'],
		['catMissing', 'Bash', { command: 'cat src/missing.ts' }, 'not found'],
		['lsMissing', 'Bash', { command: 'ls docs/guide' }, 'not found'],
		['checkRed', 'Bash', { command: 'npm run check' }, 'check red'],
		['checkRed', 'Bash', { command: 'npm run quick 2>&1 | tail -40' }, 'check red'],
		['testRed', 'Bash', { command: 'npm test -- src/x.spec.ts' }, 'command failed'],
		['notReadYet', 'Write', { file_path: 'src/x.ts', content: 'x' }, 'other']
	])('reads %s from %s as its class', (fixture, name, input, expected) => {
		expect(classOf(name, { ...input }, FIXTURES[fixture])).toBe(expected);
	});

	it('calls a Tool call the Session’s settings refused not allowed, whatever its text says', () => {
		const lines = [
			...session(bash('npm test -- src/x.spec.ts', 'Exit code 1\nnope', true)),
			JSON.stringify({ type: 'result', permission_denials: [{ tool_use_id: `t${String(ids)}` }] })
		];
		expect(failuresOf(lines)).toEqual([[1, 'not allowed', null]]);
	});

	it('calls a failure that matches no pattern other, and never guesses', () => {
		expect(classOf('Task', { description: 'Look', prompt: 'p' }, 'Agent stopped')).toBe('other');
		expect(classOf('WebFetch', { url: 'https://example.com' }, 'Something odd')).toBe('other');
		expect(classOf('Bash', { command: 'make' }, 'Exit code 2\nmake: *** [all] Error 1')).toBe(
			'command failed'
		);
	});

	it('gives a Tool call that did not fail no class', () => {
		expect(failuresOf(session(bash('ls'), read('src/a.ts')))).toEqual([]);
	});

	it('has words for each class, as the page says them', () => {
		expect(FAILURE_WORDS).toEqual({
			sandbox: 'refused by the sandbox',
			'not allowed': 'not allowed',
			'edit missed': 'edit missed',
			'not found': 'not found',
			'check red': 'check red',
			'command failed': 'command failed',
			other: 'other'
		});
	});
});

describe('recovered', () => {
	it('sandbox: recovered when the next Tool call of the same kind succeeded, not when it failed', () => {
		expect(
			failuresOf(
				session(
					bash('npm test', FIXTURES.portRefused, true),
					read('src/a.ts'),
					bash('npm test -- src/x.spec.ts')
				)
			)
		).toEqual([[1, 'sandbox', 3]]);
		expect(
			failuresOf(
				session(
					bash('npm test', FIXTURES.portRefused, true),
					bash('npm test -- src/x.spec.ts', FIXTURES.testRed, true),
					bash('npm test -- src/x.spec.ts')
				)
			)
		).toEqual([
			[1, 'sandbox', null],
			[2, 'command failed', 3]
		]);
	});

	it('not allowed: recovered when the next Tool call of the same kind succeeded, not when it was refused too', () => {
		expect(
			failuresOf(
				session(
					bash('npx vitest run src/x.spec.ts', FIXTURES.notGranted, true),
					bash('npm test -- src/x.spec.ts')
				)
			)
		).toEqual([[1, 'not allowed', 2]]);
		expect(
			failuresOf(
				session(
					bash('npm test | tail', FIXTURES.notGranted, true),
					bash('npm test; echo done', FIXTURES.notGranted, true),
					read('src/a.ts')
				)
			)
		).toEqual([
			[1, 'not allowed', null],
			[2, 'not allowed', null]
		]);
	});

	it('edit missed: recovered by a later edit of the same file that succeeded, not by one of another file', () => {
		expect(
			failuresOf(
				session(edit('src/x.ts', FIXTURES.editNotFound, true), read('src/x.ts'), edit('src/x.ts'))
			)
		).toEqual([[1, 'edit missed', 3]]);
		expect(
			failuresOf(session(edit('src/x.ts', FIXTURES.editNotUnique, true), edit('src/y.ts')))
		).toEqual([[1, 'edit missed', null]]);
	});

	it('not found: recovered by a later Tool call of the same kind on the same file, not on another', () => {
		expect(
			failuresOf(
				session(
					read('src/missing.ts', FIXTURES.readMissing, true),
					call('Write', { file_path: 'src/missing.ts', content: 'x' }, 'File created'),
					read('src/missing.ts')
				)
			)
		).toEqual([[1, 'not found', 3]]);
		expect(
			failuresOf(session(read('src/missing.ts', FIXTURES.readMissing, true), read('src/b.ts')))
		).toEqual([[1, 'not found', null]]);
	});

	it('not found from a command: recovered by a later command on the path it named, not on another', () => {
		expect(
			failuresOf(
				session(
					bash('cat src/missing.ts', FIXTURES.catMissing, true),
					bash('touch src/missing.ts && cat src/missing.ts')
				)
			)
		).toEqual([[1, 'not found', 2]]);
		expect(
			failuresOf(session(bash('ls docs/guide', FIXTURES.lsMissing, true), bash('ls docs')))
		).toEqual([[1, 'not found', null]]);
	});

	it('check red: recovered by any later check that passed, not by one that stayed red', () => {
		expect(
			failuresOf(
				session(
					bash('npm run check', FIXTURES.checkRed, true),
					edit('src/x.ts'),
					bash('npm run quick')
				)
			)
		).toEqual([[1, 'check red', 3]]);
		expect(
			failuresOf(
				session(
					bash('npm run check', FIXTURES.checkRed, true),
					edit('src/x.ts'),
					bash('npm run check', FIXTURES.checkRed, true)
				)
			)
		).toEqual([
			[1, 'check red', null],
			[3, 'check red', null]
		]);
	});

	it('command failed: recovered by the same command later succeeding, not by another command', () => {
		expect(
			failuresOf(
				session(
					bash('npm test -- src/x.spec.ts', FIXTURES.testRed, true),
					edit('src/x.ts'),
					bash('npm test -- src/x.spec.ts')
				)
			)
		).toEqual([[1, 'command failed', 3]]);
		expect(
			failuresOf(
				session(bash('npm test -- src/x.spec.ts', FIXTURES.testRed, true), bash('npm test'))
			)
		).toEqual([[1, 'command failed', null]]);
	});

	it('other: recovered by the same tool on the same target later succeeding, not by none', () => {
		expect(
			failuresOf(
				session(
					call('Write', { file_path: 'src/x.ts', content: 'x' }, FIXTURES.notReadYet, true),
					read('src/x.ts'),
					call('Write', { file_path: 'src/x.ts', content: 'x' }, 'File written')
				)
			)
		).toEqual([[1, 'other', 3]]);
		expect(
			failuresOf(session(call('Task', { description: 'Look' }, 'Agent stopped', true)))
		).toEqual([[1, 'other', null]]);
	});

	it('never recovers a failure in the Session’s last Passage, though a Tool call after it succeeded', () => {
		const calls = [
			bash('npm test -- src/x.spec.ts', FIXTURES.testRed, true),
			bash('npm test -- src/x.spec.ts')
		];
		// with no words after them, the two Tool calls are in the last Passage
		expect(failuresOf([said('Working on it.'), ...calls.flat()])).toEqual([
			[1, 'command failed', null]
		]);
		// with words after them, they are not
		expect(failuresOf(session(...calls))).toEqual([[1, 'command failed', 2]]);
	});

	it('while the Session runs, a failure with nothing after it yet is unrecovered, as is one whose retry has no result yet', () => {
		const failed = bash('npm test -- src/x.spec.ts', FIXTURES.testRed, true);
		const sandboxed = bash('npm test', FIXTURES.portRefused, true);
		// the retry, asked and not yet answered
		expect(
			failuresOf([
				said('Working.'),
				...failed,
				said('Again.'),
				...call('Bash', { command: 'npm test -- src/x.spec.ts' })
			])
		).toEqual([[1, 'command failed', null]]);
		expect(
			failuresOf([
				said('Working.'),
				...sandboxed,
				said('Another way.'),
				...call('Bash', { command: 'npm test -- src/x.spec.ts' })
			])
		).toEqual([[1, 'sandbox', null]]);
		// once it came back green, the failure is recovered
		expect(
			failuresOf([
				said('Working.'),
				...failed,
				said('Again.'),
				...bash('npm test -- src/x.spec.ts'),
				said('Done.')
			])
		).toEqual([[1, 'command failed', 2]]);
	});

	it('works over a Session’s Passages, and gives none for a Session with no Tool call', () => {
		expect(sessionFailures([])).toEqual(new Map());
		const { passages } = sessionPassages(
			session(bash('npm run check', FIXTURES.checkRed, true), bash('npm run check')),
			options
		);
		expect(sessionFailures(passages)).toEqual(new Map([[1, { class: 'check red', recovered: 2 }]]));
	});
});
