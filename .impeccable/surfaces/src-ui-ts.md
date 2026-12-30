---
version: 1
slug: "src-ui-ts"
primary_target: "src/ui.ts"
related_targets: ["src/ui-command.ts", "src/ui-style.ts", "src/ui-views.ts", "src/ui-glance.ts"]
---

# Surface brief: nightjar ui (the shell, Today, Board, Table and Overview)

Scope: the `nightjar ui` page (src/ui.ts; the one stylesheet is the CSS files in src/styles/, which src/ui-style.ts joins into `STYLE` in the cascade's order and the Board, the Session page and the Logbook page all inline). Mode: Operate. Visitor: a developer checking their own overnight Queue in seconds. Build path: code-led; the shipped CSS is the source of truth and DESIGN.md is derived from it.

Which brief a `--target` reaches (the choice for #1044): Today, the Board, the Table and the Overview are all drawn by src/ui.ts (`today`, `board`, `table` and the `overview*` functions) and own no module, so this one brief holds all four, each under its own heading below; `impeccable context --target src/ui.ts` (or `src/ui-views.ts`, the list of Views, or `src/ui-glance.ts`, Today's since-you-left window and the tab title) loads it. Every other view has its own brief with its own `primary_target`, and no two briefs claim the same one:

| View | Brief | primary_target |
| --- | --- | --- |
| Today, Board, Table, Overview, the sidebar | src-ui-ts.md (this file) | src/ui.ts |
| Fleet | src-ui-fleet-ts.md | src/ui-fleet.ts |
| Measures | src-ui-measures-tab-ts.md | src/ui-measures-tab.ts |
| Workflows | src-ui-workflows-ts.md | src/ui-workflows.ts |
| Logbook | src-ui-logbook-map-ts.md | src/ui-logbook-map.ts |
| Session | src-ui-transcript-ts.md | src/ui-transcript.ts |
| Survey | src-ui-survey-ts.md | src/ui-survey.ts |
| The factory (`/factory`, a page and no view) | src-ui-factory-ts.md | src/ui-factory.ts |

Constraints (the one place; the other briefs refer here): single self-contained page, no network or CDN (CSP is default-src 'none'; the Dusk looks' typefaces and bird come from the page's own `/look/`, ADR 0063), live updates over server-sent events, GLOSSARY terms, WCAG AA, keyboard operable. The page palette is DESIGN.md's. A change is looked at in all three looks, Quiet, Dusk and Dusk 2 (ADR 0068), light and dark.

## Direction contract

THESIS: A calm workspace for an unattended factory, in the register of Linear, Notion and Claude (the person's words: "a completely new layout. Dark, light mode. Looking like linear, notion, Claude"). It refuses the colourful ledger: no washed regions; state lives in the 14px marks and their words, and only Waiting on you keeps a faint amber field.
OWN-WORLD: Warm neutral canvas (Notion's paper greys, Claude's ivory warmth) holding one inset content panel with a 12px radius, a hairline and a soft shadow (Linear's app frame); the sidebar sits on the canvas with drawn 16px line icons and the crescent tile; one indigo accent for focus, selection and the primary action; 13px system sans, tabular figures; cards 8px radius on a quiet column field; a System / Light / Dark switch.
STORY: The person glances once and knows what needs them (Your move, first and amber), what finished, and what is building; a title opens the drawer.
FIRST VIEWPORT (the shell and Today): Sidebar 232px on the canvas: crescent tile and nightjar, the views with icons and counts, Repos, Workflows, then the Tracker, pull requests and the theme switch at its foot. Right of it the panel: a 48px header bar (repo, run state chip, read times) over the run's numbers, then Today's three sections as flat rows split by Hairlines, with no box round a list; each section's head leads with its icon on a tile of its hue, and Your move groups its rows into Cause families, each with its icon, hue and count, each row led by its Cause's own icon (the person's ask in December 2026: "some apps use icons and colors to distinguish and communicate statuses, and groups of related items").
FORM: seed: none (pinned) "Looking like linear, notion, Claude"
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

The views below share the contract above; DESIGN.md's rules (the Marks Carry State Rule, the Flat Rows Rule, the Two Line Pull Request Rule, the Quiet Table Row Rule) give their detail.

## A phone (760px and below)

FIRST VIEWPORT: The view's name set large with the repo and the run's state under it, held at the top; the run's numbers, then Your move; at the foot, in a thumb's reach, the tab bar of Today, Board, Fleet, Measures and More. The person's words: "reshape the phone layout of nightjar ui. make it feel like mobile app". The world above is kept: no new hue, face or mark. More, the drawer and How this works rise as sheets a swipe puts away. DESIGN.md's Phone Is An App Rule and ADR 0080 hold the detail; the factory (`/factory`) keeps the phone layout of its own.

## Board (`/#board`)

FIRST VIEWPORT: The six Mats, one per Standing: Shelf, Queue, Building, Waiting on you, Pull request, Merged, side by side as columns from 1080px of Board width, stacked below that with Waiting on you first (then Building, Pull request, Queue, Shelf, Merged, by CSS `order` only). Each Mat is a column on Surface 2 with a 5% field of its hue (only Waiting on you keeps a full amber field), its head holding its mark, name, count pill and fold button; its sentence is in the folded Key. Its Features are cards on Paper with the 8px radius and a 1px soft shadow, no coloured edge: the id inline before the title and Logbook, the Standing's words and next mover in Muted, its Tickets' marks and Steps bar in one strip; a Waiting on you card keeps its Cause and Next step. The Pull request Mat lists the cards to fix first and its head counts each pull-request fact by its mark; a Pull request card is two lines (the id and title, then its draft or published mark, the one worst fact and how long ago it opened), with Open pull request as a plain link under them, and the rest in the drawer. A Feature handed back with its pull request open leads with Waiting on you's diamond beside its Cause (ADR 0042). A Mat folded by hand moves in place (FLIP), and a card a live event moves glides between Mats. Merged starts folded.

## Table (`/#table`)

FIRST VIEWPORT: The Standing chips and the Outcome chips in one line, then one 32px row per Feature on Paper, split by a Hairline, sortable by each column's head; in its own order a head row per Standing on its hue's wash (a fold button with its mark, name and count; for Pull request a tally of each fact by its mark) starts each Standing's rows, and the heads hide under a column's sort, when each title leads with its Standing's mark. A row says nothing its head says: no State column, no usual mover. A Pull request row's Outcome draws each fact with its own 14px mark, worst first, those to fix leading the Standing; Waiting on you's Answer or Give the Go is the one control at rest, and the pull request and Logbook links show over the row's end on hover or focus. At 760px and below each row stacks as a block and the column heads become a line of sort buttons, so nothing sits off to the side.

## Overview (`/#overview`)

FIRST VIEWPORT: The last seven days' counts and the Measures' line, then one section per Standing in the stacked Board's order (Waiting on you, Building, Pull request, Queue, Shelf, Merged), its mark, name and count at its head and its Features as flat rows split by a Hairline, the id inline before the title, with no box round a list; only Waiting on you's section keeps its amber field. A Pull request row lists those to fix first and draws each fact of its pull request by its mark, and the Pull request head counts each fact; a Pull request or Merged row keeps its facts and its pull request as a plain link together at the row's end; a Building line has its Last Build, then its clock and cost at its end. Then All Logbooks, one Hairline-split row each with its Sessions, cost and last time at its end, in as many columns of at least 30rem as the width holds.

A mark and its words say a Standing first on every one of these views; no banner.
