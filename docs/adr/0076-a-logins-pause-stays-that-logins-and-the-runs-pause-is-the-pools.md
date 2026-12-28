# A login's Pause stays that login's, and the run's Pause is the pool's

A person may list several Claude logins for their runs to use, the Login pool. A run picked one as it started and paused when that one reached a limit, for hours or days, while the next login in the list had room. ADR 0019 tied the run's Pause to one login's limit. With a pool these are two things. So a login's Pause now holds only that login, and the run pauses only when every login of its pool holds one.

- **The login is picked as each Session starts.** It is the first of the pool, in the person's order, that no stored Pause holds by the rule of ADR 0075. So two Slots may be on two logins at once, and a login whose Pause has ended is picked again. A Session that is running keeps its login.
- **Each login's Pause is stored in its own config folder, with its owner, as before.** Nothing is stored for the pool: it is paused by what its logins hold, so a Pause of one login never ends, replaces or hides another's. Where two entries are signed in to one account they are one login, and a Pause in either folder holds both.
- **A Session a limit cuts off goes on at once on the next free login.** It is resumed in the same worktree, as the same piece of work, under the same cap and in what is left of its time. No fix round, retry or attempt is spent and no Signal changes. A Session that kept no transcript starts again instead. One that Claude Code refuses to resume on the next login goes the way of ADR 0019: its work goes onto an attempt branch and the piece of work starts again. A Session that only reads, such as a Review's, left no work and just starts again.
- **The run pauses when no login is free, until the first of them is.** The Session that was cut off last is kept as any cut-off Session is, and goes on with whichever login is free then. A Session refused before it started cut nothing off, so its work goes as it does on the Daily limit.
- **One Usage reserve holds for each login.** When it is reached, the login takes no new Session until its window resets, and the Session that read it finishes.
- **Paid overage is spent only once no login is free.** Moving into it counts as reaching a limit, with `useOverage` too, so the plan's room on every login goes first. With every login held, `useOverage` lets the first in the pool's order that holds a Pause on overage spend it. That Pause is not taken away, as it is on one login: it stays in the file, and the login is picked past it. So starting a run or changing a setting frees nothing, and a login whose window resets is picked first again. A login that is refused more overage keeps its Pause until its own window resets, marked as used up, and the next is picked. One held on the Usage reserve is never picked, also when a Session that was running there moves into overage: the room it keeps is the person's.
- **A login that fails to authenticate is skipped for the rest of the run.** Its Session goes on on the next free login, as one a limit cut off does. No wait mends a failed login, so it holds no Pause: it neither pauses the pool nor frees it, and the run pauses once the logins that are left all hold one. The run remembers it in memory and in its own `status.json`, and writes nothing to the login's folder, so another run may use it. The run ends only when every login has failed, with the Go back on, as a run on one login does. What reaches the Tracker names the entries; the commands to sign in hold folders, so only the terminal says them.
- **A reading of a window is kept for the login it came from.** The page shows and judges it as that login's.
- **The pool's Pause names each login by its entry in the pool, with its limit and when it frees.** These words reach the Tracker and the Logbook, so they never hold an email or an organization.
- **The Daily limit is the repo's.** It pauses the run whatever the pool holds.

This amends ADR 0019, where a Pause on a login's limit was the run's, and a Session it cut off always waited for the reset. With no pool, or a pool of one login, nothing changes.

## Considered Options

- **Move the whole run to the next login at a limit.** Rejected: a Slot in the middle of a Session would have to stop, and a second limit reached at the same time would move the run twice.
- **Keep one Pause for the pool, in a file of its own.** Rejected: another run may use one of the logins alone or in another pool, so each login's own Pause is what both have to read. Two records of one fact would also come to differ.
- **Resume the cut-off Session through the build loop, as after a reset.** Rejected: the Session would leave its Slot, the Feature's Signals would move, and every kind of work would need its own way back. The change of login sits under the one place every Session starts from instead.
- **Take the chosen login's Pause on overage away, as a run on one login does.** Rejected: the login would look free, so the next Session would start on it before one whose window has reset, and be cut off again.
- **Try a signed-out login again later in the run.** Rejected: each try costs a Session that fails, and a person has to sign it in anyway, so they can start the run again then.
- **Spread the Sessions over the logins evenly.** Rejected: the order is the person's preference, such as a work seat before a personal plan.

## Consequences

- A resumed Session reads its whole history again on the next login, as that login's prompt cache does not hold it.
- `.factory/status.json` lists the pool's logins with their accounts and Pause files, so the page of a run that is going reads the same logins. It stays on the person's machine. With no run going, the page uses the last run's list while the person's `profiles` is the same, else each entry's own folder.
- A Pause whose file cannot be written still holds its login for the run that reached the limit.
- The commands that run one Session on their own, such as `nightjar retro`, stay on the first login that is signed in. With `useOverage` such a command may spend that login's overage while another is free.
