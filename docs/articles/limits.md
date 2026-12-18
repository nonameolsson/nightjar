# Limits

What a Ticket, a round and a day may spend, what Nightjar does when a Session fails or cannot go on, and what no setting changes.

## Every limit, its default and its key

Each has a default, and the key that changes it: in the repo's [`factory.json`](configure.md#every-key), or for the spend per day in [your config.json](settings.md), which no repo may raise. A Ticket's cap is checked between a Session's turns, so one Session may end a little past it.

| Limit                     | Default      | Key |
| ------------------------- | ------------ | --- |
| Spend per Ticket (its build, fix rounds and Quick rounds; per Take) | $15 | [`limits.ticketUsd`](reference/factory-json.md#limitsticketusd) |
| Minutes per Ticket        | 60           | [`limits.ticketMinutes`](reference/factory-json.md#limitsticketminutes) |
| Fix rounds on a red check | 3            | [`limits.fixRounds`](reference/factory-json.md#limitsfixrounds) |
| Quick rounds before the check runs anyway | 2 | [`limits.quickRounds`](reference/factory-json.md#limitsquickrounds) |
| Question rounds per Ticket | 2           | [`limits.questionRounds`](reference/factory-json.md#limitsquestionrounds) |
| Tries of a Session that ends on a Passing fault | 3 (retries after 30 s, then 2 min), within its work's money and minutes | built in |
| Spend, minutes and fix rounds per Feedback round | as per Ticket: $15, 60, 3 | `limits` |
| Feedback rounds a request for changes or a set of picks starts, per pull request | 5 | [`limits.feedbackRounds`](reference/factory-json.md#limitsfeedbackrounds) |
| Spend, minutes and fix rounds per Review round | as per Ticket: $15, 60, 3 | `limits` |
| Review rounds per build   | 3            | [`review.fixRounds`](reference/factory-json.md#reviewfixrounds) |
| Spend per review          | $3           | [`review.usd`](reference/factory-json.md#reviewusd) |
| Minutes per review        | 10           | [`review.minutes`](reference/factory-json.md#reviewminutes) |
| Spend and minutes per judge of a Ticket's Takes | as per review: $3, 10 | [`review.usd`](reference/factory-json.md#reviewusd), [`review.minutes`](reference/factory-json.md#reviewminutes) |
| Spend and minutes per Retro | $5, 15 | none: fixed |
| Spend and minutes per Survey | as per review: $3, 10 | [`review.usd`](reference/factory-json.md#reviewusd), [`review.minutes`](reference/factory-json.md#reviewminutes) |
| Spend and minutes per Preflight | $1, 10 | [`preflight.usd`](reference/factory-json.md#preflightusd), [`preflight.minutes`](reference/factory-json.md#preflightminutes) |
| Spend and minutes per Verifier | $2, 15 | [`verifier.usd`](reference/factory-json.md#verifierusd), [`verifier.minutes`](reference/factory-json.md#verifierminutes) |
| Spend and minutes per Exploration | $3, 20 | [`explore.usd`](reference/factory-json.md#exploreusd), [`explore.minutes`](reference/factory-json.md#exploreminutes) |
| Spend, minutes and rounds per Pull-check fix | $5, 30, 2 | [`pullChecks.fixUsd`](reference/factory-json.md#pullchecksfixusd), `fixMinutes`, `fixRounds` |
| Spend, minutes and rounds per Conflict fix | $5, 30, 2 | [`conflicts.fixUsd`](reference/factory-json.md#conflictsfixusd), `fixMinutes`, `fixRounds` |
| Spend per run of a Step   | as per Ticket | the Step's `budgetUsd` |
| Spend per day             | $60          | `dailyUsd` in config.json |

```json
"limits": { "ticketUsd": 25, "fixRounds": 4 },
"review": { "usd": 5 }
```

A Ticket still unclear after its question rounds goes to a person.

## A Session that fails for a passing reason

A Session that ends on a **Passing fault** gets another Try from the same starting point: after 30 seconds, then after 2 minutes, three Tries in all, as long as its work's money and minutes have room for it after the wait.

A Passing fault is one of these:

- `claude` exits with no result and its last line names an overload, a 5xx error or a network fault;
- `claude` ends with an error whose text names one of those;
- `claude` cannot start.

How the Tries are counted:

- **Work covered.** A Ticket's build and each of its Takes, the Takes' judge, a fix round, a Quick round, a Step round, each axis of the Review, a Feedback round, a Review round, a Pull-check fix, a Conflict fix, the Preflight, the Verifier and the Retro.
- **Minutes are shared.** A Ticket's build and its Takes, the Takes' judge, each axis of the Review, the Verifier and a Step round share their work's minutes across their Tries ([`limits.ticketMinutes`](reference/factory-json.md#limitsticketminutes), or [`review.minutes`](reference/factory-json.md#reviewminutes) for the judge and the Review, or [`verifier.minutes`](reference/factory-json.md#verifierminutes)), so three Tries never run three times as long. Each Try is given the minutes left of its work, where the work has a time cap.
- **Preflight and Verifier.** Each starts a retry with a quarter of its cap left ([`preflight.usd`](reference/factory-json.md#preflightusd), [`verifier.usd`](reference/factory-json.md#verifierusd)), as each costs cents to dollars, where other work needs $1.
- **Each Try is its own line** in `.factory/runs.jsonl`. A fresh Session gets a new Session id each Try; one that resumes a Session resumes the same one.
- **Pull-check and Conflict fixes** try again from the commit before the round, within their pass's `fixUsd` and `fixMinutes` ([`pullChecks`](reference/factory-json.md#pullchecks) or `conflicts`). A Conflict fix's Try is a new Session each time and merges the base again first. A Pull-check fix that resumes the head commit's Session resumes it again, and one that starts fresh starts a new Session each Try. The fix rounds after it resume the Session its last Try ran under.

When all three Tries end on a Passing fault, a Feedback round or a Review round is thrown away, and a Pull-check fix or a Conflict fix gives up, its reason naming each Try's. A Session that failed on all three names each Try's reason. When `claude` ends with an error such as a used-up credit balance or an invalid key, the reason is that error's text on one line, with any credential hidden and cut to 200 characters.

The terminal says each retry, and a Ticket's, a Feedback round's or the Preflight's Status note names the Try. A budget or lasting failure, a pause and a Stop are not retried; a Stop during the wait ends the work at once.

## When the run pauses

A Session that cannot go on for a reason outside the Feature **pauses** the run instead, and leaves the Signals as they were: the Ticket keeps the ready Signal and the Feature keeps the Go. The terminal and the Feature's Logbook say why it paused. Nightjar pauses on:

- the plan's usage limit, until it resets ([A Pause on the usage limit](unattended.md#a-pause-on-the-usage-limit));
- a key that would bill per token (`ANTHROPIC_API_KEY` without `--use-api-key`);
- a Claude login that failed to authenticate: expired, signed out, or a `CLAUDE_CODE_OAUTH_TOKEN` the API refused. Claude Code fails at once, at $0.00. The pause says how to fix it. Sign in again with `claude auth login` (under `--profile`, with `CLAUDE_CONFIG_DIR=<its folder> claude auth login`). For unattended runs, set `CLAUDE_CODE_OAUTH_TOKEN` to a long-lived token from `claude setup-token`, or on macOS keep it in the Keychain item `claude-code-oauth-token` under your user name, which Nightjar reads when that variable is not set and neither `--profile` nor `--use-api-key` is given ([Keep the login for unattended runs](unattended.md#keep-the-login)). Every Session would fail the same way, so a [`--watch`](reference/cli.md#nightjar-build) run does not wait: it lets its other Slots finish, says `stopped:` with the reason, and exits 1. The Features keep the Go. Sign in, then start the run again.

The Preflight pauses the same way. It does not go on to the build as if it had not run.

A build that a passing fault stops (GitHub or the network unreachable, a service overloaded) is a **Retry** ([ADR 0038](../adr/0038-a-passing-fault-puts-the-go-back-on.md)). The run puts the Go back on, as a pause does, and takes the Feature again no sooner than its next try: 5 minutes later, then 15.

- **While it waits.** Its Status note says **Paused** until that time with `**Cause**: Passing fault`, and a comment names the fault, the try (`try 1 of 3`) and the time of the next one. The terminal says `#12 … waits for its next try at 09:05`.
- **When the tries run out.** The third passing fault in a row hands the Feature back with needs info and the Cause Passing fault, and its comment says the tries ran out. A build that ends any other way starts the count again.
- **Where the count lives.** The count and the next try are `retry` entries in the Feature's Logbook under `.factory/logbook/`, so a restarted run on the same machine keeps them. `nightjar <id>` builds the Feature at once, whatever they say, and taking the Go off keeps Nightjar off it.
- **Not retried this way.** A fault in a Pull-check fix or a Conflict fix: the next pass takes another fix.
- **In [`nightjar ui`](reference/cli.md#nightjar-ui).** A Feature waiting for a retry is outside Your move, since nothing waits on you. Today's Building lists it beside the Queue with its Cause (Passing fault), the fault's first line, the try that comes (`next try 2 of 3`) and a countdown. The Board's Queue card and the Table's row carry the same line in place of "last build failed". Once the third try fails too, the Feature sits in Your move under Passing fault, and its Logbook page lists each try with its fault and the time of the next.

## What no setting changes

- Claude Code is the only Coding agent.
- GitHub Issues and Azure DevOps Boards are the Trackers built in, and GitHub and Azure Repos the Code hosts; others are [custom Adapter modules](another-tracker.md).
- The agent never commits, pushes, switches branches, reaches the network, or runs `gh`. Nightjar does that, and `factory.json` cannot loosen it.
- Every Session runs in Claude Code's sandbox (Seatbelt on macOS, bubblewrap on Linux and WSL2): the Preflight, builds and their fix rounds, Steps and their fix rounds, Feedback rounds, the Verifier, the review, Review rounds, Pull-check fixes, the Retro and the Survey. The agent's commands reach no network at all, a Step of a `localNetwork` Workflow reaches localhost and nothing else, and no key in `factory.json` opens it further, not even a list of domains. The sandbox fails closed: a command it cannot hold does not run, and is never retried outside it. No hooks run in a Session. `setup`, the check and `serve` run outside the sandbox, by Nightjar itself. See [ADR 0005](../adr/0005-every-session-runs-in-the-sandbox-with-no-network.md).
- One run builds one Feature at a time.
- On Azure DevOps Boards a Removed work item counts as open, because it has no Closed Date and Nightjar never reads a state (see [On Azure DevOps Boards](the-go.md#on-azure-devops-boards)).
- When every Ticket of a Feature is built and the check passes, even if it is red on the base too, its draft pull request references the Feature as well as its Tickets: on GitHub `Closes #N` closes it on merge too. A draft that holds only some of the Tickets leaves the Feature open.

Next: [`factory.json`](configure.md)
