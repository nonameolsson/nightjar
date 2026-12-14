# Configure `factory.json`

Change how Nightjar builds your repo. There are two files: `factory.json`, which belongs to the repo and is committed, and [your own settings](settings.md), which stay on your machine. This page is the first.

## `factory.json`

`nightjar init` writes it at the root of the repo. You can also write it by hand there, and commit it. The smallest one needs a Tracker, a Code host, the check command, and the commands the agent may run:

```json
{
	"$schema": "https://unpkg.com/@nonameolsson/nightjar/schema/factory.schema.json",
	"tracker": { "type": "github" },
	"codeHost": { "type": "github" },
	"check": "make check",
	"allowedCommands": ["make check", "make test *"]
}
```

The `$schema` line gives you completion and errors in your editor. Nightjar refuses to start without the file, or on a wrong field, and names each field that is wrong.

The keys you are most likely to touch:

### `check`: is the work good?

The command Nightjar runs after every Ticket, such as `npm test`, `make check` or `pytest`. Exit 0 means good. Anything else means the agent gets rounds to fix it.

Make it the same thing your CI runs. A check that can never fail, such as `true`, means nothing is checked.

### `allowedCommands`: what the agent may run

The commands the Coding agent may run while it works, so it can test its own changes:

```json
"allowedCommands": ["npm test", "npm test *", "npm run lint"]
```

- A command without `*` allows **exactly** that command. `npm test` does not allow `npm test src/button.test.ts`.
- End a pattern in ` *` to let the agent add arguments, such as one test file.
- Committing, pushing, switching branches, `gh` and the network are always denied, whatever you list.

### `setup`: install what the build needs

The agent has no network, so `npm install` in `allowedCommands` can't fetch anything. Put installs in `setup` instead. Nightjar runs it outside the sandbox, with the network, in each new worktree:

```json
"setup": "npm ci"
```

### `tests`: do the new tests prove anything?

A test that passes without the change shows nothing. List your test files and how to run some of them, and Nightjar runs each Ticket's new and changed test files on the base commit, outside the sandbox, once its check is green:

```json
"tests": [
  { "files": ["src/**/*.spec.ts"], "run": "npx vitest run {files}" },
  { "files": ["e2e/**/*.test.ts"], "run": "npx playwright test {files}", "support": ["e2e/fixtures/**"] }
]
```

- `{files}` gets only the files to run. A `run` without it is refused.
- Each file comes out **proven** (it fails on the base), **not proven** (it passes there) or **not run** (it could not be judged). A file not proven gets one Proof round from its Session.
- A runner whose failing tests the default `gate` does not read needs a `gate.failingTest` that names them with their file.

Proof changes no Signal and no verdict. The full rules are in [Proof](proof.md).

### `tripwires`: guard more of your files

Nightjar holds a Feature for you when its branch changes what judges it and no Ticket asked: the check's config, the CI workflows, `factory.json` and the rules files the Review reads ([Tripwires](pull-request.md#tripwires)). List the globs of files that matter in your repo, from the repo root, and a change to one is held the same way:

```json
"tripwires": ["migrations/**", "infra/**"]
```

- They only add to Nightjar's own list. Nothing in this key removes a guarded file from it.
- A Ticket or the Feature that names a file, by its path or its file name, lifts its Tripwire before the build, as for any other guarded file.
- A glob that is absolute or leaves the repo (`/etc/**`, `../other/**`) is refused, naming it, as the `tests` globs are. An empty list is refused too: leave the key out instead.

### `model` and `effort`: how hard the agent works

The defaults for every Session:

```json
"model": "sonnet",
"effort": "high"
```

A Workflow can override them for the Features on it with its own `model` and `effort` ([a Workflow's model and effort](workflows.md#a-workflows-model-and-effort)), and a Ticket with its own `**Model:**` and `**Effort:**` lines, which win over its Workflow's. For a one-off, `nightjar --watch --model opus` overrides them all.

### `limits`: how much a Ticket may spend

A Ticket's build, with its fix rounds, may spend $15 and run 60 minutes, and a red check gets 3 fix rounds. A Ticket that stops on "the money cap" is too big for that, or your repo's check is costly to fix. Split the Ticket, or raise the cap:

```json
"limits": { "ticketUsd": 25, "fixRounds": 4 }
```

`limits` also sets the minutes (`ticketMinutes`), the question rounds (`questionRounds`), the Quick rounds (`quickRounds`) and the Feedback rounds on one pull request (`feedbackRounds`); `review.usd` and `review.minutes` cap the review. Your own `dailyUsd` still caps the day. Every limit, its default and its key: [Limits](limits.md).

### `branchPrefix`: name Nightjar's branches

Each Feature is built on a branch starting with `factory/`. To match your branch rules:

```json
"branchPrefix": "nightjar/"
```

New Features use it. Drafts already open on `factory/` branches keep going there, so nothing is orphaned.

### Slow CI or a slow dev server

- Publish counts a draft with no Pull checks as green 10 minutes after it opened. If your CI registers its checks later, write `"publish": { "enabled": true, "noChecksMinutes": 20 }` instead of `"publish": true`.
- A Workflow's `serve` command gets 60 seconds to answer on its port. Raise it with `"serveReadySeconds": 180`.

### `signals`: rename the labels

If your repo already uses other label names, map them:

```json
"signals": { "go": "build-it", "ready": "agent-ready" }
```

Leave out the ones you keep. The defaults are `factory-go`, `ready-for-agent`, `agent-working`, `needs-info`, `ready-for-human` and `factory-explore`.

### `mark`: the Nightjar mark

Nightjar puts one more label on each Feature a build takes and on each draft pull request it opens, so you can filter your Tracker and your pull request list for what Nightjar built: `nightjar` unless you rename it.

```json
"mark": "built-by-nightjar"
```

Where it goes, and where it does not:

- It goes on a Feature each time a build takes it (a Lone issue too), so a Feature built before the mark existed gets it on its next build.
- It goes on the draft pull request each time a build opens or updates the draft, so an older draft gets it on its next update.
- Only Nightjar's own draft carries it: never the pull request of a dependency bot a `botPulls` Source built the Feature for, and never one a person opened.
- It never goes on a Ticket or a Sweep, and Nightjar never takes it off, so it stays on a Feature handed back to you and on a pull request that merged.

It is no Signal: Nightjar never reads it, and still finds its drafts by their branch prefix, so deleting it or adding it by hand changes nothing about a build. A name that is a Signal's, or `needs-triage` or `wontfix`, is refused. If the Tracker or the Code host refuses the write, the build goes on and the refusal is in the Feature's [Logbook](logbook.md).

On Azure DevOps the mark is a tag on the Feature's work item and a label on the draft pull request, so filter the work item list by tag and the pull request list by label. Both appear on first use, so `init` creates nothing. A work item that already has the tag, or a pull request that already has the label, is left as it is.

### `issueStatus`: show the Standing on the issue

The Signals are labels, so a board that lays issues out by their status cannot tell where Nightjar is with a Feature. Turn `issueStatus` on and Nightjar writes each Feature's Standing to the issue's own status as it changes:

```json
"issueStatus": true
```

| The Feature | Its status |
| --- | --- |
| On your Shelf | left alone |
| In the Queue, or paused with the Go back on | Todo |
| Being built | In progress |
| Waiting on you (needs info, needs a person, or stopped) | In progress |
| Its draft pull request open | In review |
| Merged | Done, set by GitHub when the pull request closes the issue |

Nightjar writes it at the moments the Status note changes state: when a build claims the Feature, hands it back, pauses, is stopped, and opens the draft. No build runs when you give the Go, so the run also writes Todo the first time it lists a Feature in its Queue, once for each run (a Feature it builds straight away reads Todo, then In progress). It writes it only when the Standing changes, so a card you drag to another column stays there until Nightjar's next real step. It never reads the status back: the Signals still decide everything. It never writes Done, Not planned or Duplicate, as setting one of those closes the issue; closing stays with the merge. A status the Tracker refuses is said in the terminal and recorded in the Feature's [Logbook](logbook.md), and the build goes on.

A Ticket is In progress while its Session runs (written as it gets `agent-working`), In review once its commit is on the open draft, and Todo when it is handed back. A Lone issue is its own Ticket, so it gets the Feature's writes alone, not two of each. A refused write to a Ticket is said and recorded in the Feature's Logbook under that Ticket, and the build goes on.

On GitHub the repo must have issue statuses on (a public preview feature) with Todo, In progress and In review among them; Nightjar reads the repo's list once, with `GET repos/{owner}/{repo}/planning-statuses`, and matches them by name. With `issueStatus` on, `nightjar doctor` has an `issueStatus` line that says whether the repo has them, and `FAIL`s with what is missing when it does not. A build does not stop for it: each write that cannot be made says what is missing and the build goes on. With `issueStatus` off, `doctor` says nothing of issue statuses.

It needs a Tracker that can write a status: on GitHub, the native issue status. A [Tracker module](another-tracker.md) writes one with `mirrorStanding`; one without it, and Azure DevOps, write nothing. Off when left out ([ADR 0043](../adr/0043-a-repo-may-mirror-the-standing-to-a-status.md)).

### On Azure DevOps

The Tracker and Code host name your organization and project:

```json
"tracker": { "type": "azure-devops", "organization": "acme", "project": "Widgets", "featureType": "Feature" },
"codeHost": { "type": "azure-devops", "organization": "acme", "project": "Widgets", "repo": "widgets" }
```

`init` fills these in from your `origin` and reads the work item types from your project. Whole files, and what counts as feedback on Azure Repos, are in [Azure DevOps](#azure-devops).

After any change, run `nightjar doctor` to check it.

## Every key

A full `factory.json`:

```json
{
	"$schema": "https://unpkg.com/@nonameolsson/nightjar/schema/factory.schema.json",
	"tracker": { "type": "github", "repo": "acme/widgets" },
	"codeHost": { "type": "github", "repo": "acme/widgets" },
	"check": "make check",
	"allowedCommands": ["make check", "make test", "make lint *"],
	"signals": {
		"go": "factory-go",
		"ready": "ready-for-agent",
		"working": "agent-working",
		"needsInfo": "needs-info",
		"human": "ready-for-human",
		"explore": "factory-explore"
	},
	"trusted": ["alice", "bob"],
	"setup": "make install",
	"ports": { "count": 5, "env": ["APP_PORT", "DB_PORT"] },
	"rules": "docs/factory-rules.md",
	"model": "sonnet",
	"effort": "high",
	"review": { "enabled": true, "model": "opus", "effort": "high" }
}
```

| Key | Required | What it does |
| --- | --- | --- |
| `nightjar` | no | The lowest Nightjar version the file needs, as a plain `X.Y.Z` (`"0.9.3"`; no range, no `>=`). A Nightjar older than it stops at the config check with one line naming both versions and how to upgrade, instead of a list of keys it does not know. `nightjar init` writes the version that wrote the file. Raise it when you add a key a release introduced. |
| `tracker` | yes | `{ "type": "github" }`: Features are issues, their Tickets sub-issues. `repo` (`owner/name`) is read from the `origin` remote when left out. Or `{ "type": "azure-devops" }` with `organization` (as in `dev.azure.com/<organization>`), `project`, and `featureType`, the work item type that plays the Feature (`Feature`, `Epic`, `Product Backlog Item`, …): its child work items are its Tickets. `ticketType`, optional, is the work item type `nightjar create` makes each Ticket as (`User Story`, `Product Backlog Item`, `Issue`, …). Or `{ "type": "module", "path": "./my-tracker.js" }`, with optional `options` handed to the module: see [Another Tracker or Code host](another-tracker.md). |
| `codeHost` | yes | `{ "type": "github" }`: the branch is pushed to `origin` and a draft pull request opened. `repo` as above. Or `{ "type": "azure-devops" }` with `organization`, `project` and `repo`, the Git repo on Azure Repos the branch is pushed to and the draft pull request opened on. Or a `module`, as for `tracker`. On GitHub, the optional `trustedChecks` lists the slugs of the GitHub Apps (`["lint-bot"]`) whose failed checks on the pull request count as feedback for the agent; GitHub Actions always counts, and a failed check from any other app is left out. |
| `check` | yes | The shell command that checks the work in the worktree, run after each Ticket. A non-zero exit means it failed. Nightjar assumes no language or toolchain, so there is no default. A red check gets fix rounds, but first a [Flake re-run and a Base run](red-check.md) tell a failure the Feature caused from one it did not. |
| `quickCheck` | no | A fast, static shell command, such as `npm run typecheck && npm run lint`, run after a Ticket's build and before the `check`, outside the sandbox as the `check` is. When it fails, Nightjar resumes the build's Session in a **Quick round** with its output (cut and saved to `.factory/check/quick.log` by the `gate` rules) and skips the `check` that time. A Quick round counts toward the Ticket's money cap but not toward its fix rounds; after 2 (`limits.quickRounds`) the `check` runs anyway, and a red `check`'s first fix round gets the last quick output first. `nightjar init` offers the repo's `typecheck` and `lint` scripts. Left out, the `check` runs alone. |
| `allowedCommands` | yes | What the agent may run, as Claude Code Bash permission patterns without `Bash( )`, such as `make test` or `make lint *`. A pattern without `*` matches only that exact command: `make test` allows `make test` and not `make test src/a.test`, so end a pattern in ` *` where the agent should add arguments, such as one test file to run; `doctor` warns on a known test runner, such as `npm test` or `pytest`, that only an exact pattern allows. Committing, pushing, switching branches, the network and `gh` stay denied whatever you list, so an install such as `npm install` or `pip install` cannot fetch anything here: put it in `setup`. `doctor` warns on one. The list may be empty. |
| `gate` | no | What the report on a red `check` holds. A fix round gets the red stages, every failing test once from the whole output with its error block (message, diff, top of the stack), and about 30,000 characters of the output without colour codes, cut from the middle so its head and tail both stay; the whole output is in `.factory/check/output.log` in the worktree, which no commit holds. The pull request gets a short excerpt: the red stages, the failing tests, the files their failing lines name and the last 40 lines. `failingTest` is a regular expression whose first group names a failing test (default: a `FAIL name` line). `ignore` matches lines to drop, such as notes about slow tests. `loadFailure` is a regular expression, tried on each failing test name, that matches a file failing to load rather than a test failing; its first group is the file, and the [Proof run](proof.md) does not count such a name as proof (default: Vitest's `x.spec.ts [ x.spec.ts ]`, also with a project, `\|unit\| x.spec.ts [ x.spec.ts ]`). `stages` is for a check split into stages: `red` is a regular expression whose first group names a red stage, and `log`, optional, is where a stage leaves its whole log, relative to the worktree, with `{stage}` for its name (`.cache/{stage}.log`); its failing tests join the report. Left out, a red check still gets its failing tests and their error blocks from Vitest-style `FAIL` lines. |
| `tests` | no | The repo's test files and how to run some of them, one entry per runner, for the [Proof run](proof.md). `files` lists globs of the test files from the repo's root, `run` is a shell command with `{files}` where the files go (refused without it), and `support`, optional, lists globs of the helpers a test needs beside it (fixtures, stand-ins, page objects), copied onto the base with the tests. A file two entries match goes to the first. Left out, no Proof run. |
| `signals` | no | The name each Signal has on the Tracker (a label on GitHub, a tag on Azure DevOps), matched in any case when Nightjar reads it: `Ready-For-Agent` counts as `ready-for-agent`. Leave out the ones you do not rename. Defaults are shown above. `needs-triage` and `wontfix` are refused: Nightjar never reads or sets them. |
| `mark` | no | The name of the Nightjar mark, the label Nightjar puts on each Feature a build takes so you can filter for its work; `nightjar` when left out. It is no Signal, and Nightjar never reads it or takes it off. A Signal's name, `needs-triage` and `wontfix` are refused. See [`mark`](#mark-the-nightjar-mark). |
| `issueStatus` | no | `true` has Nightjar write each Feature's Standing to the issue's own status as it changes: Todo, In progress or In review, never a status that closes the issue. Nightjar never reads it back. `false` when left out. See [`issueStatus`](#issuestatus-show-the-standing-on-the-issue). |
| `trusted` | no | The logins whose comments reach the agent (on Azure DevOps, sign-in names such as `ann@contoso.com`, in any case). Replaces the default: on GitHub anyone with write access, on Azure DevOps the members of the project's Contributors group. |
| `setup` | no | A shell command run in each new worktree before the first session, and again before a later run when what it left (`node_modules`) is gone or a lock file, `.nvmrc` or `mise.toml` changed since it ran, a Conflict fix's merge of the base included. Installs go here, not in `allowedCommands`: Nightjar runs `setup` itself, with the network, outside any session. If it fails, the Feature stops with a comment saying why. |
| `branchPrefix` | no | What every Feature's branch starts with, ending in a slash, such as `"nightjar/"`; `factory/` when left out. Branches under `factory/` stay Nightjar's after a change: their open drafts are still found by the Pull-check fix, the Conflict fix, Publish and Feedback rounds, and a Feature whose last build was on its `factory/` branch goes on there; a new Feature takes the new prefix. With many repos, each repo's must match the Home repo's ([ADR 0037](../adr/0037-a-repo-names-its-branch-prefix.md)). |
| `serveReadySeconds` | no | How long a Workflow's or `explore`'s `serve` command may take to answer on its port before the Step or Exploration fails; `60` when left out. |
| `ports` | no | Reserve `count` (1 to 100) ports per run, held until the process ends so two runs never share one. `env` names the variables that carry them: the first name gets the first port, the next name the next, and so on. At most `count` names. |
| `plugins` | no | Plugin directories, relative to the repo root, loaded by every session but the Preflight, the Review, the Retro and the Survey (`claude --plugin-dir`), after Nightjar's own `nightjar-session` plugin. They may hold Helpers as well as skills: see [Helpers](workflows.md#helpers-a-sessions-own-help). A restricted session ignores the repo's own `.claude/skills`, so a skill a Workflow Step names as `/skill` must come from one: `[".claude"]` loads the skills committed there, which `doctor` then sees as `.claude:<skill>`. |
| `rules` | no | A text file, relative to the repo root, added to the agent's prompt; the review reads it from the base branch. Conventions normally live in `CLAUDE.md` or `AGENTS.md`. |
| `model`, `effort` | no | The default model and effort of every session. |
| `review` | no | The read-only review of the whole diff, run before the draft pull request opens: see [`review`](#review). |
| `limits` | no | What a Ticket's work may spend and run, and how many rounds Nightjar gives it before a person looks; each key left out keeps its default (see [Limits](limits.md)). `ticketUsd` (default 15) caps one Ticket's build, its fix rounds and Quick rounds with it (each Take has its own), and also each Review round, Feedback round and Step with no `budgetUsd`; `ticketMinutes` (default 60) is their time. `fixRounds` (0 to 10, default 3) is how many fix rounds a red check gets after a Session; `questionRounds` (0 to 10, default 2) how many times a Ticket may come back with questions before it goes to a person; `quickRounds` (0 to 10, default 2) how many Quick rounds run before the check runs anyway; `feedbackRounds` (0 to 50, default 5) how many Feedback rounds requests for changes may start on one pull request before only a Go starts another. Your own `dailyUsd` still bounds the day, and no repo can set it. |
| `preflight` | no | The **Preflight**: `enabled: true` has one read-only Session run after `setup` and before a Feature's first Ticket, reading the Feature, its Tickets, its trusted comments and the repo to say whether the Tickets' Sessions can build it in the sandbox. Off by default, and a Workflow cannot switch it on or off. It has Read, Glob and Grep only (no Bash, no edit), in the sandbox every Session runs in, and its prompt describes that sandbox and the Workflow's Steps. It runs only while no Ticket of the Feature is built on its branch, and the day's limit holds it as any Session. `usd` (default 1) and `minutes` (default 10) cap it; `model` and `effort` are its own, else the defaults above, and `--model` / `--effort` win over both. `buildable` builds the Tickets as before. A Preflight that gives no answer (its Session fails, it reaches a cap, its answer cannot be read, or it changes a file, which is thrown away) lets the build go on: the draft pull request and the Status note's line for the run say why, and no Signal changes. Until it stops a build, `questions` and `out of reach` are recorded and treated as no answer. The ledger records it as step `preflight` with its `answer`, and the pull request's cost lines count it as its own kind of work. |
| `survey` | no | What `nightjar survey`'s untested list counts as source (`sourceFiles`) and as tests (`testFiles`): globs relative to the repo's root, each list at least one glob. Either left out is guessed from common names, and the Survey says so. See [Find code that is hard to change](survey.md). |
| `explore` | no | The caps of an **Exploration** (`nightjar explore <id>`, and `--watch` on an issue with the explore Signal): `usd` (default 3) and `minutes` (default 20) cap its one Session, never more than what is left of `dailyUsd`. `serve`, optional, is a command such as a dev server that Nightjar starts in the background in the Exploration's worktree before the Session and stops after it, so the Session may reach it on localhost; it reads its port from the `ports` variables, so it needs `ports`. See [Find a bug's cause](going-further.md#find-a-bugs-cause-nightjar-explore). |
| `pullChecks` | no | `enabled: true` has `--watch` fix the failed Pull checks of Nightjar's own draft pull requests before it takes the next Feature: one Session resumes the head commit's, the repo's check must be green, and the fix is pushed as a new commit. A pull request a person reviewed, commented on or pushed to is left alone. Off by default, and over a Code host that cannot list its drafts. `fixRounds` (1 to 10, default 2) is how many fix rounds one pull request gets, counted from its branch's `Factory-Pull-Fix` trailers; `fixUsd` (default 5) and `fixMinutes` (default 30) cap each round, its check's fix rounds too, and a Session of the round that ends on a Passing fault is tried again within them ([Passing faults](limits.md#a-session-that-fails-for-a-passing-reason)). A round that gives up, or a pull request red again after its rounds, gets the Feature `ready-for-human` and a comment naming the failing Pull checks, and the pass leaves it alone from then on. Each round, a given-up one too, is added to a Pull checks section of the pull request body with its summary, failing checks and cost; the ledger and the live views show it as its own kind of work. |
| `publish` | no | `true` has `--watch` publish Nightjar's own draft pull request, taking it out of draft, once the Feature is complete (every Ticket built, the check green), the last Review of the build approved, the Pull checks on its head commit finished green (or none came 10 minutes after it opened; `{ "enabled": true, "noChecksMinutes": 20 }` in place of `true` waits longer, for a Code host that registers its checks late) and no person reviewed, commented on, pushed to or closed it. It needs the Review on. It waits for the Pull checks whether or not `pullChecks.enabled` is on, and publishes from the revisit pass, never when the draft opens, so under `--once` a pull request stays a draft. Off by default, so every pull request stays a draft. Nightjar never merges a pull request or turns one back into a draft, and its own Publish is not a person engaging: it still fixes the Pull checks of a pull request it published, until a person engages. A Code host that cannot publish keeps its drafts, and `nightjar doctor` warns. |
| `workflows`, `defaultWorkflow` | no | Work the repo adds to the build loop: see [Workflows](workflows.md). A Feature picks a Workflow with a `**Workflow:**` line; `defaultWorkflow` is the one a Feature without the line gets. Left out, a build runs no Step. |
| `sources` | no | What makes Features with nobody writing them, run by `nightjar intake`: see [Make Features from Sources](sources.md). |

Model and effort are chosen, strongest first: the `--model` / `--effort` option, the Ticket's own `**Model:**` / `**Effort:**` line, then `factory.json`. A Take of a Ticket whose `**Takes:**` line lists models runs on its model from the list in place of the `**Model:**` line; `--model` still wins. A list of models in a Workflow's `takes` does not: a Ticket's `**Model:**` line wins over it, and every Take runs on that model. `--model` and `--effort` override every Session's model and effort, the Review's and its Review rounds' included, so a run with `--model` reviews on the model that builds.

The JSON Schema for editor completion is `schema/factory.schema.json` in the package, published at the `$schema` URL above, so it works whether or not the repo installs Nightjar.

### `review`

The read-only review of the whole diff, run before the draft pull request opens. It runs on two axes at once, each a Session of its own that starts fresh, with the review's cap ($3 and 10 minutes) and its own retry, so a review costs up to $6: **Standards** holds the diff to the rules below and never sees the Feature or its Tickets, and **Spec** holds it to the Feature and its Tickets (does the code do what they ask, correctly, with nothing they rule out, and is it tested?) and also answers every acceptance criterion of every Ticket (`met` with evidence, `not met`, or `unverified`), and is given none of the rules. With none of the rules files on the base branch, Standards is skipped and starts no Session, and the review says so.

`enabled: false` switches it off (on by default); `model` and `effort` are the review's own, for both axes, else the defaults above. `standards` names a text file, relative to the repo root, that holds the coding standards the review judges the diff by; left out, it is `CODING_STANDARDS.md` when the base branch has one, and none when it does not. A `standards` file the checkout lacks stops Nightjar at start, as `nightjar doctor` says, naming the file; one the base branch lacks is an error too: the review does not run and its Session's Transcript names the file.

The review reads the standards file, `CLAUDE.md`, `AGENTS.md` and the `rules` file with `git show <base>:<path>` from the Feature's base branch, not from the Feature branch, and puts their text in its prompt under each file name; a Feature that edits one of them is reviewed against the base branch's version, and its edit is just more diff. A file the base branch lacks is left out, with no error. Every other session keeps the rules it carries, read from the checkout.

Set `model` to a stronger model than the default `model` the Tickets build on (Tickets on `sonnet`, the review on `opus`, as in the example above): the review's fresh context finds most of what a review can, and a different, stronger model finds partly different issues than the one that built the Feature. Left out, the review runs on the default `model`; a Ticket whose own `**Model:**` line names the review's model was built on the model that reviews it. Nightjar adds no reviewer from another vendor: a second opinion on the pull request is the Code host's ([ADR 0013](../adr/0013-a-second-opinion-is-the-code-hosts-not-nightjars.md)).

Each axis lists the issues it found, and says of each who should fix it: `agent`, a change a Session can make, or `person`, a decision or a trade-off that belongs to a person. A `person` issue that is a choice between known ways, not an open question, comes with 2 to 4 **Choices**, each a label and one sentence on what follows from it, lettered **A** onward with the one the review recommends always **A**; they show in the issue's Review thread and under it in the Still open list, followed in the thread by "Reply with a letter, or in your own words." An issue with no Choices, and any `agent` issue, reads as it always has ([ADR 0020](../adr/0020-a-persons-issue-offers-choices-and-a-pick-outlasts-the-build.md)). Nightjar decides the verdict, not the model: the review approves exactly when both axes finished, found no issue and left no criterion `not met` (a skipped Standards holds nothing back, an axis that did not finish does), and otherwise asks for changes. An acceptance criterion the Spec axis calls `unverified` counts too: Nightjar turns it into an `agent` issue of the Spec axis, naming the criterion and asking for the test or change that shows it, and so does one the axis calls `met` where every [Proof](proof.md) result that names it is `not proven` (a criterion resting only on tests that pass without the change counts as unverified). With no `tests` key there are no Proof results, and only `unverified` counts. A Review round answers such an issue like any other, and one it declines goes to the pull request with its reason, and is not raised again.

On a complete Feature (every Ticket built, the check green, the run not paused), a review with an `agent` issue on either axis starts a **Review round**: a Session given both axes' `agent` issues, the Feature's diff, and the Feature's built Tickets (each one's id, title and body exactly as written, in Build order, no comments, as the Spec axis sees them, and none for a Lone issue, which is its own Ticket) fixes them, goes through the check and its fix rounds, and lands as one commit with a `Factory-Review:` trailer; then both axes run again. `person` issues get no round: they go to the draft pull request, marked as a person's to settle in the Review section's Still open list, the review comment and its Review threads.

`fixRounds` (0 to 5, default 3) is how many rounds a build gets; a new Go gives them again, and `0` keeps the review advisory: its issues, `person` ones too, go on the pull request, but hand no one the Feature. `usd` (default 3) and `minutes` (default 10) cap the review's Sessions, and the Retro's and the judge of a Ticket's Takes too; a Review round spends as a Ticket does (`limits`). When the rounds end with any issue still open, `agent` or `person`, the Feature gets needs a person and the pull request is never published on its own. A review with no issue starts no round, nor does a partial build, whose review stays advisory.

A round may decline an issue with a written reason when the review is wrong: the next review is told which issues were declined and why, and the pull request's Review section lists the issues declined, with their reasons, after the issues still open. A round that declines every issue and changes no file is not a failed round; the review runs again. A round that fails is thrown away onto the branch's `-attempt-review` side branch and no more rounds run. Each round runs on a Ticket's spend and minutes, on the review's `model` and `effort`, and the ledger records it as its own kind of work.

The pull request body's Review section lists each review and Review round of the build in order (verdict, then Standards and Spec side by side, each with its summary, "skipped" or "did not finish", then the Spec axis's checklist of acceptance criteria, ticked when met; a round's summary and cost), then the issues still open, each naming its axis, and its cost lines count the rounds as their own kind of work; the comment on the pull request carries only the last review, its two axes side by side with their issues, and each Review thread names the axis of its issue. Each axis writes its own ledger line and Logbook entry, tagged with its axis. The status file, the live view and `nightjar ui` show a round as `Review round`, round N of `fixRounds`.

## Azure DevOps

With Azure DevOps Boards as the Tracker, and the code on GitHub:

```json
{
	"$schema": "https://unpkg.com/@nonameolsson/nightjar/schema/factory.schema.json",
	"tracker": {
		"type": "azure-devops",
		"organization": "contoso",
		"project": "Fabrikam",
		"featureType": "Feature"
	},
	"codeHost": { "type": "github" },
	"check": "make check",
	"allowedCommands": ["make check", "make test"]
}
```

Fully on Azure DevOps, with the code on Azure Repos:

```json
{
	"$schema": "https://unpkg.com/@nonameolsson/nightjar/schema/factory.schema.json",
	"tracker": {
		"type": "azure-devops",
		"organization": "contoso",
		"project": "Fabrikam",
		"featureType": "Feature"
	},
	"codeHost": {
		"type": "azure-devops",
		"organization": "contoso",
		"project": "Fabrikam",
		"repo": "fabrikam-app"
	},
	"check": "make check",
	"allowedCommands": ["make check", "make test"]
}
```

**Feedback rounds work on Azure Repos** as they do on GitHub (see [Ask for changes](pull-request.md#ask-for-changes)). What counts as feedback there:

- a comment a person typed in a pull request thread, on a line of a file or in the conversation. A system thread (a push, a policy result, a change of reviewers) is not feedback. A line comment on a line the head push no longer has is marked as on an earlier version;
- a reviewer's vote of **Waiting for author** or **Rejected**, as a review. Only Waiting for author counts as a request for changes that starts a Feedback round under `--watch` with no Go; a Rejected vote reaches the agent when a Go starts a round;
- a status posted to the pull request that failed or errored on the head push, as a check. The optional `trustedChecks` of the Azure Repos `codeHost` lists the names whose statuses count: the genre a service posts a status under, the status name, or `genre/name`. It replaces the default, `Azure Pipelines`; a status from any other name is left out.

Trust follows the Azure DevOps Tracker's rule: `factory.json`'s `trusted` list (sign-in names, in any case), else the members of the project's Contributors group. Nightjar answers a comment in its own thread. A review or check it answers in a new comment on the pull request that quotes the start of it.

Next: [Your own settings](settings.md)
