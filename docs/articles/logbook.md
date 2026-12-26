# The Logbook

Open a Feature's [Logbook](learn/watching.md#the-logbook-what-nightjar-did) to see why a build stopped, what the check said, or what the Coding agent tried.

![The Summary of a Feature built over four Builds in nightjar ui: its figures, then a row for each Ticket with trouble, the Review and the pull request](https://nonameolsson.github.io/nightjar/pictures/summary.png)

On a phone, how each part stands moves under its name:

![The same Summary on a phone, with the status box and the tabs above it](https://nonameolsson.github.io/nightjar/pictures/summary-phone.png)

## Open it

In [`nightjar ui`](reference/cli.md#nightjar-ui), click a Feature's card on Today, the Board or the Table, or a Build on the [Fleet](fleet.md). The Logbook is at `/features/<id>`.

The box on top says how the Feature stands, why, and what your next move is. It has one button at most, for that move, and says what comes after it. When nothing waits on you, it says so. The box stays there whichever tab you open.

The box calls a draft ready only once the page has read the pull request from the Code host. Until then it says the state is not read yet. A pull request closed without merging says so, and there is nothing to review.

Under it are the tabs:

- **Summary** opens first. It tells [the whole story of the Feature](#what-the-summary-says), across every Build.
- **To settle** is there only while something waits for your answer. It holds [your Choices, your calls on a Tripwire, and the Go](#when-a-build-hands-a-feature-back-and-when-it-merges). Its label says how many answers are still needed: one for each question and each guarded file. With none, as when only a note is left to read, the label has no number.
- **Map** draws the build's parts, such as each Ticket and the Review. Click a part to read its entries: none is open until you pick one. Click it again, or press Escape, to close it. A loop over a part means it went round again inside one Session.
- **Entries** holds every entry of the Logbook, in order. Its label says how many there are.
- **Details** lists each Build of the Feature: what started it, when it ran, how it ended and what it cost. Click a Build to go to its first entry. Below the list are the branch, the [Workflow](workflows.md) and its Steps, the pull request, and the cost by kind of Session.

The address names the open tab, such as `#entries`, so a reload or a link you send opens the same one. A link to a Build, a part or a round opens the tab that holds it. With the keyboard, Tab to the row, then use the arrow keys, Home and End.

## What the Summary says

The first line holds the figures: the Tickets built, the problems left and solved, what the Sessions cost and how long they ran, and the number of Builds. They count every Build of the Feature. While a build runs, the cost and the solved problems say "so far".

Under it is one row for each part of the work: each Ticket, each [Workflow](workflows.md) Step that ran, the Review, and the pull request. A row says how the part stands now, then what happened on the way. A part that several Builds worked on is still one row.

Click a row's name to open its part on the **Map**. The pull request's name opens the pull request, so its row has **on the map** beside it. A row whose part the map does not draw has no such link.

- **A problem left** is one nothing has settled, such as a Step whose condition was not met, an Open issue, or a Tripwire waiting for your call. It is in bold. An open pull request that conflicts, or whose Pull checks are red, is one too.
- **A problem solved** was settled later, in the same Build or in a later one. A red check that a fix round turned green is one, however many rounds it took.
- **Tickets built without problems** fold into one line when there are two or more. Click it to list them.
- **The pull request's row** also tells of Pull-check fixes, Conflict fixes and Feedback rounds.
- **The setup and the Preflight** have a row only when they went wrong.

Some events are no problem and are left out: a flaky test that passed on its re-run, a test that is red on the base branch too, and a Take that was not picked. **Entries** still lists them.

### While a build runs

The rows and the figures stay in the same places, and change as the build goes on.

- **The part in flight** says so, and since when, such as "Building now since" and a time.
- **A part the build has not started** says "Not started". These are the Tickets and Steps still to come, and the Review. A pull request not opened yet says "No draft yet".
- **Earlier Builds** stay in the story. A Ticket that was handed back and waits its turn says "Not started again yet", and still tells of the hand-back.
- **The cost, the time and the solved problems** say "so far". The cost counts only Sessions that have ended, so the running one is not guessed.

### After a stop, a Pause or a lost run

The box names where the last Build ended, such as "Stopped at Ticket #4". The row there says Stopped, Paused or [Stranded](learn/the-cause.md#stranded-a-run-that-ended-without-a-word), and why.

A part the build never got to says "Not reached". Tickets that never started share one row, as only their number is known.

### When the record has gaps

The Summary shows what was recorded and leaves the rest out, so it never shows a zero for something nobody recorded.

- **A Feature built before Nightjar recorded its decisions** shows its rows from its Sessions alone. No problem is counted, and no Ticket is said to be without problems.
- **With unreadable Logbook lines**, a note above the tabs says how many. The figures say they are counted from the lines that could be read, and no Ticket folds into the line without problems.

## What the map shows

Here the Review asked for changes, and a Review round is running:

![The map of a Feature's build in nightjar ui, with a Review that asked for changes and the Review round in flight](https://nonameolsson.github.io/nightjar/pictures/review-round.png)

Here the draft conflicts with its base branch, and a Conflict fix is running:

![The map of a Feature's build in nightjar ui while a Conflict fix runs on its pull request](https://nonameolsson.github.io/nightjar/pictures/conflict-fix.png)

Once every Ticket is built, they fold into one stacked box: "3 of 3 built", with a line per Ticket and the fix rounds it took. Click a line to read that Ticket's entries.

## How the Review reads on the map

The Review is one part of the map, with a column for each of its rounds.

- **Before it runs**, it is a dashed box: "up to 4 rounds". A build gets one round, then one more after each of its [`review.fixRounds`](reference/factory-json.md#reviewfixrounds).
- **Each round** has two rows, Standards and Spec, each with a mark and a word:
  - *approved*: this side of the Review is happy.
  - *2 issues*, with a grey loop: a Session can fix them.
  - *yours*, with an amber diamond: an issue only you can settle.
  - *reading*: the Review is reading now.

  The latest round also lists its issues. Under Spec it counts the acceptance criteria nothing shows yet, such as "1 criterion unverified".
- **Between two rounds** is the fix: "fix 1", then how many issues it took on. It says "running" while it works, and "failed" with a red cross if its work was thrown away. The next round says whether the issues are fixed.
- **A round not run yet** is a dashed slot, such as "Round 3 of 4, only if round 2 asks".

The Review ends one of two ways:

- **Approved.** Its header says in which round, and the draft pull request opens.
- **Handed back.** The rounds ran out with changes still asked, or a fix failed. The Review turns amber and says "Handed back: your move". The draft pull request box says "opened: your move" and how many issues are Still open. What to do next is under [When a build hands a Feature back](#when-a-build-hands-a-feature-back-and-when-it-merges).

A Feature built again gets a new Review part for that run, with its own rounds.

The "of 4" in "Round 3 of 4" is the limit the run itself saw: Nightjar records [`review.fixRounds`](reference/factory-json.md#reviewfixrounds) when a build starts, so changing it later does not change how an earlier run reads. A run from before Nightjar recorded it says "Round 3" with no "of", unless it was handed back, when the hand-back names the limit.

## How a Step that goes round reads on the map

A [Workflow](workflows.md) Step with an `until` runs again while its condition does not hold, up to its `maxRounds`. The map draws it the way it draws the Review, so a Feature reads one way throughout:

- **Before it runs**, it is a dashed box: "up to 3 rounds".
- **Each round** is a column with one row: a mark and a word. *running* has the turning Building mark. *3 left* has the grey loop, and says how many items the Step listed as still to do. *done* has the filled disc: its condition held.
- **Between two rounds** is an "again" arrow.
- **A round not run yet** is a dashed slot, "Round 3 of 3, if items left".
- **When the Step ends**, the slots it never needed go. Its header says "done in 2 rounds", or "condition unmet after 3 rounds".

A Step with no `until` runs once and stays one box. A Step run before Nightjar logged its rounds also stays a box, with a loop over it. A loop over a box means the part went round again inside one Session, such as a Ticket's fix rounds on a red check. A loop of Sessions, the Review's fixes or a Step's rounds, is columns.

A Step that runs after each Ticket is one part for all its runs. The map draws its latest run.

## Open a round or a fix

Each round and each fix on the map is a button. Click it, or Tab to it and press Enter, and its entries open under the map:

- **A round** lists both sides, Standards and Spec, with every issue: its file and line, and the problem. An issue only you can settle says "yours to decide". The acceptance criteria the Spec side found nothing to show are listed under "Unverified criteria". Links open the Session that read each side, and its Transcript.
- **A fix** lists the issues it was given, the ones it declined with its reason, its commit, and links to its Session and Transcript.

The round you opened is tinted with the accent colour. The solid ring stays on the part in flight, so the two never read as one. Focus stays on the round, and a screen reader hears it as expanded. Press Esc to close it, or click it again. The address changes to `#review-round-2` (or `#review-fix-1`), so you can send the link, and the page opens that round on load. A Feature built again has a Review for each run: its links read `#review-2-round-1` from the second run on.

On a phone (a window under 760 px wide) the map gives way to a list on the same tab. Each part of the build is a heading with its mark and how it stands. Under the Review, each round is a row with its Standards and Spec words, each fix is a line, and each round still to run is dashed. Only the round or fix in flight is ringed. Tap a row to open the same entries.

## On a terminal: `nightjar logbook`

Run it from anywhere in the repo. It reads `.factory/` only, so it needs no login.

```bash
nightjar logbook 42
```

This prints Feature 42's Logbook. To print each new line too, until the build ends:

```bash
nightjar logbook 42 --follow
```

To read one Session, with what the agent said and a line per tool call, name its id:

```bash
nightjar logbook --session SESSION_ID
```

Add [`--full`](reference/cli.md#nightjar-logbook) for each tool call's result.

[`--follow`](reference/cli.md#nightjar-logbook) only reads: it never steers a Session. The command's flags and exit codes are in [its Reference entry](reference/cli.md#nightjar-logbook).

When a Ticket starts, the entry names its number and its title, both here and on the page's **Entries** tab:

```text
Ticket #43: Ticket started: Retry a failed payment
```

A Logbook written before Nightjar recorded titles shows `Ticket #43: Ticket started`.

## Where a Build ended

A Build that Failed or was Handed back names the Session that ended it, and the tool call where it went wrong:

```text
Failed: the check stayed red after 3 fix rounds. Ended in a fix round, at Tool call 214 (check red).
```

On the page, the sentence links to that tool call. It shows under the decision that ended the Build, on the Fleet, and in [`nightjar logbook 42`](reference/cli.md#nightjar-logbook). Start there when a build stops.

When the Session's Transcript is not on this machine, or no tool call failed (it ran out of budget or time), the link opens the Session and says why it names no tool call.

## A Session's page

Click a Session in the Logbook to open its page, `/sessions/<id>`. It shows the Session's [Transcript](learn/watching.md#the-transcript-what-the-agent-did): what the Coding agent said, then a line for each tool call it made.

- **The header** says what the Session was, how it ended, its cost, model and branch. A running Session says how long it has run, and shows **Stuck** once it has written nothing for a while ([`stuckMinutes`](settings.md#every-key)).
- **Context**, above the timeline, shows the prompt the Session was given and the tools it was allowed. Read it to tell a bad instruction from a bad tool call.
- **Results**, under the timeline, shows what the check said of the Session's work.

Click a line, or press Enter on it, to read it whole in the pane: an edit as its diff, a command with its output. **Copy as text** copies it for an issue. Known secrets are hidden on the page and in the copy.

### The timeline and the pane

A failed tool call names its **Failure class**, so you can see what to fix:

| Class | What happened | What to change |
| --- | --- | --- |
| refused by the sandbox | it reached for a port, the network or a path outside the worktree | your guidance: Sessions have no network or port ([Serve the app](running-app.md#serve-the-app-and-reach-localhost)) |
| not allowed | the command is not in [`allowedCommands`](reference/factory-json.md#allowedcommands), or uses a pipe, `;` or `&&` | [`allowedCommands`](reference/factory-json.md#allowedcommands) |
| edit missed | an Edit's old text was not in the file, or matched twice | usually nothing: the agent retries |
| not found | a path that does not exist | your guidance, if it names a stale path |
| check red | the check or the quick command failed | the code, or [When the check is red](red-check.md) |
| command failed | any other command failed | read its output |
| other | anything else | read the line |

A failure is **Recovered** when a later tool call of the same kind on the same thing succeeded. Only an unrecovered failure keeps the red mark. The bar above the timeline jumps to the **first unrecovered failure**, and to the first loop: one call repeated, or an edit undone. A [Retro](retro.md) counts these classes across Sessions.

### Compare two tries

**Compare with…**, under the header, puts another try at the same Ticket beside this one. What the two share is said once at the top, and each side shows its own timeline.

## Refused tool calls

A Session runs with nobody to ask, so a tool call its settings do not allow is refused. The Session's page lists each one under **Refused**, and [`nightjar logbook 42`](reference/cli.md#nightjar-logbook) prints a `refused:` line for it. To allow a command, add it to [`allowedCommands`](reference/factory-json.md#allowedcommands).

## When a build hands a Feature back, and when it merges

When a build hands the Feature back, the box on top of the Logbook says **Waiting on you**, and its button is your first move. When the Review still asks for changes after its Review rounds:

1. **Answer each Open issue that is yours.** Press **Pick a Choice**, which opens the **To settle** tab. Pick a Choice there and press **Send**. Nightjar posts it as your reply on the pull request ([Pick a Choice](pull-request.md#pick-a-choice)).
2. **Merge the base branch in**, if the page shows a conflict. Nightjar does not fix a conflict while the Feature waits on you.
3. **Give the Go.** Once nothing is left to settle, the box's button gives it. A Session fixes what it can, then the Review runs again. With a [`--watch`](reference/cli.md#nightjar-build) run on, a round starts by itself once every issue of yours has a pick.

The issues a Session can fix are folded under yours. **Fix it by hand** and **Accept** are under "Other ways to finish it".

When the build left you more than one move, such as a Review question and a Tripwire, **To settle** lists them as numbered steps, with the Go last ([A Feature's page: its steps](ui.md#a-features-page-its-steps)).

Once the pull request merges, the Logbook leads with **Merged** and asks nothing of you. An earlier hand-back is history, told in the **Summary**.

A program can read the hand-back's record as [`HandedReview`](reference/package-run.md#handedreview), from [`@nonameolsson/nightjar/run`](reference/package-run.md).

A Feature handed back because it waits on another Feature is in [Troubleshooting](troubleshooting.md#a-feature-that-waits-on-another-feature).

## When the Logbook is not enough

When a Feature is stuck, its Case file holds the Logbook and everything else Nightjar knows of it: see [Diagnose a stuck Feature](diagnose.md).

Next: [Open the page on your phone](phone.md)
