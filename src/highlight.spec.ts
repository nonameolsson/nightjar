import { describe, expect, it } from 'vitest';
import { highlight } from './highlight.js';

const span = (kind: string, text: string) => `<span class="tk-${kind}">${text}</span>`;

describe('highlight', () => {
	it('gives nothing for nothing', () => {
		expect(highlight('')).toBe('');
	});

	it('leaves plain text as it is, escaped', () => {
		expect(highlight('a < b && c')).toBe('a &#60; b &#38;&#38; c');
	});

	it('marks a string in each kind of quote', () => {
		expect(highlight(`"a" 'b' \`c\``)).toBe(
			`${span('string', '&#34;a&#34;')} ${span('string', '&#39;b&#39;')} ${span('string', '`c`')}`
		);
	});

	it('tells a JSON key from a value, only where it is told the text is JSON', () => {
		expect(highlight('"a": "b"', { keys: true })).toBe(
			`${span('key', '&#34;a&#34;')}: ${span('string', '&#34;b&#34;')}`
		);
		expect(highlight('"a": "b"')).toBe(
			`${span('string', '&#34;a&#34;')}: ${span('string', '&#34;b&#34;')}`
		);
	});

	it('marks a flag, only where it is asked to', () => {
		expect(highlight('run --from x-y -n', { flags: true })).toBe(
			`run ${span('flag', '--from')} x-y ${span('flag', '-n')}`
		);
		expect(highlight('run --from x-y -n')).toBe('run --from x-y -n');
	});

	it('keeps an escaped quote inside the string', () => {
		expect(highlight('"a \\" b" x')).toBe(`${span('string', '&#34;a \\&#34; b&#34;')} x`);
	});

	it('marks a comment in each style', () => {
		expect(highlight('x // one')).toBe(`x ${span('comment', '// one')}`);
		expect(highlight('x # two')).toBe(`x ${span('comment', '# two')}`);
		expect(highlight('x /* three */ y')).toBe(`x ${span('comment', '/* three */')} y`);
		expect(highlight('x <!-- four --> y')).toBe(`x ${span('comment', '&#60;!-- four --&#62;')} y`);
	});

	it('marks a number, in decimal, with a fraction and an exponent, and in hex', () => {
		expect(highlight('1 2.5 1e3 0xFF')).toBe(
			`${span('number', '1')} ${span('number', '2.5')} ${span('number', '1e3')} ${span('number', '0xFF')}`
		);
	});

	it('marks a keyword', () => {
		expect(highlight('const x = null')).toBe(
			`${span('keyword', 'const')} x = ${span('keyword', 'null')}`
		);
		expect(highlight('if true return')).toBe(
			`${span('keyword', 'if')} ${span('keyword', 'true')} ${span('keyword', 'return')}`
		);
	});

	it('does not mark a keyword inside a longer word, after a dot, or in a flag', () => {
		expect(highlight('iffy format my_if if-needed a.new --from')).toBe(
			'iffy format my_if if-needed a.new --from'
		);
	});

	it('does not mark digits inside a word', () => {
		expect(highlight('abc123 3d')).toBe('abc123 3d');
	});

	it('escapes <, & and quotes inside every kind', () => {
		expect(highlight('"<&\'>"')).toBe(span('string', '&#34;&#60;&#38;&#39;&#62;&#34;'));
		expect(highlight('// <b>&"\'')).toBe(span('comment', '// &#60;b&#62;&#38;&#34;&#39;'));
		expect(highlight('/* <&"\' */')).toBe(span('comment', '/* &#60;&#38;&#34;&#39; */'));
		expect(highlight('<!-- <&"\' -->')).toBe(
			span('comment', '&#60;!-- &#60;&#38;&#34;&#39; --&#62;')
		);
		// a number and a keyword hold no character that needs it, so their spans carry none
		expect(highlight('1<2 if<x')).toBe(
			`${span('number', '1')}&#60;${span('number', '2')} ${span('keyword', 'if')}&#60;x`
		);
		expect(highlight('<script>alert(1)</script>')).not.toContain('<script>');
	});

	it('keeps a comment marker inside a string as part of the string', () => {
		expect(highlight('"a // b" # c')).toBe(
			`${span('string', '&#34;a // b&#34;')} ${span('comment', '# c')}`
		);
		expect(highlight('"/* x */"')).toBe(span('string', '&#34;/* x */&#34;'));
	});

	it('keeps a quote inside a comment as part of the comment', () => {
		expect(highlight('// it\'s "x"')).toBe(span('comment', '// it&#39;s &#34;x&#34;'));
		expect(highlight('# "open')).toBe(span('comment', '# &#34;open'));
	});

	it('leaves a web address and a colour after a word unmarked as comments', () => {
		expect(highlight('open https://x.test/a')).toBe('open https://x.test/a');
		expect(highlight('a#b')).toBe('a#b');
	});

	it('does not take an apostrophe inside a word for a quote', () => {
		expect(highlight("don't stop")).toBe('don&#39;t stop');
	});

	it('runs a string left open to the end of its line only', () => {
		expect(highlight('x = "open\nreturn 1')).toBe(
			`x = ${span('string', '&#34;open')}\n${span('keyword', 'return')} ${span('number', '1')}`
		);
	});

	it('runs a block comment left open to the end of its line only', () => {
		expect(highlight('/* open\nreturn 1 */')).toBe(
			`${span('comment', '/* open')}\n${span('keyword', 'return')} ${span('number', '1')} */`
		);
	});

	it('never lets a token cross a line break', () => {
		const out = highlight('`a\nb`\n"c\nd"');
		for (const line of out.split('\n')) {
			expect(line.match(/<span/g)?.length ?? 0).toBe(line.match(/<\/span>/g)?.length ?? 0);
		}
	});

	it('highlights a command line', () => {
		expect(highlight('git commit -m "fix: a" --no-verify # now')).toBe(
			`git commit -m ${span('string', '&#34;fix: a&#34;')} --no-verify ${span('comment', '# now')}`
		);
	});
});
