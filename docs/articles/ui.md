# `nightjar ui`

A page about the repo's builds, served on your own machine: what builds now, what waits on you, and how well the factory has worked.

## Start it

```bash
nightjar ui
```

The page opens at `http://127.0.0.1:4545`, for your machine only. It works while Nightjar is off, and reads your Tracker once a minute.

To open it on another device, see [Open the page on your phone](phone.md).

> [!WARNING]
> The page has no sign-in: anyone who can reach it can give the Go and change your limits. So share it only on a network of your own devices.

Two switches at the foot of the sidebar set how it looks in this browser:

- **The look**: **Quiet** (the default) is plain greys, **Dusk** has the docs site's colours, and **Dusk 2** its larger type and spacing too.
- **The theme**: **System** (the default), **Light** or **Dark**.

## What the page shows

The sidebar lists the views: [Today](#today), the [Board](#the-board), the [Table](#the-table), the [Overview](#the-overview), the [Fleet](#the-fleet), [Measures](#measures) and the [Survey](#survey). Below them are the pages [Workflows](#the-workflows-page), [Changelog](#changelog) and [Settings](settings-page.md). On a narrow window it is a bar at the top, and **More** opens the rest. On a phone the bar is [at the bottom](phone.md#find-your-way-around).

The **?** button on every view opens **How this works**, which explains that view.

These have a page of their own here:

- [A Feature's drawer and page](feature-page.md): what opens when you click a Feature's title in any list
- [Try the factory](try-the-factory.md): a new page that shows every Feature at once
- [The Settings page](settings-page.md): change your own settings, and the repo's

### What the page changes

The page changes something only when you press a button that says so:

- **On your Tracker**: buttons such as Give the Go or Take over. A pick, a Keep or an Undo also ticks its step in the Status note, Nightjar's comment on the Feature.
- **In your own settings**: **Save** on [the Settings page](settings-page.md).
- **In the repo's `factory.json`**: **Save as a draft pull request** on [the Settings page](settings-page.md#change-repo-settings).

### Give the Go from any view

**Give the Go** starts a build. Today, the Board, the Table, the drawer, [the Fleet](fleet.md#stop-give-the-go-take-over) and [the factory](try-the-factory.md) all have it.

1. Press **Give the Go**. The button asks **Give the Go?**, or on a Feature's page **Press again to give the Go**.

   For a Tripwire (a change to a guarded file) or a found secret, it asks about that first, as in **Secret removed? Give the Go**.

2. Press it again. Nightjar puts [`factory-go`](reference/signals.md#factory-go) on the Feature, in your name.

Press Escape or click elsewhere to call it off. If your Tracker refuses, its reason shows by the button. When the page cannot write to your Tracker, the button is a link there instead.

**Gave it too soon?** Press **Take it back**, on the line that takes the row's place on Today, in the drawer, on the Feature's page or in the factory. It is there while the Feature waits in the Queue, for a Go you gave from this page. Once a build has started, end it with [Stop](fleet.md#stop-give-the-go-take-over).

When several Features stopped for the same machine Cause, fix it once. Then press the one button in their heading, such as **Give the Go to all 2: Machine problem**.

### Keys

On Today, the Board and the Table:

- **j** and **k** move to the next and the previous Feature, and move an open drawer along.
- **o** opens its drawer.
- **g** is its Give the Go. Press it again to confirm.

**?** opens How this works on every view. The Fleet has [keys of its own](fleet.md#keys).

## Today

Today ([`/#today`](reference/cli.md#today), the page that opens) is what needs you now, what builds, and what got done today.

![Today in nightjar ui while a Feature builds](https://nonameolsson.github.io/nightjar/pictures/today.png)

When the run is paused, a notice at the top says why. If a limit of yours caused it, it links to that setting. If it is a limit on your Claude account, it says whose, with a command to copy for each [other account you can go on with](unattended.md#go-on-with-another-account).

### Your move

**Your move** lists what waits on you. The groups go by the [Cause](learn/the-cause.md#five-families-what-kind-of-move), the reason a build stopped:

| Family | Colour | Causes |
|---|---|---|
| Held for safety | purple | Tripwire, Secret found |
| Answer or decide | amber | Question to answer, Out of reach, Ticket to fix, Review not satisfied, Changes requested, Note to read |
| Fix the code | red | Check failed, Pull checks red, Merge conflict |
| Fix the machine | blue | Machine problem, Passing fault, Stranded |
| Cause unknown | grey | a hand-back with no Cause recorded |

Each row says what to do and why the build stopped. Click it to open [the drawer](feature-page.md#the-drawer), or use its buttons:

| Cause | Buttons |
|---|---|
| Question to answer | Answer, on the Tracker, then Give the Go |
| Out of reach | Open on the Tracker (as Open on GitHub), then Give the Go |
| Ticket to fix | Open on the Tracker, then Give the Go |
| Review not satisfied | Open pull request, or See the Review, then Give the Go when there is none |
| Review not satisfied, and a Session can fix all it left | Give the Go, after the merge conflict if that is yours |
| Pull checks red | Open pull request |
| Note to read | Open pull request, or Read the note when there is none |
| Changes requested | Open pull request, Give the Go |
| Check failed, Merge conflict, Tripwire | Open pull request, or See why when there is none, then Give the Go |
| Machine problem, Stranded, Secret found | See why, Give the Go |
| Passing fault | Give the Go |
| Cause unknown | Answer, where [`needs-info`](reference/signals.md#needs-info) or [`ready-for-human`](reference/signals.md#ready-for-human) asks you |

The outlined button is what to do first. After you give the Go, a line says where the Feature stands in the Queue.

A pull request with red Pull checks or a request for changes is listed here too. So is one with a conflict, [when it is its turn](#when-a-conflict-is-your-move), until [the conflict is gone](#when-a-merge-conflict-is-gone). On the Board, you find its Feature under Pull request ([ADR 0039](../adr/0039-a-feature-handed-back-with-an-open-pull-request-stands-in-pull-request.md)).

A Feature that waits for another one names it. The drawer says what a Go would do before that one merges ([Troubleshooting](troubleshooting.md#a-feature-that-waits-on-another-feature)).

Last comes **Not building**: items that have the Go, but that Nightjar will not build. Each says why, and how to fix it ([A Feature isn't being built](troubleshooting.md#a-feature-isnt-being-built)).

A build can leave you [more than one step](feature-page.md#a-feature-with-more-than-one-step). The row then lists them in the order to do them.

### When a conflict is your move

A conflict that waits behind another pull request is not your move yet. If a pull request conflicts and is not first in [the Merge order](#the-merge-order), no view counts its conflict. Its card keeps the conflict mark and says which to merge first, as in `Conflict waits its turn: merge pull request #12 first`.

A conflicting pull request is still your move in these cases:

- It is first in the Merge order.
- No Merge order is known: only one pull request is in line, or git could not compare the branches.
- It also has a request for changes or red Pull checks. It is listed under that Cause.
- Its Feature was handed back to you, and Nightjar leaves the conflict to you, as with the Cause Merge conflict.
- Its last build failed.

**When Nightjar resolves it.** A Feature can wait on you for something else, such as its Review or a Tripwire. With [`conflicts.enabled`](reference/factory-json.md#conflictsenabled) on, Nightjar may then resolve the conflict.

The Feature stays in Your move for its own steps, and the conflict is not one of them. Its card and its drawer keep the conflict mark and say one of these:

- `Nightjar resolves the conflict`: its turn is next.
- `Nightjar resolves the conflict once pull request #12 is merged`: the pull requests in the Merge order go first.
- `Nightjar resolves the conflict after that of pull request #14`: another handed-back draft goes first.

[What a Conflict fix does on a Feature that waits on you](learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in) says which hand-backs count. For the rest, such as a failed check, the conflict is still a step of yours.

### When a merge conflict is gone

When a pull request no longer conflicts, the page stops asking you to resolve the conflict. The Feature leaves **Your move**, unless something else waits on you, such as red Pull checks. Its Logbook page says that there is no conflict now.

This holds for a draft and for a pull request that you marked ready for review. For a Feature that builds in another repo, the page asks that repo's Code host.

The page still asks you in these cases:

- Your Code host cannot say yet whether the pull request conflicts.
- The page has not read your Code host since the hand-back, such as while it is down.
- Someone pushed to the branch while Nightjar worked. Nightjar's work then still waits on a side branch.

### Building

**Building** lists what builds now, what waits for a [Slot](learn/watching.md#a-slot-one-feature-at-a-time), and any Feature waiting to retry after a passing fault.

With a [Login pool](unattended.md#use-more-than-one-claude-login), each build says the login its Session runs on. Under the builds, **Login pool** lists every login in your order, each with its account and one of these:

- **Free**: a Session can start on it.
- **Paused**: it reached a limit. The line says which, and until when.
- **Signed out**: this run [skips it](unattended.md#when-a-login-is-signed-out).

The run pauses only when every login is paused.

When no run is going, the page lists the `profiles` from [your own settings](settings.md#every-key). It can't tell then whether each login is signed in, so it says **sign-in not known**, and **Not paused** in place of Free. Run [`nightjar doctor`](reference/cli.md#nightjar-doctor) to check them.

**Account not known** means that the page does not know whose Claude account a login is.

### Done today

**Done today** lists the pull requests opened and merged today, each with its Logbook, time and cost. One that waits on you is in Your move instead.

### The run's header

The header over every view says whether Nightjar is watching, when it next looks for work and when the page last read your Tracker. If a read failed, click that to see why.

The header also names the accounts the run uses, or the last run used:

- **On your Tracker**, such as `GitHub: ann`.
- **On Claude**, such as `Claude: ann@work.example (Acme)`. With a [Login pool](unattended.md#use-more-than-one-claude-login) it lists the logins, such as `Claude: Login pool (work, default)`.

A run with [`--use-api-key`](reference/cli.md#nightjar-build) uses no Claude account, so the header names none.

Under the header are today's spend, Tickets built and **your move**, the count of what waits on you. On Today it says how many Features are **building now** instead: click it to go there.

## The Board

The Board ([`/#board`](reference/cli.md#board)) shows each Feature as a card, on a Mat for its [Standing](learn/watching.md#standing-where-each-feature-stands): the one place it stands now. The Mats are Shelf, Queue, Building, Waiting on you, Pull request and Merged.

![The Board in nightjar ui while a Feature builds](https://nonameolsson.github.io/nightjar/pictures/board.png)

- **The Shelf** holds your open Features with no Signal yet, up to 50.
- **Merged** holds the last 7 days, and starts folded. Fold any Mat to make room, and the browser remembers.
- **Waiting on another Feature.** A card whose Ticket waits says `Waits on Feature #471`. Click the number to open that one.

When a read of your Tracker fails, the page keeps the last lists and marks their age.

### Last Build

**Last Build** on a card says how its latest Build ended, such as `Last Build ↩ Handed back`. Click it to open that Build in the Logbook. The same mark is on Today, the Overview and the Table.

[What each Build state leads to](fleet.md#what-each-build-state-leads-to) says what happens to the Feature after each ending.

### Its marks

A card's mark says where each Ticket stands: a filled disc is **built**, a turning one is **building**, an amber one **needs a person**, and an empty slot is **not started**. An arrow beside it says who moves next: **you** or **Nightjar**.

A card that has built shows a **Steps bar**, one segment per part of the build: **passed**, **passed after a retry or a round**, **failed**, **running**, **stopped the build**, **not reached** and **not needed**. Point at a segment for its name.

### A card with an open pull request outside Pull request

A Feature in the Queue can have an open pull request already, and so can one whose run died. Its card then shows the pull request's [marks](#the-marks-of-a-pull-request) too.

### A Waiting on you card

The card leads with its Cause, what it stopped on and the Next step, then the button that makes the move. **what to do** opens the steps on the Tracker.

### A Pull request row

The card shows the Feature, whether its pull request is a draft, and how old it is. If something stands in the way, such as a conflict, [a mark](#the-marks-of-a-pull-request) shows the most serious one.

One whose [conflict waits its turn](#when-a-conflict-is-your-move) also names the pull request to merge first. One handed back to you says when [Nightjar resolves its conflict](#when-a-conflict-is-your-move).

### The Merge order

Each merge can give your other pull requests new conflicts. So when two or more could be merged, **Merge order** stands over the cards of Pull request and says which to merge first:

- **In any order**: these clash with no other. Merge them when you like.
- **Merge next**: merge this one first. Its line names each pull request it clashes with and the files, as in "clashes with #1036 in `docs/architecture.md`".
- **Then**: the rest, numbered. Each line says what it waits for: the pull requests it clashes with, or its conflicts with your base branch.

When every one of them conflicts with your base branch, there is nothing to merge yet. **Next in line** then names the first to resolve. With [`conflicts.enabled`](reference/factory-json.md#conflictsenabled) on, that is the draft [a Conflict fix](learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in) looks at first.

A line names two files at most, then "and 3 more". The Feature's drawer lists them all, under **Merge order**.

**What is left out.** A Feature that was handed back to you, that is building or whose last build failed is not in the order. Nor is a pull request that Nightjar did not open. With fewer than two left, no order shows.

You cannot merge a handed-back draft yet, so it is left out even when [Nightjar resolves its conflict](#when-a-conflict-is-your-move). Its card names the pull request that goes first.

The order is a suggestion, and it shows whether Conflict fixes are on or not. Nightjar works it out with git once a minute, and never merges a pull request itself. For how: [A Conflict fix](learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in).

**Merge order not known** means that git could not compare the branches. The line says why. The most common cause is a git that is too old. Update it to the version [the Merge order needs](learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in), and the order shows after the next read.

### A handed-back pull request

A Feature handed back with its pull request open stays here, since that is where you act ([ADR 0042](../adr/0042-a-handed-back-pull-request-says-so-on-its-row-and-in-waiting-on-you.md)). Its card leads with its Cause. The head of Waiting on you counts it, as in `+2 waiting on you, in Pull request`.

## The Table

The Table ([`/#table`](reference/cli.md#table)) lists every Feature as one row, grouped by Standing. Fold a group by its head, or sort by a column to mix them.

![The Table in nightjar ui, its Features grouped by Standing](https://nonameolsson.github.io/nightjar/pictures/table.png)

- **Filter** by Standing, by Outcome, or both. An Outcome is how the [Last Build](#last-build) ended: **Draft opened**, **Failed** or **Handed back**.
- **Clear filters** shows every row again. On a phone, press **Filters** to see the filters.
- **Progress** counts the Tickets built, as in "2 of 4 Tickets", or names the stage a build is in. A time that starts with `~` is an estimate.
- **Outcome** names the Cause and the move when a row waits on you. A row whose [conflict waits its turn](#when-a-conflict-is-your-move), and that asks nothing else, is not one of those: it shows the conflict mark and the pull request to merge first.

Point at a row for its pull request and Logbook links.

### The marks of a pull request

These marks say what your Code host shows of a pull request:

| Fact | Mark |
|---|---|
| Conflict | a red square with a bang |
| Pull checks red | a ring with a cross |
| Changes requested | an amber diamond |
| Pull checks running | a half-filled ring |
| Pull checks green | a green disc with a tick |

The first three stand in the way, so those rows come first. The Board, Done today, the Overview and the Fleet show the same marks.

## The Overview

The Overview ([`/#overview`](reference/cli.md#overview)) puts everything on one page: the last seven days, the measures of the last 30 days, every Feature and every Logbook.

Click a count of the last seven days to see such Features in the Table. The Table shows them from any day, not only from that week.

## The Fleet

The Fleet ([`/#fleet`](reference/cli.md#fleet)) finds a stuck or failing Build and acts on it: Stop, Give the Go, Take over. See [The Fleet](fleet.md), and [What a line shows](fleet.md#what-a-line-shows) for why a Feature stands where it does, or is **Not on the Board**.

## Measures

**Measures** ([`/#measures`](reference/cli.md#measures)) says how well the factory has worked over the last 7, 30 or 90 days: what it lost or reworked, what to change first, cost and time. See [Measures](measures.md).

## Survey

The **Survey** tab ([`/#survey`](reference/cli.md#survey)) shows the newest [`nightjar survey`](reference/cli.md#nightjar-survey): where the code is large, busy and untested, and each ranked candidate on a card. **Make this the Feature**, pressed twice, creates it on the Tracker, with no Signal ([The Survey tab](survey.md#the-survey-tab)).

## The Workflows page

The **Workflows** page (`/workflows`) lists each Workflow in `factory.json`. Click one to see its build loop as a map, with its Steps where they run.

- Open a box on the map for its budget, time limit, model and effort.
- **Where a person comes in** and **Where it hands the Feature back** say when it needs you.
- The **default** mark is on your [`defaultWorkflow`](reference/factory-json.md#defaultworkflow).

### Templates

**Templates** lists the [Workflows Nightjar ships](workflows.md#use-a-shipped-workflow). To add one, press **Copy JSON**, paste the entry into [`workflows`](reference/factory-json.md#workflows) in `factory.json`, and commit it. The page does not add it for you.

Those you have already are marked **added**. A template that serves the app, such as `design-review`, also tells you the `ports` it needs. Click a template's name to see its map and its full entry.

## Changelog

The **Changelog** page (`/changelog`) shows what each release of Nightjar added, improved and fixed, newest first. It comes with the Nightjar you run, so it needs no network.

After you upgrade, the sidebar's link shows **New** until you open the page, and so does each entry you have not seen. Each browser keeps its own place.

## The docs, on your machine

The page has a copy of these docs at `/docs`, for the version of Nightjar you run. It needs no network. Open it with **Read more** in **How this works**.

The docs on the web are the same pages for the newest Nightjar, so they can describe something your version does not have yet. A link at the top of each page opens it there.

- **Search** with `/` or Cmd/Ctrl+K. It finds Articles, headings and key terms.
- **A word with a dotted underline** is one of Nightjar's own. Point at it, or tap it, to see what it means.
- **On a narrow window**, the list of Articles is under **Contents**.

## The page in a window of its own

In Chrome or Edge, click the install icon at the end of the address bar. The page then opens as an app, in a window you can keep on a monitor of its own. It shows nothing while [`nightjar ui`](reference/cli.md#nightjar-ui) is not running.

Next: [The Fleet](fleet.md)
