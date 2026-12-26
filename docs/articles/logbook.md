# The Logbook

Open a Feature's [Logbook](learn/watching.md#the-logbook-what-nightjar-did) to see why a build stopped, what the check said, or what the Coding agent tried.

![The Logbook of a Feature in nightjar ui, with a Review that asked for changes and the Review round in flight](https://nonameolsson.github.io/nightjar/pictures/review-round.png)

## Open it

In [`nightjar ui`](reference/cli.md#nightjar-ui), click a Feature's card on Today, the Board or the Table, or a Build on the [Fleet](fleet.md). The Logbook is at `/features/<id>`.

The top says where the build stands. Under it, a map shows the build's parts, such as each Ticket and the Review. Click a part to read its entries. A loop over a part means it went round again inside one Session, as a Ticket does on a red check. Here the draft conflicts with its base branch, and a Conflict fix is running:

![The Logbook of a Feature in nightjar ui while a Conflict fix runs on its pull request](https://nonameolsson.github.io/nightjar/pictures/conflict-fix.png)

Once every Ticket is built, they fold into one box: "3 of 3 built". Click a Ticket's line in it to read its entries.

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

- **A round** lists every issue from both sides, with its file and line. "yours to decide" marks one only you can settle. "Unverified criteria" lists the acceptance criteria nothing shows yet.
- **A fix** lists the issues it was given, the ones it declined and why, and its commit.

Both link to their Sessions and Transcripts. To send someone the round you have open, copy the page's address.

On a phone, the map is a list. Tap a row to open the same entries.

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

When no file changed since the check last passed, Nightjar skips it. The line then says so in place of a length ([when it skips one](red-check.md#when-nightjar-skips-the-check)):

```text
Check: skipped, as no file changed since it last passed
```

The line for the check on your base branch, a *Base run*, says how long that took too. It says *shared* instead when another Ticket or build already ran it.

Builds from before Nightjar logged this show no such lines.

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

## Where a Build ended

Start here when a build stops. A Build that Failed or was Handed back names the Session that ended it, and the tool call where it went wrong:

```text
Failed: the check stayed red after 3 fix rounds. Ended in a fix round, at Tool call 214 (check red).
```

On the page, the sentence links to that tool call. It is also on the Fleet and in [`nightjar logbook 42`](reference/cli.md#nightjar-logbook). When it names no tool call, the link opens the Session and says why, such as a budget that ran out.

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

**Compare with…**, under the header, puts another try at the same Ticket beside this one.

## Refused tool calls

A Session runs with nobody to ask, so a tool call its settings do not allow is refused. The Session's page lists each one under **Refused**, and [`nightjar logbook 42`](reference/cli.md#nightjar-logbook) prints a `refused:` line for it. To allow a command, add it to [`allowedCommands`](reference/factory-json.md#allowedcommands).

## When a build hands a Feature back, and when it merges

When the Review still asks for changes after its Review rounds, the Logbook says what is yours to do, in its heading: "Pick a Choice for 1 Open issue", or "Give the Go so a Session fixes 2 Open issues".

1. **Answer each Open issue that is yours.** Pick a Choice on the page and press **Send**. Nightjar posts it as your reply on the pull request ([Pick a Choice](pull-request.md#pick-a-choice)).
2. **Merge the base branch in**, if the page shows a conflict. Nightjar does not fix a conflict while the Feature waits on you. With [`conflicts.enabled`](reference/factory-json.md#conflictsenabled) you can leave it: give the Go, and if the build leaves nothing for you, a [Conflict fix](learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in) resolves it next.
3. **Give the Go.** A Session fixes what it can, then the Review runs again. With a [`--watch`](reference/cli.md#nightjar-build) run on, a round starts by itself once every issue of yours has a pick.

The issues a Session can fix are folded under yours. **Fix it by hand** and **Accept** are under "Other ways to finish it".

When the build left you more than one move, such as a Review question and a Tripwire, the page lists them as numbered steps, with the Go last ([A Feature's page: its steps](ui.md#a-features-page-its-steps)).

Once the pull request merges, the Logbook leads with **Merged**, and the earlier hand-back is history under it.

A Feature handed back because it waits on another Feature is in [Troubleshooting](troubleshooting.md#a-feature-that-waits-on-another-feature).

## When the Logbook is not enough

When a Feature is stuck, its Case file holds the Logbook and everything else Nightjar knows of it: see [Diagnose a stuck Feature](diagnose.md).

Next: [Open the page on your phone](phone.md)
