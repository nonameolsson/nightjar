# A person's issue offers Choices, and a pick outlasts the build

A Review's person's issue asked a person to decide something in free text ("Decide: accept this, or have the Queue write the entry"), and nothing moved until they replied in words and then gave the Go again. Most of these issues are a choice between two or three known ways, so the Review now offers them as Choices, a person picks one by replying with its letter, and a pick on every open person's issue starts the work without a Go. Three calls follow.

- **Picking a Choice on every person's issue of the last Review starts a Feedback round with no Go**, under `--watch` and `--once`, as a trusted request for changes already does. The round's `Factory-Feedback-Asked` trailer names the last pick, so it counts toward the same 5 automatic rounds. One round answers the whole batch; a pick on some issues only starts nothing.
- **A Feedback round whose every piece is a pick may change no file.** It lands as a commit with no change that carries the `Factory-Feedback` trailer, and its Session says per pick why nothing changed. Widened by #1202: the Session may also mark any other piece as needing no change, as for a reply that only acknowledges, and a round may change no file when every piece it answers is a pick or so marked. A round that answered a piece claiming a change, and changed no file, is thrown away. Nightjar recognises no acknowledgment by its text. So "answered once a `Factory-Feedback` trailer names it" stays the one rule for answered Feedback.
- **A pick outlasts the build.** Every later Review is given each settled person's issue with the Choice picked and the person's note, read from the answered threads of every Review on the pull request (each build posts a new Review, which no longer holds what was settled), and is told not to raise it again. A Review round's declined issues, by contrast, last one build.

## Considered Options

- **Pick in `nightjar ui` only.** Rejected: the answer would live off the pull request, out of the team's sight, and the UI would be a second place an answer lives. A UI button that posts the same reply as the person stays open for later.
- **Tick a checkbox in Nightjar's own comment, or react to it.** Rejected: ticking edits Nightjar's text and reads back unreliably, reactions are a fixed set on GitHub and absent from Azure Repos threads, and neither carries a note.
- **Start a round on each pick as it comes.** Rejected: two issues would mean two rounds, two commits and two Reviews for one sitting of a person.
- **Let the Review mark the Choices that need no code, and run no Session for them.** Rejected: it trusts the Review's guess about the code, and needs a second way to record an answer besides the trailer.
- **Keep the settled issues for one build, as declined ones are.** Rejected: a person's decision is not the Review's opinion; a new Go must not ask it again.

## Consequences

- The Review's answer gains optional Choices on a person's issue: 2 to 4, exactly one recommended, which Nightjar shows first as **A**. An issue with none works as before.
- A reply whose first word is a Choice's letter picks it; the rest of the reply is a note to the Session. Any other reply is Feedback as before, and the latest trusted pick on an issue wins until a round answers it.
- On GitHub a person's issue with no line in the diff gets a top-level comment headed `Decision N`, picked by `N` and a letter; on Azure Repos it gets a thread with no file.
- An advisory Review (`review.fixRounds` 0) offers Choices and is answered the same way.
- The pull request body's Review section gains a Settled list read from the same answered threads, so the body and the next Review agree.
