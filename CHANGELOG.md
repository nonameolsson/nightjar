# Changelog

What each release of Nightjar added, improved and fixed. Each entry is one Feature, newest first, under a heading of its date, its kind and its name. An entry with no `Version:` line is Unreleased: it is on `main` and no release holds it yet. How to write one is in `docs/agents/changelog.md`.

## 2026-12-16 — Improved — One word, one mark and one count in nightjar ui

See at a glance where a Feature is, and how Nightjar's last piece of work on it ended, in every view of `nightjar ui`.

A Fleet line says why its Feature stands where it does, or "Not on the Board" and why. Build states have line glyphs of their own, so a filled mark always means a Standing, and Merged is a check. Each card shows its last Build, and the Handbook maps each Build state to the Standings it can lead to.

The header's "your move" says what it is made of, and the Fleet's "need you" is now "to look at". The Table, Today and the Overview use one word for each Standing and outcome, and a Queue card shows its open draft's facts.

Feature: #821.

## 2026-12-16 — Added — The Changelog

See what each release of Nightjar added, improved and fixed, on the docs site and in `nightjar ui`.

You open it from the Changelog link in the sidebar of `nightjar ui`. After you upgrade, that link is marked New until you open it, and the entries of the releases you have not seen are marked New there.

Feature: #1086. Decision: `docs/adr/0057-a-changelog-entry-per-feature-stamped-with-its-release.md`.
