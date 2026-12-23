# The Fleet

A Feature has stopped three times: is it the Feature, the machine or the factory? The Fleet, where you [watch from afar](learn/watching.md), lists each Feature still in play with the [Cause](learn/the-cause.md) of its last stop, so you can Stop it, [Give the Go](learn/signals-and-the-go.md) again or Take it over.

Give the Go and Take over write to your Tracker, in your name, and only when you press them.

![The Fleet in nightjar ui](https://nonameolsson.github.io/nightjar/pictures/fleet.png)

## What a line shows

The Fleet lists each Feature still in play: one whose latest Build Failed, was Handed back, Stopped or Paused, is Building, or is Queued. Each is one line on its repo's shelf, with its Builds drawn as a run of marks. The buttons act on the Feature's latest Build.

A line names two states. A Build says how Nightjar's last piece of work on a Feature ended. The Standing says where the Feature is now, and is its Mat on the Board. Point at the **Latest Build** or **Standing** column head to read this again.

- **Marks.** Each mark in the run is one Build, oldest first, the latest underlined, in the line shape and colour of its state: **Queued**, **Building**, **Handed back**, **Draft opened**, **Failed**, **Stopped** and **Paused**, as the Logbook names them ([What each Build state leads to](#what-each-build-state-leads-to) draws each). A Feature with one Build draws one mark. The marks link to each Build in the Logbook but stay out of the Tab order, as the opened Builds hold the same links.
- **Builds history.** Open a line (the arrow at its start) to read its Builds newest first, each with how long it ran (`<1m`, `3m 20s`, `41m`) and the reason it ended. A reason a newer Build gave again reads "Same reason as the 3rd Build". A Build that Failed or was Handed back also links to the Session that ended it and its last unrecovered failure, such as "Ended in a fix round, at Tool call 214 (check red)" ([Where a Build ended](logbook.md#where-a-build-ended)). The pull request is linked once, on the newest Build that shows it.
- **When.** How long ago the latest Build ended, if it ended today (the time is in its tooltip); the day and time for an earlier one; how long it has run, for one that is Building.
- **Standing.** Shown only where it says more than the state beside it, so a Queued Build of a Feature in the Queue, or a Building one in Building, leaves it blank. While a Build runs a Workflow, the line names its Step and where that is among them, such as "lint-fix, Step 1 of 3", under Standing. **Pull request** opens the Feature's draft in a new tab.
- **Why it stands there.** After the Standing, a short grey phrase says which rule put the Feature there, such as "Queue · it has the Go" or "Pull request · it carries needs a person and its pull request is open". It is left out where the Build and the Standing plainly agree: Handed back in Waiting on you for a Signal, or Draft opened in Pull request on an open draft. On a narrow window the phrase wraps under the word.
- **Not on the Board.** A Feature on no Mat says so in place of a Standing, and why: its pull request merged more than 7 days ago (with the date), the Tracker lists it nowhere (it is closed, not yours, or carries a Signal the Shelf skips), or the Tracker is not read yet.
- **Title and id.** A Feature whose title the page has not read yet says "title not read yet" rather than its id twice. The id opens the Feature on the Tracker in a new tab.
- **Cost.** A Building line's cost includes the Session in flight, estimated from its Transcript until its ledger line is written, marked with `~` (such as `~$13.85`). Before either says anything it shows "—", not known until its first Session ends, rather than $0.00. A Queued Feature that has not run yet leaves its cost blank.
- **Repos.** When the run builds in more than one repo, the sidebar lists them under **Repos**, the Home repo first and then the others by how many of their Features are to look at, with that count beside each. A repo the page cannot read shows Waiting on you's amber diamond and says why. A repo opens the Fleet with its Repo menu set to it (`/?repo=<name>#fleet`), which stays your choice as one made in the menu does; on a phone the repos are one menu. Every repo's lines share their columns.
- **On a phone** each line stacks as a block instead of a table you scroll sideways: the latest Build's state with when it ended and its cost, then the id and title, then why it ended, then the run of marks and the Standing, then the buttons, packed from the left, the one the Cause's move names first and widest.

A Feature whose latest Build opened its draft, or whose draft merged, is settled: it has left the Fleet. So is a Feature whose issue is closed on the Tracker, as completed or as not planned, once its latest Build Failed, was Handed back or Stopped: nobody wants it built, so it no longer counts toward **to look at** and offers no Give the Go or Take over. Its Builds stay in Measures and on its Logbook page. A Feature that is Building, Queued or Paused stays even if its issue closes meanwhile, so you can still Stop it. This holds in every repo the Fleet lists, as they all share the Home repo's Tracker. Where the page cannot tell whether an issue is closed, because the Tracker read failed, it keeps listing the Feature. You find a settled Feature on the Board, the Table and Measures, and its history on its Logbook page. When every Feature is settled, the Fleet says nothing is in play.

## What each Build state leads to

A Build's mark is a line shape, never a filled one, so a filled shape always means a Standing. The Board's cards name the same Build as **Last Build** ([Last Build](ui.md#last-build)). Which Standing a Build state leads to depends on the Signal the Feature carries and on its pull request:

| Build state | Mark | Standings it can lead to |
|---|---|---|
| Queued | three dots in a row | **Queue** while it carries the Go |
| Building | an open arc | **Building** while a Slot holds it |
| Handed back | a return arrow | **Waiting on you** while a Signal asks for you and no pull request is open; **Pull request** while its pull request is open; **Queue** once it carries the Go; **Merged** once its pull request merges; **Shelf** when no Signal is on it |
| Draft opened | an arrow up from a line | **Pull request** while its draft is open; **Merged** once it merges; **Waiting on you** when a Signal asks for you and no pull request is open; **Queue** once it carries the Go; **Shelf** once its pull request closed unmerged |
| Failed | a cross | **Waiting on you** while it has no Go; **Queue** once it carries the Go; **Pull request** when a Signal asks for you and its pull request is open; **Merged** once its pull request merges |
| Stopped | a short bar | **Waiting on you** while a Signal asks for you and no pull request is open; **Pull request** while its pull request is open; **Queue** once it carries the Go; **Merged** once its pull request merges; **Shelf** when no Signal is on it |
| Paused | two strokes | **Waiting on you** while a Signal asks for you and no pull request is open; **Pull request** while its pull request is open; **Queue** once it carries the Go; **Merged** once its pull request merges; **Shelf** when no Signal is on it |

## Why a Build ended, and what to do

Under a line whose latest Build Failed or was Handed back, a row says why the Build waits on you, by its [Cause](learn/the-cause.md), and what to do:

- the Cause its Logbook recorded (such as **Machine problem** or **Stranded**) and the reason, to two lines;
- what to do about it, such as "Fix what failed on the machine that ran Nightjar (its setup, git, signing or the sandbox), then give the Go again."

The move always sits under the reason. A Build that ended with no outcome reads as Stranded. A Build whose Logbook recorded no Cause reads **Cause unknown**, with the move "Open its Logbook to see what failed, fix it, then give the Go again." The title opens the Logbook. A Stopped or Paused line that waits on you gets a reason row too, saying what ended it and that Give the Go builds it again.

A Building line can be **Stuck** or **Costly**, each marked in words beside its state with a shape of its own, and each gets the same row:

- **Stuck**: nothing has been written to its Logbook or its Transcript for your Stuck time. Open its Logbook, and Stop it if it hangs.
- **Costly**: what its running work has cost against its cap. Stop it, or let it run on to its cap, where Nightjar hands it back to you.

Where more than one Feature in play shares a Cause and each offers Give the Go, the row offers **Give the Go to the 2 Features with this Cause**: after fixing one shared cause (a machine problem, say), one button, pressed twice, gives the Go to them all.

## The health strip and filters

The strip at the top counts the Features **to look at**, **building now** or **queued**. **To look at** is the Features in Your move, those whose latest Build Failed, and those that are Stuck or Costly; it is not the header's "your move", which counts what waits on you. Each count is a switch, drawn as a chip, that shows only those Features; press more than one and the lines of each show. **To look at** stands first, as it reads the Standing too. The two switches after it, **building now** and **queued**, read the latest Build alone, and the lead-in before them says so: **Latest Build:**.

A Feature is to look at when it waits on you as Today's Your move counts it (in Waiting on you, which a Stop or a Take over puts it in, or in a pull request that asks more of you than a review), when its latest Build Failed and it is not back in the Queue, or when it is Stuck or Costly. Its line is washed: red for a Failed Build, amber otherwise.

So the Fleet's "to look at" and the header's "your move" differ in two ways. The Fleet adds Stuck and Costly Builds, and a Failed one of a Feature the page cannot place. Today adds Features the Fleet does not list: one whose draft opened, or one with no Build on this machine. A Feature whose issue is closed has left the Fleet, so the Fleet does not count it. The sidebar shows the Fleet's count as a plain number, so only Today's carries the amber diamond.

- **Order.** The lines to look at come first in each repo, those spending money now first: Costly, Stuck, then Failed, Handed back and the rest that wait on you; then Building, then Queued.
- **Spend.** After the switches, in plain text, come the Features that failed in the last 24 hours and the spend today. Where the Fleet lists more than one repo, the spend opens each repo's beneath the strip; Escape or a click elsewhere closes it.
- **Show every Feature's Builds**, beside the count of Features in play, opens every line's Builds, and then hides them.
- **Filters.** The **Repo** menu (with more than one repo) and **More filters**, which opens menus that narrow the lines by when their latest Build started, Feature (one whose title is not read yet says so), base branch and Sweep. While a filter is on, a line says how many Features show, and **Clear filters** takes every filter off. Filters that leave no line say so, with Clear filters beside the words.

The column heads are drawn once, over the first shelf.

## Keys

**j** and **k** (or the up and down arrows, from a line's open button) move between the lines shown. **o** opens or closes the line you are on. **g**, **t** and **s** move onto its Give the Go, Take over or Stop and ask; the same key again presses it.

## Stop, Give the Go, Take over

- **Stop** (a Building Build) asks the run that holds its Slot to end it. The running Session ends, the Tickets already committed stay on the branch, and the Session's uncommitted work is thrown away (kept on an attempt branch, as on Ctrl-C). The Slot takes the next Feature, the Feature gets needs a person and loses agent-working, so it waits on you, and its Logbook records the Stop. The Build turns Stopped. A Stop that comes after the Build ended changes nothing and says so.
- **Give the Go** (a Failed, Handed back or Stopped Build whose Feature has no Go and is not building) clears needs info and needs a person and puts the Go on its Feature.
- **Take over** (a Queued, Building or Failed Build) takes the Go off and puts needs a person on it.

Give the Go and Take over are Signals written in your name when you press the button. They are offered only on the Feature's latest Build, since they act on the Feature, and never on a Feature whose pull request has merged. A Draft opened Build is not on the Fleet, so Take over on one is on its Session's page: it keeps Nightjar from going on with the draft by itself, as a Feature that needs a person is left alone.

The buttons keep their places from line to line, all one width: Take over first, then Give the Go or Stop (no line offers both). The one the line's Cause names in its move (Give the Go after a Machine problem, Take over for Out of reach, Stop on a Costly Build) has a dark border and bold words.

Each of the three asks for a second press before it acts ("Stop it?", "Give the Go?", "Take it over?"), and waits for it: an ask is called off by Escape or by a click or focus elsewhere, never by a clock.

### What the page says about a press

- A row beneath the line says how it went: what is on its way ("Stopping #283, Invoice PDFs…", with the Building mark until the Build ends), then the outcome, with the Tracker's reason when it refused, or what to do next when the page itself could not take the press (ADR 0021).
- The row goes once the line moves on (a Stop that went through turns it Stopped). A fault stays until then, or until you dismiss it.
- Focus stays on the button you pressed or, when the line leaves, moves to the next line's open button.
- A press can take its line off the Fleet: Take over on a Queued line takes the Go off, so the Feature waits on you and has no Build in play. A notice pinned at the foot of the Fleet says where it went ("Taken over #275, Saved filters v2. It left the Fleet and waits on you on Today.") with **Give the Go** to undo it in one press. It stays until you dismiss it or press again, never on a clock. The reason row's Give the Go to every Feature with a Cause says its progress and outcome there too.

### On a Session's page

A Session's page offers the same three buttons in its header, on the Session's Build, on the same terms: only where that Build is the Feature's latest, and each where the Feature's line would offer it. They post the same write, which checks each press again. The page refuses a write whose `Origin` or `Sec-Fetch-Site` header names another site.
