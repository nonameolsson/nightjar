// Where a Build that Failed or was Handed back went wrong (src/ended-in.ts), over hand-written stream-json as src/failures.spec.ts is, with placeholder repo names.
import { describe, expect, it } from 'vitest';
import { endCallOf, endedInText, type EndedIn } from './ended-in.js';
import { sessionPassages } from './passages.js';

const assistant = (content: object[]) =>
	JSON.stringify({ type: 'assistant', message: { content } });
const user = (content: object[]) => JSON.stringify({ type: 'user', message: { content } });
const words = (value: string) => assistant([{ type: 'text', text: value }]);
const call = (id: string, name: string, input: object, out: string, isError = false) => [
	assistant([{ type: 'tool_use', id, name, input }]),
	user([
		{
			type: 'tool_result',
			tool_use_id: id,
			content: out,
			...(isError ? { is_error: true } : {})
		}
	])
];

const endOf = (lines: readonly string[]) =>
	endCallOf(sessionPassages(lines, { env: {}, check: ['npm run check'] }));

describe('the Tool call a Build ended at', () => {
	it('is the last failed Tool call the Session did not recover from, with its class', () => {
		expect(
			endOf([
				words('Building'),
				...call('a', 'Bash', { command: 'make' }, 'Exit code 2\nmake: *** [all] Error 1', true),
				words('Looking'),
				...call('b', 'Read', { file_path: 'src/a.ts' }, 'File does not exist.', true),
				...call('c', 'Read', { file_path: 'src/b.ts' }, 'const b = 1;'),
				words('Giving up')
			])
		).toEqual({ kind: 'call', n: 2, class: 'not found' });
	});

	it('is not an earlier failure that a later Tool call recovered', () => {
		expect(
			endOf([
				words('Reading'),
				...call('a', 'Read', { file_path: 'src/a.ts' }, 'File does not exist.', true),
				words('Reading again'),
				...call('b', 'Read', { file_path: 'src/a.ts' }, 'const a = 1;'),
				words('Making'),
				...call('c', 'Bash', { command: 'make' }, 'Exit code 2', true),
				words('Reading'),
				...call('d', 'Read', { file_path: 'src/c.ts' }, 'const c = 1;'),
				words('Done')
			])
		).toEqual({ kind: 'call', n: 3, class: 'command failed' });
	});

	it('is a failure in the Session’s last Passage, which is never recovered', () => {
		expect(
			endOf([
				words('Checking'),
				...call('a', 'Bash', { command: 'npm run check' }, 'Exit code 1\nsrc/x.ts: error', true)
			])
		).toEqual({ kind: 'call', n: 1, class: 'check red' });
		expect(
			endOf([
				words('Testing'),
				...call(
					'a',
					'Bash',
					{ command: 'npx vitest run' },
					'Error: listen EPERM: operation not permitted 127.0.0.1:4000',
					true
				)
			])
		).toEqual({ kind: 'call', n: 1, class: 'sandbox' });
	});

	it('is none, because the Session failed nowhere, or recovered from every failure', () => {
		expect(endOf([words('Reading'), ...call('a', 'Read', { file_path: 'src/a.ts' }, 'x')])).toEqual(
			{
				kind: 'none',
				why: 'failure'
			}
		);
		expect(endOf([])).toEqual({ kind: 'none', why: 'failure' });
		expect(
			endOf([
				words('Reading'),
				...call('a', 'Read', { file_path: 'src/a.ts' }, 'File does not exist.', true),
				words('Reading again'),
				...call('b', 'Read', { file_path: 'src/a.ts' }, 'const a = 1;'),
				words('Done')
			])
		).toEqual({ kind: 'none', why: 'failure' });
	});
});

describe('what a Build ended in, in a sentence', () => {
	const at = (over: Partial<EndedIn>): EndedIn => ({
		session: 's-7',
		step: 'fix',
		call: { kind: 'call', n: 214, class: 'check red' },
		...over
	});

	it('names the kind of work, the Tool call and its class', () => {
		expect(endedInText(at({}))).toBe('Ended in a fix round, at Tool call 214 (check red)');
	});

	it('says each class as the Session page does', () => {
		expect(endedInText(at({ call: { kind: 'call', n: 3, class: 'sandbox' } }))).toBe(
			'Ended in a fix round, at Tool call 3 (refused by the sandbox)'
		);
		expect(endedInText(at({ call: { kind: 'call', n: 3, class: 'edit missed' } }))).toBe(
			'Ended in a fix round, at Tool call 3 (edit missed)'
		);
	});

	it('names the Session by its id where asked, as the text a person copies does', () => {
		expect(endedInText(at({}), true)).toBe(
			'Ended in Session s-7, a fix round, at Tool call 214 (check red)'
		);
	});

	it('names the Session where the ledger does not say what kind of work it was', () => {
		const { step: _step, ...bare } = at({});
		expect(endedInText(bare)).toBe('Ended in Session s-7, at Tool call 214 (check red)');
		expect(endedInText(bare, true)).toBe('Ended in Session s-7, at Tool call 214 (check red)');
	});

	it('calls the Review and the Preflight by their names, and any other kind “a” and its words', () => {
		expect(endedInText(at({ step: 'review' }))).toBe(
			'Ended in the Review, at Tool call 214 (check red)'
		);
		expect(endedInText(at({ step: 'preflight' }))).toBe(
			'Ended in the Preflight, at Tool call 214 (check red)'
		);
		expect(endedInText(at({ step: 'build' }))).toContain('Ended in a build,');
		expect(endedInText(at({ step: 'pullChecks' }))).toContain('Ended in a Pull-check fix,');
	});

	it('says why there is no Tool call', () => {
		expect(endedInText(at({ call: { kind: 'none', why: 'transcript' } }))).toBe(
			'Ended in a fix round; its Transcript is not on this machine'
		);
		expect(endedInText(at({ call: { kind: 'none', why: 'failure' } }), true)).toBe(
			'Ended in Session s-7, a fix round; none of its Tool calls failed without recovering'
		);
	});
});
