import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CAUSES, causeArticle } from './cause.js';
import {
	DOCS_SITE,
	REPLY_ARTICLE,
	endsWithFooter,
	footer,
	termLink,
	withFooter,
	withoutFooter
} from './footer.js';
import { readArticle } from './handbook/reader.js';
import { WORDS, readTerms } from './handbook/terms.js';
import { yourMove } from './pull-opening.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';
import { tripwiresSection, type Tripwire } from './tripwires.js';

const words = readTerms(readArticle(WORDS, readFileSync(WORDS, 'utf8')));
const anchors = new Set(words.map((t) => t.anchor));

// the docs site's page and anchor of every link to it in a text
const linksIn = (text: string) =>
	[...text.matchAll(/\]\((https:\/\/nonameolsson\.github\.io\/nightjar\/[^)\s]*)\)/g)].map(
		(m) => m[1] ?? ''
	);

const tripwire: Tripwire = {
	kind: 'pattern',
	file: 'src/a.spec.ts',
	content: null,
	line: 3,
	text: 'it.only(',
	pattern: '.only('
};

const body = yourMove({
	feature: '#1',
	signals: DEFAULT_SIGNAL_NAMES,
	handBack: 'human',
	tripwires: [tripwire, { ...tripwire, line: 9 }],
	issues: [],
	unfixed: 0,
	unverified: [],
	red: null,
	onBase: 0,
	waiting: [],
	note: null,
	paused: null
});

describe('footer', () => {
	it('links Nightjar to the Article that explains the text', () => {
		expect(footer('pull-request')).toBe(
			`\n\n---\n_Built by [Nightjar](${DOCS_SITE}/pull-request/)._`
		);
	});

	it('is a docs page for every Cause and every other text Nightjar signs', () => {
		const articles = new Set([
			...CAUSES.map(causeArticle),
			REPLY_ARTICLE,
			'the-go',
			'explore',
			'limits'
		]);
		for (const article of articles) {
			expect(existsSync(`docs/articles/${article}.md`), article).toBe(true);
		}
	});

	it('reads as Nightjar’s, with or without the link, and comes off whole', () => {
		const old = 'Done.\n\n---\n_Built by Nightjar._';
		expect(endsWithFooter(old)).toBe(true);
		expect(endsWithFooter(`Done.${footer('the-go')}\r\n`.replaceAll('\n', '\r\n'))).toBe(true);
		expect(endsWithFooter('Done. _Built by Nightjar._ and more')).toBe(false);
		expect(withoutFooter(old)).toBe('Done.');
		expect(withoutFooter(`Done.${footer('the-go')}`)).toBe('Done.');
		expect(withFooter(old, 'the-go')).toBe(old);
		expect(withFooter('Done.', 'the-go')).toBe(`Done.${footer('the-go')}`);
	});
});

describe('the links to the Words page', () => {
	it('point at an anchor the Words page gives its terms', () => {
		for (const term of ['Tripwire', 'Ticket', 'Review round', 'Choice', 'Go', 'Pull checks']) {
			expect(linksIn(termLink(term)), term).toHaveLength(1);
			const anchor = termLink(term).split('#')[1]?.replace(/\)$/, '') ?? '';
			expect(anchors.has(anchor), `${term} → ${anchor}`).toBe(true);
		}
	});

	it('links Tripwire once in the Your move box, and no old explanation follows', () => {
		const links = (body ?? '').match(/words\/#term-tripwire/g) ?? [];
		expect(links).toHaveLength(1);
		expect(body).toContain('words/#term-go');
	});

	it('links Tripwire once in its section, which no longer explains the word', () => {
		const section = tripwiresSection([tripwire]) ?? '';
		expect(section.match(/words\/#term-tripwire/g)).toHaveLength(1);
		expect(section).not.toContain('Nothing was refused');
		expect(section).not.toContain('guarded files or adds these lines');
	});

	it('every docs link the draft opening writes goes to a term of the Words page', () => {
		const written = [body ?? '', tripwiresSection([tripwire]) ?? ''].flatMap(linksIn);
		expect(written.length).toBeGreaterThan(0);
		for (const link of written) {
			const [page, anchor = ''] = link.slice(DOCS_SITE.length + 1).split('#');
			expect(page).toBe('words/');
			expect(anchors.has(anchor), link).toBe(true);
		}
	});
});
