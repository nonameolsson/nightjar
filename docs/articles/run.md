# Run it

Give a Feature the Go, have Nightjar build it, and follow along.

## Steps

1. **Give the Go.** On the Feature (say `#42`, "Add a dark mode toggle"):
   - assign it to yourself;
   - add the label [`factory-go`](reference/signals.md#factory-go).

   Every rule of the Go, on GitHub and on Azure DevOps Boards, is in [The Go](the-go.md).

2. **Start Nightjar** from anywhere inside the repo. Pick one:

   | Command             | What it does |
   | ------------------- | ------------ |
   | [`nightjar build 42`](reference/cli.md#nightjar-build) | Builds Feature 42 now. |
   | [`nightjar --once`](reference/cli.md#nightjar-build)   | Builds the oldest Feature in your Queue, then stops. |
   | [`nightjar --watch`](reference/cli.md#nightjar-build)  | Builds your Queue, oldest first, and looks again every 2 minutes. Leave it running overnight. |

   Not sure your machine is ready? Run [`nightjar doctor`](reference/cli.md#nightjar-doctor) first. Every command and flag is in [CLI commands](reference/cli.md).

3. **Follow along**, if you like:

   ```bash
   nightjar ui
   ```

   This opens a page at <http://127.0.0.1:4545> with what is building, your Queue, what is **waiting on you**, and your Shelf. It works even when Nightjar is not running. See [`nightjar ui`](ui.md), or [open it on your phone](phone.md).

   ![Today in nightjar ui while a Feature builds](https://nonameolsson.github.io/nightjar/pictures/today.png)

   The Board shows each Feature in the column of where it stands:

   ![The Board in nightjar ui while a Feature builds](https://nonameolsson.github.io/nightjar/pictures/board.png)

   Click a Feature's title to see its spec and Tickets:

   ![The detail panel of a building Feature in nightjar ui, over the Board](https://nonameolsson.github.io/nightjar/pictures/drawer.png)

4. **Review the draft pull request** when it opens. Read its **Assumptions** first: that is where the agent guessed. What else is in it: [The draft pull request](pull-request.md).

## What Nightjar does

For each Ticket, in Build order, Nightjar:

1. starts a Claude Code Session in a sandbox with no network;
2. runs your check, and gives the agent up to 3 rounds to fix it if it fails;
3. commits the Ticket.

Then it reviews the whole change, fixes what the Review found, pushes the branch and opens a **draft** pull request. A **Status note** comment on the Feature says where it stands throughout.

Before the first Ticket, a run merges your base branch into the Feature's branch when the branch is behind it: see [When the base has moved on](#when-the-base-has-moved-on).

A test that fails outside the Feature's files may be your base branch's fault, not the Feature's. Nightjar checks that and costs the Feature no round for it: see [When the check is red](red-check.md).

A Ticket that waits on a Ticket of another Feature waits for that Feature to merge. See [A Feature that waits on another Feature](troubleshooting.md#a-feature-that-waits-on-another-feature).

## When the base has moved on

A Feature keeps one branch across runs, and your base branch moves while it waits. Each run ([`--watch`](reference/cli.md#nightjar-build), [`--once`](reference/cli.md#nightjar-build) or [`nightjar build`](reference/cli.md#nightjar-build)) starts with a **Base merge**: after it opens the Feature's worktree, and before setup, Nightjar merges the base into the branch when the branch is behind it. Every Ticket is then built, checked and reviewed on the code the base has now, so a fix on the base reaches the branch before a fix round pays for the failure it had.

A clean merge is one commit, `Merge origin/main into the branch`, with a `Factory-Base` trailer that names the base commit. It goes out with the run's next push. No check runs for the merge alone: the run's next check covers it. Setup runs again when the merge changed a file it installs from, such as a lock file, `.nvmrc` or `mise.toml`.

- **A merge that would conflict is undone.** The branch stays exactly as it was, and the run builds on it. Resolving the conflict is the [Conflict fix](words.md)'s, where you turned it on ([`conflicts.enabled`](reference/factory-json.md#conflictsenabled)). One exception: a Go on a Feature whose pull request merged, and whose branch cannot take that merge in, is handed back before any Session instead. See [A Go on a Feature whose pull request merged](the-go.md#a-go-on-a-feature-whose-pull-request-merged).
- **A branch that already holds the base gets no commit.** A branch with no commit of its own moves to the base with none.
- **It runs with or without a draft**, and whether or not you engaged with it. No `factory.json` key turns it off, and it is never a rebase.
- **It does not run** in a worktree that keeps a Session the usage limit cut off, or in a Feedback round, Pull-check fix or Conflict fix that no Go started.

The Logbook records each Base merge, merged or undone, and [`nightjar ui`](reference/cli.md#nightjar-ui) shows it under the part where the build starts. The draft's body does not mention it.

## Before it builds

Nightjar first checks your machine: Node, `factory.json`, the Tracker and Code host logins, that `claude` is installed and signed in, and commit signing. A build stops at the first check that fails, with exit code 2 and a line that says why.

[`nightjar doctor`](reference/cli.md#nightjar-doctor) runs every check and lists each as `ok`, `FAIL` (with how to fix it), `warn` or `skip`. It builds nothing, so run it any time something is wrong. It refuses a repo with no check command. Where your agent file holds the Nightjar section, it also says whether an older release wrote it and whether it was edited since ([Update the section](init.md#update-the-section)).

## One run at a time

You can have one building run on a machine at a time, so your daily limit holds across them. A second [`--once`](reference/cli.md#nightjar-build), [`--watch`](reference/cli.md#nightjar-build) or `build` is refused with exit code 2, naming the run that holds `~/.nightjar/run.lock`. To build another Feature, give it the Go and the live run picks it up.

A lock left by a run that died, or from before the machine last started, is taken over. If the named run is still not going, remove `~/.nightjar/run.lock` and start again. `doctor`, `ui` and the other commands that build nothing run beside a live run.

## When Nightjar needs you

If Nightjar can't finish a Ticket, it comments on the Tracker with a **Next step** and adds one of two Signals:

- **[`needs-info`](reference/signals.md#needs-info)**: it has a question, or the check stayed red.
- **[`ready-for-human`](reference/signals.md#ready-for-human)**: a person must decide or finish this.

To hand it back:

1. Answer in a comment on the Ticket.
2. Take [`needs-info`](reference/signals.md#needs-info) (or [`ready-for-human`](reference/signals.md#ready-for-human)) off.
3. Put [`ready-for-agent`](reference/signals.md#ready-for-agent) back on the Ticket.
4. Give the Feature the Go again.

The next run picks up on the same branch and pull request. Only comments from [trusted](configure.md#every-key) people reach the agent.

In [`nightjar ui`](reference/cli.md#nightjar-ui), a Feature handed back with its draft open shows under **Pull request**, since that is where you act. **Your move** on Today still lists it.

## Ask for changes

Comment on the draft pull request, then give the Feature the Go again. Nightjar answers in one commit and replies to each comment. Under [`--watch`](reference/cli.md#nightjar-build), a **Request changes** review starts this on its own. The rules: [Ask for changes](pull-request.md#ask-for-changes).

## Stop and restart a run

Press Ctrl-C once to stop the run. The running Session ends and its Ticket's work is thrown away. Press it again to quit at once. On macOS, Nightjar keeps the machine awake while it runs.

To change a run's setup, such as [`--parallel N`](reference/cli.md#nightjar-build), stop it and start it again. Nothing already built is lost:

- Built Tickets stay as commits on the Feature's branch.
- The Ticket being built starts again, so its Session counts toward your daily limit twice. Stop just after a commit to lose nothing.
- No draft opens, and the Status note says the run was stopped.

Nightjar takes the Go off a Feature when it starts building it. Put the Go back on, with the Feature still assigned to you, before you start the run again. The next run builds only the Tickets left.

## When GitHub or the network drops

If a build stops because GitHub or the network could not be reached, Nightjar tries again on its own, 5 and then 15 minutes later. The Status note says **Paused** until then. In [`nightjar ui`](reference/cli.md#nightjar-ui), **Building** shows the fault and a countdown to the next try.

If the third try fails too, the Feature gets [`needs-info`](reference/signals.md#needs-info) and shows in **Your move**. Give it the Go again once the connection is back. More: [Troubleshooting](troubleshooting.md#a-feature-stopped-because-github-or-the-network-was-unreachable).

## What things cost

Each Ticket may spend up to $15 and 60 minutes, unless `factory.json` sets [`limits`](configure.md#limits-how-much-a-ticket-may-spend). A day in one repo is capped at $60, the **daily limit**. When it is reached, Nightjar pauses and carries on when there is room again. Change it in [Your own settings](settings.md); every limit is in [Limits](limits.md).

## See what happened

```bash
nightjar logbook 42
```

This prints every Session and decision on Feature 42. [`nightjar ui`](reference/cli.md#nightjar-ui) shows the same at `/features/42`, with each Session's Transcript ([The Logbook](logbook.md)).

When a Feature is stuck, [`nightjar diagnose 42`](reference/cli.md#nightjar-diagnose) prints a Case file to paste into a conversation with Claude Code ([Diagnose a stuck Feature](diagnose.md)). What Nightjar keeps on disk is in [The `.factory/` folder](factory-folder.md).

## Next

- [Run unattended](unattended.md): keep [`--watch`](reference/cli.md#nightjar-build) going overnight.
- [Proof](proof.md): show each Ticket's new tests fail without the change.
- [`nightjar ui`](ui.md): the page in full.
