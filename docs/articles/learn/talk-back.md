# Talk back on the draft

Review comments on a bot's pull request usually mean you finish it yourself.

You leave three comments on the draft. But the bot that opened it has moved on, so you check out the branch and make the changes by hand. Meanwhile CI went red on a test the bot never ran. And `main` moved on, so the branch no longer merges.

So Nightjar stays with its draft. You talk back on it as you would to a colleague, and Nightjar answers in a commit. While you have not stepped in, it keeps its own drafts green, and resolves their conflicts one draft at a time. Once you merge, it tidies up the Feature.

## Feedback: what you say on the draft

**Feedback** is what you, or a check, said on a Feature's draft pull request. It is one of these:

- a review comment, on a line or in the conversation;
- a review with a body;
- a failed check on the draft's latest commit.

Only Feedback from [trusted people](signals-and-the-go.md#trusted-comments-whose-answer-reaches-the-agent) reaches the agent. Nightjar's own comments are never Feedback. A comment in a resolved thread is not Feedback either, so resolve a thread to say it is done.

## A Feedback round: Nightjar answers you

Give the Feature the Go again, and the next Build runs a **Feedback round**. A Session reads all the Feedback no commit has answered yet, and changes the code to answer it. Your check runs, with its fix rounds, as for a Ticket.

The round lands as one commit on the same branch. Nightjar replies to each comment with that commit, and you resolve the threads. It runs before the [Review](the-review.md), so the Review reads your changes too.

Some Feedback needs no change. It asks for nothing, such as "thanks", or what it asks for is already on the branch. The reply then says that no change was needed, and why.

A round where nothing needs to change still lands once your check passes, as a commit with no file in it. The Feature does not come back to you for it.

A round that cannot answer is thrown away. That is a check that stays red, a Session that says it is blocked, or one that answers nothing. The Feature comes back to you with [needs info](signals-and-the-go.md#needs-info-and-needs-a-person-nightjar-hands-it-back), and a comment says how to go on. The draft's body lists what was left unanswered.

Every rule of a Feedback round, such as which threads count: [Ask for changes](../pull-request.md#ask-for-changes).

## A request for changes: no Go needed

You need not touch the labels to be answered. Under [`--watch`](../reference/cli.md#nightjar-build) or [`--once`](../reference/cli.md#nightjar-build), a **Request changes** review on the draft starts a Feedback round by itself.

One pull request gets only so many of these rounds ([Limits](../limits.md#every-limit-its-default-and-its-key)). After that, only a new Go starts another, so a reviewer and the agent cannot argue forever. The rules: [Without a Go](../pull-request.md#without-a-go).

## Pull checks: your CI on the draft

**Pull checks** are the checks your Code host runs on the draft's latest commit: your CI, in its own environment. They are not your repo's [check](one-build.md#the-check-done-means-green), which Nightjar runs itself.

So they can fail where the check passed. CI may run on another system, hold a secret, or run a job your check leaves out. A failed Pull check is Feedback, so the next Feedback round answers it too.

## A Pull-check fix: Nightjar mends its own red draft

You need not wait for the Go to fix red CI. With [`pullChecks.enabled`](../reference/factory-json.md#pullchecksenabled), [`--watch`](../reference/cli.md#nightjar-build) looks at Nightjar's own drafts before it takes the next Feature. A draft whose Pull checks failed gets a **Pull-check fix**.

A Pull-check fix is a Session that gets the failed checks and their logs. It picks up the Session that made the draft's latest commit, where it still can, so it knows the work. It fixes what failed, your check runs, and it lands as one commit.

A code scanner such as CodeQL marks lines and writes no log. On GitHub, the Session gets each alert's file, line, title and message, after the check's summary.

It fixes the alert in the code. It never dismisses or suppresses one: that is your decision. When it thinks an alert is wrong, it asks you.

It leaves a draft alone when the latest commit is not Nightjar's, such as one you pushed. [`nightjar ui`](../reference/cli.md#nightjar-ui) then [names the failed checks](../feature-page.md#failed-pull-checks).

A draft gets only a few ([Limits](../limits.md#every-limit-its-default-and-its-key)). If they do not turn it green, the Feature comes back to you with [needs a person](signals-and-the-go.md#needs-info-and-needs-a-person-nightjar-hands-it-back) and the Cause Pull checks red ([Five families](the-cause.md#five-families-what-kind-of-move)).

## A Conflict fix: Nightjar merges your base in

Your base branch moves on while a draft waits. Another pull request changes the same lines, and the draft no longer merges. With [`conflicts.enabled`](../reference/factory-json.md#conflictsenabled), [`--watch`](../reference/cli.md#nightjar-build) gives such a draft a **Conflict fix** when its turn comes, before any Pull-check fix.

**One draft at a time.** Each merge can give your other drafts new conflicts, so a fix made too early is soon undone. Nightjar works out a **Merge order** for its open pull requests in the repo: which to merge first, so that few of them need a fix. Then:

- While one of them merges cleanly, no Conflict fix starts, so merge that one first. The run names it once for each draft that waits.
- When none merges cleanly, the first in the order gets its Conflict fix. The others wait until it is merged.

So after a merge you may wait for one fix before the next draft is ready. A pull request you published or commented on counts in the order too. A Feature that waits on you, or that is being built, does not.

**A draft that waits on you gets one too.** Its turn comes last: when no draft in the order merges cleanly or can be fixed. That holds for a Feature handed back for its Review, a Tripwire, a question, a waiting Ticket or red Pull checks. The hand-back stays as it was, with the same steps for you.

Nightjar merges your base branch into the Feature's branch. A fresh Session resolves the conflicts the merge leaves, given the Feature's spec and the base's new commits. Your check runs, with its fix rounds, and Nightjar pushes one merge commit.

It never rebases. A rebase would rewrite the commits you may have read, and the trailers that tell Nightjar which Tickets it built. A branch that is only behind its base, with no conflict, gets no Conflict fix.

The Feature comes back to you, with needs a person and the Cause Merge conflict, in two cases:

- **A Conflict fix did not work**: Nightjar could not resolve the conflicts with the check green.
- **The draft conflicts again after its last Conflict fix.** [`conflicts.fixRounds`](../reference/factory-json.md#conflictsfixrounds) says how many may work before that.

On a Feature that already waits on you, Merge conflict is one more step. The earlier steps stay open, and one you already did keeps its tick.

Its caps are in [Limits](../limits.md#every-limit-its-default-and-its-key).

<details>
<summary>What a Conflict fix leaves behind</summary>

- Its merge commit carries a `Factory-Conflicts` trailer.
- The draft's body records each Conflict fix under **Conflicts**.
- A Conflict fix that failed is kept on the branch's `-attempt-conflicts` side branch.
- No Review runs after it. Your check holds the result, and the Pull checks on the merge commit go to a Pull-check fix.
- It starts a fresh Session, not the one of the latest commit: that one knows nothing of the base's changes, which are what the conflicts are about.

Why it was built this way: [ADR 0011](../../adr/0011-nightjar-merges-the-base-into-its-own-conflicting-draft.md).

</details>

<details>
<summary>What a Conflict fix does on a Feature that waits on you</summary>

- **Your moves win.** The Signal stays on during the fix. Take it off or give the Go meanwhile, and that stands when the fix ends.
- **The fix does none of your steps.** A file you have to look at may change in the merge. That does not count as your change, so a Go is still refused while the step is open.
- **It counts only when every step does.** A Feature handed back for its Review and a failed check together gets no Conflict fix.
- **These are left alone:** a Feature handed back for any other Cause, such as a merge conflict, a failed check or a secret found. So is one you stopped or took over, and one with no hand-back in this machine's Logbook.
- **To keep a Feature for yourself**, press [Take over](../fleet.md#stop-give-the-go-take-over), which its Logbook records. Nightjar cannot tell Signals you change by hand on the Tracker from its own hand-back.
- **Two such drafts** are fixed one after the other, by the Merge order's rules. Neither waits for the other to be merged.
- [`nightjar doctor`](../reference/cli.md#nightjar-doctor) says which one is next, and why each other one waits or is left alone.

Why the hand-back stays: [ADR 1601](../../adr/1601-a-handed-back-draft-gets-its-conflict-fix-and-keeps-its-hand-back.md).

</details>

<details>
<summary>How the Merge order is worked out</summary>

- Nightjar test-merges the pull requests into your base, and into each other, with git. That starts no Session, costs nothing and changes no branch.
- Those that clash with no other come first. Then comes the one that clashes with the fewest others, again and again.
- A draft the Conflict fix cannot take blocks none behind it. That is one you engaged with, or one a Conflict fix gave up on.
- Each repo has its own order, and one Conflict fix at a time, however many Slots you run.
- It needs git 2.38 or later. Without it, the run says so once, then goes by what your Code host says, the lowest number first.
- [`nightjar doctor`](../reference/cli.md#nightjar-doctor) lists the draft whose turn it is, and what each other one waits for.

Nightjar never merges a pull request itself. Why it goes one at a time: [ADR 0079](../../adr/0079-a-conflicting-draft-gets-its-conflict-fix-at-its-turn.md).

</details>

## Three kinds of round, side by side

| | Feedback round | Pull-check fix | Conflict fix |
| --- | --- | --- | --- |
| **What starts it** | You give the Go again, or request changes | CI is red on the draft | The draft conflicts with its base, and its turn comes |
| **What turns it on** | Nothing: always on | [`pullChecks.enabled`](../reference/factory-json.md#pullchecksenabled) | [`conflicts.enabled`](../reference/factory-json.md#conflictsenabled) |
| **How many a pull request gets** | 5 without a Go, any number with one | 2 | 6 that worked |
| **When it can't go on** | The Feature gets needs info | It gets needs a person | It gets needs a person |
| **Once you engage with the draft** | Goes on: it is how Nightjar answers you | Stops for good | Stops for good |

[Limits](../limits.md#every-limit-its-default-and-its-key) has the key that changes each number.

## What a fix's check passed on

When Nightjar pushes a Pull-check fix or a Conflict fix, it adds the [flaky tests](../red-check.md#the-flake-re-run) and the [Base failures](../red-check.md#the-base-run) of the fix's check to the pull request body. They join the ones the build listed.

Base failures mark the pull request not complete, as they do after a build. A pull request Nightjar already Published stays out of draft.

## Until you step in

A Pull-check fix and a Conflict fix stop for good once a person engages with the draft: reviews it, comments on it, or pushes to it. From then on, the code under review is yours, and Nightjar does not move it under you.

GitHub's code scanning reviews the draft when it finds an alert. That review, from `github-advanced-security[bot]`, is not a person engaging. Every other account's review is, other bots and Copilot included.

To have Nightjar change it again, ask: request changes, or give the Go. A Feedback round answers, and it answers a red Pull check too.

## Publish: out of draft

A draft asks no one for a review. With [`publish`](../reference/factory-json.md#publish) on, [`--watch`](../reference/cli.md#nightjar-build) can **Publish** a draft: take it out of draft, so it asks for review like any pull request.

It Publishes only a draft that is ready to merge, that no person has engaged with yet. Every Ticket is built, the check is green, the [Review](the-review.md) approved, and the Pull checks are green. Every condition: [`publish`](../configure.md#publish-take-ready-drafts-out-of-draft).

Publish is as far as Nightjar goes. It never merges a pull request, and never turns one back into a draft. The merge is yours.

## Merged: the wait is over

You merge the pull request. Its `Closes` lines close the Tickets ([The draft pull request](one-build.md#the-draft-pull-request)). The next run sees the merge on the Code host and marks the Feature **Merged**:

- the Status note says **Merged**, with a link to the pull request, and that nothing is left to do;
- needs info, needs a person, working and the Go come off the Feature.

That is the one time Nightjar takes needs info or needs a person off by itself. The work is on your base branch, so nothing waits on anyone, and you have nothing to hand back. A Feature you close without merging is not Merged.

Which pull requests count, and how often the run looks: [When you merge the pull request](../the-go.md#when-you-merge-the-pull-request).

## One draft, four answers

Nightjar opened the draft for #42 in `acme/widgets`, and you leave [`--watch`](../reference/cli.md#nightjar-build) running with [`pullChecks`](../reference/factory-json.md#pullchecks) and [`conflicts`](../reference/factory-json.md#conflicts) on. Here is its week:

| What happened | What Nightjar did | Your move |
| --- | --- | --- |
| Another pull request merges, and #42's draft conflicts with `main` | a Conflict fix: one merge commit | none |
| CI fails on the merge commit, on a test that runs only in CI | a Pull-check fix: one commit, and CI is green | none |
| You read the draft and request changes: "use the theme's colors" | a Feedback round, with no Go: one commit, and a reply on your comment | resolve the thread |
| You merge it | the Status note says Merged, and the Go comes off | none |

With [`publish`](../reference/factory-json.md#publish) on too, the draft would still stay a draft: you engaged with it, so Publish leaves it to you.

## What it unlocks

Your review comments are the work order. You talk back on the draft as to a colleague, and the answer lands on the same branch, with a reply to each comment.

You never fix the bot's red CI or its conflicts by hand. Under [`--watch`](../reference/cli.md#nightjar-build), its drafts keep themselves green, and the next one to merge is made mergeable. Both stop the moment you step in. And a merge ends the Feature's wait, with nothing to hand back.

Next: [The Review](the-review.md)
