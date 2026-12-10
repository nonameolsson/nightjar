# Run it

Give a Feature the Go, have Nightjar build it, and follow along.

## Steps

1. **Give the Go.** On the Feature (say `#42`, "Add a dark mode toggle"):
   - assign it to yourself;
   - add the label `factory-go`.

   Every rule of the Go, on GitHub and on Azure DevOps Boards, is in [The Go](the-go.md).

2. **Start Nightjar** from anywhere inside the repo. Pick one:

   | Command           | What it does                                                     |
   | ----------------- | ---------------------------------------------------------------- |
   | `nightjar build 42` | Builds Feature 42 now.                                           |
   | `nightjar --once` | Builds the oldest Feature in your Queue, then stops.             |
   | `nightjar --watch`| First explores each issue assigned to you that carries the explore Signal ([find a bug's cause](going-further.md#find-a-bugs-cause-nightjar-explore)), then builds your Queue, oldest first, and keeps looking every 2 minutes, or at once when you press Give the Go in `nightjar ui`. Leave it running overnight. |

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
2. Runs your check. If it fails, the agent gets up to 3 rounds to fix it. A test that fails outside the Feature's files is run again first, and then checked on your base branch: one that fails there too is not the Feature's, and costs no round (see [A red check](#a-red-check-the-flake-re-run-and-the-base-run)). When the base is red, Nightjar tells you once per repo, as one Feature on your Tracker (see [the report Feature](#the-report-feature)).
3. Commits the Ticket.

Then it runs a review of the whole change, fixes what the review found, pushes the branch and opens a **draft** pull request. It keeps a **Status note** comment on the Feature up to date throughout.

## Every command

From anywhere inside the repo:

```bash
nightjar doctor
```

| Command                | What it does                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------ |
| `init`                 | Asks for the Tracker and Code host, writes `factory.json`, creates the Signal labels and the Nightjar mark's label, checks the logins. See [`nightjar init` in full](first-feature.md#nightjar-init-in-full). |
| `doctor`               | Checks this machine and `factory.json`, lists the Features it would build, builds nothing. Start here, and run it any time something is wrong. `--dry-run` is its old name and still works. |
| `doctor FEATURE`       | Checks that Feature's open Tickets against the Ticket contract, with no machine check, and prints one line per Ticket: `ok` or each fault. Also reports faults across the Tickets (see [the Ticket contract](../ticket-contract.md)). Writes nothing to the Tracker; exits 1 when any fails. |
| `retro [--create]` | Reads the sessions of the last 30 days that failed or were handed back, the Review's issues, the Preflight's questions and the Corrections on Nightjar's merged pull requests, and has one read-only session propose changes to the repo's guidance as a Feature file in `.factory/plans/`, recording what it found in `.factory/retros/`; `--create` makes it on the Tracker, with no Signal. See [Learn from failures](retro.md). |
| `survey [PATH] [--create]` | Measures the repo from git, and has one read-only session propose one refactor of code that is hard to change as a Feature file in `.factory/plans/`; `PATH` narrows it to a folder or file, and `--create` makes it on the Tracker, with no Signal. See [Find code that is hard to change](survey.md). |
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

Pick exactly one of `doctor`, `retro`, `survey`, `--once`, `--watch` or `build` with a Feature id. `--use-api-key`, `--profile`, `--model` and `--effort` combine with any of them; `--poll` only with `--watch`, and `--create` only with `retro` or `survey`.

The other commands:

- `nightjar create [--dry-run] FILE` makes a Feature from a file ([Write a Feature](write-a-feature.md)).
- `nightjar contract MODULE` checks an Adapter module ([Another Tracker or Code host](another-tracker.md)).
- `nightjar ui [--port PORT] [--allow-host NAME]` serves a page about the repo's builds on 127.0.0.1 ([`nightjar ui`](ui.md)).
- `nightjar logbook FEATURE` prints a Feature's Logbook on the terminal, and `nightjar logbook --session ID [--full]` one Session ([The Logbook](logbook.md)).
- `nightjar diagnose FEATURE [--out FILE]` prints a Feature's Case file, one Markdown document to paste into a conversation when it is stuck ([Diagnose a stuck Feature](troubleshooting.md#diagnose-a-stuck-feature-nightjar-diagnose)).
- `nightjar preflight FEATURE` asks whether a Feature can be built before the Go ([Check a Feature before the Go](preflight.md)).
- `nightjar intake [--port PORT] [--host HOST]` runs the Sources ([Make Features from Sources](sources.md)).
- `nightjar sweep ID [--go]` makes a Sweep's Features ([One change for many repos](write-a-feature.md#one-change-for-many-repos-a-sweep-azure-devops-boards)).
- `nightjar mcp` serves the repo's builds to Claude Code ([Talk to Nightjar from Claude Code](going-further.md#talk-to-nightjar-from-claude-code-nightjar-mcp)).
- `nightjar repair-ledger [--dry-run]` repairs a ledger an older Nightjar wrote ([Repair an older ledger](troubleshooting.md#repair-an-older-ledger-nightjar-repair-ledger)).

## Before it builds

Before building, Nightjar checks the API-key choice, Node, `factory.json`, the Tracker and Code host logins (`gh`, or the Azure DevOps sign-in, and the Azure Repos repo when it is the Code host), that `claude` is installed and signed in, and commit signing, and prints what it found. A build stops at the first check that fails; `doctor` runs every check and lists each result as `ok`, `FAIL` (with how to fix it) or `skip` (when `factory.json` could not be read, so the logins it names are not tried). `doctor` refuses a repo with no check command. Exit code 2 means it refused to start, or a check failed; the message says why.

## What you get

Read the draft's **Assumptions** first: it is where you check what the agent guessed.

- **One branch** per Feature, `factory/<id>-<title-slug>` (or under `branchPrefix`), with one commit per Ticket, pushed to `origin` on GitHub, or to the repo `factory.json` names on Azure Repos.
- **One draft pull request** per Feature. On GitHub each built GitHub issue is placed as `Closes #N`, so GitHub closes it on merge; any other Ticket by its plain reference, `AB#N` for an Azure DevOps work item (which the [Azure Boards app](https://learn.microsoft.com/azure/devops/boards/github/) links once it is installed on the repo) or a Tracker module's own text. On Azure Repos each built Ticket from Azure DevOps Boards in the same organization is attached as a linked work item and named `#N`; a Ticket from anywhere else is named in the description by a link to its page, because Azure Repos reads `#N` as one of its own work items. Azure Repos keeps 4000 characters of a description, so a longer one is cut, never its references. When every Ticket is built and the check passes, the Feature itself is placed as a reference too, the same way, so it closes or links with its Tickets. Nightjar never completes or abandons the pull request. It leaves it a draft, and under `--watch` publishes it, taking it out of draft, only when `factory.json` sets `publish` and the Feature is ready (see `publish`). When the review is on, its summary is the pull request's first comment.
  - The body lists what was built, then an **Assumptions** section: the choices each Ticket's Session made where the Ticket left the answer open and built on rather than asking, by Ticket in the order built, for you to check. A Session names them in its structured answer (a Quick or fix round of the Ticket adds its own), and Nightjar keeps them in the Ticket's commit message as an `Assumptions:` paragraph of `- ` lines, so a Ticket an earlier run built is still listed when a later run rewrites the body. A Ticket that named none is left out, and the section too when none did.
  - After it comes **Tests and check files no Ticket asked to change**: each test the branch edits or deletes that its base already had, and each file the check reads that the branch changes (`package.json`, `tsconfig*.json`, the config of the common test runners, linters and formatters, `pyproject.toml`, `Makefile` and the like), unless a Ticket or the Feature names it by its path or its file name. A test the branch only adds is not listed, since it weakens none. Nothing is refused and the Review's verdict is unchanged: the list is there so you check that a changed test still holds the code to what it did.
- **Answers to feedback** on that draft pull request. When the Feature gets the Go again, Nightjar runs one **Feedback round** before the review. It runs if the pull request is still open and has trusted feedback that no commit has answered. Feedback is a review comment (on a line or in the conversation), a review with a body, or a failed check on the head commit. Trust follows the Tracker's rule: `factory.json`'s `trusted` list, else write access on GitHub, or the project's Contributors group on Azure Repos. Feedback from anyone else never reaches the agent. The round goes through the check and its fix rounds and lands as one commit with a `Factory-Feedback:` trailer. The trailer names only the feedback the round answered, and after the push Nightjar replies to each one with that commit. A round whose check stays red, that reports itself blocked, or that answers nothing is thrown away and kept on the branch's `-attempt-feedback` side branch. The Feature then gets needs info and a comment naming each piece left unanswered and why. The pull request body gains a Feedback section: the branch's rounds, their cost, and what the last round left unanswered. Nightjar replies, and the reviewer resolves the thread. A Code host module without `feedback` and `reply` builds as before.
  - **A picked Choice** is feedback too. A trusted reply in the Review thread of a person's issue with **Choices** (see [`review`](configure.md#review)) whose first word is one of its letters, in either case and optionally followed by `.`, `)`, `:` or `,`, picks that Choice, and the rest of the reply is your note: `b) keep the log line` picks **B** with the note `keep the log line`. A person's issue with Choices whose line is not on the diff (no line, or a line or file the diff lacks) has no thread to reply in, so it gets a place of its own, and the review's top text still lists it as `file:line` and points to it. On GitHub that is a pull request comment headed `Decision N` (N counting from 1 in the Review's order), and you pick in any conversation comment that starts with `N` and a letter, such as `2B` or `2 b`, the rest your note: `2b keep the log line`. On Azure Repos it is a thread with no file, answered as a Review thread is. A later Review leaves earlier Decision comments as they are. Any other reply is feedback as before, and an untrusted author's reply picks nothing. The round's Session is given each pick with its issue, every Choice, the one you picked and your note, and is told to carry out the pick and nothing beyond it, saying per pick what it changed or why nothing needed to change. When you picked twice on one issue before a round answered it, the later pick is the one acted on, and the trailer names both. A round whose every piece is a pick may change no file ("accept this as is"): it lands as a commit with no change that carries the `Factory-Feedback:` trailer. A round with any other feedback in it that changes no file is thrown away as above. Nightjar replies in each answered thread with the commit and the Choice it acted on, such as `Answered in abc1234: B, Write the entry. …`.
  - **A settled Choice** holds across builds. Once a round has answered a pick, that person's issue is settled: every later Review is told the issue, the Choice you picked, your note and who picked it, and is told not to raise it again, even after a new Go and a new build. The pull request body's Review section lists each one under **Settled** (the issue, the Choice as `B: label`, who picked it, and the commit that acted on it), after **Still open**, and a settled issue is not listed under Still open. A pick no round has answered yet is not settled. Nightjar reads settled issues from the Reviews on the pull request, so it needs a Code host module with `questions`.
- **A Feedback round with no Go** under `--watch` and `--once`. When no Feature with the Go waits, Nightjar takes a Feature assigned to you whose open pull request (on its `factory/<id>-…` branch) a trusted reviewer requested changes on after the last `Factory-Feedback:` commit, or after it opened when it has none, and that carries neither working nor needs info. The round runs as above, and its commit also names the request in a `Factory-Feedback-Asked:` trailer. The same Feature starts a round when a trusted person has picked a Choice on every person's issue of the last Review that offered Choices, and at least one pick is later than the last `Factory-Feedback:` commit: one round for the whole batch, with no Go, and the trailer names the last pick. While some issue has no pick, or a round already answered every pick, nothing starts. An advisory Review (`review.fixRounds` 0) starts one the same way. These trailers count the automatic rounds of a pull request, a request's and the picks' together: after 5, a request for changes or a set of picks starts no round; the Feature gets needs a person and a comment saying why, and only a new Go starts another. `nightjar doctor` lists such Features as `would answer feedback on #N`. This needs a Code host with `openPulls` besides `feedback` and `reply`; GitHub and Azure Repos have it. On Azure Repos the request is a trusted reviewer's vote of Waiting for author.
- **`.factory/status.json`**: what Nightjar is doing now and what it did last, rewritten at every change.
- **`.factory/runs.jsonl`**: one line per session, with its outcome (in words), cost and effort, and an `end` that says how the session ended without the words: `done`, `failed`, `paused`, `stopped`, `questions` or `gaveUp`. A line written before `end` existed has none. A Quick round or a fix round resumes the session of the work it mends and gets a line of its own, with only what that round spent: Claude Code reports a resumed session's whole cost so far, so Nightjar takes the round's own use from its result line (`model_usage_since_last_result`) or, from a Claude Code that does not give it, subtracts what the session's Transcript last reported. A round's `--max-budget-usd` is the round's own, as Claude Code counts it. A ledger written before that counts each round's session again: [`nightjar repair-ledger`](troubleshooting.md#repair-an-older-ledger-nightjar-repair-ledger) repairs it. Each session's Transcript is in `.factory/logs/`: what Claude Code printed, after a first line of Nightjar's own (`"type": "nightjar"`) at the start of each process that holds the prompt it was given, as Claude Code does not print a prompt back.
- **Worktrees** under `~/.nightjar/worktrees/`, outside your checkout, which is never touched, and one base worktree per repo, `.base`, where a [Base run](#a-red-check-the-flake-re-run-and-the-base-run) checks a base commit. Add `.factory/` to the repo's `.gitignore`.
- **`.factory/base-runs.json`**: the run's Base runs, one per base commit, while the run lasts.
- **`.factory/logbook/<id>.jsonl`**: each Feature's Logbook, the decisions Nightjar made between its sessions ([The Logbook](logbook.md)).
- **`.factory/measures.json`**: what the Code host last said of each pull request opened in the last 180 days (merged or not, when, and its commits), written by `nightjar ui` at most once an hour for its [Measures](ui.md#measures) tab, and by `nightjar retro` before its session, for the Corrections.
- **`.factory/plans/retro-<date>.md`**: the Feature file a Retro proposes (see [Learn from failures](retro.md)).
- **`.factory/plans/survey-<date>.md`**: the Feature file a Survey proposes (see [Find code that is hard to change](survey.md)).
- **`.factory/retros/retro-<date>.json`**: what each Retro found, whether it proposed a change or not: its summary, each piece of evidence with its category, its proposals, its For Nightjar text, the Feature made from it, and whether the last merged Retro Feature helped (see [Learn from failures](retro.md)).

Nightjar never merges and never takes a pull request out of draft unless you turn that on (see [Going further](going-further.md)).

## A red check: the Flake re-run and the Base run

Before the first fix round of a piece of work, Nightjar asks whose a red check's failing tests are. It reads them from the check's output (the `gate`'s failing-test pattern, Vitest's by default), so a check that names no failing test goes straight to the fix rounds.

- **The Flake re-run.** When no failing test is in a file the Feature's branch changed, the check runs once more on the same commit. Green, the tests were flaky: no fix round is spent, the Logbook records a `flaky` decision, and the draft lists them under "The check had a flake". A test whose name gives no file counts as in the change, so it gets no re-run.
- **The Base run.** When the re-run stays red and every failing test is still outside the change, Nightjar runs the check once on the base commit the branch holds (its merge-base with the remote base branch), in a base worktree of its own beside the Feature worktrees (`~/.nightjar/worktrees/<repo>-<hash>/.base`), outside the sandbox. That worktree is checked out detached at the base commit, reset and cleaned between Base runs, and runs `setup` only when it is new or a file setup installs from changed. The Base run gets no re-run of its own: a test the base fails once is the base's. Each failing test is then judged on its own ([ADR 0029](../adr/0029-a-check-red-only-on-the-base-passes-and-the-base-is-run-to-tell.md)):
  - A test the base fails too is a **Base failure**. A check whose only failing tests are Base failures passes, with no fix round, and the Feature goes on to its next Ticket.
  - A test the base passes is the Feature's own, even outside its files. The fix rounds run on it, and their prompt says the base passes it and names the Base failures as already red. Whether a round left "the same failure" is judged on the Feature's own failing tests alone.
  - A Base run that cannot answer (its `setup` fails, its check cannot run, or it names no failing test) leaves the fix rounds as they would be without it.

One Base run serves the whole run: a later Ticket or Feature on the same base commit reuses its answer, one that answers nothing included, and one that arrives while it runs waits for it. Every later check on that base commit is judged against it. The answers are kept per run in `.factory/base-runs.json` and dropped when the run ends, so a later run, on a machine that may have changed, judges afresh. Each Base run a piece of work is judged by is a `baseRun` decision in its Logbook: the base commit, the base's failing tests or why it had no answer, each test's verdict, and whether the answer was shared.

A Feature that ends its build with Base failures is not handed back. Its draft pull request gets a "Red on the base too" section listing the tests and the base commit, and its publish mark says `complete=no`, so `publish` never takes it out of draft, and its Status note's headline says it is built and the check is red on the base too. It gets no needs info, and its Review runs as for any Feature whose Tickets all passed.

### The report Feature

A base that is red reaches you once per repo, not once per Feature. Each Base run the store records is watched by `src/base-report.ts`, which keeps one **report Feature** on your Tracker for the repo. It is made through the Tracker's `createFeature`, with no Go, no Signal and no assignee, and its body starts with the hidden marker `<!-- nightjar:base-red -->`. A second hidden line, `<!-- nightjar:source=base-red key=<repo> -->`, is what the Tracker's marker search finds it by, as it finds a [Source](sources.md)'s Features, so a run finds the report again, on this or any later run, and never makes a second one for the repo. It is written outside the sandbox, as a build's other Tracker calls are, and never from the end of a build.

- **A red Base run** on a commit of the base branch opens the report, or rewrites the one already open when the base commit or the tests changed. Its body names the base branch, the base commit and the failing tests, and what the Code host's checks say of that commit. When they pass, it says the cause is this machine (an OS limit, a tool version), not the code. On a Code host that cannot read a commit's checks (the optional `commitChecks`, which GitHub has and Azure Repos does not), or when that read fails, it says only that the base is red here, and claims nothing about them.
- **A green Base run** on the head of the base branch closes it through the Tracker's optional `closeFeature`, unless it carries the Go: then it is your Feature, and Nightjar only rewrites its body to say the base is green. On a Tracker without `closeFeature`, or one that refuses, it rewrites the body to say the base is green and leaves it open for you to close.
- **A Base run that could not answer** changes nothing.

Give the report Feature the Go (and assign it to yourself) to have Nightjar fix the base: it is built like any Feature of one Ticket. A Tracker without `createFeature` and `featuresFrom` gets no report, only a line in the run's output; one without `rewriteFeature` keeps the text the report was made with. Do not name a Source `base-red`: its Features would be taken for the report.

## Proof: a Ticket's tests run on the base

A test that passes without the Feature's change shows nothing, yet it reads as green in the draft like one that does. With `tests` in `factory.json`, Nightjar checks the tests each Ticket writes. Once a Ticket's check is green (green on Base failures too), the **Proof run** takes the test files the Ticket added or changed (those an entry's `files` match) and runs them on the base commit the branch holds, outside the sandbox, in the base worktree the Base run uses:

```json
"tests": [
  { "files": ["src/**/*.spec.ts"], "run": "npx vitest run {files}" },
  {
    "files": ["e2e/**/*.test.ts"],
    "run": "npx playwright test {files}",
    "support": ["e2e/fixtures/**", "e2e/pages/**"]
  }
]
```

- It waits its turn in the base worktree with the Base runs, runs `setup` there when the worktree needs it, copies in the Ticket's test files and every file the Feature changed that matches a `support` glob, and runs each entry's `run` with `{files}` replaced by its own files, each quoted for the shell and relative to the worktree's root. A file two entries match goes to the first. The commands get the check's shell and environment, reserved ports included. Afterwards the worktree is put back as the base commit has it, the copied files removed.
- Each file's verdict is read from its command's output with the repo's `gate`, as a red check's is:
  - **proven**: the command fails on the base and the gate names a failing test whose name holds the file's path. The test shows what the Feature changed.
  - **not proven**: the command passes on the base. The test passes without the change.
  - **not run**: the command fails on the base but names no failing test in the file (it did not load, the runner crashed), the command could not run, or `setup` failed there. The reason is kept.
- A command that ran several files can fail for one of them alone. So when it fails and names no failing test in a file, that file runs again by itself, in the same turn: the entry's `run` with `{files}` holding just that file, with the same copied files, shell and environment. That run gives its verdict, read the same way: passing alone, it is not proven (and gets the Proof round); failing with a test named in it, proven; failing with none named, not run. A file whose command ran it alone is not run again, nor is any file when the command could not run or `setup` failed. A Proof run after a Proof round, and the one Proof run on the winning Take of Takes, re-run files the same way.
- A runner whose output the default `failingTest` pattern (a `FAIL name` line, as Vitest prints) does not read needs a `gate` whose `failingTest` names its failing tests with their file, or every red file comes out not run. A runner that reports a file it could not load as a failing test needs `gate.loadFailure` too, a pattern whose first group is that file (the default reads Vitest's `x.spec.ts [ x.spec.ts ]`): a name it matches is not counted as proof, so the file is not run, not proven.
- `nightjar doctor` warns, never fails, when a `tests` entry has `files` or `support` globs that match no file in the checkout, naming the entry and its globs, so a typo does not silently turn Proof off.
- There is no Proof run for a repo without `tests`, for a Ticket whose every changed file matches a `files` or `support` glob (a Ticket that only adds tests), for a Feature whose Workflow has `output: "note"`, or for a Ticket whose check stayed red. A Ticket built with Takes gets one on the winning Take only.

When a file is not proven, Nightjar resumes the Ticket's Session once, in a **Proof round**: these tests pass without your change, so make them fail without it, or say why they cannot. The Session is handed the files and the output of the commands that ran them on the base, cut from the middle as a fix round's report is: for a file run again alone, the shared command's output and its own run's.

- Its answer is the build answer, which may now list, per file, why it cannot fail on the base (a test of behaviour the base already has, say).
- After a round that changed files, the quick command, the check and its fix rounds run as after any Session, and then the Proof run once more; the Ticket's commit holds what the round changed. A round that changed nothing runs nothing again.
- A file still not proven keeps the Session's reason in the Proof section.
- A Ticket gets at most one Proof round, and none for a file not run or on the winning Take of Takes. It counts toward the Ticket's money cap (`limits.ticketUsd`), not its fix rounds, and it is not started when what is left of that cap, or of the day's limit, is under $1.
- Proof never stops a build: a round that gives up, fails, is paused, or leaves the check red after its fix rounds is undone, and the Ticket commits its green work from before the round with the first Proof run's verdicts. A pause then comes once the Ticket is committed.
- The ledger records the round and its fix rounds as step `proof`, and the draft's cost lines show it as `Proof round`. The status file, the live view and `nightjar ui` show it as `Proof round`; in the Steps bar the Tickets stage is passed after a round, as after a Quick round.

The Proof section names the acceptance criterion each test file shows. When the repo has `tests`, the build Session's prompt asks for an optional `tests` list in its answer, each entry a `{ file, criterion }`: a test file it added or changed, and the Ticket's acceptance criterion it shows, copied as the Ticket words it. A repo without `tests` is not asked, and a list it gets anyway is ignored.

- Nightjar keeps an entry whose file the Proof run covered (a test file the Ticket changed that an entry's `files` match, so none for a Ticket that only adds tests) and whose criterion is one of the Ticket's acceptance criteria, as the checklist under its "Acceptance criteria" heading words them. A leading `- [ ]` and the spacing are ignored when comparing, and the Ticket's own wording is what is kept. A file named twice keeps its first entry. The rest are dropped, without a word to the Session.
- The kept entries are written as `Factory-Test: <file> :: <criterion>` trailers on the Ticket's commit, one per file, so a later run reads them back from the branch (`git log --format=%B`). For a Ticket built with Takes they are on the winning Take's commit.
- The `bug` Workflow's `test` answer, and its "Test that shows the bug" section, are unchanged: `tests` is a separate list.

The draft gets a `## Proof` section listing, per Ticket, each test file and its verdict, with the reason beside one not run, or beside one not proven when the Proof round gave one, and `(shows: <criterion>)` after it when a criterion was named for the file; it is left out when no file ran. Each run writes the section again: a Ticket built on the branch that this run did not prove keeps the verdicts of its last Proof run, read from the Feature's Logbook. The Logbook gets a `proof` decision per Ticket, from its last Proof run, with how many files were proven, not proven and not run, and each file's verdict. Proof is advisory: it changes no Signal, no Review verdict and no Publish decision.

## When Nightjar needs you

If Nightjar can't finish a Ticket, it says so on the Tracker with a comment that ends in a **Next step**, and puts on one of two Signals:

- **`needs-info`**: it has a question, or the check stayed red. A check red only on tests your base branch fails too gets no `needs-info`: the draft lists them under "Red on the base too" and is not complete until the base is fixed.
- **`ready-for-human`**: a person must decide or finish this.

To hand it back:

1. Answer in a comment on the Ticket.
2. Take `needs-info` (or `ready-for-human`) off.
3. Put `ready-for-agent` back on the Ticket.
4. Give the Feature the Go again.

The next run picks up on the same branch and pull request. Only comments from people with write access reach the agent.

In `nightjar ui`, a Feature handed back while its draft pull request is open shows under **Pull request**, not **Waiting on you**: the pull request is where you act. Its card still says why it waits on you, and **Your move** on Today still lists it.

## Asking for changes on the pull request

Comment on the draft pull request as you would for a colleague, then give the Feature the Go again. Nightjar answers your comments in one **Feedback round**: a new commit, and a reply to each comment. Under `--watch`, a "Request changes" review starts a round on its own. The rules of both are under [What you get](#what-you-get).

## Stop and restart a run

Ctrl-C once stops the run: the running session ends and the work on its Ticket is thrown away; Ctrl-C again quits at once. On macOS, Nightjar keeps the machine awake while it runs.

To change how a run is set up, such as giving it more Slots with `--parallel N`, stop it with one Ctrl-C and start it again. Nothing already built is lost:

- The Tickets already built stay as commits on the Feature's branch, and its worktree stays.
- The Ticket being built is built again from the start, so its session counts toward `dailyUsd` twice. Stop just after a Ticket is committed to lose nothing.
- No draft pull request opens, and the Feature's Status note says it was stopped.
- Nightjar takes the Go (`factory-go`) off a Feature when it starts building it, so a stopped Feature is not in the Queue. Put the Go back on it, still assigned to you, before you start the run again.

The next run goes on from the Feature's branch, building only the Tickets left.

## What things cost

Each Ticket may spend up to $15 and 60 minutes, unless the repo's `factory.json` sets [`limits`](configure.md#limits-how-much-a-ticket-may-spend). A whole day in one repo is capped at $60 (the **daily limit**). When it is reached, Nightjar pauses and carries on when there is room again. To change the daily limit, see [Your own settings](settings.md). Every limit, its default and its key: [Limits](limits.md).

## A Pause on the usage limit

A run that reaches Claude's usage limit pauses, and the Pause belongs to the Claude login, not to the repo (ADR 0019). Nightjar stores it in the login's config folder (`CLAUDE_CONFIG_DIR`, else `~/.claude`; `--profile` and `profile` pick another) as `nightjar-pause.json`, so every repo's run on that login, and `nightjar ui` with no run going, sees which limit it was and when it ends. A run you start before that time says it is paused, which limit and until when, and starts no Session: `--watch` waits and goes on at the reset, `--once` and `nightjar <id>` end with exit code 1. A Pause whose reset has passed is forgotten. The daily limit's Pause stays in the repo's `.factory/`. `nightjar ui` finds the login from the terminal's environment and the `profile` in `config.json`; a run started with `--profile` on another login than that is shown only through its own repo's page.

A Pause on the usage limit loses no work (ADR 0019). The Session the limit cut off, in a Ticket's build, a Quick round, a fix round, a Step, a Review round or a Feedback round, leaves the Feature's worktree as it was, and a note beside it in git's own folder for the worktree (`nightjar-cut`) records the Session, what its piece of work had spent and how many fix rounds and Quick rounds it had begun. While that note is there, a run opens the worktree as it stands, without cleaning it or taking in the remote branch. After the reset, the next build goes straight to that piece of work and resumes the same Session (`claude --resume`) with a prompt to go on from where it stopped. It runs under what is left of the same cap, and the fix rounds and Quick rounds go on counting from where they were, so the resumed Session spends no fix round, retry or attempt. The Logbook shows the Pause between the Session's two halves, followed by "Session resumed".

A Session that can no longer be resumed has its work thrown away onto an attempt branch, and its piece of work runs again from the start, as any other Pause's does. That happens when Claude Code no longer has the Session on this machine, or when the build no longer goes to its piece of work next, such as a Ticket that lost its ready Signal. The daily limit's Pause comes before a Session starts, so a Session it holds up is not cut off: work in flight goes as before, unless it was resumed from a cut, which stays kept. A Usage reserve also comes before a Session starts, but it is the Claude login's limit: when it refuses a Quick round or a fix round of work whose Session already ran, that work is kept and its Session resumed after the reset, as for a cut.

## Keep the login for unattended runs

Nightjar runs Claude Code as you, on your Claude login. A login can expire. When it does, Nightjar **pauses**: it leaves the labels as they were, and the terminal and `nightjar logbook 42` say how to sign in again. Run `claude auth login`, then start Nightjar again.

For a run nobody watches, such as `--watch` overnight, give Claude Code a long-lived token instead:

1. Make one:

   ```bash
   claude setup-token
   ```

2. On macOS, keep it in your Keychain. This asks for the token; paste it:

   ```bash
   security add-generic-password -a "$USER" -s claude-code-oauth-token -w
   ```

That is all on macOS: when `CLAUDE_CODE_OAUTH_TOKEN` is not set, Nightjar reads the token from this Keychain item itself, so it reaches the Sessions in any shell, including one an app starts without your `~/.zshrc`. A token you set yourself wins. On Linux, set it for Nightjar alone, for example with a function in your shell's startup file: `nightjar() { CLAUDE_CODE_OAUTH_TOKEN="<the token>" command nightjar "$@"; }`, or read the token from your own secret store there. Do not export it for every shell: the token wins over the login of every `claude` you start, so a profile you sign in with `CLAUDE_CONFIG_DIR` no longer picks the account.

Run `nightjar doctor`: it names the account the Sessions run as, and ends that line with "token from the Keychain" when it used the Keychain's. `--profile` (or `profile` in your settings) drops this token, does not read the Keychain, and uses that profile's folder. `--use-api-key` does not read the Keychain either. To sign a profile in again, run `CLAUDE_CONFIG_DIR=<its folder> claude auth login`. See [When the run pauses](limits.md#when-the-run-pauses).

## See what happened

```bash
nightjar logbook 42
```

prints every Session and decision on Feature 42, with the path of each Session's Transcript. `nightjar ui` shows the same at `/features/42`, where each Session links to its page, its Transcript drawn as the Coding agent's words and its Tool calls ([The Logbook](logbook.md)). When a Feature is stuck, `nightjar diagnose 42` prints its Case file, to paste into a conversation with Claude Code ([Troubleshooting](troubleshooting.md#still-stuck)). How well the factory has worked over the last weeks is the [Measures](ui.md#measures) tab of `nightjar ui`.

When a Feature is handed back because its Review still asks for changes, its page lists each **Open issue** (an issue the last Review raised that no Review round answered) with its axis and who should clear it, and says how many Review rounds ran, so you can see the loop stopped because they ran out. It then lists your choices, each with one line on what it starts: **Give the Go** (the page's one button), a reply in the Review thread first, fixing it by hand, or accepting the draft as it is. It also says when the draft conflicts or its branch changed after the Review, and what the last run cost. The Fleet row and Today's Your move card show the first Open issue. On the Logbook map, a Feedback round before such a hand-back stays "answered", since it answered what it was given; the Review after it says "changes: N Open issues", and the line that ends the Build names them. The full wording is in [The Logbook](logbook.md).

## When GitHub or the network drops

A build that stops because GitHub or the network could not be reached (a passing fault) is not left for you. Nightjar puts the Go back on and takes the Feature again on its own, 5 and then 15 minutes later, three tries in all. The Feature's Status note says **Paused** until the next try, and a comment names the fault and when it tries again.

In `nightjar ui`, a Feature waiting for a retry is not in **Your move**. **Running** shows it beside the Queue: its Cause (Passing fault), the fault's first line, the try that comes (`next try 2 of 3`) and a countdown. The Board's Queue shows the same line. If the third try fails the same way, the Feature gets `needs-info` and appears in Your move under **Passing fault**; give the Go again once the connection is back. The Feature's Logbook page lists each try. More detail: [Limits](limits.md#when-the-run-pauses) and [Troubleshooting](troubleshooting.md#a-feature-stopped-because-github-or-the-network-was-unreachable).


Next: [`nightjar ui`](ui.md)
