# The Ticket contract

What a Ticket must hold for Nightjar to build it, on any Tracker, and the Feature file that [`nightjar create`](articles/reference/cli.md#nightjar-create) turns into a Feature and its Tickets. The words are defined in [GLOSSARY.md](../GLOSSARY.md).

## A Ticket

A Ticket is one child of a Feature, built as one commit. It holds:

- **Acceptance criteria**, in its body: a heading named `Acceptance criteria` with a checklist under it. The Coding agent builds to them and the review reads the diff against them.

  ```markdown
  ### Acceptance criteria

  - [ ] comments escape through src/escape.ts
  - [ ] a comment with <b> shows it as text
  ```

- **Blocking links**, on the Tracker: the Tickets that must be closed, or already built on the Feature's branch, before this one is built. On GitHub these are **blocked by** links; on Azure DevOps Boards, **Predecessor** links. Tickets are built in that order, then in the Feature's own child order (the Build order). On Azure DevOps Boards the child order is the backlog rank (Stack Rank or Backlog Priority), and for children nobody has ranked, the order they were linked; so the Build order there is Predecessor links, then backlog rank, then child-link order. A Ticket blocked by a Ticket of another Feature waits until that Feature's pull request merges, so keep work that depends on other work in one Feature (docs/adr/0007). Only a Ticket's blocking links are read: a link on the Feature itself blocks nothing, bar a lone issue's, which is its own Ticket. When a Feature needs another Feature's work, link the Ticket that needs it.
- Optionally, a **`**Model:**`** and an **`**Effort:**`** line, anywhere in its body, each on a line of its own:

  ```markdown
  **Model:** opus
  **Effort:** high
  ```

  The first word after the colon is read, in any case; the bold is optional. A Ticket's lines win over its Workflow's and the top-level ones, each key on its own, and lose to the command line's: the whole order is in [Model and Effort](articles/learn/shape-the-build.md#model-and-effort-where-a-sessions-model-comes-from).

- Optionally, a **`**Takes:**`** line, for a hard Ticket where a wrong approach would be costly: Nightjar builds it more than once from the same commit, one Take after another, and keeps the best green one ([docs/adr/0027](adr/0027-a-judge-session-picks-among-a-tickets-green-takes.md)). It takes one of two forms:

  ```markdown
  **Takes:** 3
  **Takes:** opus, sonnet
  ```

  A number from 2 to 4 builds that many Takes on the Ticket's own model. A comma-separated list of 2 to 4 model names, each one word, builds one Take on each, in that order. `**Takes:** 1` is one build, even on a Workflow with `takes`: it is how a Ticket opts out of the Takes its Workflow gives (below). The line is read in any case; the bold is optional. The Ticket's `**Effort:**` line holds for every Take. `--model` on the command line wins over both forms, as it wins over a `**Model:**` line: a list then becomes that many Takes on the command line's model. Any other value, an empty line included, is a fault.

  A Workflow may give its Tickets Takes: an optional `takes` on a Workflow in `factory.json`, a number from 2 to 4 or a list of 2 to 4 models, as the line takes them, applies to every Ticket of a Feature on that Workflow (picked with `**Workflow:**` or through [`defaultWorkflow`](articles/reference/factory-json.md#defaultworkflow)) that has no `**Takes:**` line of its own. A Ticket's own line wins, and `**Takes:** 1` builds it once. A Ticket's `**Model:**` line wins over a Workflow's list of models: the Ticket gets as many Takes as the list has, all on its own model. A Workflow with `"output": "note"` cannot have `takes`. The draft's `## Takes` section and the Logbook's `take` entries say when a Ticket's Takes came from its Workflow.

  Each Take is a build Session and its fix rounds, with the Ticket's own cap ([`limits.ticketUsd`](articles/reference/factory-json.md#limitsticketusd)), committed with a `Factory-Take: <k>/<n>` trailer and kept on the side branch `<branch>-take-<ticket>-<k>`; the worktree then goes back to the commit the Takes started from. A Take the day's allowance cannot cover is not started. Only a green Take can win: one green Take wins alone. Among several, one read-only judge Session picks: it runs as the Review does, on [`review.model`](articles/reference/factory-json.md#reviewmodel) and [`review.effort`](articles/reference/factory-json.md#revieweffort) (else the defaults) with the Review's cap (`limits.reviewUsd`), and is given the Feature, the Ticket and each green Take's diff against the commit the Takes started from (each cut to an equal share of 60 KB), fix rounds and changed lines. It is never told which model built a Take, as a model favours its own output and the judge may run on the same one: the Ticket's copy it reads has no `**Model:**` or `**Takes:**` line: the Model line would name the model of every Take the Ticket gets, and a list of models would name each Take's by its place. It picks the Take that best does what the Ticket and its acceptance criteria ask, with nothing they rule out, preferring the simpler change only between Takes that do it equally well; their order is no reason. It sees no Take's files, only the diffs, and names the winner with a reason of at most 600 characters. A judge that fails, reaches its cap, names a Take that is not green or pauses leaves the pick to a fixed rule: the fewest fix rounds, then the fewest changed lines (`git diff --numstat`), then the earliest. A pause or a stop in the judge ends the run after that winner is committed. The judge's ledger line is the Ticket's, with `step: "judge"`, and counts under the Tickets in the build's cost. The winner's commit becomes the Ticket's on the Feature's branch, and its side branch is deleted; every other Take stays on its own. With no green Take, the earliest Take that built is committed and the run stops red, as one build would; with none built, the earliest Take's questions are handed back, else its failure. A pause or a stop during any Take ends the run as it does today, keeping the side branches already made, and the next run starts that Ticket's Takes over. The `afterEachTicket` Steps run once, on the winner. In a repo whose `factory.json` has `tests`, the Ticket's Proof run happens once, on the winner's test files after it is picked: a losing Take's test files are never run on the base, and no Proof round runs for the Ticket, even when a file is not proven, so Takes do not multiply the cost of Proof. The draft's `## Proof` section lists the winner's files as it lists any Ticket's. The draft's `## Takes` section lists each Take with its model, outcome, fix rounds, cost and side branch (the judge never sees the model; the pull request does), and says why the winner won: "the judge picked it: `<reason>`", or the fixed rule's reason and, when a judge ran, why it left the pick to the rule. The Logbook has a `take` entry for each Take and a `picked` entry for the winner, which carries the judge's reason or why the judge did not pick.

A Ticket that sets a layout says which order the page's source takes. If it asks for two visual orders (columns on a wide page, stacked on a narrow one), one of them is the source's and CSS moves the other, so the Tab and screen-reader order matches only the first; name that choice in the Ticket, and the review checks the other against [CODING_STANDARDS.md](../CODING_STANDARDS.md) ("One source order"). #388's Board did this: it kept the source in the order a Feature moves and reordered the stacked Board with CSS `order`.

A **lone issue** is an issue assigned to you with the Go and no sub-issues, open or closed. Its body is both the spec and the Ticket, so it must hold what a Ticket holds: acceptance criteria, optional blocking links, and optional `**Model:**`, `**Effort:**`, `**Takes:**` and `**Workflow:**` lines. It needs no ready Signal. It is never built alone while it is a sub-issue of a Feature, because that Feature owns it. A Feature whose sub-issues are all closed is not a lone issue and builds nothing.

A Ticket is built only while it carries the ready Signal ([`ready-for-agent`](articles/reference/signals.md#ready-for-agent) by default). Its Feature carries no Signal until a person assigns it to themselves and gives it the Go ([`factory-go`](articles/reference/signals.md#factory-go) by default). The one exception is a Source with `"go": true` in `factory.json`: intake assigns each Feature it makes to the Source's trusted `owner` and gives it the Go, a standing Go from whoever committed that Source ([docs/adr/0003](adr/0003-a-source-may-give-a-standing-go.md)).

## Signals through a build

Which Signal each item carries, and when it changes, under the default names:

| When                                                             | The Feature                                         | Each Ticket                                                  |
| ---------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------ |
| [`nightjar create`](articles/reference/cli.md#nightjar-create) makes it                                       | none                                                | [`ready-for-agent`](articles/reference/signals.md#ready-for-agent)                                            |
| A person assigns the Feature and gives the Go                    | [`factory-go`](articles/reference/signals.md#factory-go) on                                     | no change                                                    |
| A run finds the Go a trusted person gave a Ticket, and moves it ([A Go on a Ticket](articles/the-go.md#a-go-on-a-ticket)) | [`factory-go`](articles/reference/signals.md#factory-go) on, with a comment; no change when it carries it already | [`factory-go`](articles/reference/signals.md#factory-go) off that Ticket, with a comment; its other Signals stay |
| A Source with `"go": true` makes it (instead of the first two rows) | none, then assigned to the owner and [`factory-go`](articles/reference/signals.md#factory-go) on | [`ready-for-agent`](articles/reference/signals.md#ready-for-agent)                                       |
| Nightjar claims it                                               | [`agent-working`](articles/reference/signals.md#agent-working) on, [`factory-go`](articles/reference/signals.md#factory-go) off; [`ready-for-agent`](articles/reference/signals.md#ready-for-agent) off when a triage put it on the Feature or a lone issue, so it never sits beside a hand-back's Signal | no change: each Ticket keeps its [`ready-for-agent`](articles/reference/signals.md#ready-for-agent) |
| The Feature fails the contract as Nightjar claims it: nothing is built | [`agent-working`](articles/reference/signals.md#agent-working) off, [`needs-info`](articles/reference/signals.md#needs-info) on, with a comment listing each fault | no change |
| The Preflight ([`preflight.enabled`](articles/reference/factory-json.md#preflightenabled)) says buildable, or gives no answer (its Session fails, it reaches a cap, its answer cannot be read, or it changes a file): the build goes on, and the pull request says why when it gave none. A Preflight with no answer changes no Signal and posts no comment | no change                     | no change                                                    |
| The Preflight says questions: nothing is built, pushed or opened as a pull request, and the worktree is kept | [`agent-working`](articles/reference/signals.md#agent-working) off, [`needs-info`](articles/reference/signals.md#needs-info) on, with a comment listing the questions, ending with its Next step | no change |
| The Preflight says out of reach: nothing is built, pushed or opened as a pull request, and the worktree is kept | [`agent-working`](articles/reference/signals.md#agent-working) off, [`ready-for-human`](articles/reference/signals.md#ready-for-human) on, with a comment giving the reason and where a fix usually goes (`setup`, `allowedCommands`), ending with its Next step | no change |
| A Ticket is being built                                          | no change                                           | [`agent-working`](articles/reference/signals.md#agent-working) on, beside [`ready-for-agent`](articles/reference/signals.md#ready-for-agent), from just before its Session starts |
| A Ticket is built (its commit lands, even when the check is red) | no change                                           | [`agent-working`](articles/reference/signals.md#agent-working) off once its commit and `afterEachTicket` Steps are done; keeps [`ready-for-agent`](articles/reference/signals.md#ready-for-agent); the branch's `Factory-Ticket` trailer is the only record, and the Ticket closes when the pull request merges |
| A Ticket's Session says the branch already does what it asks, and Nightjar's check is green on the branch as it stands: the Ticket is built by a commit with no change in it, which carries the same `Factory-Ticket` and `Factory-Session` trailers, the Session's summary and its evidence | no change | as for a built Ticket, in the row above: [`agent-working`](articles/reference/signals.md#agent-working) off, [`ready-for-agent`](articles/reference/signals.md#ready-for-agent) kept |
| A Ticket is handed back (its Session failed, it asked questions, it changed no file) | no change                       | [`agent-working`](articles/reference/signals.md#agent-working) off, [`ready-for-agent`](articles/reference/signals.md#ready-for-agent) off, [`needs-info`](articles/reference/signals.md#needs-info) on; [`ready-for-human`](articles/reference/signals.md#ready-for-human) instead once its question rounds run out. A Session that says it built the Ticket and changed no file gets a comment that quotes its summary; one that said the branch already does it, with the check still red after the fix rounds and no file changed, gets one that quotes its summary and evidence |
| The run pauses (the daily limit, the plan's usage limit)         | [`factory-go`](articles/reference/signals.md#factory-go) back on, [`agent-working`](articles/reference/signals.md#agent-working) off           | [`agent-working`](articles/reference/signals.md#agent-working) off                                          |
| A person stops the run                                           | [`agent-working`](articles/reference/signals.md#agent-working) off                                 | [`agent-working`](articles/reference/signals.md#agent-working) off                                          |
| The run ends with a draft pull request                           | [`agent-working`](articles/reference/signals.md#agent-working) off; [`needs-info`](articles/reference/signals.md#needs-info) on while a Ticket waits or the check is red | no change                          |
| The run ends with a draft pull request whose only failing tests are Base failures (the check fails them on the base commit too): the draft gets a "Red on the base too" section and is not complete | [`agent-working`](articles/reference/signals.md#agent-working) off; no [`needs-info`](articles/reference/signals.md#needs-info) | no change |
| A passing fault (the network, an overloaded or unreachable service) stops the build, try 1 or 2 of 3: a Retry ([ADR 0038](adr/0038-a-passing-fault-puts-the-go-back-on.md)). The run takes it again no sooner than its next try, 5 then 15 minutes on | [`factory-go`](articles/reference/signals.md#factory-go) back on, [`agent-working`](articles/reference/signals.md#agent-working) off, as a pause; a Paused Status note and a comment naming the Cause (passing fault), the fault, the try and the time of the next one | no change |
| The run builds nothing, its Workflow is refused, its setup fails, or a fault stops it (a passing fault only on its third try in a row, whose comment says the tries ran out) | [`agent-working`](articles/reference/signals.md#agent-working) off, [`needs-info`](articles/reference/signals.md#needs-info) on | no change                                               |
| A Review round fails (its check stays red, the Session fails or reports itself blocked, or it changes no file): it is thrown away onto the branch's `-attempt-review` side branch, no more rounds run, and the draft opens | [`agent-working`](articles/reference/signals.md#agent-working) off, [`ready-for-human`](articles/reference/signals.md#ready-for-human) on, with a comment that is the headline and a link to the pull request, which holds what the last Review left open | no change |
| The Review rounds run out and the last Review still says `changes` | [`agent-working`](articles/reference/signals.md#agent-working) off, [`ready-for-human`](articles/reference/signals.md#ready-for-human) on, with the same comment | no change |
| The Pull-check pass fixes its red draft pull request ([`pullChecks.enabled`](articles/reference/factory-json.md#pullchecksenabled)) | [`agent-working`](articles/reference/signals.md#agent-working) on for the round, then off | no change                                            |
| A Pull-check fix round gives up: the check stays red, the Session gives up, or the round runs over `fixUsd` or `fixMinutes` | [`ready-for-human`](articles/reference/signals.md#ready-for-human) on, with a comment naming the pull request and each failing Pull check | no change |
| The pull request is red again after `fixRounds` Pull-check fix rounds | [`ready-for-human`](articles/reference/signals.md#ready-for-human) on, with the same comment; no Session runs | no change                  |
| A person takes [`ready-for-human`](articles/reference/signals.md#ready-for-human) off after the pass handed the Feature over | no change: the pass leaves the pull request alone, and the rounds it had still count | no change |
| A person merges the Feature's pull request ([ADR 0048](adr/0048-a-merged-pull-request-ends-the-features-wait.md)) | the Status note says Merged; [`needs-info`](articles/reference/signals.md#needs-info), [`ready-for-human`](articles/reference/signals.md#ready-for-human), [`agent-working`](articles/reference/signals.md#agent-working) and [`factory-go`](articles/reference/signals.md#factory-go) off | no change |

The pass counts a pull request's rounds from the `Factory-Pull-Fix` trailers on its branch, so neither a new run nor taking [`ready-for-human`](articles/reference/signals.md#ready-for-human) off resets them. Once it hands a Feature to a person it marks the pull request's body, and leaves the pull request alone from then on; the Go runs a normal build on the branch, which writes the body afresh.

Nightjar never takes [`needs-info`](articles/reference/signals.md#needs-info) or [`ready-for-human`](articles/reference/signals.md#ready-for-human) off: the person does, and gives the Go again. The one exception is a merge, which marks the Feature [Merged](articles/learn/talk-back.md#merged-the-wait-is-over) and takes both off, as the table's last row says ([When you merge the pull request](articles/the-go.md#when-you-merge-the-pull-request)). Nightjar never sets a tracker state or a GitHub Project's Status field, bar closing a Feature it made itself as done ([docs/adr/0002](adr/0002-signals-are-labels-or-tags-never-states.md)). With `factory.json`'s [`issueStatus`](articles/reference/factory-json.md#issuestatus) on, it also writes each Feature's Standing, and each Ticket's progress, to the issue's own status as they change (Todo, In progress, In review), as a mirror for people: it never reads that status to decide anything, and never writes one that closes the issue ([`issueStatus`](articles/configure.md#issuestatus-show-the-standing-on-the-issue), [docs/adr/0043](adr/0043-a-repo-may-mirror-the-standing-to-a-status.md)).

Every comment Nightjar leaves for a person ends with a **Next step**: first the person's task, worded from what was handed back (for example "Answer the questions above"), then, as its last step, "Then hand it back: …", which names the Signal to take off and put on and the Go to give again, by the names `factory.json` sets (`src/next-step.ts`).

The exception is a Feature the draft pull request holds for a person, because a Tripwire holds it or its Review left issues: the pull request's **Your move** box, at the top of its body, says what to do. Nightjar's comment on the Feature is then the headline and a link to the pull request, with no Next step, and the Status note's **Next step** is one line: where Your move is, and the "Then hand it back: …" step. A Feature with no pull request, such as one the Preflight asked questions of, keeps the numbered Next step.

## A Feature's Workflow

A Feature may carry a **`**Workflow:**`** line anywhere in its body, on a line of its own, naming the Workflow of `factory.json` it builds on; without one it gets [`defaultWorkflow`](articles/reference/factory-json.md#defaultworkflow), and a name no Workflow has marks it as needing info ([Shape the build: Workflows](articles/learn/shape-the-build.md)):

```markdown
**Workflow:** design-review
```

## A Feature's base branch

A Feature may carry a **`**Base:**`** line, on a line of its own, naming the branch its own branch is cut from instead of the repo's base branch:

```markdown
**Base:** dependabot/npm_and_yarn/left-pad-1.1.0
```

A `botPulls` Source writes it, naming the dependency bot's branch, so the build has the new versions to fix against. The draft pull request still opens against the repo's base branch, and the Feature's diff, its Review and its Steps read only what Nightjar added on top of the named branch. A Conflict fix merges the repo's base branch, the one the draft opens against and conflicts with, never the named branch. Nightjar never pushes to that branch. A name git could read as something else (an option, a range such as `a..b`, a space) marks the Feature as needing info, and nothing is built. A payload value can never write the line: a Source escapes a value that opens as `Base:`.

## A Feature's repo

A Feature may carry a **`**Repo:**`** line, on a line of its own, in any case, with or without the bold, naming the one repo it builds in:

```markdown
**Repo:** contoso/Fabrikam/fabrikam-app
```

The name is the repo as its Code host spells it (`owner/name` on GitHub, `organization/project/repo` on Azure Repos); the whole name or its last parts (`project/repo`, `fabrikam-app`) count, whatever the case. A run builds the Feature when the line names the run's repo, and when the Feature has no such line. On Azure Repos, a run also builds a Feature whose line names another repo of its Home repo's project, fetching that repo into `~/.nightjar/repos/` and building it under that repo's own committed `factory.json` (docs/adr/0022); while a Feature it holds (one with the Go, or one it is building) names another repo of the project, it skips a Feature with no line, saying why, as it never guesses the repo, and once that build ends it builds Features with no line again. A line that names a repo the run does not build in makes the run skip the Feature: it says why in its output and in the Feature's Logbook, leaves the Go and every Signal as they are, and pushes and comments nothing. A line that names no repo (empty, or not a repo name) marks the Feature as needing info, and nothing is built. A Feature builds in exactly one repo. [`nightjar doctor FEATURE`](articles/reference/cli.md#nightjar-doctor) says which repo the Feature names, or that it names none.

## The Feature file

[`nightjar create FILE`](articles/reference/cli.md#nightjar-create) makes a Feature and its Tickets on the Tracker `factory.json` names, from one Markdown file:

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
- Each Ticket starts with `## Ticket N: Title`, numbered 1, 2, 3 in the order they are to be built. A `## Ticket` line inside a fenced code block is text.
- `**Blocked by:** 1, 2` names Tickets above it by number. It becomes blocking links on the Tracker and leaves the body; a Ticket can only wait for Tickets above it, so the links never form a loop. Leave the line out, or write `none`, for a Ticket that waits for nothing.
- Every Ticket has acceptance criteria. `**Model:**` and `**Effort:**` lines, when there, have a value, and stay in the body as written. A `**Takes:**` line, when there, is a number from 1 to 4 or 2 to 4 model names, and stays in the body too; `--dry-run` names it, as "3 takes" or "takes on opus, sonnet" (a 1 is one build, and is not named).

A Ticket on the Tracker is held to the same contract. It fails it without acceptance criteria, with a `**Model:**` or `**Effort:**` line with no value, or with a `**Takes:**` line out of its two forms.

A run checks the contract as soon as it takes a Feature with the Go. This is before it makes a worktree, runs setup or the Preflight, or starts a Session. A Feature that fails is handed back with needs info, so nothing is spent. Its comment and Status note list each fault, and its Tickets keep their Signals. A Lone issue is checked on its own body. More is in [A Ticket whose body fails the contract](articles/the-go.md#a-ticket-whose-body-fails-the-contract). Nightjar never edits the issue.

The run checks what [`nightjar doctor FEATURE`](articles/reference/cli.md#nightjar-doctor) checks, with two exceptions that a build handles by itself:

- A Ticket blocked by a Ticket of another Feature waits for that Feature.
- A Ticket without the ready Signal is skipped while another Ticket can be built, so its body is not checked either.

[`nightjar doctor FEATURE`](articles/reference/cli.md#nightjar-doctor) checks a Feature's open Tickets against that contract, and also what sits across the Feature's Tickets. Each is a fault, and any fault makes it exit 1:

- an open blocker that is not one of the Feature's Tickets (a closed blocker, or one among the Feature's Tickets, is no fault), since that Ticket waits until its Feature's pull request merges (ADR 0007);
- a blocking loop between Tickets, named by each Ticket in it, since none of them is built;
- an open Ticket without the ready Signal, since a build skips it;
- a Feature with no open Tickets, since a build has nothing to do;
- a `**Workflow:**` line naming a Workflow `factory.json` does not have.

The fault of an open blocker outside the Feature names its **Blocking Feature** (the blocker itself, when it is a Feature), that Feature's pull request with its address or that it has none yet, where it stands and the Next step that fits:

| Where it stands                                         | Next step                                       |
| ------------------------------------------------------- | ----------------------------------------------- |
| no Go yet: no Go and no pull request                    | give the Blocking Feature the Go                |
| queued: the Go, no pull request yet                     | wait for it, then give the Go again             |
| draft open: its pull request is open                    | merge that pull request, then give the Go again |
| waits on a person: needs info or needs a person         | see to the Blocking Feature                     |
| merged, the blocker still open: its pull request merged | close the blocker, then give the Go again       |
| the blocker has no Feature: a lone issue, or no parent  | close the blocker, then give the Go again       |

Only the first level is read: what the Blocking Feature itself waits on is not. A Tracker without `featureOf` ([custom-adapters.md](custom-adapters.md)) names only the blocker.

It reads the Feature, its Tickets and their blockers, and for each open blocker outside the Feature, that blocker's Feature, its Signals and its pull request on the Code host; it changes nothing.

[`nightjar create --dry-run FILE`](articles/reference/cli.md#nightjar-create) reads the file and says what it would make, making nothing, and names the Workflow the Feature builds on: its `**Workflow:**` line, else [`defaultWorkflow`](articles/reference/factory-json.md#defaultworkflow). A file out of this shape is refused before anything is made, with every fault and its line, and so is a `**Workflow:**` line naming a Workflow `factory.json` does not have (outside a checkout with a `factory.json`, the dry run names the line unchecked).

[`nightjar create`](articles/reference/cli.md#nightjar-create) then makes, in order: the Feature, with no Signal; each Ticket as its last child, linked to its blockers and then given the ready Signal. It prints each with the Tracker's reference (`#12`, `AB#12`). If the Tracker fails part way, it names what it made before the fault and undoes nothing. It never assigns the Feature and never gives the Go: that stays with a person. Only a Source with `"go": true`, which makes its Features the same way, then assigns each to its owner and gives the Go.

| Tracker               | The Feature                    | Each Ticket                                       | Blocking links      |
| --------------------- | ------------------------------ | ------------------------------------------------- | ------------------- |
| GitHub Issues         | an issue                       | an issue, made a sub-issue of the Feature          | blocked by          |
| Azure DevOps Boards   | a work item of `featureType`   | a child work item of `ticketType`                 | Predecessor         |
| A module              | `createFeature`                | `createTicket`                                    | `block`             |

On Azure DevOps Boards, `factory.json` names the work item type of a Ticket as [`tracker.ticketType`](articles/reference/factory-json.md#trackertickettype) (such as `User Story`, `Product Backlog Item` or `Issue`); without it [`nightjar create`](articles/reference/cli.md#nightjar-create) refuses. Bodies are written as Markdown. A Tracker module makes Features when it has all three methods of `FeatureWriter` ([custom-adapters.md](custom-adapters.md)).

## The skill

The `nightjar` Claude Code plugin ships a skill, `/nightjar:feature`, that writes a Feature file from an agreed idea and makes it with [`nightjar create`](articles/reference/cli.md#nightjar-create). It needs no other skill. To install it, from inside Claude Code:

```text
/plugin marketplace add nonameolsson/nightjar
/plugin install nightjar@nightjar
```

Without the plugin, [`nightjar init --skills`](articles/reference/cli.md#nightjar-init) (or the yes to the skills offer in [`nightjar init`](articles/reference/cli.md#nightjar-init)'s tour) copies it, the `setup` skill and the `diagnose` skill into the repo's `.claude/skills`, as `nightjar-feature`, `nightjar-setup` and `nightjar-diagnose`.
