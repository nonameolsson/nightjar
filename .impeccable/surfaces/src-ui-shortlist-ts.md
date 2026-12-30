---
version: 1
slug: "src-ui-shortlist-ts"
primary_target: "src/ui-shortlist.ts"
---

# Surface brief: Shortlist

Scope: the Shortlist tab of `nightjar ui` (`/#shortlist`; src/ui-shortlist.ts; styles in src/styles/shortlist.css, one of the stylesheet's files that src/ui-style.ts joins). Mode: Operate. Visitor: a person with a long backlog, deciding what to merge, what to build next and what to close. Build path: code-led; the shipped CSS is the source of truth. No settled direction beyond what ships: this brief describes it.

Constraints: the shared Constraints in src/ui.ts's brief (src-ui-ts.md). What stands under Recorded is Nightjar's own count and every reason the Session's, and the tab says which is which. A stranger's title is marked and escaped (ADR 0032). The Go is the page's own button. Close is the tab's one write (ADR 1658): one issue at a time, on a second press, with its comment in view.

## Direction contract

THESIS: A short reading list with an order, not a backlog: three ruled lists, read from the top down.
OWN-WORLD: DESIGN.md as it stands: 13px sans with tabular figures, one Hairline between rows, no cards, Ink discs for ranks, the indigo accent for focus and no hue of its own.
STORY: The person reads when it was made and what changed since, merges the finished work, weighs each ranked issue by its reason and its evidence, gives the Go to one, then looks at what may be closed.
FIRST VIEWPORT: The head (made when, its cost, the Session's summary, how many rows changed since), short, so the work comes first. Then Finished work: a row per pull request, the whole row opening it, an outward arrow after its title, saying Ready to merge or what it waits on. Then Build next: the rank's Ink disc, the issue and its title (one underlined link to it) at 14px semibold, what changed since, the reason, Recorded and Milestone, and Give the Go or what it lacks. Then Look done, replaced or doubled: the title as above, what changed since, why, then a quiet Close, whose form takes the button's place with the comment in a field, one Muted line on what the press does, the armed red press and Leave it open; a row that cannot be closed here says why beside a link to the issue. Last, what Nightjar left out in a fold, then whose words and counts these are and the file they come from. A Shortlist file the tab cannot read is one line led by Waiting on you's amber diamond, ending with the command that writes a new one.
FORM: Three lists in one column, the same at 390px as at 1280px.
SIGNATURE: The chip that says a row no longer stands as it was ranked.
FINISH: DESIGN.md is regenerated from the shipped CSS when it changes.
