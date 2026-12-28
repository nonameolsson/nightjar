# On GitHub a Feature builds in the repo it lives in

ADR 0022 lets one run build in many repos, and ADR 0023 makes a change for many repos a Sweep, both for Azure DevOps, where Boards is one place for a project's work and every Feature names its repo in a `**Repo:**` line. GitHub keeps issues in each repo. Agents built on GitHub work in the issue's own repo; agents built on a shared tracker take the repo from a hint in the issue.

So on GitHub a Feature may live in any repo of the Home repo's owner and builds in the repo it lives in, unless its `**Repo:**` line names another, which keeps a shared issues repo working. This holds only where the Home repo's `factory.json` sets `tracker.reach` to `"owner"`; the default, `"repo"`, builds in the Home repo alone, as before. The run lists the person's Features across the owner in one call; through a Nightjar App (ADR 0051), which GitHub gives no such list, it reads each repo the App is installed on. A repo opts in by committing its own `factory.json`, which must agree with the Home repo's on the Tracker type, the owner and the Signal names, and name the repo itself as its Code host. One run builds on a machine at a time, by the run lock of ADR 0022, so no second run races an owner-wide one to a Feature. A comment is trusted by the Home repo's `trusted` list, else by write access to the repo the issue lives in. `nightjar init` creates the Signal labels in each repo; the run creates none.

A Sweep on GitHub is any open issue of the owner with a `**Repos:**` line. `nightjar sweep` makes each repo's Feature in that repo, as a sub-issue of the Sweep, with a `**Repo:**` line, which is what tells a Feature under the Sweep from one of its Tickets, as GitHub has no work item types. It checks every listed repo, and GitHub's cap of 100 sub-issues per parent, before it makes anything.

## Considered Options

- **One shared Tracker repo, every Feature naming its repo** (the Azure DevOps shape). Rejected: a team's work leaves its own repo's issues, and GitHub-native agents work where the issue lives.
- **Each repo's own issues only, no `**Repo:**` line.** Rejected: a shared issues repo for cross-cutting work would no longer build.
- **An allowlist of repos a run may reach.** Rejected: a committed `factory.json` is already each repo's opt-in, and a list is one more thing to keep for each new repo.
- **A label marking a Sweep.** Rejected: two marks to keep in step; the `**Repos:**` line is what `nightjar sweep` reads anyway.
- **Making the claim safe across runs instead of a lock.** Rejected for now: an extra Tracker read per claim, and GitHub's label writes are not atomic.

## Consequences

This amends ADR 0022: on GitHub with `reach: "owner"`, a Feature needs no `**Repo:**` line to build in its own repo. It amends ADR 0023: on GitHub a Sweep's Features live in their own repos, and a Sweep is limited by GitHub to 100 sub-issues, its Tickets and Features together. Every repo that holds Features carries the Signal labels. Runs on two machines are guarded only by the working Signal, as before.
