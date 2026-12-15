# A red bot pull request behind its base makes no Feature

A `botPulls` Source made a Feature for each bot pull request whose Pull checks finished red. Dependabot rebases its pull request by itself only on a conflict, so one that is only behind `main` keeps the red of the `main` it branched from. When `main` has fixed that red since, the Feature is cut from the bot's branch, and the Base merge (ADR 0034) merges that branch, not `main`. So the build starts on `main`'s old fault: the Coding agent fixes it again, and Nightjar's draft then conflicts with `main`, or it stops to ask why the red has nothing to do with the bump. Both happened to Nightjar's own Dependabot pull requests (#1016).

So intake makes no Feature for a red bot pull request whose branch is behind its base. It writes `behind base` to `.factory/intake.log`, once for each head commit, and reads it again at each due time. Once the branch is brought up to date, by the bot's own rebase, a person, or a workflow that asks the bot, the next read finds it red or green on today's base, and only a red there makes a Feature.

- **Read from the Code host.** `BotPull` has an optional `behind`: true when the base branch holds commits the head lacks. GitHub reads it from the compare API (`behind_by`), Azure Repos from `diffs/commits` (`behindCount`).
- **Optional for a Code host.** A Code host that leaves `behind` out, as a module written before it does, has its pull requests count as up to date, as before.
- **Nightjar still writes nothing to the bot's pull request** but the link to its draft. Bringing the branch up to date stays with the bot, a person or a workflow.

## Considered Options

- **Merge `main` into the Feature's branch after cutting it from the bot's branch.** The build would start from the bot's commits on today's `main`, which is what the draft merges into. Rejected for now: it bends ADR 0034's rule that the Base merge merges the Feature's own base, and it still spends a build, a Preflight and a `setup` on a pull request that may be green once rebased.
- **Have the Source ask the bot to rebase** (a `@dependabot rebase` comment, Renovate's rebase checkbox). Rejected: it is a request, not a gate. A command from an account the bot does not take, or a bot with no command, leaves the stale red to become a Feature as before. It would also make intake write to a pull request it does not own, and each Code host adapter learn each bot's command. A workflow outside the factory can ask, as Nightjar's own `rebase-dependabot` workflow does.
- **Compare the failed checks with the same checks on `main`.** Rejected: a check green on `main` and red on the branch can still be `main`'s fault, fixed after the branch was cut, which is the case here.

## Consequences

- A red pull request behind its base waits until something brings it up to date. Where nothing does (Dependabot with no rebase workflow, or a workflow without a token the bot takes), it waits for good, and `intake.log` says why.
- A pull request that is behind and red because the bump broke it waits for one rebase before its Feature is made. That is one bot run, not a build.
