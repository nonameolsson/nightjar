# Configure `factory.json`

Change how Nightjar builds your repo. There are two files: `factory.json`, which belongs to the repo and is committed, and [your own settings](settings.md), which stay on your machine. This page is about the first.

## `factory.json`

[`nightjar init`](reference/cli.md#nightjar-init) writes it at the root of the repo; you can also write it by hand. The smallest one names a Tracker, a Code host, the check command and the commands the agent may run:

```json
{
	"$schema": "https://unpkg.com/@nonameolsson/nightjar/schema/factory.schema.json",
	"tracker": { "type": "github" },
	"codeHost": { "type": "github" },
	"check": "make check",
	"allowedCommands": ["make check", "make test *"]
}
```

The [`$schema`](reference/factory-json.md#schema) line gives you completion and errors in your editor. Nightjar refuses to start on a missing file or a wrong field, and names each wrong field. After any change, run [`nightjar doctor`](reference/cli.md#nightjar-doctor).

The keys you are most likely to touch:

### `check`: is the work good?

The command Nightjar runs after every Ticket, such as `npm test`, `make check` or `pytest`. Exit 0 means good. Anything else gives the agent rounds to fix it.

Make it what your CI runs. A check that can't fail, such as `true`, checks nothing.

When the check runs on one Ticket's work (its build, its fix rounds, and a Step after it), Nightjar sets `NIGHTJAR_TICKET_CHECK=1` in its environment. It sets it too on a Step after all Tickets that comes before the Workflow's Step named `changelog`. The check of any other Step after all Tickets, of a Review or Feedback round, and of your CI runs without it. Your check can read it to wait on a rule only the whole Feature can meet, such as an entry a Step after all Tickets writes.

### `allowedCommands`: what the agent may run

The commands the Coding agent may run, so it can test its own work:

```json
"allowedCommands": ["npm test", "npm test *", "npm run lint"]
```

- A command without `*` allows **exactly** that command. `npm test` does not allow `npm test src/button.test.ts`.
- End a pattern in ` *` to let the agent add arguments, such as one test file.
- Committing, pushing, switching branches, `gh` and the network are always denied, whatever you list.

### `setup`: install what the build needs

The agent has no network, so `npm install` can't fetch anything. Put installs in `setup`. Nightjar runs it outside the sandbox, with the network, in each new worktree:

```json
"setup": "npm ci"
```

It runs again before a later run when `node_modules` (or what it left) is gone, or a lockfile, `.nvmrc` or `mise.toml` changed, and once more when a run's first check is red, before any fix round ([When the check is red](red-check.md)). If it fails, the Feature stops with a comment saying why.

### `tests`: do the new tests prove anything?

A test that passes without the change proves nothing. List your test files and how to run some of them. Nightjar then runs each Ticket's new and changed tests on the base commit, once its check is green:

```json
"tests": [
  { "files": ["src/**/*.spec.ts"], "run": "npx vitest run {files}" },
  { "files": ["e2e/**/*.test.ts"], "run": "npx playwright test {files}", "support": ["e2e/fixtures/**"] }
]
```

- `{files}` gets the files to run. A `run` without it is refused.
- Each file comes out **proven** (it fails on the base), **not proven** (it passes there) or **not run**. A file not proven gets one Proof round.
- `support` lists helpers the tests need beside them, copied onto the base with them.

The full rules are in [Proof](proof.md).

### `tripwires`: guard more of your files

Nightjar holds a Feature for you when its branch changes what judges it and no Ticket asked ([Tripwires](pull-request.md#tripwires)). Add the globs of files that matter in your repo:

```json
"tripwires": ["migrations/**", "infra/**"]
```

- They add to Nightjar's own list; they never remove from it.
- A Ticket or the Feature that names a file lifts its Tripwire.
- A glob outside the repo, or an empty list, is refused.

### `model` and `effort`: how hard the agent works

The defaults for every Session:

```json
"model": "sonnet",
"effort": "high"
```

A [Workflow](workflows.md#a-workflows-model-and-effort) can set its own, and a Ticket's `**Model:**` and `**Effort:**` lines win over its Workflow's. For a one-off, [`nightjar --watch --model opus`](reference/cli.md#nightjar-build) overrides them all, the Review's included.

### `limits`: how much a Ticket may spend

A Ticket's build may spend $15 and run 60 minutes, and a red check gets 3 fix rounds. A Ticket that stops on "the money cap" is too big, or your check is costly to fix. Split the Ticket, or raise the cap:

```json
"limits": { "ticketUsd": 25, "fixRounds": 4 }
```

| Key | What it caps |
| --- | --- |
| `ticketUsd` (default 15) | One Ticket's build with its fix and Quick rounds. Also each Review round, Feedback round, and Step with no `budgetUsd`. Each Take has its own. |
| `ticketMinutes` (default 60) | The time of the same. |
| `fixRounds` | Fix rounds a red check gets (0 to 10, default 3). |
| `questionRounds` | Times a Ticket may come back with questions before it goes to a person (0 to 10, default 2). |
| `quickRounds` | Quick rounds before the check runs anyway (0 to 10, default 2). |
| `feedbackRounds` | Feedback rounds that requests for changes may start on one pull request (0 to 50, default 5). |

Your own `dailyUsd` still caps the day, and no repo can change it. Every limit: [Limits](limits.md).

### `branchPrefix`: name Nightjar's branches

Each Feature is built on a branch starting with `factory/`. To match your branch rules:

```json
"branchPrefix": "nightjar/"
```

New Features use it. Open drafts on `factory/` branches carry on there. With many repos, each repo's prefix must match the Home repo's ([ADR 0037](../adr/0037-a-repo-names-its-branch-prefix.md)).

### Slow CI or a slow dev server

- Publish counts a draft with no Pull checks as green 10 minutes after it opened. If your CI registers its checks later, write `"publish": { "enabled": true, "noChecksMinutes": 20 }` instead of `"publish": true`.
- A Workflow's `serve` command gets 60 seconds to answer on its port. Raise it with `"serveReadySeconds": 180`.

### `signals`: rename the labels

If your repo already uses other label names, map them:

```json
"signals": { "go": "build-it", "ready": "agent-ready" }
```

Leave out the ones you keep. The defaults are [`factory-go`](reference/signals.md#factory-go), [`ready-for-agent`](reference/signals.md#ready-for-agent), [`agent-working`](reference/signals.md#agent-working), [`needs-info`](reference/signals.md#needs-info), [`ready-for-human`](reference/signals.md#ready-for-human) and [`factory-explore`](reference/signals.md#factory-explore). Names match in any case. `needs-triage` and `wontfix` are refused: Nightjar never reads or sets them.

### `mark`: the Nightjar mark

Nightjar puts one more label on each Feature it builds and each draft it opens, so you can filter for its work: `nightjar` unless you rename it.

```json
"mark": "built-by-nightjar"
```

- It goes on a Feature each time a build takes it, and on the draft each time a build opens or updates it. Older Features and drafts get it on their next build.
- It goes only on Nightjar's own drafts, never on a Ticket or a Sweep.
- Nightjar never reads it and never takes it off. Adding or removing it by hand changes nothing.

A Signal's name, `needs-triage` and `wontfix` are refused. A refused write is recorded in the Feature's [Logbook](logbook.md), and the build goes on. On Azure DevOps the mark is a tag on the work item and a label on the pull request.

### `issueStatus`: show the Standing on the issue

Signals are labels, so a board laid out by status can't tell where Nightjar is. With [`issueStatus`](reference/factory-json.md#issuestatus) on, Nightjar writes each Feature's Standing to the issue's own status:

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

A Ticket is In progress while its Session runs, In review once its commit is on the draft, and Todo when handed back.

- Nightjar writes only when the Standing changes, so a card you drag stays put until Nightjar's next step.
- It never reads the status back. The Signals still decide everything.
- It never writes Done, Not planned or Duplicate, as those close the issue.
- A refused write is recorded in the [Logbook](logbook.md), and the build goes on.

It needs GitHub's issue statuses turned on for the repo (a public preview), with Todo, In progress and In review. [`nightjar doctor`](reference/cli.md#nightjar-doctor) checks them. A [Tracker module](another-tracker.md) can do the same with `mirrorStanding`; Azure DevOps writes nothing. Off by default ([ADR 0043](../adr/0043-a-repo-may-mirror-the-standing-to-a-status.md)).

### On Azure DevOps

The Tracker and Code host name your organization and project:

```json
"tracker": { "type": "azure-devops", "organization": "acme", "project": "Widgets", "featureType": "Feature" },
"codeHost": { "type": "azure-devops", "organization": "acme", "project": "Widgets", "repo": "widgets" }
```

`init` fills these in from your `origin`. Whole files are in [Azure DevOps](#azure-devops).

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

Only [`tracker`](reference/factory-json.md#tracker), [`codeHost`](reference/factory-json.md#codehost), [`check`](reference/factory-json.md#check) and [`allowedCommands`](reference/factory-json.md#allowedcommands) are required. Each key's type and default: [`factory.json` keys](reference/factory-json.md).

| Key | What it does |
| --- | --- |
| [`tracker`](reference/factory-json.md#tracker), [`codeHost`](reference/factory-json.md#codehost) | Where the Features are and where the code goes: [below](#tracker-and-codehost). |
| [`check`](reference/factory-json.md#check), [`allowedCommands`](reference/factory-json.md#allowedcommands), [`setup`](reference/factory-json.md#setup), [`tests`](reference/factory-json.md#tests), [`tripwires`](reference/factory-json.md#tripwires) | [Above](#check-is-the-work-good). |
| [`quickCheck`](reference/factory-json.md#quickcheck), [`gate`](reference/factory-json.md#gate) | A fast first check, and what the report on a red check holds: [below](#quickcheck-a-fast-check-first). |
| [`signals`](reference/factory-json.md#signals), [`mark`](reference/factory-json.md#mark), [`issueStatus`](reference/factory-json.md#issuestatus), [`branchPrefix`](reference/factory-json.md#branchprefix) | [Above](#signals-rename-the-labels). |
| [`trusted`](reference/factory-json.md#trusted) | Whose comments reach the agent: [below](#trusted-whose-comments-reach-the-agent). |
| [`ports`](reference/factory-json.md#ports), [`serveReadySeconds`](reference/factory-json.md#servereadyseconds) | Ports reserved per run, and how long `serve` may take: [below](#ports-reserve-ports-for-a-run). |
| [`rules`](reference/factory-json.md#rules), [`plugins`](reference/factory-json.md#plugins) | Extra guidance and skills for the agent: [below](#rules-and-plugins-more-for-the-agent). |
| [`model`](reference/factory-json.md#model), [`effort`](reference/factory-json.md#effort), [`limits`](reference/factory-json.md#limits) | [Above](#model-and-effort-how-hard-the-agent-works). |
| [`review`](reference/factory-json.md#review) | The Review of the whole diff: [below](#review). |
| [`preflight`](reference/factory-json.md#preflight) | Asks whether a Feature can be built, before its first Ticket: [below](#preflight-check-before-the-first-ticket). |
| [`verifier`](reference/factory-json.md#verifier) | Tests each acceptance criterion with a spec Nightjar runs: [below](#verifier-test-each-acceptance-criterion). |
| [`pullChecks`](reference/factory-json.md#pullchecks) | Fixes the red CI on Nightjar's own drafts: [below](#pullchecks-fix-red-ci-on-the-drafts). |
| [`publish`](reference/factory-json.md#publish) | Takes a ready draft out of draft: [below](#publish-take-ready-drafts-out-of-draft). |
| [`explore`](reference/factory-json.md#explore) | Caps an Exploration: [Find a bug's cause](explore.md). |
| [`survey`](reference/factory-json.md#survey) | Which files [`nightjar survey`](reference/cli.md#nightjar-survey) counts as source and tests: [Find code that is hard to change](survey.md). |
| [`workflows`](reference/factory-json.md#workflows), [`defaultWorkflow`](reference/factory-json.md#defaultworkflow) | Work added to the build: [Workflows](workflows.md). |
| [`sources`](reference/factory-json.md#sources) | What makes Features for you: [Make Features from Sources](sources.md). |
| [`nightjar`](reference/factory-json.md#nightjar) | The lowest Nightjar version the file needs: [below](#nightjar-the-version-the-file-needs). |

The JSON Schema is `schema/factory.schema.json` in the package, published at the [`$schema`](reference/factory-json.md#schema) URL.

### `tracker` and `codeHost`

- `{ "type": "github" }`: Features are issues and their Tickets sub-issues. The branch is pushed to `origin` and a draft opened. `repo` (`owner/name`) is read from `origin` when left out.
- `{ "type": "azure-devops" }` as the Tracker needs `organization`, `project` and `featureType`, the work item type that plays the Feature. Its child work items are its Tickets. `ticketType` is the type [`nightjar create`](reference/cli.md#nightjar-create) makes Tickets as.
- `{ "type": "azure-devops" }` as the Code host needs `organization`, `project` and `repo`.
- `{ "type": "module", "path": "./my-tracker.js" }`, with optional `options`, is your own: [Another Tracker or Code host](another-tracker.md).

On GitHub, [`codeHost.trustedChecks`](reference/factory-json.md#codehosttrustedchecks) lists the GitHub Apps (`["lint-bot"]`) whose failed checks count as feedback. GitHub Actions always counts.

### `quickCheck`: a fast check first

A fast, static command, such as `npm run typecheck && npm run lint`, run before the `check`. When it fails, Nightjar resumes the Session in a **Quick round** with its output, and skips the `check` that time. After 2 Quick rounds ([`limits.quickRounds`](reference/factory-json.md#limitsquickrounds)) the `check` runs anyway. Quick rounds count toward the Ticket's money, not its fix rounds. [`nightjar init`](reference/cli.md#nightjar-init) offers your `typecheck` and `lint` scripts.

`gate` shapes what a fix round is told about a red check. By default it gets every failing test from Vitest-style `FAIL` lines, with its error, and about 30,000 characters of output, cut from the middle. The whole output is in `.factory/check/output.log` in the worktree.

- `failingTest`: a regular expression whose first group names a failing test.
- `ignore`: lines to drop, such as notes about slow tests.
- `loadFailure`: a pattern for a file that failed to load, which [Proof](proof.md) does not count as proof.
- `stages`: for a check split into stages. `red` names a red stage, and `log` is where its whole log is (`.cache/{stage}.log`).

### `trusted`: whose comments reach the agent

The logins whose comments reach the agent. On Azure DevOps they are sign-in names such as `ann@contoso.com`, in any case. Setting it replaces the default: on GitHub, anyone with write access; on Azure DevOps, the project's Contributors group.

### `ports`: reserve ports for a run

Reserves `count` (1 to 100) ports per run, so two runs never share one. `env` names the variables that carry them, in order. A Workflow's or an Exploration's `serve` reads its port from them. [`serveReadySeconds`](reference/factory-json.md#servereadyseconds) (default 60) is how long `serve` may take to answer.

### `rules` and `plugins`: more for the agent

`rules` is a text file added to the agent's prompt. Conventions usually live in `CLAUDE.md` or `AGENTS.md` instead.

`plugins` lists plugin folders every building Session loads, after Nightjar's own. They may hold skills and [Helpers](workflows.md#helpers-a-sessions-own-help). A Session ignores the repo's `.claude/skills`, so a skill a Step names must come from a plugin: `[".claude"]` loads those. The Preflight, Verifier, Review, Retro and Survey load none.

### `preflight`: check before the first Ticket

With `enabled: true`, one read-only Session reads the Feature, its Tickets, its trusted comments and the repo, and says whether the build can work in the sandbox. It runs after `setup` and before the first Ticket, only while no Ticket is built yet. It has Read, Glob and Grep only. `usd` (default 1) and `minutes` (default 10) cap it; `model` and `effort` are its own.

`buildable` goes on to the Tickets. A Preflight that gives no answer lets the build go on, and the draft says why. Off by default, and a Workflow can't change it. To run one by hand: [Check a Feature before the Go](preflight.md).

### `verifier`: test each acceptance criterion

With `enabled: true` and `tests`, one read-only Session that never saw the build writes a spec for each acceptance criterion a test can show, before the Review, and Nightjar runs them. `usd` (default 2) and `minutes` (default 15) cap it; `model` and `effort` are its own. Off by default, and a Workflow can't change it. What each result means and what the draft shows: [Verifier](verifier.md).

### `pullChecks`: fix red CI on the drafts

With `enabled: true`, [`--watch`](reference/cli.md#nightjar-build) fixes the failed Pull checks on Nightjar's own drafts before it takes the next Feature. It leaves alone any pull request a person reviewed, commented on or pushed to.

- `fixRounds` (1 to 10, default 2) is how many rounds one pull request gets.
- `fixUsd` (default 5) and `fixMinutes` (default 30) cap each round.

If the rounds give up, the Feature gets [`ready-for-human`](reference/signals.md#ready-for-human) with a comment naming the failing checks. Each round is listed in the pull request body.

### `publish`: take ready drafts out of draft

With `true`, [`--watch`](reference/cli.md#nightjar-build) takes a draft out of draft once:

- every Ticket is built and the check is green;
- the last Review approved, and no [Tripwire](pull-request.md#tripwires) holds;
- the Pull checks on its head finished green, or none came within 10 minutes;
- no person has reviewed, commented on, pushed to or closed it.

It needs the Review on. Under [`--once`](reference/cli.md#nightjar-build) drafts stay drafts. Nightjar never merges and never turns a pull request back into a draft. Off by default.

### `nightjar`: the version the file needs

The lowest Nightjar version the file needs, as `X.Y.Z` (`"0.9.3"`). An older Nightjar stops with one line naming both versions. [`nightjar init`](reference/cli.md#nightjar-init) writes its own version; raise it when you use a key a newer release added.

### `review`

The Review reads the whole diff before the draft opens. It runs on two axes, each a fresh Session:

- **Standards** holds the diff to your rules files. It never sees the Feature.
- **Spec** holds it to the Feature and its Tickets, and marks every acceptance criterion `met`, `not met` or `unverified`. It never sees the rules.

Each axis has its own cap, so a Review costs up to $6.

| Key | What it does |
| --- | --- |
| `enabled` | `false` turns it off. On by default. |
| `model`, `effort` | The Review's own. Give it a stronger model than the Tickets build on, such as `opus` over `sonnet`, as a different model finds different issues. |
| `standards` | The coding standards file; `CODING_STANDARDS.md` when the base branch has one. Without any rules file, Standards is skipped. |
| `fixRounds` | Review rounds a build gets (0 to 5, default 3). `0` makes the Review advisory. |
| `usd`, `minutes` | `usd` (default 3) and `minutes` (default 10) cap the review's Sessions, and the Retro's and the judge of Takes too. |

**What it reads.** The standards file, `CLAUDE.md`, `AGENTS.md` and the `rules` file, from the base branch, not the Feature's. A Feature that edits one is reviewed against the old version. Nightjar adds no reviewer from another vendor ([ADR 0013](../adr/0013-a-second-opinion-is-the-code-hosts-not-nightjars.md)).

**Issues.** Each issue says who should fix it: `agent` (a Session can) or `person` (a decision for you). A `person` issue that is a choice between known ways comes with 2 to 4 **Choices**, A first and recommended ([Pick a Choice](pull-request.md#pick-a-choice), [ADR 0020](../adr/0020-a-persons-issue-offers-choices-and-a-pick-outlasts-the-build.md)).

**The verdict.** Nightjar decides it, not the model. The Review approves only when both axes finished with no issue and no criterion `not met`. An `unverified` criterion becomes an `agent` issue, and so does a `met` one resting only on tests [Proof](proof.md) found `not proven`.

**Review rounds.** On a complete Feature, an `agent` issue starts a **Review round**: a Session fixes the issues, the check runs, and it lands as a commit with a `Factory-Review:` trailer. Then both axes run again. A round may decline an issue with a reason; the next Review is told, and the pull request lists it. A failed round is kept on the `-attempt-review` side branch, and no more rounds run.

**When rounds run out** with any issue open, the Feature gets [`ready-for-human`](reference/signals.md#ready-for-human), and the draft is never published on its own. `person` issues never get a round: they go straight to the draft's **Still open** list and its Review threads. A partial build's Review is advisory.

The pull request body lists each Review and round in order. The comment on the pull request carries the last Review.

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

[Feedback rounds](pull-request.md#ask-for-changes) work on Azure Repos too. There, feedback is:

- a comment a person typed in a pull request thread, not a system thread such as a push or a policy result;
- a reviewer's vote of **Waiting for author** or **Rejected**. Only Waiting for author starts a round under [`--watch`](reference/cli.md#nightjar-build) with no Go;
- a failed status on the head push. [`codeHost.trustedChecks`](reference/factory-json.md#codehosttrustedchecks) lists the names whose statuses count; the default is `Azure Pipelines`.

Nightjar answers a comment in its own thread, and a vote or a status in a new comment that quotes it.

Next: [Your own settings](settings.md)
