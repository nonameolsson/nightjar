---
version: 1
slug: "src-ui-measures-tab-ts"
primary_target: "src/ui-measures-tab.ts"
related_targets: ["src/ui-measures.ts"]
---

# Surface brief: Measures

Scope: the Measures view of `nightjar ui` (`/#measures`; src/ui-measures-tab.ts, with the figures computed in src/ui-measures.ts; styles in src/styles/measures.css, one of the stylesheet's files that src/ui-style.ts joins). Mode: Operate. Visitor: a developer asking what the overnight runs cost and what was lost or reworked. Build path: code-led; the shipped CSS is the source of truth. No settled direction beyond what ships: this brief describes it.

Constraints: the shared Constraints in src/ui.ts's brief (src-ui-ts.md).

## Direction contract

THESIS: Figures on Hairlines, not cards: ranked lines and ruled tables, with the one hue that matters (Fault Red for what was lost) used as a bar and a wash.
OWN-WORLD: DESIGN.md as it stands: tabular figures at 13px, one Hairline, Muted for counts, shares and changes, a Muted triangle and words for a change.
STORY: The person picks a period, reads the lead (what was lost, and what to change first), then the six figures, then where the money went, then the Flow and Retros to see whether a change helped.
FIRST VIEWPORT: The period picker; the lead in Fault Red's wash beside Change first in amber's; the six figures on Hairlines; then Lost or reworked as one Hairline-split row per kind, one line each (its name, Pull-check fixes and Conflict fixes after the red-checks and conflict marks in Fault Red, its Fault Red bar in a column of its own, its dollars in tabular figures, its share and its change in Muted, what no change prevents on a Muted line under it ending at the dollars); Where the money went as two ranked lists, by kind of work over by model, a row a line with the dollars down one edge and the note after them in Muted; the daily chart with its days table folded under it; Flow; then Retros, each a Hairline-ruled table whose side is one line, its counts in Muted at the cell's start and its figure at the end, the change a Muted triangle and words. At 760px and below a Lost row puts its share and change on one line under its name, a ranked row its bar under its name, and a Retro's table stacks each measure's name over its Before, After and change, so nothing scrolls sideways. `npm run ui:dev -- measures` shows six months of past Features for it.
FORM: Ranked lines and ruled tables on Paper; no box round a figure.
SIGNATURE: The Fault Red bar in its own column, so the eye ranks the losses before it reads a word.
FINISH: DESIGN.md is regenerated from the shipped CSS when it changes.
