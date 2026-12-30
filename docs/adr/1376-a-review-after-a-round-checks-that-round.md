# A Review after a Review round checks that round

A Review that follows a Review round is scoped to that round's work. Each axis is given the issues the last Review raised on it, how the round answered each, and the round's own diff. A new issue on lines the round did not change is advisory: it is shown, but holds no verdict back.

Each Review used to read the whole branch afresh. On a large Feature a fresh read nearly always finds something new, so the count fell without reaching zero. #1298 went 10, 7, 5 and 2 issues, and was handed back over two nits after every round had done its work.

## Considered options

- **An extra round while the count falls.** Rejected: it spends more and still ends on a count, not on whether the rounds did their work.
- **Nightjar decides from the diff which lines the round changed.** Rejected: an issue a change causes can sit on a line it did not touch, and the Session that reads both can say so. An answer that does not say is held to be the round's.

## Consequences

- A problem the first Review missed, on lines no round changed, no longer holds a draft back. A person sees it under "Also noticed".
- An acceptance criterion not met or unverified holds the verdict wherever it sits, so Nightjar makes the issue of a `not met` one itself. Spec says who fixes it, or which issue still there is about it already, so a person's decision goes to no round and is listed once.
- An issue still there carries the Review's reason to the next round. Without it a round reads the same words again, and may give the same answer until the rounds run out.
- The first Review of a build reads the whole branch, and so does the one after a round on issues an earlier build handed over (ADR 0077).
