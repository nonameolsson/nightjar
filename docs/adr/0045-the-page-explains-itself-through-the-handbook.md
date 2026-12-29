# The page explains itself through the Handbook, not in place

`nightjar ui` used to explain its marks where they stood: a folded Key over the Board and the Table (the Ticket marks, who moves next, the Steps bar and each Standing's sentence), a line of the Fleet's marks with an About the Fleet link, a legend under the Logbook's and each Workflow's map, and "How these are counted" beside the Measures period switch. Each one pushed the work down the page, said again what an Article already said, and drifted from it.

So the page explains nothing in place. Every view and page has a **?** button at the end of its head that opens **How this works**: what the page is for, read from its section of an Article (the section's first sentence and a link to each heading under it), and Read more. The links open the **Handbook**, the Articles served by `nightjar ui` at `/handbook/<name>` from the copy the package ships (`docs/articles`, `docs/ticket-contract.md` and `docs/custom-adapters.md`), with a sidebar of its own whose first link leads back to the page the person came from.

- **One reader.** The Handbook reads the Articles with the reader the docs site uses (ADR 0041), moved from `scripts/site/` to `src/handbook/` with the list of pictures it checks and the HTML both draw, so the site and the page cannot show an Article two ways.
- **It works offline, at the installed version.** The Articles come from the package, not the docs site, so the help matches the Nightjar that runs and needs no network. A picture of the page, which the page's policy cannot load from the site, is a link to the site's copy.
- **What a legend said moves to its Article.** The ui Article has a section for each view (Today, the Board with its marks, the Table, the Overview, the Fleet, Measures); the Logbook and Workflows Articles name their maps' marks.
- **The way back is only a page of this server.** `?from=` must be a path of `nightjar ui` that is not the Handbook; anything else leads back to `/`.

## Considered Options

- **Link the ? button to the docs site.** Rejected: it needs the network, it shows the latest docs rather than the installed version's, and it leaves the page.
- **Keep the Keys, folded.** Rejected: a Key folded after the first visit still takes a line on every view, and its words were a second copy of an Article's.
- **A tooltip on each mark.** Rejected: a mark's meaning still lives in two places, and a tooltip cannot be read on a phone.

## Consequences

The package grows by the Articles (some 300 KB of Markdown). A change to what a view shows changes its section of the ui Article, as it did before, and How this works follows it with no other edit. A section must open on a paragraph whose first sentence says what the page is for.

## Later: the page calls it Docs

Since 2026-12-29 the page calls the Handbook **Docs** and serves it at `/docs`; `/handbook` leads there. "Handbook" read as another set of documents than the docs site, though both show the same Articles. So each page now opens on a line that names the version it is for and links to the same page on the docs site, which shows the newest. The code keeps the name `handbook`.
