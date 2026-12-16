# Changelog

What each release of Nightjar added, improved and fixed. Each entry is one Feature, newest first, under a heading of its date, its kind and its name. An entry with no `Version:` line is Unreleased: it is on `main` and no release holds it yet. How to write one is in `docs/agents/changelog.md`.

## 2026-12-16 — Added — The Verifier

Have each acceptance criterion tested by a spec that a Session which never saw the build wrote and Nightjar runs itself.

Set `verifier.enabled` in `factory.json`, with `tests`. Nightjar runs each spec on the base commit and on the branch, then throws it away. Red on the base and green on the branch is met; green on both is not verified; red on the branch is not met. The draft's Review section names each spec and its result beside its criterion. A not met criterion keeps the Review at changes and goes to a Review round, and the draft still opens.

Feature: #462. Decision: `docs/adr/0058-the-verifier-proves-each-criterion-with-a-spec-nightjar-runs.md`.

## 2026-12-16 — Added — The Changelog

See what each release of Nightjar added, improved and fixed, on the docs site and in `nightjar ui`.

You open it from the Changelog link in the sidebar of `nightjar ui`. After you upgrade, that link is marked New until you open it, and the entries of the releases you have not seen are marked New there.

Feature: #1086. Decision: `docs/adr/0057-a-changelog-entry-per-feature-stamped-with-its-release.md`.
