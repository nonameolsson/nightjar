# One Feature, many repos

The same change is due in fifty repos, or your Tracker serves several. A [Feature](learn/features-and-tickets.md) builds in one repo, so this page shows how to choose that repo, how to build in many repos from one [run](learn/one-build.md), and how to make one change in many repos with a Sweep.

## Which repo a Feature builds in

Add a `**Repo:**` line to the Feature's body:

```markdown
**Repo:** contoso/Fabrikam/fabrikam-app
```

Name the repo as its Code host spells it: `owner/name` on GitHub, `organization/project/repo` on Azure Repos. The last part alone (`fabrikam-app`) also works.

A Feature with no line builds in the repo the run is in. A run in another repo skips the Feature and says why: it keeps its Go, so the right run still builds it. [`nightjar doctor 12`](reference/cli.md#nightjar-doctor) says which repo Feature #12 names.

## One run, many repos (Azure Repos)

On Azure Repos, one run builds in every repo of its project. Keep one clone and one [`nightjar --watch`](reference/cli.md#nightjar-build) open, in the repo you start from: the **Home repo**.

A Feature whose `**Repo:**` line names another repo of the project builds there. The first time, the run clones that repo into `~/.nightjar/repos/`, using the same git login. It runs that repo's own `setup` and check, and opens the draft pull request on it.

## One run for every repo of an owner (GitHub)

On GitHub, set [`tracker.reach`](reference/factory-json.md#trackerreach) in the Home repo's `factory.json`:

```json
"tracker": { "type": "github", "reach": "owner" }
```

- `"repo"`, the default, is one run for the Home repo.
- `"owner"` is one run for every repo of the Home repo's owner, a user or an organization.

With `"owner"`, a Feature builds in the repo its issue lives in, so each team keeps its work in its own issues. A `**Repo:**` line still sends it elsewhere, so a shared issues repo works too. The run's lines name an issue of another repo `o/other#12`.

On the page, every Feature's id then starts with its repo's name, such as `app#7` and `other#12`. The Home repo's Features do too.

With a [Nightjar App](nightjar-app.md), the run sees the repos the App is installed on, so install it on each repo that holds Features.

GitHub keeps labels per repo. Run [`nightjar init`](reference/cli.md#nightjar-init) in each repo that holds Features, to create its Signal labels. [`nightjar doctor`](reference/cli.md#nightjar-doctor) in the Home repo lists each repo that still lacks one.

## What each repo needs

A repo takes part once it commits its own `factory.json`. That file gives the repo's check, `setup`, `ports` and Workflows.

It must agree with the Home repo's on how Features are found and trusted:

- the Tracker, and on Azure DevOps the organization, project and `featureType`;
- the Signal names and the [`trusted`](reference/factory-json.md#trusted) list;
- on GitHub, the [`branchPrefix`](reference/factory-json.md#branchprefix).

A Feature for a repo with no `factory.json`, or one that disagrees, is handed back with [`needs-info`](reference/signals.md#needs-info) and a comment naming the setting. Nothing is built.

Your daily limit and a pause hold across every repo. [`nightjar ui`](reference/cli.md#nightjar-ui) shows the Home repo's run; on GitHub with `"owner"`, its lists hold your Features from every repo. A program reads every repo's run with [`readRepos()`](reference/package-run.md#readrepos) ([Read a run from your own code](client.md#read-every-repo)).

## One change for many repos: a Sweep

To make the same change in many repos, write it once as a **Sweep**. Nightjar makes one Feature per repo from it.

A Sweep holds the spec, a `**Repos:**` line, and the Tickets every repo gets as its children. On Azure DevOps Boards it is the work item type one level above your Features, such as an Epic. On GitHub it is any issue of the owner.

```markdown
Replace the print calls with the logger.

**Repos:** fabrikam-app, other-app, contoso/Fabrikam/third-app
```

```bash
nightjar sweep 40
```

This makes one Feature per repo, with no Signal, so you can read them first. With [`--go`](reference/cli.md#nightjar-sweep) it also assigns each Feature to you and gives it the Go.

- Each Feature gets a copy of the Sweep's spec and its open Tickets, and from then on is an ordinary Feature.
- Run it again after you add a repo to the line, and it makes only that repo's Feature. A repo you take off the line keeps its Feature.
- It never edits a Feature it made: to change one, edit it yourself.
- The Sweep itself is never built.

If the Tracker fails part way, the command says what it made and exits 1. Finish or delete the Feature that failed, then run it again.

### A Sweep on GitHub

On GitHub, [`nightjar sweep`](reference/cli.md#nightjar-sweep) needs `"reach": "owner"`, as it opens each Feature as an issue in its own repo. Name a Sweep in another repo in full: [`nightjar sweep o/issues#40`](reference/cli.md#nightjar-sweep).

Before it makes anything, it checks every listed repo. When a check fails it makes nothing, and lists what to fix:

```text
nightjar: nothing was made for #40, which fails these checks:
  #40 would hold 102 sub-issues, its 99 Tickets and 3 Features, 2 more than the 100 the Tracker holds under one issue: split it into Sweeps of fewer repos or Tickets
  o/ghost: no such repo of o that gh's login can see
  o/docs: no factory.json committed on its default branch, so no run builds there; commit one
  o/api: lacks the Signal label factory-explore; run `nightjar init` in it
```

A custom Tracker makes Sweeps as [Custom Adapter modules](../custom-adapters.md) describes.
