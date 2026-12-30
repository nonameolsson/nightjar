# Signals and the Go

An unattended tool needs to be told what it may build, and needs a way to say it is stuck. You don't want a new app for either.

You already have a place where your team writes down work and looks every day: your Tracker. So Nightjar talks to you there, with marks on your Features and Tickets.

## Signals: marks on your Tracker

A **Signal** is a mark on a Feature or a Ticket that steers a build. On GitHub it is a label. On Azure DevOps Boards it is a tag. You put some Signals on, Nightjar puts the others on, and each of you reads what the other put.

| Signal | Default name | Goes on | Who puts it on | What it says |
| --- | --- | --- | --- | --- |
| **the Go** | [`factory-go`](../reference/signals.md#factory-go) | a Feature | you | "Build this." |
| **ready** | [`ready-for-agent`](../reference/signals.md#ready-for-agent) | a Ticket | you, or [`nightjar create`](../reference/cli.md#nightjar-create) | "This Ticket may be built." |
| **working** | [`agent-working`](../reference/signals.md#agent-working) | a Feature, and the Ticket it builds | Nightjar | "I'm building this right now." |
| **needs info** | [`needs-info`](../reference/signals.md#needs-info) | a Ticket or a Feature | Nightjar | "I have a question. Answer it, then hand it back." |
| **needs a person** | [`ready-for-human`](../reference/signals.md#ready-for-human) | a Ticket or a Feature | Nightjar | "A person must decide or finish this." |
| **explore** | [`factory-explore`](../reference/signals.md#factory-explore) | any issue | you | "Find this issue's cause, and build nothing." See [Find a bug's cause](../explore.md). |

A Signal is never an issue's state, such as its column on a board. Nightjar never reads a state to decide what to build, and never closes a Ticket.

## The Go: "build this"

You give a Feature the **Go** to have Nightjar build it. Assign the Feature to yourself, then add the Go. Nightjar builds a Feature only when both are true. Nothing else starts a build.

So the issues already on your Tracker are safe. Nightjar leaves each one alone until a person gives it the Go. [The Go](../the-go.md) has the steps on GitHub and on Azure DevOps Boards.

## Assigned to you

A run of Nightjar builds only the Features assigned to the person who runs it. A teammate's Feature with the Go is theirs, and your run leaves it alone. Each of you builds your own work, on your own machine.

<details>
<summary>Who "you" is</summary>

"You" is the login Nightjar is signed in with on your Tracker. To build the Features of another login, set [`assignee`](../settings.md) in your own settings. A [Nightjar App](../nightjar-app.md) needs it set, as the App's bot is no person.

</details>

## ready: a Ticket may be built

A Ticket carries **ready** when it may be built. Nightjar skips a Ticket without it. [`nightjar create`](../reference/cli.md#nightjar-create) puts ready on every Ticket it makes, and you can put it on by hand.

Ready belongs to a Ticket. On a Feature it means nothing: the Go is the Feature's Signal, and a ready Signal on a Feature is taken off when the build takes the Go. A Lone issue needs only the Go, as it is its own Ticket, and its ready Signal is taken off at the Go too.

## working: Nightjar is on it

When a run takes a Feature, Nightjar takes the Go off and puts **working** on. It puts working on each Ticket while it builds that Ticket. Working comes off once the Ticket is built or handed back.

So a glance at your Tracker tells you what is building right now.

## needs info and needs a person: Nightjar hands it back

When Nightjar cannot go on, it **hands back** the work to you. It takes working and ready off the Ticket, and puts on one of two Signals:

- **needs info**: it has a question, or it got stuck. Answer it, and Nightjar goes on.
- **needs a person**: a person must decide or finish this. Nightjar has done what it can.

A question is posted on the Ticket. Any other reason is in the Feature's one comment, which names the Ticket. When questions are all the run waits on, the Feature gets no comment, and its [Status note](one-build.md#the-status-note-where-it-stands) links to the Ticket's. When the run ends with a Ticket waiting, the Feature carries needs info too, so you see it from the Feature.

A [Retry](spending-and-waiting.md#a-retry-the-build-tries-again-later) and a [Pause](spending-and-waiting.md#a-pause-the-run-waits-and-loses-nothing) hand nothing back, as you have nothing to do.

Nightjar never takes needs info or needs a person off. You do, when you hand the work back to Nightjar. Until then no run builds the Feature.

## The Next step

A comment that hands work back opens with your move, then says why Nightjar stopped in a sentence or two. Then come your steps, or your options side by side, each with what it leads to. A label is named only in the step that changes it. The comment is short: at most 80 words of Nightjar's own.

```text
**Make Ticket #44 smaller, or let Nightjar try again**

Nightjar worked on it for 60 minutes, its time limit, and did not finish. The other Ticket is built. The unfinished work is saved on the local branch `factory/42-dark-theme-attempt-44`.

1. Split the Ticket or make it clearer. Skip this if you only want another try.
2. On #44, swap the label `needs-info` for `ready-for-agent`.
3. Here, swap the label `needs-info` for `factory-go`. Nightjar then continues from the branch.
```

Those steps are the **Next step**. The terminal and [`nightjar ui`](../reference/cli.md#nightjar-ui) say the same sentences. They use the Signal names your repo set, so you can follow them word for word.

A question about a Ticket is posted on that Ticket. Each one is numbered, with the answer Nightjar suggests beside it, so you can often just agree:

```text
**Answer 1 question about this Ticket**

Nightjar has not built it yet, because the Ticket can be read in two ways.

1. Should the theme be saved per device or per account? *Suggested: per device, as no account settings exist yet.*

Reply here. Then swap the label `needs-info` for `ready-for-agent` on this Ticket, and `needs-info` for `factory-go` on Feature #12. Nightjar then builds it with your answer.

Why Nightjar stops for this
```

A Ticket that is still unclear after its [last question round](../limits.md) gets a comment with two options: make the Ticket clear, or build it yourself. The [Preflight](../preflight.md) asks its questions the same way, on the Feature.

### When the draft waits on you

A build can finish its Tickets and still need you: for a [Tripwire](trusting-the-check.md#a-tripwire-the-branch-changed-what-judges-it), for what [the Review](the-review.md) left, or for a note to read. The comment then opens with your move. It says why Nightjar stopped, and what each option leads to:

```text
**Decide: keep or undo the change to `package.json`**

All 4 Tickets are built and the check passes. Nightjar stopped because no Ticket asked for this change, and a change to this file can weaken the checks.

- **Keep it:** review and merge #7. Nothing else is needed.
- **Undo it:** revert the file on the branch, then swap the label `ready-for-human` for `factory-go`. Nightjar then continues from there.

Why Nightjar stops for this
```

The last line links to the page that explains this kind of stop. The Status note says the same headline, linked to the comment.

When Nightjar cannot finish work on an open draft, the comment has the same shape. So it is for red CI, a merge conflict, your own push while it worked, or a refused secret. It names the job or the branch you need. For red CI:

```text
**Fix the failing CI job on #7**

The code is built, but the job `site` fails on GitHub. Nightjar tried 2 times and could not fix it.

- **Fix it yourself:** push to the branch, then merge when CI is green.
- **Let Nightjar rebuild:** swap the label `ready-for-human` for `factory-go`.

Why Nightjar stops for this
```

When a build asks more than one thing of you, the comment lists each step in order, and [the Status note ticks them off](one-build.md#when-it-asks-you-more-than-one-thing).

A red check, a failed setup, another fault and a Stranded Feature have the same shape. The comment says what to fix, or that a restart is enough. For a setup command that fails before the first Ticket:

```text
**Fix `npm ci` on the machine that runs Nightjar**

The command failed before any Ticket was started, so nothing is built yet.

1. Run `npm ci` there and fix what it reports.
2. Swap the label `needs-info` for `factory-go`. Nightjar then starts again.

Details

Why Nightjar stops for this
```

**Details** holds the last lines of the output, folded. It is there only when no pull request holds that output. A failed setup that ran again is the exception, as no pull request has what it printed. Azure DevOps cannot fold text, so there **Details** comes last, under its own heading.

## Trusted comments: whose answer reaches the agent

You answer in a comment on the Ticket, and Nightjar hands that comment to the agent that builds it. But then anyone who can comment on your issue could tell the agent what to write in your repo. On a public repo, that is anyone.

So only a **Trusted comment** reaches the agent: a comment whose author Nightjar trusts. Every other comment is left out. By default Nightjar trusts the people who can already change your code ([who that is on each Tracker](../configure.md#trusted-whose-comments-and-go-count)). To trust a list of people instead, set `factory.json`'s [`trusted`](../reference/factory-json.md#trusted).

## One Feature, start to finish

Here is the Feature from [Features and Tickets](features-and-tickets.md#a-feature-at-work) in `acme/widgets`: #42, "Add a dark mode toggle". Ticket 1 is #43 and Ticket 2 is #44. [`nightjar create`](../reference/cli.md#nightjar-create) made them, so each Ticket carries ready.

| What happens | On Feature #42 | On Ticket #44 |
| --- | --- | --- |
| You assign #42 to yourself and give it the Go | the Go | ready |
| Nightjar takes it | working | ready |
| It builds #43, then starts #44 | working | ready, working |
| #44 asks: keep the choice per device, or per account? | working | needs info |
| The run ends | needs info | needs info |
| You answer on #44 and hand it back | the Go | ready |
| Nightjar takes it again, and builds #44 | working | ready, working |
| The run ends with the draft pull request | none | ready |

The question is all that run waits on, so #42 gets no comment. Its Status note links to the one on #44.

You answer on #44: "Per device: keep it in the browser." You have write access, so your comment is trusted. Then you do what the comment says: needs info off #44 and ready back on, needs info off #42 and the Go back on.

The next run goes on from the branch. #43 is already built, so it builds only #44.

## What it unlocks

You steer every build from the Tracker you already use, from any machine or your phone. You need no new app to start work, and none to see what is stuck. A filter for needs info on your Tracker lists all that waits on you.

Every Signal change of a build, the rarer ones too, is in [the Ticket contract](../../ticket-contract.md#signals-through-a-build).

<details>
<summary>Your own Signal names, and the Go nobody gave by hand</summary>

- `factory.json`'s [`signals`](../reference/factory-json.md#signals) gives a Signal another name, such as a label your team already uses. [Signals](../reference/signals.md) lists each default name.
- On Azure DevOps Boards a tag appears the first time it is used, so there is nothing to create first.
- A Source can give each Feature it makes a standing Go, in its owner's name: see [A standing Go from a Source](../the-go.md#a-standing-go-from-a-source).
- When you merge the draft pull request, Nightjar takes the Signals off the Feature itself: see [When you merge the pull request](../the-go.md#when-you-merge-the-pull-request).

</details>

Next: [One build, start to finish](one-build.md)
