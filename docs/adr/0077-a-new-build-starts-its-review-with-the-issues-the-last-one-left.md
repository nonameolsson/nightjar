# A new build starts its Review with the issues the last one left

A Feature handed back because its Review still asked for changes left Open issues a Session could fix, and the page told the person to give the Go for them. But the new build was not given them. Its first Review read the whole branch afresh, and might or might not find them again. So the Go promised a fix that nothing made sure of, and spent a Review to look for what was already known. Now the build's first Review round is given those issues, before any Review.

- **The Logbook hands them over.** They are the `agent` issues of the last hand-back that recorded any, on the same branch, while its pull request is open. A Review that read the branch since, or a round that answered them, ends that: what stands then is not known from the hand-back.
- **It is round 1 of the build's rounds.** `review.fixRounds` still counts every round, so a build spends no more than before. It spends one Review less.
- **The round is told the branch may have changed.** A person may have pushed a fix, or a Feedback round may have run. An issue the code already answers is declined with that as the reason, and the Review after it is told.
- **A person's issues are never handed over.** Their picks reach the build as Feedback, as before.
- **It runs where a Review round would**: on a complete, green Feature. With `review.fixRounds` at 0, or the Review off, nothing changes.

## Considered Options

- **Tell the first Review of the old issues, and let it judge them.** Rejected: it spends a Review on what one already found, and a fresh read may still drop one.
- **Run the round before the count of rounds starts.** Rejected: a Feature handed back again and again would get one more paid round each time than its repo allows.

## Consequences

- The first Review of such a build runs after a round, so it gets no Evidence, as after any other round.
