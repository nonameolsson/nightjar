# Watching from afar

You left it running overnight. What happened, and what needs you?

You gave three Features the Go before bed. By morning one may have a draft, one may have a question, and one may not have started.

Each Feature's [Status note](one-build.md#the-status-note-where-it-stands) tells you about that one Feature. It opens with where the Feature stands, and when that is on you, it links to the comment that says what to do. But you don't want to open every issue to find the one that needs you. And when a build went wrong, you want to see what the agent did, step by step.

So Nightjar puts every Feature in one place it stands, and shows them all on one page on your machine. It also keeps a record of every Session, so you can read what happened without running anything again.

## Standing: where each Feature stands

Every Feature has one **Standing**: the one place it stands now. Nightjar works it out from the Feature's Signals, its run and its pull request. There are six:

| Standing | The Feature | Who moves next |
| --- | --- | --- |
| **Shelf** | is yours, with no Signal yet | you: give it the Go to build it |
| **Queue** | has the Go, and waits for a free Slot | Nightjar |
| **Building** | is being built now | Nightjar |
| **Waiting on you** | was handed back with needs info or needs a person, or its last Build failed | you: its [Cause](the-cause.md) says the move |
| **Pull request** | has its draft pull request open | you: read it, and merge it when it is right |
| **Merged** | had its pull request merged lately | nobody |

A Feature has exactly one Standing at a time. So you can count at a glance: four on the Shelf, two queued, one building, one waiting on you.

<details>
<summary>A Feature handed back while its draft is open</summary>

A Feature handed back with needs info or needs a person, whose pull request is open, stands in **Pull request**, not Waiting on you. The pull request is where you act on it. It still leads with its Cause, and [Your move](../ui.md#your-move) still lists it, unless it was handed back for [a merge conflict that is gone](../ui.md#when-a-merge-conflict-is-gone). Why it was built this way: [ADR 0039](../../adr/0039-a-feature-handed-back-with-an-open-pull-request-stands-in-pull-request.md).

</details>

<details>
<summary>The Standing on the issue itself</summary>

Signals are labels, so a board laid out by status can't tell where Nightjar is. Turn on `factory.json`'s [`issueStatus`](../reference/factory-json.md#issuestatus), and Nightjar writes each Feature's Standing to the issue's own status on GitHub:

| The Feature | Its status |
| --- | --- |
| On your Shelf | left alone |
| In the Queue: the Go is on, and no run is building it | Todo |
| Being built | In progress |
| Waiting on you (needs info, needs a person, or stopped) | In progress |
| Its draft pull request open | In review |
| Merged | Done, set by GitHub when the pull request closes the issue |

A Ticket is In progress while its Session runs, In review once its commit is on the draft, and Todo when handed back. The steps to turn it on are in [`issueStatus`: show the Standing on the issue](../configure.md#issuestatus-show-the-standing-on-the-issue).

</details>

## The Queue and the Shelf

Your **Queue** is your Features with the Go, oldest first. Nightjar builds them in that order. Your **Shelf** is your open Features that carry no Signal yet: work you could give the Go.

Nightjar never takes work from the Shelf. Give a Feature the Go, and it moves to the Queue. When Nightjar takes it, it moves to Building.

So the Shelf is your to-do list, and the Queue is Nightjar's. An item on the Shelf with no Tickets is marked as a [Lone issue](features-and-tickets.md#a-lone-issue-for-a-small-job), as that is how it would be built.

## A Slot: one Feature at a time

A run is the `nightjar` process you started, such as [`nightjar --watch`](../reference/cli.md#nightjar-build). It holds **Slots**. A Slot is a place for work on one Feature at a time.

A run has one Slot unless you ask for more. With one, it builds one Feature, and the rest wait in the Queue. When that Feature's Build ends, its Slot takes the next Feature from the Queue.

Give the run more Slots, and it builds that many Features at once. Set `parallel` in [your own settings](../settings.md#every-key), or start the run with [`--parallel N`](../reference/cli.md#nightjar-build). More Slots spend more at once, so start with one.

A **Turn** is a place for one check. A Slot holds a build from start to end, while a Turn is taken only as long as a check runs. So however many Slots it has, a run runs only a few checks at once, and they do not slow your machine down. When every Turn is taken, a build keeps its Slot and waits.

You choose both numbers. Set `parallel` by how many Features you want built at once. Leave `parallelChecks` at its default, and lower it if checks slow your machine ([Slots and Turns](../settings.md#slots-and-turns)).

A machine has one building run at a time, so what it spends is counted in one place. A second building run is refused ([One run at a time](../run.md#one-run-at-a-time)). To build another Feature, give it the Go: the live run takes it into its next free Slot.

## `nightjar ui`: every Feature on one page

Run [`nightjar ui`](../reference/cli.md#nightjar-ui) and open the page it names. It runs on your machine, and reads your Tracker and the `.factory/` folder. So it works while no run is going.

![Today in nightjar ui while a Feature builds](https://nonameolsson.github.io/nightjar/pictures/today.png)

Its views, down a sidebar:

- **Today** ([`/#today`](../reference/cli.md#today)): what needs you now, what builds, and what got done today. Start here.
- **The Board** ([`/#board`](../reference/cli.md#board)): each Feature as a card, grouped by its Standing.
- **The Fleet** ([`/#fleet`](../reference/cli.md#fleet)): your Features still in play, to find a stuck Build and act on it ([The Fleet](../fleet.md)).
- **Measures** ([`/#measures`](../reference/cli.md#measures)): how well the factory has worked lately, and what to change first ([Measures](../measures.md)).

Every view and button is in [`nightjar ui`](../ui.md).

## The Logbook: what Nightjar did

A Feature's **Logbook** is every Session Nightjar spent on it, and each decision it made between them, in order. Open it when a build stopped: it says where the Build ended, what the check said, and which Session ended it.

```bash
nightjar logbook 42
```

[`nightjar logbook`](../reference/cli.md#nightjar-logbook) prints Feature 42's Logbook in the terminal. In [`nightjar ui`](../reference/cli.md#nightjar-ui), click a Feature's card to read the same at `/features/42`. It opens on a summary of the whole Feature, with every entry on the **Entries** tab.

The Logbook stays on your machine. Nothing in it is posted to the pull request or the Tracker. Every step to read it is in [The Logbook](../logbook.md).

## The Transcript: what the agent did

A Session's **Transcript** is everything the Coding agent said and did in it, in order. It holds the agent's words, then each Tool call it made: a command it ran or a file it edited, with what came back.

Open a Session in the Logbook to read its Transcript ([A Session's page](../logbook.md#a-sessions-page)). Read it when the Logbook says where a Session went wrong, and you want to know why. Was the instruction bad, or the command?

A Transcript stays on your machine too.

## One morning, four Features

In `acme/widgets`, you gave three Features the Go last night, and left [`nightjar --watch`](../reference/cli.md#nightjar-build) running with one Slot. Here is what you find:

| Feature | Overnight | Its Standing now |
| --- | --- | --- |
| #42 Add a dark mode toggle | Built both Tickets, and opened its draft | Pull request |
| #50 Export to CSV | Ticket #52 asked: comma or semicolon? | Waiting on you |
| #57 Rename the settings page | Waited in the Queue, then took the Slot | Building |
| #60 Add a help link | You never gave it the Go | Shelf |

You open [`nightjar ui`](../reference/cli.md#nightjar-ui). Today lists #50 under Your move, with its Cause, Question to answer, and an Answer button. You answer on #52 and hand it back. It waits in the Queue until #57 lets the Slot go.

#42's draft is next. Before you read it, you open its Logbook. Ticket #43 took two fix rounds.

You open that Session's Transcript, and see a test that depended on the time of day. Now you know what to look for in the diff.

## What it unlocks

You don't have to watch. One page tells you what needs you, in the order to do it.

When something went wrong, the Logbook and the Transcript say why, without running anything again. And the Standings tell you what the night bought: so many drafts, so many questions, so much still queued.

Next: [What it may spend, and when it waits](spending-and-waiting.md)
