# Talk to Nightjar from Claude Code: `nightjar mcp`

Ask "what is Nightjar building?" or "why did #42 fail?" in a Claude conversation, and have it give the Go again. [`nightjar mcp`](reference/cli.md#nightjar-mcp) serves this repo's builds to an MCP client, such as Claude Code or Claude Desktop.

## Add it

The `nightjar` plugin starts it for you ([The Nightjar skills](write-a-feature.md#the-nightjar-skills)). Without the plugin, add it once, in the repo:

```bash
claude mcp add nightjar -- nightjar mcp
```

With Nightjar as a dev dependency and no global install, add it through `npx --no-install` ([Which Nightjar the plugin runs](claude-code.md#which-nightjar-the-plugin-runs) says why):

```bash
claude mcp add nightjar -- npx --no-install nightjar mcp
```

The client starts it in the repo and talks to it over stdio. It stops when the client closes it. It serves one repo, the one it starts in, as [`nightjar logbook`](reference/cli.md#nightjar-logbook) and [`nightjar diagnose`](reference/cli.md#nightjar-diagnose) do.

## What it can do

| Tool | What it does |
| --- | --- |
| `status` | Whether the run is going, the latest Build of each Feature (Queued, Building, Handed back, Draft opened, Failed or Stopped, with why and its draft), and what waits on you, from `.factory/` alone |
| `case_file` | A Feature's Case file, as [`nightjar diagnose`](reference/cli.md#nightjar-diagnose) prints it; `offline` makes no Tracker or Code host call |
| `logbook` | A Feature's Logbook, as [`nightjar logbook 42`](reference/cli.md#nightjar-logbook) prints it |
| `session` | One Session, as [`nightjar logbook --session ID`](reference/cli.md#nightjar-logbook) prints it; `full` adds each tool result |
| `give_go` | Give the Go again, as the page's button does |
| `take_over` | Take over, as the page's button does |
| `stop` | Stop a running Build, as the page's button does |

To go through everything that waits on you, one item at a time, type `/nightjar:today` ([The Nightjar skills](write-a-feature.md#the-nightjar-skills)). It reads `status`, then checks the Tracker and your drafts as they are now.

## What it may change

The three tools that write are the buttons of [the Fleet](fleet.md#stop-give-the-go-take-over), held to the same rules ([ADR 0021](../adr/0021-the-fleet-stops-retries-and-hands-back-a-build.md)). They work across this repo and the other repos your runs build in.

- **Give the Go** works on a Feature whose latest Build Failed, was Handed back or was Stopped, and that does not carry the Go.
- **Take over** works on a Feature that is Queued, Building, Failed or has its draft.
- **Stop** works on a Feature in a Slot.
- Neither Give the Go nor Take over works on a Feature whose draft merged.

A refused tool says why and changes nothing.

Give the Go and Take over write a Signal on the Tracker in the name of the login a build uses, so they need that login. The reads of `.factory/` need none. Give the Go starts a build that spends money, so the server tells the client to use it only when you ask.

## Who can reach it

[`nightjar mcp`](reference/cli.md#nightjar-mcp) has no sign-in of its own. It can do what you can do in a terminal in the repo, and no more. It listens on no port, so only the client that started it reaches it.
