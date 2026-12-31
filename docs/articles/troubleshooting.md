# Troubleshooting

Something stopped, or nothing started. Start with `doctor`, then find what you see below.

**Did Nightjar hand a Feature back?** Its comment opens with your move, and its Status note links to it. [`nightjar ui`](reference/cli.md#nightjar-ui) names the **Cause**, such as **Check failed** or **Machine problem**: find it in [Every Cause, and its move](learn/the-cause.md#every-cause-and-its-move).

## First: run `doctor`

```bash
nightjar doctor
```

It checks your machine, your sign-ins and `factory.json`, and builds nothing. Each line is `ok`, `FAIL`, `warn` or `skip`. Fix the `FAIL` lines from the top: each says how. A `warn` stops nothing.

It ends with the Features it would build, and those it would not, under `Not building`.

To check one Feature's Tickets:

```bash
nightjar doctor 42
```

## A Feature isn't being built

Run [`nightjar doctor`](reference/cli.md#nightjar-doctor) and find the Feature under `Not building`. [`nightjar ui`](reference/cli.md#nightjar-ui) lists the same items in Today's **Your move**.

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
| `carries the Go but is assigned to @someone` | Nothing: their run builds it. To build it here, assign it to yourself. |
| `would move the Go from Ticket #41 to its Feature, #40` | Nothing: the next run [moves it](the-go.md#a-go-on-a-ticket). |
| `the Go is on Ticket #52 ... a run does not move it` | Take the Go off the Ticket and put it on its Feature. If the reason is `could not read who gave the Go, or its Feature`, wait: the run asks again on its next look. |
| `reopen its Feature, #40, or take the Go off` | Reopen the closed Feature if the Ticket still has to be built. If not, take the Go off. |
| `take it off and give it to a Feature` | The item belongs to no Feature this run can see. Take the Go off, and give it to the Feature you mean. |
| `is a Sweep` | Take the Go off. Run [`nightjar sweep`](reference/cli.md#nightjar-sweep) to make its Features, and give those the Go ([Sweeps](many-repos.md#one-change-for-many-repos-a-sweep)). |
| `would be handed back` | Fix each fault it names: a Ticket fails the [Ticket contract](../ticket-contract.md), or every open Ticket [waits on another Feature](#a-feature-that-waits-on-another-feature). |
| `would be skipped` | Read the reason. It names the repo the Feature's `**Repo:**` line points at, or the line it lacks. |

### The Feature is not on the list

Check these on the Tracker:

- **Is it assigned to you?**
- **Does it carry the Go, [`factory-go`](reference/signals.md#factory-go)?** Nightjar takes the Go off when it starts a Feature. If you stopped that run, put it back.
- **Does each Ticket carry [`ready-for-agent`](reference/signals.md#ready-for-agent)?** [`nightjar doctor 42`](reference/cli.md#nightjar-doctor) says what its Tickets lack.
- **Does its `**Repo:**` line name another repo?** Only a run in that repo, or one that [builds in many](many-repos.md), builds it. On Azure Repos, a run that holds a Feature for another repo skips Features with no line.

### What `doctor` cannot see

- **Other repos on GitHub.** It lists the Home repo only, unless [`tracker.reach`](reference/factory-json.md#trackerreach) is `"owner"`. It then lists every repo of the owner that your `gh` login can see.
- **A wrong `**Workflow:**` line for another repo.** Only the run finds it, and hands the Feature back.
- **Some Tracker modules.** One that cannot list these items, or say who gave a Go, says so in one line ([Another Tracker or Code host](another-tracker.md)).

## A Feature came back before anything was built

The Feature has [`needs-info`](reference/signals.md#needs-info) and the Cause **Ticket to fix**: a Ticket [fails the contract](the-go.md#a-ticket-whose-body-fails-the-contract).

1. Make each change that Nightjar's comment asks for.
2. Take [`needs-info`](reference/signals.md#needs-info) off the Feature and give it the Go.

To find the faults before you give the Go, run [`nightjar doctor 42`](reference/cli.md#nightjar-doctor).

## A Feature that waits on another Feature

Do the steps in Nightjar's comment. The first ones depend on where the other Feature, the **Blocking Feature**, stands. The last one swaps [`needs-info`](reference/signals.md#needs-info) for the Go on your Feature.

| The Blocking Feature | What to do first |
| --- | --- |
| has no Go yet | give it the Go, then review and merge the pull request Nightjar opens |
| is queued | wait for Nightjar to build it, then review and merge its pull request |
| has an open draft | review and merge its pull request |
| waits on a person | do what the comment on it asks, then merge its pull request |
| is merged, but the blocking Ticket is still open | close that Ticket if the work there is done, or finish it first |
| does not exist: the blocking Ticket has no Feature | get that Ticket built and merged, then close it |

- **When every open Ticket waits**, Nightjar hands the Feature back with [`needs-info`](reference/signals.md#needs-info) before any Session, so it spends nothing. It does not take the Feature again by itself: give it the Go once the Blocking Feature has merged.
- **When only a later Ticket waits**, Nightjar builds the Tickets before it and opens a draft with them. Its Status note says from the start where the build stops.

A Ticket blocked by another Feature's Ticket waits until that Ticket closes, which merging the pull request does. One blocked by a Feature waits until that Feature closes. Nightjar does not say what the Blocking Feature itself waits on: open it to see.

## A Ticket came back with `needs-info`

Nightjar's one comment on the Feature names the Ticket and says why it stopped. A question is asked on the Ticket itself.

1. Open the comment from the Feature's Status note, which links it. When questions are all the Feature waits on, the link goes to the Ticket's comment.
2. Do what it says: answer the question, or change the Ticket as it asks.
3. Take [`needs-info`](reference/signals.md#needs-info) off the Ticket and put [`ready-for-agent`](reference/signals.md#ready-for-agent) back.
4. Give the Feature the Go again.

## The check stayed red after a Ticket

The Feature has [`needs-info`](reference/signals.md#needs-info), and Nightjar's comment is headed **Fix 2 failing tests on the branch**, with your number. It names the check's command and the branch. The draft's **The check fails** section names the commit and quotes the output. When the section says a test is [red on the base too](red-check.md#the-base-run), the fault is older than the Feature.

1. Run the check on that branch, fix what fails, and push the fix.
2. Take [`needs-info`](reference/signals.md#needs-info) off the Feature and give it the Go. Nightjar goes on from your push.

The comment also says why the fix rounds stopped: they ran out, one left the same failure as before, or the money cap was reached ([When the check is red](red-check.md)).

## The check fails on missing dependencies

The check stops with an error such as `Cannot find type definition file for 'node'`, though your lock file names the package. The install in the Feature's worktree is missing or was cut short. When the red check names no failing test, Nightjar [runs `setup` again](red-check.md#setup-runs-again) first. If `setup` fails then, it hands the Feature back with the Cause **Machine problem**.

1. Run your `setup` command in the worktree that Nightjar's comment names, with the network up, until it ends cleanly.
2. Take [`needs-info`](reference/signals.md#needs-info) off the Feature and give it the Go. Nightjar goes on from the branch.

If the repo has no [`setup`](configure.md#setup-install-what-the-build-needs) command, add one.

## The check fails on every Ticket

Run your check on a clean checkout of the base branch. If it fails there, fix it first, then give the Go again.

A draft with a **Red on the base too** section is this case: the same tests fail without the Feature's change ([The Base run](red-check.md#the-base-run)).

## The agent couldn't run a command

See which commands were refused: run [`nightjar logbook 42`](reference/cli.md#nightjar-logbook) and look for `refused:`, or open the Session in [`nightjar ui`](reference/cli.md#nightjar-ui) ([Refused tool calls](logbook.md#refused-tool-calls)).

- **An install, such as `npm install`.** The agent has no network. Put installs in [`setup`](configure.md#setup-install-what-the-build-needs).
- **A test command with a file name.** `npm test` allows only exactly `npm test`. Add `npm test *` to `allowedCommands`.
- **A command that ends in `> file`.** You need not do anything: a Session may not write output to a file, and can run the command without it.

## My comments are ignored

Only comments from trusted people reach the agent: those with write access, or on `factory.json`'s [`trusted`](reference/factory-json.md#trusted) list when you set one. On Azure DevOps, write access means the project's Contributors.

## A Feature stopped because GitHub or the network was unreachable

You need not do anything yet. Nightjar puts the Go back and tries the Feature again on its own, 5 and then 15 minutes later: a [Retry](learn/spending-and-waiting.md#a-retry-the-build-tries-again-later). The Status note says **Paused** until the next try and names the fault. No comment is posted.

- **To build it sooner**, run [`nightjar 42`](reference/cli.md#nightjar-build).
- **To stop the retries**, take the Go off.
- **If the third try fails too**, the Feature gets [`needs-info`](reference/signals.md#needs-info) and the Cause **Passing fault**. Check that the machine can reach GitHub, then give the Go again.

In [`nightjar ui`](reference/cli.md#nightjar-ui), **Building** shows the fault, the next try and a countdown. The Feature's Logbook page lists each try on its **Entries** tab.

## The connection drops while Nightjar runs

Some networks refuse new connections after a burst of them. Nightjar makes at most 3 GitHub calls at once on your machine, shared by every Nightjar process. To lower that, set `NIGHTJAR_GH_LIMIT` to the same value for each one you start:

```bash
NIGHTJAR_GH_LIMIT=1 nightjar --watch
```

Each look at GitHub then takes longer. The calls are counted by files in `~/.nightjar/gh-slots/`, which you never need to remove.

## A build shows as Stuck

**It has written nothing for your [Stuck time](settings.md#every-key).** Open its Logbook to see what it did last, and Stop it if it hangs.

A build that waits for a Turn is not Stuck, however long it waits. It says so instead, such as `Waiting to run the check, 2 ahead`. The same goes for a wait for the base worktree, or for another build's Base run. See [Slots and Turns](settings.md#slots-and-turns).

## Nothing is happening, and the terminal says it paused

**The daily limit, or your Claude plan's limit, was reached.** Nightjar [pauses](learn/spending-and-waiting.md#a-pause-the-run-waits-and-loses-nothing) and carries on by itself. The same page has a table of how to go on sooner.

**The Claude Code login failed to authenticate.** It expired or was signed out, and a [`--watch`](reference/cli.md#nightjar-build) run stops on it. Your labels are as they were.

[Sign in again](unattended.md#sign-in-again), then start Nightjar again. For unattended runs, see [Keep the login](unattended.md#keep-the-login).

**No login in your Login pool is signed in any more.** Each one expired or was signed out, so the run ended.

The terminal gives the command for each. Sign one in, then start Nightjar again. While only some are signed out, the run goes on with the others: see [When a login is signed out](unattended.md#when-a-login-is-signed-out).

**It names a limit you think your account has not reached.** See [Nightjar says my usage is out, but it is not](#nightjar-says-my-usage-is-out-but-it-is-not).

## Nightjar says my usage is out, but it is not

The run is most likely on another Claude account than the one you looked at. The terminal and the notice in [`nightjar ui`](reference/cli.md#nightjar-ui) say whose limit it is, beside the Pause:

- **It names another account than you meant.** [Go on with another account](unattended.md#go-on-with-another-account). To always use that one, set `profile` in [your settings](settings.md#every-key).
- **It says the limit is a saved token's.** The Sessions use a token, not the login you see in Claude Code. [Pick an account by name](unattended.md#keep-the-login) instead.
- **It names the account you meant.** Nightjar pauses where Claude stops you, and also at your own [Usage reserve](learn/spending-and-waiting.md#the-usage-reserve-room-you-keep-for-yourself), while there is still some left. The Pause's own words say which of them it is.

[`nightjar doctor`](reference/cli.md#nightjar-doctor) lists [the account of each profile](unattended.md#which-account-each-profile-uses), and warns when [two of them are one account](#two-profiles-are-one-claude-account).

## Two profiles are one Claude account

`doctor` warns when two profiles are signed in to the same account. A run on one of them says so too as it starts:

```text
the profiles personal and work are signed in to one Claude account, ann@work.example (Acme), so they share one limit.
```

Once one of them reaches Claude's usage limit, the other has reached it too. If you meant them to be two accounts, sign one in again:

1. Pick the profile that is on the wrong account. `doctor` shows each one's folder.
2. [Sign it in to the right account](unattended.md#sign-in-again). The warning ends with the command for one of the two.
3. Run [`nightjar doctor`](reference/cli.md#nightjar-doctor) again. The warning is gone.
4. If a run is going on that profile, [stop it and start it again](run.md#stop-and-restart-a-run). A run keeps the account it started with.

When both are in your [Login pool](unattended.md#use-more-than-one-claude-login), the warning says instead that they count as one login, and which is used.

If you meant them to share an account, leave it: a `warn` stops nothing. The same email in two organizations is two accounts, so it gets no warning.

## Nightjar won't start

| You see | Do this |
| --- | --- |
| It refuses because `ANTHROPIC_API_KEY` is set | Unset it, or pass `--use-api-key` to pay through the API on purpose. |
| `sandbox` fails (Linux, WSL2) | Install `bubblewrap` and `socat`. |
| It says Windows is not supported | Use WSL2. Native Windows and WSL1 can't run Claude Code's sandbox. |
| It stops because git can't sign | Unlock your signing key. For example, start your GPG or SSH agent. |
| A field in `factory.json` is wrong | The message names it. Fix it and run `doctor` again. |
| `no connection to api.github.com, trying again` | Wait: it tries for about 2 minutes, then stops. If it stops, check your connection and start it again. |

## The costs look about twice what they should

An older Nightjar counted some costs again for each fix round. Repair the ledger once in each repo, with no run going there: see [Repair an older ledger](diagnose.md#repair-an-older-ledger-nightjar-repair-ledger).

## The Nightjar section in your agent file is out of date

`doctor` warns on its `agent file` line. First run [`nightjar upgrade`](reference/cli.md#nightjar-upgrade). If it leaves the section, replace it by hand:

1. Run [`nightjar init --dry-run`](reference/cli.md#nightjar-init) to print the current section.
2. Paste it over the old one, both marker lines included.

Nightjar updates only a section it can tell you never edited. It leaves yours alone if you changed it, if it comes from an early release, or if its end marker, `<!-- nightjar:end -->`, is gone. Once you have pasted the current one, later releases can update it.

## `doctor` warns that push protection is off

Turn on "Push protection" in the GitHub repo's Settings, Advanced Security, under Secret Protection. Nightjar leaves secrets to GitHub to catch ([A secret the Code host refuses](pull-request.md#a-secret-the-code-host-refuses)), so the line reads `push protection: push protection is off on <repo>`.

It is a `warn`, so it stops nothing. `doctor` says nothing when it cannot tell, as on Azure Repos or with a token that may not read the setting.

## `doctor` warns that your check verifies little

The agent's work is only as safe as what your repo's check catches. `doctor` reads your files to judge that, and runs none of your commands. Each of these is a `warn`, so it stops nothing.

| The line says | Do this |
| --- | --- |
| `check:` your check `can never fail` | Set [`check`](reference/factory-json.md#check) to a command that fails when the work is wrong, such as your tests. The same goes for `:`. |
| `check: Nightjar never runs` a command | Add each command it names to [`quickCheck`](reference/factory-json.md#quickcheck) or [`check`](reference/factory-json.md#check). |
| `Review: origin/main has none of` your standards files | Commit a `CODING_STANDARDS.md`, `CLAUDE.md` or `AGENTS.md` to the base branch, or turn the Review off with [`review.enabled`](reference/factory-json.md#reviewenabled). |
| `Review: "review.standards" names` a file `which origin/main lacks` | Commit that file to the base branch, or take [`review.standards`](reference/factory-json.md#reviewstandards) out of `factory.json`. Until then the Review fails, even when the branch has a `CLAUDE.md`. |

**Commands it looks for.** The `test`, `lint` and `typecheck` scripts of `package.json`, and targets of those names in a `Makefile` or `justfile`. A repo that names no `lint` or `typecheck` command gets no warning for it. When two files name the same one, such as `npm run lint` and `make lint`, it names each that runs a tool nothing else runs.

**When it says nothing.** It follows package scripts and targets to the tools they run. If `check` or [`quickCheck`](reference/factory-json.md#quickcheck) runs something it cannot read, such as a shell script, it does not warn about missing commands. It also leaves out a command it cannot read when it can read, or your check runs, another of the same name.

**The files the Review reads.** See "What Standards reads, and when it is skipped" in [The Review](learn/the-review.md#standards-and-spec-two-readers-who-never-meet).

## Still stuck?

Read what happened, step by step, with [`nightjar logbook 42`](reference/cli.md#nightjar-logbook), or click the Feature in [`nightjar ui`](reference/cli.md#nightjar-ui) ([The Logbook](logbook.md)).

To ask Claude Code why, give it the Feature's **Case file**, everything Nightjar knows of the Feature in one document:

```bash
nightjar diagnose 42 --out case.md
```

It is capped near 60 KB, so you can paste it whole. In [`nightjar ui`](reference/cli.md#nightjar-ui), **Copy Case file** on the Feature's page does the same. With the `nightjar` plugin, type `/nightjar:diagnose 42` in Claude Code. Without it, [`nightjar init --skills`](reference/cli.md#nightjar-init) copies the skill as `nightjar-diagnose`.

[Diagnose a stuck Feature](diagnose.md) says what the file holds, and whether it is safe to share.
