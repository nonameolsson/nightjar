# Limits

What a Ticket and a day may spend, what happens when something fails, and what no setting changes.

## Every limit, its default and its key

Change a limit in the repo's [`factory.json`](configure.md#every-key):

```json
"limits": { "ticketUsd": 25, "fixRounds": 4 },
"review": { "usd": 5 }
```

The spend per day is yours, not the repo's. It is in [your config.json](settings.md), and no repo can raise it. A running [`--watch`](reference/cli.md#nightjar-build) picks up a change of it by itself; [When a change counts](settings.md#when-a-change-counts) says which of your settings need a restart. What a cap and the Daily limit do is in [What it may spend, and when it waits](learn/spending-and-waiting.md).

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

## A Session that fails for a passing reason

A Session that ends on a [Passing fault](learn/spending-and-waiting.md#a-passing-fault-a-session-tries-again), such as an overloaded model, is tried again. Its Tries share the work's money and minutes, so three Tries never cost or last three times as much.

The terminal says each retry. If every Try fails, what happens depends on the work:

- **A Ticket** comes back to you, with the reason of each Try.
- **A Feedback round or a Review round** is thrown away.
- **A Pull-check fix or a Conflict fix** gives up, with the reason of each Try.

A Session that reached its cap, or that you stopped, is not tried again. Each Try has its own line in `.factory/runs.jsonl`.

## When the run pauses

Some faults would stop every Session, so the whole run [pauses](learn/spending-and-waiting.md#a-pause-the-run-waits-and-loses-nothing) and every Feature keeps its Go. A usage limit or your Daily limit resets by itself.

With a [Login pool](unattended.md#use-more-than-one-claude-login), a limit on one Claude login pauses that login only, and the work goes on with the next. The run pauses once every login in the pool is paused, and goes on when the first is free. Your Daily limit is the repo's, so it pauses the run whatever the pool holds.

To go on sooner:

- **After a limit of your own**, change it: see [When a change counts](settings.md#when-a-change-counts).
- **After a limit on your Claude account**, start the run on another account. The terminal and [`nightjar ui`](reference/cli.md#nightjar-ui) say whose limit it is and give the command: see [Go on with another account](unattended.md#go-on-with-another-account).

These two need you:

- **Your Claude login failed.** It expired, you signed out, or the API refused your token. With a Login pool, only [every login signed out](unattended.md#when-a-login-is-signed-out) stops the run.

  Sign in with `claude auth login`, or for a [`--profile`](reference/cli.md#nightjar-build), `CLAUDE_CONFIG_DIR=<its folder> claude auth login`. To keep it from happening overnight, see [Keep the login](unattended.md#keep-the-login).
- **`ANTHROPIC_API_KEY` is set.** It would bill per token. Unset it, or pass `--use-api-key` to pay that way on purpose.

After a failed login, a [`--watch`](reference/cli.md#nightjar-build) run lets its other Slots finish, says `stopped:` with the reason, and exits 1. Start it again once you have signed in.

### Paid overage, past your plan

Your Claude plan may let you go on past a full usage window, for money. That is **paid overage**. Nightjar spends none unless you set `useOverage` to `true` in [your own settings](settings.md#every-key).

| | One Claude login | A [Login pool](unattended.md#use-more-than-one-claude-login) |
| --- | --- | --- |
| **Without `useOverage`** | The run pauses until the window resets. | The work goes on with the next login. No login spends overage. |
| **With `useOverage`** | The Session goes on, and the run spends overage until the window resets. | The plan's room on every login is spent first, then overage. |

With a pool and `useOverage`, this is the order:

1. While another login is free, a Session that moves into overage stops there and goes on with the free one. Its work is kept.
2. Once every login is paused, the first in your list that can still spend overage spends it. The terminal says which when a Session goes on there.
3. A login whose overage is used up or refused is passed over for the next. With none left, the run pauses until the first window resets.
4. When a login's window resets, new Sessions start on it, off paid overage. A Session that is running finishes where it is.

Starting a run or changing a setting does not skip a step.

Two kinds of login in a pool never spend overage:

- one paused on your [Usage reserve](learn/spending-and-waiting.md#the-usage-reserve-room-you-keep-for-yourself), as the room it keeps is yours;
- one that Claude's own usage limit stopped without offering overage.

A command that runs one Session on its own, such as [`nightjar retro`](reference/cli.md#nightjar-retro), uses only the first signed-in login of the pool. With `useOverage` it may spend that login's overage while another is free.

### When one build waits

A passing fault that stops a whole build, such as GitHub being down, gets that Feature a [Retry](learn/spending-and-waiting.md#a-retry-the-build-tries-again-later): its next try comes 5 minutes later, then 15. The rest of the run goes on.

You need not do anything. The Status note, the terminal and [`nightjar ui`](reference/cli.md#nightjar-ui) say which try comes next and when. The third passing fault in a row hands the Feature back to you.

## What no setting changes

- Claude Code is the only Coding agent.
- GitHub Issues and Azure DevOps Boards are the Trackers built in, and GitHub and Azure Repos the Code hosts; others are [custom Adapter modules](another-tracker.md).
- The agent never commits, pushes, switches branches, reaches the network, or runs `gh`. Nightjar does that, and `factory.json` cannot loosen it.
- Every Session runs in Claude Code's [sandbox](learn/one-build.md#the-sandbox-what-the-agent-can-reach), with no network. The one opening is localhost, for the Steps of a Workflow with [`localNetwork`](reference/factory-json.md#workflowsnamelocalnetwork).
- A run builds one Feature in each of its [Slots](learn/watching.md#a-slot-one-feature-at-a-time). It has one Slot until you set `parallel` in [Your own settings](settings.md#every-key).
- On Azure DevOps Boards, a Removed work item counts as open ([On Azure DevOps Boards](the-go.md#on-azure-devops-boards)).
- Merging a draft closes the Feature only when every Ticket is built ([How it closes your Tickets](pull-request.md#how-it-closes-your-tickets)).

Next: [Run unattended](unattended.md)
