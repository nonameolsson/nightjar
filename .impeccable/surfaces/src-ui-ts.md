---
version: 1
slug: "src-ui-ts"
primary_target: "src/ui.ts"
related_targets: ["src/ui-command.ts","src/ui-style.ts"]
---

# Surface brief: nightjar ui

Scope: the `nightjar ui` page (src/ui.ts; the one stylesheet is the `STYLE` const in src/ui-style.ts, which the Board, the Session page and the Logbook page all inline). Mode: Operate. Visitor: a developer checking their own overnight Queue in seconds. Build path: code-led; the shipped CSS is the source of truth and DESIGN.md is derived from it.

Constraints: single self-contained page, no network or CDN (CSP is default-src 'none'), live updates over server-sent events, GLOSSARY terms, WCAG AA, keyboard operable. The page palette is DESIGN.md's; the brand icon palette (`docs/design/color-scheme.md`) is reference only.

## Direction contract

THESIS: A calm workspace for an unattended factory, in the register of Linear, Notion and Claude (the person's words: "a completely new layout. Dark, light mode. Looking like linear, notion, Claude"). It refuses the colourful ledger: no washed regions; state lives in the 14px marks and their words, and only Waiting on you keeps a faint amber field.
OWN-WORLD: Warm neutral canvas (Notion's paper greys, Claude's ivory warmth) holding one inset content panel with a 12px radius, a hairline and a soft shadow (Linear's app frame); the sidebar sits on the canvas with drawn 16px line icons and the crescent tile; one indigo accent for focus, selection and the primary action; 13px system sans, tabular figures; cards 8px radius on a quiet column field; a System / Light / Dark switch.
STORY: The person glances once and knows what needs them (Your move, first and amber), what finished, and what is building; a title opens the drawer.
FIRST VIEWPORT: Sidebar 232px on the canvas: crescent tile and nightjar, the views with icons and counts, Repos, Workflows, then the Tracker, pull requests and the theme switch at its foot. Right of it the panel: a 48px header bar (repo, run state chip, read times) over the run's numbers, then Today's three sections as flat rows split by Hairlines, with no box round a list.
FORM: seed: none (pinned) "Looking like linear, notion, Claude"
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
