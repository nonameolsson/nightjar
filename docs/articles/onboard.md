# Onboard a repo

Start Nightjar on a repo that already has issues, without any of them being built by accident.

Nightjar ignores every issue until a person promotes it. A Feature is built only when it is assigned to you and carries the Go; a Ticket only when it carries the ready Signal. Issues that were there before Nightjar, and issues an agent filed without knowing Nightjar, are never built by accident.

## Steps

1. Run `nightjar init`, then commit `factory.json` and a `.gitignore` that lists `.factory/` ([`nightjar init` in full](first-feature.md#nightjar-init-in-full)).
2. Run `nightjar doctor` and fix each `FAIL`.
3. Pick the few issues worth automating. Leave the rest alone.
4. Turn each pick into a Feature with Tickets that meet the [Ticket contract](../ticket-contract.md). An old issue rarely does: it has no acceptance criteria and no blocking links. Write it as a Feature file, link the old issue from the spec, and make it with `nightjar create --dry-run FILE`, then `nightjar create FILE` ([Write a Feature](write-a-feature.md)). The `/nightjar:feature` skill can start from the old issue's references: it reads each issue and its comments, writes `Replaces <reference>.` into the spec, and after `nightjar create` offers to comment on the old issue and close it as not planned. Close the old issue once the Feature carries its work.
5. Run `nightjar doctor FEATURE` before the Go. It prints each open Ticket as `ok` or with what it lacks (an `Acceptance criteria` checklist, a value on each `Model` and `Effort` line), changes nothing on the Tracker, and exits 1 when any Ticket fails. It also says what sits across the Tickets: an open blocker outside the Feature, a blocking loop, an open Ticket without the ready Signal, no open Ticket, a `**Workflow:**` line no Workflow answers to. Link the blockers and put the ready Signal on each Ticket yourself.
6. Assign the Feature to yourself and add the Go ([The Go](the-go.md)).

## Agents that do not know Nightjar

Never let an agent that does not know Nightjar add the Signal labels. If an agent files issues in this repo, have it write a Feature file and run `nightjar create` instead, or install the `nightjar` plugin for it to use `/nightjar:feature` ([The Nightjar skills](write-a-feature.md#the-nightjar-skills)).

Next: [Join a repo that uses Nightjar](joining.md), when someone else already set it up.
