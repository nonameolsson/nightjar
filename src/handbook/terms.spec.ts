import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ArticleError, readArticle, type Block } from './reader.js';
import {
	WORDS,
	itemTerm,
	linkedTerms,
	markTerms,
	readTerms,
	termAnchor,
	type Term
} from './terms.js';

const article = (body: string) => readArticle('docs/articles/a.md', `# A\n\n${body}\n`);

const term = (name: string, definition = `what ${name} means`): Term => ({
	name,
	anchor: termAnchor(name),
	definition
});

const TERMS = [term('Feature'), term('Ticket'), term('Review'), term('Review round'), term('Go')];

// A block's inlines as Markdown-ish text: a term's link as [words](anchor).
function shown(blocks: readonly Block[]): string {
	return blocks
		.map((b) => {
			if (b.kind !== 'paragraph') return `<${b.kind}>`;
			return b.text
				.map((i) => {
					if (i.kind === 'text') return i.text;
					if (i.kind === 'link')
						return `[${i.children.map((c) => (c.kind === 'text' ? c.text : '')).join('')}](${i.href})`;
					return `<${i.kind}>`;
				})
				.join('');
		})
		.join('\n');
}

describe('readTerms', () => {
	it('reads each list item that opens with a bold word and a colon, with its definition', () => {
		const words = article(
			'## The work\n\n- **Feature**: one piece of work. See [Write a Feature](write.md).\n- **Code host**: where the `branch` goes.\n- A plain item.\n- **CLAUDE.md** or **AGENTS.md**: the brief.\n\nA **Signal** in prose is not a definition.'
		);
		expect(readTerms(words)).toEqual([
			{ name: 'Feature', anchor: 'term-feature', definition: 'one piece of work.' },
			{ name: 'Code host', anchor: 'term-code-host', definition: 'where the branch goes.' },
			{ name: 'CLAUDE.md', anchor: 'term-claudemd', definition: 'the brief.' },
			{ name: 'AGENTS.md', anchor: 'term-claudemd', definition: 'the brief.' }
		]);
	});

	it('fails a word defined twice, with the line of the second', () => {
		const words = article('- **Go**: one.\n\n## Again\n\n- **Go**: two.');
		expect(() => readTerms(words)).toThrow(ArticleError);
		expect(() => readTerms(words)).toThrow('docs/articles/a.md:7: Go is defined twice');
	});

	it('reads the real dictionary, every definition one of its own', () => {
		const terms = readTerms(readArticle(WORDS, readFileSync(WORDS, 'utf8')));
		expect(terms.map((t) => t.name)).toEqual(
			expect.arrayContaining(['Feature', 'Ticket', 'Go', 'Signal', 'Review', 'Tripwire'])
		);
		for (const t of terms) expect(t.definition).not.toBe('');
	});
});

describe('itemTerm', () => {
	it("gives a defining item its term's anchor, and any other item none", () => {
		const [list] = article('- **Status note**: the comment.\n- Plain.').blocks;
		if (list?.kind !== 'list') throw new Error('no list');
		expect(list.items.map((i) => itemTerm(i.blocks))).toEqual(['term-status-note', null]);
	});
});

describe('markTerms', () => {
	it('links the first use of each term in a section, plurals and possessives too', () => {
		const marked = markTerms(
			article("A Feature's Tickets build. Each Ticket and each Feature is built once.").blocks,
			TERMS
		);
		expect(shown(marked)).toBe(
			"A [Feature](term:term-feature)'s [Tickets](term:term-ticket) build. Each Ticket and each Feature is built once."
		);
	});

	it('links a term again after each `##`, but not after a `###`', () => {
		const marked = markTerms(
			article('Then a Feature.\n\n### Deeper\n\nThen a Feature.\n\n## Next\n\nThen a Feature.')
				.blocks,
			TERMS
		);
		expect(shown(marked)).toBe(
			'Then a [Feature](term:term-feature).\n<heading>\nThen a Feature.\n<heading>\nThen a [Feature](term:term-feature).'
		);
	});

	it('takes the longest term, and only a whole word in its own case', () => {
		const marked = markTerms(
			article('Then a Review round runs, a Review, a review, Reviewer and Go-to.').blocks,
			TERMS
		);
		expect(shown(marked)).toBe(
			'Then a [Review round](term:term-review-round) runs, a [Review](term:term-review), a review, Reviewer and Go-to.'
		);
	});

	it('leaves a word at the start of a sentence, a heading, code and a link alone', () => {
		const marked = markTerms(
			article(
				'## The Go\n\nReview the draft. Then `Feature` and [a Ticket](x.md): Go on, "Review red", then the Go.'
			).blocks,
			TERMS
		);
		expect(shown(marked)).toBe(
			'<heading>\nReview the draft. Then <code> and [a Ticket](x.md): Go on, "Review red", then the [Go](term:term-go).'
		);
	});

	it('marks inside bold and in lists, tables and quotes', () => {
		const marked = markTerms(
			article(
				'Then **the Feature**.\n\n- Then a Ticket.\n\n> Then a Review.\n\n| a | b |\n| - | - |\n| x | the Go |'
			).blocks,
			TERMS
		);
		expect(linkedTerms(marked)).toEqual(['term-feature', 'term-ticket', 'term-review', 'term-go']);
	});

	it('changes nothing with no terms', () => {
		const blocks = article('A Feature.').blocks;
		expect(markTerms(blocks, [])).toEqual(blocks);
	});
});
