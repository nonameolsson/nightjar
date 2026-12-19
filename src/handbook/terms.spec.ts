import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ArticleError, readArticle, type Block } from './reader.js';
import {
	WORDS,
	itemTerm,
	linkedTerms,
	markArticle,
	markTerms,
	neverMarked,
	readTerms,
	termAnchor,
	type Term
} from './terms.js';

const article = (body: string) => readArticle('docs/articles/a.md', `# A\n\n${body}\n`);

const term = (name: string, home: string | null = null): Term => ({
	name,
	anchor: termAnchor(name),
	text: [{ kind: 'text', text: `what ${name} means` }],
	definition: `what ${name} means`,
	home,
	line: 1
});

const TERMS = [term('Feature'), term('Ticket'), term('Review'), term('Review round'), term('Go')];

// what readTerms gives, without the inline tree
const brief = (t: Term) => ({
	name: t.name,
	anchor: t.anchor,
	definition: t.definition,
	home: t.home,
	line: t.line
});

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
		expect(readTerms(words).map(brief)).toEqual([
			{
				name: 'Feature',
				anchor: 'term-feature',
				definition: 'one piece of work.',
				home: 'docs/articles/write.md',
				line: 5
			},
			{
				name: 'Code host',
				anchor: 'term-code-host',
				definition: 'where the branch goes.',
				home: null,
				line: 6
			},
			{ name: 'CLAUDE.md', anchor: 'term-claudemd', definition: 'the brief.', home: null, line: 8 },
			{ name: 'AGENTS.md', anchor: 'term-claudemd', definition: 'the brief.', home: null, line: 8 }
		]);
	});

	it("keeps a definition's code, and takes its home from a closing See, without its anchor", () => {
		const [t] = readTerms(
			article('- **Logbook**: the `logs` folder. See [Logbook](../logbook.md#a-sessions-page).')
		);
		expect(t?.text).toEqual([
			{ kind: 'text', text: 'the ' },
			{ kind: 'code', text: 'logs' },
			{ kind: 'text', text: ' folder.' }
		]);
		expect(t?.home).toBe('docs/logbook.md');
	});

	it('takes no home from a See in the middle, or to another site', () => {
		const [mid, away] = readTerms(
			article(
				'- **Go**: See [it](go.md) first.\n- **Feature**: the work. See [GitHub](https://github.com).'
			)
		);
		expect(mid?.home).toBeNull();
		expect(mid?.definition).toBe('See it first.');
		expect(away?.home).toBeNull();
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

	it('leaves a heading, code, a link and a verb that starts a sentence alone', () => {
		const marked = markTerms(
			article(
				'## The Go\n\nReview the draft. Then `Feature` and [a Ticket](x.md): Go on, "Review red", then the Go.'
			).blocks,
			TERMS
		);
		expect(shown(marked)).toBe(
			'<heading>\nReview the draft. Then <code> and [a Ticket](x.md): Go on, "[Review](term:term-review) red", then the [Go](term:term-go).'
		);
	});

	it('links a lowercase term in its own case, and capitalised only where a sentence starts', () => {
		const terms = [term('sandbox'), term('quick round')];
		expect(
			shown(markTerms(article('The Sandbox app. Quick rounds run in the sandbox.').blocks, terms))
		).toBe(
			'The Sandbox app. [Quick rounds](term:term-quick-round) run in the [sandbox](term:term-sandbox).'
		);
	});

	it('leaves a word in a phrase that means something else', () => {
		const terms = [term('Go'), term('Tracker'), term('check')];
		expect(
			shown(
				markTerms(
					article(
						'In Python or Go, a Tracker module runs. We check it, then the Tracker and the check.'
					).blocks,
					terms
				)
			)
		).toBe(
			'In Python or Go, a Tracker module runs. We check it, then the [Tracker](term:term-tracker) and the [check](term:term-check).'
		);
	});

	it('links check only after the, your, its or a possessive', () => {
		const terms = [term('check')];
		expect(
			shown(
				markTerms(article('It checks the config check. A check, then your check.').blocks, terms)
			)
		).toBe('It checks the config check. A check, then your [check](term:term-check).');
	});

	it('leaves a bold run that is a term whole, and marks one with more in it', () => {
		const marked = markTerms(article('The **Feature** is **the Ticket**.').blocks, TERMS);
		expect(linkedTerms(marked)).toEqual(['term-ticket']);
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

	it('marks inside a details block, and counts its terms with the page', () => {
		const marked = markTerms(
			article(
				'A Feature.\n\n<details>\n<summary>More</summary>\n\nThen a Ticket and a Feature.\n\n</details>'
			).blocks,
			TERMS
		);
		expect(linkedTerms(marked)).toEqual(['term-feature', 'term-ticket']);
	});

	it('starts over in each list item when the scope is an item, and never when it is a page', () => {
		const blocks = article('- A Feature.\n- A Feature.\n\n## Next\n\nA Feature.').blocks;
		const count = (scope: 'item' | 'page') =>
			JSON.stringify(markTerms(blocks, TERMS, scope)).split('"href":"term:').length - 1;
		expect(count('item')).toBe(2);
		expect(count('page')).toBe(1);
	});

	it('changes nothing with no terms', () => {
		const blocks = article('A Feature.').blocks;
		expect(markTerms(blocks, [])).toEqual(blocks);
	});
});

describe('markArticle', () => {
	it("links none of a term's uses on its home Article, and each once a page on a reference Article", () => {
		const terms = [term('Feature', 'docs/articles/a.md'), term('Ticket')];
		const home = readArticle(
			'docs/articles/a.md',
			'# A\n\nA Feature and a Ticket.\n\n## B\n\nA Ticket.\n'
		);
		expect(linkedTerms(markArticle(home, terms))).toEqual(['term-ticket']);
		expect(shown(markArticle(home, terms)).split('](term:').length - 1).toBe(2);
		const reference = readArticle(
			'docs/articles/reference/cli.md',
			'# CLI\n\nA Ticket.\n\n## B\n\nA Ticket.\n'
		);
		expect(shown(markArticle(reference, terms)).split('](term:').length - 1).toBe(1);
	});
});

describe('neverMarked', () => {
	it('names a term an Article writes only in another case, and how it writes it', () => {
		const terms = [term('Sandbox'), term('Feature'), term('Ledger')];
		const a = readArticle('docs/articles/a.md', '# A\n\nThe sandbox runs a Feature.\n');
		expect(neverMarked(terms, [a]).map(({ term: t, written }) => [t.name, written])).toEqual([
			['Sandbox', 'sandbox']
		]);
	});

	it('reads a term written only inside a details block', () => {
		const a = readArticle(
			'docs/articles/a.md',
			'# A\n\n<details>\n<summary>More</summary>\n\nThe sandbox runs it.\n\n</details>\n'
		);
		expect(
			neverMarked([term('Sandbox')], [a]).map(({ term: t, written }) => [t.name, written])
		).toEqual([['Sandbox', 'sandbox']]);
	});

	it("passes a term written only on its home or on the dictionary's page", () => {
		const terms = [term('Sandbox', 'docs/articles/a.md')];
		const a = readArticle('docs/articles/a.md', '# A\n\nThe sandbox.\n');
		const words = readArticle(WORDS, '# W\n\nThe sandbox.\n');
		expect(neverMarked(terms, [a, words])).toEqual([]);
	});

	it('passes the real Articles', () => {
		const words = readArticle(WORDS, readFileSync(WORDS, 'utf8'));
		expect(neverMarked(readTerms(words), [words])).toEqual([]);
	});
});
