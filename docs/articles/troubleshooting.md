# Troubleshooting

Something stopped, or nothing started. Start here.

## First: run `doctor`

```bash
nightjar doctor
```

It checks your machine, your sign-ins and `factory.json`, and lists the Features it would build, and under `Not building` each item that carries the Go and that a run will not build, without building anything. Every line is `ok`, `FAIL` (with how to fix it), `warn` or `skip`. Fix the `FAIL` lines from the top. A `warn` line stops nothing: it tells you about a setting you may want to change.

One `warn` is about secrets, which Nightjar leaves to the Code host's push protection ([A secret the Code host refuses](pull-request.md#a-secret-the-code-host-refuses)). `doctor` warns `push protection: push protection is off on <repo>` when a GitHub repo has it off; turn on "Push protection" under Secret Protection in the repo's Settings, Advanced Security. It says nothing when the setting is on, and nothing when it cannot tell: on Azure Repos, or on GitHub with a token that may not read the repo's security settings.

To check one Feature's Tickets:

```bash
nightjar doctor 42
```

## Nightjar won't start

| You see                                     | Do this                                                                 |
| ------------------------------------------- | ----------------------------------------------------------------------- |
| It refuses because `ANTHROPIC_API_KEY` is set | Unset it, or pass `--use-api-key` to pay through the API on purpose. |
| `sandbox` fails (Linux, WSL2)               | Install `bubblewrap` and `socat`.                                       |
| It says Windows is not supported            | Use WSL2. Native Windows and WSL1 can't run Claude Code's sandbox.      |
| It stops because git can't sign             | Unlock your signing key (for example, start your GPG or SSH agent).     |
| A field in `factory.json` is wrong          | The message names it. Fix it and run `doctor` again.                    |
| It says `no connection to api.github.com, trying again` | Nothing yet: the machine can't reach GitHub for now. Nightjar tries again for about 2 minutes, then stops. Check the connection and start it again. |

## The Nightjar section in your agent file is out of date

`doctor` warns on its `agent file` line, but `init` will not update the section. `init` rewrites only a section it can tell you never edited, so it leaves these for you:

- you edited the section;
- its begin marker has no release and hash, as an early release wrote it;
- its end marker, `<!-- nightjar:end -->`, is gone.

Run [`nightjar init --dry-run`](reference/cli.md#nightjar-init) to print the current section. Replace the old one with it, both marker lines included. Later releases can then update it for you, as long as you don't edit it.

## A Feature isn't being built

Run [`nightjar doctor`](reference/cli.md#nightjar-doctor) first. Under `Not building` it names each open item that carries the Go and that a run will not build, with the reason and the fix. [`nightjar ui`](reference/cli.md#nightjar-ui) shows the same items under Not building in Today's Your move, each linked to its item on the Tracker.

```text
would move the Go from Ticket #41 to its Feature, #40
Not building
  #6 Dashboards: carries the Go but is assigned to @bob; a run of theirs builds it
  #30 Audit trail: carries the Go but is assigned to nobody; assign it to yourself
  #42 Saved filters: would be handed back: #43: It does not carry the ready Signal, so a build skips it; give it the Signal or close it.
  #52 Reports: the Go is on Ticket #52; put it on its Feature, #50 (a run does not move it: @eve, who gave the Go, is not trusted)
```

| `doctor` says | Do this |
| --- | --- |
| `carries the Go but is assigned to nobody` | Assign the Feature to yourself. |
| `carries the Go but is assigned to @someone` | Nothing: a run of theirs builds it. To build it here, assign it to yourself. |
| `would move the Go from Ticket #41 to its Feature, #40` | Nothing: a run does it, and builds the Feature if it is yours ([A Go on a Ticket](the-go.md#a-go-on-a-ticket)). The line stands above the list, and Today leaves it out. |
| `the Go is on Ticket #52 ... a run does not move it` | Take the Go off the Ticket and put it on its Feature yourself. The reason says why a run will not: the person who gave it is not trusted, or the Tracker cannot say who they are. When the reason is `could not read who gave the Go, or its Feature`, the Tracker refused the read, and the run asks again on its next look. |
| `reopen its Feature, #40, or take the Go off` | The Ticket's Feature is closed, so no run builds it. Reopen it when the Ticket still has to be built, else take the Go off. |
| `take it off and give it to a Feature` | The item has no Feature this run reaches. It has no parent, as a Bug on its own on Azure DevOps Boards, or its parent is an Epic or an issue in a repo the run does not read. Take the Go off, and give it to the Feature you mean. |
| `is a Sweep` | Take the Go off. A [Sweep](many-repos.md#one-change-for-many-repos-a-sweep) is never built: run [`nightjar sweep`](reference/cli.md#nightjar-sweep) to make its Features, and give those the Go. |
| `would be handed back` | Fix each fault it names. A run would take the Feature and hand it back at once: a Ticket fails the [Ticket contract](../ticket-contract.md), or every open Ticket [waits on another Feature](#a-feature-that-waits-on-another-feature). |
| `would be skipped` | Read the reason: it names the repo the Feature's `**Repo:**` line points at, or the line it lacks. |

`doctor` can only list items it can ask the Tracker for. A Tracker module without the `carryingGo` read ([Another Tracker or Code host](another-tracker.md)) gets one line saying it cannot list the items that carry the Go and are not assigned to you. Today says the same. When the page could not read the list, Today says why. A module without the `goGivenBy` read cannot say who gave a Go on a Ticket, so a run moves none of them.

On GitHub, the list covers the Home repo. With [`tracker.reach`](reference/factory-json.md#trackerreach) set to `"owner"`, it covers every repo of the owner that your `gh` login can see. An item in a repo it cannot see is not named.

For a Feature that builds in another repo, neither `doctor` nor Today checks the `**Workflow:**` line, as that repo's own `factory.json` names its Workflows. A run does, and hands the Feature back when the name is wrong.

If the Feature is not on that list, check, on the Tracker:

- Is the Feature **assigned to you**?
- Does the **Feature** carry the Go, [`factory-go`](reference/signals.md#factory-go)? A Go that a trusted person put on a Ticket moves to its Feature by itself ([A Go on a Ticket](the-go.md#a-go-on-a-ticket)); one from anyone else stays on the Ticket.
- Does each Ticket carry [`ready-for-agent`](reference/signals.md#ready-for-agent)?
- Is a Ticket blocked by something outside the Feature that is still open? It waits until that is closed. [`nightjar doctor 42`](reference/cli.md#nightjar-doctor) names the Feature it waits on, that Feature's pull request, where it stands, and what to do next. See [A Feature that waits on another Feature](#a-feature-that-waits-on-another-feature).
- Does its `**Repo:**` line name another repo? Only a run in that repo, or one that builds in many, builds it ([One Feature, many repos](many-repos.md)). On Azure Repos, while a run holds a Feature for another repo, it skips Features with no line.
- Did you stop a run earlier? Nightjar takes the Go off when it starts a Feature: put it back.

[`nightjar doctor`](reference/cli.md#nightjar-doctor) lists what it would build, and [`nightjar doctor 42`](reference/cli.md#nightjar-doctor) says what a Feature's Tickets lack.

## A Feature came back before anything was built

The Feature has [`needs-info`](reference/signals.md#needs-info) and the Cause **Ticket to fix**. It failed the Ticket contract when the run took it: see [A Ticket whose body fails the contract](the-go.md#a-ticket-whose-body-fails-the-contract).

1. Fix each fault that Nightjar's comment lists.
2. Take [`needs-info`](reference/signals.md#needs-info) off the Feature and give it the Go.

To find the faults before you give the Go, run [`nightjar doctor 42`](reference/cli.md#nightjar-doctor).

## A Feature that waits on another Feature

A Ticket blocked by an open Ticket of another Feature waits for that Feature, its **Blocking Feature**, to merge its pull request, which closes the Ticket. A Ticket blocked by a Feature itself waits for that Feature to close.

- **Every open Ticket waits.** Nightjar hands the Feature back with [`needs-info`](reference/signals.md#needs-info) as soon as it takes it, before it makes a worktree, runs setup or the Preflight, or starts a Session, so it spends nothing. Its comment and Status note open with the cause, such as "Waits on Feature #471, which has no Go and no pull request yet.", and name every Blocking Feature when there are several. It does not keep the Go and does not take the Feature again by itself: give it the Go once the Blocking Feature merged.
- **Only a later Ticket waits.** Nightjar builds every Ticket before it, and its Status note says from the start where the build stops: "The build stops at #511, which waits on Feature #471, …". The draft pull request holds what was built.

Each waiting Ticket's line, in the comment, the Status note and the draft pull request's Waiting section, names the blocking Ticket, its Blocking Feature, that Feature's pull request (linked) or "no pull request yet", where it stands, and the Next step that fits:

| Where the Blocking Feature stands | Next step |
| --- | --- |
| no Go yet | give it the Go |
| queued | wait for it, then give the Go again |
| draft open | merge its pull request, then give the Go again |
| waits on a person | see to it |
| merged, but the blocking Ticket still open | close that Ticket, then give the Go again |
| the blocking Ticket has no Feature | close that Ticket, then give the Go again |

Only the first level is read: what the Blocking Feature itself waits on, open it to see. A Tracker module without `featureOf` ([Another Tracker or Code host](another-tracker.md)) gets the same early hand-back, and its lines name only the blocking Ticket.

## A Ticket came back with `needs-info`

Read Nightjar's comment on it: it ends with a **Next step**. Common reasons:

- **The agent had a question.** Answer it in a comment.
- **The check stayed red.** Read the pull request: it shows the failing tests.

Then take [`needs-info`](reference/signals.md#needs-info) off, put [`ready-for-agent`](reference/signals.md#ready-for-agent) back on the Ticket, and give the Feature the Go again.

## A Feature stopped because GitHub or the network was unreachable

Nothing in the Feature is wrong, and you need not do anything yet: Nightjar tries it again by itself. A build that stops on a **passing fault** (the network, a service that is overloaded or unreachable) gets a [Retry](learn/spending-and-waiting.md#a-retry-the-build-tries-again-later): the Go back, a Status note that says **Paused** until its next try, and a comment that names the fault and the time. It takes the Feature again on its own, 5 and then 15 minutes later, three tries in all.

In [`nightjar ui`](reference/cli.md#nightjar-ui), the Feature is not in **Your move**. **Building** lists it beside the Queue with its Cause, **Passing fault**, the fault's first line, the try that comes (`next try 2 of 3`) and a countdown, and the Board's Queue shows the same line. Its Logbook page (`/features/42`) lists each try with its fault.

If the third try stops on a passing fault too, the Feature gets [`needs-info`](reference/signals.md#needs-info) and lands in Your move under **Passing fault**, and its comment says the tries ran out. The outage is lasting: check that the machine can reach GitHub, then give the Go again. To build a Feature before its next try, run [`nightjar 42`](reference/cli.md#nightjar-build); to stop the retries, take the Go off.

## The connection drops while Nightjar runs

Each GitHub call is a `gh` process with a connection of its own, and some networks refuse new connections for a while after a burst of them (a provider's shared NAT, for example). Nightjar runs at most 3 `gh` processes at once on your machine, shared by every Nightjar process: a run and [`nightjar ui`](reference/cli.md#nightjar-ui) side by side hold 3 between them. To run fewer, or more, set `NIGHTJAR_GH_LIMIT` before you start each of them, to the same value:

```bash
NIGHTJAR_GH_LIMIT=1 nightjar --watch
```

A lower limit makes each poll take longer, not less fresh. Each running call holds a file in `~/.nightjar/gh-slots/`, removed when the call ends; a file left by a Nightjar process that stopped is taken over, so you never need to remove one. A start that can't reach GitHub tries again for about 2 minutes; a Feature that stops on the network is tried again later ([above](#a-feature-stopped-because-github-or-the-network-was-unreachable)).

## The check stayed red after a Ticket

The Feature gets [`needs-info`](reference/signals.md#needs-info) and a comment that opens **The check still fails after Ticket #N**, then says why Nightjar stopped its fix rounds: it ran all of them, a round left the same failure as before, or the money cap was reached. When Nightjar opened a draft pull request, the comment links it and says no more: the draft's [Your move](pull-request.md#your-move) and its **The check fails** section name the commit and quote the end of the output. With no draft, the comment's **What failed** names the check command, the branch and the failing tests, and quotes the end of the output.

Run the check on that branch yourself, fix what fails, and push the fix to the branch. Then take [`needs-info`](reference/signals.md#needs-info) off the Feature and give it the Go. Nightjar takes in your push and goes on from there.

## The check fails on missing dependencies

The check stops at its first step with an error such as `Cannot find type definition file for 'node'`, though your `package.json` and lock file name the dependency. The Feature's worktree has a missing or half installed `node_modules`, often after an install the network cut short. No change to the branch mends it, and a Session cannot reinstall: it has no network. Nightjar tries to mend it first by running [`setup`](configure.md#setup-install-what-the-build-needs) again ([When the check is red](red-check.md)).

When it hands the Feature back with the Cause **Machine problem**, its **Next step** names the worktree and the command. Run your `setup` command in that worktree with the network up, until it ends cleanly. Then take [`needs-info`](reference/signals.md#needs-info) off the Feature and give it the Go. Nightjar goes on from the branch. A repo with no `setup` command: add one, or install the dependencies by hand in the worktree.

## The check fails on every Ticket

Run your check yourself on a clean checkout. If it fails there, Nightjar can't make it pass either. Fix it first, then give the Go again.

A draft with a "Red on the base too" section is this case: Nightjar ran the check on the base commit, and it fails the same tests there. The Feature kept building, and stays incomplete until the base is fixed.

## The agent couldn't run a command

To see which commands were refused, run [`nightjar logbook 42`](reference/cli.md#nightjar-logbook): each refused call has a `refused:` line under its session. In [`nightjar ui`](reference/cli.md#nightjar-ui), the session's page has a **Refused** field, and the call is tagged refused in the transcript ([Refused tool calls](logbook.md#refused-tool-calls)).

- **An install, such as `npm install`.** The agent has no network. Put installs in `setup` ([Configure](configure.md#setup-install-what-the-build-needs)).
- **A test command with a file name.** `npm test` allows only exactly `npm test`. Add `npm test *` to `allowedCommands`.

## My comments are ignored

Only comments from people with write access (or on the `trusted` list in `factory.json`) reach the agent. On Azure DevOps, that means the project's Contributors.

## Nothing is happening, and the terminal says it paused

The daily limit (or your Claude plan's limit) was reached. Nightjar [pauses](learn/spending-and-waiting.md#a-pause-the-run-waits-and-loses-nothing) and carries on by itself. Raise `dailyUsd` in your own settings if you want it to do more each day ([Your own settings](settings.md)); a running [`--watch`](reference/cli.md#nightjar-build) [picks it up](settings.md#when-a-change-counts) and goes on.

If it says the Claude Code login **failed to authenticate**, your login expired or was signed out. Nightjar left the labels as they were. A [`--watch`](reference/cli.md#nightjar-build) run stops on it rather than trying again every 30 minutes. Sign in again with `claude auth login`, then start Nightjar again. For unattended runs, see [Keep the login for unattended runs](unattended.md#keep-the-login).

## The costs look about twice what they should

A Nightjar from before the fix recorded each Quick round and fix round at the whole session's cost so far, so the ledger counted a build's dollars again for every round. Repair the ledger once in each repo, with no run going there: [`nightjar repair-ledger --dry-run`](reference/cli.md#nightjar-repair-ledger) shows what it would change, and [`nightjar repair-ledger`](reference/cli.md#nightjar-repair-ledger) changes it, keeping the old file beside it ([Repair an older ledger](diagnose.md#repair-an-older-ledger-nightjar-repair-ledger) has the details).

## Still stuck?

Read what happened, step by step:

```bash
nightjar logbook 42
```

Or open [`nightjar ui`](reference/cli.md#nightjar-ui) and click the Feature ([The Logbook](logbook.md)).

To ask Claude Code why, give it the Feature's Case file, one Markdown document of everything Nightjar knows of the Feature (this machine's Logbook, transcripts and gate report, and what the Tracker and the Code host say of its Signals, Tickets and pull request), rather than pasting them one at a time:

```bash
nightjar diagnose 42 --out case.md
```

With the `nightjar` plugin, `/nightjar:diagnose 42` in Claude Code does this for you: on the machine that builds it takes the Case file from the `case_file` tool of [`nightjar mcp`](reference/cli.md#nightjar-mcp), or runs [`nightjar diagnose 42`](reference/cli.md#nightjar-diagnose) itself, and in a cloud session it asks you for the file. Without the plugin, [`nightjar init --skills`](reference/cli.md#nightjar-init) copies it as `nightjar-diagnose`.

In [`nightjar ui`](reference/cli.md#nightjar-ui), the same Case file is one press away: open the Feature's page and press **Copy Case file** at the top, then paste it into the conversation. The button reads "Copying…" while it works, then "Copied"; if your browser refuses the copy, the page shows the text selected, so press Ctrl+C (Cmd+C on a Mac). It needs no terminal, and it holds the same sections as [`nightjar diagnose 42`](reference/cli.md#nightjar-diagnose) ([A Feature's page](ui.md#a-features-page-copy-case-file)).

If the Tracker or your login is the trouble, [`--offline`](reference/cli.md#nightjar-diagnose) makes the Case file without calling either. Tokens and your home folder are taken out, and it is capped near 60 KB, so paste or attach it as it is. Every section and rule of the Case file is below.

More: [Diagnose a stuck Feature](diagnose.md) has every section of the Case file, and [Repair an older ledger](diagnose.md#repair-an-older-ledger-nightjar-repair-ledger) fixes costs counted twice.
