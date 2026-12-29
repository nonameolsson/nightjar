// An Article's blocks as HTML, for the docs site (scripts/site/build.ts) and the Handbook in `nightjar ui` (src/ui-handbook.ts) alike. Where each link goes and how a `nightjar ui` picture shows are the page's to say: the site serves its own copy of a picture, the Handbook links to the site's.
import { highlight } from '../highlight.js';
import { escape, html, joinHtml, type Html } from '../html.js';
import { plain, type Block, type Inline, type ListItem } from './reader.js';
import type { Term } from './terms.js';

// Turns a link's target into the address the page links to, or fails with the line it is on.
export type Resolve = (href: string, line: number) => string;

export type PictureBlock = Extract<Block, { kind: 'picture' }>;
export type CodeBlock = Extract<Block, { kind: 'code' }>;

export interface Render {
	readonly resolve: Resolve;
	// a `nightjar ui` picture, as this page shows it
	readonly picture: (b: PictureBlock) => Html;
	// what a link adds after its address, such as opening another site in a tab of its own; nothing unless given
	readonly linkAttrs?: (href: string) => Html;
	// what a list item adds to its tag, such as the id the site gives a term's definition; nothing unless given
	readonly itemAttrs?: (item: ListItem) => Html;
	// code in a line of text as this page shows it, such as with places it may break; as written unless given
	readonly inlineCode?: (text: string) => Html;
	// a block of code as this page shows it, such as in a box with a Copy button; a plain `<pre>` unless given
	readonly code?: (b: CodeBlock) => Html;
	// what holds a table, such as a box that scrolls sideways; nothing unless given
	readonly table?: (table: Html) => Html;
}

export function inlineHtml(items: readonly Inline[], r: Render): Html {
	return joinHtml(
		items.map((i) => {
			switch (i.kind) {
				case 'text':
					return escape(i.text);
				case 'code':
					return html`<code>${r.inlineCode?.(i.text) ?? escape(i.text)}</code>`;
				case 'strong':
					return html`<strong>${inlineHtml(i.children, r)}</strong>`;
				case 'emphasis':
					return html`<em>${inlineHtml(i.children, r)}</em>`;
				case 'link': {
					const href = r.resolve(i.href, i.line);
					const more = r.linkAttrs?.(href) ?? '';
					return html`<a href="${escape(href)}"${more === '' ? '' : html` ${more}`}>${inlineHtml(i.children, r)}</a>`;
				}
			}
		})
	);
}

const ALIGN = { left: 'left', center: 'center', right: 'right' } as const;
const cellStyle = (align: 'left' | 'center' | 'right' | null) =>
	align === null ? '' : html` style="text-align: ${ALIGN[align]}"`;

// The languages whose code is highlighted: not `text`, which is what a command prints, nor `markdown`, whose `#` heading is no comment.
const HIGHLIGHTED: ReadonlySet<string> = new Set(['json', 'js', 'ts', 'bash', 'sh', 'yaml']);

/** What a block of code's `<pre>` holds. */
export const codeHtml = (b: CodeBlock): Html =>
	html`<code${b.lang === '' ? '' : html` class="language-${escape(b.lang)}"`}>${HIGHLIGHTED.has(b.lang) ? highlight(b.code, { keys: b.lang === 'json', flags: b.lang === 'bash' || b.lang === 'sh' }) : escape(b.code)}</code>`;

// A box's name, which its icon stands beside: the stylesheet draws the icon by the box's class.
const CALLOUT_NAMES = { note: 'Note', tip: 'Tip', warning: 'Warning' } as const;

function blockHtml(b: Block, r: Render): Html {
	switch (b.kind) {
		case 'heading':
			// the heading is named by its words alone, so a screen reader's list of headings does not say each twice; its link keeps a name of its own
			return html`<h${b.level} id="${escape(b.anchor)}" aria-label="${escape(plain(b.text))}">${inlineHtml(b.text, r)}<a class="anchor" href="#${escape(b.anchor)}" aria-label="Link to ${escape(plain(b.text))}">#</a></h${b.level}>`;
		case 'paragraph':
			return html`<p>${inlineHtml(b.text, r)}</p>`;
		case 'code':
			return r.code?.(b) ?? html`<pre>${codeHtml(b)}</pre>`;
		case 'quote':
			if (b.callout !== undefined)
				return html`<div class="callout callout-${b.callout}" role="note"><p class="callout-name">${CALLOUT_NAMES[b.callout]}</p>${blocksHtml(b.blocks, r)}</div>`;
			return html`<blockquote>${blocksHtml(b.blocks, r)}</blockquote>`;
		case 'details':
			return html`<details><summary>${escape(b.summary)}</summary>${blocksHtml(b.blocks, r)}</details>`;
		case 'image':
			return html`<p><img src="${escape(r.resolve(b.src, b.line))}" alt="${escape(b.alt)}"></p>`;
		case 'picture':
			return r.picture(b);
		case 'table': {
			const row = (cells: readonly (readonly Inline[])[], tag: 'th' | 'td') =>
				html`<tr>${cells.map((c, k) => html`<${tag}${cellStyle(b.align[k] ?? null)}>${inlineHtml(c, r)}</${tag}>`)}</tr>`;
			const table = html`<table><thead>${row(b.head, 'th')}</thead><tbody>${b.rows.map((rw) => row(rw, 'td'))}</tbody></table>`;
			return r.table?.(table) ?? table;
		}
		case 'list': {
			const items = b.items.map((item) => {
				const [only] = item.blocks;
				// an item that is one paragraph shows its text alone, as GitHub shows a tight list
				const body =
					item.blocks.length === 1 && only?.kind === 'paragraph'
						? inlineHtml(only.text, r)
						: blocksHtml(item.blocks, r);
				const more = r.itemAttrs?.(item) ?? '';
				const attrs = more === '' ? '' : html` ${more}`;
				if (item.task === null) return html`<li${attrs}>${body}</li>`;
				const box = item.task === 'done' ? ' checked' : '';
				return html`<li class="task"${attrs}><input type="checkbox" disabled${box}> ${body}</li>`;
			});
			return b.ordered
				? html`<ol${b.start === 1 ? '' : html` start="${b.start}"`}>${items}</ol>`
				: html`<ul>${items}</ul>`;
		}
	}
}

export const blocksHtml = (list: readonly Block[], r: Render): Html =>
	joinHtml(
		list.map((b) => blockHtml(b, r)),
		html`\n`
	);

// A term's link as the page resolved it: the dictionary's page, then the definition's anchor, `#term-` and its slug (src/handbook/terms.ts).
const TERM_LINK = /#(term-[^#/?]+)$/;

/** What a term's link adds (ADR 0053): its mark and, where `described`, its definition at the page's foot as its description; nothing on any other link. The dictionary's own page links its entries to each other undescribed, as the entry is on the page. */
export function termLinkAttrs(href: string, described = true): Html {
	const anchor = TERM_LINK.exec(href)?.[1];
	if (anchor === undefined) return joinHtml([]);
	return described
		? html`class="term" aria-describedby="def-${escape(anchor)}"`
		: html`class="term"`;
}

// A definition's words as the popover shows them: its code kept, a link's words alone.
const definitionHtml = (items: readonly Inline[]): Html =>
	joinHtml(
		items.map((i) => {
			switch (i.kind) {
				case 'text':
					return escape(i.text);
				case 'code':
					return html`<code>${escape(i.text)}</code>`;
				case 'strong':
					return html`<strong>${definitionHtml(i.children)}</strong>`;
				case 'emphasis':
					return html`<em>${definitionHtml(i.children)}</em>`;
				case 'link':
					return definitionHtml(i.children);
			}
		})
	);

/** The definitions of the terms a page links to, by their anchors, hidden: each term's link names its own as its description, so a screen reader says what it means, and the popover (src/browser/term-popover.ts) shows it. Nothing where it links none. */
export function termDefinitions(anchors: readonly string[], terms: readonly Term[]): Html {
	const defs = anchors.flatMap((a) => {
		const term = terms.find((t) => t.anchor === a);
		return term === undefined
			? []
			: [
					html`<p id="def-${escape(a)}"><strong>${escape(term.name)}</strong>: ${definitionHtml(term.text)}</p>`
				];
	});
	return defs.length === 0
		? joinHtml([])
		: html`<div class="term-defs" hidden>${joinHtml(defs)}</div>`;
}
