# A handed-back draft gets its Conflict fix, and keeps its hand-back

Under ADR 0011 and ADR 0079 a Conflict fix runs only on a draft whose Feature carries no Signal. A Feature handed back for its Review keeps its draft open while it waits on the person. The base moves on, the draft conflicts, and the person has to resolve that too. From 27 November to 27 December 2026 Nightjar's drafts had 129 conflicts. Nightjar resolved 34, and 73 of the other 95 were on a Feature that already waited on a person for something else. So a handed-back draft now gets a Conflict fix as well, and the fix leaves the hand-back as it was.

- **Which hand-backs count.** The Feature carries needs info or needs a person, and its latest Build on this machine ended in a hand-back. Conflict fixes made while it was handed back are left out of that, so a draft that conflicts again can get another. Every step of the hand-back is a Review, a Tripwire, a question (a Ticket that waits is one) or red Pull checks. `src/handed-draft.ts` holds the list.
- **Every other one is left alone.** After a check that failed or could not run, a green check is not to be had, and a Conflict fix is pushed only on one. A branch that moved, or a secret found, needs a person before any push. A Cause added later is left alone until someone lists it. So is a Feature the person stopped or took over, and a Signal with no hand-back in this machine's Logbook, as nothing says why it is there.
- **Drafts in line come first.** While one of them is clean, or conflicts and can be fixed, no handed-back draft gets a fix. After them, the handed-back ones that conflict are taken one at a time in each repo, by the Merge order's rules among them alone. The page's Merge order leaves them out, and none of them holds another back, as none can be merged until the person has acted.
- **The hand-back survives the fix.** Its Signal is never taken off, so nothing is put back: a Signal the person takes off meanwhile stays off, and a Go they give stays on. The Status note, the draft's Your move and the open steps are the same after a fix that worked, paused, stopped or faulted.
- **A fix that gives up adds a step.** Merge conflict joins the open steps and replaces none. A Tripwire the fix itself sets off joins them too.
- **The fix does none of the person's steps.** A Tripwire or a Review question can count as done when its file changed since the hand-back. The files are compared across each Conflict fix's merge commit, so what the fix changed does not count.
- **A run that dies in the fix** leaves working beside the hand-back's Signal. The next run takes working off, and does not hand the Feature back as Stranded.

Each entry such a fix writes to the Logbook says it was made while the Feature was handed back. That is what tells its end from the hand-back's. `nightjar ui` goes by it too: the hand-back stays the Feature's latest Build there, with its steps to settle, unless the fix gave up.

Take over writes an entry to the Feature's Logbook, from the page and from `nightjar mcp`. Its Signals alone look like the hand-back before them: a Feature handed back for its Review, given the Go and taken over in the Queue carries needs a person again, and nothing else says it is the person's. The entry holds until the next build begins. It is written only in the repo the Feature builds in, as another repo's Logbook of the same number is another Feature's.

This amends ADR 0011, where a Conflict fix that gives up hands the Feature back afresh, and ADR 0079, where a handed-back Feature gets none. The rest of both stands: `conflicts.fixRounds` counts the fixes that worked, no Review runs after a fix, and a draft a person engaged with is left alone (ADR 0004).

## Considered Options

- **Take the Signal off for the fix and put it back after.** Rejected: a run that dies in between loses the hand-back, and the person's own move on the Signal meanwhile would be written over.
- **Give handed-back drafts a place in the Merge order.** Rejected: a clean one would hold back every other fix while nobody can merge it.
- **Fix every handed-back draft, whatever its Cause.** Rejected: on a red check the fix cannot be pushed, so it only spends.

## Consequences

- A clean draft nobody merges holds these fixes back too, as ADR 0079 has it for the others.
- A hand-back made on another machine gets no fix here, as its Logbook is not here.
- A person who takes a Feature over by hand on the Tracker leaves no entry, so its draft can still get a fix.
