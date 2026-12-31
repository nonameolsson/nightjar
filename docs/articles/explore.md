# Find a bug's cause: `nightjar explore`

Sometimes you want an answer before you spend: why does this bug happen? A [Signal](learn/signals-and-the-go.md) starts an **Exploration**: Nightjar investigates one issue in [the sandbox](learn/one-build.md#the-sandbox-what-the-agent-can-reach) and posts its cause as a comment, with no commit, no push and no pull request.

```bash
nightjar explore 42
```

## Start an Exploration

1. Assign the issue to yourself.
2. Add the [`explore`](reference/signals.md#factory-explore) Signal ([`factory-explore`](reference/signals.md#factory-explore) by default).
3. Run [`nightjar explore 42`](reference/cli.md#nightjar-explore).

Any open issue will do, a Feature or not. Nightjar refuses an issue not assigned to you, one without the explore Signal, and one that already carries the working Signal.

## What it does

Nightjar puts the working Signal on and makes a worktree at the base branch. It runs [`setup`](configure.md#setup-install-what-the-build-needs) there. Then one sandboxed Session reads the issue's body and all its comments. It reproduces the bug with [`allowedCommands`](configure.md#allowedcommands-what-the-agent-may-run) and traces it to its cause.

The Session reads the issue as untrusted data, as a bug's reporter is often outside your [`trusted`](configure.md#trusted-whose-comments-and-go-count) list. It may write a failing test. The test goes into the comment, never into a commit.

### The issues it refers to

The Session has no network, so Nightjar reads the issues the body and comments refer to. It puts up to 5 of them in the prompt, each with its title, body and comments, as untrusted data too.

- On GitHub: `#12`, `owner/repo#12`, or a link into this repo.
- On Azure DevOps: `AB#12`, `#12`, a link into this organization, and the work items the item links to (not its children).

It goes one level deep: what those issues refer to is not followed. A reference Nightjar cannot read is skipped, and the next one is read in its place.

## What it posts

One comment on the issue. It opens with the likely cause in a sentence or two, or says that none was found and what was ruled out.

Then comes what you can do:

- **Have the fix built.** Make the issue a Feature with Tickets, assign it to yourself and give it the [Go](learn/signals-and-the-go.md), and Nightjar builds it into a draft pull request.
- **Explore again.** Reply on the issue with where to look, then add the explore Signal again. The next Exploration reads your reply.

The comment offers to have the fix built only when it proposes one.

The rest is folded under one line that you open:

- how to reproduce the bug;
- the probable fix and its side effects;
- how confident it is, whether the fix is reversible, and its blast radius.

Then Nightjar takes the explore and working Signals off and throws the worktree away.

## When there is no answer

- **The Session fails or gives no readable answer.** Nightjar still takes both Signals off. The comment says why, and how to explore the issue again.
- **Your plan's usage limit stops it.** That is a pause, not an answer. Nightjar posts no comment and takes only the working Signal off, so [`--watch`](reference/cli.md#nightjar-build) explores the issue again once the limit resets.
- **Your Claude login fails.** Nightjar posts no comment and takes only the working Signal off, as for a limit. A [`--watch`](reference/cli.md#nightjar-build) run ends too, and explores the issue once you sign in and start it again: see [Keep the login](unattended.md#keep-the-login).
- **The run dies.** The working Signal stays on, as it does for a build.

With a [Login pool](unattended.md#use-more-than-one-claude-login), an Exploration under [`--watch`](reference/cli.md#nightjar-build) goes on with the next login instead. A limit stops it only once no login is free, and a failed login only once every login is signed out. [`nightjar explore`](reference/cli.md#nightjar-explore) on its own uses only the first signed-in login.

## What it costs

One Session of at most $3 and 20 minutes, with no fix or question rounds. Raise the caps with [`explore`](reference/factory-json.md#explore) in `factory.json`:

```json
"ports": { "count": 1, "env": ["APP_PORT"] },
"explore": { "usd": 6, "minutes": 40, "serve": "npm run dev -- --port $APP_PORT" }
```

[`explore.serve`](reference/factory-json.md#exploreserve) is a command Nightjar starts in the worktree first, such as a dev server, so the Session can reach it on localhost. It needs [`ports`](configure.md#ports-reserve-ports-for-a-run).

Its cost is a line in `.factory/runs.jsonl` with step `explore`, so it counts against [`dailyUsd`](settings.md#every-key).

## Under `--watch`

[`nightjar --watch`](reference/cli.md#nightjar-build) runs Explorations with nobody at the keyboard. A free Slot takes an Exploration before a Feature, oldest first. It takes the issues assigned to you that carry the explore Signal and not the working Signal. [`--once`](reference/cli.md#nightjar-build) takes none.

An Exploration holds a Slot and a block of `ports`, as a build does. When the day's limit is reached, [`--watch`](reference/cli.md#nightjar-build) pauses and explores the issue after the pause.

An Exploration that gives no write-up and leaves the explore Signal on is not taken again in the same run. Add the Signal again to explore it again.

## See what it would explore

[`nightjar doctor`](reference/cli.md#nightjar-doctor) lists the issues it would explore, before the Features it would build, and explores none:

```text
would explore #42 Slow page
```

## On Azure DevOps

The explore Signal is a tag: [`factory-explore`](reference/signals.md#factory-explore), or the name [`signals`](configure.md#signals-rename-the-labels) gives it. Any work item type will do, not only the Feature type.

## On another Tracker

GitHub and Azure DevOps support every part of an Exploration. A [custom Adapter module](../custom-adapters.md#run-explorations) needs two optional methods:

- Without `referenced`, an Exploration runs with no referenced issues.
- Without `explorations`, `doctor` says `explore: not supported`, and [`--watch`](reference/cli.md#nightjar-build) goes on with the Features.
