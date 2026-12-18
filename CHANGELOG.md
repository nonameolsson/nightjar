# Changelog

What each release of Nightjar added, improved and fixed. Each entry is one Feature, newest first, under a heading of its date, its kind and its name. An entry with no `Version:` line is Unreleased: it is on `main` and no release holds it yet. How to write one is in `docs/agents/changelog.md`.

## 2026-12-17 — Improved — The Review on the Logbook map, round by round

See on a Feature's Logbook map which Review round is in flight, what each round asked for, and when the Feature comes back to you.

The Review is one part with a column for each round, Standards above Spec, each with a mark and a word. An issue only you can settle wears the amber diamond; one a Session can fix wears a grey loop. The fix between two rounds sits on the arrow, and the rounds still to run are dashed. A Review handed back turns amber, and its draft pull request says "opened: your move" with the issues Still open. Built Tickets fold into one stacked box, and a Workflow Step that goes round (one with an `until`) is drawn the same way, a column for each round with the items it left.

Feature: #1322.

## 2026-12-16 — Improved — One word, one mark and one count in nightjar ui

See at a glance where a Feature is, and how Nightjar's last piece of work on it ended, in every view of `nightjar ui`.

A Fleet line says why its Feature stands where it does, or "Not on the Board" and why. Build states have line glyphs of their own, so a filled mark always means a Standing, and Merged is a check. Each card shows its last Build, and the Handbook maps each Build state to the Standings it can lead to.

The header's "your move" says what it is made of, and the Fleet's "need you" is now "to look at". The Table, Today and the Overview use one word for each Standing and outcome, and a Queue card shows its open draft's facts.

Feature: #821.

## 2026-12-16 — Fixed — A closed Feature leaves the Fleet

A Feature whose issue is closed on the Tracker no longer stays on the Fleet, so "to look at" counts only Features that want you.

When the latest Build of a closed Feature Failed, was Handed back or Stopped, its line goes, with its Give the Go and Take over buttons. Its Builds stay in Measures and its Logbook. A Feature still building or queued stays, so you can Stop it. Where the page cannot tell whether an issue is closed, the Feature stays listed.

Feature: #1247.

## 2026-12-16 — Added — The package's Reference and a client quick start

Read a run or check Tickets from your own code, with a quick start and a Reference entry for every export of the package.

Start with Read a run from your own code in the guide. Each entry point, `@nonameolsson/nightjar`, `@nonameolsson/nightjar/run` and `@nonameolsson/nightjar/tickets`, has a Reference page with each export's signature and what it does.

Decision: `docs/adr/0015-a-client-reads-run-state-through-the-exported-reader.md`.

## 2026-12-16 — Added — The Changelog

See what each release of Nightjar added, improved and fixed, on the docs site and in `nightjar ui`.

You open it from the Changelog link in the sidebar of `nightjar ui`. After you upgrade, that link is marked New until you open it, and the entries of the releases you have not seen are marked New there.

Feature: #1086. Decision: `docs/adr/0057-a-changelog-entry-per-feature-stamped-with-its-release.md`.
