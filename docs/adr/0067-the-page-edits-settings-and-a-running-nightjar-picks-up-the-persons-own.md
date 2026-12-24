# The page edits settings, and a running Nightjar picks up the person's own

A person changed how Nightjar works by editing two JSON files by hand: their own `config.json`, and the repo's committed `factory.json`. A wrong value showed only when a run refused to start, and a run read both files once, so raising the Daily limit of a paused run meant stopping it and starting it again.

So `nightjar ui` has a Settings page for both, and a running Nightjar rereads the person's own file. The files stay the storage: the command line, unattended runs and teammates read them as before, and a person may still edit them by hand. The two are saved in two ways, because they belong to different people.

- **Your settings are written to `config.json` at once.** They are the person's own, on their own machine. A file changed since the page was drawn is never overwritten.
- **Repo settings are saved as a draft pull request.** `factory.json` is shared, and holds commands Nightjar runs outside the sandbox (ADR 0005), so a change is reviewed like any code. A second save goes into the open one, unless someone else pushed to its branch. Nightjar still never touches the person's checkout: where a run reads its Home repo's checkout, the page says to pull and restart after the merge.
- **A run rereads your settings before it takes new work and while it is Paused.** Work in progress finishes under a lowered limit, because stopping it would throw away what it spent. A flag on the command line still wins. A file that no longer loads leaves the last good settings in force, with a warning, so a typo does not stop a night's work.
- **Who a run is for changes only at a restart.** The Claude login (`profile`), `assignee`, `app` and `owners` (ADR 0065) decide whose work a run does, as whom, and whose code runs on the machine.
- **Through the `--allow-host` name, only limits and pace can be changed.** The page has no sign-in (ADR 0031), but whoever the network lets through can already give the Go, which spends money. A person away from their desk is the one most likely to need to raise a limit. `profile`, `assignee`, `app`, `owners`, `useOverage` and every Repo setting stay read-only there: they decide who Nightjar acts as, what is billed past the plan, and which commands run.

## Considered Options

- **A store of Nightjar's own in place of the files.** Rejected: `factory.json` is committed and reviewed with the repo, and every command and client reads it.
- **Write `factory.json` in the checkout.** Rejected: it leaves an uncommitted change in a checkout Nightjar has never touched, and skips the review.
- **Read-only through `--allow-host`.** Rejected: it guards less than it seems to, since the Go is already open there, and it takes the page away when it is most useful.
- **Reread everything, login and owners included.** Rejected: a run would change whose work it does halfway through, with Features taken under the old answer.
- **End the running Sessions when a limit is lowered.** Rejected: Stop on the Fleet does that, for one Build, when the person asks.

## Consequences

- This widens ADR 0021 and ADR 0054: the page also writes the person's `config.json`, and pushes a branch and opens a pull request on the Code host.
- A settings pull request's branch stays outside the repo's `branchPrefix`, so no pass over Nightjar's drafts takes it as a Feature's.
- The Daily limit's Pause must end when the limit is raised, not only at midnight.
- A Pause on paid overage ends when `useOverage` is turned on, as its words ask the person to do, and the run then spends billed overage. One whose paid overage is itself used up waits for the reset.
