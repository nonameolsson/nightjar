# Write a Feature

Turn an idea into a Feature that Nightjar can build without asking you anything.

A good Feature is a short spec (what you want and why) and a few small Tickets (the pieces to build). Each Ticket has acceptance criteria: a checklist that says when it is done. [Features and Tickets](learn/features-and-tickets.md) says why this works.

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

   [A Feature at work](learn/features-and-tickets.md#a-feature-at-work) explains each part. [The Feature file](../ticket-contract.md#the-feature-file) has every rule.

2. See what it would make, without making anything:

   ```bash
   nightjar create --dry-run plans/dark-mode.md
   ```

   The first line shows the Feature and its [Workflow](learn/shape-the-build.md), such as `would make the Feature Dark mode, on the Workflow bug`. If the Workflow sets a model and effort, you see those too.

   Then each Ticket has a line with its own model, effort and Takes.

   If the file names a Workflow that `factory.json` does not have, Nightjar says so and makes nothing. It can only check this inside your repo.

3. Make it:

   ```bash
   nightjar create plans/dark-mode.md
   ```

   Nightjar makes the Feature and its Tickets, links the Tickets that wait on each other, and prints their numbers. Nothing builds yet: the Feature has no Go.

   This works on GitHub Issues, and on Azure DevOps Boards once you set [`tracker.ticketType`](reference/factory-json.md#trackertickettype). For another tracker, see [Custom Adapter modules](../custom-adapters.md).

4. Check it before you give the Go:

   ```bash
   nightjar doctor 42
   ```

   Use your Feature's number in place of `42`. Each Ticket prints `ok`, or what it lacks.

## By hand on the Tracker

You can also write it straight on GitHub:

1. Open an issue for the Feature, with the spec in its body.
2. Add each Ticket as a **sub-issue**, with acceptance criteria in its body.
3. Link Tickets that must wait with **blocked by**.
4. Put the label [`ready-for-agent`](reference/signals.md#ready-for-agent) on each Ticket.

On Azure DevOps, make each Ticket a **child** work item, and use a **Predecessor** link for one that must wait. [The Go](the-go.md) has every step for both.

## Small job? Use a lone issue

For a small job, write one issue with no sub-issues. Put the acceptance criteria in its body and give it the Go. You don't need the ready label.

Nightjar calls this a [Lone issue](learn/features-and-tickets.md#a-lone-issue-for-a-small-job). It works on GitHub only for now ([A lone issue](the-go.md#a-lone-issue)).

## Optional lines

Put any of these on its own line in the body of the Feature or Ticket. [Shape the build: Workflows](learn/shape-the-build.md) explains each one.

| Line                     | Where   | What it does                                        |
| ------------------------ | ------- | --------------------------------------------------- |
| `**Model:** opus`        | Ticket  | Build this Ticket on a stronger model ([Model and Effort](learn/shape-the-build.md#model-and-effort-where-a-sessions-model-comes-from)) |
| `**Effort:** high`       | Ticket  | Have the agent think harder on this Ticket ([Model and Effort](learn/shape-the-build.md#model-and-effort-where-a-sessions-model-comes-from)) |
| `**Takes:** 3`           | Ticket  | Build a hard Ticket three times and keep the best one that passes. `**Takes:** opus, sonnet` builds it once on each model ([Takes](learn/shape-the-build.md#takes-build-a-hard-ticket-more-than-once)) |
| `**Workflow:** bug`      | Feature | Build this Feature on a Workflow of `factory.json` ([A Workflow](learn/shape-the-build.md#a-workflow-your-own-work-picked-per-feature)) |

## Tips

- **Keep Tickets small.** If a Ticket needs "and" twice in its title, split it.
- **Write acceptance criteria you could check yourself.** [Features and Tickets](learn/features-and-tickets.md#acceptance-criteria) shows how.
- **Say how to install a missing tool.** If the Feature needs a tool your repo does not have yet, put its install commands in the spec, such as `npm install --save-dev playwright`. The build can only run commands that `factory.json` allows.
- **Keep work that depends on each other in one Feature.** If a Ticket must wait for another Feature's work, put the link on that Ticket, not on its Feature ([The Build order](learn/features-and-tickets.md#the-build-order)).
- **In Claude Code**, use the `/nightjar:feature` skill. It writes the file with you and runs [`nightjar create`](reference/cli.md#nightjar-create) ([The Nightjar skills](#the-nightjar-skills)).
- **Let your agent learn these rules.** [`nightjar init`](reference/cli.md#nightjar-init) offers to add a short Nightjar section to your `AGENTS.md` or `CLAUDE.md`. Your agent then files work the right way and leaves the Go to you ([The agent file](init.md#the-agent-file)).

## More than one repo

A Feature can name the repo to build in, and one piece of work can cover many repos. See [One Feature, many repos](many-repos.md).

## The Nightjar skills

The `nightjar` plugin for Claude Code has four skills:

- `/nightjar:feature` turns an idea from your conversation into a Feature file, then runs [`nightjar create`](reference/cli.md#nightjar-create). It suggests a Workflow, and a model and effort where a Ticket needs its own, and adds them when you say yes.
- `/nightjar:setup` takes you from install to your first build. You give the Go yourself.
- `/nightjar:diagnose 42` finds why Feature 42 is stuck. It tells you the cause, the fix, and which labels to set so that Nightjar takes the Feature again ([Diagnose](diagnose.md)).

  In a cloud session it can't reach the machine that builds, so it asks you to run a command there and paste the result.
- `/nightjar:today` lists what waits on you across your Features, then goes through it with you one item at a time. It can answer a question, go through a draft or give the Go again, and asks you before it posts anything or gives a Go.

Install them from inside Claude Code:

```text
/plugin marketplace add nonameolsson/nightjar
/plugin install nightjar@nightjar
```

The plugin also lets you ask Claude Code what Nightjar is building. It does this through [`nightjar mcp`](mcp.md), which it starts in each repo you open ([Which Nightjar the plugin runs](claude-code.md#which-nightjar-the-plugin-runs)). In a folder that is not a git checkout, Claude Code lists that server as failed. You can ignore that.

### Without the marketplace

You can load the plugin from your Nightjar install instead:

```bash
claude --plugin-dir "$(npm root -g)/@nonameolsson/nightjar/plugin/nightjar"
```

If Nightjar is a dev dependency of your repo, use `node_modules/@nonameolsson/nightjar/plugin/nightjar` as the folder.

### Without the plugin

Copy the four skills into your repo's `.claude/skills`:

```bash
nightjar init --skills
```

Their names there are `nightjar-feature`, `nightjar-setup`, `nightjar-diagnose` and `nightjar-today`. The command changes nothing else, and it keeps a skill that is already there. [`nightjar init`](reference/cli.md#nightjar-init) also offers to copy them when it sets up a new repo.

To update an older copy, run [`nightjar upgrade`](reference/cli.md#nightjar-upgrade) ([Upgrade Nightjar](upgrade.md)).

More detail: [the Ticket contract](../ticket-contract.md).

Next: [Make Features from Sources](sources.md)
