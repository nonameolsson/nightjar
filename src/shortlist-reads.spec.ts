// Which files a Session read whole, from Transcripts written to a temp folder in the shape Claude Code streams them.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { filesReadWhole } from './shortlist-reads.js';

let root: string;
let file: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-reads-'));
	file = join(root, 'issue.md');
	writeFileSync(file, 'one\r\n\n7\tthree\nfour\n');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const call = (id: string, path: string, name = 'Read') => ({
	type: 'assistant',
	parent_tool_use_id: null,
	message: { content: [{ type: 'tool_use', id, name, input: { file_path: path } }] }
});
const result = (id: string, content: unknown, more: object = {}) => ({
	type: 'user',
	parent_tool_use_id: null,
	message: { content: [{ type: 'tool_result', tool_use_id: id, content, ...more }] }
});

const WHOLE = '1\tone\n2\t\n3\t7\tthree\n4\tfour';

const read = (...lines: unknown[]) => {
	const log = join(root, 's-1.jsonl');
	writeFileSync(log, lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n'));
	return filesReadWhole(log, root, [file]).has(file);
};

describe('a file read whole', () => {
	it.each<[string, unknown[]]>([
		['in one call', [call('a', 'issue.md'), result('a', WHOLE)]],
		[
			'in two calls, out of order, among other lines',
			[
				{ type: 'system' },
				call('a', 'issue.md'),
				call('b', 'issue.md'),
				result('b', '3\t7\tthree\n4\tfour'),
				'{"type":"assis',
				result('a', '1\tone\n2\t')
			]
		],
		[
			'with padded numbers and arrows, in text blocks',
			[
				call('a', 'issue.md'),
				result('a', [
					{ type: 'text', text: '     1→one\n     2→\n     3→7\tthree\n     4→four' },
					{ type: 'text', text: '<system-reminder>a note</system-reminder>' }
				])
			]
		]
	])('counts %s', (_, lines) => {
		expect(read(...lines)).toBe(true);
	});

	it.each<[string, unknown[]]>([
		['a call that left out a line', [call('a', 'issue.md'), result('a', '1\tone\n2\t\n4\tfour')]],
		[
			'a line that came back cut short',
			[call('a', 'issue.md'), result('a', '1\tone\n2\t\n3\t7\tthr\n4\tfour')]
		],
		['a call that failed', [call('a', 'issue.md'), result('a', WHOLE, { is_error: true })]],
		['a call with no answer', [call('a', 'issue.md')]],
		['a read of another file', [call('a', 'other.md'), result('a', WHOLE)]],
		['a search', [call('a', 'issue.md', 'Grep'), result('a', WHOLE)]],
		[
			"a helper's read",
			[
				{ ...call('a', 'issue.md'), parent_tool_use_id: 'task' },
				{ ...result('a', WHOLE), parent_tool_use_id: 'task' }
			]
		]
	])('does not count %s', (_, lines) => {
		expect(read(...lines)).toBe(false);
	});

	it('counts none when the Session left no Transcript', () => {
		expect(filesReadWhole(join(root, 'none.jsonl'), root, [file]).size).toBe(0);
	});
});
