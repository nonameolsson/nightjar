# Features and Tickets

Give an agent a big vague task and it wanders. Give it a small one with no context and it guesses.

Ask an agent for "a dark mode" and it may rework every style sheet before it stops. Ask it only to "add a toggle" and it does not know where the colours live, or what the toggle should switch. Either way, you get back work you did not mean.

## A Feature, split into Tickets

You write the work as a **Feature**: one piece of work you want built, with a spec. The spec says the problem and what you want, in your own words. A Feature becomes one branch and one draft pull request.

You split the Feature into **Tickets**: small steps, each one built and checked on its own. Nightjar builds each Ticket as one commit on the Feature's branch.

Each Ticket starts a fresh agent. It reads your repo, the Feature's spec and its own Ticket, and nothing else you said. The spec gives it the context. The Ticket keeps the task small.

## Acceptance criteria

Every Ticket ends with its **acceptance criteria**: a checklist of what must be true once it is built. The agent builds to them, and you read the draft against them. A Ticket without them is not built.

Write criteria you could verify yourself. "Works well" can't be checked. "The choice is still there after a reload" can.

If a Ticket needs "and" twice in its title, it is two Tickets. Small Tickets build better: the agent has less to hold, and less to get wrong.

## The Build order

Some Tickets need others first. You mark that on the Tracker: a Ticket is **blocked by** the Tickets it waits for. On Azure DevOps Boards that link is a **Predecessor**.

The **Build order** is the order Nightjar builds a Feature's Tickets in. A Ticket comes after every Ticket that blocks it. Among the rest, the Feature's own order of its Tickets decides.

Only a Ticket's own links count. A link on the Feature itself holds nothing back. A Ticket blocked by another Feature's Ticket waits until that other Feature's pull request merges. So keep work that depends on each other in one Feature. When it must wait for another Feature's work, put the link on the Ticket that needs it.

## A Lone issue, for a small job

A job of one step needs no Feature around it. An issue with no sub-issues, open or closed, is a **Lone issue**. Nightjar builds it as a Feature of one Ticket: its body is both the spec and the Ticket.

So a Lone issue holds what a Ticket holds: its acceptance criteria. Its limits, and the issues that never count as one, are in [The Go](../the-go.md#a-lone-issue).

## Where the work lives: the Tracker and the Code host

Your Features and Tickets live on your **Tracker**: GitHub Issues or Azure DevOps Boards. On GitHub a Feature is an issue, and its Tickets are its sub-issues. On Azure DevOps Boards a Feature is a work item, and its Tickets are its child work items.

The code goes to your **Code host**: GitHub or Azure Repos. Nightjar pushes each Feature's branch there and opens its draft pull request there. The Code host can differ from the Tracker: your Tickets on Azure DevOps Boards, say, and your code on GitHub.

<details>
<summary>Your Tracker or Code host is neither of these</summary>

Nightjar talks to each Tracker and Code host through an **Adapter**. GitHub and Azure DevOps have theirs built in. For any other, you write an Adapter module, and `factory.json` names it. See [Another Tracker or Code host](../another-tracker.md).

</details>

## A Feature at work

Here is a Feature with two Tickets, written as one file:

```markdown
# Add a dark mode toggle

People use the app at night and the white page is too bright.
Add a toggle on the settings page that switches to a dark theme
and remembers the choice.

## Ticket 1: Add a dark theme

Add dark colours beside the light ones, picked by a class on <body>.

### Acceptance criteria

- [ ] every page reads its colours from the theme
- [ ] the class `theme-dark` on <body> switches every colour

## Ticket 2: Add the toggle to settings

**Blocked by:** 1

A switch on the settings page that turns the dark theme on and off.

### Acceptance criteria

- [ ] the switch turns dark mode on and off
- [ ] the choice is still there after a reload
```

The title and the lines under it are the spec. Each `## Ticket` is a Ticket, with its checklist of acceptance criteria. Ticket 2 is blocked by Ticket 1, so the Build order is 1, then 2.

Nightjar builds Ticket 1 as one commit, then Ticket 2 as the next, on one branch. You get one draft pull request that holds both. The agent that builds Ticket 2 knows the theme exists: it is on the branch, and the spec says why.

[Write a Feature](../write-a-feature.md) has the steps to put this file on your Tracker.

## A harder Ticket: Model and Effort

A hard Ticket can ask for more. Two lines in its body do it:

```markdown
**Model:** opus
**Effort:** high
```

The **Model** line builds the Ticket on a stronger model. The **Effort** line has the model think harder before it answers. Both cost more. A Ticket without them builds on its Feature's [Workflow](../workflows.md#a-workflows-model-and-effort)'s `model` and `effort`, when it sets them, else on the repo's [`model`](../reference/factory-json.md#model) and [`effort`](../reference/factory-json.md#effort).

## What it unlocks

A Feature you split this way can be built while you are away. Each Ticket is small enough to build without a question. Each says what done means. And the Feature keeps them together, as one branch and one pull request for you to read.

Every rule a Feature and its Tickets follow, on any Tracker, is in [the Ticket contract](../../ticket-contract.md).

Next: [Signals and the Go](signals-and-the-go.md)
