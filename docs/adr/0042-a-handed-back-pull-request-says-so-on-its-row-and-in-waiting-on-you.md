# A handed-back pull request says so on its row and in Waiting on you

ADR 0039 stood a Feature handed back with an open pull request in Pull request, its card heading with its Cause, and turned down a new mark because "the card already shows 'Your move'". On the Board it did not: every Pull request card showed the same "you" disc, the Cause sat under "Open pull request", the run's time and cost, and a whole Open issue in Ink, and Waiting on you's count said 0 while the card asked for an Answer. A person glancing at the Board, as they do now as much as at Today, read that nothing waited on them.

So, on the Board and in Today's Done:

- **A Pull request row is two lines**: the Feature's id and title, then the pull request's draft or published mark, the one worst fact the Code host gave (a conflict, else red Pull checks, else changes requested, else Pull checks running, else green) and how long ago it opened, with Open pull request as a plain link under them. Its runs, the last run's time and cost, its Tickets, its Steps bar and the cost split are in the drawer. Who moves next shows only when it is Nightjar: the person is the Mat's usual mover.
- **A handed-back row carries Waiting on you's diamond** beside its Cause's label, then one short line of why: its Review's Open issues counted with their axes, else its reason's first line cut at 160 characters. Its action (Answer, or Give the Go) comes before Open pull request, and its Cause before both. The drawer lists the Open issues, the whole reason and every line of the Next step.
- **Waiting on you's Mat says how many** such Features stand in Pull request, `+1 handed back, in Pull request`, under its head beside its own count, which still counts only the Features standing in it.

The diamond is Waiting on you's own mark, not a new one, so the Hue-Plus-Shape Rule keeps one shape per meaning: amber and a diamond mean the person's move wherever they appear.

## Considered Options

- **Keep ADR 0039's card.** Rejected: it was a full record of about twenty items at one weight, and its one urgent fact sat mid-card.
- **Count such Features in Waiting on you's own count.** Rejected: the count is the Features standing in the Mat, and the Mat would hold none of them; a line under the head says where they are instead.
- **Edge the row in amber.** Rejected: a Standing owns its region's hue, so the row keeps Pull request's green edge and the diamond says the rest.
- **Leave the Open issue whole on the row.** Rejected: a Review's issue is a paragraph written for the Coding agent; the count says there is work, and the drawer and the Feature's page hold the words.

## Consequences

- ADR 0039's "A new mark on the card" is superseded; the rest of it stands.
- Today's Your move is unchanged: it still lists each such Feature in its Cause's group.
- The cost split, Tickets and Steps bar of a Feature in Pull request are one click away, in the drawer, and its row no longer changes height with its runs.
