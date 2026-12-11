# An Article is Markdown read by Nightjar's own reader

Nightjar's docs site is built from the Articles in `docs/articles/`, with `docs/ticket-contract.md` and `docs/custom-adapters.md` read as Articles too. An Article is plain Markdown with relative links and no front matter, so it reads the same on GitHub as on the site. The index, `docs/articles/README.md`, says which Articles there are: its `##` headings are the groups, and the list of links under each sets the Articles and their order.

The site reads each Article with its own reader, `scripts/site/reader.ts` (since moved to `src/handbook/reader.ts`, which `nightjar ui`'s Handbook reads it with too, ADR 0045), into a typed tree of blocks: the title from the one `#` heading; `##` and `###` headings, each with the anchor GitHub gives it; paragraphs, lists, task lists, fenced code, tables, quotes and images; and, inside them, code, links, bold and emphasis. Any other block, such as raw HTML, a `####` heading or a thematic break, fails with the file and line. `scripts/site/build.ts` (`npm run site`) writes the pages from the tree.

The reason is that more than the page reads an Article:

- **The link check** walks the tree's links and headings. A link to a file that does not exist, or to a heading no Article has, fails the build with its file and line, and `npm test` builds the real Articles, so a broken link fails the check.
- **Search**, the ⌘K box, is to index the titles and headings it finds in the tree.
- **The docs check**, which fails a branch that changes the reference without changing an Article, is to read the Articles from the tree.

Each of those reads the tree as data. None of them parses Markdown again, and none of them depends on how a page is drawn.

A narrow reader is also a guard. The site shows only what the reader understands, so an Article cannot show one thing on GitHub and another on the site. Raw HTML in prose, which GitHub strips without a word, fails instead; the first build found a `<reason>` in the Ticket contract that GitHub had been hiding.

The pages are drawn with `src/html.ts`, as `nightjar ui` is (ADR 0032): Article text reaches the page only through `escape`.

## Considered Options

- **A docs framework (Docusaurus, VitePress, Astro Starlight, MkDocs).** Rejected. Each brings a dependency tree larger than Nightjar's, its own theme to fight `DESIGN.md`'s Ledger, client scripts the site does not want, and a Markdown dialect with front matter and components that would not read the same on GitHub. Its search and link checks are its own, so the docs check, which needs the reference as data, would still need a reader of its own.
- **A Markdown library (markdown-it, remark, marked).** Rejected. It reads all of CommonMark and GitHub's extensions, raw HTML included, so an Article could hold what the site then has to sanitise or draw. Its tree is its own, so the link check and search would read a general-purpose syntax tree instead of a small typed one. It would also be a dependency the build adds beyond the repo's own.
- **Render with `src/markdown.ts`, the page's renderer of Tracker text.** Rejected. It writes HTML straight from lines and strips raw HTML rather than failing on it, which is right for untrusted Tracker text but hides a mistake in an Article. It keeps no tree, so nothing else could read what it read.
