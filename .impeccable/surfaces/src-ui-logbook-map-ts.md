---
version: 1
slug: "src-ui-logbook-map-ts"
primary_target: "src/ui-logbook-map.ts"
related_targets: ["src/ui-feature.ts", "src/ui-trail.ts"]
---

# Surface brief: a Feature's Logbook

Scope: a Feature's Logbook page of `nightjar ui` (`/features/<id>`, a page of its own, not a tab; the run map in src/ui-logbook-map.ts, the Feature's drawer panel in src/ui-feature.ts, the trail back to the view you came from in src/ui-trail.ts; styles in src/styles/logbook.css, one of the stylesheet's files that src/ui-style.ts joins). Mode: Operate. Visitor: a developer reading how one Feature's build went, part by part. Build path: code-led; the shipped CSS is the source of truth. No settled direction beyond what ships: this brief describes it.

Constraints: the shared Constraints in src/ui.ts's brief (src-ui-ts.md).

## Direction contract

THESIS: No boxes but the Standing's banner and the map's washed boxes; the build is a map you read left to right, its entries Hairline-split beneath.
OWN-WORLD: DESIGN.md as it stands: a Logbook box washed by how it stands, 32px table rows, one Hairline, Muted lines for counts.
STORY: The person sees the Standing in the banner, reads the map to find the part that went wrong or is in flight, opens it for its entries, and keeps This build's facts beside them.
FIRST VIEWPORT: Under the heading, its Sessions and cost and the banner; The build (the map out to the gutter, or its table with 32px rows that stacks a part a block at 760px and below); the open part's name and state on one line and its Sessions, cost, time and rounds on a Muted line; its entries, then Every entry folded, each split by a Hairline. This build is a column beside them from 1100px, set off by a Hairline, its facts a label and a value a line (the pull request's facts as chips on a wrapping line under its link, worst first, as the Table draws them); the banner's conflict line leads with the conflict chip, and under them below that. Its rules are scoped to `.lb-body`, so the Workflows pages, which share the map, `.wf-card` and the Map/Table switch, keep theirs.
FORM: Banner, then map or table, then entries; a column of facts at wide widths.
SIGNATURE: The map's solid, still ring round the part in flight, and each part's state mark in its own shape.
FINISH: DESIGN.md is regenerated from the shipped CSS when it changes.
