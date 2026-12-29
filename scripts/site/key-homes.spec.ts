import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KEY_HOMES, KEY_IDEAS, KEY_SUMMARIES, headingsOf, homeLine, homeOf } from './key-homes.js';
import { keysOf, toNode } from './reference.js';

const paths = [
	...keysOf(toNode(JSON.parse(readFileSync('schema/factory.schema.json', 'utf8')))).keys()
];

describe('KEY_HOMES', () => {
	it('gives every top-level key of the schema a home of its own', () => {
		const topLevel = paths.filter((p) => !p.includes('.') && !p.includes('[]'));
		expect(topLevel.length).toBeGreaterThan(20);
		expect(topLevel.filter((p) => !(p in KEY_HOMES))).toEqual([]);
	});

	it('names only keys the schema has', () => {
		expect(Object.keys(KEY_HOMES).filter((p) => !paths.includes(p))).toEqual([]);
	});

	it.each(Object.entries(KEY_HOMES))(
		'%s: its home %s is a heading the Article has',
		(_key, home) => {
			expect(() => homeLine(home)).not.toThrow();
		}
	);
});

describe('KEY_SUMMARIES', () => {
	it('has a few words for every top-level key of the schema, and for no other', () => {
		const topLevel = paths.filter((p) => !p.includes('.') && !p.includes('[]'));
		expect(Object.keys(KEY_SUMMARIES).sort()).toEqual([...topLevel].sort());
		expect(Object.values(KEY_SUMMARIES).filter((s) => s.length > 60)).toEqual([]);
	});
});

describe('KEY_IDEAS', () => {
	it('names only top-level keys the schema has, and only Learn sections', () => {
		expect(Object.keys(KEY_IDEAS).filter((p) => !paths.includes(p) || p.includes('.'))).toEqual([]);
		expect(Object.values(KEY_IDEAS).filter((idea) => !idea.startsWith('learn/'))).toEqual([]);
	});

	it.each(Object.entries(KEY_IDEAS))('%s: its idea %s is a heading Learn has', (_key, idea) => {
		expect(() => homeLine(idea)).not.toThrow();
	});
});

describe('homeOf', () => {
	it("takes a key's own home, else its nearest parent's", () => {
		expect(homeOf('tracker.reach')).toBe(KEY_HOMES['tracker.reach']);
		expect(homeOf('tracker.repo')).toBe(KEY_HOMES['tracker']);
		expect(homeOf('workflows.<name>.capture.viewports[].width')).toBe(
			KEY_HOMES['workflows.<name>.capture']
		);
		expect(homeOf('tests[]')).toBe(KEY_HOMES['tests']);
		expect(homeOf('nothing.here')).toBeNull();
	});
});

describe('headingsOf', () => {
	it('reads each heading outside a code fence, a repeat numbered as GitHub numbers it', () => {
		expect(headingsOf('# Title\n\n## `a`: b\n\n```bash\n# not one\n```\n\n## `a`: b\n')).toEqual([
			{ level: 1, anchor: 'title', text: 'Title' },
			{ level: 2, anchor: 'a-b', text: '`a`: b' },
			{ level: 2, anchor: 'a-b-1', text: '`a`: b' }
		]);
	});
});

describe('homeLine', () => {
	it('names a section and its page, or a whole page by its title', () => {
		expect(homeLine('configure.md#check-is-the-work-good')).toBe(
			'More in [`check`: is the work good?](../configure.md#check-is-the-work-good), in Configure `factory.json`.'
		);
		expect(homeLine('limits.md')).toBe('More in [Limits](../limits.md).');
	});

	it('adds no stop after a title that ends in a question mark', () => {
		expect(
			homeLine('learn/trusting-the-check.md#base-failures-red-on-the-base-too', undefined, 'See')
		).toBe(
			'See [Base failures: red on the base too](../learn/trusting-the-check.md#base-failures-red-on-the-base-too), in Is the check telling the truth?'
		);
	});

	it('throws on a heading the Article lacks, naming both', () => {
		expect(() => homeLine('configure.md#nowhere')).toThrow('configure.md has no heading #nowhere');
	});
});
