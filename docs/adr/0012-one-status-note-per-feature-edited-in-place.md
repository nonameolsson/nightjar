# One Status note per Feature, edited in place; a person is told by a new comment

Nightjar used to post a new comment on a Feature for every event, so a Feature built more than once filled up with stale comments, and some events, like a pause, said nothing on the Tracker at all. Now Nightjar keeps one Status note on each Feature and rewrites it as the build goes on. The note opens with the Board's state word and one sentence, then lists the Tickets, the pull request, the Next step, and one line for each earlier run. Editing a comment notifies no one. So when a Feature needs a person, Nightjar still posts a new comment that stands on its own: the headline, the cause, and the Next step. Every way a Feature ends leaves its word in the Status note, including a pause, a stop, or a fault. The Status note is a summary: the pull request body holds the full report, and the Logbook stays on the person's machine. The page reads a Feature's reason and Next step from the Status note (docs/adr/0009).

ADR 0073 changes what the new comment says: it opens with the person's move and not with the note's headline. It also changes the note: its headline is that move, linked to the comment, and the note is edited once more to add the link. A Ticket that failed gets no comment of its own, as the Feature's one comment names it.

The note says what was true when Nightjar last wrote it, and a person may change the facts with no run, by hand or on the Code host (#802). So a Waiting on you, Paused, Stopped or Pull request note names the commit it was written for, the head of the Feature's branch, and says in one sentence that a newer commit on the pull request may have settled what it says. The line is in the note's own text, so it holds with no Nightjar process running and for a teammate who never installed it. A note with no commit of the Feature's to name leaves it out, as do a Building note, which the run is still writing, and a Merged note (docs/adr/0048). Nothing reads the line back: the headline, the Cause and the Next step are read as before.

Rewriting the note when the branch moves was not chosen. A CI workflow would narrow the gap without closing it, the reason docs/adr/0049 rejected one for the pull request body, and a push made while no run watches would still go unseen.

## Considered Options

- **A new comment for every event.** Rejected: the current state is buried under every past one, and a reader has to work out which comment still holds.
- **One comment for everything, questions included.** Rejected: an edit sends no notification, so a person who is needed would never hear about it.
- **Raw logs or transcripts in the comments.** Rejected: they are too long to read on a Tracker, and they can hold what the person would not share there. The Tracker gets a short excerpt only when there is no pull request to point to.
