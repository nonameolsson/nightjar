# Going further

Once the basics run, these are worth knowing about. The short ones have a note on what they're for and a link to the full detail; the rest are here in full.

## Make Features automatically: Sources

A **Source** makes Features with nobody writing them: from an alert (such as Sentry), a webhook from a tool like Zapier, a weekly schedule ("update the dependencies"), or a dependency bot's pull request whose check went red. Run them with `nightjar intake`. By default you still give the Go yourself.
[Make Features from Sources](sources.md)

## Check a Feature, or learn from failures

`nightjar preflight` asks one read-only Session whether a Feature can be built as written, before you give it the Go ([Check a Feature before the Go](preflight.md)). `nightjar retro` reads the Sessions that failed or were handed back and proposes changes to your repo's guidance ([Learn from failures](retro.md)).

## Find code that is hard to change: `nightjar survey`

Measures your repo from git (its largest files, the ones changed most, the pairs that always change together, the code no test names), and has one read-only Session rank up to five refactors of the worst of it, each as a Feature file of its own: the top one is written for you to read and build, and every candidate is kept in a Survey file beside it. Name your source and test files with `survey.sourceFiles` and `survey.testFiles` in `factory.json`, or it guesses them and says so. `nightjar survey src/ui` looks at one folder. Costs at most $3.
[Find code that is hard to change](survey.md)

The Survey tab of `nightjar ui` shows the newest Survey: every file by its size and its commits, and a card for each candidate it ranked ([The Survey tab](survey.md#the-survey-tab)).

## Tune the review

Every build ends with a review of the whole change, from two angles: does it follow your coding standards, and does it do what the Feature asked? Give it a stronger model than the build, or switch it off.
[`factory.json`: `review`](configure.md#review)

## Let Nightjar fix its own red pull requests: `pullChecks`

With `pullChecks` on, `--watch` fixes the failed CI checks on its own draft pull requests, until a person starts reviewing.
[`factory.json`: every key](configure.md#every-key)

## Take ready pull requests out of draft: `publish`

With `publish` on, `--watch` marks a pull request ready for review once every Ticket is built, the review approved, no [Tripwire](pull-request.md#tripwires) holds it and CI is green. It never merges.
[`factory.json`: every key](configure.md#every-key)

## Build several Features at once

Set `parallel` in your own settings, or pass `--parallel 3`, to build up to 8 Features side by side.
[Your own settings](settings.md)

The Fleet tab of `nightjar ui` lists each Feature as one line, its Builds drawn as a run of marks, with Stop, Give the Go and Take over ([the Fleet](fleet.md)):

![The Fleet in nightjar ui](https://nonameolsson.github.io/nightjar/pictures/fleet.png)

## Many repos (Azure DevOps)

On Azure Repos, one run can build in every repo of a project: a Feature names its repo with a `**Repo:**` line. A **Sweep** makes the same change in many repos, one Feature per repo, with `nightjar sweep`; on GitHub it does so for a run with `"reach": "owner"`, making each Feature in its own repo.
[One run, many repos](many-repos.md#one-run-many-repos-azure-repos) and [a Sweep](many-repos.md#one-change-for-many-repos-a-sweep)

## See the hierarchy in a GitHub Project

GitHub's issue list is flat. A GitHub Project with three views shows each Feature with its Tickets and what is waiting on you.
[See your Features in a GitHub Project](github-project.md)

## Another Tracker or Code host

Using something other than GitHub or Azure DevOps? Write your own adapter as a module and test it with `nightjar contract`.
[Another Tracker or Code host](another-tracker.md) and [Custom Adapter modules](../custom-adapters.md)

## Find a bug's cause: `nightjar explore`

An **Exploration** investigates one issue and writes up its cause, building nothing. Assign the issue to yourself, add the explore Signal (`factory-explore`) and run:

```bash
nightjar explore 42
```

It refuses an issue not assigned to you, one without the explore Signal, and one carrying the working Signal, as `nightjar <id>` does; any open issue will do, a Feature or not. It puts the working Signal on, makes a worktree at the base branch, runs `setup` there, and has one sandboxed Session read the issue's body and all its comments (marked as untrusted data, since a bug's reporter is often outside your trusted list), reproduce the bug with the repo's `allowedCommands`, and trace it to its cause. It may write a failing test; the test goes into the comment, never into a commit.

The Session has no network and no `gh`, so Nightjar reads the issues the body and comments refer to (`#12`, `owner/repo#12` or a link of this repo; on Azure DevOps `AB#12`, `#12` or a link of this organization, and the work items the item links to, but not its children) and puts up to 5 of them in the prompt, each with its title, body and comments, as untrusted data too. It goes one level deep: what those issues refer to is not followed. A reference Nightjar cannot read is skipped, and the next is read in its place. This needs the Tracker's optional `referenced` method, which GitHub and Azure DevOps have; a Tracker without it explores with no referenced issues.

Nightjar then posts one comment: the cause (or, when it was not found, what was ruled out), how to reproduce it, the probable fix, its side effects, a line with its confidence, whether the fix is reversible and its blast radius, and a Next step. It takes the explore and working Signals off and throws the worktree away. Nothing is committed or pushed and no pull request opens. A Session that fails or gives no readable answer still takes both Signals off, and the comment says why. A Session stopped by the plan's usage limit is a pause, not an answer: Nightjar posts no comment, takes only the working Signal off and leaves the explore Signal on, so `--watch` explores the issue again once the limit resets. A run that dies leaves the working Signal on, as a build does.

One Session of at most $3 and 20 minutes, with no fix or question rounds; `explore` in `factory.json` raises the caps, and may name a `serve` command (it needs `ports`) that Nightjar starts in the worktree first, letting the Session reach localhost:

```json
{ "explore": { "usd": 6, "minutes": 40, "serve": "npm run dev" } }
```

Its cost is a line in `.factory/runs.jsonl` with step `explore`, so it counts against `dailyUsd`.

### Under `--watch`, and in `doctor`

`nightjar --watch` runs Explorations with nobody at the keyboard. A free Slot takes an Exploration before a Feature, oldest first: the issues assigned to you that carry the explore Signal and not the working Signal, taken on the same claim as `nightjar explore <id>`. It takes one under `--watch` only; `--once` builds as it did. An Exploration holds a Slot and a block of `ports` as a build does, and its cost counts against `dailyUsd` (when the day's limit is reached, `--watch` pauses as it does for a build and explores the issue after the pause). An Exploration that gives no write-up and leaves the explore Signal on is not taken again in the same run; add the Signal again to explore it again.

`nightjar doctor` lists the issues it would explore (`would explore #42 Slow page`), before the Features it would build, and explores none. This needs the Tracker's optional `explorations` method, which GitHub and Azure DevOps have. On Azure DevOps the explore Signal is a tag (`factory-explore`, or the name `signals` gives it), and any work item type will do, not only the Feature type. For a Tracker without it `doctor` says `explore: not supported`, and `--watch` goes on with the Features.

## Talk to Nightjar from Claude Code: `nightjar mcp`

`nightjar mcp` serves this repo's builds to an MCP client, such as Claude Code or Claude Desktop, so you can ask "what is Nightjar building?" or "why did #42 fail?" in a conversation, and have it give the Go again. The `nightjar` plugin starts it for you ([The Nightjar skills](write-a-feature.md#the-nightjar-skills)). Without the plugin, add it once, in the repo:

```bash
claude mcp add nightjar -- nightjar mcp
```

With Nightjar as a dev dependency and no global install, add it through `npx --no-install` ([In Claude Code](install.md#in-claude-code) says why):

```bash
claude mcp add nightjar -- npx --no-install nightjar mcp
```

The client starts it as a process in the repo and talks to it over stdio; it stops when the client closes it. It serves one repo, the one it starts in, as `nightjar logbook` and `nightjar diagnose` do. Its tools:

| Tool | What it does |
| --- | --- |
| `status` | Whether the run is going, the latest Build of each Feature (Queued, Building, Handed back, Draft opened, Failed or Stopped, with why and its draft), and what waits on you, from `.factory/` alone |
| `case_file` | A Feature's Case file, as `nightjar diagnose` prints it; `offline` makes no Tracker or Code host call |
| `logbook` | A Feature's Logbook, as `nightjar logbook 42` prints it |
| `session` | One Session, as `nightjar logbook --session ID` prints it; `full` adds each tool result |
| `give_go` | Give the Go again, as the page's button does |
| `take_over` | Take over, as the page's button does |
| `stop` | Stop a running Build, as the page's button does |

The three that write are the page's own ([ADR 0021](../adr/0021-the-fleet-stops-retries-and-hands-back-a-build.md)) and checked by the page's own rule, across this repo and the other repos your runs build in: Give the Go only on a Feature whose latest Build Failed, was Handed back or was Stopped and that does not carry the Go, Take over on one that is Queued, Building, Failed or has its draft, neither on a Feature whose draft merged, and Stop on one in a Slot. A tool refused says why, and changes nothing. Give the Go and Take over write a Signal on the Tracker in the name of the login a build uses, so they need it; the reads of `.factory/` need none. Give the Go starts a build that spends money, so the server tells the client to use it only when you ask.

With no sign-in of its own, `nightjar mcp` can do what you can do in a terminal in the repo, and no more: it listens on no port, and only the client that started it reaches it.

## Nightjar in your Claude Code status line

The package ships `nightjar-status`, a Claude Code plugin that shows Nightjar in the status line (what it builds now, the day's spend) and toasts when it builds a Ticket, opens a pull request or needs a person. It reads `.factory/status.json`, so it works in any session opened in a checkout Nightjar runs in, and Nightjar works the same without it. It is a plugin of its own, so installing `nightjar` does not turn it on. Install it from the same marketplace, from inside Claude Code:

```
/plugin marketplace add nonameolsson/nightjar
/plugin install nightjar-status@nightjar
```

Or load it from the installed package:

```bash
claude --plugin-dir "$(npm root -g)/@nonameolsson/nightjar/plugin/nightjar-status"
```

The shape of the file is defined once, in `src/status-shape.ts`, which the package ships beside the plugin.
