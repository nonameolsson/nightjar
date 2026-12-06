---
version: 1
slug: "src-ui-fleet-ts"
primary_target: "src/ui-fleet.ts"
related_targets: ["src/ui-style.ts"]
---

# Surface brief: the Fleet

Scope: the Fleet view of `nightjar ui` (src/ui-fleet.ts, its page script FLEET_SCRIPT; styles in the `STYLE` const of src/ui-style.ts). Mode: Operate. Visitor: a developer who opens the Fleet to read one Feature's Build history and act on it: why it failed, how often, what it cost, then Give the Go or Take over. Build path: code-led. The look is DESIGN.md's Colourful Ledger, unchanged; this brief settles composition only.

Constraints: the same as src/ui.ts's brief (one self-contained page, no network, live swaps over server-sent events, GLOSSARY terms, WCAG AA, keyboard operable). Actions stay on a Feature's latest Build only (ADR 0021). Truthful status: a Feature's line shows its latest Build's state, never a better one.

## Direction contract

THESIS: Repo shelves. One line per Feature under its repo, not one row per Build; a Feature's Builds are a run of marks on its line, and its history opens in place. Refuses the category default: one flat table of every run, newest first, every column on every row.
OWN-WORLD: DESIGN.md as it stands: warm paper greys, 13px platform sans with tabular figures, one hairline, the Fleet's Build marks (rounded square, half ring, diamond, triangle, crossed ring, hollow square) with their words, a red or amber wash on a line that needs the person, Focus Blue for focus.
STORY: The person sees which Features need them (washed lines first, in each repo), reads a Feature's run of marks to see how its Builds went, opens it to read each Build's kind, state, time, cost and reason (a reason that repeats is said once), and presses Give the Go, Take over or Stop in the line’s Actions cell, the last column, which stays in view.
FIRST VIEWPORT: The bar; the health strip; the filters on one line; the count with Open every Feature beside it; then each repo as a section headed by its name, its counts and today's spend, holding a table of Feature lines: state of the latest Build with an open button, id, title with the latest Build's kind, the run of marks oldest first, Standing, when the latest Build ended (or how long it has run), cost of all its Builds, actions. An opened Feature shows its Builds beneath, newest first, as a nested table. Sweep grids stay above the repos.
FORM: Repo shelves, my 5th of 7 grounded structures, dealt as the lead. seed:071b58476a193af2
SIGNATURE: The run of marks: each Build of a Feature as its own state mark, oldest first, the latest ringed, each a link to that Build in the Logbook; and "Same reason as the 4th Build" in place of a repeated error.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
