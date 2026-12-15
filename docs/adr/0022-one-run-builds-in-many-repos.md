# One run builds in many repos

A run served the one repo it was started in, and two runs in two repos on one Claude login shared only the usage limit's Pause (docs/adr/0019): each kept its own `dailyUsd` and its own Slots (docs/adr/0008). A person whose work spans many repos (a Sweep over fifty microservices) would need a clone and a running `nightjar` in each, all drawing on one login with nothing holding the day's spend.

So one run per person on the machine now builds in many repos. Its Slots take Features from any repo; when a Feature's `**Repo:**` line names a repo the run has not built in, the run fetches it into `~/.nightjar/` and builds it in a worktree there, under that repo's own committed `factory.json` for its check, setup and Workflows. A repo with no committed `factory.json` is not built, and the Feature is handed back with the reason. The run keeps one `dailyUsd` for the login, across every repo, as ADR 0008 already does across Slots, and its usage-limit Pause stays the login's (docs/adr/0019). This amends ADR 0008's consequence that `dailyUsd` stays per repo: there is now one run to do the coordinating, and the person's `dailyUsd` holds across every repo the run builds in.

## Considered Options

- **One run per repo, the Fleet summing them.** Rejected: a Sweep over N repos would need N clones and N processes on one laptop and one login, each with its own day's cap.
- **One run per repo, sharing a spend file and a pause through a lock.** Rejected for the reason ADR 0008 rejected several processes: a shared file and a lock for spend, the Queue's picks and the pause.

## Consequences

The run's Tracker, person, Signal names, `featureType` and trusted logins come from its **Home repo**, the repo it was started in. These belong to the one Tracker every repo shares, so a Feature whose repo's `factory.json` names another Tracker, organization, project, `featureType` (without regard to case), Signal names or `trusted` list (as a set, without regard to case; a list left out, which keeps the Tracker's default, differs from any list) is handed back with the reason, naming the setting.

`codeHost.trustedChecks` belongs to each repo's own Code host, so a Pull-check fix in a repo trusts the checks that repo's own `factory.json` names, not the Home repo's.

"One run per person on the machine" is enforced, not assumed: a run that builds (`--watch`, `--once` or `nightjar <id>`) holds a lock, `~/.nightjar/run.lock`, with its pid, its Home repo and when it took it. It takes the lock once preflight has passed and before it claims anything, and gives it back when it ends, whatever ends it. A second building run of any kind is refused with exit 2 and a line naming the live run's Home repo and pid; for `nightjar <id>` the line also says to give that Feature the Go, so the live run builds it, and every refusal names the lock file to remove when no such run is going. A lock whose pid is not alive, or that was taken before the machine last started, is taken over, so a run that died does not block the next, even when a reboot has handed its pid to another process. Without it, a second run saw only the first run's ended Sessions in the ledgers, not the caps of its running ones, and together the two could pass `dailyUsd`. Commands that build nothing (`doctor`, `ui`, `sweep`, `retro`, `preflight`) do not take it.

The run records each repo it builds in, and the Fleet reads every one of them through the exported reader (docs/adr/0015), one root per call. What `repos.json` records is for the Fleet and the shared ledger read, and decides nothing else: nothing removes a repo from it, so a record that counted would skip Features with no line for good.

A run **builds in more than one repo** when a Feature it holds now names a repo other than the Home repo that the run reaches. It holds the Features the Tracker gives it on this pass (those with the Go), for `nightjar <id>` the ones the Tracker holds for the person, and each Feature it is building in a Slot: a claim takes the Go off a Feature and puts the working Signal on it, so the Queue stops listing it while its build runs. A Feature with no `**Repo:**` line is skipped with a reason, not guessed, while that holds; once the build of the Feature that names another repo ends, the next pass builds Features with no line again.
