# Write a Feature

Turn an idea into a Feature that Nightjar can build without asking you anything.

A good Feature is a short spec and a few small Tickets, each with acceptance criteria: [Features and Tickets](learn/features-and-tickets.md) says why.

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

   What each part of the file is for is in [A Feature at work](learn/features-and-tickets.md#a-feature-at-work), and every rule of its shape in [The Feature file](../ticket-contract.md#the-feature-file).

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

A small job can be one issue with no sub-issues, built as a Feature of one Ticket: a [Lone issue](learn/features-and-tickets.md#a-lone-issue-for-a-small-job).

Put the acceptance criteria in its body and give it the Go. No ready label needed. (GitHub only for now; see [A lone issue](the-go.md#a-lone-issue).)

## Optional lines

Put these on a line of their own in a body. What each one does, and why, is in [Shape the build: Workflows](learn/shape-the-build.md).

| Line                     | Where   | What it does                                        |
| ------------------------ | ------- | --------------------------------------------------- |
| `**Model:** opus`        | Ticket  | Build this Ticket on a stronger model ([Model and Effort](learn/shape-the-build.md#model-and-effort-where-a-sessions-model-comes-from)) |
| `**Effort:** high`       | Ticket  | Have the agent think harder on this Ticket ([Model and Effort](learn/shape-the-build.md#model-and-effort-where-a-sessions-model-comes-from)) |
| `**Takes:** 3`           | Ticket  | Build a hard Ticket more than once and keep the best green Take; `**Takes:** opus, sonnet` builds one on each model ([Takes](learn/shape-the-build.md#takes-build-a-hard-ticket-more-than-once)) |
| `**Workflow:** bug`      | Feature | Build this Feature on a Workflow of `factory.json` ([A Workflow](learn/shape-the-build.md#a-workflow-your-own-work-picked-per-feature)) |

## Tips

Why small Tickets and checkable criteria build better is in [Features and Tickets](learn/features-and-tickets.md).

- **Keep Tickets small.** If a Ticket needs "and" twice in its title, split it.
- **Write acceptance criteria you could check yourself.** How, with an example, is in [Features and Tickets](learn/features-and-tickets.md#acceptance-criteria).
- **Name how a missing tool is installed.** A Feature that needs a tool not in `node_modules`, such as Playwright, must say in its spec how it is installed (for example, `npm install --save-dev playwright` and `npx playwright install chromium`). The build runs only the commands `factory.json` allows, so a tool nobody installed is a failure, not a guess.
- **Keep work that depends on each other in one Feature.** Put a link to another Feature's work on the Ticket that needs it, not on the Feature ([The Build order](learn/features-and-tickets.md#the-build-order)).
- **In Claude Code**, the `/nightjar:feature` skill writes the file with you and runs [`nightjar create`](reference/cli.md#nightjar-create). Without the plugin, [`nightjar init`](reference/cli.md#nightjar-init) offers to copy it into `.claude/skills` ([The Nightjar skills](#the-nightjar-skills)).
- **Your agent already knows these rules.** [`nightjar init`](reference/cli.md#nightjar-init) adds a short Nightjar section to your `AGENTS.md` or `CLAUDE.md`, after asking, so an agent files work with [`nightjar create`](reference/cli.md#nightjar-create) and leaves the Go to you ([The agent file](init.md#the-agent-file)).

## More than one repo

A Feature can name the repo it builds in, and on Azure DevOps one run can build in many repos and one Sweep can make the same change in fifty. See [One Feature, many repos](many-repos.md).

## The Nightjar skills

This repo is a Claude Code plugin marketplace. Its `nightjar` plugin holds four skills:

- `/nightjar:feature` writes the Feature file from an idea agreed in the conversation and runs [`nightjar create`](reference/cli.md#nightjar-create); it needs no other skill. It recommends a Workflow from `factory.json`, or the default, and a model and effort for each Ticket that needs other than the repo's, and writes those lines on your OK.
- `/nightjar:setup` walks first use in Claude Code by driving [`nightjar init`](reference/cli.md#nightjar-init), `create`, `doctor` and [`--once`](reference/cli.md#nightjar-build), and never gives the Go itself.
- `/nightjar:diagnose 42` finds why Feature 42 is stuck: on the machine that builds it runs [`nightjar diagnose 42`](reference/cli.md#nightjar-diagnose) and reads the [Case file](diagnose.md) by its sections, and in a cloud session, which cannot reach that machine, it asks you to run [`nightjar diagnose 42 --out case-file.md`](reference/cli.md#nightjar-diagnose) and paste the file. It answers with the cause, the section that shows it, the fix, and the Signals to hand the Feature back with.
- `/nightjar:today` lists what waits on you across your Features, then settles it with you one item at a time: it answers a question, goes through a draft, or gives the Go again. It posts nothing and gives no Go without your yes to that item.

Install them from inside Claude Code:

```text
/plugin marketplace add nonameolsson/nightjar
/plugin install nightjar@nightjar
```

The plugin also starts [`nightjar mcp`](mcp.md) in the repo each session opens, so you can ask what Nightjar builds without `claude mcp add`. It runs as `npx --no-install nightjar mcp`; which install that is, is in [Which Nightjar the plugin runs](claude-code.md#which-nightjar-the-plugin-runs). In a folder that is not a git checkout the server does not start, and Claude Code lists it as failed.

To load it from the installed package instead, without the marketplace: `claude --plugin-dir "$(npm root -g)/@nonameolsson/nightjar/plugin/nightjar"`. With Nightjar as a dev dependency, the package is at `node_modules/@nonameolsson/nightjar` instead.

Without the plugin, [`nightjar init --skills`](reference/cli.md#nightjar-init) copies the four skills into the repo's `.claude/skills`, as `nightjar-feature`, `nightjar-setup`, `nightjar-diagnose` and `nightjar-today`. It asks nothing, writes no `factory.json`, and keeps a skill that is there already:

```bash
nightjar init --skills
```

To bring an older copy up to date, run [`nightjar upgrade`](reference/cli.md#nightjar-upgrade) ([Upgrade Nightjar](upgrade.md)).

A person at a terminal need not find that flag: when [`nightjar init`](reference/cli.md#nightjar-init) sets up a new repo, its tour asks once, before the first Feature, whether to copy the same three skills, and keeps a skill that is there already. Answer no and `.claude/skills` is left as it is. [`--yes`](reference/cli.md#nightjar-init), piped answers, [`--no-tour`](reference/cli.md#nightjar-init) and `--dry-run` do not ask and copy nothing, and neither does a run that keeps an existing `factory.json`; at a terminal, `--dry-run` says the tour would offer them.

More detail: [the Ticket contract](../ticket-contract.md).

Next: [Make Features from Sources](sources.md)
