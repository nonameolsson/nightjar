# One build, start to finish

An agent left alone says "done" when it isn't, and touches what it shouldn't.

You ask it for a toggle and come back to "All done!", with three tests failing. Or it pushed to `main`, upgraded a library you pinned, or rewrote a file no one asked about. You weren't there to stop it, and you can't take its word for what it did.

So Nightjar never takes the agent's word. It walls the agent in, runs your own check on what it wrote, and keeps only what passes. What you get back is a draft pull request to read, and one note on the Feature that says where it stands.

## A Build: from the Go to the draft

A **Build** is one go at one Feature: the work that starts when Nightjar takes the Go. It ends with a draft pull request, or with the Feature handed back to you. Each Go starts a new Build, which goes on from the branch the last one left.

![The steps of one build. You give the Go, and Nightjar copies your repo. For each Ticket, the agent writes the code and Nightjar runs your check: red goes back to the agent to fix, green becomes a commit. Then the Review reads it all, Nightjar opens a draft pull request, and you read it and merge it.](https://nonameolsson.github.io/nightjar/drawings/one-build.svg)

Yellow is you, blue is Nightjar and pink is the agent. Here is the same Build in words. You can also [follow one through the factory](https://nonameolsson.github.io/nightjar/inside/), step by step, and look at a map of the parts that do the work.

1. Nightjar makes the Feature its own copy of your repo, a worktree on the Feature's branch, under `~/.nightjar/worktrees/`. Your checkout is never touched.
2. It runs `factory.json`'s [`setup`](../reference/factory-json.md#setup) there, to install what the build needs.
3. For each Ticket, in Build order, a **Session** of the Coding agent builds it, in the sandbox.
4. Nightjar runs your **check**. If it is red, the Session gets fix rounds; if it is green, the Ticket becomes one commit.
5. After the last Ticket, Nightjar pushes the branch and opens one **draft pull request**.

All along, the **Status note** on the Feature says where the Build stands. The rest of this page takes each step in turn.

## The Coding agent and its Session

The **Coding agent** is the program that writes the code: Claude Code. A **Session** is one run of it on one piece of work, such as one Ticket.

Each Ticket gets a fresh Session. It reads your repo, the Feature's spec, its own Ticket and the [Trusted comments](signals-and-the-go.md#trusted-comments-whose-answer-reaches-the-agent) on it. It edits files and runs the commands you allowed.

Then it reports: the Ticket is built, or it has a question. A question hands the Ticket back to you with [needs info](signals-and-the-go.md#needs-info-and-needs-a-person-nightjar-hands-it-back).

The agent never commits, pushes or touches your Tracker. Nightjar does all three, once it has checked the work.

## The sandbox: what the agent can reach

Every Session runs in Claude Code's **sandbox**. There the agent can change the Feature's own copy of your repo, and nothing else. It has no network. It cannot commit, push, switch branches or run `gh`.

No key in `factory.json` loosens this, not even a list of domains. The one exception is localhost: a [Workflow](shape-the-build.md) with [`localNetwork`](../reference/factory-json.md#workflowsnamelocalnetwork) lets its Steps reach your app there, and nothing else.

Inside the sandbox, the agent may run only the commands `factory.json`'s [`allowedCommands`](../reference/factory-json.md#allowedcommands) lists, such as `npm test`. That is enough to test its own work. Any other command is refused.

A Session is shown up to 100,000 characters of a command's output, with Claude Code 2.1.261 or later. Claude Code saves a longer output to a file in its own folder, `~/.claude`. A Session cannot open it: your login and other Sessions' records are there too. The agent is told to run a narrower command instead.

With no network, the agent cannot install anything: `npm install` fails. So Nightjar runs [`setup`](../reference/factory-json.md#setup) for it, outside the sandbox, before the first Session. Put your installs there, such as `npm ci`.

<details>
<summary>How the sandbox holds</summary>

- It is Seatbelt on macOS, and bubblewrap on Linux and WSL2.
- It holds every Session, not only a Ticket's build: the [Verifier](../verifier.md) too.
- It fails closed: a command it cannot hold does not run, and is never tried again outside it.
- No hooks run in a Session.
- Nightjar runs [`setup`](../reference/factory-json.md#setup) and the check itself, outside the sandbox, so they may reach the network.

Why it was built this way: [ADR 0005](../../adr/0005-every-session-runs-in-the-sandbox-with-no-network.md).

</details>

## The check: done means green

The agent says it is done. Nightjar does not take its word: it runs your repo's **check**, `factory.json`'s [`check`](../reference/factory-json.md#check).

That is your own command, such as `npm test`, `make check` or `pytest`. Exit 0 means the work is good. Anything else means it is not.

Nightjar runs the check itself, outside the sandbox. So the answer is your check's, not the agent's.

Make it what your CI runs. A check that can't fail, such as `true`, checks nothing, and every Ticket passes it.

## Fix rounds and quick rounds

A red check does not end the Ticket. It starts a **fix round**: Nightjar resumes the same Session and hands it the check's report, with the failing tests and their errors. The agent fixes what failed, and the check runs again.

A Ticket gets a set number of fix rounds ([Limits](../limits.md)). They stop early when a round leaves the same failure as the round before. If the check is still red, Nightjar hands the Ticket back to you with needs info, and the Build stops there.

A **quick round** is a fix round for a faster command. Set `factory.json`'s [`quickCheck`](../reference/factory-json.md#quickcheck) to your typecheck or lint. Nightjar runs it before the check.

When it is red, a quick round mends it, and the slower check waits. After a few quick rounds the check runs anyway ([Limits](../limits.md)).

Work that changes no file since the last green check needs neither command, so [Nightjar skips both](../red-check.md#when-nightjar-skips-the-check).

What a fix round is told about a red check, and what a quick round costs, are in [`quickCheck`](../configure.md#quickcheck-a-fast-check-first).

## One commit per Ticket

Once the check is green, Nightjar commits the Ticket: one commit per Ticket. Its message holds the Session's summary and its Assumptions. A trailer names the Ticket, such as `Factory-Ticket: #43`.

Then the next Ticket starts a fresh Session, on top of that commit. So the branch reads as the Feature's Tickets, in order, one commit each.

The trailers are how a later Build knows which Tickets are built. It reads them, and builds only the Tickets with no commit yet.

## Assumptions: where the agent guessed

A Ticket never says everything. Where it leaves a choice open, the Session picks, builds on it, and says so. Each **Assumption** is one plain sentence that names the choice, and why when that is not obvious.

A choice the Session should not make alone is a question instead, and the Ticket comes back to you.

Nightjar keeps the Assumptions in the Ticket's commit message, and lists them in the draft pull request under **Check these choices**, by Ticket. Read them right after [Your move](../pull-request.md#your-move). They are where the agent guessed, so they are where it may have guessed wrong.

## The draft pull request

After the last Ticket, the [Review](the-review.md) reads the whole change before the draft opens.

Then Nightjar pushes the branch and opens one **draft pull request** on your Code host. The branch is named `factory/<id>-<title>`, which `factory.json`'s [`branchPrefix`](../reference/factory-json.md#branchprefix) changes. It holds one commit per Ticket.

The pull request stays a draft, unless you turn on `factory.json`'s [`publish`](../reference/factory-json.md#publish). Nightjar never merges it. You read it, and you merge it.

Merging it closes your Tickets. On GitHub each built Ticket is listed as `Closes #N`. Once every Ticket is built and the check passes, the Feature is listed too, so it closes with its Tickets. A draft that holds only some of the Tickets leaves the Feature open.

<details>
<summary>How it closes Tickets off GitHub</summary>

- An Azure DevOps work item is listed as `AB#N`. The [Azure Boards app](https://learn.microsoft.com/azure/devops/boards/github/) links it, once the app is installed on the repo.
- On Azure Repos, each built Ticket from Azure DevOps Boards in the same organization is attached as a linked work item. A Ticket from anywhere else is linked by its page, as Azure Repos reads `#N` as one of its own work items.
- Azure Repos keeps only so much of a description. Nightjar cuts a longer one, but never its references.
- A Tracker module's Ticket is listed in that module's own words.

</details>

## The Status note: where it stands

You are not at the terminal. So Nightjar keeps one comment on the Feature, the **Status note**, and rewrites it as the Build goes. An edited comment notifies no one, so the note never pings you.

Here is the note on #42 while its second Ticket builds:

```text
**Building:** Ticket 2 of 2: Add the toggle to settings

1 of 2 Tickets built

- #43 Add a dark theme: built
- #44 Add the toggle to settings: building

Logbook: nightjar ui → #42 (on the machine that ran it)
```

From the top, it holds:

- **The headline**: a word for where the Feature stands, such as **Building**, **Waiting on you** or **Pull request**, and one sentence.
- **The commit** it was written for, once a run has ended on one.
- **How many Tickets are built**, and a link to the pull request once there is one.
- **The Tickets**, each built, building or waiting.
- **Earlier runs**, folded: one line for each earlier Build, with the reason it ended on.
- **The Logbook line**: where to read [what the run did](watching.md#the-logbook-what-nightjar-did).

The note changes as the Build goes:

| When | The headline |
| --- | --- |
| Nightjar takes #42 | **Building:** Ticket 1 of 2: Add a dark theme |
| #43 is committed and #44 starts | **Building:** Ticket 2 of 2: Add the toggle to settings |
| The draft opens | **Pull request:** Nightjar built 2 of 2 Tickets into a draft pull request. Review it, then mark it ready and merge it. |
| The run [pauses](spending-and-waiting.md#a-pause-the-run-waits-and-loses-nothing) on a limit | **Paused until** a time: which limit, and that you have nothing to do. |
| You merge it, and the next run sees it | **[Merged](talk-back.md#merged-the-wait-is-over) on 26 December.** Nothing is left to do. |

When the draft opens, the note gains the pull request's link. It also names the commit it was written for:

```text
**Pull request:** Nightjar built 2 of 2 Tickets into a draft pull request. Review it, then mark it ready and merge it.

Written for `d7c8d4c`. If the pull request has a newer commit, some of this may already be settled.

2 of 2 Tickets built · Pull request #45
```

The note changes only when Nightjar writes it. You or a teammate may push a fix with no run, and the note then still says what it said. Compare its commit with the newest one on the pull request. A **Waiting on you**, **Paused**, **Stopped** or **Pull request** note has this line once the Feature's branch holds a commit.

When Nightjar needs you, the headline says **Waiting on you** and what to do. But an edit sends no notification. So Nightjar also posts one new comment that says [what to do and why](signals-and-the-go.md#the-next-step), and the headline links to it:

```text
**Waiting on you:** keep or undo the change to `package.json`
```

The note gives only the move. The why and the steps are in the comment.

There is one comment for each stop. A Ticket that failed gets none of its own: the Feature's comment names it, why it failed, and the branch that holds its work. Only a question about a Ticket is posted on that Ticket. When questions are all the Feature waits on, the Feature gets no comment, and the note links to the Ticket's.

### When it asks you more than one thing

A Build can leave you more than one [step](../the-go.md#when-a-build-leaves-you-more-than-one-move), such as a Review question and a Tripwire. The note then holds the live list:

```text
**Waiting on you:** do 2 things before Nightjar can go on

Written for `d7c8d4c`. If the pull request has a newer commit, some of this may already be settled.

2 of 2 Tickets built · Pull request #45

- #43 Add a dark theme: built
- #44 Add the toggle to settings: built

**Next step**

1. ☐ Pick a Choice: The Review left 1 issue that only you can settle. Act on it on the page · Decision 1
2. ☐ Keep or undo `package.json`: The branch changes a guarded file that no Ticket named. Act on it on the page · Change to `package.json`

The page links open `nightjar ui` on the machine that ran Nightjar. Then swap the label `ready-for-human` for `factory-go`. Nightjar then continues with your answers.

Logbook: nightjar ui → #42 (on the machine that ran it)
```

Each step says why it waits, and has two links:

- **Act on it on the page** opens the Feature's page in [`nightjar ui`](../reference/cli.md#nightjar-ui). The box on top names the first step, and its button takes you to it.
- The other shows the same thing on your Tracker or pull request: the Review thread, the Decision comment, or the file's change.

Under the list, the note says how to give the Go. This is the one note that lists steps.

Nightjar ticks a step (☑) once it learns that you did it:

- A Review step, once each of your issues has a pick, or an answer you sent from the page.
- A Tripwire step, once each file has your Keep or Undo.

The page ticks as you press. [`--watch`](../reference/cli.md#nightjar-build) ticks a pick you made on the pull request. Once every step is ticked, the headline says **restart this Feature, as every step is done**.

Any other step stays open until the next Build. So does a Review issue with no Choices, unless you answer it on the page. The boxes are Nightjar's to tick, so you cannot click them.

A Go given while a step is still open starts no build ([A Go while a step is still open](../the-go.md#a-go-while-a-step-is-still-open)). Nightjar then also ticks a step whose file you changed on the branch, or named in the Feature or a Ticket.

You still get one comment for the whole hand-back. It lists every step in order, then says how to restart:

```text
**Do 2 things before Nightjar can go on**

Both Tickets are built, and the pull request is #45.

1. **Answer the Review's question** in the pull request. Your answer can change the code, so do this first.
2. **Keep or undo the change to `package.json`.** No Ticket asked for it.

Then swap the label `ready-for-human` for `factory-go`. Nightjar then continues with your answers.

Why Nightjar stops for this
```

The page links use port 4545. If your page runs on another port, change it in the address.

## What it unlocks

You can leave a Build alone. The agent cannot reach past its copy of your repo. Nothing is committed that your own check did not pass. And everything it guessed is written down for you to read.

So the draft you open in the morning is worth reading: one commit per Ticket, green, with its guesses listed. One glance at the Feature's Status note tells you where it stands, without opening a terminal.

Next: [Why a build stopped: the Cause](the-cause.md)
