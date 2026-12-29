# A Pause is the limit owner's, and loses nothing

A run that reached Claude's usage limit paused, but a person could not tell why nothing moved: the Status note gave a time 30 minutes ahead when the limit reset hours later, no surface said which limit or that the person's own use of Claude spends against it too, and the Ticket the limit cut off was thrown away and built again from the start, out of the window that had just reset. So a Pause now always says which limit, whose, and when the run goes on, and four calls follow from what a Pause promises: it belongs to whoever owns the limit, and it loses nothing.

- **A Pause on the usage limit is stored per Claude login, not per repo.** Every run and every `nightjar ui` page on that login sees it, across restarts and repos. The daily limit's Pause stays per repo, as `dailyUsd` is counted per repo. This replaces ADR 0008's "two runs in two repos on one login do not coordinate". ADR 0075 amends this: a Pause holds only a run on the account that stored it. ADR 0076 amends it too: on a Login pool a login's Pause holds that login, the run pauses only when every login holds one, and a Session cut off goes on at once on the next that is free.
- **A Session the usage limit cuts off is resumed after the reset**, in the same worktree, as the same piece of work under the same cap: no fix round, retry or attempt is spent. Only when that Session can no longer be resumed is its work thrown away onto an attempt branch and the Ticket built again.
- **A Usage reserve (`usageReserve` in the person's own config) pauses the run until that window resets**, with no Session started to look again. Sessions already running finish. When Claude gave no reset time for the window, the run waits out the window's full length (five hours, or a week) rather than look sooner: a look is a Session, and it would spend what the person keeps. One number holds for the five-hour and the weekly window alike.
- **Nightjar pauses before it spends past the plan into paid overage**, unless the person's own config says `useOverage: true`.

## Considered Options

- **Keep the Pause per repo (ADR 0008).** Rejected: the limit and the reserve are the login's, so a second repo would go on spending the room a person kept for themselves while the first sat paused.
- **Throw the cut-off Ticket away, as a fault does.** Rejected: the person did nothing to cause it, and rebuilding spends the window that just reset.
- **Probe with a Session to see whether the window has room again.** Rejected: Claude reports a window only inside a Session, so the probe spends the very reserve it checks.
- **A reserve per window, or for the five-hour window only.** Rejected: running out of the weekly window costs a person far more, so that is where keeping room matters most; the banner says when a long Pause ends.
- **Let overage run, as the plan allows.** Rejected: Nightjar quietly spending money beyond the plan is what `--use-api-key` already guards against.
- **A command-line flag for the reserve.** Rejected: it describes the person and their login, not one run.

## Consequences

- The reserve and overage settings live only in the person's own config, never in `factory.json`.
- A reserve on the weekly window can pause a run for days; the Today banner and the Status note give the day and time it goes on.
- Nightjar reads a window's fill only from the limit events of a running Session, so the warning it shows is as old as the last Session.
- A Pause and the warning before it are data the core writes and `@nonameolsson/nightjar/run` exports (ADR 0015), with one exported function for their words; `nightjar ui` draws them through that reader like any other client, so another UI shows the same.
- A Session that a limit event moves into overage ends at once as a Pause on `overage`, its work kept like any cut-off Session's; with `useOverage` it goes on and the run says it spends past the plan until that window resets. A refusal of paid overage itself (its own spending limit used up, or a plan that allows none) pauses with or without `useOverage`, and its words do not offer the setting.
- GitHub's rate limit (#528) is a separate Pause reason, to follow the same rules.
