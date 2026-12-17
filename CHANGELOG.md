# Changelog

What each release of Nightjar added, improved and fixed. Each entry is one Feature, newest first, under a heading of its date, its kind and its name. An entry with no `Version:` line is Unreleased: it is on `main` and no release holds it yet. How to write one is in `docs/agents/changelog.md`.

## 2026-12-16 — Fixed — A run merges the base into a branch behind it

A run now merges the base into a Feature's branch that is behind it, before the first Ticket.

Tickets are no longer built and checked on code the base has since replaced. The merge is one commit with a `Factory-Base` trailer, and it goes out with the run's next push. A merge that would conflict is undone, and the run builds on the branch as it was. The Logbook and `nightjar ui` say whether the merge was made or undone. No setting turns it off.

Feature: #408. Decision: `docs/adr/0034-a-build-run-merges-the-base-into-a-branch-behind-it.md`.

## 2026-12-16 — Added — The Changelog

See what each release of Nightjar added, improved and fixed, on the docs site and in `nightjar ui`.

You open it from the Changelog link in the sidebar of `nightjar ui`. After you upgrade, that link is marked New until you open it, and the entries of the releases you have not seen are marked New there.

Feature: #1086. Decision: `docs/adr/0057-a-changelog-entry-per-feature-stamped-with-its-release.md`.
