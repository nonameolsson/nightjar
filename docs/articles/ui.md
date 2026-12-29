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

The sidebar lists the views: [Today](#today), the [Board](#the-board), the [Table](#the-table), the [Overview](#the-overview), the [Fleet](#the-fleet), [Measures](#measures) and the [Survey](#survey). Below them are the pages [Workflows](#the-workflows-page), [Changelog](#changelog) and [Settings](#settings). On a narrow window it is a bar at the top, and **More** opens the rest.

The **?** button on every view opens **How this works**, which explains that view.

### A Feature's drawer

Click a Feature's title in any list to open its drawer, a panel at the side of the page. From top to bottom it shows:

- **Your move**: each step in order, with Give the Go last. You can press Keep, Undo and Give the Go right there.
- **[Failed Pull checks](#failed-pull-checks)**, when the draft's are red and no build is running on it.
- **Open issues**: what the Review left, yours first, and who can fix each.
- **Where it is** and **The build**: how far the Feature has come, and what its last run took and cost.
- **Tickets that would not build**, when there are any, with what each lacks.
- **Spec**, **Tickets** and **Logbook**, folded.

Press the arrows at its top for the previous or the next Feature of the list. Press Escape to close it.

When a Feature asks nothing of you in [Your move](#your-move), the first heading says something else:

| Heading | The Feature |
| --- | --- |
| **Yours to start** | is on the Shelf: it has no Go yet |
| **Ready for your review** | has a pull request for you to read |
| **Nightjar's move** | is with Nightjar |
| **Start Nightjar** | is in the Queue, but Nightjar is off or stopped |

What Nightjar does by itself is not a step of yours. The drawer says it [under Give the Go](#what-the-drawer-leaves-to-nightjar).

### What the page changes

The page changes something only when you press a button that says so:

- **On your Tracker**: buttons such as Give the Go or Take over. A pick, a Keep or an Undo also ticks its step in the Status note, Nightjar's comment on the Feature.
- **In your own settings**: **Save** on [the Settings page](#settings).
- **In the repo's `factory.json`**: **Save as a draft pull request** on [the Settings page](#change-repo-settings).

### Give the Go from any view

**Give the Go** starts a build. Today, the Board, the Table, the drawer, [the Fleet](fleet.md#stop-give-the-go-take-over) and [the factory](#try-the-factory) all have it.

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

Each row says what to do and why the build stopped. Click it to open the drawer, or use its buttons:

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

A pull request with a conflict, red Pull checks or a request for changes is listed here too, until [the conflict is gone](#when-a-merge-conflict-is-gone). On the Board, you find its Feature under Pull request ([ADR 0039](../adr/0039-a-feature-handed-back-with-an-open-pull-request-stands-in-pull-request.md)).

A Feature that waits for another one names it. The drawer says what a Go would do before that one merges ([Troubleshooting](troubleshooting.md#a-feature-that-waits-on-another-feature)).

Last comes **Not building**: items that have the Go, but that Nightjar will not build. Each says why, and how to fix it ([A Feature isn't being built](troubleshooting.md#a-feature-isnt-being-built)).

### When a merge conflict is gone

When a pull request no longer conflicts, the page stops asking you to resolve the conflict. The Feature leaves **Your move**, unless something else waits on you, such as red Pull checks. Its Logbook page says that there is no conflict now.

This holds for a draft and for a pull request that you marked ready for review. For a Feature that builds in another repo, the page asks that repo's Code host.

The page still asks you in these cases:

- Your Code host cannot say yet whether the pull request conflicts.
- The page has not read your Code host since the hand-back, such as while it is down.
- Someone pushed to the branch while Nightjar worked. Nightjar's work then still waits on a side branch.

### A Feature with more than one step

A build can leave you [more than one move](the-go.md#when-a-build-leaves-you-more-than-one-move). The Feature's row then lists them, numbered: "1 Pick a Choice · 2 Keep or undo `package.json`". The Board and the Table show the same line.

Do them in that order, with **Give the Go** last. While a Review question or a Tripwire is still open, that button is grey and says why. You can do those steps in any of these places:

- the [Feature's page](#a-features-page-its-steps)
- [the factory](#try-the-factory)
- the pull request, for a pick
- the drawer, for a Keep or an Undo

### What the drawer leaves to Nightjar

The drawer counts only the steps you must do. It says two other things under **Give the Go**, as Nightjar can do them:

- **Open issues that a Session can fix.** The next build fixes them, then the Review runs again.
- **A merge conflict**, where a [Conflict fix](learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in) may take it. If the build leaves nothing for you, [`nightjar --watch`](reference/cli.md#nightjar-build) resolves the conflict next.

The conflict is still a step of yours when [`conflicts.enabled`](reference/factory-json.md#conflictsenabled) is off, when a person has engaged with the pull request, or when a Conflict fix gave up on it.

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

A Feature handed back with its pull request open stays here, since that is where you act ([ADR 0042](../adr/0042-a-handed-back-pull-request-says-so-on-its-row-and-in-waiting-on-you.md)). Its card leads with its Cause. The head of Waiting on you counts it, as in `+2 waiting on you, in Pull request`.

## The Table

The Table ([`/#table`](reference/cli.md#table)) lists every Feature as one row, grouped by Standing. Fold a group by its head, or sort by a column to mix them.

- **Filter** by Standing, by Outcome, or both. An Outcome is how the [Last Build](#last-build) ended: **Draft opened**, **Failed** or **Handed back**.
- **Clear filters** shows every row again. On a phone, press **Filters** to see the filters.
- **Progress** counts the Tickets built, as in "2 of 4 Tickets", or names the stage a build is in. A time that starts with `~` is an estimate.
- **Outcome** names the Cause and the move when a row waits on you.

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

In a [Conflict fix](learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in), Nightjar resolves a merge conflict by itself. A pull request's **Conflict work** sums them up, such as `3 Conflict fixes, $4.20, 1 gave up`:

- **The count** is of Conflict fixes that ended. One that paused and went on later counts once.
- **The cost** is all they spent. One that is still running adds its cost when it ends.
- **Gave up** counts those that could not resolve the conflicts. It is left out when none did.

You see it in these places:

- **The drawer**, on a line under the build.
- **The [Feature's Logbook page](logbook.md)**, under its title.
- **The conflict mark** of a pull request on the Board and the Overview. Point at the mark.
- **The same mark in the Table and Done today**, while the next move is Nightjar's. When the move is yours, those two show no mark.

No line shows when no Conflict fix ran. For the pull requests and files that conflict most, see [Measures](measures.md#which-pull-requests-and-files-conflict-most).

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

## Try the factory

The factory is a new page to try. It shows every Feature at once, and may one day replace the views above. The other views stay as they are, so you can go back at any time.

1. Press **Try the factory** at the foot of the sidebar, or open `/factory`.
2. Read the line at the top: how many Features need you, and whether Nightjar builds.
3. Read the open Feature under the wall. It is the first one that waits on you, and its heading says what it asks.
4. Do its steps in order, right there. Pick a Choice for each Open issue and press **Send**, and press **Keep this change** or **Undo it** under each guarded change.
5. Press **Give the Go**, and press it again to confirm. It is grey while a Choice, or one of several steps, still needs you.

   The next Feature that waits on you then opens.

6. Press another window or title to open that Feature instead.

**Today's page**, in the top bar, takes you back.

### The wall

Every Feature is one window, in one group:

- **Your move** comes first. It counts the same Features as Your move on [Today](#today), and only its windows are butter yellow.
- **Building**: the window fills as Tickets are built, and says how many, such as `1/3`.
- **Pull request**, **Queue**, **Shelf** and **Merged** hold the rest. Each shows at most 12 windows, then a link such as **and 5 more**.

Point at a window, or reach it with the Tab key, to read its title and state. A window of another repo has the repo's name under its number.

On a phone, or in a narrow window, those last four groups show only their name and count. Press the name to list the Features.

### The list

Under the wall, at the left, is the list of one group. It starts with Your move, in the same order as [Today](#today).

- **To list another group**, press its name on the wall, or its **and 5 more**.
- **To find a Feature**, type its title or number in **Find a Feature**, and press Enter to open the first one found. It looks in every group, and names a list it could not read under **Not searched**.
- **To move with the keyboard**, press `j` or the down arrow for the next Feature, and `k` or the up arrow for the one before. Press Enter to go into it.

### The open Feature

At the right is one Feature. If it waits on you, it shows:

- **What it asks**, then why it stopped, with the whole reason, such as the log of a failed check.
- **The steps**, in their order. A step you did shows your answer, and you can still change it.
- **Each guarded change**, line by line. If your clone of the repo does not have it, **See the change** opens it on the pull request.
- **A Session can fix**, on an Open issue that asks nothing of you.

If it does not wait on you, it shows where it is, its Tickets and what it has cost.

Each Feature links to its Logbook, its issue and its pull request, where it has them. **Stop** and **Take over** are there when [the Fleet](fleet.md#stop-give-the-go-take-over) has them for the Feature.

### Your answers

A pick or a note you have not sent stays, also while you look at another Feature. The Feature itself stays open until you give the Go.

- **If an answer can't be sent**, your pick stays, and the reason shows beside it. The same goes for **Keep this change** and **Undo it**.
- **If the page can't post at all**, as for a Feature of another repo, each step links to where you can answer.
- **If you gave the Go too soon**, press **Take it back**, on the line over the next Feature.
- **If a Feature stops waiting on you by itself**, it stays open. The line says where it stands now.

After the last Feature, the page says that nothing waits on you. It also names what is building and which pull requests are ready to read.

You can bookmark a group or an open Feature, as each has an address of its own. The browser's Back button works too.

**On a phone**, or in a narrow window, the open Feature has a screen of its own, and the other pages are behind **Menu**. See [Try the factory on your phone](phone.md#try-the-factory-on-your-phone).

### Leave it open

You can leave the page on. It follows the Features as they move, and keeps yours open.

- **If your Tracker can't be read**, the page keeps the last answer and says how old it is. With no earlier answer, the groups say **could not be read**, and the page says why.
- **If the page can't tell all that waits on you**, it says that nothing **is known to** need you. There may be more.
- **If [`nightjar ui`](reference/cli.md#nightjar-ui) stops**, a line at the top says so after about 2 seconds, with the time the page last heard from it. Start it again in your repo, and the page connects by itself.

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

Each tab says where its settings are kept, and when a change counts. A tab says **not saved** while it holds a change you have not saved.

**Your settings** lists every key of [your own settings](settings.md), with its value, its default and what it does. To change them:

1. Change the fields you want. Clear a field to go back to its default.
2. Read the list of changes beside **Save**, such as "Daily limit $60 → $80".
3. Press **Save**. Nothing is saved before that.
4. Press **Undo** to put back the values from before. The page offers it until you save again or leave.

A running Nightjar picks up some keys by itself, and needs a restart for others ([When a change counts](settings.md#when-a-change-counts)). If the run uses another value than the page shows, a note beside the setting says why. Either the run needs a restart, or it was started with a flag that wins, such as [`--parallel 3`](reference/cli.md#nightjar-build).

If you cannot save:

- **A value is not allowed.** What the setting needs shows under its field.
- **The file changed since the page was drawn.** Press **Reload**, then make your change again.
- **The file does not load.** The page shows what is wrong in place of the fields.
- **You are on your phone.** Only limits and pace have fields there ([What your phone can change](phone.md#what-your-phone-can-change)).
- **It is `app`.** Change it with [`nightjar app`](reference/cli.md#nightjar-app). When `NIGHTJAR_APP_ID` and `NIGHTJAR_APP_KEY_FILE` are set, they win.

### Change Repo settings

The **Repo settings** tab holds what your [`factory.json`](configure.md) sets for everyone who works in the repo. The page saves a change as a draft pull request, so your team can review it like any code.

1. Change the fields you want. Clear a field to take the key out of the file.
2. Read the list of changes beside **Save as a draft pull request**. To drop them all, press **Discard changes**.
3. Press **Save as a draft pull request**. The page then links to the pull request, which lists each key with its old and new value.
4. Review the pull request and merge it.
5. Pull in the checkout Nightjar runs in, and restart a running Nightjar.

Your checkout does not change. Nightjar makes the change on a new branch, whose name starts with `nightjar-settings/`. It never fixes, publishes or builds on that pull request.

**To change more while the pull request is open**, use the same fields:

- The fields show the pull request's values. One that it changes says "changed in #7", with your base branch's value beside it.
- The button reads **Save to pull request #7**. Each save adds one commit to that pull request.
- The pull request's description lists every key that differs from your base branch. What you wrote around that list stays.

**After the merge**, the page says "Merged, not in use here yet", with the two steps left for you:

1. Pull in the checkout Nightjar runs in.
2. Restart a running Nightjar. It reads `factory.json` only when it starts.

The note goes away once you have done both.

If you close the pull request without merging it, your next save opens a new one.

These have a field:

- [`check`](reference/factory-json.md#check), [`quickCheck`](reference/factory-json.md#quickcheck), [`setup`](reference/factory-json.md#setup) and [`allowedCommands`](reference/factory-json.md#allowedcommands), one command on each line
- [`model`](reference/factory-json.md#model) and [`effort`](reference/factory-json.md#effort)
- each key of [`limits`](reference/factory-json.md#limits)
- a switch for [`review`](reference/factory-json.md#review), [`preflight`](reference/factory-json.md#preflight), [`verifier`](reference/factory-json.md#verifier), [`pullChecks`](reference/factory-json.md#pullchecks), [`conflicts`](reference/factory-json.md#conflicts) and [`publish`](reference/factory-json.md#publish), which keeps their other keys

The other keys your file sets are listed under **Read-only here**, each linked to what it does. To change one, edit the file and commit it.

If you cannot save:

- **Someone else pushed to the settings pull request.** Nightjar never writes over their work, so the page has no fields. Go on in the pull request, or merge or close it first.
- **The page cannot read the pull request's branch.** It shows what git said. Reload the page to try again.
- **The Code host does not answer.** The page says so, and shows the pull request as it last read it. Reload the page to try again.
- **A value is not allowed.** The reason shows under its field.
- **The base branch has another value than the page.** Pull first and press **Reload**, which drops the changes you had not saved. Then make your change again.
- **The open pull request has another value than the page.** Press **Reload**, then make your change again.
- **The push or the pull request is refused.** The page shows what git or your Code host said. If the branch was pushed first, the page names it, so you can open the pull request yourself.
- **You are on your phone.** Repo settings are read-only there, as they hold the commands Nightjar runs ([What your phone can change](phone.md#what-your-phone-can-change)).

## A Feature's page: Copy Case file

On a Feature's page (`/features/42`), press **Copy Case file**. It copies the [Case file](diagnose.md): everything Nightjar knows about the Feature, to paste where you ask for help.

If the browser refuses to copy, the page selects the text for you. Copy it with Ctrl+C (Cmd+C on a Mac).

## A Feature's page: its steps

What waits for your answer is in the **To settle** tab of a Feature's page. [The Logbook](logbook.md#open-it) says when the tab is there, and what the box above it tells you.

When a build leaves you more than one move, or a Tripwire, the tab numbers the steps in the order to do them. Click one to open it:

- **Pick a Choice** opens the Review's questions, each with its Choices and **Send**.
- **Keep or undo** opens each guarded file, with a link to its change. **Keep this change** marks it done, and **Undo it** has the next build put the file back first ([Tripwires](pull-request.md#tripwires)).
- Any other step says what its Cause asks.

**Then the Go** comes last. The button is grey until each question with Choices has a pick, and each guarded file has your Keep or Undo. A pick you make on the pull request counts too, within about a minute.

For a Feature of another repo, the button is never grey. But [a Go while a step is still open](the-go.md#a-go-while-a-step-is-still-open) starts no build there either.

The Logbook and each Session's page are in [The Logbook](logbook.md).

## Failed Pull checks

When the Pull checks on an open draft are red, the Feature's drawer and its page list them:

- **Each failed check**, with the job and the step that failed, where your Code host names them.
- **The commit** they ran on, in short form.

The log is on the pull request.

If the commit is not Nightjar's, such as one you pushed yourself, the page says so. Nightjar then leaves the draft to you, and does not fix it by itself.

While Nightjar builds on the draft, only the Feature's page has the list. The drawer has it again once the build ends.

The list goes away once the checks are green or running again. You see it also when [`pullChecks.enabled`](reference/factory-json.md#pullchecksenabled) is off. A pull request that you marked ready for review has no list, as the page does not read its Pull checks.

## The docs, on your machine

The page has a copy of these docs at `/docs`, for the version of Nightjar you run. It needs no network. Open it with **Read more** in **How this works**.

The docs on the web are the same pages for the newest Nightjar, so they can describe something your version does not have yet. A link at the top of each page opens it there.

- **Search** with `/` or Cmd/Ctrl+K. It finds Articles, headings and key terms.
- **A word with a dotted underline** is one of Nightjar's own. Point at it, or tap it, to see what it means.
- **On a narrow window**, the list of Articles is under **Contents**.

## The page in a window of its own

In Chrome or Edge, click the install icon at the end of the address bar. The page then opens as an app, in a window you can keep on a monitor of its own. It shows nothing while [`nightjar ui`](reference/cli.md#nightjar-ui) is not running.

Next: [The Fleet](fleet.md)
