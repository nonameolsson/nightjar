# The person closes an issue of the Shortlist from the page

A Shortlist names the issues that look done, replaced or doubled, each with why (ADR 1635). It closes nothing by itself. To act on it, the person had to open each issue on the Tracker, write there why it goes, and pick the right way to close it. The reason was on the page already.

So each such row has **Close**. The first press shows the comment it will post, which the person may change. The second posts it, then closes the issue. This is a new write from the page, beside ADR 0044 and ADR 0066. For it alone, it supersedes the rule of ADR 0021 and ADR 0054 that the page never comments on the Tracker and never moves a Tracker state.

- **Only the person's press closes, one issue at a time.** `POST /shortlist/close` is refused from another site, as the page's other writes are (ADR 0021). Nothing closes on a timer, from a Shortlist or from `--watch`, and no press closes several.
- **The press names the Shortlist, the issue and the comment, never how to close.** The page looks the issue up in the newest Shortlist's file, so a request cannot close any other issue, nor one an older Shortlist proposed.
- **How it is closed follows the row.** One that looks done closes as done. One that looks replaced or doubled closes as not planned, as its own work will not be done. On GitHub these are "completed" and "not planned".
- **The comment comes first.** An issue that closes with no word of why is one nobody can check. The comment starts from the Shortlist's reason, and an empty one is refused.
- **An issue that changed is left alone.** The page reads it again at the second press and holds it against what the Shortlist read. A new comment may be the reason to keep it, so any change stops the close, and the row says what changed. A Tracker that cannot say when an item last changed gets no button.
- **A failure half way is said, and not tried again.** When the comment is posted and the close then fails, the row says both and links to the issue. A second press would post the comment twice.

Closing is the Tracker's optional `closeItem(id, as)`, with a contract suite of its own. GitHub has it first. On a Tracker without it, the row says so and links to the issue.

## Considered Options

- **Use `closeFeature`.** Rejected: it closes only what Nightjar made (ADR 0029), and only as done.
- **Close as a duplicate where the Tracker has one.** Rejected for now: GitHub then wants the other issue's number, which the Shortlist gives in words and not as a field. The comment says it.
- **Close first, then comment.** Rejected: when the second write fails, the issue is gone from every open list with no reason on it.
- **Undo the comment when the close fails.** Rejected: people have been notified of it, and it is the person's own words.
- **Close on one press.** Rejected: a closed issue is one nobody looks at, so a slip is a lost idea.

## Consequences

- ADR 0002 still holds: a Signal is never a state, and Nightjar reads no state to decide a build. This moves a state only for a person who asked for it.
- Between the read and the close, someone may still comment. That window is a second or two, and the issue can be opened again.
- The page remembers a close that failed half way only while it runs. After a restart, the posted comment itself counts as a change, so the row has no button then either.
