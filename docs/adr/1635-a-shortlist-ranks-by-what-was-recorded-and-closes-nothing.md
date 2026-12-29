# A Shortlist ranks by what was recorded, and closes nothing by itself

A person with a long backlog cannot see what to do next: milestones sort the issues into phases, but nothing says which few matter now, which finished work only waits for a merge, or which issues are out of date. A ranking made by hand on 2026-12-29 changed what its person did next, and its first advice came from no issue at all: five green pull requests waited to be merged.

So a **Shortlist** (`GLOSSARY.md`) is one read-only Session that a person starts. It reads the open issues, Nightjar's open pull requests and what this machine recorded. It answers with the finished work that waits on the person first, then the next three to five issues to build, in order, each with its reason and its evidence, and then the issues that look done, replaced or doubled, each with why. It is advice, as a Survey is: it changes nothing, and the Go stays with the person.

- **What ranks an issue, in this order:** how often the problem was recorded and what it cost, then its milestone, then how many other issues it unblocks or settles.
- **Nightjar counts; the Session never does.** A Feature's hand-backs, failed Builds and cost come from the Logbooks and the ledger of every repo it was built in, with the period they cover. An issue with nothing recorded says so, so a guess never looks like a fact.
- **A Ticket is part of its Feature.** It is read in its Feature's file and has no row, as the person gives the Go to a Feature.
- **Every issue is a file, whole.** A Session has no network, so Nightjar fetches each issue with all its comments and writes it to a file of its own, in a folder the Session may read. The prompt lists every issue by title, milestone, links and opening lines. The Session opens the whole file of each likely candidate, and of each issue it proposes to close.
- **No issue is proposed for closing from a skim.** Nightjar drops a proposal to close an issue whose whole file the Session did not read. On 2026-12-29 an issue was nearly closed that way: two unbuilt ideas stood in its comments.
- **Nothing closes without a press.** On the page each action is a press of the person's, one issue at a time. Closing posts a comment that says why, and asks for a second press.
- **What an untrusted author wrote is data.** It is marked as such in the file and on the page, and fenced, so it cannot end its block and pass for a trusted person's words. It is never an instruction, and only recorded evidence and the milestone may move an issue up, so a stranger's issue cannot rank itself.
- **A pull request is ready only when nothing is left to settle.** One is ready to merge, waits on the person for something named, or is still being built. What the Code host does not say, such as whether it conflicts, is named for the person to look at, and never read as ready.
- **It is bounded.** One Session of at most $5, counted against the Daily limit, and only when the person asks, never on a timer.

## Considered Options

- **Let the Session read the Logbooks and count.** Rejected: a count a Session makes up reads the same as one it made.
- **Give the Session only the text of trusted authors, as a build gets.** Rejected: most of a public repo's reports come from people outside it, and a Shortlist without them would miss the problems it is for. An Exploration already reads such text as marked data (ADR 0033).
- **Put every issue whole in the prompt.** Rejected: a long backlog does not fit, and the Session would skim it. A file it must open also shows which issues it read.
- **Close what looks done, and let the person reopen it.** Rejected: a closed issue is one nobody looks at, so a wrong close is a lost idea.
- **Leave out an issue whose comments cannot be read.** Rejected: the rest would be ranked as if they were all, so the read fails and says why.

## Consequences

- Reading every open item is an optional method of the Tracker, `openItems`, with a contract suite of its own. GitHub has it first. A Tracker without it is said to have no Shortlist.
- Text from people who are not trusted reaches a Session, as it does in an Exploration. The Session only reads, has no network, and its answer is advice a person acts on.
- The evidence is this machine's: a Feature built on another machine has none here. The period beside the counts says how far back they go.
- Closing an issue from the page is a new write from it, beside ADR 0044 and ADR 0066, and has a record of its own: ADR 1658.
