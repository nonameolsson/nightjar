# The Ticket contract

Look up every rule a Feature and its Tickets follow, on any Tracker. To write your first one, start with [Write a Feature](articles/write-a-feature.md).

## A Ticket

A Ticket is one child of a Feature, and is built as one commit. Its body must have a heading named `Acceptance criteria`, with a checklist under it:

```markdown
### Acceptance criteria

- [ ] comments escape through src/escape.ts
- [ ] a comment with <b> shows it as text
```

To be built, it must also carry the ready Signal, [`ready-for-agent`](articles/reference/signals.md#ready-for-agent) by default.

### Optional lines

Each goes on a line of its own, anywhere in the Ticket's body. Case does not matter, and the bold is optional.

| Line | What it does |
| --- | --- |
| `**Model:** opus` | Builds this Ticket on that model. |
| `**Effort:** high` | Sets how hard the agent thinks. |
| `**Takes:** 3` | Builds the Ticket several times and keeps the best: [Takes](#takes). |

A Ticket's own line wins over its Workflow's and the repo's. The whole order is in [Model and Effort](articles/learn/shape-the-build.md#model-and-effort-where-a-sessions-model-comes-from).

### Blocking links

To make a Ticket wait for another, link them on the Tracker: **blocked by** on GitHub, **Predecessor** on Azure DevOps Boards.

- Nightjar builds blockers first, then follows the order of the Feature's children. On Azure DevOps Boards that is the backlog rank.
- A Ticket blocked by another Feature's Ticket waits until that Feature's pull request merges. Keep work that depends on other work in one Feature.
- Put the link on the Ticket. A link on the Feature itself blocks nothing.

### When a Ticket breaks the contract

Nightjar checks a Feature as soon as it takes it, and that costs nothing. The Feature is handed back with [`needs-info`](articles/reference/signals.md#needs-info) and a comment that lists each fault when a Ticket has:

- no acceptance criteria;
- a `**Model:**` or `**Effort:**` line with no value;
- a `**Takes:**` line in neither of its two forms.

The rest of what [`nightjar doctor 42`](articles/reference/cli.md#nightjar-doctor) finds hands it back too, with two exceptions:

- A Ticket blocked by a Ticket of another Feature waits for that Feature.
- A Ticket without the ready Signal is skipped while another Ticket can be built.

Nightjar never edits the issue. How to hand it back is in [A Ticket whose body fails the contract](articles/the-go.md#a-ticket-whose-body-fails-the-contract).

## A Lone issue

A Lone issue has no sub-issues, so its body is both the spec and the Ticket. It holds what a Ticket holds, and may have a `**Workflow:**` line.

It needs the Go and no ready Signal. A sub-issue of a Feature is never built alone, and a Feature whose sub-issues are all closed builds nothing.

## Takes

A Ticket asks for Takes in one of two forms:

```markdown
**Takes:** 3
**Takes:** opus, sonnet
```

A number from 2 to 4 builds that many on the Ticket's own model. A list of 2 to 4 models builds one on each. `**Takes:** 1` is one build, for a Ticket that opts out of its Workflow's [`takes`](articles/reference/factory-json.md#workflowsnametakes).

**Which lines win:**

- A Ticket's `**Takes:**` line wins over its Workflow's `takes`.
- A Ticket's `**Model:**` line wins over a Workflow's list of models. It gets as many Takes as the list has, all on its own model.
- `--model` on the command line wins over every model.

**How the winner is picked:**

1. Only a Take with a green check can win. If one is green, it wins.
2. If several are green, a judge reads each one's diff and picks the one that best does what the Ticket asks. It is never told which model built which.
3. If the judge gives no answer, the Take with the fewest fix rounds wins, then the one with the fewest changed lines.

If none is green, the run stops as it does for any red Ticket.

**What it costs:** each Take may spend the whole [`limits.ticketUsd`](articles/reference/factory-json.md#limitsticketusd). A Take that your daily limit can't cover is not started. A [Proof run](articles/proof.md) and any `afterEachTicket` Steps run once, on the winner.

The other Takes stay on side branches named `<branch>-take-<ticket>-<number>`. The draft lists them all, with why the winner won. The reasons for these rules are in [ADR 0027](adr/0027-a-judge-session-picks-among-a-tickets-green-takes.md).

## Lines on a Feature

Each goes on a line of its own, anywhere in the Feature's body.

| Line | What it does |
| --- | --- |
| `**Workflow:** bug` | Builds on that [Workflow](articles/workflows.md) of `factory.json`. Left out, it is [`defaultWorkflow`](articles/reference/factory-json.md#defaultworkflow). |
| `**Base:** deps/date-fns` | Builds on top of that branch: [below](#a-features-base-branch). |
| `**Repo:** acme/widgets` | Builds in that repo: [below](#a-features-repo). |

A line that names an unknown Workflow, a branch name git can't take, or no repo gets the Feature [`needs-info`](articles/reference/signals.md#needs-info), and nothing is built.

### A Feature's base branch

With a `**Base:**` line, Nightjar cuts the Feature's branch from the one you name. The draft still opens against the repo's own base branch. The Review and the Steps read only what Nightjar added.

Nightjar never pushes to the branch you name. Use the line for [a migration](articles/migrate.md#make-the-version-bump-first). A [`botPulls` Source](articles/dependency-bots.md) writes it for you.

### A Feature's repo

With a `**Repo:**` line, a Feature builds in that one repo. Write the name as its Code host spells it, `owner/name` on GitHub or `organization/project/repo` on Azure Repos. The last part alone works too.

A run that doesn't build in that repo skips the Feature. It says why, and leaves the Go for the right run. More is in [One Feature, many repos](articles/many-repos.md).

## Signals through a build

The names below are the defaults. You give the Go, and Nightjar sets the rest.

| What happens | The Feature | The Ticket |
| --- | --- | --- |
| [`nightjar create`](articles/reference/cli.md#nightjar-create) makes them | none | [`ready-for-agent`](articles/reference/signals.md#ready-for-agent) on |
| You assign the Feature to yourself and give the Go | [`factory-go`](articles/reference/signals.md#factory-go) on | |
| A trusted person gave a Ticket the Go, and a run [moves it](articles/the-go.md#a-go-on-a-ticket) | [`factory-go`](articles/reference/signals.md#factory-go) on | [`factory-go`](articles/reference/signals.md#factory-go) off |
| Nightjar takes it | [`agent-working`](articles/reference/signals.md#agent-working) on. [`factory-go`](articles/reference/signals.md#factory-go), [`needs-info`](articles/reference/signals.md#needs-info) and [`ready-for-human`](articles/reference/signals.md#ready-for-human) off | |
| You give the Go while [a step is still open](articles/the-go.md#a-go-while-a-step-is-still-open) | [`ready-for-human`](articles/reference/signals.md#ready-for-human) on, [`factory-go`](articles/reference/signals.md#factory-go) off, and nothing is built | |
| The Feature breaks the contract as Nightjar takes it | [`needs-info`](articles/reference/signals.md#needs-info) on, [`agent-working`](articles/reference/signals.md#agent-working) off | |
| A Ticket is being built | | [`agent-working`](articles/reference/signals.md#agent-working) on |
| A Ticket is built | | [`agent-working`](articles/reference/signals.md#agent-working) off |
| A Ticket is handed back | | [`needs-info`](articles/reference/signals.md#needs-info) on, [`ready-for-agent`](articles/reference/signals.md#ready-for-agent) and [`agent-working`](articles/reference/signals.md#agent-working) off |
| A Ticket has used up its question rounds | | [`ready-for-human`](articles/reference/signals.md#ready-for-human) on, [`ready-for-agent`](articles/reference/signals.md#ready-for-agent) and [`agent-working`](articles/reference/signals.md#agent-working) off |
| The run ends, and the draft is ready to review | [`agent-working`](articles/reference/signals.md#agent-working) off | |
| The run ends with a Ticket waiting or a red check | [`needs-info`](articles/reference/signals.md#needs-info) on, [`agent-working`](articles/reference/signals.md#agent-working) off. When [another step comes first](articles/the-go.md#when-a-build-leaves-you-more-than-one-move), such as a Review question, [`ready-for-human`](articles/reference/signals.md#ready-for-human) instead | |
| The only failing tests also fail on the base, in files the Feature did not change | [`agent-working`](articles/reference/signals.md#agent-working) off, and the draft says "Red on the base too" | |
| The Review still asks for changes after its last round, or a round fails | [`ready-for-human`](articles/reference/signals.md#ready-for-human) on, [`agent-working`](articles/reference/signals.md#agent-working) off | |
| The run reaches a daily or usage limit | [`factory-go`](articles/reference/signals.md#factory-go) back on, [`agent-working`](articles/reference/signals.md#agent-working) off | [`agent-working`](articles/reference/signals.md#agent-working) off |
| A passing fault stops the build, such as a network error | [`factory-go`](articles/reference/signals.md#factory-go) back on, [`agent-working`](articles/reference/signals.md#agent-working) off. After the third in a row, [`needs-info`](articles/reference/signals.md#needs-info) instead | |
| Setup fails, or another fault stops the run | [`needs-info`](articles/reference/signals.md#needs-info) on, [`agent-working`](articles/reference/signals.md#agent-working) off | |
| You stop the run with Ctrl-C | [`agent-working`](articles/reference/signals.md#agent-working) off | [`agent-working`](articles/reference/signals.md#agent-working) off |
| You press [**Stop** in the Fleet](articles/fleet.md#stop-give-the-go-take-over) | [`ready-for-human`](articles/reference/signals.md#ready-for-human) on, [`factory-go`](articles/reference/signals.md#factory-go) and [`agent-working`](articles/reference/signals.md#agent-working) off | [`agent-working`](articles/reference/signals.md#agent-working) off |
| You merge the draft | all of them off | closed |

A built Ticket keeps [`ready-for-agent`](articles/reference/signals.md#ready-for-agent), and stays open until the draft merges. One whose work was already on the branch counts as built, with an empty commit.

**A [Preflight](articles/preflight.md)** hands the Feature back before anything is built. It gets [`needs-info`](articles/reference/signals.md#needs-info) when the Preflight has questions, and [`ready-for-human`](articles/reference/signals.md#ready-for-human) when the Feature is out of the sandbox's reach. If the Preflight gives no answer, the build goes on.

**A [Pull-check fix](articles/learn/talk-back.md#a-pull-check-fix-nightjar-mends-its-own-red-draft)** puts [`agent-working`](articles/reference/signals.md#agent-working) on for each round. When its rounds give up, the Feature gets [`ready-for-human`](articles/reference/signals.md#ready-for-human). Taking that off does not give it more rounds.

**A [Source](articles/sources.md#a-standing-go) with `"go": true`** gives its Features the Go as it makes them.

### Handing work back

To hand a Feature back, give it the Go again. The build takes [`needs-info`](articles/reference/signals.md#needs-info) and [`ready-for-human`](articles/reference/signals.md#ready-for-human) off the Feature as it starts, also when a run moved the Go there from a Ticket. They come off when the pull request merges too.

On a Ticket that carries one, you take it off yourself, and put [`ready-for-agent`](articles/reference/signals.md#ready-for-agent) back on before you give the Go.

Each comment that hands work back ends with a **Next step** that names what to change. When the draft waits for you, its **Your move** box says it instead.

Signals are labels or tags, and never your Tracker's states. With [`issueStatus`](articles/reference/factory-json.md#issuestatus) on, Nightjar also shows its progress in the issue's status, but never reads it.

## The Feature file

[`nightjar create FILE`](articles/reference/cli.md#nightjar-create) makes a Feature and its Tickets from one Markdown file:

```markdown
# Share one HTML escape

The spec: the problem, the solution, the decisions. Any Markdown, headings included.

## Ticket 1: Move the escape into one module

**Model:** opus
**Effort:** high

What to build.

### Acceptance criteria

- [ ] one module exports escapeHtml

## Ticket 2: Use it in the comment renderer

**Blocked by:** 1

What to build.

### Acceptance criteria

- [ ] comments escape through it
```

- The first line is `# ` and the Feature's title. Everything up to the first Ticket is the Feature's body.
- Each Ticket starts with `## Ticket N: Title`, numbered 1, 2, 3 in the order to build them.
- `**Blocked by:** 1, 2` names Tickets above it. It becomes blocking links on the Tracker, and leaves the body.
- Every Ticket has acceptance criteria. The [optional lines](#optional-lines) stay in the body as you wrote them.

### Check it, then make it

[`nightjar create --dry-run FILE`](articles/reference/cli.md#nightjar-create) says what it would make, and on which Workflow and models. A file with a fault is refused before anything is made, with every fault and its line.

[`nightjar create`](articles/reference/cli.md#nightjar-create) makes the Feature, then each Ticket with its links and the ready Signal. It never assigns the Feature and never gives the Go: that stays with a person. If the Tracker fails part way, it names what it made and undoes nothing.

| Tracker | The Feature | Each Ticket |
| --- | --- | --- |
| GitHub Issues | an issue | a sub-issue |
| Azure DevOps Boards | a work item of [`tracker.featureType`](articles/reference/factory-json.md#trackerfeaturetype) | a child of [`tracker.ticketType`](articles/reference/factory-json.md#trackertickettype), which you must set |
| [Your own module](custom-adapters.md) | what `createFeature` makes | what `createTicket` makes |

## Check a Feature on the Tracker

Run [`nightjar doctor 42`](articles/reference/cli.md#nightjar-doctor), with your Feature's number, before you give the Go. It changes nothing. It checks each open Ticket against this contract, and finds what would keep the Feature from being built:

- no open Tickets, or a Ticket without the ready Signal;
- Tickets that block each other in a loop;
- a `**Workflow:**` line that names no Workflow in `factory.json`;
- a Ticket blocked by work outside the Feature.

For a blocker outside the Feature, it names the **Blocking Feature** and your next step:

| The Blocking Feature | Next step |
| --- | --- |
| has no Go yet | give it the Go |
| is queued | wait for it, then give the Go again |
| has an open draft | merge the draft, then give the Go again |
| waits on a person | see to that Feature |
| is merged, but the blocker is still open | close the blocker, then give the Go again |
| does not exist: the blocker is an issue of its own | close the blocker, then give the Go again |

## The skill

In Claude Code, `/nightjar:feature` writes a Feature file with you and makes it. To install it, see [The Nightjar skills](articles/write-a-feature.md#the-nightjar-skills).
