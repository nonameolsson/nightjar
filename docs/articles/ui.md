# `nightjar ui`

A page about the repo's builds, served on your own machine: what builds now, what waits on you, and how well the factory has worked.

## Start it

```bash
nightjar ui
```

The page opens at `http://127.0.0.1:4545`, for your machine only. It works while Nightjar is off, and reads your Tracker once a minute.

To open it on another device, see [Open the page on your phone](phone.md). The page has no sign-in: anyone who can reach it can give the Go and change your limits. So share it only on a network of your own devices.

Two switches at the foot of the sidebar set how it looks in this browser:

- **The look**: **Quiet** (the default) is plain greys, **Dusk** has the docs site's colours, and **Dusk 2** its larger type and spacing too.
- **The theme**: **System** (the default), **Light** or **Dark**.

## What the page shows

The sidebar lists the views: [Today](#today), the [Board](#the-board), the [Table](#the-table), the [Overview](#the-overview), the [Fleet](#the-fleet), [Measures](#measures) and the [Survey](#survey). Below them are the pages [Workflows](#the-workflows-page), [Changelog](#changelog) and [Settings](#settings). On a narrow window it is a bar at the top, and **More** opens the rest.

The **?** button on every view opens **How this works**, which explains that view.

**A Feature's drawer.** Click a Feature's title in any list to open its drawer. From top to bottom it shows:

- **Your move**: each step in order, with Give the Go last. You can press Keep, Undo and Give the Go right there. What Nightjar does by itself is no step: [the Go's line says it](#what-the-drawer-leaves-to-nightjar). A Feature that is not in [Your move](#your-move) has another heading here: **Yours to start** on the Shelf, **Ready for your review** on a pull request, or **Nightjar's move**. In the Queue while Nightjar is off or stopped, it is **Start Nightjar**.
- **[Failed Pull checks](#failed-pull-checks)**, when the draft's are red and no build is running on it.
- **Open issues**: what the Review left, yours first, and who can fix each.
- **[Merge order](#the-merge-order)**, when its pull request is in it: its place, and every file it clashes in.
- **Where it is** and **The build**: how far the Feature has come, and what its last run took and cost.
- **Tickets that would not build**, when there are any, with what each lacks.
- **Spec**, **Tickets** and **Logbook**, folded.

The arrows at its top go to the previous and the next Feature of the list. Escape closes it.

**What the page writes.** It writes to your Tracker only when you press a button that says so, such as Give the Go or Take over. A pick, a Keep or an Undo also ticks its step in the Status note. **Save** on [the Settings page](#settings) writes your own `config.json`, and **Save as a draft pull request** there [changes `factory.json`](#change-repo-settings) on your Code host.

### Give the Go from any view

**Give the Go** starts a build. Today, the Board, the Table, the drawer, [the Fleet](fleet.md#stop-give-the-go-take-over) and [the factory](#try-the-factory) all have it.

1. Press **Give the Go**. The button asks **Give the Go?** For a Tripwire or a found secret it asks about that first, as in **Secret removed? Give the Go**.
2. Press it again. Nightjar puts [`factory-go`](reference/signals.md#factory-go) on the Feature, in your name.

Press Escape or click elsewhere to call it off. If your Tracker refuses, its reason shows by the button. When the page cannot write to your Tracker, the button is a link there instead.

**Gave it too soon?** Press **Take it back**, on the line that takes the row's place on Today, in the drawer or in the factory. It is there while the Feature waits in the Queue, for a Go you gave from this page. Once a build has started, end it with [Stop](fleet.md#stop-give-the-go-take-over).

When several Features stopped for the same machine Cause, fix it once. Then press the one button in their heading, such as **Give the Go to all 2: Machine problem**.

### Keys

On Today, the Board and the Table:

- **j** and **k** move to the next and the previous Feature, and move an open drawer along.
- **o** opens its drawer.
- **g** is its Give the Go. Press it again to confirm.

**?** opens How this works on every view. The Fleet has [keys of its own](fleet.md#keys).

## Today

Today ([`/#today`](reference/cli.md#today), the page that opens) is what needs you now, what builds, and what got done today.

When the run is paused, a notice at the top says why. If a limit of yours caused it, it links to that setting. If it is a limit on your Claude account, it says whose, with a command to copy for each [other account you can go on with](unattended.md#go-on-with-another-account).

### Your move

**Your move** lists what waits on you, grouped by the family of its [Cause](learn/the-cause.md#five-families-what-kind-of-move):

| Family | Colour | Causes |
|---|---|---|
| Held for safety | purple | Tripwire, Secret found |
| Answer or decide | amber | Question to answer, Out of reach, Ticket to fix, Review not satisfied, Changes requested, Note to read |
| Fix the code | red | Check failed, Pull checks red, Merge conflict |
| Fix the machine | blue | Machine problem, Passing fault, Stranded |
| Cause unknown | grey | a hand-back with no Cause recorded |

Each row says what to do and why the build stopped. Click it to open the drawer, or use its buttons:

| Cause | Buttons |
|---|---|
| Question to answer | Answer, on the Tracker, then Give the Go |
| Out of reach | Open on the Tracker (as Open on GitHub), then Give the Go |
| Ticket to fix | Open on the Tracker, then Give the Go |
| Review not satisfied | Open pull request, or See the Review, then Give the Go when there is none |
| Pull checks red | Open pull request |
| Note to read | Open pull request, or Read the note when there is none |
| Changes requested | Open pull request, Give the Go |
| Check failed, Merge conflict, Tripwire | Open pull request, or See why when there is none, then Give the Go |
| Machine problem, Stranded, Secret found | See why, Give the Go |
| Passing fault | Give the Go |
| Cause unknown | Answer, where [`needs-info`](reference/signals.md#needs-info) or [`ready-for-human`](reference/signals.md#ready-for-human) asks you |

The outlined button is what to do first. After you give the Go, a line says where the Feature stands in the Queue.

A pull request with red Pull checks or a request for changes is listed here too. So is one with a conflict, [when it is its turn](#when-a-conflict-is-your-move). A Feature with an open pull request stands under Pull request on the Board, though its move is here ([ADR 0039](../adr/0039-a-feature-handed-back-with-an-open-pull-request-stands-in-pull-request.md)). A hand-back leaves the list once [its merge conflict is gone](#when-a-merge-conflict-is-gone).

A Feature that waits for another one names it. The drawer says what a Go would do before that one merges ([Troubleshooting](troubleshooting.md#a-feature-that-waits-on-another-feature)).

Last comes **Not building**: each open item that has the Go but that a run will not build, with the reason and the fix. [A Feature isn't being built](troubleshooting.md#a-feature-isnt-being-built) says more.

### When a conflict is your move

A conflict that waits behind another pull request is not your move yet. If a pull request conflicts and is not first in [the Merge order](#the-merge-order), no view counts its conflict. Its card keeps the conflict mark and says which to merge first, as in `Conflict waits its turn: merge pull request #12 first`.

A conflicting pull request is still your move in these cases:

- It is first in the Merge order.
- No Merge order is known: only one pull request is in line, or git could not compare the branches.
- It also has a request for changes or red Pull checks. It is listed under that Cause.
- Its Feature was handed back to you, such as with the Cause Merge conflict.
- Its last build failed.

### When a merge conflict is gone

Once your Code host says a pull request no longer conflicts, the page stops asking you to resolve the conflict, or to give the Go for it. The Feature leaves **Your move**, unless its pull request or a Ticket asks something else of you, such as red Pull checks. Its Logbook page says that there is no conflict now.

This holds for a draft and for a pull request that you marked ready for review. For a Feature that builds in another repo, the page asks that repo's Code host.

The recorded hand-back stays in these cases:

- Your Code host cannot say yet whether the pull request conflicts.
- The page has not read your Code host since the hand-back, such as while it is down.
- Someone pushed to the branch while Nightjar worked. Nightjar's work then still waits on a side branch.

### A Feature with more than one step

A build can leave you [more than one move](the-go.md#when-a-build-leaves-you-more-than-one-move). The Feature's row then lists them, numbered: "1 Pick a Choice · 2 Keep or undo `package.json`". The Board and the Table show the same line.

Do them in that order, with **Give the Go** last. While a Review question or a Tripwire is still open, that button is greyed out, and says why. It frees up once you do those steps on the [Feature's page](#a-features-page-its-steps) or in [the factory](#try-the-factory), or pick on the pull request. The drawer takes a Keep or an Undo too.

### What the drawer leaves to Nightjar

The drawer counts only the steps you must do. Two things that a build can leave are told under **Give the Go** instead:

- **Open issues that a Session can fix.** The next build fixes them, then the Review runs again.
- **A merge conflict**, where a [Conflict fix](learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in) may take it. If the build leaves nothing for you, [`nightjar --watch`](reference/cli.md#nightjar-build) resolves the conflict when the draft's turn comes.

The conflict is still a step of yours when [`conflicts.enabled`](reference/factory-json.md#conflictsenabled) is off, when a person has engaged with the pull request, or when a Conflict fix gave up on it.

### Building

**Building** lists what builds now, what waits for a [Slot](learn/watching.md#a-slot-one-feature-at-a-time), and any Feature waiting to retry after a passing fault.

With a [Login pool](unattended.md#use-more-than-one-claude-login), each build says the login its Session runs on. Under the builds, **Login pool** lists every login in your order, each with its account and one of these:

- **Free**: a Session can start on it.
- **Paused**, on which limit and until when. The run goes on with the others. The notice that the whole run is paused comes only when every login is held.
- **Signed out**: this run [skips it](unattended.md#when-a-login-is-signed-out).

While a run is going, the list is that run's own pool. With no run going, it is the `profiles` in [your own settings](settings.md#every-key). Only a run finds out whether a login is signed in, so each line then says **sign-in not known**, and a login with no Pause reads **Not paused** in place of Free. Run [`nightjar doctor`](reference/cli.md#nightjar-doctor) to check each one.

A login whose Claude account the page does not know says **account not known**.

### Done today

**Done today** lists the pull requests opened and merged today, each with its Logbook, time and cost. One that waits on you is in Your move instead.

### The run's header

The header over every view says whether Nightjar is watching, when it next looks for work and when the page last read your Tracker. If a read failed, click that to see why.

The header also names the two accounts of the run, such as `GitHub: ann` and `Claude: ann@work.example (Acme)`. They are the same as in [the first line of the run](run.md#before-it-builds). With no run going, they are the last run's. With a [Login pool](unattended.md#use-more-than-one-claude-login) it lists the logins in place of one account, such as `Claude: Login pool (work, default)`. A run with [`--use-api-key`](reference/cli.md#nightjar-build) uses no Claude account, so the header names only the Tracker's.

Under the header are today's spend, Tickets built and **your move**, the count of what waits on you. On Today it says how many Features are **building now** instead: click it to go there.

## The Board

The Board ([`/#board`](reference/cli.md#board)) puts each Feature on the Mat of its [Standing](learn/watching.md#standing-where-each-feature-stands), where it stands now: Shelf, Queue, Building, Waiting on you, Pull request and Merged.

- **The Shelf** holds your open Features with no Signal yet, up to 50.
- **Merged** holds the last 7 days, and starts folded. Fold any Mat to make room, and the browser remembers.
- **Waiting on another Feature.** A card whose Ticket waits says `Waits on Feature #471`. Click the number to open that one.

When a read of your Tracker fails, the page keeps the last lists and marks their age.

### Last Build

**Last Build** on a card is how its latest Build ended, such as `Last Build ↩ Handed back`. Click it to open the Logbook's **Entries** tab at that Build. The same mark is on Today, the Overview and the Table.

A Build is not a Standing: see [What a line shows](fleet.md#what-a-line-shows) and [What each Build state leads to](fleet.md#what-each-build-state-leads-to).

### Its marks

A card's mark says where each Ticket stands: a filled disc is **built**, a turning one is **building**, an amber one **needs a person**, and an empty slot is **not started**. An arrow beside it says who moves next: **you** or **Nightjar**.

A card that has built shows a **Steps bar**, one segment per part of the build: **passed**, **passed after a retry or a round**, **failed**, **running**, **stopped the build**, **not reached** and **not needed**. Point at a segment for its name.

### A card with an open pull request outside Pull request

A Feature in the Queue, or one whose run died, can have an open pull request already. Its card then shows the pull request's [marks](#the-marks-of-a-pull-request) too.

### A Waiting on you card

The card leads with its Cause, what it stopped on and the Next step, then the button that makes the move. **what to do** opens the steps on the Tracker.

### A Pull request row

The card shows the Feature, whether it is a draft, its worst fact from the Code host (see [the marks](#the-marks-of-a-pull-request)) and its age. The drawer has the rest.

One whose [conflict waits its turn](#when-a-conflict-is-your-move) also names the pull request to merge first.

### The Merge order

Each merge can give your other pull requests new conflicts. So when two or more could be merged, **Merge order** stands over the cards of Pull request and says which to merge first:

- **In any order**: these clash with no other. Merge them when you like.
- **Merge next**: merge this one first. Its line names each pull request it clashes with and the files, as in "clashes with #1036 in `docs/architecture.md`".
- **Then**: the rest, numbered. Each line says what it waits for: the pull requests it clashes with, or its conflicts with your base branch.

When every one of them conflicts with your base branch, there is nothing to merge yet. **Next in line** then names the first to resolve. With [`conflicts.enabled`](reference/factory-json.md#conflictsenabled) on, that is the draft [a Conflict fix](learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in) looks at first.

A line names two files at most, then "and 3 more". The Feature's drawer lists them all, under **Merge order**.

**What is left out.** A Feature that was handed back to you, that is building or whose last build failed is not in the order. Nor is a pull request that Nightjar did not open. With fewer than two left, no order shows.

The order is a suggestion, and it shows whether Conflict fixes are on or not. Nightjar works it out with git once a minute, and never merges a pull request itself. For how: [A Conflict fix](learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in).

**Merge order not known** means that git could not compare the branches. The line says why. The most common cause is a git that is too old. Update it to the version [the Merge order needs](learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in), and the order shows after the next read.

### A handed-back pull request

A Feature handed back with its pull request open stays here, since that is where you act ([ADR 0042](../adr/0042-a-handed-back-pull-request-says-so-on-its-row-and-in-waiting-on-you.md)). Its card leads with its Cause. The head of Waiting on you counts it, as in `+2 waiting on you, in Pull request`.

## The Table

The Table ([`/#table`](reference/cli.md#table)) lists every Feature as one row, grouped by Standing. Fold a group by its head, or sort by a column to mix them.

- **Filter** by Standing, by Outcome, or both. The Outcomes are how the [Last Build](#last-build) ended: **Draft opened**, **Failed** or **Handed back**, whatever the Standing. **Clear filters** shows every row again. On a phone, press **Filters** first.
- **Progress** counts the Tickets built, as in "2 of 4 Tickets", or names the stage a build is in. A time that starts with `~` is an estimate.
- **Outcome** names the Cause and the move when a row waits on you. A row whose [conflict waits its turn](#when-a-conflict-is-your-move), and that asks nothing else, is not one of those. It shows the conflict mark and the pull request to merge first.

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

### Conflict work

A pull request's **Conflict work** is what its [Conflict fixes](learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in) came to: how many ran, what they cost in total, and how many gave up. It reads such as `3 Conflict fixes, $4.20, 1 gave up`:

- **The count** is of Conflict fixes that ended. One that a Pause cut off and a later run finished counts once. One that a fault stopped before it began does not count.
- **The cost** is all they spent, the fix rounds of their checks too. A Conflict fix still running adds its cost when it ends, unless it goes on from one that paused.
- **Gave up** counts those that could not resolve the conflicts. It is left out when none did.

You see it in these places:

- **The drawer**, on a line under the build.
- **The [Feature's Logbook page](logbook.md)**, under its title.
- **The conflict mark** of a pull request on the Board and the Overview. Point at the mark.
- **The same mark in the Table and Done today**, while the next move is Nightjar's. When the move is yours, those two show no mark.

No line shows when no Conflict fix ran. For the pull requests and files that conflict most, see [Measures](measures.md#which-pull-requests-and-files-conflict-most).

## The Overview

The Overview ([`/#overview`](reference/cli.md#overview)) is the whole run on one page: the last seven days, the last 30 days' measures, what waits, builds and merged, and every Logbook. Click a count of the last seven days to open the Table filtered to it. The Table then shows Features from any day, not only that week's.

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

## Try the factory

The factory is a new page of [`nightjar ui`](reference/cli.md#nightjar-ui) to try. It shows every Feature at once, and may one day replace the views above. Today's page stays as it is, so you can go back at any time.

1. Press **Try the factory** at the foot of the sidebar, or open `/factory`. **How this works**, at the top of the factory, brings you back to this section.
2. Read the line at the top: how many Features need you, and whether Nightjar builds.
3. Read the open Feature under the wall. It is the first one that waits on you, and its heading says what it asks.
4. Do its steps in order, right there. Pick a Choice for each Open issue and press **Send**, and press **Keep this change** or **Undo it** under each guarded change.
5. Press **Give the Go**, and press it again to confirm. It is greyed out until you have picked each Choice. With several steps, it also waits until you kept or undid each guarded change. The next Feature that waits on you opens.
6. Press another window or title to open that Feature instead.

**Today's page**, in the top bar, takes you back.

**The wall.** Every Feature is one window, in one group:

- **Your move** comes first. It counts the same Features as Your move on [Today](#today), and only its windows are butter yellow.
- **Building**: the window fills as Tickets are built, and says how many, such as `1/3`.
- **Pull request**, **Queue**, **Shelf** and **Merged** hold the rest. Each shows at most 12 windows, then **and 5 more**. On a phone, or in a narrow window, each is only its name and its count. Press the name to list its Features.

Point at a window, or reach it with the Tab key, to read its title and state under it. A window of another repo has the repo's name under its number.

**The list.** Under the wall, at the left, is one group:

- It starts with Your move, in the same order as [Today](#today). Press a group's name on the wall, or **and 5 more**, to list that group instead.
- Type in **Find a Feature** to find a title or a number in every group at once. Press Enter to open the first one found. Under the results, **Not searched** names what the page could not look through, such as a list it has not read.
- Press `j` or the down arrow for the next Feature, and `k` or the up arrow for the one before. Press Enter to go into it.

**The open Feature.** At the right is one Feature, in the same words as on today's page:

- One that waits on you shows what it asks, then why it stopped and the steps in their order. A step you did shows your answer, and you can still change it.
- The whole reason is open, such as the log of a failed check. A long one scrolls in its own box. In the drawer it is behind **Full reason**.
- A guarded change is shown as its lines, read from your own clone. When the clone does not have it, **See the change** opens it on the pull request.
- An Open issue that a Session can fix stands under the steps, marked **A Session can fix**. It asks nothing of you.
- Any other shows where it is, its Tickets and what it has cost.
- Each links to its Logbook, its issue and its pull request, where it has them.
- **Stop** and **Take over** are there when [the Fleet](fleet.md#stop-give-the-go-take-over) lists the Feature with them.

**Your answers.** The Feature stays open until you give the Go. A pick or a note you have not sent is kept while the page changes, and while you look at another Feature. If an answer cannot be sent, your pick stays and the reason shows beside it. If **Keep this change** or **Undo it** fails, the reason shows beside that file. Where the page cannot post, as for a Feature of another repo, each step links to where you can answer.

**After a Go.** A line over the next Feature says which one got the Go. Press **Take it back** there if you gave it too soon. After the last Feature, the page says that nothing waits on you. It also names what is building and which pull requests are ready to read.

When a Feature you have open stops waiting on you by itself, it stays open, and the line says where it stands now.

The address names the group and the open Feature, so you can bookmark them, and Back works.

**On a phone**, or in a narrow window, the open Feature has a screen of its own, and the other pages are behind **Menu**. See [Try the factory on your phone](phone.md#try-the-factory-on-your-phone).

The page changes by itself as Features move, and keeps your Feature open, so you can leave it on. When your Tracker cannot be read, it keeps the last answer and says how old it is. With no answer yet to keep, the groups say **could not be read**, and the page says why. When it cannot tell which items with the Go will not build, the list says so under Your move. It also says so when your Tracker cannot list what waits on you. The page then says that nothing **is known to** need you, as there may be more.

**When [`nightjar ui`](reference/cli.md#nightjar-ui) stops**, the page keeps what it last knew, and a press opens nothing. After about 2 seconds, a line under the headline says that the page lost it, and at what time it last heard from it. Start it again in your repo. The page connects by itself, and the line goes away.

The factory always has the colours of Dusk 2, and follows the theme you chose.

## Changelog

The **Changelog** page (`/changelog`) shows what each release of Nightjar added, improved and fixed, newest first. It comes with the Nightjar you run, so it needs no network.

After you upgrade, the sidebar's link shows **New** until you open the page, and so does each entry you have not seen. Each browser keeps its own place.

## Settings

The **Settings** page (`/settings`) shows what Nightjar runs with here, and lets you change it. It has two tabs:

| Tab | Whom a change is for | What **Save** does |
| --- | --- | --- |
| **Your settings** | Only you, in every repo | Writes your own file at once |
| **Repo settings** | Everyone in this repo | Opens [a draft pull request](#change-repo-settings) |

Each tab opens with where its settings are kept and when a change counts. Links beside a group lead to the page of this guide that explains it. A tab says **not saved** while it holds a change you have not saved. The Repo settings tab also says when a settings pull request is open, or merged and not in use yet.

**Your settings** lists every key of [your own settings](settings.md), with its value, its default and what it does. To change them:

1. Change the fields you want. Clear a field to go back to its default.
2. Read the list of changes beside **Save**, such as "Daily limit $60 → $80".
3. Press **Save**. Nothing is saved before that.
4. Press **Undo** to put back the values from before. The page offers it until you save again or leave.

Some keys reach a running Nightjar by themselves, and others need a restart ([When a change counts](settings.md#when-a-change-counts)). While a run goes, a note beside a setting says when the run uses another value, and why. That is a restart it still needs, or a flag that wins, such as [`--parallel 3`](reference/cli.md#nightjar-build).

If you cannot save:

- **A value is not allowed.** What the setting needs shows under its field.
- **The file changed since the page was drawn.** Press **Reload**, then make your change again.
- **The file does not load.** The page shows what is wrong in place of the fields.
- **You are on your phone.** Only limits and pace have fields there ([What your phone can change](phone.md#what-your-phone-can-change)).
- **It is `app`.** Change it with [`nightjar app`](reference/cli.md#nightjar-app). When `NIGHTJAR_APP_ID` and `NIGHTJAR_APP_KEY_FILE` are set, they win.

### Change Repo settings

Open the **Repo settings** tab. It holds what your [`factory.json`](configure.md) sets for everyone who works in the repo. A change to them is reviewed like any code, so the page saves it as a draft pull request.

1. Change the fields you want. Clear a field to take the key out of the file.
2. Read the list of changes beside **Save as a draft pull request**. To drop them all, press **Discard changes**.
3. Press **Save as a draft pull request**. The page then links to the pull request, which lists each key with its old and new value.
4. Review the pull request and merge it.
5. Pull in the checkout Nightjar runs in, and restart a running Nightjar.

Your checkout stays as it is: its branch, its files and what you have staged. The change is made from your base branch, on a new branch that starts with `nightjar-settings/`. Nightjar never fixes, publishes or builds on that pull request.

**To change more while the pull request is open**, use the same fields. They now show the pull request's values, and the button reads **Save to pull request #7**. A value the pull request changes says "changed in #7", with your base branch's value beside it, or "not known" when `factory.json` there cannot be read. Each save adds one commit to it and opens no other. The list in its description then holds every key that differs from your base branch. A key you put back leaves the list, and what you wrote around the list stays.

**After the merge**, the page says "Merged, not in use here yet" with the two steps left: pull, and restart a running Nightjar. A run reads `factory.json` from its checkout as it starts, so the new values count only then. The page does neither step for you. After you pull, the note asks only for the restart, while a run that started before the pull is still going. The note goes away once your checkout holds the new values and no run here goes by the old ones.

If you close the pull request without merging it, your next save opens a new one.

These have a field:

- [`check`](reference/factory-json.md#check), [`quickCheck`](reference/factory-json.md#quickcheck), [`setup`](reference/factory-json.md#setup) and [`allowedCommands`](reference/factory-json.md#allowedcommands), one command on each line
- [`model`](reference/factory-json.md#model) and [`effort`](reference/factory-json.md#effort)
- each key of [`limits`](reference/factory-json.md#limits)
- a switch for [`review`](reference/factory-json.md#review), [`preflight`](reference/factory-json.md#preflight), [`verifier`](reference/factory-json.md#verifier), [`pullChecks`](reference/factory-json.md#pullchecks), [`conflicts`](reference/factory-json.md#conflicts) and [`publish`](reference/factory-json.md#publish), which keeps their other keys

The other keys your file sets are listed under **Read-only here**, each linked to what it does. To change one, edit the file and commit it.

If you cannot save:

- **Someone else pushed to the settings pull request.** Nightjar never writes over their work, so the page links to the pull request and has no fields. Go on there, or merge or close it first. A push that comes in while you save counts too: nothing of yours is pushed.
- **The page cannot read the pull request's branch.** It shows what git said. Reload the page to try again.
- **The Code host does not answer.** The page says so, and shows the pull request as it last read it. Reload the page to try again.
- **A value is not allowed.** The reason shows under its field.
- **The base branch has another value than the page.** Pull first, press **Reload**, then make your change again. A reload drops the changes you had not saved.
- **The open pull request has another value than the page.** Press **Reload**, then make your change again.
- **The push or the pull request is refused.** The page shows what git or your Code host said. If the branch was pushed first, the page names it, so you can open the pull request yourself.
- **You are on your phone.** Repo settings are read-only there, as they hold the commands Nightjar runs ([What your phone can change](phone.md#what-your-phone-can-change)).

## A Feature's page: Copy Case file

On a Feature's page (`/features/42`), press **Copy Case file** to put everything Nightjar knows of the Feature on the clipboard, as its [Case file](diagnose.md). If the browser refuses the copy, the page shows the text selected, for you to copy with Ctrl+C (Cmd+C on a Mac).

## A Feature's page: its steps

What waits for your answer is in the **To settle** tab of a Feature's page. [The Logbook](logbook.md#open-it) says when the tab is there, and what the box above it tells you.

When a build leaves you more than one move, or a Tripwire, the tab numbers the steps in the order to do them. Click one to open it:

- **Pick a Choice** opens the Review's questions, each with its Choices and **Send**.
- **Keep or undo** opens each guarded file, with a link to its change. **Keep this change** marks it done. **Undo it** has the next build put the file back first ([Tripwires](pull-request.md#tripwires)).
- Any other step says what its Cause asks.

**Then the Go** comes last. It is greyed out until each question with Choices has a pick and each guarded file has your Keep or Undo. A pick you make on the pull request counts too, within about a minute. Any other step leaves the button free, as only a build can settle it.

For a Feature of another repo, the button is never greyed out, but [a Go while a step is still open](the-go.md#a-go-while-a-step-is-still-open) starts no build there either.

The Logbook and each Session's page are in [The Logbook](logbook.md).

## Failed Pull checks

When the Pull checks on an open draft are red, the Feature's drawer and its page list them:

- **Each failed check**, with the job and the step that failed, where your Code host names them.
- **The commit** they ran on, in short form.

Sometimes that commit is not Nightjar's, such as one you pushed yourself. The page then says so: Nightjar leaves the draft to you, and will not fix it by itself. When the page cannot tell which commit it is, or whose, it says that is not known. The log is on the pull request.

While Nightjar builds on the draft, only the Feature's page has the list. The drawer has it again once the build ends.

The list is what the page last read from your Code host. It goes away once the checks are green or running again. It shows whether [`pullChecks.enabled`](reference/factory-json.md#pullchecksenabled) is on or off.

A pull request that you marked ready for review has no list, as the page does not read its Pull checks.

## The Handbook

The Handbook (`/handbook`) is these Articles, in the version you run, with no network needed. Open it with **Read more** in **How this works**.

- **Search** with `/` or Cmd/Ctrl+K. It finds Articles, headings and key terms.
- **A word with a dotted underline** is one of Nightjar's own. Point at it, or tap it, to see what it means. A word you have looked up loses its underline.
- **On a narrow window**, the list of Articles is under **Contents**.

## The page in a window of its own

In Chrome or Edge, click the install icon at the end of the address bar. The page then opens as an app, in a window you can keep on a monitor of its own. It shows nothing while [`nightjar ui`](reference/cli.md#nightjar-ui) is not running.

Next: [The Fleet](fleet.md)
