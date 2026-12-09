// Tracker text, and the Coding agent's words on the Session page, as the page shows them: a small Markdown subset (headings, lists, checkboxes, code, quotes, links), with raw HTML stripped and every other character escaped, so a body can never put markup, a script or an event handler on the page. A fenced block's code is highlighted (src/highlight.ts). `plainText` is the same text with its markers dropped, for a preview.

import { highlight } from './highlight.js';
import { escape, html, joinHtml, type Html } from './html.js';

const FENCE = /^\s*(`{3,}|~{3,})/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const RULE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;
const TASK = /^\[([ xX])\]\s+(.*)$/;
// an element whose content is code or hidden text, dropped with its tag
const DROPPED =
	/<(script|style|iframe|object|embed|template|noscript|textarea|title|xmp|svg|math)\b(?:"[^"]*"|'[^']*'|[^'">])*>[\s\S]*?<\/\1\s*>/gi;
// a tag, its quoted attributes read whole so a `>` inside one cannot end it early
const TAG = /<\/?[a-zA-Z](?:"[^"]*"|'[^']*'|[^'">])*>/g;
const COMMENT = /<!--[\s\S]*?(?:-->|$)/g;
// a code span, which keeps what it holds as text
const CODE_SPAN = /(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g;

// A stand-in for a piece kept aside while the text around it is worked on: a private-use character, never in the text itself, as `markdown` and `inline` drop it.
const HOLD = String.fromCharCode(0xe000);
const held = (n: number) => `${HOLD}${String(n)}${HOLD}`;
const HELD = new RegExp(`${HOLD}(\\d+)${HOLD}`, 'g');
// The tags emphasis puts in, each a private-use character of its own while the text is worked on, so the rules that follow read it as they would read the tag: neither a word character nor a space.
const MARK = {
	strong: String.fromCharCode(0xe001),
	unstrong: String.fromCharCode(0xe002),
	em: String.fromCharCode(0xe003),
	unem: String.fromCharCode(0xe004)
} as const;
const MARKED: Readonly<Record<string, Html>> = {
	[MARK.strong]: html`<strong>`,
	[MARK.unstrong]: html`</strong>`,
	[MARK.em]: html`<em>`,
	[MARK.unem]: html`</em>`
};
// a held link or a mark, where the text is turned into markup
const PLACED = new RegExp(`${HOLD}(\\d+)${HOLD}|[${Object.values(MARK).join('')}]`, 'g');
// the private-use characters a hold and the marks are written with, which the text itself never keeps
const unheld = (text: string) => text.replace(/[\uE000-\uE004]/g, '');

// HTML out of prose, outside its code spans; again until nothing changes, so `<<b>script>` cannot leave a tag behind however deep it is nested. A pass only takes characters out, so the loop ends.
function stripHtml(prose: string): string {
	let text = prose;
	let before: string;
	do {
		before = text;
		text = text.replace(COMMENT, '');
		const spans: string[] = [];
		text = text
			.replace(CODE_SPAN, (span) => {
				spans.push(span);
				return held(spans.length - 1);
			})
			.replace(DROPPED, '')
			.replace(TAG, '')
			.replace(HELD, (_, n: string) => spans[Number(n)] ?? '');
	} while (text !== before);
	return text;
}

// The text with HTML stripped from everything but its fenced code blocks.
function withoutHtml(text: string): string {
	const out: string[] = [];
	let prose: string[] = [];
	let fence: string | null = null;
	const flush = () => {
		if (prose.length > 0) out.push(...stripHtml(prose.join('\n')).split('\n'));
		prose = [];
	};
	for (const line of text.split('\n')) {
		const f = FENCE.exec(line)?.[1];
		if (fence === null && f !== undefined) {
			flush();
			fence = f;
			out.push(line);
		} else if (fence !== null) {
			out.push(line);
			if (f !== undefined && f[0] === fence[0] && f.length >= fence.length) fence = null;
		} else prose.push(line);
	}
	flush();
	return out.join('\n');
}

// only a web address may be a link; a `javascript:` or `data:` one stays text
const safeHref = (href: string) => /^https?:\/\//i.test(href);

// Text with its marks and its kept-aside links as markup, and every other character escaped.
function marked(text: string, links: readonly Html[] = []): Html {
	const parts: Html[] = [];
	let at = 0;
	for (const m of text.matchAll(PLACED)) {
		const n = m[1];
		parts.push(
			escape(text.slice(at, m.index)),
			n === undefined ? (MARKED[m[0]] ?? html``) : (links[Number(n)] ?? html``)
		);
		at = m.index + m[0].length;
	}
	parts.push(escape(text.slice(at)));
	return joinHtml(parts);
}

// Emphasis and links on text; a link is kept aside, so emphasis never reaches into its address.
function emphasis(text: string): Html {
	const links: Html[] = [];
	const kept = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label: string, href: string) => {
		const shown = marked(strong(label));
		links.push(
			safeHref(href)
				? html`<a class="ext" href="${escape(href)}" target="_blank" rel="noreferrer noopener">${shown}</a>`
				: shown
		);
		return held(links.length - 1);
	});
	return marked(strong(kept), links);
}

// Strong and emphasised words, as marks.
function strong(text: string): string {
	return text
		.replace(/\*\*(?=\S)([^*]*?\S)\*\*/g, `${MARK.strong}$1${MARK.unstrong}`)
		.replace(/__(?=\S)([^_]*?\S)__/g, `${MARK.strong}$1${MARK.unstrong}`)
		.replace(/(^|[^*\w])\*(?=\S)([^*]*?\S)\*(?![*\w])/g, `$1${MARK.em}$2${MARK.unem}`)
		.replace(/(^|[^_\w])_(?=\S)([^_]*?\S)_(?![_\w])/g, `$1${MARK.em}$2${MARK.unem}`);
}

// One line or paragraph of text as inline HTML: code spans first, as nothing inside one is Markdown.
export function inline(line: string): Html {
	const text = unheld(line);
	const parts: Html[] = [];
	let at = 0;
	for (const m of text.matchAll(CODE_SPAN)) {
		parts.push(
			emphasis(text.slice(at, m.index)),
			html`<code>${escape((m[2] ?? '').trim())}</code>`
		);
		at = m.index + m[0].length;
	}
	parts.push(emphasis(text.slice(at)));
	return joinHtml(parts);
}

// One line of prose with its Markdown markers dropped: code spans kept as their text, a link as its label, emphasis without its stars and underscores.
function plainInline(line: string): string {
	const parts: string[] = [];
	let at = 0;
	const prose = (text: string) =>
		unheld(strong(text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label: string) => label)));
	for (const m of line.matchAll(CODE_SPAN)) {
		parts.push(prose(line.slice(at, m.index)), (m[2] ?? '').trim());
		at = m.index + m[0].length;
	}
	parts.push(prose(line.slice(at)));
	return parts.join('');
}

// Markdown as plain sentences, for a preview: what `markdown` would show, as text with no markers. A fenced block keeps its code and loses its fences, a heading its hashes, a list item its bullet or number and its checkbox, a quote its `>`, and a rule is dropped. Raw HTML is dropped as in `markdown`. The result is text, not markup: the caller escapes it.
export function plainText(source: string): string {
	const lines = withoutHtml(unheld(source).replace(/\r\n?/g, '\n')).split('\n');
	const out: string[] = [];
	let fence: string | null = null;
	for (const line of lines) {
		const f = FENCE.exec(line)?.[1];
		if (fence !== null) {
			if (f !== undefined && f[0] === fence[0] && f.length >= fence.length) fence = null;
			else out.push(line);
			continue;
		}
		if (f !== undefined) {
			fence = f;
			continue;
		}
		if (RULE.test(line)) continue;
		const heading = HEADING.exec(line);
		if (heading !== null) {
			out.push(plainInline(heading[2] ?? ''));
			continue;
		}
		const item = ITEM.exec(line);
		if (item !== null) {
			const text = item[3] ?? '';
			out.push(plainInline(TASK.exec(text)?.[2] ?? text));
			continue;
		}
		out.push(plainInline(QUOTE.exec(line)?.[1] ?? line.trim()));
	}
	return out.join('\n').trim();
}

interface OpenList {
	readonly indent: number;
	readonly tag: 'ul' | 'ol';
}

// Markdown as HTML, safe to set as a page's markup: Tracker text is untrusted (docs/adr/0009).
export function markdown(source: string, depth = 0): Html {
	const lines = withoutHtml(unheld(source).replace(/\r\n?/g, '\n')).split('\n');
	const out: Html[] = [];
	let paragraph: string[] = [];
	const lists: OpenList[] = [];
	// a blank line inside a list: the next line goes on only when indented under its item
	let gap = false;
	const endParagraph = () => {
		if (paragraph.length > 0) out.push(html`<p>${inline(paragraph.join(' '))}</p>`);
		paragraph = [];
	};
	const closeLists = (to = 0) => {
		while (lists.length > to) out.push(html`</li></${lists.pop()?.tag ?? 'ul'}>`);
	};
	const endBlock = () => {
		endParagraph();
		closeLists();
		gap = false;
	};
	for (let i = 0; i < lines.length; i += 1) {
		const line = lines[i] ?? '';
		const fence = FENCE.exec(line)?.[1];
		if (fence !== undefined) {
			endBlock();
			const code: string[] = [];
			for (i += 1; i < lines.length; i += 1) {
				const close = FENCE.exec(lines[i] ?? '')?.[1];
				if (close !== undefined && close[0] === fence[0] && close.length >= fence.length) break;
				code.push(lines[i] ?? '');
			}
			// the highlighter escapes the code and adds only its token spans, so raw HTML in a block stays text
			out.push(html`<pre><code>${highlight(code.join('\n'))}</code></pre>`);
			continue;
		}
		if (line.trim() === '') {
			endParagraph();
			if (lists.length > 0) gap = true;
			continue;
		}
		const heading = HEADING.exec(line);
		if (heading !== null) {
			endBlock();
			// the panel's own title is its top heading, so a body's headings sit beneath it
			const level = Math.min(6, (heading[1]?.length ?? 1) + 2);
			out.push(html`<h${level}>${inline(heading[2] ?? '')}</h${level}>`);
			continue;
		}
		if (RULE.test(line)) {
			endBlock();
			out.push(html`<hr>`);
			continue;
		}
		const item = ITEM.exec(line);
		if (item !== null) {
			endParagraph();
			const indent = (item[1] ?? '').replace(/\t/g, '    ').length;
			const tag = /\d/.test(item[2] ?? '') ? 'ol' : 'ul';
			gap = false;
			// close the lists deeper than this item, and one of the other kind at its depth
			const deeper = (l: OpenList) => l.indent > indent || (l.indent === indent && l.tag !== tag);
			while (lists.length > 0 && deeper(lists.at(-1) ?? { indent, tag })) {
				closeLists(lists.length - 1);
			}
			const same = lists.at(-1);
			if (same !== undefined && same.indent === indent) out.push(html`</li>`);
			else {
				lists.push({ indent, tag });
				out.push(html`<${tag}>`);
			}
			const text = item[3] ?? '';
			const task = TASK.exec(text);
			const box = task?.[1] === ' ' ? 'disabled' : 'disabled checked';
			out.push(
				task === null
					? html`<li>${inline(text)}`
					: html`<li class="task"><input type="checkbox" ${box}> ${inline(task[2] ?? '')}`
			);
			continue;
		}
		const quote = QUOTE.exec(line);
		if (quote !== null && depth < 4) {
			endBlock();
			const quoted = [quote[1] ?? ''];
			while (i + 1 < lines.length) {
				const next = QUOTE.exec(lines[i + 1] ?? '');
				if (next === null) break;
				quoted.push(next[1] ?? '');
				i += 1;
			}
			out.push(html`<blockquote>${markdown(quoted.join('\n'), depth + 1)}</blockquote>`);
			continue;
		}
		if (lists.length > 0) {
			// text under an item goes on with it; after a blank line, only when indented under it
			const indent = /^\s*/.exec(line)?.[0].length ?? 0;
			if (!gap || indent > (lists.at(-1)?.indent ?? 0)) {
				out.push(html` ${inline(line.trim())}`);
				gap = false;
				continue;
			}
			closeLists();
			gap = false;
		}
		paragraph.push(line.trim());
	}
	endBlock();
	return joinHtml(out);
}
