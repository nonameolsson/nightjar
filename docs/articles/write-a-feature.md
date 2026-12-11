# Write a Feature

Turn an idea into a Feature that Nightjar can build without asking you anything.

A good Feature is a short spec and a few small Tickets. Each Ticket is something that can be built and checked on its own, in one commit.

## The easy way: one file

Write the whole Feature as one Markdown file, then let Nightjar put it on your Tracker.

1. Write the file, for example `plans/dark-mode.md`:

   ```markdown
   # Add a dark mode toggle

   People use the app at night and the white page is too bright.
   Add a toggle on the settings page that switches to a dark theme
   and remembers the choice.

   ## Ticket 1: Add a dark theme

   Add dark colours beside the light ones, picked by a class on <body>.

   ### Acceptance criteria

   - [ ] every page reads its colours from the theme
   - [ ] the class `theme-dark` on <body> switches every colour

   ## Ticket 2: Add the toggle to settings

   **Blocked by:** 1

   A switch on the settings page that turns the dark theme on and off.

   ### Acceptance criteria

   - [ ] the switch turns dark mode on and off
   - [ ] the choice is still there after a reload
   ```

   The rules are few:
   - The first line is `# ` and the Feature's title. Everything before the first Ticket is the spec.
   - Each Ticket starts with `## Ticket N: Title`, numbered in the order to build them.
   - Every Ticket has an `Acceptance criteria` checklist. This is what the Coding agent builds to and the review checks against.
   - `**Blocked by:** 1` makes a Ticket wait for Ticket 1.
   - `**Workflow:** bug`, in the spec, builds the Feature on that Workflow from `factory.json` ([Workflows](workflows.md)); leave it out for the repo's `defaultWorkflow`, if it has one.

2. See what it would make, without making anything:

   ```bash
   nightjar create --dry-run plans/dark-mode.md
   ```

   Its first line names the Workflow the Feature builds on, its own or the default (`would make the Feature Dark mode, on the Workflow bug`), and each Ticket's line names its model, effort and Takes. A `**Workflow:**` line that names no Workflow in `factory.json` is refused, here and by `create`, before anything is made. Outside a checkout with a `factory.json`, it names the line as written, unchecked.

3. Make it:

   ```bash
   nightjar create plans/dark-mode.md
   ```

   It makes the Feature (with no Signal) and each Ticket (with the ready Signal, linked to its blockers), and prints their numbers. It works with GitHub Issues, with Azure DevOps Boards once `tracker.ticketType` is set, and with a Tracker module that makes Features ([Custom Adapter modules](../custom-adapters.md)).

4. Check it before you give the Go:

   ```bash
   nightjar doctor 42
   ```

   with your Feature's number in place of `42`. Each Ticket prints `ok`, or what it lacks.

## By hand on the Tracker

You can also write it straight on GitHub:

1. Open an issue for the Feature, with the spec in its body.
2. Add each Ticket as a **sub-issue**, with acceptance criteria in its body.
3. Link Tickets that must wait with **blocked by**.
4. Put the label `ready-for-agent` on each Ticket.

On Azure DevOps, Tickets are **child** work items, and waiting is a **Predecessor** link. Every step, on both, is in [The Go](the-go.md).

## Small job? Use a lone issue

An issue with no sub-issues is built as a Feature of one Ticket. Put the acceptance criteria in its body and give it the Go. No ready label needed. (GitHub only for now; see [A lone issue](the-go.md#a-lone-issue).)

## Optional lines

Put these on a line of their own in a body:

| Line                     | Where   | What it does                                        |
| ------------------------ | ------- | --------------------------------------------------- |
| `**Model:** opus`        | Ticket  | Build this Ticket on a stronger model               |
| `**Effort:** high`       | Ticket  | Have the agent think harder on this Ticket          |
| `**Takes:** 3`           | Ticket  | Build a hard Ticket 2 to 4 times and keep the best green Take; `**Takes:** opus, sonnet` builds one on each model ([the Ticket contract](../ticket-contract.md)) |
| `**Workflow:** bug`      | Feature | Add a Workflow's Steps to this build ([Workflows](workflows.md)) |

## Tips

- **Small Tickets build better.** If a Ticket needs "and" twice in its title, split it.
- **Write acceptance criteria you could check yourself.** "Works well" can't be checked. "The choice is still there after a reload" can.
- **Name how a missing tool is installed.** A Feature that needs a tool not in `node_modules`, such as Playwright, must say in its spec how it is installed (for example, `npm install --save-dev playwright` and `npx playwright install chromium`). The build runs only the commands `factory.json` allows, so a tool nobody installed is a failure, not a guess.
- **Keep work that depends on each other in one Feature.** A Ticket blocked by another Feature's Ticket waits until that Feature's pull request is merged. Put that link on the Ticket that needs the other work, not on the Feature: Nightjar reads only a Ticket's links, so a Feature blocked by another Feature builds at once.
- **In Claude Code**, the `/nightjar:feature` skill writes the file with you and runs `nightjar create`. Without the plugin, `nightjar init` offers to copy it into `.claude/skills` ([The Nightjar skills](#the-nightjar-skills)).
- **Your agent already knows these rules.** `nightjar init` adds a short Nightjar section to your `AGENTS.md` or `CLAUDE.md`, after asking, so an agent files work with `nightjar create` and leaves the Go to you ([The agent file](first-feature.md#the-agent-file)).

## Which repo a Feature builds in

A Feature may name the one repo it builds in with a `**Repo:**` line in its body, on a line of its own, in any case, with or without the bold:

```markdown
**Repo:** contoso/Fabrikam/fabrikam-app
```

The name is the repo as its Code host spells it: `owner/name` on GitHub, `organization/project/repo` on Azure Repos. The whole name, or its last parts (`project/repo`, or the repo's name alone), counts. A run builds a Feature whose line names its repo, and one with no line, as it always did. A run **skips** a Feature whose line names another repo: it says why (`skipped #12 …: its **Repo:** line names …, and this run builds in …`) and writes the reason to the Feature's Logbook, once for each run. The Feature keeps its Go and its Signals, and nothing is pushed or commented, so a run in that repo can build it. `nightjar build 12` refuses such a Feature the same way, and `nightjar doctor` lists it as `would skip`. A line that names no repo marks the Feature as needing info, as a bad `**Base:**` line does. `nightjar doctor 12` says which repo Feature #12 names, or that it names none. A Code host module that names no repo skips nothing.

## One run, many repos (Azure Repos)

On Azure Repos, one run builds in every repo of its project, so a person who works across many repos keeps one clone and one `nightjar --watch` open, not one per repo. The repo the run is started in is its **Home repo**: the run takes its Tracker, person, Signal names, `featureType` and trusted logins from the Home repo's `factory.json`.

- A Feature whose `**Repo:**` line names another repo of the project (`other-app`, `Fabrikam/other-app` or `contoso/Fabrikam/other-app`) is built there. The first time, the run clones that repo into `~/.nightjar/repos/contoso/Fabrikam/other-app`, from the Home repo's `origin` with the repo's name swapped in, so the same git login reaches it. Before each Feature it fetches the repo's default branch again. It cuts the Feature's branch in a worktree of that clone, runs that repo's own `setup` and check, and opens the draft pull request on that repo. `nightjar doctor` lists such a Feature as `would build #12 … in contoso/Fabrikam/other-app`.
- That repo's own committed `factory.json` gives its check, `setup`, Workflows, Model defaults, `gate`, the Pull-check, Conflict fix and Publish settings, and the `codeHost.trustedChecks` whose failed statuses on its pull requests reach a Session. A repo with no committed `factory.json` is not built: the Feature gets needs info and a comment saying why, and no Ticket is started. The same happens, with a comment naming the setting, when that `factory.json` names another Tracker, organization, project, `featureType` or Signal names than the Home repo's, another `trusted` list (compared without regard to case or order; one left out differs from any list), or a Code host repo other than itself.
- Once the run builds in more than one repo, it **skips** a Feature with no `**Repo:**` line and says why, as it never guesses which repo is meant. A run that has only ever built in its Home repo builds such a Feature there, as before. A line naming a repo of another project or organization is skipped as before.
- One `dailyUsd` holds across every repo: a Session starts only when the day's spend in all of them, plus the caps of the Sessions running in the other Slots, plus its own cap, fits under it. A pause (the day's limit, or the plan's usage limit) stops every Slot, whichever repo it came from. The Slots take Features from any repo, and a Feature is never in two Slots.
- Each repo keeps its own `.factory/`: the ledger, the Logbooks and `status.json` of a fetched repo sit in its clone. The Queue and Waiting on you stay in the Home repo's. The run records each repo it builds in, the Home repo included, in `~/.nightjar/repos.json`; a client lists them with `readRepos()` from `@nonameolsson/nightjar/run` and reads each with `readRun(root)`. `nightjar ui` and the terminal's live block still show the Home repo alone.
- With Pull checks, Conflict fix, Publish or Feedback rounds on, the run looks at the drafts of every repo it has fetched, each as its own `factory.json` sets them.

## One run for every repo of an owner (GitHub)

On GitHub, `tracker.reach` in the Home repo's `factory.json` says which repos one run is for ([ADR 0026](../adr/0026-on-github-a-feature-builds-in-the-repo-it-lives-in.md)):

```json
"tracker": { "type": "github", "reach": "owner" }
```

- `"repo"`, the default, is one run for the Home repo. Nothing changes, and the run takes no lock.
- `"owner"` is one run for the repos of the Home repo's owner (a user or an organization). Only the Home repo's value counts: a `reach` in another repo's `factory.json` is not read. A value other than these two is refused at the config check, with the two it takes.

A run with `"owner"` builds in every repo of the owner that has committed its own `factory.json`, with no list to keep: a repo opts in by committing one.

- **Where a Feature builds.** A Feature may live in any repo of the owner and builds in the repo it lives in, so each team keeps its work in its own issues. A Feature with a `**Repo:**` line builds in the repo the line names instead (`other` or `o/other`), so a shared issues repo still works. A line naming a repo of another owner is skipped, with the reason naming both: `its **Repo:** line names p/elsewhere, which is not a repo of o, the owner this run builds in`. A Feature with no line is never skipped, however many repos the run builds in.
- **One list.** The run lists the Queue, Waiting on you and the Shelf across the owner in one call: your open issues with the Signal's label, in every repo of the owner. An Exploration still runs in the Home repo alone, and the run lists the issues of the login `gh` is signed in as.
- **How an issue is named.** An issue of the Home repo is `#12`, as before; one of another repo is `o/other#12`, in the run's lines, the Logbook, and the branch (`factory/o-other-12-…`).
- **Each repo.** The run fetches a repo the first time it builds there, into `~/.nightjar/repos/o/other`, from the Home repo's `origin` with the repo's name swapped in, and runs that repo's own `setup` and check, as on Azure Repos ([above](#one-run-many-repos-azure-repos)). The draft opens on the repo the Feature builds in. Its `Closes` lines name a Ticket of that repo as `#12` and one of another repo as `o/r#12`, so GitHub closes each on merge.
- **Agreement.** The repo's `factory.json` must name the Tracker `github`, the same Signal names, `trusted` list and `branchPrefix` as the Home repo's, and a `github` `codeHost` that is the repo itself (left out, it is). Its `tracker.repo` may name another repo of the owner, and its `reach` is not read. A repo with no committed `factory.json`, or one that disagrees, gets the Feature handed back with needs info and a comment saying why, and nothing is built.
- **Trust.** A comment counts when the Home repo's `trusted` list names its author; with no list, when its author has write access to the repo the issue lives in.
- **Signal labels.** GitHub keeps labels per repo, so every repo that holds Features needs the Signal labels, and the run creates none. `nightjar init` creates each one a repo lacks and leaves the rest as they are; run in another repo of the owner while the Home repo's run holds the owner, it uses the Home repo's Signal names (see [`nightjar init` in full](first-feature.md#nightjar-init-in-full)). `nightjar doctor`, in a Home repo with `"owner"`, adds a `Signal labels` line: it reads every repo of the owner that is not archived, and for each with a committed `factory.json` checks the six Signal labels, without regard to case. With none missing it says so (`ok`); else it warns, listing each repo with the labels it lacks, so you know where to run `init`. Reading is all it does.
- **Limits.** One `dailyUsd` and one pause of your Claude login hold across every repo, as on Azure Repos.
- **The page.** [`nightjar ui`](ui.md) reads the Queue, Waiting on you and the Shelf through the same listing, so they hold your Features from every repo of the owner. A line of a Feature outside the Home repo names its repo after its title, in the muted ink; a line of a Home repo Feature is as before. Its id there is `o/other#12`, a link to that issue, and its detail panel and Logbook open as for any Feature, the Logbook read from the repo's clone once a run has built there.

A run with `"owner"` takes a lock for the owner, a file under `~/.nightjar/locks/` that holds the run's pid and its Home repo, and gives it back when the run ends. A second `"owner"` run on the same machine for the same owner refuses to start and names the run that holds the owner (its Home repo and pid); a run for another owner starts. A lock whose process has died, as after a crash or a kill, is taken over. The lock guards one machine: runs on two machines are guarded only by the working Signal, as before. `nightjar doctor` says the reach on its `reach` line.

## One change for many repos: a Sweep

A Feature builds in exactly one repo, so the same change for fifty repos is fifty Features. Write it once as a **Sweep** and let Nightjar make them ([ADR 0023](../adr/0023-a-sweep-is-one-feature-per-repo.md)). On Azure DevOps Boards a Sweep is a work item of the type one level above `featureType` on the project's backlog (an Epic over Features); on GitHub it is any issue of the owner ([below](#a-sweep-on-github)). It holds the spec in its body, a `**Repos:**` line listing the repos, and the Tickets every repo gets as its children:

```markdown
Replace the print calls with the logger.

**Repos:** fabrikam-app, other-app, contoso/Fabrikam/third-app
```

The repos are separated by commas or spaces and named as a `**Repo:**` line names one. Then:

```bash
nightjar sweep 40          # makes the Features, which carry no Signal: read them first
nightjar sweep 40 --go     # also assigns each new Feature to you and gives it the Go
```

- For each listed repo that has no Feature under the Sweep, `nightjar sweep` makes one Feature under it, titled `<Sweep title>: <repo>`. Its body is a `**Repo:**` line and the Sweep's spec (without the `**Repos:**` line). It gets its own copies of the Sweep's open Tickets in their Build order, with their blocking links, `**Model:**` and `**Effort:**` lines and ready Signal. A Ticket closed on the Sweep is not copied.
- Without `--go` no Feature gets a Signal or an assignee. With `--go`, each Feature is made whole first, then assigned to you (the `assignee` of `config.json`, else the signed-in person) and given the Go, in your name; it refuses before it makes anything when the Tracker does not trust you (`trusted`).
- Run it again after you add a repo to the line and it makes only that repo's Feature. It **never edits** a Feature that exists, open or closed, so one that is mid-build, has answers or has a draft is never overwritten, and a change to the Sweep's spec does not reach the Features already made: edit them, or delete them and run the command again. A repo you take off the line keeps its Feature, and the command says so.
- From then on each Feature is an ordinary one, with its own Go, Signals, Status note and draft pull request, built by a run in its repo or by one run that builds in many ([above](#one-run-many-repos-azure-repos)). The Sweep itself is never built: a run does not look for it (it is not of `featureType`), and `nightjar <sweep id>` refuses it, as does a build of any Feature whose body has a `**Repos:**` line.
- An item that is not of the type one level above `featureType`, or that has no `**Repos:**` line, or no open Ticket, is refused with the reason, and nothing is made. If the Tracker fails part way, the command says what it made and exits 1; nothing is undone, and the Feature that failed stands as it is, so finish or delete it before you run the command again.
- A Tracker module makes Sweeps with `sweep`, `createFeatureUnder` and `sweeps` ([Custom Adapter modules](../custom-adapters.md)).

### A Sweep on GitHub

On GitHub, `nightjar sweep` needs `"reach": "owner"` in the Home repo's `factory.json` ([One run for every repo of an owner](#one-run-for-every-repo-of-an-owner-github)), as it makes each Feature in its own repo; with `"repo"` it refuses and says so ([ADR 0026](../adr/0026-on-github-a-feature-builds-in-the-repo-it-lives-in.md)).

- **The Sweep.** Any issue of the owner with a `**Repos:**` line is a Sweep, in whichever repo it lives. Name one of the Home repo by its number, `nightjar sweep 40`, and one of another repo in full, `nightjar sweep o/issues#40`. Its sub-issues are its Tickets, but for those with a `**Repo:**` line, which are its Features: GitHub has no work item types, so that line is what tells them apart.
- **Each Feature lives in its repo.** The Feature for `api` is opened as an issue of `o/api` and made a sub-issue of the Sweep. Its copied Tickets are opened in `o/api` too, as its sub-issues, with their blocking links, so a run with `"reach": "owner"` builds the Feature in the repo it lives in.
- **Checks first.** Before it makes anything, the command reads every listed repo: it must be a repo of the owner that `gh`'s login can see and that is not archived, with a `factory.json` committed on its default branch and the six Signal labels (`nightjar init` in that repo creates them). It also counts the sub-issues the Sweep would hold, its Tickets, open or closed, and its Features, made and to be made: GitHub holds at most 100 under one issue. When any check fails it makes nothing, exits 2, and lists each failure on a line of its own:

```
nightjar: nothing was made for #40, which fails these checks:
  #40 would hold 102 sub-issues, its 99 Tickets and 3 Features, 2 more than the 100 the Tracker holds under one issue: split it into Sweeps of fewer repos or Tickets
  o/ghost: no such repo of o that gh's login can see
  o/docs: no factory.json committed on its default branch, so no run builds there; commit one
  o/api: lacks the Signal label factory-explore; run `nightjar init` in it
```

- **The rest holds as above.** Only a listed repo with no Feature under the Sweep gets one, none is rewritten, a closed Feature counts as its repo's, and a repo taken off the line keeps its Feature. A Sweep is never built: given the Go by mistake, a run hands it back with needs info and a comment saying it is a Sweep, and `nightjar 40` refuses it.

## The Nightjar skills

This repo is a Claude Code plugin marketplace. Its `nightjar` plugin holds three skills:

- `/nightjar:feature` writes the Feature file from an idea agreed in the conversation and runs `nightjar create`; it needs no other skill. It recommends a Workflow from `factory.json`, or the default, and a model and effort for each Ticket that needs other than the repo's, and writes those lines on your OK.
- `/nightjar:setup` walks first use in Claude Code by driving `nightjar init`, `create`, `doctor` and `--once`, and never gives the Go itself.
- `/nightjar:diagnose 42` finds why Feature 42 is stuck: on the machine that builds it runs `nightjar diagnose 42` and reads the [Case file](troubleshooting.md#diagnose-a-stuck-feature-nightjar-diagnose) by its sections, and in a cloud session, which cannot reach that machine, it asks you to run `nightjar diagnose 42 --out case-file.md` and paste the file. It answers with the cause, the section that shows it, the fix, and the Signals to hand the Feature back with.

Install them from inside Claude Code:

```
/plugin marketplace add nonameolsson/nightjar
/plugin install nightjar@nightjar
```

The plugin also starts [`nightjar mcp`](going-further.md#talk-to-nightjar-from-claude-code-nightjar-mcp) in the repo each session opens, so you can ask what Nightjar builds without `claude mcp add`. It needs `nightjar` on your `PATH`; in a folder that is not a git checkout the server does not start, and Claude Code lists it as failed.

To load it from the installed package instead, without the marketplace: `claude --plugin-dir "$(npm root -g)/@nonameolsson/nightjar/plugin/nightjar"`. With Nightjar as a dev dependency, the package is at `node_modules/@nonameolsson/nightjar` instead.

Without the plugin, `nightjar init --skills` copies the three skills into the repo's `.claude/skills`, as `nightjar-feature`, `nightjar-setup` and `nightjar-diagnose`. It asks nothing, writes no `factory.json`, and keeps a skill that is there already:

```bash
nightjar init --skills
```

A person at a terminal need not find that flag: when `nightjar init` sets up a new repo, its tour asks once, before the first Feature, whether to copy the same three skills, and keeps a skill that is there already. Answer no and `.claude/skills` is left as it is. `--yes`, piped answers, `--no-tour` and `--dry-run` do not ask and copy nothing, and neither does a run that keeps an existing `factory.json`; at a terminal, `--dry-run` says the tour would offer them.

More detail: [the Ticket contract](../ticket-contract.md).

Next: [Make Features from Sources](sources.md)
