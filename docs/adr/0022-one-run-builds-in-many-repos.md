# One run builds in many repos

A run served the one repo it was started in, and two runs in two repos on one Claude login shared only the usage limit's Pause (docs/adr/0019): each kept its own `dailyUsd` and its own Slots (docs/adr/0008). A person whose work spans many repos (a Sweep over fifty microservices) would need a clone and a running `nightjar` in each, all drawing on one login with nothing holding the day's spend.

So one run per person on the machine now builds in many repos. Its Slots take Features from any repo; when a Feature's `**Repo:**` line names a repo the run has not built in, the run fetches it into `~/.nightjar/` and builds it in a worktree there, under that repo's own committed `factory.json` for its check, setup and Workflows. A repo with no committed `factory.json` is not built, and the Feature is handed back with the reason. The run keeps one `dailyUsd` for the login, across every repo, as ADR 0008 already does across Slots, and its usage-limit Pause stays the login's (docs/adr/0019). This amends ADR 0008's consequence that `dailyUsd` stays per repo: there is now one run to do the coordinating, and the person's `dailyUsd` holds across every repo the run builds in.

## Considered Options

- **One run per repo, the Fleet summing them.** Rejected: a Sweep over N repos would need N clones and N processes on one laptop and one login, each with its own day's cap.
- **One run per repo, sharing a spend file and a pause through a lock.** Rejected for the reason ADR 0008 rejected several processes: a shared file and a lock for spend, the Queue's picks and the pause.

## Consequences

The run's Tracker, person, Signal names, `featureType` and trusted logins come from its **Home repo**, the repo it was started in. These belong to the one Tracker every repo shares, so a Feature whose repo's `factory.json` names another Tracker, organization, project, `featureType` (without regard to case), Signal names or `trusted` list (as a set, without regard to case; a list left out, which keeps the Tracker's default, differs from any list) is handed back with the reason, naming the setting.

`codeHost.trustedChecks` belongs to each repo's own Code host, so a Pull-check fix in a repo trusts the checks that repo's own `factory.json` names, not the Home repo's.

The run records each repo it builds in, and the Fleet reads every one of them through the exported reader (docs/adr/0015), one root per call. A Feature with no `**Repo:**` line, where the run builds in more than one repo, is skipped with a reason, not guessed.
