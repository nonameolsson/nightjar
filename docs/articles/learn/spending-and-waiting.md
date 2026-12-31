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
- For a Ticket handed back on its cap, the Feature's comment names the cap it reached: the money or the time limit.
- A quick round spends from the Ticket's money, but not from its fix rounds.

</details>

## The Daily limit: what one day may spend

Your **Daily limit** is what Nightjar may spend in one day, in one repo. It is yours, not the repo's: set `dailyUsd` in [your own settings](../settings.md#every-key). No `factory.json` can raise it.

Nightjar starts a Session only when the day's spend, plus that Session's cap, fits under the limit. So a day keeps to it. Once the day is full, the run [pauses](#a-pause-the-run-waits-and-loses-nothing) until midnight.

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

A Feature whose build paused gets no comment. Its [Status note](one-build.md#the-status-note-where-it-stands) says so, with when the run goes on:

```text
**Paused until Tue 1 Dec 00:00:** Your daily limit for this repo, $60.00, was reached. It is the limit you set for Nightjar here, so only Nightjar's own spending counts against it. It resets at Tue 1 Dec 00:00 (in 11 h 5 min), and the run goes on then. Nightjar continues by itself, so you have nothing to do.
```

| The run paused on | It goes on | To go on sooner |
| --- | --- | --- |
| your [Daily limit](#the-daily-limit-what-one-day-may-spend) | at midnight | Raise `dailyUsd` to at least a dollar more than today's spend. |
| Claude's [Usage limit](#the-usage-limit-what-your-claude-plan-allows) | when its window resets | [Go on with another account](../unattended.md#go-on-with-another-account). No setting ends this Pause. |
| your [Usage reserve](#the-usage-reserve-room-you-keep-for-yourself) | when its window resets | Lower `usageReserve` until the window has room again. |
| the end of your plan, with [paid overage](#paid-overage-past-your-plan) off | when its window resets | Set `useOverage` to `true`. The run then spends extra money. |
| paid overage that is used up | when its window resets | Go on with another account, as for the Usage limit. |

The three keys are in [your own settings](../settings.md#every-key). A running [`--watch`](../reference/cli.md#nightjar-build) picks a change up within seconds.

If you list several Claude logins, a limit on one of them pauses only that login, and the work goes on with the next. The run pauses once every login is paused. Your Daily limit is the repo's, so it pauses the run whatever the logins have left. See [Use more than one Claude login](../unattended.md#use-more-than-one-claude-login).

### Two stops that need you

These do not end by themselves:

- **Your Claude login failed.** It expired, you signed out, or the API refused your token. [Sign in again](../unattended.md#sign-in-again), then start Nightjar again.
- **`ANTHROPIC_API_KEY` is set.** It would bill per token. Unset it, or pass [`--use-api-key`](../reference/cli.md#nightjar-build) to pay that way on purpose.

After a failed login, a [`--watch`](../reference/cli.md#nightjar-build) run lets its other Slots finish, says `stopped:` with the reason, and exits 1. If you list several logins, the run skips the failed one, and stops only once [every login is signed out](../unattended.md#when-a-login-is-signed-out).

## The Usage limit: what your Claude plan allows

Your Claude plan has its own **Usage limit**: what your Claude account may spend in a window of hours, and in a week. Your plan sets it, not Nightjar. Nightjar's Sessions and your own use of Claude both spend against it.

When a Session reaches it, the run [pauses](#a-pause-the-run-waits-and-loses-nothing) until the window resets. The Pause belongs to your Claude account, not to the repo. So every repo's run on that account waits, and [`nightjar ui`](../reference/cli.md#nightjar-ui) shows it even with no run going. A run on another account goes on past it, so you can [go on with another account](../unattended.md#go-on-with-another-account).

The Session the limit cut off is not thrown away. After the reset, Nightjar resumes that same Session where it stopped, under what is left of its cap. It costs the Ticket no extra fix round. On a Login pool the Session goes on at once on the next free login, with no wait.

<details>
<summary>How a Pause on the usage limit is kept</summary>

**Where it is kept**

- Nightjar stores it as `nightjar-pause.json` in the login's config folder: `CLAUDE_CONFIG_DIR`, else `~/.claude`. [`--profile`](../reference/cli.md#nightjar-build), [`profile`](../settings.md#every-key) and [`profiles`](../settings.md#every-key) pick another.
- The file says whose the Pause is: the account's email and organization. On a saved token, whose account Claude does not name, it holds a short fingerprint of the token, never the token.
- On a Login pool each login keeps its own file, so one login's Pause never ends or hides another's.
- A Pause whose reset has passed is forgotten. The Daily limit's Pause stays in the repo's `.factory/`.
- The Status note, the Logbook and the pull request never name an account.

**Which runs it holds**

- It holds only runs on that account. Sign the folder in to another account and start Nightjar again, and the run says once whose Pause it goes on past.
- With a saved token on either side, Nightjar cannot tell whether the two are one account. It then goes on, unless the Pause is on your Usage reserve.
- A Pause that names nobody holds every run until its reset. An older Nightjar stores one, and so does a run whose account is not known.
- A run on your API key, or on an account Nightjar cannot name, waits on any stored Pause.
- A run you start before the reset says which limit it waits on, and until when. [`--watch`](../reference/cli.md#nightjar-build) waits, but [`--once`](../reference/cli.md#nightjar-build) and [`nightjar <id>`](../reference/cli.md#nightjar-build) end with exit code 1.

**What [`nightjar ui`](../reference/cli.md#nightjar-ui) shows**

- While a run is going, the page shows the Pause of the login that run uses.
- With no run going, it looks at the login of the terminal you started it in, or the `profile` in your settings. With `profiles`, it shows a Pause only while every login has one.
- A run started with [`--profile`](../reference/cli.md#nightjar-build) on another login shows its Pause only on its own repo's page.

**What happens to the work**

- The cut-off Session leaves the Feature's worktree as it was. A note in git's own folder for the worktree, `nightjar-cut`, records the Session, its spend and its rounds so far.
- While that note is there, a run opens the worktree as it stands. It does not clean it, or take in the remote branch.
- After the reset, the next build goes straight to that work and resumes the Session with `claude --resume`. On a Login pool, that works from any login.
- The [Logbook](watching.md#the-logbook-what-nightjar-did) shows the Pause between the Session's two halves, then "Session resumed".
- When the Session can't be resumed, its work goes onto an attempt branch, and the work starts again. That happens when Claude Code no longer has the Session, or when the build no longer goes to that work next.
- When you [merge the pull request or close the Feature](../the-go.md#when-you-merge-the-pull-request) first, the Session is not resumed. Its work goes onto a local attempt branch, which the Status note names.
- The Daily limit and the Usage reserve pause before a Session starts, so they cut nothing off. When the reserve stops a fix round or a quick round, the work so far is kept and goes on after the reset.

Why it was built this way: [ADR 0019](../../adr/0019-a-pause-is-the-limit-owners-and-loses-nothing.md), [ADR 0075](../../adr/0075-a-pause-belongs-to-the-account-that-reached-the-limit.md) and [ADR 0076](../../adr/0076-a-logins-pause-stays-that-logins-and-the-runs-pause-is-the-pools.md).

</details>

## The Usage reserve: room you keep for yourself

A run that spends your whole window overnight leaves you none in the morning. A **Usage reserve** is the part of each window you keep for your own use of Claude. Set `usageReserve` in [your own settings](../settings.md#every-key), as a percent. Nightjar keeps none unless you set one.

Once a window is full up to your reserve, the run [pauses](#a-pause-the-run-waits-and-loses-nothing) until that window resets. It starts no Session to look sooner, as a look would spend what you keep. The Pause says it is your reserve, such as `Your weekly usage is at 80%, you keep 20%`, and when the run goes on.

<details>
<summary>How Nightjar reads the window</summary>

- Nightjar reads how full a window is from its own Sessions' limit events. So the reading is as old as the last Session.
- One reserve holds for every window, the short one and the weekly one alike.
- On a Login pool the one reserve holds for each login. Once it is reached on one, new Sessions start on the next.
- When Claude gave no reset time, the run waits out the window's full length.
- The Pause is stored for your Claude account, so every run on it sees it ([How a Pause is kept](#the-usage-limit-what-your-claude-plan-allows)). It holds until its window resets, or until you lower the reserve enough to leave the window room.

</details>

## Paid overage: past your plan

Your Claude plan may let you go on past a full usage window, for money. That is **paid overage**. Nightjar spends none unless you set `useOverage` to `true` in [your own settings](../settings.md#every-key).

| | One Claude login | A [Login pool](../unattended.md#use-more-than-one-claude-login) |
| --- | --- | --- |
| **Without `useOverage`** | The run pauses until the window resets. | The work goes on with the next login. No login spends overage. |
| **With `useOverage`** | The Session goes on, and the run spends overage until the window resets. | The plan's room on every login is spent first, then overage. |

<details>
<summary>The order on a Login pool, once overage is allowed</summary>

1. While another login is free, a Session that moves into overage stops there and goes on with the free one. Its work is kept.
2. Once every login is paused, the first in your list that can still spend overage spends it. The terminal says which when a Session goes on there.
3. A login whose overage is used up or refused is passed over for the next. With none left, the run pauses until the first window resets.
4. When a login's window resets, new Sessions start on it, off paid overage. A Session that is running finishes where it is.

Starting a run or changing a setting does not skip a step.

Two kinds of login in a pool never spend overage:

- one paused on your [Usage reserve](#the-usage-reserve-room-you-keep-for-yourself), as the room it keeps is yours;
- one that Claude's own usage limit stopped without offering overage.

A command that runs one Session on its own, such as [`nightjar retro`](../reference/cli.md#nightjar-retro), uses only the first signed-in login of the pool. With `useOverage` it may spend that login's overage while another is free.

</details>

## A Passing fault: a Session tries again

Some faults say nothing about the work. The model was overloaded, a server failed, the network dropped on the way to Claude, or `claude` could not start. That is a **Passing fault**.

A Session that ends on a Passing fault gets another **Try**: the same work, from the same starting point, after a short wait. It gets a few Tries in all ([Limits](../limits.md#every-limit-its-default-and-its-key)). The Tries spend from the work's own caps, so they never cost more than the work may.

The terminal says each new Try. A Session that reached its cap, that you stopped, or that failed for any other reason gets none. If every Try ends on a Passing fault, what happens depends on the work:

- **A Ticket** comes back to you with the Cause Passing fault, and the reason of each Try.
- **A Feedback round or a Review round** is thrown away.
- **A Pull-check fix or a Conflict fix** gives up, with the reason of each Try.

<details>
<summary>What counts as a Passing fault</summary>

- `claude` exits with no result, and its last line names an overload, a 5xx error or a network fault.
- `claude` ends with an error whose text names one of those.
- `claude` cannot start.

Each Try has its own line in `.factory/runs.jsonl`.

</details>

## A Retry: the build tries again later

Some faults stop the whole build: GitHub cannot be reached, or the network is down. Then the build gets a **Retry**. Nightjar puts the Go back on, and takes the Feature again later, by itself.

Only that Feature waits. The run goes on with the rest of your Queue, so a Retry is not a Pause. While it waits:

- its [Status note](one-build.md#the-status-note-where-it-stands) says **Paused** until its next try, with the Cause Passing fault, the fault, which try it was, and that there is nothing to do;
- no comment is posted, as nothing waits on you;
- [`nightjar ui`](../reference/cli.md#nightjar-ui) lists it under Building with a countdown, not under Your move, as nothing waits on you.

```text
**Paused until Tue 1 Dec 14:05:** Nightjar stopped on a passing fault in the Review (try 1 of 3): connect: network is unreachable. Nightjar tries again by itself, so you have nothing to do.
```

Each wait is longer than the one before ([Limits](../limits.md#every-limit-its-default-and-its-key)). If the last try fails too, the Feature comes back to you with [needs info](signals-and-the-go.md#needs-info-and-needs-a-person-nightjar-hands-it-back), the Cause Passing fault and one comment. The outage is lasting: check the machine can reach GitHub, then give the Go again. A build that ends any other way starts the count again.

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
