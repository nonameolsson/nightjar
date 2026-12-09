import { describe, expect, it } from 'vitest';
import { markdown, plainText } from './markdown.js';

// an escaped `<` that opens a script tag
const TAG_LEFT = /&#60;\/?script\b/i;

describe('markdown', () => {
	it('renders headings, lists, nested lists, checkboxes, code and quotes', () => {
		const html = markdown(
			[
				'# One',
				'###### Six',
				'',
				'1. first',
				'2. second',
				'   - inner',
				'- [ ] todo',
				'- [x] done',
				'',
				'```html',
				'<b>kept as text</b>',
				'```',
				'',
				'> quoted `<i>`',
				'',
				'Use `npm test` and _care_.'
			].join('\n')
		);
		expect(html).toContain('<h3>One</h3><h6>Six</h6>');
		expect(html).toContain('<ol><li>first</li><li>second<ul><li>inner</li></ul></li></ol>');
		expect(html).toContain(
			'<ul><li class="task"><input type="checkbox" disabled> todo</li><li class="task"><input type="checkbox" disabled checked> done</li></ul>'
		);
		expect(html).toContain('<pre><code>&#60;b&#62;kept as text&#60;/b&#62;</code></pre>');
		expect(html).toContain('<blockquote><p>quoted <code>&#60;i&#62;</code></p></blockquote>');
		expect(html).toContain('<p>Use <code>npm test</code> and <em>care</em>.</p>');
	});

	it('highlights a fenced block, still escaped, with raw HTML inside it kept as text', () => {
		expect(markdown('```js\nconst a = "<b>"; // <script>x</script>\n```')).toBe(
			'<pre><code><span class="tk-keyword">const</span> a = <span class="tk-string">&#34;&#60;b&#62;&#34;</span>; <span class="tk-comment">// &#60;script&#62;x&#60;/script&#62;</span></code></pre>'
		);
	});

	it('links only web addresses, and reaches no emphasis into one', () => {
		expect(markdown('[ADR](https://example.com/a_b_c*d*)')).toBe(
			'<p><a class="ext" href="https://example.com/a_b_c*d*" target="_blank" rel="noreferrer noopener">ADR</a></p>'
		);
		expect(markdown('[x](data:text/html,hi) [y]("onclick=1)')).toBe('<p>x y</p>');
	});

	it('strips raw HTML but keeps it as text inside code', () => {
		expect(markdown('a <b onclick="x()">b</b> `<b>` <!-- gone -->')).toBe(
			'<p>a b <code>&#60;b&#62;</code></p>'
		);
	});

	it('leaves no tag behind however deep the nesting', () => {
		// each pass takes out one level, so a bounded loop would leave a tag behind
		const depth = 40;
		const nested = `${'<'.repeat(depth)}${'script>'.repeat(depth)}alert(1)`;
		expect(markdown(nested)).not.toMatch(TAG_LEFT);
	});

	it('drops the private-use characters it marks with, so text cannot put a tag through them', () => {
		const marks = [0xe000, 0xe001, 0xe002, 0xe003, 0xe004].map((c) => String.fromCharCode(c));
		expect(markdown(`a${marks.join('')}b **c**`)).toBe('<p>ab <strong>c</strong></p>');
	});
});

describe('plainText', () => {
	it('drops emphasis, backticks, heading hashes, list and quote markers, and keeps a link’s label', () => {
		expect(
			plainText(
				[
					'# Title #',
					'**bold** and _soft_ and `a*b*c`',
					'1. first',
					'- [ ] second',
					'> quoted [site](https://example.com)',
					'---'
				].join('\n')
			)
		).toBe('Title\nbold and soft and a*b*c\nfirst\nsecond\nquoted site');
	});

	it('keeps the code of a fenced block without its fences, and drops raw HTML', () => {
		expect(plainText('Run:\n```sh\nnpm test **now**\n```\n<b onclick="x()">hi</b>')).toBe(
			'Run:\nnpm test **now**\nhi'
		);
	});

	it('is empty for no text', () => {
		expect(plainText('')).toBe('');
	});
});
