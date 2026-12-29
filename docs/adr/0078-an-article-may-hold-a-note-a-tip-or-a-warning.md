# An Article may hold a Note, a Tip or a Warning

What a reader must not miss, such as that a page has no sign-in, stood in an Article as one more paragraph with some words in bold. GitHub draws a quote that opens with `[!WARNING]` as a box with an icon. So Nightjar's own reader (ADR 0041) reads that form too, and the docs site and the Handbook draw it as a box.

- **Three kinds.** `[!NOTE]`, `[!TIP]` and `[!WARNING]`, in capitals and alone on the quote's first line. Any other kind fails with its file and line, as other Markdown the reader does not know does.
- **Not inside anything.** GitHub draws no box in a list or in other elements, so the reader refuses one inside a list, a quote or a `<details>`.
- **It is a quote, like the rest.** The tree marks the quote with its kind. The link check, search, the terms and the length checks read inside it as they read any quote.
- **The name is in words.** The box says Note, Tip or Warning beside its icon, so neither the icon nor the hue is needed to tell them apart.

## Considered Options

- **All five of GitHub's kinds.** Rejected: Important and Caution differ too little from Note and Warning for a reader to tell why one was chosen.
- **An emoji at the start of a paragraph.** Rejected: DESIGN.md has no emoji stand in for an icon, and nothing could hold how it is used.
