import { describe, expect, it } from 'vitest';
import { serverValues } from './browser-script.js';
import {
	escape,
	headScriptElement,
	html,
	joinHtml,
	scriptElement,
	splitHtml,
	styleElement,
	withPlaces,
	withSessions,
	type Html
} from './html.js';
import { withTokens } from './stylesheet.js';

describe('html', () => {
	it('joins its parts as a template literal does, a number as its digits', () => {
		const name = escape('Saved filters');
		expect(html`<b>${name}</b> ${3}`).toBe('<b>Saved filters</b> 3');
		expect(html`<i>${''}</i>`).toBe('<i></i>');
		expect(html``).toBe('');
	});

	it('joins an array with nothing between its items, at any depth', () => {
		const items = ['a', 'b'].map((t) => html`<li>${escape(t)}</li>`);
		expect(html`<ul>${items}</ul>`).toBe('<ul><li>a</li><li>b</li></ul>');
		expect(html`${[html`x`, [html`y`, [3]]]}`).toBe('xy3');
	});

	it('takes no text: a string from outside the program is a type error until escaped', () => {
		const title: string = 'CSV <export>';
		// @ts-expect-error -- text must go through escape
		const unsafe = html`<b>${title}</b>`;
		expect(unsafe).toBe('<b>CSV <export></b>');
		expect(html`<b>${escape(title)}</b>`).toBe('<b>CSV &#60;export&#62;</b>');
	});

	it('takes a string the program wrote itself: a literal, or a union of literals such as a class name', () => {
		const state = ['pull', 'merged'][0] === 'pull' ? 'pull' : 'merged';
		expect(html`<p class="${state}">${'<b>no spec</b>'}</p>`).toBe(
			'<p class="pull"><b>no spec</b></p>'
		);
		const missing: { maybe?: Html } = {};
		// @ts-expect-error -- nothing is not markup: say what goes there instead
		expect(html`${missing.maybe}`).toBe('undefined');
	});

	it('is a string at run time, so it goes wherever a string goes', () => {
		const h: Html = html`<p>${escape('a & b')}</p>`;
		const s: string = h;
		expect(typeof h).toBe('string');
		expect(s.length).toBe(16);
	});
});

describe('escape', () => {
	it('writes each character that could open a tag, end an attribute or start an entity as a reference', () => {
		expect(escape(`<a href="x" title='y'>&</a>`)).toBe(
			'&#60;a href=&#34;x&#34; title=&#39;y&#39;&#62;&#38;&#60;/a&#62;'
		);
		expect(escape('plain text')).toBe('plain text');
	});
	it('takes no markup, so nothing is escaped twice', () => {
		const time = html`<time>07:40</time>`;
		// @ts-expect-error -- markup is not text: it would show its tags
		expect(escape(time)).toBe('&#60;time&#62;07:40&#60;/time&#62;');
	});
});

describe('joinHtml', () => {
	it('joins markup with markup between', () => {
		expect(joinHtml([html`<b>1</b>`, html`<b>2</b>`], html`<br>`)).toBe('<b>1</b><br><b>2</b>');
		expect(joinHtml([html`a`, html`b`])).toBe('ab');
		expect(joinHtml([])).toBe('');
	});
});

describe('splitHtml', () => {
	it('splits markup at a marker, each piece markup', () => {
		const pieces: Html[] = splitHtml(html`<b>1</b><!--m--><i>2</i>`, html`<!--m-->`);
		expect(pieces).toEqual(['<b>1</b>', '<i>2</i>']);
		expect(splitHtml(html`<b>1</b>`, html`<!--m-->`)).toEqual(['<b>1</b>']);
	});
});

describe('withPlaces', () => {
	it('leads each link to a place on its own page elsewhere, and leaves other links and text', () => {
		const whole = html`<a class="x" href="#build-2">2</a><a href="/docs#a">d</a>${escape(' href="#b"')}`;
		expect(withPlaces(whole, (name) => html`href="/f?part=${escape(name)}" data-go`)).toBe(
			'<a class="x" href="/f?part=build-2" data-go>2</a><a href="/docs#a">d</a> href=&#34;#b&#34;'
		);
	});
});

describe('withSessions', () => {
	it('leads each link to a Session elsewhere, at its line, and leaves two tries compared and text', () => {
		const whole = html`<a class="x" href="/sessions/s-1?from=fleet#call-3">1</a><a href="/sessions/s_2">2</a><a href="/sessions/s-1?with=s_2">3</a>${escape(' href="/sessions/s-1"')}`;
		const to = (id: string, line: string | null) =>
			html`data-to="${escape(`${id} ${line ?? '-'}`)}"`;
		expect(withSessions(whole, to)).toBe(
			'<a class="x" data-to="s-1 call-3">1</a><a data-to="s_2 -">2</a><a href="/sessions/s-1?with=s_2">3</a> href=&#34;/sessions/s-1&#34;'
		);
	});
});

describe('scriptElement', () => {
	it('inlines a script in an element of its own, and nothing in it can end the element early', () => {
		const js = serverValues({ a: '</script><b>', b: '</SCRIPT >' });
		expect(scriptElement(js)).toBe(
			'<script>const a = "<\\/script><b>";\nconst b = "<\\/SCRIPT >";\n</script>'
		);
		expect(scriptElement(serverValues({ less: 'a < b' }))).toBe(
			'<script>const less = "a < b";\n</script>'
		);
	});

	it('takes no text: only src/browser-script.ts makes a Script', () => {
		const text: string = 'alert(1)';
		// never run: the call is here for the type checker, which refuses it
		// @ts-expect-error -- a string is not a Script
		const refused = () => scriptElement(text);
		expect(refused).toBeTypeOf('function');
	});
});

describe('headScriptElement', () => {
	it('marks the head’s script apart from the body’s, and nothing in it can end the element early', () => {
		expect(headScriptElement(serverValues({ a: '</script>' }))).toBe(
			'<script data-head>const a = "<\\/script>";\n</script>'
		);
	});
});

describe('styleElement', () => {
	it('inlines a stylesheet in an element of its own, and nothing in it can end the element early', () => {
		const out = styleElement(withTokens('p::after { content: "</style><b>"; }'));
		expect(out).toMatch(/^<style>\n:root \{ color-scheme: light;/);
		expect(out).toContain('p::after { content: "<\\/style><b>"; }</style>');
		expect(out.match(/<\/style>/g)).toHaveLength(1);
	});

	it('takes no text: only src/stylesheet.ts makes a Stylesheet', () => {
		const text: string = 'body { color: red; }';
		// never run: the call is here for the type checker, which refuses it
		// @ts-expect-error -- a string is not a Stylesheet
		const refused = () => styleElement(text);
		expect(refused).toBeTypeOf('function');
	});
});
