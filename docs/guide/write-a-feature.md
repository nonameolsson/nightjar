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

2. See what it would make, without making anything:

   ```bash
   nightjar create --dry-run plans/dark-mode.md
   ```

3. Make it:

   ```bash
   nightjar create plans/dark-mode.md
   ```

   It makes the Feature (with no Signal) and each Ticket (with the ready Signal, linked to its blockers), and prints their numbers.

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
4. Put the label `ready-for-agent` on each Ticket.

On Azure DevOps, Tickets are **child** work items, and waiting is a **Predecessor** link.

## Small job? Use a lone issue

An issue with no sub-issues is built as a Feature of one Ticket. Put the acceptance criteria in its body and give it the Go. No ready label needed. (GitHub only for now.)

## Optional lines

Put these on a line of their own in a body:

| Line                     | Where   | What it does                                        |
| ------------------------ | ------- | --------------------------------------------------- |
| `**Model:** opus`        | Ticket  | Build this Ticket on a stronger model               |
| `**Effort:** high`       | Ticket  | Have the agent think harder on this Ticket          |
| `**Workflow:** bug`      | Feature | Add a Workflow's Steps to this build ([Workflows](workflows.md)) |

## Tips

- **Small Tickets build better.** If a Ticket needs "and" twice in its title, split it.
- **Write acceptance criteria you could check yourself.** "Works well" can't be checked. "The choice is still there after a reload" can.
- **Keep work that depends on each other in one Feature.** A Ticket blocked by another Feature's Ticket waits until that Feature's pull request is merged.
- **In Claude Code**, the `/nightjar:feature` skill writes the file with you and runs `nightjar create`. Without the plugin, `nightjar init` offers at a terminal to copy the skill into your repo's `.claude/skills` as `nightjar-feature`; say no and nothing is copied, and a copy you edited is kept.
- **Your agent already knows these rules.** When `nightjar init` writes a new `factory.json`, it also adds a short Nightjar section to your `AGENTS.md` (else your `CLAUDE.md`, else a new `AGENTS.md`). It tells an agent to file work with `nightjar create`, to give every Ticket an `Acceptance criteria` checklist, never to add the Signal labels by hand, and never to give the Go: that stays with you. At a terminal, `init` shows you the section and the file first and asks before it adds it; say no and your agent file stays as it is. `nightjar init --dry-run` shows what it would add and writes nothing. Your own text in the file is left as it is, and a file with a `Nightjar` heading of its own is left alone.

More detail: [the Ticket contract](../ticket-contract.md) and [README: Write a Feature](../../README.md#write-a-feature).

Next: [Run it](run.md)
