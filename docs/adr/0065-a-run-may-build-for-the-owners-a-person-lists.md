# A run may build for the owners a person lists

Nightjar is installed once for a person, but a run had to start inside a checkout, its **Home repo**, which gave it its Tracker, Signal names and `trusted` list (ADR 0022). On GitHub that run reached one owner (ADR 0026), and the run lock allows one building run per machine, so a person with repos under two owners had to stop one run to start the other.

So on GitHub a person may list the owners a run is for, in their own `config.json`:

```json
{ "owners": ["o", "p"] }
```

Such a run has no Home repo. It builds the person's Features in every repo of those owners that commits its own `factory.json`, and it does the same from whatever folder it is started in. Without `owners`, everything works as before, with a Home repo.

- **Each repo speaks for itself.** The repo a Feature lives in gives its Signal names, its `trusted` list and `issueStatus`. The repo it builds in gives the check, `setup`, Workflows, `ports` and `branchPrefix`. No setting is the run's, so none has to agree across repos, and these settings stay committed and reviewed. `tracker.reach` is not read.
- **Listing an owner is the person's consent.** A repo's `setup` and check run on the person's machine outside the sandbox (ADR 0005), so an issue assigned to the person in anyone else's repo builds nothing. Within a listed owner, a committed `factory.json` is still the repo's opt-in.
- **A Feature stays within its owner.** A `**Repo:**` line may name another repo of the owner the Feature lives under. One that names another owner's repo hands the Feature back with the reason, even when both owners are listed: the people trusted in one are not those trusted in the other.
- **The person's checkouts are left alone.** Every repo is fetched into `~/.nightjar/repos/`, and its `factory.json` is read from the default branch, never from a checkout with edits of its own. The run's own files (its status, its log, when it last looked for merges) go under `~/.nightjar/`.
- **An issue has its full name.** Nightjar always writes `owner/name#N`. A person may type `N` alone inside a checkout of a listed owner's repo, where it is that repo's issue. Anywhere else a bare number is refused, with the full form.
- **Commands work from any folder.** `build`, `explore`, `sweep`, `ui`, `mcp`, `logbook`, `diagnose`, `doctor` and `preflight` need no checkout. `create`, `survey`, `retro`, `intake` and `repair-ledger` work on one repo: the one `--repo owner/name` names, else the checkout's. Either way they work on Nightjar's own clone of it, where its runs are recorded, and print which copy they read. `init` still needs a checkout, as it writes files the person commits.
- **The page treats repos as equals.** `nightjar ui` shows the whole run, and lists first the repos with the most that needs the person.
- **One login, one day's limit.** `profile`, `dailyUsd` and the Pause are the run's, across every owner, as they are across repos (ADR 0022, ADR 0019).

This amends ADR 0022 and ADR 0026, whose Home repo and agreement check now hold only for a run without `owners`, and ADR 0037, as each repo's drafts are listed under its own prefixes.

## Considered Options

- **A `home` key in `config.json` that names one checkout.** Rejected: it does little more than a shell alias that starts Nightjar in the right folder, and a run still builds for one owner.
- **The Signal names and `trusted` list in the person's `config.json`.** Rejected: they would no longer be committed or reviewed, and two people on one team could differ.
- **Every repo where the person is assigned an issue.** Rejected: anyone could assign them an issue and so run code on their machine.
- **A `profile` and a `dailyUsd` per owner.** Rejected for now: a Pause and the day's limit would each have to be kept per owner, and nobody has needed owners billed apart.
- **The one-repo commands read the code from the person's checkout, and the history from the clone.** Rejected: `survey` and `intake` would see work not merged yet, but one command would mix two versions of a repo, and its answer would depend on the folder it is run in.
- **Azure DevOps as well.** Rejected for now: its work items belong to a project, not to a repo, so no repo speaks for a Feature that names none. It keeps its Home repo, and one run does not mix the two.

## Consequences

- A change to a repo's `factory.json` counts only once it is on the default branch.
- A repo that a run built in from a checkout before has two roots with a `.factory/`. Both stay readable as that one repo's, and both count towards `dailyUsd`. A branch that was never pushed stays in the old checkout, and a build does not find it there.
- An Exploration runs in the repo its issue lives in, not in a Home repo.
- A Nightjar App belongs to one owner (ADR 0051) and `config.json` names one, so a run with an App and more than one owner refuses to start, and says why. One App per owner is separate work.
