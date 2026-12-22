// The docs site's address.
export const DOCS_SITE = 'https://nonameolsson.github.io/nightjar';

// Nightjar's signature on every comment and reply it posts, which links "Nightjar" to `article`, the Article of docs/articles/ (its file name without `.md`) that explains the text. Without a Nightjar App it signs in as a person, often the reviewer, so the footer alone tells its words from theirs; with one, the App's bot is its author first (docs/adr/0051), and the footer still marks its words. A comment written before the footer linked says `_Built by Nightjar._`, and still reads as Nightjar's.
export function footer(article: string): string {
	return `\n\n---\n_Built by [Nightjar](${DOCS_SITE}/${article}/)._`;
}

// A term of the Words page (docs/articles/words.md) as a link to its entry, for the first use of it in a section of Nightjar's text. `name` is the term as the page writes it, `text` the words the link shows, the term itself by default.
export const termLink = (name: string, text: string = name): string =>
	`[${text}](${DOCS_SITE}/words/#term-${name.toLowerCase().replaceAll(' ', '-')})`;

// The terms whose first use in a section of Nightjar's text links to the Words page, each by its name there and the words that use it.
const LINKED_TERMS: readonly (readonly [name: string, text: string])[] = [
	['Tripwire', 'Tripwires?'],
	['Review round', 'Review rounds?'],
	['Ticket', 'Tickets?'],
	['Choice', 'Choices?'],
	['Go', 'the Go']
];

// Each term as a whole word: not inside another word, a reference (`#`), a path or a name with a dash.
const TERM_WORDS = LINKED_TERMS.map(
	([name, text]) =>
		[name, new RegExp(`(?<![\\p{L}\\p{N}#/_.-])(?:${text})(?![\\p{L}\\p{N}_-])`, 'u')] as const
);

// What a term is never linked inside: inline code, a link, a hidden mark, an address or an HTML tag.
const KEPT = /(`+[^`]*`+|\[[^\]]*\]\([^)]*\)|<!--[\s\S]*?-->|https?:\/\/\S+|<[^>]*>)/u;

// A term's link address, by which a text that links it already is known.
const termAddress = (name: string) => termLink(name, '').slice(2);

// The text with the first use of each term linked, where `seen` does not hold it yet.
function linkIn(text: string, seen: Set<string>): string {
	let first: { name: string; at: number; words: string } | null = null;
	for (const [name, words] of TERM_WORDS) {
		if (seen.has(name)) continue;
		const m = words.exec(text);
		if (m !== null && (first === null || m.index < first.at))
			first = { name, at: m.index, words: m[0] };
	}
	if (first === null) return text;
	seen.add(first.name);
	const after = text.slice(first.at + first.words.length);
	return `${text.slice(0, first.at)}${termLink(first.name, first.words)}${linkIn(after, seen)}`;
}

// A section of Nightjar's text with the first use of each term linked to its entry on the Words page: Tripwire, Review round, Ticket, Choice and the Go. A term the text links already stays as it is, and a heading, an HTML line (`<details>`, `<summary>`, a hidden mark), a fenced block, inline code, a link and an address are left alone.
export function linkTerms(text: string): string {
	const seen = new Set(
		LINKED_TERMS.filter(([name]) => text.includes(termAddress(name))).map(([name]) => name)
	);
	let fenced = false;
	return text
		.split('\n')
		.map((line) => {
			if (/^\s*(?:```|~~~)/.test(line)) {
				fenced = !fenced;
				return line;
			}
			if (fenced || /^\s*(?:#{1,6}\s|<)/.test(line)) return line;
			return line
				.split(KEPT)
				.map((part, i) => (i % 2 === 1 ? part : linkIn(part, seen)))
				.join('');
		})
		.join('\n');
}

// A text with each link to the Words page as its words alone, so a text read back reads as one written before the links.
export const withoutTermLinks = (text: string): string =>
	text.replaceAll(/\[([^\]]*)\]\(https:\/\/[^)\s]*\/words\/#term-[^)\s]*\)/g, '$1');

// the footer as a body ends with it, in either form; a host may store a body with CRLF line ends, or without the blank space at its end
const SIGNATURE = /---\n_Built by (?:Nightjar|\[Nightjar\]\([^)\s]*\))\._$/;

const normal = (body: string) => body.replace(/\r\n/g, '\n').trimEnd();

export function endsWithFooter(body: string): boolean {
	return SIGNATURE.test(normal(body));
}

// The body without its footer and the blank line before it, as it was; the body unchanged when it has none.
export function withoutFooter(body: string): string {
	return normal(body).replace(SIGNATURE, '').trimEnd();
}

// The index at which a body's footer starts, or -1 when it has none.
export function footerStart(body: string): number {
	return body.search(/\n\n---\n_Built by (?:Nightjar|\[Nightjar\]\([^)\s]*\))\._\s*$/);
}

export function withFooter(body: string, article: string): string {
	return endsWithFooter(body) ? body : `${body}${footer(article)}`;
}

const QUOTED = 200;

// The Article a reply on a pull request and a Review thread links: the one that explains the pull request.
export const REPLY_ARTICLE = 'pull-request';

// A reply that quotes the start of what it answers, for a comment that sits apart from it. It is a reply to Feedback on a pull request, so its footer links the pull request's Article.
export function answerText(answered: string, body: string): string {
	// by code point, so a quote never ends inside an emoji
	const letters = Array.from(answered.trim());
	const start = letters.slice(0, QUOTED).join('') + (letters.length > QUOTED ? '…' : '');
	if (start === '') return withFooter(body, REPLY_ARTICLE);
	const quote = start
		.split('\n')
		.map((line) => `> ${line}`.trimEnd())
		.join('\n');
	return withFooter(`${quote}\n\n${body}`, REPLY_ARTICLE);
}
