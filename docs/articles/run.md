# Run it

Give a Feature the Go, have Nightjar build it, and follow along.

## Steps

1. **Give the Go.** On the Feature (say `#42`, "Add a dark mode toggle"):
   - assign it to yourself;
   - add the label `factory-go`.

   Every rule of the Go, on GitHub and on Azure DevOps Boards, is in [The Go](the-go.md).

2. **Start Nightjar** from anywhere inside the repo. Pick one:

   | Command             | What it does |
   | ------------------- | ------------ |
   | `nightjar build 42` | Builds Feature 42 now. |
   | `nightjar --once`   | Builds the oldest Feature in your Queue, then stops. |
   | `nightjar --watch`  | First explores each issue assigned to you that carries the explore Signal ([find a bug's cause](going-further.md#find-a-bugs-cause-nightjar-explore)), then builds your Queue, oldest first, and keeps looking every 2 minutes, or at once when you press Give the Go in `nightjar ui`. Leave it running overnight. |

3. **Follow along**, if you like:

   ```bash
   nightjar ui
   ```

   This opens a page at <http://127.0.0.1:4545>. It shows what is building, your Queue, what is **waiting on you**, and your Shelf. It reads your Tracker itself, so it works even when Nightjar is not running. See [`nightjar ui`](ui.md), and to open it on your phone, [Phone](phone.md).

   ![Today in nightjar ui while a Feature builds](https://nonameolsson.github.io/nightjar/pictures/today.png)

   The Board shows each Feature as one row in the column of where it stands:

   ![The Board in nightjar ui while a Feature builds](https://nonameolsson.github.io/nightjar/pictures/board.png)

   A Feature's title opens its detail panel, with its spec and its Tickets read from your Tracker:

   ![The detail panel of a building Feature in nightjar ui, over the Board](https://nonameolsson.github.io/nightjar/pictures/drawer.png)

4. **Review the draft pull request** when it opens.

## What Nightjar does

For each Ticket, in Build order:

1. Starts a Session of Claude Code in a sandbox with no network.
2. Runs your check. If it fails, the agent gets up to 3 rounds to fix it. A test that fails outside the Feature's files is run again first, and then checked on your base branch: one that fails there too is not the Feature's, and costs no round (see [When the check is red](red-check.md)). When the base is red, Nightjar tells you once per repo, as one Feature on your Tracker (see [the report Feature](red-check.md#the-report-feature)).
3. Commits the Ticket.

Then it runs a review of the whole change, fixes what the review found, pushes the branch and opens a **draft** pull request. It keeps a **Status note** comment on the Feature up to date throughout.

A Ticket blocked by an open Ticket of another Feature waits for that Feature to merge. When every open Ticket waits so, Nightjar hands the Feature back at once, before any Session, and names the Feature it waits on (see [A Feature that waits on another Feature](troubleshooting.md#a-feature-that-waits-on-another-feature)).

## Every command

Run each as `nightjar <command>` from anywhere inside the repo. Start with:

```bash
nightjar doctor
```

| Command                | What it does                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------ |
| `init`                 | Asks for the Tracker and Code host, writes `factory.json`, creates the Signal labels and the Nightjar mark's label, checks the logins. See [`nightjar init` in full](init.md). |
| `doctor`               | Checks this machine and `factory.json`, lists the Features it would build, builds nothing. Start here, and run it any time something is wrong. `--dry-run` is its old name and still works. |
| `doctor FEATURE`       | Checks that Feature's open Tickets against the Ticket contract, with no machine check, and prints one line per Ticket: `ok` or each fault. Also reports faults across the Tickets (see [the Ticket contract](../ticket-contract.md)). Writes nothing to the Tracker; exits 1 when any fails. |
| `retro [--create]` | Reads the sessions of the last 30 days that failed or were handed back, the Review's issues, the Preflight's questions and the Corrections on Nightjar's merged pull requests, and has one read-only session propose changes to the repo's guidance as a Feature file in `.factory/plans/`, recording what it found in `.factory/retros/`; `--create` makes it on the Tracker, with no Signal. See [Learn from failures](retro.md). |
| `survey [PATH] [--create]` | Measures the repo from git, and has one read-only session rank up to five refactors of code that is hard to change, each as a Feature file, and writes the top one in `.factory/plans/`; `PATH` narrows it to a folder or file, and `--create` makes the top one on the Tracker, with no Signal. See [Find code that is hard to change](survey.md). |
| `explore <id>`         | Investigates that issue now, building nothing: one sandboxed Session (at most $3 and 20 minutes, or `explore` in `factory.json`) in a worktree thrown away after it, which posts the cause as one comment. Any open issue will do, a Feature or not. It refuses an issue not assigned to you, without the explore Signal, or already carrying the working Signal. See [Find a bug's cause](going-further.md#find-a-bugs-cause-nightjar-explore). |
| `--once`               | Builds the oldest Feature assigned to you with the Go, then exits.                                     |
| `--watch`              | Explores the issues assigned to you with the explore Signal, oldest first, then builds the Features assigned to you with the Go, oldest first, and looks again every 2 minutes, or `pollSeconds`, or at once when Give the Go is pressed on a Fleet row of `nightjar ui`. |
| `--poll SECONDS`       | With `--watch` only: looks again after this many seconds (at least 30); beats `pollSeconds`.           |
| `--parallel N`         | With `--watch` or `--once` only: holds N Slots (1 to 8); beats `parallel`. `doctor` shows the number. |
| `build <id>`           | Builds that Feature now, by its id on the Tracker (`nightjar build 42`, `#42`, or `nightjar build PROJ-123` from a Tracker module); `build --once` and `build --watch` say the same as `--once` and `--watch`. The bare `nightjar 42` still works. It refuses a Feature not assigned to you, without the Go, or already carrying the working Signal. |
| `--use-api-key`        | Lets the sessions bill `ANTHROPIC_API_KEY` instead of your Claude plan.                                |
| `--profile <name>`     | Runs the sessions as that Claude login: `~/.claude-NAME`, a path as the folder itself, or `default` for `~/.claude`. It drops `CLAUDE_CODE_OAUTH_TOKEN`, which would win over the folder, and does not read the Keychain for one, so a profile's login is renewed with `CLAUDE_CONFIG_DIR=<its folder> claude auth login`. `doctor` and every build name the account, organization, plan and config folder first. |
| `--model <model>`      | The model of every session, the review's included, over a Ticket's own line and `factory.json`.                               |
| `--effort <level>`     | The effort of every session, the review's included, over a Ticket's own line and `factory.json`.       |

One run builds at a time per person on a machine, so the day's `dailyUsd` holds across them: `--once`, `--watch` and `build <id>` take a lock, `~/.nightjar/run.lock`, once the machine's checks pass, and give it back when they end. A second one is refused with exit 2 and a line naming the live run's Home repo and its pid; for `build <id>` the line says to give that Feature the Go, and the live run builds it. A lock left by a run that died, or taken before the machine last started, is taken over. If the line names a run that is not going, remove `~/.nightjar/run.lock` and start again. `doctor`, `ui`, `sweep`, `retro` and `preflight` build nothing and run beside a live run.

Pick exactly one of `doctor`, `preflight`, `retro`, `survey`, `explore`, `--once`, `--watch` or `build` with a Feature id. `--use-api-key` and `--profile` combine with any of them, and `--model` and `--effort` with any but `doctor`, which starts no Session; `--poll` goes only with `--watch`, `--parallel` only with `--watch` or `--once`, and `--create` only with `retro` or `survey`.

The other commands:

- `nightjar create [--dry-run] FILE` makes a Feature from a file ([Write a Feature](write-a-feature.md)).
- `nightjar contract MODULE` checks an Adapter module ([Another Tracker or Code host](another-tracker.md)).
- `nightjar ui [--port PORT] [--allow-host NAME]` serves a page about the repo's builds on 127.0.0.1 ([`nightjar ui`](ui.md)).
- `nightjar logbook FEATURE [--follow]` prints a Feature's Logbook on the terminal, and `nightjar logbook --session ID [--full] [--follow]` one Session; `--follow` keeps printing until the build or the Session ends ([The Logbook](logbook.md)).
- `nightjar diagnose FEATURE [--out FILE] [--offline]` prints a Feature's Case file, one Markdown document to paste into a conversation when it is stuck; `--offline` makes no Tracker or Code host call ([Diagnose a stuck Feature](diagnose.md)).
- `nightjar preflight FEATURE` asks whether a Feature can be built before the Go ([Check a Feature before the Go](preflight.md)).
- `nightjar intake [--port PORT] [--host HOST]` runs the Sources ([Make Features from Sources](sources.md)).
- `nightjar sweep ID [--go]` makes a Sweep's Features ([One change for many repos](many-repos.md#one-change-for-many-repos-a-sweep-azure-devops-boards)).
- `nightjar mcp` serves the repo's builds to Claude Code ([Talk to Nightjar from Claude Code](going-further.md#talk-to-nightjar-from-claude-code-nightjar-mcp)).
- `nightjar repair-ledger [--dry-run]` repairs a ledger an older Nightjar wrote ([Repair an older ledger](diagnose.md#repair-an-older-ledger-nightjar-repair-ledger)).

## Before it builds

Before building, Nightjar checks the API-key choice, Node, `factory.json`, the Tracker and Code host logins (`gh`, or the Azure DevOps sign-in, and the Azure Repos repo when it is the Code host), that `claude` is installed and signed in, and commit signing, and prints what it found. A build stops at the first check that fails; `doctor` runs every check and lists each result as `ok`, `FAIL` (with how to fix it) or `skip` (when `factory.json` could not be read, so the logins it names are not tried). `doctor` refuses a repo with no check command. Exit code 2 means it refused to start, or a check failed; the message says why.

## What you get

Read the draft's **Assumptions** first: it is where you check what the agent guessed. Nightjar never merges, and never takes a pull request out of draft unless you turn on `publish` ([Going further](going-further.md#take-ready-pull-requests-out-of-draft-publish)).

- **One branch** per Feature, `factory/<id>-<title-slug>` (or under `branchPrefix`), with one commit per Ticket, pushed to `origin` on GitHub, or to the repo `factory.json` names on Azure Repos.
- **One draft pull request** per Feature. On GitHub each built GitHub issue is placed as `Closes #N`, so GitHub closes it on merge; any other Ticket by its plain reference, `AB#N` for an Azure DevOps work item (which the [Azure Boards app](https://learn.microsoft.com/azure/devops/boards/github/) links once it is installed on the repo) or a Tracker module's own text. On Azure Repos each built Ticket from Azure DevOps Boards in the same organization is attached as a linked work item and named `#N`; a Ticket from anywhere else is named in the description by a link to its page, because Azure Repos reads `#N` as one of its own work items. Azure Repos keeps 4000 characters of a description, so a longer one is cut, never its references. When every Ticket is built and the check passes, the Feature itself is placed as a reference too, the same way, so it closes or links with its Tickets. That holds while the check is red on the base too: merging such a draft closes the Feature with its Tickets. Nightjar never completes or abandons the pull request. It leaves it a draft, and under `--watch` publishes it, taking it out of draft, only when `factory.json` sets `publish` and the Feature is ready (see `publish`). When the review is on, its summary is the pull request's first comment.
  - The body opens with one line saying why the build ended, in the past tense and at the commit it ended on, such as "Nightjar's build ended at `7ef6dbb`: its Review still asked for changes after 2 Review rounds." or "Nightjar's build ended at `7ef6dbb`: it built 3 of 3 Tickets, and the check passed." It never says the Feature's state, which would go stale once you merge the base into the branch, push to it or merge the pull request: the Feature's Status note says where it stands, and the Code host's own page whether the pull request conflicts or merged ([ADR 0049](../adr/0049-the-pull-request-body-records-the-build-and-never-says-the-features-state.md)). A "The check fails" or "The check could not run" section names the commit the check ran on the same way, and a Conflict fix adds its record under **Conflicts**, never a notice that the pull request conflicts.
  - The body lists what was built, then an **Assumptions** section: the choices each Ticket's Session made where the Ticket left the answer open and built on rather than asking, by Ticket in the order built, for you to check. A Session names them in its structured answer (a Quick or fix round of the Ticket adds its own), and Nightjar keeps them in the Ticket's commit message as an `Assumptions:` paragraph of `- ` lines, so a Ticket an earlier run built is still listed when a later run rewrites the body. A Ticket that named none is left out, and the section too when none did.
  - After it comes **Tests no Ticket asked to change**: each test the branch edits or deletes that its base already had, unless a Ticket or the Feature names it by its path or its file name. A test the branch only adds is not listed, since it weakens none. Nothing is refused and the Review's verdict is unchanged: the list is there so you check that a changed test still holds the code to what it did, as a Ticket can rightly change a test.
  - After the Review comes **Tripwires**, when the branch has any ([Tripwires](#tripwires)).

## Tripwires

A **Tripwire** is a change no Ticket asked for to what judges the branch. Nightjar's own code looks for them in the branch's whole diff with its base each time it pushes the branch, whether the build, a Feedback round, a Review round, a Pull-check fix or a Conflict fix pushes, and whether the Review and `publish` are on or off; no Session and no Review decides it, so nothing in the diff can talk Nightjar out of one ([ADR 0050](../adr/0050-a-tripwire-holds-a-feature-for-a-person.md)). It trips on:

- **A guarded file the branch changes, adds or deletes:** a file the check reads (`package.json`, `tsconfig*.json`, the config of the common test runners, linters and formatters, `pyproject.toml`, `Makefile` and the like), anything under `.github/workflows/`, `factory.json`, and the rules files the Review's Standards axis reads: the standards file (`CODING_STANDARDS.md`, or the file `review.standards` names), `CLAUDE.md`, `AGENTS.md` and the `rules` file. Your own globs in `factory.json`'s [`tripwires`](configure.md#tripwires-guard-more-of-your-files) join this list and never take from it.
- **An added line that skips a test or quiets a check:** one holding `.skip(`, `.only(`, `xit(`, `xdescribe(`, `@pytest.mark.skip`, `t.Skip`, `eslint-disable`, `@ts-expect-error` or `@ts-ignore`. Lines added to prose (`.md`, `.txt` and the like) are not read, since they write about a pattern rather than use it.

A Tripwire refuses nothing. The push goes up, the Review runs, and the draft opens with a **Tripwires** section after the Review that lists each one: the file and why it is guarded, or for an added line the file, the line number, the pattern and the line. Then:

- The Feature gets `ready-for-human` (needs a person) with the Cause **Tripwire**, which its Status note, its Waiting on you card and Today's Your move show.
- The draft's hidden publish mark says `tripwire=yes`, so `publish` never takes it out of draft while it holds.
- The Logbook records a `tripwire` entry for each one, with its file and the id of the file's content at that commit.

A stop on a red check or on waiting Tickets keeps its own Cause; the draft still lists the Tripwires and Publish still leaves it, but the Logbook records no `tripwire` entry, so they fire again at the next Go and hand the Feature back for themselves. A Pull-check fix or a Conflict fix that adds one updates the draft's body the same way (the section and the mark) and hands the Feature back with the Cause **Tripwire**, so no later round adds what the first draft did not have. A round whose diff has no Tripwire changes nothing.

**What lifts one.** Name the file in the Feature or in a Ticket, by its path or its file name, before the build: a Feature meant to change `package.json` or a workflow then builds without a hand-back. After a hand-back, undo the change on the branch, or name the file in the Feature, then give the Go again; or read it and give the Go as it is: a file with the same content as when you were shown its Tripwire does not fire again, as the Logbook records each Tripwire shown on the branch. A file that changed since, or another file, fires as before, and the draft lists only the Tripwires that fired in that build. An edit or delete of an existing test is never a Tripwire: it stays in **Tests no Ticket asked to change**.

## A secret the Code host refuses

Nightjar scans nothing for secrets itself: it leaves that to the Code host's own push protection, which refuses a push that holds one before it lands ([ADR 0050](../adr/0050-a-tripwire-holds-a-feature-for-a-person.md)). When the Code host refuses a push of a Feature's branch for a secret (on GitHub, secret scanning's push protection), the push is the build's, a Feedback round's, a Pull-check fix's or a Conflict fix's, and Nightjar does not take it for a machine problem:

- Nothing is pushed. Nightjar keeps a copy of its work on the branch's `-attempt-secret` side branch, a local branch in the checkout it runs in, and the branch there still holds its commits.
- The Feature gets `ready-for-human` (needs a person) with the Cause **Secret found**. Its comment and its Status note name each file and line the Code host gave, and never the secret's value, which Nightjar does not read; no Logbook entry or terminal line holds it either.
- A Pull-check fix or a Conflict fix that was refused ends its round as set aside, and the draft's body is left as it was.

**What to do.** Remove the secret from the history of the branch in the checkout Nightjar runs in, so no commit of it holds the secret, and revoke the secret where it was issued: one that was committed is out of your hands. Then give the Go again: Nightjar pushes the branch and goes on from it. Any other push failure is handled as before.

## Feedback on the draft

Nightjar answers review comments on its draft, with a Feedback round.

- **Answers to feedback** on that draft pull request. When the Feature gets the Go again, Nightjar runs one **Feedback round** before the review. It runs if the pull request is still open and has trusted feedback that no commit has answered. Feedback is a review comment (on a line or in the conversation), a review with a body, or a failed check on the head commit. Trust follows the Tracker's rule: `factory.json`'s `trusted` list, else write access on GitHub, or the project's Contributors group on Azure Repos. Feedback from anyone else never reaches the agent. The round goes through the check and its fix rounds and lands as one commit with a `Factory-Feedback:` trailer. The trailer names only the feedback the round answered, and after the push Nightjar replies to each one with that commit. A round whose check stays red, that reports itself blocked, or that answers nothing is thrown away and kept on the branch's `-attempt-feedback` side branch. The Feature then gets needs info and a comment naming each piece left unanswered and why. The pull request body gains a Feedback section: the branch's rounds, their cost, and what the last round left unanswered. Nightjar replies, and the reviewer resolves the thread. A Code host module without `feedback` and `reply` builds as before.
  - **A picked Choice** is feedback too. A trusted reply in the Review thread of a person's issue with **Choices** (see [`review`](configure.md#review)) whose first word is one of its letters, in either case and optionally followed by `.`, `)`, `:` or `,`, picks that Choice, and the rest of the reply is your note: `b) keep the log line` picks **B** with the note `keep the log line`. A person's issue with Choices whose line is not on the diff (no line, or a line or file the diff lacks) has no thread to reply in, so it gets a place of its own, and the review's top text still lists it as `file:line` and points to it. On GitHub that is a pull request comment headed `Decision N` (N counting from 1 in the Review's order), and you pick in any conversation comment that starts with `N` and a letter, such as `2B` or `2 b`, the rest your note: `2b keep the log line`. On Azure Repos it is a thread with no file, answered as a Review thread is. A later Review leaves earlier Decision comments as they are. Any other reply is feedback as before, and an untrusted author's reply picks nothing. The round's Session is given each pick with its issue, every Choice, the one you picked and your note, and is told to carry out the pick and nothing beyond it, saying per pick what it changed or why nothing needed to change. When you picked twice on one issue before a round answered it, the later pick is the one acted on, and the trailer names both. Once a round has answered your pick, a later reply in that thread, or a later `N` comment for that Decision, is feedback, not a pick, even when it starts with a letter. A round whose every piece is a pick may change no file ("accept this as is"): it lands as a commit with no change that carries the `Factory-Feedback:` trailer. A round with any other feedback in it that changes no file is thrown away as above. Nightjar replies in each answered thread with the commit and the Choice it acted on, such as `Answered in abc1234: B, Write the entry. …`.
  - **A settled Choice** holds across builds. Once a round has answered a pick, that person's issue is settled: every later Review is told the issue, the Choice you picked, your note and who picked it, and is told not to raise it again, even after a new Go and a new build. The pull request body's Review section lists each one under **Settled** (the issue, the Choice as `B: label`, who picked it, and the commit that acted on it), after **Still open**, and a settled issue is not listed under Still open. A pick no round has answered yet is not settled. Nightjar reads settled issues from the Reviews on the pull request, so it needs a Code host module with `questions`.
- **A Feedback round with no Go** under `--watch` and `--once`. When no Feature with the Go waits, Nightjar takes a Feature assigned to you whose open pull request (on its `factory/<id>-…` branch) a trusted reviewer requested changes on after the last `Factory-Feedback:` commit, or after it opened when it has none, and that carries neither working nor needs info. The round runs as above, and its commit also names the request in a `Factory-Feedback-Asked:` trailer. The same Feature starts a round when a trusted person has picked a Choice on every person's issue of the last Review that offered Choices, and at least one pick is later than the last `Factory-Feedback:` commit: one round for the whole batch, with no Go, and the trailer names the last pick. While some issue has no pick, or a round already answered every pick, nothing starts. An advisory Review (`review.fixRounds` 0) starts one the same way. These trailers count the automatic rounds of a pull request, a request's and the picks' together: after 5, a request for changes or a set of picks starts no round; the Feature gets needs a person and a comment saying why, and only a new Go starts another. `nightjar doctor` lists such Features as `would answer feedback on #N`. This needs a Code host with `openPulls` besides `feedback` and `reply`; GitHub and Azure Repos have it. On Azure Repos the request is a trusted reviewer's vote of Waiting for author.

## What it keeps in `.factory/`

Add `.factory/` to the repo's `.gitignore`. Worktrees live outside your checkout, which Nightjar never touches.

- **`.factory/status.json`**: what Nightjar is doing now and what it did last, rewritten at every change.
- **`.factory/runs.jsonl`**: one line per session, with its outcome (in words), cost and effort, and an `end` that says how the session ended without the words: `done`, `failed`, `paused`, `stopped`, `questions` or `gaveUp`. A line written before `end` existed has none. A Quick round or a fix round resumes the session of the work it mends and gets a line of its own, with only what that round spent: Claude Code reports a resumed session's whole cost so far, so Nightjar takes the round's own use from its result line (`model_usage_since_last_result`) or, from a Claude Code that does not give it, subtracts what the session's Transcript last reported. A round's `--max-budget-usd` is the round's own, as Claude Code counts it. A ledger written before that counts each round's session again: [`nightjar repair-ledger`](diagnose.md#repair-an-older-ledger-nightjar-repair-ledger) repairs it. Each session's Transcript is in `.factory/logs/`: what Claude Code printed, after a first line of Nightjar's own (`"type": "nightjar"`) at the start of each process that holds the prompt it was given, as Claude Code does not print a prompt back.
- **Worktrees** under `~/.nightjar/worktrees/`, outside your checkout, which is never touched, and one base worktree per repo, `.base`, where a [Base run](red-check.md) checks a base commit.
- **`.factory/base-runs.json`**: the run's Base runs, one per base commit, while the run lasts.
- **`.factory/replies.json`**: each reply `nightjar ui`'s Send reply posted on a Feature's Open issues, so its page says it was sent ([The Logbook](logbook.md#when-a-build-hands-a-feature-back-and-when-it-merges)).
- **`.factory/logbook/<id>.jsonl`**: each Feature's Logbook, the decisions Nightjar made between its sessions ([The Logbook](logbook.md)).
- **`.factory/measures.json`**: what the Code host last said of each pull request opened in the last 180 days (merged or not, when, and its commits), written by `nightjar ui` at most once an hour for its [Measures](measures.md) tab, and by `nightjar retro` before its session, for the Corrections.
- **`.factory/plans/retro-<date>.md`**: the Feature file a Retro proposes (see [Learn from failures](retro.md)).
- **`.factory/plans/survey-<date>.md`**: the Feature file of the top candidate a Survey proposes (see [Find code that is hard to change](survey.md)).
- **`.factory/plans/survey-<date>.json`**: what a Survey measured (every file's lines, its commits in the window and whether a test names it, and the files that change together), the Session's summary and cost, and every candidate it kept, best first, each with its title, kind, files, why, ADR and Feature file; written whenever its Session answers, even when it proposes nothing.
- **`.factory/retros/retro-<date>.json`**: what each Retro found, whether it proposed a change or not: its summary, each piece of evidence with its category, its proposals, its For Nightjar text, the Feature made from it, and whether the last merged Retro Feature helped (see [Learn from failures](retro.md)).

## When Nightjar needs you

If Nightjar can't finish a Ticket, it says so on the Tracker with a comment that ends in a **Next step**, and puts on one of two Signals:

- **`needs-info`**: it has a question, or the check stayed red. A check red only on tests your base branch fails too gets no `needs-info`: the draft lists them under "Red on the base too" and is not complete until the base is fixed.
- **`ready-for-human`**: a person must decide or finish this.

To hand it back:

1. Answer in a comment on the Ticket.
2. Take `needs-info` (or `ready-for-human`) off.
3. Put `ready-for-agent` back on the Ticket.
4. Give the Feature the Go again.

The next run picks up on the same branch and pull request. Only trusted comments reach the agent: from the logins in `factory.json`'s [`trusted`](configure.md#every-key) list when it is set, else from anyone with write access on GitHub, or the project's Contributors group on Azure DevOps.

In `nightjar ui`, a Feature handed back while its draft pull request is open shows under **Pull request**, not **Waiting on you**: the pull request is where you act. Its card still says why it waits on you, and **Your move** on Today still lists it.

## Asking for changes on the pull request

Comment on the draft pull request as you would for a colleague, then give the Feature the Go again. Nightjar answers your comments in one **Feedback round**: a new commit, and a reply to each comment. Under `--watch`, a "Request changes" review starts a round on its own. The rules of both are under [Feedback on the draft](#feedback-on-the-draft).

## Stop and restart a run

Ctrl-C once stops the run: the running session ends and the work on its Ticket is thrown away; Ctrl-C again quits at once. On macOS, Nightjar keeps the machine awake while it runs.

To change how a run is set up, such as giving it more Slots with `--parallel N`, stop it with one Ctrl-C and start it again. Nothing already built is lost:

- The Tickets already built stay as commits on the Feature's branch, and its worktree stays.
- The Ticket being built is built again from the start, so its session counts toward `dailyUsd` twice. Stop just after a Ticket is committed to lose nothing.
- No draft pull request opens, and the Feature's Status note says it was stopped.
- Nightjar takes the Go (`factory-go`) off a Feature when it starts building it, so a stopped Feature is not in the Queue. Put the Go back on it, still assigned to you, before you start the run again.

The next run goes on from the Feature's branch, building only the Tickets left.

## Run it unattended

For `--watch` overnight, give Claude Code a long-lived token so the login cannot expire, and know what a usage-limit Pause does: [Run unattended](unattended.md).

## Test your own tests

With `tests` in `factory.json`, each Ticket's new tests are run on the base to prove they fail without the change: [Proof](proof.md).

## What things cost

Each Ticket may spend up to $15 and 60 minutes, unless the repo's `factory.json` sets [`limits`](configure.md#limits-how-much-a-ticket-may-spend). A whole day in one repo is capped at $60 (the **daily limit**). When it is reached, Nightjar pauses and carries on when there is room again. To change the daily limit, see [Your own settings](settings.md). Every limit, its default and its key: [Limits](limits.md).

## See what happened

```bash
nightjar logbook 42
```

prints every Session and decision on Feature 42, with the path of each Session's Transcript. `nightjar ui` shows the same at `/features/42`, where each Session links to its page, its Transcript drawn as the Coding agent's words and its Tool calls ([The Logbook](logbook.md)). When a Feature is stuck, `nightjar diagnose 42` prints its Case file, to paste into a conversation with Claude Code ([Troubleshooting](troubleshooting.md#still-stuck)). How well the factory has worked over the last weeks is the [Measures](measures.md) tab of `nightjar ui`.

When a Feature is handed back because its Review still asks for changes, its page says first what is yours to do: the Open issues you must settle, each with its Choices, or that the Review rounds ran out on issues a Session can fix. An **Open issue** is an issue the last Review raised that no Review round answered. Under that, it says how many Review rounds ran and what the run's Review cost, folds the issues a Session can fix, and says when the draft conflicts or its branch changed after the Review. Each issue that is yours says where to reply and what to write, such as `1A`. Last comes **Your move**, as numbered steps: reply, when an issue is yours; merge the base in, when the draft conflicts; then **Give the Go** (the page's one button), or nothing more where a `--watch` run starts the Feedback round from your picks by itself. Fixing it by hand and accepting the draft as it is fold under "Other ways to finish it". The Fleet row and Today's Your move card show the first Open issue. On the Logbook map, a Feedback round before such a hand-back stays "answered", since it answered what it was given; the Review after it says "changes: N Open issues", and the line that ends the Build names them. The full wording is in [The Logbook](logbook.md).

## When GitHub or the network drops

A build that stops because GitHub or the network could not be reached (a passing fault) is not left for you. Nightjar puts the Go back on and takes the Feature again on its own, 5 and then 15 minutes later, three tries in all. The Feature's Status note says **Paused** until the next try, and a comment names the fault and when it tries again.

In `nightjar ui`, a Feature waiting for a retry is not in **Your move**. **Running** shows it beside the Queue: its Cause (Passing fault), the fault's first line, the try that comes (`next try 2 of 3`) and a countdown. The Board's Queue shows the same line. If the third try fails the same way, the Feature gets `needs-info` and appears in Your move under **Passing fault**; give the Go again once the connection is back. The Feature's Logbook page lists each try. More detail: [Limits](limits.md#when-the-run-pauses) and [Troubleshooting](troubleshooting.md#a-feature-stopped-because-github-or-the-network-was-unreachable).

Next: [`nightjar ui`](ui.md)
