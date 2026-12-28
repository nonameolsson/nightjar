# What it may spend, and when it waits

A loop nobody watches can burn money, or spin forever on a flaky network.

You leave [`nightjar --watch`](../reference/cli.md#nightjar-build) running overnight. One Ticket is too big, and the agent works at it for hours. GitHub drops at 3 a.m., and every build after it fails. Or the run uses up your Claude plan, and you have none left for your own work in the morning.

So Nightjar holds each Ticket to a cap, and each day to a limit you set. When the trouble is outside the Feature, it waits instead of failing, and goes on by itself. Every number is in [Limits](../limits.md#every-limit-its-default-and-its-key).

## The caps on a Ticket: what one Ticket may spend

Each Ticket may spend so much money and run so many minutes, and no more. Those are its **caps**. They hold the whole Ticket: its Session, its fix rounds and its quick rounds together.

`factory.json`'s [`limits.ticketUsd`](../reference/factory-json.md#limitsticketusd) and [`limits.ticketMinutes`](../reference/factory-json.md#limitsticketminutes) set them. Other work has caps of its own, and [Limits](../limits.md#every-limit-its-default-and-its-key) lists every one.

A Ticket that reaches a cap stops, and comes back to you with the Cause [Out of reach](the-cause.md#five-families-what-kind-of-move). It did not fit. A higher cap rarely mends that: split the Ticket, or make it plainer ([A Feature, split into Tickets](features-and-tickets.md#a-feature-split-into-tickets)).

<details>
<summary>When a cap is checked</summary>

- Nightjar checks a cap between the agent's turns. So one Session may end a little past it.
- A Ticket handed back on its cap names the cap it reached in its comment.
- A quick round spends from the Ticket's money, but not from its fix rounds.

</details>

## The Daily limit: what one day may spend

Your **Daily limit** is what Nightjar may spend in one day, in one repo. It is yours, not the repo's: set `dailyUsd` in [your own settings](../settings.md#every-key). No `factory.json` can raise it.

Nightjar starts a Session only when the day's spend, plus that Session's cap, fits under the limit. So a day keeps to it. Once the day is full, the run pauses until midnight, and [`--watch`](../reference/cli.md#nightjar-build) goes on then. To go on sooner, raise the limit: a running [`--watch`](../reference/cli.md#nightjar-build) [picks it up](../settings.md#when-a-change-counts) and ends the Pause.

Your spend is your own. Your run spends on your Claude plan, against your Daily limit. A teammate who builds in the same repo spends on theirs.

<details>
<summary>How the day is counted</summary>

- The day is your local day. The spend is estimated from each Session's cost in the repo's `.factory/runs.jsonl` ([The `.factory/` folder](../factory-folder.md)).
- With several [Slots](watching.md#a-slot-one-feature-at-a-time), a Session starts only when the day's spend, plus the caps of the Sessions running in the other Slots, plus its own cap, fits. So more Slots cannot overshoot the day.
- Each repo counts its own day.

Why it was built this way: [ADR 0008](../../adr/0008-one-run-holds-several-slots.md).

</details>

## A Pause: the run waits, and loses nothing

A **Pause** is the whole run waiting until a limit it reached resets, or until you change a limit of your own so that it leaves room. No Slot takes new work, and the Sessions already running finish. Every Feature keeps its Go, and every Ticket keeps ready.

A Pause is not a failure, and nothing comes back to you. The terminal, and the banner at the top of Today in [`nightjar ui`](../reference/cli.md#nightjar-ui), say which limit it is, whose, and when the run goes on. At that time, [`--watch`](../reference/cli.md#nightjar-build) goes on by itself.

A run pauses on:

- your Daily limit, until midnight or until you raise it ([above](#the-daily-limit-what-one-day-may-spend));
- your Claude plan's Usage limit, until its window resets ([below](#the-usage-limit-what-your-claude-plan-allows));
- your Usage reserve, until its window resets or until you lower it ([below](#the-usage-reserve-room-you-keep-for-yourself));
- spending past your plan into paid overage, until its window resets or until you allow it with `useOverage` in [your own settings](../settings.md#every-key).

With a [Login pool](../unattended.md#use-more-than-one-claude-login), each of the last three is one login's, and the work goes on with the next. The run pauses only once every login in the pool is paused. With `useOverage` it then spends [paid overage](../limits.md#paid-overage-past-your-plan) on the first login that still can, and pauses when none can.

A Claude login that failed, or a key that would bill per token, needs you before any Session can go on: see [When the run pauses](../limits.md#when-the-run-pauses). On a Login pool, a failed login does not stop the run: it skips that login and goes on with the next. It needs you only once [every login is signed out](../unattended.md#when-a-login-is-signed-out).

## The Usage limit: what your Claude plan allows

Your Claude plan has its own **Usage limit**: what your Claude account may spend in a window of hours, and in a week. Your plan sets it, not Nightjar. Nightjar's Sessions and your own use of Claude both spend against it.

When a Session reaches it, the whole run pauses until the window resets, unless another login of your [Login pool](../unattended.md#when-a-login-reaches-its-limit) has room. The Pause belongs to your Claude account, not to the repo. So every repo's run on that account waits, and [`nightjar ui`](../reference/cli.md#nightjar-ui) shows it even with no run going. A run on another account goes on past it, so you can [go on with another account](../unattended.md#go-on-with-another-account).

The Session the limit cut off is not thrown away. After the reset, Nightjar resumes that same Session where it stopped, under what is left of its cap. It costs the Ticket no extra fix round. On a Login pool the Session goes on at once on the next free login, with no wait.

<details>
<summary>How a Pause on the usage limit is kept</summary>

- Nightjar stores it as `nightjar-pause.json` in the login's config folder: `CLAUDE_CONFIG_DIR`, else `~/.claude`. [`--profile`](../reference/cli.md#nightjar-build), [`profile`](../settings.md#every-key) and [`profiles`](../settings.md#every-key) pick another.
- On a Login pool each login keeps its own file, so one login's Pause never ends or hides another's. Nothing is stored for the pool itself.
- The file also says whose the Pause is: the account's email and organization. On a saved token, whose account Claude does not name, it holds a short fingerprint of the token, never the token.
- The Pause holds only a run on that account. Sign the folder in to another account, start Nightjar again, and it works. It says once that it goes on past the stored Pause, and whose that is.
- A Pause the run goes on past stays in the file, for a run on its own account. When the run reaches a limit itself, its own Pause takes that place.
- With a saved token on either side, Nightjar cannot tell whether the two are one account. It then goes on too, as a wrong guess costs one Session that Claude refuses at once. Only a Pause on your Usage reserve holds, as that Session would spend what you keep.
- A Pause that names nobody holds every run until its reset. An older Nightjar, or a run whose account is not known, stores one. A run on your API key, or on an account Nightjar cannot name, waits on any stored Pause.
- A run you start before the reset says it is paused, which limit, and until when, and starts no Session. [`--watch`](../reference/cli.md#nightjar-build) waits. [`--once`](../reference/cli.md#nightjar-build) and [`nightjar <id>`](../reference/cli.md#nightjar-build) end with exit code 1.
- As it pauses, a run asks each profile on the machine for its account and writes them to the repo's `.factory/status.json`, for the page to read. The Status note, the Logbook and the pull request never name an account.
- A Pause whose reset has passed is forgotten. The Daily limit's Pause stays in the repo's `.factory/`.
- [`nightjar ui`](../reference/cli.md#nightjar-ui) finds the login from the terminal's environment and the `profile` in your settings. With `profiles` it reads every login in the list, and shows a Pause only while each of them holds one. A run started with [`--profile`](../reference/cli.md#nightjar-build) on another login shows its Pause only on its own repo's page. While a run is going, its page looks at the login that run uses, and leaves out a stored Pause that does not hold it.
- The cut-off Session leaves the Feature's worktree as it was. A note beside it in git's own folder for the worktree, `nightjar-cut`, records the Session, what its work had spent and how many fix rounds and quick rounds it had begun. While that note is there, a run opens the worktree as it stands, without cleaning it or taking in the remote branch.
- After the reset, the next build goes straight to that work and resumes the Session with `claude --resume`. When another login of your [Login pool](../unattended.md#use-more-than-one-claude-login) started it, Nightjar gives the path of the Session's file in that login's folder. The [Logbook](watching.md#the-logbook-what-nightjar-did) shows the Pause between its two halves, then "Session resumed".
- When the Session can no longer be resumed, its work goes onto an attempt branch, and the work runs again from the start. That happens when Claude Code no longer has the Session or fails to resume it, or when the build no longer goes to that work next, such as a Ticket that lost ready.
- When you [merge the pull request or close the Feature](../the-go.md#when-you-merge-the-pull-request) before the cut-off run ends, the Session is not resumed. Its work goes onto a local attempt branch, which the Status note names.
- The Daily limit and the Usage reserve pause before a Session starts, so they cut nothing off. When the reserve refuses a fix round or a quick round of work whose Session already ran, that work is kept and resumed after the reset, as a cut-off Session is.

Why it was built this way: [ADR 0019](../../adr/0019-a-pause-is-the-limit-owners-and-loses-nothing.md), [ADR 0075](../../adr/0075-a-pause-belongs-to-the-account-that-reached-the-limit.md) and [ADR 0076](../../adr/0076-a-logins-pause-stays-that-logins-and-the-runs-pause-is-the-pools.md).

</details>

## The Usage reserve: room you keep for yourself

A run that spends your whole window overnight leaves you none in the morning. A **Usage reserve** is the part of each window you keep for your own use of Claude. Set `usageReserve` in [your own settings](../settings.md#every-key), as a percent. Nightjar keeps none unless you set one.

Once a window is full up to your reserve, the run pauses until that window resets, or until you [lower the reserve](../settings.md#when-a-change-counts). It starts no Session to look sooner, as a look would spend what you keep. The Pause says it is your reserve, such as `Your weekly usage is at 80%, you keep 20%`, and when the run goes on.

<details>
<summary>How Nightjar reads the window</summary>

- Nightjar reads how full a window is from its own Sessions' limit events. So the reading is as old as the last Session.
- One reserve holds for every window, the short one and the weekly one alike.
- On a Login pool the one reserve holds for each login. Once it is reached on one, new Sessions start on the next.
- When Claude gave no reset time, the run waits out the window's full length.
- The Pause is stored for your Claude account, so every run on it sees it ([How a Pause is kept](#the-usage-limit-what-your-claude-plan-allows)). It holds until its window resets, or until you lower the reserve enough to leave the window room.

</details>

## A Passing fault: a Session tries again

Some faults say nothing about the work. The model was overloaded, a server failed, the network dropped on the way to Claude, or `claude` could not start. That is a **Passing fault**.

A Session that ends on a Passing fault gets another **Try**: the same work, from the same starting point, after a short wait. It gets a few Tries in all ([Limits](../limits.md#every-limit-its-default-and-its-key)). The Tries spend from the work's own caps, so they never cost more than the work may.

A Session that reached its cap, or failed for any other reason, gets no Try. If every Try ends on a Passing fault, the Ticket comes back to you with the Cause Passing fault.

<details>
<summary>What counts as a Passing fault</summary>

- `claude` exits with no result, and its last line names an overload, a 5xx error or a network fault.
- `claude` ends with an error whose text names one of those.
- `claude` cannot start.

How each kind of work counts its Tries: [A Session that fails for a passing reason](../limits.md#a-session-that-fails-for-a-passing-reason).

</details>

## A Retry: the build tries again later

Some faults stop the whole build: GitHub cannot be reached, or the network is down. Then the build gets a **Retry**. Nightjar puts the Go back on, and takes the Feature again later, by itself.

Only that Feature waits. The run goes on with the rest of your Queue, so a Retry is not a Pause. While it waits:

- its [Status note](one-build.md#the-status-note-where-it-stands) says **Paused** until its next try, with the Cause Passing fault;
- a comment names the fault, which try it was, and when the next one comes;
- [`nightjar ui`](../reference/cli.md#nightjar-ui) lists it under Building with a countdown, not under Your move, as nothing waits on you.

Each wait is longer than the one before ([Limits](../limits.md#every-limit-its-default-and-its-key)). If the last try fails too, the Feature comes back to you with [needs info](signals-and-the-go.md#needs-info-and-needs-a-person-nightjar-hands-it-back) and the Cause Passing fault. The outage is lasting: check the machine can reach GitHub, then give the Go again. A build that ends any other way starts the count again.

<details>
<summary>Where the count lives</summary>

- The count and the time of the next try are `retry` entries in the Feature's Logbook, under `.factory/logbook/`. A restarted run on the same machine keeps them.
- [`nightjar <id>`](../reference/cli.md#nightjar-build) builds the Feature at once, whatever they say. Take the Go off to keep Nightjar off it.

Why it was built this way: [ADR 0038](../../adr/0038-a-passing-fault-puts-the-go-back-on.md).

</details>

## One night, four stops

You give three Features the Go in `acme/widgets`, and leave [`--watch`](../reference/cli.md#nightjar-build) running. You keep a Usage reserve for the morning. Here is the night:

| What happened | What Nightjar did | Your move |
| --- | --- | --- |
| #44's check stays red, and its fix rounds reach the Ticket's money cap | handed #44 back, Out of reach | split #44 into two Tickets |
| GitHub drops while #50's branch is pushed | a Retry: Paused until its next try, which pushed it and opened the draft | none |
| Claude is overloaded during #57's Session | another Try of the Session, which finished the Ticket | none |
| Your weekly usage reaches your reserve | paused the run until the window resets, with #60 still queued | none: it goes on by itself |

Only one row needs you, and it is about the work. The rest cost time, not money, and lost nothing.

## What it unlocks

You know the worst case before you leave. No Ticket spends past its caps, no day past your Daily limit, and your own Claude use keeps its reserve.

A flaky network costs you time, not a Feature. And when a limit stops the run, nothing is lost: it waits, and goes on by itself.

Next: [Talk back on the draft](talk-back.md)
