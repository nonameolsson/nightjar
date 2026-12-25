# Writing a Changelog entry

The Changelog tells a person who upgrades what they can now do. Each Feature adds one entry, in its own pull request, as a file of its own: `changelog/<n>.md`, where `<n>` is the Feature's number. A release moves it into `CHANGELOG.md` at the repo root. Never add an entry to `CHANGELOG.md` yourself: two branches that do so conflict. Whoever writes an entry, a person or the `changelog` Step, follows this page. The decisions are ADR 0057 (`docs/adr/0057-a-changelog-entry-per-feature-stamped-with-its-release.md`) and ADR 0069 (`docs/adr/0069-a-changelog-entry-is-a-file-of-its-own-until-its-release.md`).

This is how the Nightjar repo keeps its Changelog. The `changelog` Workflow template that other repos use is not this.

## Who writes it

In a Feature the factory builds, the `changelog` Step writes the entry. Nightjar's own `factory.json` has it in the `release` Workflow, the `defaultWorkflow`, and last in `design-review`, so every Feature has one. It runs after all Tickets, reads the Feature's diff and Tickets, writes one entry to `changelog/<n>.md` with `Feature: #<n>.` in its pointer line, and changes no other file. When the Feature already has an entry, in `changelog/` or in `CHANGELOG.md`, it changes nothing and says why in its final answer. When none is due, it changes nothing and ends its final answer with one line, `Changelog: none, <why>`. Nightjar commits that line as an empty commit of the Step (the commit has no file in it), so the excuse the check below wants is on the branch with nobody to push it. Any Step whose answer ends so is committed the same way.

A branch built by hand has no Step: its author writes the entry, or the `Changelog: none, <why>` line, following this page. With no Feature number, name the file for the entry, such as `changelog/the-changelog.md`.

An open branch that added its entry to `CHANGELOG.md` moves it, once, into `changelog/<n>.md`, and takes it out of `CHANGELOG.md`.

## When an entry is due

Write one when the Feature changes what a person can do or see: a command, a flag, a `factory.json` key, a Signal, a page or view of `nightjar ui`, an Article's advice, or a fix to something that behaved wrongly.

Write none for a refactor, a docs pass, a test or CI change, or a fix nobody could notice. A branch that changes an Article (`docs/articles/**`, `docs/ticket-contract.md` or `docs/custom-adapters.md`) and brings no entry then needs a line in a commit message since the base:

```text
Changelog: none, <why>
```

The reason goes after the comma, such as `Changelog: none, a typo in install.md`. Any line of any commit message counts.

`npm run changelog:check` (`scripts/changelog-check.ts`) holds a branch to this. It is a step of `npm run check`, just before `npm run docs:check`, and reads the same base: the merge base of `HEAD` with `origin/main`, or with the branch `DOCS_BASE` names, compared with the working tree. With no base (a shallow clone, or `main` itself) it says so and passes. It fails, naming each fault:

- a branch that changes an Article, the generated reference in `docs/articles/reference/` included, and neither a file in `changelog/` nor `CHANGELOG.md`, with no `Changelog: none, <why>` line in a commit message since the base. A line with no reason after the comma does not count, and the fault says so;
- an entry the branch adds to `CHANGELOG.md`, where only the release workflow adds entries. Changing the date or name of an entry there counts as adding one;
- an entry the branch adds or changes that has a `Version:` line;
- an entry that had a `Version:` line at the base and is changed or removed;
- an entry out of form, or two entries with one anchor.

In a Nightjar build, the check Nightjar runs on a Ticket's work (the Ticket's build and fix rounds, and a Step after a Ticket) sets `NIGHTJAR_TICKET_CHECK=1` (`src/ticket-check.ts`), and so does the check of a Step after all Tickets that comes before the `changelog` Step, such as `design-review`'s critique and polish. With it set, the first fault, a missing entry, waits: the `changelog` Step writes the entry only after all Tickets, so a Ticket that changes an Article would otherwise fail before the Step ran. The other faults still fail at once. The check of the `changelog` Step, of a Review round, of a Feedback round and of CI, and one you run by hand, has no mark and holds the whole rule, so a Feature that reaches its pull request with an Article changed and no entry fails there.

It compares entries by anchor, as `src/changelog.ts` reads them. A file out of form fails the check with the reader's file and line.

## The form

The file holds one entry and nothing else: it starts at the `##` heading, with no `#` title above it.

```markdown
## 2026-12-11 — Added — The Changelog

See what each release of Nightjar added, improved and fixed, on the docs site and in `nightjar ui`.

You open it from the sidebar's Changelog link. After an upgrade, the link is marked New until you open it.

Feature: #1086. Decision: `docs/adr/0057-a-changelog-entry-per-feature-stamped-with-its-release.md`.
```

- **The heading** is `## <YYYY-MM-DD> — <Added|Improved|Fixed> — <name>`, with em dashes (`—`) and a space each side. The date is the day you write the entry. The name is the Feature's, in a few words.
- **The lead** is one sentence of at most 25 words: what a person can now do.
- **Then one to five sentences**, in one or more paragraphs: how they reach it, and what changes for them. No list, table, code block, quote, image or `###` heading.
- **The pointer line** is optional and comes last: `Feature: #N.`, `Decision: <path>.`, or both in that order.
- **A link** is written from the repo's root, such as `docs/articles/ui.md#today`, not from `changelog/`: it is read as if it stood in `CHANGELOG.md`, where it ends up.

The entry's anchor is its date and a slug of its name, `2026-12-11-the-changelog`, and it does not change when the entry moves to `CHANGELOG.md`. Two entries may not share one: give a second entry of the same day another name.

`src/changelog.spec.ts` reads the real Changelog and fails on an entry out of form, with its line. A stop inside inline code, inside a number such as `0.11.0`, or after "e.g." or "i.e." ends no sentence.

## Picking the kind

- **Added**: a person can do a thing they could not before. A new command, key, Signal, view or Workflow template.
- **Improved**: a thing they already do works or reads differently. A clearer message, a faster run, a view that shows more.
- **Fixed**: a thing that behaved wrongly no longer does.

When a Feature does two of these, pick the one a person would notice first.

## Writing it plain

- Write to "you", in the present tense: "You see each release", not "Users will be able to see".
- Use short sentences, one idea each.
- Use the terms of `GLOSSARY.md` exactly, and avoid the words it lists under _Avoid_.
- Say what a person can do, not how the code does it. Name no module, function or file of `src/`.
- Leave out the issue's history, and the Tickets: the pointer line links to them.

## The Version line is the release's

The release workflow moves each entry a release ships into `CHANGELOG.md`, writes `Version: X.Y.Z` right under its heading, and deletes its file. An entry without that line is Unreleased. Never write that line yourself.

Once an entry has its `Version:` line it has shipped: never edit it, its heading or its date, so a link to its anchor holds. A later change gets an entry of its own.
