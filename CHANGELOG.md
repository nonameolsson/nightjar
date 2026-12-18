# Changelog

What each release of Nightjar added, improved and fixed. Each entry is one Feature, newest first, under a heading of its date, its kind and its name. An entry with no `Version:` line is Unreleased: it is on `main` and no release holds it yet. How to write one is in `docs/agents/changelog.md`.

## 2026-12-17 — Added — A Learn section in the docs

A new Learn section of the docs shows how to cut work into Features and Tickets, how Signals steer a build, and what it does.

Start with Features and Tickets under Learn on the docs site, then Signals and the Go, which follows one Feature's Signals from the Go to its draft, and end with Shape the build: Workflows, which says how a Workflow adds Steps, Helpers, Takes and a stronger model to a build. One build, start to finish follows the sandbox, the check, fix rounds and the commits to the draft pull request, and says what the Status note on a Feature holds. Why a build stopped: the Cause says what each Cause and its family asks of you, and what a Stranded Feature and an already-done Ticket are, and Watching from afar says where each Feature stands, what a Slot is and what the Logbook shows. What it may spend, and when it waits says what caps a Ticket and a day, why a run pauses and loses nothing, and how Nightjar tries again after a passing fault, Talk back on the draft says how Nightjar answers your comments and keeps its drafts green and mergeable, The Review says how fresh Sessions read the whole change, fix what they can and leave you Choices for the rest, and how Nightjar tells a flaky test or a red base from the Feature's own failure, shows each new test fails without the change, and holds a branch that changes what judges it is in Is the check telling the truth? Each term they explain, such as Feature, Ticket, Signal, Session, Status note, Cause, Slot, Logbook, Feedback, Conflict fix, Review, Choice, Base run, Proof run, Tripwire, Workflow, Step and Helper, now links to them from Words, and Write a Feature, The Go, Run it, Configure, The draft pull request, When the check is red, Proof, Workflows, The Fleet, The Logbook, Your own settings, Limits, Run unattended, Join a repo, Troubleshooting, the Ticket contract and `nightjar ui` point to them for the ideas.

Feature: #1298.

## 2026-12-16 — Fixed — A closed Feature leaves the Fleet

A Feature whose issue is closed on the Tracker no longer stays on the Fleet, so Need you counts only Features that want you.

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
