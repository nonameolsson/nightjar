# Onboard a repo

Start Nightjar on a repo that already has issues, without building any of them by accident.

Nightjar ignores every issue until a person gives it [the Go](learn/signals-and-the-go.md), the label that starts a build. So your old issues are safe, and so are issues that an agent files.

## Steps

1. Run [`nightjar init`](reference/cli.md#nightjar-init). Then commit `factory.json` and a `.gitignore` that lists `.factory/` ([`nightjar init` in full](init.md)).
2. Run [`nightjar doctor`](reference/cli.md#nightjar-doctor) and fix each `FAIL`.
3. Pick the few issues worth automating. Leave the rest alone.
4. [Turn each one into a Feature](#turn-an-old-issue-into-a-feature).
5. [Check the Feature](#check-the-feature).
6. Assign the Feature to yourself and give it the Go ([The Go](the-go.md)).

## Turn an old issue into a Feature

An old issue rarely has what a build needs: acceptance criteria, and links between Tickets that wait on each other. So write a new Feature from it.

1. Write a Feature file, and link the old issue in its spec ([Write a Feature](write-a-feature.md)).
2. See what Nightjar would make, with [`nightjar create --dry-run FILE`](reference/cli.md#nightjar-create).
3. Make it, with [`nightjar create FILE`](reference/cli.md#nightjar-create).
4. Close the old issue. The Feature carries its work now.

**In Claude Code**, the `/nightjar:feature` skill can do this with you. Give it the old issue's number. It reads the issue and its comments, writes the Feature, and offers to close the old issue with a comment ([The Nightjar skills](write-a-feature.md#the-nightjar-skills)).

## Check the Feature

Run `doctor` with the Feature's number before you give the Go. It changes nothing on your Tracker.

```bash
nightjar doctor 42
```

Each open Ticket prints `ok`, or what it lacks. `doctor` also finds problems between Tickets:

| `doctor` finds | Do this |
| --- | --- |
| A Ticket without acceptance criteria | Add an `Acceptance criteria` checklist to its body. |
| An empty `Model` or `Effort` line | Give the line a value, or remove it. |
| A Ticket without the ready label | Add [`ready-for-agent`](reference/signals.md#ready-for-agent) to the Ticket. |
| No open Ticket | Add a Ticket, or open one again. |
| A Ticket that waits on an open Ticket of another Feature | Finish that one first, or remove the link. |
| Tickets that wait on each other in a loop | Remove one of the links. |
| A `**Workflow:**` line with a name that `factory.json` does not have | Correct the name, or remove the line. |

In a script, read the exit code: it is 1 when any Ticket fails.

## Agents that do not know Nightjar

Never let an agent that does not know Nightjar add Nightjar's labels: a label can start a build.

If an agent files issues in this repo, do one of these:

- Have it write a Feature file and run [`nightjar create`](reference/cli.md#nightjar-create).
- Install the `nightjar` plugin for it, so it can use `/nightjar:feature` ([The Nightjar skills](write-a-feature.md#the-nightjar-skills)).

Next: [Join a repo that uses Nightjar](joining.md), when someone else already set it up.
