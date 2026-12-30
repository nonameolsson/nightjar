# What Nightjar solves

You have a backlog of small, well-understood work. An agent can do it, but only while you sit and watch it, and you can't trust what it says when you don't.

You know the loop. You give the agent a task, and it asks a question. You answer, and it heads off somewhere you did not mean. It says "done", and the tests are red.

So you stay at the keyboard, and the agent works only as long as you do.

## Nightjar: the agent builds, and you don't watch

Nightjar builds your repo's work while nobody is at the keyboard. You write down what you want on your [Tracker](features-and-tickets.md#where-the-work-lives-the-tracker-and-the-code-host): GitHub Issues or Azure DevOps Boards. You say "go" before you leave. Nightjar has Claude Code build it, checks the work, and opens a draft pull request for you to review when you are back.

The agent works in a [sandbox](one-build.md#the-sandbox-what-the-agent-can-reach) with no network. It runs on your own Claude plan, under a [daily limit](spending-and-waiting.md#the-daily-limit-what-one-day-may-spend) you set. And the merge stays yours.

## How it works

1. **You write a [Feature](features-and-tickets.md)**: an issue with a spec, split into small Tickets, each with acceptance criteria.
2. **You give it the [Go](signals-and-the-go.md#the-go-build-this)**: assign the Feature to yourself and put the Go on it, a mark on the issue.
3. **Nightjar [builds it](one-build.md)**: one Ticket at a time, on its own branch, running your repo's check after each one.
4. **You get a [draft pull request](one-build.md#the-draft-pull-request)**: one per Feature, with a commit per Ticket and a [Review](the-review.md) already done.
5. **You review it**: merge it, or [comment on it](talk-back.md) and give the Go again to have Nightjar answer.

Nightjar never merges, and never starts work you did not give the Go. It closes an issue of yours only when you press **Close** on the [Shortlist tab](../shortlist.md#close-an-issue).

## The problems it answers

Watching an agent is not one problem. It is five, and Nightjar answers each of them. Each answer has its own Learn Article, in the order you need them.

### Work an agent cannot guess at

A vague task makes an agent wander. A task with no context makes it guess. You write the work as a Feature, split into small Tickets that each say what done means: [Features and Tickets](features-and-tickets.md).

### Starting and stopping it from afar

You are not there to start the agent, or to answer it when it is stuck. You give the Go on your Tracker, and Nightjar answers you there, with [Signals](signals-and-the-go.md#signals-marks-on-your-tracker) on the issue: [Signals and the Go](signals-and-the-go.md).

### Knowing it works

An agent's "done" proves nothing. Nightjar runs your repo's [check](one-build.md#the-check-done-means-green) after every Ticket, and hands red work back to the agent: [One build, start to finish](one-build.md). A second reader goes over the whole draft before you do: [The Review](the-review.md). And Nightjar asks whether a red check is the Feature's fault, and whether a green one proves anything: [Is the check telling the truth?](trusting-the-check.md)

### Knowing what happened overnight

You come back to a dozen Features. You want to know which are done, which wait on you, and why. Every stop names its [Cause](the-cause.md) and your next move. One page shows every Feature, and a log shows what each build did: [Watching from afar](watching.md).

### Not paying for a loop that spins

An agent stuck in a loop keeps spending. Nightjar caps what each Ticket and each day may spend, and waits when your Claude plan runs low: [What it may spend, and when it waits](spending-and-waiting.md).

## What it unlocks

Your backlog moves while you are away. You write the work down once, give it the Go before you leave, and come back to drafts you can read and merge. Your time goes to what only you can decide: what to build, and whether it is right.

The draft keeps working for you too. Nightjar answers your comments on it, and keeps it green and mergeable: [Talk back on the draft](talk-back.md). When your repo needs more than build and check, such as a bug repro first, you add it once: [Shape the build: Workflows](shape-the-build.md).

Next: [Features and Tickets](features-and-tickets.md)
