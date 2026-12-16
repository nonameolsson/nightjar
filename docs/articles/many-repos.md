# One Feature, many repos

Name the repo a Feature builds in, build in every repo of an Azure DevOps project or a GitHub owner with one run, and make the same change in many repos with a Sweep.

## Which repo a Feature builds in

A Feature may name the one repo it builds in with a `**Repo:**` line in its body, on a line of its own, in any case, with or without the bold:

```markdown
**Repo:** contoso/Fabrikam/fabrikam-app
```

The name is the repo as its Code host spells it: `owner/name` on GitHub, `organization/project/repo` on Azure Repos. The whole name, or its last parts (`project/repo`, or the repo's name alone), counts. A run builds a Feature whose line names its repo, and one with no line, as it always did. A run **skips** a Feature whose line names another repo: it says why (`skipped #12 …: its **Repo:** line names …, and this run builds in …`) and writes the reason to the Feature's Logbook, once for each run. The Feature keeps its Go and its Signals, and nothing is pushed or commented, so a run in that repo can build it. [`nightjar build 12`](reference/cli.md#nightjar-build) refuses such a Feature the same way, and [`nightjar doctor`](reference/cli.md#nightjar-doctor) lists it as `would skip`. A line that names no repo marks the Feature as needing info, as a bad `**Base:**` line does. [`nightjar doctor 12`](reference/cli.md#nightjar-doctor) says which repo Feature #12 names, or that it names none. A Code host module that names no repo skips nothing.

## One run, many repos (Azure Repos)

On Azure Repos, one run builds in every repo of its project, so a person who works across many repos keeps one clone and one [`nightjar --watch`](reference/cli.md#nightjar-build) open, not one per repo. The repo the run is started in is its **Home repo**: the run takes its Tracker, person, Signal names, `featureType` and trusted logins from the Home repo's `factory.json`.

- A Feature whose `**Repo:**` line names another repo of the project (`other-app`, `Fabrikam/other-app` or `contoso/Fabrikam/other-app`) is built there. The first time, the run clones that repo into `~/.nightjar/repos/contoso/Fabrikam/other-app`, from the Home repo's `origin` with the repo's name swapped in, so the same git login reaches it. The first time a run opens a repo, it reads the repo's name from Azure Repos and uses that spelling for the clone folder, `~/.nightjar/repos.json` and the ledger, so `**Repo:** Other-App` and `**Repo:** other-app` give one clone and one record. A line naming a repo the project does not have is not built: the Feature gets needs info and a comment saying why. Before each Feature it fetches the repo's default branch again. It cuts the Feature's branch in a worktree of that clone, runs that repo's own `setup` and check, and opens the draft pull request on that repo. [`nightjar doctor`](reference/cli.md#nightjar-doctor) lists such a Feature as `would build #12 … in contoso/Fabrikam/other-app`.
- That repo's own committed `factory.json` gives its check, `setup`, `ports`, Workflows, Model defaults, `gate`, the Pull-check, Conflict fix and Publish settings, and the [`codeHost.trustedChecks`](reference/factory-json.md#codehosttrustedchecks) whose failed statuses on its pull requests reach a Session. A repo with no committed `factory.json` is not built: the Feature gets needs info and a comment saying why, and no Ticket is started. The same happens, with a comment naming the setting, when that `factory.json` names another Tracker, organization, project, `featureType` or Signal names than the Home repo's, another `trusted` list (compared without regard to case or order; one left out differs from any list), or a Code host repo other than itself.
- While a Feature the run holds names another repo of the project, it **skips** a Feature with no `**Repo:**` line and says why, as it never guesses which repo is meant. A Feature counts as held while it has the Go and while the run is building it. Once that build ends, the next pass builds Features with no line in the Home repo again; the repos `~/.nightjar/repos.json` lists do not count, however many it holds. A line naming a repo of another project or organization is skipped as before.
- One `dailyUsd` holds across every repo: a Session starts only when the day's spend in all of them, plus the caps of the Sessions running in the other Slots, plus its own cap, fits under it. A pause (the day's limit, or the plan's usage limit) stops every Slot, whichever repo it came from. The Slots take Features from any repo, and a Feature is never in two Slots. A Slot claims the block of ports the `ports` of the repo its work runs in reserves, with that repo's count and variable names, or none when that repo sets no `ports`, whatever the Home repo sets; a Pull-check fix or Conflict fix claims the block of its draft's repo. When no such block is free, the work waits for one.
- Each repo keeps its own `.factory/`: the ledger, the Logbooks and `status.json` of a fetched repo sit in its clone. The Queue and Waiting on you stay in the Home repo's. The run records each repo it builds in, the Home repo included, in `~/.nightjar/repos.json`; a client lists them with [`readRepos()`](reference/package-run.md#readrepos) from `@nonameolsson/nightjar/run` and reads each with [`readRun(root)`](reference/package-run.md#readrun) (see [Read a run from your own code](client.md#read-every-repo)). [`nightjar ui`](reference/cli.md#nightjar-ui) and the terminal's live block still show the Home repo alone.
- With Pull checks, Conflict fix, Publish or Feedback rounds on, the run looks at the drafts of every repo it has fetched, each as its own `factory.json` sets them.

## One run for every repo of an owner (GitHub)

On GitHub, [`tracker.reach`](reference/factory-json.md#trackerreach) in the Home repo's `factory.json` says which repos one run is for ([ADR 0026](../adr/0026-on-github-a-feature-builds-in-the-repo-it-lives-in.md)):

```json
"tracker": { "type": "github", "reach": "owner" }
```

- `"repo"`, the default, is one run for the Home repo. Nothing changes.
- `"owner"` is one run for the repos of the Home repo's owner (a user or an organization). Only the Home repo's value counts: a `reach` in another repo's `factory.json` is not read. A value other than these two is refused at the config check, with the two it takes.

A run with `"owner"` builds in every repo of the owner that has committed its own `factory.json`, with no list to keep: a repo opts in by committing one.

- **Where a Feature builds.** A Feature may live in any repo of the owner and builds in the repo it lives in, so each team keeps its work in its own issues. A Feature with a `**Repo:**` line builds in the repo the line names instead (`other` or `o/other`), so a shared issues repo still works. A line naming a repo of another owner is skipped, with the reason naming both: `its **Repo:** line names p/elsewhere, which is not a repo of o, the owner this run builds in`. A Feature with no line is never skipped, however many repos the run builds in.
- **One list.** The run lists the Queue, Waiting on you and the Shelf across the owner in one call: your open issues with the Signal's label, in every repo of the owner. An Exploration still runs in the Home repo alone, and the run lists the issues of the login `gh` is signed in as, so an `assignee` in `config.json` naming another account finds none: sign `gh` in as that account instead.
- **How an issue is named.** An issue of the Home repo is `#12`, as before; one of another repo is `o/other#12`, in the run's lines, the Logbook, and the branch (`factory/o-other-12-…`).
- **Each repo.** The run fetches a repo the first time it builds there, into `~/.nightjar/repos/o/other`, from the Home repo's `origin` with the repo's name swapped in, and runs that repo's own `setup` and check, as on Azure Repos ([above](#one-run-many-repos-azure-repos)). The draft opens on the repo the Feature builds in. Its `Closes` lines name a Ticket of that repo as `#12` and one of another repo as `o/r#12`, so GitHub closes each on merge.
- **Agreement.** The repo's `factory.json` must name the Tracker `github`, the same Signal names, `trusted` list and [`branchPrefix`](reference/factory-json.md#branchprefix) as the Home repo's, and a `github` [`codeHost`](reference/factory-json.md#codehost) that is the repo itself (left out, it is). Its [`tracker.repo`](reference/factory-json.md#trackerrepo) may name another repo of the owner, and its `reach` is not read. A repo with no committed `factory.json`, or one that disagrees, gets the Feature handed back with needs info and a comment saying why, and nothing is built.
- **Trust.** A comment counts when the Home repo's `trusted` list names its author; with no list, when its author has write access to the repo the issue lives in.
- **Signal labels.** GitHub keeps labels per repo, so every repo that holds Features needs the Signal labels, and the run creates none. [`nightjar init`](reference/cli.md#nightjar-init) creates each one a repo lacks and leaves the rest as they are; run in another repo of the owner while the Home repo's run is building on this machine, it uses the Home repo's Signal names (see [`nightjar init` in full](init.md)). [`nightjar doctor`](reference/cli.md#nightjar-doctor), in a Home repo with `"owner"`, adds a `Signal labels` line: it reads every repo of the owner that is not archived, and for each with a committed `factory.json` checks the six Signal labels, without regard to case. With none missing it says so (`ok`); else it warns, listing each repo with the labels it lacks, so you know where to run `init`. Reading is all it does.
- **Limits.** One `dailyUsd` and one pause of your Claude login hold across every repo, as on Azure Repos.
- **The page.** [`nightjar ui`](ui.md) reads the Queue, Waiting on you and the Shelf through the same listing, so they hold your Features from every repo of the owner. A line of a Feature outside the Home repo names its repo after its title, in the muted ink; a line of a Home repo Feature is as before. Its id there is `o/other#12`, a link to that issue, and its detail panel and Logbook open as for any Feature, the Logbook read from the repo's clone once a run has built there.

An owner-wide run is one run like any other: it holds the run lock, `~/.nightjar/run.lock`, as every building run does (see [One run at a time](run.md#one-run-at-a-time)), so no second run on the machine, of this owner or another, starts beside it to race it to a Feature. Runs on two machines are guarded only by the working Signal, as before. [`nightjar doctor`](reference/cli.md#nightjar-doctor) says the reach on its `reach` line.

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

- For each listed repo that has no Feature under the Sweep, [`nightjar sweep`](reference/cli.md#nightjar-sweep) makes one Feature under it, titled `<Sweep title>: <repo>`. Its body is a `**Repo:**` line and the Sweep's spec (without the `**Repos:**` line). It gets its own copies of the Sweep's open Tickets in their Build order, with their blocking links, `**Model:**` and `**Effort:**` lines and ready Signal. A Ticket closed on the Sweep is not copied.
- Without [`--go`](reference/cli.md#nightjar-sweep) no Feature gets a Signal or an assignee. With [`--go`](reference/cli.md#nightjar-sweep), each Feature is made whole first, then assigned to you (the `assignee` of `config.json`, else the signed-in person) and given the Go, in your name; it refuses before it makes anything when the Tracker does not trust you (`trusted`).
- Run it again after you add a repo to the line and it makes only that repo's Feature. It **never edits** a Feature that exists, open or closed, so one that is mid-build, has answers or has a draft is never overwritten, and a change to the Sweep's spec does not reach the Features already made: edit them, or delete them and run the command again. A repo you take off the line keeps its Feature, and the command says so.
- From then on each Feature is an ordinary one, with its own Go, Signals, Status note and draft pull request, built by a run in its repo or by one run that builds in many ([above](#one-run-many-repos-azure-repos)). The Sweep itself is never built: a run does not look for it (it is not of `featureType`), and `nightjar <sweep id>` refuses it, as does a build of any Feature whose body has a `**Repos:**` line.
- An item that is not of the type one level above `featureType`, or that has no `**Repos:**` line, or no open Ticket, is refused with the reason, and nothing is made. If the Tracker fails part way, the command says what it made and exits 1; nothing is undone, and the Feature that failed stands as it is, so finish or delete it before you run the command again.
- A Tracker module makes Sweeps with `sweep`, `createFeatureUnder` and `sweeps` ([Custom Adapter modules](../custom-adapters.md)).

### A Sweep on GitHub

On GitHub, [`nightjar sweep`](reference/cli.md#nightjar-sweep) needs `"reach": "owner"` in the Home repo's `factory.json` ([One run for every repo of an owner](#one-run-for-every-repo-of-an-owner-github)), as it makes each Feature in its own repo; with `"repo"` it refuses and says so ([ADR 0026](../adr/0026-on-github-a-feature-builds-in-the-repo-it-lives-in.md)).

- **The Sweep.** Any issue of the owner with a `**Repos:**` line is a Sweep, in whichever repo it lives. Name one of the Home repo by its number, [`nightjar sweep 40`](reference/cli.md#nightjar-sweep), and one of another repo in full, [`nightjar sweep o/issues#40`](reference/cli.md#nightjar-sweep). Its sub-issues are its Tickets, but for those with a `**Repo:**` line, which are its Features: GitHub has no work item types, so that line is what tells them apart.
- **Each Feature lives in its repo.** The Feature for `api` is opened as an issue of `o/api` and made a sub-issue of the Sweep. Its copied Tickets are opened in `o/api` too, as its sub-issues, with their blocking links, so a run with `"reach": "owner"` builds the Feature in the repo it lives in.
- **Checks first.** Before it makes anything, the command reads every listed repo: it must be a repo of the owner that `gh`'s login can see and that is not archived, with a `factory.json` committed on its default branch and the six Signal labels ([`nightjar init`](reference/cli.md#nightjar-init) in that repo creates them). It also counts the sub-issues the Sweep would hold, its Tickets, open or closed, and its Features, made and to be made: GitHub holds at most 100 under one issue. When any check fails it makes nothing, exits 2, and lists each failure on a line of its own:

```text
nightjar: nothing was made for #40, which fails these checks:
  #40 would hold 102 sub-issues, its 99 Tickets and 3 Features, 2 more than the 100 the Tracker holds under one issue: split it into Sweeps of fewer repos or Tickets
  o/ghost: no such repo of o that gh's login can see
  o/docs: no factory.json committed on its default branch, so no run builds there; commit one
  o/api: lacks the Signal label factory-explore; run `nightjar init` in it
```

- **The rest holds as above.** Only a listed repo with no Feature under the Sweep gets one, none is rewritten, a closed Feature counts as its repo's, and a repo taken off the line keeps its Feature. A Sweep is never built: given the Go by mistake, a run hands it back with needs info and a comment saying it is a Sweep, and [`nightjar 40`](reference/cli.md#nightjar-build) refuses it.
