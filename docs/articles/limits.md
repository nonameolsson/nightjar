# Limits

What a Ticket and a day may spend, how to change it, and what no setting changes.

## Every limit, its default and its key

Change a limit in the repo's [`factory.json`](configure.md#every-key):

```json
"limits": { "ticketUsd": 25, "fixRounds": 4 },
"review": { "usd": 5 }
```

The spend per day is yours, not the repo's. Set it as `dailyUsd` in [your own settings](settings.md#money).

### A Ticket

| Limit | Default | Key |
| --- | --- | --- |
| Spend per Ticket (its build, fix rounds and Quick rounds; per Take) | $15 | [`limits.ticketUsd`](reference/factory-json.md#limitsticketusd) |
| Minutes per Ticket        | 60           | [`limits.ticketMinutes`](reference/factory-json.md#limitsticketminutes) |
| Fix rounds on a red check | 3            | [`limits.fixRounds`](reference/factory-json.md#limitsfixrounds) |
| Quick rounds before the check runs anyway | 2 | [`limits.quickRounds`](reference/factory-json.md#limitsquickrounds) |
| Question rounds per Ticket | 2           | [`limits.questionRounds`](reference/factory-json.md#limitsquestionrounds) |
| Spend and minutes per judge of a Ticket's Takes | as per review: $3, 10 | [`review.usd`](reference/factory-json.md#reviewusd), [`review.minutes`](reference/factory-json.md#reviewminutes) |
| Spend per run of a Step   | as per Ticket | the Step's `budgetUsd` |

A Ticket still unclear after its question rounds goes to a person.

### The Review and the draft

| Limit | Default | Key |
| --- | --- | --- |
| Spend per review          | $3           | [`review.usd`](reference/factory-json.md#reviewusd) |
| Minutes per review        | 10           | [`review.minutes`](reference/factory-json.md#reviewminutes) |
| Review rounds per build   | 3            | [`review.fixRounds`](reference/factory-json.md#reviewfixrounds) |
| Spend, minutes and fix rounds per Review round | as per Ticket: $15, 60, 3 | `limits` |
| Spend, minutes and fix rounds per Feedback round | as per Ticket: $15, 60, 3 | `limits` |
| Feedback rounds a request for changes or a set of picks starts, per pull request | 5 | [`limits.feedbackRounds`](reference/factory-json.md#limitsfeedbackrounds) |
| Spend, minutes and rounds per Pull-check fix | $5, 30, 2 | [`pullChecks.fixUsd`](reference/factory-json.md#pullchecksfixusd), `fixMinutes`, `fixRounds` |
| Spend and minutes per Conflict fix | $5, 30 | [`conflicts.fixUsd`](reference/factory-json.md#conflictsfixusd), `fixMinutes` |
| Conflict fixes that worked, per pull request | 6 | [`conflicts.fixRounds`](reference/factory-json.md#conflictsfixrounds) |

For what happens when a Conflict fix does not work, see [A Conflict fix](learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in).

### Other Sessions

| Limit | Default | Key |
| --- | --- | --- |
| Spend and minutes per Preflight | $1, 10 | [`preflight.usd`](reference/factory-json.md#preflightusd), [`preflight.minutes`](reference/factory-json.md#preflightminutes) |
| Spend and minutes per Verifier | $2, 15 | [`verifier.usd`](reference/factory-json.md#verifierusd), [`verifier.minutes`](reference/factory-json.md#verifierminutes) |
| Spend and minutes per Exploration | $3, 20 | [`explore.usd`](reference/factory-json.md#exploreusd), [`explore.minutes`](reference/factory-json.md#exploreminutes) |
| Spend and minutes per Survey | as per review: $3, 10 | [`review.usd`](reference/factory-json.md#reviewusd), [`review.minutes`](reference/factory-json.md#reviewminutes) |
| Spend and minutes per Retro | $5, 15 | none: fixed |

### The day, and tries after a fault

| Limit | Default | Key |
| --- | --- | --- |
| Spend per day             | $60          | `dailyUsd` in config.json |
| Tries of a Session that ends on a Passing fault | 3 (retries after 30 s, then 2 min), within its work's money and minutes | built in |
| Tries of a build a Passing fault stops (a Retry) | 3 (the next 5 min later, then 15 min) | built in |

## When a limit is reached

- **A Ticket's cap** hands the Ticket back to you: see [The caps on a Ticket](learn/spending-and-waiting.md#the-caps-on-a-ticket-what-one-ticket-may-spend).
- **The day's limit, or your Claude plan's**, pauses the run: see [why it paused, and how to go on sooner](learn/spending-and-waiting.md#a-pause-the-run-waits-and-loses-nothing).
- **A Passing fault** gets another try: see [A Passing fault](learn/spending-and-waiting.md#a-passing-fault-a-session-tries-again) for a Session, and [A Retry](learn/spending-and-waiting.md#a-retry-the-build-tries-again-later) for a build.

## What no setting changes

- Claude Code is the only Coding agent.
- GitHub Issues and Azure DevOps Boards are the Trackers built in, and GitHub and Azure Repos the Code hosts; others are [custom Adapter modules](another-tracker.md).
- The agent never commits, pushes, switches branches, reaches the network, or runs `gh`. Nightjar does that, and `factory.json` cannot loosen it.
- Every Session runs in Claude Code's [sandbox](learn/one-build.md#the-sandbox-what-the-agent-can-reach), with no network. The one opening is localhost, for the Steps of a Workflow with [`localNetwork`](reference/factory-json.md#workflowsnamelocalnetwork).
- A run builds one Feature in each of its [Slots](learn/watching.md#a-slot-one-feature-at-a-time). It has one Slot until you set `parallel` in [Your own settings](settings.md#every-key).
- Each check takes a **Turn**, and `parallelChecks` sets how many a run has, however many Slots it has. Slots limit builds and Turns limit checks: see [the default and how to choose both](settings.md#slots-and-turns).
- A wait for a Turn or for the base branch's check never counts toward a limit in minutes.
- On Azure DevOps Boards, a Removed work item counts as open ([On Azure DevOps Boards](the-go.md#on-azure-devops-boards)).
- Merging a draft closes the Feature only when every Ticket is built ([How it closes your Tickets](pull-request.md#how-it-closes-your-tickets)).

Next: [Run unattended](unattended.md)
