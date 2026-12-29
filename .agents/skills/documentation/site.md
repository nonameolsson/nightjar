# The docs site

The target the whole of `docs/articles/` is measured against. Read it before you audit the site, restructure it, or add a check that keeps it true. Every gap from it is a finding; every change moves the site toward it.

## The surface

The surface is everything a user can name: what Reference must cover, and what every other page links to.

- **Commands and their flags**, from each `*_USAGE` constant.
- **`factory.json` keys**, from the zod schema in `src/config.ts`.
- **Signals** and their default names, from `src/signals.ts`.
- **Views** of `nightjar ui`.
- **Your own settings' keys** (`settings.md`).
- **The package's entry points**: `@nonameolsson/nightjar` (the `Tracker`, `CodeHost` and `AdapterContext` types, the contract suites), `@nonameolsson/nightjar/run` and `@nonameolsson/nightjar/tickets`, as `package.json`'s `exports` lists them.

Each item has one Reference entry, whose anchor is its name. An entry says what the item does and links to the Learn section of the idea behind it.

## The ways of using Nightjar

Each way has its own quick start, first in the index:

- The CLI on GitHub (`first-feature.md`).
- The CLI on Azure DevOps (`azure-devops.md`).
- Nightjar from Claude Code: the plugin, the skills, `nightjar mcp` (`claude-code.md`).
- A custom Adapter module (`docs/custom-adapters.md`).
- A client that reads a run through `/run`, or checks Tickets through `/tickets`.

## Homes

Each fact has one home, and every other page links to it with at most a one-line gloss. Then a change to a behaviour is a one-place edit, and the site cannot contradict itself.

| Fact | Its home |
| --- | --- |
| What an idea is and why it exists | its Learn section |
| What a word means, in one line | `words.md`, linking to the Learn section |
| The steps of one task | its how-to |
| What a surface item does, its type and default | its Reference entry |
| A symptom and its fix | `troubleshooting.md` |
| Why Nightjar was built this way | its ADR |

A page that restates other pages to point at them (a "going further" list, a second table of every key) is a home for nothing: replace it with the index's links.

## Learn

Learn is a line through the learning graph: every idea a user must hold, with an edge from A to B when B makes sense only after A. Sketch the graph in your notes before you write or reorder Learn; it is never committed.

- The first section names the problems Nightjar solves. It is the only place in the docs that sells.
- Group ideas used together. Go broad first, deep later. Teach an idea that unlocks most of the rest in depth, early.
- A mention of an idea before its own section is a forward mention. Reorder to remove it; where one survives, keep it to the word and a link.
- Depth a first-time reader can skip goes in a `<details>` block, closed.

## What the checks hold

Each runs in `npm run check` and fails the build:

1. **Links**: every link reaches a file and heading that exist (`scripts/site/build.ts`).
2. **Coverage**: every surface item has a Reference entry, and every entry names a surface item (`scripts/site/reference.spec.ts`).
3. **Values**: every number the code defines reads the same on the page (`scripts/guide-values.spec.ts`).
4. **Examples**: every `json` block of `factory.json` passes the schema (`scripts/docs-examples.spec.ts`), and every `js` block of an Article that imports the package type-checks against its types (`scripts/docs-code.spec.ts`).
5. **Cross-links**: every inline mention of a surface item in an Article links to its entry (`scripts/docs-links.spec.ts`, for commands, flags, keys, Signals and the views of `nightjar ui`), and every entry links to Learn. A `factory.json` key's entry links to the Article section that says how to set it and, for a top-level key whose idea Learn teaches, to that Learn section too. Both come from hand-kept maps in `scripts/site/key-homes.ts` (`key-homes.spec.ts` fails a top-level key with no home, or a link whose heading is gone). Commands, Signals and views have no such link yet.
6. **URLs**: a page or heading anchor that leaves the site gets an entry in `docs/redirects.json`, sending it to where its facts went (`scripts/site/redirects.ts`). They stay for good. `docs/pages.json` lists every page and anchor the site has had, and the build fails one that leaves without an entry (`scripts/site/pages.ts`); `npm run pages` adds the new ones.
7. **Length**: no page gains a sentence over 35 words (`scripts/long-sentences.spec.ts`). `docs/long-sentences.json` counts the ones each page still has. No page gains a paragraph over four sentences or a list item over two (`scripts/long-blocks.spec.ts`, counted in `docs/long-blocks.json`). `npm run sentences` lowers the counts after a rewrite.

What no check judges (the reading order, the problem each Learn section opens with, the prose) is the audit's to judge.

## An audit

1. Read `docs/articles/README.md`, then every Article it lists, `docs/ticket-contract.md` and `docs/custom-adapters.md`.
2. Compare the site with each section above: the surface, the ways of using Nightjar, Homes, Learn, and the checks, by reading the scripts the checks name.
3. Read each page against `SKILL.md`'s writing rules.

The audit is done when every listed page is read and every section above is compared. Each finding names the file, the line or heading, and the rule it breaks. Rank them by how many pages they touch.
