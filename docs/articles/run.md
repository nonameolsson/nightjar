# Run it

Give a Feature the Go, start Nightjar, and review the draft pull request it opens.

## Steps

1. **Give the Go.** On the Feature (say `#42`, "Add a dark mode toggle"):
   - assign it to yourself;
   - add the label [`factory-go`](reference/signals.md#factory-go).

   On Azure DevOps Boards, or for a Feature you have not written yet, see [The Go](the-go.md).

2. **Start Nightjar** from anywhere inside the repo. Pick one:

   | Command             | What it does |
   | ------------------- | ------------ |
   | [`nightjar build 42`](reference/cli.md#nightjar-build) | Builds Feature 42 now. |
   | [`nightjar --once`](reference/cli.md#nightjar-build)   | Builds the oldest Feature in your Queue, then stops. |
   | [`nightjar --watch`](reference/cli.md#nightjar-build)  | Builds your Queue, oldest first, and looks again every 2 minutes. Leave it running overnight. |

   If you are not sure your machine is ready, run [`nightjar doctor`](reference/cli.md#nightjar-doctor) first. Every command and flag is in [CLI commands](reference/cli.md).

3. **Follow along**, if you like:

   ```bash
   nightjar ui
   ```

   This opens a page at <http://127.0.0.1:4545> with what is building, your Queue, what is **waiting on you**, and your Shelf. It works even when Nightjar is not running: see [`nightjar ui`](ui.md), or [open it on your phone](phone.md).

   ![Today in nightjar ui while a Feature builds](https://nonameolsson.github.io/nightjar/pictures/today.png)

   The Board shows each Feature in the column of where it stands:

   ![The Board in nightjar ui while a Feature builds](https://nonameolsson.github.io/nightjar/pictures/board.png)

   Click a Feature's title to see its spec and Tickets:

   ![The detail panel of a building Feature in nightjar ui, over the Board](https://nonameolsson.github.io/nightjar/pictures/drawer.png)

4. **Review the [draft pull request](pull-request.md)** when it opens. Read its **Your move** box first, then **Check these choices**, where the agent guessed.

## What Nightjar does

Nightjar builds each Ticket in a sandboxed Session, runs your check on it and commits it, then opens a draft pull request. [One build, start to finish](learn/one-build.md) walks through it.

- A test that also fails on your base branch, in a file the Feature did not change, costs it no round: see [A Base run](learn/trusting-the-check.md#a-base-run-was-it-red-before).
- A Ticket that waits on another Feature's Ticket waits for that Feature to merge: see [Troubleshooting](troubleshooting.md#a-feature-that-waits-on-another-feature).

## When the base has moved on

You need not update a Feature's branch yourself. Each run starts with a **Base merge**: when the branch is behind your base, Nightjar merges the base in before it builds. It is one merge commit, never a rebase, and the next check covers it.

If the merge would conflict, Nightjar undoes it and builds on the branch as it was. To have conflicts resolved for you, turn on the [Conflict fix](words.md) with [`conflicts.enabled`](reference/factory-json.md#conflictsenabled). After you merged the Feature's pull request, a clash is [handed back to you](the-go.md#a-go-on-a-feature-whose-pull-request-merged) instead.

The [Logbook](logbook.md) records each Base merge, merged or undone.

## Before it builds

Nightjar checks your machine first: Node, `factory.json`, your logins, `claude` and commit signing. It stops at the first check that fails, and says why.

To see every check at once, run [`nightjar doctor`](reference/cli.md#nightjar-doctor). It builds nothing, and says how to fix each `FAIL`.

The first line a run prints names the two accounts it uses: the one on your Tracker, and the Claude account its Sessions bill.

```text
nightjar: acme/widgets, GitHub: ann, Claude: ann@work.example (Acme)
```

On Azure DevOps, `Azure DevOps Boards` stands in place of `GitHub`. Two runs show no Claude account by name:

- **On a saved token**, Claude does not say whose it is, so the line reads `Claude: a saved token, account not known`. To pick an account by name, start the run with [`--profile NAME`](reference/cli.md#nightjar-build).
- **With [`--use-api-key`](reference/cli.md#nightjar-build)**, the line reads `billing ANTHROPIC_API_KEY`.

With a [Login pool](unattended.md#use-more-than-one-claude-login), the line names the first login that is signed in. Each time the work moves to another login, the terminal [names both and says why](unattended.md#when-a-login-reaches-its-limit). The run [pauses](learn/spending-and-waiting.md#a-pause-the-run-waits-and-loses-nothing) only when every login in the pool is paused, or on your Daily limit.

Your Claude email and organization stay on your machine. Nightjar never writes them to your Tracker, a pull request or the Logbook.

## One run at a time

A machine has one building run at a time, with as many Features at once as it has [Slots](learn/watching.md#a-slot-one-feature-at-a-time). To build another Feature, give it the Go, and the run picks it up. A second [`--once`](reference/cli.md#nightjar-build), [`--watch`](reference/cli.md#nightjar-build) or `build` is refused, and names the run that holds the lock.

Its checks take **Turns**, which are counted apart from its Slots: a Slot holds a whole build, and a Turn runs one check. Add Slots to build more at once, and lower your Turns if checks slow your machine ([Slots and Turns](settings.md#slots-and-turns)).

If that run is no longer going, remove `~/.nightjar/run.lock` and start again. [`nightjar doctor`](reference/cli.md#nightjar-doctor), [`nightjar ui`](reference/cli.md#nightjar-ui) and other commands that build nothing work beside a run.

## When Nightjar needs you

If Nightjar can't finish a Ticket, it hands it back with a Signal. One comment on the Feature names the Ticket, says why it stopped and lists what to do. A question about a Ticket is asked on that Ticket instead. See [Signals and the Go](learn/signals-and-the-go.md#needs-info-and-needs-a-person-nightjar-hands-it-back).

To hand it back: do what the comment says, or answer the question on the Ticket. Then, on the Ticket, swap its [`needs-info`](reference/signals.md#needs-info) (or [`ready-for-human`](reference/signals.md#ready-for-human)) for [`ready-for-agent`](reference/signals.md#ready-for-agent), then take [`needs-info`](reference/signals.md#needs-info) off the Feature and give it the Go. The next run picks up on the same branch and pull request.

In [`nightjar ui`](reference/cli.md#nightjar-ui), a Feature handed back with its draft open shows under **Pull request**, since that is where you act. **Your move** on Today still lists it, unless it was handed back for [a merge conflict that is gone](ui.md#when-a-merge-conflict-is-gone).

## Ask for changes

Comment on the draft pull request, then give the Feature the Go again. Nightjar answers your comments in one commit: see [Ask for changes](pull-request.md#ask-for-changes).

## Stop and restart a run

Press Ctrl-C once to stop the run. The running Session ends and its Ticket's work is thrown away. Press it again to quit at once. On macOS, Nightjar keeps the machine awake while it runs.

You need no restart to change your limits or pace: a running [`--watch`](reference/cli.md#nightjar-build) picks them up by itself. [When a change counts](settings.md#when-a-change-counts) says which settings need a restart.

To change one of those, or a flag such as [`--parallel N`](reference/cli.md#nightjar-build), stop the run and start it again. Nothing already built is lost:

- Built Tickets stay as commits on the Feature's branch.
- The Ticket being built starts again, and what it spent still counts toward your daily limit. Stop just after a commit to lose nothing.

Nightjar takes the Go off a Feature when it starts building it. Put the Go back on, with the Feature still assigned to you, before you start the run again. The next run builds only the Tickets left.

## When GitHub or the network drops

If GitHub or the network drops, Nightjar tries the build again on its own, 5 and then 15 minutes later: a [Retry](learn/spending-and-waiting.md#a-retry-the-build-tries-again-later).

If the third try fails too, the Feature gets [`needs-info`](reference/signals.md#needs-info) and shows in **Your move**. Give it the Go again once the connection is back. More: [Troubleshooting](troubleshooting.md#a-feature-stopped-because-github-or-the-network-was-unreachable).

## What things cost

Each Ticket may spend up to $15 and 60 minutes, and a day in one repo is capped at $60: see [What it may spend, and when it waits](learn/spending-and-waiting.md).

To change a Ticket's caps, set [`limits`](configure.md#limits-how-much-a-ticket-may-spend) in `factory.json`. To change your daily limit, set `dailyUsd` in [Your own settings](settings.md). Every limit is in [Limits](limits.md).

## See what happened

```bash
nightjar logbook 42
```

This prints Feature 42's [Logbook](learn/watching.md#the-logbook-what-nightjar-did): every Session and decision on it. [`nightjar ui`](reference/cli.md#nightjar-ui) shows the same at `/features/42`, with each Session's Transcript ([The Logbook](logbook.md)).

When a Feature is stuck, [`nightjar diagnose 42`](reference/cli.md#nightjar-diagnose) prints a Case file to paste into a conversation with Claude Code ([Diagnose a stuck Feature](diagnose.md)). What Nightjar keeps on disk is in [The `.factory/` folder](factory-folder.md).

## Next

- [The draft pull request](pull-request.md): read what it built, and ask for changes.
- [Run unattended](unattended.md): keep [`--watch`](reference/cli.md#nightjar-build) going overnight.
- [Proof](proof.md): show each Ticket's new tests fail without the change.
- [`nightjar ui`](ui.md): the page in full.
