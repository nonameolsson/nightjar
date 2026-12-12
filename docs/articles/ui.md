# `nightjar ui`

A page about the repo's builds, served on your own machine: what builds now, what waits on you, and how well the factory has worked.

## Start it

```bash
nightjar ui [--port PORT] [--allow-host NAME]
```

`nightjar ui` serves the page on 127.0.0.1 (default port 4545). It listens on 127.0.0.1 only, and answers only a request whose `Host` is that address or `localhost`; `--allow-host NAME` adds one lowercase DNS name (no scheme, port, wildcard or IP address) for a proxy that carries a private network to it, as `tailscale serve` does, and then also takes a write whose `Origin` is `https://NAME`. The page has no sign-in: whoever the proxy lets through can give the Go, so keep the name on a network only your own devices join ([Open the page on your phone](phone.md), ADR 0031).

The page is one panel on a warm neutral canvas, with the views down a sidebar at its left. At the sidebar's foot, a switch picks its theme: **System** (the default) follows the machine's light or dark scheme, **Light** and **Dark** hold one. The browser keeps the choice, so each browser has its own.

## What the page shows

Building, spend and the Transcripts come from `.factory/`. The Queue, Waiting on you and the Shelf come from the Tracker `factory.json` names, read as a run reads it, for the person a run builds for, when the page opens and once a minute, so all three show while Nightjar is off.

The sidebar lists the views: **Today**, the **Board**, the **Table**, the **Overview**, the **Fleet**, **Measures** and the **Survey**, then the pages of their own, such as **Workflows**. The page explains none of its marks in place: the **?** button at the top of every view and page opens **How this works**, which says what that page is for, links to each part of this guide that covers it, and opens the whole of it with **Read more** (see [The Handbook](#the-handbook)).

A Feature's title on Waiting on you, the Queue or the Shelf opens its detail panel (Escape or Close shuts it), read from the Tracker as it opens: the spec, then its Tickets in Build order, each open or closed with its Signals, what blocks it, and its acceptance criteria folded until opened. A Ticket that waits on a Ticket of another Feature says which Feature in a Muted line, such as `Waits on #472, a Ticket of Feature #471 · draft open · #520`, with the pull request linked and where the Blocking Feature stands in words (the states are listed in [A Feature that waits on another Feature](troubleshooting.md#a-feature-that-waits-on-another-feature)); the Ticket contract tally's fault names the same, as `nightjar doctor` does. With a Tracker module that cannot find a Ticket's Feature, the line says only that the blocker is of another Feature. A Lone issue's body is both its spec and its one Ticket. Tracker text shows as Markdown with its HTML stripped, so a body cannot run anything on the page; a failed read says why in the panel, with a link to the Feature on the Tracker. The page reads the Tracker and never assigns, comments or moves a Tracker state (ADR 0009, ADR 0002).

## Today

Today (`/#today`, the page that opens) is what needs you now, what builds, and what got done today.

### Your move

**Your move** lists the Features that wait on you, grouped by their Cause with the mark the Table gives it. A row is the Feature and its Cause, and nothing more: what to do lives in the drawer its title opens, and in the Cause's tooltip. A Cause with two Features or more gets a heading with its count; a Cause with one Feature gets no heading, and its row says the Cause's name instead. A row's buttons show when you point at it or tab to it (always, on a touch screen):

| Cause | Buttons |
|---|---|
| Question to answer | Answer, on the Tracker |
| Out of reach | Open on the Tracker (it says the Tracker's name, as Open on GitHub) |
| Review not satisfied, Pull checks red, Note to read | Open pull request |
| Changes requested | Open pull request, Give the Go |
| Check failed, Merge conflict | Give the Go, then Open pull request when there is one |
| Machine problem, Passing fault | Give the Go |
| Stranded | Give the Go |
| Cause unknown | Answer, where `needs-info` or `needs-human` asks you |

A Feature that waits for other Features to merge first gives Give the Go, whatever its Cause, and its row says which Features it waits on. A pull request's row always links it. A Cause unknown row shows the first line of the recorded reason. A pull request handed back with no Cause recorded goes in the group of its Code host facts, as one not handed back does. The drawer starts with the Cause's move, one sentence of what to do, then the whole reason and the Next step.

### Running

**Running** lists what builds now and what waits for a Slot, with any Feature waiting for a retry and its Cause.

### Done today

**Done today** counts the pull requests opened and merged today, then lists each with its Logbook, its time and its cost.

### The run's header

The header over every view says whether Nightjar is watching, when the Tracker and the Code host were last read, and today's spend, Features built and Features that wait on you; spend past the Daily limit is marked with its amber cross.

## The Board

The Board (`/#board`) sets each Feature on the Mat of its **Standing**, the one place it stands now. Each Mat has how many it holds beside its name:

- **Shelf**: yours, with no Go yet. Give the Go to build it.
- **Queue**: has the Go. Waits for a free Slot.
- **Building**: a Slot holds it. Nightjar is building it now.
- **Waiting on you**: needs info, needs a person, or its last build failed.
- **Pull request**: its pull request is open, draft or published.
- **Merged**: its pull request merged in the last 7 days. It starts folded; the browser keeps whether you fold a Mat.

A Mat widens or narrows into place when you fold it, and a card that moves to another Mat as its Feature's Standing changes slides there, so you can follow it. With your system set to reduce motion, they change in place and fade instead.

The Shelf is the person's open Features that carry no Signal yet, a stray ready aside, work they could give the Go: newest update first, at most 50, then "and N more in the Tracker" as a link. An item with no Tickets is marked as a Lone issue. A Tracker that cannot list a Shelf ([Custom adapters](../custom-adapters.md)) gets "Shelf is not available from this Tracker", and the rest of the page works. The page says when it last read them. When a read fails, it keeps the last lists and marks their age. A read that fails because the machine has no network says what failed and "no connection to" the host, such as `gh could not list the assigned issues: no connection to api.github.com`; hover it for the whole fault. A Feature that waits for its next try after a Passing fault says the same.

A card whose Feature has a Ticket that waits on a Ticket of another Feature, a Blocking Feature, says so in one Muted line among its facts: `Waits on Feature #471`, or `Waits on Features #471, #480`. It shows on Shelf, Queue and Waiting on you cards, and on a Pull request card whose draft is partial because of the wait; a Building or Merged card has none. `#471` opens that Feature's drawer when it is on the page, else its page on the Tracker; where it stands is in the drawer of the Feature that waits, not on the card. To find them the page reads each of those Features' Tickets when it reads the Tracker, a few at a time, and each Blocking Feature once however many cards name it. A Tracker module that cannot find a Ticket's Feature ([Custom adapters](../custom-adapters.md)) gets no line.

A Feature that Nightjar handed back because every open Ticket of it waits on a Blocking Feature is not asking a question, so its Waiting on you card, its drawer's move box and its Your move row on Today say so: `Another Feature has to merge first: see to Feature #471, then give the Go again.`, naming each Blocking Feature when there are several (`Other Features have to merge first: see to Features #471 and #480, then give the Go again.`). The card's Next step line is the Status note's, with each number said for what it is; the steps are in [A Feature that waits on another Feature](troubleshooting.md#a-feature-that-waits-on-another-feature). Any other needs info keeps `Nightjar could not go on without an answer`. The page tells the two apart by the Blocking Features the build recorded with the hand-back, so a hand-back from before this has no such sentence.

### Its marks

A card's mark says where its Ticket stands: a filled disc is **built**, a turning one is **building**, an amber one **needs a person**, and an empty slot is **waiting**. Beside it, an arrow says who moves next: **you** or **Nightjar**.

A card that has built shows its **Steps bar**, one segment per part of the build, in order: **passed**, **passed after a retry or a round**, **failed**, **running** (marked now), **stopped the build**, **not reached** and **not needed**. Each segment names its part and its state in its tooltip.

### A Pull request row

A Pull request row on the Board, and in Today's Done, is two lines: the Feature's id and title, then its pull request's draft or published mark, the one worst fact the Code host gave of it, with the mark the Table gives it (a conflict, else red Pull checks, else changes requested, else Pull checks running, else green) and how long ago it opened (`2h ago`, the exact time in its tooltip), with Open pull request as a link under them. Who moves next shows only when it is Nightjar, as a pull request otherwise waits on you. Everything else is in the drawer its title opens: when it opened, every fact the Code host gave, how many recent runs built it, the last run's time and cost, its Tickets and Steps bar, and the cost by part of the build and by model. A Feature handed back while its pull request is open ([ADR 0042](../adr/0042-a-handed-back-pull-request-says-so-on-its-row-and-in-waiting-on-you.md)) leads its row with its Cause beside Waiting on you's amber diamond and one short line of why (a Review's Open issues counted, as `2 Open issues (Standards, Spec)`, else its reason's first line), then the buttons of its Cause before Open pull request ([Your move](#your-move) lists them); the drawer lists its Open issues, its whole reason and every line of its Next step. Waiting on you's Mat says how many such Features stand in Pull request (`+1 handed back, in Pull request`), so its count never reads as nothing waiting while one does. On a wide Board a Mat with nothing in it takes half a column, leaving the room to the Mats that hold Features.

## The Table

The Table (`/#table`) lists every Feature as one row, under a head row for each Standing. Each head has the Standing's mark, its name and how many of its rows show; the heads hide while a column's sort mixes the Standings, and each row then shows its Standing's mark before its title. A head's name folds its rows away under it, and pressing it again brings them back, with a short fade (none when your system asks for reduced motion); the page remembers which Standings you folded, and a column's sort shows every row again. A row says nothing its head already says: there is no State column, a Merged row gives only when it merged, and a row with no Ticket count leaves Progress empty. Who moves next shows only where it is not the Standing's usual, as for a pull request Nightjar is fixing. The one control a row shows at rest is Waiting on you's Answer or Give the Go; its pull request and its Logbook appear at the row's end when you point at it or tab into it (on a touch screen they stay in view, and a title that opens the drawer leaves the Logbook to it). A Pull request row's Outcome marks each fact of its pull request with a shape of its own as well as a colour: a conflict as a red square with a bang, Pull checks red as a ring with a cross, changes requested as an amber diamond, Pull checks running as a half-filled ring, Pull checks green as a green disc with a tick. The first three sit on a tinted chip, as each one stands in the way. Those to fix (a conflict or red Pull checks) come first, then changes requested, then running checks, then green ones, and the Pull request head counts each fact by its mark, such as "1 conflict" and "2 Pull checks green". Whether a pull request is a draft is in its link. The Board's Pull request Mat draws the same marks on its cards, lists those to fix first, and counts each fact beside its name, a mark and a number each (under the name where the Mats stand side by side). On Today, Your move's Pull checks red, Merge conflict and Changes requested groups wear the same mark and chip on their name, and a pull request in Done shows its facts by their marks. The Overview's Pull request section does the same as the Table: its rows to fix first, each fact by its mark at the row's end, and a count of each fact beside its name. On the Fleet, a Feature in Pull request that is still in play there (its Build handed back or failed after its draft opened) shows the same marks after its Standing, worst first, and a Sweep grid's Pull request column draws them too: its Pull checks, and a conflict with its base or a trusted request for changes beside them, worst first.

The Table's rows carry the same Steps bar as the Board's cards ([Its marks](#its-marks)).

## The Overview

The Overview (`/#overview`) is the whole run on one page: the run's current build, what waits on you, the Queue, the open pull requests, the Last seven days counts with one line of the last 30 days, and every Logbook. Its Pull request section reads as the Table's does, and a count of the Last seven days opens the Table filtered by its outcome.

## The Fleet: Stop, Give the Go, Take over

The page's one write is on the Fleet, which is for finding a Build that is stuck or failing and acting on it. It lists each Feature still in play (its latest Build Failed, was Handed back, Stopped or Paused, is Building or is Queued) as one line on its repo's shelf, its Builds drawn as a run of marks and opened beneath it as a history (a reason a newer Build gave already reads "Same reason as the 3rd Build"); the buttons act on a Feature's latest Build. When the run builds in more than one repo, the sidebar lists them under **Repos**, the Home repo first and then the others by how many of their Features need you (see the health strip below), with that count beside Waiting on you's amber diamond; a repo the page cannot read shows the diamond and says why. A repo opens the Fleet with its Repo menu set to that repo (`/?repo=<name>#fleet`), which stays your choice as one made in the menu does; on a phone the repos are one menu. Every repo's lines share their columns, so the shelves line up under one another, and a Build's Logbook and pull request are plain links. A line says when its latest Build ended under **When**: how long ago for one that ended today (the time is in its tooltip), the day and time for an earlier one, or how long one that is Building has run. Its **Standing** shows only where it says more than the state beside it, so a Queued Build of a Feature in the Queue, or a Building one in Building, leaves it blank. A Feature whose title the page has not read yet says "title not read yet" rather than its id twice. A Feature's id opens it on the Tracker in a new tab, and carries the opens-elsewhere arrow. While a Build runs a Workflow, its line names the Step it is on and where that is among them, such as "lint-fix, Step 1 of 3", under **Standing** (which a Building Feature leaves blank otherwise); each Step's standing is in its tooltip. On a phone each line stacks as a block instead of a table you scroll sideways: the latest Build's state with when it ended and its cost, then the id and title on one line, then why it ended, then the run of marks and the Standing, then the buttons, packed from the left, the one the Cause's move names first and widest.

A Building line's cost includes the Session in flight, estimated from its Transcript until its ledger line is written, marked with `~` (such as `~$13.85`); before either says anything it shows "—", not known until its first Session ends, rather than $0.00. A Queued Feature that has not run yet leaves its cost blank.

Under a line whose latest Build Failed or was Handed back, a row says why: the Cause its Logbook recorded (such as **Machine problem** or **Stranded**) and the reason, to two lines, then what to do about it, such as "Fix what failed on the machine that ran Nightjar (its setup, git, signing or the sandbox), then give the Go again." A Build that ended with no outcome reads as Stranded. A Building line that is Stuck or Costly gets the same row: Stuck says nothing has been written to its Logbook or its Transcript for your Stuck time, and to open its Logbook and Stop it if it hangs; Costly says what its running work has cost against its cap, and that you can Stop it or let it run on to its cap, where Nightjar hands it back to you. The move always sits under the reason. Where more than one Feature in play shares a Cause and each offers Give the Go, the row offers **Give the Go to the 2 Features with this Cause**, so after fixing one shared cause (a machine problem, say) one button, pressed twice, gives the Go to them all. Open the Feature (the arrow at its line's start) to read each Build's reason whole: its Builds newest first, the latest's mark ringed as in the run, each with how long it ran ("<1m", "3m 20s", "41m"), and its pull request linked once, on the newest Build that shows it.

Each mark in a line's run is one of its Builds, oldest first, the latest ringed, drawn in its state's shape and colour: **Queued**, **Building**, **Handed back**, **Draft opened**, **Failed**, **Stopped** (a square with a square at its heart) and **Paused**, as the Logbook names them. A Feature with one Build draws its one mark. The marks link to each Build in the Logbook, but they are left out of the Tab order, as the opened Builds hold the same links: **j** and **k** move between the lines shown (or the up and down arrows, from a line's open button), **o** opens or closes the line you are on, and **g**, **t** and **s** move onto its Give the Go, Take over or Stop and ask, the same key again pressing it.

A Feature whose latest Build opened its draft, or whose draft merged, is settled: it has left the Fleet, which has nothing left to do for it, and you find it on the Board, the Table and Measures, and its history on its Logbook page. When every Feature is settled, the Fleet says nothing is in play.

The health strip at the top counts the Features that **need you**, are **building now** or are **queued**, and each of those is a switch, drawn as a chip, that shows only those Features; press more than one and the lines of each show. A Feature on the Fleet needs you when it waits on you as Today's Your move counts it (in Waiting on you, which a Stop or a Take over puts it in, or in a pull request that asks more of you than a review), when its latest Build Failed and it is not back in the Queue, or when it is Stuck or Costly; its line is washed, red for a Failed Build and amber otherwise. So the Fleet's count and Today's can differ only where that says: the Fleet adds Stuck and Costly Builds and a Failed one Today has not placed, and Today adds Features the Fleet does not list (one whose draft opened, or one with no Build on this machine). The lines that need you come first in each repo, those spending money now first: Costly, Stuck, then Failed, Handed back and the rest that wait on you; then Building, then Queued. The sidebar's Fleet entry carries the same need you count, beside Waiting on you's amber diamond. After the switches, in plain text, are the Features that failed in the last 24 hours and the spend today, which, where the Fleet lists more than one repo, opens each repo's spend beneath the strip; Escape or a click anywhere else closes it. **Show every Feature's Builds**, beside the count of Features in play, opens every line's Builds, and then hides them. Where the Fleet lists more than one repo, the **Repo** menu sits beside it; **More filters** opens beneath itself the menus that narrow the lines by when their latest Build started, Feature (one whose title is not read yet says so), base branch and Sweep. While a filter is on, a line after More filters says how many Features show, and **Clear filters** takes every filter off, and filters that leave no line say so, with Clear filters beside the words. A Stopped or Paused line that waits on you gets a reason row too, saying what ended it and that Give the Go builds it again. A Stuck or Costly Build says so in words beside its state, each with a mark of its own shape. The column heads are drawn once, over the first shelf.

- A Feature whose latest Build is Building offers **Stop**, which asks the run that holds its Slot to end it: the running Session ends, the Tickets already committed stay on the branch, the Session's uncommitted work is thrown away (kept on an attempt branch, as on Ctrl-C), the Slot takes the next Feature, and the Feature gets needs a person and loses agent-working, so it waits on you; its Logbook records the Stop, and the Build turns Stopped. A Stop that comes after the Build ended changes nothing and says so.
- **Give the Go** (a Failed, Handed back or Stopped Build whose Feature has no Go and is not building) clears needs info and needs a person and puts the Go on its Feature.
- **Take over** (a Queued, Building or Failed Build) takes the Go off and puts needs a person on it.

Give the Go and Take over are offered only on the Feature's latest Build, since they act on the Feature, and never on a Feature whose pull request has merged. A Draft opened Build is not on the Fleet, so Take over on one is on its Session's page: it keeps Nightjar from going on with the draft by itself, as a Feature that needs a person is left alone. The buttons keep their places from line to line, all one width: Take over first, then Give the Go or Stop (no line offers both). The one the line's Cause names in its move (Give the Go after a Machine problem, Take over for Out of reach, Stop on a Costly Build) has a dark border and bold words. Each of the three asks for a second press before it acts ("Stop it?", "Give the Go?", "Take it over?"), and waits for it: an ask is called off by Escape or by a click or focus elsewhere, never by a clock. Give the Go and Take over are a Signal written in your name when you press its button. A row beneath the line says how it went: what is on its way ("Stopping #283, Invoice PDFs…", with the Building mark until the Build ends), then the outcome, with the Tracker's reason when it refused, or what to do next when the page itself could not take the press (ADR 0021). The row goes once the line moves on (a Stop that went through turns it Stopped); a fault stays until then, or until you dismiss it. Focus stays on the button you pressed, or, when the line leaves, moves to the next line's open button.

A press can take its line off the Fleet: Take over on a Queued line takes the Go off, so the Feature waits on you and has no Build in play. A notice pinned at the foot of the Fleet, so it shows wherever you pressed and moves no line, then says where it went ("Taken over #275, Saved filters v2. It left the Fleet and waits on you on Today.") with **Give the Go** to undo it in one press. It stays until you dismiss it or press again, never on a clock. The reason row's Give the Go to every Feature with a Cause says its progress and outcome there too.

A Session's page offers the same three buttons in its header, on the Session's Build, on the same terms: only where that Build is the Feature's latest, and each where the Feature's line would offer it; they post the same write, which checks each press again. The page refuses a write whose `Origin` or `Sec-Fetch-Site` header names another site.

## Measures

The **Measures** tab (`/#measures`) says how well the factory has worked over the last 7, 30 or 90 days. It shows 30 until you pick another, each number beside the same number of days before it (an arrow and words such as "$1.10 less"; with no Session recorded before the period it says so). The period you pick is in the URL (`/#measures/7`, `/#measures/90`; `/#measures` alone is 30 days), so a reload keeps it and a period can be bookmarked; on the tab, the keys 7, 3 and 9 pick 7, 30 and 90 days, as the buttons do (not while you type in a field, nor with a modifier held).

A figure that rests on fewer than three merges or drafts in this period or the one before, or whose merges are outnumbered by drafts not read from the Code host yet, gets no arrow and says why in words ("1 merge, too few to compare", "too soon to compare"): Merged pull requests rests on the drafts it is out of, Autonomy, the spend per merged pull request and the time to merge on the merges, the median cost per pull request and the time to one on the drafts. Lost or reworked keeps its arrows, since dollars over a whole window are no small sample, unless the days before spent nothing ("nothing spent the 30 days before").

### What it lost or reworked, and what to change first

Each window leads with what it lost or reworked: the dollars of every row of Lost or reworked below added up (each Session counted once), their share of the window's spend, how much of it is yours to fix, and under them the change from the days before, which compares the whole total, such as "$38.77 lost or reworked, 52% of the $73.88 spent; $24.50 of it yours to fix" over "▲ $22.81 more than the 30 days before (29% of spend then)". Yours to fix is all of it but what no change to the repo prevents: the Builds that were stopped (by you, a Pause, your push or the run's end) or failed on a Passing fault, and the Sessions tried again after one; the lead leaves that part out when there is none, says "none of it yours to fix" when it is all of it, and the row that holds it says it under its dollars ("$13.99 of it stopped or failed on a passing fault").

Straight under the lead, **Change first** names the one or two rows of Lost or reworked with the most dollars yours to fix (else the most frequent), a line each: its name, a link that opens its row, scrolls it into view and lights it for a moment, and those dollars ("$19.01 yours to fix" where the row holds more); a row spent wholly on Builds that were stopped or met a Passing fault is never one. What to change is said in the row, which ends on a link back to Change first.

When the Code host could not be read, a line over the figures says so, marked with Waiting on you's amber diamond, and says what to do (`nightjar doctor`, and for GitHub `gh auth status`).

### The six figures

Six figures follow (three where the Code host cannot say what merged), each name but Time to pull request opening its definition under it:

- **Merged pull requests**, of the drafts opened in the window;
- **Autonomy**, the share of merged pull requests whose commits are all Nightjar's (a commit is Nightjar's when its message carries a `Factory-` trailer, as every commit it makes does, so a merged pull request with even one commit a person added counts against it);
- **Median cost per pull request**, the median of what the Builds behind a pull request cost: the Build that opened the draft, then every Feedback round, Pull-check fix and Conflict fix after it, until the next build from the Go or the next Build that opens a draft (a Build that failed before the draft is a Build of its own, so its cost is left out);
- **Spend per merged pull request**, everything the window's Sessions cost, failed work included, divided by the pull requests that merged;
- **Time to pull request**, the median from the start of the build from the Go (the Build the Fleet calls a build) to its draft;
- **Time to merge**, from a draft opening to its merge, the time it waited on your review: "median of 11 merges" from three merges up, and under three what the one merge took ("1 merge") or the average of two ("average of 2 merges").

A median time reads in whole minutes under an hour ("38 min"), hours and minutes under a day, then days and hours. A share that rounds to 0% without being nothing reads "<1%".

### Lost or reworked

Then **Lost or reworked**, the costliest first, each Session counted in one row only (the "How each Session is counted" fold under its heading says so): the Builds that failed, were handed back or were stopped (every Session of such a Build is counted there and nowhere else), then on the Builds that opened their draft the Fix and Quick rounds (the Fix rounds and Quick rounds that Where the money went splits), Review rounds, Feedback rounds, Pull-check fixes and Conflict fixes (each with the mark the Table gives red Pull checks and a conflict), and Sessions that failed and were tried again, each with its dollars, its share of the window's spend and its change; then what cost no Session of its own: the tool calls the sandbox refused, by the call, flaky tests, by name, setup commands that failed, and pauses. **Open all**, beside its heading, opens every row, and reads **Close all** once they are all open. A kind that had something in the days before but nothing in this window gets no row: one line names them ("None this time: Flaky tests (1 before)").

Each row opens to the Features, Sessions, calls or tests behind it, linked to their Logbook and Session pages, each Feature named by its title where the page knows one (from `.factory/`, the Tracker or its pull request), and says what to change; the Builds that did not land are grouped by how and why they ended ("Failed: git commit failed: the index is locked, 2 Builds"), the costliest reason first, each with its Features under it, and a row with more than eight opens the rest in place ("and 4 more"). What to change:

- `allowedCommands` for the refused calls it can allow, with those commands ready to copy into its list, each call it cannot allow marked "stays denied: network" or "stays denied: git writes" (or "not a command");
- `quickCheck` for red checks, or, once the repo has one (factory.json names it, or a Quick round ran in the window), the repo's guidance for what keeps failing the full check;
- the repo's guidance or the spec for what the Review or you keep asking for;
- `nightjar retro` for the Builds that did not land (it reads the last 30 days, whichever period is picked);
- a smaller Ticket, or a higher `limits.ticketUsd`, for a Session that reached its budget;
- fixing or quarantining a flaky test;
- and `dailyUsd` for Pauses on the Daily limit.

A row with nothing to change, such as a Pause on a Rate limit, says so.

### Where the money went, and Flow

**Where the money went** splits the spend by kind of work, every Session counted (each kind of rework, such as Review rounds, says how much of it was spent in Builds that did not land, such as "5 Sessions, $2.00 of it in Builds that did not land", which Lost or reworked counts with those Builds, so the two reconcile), and by model (with the share of input read from the cache), and draws each day's spend against the Daily limit, a day over it in amber with the run header's plus mark, the costliest day's dollars and the limit labelled on the chart and a date each day, week or fortnight under it (a screen reader gets a table of every day, each day over the limit saying so).

**Flow** follows the Builds that began from the Go in the window, as its heading says: how many began, how many of them opened a draft and how many merged (a set apart from the figures', which count every draft opened in the window whenever its Build began), and how many were handed back, failed or stopped; under it, one line counts the window's Sessions by how they ended (done, failed, paused, stopped, questions or gave up, read from each ledger line's `end`, and for a line written before it had one, from the words of its outcome) with the median a Session ran. Under every period, set apart by a line, as it counts its own 30 days whichever period is picked, **Retros** measures each Retro whose Feature's pull request merged (the record's `feature`, the pull request its Logbook opened, and the merge time the Code host gave), newest merge first, each headed by its Feature's number and title, the Retro that made it and the day it merged: a small table compares the Builds started in the 30 days before the merge with those started after it, by the share of their Sessions that failed or handed work back, Fix and Quick rounds per Ticket, Review issues per Build on each axis (each issue once per Build), Review rounds per Build, and a person's commits (those with no `Factory-` trailer) per merged pull request, and a Change column says how each moved, with an arrow and words and no colour ("15 points lower", "0.1 fewer per Build", "the same"). A side of fewer than five Builds shows its counts alone ("2 of 9 Sessions", "3 fix rounds, 2 Tickets"), never a share or a rate, and its table draws no change ("too few Builds to compare"); the after side reads "12 days so far" until it has its 30 days. A Retro that proposed a Feature none is linked to is named under the tables as not measured, with the command that makes its Feature from its file (`nightjar create .factory/plans/retro-<date>.md`) ready to copy, and a note that a Feature already made without its file cannot be linked; with no Retro's Feature merged, the section says so. The advice to run `nightjar retro` in Lost or reworked links to it.

The Overview keeps one line of the last 30 days under its Last seven days counts (Lost or reworked with its share of that month's spend, "$38.77, 52% of $73.88", Merged pull requests, Autonomy, both costs, named as the tab names them) with a link to the tab.

### Where the numbers come from

The pull requests, and when their Builds began, come from each Feature's Logbook in `.factory/logbook/`, the Builds from the Logbooks and the ledger as the Fleet reads them, and the costs from `.factory/runs.jsonl`; a Feature built again on the same branch counts as one pull request, and a draft that no Build of its Logbook holds counts as a pull request but has no time or cost to measure.

Merges and Autonomy ask the Code host which of those pull requests merged, when, and who made their commits (`pullState`; GitHub and Azure Repos have it), at most once an hour, and keep the answers in `.factory/measures.json` for 180 days, enough for 90 days and the 90 before; a merged pull request is not asked about again, and a pull request opened since the last read shows as "not read yet" ("of 19 drafts, 6 not read yet"), and the tab's heading says when the merges were last read ("merges read 09:56 PM, once an hour"), apart from the run header's read of the open pull requests. A Code host module without `pullState` ([Custom adapters](../custom-adapters.md)) gets the tab without Autonomy, merges and the spend per merged pull request, and the tab says why in plain words. Nothing is sent anywhere: the measures come from `.factory/` and the Code host alone.

## Survey

The **Survey** tab (`/#survey`) shows the newest Survey that `nightjar survey` wrote: where the code is large, busy and untested, and every candidate the Survey ranked, each on a card. A card's **Make this the Feature** makes that candidate a Feature on the Tracker with no Signal, only when you press it ([Make this the Feature](survey.md#make-this-the-feature)). What it draws is in [The Survey tab](survey.md#the-survey-tab).

## The Workflows page

The **Workflows** page (`/workflows`) draws each Workflow of `factory.json` as a map of the build loop, with the Workflow's Steps at their points. It reads `factory.json` on every request and shows no live state. The page lists each Workflow in a line, and a Workflow's own page (`/workflows/<name>`) holds its map and what it adds to the loop. They show:

- The Workflow's `description`, one line under its name on both, when it has one ([A Workflow's description](workflows.md#a-workflows-description)).
- On each box of the map that starts a Session, its budget, time limit, model and effort, when the box is opened. The boxes that run on the build's defaults (Build each Ticket, the Feedback round, the Conflict fix and the Pull-check fix) show the Workflow's `model` and `effort` where it sets them, else the top-level ones; the Review, the Review rounds and the Preflight show their own, never the Workflow's ([A Workflow's model and effort](workflows.md#a-workflows-model-and-effort)).
- For a Step, its own `description` when its box is opened.

## A Feature's page: Copy Case file

A Feature's page (`/features/42`) has a **Copy Case file** button over its content, at the right, which puts the Feature's Case file on the clipboard: the button reads "Copying…" while the page reads the Tracker and the Code host, then "Copied". If the browser refuses the copy, the page shows the Case file selected in a read-only box, to copy with Ctrl+C (Cmd+C on a Mac) beside a link to the file, and a read that fails says what the page answered; it can be reached and pressed from the keyboard.

The page serves the same Markdown at `/features/42/case-file.md` as `text/markdown`, made by the module `nightjar diagnose` prints from, so the button and the command never differ ([Diagnose a stuck Feature](troubleshooting.md#diagnose-a-stuck-feature-nightjar-diagnose)). It reads the Tracker and the Code host the page already holds, and writes nothing; a read that fails says `could not read` in its section and the rest still prints. A Feature nothing was recorded for on this machine has no button, and its Case file answers 404.

The Feature's Logbook, and each Session's page, are in [The Logbook](logbook.md).

## The Handbook

The **?** button at the top of every view and page opens **How this works**: a short box with what the page is for, read from its part of this guide, a link to each section under that part, and **Read more**. Escape, the button again, or a click outside it closes it.

Read more, and each link, opens the Handbook (`/handbook`), these Articles served by `nightjar ui` itself from the copy installed with Nightjar, so they match the version you run and need no network. Its sidebar starts with the way back to the page you came from, then lists every Article in the groups of [the docs' index](README.md), with the open Article's sections under it. A link to another Article stays in the Handbook; a link to any other file opens it on GitHub, and a picture of the page opens the docs site's copy.

## The page in a window of its own

`nightjar ui` serves the page at `http://127.0.0.1:4545`. Chrome and Edge can install it as an app: open the page, then the install icon at the end of the address bar (or the menu's **Cast, save and share → Install page as app**). It opens in a window with no tabs and no address bar, which you can keep on a monitor of its own: a link to the Tracker or the Code host opens in your browser, not in that window, and launching the app again brings the open window forward. The app is the address, so it opens whatever repo's `nightjar ui` is on that port; the window's title names the repo. It shows nothing while `nightjar ui` is not running.

Next: [Open the page on your phone](phone.md)
