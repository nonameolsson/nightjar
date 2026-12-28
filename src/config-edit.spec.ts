import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type ConfigChange, editConfigText } from './config-edit.js';

const own = readFileSync(new URL('../factory.json', import.meta.url), 'utf8');

const edited = (text: string, ...changes: ConfigChange[]): string => {
	const edit = editConfigText(text, changes);
	if ('faults' in edit) throw new Error(edit.faults.map((f) => f.text).join('\n'));
	return edit.text;
};

const file = (...lines: string[]) => `${lines.join('\n')}\n`;

const BASE = [
	'{',
	'  "tracker": { "type": "github" },',
	'  "codeHost": { "type": "github" },',
	'  "check": "make test",',
	'  "allowedCommands": []'
];
const small = file(...BASE, '}');

// The lines of `before` and of `after` that lie between what the two share at the top and at the bottom.
function between(before: string, after: string): [string[], string[]] {
	const a = before.split('\n');
	const b = after.split('\n');
	let top = 0;
	while (top < a.length && a[top] === b[top]) top += 1;
	let end = 0;
	while (end < a.length - top && a[a.length - 1 - end] === b[b.length - 1 - end]) end += 1;
	return [a.slice(top, a.length - end), b.slice(top, b.length - end)];
}

describe('editConfigText', () => {
	it("changes only the value's line in this repo's own factory.json", () => {
		const after = edited(own, { path: ['check'], value: 'make test' });
		expect(between(own, after)).toEqual([
			['\t"check": "npm run check",'],
			['\t"check": "make test",']
		]);
	});

	it("changes only a list's lines, and keeps a one-line value on one line", () => {
		const commands = edited(own, { path: ['allowedCommands'], value: ['make', 'make lint *'] });
		const [gone, come] = between(own, commands);
		expect(gone[0]).toBe('\t\t"npm run check",');
		expect(gone.at(-1)).toBe('\t\t"git rm *"');
		expect(come).toEqual(['\t\t"make",', '\t\t"make lint *"']);

		const plugins = edited(own, { path: ['plugins'], value: ['.claude', 'tools'] });
		expect(between(own, plugins)[1]).toEqual(['\t"plugins": [".claude", "tools"],']);

		const ports = edited(own, { path: ['ports', 'count'], value: 2 });
		expect(between(own, ports)[1]).toEqual(['\t"ports": { "count": 2, "env": ["PORT"] },']);
	});

	it('leaves the file as it is when the value is the one it has', () => {
		expect(edited(own, { path: ['plugins'], value: ['.claude'] })).toBe(own);
		expect(edited(own, { path: ['preflight', 'usd'], remove: true })).toBe(own);
		expect(edited(own, { path: ['explore', 'usd'], remove: true })).toBe(own);
	});

	it("adds a new key in the file's own indentation", () => {
		expect(edited(small, { path: ['model'], value: 'opus' })).toBe(
			file(...BASE.slice(0, -1), '  "allowedCommands": [],', '  "model": "opus"', '}')
		);
	});

	it('adds a nested key whose parent is missing, and then a second one beside it', () => {
		const after = edited(
			small,
			{ path: ['review', 'usd'], value: 4 },
			{ path: ['review', 'model'], value: 'opus' }
		);
		expect(after).toBe(
			file(
				...BASE.slice(0, -1),
				'  "allowedCommands": [],',
				'  "review": {',
				'    "usd": 4,',
				'    "model": "opus"',
				'  }',
				'}'
			)
		);
	});

	it('adds a key to an empty object and to a one-line object', () => {
		const empty = file(...BASE.slice(0, -1), '  "allowedCommands": [],', '  "review": {}', '}');
		expect(edited(empty, { path: ['review', 'usd'], value: 4 })).toContain(
			'\n  "review": {\n    "usd": 4\n  }\n}\n'
		);
		expect(edited(own, { path: ['review', 'usd'], value: 4 })).toContain(
			'"review": { "enabled": true, "model": "opus", "usd": 4 },\n'
		);
	});

	it.each([
		['the first', ['"a": 1', '"b": 2', '"c": 3'], 'a', ['"b": 2', '"c": 3']],
		['a middle', ['"a": 1', '"b": 2', '"c": 3'], 'b', ['"a": 1', '"c": 3']],
		['the last', ['"a": 1', '"b": 2', '"c": 3'], 'c', ['"a": 1', '"b": 2']],
		['the only', ['"a": 1'], 'a', []]
	])('removes %s key and leaves valid JSON', (_, members, key, left) => {
		const names: Record<string, string> = { a: 'usd', b: 'minutes', c: 'fixRounds' };
		const named = (member: string) => member.replace(/[abc]/, (k) => names[k] ?? k);
		const review = (inside: string[]) =>
			file(
				...BASE.slice(0, -1),
				'  "allowedCommands": [],',
				inside.length === 0
					? '  "review": {}'
					: `  "review": {\n    ${inside.map(named).join(',\n    ')}\n  }`,
				'}'
			);
		expect(edited(review(members), { path: ['review', names[key] ?? key], remove: true })).toBe(
			review(left)
		);
	});

	it('removes the first and the last key of the file', () => {
		const text = file('{', '  "model": "opus",', ...BASE.slice(1, -1), '  "allowedCommands": [],');
		const whole = `${text}  "effort": "high"\n}\n`;
		expect(
			edited(whole, { path: ['model'], remove: true }, { path: ['effort'], remove: true })
		).toBe(small);
	});

	it.each([
		['tabs', '\t', '\n'],
		['four spaces', '    ', '\n'],
		['tabs and CRLF', '\t', '\r\n'],
		['spaces and CRLF', '  ', '\r\n']
	])('keeps %s', (_, unit, eol) => {
		const text = (...lines: string[]) =>
			lines.map((line) => line.replace(/>/g, unit)).join(eol) + eol;
		const before = text(
			'{',
			'>"tracker": {',
			'>>"type": "github"',
			'>},',
			'>"codeHost": {',
			'>>"type": "github"',
			'>},',
			'>"check": "make test",',
			'>"allowedCommands": [',
			'>>"make"',
			'>]',
			'}'
		);
		const after = edited(
			before,
			{ path: ['allowedCommands'], value: ['make', 'make lint'] },
			{ path: ['tracker', 'reach'], value: 'owner' },
			{ path: ['review', 'usd'], value: 4 }
		);
		expect(after).toBe(
			text(
				'{',
				'>"tracker": {',
				'>>"type": "github",',
				'>>"reach": "owner"',
				'>},',
				'>"codeHost": {',
				'>>"type": "github"',
				'>},',
				'>"check": "make test",',
				'>"allowedCommands": [',
				'>>"make",',
				'>>"make lint"',
				'>],',
				'>"review": {',
				'>>"usd": 4',
				'>}',
				'}'
			)
		);
	});

	it('keeps a missing final newline, and $schema', () => {
		const text = own.trimEnd();
		const after = edited(text, { path: ['effort'], value: 'low' });
		expect(after).toBe(
			text.replace('"effort": "high",\n\t"plugins"', '"effort": "low",\n\t"plugins"')
		);
	});

	it('gives the faults of a result the schema refuses, each with its key path, and no text', () => {
		const edit = editConfigText(own, [
			{ path: ['review', 'fixRounds'], value: 10 },
			{ path: ['check'], remove: true }
		]);
		expect(edit).toEqual({
			faults: [
				{ path: ['check'], text: 'check: missing: name the command that checks the work' },
				{
					path: ['review', 'fixRounds'],
					text: 'review.fixRounds: 10 is too big; it can be at most 5, so set it to 5 or less'
				}
			]
		});
	});

	it('gives a fault for a key under a value that is no object', () => {
		expect(editConfigText(own, [{ path: ['publish', 'noChecksMinutes'], value: 5 }])).toEqual({
			faults: [
				{
					path: ['publish'],
					text: 'publish is not an object, so noChecksMinutes cannot be set in it'
				}
			]
		});
	});

	it('gives a fault for a text that is not JSON', () => {
		const edit = editConfigText('{', []);
		const faults = 'faults' in edit ? edit.faults : [];
		expect(faults.map((f) => f.path)).toEqual([[]]);
		expect(faults[0]?.text).toContain('factory.json is not JSON');
	});
});
