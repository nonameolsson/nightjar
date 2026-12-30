# The Logbook

Open a Feature's [Logbook](learn/watching.md#the-logbook-what-nightjar-did) to see why a build stopped, what the check said, or what the Coding agent tried.

![The Summary of a Feature built over four Builds in nightjar ui: its figures, then a row for each Ticket with trouble, the Review and the pull request](https://nonameolsson.github.io/nightjar/pictures/summary.png)

On a phone, how each part stands moves under its name:

![The same Summary on a phone, with the status box and the tabs above it](https://nonameolsson.github.io/nightjar/pictures/summary-phone.png)

## Open it

In [`nightjar ui`](reference/cli.md#nightjar-ui), click a Feature's card on Today, the Board or the Table, or a Build on the [Fleet](fleet.md). The Logbook is at `/features/<id>`.

The box on top says how the Feature stands, why, and what your next move is. It has one button at most, for that move, and says what comes after it. When nothing waits on you, it says so. The box stays there whichever tab you open.

The box calls a draft ready only once the page has read the pull request from the Code host. Until then it says the state is not read yet. A pull request closed without merging says so, and there is nothing to review.

When the Pull checks on the open draft are red, [the failed ones](feature-page.md#failed-pull-checks) are listed under the box.

Then come the tabs:

- **Summary** opens first. It tells [the whole story of the Feature](#what-the-summary-says), across every Build.
- **To settle** is there only while something waits for your answer. It holds [your Choices and your calls on a Tripwire](#when-a-build-hands-a-feature-back-and-when-it-merges).

  Its label says how many answers are still needed: one for each question and each guarded file. When only a note is left to read, it has no number.
- **Map** draws the build's parts, such as each Ticket and the Review. Click a part to read its entries, and click it again, or press Escape, to close it.

  A loop over a part means it went round again inside one Session, as a Ticket does on a red check.
- **Entries** holds every entry of the Logbook, in order. Its label says how many there are.
- **Details** lists each Build of the Feature: what started it, when it ran, how it ended and what it cost. Click a Build to go to its first entry.

  Below the list are the branch, the [Workflow](workflows.md) and its Steps, the pull request, and the cost by kind of Session.

The address names the open tab, such as `#entries`, so a reload or a link you send opens the same one. A link to a Build, a part or a round opens the tab that holds it. With the keyboard, Tab to the row, then use the arrow keys, Home and End.

When a Conflict fix ran on the Feature's pull request, a line under the title says its [Conflict work](feature-page.md#conflict-work).

## What the Summary says

The first line holds the figures: the Tickets built, the problems left and solved, what the Sessions cost and how long they ran, and the number of Builds. They count every Build of the Feature. While a build runs, the cost and the solved problems say "so far".

Under it is one row for each part of the work: each Ticket, each [Workflow](workflows.md) Step that ran, the Review, and the pull request. A row says how the part stands now, then what happened on the way. A part that several Builds worked on is still one row.

Click a row's name to open its part on the **Map**. The pull request's name opens the pull request, so its row has **on the map** beside it. A row whose part the map does not draw has no such link.

- **A problem left** is one nothing has settled, such as a Step whose condition was not met, an Open issue, or a Tripwire waiting for your call. An open pull request that conflicts, or whose Pull checks are red, is one too, and all are in bold.
- **A problem solved** was settled later, in the same Build or in a later one. A red check that a fix round turned green is one, however many rounds it took.
- **Tickets built without problems** fold into one line when there are two or more. Click it to list them.
- **The pull request's row** also tells of Pull-check fixes, Conflict fixes and Feedback rounds.
- **The setup and the Preflight** have a row only when they went wrong.

Some events are no problem and are left out: a flaky test that passed on its re-run, a test that is red on the base branch too, and a Take that was not picked. **Entries** still lists them.

### While a build runs

The rows and the figures stay in the same places, and change as the build goes on.

- **The part in flight** says so, and since when, such as "Building now since" and a time.
- **A part the build has not started** says "Not started", such as a Ticket or Step still to come, or the Review. A pull request not opened yet says "No draft yet".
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

Once every Ticket is built, they fold into one box: "3 of 3 built". Click a Ticket's line in it to read its entries.

After a hand-back, the map opens with your part in view. The draft pull request says how many questions and Open issues are left. A setup that failed and then passed is green, and its words say both.

## How the Review reads on the map

The Review is one part of the map, with a column for each of its rounds.

- **Before it runs**, it is a dashed box: "up to 4 rounds". That is one round, and one more for each of its [`review.fixRounds`](reference/factory-json.md#reviewfixrounds).
- **Each round** has two rows, Standards and Spec, each with a word:
  - *approved*: this side of the Review is happy.
  - *2 issues*: a Session can fix them.
  - *yours*: an issue only you can settle.
  - *reading*: the Review is reading now.
- **Between two rounds** is the fix, such as "fix 1", and how many issues it took on. "failed" means its work was thrown away.
- **A round not run yet** is a dashed slot, such as "Round 3 of 4, only if round 2 asks".

The Review ends one of two ways:

- **Approved.** The draft pull request opens.
- **Handed back.** The rounds ran out with changes still asked, or a fix failed. The draft still opens, and the rest is [your move](#when-a-build-hands-a-feature-back-and-when-it-merges).

The "of 4" in "Round 3 of 4" is the limit when that build started, so changing [`review.fixRounds`](reference/factory-json.md#reviewfixrounds) does not change an earlier run. A Feature built again gets a new Review part, with its own rounds.

## How a Step that goes round reads on the map

A [Workflow](workflows.md) Step with an `until` reads like the Review: a column for each round, up to its `maxRounds`.

- **Each round** says *running*, *done*, or how many items are left, such as *3 left*.
- **When the Step ends**, its header says "done in 2 rounds", or "condition unmet after 3 rounds".

A Step with no `until` runs once, and is one box. A Step that runs after each Ticket is one part too, and the map draws its latest run.

## Open a round or a fix

Click a round or a fix on the map, and its entries open under it. Press Esc or click it again to close it.

- **A round** lists every issue from both sides, with its file and line. "yours to decide" marks one only you can settle, and "Unverified criteria" lists the acceptance criteria nothing shows yet.

  A round after a fix can also have an "Also noticed" list of [advisory issues](learn/the-review.md#the-review-after-a-round-checks-that-round), which nothing waits on. Click the Review itself to see those of all its rounds together.
- **A fix** lists the issues it was given, the ones it declined and why, and its commit.

Both link to their Sessions and Transcripts. To send someone the round you have open, copy the page's address.

On a phone, the map is a list on the same tab. Tap a row to open the same entries.

## What each check did

Every time Nightjar runs your [`check`](reference/factory-json.md#check) on a Feature's branch, the Logbook gets one line. It says how the check ended and how long it took:

```text
Check: red, took 6m 41s
Flake re-run: green, took 6m 35s
```

- **Check** is the check on a piece of work, such as a Ticket or a fix round.
- **Check after setup ran again** is the repeat after your [`setup`](reference/factory-json.md#setup) ran again on a red check that named no failing test.
- **The repeat with no change between** is a Flake re-run: the check once more on the same commit ([when it runs](red-check.md#the-flake-re-run)).

A check ends *green*, *red* or *could not run*. One you stopped has no line.

A check that waited for its [Turn](settings.md#slots-and-turns) says how long, so you can tell a slow check from a long line. The length before it is the check's own time:

```text
Check: green, took 6m 41s, after waiting 13m 00s for a Turn
```

When no file changed since the check last passed, Nightjar skips it. The line then says so in place of a length ([when it skips one](red-check.md#when-nightjar-skips-the-check)):

```text
Check: skipped, as no file changed since it last passed
```

The line for the check on your base branch, a *Base run*, says how long that took too. It says *shared* instead when another Ticket or build already ran it.

Builds from before Nightjar logged this show no such lines.

## Which login a Session ran on

With a [Login pool](unattended.md#use-more-than-one-claude-login), each Session in the Logbook names the login it ran on. When the work moves to another login, an entry gives both logins and the reason:

```text
Ticket #43: Moved from the login work to the login default: the login work is paused on Claude's five-hour usage limit until 14:05
```

The reason is one of these:

- a limit the login is paused on: Claude's usage limit, your [Usage reserve](learn/spending-and-waiting.md#the-usage-reserve-room-you-keep-for-yourself) or [paid overage](learn/spending-and-waiting.md#paid-overage-past-your-plan);
- the login is signed out: it was when the run started, or it failed to authenticate since;
- a login earlier in your list is free again.

A login is named only as you wrote it in `profiles`, never by its email or organization. A Logbook from before Nightjar recorded this, or from a run without a pool, names no login.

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

The other flags are in [its Reference entry](reference/cli.md#nightjar-logbook).

When a Ticket starts, the entry names its number and its title, both here and on the page's **Entries** tab:

```text
Ticket #43: Ticket started: Retry a failed payment
```

A Logbook written before Nightjar recorded titles shows `Ticket #43: Ticket started`.

## Where a Build ended

Start here when a build stops. A Build that Failed or was Handed back names the Session that ended it, and the tool call where it went wrong:

```text
Failed: the check stayed red after 3 fix rounds. Ended in a fix round, at Tool call 214 (check red).
```

On the page, the sentence links to that tool call. It is also on the Fleet and in [`nightjar logbook 42`](reference/cli.md#nightjar-logbook). When it names no tool call, the link opens the Session and says why, such as a budget that ran out.

## A Session's page

Click a Session in the Logbook to open its page, `/sessions/<id>`. It shows the Session's [Transcript](learn/watching.md#the-transcript-what-the-agent-did): what the Coding agent said, then a line for each tool call it made.

- **The header** says what the Session was, how it ended, its cost, model and branch. With a [Login pool](unattended.md#use-more-than-one-claude-login) it names the login too.

  A running Session says how long it has run, and shows **Stuck** once it has written nothing for a while ([`stuckMinutes`](settings.md#every-key)). While its Build [waits to run a check](settings.md#slots-and-turns), it says so instead.
- **Context**, above the timeline, shows the prompt the Session was given and the tools it was allowed. Read it to tell a bad instruction from a bad tool call.
- **Results**, under the timeline, shows what the check said of the Session's work.

  Lines that look like errors are marked, and stack frames and passed tests are dimmed. The marks are a guess, so read the lines around them too.

Click a line, or press Enter on it, to read it whole in the pane: an edit as its diff, a command with its output. **Copy as text** copies it for an issue. Known secrets are hidden on the page and in the copy.

### The timeline and the pane

A failed tool call names its **Failure class**, so you can see what to fix:

| Class | What happened | What to change |
| --- | --- | --- |
| refused by the sandbox | it reached for a port, the network or a path outside the worktree | your guidance: Sessions have no network or port ([Serve the app](running-app.md#serve-the-app-and-reach-localhost)) |
| not allowed | the command is not in [`allowedCommands`](reference/factory-json.md#allowedcommands), uses a pipe, `;` or `&&`, or writes to a file with `>` | [`allowedCommands`](reference/factory-json.md#allowedcommands). For `>`, nothing: see [Refused tool calls](#refused-tool-calls) |
| edit missed | an Edit's old text was not in the file, or matched twice | usually nothing: the agent retries |
| not found | a path that does not exist | your guidance, if it names a stale path |
| check red | the check or the quick command failed | the code, or [When the check is red](red-check.md) |
| command failed | any other command failed | read its output |
| other | anything else | read the line |

A failure is **Recovered** when a later tool call of the same kind on the same thing succeeded. Only an unrecovered failure keeps the red mark. The bar above the timeline jumps to the **first unrecovered failure**, and to the first loop: one call repeated, or an edit undone. A [Retro](retro.md) counts these classes across Sessions.

### Compare two tries

**Compare with…**, under the header, puts another try at the same Ticket beside this one.

## Refused tool calls

A Session runs with nobody to ask, so a tool call its settings do not allow is refused. The Session's page lists each one under **Refused**, and [`nightjar logbook 42`](reference/cli.md#nightjar-logbook) prints a `refused:` line for it. To allow a command, add it to [`allowedCommands`](reference/factory-json.md#allowedcommands).

A command that writes its output to a file, such as `npm test > out.log`, is refused even when the list has `npm test *`. You cannot allow it, and need not: Nightjar tells each Session to run the command without the `>`.

## When a build hands a Feature back, and when it merges

A Feature that Nightjar has not built on this machine has the box too. It says where the Feature stands, such as **Yours to start** or **In the Queue**, and what you do next.

When a build hands the Feature back, the box on top of the Logbook says what to do, and its button is your first move. When the Review still asks for changes after its Review rounds, the box says one of these:

- **Ready for the Go**: nothing needs an answer from you, so press **Give the Go**. The new build [starts with the issues the Review left](learn/the-review.md#when-rounds-run-out), then the Review runs again.
- **Waiting on you**, with a question: press **Answer the question**, pick a Choice on the **To settle** tab and press **Send**. Nightjar posts it as your reply on the pull request ([Pick a Choice](pull-request.md#pick-a-choice)).

  Some questions have no Choices. Write your answer in the box instead, and Nightjar posts it as a comment under the question.

  **Pick the recommended ones** picks the recommended Choice of every question you have not picked on. It sends nothing until you press **Send**.

  The box then moves on to the Go. With a [`--watch`](reference/cli.md#nightjar-build) run on, a round starts by itself once every issue of yours has a pick.
- **Waiting on you**, with a conflict: Nightjar leaves this merge conflict to you. Press **Resolve on GitHub**, then give the Go.

  When you have questions to answer too, **To settle** lists the conflict after them.

With [`conflicts.enabled`](reference/factory-json.md#conflictsenabled), a conflict can wait. A [Conflict fix](learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in) resolves it at its turn, which can be while the Feature still waits on you. Nightjar still leaves it to you [once a person has engaged with the pull request](learn/talk-back.md#until-you-step-in).

When the repo's check still failed, press **See what failed** to read its last recorded output. The box names the branch that holds the work, with a button to copy it. Fix the check, then give the Go.

When the Go is on but Nightjar is off, the box gives you the command that starts it.

An answer you have not sent stays when you reload the page. If you press **Give the Go** before you send it, the button says so and asks again.

**Take it back** is in the box after you give the Go from this page, until a build starts. It takes the Go off again.

Two folds at the end of the box hold the rest. One lists the issues a Session can fix. **Other ways to finish it** has **Fix it by hand** and **Accept**.

When the build left you more than one move, such as a Review question and a Tripwire, **To settle** lists them as numbered steps, with the Go last ([A Feature's page: its steps](feature-page.md#settle-its-steps)).

Once the pull request merges, the Logbook leads with **Merged** and asks nothing of you. An earlier hand-back is history, told in the **Summary**.

A Feature handed back because it waits on another Feature is in [Troubleshooting](troubleshooting.md#a-feature-that-waits-on-another-feature).

## When the Logbook is not enough

When a Feature is stuck, its Case file holds the Logbook and everything else Nightjar knows of it: see [Diagnose a stuck Feature](diagnose.md).

Next: [Open the page on your phone](phone.md)
