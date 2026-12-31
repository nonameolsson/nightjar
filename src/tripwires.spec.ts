import { describe, expect, it } from 'vitest';
import type { LogbookEntry } from './logbook.js';
import {
	calledOnBranch,
	shownOnBranch,
	tripwires,
	tripwiresSection,
	type AddedLine,
	type ChangedFile,
	type TripwireInput,
	withTripwires
} from './tripwires.js';

const RULES = ['CODING_STANDARDS.md', 'CLAUDE.md', 'AGENTS.md'];

// A branch that changes `files`, each with a content id of its own, and adds `added`.
const branch = (
	files: readonly string[],
	added: readonly AddedLine[] = [],
	over: Partial<TripwireInput> = {}
): TripwireInput => ({
	changed: files.map((file): ChangedFile => ({ file, content: `id-${file}` })),
	added,
	texts: ['Make the list faster.'],
	rules: RULES,
	globs: [],
	shown: [],
	...over
});

const add = (file: string, text: string, line = 3): AddedLine => ({ file, line, text });

describe('a guarded path', () => {
	it.each([
		['package.json', 'check'],
		['web/tsconfig.json', 'check'],
		['eslint.config.js', 'check'],
		['.github/workflows/check.yml', 'workflow'],
		['factory.json', 'factory'],
		['CODING_STANDARDS.md', 'rules'],
		['CLAUDE.md', 'rules'],
		['AGENTS.md', 'rules']
	] as const)('trips on %s, as %s', (file, guard) => {
		expect(tripwires(branch([file, 'src/list.ts']))).toEqual([
			{ kind: 'path', file, content: `id-${file}`, guard }
		]);
	});

	it("guards the standards file factory.json's review.standards and rules name", () => {
		const rules = ['docs/standards.md', 'CLAUDE.md', 'AGENTS.md', 'docs/rules.md'];
		const got = tripwires(
			branch(['docs/standards.md', 'docs/rules.md', 'CODING_STANDARDS.md'], [], { rules })
		);
		expect(got.map((t) => t.file)).toEqual(['docs/rules.md', 'docs/standards.md']);
	});

	it("adds the repo's own globs to the list", () => {
		const got = tripwires(
			branch(['migrations/001.sql', 'src/list.ts'], [], { globs: ['migrations/**'] })
		);
		expect(got).toEqual([
			{ kind: 'path', file: 'migrations/001.sql', content: 'id-migrations/001.sql', guard: 'repo' }
		]);
	});

	it('does not trip on a file no list guards, such as code or a lock file', () => {
		expect(tripwires(branch(['src/list.ts', 'package-lock.json', 'docs/CLAUDE.md']))).toEqual([]);
	});

	it('keeps a deleted file, with no content id', () => {
		const got = tripwires({
			...branch([]),
			changed: [{ file: 'eslint.config.js', content: null }]
		});
		expect(got).toEqual([
			{ kind: 'path', file: 'eslint.config.js', content: null, guard: 'check' }
		]);
	});
});

describe('a guarded pattern', () => {
	it.each([
		['it.skip(', "it.skip('sorts', () => {"],
		['.only(', "describe.only('list', () => {"],
		['xit(', "xit('sorts', () => {"],
		['@pytest.mark.skip', '@pytest.mark.skip(reason="slow")'],
		['t.Skip', '\tt.Skip("flaky")'],
		['eslint-disable', '// eslint-disable-next-line no-console'],
		['@ts-expect-error', '// @ts-expect-error the type is wrong']
	])('trips on an added line with %s', (_name, text) => {
		const got = tripwires(branch(['src/list.spec.ts'], [add('src/list.spec.ts', text, 12)]));
		expect(got).toHaveLength(1);
		expect(got[0]).toMatchObject({
			kind: 'pattern',
			file: 'src/list.spec.ts',
			content: 'id-src/list.spec.ts',
			line: 12,
			text: text.trim()
		});
	});

	it('names the pattern the line holds', () => {
		const got = tripwires(branch(['a.ts'], [add('a.ts', '// eslint-disable-next-line')]));
		expect(got[0]).toMatchObject({ pattern: 'eslint-disable' });
	});

	it('does not take a word that only holds one for it', () => {
		const lines = ['process.exit(1);', 'last.Skip()', 'const skipped = 1;'];
		expect(
			tripwires(
				branch(
					['a.ts'],
					lines.map((l) => add('a.ts', l))
				)
			)
		).toEqual([]);
	});

	const trips = (file: string, text: string) => tripwires(branch([file], [add(file, text)]));

	it.each([
		`text: "it.skip('x')",`,
		`'// eslint-disable-next-line no-console\\n'`,
		`const s = 'it\\'s it.skip(1)';`,
		'const s = `@ts-ignore`;'
	])('does not read quoted text: %s', (text) => {
		expect(trips('src/list.spec.ts', text)).toEqual([]);
	});

	it.each([
		"it.skip('sorts', () => {",
		"describe.only('a')",
		"it.each([['a']]).skip('x')",
		"/* it's flaky */ it.skip('x')",
		"// eslint-disable-next-line -- it's fine",
		"const quote = /\\'/; it.skip('x')",
		"const open = ' ; it.skip(1)"
	])('still trips in a test file on %s', (text) => {
		expect(trips('src/list.spec.ts', text)).toHaveLength(1);
	});

	// a quote in a comment or a regex literal pairs with none, so it hides no code after it
	it.each([
		"/* ' */ it.skip('x')",
		"const re = /'/; it.skip('x')",
		'name.replace(/["\']/g, ""); // eslint-disable-line -- "why"',
		'it.each``.skip(`x`)',
		'sql`a `; it.skip(`x`)'
	])('reads the code after a lone quote: %s', (text) => {
		expect(trips('src/list.spec.ts', text)).toHaveLength(1);
	});

	it.each([
		"it.each(rows(rows(rows()))).skip('x')",
		"it.each<Row>(rows).skip('x')",
		"it.each`a | b`.only('x')"
	])('follows a chain outside a test file: %s', (text) => {
		expect(trips('src/helpers.ts', text)).toHaveLength(1);
	});

	it.each([
		'signedOut.skip(login.name);',
		"if (got.kind === 'signed-out') o.signedOut.skip(login.name);",
		'if (re.test(name)) queue.only(name);',
		'submit.skip(1);'
	])('does not take another method for a test one outside a test file: %s', (text) => {
		expect(trips('src/pool-session.ts', text)).toEqual([]);
	});

	it.each([
		"it.skip('sorts', () => {",
		"test.only('a')",
		"test.describe.skip('a')",
		"it.each([['a)']]).skip('x')",
		"describe.each(rows()).only('x')",
		"\t.skip('x')",
		"]).skip('x')"
	])('still trips outside a test file on %s', (text) => {
		expect(trips('src/helpers.ts', text)).toHaveLength(1);
	});

	it('does not read prose, where a pattern is written about', () => {
		expect(
			tripwires(branch(['docs/testing.md'], [add('docs/testing.md', 'Never use `.skip(`.')]))
		).toEqual([]);
	});
});

describe('what lifts a Tripwire', () => {
	it('is the Feature or a Ticket naming the file, by its path or its name alone', () => {
		const input = branch(
			['package.json', '.github/workflows/check.yml', 'src/a.spec.ts'],
			[add('src/a.spec.ts', "it.skip('x')")],
			{ texts: ['Add a `lint` script to package.json.', 'Edit check.yml to run on tags.'] }
		);
		expect(tripwires(input).map((t) => t.file)).toEqual(['src/a.spec.ts']);
		expect(
			tripwires({ ...input, texts: [...input.texts, 'Skip the slow test in `src/a.spec.ts`.'] })
		).toEqual([]);
	});

	it('is a person having been shown the file with the content it has now, and not with other content', () => {
		const input = branch(['package.json', 'src/a.ts'], [add('src/a.ts', '// @ts-expect-error')]);
		expect(
			tripwires({
				...input,
				shown: [
					{ file: 'package.json', content: 'id-package.json' },
					{ file: 'src/a.ts', content: 'id-src/a.ts' }
				]
			})
		).toEqual([]);
		expect(
			tripwires({ ...input, shown: [{ file: 'package.json', content: 'an older id' }] }).map(
				(t) => t.file
			)
		).toEqual(['package.json', 'src/a.ts']);
	});
});

describe('the Tripwires a person was shown, read from the Logbook', () => {
	const AT = { at: '2026-01-01T00:00:00Z', feature: '1' };
	const started = (branch: string, by: 'go' | 'feedback' = 'go'): LogbookEntry => ({
		...AT,
		kind: 'buildStarted',
		by,
		branch,
		workflow: null
	});
	const tripped = (file: string, content: string | null): LogbookEntry => ({
		...AT,
		kind: 'tripwire',
		file,
		content,
		tripped: 'path',
		guard: 'check'
	});

	it("is each file and content id of the Feature's Builds on the branch, across Builds", () => {
		const entries = [
			started('factory/1-a'),
			tripped('package.json', 'id-1'),
			started('factory/1-a'),
			tripped('factory.json', 'id-2'),
			tripped('package.json', 'id-3')
		];
		expect(shownOnBranch(entries, 'factory/1-a')).toEqual([
			{ file: 'package.json', content: 'id-1' },
			{ file: 'factory.json', content: 'id-2' },
			{ file: 'package.json', content: 'id-3' }
		]);
	});

	it('leaves out what was shown since the last Go once a Build starts with no Go, as nobody took it, and keeps what a Go took', () => {
		const book = [
			started('b'),
			tripped('factory.json', 'id-1'),
			started('b'),
			tripped('package.json', 'id-2'),
			started('b', 'feedback')
		];
		const accepted = { file: 'factory.json', content: 'id-1' };
		expect(shownOnBranch(book, 'b')).toEqual([accepted]);
		// that Build shows it again, and the Go after it takes it
		expect(shownOnBranch([...book, tripped('package.json', 'id-2'), started('b')], 'b')).toEqual([
			accepted,
			{ file: 'package.json', content: 'id-2' }
		]);
	});

	it('leaves out all it showed of a file the person asked to undo, and keeps the other files', () => {
		const undo: LogbookEntry = {
			...AT,
			kind: 'tripwireCall',
			file: 'package.json',
			content: 'id-2',
			call: 'undo',
			by: 'ann'
		};
		const book = [
			started('b'),
			tripped('package.json', 'id-1'),
			started('b'),
			tripped('package.json', 'id-2'),
			tripped('factory.json', 'id-3'),
			undo,
			started('b')
		];
		const other = { file: 'factory.json', content: 'id-3' };
		expect(shownOnBranch(book, 'b')).toEqual([other]);
		// shown again after the undo, it is the person's to take again
		expect(shownOnBranch([...book, tripped('package.json', 'id-2'), started('b')], 'b')).toEqual([
			other,
			{ file: 'package.json', content: 'id-2' }
		]);
	});

	it('leaves out what a Build on another branch showed', () => {
		const entries = [
			started('factory/1-old'),
			tripped('package.json', 'id-1'),
			started('factory/1-a'),
			tripped('factory.json', 'id-2')
		];
		expect(shownOnBranch(entries, 'factory/1-a')).toEqual([
			{ file: 'factory.json', content: 'id-2' }
		]);
	});

	it('keeps a deleted file, which has no content id, and shows nothing for a Logbook with no Build', () => {
		expect(shownOnBranch([started('b'), tripped('package.json', null)], 'b')).toEqual([
			{ file: 'package.json', content: null }
		]);
		expect(shownOnBranch([tripped('package.json', 'id-1')], 'b')).toEqual([]);
		expect(shownOnBranch([], 'b')).toEqual([]);
	});
});

// Keep this change and Undo it on the Feature page (docs/adr/0066)
describe("a person's call on a Tripwire, read from the Logbook", () => {
	const AT = { at: '2026-01-01T00:00:00Z', feature: '1' };
	const started = (branch: string): LogbookEntry => ({
		...AT,
		kind: 'buildStarted',
		by: 'go',
		branch,
		workflow: null
	});
	const called = (file: string, call: 'keep' | 'undo', content: string | null): LogbookEntry => ({
		...AT,
		kind: 'tripwireCall',
		file,
		content,
		call,
		by: 'ann'
	});
	const undone = (file: string): LogbookEntry => ({
		...AT,
		kind: 'tripwireUndone',
		file,
		commit: 'abc1234'
	});

	it('lifts a kept file on the next build while it has the content it had when kept, with no Tripwire shown before', () => {
		const book = [started('b'), called('package.json', 'keep', 'id-package.json')];
		const { kept } = calledOnBranch(book, 'b');
		expect(kept).toEqual([{ file: 'package.json', content: 'id-package.json' }]);
		expect(
			tripwires(branch(['package.json', 'factory.json'], [], { kept })).map((t) => t.file)
		).toEqual(['factory.json']);
	});

	it('raises the Tripwire again once the kept file changes', () => {
		const { kept } = calledOnBranch(
			[started('b'), called('package.json', 'keep', 'an older id')],
			'b'
		);
		expect(tripwires(branch(['package.json'], [], { kept }))).toEqual([
			{ kind: 'path', file: 'package.json', content: 'id-package.json', guard: 'check' }
		]);
	});

	it('owes an undo until a build writes that it landed, and then owes none', () => {
		const asked = [
			started('b'),
			called('package.json', 'undo', 'id-1'),
			called('a.ts', 'undo', 'id-2')
		];
		expect(calledOnBranch(asked, 'b')).toEqual({ kept: [], undo: ['package.json', 'a.ts'] });
		const landed = [...asked, started('b'), undone('package.json')];
		expect(calledOnBranch(landed, 'b')).toEqual({ kept: [], undo: ['a.ts'] });
	});

	it("takes each file's latest call: an undo after a keep keeps nothing, a keep after an undo owes no undo", () => {
		expect(
			calledOnBranch(
				[
					started('b'),
					called('package.json', 'keep', 'id-1'),
					called('package.json', 'undo', 'id-1')
				],
				'b'
			)
		).toEqual({ kept: [], undo: ['package.json'] });
		expect(
			calledOnBranch(
				[
					started('b'),
					called('package.json', 'undo', 'id-1'),
					called('package.json', 'keep', 'id-1')
				],
				'b'
			)
		).toEqual({ kept: [{ file: 'package.json', content: 'id-1' }], undo: [] });
	});

	it('leaves out the calls made on another branch, and reads none from a Logbook with no Build', () => {
		const book = [
			started('factory/1-old'),
			called('package.json', 'keep', 'id-1'),
			called('factory.json', 'undo', 'id-2'),
			started('factory/1-a')
		];
		expect(calledOnBranch(book, 'factory/1-a')).toEqual({ kept: [], undo: [] });
		expect(calledOnBranch([called('package.json', 'undo', 'id-1')], 'b')).toEqual({
			kept: [],
			undo: []
		});
	});
});

describe('the Tripwires section of the draft', () => {
	it('lists each Tripwire with its file, and for a pattern the line and the pattern, and says what lifts one', () => {
		const got = tripwires(
			branch(['package.json', 'src/a.spec.ts'], [add('src/a.spec.ts', "\tit.skip('sorts')", 7)])
		);
		const section = tripwiresSection(got) ?? '';
		expect(section.startsWith('## Tripwires\n\n')).toBe(true);
		expect(section).toContain('- `package.json`: a file the check reads');
		expect(section).toContain("- `src/a.spec.ts:7` adds `.skip(`: `it.skip('sorts')`");
		expect(section).toContain(
			'name the file in the Feature or in a Ticket to lift it on the next build'
		);
	});

	it('is not written when there are none', () => {
		expect(tripwiresSection([])).toBeNull();
	});
});

describe('the Tripwires a round adds to a draft body', () => {
	const found = tripwires(branch(['package.json']));
	const MARK = '<!-- nightjar-publish: complete=yes approved=yes tripwire=no -->';
	const body = `Opening line.\n\n## Review\n\nAll good.\n\n## Cost\n\n$1.00\n\n<!-- nightjar-feature: 1 -->\n\n${MARK}`;

	it('makes the section before Cost and sets the mark, leaving the rest as it was', () => {
		const got = withTripwires(body, found);
		expect(got).toContain('## Review\n\nAll good.\n\n## Tripwires\n\n');
		expect(got.indexOf('## Tripwires')).toBeLessThan(got.indexOf('## Cost'));
		expect(got).toContain('- `package.json`: a file the check reads\n\n## Cost\n\n$1.00');
		expect(got).toContain('complete=yes approved=yes tripwire=yes -->');
		expect(got).not.toContain('tripwire=no');
	});

	it('makes the section before the cost fold, and replaces it there without touching the fold', () => {
		const fold = `<!-- nightjar-cost -->\n<details>\n<summary>Cost: $1.00</summary>\n\n- Review: $1.00\n\n</details>`;
		const folded = body.replace('## Cost\n\n$1.00', fold);
		const got = withTripwires(folded, found);
		expect(got).toContain(`- \`package.json\`: a file the check reads\n\n${fold}`);
		const again = withTripwires(got, tripwires(branch(['factory.json'])));
		expect(again).toContain(fold);
		expect(again.match(/## Tripwires/g)).toHaveLength(1);
		expect(again).not.toContain('- `package.json`');
	});

	it('adds to the section a body holds when its own Tripwires still wait on a person (docs/adr/1601)', () => {
		const held = withTripwires(body, found);
		const more = tripwires(branch(['factory.json']));
		const both = withTripwires(held, more, true);
		expect(both.match(/## Tripwires/g)).toHaveLength(1);
		expect(both).toMatch(/- `package\.json`: [^\n]*\n- `factory\.json`: [^\n]*\n\n## Cost/);
		// one the section lists already is not listed twice
		expect(withTripwires(held, [...found, ...more], true)).toBe(both);
		expect(withTripwires(body, found, true)).toBe(withTripwires(body, found));
	});

	it('replaces the section a body holds, and an old two-field mark gains the field', () => {
		const again = withTripwires(
			withTripwires(body, found).replace(' tripwire=yes', ''),
			tripwires(branch(['factory.json']))
		);
		expect(again.match(/## Tripwires/g)).toHaveLength(1);
		expect(again).toContain('- `factory.json`');
		expect(again).not.toContain('- `package.json`');
		expect(again).toContain('complete=yes approved=yes tripwire=yes -->');
	});

	it('leaves a body as it is when it finds none', () => {
		expect(withTripwires(body, [])).toBe(body);
	});
});
