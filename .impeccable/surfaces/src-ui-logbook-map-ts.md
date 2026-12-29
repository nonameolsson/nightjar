---
version: 1
slug: "src-ui-logbook-map-ts"
primary_target: "src/ui-logbook-map.ts"
related_targets: ["src/ui-logbook-summary.ts", "src/ui-logbook-tabs.ts", "src/ui-feature.ts", "src/ui-trail.ts"]
---

# Surface brief: a Feature's Logbook

Scope: a Feature's Logbook page of `nightjar ui` (`/features/<id>`, a page of its own, not a tab; the run map in src/ui-logbook-map.ts, the Feature's drawer panel in src/ui-feature.ts, the trail back to the view you came from in src/ui-trail.ts; styles in src/styles/logbook.css, one of the stylesheet's files that src/ui-style.ts joins). Mode: Operate. Visitor: a developer reading how one Feature's build went, part by part. Build path: code-led; the shipped CSS is the source of truth. No settled direction beyond what ships: this brief describes it.

Constraints: the shared Constraints in src/ui.ts's brief (src-ui-ts.md).

## Direction contract

THESIS: No boxes but the status box and the map's washed boxes; the first tab tells the whole Feature in rows, and the build is a map you read left to right, its entries Hairline-split beneath.
OWN-WORLD: DESIGN.md as it stands: a Logbook box washed by how it stands, 32px table rows, one Hairline, Muted lines for counts.
STORY: The person sees how the Feature stands and their next move in the status box, gives the Go there when nothing needs an answer, settles what is theirs in To settle, one press away, and reads the Summary for what was built, what went wrong and whether it was settled. The map, a tab away, holds each part's entries. The full record and the Feature's facts are each one tab away.
FIRST VIEWPORT: Under the heading, its Sessions, any note on lines that could not be read, and the status box (src/ui-logbook-status.ts: headline, one sentence, one button, what comes after it, and for a Review's hand-back two quiet folds, the Open issues a Session can fix and the other ways to finish); then the row of tabs (src/ui-logbook-tabs.ts), Summary open. To settle, only while something is the person's to answer: their questions with their Choices, or the numbered steps with the Go last. Summary: one line of figures, then a row for each part across every Build, its state mark, name and title with its state in a column at the right (under the title on a phone) and what happened on a Muted line under it, the smooth Tickets folded into one row. Map: The build (the map out to the gutters, or its table with 32px rows that stacks a part a block at 760px and below), with no part open until one is picked; then the open part's name and state on one line, its Sessions, cost, time and rounds on a Muted line, and its entries, each split by a Hairline. Entries: every entry, unfolded, its number on the tab. Details: the Builds, a line each with when it ran; then This Feature, a label and a value a line (the pull request's facts as chips on a wrapping line under its link, worst first, as the Table draws them), its Steps and its cost by kind of Session. Its rules are scoped to `.lb-body`, so the Workflows pages, which share the map, `.wf-card` and the Map/Table switch, keep theirs.
FORM: Status box, then one row of tabs over one panel, in one column at every width.
SIGNATURE: The map's solid, still ring round the part in flight, and each part's state mark in its own shape.
FINISH: DESIGN.md is regenerated from the shipped CSS when it changes.
