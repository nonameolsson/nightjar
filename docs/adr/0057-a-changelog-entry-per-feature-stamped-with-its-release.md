# A Changelog entry per Feature, stamped with its release

Where an entry is written has changed: ADR 0069 (`docs/adr/0069-a-changelog-entry-is-a-file-of-its-own-until-its-release.md`) has each Feature write its entry as a file of its own, which the release moves into `CHANGELOG.md`. It replaces that part of this decision, and the claim below that two entries at the top do not conflict.

Nightjar kept no changelog. A person who upgraded could not see what they could now do, and a release's notes were only GitHub's list of pull request titles (#1086).

So `CHANGELOG.md`, at the repo root and shipped in the npm package, holds one Changelog entry per Feature, newest first, written in the Feature's own pull request. Each is a `##` section headed `<YYYY-MM-DD> — <Added|Improved|Fixed> — <name>`: a lead of one sentence, one to five sentences more, and an optional pointer line naming the Feature and its decision. The release workflow writes a `Version: X.Y.Z` line into each entry a release ships; an entry without one is Unreleased. `src/changelog.ts` is the one reader of the file, and the rule for writing an entry is `docs/agents/changelog.md`.

- **Dated, then stamped.** An entry is dated when it is written and stamped with a version when it ships, rather than written under a Keep a Changelog version section. It is written once and never moved, and two branches that each add an entry at the top do not conflict on a section heading.
- **Three kinds.** Added: a person can do a thing they could not. Improved: a thing they already do works or reads differently. Fixed: a thing that behaved wrongly no longer does. No line names the page an entry changes: Nightjar's surface is commands, keys, Signals and page views, and the Articles already say where each lives.
- **An anchor that never changes.** An entry's anchor is its date and a slug of its name. Once the entry has a `Version:` line it is never edited, so a link to it holds.
- **Written by the factory.** A `changelog` Step, after all Tickets, writes the Feature's entry. Nightjar's own `factory.json` has a `release` Workflow holding that Step as its `defaultWorkflow`, and `design-review` holds it too, so every Feature gets one.
- **Held by checks.** A spec reads the real `CHANGELOG.md` and fails on any entry out of form, with its line. A branch that changes an Article (`docs/articles/**`, `docs/ticket-contract.md`, `docs/custom-adapters.md`) changes `CHANGELOG.md` too, unless a commit since the base says `Changelog: none, <why>`. The excuse counts on any line of any commit message, not only as a trailer, because Nightjar writes a Session's commit message from its summary.
- **Stamped at release.** A published release that is not a prerelease stamps each entry its tag holds that has no version, in the package it publishes (so `nightjar ui` can mark that release's entries New) and on `main`, and puts those entries at the top of its notes. A prerelease (`v1.2.3-rc.1`) stamps nothing; its notes list the entries Unreleased at its tag.
- **What's new is the browser's.** `nightjar ui` keeps the last version a person saw in `localStorage`, not on disk: it is one person's reading, as the Fleet's filters are. A browser that has never seen the Changelog stores the running version and marks nothing New.

## Considered Options

- **Keep a Changelog's version sections**, with an `Unreleased` section that the release renames. Rejected: every branch adds under the same heading, so two Features merged one after the other conflict, and an entry moves when it ships.
- **Trigger the branch check on any change to `src/`.** Rejected: a refactor would need an excuse. `CLAUDE.md` already has every change a person sees ship with its Article, and `npm run docs:check` holds the reference Articles to that, so a change to an Article is the mark of a change a person sees.
- **Pictures in entries**, as some changelogs have. Rejected: the docs site's pictures are shot in CI (`npm run pictures`), and a Step cannot take one.

## Consequences

- The Changelog starts with the Feature that added it. Releases before it have no entries.
- A typo fix in an Article needs `Changelog: none, <why>` in a commit message.
- A repo Nightjar builds keeps its own changelog with the `changelog` Workflow template, which this decision leaves as it was.
