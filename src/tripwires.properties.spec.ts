import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import { GUARDED_PATTERNS } from './guarded-lines.js';
import { tripwireLine, tripwires, withTripwires, type Tripwire } from './tripwires.js';

const TEST_FILE = 'src/list.spec.ts';
const CODE_FILE = 'src/helpers.ts';

// The pattern one added line of `file` trips on, or null.
const trippedBy = (file: string, text: string): string | null => {
	const [found] = tripwires({
		changed: [{ file, content: 'id' }],
		added: [{ file, line: 1, text }],
		texts: [],
		rules: [],
		globs: [],
		shown: []
	});
	return found?.kind === 'pattern' ? found.pattern : null;
};
const file = fc.constantFrom(TEST_FILE, CODE_FILE);

// Pieces that lines of code are made of, the ones that confuse a reader of quotes among them
const PIECES = [
	...GUARDED_PATTERNS,
	...[`'`, `"`, '`', '\\', '/', '*', '/*', '*/', '//', '(', ')', '[', ']', '{', '}', '<', '>'],
	...['it', 'test', 'describe', 'queue', 's', '.', '?.', ',', ';', ':', '=', ' ', '\t', '${', 'é'],
	...['🌙', '\u2028', '\r']
];
const soup = fc.oneof(
	fc.array(fc.constantFrom(...PIECES), { maxLength: 30 }).map((p) => p.join('')),
	fc.string({ unit: 'binary', maxLength: 40 })
);

// A string literal as written in code, holding any text
const literal = fc
	.tuple(fc.constantFrom(`'`, `"`, '`'), soup)
	.map(([q, s]) => `${q}${s.replaceAll('\\', '\\\\').replaceAll(q, `\\${q}`)}${q}`);

// A regex literal whose quotes stand alone, as `/["']/g`
const regex = fc
	.array(fc.constantFrom(`'`, `"`, '`', `\\'`, '["\'`]', '[/]', 'a', ' ', '\\/', '.*'), {
		minLength: 1,
		maxLength: 6
	})
	.map((p) => `/${p.join('').replace(/^[ *]/, 'a')}/g`);

// Text with no guarded pattern, for the places a line's reader does not leave out
const unguarded = soup.map((s) => GUARDED_PATTERNS.reduce((t, p) => t.replaceAll(p, ' '), s));

const quotingComment = literal.map((l) => `/* ${l.replaceAll('*/', '* /')} */`);

// A statement that skips and quiets nothing as code, whatever its quotes hold
const harmless = fc.oneof(
	quotingComment,
	literal.map((l) => `const a = ${l};`),
	literal.map((l) => `log(${l});`),
	fc.tuple(literal, literal).map(([a, b]) => `list = [${a}, ${b}];`),
	unguarded.map((s) => `/* ${s.replaceAll('*/', '* /')} */`),
	regex.map((r) => `const re = ${r};`),
	regex.map((r) => `name.replace(${r}, "");`),
	unguarded.map((s) => `sql\`${s.replaceAll('\\', '\\\\').replaceAll('`', '\\`')}\`;`),
	fc.constantFrom("/* it's flaky */", 'x = a / b;')
);
const before = fc.array(harmless, { maxLength: 4 }).map((s) => s.map((x) => `${x} `).join(''));

// What skips a test or quiets a check, written as code
const REAL = [
	["it.skip('sorts', () => {", '.skip('],
	['describe.only("a")', '.only('],
	['test.skip(`a`)', '.skip('],
	["xit('a')", 'xit('],
	['t.Skip("flaky")', 't.Skip'],
	['// eslint-disable-next-line no-console', 'eslint-disable'],
	['/* eslint-disable */', 'eslint-disable'],
	["// @ts-ignore it's wrong", '@ts-ignore'],
	['// @ts-expect-error "x"', '@ts-expect-error']
] as const;

const name = fc.constantFrom('it', 'test', 'describe', 'suite', 'context', 'bench');
const call = fc
	.tuple(fc.array(literal, { maxLength: 2 }), fc.nat(20))
	.map(([args, deep]) => `(${'rows('.repeat(deep)}${args.join(', ')}${')'.repeat(deep)})`);
const part = fc.oneof(
	fc.constantFrom(
		'.each',
		'.concurrent',
		'?.describe',
		'[0]',
		'["a b"]',
		'.each`a | b`',
		'.each``'
	),
	call.map((c) => `.each${c}`),
	fc
		.constantFrom('', '<Row>', '<[string, number]>', '<Map<string, Row>>')
		.chain((generic) => call.map((c) => `.each${generic}${c}`))
);
const grouped = name.chain((n) =>
	fc.constantFrom(`(${n} as any)`, `(ok ? ${n} : queue)`, `((${n}))`, `(a < b ? queue : ${n})`)
);
const chain = fc
	.tuple(
		fc.oneof(name, grouped),
		fc.array(part, { maxLength: 4 }),
		fc.constantFrom('.skip(', '.only(', '?.skip(')
	)
	.map(([head, parts, end]) => `${head}${parts.join('')}${end}`);

// A name that is not a test function's, the ones that end or start like one among them
const own = fc
	.constantFrom('queue', 'signedOut', 'submit', 'commit', 'items', '$it', '_test', 'context2', 'o')
	.chain((head) =>
		fc
			.array(fc.constantFrom('.signedOut', '?.queue', '()', '[0]', '.submit()'), { maxLength: 3 })
			.map((rest) => `${head}${rest.join('')}`)
	);

// a file name, and the added line a pattern Tripwire quotes: whatever one line of a diff can hold
const named = fc.oneof(
	fc.constantFrom('a.spec.ts', 'docs/a b.ts', '$&.ts', '## Tripwires', 'é.ts'),
	fc.stringMatching(/^[\w $&#<!>.-]{1,20}$/)
);
const quoted = fc.oneof(
	fc.constantFrom('it.skip(', '$& $1', '<!-- x -->', '## Cost', 'x'.repeat(200)),
	fc.string({ unit: 'binary', maxLength: 40 }).map((s) => s.replaceAll('\n', ' '))
);
const tripwire: fc.Arbitrary<Tripwire> = fc.oneof(
	fc.record({
		kind: fc.constant('path' as const),
		file: named,
		content: fc.constant('id'),
		guard: fc.constantFrom('check' as const, 'workflow' as const, 'repo' as const)
	}),
	fc.record({
		kind: fc.constant('pattern' as const),
		file: named,
		content: fc.constant('id'),
		line: fc.nat(1000),
		text: quoted,
		pattern: fc.constantFrom(...GUARDED_PATTERNS)
	})
);
const some = fc.array(tripwire, { minLength: 1, maxLength: 4 });
// what a draft's body holds around the section: a summary before it, and the Cost section or a mark after it
const bodies = fc
	.tuple(
		fc.constantFrom('', 'Summary', '## What\n\nText'),
		fc.constantFrom('', '\n\n## Cost\n\n$1', '\n\n<!-- nightjar-feature: 1 -->')
	)
	.map(([before, after]) => `${before}${after}`);

// The lines of a body that are not blank
const linesOf = (body: string) => body.split('\n').filter((l) => l !== '');

describe("a draft's Tripwires section, while its own Tripwires still wait on a person", () => {
	it('keeps every line it listed, lists each new one once, and adds nothing twice', async () => {
		await holds(
			fc.property(bodies, some, some, (body, first, more) => {
				const listed = withTripwires(body, first);
				const got = withTripwires(listed, more, true);
				const lines = linesOf(got);
				const before = linesOf(listed);
				for (const line of before) expect(lines).toContain(line);
				const added = [...new Set(more.map(tripwireLine))].filter((l) => !before.includes(l));
				for (const line of added) expect(lines).toContain(line);
				const twice = withTripwires(got, more, true);
				expect(twice).toBe(got);
				expect(lines.filter((l) => l === '## Tripwires')).toHaveLength(1);
			})
		);
	});
});

describe('a guarded pattern', () => {
	it('trips where it is written as code, whatever stands before it on the line', async () => {
		await holds(
			fc.property(file, before, fc.constantFrom(...REAL), (to, lead, [real, pattern]) => {
				expect(trippedBy(to, `${lead}${real}`)).toBe(pattern);
			})
		);
	});

	it('trips on nothing that stands only inside quotes, those in a comment too, regexes aside', async () => {
		const quoting = fc.oneof(
			quotingComment,
			literal.map((l) => `const a = ${l};`),
			literal.map((l) => `text: ${l},`),
			literal.map((l) => `log(1, ${l});`),
			fc.constant("/* it's flaky */")
		);
		await holds(
			fc.property(file, fc.array(quoting, { maxLength: 5 }), (to, statements) => {
				expect(trippedBy(to, statements.join(' '))).toBeNull();
			})
		);
	});

	it('trips outside a test file after a test function, through whatever is chained between', async () => {
		await holds(
			fc.property(chain, literal, (head, title) => {
				expect(trippedBy(CODE_FILE, `\t${head}${title}, fn);`)).toMatch(/^\.(skip|only)\($/);
			})
		);
	});

	it("does not take the code's own method for a test's outside a test file", async () => {
		await holds(
			fc.property(own, fc.constantFrom('.skip(', '.only('), literal, (receiver, method, arg) => {
				expect(trippedBy(CODE_FILE, `\tif (ok) ${receiver}${method}${arg});`)).toBeNull();
			})
		);
	});

	it('answers for any line, with a pattern the line holds', async () => {
		await holds(
			fc.property(file, soup, (to, text) => {
				const pattern = trippedBy(to, text);
				if (pattern !== null) expect(text).toContain(pattern);
			})
		);
	});
});
