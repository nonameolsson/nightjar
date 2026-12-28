# A hand-back comment says what to do, and the Status note says where things stand

A person could not tell from Nightjar's comments what they were for, or why to take the next step. Between 12 and 27 December 2026 Nightjar posted 105 Waiting on you comments on its own repo, of 140 words at the median. Twelve of the 23 posted from 23 December on held no next step, only a link to the pull request. They opened with Nightjar's own words ("1 Tripwire holds it for a person"), told the person to swap two labels without saying that this starts the build again, and repeated most of the Status note posted seconds before.

So each text has one job:

- **The hand-back comment says what to do.** Its headline is the person's move ("Decide: keep or undo the change to `package.json`"), not a state word. One or two sentences say why Nightjar stopped. Then come the steps, each with what it leads to. A step that swaps labels says what Nightjar does next.
- **It is short.** Its fixed words are 80 at most, which a spec holds. Output, Review text and long lists stay in the pull request, or fold under Details when there is none.
- **It is in plain words.** Feature, Ticket and Review are the only terms of Nightjar's it uses. A label is named only in the step that changes it. One link at the end goes to the Article on that kind of stop, which has the terms.
- **It lists every step.** A hand-back that asks several moves lists them all in the comment, in the order of ADR 0066, one line each.
- **One stop posts one comment, on the Feature,** and names each Ticket that needs the person. A question about a Ticket is the exception: it goes on that Ticket, as Nightjar reads the answer there.
- **No comment when there is nothing to do.** A Retry after a passing fault shows on the Status note only. The third passing fault in a row hands the Feature back, with a comment.
- **The Status note says where things stand.** It holds the state, the Tickets, the pull request, and a link to the comment that waits on the person. Its earlier runs are folded. The one exception is a hand-back of several steps: the note keeps the list it ticks (ADR 0066).
- **The page says the same sentences.** `nightjar ui` and the comments share each Next step, so they never disagree. The names of the Causes stay in the page's headings and in the Articles.

A Session writes its questions itself, so the 80 words do not count them. It is told to keep each to 40 words, in plain words, with the answer it suggests. An Exploration's write-up is as long as it needs: it opens with the likely cause in a sentence or two, then what the person can do, and folds the rest.

This changes parts of three decisions, and the rest of each stands: ADR 0012, where the note carried the Next step and the comment opened with the note's headline; ADR 0038, where a Retry comments on every try; and ADR 0066, where the comment only counts the steps and points at the note.

## Considered Options

- **Keep the text and explain the terms better.** Tried, by linking each term to its definition (ADR 0053's dictionary). Rejected for comments: a reader still has to leave the comment to learn what they are asked.
- **Only the pull request says what to do, and the comment links to it.** What a comment did where the pull request has a Your move box. Rejected: a comment that says "Waiting on you" and not for what is the one a person cannot act on.
- **Keep a comment for each Retry, so none happens unseen** (ADR 0038). Rejected: 49 comments in those two weeks said "Nothing to do" and buried the ones that asked for something. The Status note still shows each Retry.
- **Drop the comment and keep the Status note alone.** Rejected: an edit notifies nobody, with a Nightjar App or without, so nothing would tell a person that a Feature waits.

## Consequences

- GitHub notifies a person of a hand-back comment only when Nightjar acts through a Nightjar App (ADR 0051). Without one the comment is the person's own, and GitHub does not tell them of it. Clear words do not change that.
- `nightjar ui` reads a Feature's reason and Next step back from the Status note when this machine has no record of its own. Once the note no longer shows them, it must carry them in a hidden line, as it does the Cause.
- An old hand-back comment is not worded to stay true. It is collapsed once the Feature moves on (#1205), so it needs no commit in its headline and no pointer to the Status note.
- Triage notes, issue bodies and the pull request body keep their text for now. They are to follow the same rules later.
