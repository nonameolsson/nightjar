# A repo sets its own Ticket limits

A Ticket's work had built-in limits: $15 and 60 minutes for its build and fix rounds, 3 fix rounds, 2 question rounds, 2 Quick rounds, 5 automatic Feedback rounds on one pull request, and $3 and 10 minutes for the Review. Nothing in `factory.json` changed them, though the Preflight, the Exploration, the Pull-check fix, the Conflict fix and a Step's `budgetUsd` already had keys. A repo whose check is costly to fix, or whose Tickets are large, hit the money cap with no way to raise it except to split the Ticket, and a repo that wanted a cheaper build could not lower it.

So `factory.json` has a `limits` block (`ticketUsd`, `ticketMinutes`, `fixRounds`, `questionRounds`, `quickRounds`, `feedbackRounds`), and `review` gains `usd` and `minutes`. Each key left out keeps the old default, so a repo that sets none builds as before.

The limits are the repo's, not the person's, because they size the repo's work: the same person may run a small repo and a costly one. The spend per day stays the person's (`dailyUsd` in their own `config.json`), and `limits` cannot name it. That is what still bounds a Standing Go (ADR 0003): whoever commits a higher `ticketUsd` to `factory.json` lets each Ticket spend more, under the repo's own review, but no repo can spend past the daily limit of the person whose run builds it.

The tries after a passing fault (3, after 30 seconds and 2 minutes) stay built in: they are how Nightjar rides out an outage, not how much work a Ticket gets.
