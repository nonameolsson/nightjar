---
version: 1
slug: "src-ui-workflows-ts"
primary_target: "src/ui-workflows.ts"
related_targets: ["src/ui-map.ts"]
---

# Surface brief: Workflows

Scope: the Workflows pages of `nightjar ui` (`/workflows` and `/workflows/<name>`; src/ui-workflows.ts, sharing the map and the Map/Table switch of src/ui-map.ts with the Logbook; styles in src/styles/workflows.css, one of the stylesheet's files that src/ui-style.ts joins). Mode: Operate. Visitor: a developer checking which Workflow a Feature gets, what its Steps are, and what it adds to the sandbox. Build path: code-led; the shipped CSS is the source of truth. No settled direction beyond what ships: this brief describes it.

Constraints: the shared Constraints in src/ui.ts's brief (src-ui-ts.md). A Workflow only adds Steps; it never loosens the deny rules.

## Direction contract

THESIS: A page of rows and one drawing, with no boxes: the build loop is the picture, the facts are lines around it. A Workflow box is washed by who runs it.
OWN-WORLD: DESIGN.md as it stands: 13px sans, one Hairline, 32px table rows, the indigo accent for the Map and Table switch.
STORY: The person scans the list for a Workflow, opens it, reads the build loop to see where its Steps sit, opens a box for its detail, and reads what it adds beside where a person comes in.
FIRST VIEWPORT: On `/workflows`: one Hairline-split row per Workflow, its name and how a Feature gets it beside its Steps, Output and what it adds to the sandbox, those facts' names said once over the first row where the columns line up, and at 760px and below each fact a line with its name in Muted before it. On a Workflow's page (`/workflows/<name>`): its name, how a Feature gets it and the other Workflows at the line's end, then no boxes: the build loop across the whole width, its drawing out to the gutters so more of it shows, with its Map and Table switch (the table's rows 32px, stacked at 760px and below; the Conflict fix and Pull-check fix boxes and rows lead with the conflict and red-checks marks, Muted where the box is off) and the open box's detail under it, which says what fact a fix box answers by that fact's chip; then, under a Hairline, what the Workflow adds beside where a person comes in, side by side from 1100px and one under the other below.
FORM: A list of rows, then one wide drawing with a table twin.
SIGNATURE: The build loop drawn edge to edge, its boxes washed by who runs each Step.
FINISH: DESIGN.md is regenerated from the shipped CSS when it changes.
