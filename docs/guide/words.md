# Words you'll meet

Nightjar uses a few words in an exact sense. You will see them in the terminal, on your Tracker and in `nightjar ui`, so here they are in plain language. The full list is in [GLOSSARY.md](../../GLOSSARY.md).

## The work

- **Feature**: one piece of work you want built, written as an issue (or an Azure DevOps work item) with a spec. It becomes one branch and one draft pull request.
- **Ticket**: one small step of a Feature, written as a sub-issue (a child work item on Azure DevOps). Nightjar builds each Ticket as one commit.
- **Lone issue**: an issue with no sub-issues. Nightjar builds it as a Feature of one Ticket. Handy for small jobs.
- **Build order**: the order Nightjar builds a Feature's Tickets in. Tickets that block others come first.

## Where things are

- **Tracker**: where your Features and Tickets live: GitHub Issues or Azure DevOps Boards.
- **Code host**: where the branch is pushed and the draft pull request opens: GitHub or Azure Repos. It can differ from the Tracker.
- **Coding agent**: the program that writes the code. Today that is Claude Code.
- **Session**: one run of the Coding agent on one piece of work, such as one Ticket.
- **Check**: your repo's own command, such as `make check` or `npm test`, that says whether the work is good. Nightjar runs it after every Ticket.

## Steering: Signals

A **Signal** is a mark on a Feature or Ticket. On GitHub it is a label; on Azure DevOps, a tag. You and Nightjar steer a build with them.

| Signal        | Default name      | Who puts it on | What it means                                  |
| ------------- | ----------------- | -------------- | ---------------------------------------------- |
| **Go**        | `factory-go`      | You            | "Build this Feature." Goes on the Feature.      |
| ready         | `ready-for-agent` | You, or `nightjar create` | "This Ticket may be built."         |
| working       | `agent-working`   | Nightjar       | "Building this right now."                     |
| needs info    | `needs-info`      | Nightjar       | "I have a question. Answer it, then give the Go again." |
| needs a person | `ready-for-human` | Nightjar      | "A person must decide or finish this."         |

Nightjar builds a Feature only when it is **assigned to you** and carries the **Go**. Nothing else starts a build.

## While it runs

- **Queue**: your Features with the Go, waiting to be built, oldest first.
- **Shelf**: your Features with no Signal yet: work you could give the Go.
- **Slot**: one place in a run for one Feature. A run has one Slot unless you ask for more.
- **Status note**: the one comment Nightjar keeps on a Feature and updates as it goes: what it is doing and what you should do next.
- **Logbook**: everything Nightjar did on a Feature, kept on your machine.
- **Daily limit**: how much Nightjar may spend in a day in one repo. $60 unless you set another.
- **Pause**: Nightjar waiting, because it hit the daily limit or your Claude plan's limit. It picks up again on its own.
- **Retry**: a build that stopped because GitHub or the network could not be reached. Nightjar puts the Go back on and tries again on its own, 5 and then 15 minutes later, and tells you on the Feature. After the third such stop in a row it hands the Feature to you with needs info.

## Extras

- **Workflow**: extra Steps a repo adds to a build, chosen per Feature. See [Workflows](workflows.md).
- **Step**: one instruction in a Workflow, given to the Coding agent after each Ticket or after all of them.
- **Source**: something that makes Features with nobody writing them, such as an alert or a schedule. See [Going further](going-further.md).

Next: [Install](install.md)
