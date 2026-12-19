// The docs site's address.
export const DOCS_SITE = 'https://nonameolsson.github.io/nightjar';

// Nightjar's signature on every comment and reply it posts, which links "Nightjar" to `article`, the Article of docs/articles/ (its file name without `.md`) that explains the text. Without a Nightjar App it signs in as a person, often the reviewer, so the footer alone tells its words from theirs; with one, the App's bot is its author first (docs/adr/0051), and the footer still marks its words. A comment written before the footer linked says `_Built by Nightjar._`, and still reads as Nightjar's.
export function footer(article: string): string {
	return `\n\n---\n_Built by [Nightjar](${DOCS_SITE}/${article}/)._`;
}

// A term of the Words page (docs/articles/words.md) as a link to its entry, for the first use of it in a section of Nightjar's text. `name` is the term as the page writes it, `text` the words the link shows, the term itself by default.
export const termLink = (name: string, text: string = name): string =>
	`[${text}](${DOCS_SITE}/words/#term-${name.toLowerCase().replaceAll(' ', '-')})`;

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
