# The Fleet

A Feature has stopped three times: is it the Feature, the machine or the factory? The Fleet ([`/#fleet`](reference/cli.md#fleet)) lists each Feature still in play with the [Cause](learn/the-cause.md) of its last stop. From there you Stop it, [Give the Go](learn/signals-and-the-go.md) again or Take it over.

![The Fleet in nightjar ui](https://nonameolsson.github.io/nightjar/pictures/fleet.png)

## Get a stopped Feature going again

1. Press **To look at** in the strip at the top. It leaves only the Features that need you.
2. Read the row under a Feature's line. It says why its latest Build ended, and what to do.
3. Do that, then press **Give the Go**. Press again to confirm.

When several Features stopped for the same Cause, fix it once. Then press **Give the Go to the 2 Features with this Cause**.

## What a line shows

Each line is one Feature, on its repo's shelf. It names two states: how Nightjar's last Build ended, and the Standing, which is where the Feature is now on the Board.

- **Marks**: one for each Build, oldest first, the latest underlined. Each is **Queued**, **Building**, **Handed back**, **Draft opened**, **Failed**, **Stopped** or **Paused** ([what each leads to](#what-each-build-state-leads-to)).
- **Builds history**: open the line with the arrow at its start. It gives each Build's length and the reason it ended, and links to the Session that ended it.
- **When**: how long ago the latest Build ended, or how long it has run.
- **Standing**: a short grey phrase that says why the Feature stands there, such as "Queue · it has the Go". While a Workflow runs, it names the Step, and it is blank where it would only repeat the Build's state.
- **Cost**: `~` marks an estimate that includes the Session in flight. "—" means no Session has a cost yet.
- **Pull request** and the Feature's id: each opens in a new tab.

A Conflict fix can run while a Feature waits on you. Once it ends, the line still shows the hand-back as the latest Build, as your steps are the same. The fix is in the Builds history. One that gave up is the latest Build, as it adds a step.

When you build in more than one repo, the sidebar lists them under **Repos**, with how many Features to look at in each. Pick one to see only its Features.

### When a Feature leaves the Fleet

A Feature leaves once its latest Build opened a draft, or its draft merged. It also leaves when that Build stopped on a merge conflict that its pull request no longer has. It also leaves when you close its issue, unless it is Building, Queued or Paused. You still find it on the Board, the Table and its Logbook page.

"Not on the Board" in place of a Standing means the Board has no place for the Feature. The line says why, such as a pull request that merged more than 7 days ago.

## What each Build state leads to

A Build's mark is a line shape. A filled shape is always a Standing. The Board's cards show the same Build as [Last Build](ui.md#last-build).

| Build state | Mark | Standings it can lead to |
| --- | --- | --- |
| Queued | three dots in a row | **Queue** |
| Building | an open arc | **Building** |
| Handed back | a return arrow | **Waiting on you**, **Pull request**, **Queue**, **Merged**, **Shelf** |
| Draft opened | an arrow up from a line | **Pull request**, **Merged**, **Waiting on you**, **Queue**, **Shelf** |
| Failed | a cross | **Waiting on you**, **Queue**, **Pull request**, **Merged** |
| Stopped | a short bar | **Waiting on you**, **Pull request**, **Queue**, **Merged**, **Shelf** |
| Paused | two strokes | **Waiting on you**, **Pull request**, **Queue**, **Merged**, **Shelf** |

Which of them it is depends on the Feature's Signal and its pull request:

| Standing | When |
| --- | --- |
| **Queue** | It carries the Go |
| **Building** | A Slot holds it |
| **Pull request** | Its pull request is open |
| **Merged** | Its pull request merged |
| **Waiting on you** | A Signal asks for you, and no pull request is open |
| **Shelf** | No Signal is on it, or its draft closed unmerged |

After a **Failed** Build two of these differ. The Feature is **Waiting on you** as long as it has no Go, and **Pull request** only when a Signal asks for you too.

## Why a Build ended, and what to do

A line whose latest Build Failed or was Handed back has a row under it: the [Cause](learn/the-cause.md), the reason, and what to do about it. The title opens the Logbook, which holds the rest.

- **Stranded**: the Build ended with no outcome.
- **Cause unknown**: the Logbook recorded no Cause. Open the Logbook to see what failed.

A Build that is still running gets a row when it may need you:

- **Stuck**: it has written nothing for your [Stuck time](settings.md), and is not [waiting for a Turn](troubleshooting.md#a-build-shows-as-stuck). Open its Logbook, and Stop it if it hangs.
- **Costly**: it is close to its cap, where Nightjar hands it back to you. Stop it, or let it run on.

## The health strip and filters

The strip at the top counts the Features **to look at**, **building now** and **queued**. Press a count to show only those Features. Press more than one to show each.

A Feature is **to look at** when it waits on you, when its latest Build Failed and it is not queued again, or when it is Stuck or Costly. Those lines come first in each repo, the ones spending money at the top.

This count can differ from **your move** in the header. The Fleet adds Stuck and Costly Builds, and leaves out a Feature whose draft opened.

Beside the counts, the strip shows how many Features failed in the last 24 hours, and today's spend. **More filters** narrows the lines by start time, Feature, base branch and Sweep. **Clear filters** takes every filter off.

## Keys

- **j** and **k** (or the up and down arrows, from a line's open button) move between the lines.
- **o** opens or closes the line you are on.
- **g**, **t** and **s** move to its Give the Go, Take over or Stop. Press the same key again to press the button.

Today, the Board and the Table have [keys too](ui.md#keys).

## Stop, Give the Go, Take over

Each button acts on the Feature's latest Build, and asks for a second press. Press Escape or click elsewhere to call it off. Give the Go and Take over write to your Tracker, in your name.

| Button | When you see it | What it does |
| --- | --- | --- |
| **Stop** | The Build is Building | Ends the running Session and frees the Slot. The Feature then waits on you. |
| **Give the Go** | The Build Failed, was Handed back or was Stopped | Clears [`needs-info`](reference/signals.md#needs-info) and [`ready-for-human`](reference/signals.md#ready-for-human), and puts the Go on the Feature. |
| **Take over** | The Build is Queued, Building or Failed | Takes the Go off and marks the Feature as yours. Nightjar leaves it alone. |

A Stop keeps the Tickets already committed. The unfinished Ticket's work moves to an attempt branch. No draft opens, even when the Stop comes during the Review.

The stopped Feature gets [`ready-for-human`](reference/signals.md#ready-for-human). To go on, press **Give the Go**. Or follow the Next step in the Status note: remove [`ready-for-human`](reference/signals.md#ready-for-human) and add the Go. A Stop of a Pull-check fix or a Conflict fix leaves the Status note as it was.

A [Conflict fix](learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in) can run on a Feature that already waits on you. Stop that one, and the Feature keeps the Signal it had: one with [`needs-info`](reference/signals.md#needs-info) keeps that, and gets no [`ready-for-human`](reference/signals.md#ready-for-human). Your steps stay the same.

If your Tracker refuses the change, the run tries again the next time it looks for work. Until then the Feature keeps [`agent-working`](reference/signals.md#agent-working), and no Build takes it.

The run tries again only for a Feature that builds in the [Home repo](many-repos.md#one-run-many-repos-azure-repos), the repo you started it in. For one that builds in another repo, take [`agent-working`](reference/signals.md#agent-working) off yourself, then go on as above.

The button with the dark border is the one the Cause suggests.

### What the page says about a press

A row under the line says what is on its way, then how it went. If your Tracker refused, it gives the Tracker's reason.

Take over on a Queued Feature takes its line off the Fleet. A notice at the foot of the page says so, with **Give the Go** to undo it.

### On a Session's page

A Session's page has the same three buttons, when its Build is the Feature's latest. To take over a Feature whose draft is open, use the button there: it has left the Fleet.
