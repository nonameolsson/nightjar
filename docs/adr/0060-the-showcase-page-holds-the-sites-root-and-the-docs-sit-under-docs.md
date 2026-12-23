# The showcase page holds the site's root, and the docs sit under docs/

The docs site held the root of `nonameolsson.github.io/nightjar/`. A person who heard of Nightjar landed on an index of Articles, which explains how to use it before saying what it is or why it exists.

So the root is the showcase page (`website/`), and the docs are under `docs/`. GitHub Pages serves one site per repo, so one build writes both (`scripts/site/home.ts`) and one deploy publishes them.

- **Every old address still lands.** Pull requests, comments and released versions of Nightjar link to docs pages at the root. Each docs page leaves a page at its old address that sends the reader on with their anchor. An anchor of the old index is sent on by the showcase page's script, which knows its own.
- **Pictures stay at `pictures/`.** The Articles, on GitHub and in installed versions, show them from that address, so they do not move with the docs.
- **New links go straight there.** `DOCS_SITE` in `src/footer.ts` is the new address.

## Considered Options

- **The showcase page at a path of its own, such as `/about/`.** Rejected: the short address is the one people share, and it is the newcomer who needs the introduction.
- **A repo or a domain of its own for the showcase page.** Rejected: a second deploy to keep, for one static page.

## Consequences

- No docs page may take the name of a folder or file in `website/`, or `docs` or `pictures`: the build fails one that does.
- With JavaScript off, an old address lands on the page's top, as the anchor is not kept.
