# A term links to its definition the first time a section uses it

The Articles use Nightjar's own words exactly, as `GLOSSARY.md` asks: Feature, Ticket, Go, Review, Tripwire, Cause, Pull-check fix and some fifty more. A reader who is new meets several in a paragraph. In one section of the draft pull request Article, one word in eight is a term. "Words you'll meet" (`docs/articles/words.md`) explained them, but only on its own page.

So that page is the dictionary, and the docs site and the Handbook of `nightjar ui` (ADR 0045) link a term to it:

- **One source.** A term is a list item of "Words you'll meet" that opens with the word in bold and a colon: `- **Tripwire**: a change no Ticket asked for…`. `src/handbook/terms.ts` reads them from the reader's tree (ADR 0041), so a definition shown beside a word is the dictionary's own, and a word defined twice fails the build with its line. `GLOSSARY.md` stays the contributor's full list; the dictionary is the reader's, in plain language.
- **First use in a section.** The site build, and the Handbook as it draws a page, mark the first use of each term in the text before the first `##`, and again in each `##` section (a `###` belongs to its `##`), so a reader who lands at a heading finds the words of that section explained. The match is the word as the dictionary writes it, in its case, with a plural `s`. A word at the start of a sentence is left alone, since "Review the draft" is a verb. So are headings, code, the words of a link and the dictionary's own page.
- **A link first.** Each mark is a link to the term's entry on the dictionary's page, whose list item carries the anchor `term-<slug>`. The link names a hidden copy of the definition at the page's foot as its description (`aria-describedby`), so a screen reader says what the word means, and with JavaScript off the link still goes to the definition.
- **A popover on top.** One script, `src/browser/term-popover.ts`, which the site ships as `site-dist/terms.js` to a page that links a term and the Handbook runs on each of its pages, shows the definition beside the word: after a moment's pointing, at once on keyboard focus, and on the first tap of a touch screen, whose second tap follows the link. It stays while the pointer is over it and Escape hides it (WCAG 1.4.13). It sits fixed to the window, so the Handbook, whose page scrolls inside a box of its own, places it as the site does. In the Handbook a term's link keeps the way back, as a link to another Article does. A mark is the text's own colour with a dotted underline, so a section of six marks still reads as prose, and a real link is still the accent.
- **The Markdown never changes.** The marks are made from the tree, after the link check. An Article on GitHub reads as it was written.

The Handbook's specs hold its marks and the way back. `npm run site:test` holds the site: the popover on pointing, focus and a tap, Escape, the link with JavaScript off, and the popover's and a definition's contrast in light and dark.

## Considered Options

- **Mark every use.** Rejected: where one word in eight is a term, a page of marks says nothing about any of them, and the text reads as a list of links.
- **Mark the first use on a page only.** Rejected: an Article is often read from a heading a search or a link landed on, and that section's words would go unexplained.
- **Links only, as the AI Coding Dictionary does.** Rejected: to learn one word, the reader leaves the paragraph they were reading.
- **A popover only, or the `title` attribute.** Rejected: neither gives the word a page that search can find and a link can share. A `title` cannot be opened by keyboard or on a touch screen, and cannot be styled.
- **Write the marks in the Markdown.** Rejected: the reader refuses raw HTML (ADR 0041), and a link on every term would make the Articles noisy on GitHub and keep each writer counting first uses.
- **Read the terms from `GLOSSARY.md`.** Rejected: its definitions are written for contributors, with the code's edge cases, and it is not an Article the site shows.
