# A passing fault puts the Go back on

A build that stopped because GitHub or the network could not be reached got needs info, as any fault does, and waited for a person to give the Go again, though nothing in the Feature was wrong. On one day the laptop's network dropped and 11 Features landed in Waiting on you for that alone; each needed only the Go back. The comment already said "giving the Go again is likely to work", so it asked a person to do what Nightjar could do itself.

So a build that stops on a passing fault (`passingFault`: the network, an overloaded or unreachable service) is tried again by the run on its own, a Retry:

- **The Go goes back on, as a Pause puts it back** (ADR 0019, the Ticket contract's pause row): working off last, no needs info, a Status note saying Paused until the next try with the Cause passing fault, and a comment naming the Cause, the fault's first line, the try it was (`1 of 3`) and when the next one is. This is the second place Nightjar gives the Go, beside a Source with `"go": true` (ADR 0003), and it gives back only a Go a person gave: the build it retries was started by a person's Go, or by a request for changes from someone the Tracker trusts.
- **The run takes the Feature again no sooner than the next try.** The waits grow: 5 minutes after the first, 15 after the second.
- **The third passing fault in a row hands the Feature back** with needs info and the Cause passing fault, as a fault does, and its comment says the tries ran out. A build that ends any other way, a pull request, a hand-back or a Pause, starts the count again.
- **The count and the next try live in the Feature's local Logbook**, as a `retry` entry, so a restarted run on the same machine keeps them. The Tracker holds only what a person reads: the Paused note and the comment.

ADR 0073 changes the comment: a Retry posts none, and the Status note alone says when the next try is. The third passing fault in a row still comments as it hands the Feature back.

## Considered Options

- **Keep handing a passing fault back.** Rejected: it costs a person a trip to the Tracker for a blip, and a lasting outage still reaches them after the third try.
- **Retry inside the build, as a Session's own tries do (`TRIES`).** Rejected: a fault that escapes the build has ended it, wherever it was; the run, which takes Features, is where taking one again belongs, and a wait of minutes must not hold a Slot. A Session's own tries stay as they are.
- **Keep the count on the Tracker, in the Status note.** Rejected: a note is for a person to read, and parsing it back for a count is the guess from text that Causes replaced. The Logbook is already where a run on the machine finds what an earlier run left (ADR 0024).
- **Retry for ever, or until a time limit.** Rejected: an outage that lasts past three tries is worth a person's look, and three tries over about 20 minutes covers a dropped network.
- **Comment only once the tries run out.** Rejected: nothing may happen behind a person's back, and the Go going back on with no word would read as Nightjar building on its own.

## Consequences

- A Retry comments on every try, which notifies the person, unlike a Pause that ends by itself (ADR 0012). It is at most two comments before the hand-back.
- The run on this machine holds the Feature until its next try; another machine's run, which has no such Logbook, may take it sooner, as it may take any Feature with the Go.
- `nightjar <id>` builds the Feature at once, whatever its next try says: a person asked for it.
- A fault in a Pull-check fix or a Conflict fix is not retried this way, as no Go starts those passes: another fix follows on the next pass.
- With no Logbook to keep the count in, a passing fault is handed back as before.
