import { describe, expect, it } from 'vitest';
import type { LogbookEntry } from './logbook.js';
import { sessionContext, sessionResults } from './session-context.js';
import { promptLine } from './session.js';

const init = (over: object = {}) =>
	JSON.stringify({ type: 'system', subtype: 'init', tools: ['Read', 'Bash'], ...over });
const user = (content: unknown) => JSON.stringify({ type: 'user', message: { content } });
const assistant = (text: string) =>
	JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text }] } });

describe('sessionContext', () => {
	it('gives the prompt at the start of the Transcript and the tools its first process was started with', () => {
		const got = sessionContext(
			[init(), user('Build Ticket #1.\n\nAcceptance criteria: x'), assistant('On it.')],
			{}
		);
		expect(got).toEqual({
			prompt: 'Build Ticket #1.\n\nAcceptance criteria: x',
			tools: ['Read', 'Bash']
		});
	});

	it("reads the prompt from Nightjar's own prompt line, the first process's, with secrets hidden", () => {
		const line = (prompt: string) => JSON.stringify(promptLine(prompt));
		const got = sessionContext(
			[
				line('Build Ticket #1 with ghp_' + 'a'.repeat(36)),
				init(),
				assistant('On it.'),
				line('fix it')
			],
			{}
		);
		expect(got.prompt).toBe('Build Ticket #1 with [secret hidden: a GitHub token]');
		expect(got.tools).toEqual(['Read', 'Bash']);
		// the line wins over a user line, which Claude Code would echo only with --replay-user-messages
		expect(sessionContext([line('given'), init(), user('echoed')], {}).prompt).toBe('given');
	});

	it('reads a prompt given as text blocks, and not a list of tool results', () => {
		const blocks = user([
			{ type: 'text', text: ' first ' },
			{ type: 'text', text: 'second' }
		]);
		expect(sessionContext([init(), blocks], {}).prompt).toBe('first\n\nsecond');
		const results = user([{ type: 'tool_result', tool_use_id: 't', content: 'x' }]);
		expect(sessionContext([init(), results], {}).prompt).toBeNull();
	});

	it('takes the first prompt and stops at the Coding agent’s first words, so a resume’s prompt is not the context', () => {
		const got = sessionContext(
			[init(), user('first'), assistant('hello'), init({ tools: ['Edit'] }), user('a fix round')],
			{}
		);
		expect(got).toEqual({ prompt: 'first', tools: ['Read', 'Bash'] });
		expect(sessionContext([init(), assistant('hello'), user('late')], {}).prompt).toBeNull();
	});

	it('gives null for what the Transcript does not hold, and skips a line that does not parse', () => {
		expect(sessionContext([], {})).toEqual({ prompt: null, tools: null });
		expect(sessionContext(['{"type":"system"', 'not json', '', user('   ')], {})).toEqual({
			prompt: null,
			tools: null
		});
		expect(sessionContext([init({ tools: [] })], {}).tools).toEqual([]);
		expect(sessionContext([init({ tools: [1, 'Read', null] })], {}).tools).toEqual(['Read']);
	});

	it('hides secrets in the prompt and the tools, by the shape and by the variable', () => {
		const token = `ghp_${'a'.repeat(30)}`;
		const got = sessionContext(
			[init({ tools: ['mcp__hunter2xyz'] }), user(`key ${token} and hunter2xyz`)],
			{ MY_SECRET: 'hunter2xyz' }
		);
		expect(got.prompt).toBe('key [secret hidden: a GitHub token] and [secret hidden: $MY_SECRET]');
		expect(got.tools).toEqual(['mcp__[secret hidden: $MY_SECRET]']);
	});
});

describe('sessionResults', () => {
	const at = '2026-12-05T10:00:00.000Z';
	const book: LogbookEntry[] = [
		{ at, feature: '1', kind: 'buildStarted', by: 'go', branch: 'b', workflow: null },
		{
			at,
			feature: '1',
			kind: 'quickRed',
			command: 'npm run typecheck',
			report: 'TS2322',
			round: 1,
			rounds: 2,
			ticket: '2',
			session: 's-1'
		},
		{
			at,
			feature: '1',
			kind: 'checkRed',
			report: 'FAIL src/x.spec.ts',
			round: 1,
			rounds: 3,
			ticket: '2',
			session: 's-1'
		},
		{ at, feature: '1', kind: 'flaky', tests: ['a > b'], ticket: '2', session: 's-1' },
		{
			at,
			feature: '1',
			kind: 'checkRed',
			report: 'another Session’s',
			round: 1,
			rounds: 3,
			ticket: '3',
			session: 's-2'
		},
		{ at, feature: '1', kind: 'ticketBuilt', commit: 'abc', ticket: '2', session: 's-1' }
	];

	it('gives the red checks, the Quick command and the Flake re-runs that name the Session, in order', () => {
		expect(sessionResults(book, 's-1', {})).toEqual([
			{
				kind: 'quick',
				at,
				command: 'npm run typecheck',
				round: 1,
				rounds: 2,
				report: 'TS2322'
			},
			{ kind: 'check', at, round: 1, rounds: 3, report: 'FAIL src/x.spec.ts' },
			{ kind: 'flaky', at, tests: ['a > b'] }
		]);
	});

	it('gives none for a Session no entry names', () => {
		expect(sessionResults(book, 's-3', {})).toEqual([]);
		expect(sessionResults([], 's-1', {})).toEqual([]);
	});

	it('hides secrets in a gate report, a command and a test name', () => {
		const hidden = sessionResults(
			[
				{
					at,
					feature: '1',
					kind: 'checkRed',
					report: 'token hunter2xyz leaked',
					round: 1,
					rounds: 1,
					session: 's-1'
				},
				{
					at,
					feature: '1',
					kind: 'quickRed',
					command: 'run hunter2xyz',
					report: '',
					round: 1,
					rounds: 1,
					session: 's-1'
				},
				{ at, feature: '1', kind: 'flaky', tests: ['t hunter2xyz'], session: 's-1' }
			],
			's-1',
			{ API_KEY: 'hunter2xyz' }
		);
		expect(JSON.stringify(hidden)).not.toContain('hunter2xyz');
		expect(JSON.stringify(hidden)).toContain('[secret hidden: $API_KEY]');
	});
});
