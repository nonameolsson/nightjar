# The Feature page posts a person's pick as their reply

When a build hands a Feature back with Open issues for a person to settle, the Feature page listed each issue's Choices and linked the Review thread or the Decision comment, where the person typed a letter (`B`, or `1B` for a Decision). That meant leaving Nightjar to type one character in another tool, after reading the Choices on a page that already showed them. The page only read the Code host (ADR 0014), and since ADR 0009 it never commented; ADR 0021 let it write Signals and nothing else.

So the page posts one thing to the Code host: a person's pick on one of their Open issues, with an optional note, as their reply. Each Choice is a radio, and **Send** posts the words a reply typed on the Code host would hold (`pickText`): the letter and the note in the issue's Review thread, or the Decision's number, the letter and the note as a comment on the pull request. These are the words `readPick` and `pickedInDecision` read back, so the pick counts as if it had been typed there. A Feedback round starts from it on the same terms, by itself under `--watch` once each person's issue has its pick, and the page wakes the run so it looks now.

- **Only a pick, checked now.** The page posts to a question the Code host lists now (`questions`), with one of its letters, and a note of 2,000 characters at most. A question that a later Review has replaced is refused with 409. It posts nothing else: no free reply to an issue without Choices, no comment of its own. Those stay links to the Code host.
- **In the person's own words, with no footer.** The body is posted as written (`CodeHost.answer`), with no footer, so it reads back as the person's Feedback and not as Nightjar's. Nightjar's own replies keep their footer (`reply`).
- **As the account Nightjar signs in with, which must be the person's.** Through `gh`, and on Azure DevOps, that account is the person's own, so the reply is honestly theirs, and trust (write access) holds as for any reply they type. Under a Nightjar App (ADR 0051) every call is the App's, and the App is never a person: a pick it posted would not count. Where Nightjar acts through an App, the page must not offer Send until it can post in the person's name. The banner says which account posts it, once, in the move's reply step.
- **The same guard as the Fleet's writes.** The page refuses a request from another site before reading or writing anything. `allowHost` (ADR 0031) lets through anyone the proxy lets through, who can now reply as well as give the Go.
- **Optional for a Code host.** A Code host without `answer`, or without `questions`, gets the links alone. One written before it still loads.

This supersedes ADR 0009's rule that the page never comments, for this one write. The rest of 0009 and ADR 0021 stands: the page never assigns, never moves a Tracker state and never comments on the Tracker.

## Considered Options

- **Keep the links, and add a copy button for the pick.** Done first (the `copy 1A` button), and kept where the page cannot post. It still sends the person to another tab to paste one character.
- **A free reply box for every issue.** Rejected for now: a free reply to an issue with no Choices starts no Feedback round by itself, and the page would then hold a whole comment editor. The issue keeps its link to its thread.
- **Record the pick in `.factory/` and let the run post it.** Rejected: the pick would live only on one machine, and the pull request, where a reviewer reads the decision, would not show it until a run came by.

## Consequences

- `CodeHost` has an optional `answer(pull, question, body)`. GitHub posts it as a reply in the thread, or as a comment on the conversation for a Decision; Azure DevOps posts it in the thread.
- A hand-back records each person's issue's `question` id next to `replyUrl` and `decision`, so the page knows where to post without reading the Code host to draw.
- One Send button posts every issue's pick at once, each as its own reply, up to four at a time (amended December 2026: one after another took a round of Code host calls per pick, seconds each, behind one line), with one read of the questions shared by the picks sent together (`sharedQuestions`); each row says Sending, its ring turning, until its reply lands, and the line beside the button counts them; the person picks down the checklist (one row open at a time, each saying whether it is to pick, picked and not sent, or sent) and sends once, rather than pressing a button per issue. A post that fails does not stop the others, and the line beside the button names what was sent and what was not.
- After Send the line beside it says what it posted. The page keeps each reply it posted in `.factory/replies.json`, by Feature and question, so a page drawn again by a push, or opened again, shows the pick checked and "Sent", and sending again posts a new reply, whose pick the Code host reads instead. It does not read picks back from the Code host when it draws, so a pick typed on the Code host does not show as sent; each Review asks new questions, so a reply to an earlier Review never shows on a later one.
- While the person picks or types, a push that draws the banner again puts back what they had not sent yet (`src/browser/reply.ts`), so a live page never takes a half-made reply away.
