# Configure `factory.json`

Change how Nightjar builds your repo. `factory.json` belongs to the repo and is committed. Your daily limit and other personal choices are in [your own settings](settings.md).

## `factory.json`

[`nightjar init`](reference/cli.md#nightjar-init) writes the file at the root of the repo. The smallest one names a Tracker, a Code host, the check command and the commands the agent may run:

```json
{
	"$schema": "https://unpkg.com/@nonameolsson/nightjar/schema/factory.schema.json",
	"tracker": { "type": "github" },
	"codeHost": { "type": "github" },
	"check": "make check",
	"allowedCommands": ["make check", "make test *"]
}
```

The [`$schema`](reference/factory-json.md#schema) line gives you completion and errors in your editor. After any change, run [`nightjar doctor`](reference/cli.md#nightjar-doctor). It names each wrong field.

You can also change the simple keys on the **Settings** page of [`nightjar ui`](reference/cli.md#nightjar-ui), which saves them as a draft pull request. [Change Repo settings](settings-page.md#change-repo-settings) says how, what happens to a second save, and what to do after the merge.

## Every key

These are the keys you are likely to change. Click one to see how to set it.

| You want to | Key | If you leave it out |
| --- | --- | --- |
| [Say what must pass](#check-is-the-work-good) | [`check`](reference/factory-json.md#check) | it is required |
| [Catch simple faults sooner](#quickcheck-a-fast-check-first) | [`quickCheck`](reference/factory-json.md#quickcheck) | none |
| [Prove that new tests test something](#tests-do-the-new-tests-prove-anything) | [`tests`](reference/factory-json.md#tests) | none |
| [Test each acceptance criterion](#verifier-test-each-acceptance-criterion) | [`verifier`](reference/factory-json.md#verifier) | off |
| [Change how the draft is reviewed](#review) | [`review`](reference/factory-json.md#review) | on |
| [Guard files of your own](#tripwires-guard-more-of-your-files) | [`tripwires`](reference/factory-json.md#tripwires) | Nightjar's own list |
| [Say what the agent may run](#allowedcommands-what-the-agent-may-run) | [`allowedCommands`](reference/factory-json.md#allowedcommands) | it is required |
| [Install what the build needs](#setup-install-what-the-build-needs) | [`setup`](reference/factory-json.md#setup) | none |
| [Keep two runs off the same port](#ports-reserve-ports-for-a-run) | [`ports`](reference/factory-json.md#ports) | none |
| [Pick a stronger or cheaper model](#model-and-effort-how-hard-the-agent-works) | [`model`](reference/factory-json.md#model), [`effort`](reference/factory-json.md#effort) | Claude Code's own |
| [Cap what a Ticket may spend](#limits-how-much-a-ticket-may-spend) | [`limits`](reference/factory-json.md#limits) | $15, 60 minutes and 3 fix rounds |
| [Give the agent more rules or skills](#rules-and-plugins-more-for-the-agent) | [`rules`](reference/factory-json.md#rules), [`plugins`](reference/factory-json.md#plugins) | none |
| [Check a Feature before it spends](#preflight-check-before-the-first-ticket) | [`preflight`](reference/factory-json.md#preflight) | off |
| [Use your own label names](#signals-rename-the-labels) | [`signals`](reference/factory-json.md#signals) | the [default labels](reference/signals.md) |
| [Rename the Nightjar mark](#mark-the-nightjar-mark) | [`mark`](reference/factory-json.md#mark) | `nightjar` |
| [Show progress in the issue's status](#issuestatus-show-the-standing-on-the-issue) | [`issueStatus`](reference/factory-json.md#issuestatus) | off |
| [Name the branches](#branchprefix-name-nightjars-branches) | [`branchPrefix`](reference/factory-json.md#branchprefix) | `factory/` |
| [Have red CI fixed on the drafts](#pullchecks-fix-red-ci-on-the-drafts) | [`pullChecks`](reference/factory-json.md#pullchecks) | off |
| [Take ready drafts out of draft](#publish-take-ready-drafts-out-of-draft) | [`publish`](reference/factory-json.md#publish) | off |
| [Say whose comments count](#trusted-whose-comments-and-go-count) | [`trusted`](reference/factory-json.md#trusted) | anyone with write access |
| [Say where the work lives](#tracker-and-codehost) | [`tracker`](reference/factory-json.md#tracker), [`codeHost`](reference/factory-json.md#codehost) | they are required |
| [Ask for a newer Nightjar](#nightjar-the-version-the-file-needs) | [`nightjar`](reference/factory-json.md#nightjar) | any version reads the file |

Every key, with its type, is in the Reference: [`factory.json` keys](reference/factory-json.md).

Two keys have pages of their own: [`workflows`](workflows.md) add work to a build, and [`sources`](sources.md) make Features for you.

## Decide when work is good

### `check`: is the work good?

Set it to what your CI runs, such as `npm test`, `make check` or `pytest`. Nightjar runs it after every Ticket, and [a green check means done](learn/one-build.md#the-check-done-means-green).

Some rules only the whole Feature can meet, such as "the changelog has an entry". When Nightjar checks a single Ticket's work, it sets `NIGHTJAR_TICKET_CHECK=1`, so your check can skip such a rule until later.

### `quickCheck`: a fast check first

Name a fast command, such as `npm run typecheck && npm run lint`, to run before the `check`. When it fails, a [Quick round](learn/one-build.md#fix-rounds-and-quick-rounds) mends it before the slow check starts.

The command may also format the work. A Session runs with hooks off, so your format-on-edit hook never runs there. Badly formatted work then turns the check red and costs a fix round. Put your formatter first in the command:

```json
"quickCheck": "npm run format && npm run typecheck && npm run lint"
```

- **Its changes are committed.** The check runs on the formatted files, and they go into the Ticket's commit.
- **A formatter that fails starts a Quick round**, like any red quick command.
- **A linter's `--fix` can go in the same command.**

Format the whole repo once, and commit that, before you turn this on. Otherwise unrelated changes fill a Feature's diff.

If the output of a red `check` is hard to read, tune what the agent is told about it with [`gate`](reference/factory-json.md#gate). It can name the failing tests, drop noisy lines and point at the log of each stage.

### `tests`: do the new tests prove anything?

List your test files and how to run some of them. Nightjar then runs each Ticket's new tests without the change, to show that they fail ([A Proof run](learn/trusting-the-check.md#a-proof-run-does-the-new-test-fail-without-the-change)).

```json
"tests": [
  { "files": ["src/**/*.spec.ts"], "run": "npx vitest run {files}" },
  { "files": ["e2e/**/*.test.ts"], "run": "npx playwright test {files}", "support": ["e2e/fixtures/**"] }
]
```

`{files}` gets the files to run. `support` lists helpers the tests need beside them. The full rules are in [Proof](proof.md).

### `verifier`: test each acceptance criterion

Set `enabled: true` to have a Session that never saw the build test its result. It writes a spec for each acceptance criterion a test can show, and Nightjar runs them. `usd` (default 2) and `minutes` (default 15) cap it.

It needs `tests`, and is off by default. What the draft shows is in [Verifier](verifier.md).

### `review`

The [Review](learn/the-review.md) reads the Feature's whole change before the draft opens. It is on by default. The keys you may want to change:

- `model`: give it a stronger model than the Tickets build on, such as `opus` over `sonnet`. A different model finds different issues.
- `standards`: your coding standards file. Left out, it is `CODING_STANDARDS.md`.
- `fixRounds`: how many Review rounds a build gets. With `0`, the Review only advises.
- `usd` (default 3) and `minutes` (default 10) cap the review's Sessions. It has two, so a Review can cost up to twice `usd`.

With [`tests`](reference/factory-json.md#tests), a Review round's tests get a [Proof run](proof.md#a-review-rounds-tests) too. So the next Review sees what the round's tests show.

### `tripwires`: guard more of your files

Add the files that matter in your repo. A change to one that no Ticket asked for then holds the Feature for you ([A Tripwire](learn/trusting-the-check.md#a-tripwire-the-branch-changed-what-judges-it)).

```json
"tripwires": ["migrations/**", "infra/**"]
```

They add to Nightjar's own list. A Ticket or Feature that names a file may change it.

## Set up the agent

### `allowedCommands`: what the agent may run

List the commands the agent may run to test its own work, in [the sandbox](learn/one-build.md#the-sandbox-what-the-agent-can-reach):

```json
"allowedCommands": ["npm test", "npm test *", "npm run lint"]
```

- A command without `*` allows **exactly** that command. `npm test` does not allow `npm test src/button.test.ts`.
- End a pattern in ` *` to let the agent add arguments, such as one test file.

### `setup`: install what the build needs

Name your install command. The agent has no network, so Nightjar runs it in each new worktree, outside the sandbox.

```json
"setup": "npm ci"
```

It runs again when a lockfile changes or when `node_modules` is gone. It also runs again, at most once in a build, when [a red check names no failing test](red-check.md#setup-runs-again). If it fails, the Feature stops with a comment saying why.

With no `setup`, [`nightjar doctor`](reference/cli.md#nightjar-doctor) warns when a Node or Python repo has dependencies to install. It names the files it found at the repo's root and a command to use. It says nothing about a stack your check installs itself, as in `npm ci && npm test` or `uv run pytest`.

### `ports`: reserve ports for a run

Reserve ports when your tests or your app listen on one, so two runs never share it:

```json
"ports": { "count": 2, "env": ["APP_PORT", "DB_PORT"] }
```

`env` names the variables that carry the ports, in order. A Workflow's [`serve`](running-app.md) reads its port from them, and gets 60 seconds to answer. Raise that with [`serveReadySeconds`](reference/factory-json.md#servereadyseconds).

### `model` and `effort`: how hard the agent works

Set the defaults for every Session:

```json
"model": "sonnet",
"effort": "high"
```

A Workflow's and a Ticket's own win over these ([Model and Effort](learn/shape-the-build.md#model-and-effort-where-a-sessions-model-comes-from)). For one run, [`nightjar --watch --model opus`](reference/cli.md#nightjar-build) overrides them all, the Review's included.

### `limits`: how much a Ticket may spend

If a Ticket stops on "the money cap", split it, or raise the cap:

```json
"limits": { "ticketUsd": 25, "fixRounds": 4 }
```

- `ticketUsd` (default 15) caps the cost of one Ticket's build, with its fix rounds.
- `ticketMinutes` (default 60) caps its time.
- `fixRounds` is how many fix rounds a red check gets (0 to 10, default 3).

Your own `dailyUsd` still caps the day, and no repo can change it. Every limit is in [Limits](limits.md).

### `rules` and `plugins`: more for the agent

Write your conventions in `CLAUDE.md` or `AGENTS.md`, which the agent reads anyway. `rules` names one more text file to add to its prompt.

`plugins` lists plugin folders with skills and [Helpers](learn/shape-the-build.md#helpers-help-inside-one-session). A Session ignores the repo's `.claude/skills`. To use those, set `"plugins": [".claude"]`.

### `preflight`: check before the first Ticket

Set `enabled: true` to have a Session check that the Feature can be built, before its first Ticket spends anything ([Preflight](preflight.md)).

## Name labels and branches

### `signals`: rename the labels

Map the labels your repo already uses:

```json
"signals": { "go": "build-it", "ready": "agent-ready" }
```

Leave out the ones you keep. The defaults are [`factory-go`](reference/signals.md#factory-go), [`ready-for-agent`](reference/signals.md#ready-for-agent), [`agent-working`](reference/signals.md#agent-working), [`needs-info`](reference/signals.md#needs-info), [`ready-for-human`](reference/signals.md#ready-for-human) and [`factory-explore`](reference/signals.md#factory-explore).

### `mark`: the Nightjar mark

Filter for Nightjar's work by its mark, a label on each Feature it builds and each draft it opens. It is `nightjar` unless you rename it:

```json
"mark": "built-by-nightjar"
```

Nightjar never reads the mark, so adding or removing it by hand changes nothing. On Azure DevOps it is a tag on the work item and a label on the pull request.

### `issueStatus`: show the Standing on the issue

Turn it on to see where Nightjar is on a GitHub board laid out by status. Nightjar writes Todo, In progress or In review to the issue ([which Standing writes which](learn/watching.md#standing-where-each-feature-stands)).

```json
"issueStatus": true
```

It needs GitHub's issue statuses turned on for the repo, a public preview, and [`nightjar doctor`](reference/cli.md#nightjar-doctor) checks them. Nightjar never reads the status back, and never writes one that closes the issue.

GitHub also sets statuses by itself. Assign a Backlog issue and it moves to Todo, so a Feature can look queued before you give it the Go. Link a draft pull request and the issue moves to In progress. Mark that draft ready and it moves to In review.

Azure DevOps has no such status. A [Tracker module](another-tracker.md) can write one of its own.

### `branchPrefix`: name Nightjar's branches

Each Feature is built on a branch that starts with `factory/`. Change that to match your branch rules:

```json
"branchPrefix": "nightjar/"
```

New Features use it, and open drafts keep their branch. When Features span [many repos](many-repos.md), give every repo the same prefix.

## Decide what happens to a draft

### `pullChecks`: fix red CI on the drafts

Set `enabled: true` to have [`--watch`](reference/cli.md#nightjar-build) fix failed CI on Nightjar's own drafts, until a person steps in ([A Pull-check fix](learn/talk-back.md#a-pull-check-fix-nightjar-mends-its-own-red-draft)).

It tries twice for each pull request, unless you set `fixRounds`. If that is not enough, the Feature gets [`ready-for-human`](reference/signals.md#ready-for-human) with a comment naming the failing checks.

### `publish`: take ready drafts out of draft

Set it to `true` to have [`--watch`](reference/cli.md#nightjar-build) take a draft out of draft when all of this holds:

- every Ticket is built and the check is green;
- the last Review approved, and no [Tripwire](learn/trusting-the-check.md#a-tripwire-the-branch-changed-what-judges-it) holds;
- its CI is green;
- no person has reviewed, commented on, pushed to or closed it.

It needs the Review on, and is off by default.

**If your CI is slow to start**, give it time. A draft with no checks counts as green 10 minutes after it opened. To wait longer, write `"publish": { "enabled": true, "noChecksMinutes": 20 }`.

### `trusted`: whose comments and Go count

List the logins Nightjar trusts. The agent may read their comments ([why only some do](learn/signals-and-the-go.md#trusted-comments-whose-answer-reaches-the-agent)).

```json
"trusted": ["alice", "bob"]
```

A Go they put on a Ticket [moves to its Feature](the-go.md#a-go-on-a-ticket), which then builds.

The list replaces the default. That is anyone with write access on GitHub, or the project's Contributors group on Azure DevOps. There, use sign-in names such as `ann@contoso.com`.

## Say where the work lives

### `tracker` and `codeHost`

The Tracker holds the Features, and the Code host gets the pull requests. Each has a `type`:

- **`github`**: Features are issues, and Tickets are their sub-issues. Nightjar reads the repo from `origin` unless you name it in `repo`.
- **`azure-devops`**: see [Azure DevOps](#azure-devops).
- **`module`**: your own, at the `path` you give ([Another Tracker or Code host](another-tracker.md)).

On GitHub, failed checks from GitHub Actions count as feedback. List other GitHub Apps in [`codeHost.trustedChecks`](reference/factory-json.md#codehosttrustedchecks), such as `["lint-bot"]`, to count theirs too.

### `nightjar`: the version the file needs

Raise it when you use a key that a newer release added, such as `"nightjar": "0.9.3"`. An older Nightjar then stops with one line naming both versions.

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

`featureType` is the work item type that plays the Feature. Its child work items are its Tickets.

[Feedback rounds](pull-request.md#ask-for-changes) work on Azure Repos too. Feedback there is:

- a comment a person typed in a pull request thread;
- a vote of **Waiting for author** or **Rejected**. Only Waiting for author starts a round by itself, under [`--watch`](reference/cli.md#nightjar-build);
- a failed status from Azure Pipelines. To count others, list them all in [`codeHost.trustedChecks`](reference/factory-json.md#codehosttrustedchecks), Azure Pipelines too.

Next: [Your own settings](settings.md)
