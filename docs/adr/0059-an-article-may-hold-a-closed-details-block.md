# An Article may hold a closed `<details>` block

An Article is read by Nightjar's own reader, and raw HTML in it fails with its file and line (ADR 0041). The first Learn Article needs one fold-out: a short aside that a reader who uses a Tracker other than GitHub or Azure DevOps opens, and everyone else skips. Markdown has no fold-out of its own. GitHub shows `<details>` as one, so the Article reads the same on GitHub and on the site.

So the reader reads one HTML block, and only in one form. That amends ADR 0041, whose rule on raw HTML otherwise holds.

- **The form.** `<details>` alone on its line, then `<summary>words</summary>` alone on the next, then Markdown, then `</details>` alone on a line outside a code fence. Any other shape fails with its file and line, as other raw HTML does.
- **The summary is plain.** Its words may not hold `<`, `>`, `&`, a backtick, `*`, `_`, `[`, `]` or `\`, so the page draws them through `escape` and nothing else (ADR 0032).
- **It does not nest.** A `<details>` inside a list, a quote or another `<details>` fails, and so does a heading inside one, so an anchor never hides.
- **It is data, like the rest.** The reader gives a `details` block that holds blocks. The link check, search and the terms of ADR 0053 read inside it as they read the page, and the site draws it as a `<details>` closed.

## Considered Options

- **Keep refusing, and write the aside as a section.** Rejected: a section shows the aside to every reader, and the Article's point is that most readers skip it.
- **Allow any raw HTML.** Rejected: it brings back what ADR 0041 guards against. GitHub strips most HTML without a word, so an Article could show one thing there and another on the site.
