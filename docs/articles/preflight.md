# Check a Feature before the Go: `nightjar preflight`

Sometimes you want an answer before you spend: can this Feature's [Tickets](learn/features-and-tickets.md) be built at all? A **Preflight** is one read-only Session that tells you, [before the Go](learn/signals-and-the-go.md), whether the build can work in [the sandbox](learn/one-build.md#the-sandbox-what-the-agent-can-reach).

Run it once you have written a Feature and its Tickets. It finds a library the Tickets need that is not in the lockfile, a command `allowedCommands` does not allow, or a decision the Tickets leave open.

```bash
nightjar preflight 42
```

It answers buildable, questions, or out of reach with the reason.

## What it does

It runs the same checks a build does, opens the worktree a build of the Feature would use, runs `setup` there, and then one Preflight Session: Read, Glob and Grep only, in the sandbox, on [`preflight.usd`](reference/factory-json.md#preflightusd) and [`preflight.minutes`](reference/factory-json.md#preflightminutes) ($1 and 10 by default) and the Preflight's `model` and `effort`. It runs whether or not [`preflight.enabled`](reference/factory-json.md#preflightenabled) is set. It changes no Signal, posts no comment and writes no Status note, so the Feature needs neither the Go nor an assignee. It refuses a Ticket (run it on its Feature) and a Feature a run is building now.

## What it answers

It prints the answer: buildable exits 0; questions (numbered) and out of reach (the reason, and where a fix usually goes) exit 1, as do a Preflight that gives no answer, a `setup` that fails, and a day whose limit is spent. A Preflight Session that ends on a Passing fault is tried again, within [`preflight.usd`](reference/factory-json.md#preflightusd) and [`preflight.minutes`](reference/factory-json.md#preflightminutes) (a retry starts with a quarter of its cap left, so the default $1 retries from $0.25). The Session is a ledger line like a build's, one per Try, so it counts against the day, and after buildable a build of the Feature on this machine does not run the Preflight again.

## Run it before every build

To have every build run it first, set [`preflight.enabled`](reference/factory-json.md#preflightenabled) in [`factory.json`](configure.md#every-key). A Workflow can't change it, and it is off by default.

The build then runs the Preflight after `setup` and before its first Ticket, only while no Ticket is built yet. Buildable goes on to the Tickets. A Preflight that gives no answer lets the build go on, and the draft says why. What each answer does to the Signals is in [the Ticket contract](../ticket-contract.md#signals-through-a-build).

## Before the Preflight

A build checks each Ticket against the [Ticket contract](../ticket-contract.md) before it runs the Preflight, and the check costs no Session. When every Ticket the run would start fails it, the build skips the Preflight and hands each Ticket back with the Cause Ticket to fix ([the Go](the-go.md#a-ticket-whose-body-fails-the-contract)). When at least one Ticket meets the contract, the Preflight runs as before. [`nightjar preflight`](reference/cli.md#nightjar-preflight) runs the Preflight alone and does not check the contract.

Next: [Learn from failures](retro.md)
