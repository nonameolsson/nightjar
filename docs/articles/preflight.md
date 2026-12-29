# Check a Feature before the Go: `nightjar preflight`

Find out whether Nightjar can build a Feature before you spend money on the build.

A **Preflight** is a quick check by an agent that only reads. It looks at the Feature's [Tickets](learn/features-and-tickets.md) and your repo, and says whether the build can work in [the sandbox](learn/one-build.md#the-sandbox-what-the-agent-can-reach). It finds problems such as:

- a library the Tickets need that is not in your lockfile
- a command that `allowedCommands` does not allow
- a decision the Tickets leave open

## Run it once

Write the Feature and its Tickets first. Then run the Preflight with the Feature's number:

```bash
nightjar preflight 42
```

You can do this before [the Go](learn/signals-and-the-go.md), and the Feature needs no assignee. The Preflight changes nothing on your Tracker.

## What it answers

| Answer | What it means | What to do |
| --- | --- | --- |
| **buildable** | The build has what it needs. | Give the Go. |
| **questions** | The Tickets leave something open. | Answer the numbered questions in the Tickets. Each comes with a suggested answer. |
| **out of reach** | The sandbox lacks something the build needs. | Read the reason. It says where the fix usually goes. |

In a script, read the exit code: 0 means buildable, and 1 means anything else. You also get 1 when the Preflight gives no answer, when `setup` fails, or when the day's limit is spent.

## Run it before every build

Set [`preflight.enabled`](reference/factory-json.md#preflightenabled) to `true` in [`factory.json`](configure.md#every-key). It is off by default, and a Workflow can't change it.

Each build then runs the Preflight after `setup`, before it builds the first Ticket. If a Ticket is already built, the build skips it.

- **buildable**: the build goes on to the Tickets.
- **questions**: Nightjar posts them as one comment on the Feature, each with a suggested answer. Reply there, then give the Go again.
- **out of reach**: the Feature comes back to you, with nothing built. [The Ticket contract](../ticket-contract.md#signals-through-a-build) says which label it gets.
- **No answer**: the build goes on, and the draft says why there was no answer.

## What it does

The Preflight starts like a build. It makes the same checks, opens the Feature's own copy of the repo (a worktree) and runs `setup` there. Then it starts one Session, a single run of the agent, in the sandbox. The Session can read and search files, but not change them or run commands.

- **What it costs.** By default it may spend $1 and 10 minutes. Change that with [`preflight.usd`](reference/factory-json.md#preflightusd) and [`preflight.minutes`](reference/factory-json.md#preflightminutes); the cost counts against your day's limit.
- **When the Session is cut off.** Nightjar tries again after a passing fault, such as a lost connection, while at least a quarter of the Preflight's limit is left.
- **When the build comes.** After the answer buildable, a build of the Feature on the same machine does not run the Preflight again.
- **What it refuses.** Run it on a Feature, not on one of its Tickets. It also refuses a Feature that is being built now.

## Before the Preflight

[`nightjar preflight`](reference/cli.md#nightjar-preflight) does not check that your Tickets are written in the right shape, the [Ticket contract](../ticket-contract.md). To check that, run [`nightjar doctor 42`](reference/cli.md#nightjar-doctor).

A build checks the shape first. If a Ticket fails there, the Feature comes back to you before the Preflight runs ([A Ticket whose body fails the contract](the-go.md#a-ticket-whose-body-fails-the-contract)).

Next: [Learn from failures](retro.md)
