# Write a Feature

Turn an idea into a Feature that Nightjar can build without asking you anything.

A good Feature is a short spec and a few small Tickets. Each Ticket is something that can be built and checked on its own, in one commit.

## The easy way: one file

Write the whole Feature as one Markdown file, then let Nightjar put it on your Tracker.

1. Write the file, for example `plans/dark-mode.md`:

   ```markdown
   # Add a dark mode toggle

   People use the app at night and the white page is too bright.
   Add a toggle on the settings page that switches to a dark theme
   and remembers the choice.

   ## Ticket 1: Add a dark theme

   Add dark colours beside the light ones, picked by a class on <body>.

   ### Acceptance criteria

   - [ ] every page reads its colours from the theme
   - [ ] the class `theme-dark` on <body> switches every colour

   ## Ticket 2: Add the toggle to settings

   **Blocked by:** 1

   A switch on the settings page that turns the dark theme on and off.

   ### Acceptance criteria

   - [ ] the switch turns dark mode on and off
   - [ ] the choice is still there after a reload
   ```

   The rules are few:
   - The first line is `# ` and the Feature's title. Everything before the first Ticket is the spec.
   - Each Ticket starts with `## Ticket N: Title`, numbered in the order to build them.
   - Every Ticket has an `Acceptance criteria` checklist. This is what the Coding agent builds to and the review checks against.
   - `**Blocked by:** 1` makes a Ticket wait for Ticket 1.
   - `**Workflow:** bug`, in the spec, builds the Feature on that Workflow from `factory.json` ([Workflows](workflows.md)); leave it out for the repo's [`defaultWorkflow`](reference/factory-json.md#defaultworkflow), if it has one.

2. See what it would make, without making anything:

   ```bash
   nightjar create --dry-run plans/dark-mode.md
   ```

   Its first line names the Workflow the Feature builds on, its own or the default (`would make the Feature Dark mode, on the Workflow bug`), followed by the model and effort the Workflow sets, when it sets them (`on the Workflow security, on opus at high`), and each Ticket's line names its model, effort and Takes. A `**Workflow:**` line that names no Workflow in `factory.json` is refused, here and by `create`, before anything is made. Outside a checkout with a `factory.json`, it names the line as written, unchecked.

3. Make it:

   ```bash
   nightjar create plans/dark-mode.md
   ```

   It makes the Feature (with no Signal) and each Ticket (with the ready Signal, linked to its blockers), and prints their numbers. It works with GitHub Issues, with Azure DevOps Boards once [`tracker.ticketType`](reference/factory-json.md#trackertickettype) is set, and with a Tracker module that makes Features ([Custom Adapter modules](../custom-adapters.md)).

4. Check it before you give the Go:

   ```bash
   nightjar doctor 42
   ```

   with your Feature's number in place of `42`. Each Ticket prints `ok`, or what it lacks.

## By hand on the Tracker

You can also write it straight on GitHub:

1. Open an issue for the Feature, with the spec in its body.
2. Add each Ticket as a **sub-issue**, with acceptance criteria in its body.
3. Link Tickets that must wait with **blocked by**.
4. Put the label [`ready-for-agent`](reference/signals.md#ready-for-agent) on each Ticket.

On Azure DevOps, Tickets are **child** work items, and waiting is a **Predecessor** link. Every step, on both, is in [The Go](the-go.md).

## Small job? Use a lone issue

An issue with no sub-issues is built as a Feature of one Ticket. Put the acceptance criteria in its body and give it the Go. No ready label needed. (GitHub only for now; see [A lone issue](the-go.md#a-lone-issue).)

## Optional lines

Put these on a line of their own in a body:

| Line                     | Where   | What it does                                        |
| ------------------------ | ------- | --------------------------------------------------- |
| `**Model:** opus`        | Ticket  | Build this Ticket on a stronger model               |
| `**Effort:** high`       | Ticket  | Have the agent think harder on this Ticket          |
| `**Takes:** 3`           | Ticket  | Build a hard Ticket 2 to 4 times and keep the best green Take; `**Takes:** opus, sonnet` builds one on each model ([the Ticket contract](../ticket-contract.md)) |
| `**Workflow:** bug`      | Feature | Add a Workflow's Steps to this build ([Workflows](workflows.md)) |

## Tips

- **Small Tickets build better.** If a Ticket needs "and" twice in its title, split it.
- **Write acceptance criteria you could check yourself.** "Works well" can't be checked. "The choice is still there after a reload" can.
- **Name how a missing tool is installed.** A Feature that needs a tool not in `node_modules`, such as Playwright, must say in its spec how it is installed (for example, `npm install --save-dev playwright` and `npx playwright install chromium`). The build runs only the commands `factory.json` allows, so a tool nobody installed is a failure, not a guess.
- **Keep work that depends on each other in one Feature.** A Ticket blocked by another Feature's Ticket waits until that Feature's pull request is merged. Put that link on the Ticket that needs the other work, not on the Feature: Nightjar reads only a Ticket's links, so a Feature blocked by another Feature builds at once.
- **In Claude Code**, the `/nightjar:feature` skill writes the file with you and runs [`nightjar create`](reference/cli.md#nightjar-create). Without the plugin, [`nightjar init`](reference/cli.md#nightjar-init) offers to copy it into `.claude/skills` ([The Nightjar skills](#the-nightjar-skills)).
- **Your agent already knows these rules.** [`nightjar init`](reference/cli.md#nightjar-init) adds a short Nightjar section to your `AGENTS.md` or `CLAUDE.md`, after asking, so an agent files work with [`nightjar create`](reference/cli.md#nightjar-create) and leaves the Go to you ([The agent file](init.md#the-agent-file)).

## More than one repo

A Feature can name the repo it builds in, and on Azure DevOps one run can build in many repos and one Sweep can make the same change in fifty. See [One Feature, many repos](many-repos.md).

## The Nightjar skills

This repo is a Claude Code plugin marketplace. Its `nightjar` plugin holds three skills:

- `/nightjar:feature` writes the Feature file from an idea agreed in the conversation and runs [`nightjar create`](reference/cli.md#nightjar-create); it needs no other skill. It recommends a Workflow from `factory.json`, or the default, and a model and effort for each Ticket that needs other than the repo's, and writes those lines on your OK.
- `/nightjar:setup` walks first use in Claude Code by driving [`nightjar init`](reference/cli.md#nightjar-init), `create`, `doctor` and [`--once`](reference/cli.md#nightjar-build), and never gives the Go itself.
- `/nightjar:diagnose 42` finds why Feature 42 is stuck: on the machine that builds it runs [`nightjar diagnose 42`](reference/cli.md#nightjar-diagnose) and reads the [Case file](diagnose.md) by its sections, and in a cloud session, which cannot reach that machine, it asks you to run [`nightjar diagnose 42 --out case-file.md`](reference/cli.md#nightjar-diagnose) and paste the file. It answers with the cause, the section that shows it, the fix, and the Signals to hand the Feature back with.

Install them from inside Claude Code:

```text
/plugin marketplace add nonameolsson/nightjar
/plugin install nightjar@nightjar
```

The plugin also starts [`nightjar mcp`](mcp.md) in the repo each session opens, so you can ask what Nightjar builds without `claude mcp add`. It runs as `npx --no-install nightjar mcp`; which installs it works with, and when it starts, are in [In Claude Code](install.md#in-claude-code). In a folder that is not a git checkout the server does not start, and Claude Code lists it as failed.

To load it from the installed package instead, without the marketplace: `claude --plugin-dir "$(npm root -g)/@nonameolsson/nightjar/plugin/nightjar"`. With Nightjar as a dev dependency, the package is at `node_modules/@nonameolsson/nightjar` instead.

Without the plugin, [`nightjar init --skills`](reference/cli.md#nightjar-init) copies the three skills into the repo's `.claude/skills`, as `nightjar-feature`, `nightjar-setup` and `nightjar-diagnose`. It asks nothing, writes no `factory.json`, and keeps a skill that is there already:

```bash
nightjar init --skills
```

A person at a terminal need not find that flag: when [`nightjar init`](reference/cli.md#nightjar-init) sets up a new repo, its tour asks once, before the first Feature, whether to copy the same three skills, and keeps a skill that is there already. Answer no and `.claude/skills` is left as it is. [`--yes`](reference/cli.md#nightjar-init), piped answers, [`--no-tour`](reference/cli.md#nightjar-init) and `--dry-run` do not ask and copy nothing, and neither does a run that keeps an existing `factory.json`; at a terminal, `--dry-run` says the tour would offer them.

More detail: [the Ticket contract](../ticket-contract.md).

Next: [Make Features from Sources](sources.md)
