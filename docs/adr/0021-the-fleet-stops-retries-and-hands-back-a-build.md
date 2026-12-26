# The Fleet stops, retries and hands back a Build

`nightjar ui` only read (docs/adr/0009): it never put on a Signal, assigned or commented, and a Session was stopped with Ctrl-C at the terminal. The Fleet exists so the person can find a stuck or failing Build and act on it within a minute; a page that can only point at the terminal and the Tracker cannot do that, and acting on builds from the page was the second gap in `docs/research/software-factory-feature-gaps.md`.

So the Fleet has three actions on a Build, each the person's own press. **Stop** ends the Build's running Session and frees its Slot, keeps the Tickets already committed on the branch, throws the running Session's uncommitted work away, and puts needs a person on the Feature, so it waits on the person rather than falling back to the Shelf. **Retry** gives the Feature the Go again. **Hand back** puts needs a person on the Feature. Retry and Hand back are Signal writes in the person's own name, through the same `Tracker` interface the build loop uses. This supersedes ADR 0009's rule that the page never puts on a Signal; the rest of 0009 stands, and the page still never assigns, comments or moves a Tracker state (docs/adr/0002).

## Considered Options

- **Keep the page read only, each action a link to the Tracker or a line to paste in the terminal.** Rejected: it fails the one-minute goal, and stopping a Session cannot be done from the Tracker at all.
- **Stop only, leaving the Go and needs a person to the Tracker.** Rejected: after a stop the person nearly always wants one of the other two, and a page that does half leaves them switching tools mid-act.

## Consequences

The page now accepts writes on localhost, so it must refuse a request from another site. Stop needs a way for the page to reach the run that holds the Slot.

## Give the Go wakes the run

Give the Go starts the Build at once on a running `--watch`, not after its next poll (`pollSeconds`, 120s by default). Once the Go is written, the page writes a wake request, `.factory/wake.json` of the row's repo, by the same file channel as a Stop (written whole, then renamed). The run finds it in its look for Stop requests (every 500ms), removes it, and ends the Queue's poll sleep, so it polls once however many wakes came. A wake during a pause for the daily limit or the plan's usage limit does not shorten the pause. A wake request older than a Stop's life (30s) is removed without waking the run, so a run started later never acts on it. A wake that cannot be written never fails the action: the run finds the Go on its next poll. The wake writes nothing to the Tracker and opens no port.

## Naming

The buttons are labelled **Give the Go** (first written as Retry) and **Take over** (first written as Hand back), because Retry already means a Step or Session retry and Hand back reads as the person handing the work to Nightjar, when Nightjar is the one that hands back. The Build's state keeps the word Handed back. The text above keeps the names it was decided under.

Give the Go and Take over are offered only on a Feature's latest Build, as they act on the Feature and not on the Build, and never on a Feature whose pull request has merged. Take over stays on a Draft opened Build: a Feature that needs a person is left alone by Nightjar, so it is how a person keeps a draft for themselves.

## Settled Features leave the Fleet

The Fleet lists only the Features still in play. A Feature whose latest Build opened its draft, or whose draft merged, is settled: the Fleet has nothing to stop or start on it, and its line made the Fleet a history rather than the place to find what needs you. It is on the Board, the Table and Measures, and its Builds on its Logbook page. Take over on a Draft opened Build stays where it was decided: the Session page's header offers it on the same terms, and the write checks it against the same rule.

## Give the Go stands on every view

Give the Go was a button on the Fleet and a link to the Tracker everywhere else, so one name did two things. The person learned on the Fleet that it gives the Go, then pressed it on Today and got a tab on GitHub. Now Today, the Board, the Table and the drawer give the Go in place, by the same write and the same second press.

- **Which Features.** Those a person would label on the Tracker: on the Shelf, in Waiting on you, or in Pull request, without the Go and not being built. This is wider than the Fleet's rule, which looks at the latest Build, as a Shelf Feature has none. The server checks a press against either rule.
- **A Cause at once.** Your move offers one press for all the Features that one machine Cause stopped, as the Fleet's reason row does. A Feature whose own Tickets wait on another Feature is left out.
- **Where the page cannot write**, the link stays and says where it leads: Give the Go on GitHub.
- **Take it back.** A Go this page gave can be taken back, in one press, from the line that stands in its row's place on Today and from the drawer, while the Feature still waits in the Queue. The Signal the Feature waited by goes back on first, then the Go comes off, so the Feature waits on the person as it did and never falls to the Shelf with its question lost. The page keeps what it gave only while it runs, and offers nothing for a Go given elsewhere, as it cannot tell what that one took off. Once a run has taken the Feature the press is refused, and says to use Stop. It is no action of the Fleet's or of `nightjar mcp`.
- **In the factory too** (ADR 0072). Its open Feature gives the Go and takes it back by these rules and writes, and offers Stop and Take over where the Fleet's line does.
- **`nightjar mcp` keeps the Fleet's rule.** A conversation gives the Go again to a Feature that stopped; it does not start one from the Shelf.
