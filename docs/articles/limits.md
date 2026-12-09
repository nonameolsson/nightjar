# Limits

What a Ticket, a round and a day may spend, what Nightjar does when a Session fails or cannot go on, and what no setting changes.

## Every limit, its default and its key

Each has a default, and the key that changes it: in the repo's [`factory.json`](configure.md#every-key), or for the spend per day in [your config.json](settings.md), which no repo may raise. A Ticket's cap is checked between a Session's turns, so one Session may end a little past it.

| Limit                     | Default      | Key |
| ------------------------- | ------------ | --- |
| Spend per Ticket (its build, fix rounds and Quick rounds; per Take) | $15 | `limits.ticketUsd` |
| Minutes per Ticket        | 60           | `limits.ticketMinutes` |
| Fix rounds on a red check | 3            | `limits.fixRounds` |
| Quick rounds before the check runs anyway | 2 | `limits.quickRounds` |
| Question rounds per Ticket | 2           | `limits.questionRounds` |
| Tries of a Session that fails for a passing reason | 3 (retries after 30 s, then 2 min) | built in |
| Spend, minutes and fix rounds per Feedback round | as per Ticket: $15, 60, 3 | `limits` |
| Feedback rounds a request for changes starts, per pull request | 5 | `limits.feedbackRounds` |
| Spend, minutes and fix rounds per Review round | as per Ticket: $15, 60, 3 | `limits` |
| Review rounds per build   | 2            | `review.fixRounds` |
| Spend per review          | $3           | `review.usd` |
| Minutes per review        | 10           | `review.minutes` |
| Spend and minutes per Retro, and per judge of a Ticket's Takes | as per review: $3, 10 | `review.usd`, `review.minutes` |
| Spend and minutes per Preflight | $1, 10 | `preflight.usd`, `preflight.minutes` |
| Spend and minutes per Exploration | $3, 20 | `explore.usd`, `explore.minutes` |
| Spend, minutes and rounds per Pull-check fix | $5, 30, 2 | `pullChecks.fixUsd`, `fixMinutes`, `fixRounds` |
| Spend, minutes and rounds per Conflict fix | $5, 30, 2 | `conflicts.fixUsd`, `fixMinutes`, `fixRounds` |
| Spend per run of a Step   | as per Ticket | the Step's `budgetUsd` |
| Spend per day             | $60          | `dailyUsd` in config.json |

```json
"limits": { "ticketUsd": 25, "fixRounds": 4 },
"review": { "usd": 5 }
```

A Ticket still unclear after its question rounds goes to a person.

## A Session that fails for a passing reason

A Session that fails for a passing reason (`claude` exits with no result and its last line names an overload, a 5xx error or a network fault, `claude` ends with an error whose text names one of those, or `claude` cannot start) is tried again from the same starting point, after 30 seconds and then after 2 minutes, as long as the Ticket's budget has room for it. Each try is its own line in `.factory/runs.jsonl`. A budget or lasting failure is not retried. When `claude` ends with an error, such as a used-up credit balance or an invalid key, the reason Nightjar gives is that error's text, on one line, with any credential hidden and cut to 200 characters.

## When the run pauses

A Session that cannot go on for a reason outside the Feature **pauses** the run instead, and leaves the Signals as they were: the Ticket keeps the ready Signal and the Feature keeps the Go. The terminal and the Feature's Logbook say why it paused. Nightjar pauses on:

- the plan's usage limit, until it resets ([A Pause on the usage limit](run.md#a-pause-on-the-usage-limit));
- a key that would bill per token (`ANTHROPIC_API_KEY` without `--use-api-key`);
- a Claude login that failed to authenticate: expired, signed out, or a `CLAUDE_CODE_OAUTH_TOKEN` the API refused. Claude Code fails at once, at $0.00. The pause says how to fix it. Sign in again with `claude auth login` (under `--profile`, with `CLAUDE_CONFIG_DIR=<its folder> claude auth login`). For unattended runs, set `CLAUDE_CODE_OAUTH_TOKEN` to a long-lived token from `claude setup-token`, or on macOS keep it in the Keychain item `claude-code-oauth-token` under your user name, which Nightjar reads when that variable is not set and neither `--profile` nor `--use-api-key` is given ([Keep the login for unattended runs](run.md#keep-the-login-for-unattended-runs)). Every Session would fail the same way, so a `--watch` run does not wait: it lets its other Slots finish, says `stopped:` with the reason, and exits 1. The Features keep the Go. Sign in, then start the run again.

The Preflight pauses the same way. It does not go on to the build as if it had not run.

## What no setting changes

- Claude Code is the only Coding agent.
- GitHub Issues and Azure DevOps Boards are the Trackers built in, and GitHub and Azure Repos the Code hosts; others are [custom Adapter modules](another-tracker.md).
- The agent never commits, pushes, switches branches, reaches the network, or runs `gh`. Nightjar does that, and `factory.json` cannot loosen it.
- Every Session runs in Claude Code's sandbox (Seatbelt on macOS, bubblewrap on Linux and WSL2): the Preflight, builds and their fix rounds, Steps and their fix rounds, Feedback rounds, the review, Review rounds, Pull-check fixes and the Retro. The agent's commands reach no network at all, a Step of a `localNetwork` Workflow reaches localhost and nothing else, and no key in `factory.json` opens it further, not even a list of domains. The sandbox fails closed: a command it cannot hold does not run, and is never retried outside it. No hooks run in a Session. `setup`, the check and `serve` run outside the sandbox, by Nightjar itself. See [ADR 0005](../adr/0005-every-session-runs-in-the-sandbox-with-no-network.md).
- One run builds one Feature at a time.
- On Azure DevOps Boards a Removed work item counts as open, because it has no Closed Date and Nightjar never reads a state (see [On Azure DevOps Boards](the-go.md#on-azure-devops-boards)).
- When a Feature is complete, its draft pull request references the Feature as well as its Tickets: on GitHub `Closes #N` closes it on merge too.

Next: [`factory.json`](configure.md)
