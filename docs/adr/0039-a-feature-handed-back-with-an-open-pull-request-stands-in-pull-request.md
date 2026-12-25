# A Feature handed back with an open pull request stands in Pull request

A Feature whose Review left an issue for a person got needs a person after its draft pull request opened. `nightjar ui` put it in Waiting on you, because the rule checked the Signal before the pull request (ADR 0014). The person saw a draft open on the Code host and the card nowhere near it on the Board, and asked whether it belonged in Pull request. It does: the pull request is where they settle the issue, review and merge.

So a Feature that carries needs info or needs a person, and whose pull request the Code host says is open (draft or published), stands in Pull request:

- **Only an open pull request the Code host answered for moves it.** A draft only its Logbook shows, its state unknown, may be merged or closed by now, so the Feature stays in Waiting on you. A merged or closed pull request keeps the rule as it was.
- **It waits on the person.** Its mover is the person even while Nightjar has work left on the pull request, as Nightjar builds nothing on a Feature with either Signal. Today's Your move keeps it, and every count of the person's move counts it.
- **The card keeps its hand-back.** It heads with the hand-back's Cause and reason, as a Waiting on you card does, and gives "Open pull request" then the hand-back's own action. Your move groups it by that Cause, not by the Code host's facts. The drawer says the hand-back's move, not "Review the pull request, then merge it".
- **A Stranded Feature and a failed build with no Signal stay in Waiting on you.** Only a Signal moves a Feature.

The page still only reads: nothing changes on the Tracker.

Revisited (#1481): a hand-back for a merge conflict no longer holds once the conflict is gone. When the Code host says, in a read made after the hand-back, that the pull request does not conflict, the Feature stays in Pull request but no longer waits on the person for it. Its card drops the hand-back's Cause and Give the Go, and shows only what the pull request or a Ticket asks now. A Feature that builds in another repo is judged by that repo's Code host. The Signal stays on the Tracker. Every other Cause keeps the rules above, as the Code host cannot say that one is settled.

## Considered Options

- **Keep it in Waiting on you.** Rejected: the person reads the Board to find their pull requests, and one they must act on was missing from Pull request.
- **Only needs a person, not needs info.** Rejected: one rule is easier to read, and the Cause headline already says which kind of move it asks.
- **Take the Signal off on the Tracker when a draft is open.** Rejected: the Signal is how the run knows not to build it, and the page never writes to the Tracker.
- **A new mark on the card.** Rejected: the card already shows "Your move", and the Cause headline says why. Revisited by [ADR 0042](0042-a-handed-back-pull-request-says-so-on-its-row-and-in-waiting-on-you.md): the row now carries Waiting on you's own diamond, and Waiting on you's Mat counts it.

## Consequences

- The Waiting on you Mat holds fewer Features; Your move still lists each one, so the person's count does not change. Since #1481, one whose merge conflict is gone and that asks nothing else is in neither.
- The Fleet and the Table show such a Feature as Pull request; the Fleet still marks its Handed back Build as needing the person. Since #1481, a Feature whose latest Build stopped on a merge conflict that is gone leaves the Fleet.
- The Logbook page's line still says Handed back with the Answer. Since #1481 it says "No conflict now" instead for a merge conflict that is gone, from the page's last read of the Code host.
