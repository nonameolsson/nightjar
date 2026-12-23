# A trusted person's Go on a Ticket moves to its Feature

A Ticket is built by its Feature, never alone, so a Go on a Ticket built nothing and said nothing. The person came back to find no work done, though what they meant was plain: build the Feature this Ticket is part of.

So a run that finds the Go on a Ticket moves it, before it takes any work on that tick:

- **The Go goes on the Feature, then comes off the Ticket**, with a comment on each that says why, and a `goMoved` entry in the Feature's Logbook. A Feature that carries the Go already only has the Ticket's taken off. The Feature is then built like any other with the Go, if it is assigned to the run's person.
- **Only a trusted person's Go moves.** The Tracker says who last put it on (`goGivenBy`) and whether it trusts them (`trusts`), by the rule for a Trusted comment. This is the third place Nightjar gives the Go, beside a Source with `"go": true` (ADR 0003) and a Retry (ADR 0038). Like a Retry, it passes on only a Go a person gave.
- **Any other Go stays on its Ticket and builds nothing**: one from a person who is not trusted, one whose giver the Tracker does not know or could not be asked for, and one on an item with no open Feature the run reaches. `nightjar doctor` and Today list it under Not building with the reason.
- **A Feature is not built while its Ticket's Go has still to come off.** A write that fails between the two leaves the Go on both. Building the Feature then would take its Go off, and the next tick would move the Ticket's Go and build the Feature again. The run holds the Feature until a later tick finishes the move.

## Considered Options

- **Offer a button in `nightjar ui` that moves it.** Rejected: the person has already said what they want, and one who gave the Go before leaving for the night never sees the button.
- **Say it under Not building, and move nothing.** Rejected for a trusted person's Go, for the same reason. It is what happens to any other.
- **Move any Go, whoever gave it.** Rejected: whoever can label a Ticket could then start a build of its Feature in the name of the person it is assigned to.
- **Build the Ticket alone.** Rejected: one branch and one pull request belong to a Feature, and the Ticket's blockers are its siblings.

## Consequences

- A Tracker module needs two optional reads for it, `carryingGo` and `goGivenBy`. Without them it still loads, a run moves no Go, and `doctor` says what it cannot tell.
- The move changes no assignee. A Feature assigned to someone else, or to nobody, carries the Go from then on and is listed under Not building until a run of its assignee's builds it.
