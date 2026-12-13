---
version: 1
slug: "src-ui-survey-ts"
primary_target: "src/ui-survey.ts"
related_targets: ["src/ui-survey-make.ts"]
---

# Surface brief: Survey

Scope: the Survey tab of `nightjar ui` (`/#survey`; src/ui-survey.ts, with Make this the Feature in src/ui-survey-make.ts; styles in src/styles/survey.css, one of the stylesheet's files that src/ui-style.ts joins). Mode: Operate. Visitor: a developer reading the newest Survey of their repo to pick the refactor Nightjar builds next. Build path: code-led; the shipped CSS is the source of truth. No settled direction beyond what ships: this brief describes it.

Constraints: the shared Constraints in src/ui.ts's brief (src-ui-ts.md). Nightjar draws every figure from the Survey file's measures; the Session wrote only words, and each reaches the page escaped (ADR 0032).

## Direction contract

THESIS: A reading page, not a dashboard: a scatter with no hue and a card per candidate, the figures in ruled tables.
OWN-WORLD: DESIGN.md as it stands: 13px sans with tabular figures, one Hairline, cards on Paper with the 8px radius and no shadow, Ink discs for ranks, the indigo accent for focus.
STORY: The person reads what was surveyed and the Session's summary, finds the candidates' files on the scatter by their numbers, reads each card's why, files and Tickets, and presses Make this the Feature on the one to build.
FIRST VIEWPORT: The head of what was surveyed and the summary; the scatter of every measured file by its lines and its commits (a 3px dot each, solid where a test names it, hollow where none does, dashed medians, each candidate's files a numbered Ink disc), scrolling sideways inside its box below 600px; then a card per candidate in the Session's order (its rank, title at 16px semibold and kind chip; why, the ADR line, its files in Hairline-ruled rows, its Tickets in a fold; Make this the Feature last, or the Feature it made, or why the page cannot make one); then the measures as tables. A Survey file the tab cannot read is one line led by Waiting on you's amber diamond, ending with the command that writes a new one.
FORM: A drawing, then cards, then tables.
SIGNATURE: The numbered discs that tie a card to its files on the scatter.
FINISH: DESIGN.md is regenerated from the shipped CSS when it changes.
