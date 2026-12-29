# `factory.json` keys

Every key of `factory.json`, by its full path. `<name>` stands for a name you choose, and `[]` for each item of a list.

An item marked Unreleased is on `main` but not in the latest release yet.

## `$schema`

Type: `string`

More in [`factory.json`](../configure.md#factoryjson), in Configure `factory.json`.

## `nightjar`

Type: `string`

The lowest Nightjar version this file needs, as X.Y.Z. A Nightjar older than it stops at the config check and says so. `nightjar init` writes the version that wrote the file.

More in [`nightjar`: the version the file needs](../configure.md#nightjar-the-version-the-file-needs), in Configure `factory.json`.

## `tracker`

Type: `object (type "github") | object (type "azure-devops") | object (type "module")`

Required.

Where the Features and Tickets live

More in [`tracker` and `codeHost`](../configure.md#tracker-and-codehost), in Configure `factory.json`. The idea behind it: [Where the work lives: the Tracker and the Code host](../learn/features-and-tickets.md#where-the-work-lives-the-tracker-and-the-code-host), in Features and Tickets.

### `tracker.type`

Type: `"github" | "azure-devops" | "module"`

More in [`tracker` and `codeHost`](../configure.md#tracker-and-codehost), in Configure `factory.json`.

### `tracker.repo`

Type: `string`

owner/name on GitHub; when left out, read from the origin remote

More in [`tracker` and `codeHost`](../configure.md#tracker-and-codehost), in Configure `factory.json`.

### `tracker.reach`

Type: `"repo" | "owner"`

Which repos one run builds in: "repo" (the default) builds in the Home repo alone; "owner" lets one run build in every repo of the Home repo's owner that commits its own factory.json. Only the Home repo's value counts.

More in [One run for every repo of an owner (GitHub)](../many-repos.md#one-run-for-every-repo-of-an-owner-github), in One Feature, many repos.

### `tracker.organization`

Type: `string`

The organization, as in dev.azure.com/`<organization>`

More in [`tracker` and `codeHost`](../configure.md#tracker-and-codehost), in Configure `factory.json`.

### `tracker.project`

Type: `string`

The project that holds the Features

More in [`tracker` and `codeHost`](../configure.md#tracker-and-codehost), in Configure `factory.json`.

### `tracker.featureType`

Type: `string`

The work item type that plays the Feature, such as Feature, Epic or Product Backlog Item

More in [`tracker` and `codeHost`](../configure.md#tracker-and-codehost), in Configure `factory.json`.

### `tracker.ticketType`

Type: `string`

The work item type nightjar create makes each Ticket as, such as User Story, Product Backlog Item or Issue. Left out, nightjar create makes no Tickets.

More in [`tracker` and `codeHost`](../configure.md#tracker-and-codehost), in Configure `factory.json`.

### `tracker.path`

Type: `string`

The module that builds the Tracker, as a path from the repo's root

More in [`tracker` and `codeHost`](../configure.md#tracker-and-codehost), in Configure `factory.json`.

### `tracker.options`

Type: `object of any`

Handed to the module as it is, for its own settings

More in [`tracker` and `codeHost`](../configure.md#tracker-and-codehost), in Configure `factory.json`.

## `codeHost`

Type: `object (type "github") | object (type "azure-devops") | object (type "module")`

Required.

Where the branch is pushed and the draft pull request opened

More in [`tracker` and `codeHost`](../configure.md#tracker-and-codehost), in Configure `factory.json`. The idea behind it: [Where the work lives: the Tracker and the Code host](../learn/features-and-tickets.md#where-the-work-lives-the-tracker-and-the-code-host), in Features and Tickets.

### `codeHost.type`

Type: `"github" | "azure-devops" | "module"`

More in [`tracker` and `codeHost`](../configure.md#tracker-and-codehost), in Configure `factory.json`.

### `codeHost.repo`

Type: `string`

owner/name on GitHub; when left out, read from the origin remote

More in [`tracker` and `codeHost`](../configure.md#tracker-and-codehost), in Configure `factory.json`.

### `codeHost.trustedChecks`

Type: `array of string`

The slugs of the GitHub Apps whose failed checks on the pull request reach the agent as feedback, besides GitHub Actions, whose checks always do. A check from any other app is left out.

More in [`tracker` and `codeHost`](../configure.md#tracker-and-codehost), in Configure `factory.json`.

### `codeHost.organization`

Type: `string`

The organization, as in dev.azure.com/`<organization>`

More in [`tracker` and `codeHost`](../configure.md#tracker-and-codehost), in Configure `factory.json`.

### `codeHost.project`

Type: `string`

The project that holds the repo

More in [`tracker` and `codeHost`](../configure.md#tracker-and-codehost), in Configure `factory.json`.

### `codeHost.path`

Type: `string`

The module that builds the Code host, as a path from the repo's root

More in [`tracker` and `codeHost`](../configure.md#tracker-and-codehost), in Configure `factory.json`.

### `codeHost.options`

Type: `object of any`

Handed to the module as it is, for its own settings

More in [`tracker` and `codeHost`](../configure.md#tracker-and-codehost), in Configure `factory.json`.

## `check`

Type: `string`

Required.

The shell command that checks the work in the worktree, run after each Ticket; it fails with a non-zero exit

More in [`check`: is the work good?](../configure.md#check-is-the-work-good), in Configure `factory.json`. The idea behind it: [The check: done means green](../learn/one-build.md#the-check-done-means-green), in One build, start to finish.

## `quickCheck`

Type: `string`

A fast, static shell command, such as a typecheck or lint, that runs outside the sandbox after each Session, before the check. It may change files, as a formatter does: the check runs on what it leaves, and the commit holds it. When it fails, Nightjar resumes the Session in a Quick round with its output and skips the check that time; after limits.quickRounds Quick rounds (2 when left out) the check runs anyway. Left out, the check runs alone.

More in [`quickCheck`: a fast check first](../configure.md#quickcheck-a-fast-check-first), in Configure `factory.json`. The idea behind it: [Fix rounds and quick rounds](../learn/one-build.md#fix-rounds-and-quick-rounds), in One build, start to finish.

## `gate`

Type: `object`

What the report on a red check holds, so that the fix rounds and the pull request name every failing test and not only the end of the output

More in [When the check is red](../red-check.md).

### `gate.failingTest`

Type: `string`

A regular expression, tried on each line of the check output and of each red stage log, whose first group names a failing test. Left out, a line of the form "FAIL name" matches.

More in [When the check is red](../red-check.md).

### `gate.ignore`

Type: `string`

A regular expression for lines that say nothing about why the check is red, such as notes about slow tests; they are left out of the report

More in [When the check is red](../red-check.md).

### `gate.loadFailure`

Type: `string`

A regular expression, tried on each failing test name the gate reads, that matches a file failing to load rather than a test failing; its first group is the file. The Proof run does not count such a name as proof. Left out, Vitest's "x.spec.ts [ x.spec.ts ]" matches.

More in [When the check is red](../red-check.md).

### `gate.stages`

Type: `object`

How to find the red stages when the check is split into stages. Left out, the report names none.

More in [When the check is red](../red-check.md).

### `gate.stages.red`

Type: `string`

Required.

A regular expression, tried on each line of the check output, whose first group names a red stage

More in [When the check is red](../red-check.md).

### `gate.stages.log`

Type: `string`

Where a red stage leaves its whole log, relative to the worktree, with {stage} for its name; its failing tests join the report

More in [When the check is red](../red-check.md).

## `tests`

Type: `array of object`

The repo's test files and how to run some of them, one entry per runner. After a Ticket's check is green, Nightjar runs the test files the Ticket added or changed on the base commit, outside the sandbox, and the draft pull request says which fail there (proven) and which pass without the change (not proven). A file two entries match goes to the first. Left out, no Proof run.

More in [Proof: a Ticket's tests run on the base](../proof.md). The idea behind it: [A Proof run: does the new test fail without the change?](../learn/trusting-the-check.md#a-proof-run-does-the-new-test-fail-without-the-change), in Is the check telling the truth?

## `tests[]`

Type: `object`

Required.

One runner: its test files and the command that runs them

More in [Proof: a Ticket's tests run on the base](../proof.md).

### `tests[].files`

Type: `array of string`

Required.

Globs of the test files this entry runs, from the repo root, such as "src/**/*.spec.ts"

More in [Proof: a Ticket's tests run on the base](../proof.md).

### `tests[].run`

Type: `string`

Required.

The shell command that runs some of these test files, with {files} where they go: each file quoted for the shell and relative to the worktree's root, such as "npx vitest run {files}". It runs as the check does, in the check's environment with the reserved ports, and its output is read with gate.

More in [Proof: a Ticket's tests run on the base](../proof.md).

### `tests[].support`

Type: `array of string`

Globs of the files a test needs beside it, such as fixtures, stand-ins and page objects: each one the Feature changed is copied onto the base with the tests. A Ticket that changes only test and support files gets no Proof run.

More in [Proof: a Ticket's tests run on the base](../proof.md).

## `tripwires`

Type: `array of string`

Globs of the repo's own guarded files, from the repo root, such as "migrations/**". A change to one that neither the Feature nor a Ticket names holds the Feature for a person (a Tripwire). They add to Nightjar's own guarded files, such as the check's config, the CI workflows and factory.json, and never remove from them.

More in [`tripwires`: guard more of your files](../configure.md#tripwires-guard-more-of-your-files), in Configure `factory.json`. The idea behind it: [A Tripwire: the branch changed what judges it](../learn/trusting-the-check.md#a-tripwire-the-branch-changed-what-judges-it), in Is the check telling the truth?

## `allowedCommands`

Type: `array of string`

Required.

The commands the agent may run, as Claude Code Bash permission patterns without Bash( ), such as "make test" or "make lint *". Committing, pushing, switching branches, the network and gh stay denied.

More in [`allowedCommands`: what the agent may run](../configure.md#allowedcommands-what-the-agent-may-run), in Configure `factory.json`. The idea behind it: [The sandbox: what the agent can reach](../learn/one-build.md#the-sandbox-what-the-agent-can-reach), in One build, start to finish.

## `rules`

Type: `string`

A text file, relative to the repo root, whose text is added to the agent prompt. Conventions normally live in CLAUDE.md or AGENTS.md.

More in [`rules` and `plugins`: more for the agent](../configure.md#rules-and-plugins-more-for-the-agent), in Configure `factory.json`.

## `plugins`

Type: `array of string`

Plugin directories, relative to the repo root, that every session loads (claude --plugin-dir). A restricted session ignores the repo's own .claude/skills, so a skill a Workflow Step names as /skill must come from one: [".claude"] loads the skills committed in .claude/skills.

More in [`rules` and `plugins`: more for the agent](../configure.md#rules-and-plugins-more-for-the-agent), in Configure `factory.json`.

## `model`

Type: `string`

The default model of every session; a Workflow's model, then a Ticket's **Model:** line, override it, and --model overrides all

More in [`model` and `effort`: how hard the agent works](../configure.md#model-and-effort-how-hard-the-agent-works), in Configure `factory.json`. The idea behind it: [Model and Effort: where a Session's model comes from](../learn/shape-the-build.md#model-and-effort-where-a-sessions-model-comes-from), in Shape the build: Workflows.

## `effort`

Type: `string`

The default effort of every session; a Workflow's effort, then a Ticket's **Effort:** line, override it, and --effort overrides all

More in [`model` and `effort`: how hard the agent works](../configure.md#model-and-effort-how-hard-the-agent-works), in Configure `factory.json`. The idea behind it: [Model and Effort: where a Session's model comes from](../learn/shape-the-build.md#model-and-effort-where-a-sessions-model-comes-from), in Shape the build: Workflows.

## `review`

Type: `object`

The read-only review of the whole diff, run before the draft pull request opens

More in [`review`](../configure.md#review), in Configure `factory.json`. The idea behind it: [The Review](../learn/the-review.md).

### `review.enabled`

Type: `boolean`

false switches the review off; on by default

More in [`review`](../configure.md#review), in Configure `factory.json`.

### `review.model`

Type: `string`

The review session's own model; else the default model

More in [`review`](../configure.md#review), in Configure `factory.json`.

### `review.effort`

Type: `string`

The review session's own effort; else the default effort

More in [`review`](../configure.md#review), in Configure `factory.json`.

### `review.standards`

Type: `string`

The coding standards the review holds the diff to: a text file, relative to the repo root, read from the base branch. Left out, CODING_STANDARDS.md when the base branch has one, else none. A file named here that the checkout lacks stops Nightjar at start, and one the base branch lacks fails the Review.

More in [`review`](../configure.md#review), in Configure `factory.json`.

### `review.fixRounds`

Type: `integer`

Allowed: at least 0, at most 5.

How many Review rounds a build gets: on a complete Feature, while the review says changes, a Session fixes what it found and the review runs again. 3 when left out; 0 keeps the review advisory

More in [`review`](../configure.md#review), in Configure `factory.json`.

### `review.usd`

Type: `number`

Allowed: more than 0.

The most the review may cost in dollars, and the Retro and the judge of a Ticket's Takes too; 3 when left out. A Review round spends as a Ticket does

More in [`review`](../configure.md#review), in Configure `factory.json`.

### `review.minutes`

Type: `number`

Allowed: more than 0.

The most minutes the review may run, and the Retro and the judge of a Ticket's Takes too; 10 when left out

More in [`review`](../configure.md#review), in Configure `factory.json`.

## `limits`

Type: `object`

What a Ticket's work may spend and run, and how many rounds of each kind Nightjar gives it before a person looks. Each key left out keeps its default

More in [Every limit, its default and its key](../limits.md#every-limit-its-default-and-its-key), in Limits. The idea behind it: [The caps on a Ticket: what one Ticket may spend](../learn/spending-and-waiting.md#the-caps-on-a-ticket-what-one-ticket-may-spend), in What it may spend, and when it waits.

### `limits.ticketUsd`

Type: `number`

Allowed: more than 0.

The most one Ticket's build may cost in dollars, its fix rounds and Quick rounds too (each of its Takes has its own); also the cap of each Review round, Feedback round and Step with no budgetUsd. 15 when left out. Your own dailyUsd still bounds the day

More in [Every limit, its default and its key](../limits.md#every-limit-its-default-and-its-key), in Limits.

### `limits.ticketMinutes`

Type: `number`

Allowed: more than 0.

The most minutes one Ticket's build may run, its fix rounds too; also each Review round's and Feedback round's. 60 when left out

More in [Every limit, its default and its key](../limits.md#every-limit-its-default-and-its-key), in Limits.

### `limits.fixRounds`

Type: `integer`

Allowed: at least 0, at most 10.

How many fix rounds a red check gets after a build Session, a Review round, a Feedback round or a Step; 3 when left out. 0 hands a red check to a person at once

More in [Every limit, its default and its key](../limits.md#every-limit-its-default-and-its-key), in Limits.

### `limits.questionRounds`

Type: `integer`

Allowed: at least 0, at most 10.

How many times a Ticket may be handed back with questions and built again before it goes to a person; 2 when left out

More in [Every limit, its default and its key](../limits.md#every-limit-its-default-and-its-key), in Limits.

### `limits.quickRounds`

Type: `integer`

Allowed: at least 0, at most 10.

How many Quick rounds one piece of work gets while quickCheck is red, before the check runs anyway; 2 when left out

More in [Every limit, its default and its key](../limits.md#every-limit-its-default-and-its-key), in Limits.

### `limits.feedbackRounds`

Type: `integer`

Allowed: at least 0, at most 50.

How many automatic Feedback rounds requests for changes may start on one pull request, after which only a Go starts another; 5 when left out

More in [Every limit, its default and its key](../limits.md#every-limit-its-default-and-its-key), in Limits.

## `preflight`

Type: `object`

A read-only session, in the sandbox, that reads a Feature, its Tickets and the repo before the first Ticket is built and says whether the Feature's sessions can build it there. One that gives no answer lets the build go on, and the draft pull request says why.

More in [Check a Feature before the Go: `nightjar preflight`](../preflight.md).

### `preflight.enabled`

Type: `boolean`

true has the Preflight run before the first Ticket of each Feature is built; off by default

More in [Check a Feature before the Go: `nightjar preflight`](../preflight.md).

### `preflight.usd`

Type: `number`

Allowed: more than 0.

The most the Preflight may cost in dollars; 1 when left out

More in [Check a Feature before the Go: `nightjar preflight`](../preflight.md).

### `preflight.minutes`

Type: `number`

Allowed: more than 0.

The most minutes the Preflight may run; 10 when left out

More in [Check a Feature before the Go: `nightjar preflight`](../preflight.md).

### `preflight.model`

Type: `string`

The Preflight session's own model; else the default model

More in [Check a Feature before the Go: `nightjar preflight`](../preflight.md).

### `preflight.effort`

Type: `string`

The Preflight session's own effort; else the default effort

More in [Check a Feature before the Go: `nightjar preflight`](../preflight.md).

## `verifier`

Type: `object`

A session that never saw the build, which writes a spec for each acceptance criterion a test can show, from the Tickets alone. Nightjar runs each spec itself, outside the sandbox, on the base commit and on the branch, and throws it away: red on the base and green on the branch is met, green on both is not verified, red on the branch is not met, and a criterion with no spec is not verified. A not met criterion keeps the Review at changes. The draft pull request's Review section names each spec and its result.

More in [`verifier`: test each acceptance criterion](../configure.md#verifier-test-each-acceptance-criterion), in Configure `factory.json`.

### `verifier.enabled`

Type: `boolean`

true has the Verifier write and run a spec for each acceptance criterion before the Review; off by default. It runs the specs with the `tests` entries, so it needs `tests`

More in [`verifier`: test each acceptance criterion](../configure.md#verifier-test-each-acceptance-criterion), in Configure `factory.json`.

### `verifier.usd`

Type: `number`

Allowed: more than 0.

The most the Verifier session may cost in dollars; 2 when left out

More in [`verifier`: test each acceptance criterion](../configure.md#verifier-test-each-acceptance-criterion), in Configure `factory.json`.

### `verifier.minutes`

Type: `number`

Allowed: more than 0.

The most minutes the Verifier session may run; 15 when left out

More in [`verifier`: test each acceptance criterion](../configure.md#verifier-test-each-acceptance-criterion), in Configure `factory.json`.

### `verifier.model`

Type: `string`

The Verifier session's own model; else the default model

More in [`verifier`: test each acceptance criterion](../configure.md#verifier-test-each-acceptance-criterion), in Configure `factory.json`.

### `verifier.effort`

Type: `string`

The Verifier session's own effort; else the default effort

More in [`verifier`: test each acceptance criterion](../configure.md#verifier-test-each-acceptance-criterion), in Configure `factory.json`.

## `survey`

Type: `object`

What nightjar survey's untested list counts as source and as tests, so no guess about the repo's language decides it

More in [Find code that is hard to change: `nightjar survey`](../survey.md).

### `survey.sourceFiles`

Type: `array of string`

Globs relative to the repo's root, such as ["src/**/*.ts"], naming the source files a Survey lists as untested when no test file names them. Left out, Nightjar guesses from common extensions, and the Survey says it guessed.

More in [Find code that is hard to change: `nightjar survey`](../survey.md).

### `survey.testFiles`

Type: `array of string`

Globs relative to the repo's root, such as ["**/*.spec.ts"], naming the test files a Survey looks in for a source file's name. Left out, Nightjar guesses from common test names, and the Survey says it guessed.

More in [Find code that is hard to change: `nightjar survey`](../survey.md).

## `explore`

Type: `object`

An Exploration: one Session, in the sandbox and in a worktree thrown away after it, that investigates an issue carrying the explore Signal and posts its cause as one comment, building nothing

More in [What it costs](../explore.md#what-it-costs), in Find a bug's cause: `nightjar explore`.

### `explore.usd`

Type: `number`

Allowed: more than 0.

The most an Exploration may cost in dollars; 3 when left out

More in [What it costs](../explore.md#what-it-costs), in Find a bug's cause: `nightjar explore`.

### `explore.minutes`

Type: `number`

Allowed: more than 0.

The most minutes an Exploration may run; 20 when left out

More in [What it costs](../explore.md#what-it-costs), in Find a bug's cause: `nightjar explore`.

### `explore.serve`

Type: `string`

A command started in the background in an Exploration's worktree before its Session and stopped after it, such as a dev server, which the Session may then reach on localhost. It reads its port from the variables of ports.env, so it needs ports.

More in [What it costs](../explore.md#what-it-costs), in Find a bug's cause: `nightjar explore`.

## `signals`

Type: `object`

Default: `{}`

The name each Signal has on a Tracker: a label on GitHub, a tag on Azure DevOps. Leave out the ones you do not rename. needs-triage and wontfix are refused.

More in [`signals`: rename the labels](../configure.md#signals-rename-the-labels), in Configure `factory.json`. The idea behind it: [Signals: marks on your Tracker](../learn/signals-and-the-go.md#signals-marks-on-your-tracker), in Signals and the Go.

### `signals.go`

Type: `string`

Default: `"factory-go"`

The Go: put on a Feature assigned to you to have it built. Give it the name of ready to use one mark for both

More in [`signals`: rename the labels](../configure.md#signals-rename-the-labels), in Configure `factory.json`.

### `signals.ready`

Type: `string`

Default: `"ready-for-agent"`

A Ticket that is ready to be built

More in [`signals`: rename the labels](../configure.md#signals-rename-the-labels), in Configure `factory.json`.

### `signals.working`

Type: `string`

Default: `"agent-working"`

Nightjar is working on it

More in [`signals`: rename the labels](../configure.md#signals-rename-the-labels), in Configure `factory.json`.

### `signals.needsInfo`

Type: `string`

Default: `"needs-info"`

Nightjar needs an answer to go on

More in [`signals`: rename the labels](../configure.md#signals-rename-the-labels), in Configure `factory.json`.

### `signals.human`

Type: `string`

Default: `"ready-for-human"`

A person has to take it from here

More in [`signals`: rename the labels](../configure.md#signals-rename-the-labels), in Configure `factory.json`.

### `signals.explore`

Type: `string`

Default: `"factory-explore"`

The explore Signal: put on any open issue assigned to you to have it investigated and its cause written up, without building

More in [`signals`: rename the labels](../configure.md#signals-rename-the-labels), in Configure `factory.json`.

## `mark`

Type: `string`

Default: `"nightjar"`

The Nightjar mark: the label (GitHub) or tag (Azure DevOps) Nightjar puts on each Feature a build takes and on each draft pull request it opens, so you can filter for Nightjar's work. It never comes off and Nightjar never reads it; it is no Signal. "nightjar" when left out. needs-triage, wontfix and the name of any Signal are refused.

More in [`mark`: the Nightjar mark](../configure.md#mark-the-nightjar-mark), in Configure `factory.json`.

## `issueStatus`

Type: `boolean`

Default: `false`

true has Nightjar write each Feature's Standing to the Tracker's own status as it changes (GitHub's issue status: Todo, In progress, In review), as a mirror for people. Nightjar never reads it back and never writes a status that closes the item. false when left out

More in [`issueStatus`: show the Standing on the issue](../configure.md#issuestatus-show-the-standing-on-the-issue), in Configure `factory.json`. The idea behind it: [Standing: where each Feature stands](../learn/watching.md#standing-where-each-feature-stands), in Watching from afar.

## `workflows`

Type: `object of object`

Work a repo adds to the build loop, by name. A Feature picks one with a **Workflow:** line; Nightjar still keeps the branch, the commits, the Signals and the pull request.

More in [Write your own](../workflows.md#write-your-own), in Workflows. The idea behind it: [A Workflow: your own work, picked per Feature](../learn/shape-the-build.md#a-workflow-your-own-work-picked-per-feature), in Shape the build: Workflows.

## `workflows.<name>`

Type: `object`

A named list of Steps, and a prompt for each Ticket, that a Feature picks with a **Workflow:** line

More in [Write your own](../workflows.md#write-your-own), in Workflows.

### `workflows.<name>.description`

Type: `string`

One line on what the Workflow is for and when to pick it. Nightjar never acts on it and the agent is never given it: it is for the person, /nightjar:feature and the nightjar ui Workflows page

More in [A Workflow's description](../workflows.md#a-workflows-description), in Workflows.

### `workflows.<name>.prompt`

Type: `string`

Text added to the build Session's instructions for each Ticket of a Feature that picks the Workflow, such as how to build a bug fix. A Workflow with a prompt may have no Steps.

More in [A Workflow's own prompt](../workflows.md#a-workflows-own-prompt), in Workflows.

### `workflows.<name>.output`

Type: `"note"`

"note": each Ticket's Session may write only a note under docs/research/, never code, and the Feature ends handed to a person to read it. Left out, the Workflow builds code.

More in [Findings, not code: `output: "note"`](../workflows.md#findings-not-code-output-note), in Workflows.

### `workflows.<name>.steps`

Type: `array of object`

Default: `[]`

More in [Write your own](../workflows.md#write-your-own), in Workflows.

### `workflows.<name>.steps[]`

Type: `object`

Required.

More in [Write your own](../workflows.md#write-your-own), in Workflows.

### `workflows.<name>.steps[].name`

Type: `string`

Required.

The name of the Step; its commit and the pull request body name it

More in [Write your own](../workflows.md#write-your-own), in Workflows.

### `workflows.<name>.steps[].prompt`

Type: `string`

Required.

What the agent is told to do, such as "/some-skill critique"; it may name any skill. Starting with @, it is a path from the repo's root to a Markdown file that holds the prompt, such as "@factory/steps/design-review.md", read from the Feature's worktree when the Step runs; the path must stay inside the repo. Nightjar adds the rule that nobody is at the keyboard.

More in [Write your own](../workflows.md#write-your-own), in Workflows.

### `workflows.<name>.steps[].description`

Type: `string`

What the Step does, in plain words for a person; nightjar ui shows it on the Step's box. The agent is never given it

More in [Write your own](../workflows.md#write-your-own), in Workflows.

### `workflows.<name>.steps[].point`

Type: `"afterEachTicket" | "afterAllTickets"`

Required.

afterEachTicket runs after each Ticket is built; afterAllTickets runs once, after every Ticket, before the review

More in [Write your own](../workflows.md#write-your-own), in Workflows.

### `workflows.<name>.steps[].model`

Type: `string`

The Step's own model; else its Workflow's model, else the default model

More in [Write your own](../workflows.md#write-your-own), in Workflows.

### `workflows.<name>.steps[].effort`

Type: `string`

The Step's own effort; else its Workflow's effort, else the default effort

More in [Write your own](../workflows.md#write-your-own), in Workflows.

### `workflows.<name>.steps[].budgetUsd`

Type: `number`

Allowed: more than 0.

The most one run of the Step may cost in dollars; else a Ticket's budget

More in [Write your own](../workflows.md#write-your-own), in Workflows.

### `workflows.<name>.steps[].until`

Type: `string`

A condition in plain words. After each round the agent reports whether it holds, and Nightjar runs the Step again until it does or maxRounds is reached

More in [Write your own](../workflows.md#write-your-own), in Workflows.

### `workflows.<name>.steps[].maxRounds`

Type: `integer`

Allowed: at least 1, at most 10.

The most rounds of a Step with an until; 3 when left out

More in [Write your own](../workflows.md#write-your-own), in Workflows.

### `workflows.<name>.serve`

Type: `string`

A command started in the background in the worktree before the Workflow's Steps and stopped after them, such as a dev server. It reads its port from the variables of ports.env, so it needs ports.

More in [Serve the app and reach localhost](../running-app.md#serve-the-app-and-reach-localhost), in Show the running app to a build.

### `workflows.<name>.allowedCommands`

Type: `array of string`

Commands the Workflow's Steps may run besides the top-level allowedCommands, as Bash permission patterns without Bash( )

More in [Write your own](../workflows.md#write-your-own), in Workflows.

### `workflows.<name>.allowedTools`

Type: `array of string`

Tools the Workflow's Steps may use besides the usual ones, as Claude Code permission rules. Committing, pushing, switching branches, the outside network and gh stay denied.

More in [Write your own](../workflows.md#write-your-own), in Workflows.

### `workflows.<name>.localNetwork`

Type: `boolean`

true lets the Workflow's Steps reach localhost, and nothing else on the network

More in [Serve the app and reach localhost](../running-app.md#serve-the-app-and-reach-localhost), in Show the running app to a build.

### `workflows.<name>.takes`

Type: `integer | array of string`

Builds each Ticket of a Feature on the Workflow more than once, as a Ticket's **Takes:** line does: a number from 2 to 4 gives that many Takes on the Ticket's own model, and a list of 2 to 4 models gives one Take on each. A Ticket's own **Takes:** line wins (**Takes:** 1 builds it once), and its **Model:** line wins over a list of models. Left out, the Workflow's Tickets are built once. Not with output "note".

More in [Build every Ticket more than once](../workflows.md#build-every-ticket-more-than-once), in Workflows.

### `workflows.<name>.model`

Type: `string`

The model a Feature on the Workflow builds on, in place of the top-level model: its Tickets, Steps, Feedback rounds, Pull-check fixes and Conflict fixes. --model, a Ticket's **Model:** line and a Step's own model win over it; the Review, the judge and the Preflight never run on it

More in [A Workflow's model and effort](../workflows.md#a-workflows-model-and-effort), in Workflows.

### `workflows.<name>.effort`

Type: `string`

The effort a Feature on the Workflow builds on, in place of the top-level effort, as model is. --effort, a Ticket's **Effort:** line and a Step's own effort win over it

More in [A Workflow's model and effort](../workflows.md#a-workflows-model-and-effort), in Workflows.

### `workflows.<name>.capture`

Type: `object`

Screenshots of the app serve runs, taken once a Feature's Tickets are built and checked, in the machine's own Chrome or Chromium: the Review reads them and the draft pull request shows them. Needs serve.

More in [Screenshots as Evidence: `capture`](../running-app.md#screenshots-as-evidence-capture), in Show the running app to a build.

### `workflows.<name>.capture.paths`

Type: `array of string`

Default: `[]`

Paths on the served app to capture on every build, such as "/" or "/settings"; each Ticket's Session may name more

More in [Screenshots as Evidence: `capture`](../running-app.md#screenshots-as-evidence-capture), in Show the running app to a build.

### `workflows.<name>.capture.viewports`

Type: `array of object`

Default: `[{"name":"desktop","width":1280,"height":800},{"name":"phone","width":390,"height":844}]`

The screen sizes each page is captured at; desktop (1280×800) and phone (390×844) when left out

More in [Screenshots as Evidence: `capture`](../running-app.md#screenshots-as-evidence-capture), in Show the running app to a build.

### `workflows.<name>.capture.viewports[]`

Type: `object`

Required.

More in [Screenshots as Evidence: `capture`](../running-app.md#screenshots-as-evidence-capture), in Show the running app to a build.

### `workflows.<name>.capture.viewports[].name`

Type: `string`

Required.

The viewport's name, in each screenshot's file name, such as phone

More in [Screenshots as Evidence: `capture`](../running-app.md#screenshots-as-evidence-capture), in Show the running app to a build.

### `workflows.<name>.capture.viewports[].width`

Type: `integer`

Required.

Allowed: at least 200, at most 4000.

Its width in pixels

More in [Screenshots as Evidence: `capture`](../running-app.md#screenshots-as-evidence-capture), in Show the running app to a build.

### `workflows.<name>.capture.viewports[].height`

Type: `integer`

Required.

Allowed: at least 200, at most 4000.

Its height in pixels

More in [Screenshots as Evidence: `capture`](../running-app.md#screenshots-as-evidence-capture), in Show the running app to a build.

### `workflows.<name>.capture.changed`

Type: `array of string`

Globs relative to the repo's root, such as ["src/ui/**", "src/**/*.css"], naming the files of the app's UI: Nightjar captures only when the Feature changes one. Left out, every build captures.

More in [Screenshots as Evidence: `capture`](../running-app.md#screenshots-as-evidence-capture), in Show the running app to a build.

## `sources`

Type: `object of object`

Where Features come from besides a person, by name. nightjar intake receives their webhooks and fires their schedules, and makes each Feature on the Tracker; it never builds.

More in [Make Features from Sources](../sources.md).

## `sources.<name>`

Type: `object`

Makes Features with nobody writing them: a schedule or a signed webhook, each from a template. nightjar intake runs it.

More in [Make Features from Sources](../sources.md).

### `sources.<name>.type`

Type: `"schedule" | "webhook" | "sentry" | "botPulls" | "alertmanager"`

Required.

schedule fires from a cron time, webhook takes a signed webhook of the Standard Webhooks scheme, sentry takes a Sentry alert, botPulls reads the red pull requests of a dependency bot at a cron time, alertmanager reads Alertmanager's firing alert groups at a cron time

More in [Make Features from Sources](../sources.md).

### `sources.<name>.cron`

Type: `string`

When a schedule fires, or a botPulls or alertmanager Source reads, in the machine's local time zone: five cron fields, @daily or @weekly. A schedule, a botPulls and an alertmanager Source need it; a webhook has none.

More in [Schedules](../sources.md#schedules), in Make Features from Sources.

### `sources.<name>.url`

Type: `string`

For alertmanager: Alertmanager's base URL, the address its /api/v2 hangs off, such as https://grafana.example.com/api/alertmanager/abc123 through Grafana's proxy, where abc123 is the uid of Grafana's Alertmanager data source. An alertmanager Source needs it.

More in [Investigate Alertmanager alerts](../alertmanager.md).

### `sources.<name>.tokenEnv`

Type: `string`

For alertmanager: the environment variable that holds the read-only token, sent as a bearer token; the token is never in factory.json. An alertmanager Source needs it.

More in [Investigate Alertmanager alerts](../alertmanager.md).

### `sources.<name>.receiver`

Type: `string`

For alertmanager: a pattern the receiver Alertmanager routes an alert group to must match, such as critical. An alertmanager Source needs it, matchers, or both.

More in [Choose the alerts a repo takes](../alertmanager.md#choose-the-alerts-a-repo-takes), in Investigate Alertmanager alerts.

### `sources.<name>.matchers`

Type: `array of string`

For alertmanager: Alertmanager label matchers an alert group must match, such as ["namespace=\"shop\"", "severity=~\"critical|warning\""]. An alertmanager Source needs them, a receiver, or both.

More in [Choose the alerts a repo takes](../alertmanager.md#choose-the-alerts-a-repo-takes), in Investigate Alertmanager alerts.

### `sources.<name>.branchPrefixes`

Type: `array of string`

For botPulls: the branches a dependency bot opens its pull requests from, such as ["dependabot/", "renovate/"]. A botPulls Source needs them.

More in [Fix red dependency bumps](../dependency-bots.md).

### `sources.<name>.template`

Type: `string`

Required.

A Feature file as a path from the repo's root, or the name of a template Nightjar ships, such as sentry or weekly-deps

More in [Write a template](../sources.md#write-a-template), in Make Features from Sources.

### `sources.<name>.key`

Type: `string`

A path into the payload, such as data.event.issue_id, that says when two events are the same; while a Feature with the same key is open, no new one is made

More in [A webhook](../sources.md#a-webhook), in Make Features from Sources.

### `sources.<name>.secretEnv`

Type: `string`

The environment variable that holds the webhook secret; the secret is never in factory.json

More in [A webhook](../sources.md#a-webhook), in Make Features from Sources.

### `sources.<name>.maxPerDay`

Type: `integer`

Allowed: at least 1, at most 9007199254740991.

The most Features the Source makes in a day; 3 when left out

More in [Limit what a Source makes](../sources.md#limit-what-a-source-makes), in Make Features from Sources.

### `sources.<name>.go`

Type: `boolean`

true gives each Feature the Go, assigned to the owner. Left out, the Go stays with a person. Needs an owner.

More in [A standing Go](../sources.md#a-standing-go), in Make Features from Sources.

### `sources.<name>.owner`

Type: `string`

The login a Feature with the Go is assigned to; the Tracker must trust them (on Azure DevOps, a sign-in name such as ann@contoso.com)

More in [A standing Go](../sources.md#a-standing-go), in Make Features from Sources.

## `defaultWorkflow`

Type: `string`

The Workflow of a Feature without a **Workflow:** line; none when left out

More in [The idea](../workflows.md#the-idea), in Workflows. The idea behind it: [A Workflow: your own work, picked per Feature](../learn/shape-the-build.md#a-workflow-your-own-work-picked-per-feature), in Shape the build: Workflows.

## `trusted`

Type: `array of string`

The logins whose comments reach the agent, and whose Go on a Ticket a run moves to its Feature and builds (on Azure DevOps, sign-in names such as ann@contoso.com). When set, it replaces the Tracker default (GitHub: write access; Azure DevOps: the project's Contributors group); leave it out to keep the default.

More in [`trusted`: whose comments and Go count](../configure.md#trusted-whose-comments-and-go-count), in Configure `factory.json`. The idea behind it: [Trusted comments: whose answer reaches the agent](../learn/signals-and-the-go.md#trusted-comments-whose-answer-reaches-the-agent), in Signals and the Go.

## `branchPrefix`

Type: `string`

What every branch Nightjar builds on starts with, ending in a slash, such as "nightjar/"; "factory/" when left out. Branches under factory/ stay Nightjar's after a change, so a draft opened before it is still found and its Feature built on

More in [`branchPrefix`: name Nightjar's branches](../configure.md#branchprefix-name-nightjars-branches), in Configure `factory.json`.

## `serveReadySeconds`

Type: `number`

Allowed: more than 0.

How long a Workflow's or explore's serve command may take to answer on its port before the Step or Exploration fails; 60 when left out

More in [`ports`: reserve ports for a run](../configure.md#ports-reserve-ports-for-a-run), in Configure `factory.json`.

## `setup`

Type: `string`

The shell command run once in each new worktree, before the first session, such as one that installs dependencies. When it fails, the Feature stops with a comment saying why. Left out, nothing is run.

More in [`setup`: install what the build needs](../configure.md#setup-install-what-the-build-needs), in Configure `factory.json`. The idea behind it: [The sandbox: what the agent can reach](../learn/one-build.md#the-sandbox-what-the-agent-can-reach), in One build, start to finish.

## `ports`

Type: `object`

Ports reserved for each run and held for its whole life, so that two runs on one machine never share a port. Left out, no port is held.

More in [`ports`: reserve ports for a run](../configure.md#ports-reserve-ports-for-a-run), in Configure `factory.json`.

### `ports.count`

Type: `integer`

Required.

Allowed: at least 1, at most 100.

How many ports to reserve

More in [`ports`: reserve ports for a run](../configure.md#ports-reserve-ports-for-a-run), in Configure `factory.json`.

### `ports.env`

Type: `array of string`

Required.

The environment variables that carry the ports to every session, the check and the setup command: the first name gets the first reserved port, the next name the next port, and so on

More in [`ports`: reserve ports for a run](../configure.md#ports-reserve-ports-for-a-run), in Configure `factory.json`.

## `pullChecks`

Type: `object`

The pass over Nightjar's own red draft pull requests: it fixes their failed Pull checks until a person engages with the pull request

More in [`pullChecks`: fix red CI on the drafts](../configure.md#pullchecks-fix-red-ci-on-the-drafts), in Configure `factory.json`. The idea behind it: [A Pull-check fix: Nightjar mends its own red draft](../learn/talk-back.md#a-pull-check-fix-nightjar-mends-its-own-red-draft), in Talk back on the draft.

### `pullChecks.enabled`

Type: `boolean`

true has Nightjar fix the failed Pull checks of its own draft pull requests before it takes the next Feature; off by default

More in [`pullChecks`: fix red CI on the drafts](../configure.md#pullchecks-fix-red-ci-on-the-drafts), in Configure `factory.json`.

### `pullChecks.fixRounds`

Type: `integer`

Allowed: at least 1, at most 10.

How many Pull-check fix rounds one pull request may get, counted from its branch's commits; 2 when left out. After them, the Feature gets the needs-a-person Signal

More in [`pullChecks`: fix red CI on the drafts](../configure.md#pullchecks-fix-red-ci-on-the-drafts), in Configure `factory.json`.

### `pullChecks.fixUsd`

Type: `number`

Allowed: more than 0.

The most one Pull-check fix round may cost in dollars, its check's fix rounds too; 5 when left out

More in [`pullChecks`: fix red CI on the drafts](../configure.md#pullchecks-fix-red-ci-on-the-drafts), in Configure `factory.json`.

### `pullChecks.fixMinutes`

Type: `number`

Allowed: more than 0.

The most minutes one Pull-check fix round may run, its check's fix rounds too; 30 when left out

More in [`pullChecks`: fix red CI on the drafts](../configure.md#pullchecks-fix-red-ci-on-the-drafts), in Configure `factory.json`.

## `conflicts`

Type: `object`

The pass over Nightjar's own draft pull requests that conflict with their base: it merges the base in and resolves the conflicts until a person engages with the pull request. In each repo it takes one draft at a time, in the Merge order, and none while an open pull request of Nightjar's merges cleanly. Never a rebase, and a draft only behind its base is left alone

More in [A Conflict fix: Nightjar merges your base in](../learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in), in Talk back on the draft.

### `conflicts.enabled`

Type: `boolean`

true has Nightjar, under --watch, merge the base into its own draft pull requests that conflict with it, resolve the conflicts and push one merge commit; off by default

More in [A Conflict fix: Nightjar merges your base in](../learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in), in Talk back on the draft.

### `conflicts.fixRounds`

Type: `integer`

Allowed: at least 1, at most 10.

How many Conflict fixes that worked one pull request may get, counted from its branch's commits; one that gives up hands the Feature back at once; 6 when left out

More in [A Conflict fix: Nightjar merges your base in](../learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in), in Talk back on the draft.

### `conflicts.fixUsd`

Type: `number`

Allowed: more than 0.

The most one Conflict fix may cost in dollars, its check's fix rounds too; 5 when left out

More in [A Conflict fix: Nightjar merges your base in](../learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in), in Talk back on the draft.

### `conflicts.fixMinutes`

Type: `number`

Allowed: more than 0.

The most minutes one Conflict fix may run, its check's fix rounds too; 30 when left out

More in [A Conflict fix: Nightjar merges your base in](../learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in), in Talk back on the draft.

## `publish`

Type: `boolean | object`

true (or { "enabled": true }) has Nightjar publish its own draft pull request under --watch once the Feature is complete, its last Review approved, its Pull checks are green and no person has engaged; it never merges one or turns one back into a draft. Off by default, so every pull request stays a draft.

More in [`publish`: take ready drafts out of draft](../configure.md#publish-take-ready-drafts-out-of-draft), in Configure `factory.json`. The idea behind it: [Publish: out of draft](../learn/talk-back.md#publish-out-of-draft), in Talk back on the draft.

### `publish.enabled`

Type: `boolean`

true switches Publish on, as publish: true does; off by default

More in [`publish`: take ready drafts out of draft](../configure.md#publish-take-ready-drafts-out-of-draft), in Configure `factory.json`.

### `publish.noChecksMinutes`

Type: `number`

Allowed: more than 0.

How long after a draft opened a head commit with no Pull checks counts as green, for a Code host that registers its checks late; 10 when left out

More in [`publish`: take ready drafts out of draft](../configure.md#publish-take-ready-drafts-out-of-draft), in Configure `factory.json`.

Generated by `npm run reference` from `src/config.ts`, through `schema/factory.schema.json`. Do not edit.
