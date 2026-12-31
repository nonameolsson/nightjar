# A Feature's drawer and page

[`nightjar ui`](reference/cli.md#nightjar-ui) shows one Feature in two places: a drawer over any list, and a page of its own. Both say what the Feature asks of you, and let you answer.

## The drawer

![The drawer of a building Feature in nightjar ui, over the Board](https://nonameolsson.github.io/nightjar/pictures/drawer.png)

Click a Feature's title in any list to open its drawer, a panel at the side of the page. From top to bottom it shows:

- **Your move**: each step in order, with Give the Go last. You can press Keep, Undo and Give the Go right there.
- **[Failed Pull checks](#failed-pull-checks)**, when the draft's are red and no build is running on it.
- **Open issues**: what the Review left, yours first, and who can fix each.
- **[Merge order](ui.md#the-merge-order)**, when its pull request is in it: its place, and every file it clashes in.
- **Where it is** and **The build**: how far the Feature has come, and what its last run took and cost.
- **Tickets that would not build**, when there are any, with what each lacks.
- **Spec**, **Tickets** and **Logbook**, folded.

Press the arrows at its top for the previous or the next Feature of the list. Press Escape to close it.

When a Feature asks nothing of you in [Your move](ui.md#your-move), the first heading says something else:

| Heading | The Feature |
| --- | --- |
| **Yours to start** | is on the Shelf: it has no Go yet |
| **Ready for your review** | has a pull request for you to read |
| **Nightjar's move** | is with Nightjar |
| **Start Nightjar** | is in the Queue, but Nightjar is off or stopped |

What Nightjar does by itself is not a step of yours. The drawer says it [under Give the Go](#what-nightjar-does-without-you).

## The page

A Feature's page (`/features/42`) has more room. It holds the Feature's Logbook, build by build, and each step that waits for you. [The Logbook](logbook.md) says how to open it and how to read it.

### Settle its steps

![The To settle tab of a Feature's page in nightjar ui, with its steps numbered in order](https://nonameolsson.github.io/nightjar/pictures/to-settle.png)

What waits for your answer is in the page's **To settle** tab. [The Logbook](logbook.md#open-it) says when the tab is there, and what the box above it tells you.

When a build leaves you more than one move, or a Tripwire, the tab numbers the steps in the order to do them. Click one to open it:

- **Pick a Choice** opens the Review's questions, each with its Choices and **Send**.
- **Keep or undo** opens each guarded file, with a link to its change. **Keep this change** marks it done, and **Undo it** has the next build put the file back first ([Tripwires](pull-request.md#tripwires)).
- Any other step says what its Cause asks.

**Then the Go** comes last. The button is grey until each question with Choices has a pick, and each guarded file has your Keep or Undo. A pick you make on the pull request counts too, within about a minute.

For a Feature of another repo, the button is never grey. But [a Go while a step is still open](the-go.md#a-go-while-a-step-is-still-open) starts no build there either.

### Copy the Case file

On a Feature's page, press **Copy Case file**. It copies the [Case file](diagnose.md): everything Nightjar knows about the Feature, to paste where you ask for help.

If the browser refuses to copy, the page selects the text for you. Copy it with Ctrl+C (Cmd+C on a Mac).

## A Feature with more than one step

A build can leave you [more than one move](the-go.md#when-a-build-leaves-you-more-than-one-move). The Feature's row then lists them, numbered: "1 Pick a Choice · 2 Keep or undo `package.json`". The Board and the Table show the same line.

Do them in that order, with **Give the Go** last. While a Review question or a Tripwire is still open, that button is grey and says why. You can do those steps in any of these places:

- the [Feature's page](#settle-its-steps)
- [the factory](try-the-factory.md)
- the pull request, for a pick
- the drawer, for a Keep or an Undo

## What Nightjar does without you

The drawer counts only the steps you must do. It also says two things that Nightjar can do:

- **Open issues that a Session can fix**, under **Give the Go**. The next build fixes them, then the Review runs again.
- **A merge conflict**, over the steps, where a [Conflict fix](learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in) takes it. [`nightjar --watch`](reference/cli.md#nightjar-build) resolves it when its turn comes, also while the Feature waits on you.

The line about the conflict [names the pull request that goes first](ui.md#when-a-conflict-is-your-move).

The conflict is still a step of yours in these cases:

- [`conflicts.enabled`](reference/factory-json.md#conflictsenabled) is off.
- A person has engaged with the pull request, or a Conflict fix gave up on it.
- The Feature was handed back for [a Cause that Nightjar leaves alone](learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in), such as a failed check.

## Failed Pull checks

When the Pull checks on an open draft are red, the Feature's drawer and its page list them:

- **Each failed check**, with the job and the step that failed, where your Code host names them.
- **The commit** they ran on, in short form.

The log is on the pull request.

If the commit is not Nightjar's, such as one you pushed yourself, the page says so. Nightjar then leaves the draft to you, and does not fix it by itself.

While Nightjar builds on the draft, only the Feature's page has the list. The drawer has it again once the build ends.

The list goes away once the checks are green or running again. You see it also when [`pullChecks.enabled`](reference/factory-json.md#pullchecksenabled) is off. A pull request that you marked ready for review has no list, as the page does not read its Pull checks.

## Conflict work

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

Next: [The Logbook](logbook.md)
