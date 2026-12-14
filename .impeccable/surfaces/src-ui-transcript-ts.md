---
version: 1
slug: "src-ui-transcript-ts"
primary_target: "src/ui-transcript.ts"
related_targets: ["src/ui-session-head.ts", "src/ui-session-context.ts", "src/ui-session-actions.ts"]
---

# Surface brief: a Session's page

Scope: a Session's page of `nightjar ui` (`/sessions/<id>`, a page of its own, not a tab; the Transcript in src/ui-transcript.ts, the header and where the Session sits in src/ui-session-head.ts, the Context and check results in src/ui-session-context.ts, the actions in src/ui-session-actions.ts; styles in src/styles/session.css, one of the stylesheet's files that src/ui-style.ts joins). Mode: Operate. Visitor: a developer reading what the Coding agent did in one Session, or watching it live. Build path: code-led; the shipped CSS is the source of truth. No settled direction beyond what ships: this brief describes it. `npm run ui:dev -- long-session` shows a running Session and a finished one.

Constraints: the shared Constraints in src/ui.ts's brief (src-ui-ts.md).

## Direction contract

THESIS: A header of plain lines, then a Transcript you jump through: no box round the pane, the timeline and the pane in even halves with a Hairline between.
OWN-WORLD: DESIGN.md as it stands: 13px sans, one Hairline, Muted names before values, state marks that differ in shape.
STORY: The person reads the ledger facts and where the Session sits, jumps through the Transcript to the Passage or Tool call that matters, and sees the loops the timeline marks.
FIRST VIEWPORT: Its ledger facts and where it sits as lines of name and value pairs, no box, the draft pull request's facts as chips after its link; Context's tools on their name's line; the Transcript's bar the jumps on one line and its loops in a fold, as the timeline marks each loop's Tool calls; the timeline and the pane in even halves from 900px with a Hairline between, not a box round the pane, and a Tool call's long kind cut to one line, as the pane's heading says it whole.
FORM: Name and value lines, then a two-part transcript reader.
SIGNATURE: The timeline marking each loop's Tool calls, and a failed or changed Passage's own mark.
FINISH: DESIGN.md is regenerated from the shipped CSS when it changes.
