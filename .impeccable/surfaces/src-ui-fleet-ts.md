---
version: 1
slug: "src-ui-fleet-ts"
primary_target: "src/ui-fleet.ts"
related_targets: ["src/ui-style.ts"]
---

# Surface brief: the Fleet

Scope: the Fleet view of `nightjar ui` (src/ui-fleet.ts, its page script FLEET_SCRIPT; styles in the `STYLE` const of src/ui-style.ts). Mode: Operate. Visitor: a developer who opens the Fleet to find what is stuck or failing and act on it within a minute: why it failed, how often, what it cost, then Give the Go, Take over or Stop. The Fleet is a roster of the Features in play, not a history: a settled Feature (its draft opened or merged) leaves it for the Board, the Table and Measures, as a fleet roster drops a unit that has finished. Build path: code-led. The look is DESIGN.md's Colourful Ledger, unchanged; this brief settles composition only.

Constraints: the same as src/ui.ts's brief (one self-contained page, no network, live swaps over server-sent events, GLOSSARY terms, WCAG AA, keyboard operable). Actions stay on a Feature's latest Build only (ADR 0021). Truthful status: a Feature's line shows its latest Build's state, never a better one.

## Direction contract

THESIS: Repo shelves. One line per Feature under its repo, not one row per Build; a Feature's Builds are a run of marks on its line, and its history opens in place. Refuses the category default: one flat table of every run, newest first, every column on every row.
OWN-WORLD: DESIGN.md as it stands: warm paper greys, 13px platform sans with tabular figures, one hairline, the Fleet's Build marks (rounded square, half ring, diamond, triangle, crossed ring, hollow square) with their words, a red or amber wash on a line that needs the person, Focus Blue for focus.
STORY: The person sees which Features need them (washed lines first, in each repo), reads under each washed line why it ended and what to do about it (its Cause, the reason, the Cause's move), reads a Feature's run of marks to see how its Builds went, opens it to read each Build's kind, state, time, cost and whole reason (a reason that repeats is said once), and presses Give the Go, Take over or Stop in the line’s Actions cell, the last column, which stays in view.
FIRST VIEWPORT: The bar; the health strip (need you, building now, queued as its switches, chips that add up, need you's figure the largest; then failed in 24 hours and spend today as plain facts); the count with Show every Feature's Builds, the Repo menu where there is more than one repo, More filters (the Started, Feature, Base and Sweep menus folded beneath) and About the Fleet; one line saying what each drawn mark means and the keys; column heads once, over the first shelf; then each repo as a section headed by its name, its counts and today's spend, holding a table of Feature lines: state of the latest Build with an open button, id, title with the latest Build's kind, the run of marks oldest first (one mark for one Build), Standing where it differs from the state, When the latest Build ended (how long ago today, or how long it has run), cost of all its Builds, actions; under a Failed or Handed back line, a reason row on its wash. Lines are 32px on 4px by 8px cells; every repo's table gives its columns the same widths, so the shelves line up and the title takes what is left. An opened Feature shows its Builds beneath, newest first, as a nested table of 28px rows; a Build's (and a Sweep row's) Logbook, pull request and compare are plain underlined links, not bordered buttons, as nothing waits to be pressed there. Sweep grids stay above the repos. At 760px and below each line stacks as a block (state with when and cost; id and title on one line; why it ended and the move; run of marks and Standing; actions), each Build and Sweep row likewise, and the column heads go, so nothing scrolls sideways.
FORM: Repo shelves, my 5th of 7 grounded structures, dealt as the lead. seed:071b58476a193af2
SIGNATURE: The run of marks: each Build of a Feature as its own state mark, oldest first, the latest ringed, each a link to that Build in the Logbook; and "Same reason as the 4th Build" in place of a repeated error.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
